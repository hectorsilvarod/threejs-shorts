// A short conversation in a pastel coffee shop.
import { createStage } from "/src/stage.js";
import { M, box, makeSignTexture, signBoard, wallClock } from "/src/sets.js";
import * as THREE from "three";

function cylinder(parent, top, bottom, height, color, x, y, z, segments = 12) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), M(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function plant(parent, x, z, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);
  parent.add(g);
  cylinder(g, 0.28, 0.20, 0.48, 0xe88d72, 0, 0.24, 0, 8);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.30, 0), M(i % 2 ? 0x3f9b78 : 0x68b98d));
    const a = i * 2.4;
    leaf.scale.set(0.55, 1.6, 0.55);
    leaf.position.set(Math.cos(a) * 0.22, 0.78 + (i % 3) * 0.18, Math.sin(a) * 0.22);
    leaf.rotation.z = Math.cos(a) * 0.65;
    leaf.castShadow = true;
    g.add(leaf);
  }
}

function cup(parent, x, y, z, color = 0xfff7e8) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  cylinder(g, 0.11, 0.08, 0.26, color, 0, 0.13, 0);
  cylinder(g, 0.103, 0.095, 0.09, 0x8b5e9e, 0, 0.13, 0);
  cylinder(g, 0.12, 0.12, 0.035, 0x4c3b58, 0, 0.275, 0);
  return g;
}

await createStage({
  characters: [
    { name: "customer", speaker: "customer", x: -0.55, z: 0.15,
      shirt: "#7561d8", pants: "#343b68", skin: "#edbd98", hair: "#3b2b38" },
    { name: "barista", speaker: "barista", x: 0.55, z: 0.05,
      shirt: "#f28c78", pants: "#285e63", skin: "#8f573d", hair: "#211c2c" },
  ],

  buildEnvironment(scene) {
    scene.background = new THREE.Color(0xbfe8dc);
    scene.userData.shortsSet = "coffee_shop";
    box(12, 0.1, 12, M(0xf2dfc4), 0, -0.05, 0, scene);
    for (let x = -6; x < 6; x++) {
      for (let z = -4; z < 6; z++) {
        if ((x + z) % 2 === 0) box(0.5, 0.006, 0.5, M(0xe5c9ac), x * 0.5, 0.003, z * 0.5, scene);
      }
    }
    box(12, 6, 0.15, M(0xb9e3d5), 0, 3, -2.6, scene);
    box(12, 1.0, 0.18, M(0x78bcae), 0, 0.5, -2.5, scene);

    // Back counter, shelves, and menu.
    box(4.8, 0.95, 0.75, M(0x7964b8), 0, 0.475, -1.65, scene);
    box(5.0, 0.10, 0.90, M(0xfff3df), 0, 1.0, -1.65, scene);
    for (let x = -2; x <= 2; x += 0.5) box(0.035, 0.8, 0.025, M(0x9a86d1), x, 0.47, -1.26, scene);

    const menu = makeSignTexture("MORNING BREW", ["Espresso       3", "Latte          4", "Confidence     ?"],
      "#34304f", "#fff8eb", "#ffd27d", { w: 1024, h: 620 });
    signBoard(menu, 2.15, 1.30, scene, 0, 2.85, -2.48, { frame: 0x6c4b45 });

    for (const side of [-1, 1]) {
      box(1.15, 0.07, 0.35, M(0x9b6b50), side * 1.85, 2.05, -2.3, scene);
      for (let i = 0; i < 4; i++) {
        cylinder(scene, 0.10, 0.10, 0.25 + (i % 2) * 0.08,
          [0xf28c78, 0xffd27d, 0xfff3df, 0x7964b8][i], side * 1.85 - 0.39 + i * 0.26, 2.22, -2.3);
      }
    }
    wallClock(scene, -1.75, 3.05, -2.48, { r: 0.30, hour: 8, minute: 45 });

    // Espresso machine and pastries.
    box(0.65, 0.55, 0.40, M(0xf28c78), -1.35, 1.325, -1.7, scene);
    box(0.45, 0.22, 0.04, M(0x34304f), -1.35, 1.28, -1.48, scene);
    cup(scene, -1.35, 1.05, -1.4);
    cup(scene, 1.25, 1.05, -1.45);
    cup(scene, 1.55, 1.05, -1.55, 0xffd27d);
    cylinder(scene, 0.32, 0.32, 0.04, 0xfff8eb, 0.65, 1.07, -1.55);
    for (let i = 0; i < 3; i++) {
      const pastry = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.055, 6, 10), M(0xd99a55));
      pastry.rotation.x = Math.PI / 2;
      pastry.position.set(0.50 + i * 0.15, 1.14, -1.55);
      scene.add(pastry);
    }

    plant(scene, -1.85, -0.45, 1.25);
    plant(scene, 1.85, -0.55, 1.15);

    // Small foreground table.
    cylinder(scene, 0.42, 0.42, 0.07, 0xfff3df, 0, 0.76, 1.05, 16);
    cylinder(scene, 0.06, 0.06, 0.72, 0x534665, 0, 0.36, 1.05);
    cylinder(scene, 0.25, 0.25, 0.04, 0x534665, 0, 0.02, 1.05);
    cup(scene, -0.10, 0.795, 1.05);
    cup(scene, 0.16, 0.795, 1.12, 0xffd27d);

    for (const x of [-1.15, 1.15]) {
      cylinder(scene, 0.015, 0.015, 0.8, 0x34304f, x, 4.25, -1.0);
      cylinder(scene, 0.10, 0.32, 0.28, 0xf28c78, x, 3.75, -1.0);
    }
  },

  animate(t, { actors, timeline }) {
    const last = timeline.lines[timeline.lines.length - 1];
    const [customer, barista] = actors;
    if (last && t >= last.start) {
      const k = Math.min(1, (t - last.start) / 0.35);
      customer.armL.rotation.z = -0.08 - 0.65 * k;
      customer.armR.rotation.z = 0.08 + 0.65 * k;
      customer.armR.rotation.x = -0.25;
      barista.head.rotation.z = -0.10 * k;
    }
  },
});
