import * as T from "three";
import { modeledGlass, modeledWall } from "./materials.js";
import { shaded } from "./landmarks/model.js";
import { tiles, wallFoot } from "./world.js";

// Building models fitted to street photographs, prepared by
// scripts/prepare-detailed-buildings.mjs. Everything on one 800 m tile shares
// a mesh per material, so a hundred buildings add only a few draw calls.
export function markDetailedBuildings(buildings, index) {
  for (const entry of index.buildings) {
    const building = buildings[entry[0]];
    if (!building || (building.n || "") !== entry[1] || building.customExterior) continue;
    building.detailed = entry;
    building.replacementShell = true;
  }
}

export function detailedBuildings(scene, data, raw, roofMaterials, ground) {
  if (!raw) return;
  const points = new Int16Array(raw), batches = new Map(), tint = new T.Color();
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  const n = new T.Vector3(), e = new T.Vector3(), corner = [a, b, c];
  const { kinds } = data.detailedIndex;
  function batch(tile, kind) {
    const key = tile + "|" + kind;
    if (!batches.has(key)) batches.set(key, { tile, kind, p: [], n: [], c: [], uv: [], cell: [] });
    return batches.get(key);
  }
  function vertex(g, p, uv, cell) {
    g.p.push(p.x, p.y, p.z);
    g.n.push(n.x, n.y, n.z);
    if (g.kind !== "roof") g.c.push(tint.r, tint.g, tint.b);
    if (g.kind !== "solid") g.uv.push(...uv);
    if (g.kind === "wall") g.cell.push(...cell);
  }
  const plain = [0, 0, 0, 0];
  for (const building of data.buildings) {
    if (!building.detailed) continue;
    const [, , ox, oz, base, wall, glass, groups] = building.detailed;
    const tile = tiles.findIndex((t) => Math.abs(ox - t.x) <= 400 && Math.abs(oz - t.z) <= 400);
    building.groundWalls = [];
    building.entranceWalls = [];
    building.elevations = [];
    for (const [k, colour, start, count] of groups) {
      const kind = kinds[k], g = batch(tile, kind === "bays" ? "wall" : kind);
      tint.set(colour || (kind === "glass" ? glass : wall));
      for (let i = start; i < start + count; i += 3) {
        const uv = [];
        for (let v = 0; v < 3; v++) {
          const at = (i + v) * 5;
          corner[v].set(ox + points[at] / 50, points[at + 1] / 50, oz + points[at + 2] / 50);
          uv.push([points[at + 3], points[at + 4]]);
        }
        n.subVectors(b, a).cross(e.subVectors(c, a));
        if (n.lengthSq() < 1e-10) continue;
        n.normalize();
        let cells;
        if (kind === "bays") {
          // Window bays keep their real width and storey height, so the
          // masonry courses stay to scale on every elevation.
          for (const q of uv) { q[0] /= 256; q[1] /= 256; }
          const [p, q] = [[0, 1], [1, 2], [2, 0]].reduce((best, pair) =>
            Math.abs(uv[pair[0]][0] - uv[pair[1]][0]) > Math.abs(uv[best[0]][0] - uv[best[1]][0]) ? pair : best);
          const [r, s] = [[0, 1], [1, 2], [2, 0]].reduce((best, pair) =>
            Math.abs(uv[pair[0]][1] - uv[pair[1]][1]) > Math.abs(uv[best[0]][1] - uv[best[1]][1]) ? pair : best);
          const du = Math.abs(uv[p][0] - uv[q][0]), dv = Math.abs(uv[r][1] - uv[s][1]);
          const bay = du > 0.02 ? Math.hypot(corner[p].x - corner[q].x, corner[p].z - corner[q].z) / du : 0;
          const storey = dv > 0.02 ? Math.abs(corner[r].y - corner[s].y) / dv : 0;
          const usable = bay > 1.2 && storey > 2;
          cells = uv.map((q) => (usable ? [q[0], q[1], bay, storey] : plain));
          uv.forEach((q, v) => { q[0] *= bay; q[1] = corner[v].y - base; });
        } else if (kind === "wall") uv.forEach((q, v) => { q[0] /= 100; q[1] = corner[v].y - base; });
        else if (kind === "glass") for (const q of uv) { q[0] /= 96; q[1] /= 1024; }
        else if (kind === "roof") uv.forEach((q, v) => {
          q[0] = (corner[v].x - tiles[tile].x + 400) / 800;
          q[1] = 1 - (corner[v].z - tiles[tile].z + 400) / 800;
        });
        for (let v = 0; v < 3; v++) vertex(g, corner[v], uv[v], cells?.[v] || plain);
        if (kind !== "wall" && kind !== "bays") continue;
        for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) {
          const [u, v] = [corner[p], corner[q]];
          const length = Math.hypot(v.x - u.x, v.z - u.z);
          if (Math.abs(u.y - v.y) > 0.06 || length < 0.05 || Math.max(u.y, v.y) > base + 0.7) continue;
          building.groundWalls.push([[u.x, u.z], [v.x, v.z]]);
          if (length >= 2.4) building.entranceWalls.push([[u.x, u.z], [v.x, v.z], Math.sign((v.z - u.z) * n.x - (v.x - u.x) * n.z)]);
          // Continue the wall into the lower side of a sloping site.
          const low = wallFoot(ground, u.x, u.z, v.x, v.z);
          if (low >= u.y) continue;
          const foot = [[u, u.y], [v, v.y], [v, low], [u, u.y], [v, low], [u, low]];
          if (length > 0) for (const [at, y] of foot) {
            e.set(at.x, y, at.z);
            vertex(g, e, [uv[at === u ? p : q][0], y - base], plain);
          }
        }
      }
    }
    // Rooftop pavilions on the simplified map outlines are lidar measurements.
    for (const [ring, top] of (building.surveyModel ? [] : building.t) || []) {
      const floor = building.r[0][0][2], walls = batch(tile, "wall"), roof = batch(tile, "roof");
      tint.set(wall);
      const add = (g, list, uvs) => {
        a.copy(list[0]); b.copy(list[1]); c.copy(list[2]);
        n.subVectors(b, a).cross(e.subVectors(c, a)).normalize();
        list.forEach((p, i) => vertex(g, p, uvs[i], plain));
      };
      const at = ([x, z], y) => new T.Vector3(x, y, z);
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l < 0.05) return;
        add(walls, [at(p, floor), at(q, floor), at(q, top)], [[0, floor - base], [l, floor - base], [l, top - base]]);
        add(walls, [at(p, floor), at(q, top), at(p, top)], [[0, floor - base], [l, top - base], [0, top - base]]);
      });
      const st = ([x, z]) => [(x - tiles[tile].x + 400) / 800, 1 - (z - tiles[tile].z + 400) / 800];
      for (const f of T.ShapeUtils.triangulateShape(ring.map(([x, z]) => new T.Vector2(x, -z)), []))
        add(roof, f.map((i) => at(ring[i], top)), f.map((i) => st(ring[i])));
    }
  }
  for (const g of batches.values()) {
    const geometry = new T.BufferGeometry();
    const set = (name, list, size) => list.length && geometry.setAttribute(name, new T.Float32BufferAttribute(list, size));
    set("position", g.p, 3);
    set("normal", g.n, 3);
    set("color", g.c, 3);
    set("uv", g.uv, 2);
    set("cell", g.cell, 4);
    geometry.computeBoundingSphere();
    const material = { roof: roofMaterials[g.tile], solid: shaded, glass: modeledGlass(), wall: modeledWall() }[g.kind];
    const mesh = new T.Mesh(geometry, material);
    mesh.name = "detailed-" + g.kind;
    mesh.receiveShadow = true;
    mesh.castShadow = g.kind !== "glass";
    scene.add(mesh);
  }
}
