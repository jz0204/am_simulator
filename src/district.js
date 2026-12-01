import * as T from "three";
import { areaUV, tiles, wallFoot } from "./world.js";
import { facade } from "./materials.js";

function meshGeometry(vertices, uvs, indices) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  if (indices) g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function appendGround(id, subdivisions, ground, globalUV, p, uv, idx) {
  const { x, z } = tiles[id],
    base = p.length / 3,
    n = subdivisions + 1;
  for (let row = 0; row < n; row++)
    for (let col = 0; col < n; col++) {
      const u = col / subdivisions,
        v = row / subdivisions;
      const wx = x - 400 + 800 * u,
        wz = z - 400 + 800 * v;
      p.push(wx, ground(wx, wz), wz);
      if (globalUV) uv.push(...areaUV(wx, wz));
      else uv.push(u, 1 - v);
      if (col < subdivisions && row < subdivisions) {
        const a = base + row * n + col;
        idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
  // Skirts close the sub-metre seams where the fine and distant grids meet.
  const rim = [];
  for (let i = 0; i < n; i++) rim.push(base + i);
  for (let i = 1; i < n; i++) rim.push(base + i * n + n - 1);
  for (let i = n - 2; i >= 0; i--) rim.push(base + (n - 1) * n + i);
  for (let i = n - 2; i > 0; i--) rim.push(base + i * n);
  const bottom = p.length / 3;
  for (const v of rim) {
    p.push(p[v * 3], p[v * 3 + 1] - 5, p[v * 3 + 2]);
    uv.push(uv[v * 2], uv[v * 2 + 1]);
  }
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    idx.push(rim[i], rim[j], bottom + i, rim[j], bottom + j, bottom + i);
  }
}
export function districtTerrain(scene, ground, overview, materials) {
  const p = [],
    uv = [],
    idx = [],
    ranges = new Map(),
    near = new Map();
  for (let i = 16; i < tiles.length; i++) {
    const start = idx.length;
    appendGround(i, 8, ground, true, p, uv, idx);
    ranges.set(i, [start, idx.length]);
  }
  const original = new Uint16Array(idx),
    geom = meshGeometry(p, uv, new T.BufferAttribute(original.slice(), 1));
  geom.index.setUsage(T.DynamicDrawUsage);
  const mesh = new T.Mesh(geom, new T.MeshLambertMaterial({ map: overview }));
  scene.add(mesh);
  let previous = "";
  return (wanted) => {
    const local = wanted.filter((i) => i >= 16).sort((a, b) => a - b),
      key = local.join(",");
    if (key === previous) return;
    previous = key;
    for (const [i, m] of near)
      if (!local.includes(i)) {
        m.removeFromParent();
        m.geometry.dispose();
        near.delete(i);
      }
    for (const i of local)
      if (!near.has(i)) {
        const v = [],
          u = [],
          ids = [];
        appendGround(i, 50, ground, false, v, u, ids);
        const m = new T.Mesh(meshGeometry(v, u, ids), materials[i]);
        m.receiveShadow = true;
        scene.add(m);
        near.set(i, m);
      }
    let count = 0;
    for (const [i, [start, end]] of ranges)
      if (!near.has(i)) {
        geom.index.array.set(original.subarray(start, end), count);
        count += end - start;
      }
    geom.setDrawRange(0, count);
    geom.index.needsUpdate = true;
  };
}

export function districtBuildings(scene, buildings, ground, roofMaterials) {
  const cells = new Map(),
    facades = new Map(),
    indexByGrid = new Map();
  tiles.forEach(({ x, z }, i) =>
    indexByGrid.set(Math.floor(x / 800) + "," + Math.floor(z / 800), i),
  );
  for (const b of buildings) {
    const pts = b.r[0],
      x = pts.reduce((s, v) => s + v[0], 0) / pts.length,
      z = pts.reduce((s, v) => s + v[1], 0) / pts.length;
    const col = Math.floor(x / 800),
      row = Math.floor(z / 800),
      key = col + "," + row;
    if (!cells.has(key))
      cells.set(key, {
        x: (col + 0.5) * 800,
        z: (row + 0.5) * 800,
        id: indexByGrid.get(key),
        items: [],
        group: null,
      });
    cells.get(key).items.push(b);
  }
  function build(cell) {
    const group = new T.Group(),
      styles = new Map(),
      roof = [],
      roofUV = [];
    const tile = tiles[cell.id];
    if (!tile) return group;
    for (const b of cell.items) {
      if (!styles.has(b.s)) styles.set(b.s, { p: [], uv: [] });
      const batch = styles.get(b.s);
      for (const ring of b.r) {
        let offset = 0;
        for (let i = 0; i < ring.length; i++) {
          const [x, z, h] = ring[i],
            [xx, zz, hh] = ring[(i + 1) % ring.length],
            y = wallFoot(ground, x, z, xx, zz),
            yy = y;
          const a = offset / 11;
          offset += Math.hypot(x - xx, z - zz);
          const c = offset / 11;
          batch.p.push(
            x,
            y,
            z,
            xx,
            yy,
            zz,
            xx,
            hh,
            zz,
            x,
            y,
            z,
            xx,
            hh,
            zz,
            x,
            h,
            z,
          );
          batch.uv.push(
            a,
            0,
            c,
            0,
            c,
            (hh - yy) / 3.8,
            a,
            0,
            c,
            (hh - yy) / 3.8,
            a,
            (h - y) / 3.8,
          );
        }
      }
      const rings = b.r.map((r) => r.map(([x, z]) => new T.Vector2(x, -z)));
      const triangles = T.ShapeUtils.triangulateShape(rings[0], rings.slice(1)),
        verts = b.r.flat();
      for (const tri of triangles)
        for (const n of tri) {
          const [x, z, h] = verts[n];
          roof.push(x, h, z);
          roofUV.push((x - tile.x + 400) / 800, 1 - (z - tile.z + 400) / 800);
        }
    }
    for (const [style, batch] of styles) {
      if (!facades.has(style)) facades.set(style, facade(style));
      const m = new T.Mesh(meshGeometry(batch.p, batch.uv), facades.get(style));
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    const cap = new T.Mesh(meshGeometry(roof, roofUV), roofMaterials[cell.id]);
    cap.receiveShadow = true;
    group.add(cap);
    scene.add(group);
    return group;
  }
  let lastX = Infinity,
    lastZ = Infinity,
    lastFX = Infinity,
    lastFZ = Infinity,
    lastQuality;
  return (eye, focus, quality) => {
    if (
      quality === lastQuality &&
      Math.hypot(eye.x - lastX, eye.z - lastZ) < 170 &&
      Math.hypot(focus.x - lastFX, focus.z - lastFZ) < 170
    )
      return;
    lastX = eye.x;
    lastZ = eye.z;
    lastFX = focus.x;
    lastFZ = focus.z;
    lastQuality = quality;
    const range = quality === "mobile" ? 1050 : 1750;
    for (const c of cells.values()) {
      const d =
        Math.min(
          Math.hypot(eye.x - c.x, eye.z - c.z),
          Math.hypot(focus.x - c.x, focus.z - c.z),
        ) - 565;
      if (d < range) {
        c.group ??= build(c);
        c.group.visible = true;
      } else if (c.group) {
        c.group.visible = false;
        if (d > range + 900) {
          c.group.traverse((o) => o.geometry?.dispose());
          c.group.removeFromParent();
          c.group = null;
        }
      }
    }
  };
}
