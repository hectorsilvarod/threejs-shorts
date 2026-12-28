#!/usr/bin/env node
// Headless renderer. Renders one scene at a time.
import puppeteer from "puppeteer-core";
import fs from "fs";
import path from "path";
import { acquireSharedCpuLock, releaseSharedCpuLock } from "./render-lock.mjs";
import { validateCaptionsQA } from "./qa.js";
import { findChrome, browserArgs, defaultGL } from "./browser.mjs";
import { Mounts, startServer, closeServer } from "./server.mjs";

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  if (i + 1 >= args.length) throw new Error("Missing value for " + name);
  return args[i + 1];
}

async function main() {
  const mode = arg("--mode", "still"); // still | frames | cover | qa
  if (!["still", "frames", "cover", "qa"].includes(mode)) throw new Error("Unknown render mode: " + mode);
  const coverRequested = args.includes("--cover") || mode === "cover";
  const coverOnly = coverRequested && mode !== "frames" && !(mode === "still" && args.includes("--t"));
  const out = path.resolve(arg("--out", path.join("output", "still.png")));
  const width = Number(arg("--width", "1080"));
  const height = Number(arg("--height", "1920"));
  const gl = arg("--gl", defaultGL());
  const imageType = arg("--type", "png");
  const fps = 30;

  const mounts = new Mounts();
  const params = new URLSearchParams(arg("--query", ""));
  const sceneFile = arg("--scene");
  if (sceneFile) params.set("scene", mounts.urlFor(path.resolve(sceneFile)));
  if (!params.has("scene")) params.set("scene", "/examples/first-short/scene.js");
  let timelinePath = arg("--timeline");
  if (timelinePath) {
    timelinePath = path.resolve(timelinePath);
    params.set("timeline", mounts.urlFor(timelinePath));
  }
  const query = params.toString();

  let coverOptions = null;
  if (coverRequested) {
    const { resolveCoverOptions } = await import("../tools/export_cover.mjs");
    const input = { brighten: args.includes("--no-brighten") ? "off" : "auto", gl, query };
    if (timelinePath) input.timeline = timelinePath;
    if (sceneFile) input.sceneFile = path.resolve(sceneFile);
    input.out = path.resolve(arg("--cover-out", coverOnly && args.includes("--out") ? out : path.join("output", "cover.png")));
    const coverT = arg("--cover-t", coverOnly ? arg("--t") : undefined);
    if (coverT !== undefined) input.t = coverT;
    if (args.includes("--cover-text")) input.text = arg("--cover-text");
    coverOptions = resolveCoverOptions(input, mounts);
    if (width !== 1080 || height !== 1920) throw new Error("--cover requires --width 1080 --height 1920.");
  }

  const executablePath = findChrome();
  const launchArgs = browserArgs(gl, width, height);
  let server, browser;
  await acquireSharedCpuLock();
  try {
    server = await startServer(mounts);
    browser = await puppeteer.launch({ executablePath, headless: true, args: launchArgs });
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    if (coverRequested) {
      const { installCoverHooks } = await import("../tools/export_cover.mjs");
      await installCoverHooks(page);
      if (coverOnly) await page.evaluateOnNewDocument(() => { window.__threejsShortsCover = true; });
    }
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const url = "http://127.0.0.1:" + server.address().port + "/index.html?" + query + "&w=" + width + "&h=" + height;
    await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
    try {
      await page.waitForFunction("window.sceneReady === true", { timeout: 30000 });
    } catch (e) {
      throw new Error("Scene did not become ready. " + (errors.join(" | ") || e.message));
    }
    console.log("GL", JSON.stringify(await page.evaluate(() => window.glInfo)));

    // Geometry, framing, and subtitle checks run before any frame is captured.
    if (mode === "qa" || args.includes("--qa")) {
      const hasHook = await page.evaluate(() => typeof window.runShotQA === "function");
      let report = hasHook
        ? await page.evaluate(async () => await window.runShotQA())
        : { ok: false, failures: [{ type: "no_qa_hook", detail: "scene does not expose window.runShotQA()" }] };
      const subtitleReports = await page.evaluate(async () => {
        const { validateCaptionsQA } = await import("/src/qa.js");
        const canvas = document.getElementById("cap");
        const ctx = canvas ? canvas.getContext("2d") : null;
        return (window.__threejsShortsTimelines || []).map((tl) => {
          const r = validateCaptionsQA(tl.captions, { shots: tl.shots || [], ctx });
          return { ok: r.ok, checked: r.checks.length, failures: r.failures, warnings: r.warnings };
        });
      });
      if (timelinePath) {
        const tl = JSON.parse(fs.readFileSync(timelinePath, "utf8"));
        if (Array.isArray(tl.captions)) {
          const r = validateCaptionsQA(tl.captions, { shots: tl.shots || [] });
          subtitleReports.push({ ok: r.ok, checked: r.checks.length, failures: r.failures, warnings: r.warnings });
        }
      }
      report = report || { ok: false };
      const failures = [
        ...(report.failures || []),
        ...(report.results || []).flatMap((r) => (r.failures || []).map((f) => ({ shot: r.name, t: r.t, ...f }))),
        ...subtitleReports.flatMap((r) => r.failures || []),
      ];
      if (subtitleReports.some((r) => !r.ok)) report.ok = false;
      if (!report.ok) {
        console.error("QA_GATE_FAILED", JSON.stringify(failures, null, 2));
        process.exitCode = 3;
        return;
      }
      console.log("QA_GATE_PASSED", JSON.stringify({
        shots: report.shots ?? null,
        subtitles: subtitleReports[0]?.checked ?? 0,
      }));
      if (mode === "qa") return;
    }

    if (coverOnly) {
      // The cover is captured below.
    } else if (mode === "still") {
      const t = Number(arg("--t", "0.4"));
      await page.evaluate((tt) => window.renderAt(tt), t);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await page.screenshot({ path: out, type: imageType === "jpeg" ? "jpeg" : "png", quality: imageType === "jpeg" ? 92 : undefined });
      console.log("still", out);
    } else if (mode === "frames") {
      if (!timelinePath) throw new Error("--mode frames requires --timeline.");
      const tl = JSON.parse(fs.readFileSync(timelinePath, "utf8"));
      const n = Math.ceil(tl.duration * fps - 1e-6);
      const dir = path.resolve(arg("--frames-dir", path.join("output", "frames")));
      fs.mkdirSync(dir, { recursive: true });
      const t0 = Date.now();
      for (let i = 0; i < n; i++) {
        await page.evaluate((tt) => window.renderAt(tt), i / fps);
        if (errors.length) throw new Error("Scene errors: " + errors.join(" | "));
        const ext = imageType === "jpeg" ? "jpg" : "png";
        const framePath = path.join(dir, "f" + String(i).padStart(5, "0") + "." + ext);
        const frameBuffer = await page.screenshot({
          type: imageType === "jpeg" ? "jpeg" : "png",
          quality: imageType === "jpeg" ? 92 : undefined,
          encoding: "binary",
        });
        fs.writeFileSync(framePath + ".tmp", frameBuffer);
        fs.renameSync(framePath + ".tmp", framePath);
        if (i % 30 === 0 || i === n - 1) console.log("frame", i + 1, "/", n);
      }
      console.log("Rendered", n, "frames in", ((Date.now() - t0) / 1000).toFixed(1) + "s");
    }
    if (coverRequested && !errors.length) {
      const { captureCoverFromPage } = await import("../tools/export_cover.mjs");
      const cover = await captureCoverFromPage(page, coverOptions);
      console.log("Cover", cover.path, cover.width + "x" + cover.height);
    }
    if (errors.length) {
      console.error("WEBGL_OR_PAGE_ERRORS", errors.join(" | "));
      process.exitCode = 2;
    }
  } finally {
    try { if (browser) await browser.close(); }
    finally {
      await closeServer(server);
      releaseSharedCpuLock();
    }
  }
}

main().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
