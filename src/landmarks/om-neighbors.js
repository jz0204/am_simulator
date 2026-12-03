import * as T from "three";
import { painted, random } from "../materials.js";
import { wallFoot } from "../world.js";
import { Model } from "./model.js";

// Animal Industries: Texas A&M Foundation's Spring 2016 architectural photo series.
// Teague: Engineering's January 2019 exterior, AggieMap 0445, and the globe in
// Flickr photo 2912999523. Coordinates below follow the campus survey in metres.
function buffBrick() {
  const map = painted(
    256,
    128,
    (ctx, w, h) => {
      const rng = random(2081);
      ctx.fillStyle = "#bdab86";
      ctx.fillRect(0, 0, w, h);
      for (let row = 0; row < 8; row++) {
        for (let col = -1; col < 6; col++) {
          const v = Math.floor(rng() * 13);
          ctx.fillStyle = `rgb(${191 + v},${168 + v},${124 + v})`;
          ctx.fillRect(col * 51.2 + (row % 2) * 25.6, row * 16, 50.2, 14.9);
        }
      }
    },
    true,
  );
  return new T.MeshLambertMaterial({ map });
}
function footprint(building) {
  const ring = building.r[0];
  return ring.filter((b, i) => {
    const a = ring[(i + ring.length - 1) % ring.length],
      c = ring[(i + 1) % ring.length];
    const ab = [b[0] - a[0], b[1] - a[1]],
      bc = [c[0] - b[0], c[1] - b[1]];
    return (
      Math.abs(ab[0] * bc[1] - ab[1] * bc[0]) >
      0.15 * Math.hypot(...ab) * Math.hypot(...bc)
    );
  });
}
function roof(m, ring, cx, cz, y) {
  const shape = ring.map(([x, z]) => new T.Vector2(x - cx, cz - z));
  const slab = new T.ShapeGeometry(new T.Shape(shape));
  slab.rotateX(-Math.PI / 2);
  m.add(slab, [0, y, 0], "#918e83");
}
// The mapped rings wind clockwise in X/Z; local positive Z faces the sidewalk.
function elevation(m, a, b, cx, cz, ground, brick) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len,
    uz = (b[1] - a[1]) / len;
  const yaw = -Math.atan2(uz, ux);
  const at = (u, v) => [
    a[0] + u * ux - v * uz - cx,
    a[1] + u * uz + v * ux - cz,
  ];
  const box = (u, y, v, w, h, d, color) => {
    const [x, z] = at(u, v);
    m.box(x, y, z, w, h, d, color, yaw);
  };
  return {
    len,
    at,
    box,
    yaw,
    low: wallFoot(ground, a[0], a[1], b[0], b[1]) - 0.4,
    grade(u, v = 0) {
      const [x, z] = at(u, v);
      return ground(cx + x, cz + z);
    },
    masonry(u, bottom, top, v, w, d) {
      const g = new T.BoxGeometry(w, top - bottom, d);
      const { position, normal, uv } = g.attributes;
      for (let i = 0; i < uv.count; i++) {
        const side = Math.abs(normal.getX(i)) > 0.5;
        uv.setXY(
          i,
          (side ? position.getZ(i) + v : position.getX(i) + u) / 1.44,
          (Math.abs(normal.getY(i)) > 0.5
            ? position.getZ(i)
            : position.getY(i) + (bottom + top) / 2) / 0.56,
        );
      }
      const [x, z] = at(u, v);
      m.add(g, [x, (bottom + top) / 2, z], null, [0, yaw, 0], brick);
    },
    pane(u, y, v, w, h, tint = 1) {
      const g = new T.PlaneGeometry(w, h, 1, 2).toNonIndexed();
      const [x, z] = at(u, v);
      m.add(g, [x, y, z], "#ffffff", [0, yaw, 0]);
      const { uv, color } = g.attributes;
      const paneColor = new T.Color();
      for (let i = 0; i < uv.count; i++) {
        const t = uv.getY(i);
        paneColor.set(t === 0 ? "#424d43" : t === 1 ? "#98a8a6" : "#65777a");
        paneColor.multiplyScalar(tint * (0.93 + 0.07 * uv.getX(i)));
        color.setXYZ(i, paneColor.r, paneColor.g, paneColor.b);
      }
    },
    panel(u, y, v, w, h, mat) {
      const [x, z] = at(u, v);
      m.add(new T.PlaneGeometry(w, h), [x, y, z], null, [0, yaw, 0], mat);
    },
  };
}

function animalEntrance() {
  // Paired iron doors, grilles and cattle-brand motifs in one small painted panel.
  const map = painted(512, 512, (c, w, h) => {
    c.fillStyle = "#c8bc99";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const x = 14 + i * 164;
      c.fillStyle = "#38413c";
      c.fillRect(x, 15, 150, 479);
      c.fillStyle = "#535b4d";
      c.fillRect(x + 4, 20, 142, 125);
      c.strokeStyle = "#cfc3a3";
      c.lineWidth = 3;
      c.beginPath();
      for (let n = 0; n < 6; n++) {
        c.moveTo(x + 75, 146);
        c.lineTo(x + 10 + 26 * n, 22);
      }
      c.stroke();
      c.fillStyle = "#b5ab8f";
      c.fillRect(x, 150, 150, 11);
      c.fillRect(x + 11, 171, 128, 309);
      c.fillStyle = "#37423d";
      c.fillRect(x + 18, 179, 114, 231);
      c.lineWidth = 2.8;
      for (let k = 0; k < 6; k++) {
        const y = 199 + k * 32;
        c.beginPath();
        c.moveTo(x + 25, y + 10);
        c.bezierCurveTo(x + 57, y - 12, x + 44, y + 24, x + 74, y + 21);
        c.bezierCurveTo(x + 106, y + 25, x + 94, y - 12, x + 126, y + 10);
        c.stroke();
      }
      c.fillStyle = "#f3dfb2";
      c.fillRect(x + 116, 337, 5, 28);
      c.fillStyle = "#988e73";
      c.fillRect(x + 23, 430, 104, 36);
    }
  });
  return new T.MeshLambertMaterial({ map });
}
function animal(parent, b, ground, brick) {
  const m = new Model({ simplifyAtDistance: true });
  const ring = footprint(b),
    cx = 456,
    cz = -413;
  const trim = "#d1c5a6",
    shade = "#a69b7d",
    frame = "#534e42",
    glass = "#57656b";
  const entry = animalEntrance();
  const edges = ring.map((a, i) =>
    elevation(m, a, ring[(i + 1) % ring.length], cx, cz, ground, brick),
  );
  const longest = edges.reduce((a, b) => (a.len > b.len ? a : b));
  const base = longest.grade(longest.len / 2);
  const eave = 18.1,
    backEave = 14.65;
  const iFront = edges.indexOf(longest);
  const isWing = (i) =>
    i === iFront ||
    i === (iFront + 1) % edges.length ||
    i === (iFront + edges.length - 1) % edges.length;
  edges.forEach((e, i) => {
    const front = e === longest,
      top = isWing(i) ? eave : backEave;
    const bays = Math.max(1, Math.round(e.len / (front ? 2.75 : 3.5))),
      step = e.len / bays,
      mid = e.len / 2;
    e.masonry(mid, e.low, top, -0.14, e.len + 0.02, 0.28);
    e.box(mid, base + 0.22, 0.04, e.len, 0.44, 0.18, shade);
    for (const [y, h, d] of [
      [top - 0.98, 0.2, 0.25],
      [top - 0.6, 0.47, 0.23],
      [top - 0.18, 0.18, 0.48],
      [top + 0.02, 0.12, 0.54],
    ])
      e.box(mid, y, 0, e.len + 0.12, h, d, trim);
    if (front) {
      for (const sign of [-1, 1]) {
        const span = mid - 2.8;
        e.box(
          mid + sign * (2.8 + span / 2),
          top - 4.67,
          0.1,
          span,
          0.31,
          0.3,
          trim,
        );
        e.box(
          mid + sign * (2.8 + span / 2),
          top - 4.9,
          0.16,
          span,
          0.1,
          0.31,
          shade,
        );
      }
    }
    for (let j = 0; j < bays; j++) {
      const u = (j + 0.5) * step;
      if (front && Math.abs(u - mid) < 2.6) continue;
      const bottom = Math.max(e.grade(u) + 0.62, base + 0.65),
        tall = top - bottom - 5.0;
      if (tall > 1.5) {
        const width = step * 0.6;
        e.box(
          u,
          bottom + tall * 0.5,
          0.055,
          width + 0.12,
          tall + 0.13,
          0.13,
          frame,
        );
        e.pane(
          u,
          bottom + tall * 0.5,
          0.15,
          width,
          tall,
          0.88 + (0.12 * (j % 3)) / 2,
        );
        e.box(u, bottom + tall * 0.52, 0.157, width, 0.43, 0.095, "#777767");
        e.box(u, bottom + tall * 0.5, 0.164, 0.055, tall, 0.055, frame);
        e.box(u, bottom - 0.05, 0.11, width + 0.25, 0.12, 0.31, trim);
      }
      const y = top - 2.96;
      e.box(u, y, 0.06, step * 0.62, 2.75, 0.15, frame);
      e.pane(u, y, 0.158, step * 0.55, 2.55, 0.86 + (0.11 * (j % 4)) / 3);
      e.box(u, y, 0.18, 0.065, 2.55, 0.06, frame);
      if (front) {
        e.box(u, top - 0.67, 0.167, 0.32, 0.52, 0.15, shade);
        e.box(u, top - 0.57, 0.23, 0.53, 0.13, 0.12, trim);
      }
    }
    if (front) {
      const y = base + 0.05,
        portalTop = eave + 0.22;
      e.panel(mid, y + 2.77, 0.175, 4.15, 5.55, entry);
      for (const side of [-1, 1]) {
        e.box(
          mid + side * 2.37,
          (y + portalTop) / 2,
          0.22,
          0.64,
          portalTop - y,
          0.6,
          trim,
        );
        e.box(
          mid + side * 2.82,
          (y + portalTop) / 2,
          0.04,
          0.22,
          portalTop - y,
          0.28,
          shade,
        );
        e.box(mid + side * 2.38, y + 0.39, 0.33, 0.84, 0.78, 0.78, trim);
      }
      e.box(mid, y + 5.7, 0.2, 4.35, 0.25, 0.46, trim);
      e.box(mid, y + 7.85, 0.085, 3.85, 3.74, 0.2, glass);
      for (const side of [-1, 1])
        e.box(mid + side * 0.63, y + 7.85, 0.22, 0.13, 3.74, 0.16, shade);
      e.box(mid, portalTop - 0.4, 0.2, 5.95, 0.74, 0.7, trim);
      // Broad forehead, swept horns and tapered muzzle of the central stone relief.
      const [x, z] = e.at(mid, 0.61);
      m.add(
        new T.SphereGeometry(0.39, 8, 5).scale(1, 0.84, 0.46),
        [x, portalTop - 0.36, z],
        shade,
        [0, e.yaw, 0],
      );
      for (const sign of [-1, 1]) {
        const [x0, z0] = e.at(mid + sign * 0.22, 0.66),
          [x1, z1] = e.at(mid + sign * 0.71, 0.65),
          [x2, z2] = e.at(mid + sign * 0.96, 0.63);
        m.strut(
          [x0, portalTop - 0.31, z0],
          [x1, portalTop - 0.21, z1],
          0.09,
          shade,
        );
        m.strut(
          [x1, portalTop - 0.21, z1],
          [x2, portalTop + 0.01, z2],
          0.055,
          shade,
        );
      }
    }
  });
  roof(m, ring, cx, cz, backEave - 0.05);
  // Flat raised front range, with a setback strip of clerestory windows.
  const e = longest,
    mid = e.len / 2;
  e.box(mid, eave - 0.1, -8.45, e.len, 0.24, 16.9, "#999688");
  e.masonry(mid, backEave - 0.1, eave, -16.8, e.len, 0.25);
  for (let j = 0; j < 14; j++) {
    const u = ((j + 0.5) * e.len) / 14;
    e.box(u, (backEave + eave) / 2, -16.97, 1.76, 2.05, 0.1, glass);
  }
  e.box(mid, eave + 1.84, -8.4, e.len - 6.4, 3.7, 12.0, "#c2af87");
  e.box(mid, eave + 3.77, -8.4, e.len - 6, 0.19, 12.4, trim);
  const n = 16,
    step = (e.len - 8) / n;
  for (let i = 0; i < n; i++)
    e.box(
      4 + (i + 0.5) * step,
      eave + 1.9,
      -2.36,
      step * 0.57,
      1.8,
      0.15,
      glass,
    );
  for (const u of [mid - 12, mid + 11]) {
    e.box(u, eave + 4.64, -9, 3.3, 1.76, 4.5, "#a99f88");
    e.box(u, eave + 5.57, -9, 3.56, 0.15, 4.77, trim);
  }
  m.finish(parent, cx, 0, cz).name = b.n;
}

function teague(parent, b, ground, brick) {
  const m = new Model({ simplifyAtDistance: true }),
    cx = 555,
    cz = -395;
  const ring = footprint(b),
    roofY = ring[0][2],
    stone = "#c5b594";
  const edges = ring.map((a, i) =>
    elevation(m, a, ring[(i + 1) % ring.length], cx, cz, ground, brick),
  );
  // Inner court of the L: the blank masonry return backs the globe; the
  // recessed lobby sits at the junction with the long office wing.
  const entry = edges[0];
  for (const e of edges) {
    const mid = e.len / 2;
    e.masonry(mid, e.low, roofY, -0.14, e.len + 0.02, 0.28);
    e.box(mid, roofY, 0.02, e.len + 0.15, 0.17, 0.41, stone);
    if (e === entry) continue;
    const n = Math.max(2, Math.round(e.len / 4.5)),
      step = e.len / n;
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) * step,
        base = e.grade(u) + 0.35;
      const h = roofY - base - 0.36;
      e.masonry(u, base, roofY + 0.14, 0.16, step * 0.72, 0.52);
      if (j === n - 1) continue;
      const slot = u + step * 0.5;
      e.box(slot, base + h / 2, 0.04, step * 0.26, h, 0.1, "#263637");
      e.box(slot, base + h / 2, 0.107, step * 0.17, h - 0.26, 0.04, "#425459");
      for (let level = 1; level < 4; level++)
        e.box(
          slot,
          base + (h * level) / 4,
          0.15,
          step * 0.26,
          0.12,
          0.13,
          "#88877a",
        );
    }
  }
  roof(m, ring, cx, cz, roofY + 0.12);
  const u = entry.len * 0.6,
    grade = entry.grade(u, 0.95);
  const signMap = painted(1024, 80, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = "#39392f";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "500 59px Georgia";
    c.fillText("Olin E. Teague Research Center", w / 2, h / 2, w - 10);
  });
  entry.panel(
    u,
    grade + 4.85,
    0.035,
    8.4,
    0.66,
    new T.MeshLambertMaterial({
      map: signMap,
      transparent: true,
      depthWrite: false,
    }),
  );
  // Black steel meridians converge at a tilted axis above the tapered base.
  const [gx, gz] = entry.at(u, 1.13);
  const y = entry.grade(u, 1.13),
    radius = 0.96;
  entry.box(u, y + 0.005, 1.2, 3.66, 0.16, 2.4, "#b9af98");
  m.cyl(gx, y + 0.23, gz, 0.77, 0.84, 0.47, "#a1957a", 12);
  m.cyl(gx, y + 0.63, gz, 0.39, 0.63, 0.41, "#93876e", 12);
  const sphereY = y + 1.71;
  const tilt = new T.Matrix4().makeRotationZ(0.27);
  for (let k = 0; k < 8; k++) {
    const g = new T.TorusGeometry(radius, 0.021, 4, 36);
    g.rotateY((k * Math.PI) / 8);
    g.applyMatrix4(tilt);
    m.add(g, [gx, sphereY, gz], "#515955", [0, entry.yaw, 0]);
  }
  for (const h of [-0.5, 0, 0.5]) {
    const g = new T.TorusGeometry(
      Math.sqrt(radius ** 2 - h ** 2),
      0.021,
      4,
      32,
    );
    g.rotateX(Math.PI / 2);
    g.translate(0, h, 0);
    g.applyMatrix4(tilt);
    m.add(g, [gx, sphereY, gz], "#535a57", [0, entry.yaw, 0]);
  }
  const lobby = edges[1],
    lu = 2.6,
    ly = lobby.grade(lu);
  lobby.box(lu, ly + 1.55, 0.44, 3.78, 3.1, 0.25, "#324246");
  lobby.box(lu, ly + 1.55, 0.6, 0.08, 3.1, 0.075, stone);
  lobby.box(lu, ly + 3.21, 0.52, 4.62, 0.21, 1.1, "#ada994");
  m.finish(parent, cx, 0, cz).name = b.n;
}
export function addOmNeighbors(parent, data, ground) {
  const brick = buffBrick();
  for (const b of data.buildings) {
    if (b.n === "Animal Industries Building") animal(parent, b, ground, brick);
    if (b.n === "Teague Building") teague(parent, b, ground, brick);
  }
}
