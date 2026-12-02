import * as T from "three";
import { Model } from "./model.js";
import { facade, painted } from "../materials.js";

// OSM 260795121. University Center photo 9303753598 shows the canopy and fins;
// TAMU Research 5390835870 shows the two-storey gallery on the fountain side.
export function addRudder(scene, data, ground) {
  const building = data.buildings.find((b) => b.n === "Rudder Tower");
  if (!building) return;
  const ring = building.r[0],
    [first, next] = ring;
  const yaw = Math.atan2(first[1] - next[1], next[0] - first[0]);
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const crownY = Math.max(...ring.map((p) => p[2])) + 0.55;
  const xs = ring.map(([x, z]) => x * cos - z * sin),
    zs = ring.map(([x, z]) => x * sin + z * cos);
  const width = Math.max(...xs) - Math.min(...xs),
    depth = Math.max(...zs) - Math.min(...zs);
  const midX = Math.min(...xs) + width / 2,
    midZ = Math.min(...zs) + depth / 2;
  const x = midX * cos + midZ * sin,
    z = -midX * sin + midZ * cos;
  const grade = ground(x, z),
    height = crownY - grade;
  const footing =
    Math.min(...ring.map(([u, v]) => ground(u, v))) - grade - 0.16;
  const model = new Model({ simplifyAtDistance: true }),
    windows = facade("glass");
  const concrete = "#d5cfc2",
    edge = "#e0d9cc",
    sill = "#adaba1",
    soffit = "#9e9685";
  const cornerWidth = width * 0.21,
    cornerDepth = depth * 0.21;
  const deck = 6.23,
    crown = height - 1.65,
    gallery = height - 6.4;
  const start = deck + 1.0,
    floors = 8,
    storey = (gallery - start) / floors;
  const pillarColors = ["#b5a387", "#b7a68d", "#b9a98e", "#b3a189"];

  // Changes to the measured ring and site elevation carry through every face.
  // Recess the lobby glazing inside the same footprint used by navigation.
  model.box(0, footing + 0.15, 0, width - 0.12, 0.3, depth - 0.12, sill);
  model.box(
    0,
    (deck + footing) / 2,
    0,
    width - 1.6,
    deck - footing,
    depth - 1.6,
    "#655f54",
  );
  model.box(0, deck + 0.1, 0, width, 0.38, depth, concrete);
  model.box(0, deck + 0.34, 0, width - 0.34, 0.11, depth - 0.34, soffit);
  model.box(
    0,
    (crown + deck) / 2,
    0,
    width - 3.6,
    crown - deck,
    depth - 3.6,
    "#716d64",
  );

  // Broad buff corner pylons are set behind the projecting white frame. Each
  // casting has an actual narrow reveal between sections in the sunlight.
  const courses = 12,
    pylonTop = crown - 0.83,
    course = (pylonTop - deck) / courses;
  for (const side of [-1, 1])
    for (const end of [-1, 1]) {
      const px = side * ((width - cornerWidth) / 2 - 0.56),
        pz = end * ((depth - cornerDepth) / 2 - 0.56);
      model.box(
        px,
        (pylonTop + deck) / 2,
        pz,
        cornerWidth - 0.05,
        pylonTop - deck,
        cornerDepth - 0.05,
        "#968a76",
      );
      for (let row = 0; row < courses; row++) {
        const tone =
          pillarColors[(row + (side + 1) + (end + 1)) % pillarColors.length];
        model.box(
          px,
          deck + (row + 0.5) * course,
          pz,
          cornerWidth,
          course - 0.035,
          cornerDepth,
          tone,
        );
      }
    }

  const lettering = painted(512, 64, (ctx, w, h) => {
    ctx.fillStyle = "#35342f";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 40px Georgia,serif";
    ctx.fillText("J. Earl Rudder Tower", w / 2, h / 2);
  });
  const namePlate = new T.MeshLambertMaterial({
    map: lettering,
    alphaTest: 0.3,
  });
  for (let face = 0; face < 4; face++) {
    const a = (face * Math.PI) / 2,
      long = face % 2 === 0;
    const span = long ? width : depth,
      front = (long ? depth : width) / 2;
    const clear = span - 2 * (long ? cornerWidth : cornerDepth);
    const origin = (u, y, v) => [
      u * Math.cos(a) + v * Math.sin(a),
      y,
      v * Math.cos(a) - u * Math.sin(a),
    ];
    const box = (u, y, v, w, h, d, color) =>
      model.box(...origin(u, y, v), w, h, d, color, a);
    // Use the campus glazing's existing sky reflections and night-room shader.
    function ribbon(low, high, w, v, row, bays) {
      const g = new T.PlaneGeometry(w, high - low),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          face * 13 + (uv.getX(i) * bays) / 6,
          row + 0.21 + uv.getY(i) * 0.54,
        );
      model.add(g, origin(0, (low + high) / 2, v), null, [0, a, 0], windows);
      for (let j = 1; j < bays; j++)
        box(
          w * (j / bays - 0.5),
          (low + high) / 2,
          v + 0.055,
          0.067,
          high - low,
          0.11,
          "#484c49",
        );
    }

    // Glazed street entrance, deep lintel and the conference gallery above.
    const lobbyW = span - 2.3;
    ribbon(footing + 0.21, 2.83, lobbyW, front - 0.74, face + 1, 8);
    box(0, 3.12, front - 0.35, span - 0.05, 0.58, 0.72, concrete);
    ribbon(3.45, 5.35, lobbyW, front - 0.73, face + 3, 9);
    box(0, 5.76, front - 0.34, span - 0.06, 0.8, 0.72, concrete);
    for (const col of long ? [-1, -0.28, 0.28, 1] : [-1, 0, 1]) {
      const u = col * (span / 2 - 1.06);
      box(
        u,
        (footing + 2.9) / 2,
        front - 0.37,
        0.53,
        2.9 - footing,
        0.72,
        "#b6a789",
      );
    }
    if (long) {
      // Leave the plaza and the separate theatre untouched by keeping the
      // entrance canopy within the tower's surveyed exterior line.
      const canopyWidth = clear * 0.82;
      box(0, 3.01, front - 0.13, canopyWidth, 0.66, 0.72, edge);
      model.add(
        new T.PlaneGeometry(4.2, 0.53),
        origin(0, 3.04, front + 0.237),
        null,
        [0, a, 0],
        namePlate,
      );
      box(0, 1.3, front - 0.66, 2.4, 2.6, 0.08, "#4b5250");
      for (const sign of [-1, 1])
        box(0.095 * sign, 1.2, front - 0.58, 0.035, 0.37, 0.08, sill);
    }

    // Upright cream cheeks frame one tall, deeply inset bay on each elevation.
    for (const side of [-1, 1]) {
      const u = side * (clear / 2 + 0.28);
      box(
        u,
        (deck + crown + 0.45) / 2,
        front - 0.1,
        0.6,
        crown + 0.45 - deck,
        1.02,
        concrete,
      );
      for (let j = 1; j <= floors; j++)
        box(u, start + storey * j, front + 0.422, 0.6, 0.033, 0.035, sill);
    }
    for (let j = 0; j < floors; j++) {
      const low = start + j * storey,
        h = storey * 0.62;
      box(0, low - 0.18, front - 0.67, clear + 0.05, 0.36, 1.12, soffit);
      ribbon(
        low,
        low + h,
        clear,
        front - 0.97,
        12 + j,
        Math.max(5, Math.round(clear / 2.2)),
      );
      // The edge projects forward and leaves a thin dark soffit below each band.
      const head = storey - h - 0.27;
      box(
        0,
        low + h + head / 2,
        front - 0.58,
        clear + 0.05,
        head,
        0.96,
        concrete,
      );
      box(0, low + storey - 0.24, front - 0.4, clear + 0.06, 0.16, 1.12, edge);
    }
    ribbon(
      gallery - 0.09,
      crown - 0.12,
      clear,
      front - 0.88,
      25,
      Math.max(6, Math.round(clear / 2.1)),
    );
    box(0, gallery + 0.18, front - 0.42, clear + 0.06, 0.26, 1.12, concrete);
    box(0, crown - 0.16, front - 0.54, clear + 0.12, 0.26, 1.12, soffit);
  }

  // The pale, shallow square cap projects over the corner pylons.
  model.box(0, crown - 0.02, 0, width + 0.19, 0.18, depth + 0.19, soffit);
  model.box(
    0,
    (height + crown) / 2,
    0,
    width + 0.24,
    height - crown,
    depth + 0.24,
    concrete,
  );
  model.box(0, height + 0.035, 0, width + 0.31, 0.07, depth + 0.31, "#a5a49b");
  const root = model.finish(scene, x, grade, z, yaw);
  root.name = "Rudder Tower";
  return root;
}
