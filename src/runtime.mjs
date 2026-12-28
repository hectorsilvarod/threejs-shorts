import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function venvPython() {
  return process.platform === "win32"
    ? path.join(ROOT, ".venv", "Scripts", "python.exe")
    : path.join(ROOT, ".venv", "bin", "python");
}

export function findPython() {
  if (process.env.THREEJS_SHORTS_PYTHON) return process.env.THREEJS_SHORTS_PYTHON;
  const local = venvPython();
  if (fs.existsSync(local)) return local;
  return process.platform === "win32" ? "python" : "python3";
}

export function inside(base, file) {
  const rel = path.relative(base, file);
  return rel === "" || (!rel.startsWith(".." + path.sep) && rel !== ".." && !path.isAbsolute(rel));
}
