import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";

export const FPS = 30;

export function run(cmd, args, { inherit = false, env = process.env } = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env,
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  if (r.error) throw new Error("Could not run " + cmd + ": " + r.error.message);
  if (r.status !== 0) {
    const detail = inherit ? "" : "\n" + (r.stderr || r.stdout || "").trim();
    const e = new Error(path.basename(cmd) + " failed" + (r.signal ? " (" + r.signal + ")" : " with exit code " + r.status) + detail);
    e.exitCode = r.status || 1;
    throw e;
  }
  return r;
}

export function measureLoudness(file) {
  const r = run("ffmpeg", ["-hide_banner", "-nostdin", "-nostats", "-i", file, "-vn",
    "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const summary = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const i = summary.match(/I:\s+(-?[\d.]+|-inf)\s+LUFS/);
  const p = summary.match(/Peak:\s+(-?[\d.]+|-inf)\s+dBFS/);
  if (!i || !p) throw new Error("Could not measure audio loudness.");
  return { loudness: Number(i[1]), peak: Number(p[1]) };
}

/** Encode numbered JPEG frames and combine them with normalized AAC audio. */
export function mux({ frames, audio, duration, out }) {
  const n = Math.ceil(duration * FPS - 1e-6);
  const missing = [];
  for (let i = 0; i < n; i++) {
    if (!fs.existsSync(path.join(frames, "f" + String(i).padStart(5, "0") + ".jpg"))) missing.push(i);
  }
  if (missing.length) throw new Error("Missing frames: " + missing.slice(0, 10).join(", "));
  if (fs.existsSync(out)) throw new Error("Output already exists: " + out);

  const dir = path.dirname(out);
  fs.mkdirSync(dir, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(dir, ".mux-"));
  const video = path.join(tmpDir, "video.mp4");
  const tmp = path.join(tmpDir, "final.mp4");
  try {
    const initial = measureLoudness(audio).loudness;
    if (!Number.isFinite(initial) || initial < -70) throw new Error("The generated audio is silent.");
    let gain = -14 - initial;
    run("ffmpeg", ["-y", "-v", "error", "-nostdin", "-framerate", String(FPS), "-start_number", "0",
      "-i", path.join(frames, "f%05d.jpg"), "-frames:v", String(n),
      "-vf", "scale=in_range=pc:out_range=tv,format=yuv420p", "-color_range", "tv",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
      "-r", String(FPS), "-an", video]);
    const seconds = (n / FPS).toFixed(6);
    for (let attempt = 0; attempt < 5; attempt++) {
      const af = "volume=" + gain.toFixed(3) + "dB,aresample=192000," +
        "alimiter=limit=0.79:level=false:attack=5:release=50:latency=true,aresample=48000,apad";
      run("ffmpeg", ["-y", "-v", "error", "-nostdin", "-i", video, "-i", audio,
        "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", af,
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "1",
        "-t", seconds, "-map_metadata", "-1", "-movflags", "+faststart", tmp]);
      const { loudness, peak } = measureLoudness(tmp);
      if (Math.abs(loudness + 14) <= 0.1 && peak <= -1.5) {
        fs.renameSync(tmp, out);
        return { loudness, peak, frames: n };
      }
      gain += -14 - loudness;
    }
    throw new Error("Could not meet the audio loudness target (-14 LUFS, peak <= -1.5 dB).");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
