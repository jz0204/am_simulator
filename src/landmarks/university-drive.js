import * as T from "three";
import { facade, painted } from "../materials.js";
import { wallFoot } from "../world.js";
import { shaded } from "./model.js";

const CELL = 112;
const colors = new Map();
const signColors = ["#694039", "#2c4e49", "#394653", "#67553e", "#733245"];
const roofs = ["#aaa69a", "#9c978c", "#8b8d87", "#aaa79d"];
function color(value) {
  if (!colors.has(value)) colors.set(value, new T.Color(value));
  return colors.get(value);
}

function shopColor(label, index) {
  const colorsByName = [
    [/Starbucks|Subway|Wingstop/i, "#1e5e43"],
    [/Chipotle|Chicken|Fuego|Mexican|Tex Mex/i, "#733d2d"],
    [/Insomnia|FedEx/i, "#513359"],
    [/Schlotzsky|Freebirds|Chimy/i, "#366051"],
    [/Jimmy John's|Denny's|U-Haul/i, "#913d31"],
    [/Dutch Bros|Rodeway/i, "#335779"],
  ];
  return (
    colorsByName.find(([pattern]) => pattern.test(label))?.[1] ||
    signColors[index % signColors.length]
  );
}

function signAtlas(buildings) {
  const entries = [...new Set(buildings.map((b) => b.frontage.label).filter(Boolean))];
  if (!entries.length) return { slots: new Map() };
  const cols = 4,
    rows = Math.ceil(entries.length / cols);
  const slots = new Map(entries.map((name, i) => [name, i]));
  const map = painted(cols * 512, rows * 80, (ctx) => {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    entries.forEach((name, i) => {
      const x = (i % cols) * 512,
        y = Math.floor(i / cols) * 80;
      ctx.fillStyle = shopColor(name, i);
      ctx.fillRect(x, y, 512, 80);
      ctx.strokeStyle = "#d1bd98";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 6, y + 6, 500, 68);
      ctx.fillStyle = "#fff4d9";
      ctx.font = i % 3 ? "bold 42px Georgia, serif" : "600 38px Arial, sans-serif";
      ctx.fillText(name, x + 256, y + 42, 472);
    });
  });
  return {
    slots,
    cols,
    rows,
    material: new T.MeshLambertMaterial({ map, side: T.DoubleSide }),
  };
}

// Each block shares a buffer per material. Keep optional street-level relief
// at the tail so the existing landmark LOD can drop it in one draw-range change.
function triangle(cell, material, vertices, indices, tone, uv, detail) {
  if (!cell.parts.has(material))
    cell.parts.set(material, [
      { p: [], c: [], uv: [] },
      { p: [], c: [], uv: [] },
    ]);
  const batch = cell.parts.get(material)[Number(detail)];
  const tint = material === shaded ? color(tone) : null;
  for (const i of indices) {
    const [x, y, z] = vertices[i];
    batch.p.push(x - cell.x, y, z - cell.z);
    if (tint) batch.c.push(tint.r, tint.g, tint.b);
    if (uv) batch.uv.push(...uv[i]);
  }
}
const quad = [0, 1, 2, 0, 2, 3];

function simplify(ring) {
  // Many sampled outlines contain several nearly collinear vertices per bay.
  // Keep actual corners and changes in roof elevation.
  const clean = ring.filter((a, i) => {
    const b = ring[(i + ring.length - 1) % ring.length];
    return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.015;
  });
  const simple = clean.filter((b, i) => {
    const a = clean[(i + clean.length - 1) % clean.length],
      c = clean[(i + 1) % clean.length];
    const span = Math.hypot(c[0] - a[0], c[1] - a[1]);
    return (
      Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > span * 0.065 ||
      Math.abs(b[2] - a[2]) > 0.15 ||
      Math.abs(c[2] - b[2]) > 0.15
    );
  });
  return simple.length >= 3 ? simple : clean;
}

function facesFor(ring, hole) {
  const area = ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return s + a[0] * b[1] - a[1] * b[0];
  }, 0);
  return ring.map((start, i) => {
    let a = start,
      b = ring[(i + 1) % ring.length];
    if (area > 0 !== hole) [a, b] = [b, a];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / length,
      tz = (b[1] - a[1]) / length;
    const x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2;
    return { a, b, x, z, length, tx, tz, nx: -tz, nz: tx };
  });
}
function vertex(w, u, y, d = 0) {
  return [w.x + u * w.tx + d * w.nx, y, w.z + u * w.tz + d * w.nz];
}
function panel(cell, w, u, y, width, height, d, mat, tone, uv, detail = false) {
  const lo = u - width / 2,
    hi = u + width / 2;
  triangle(
    cell,
    mat,
    [
      vertex(w, lo, y, d),
      vertex(w, hi, y, d),
      vertex(w, hi, y + height, d),
      vertex(w, lo, y + height, d),
    ],
    quad,
    tone,
    uv,
    detail,
  );
}
// Fold a projection around its sides and underside so the awning, sills and
// cornice have real depth in raking light.
function ledge(cell, w, u, y, width, h, depth, tone, detail = false) {
  const lo = u - width / 2,
    hi = u + width / 2;
  const p = [
    vertex(w, lo, y),
    vertex(w, hi, y),
    vertex(w, hi, y + h),
    vertex(w, lo, y + h),
    vertex(w, lo, y, depth),
    vertex(w, hi, y, depth),
    vertex(w, hi, y + h, depth),
    vertex(w, lo, y + h, depth),
  ];
  triangle(
    cell,
    shaded,
    p,
    [4, 5, 6, 4, 6, 7, 7, 6, 2, 7, 2, 3, 0, 1, 5, 0, 5, 4, 0, 4, 7, 0, 7, 3, 5, 1, 2, 5, 2, 6],
    tone,
    null,
    detail,
  );
}
function roof(cell, rings, tone) {
  const vertices = rings.flat();
  const outlines = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, -z)));
  const indices = T.ShapeUtils.triangulateShape(outlines[0], outlines.slice(1)).flat();
  const top = vertices.map(([x, z, y]) => [x, y + 0.13, z]);
  triangle(cell, shaded, top, indices, tone, null, false);
  return indices;
}

function glazing(cell, w, at, y, width, height, bays) {
  panel(cell, w, at, y, width, height, 0.075, shaded, "#404647");
  const mt = facade("glass"),
    repeat = Math.max(1, bays) / 6;
  panel(cell, w, at, y + 0.095, width - 0.15, height - 0.19, 0.09, mt, null, [
    [0, 0.19],
    [repeat, 0.19],
    [repeat, 0.85],
    [0, 0.85],
  ]);
  ledge(cell, w, at, y - 0.065, width + 0.16, 0.1, 0.18, "#978d7b", true);
}
function entry(cell, w, y, head, kind, accent, atlas, label) {
  const h = Math.min(2.85, head - y - 0.12);
  if (h < 1.65) return;
  const width = Math.min(2.35, w.length * 0.5);
  glazing(cell, w, 0, y, width, h, 2);
  ledge(cell, w, 0, y, width * 0.022, h, 0.11, "#474a49", true);
  ledge(cell, w, 0.16, y + 0.86, 0.035, 0.38, 0.17, "#c8c4ac", true);
  const span = Math.min(w.length * 0.93, kind === "shop" ? 13 : 6.3);
  const canopy = kind === "shop" || kind === "hotel" ? accent : "#b6aa96";
  ledge(cell, w, 0, head - 0.06, span, 0.23, kind === "shop" ? 1.15 : 0.76, canopy);
  if (
    kind === "shop" &&
    /caf[eé]|coffee|icehouse|grill|bar|cajun|chicken|taco|cookie|wing/i.test(label)
  ) {
    const divisions = Math.max(3, Math.round(span / 0.52));
    for (let i = 0; i < divisions; i++) {
      const lo = (i * span) / divisions - span / 2,
        hi = ((i + 1) * span) / divisions - span / 2;
      const tone = i % 2 ? accent : "#caba99";
      triangle(
        cell,
        shaded,
        [
          vertex(w, lo, head + 0.41, 0.01),
          vertex(w, hi, head + 0.41, 0.01),
          vertex(w, hi, head + 0.02, 1.22),
          vertex(w, lo, head + 0.02, 1.22),
        ],
        quad,
        tone,
        null,
        false,
      );
      panel(cell, w, (lo + hi) / 2, head - 0.14, hi - lo, 0.16, 1.22, shaded, tone);
    }
  }
  if (kind === "church" && /church/i.test(label)) {
    const radius = Math.min(w.length * 0.31, 2.15);
    for (let i = 0; i < 13; i++) {
      const left = (i * Math.PI) / 13,
        right = ((i + 1) * Math.PI) / 13 - 0.012;
      const voussoir = (angle, r) =>
        vertex(w, r * Math.cos(angle), head + 0.16 + 0.5 * r * Math.sin(angle), 0.24);
      triangle(
        cell,
        shaded,
        [
          voussoir(left, radius),
          voussoir(right, radius),
          voussoir(right, radius + 0.22),
          voussoir(left, radius + 0.22),
        ],
        quad,
        "#d2c7aa",
        null,
        true,
      );
    }
  }
  const slot = atlas.slots.get(label);
  if (slot === undefined) return;
  const row = Math.floor(slot / atlas.cols),
    col = slot % atlas.cols;
  const a = (col + 0.007) / atlas.cols,
    b = (col + 0.993) / atlas.cols;
  const t = 1 - (row + 0.018) / atlas.rows,
    s = 1 - (row + 0.982) / atlas.rows;
  const plate = Math.min(span - 0.16, Math.max(2.5, label.length * 0.39)),
    height = Math.min(0.85, plate * 0.2);
  const bottom = head + 0.12;
  ledge(cell, w, 0, bottom - 0.035, plate + 0.1, height + 0.07, 0.17, "#494944");
  panel(cell, w, 0, bottom, plate, height, 0.181, atlas.material, null, [
    [a, s],
    [b, s],
    [b, t],
    [a, t],
  ]);
}

// Split individual roof triangles at the ridge. This fits L-shaped houses and
// leaves courtyards open, while taking the eave heights from the mapped shell.
function gabledRoof(cell, rings, walls, tone, rise) {
  const ridge = walls.reduce((best, w) => (w.length > best.length ? w : best), walls[0]);
  const offset = ([x, z]) => x * ridge.nx + z * ridge.nz;
  const offsets = rings[0].map(offset);
  const min = Math.min(...offsets),
    max = Math.max(...offsets),
    mid = (min + max) / 2;
  const lift = (v) => rise * Math.max(0, 1 - Math.abs(v - mid) / Math.max(0.1, (max - min) / 2));
  const above = (p) => [p[0], p[2] + 0.14 + lift(offset(p)), p[1]];
  function crossing(a, b) {
    const f = (mid - offset(a)) / (offset(b) - offset(a));
    return a.map((val, i) => val + (b[i] - val) * f);
  }
  const outline = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, -z)));
  const points = rings.flat();
  for (const indices of T.ShapeUtils.triangulateShape(outline[0], outline.slice(1))) {
    const face = indices.map((i) => points[i]);
    for (const half of [-1, 1]) {
      const clipped = [];
      for (let i = 0; i < 3; i++) {
        const a = face[i],
          b = face[(i + 1) % 3],
          da = (offset(a) - mid) * half,
          db = (offset(b) - mid) * half;
        if (da >= 0) clipped.push(a);
        if (da * db < 0) clipped.push(crossing(a, b));
      }
      if (clipped.length < 3) continue;
      triangle(
        cell,
        shaded,
        clipped.map(above),
        clipped.length === 4 ? quad : [0, 1, 2],
        tone,
        null,
        false,
      );
    }
  }
  for (const w of walls) {
    const corners = [w.a];
    if ((offset(w.a) - mid) * (offset(w.b) - mid) < 0) corners.push(crossing(w.a, w.b));
    corners.push(w.b);
    for (let i = 1; i < corners.length; i++) {
      const a = corners[i - 1],
        b = corners[i];
      triangle(
        cell,
        shaded,
        [[a[0], a[2], a[1]], [b[0], b[2], b[1]], above(b), above(a)],
        quad,
        "#bcaf96",
        null,
        false,
      );
    }
  }
}

function house(cell, rings, walls, front, ground, seed) {
  gabledRoof(cell, rings, walls, ["#686358", "#74675c", "#5b615f"][seed % 3], 1.4);
  const plaster = ["#d1c1a7", "#baa48a", "#c7c9b8"][seed % 3];
  for (const w of walls) {
    const foot = wallFoot(ground, w.a[0], w.a[1], w.b[0], w.b[1]),
      level = ground(w.x, w.z);
    const top = Math.min(w.a[2], w.b[2]);
    const corners = [
      vertex(w, -w.length / 2, foot),
      vertex(w, w.length / 2, foot),
      vertex(w, w.length / 2, w.b[2] + 0.14),
      vertex(w, -w.length / 2, w.a[2] + 0.14),
    ];
    triangle(cell, shaded, corners, quad, plaster, null, false);
    if (w.length < 2.8) continue;
    ledge(cell, w, 0, top - 0.06, w.length, 0.12, 0.22, "#e4dbc9");
    const door = w === front,
      floors = Math.max(1, Math.floor((top - level) / 2.8));
    for (let f = 0; f < floors; f++) {
      const y = level + 0.72 + f * 2.85,
        height = Math.min(1.4, top - y - 0.3);
      if (height < 0.55) continue;
      const bays = Math.max(1, Math.floor(w.length / 3));
      for (let j = 0; j < bays; j++) {
        const at = ((j + 0.5) * w.length) / bays - w.length / 2;
        if (door && f === 0 && Math.abs(at) < 1.45) continue;
        glazing(cell, w, at, y, 1.2, height, 2);
        ledge(cell, w, at - 0.71, y, 0.17, height, 0.13, "#646d63", true);
        ledge(cell, w, at + 0.71, y, 0.17, height, 0.13, "#646d63", true);
      }
    }
    if (door) {
      const h = Math.min(2.05, top - level - 0.2);
      if (h > 1.55) {
        panel(cell, w, 0, level, 1.0, h, 0.06, shaded, "#605349");
        panel(cell, w, 0, level + 1.02, 0.67, 0.71, 0.09, shaded, "#849b98");
        ledge(cell, w, 0, level + h + 0.05, 1.73, 0.17, 0.64, "#a0947e");
      }
    }
  }
}

function parkingDeck(cell, rings, walls, ground, tone) {
  roof(cell, rings, tone);
  for (const w of walls) {
    const foot = wallFoot(ground, w.a[0], w.a[1], w.b[0], w.b[1]);
    const height = Math.min(w.a[2], w.b[2]) - foot;
    if (height <= 0.1) continue;
    const decks = Math.max(1, Math.round(height / 3.12)),
      floor = height / decks;
    // Recessed dark decks behind broad horizontal spandrels, with concrete
    // piers continuous through the full height.
    panel(cell, w, 0, foot, w.length, height, 0, shaded, "#464b49");
    for (let i = 0; i < decks; i++) {
      const y = foot + floor * i;
      ledge(cell, w, 0, y, w.length, Math.min(1.21, floor * 0.43), 0.15, "#b2ae9e");
      ledge(cell, w, 0, y + Math.min(1.21, floor * 0.43), w.length, 0.075, 0.19, "#d8d0bb", true);
    }
    const bays = Math.max(1, Math.round(w.length / 6.5));
    for (let j = 0; j < bays; j++) {
      const at = ((j + 0.035) * w.length) / bays - w.length / 2;
      ledge(cell, w, at, foot, Math.min(w.length, 0.6), height, 0.21, "#bbb9ae");
    }
    ledge(cell, w, 0, foot + height, w.length, 0.29, 0.18, "#d4cbbc");
  }
}

// Recorded towers share the podium roof datum. Their windows continue through
// tall upper volumes; low mechanical penthouses use solid service elevations.
function upperVolume(cell, ring, bottom, height, kind, style, base, roofTone) {
  roof(cell, [ring], roofTone);
  const rise = height - bottom,
    storeys = Math.max(1, Math.round(rise / 3.35));
  for (const w of facesFor(ring, false)) {
    if (rise < 2.6) {
      panel(cell, w, 0, bottom, w.length, rise + 0.12, 0, shaded, "#969b94");
    } else {
      const repeat = w.length / (style === "glass" ? 12.5 : 10.4);
      panel(cell, w, 0, bottom, w.length, rise + 0.12, 0, facade(style), null, [
        [0, 0],
        [repeat, 0],
        [repeat, storeys],
        [0, storeys],
      ]);
      if (w.length >= 4) {
        // Vertical runners break the longer banks of apartment or office windows.
        const banks = Math.max(1, Math.round(w.length / (kind === "housing" ? 10 : 14)));
        for (let j = 0; j < banks; j++) {
          const at = ((j + 0.045) * w.length) / banks - w.length / 2;
          ledge(cell, w, at, bottom, 0.37, rise, 0.21, base);
        }
        for (let f = 3; f < storeys; f += 3)
          ledge(cell, w, 0, bottom + (f * rise) / storeys, w.length, 0.22, 0.16, base);
      }
    }
    if (w.length > 2) ledge(cell, w, 0, height - 0.05, w.length, 0.27, 0.2, "#b5ada0");
  }
}

// Use a roof triangle's incenter to keep the housing entirely on the deck,
// even on L-shaped footprints and courtyards.
function rooftopUnit(cell, rings, indices, front) {
  if (!front || front.length < 13) return;
  const pts = rings.flat();
  let wide = 0,
    best;
  for (let i = 0; i < indices.length; i += 3) {
    const tri = indices.slice(i, i + 3).map((j) => pts[j]);
    const spans = tri.map((p, i) =>
      Math.hypot(p[0] - tri[(i + 1) % 3][0], p[1] - tri[(i + 1) % 3][1]),
    );
    const perimeter = spans[0] + spans[1] + spans[2];
    const [a, b, c] = tri;
    const radius =
      Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / perimeter;
    if (radius <= wide) continue;
    wide = radius;
    best = a.map((_, j) =>
      tri.reduce((sum, p, i) => sum + (p[j] * spans[(i + 1) % 3]) / perimeter, 0),
    );
  }
  if (wide < 2.5) return;
  const [x, z, y] = best;
  const w = { ...front, x, z };
  const shell = [
    [-1.65, -0.85],
    [1.65, -0.85],
    [1.65, 0.85],
    [-1.65, 0.85],
  ].map(([u, d]) => {
    const [x, h, z] = vertex(w, u, y + 0.85, d);
    return [x, z, h];
  });
  roof(cell, [shell], "#b0b5ab");
  for (const f of facesFor(shell, false)) {
    panel(cell, f, 0, y + 0.11, f.length, 0.88, 0, shaded, "#858d87");
    for (let n = 0; n < 3; n++)
      panel(
        cell,
        f,
        0,
        y + 0.4 + n * 0.12,
        f.length * 0.66,
        0.045,
        0.02,
        shaded,
        "#56625c",
        null,
        true,
      );
  }
}

function addBuilding(cell, b, ground, atlas) {
  const rings = b.r.map(simplify).filter((r) => r.length >= 3);
  if (!rings.length) return;
  const { kind, label, street, passageWings } = b.frontage;
  const outer = rings[0],
    seed = Math.abs(Math.round(outer[0][0] * 11 + outer[0][1] * 29));
  const accent = shopColor(label, atlas.slots.get(label) ?? seed),
    roofTone = roofs[seed % roofs.length];
  const levels = outer.map((p) => ground(p[0], p[1])).sort((a, c) => a - c);
  const datum = levels[Math.floor(levels.length / 2)];
  const minTop = Math.min(...outer.map((p) => p[2]));
  const floor = Math.min(datum + 3.7, minTop - 0.55);
  const floorCount = Math.max(1, Math.round((minTop - floor) / 3.45));
  const storey = Math.max(2.9, (minTop - floor) / floorCount);
  const base =
    kind === "shop"
      ? ["#cdb894", "#af8870", "#c4b2a0"][seed % 3]
      : kind === "office"
        ? "#999f9f"
        : ["#c7bda8", "#b5a690", "#baa389"][seed % 3];
  const style =
    kind === "office"
      ? seed % 2
        ? "glass"
        : "library"
      : kind === "church"
        ? "stone"
        : kind === "housing"
          ? seed % 2
            ? "brick"
            : "small"
          : kind === "hotel"
            ? "stone"
            : ["stone", "brick", "small", "glass"].includes(b.s)
              ? b.s
              : "stone";
  const sides = facesFor(outer, false);
  const streetRank = (w) => {
    const dx = street[0] - w.x,
      dz = street[1] - w.z,
      distance = Math.max(0.1, Math.hypot(dx, dz));
    return (
      (55 * (dx * w.nx + dz * w.nz)) / distance - distance * 0.45 + Math.min(w.length, 24) * 0.45
    );
  };
  const usable = sides.filter((w) => w.length > 3);
  const front = usable.reduce(
    (best, w) => (!best || streetRank(w) > streetRank(best) ? w : best),
    null,
  );
  const walls = sides.concat(...rings.slice(1).map((r) => facesFor(r, true)));
  // Retain recorded stepped mechanical penthouses and upper building parts.
  for (const [outline, height] of b.t || []) {
    if (outline.length < 3 || height <= minTop + 0.2) continue;
    const ring = simplify(outline.map(([x, z]) => [x, z, height]));
    if (ring.length < 3) continue;
    if (kind === "garage" && height - minTop >= 3) {
      parkingDeck(cell, [ring], facesFor(ring, false), () => minTop + 0.18, roofTone);
    } else {
      upperVolume(cell, ring, minTop, height, kind, style, base, roofTone);
    }
  }
  if (kind === "home" && !passageWings) return house(cell, rings, walls, front, ground, seed);
  if (kind === "garage" && !passageWings) return parkingDeck(cell, rings, walls, ground, roofTone);
  if (passageWings) {
    // The survey roof spans the lane. Build the ground storey only where
    // masonry remains on either side of the covered road.
    roof(cell, rings.map((r) => r.map(([x, z]) => [x, z, floor - 0.13])), "#817c70");
    for (const wing of passageWings) {
      wing.forEach((ring, i) => {
        for (const w of facesFor(ring, i > 0)) {
          const foot = wallFoot(ground, w.a[0], w.a[1], w.b[0], w.b[1]);
          if (w.length < 0.02 || floor <= foot) continue;
          panel(cell, w, 0, foot, w.length, floor - foot, 0, shaded, base);
          const sill = ground(w.x, w.z) + 0.65;
          if (w.length > 4 && floor > sill + 1.2) {
            const count = Math.ceil(w.length / 7);
            const pitch = w.length / count;
            for (let j = 0; j < count; j++)
              glazing(
                cell, w, (j + 0.5) * pitch - w.length / 2, sill,
                pitch * 0.69, Math.min(2.1, floor - sill - 0.35), 3,
              );
          }
        }
      });
    }
  }
  const roofFaces = roof(cell, rings, roofTone);
  if (!b.t?.length && seed % 4 !== 0) rooftopUnit(cell, rings, roofFaces, front);
  for (const w of walls) {
    const { a, b: end, length } = w,
      edge = Math.min(a[2], end[2]);
    const foot = wallFoot(ground, a[0], a[1], end[0], end[1]);
    const sill = Math.min(floor, edge - 0.28);
    if (edge <= foot + 0.1) continue;
    // Continuous masonry reaches the lowest sample of the actual terrain.
    if (!passageWings)
      panel(cell, w, 0, foot, length, Math.max(0.06, sill - foot), 0, shaded, base);
    const upper = [
      vertex(w, -length / 2, sill),
      vertex(w, length / 2, sill),
      vertex(w, length / 2, end[2] + 0.12),
      vertex(w, -length / 2, a[2] + 0.12),
    ];
    const repeat = length / (style === "glass" ? 12.5 : 10.4);
    triangle(
      cell,
      facade(style),
      upper,
      quad,
      null,
      [
        [0, 0],
        [repeat, 0],
        [repeat, (end[2] + 0.12 - sill) / storey],
        [0, (a[2] + 0.12 - sill) / storey],
      ],
      false,
    );
    if (length < 1.5) continue;
    ledge(cell, w, 0, edge - 0.05, length + 0.05, 0.23, 0.16, "#aba394");
    const localGrade = ground(w.x, w.z);
    const isFront = front === w,
      head = Math.min(edge - 0.78, Math.max(sill - 0.48, localGrade + 2.3));
    const glassBottom = Math.max(foot + 0.3, localGrade + (kind === "shop" ? 0.39 : 0.75));
    if (!passageWings && length > 3.2 && head > glassBottom + 0.65) {
      const count = Math.max(1, Math.floor(length / (kind === "shop" ? 5.5 : 7.2))),
        pitch = length / count;
      for (let j = 0; j < count; j++) {
        const at = (j + 0.5) * pitch - length / 2,
          width = Math.min(pitch * 0.76, 7.2);
        if (isFront && Math.abs(at) < width / 2 + 1.04) continue;
        glazing(
          cell,
          w,
          at,
          glassBottom,
          width,
          head - glassBottom,
          Math.max(1, Math.round(width / 1.3)),
        );
      }
      if (isFront) entry(cell, w, localGrade, head, kind, accent, atlas, label);
    }
    if (edge - sill > 2.8 && length > 4) {
      ledge(cell, w, 0, sill - 0.08, length, 0.22, 0.14, base);
      // Projecting solid corner piers and paired vertical bays give upper
      // storeys a profile in both the skyline and the walking view.
      if (isFront || (kind === "housing" && length >= 12)) {
        const n = Math.max(1, Math.floor(length / (kind === "campus" ? 8 : 12)));
        for (let j = 0; j < n; j++) {
          const at = ((j + 0.07) * length) / n - length / 2;
          ledge(cell, w, at, sill, kind === "campus" ? 0.55 : 0.34, edge - sill, 0.19, base);
        }
      }
      if (kind === "housing" && isFront && length > 9) {
        const stacks = Math.min(5, Math.floor(length / 6.6));
        for (let f = 0; f < floorCount; f++)
          for (let j = 0; j < stacks; j++) {
            const y = sill + f * storey + 0.09,
              at = ((j + 0.5) * length) / stacks - length / 2;
            if (y + 1.1 >= edge) continue;
            ledge(cell, w, at, y, 2.5, 0.16, 0.82, "#b8ac97", true);
            panel(cell, w, at, y + 0.14, 2.46, 0.74, 0.79, shaded, "#737b76", null, true);
          }
      }
    }
  }
}

export function addUniversityDrive(scene, buildings, ground) {
  const atlas = signAtlas(buildings);
  const cells = new Map();
  for (const b of buildings) {
    if (!b.r[0]?.length) continue;
    const [x, z] = b.r[0][0];
    const cx = (Math.floor(x / CELL) + 0.5) * CELL,
      cz = (Math.floor(z / CELL) + 0.5) * CELL;
    const key = cx + "," + cz;
    if (!cells.has(key)) cells.set(key, { x: cx, z: cz, parts: new Map() });
    addBuilding(cells.get(key), b, ground, atlas);
  }
  for (const cell of cells.values()) {
    const group = new T.Group();
    group.name = "University Drive frontages";
    group.position.set(cell.x, 0, cell.z);
    for (const [material, [core, detail]] of cell.parts) {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(core.p.concat(detail.p), 3));
      if (material === shaded)
        g.setAttribute("color", new T.Float32BufferAttribute(core.c.concat(detail.c), 3));
      else g.setAttribute("uv", new T.Float32BufferAttribute(core.uv.concat(detail.uv), 2));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      g.userData.distantVertices = core.p.length / 3;
      const mesh = new T.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    scene.add(group);
  }
}
