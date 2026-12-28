import fs from "fs";
import http from "http";
import path from "path";
import { ROOT, inside } from "./runtime.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
  ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream", ".wav": "audio/wav", ".mp3": "audio/mpeg",
};

function encodePath(prefix, rel) {
  return prefix + rel.split(path.sep).map(encodeURIComponent).join("/");
}

/** Map a local file to a URL and register its directory when needed. */
export class Mounts {
  constructor() { this.entries = new Map(); }

  urlFor(file) {
    const abs = path.resolve(file);
    for (const [prefix, dir] of this.entries) {
      if (inside(dir, abs)) return encodePath(prefix, path.relative(dir, abs));
    }
    for (const name of ["src", "examples", "assets"]) {
      const dir = path.join(ROOT, name);
      if (inside(dir, abs)) return encodePath("/" + name + "/", path.relative(dir, abs));
    }
    const prefix = this.entries.size === 0 ? "/custom-scene/" : "/custom-data-" + this.entries.size + "/";
    const dir = path.dirname(abs);
    this.entries.set(prefix, dir);
    return encodePath(prefix, path.basename(abs));
  }

  fileFor(url) {
    let clean;
    try { clean = decodeURIComponent(url.split("?")[0]); }
    catch { throw Object.assign(new Error("Bad URL"), { status: 400 }); }
    if (clean.includes("\0")) throw Object.assign(new Error("Bad URL"), { status: 400 });
    if (clean === "/" || clean === "/index.html") return path.join(ROOT, "index.html");
    const mounts = [
      ...this.entries,
      ["/src/", path.join(ROOT, "src")],
      ["/examples/", path.join(ROOT, "examples")],
      ["/assets/", path.join(ROOT, "assets")],
      ["/node_modules/three/", path.join(ROOT, "node_modules", "three")],
    ];
    for (const [prefix, dir] of mounts) {
      if (!clean.startsWith(prefix)) continue;
      const rel = clean.slice(prefix.length);
      const file = path.resolve(dir, rel);
      if (!inside(dir, file) || rel.split("/").some((p) => p.startsWith("."))) {
        throw Object.assign(new Error("Forbidden"), { status: 403 });
      }
      return file;
    }
    throw Object.assign(new Error("Not found"), { status: 404 });
  }
}

export function startServer(mounts = new Mounts()) {
  const server = http.createServer((req, res) => {
    try {
      if (req.url === "/favicon.ico") { res.writeHead(204); res.end(); return; }
      if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); res.end(); return; }
      const file = mounts.fileFor(req.url || "/");
      fs.realpath(file, (err, real) => {
        if (err) { res.writeHead(404); res.end("missing"); return; }
        fs.readFile(real, (readErr, data) => {
          if (readErr) { res.writeHead(404); res.end("missing"); return; }
          res.writeHead(200, {
            "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
            "cache-control": "no-store",
          });
          res.end(data);
        });
      });
    } catch (e) {
      res.writeHead(e.status || 400);
      res.end("unavailable");
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

export function closeServer(server) {
  if (!server) return Promise.resolve();
  server.closeAllConnections?.();
  return new Promise((resolve) => server.close(() => resolve()));
}
