import { Vector3 } from "three";

// Restore the wall planes of the quantized survey. Adjacent triangles from
// one elevation share a tangent even when a vertex rounded to the next 5 cm.
export function facadePlanes(points, start, count, spacing = 2.75) {
  const faces = new Array(count / 3),
    vertices = new Map(),
    edges = new Map();
  const p = new Vector3(),
    q = new Vector3(),
    r = new Vector3(),
    normal = new Vector3();
  function vertexId(point) {
    // Three signed int16 coordinates fit losslessly in a JavaScript number.
    const key =
      (point.x + 32768) * 4294967296 +
      (point.y + 32768) * 65536 +
      point.z +
      32768;
    if (!vertices.has(key)) vertices.set(key, vertices.size);
    return vertices.get(key);
  }
  function root(face) {
    while (face.parent !== face) {
      face.parent = face.parent.parent;
      face = face.parent;
    }
    return face;
  }
  for (let f = 0; f < faces.length; f++) {
    const at = (start + f * 3) * 3;
    p.fromArray(points, at);
    q.fromArray(points, at + 3);
    r.fromArray(points, at + 6);
    const low = Math.min(p.y, q.y, r.y),
      high = Math.max(p.y, q.y, r.y);
    if (high - low < 15) continue;
    const a = vertexId(p),
      b = vertexId(q),
      c = vertexId(r);
    normal.crossVectors(q.sub(p), r.sub(p));
    const area = normal.length();
    if (!area || Math.abs(normal.y) > area * 0.3) continue;
    const flat = Math.hypot(normal.x, normal.z);
    const face = (faces[f] = {
      nx: normal.x / flat,
      nz: normal.z / flat,
      area,
      size: 1,
      low,
      high,
    });
    face.parent = face;
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = Math.min(u, v) * count + Math.max(u, v);
      const others = edges.get(key);
      if (others) {
        for (const other of others) {
          if (face.nx * other.nx + face.nz * other.nz <= 0.978) continue;
          let group = root(face),
            neighbor = root(other);
          // A curved wall can turn gradually through 90 degrees. Limit the
          // angular spread even when each consecutive triangle is similar.
          if (
            group === neighbor ||
            group.nx * neighbor.nx + group.nz * neighbor.nz <= 0.978
          )
            continue;
          if (group.size < neighbor.size) [group, neighbor] = [neighbor, group];
          neighbor.parent = group;
          group.size += neighbor.size;
        }
        others.push(face);
      } else edges.set(key, [face]);
    }
  }
  const groups = new Map();
  for (let i = 0; i < faces.length; i++) {
    const face = faces[i];
    if (!face) continue;
    const parent = root(face);
    let plane = groups.get(parent);
    if (!plane) {
      plane = {
        area: 0,
        tx: 0,
        tz: 0,
        min: Infinity,
        max: -Infinity,
        low: Infinity,
        high: -Infinity,
      };
      groups.set(parent, plane);
    }
    plane.area += face.area / 2;
    plane.tx += face.nz * face.area;
    plane.tz -= face.nx * face.area;
    plane.low = Math.min(plane.low, face.low);
    plane.high = Math.max(plane.high, face.high);
    faces[i] = plane;
  }
  for (const plane of groups.values()) {
    const length = Math.hypot(plane.tx, plane.tz) || 1;
    plane.tx /= length;
    plane.tz /= length;
  }
  for (let i = 0; i < faces.length; i++) {
    const plane = faces[i];
    if (!plane) continue;
    for (let v = 0; v < 3; v++) {
      const at = (start + i * 3 + v) * 3;
      const u = points[at] * plane.tx + points[at + 2] * plane.tz;
      plane.min = Math.min(plane.min, u);
      plane.max = Math.max(plane.max, u);
    }
  }
  // A tall, wide facade may be only a thin open lattice of connected columns.
  // Test the occupied area as well as its bounding box before assigning glass.
  for (const plane of groups.values()) {
    const width = plane.max - plane.min,
      height = plane.high - plane.low;
    plane.glazed =
      width * 0.05 >= 4.2 &&
      height * 0.05 >= 2.5 &&
      plane.area >= width * height * 0.38;
    plane.origin = plane.min * 0.05;
    const widthM = width * 0.05;
    plane.scale = plane.glazed
      ? (Math.max(1, Math.round(widthM / spacing)) * spacing) / widthM
      : 1;
  }
  return faces;
}
