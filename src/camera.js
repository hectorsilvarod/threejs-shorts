import * as THREE from "three";
import { captionBox, resolveCaptionY, CAPTION_STYLE } from "./captions.js";
import { isLookV22Enabled, applyPortraitCamera, markFramedCamera, getCameraState, PORTRAIT_FOV } from "./look.js";

export { captionBox };
export const pixelYToNdc = (y) => 1 - 2 * y / 1920;
export const pixelXToNdc = (x) => 2 * x / 1080 - 1;

export function captionBoxNdc(y = CAPTION_STYLE.y) {
  const b = captionBox(y);
  return {
    left: pixelXToNdc(b.left),
    right: pixelXToNdc(b.right),
    top: pixelYToNdc(b.top),
    bottom: pixelYToNdc(b.bottom),
  };
}

export function pointInCaptionBox(ndc, y = CAPTION_STYLE.y) {
  const b = captionBoxNdc(y);
  return ndc.x >= b.left && ndc.x <= b.right && ndc.y <= b.top && ndc.y >= b.bottom;
}

// POV comedy camera grammar.
// Each preset returns { px, py, pz, lx, ly, lz, fov, roll }
// subject: { x, y, z } character root position. Character faces +Z by default,
// so front cameras sit at +Z.
//
// v1.5 Environmental Storytelling grammar:
//   establishing_wide  -> first 0-3 s MUST show the full recognizable location + signs
//   cabin_medium       -> protagonist + nearby hero props (e.g. steering wheel + menu board)
//   pov_menu_speaker   -> POV looking at the readable sign / screen / menu
//   ots_window         -> over the shoulder past a foreground prop toward the other character
//   closeup_protag     -> ONLY quick panic / punchline beats, never more than 2 in a row
//   twist_reveal       -> clear, readable twist prop / view

const lerp = (a, b, t) => a + (b - a) * t;

export const PRESETS = {
  wide: (s) => ({ px: s.x + 0.3, py: 2.15, pz: s.z + 6.4, lx: s.x, ly: 1.15, lz: s.z, fov: 46, roll: 0 }),
  closeup_protag: (s) => ({ px: s.x + 0.02, py: 1.62, pz: s.z + 2.55, lx: s.x, ly: 1.48, lz: s.z, fov: 36, roll: 0 }),
  closeup_npc: (s) => ({ px: s.x + 0.1, py: 1.85, pz: s.z + 1.7, lx: s.x, ly: 1.74, lz: s.z, fov: 34, roll: 0 }),
  pov_hands: (s) => ({ px: s.x, py: 1.78, pz: s.z + 0.55, lx: s.x, ly: 1.05, lz: s.z + 0.15, fov: 60, roll: 0 }),
  pov_lookdown_vest: (s) => ({ px: s.x, py: 1.92, pz: s.z + 0.62, lx: s.x, ly: 0.92, lz: s.z + 0.05, fov: 64, roll: 0 }),
  crash_zoom: (s) => ({ px: s.x, py: 1.80, pz: s.z + 2.4, lx: s.x, ly: 1.72, lz: s.z, fov: 40, roll: 0 }),
  dutch_panic: (s) => ({ px: s.x + 0.15, py: 1.78, pz: s.z + 1.7, lx: s.x, ly: 1.68, lz: s.z, fov: 36, roll: 0.16 }),
  ots_approach: (s) => ({ px: s.x - 0.85, py: 1.85, pz: s.z - 1.6, lx: s.x + 0.4, ly: 1.45, lz: s.z + 2.2, fov: 42, roll: 0 }),

  // ---- v1.5 ----
  establishing_wide: (s) => ({ px: s.x + 1.2, py: 3.4, pz: s.z + 8.2, lx: s.x, ly: 1.3, lz: s.z - 0.6, fov: 52, roll: 0 }),
  medium_protag: (s) => ({ px: s.x + 0.4, py: 1.7, pz: s.z + 4.2, lx: s.x, ly: 1.25, lz: s.z, fov: 42, roll: 0 }),
  cabin_medium: (s) => ({ px: s.x + 1.6, py: 2.3, pz: s.z + 3.4, lx: s.x - 0.4, ly: 1.2, lz: s.z - 0.6, fov: 48, roll: 0 }),
  pov_menu_speaker: (s) => ({ px: s.x, py: 1.6, pz: s.z + 0.3, lx: s.x - 1.6, ly: 1.6, lz: s.z - 1.4, fov: 58, roll: 0 }),
  ots_window: (s) => ({ px: s.x - 0.7, py: 1.9, pz: s.z - 1.4, lx: s.x + 0.3, ly: 1.4, lz: s.z + 2.4, fov: 46, roll: 0 }),
  twist_reveal: (s) => ({ px: s.x + 2.6, py: 3.6, pz: s.z + 6.2, lx: s.x, ly: 1.1, lz: s.z, fov: 50, roll: 0 }),
};

// Shot types that count as "tight face" for the grammar check.
export const TIGHT_SHOTS = new Set(["closeup_protag", "closeup_npc", "crash_zoom", "dutch_panic"]);

export function preset(name, subject) {
  const fn = PRESETS[name] || PRESETS.wide;
  return fn(subject);
}

/** Returns a list of grammar problems for a shot list ([{name,t0,t1}]). Empty = OK. */
export function checkShotGrammar(shots, { maxTightRun = 2, hookSeconds = 3 } = {}) {
  const problems = [];
  if (!shots || !shots.length) return ["no shots"];
  const first = shots[0];
  if (TIGHT_SHOTS.has(first.name) || first.name === "closeup") {
    problems.push("hook shot is a tight close-up; open on establishing_wide");
  }
  if ((first.t1 ?? 0) < Math.min(hookSeconds, 1.5)) problems.push("hook shot shorter than 1.5 s");
  let run = 0;
  shots.forEach((s, i) => {
    if (TIGHT_SHOTS.has(s.name)) {
      run++;
      if (run > maxTightRun) problems.push("shot " + i + " (" + s.name + "): more than " + maxTightRun + " tight close-ups in a row");
    } else run = 0;
  });
  return problems;
}

export function applyCamera(camera, shot, t, options = {}) {
  const u = shot.t1 > shot.t0 ? (t - shot.t0) / (shot.t1 - shot.t0) : 0;
  const a = shot.cam;
  const b = shot.camEnd || shot.cam;
  const k = shot.ease === "crash" ? Math.pow(Math.max(0, Math.min(1, u)), 0.45) : (u * u * (3 - 2 * u));
  // handheld breathing + tiny shake
  const breath = Math.sin(t * 1.7) * 0.012;
  const shake = (shot.shake ?? 0.006);
  const sx = Math.sin(t * 13.1) * shake;
  const sy = Math.cos(t * 11.4) * shake * 0.7;
  camera.position.set(
    lerp(a.px, b.px, k) + sx,
    lerp(a.py, b.py, k) + breath + sy,
    lerp(a.pz, b.pz, k)
  );
  const lx = lerp(a.lx, b.lx, k);
  const ly = lerp(a.ly, b.ly, k);
  const lz = lerp(a.lz, b.lz, k);
  const roll = lerp(a.roll ?? 0, b.roll ?? (a.roll ?? 0), k);
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.lookAt(lx, ly, lz);
  const portrait = options.portrait ?? isLookV22Enabled();
  const defaultFov = portrait ? PORTRAIT_FOV : 40;
  camera.fov = lerp(a.fov ?? defaultFov, b.fov ?? (a.fov ?? defaultFov), k);
  camera.updateProjectionMatrix();
  if (portrait) {
    applyPortraitCamera(camera, new THREE.Vector3(lx, ly, lz), {
      shot, timeline: options.timeline ?? null, k,
    });
  }
}

// ---------------------------------------------------------------------------
// v2.0 head-safe framing solver
// ---------------------------------------------------------------------------
//
// three.js `camera.fov` is the VERTICAL field of view. On a 9:16 frame the
// horizontal FOV is much narrower: hFov = 2*atan(tan(vFov/2) * aspect).
// NDC y of a point = (y_cam / -z_cam) / tan(vFov/2). Screen fraction from the
// top = (1 - ndcY) / 2, so "12% top headroom" means ndcY <= 1 - 2*0.12 = 0.76.

export const HEADROOM_TOP = 0.12;      // fraction of frame height kept above the crown
export const CAPTION_BAND_TOP_NDC = captionBoxNdc().top; // v2.1 default caption rectangle top (y=1072)

function anchorWorld(character, name) {
  const a = character && character[name];
  if (!a) return null;
  a.updateMatrixWorld(true);
  return a.getWorldPosition(new THREE.Vector3());
}

function camSpace(camera, p) {
  camera.updateMatrixWorld(true);
  return p.clone().applyMatrix4(camera.matrixWorldInverse);
}

export function ndcOf(camera, p) {
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return p.clone().project(camera);
}

/**
 * Frame a character so its crown (headTopAnchor) always keeps >= headroom top
 * margin and the head stays above the caption band.
 *
 * opts:
 *   headroom   top margin fraction (default 0.12)
 *   shot       "full" (whole body, default) | "medium" (waist up) | "close" (head + chest)
 *   azimuth    camera angle around the character in radians (0 = in front, +Z)
 *   fov        vertical fov override
 *   bottomNdc  lowest ndc the framed bottom may reach (default -0.62)
 *   caption_y  subtitle center: 1160 by default, or 560-700 for an upward override
 *   look       "auto"
 * Returns { distance, headTopNdc, headroom, ok }.
 */
export function frameCharacterSafely(camera, character, opts = {}) {
  const headroom = opts.headroom ?? HEADROOM_TOP;
  const shot = opts.shot ?? "full";
  const bottomLimit = opts.bottomNdc ?? -0.62;
  const portrait = opts.portrait ?? (typeof window !== "undefined" && isLookV22Enabled());
  if (opts.fov !== undefined && opts.fov !== null && portrait) {
    if (typeof opts.fov !== "number" || !Number.isFinite(opts.fov) || opts.fov <= 1 || opts.fov >= 179) {
      throw new RangeError("Custom FOV must be a number between 1 and 179 degrees.");
    }
    camera.fov = opts.fov;
  } else if (opts.fov) {
    camera.fov = opts.fov;
  } else if (portrait) {
    const previous = getCameraState(camera);
    if (!previous?.custom) camera.fov = PORTRAIT_FOV;
  }
  camera.updateProjectionMatrix();

  const root = character.root || character;
  root.updateMatrixWorld(true);
  const top = anchorWorld(character, "headTopAnchor") || root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 2.2, 0));
  const headC = anchorWorld(character, "headAnchor") || top.clone().add(new THREE.Vector3(0, -0.35, 0));
  const chest = anchorWorld(character, "chestAnchor") || headC.clone().add(new THREE.Vector3(0, -0.6, 0));
  const feet = root.getWorldPosition(new THREE.Vector3());

  let bottomY;
  if (shot === "close") bottomY = chest.y - 0.15;
  else if (shot === "medium") bottomY = (chest.y + feet.y) / 2;
  else bottomY = feet.y;

  const center = new THREE.Vector3(headC.x, (top.y + bottomY) / 2, headC.z);
  const halfSpan = Math.max(0.2, (top.y - bottomY) / 2);

  // Direction from subject to camera: keep current direction if asked, else azimuth.
  let dir;
  if (opts.keepDirection) {
    dir = camera.position.clone().sub(center);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
  } else {
    const az = opts.azimuth ?? (root.rotation ? root.rotation.y : 0);
    dir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
  }
  dir.normalize();

  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const topNdcMax = 1 - 2 * headroom;
  // Distance so the crown lands at topNdcMax when looking at `center` level:
  // ndcY_top = (top.y - center.y) / (d * tanV) <= topNdcMax
  const dTop = (top.y - center.y) / (tanV * topNdcMax);
  // Distance so the bottom stays above bottomLimit: -halfSpan/(d tanV) >= bottomLimit
  const dBottom = halfSpan / (tanV * Math.abs(bottomLimit));
  // Horizontal: keep head width inside |ndcX| < 0.85 on narrow 9:16.
  const tanH = tanV * camera.aspect;
  const dSide = 0.45 / (tanH * 0.85);
  let d = Math.max(dTop, dBottom, dSide, opts.minDistance ?? 0.8) * (opts.margin ?? 1.02);

  const pitch = opts.pitch ?? 0;
  const place = (dist) => {
    camera.position.set(center.x + dir.x * dist, center.y + Math.tan(pitch) * dist + (opts.heightOffset ?? 0), center.z + dir.z * dist);
    camera.up.set(0, 1, 0);
    camera.lookAt(center.x, center.y, center.z);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
  };
  place(d);

  // Verify in NDC and dolly out until the crown really has the headroom
  // (covers perspective effects of pitch / offsets).
  let topNdc = ndcOf(camera, top);
  for (let i = 0; i < 40 && (topNdc.y > topNdcMax + 1e-4 || topNdc.z > 1 || topNdc.z < -1); i++) {
    d *= 1.05;
    place(d);
    topNdc = ndcOf(camera, top);
  }
  const headNdc = ndcOf(camera, headC);
  const captionY = resolveCaptionY({}, opts.caption_y ?? opts.captionY ?? CAPTION_STYLE.y);
  const box = captionBox(captionY);
  const overlaps = pointInCaptionBox(headNdc, captionY);
  const defaultOverlaps = pointInCaptionBox(headNdc, CAPTION_STYLE.y);
  let suggestedCaptionY = captionY;
  if (defaultOverlaps && captionY === CAPTION_STYLE.y) {
    suggestedCaptionY = [630, 560, 700].find((y) => !pointInCaptionBox(headNdc, y)) ?? 630;
  }
  const headClear = captionY === CAPTION_STYLE.y
    ? (headNdc.y >= CAPTION_BAND_TOP_NDC || !overlaps)
    : !overlaps;
  if (portrait) markFramedCamera(camera, center, opts.fov !== undefined && opts.fov !== null);
  return {
    distance: d,
    headTopNdc: { x: topNdc.x, y: topNdc.y },
    headNdc: { x: headNdc.x, y: headNdc.y },
    headroom: (1 - topNdc.y) / 2,
    captionBox: box,
    suggestedCaptionY,
    ok: topNdc.y <= topNdcMax + 1e-3 && headClear && headNdc.y >= -0.55 && Math.abs(topNdc.x) <= 0.88,
  };
}
