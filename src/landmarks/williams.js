import * as T from "three";
import { painted } from "../materials.js";
import { Model } from "./model.js";

// Endpoints of the avenue-facing cornice, in the campus survey's local metres.
// +Z points out toward New Main Drive, +X along the front to the northwest.
const cx = 540,
  cz = -580.3,
  span = Math.hypot(42.4, 52.9);
const ux = -42.4 / span,
  uz = -52.9 / span,
  nx = -uz,
  nz = ux;
const along = (x, z) => (x - cx) * ux + (z - cz) * uz;
const depth = (x, z) => (x - cx) * nx + (z - cz) * nz;
export function isWilliamsFront(a, b, c) {
  return (
    Math.abs(depth(a.x, a.z)) < 0.065 &&
    Math.abs(depth(b.x, b.z)) < 0.065 &&
    Math.abs(depth(c.x, c.z)) < 0.065
  );
}

// Sources: Texas A&M's photos 20210910_911MemorialFlags_JX_002 and image-98;
// exterior details in Flickr photos 14534808050, 52052381623 and 24046342292.
export function addWilliams(scene, data, ground) {
  const building = data.buildings.find(
    (b) => b.n === "Jack K. Williams Administration Building",
  );
  if (!building) return { height: () => -Infinity, blocked: () => false };
  const m = new Model({ simplifyAtDistance: true }),
    half = span / 2;
  const ashlar = "#c7c0ad",
    trim = "#d6cfbc",
    shadow = "#9d9a89",
    base = "#b4b09e";
  const stairCenter = -1.15,
    foot = 17,
    landingZ = -1,
    landing = 6.88;
  const footGrade = ground(
    cx + stairCenter * ux + foot * nx,
    cz + stairCenter * uz + foot * nz,
  );
  const count = 31,
    run = (foot - landingZ) / count,
    rise = (landing - footGrade) / count;
  const lowerTreads = 17;
  const vestibule = -2.68,
    colLine = -0.64,
    recessHalf = 24.5;
  const columns = Array.from(
    { length: 14 },
    (_, i) => stairCenter + (i - 6.5) * 3.42,
  );

  // A single reusable cut-stone material. UVs are in metres so the narrow
  // entrance returns carry the same course height as the broad end towers.
  const stoneMap = painted(
    256,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = "#c9c2af";
      ctx.fillRect(0, 0, w, h);
      const colors = ["#cbc4b1", "#cec7b5", "#c5beab", "#c9c2b0", "#c7c0ae"];
      for (let j = 0; j < 4; j++)
        for (let i = -1; i < 4; i++) {
          ctx.fillStyle = colors[(i + 8 + j * 3) % colors.length];
          ctx.fillRect(i * 86 + (j % 2) * 43, j * 32 + 0.8, 85.2, 31.1);
          ctx.fillStyle = "#bfb8a6";
          ctx.fillRect(i * 86 + (j % 2) * 43, j * 32, 86, 0.7);
        }
    },
    true,
  );
  const stoneMat = new T.MeshLambertMaterial({ map: stoneMap });
  const glass = new T.MeshPhongMaterial({
    color: "#455458",
    specular: "#788886",
    shininess: 58,
    side: T.DoubleSide,
  });
  function stone(x, y, z, w, h, d) {
    const geo = new T.BoxGeometry(w, h, d),
      { position, normal, uv } = geo.attributes;
    for (let i = 0; i < uv.count; i++) {
      const side = Math.abs(normal.getX(i)) > 0.5,
        top = Math.abs(normal.getY(i)) > 0.5;
      uv.setXY(
        i,
        (side ? position.getZ(i) + z : position.getX(i) + x) / 4,
        (top ? position.getZ(i) + z : position.getY(i) + y) / 1.75,
      );
    }
    m.add(geo, [x, y, z], null, [0, 0, 0], stoneMat);
  }
  const basement = -0.6,
    eave = 16.85,
    attic = 13.65;
  // Two solid end pavilions and a real, inset back wall between them. The
  // measured stair already occupies the center of the corresponding plinth.
  for (const sign of [-1, 1]) {
    stone(
      (sign * (recessHalf + half)) / 2,
      (eave + basement) / 2,
      -1.37,
      half - recessHalf,
      eave - basement,
      2.83,
    );
    const low = sign < 0 ? -half : stairCenter + 5.35,
      high = sign < 0 ? stairCenter - 5.35 : half;
    stone(
      (low + high) / 2,
      (landing + basement) / 2,
      -0.99,
      high - low,
      landing - basement,
      2.21,
    );
    m.box(
      (low + high) / 2,
      landing - 0.075,
      -0.59,
      high - low,
      0.15,
      2.99,
      trim,
    );
  }
  stone(
    0,
    (attic + landing) / 2,
    vestibule,
    recessHalf * 2,
    attic - landing,
    0.22,
  );
  stone(0, (eave + attic) / 2, -1.25, recessHalf * 2, eave - attic, 2.57);
  m.box(0, attic - 0.14, -1.28, recessHalf * 2, 0.26, 2.83, "#a29d8c");
  m.box(
    stairCenter,
    landing - 0.065,
    (landingZ + vestibule) / 2,
    10.7,
    0.13,
    landingZ - vestibule,
    trim,
  );

  function window(x, y, z, w, h, angle = 0, door = false) {
    const sin = Math.sin(angle),
      cos = Math.cos(angle);
    function surround(s, v, out, pw, ph, pd, color) {
      m.box(
        x + s * cos + out * sin,
        y + v,
        z - s * sin + out * cos,
        pw,
        ph,
        pd,
        color,
        angle,
      );
    }
    surround(0, 0, 0.025, w + 0.18, h + 0.16, 0.095, "#918e7f");
    m.add(
      new T.PlaneGeometry(w, h),
      [x + sin * 0.082, y, z + cos * 0.082],
      null,
      [0, angle, 0],
      glass,
    );
    surround(0, 0, 0.095, 0.045, h, 0.04, "#535c59");
    surround(0, h * (door ? 0.23 : 0.1), 0.095, w, 0.049, 0.04, "#535c59");
    surround(0, -h / 2 - 0.085, 0.115, w + 0.31, 0.14, 0.32, trim);
    if (door)
      for (const hand of [-0.1, 0.1])
        surround(hand, -0.12, 0.14, 0.033, 0.24, 0.055, "#b6aa8e");
  }
  for (let i = 0; i < 13; i++) {
    const x = stairCenter + (i - 6) * 3.42;
    window(
      x,
      landing + 1.41,
      vestibule + 0.12,
      2.0,
      2.81,
      0,
      Math.abs(i - 6) <= 1,
    );
    window(x, 12.28, vestibule + 0.12, 1.99, 1.74);
    // Low relief octagonal medals break up the spandrels between window rows.
    const g = new T.CylinderGeometry(0.35, 0.35, 0.07, 8);
    g.rotateX(Math.PI / 2);
    m.add(g, [x, 10.74, vestibule + 0.18], "#b6b09d");
  }
  for (let i = 0; i < 14; i++) window(columns[i], 15.19, 0.05, 1.28, 1.78);

  // Smooth shafts, tapered with a shallow entasis. The twin spirals project
  // below the Ionic abacus; the coffer soffit keeps each capital legible.
  const spiral = new T.PlaneGeometry(1, 1, 1, 22);
  const points = spiral.attributes.position;
  for (let j = 0; j <= 22; j++) {
    const t = j / 22,
      theta = t * Math.PI * 3.35,
      r = 0.022 + t * 0.152;
    for (let k = 0; k < 2; k++) {
      const edge = r + (k - 0.5) * 0.032;
      points.setXYZ(
        j * 2 + k,
        Math.cos(theta) * edge,
        Math.sin(theta) * edge,
        0,
      );
    }
  }
  spiral.computeVertexNormals();
  for (const x of columns) {
    const shaftBase = landing + 0.2,
      shaftTop = 13.01;
    m.box(x, landing + 0.1, colLine, 1.36, 0.2, 1.31, trim);
    const profile = [
      [0.64, 0],
      [0.66, 0.07],
      [0.56, 0.17],
      [0.5, 0.28],
      [0.49, 0.43],
      [0.46, 2.8],
      [0.39, shaftTop - shaftBase - 0.16],
      [0.42, shaftTop - shaftBase - 0.1],
      [0.45, shaftTop - shaftBase],
    ];
    m.add(
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        12,
      ),
      [x, shaftBase, colLine],
      "#d5d1c3",
    );
    m.cyl(x, 13.04, colLine, 0.52, 0.44, 0.24, trim, 12);
    m.box(x, 13.29, colLine, 1.37, 0.18, 1.09, trim);
    for (const side of [-1, 1]) {
      const g = new T.CylinderGeometry(0.242, 0.242, 0.9, 10);
      g.rotateX(Math.PI / 2);
      m.add(g, [x + side * 0.49, 13.12, colLine], trim);
      m.add(
        spiral.clone().scale(side, 1, 1),
        [x + side * 0.49, 13.12, colLine + 0.46],
        shadow,
      );
    }
  }
  // Projecting entablature, dentils, attic pilasters and regularly spaced
  // palmettes are the silhouette visible from the far end of New Main Drive.
  for (const [y, h, d, c] of [
    [13.4, 0.12, 0.63, trim],
    [13.59, 0.24, 0.55, ashlar],
    [13.8, 0.12, 0.8, trim],
    [16.73, 0.24, 0.52, ashlar],
    [16.95, 0.18, 0.82, trim],
    [17.1, 0.12, 0.7, shadow],
  ])
    m.box(0, y, 0.0, span + 0.34, h, d, c);
  for (let i = -52; i <= 52; i++)
    m.box(i * 0.64, 13.68, 0.32, 0.31, 0.13, 0.19, trim);
  for (let i = -18; i <= 18; i++) {
    const x = i * 1.84;
    m.box(x, 17.22, 0, 0.52, 0.17, 0.57, trim);
    const crest = new T.Shape();
    crest.moveTo(-0.22, 0);
    crest.lineTo(-0.19, 0.15);
    crest.quadraticCurveTo(-0.11, 0.29, 0, 0.37);
    crest.quadraticCurveTo(0.15, 0.27, 0.21, 0.13);
    crest.lineTo(0.23, 0);
    crest.closePath();
    m.add(
      new T.ExtrudeGeometry(crest, {
        depth: 0.23,
        bevelEnabled: false,
        curveSegments: 3,
      }),
      [x, 17.23, -0.1],
      ashlar,
    );
  }
  for (const sign of [-1, 1]) {
    const x = sign * 29.55;
    window(x, 15.12, 0.06, 1.63, 1.78);
    window(x, 11.56, 0.06, 1.58, 2.01);
    window(x, 4.92, 0.14, 1.47, 1.37);
    m.box(x, 9.25, 0.16, 2.63, 0.22, 0.46, trim);
    stone(x, 8.61, 0.115, 2.18, 1.02, 0.26);
    const seal = new T.CylinderGeometry(0.39, 0.39, 0.083, 8);
    seal.rotateX(Math.PI / 2);
    m.add(seal, [x, 8.62, 0.29], trim);
    // Return the stone cornice and individual window bays around both ends.
    const sideX = sign * (half + 0.035),
      angle = (sign * Math.PI) / 2;
    for (let i = 0; i < 6; i++) {
      const z = -3.55 - i * 4.83;
      window(sideX, 5.04, z, 1.37, 1.44, angle);
      window(sideX, 8.6, z, 1.49, 2.28, angle);
      window(sideX, 11.96, z, 1.47, 1.84, angle);
      window(sideX, 15.12, z, 1.22, 1.72, angle);
    }
    for (const y of [6.83, 13.74, 16.95])
      m.box(sign * half, y, -15.79, 0.52, 0.21, 31.75, trim);
  }
  for (let i = -8; i <= 8; i++) {
    const x = i * 3.85,
      z = x < -19.15 || x > 17.0 ? -31.75 : -27.04;
    for (const [y, h] of [
      [5.16, 1.35],
      [8.6, 2.25],
      [12.0, 1.9],
      [15.05, 1.66],
    ])
      window(x, y, z, 1.4, h, Math.PI);
  }

  // The original survey has broad stepped blocks. Divide the public stair
  // into walkable treads and embed its first riser at the local lawn grade.
  for (let i = 0; i < count; i++) {
    const z = foot - (i + 0.5) * run,
      y = footGrade + (i + 1) * rise,
      w = i < lowerTreads ? 21.4 : 10.7;
    stone(stairCenter, (y + basement) / 2, z, w, y - basement, run + 0.016);
    m.box(
      stairCenter,
      y - 0.035,
      z + 0.08,
      w + 0.05,
      0.07,
      run - 0.08,
      "#c1bcae",
    );
  }
  for (const sign of [-1, 1]) {
    for (const [outer, inner, center, h] of [
      [foot - 1.3, foot - lowerTreads * run, 10.99, 0.44],
      [foot - lowerTreads * run, landingZ, 5.68, 0.49],
    ]) {
      const yOuter = footGrade + ((foot - outer) / run + 0.7) * rise + h;
      const yInner = footGrade + ((foot - inner) / run + 0.7) * rise + h;
      const pitch = Math.atan2(yInner - yOuter, outer - inner);
      const geom = new T.BoxGeometry(
        0.6,
        0.32,
        Math.hypot(outer - inner, yInner - yOuter),
      );
      geom.rotateX(pitch);
      m.add(
        geom,
        [
          stairCenter + sign * center,
          (yInner + yOuter) / 2,
          (outer + inner) / 2,
        ],
        trim,
      );
      for (const z of [outer, inner]) {
        const top = (z === outer ? yOuter : yInner) + 0.09;
        stone(
          stairCenter + sign * center,
          (top + basement) / 2,
          z,
          0.71,
          top - basement,
          0.76,
        );
      }
    }
  }
  const group = m.finish(scene, cx, 0, cz, Math.atan2(nx, nz));
  group.name = "Williams Administration Building";
  return {
    height(x, z) {
      if (Math.abs(x - cx) > 43 || Math.abs(z - cz) > 45) return -Infinity;
      const u = along(x, z),
        d = depth(x, z);
      if (d >= landingZ && d <= foot) {
        const i = Math.min(count - 1, Math.floor((foot - d) / run));
        if (Math.abs(u - stairCenter) <= (i < lowerTreads ? 10.7 : 5.35))
          return footGrade + (i + 1) * rise;
      }
      if (d >= vestibule && d <= 0.1 && Math.abs(u) < recessHalf)
        return landing;
      return -Infinity;
    },
    blocked(x, z) {
      if (Math.abs(x - cx) > 44 || Math.abs(z - cz) > 46) return false;
      const u = along(x, z),
        d = depth(x, z);
      if (d < vestibule + 0.1 && d > vestibule - 0.65 && Math.abs(u) < half)
        return true;
      if (
        d >= vestibule &&
        d < 0.24 &&
        Math.abs(u) >= recessHalf - 0.18 &&
        Math.abs(u) <= half + 0.15
      )
        return true;
      if (
        d > vestibule &&
        d < 0.48 &&
        Math.abs(u - stairCenter) > 5.35 &&
        Math.abs(u) < recessHalf &&
        d > 0
      )
        return true;
      if (d >= landingZ && d < foot - 1.0) {
        const xedge = d > foot - lowerTreads * run ? 10.99 : 5.68;
        if (Math.abs(Math.abs(u - stairCenter) - xedge) < 0.44) return true;
      }
      if (Math.abs(d - colLine) < 0.83)
        return columns.some(
          (v) => (u - v) ** 2 + (d - colLine) ** 2 < 0.82 ** 2,
        );
      return false;
    },
  };
}
