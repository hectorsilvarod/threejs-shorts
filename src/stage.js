import * as THREE from "three";
import { createCharacter, setBrows, setJaw } from "./characters.js";
import { buildSet } from "./sets.js";
import { applyCamera } from "./camera.js";
import { validateTimelineQA } from "./qa.js";
import { drawCaption } from "./captions.js";

/**
 * Create a reusable two-character stage.
 * buildEnvironment(scene) can replace the built-in set.
 * animate(t, context) can add custom animation.
 */
export async function createStage({ buildEnvironment, characters, animate } = {}) {
  const params = new URLSearchParams(location.search);
  const W = Number(params.get("w") || 1080);
  const H = Number(params.get("h") || 1920);
  const canvas = document.getElementById("c");
  const cap = document.getElementById("cap");
  for (const c of [canvas, cap]) { c.width = W; c.height = H; }
  document.body.style.width = W + "px";
  document.body.style.height = H + "px";

  await document.fonts.load("900 100px Montserrat");
  const timelineUrl = params.get("timeline") || "/examples/first-short/timeline.json";
  const response = await fetch(timelineUrl);
  if (!response.ok) throw new Error("Could not load timeline: " + timelineUrl);
  const timeline = await response.json();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, W / H, 0.05, 80);
  const ctx = cap.getContext("2d");
  if (buildEnvironment) await buildEnvironment(scene, timeline);
  else buildSet(scene, timeline.set || "diner");
  if (timeline.lighting) scene.userData.lighting = timeline.lighting;

  const defaults = [
    { name: "left", speaker: "left", x: -0.55, shirt: "#7656c9", skin: "#e0ac86" },
    { name: "right", speaker: "right", x: 0.55, shirt: "#e87565", skin: "#8d5538" },
  ];
  let specs = timeline.characters || characters || defaults;
  if (!timeline.characters && !characters) {
    const speakers = [...new Set((timeline.lines || []).map((l) => l.speaker))];
    specs = defaults.map((d, i) => ({ ...d, speaker: speakers[i] || d.speaker }));
  }
  if (!Array.isArray(specs) || specs.length === 0) throw new Error("A stage needs at least one character.");

  const color = (v) => typeof v === "string" ? new THREE.Color(v).getHex() : v;
  const actors = specs.map((spec, i) => {
    const opts = { eyes: "wide", goatee: false };
    for (const key of ["skin", "skinDark", "shirt", "pants", "hair"]) {
      if (spec[key] !== undefined) opts[key] = color(spec[key]);
    }
    if (spec.skin !== undefined && spec.skinDark === undefined) {
      opts.skinDark = new THREE.Color(opts.skin).multiplyScalar(0.8).getHex();
    }
    for (const key of ["eyes", "goatee", "hat", "vest"]) if (spec[key] !== undefined) opts[key] = spec[key];
    const actor = createCharacter(opts, scene);
    actor.root.name = spec.name || "character" + (i + 1);
    actor.root.position.set(spec.x ?? (i === 0 ? -0.55 : 0.55), 0, spec.z ?? 0);
    actor.root.rotation.y = spec.rotation ?? (i === 0 ? 0.18 : -0.18);
    for (const eye of [actor.eyeL, actor.eyeR]) {
      eye.lidTop.material = new THREE.MeshStandardMaterial({ color: opts.skin ?? 0xc47a4e, flatShading: true });
      eye.lidBot.material = eye.lidTop.material;
    }
    actor.speaker = spec.speaker || actor.root.name;
    return actor;
  });

  const context = { THREE, scene, camera, timeline, actors };
  function pose(t) {
    let shot = timeline.shots[0];
    for (const s of timeline.shots) if (t >= s.t0) shot = s;
    applyCamera(camera, shot, t, { timeline });
    const lines = timeline.lines || [];
    let current = null;
    for (const l of lines) if (t >= l.start) current = l;
    actors.forEach((actor, i) => {
      const speaking = lines.find((l) => l.speaker === actor.speaker && t >= l.start && t < l.end);
      actor.body.position.y = Math.abs(Math.sin(t * 3 + i)) * 0.012;
      actor.head.rotation.y = Math.sin(t * 1.6 + i * 2) * 0.08;
      actor.head.rotation.z = speaking ? Math.sin(t * 5 + i) * 0.035 : 0;
      actor.armL.rotation.set(0, 0, -0.08);
      actor.armR.rotation.set(0, 0, 0.08);
      actor.elbowL.rotation.set(0, 0, 0);
      actor.elbowR.rotation.set(0, 0, 0);
      if (speaking) {
        const side = i % 2 === 0 ? "R" : "L";
        actor["arm" + side].rotation.x = -0.55 - Math.sin(t * 6) * 0.15;
        actor["elbow" + side].rotation.x = -0.65;
      }
      const word = (timeline.words || []).find((w) => w.speaker === actor.speaker && t >= w.start && t < w.end);
      setJaw(actor, word ? 0.25 + 0.55 * Math.abs(Math.sin((t - word.start) * 18)) : 0);
      let mood = "deadpan";
      for (const l of lines) {
        if (l.start <= t && l.speaker === actor.speaker && l.mood) mood = l.mood;
      }
      if (current?.reaction?.[actor.speaker]) mood = current.reaction[actor.speaker];
      setBrows(actor, mood);
    });
    if (animate) animate(t, { ...context, shot, current });
    scene.updateMatrixWorld(true);
    return shot;
  }

  window.renderAt = (t) => {
    pose(t);
    renderer.render(scene, camera);
    drawCaption(ctx, t, timeline.captions || [], W, H, { shots: timeline.shots });
  };
  window.runShotQA = () => validateTimelineQA(scene, camera, timeline.shots,
    (_shot, t) => pose(t),
    (shot) => ({
      featuredActors: shot.qa?.actors
        ? shot.qa.actors.map((name) => {
            const a = actors.find((x) => x.root.name === name);
            if (!a) throw new Error("Unknown QA actor: " + name);
            return a;
          })
        : actors,
    }),
    { captions: timeline.captions || [], ctx });

  window.renderAt(0);
  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  window.glInfo = {
    renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
  };
  window.sceneReady = true;
  return context;
}
