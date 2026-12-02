import { gateLocal } from "./kyle-gate.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { facade, painted, signage } from "./materials.js";

const shaded = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
});
const white = new T.Color();
const matrix = new T.Matrix4();
const quat = new T.Quaternion();
const v = new T.Vector3();
const one = new T.Vector3(1, 1, 1);
const trim = "#d2bf9e",
  brick = "#9e6f59",
  metal = "#65716f",
  dark = "#4e5553";

class Model {
  constructor() {
    this.parts = new Map();
  }
  add(geometry, pos, color, rotation = [0, 0, 0], material = shaded) {
    quat.setFromEuler(new T.Euler(...rotation));
    geometry.applyMatrix4(matrix.compose(v.set(...pos), quat, one));
    if (geometry.index) geometry = geometry.toNonIndexed();
    if (material === shaded) {
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      white.set(color);
      for (let i = 0; i < colors.length; i += 3) white.toArray(colors, i);
      geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    }
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(geometry);
  }
  box(x, y, z, w, h, d, color, rot = 0) {
    this.add(new T.BoxGeometry(w, h, d), [x, y, z], color, [0, rot, 0]);
  }
  cutStone(x, y, z, w, h, d, color) {
    this.add(
      new RoundedBoxGeometry(w, h, d, 1, Math.min(0.055, h * 0.22)),
      [x, y, z],
      color,
    );
  }
  brickwork(x, y, z, w, h, d, rotation = 0) {
    const g = new T.BoxGeometry(w, h, d);
    const { position, normal, uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) {
      const sideX = Math.abs(normal.getX(i)) > 0.5,
        top = Math.abs(normal.getY(i)) > 0.5;
      uv.setXY(
        i,
        (sideX ? position.getZ(i) : position.getX(i)) / 2.9,
        (top ? position.getZ(i) : position.getY(i)) / 2.9,
      );
    }
    this.add(g, [x, y, z], null, [0, rotation, 0], facade("masonry"));
  }
  cyl(x, y, z, rt, rb, h, color, n = 12) {
    this.add(new T.CylinderGeometry(rt, rb, h, n), [x, y, z], color);
  }
  strut(a, b, r, color, n = 6) {
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const geometry = new T.CylinderGeometry(r, r, dir.length(), n);
    geometry.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        dir.normalize(),
      ),
    );
    this.add(
      geometry,
      a.map((x, i) => (x + b[i]) / 2),
      color,
    );
  }
  sign(x, y, z, w, h, text, rot = 0, bg = "#62313c", fg = "#fff4dd") {
    const mat = new T.MeshLambertMaterial({
      map: signage(
        text,
        bg,
        fg,
        1024,
        Math.max(80, Math.round((1024 * h) / w)),
      ),
      side: T.DoubleSide,
    });
    this.add(new T.PlaneGeometry(w, h), [x, y, z], null, [0, rot, 0], mat);
  }
  finish(parent, x, y, z, angle = 0) {
    const group = new T.Group();
    for (const [mat, geos] of this.parts) {
      const combined = mergeGeometries(geos);
      const m = new T.Mesh(combined, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      geos.forEach((g) => g.dispose());
    }
    group.position.set(x, y, z);
    group.rotation.y = angle;
    parent.add(group);
    return group;
  }
}

// Rounded rectangular stadium sections share vertices across every seating tier.
function bowlRing(w, l, r) {
  const result = [];
  const corners = [
    [w - r, l - r, 0],
    [-w + r, l - r, 90],
    [-w + r, -l + r, 180],
    [w - r, -l + r, 270],
  ];
  for (let k = 0; k < 4; k++) {
    const [x, z, start] = corners[k],
      [nx, nz] = corners[(k + 1) % 4];
    for (let i = 0; i < 5; i++) {
      const a = ((start + i * 18) * Math.PI) / 180;
      result.push([x + r * Math.cos(a), z + r * Math.sin(a)]);
    }
    const ang = ((start + 90) * Math.PI) / 180,
      dx = r * Math.cos(ang),
      dz = r * Math.sin(ang);
    for (let j = 0; j < 12; j++)
      result.push([
        T.MathUtils.lerp(x, nx, j / 12) + dx,
        T.MathUtils.lerp(z, nz, j / 12) + dz,
      ]);
  }
  return result;
}
function seating(model, detailed) {
  const uvs = [];
  const verts = [],
    colors = [],
    col = new T.Color();
  function quad(a, b, c, d, tone, rows = 0) {
    if (!detailed) uvs.push(0, 0, 1, 0, 0, rows, 1, 0, 1, rows, 0, rows);
    col.set(tone);
    for (const p of [a, b, d, b, c, d]) {
      verts.push(...p);
      colors.push(col.r, col.g, col.b);
    }
  }
  const seats = ["#b9b0a6", "#b5aba0", "#a59991", "#a9a095"];
  for (const [tier, params] of [
    [0, [34, 65, 9, 58, 89, 19, 1.2, 10.5, 30]],
    [1, [59, 90, 19, 78, 105, 24, 13.6, 25.7, 22]],
    [2, [79, 106, 24, 106, 135, 28, 28.0, 51.2, 33]],
  ]) {
    const [wi, li, ri, wo, lo, ro, low, high, steps] = params;
    function row(n) {
      const q = n / steps;
      return bowlRing(
        wi + (wo - wi) * q,
        li + (lo - li) * q,
        ri + (ro - ri) * q,
      ).map(([x, z]) => {
        const end = tier === 2 ? Math.max(0, (Math.abs(z) - 77) / 48) : 0;
        return [x, low + (high - low) * q - Math.min(1, end) * q * 5, z];
      });
    }
    let inner = row(0);
    const interval = detailed ? 1 : steps;
    for (let k = 0; k < steps; k += interval) {
      const outer = row(k + interval);
      for (let i = 0; i < inner.length; i++) {
        const j = (i + 1) % inner.length;
        const a = inner[i],
          b = inner[j],
          c = outer[j],
          d = outer[i],
          a1 = [a[0], d[1], a[2]],
          b1 = [b[0], c[1], b[2]];
        const tone =
          tier === 1 && Math.abs(a[0]) > Math.abs(a[2]) * 0.59
            ? ["#905762", "#92555e", "#9f6769"][i % 3]
            : seats[(i * 7 + tier) % 4];
        const mix = (p, q, v) => p.map((s, l) => s + (q[l] - s) * v);
        const aisle = i % 2 === 0 ? 0.09 : 0;
        const start = detailed ? a1 : a,
          end = detailed ? b1 : b;
        quad(mix(start, end, aisle), end, c, mix(d, c, aisle), tone, interval);
        if (aisle)
          quad(start, mix(start, end, aisle), mix(d, c, aisle), d, "#dfd9c9");
        if (detailed) quad(a, b, b1, a1, tier === 1 ? "#6c3e47" : "#817b76");
        if (k === 0) {
          quad(
            [a[0], a[1] - 2.2, a[2]],
            [b[0], b[1] - 2.2, b[2]],
            b,
            a,
            "#72414b",
          );
        }
      }
      inner = outer;
    }
  }
  const lip = bowlRing(106, 135, 28),
    shell = bowlRing(116, 137, 28);
  const lipY = (p) =>
    51.2 - Math.min(1, Math.max(0, (Math.abs(p[1]) - 77) / 48)) * 5;
  const shellY = (p) => 43 - Math.max(0, (Math.abs(p[1]) - 74) / 54) * 9;
  for (let i = 0; i < lip.length; i++) {
    const j = (i + 1) % lip.length,
      a = lip[i],
      b = lip[j],
      c = shell[j],
      d = shell[i];
    quad(
      [a[0], lipY(a), a[1]],
      [b[0], lipY(b), b[1]],
      [c[0], shellY(c), c[1]],
      [d[0], shellY(d), d[1]],
      "#adaba1",
    );
    quad(
      [a[0], lipY(a) - 2.1, a[1]],
      [b[0], lipY(b) - 2.1, b[1]],
      [b[0], lipY(b), b[1]],
      [a[0], lipY(a), a[1]],
      "#a49c91",
    );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  let material = shaded;
  if (!detailed) {
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    const rows = painted(
      8,
      32,
      (c, w, h) => {
        c.fillStyle = "#ffffff";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "#d2ccc6";
        c.fillRect(0, 19, w, 5);
        c.fillStyle = "#a69c96";
        c.fillRect(0, 24, w, 5);
      },
      true,
    );
    material = new T.MeshLambertMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      map: rows,
    });
  }
  const mesh = new T.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  model.add(mesh);
  return mesh;
}
function kyleField(scene, elevation, field) {
  const m = new Model(),
    y = elevation(175.4, 416.9),
    angle = 0.694;
  const turf = new T.MeshLambertMaterial({ map: field });
  m.add(
    new T.PlaneGeometry(59, 122),
    [0, 0.22, 0],
    null,
    [-Math.PI / 2, 0, 0],
    turf,
  );
  m.box(0, -0.19, 0, 69, 0.6, 133, "#607d4c");
  // Open concourses, structural piers and stepped cornices around the bowl.
  const arcade = painted(
    512,
    400,
    (c, w, h) => {
      const rand = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      let seed = 938;
      c.fillStyle = "#ad8973";
      c.fillRect(0, 0, w, h);
      for (let r = 0; r < h; r += 6)
        for (let i = -1; i < 33; i++) {
          c.fillStyle = rand() > 0.5 ? "#976e5b" : "#a17964";
          c.fillRect(i * 18 + (r % 12 ? 9 : 0), r, 17, 5.4);
        }
      const arch = (x, y, r, color) => {
        c.fillStyle = color;
        c.beginPath();
        c.arc(x, y, r, Math.PI, 2 * Math.PI);
        c.lineTo(x + r, h);
        c.lineTo(x - r, h);
        c.closePath();
        c.fill();
      };
      for (const x of [128, 384]) {
        arch(x, 188, 99, "#d9c3a2");
        arch(x, 188, 81, "#5d544b");
        arch(x, 190, 72, "#455254");
        c.fillStyle = "#ab9c82";
        c.fillRect(x - 74, 198, 148, 7);
        c.fillRect(x - 3.5, 115, 7, h);
        c.fillRect(x - 72, 285, 144, 6);
        c.strokeStyle = "#a49479";
        c.lineWidth = 2;
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 11;
          c.beginPath();
          c.moveTo(x + 82 * Math.cos(a), 188 - 82 * Math.sin(a));
          c.lineTo(x + 99 * Math.cos(a), 188 - 99 * Math.sin(a));
          c.stroke();
        }
      }
      c.fillStyle = "#cfba9c";
      c.fillRect(0, 0, w, 13);
      c.fillRect(0, 40, w, 7);
    },
    true,
  );
  const arcadeMat = new T.MeshLambertMaterial({
    map: arcade,
    side: T.DoubleSide,
  });
  const ring = bowlRing(116, 137, 28);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz);
    const x = (a[0] + b[0]) / 2,
      z = (a[1] + b[1]) / 2,
      rot = -Math.atan2(dz, dx);
    const h = 43 - Math.max(0, (Math.abs(z) - 74) / 54) * 9;
    m.box(x, -3.8, z, length + 0.18, 7.8, 4.98, "#9f9284", rot);
    m.box(x, 4, z, length + 0.2, 8, 5, brick, rot);
    const outer = new T.PlaneGeometry(length + 0.035, 8.2);
    const repeats = Math.max(1, Math.round(length / 10));
    for (let k = 0; k < outer.attributes.uv.count; k++)
      outer.attributes.uv.setX(k, outer.attributes.uv.getX(k) * repeats);
    m.add(
      outer,
      [x + (dz / length) * 2.54, 4.05, z - (dx / length) * 2.54],
      null,
      [0, rot, 0],
      arcadeMat,
    );
    m.box(x, 9.2, z, length + 0.3, 2.5, 5.8, trim, rot);
    m.box(x * 0.995, 22.8, z * 0.995, length + 0.04, 24.8, 1.6, "#747873", rot);
    for (const level of [15, 22.6, 30.2]) {
      m.box(x * 1.006, level, z * 1.006, length, 3.2, 1.2, "#637476", rot);
      for (let j = 1; j < 4; j++) {
        const t = j / 4;
        m.box(
          (a[0] + dx * t) * 1.012,
          level,
          (a[1] + dz * t) * 1.012,
          0.19,
          3.45,
          0.32,
          trim,
          rot,
        );
      }
    }
    for (const h0 of [12.5, 20, 27.5, h]) {
      m.box(x, h0, z, length + 0.36, 1.25, 5.8, trim, rot);
      m.box(x * 0.984, h0 - 2, z * 0.984, length + 0.1, 3.3, 1.2, dark, rot);
    }
    m.brickwork(a[0], h * 0.51, a[1], 1.65, h, 5.3, rot);
    m.box(a[0], 6.8, a[1], 2.5, 13.6, 6.1, trim, rot);
  }
  // Sideline roof trusses, press glazing and banks of stadium lighting.
  for (const side of [-1, 1]) {
    m.box(side * 100, 55, 0, 18, 3, 167, trim);
    m.box(side * 99, 53.4, 0, 20, 3.6, 161, "#56696f");
    m.box(side * 101, 58.0, 0, 28, 1.8, 177, "#dedbd1");
    m.box(side * 87.1, 57.2, 0, 0.6, 1.35, 177, "#aaa99c");
    for (let z = -84; z <= 84; z += 6) {
      m.box(side * 101, 59.0, z, 28, 0.16, 0.2, "#b5b3aa");
      m.box(side * 89, 53.3, z, 0.52, 4.2, 0.56, trim);
      if (z % 12 === 0) {
        m.strut([side * 111, 42, z], [side * 99, 58, z], 0.52, metal);
        m.strut([side * 110, 52, z], [side * 89, 57.2, z], 0.23, metal);
      }
    }
    for (let z = -74; z <= 75; z += 24.5) {
      m.box(side * 90, 60.2, z, 0.4, 3.7, 0.4, metal);
      m.box(side * 90, 62, z, 1.1, 1.5, 9, "#4c5353");
      for (let l = -3.45; l <= 3.5; l += 1.15)
        m.box(side * 89.4, 62, z + l, 0.2, 0.82, 0.8, "#ece8d4");
    }
  }
  for (const x of [-97, 97])
    for (const z of [-97, 97]) {
      m.box(x, 21, z, 25.6, 42, 25.4, brick);
      for (const vx of [-1, 1])
        for (const vz of [-1, 1])
          m.box(x + 12.4 * vx, 21, z + 12.4 * vz, 1.5, 42.8, 1.5, trim);
      for (const hi of [9, 23, 38, 42.3]) m.box(x, hi, z, 27.1, 1.15, 27, trim);
      for (let h = 13; h < 41; h += 5)
        m.box(x, h, z + Math.sign(z) * 12.78, 8.2, 2.7, 0.24, "#536167");
      const pavilion = new T.ConeGeometry(17.8, 5.7, 4);
      pavilion.rotateY(Math.PI / 4);
      m.add(pavilion, [x, 45.6, z], "#a8b1ad");
      m.cyl(x, 50.4, z, 0.15, 0.15, 5, metal);
      m.box(x + 1.6, 52.1, z, 3.2, 1.6, 0.08, "#702e3d");
    }
  for (const s of [-1, 1]) {
    const z = s * 133,
      width = s === 1 ? 54 : 29,
      height = s === 1 ? 19 : 9,
      boardY = s === 1 ? 57 : 49;
    for (const x of [-width * 0.34, width * 0.34])
      m.box(x, boardY - 10, z, 2.2, 22, 2.2, metal);
    m.box(0, boardY, z, width + 1, height + 1, 1.7, "#494649");
    m.sign(
      0,
      boardY,
      z - s * 0.89,
      width,
      height,
      "TEXAS A&M",
      s === 1 ? Math.PI : 0,
    );
    m.sign(
      0,
      boardY,
      z + s * 0.89,
      width,
      height,
      "KYLE FIELD",
      s === 1 ? 0 : Math.PI,
    );
    const gz = s * 54.86;
    m.strut([0, 0.4, gz + s * 2.3], [0, 3.1, gz + s * 2.3], 0.09, "#f2c84a");
    m.strut([0, 3.1, gz + s * 2.3], [0, 3.1, gz], 0.1, "#f2c84a");
    m.strut([-2.82, 3.1, gz], [2.82, 3.1, gz], 0.09, "#f2c84a");
    for (const x of [-2.82, 2.82])
      m.strut([x, 3.1, gz], [x, 9.2, gz], 0.075, "#f2c84a");
  }
  for (const s of [-1, 1]) {
    m.sign(
      s * 119.1,
      26,
      0,
      56,
      4.7,
      "KYLE FIELD",
      (s * Math.PI) / 2,
      "#b9a68b",
      "#562f34",
    );
    for (let z = -46; z <= 46; z += 15.3) {
      m.box(s * 28, 0.65, z, 0.75, 1.3, 6, "#73384a");
    }
  }
  const [gateX, gateZ] = gateLocal;
  for (const side of [-1, 1]) {
    m.box(gateX + side * 2.8, 1.85, gateZ, 0.22, 3.4, 0.28, "#653040");
    m.box(gateX + side * 2.8, 2.95, gateZ, 0.28, 0.32, 0.32, "#f3dca1");
  }
  m.box(gateX, 3.5, gateZ, 5.9, 0.85, 0.28, "#572032");
  m.sign(
    gateX,
    3.51,
    gateZ + 0.151,
    5.6,
    0.69,
    "EXIT  ·  PLAZA",
    0,
    "#572032",
    "#fff0c7",
  );
  for (let step = 1; step <= 3; step++)
    for (const side of [-1, 1])
      m.box(
        gateX + side * 0.36,
        0.246,
        gateZ + step * 1.9,
        0.96,
        0.03,
        0.14,
        "#ffe2a3",
        side * -0.52,
      );
  const group = m.finish(scene, 175.4, y + 1.0, 416.9, angle);
  const distant = seating(group, false);
  let close;
  return {
    fieldY: y + 1.24,
    updateSeating(eye, quality) {
      const range = quality === "mobile" ? 195 : 650;
      const detailed =
        quality === "ultra" || eye.distanceTo(group.position) < range;
      if (detailed && !close) close = seating(group, true);
      distant.visible = !detailed;
      if (close) close.visible = detailed;
    },
  };
}
function flutedShaft() {
  // Entasis and shallow cut flutes share one indexed surface around each shaft.
  const sections = [
    [0, 0.92],
    [0.2, 0.94],
    [2.9, 0.9],
    [6.5, 0.84],
    [10.3, 0.758],
    [10.5, 0.765],
  ];
  const flutes = 20,
    sides = flutes * 6;
  const g = new T.CylinderGeometry(1, 1, 1, sides, sections.length - 1, true);
  const position = g.attributes.position;
  for (let j = 0; j < sections.length; j++) {
    const [y, r] = sections[sections.length - 1 - j];
    for (let i = 0; i <= sides; i++) {
      const a = (i * Math.PI * 2) / sides,
        groove = Math.abs(Math.sin(a * flutes * 0.5));
      const radius = r - 0.052 * groove;
      position.setXYZ(
        j * (sides + 1) + i,
        Math.sin(a) * radius,
        y,
        Math.cos(a) * radius,
      );
    }
  }
  g.computeVertexNormals();
  return g;
}
const academicOrigin = [120.8, -233.8],
  academicYaw = 0.69;
const landingX = -17.65,
  landingHeight = 2.6,
  risers = 15,
  tread = 0.34;
const firstStep = landingX - risers * tread,
  columnBays = [-7.7, -4.6, -1.55, 1.55, 4.6, 7.7];
function academic(scene, ground) {
  const m = new Model(),
    copper = "#8b9e8c",
    stone = "#d5c4a4";
  m.box(0, 16.9, 0, 24.8, 0.8, 76, "#b7a892");
  for (const s of [-1, 1]) {
    const roof = new T.ConeGeometry(1, 3.6, 4);
    roof.rotateY(Math.PI / 4);
    roof.scale(17, 1, 24);
    m.add(roof, [0, 18.9, s * 22], "#986b57");
  }
  m.cyl(0, 19.1, 0, 9.2, 9.5, 4.3, stone, 32);
  m.cyl(0, 21.2, 0, 10.1, 10.0, 0.75, trim, 32);
  m.cyl(0, 22.6, 0, 8.5, 8.6, 2.8, "#697a77", 40);
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI) / 10;
    m.cyl(8.55 * Math.sin(a), 22.8, 8.55 * Math.cos(a), 0.43, 0.5, 3.1, stone);
  }
  const profile = [
    [0, 8.95],
    [0.9, 8.7],
    [2.8, 8.1],
    [4.6, 7.1],
    [6.5, 5.4],
    [8.1, 3.1],
    [8.9, 1.5],
  ];
  m.add(
    new T.LatheGeometry(
      profile.map(([h, r]) => new T.Vector2(r, h)),
      48,
    ),
    [0, 24.2, 0],
    copper,
  );
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    for (let j = 1; j < profile.length; j++) {
      const p = profile[j - 1],
        q = profile[j];
      m.strut(
        [Math.sin(a) * p[1], 24.2 + p[0], Math.cos(a) * p[1]],
        [Math.sin(a) * q[1], 24.2 + q[0], Math.cos(a) * q[1]],
        0.09,
        "#728879",
      );
    }
  }
  m.cyl(0, 34.0, 0, 1.65, 1.8, 2, copper);
  m.cyl(0, 35.7, 0, 0.2, 1.9, 1.6, copper);
  m.cyl(0, 37.0, 0, 0.07, 0.12, 1.5, metal);
  m.box(-13.9, 1.3, 0, 7.5, 2.6, 19, stone);
  for (let i = 0; i < risers; i++) {
    const x = firstStep + (i + 0.5) * tread,
      h = ((i + 1) * landingHeight) / risers;
    m.cutStone(x, h / 2, 0, tread + 0.01, h, 19.5, stone);
    m.box(x - tread * 0.5, h - 0.036, 0, 0.062, 0.06, 19.54, "#bfad91");
  }
  for (const z of [-8.65, 8.65]) {
    const topAt = (x) =>
      0.87 + ((x - firstStep) * landingHeight) / (landingX - firstStep);
    m.strut(
      [firstStep, topAt(firstStep), z],
      [landingX, topAt(landingX), z],
      0.041,
      metal,
      8,
    );
    for (const i of [0, 7, 14]) {
      const x = firstStep + (i + 0.5) * tread;
      m.strut(
        [x, ((i + 1) * landingHeight) / risers, z],
        [x, topAt(x), z],
        0.034,
        metal,
        8,
      );
    }
  }
  for (const z of columnBays) {
    m.add(flutedShaft(), [-15.8, 3.24, z], stone);
    for (const [yy, ra, rb, h] of [
      [3.15, 0.98, 1.04, 0.14],
      [3.29, 0.95, 0.99, 0.15],
      [13.66, 0.91, 0.79, 0.18],
      [13.83, 1.04, 0.91, 0.18],
    ])
      m.cyl(-15.8, yy, z, ra, rb, h, stone, 32);
    m.cutStone(-15.8, 2.8, z, 2, 0.65, 2, trim);
    m.cutStone(-15.8, 14.2, z, 2.15, 0.85, 2.15, trim);
  }
  m.cutStone(-13.4, 15.0, 0, 7.4, 1.4, 19.8, stone);
  m.cutStone(-13.4, 15.75, 0, 8.1, 0.45, 20.8, trim);
  m.cutStone(-13.4, 16.2, 0, 8.6, 0.4, 21.3, stone);
  const pediment = new T.BufferGeometry();
  pediment.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [-17.6, 16.4, -10.5, -17.6, 16.4, 10.5, -17.6, 19.7, 0],
      3,
    ),
  );
  pediment.setAttribute(
    "uv",
    new T.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2),
  );
  pediment.computeVertexNormals();
  m.add(pediment, [0, 0, 0], "#cabc9e");
  for (let side of [-1, 1]) {
    const slope = side * Math.atan2(3.3, 10.5);
    for (const [x, y, depth, height] of [
      [-17.68, 18, 0.33, 0.2],
      [-17.75, 18.22, 0.49, 0.22],
    ]) {
      m.add(
        new T.BoxGeometry(depth, height, 11.2),
        [x, y, side * 5.25],
        stone,
        [slope, 0, 0],
      );
    }
  }
  for (let j = -13; j <= 13; j++)
    m.box(-17.49, 15.91, j * 0.76, 0.38, 0.25, 0.34, "#bda98b");
  m.sign(
    -17.16,
    15.0,
    0,
    13.6,
    1.05,
    "ACADEMIC BUILDING",
    -Math.PI / 2,
    "#c9b89e",
    "#5b5141",
  );
  for (const z of [-6.15, 0, 6.15]) {
    m.cutStone(-14.34, 5.2, z, 0.55, 5.3, 3.7, trim);
    m.box(-14.68, 5.2, z, 0.14, 4.9, 3.15, "#474740");
    m.box(-14.77, 5.0, z, 0.08, 4.4, 0.07, "#bca583");
    m.box(-14.8, 6.6, z, 0.09, 0.1, 3.1, "#bca583");
    for (const side of [-1, 1]) {
      m.box(-14.83, 5.43, z + side * 0.77, 0.06, 1.65, 1.27, "#61716b");
      m.box(-14.83, 3.8, z + side * 0.77, 0.06, 0.66, 1.13, "#665543");
      m.strut(
        [-14.95, 4.2, z + side * 0.16],
        [-14.95, 4.65, z + side * 0.16],
        0.035,
        "#bda674",
        8,
      );
      for (const y of [4.22, 4.63])
        m.strut(
          [-14.82, y, z + side * 0.16],
          [-14.95, y, z + side * 0.16],
          0.029,
          "#af966b",
        );
    }
  }
  for (const z of columnBays) {
    for (const [yy, rr] of [
      [3.3, 1.02],
      [3.55, 0.96],
      [13.25, 0.86],
      [13.48, 0.94],
      [13.77, 1.06],
    ])
      m.cyl(-15.8, yy, z, rr, rr + 0.035, 0.18, stone, 20);
  }
  const [cx, cz] = academicOrigin,
    base = ground(cx, cz),
    cos = Math.cos(academicYaw),
    sin = Math.sin(academicYaw);
  m.finish(scene, cx, base, cz, academicYaw);
  return {
    height(x, z) {
      const dx = x - cx,
        dz = z - cz;
      if (Math.abs(dx) > 32 || Math.abs(dz) > 32) return -Infinity;
      const along = cos * dx - sin * dz,
        across = Math.abs(sin * dx + cos * dz);
      if (
        along < firstStep ||
        along > -10.15 ||
        across > (along < landingX ? 9.75 : 9.5)
      )
        return -Infinity;
      const level = Math.min(
        risers,
        1 + Math.floor((along - firstStep) / tread),
      );
      return base + (level * landingHeight) / risers;
    },
    blocked(x, z) {
      const dx = x - cx,
        dz = z - cz;
      if (Math.abs(dx) > 26 || Math.abs(dz) > 26) return false;
      const along = cos * dx - sin * dz + 15.8,
        across = sin * dx + cos * dz;
      return (
        Math.abs(along) < 1.12 &&
        columnBays.some((bay) => Math.abs(across - bay) < 1.12)
      );
    },
  };
}
function bellTower(scene, ground) {
  const m = new Model(),
    cream = "#d8c8aa";
  m.box(0, 0.65, 0, 13, 1.3, 13, cream);
  m.brickwork(0, 15.1, 0, 8.2, 28.8, 8.2);
  for (const x of [-3.8, 3.8])
    for (const z of [-3.8, 3.8]) m.box(x, 17.5, z, 1.0, 34, 1.0, cream);
  for (const h of [2.1, 24.3, 29.3, 35.9, 38.1])
    m.box(0, h, 0, 9.1, 0.86, 9.1, cream);
  const clock = painted(256, 256, (c, w) => {
    c.fillStyle = "#dcd8c3";
    c.beginPath();
    c.arc(128, 128, 123, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#4b453c";
    c.lineWidth = 9;
    c.stroke();
    c.strokeStyle = "#8d8773";
    c.lineWidth = 1.8;
    for (const r of [90, 112]) {
      c.beginPath();
      c.arc(128, 128, r, 0, Math.PI * 2);
      c.stroke();
    }
    for (let i = 0; i < 60; i++) {
      c.save();
      c.translate(128, 128);
      c.rotate((i * Math.PI) / 30);
      c.fillStyle = "#565548";
      c.fillRect(-0.85, -109, 1.7, 5);
      c.restore();
    }
    for (let i = 0; i < 12; i++) {
      c.save();
      c.translate(128, 128);
      c.rotate((i * Math.PI) / 6);
      c.fillStyle = "#534b42";
      c.fillRect(-3, -110, 6, 14);
      c.restore();
    }
    c.beginPath();
    c.moveTo(75, 87);
    c.lineTo(128, 128);
    c.lineTo(180, 64);
    c.lineWidth = 7;
    c.strokeStyle = "#443f36";
    c.lineCap = "round";
    c.stroke();
    c.beginPath();
    c.arc(128, 128, 6, 0, 2 * Math.PI);
    c.fillStyle = "#b39864";
    c.fill();
  });
  const cm = new T.MeshLambertMaterial({
    map: clock,
    transparent: true,
    alphaTest: 0.5,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    m.add(
      new T.PlaneGeometry(3.65, 3.65),
      [4.13 * Math.sin(a), 26.75, 4.13 * Math.cos(a)],
      null,
      [0, a, 0],
      cm,
    );
    m.add(
      new T.TorusGeometry(1.78, 0.093, 8, 48),
      [4.19 * Math.sin(a), 26.75, 4.19 * Math.cos(a)],
      "#716450",
      [0, a, 0],
    );
    m.box(
      4.11 * Math.sin(a),
      14.6,
      4.11 * Math.cos(a),
      2.75,
      17.7,
      0.14,
      "#80553f",
      a,
    );
    for (const j of [-1, 0, 1]) {
      const x = 4.22 * Math.sin(a) + j * 0.79 * Math.cos(a),
        z = 4.22 * Math.cos(a) - j * 0.79 * Math.sin(a);
      m.box(x, 15.01, z, 0.35, 16.65, 0.15, "#94684e", a);
    }
  }
  for (const x of [-3.25, 3.25])
    for (const z of [-3.25, 3.25]) m.brickwork(x, 33.6, z, 1.35, 8.5, 1.35);
  for (const z of [-1.28, 1.28]) {
    m.box(0, 35.25, z, 6.3, 0.25, 0.23, "#55594f");
    for (const x of [-1.62, 1.62]) {
      const k = z < 0 ? 0.82 : 1;
      const flute = [
        [0.98, 0],
        [1.04, 0.1],
        [0.99, 0.2],
        [0.83, 0.28],
        [0.63, 0.59],
        [0.49, 1.07],
        [0.415, 1.27],
        [0.27, 1.39],
        [0.06, 1.42],
      ];
      const bell = new T.LatheGeometry(
        flute.map(([r, y]) => new T.Vector2(r * k, y * k)),
        24,
      );
      const y = 35.04 - 1.45 * k;
      m.add(bell, [x, y, z], "#82704e");
      m.cyl(x, y + 0.06, z, 0.1, 0.1, 0.84 * k, "#575142");
      m.add(
        new T.SphereGeometry(0.18 * k, 12, 8),
        [x, y - 0.31 * k, z],
        "#6c604a",
      );
      m.cyl(x, 35.03, z, 0.1, 0.13, 0.43, "#4f5147");
    }
  }
  for (const side of [-1, 1]) {
    m.strut([-3.08, 30, side * 3.15], [-1.7, 35.2, side * 3.15], 0.068, metal);
    m.strut([3.08, 30, side * 3.15], [1.7, 35.2, side * 3.15], 0.068, metal);
    for (let j = -3; j <= 3; j++) {
      m.box(j, 35.31, side * 4.04, 0.34, 0.35, 0.46, cream);
      m.box(side * 4.04, 35.31, j, 0.46, 0.35, 0.34, cream);
    }
  }
  const roof = new T.ConeGeometry(6.5, 5.8, 4);
  roof.rotateY(Math.PI / 4);
  m.add(roof, [0, 41.1, 0], "#839382");
  m.cyl(0, 44.7, 0, 0.06, 0.17, 1.5, cream);
  m.finish(scene, -243.45, ground(-243.45, 68.7), 68.7, 0.69);
}
function reed(scene, ground) {
  const m = new Model();
  const shape = [
    new T.Vector2(0.01, 0),
    new T.Vector2(1, -6),
    new T.Vector2(1, 0),
    new T.Vector2(1, 10.2),
    new T.Vector2(0.94, 13),
    new T.Vector2(0.93, 16.5),
    new T.Vector2(0.67, 21.9),
    new T.Vector2(0.38, 24.4),
    new T.Vector2(0.01, 25.5),
  ];
  const roof = new T.LatheGeometry(shape, 64);
  roof.scale(69, 1, 72);
  m.add(roof, [0, 0, 0], "#d2ccbb");
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      x = 68.7 * Math.sin(a),
      z = 71.7 * Math.cos(a);
    m.box(x, 6.4, z, 7.8, 5.1, 0.65, "#64797a", a);
    m.box(x, 2.0, z, 8.1, 3.8, 0.7, trim, a);
  }
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16;
    for (let j = 4; j < shape.length - 1; j++) {
      const at = (point) => [
        point.x * 69 * Math.sin(a),
        point.y + 0.1,
        point.x * 72 * Math.cos(a),
      ];
      m.strut(at(shape[j]), at(shape[j + 1]), 0.095, "#afa998", 6);
    }
  }
  for (const side of [-1, 1]) {
    const front = side * 72.15;
    for (let i = -2; i <= 2; i++) {
      const x = i * 3.2;
      m.box(x, 2.15, front, 2.96, 4.28, 0.3, "#535f61");
      for (const leaf of [-1, 1]) {
        m.box(
          x + leaf * 0.71,
          1.74,
          front + side * 0.18,
          1.27,
          3.22,
          0.06,
          "#758d90",
        );
        m.box(
          x + leaf * 0.19,
          1.33,
          front + side * 0.25,
          0.055,
          0.56,
          0.08,
          "#b8b7a7",
        );
      }
      m.box(x, 3.54, front + side * 0.2, 2.92, 0.105, 0.1, metal);
    }
    m.box(0, 4.88, front + side * 1.33, 17.5, 0.3, 3.5, "#b3aa98");
    for (const x of [-7.9, -3.2, 3.2, 7.9])
      m.strut([x, 5.86, front], [x, 4.99, front + side * 2.85], 0.055, metal);
  }
  m.sign(0, 9, 72.3, 29, 3.7, "REED ARENA", 0, "#b6ac99", "#622e3a");
  m.finish(scene, -366.1, ground(-366.1, 893.4), 893.4, 0.69);
}
function spiritRing(scene, ground) {
  const m = new Model(),
    r = 18.5;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6,
      x = r * Math.sin(a),
      z = r * Math.cos(a);
    for (const s of [-1, 1])
      m.box(
        x + s * 1.24 * Math.cos(a),
        2.32,
        z - s * 1.24 * Math.sin(a),
        0.55,
        4.65,
        1.45,
        "#a5836c",
        a,
      );
    m.box(x, 4.64, z, 3.05, 0.59, 1.48, "#b39e87", a);
    for (let j = 0; j < 2; j++) {
      const aa = a + 0.16 + j * 0.18;
      m.box(
        r * Math.sin(aa),
        0.53,
        r * Math.cos(aa),
        2.8,
        1.06,
        1.25,
        "#b6a99a",
        aa,
      );
    }
  }
  m.finish(scene, 638, ground(638, -1012), -1012);
}
export function addLandmarks(scene, ground, stadiumParent, field) {
  const stadium = kyleField(stadiumParent, ground, field);
  const portico = academic(scene, ground);
  bellTower(scene, ground);
  reed(scene, ground);
  spiritRing(scene, ground);
  return { ...stadium, portico };
}
