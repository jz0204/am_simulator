import * as T from "three";
import { carGeometry, carMaterial, distantCarGeometry } from "./cars.js";

import { instanceLayer, fillLayer } from "./instances.js";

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
  const material = carMaterial();
  const transforms = [[], []],
    obj = new T.Object3D();
  cars.forEach(([x, z, yaw, shade], i) => {
    obj.position.set(x, ground(x, z) + 0.015, z);
    obj.rotation.y = yaw + (1 + (i % 2)) * Math.PI;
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
    const { body, trim } = carGeometry(Boolean(kind)),
      distant = distantCarGeometry(Boolean(kind));
    const cap = Math.min(256, items.length);
    return {
      items,
      cap,
      far: instanceLayer(scene, distant, material, items.length),
      body: instanceLayer(scene, body, material, cap),
      trim: instanceLayer(scene, trim, material, cap),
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
