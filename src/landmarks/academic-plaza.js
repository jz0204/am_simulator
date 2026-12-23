import * as T from "three";
import { foliageTexture, random } from "../materials.js";
import { Crown } from "../foliage.js";
import { leafMaterial } from "../tree-shading.js";
import { Model } from "./model.js";
import { nearbyDetail } from "./nearby-detail.js";

// AggieMap's Sully survey point. Local +Z looks out from the portico into the plaza.
const x0 = 84.89,
  z0 = -206.44,
  yaw = 0.69 - Math.PI / 2;
const c = Math.cos(yaw),
  s = Math.sin(yaw);
const local = (x, z) => [
  c * (x - x0) - s * (z - z0),
  s * (x - x0) + c * (z - z0),
];
const world = (u, v) => [x0 + c * u + s * v, z0 - s * u + c * v];

export function plazaObstacle(x, z) {
  if (Math.abs(x - x0) > 10 || Math.abs(z - z0) > 10) return false;
  const [u, v] = local(x, z);
  return (
    (Math.abs(u) < 1.41 && Math.abs(v) < 1.09) ||
    (Math.abs(Math.abs(u) - 7.5) < 0.46 && Math.abs(v + 1.4) < 0.48)
  );
}

function atlasUV(geometry, left, top, right, bottom) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(
      i,
      (left + uv.getX(i) * (right - left)) / 1024,
      1 - (bottom + uv.getY(i) * (top - bottom)) / 1024,
    );
  return geometry;
}

function academicWalls(model, material, building, grade, base) {
  // Join the survey's subdivisions along each elevation to keep complete bays at corners.
  const ring = building.r[0].filter((p, i, pts) => {
    const a = pts[(i + pts.length - 1) % pts.length],
      b = pts[(i + 1) % pts.length];
    const dx = p[0] - a[0],
      dz = p[1] - a[1],
      ex = b[0] - p[0],
      ez = b[1] - p[1];
    return (
      Math.abs(dx * ez - dz * ex) >
      0.14 * Math.hypot(dx, dz) * Math.hypot(ex, ez)
    );
  });
  const top = ring[0][2] - base;
  const bottom =
    Math.min(...building.r[0].map(([x, z]) => grade(...local(x, z)))) - 0.3;
  for (let i = 0; i < ring.length; i++) {
    const a = local(...ring[i]),
      b = local(...ring[(i + 1) % ring.length]);
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz);
    const angle = -Math.atan2(dz, dx),
      nx = -dz / len,
      nz = dx / len;
    const project = (out) => [
      (a[0] + b[0]) / 2 + nx * out,
      (a[1] + b[1]) / 2 + nz * out,
    ];
    const bays = Math.max(1, Math.round(len / 3.65));
    const [u, v] = project(0.13);
    const wall = atlasUV(
      new T.PlaneGeometry(len + 0.035, top - bottom),
      0,
      2,
      bays * 256,
      632,
    );
    model.add(wall, [u, (top + bottom) / 2, v], null, [0, angle, 0], material);
    for (const [frac, h, d, color] of [
      [0.28, 0.13, 0.24, "#bdad94"],
      [0.81, 0.22, 0.34, "#ad987b"],
      [0.82, 0.12, 0.42, "#d4c2a4"],
      [1, 0.24, 0.46, "#cabb9f"],
    ]) {
      const [x, z] = project(d / 2);
      model.box(x, bottom + (top - bottom) * frac, z, len, h, d, color, angle);
    }
  }
}

function sully(model, mat) {
  const stone = "#c3b6a5",
    light = "#dfd2bb",
    bronze = "#51483f",
    patina = "#60594a";
  for (const [y, w, h, d, tint] of [
    [0.05, 2.72, 0.4, 2.08, stone],
    [0.38, 2.34, 0.28, 1.77, light],
    [0.73, 1.93, 0.45, 1.48, stone],
    [1.18, 1.54, 0.48, 1.23, light],
    [1.56, 1.6, 0.27, 1.3, stone],
  ])
    model.box(0, y, 0, w, h, d, tint);
  model.box(0, 1.97, -0.43, 1.46, 1.1, 0.37, stone);
  model.add(
    atlasUV(new T.PlaneGeometry(1.25, 0.72), 393, 657, 1019, 954),
    [0, 1.02, 0.75],
    null,
    [0, 0, 0],
    mat,
  );
  function oval(x, y, z, rx, ry, rz, tint, tilt = 0) {
    const g = new T.SphereGeometry(1, 12, 9);
    g.scale(rx, ry, rz);
    model.add(g, [x, y, z], tint, [tilt, 0, 0]);
  }
  const feet = 1.7;
  for (const side of [-1, 1]) {
    const footZ = side === 1 ? 0.11 : -0.06;
    oval(side * 0.17, feet + 0.09, footZ + 0.08, 0.125, 0.105, 0.25, bronze);
    const trouser = new T.LatheGeometry(
      [
        [0.124, 1.81],
        [0.132, 1.86],
        [0.114, 2.02],
        [0.135, 2.25],
        [0.133, 2.32],
        [0.166, 2.65],
        [0.15, 2.79],
      ].map(([r, y]) => new T.Vector2(r, y)),
      12,
    );
    model.add(trouser, [side * 0.155, 0, footZ * 0.44], bronze, [
      side * 0.035,
      0,
      side * 0.017,
    ]);
    const elbow = [side * 0.344, 3.09, side * 0.05 - 0.018];
    const hand = [
      side * (side > 0 ? 0.293 : 0.35),
      2.79,
      side > 0 ? 0.18 : 0.035,
    ];
    oval(side * 0.29, 3.4, 0, 0.137, 0.165, 0.13, bronze);
    model.strut([side * 0.3, 3.4, 0.0], elbow, 0.12, bronze, 12);
    oval(...elbow, 0.118, 0.108, 0.109, bronze);
    model.strut(elbow, hand, 0.092, bronze, 12);
    oval(hand[0], hand[1] - 0.059, hand[2], 0.07, 0.113, 0.073, patina);
  }
  // Long coat with a flared skirt, broad shoulders, lapels and waistcoat.
  const coat = new T.LatheGeometry(
    [
      [0.34, 2.49],
      [0.35, 2.58],
      [0.257, 3.04],
      [0.34, 3.41],
      [0.31, 3.49],
      [0.14, 3.53],
    ].map(([r, y]) => new T.Vector2(r, y)),
    16,
  );
  coat.scale(1, 0.999, 0.74);
  model.add(coat, [0, 0, 0], bronze);
  function fold(points, tint) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
    g.computeVertexNormals();
    model.add(g, [0, 0, 0], tint);
  }
  for (const side of [-1, 1]) {
    fold(
      [
        [side * 0.16, 3.51, 0.142],
        [side * 0.055, 3.43, 0.238],
        [side * 0.052, 3.15, 0.218],
      ],
      "#766854",
    );
    fold(
      [
        [side * 0.184, 3.46, 0.182],
        [side * 0.238, 3.38, 0.177],
        [side * 0.052, 3.15, 0.218],
      ],
      patina,
    );
    fold(
      [
        [side * 0.062, 3.04, 0.197],
        [side * 0.19, 2.51, 0.226],
        [side * 0.036, 2.5, 0.265],
      ],
      "#5a5145",
    );
  }
  for (const y of [2.97, 3.055, 3.14])
    oval(0.023, y, 0.223, 0.018, 0.017, 0.012, "#95846c");
  oval(0, 3.56, 0, 0.103, 0.125, 0.11, patina);
  oval(0, 3.77, 0.025, 0.154, 0.207, 0.149, "#716656");
  oval(0, 3.895, -0.004, 0.157, 0.105, 0.141, bronze);
  for (const side of [-1, 1]) {
    oval(side * 0.148, 3.764, 0.012, 0.029, 0.05, 0.028, patina);
    oval(side * 0.059, 3.8, 0.159, 0.036, 0.012, 0.009, "#453e33");
    oval(side * 0.061, 3.822, 0.155, 0.048, 0.014, 0.022, patina);
    oval(side * 0.035, 3.717, 0.16, 0.045, 0.018, 0.026, bronze, side * 0.12);
  }
  oval(0, 3.772, 0.172, 0.029, 0.062, 0.04, "#796d59");
  oval(0, 3.653, 0.123, 0.07, 0.044, 0.049, patina);
  const rng = random(1918);
  for (let i = 0; i < 37; i++) {
    const x = (rng() - 0.5) * 1.43,
      z = 0.1 + rng() * 0.49;
    model.cyl(
      x,
      feet + 0.006,
      z,
      0.014,
      0.014,
      0.009,
      i % 3 ? "#bb8051" : "#936644",
      8,
    );
  }
}

// Multiplies the green of the leaf sheet into a flower colour.
const blossom = [3.2, 1.95, 6.6];
function myrtles(model, grade) {
  const rng = random(462), crown = new Crown(463);
  for (const x of [-7.5, 7.5]) {
    const z = -1.4,
      base = grade(x, z);
    for (let branch = 0; branch < 7; branch++) {
      const a = branch * 2.4 + x,
        rad = 1.35 + rng() * 0.75;
      const tip = [
        x + rad * Math.cos(a),
        base + 3.25 + rng() * 0.85,
        z + rad * Math.sin(a),
      ];
      const knee = [
        x + 0.48 * Math.cos(a),
        base + 1.35,
        z + 0.48 * Math.sin(a),
      ];
      model.strut(
        [
          x + 0.28 * Math.cos(a - 0.45),
          base - 0.08,
          z + 0.28 * Math.sin(a - 0.45),
        ],
        knee,
        0.068,
        "#8a7663",
        8,
      );
      model.strut(knee, tip, 0.046, "#9a8570", 7);
      // Leaves below, with panicles of pale pink flowers over them.
      crown.lobe(new T.Vector3(tip[0], tip[1] + 0.42, tip[2]), 0.80 + rng() * 0.18, 15, 0.85, 0.80, blossom);
    }
    crown.lobe(new T.Vector3(x, base + 4.35, z), 1.05, 16, 0.85, 0.75, blossom);
  }
  return crown;
}

function circularPaving(model, mat, grade) {
  const [sx, sz] = local(31.4, -159.5);
  // Sample the actual walking surface under the seal and its inset rim.
  const g = new T.CircleGeometry(2.14, 64);
  atlasUV(g, 2, 642, 382, 1022);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++)
    pos.setY(i, grade(sx + pos.getX(i), sz + pos.getZ(i)) + 0.055);
  g.computeVertexNormals();
  model.add(g, [sx, 0, sz], null, [0, 0, 0], mat);
  // The paver apron ties the monument to the path without introducing a step.
  for (let i = 0; i < 36; i++) {
    const a = (2 * Math.PI * i) / 36,
      b = (2 * Math.PI * (i + 0.97)) / 36;
    const vert = (angle, r) => {
      const x = Math.cos(angle) * r,
        z = Math.sin(angle) * r * 0.82;
      return [x, grade(x, z) + 0.06, z];
    };
    const corners = [
      vert(a, 1.79),
      vert(b, 1.79),
      vert(b, 2.13),
      vert(a, 2.13),
    ];
    const p = new T.BufferGeometry();
    p.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [0, 1, 2, 0, 2, 3].flatMap((j) => corners[j]),
        3,
      ),
    );
    p.setAttribute(
      "uv",
      new T.Float32BufferAttribute(new Array(12).fill(0), 2),
    );
    p.computeVertexNormals();
    model.add(p, [0, 0, 0], i % 3 === 0 ? "#a18c76" : "#b6a189");
  }
}

export function academicApproach(
  scene,
  building,
  ground,
  loader,
  invalidate,
  anisotropy,
) {
  const base = ground(x0, z0),
    grade = (u, v) => ground(...world(u, v)) - base;
  return nearbyDetail(
    new T.Vector3(87, base, -215),
    "/data/materials/academic-plaza.webp",
    loader,
    invalidate,
    anisotropy,
    (texture) => {
      texture.wrapS = T.RepeatWrapping;
      const mat = new T.MeshLambertMaterial({
        map: texture,
        side: T.DoubleSide,
        alphaTest: 0.42,
      });
      const m = new Model();
      academicWalls(m, mat, building, grade, base);
      sully(m, mat);
      const crown = myrtles(m, grade);
      circularPaving(m, mat, grade);
      const group = m.finish(scene, x0, base, z0, yaw);
      group.name = "Academic Plaza approach";
      const flowers = new T.Mesh(
        crown.build(new T.Vector3(0, grade(0, -1.4) + 3.9, -1.4), new T.Vector3(9, 1.7, 2.2)),
        leafMaterial({ map: foliageTexture(), multisampled: true, vertexColors: true }),
      );
      flowers.castShadow = flowers.receiveShadow = true;
      group.add(flowers);
      return group;
    },
  );
}
