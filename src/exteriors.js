import * as T from "three";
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
      b.surveyModel ||
      b.customExterior ||
      b.n === "Kyle Field" ||
      b.n === "Reed Arena"
    )
      continue;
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
    let best = 2.8,
      match,
      d;
    for (const e of cells.get(key(x, z)) || []) {
      if (e.type !== "wall" || e.length < 1.5) continue;
      const [along, gap] = distance(e, x, z);
      if (gap < best) {
        match = e;
        best = gap;
        d = along;
      }
    }
    if (match) {
      match.doors.push(d);
      doorCandidates.delete(match.b);
    }
  }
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
  // Crossing nodes are shared with road centre lines. Their neighbours give
  // the local direction of travel even on a curved street.
  const crossings = new Map();
  const nodeKey = (x, z) => Math.round(x * 10) + "," + Math.round(z * 10);
  for (const [type, x, z] of data.fixtures) {
    if (type === "crossing_marked" || type === "crossing_lines")
      crossings.set(nodeKey(x, z), { type, x, z });
  }
  for (const [kind, path, flags] of data.roads) {
    if (!(flags & 1)) continue;
    for (let i = 0; i < path.length; i++) {
      const [x, z] = path[i],
        point = crossings.get(nodeKey(x, z));
      if (!point) continue;
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(path.length - 1, i + 1)],
        length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.1 || (point.kind ?? -1) > kind) continue;
      point.dx = (b[0] - a[0]) / length;
      point.dz = (b[1] - a[1]) / length;
      point.kind = kind;
    }
  }
  for (const p of crossings.values())
    if (p.kind !== undefined) index(p, p.x, p.z);
  const material = new T.MeshLambertMaterial(),
    boxes = new T.InstancedMesh(new T.BoxGeometry(), material, 18000),
    obj = new T.Object3D(),
    color = new T.Color();
  boxes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  boxes.frustumCulled = false;
  boxes.count = 0;
  boxes.receiveShadow = true;
  scene.add(boxes);
  function box(x, y, z, w, h, d, yaw, tint, tilt = 0) {
    if (boxes.count === boxes.instanceMatrix.count) return;
    obj.position.set(x, y, z);
    obj.rotation.set(0, yaw, tilt, "YXZ");
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    boxes.setMatrixAt(boxes.count, obj.matrix);
    boxes.setColorAt(boxes.count++, color.set(tint));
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
          part(s, (top + sill) / 2, 0.085, 0.044, top - sill, 0.16, "#727d7c");
      }
    }
    for (const s of e.doors) {
      if (s < lo || s > hi) continue;
      part(s, 1.22, 0.035, 1.64, 2.44, 0.09, "#494845");
      part(s, 1.25, 0.094, 1.49, 2.3, 0.062, "#50666c");
      part(s, 0.37, 0.135, 1.49, 0.52, 0.07, "#676861");
      for (const offset of [-0.76, 0, 0.76])
        part(s + offset, 1.22, 0.143, 0.05, 2.44, 0.082, "#a0a49a");
      for (const offset of [-0.115, 0.115])
        part(s + offset, 1.02, 0.195, 0.035, 0.33, 0.06, "#d2c8b3");
      part(s, 2.51, 0.29, 2.2, 0.15, 0.85, "#a69c8c");
      part(s, 0.055, 0.36, 1.97, 0.11, 0.76, "#c4b7a3");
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
        signs.set(b, sign);
        scene.add(sign);
      }
      const x = e.x + dx * s,
        z = e.z + dz * s;
      sign.visible = true;
      sign.position.set(x + 0.13 * nx, ground(x, z) + 2.88, z + 0.13 * nz);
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
    boxes.count = 0;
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
      if (e.type.startsWith("crossing_")) {
        if (Math.hypot(fx - e.x, fz - e.z) >= range) continue;
        const half = [1.1, 2.1, 3.1, 4.55, 6][e.kind],
          yaw = Math.atan2(-e.dz, e.dx);
        if (e.type === "crossing_lines") {
          for (const sign of [-1, 1]) {
            const x = e.x + sign * 1.3 * e.dx,
              z = e.z + sign * 1.3 * e.dz;
            box(
              x,
              ground(x, z) + 0.06,
              z,
              0.14,
              0.025,
              2 * half,
              yaw,
              "#e6e2cf",
            );
          }
        } else {
          for (let offset = -half + 0.32; offset < half; offset += 0.83) {
            const x = e.x + offset * e.dz,
              z = e.z - offset * e.dx;
            box(x, ground(x, z) + 0.06, z, 2.6, 0.025, 0.42, yaw, "#e6e2cf");
          }
        }
        continue;
      }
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
    boxes.visible = boxes.count > 0;
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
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
