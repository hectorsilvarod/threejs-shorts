#!/usr/bin/env node
// Render a real browser frame and a subtitle-free cover using bundled audio.
import fs from "fs";
import os from "os";
import path from "path";
import assert from "assert/strict";
import { execFileSync } from "child_process";
import { ROOT } from "../src/runtime.mjs";
import { validateCover } from "../tools/export_cover.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-smoke-"));
try {
  const out = path.join(tmp, "render");
  execFileSync(process.execPath, [path.join(ROOT, "bin", "threejs-shorts.mjs"),
    "demo", "--offline", "--still", "1", "--out", out, ...process.argv.slice(2)], { stdio: "inherit" });
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height,codec_name",
    "-of", "json", path.join(out, "still.png")], { encoding: "utf8" }));
  assert.equal(probe.streams[0].width, 1080);
  assert.equal(probe.streams[0].height, 1920);
  assert.equal(probe.streams[0].codec_name, "png");
  const cover = validateCover(path.join(out, "cover.png"));
  assert.equal(cover.ok, true, cover.errors.join("; "));
  assert.equal(cover.format, "PNG");
  assert.notDeepEqual(fs.readFileSync(path.join(out, "still.png")), fs.readFileSync(path.join(out, "cover.png")));
  console.log("Browser smoke test passed.");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
