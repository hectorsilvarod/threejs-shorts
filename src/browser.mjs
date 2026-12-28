import fs from "fs";
import os from "os";
import path from "path";

function executable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

export function findChrome(env = process.env, platform = process.platform) {
  if (env.CHROME_PATH) {
    const p = path.resolve(env.CHROME_PATH);
    if (!executable(p)) throw new Error("CHROME_PATH does not point to an executable browser: " + env.CHROME_PATH);
    return p;
  }
  const candidates = [];
  if (platform === "darwin") {
    for (const base of ["/Applications", path.join(os.homedir(), "Applications")]) {
      for (const [app, bin] of [
        ["Google Chrome", "Google Chrome"],
        ["Chromium", "Chromium"],
        ["Google Chrome for Testing", "Google Chrome for Testing"],
        ["Microsoft Edge", "Microsoft Edge"],
        ["Brave Browser", "Brave Browser"],
      ]) candidates.push(path.join(base, app + ".app", "Contents", "MacOS", bin));
    }
  } else if (platform === "win32") {
    for (const base of [env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].filter(Boolean)) {
      candidates.push(
        path.join(base, "Google", "Chrome", "Application", "chrome.exe"),
        path.join(base, "Chromium", "Application", "chrome.exe"),
        path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
      );
    }
  } else {
    candidates.push("/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium",
      "/usr/bin/chromium-browser", "/snap/bin/chromium", "/opt/google/chrome/chrome");
  }
  const names = platform === "win32"
    ? ["chrome.exe", "chromium.exe", "msedge.exe"]
    : ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"];
  for (const dir of (env.PATH || "").split(path.delimiter).filter(Boolean)) {
    for (const name of names) candidates.push(path.join(dir, name));
  }
  const found = candidates.find(executable);
  if (found) return found;
  throw new Error("Chrome or Chromium was not found. Install Google Chrome or Chromium, or set CHROME_PATH to its executable.");
}

export const GL_MODES = ["llvmpipe", "swiftshader", "native"];

export function defaultGL(platform = process.platform) {
  return platform === "linux" ? "llvmpipe" : "native";
}

export function browserArgs(gl = defaultGL(), width = 1080, height = 1920) {
  if (!GL_MODES.includes(gl)) throw new Error("--gl must be llvmpipe, swiftshader, or native.");
  const args = ["--enable-webgl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage",
    "--window-size=" + width + "," + height];
  if (process.env.THREEJS_SHORTS_NO_SANDBOX === "1" ||
      (process.platform === "linux" && typeof process.getuid === "function" && process.getuid() === 0)) {
    args.push("--no-sandbox");
  }
  if (gl === "llvmpipe") args.push("--use-gl=angle", "--use-angle=gl");
  if (gl === "swiftshader") args.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader");
  return args;
}
