import * as THREE from "three";

// threejs-shorts v2.2: shared lighting, output color, and portrait camera.
// Installed automatically by index.html, including cover exports.
export const PORTRAIT_SENSOR_MM = 36;
export const PORTRAIT_FOCAL_MM = 42;
export const PORTRAIT_FOV = THREE.MathUtils.radToDeg(
  2 * Math.atan(PORTRAIT_SENSOR_MM / (2 * PORTRAIT_FOCAL_MM))
);
export const DEFAULT_EXPOSURE = 1.16;

export const LIGHTING_PALETTES = Object.freeze({
  indoor: Object.freeze({
    sky: 0xe0e8ff, ground: 0x795343, ambient: 1.12,
    key: 0xffd3a1, keyIntensity: 2.75,
    fill: 0x9fc4ff, fillIntensity: 1.05,
    rim: 0x8fc8ff, rimIntensity: 1.65,
    shadow: 0.58,
  }),
  outdoor: Object.freeze({
    sky: 0xdcecff, ground: 0x8a7560, ambient: 1.08,
    key: 0xffe0b5, keyIntensity: 2.85,
    fill: 0xa8ccff, fillIntensity: 0.95,
    rim: 0x9bd0ff, rimIntensity: 1.45,
    shadow: 0.60,
  }),
  night: Object.freeze({
    sky: 0x8fa8dc, ground: 0x403b48, ambient: 0.82,
    key: 0xffd0a0, keyIntensity: 2.05,
    fill: 0x82aaff, fillIntensity: 1.05,
    rim: 0x78baff, rimIntensity: 1.85,
    shadow: 0.58,
  }),
});

let enabled = true;
export function setLookV22Enabled(value) { enabled = !!value; }
export function isLookV22Enabled() { return enabled; }

export function shouldUseLookV22(search = "") {
  const forced = new URLSearchParams(search).get("look");
  return forced !== "off" && forced !== "legacy" && forced !== "v21" && forced !== "2.1";
}

const cameraStates = new WeakMap();
const sceneStates = new WeakMap();

function timelines() {
  return typeof window !== "undefined" && Array.isArray(window.__threejsShortsTimelines)
    ? window.__threejsShortsTimelines : [];
}

export function timelineForShot(shot, timeline = undefined) {
  if (timeline) return timeline;
  const all = timelines();
  return all.find((tl) => Array.isArray(tl.shots) && tl.shots.includes(shot)) || all[0] || null;
}

function validFov(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 1 || v >= 179) {
    throw new RangeError("Custom FOV must be a number between 1 and 179 degrees; got " + String(v));
  }
  return v;
}

/** Existing cam.fov values describe authored framing and are converted to 42 mm.
 *  Use fovOverride (or customFov) on a shot, its cam, or the timeline to request
 *  an exact vertical FOV while retaining the authored camera position. */
export function resolveFovOverride(shot = {}, timeline = null, k = 0) {
  const candidates = [
    [shot?.fovOverride, shot?.fovOverrideEnd],
    [shot?.customFov, undefined],
    [shot?.fov, undefined],
    [shot?.cam?.fovOverride, shot?.camEnd?.fovOverride],
    [shot?.cam?.customFov, undefined],
    [timeline?.fovOverride, undefined],
    [timeline?.camera?.fovOverride, undefined],
    [timeline?.camera?.fov, undefined],
  ];
  for (const [a, b] of candidates) {
    if (a !== undefined && a !== null) {
      const start = validFov(a);
      return b !== undefined && b !== null ? start + (validFov(b) - start) * k : start;
    }
  }
  return null;
}

export function portraitDistanceRatio(originalFov, targetFov = PORTRAIT_FOV) {
  validFov(originalFov);
  validFov(targetFov);
  return Math.tan(THREE.MathUtils.degToRad(originalFov) / 2) /
         Math.tan(THREE.MathUtils.degToRad(targetFov) / 2);
}

function snapshot(camera, state) {
  state.lastPosition = camera.position.clone();
  state.lastQuaternion = camera.quaternion.clone();
  state.lastFov = camera.fov;
}

function unchanged(camera, state) {
  return !!state && camera.position.equals(state.lastPosition) &&
    camera.quaternion.equals(state.lastQuaternion) && camera.fov === state.lastFov;
}

export function applyPortraitCamera(camera, target, { shot = null, timeline = null, k = 0, originalFov = camera.fov } = {}) {
  const tl = timelineForShot(shot, timeline ?? undefined);
  const override = resolveFovOverride(shot || {}, tl, k);
  const lookAt = target.isVector3 ? target.clone() : new THREE.Vector3(...target);
  const offset = camera.position.clone().sub(lookAt);
  const originalDistance = offset.length();
  let ratio = 1;
  if (override !== null) {
    camera.fov = override;
  } else {
    ratio = portraitDistanceRatio(originalFov, PORTRAIT_FOV);
    camera.position.copy(lookAt).addScaledVector(offset, ratio);
    camera.fov = PORTRAIT_FOV;
  }
  camera.filmGauge = PORTRAIT_SENSOR_MM;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  const state = {
    shot, timeline: tl, target: lookAt, originalFov, originalDistance, ratio,
    custom: override !== null,
    originalPosition: lookAt.clone().add(offset),
    baseFov: camera.fov,
    obstacleFallback: false,
    basePosition: camera.position.clone(),
    baseQuaternion: camera.quaternion.clone(),
    correction: 0,
  };
  snapshot(camera, state);
  cameraStates.set(camera, state);
  return state;
}

export function getCameraState(camera) { return cameraStates.get(camera) || null; }

/** Record a camera solved by frameCharacterSafely, which already accounts for FOV. */
export function markFramedCamera(camera, target, custom = false) {
  const previous = cameraStates.get(camera);
  const state = {
    shot: previous?.shot || null,
    timeline: previous?.timeline || null,
    target: target.clone(),
    originalFov: camera.fov,
    originalDistance: camera.position.distanceTo(target),
    ratio: 1,
    custom: custom || !!previous?.custom,
    framed: true,
    basePosition: camera.position.clone(),
    baseQuaternion: camera.quaternion.clone(),
    correction: 0,
  };
  camera.filmGauge = PORTRAIT_SENSOR_MM;
  camera.updateProjectionMatrix();
  snapshot(camera, state);
  cameraStates.set(camera, state);
}

function visible(o) {
  for (let n = o; n; n = n.parent) if (n.visible === false) return false;
  return true;
}

function charactersIn(scene) {
  const out = [];
  scene.traverse((o) => {
    if (o.userData?.character?.root === o) out.push(o.userData.character);
  });
  return out;
}

function featuredIn(scene, shot) {
  const names = shot?.qa?.actors;
  if (!Array.isArray(names) || !names.length || shot?.qa?.allowHiddenHeads) return [];
  const chars = charactersIn(scene);
  return names.map((name) => chars.find((c) => c.root.name === name)).filter((c) =>
    c && visible(c.root) && (!c.head || c.head.visible !== false)
  );
}

function headBounds(camera, actors) {
  camera.updateMatrixWorld(true);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  let minX = Infinity, maxX = -Infinity, maxY = -Infinity, minCenterY = Infinity;
  for (const a of actors) {
    const c = a.headAnchor.getWorldPosition(new THREE.Vector3());
    const top = a.headTopAnchor.getWorldPosition(new THREE.Vector3());
    const depth = -c.clone().applyMatrix4(camera.matrixWorldInverse).z;
    if (depth <= camera.near) return null;
    // Approximate the full head, including hair and ears, without scanning vertices.
    const halfW = 0.40;
    const l = c.clone().addScaledVector(right, -halfW).project(camera);
    const r = c.clone().addScaledVector(right, halfW).project(camera);
    const pc = c.clone().project(camera);
    const pt = top.clone().project(camera);
    minX = Math.min(minX, l.x, r.x);
    maxX = Math.max(maxX, l.x, r.x);
    maxY = Math.max(maxY, pt.y);
    minCenterY = Math.min(minCenterY, pc.y);
  }
  return { minX, maxX, maxY, minCenterY };
}

function shiftNeeded(min, max, low, high) {
  if (min >= low && max <= high) return 0;
  if (max - min > high - low) return (low + high) / 2 - (min + max) / 2;
  if (min < low) return low - min;
  return high - max;
}

function descendant(o, root) {
  for (let n = o; n; n = n.parent) if (n === root) return true;
  return false;
}

function blockingHits(scene, from, to, actor = null) {
  const dir = to.clone().sub(from);
  const dist = dir.length();
  if (dist < 1e-6) return [];
  dir.normalize();
  const rc = new THREE.Raycaster(from, dir, 0.001, Math.max(0.001, dist - 0.04));
  return rc.intersectObjects(scene.children, true).filter((h) => {
    const o = h.object;
    if (!o.isMesh || !visible(o)) return false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((m) => m && m.transparent && (m.opacity ?? 1) < 0.5)) return false;
    if (o.geometry?.type === "CircleGeometry") return false;
    if (actor?.head && descendant(o, actor.head)) return false;
    return true;
  });
}

/** If moving back puts the camera behind a wall, stop before that obstruction
 *  and widen the lens only enough to preserve the intended framing. */
function avoidNewOcclusions(scene, camera, state, actors) {
  if (!actors.length || !state.originalPosition) return false;
  camera.updateMatrixWorld(true);
  const current = camera.getWorldPosition(new THREE.Vector3());
  const original = camera.parent ? camera.parent.localToWorld(state.originalPosition.clone()) : state.originalPosition;
  const points = actors.map((a) => ({ a, p: a.headAnchor.getWorldPosition(new THREE.Vector3()) }));
  const previouslyClear = points.filter(({ a, p }) => blockingHits(scene, original, p, a).length === 0);
  const clearAt = (position) => previouslyClear.every(({ a, p }) => {
    const world = camera.parent ? camera.parent.localToWorld(position.clone()) : position;
    return blockingHits(scene, world, p, a).length === 0;
  });
  if (previouslyClear.every(({ a, p }) => blockingHits(scene, current, p, a).length === 0)) return false;

  const desired = camera.position.clone();
  let lo = 0, hi = 1;
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2;
    const pos = state.originalPosition.clone().lerp(desired, mid);
    if (clearAt(pos)) lo = mid;
    else hi = mid;
  }
  const safe = state.originalPosition.clone().lerp(desired, lo);
  const desiredDistance = desired.distanceTo(state.target);
  const safeDistance = safe.distanceTo(state.target);
  camera.position.copy(safe);
  if (safeDistance > 1e-6 && desiredDistance > safeDistance) {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * desiredDistance / safeDistance;
    camera.fov = Math.min(170, THREE.MathUtils.radToDeg(2 * Math.atan(tan)));
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);
  state.obstacleFallback = true;
  return true;
}

/** Keep featured heads inside the frame. Both rendering and geometry QA call this. */
export function correctFeaturedFraming(scene, camera) {
  if (!enabled) return;
  const state = cameraStates.get(camera);
  if (!state || state.custom || state.framed || state.shot?.autoFrame === false) return;
  if (!unchanged(camera, state)) return;
  camera.position.copy(state.basePosition);
  camera.quaternion.copy(state.baseQuaternion);
  camera.fov = state.baseFov ?? camera.fov;
  camera.updateProjectionMatrix();
  state.correction = 0;
  state.obstacleFallback = false;
  const actors = featuredIn(scene, state.shot);
  if (actors.length) {
    scene.updateMatrixWorld(true);
    avoidNewOcclusions(scene, camera, state, actors);
    const side = 0.88, top = 0.85, bottom = -0.50;
    for (let i = 0; i < 16; i++) {
      const b = headBounds(camera, actors);
      if (!b) break;
      const dx = shiftNeeded(b.minX, b.maxX, -side, side);
      // Vertical limits apply to different points: crown at the top, center at the bottom.
      let dy = 0;
      if (b.maxY > top) dy = top - b.maxY;
      else if (b.minCenterY < bottom) dy = bottom - b.minCenterY;
      if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) break;

      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const tanH = tanV * camera.aspect;
      const tooWide = b.maxX - b.minX > side * 2;
      if (tooWide && i > 0) {
        const offset = camera.position.clone().sub(state.target);
        camera.position.copy(state.target).addScaledVector(offset, 1.06);
      }
      // Move image content right by turning the camera left; move content down by tilting up.
      const yaw = Math.atan(dx * tanH);
      const pitch = -Math.atan(dy * tanV);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
      camera.quaternion.multiply(q);
      camera.updateMatrixWorld(true);
      state.correction++;
      if (i >= 3 && !tooWide) {
        // If rotation alone cannot resolve a difficult composition, add a little distance.
        const after = headBounds(camera, actors);
        if (after && (after.minX < -side || after.maxX > side || after.maxY > top || after.minCenterY < bottom)) {
          const offset = camera.position.clone().sub(state.target);
          camera.position.copy(state.target).addScaledVector(offset, 1.04);
          camera.updateMatrixWorld(true);
        }
      }
    }
  }
  if (actors.length && state.correction > 0) avoidNewOcclusions(scene, camera, state, actors);
  camera.updateMatrixWorld(true);
  snapshot(camera, state);
}

function normalizePalette(value) {
  if (!value) return null;
  const v = String(value).toLowerCase().replace(/[- ]/g, "_");
  if (v === "indoor" || v === "interior") return "indoor";
  if (v === "outdoor" || v === "day" || v === "outdoor_day" || v === "exterior") return "outdoor";
  if (v === "night" || v === "outdoor_night" || v === "night_outdoor") return "night";
  return null;
}

export function resolveLightingPalette(scene, shot = null, timeline = null) {
  const explicit = normalizePalette(shot?.lighting) || normalizePalette(shot?.lightingPreset);
  if (explicit) return explicit;
  const dark = scene.background?.isColor
    ? (0.2126 * scene.background.r + 0.7152 * scene.background.g + 0.0722 * scene.background.b) < 0.08
    : false;
  if (shot?.exterior === true) return dark || scene.userData.shortsSet === "drive_thru" ? "night" : "outdoor";
  const global = normalizePalette(timeline?.lighting) || normalizePalette(scene.userData.lighting);
  if (global) return global;
  const set = scene.userData.shortsSet;
  if (set === "drive_thru" || /parking|night|street_night/.test(set || "")) return "night";
  if (/outdoor|park|street|beach|parking/.test(set || "")) return dark ? "night" : "outdoor";
  if (!set && dark) return "night";
  return "indoor";
}

function attach(scene, obj) {
  if (!obj.parent) scene.add(obj);
}

function setWorldPosition(obj, position) {
  if (obj.parent) {
    obj.parent.updateWorldMatrix(true, false);
    obj.position.copy(obj.parent.worldToLocal(position.clone()));
  } else {
    obj.position.copy(position);
  }
  obj.updateMatrixWorld(true);
}

function initLighting(scene) {
  const lights = [];
  scene.traverse((o) => { if (o.isLight) lights.push(o); });
  const directional = lights.filter((l) => l.isDirectionalLight);
  let key = directional.find((l) => l.castShadow) || directional[0];
  if (!key) {
    key = new THREE.DirectionalLight();
    scene.add(key);
  }
  let fill = directional.find((l) => l !== key);
  if (!fill) {
    fill = new THREE.DirectionalLight();
    scene.add(fill);
  }
  let hemi = lights.find((l) => l.isHemisphereLight);
  if (!hemi) {
    hemi = new THREE.HemisphereLight();
    scene.add(hemi);
  }
  const rim = new THREE.DirectionalLight();
  rim.name = "threejs-shorts-rim";
  rim.castShadow = false;
  scene.add(rim);
  for (const l of [key, fill, rim]) attach(scene, l.target);
  key.name = key.name || "threejs-shorts-key";
  fill.name = fill.name || "threejs-shorts-fill";

  const practical = new Map();
  const ambient = lights.filter((l) => l.isAmbientLight).map((l) => ({ light: l, intensity: l.intensity }));
  const state = { key, fill, rim, hemi, practical, ambient, palette: null };
  sceneStates.set(scene, state);
  return state;
}

export function configureOutputV22(renderer, exposure = DEFAULT_EXPOSURE) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Three r188 removed PCFSoftShadowMap; PCFShadowMap uses shadow.radius for softness.
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

export function applyLightingV22(scene, camera, renderer = null, { shot = null, timeline = null } = {}) {
  let s = sceneStates.get(scene);
  if (!s) s = initLighting(scene);
  const cs = cameraStates.get(camera);
  shot = shot || cs?.shot || null;
  timeline = timelineForShot(shot, timeline ?? cs?.timeline ?? undefined);
  const paletteName = resolveLightingPalette(scene, shot, timeline);
  const p = LIGHTING_PALETTES[paletteName];
  s.palette = paletteName;

  s.hemi.color.set(p.sky);
  s.hemi.groundColor.set(p.ground);
  s.hemi.intensity = p.ambient;
  for (const a of s.ambient) a.light.intensity = a.intensity * 0.75;

  s.key.color.set(p.key);
  s.key.intensity = p.keyIntensity;
  s.fill.color.set(p.fill);
  s.fill.intensity = p.fillIntensity;
  s.rim.color.set(p.rim);
  s.rim.intensity = p.rimIntensity;

  s.key.shadow.intensity = p.shadow;
  s.key.shadow.normalBias = 0.012;
  s.key.shadow.radius = 3;
  if (s.key.shadow.bias === 0) s.key.shadow.bias = -0.0008;

  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);

  const featured = featuredIn(scene, shot);
  let center;
  if (featured.length) {
    center = new THREE.Vector3();
    for (const a of featured) center.add(a.headAnchor.getWorldPosition(new THREE.Vector3()));
    center.multiplyScalar(1 / featured.length);
  } else if (cs) {
    center = cs.target.clone();
  } else {
    center = camera.getWorldPosition(new THREE.Vector3()).addScaledVector(
      camera.getWorldDirection(new THREE.Vector3()), 4
    );
  }

  const toward = camera.getWorldPosition(new THREE.Vector3()).sub(center);
  toward.y = 0;
  if (toward.lengthSq() < 1e-8) {
    camera.getWorldDirection(toward);
    toward.y = 0;
    toward.negate();
  }
  if (toward.lengthSq() < 1e-8) toward.set(0, 0, 1);
  toward.normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(up, toward).normalize();
  const place = (light, x, y, z) => {
    const pos = center.clone().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(toward, z);
    setWorldPosition(light, pos);
    setWorldPosition(light.target, center);
  };
  place(s.key, -2.0, 3.5, 4.8);
  place(s.fill, 3.2, 1.0, 3.0);
  place(s.rim, 2.5, 2.8, -3.4);

  scene.traverse((o) => {
    if (!o.isLight) return;
    o.castShadow = o === s.key;
    if (!o.isPointLight) return;
    let rec = s.practical.get(o);
    if (!rec) {
      const c = o.color;
      // Preserve cool and strongly colored neon practicals; warm only warm lamps.
      const warm = c.r > c.b * 1.08 && c.r >= c.g && c.g > c.b * 0.9;
      rec = { warm, base: o.intensity, applied: null };
      s.practical.set(o, rec);
      if (warm) o.color.set(0xffbd78);
    }
    if (rec.warm) {
      if (rec.applied === null || o.intensity !== rec.applied) rec.base = o.intensity;
      o.intensity = rec.base * 1.35;
      rec.applied = o.intensity;
    }
  });

  if (renderer) {
    const exposure = shot?.exposure ?? timeline?.exposure ?? DEFAULT_EXPOSURE;
    configureOutputV22(renderer, exposure);
  }
  return s;
}

function fallbackCamera(scene, camera) {
  const previous = cameraStates.get(camera);
  if (previous) return previous;
  camera.updateMatrixWorld(true);
  const origin = camera.getWorldPosition(new THREE.Vector3());
  const direction = camera.getWorldDirection(new THREE.Vector3());
  const depths = [];
  for (const c of charactersIn(scene)) {
    if (!visible(c.root)) continue;
    const d = c.headAnchor.getWorldPosition(new THREE.Vector3()).sub(origin).dot(direction);
    if (d > camera.near) depths.push(d);
  }
  depths.sort((a, b) => a - b);
  const distance = depths.length ? depths[Math.floor(depths.length / 2)] : 4;
  const state = applyPortraitCamera(camera, origin.addScaledVector(direction, distance));
  state.fallback = true;
  return state;
}

export function prepareFrameV22(scene, camera, renderer = null) {
  if (!enabled || !scene?.isScene || !camera?.isPerspectiveCamera) return null;
  let cs = cameraStates.get(camera);
  if (!cs) {
    cs = fallbackCamera(scene, camera);
  } else if (cs.fallback && !unchanged(camera, cs)) {
    cameraStates.delete(camera);
    cs = fallbackCamera(scene, camera);
  }
  correctFeaturedFraming(scene, camera);
  const lighting = applyLightingV22(scene, camera, renderer);
  return { camera: cs, lighting };
}

export function installBrowserLook() {
  if (typeof window === "undefined") return;
  setLookV22Enabled(shouldUseLookV22(window.location.search));
  if (!enabled) return;

  // Share the observer with cover export when that hook was installed first.
  const observer = window.__THREE_DEVTOOLS__ || new EventTarget();
  window.__THREE_DEVTOOLS__ = observer;
  const wrapped = new WeakSet();
  observer.addEventListener("observe", (event) => {
    const renderer = event.detail;
    if (!renderer?.isWebGLRenderer || wrapped.has(renderer)) return;
    wrapped.add(renderer);
    const original = renderer.render;
    renderer.render = function (scene, camera, ...rest) {
      const result = prepareFrameV22(scene, camera, this);
      if (result) {
        const cs = result.camera;
        const l = result.lighting;
        window.__threejsShortsLook = {
          version: "2.2.0",
          palette: l.palette,
          toneMapping: this.toneMapping,
          exposure: this.toneMappingExposure,
          fov: camera.fov,
          filmGauge: camera.filmGauge,
          customFov: cs.custom,
          ratio: cs.ratio,
          correction: cs.correction,
          obstacleFallback: !!cs.obstacleFallback,
          shot: cs.shot?.name || null,
          position: camera.position.toArray(),
          shadowCasters: (() => {
            let n = 0;
            scene.traverse((o) => { if (o.isLight && o.castShadow) n++; });
            return n;
          })(),
        };
      }
      return original.call(this, scene, camera, ...rest);
    };
  });
}
