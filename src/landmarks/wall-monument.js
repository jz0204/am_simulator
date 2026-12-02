import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { model } from "../model-geometry.js";

// OSM node 12137574231. X is east, Z is south in the campus grid.
export const wallMonumentPosition = [-1044.7, 1867.28];
const [cx, cz] = wallMonumentPosition;
const apron = [
  [-4.64, -1.57],
  [-3.65, -2.39],
  [1.96, -2.4],
  [4.29, -1.34],
  [4.66, 0.87],
  [3.4, 2.2],
  [-2.84, 2.34],
  [-4.61, 1.06],
];
const horses = [
  // Ground positions and yaw fan the five heads out when viewed from the museum walk.
  {
    x: -0.12,
    z: 0.07,
    y: 0.57,
    yaw: 1.24,
    rear: 0.42,
    reach: 0.02,
    legs: [3, 3, 0, 1],
    tail: 0.19,
    scale: 1.09,
  },
  {
    x: -1.84,
    z: -0.64,
    y: 0.16,
    yaw: 2.82,
    rear: -0.13,
    reach: 0.21,
    legs: [0, 2, 2, 1],
    tail: 0.12,
    scale: 1.03,
  },
  {
    x: 1.0,
    z: -1.14,
    y: 0.28,
    yaw: 0.71,
    rear: 0.06,
    reach: 0.24,
    legs: [1, 2, 0, 2],
    tail: -0.08,
    scale: 1.01,
  },
  {
    x: 2.42,
    z: 0.71,
    y: 0.18,
    yaw: -0.24,
    rear: -0.04,
    reach: 0.38,
    legs: [2, 0, 1, 2],
    tail: 0.11,
    scale: 0.96,
  },
  {
    x: -2.78,
    z: 1.02,
    y: 0.17,
    yaw: 2.36,
    rear: 0.22,
    reach: -0.05,
    legs: [1, 2, 1, 0],
    tail: -0.18,
    scale: 0.94,
  },
];
const slabs = [
  [-2.12, -0.3, 1.24, 1.0, -0.28, -0.13],
  [-1.02, -0.63, 1.28, 1.15, 0.06, 0.08],
  [0.21, -0.7, 1.2, 1.02, -0.05, -0.03],
  [1.29, -0.58, 0.94, 0.63, 0.22, 0.05],
  [2.12, -0.3, 0.87, 0.4, 0.42, -0.03],
];
const boulders = [
  [-3.07, 0.85, 0.94, 0.48, 0.76],
  [-2.13, -0.47, 1.23, 0.41, 0.74],
  [-0.53, 0.45, 1.36, 0.69, 0.9],
  [1.58, 0.35, 1.4, 0.38, 0.85],
  [2.77, -0.02, 0.91, 0.31, 0.63],
];

function swept(profile, sides = 9) {
  const position = [],
    uv = [],
    index = [];
  const centers = profile.map(([x, y, z]) => new T.Vector3(x, y, z));
  for (let k = 0; k < profile.length; k++) {
    const tangent = new T.Vector3()
      .subVectors(
        centers[Math.min(k + 1, profile.length - 1)],
        centers[Math.max(k - 1, 0)],
      )
      .normalize();
    const rise = new T.Vector3(-tangent.y, tangent.x, 0).normalize();
    const width = new T.Vector3().crossVectors(tangent, rise).normalize();
    for (let j = 0; j < sides; j++) {
      const a = (j * Math.PI * 2) / sides;
      const p = centers[k]
        .clone()
        .addScaledVector(rise, Math.cos(a) * profile[k][3])
        .addScaledVector(width, Math.sin(a) * profile[k][4]);
      position.push(p.x, p.y, p.z);
      uv.push(j / sides, k / (profile.length - 1));
      if (k) {
        const i = k * sides + j,
          n = k * sides + ((j + 1) % sides);
        index.push(i - sides, n - sides, n, i - sides, n, i);
      }
    }
  }
  for (let i = 1; i < sides - 1; i++) {
    const last = (profile.length - 1) * sides;
    index.push(0, i + 1, i, last, last + i, last + i + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Positions of the knee, fetlock and hoof in a vertical plane relative to shoulder/hip.
// A lifted foreleg folds back under the chest; the hind leg reverses at the hock.
const forelegs = [
  [
    [0.08, 0.78],
    [0.16, 0.19],
    [0.19, 0.08],
  ],
  [
    [0.32, 0.85],
    [0.58, 0.42],
    [0.57, 0.3],
  ],
  [
    [-0.11, 0.77],
    [-0.35, 0.34],
    [-0.37, 0.23],
  ],
  [
    [0.48, 1.07],
    [0.19, 0.8],
    [0.15, 0.68],
  ],
];
const hindlegs = [
  [
    [-0.08, 0.81],
    [-0.32, 0.45],
    [-0.22, 0.18],
    [-0.18, 0.08],
  ],
  [
    [0.22, 0.8],
    [-0.15, 0.51],
    [0.03, 0.2],
    [0.07, 0.08],
  ],
  [
    [0.15, 0.91],
    [-0.53, 0.75],
    [-0.73, 0.53],
    [-0.76, 0.41],
  ],
];

function horseGeometry(h, variation, supports) {
  const bronze = ["#75685d", "#73655a", "#796458", "#645e57", "#6c5b51"][
    variation
  ];
  const dark = "#504b45",
    edge = "#817060";
  return model((box, cyl, part, oval) => {
    const shape = (sections, color, sides = 9) =>
      part(swept(sections, sides), color, 0, 0, 0);
    const double = (p, r1, r2, color) =>
      shape(
        p.map(([x, y, z], i) => [x, y, z, r1[i], r2[i]]),
        color,
      );
    const pitch = h.rear;
    function bodyPoint(x, y, z = 0) {
      // Tilting about the hindquarter makes the central stallion rear above the four mares.
      const dx = x + 0.6,
        dy = y - 1.02;
      return [
        -0.6 + dx * Math.cos(pitch) - dy * Math.sin(pitch),
        1.02 + dx * Math.sin(pitch) + dy * Math.cos(pitch),
        z,
      ];
    }
    const surface = (profile, color, sides = 10) =>
      shape(
        profile.map(([x, y, z, r, w]) => [...bodyPoint(x, y, z), r, w]),
        color,
        sides,
      );
    surface(
      [
        [-0.98, 1.31, 0, 0.1, 0.12],
        [-0.83, 1.35, 0, 0.32, 0.26],
        [-0.57, 1.39, 0, 0.42, 0.33],
        [-0.3, 1.36, 0, 0.37, 0.32],
        [-0.03, 1.32, 0, 0.4, 0.34],
        [0.24, 1.35, 0, 0.445, 0.36],
        [0.47, 1.41, 0, 0.42, 0.32],
        [0.64, 1.46, 0, 0.31, 0.24],
        [0.69, 1.47, 0, 0.16, 0.12],
      ],
      bronze,
      16,
    );
    // Shallow relief turns the shoulder and haunch into distinct muscle planes.
    for (const side of [-1, 1]) {
      surface(
        [
          [-0.77, 1.52, side * 0.192, 0.071, 0.058],
          [-0.66, 1.41, side * 0.218, 0.184, 0.116],
          [-0.55, 1.26, side * 0.222, 0.15, 0.091],
          [-0.51, 1.1, side * 0.187, 0.063, 0.046],
        ],
        bronze,
        10,
      );
      surface(
        [
          [0.26, 1.57, side * 0.229, 0.06, 0.052],
          [0.39, 1.45, side * 0.25, 0.131, 0.1],
          [0.49, 1.3, side * 0.224, 0.136, 0.1],
          [0.48, 1.16, side * 0.207, 0.062, 0.062],
        ],
        bronze,
        10,
      );
    }
    const e = h.reach,
      neck = [
        [0.38, 1.44, 0, 0.36, 0.255],
        [0.55, 1.64, 0, 0.36, 0.23],
        [0.68 + e * 0.3, 1.87, 0, 0.29, 0.186],
        [0.83 + e * 0.6, 2.06 - e * 0.28, 0, 0.224, 0.145],
        [0.99 + e, 2.15 - e * 0.62, 0, 0.155, 0.123],
      ];
    surface(neck, bronze, 14);
    const hx = 0.99 + e,
      hy = 2.15 - e * 0.62;
    function facePoint(x, y, z) {
      const turn = -0.72 * pitch,
        u = (x - hx) * 1.18,
        v = (y - hy) * 1.16;
      return bodyPoint(
        hx + u * Math.cos(turn) - v * Math.sin(turn),
        hy + u * Math.sin(turn) + v * Math.cos(turn),
        z * 1.1,
      );
    }
    const face = (profile, color, sides) =>
      shape(
        profile.map(([x, y, z, r, w]) => [
          ...facePoint(x, y, z),
          r * 1.14,
          w * 1.1,
        ]),
        color,
        sides,
      );
    face(
      [
        [hx - 0.065, hy + 0.045, 0, 0.11, 0.107],
        [hx + 0.015, hy + 0.04, 0, 0.16, 0.144],
        [hx + 0.125, hy - 0.025, 0, 0.155, 0.137],
        [hx + 0.265, hy - 0.124, 0, 0.104, 0.095],
        [hx + 0.389, hy - 0.19, 0, 0.087, 0.085],
        [hx + 0.457, hy - 0.202, 0, 0.069, 0.076],
      ],
      bronze,
      13,
    );
    for (const side of [-1, 1]) {
      const ear = [
        [hx - 0.053, hy + 0.12, 0.07 * side, 0.055, 0.036],
        [hx - 0.067, hy + 0.217, 0.08 * side, 0.041, 0.032],
        [hx - 0.046 + side * 0.021, hy + 0.307, 0.102 * side, 0.008, 0.006],
      ];
      face(ear, dark, 8);
      const [x, y, z] = facePoint(hx + 0.13, hy + 0.047, side * 0.132);
      oval(x, y, z, 0.048, 0.032, 0.022, "#312f2b");
      const nostril = facePoint(hx + 0.401, hy - 0.177, side * 0.08);
      oval(...nostril, 0.042, 0.019, 0.01, dark);
    }
    // The crest and several tapered locks follow the arched neck. The tail trails behind the croup.
    const mane = [
      [-0.03, 1.72],
      [0.27, 1.81],
      [0.46, 1.98],
      [0.64 + e * 0.3, 2.13 - e * 0.17],
      [0.83 + e * 0.7, 2.254 - e * 0.4],
      [hx, hy + 0.132],
    ];
    surface(
      mane.map(([x, y], i) => [
        x,
        y,
        -0.007,
        0.037 + 0.011 * Math.sin(i),
        0.068,
      ]),
      dark,
      7,
    );
    for (let i = 1; i < mane.length; i++) {
      const [x, y] = mane[i];
      surface(
        [
          [x, y, 0, 0.043, 0.06],
          [x - 0.074, y - 0.071, -0.063, 0.034, 0.031],
          [x - 0.133, y - 0.147, -0.108, 0.008, 0.006],
        ],
        dark,
        6,
      );
    }
    surface(
      [
        [-0.82, 1.61, 0, 0.08, 0.092],
        [-1.04, 1.56, h.tail * 0.2, 0.115, 0.102],
        [-1.23, 1.38, h.tail * 0.53, 0.131, 0.093],
        [-1.42, 1.28, h.tail * 0.87, 0.112, 0.074],
        [-1.63, 1.23, h.tail, 0.081, 0.058],
        [-1.78, 1.14, h.tail * 1.21, 0.014, 0.019],
      ],
      dark,
    );
    for (const side of [-1, 1]) {
      const k = side > 0 ? 1 : 0;
      for (const isFore of [true, false]) {
        const stride = h.legs[k + (isFore ? 0 : 2)],
          template = (isFore ? forelegs : hindlegs)[stride],
          basis = isFore ? 0.48 : -0.61;
        const start = bodyPoint(basis, isFore ? 1.38 : 1.36, side * 0.194);
        const limb = [
          start,
          ...template.map(([u, v], j) => {
            const t = (j + 1) / template.length;
            return [
              start[0] + u + (isFore ? 0 : 0.19 * h.rear) * t,
              v + (1 - t) * (start[1] - 1.36) + (isFore ? h.rear * 0.97 : 0),
              side * (0.194 + 0.075 * t),
            ];
          }),
        ];
        double(
          limb,
          isFore
            ? [0.163, 0.094, 0.04, 0.058]
            : [0.231, 0.143, 0.071, 0.042, 0.058],
          isFore
            ? [0.129, 0.076, 0.039, 0.054]
            : [0.17, 0.107, 0.068, 0.042, 0.054],
          bronze,
        );
        const [x, y, z] = limb.at(-1);
        const hoof = new T.Vector3(x + 0.03, y - 0.052, z).multiplyScalar(
          h.scale,
        );
        hoof
          .applyAxisAngle(new T.Vector3(0, 1, 0), h.yaw)
          .add(new T.Vector3(h.x, h.y, h.z));
        supports.push(hoof);

        shape(
          [
            [x - 0.008, y + 0.065, z, 0.047, 0.051],
            [x + 0.014, y + 0.001, z, 0.073, 0.059],
            [x + 0.043, y - 0.055, z, 0.069, 0.064],
          ],
          dark,
          8,
        );
      }
    }
    const jowl = facePoint(hx + 0.103, hy - 0.08, -0.088);
    oval(...jowl, 0.151, 0.139, 0.065, bronze);
    const lip = facePoint(hx + 0.42, hy - 0.229, -0.064);
    oval(...lip, 0.074, 0.014, 0.014, edge);
  });
}

function prism(points, y0, y1) {
  const position = [],
    uv = [];
  const tri = (i, a, j, b, k, c) => {
    for (const [n, y] of [
      [i, a],
      [j, b],
      [k, c],
    ]) {
      const [x, z] = points[n];
      position.push(x, y, z);
      uv.push(x, z);
    }
  };
  // Apron and shards are convex, listed clockwise in the XZ plane.
  for (let i = 1; i + 1 < points.length; i++) tri(0, y1, i + 1, y1, i, y1);
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    tri(i, y0, i, y1, j, y1);
    tri(i, y0, j, y1, j, y0);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function wallSurface(x, h, profile, ink) {
  const front = -0.14;
  const positions = [],
    uv = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [a, b] = profile[i],
      [c, d] = profile[i + 1];
    for (const [px, py] of [
      [a, 0],
      [a, b],
      [c, d],
      [a, 0],
      [c, d],
      [c, 0],
    ]) {
      positions.push(px, py, front - 0.002);
      uv.push(1 - (x + px + 2.84) / 5.48, (py / h) * 0.87 + 0.05);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  ink.push(g);
  return g;
}

function muralTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  c.fillStyle = "#638778";
  c.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 750; i++) {
    const u = (i * 7919) % 1024,
      v = (i * 5237) % 256;
    c.fillStyle = i % 3 === 0 ? "rgba(44,50,42,.13)" : "rgba(203,194,167,.12)";
    c.fillRect(u, v, 3 + (i % 15), 1 + (i % 8));
  }
  c.fillStyle = "#c39850";
  c.fillRect(0, 181, 1024, 14);
  c.fillStyle = "#48838b";
  c.fillRect(0, 195, 1024, 20);
  c.rotate(-0.023);
  c.font = "bold 65px sans-serif";
  c.fillStyle = "#d4dbcd";
  c.fillText("VISION", 24, 138);
  c.fillStyle = "#34463e";
  c.font = "bold 44px sans-serif";
  c.fillText("FREE", 427, 89);
  c.font = "bold 53px sans-serif";
  c.fillText("SET THEM FREE", 503, 156);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function insideApron(x, z) {
  let inside = false;
  for (let i = 0, j = apron.length - 1; i < apron.length; j = i++) {
    const [a, b] = apron[i],
      [c, d] = apron[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
export function wallMonumentBlocked(x, z) {
  x -= cx;
  z -= cz;
  if (Math.abs(x) > 5 || Math.abs(z) > 2.7) return false;
  for (const [u, v, w, , yaw] of slabs) {
    const dx = x - u,
      dz = z - v;
    if (
      Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < w * 0.5 + 0.17 &&
      Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < 0.32
    )
      return true;
  }
  for (const h of horses) {
    const dx = (x - h.x) / h.scale,
      dz = (z - h.z) / h.scale,
      c = Math.cos(h.yaw),
      s = Math.sin(h.yaw);
    const along = dx * c - dz * s,
      across = dx * s + dz * c;
    if (
      Math.hypot(along - T.MathUtils.clamp(along, -0.78, 0.59), across) < 0.43
    )
      return true;
  }
  return boulders.some(
    ([u, v, w, , d]) =>
      ((x - u) / (w * 0.5)) ** 2 + ((z - v) / (d * 0.5)) ** 2 < 1,
  );
}

export function wallMonumentSite(ground) {
  const grade = ground(cx, cz);
  let bottom = grade,
    top = grade;
  for (const [x, z] of apron) {
    const h = ground(cx + x, cz + z);
    bottom = Math.min(bottom, h);
    top = Math.max(top, h);
  }
  const floor = top + 0.12;
  return {
    bottom, floor,
    height(x, z) {
      return Math.abs(x - cx) < 4.7 && Math.abs(z - cz) < 2.5 && insideApron(x - cx, z - cz)
        ? floor : -Infinity;
    },
  };
}

export function addWallMonument(scene, site) {
  const { bottom, floor } = site,
    group = new T.Group(),
    ink = [];
  group.position.set(cx, floor, cz);
  group.name = "The Day the Wall Came Down";
  scene.add(group);
  const supports = [];
  const bronze = horses.map((h, i) => {
    const feet = [];
    const g = horseGeometry(h, i, feet);
    supports.push(...feet.sort((a, b) => a.y - b.y).slice(0, 2));
    const c = g.attributes.color,
      p = g.attributes.position;
    for (let j = 0; j < c.count; j++) {
      const x = p.getX(j),
        y = p.getY(j),
        z = p.getZ(j),
        v = 0.5 + 0.5 * Math.sin(8 * x + 2.8 * y) * Math.cos(4.7 * y + 3 * z);
      c.setXYZ(
        j,
        c.getX(j) * (0.9 + 0.18 * v),
        c.getY(j) * (0.94 + 0.14 * v),
        c.getZ(j) * (0.94 + 0.13 * v),
      );
    }
    return g
      .scale(h.scale, h.scale, h.scale)
      .rotateY(h.yaw)
      .translate(h.x, h.y, h.z);
  });
  const terrain = model((box, cyl, part) => {
    part(prism(apron, bottom - floor - 0.08, -0.055), "#aba598", 0, 0, 0);
    part(
      prism(
        apron.map(([x, z]) => [x * 1.005, z * 1.008]),
        -0.059,
        0,
      ),
      "#c4bda9",
      0,
      0,
      0,
    );
    // The Texas installation has low flowering beds around the rubble, beneath the hoof silhouettes.
    for (let i = 0; i < 64; i++) {
      const a = i * 2.39996;
      const x = 3.76 * Math.cos(a),
        z = 1.7 * Math.sin(a);
      if (Math.abs(x) < 1.3 && z < 0) continue;
      const radius = 0.13 + 0.075 * (0.5 + 0.5 * Math.sin(i * 11.34));
      const bed = new T.DodecahedronGeometry(radius, 0).scale(1.32, 0.66, 1.03);
      part(bed, ["#50543d", "#5c6243", "#686948"][i % 3], x, 0.076, z, 0, a, 0);
      if (i % 3 === 0)
        part(
          new T.IcosahedronGeometry(0.044, 0),
          "#a45652",
          x + 0.04,
          0.075 + 0.56 * radius,
          z - 0.04,
        );
    }
    for (const [x, z, w, h, d] of boulders) {
      const poly = [
        [-0.56, -0.13],
        [-0.28, -0.53],
        [0.39, -0.43],
        [0.55, 0.2],
        [0.12, 0.56],
        [-0.44, 0.39],
      ].map(([u, v]) => [u * w, v * d]);
      part(prism(poly, -0.11, h), "#85837a", x, 0, z, 0.062, 0, -0.064);
    }
    // Individual jagged chunks cast into the feet anchor each horse, including the stallion.
    for (const [i, foot] of supports.entries()) {
      if (foot.y < 0.03) continue;
      const points = [
        [-0.38, -0.12],
        [-0.14, -0.27],
        [0.18, -0.24],
        [0.3, 0.03],
        [0.05, 0.19],
        [-0.25, 0.17],
      ];
      part(
        prism(points, -0.02, foot.y + 0.016),
        i % 2 === 0 ? "#706e62" : "#777469",
        foot.x,
        0,
        foot.z,
        0.028,
        i * 0.86,
        0.043,
      );
    }
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4,
        r = 0.58 + 0.36 * Math.sin(i * 14.5);
      const x = Math.cos(a) * 3.9 * r,
        z = Math.sin(a) * 1.7 * r;
      const slab = [
        [-0.47, -0.24],
        [0.19, -0.29],
        [0.41, 0.02],
        [0.28, 0.21],
        [-0.43, 0.16],
      ];
      part(
        prism(slab, -0.11, 0.14 + 0.06 * Math.sin(i)),
        i % 3 === 0 ? "#9b9a8d" : "#8a8c80",
        x,
        0,
        z,
        0.14,
        i * 1.23,
        -0.17,
      );
    }
    for (const [i, [x, z, w, h, yaw, tilt]] of slabs.entries()) {
      const profile = [
        [-w * 0.5, h * 0.84],
        [-w * 0.38, h * 0.98],
        [-w * 0.14, h * 0.96],
        [w * 0.023, h * 1.07],
        [w * 0.2, h * 0.97],
        [w * 0.4, h * 0.92],
        [w * 0.5, h * 0.77],
      ];
      const shape = new T.Shape();
      shape.moveTo(-w * 0.5, 0);
      for (const [u, v] of profile) shape.lineTo(u, v);
      shape.lineTo(w * 0.5, 0);
      shape.closePath();
      const shard = new T.ExtrudeGeometry(shape, {
        depth: 0.26,
        bevelEnabled: false,
      }).translate(0, 0, -0.14);
      part(shard, "#8d8c7e", x, 0.024, z, tilt, yaw, 0);
      const face = wallSurface(x, h, profile, ink);
      const matrix = new T.Matrix4().compose(
        new T.Vector3(x, 0.024, z),
        new T.Quaternion().setFromEuler(new T.Euler(tilt, yaw, 0)),
        new T.Vector3(1, 1, 1),
      );
      face.applyMatrix4(matrix);
      for (let j = 0; j < 2; j++) {
        const u = x + (j - 0.5) * w * 0.47,
          v = z - (j - 0.5) * w * 0.47 * Math.sin(yaw);
        const arc = new T.CatmullRomCurve3([
          new T.Vector3(u - 0.055, h * 0.92, v),
          new T.Vector3(u - 0.045, h + 0.092, v + 0.018),
          new T.Vector3(u + 0.04, h + 0.118 - i * 0.009, v - 0.021),
          new T.Vector3(u + 0.068, h * 0.94, v - 0.032),
        ]);
        part(
          new T.TubeGeometry(arc, 7, 0.015, 5, false),
          "#655e50",
          0,
          0.024,
          0,
        );
      }
    }
  });
  const metal = new T.MeshPhongMaterial({
    vertexColors: true,
    specular: 0x928e86,
    shininess: 30,
  });
  const batches = [
    [
      terrain,
      new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    ],
    [mergeGeometries(bronze), metal],
    [
      mergeGeometries(ink),
      new T.MeshLambertMaterial({ map: muralTexture(), side: T.DoubleSide }),
    ],
  ];
  for (const [g, material] of batches) {
    const mesh = new T.Mesh(g, material);
    g.userData.distantVertices = g.attributes.position.count;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const g of [...ink, ...bronze]) g.dispose();
  return group;
}
