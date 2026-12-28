#!/usr/bin/env node
// Export a subtitle-free 1080x1920 cover.
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import puppeteer from "puppeteer-core";
import { acquireSharedCpuLock, releaseSharedCpuLock } from "../src/render-lock.mjs";
import { renderedCaptionPhrases } from "../src/captions.js";
import { ROOT as ENGINE, findPython } from "../src/runtime.mjs";
import { findChrome, browserArgs, defaultGL, GL_MODES } from "../src/browser.mjs";
import { Mounts, startServer, closeServer } from "../src/server.mjs";

const HELPER = path.join(ENGINE, "tools", "cover_image.py");

export const USAGE = [
  "Usage:",
  "  node tools/export_cover.mjs examples/first-short [--t 1.0] [--out output/cover.png]",
  "  node tools/export_cover.mjs --mp4 output/first-short/video.mp4 [--timeline output/first-short/timeline.json] [--t 6.5]",
  "  node tools/export_cover.mjs --validate output/cover.png",
  "",
  "Options:",
  "  --scene <directory|file>     Scene directory or scene.js to render directly.",
  "  --query <query>              Engine query, as used by src/render.mjs.",
  "  --mp4 <file>                 Extract from a rendered MP4; only subtitle-free frames are accepted.",
  "  --timeline <file>            Subtitle timeline (auto-detected beside the MP4 or scene).",
  "  --t <seconds>                Export this timestamp. Default: auto-pick between 2 and 8 seconds.",
  "  --out <file>                 Output .png, .jpg, or .jpeg. Default: output/<scene>_cover.png.",
  "  --brighten [auto|force]      auto (default) lifts dark scenes; force applies a subtle lift.",
  "  --no-brighten                Disable brightening.",
  "  --text <2-3 words>           Optional cover text. Default: no text.",
  "  --gl <llvmpipe|swiftshader|native>  WebGL backend. Default depends on the operating system.",
  "  --validate <file>            Check an existing cover without changing it.",
].join("\n");

function run(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || cmd + " failed").trim());
  return r.stdout;
}

function imageHelper(req) {
  return JSON.parse(run(findPython(), [HELPER], { input: JSON.stringify(req) }));
}

export function validateCover(file) {
  return imageHelper({ action: "validate", path: path.resolve(file) });
}

function number(value, name) {
  if (value === undefined || value === "" || !Number.isFinite(Number(value)) || Number(value) < 0) {
    throw new Error(name + " must be a non-negative number.");
  }
  return Number(value);
}

export function parseCoverArgs(args) {
  const o = { brighten: "auto" };
  const values = new Set(["scene", "query", "mp4", "timeline", "t", "out", "text", "gl", "validate"]);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") return { help: true };
    if (a === "--no-brighten") { o.brighten = "off"; continue; }
    if (a === "--brighten") {
      if (args[i + 1] === "auto" || args[i + 1] === "force") o.brighten = args[++i];
      else o.brighten = "auto";
      continue;
    }
    if (a.startsWith("--brighten=")) {
      const v = a.split("=")[1];
      if (!["auto", "force"].includes(v)) throw new Error("--brighten must be auto or force.");
      o.brighten = v;
      continue;
    }
    if (!a.startsWith("--")) {
      if (o.scene || o.mp4) throw new Error("Unexpected argument: " + a);
      if (/\.mp4$/i.test(a)) o.mp4 = a;
      else o.scene = a;
      continue;
    }
    const eq = a.indexOf("=");
    const key = (eq >= 0 ? a.slice(2, eq) : a.slice(2));
    const normalized = key === "time" || key === "timestamp" ? "t" : key;
    if (!values.has(normalized)) throw new Error("Unknown argument: " + a);
    let value;
    if (eq >= 0) value = a.slice(eq + 1);
    else {
      if (i + 1 >= args.length || args[i + 1].startsWith("--")) throw new Error("Missing value for " + a);
      value = args[++i];
    }
    o[normalized] = value;
  }
  if (o.t !== undefined) o.t = number(o.t, "--t");
  return o;
}

function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function resolveScene(value) {
  if (value === undefined) return null;
  const p = path.resolve(String(value));
  if (fs.existsSync(p)) return fs.statSync(p).isDirectory() ? p : path.dirname(p);
  throw new Error("Scene not found: " + value);
}

export function resolveCoverOptions(input, mounts = new Mounts()) {
  const o = { brighten: "auto", ...input };
  if (!["auto", "force", "off"].includes(o.brighten)) throw new Error("Invalid brightening mode.");
  if (o.gl && !GL_MODES.includes(o.gl)) throw new Error("--gl must be llvmpipe, swiftshader, or native.");
  if (o.t !== undefined) o.t = number(o.t, "--t");
  if (o.text !== undefined) {
    const n = o.text.trim().split(/\s+/).filter(Boolean).length;
    if (n < 2 || n > 3) throw new Error("--text must contain 2 or 3 words.");
  }
  let dir = resolveScene(o.scene);
  const params = new URLSearchParams(o.query || "");
  if (o.mp4) {
    o.mp4 = path.resolve(o.mp4);
    if (!fs.existsSync(o.mp4)) throw new Error("MP4 not found: " + o.mp4);
    if (!dir) {
      let d = path.dirname(o.mp4);
      for (let i = 0; i < 3; i++) {
        if (fs.existsSync(path.join(d, "timeline.json"))) { dir = d; break; }
        const parent = path.dirname(d);
        if (parent === d) break;
        d = parent;
      }
    }
  }
  if (!o.mp4 && !dir && !o.query) throw new Error("Supply --scene, --query, or --mp4.");
  if (!o.mp4) {
    if (dir && !params.has("scene")) {
      const selected = path.resolve(String(o.scene));
      const scene = fs.statSync(selected).isFile() ? selected : path.join(dir, "scene.js");
      if (!fs.existsSync(scene)) throw new Error("Scene not found: " + scene);
      params.set("scene", mounts.urlFor(scene));
    }
    if (o.timeline) params.set("timeline", mounts.urlFor(path.resolve(o.timeline)));
    o.query = params.toString();
  }
  if (o.timeline) o.timeline = path.resolve(o.timeline);
  else if (params.get("timeline")) o.timeline = mounts.fileFor(params.get("timeline"));
  else if (dir && fs.existsSync(path.join(dir, "timeline.json"))) o.timeline = path.join(dir, "timeline.json");

  if (o.mp4 && !o.timeline) {
    throw new Error("No subtitle timeline found for this MP4. Pass --timeline so subtitle frames can be excluded, or export directly from the engine.");
  }
  o.tl = o.timeline ? readJSON(o.timeline) : null;
  if (o.mp4 && !Array.isArray(o.tl?.captions)) throw new Error("Timeline must contain a captions array.");

  const base = dir ? path.basename(dir) : (o.mp4 ? path.basename(o.mp4, path.extname(o.mp4)) : "cover");
  o.out = path.resolve(o.out || path.join(process.cwd(), "output", base + "_cover.png"));
  checkOutput(o);
  return o;
}

function canonical(p) {
  const abs = path.resolve(p);
  if (fs.existsSync(abs)) return fs.realpathSync(abs);
  let parent = path.dirname(abs);
  const rest = [path.basename(abs)];
  while (!fs.existsSync(parent) && path.dirname(parent) !== parent) {
    rest.unshift(path.basename(parent));
    parent = path.dirname(parent);
  }
  return path.join(fs.realpathSync(parent), ...rest);
}

function checkOutput(o) {
  if (!/\.(png|jpe?g)$/i.test(o.out)) throw new Error("Cover output must end in .png, .jpg, or .jpeg.");
  const out = canonical(o.out);
  for (const src of [o.mp4, o.timeline, o.sceneFile].filter(Boolean)) {
    if (canonical(src) === out) throw new Error("Cover output cannot overwrite its input.");
  }
}

export function captionIntervals(tl, timelinePath = "") {
  if (!tl || !Array.isArray(tl.captions)) throw new Error("A subtitle timeline with captions is required.");
  const intervals = tl.captions.map((c) => ({ start: Number(c.start), end: Number(c.end) }));
  for (const c of renderedCaptionPhrases(tl.captions)) intervals.push({ start: Number(c.start), end: Number(c.end) });
  if (Array.isArray(tl.phrases)) {
    for (const c of tl.phrases) intervals.push({ start: Number(c.start), end: Number(c.end) });
  }
  for (const c of intervals) {
    if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || c.end < c.start) throw new Error("Timeline contains invalid caption timing.");
  }
  return intervals;
}

export function hasSubtitle(intervals, t) {
  return intervals.some((c) => t >= c.start - 1e-6 && t < c.end - 1e-6);
}

function shotAt(tl, t) {
  const shots = tl?.shots || [];
  let found = null;
  for (const s of shots) if (t >= s.t0) found = s;
  return found;
}

function blackAt(tl, t) {
  const s = shotAt(tl, t);
  return Boolean((tl?.blackFrom != null && t >= tl.blackFrom) || s?.black);
}

function shotScore(tl, t) {
  const s = shotAt(tl, t);
  if (!s) return 0;
  const name = String(s.name || s.type || "");
  let score = 0;
  if (/twist|reveal|ending|punchline|black/i.test(name)) score -= 5;
  if (/medium|cabin|coverups/i.test(name)) score += 0.8;
  if (/establishing|wide/i.test(name)) score -= 0.25;
  if ((s.t0 > 0 && t - s.t0 < 0.1) || (s.t1 != null && s.t1 - t < 0.1)) score -= 0.6;
  return score;
}

function autoTimes(duration, tl) {
  if (duration <= 2) throw new Error("Video is too short for automatic selection at 2–8 seconds; specify --t.");
  const end = Math.min(8, duration - 1 / 30);
  const times = new Set();
  for (let t = 2; t <= end + 1e-6; t += 0.5) times.add(Number(t.toFixed(3)));
  for (const s of tl?.shots || []) {
    const mid = (Number(s.t0) + Number(s.t1)) / 2;
    if (mid >= 2 && mid <= end) times.add(Number(mid.toFixed(3)));
  }
  return [...times].sort((a, b) => a - b);
}

// Install before navigation so any Three.js scene can be inspected for visible faces.
export async function installCoverHooks(page) {
  await page.evaluateOnNewDocument(() => {
    const target = new EventTarget();
    window.__coverScenes = [];
    window.__coverRender = null;
    target.addEventListener("observe", (e) => {
      const obj = e.detail;
      if (obj?.isScene) window.__coverScenes.push(obj);
      if (obj?.isWebGLRenderer) {
        const original = obj.render;
        obj.render = function (scene, camera, ...rest) {
          if (scene?.isScene && camera?.isCamera) window.__coverRender = { scene, camera };
          return original.call(this, scene, camera, ...rest);
        };
      }
    });
    window.__THREE_DEVTOOLS__ = target;
  });
}

async function renderClean(page, t) {
  return page.evaluate(async (time) => {
    window.__threejsShortsCover = true;
    const cap = document.getElementById("cap");
    if (cap) cap.style.setProperty("display", "none", "important");
    await window.renderAt(time);

    const THREE = await import("three");
    let scene = window.__coverRender?.scene;
    let camera = window.__coverRender?.camera;
    if (!scene || !camera) {
      for (const key of Object.keys(window)) {
        try {
          const v = window[key];
          if (v && typeof v === "object" && v.scene?.isScene && v.camera?.isCamera) {
            scene = v.scene; camera = v.camera; break;
          }
        } catch {}
      }
    }
    const faces = [];
    if (scene && camera) {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      const visible = (o) => {
        for (let n = o; n; n = n.parent) if (!n.visible) return false;
        return true;
      };
      const camPos = camera.getWorldPosition(new THREE.Vector3());
      scene.traverse((o) => {
        if (o.name !== "headAnchor" || !visible(o)) return;
        const head = o.parent;
        const center = o.getWorldPosition(new THREE.Vector3());
        const front = head.localToWorld(new THREE.Vector3(0, 0.02, 0.34));
        const toCam = camPos.clone().sub(center).normalize();
        const facing = front.clone().sub(center).normalize().dot(toCam);
        const p = center.clone().project(camera);
        const x = (p.x + 1) * 540;
        const y = (1 - p.y) * 960;
        if (p.z < -1 || p.z > 1 || x < 0 || x > 1080 || y < 0 || y > 1920 || facing <= 0.15) return;
        const top = head.localToWorld(new THREE.Vector3(0, 0.39, 0)).project(camera);
        const bottom = head.localToWorld(new THREE.Vector3(0, -0.36, 0)).project(camera);
        const height = Math.abs(top.y - bottom.y) * 960;
        const origin = front.clone();
        const dir = origin.clone().sub(camPos);
        const dist = dir.length();
        dir.normalize();
        const rc = new THREE.Raycaster(camPos, dir, camera.near, Math.max(camera.near, dist - 0.08));
        let occluded = false;
        for (const hit of rc.intersectObjects(scene.children, true)) {
          const obj = hit.object;
          if (!obj.isMesh || !visible(obj)) continue;
          let own = false;
          for (let n = obj; n; n = n.parent) if (n === head) own = true;
          if (own) continue;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          if (mats.every((m) => m && (m.transparent || m.visible === false))) continue;
          if (obj.geometry?.type === "CircleGeometry") continue;
          occluded = true;
          break;
        }
        if (occluded) return;
        const safe = x >= 80 + height * 0.4 && x <= 1000 - height * 0.4 &&
          y - height / 2 >= 400 && y + height / 2 <= 1350;
        faces.push({ x: Math.round(x), y: Math.round(y), height: Math.round(height), facing: Number(facing.toFixed(3)), safe });
      });
    }
    return faces;
  }, t);
}

function faceScore(faces) {
  const scores = faces.map((f) => {
    const size = Math.min(f.height / 240, 1);
    const tooClose = f.height > 650 ? 1 : 0;
    return (f.safe ? 2.4 : 0.7) * size * (0.5 + 0.5 * f.facing) - tooClose;
  }).sort((a, b) => b - a);
  return (scores[0] || 0) + Math.min(0.4, (scores[1] || 0) * 0.15);
}

function choose(candidates, tl) {
  const analysis = imageHelper({ action: "analyze", paths: candidates.map((c) => c.file) });
  const ranked = candidates.map((c, i) => {
    const a = analysis[i];
    const score = a.score + shotScore(tl, c.t) + faceScore(c.faces || []) - 0.04 * Math.max(0, c.t - 2);
    return { ...c, black: a.black, score: Number(score.toFixed(3)) };
  }).filter((c) => !c.black).sort((a, b) => b.score - a.score);
  if (!ranked.length) throw new Error("No usable non-black frame found for the cover.");
  return ranked[0];
}

function finish(selected, o, source) {
  const report = imageHelper({
    action: "finish", input: selected.file, out: o.out,
    brighten: o.brighten || "auto", text: o.text || "",
  });
  const checked = validateCover(o.out);
  if (!checked.ok) throw new Error("Cover validation failed: " + checked.errors.join("; "));
  return {
    ...checked, quality: report.quality, brightened: report.brightened,
    original_median: report.original_median, source, timestamp: selected.t,
    shot: shotAt(o.tl, selected.t)?.name || null,
    ...(selected.faces ? { visible_faces: selected.faces } : {}),
  };
}

// Capture from an already loaded page. The caller owns the browser and CPU lock.
export async function captureCoverFromPage(page, options) {
  const o = options.tl !== undefined && options.out ? options : resolveCoverOptions(options);
  checkOutput(o);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-cover-"));
  const viewport = page.viewport();
  try {
    if (viewport && (viewport.width !== 1080 || viewport.height !== 1920)) {
      throw new Error("Cover export requires a 1080x1920 renderer viewport.");
    }
    if (!o.tl) {
      o.tl = await page.evaluate(() => (window.__threejsShortsTimelines || [])[0] || null);
    }
    const duration = Number(o.tl?.duration || 8 + 1 / 30);
    let times;
    if (o.t !== undefined) {
      if (o.tl?.duration != null && o.t >= duration) throw new Error("--t is outside the video duration.");
      if (blackAt(o.tl, o.t)) throw new Error("The requested timestamp is a blackout frame.");
      times = [o.t];
    } else {
      times = autoTimes(duration, o.tl).filter((t) => !blackAt(o.tl, t));
    }
    const candidates = [];
    for (const [i, t] of times.entries()) {
      const faces = await renderClean(page, t);
      const file = path.join(tmp, "candidate-" + i + ".png");
      await page.screenshot({ path: file, type: "png" });
      candidates.push({ t, file, faces });
    }
    if (!candidates.length) throw new Error("No usable frame found for the cover.");
    return finish(choose(candidates, o.tl), o, "engine");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function fromEngine(o) {
  let server, browser;
  const mounts = new Mounts();
  const params = new URLSearchParams(o.query || "");
  if (o.scene) {
    const selected = path.resolve(String(o.scene));
    const scene = fs.statSync(selected).isDirectory() ? path.join(selected, "scene.js") : selected;
    params.set("scene", mounts.urlFor(scene));
  }
  if (o.timeline) params.set("timeline", mounts.urlFor(o.timeline));
  const executablePath = findChrome();
  await acquireSharedCpuLock();
  try {
    server = await startServer(mounts);
    browser = await puppeteer.launch({ executablePath, headless: true, args: browserArgs(o.gl || defaultGL()) });
    const page = await browser.newPage();
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    await installCoverHooks(page);
    await page.evaluateOnNewDocument(() => { window.__threejsShortsCover = true; });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const url = "http://127.0.0.1:" + server.address().port + "/index.html?" + params.toString() + "&w=1080&h=1920&cover=1";
    await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
    try {
      await page.waitForFunction("window.sceneReady === true", { timeout: 30000 });
    } catch (e) {
      throw new Error("Scene did not become ready. " + (errors.join(" | ") || e.message));
    }
    const result = await captureCoverFromPage(page, o);
    if (errors.length) {
      fs.unlinkSync(o.out);
      throw new Error("Scene errors: " + errors.join(" | "));
    }
    return result;
  } finally {
    try { if (browser) await browser.close(); }
    finally {
      await closeServer(server);
      releaseSharedCpuLock();
    }
  }
}

function rate(s) {
  const [a, b] = String(s || "0/1").split("/").map(Number);
  return b ? a / b : a;
}

async function fromMP4(o) {
  const probe = JSON.parse(run("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,avg_frame_rate,r_frame_rate,duration,nb_frames,color_space,color_range:format=duration",
    "-of", "json", o.mp4,
  ]));
  const stream = probe.streams?.[0];
  if (!stream) throw new Error("MP4 has no video stream.");
  const fps = rate(stream.avg_frame_rate) || rate(stream.r_frame_rate);
  if (!fps) throw new Error("Cannot determine MP4 frame rate.");
  const duration = Number(stream.duration || probe.format?.duration);
  if (!duration) throw new Error("Cannot determine MP4 duration.");
  const count = Number(stream.nb_frames) || Math.floor(duration * fps + 1e-5);
  const intervals = captionIntervals(o.tl, o.timeline);
  const clean = (n) => n >= 0 && n < count && !hasSubtitle(intervals, n / fps) && !blackAt(o.tl, n / fps);

  let frames;
  if (o.t !== undefined) {
    if (o.t >= duration) throw new Error("--t is outside the MP4 duration.");
    const n = Math.round(o.t * fps);
    if (!clean(n) || hasSubtitle(intervals, o.t)) {
      throw new Error("MP4 frame at " + o.t + "s contains subtitles or a blackout. Choose a clean timestamp or export from the engine.");
    }
    frames = [n];
  } else {
    if (duration <= 2) throw new Error("Video is too short for automatic selection at 2–8 seconds; specify --t.");
    const first = Math.ceil(2 * fps - 1e-6);
    const last = Math.min(count - 1, Math.floor(Math.min(8, duration) * fps + 1e-6));
    const available = [];
    for (let n = first; n <= last; n++) if (clean(n)) available.push(n);
    if (!available.length) {
      throw new Error("No subtitle-free MP4 frames between 2 and 8 seconds. Export directly from the engine or specify another clean timestamp.");
    }
    // Prefer frames away from subtitle boundaries, then sample across the clean intervals.
    const groups = [];
    for (const n of available) {
      const g = groups[groups.length - 1];
      if (g && n === g[g.length - 1] + 1) g.push(n);
      else groups.push([n]);
    }
    const chosen = new Set();
    for (const g of groups) {
      chosen.add(g[Math.floor(g.length / 2)]);
      if (g.length > fps) {
        for (let i = 0; i < g.length; i += Math.max(1, Math.round(fps / 2))) chosen.add(g[i]);
      }
    }
    frames = [...chosen].sort((a, b) => a - b);
    if (frames.length > 20) {
      frames = Array.from({ length: 20 }, (_, i) => frames[Math.round(i * (frames.length - 1) / 19)]);
    }
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-cover-"));
  try {
    const candidates = [];
    // Decode sequentially through the requested range so frame indices are exact.
    const select = frames.map((n) => "eq(n\\," + n + ")").join("+");
    const matrix = stream.color_space === "bt709" ? "bt709" :
      stream.color_space === "smpte170m" ? "smpte170m" : "bt601";
    const range = stream.color_range === "pc" || stream.color_range === "jpeg" ? "pc" : "tv";
    const vf = "select=" + select + ",scale=in_color_matrix=" + matrix + ":in_range=" + range + ",format=rgb24";
    run("ffmpeg", [
      "-v", "error", "-nostdin", "-threads", "1", "-i", o.mp4,
      "-map", "0:v:0", "-vf", vf, "-fps_mode", "vfr", "-frames:v", String(frames.length),
      path.join(tmp, "frame-%03d.png"),
    ]);
    for (const [i, n] of frames.entries()) {
      const file = path.join(tmp, "frame-" + String(i + 1).padStart(3, "0") + ".png");
      if (!fs.existsSync(file)) throw new Error("FFmpeg did not extract frame " + n + ".");
      candidates.push({ t: Number((n / fps).toFixed(4)), file });
    }
    return finish(choose(candidates, o.tl), o, "mp4");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export async function exportCover(input) {
  const o = resolveCoverOptions(input);
  return o.mp4 ? fromMP4(o) : fromEngine(o);
}

function isMain() {
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch { return false; }
}

if (isMain()) {
  try {
    const o = parseCoverArgs(process.argv.slice(2));
    if (o.help) console.log(USAGE);
    else {
      const result = o.validate ? validateCover(o.validate) : await exportCover(o);
      console.log(JSON.stringify(result, null, 2));
      if (!result.ok) process.exitCode = 1;
    }
  } catch (e) {
    console.error("FAIL: " + e.message);
    process.exitCode = 1;
  }
}
