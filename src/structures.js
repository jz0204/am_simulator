import * as T from "three";
import { facade } from "./materials.js";
import { tiles, wallFoot } from "./world.js";

// The source scene separates architectural faces but has no façade photography.
// Apply masonry to its elevations and the corresponding aerial tile to roof faces.
export function surveyedStructures(scene, data, raw, roofMaterials, ground) {
  const points = new Int16Array(raw),
    groups = new Map(),
    styles = new Map();
  const trim = new T.MeshLambertMaterial({
    color: "#b9b0a0",
    side: T.DoubleSide,
  });
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    u = new T.Vector3(),
    v = new T.Vector3();
  function tileFor(x, z) {
    const col = Math.floor(x / 800),
      row = Math.floor(z / 800);
    return tiles.findIndex(
      (t) => Math.floor(t.x / 800) === col && Math.floor(t.z / 800) === row,
    );
  }
  function batch(id, style) {
    const k = id + "|" + style;
    if (!groups.has(k)) groups.set(k, { id, style, pos: [], uv: [] });
    return groups.get(k);
  }
  function triangle(id, style, normal, y0) {
    const g = batch(id, style),
      tile = tiles[id],
      horiz = Math.hypot(normal.x, normal.z) || 1;
    for (const p of [a, b, c]) {
      g.pos.push(p.x, p.y, p.z);
      if (style === "roof")
        g.uv.push((p.x - tile.x + 400) / 800, 1 - (p.z - tile.z + 400) / 800);
      else
        g.uv.push(
          (normal.z * p.x - normal.x * p.z) / (horiz * 11),
          (p.y - y0) / 3.8,
        );
    }
  }
  for (const [index, x, z, start, count] of data.structureIndex.objects) {
    const building = data.buildings[index],
      id = tileFor(x, z);
    if (id < 0) continue;
    const floor = ground(x, z);
    building.entranceWalls = [];
    let base = Infinity;
    for (let i = start; i < start + count; i++)
      base = Math.min(base, points[3 * i + 1] * 0.05);
    function read(p, i) {
      p.set(
        x + points[3 * i] * 0.05,
        points[3 * i + 1] * 0.05,
        z + points[3 * i + 2] * 0.05,
      );
    }
    for (let i = start; i < start + count; i += 3) {
      read(a, i);
      read(b, i + 1);
      read(c, i + 2);
      const norm = u.subVectors(b, a).cross(v.subVectors(c, a)).normalize(),
        dy = Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y);
      const roof = norm.y > 0.6 && (a.y + b.y + c.y) / 3 > floor + 1.5;
      // Store the actual wall plane at door height. Survey roof overhangs can
      // extend several metres past the recessed ground-floor facade.
      if (Math.abs(norm.y) < 0.12 && dy > 1.4) {
        const doorLevel =
          ground((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3) + 1.45;
        if (
          Math.min(a.y, b.y, c.y) <= doorLevel &&
          Math.max(a.y, b.y, c.y) >= doorLevel
        ) {
          for (const [p, q] of [
            [a, b],
            [b, c],
            [c, a],
          ]) {
            if (
              Math.abs(p.y - q.y) > 0.25 ||
              Math.hypot(q.x - p.x, q.z - p.z) < 2.4
            )
              continue;
            const side = Math.sign((q.z - p.z) * norm.x - (q.x - p.x) * norm.z);
            building.entranceWalls.push([[p.x, p.z], [q.x, q.z], side]);
            break;
          }
        }
      }
      // Extend only near-grade bottom edges of vertical measured faces.
      if (!roof && Math.abs(norm.y) < 0.25 && dy > 1) {
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          if (Math.max(p.y, q.y) > base + 0.8 || Math.abs(p.y - q.y) > 0.35)
            continue;
          const low = wallFoot(ground, p.x, p.z, q.x, q.z);
          if (low >= Math.min(p.y, q.y)) continue;
          const g = batch(id, "trim");
          g.pos.push(
            p.x,
            p.y,
            p.z,
            q.x,
            q.y,
            q.z,
            q.x,
            low,
            q.z,
            p.x,
            p.y,
            p.z,
            q.x,
            low,
            q.z,
            p.x,
            low,
            p.z,
          );
          g.uv.push(0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0);
        }
      }
      triangle(
        id,
        roof
          ? "roof"
          : dy < 0.78 || Math.abs(norm.y) > 0.65
            ? "trim"
            : building.s,
        norm,
        floor,
      );
    }
  }
  for (const [low, high, rings] of data.detail.raised) {
    const id = tileFor(...rings[0][0]);
    if (id < 0) continue;
    const paths = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, -z))),
      flat = rings.flat();
    for (const tri of T.ShapeUtils.triangulateShape(paths[0], paths.slice(1))) {
      [a, b, c].forEach((p, i) => {
        const [x, z] = flat[tri[i]];
        p.set(x, high, z);
      });
      triangle(id, "roof", u.set(0, 1, 0), 0);
    }
    for (const r of rings)
      for (let i = 0; i < r.length; i++) {
        const [x, z] = r[i],
          [xx, zz] = r[(i + 1) % r.length];
        a.set(x, low, z);
        b.set(xx, low, zz);
        c.set(xx, high, zz);
        triangle(id, "trim", u.set(0, 0, 1), low);
        b.copy(c);
        c.set(x, high, z);
        triangle(id, "trim", u, low);
      }
  }
  for (const g of groups.values()) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(g.pos, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(g.uv, 2));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    if (g.style !== "roof" && g.style !== "trim" && !styles.has(g.style))
      styles.set(g.style, facade(g.style));
    const mesh = new T.Mesh(
      geometry,
      g.style === "roof"
        ? roofMaterials[g.id]
        : g.style === "trim"
          ? trim
          : styles.get(g.style),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
