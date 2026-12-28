import * as THREE from "three";

// Sleeker articulated low-poly character. Faces +Z.
// Eye states: bloodshot | wide | squint | deadpan

const mat = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.78, metalness: 0.0, ...opts });

function mesh(geo, material, x, y, z, parent) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function box(w, h, d, material, x, y, z, parent) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
}
function ball(r, material, x, y, z, parent, detail = 1) {
  return mesh(new THREE.IcosahedronGeometry(r, detail), material, x, y, z, parent);
}
function cyl(rt, rb, h, material, x, y, z, parent, seg = 8) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z, parent);
}

function makeEye(parent, x, state) {
  const g = new THREE.Group();
  g.position.set(x, 0.04, 0.30);
  parent.add(g);
  const white = ball(0.105, mat(0xf7f4ef), 0, 0, 0, g, 1);
  white.scale.set(1.0, 1.12, 0.72);
  white.castShadow = false;
  const pupil = ball(0.042, mat(0x16141c), 0, 0, 0.055, g, 1);
  pupil.castShadow = false;
  const glint = ball(0.013, mat(0xffffff), 0.014, 0.016, 0.09, g, 0);
  glint.castShadow = false;

  const lidMat = mat(0xc9845a);
  const lidTop = box(0.17, 0.028, 0.03, lidMat, 0, 0.085, 0.062, g);
  const lidBot = box(0.17, 0.022, 0.028, lidMat, 0, -0.085, 0.058, g);
  lidTop.castShadow = false;
  lidBot.castShadow = false;

  const veins = [];
  for (let i = 0; i < 3; i++) {
    const v = box(0.045, 0.006, 0.006, mat(0xd23a3a), 0, 0, 0.05, g);
    v.castShadow = false;
    veins.push(v);
  }
  veins[0].position.set(-0.04, 0.025, 0.052); veins[0].rotation.z = 0.7;
  veins[1].position.set(0.042, 0.02, 0.052); veins[1].rotation.z = -0.55;
  veins[2].position.set(-0.03, -0.03, 0.05); veins[2].rotation.z = -0.4;

  const eye = { g, pupil, white, lidTop, lidBot, veins, state };
  setEyeState(eye, state);
  return eye;
}

export function setEyeState(eye, state) {
  eye.state = state;
  const blood = state === "bloodshot";
  eye.veins.forEach((v) => { v.visible = blood; });
  if (state === "wide") {
    eye.white.scale.set(1.05, 1.18, 0.55);
    eye.pupil.scale.setScalar(0.78);
    eye.lidTop.position.y = 0.125;
    eye.lidBot.position.y = -0.12;
    eye.lidTop.scale.y = 0.45;
  } else if (state === "squint") {
    eye.white.scale.set(0.95, 0.72, 0.55);
    eye.pupil.scale.setScalar(0.9);
    eye.lidTop.position.y = 0.045;
    eye.lidBot.position.y = -0.04;
    eye.lidTop.scale.y = 1.15;
    eye.lidBot.scale.y = 1.1;
  } else if (state === "deadpan") {
    eye.white.scale.set(0.9, 0.85, 0.55);
    eye.pupil.scale.setScalar(1);
    eye.lidTop.position.y = 0.055;
    eye.lidBot.position.y = -0.1;
    eye.lidTop.scale.y = 0.9;
  } else {
    // bloodshot default: heavy lids, visible veins
    eye.white.scale.set(0.95, 1.0, 0.55);
    eye.pupil.scale.setScalar(1.05);
    eye.lidTop.position.y = 0.07;
    eye.lidBot.position.y = -0.085;
    eye.lidTop.scale.y = 1.0;
  }
}

export function createCharacter(opts = {}, scene = null) {
  const skin = mat(opts.skin ?? 0xc47a4e);
  const skinDark = mat(opts.skinDark ?? 0xa8643c);
  const shirt = mat(opts.shirt ?? 0xf0a020);
  const pants = mat(opts.pants ?? 0x24345c);
  const hairM = mat(opts.hair ?? 0x2a1a24);
  const shoe = mat(0x1b1d2a);
  const sole = mat(0xf2f2ee);

  const root = new THREE.Group();
  if (scene) scene.add(root);
  const body = new THREE.Group();
  root.add(body);

  // legs — slimmer than the cube test, slight taper
  const legL = new THREE.Group(); legL.position.set(-0.13, 0.72, 0); body.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.13, 0.72, 0); body.add(legR);
  for (const leg of [legL, legR]) {
    const limb = cyl(0.085, 0.10, 0.58, pants, 0, -0.30, 0, leg, 7);
    limb.scale.z = 0.95;
    const sh = box(0.20, 0.11, 0.32, shoe, 0, -0.64, 0.05, leg);
    box(0.21, 0.035, 0.33, sole, 0, -0.70, 0.05, leg);
  }
  // hips
  const hips = cyl(0.20, 0.23, 0.16, pants, 0, 0.76, 0, body, 8);
  hips.scale.z = 0.78;

  // torso: tapered, shoulders wider than waist (not a cube)
  const torso = cyl(0.30, 0.24, 0.58, shirt, 0, 1.12, 0, body, 8);
  torso.scale.z = 0.72;
  // shoulder caps
  ball(0.11, shirt, -0.30, 1.36, 0, body, 0).scale.set(1.05, 0.85, 0.9);
  ball(0.11, shirt, 0.30, 1.36, 0, body, 0).scale.set(1.05, 0.85, 0.9);

  // arms with elbow groups
  function makeArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.34, 1.34, 0);
    body.add(shoulder);
    const sleeve = cyl(0.075, 0.085, 0.22, shirt, 0, -0.12, 0, shoulder, 7);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.24, 0);
    shoulder.add(elbow);
    cyl(0.058, 0.065, 0.26, skin, 0, -0.13, 0, elbow, 7);
    const hand = ball(0.085, skin, 0, -0.30, 0.015, elbow, 0);
    hand.scale.set(0.85, 1.15, 0.7);
    // thumb nub
    const thumb = ball(0.035, skin, side * -0.05, -0.28, 0.05, elbow, 0);
    thumb.scale.set(0.8, 1.1, 0.7);
    return { shoulder, elbow, hand };
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // neck
  cyl(0.075, 0.09, 0.12, skin, 0, 1.46, 0, body, 7);

  // head — rounded, slightly taller, not a cube
  const head = new THREE.Group();
  head.position.set(0, 1.78, 0);
  body.add(head);
  const skull = ball(0.34, skin, 0, 0.02, 0, head, 2);
  skull.scale.set(0.98, 1.08, 0.92);
  // jaw
  const jaw = ball(0.22, skin, 0, -0.16, 0.04, head, 1);
  jaw.scale.set(1.05, 0.72, 0.9);
  // ears
  ball(0.07, skin, -0.33, 0.0, 0, head, 0).scale.set(0.45, 0.9, 0.7);
  ball(0.07, skin, 0.33, 0.0, 0, head, 0).scale.set(0.45, 0.9, 0.7);
  // nose, small faceted
  const nose = ball(0.055, skinDark, 0, -0.02, 0.31, head, 0);
  nose.scale.set(0.75, 1.05, 1.15);

  // hair cap + fringe, closer to the reference silhouette
  const hair = ball(0.35, hairM, 0, 0.20, -0.06, head, 1);
  hair.scale.set(1.04, 0.62, 0.95);
  ball(0.11, hairM, -0.14, 0.32, 0.06, head, 0).scale.set(1.25, 0.55, 0.7);
  ball(0.11, hairM, 0.13, 0.33, 0.05, head, 0).scale.set(1.3, 0.52, 0.7);
  ball(0.08, hairM, 0.25, 0.26, 0.02, head, 0).scale.set(1.0, 0.65, 0.7);

  const eyeState = opts.eyes ?? "bloodshot";
  const eyeL = makeEye(head, -0.12, eyeState);
  const eyeR = makeEye(head, 0.12, eyeState);

  const browMat = mat(0x241820);
  const browL = box(0.16, 0.038, 0.03, browMat, -0.12, 0.195, 0.325, head);
  const browR = box(0.16, 0.038, 0.03, browMat, 0.12, 0.195, 0.325, head);
  browL.castShadow = false; browR.castShadow = false;

  // jaw / mouth for lip flap
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.18, 0.30);
  head.add(mouth);
  const lips = box(0.13, 0.028, 0.025, mat(0x5a2a2a), 0, 0, 0, mouth);
  lips.castShadow = false;
  const cavity = box(0.09, 0.05, 0.02, mat(0x3a1818), 0, -0.01, -0.005, mouth);
  cavity.castShadow = false;
  cavity.visible = false;

  if (opts.goatee !== false) {
    const goatee = ball(0.07, mat(0x3a2420), 0, -0.26, 0.24, head, 0);
    goatee.scale.set(1.15, 0.65, 0.55);
  }

  const parts = {
    root, body, head, jaw, torso,
    armL: armL.shoulder, armR: armR.shoulder,
    elbowL: armL.elbow, elbowR: armR.elbow,
    handL: armL.hand, handR: armR.hand,
    legL, legR, eyeL, eyeR, browL, browR, mouth, lips, cavity,
  };

  // optional vest
  const vest = new THREE.Group();
  body.add(vest);
  const vestMat = mat(opts.vestColor ?? 0x1f5fd1);
  const trim = mat(0xf4d03f);
  const front = cyl(0.315, 0.255, 0.56, vestMat, 0, 1.12, 0.01, vest, 8);
  front.scale.z = 0.78;
  box(0.045, 0.52, 0.02, trim, -0.07, 1.12, 0.23, vest);
  box(0.045, 0.52, 0.02, trim, 0.07, 1.12, 0.23, vest);
  const badge = box(0.28, 0.16, 0.018, mat(0xf5f5f0), 0.0, 1.22, 0.245, vest);
  parts.vest = vest;
  parts.badge = badge;
  vest.visible = !!opts.vest;

  if (opts.hat === "cap") {
    const cap = new THREE.Group();
    head.add(cap);
    cyl(0.33, 0.35, 0.16, mat(0x16213a), 0, 0.30, 0, cap, 8);
    const top = ball(0.33, mat(0x16213a), 0, 0.36, 0, cap, 1);
    top.scale.set(1.02, 0.32, 1.02);
    box(0.48, 0.03, 0.26, mat(0x16213a), 0, 0.24, 0.32, cap);
    box(0.16, 0.09, 0.025, mat(0xe8742a), 0, 0.32, 0.33, cap);
    parts.cap = cap;
  }

  // ---- v2.0 anchor sockets -------------------------------------------------
  // Named Object3D anchors so cameras, props, and the QA gate can find the
  // exact head, crown, hands, and chest instead of guessing coordinates.
  root.updateMatrixWorld(true);
  const headAnchor = new THREE.Object3D();
  headAnchor.name = "headAnchor";
  headAnchor.position.set(0, 0.02, 0); // skull center
  head.add(headAnchor);

  const headTopAnchor = new THREE.Object3D();
  headTopAnchor.name = "headTopAnchor";
  head.add(headTopAnchor);
  {
    // Crown = top of the head's own bounding box (includes hair, cap, bun...).
    head.updateMatrixWorld(true);
    const hb = new THREE.Box3().setFromObject(head);
    const c = hb.getCenter(new THREE.Vector3());
    const topWorld = new THREE.Vector3(c.x, hb.max.y, c.z);
    head.worldToLocal(topWorld);
    headTopAnchor.position.copy(topWorld);
  }

  // Hand sockets live inside the elbow (forearm) groups, at the hand mesh, so
  // anything parented to them follows shoulder + elbow rotation exactly.
  const leftHandSocket = new THREE.Object3D();
  leftHandSocket.name = "leftHandSocket";
  leftHandSocket.position.copy(armL.hand.position);
  armL.elbow.add(leftHandSocket);
  const rightHandSocket = new THREE.Object3D();
  rightHandSocket.name = "rightHandSocket";
  rightHandSocket.position.copy(armR.hand.position);
  armR.elbow.add(rightHandSocket);

  const chestAnchor = new THREE.Object3D();
  chestAnchor.name = "chestAnchor";
  chestAnchor.position.set(0, 1.2, 0.24);
  body.add(chestAnchor);

  Object.assign(parts, {
    headAnchor, headTopAnchor, leftHandSocket, rightHandSocket, chestAnchor,
    sockets: { headAnchor, headTopAnchor, leftHandSocket, rightHandSocket, chestAnchor },
  });
  root.userData.character = parts;

  // contact blob
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 18),
    new THREE.MeshBasicMaterial({ color: 0x6d8494, transparent: true, opacity: 0.32 })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.006;
  root.add(blob);

  return parts;
}

export function setBrows(ch, mood) {
  // mood: worried | angry | deadpan | surprised
  if (mood === "worried") {
    ch.browL.rotation.z = -0.42; ch.browR.rotation.z = 0.42;
    ch.browL.position.y = 0.19; ch.browR.position.y = 0.19;
  } else if (mood === "angry") {
    ch.browL.rotation.z = 0.38; ch.browR.rotation.z = -0.38;
    ch.browL.position.y = 0.155; ch.browR.position.y = 0.155;
  } else if (mood === "surprised") {
    ch.browL.rotation.z = 0.05; ch.browR.rotation.z = -0.05;
    ch.browL.position.y = 0.23; ch.browR.position.y = 0.23;
  } else {
    ch.browL.rotation.z = 0; ch.browR.rotation.z = 0;
    ch.browL.position.y = 0.175; ch.browR.position.y = 0.175;
  }
}

export function setJaw(ch, open) {
  const o = Math.max(0, Math.min(1, open));
  ch.mouth.scale.y = 1 + o * 2.4;
  ch.mouth.position.y = -0.18 - o * 0.025;
  ch.cavity.visible = o > 0.15;
  ch.jaw.position.y = -0.16 - o * 0.02;
}

export function setLookDownArms(ch) {
  // arms forward and slightly inward so both hands read in a look-down POV
  ch.armL.rotation.x = -1.35;
  ch.armR.rotation.x = -1.35;
  ch.armL.rotation.z = -0.55;
  ch.armR.rotation.z = 0.55;
  ch.elbowL.rotation.x = -0.55;
  ch.elbowR.rotation.x = -0.55;
}

// ---------------------------------------------------------------------------
// v2.0 held-prop parenting
// ---------------------------------------------------------------------------

/**
 * Parent `prop` to a character's hand socket so it moves with the arm.
 * side: "left" | "right" (also "L" / "R").
 * offset: optional { x, y, z, rx, ry, rz, scale } in socket-local space.
 * By default the prop keeps its current world transform (Object3D.attach);
 * pass offset.keepWorld = false to snap the prop origin onto the socket.
 */
export function attachPropToHand(character, side, prop, offset = {}) {
  if (!character || !prop) throw new Error("attachPropToHand: character and prop are required");
  const s = String(side || "right").toLowerCase();
  const socket = (s === "left" || s === "l") ? character.leftHandSocket : character.rightHandSocket;
  if (!socket) throw new Error("attachPropToHand: character has no hand socket (rebuild with v2.0 createCharacter)");
  socket.updateMatrixWorld(true);
  prop.updateMatrixWorld(true);
  if (offset.keepWorld === false) socket.add(prop);
  else socket.attach(prop);
  if (offset.x !== undefined || offset.y !== undefined || offset.z !== undefined) {
    if (offset.keepWorld === false || offset.absolute === true) {
      prop.position.set(offset.x ?? prop.position.x, offset.y ?? prop.position.y, offset.z ?? prop.position.z);
    } else {
      prop.position.x += offset.x ?? 0;
      prop.position.y += offset.y ?? 0;
      prop.position.z += offset.z ?? 0;
    }
  }
  if (offset.rx !== undefined) prop.rotation.x = offset.rx;
  if (offset.ry !== undefined) prop.rotation.y = offset.ry;
  if (offset.rz !== undefined) prop.rotation.z = offset.rz;
  if (offset.scale !== undefined) prop.scale.setScalar(offset.scale);
  prop.userData.heldBy = socket.name;
  prop.userData.heldSide = (s === "left" || s === "l") ? "left" : "right";
  socket.updateMatrixWorld(true);
  return socket;
}

/** World position of a named socket/anchor on a character. */
export function socketWorldPosition(character, name, target = new THREE.Vector3()) {
  const o = character && (character[name] || (character.sockets && character.sockets[name]));
  if (!o) throw new Error("socketWorldPosition: unknown socket " + name);
  o.updateMatrixWorld(true);
  return o.getWorldPosition(target);
}
