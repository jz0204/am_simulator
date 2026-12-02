import * as T from "three";
import { Model } from "./model.js";
import { painted } from "../materials.js";
import { wallFoot } from "../world.js";

export const dumpster = { x: -49.8, z: -912.2, yaw: -2.34 };
const shopfront = 0.82; // University Drive lies southeast of the shops.

function storefront(scene, building, ground, taco) {
  // Straight edges are subdivided in the terrain export. Join the collinear
  // sections before laying out the storefront bays and the continuous awning.
  const ring = building.r[0].filter(([x, z], i, points) => {
    const a = points[(i + points.length - 1) % points.length],
      b = points[(i + 1) % points.length];
    return (
      Math.abs((x - a[0]) * (b[1] - z) - (z - a[1]) * (b[0] - x)) >
      0.12 * Math.hypot(b[0] - a[0], b[1] - a[1])
    );
  });
  const model = new Model({ simplifyAtDistance: true });
  const cx = ring.reduce((n, p) => n + p[0], 0) / ring.length;
  const cz = ring.reduce((n, p) => n + p[1], 0) / ring.length;
  const walls = ring.map(([x, z, top], i) => {
    const [u, v] = ring[(i + 1) % ring.length],
      length = Math.hypot(u - x, v - z);
    const yaw = Math.atan2(z - v, u - x); // local +z points out of these clockwise footprints
    return { x, z, u, v, top, length, yaw, facing: Math.cos(yaw - shopfront) };
  });
  const front = walls
    .filter((w) => w.facing > 0.5)
    .sort((a, b) => b.length - a.length)[0];
  const rear = walls
    .filter((w) => w.facing < -0.5)
    .sort((a, b) => b.length - a.length)[0];
  for (const wall of walls) {
    const { x, z, u, v, top, length, yaw } = wall;
    const mx = (x + u) / 2,
      mz = (z + v) / 2,
      foot = wallFoot(ground, x, z, u, v),
      floor = ground(mx, mz);
    const nx = Math.sin(yaw),
      nz = Math.cos(yaw);
    const block = (at, y, offset, w, h, d, color) =>
      model.box(
        mx - cx + at * nz + offset * nx,
        y,
        mz - cz - at * nx + offset * nz,
        w,
        h,
        d,
        color,
        yaw,
      );
    const accent = taco ? "#714580" : "#bb3831";
    block(
      0,
      (top + foot) / 2,
      -0.07,
      length + 0.03,
      top - foot,
      0.14,
      taco ? "#c5a991" : "#a99c8d",
    );
    block(0, top + 0.09, 0, length + 0.2, 0.18, 0.35, "#403f40");
    block(
      0,
      top - 0.45,
      0.01,
      length,
      0.62,
      0.18,
      taco ? "#94725e" : "#585550",
    );
    if (length < 5) continue;
    model.brickwork(
      mx - cx + nx * 0.04,
      (floor + 0.55 + foot) / 2,
      mz - cz + nz * 0.04,
      length,
      floor + 0.55 - foot,
      0.14,
      yaw,
    );
    const bays = Math.max(1, Math.floor(length / 2.8));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) / bays - 0.5) * length,
        door = wall === front && i === 0;
      if (wall === rear && i % 3 !== 1) continue;
      const bottom = floor + (door ? 0.04 : 0.67),
        head = Math.min(floor + 2.65, top - 0.82);
      if (head <= bottom) continue;
      const width = (length / bays) * 0.78,
        h = head - bottom;
      block(at, bottom + h / 2, 0.05, width, h, 0.12, "#363536");
      block(at, bottom + h / 2, 0.13, width - 0.15, h - 0.13, 0.04, "#607a7b");
      block(at, head - 0.21, 0.16, width - 0.15, 0.28, 0.035, "#839492");
      block(at, head - 0.38, 0.17, width, 0.055, 0.04, "#363536");
      block(at, bottom + h / 2, 0.17, 0.055, h, 0.04, "#363536");
      if (door)
        block(at + 0.15, bottom + 1.0, 0.21, 0.035, 0.4, 0.05, "#cfcbc0");
    }
    if (wall !== front && wall !== rear) continue;
    block(0, top - 0.8, 0.35, length * 0.88, 0.16, 0.84, accent);
    if (wall === front) {
      // A raised sign bay and a projecting eyebrow break up the flat parapet.
      const tower = taco ? "#ba947b" : "#60574c";
      block(0, top + 0.33, -0.2, 6.4, 1.55, 0.55, tower);
      block(0, top + 1.1, -0.2, 6.54, 0.13, 0.7, "#493e37");
      block(0, top - 1.03, 0.64, 6.95, 0.16, 1.5, taco ? "#694775" : "#dba745");
      for (const side of [-1, 1])
        block(
          side * 3.06,
          (floor + top) / 2,
          0.03,
          0.24,
          top - floor,
          0.42,
          tower,
        );
    }
    const w = Math.min(length * 0.86, taco ? 6 : 7.2);
    model.sign(
      mx - cx + nx * 0.19,
      top + (wall === front ? 0.52 : -0.29),
      mz - cz + nz * 0.19,
      w,
      0.85,
      building.n,
      yaw,
      taco ? "#45284e" : "#872c26",
      "#fff5dd",
    );
  }
  const roof = ring[0][2];
  for (const at of [-2.5, 2.5]) {
    model.box(at, roof + 0.31, 0, 1.7, 0.55, 1.2, "#858982", shopfront);
    model.box(at, roof + 0.62, 0, 1.82, 0.085, 1.32, "#b7b7ad", shopfront);
  }
  const root = model.finish(scene, cx, 0, cz);
  root.name = building.n;
}

function dumpsterDecal() {
  return new T.MeshLambertMaterial({
    map: painted(1024, 896, (c, width, height) => {
      // Stack the two broadsides in one atlas and keep a solid margin for mipmaps.
      const cards = [
        {
          paper: "#fff0c9", ink: "#502333", kicker: "THE BEST RESTAURANT",
          title: "Table for two?", line: "Ask for the dumpster view.",
          footer: "NORTHGATE  /  DATE NIGHT",
        },
        {
          paper: "#f3f1d8", ink: "#173c3c", kicker: "THE BEST STUDY PLACE",
          title: "Anime club · 3 AM", line: "Tuesdays. Bring a body pillow.",
          footer: "AFTER HOURS  /  AGGIE LORE",
        },
      ];
      const h = height / cards.length;
      cards.forEach(({ paper, ink, kicker, title, line, footer }, i) => {
        c.save();
        c.translate(0, i * h);
        c.fillStyle = paper;
        c.fillRect(0, 0, width, h);
        c.strokeStyle = ink;
        c.lineWidth = 5;
        c.strokeRect(16, 16, width - 32, h - 32);
        c.fillStyle = ink;
        c.textAlign = "center";
        c.font = "bold 45px sans-serif";
        c.fillText(kicker, width / 2, 83);
        c.fillRect(112, 111, width - 224, 3);
        c.font = "bold 101px Georgia, serif";
        c.fillText(title, width / 2, 229, width - 92);
        c.font = "bold 56px sans-serif";
        c.fillText(line, width / 2, 315, width - 90);
        c.fillRect(18, 351, width - 36, h - 369);
        c.fillStyle = paper;
        c.font = "bold 38px sans-serif";
        c.fillText(footer, width / 2, 403);
        c.restore();
      });
    }),
  });
}

function steelBin(scene, ground) {
  const m = new Model({ simplifyAtDistance: true });
  const { x, z, yaw } = dumpster;
  const shell = new T.BoxGeometry(3, 1.4, 1.62);
  const pos = shell.attributes.position;
  for (let i = 0; i < pos.count; i++)
    if (pos.getY(i) < 0) {
      pos.setX(i, pos.getX(i) * 0.94);
      pos.setZ(i, pos.getZ(i) * 0.85);
    }
  shell.computeVertexNormals();
  m.add(shell, [0, 0.91, 0], "#365c4c");
  for (const side of [-1, 1]) {
    for (const y of [0.88, 1.1])
      m.box(side * 1.57, y, 0, 0.24, 0.05, 1.14, "#526a59");
    m.box(side * 1.68, 0.99, 0, 0.055, 0.25, 1.14, "#3c5546");
    for (const end of [-1, 1]) {
      m.box(side * 1.24, 1.42, end * 0.824, 0.29, 0.08, 0.04, "#d5af66");
      m.box(side * 1.27, 0.42, end * 0.77, 0.21, 0.075, 0.06, "#788471");
    }
    for (const end of [-1, 1]) {
      m.box(side * 1.42, 0.92, end * 0.82, 0.09, 1.38, 0.07, "#6d8269");
      m.add(
        new T.CylinderGeometry(0.13, 0.13, 0.12, 10),
        [side * 1.24, 0.14, end * 0.63],
        "#292c29",
        [0, 0, Math.PI / 2],
      );
    }
    m.add(
      new T.BoxGeometry(1.49, 0.12, 1.73),
      [side * 0.77, 1.74, 0],
      "#242d2a",
      [0.1, 0, 0],
    );
    for (let rib = -2; rib <= 2; rib++)
      m.add(
        new T.BoxGeometry(0.075, 0.075, 1.59),
        [side * 0.77 + rib * 0.24, 1.82, 0],
        "#39413d",
        [0.1, 0, 0],
      );
    m.box(side * 0.78, 1.74, 0.83, 0.39, 0.055, 0.14, "#171f1c");
  }
  m.box(0, 1.59, 0, 3.12, 0.12, 1.74, "#83917c");
  const face = dumpsterDecal();
  for (const end of [1, -1]) {
    const sign = new T.PlaneGeometry(2.52, 1.1);
    const uv = sign.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setY(i, (uv.getY(i) + (end > 0 ? 1 : 0)) / 2);
    m.add(sign, [0, 0.91, end * 0.823], null, [0, end < 0 ? Math.PI : 0, 0], face);
  }
  const root = m.finish(scene, x, ground(x, z), z, yaw);
  root.name = "Taco Bell Dumpster";
}

// Pole signs mark both entrances from across University Drive.
const signs = [
  [-15, -886, true],
  [17, -918, false],
];
function roadsideSign(scene, ground, x, z, taco) {
  const m = new Model({ simplifyAtDistance: true });
  m.cyl(0, 2.25, 0, 0.14, 0.2, 4.6, "#565751");
  m.box(
    0,
    4.55,
    0,
    3.1,
    taco ? 2.05 : 2.28,
    0.27,
    taco ? "#573363" : "#a6382b",
  );
  for (const end of [-1, 1]) {
    const yaw = end > 0 ? 0 : Math.PI;
    if (taco) {
      m.sign(
        0,
        4.55,
        end * 0.145,
        2.94,
        0.9,
        "TACO BELL",
        yaw,
        "#573363",
        "#fff0dc",
      );
    } else {
      for (const center of [-0.48, 0.48]) {
        const arc = [];
        for (let i = 0; i <= 14; i++) {
          const t = (Math.PI * i) / 14;
          arc.push([
            center + 0.48 * Math.cos(t),
            4.04 + 1.2 * Math.sin(t),
            end * 0.19,
          ]);
        }
        m.add(
          new T.TubeGeometry(
            new T.CatmullRomCurve3(arc.map((p) => new T.Vector3(...p))),
            18,
            0.085,
            6,
            false,
          ),
          [0, 0, 0],
          "#ffcd45",
        );
      }
    }
  }
  m.finish(scene, x, ground(x, z), z, shopfront);
}

// Work in metres along the University Drive frontage and toward the street.
function lotPoint(along, across) {
  return [
    -34 + Math.cos(shopfront) * along + Math.sin(shopfront) * across,
    -898 - Math.sin(shopfront) * along + Math.cos(shopfront) * across,
  ];
}
export const northgateCars = [
  [-15, 19, 3],
  [-8.8, 19, 1],
  [19.1, 2, 4],
  [19.1, -7.3, 5],
  [66.5, -13, 0],
].map(([u, v, shade]) => [
  ...lotPoint(u, v),
  u === 19.1 ? shopfront + Math.PI / 2 : shopfront,
  shade,
]);

function forecourt(scene, ground) {
  const model = new Model({ simplifyAtDistance: true });
  const tile = painted(
    192,
    192,
    (ctx, w, h) => {
      const pixels = ctx.createImageData(w, h);
      let seed = 71;
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const value = 110 + (seed >>> 28);
        pixels.data.set([value, value - 2, value - 5, 255], i);
      }
      ctx.putImageData(pixels, 0, 0);
    },
    true,
  );
  const asphalt = new T.MeshLambertMaterial({ map: tile });
  // Short grid spans follow the terrain through the driveways.
  function patch(u, v, w, d, lift, color, material) {
    const geometry = new T.PlaneGeometry(
      w,
      d,
      Math.ceil(w / 2),
      Math.ceil(d / 2),
    );
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const a = u + position.getX(i),
        b = v - position.getY(i);
      const [x, z] = lotPoint(a, b);
      position.setXYZ(i, x + 34, ground(x, z) + lift, z + 898);
      uv.setXY(i, a / 3, b / 3);
    }
    geometry.computeVertexNormals();
    model.add(geometry, [0, 0, 0], color, [0, 0, 0], material);
  }
  patch(23, -4, 88, 55, 0.035, null, asphalt);
  // Keep the middle aisle and both restaurant entrances open.
  for (let i = 0; i <= 6; i++)
    patch(-19.65 + i * 3.1, 19, 0.11, 5.0, 0.062, "#d7ccb2");
  for (let i = 0; i <= 8; i++)
    patch(19.1, -18.15 + i * 3.1, 5.0, 0.11, 0.062, "#d7ccb2");
  for (let i = 0; i <= 5; i++)
    patch(65, -14.6 + i * 3.1, 3.9, 0.11, 0.062, "#d7ccb2");
  patch(1.0, 12.05, 19.2, 3.2, 0.07, "#ccc2ae");
  patch(47.4, 19.58, 12.1, 2.6, 0.07, "#ccc2ae");
  model.finish(scene, -34, 0, -898);
}

const orderBoards = [
  [9, -12.9],
  [49, -30],
].map(([u, v]) => lotPoint(u, v));
function orderBoard(scene, ground, x, z, taco) {
  const m = new Model({ simplifyAtDistance: true });
  m.box(0, 0.88, 0, 0.33, 1.75, 0.34, "#4c4944");
  m.box(0, 1.36, 0, 1.35, 1.26, 0.16, "#3c3a37");
  m.box(0, 2.03, 0.13, 1.52, 0.08, 0.5, "#4c4944");
  m.sign(
    0,
    1.82,
    0.092,
    1.21,
    0.22,
    "ORDER HERE",
    0,
    taco ? "#64416f" : "#8c332c",
  );
  for (const at of [-0.31, 0.31]) {
    m.box(at, 1.28, 0.097, 0.52, 0.72, 0.035, "#ddd5bc");
    m.box(at, 1.46, 0.123, 0.42, 0.24, 0.018, taco ? "#c7914b" : "#c77c43");
    for (let i = 0; i < 3; i++)
      m.box(
        at,
        1.24 - i * 0.09,
        0.123,
        0.37 - i * 0.04,
        0.024,
        0.018,
        "#736454",
      );
  }
  m.finish(scene, x, ground(x, z), z, shopfront + Math.PI);
}

const patio = [lotPoint(-4.4, 12.1), lotPoint(1.2, 12.1)];
function patioTable(scene, ground, x, z, umbrella) {
  const m = new Model({ simplifyAtDistance: true });
  m.cyl(0, 0.77, 0, 0.67, 0.67, 0.085, "#756d60", 16);
  m.cyl(0, 0.4, 0, 0.085, 0.11, 0.75, "#3c3f3c");
  for (let i = 0; i < 3; i++) {
    const theta = (i * 2 * Math.PI) / 3,
      u = 0.84 * Math.cos(theta),
      v = 0.84 * Math.sin(theta);
    m.cyl(u, 0.44, v, 0.23, 0.23, 0.075, "#78566b");
    m.strut([0, 0.17, 0], [u, 0.17, v], 0.042, "#434842");
    m.cyl(u, 0.3, v, 0.04, 0.04, 0.27, "#434842");
  }
  if (umbrella) {
    m.cyl(0, 1.68, 0, 0.035, 0.035, 1.85, "#6d655c");
    m.cyl(0, 2.5, 0, 0.08, 1.5, 0.52, "#7c5271", 8);
    m.cyl(0, 2.23, 0, 1.5, 1.5, 0.09, "#54374d", 8);
  }
  m.finish(scene, x, ground(x, z) + 0.07, z);
}

export function addNorthgate(scene, data, ground) {
  for (const name of ["Taco Bell", "McDonald's"]) {
    const shop = data.buildings.find((b) => b.customExterior && b.n === name);
    if (shop) storefront(scene, shop, ground, name === "Taco Bell");
  }
  forecourt(scene, ground);
  patio.forEach(([x, z], i) => patioTable(scene, ground, x, z, i === 0));
  steelBin(scene, ground);
  orderBoards.forEach(([x, z], i) => orderBoard(scene, ground, x, z, i === 0));
  for (const [x, z, taco] of signs) roadsideSign(scene, ground, x, z, taco);
}

export function northgateBlocked(x, z) {
  if (x < -53 || x > 19 || z < -961 || z > -884) return false;
  const dx = x - dumpster.x,
    dz = z - dumpster.z;
  const c = Math.cos(dumpster.yaw),
    s = Math.sin(dumpster.yaw);
  return (
    (Math.abs(dx * c - dz * s) < 1.56 && Math.abs(dx * s + dz * c) < 0.87) ||
    patio.some(([u, v]) => (x - u) ** 2 + (z - v) ** 2 < 1.03 ** 2) ||
    signs.some(([u, v]) => (x - u) ** 2 + (z - v) ** 2 < 0.2 ** 2) ||
    orderBoards.some(
      ([u, v]) =>
        Math.abs(
          (x - u) * Math.cos(shopfront) - (z - v) * Math.sin(shopfront),
        ) < 0.69 &&
        Math.abs(
          (x - u) * Math.sin(shopfront) + (z - v) * Math.cos(shopfront),
        ) < 0.19,
    )
  );
}
