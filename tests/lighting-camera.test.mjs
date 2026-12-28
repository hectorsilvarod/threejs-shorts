// threejs-shorts v2.2 lighting, output color, and generalized portrait camera tests.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { PRESETS, preset, applyCamera, frameCharacterSafely } from "../src/camera.js";
import { createCharacter } from "../src/characters.js";
import { validateShotQA } from "../src/qa.js";
import {
  PORTRAIT_FOV, PORTRAIT_SENSOR_MM, PORTRAIT_FOCAL_MM, DEFAULT_EXPOSURE,
  LIGHTING_PALETTES, portraitDistanceRatio, applyLightingV22, prepareFrameV22,
  getCameraState, shouldUseLookV22, resolveLightingPalette,
} from "../src/look.js";

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, a + " != " + b);
const vecClose = (a, b, eps = 1e-6) => assert.ok(a.distanceTo(b) <= eps,
  JSON.stringify(a.toArray()) + " != " + JSON.stringify(b.toArray()));

function fixture({ driveThru = false } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(driveThru ? 0x070c18 : 0xdddddd);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, driveThru ? 0.9 : 1.15);
  const key = new THREE.DirectionalLight(0xffffff, 1.45);
  key.castShadow = true;
  key.position.set(2.5, 8, 4);
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.intensity = 0.4;
  scene.add(hemi, key);
  if (!driveThru) scene.add(new THREE.DirectionalLight(0xd6ecff, 0.4));
  const camera = new THREE.PerspectiveCamera(54, 1080 / 1920, 0.05, 80);
  const renderer = { shadowMap: { enabled: true, type: THREE.PCFShadowMap } };
  return { scene, hemi, key, camera, renderer };
}

function lights(scene) {
  const out = [];
  scene.traverse((o) => { if (o.isLight) out.push(o); });
  return out;
}

function shotFor(name, extra = {}) {
  return { name, t0: 0, t1: 4, shake: 0, cam: preset(name, { x: 0, y: 0, z: 0 }), ...extra };
}

test("v2.2 output uses Neutral tone mapping, 1.16 exposure, and sRGB", () => {
  const f = fixture();
  applyCamera(f.camera, shotFor("wide"), 0);
  prepareFrameV22(f.scene, f.camera, f.renderer);
  assert.equal(f.renderer.toneMapping, THREE.NeutralToneMapping);
  assert.equal(f.renderer.toneMappingExposure, 1.16);
  assert.equal(DEFAULT_EXPOSURE, 1.16);
  assert.equal(f.renderer.outputColorSpace, THREE.SRGBColorSpace);
});

test("v2.2 lighting reduces ambient and uses warm key, cool fill, and cool rim", () => {
  const f = fixture();
  applyCamera(f.camera, shotFor("wide"), 0);
  const { lighting: l } = prepareFrameV22(f.scene, f.camera, f.renderer);
  assert.equal(l.key, f.key);
  assert.ok(l.hemi.intensity < 1.15);
  assert.ok(l.key.color.r > l.key.color.b);
  assert.ok(l.fill.color.b > l.fill.color.r);
  assert.ok(l.rim.color.b > l.rim.color.r);
  assert.equal(l.rim.castShadow, false);
  assert.deepEqual(lights(f.scene).filter((x) => x.castShadow), [f.key]);
  assert.ok(f.key.shadow.intensity > 0.4 && f.key.shadow.intensity < 1);
  assert.ok(f.key.shadow.radius >= 3);
  assert.deepEqual(f.key.shadow.mapSize.toArray(), [1024, 1024]);

  const center = l.key.target.getWorldPosition(new THREE.Vector3());
  const toCamera = f.camera.position.clone().sub(center);
  const toRim = l.rim.position.clone().sub(center);
  toCamera.y = 0; toRim.y = 0;
  assert.ok(toCamera.dot(toRim) < 0, "rim light should be behind the subject");
});

test("v2.2 supports indoor, outdoor, and night palettes and switches between shots", () => {
  const f = fixture();
  for (const palette of ["indoor", "outdoor", "night", "indoor"]) {
    applyCamera(f.camera, shotFor("wide", { lighting: palette }), 0);
    const { lighting: l } = prepareFrameV22(f.scene, f.camera, f.renderer);
    assert.equal(l.palette, palette);
    assert.equal(l.hemi.intensity, LIGHTING_PALETTES[palette].ambient);
    assert.ok(l.hemi.intensity < 1.15);
    assert.ok(l.key.color.r > l.key.color.b);
    assert.ok(l.fill.color.b > l.fill.color.r);
    assert.ok(l.rim.color.b > l.rim.color.r);
    assert.equal(lights(f.scene).filter((x) => x.castShadow).length, 1);
    assert.equal(lights(f.scene).filter((x) => x.name === "threejs-shorts-rim").length, 1);
  }
  assert.equal(resolveLightingPalette(f.scene, { exterior: true }), "outdoor");
  f.scene.background.set(0x0b101d);
  assert.equal(resolveLightingPalette(f.scene, { exterior: true }), "night");

  const night = fixture({ driveThru: true });
  night.scene.userData.shortsSet = "drive_thru";
  applyCamera(night.camera, shotFor("establishing_wide"), 0);
  const l = applyLightingV22(night.scene, night.camera, night.renderer);
  assert.equal(l.palette, "night");
  assert.ok(l.fill && l.rim);
  assert.equal(lights(night.scene).filter((x) => x.castShadow).length, 1);
});

test("v2.2 removes extra shadow casters and preserves animated practical lights", () => {
  const f = fixture();
  const extra = new THREE.SpotLight(0xffffff, 2);
  extra.castShadow = true;
  const warm = new THREE.PointLight(0xffd79a, 1.1);
  const cool = new THREE.PointLight(0x9fd8ff, 1.6);
  f.scene.add(extra, warm, cool);
  applyCamera(f.camera, shotFor("wide"), 0);
  for (let i = 0; i < 3; i++) prepareFrameV22(f.scene, f.camera, f.renderer);
  assert.equal(lights(f.scene).filter((x) => x.castShadow).length, 1);
  close(warm.intensity, 1.1 * 1.35);
  close(cool.intensity, 1.6);
  assert.equal(cool.color.getHex(), 0x9fd8ff);
  warm.intensity = 0.5;
  prepareFrameV22(f.scene, f.camera, f.renderer);
  close(warm.intensity, 0.5 * 1.35);
});

test("v2.2 default lens is 42 mm on a 36 mm vertical portrait sensor", () => {
  const f = fixture();
  close(PORTRAIT_FOV, 46.397181, 1e-5);
  assert.equal(PORTRAIT_SENSOR_MM, 36);
  assert.equal(PORTRAIT_FOCAL_MM, 42);
  const cam = preset("wide", { x: 0, y: 0, z: 0 });
  delete cam.fov;
  applyCamera(f.camera, { t0: 0, t1: 4, cam }, 0);
  close(f.camera.fov, PORTRAIT_FOV);
  close(f.camera.getFocalLength(), 42);
  assert.equal(f.camera.filmGauge, 36);
});

test("v2.2 proportionally adjusts every camera preset and preserves target-plane framing", () => {
  for (const name of Object.keys(PRESETS)) {
    const shot = shotFor(name);
    const before = new THREE.PerspectiveCamera(40, 1080 / 1920, 0.05, 80);
    const after = new THREE.PerspectiveCamera(40, 1080 / 1920, 0.05, 80);
    applyCamera(before, shot, 1, { portrait: false });
    applyCamera(after, shot, 1);
    const target = new THREE.Vector3(shot.cam.lx, shot.cam.ly, shot.cam.lz);
    const expected = Math.tan(THREE.MathUtils.degToRad(shot.cam.fov) / 2) /
                     Math.tan(THREE.MathUtils.degToRad(PORTRAIT_FOV) / 2);
    close(portraitDistanceRatio(shot.cam.fov), expected);
    close(after.position.distanceTo(target), before.position.distanceTo(target) * expected);
    close(after.fov, PORTRAIT_FOV);
    const d0 = before.position.clone().sub(target).normalize();
    const d1 = after.position.clone().sub(target).normalize();
    vecClose(d0, d1);

    before.updateMatrixWorld(true);
    after.updateMatrixWorld(true);
    const right = new THREE.Vector3().setFromMatrixColumn(before.matrixWorld, 0);
    const point = target.clone().addScaledVector(right, 0.3);
    close(point.clone().project(before).x, point.clone().project(after).x);
  }
});

test("v2.2 repeated rendering does not accumulate camera pullback", () => {
  const f = fixture();
  const shot = shotFor("closeup_protag");
  shot.cam.fov = 54;
  applyCamera(f.camera, shot, 0);
  prepareFrameV22(f.scene, f.camera, f.renderer);
  const first = f.camera.position.clone();
  prepareFrameV22(f.scene, f.camera, f.renderer);
  vecClose(f.camera.position, first);
  applyCamera(f.camera, shot, 0);
  prepareFrameV22(f.scene, f.camera, f.renderer);
  vecClose(f.camera.position, first);
  close(getCameraState(f.camera).ratio, portraitDistanceRatio(54));
});

test("v2.2 explicit FOV overrides retain the requested lens and authored position", () => {
  const cases = [
    [{ fovOverride: 62 }, null, 62],
    [{ customFov: 38 }, null, 38],
    [{ fov: 50 }, null, 50],
    [{}, { fovOverride: 70 }, 70],
    [{}, { camera: { fov: 44 } }, 44],
    [{ fovOverride: 35 }, { fovOverride: 70 }, 35],
  ];
  for (const [extra, timeline, expected] of cases) {
    const f = fixture();
    const shot = shotFor("wide", extra);
    const legacy = new THREE.PerspectiveCamera(40, 1080 / 1920, 0.05, 80);
    applyCamera(legacy, shot, 0, { portrait: false });
    applyCamera(f.camera, shot, 0, { timeline });
    prepareFrameV22(f.scene, f.camera, f.renderer);
    close(f.camera.fov, expected);
    vecClose(f.camera.position, legacy.position);
    assert.equal(getCameraState(f.camera).custom, true);
  }

  const f = fixture();
  const shot = shotFor("wide");
  shot.cam.fovOverride = 65;
  applyCamera(f.camera, shot, 0);
  close(f.camera.fov, 65);

  const animated = shotFor("wide", { fovOverride: 40, fovOverrideEnd: 60 });
  applyCamera(f.camera, animated, 2);
  close(f.camera.fov, 50);

  assert.throws(() => applyCamera(f.camera, shotFor("wide", { fovOverride: 0 }), 0), RangeError);
  assert.throws(() => applyCamera(f.camera, shotFor("wide", { fovOverride: "wide" }), 0), RangeError);

  // Switching back to a normal shot restores the default portrait lens.
  applyCamera(f.camera, shotFor("wide"), 0);
  close(f.camera.fov, PORTRAIT_FOV);
});

test("v2.2 frameCharacterSafely supports default and explicit lenses without double pullback", () => {
  const f = fixture();
  const hero = createCharacter({}, f.scene);
  applyCamera(f.camera, shotFor("wide"), 0);
  frameCharacterSafely(f.camera, hero, { shot: "medium", portrait: true });
  close(f.camera.fov, PORTRAIT_FOV);
  let pos = f.camera.position.clone();
  prepareFrameV22(f.scene, f.camera, f.renderer);
  vecClose(f.camera.position, pos);

  applyCamera(f.camera, shotFor("wide"), 0);
  frameCharacterSafely(f.camera, hero, { shot: "medium", portrait: true, fov: 58 });
  pos = f.camera.position.clone();
  prepareFrameV22(f.scene, f.camera, f.renderer);
  close(f.camera.fov, 58);
  vecClose(f.camera.position, pos);
});

test("v2.2 automatically reframes featured heads near the edge before geometry QA", () => {
  const f = fixture();
  const hero = createCharacter({}, f.scene);
  hero.root.name = "hero";
  const shot = {
    name: "offset", t0: 0, t1: 4, shake: 0,
    cam: { px: -0.95, py: 1.8, pz: 4, lx: -0.95, ly: 1.8, lz: 0, fov: 54 },
    qa: { actors: ["hero"] },
  };
  applyCamera(f.camera, shot, 0);
  const qa = validateShotQA(f.scene, f.camera, { featuredActors: [hero] });
  assert.equal(qa.ok, true, JSON.stringify(qa.failures));
  assert.ok(getCameraState(f.camera).correction > 0);
  const qaPosition = f.camera.position.clone();
  const qaRotation = f.camera.quaternion.clone();
  prepareFrameV22(f.scene, f.camera, f.renderer);
  vecClose(f.camera.position, qaPosition);
  close(f.camera.quaternion.angleTo(qaRotation), 0);
});

test("v2.2 stops camera pullback before a wall and preserves visibility", () => {
  const f = fixture();
  const hero = createCharacter({}, f.scene);
  hero.root.name = "hero";
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(10, 10, 0.1),
    new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
  );
  wall.position.set(0, 2, 4.5);
  f.scene.add(wall);
  const y = hero.headAnchor.getWorldPosition(new THREE.Vector3()).y;
  const shot = {
    name: "wide", t0: 0, t1: 4, shake: 0,
    cam: { px: 0, py: y, pz: 4, lx: 0, ly: y, lz: 0, fov: 70 },
    qa: { actors: ["hero"] },
  };
  applyCamera(f.camera, shot, 0);
  assert.ok(f.camera.position.z > 4.5);
  prepareFrameV22(f.scene, f.camera, f.renderer);
  assert.ok(f.camera.position.z < 4.5);
  assert.equal(getCameraState(f.camera).obstacleFallback, true);
  assert.ok(f.camera.fov > PORTRAIT_FOV);
  const qa = validateShotQA(f.scene, f.camera, { featuredActors: [hero] });
  assert.equal(qa.ok, true, JSON.stringify(qa.failures));
});

test("portrait lighting and camera are enabled by default and can be disabled", () => {
  assert.equal(shouldUseLookV22(), true);
  assert.equal(shouldUseLookV22("?scene=/examples/first-short/scene.js"), true);
  assert.equal(shouldUseLookV22("?scene=/custom-scene/scene.js&look=v22"), true);
  assert.equal(shouldUseLookV22("?scene=/examples/first-short/scene.js&look=off"), false);
  assert.equal(shouldUseLookV22("?look=legacy"), false);
});
