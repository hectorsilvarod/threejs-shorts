import * as THREE from "three";

// ---------------------------------------------------------------------------
// threejs-shorts v1.5 — Environmental Storytelling Edition
// Every set carries 5–6 unmistakable, location-defining hero props and crisp
// CanvasTexture signage so a viewer can name the place in the first second.
// ---------------------------------------------------------------------------

export const M = (color, opts = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.84, metalness: 0, ...opts });

export function box(w, h, d, material, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cyl(rt, rb, h, material, x, y, z, parent, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

const css = (c) => (typeof c === "number" ? "#" + c.toString(16).padStart(6, "0") : c);

/**
 * Crisp readable sign texture drawn on an HTML canvas -> THREE.CanvasTexture.
 * title: big header line. lines: array of strings (or {text, color}).
 * Colors accept "#rrggbb" strings or hex numbers.
 */
export function makeSignTexture(title, lines = [], bgColor = "#141b29", fgColor = "#ffffff", accentColor = "#f4c830", opts = {}) {
  const w = opts.w || 512;
  const h = opts.h || Math.max(160, (title ? 150 : 40) + lines.length * 78 + 40);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = css(bgColor);
  g.fillRect(0, 0, w, h);
  if (opts.border !== false) {
    g.strokeStyle = css(accentColor);
    g.lineWidth = Math.round(w * 0.025);
    g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  let y = 30;
  const fit = (text, px, weight = 900) => {
    let size = px;
    do {
      g.font = weight + " " + size + "px Montserrat, Arial, sans-serif";
      if (g.measureText(text).width <= w * 0.86) break;
      size -= 2;
    } while (size > 10);
  };
  if (title) {
    const bandH = opts.titleBand === false ? 0 : 118;
    if (bandH) {
      g.fillStyle = css(accentColor);
      g.fillRect(16, 16, w - 32, bandH);
    }
    fit(title, opts.titleSize || 64);
    g.fillStyle = bandH ? css(opts.titleColor || bgColor) : css(accentColor);
    g.fillText(title, w / 2, 16 + (bandH || 90) / 2 + 2);
    y = 16 + (bandH || 90) + 14;
  }
  const rowH = (h - y - 24) / Math.max(1, lines.length);
  lines.forEach((ln, i) => {
    const text = typeof ln === "string" ? ln : ln.text;
    const col = typeof ln === "string" ? fgColor : (ln.color || fgColor);
    fit(text, opts.lineSize || Math.min(58, rowH * 0.72), 800);
    g.fillStyle = css(col);
    const ly = y + rowH * (i + 0.5);
    g.fillText(text, w / 2, ly);
    if (opts.rules && i < lines.length - 1) {
      g.strokeStyle = "rgba(255,255,255,0.18)";
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(w * 0.1, y + rowH * (i + 1)); g.lineTo(w * 0.9, y + rowH * (i + 1)); g.stroke();
    }
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData.aspect = w / h;
  return tex;
}

/** Sign board: a thin box whose front (+Z) face shows the texture. glow>0 makes it backlit. */
export function signBoard(tex, w, h, parent, x, y, z, { glow = 0.0, depth = 0.06, frame = 0x1a1f28, rotY = 0 } = {}) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.y = rotY;
  parent.add(grp);
  box(w + 0.08, h + 0.08, depth, M(frame, { roughness: 0.5 }), 0, 0, 0, grp);
  const faceMat = new THREE.MeshStandardMaterial({
    map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow, roughness: 0.45,
  });
  const side = M(frame);
  const face = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), [side, side, side, side, faceMat, side]);
  face.position.z = depth / 2 + 0.006;
  grp.add(face);
  grp.face = face;
  return grp;
}

/** Round analog wall clock with tick marks and hands (hour, minute). */
export function wallClock(parent, x, y, z, { r = 0.32, hour = 10, minute = 10, rotY = 0 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
  const rim = cyl(r, r, 0.06, M(0x26303c), 0, 0, 0, g, 20);
  rim.rotation.x = Math.PI / 2;
  const face = cyl(r * 0.88, r * 0.88, 0.07, M(0xfafaf6), 0, 0, 0.005, g, 20);
  face.rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const t = box(i % 3 === 0 ? 0.035 : 0.02, 0.06, 0.012, M(0x1a1a1a), Math.sin(a) * r * 0.72, Math.cos(a) * r * 0.72, 0.045, g);
    t.rotation.z = -a;
  }
  const ha = ((hour % 12) + minute / 60) / 12 * Math.PI * 2;
  const ma = (minute / 60) * Math.PI * 2;
  const hh = new THREE.Group(); g.add(hh); hh.rotation.z = -ha;
  box(0.035, r * 0.45, 0.012, M(0x111111), 0, r * 0.22, 0.05, hh);
  const mh = new THREE.Group(); g.add(mh); mh.rotation.z = -ma;
  box(0.025, r * 0.66, 0.012, M(0x111111), 0, r * 0.33, 0.056, mh);
  return g;
}

function floorPlane(scene, color, size = 28) {
  const f = new THREE.Mesh(new THREE.PlaneGeometry(size, size), M(color));
  f.rotation.x = -Math.PI / 2;
  f.receiveShadow = true;
  scene.add(f);
  return f;
}

function lights(scene, sky = 0xeaf4ff, ground = 0x8a9aaa, intensity = 1.15) {
  scene.add(new THREE.HemisphereLight(sky, ground, intensity));
  const sun = new THREE.DirectionalLight(0xfff8ee, 1.45);
  sun.position.set(2.5, 8, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -8; sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -8;
  sun.shadow.bias = -0.0008;
  sun.shadow.intensity = 0.4;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xd6ecff, 0.4);
  fill.position.set(-4, 3, 5);
  scene.add(fill);
}

function shelf(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(2.4, 2.5, 0.5, M(0x5f7d90), 0, 1.25, -0.18, g);
  const colors = [0xe23b3b, 0xf2c230, 0x3b7be2, 0x3bb36a, 0xe26ab0, 0xf28a2a];
  for (let s = 0; s < 4; s++) {
    box(2.4, 0.05, 0.55, M(0x8fa3b3), 0, 0.32 + s * 0.58, 0.04, g);
    for (let k = 0; k < 5; k++) {
      box(0.32, 0.38, 0.26, M(colors[(s + k) % colors.length]), -0.9 + k * 0.44, 0.54 + s * 0.58, 0.08, g);
    }
  }
  return g;
}

function aisleSign(parent, text, x, y, z, rotY = 0, bg = "#c8202a") {
  const tex = makeSignTexture(null, [text], bg, "#ffffff", "#ffffff", { w: 512, h: 128, border: false, lineSize: 70 });
  return signBoard(tex, 1.5, 0.38, parent, x, y, z, { glow: 0.25, rotY });
}

function hangingSign(parent, text, x, y, z, bg = "#1d4f8f") {
  box(0.03, 0.6, 0.03, M(0x888888), x - 0.6, y + 0.45, z, parent);
  box(0.03, 0.6, 0.03, M(0x888888), x + 0.6, y + 0.45, z, parent);
  return aisleSign(parent, text, x, y, z, 0, bg);
}

export function buildSet(scene, name = "convenience") {
  const root = new THREE.Group();
  scene.add(root);
  scene.userData.shortsSet = name;
  if (name === "diner") return diner(scene, root);
  if (name === "elevator") return elevator(scene, root);
  if (name === "drive_thru") return driveThru(scene, root);
  if (name === "waiting_room") return waitingRoom(scene, root);
  if (name === "grocery") return grocery(scene, root);
  return convenience(scene, root);
}

// ---------------------------------------------------------------- grocery / convenience
function convenience(scene, root) {
  scene.background = new THREE.Color(0x9fb4c4);
  lights(scene);
  floorPlane(scene, 0xd5e2ea);
  for (let i = -6; i <= 6; i++) {
    box(0.02, 0.004, 16, M(0xb7c8d4), i * 0.9, 0.002, 0, root);
    box(16, 0.004, 0.02, M(0xb7c8d4), 0, 0.002, i * 0.9, root);
  }
  box(20, 5.6, 0.22, M(0x1f7f86), 0, 2.8, -5.6, root);
  box(20, 1.0, 0.24, M(0x17656c), 0, 0.5, -5.55, root);
  box(20, 0.14, 0.26, M(0xe8742a), 0, 3.3, -5.46, root);
  box(0.22, 5.6, 16, M(0x1f7f86), -6.6, 2.8, 0, root);
  box(0.22, 5.6, 16, M(0x1f7f86), 6.6, 2.8, 0, root);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), M(0xa9bccb));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 5.1;
  root.add(ceil);
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e0, emissiveIntensity: 1.4, flatShading: true });
  for (let row = 0; row < 2; row++) {
    for (let col = -2; col <= 2; col++) {
      const p = box(1.6, 0.05, 0.32, lightMat, col * 2.2, 5.02, -3.4 + row * 2.8, root);
      p.castShadow = false;
    }
  }
  shelf(root, -3.8, -5.1);
  shelf(root, 3.9, -5.1);
  shelf(root, -6.1, -1.6, Math.PI / 2);
  // self-checkout kiosk
  box(0.7, 1.05, 0.62, M(0xd5dbe1), 0.85, 0.52, 0.15, root);
  box(0.78, 0.08, 0.7, M(0xc5ced6), 0.85, 1.08, 0.15, root);
  const screen = box(0.62, 0.46, 0.05, new THREE.MeshStandardMaterial({ color: 0x0b3a66, emissive: 0x1e78c8, emissiveIntensity: 0.85, flatShading: true }), 0.85, 1.55, -0.05, root);
  screen.rotation.x = -0.25;
  box(0.08, 0.42, 0.08, M(0x8a96a3), 0.85, 1.28, -0.02, root);
  box(0.42, 0.02, 0.28, M(0x222831), 0.85, 1.13, 0.22, root);
  // v1.5 signage
  hangingSign(root, "SELF CHECKOUT", 0.85, 3.25, 0.1, "#c8202a");
  aisleSign(root, "AISLE 4 • SNACKS", -3.8, 2.85, -4.8);
  aisleSign(root, "AISLE 5 • DRINKS", 3.9, 2.85, -4.8, 0, "#1d4f8f");
  const kTex = makeSignTexture(null, ["SELF", "CHECKOUT"], "#0b3a66", "#ffffff", "#ffffff", { w: 256, h: 192, border: false });
  const ks = signBoard(kTex, 0.5, 0.36, root, 0.85, 1.55, -0.015, { glow: 0.9 });
  ks.rotation.x = -0.25;
  return { name: "convenience", root };
}

function grocery(scene, root) {
  // Bright fluorescent grocery store — Aisle 4 (Snacks & Cheese)
  scene.background = new THREE.Color(0xdce6ec);
  lights(scene, 0xf8fbff, 0x9aa6b2, 1.28);
  floorPlane(scene, 0xe8e5dc, 30);
  // tile grid lines
  for (let i = -8; i <= 8; i++) {
    box(0.02, 0.004, 20, M(0xd0ccc2), i * 1.1, 0.002, 0, root);
    box(20, 0.004, 0.02, M(0xd0ccc2), 0, 0.002, i * 1.1, root);
  }
  // walls + fluorescent ceiling
  box(16, 4.8, 0.2, M(0xf0f2f0), 0, 2.4, -6.2, root);
  box(16, 0.45, 0.24, M(0x2e7d32), 0, 4.35, -6.16, root);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(16, 18), M(0xe6ecf0));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 4.6, 0); root.add(ceil);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4fbff, emissiveIntensity: 1.5 });
  for (const z of [-4.2, -1.6, 1.0, 3.6]) {
    box(2.8, 0.06, 0.22, M(0xc8d0d6), 0, 4.55, z, root);
    box(2.6, 0.04, 0.14, tubeMat, 0, 4.51, z, root);
  }
  // Stocked grocery shelves forming Aisle 4 (left x=-2.7, right x=2.7)
  for (const z of [-4.0, -1.2, 1.6]) {
    shelf(root, -2.75, z, Math.PI / 2);
    shelf(root, 2.75, z, -Math.PI / 2);
  }
  // Price tag strips along shelf edges
  for (const sx of [-2.35, 2.35]) {
    for (const y of [0.55, 1.15, 1.75]) {
      box(0.03, 0.055, 7.6, M(0xf4c830), sx, y, -1.2, root);
    }
  }
  // Hero Prop 1: Overhead AISLE 4 · SNACKS & CHEESE hanging sign
  const a4Tex = makeSignTexture("AISLE 4", ["SNACKS & CHEESE"], "#1d5e2a", "#ffffff", "#f4c830", { w: 640, h: 260, titleSize: 78, lineSize: 54 });
  signBoard(a4Tex, 2.5, 0.95, root, 0, 3.65, -2.2, { glow: 0.35, frame: 0x163d1e });
  for (const dx of [-0.95, 0.95]) cyl(0.015, 0.015, 0.75, M(0x707880), dx, 4.35, -2.2, root, 6);
  // Secondary back-wall sign: DAIRY & DELI
  const deliTex = makeSignTexture(null, ["DAIRY  •  DELI  •  CHECKOUT →"], "#c8202a", "#ffffff", "#f4c830", { w: 960, h: 160, lineSize: 64 });
  signBoard(deliTex, 4.6, 0.75, root, 0, 3.6, -6.05, { glow: 0.25, frame: 0x7c141a });
  // Hero Prop 2: Security dome camera on ceiling
  const cam = new THREE.Group(); cam.position.set(1.35, 4.48, -3.4); root.add(cam);
  cyl(0.18, 0.2, 0.1, M(0x2b3038), 0, 0, 0, cam, 12);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.15, metalness: 0.7 }));
  dome.position.y = -0.04; cam.add(dome);
  const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 2.2 }));
  recLed.position.set(-0.08, -0.08, 0.12); cam.add(recLed);
  // Hero Prop 3: Squeaky shopping cart
  const cart = new THREE.Group(); cart.position.set(-1.35, 0, 1.35); cart.rotation.y = 0.2; root.add(cart);
  const wire = M(0xb8c2cc, { metalness: 0.55, roughness: 0.3 });
  box(0.76, 0.04, 0.52, wire, 0, 0.44, 0, cart);
  box(0.76, 0.44, 0.04, wire, 0, 0.66, -0.25, cart);
  box(0.76, 0.44, 0.04, wire, 0, 0.66, 0.25, cart);
  box(0.04, 0.44, 0.52, wire, -0.37, 0.66, 0, cart);
  box(0.04, 0.44, 0.52, wire, 0.37, 0.66, 0, cart);
  for (const [x, z] of [[-0.32, -0.22], [0.32, -0.22], [-0.32, 0.22], [0.32, 0.22]]) {
    cyl(0.06, 0.06, 0.04, M(0x222222), x, 0.06, z, cart, 8).rotation.x = Math.PI / 2;
    box(0.035, 0.38, 0.035, wire, x, 0.25, z, cart);
  }
  box(0.04, 0.04, 0.54, M(0xc8202a), -0.44, 0.96, 0, cart); // red handle bar
  box(0.035, 0.34, 0.035, wire, -0.4, 0.82, -0.22, cart);
  box(0.035, 0.34, 0.035, wire, -0.4, 0.82, 0.22, cart);
  // Hero Prop 4: FREE SAMPLES folding table with toothpick cheese tray & sneeze guard
  const sampleTbl = new THREE.Group(); sampleTbl.position.set(1.25, 0, -1.55); root.add(sampleTbl);
  box(1.15, 0.84, 0.68, M(0xb82424), 0, 0.42, 0, sampleTbl); // red skirted table
  box(1.2, 0.06, 0.72, M(0xf4f2ec), 0, 0.86, 0, sampleTbl);
  const fsTex = makeSignTexture("FREE", ["SAMPLES!"], "#f4c830", "#b82424", "#b82424", { w: 420, h: 240, titleSize: 82, lineSize: 64 });
  signBoard(fsTex, 0.96, 0.54, sampleTbl, 0, 0.46, 0.36, { depth: 0.03, frame: 0xffffff });
  // sneeze guard
  box(0.92, 0.38, 0.03, new THREE.MeshStandardMaterial({ color: 0xd8eef8, transparent: true, opacity: 0.38, roughness: 0.1 }), 0, 1.08, 0.18, sampleTbl);
  // toothpick cheese tray
  box(0.46, 0.03, 0.32, M(0xd8dde2, { metalness: 0.6 }), -0.18, 0.91, -0.02, sampleTbl);
  for (let i = 0; i < 6; i++) {
    const cx = -0.32 + (i % 3) * 0.13, cz = -0.08 + Math.floor(i / 3) * 0.12;
    box(0.06, 0.06, 0.06, M(0xf5b82e), cx, 0.955, cz, sampleTbl);
    cyl(0.004, 0.004, 0.08, M(0xe6d4a8), cx, 1.01, cz, sampleTbl, 5);
  }
  // mini crockpot on sample table
  cyl(0.16, 0.15, 0.22, M(0x282c34, { metalness: 0.4 }), 0.3, 1.0, -0.04, sampleTbl, 10);
  cyl(0.15, 0.15, 0.04, M(0xd8dde2, { metalness: 0.6 }), 0.3, 1.13, -0.04, sampleTbl, 10);
  // v2.0: baseboard along the back wall so wide checkout shots don't look unfinished.
  baseboardTrim(root, 0, 0, -6.08, 16, { color: 0x9aa3a8 });
  return { name: "grocery", root, cart, sampleTbl, cam };
}

// ---------------------------------------------------------------- diner
function diner(scene, root) {
  scene.background = new THREE.Color(0x0d1220);
  lights(scene, 0xffe6c8, 0x6a5048);
  floorPlane(scene, 0xe8e2d6);
  for (let i = -6; i <= 6; i += 1) box(0.5, 0.004, 16, M(i % 2 ? 0x2b2b30 : 0xe8e2d6), i * 0.5 + 0.25, 0.002, 0, root);
  box(16, 4.6, 0.2, M(0x8c3b3b), 0, 2.3, -4.4, root);
  box(16, 0.18, 0.22, M(0xf2d27a), 0, 3.3, -4.28, root);
  // big night windows with blinds behind the booths
  for (const x of [-4.2, 4.2]) {
    box(2.6, 1.6, 0.06, new THREE.MeshStandardMaterial({ color: 0x0a1830, emissive: 0x14284a, emissiveIntensity: 0.6 }), x, 2.4, -4.27, root);
  }
  // counter
  box(5.2, 1.05, 0.8, M(0xd9c3a0), 0, 0.52, -1.6, root);
  box(5.4, 0.08, 0.95, M(0x6b3a2a), 0, 1.08, -1.6, root);
  for (const x of [-1.6, -0.5, 0.6, 1.7]) {
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 8), M(0xc44536));
    seat.position.set(x, 0.72, -0.7);
    root.add(seat);
    cyl(0.04, 0.05, 0.68, M(0x888888), x, 0.34, -0.7, root, 6);
  }
  // booths (left and right) with tables
  for (const [x, s] of [[-3.6, 1], [3.6, -1]]) {
    for (const dz of [-0.55, 0.75]) {
      box(1.8, 0.45, 0.6, M(0xc44536), x, 0.4, 0.6 + dz, root);
      box(1.8, 1.1, 0.14, M(0xa3342c), x, 0.95, 0.6 + dz + (dz < 0 ? -0.3 : 0.3), root);
    }
    box(1.5, 0.06, 0.8, M(0xf1ece2), x, 0.76, 0.7, root);
    box(0.12, 0.72, 0.12, M(0x888888), x, 0.38, 0.7, root);
    // condiments + napkin dispenser + mini menu card
    box(0.08, 0.2, 0.08, M(0xc8202a), x - 0.3, 0.89, 0.7, root);
    box(0.08, 0.18, 0.08, M(0xf4c830), x - 0.18, 0.88, 0.7, root);
    box(0.2, 0.14, 0.12, M(0xb8c2cc, { metalness: 0.4 }), x + 0.3, 0.86, 0.7, root);
    const mt = makeSignTexture("MENU", ["BURGERS", "SHAKES"], "#fff7e0", "#3a2a1e", "#c44536", { w: 256, h: 320 });
    const card = signBoard(mt, 0.22, 0.28, root, x + 0.05, 0.93, 0.62, { depth: 0.02 });
    card.rotation.x = -0.2;
  }
  // neon OPEN 24 HRS sign in the window
  const neon = makeSignTexture(null, [{ text: "OPEN", color: "#ff4d6d" }, { text: "24 HRS", color: "#5ad7ff" }], "#0a0f1c", "#ffffff", "#ff4d6d", { w: 384, h: 300 });
  signBoard(neon, 1.3, 1.0, root, -4.2, 2.45, -4.2, { glow: 1.4, frame: 0x05070c });
  // menu board above counter
  const menu = makeSignTexture("DINER MENU", ["BURGER $6", "FRIES $3", "SHAKE $4", "COFFEE $2"], "#1b1b22", "#ffffff", "#f2d27a", { w: 640, h: 520, rules: true });
  signBoard(menu, 2.6, 2.1, root, 0, 3.0, -4.25, { glow: 0.35 });
  wallClock(root, 2.6, 3.6, -4.26, { r: 0.3, hour: 2, minute: 50 });
  // pie display case on counter
  box(0.9, 0.5, 0.5, M(0xdde8ee, { transparent: true, opacity: 0.45 }), 1.9, 1.37, -1.6, root);
  cyl(0.16, 0.16, 0.08, M(0xd9a15b), 1.9, 1.17, -1.6, root, 10);
  // pendant lamps
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffd98a, emissiveIntensity: 1.2 });
  for (const x of [-3.6, 3.6]) {
    cyl(0.02, 0.02, 1.0, M(0x222222), x, 4.0, 0.7, root, 6);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.26, 10, 1, true), M(0x2e6b4f, { side: THREE.DoubleSide }));
    shade.position.set(x, 3.45, 0.7); root.add(shade);
    cyl(0.08, 0.08, 0.04, lamp, x, 3.34, 0.7, root, 8);
  }
  return { name: "diner", root };
}

// ---------------------------------------------------------------- elevator
function elevator(scene, root) {
  scene.background = new THREE.Color(0x1a1e28);
  lights(scene, 0xdde6f2, 0x555a66);
  floorPlane(scene, 0x6d727a, 8);
  const steel = M(0xb7c0c8, { metalness: 0.55, roughness: 0.35 });
  // back wall = doors with center seam
  box(1.5, 3.0, 0.08, steel, -0.77, 1.5, -1.5, root);
  box(1.5, 3.0, 0.08, steel, 0.77, 1.5, -1.5, root);
  box(0.04, 3.0, 0.1, M(0x3d444c), 0, 1.5, -1.47, root);
  box(3.2, 0.4, 0.12, steel, 0, 3.2, -1.5, root);
  box(0.12, 3.4, 3.2, M(0xa7b0b8, { metalness: 0.5, roughness: 0.4 }), -1.55, 1.7, 0, root);
  box(0.12, 3.4, 3.2, M(0xa7b0b8, { metalness: 0.5, roughness: 0.4 }), 1.55, 1.7, 0, root);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), M(0xcfd6dc));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.3;
  root.add(ceil);
  // overhead panel light
  box(1.4, 0.04, 0.9, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 1.3 }), 0, 3.26, 0, root);
  // glowing red LED floor display above doors
  const led = makeSignTexture(null, [{ text: "▲  14", color: "#ff3b30" }], "#080808", "#ff3b30", "#222222", { w: 384, h: 160, border: false, lineSize: 110 });
  signBoard(led, 0.8, 0.32, root, 0, 3.18, -1.42, { glow: 1.3, frame: 0x111111 });
  // illuminated button panel on right wall
  box(0.06, 1.1, 0.42, M(0x2c333c), 1.46, 1.35, -0.5, root);
  for (let i = 0; i < 8; i++) {
    const col = i % 2, row = Math.floor(i / 2);
    const lit = i === 5;
    const b = cyl(0.045, 0.045, 0.02, new THREE.MeshStandardMaterial({ color: lit ? 0xffd24a : 0xd0d5da, emissive: lit ? 0xffb020 : 0x555555, emissiveIntensity: lit ? 1.4 : 0.2 }), 1.42, 1.05 + row * 0.2, -0.6 + col * 0.2, root, 12);
    b.rotation.z = Math.PI / 2;
  }
  const alarm = cyl(0.05, 0.05, 0.02, new THREE.MeshStandardMaterial({ color: 0xd82020, emissive: 0x801010, emissiveIntensity: 0.6 }), 1.42, 1.9, -0.5, root, 12);
  alarm.rotation.z = Math.PI / 2;
  // MAX CAPACITY plaque
  const cap = makeSignTexture(null, ["MAX CAPACITY", "2500 LBS", "16 PERSONS"], "#c9a24a", "#1a1a1a", "#8a6a22", { w: 384, h: 256, lineSize: 56 });
  signBoard(cap, 0.5, 0.34, root, 1.45, 2.25, -0.5, { rotY: -Math.PI / 2, frame: 0x8a6a22 });
  // inspection certificate
  const cert = makeSignTexture(null, ["CERTIFICATE", "OF INSPECTION"], "#f4f1e6", "#333333", "#999999", { w: 256, h: 320, lineSize: 40 });
  signBoard(cert, 0.26, 0.32, root, -1.47, 2.0, -0.6, { rotY: Math.PI / 2 });
  // metal handrails on side and back-side walls
  const rail = M(0xd8dee4, { metalness: 0.7, roughness: 0.25 });
  for (const x of [-1.46, 1.46]) {
    const r = cyl(0.03, 0.03, 2.4, rail, x, 0.95, 0.1, root, 8);
    r.rotation.x = Math.PI / 2;
    for (const z of [-0.8, 1.0]) { const b = cyl(0.02, 0.02, 0.08, rail, x + (x < 0 ? 0.04 : -0.04), 0.95, z, root, 6); b.rotation.z = Math.PI / 2; }
  }
  return { name: "elevator", root };
}

// ---------------------------------------------------------------- drive-thru
// Layout: building front wall at z = 0 (inside the restaurant is -Z, the lane is +Z).
// The customer's car is parked in the lane with its driver side (-Z) facing the building.
export function buildCar(parent, { x = 0.2, z = 2.35, paint = 0xb8c2cc, cutaway = true } = {}) {
  const car = new THREE.Group();
  car.position.set(x, 0, z);
  parent.add(car);
  const carPaint = M(paint, { metalness: 0.35, roughness: 0.42 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fc4e0, transparent: true, opacity: 0.22, roughness: 0.1, metalness: 0.1 });
  const tire = M(0x17191e, { roughness: 0.9 });
  const interior = M(0x2a2e36, { roughness: 0.9 });
  // lower body + cabin floor
  box(3.9, 0.5, 1.7, carPaint, 0, 0.55, 0, car);
  box(3.6, 0.16, 1.5, interior, 0, 0.5, 0, car); // cabin floor (top ~0.58)
  // hood (front = +X) and trunk
  box(1.0, 0.14, 1.62, carPaint, 1.45, 0.86, 0, car);
  box(0.7, 0.14, 1.62, carPaint, -1.6, 0.88, 0, car);
  // beltline sides: driver side (-Z) door is LOW/open window so we can see in; passenger side (+Z)
  box(2.3, 0.42, 0.08, carPaint, -0.05, 0.98, -0.84, car); // driver door (window rolled down)
  box(2.3, 0.42, 0.08, carPaint, -0.05, 0.98, 0.84, car);
  box(2.3, 0.62, 0.04, glass, -0.05, 1.5, 0.84, car); // passenger glass
  // pillars + roof rails (cutaway roof so overhead / side cameras read the interior)
  for (const zz of [-0.8, 0.8]) {
    const a = box(0.1, 0.95, 0.1, carPaint, 0.95, 1.38, zz, car); a.rotation.z = 0.35;
    box(0.1, 0.9, 0.1, carPaint, -0.1, 1.4, zz, car);
    const c = box(0.1, 0.9, 0.1, carPaint, -1.15, 1.38, zz, car); c.rotation.z = -0.3;
    if (cutaway) box(2.3, 0.06, 0.08, carPaint, -0.1, 1.84, zz, car);
  }
  if (!cutaway) box(2.2, 0.08, 1.7, carPaint, -0.1, 1.86, 0, car);
  // windshield + rear window (tinted glass)
  const ws = box(0.04, 0.9, 1.55, glass, 0.98, 1.38, 0, car); ws.rotation.z = 0.35;
  const rw = box(0.04, 0.85, 1.55, glass, -1.18, 1.38, 0, car); rw.rotation.z = -0.3;
  // dashboard across the front of the cabin
  box(0.42, 0.3, 1.5, M(0x1f232b), 0.72, 1.02, 0, car);
  box(0.46, 0.06, 1.54, M(0x15181e), 0.72, 1.19, 0, car);
  // glowing green digital dash clock "3:04 AM"
  const clk = makeSignTexture(null, [{ text: "3:04 AM", color: "#39ff6a" }], "#04140a", "#39ff6a", "#04140a", { w: 320, h: 120, border: false, lineSize: 84 });
  const clkMesh = signBoard(clk, 0.3, 0.11, car, 0.49, 1.04, -0.36, { glow: 1.6, depth: 0.02, frame: 0x050505 });
  clkMesh.rotation.y = -Math.PI / 2;
  // steering wheel in front of the driver (driver sits at -Z side), tilted toward driver
  const wheel = new THREE.Group();
  wheel.position.set(0.36, 1.12, -0.4);
  wheel.rotation.z = Math.PI / 2 - 0.45; // column points toward +X, wheel faces driver (-X)
  car.add(wheel);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.028, 8, 20), M(0x111318));
  wheel.add(rim);
  box(0.36, 0.03, 0.025, M(0x1b1e24), 0, 0, 0, wheel);
  box(0.03, 0.18, 0.025, M(0x1b1e24), 0, -0.09, 0, wheel);
  cyl(0.06, 0.06, 0.03, M(0x2a2e36), 0, 0, 0.0, wheel, 10).rotation.x = Math.PI / 2;
  const col = cyl(0.035, 0.035, 0.3, M(0x1b1e24), 0.5, 1.06, -0.4, car, 8);
  col.rotation.z = Math.PI / 2 - 0.45;
  // seats
  for (const zz of [-0.4, 0.4]) {
    box(0.5, 0.14, 0.52, M(0x3a3f4a), -0.25, 0.72, zz, car);
    const back = box(0.12, 0.7, 0.52, M(0x343943), -0.52, 1.1, zz, car);
    back.rotation.z = -0.12;
    box(0.1, 0.2, 0.26, M(0x343943), -0.56, 1.55, zz, car);
  }
  // rearview mirror
  box(0.04, 0.1, 0.28, M(0x111318), 0.86, 1.66, 0, car);
  // side mirror on driver door
  box(0.12, 0.1, 0.16, carPaint, 0.8, 1.2, -0.96, car);
  // lights
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff5cc, emissiveIntensity: 1.8 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.4 });
  for (const zz of [-0.55, 0.55]) {
    box(0.06, 0.18, 0.34, headMat, 1.96, 0.66, zz, car);
    box(0.06, 0.18, 0.34, tailMat, -1.96, 0.68, zz, car);
  }
  for (const wx of [-1.2, 1.25]) {
    for (const wz of [-0.86, 0.86]) {
      const w = cyl(0.33, 0.33, 0.2, tire, wx, 0.33, wz, car, 12);
      w.rotation.x = Math.PI / 2;
      const hub = cyl(0.16, 0.16, 0.22, M(0xd6dce2, { metalness: 0.5 }), wx, 0.33, wz, car, 8);
      hub.rotation.x = Math.PI / 2;
    }
  }
  car.userData.driverSeat = new THREE.Vector3(x - 0.25, 0.2, z - 0.4);
  car.userData.wheel = wheel;
  return car;
}

export function buildMenuBoard(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(0.16, 1.0, 0.16, M(0x303640), -0.55, 0.5, 0, g);
  box(0.16, 1.0, 0.16, M(0x303640), 0.55, 0.5, 0, g);
  const tex = makeSignTexture("DRIVE-THRU MENU", ["BURGER $4", "FRIES $2", "TACOS $3", "SHAKES $4"], "#121826", "#ffffff", "#f4c830", { w: 512, h: 640, rules: true });
  signBoard(tex, 1.45, 1.8, g, 0, 1.85, 0, { glow: 0.95, frame: 0x0c1018, depth: 0.14 });
  // little lamp hood on top
  box(1.6, 0.08, 0.36, M(0x0c1018), 0, 2.82, 0.08, g);
  const lamp = new THREE.PointLight(0xffe2a0, 1.2, 4);
  lamp.position.set(0, 2.4, 0.8);
  g.add(lamp);
  return g;
}

export function buildSpeakerPost(parent, x, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(0.14, 1.25, 0.14, M(0x4a4f58, { metalness: 0.4 }), 0, 0.62, 0, g);
  box(0.46, 0.62, 0.26, M(0x23272f), 0, 1.5, 0, g);
  // silver speaker grille
  box(0.32, 0.26, 0.02, M(0xb8c0c8, { metalness: 0.7, roughness: 0.3 }), 0, 1.42, 0.135, g);
  for (let i = 0; i < 4; i++) box(0.28, 0.015, 0.01, M(0x3a3f48), 0, 1.33 + i * 0.06, 0.15, g);
  // glowing red ORDER HERE mic light
  const red = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1010, emissiveIntensity: 2.2 });
  cyl(0.035, 0.035, 0.02, red, 0.15, 1.72, 0.135, g, 10).rotation.x = Math.PI / 2;
  const tex = makeSignTexture(null, ["ORDER HERE"], "#23272f", "#ff4a3d", "#23272f", { w: 320, h: 80, border: false, lineSize: 52 });
  signBoard(tex, 0.36, 0.09, g, -0.03, 1.72, 0.13, { glow: 1.0, depth: 0.01, frame: 0x23272f });
  return g;
}

function driveThru(scene, root) {
  scene.background = new THREE.Color(0x070c18);
  scene.add(new THREE.HemisphereLight(0x8aa0c8, 0x2a3140, 0.9));
  const moon = new THREE.DirectionalLight(0xbcd0ff, 0.7);
  moon.position.set(-3, 7, 5);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  scene.add(moon);
  const warm = new THREE.PointLight(0xffe2b0, 2.4, 9);
  warm.position.set(0, 2.4, 0.9);
  scene.add(warm);

  // asphalt + lane markings
  floorPlane(scene, 0x2a2f37, 40);
  box(16, 0.01, 0.12, M(0xe6b822), 0, 0.008, 3.45, root);
  box(16, 0.01, 0.12, M(0xe6b822), 0, 0.008, 1.25, root);
  // night sky stars
  const starMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff });
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), starMat);
    s.position.set(-12 + ((i * 37) % 24), 5 + ((i * 13) % 6), -6 - ((i * 7) % 4));
    root.add(s);
  }

  // building
  const wall = M(0xc9b48c);
  box(9, 1.02, 0.24, wall, 0.6, 0.51, 0, root);
  box(9, 1.5, 0.24, wall, 0.6, 3.05, 0, root);
  box(2.2, 1.3, 0.24, wall, -2.8, 1.66, 0, root);
  box(3.4, 1.3, 0.24, wall, 3.4, 1.66, 0, root);
  box(9.2, 0.3, 0.5, M(0xb82424), 0.6, 2.5, 0.16, root);
  box(9.2, 0.08, 0.52, M(0xf4c830), 0.6, 2.34, 0.17, root);
  const frame = M(0x202630, { metalness: 0.4, roughness: 0.4 });
  box(1.98, 0.08, 0.3, frame, 0, 2.3, 0, root);
  box(1.98, 0.08, 0.3, frame, 0, 1.02, 0, root);
  box(0.08, 1.3, 0.3, frame, -0.95, 1.66, 0, root);
  box(0.08, 1.3, 0.3, frame, 0.95, 1.66, 0, root);
  // warm glowing interior seen through the pickup window
  box(5.4, 3.4, 0.1, new THREE.MeshStandardMaterial({ color: 0xf3e6c8, emissive: 0xffdca0, emissiveIntensity: 0.55 }), 0.6, 1.7, -2.4, root);
  box(5.4, 0.04, 2.4, M(0xc8ccd0), 0.6, 0.02, -1.2, root);
  box(2.2, 0.9, 0.5, M(0x8a95a0, { metalness: 0.3 }), 0.2, 0.45, -1.6, root); // kitchen line
  box(1.0, 0.18, 0.4, M(0xd8402e), 0.2, 1.9, -2.2, root); // heat lamp
  // steel counter at the window
  box(1.9, 0.08, 0.6, M(0xb8c2cc, { metalness: 0.55, roughness: 0.3 }), 0, 1.0, -0.2, root);
  // signs: DRIVE-THRU above window, PICK UP on the right pier
  const dt = makeSignTexture(null, ["DRIVE-THRU"], "#181e2c", "#ff3b2f", "#f4c830", { w: 640, h: 150, lineSize: 100 });
  signBoard(dt, 2.4, 0.56, root, 0, 3.05, 0.2, { glow: 1.1 });
  const pu = makeSignTexture(null, ["PICK UP", "WINDOW"], "#f4c830", "#b82424", "#b82424", { w: 320, h: 220, lineSize: 70 });
  signBoard(pu, 0.8, 0.55, root, 1.75, 1.75, 0.14, { glow: 0.5 });
  // brown paper bag on the counter ledge
  box(0.26, 0.34, 0.18, M(0xc89d66), 0.55, 1.2, 0.05, root);

  buildMenuBoard(root, -2.75, 1.35, 0.35);
  buildSpeakerPost(root, -1.75, 1.2, 0.2);
  const car = buildCar(root, { x: 0.15, z: 2.35 });

  // impatient car behind with headlights on
  const behind = new THREE.Group();
  behind.position.set(-4.6, 0, 2.35);
  root.add(behind);
  const bp = M(0x3b4a6b, { metalness: 0.3 });
  box(3.4, 0.6, 1.6, bp, 0, 0.6, 0, behind);
  box(1.8, 0.6, 1.45, bp, -0.2, 1.18, 0, behind);
  const hl = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8dd, emissiveIntensity: 3.0 });
  for (const zz of [-0.52, 0.52]) box(0.06, 0.2, 0.34, hl, 1.72, 0.7, zz, behind);
  for (const wx of [-1.1, 1.1]) for (const wz of [-0.82, 0.82]) cyl(0.32, 0.32, 0.2, M(0x17191e), wx, 0.32, wz, behind, 12).rotation.x = Math.PI / 2;
  const beam = new THREE.SpotLight(0xfff4d0, 6, 8, 0.5, 0.5);
  beam.position.set(-2.8, 0.8, 2.35);
  beam.target.position.set(0, 0.9, 2.6);
  root.add(beam); root.add(beam.target);

  // curb + bollards by the building
  box(9, 0.16, 0.3, M(0xb9b2a4), 0.6, 0.08, 0.75, root);
  for (const x of [-3.6, 3.6]) cyl(0.09, 0.09, 0.9, M(0xf4c830), x, 0.45, 0.8, root, 8);

  return {
    name: "drive_thru", root, car,
    anchors: {
      menu: new THREE.Vector3(-2.75, 1.85, 1.35),
      speaker: new THREE.Vector3(-1.75, 1.5, 1.2),
      window: new THREE.Vector3(0, 1.66, 0),
      driverSeat: car.userData.driverSeat,
    },
  };
}

// ---------------------------------------------------------------- waiting room
function waitingRoom(scene, root) {
  scene.background = new THREE.Color(0xd5e0e6);
  lights(scene, 0xf4f7fb, 0x9aa8b0);
  floorPlane(scene, 0xe4e0d6);
  for (let i = -6; i <= 6; i++) {
    box(0.02, 0.004, 14, M(0xd0cbbd), i * 1.0, 0.002, 0, root);
    box(14, 0.004, 0.02, M(0xd0cbbd), 0, 0.002, i * 1.0, root);
  }
  box(14, 4.2, 0.18, M(0xc5d5c8), 0, 2.1, -3.6, root);
  box(14, 0.95, 0.2, M(0x9cb3a4), 0, 0.48, -3.56, root);
  box(0.18, 4.2, 10, M(0xc5d5c8), -5.2, 2.1, 0, root);
  box(0.18, 4.2, 10, M(0xc5d5c8), 5.2, 2.1, 0, root);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(12, 10), M(0xe3e8ea));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = 4.1; root.add(ceil);
  // overhead fluorescent grid
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf6fbff, emissiveIntensity: 1.5 });
  for (const x of [-3, -1, 1, 3]) for (const z of [-2.4, -0.4, 1.6]) {
    box(1.1, 0.04, 0.55, lightMat, x, 4.06, z, root).castShadow = false;
    box(1.2, 0.03, 0.03, M(0x9aa4ac), x, 4.05, z - 0.3, root);
  }
  // row of clinic waiting-room chairs with metal armrests
  for (const x of [-2.6, -1.5, -0.4, 0.7, 1.8]) {
    box(0.8, 0.12, 0.66, M(0x2f8f9d), x, 0.46, -1.5, root);
    box(0.8, 0.74, 0.1, M(0x277a86), x, 0.84, -1.8, root);
    for (const dx of [-0.3, 0.3]) for (const dz of [-1.28, -1.74]) box(0.06, 0.42, 0.06, M(0x8d979f, { metalness: 0.5 }), x + dx, 0.21, dz, root);
    for (const dx of [-0.42, 0.42]) {
      box(0.05, 0.05, 0.6, M(0xaab3ba, { metalness: 0.6 }), x + dx, 0.68, -1.52, root);
      box(0.04, 0.24, 0.04, M(0xaab3ba, { metalness: 0.6 }), x + dx, 0.56, -1.3, root);
    }
  }
  // reception check-in desk with glass partition
  box(2.2, 1.12, 0.9, M(0xb58a5a), 3.6, 0.56, -1.6, root);
  box(2.3, 0.08, 1.0, M(0xe8e2d6), 3.6, 1.16, -1.6, root);
  const glassPane = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 0.03), new THREE.MeshStandardMaterial({ color: 0xbfe3ee, transparent: true, opacity: 0.28, roughness: 0.1 }));
  glassPane.position.set(3.6, 1.66, -1.18); root.add(glassPane);
  for (const x of [2.55, 4.65]) box(0.05, 0.95, 0.05, M(0x8d979f, { metalness: 0.5 }), x, 1.66, -1.18, root);
  box(2.2, 0.05, 0.06, M(0x8d979f, { metalness: 0.5 }), 3.6, 2.12, -1.18, root);
  box(0.5, 0.36, 0.05, M(0x1f2937), 3.9, 1.4, -1.85, root); // monitor
  const check = makeSignTexture(null, ["CHECK IN", "HERE"], "#1d4f8f", "#ffffff", "#ffffff", { w: 320, h: 220, border: false, lineSize: 72 });
  signBoard(check, 0.9, 0.6, root, 3.6, 2.75, -3.48, { glow: 0.2 });
  const deskSign = makeSignTexture(null, ["RECEPTION"], "#ffffff", "#1d4f8f", "#1d4f8f", { w: 320, h: 90, lineSize: 56 });
  signBoard(deskSign, 0.8, 0.22, root, 3.6, 0.8, -1.13, { glow: 0.05 });
  // round analog wall clock
  wallClock(root, -0.4, 3.05, -3.48, { r: 0.36, hour: 10, minute: 10 });
  // posters
  const wait = makeSignTexture(null, ["PLEASE WAIT", "TO BE", "CALLED"], "#ffffff", "#1f3b57", "#2b7a78", { w: 320, h: 400, lineSize: 52 });
  signBoard(wait, 0.8, 1.0, root, -2.0, 2.5, -3.48, {});
  const anat = makeSignTexture("ANATOMY", ["♥  HEART", "LUNGS", "SKELETON"], "#fdf6ee", "#8a2a2a", "#d9534f", { w: 320, h: 420, lineSize: 46 });
  signBoard(anat, 0.75, 1.0, root, 1.3, 2.5, -3.48, {});
  // exam door
  box(1.1, 2.3, 0.08, M(0xc8a97e), -4.0, 1.15, -3.48, root);
  box(0.5, 0.6, 0.02, M(0xdcebf5), -4.0, 1.6, -3.43, root);
  const rm = makeSignTexture(null, ["EXAM 2"], "#ffffff", "#333333", "#999999", { w: 256, h: 90, lineSize: 50 });
  signBoard(rm, 0.44, 0.16, root, -4.0, 2.5, -3.45, {});
  // low side table with magazines
  box(1.2, 0.06, 0.7, M(0x9c7a54), -3.6, 0.44, 0.2, root);
  for (const [dx, dz] of [[-0.5, -0.1], [0.5, -0.1], [-0.5, 0.5], [0.5, 0.5]]) box(0.06, 0.42, 0.06, M(0x6e5338), -3.6 + dx, 0.21, 0.2 + dz, root);
  const magCols = [0xe05a47, 0x3a86ff, 0xf4c430, 0x3bb36a];
  magCols.forEach((c, i) => {
    const m = box(0.3, 0.025, 0.38, M(c), -3.95 + i * 0.24, 0.485 + (i % 2) * 0.02, 0.2, root);
    m.rotation.y = (i - 1.5) * 0.18;
    box(0.22, 0.004, 0.06, M(0xffffff), -3.95 + i * 0.24, 0.5 + (i % 2) * 0.02, 0.08, root);
  });
  // water cooler
  box(0.36, 0.95, 0.36, M(0xeef2f4), 4.4, 0.48, 0.6, root);
  const bottle = cyl(0.17, 0.17, 0.42, new THREE.MeshStandardMaterial({ color: 0x7cc4ee, transparent: true, opacity: 0.6 }), 4.4, 1.17, 0.6, root, 10);
  cyl(0.1, 0.17, 0.12, new THREE.MeshStandardMaterial({ color: 0x7cc4ee, transparent: true, opacity: 0.6 }), 4.4, 0.9, 0.6, root, 10);
  box(0.06, 0.06, 0.04, M(0x2b6fd6), 4.32, 0.78, 0.8, root);
  box(0.06, 0.06, 0.04, M(0xd63b2b), 4.48, 0.78, 0.8, root);
  // potted clinic plant
  cyl(0.2, 0.15, 0.36, M(0xb56a45), -4.5, 0.18, -2.9, root, 7);
  const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), M(0x3e8a4a));
  leaf.position.set(-4.5, 0.78, -2.9); root.add(leaf);
  const leaf2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), M(0x4f9e57));
  leaf2.position.set(-4.3, 1.1, -2.85); root.add(leaf2);
  return { name: "waiting_room", root };
}

// ---------------------------------------------------------------------------
// threejs-shorts v2.0 — exact surface grounding + set-detail helpers
// ---------------------------------------------------------------------------

/**
 * Snap `obj` so the bottom of its world-space bounding box sits exactly on
 * `surfaceY` (+ optional eps). Works for children of moved/rotated parents by
 * converting the world-space shift back into the parent's local space.
 * Returns the applied world-space Y shift.
 */
export function placeOnSurface(obj, surfaceY, eps = 0) {
  if (!obj) throw new Error("placeOnSurface: object is required");
  obj.updateWorldMatrix(true, true); // parents too: Box3 reads matrixWorld
  const b = new THREE.Box3().setFromObject(obj);
  if (b.isEmpty() || !Number.isFinite(b.min.y)) return 0;
  const delta = (surfaceY - b.min.y) + eps;
  if (Math.abs(delta) < 1e-12) return 0;
  if (obj.parent) {
    obj.parent.updateMatrixWorld(true);
    const wp = obj.getWorldPosition(new THREE.Vector3());
    wp.y += delta;
    obj.parent.worldToLocal(wp);
    obj.position.copy(wp);
  } else {
    obj.position.y += delta;
  }
  obj.updateMatrixWorld(true);
  obj.userData.groundedSurfaceY = surfaceY;
  return delta;
}

/** Signed gap between an object's bottom and a surface (0 = flush, >0 floating, <0 sunk). */
export function surfaceGap(obj, surfaceY) {
  obj.updateWorldMatrix(true, true);
  const b = new THREE.Box3().setFromObject(obj);
  return b.min.y - surfaceY;
}

/** Ground every character root in `characters` so boots sit flush on `floorY`. */
export function groundCharacters(characters, floorY = 0) {
  for (const ch of characters || []) {
    const root = ch && ch.root ? ch.root : ch;
    if (!root) continue;
    // Ignore the flat contact-shadow blob (it sits at y≈0.006 and is paper thin).
    root.updateWorldMatrix(true, true);
    let minY = Infinity;
    root.traverse((o) => {
      if (!o.isMesh || o.geometry?.type === "CircleGeometry") return;
      const b = new THREE.Box3().setFromObject(o);
      if (!b.isEmpty()) minY = Math.min(minY, b.min.y);
    });
    if (Number.isFinite(minY)) {
      const delta = floorY - minY;
      if (root.parent) {
        const wp = root.getWorldPosition(new THREE.Vector3());
        wp.y += delta;
        root.parent.worldToLocal(wp);
        root.position.copy(wp);
      } else root.position.y += delta;
      root.updateMatrixWorld(true);
    }
  }
}

/** Baseboard trim strip along a wall. */
export function baseboardTrim(parent, x, y, z, length, { rotY = 0, color = 0x3a3f4a, h = 0.14, d = 0.04 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(length, h, d, M(color), 0, h / 2, 0, g);
  box(length, 0.02, d + 0.012, M(color), 0, h + 0.01, 0, g);
  g.userData.detail = "baseboard";
  return g;
}

/** Framed wall picture / poster with a simple low-poly "artwork" inside. */
export function framedWallDecor(parent, x, y, z, { w = 0.8, h = 0.6, rotY = 0, frame = 0x2a2118, art = 0x6fa8dc, accent = 0xf4c430, kind = "landscape" } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);
  box(w + 0.08, h + 0.08, 0.05, M(frame, { roughness: 0.5 }), 0, 0, 0, g);
  box(w, h, 0.012, M(art), 0, 0, 0.03, g);
  if (kind === "landscape") {
    const sun = new THREE.Mesh(new THREE.CircleGeometry(h * 0.16, 12), M(accent));
    sun.position.set(w * 0.22, h * 0.2, 0.038); g.add(sun);
    const hill = new THREE.Mesh(new THREE.ConeGeometry(w * 0.32, h * 0.45, 3), M(0x3e7a4a));
    hill.position.set(-w * 0.12, -h * 0.2, 0.04); g.add(hill);
  } else if (kind === "poster") {
    box(w * 0.7, h * 0.1, 0.006, M(accent), 0, h * 0.25, 0.038, g);
    box(w * 0.55, h * 0.06, 0.006, M(0xffffff), 0, h * 0.02, 0.038, g);
    box(w * 0.6, h * 0.06, 0.006, M(0xffffff), 0, -h * 0.14, 0.038, g);
  }
  g.userData.detail = "framedWallDecor";
  return g;
}

/** Small counter clutter: cups, napkin dispenser, condiment bottles, tip jar. */
export function counterClutter(parent, x, surfaceY, z, { rotY = 0, seed = 1 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  const items = [];
  // napkin dispenser
  const nap = new THREE.Group(); nap.position.set(-0.45, 0, 0); g.add(nap);
  box(0.2, 0.16, 0.14, M(0x2b2f38), 0, 0.08, 0, nap);
  box(0.14, 0.05, 0.01, M(0xf7f7f2), 0, 0.1, 0.072, nap);
  items.push(nap);
  // stacked cups
  for (let i = 0; i < 3; i++) {
    const c = cyl(0.05, 0.04, 0.11, M(0xf2f2ee), -0.12, 0.055 + i * 0.035, 0.02 * (i % 2), g, 8);
    items.push(c);
  }
  // condiment bottles
  const cols = [0xc8202a, 0xe0b020, 0x7a3b1e];
  cols.forEach((c, i) => {
    const btl = new THREE.Group(); btl.position.set(0.12 + i * 0.13, 0, -0.05 + ((seed + i) % 2) * 0.06); g.add(btl);
    cyl(0.04, 0.045, 0.2, M(c), 0, 0.1, 0, btl, 8);
    cyl(0.012, 0.02, 0.05, M(0xf2f2ee), 0, 0.225, 0, btl, 6);
    items.push(btl);
  });
  // tip jar
  const jar = cyl(0.07, 0.07, 0.16, new THREE.MeshStandardMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.55 }), 0.55, 0.08, 0.02, g, 10);
  items.push(jar);
  for (const it of items) placeOnSurface(it, surfaceY);
  g.userData.detail = "counterClutter";
  g.userData.items = items;
  return g;
}

/** Tile grout grid laid on top of a floor plane. */
export function floorTileGrid(parent, { size = 16, tile = 1.0, y = 0.003, color = 0xcfcbc2, center = [0, 0] } = {}) {
  const g = new THREE.Group();
  parent.add(g);
  const n = Math.floor(size / tile / 2);
  for (let i = -n; i <= n; i++) {
    box(0.018, 0.003, size, M(color), center[0] + i * tile, y, center[1], g);
    box(size, 0.003, 0.018, M(color), center[0], y, center[1] + i * tile, g);
  }
  g.userData.detail = "floorTiles";
  return g;
}

/** Small hanging/standing sign helper for extra readable set signage. */
export function detailSign(parent, text, x, y, z, { w = 0.9, h = 0.3, rotY = 0, bg = "#1d4f8f", fg = "#ffffff" } = {}) {
  const tex = makeSignTexture(null, [text], bg, fg, fg, { w: 512, h: 170, border: false, lineSize: 80 });
  const s = signBoard(tex, w, h, parent, x, y, z, { glow: 0.2, rotY });
  s.userData.detail = "sign";
  return s;
}

/**
 * Dress a set with background detail so wide/medium shots never look bare.
 * opts: { backWallZ, wallWidth, floorColor, baseboard, frames: [{x,y,z,rotY,...}],
 *         counters: [{x, surfaceY, z, rotY}], signs: [{text,x,y,z,...}], tiles }
 * Returns the group holding all added detail.
 */
export function addSetDetails(parent, opts = {}) {
  const g = new THREE.Group();
  g.name = "v2-set-details";
  parent.add(g);
  const wallZ = opts.backWallZ ?? -4.3;
  const wallW = opts.wallWidth ?? 14;
  if (opts.baseboard !== false) baseboardTrim(g, 0, 0, wallZ + 0.12, wallW, { color: opts.baseboardColor ?? 0x3a3f4a });
  if (opts.tiles) floorTileGrid(g, { size: opts.tiles.size ?? 16, tile: opts.tiles.tile ?? 1.0, color: opts.tiles.color ?? 0xcfcbc2 });
  for (const f of opts.frames || []) framedWallDecor(g, f.x, f.y, f.z, f);
  for (const c of opts.counters || []) counterClutter(g, c.x, c.surfaceY, c.z, c);
  for (const s of opts.signs || []) detailSign(g, s.text, s.x, s.y, s.z, s);
  return g;
}
