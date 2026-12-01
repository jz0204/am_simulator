import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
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
  const oval = (x, y, z, w, h, d, c, tilt = 0) =>
    part(new T.SphereGeometry(0.5, 10, 7).scale(w, h, d), c, x, y, z, tilt);
  draw(box, cylinder, part, oval);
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
  return model((b, c, p, oval) => {
    oval(0, 1.16, 0, 0.52, 0.62, 0.32, "#eae8de");
    oval(0, 0.91, 0, 0.39, 0.24, 0.28, "#646c72");
    c(0, 1.48, 0, 0.078, 0.09, 0.17, "#c99b77");
    oval(0, 1.63, 0.012, 0.26, 0.31, 0.245, "#d6aa85");
    oval(0, 1.735, -0.005, 0.265, 0.158, 0.25, "#504237");
    oval(0, 1.63, -0.082, 0.226, 0.215, 0.1, "#504237");
    oval(0, 1.63, 0.13, 0.058, 0.069, 0.067, "#cf9f7c");
    oval(0, 1.21, -0.16, 0.326, 0.46, 0.18, "#665e56");
    for (const side of [-1, 1]) {
      oval(side * 0.13, 1.32, 0, 0.043, 0.34, 0.36, "#534e48");
      oval(side * 0.05, 1.662, 0.126, 0.021, 0.014, 0.014, "#554638");
    }
  });
}
function wheel(c, x, y, z, r, w) {
  c(x, y, z, r, r, w, pavement, Math.PI / 2, 0, 10);
  c(x, y, z, r * 0.48, r * 0.48, w + 0.015, silver, Math.PI / 2, 0, 8);
}
export function scooterGeometry() {
  return model((b, c) => {
    b(0, 0.17, -0.04, 0.17, 0.075, 0.65, "#abaaa0");
    b(0, 0.217, -0.04, 0.135, 0.025, 0.49, pavement);
    b(0, 0.7, 0.285, 0.045, 1.06, 0.052, "#8f4449", -0.12);
    b(0, 1.21, 0.225, 0.45, 0.045, 0.05, pavement);
    wheel(c, 0, 0.116, -0.34, 0.116, 0.052);
    wheel(c, 0, 0.116, 0.356, 0.116, 0.052);
  });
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
    model((b, c, p) => {
      p(
        new RoundedBoxGeometry(1.78, 0.57, 4.15, 2, 0.16),
        "#ffffff",
        0,
        0.66,
        0,
      );
      p(
        new RoundedBoxGeometry(1.4, 0.125, 1.85, 2, 0.06),
        "#ecece5",
        0,
        1.27,
        -0.12,
      );
      for (const side of [-1, 1]) {
        b(side * 0.74, 1.07, -0.12, 0.047, 0.36, 0.095, "#ffffff");
        b(side * 0.822, 1.01, 0.68, 0.18, 0.095, 0.15, "#eeeeea");
      }
    }),
    92,
  );
  const carParts = pool(
    model((b, c) => {
      b(0, 1.065, -0.11, 1.47, 0.35, 1.91, glass);
      b(0, 1.05, 0.84, 1.41, 0.34, 0.14, glass, -0.56);
      b(0, 1.05, -1.1, 1.4, 0.32, 0.13, glass, 0.53);
      b(0, 0.53, 2.075, 0.71, 0.12, 0.035, "#343b3c");
      b(0, 0.64, -2.08, 0.33, 0.13, 0.025, "#e4e1cd");
      for (const side of [-1, 1]) {
        wheel(c, side * 0.83, 0.34, 1.23, 0.32, 0.18);
        wheel(c, side * 0.83, 0.34, -1.23, 0.32, 0.18);
        b(side * 0.57, 0.7, 2.081, 0.43, 0.14, 0.025, "#f5e9c0");
        b(side * 0.58, 0.7, -2.081, 0.4, 0.14, 0.025, "#b45c58");
      }
    }),
    92,
  );
  const distantWalk = pool(
    model((b, c) => {
      c(0, 1.14, 0, 0.2, 0.17, 0.58, "#dedbd5", 0, 0, 6);
      c(0, 1.62, 0, 0.12, 0.105, 0.27, "#d4ab87", 0, 0, 6);
      for (const side of [-1, 1])
        b(side * 0.1, 0.44, 0, 0.13, 0.82, 0.15, "#55565c");
    }),
    275,
  );
  const distantScooter = pool(scooterGeometry(), 193);
  const distantCar = pool(
    model((b) => {
      b(0, 0.67, 0, 1.78, 0.57, 4.1, "#eceae3");
      b(0, 1.08, -0.1, 1.4, 0.4, 1.9, "#62757b");
    }),
    85,
  );
  const torso = pool(personTorso(), 260);
  const leg = pool(
    model((b, c, p, oval) => {
      oval(0, -0.195, 0, 0.183, 0.469, 0.202, "#49515b");
      oval(0, -0.565, 0, 0.143, 0.45, 0.165, "#4c535d");
      oval(0, -0.777, 0.048, 0.153, 0.115, 0.26, "#615d54");
    }),
    520,
  );
  const arm = pool(
    model((b, c, p, oval) => {
      oval(0, -0.085, 0, 0.158, 0.24, 0.174, "#b4afa0");
      oval(0, -0.255, 0.006, 0.099, 0.23, 0.11, "#cf9e79");
      oval(0, -0.397, 0.035, 0.093, 0.182, 0.101, "#cf9e79", -0.17);
    }),
    520,
  );
  const scooters = pool(scooterGeometry(), 190);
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
    car(a, h, far) {
      if (far) {
        place(distantCar, a.x, h, a.z, a.yaw, paint[a.shade % paint.length]);
        return;
      }
      shadow(a.x, h, a.z, a.yaw, 2.6, 5.15);
      place(carBody, a.x, h, a.z, a.yaw, paint[a.shade % paint.length]);
      place(carParts, a.x, h, a.z, a.yaw);
    },
    person(a, h, riding, far) {
      if (far) {
        const color = clothes[a.shade % clothes.length];
        place(distantWalk, a.x, h + (riding ? 0.18 : 0), a.z, a.yaw, color);
        if (riding) place(distantScooter, a.x, h, a.z, a.yaw);
        return;
      }
      shadow(a.x, h, a.z, a.yaw, 0.81, riding ? 1.55 : 0.72);
      const size = 0.91 + (a.shade % 11) * 0.016,
        clothing = clothes[a.shade % clothes.length],
        s = Math.sin(a.yaw),
        c = Math.cos(a.yaw);
      if (riding) {
        place(scooters, a.x, h, a.z, a.yaw, identity, -(a.bump || 0) * 0.15);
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
        (a.bump || 0) * 0.42,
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
