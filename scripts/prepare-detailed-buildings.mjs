// node scripts/prepare-detailed-buildings.mjs PATH_TO_CAMPUS_SHOWCASE_RUN PATH_TO_COMPONENT_SITE
// Convert the campus digital twin's photo-based building models to the
// simulator frame. The first path holds main-meshes.json, details.json and
// campus.json. The second holds campus-review-index.json and its GLB files,
// which are read for wall colours only.
//
// Output: public/data/detailed-buildings.json and detailed-buildings.bin.gz.
// Vertices are five int16 values: x, y, z in 2 cm units and two coordinates
// whose meaning depends on the group kind (see `kinds`).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { ShapeUtils, Vector2, Vector3 } from "three";
import { facadePlanes } from "../src/facade-planes.js";
import { facadeStyle } from "../src/materials.js";

const [showcase, site] = process.argv.slice(2);
const root = new URL("../public/data/", import.meta.url);
const read = (file) => JSON.parse(fs.readFileSync(file));
const campus = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL("campus.json.gz", root))));
const outer = ["area", "campus-detail"].flatMap((name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(name + ".json.gz", root)))).buildings);
// Indices follow the loader, which appends the surrounding buildings.
const buildings = [...campus.buildings, ...outer.map(([n, s, h, r]) => ({ n, s, r: r.map((ring) => ring.map(([x, z]) => [x, z, h])) }))];
const survey = read(new URL("structure-mesh.json", root));
const surveyFile = fs.readFileSync(new URL("structure-mesh.bin", root));
const surveyPoints = new Int16Array(surveyFile.buffer, surveyFile.byteOffset, surveyFile.length / 2);
const surveyOf = new Map(survey.objects.map((o) => [o[0], o]));
const universityDrive = read(new URL("../src/university-drive.json", import.meta.url));
const twin = new Map(read(path.join(showcase, "campus.json")).buildings.map((b) => [b.id, b]));
const components = read(path.join(showcase, "main-meshes.json"));
const details = read(path.join(showcase, "details.json")).details;
const review = new Map(read(path.join(site, "campus-review-index.json")).map((e) => [e.id, e]));

// The simulator already has hand-built models of these landmarks.
const landmarks = new Set([
  "Kyle Field", "Reed Arena", "Cushing Memorial Library", "Rudder Tower", "Academic Building",
  "Jack K. Williams Administration Building", "Eller Oceanography and Meteorology Building",
  "Teague Building", "Animal Industries Building", "Blocker Building",
  "Zachry Engineering Education Complex",
  // Its component model has no parking decks, unlike the surveyed shell.
  "University Center Garage",
]);
const fronts = new Set(universityDrive.buildings.map((b) => b.index).filter((i) => i !== undefined));

export const kinds = ["wall", "bays", "glass", "roof", "solid"];
// wall: metres along the elevation; bays: window bays and storeys;
// glass: pane number plus position across it, and position up the pane.

const hex = (c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
function materialColours(id) {
  const entry = review.get(id), out = {};
  if (!entry?.glb || !components[id]) return out;
  const file = fs.readFileSync(path.join(site, entry.glb));
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  for (const m of gltf.materials || []) {
    const c = m.pbrMetallicRoughness?.baseColorFactor;
    if (c) out[m.name] = hex(c.slice(0, 3).map((v) => 255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
  }
  return out;
}
const toSim = ([X, Y, z]) => [X + 200, z, -150 - Y];
const inside = (r, x, z) => {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
  return odd;
};
function match(ring) {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  let best = { iou: 0 };
  buildings.forEach((b, index) => {
    const r = b.r[0];
    const bx = r.map((p) => p[0]), bz = r.map((p) => p[1]);
    const [a0, a1, c0, c1] = [Math.min(...bx), Math.max(...bx), Math.min(...bz), Math.max(...bz)];
    if (a0 > x1 || a1 < x0 || c0 > z1 || c1 < z0) return;
    const step = Math.max(0.7, Math.max(x1 - x0, z1 - z0) / 90);
    let both = 0, any = 0;
    for (let x = Math.min(x0, a0) + step / 2; x < Math.max(x1, a1); x += step)
      for (let z = Math.min(z0, c0) + step / 2; z < Math.max(z1, c1); z += step) {
        const p = inside(ring, x, z), q = inside(r, x, z);
        both += p && q; any += p || q;
      }
    if (both / any > best.iou) best = { iou: both / any, index };
  });
  return best;
}

function componentTriangles(id) {
  const m = components[id], out = [];
  for (let i = 0; i < m.mat.length; i++) {
    const p = [0, 1, 2].map((k) => toSim(m.pos.slice(9 * i + 3 * k, 9 * i + 3 * k + 3)));
    const uv = [0, 1, 2].map((k) => m.uv.slice(6 * i + 2 * k, 6 * i + 2 * k + 2));
    out.push({ p, uv, mat: m.mat[i], bays: m.flag[i] === 1, colour: m.mat[i].startsWith("part:") ? m.rgb[m.mat[i].slice(5)] : null });
  }
  return out;
}
const detailMaterial = { brick: "wall", glass: "glass", slot: "glass", roof: "roof" };
function detailTriangles(d) {
  const out = [];
  for (const piece of d.pieces)
    for (const part of piece.parts) {
      const mat = part.class === "window" ? "glass" : detailMaterial[part.material] || "solid";
      const colour = piece.palette[part.material] || [120, 122, 120];
      for (const rings of part.polygons) {
        const pts = rings.map((r) => r.map(([x, y, z]) => new Vector3(...toSim([x + d.offset[0], y + d.offset[1], z + d.offset[2] + piece.base_z]))));
        const n = new Vector3(), outer = pts[0];
        for (let i = 0; i < outer.length; i++) {
          const a = outer[i], b = outer[(i + 1) % outer.length];
          n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y);
        }
        if (n.length() < 1e-6) continue;
        n.normalize();
        if (n.y < 0 && part.class === "roof") n.negate();
        const u = Math.abs(n.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(n.z, 0, -n.x).normalize();
        u.addScaledVector(n, -u.dot(n)).normalize();
        const v = new Vector3().crossVectors(n, u);
        const flat = pts.map((r) => r.map((p) => new Vector2(p.dot(u), p.dot(v))));
        const all = pts.flat();
        for (const f of ShapeUtils.triangulateShape(flat[0].slice(), flat.slice(1).map((r) => r.slice()))) {
          const p = f.map((i) => all[i].toArray());
          const e = new Vector3().subVectors(all[f[1]], all[f[0]]).cross(new Vector3().subVectors(all[f[2]], all[f[0]]));
          if (e.length() < 1e-4) continue;
          if (e.dot(n) < 0) p.reverse();
          out.push({ p, uv: null, mat, colour, solid: mat === "solid" });
        }
      }
    }
  return out;
}

const normal = (p) => {
  const [a, b, c] = p;
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l, l / 2];
};
// Greatest roof area within a metre: the main eave of a flat-roofed block.
// Sample the surface seen from above, since the archived shells also hold
// floor plates and soffits.
function mainLevel(tris) {
  const top = new Map();
  for (const { p: [a, b, c] } of tris) {
    const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(area) < 0.05) continue;
    const xs = [a[0], b[0], c[0]], zs = [a[2], b[2], c[2]];
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++)
      for (let z = Math.ceil(Math.min(...zs)); z <= Math.max(...zs); z++) {
        const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area;
        const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
        if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
        const y = u * a[1] + v * b[1] + (1 - u - v) * c[1], key = x + "," + z;
        if (!(top.get(key) > y)) top.set(key, y);
      }
  }
  const heights = [...top.values()].sort((a, b) => a - b);
  let best = [0, 0];
  for (let i = 0, j = 0; i < heights.length; i++) {
    while (heights[i] - heights[j] > 1.6) j++;
    if (i - j + 1 > best[1]) best = [heights[(i + j) >> 1], i - j + 1];
  }
  return { y: best[0], share: heights.length ? best[1] / heights.length : 1 };
}
function surveyTriangles(index) {
  const [, x, z, start, count] = surveyOf.get(index), out = [];
  const style = facadeStyle(buildings[index]);
  const planes = facadePlanes(surveyPoints, start, count, style === "glass" ? 11 / 6 : 2.75);
  for (let i = start; i < start + count; i += 3) {
    const p = [0, 1, 2].map((k) => {
      const at = 3 * (i + k);
      return [x + surveyPoints[at] * 0.05, surveyPoints[at + 1] * 0.05, z + surveyPoints[at + 2] * 0.05];
    });
    if (normal(p)[3] < 0.002) continue;
    out.push({ p, plane: planes[(i - start) / 3], x, z });
  }
  return out;
}

// Repeat whole storeys rather than stretching the windows when the measured
// eave stands much higher than the model's assumed height.
function storeyMap(tris, base, height, target) {
  const ratio = target / height;
  const scale = (t) => ({ ...t, p: t.p.map(([x, y, z]) => [x, base + (y - base) * ratio, z]) });
  if (ratio <= 1.3) return { tris: tris.map(scale), storeys: 1 };
  let spans = [];
  const glass = tris.filter((t) => t.mat === "glass");
  const decks = tris.filter((t) => t.mat === "stone" && Math.abs(normal(t.p)[1]) > 0.9);
  for (const t of glass.length ? glass : decks) {
    const ys = t.p.map((p) => p[1]);
    spans.push(glass.length ? [Math.min(...ys), Math.max(...ys)] : [ys[0] - 0.35, ys[0] + 0.35]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  spans = spans.reduce((all, s) => {
    const last = all.at(-1);
    if (last && s[0] < last[1] - 0.02) last[1] = Math.max(last[1], s[1]);
    else all.push([...s]);
    return all;
  }, []);
  if (spans.length < 3) return { tris: tris.map(scale), storeys: 1 };
  const cuts = [base - 5];
  for (let i = 1; i < spans.length; i++) cuts.push((spans[i - 1][1] + spans[i][0]) / 2);
  cuts.push(base + height + 60);
  const n = spans.length, wanted = Math.max(n + 1, Math.round(target / Math.max(3.4, Math.min(4.3, height / n))));
  const order = [0];
  for (let i = 0; i < wanted - 2; i++) order.push(1 + (i % (n - 2)));
  order.push(n - 1);
  const low = (i) => (i ? cuts[i] : base), high = (i) => (i === n - 1 ? base + height : cuts[i + 1]);
  const k = target / order.reduce((s, i) => s + high(i) - low(i), 0);
  const out = [];
  let floor = base;
  for (const slab of order) {
    for (const t of tris) {
      let poly = t.p.map((p, i) => ({ p, uv: t.uv?.[i] || [0, 0] }));
      for (const [at, keep] of [[cuts[slab], 1], [cuts[slab + 1], -1]]) {
        const next = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          const da = (a.p[1] - at) * keep, db = (b.p[1] - at) * keep;
          if (da >= 0) next.push(a);
          if (da * db < 0) {
            const s = da / (da - db), mix = (u, v) => u.map((q, j) => q + (v[j] - q) * s);
            next.push({ p: mix(a.p, b.p), uv: mix(a.uv, b.uv) });
          }
        }
        poly = next;
      }
      for (let i = 2; i < poly.length; i++) {
        const three = [poly[0], poly[i - 1], poly[i]];
        out.push({ ...t, p: three.map(({ p: [x, y, z] }) => [x, floor + (y - low(slab)) * k, z]), uv: three.map((q) => q.uv) });
      }
    }
    floor += (high(slab) - low(slab)) * k;
  }
  return { tris: out, storeys: wanted / n };
}

function clusters(tris) {
  const parent = tris.map((_, i) => i), seen = new Map();
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  tris.forEach((t, i) => t.p.forEach((p) => {
    const key = p.map((v) => Math.round(v * 50)).join();
    if (seen.has(key)) parent[find(i)] = find(seen.get(key)); else seen.set(key, i);
  }));
  const groups = new Map();
  tris.forEach((t, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); });
  return [...groups.values()];
}
let paneSeed = 0;
const broadest = (group) => group.map((t) => normal(t.p)).reduce((a, b) => (b[3] > a[3] ? b : a));
// Number panes across each opening so the shader can vary rooms and blinds.
// Glass is modelled as a slab; only its outer face can be seen.
function glaze(tris, edges) {
  const out = [];
  for (const slab of clusters(tris)) {
    const middle = [0, 2].map((k) => slab.reduce((s, t) => s + t.p[0][k] + t.p[1][k] + t.p[2][k], 0) / slab.length / 3);
    const [e] = nearestEdge(edges, ...middle, broadest(slab));
    const front = e && slab.filter((t) => { const m = normal(t.p); return m[0] * e.nx + m[2] * e.nz > 0.7; });
    const group = front?.length ? front : slab;
    const n = broadest(group);
    const flat = Math.hypot(n[0], n[2]);
    const [tx, tz] = flat > 1e-3 ? [n[2] / flat, -n[0] / flat] : [1, 0];
    const all = group.flatMap((t) => t.p);
    const along = (p) => p[0] * tx + p[2] * tz;
    const us = all.map(along), ys = all.map((p) => p[1]);
    const u0 = Math.min(...us), width = Math.max(...us) - u0 || 1, y0 = Math.min(...ys), height = Math.max(...ys) - y0 || 1;
    const panes = Math.max(1, Math.min(120, Math.round(width / 1.55)));
    paneSeed = (paneSeed + 37) % 240;
    for (const t of group)
      out.push({ ...t, kind: "glass", uv: t.p.map((p) => [paneSeed + (0.002 + 0.996 * (along(p) - u0) / width) * panes, (p[1] - y0) / height]) });
  }
  return out;
}

function ringEdges(ring) {
  const signed = ring.reduce((s, [x, z], i) => { const q = ring[(i + 1) % ring.length]; return s + x * q[1] - q[0] * z; }, 0);
  const side = Math.sign(signed);
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    return { a, b, length, dx, dz, nx: dz * side, nz: -dx * side };
  }).filter((e) => e.length > 0.05);
}
function nearestEdge(edges, x, z, n) {
  let best, gap = Infinity;
  for (const e of edges) {
    if (n && Math.abs(e.nx * n[0] + e.nz * n[2]) < 0.8) continue;
    const t = Math.max(0, Math.min(e.length, (x - e.a[0]) * e.dx + (z - e.a[1]) * e.dz));
    const d = Math.hypot(e.a[0] + t * e.dx - x, e.a[1] + t * e.dz - z);
    if (d < gap) { gap = d; best = e; }
  }
  return [best, gap];
}

const chunks = [], index = [], report = [];
let vertices = 0;
function emit(sim, record, tris) {
  const groups = new Map();
  for (const t of tris) {
    const key = t.kind + "|" + (t.colour || "");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const [ox, oz] = record.at;
  const listed = [];
  for (const [key, list] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [kind, colour] = key.split("|");
    const data = new Int16Array(list.length * 15);
    let at = 0;
    const scale = { wall: [100, 100], bays: [256, 256], glass: [96, 1024], roof: [1, 1], solid: [1, 1] }[kind];
    for (const t of list)
      for (let i = 0; i < 3; i++) {
        const [x, y, z] = t.p[i], [u, v] = t.uv?.[i] || [0, 0];
        for (const q of [(x - ox) * 50, y * 50, (z - oz) * 50, u * scale[0], v * scale[1]]) {
          const r = Math.round(q);
          if (Math.abs(r) > 32767) throw Error(`${record.name}: ${kind} value ${q} does not fit`);
          data[at++] = r;
        }
      }
    chunks.push(Buffer.from(data.buffer));
    listed.push([kinds.indexOf(kind), colour, vertices, list.length * 3]);
    vertices += list.length * 3;
  }
  index.push([sim, record.name, ox, oz, +record.base.toFixed(2), record.wall, record.glass, listed]);
}

function convert(id, source, record) {
  const ring = record.polys[0][0].map(([X, Y]) => [X + 200, -150 - Y]);
  const { index: sim, iou } = match(ring);
  const building = buildings[sim];
  if (!building || iou < 0.9) return report.push(["unmatched", id, record.name, iou]);
  if (landmarks.has(building.n) || fronts.has(sim)) return report.push(["kept landmark", id, building.n || "-"]);
  const colours = materialColours(id), detail = source.pieces && source;
  const wall = colours.wall || hex(detail.pieces[0].palette.brick);
  const glass = colours.glass || (detail ? hex(detail.pieces[0].palette.glass) : "#30404a");
  let model = detail ? detailTriangles(detail) : componentTriangles(id);
  const base = record.z, surveyed = surveyOf.has(sim) ? surveyTriangles(sim) : null;
  const roof = model.filter((t) => t.mat === "roof"), own = mainLevel(roof.length ? roof : model), measured = surveyed ? mainLevel(surveyed) : { y: building.r[0][0][2], share: 1 };
  const garage = /Garage/.test(building.n);
  const layered = surveyed && !garage && measured.share < 0.735;
  const edges = record.polys.flatMap((poly) => poly.flatMap((r) => ringEdges(r.map(([X, Y]) => [X + 200, -150 - Y]))));
  const height = own.y - base, target = measured.y - base;
  const colourOf = (t) => t.colour ? hex(t.colour) : colours[t.mat] || { trim: "#c9bea6", band: "#c9bea6", stone: "#b3aa98", metal: "#b9bab4", door: "#3d3026" }[t.mat] || wall;
  const out = [];

  function place(tris, storeys) {
    // Perimeter columns stop under the top deck.
    if (garage) tris = tris.map((t) => (t.mat === "stone" ? { ...t, p: t.p.map(([x, y, z]) => [x, Math.min(y, measured.y), z]) } : t));
    out.push(...glaze(tris.filter((t) => t.mat === "glass"), edges));
    for (const t of tris) {
      if (t.mat === "glass") continue;
      const n = normal(t.p);
      if (n[3] < 0.0004) continue;
      if (t.mat === "roof" || (garage && t.mat === "stone" && n[1] > 0.9 && t.p.every((p) => p[1] > measured.y - 0.6))) out.push({ ...t, kind: "roof", uv: null, colour: "" });
      else if (t.mat === "wall" && Math.abs(n[1]) < 0.3) {
        if (t.bays) out.push({ ...t, kind: "bays", colour: "", uv: t.uv.map(([u, v]) => [u, v * storeys]) });
        else {
          const c = [0, 2].map((k) => (t.p[0][k] + t.p[1][k] + t.p[2][k]) / 3);
          const [e] = nearestEdge(edges, ...c, n);
          const [dx, dz, ax, az] = e ? [e.dx, e.dz, ...e.a] : [n[2], -n[0], 0, 0];
          out.push({ ...t, kind: "wall", colour: "", uv: t.p.map((p) => [(((p[0] - ax) * dx + (p[2] - az) * dz) % 290), 0]) });
        }
      } else if (t.mat === "wall" && !detail && n[1] > 0.6) out.push({ ...t, kind: "roof", uv: null, colour: "" });
      else out.push({ ...t, kind: "solid", uv: null, colour: colourOf(t) });
    }
  }
  function shell(tris, plain) {
    const floor = base;
    for (const t of tris) {
      const n = normal(t.p), y = (t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3;
      if (n[1] > 0.6 && y > floor + 1.5) out.push({ p: t.p, kind: "roof", colour: "" });
      else if (Math.abs(n[1]) < 0.3) {
        const { plane } = t, tangent = plane || { tx: n[2], tz: -n[0], origin: 0, scale: 1 };
        const l = Math.hypot(tangent.tx, tangent.tz) || 1;
        const s = t.p.map((p) => ((p[0] - t.x) * tangent.tx + (p[2] - t.z) * tangent.tz) / l - (tangent.origin || 0));
        if (plane?.glazed && !plain(plane)) out.push({ p: t.p, kind: "bays", colour: "", uv: t.p.map((p, i) => [(s[i] * plane.scale) / 2.75, (p[1] - floor) / 3.8]) });
        else out.push({ p: t.p, kind: "wall", colour: "", uv: s.map((v) => [v % 290, 0]) });
      } else out.push({ p: t.p, kind: "solid", colour: "#a79f90" });
    }
  }

  let fitted = 0;
  if (!layered) {
    const mapped = storeyMap(model, base, height, target);
    place(mapped.tris, mapped.storeys);
    // Keep the measured stair towers and plant rooms above the main eave.
    if (surveyed) shell(surveyed.filter((t) => Math.max(...t.p.map((p) => p[1])) > measured.y + 1.1 && !(normal(t.p)[1] > 0.6 && Math.max(...t.p.map((p) => p[1])) < measured.y + 1.4)), () => true);
  } else {
    // Project photographed openings onto the measured, stepped elevations.
    const walls = surveyed.filter((t) => Math.abs(normal(t.p)[1]) < 0.2).map((t) => ({ ...t, n: normal(t.p) }));
    function hit(x, y, z, e, reach = 5) {
      let best;
      for (const t of walls) {
        const facing = t.n[0] * e.nx + t.n[2] * e.nz;
        if (Math.abs(facing) < 0.9) continue;
        const [a, b, c] = t.p;
        const s = ((a[0] - x) * t.n[0] + (a[1] - y) * t.n[1] + (a[2] - z) * t.n[2]) / facing;
        if (Math.abs(s) > reach || (best && s < best.s)) continue;
        const q = [x + e.nx * s, y, z + e.nz * s];
        const area = (p, r) => (r[0] - p[0]) * (q[1] - p[1]) * t.n[2] - (r[2] - p[2]) * (q[1] - p[1]) * t.n[0]
          + (r[2] - p[2]) * 0 + ((r[1] - p[1]) * (q[2] - p[2]) - (r[2] - p[2]) * (q[1] - p[1])) * 0
          - ((r[1] - p[1]) * ((q[0] - p[0]) * t.n[2] - (q[2] - p[2]) * t.n[0]));
        const [u, v, w] = [area(a, b), area(b, c), area(c, a)];
        if ((u < -0.02 || v < -0.02 || w < -0.02) && (u > 0.02 || v > 0.02 || w > 0.02)) continue;
        best = { s, plane: t.plane };
      }
      return best;
    }
    const covered = new Set(), eaves = new Map();
    const eave = (e) => {
      if (!eaves.has(e)) {
        let top = 0;
        for (let y = base + 1.2; y < base + 62; y += 0.6)
          if (hit((e.a[0] + e.b[0]) / 2, y, (e.a[1] + e.b[1]) / 2, e)) top = y + 0.3;
          else if (top && y > top + 4) break;
        eaves.set(e, top);
      }
      return eaves.get(e);
    };
    const openings = [];
    for (const group of clusters(model.filter((t) => ["glass", "door"].includes(t.mat)))) {
      const all = group.flatMap((t) => t.p), mid = [0, 1, 2].map((k) => (Math.min(...all.map((p) => p[k])) + Math.max(...all.map((p) => p[k]))) / 2);
      const [e, gap] = nearestEdge(edges, mid[0], mid[2], broadest(group));
      if (!e || gap > 1.5) continue;
      const top = eave(e);
      if (!top) continue;
      const k = (top - base) / height, y = base + (mid[1] - base) * k, found = hit(mid[0], y, mid[2], e);
      if (!found) continue;
      covered.add(found.plane);
      const shift = found.s + 0.04, us = all.map((p) => (p[0] - e.a[0]) * e.dx + (p[2] - e.a[1]) * e.dz);
      const at = (u, v, out) => [e.a[0] + e.dx * u + e.nx * out, v, e.a[1] + e.dz * u + e.nz * out];
      // Recompute the depth on this elevation from the opening's centre.
      const depth = (mid[0] - e.a[0]) * e.nx + (mid[2] - e.a[1]) * e.nz + shift;
      openings.push({ mat: group[0].mat, u0: Math.min(...us), u1: Math.max(...us), y0: base + (Math.min(...all.map((p) => p[1])) - base) * k, y1: base + (Math.max(...all.map((p) => p[1])) - base) * k, depth, at });
      fitted++;
    }
    shell(surveyed, (plane) => covered.has(plane));
    const pane = [];
    for (const { mat, u0, u1, y0, y1, depth, at } of openings) {
      const quad = (a, b, c, d, extra) => pane.push({ p: [a, b, c], ...extra }, { p: [a, c, d], ...extra });
      const face = (list) => { const n = normal(list.slice(0, 3)); const o = at(0, 0, 1), q = at(0, 0, 0); return n[0] * (o[0] - q[0]) + n[2] * (o[2] - q[2]) > 0 ? list : [...list].reverse(); };
      quad(...face([at(u0, y0, depth), at(u1, y0, depth), at(u1, y1, depth), at(u0, y1, depth)]), { mat, kind: mat === "glass" ? "glass" : "solid", colour: mat === "glass" ? "" : colours.door });
      // A shallow masonry surround returns to the surveyed wall.
      const w = 0.11, out = depth + 0.09, back = depth - 0.05;
      for (const [a0, b0, a1, b1] of [[u0 - w, y0 - w, u1 + w, y0], [u0 - w, y1, u1 + w, y1 + w], [u0 - w, y0, u0, y1], [u1, y0, u1 + w, y1]]) {
        const extra = { mat: "trim", kind: "solid", colour: colours.trim || "#c5b99f" };
        quad(...face([at(a0, b0, out), at(a1, b0, out), at(a1, b1, out), at(a0, b1, out)]), extra);
        quad(at(a0, b1, back), at(a0, b1, out), at(a1, b1, out), at(a1, b1, back), extra);
        quad(at(a0, b0, back), at(a1, b0, back), at(a1, b0, out), at(a0, b0, out), extra);
      }
    }
    out.push(...glaze(pane.filter((t) => t.kind === "glass"), edges), ...pane.filter((t) => t.kind !== "glass"));
    // Canopies, steps and roof plant keep their mapped position.
    place(model.filter((t) => (t.mat.startsWith("part:") || t.mat === "metal" || t.mat === "stone") && !detail).map((t) => ({ ...t, p: t.p.map(([x, y, z]) => [x, base + ((y - base) * target) / height, z]) })), 1);
  }
  const at = [Math.round(ring.reduce((s, p) => s + p[0], 0) / ring.length), Math.round(ring.reduce((s, p) => s + p[1], 0) / ring.length)];
  emit(sim, { name: building.n || "", at, base, wall, glass }, out);
  report.push([layered ? "fitted" : "model", building.n || "-", "iou " + iou.toFixed(2), `h ${height.toFixed(1)}>${target.toFixed(1)}`, out.length + " tris", layered ? fitted + " openings" : ""]);
}

for (const d of details) convert(d.id, d, twin.get(d.id));
for (const id of Object.keys(components)) convert(id, components[id], twin.get(id));
index.sort((a, b) => a[0] - b[0]);
fs.writeFileSync(new URL("detailed-buildings.json", root), JSON.stringify({ kinds, vertices, buildings: index }));
fs.writeFileSync(new URL("detailed-buildings.bin.gz", root), zlib.gzipSync(Buffer.concat(chunks), { level: 9 }));
for (const row of report.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(row.join(" | "));
console.log(index.length, "buildings,", vertices / 3, "triangles");
