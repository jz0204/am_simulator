import * as T from "three";

// Curved lane markings follow the graph used by vehicles. Mitered offsets meet
// at shape points, and the markings stop short of crossing traffic.
function normal(a, b) {
  const x = b[0] - a[0],
    z = b[1] - a[1],
    l = Math.hypot(x, z) || 1;
  return [-z / l, x / l];
}
function miter(a, b, c) {
  const n = normal(a, b),
    m = normal(b, c),
    d = Math.max(0.55, 1 + n[0] * m[0] + n[1] * m[1]);
  return [(n[0] + m[0]) / d, (n[1] + m[1]) / d];
}
export function laneStripes(kind, flags, count) {
  if (kind < 2 || !(flags & 1) || flags & 16) return [];
  const oneWay = Boolean(flags & 8),
    lanes = count || (oneWay ? 1 : 2),
    w = kind >= 3 ? 3.28 : 2.98;
  if (lanes < 2 || (kind === 2 && !count)) return [];
  const stripes = [];
  const middle = Math.floor(lanes / 2);
  for (let lane = 1; lane < lanes; lane++) {
    const offset = (lane - lanes / 2) * w;
    if (!oneWay && lane === middle) {
      for (const delta of [-0.122, 0.122])
        stripes.push([offset + delta, 0.118, false, true]);
    } else stripes.push([offset, 0.126, true, false]);
  }
  return stripes;
}
export function campusRoadPaint(scene, data, ground, illumination, controls) {
  const { nodes, ways, lanes = {} } = data.network,
    connections = new Map(),
    crossings = new Map(),
    cells = new Map();
  const yellow = new T.Color("#e3b75d"),
    white = new T.Color("#e3e0d1");
  function cell(x, z) {
    const i = Math.floor(x / 160),
      j = Math.floor(z / 160),
      k = i + "," + j;
    if (!cells.has(k))
      cells.set(k, {
        x: (i + 0.5) * 160,
        z: (j + 0.5) * 160,
        quads: [],
        mesh: null,
      });
    return cells.get(k);
  }
  const key = (x, z) => Math.round(x * 10) + "," + Math.round(z * 10);
  for (const [type, x, z] of data.fixtures) {
    if (type === "crossing_marked" || type === "crossing_lines")
      crossings.set(key(x, z), { x, z, type, kind: -1 });
  }
  for (const [kind, flags, , ...ids] of ways) {
    if (!(flags & 1) || kind === 0) continue;
    for (let i = 0; i < ids.length; i++) {
      if (!connections.has(ids[i])) connections.set(ids[i], new Set());
      const group = connections.get(ids[i]);
      if (i) group.add(ids[i - 1]);
      if (i + 1 < ids.length) group.add(ids[i + 1]);
    }
  }
  const quad = (a, b, c, d, col) =>
    cell((a[0] + c[0]) * 0.5, (a[1] + c[1]) * 0.5).quads.push([
      a,
      b,
      c,
      d,
      col,
    ]);
  function rect(x, z, dx, dz, along, across, col) {
    const corner = (u, v) => [x + dx * u - dz * v, z + dz * u + dx * v];
    quad(
      corner(-along / 2, -across / 2),
      corner(-along / 2, across / 2),
      corner(along / 2, across / 2),
      corner(along / 2, -across / 2),
      col,
    );
  }
  ways.forEach(([kind, flags, , ...ids], way) => {
    if (!(flags & 1) || kind < 1 || flags & 16) return;
    const count = lanes[way],
      stripes = laneStripes(kind, flags, count),
      wayPoints = ids.map((i) => nodes[i]);
    const distances = [0],
      joints = [],
      interruptions = [],
      half = Math.max(2.45, (count || (flags & 8 ? 1 : 2)) * 1.56);
    for (let i = 0; i < ids.length; i++) {
      const p = wayPoints[i],
        a = wayPoints[Math.max(i - 1, 0)],
        b = wayPoints[Math.min(i + 1, ids.length - 1)];
      if (i)
        distances.push(distances[i - 1] + Math.hypot(p[0] - a[0], p[1] - a[1]));
      const joint =
        i === 0
          ? normal(p, b)
          : i === ids.length - 1
            ? normal(a, p)
            : miter(a, p, b);
      joints.push(joint);
      const crossing = crossings.get(key(...p));
      if (crossing && kind > crossing.kind)
        Object.assign(crossing, {
          kind,
          half: Math.max(half, [1, 2.15, 3.2, 4.6, 5.85][kind]),
          dx: joint[1],
          dz: -joint[0],
        });
      const junction = connections.get(ids[i])?.size > 2;
      if (junction || crossing || p[2] === 2) {
        const r = junction ? Math.max(5, half + 2.2) : crossing ? 2.25 : 2;
        interruptions.push([distances[i] - r, distances[i] + r]);
      }
    }
    for (let i = 1; stripes.length && i < ids.length; i++) {
      const a = wayPoints[i - 1],
        b = wayPoints[i],
        from = distances[i - 1],
        to = distances[i],
        len = to - from;
      if (len < 0.04) continue;
      let windows = [[from, to]];
      for (const [lo, hi] of interruptions)
        if (hi > from && lo < to)
          windows = windows.flatMap(([u, v]) =>
            [
              [u, Math.min(v, lo)],
              [Math.max(u, hi), v],
            ].filter(([x, y]) => y - x > 0.04),
          );
      const at = (s, offset) => {
        const k = (s - from) / len;
        return [
          a[0] +
            (b[0] - a[0]) * k +
            offset * T.MathUtils.lerp(joints[i - 1][0], joints[i][0], k),
          a[1] +
            (b[1] - a[1]) * k +
            offset * T.MathUtils.lerp(joints[i - 1][1], joints[i][1], k),
        ];
      };
      for (const [offset, width, dashed, isYellow] of stripes)
        for (const [u, v] of windows) {
          let start = u;
          while (start < v - 0.015) {
            const cycle = start % 9,
              step = dashed ? (cycle < 3 ? 3 - cycle : 9 - cycle) : 6,
              end = Math.min(v, start + Math.max(0.02, Math.min(6, step)));
            if (!dashed || cycle < 3)
              quad(
                at(start, offset - width / 2),
                at(start, offset + width / 2),
                at(end, offset + width / 2),
                at(end, offset - width / 2),
                isYellow ? yellow : white,
              );
            start = end;
          }
        }
    }
  });
  for (const { x, z, type, kind, half, dx, dz } of crossings.values()) {
    if (kind < 1) continue;
    const len = Math.hypot(dx, dz) || 1,
      tx = dx / len,
      tz = dz / len;
    if (type === "crossing_lines")
      for (const d of [-1.35, 1.35])
        rect(x + d * tx, z + d * tz, tx, tz, 0.145, half * 2, white);
    else
      for (let d = -half + 0.42; d < half - 0.19; d += 0.85)
        rect(x - d * tz, z + d * tx, tx, tz, 2.6, 0.42, white);
  }
  for (const c of controls?.items || []) {
    if (c.type === "yield") continue;
    const offset = c.oneWay ? 0 : c.width * 0.5;
    rect(c.x - c.dz * offset, c.z + c.dx * offset, c.dx, c.dz,
      0.34, c.width * (c.oneWay ? 2 : 1) - 0.32, white);
  }
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  illumination.shadeMaterial(mat);
  function build(quads) {
    const pos = [],
      col = [],
      indices = [];
    for (const [a, b, c, d, color] of quads) {
      const i = pos.length / 3;
      for (const [x, z] of [a, b, c, d]) {
        pos.push(x, ground(x, z) + 0.026, z);
        col.push(color.r, color.g, color.b);
      }
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  let lastX = Infinity,
    lastZ = Infinity,
    lastRange;
  return (eye, quality) => {
    const range =
      eye.y - ground(eye.x, eye.z) > 125 ? 0 : quality === "mobile" ? 160 : 275;
    if (range === lastRange && Math.hypot(eye.x - lastX, eye.z - lastZ) < 23)
      return;
    lastRange = range;
    lastX = eye.x;
    lastZ = eye.z;
    for (const item of cells.values()) {
      const distance = Math.hypot(eye.x - item.x, eye.z - item.z) - 114;
      if (range && distance < range) {
        item.mesh ??= build(item.quads);
        item.mesh.visible = true;
      } else if (item.mesh) {
        item.mesh.visible = false;
        if (distance > range + 300) {
          item.mesh.removeFromParent();
          item.mesh.geometry.dispose();
          item.mesh = null;
        }
      }
    }
  };
}
