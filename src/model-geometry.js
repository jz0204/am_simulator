import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Elliptical section profiles let fabric, skin and moulded surfaces share a continuous silhouette.
// Each section specifies height, half-width, half-depth and a centre offset along Z.
export function loft(sections, sides = 12, exponent = 1) {
  const pos = [],
    uv = [],
    indices = [];
  for (let j = 0; j < sections.length; j++) {
    const [y, w, d, z = 0, x = 0] = sections[j];
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides,
        s = Math.sin(a),
        c = Math.cos(a);
      pos.push(
        x + w * Math.sign(s) * Math.abs(s) ** exponent,
        y,
        z + d * Math.sign(c) * Math.abs(c) ** exponent,
      );
      uv.push(i / sides, j / (sections.length - 1));
      if (j) {
        const next = (i + 1) % sides,
          lo = (j - 1) * sides,
          hi = j * sides;
        indices.push(lo + i, lo + next, hi + next, lo + i, hi + next, hi + i);
      }
    }
  }
  const top = (sections.length - 1) * sides;
  // Keep cap normals separate. A shared triangle fan puts a visible dark wedge
  // on the side of sleeves, trouser legs and other short closed sections.
  const lowerCap = pos.length / 3,
    upperCap = lowerCap + sides;
  for (const ring of [0, top]) {
    for (let i = ring; i < ring + sides; i++) {
      pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      uv.push(uv[i * 2], uv[i * 2 + 1]);
    }
  }
  for (let i = 1; i < sides - 1; i++)
    indices.push(
      lowerCap,
      lowerCap + i + 1,
      lowerCap + i,
      upperCap,
      upperCap + i,
      upperCap + i + 1,
    );
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
export function rod(start, end, base, tip = base, sides = 8) {
  const a = new T.Vector3(...start),
    b = new T.Vector3(...end),
    d = b.clone().sub(a);
  const g = new T.CylinderGeometry(tip, base, d.length(), sides, 1, true);
  g.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      d.normalize(),
    ),
  );
  a.lerp(b, 0.5);
  return g.translate(a.x, a.y, a.z);
}
export function model(draw) {
  const pieces = [],
    temp = new T.Object3D(),
    tone = new T.Color();
  function part(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    temp.position.set(x, y, z);
    temp.rotation.set(rx, ry, rz);
    temp.scale.setScalar(1);
    temp.updateMatrix();
    g.applyMatrix4(temp.matrix);
    tone.set(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    const source = g.getAttribute("color");
    for (let i = 0; i < g.attributes.position.count; i++) {
      colors[i * 3] = tone.r * (source ? source.getX(i) : 1);
      colors[i * 3 + 1] = tone.g * (source ? source.getY(i) : 1);
      colors[i * 3 + 2] = tone.b * (source ? source.getZ(i) : 1);
    }
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    pieces.push(g);
  }
  const box = (x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) =>
    part(new T.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);
  const cylinder = (x, y, z, rt, rb, h, c, rz = 0, rx = 0, n = 8) =>
    part(new T.CylinderGeometry(rt, rb, h, n), c, x, y, z, rx, 0, rz);
  const oval = (x, y, z, w, h, d, c, tilt = 0) =>
    part(new T.SphereGeometry(0.5, 10, 7).scale(w, h, d), c, x, y, z, tilt);
  draw(box, cylinder, part, oval);
  const g = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return g;
}
