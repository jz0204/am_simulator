import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { painted, signage } from "./materials.js";

const material = new T.MeshLambertMaterial({ vertexColors: true });
const temp = new T.Object3D(),
  tone = new T.Color(),
  identity = new T.Color(0xffffff);
const pavement = "#383b39",
  silver = "#a8b0ad",
  glass = "#526a71";

function model(draw) {
  const pieces = [];
  function part(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    temp.position.set(x, y, z);
    temp.rotation.set(rx, ry, rz);
    temp.scale.setScalar(1);
    temp.updateMatrix();
    g.applyMatrix4(temp.matrix);
    tone.set(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) tone.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(g);
  }
  const box = (x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) =>
    part(new T.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);
  const cylinder = (x, y, z, rt, rb, h, c, rz = 0, rx = 0, n = 8) =>
    part(new T.CylinderGeometry(rt, rb, h, n), c, x, y, z, rx, 0, rz);
  draw(box, cylinder, part);
  const g = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return g;
}
function layer(scene, geometry, cap, mat = material) {
  const m = new T.InstancedMesh(geometry, mat, cap);
  m.count = 0;
  m.frustumCulled = false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.castShadow = false;
  m.receiveShadow = false;
  scene.add(m);
  return m;
}
function place(m, x, y, z, yaw, color = identity, pitch = 0, scale = 1) {
  if (m.count >= m.instanceMatrix.count) return;
  temp.rotation.order = "YXZ";
  temp.position.set(x, y, z);
  temp.rotation.set(pitch, yaw, 0, "YXZ");
  temp.scale.setScalar(scale);
  temp.updateMatrix();
  m.setMatrixAt(m.count, temp.matrix);
  m.setColorAt(m.count, color);
  m.count++;
}
function personTorso() {
  return model((b, c) => {
    b(0, 1.16, 0, 0.44, 0.57, 0.25, "#e1e0d9");
    b(0, 0.93, 0, 0.36, 0.19, 0.24, "#6b7071");
    c(0, 1.49, 0, 0.082, 0.093, 0.15, "#c99b77");
    c(0, 1.63, 0.012, 0.13, 0.115, 0.25, "#d6aa85");
    c(0, 1.76, 0, 0.115, 0.139, 0.075, "#504237");
    b(0, 1.23, -0.153, 0.3, 0.37, 0.12, "#665e56");
  });
}
function wheel(c, x, y, z, r, w) {
  c(x, y, z, r, r, w, pavement, Math.PI / 2, 0, 10);
  c(x, y, z, r * 0.48, r * 0.48, w + 0.015, silver, Math.PI / 2, 0, 8);
}
function scooterGeometry() {
  return model((b, c) => {
    b(0, 0.17, -0.04, 0.17, 0.075, 0.65, "#abaaa0");
    b(0, 0.217, -0.04, 0.135, 0.025, 0.49, pavement);
    b(0, 0.7, 0.285, 0.045, 1.06, 0.052, "#8f4449", -0.12);
    b(0, 1.21, 0.225, 0.45, 0.045, 0.05, pavement);
    wheel(c, 0, 0.116, -0.34, 0.116, 0.052);
    wheel(c, 0, 0.116, 0.356, 0.116, 0.052);
  });
}
export function scooterBars() {
  const g = model((b, c) => {
    b(0, -0.28, 0, 0.037, 0.52, 0.035, silver, -0.11);
    b(0, 0, 0, 0.53, 0.032, 0.031, silver);
    for (const side of [-1, 1]) {
      b(side * 0.214, 0.002, 0, 0.145, 0.042, 0.046, pavement);
      b(side * 0.16, -0.026, -0.034, 0.077, 0.012, 0.082, "#6c716f", -0.3);
    }
    b(0, 0.019, -0.025, 0.078, 0.035, 0.09, "#363e3c", -0.18);
    b(0, 0.041, -0.025, 0.052, 0.008, 0.048, "#739a8c", -0.18);
    c(0.101, 0.028, 0, 0.025, 0.03, 0.027, silver);
  });
  const mesh = new T.Mesh(g, material);
  mesh.position.set(0, -0.29, -0.7);
  mesh.visible = false;
  return mesh;
}
export function makeTrafficModels(scene) {
  const layers = [];
  function pool(g, n, mat) {
    const m = layer(scene, g, n, mat);
    layers.push(m);
    return m;
  }
  const contactTexture = painted(64, 64, (c, w, h) => {
    const fade = c.createRadialGradient(w / 2, h / 2, 3, w / 2, h / 2, w / 2);
    fade.addColorStop(0, "rgba(41,34,28,.6)");
    fade.addColorStop(0.55, "rgba(41,34,28,.42)");
    fade.addColorStop(1, "rgba(41,34,28,0)");
    c.fillStyle = fade;
    c.fillRect(0, 0, w, h);
  });
  const contacts = pool(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    270,
    new T.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  contacts.renderOrder = 2;
  function shadow(x, y, z, yaw, w, d) {
    if (contacts.count >= contacts.instanceMatrix.count) return;
    temp.position.set(x, y + 0.15, z);
    temp.rotation.set(0, yaw, 0);
    temp.scale.set(w, 1, d);
    temp.updateMatrix();
    contacts.setMatrixAt(contacts.count++, temp.matrix);
  }
  const carBody = pool(
    model((b, c) => {
      b(0, 0.66, 0, 1.78, 0.52, 4.15, "#ffffff");
      b(0, 1.27, -0.12, 1.4, 0.1, 1.85, "#ecece5");
    }),
    92,
  );
  const carParts = pool(
    model((b, c) => {
      b(0, 1.065, -0.11, 1.47, 0.35, 1.91, glass);
      b(0, 0.99, 0.9, 1.43, 0.2, 0.18, glass, -0.4);
      for (const side of [-1, 1]) {
        wheel(c, side * 0.83, 0.34, 1.23, 0.32, 0.18);
        wheel(c, side * 0.83, 0.34, -1.23, 0.32, 0.18);
        b(side * 0.57, 0.7, 2.081, 0.43, 0.14, 0.025, "#f5e9c0");
        b(side * 0.58, 0.7, -2.081, 0.4, 0.14, 0.025, "#b45c58");
      }
    }),
    92,
  );
  const torso = pool(personTorso(), 190);
  const leg = pool(
    model((b) => {
      b(0, -0.205, 0, 0.13, 0.4, 0.145, "#49515b");
      b(0, -0.575, 0, 0.112, 0.37, 0.125, "#4c535d");
      b(0, -0.784, 0.045, 0.135, 0.089, 0.225, "#4b4742");
    }),
    365,
  );
  const arm = pool(
    model((b) => {
      b(0, -0.12, 0, 0.117, 0.24, 0.129, "#b4afa0");
      b(0, -0.357, 0.012, 0.084, 0.25, 0.092, "#cf9e79");
    }),
    365,
  );
  const scooters = pool(scooterGeometry(), 61);
  const busBody = pool(
    model((b, c) => {
      b(0, 1.55, 0, 2.52, 2.46, 11.5, "#dfdaca");
      b(0, 0.94, 0, 2.54, 0.47, 11.55, "#713040");
      b(0, 1.23, 0, 2.55, 0.11, 11.54, "#aa8e76");
      b(0, 2.95, -0.62, 1.73, 0.32, 3.7, "#b4b7ae");
      b(0, 2.08, 5.765, 2.2, 1.04, 0.06, glass);
      b(0, 2.5, -5.758, 2.04, 0.48, 0.052, glass);
      b(0, 2.71, 5.77, 1.85, 0.29, 0.06, "#292c27");
      for (const side of [-1, 1]) {
        for (const z of [-4.65, -3.28, -1.91, -0.54, 0.83, 2.2, 3.57, 4.9])
          b(side * 1.267, 2.1, z, 0.033, 0.87, 1.23, glass);
        wheel(c, side * 1.12, 0.52, -3.19, 0.5, 0.29);
        wheel(c, side * 1.12, 0.52, 3.63, 0.5, 0.29);
        b(side * 0.9, 0.84, 5.77, 0.39, 0.2, 0.05, "#f2e4b7");
        b(side * 1.0, 1.09, -5.77, 0.19, 0.34, 0.05, "#aa5651");
      }
      for (const z of [4.27, 4.91, -0.2, 0.39])
        b(1.295, 1.61, z, 0.035, 1.73, 0.52, "#35474b");
    }),
    40,
  );
  const pole = pool(
    model((b, c) => {
      c(0, 1.26, 0, 0.042, 0.055, 2.52, silver);
      b(0, 2.47, 0, 0.46, 0.58, 0.063, "#713444");
      b(0, 2.5, 0.036, 0.31, 0.24, 0.018, "#ece7d7");
      b(0, 2.5, -0.036, 0.31, 0.24, 0.018, "#ece7d7");
    }),
    100,
  );
  const signs = new Map();
  const paint = [
    "#d4cdc0",
    "#a6aaab",
    "#657781",
    "#a55b59",
    "#e5dfca",
    "#625f5b",
  ].map((c) => new T.Color(c));
  const clothes = [
    "#a96065",
    "#9eaecc",
    "#d4c0a3",
    "#829777",
    "#b7afa3",
    "#7f98a0",
    "#a57e9c",
    "#ddd4c5",
  ].map((c) => new T.Color(c));
  return {
    begin() {
      for (const m of layers) m.count = 0;
    },
    car(a, h) {
      shadow(a.x, h, a.z, a.yaw, 2.6, 5.15);
      place(carBody, a.x, h, a.z, a.yaw, paint[a.shade % paint.length]);
      place(carParts, a.x, h, a.z, a.yaw);
    },
    person(a, h, riding) {
      shadow(a.x, h, a.z, a.yaw, 0.81, riding ? 1.55 : 0.72);
      const size = 0.91 + (a.shade % 11) * 0.016,
        clothing = clothes[a.shade % clothes.length],
        s = Math.sin(a.yaw),
        c = Math.cos(a.yaw);
      if (riding) {
        place(scooters, a.x, h, a.z, a.yaw);
        h += 0.19;
      }
      const stride = riding ? 0 : Math.sin(a.gait) * Math.min(1, a.speed) * 0.4;
      place(
        torso,
        a.x,
        h + Math.abs(stride) * 0.04,
        a.z,
        a.yaw,
        clothing,
        0,
        size,
      );
      for (const side of [-1, 1]) {
        const legZ = riding ? side * 0.11 : 0;
        place(
          leg,
          a.x + c * side * 0.104 * size + s * legZ,
          h + 0.82 * size,
          a.z - s * side * 0.104 * size + c * legZ,
          a.yaw,
          identity,
          stride * side,
          size,
        );
        place(
          arm,
          a.x + c * side * 0.24 * size,
          h + 1.39 * size,
          a.z - s * side * 0.24 * size,
          a.yaw,
          identity,
          riding ? -0.67 : -side * stride * 0.8,
          size,
        );
      }
    },
    bus(b, h) {
      shadow(b.x, h, b.z, b.yaw, 3.5, 12.6);
      place(busBody, b.x, h, b.z, b.yaw);
      let sign = signs.get(b.route.number);
      if (!sign) {
        const tex = signage(
          b.route.number + "  " + b.route.name.toUpperCase(),
          "#242827",
          "#f7be65",
          384,
          60,
        );
        sign = pool(
          new T.PlaneGeometry(1.82, 0.28),
          8,
          new T.MeshBasicMaterial({ map: tex }),
        );
        signs.set(b.route.number, sign);
      }
      place(
        sign,
        b.x + Math.sin(b.yaw) * 5.81,
        h + 2.71,
        b.z + Math.cos(b.yaw) * 5.81,
        b.yaw,
      );
    },
    stop(x, z, h, yaw) {
      place(pole, x, h, z, yaw);
    },
    finish() {
      for (const m of layers) {
        m.visible = m.count > 0;
        if (!m.visible) continue;
        for (const attr of [m.instanceMatrix, m.instanceColor])
          if (attr) {
            attr.clearUpdateRanges();
            attr.addUpdateRange(0, m.count * attr.itemSize);
            attr.needsUpdate = true;
          }
      }
    },
  };
}
