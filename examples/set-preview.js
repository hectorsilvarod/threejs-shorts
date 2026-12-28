import * as THREE from "three";
import { buildSet } from "/src/sets.js";
const params = new URLSearchParams(location.search);
const W = 1080, H = 1920;
const canvas = document.getElementById("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(Number(params.get("fov") || 50), W / H, 0.05, 120);
const setName = params.get("set") || "drive_thru";
await document.fonts.load("900 64px Montserrat");
buildSet(scene, setName);
const n = (k, d) => Number(params.get(k) ?? d);
const defaults = {
  drive_thru: [4.2, 4.6, 8.6, -0.4, 1.4, 1.0],
  waiting_room: [0.2, 2.6, 6.2, 0, 1.6, -2.5],
  elevator: [0, 1.8, 3.0, 0, 1.6, -1.5],
  diner: [0.3, 2.6, 7.0, 0, 1.5, -2],
  grocery: [0, 2.4, 6.5, 0, 1.6, -3],
  convenience: [0, 2.4, 6.5, 0, 1.6, -3],
}[setName];
camera.position.set(n("px", defaults[0]), n("py", defaults[1]), n("pz", defaults[2]));
camera.lookAt(n("lx", defaults[3]), n("ly", defaults[4]), n("lz", defaults[5]));
window.renderAt = () => renderer.render(scene, camera);
await document.fonts.load("900 64px Montserrat");
window.renderAt();
window.sceneReady = true;
window.glInfo = (() => { const gl = renderer.getContext(); const d = gl.getExtension("WEBGL_debug_renderer_info"); return { renderer: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : "" }; })();
