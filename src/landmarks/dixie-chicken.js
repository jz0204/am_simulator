// University Drive faces southeast. The west end of College Station building
// 31186 is the Chicken; the gap to 31195 is Bottle Cap Alley. Local +z faces
// University Drive and local +x runs along the storefront toward College Ave.
import * as T from "three";
import { Model } from "./model.js";
import { painted, random } from "../materials.js";

const origin = [-415.8, -447.6];
const angle = Math.atan2(0.718, 0.696);
const c = Math.cos(angle),
  s = Math.sin(angle);
const world = (x, z) => [origin[0] + x * c + z * s, origin[1] - x * s + z * c];
const local = (x, z) => [
  (x - origin[0]) * c - (z - origin[1]) * s,
  (x - origin[0]) * s + (z - origin[1]) * c,
];
const survey = [
  [-403.6, -457.3],
  [-408.9, -451.4],
  [-410.5, -452.8],
  [-415.8, -447.6],
  [-448.2, -480.8],
  [-438.1, -491.2],
  [-404, -459.6],
  [-404.9, -458.7],
];
const outline = survey.map((p) => local(...p));
const bean = [
  [-418.7, -443.7],
  [-439.7, -466.2],
  [-442.7, -463.1],
  [-421.8, -440.8],
].map((p) => local(...p));
// This is the shared party wall between city footprints 31186 and 31187.
const side = ([x, z]) => (x + 404) * 31.6 - (z + 459.6) * 34.1;
function remainingRow(ring) {
  const result = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      da = side(a),
      db = side(b);
    if (da >= 0) result.push(a);
    if (Math.sign(da) * Math.sign(db) < 0)
      result.push(a.map((v, j) => v + ((b[j] - v) * da) / (da - db)));
  }
  return result;
}

export function prepareDixieChicken(buildings) {
  const row = buildings[158],
    dry = buildings[356];
  if (!row?.frontage || dry?.frontage?.label !== "The Dry Bean") return;
  // The OSM block is one footprint for several businesses. Retain all the
  // other tenants, then add only the enclosed part as the accessible porch
  // and the alley have no walls crossing them.
  row.r = row.r.map(remainingRow).filter((r) => r.length >= 3);
  const body = outline.map(([x, z]) =>
    world(x, z > -1 && x < 7.5 ? z - 1.85 : z),
  );
  const groundWalls = [
    [world(2.3, 0.25), world(7.2, 0.25)],
    [world(2.3, 0.25), world(2.3, -0.55)],
    [world(7.2, 0.25), world(7.2, -0.55)],
  ];
  buildings.push({
    n: "Dixie Chicken",
    groundWalls,
    s: "wood",
    customExterior: true,
    r: [body.map(([x, z]) => [x, z, dry.r[0][0][2]])],
  });
  delete dry.frontage;
  dry.customExterior = true;
}

const texels = {
  timber: [0, 0, 512, 640],
  caps: [512, 0, 512, 512],
  brick: [0, 640, 512, 112],
  headline: [5, 775, 1010, 220],
  door: [555, 595, 456, 143],
  clabber: [1050, 20, 424, 218],
  burgers: [1050, 250, 424, 105],
  crest: [550, 515, 92, 78],
  soda: [654, 515, 345, 73],
  bean: [1034, 383, 480, 222],
  house: [1060, 638, 174, 235],
  ale: [1260, 640, 203, 265],
};
// Wood, caps and lettering share one atlas. These are original drawings,
// including the Western sign, rather than reproductions of the reference photos.
function surfaceAtlas() {
  const tex = painted(1536, 1024, (ctx) => {
    const rng = random(3071974);
    ctx.fillStyle = "#5c493b";
    ctx.fillRect(0, 0, 1536, 1024);
    // Use the part of the bottom-left band not occupied by the headline for the brick tile.
    const timber = [
      "#938571",
      "#917e65",
      "#867663",
      "#a8967d",
      "#817362",
      "#958575",
      "#827666",
    ];
    for (let j = 0; j < 12; j++) {
      const x = Math.floor((j * 512) / 12),
        w = Math.ceil(512 / 12);
      ctx.fillStyle = timber[j % timber.length];
      ctx.fillRect(x, 0, w, 640);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, 0, w, 640);
      ctx.clip();
      for (let i = 0; i < 74; i++) {
        const gx = x + rng() * w,
          gy = rng() * 780 - 140,
          length = 26 + rng() * 480;
        ctx.strokeStyle =
          rng() < 0.5 ? "rgba(49,39,34,.19)" : "rgba(234,209,174,.23)";
        ctx.lineWidth = 0.45 + rng() * 1.5;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.bezierCurveTo(
          gx + 2,
          gy + length * 0.34,
          gx - 2.8,
          gy + length * 0.6,
          gx + rng() * 3 - 1.5,
          gy + length,
        );
        ctx.stroke();
      }
      for (let i = 0; i < 2; i++) {
        const kx = x + 8 + rng() * (w - 16),
          ky = 58 + rng() * 495;
        ctx.strokeStyle = "rgba(59,45,37,.46)";
        for (const r of [1.5, 3.8, 6]) {
          ctx.beginPath();
          ctx.ellipse(kx, ky, r, r * 2.4, 0.1, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.fillStyle = "rgba(42,36,31,.65)";
      ctx.fillRect(x, 0, 1.6, 640);
      for (const y of [30, 320, 602]) ctx.fillRect(x + 7, y, 2, 2);
      ctx.restore();
    }
    ctx.fillStyle = "#715b45";
    ctx.fillRect(512, 0, 512, 512);
    // Bottle crowns seen from above, at roughly 3 cm across on the ground.
    const shades = [
      "#8f6950",
      "#a18567",
      "#aa9480",
      "#c9b7a0",
      "#997044",
      "#725a4c",
      "#b9a98f",
      "#aa905d",
      "#82634f",
      "#aba598",
      "#715f55",
      "#816052",
      "#906957",
    ];
    ctx.save();
    ctx.beginPath();
    ctx.rect(512, 0, 512, 512);
    ctx.clip();
    for (let y = -9; y < 527; y += 8)
      for (let x = -10; x < 529; x += 9) {
        const px = 512 + x + (y % 2 ? 3 : 0) + rng() * 7,
          py = y + rng() * 7,
          r = 3.6 + rng() * 3;
        ctx.fillStyle = shades[Math.floor(rng() * shades.length)];
        ctx.beginPath();
        for (let k = 0; k < 20; k++) {
          const a = (Math.PI * k) / 10,
            d = r * (k % 2 ? 0.88 : 1);
          const xx = px + Math.cos(a) * d,
            yy = py + Math.sin(a) * d * 0.83;
          if (k) ctx.lineTo(xx, yy);
          else ctx.moveTo(xx, yy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#615549";
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = "rgba(243,228,195,.57)";
        ctx.beginPath();
        ctx.arc(px, py, r * 0.7, 3.5, 5.6);
        ctx.stroke();
      }
    ctx.restore();
    const brick = texels.brick;
    ctx.fillStyle = "#8b5b4c";
    ctx.fillRect(...brick);
    for (let y = 640; y < 752; y += 14)
      for (let x = -28 + (((y - 640) / 14) % 2) * 28; x < 512; x += 56) {
        ctx.fillStyle = ["#914f43", "#9c574b", "#965447", "#a05e4e", "#96513f"][
          Math.floor(rng() * 5)
        ];
        ctx.fillRect(
          Math.max(0, x) + 1,
          y + 1,
          Math.min(54, x < 0 ? 26 : 512 - x - 1),
          12,
        );
      }
    function board(key, paper, ink, words) {
      const [x, y, w, h] = texels[key];
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      words.forEach(([line, size, py]) => {
        ctx.font = "bold " + size + "px Georgia, serif";
        ctx.fillStyle = ink;
        ctx.fillText(line, w / 2, py * h, w - 22);
      });
      ctx.restore();
    }
    function western(key) {
      const [x, y, w, h] = texels[key];
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#e3d2a6";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#423f35";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(5, 5, w - 10, h - 10);
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          ctx.save();
          ctx.translate(sx < 0 ? 15 : w - 15, sy < 0 ? 15 : h - 15);
          ctx.scale(-sx, -sy);
          ctx.beginPath();
          ctx.moveTo(0, 28);
          ctx.quadraticCurveTo(0, 0, 28, 0);
          ctx.stroke();
          ctx.restore();
        }
      const word = "DIXIE CHICKEN",
        fontH = h * 0.79;
      ctx.font = "900 " + fontH + "px Georgia, serif";
      ctx.textBaseline = "middle";
      const scale = (w * 0.88) / ctx.measureText(word).width;
      ctx.translate(w * 0.06, h * 0.5);
      ctx.scale(scale, 1);
      for (const ch of word) {
        const width = ctx.measureText(ch).width;
        ctx.lineWidth = fontH * 0.053;
        ctx.strokeStyle = "#3e3941";
        ctx.strokeText(ch, 2, 7);
        ctx.lineWidth = fontH * 0.022;
        ctx.strokeStyle = "#34302a";
        ctx.strokeText(ch, 0, 0);
        const gr = ctx.createLinearGradient(0, -fontH * 0.32, 0, fontH * 0.33);
        gr.addColorStop(0, "#9c3c26");
        gr.addColorStop(0.42, "#bb5f38");
        gr.addColorStop(0.48, "#dec492");
        gr.addColorStop(1, "#d8c599");
        ctx.fillStyle = gr;
        ctx.fillText(ch, 0, 0);
        ctx.translate(width, 0);
      }
      ctx.restore();
    }
    western("headline");
    western("door");
    board("crest", "#d8cda9", "#413b31", [
      ["DIXIE", 14, 0.17],
      ["CHICKEN", 13, 0.82],
    ]);
    ctx.save();
    ctx.translate(595, 555);
    ctx.fillStyle = "#8e492d";
    ctx.beginPath();
    ctx.ellipse(-1, 0, 8, 5.4, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(5, -5, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, 1);
    ctx.quadraticCurveTo(-18, -17, -16, -3);
    ctx.quadraticCurveTo(-15, -8, -10, 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#413b31";
    ctx.lineWidth = 1.5;
    for (const x of [-3, 2]) {
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x - 1, 9);
      ctx.lineTo(x + 2, 9);
      ctx.stroke();
    }
    ctx.restore();
    board("soda", "#905842", "#e5cca4", [["ROYAL CROWN COLA", 32, 0.51]]);
    board("clabber", "#aa8a53", "#483927", [
      ["CLABBER", 66, 0.27],
      ["GIRL", 74, 0.56],
      ["BAKING POWDER", 30, 0.86],
    ]);
    board("burgers", "#493b33", "#eac477", [["BURGERS", 65, 0.53]]);
    board("bean", "#777766", "#e8dcc0", [
      ["DRY BEAN", 73, 0.34],
      ["SALOON", 63, 0.7],
    ]);
    board("house", "#c1b18c", "#683c32", [
      ["HOUSE", 39, 0.3],
      ["RULES", 44, 0.53],
    ]);
    board("ale", "#694735", "#c49a63", [
      ["COLD", 41, 0.29],
      ["BEER", 57, 0.54],
    ]);
  });
  return new T.MeshLambertMaterial({ map: tex, side: T.DoubleSide });
}

export function addDixieChicken(scene, ground) {
  const model = new Model({ simplifyAtDistance: true }),
    atlas = surfaceAtlas();
  const grade = (x, z) => ground(...world(x, z));
  const base = grade(4, 0),
    wallTop = base + 4.25;
  function face(key, points, fraction = 1) {
    const [x, y, w, h] = texels[key],
      lo = (x + 2) / 1536,
      hi = (x + 2 + (w - 4) * fraction) / 1536,
      bottom = 1 - (y + h - 2) / 1024,
      top = 1 - (y + 2) / 1024;
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute(
        [lo, bottom, hi, bottom, hi, top, lo, top],
        2,
      ),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    model.add(g, [0, 0, 0], null, undefined, atlas);
  }
  function wall(key, a, b, y0, y1, tile = 2.65) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz);
    for (let d = 0; d < len; d += tile) {
      const stop = Math.min(d + tile, len),
        span = stop - d;
      const v = (k) => [a[0] + (dx * k) / len, a[1] + (dz * k) / len];
      const [[x, z], [u, t]] = [v(d), v(stop)];
      face(
        key,
        [
          [x, y0, z],
          [u, y0, t],
          [u, y1, t],
          [x, y1, z],
        ],
        span / tile,
      );
    }
  }
  function plaque(key, x, y, z, w, h) {
    face(key, [
      [x - w / 2, y - h / 2, z],
      [x + w / 2, y - h / 2, z],
      [x + w / 2, y + h / 2, z],
      [x - w / 2, y + h / 2, z],
    ]);
  }
  function roof(ring, height, color) {
    const pts = ring.map(([x, z]) => new T.Vector2(x, -z));
    const poly = new T.BufferGeometry(),
      vs = [];
    for (const ids of T.ShapeUtils.triangulateShape(pts, []))
      for (const id of ids) vs.push(ring[id][0], height, ring[id][1]);
    poly.setAttribute("position", new T.Float32BufferAttribute(vs, 3));
    poly.setAttribute(
      "uv",
      new T.Float32BufferAttribute(new Float32Array((vs.length / 3) * 2), 2),
    );
    poly.computeVertexNormals();
    model.add(poly, [0, 0, 0], color);
  }
  const shell = outline.map(([x, z]) => [x, z > -1 && x < 7.5 ? z - 1.85 : z]);
  const floor = Math.min(...shell.map((p) => grade(...p))) - 0.25;
  for (let i = 1; i < shell.length; i++)
    wall("timber", shell[i], shell[(i + 1) % shell.length], floor, wallTop);
  roof(shell, wallTop - 0.1, "#746d60");
  // Two stepped, timber-clad false fronts enclose a deeply shaded walk-up.
  // Its left bay is the original bar and carries the illustrated sign.
  const box = (x, y, z, w, h, d, color) =>
    model.box(x, base + y, z, w, h, d, color);
  const timber = ["#7c6752", "#8e7760", "#71604d", "#846e55", "#99816a"];
  function porch(x1, x2, z, height) {
    const w = x2 - x1,
      mid = (x1 + x2) / 2,
      back = z - 1.74,
      front = z + 0.13;
    wall("timber", [x1, back], [x2, back], base + 2.98, base + height);
    box(mid, height + 0.025, back, w + 0.06, 0.1, 0.15, "#71634f");
    // Weathered zinc roof slopes towards the footpath.
    const g = new T.BoxGeometry(w + 0.2, 0.105, 2.03);
    model.add(g, [mid, base + 2.98, z - 0.8], "#756653", [0.105, 0, 0]);
    box(mid, 2.85, front, w + 0.16, 0.17, 0.12, "#594b3d");
    box(mid, 2.8, front - 0.2, w + 0.1, 0.14, 0.16, "#765f47");
    for (let k = x1 + 0.15; k < x2; k += 0.27) {
      model.strut(
        [k, base + 3.15, back - 0.08],
        [k, base + 2.936, front + 0.055],
        0.017,
        "#988975",
        4,
      );
    }
    for (let k = x1 + 0.26; k < x2; k += 1.4) {
      model.strut(
        [k, base + 3.03, back],
        [k, base + 2.82, front],
        0.06,
        "#67533f",
        4,
      );
    }
    // Irregular log stanchions leave a clear opening in front of the doors.
    const left = x1 + 2.22,
      right = x2 - 0.22;
    for (let n = 0; n < 3; n++) {
      const x = left + ((right - left) * n) / 2;
      model.strut(
        [x, base + 0.04, front],
        [x + 0.045 * (n % 2 ? 1 : -1), base + 2.85, front],
        0.105,
        timber[(n + 1) % 5],
        7,
      );
    }
    for (const end of [left, right]) {
      box(end, 0.88, front - 0.4, 0.14, 0.15, 0.85, timber[0]);
      model.cyl(
        end,
        base + 0.48,
        front - 0.79,
        0.072,
        0.087,
        0.86,
        timber[3],
        7,
      );
    }
    box(
      (left + right) / 2,
      0.9,
      front,
      right - left + 0.2,
      0.17,
      0.18,
      timber[1],
    );
    for (let k = left + 0.45; k < right - 0.13; k += 0.53)
      model.strut(
        [k + 0.025, base + 0.08, front],
        [k - 0.04, base + 0.84, front],
        0.063,
        timber[Math.round(k) % 5],
        6,
      );
    box(mid, -0.15, z - 0.78, w, 0.33, 1.83, "#746350");
    for (let k = x1 + 0.12; k < x2; k += 0.22)
      box(
        k,
        0.035,
        z - 0.78,
        0.215,
        0.075,
        1.83,
        timber[Math.floor(k * 8) % 5],
      );
    // An actual porch bench under the advertising boards.
    const length = Math.max(1, w - 3.05);
    box(right - length / 2, 0.44, back + 0.34, length, 0.1, 0.42, timber[0]);
    box(right - length / 2, 0.83, back + 0.16, length, 0.31, 0.085, timber[2]);
    for (let k = right - 0.2; k > right - length; k -= 1.45)
      box(k, 0.22, back + 0.3, 0.1, 0.43, 0.33, "#594837");
  }
  porch(0.08, 7.42, 0.12, 4.62);
  // The neighboring section is the old sign wall, largely flush with the
  // street. Only its central service entrance has a small metal eyebrow.
  wall("timber", [7.51, 2.18], [15.43, 2.03], floor, base + 4.38);
  box(11.45, 4.42, 2.14, 8.06, 0.1, 0.19, "#756959");
  box(11.45, 2.34, 2.29, 2.54, 0.13, 0.79, "#786f5e");
  plaque("crest", 8.39, base + 3.66, 2.19, 1.4, 1.16);
  plaque("soda", 13.93, base + 3.4, 2.13, 2.31, 0.62);
  plaque("burgers", 10.35, base + 3.34, 2.17, 1.05, 0.24);
  plaque("ale", 14.05, base + 1.91, 2.12, 0.77, 1.02);
  plaque("house", 12.57, base + 1.86, 2.14, 0.54, 0.75);
  wall("timber", [0.08, -1.64], [0.08, -3.55], base + 4.21, base + 4.62);
  wall("timber", [7.48, 2.22], [7.48, 0.38], floor, base + 4.38);
  plaque("headline", 3.72, base + 3.94, -1.565, 6.22, 1.1);
  plaque("door", 1.22, base + 2.47, -1.6, 1.78, 0.46);
  plaque("clabber", 5.1, base + 1.87, -1.61, 1.42, 0.8);
  plaque("burgers", 6.75, base + 2.0, -1.59, 0.85, 0.24);
  plaque("ale", 8.23, base + 1.73, 2.2, 0.55, 0.75);
  for (const [x, z] of [
    [1.23, -1.58],
    [11.05, 2.2],
  ]) {
    box(x, 1.11, z, 1.73, 2.2, 0.1, "#6d6f68");
    for (const d of [-0.406, 0.406]) {
      box(x + d, 1.14, z + 0.065, 0.735, 2.0, 0.055, "#384b4d");
      box(x + d, 1.69, z + 0.097, 0.7, 0.91, 0.022, "#617978");
      for (const y of [0.18, 0.39, 0.59, 1.02])
        box(x + d, y, z + 0.11, 0.76, 0.045, 0.045, "#b5b3a6");
    }
    for (const d of [-0.85, 0, 0.85])
      box(x + d, 1.12, z + 0.107, 0.046, 2.16, 0.045, "#c2bfb2");
  }
  for (const x of [0.18, 2.33, 6.22]) {
    box(x, 2.35, -1.55, 0.14, 0.27, 0.16, "#e5c281");
    box(x, 2.52, -1.55, 0.21, 0.08, 0.22, "#51483a");
    box(x, 2.18, -1.55, 0.17, 0.05, 0.18, "#584c3d");
  }
  // The Dry Bean's red brick side and timber front form the opposite alley wall.
  const beanTop = grade(...bean[0]) + 3.74,
    beanBase = Math.min(...bean.map((p) => grade(...p))) - 0.22;
  for (let i = 0; i < bean.length; i++) {
    const a = bean[i],
      b = bean[(i + 1) % bean.length];
    if (i === 3) wall("timber", a, b, beanBase, beanTop);
    else {
      for (let low = beanBase; low < beanTop; low += 0.7)
        wall("brick", a, b, low, Math.min(low + 0.7, beanTop), 3.2);
    }
  }
  roof(bean, beanTop - 0.045, "#796e60");
  const dryX = (bean[0][0] + bean[3][0]) / 2,
    dryZ = (bean[0][1] + bean[3][1]) / 2 + 0.14;
  const dryY = grade(dryX, dryZ);
  model.box(dryX, dryY + 1.1, dryZ, 1.24, 2.2, 0.18, "#705d4a");
  model.box(dryX, dryY + 1.82, dryZ + 0.11, 0.72, 0.52, 0.06, "#3e4a48");
  model.box(dryX, dryY + 2.54, dryZ + 0.13, 3.78, 0.12, 0.67, "#796c56");
  plaque("bean", dryX, dryY + 3.12, dryZ + 0.1, 3.18, 0.86);
  plaque("house", dryX + 1.17, dryY + 1.55, dryZ + 0.11, 0.45, 0.65);
  // The frontage has a narrow red-paved apron between the porch and sidewalk.
  // Limit the band to the property frontage, keeping the road and alley clear.
  for (let x = -9.02; x < 15.57; x += 2.05) {
    const u = Math.min(x + 2.05, 15.57);
    for (let z = 1.0; z < 4.5; z += 0.65) {
      const v = Math.min(z + 0.65, 4.5);
      face(
        "brick",
        [
          [x, z],
          [u, z],
          [u, v],
          [x, v],
        ].map(([i, j]) => [i, grade(i, j) + 0.049, j]),
      );
    }
  }
  // Each patch follows the slope. The caps have no thickness or physics
  // bodies; the full strip is walkable from the sidewalk into the rear court.
  const end = -45.0;
  for (let z = 1.0; z > end; z -= 1.3) {
    const back = Math.max(end, z - 1.3);
    const bounds = (v) => [-4.76 - 0.043 * v, 0.055 - 0.027 * v];
    const a = bounds(z),
      b = bounds(back);
    for (let i = 0; i < 4; i++) {
      const v = (range, j) => range[0] + ((range[1] - range[0]) * j) / 4;
      const vertices = [
        [v(a, i), z],
        [v(a, i + 1), z],
        [v(b, i + 1), back],
        [v(b, i), back],
      ];
      face(
        "caps",
        vertices.map(([x, p]) => [x, grade(x, p) + 0.085, p]),
      );
    }
  }
  const group = model.finish(scene, origin[0], 0, origin[1], angle);
  group.name = "Dixie Chicken and Bottle Cap Alley";
  return group;
}
