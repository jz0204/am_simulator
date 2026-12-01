import { uploadInstances } from "./instances.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { signage } from "./materials.js";

// Index wall faces and linear site features by location, then instance only
// the fittings within walking distance. All distances are in metres.
export function campusExteriors(scene, data, ground) {
  const size = 80,
    cells = new Map(),
    doorCandidates = new Map(),
    signs = new Map();
  const key = (x, z) => Math.floor(x / size) + "," + Math.floor(z / size);
  function index(item, x, z, xx = x, zz = z) {
    for (
      let c = Math.floor(Math.min(x, xx) / size);
      c <= Math.floor(Math.max(x, xx) / size);
      c++
    )
      for (
        let r = Math.floor(Math.min(z, zz) / size);
        r <= Math.floor(Math.max(z, zz) / size);
        r++
      ) {
        const k = c + "," + r;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(item);
      }
  }
  function line(type, a, b, extra = {}) {
    const [x, z] = a,
      [xx, zz] = b,
      length = Math.hypot(xx - x, zz - z);
    if (length < 0.22) return;
    const dx = (xx - x) / length,
      dz = (zz - z) / length;
    const e = {
      type,
      x,
      z,
      dx,
      dz,
      length,
      yaw: Math.atan2(-dz, dx),
      ...extra,
    };
    index(e, x, z, xx, zz);
    return e;
  }
  for (const b of data.buildings) {
    if (
      b.soffit !== undefined ||
      b.customExterior ||
      b.n === "Kyle Field" ||
      b.n === "Reed Arena"
    )
      continue;
    if (b.surveyModel) {
      for (const [a, end, side] of b.entranceWalls || []) {
        line("wall", a, end, { side, b, doors: [], entranceOnly: true });
      }
      continue;
    }
    const ring = b.r[0],
      signed = ring.reduce(
        (sum, [x, z], i) =>
          sum +
          x * ring[(i + 1) % ring.length][1] -
          z * ring[(i + 1) % ring.length][0],
        0,
      ),
      side = Math.sign(signed) || 1;
    let offset = 0,
      longest;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        next = ring[(i + 1) % ring.length];
      const wall = line("wall", a, next, {
        side,
        top: Math.min(a[2], next[2]),
        baseU: offset,
        b,
        doors: [],
      });
      if (!wall) continue;
      offset += wall.length;
      if (!longest || wall.length > longest.length) longest = wall;
    }
    if (b.n && longest && longest.length > 6) doorCandidates.set(b, longest);
  }
  function distance(e, x, z) {
    const along = T.MathUtils.clamp(
      (x - e.x) * e.dx + (z - e.z) * e.dz,
      0,
      e.length,
    );
    return [along, Math.hypot(x - e.x - e.dx * along, z - e.z - e.dz * along)];
  }
  for (const [x, z] of data.detail.doors) {
    let best = 6,
      match,
      station;
    // A recessed entry may lie across a spatial-index cell boundary.
    const nearby = new Set();
    for (const u of [x - 6, x + 6])
      for (const v of [z - 6, z + 6])
        for (const e of cells.get(key(u, v)) || []) nearby.add(e);
    for (const e of nearby) {
      if (e.type !== "wall" || e.length < 2.4) continue;
      const [along, gap] = distance(e, x, z);
      if (gap >= best || (!e.entranceOnly && gap > 2.8)) continue;
      match = e;
      best = gap;
      station = T.MathUtils.clamp(along, 1.2, e.length - 1.2);
    }
    if (match) {
      if (match.doors.every((s) => Math.abs(s - station) > 2.2))
        match.doors.push(station);
      doorCandidates.delete(match.b);
    }
  }
  for (const [cell, walls] of cells)
    cells.set(
      cell,
      walls.filter((w) => !w.entranceOnly || w.doors.length),
    );
  for (const w of doorCandidates.values()) w.doors.push(w.length * 0.5);
  for (const [kind, path] of data.detail.curbs)
    for (let i = 1; i < path.length; i++)
      line(kind === 5 ? "rim" : "curb", path[i - 1], path[i]);
  for (const [tag, paths] of [
    ["rail", data.detail.rails],
    ["paint", data.detail.lines],
  ])
    for (const path of paths)
      for (let i = 1; i < path.length; i++) line(tag, path[i - 1], path[i]);
  for (const [x, z, r] of data.detail.fountains)
    index({ type: "jet", x, z, r }, x, z);
  const material = new T.MeshLambertMaterial(),
    geometry = new T.BoxGeometry(),
    boxes = new T.InstancedMesh(geometry, material, 18000),
    portals = new T.InstancedMesh(
      new RoundedBoxGeometry(1, 1, 1, 1, 0.027),
      material,
      3072,
    ),
    obj = new T.Object3D(),
    color = new T.Color();
  portals.castShadow = true;
  for (const mesh of [boxes, portals]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  function box(x, y, z, w, h, d, yaw, tint, tilt = 0, mesh = boxes) {
    if (mesh.count === mesh.instanceMatrix.count) return;
    obj.position.set(x, y, z);
    obj.rotation.set(0, yaw, tilt, "YXZ");
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    mesh.setMatrixAt(mesh.count, obj.matrix);
    mesh.setColorAt(mesh.count++, color.set(tint));
  }
  let fx, fz, range;
  function facade(e, lo, hi) {
    const { b, dx, dz, side, yaw } = e,
      nx = dz * side,
      nz = -dx * side,
      spacing = b.s === "glass" ? 11 / 6 : 2.75;
    function part(s, level, front, w, h, d, tint) {
      const x = e.x + s * dx,
        z = e.z + s * dz;
      box(
        x + front * nx,
        ground(x, z) + level,
        z + front * nz,
        w,
        h,
        d,
        yaw,
        tint,
      );
    }
    if (!e.entranceOnly) {
      const floor = ground(
        e.x + dx * (lo + hi) * 0.5,
        e.z + dz * (lo + hi) * 0.5,
      );
      if (e.top - floor < 2.4) return;
      const length = hi - lo;
      if (length > 0.15) {
        part((lo + hi) / 2, 0.165, 0.06, length, 0.33, 0.12, "#a79a85");
        box(
          e.x + (dx * (lo + hi)) / 2,
          e.top - 0.1,
          e.z + (dz * (lo + hi)) / 2,
          length,
          0.22,
          0.4,
          yaw,
          "#c1b49d",
        );
      }
      let start =
        (Math.ceil((lo + e.baseU) / spacing - 0.5) + 0.5) * spacing - e.baseU;
      for (let s = start; s <= hi; s += spacing) {
        if (s < 0.46 || s > e.length - 0.46) continue;
        const width = b.s === "glass" ? spacing * 0.92 : spacing * 0.63;
        for (
          let level = 0;
          floor + level + 3.1 < e.top + 0.22 && level < 38;
          level += 3.8
        ) {
          if (!level && e.doors.some((d) => Math.abs(d - s) < 1.45)) continue;
          const sill = level + 0.96,
            top = level + 3.23;
          part(s, sill, 0.095, width + 0.18, 0.12, 0.24, "#b2a590");
          if (b.s === "garage") continue;
          part(s, top, 0.075, width + 0.18, 0.1, 0.2, "#c7b8a0");
          part(
            s - width * 0.5,
            (top + sill) / 2,
            0.053,
            0.072,
            top - sill,
            0.11,
            "#897f70",
          );
          part(
            s + width * 0.5,
            (top + sill) / 2,
            0.053,
            0.072,
            top - sill,
            0.11,
            "#897f70",
          );
          if (b.s === "glass")
            part(
              s,
              (top + sill) / 2,
              0.085,
              0.044,
              top - sill,
              0.16,
              "#727d7c",
            );
        }
      }
    }
    for (const s of e.doors) {
      if (s < lo || s > hi) continue;
      const x = e.x + dx * s,
        z = e.z + dz * s,
        base = ground(x, z);
      function door(offset, level, front, w, h, d, tint) {
        box(
          x + dx * offset + nx * front,
          base + level,
          z + dz * offset + nz * front,
          w,
          h,
          d,
          yaw,
          tint,
          0,
          portals,
        );
      }
      door(0, 1.49, 0.06, 2.12, 2.98, 0.14, "#393632");
      door(0, 0.035, 0.48, 2.38, 0.13, 1.02, "#b9af9c");
      for (const side of [-1, 1]) {
        door(side * 1.04, 1.46, 0.16, 0.17, 2.92, 0.36, "#b3a58e");
        door(side * 0.47, 1.23, 0.145, 0.9, 2.32, 0.055, "#4a6368");
        door(side * 0.47, 0.28, 0.193, 0.88, 0.39, 0.044, "#636965");
        door(side * 0.47, 1.08, 0.246, 0.67, 0.054, 0.075, "#c4c4b4");
        door(side * 0.85, 2.88, 0.46, 0.085, 0.15, 0.86, "#565b56");
      }
      door(0, 1.22, 0.2, 0.07, 2.4, 0.075, "#a5a69d");
      door(0, 2.61, 0.15, 1.89, 0.32, 0.075, "#617a80");
      door(0, 2.4, 0.22, 1.96, 0.09, 0.12, "#a5a69d");
      door(0, 2.98, 0.69, 2.39, 0.095, 1.52, "#504d48");
      door(0, 3.075, 0.69, 2.39, 0.105, 1.52, "#b9ac96");
      if (!b.n) continue;
      let sign = signs.get(b);
      if (!sign) {
        const width = Math.max(1.25, Math.min(3.5, 0.13 * b.n.length));
        sign = new T.Mesh(
          new T.PlaneGeometry(width, 0.36),
          new T.MeshBasicMaterial({
            map: signage(b.n, "#57333b", "#f5e4bf", 768, 84),
            side: T.DoubleSide,
          }),
        );
        sign.visible = false;
        signs.set(b, sign);
        scene.add(sign);
      }
      if (
        sign.visible &&
        Math.hypot(sign.position.x - fx, sign.position.z - fz) <
          Math.hypot(x - fx, z - fz)
      )
        continue;
      sign.visible = true;
      sign.position.set(x + 0.2 * nx, base + 3.39, z + 0.2 * nz);
      sign.rotation.y = Math.atan2(nx, nz);
    }
  }
  function linear(e, lo, hi) {
    const count = Math.ceil((hi - lo) / 4);
    if (count < 1) return;
    for (let j = 0; j < count; j++) {
      const a = lo + ((hi - lo) * j) / count,
        b = lo + ((hi - lo) * (j + 1)) / count,
        s = (a + b) / 2;
      const x = e.x + s * e.dx,
        z = e.z + s * e.dz,
        y1 = ground(e.x + a * e.dx, e.z + a * e.dz),
        y2 = ground(e.x + b * e.dx, e.z + b * e.dz);
      const y = (y1 + y2) / 2,
        length = Math.hypot(b - a, y2 - y1),
        tilt = Math.atan2(y2 - y1, b - a);
      if (e.type === "rail") {
        for (const off of [-0.718, 0.718])
          box(
            x + e.dz * off,
            y + 0.22,
            z - e.dx * off,
            length,
            0.15,
            0.074,
            e.yaw,
            "#716962",
            tilt,
          );
      } else {
        const paint = e.type === "paint",
          rim = e.type === "rim";
        box(
          x,
          y + (paint ? 0.095 : rim ? 0.19 : 0.075),
          z,
          length,
          paint ? 0.025 : rim ? 0.37 : 0.15,
          rim ? 0.26 : paint ? 0.104 : 0.14,
          e.yaw,
          paint ? "#e9dfbc" : rim ? "#a49685" : "#b7ad9c",
          tilt,
        );
      }
    }
    if (e.type === "rail")
      for (let s = Math.ceil(lo / 0.72) * 0.72; s < hi; s += 0.72) {
        const x = e.x + s * e.dx,
          z = e.z + s * e.dz;
        box(x, ground(x, z) + 0.065, z, 0.2, 0.13, 2.52, e.yaw, "#5a4e43");
      }
  }
  return (eye, quality) => {
    const targetRange =
      eye.y - ground(eye.x, eye.z) > 70 ? 0 : quality === "mobile" ? 51 : 85;
    if (
      range === targetRange &&
      (!range || Math.hypot(eye.x - fx, eye.z - fz) < 9)
    )
      return;
    fx = eye.x;
    fz = eye.z;
    range = targetRange;
    boxes.count = portals.count = 0;
    signs.forEach((s) => (s.visible = false));
    const nearby = new Set();
    for (
      let c = Math.floor((fx - range) / size);
      range && c <= Math.floor((fx + range) / size);
      c++
    )
      for (
        let r = Math.floor((fz - range) / size);
        r <= Math.floor((fz + range) / size);
        r++
      ) {
        for (const it of cells.get(c + "," + r) || []) nearby.add(it);
      }
    for (const e of nearby) {
      if (e.type === "jet") {
        if (Math.hypot(fx - e.x, fz - e.z) < range)
          for (let j = 0; j < 9; j++) {
            const a = j * 2.399,
              x = e.x + Math.cos(a) * e.r * 0.42,
              z = e.z + Math.sin(a) * e.r * 0.42;
            box(x, ground(x, z) + 0.58, z, 0.04, 1.05, 0.04, 0, "#b6d6d1");
          }
        continue;
      }
      const [along, gap] = distance(e, fx, fz);
      if (gap >= range) continue;
      const extent = Math.sqrt(range * range - gap * gap),
        lo = Math.max(0, along - extent),
        hi = Math.min(e.length, along + extent);
      if (e.type === "wall") facade(e, lo, hi);
      else linear(e, lo, hi);
    }
    for (const mesh of [boxes, portals]) {
      mesh.visible = mesh.count > 0;
      uploadInstances(mesh);
    }
    for (const [b, s] of signs)
      if (!s.visible) {
        s.removeFromParent();
        s.geometry.dispose();
        s.material.map.dispose();
        s.material.dispose();
        signs.delete(b);
      }
  };
}
