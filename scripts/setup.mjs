#!/usr/bin/env node
// Install JavaScript and Python dependencies into this project.
import fs from "fs";
import { spawnSync } from "child_process";
import { ROOT, venvPython } from "../src/runtime.mjs";
import { findChrome } from "../src/browser.mjs";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.error("Node.js 22.12 or newer is required.");
  process.exit(1);
}

function run(cmd, args) {
  console.log("> " + [cmd, ...args].join(" "));
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", shell: process.platform === "win32" && cmd === "npm" });
  if (r.error || r.status !== 0) {
    console.error("Setup failed: " + (r.error?.message || cmd + " exited with " + r.status));
    process.exit(r.status || 1);
  }
}

run("npm", [fs.existsSync(ROOT + "/package-lock.json") ? "ci" : "install"]);

const base = process.env.THREEJS_SHORTS_PYTHON || (process.platform === "win32" ? "python" : "python3");
if (process.env.THREEJS_SHORTS_PYTHON) {
  run(base, ["-m", "pip", "install", "-r", "requirements.txt"]);
} else {
  if (!fs.existsSync(venvPython())) run(base, ["-m", "venv", ".venv"]);
  run(venvPython(), ["-m", "pip", "install", "-r", "requirements.txt"]);
}

let missing = false;
for (const cmd of ["ffmpeg", "ffprobe"]) {
  const r = spawnSync(cmd, ["-version"], { stdio: "ignore" });
  if (r.error || r.status !== 0) {
    console.error(cmd + " was not found. Install FFmpeg; see docs/troubleshooting.md.");
    missing = true;
  }
}
try { console.log("Browser: " + findChrome()); }
catch (e) { console.error(e.message); missing = true; }

if (missing) process.exit(1);
console.log("Setup complete. Run: npm run demo");
