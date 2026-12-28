import fs from "fs";
import os from "os";
import path from "path";

const LOCK = path.join(os.tmpdir(), "threejs-shorts-render-" +
  (typeof process.getuid === "function" ? process.getuid() : "user") + ".lock");
let held = false;

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (e) { return e.code === "EPERM"; }
}

export function releaseSharedCpuLock() {
  if (!held) return;
  held = false;
  try {
    if (Number(fs.readFileSync(LOCK, "utf8")) === process.pid) fs.unlinkSync(LOCK);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}

export async function acquireSharedCpuLock(maxMs = 15 * 60 * 1000) {
  const start = Date.now();
  let notified = false;
  while (true) {
    try {
      const fd = fs.openSync(LOCK, "wx", 0o600);
      fs.writeFileSync(fd, String(process.pid));
      fs.closeSync(fd);
      held = true;
      return;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    try {
      const pid = Number(fs.readFileSync(LOCK, "utf8"));
      const age = Date.now() - fs.statSync(LOCK).mtimeMs;
      if (!alive(pid) && (pid > 0 || age > 5000)) {
        fs.unlinkSync(LOCK);
        continue;
      }
    } catch (e) {
      if (e.code === "ENOENT") continue;
      throw e;
    }
    if (Date.now() - start > maxMs) throw new Error("Another threejs-shorts render is still running: " + LOCK);
    if (!notified) { console.error("Waiting for another threejs-shorts render to finish..."); notified = true; }
    await new Promise((r) => setTimeout(r, 500));
  }
}

process.on("exit", releaseSharedCpuLock);
