// node scripts/prepare-roadside.mjs PATH_TO_TAMU_SURFACES/Streets.json
// Bake public road-control and AggieSpirit platform posts against the actual
// university pavement polygons plus mapped lanes, water and building shells.
import fs from "node:fs";
import { StreetNetwork } from "../src/mobility.js";
import { roadsidePost } from "../src/traffic-controls.js";

const root = new URL("../", import.meta.url);
const json = (file) => JSON.parse(fs.readFileSync(new URL(file, root)));
const area = json("public/data/area.json"),
  core = json("public/data/campus.json");
const detail = json("public/data/campus-detail.json");
const graph = new StreetNetwork({
  nodes: area.nodes.map(([x, z, c]) => [x / 10, z / 10, c || 0]),
  ways: area.ways,
  lanes: area.lanes,
  trafficRules: json("src/traffic-rules.json"),
});
const cells = new Map();
function index(rings) {
  if (!rings.length) return;
  const points = rings.flat(),
    xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs);
  const shape = { minX, maxX, minZ, maxZ, rings };
  for (let i = Math.floor(minX / 55); i <= Math.floor(maxX / 55); i++)
    for (let j = Math.floor(minZ / 55); j <= Math.floor(maxZ / 55); j++) {
      const key = i + "," + j;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(shape);
    }
}
for (const f of JSON.parse(fs.readFileSync(process.argv[2]))) {
  index(
    f.geometry.rings.map((r) => r.map(([x, y]) => [x - 754800, 3389800 - y])),
  );
}
for (const b of core.buildings) index(b.r);
for (const [, , , rings] of [...area.buildings, ...detail.buildings])
  index(rings);
for (const [kind, ring] of [...area.land, ...core.land])
  if (!kind) index([ring]);
function inside(x, z) {
  return (cells.get(Math.floor(x / 55) + "," + Math.floor(z / 55)) || []).some(
    (s) => {
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) return false;
      let inside = false;
      for (const r of s.rings)
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const a = r[i],
            b = r[j];
          if (
            a[1] > z !== b[1] > z &&
            x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
          )
            inside = !inside;
        }
      return inside;
    },
  );
}
const blocked = (x, z) =>
  [
    [0, 0],
    [0.45, 0],
    [-0.45, 0],
    [0, 0.45],
    [0, -0.45],
  ].some(([u, v]) => inside(x + u, z + v));
const supports = {},
  platforms = [];
const round = (n) => Math.round(n * 100) / 100;
for (const c of graph.controls.items) {
  const p = roadsidePost(graph, c.x, c.z, c.dx, c.dz, c.width, blocked);
  supports[c.id] = p?.map(round) ?? null;
}
for (const route of json("public/data/transit.json"))
  for (const [, x, z, i] of route.stops) {
    if (x < -4000 || z < -2400 || x > 2400 || z > 6400) continue;
    const line = route.line,
      anchor = line[i],
      ahead = line[i + 1] || anchor,
      behind = line[i - 1] || anchor;
    const bearing = Math.atan2(ahead[0] - behind[0], ahead[1] - behind[1]);
    const dx = Math.sin(bearing),
      dz = Math.cos(bearing);
    const nearest = graph
      .nearby(x, z, 26)
      .filter(({ e }) => e.kind && Math.abs(e.dx * dx + e.dz * dz) > 0.55)
      .sort((a, b) => a.d - b.d)[0];
    let p;
    if (nearest) {
      const e = nearest.e,
        t = Math.max(0, Math.min(e.len, (x - e.x) * e.dx + (z - e.z) * e.dz));
      const dir = e.dx * dx + e.dz * dz < 0 ? -1 : 1;
      p = roadsidePost(
        graph,
        e.x + t * e.dx,
        e.z + t * e.dz,
        dir * e.dx,
        dir * e.dz,
        e.halfWidth,
        blocked,
        [x, z],
      );
    } else p = roadsidePost(graph, ...anchor, dx, dz, 3.5, blocked, [x, z]);
    if (p && !platforms.some(([u, v]) => Math.hypot(p[0] - u, p[1] - v) < 3))
      platforms.push([...p.map(round), round(bearing)]);
  }
fs.writeFileSync(
  new URL("src/roadside-posts.json", root),
  JSON.stringify({ supports, platforms }) + "\n",
);
console.log(
  graph.controls.items.length,
  "approaches;",
  Object.values(supports).filter(Boolean).length,
  "safe supports;",
  platforms.length,
  "platforms",
);
