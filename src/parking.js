import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { instanceLayer, fillLayer } from "./instances.js";

function carGeometry(tall) {
  const hull = [],
    trim = [],
    glass = [],
    tires = [],
    lights = [],
    tail = [];
  function block(parts, w, h, d, x, y, z) {
    const g = new T.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g.toNonIndexed());
  }
  block(hull, 1.76, 0.5, 4.2, 0, 0.6, 0);
  block(hull, 1.69, 0.13, 3.99, 0, 0.89, 0);
  const low = tall ? 1.0 : 0.93,
    high = tall ? 1.68 : 1.44,
    back = tall ? 1.67 : 1.16;
  const p = [
    [-0.83, low, -1.44],
    [0.83, low, -1.44],
    [0.85, low, back],
    [-0.85, low, back],
    [-0.68, high, -0.72],
    [0.68, high, -0.72],
    [0.71, high, back - 0.39],
    [-0.71, high, back - 0.39],
  ];
  function surface(parts, a, b, c, d) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [a, b, d, b, c, d].flatMap((i) => p[i]),
        3,
      ),
    );
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1], 2),
    );
    g.computeVertexNormals();
    parts.push(g);
  }
  surface(hull, 4, 7, 6, 5);
  surface(glass, 0, 4, 5, 1);
  surface(glass, 1, 5, 6, 2);
  surface(glass, 2, 6, 7, 3);
  surface(glass, 3, 7, 4, 0);
  for (const s of [-1, 1]) {
    block(hull, 0.095, high - low, 0.12, s * 0.78, (high + low) / 2, 0.19);
    block(hull, 0.18, 0.12, 0.23, s * 0.92, low + 0.11, -0.8);
    block(lights, 0.48, 0.14, 0.07, s * 0.6, 0.76, -2.1);
    block(tail, 0.4, 0.15, 0.07, s * 0.63, 0.78, 2.1);
    for (const z of [-1.27, 1.26]) {
      const g = new T.CylinderGeometry(0.326, 0.326, 0.18, 12);
      g.rotateZ(Math.PI / 2);
      g.translate(s * 0.841, 0.34, z);
      tires.push(g.toNonIndexed());
      const hub = new T.CylinderGeometry(0.171, 0.171, 0.025, 10);
      hub.rotateZ(Math.PI / 2);
      hub.translate(s * 0.945, 0.34, z);
      trim.push(hub.toNonIndexed());
    }
  }
  block(trim, 0.4, 0.13, 0.06, 0, 0.59, 2.12);
  return [hull, glass, trim, tires, lights, tail].map((parts) =>
    mergeGeometries(parts),
  );
}

function tint(geometry, rgb) {
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set(rgb, i);
  geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
  return geometry;
}

export function parkedCars(scene, cars, ground) {
  if (!cars?.length) return;
  const paint = [
    "#e0dbd1",
    "#d2c5a9",
    "#9a9e9b",
    "#515555",
    "#914f51",
    "#596f7c",
  ].map((c) => new T.Color(c));
  const trimColors = [
    "#536872",
    "#a8a9a1",
    "#3e403d",
    "#ddd9b6",
    "#a65850",
  ].map((c) => new T.Color(c).toArray());
  const paintedBody = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const coloredParts = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const transforms = [[], []],
    obj = new T.Object3D();
  cars.forEach(([x, z, yaw, shade], i) => {
    obj.position.set(x, ground(x, z) + 0.015, z);
    obj.rotation.y = yaw + (i % 2) * Math.PI;
    obj.scale.setScalar(0.93 + (i % 9) * 0.014);
    obj.updateMatrix();
    transforms[Number(i % 4 === 0)].push({
      x,
      z,
      matrix: obj.matrix.clone(),
      color: paint[shade],
    });
  });
  const groups = transforms.map((items, kind) => {
    const [body, glass, ...rest] = carGeometry(Boolean(kind));
    const base = new T.BoxGeometry(1.79, 0.6, 4.18).toNonIndexed();
    base.translate(0, 0.59, 0);
    const roof = new T.PlaneGeometry(1.39, kind ? 2.01 : 1.49).toNonIndexed();
    roof.rotateX(-Math.PI / 2);
    roof.translate(0, kind ? 1.68 : 1.44, kind ? 0.28 : 0.025);
    const distant = mergeGeometries([
      tint(base, [1, 1, 1]),
      tint(glass.clone(), [0.32, 0.39, 0.4]),
      tint(roof, [1, 1, 1]),
    ]);
    const interiors = mergeGeometries(
      [glass, ...rest].map((g, i) => tint(g, trimColors[i])),
    );
    const cap = Math.min(256, items.length);
    return {
      items,
      cap,
      far: instanceLayer(scene, distant, coloredParts, items.length),
      body: instanceLayer(scene, body, paintedBody, cap),
      trim: instanceLayer(scene, interiors, coloredParts, cap),
    };
  });
  const ranges = { mobile: 300, balanced: 470, high: 950, ultra: 4000 };
  let lastX = Infinity,
    lastZ = Infinity,
    lastFocusX = Infinity,
    lastFocusZ = Infinity,
    lastClose,
    lastQuality;
  return (eye, focus, altitude, quality) => {
    const close = altitude < 72;
    if (
      quality === lastQuality &&
      close === lastClose &&
      Math.hypot(eye.x - lastX, eye.z - lastZ) < 17 &&
      Math.hypot(focus.x - lastFocusX, focus.z - lastFocusZ) < 25
    )
      return;
    lastX = eye.x;
    lastZ = eye.z;
    lastFocusX = focus.x;
    lastFocusZ = focus.z;
    lastClose = close;
    lastQuality = quality;
    const rangeSq = ranges[quality] ** 2,
      nearSq = (quality === "mobile" ? 36 : 70) ** 2;
    for (const group of groups) {
      const far = [],
        near = [];
      for (const item of group.items) {
        const eyeSq = (eye.x - item.x) ** 2 + (eye.z - item.z) ** 2;
        const focusSq = (focus.x - item.x) ** 2 + (focus.z - item.z) ** 2;
        if (close && eyeSq < nearSq && near.length < group.cap) near.push(item);
        else if (focusSq < rangeSq || (close && eyeSq < rangeSq))
          far.push(item);
      }
      fillLayer(group.far, far);
      fillLayer(group.body, near);
      fillLayer(group.trim, near, false);
    }
  };
}
