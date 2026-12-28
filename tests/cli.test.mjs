import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import http from "http";
import { parseArgs } from "../bin/threejs-shorts.mjs";
import { loadProject, buildTimeline, validateScript } from "../src/project.mjs";
import { ROOT } from "../src/runtime.mjs";
import { Mounts, startServer, closeServer } from "../src/server.mjs";
import { findChrome, browserArgs, defaultGL } from "../src/browser.mjs";
import { mux } from "../src/mux.mjs";

test("CLI parses demo, render, and options and rejects invalid arguments", () => {
  assert.equal(parseArgs(["demo"]).command, "demo");
  const o = parseArgs(["render", "my-scene", "--out", "result", "--gl=swiftshader", "--still", "1.5"]);
  assert.equal(o.scene, "my-scene");
  assert.equal(o.out, "result");
  assert.equal(o.gl, "swiftshader");
  assert.equal(o.still, 1.5);
  assert.equal(parseArgs([]).command, "help");
  assert.throws(() => parseArgs(["render"]), /needs a scene/);
  assert.throws(() => parseArgs(["demo", "--unknown"]), /Unknown option/);
  assert.throws(() => parseArgs(["demo", "--gl", "bad"]), /--gl/);
  assert.throws(() => parseArgs(["render", "x", "--offline"]), /offline/);
});

test("example timeline follows generated speech timings", () => {
  const p = loadProject(path.join(ROOT, "examples", "first-short"));
  const meta = JSON.parse(fs.readFileSync(path.join(p.dir, "audio", "audio_meta.json"), "utf8"));
  const tl = buildTimeline(meta, p.timeline);
  assert.ok(tl.duration >= 5 && tl.duration <= 8);
  assert.equal(tl.shots[0].t0, 0);
  assert.equal(tl.shots[1].t0, meta.lines[1].start);
  assert.equal(tl.shots.at(-1).t1, tl.duration);
  assert.deepEqual(tl.captions.map((c) => c.text), meta.phrases.map((c) => c.text));
});

test("script validation rejects unsafe ids, duplicates, and unknown effects", () => {
  assert.throws(() => validateScript({ lines: [] }), /lines/);
  assert.throws(() => validateScript({ lines: [{ id: "../x", text: "Hello" }] }), /id/);
  assert.throws(() => validateScript({ lines: [{ id: "a", text: "Hi" }, { id: "a", text: "Bye" }] }), /Duplicate/);
  assert.throws(() => validateScript({ lines: [{ id: "a", text: "Hi" }], sfx: [{ name: "unknown", after: "a" }] }), /Unknown sound/);
});

test("a standalone JSON script uses the default scene", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-json-"));
  try {
    const file = path.join(tmp, "my-story.json");
    fs.writeFileSync(file, JSON.stringify({ lines: [{ id: "a", text: "Hello there." }] }));
    const p = loadProject(file);
    assert.equal(p.scenePath, path.join(ROOT, "src", "default-scene.js"));
    const tl = buildTimeline({ duration: 1, lines: [], captions: [], phrases: [] }, p.timeline);
    assert.equal(tl.shots.length, 1);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("local server exposes only engine files and the selected scene", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-server-"));
  const scene = path.join(tmp, "scene.js");
  fs.writeFileSync(scene, "export default 1;");
  const mounts = new Mounts();
  const url = mounts.urlFor(scene);
  const server = await startServer(mounts);
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    assert.equal((await fetch(base + url)).status, 200);
    assert.equal((await fetch(base + "/src/characters.js")).status, 200);
    assert.equal((await fetch(base + "/package.json")).status, 404);
    assert.equal((await fetch(base + "/.git/config")).status, 404);
    const status = await new Promise((resolve, reject) => {
      http.get(base + "/src/%2e%2e%2fpackage.json", (res) => { res.resume(); resolve(res.statusCode); }).on("error", reject);
    });
    assert.equal(status, 403);
  } finally {
    await closeServer(server);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("browser detection honors CHROME_PATH and platform defaults", () => {
  assert.equal(findChrome({ CHROME_PATH: process.execPath }), process.execPath);
  assert.throws(() => findChrome({ CHROME_PATH: path.join(os.tmpdir(), "missing-threejs-shorts-browser") }), /CHROME_PATH/);
  assert.equal(defaultGL("linux"), "llvmpipe");
  assert.equal(defaultGL("darwin"), "native");
  assert.ok(browserArgs("swiftshader").includes("--use-angle=swiftshader"));
  assert.throws(() => browserArgs("unknown"), /--gl/);
});

test("muxing refuses incomplete frame sequences", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-mux-"));
  try {
    assert.throws(() => mux({ frames: tmp, audio: path.join(tmp, "a.wav"), duration: 1, out: path.join(tmp, "v.mp4") }), /Missing frames/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
