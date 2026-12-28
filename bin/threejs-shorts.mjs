#!/usr/bin/env node
import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import { ROOT, findPython, inside } from "../src/runtime.mjs";
import { loadProject, buildTimeline, readJSON } from "../src/project.mjs";
import { findChrome, defaultGL, GL_MODES } from "../src/browser.mjs";
import { mux, run } from "../src/mux.mjs";

const HELP = `threejs-shorts — render voiced, subtitled 1080x1920 3D videos locally

Usage:
  threejs-shorts demo [options]
  threejs-shorts render <scene-directory|scene.js|script.json> [options]

Options:
  --out <directory>       Output directory (default: output/<scene-name>)
  --force                 Replace an existing output after a successful render
  --gl <mode>             llvmpipe, swiftshader, or native (auto-selected by OS)
  --still <seconds>       Render one subtitled PNG and a cover instead of a video
  --offline               Use the bundled demo audio (demo only)
  --keep-frames           Keep individual JPEG frames in the output directory
  --no-qa                 Skip the pre-render geometry and subtitle checks
  -h, --help              Show this help
  -v, --version           Show the version

Environment:
  CHROME_PATH             Path to Chrome or Chromium
  THREEJS_SHORTS_PYTHON   Path to a Python interpreter with the required packages
`;

export function parseArgs(argv) {
  const args = [...argv];
  const command = args.shift();
  if (!command || command === "--help" || command === "-h" || command === "help") return { command: "help" };
  if (command === "--version" || command === "-v") return { command: "version" };
  if (!["demo", "render"].includes(command)) throw new Error("Unknown command: " + command);
  const o = { command };
  while (args.length) {
    const a = args.shift();
    if (a === "--help" || a === "-h") return { command: "help" };
    if (["--force", "--offline", "--keep-frames", "--no-qa"].includes(a)) {
      o[a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = true;
    } else if (["--out", "--gl", "--still"].includes(a) || /^--(out|gl|still)=/.test(a)) {
      const eq = a.indexOf("=");
      const key = eq >= 0 ? a.slice(2, eq) : a.slice(2);
      const value = eq >= 0 ? a.slice(eq + 1) : args.shift();
      if (value === undefined || value === "" || value.startsWith("--")) throw new Error("Missing value for --" + key);
      o[key] = value;
    } else if (a.startsWith("-")) {
      throw new Error("Unknown option: " + a);
    } else if (command === "render" && !o.scene) {
      o.scene = a;
    } else {
      throw new Error("Unexpected argument: " + a);
    }
  }
  if (command === "render" && !o.scene) throw new Error("render needs a scene directory, scene.js file, or script.json file.");
  if (o.offline && command !== "demo") throw new Error("--offline is only available for the bundled demo.");
  o.gl ??= defaultGL();
  if (!GL_MODES.includes(o.gl)) throw new Error("--gl must be llvmpipe, swiftshader, or native.");
  if (o.still !== undefined) {
    if (!Number.isFinite(Number(o.still)) || Number(o.still) < 0) throw new Error("--still must be a non-negative number of seconds.");
    o.still = Number(o.still);
  }
  return o;
}

function chooseOutput(o, project) {
  if (o.out) {
    const out = path.resolve(o.out);
    if (fs.existsSync(out) && !o.force) throw new Error("Output already exists: " + out + ". Use --force to replace it or choose another --out.");
    return out;
  }
  const base = path.resolve(process.cwd(), "output", project.name + (o.still !== undefined ? "-still" : ""));
  if (o.force || !fs.existsSync(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = base + "-" + i;
    if (!fs.existsSync(candidate)) return candidate;
  }
}

function preflight(o) {
  const python = findPython();
  for (const cmd of ["ffmpeg", "ffprobe"]) {
    const r = spawnSync(cmd, ["-version"], { stdio: "ignore" });
    if (r.error || r.status !== 0) throw new Error(cmd + " was not found. Install FFmpeg (which includes ffprobe) and try again.");
  }
  const modules = o.offline ? "numpy, PIL" : "numpy, PIL, edge_tts";
  const py = spawnSync(python, ["-c", "import " + modules], { encoding: "utf8" });
  if (py.error || py.status !== 0) {
    throw new Error("Python dependencies are missing for " + python + ". Run: npm run setup");
  }
  findChrome();
  return python;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.command === "help") { console.log(HELP); return; }
  if (o.command === "version") { console.log(readJSON(path.join(ROOT, "package.json")).version); return; }

  const project = loadProject(o.command === "demo" ? path.join(ROOT, "examples", "first-short") : o.scene);
  const out = chooseOutput(o, project);
  if (inside(out, project.dir) || inside(out, ROOT) || out === path.parse(out).root) {
    throw new Error("Choose an output directory that does not contain the project or the scene.");
  }
  if (out === project.dir || inside(project.dir, out)) {
    throw new Error("Write output outside the scene directory.");
  }
  if (fs.existsSync(out)) {
    if (!fs.lstatSync(out).isDirectory() || !fs.existsSync(path.join(out, ".threejs-shorts"))) {
      throw new Error("Refusing to replace a directory that was not created by threejs-shorts: " + out);
    }
  }
  const python = preflight(o);
  const env = { ...process.env, THREEJS_SHORTS_PYTHON: python, THREEJS_SHORTS_NODE: process.execPath, PYTHONDONTWRITEBYTECODE: "1" };

  fs.mkdirSync(path.dirname(out), { recursive: true });
  const work = fs.mkdtempSync(path.join(path.dirname(out), ".threejs-shorts-"));
  const cleanup = () => fs.rmSync(work, { recursive: true, force: true });
  const onSignal = (signal) => { cleanup(); process.exit(signal === "SIGINT" ? 130 : 143); };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  try {
    const audioDir = path.join(work, "audio");
    fs.mkdirSync(audioDir);
    if (o.offline) {
      console.log("[1/3] Using bundled demo audio");
      for (const f of ["master.wav", "audio_meta.json"]) {
        fs.copyFileSync(path.join(project.dir, "audio", f), path.join(audioDir, f));
      }
    } else {
      console.log("[1/3] Generating voices with Edge TTS");
      run(python, [path.join(ROOT, "tools", "vo_sfx.py"), "--script", project.scriptPath, "--out", audioDir], { inherit: true, env });
    }
    const meta = readJSON(path.join(audioDir, "audio_meta.json"));
    const timeline = buildTimeline(meta, project.timeline);
    const sourceLines = new Map(project.script.lines.map((l) => [l.id, l]));
    timeline.lines = timeline.lines.map((l) => {
      const source = sourceLines.get(l.id) || {};
      return { ...l, ...(source.mood ? { mood: source.mood } : {}), ...(source.reaction ? { reaction: source.reaction } : {}) };
    });
    timeline.set = project.script.set || project.timeline.set || "diner";
    if (project.script.characters) timeline.characters = project.script.characters;
    if (project.script.lighting) timeline.lighting = project.script.lighting;
    const timelinePath = path.join(work, "timeline.json");
    fs.writeFileSync(timelinePath, JSON.stringify(timeline, null, 2) + "\n");

    const coverTime = Number.isFinite(project.timeline.coverTime)
      ? Math.min(project.timeline.coverTime, timeline.duration - 1 / 30)
      : Math.min(1, timeline.duration / 2);
    const frames = path.join(work, "frames");
    const renderArgs = [path.join(ROOT, "src", "render.mjs"),
      "--scene", project.scenePath, "--timeline", timelinePath,
      "--gl", o.gl, "--cover", "--cover-out", path.join(work, "cover.png"),
      "--cover-t", String(coverTime)];
    if (!o.noQa) renderArgs.push("--qa");
    if (project.timeline.coverText) renderArgs.push("--cover-text", project.timeline.coverText);

    if (o.still !== undefined) {
      if (o.still >= timeline.duration) throw new Error("--still is outside the video duration (" + timeline.duration.toFixed(2) + "s).");
      console.log("[2/3] Rendering a still frame");
      renderArgs.push("--mode", "still", "--t", String(o.still), "--out", path.join(work, "still.png"));
    } else {
      console.log("[2/3] Rendering " + timeline.duration.toFixed(2) + " seconds at 1080x1920");
      renderArgs.push("--mode", "frames", "--type", "jpeg", "--frames-dir", frames);
    }
    run(process.execPath, renderArgs, { inherit: true, env });

    if (o.still === undefined) {
      console.log("[3/3] Encoding MP4");
      const result = mux({
        frames, audio: path.join(audioDir, "master.wav"),
        duration: timeline.duration, out: path.join(work, "video.mp4"),
      });
      console.log("Audio: " + result.loudness.toFixed(1) + " LUFS, peak " + result.peak.toFixed(1) + " dB");
    } else {
      console.log("[3/3] Saving still and cover");
    }

    if (!o.keepFrames) fs.rmSync(frames, { recursive: true, force: true });
    for (const f of fs.readdirSync(audioDir)) {
      if (f !== "master.wav") fs.rmSync(path.join(audioDir, f), { force: true, recursive: true });
    }
    fs.chmodSync(work, 0o755);
    fs.writeFileSync(path.join(work, ".threejs-shorts"), "Generated by threejs-shorts\n");

    let backup = null;
    if (fs.existsSync(out)) {
      backup = fs.mkdtempSync(path.join(path.dirname(out), ".threejs-shorts-old-"));
      fs.rmdirSync(backup);
      fs.renameSync(out, backup);
    }
    try {
      fs.renameSync(work, out);
    } catch (e) {
      if (backup) fs.renameSync(backup, out);
      throw e;
    }
    if (backup) fs.rmSync(backup, { recursive: true, force: true });

    console.log("Done:");
    console.log("  " + (o.still === undefined ? "Video: " + path.join(out, "video.mp4") : "Still: " + path.join(out, "still.png")));
    console.log("  Cover: " + path.join(out, "cover.png"));
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    cleanup();
  }
}

function isMain() {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url)); }
  catch { return false; }
}
if (isMain()) {
  try { main(); }
  catch (e) {
    console.error("Error: " + e.message);
    process.exitCode = e.exitCode || 1;
  }
}
