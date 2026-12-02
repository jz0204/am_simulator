import * as T from "three";
import uses from "./district-uses.json" with { type: "json" };
import { wallFoot } from "./world.js";
import { random, painted } from "./materials.js";

const types = new Map(
  Object.entries(uses).flatMap(([use, keys]) => keys.map((key) => [key, use])),
);
const cached = new WeakMap();
const datums = new WeakMap();
export function storeyDatum(building, ground) {
  if (!datums.has(building)) {
    let datum = Infinity;
    for (const ring of building.r)
      for (let i = 0; i < ring.length; i++) {
        const [x, z] = ring[i],
          [u, v] = ring[(i + 1) % ring.length];
        datum = Math.min(datum, wallFoot(ground, x, z, u, v));
      }
    datums.set(building, datum);
  }
  return datums.get(building);
}
export function districtProfile(b) {
  if (cached.has(b)) return cached.get(b);
  const r = b.r[0],
    [x, z] = r[0];
  const key = (Math.round(x * 10) + 40000) * 90000 + Math.round(z * 10) + 24000;
  let use = types.get(key);
  const area = Math.abs(
    r.reduce((sum, [x, z], i) => {
      const p = r[(i + 1) % r.length];
      return sum + x * p[1] - z * p[0];
    }, 0) / 2,
  );
  if (!use && !b.n && b.s === "small" && area < 48) use = "service";
  const profile = {
    use,
    area,
    seed: Math.floor(key % 997),
    simpleWalls:
      b.outer &&
      (use === "home" ||
        use === "homeFlat" ||
        use === "service" ||
        use === "workshop" ||
        use === "hangar"),
  };
  cached.set(b, profile);
  return profile;
}

// Detail bodies use one shared vertex-colour material and one draw per active
// district cell. UVs tile grey asphalt shingles on roof faces; millwork samples
// a constant neutral texel. Every tint is lit by the current scene light.
let finish;
function material() {
  if (finish) return finish;
  const map = painted(
    256,
    1024,
    (ctx) => {
      const rand = random(905);
      ctx.fillStyle = "#dddcd8";
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32)
        for (let x = -32 + (y % 64 ? 0 : 32); x < 256; x += 64) {
          const k = 208 + Math.floor(rand() * 33);
          ctx.fillStyle = "rgb(" + k + "," + k + "," + k + ")";
          ctx.fillRect(x, y, 64, 32);
          ctx.fillStyle = "rgba(0,0,0,.10)";
          ctx.fillRect(x, y + 30, 64, 2);
          ctx.fillRect(x, y + 21, 1, 10);
        }
      for (let i = 0; i < 5000; i++) {
        ctx.fillStyle = i & 1 ? "rgba(42,39,37,.13)" : "rgba(255,255,254,.28)";
        ctx.fillRect(rand() * 256, rand() * 256, 1.35, 1.35);
      }
      ctx.fillStyle = "#efede7";
      ctx.fillRect(0, 256, 256, 256);
      for (let i = 0; i < 8; i++) {
        const y = 256 + i * 32;
        const g = ctx.createLinearGradient(0, y, 0, y + 32);
        g.addColorStop(0, "#cfccc7");
        g.addColorStop(0.17, "#deddd8");
        g.addColorStop(0.92, "#f4f1e9");
        g.addColorStop(1, "#d7d4cf");
        ctx.fillStyle = g;
        ctx.fillRect(0, y, 256, 32);
        for (let j = 0; j < 75; j++) {
          ctx.fillStyle =
            j % 2 ? "rgba(62,53,47,.045)" : "rgba(255,255,255,.12)";
          ctx.fillRect(rand() * 256, y + rand() * 31, rand() * 44, 0.68);
        }
      }
      for (let i = 0; i < 16; i++) {
        const x = i * 16,
          g = ctx.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, "#c2c2c1");
        g.addColorStop(0.17, "#eeeeea");
        g.addColorStop(0.4, "#ffffff");
        g.addColorStop(0.63, "#e1e1dc");
        g.addColorStop(0.85, "#cecdca");
        g.addColorStop(1, "#b3b5b1");
        ctx.fillStyle = g;
        ctx.fillRect(x, 512, 16, 256);
      }
      ctx.fillStyle = "white";
      ctx.fillRect(0, 768, 256, 256);
    },
    true,
  );
  finish = new T.MeshLambertMaterial({
    map,
    vertexColors: true,
    side: T.DoubleSide,
  });
  finish.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float surfaceBand; varying float vBand;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\n vBand=surfaceBand;",
      );
    shader.fragmentShader =
      "varying float vBand;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        "vec2 tiled=vMapUv; vec2 bandUv=vec2(tiled.x,(3.-vBand+0.01+fract(tiled.y)*.98)*.25); diffuseColor*=textureGrad(map,bandUv,dFdx(tiled)*vec2(1.,.245),dFdy(tiled)*vec2(1.,.245));",
      );
  };
  return finish;
}
const colors = new Map();
function tint(hex) {
  if (!colors.has(hex)) colors.set(hex, new T.Color(hex));
  return colors.get(hex);
}
function trimBatch() {
  const pos = [],
    uv = [],
    color = [],
    band = [],
    index = [];
  function polygon(points, hex, pattern) {
    const start = pos.length / 3,
      col = tint(hex);
    for (const [x, y, z] of points) {
      pos.push(x, y, z);
      color.push(col.r, col.g, col.b);
      const layer =
        pattern === true
          ? 0
          : pattern === "siding"
            ? 1
            : pattern === "metal"
              ? 2
              : 3;
      band.push(layer);
      if (layer === 0) uv.push(x / 2.4, z / 2.4);
      else if (layer < 3)
        uv.push(Math.hypot(x - points[0][0], z - points[0][2]) / 2, y / 1.42);
      else uv.push(0.5, 0.5);
    }
    for (let i = 2; i < points.length; i++)
      index.push(start, start + i - 1, start + i);
  }
  return {
    polygon,
    finish(group) {
      if (!pos.length) return;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new T.Float32BufferAttribute(color, 3));
      g.setAttribute("surfaceBand", new T.Float32BufferAttribute(band, 1));
      g.setIndex(index);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new T.Mesh(g, material());
      m.name = "District architectural details";
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      return m;
    },
  };
}
export function districtTrim() {
  const shell = trimBatch(),
    cells = new Map();
  return {
    polygon: shell.polygon,
    fittings(x, z) {
      const col = Math.floor(x / 200),
        row = Math.floor(z / 200),
        key = col + "," + row;
      if (!cells.has(key))
        cells.set(key, {
          x: col * 200 + 100,
          z: row * 200 + 100,
          batch: trimBatch(),
        });
      return cells.get(key).batch;
    },
    finish(group) {
      shell.finish(group);
      group.userData.fittings = [];
      for (const cell of cells.values()) {
        const mesh = cell.batch.finish(group);
        if (mesh) group.userData.fittings.push({ x: cell.x, z: cell.z, mesh });
      }
    },
  };
}
function normal(a, b, sign) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz) || 1;
  return [(dz / l) * sign, (-dx / l) * sign];
}
function offsets(ring, outer) {
  const area = ring.reduce((s, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return s + x * v - z * u;
  }, 0);
  const sign = (Math.sign(area) || 1) * (outer ? 1 : -1);
  const n = ring.map((a, i) => normal(a, ring[(i + 1) % ring.length], sign));
  return n.map(([x, z], i) => {
    const [ax, az] = n[(i + n.length - 1) % n.length],
      dot = 1 + x * ax + z * az;
    return [(x + ax) / Math.max(0.48, dot), (z + az) / Math.max(0.48, dot)];
  });
}
const shingle = ["#645a50", "#706a60", "#686c67", "#795e51", "#69615a"];
const siding = ["#afa89a", "#b5aa99", "#a3aba6", "#beaf9b", "#9e9f96"];
const garageColors = ["#8a9390", "#aaa79a", "#acaa9e", "#9da6a1"];
const stone = "#b6a995",
  coping = "#cabfad";
function roofPlanes(r, area, top, ground, use) {
  if (use !== "home" && use !== "apartments") return null;
  const hi = use === "home" ? 650 : 1350;
  if (area < 35 || area > hi || top - ground(r[0][0], r[0][1]) > 12)
    return null;
  // Use the long wall direction so a long terrace receives one continuous ridge.
  let best = 0,
    dx = 1,
    dz = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[(i + 1) % r.length],
      x = p[0] - r[i][0],
      z = p[1] - r[i][1],
      l = Math.hypot(x, z);
    if (l > best) {
      best = l;
      dx = x / l;
      dz = z / l;
    }
  }
  if (!best) return null;
  const val = r.map(([x, z]) => [x * dx + z * dz, -x * dz + z * dx]);
  const bounds = val.reduce(
    ([u, v, U, V], [a, b]) => [
      Math.min(u, a),
      Math.min(v, b),
      Math.max(U, a),
      Math.max(V, b),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const [u, v, U, V] = bounds,
    width = Math.min(U - u, V - v);
  if (width < 4.2 || area / ((U - u) * (V - v)) < 0.84) return null;
  const slope = Math.min(0.43, (use === "home" ? 2.35 : 2.95) / (width * 0.5));
  // The four distances define a continuous hipped envelope. Clip each
  // original roof triangle against the four planes to retain setbacks.
  return [
    [dx, dz, -u],
    [-dx, -dz, U],
    [-dz, dx, -v],
    [dz, -dx, V],
  ].map((p) => p.map((v) => v * slope));
}
const planeAt = (p, [x, z]) => p[0] * x + p[1] * z + p[2];
function clip(poly, a, b) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      h = planeAt(a, p) - planeAt(b, p),
      k = planeAt(a, q) - planeAt(b, q);
    if (h <= 0.00001) out.push(p);
    if (h * k < -0.00000001) {
      const f = h / (h - k);
      out.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
    }
  }
  return out;
}
// A setback can cross a hip line midway along an edge. Add the intersection
// there too so the fascia and gable infill meet the triangulated roof exactly.
function roofEdgeRing(ring, planes) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      cuts = [];
    for (let j = 0; j < planes.length; j++)
      for (let k = j + 1; k < planes.length; k++) {
        const p = planes[j],
          q = planes[k],
          h = planeAt(p, a) - planeAt(q, a),
          v = planeAt(p, b) - planeAt(q, b);
        if (h * v >= -0.000001) continue;
        const t = h / (h - v),
          point = a.map((x, n) => x + (b[n] - x) * t),
          y = planeAt(p, point);
        if (
          planes.every((r) => planeAt(r, point) >= y - 0.001) &&
          !cuts.some((u) => Math.abs(u.t - t) < 0.001)
        )
          cuts.push({ t, point });
      }
    out.push(a, ...cuts.sort((x, y) => x.t - y.t).map((v) => v.point));
  }
  return out;
}

export function dressDistrictBuilding(b, ground, batch, triangles) {
  const { use, area, seed, simpleWalls } = districtProfile(b),
    r = b.r[0],
    top = r[0][2];
  const details = batch.fittings(r[0][0], r[0][1]);
  const hip = b.r.length === 1 && roofPlanes(r, area, top, ground, use);
  const rise = (x, z) =>
    hip ? Math.max(0, Math.min(...hip.map((p) => planeAt(p, [x, z])))) : 0;
  const shade = shingle[seed % shingle.length],
    wood = siding[seed % siding.length];
  const groundDatum = r.reduce((s, [x, z]) => s + ground(x, z), 0) / r.length;
  const eave =
    use === "home" || use === "homeFlat"
      ? 0.24
      : use === "service"
        ? 0.14
        : 0.18;
  for (let j = 0; j < b.r.length; j++) {
    const ring = hip ? roofEdgeRing(b.r[j], hip) : b.r[j],
      norm = offsets(ring, j === 0);
    for (let i = 0; i < ring.length; i++) {
      const k = (i + 1) % ring.length,
        [x, z, h] = ring[i],
        [u, v, H] = ring[k],
        l = Math.hypot(u - x, v - z);
      if (l < 0.08) continue;
      const A = (n, y) => [x + norm[i][0] * n, y, z + norm[i][1] * n],
        B = (n, y) => [u + norm[k][0] * n, y, v + norm[k][1] * n];
      const gy = ground(x, z),
        gY = ground(u, v),
        roofA = h + rise(x, z),
        roofB = H + rise(u, v);
      // Segment the foundation across long, sloping walls so the plinth
      // follows the local terrain rather than bridging a dip at its centre.
      const pieces = Math.max(1, Math.ceil(l / 6)),
        height = Math.min(0.42, Math.max(0.17, (h - groundDatum) * 0.045));
      let prev;
      for (let t = 0; t <= pieces; t++) {
        const f = t / pieces,
          wx = x + (u - x) * f,
          wz = z + (v - z) * f,
          level = ground(wx, wz);
        const nx = norm[i][0] * (1 - f) + norm[k][0] * f,
          nz = norm[i][1] * (1 - f) + norm[k][1] * f;
        const low = [wx + nx * 0.07, level - 0.24, wz + nz * 0.07],
          high = [low[0], Math.min(level + height, h - 0.08), low[2]];
        if (prev) details.polygon([prev[0], low, high, prev[1]], "#aa9e8a");
        prev = [low, high];
      }
      if (simpleWalls) {
        const color =
          use === "service" || use === "workshop" || use === "hangar"
            ? garageColors[seed % garageColors.length]
            : wood;
        const bottom = wallFoot(ground, x, z, u, v);
        batch.polygon(
          [A(0, bottom), B(0, bottom), B(0, roofB), A(0, roofA)],
          color,
          use === "service" || use === "workshop" || use === "hangar"
            ? "metal"
            : "siding",
        );
      } else if (hip && (roofA > h + 0.015 || roofB > H + 0.015)) {
        batch.polygon(
          [A(0, h - 0.025), B(0, H - 0.025), B(0, roofB), A(0, roofA)],
          wood,
        );
      }
      // The mitered fascia, soffit and top flange join cleanly at each corner.
      const lowerA = roofA - 0.12,
        lowerB = roofB - 0.12;
      details.polygon(
        [A(0, lowerA), B(0, lowerB), B(eave, lowerB), A(eave, lowerA)],
        "#655f54",
      );
      details.polygon(
        [
          A(eave, lowerA),
          B(eave, lowerB),
          B(eave, roofB + 0.085),
          A(eave, roofA + 0.085),
        ],
        hip ? "#a69b88" : stone,
      );
      details.polygon(
        [
          A(eave, roofA + 0.085),
          B(eave, roofB + 0.085),
          B(-0.1, roofB + 0.085),
          A(-0.1, roofA + 0.085),
        ],
        hip ? shade : coping,
      );
    }
  }
  if (simpleWalls)
    for (let i = 0; i < r.length; i++) {
      const p = r[i],
        q = r[(i + 1) % r.length];
      openings(
        b,
        r,
        i,
        ground,
        details,
        p[2] + rise(p[0], p[1]),
        q[2] + rise(q[0], q[1]),
      );
    }
  if (hip) {
    for (const ids of triangles) {
      const tri = ids.map((i) => r[i]);
      for (const p of hip) {
        let poly = tri;
        for (const q of hip) {
          if (p !== q) poly = clip(poly, p, q);
          if (!poly.length) break;
        }
        if (poly.length >= 3)
          batch.polygon(
            poly.map(([x, z]) => [
              x,
              top + 0.07 + Math.max(0, planeAt(p, [x, z])),
              z,
            ]),
            shade,
            true,
          );
      }
    }
  }
  return !!hip;
}

function openings(b, ring, i, ground, batch, top, endTop) {
  const { use, seed, area } = districtProfile(b),
    a = ring[i],
    v = ring[(i + 1) % ring.length];
  const l = Math.hypot(v[0] - a[0], v[1] - a[1]);
  if (l < 2.5) return;
  const dx = (v[0] - a[0]) / l,
    dz = (v[1] - a[1]) / l;
  const sign =
    Math.sign(
      ring.reduce((s, p, i) => {
        const q = ring[(i + 1) % ring.length];
        return s + p[0] * q[1] - p[1] * q[0];
      }, 0),
    ) || 1;
  const nx = dz * sign,
    nz = -dx * sign;
  const pt = (at, y, off) => [
    a[0] + dx * at + nx * off,
    y,
    a[1] + dz * at + nz * off,
  ];
  function panel(m, y, w, h, off, color) {
    batch.polygon(
      [
        pt(m - w / 2, y, off),
        pt(m + w / 2, y, off),
        pt(m + w / 2, y + h, off),
        pt(m - w / 2, y + h, off),
      ],
      color,
    );
  }
  const hangar = use === "hangar",
    service = use === "service" || use === "workshop" || hangar;
  const doorAt = b.districtEntrance?.[0] === i ? b.districtEntrance[1] : null;
  if (service) {
    if (doorAt !== null) {
      const p = pt(doorAt, 0, 0),
        base = ground(p[0], p[2]),
        h = Math.max(0.5, Math.min(hangar ? 6.45 : 3.65, top - base - 0.45)),
        w = hangar
          ? Math.min(23, l * 0.73)
          : Math.min(area > 160 ? 5.25 : 2.35, l * 0.58);
      panel(doorAt, base, w + 0.22, h + 0.14, 0.072, "#575d59");
      panel(doorAt, base, w, h, 0.081, "#8e9892");
      if (hangar) {
        for (let panelNo = 1; panelNo < 6; panelNo++)
          panel(
            doorAt - w / 2 + (w * panelNo) / 6,
            base,
            0.058,
            h,
            0.094,
            "#727e78",
          );
        panel(doorAt, base + h + 0.12, w + 0.55, 0.18, 0.106, "#68746d");
      }
      for (let k = 0.32; k < h; k += hangar ? 0.8 : 0.4)
        panel(doorAt, base + k, w, 0.034, 0.094, "#747e76");
      if (area > 160 && doorAt + w * 0.5 + 1.58 < l)
        panel(doorAt + w * 0.5 + 1.12, base, 0.92, 2.1, 0.089, "#666e66");
    }
    if (area > 230)
      for (let at = 2.7; at < l; at += 5.5) {
        const h = Math.min(top, endTop) - 0.95;
        if (h - ground(a[0] + at * dx, a[1] + at * dz) < 2.4) continue;
        panel(at, h, Math.min(2.6, l - at + 0.2), 0.61, 0.045, "#657b7b");
      }
    return;
  }
  const count = Math.max(1, Math.floor(l / 3.6));
  for (let n = 0; n < count; n++) {
    const at = (l * (n + 0.5)) / count,
      p = pt(at, 0, 0),
      base = ground(p[0], p[2]);
    if (doorAt !== null && Math.abs(doorAt - at) < 1.25) continue;
    for (
      let y = base + 0.83;
      y + 1.32 < Math.min(top, endTop) - 0.14;
      y += 3.1
    ) {
      const w = Math.min(1.45, (l / count) * 0.59);
      panel(at, y - 0.07, w + 0.2, 1.35, 0.045, "#e0d1b9");
      panel(at, y, w, 1.17, 0.066, "#486365");
      panel(at, y + 0.61, w, 0.55, 0.077, "#829999");
      panel(at, y + 0.6, w, 0.055, 0.087, "#c7beac");
      batch.polygon(
        [
          pt(at - w * 0.5 - 0.12, y - 0.023, 0.025),
          pt(at + w * 0.5 + 0.12, y - 0.023, 0.025),
          pt(at + w * 0.5 + 0.12, y - 0.035, 0.19),
          pt(at - w * 0.5 - 0.12, y - 0.035, 0.19),
        ],
        "#e0d4bd",
      );
      panel(at, y, 0.045, 1.16, 0.087, "#c7beac");
      if (seed % 3 === 1)
        for (const side of [-1, 1])
          panel(
            at + side * (w * 0.5 + 0.18),
            y - 0.025,
            0.21,
            1.23,
            0.057,
            "#4d5a52",
          );
    }
  }
  if (doorAt !== null) {
    const p = pt(doorAt, 0, 0),
      y = ground(p[0], p[2]);
    panel(doorAt, y, 1.15, 2.24, 0.065, "#dfd1ba");
    panel(doorAt, y, 0.96, 2.13, 0.087, seed % 2 ? "#685a47" : "#596858");
    panel(doorAt, y + 1.06, 0.6, 0.79, 0.096, "#788c89");
    const half = Math.min(l * 0.3, seed % 3 === 2 ? 1.6 : 1.04),
      depth = seed % 3 === 2 ? 1.18 : 0.86;
    const lipY = y + 2.35;
    const deck = [
      pt(doorAt - half, y + 0.09, 0),
      pt(doorAt + half, y + 0.09, 0),
      pt(doorAt + half, y + 0.09, depth),
      pt(doorAt - half, y + 0.09, depth),
    ];
    batch.polygon(deck, "#c4bcac");
    batch.polygon(
      [
        deck[3],
        deck[2],
        pt(doorAt + half, y - 0.2, depth),
        pt(doorAt - half, y - 0.2, depth),
      ],
      "#a19785",
    );
    const roof = [
      pt(doorAt - half, lipY + 0.23, -0.02),
      pt(doorAt + half, lipY + 0.23, -0.02),
      pt(doorAt + half, lipY, depth),
      pt(doorAt - half, lipY, depth),
    ];
    batch.polygon(roof, "#796e5c");
    batch.polygon(
      [
        roof[3],
        roof[2],
        pt(doorAt + half, lipY - 0.13, depth),
        pt(doorAt - half, lipY - 0.13, depth),
      ],
      "#c7baa3",
    );
    for (const side of [-1, 1]) {
      const at = doorAt + side * (half - 0.12);
      batch.polygon(
        [
          pt(at, lipY - 0.09, 0.75),
          pt(at, lipY - 0.12, 0.1),
          pt(at, lipY - 0.65, 0.1),
        ],
        "#9d947e",
      );
    }
  }
}
