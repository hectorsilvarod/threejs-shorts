// threejs-shorts v2.0 — geometry & framing QA unit tests (Node, no browser, no GPU).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createCharacter, attachPropToHand } from "../src/characters.js";
import { placeOnSurface, surfaceGap, counterClutter, addSetDetails } from "../src/sets.js";
import { frameCharacterSafely } from "../src/camera.js";
import { validateShotQA, heldBySocket } from "../src/qa.js";

const mat = (c) => new THREE.MeshStandardMaterial({ color: c });

function makeCamera({ pos = [0, 1.6, 5], look = [0, 1.2, 0], fov = 42 } = {}) {
  const cam = new THREE.PerspectiveCamera(fov, 1080 / 1920, 0.05, 80);
  cam.position.set(...pos);
  cam.lookAt(...look);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

function goodScene() {
  const scene = new THREE.Scene();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.1, 20), mat(0xcccccc));
  floor.position.y = -0.05;
  scene.add(floor);
  const hero = createCharacter({ eyes: "wide" }, scene);
  hero.root.position.set(0, 0, 0);
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 1.0), mat(0xddccaa));
  table.name = "tableTop";
  table.position.set(0, 0.82, 1.1);
  scene.add(table);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 8), mat(0xffffff));
  cup.name = "cup";
  cup.position.set(0.3, 1.4, 1.1); // deliberately floating
  scene.add(cup);
  placeOnSurface(cup, 0.85);
  const menu = new THREE.Group();
  menu.name = "menu";
  const mb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.02), mat(0xc8202a));
  menu.add(mb);
  scene.add(menu);
  attachPropToHand(hero, "right", menu, { keepWorld: false, x: 0, y: -0.02, z: 0.06 });
  scene.updateMatrixWorld(true);
  return { scene, hero, cup, menu, table };
}

test("sockets: every character rig exposes head, crown, hand, and chest anchors", () => {
  const ch = createCharacter({});
  for (const k of ["headAnchor", "headTopAnchor", "leftHandSocket", "rightHandSocket", "chestAnchor"]) {
    assert.ok(ch[k] && ch[k].isObject3D, k + " missing");
  }
  assert.equal(ch.leftHandSocket.parent, ch.elbowL);
  assert.equal(ch.rightHandSocket.parent, ch.elbowR);
  assert.equal(ch.headAnchor.parent, ch.head);
  const top = ch.headTopAnchor.getWorldPosition(new THREE.Vector3());
  const c = ch.headAnchor.getWorldPosition(new THREE.Vector3());
  assert.ok(top.y > c.y + 0.25, "crown should be above head center, got " + (top.y - c.y));
  const hb = new THREE.Box3().setFromObject(ch.head);
  assert.ok(Math.abs(top.y - hb.max.y) < 1e-6, "crown anchor equals top of head bounds");
});

test("placeOnSurface snaps a floating mesh flush to y = 0.85 within 0.001", () => {
  const scene = new THREE.Scene();
  const parent = new THREE.Group();
  parent.position.set(2, 0.3, -1);
  scene.add(parent);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.14, 8), mat(0xffffff));
  cup.position.set(0, 0.9, 0); // floating
  parent.add(cup);
  placeOnSurface(cup, 0.85);
  let b = new THREE.Box3().setFromObject(cup);
  assert.ok(Math.abs(b.min.y - 0.85) <= 0.001, "floating cup bottom " + b.min.y);

  const sunk = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.3), mat(0xff0000));
  sunk.position.set(0.5, -0.4, 0); // sunk
  parent.add(sunk);
  placeOnSurface(sunk, 0.85);
  b = new THREE.Box3().setFromObject(sunk);
  assert.ok(Math.abs(b.min.y - 0.85) <= 0.001, "sunk box bottom " + b.min.y);

  const eps = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mat(0x00ff00));
  scene.add(eps);
  placeOnSurface(eps, 0.85, 0.01);
  b = new THREE.Box3().setFromObject(eps);
  assert.ok(Math.abs(b.min.y - 0.86) <= 0.001, "eps offset " + b.min.y);
  assert.ok(Math.abs(surfaceGap(cup, 0.85)) <= 0.001);
});

test("attachPropToHand keeps a held prop attached to the moving hand socket", () => {
  const scene = new THREE.Scene();
  const ch = createCharacter({}, scene);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.02), mat(0xc8202a));
  scene.add(prop);
  const socket = attachPropToHand(ch, "right", prop, { keepWorld: false, z: 0.05 });
  assert.equal(socket, ch.rightHandSocket);
  assert.ok(heldBySocket(prop));
  const before = prop.getWorldPosition(new THREE.Vector3());
  const sockBefore = socket.getWorldPosition(new THREE.Vector3());
  const relBefore = before.clone().sub(sockBefore);

  // Move the arm, elbow, body and root: the prop must follow rigidly.
  ch.armR.rotation.set(-1.2, 0.3, -0.2);
  ch.elbowR.rotation.set(-0.8, 0, 0);
  ch.root.position.set(1.5, 0, -0.7);
  ch.root.rotation.y = 0.9;
  ch.body.position.y = 0.05;
  scene.updateMatrixWorld(true);
  const after = prop.getWorldPosition(new THREE.Vector3());
  const sockAfter = socket.getWorldPosition(new THREE.Vector3());
  assert.ok(after.distanceTo(before) > 0.3, "prop should have moved with the arm");
  // Relative offset in socket space stays constant.
  const local = socket.worldToLocal(after.clone());
  assert.ok(local.distanceTo(new THREE.Vector3(0, 0, 0.05)) < 1e-6, "prop local offset drifted: " + local.toArray());
  assert.ok(Math.abs(after.distanceTo(sockAfter) - relBefore.length()) < 1e-6);
});

test("frameCharacterSafely gives the crown >= 12% top headroom on 9:16", () => {
  for (const shot of ["full", "medium", "close"]) {
    const scene = new THREE.Scene();
    const ch = createCharacter({ hat: "cap" }, scene);
    ch.root.position.set(0.4, 0, -0.3);
    scene.updateMatrixWorld(true);
    const cam = makeCamera({ pos: [0.4, 1.8, 1.0], look: [0.4, 1.8, -0.3], fov: 40 });
    const r = frameCharacterSafely(cam, ch, { shot });
    const top = ch.headTopAnchor.getWorldPosition(new THREE.Vector3()).project(cam);
    const headroom = (1 - top.y) / 2;
    assert.ok(headroom >= 0.12 - 1e-3, shot + " headroom " + headroom.toFixed(3));
    assert.ok(r.ok, shot + " solver reported not ok: " + JSON.stringify(r));
    const qa = validateShotQA(scene, cam, { featuredActors: [ch] });
    assert.ok(qa.ok, shot + " QA failed after safe framing: " + JSON.stringify(qa.failures));
  }
});

test("validateShotQA PASSES a properly framed, unoccluded, grounded scene", () => {
  const { scene, hero, cup, menu } = goodScene();
  const cam = makeCamera();
  frameCharacterSafely(cam, hero, { shot: "full" });
  const r = validateShotQA(scene, cam, {
    featuredActors: [hero],
    requiredProps: [{ object: menu, name: "menu", held: true }, { object: cup, name: "cup" }],
    surfaces: [{ object: cup, surfaceY: 0.85, name: "cup" }],
  });
  assert.equal(r.ok, true, JSON.stringify(r.failures));
});

test("validateShotQA FAILS (a) a head clipped at the top edge", () => {
  const { scene, hero } = goodScene();
  // Camera very close and aimed at the chest: crown goes off the top.
  const cam = makeCamera({ pos: [0, 1.3, 0.9], look: [0, 1.2, 0], fov: 40 });
  const r = validateShotQA(scene, cam, { featuredActors: [hero] });
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.type === "clipped_head_top"), JSON.stringify(r.failures));
});

test("validateShotQA FAILS a head clipped at the side edge", () => {
  const { scene, hero } = goodScene();
  const cam = makeCamera({ pos: [0, 1.6, 5], look: [0, 1.2, 0] });
  hero.root.position.set(3.2, 0, 0); // pushed far to the side of a narrow 9:16 frame
  scene.updateMatrixWorld(true);
  const r = validateShotQA(scene, cam, { featuredActors: [hero] });
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.type === "clipped_head_side"), JSON.stringify(r.failures));
});

test("validateShotQA FAILS (b) a character occluded behind a wall", () => {
  const { scene, hero } = goodScene();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 0.15), mat(0x884444));
  wall.name = "boothWall";
  wall.position.set(0, 1.5, 1.6);
  scene.add(wall);
  scene.updateMatrixWorld(true);
  const cam = makeCamera();
  frameCharacterSafely(cam, hero, { shot: "full" });
  const r = validateShotQA(scene, cam, { featuredActors: [hero] });
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.type === "occluded_head"), JSON.stringify(r.failures));
});

test("validateShotQA FAILS (c) a required prop that is missing, hidden, or out of frustum", () => {
  const { scene, hero, cup } = goodScene();
  const cam = makeCamera();
  frameCharacterSafely(cam, hero, { shot: "full" });

  const missing = validateShotQA(scene, cam, { featuredActors: [hero], requiredProps: [{ object: null, name: "ketchup" }] });
  assert.equal(missing.ok, false);
  assert.ok(missing.failures.some((f) => f.type === "missing_prop"));

  cup.visible = false;
  const hidden = validateShotQA(scene, cam, { featuredActors: [hero], requiredProps: [{ object: cup, name: "cup" }] });
  assert.equal(hidden.ok, false);
  assert.ok(hidden.failures.some((f) => f.type === "missing_prop"));
  cup.visible = true;

  const offscreen = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), mat(0x00ff00));
  offscreen.position.set(12, 0.9, -3);
  scene.add(offscreen);
  scene.updateMatrixWorld(true);
  const out = validateShotQA(scene, cam, { featuredActors: [hero], requiredProps: [{ object: offscreen, name: "phone" }] });
  assert.equal(out.ok, false);
  assert.ok(out.failures.some((f) => f.type === "prop_out_of_frame"), JSON.stringify(out.failures));
});

test("validateShotQA FAILS a held prop that is not parented to a hand socket", () => {
  const { scene, hero } = goodScene();
  const loose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.2, 0.02), mat(0x111111));
  loose.position.set(0.4, 1.1, 0.4);
  scene.add(loose); // floating in world space, like a phone parented directly to the scene
  scene.updateMatrixWorld(true);
  const cam = makeCamera();
  frameCharacterSafely(cam, hero, { shot: "full" });
  const r = validateShotQA(scene, cam, { featuredActors: [hero], requiredProps: [{ object: loose, name: "phone", held: true }] });
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.type === "held_prop_detached"), JSON.stringify(r.failures));
});

test("validateShotQA FAILS (d) a floating prop and a sunk prop", () => {
  const { scene, hero, cup } = goodScene();
  const cam = makeCamera();
  frameCharacterSafely(cam, hero, { shot: "full" });
  cup.position.y += 0.25; // lift off the table
  scene.updateMatrixWorld(true);
  const fl = validateShotQA(scene, cam, { featuredActors: [hero], surfaces: [{ object: cup, surfaceY: 0.85, name: "cup" }] });
  assert.equal(fl.ok, false);
  assert.ok(fl.failures.some((f) => f.type === "floating_prop"), JSON.stringify(fl.failures));

  cup.position.y -= 0.45; // sink into the table
  scene.updateMatrixWorld(true);
  const sk = validateShotQA(scene, cam, { featuredActors: [hero], surfaces: [{ object: cup, surfaceY: 0.85, name: "cup" }] });
  assert.equal(sk.ok, false);
  assert.ok(sk.failures.some((f) => f.type === "sunk_prop"), JSON.stringify(sk.failures));
});

test("detail helpers add grounded counter clutter and wall detail", () => {
  const scene = new THREE.Scene();
  const root = new THREE.Group();
  scene.add(root);
  const clutter = counterClutter(root, 0, 1.12, -1.6);
  for (const it of clutter.userData.items) {
    const b = new THREE.Box3().setFromObject(it);
    assert.ok(Math.abs(b.min.y - 1.12) <= 0.001, "clutter item not grounded: " + b.min.y);
  }
  const details = addSetDetails(root, { backWallZ: -4.3, frames: [{ x: -2, y: 2.4, z: -4.25 }],  });
  assert.ok(details.children.length >= 2);
});
