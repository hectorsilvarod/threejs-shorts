import fs from "fs";
import path from "path";
import { ROOT } from "./runtime.mjs";

export const SETS = ["convenience", "grocery", "diner", "elevator", "drive_thru", "waiting_room"];
export const SFX = ["beep", "buzz", "thud", "rustle", "footstep", "steps", "gasp", "sting", "crackle", "rumble", "door", "tick"];

export function readJSON(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { throw new Error("Cannot read " + file + ": " + e.message); }
}

export function validateScript(script) {
  if (!script || !Array.isArray(script.lines) || script.lines.length === 0) {
    throw new Error("The script needs a non-empty \"lines\" array.");
  }
  const ids = new Set();
  for (const [i, line] of script.lines.entries()) {
    if (!line || typeof line !== "object") throw new Error("Line " + (i + 1) + " must be an object.");
    if (typeof line.id !== "string" || !/^[A-Za-z0-9_-]+$/.test(line.id)) {
      throw new Error("Line " + (i + 1) + " needs an id containing only letters, numbers, _ or -.");
    }
    if (ids.has(line.id)) throw new Error("Duplicate line id: " + line.id);
    ids.add(line.id);
    if (typeof line.text !== "string" || !line.text.trim()) throw new Error("Line " + line.id + " needs text.");
    if (line.gap !== undefined && (!Number.isFinite(line.gap) || line.gap < 0)) {
      throw new Error("Line " + line.id + ": gap must be a non-negative number.");
    }
  }
  if (script.sfx !== undefined && !Array.isArray(script.sfx)) throw new Error("sfx must be an array.");
  for (const s of script.sfx || []) {
    if (!s || !SFX.includes(s.name)) throw new Error("Unknown sound effect: " + s?.name + ". Choose from: " + SFX.join(", "));
    if (!ids.has(s.after)) throw new Error("Sound effect " + s.name + " refers to an unknown line: " + s.after);
  }
  return script;
}

/** Accept a project directory, a scene.js file, or a standalone script.json. */
export function loadProject(input) {
  if (!input) throw new Error("Supply a scene directory, scene.js file, or script.json file.");
  const abs = path.resolve(input);
  if (!fs.existsSync(abs)) throw new Error("Scene not found: " + input);
  const stat = fs.statSync(abs);
  const dir = stat.isDirectory() ? abs : path.dirname(abs);
  let scriptPath = path.join(dir, "script.json");
  let scenePath = path.join(dir, "scene.js");
  if (!stat.isDirectory()) {
    if (abs.endsWith(".json")) scriptPath = abs;
    else if (abs.endsWith(".js") || abs.endsWith(".mjs")) scenePath = abs;
    else throw new Error("Expected a directory, a .js scene, or a .json script: " + input);
  }
  if (!fs.existsSync(scriptPath)) throw new Error("Missing script: " + scriptPath);
  const script = validateScript(readJSON(scriptPath));
  const timelinePath = path.join(dir, "timeline.json");
  const timeline = fs.existsSync(timelinePath) ? readJSON(timelinePath) : {};
  if (!fs.existsSync(scenePath)) {
    if (!stat.isDirectory() && !abs.endsWith(".json")) throw new Error("Scene not found: " + scenePath);
    scenePath = path.join(ROOT, "src", "default-scene.js");
  }
  const name = path.basename(dir).replace(/[^A-Za-z0-9_-]/g, "-") || "short";
  return { dir, name, scriptPath, script, scenePath, timeline };
}

function cameraFor(value, timeline, index) {
  if (!value || typeof value !== "object") throw new Error("Shot " + (index + 1) + " needs a camera.");
  for (const k of ["px", "py", "pz", "lx", "ly", "lz"]) {
    if (!Number.isFinite(value[k])) throw new Error("Shot " + (index + 1) + ": camera." + k + " must be a number.");
  }
  return value;
}

/** Build the final timeline from generated speech timings and optional camera shots. */
export function buildTimeline(meta, config = {}) {
  if (!Number.isFinite(meta.duration) || meta.duration <= 0) throw new Error("Audio duration is invalid.");
  const duration = Math.ceil(meta.duration * 30 - 1e-6) / 30;
  const lines = new Map((meta.lines || []).map((l) => [l.id, l]));
  const authored = config.shots?.length ? config.shots : [{
    name: "establishing_wide",
    cam: { px: 0.3, py: 2.1, pz: 6.8, lx: 0, ly: 1.45, lz: 0, fov: 46 },
    qa: { actors: ["left", "right"] },
  }];
  const shots = authored.map((shot, i) => {
    let t0 = i === 0 ? 0 : shot.t0;
    if (i > 0 && shot.startLine !== undefined) {
      const line = lines.get(shot.startLine);
      if (!line) throw new Error("Shot " + (i + 1) + " starts at unknown line: " + shot.startLine);
      t0 = line.start;
    }
    if (!Number.isFinite(t0) || t0 < 0 || t0 >= duration) {
      throw new Error("Shot " + (i + 1) + " has an invalid start time.");
    }
    const result = { ...shot, t0, cam: cameraFor(shot.cam, config, i) };
    delete result.startLine;
    if (shot.camEnd) cameraFor(shot.camEnd, config, i);
    return result;
  });
  for (let i = 0; i < shots.length; i++) {
    shots[i].t1 = i + 1 < shots.length ? shots[i + 1].t0 : duration;
    if (shots[i].t1 <= shots[i].t0) throw new Error("Shots must be in increasing time order.");
  }
  const captions = (meta.phrases || meta.captions || []).map((c) => ({ ...c, end: Math.min(c.end, duration) }));
  const timeline = {
    ...config,
    duration,
    fps: 30,
    shots,
    lines: meta.lines || [],
    words: meta.captions || [],
    captions,
    caption_version: "2.1",
  };
  delete timeline.phrases;
  return timeline;
}
