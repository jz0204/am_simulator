import * as T from "three";
import { asset } from "../assets.js";
import { Model, shaded } from "./model.js";

// Building 0440, street elevation. The OSM outline includes the open canopy.
// The older survey mesh starts behind the front wing. Its roof and dining
// terrace remain in place. The front wing meets its first wall 24 m back.
const cx = 548,
  cz = -236.2;
const yaw = Math.atan2(-39.8, -48.4),
  c = Math.cos(yaw),
  s = Math.sin(yaw);
const half = Math.hypot(48.4, 39.8) / 2,
  lobby = -4.4;
const columns = [-28, -21, -14, -7, 7, 14, 21, 28];
const benches = [-24.5, -10.5, 10.5, 24.5];
const world = (u, v) => [cx + c * u + s * v, cz - s * u + c * v];
function local(x, z) {
  return [c * (x - cx) - s * (z - cz), s * (x - cx) + c * (z - cz)];
}

export function prepareCommons(building) {
  // Move the collision line from the canopy fascia to the actual lobby doors.
  for (const p of building.r[0]) {
    const [u, v] = local(p[0], p[1]);
    if (Math.abs(v) > 0.15) continue;
    [p[0], p[1]] = world(u, lobby);
  }
}
export function commonsFurnitureBlocked(x, z) {
  if (Math.abs(x - cx) > 30 || Math.abs(z - cz) > 27) return false;
  const [u, v] = local(x, z);
  return (
    (Math.abs(v + 0.55) < 0.55 &&
      columns.some((pos) => Math.abs(pos - u) < 0.56)) ||
    (Math.abs(v + 1.5) < 0.52 && benches.some((pos) => Math.abs(pos - u) < 1.8))
  );
}

export function commonsCameraWalls(add) {
  const corners = [
    [-half, -24],
    [-half, lobby],
    [half, lobby],
    [half, -24],
  ];
  const vertex = ([u, v], y) => {
    const [x, z] = world(u, v);
    return new T.Vector3(x, y, z);
  };
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1],
      b = corners[i];
    add(vertex(a, 1), vertex(b, 1), vertex(b, 8.2));
    add(vertex(a, 1), vertex(b, 8.2), vertex(a, 8.2));
  }
  const canopy = [
    [-half, lobby],
    [half, lobby],
    [half, 0.35],
    [-half, 0.35],
  ];
  for (const [a, b, c] of [
    [0, 1, 2],
    [0, 2, 3],
  ])
    add(
      vertex(canopy[a], 7.55),
      vertex(canopy[b], 7.55),
      vertex(canopy[c], 7.55),
    );
}

function shell(parent, grade) {
  const m = new Model();
  const roof = 8.2,
    low =
      Math.min(
        ...[-half, 0, half].flatMap((u) =>
          [lobby, -24].map((v) => grade(u, v)),
        ),
      ) - 0.6;
  m.box(
    0,
    (low + roof) / 2,
    (lobby - 24) / 2,
    half * 2,
    roof - low,
    24 + lobby,
    "#b6aa96",
  );
  m.box(0, 5.7, lobby + 0.02, half * 2 - 1, 3.65, 0.08, "#617575");
  m.box(
    0,
    7.86,
    (lobby + 0.35) / 2,
    half * 2 + 0.3,
    0.62,
    0.35 - lobby,
    "#aa9f8e",
  );
  m.box(0, 8.19, -11.8, half * 2 + 0.35, 0.13, 24.3, "#c4c2b8");
  for (const u of columns) {
    const foot = grade(u, -0.55) - 0.2;
    m.box(u, (7.55 + foot) / 2, -0.55, 0.63, 7.55 - foot, 0.61, "#d5cbb7");
  }
  const group = m.finish(parent, cx, 0, cz, yaw);
  group.name = "Commons Dining Hall";
  return group;
}

function furnishings(parent, ground, grade, texture) {
  const m = new Model(),
    glass = new T.MeshLambertMaterial({ map: texture });
  const panel = (x, y, z, w, h, rect, angle = 0) => {
    const g = new T.PlaneGeometry(w, h),
      uv = g.attributes.uv;
    const [left, top, right, bottom] = rect;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        (left + uv.getX(i) * (right - left)) / 1024,
        1 - (bottom + uv.getY(i) * (top - bottom)) / 512,
      );
    m.add(g, [x, y, z], null, [0, angle, 0], glass);
  };
  const window = [2, 2, 509, 380],
    door = [514, 2, 1021, 380],
    sign = [2, 386, 1021, 509];
  const frame = "#555b58",
    sill = "#c7bfae";
  const bay = (2 * half) / 18;
  for (let i = 0; i < 18; i++) {
    const x = (i - 8.5) * bay,
      entry = i === 8 || i === 9;
    const low = grade(x, lobby) + (entry ? 0.02 : 0.36),
      high = 7.42;
    panel(
      x,
      (low + high) / 2,
      lobby + 0.075,
      bay - 0.11,
      high - low,
      entry ? door : window,
    );
    m.box(
      x - bay / 2 + 0.04,
      (low + high) / 2,
      lobby + 0.105,
      0.12,
      high - low,
      0.16,
      frame,
    );
    if (!entry) m.box(x, low - 0.06, lobby + 0.09, bay, 0.13, 0.23, sill);
  }
  m.box(0, 7.09, lobby + 0.16, 7.4, 0.83, 0.16, "#695748");
  panel(0, 7.09, lobby + 0.25, 7.2, 0.79, sign);
  for (const u of columns) {
    m.box(u, 7.48, -0.55, 0.78, 0.13, 0.76, "#776f60");
    const y = grade(u, -0.55);
    m.box(u, y + 0.14, -0.55, 0.72, 0.31, 0.7, sill);
  }
  for (const u of benches) {
    const y = grade(u, -1.5);
    for (const du of [-1.04, 1.04])
      m.box(u + du, y + 0.18, -1.5, 0.32, 0.45, 0.57, "#aea896");
    m.box(u, y + 0.46, -1.5, 3.12, 0.19, 0.63, "#d0c6b5");
  }
  // Glazed end returns and a low parapet finish the wing where it joins the
  // older surveyed roof. Keep the roof edge legible from the approach above.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const v = lobby - 2 - 3.85 * i,
        u = side * (half + 0.03),
        base = grade(u, v) + 0.48;
      panel(
        u,
        (base + 7.51) / 2,
        v,
        3.24,
        7.51 - base,
        window,
        (side * Math.PI) / 2,
      );
      m.box(u, base - 0.08, v, 0.23, 0.16, 3.4, sill);
    }
    m.box(side * half, 8.34, -12, 0.24, 0.3, 24.35, "#bcb9af");
  }
  for (const u of [-17, 12]) {
    m.box(u, 8.38, -19, 4.0, 0.46, 1.65, "#9b9d96");
    m.box(u, 8.64, -19, 4.08, 0.09, 1.71, "#ccccc1");
    for (let i = 0; i < 10; i++)
      m.box(u - 1.65 + 0.36 * i, 8.43, -18.16, 0.11, 0.24, 0.04, "#737c79");
  }
  for (let u = -30; u <= 30; u += 3) {
    m.box(u, 7.86, 0.357, 0.026, 0.58, 0.016, "#7b756c");
    if (u % 6 === 0) m.cyl(u, 7.53, -2.6, 0.15, 0.12, 0.045, "#dbc9a5", 10);
  }
  // The lower level opens toward the southeast court as the terrain drops.
  // These two wall planes follow the measured mesh rather than the plan outline.
  for (const [a, b] of [
    [
      [590.75, -151.75],
      [616.5, -173.05],
    ],
    [
      [616.5, -173.05],
      [633.2, -166.75],
    ],
  ]) {
    const [ax, az] = local(...a),
      [bx, bz] = local(...b);
    const length = Math.hypot(bx - ax, bz - az),
      ux = (bx - ax) / length,
      uz = (bz - az) / length;
    const angle = -Math.atan2(uz, ux),
      bays = Math.round(length / 3.5);
    for (let i = 0; i < bays; i++) {
      const along = (length * (i + 0.5)) / bays;
      const x = ax + ux * along - uz * 0.09,
        z = az + uz * along + ux * 0.09;
      const bottom = ground(...world(x, z)) + 0.09,
        top = i === 0 ? 5.5 : 5.72;
      if (top - bottom < 1) continue;
      panel(
        x,
        (bottom + top) / 2,
        z,
        length / bays - 0.22,
        top - bottom,
        i === 0 ? door : window,
        angle,
      );
      m.box(x, top + 0.08, z, length / bays, 0.18, 0.26, sill, angle);
    }
  }
  const group = m.finish(parent, cx, 0, cz, yaw);
  group.name = "Commons lobby and dining terrace";
  return group;
}

export function commonsDining(parent, ground, loader, invalidate, anisotropy) {
  const grade = (u, v) => ground(...world(u, v));
  shell(parent, grade);
  let detail,
    pending,
    wanted = false,
    retryAt = 0;
  function release() {
    for (const mesh of detail.children) {
      mesh.geometry.dispose();
      if (mesh.material !== shaded) {
        mesh.material.map.dispose();
        mesh.material.dispose();
      }
    }
    detail.removeFromParent();
    detail = null;
  }
  return (eye, quality) => {
    const range =
      quality === "mobile"
        ? 125
        : quality === "balanced"
          ? 165
          : quality === "ultra"
            ? 315
            : 230;
    const distance = (eye.x - 573) ** 2 + (eye.y - 5) ** 2 + (eye.z + 203) ** 2;
    // A wider exit radius keeps circling the block from churning GPU buffers.
    wanted = distance < (range + (wanted ? 55 : 0)) ** 2;
    if (!wanted) {
      if (detail) release();
      return;
    }
    if (!detail && !pending && performance.now() >= retryAt) {
      pending = loader
        .loadAsync(asset("/data/materials/commons-lobby.webp"))
        .then((texture) => {
          if (!wanted) {
            texture.dispose();
            return;
          }
          texture.colorSpace = T.SRGBColorSpace;
          texture.anisotropy = Math.min(4, anisotropy);
          detail = furnishings(parent, ground, grade, texture);
          invalidate();
        })
        .catch(() => {
          retryAt = performance.now() + 15000;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}
