import * as THREE from "three";
import { correctFeaturedFraming } from "./look.js";
import {
  CAPTION_SAFE_ZONE, CAPTION_STYLE, captionBox, resolveCaptionY,
  renderedCaptionPhrases, layoutCaption,
} from "./captions.js";

// ---------------------------------------------------------------------------
// threejs-shorts v2.0 — automated pre-render 3D QA gate
//
// validateShotQA(scene, camera, { featuredActors, requiredProps, surfaces })
// catches, BEFORE a single frame is rendered:
//   * clipped / missing heads   (head projected outside the safe NDC window or behind camera)
//   * occluded faces            (Raycaster from camera to headAnchor blocked by wall/booth/prop)
//   * missing story props       (required prop hidden, zero-scale, or outside the frustum)
//   * floating / sunk props     (Box3 bottom not flush with its expected surface)
// ---------------------------------------------------------------------------

export const QA_LIMITS = {
  headTopNdcMax: 0.88,   // crown above this = clipped at the top edge
  headNdcMin: 1 - 2 * captionBox().top / 1920, // v2.1 top of default subtitle rectangle
  headNdcBottom: -0.55,  // absolute lower limit for a visible head
  headNdcXMax: 0.88,     // |ndcX| above this = clipped at a side edge
  surfaceTol: 0.03,
  occlusionEps: 0.04,
};

function isVisibleChain(o, stopAt = null) {
  let n = o;
  while (n) {
    if (n.visible === false) return false;
    if (n === stopAt) break;
    n = n.parent;
  }
  return true;
}

function zeroScaleChain(o) {
  let n = o;
  while (n) {
    if (Math.abs(n.scale.x) < 1e-6 || Math.abs(n.scale.y) < 1e-6 || Math.abs(n.scale.z) < 1e-6) return true;
    n = n.parent;
  }
  return false;
}

function worldOf(o) {
  o.updateWorldMatrix(true, false);
  return o.getWorldPosition(new THREE.Vector3());
}

function inFront(camera, p) {
  const v = p.clone().applyMatrix4(camera.matrixWorldInverse);
  return v.z < -camera.near;
}

function actorRoot(a) { return a && a.root ? a.root : a; }
function actorName(a, i) {
  return (a && (a.name || (a.root && a.root.name))) || ("actor" + i);
}

function isDescendantOf(obj, ancestor) {
  let n = obj;
  while (n) { if (n === ancestor) return true; n = n.parent; }
  return false;
}

function materialTransparent(m) {
  if (!m) return false;
  const mats = Array.isArray(m) ? m : [m];
  return mats.every((mm) => mm && mm.transparent && (mm.opacity ?? 1) < 0.5);
}

/** Head bounds in world space, using headAnchor/headTopAnchor when present. */
export function headPoints(actor) {
  const root = actorRoot(actor);
  root.updateMatrixWorld(true);
  let center = null, top = null;
  if (actor.headAnchor) center = worldOf(actor.headAnchor);
  if (actor.headTopAnchor) top = worldOf(actor.headTopAnchor);
  if ((!center || !top) && actor.head) {
    const b = new THREE.Box3().setFromObject(actor.head);
    const c = b.getCenter(new THREE.Vector3());
    center = center || c;
    top = top || new THREE.Vector3(c.x, b.max.y, c.z);
  }
  if (!center) {
    center = worldOf(root).add(new THREE.Vector3(0, 1.8, 0));
  }
  if (!top) top = center.clone().add(new THREE.Vector3(0, 0.42, 0));
  // Side extents of the head (ears) for left/right clipping.
  let halfW = 0.36;
  if (actor.head) {
    const b = new THREE.Box3().setFromObject(actor.head);
    if (!b.isEmpty()) halfW = Math.max(0.2, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2);
  }
  return { center, top, halfW };
}

export function validateShotQA(scene, camera, opts = {}) {
  correctFeaturedFraming(scene, camera);
  const L = { ...QA_LIMITS, ...(opts.limits || {}) };
  const failures = [];
  const warnings = [];
  const checks = [];
  scene.updateMatrixWorld(true);
  camera.updateWorldMatrix(true, false);
  camera.updateProjectionMatrix();

  const actors = opts.featuredActors || [];
  actors.forEach((actor, i) => {
    const name = actorName(actor, i);
    const root = actorRoot(actor);
    if (!isVisibleChain(root) || (actor.head && actor.head.visible === false && !opts.allowHiddenHeads)) {
      if (opts.allowHiddenHeads && actor.head && actor.head.visible === false) {
        checks.push({ actor: name, skipped: "head hidden (POV look-down)" });
        return;
      }
      failures.push({ type: "missing_head", actor: name, detail: "featured actor or its head is hidden" });
      return;
    }
    const { center, top, halfW } = headPoints(actor);
    const ndcC = center.clone().project(camera);
    const ndcT = top.clone().project(camera);
    const rec = { actor: name, headNdc: [ndcC.x, ndcC.y].map((v) => +v.toFixed(3)), crownNdc: [ndcT.x, ndcT.y].map((v) => +v.toFixed(3)) };
    checks.push(rec);

    if (!inFront(camera, center) || !inFront(camera, top)) {
      failures.push({ type: "head_behind_camera", actor: name, detail: "head is behind the camera" });
      return;
    }
    if (ndcT.y > L.headTopNdcMax) {
      failures.push({ type: "clipped_head_top", actor: name, detail: "crown ndcY " + ndcT.y.toFixed(3) + " > " + L.headTopNdcMax });
    }
    let activeCaptionY = CAPTION_STYLE.y;
    let captionPositionValid = true;
    try {
      activeCaptionY = resolveCaptionY({}, opts.caption_y ?? opts.captionY ?? CAPTION_STYLE.y);
    } catch {
      captionPositionValid = false;
    }
    const activeBox = captionBox(captionPositionValid ? activeCaptionY : CAPTION_STYLE.y);
    const headX = (ndcC.x + 1) / 2 * 1080;
    const headY = (1 - ndcC.y) / 2 * 1920;
    const headOverlapsCaption = headX >= activeBox.left && headX <= activeBox.right &&
      headY >= activeBox.top && headY <= activeBox.bottom;

    if (opts.limits && opts.limits.headNdcMin !== undefined) {
      if (ndcC.y < L.headNdcMin) {
        failures.push({ type: "clipped_head_bottom", actor: name, detail: "head ndcY " + ndcC.y.toFixed(3) + " < " + L.headNdcMin });
      }
    } else if (ndcC.y < L.headNdcBottom) {
      failures.push({ type: "clipped_head_bottom", actor: name, detail: "head ndcY " + ndcC.y.toFixed(3) + " < " + L.headNdcBottom });
    } else if (headOverlapsCaption) {
      const detail = "head overlaps the v2.1 subtitle rectangle at y=" + activeCaptionY + "; move subtitles up to y=560-700 or reframe the shot";
      if (opts.caption_y !== undefined || opts.captionY !== undefined || opts.captions) {
        failures.push({ type: "head_overlaps_caption", actor: name, detail });
      } else {
        warnings.push({ type: "head_overlaps_caption", actor: name, detail });
      }
    }
    // Side clip: check head center and approximate left/right edges in camera space.
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const edgeA = center.clone().addScaledVector(right, halfW).project(camera);
    const edgeB = center.clone().addScaledVector(right, -halfW).project(camera);
    if (Math.abs(ndcC.x) > L.headNdcXMax || Math.min(edgeA.x, edgeB.x) > L.headNdcXMax || Math.max(edgeA.x, edgeB.x) < -L.headNdcXMax) {
      failures.push({ type: "clipped_head_side", actor: name, detail: "head ndcX " + ndcC.x.toFixed(3) + " outside ±" + L.headNdcXMax });
    } else if (Math.abs(ndcC.x) > 0.72 || edgeA.x > 0.98 || edgeB.x < -0.98 || edgeB.x > 0.98 || edgeA.x < -0.98) {
      warnings.push({ type: "head_near_side_edge", actor: name, detail: "head ndcX " + ndcC.x.toFixed(3) });
    }

    // Occlusion: camera -> head center.
    if (opts.checkOcclusion !== false) {
      const origin = worldOf(camera);
      const dir = center.clone().sub(origin);
      const dist = dir.length();
      dir.normalize();
      const rc = new THREE.Raycaster(origin, dir, camera.near, Math.max(camera.near, dist - L.occlusionEps));
      const hits = rc.intersectObjects(scene.children, true);
      const headGroup = actor.head || null;
      for (const h of hits) {
        const o = h.object;
        if (!o.isMesh) continue;
        if (!isVisibleChain(o)) continue;
        if (materialTransparent(o.material)) continue;
        if (o.geometry && o.geometry.type === "CircleGeometry") continue; // contact blob
        if (headGroup && isDescendantOf(o, headGroup)) continue;
        // A hit on the actor's own body is fine only if it is not covering the face;
        // torso/arms between camera and head still count as occlusion.
        const blocker = o.name || o.parent?.name || o.geometry?.type || "mesh";
        const own = isDescendantOf(o, root);
        failures.push({
          type: "occluded_head",
          actor: name,
          detail: (own ? "own body part" : "object") + " '" + blocker + "' blocks camera line of sight to the head",
        });
        break;
      }
    }
  });

  // Required props in frustum and visible.
  const frustum = new THREE.Frustum();
  frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  (opts.requiredProps || []).forEach((entry, i) => {
    const wrapped = entry && typeof entry === "object" && "object" in entry && !entry.isObject3D;
    const obj = wrapped ? entry.object : entry;
    const name = (entry && entry.name) || (obj && obj.name) || ("prop" + i);
    if (!obj) { failures.push({ type: "missing_prop", prop: name, detail: "required prop object is null" }); return; }
    if (!isVisibleChain(obj)) { failures.push({ type: "missing_prop", prop: name, detail: "required prop is hidden" }); return; }
    if (zeroScaleChain(obj)) { failures.push({ type: "missing_prop", prop: name, detail: "required prop has zero scale" }); return; }
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj);
    if (b.isEmpty()) { failures.push({ type: "missing_prop", prop: name, detail: "required prop has no geometry" }); return; }
    if (!frustum.intersectsBox(b)) { failures.push({ type: "prop_out_of_frame", prop: name, detail: "required prop is outside the camera frustum" }); return; }
    // Prop must be in front of the camera.
    if (!inFront(camera, b.getCenter(new THREE.Vector3()))) {
      failures.push({ type: "prop_out_of_frame", prop: name, detail: "required prop is behind the camera" });
      return;
    }
    // Held props must still be parented under a hand socket.
    if (entry && entry.held && !heldBySocket(obj)) {
      failures.push({ type: "held_prop_detached", prop: name, detail: "held prop is not parented to a hand socket" });
    }
  });

  // Surface grounding.
  (opts.surfaces || []).forEach((s, i) => {
    const obj = s.object || s.obj;
    const name = s.name || (obj && obj.name) || ("surfaceProp" + i);
    if (!obj) { failures.push({ type: "floating_prop", prop: name, detail: "object missing" }); return; }
    if (!isVisibleChain(obj)) return;
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj);
    const gap = b.min.y - s.surfaceY;
    const tol = s.tol ?? L.surfaceTol;
    if (gap > tol) failures.push({ type: "floating_prop", prop: name, detail: "bottom is " + gap.toFixed(3) + " above surface y=" + s.surfaceY });
    else if (gap < -tol) failures.push({ type: "sunk_prop", prop: name, detail: "bottom is " + (-gap).toFixed(3) + " below surface y=" + s.surfaceY });
  });

  return { ok: failures.length === 0, failures, warnings, checks };
}

function outsideSafeZone(b) {
  if (!b || ![b.left, b.right, b.top, b.bottom].every(Number.isFinite)) return true;
  const z = CAPTION_SAFE_ZONE;
  return b.left < z.left - 1e-6 || b.right > z.right + 1e-6 ||
    b.top < z.top - 1e-6 || b.bottom > z.bottom + 1e-6 ||
    b.left > b.right || b.top > b.bottom;
}

/**
 * Validate subtitle placement and duration. Accepts word captions, prepared
 * phrases, or a timeline object containing captions and optional shots.
 */
export function validateCaptionsQA(input, options = {}) {
  const failures = [];
  const warnings = [];
  const checks = [];
  const timeline = input && !Array.isArray(input) ? input : null;
  const captions = timeline ? timeline.captions : input;
  const shots = options.shots ?? timeline?.shots ?? [];
  if (!captions || !captions.length) return { ok: true, failures, warnings, checks };

  const fail = (type, c, detail, i) => failures.push({
    type, caption: i, text: c?.text ?? "", start: c?.start, detail,
  });

  // Check source entries before grouping so invalid data cannot disappear.
  captions.forEach((c, i) => {
    if (!c || !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.end <= c.start) {
      fail("caption_invalid_timing", c, "subtitle must have finite start and end times with end > start", i);
    }
    if (!c) return;
    try {
      resolveCaptionY(c);
    } catch (e) {
      fail("caption_outside_safe_zone", c, e.message, i);
    }
    if (c.x !== undefined && c.x !== 540) {
      fail("caption_outside_safe_zone", c, "subtitle x=" + c.x + "; subtitles must be centered at x=540", i);
    }
    if (c.bounds && outsideSafeZone(c.bounds)) {
      fail("caption_outside_safe_zone", c, "subtitle bounds " + JSON.stringify(c.bounds) + " fall outside x=210-870, y=288-1248", i);
    }
  });
  if (failures.some((f) => f.type === "caption_invalid_timing")) {
    return { ok: false, failures, warnings, checks };
  }

  let phrases;
  try {
    phrases = renderedCaptionPhrases(captions, { ctx: options.ctx || null });
  } catch (e) {
    failures.push({ type: "caption_layout", detail: e.message });
    return { ok: false, failures, warnings, checks };
  }

  phrases.forEach((c, i) => {
    const duration = c.end - c.start;
    if (duration < CAPTION_STYLE.minDuration - 0.0005 && c.punchline !== true) {
      fail("caption_too_short", c, "subtitle lasts " + duration.toFixed(3) + "s; minimum is 0.30s unless marked punchline", i);
    }
    const positions = [undefined];
    // A phrase can cross a shot boundary; check every position used during it.
    for (const shot of shots) {
      if (shot.t1 > c.start && shot.t0 < c.end) {
        const y = shot.caption_y ?? shot.captionY ?? shot.caption?.y;
        if (y !== undefined && y !== null && !positions.includes(y)) positions.push(y);
      }
    }
    if (options.y !== undefined) positions.push(options.y);

    for (const override of positions) {
      try {
        const y = resolveCaptionY(c, override);
        const layout = layoutCaption(options.ctx || null, c, { y });
        const b = layout.bounds;
        if (outsideSafeZone(b)) {
          fail("caption_outside_safe_zone", c, "subtitle bounds " + JSON.stringify(b) + " fall outside x=210-870, y=288-1248", i);
        }
        if (layout.size < CAPTION_STYLE.minFontSize) {
          fail("caption_font_too_small", c, "subtitle font is smaller than 76px", i);
        }
        checks.push({ caption: i, text: c.text, start: c.start, end: c.end, y, fontSize: layout.size, bounds: b });
      } catch (e) {
        const duplicate = failures.some((f) => f.type === "caption_outside_safe_zone" && f.text === c.text && f.detail === e.message);
        if (!duplicate) fail("caption_outside_safe_zone", c, e.message, i);
      }
    }
    const next = phrases[i + 1];
    if (next && c.end > next.start + 0.001) {
      fail("caption_overlap", c, "subtitle overlaps the following subtitle", i);
    }
  });

  return { ok: failures.length === 0, failures, warnings, checks };
}

export function heldBySocket(obj) {
  let n = obj;
  while (n) {
    if (n.name === "leftHandSocket" || n.name === "rightHandSocket") return true;
    n = n.parent;
  }
  return false;
}

/**
 * Validate a list of shots. For each shot, calls applyShot(shot, t) which must
 * pose the scene and camera exactly as the renderer would at time t, then runs
 * validateShotQA. Samples the shot start, middle, and end by default.
 */
export function validateTimelineQA(scene, camera, shots, applyShot, specForShot, { samples = [0.05, 0.5, 0.95], captions = undefined, ctx = null } = {}) {
  const results = [];
  let timelineCaptions = captions;
  if (timelineCaptions === undefined && typeof window !== "undefined" && Array.isArray(window.__threejsShortsTimelines)) {
    const loaded = window.__threejsShortsTimelines;
    const match = loaded.find((tl) => tl.shots === shots) ||
      loaded.find((tl) => Array.isArray(tl.shots) && shots && tl.shots.length === shots.length &&
        tl.shots.every((s, i) => s.t0 === shots[i].t0 && s.t1 === shots[i].t1));
    if (match) timelineCaptions = match.captions;
  }

  (shots || []).forEach((shot, i) => {
    for (const u of samples) {
      const t = shot.t0 + (shot.t1 - shot.t0) * u;
      applyShot(shot, t);
      const spec = { ...(typeof specForShot === "function" ? (specForShot(shot, t) || {}) : (shot.qa || specForShot || {})) };
      const y = shot.caption_y ?? shot.captionY ?? shot.caption?.y;
      if (y !== undefined && y !== null && spec.caption_y === undefined && spec.captionY === undefined) spec.caption_y = y;
      if (timelineCaptions && spec.captions === undefined) {
        spec.captions = timelineCaptions;
        if (spec.caption_y === undefined && spec.captionY === undefined) {
          const active = timelineCaptions.find((c) => t >= c.start && t < c.end);
          if (active) {
            const ay = active.caption_y ?? active.captionY ?? active.y;
            if (ay !== undefined && ay !== null) spec.caption_y = ay;
          }
        }
      }
      const r = validateShotQA(scene, camera, spec);
      results.push({ shot: i, name: shot.name, t: +t.toFixed(3), ...r });
    }
  });
  const failures = results.filter((r) => !r.ok);
  const report = { ok: failures.length === 0, shots: results.length, failed: failures.length, results };
  if (timelineCaptions !== undefined) {
    let captionCtx = ctx;
    if (!captionCtx && typeof document !== "undefined") {
      const canvas = document.getElementById("cap");
      if (canvas) captionCtx = canvas.getContext("2d");
    }
    const captionReport = validateCaptionsQA(timelineCaptions, { shots, ctx: captionCtx });
    report.captions = {
      ok: captionReport.ok,
      checked: captionReport.checks.length,
      failures: captionReport.failures,
      warnings: captionReport.warnings,
    };
    report.ok = report.ok && captionReport.ok;
    if (!captionReport.ok) report.failures = captionReport.failures;
  }
  return report;
}
