import * as T from "three";
import { painted, random } from "../materials.js";
import { Model } from "./model.js";

// The library's original, nine-bay elevation faces Academic Plaza. Coordinates
// are metres from the middle of that facade, with +z toward the entry stairs.
const front = [188.6, -290];
const angle = -Math.atan2(28.6, 24);
const cos = Math.cos(angle),
  sin = Math.sin(angle);
const limestone = "#cfc0a8",
  lightStone = "#dcccaf",
  shadowStone = "#b6a48b";
const metal = "#403d35";

function masonryMaterial() {
  const tile = painted(
    384,
    192,
    (ctx, width, height) => {
      const rng = random(756);
      ctx.fillStyle = "#b7aa95";
      ctx.fillRect(0, 0, width, height);
      for (let row = 0; row < 16; row++)
        for (let col = -1; col < 12; col++) {
          const tint = Math.floor(rng() * 14);
          ctx.fillStyle = `rgb(${193 + tint},${171 + tint},${143 + tint})`;
          ctx.fillRect(col * 32 + (row % 2) * 16, row * 12, 31, 10.6);
        }
    },
    true,
  );
  return new T.MeshLambertMaterial({ map: tile });
}

// Lettering is carved into the continuous stone frieze above the capitals.
function inscription() {
  const map = painted(1024, 96, (ctx, w, h) => {
    const name = "CUSHING  LIBRARY";
    ctx.fillStyle = limestone;
    ctx.fillRect(0, 0, w, h);
    ctx.font = "58px Georgia";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < name.length; i++) {
      const x = ((i + 0.5) * w) / name.length;
      ctx.fillStyle = "#e6d8bf";
      ctx.fillText(name[i], x + 1, h * 0.5 + 1.8);
      ctx.fillStyle = "#93806b";
      ctx.fillText(name[i], x, h * 0.5);
    }
  });
  return new T.MeshLambertMaterial({ map });
}

export function addCushing(scene, data, ground) {
  const building = data.buildings.find(
    (b) => b.n === "Cushing Memorial Library",
  );
  if (!building) return { height: () => -Infinity };
  const model = new Model({ simplifyAtDistance: true }),
    masonry = masonryMaterial(),
    letters = inscription();
  const base = ground(...front),
    height = building.r[0][0][2] - base;
  const grade = (x, z) =>
    ground(front[0] + x * cos + z * sin, front[1] - x * sin + z * cos) - base;
  const raw = building.r[0].map(([x, z]) => [
    (x - front[0]) * cos - (z - front[1]) * sin,
    (x - front[0]) * sin + (z - front[1]) * cos,
  ]);
  // Map vertices subdivide straight edges. Rejoin those edges to lay out
  // complete bays from corner to corner on each leg of the T-shaped footprint.
  const ring = raw.filter((p, i) => {
    const a = raw[(i + raw.length - 1) % raw.length],
      b = raw[(i + 1) % raw.length];
    return (
      Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) /
        Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1])) >
      0.16
    );
  });
  const footing = Math.min(...raw.map(([x, z]) => grade(x, z))) - 0.8;
  const belt = height * 0.337,
    crown = height - 1.43;
  const landing = 1.14,
    risers = 8,
    tread = 0.33,
    landingDepth = 0.68,
    halfStairs = 6.04;
  const stairEnd = landingDepth + risers * tread;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / length,
      dz = (b[1] - a[1]) / length;
    const yaw = -Math.atan2(dz, dx),
      primary = Math.abs(a[1]) < 0.15 && Math.abs(b[1]) < 0.15;
    const pos = (s, y, out) => [
      a[0] + s * dx - out * dz,
      y,
      a[1] + s * dz + out * dx,
    ];
    function box(s, y, out, w, h, d, col) {
      model.box(...pos(s, y, out), w, h, d, col, yaw);
    }
    function strip(s, y, out, w, h, col) {
      model.add(new T.PlaneGeometry(w, h), pos(s, y, out), col, [0, yaw, 0]);
    }
    function course(y, h, d, col) {
      box(length / 2, y, d / 2 - 0.03, length + 0.025, h, d, col);
    }

    const wall = new T.PlaneGeometry(length, height - footing);
    const { position, uv } = wall.attributes;
    for (let j = 0; j < uv.count; j++)
      uv.setXY(
        j,
        (length / 2 + position.getX(j)) / 3.15,
        (position.getY(j) + (height + footing) / 2) / 1.32,
      );
    model.add(
      wall,
      pos(length / 2, (height + footing) / 2, -0.025),
      null,
      [0, yaw, 0],
      masonry,
    );
    course((footing + 0.83) / 2, 0.83 - footing, 0.13, shadowStone);
    course(0.85, 0.16, 0.27, limestone);
    course(belt - 0.15, 0.32, 0.24, limestone);
    course(belt + 0.065, 0.14, 0.38, lightStone);
    course(crown + 0.49, 0.99, 0.32, limestone);
    course(crown + 0.035, 0.13, 0.39, shadowStone);
    course(height - 0.31, 0.19, 0.49, shadowStone);
    course(height - 0.16, 0.17, 0.61, lightStone);
    course(height - 0.035, 0.09, 0.66, limestone);

    // Rusticated stone at the entrance storey and thin horizontal bed joints.
    box(
      length / 2,
      (belt + 0.92) / 2,
      0.018,
      length,
      belt - 0.92,
      0.1,
      "#c6b79f",
    );
    for (let y = 1.18; y < belt - 0.38; y += 0.52)
      strip(length / 2, y, 0.095, length, 0.018, "#aa987f");

    const bays = primary ? 9 : Math.max(1, Math.round(length / 4.45)),
      spacing = length / bays;
    const glass = ["#485354", "#505755", "#555b58", "#454f50"];
    function sash(s, y, w, h, cols, rows, seed) {
      box(s, y, 0.097, w + 0.15, h + 0.15, 0.155, "#8b7e6c");
      box(s, y, 0.158, w + 0.065, h + 0.06, 0.115, metal);
      const pane = new T.PlaneGeometry(w - 0.055, h - 0.055).toNonIndexed();
      model.add(pane, pos(s, y, 0.222), glass[seed % glass.length], [
        0,
        yaw,
        0,
      ]);
      const shadow = new T.Color(glass[seed % glass.length]),
        sky = new T.Color("#778787"),
        tint = new T.Color();
      const colors = pane.attributes.color,
        vertices = pane.attributes.position;
      for (let k = 0; k < vertices.count; k++) {
        tint.lerpColors(
          shadow,
          sky,
          T.MathUtils.clamp(0.5 + (vertices.getY(k) - y) / h, 0, 1) * 0.82,
        );
        colors.setXYZ(k, tint.r, tint.g, tint.b);
      }
      if (primary) {
        for (const side of [-1, 1])
          box(
            s + side * (w / 2 + 0.035),
            y,
            0.2,
            0.085,
            h + 0.13,
            0.22,
            "#ad9e87",
          );
        box(s, y + h / 2 + 0.052, 0.17, w + 0.2, 0.095, 0.29, limestone);
      }
      for (let j = 1; j < cols; j++)
        strip(s - w / 2 + (j * w) / cols, y, 0.25, 0.037, h, metal);
      for (let j = 1; j < rows; j++)
        strip(s, y - h / 2 + (j * h) / rows, 0.252, w, 0.041, metal);
      box(s, y - h / 2 - 0.085, 0.148, w + 0.28, 0.11, 0.37, limestone);
    }
    if (length > 5)
      for (let j = 0; j < bays; j++) {
        const s = spacing * (j + 0.5),
          seed = i + j;
        const mainDoor = primary && Math.abs(j - 4) <= 1;
        if (mainDoor) {
          const top = belt - 0.63,
            w = 1.68;
          box(
            s,
            (top + landing) / 2,
            0.1,
            w + 0.28,
            top - landing + 0.24,
            0.2,
            shadowStone,
          );
          box(
            s,
            (top + landing) / 2,
            0.208,
            w,
            top - landing,
            0.065,
            "#46473f",
          );
          for (const side of [-1, 1]) {
            box(
              s + side * 0.405,
              (top + landing) / 2 + 0.08,
              0.25,
              0.738,
              top - landing - 0.34,
              0.04,
              "#53564c",
            );
            box(
              s + side * 0.14,
              landing + 1.02,
              0.32,
              0.036,
              0.36,
              0.065,
              "#ad9472",
            );
            box(
              s + side * (w / 2 + 0.135),
              (top + landing) / 2,
              0.19,
              0.22,
              top - landing + 0.29,
              0.37,
              limestone,
            );
          }
          box(s, top - 0.6, 0.26, w, 0.06, 0.06, metal);
          box(s, top + 0.22, 0.24, w + 0.78, 0.17, 0.49, lightStone);
          // The three overdoors have a projecting cornice on carved consoles.
          for (const side of [-1, 1]) {
            box(
              s + side * 0.98,
              top + 0.055,
              0.255,
              0.17,
              0.24,
              0.36,
              shadowStone,
            );
            model.add(
              new T.TorusGeometry(0.085, 0.024, 4, 8),
              pos(s + side * 0.98, top + 0.12, 0.445),
              limestone,
              [0, yaw, 0],
            );
          }
          box(s, top + 0.39, 0.18, 0.38, 0.39, 0.41, limestone);
        } else {
          const sill = 1.3,
            top = belt - 0.69;
          sash(
            s,
            (sill + top) / 2,
            Math.min(primary ? 1.4 : 1.63, spacing * 0.52),
            top - sill,
            3,
            3,
            seed,
          );
          if (primary) box(s, 0.42, 0.113, 0.88, 0.48, 0.05, "#685f4f");
        }
        for (const [sill, top] of [
          [belt + 0.48, height * 0.62],
          [height * 0.684, crown - 0.27],
        ]) {
          sash(
            s,
            (sill + top) / 2,
            Math.min(primary ? 2.06 : 1.67, spacing * 0.58),
            top - sill,
            3,
            4,
            seed + 1,
          );
        }
        if (primary) {
          box(s, height * 0.65, 0.027, 2.25, 0.65, 0.11, limestone);
          box(s, height * 0.65, 0.09, 2.02, 0.45, 0.052, "#c7b79d");
        }
      }
    if (primary) {
      for (let k = 0; k <= bays; k++) {
        const s = T.MathUtils.clamp(k * spacing, 0.51, length - 0.51);
        const bottom = belt + 0.13,
          top = crown - 0.71;
        box(s, (top + bottom) / 2, 0.14, 0.9, top - bottom, 0.35, limestone);
        box(s, bottom + 0.095, 0.18, 1.04, 0.19, 0.41, lightStone);
        box(s, top + 0.28, 0.16, 1.0, 0.57, 0.44, limestone);
        // Carved leaves and opposed volutes on the engaged Corinthian capitals.
        for (const side of [-1, 1]) {
          model.add(
            new T.TorusGeometry(0.115, 0.032, 4, 9),
            pos(s + side * 0.36, top + 0.43, 0.415),
            shadowStone,
            [0, yaw, 0],
          );
          for (let k = 0; k < 2; k++) {
            const leaf = new T.SphereGeometry(0.12, 5, 3);
            leaf.scale(0.62, 1.49, 0.43);
            leaf.rotateZ(side * (0.32 + k * 0.22));
            model.add(
              leaf,
              pos(s + side * (0.12 + k * 0.16), top + 0.2 + k * 0.1, 0.409),
              k ? lightStone : shadowStone,
              [0, yaw, 0],
            );
          }
        }
        box(s, top + 0.64, 0.18, 1.24, 0.17, 0.5, lightStone);
      }
      for (let s = 0.64; s < length; s += 1.17)
        box(s, height - 0.45, 0.31, 0.22, 0.21, 0.27, lightStone);
      model.add(
        new T.PlaneGeometry(14.8, 0.82),
        pos(length / 2, crown + 0.52, 0.312),
        null,
        [0, yaw, 0],
        letters,
      );
    }
  }
  // Extend each riser to below grade. The centerline and both curb edges sit
  // on different terrain heights around the front of the library.
  const stairFoot =
    Math.min(...[-halfStairs, 0, halfStairs].map((x) => grade(x, stairEnd))) -
    0.18;
  const landingBack = -0.08;
  model.box(
    0,
    (landing + stairFoot) / 2,
    (landingBack + landingDepth) / 2,
    halfStairs * 2,
    landing - stairFoot,
    landingDepth - landingBack,
    limestone,
  );
  for (let k = 0; k < risers; k++) {
    const z = landingDepth + (k + 0.5) * tread,
      y = landing - ((k + 1) * landing) / risers;
    model.box(
      0,
      (y + stairFoot) / 2,
      z,
      halfStairs * 2,
      y - stairFoot,
      tread + 0.005,
      limestone,
    );
    model.box(
      0,
      y - 0.025,
      z + tread / 2,
      halfStairs * 2,
      0.05,
      0.045,
      lightStone,
    );
  }
  for (const x of [-5.9, -2.04, 2.04, 5.9]) {
    const small = [x, 0.87, stairEnd - 0.1],
      large = [x, landing + 0.88, landingDepth - 0.05];
    model.strut(small, large, 0.034, metal, 7);
    model.strut(large, [x, landing + 0.88, 0.13], 0.034, metal, 7);
    model.strut([x, 0.02, stairEnd - 0.1], small, 0.029, metal, 7);
    model.strut([x, landing, landingDepth - 0.05], large, 0.029, metal, 7);
    model.strut([x, landing, 0.13], [x, landing + 0.88, 0.13], 0.029, metal, 7);
  }
  // A pair of opal lamps brackets the raised landing in archival street views.
  for (const side of [-1, 1]) {
    const x = side * 5.77,
      z = 0.37;
    model.box(x, landing + 0.1, z, 0.48, 0.2, 0.52, shadowStone);
    model.cyl(x, landing + 0.33, z, 0.13, 0.18, 0.26, metal, 10);
    model.cyl(x, landing + 1.52, z, 0.066, 0.094, 2.12, metal, 10);
    model.cyl(x, landing + 2.62, z, 0.14, 0.09, 0.15, metal, 10);
    const globe = new T.LatheGeometry(
      [
        [0.07, 0],
        [0.14, 0.05],
        [0.215, 0.26],
        [0.177, 0.39],
        [0.1, 0.46],
      ].map(([r, y]) => new T.Vector2(r, y)),
      10,
    );
    model.add(globe, [x, landing + 2.69, z], "#f5e3b9");
    model.cyl(x, landing + 3.17, z, 0.065, 0.14, 0.09, "#827455", 10);
    model.cyl(x, landing + 3.25, z, 0.012, 0.05, 0.07, metal, 8);
  }
  const group = model.finish(scene, front[0], base, front[1], angle);
  group.name = "Cushing Memorial Library";
  for (const mesh of group.children)
    if (mesh.material === letters) mesh.castShadow = false;
  return {
    height(x, z) {
      const dx = x - front[0],
        dz = z - front[1],
        u = dx * cos - dz * sin,
        v = dx * sin + dz * cos;
      if (Math.abs(u) > halfStairs || v < landingBack || v > stairEnd)
        return -Infinity;
      const step = Math.max(0, Math.ceil((v - landingDepth) / tread));
      return base + landing * (1 - step / risers);
    },
  };
}
