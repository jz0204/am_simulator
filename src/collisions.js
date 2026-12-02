// Ground-plane oriented boxes, in metres, centred on each rendered body.
// Each full-size bus fits within one grid cell of every possible contact.
const shapes = {
  1: [0.94, 2.11],
  2: [0.3, 0.25],
  4: [0.33, 0.57],
  8: [1.29, 5.82],
};
const heights = { 1: 1.55, 2: 1.78, 4: 1.88, 8: 3.25 };
const size = 14;
const key = (x, z) => Math.floor(x / size) * 2048 + Math.floor(z / size);
export function overlap(x, z, yaw, mode, b) {
  const [w, l] = shapes[mode],
    [bw, bl] = shapes[b.mode];
  const dx = b.x - x,
    dz = b.z - z;
  // Reservation and shoulder checks also use small negative clearances.
  // Distant bodies must remain distinct from touching bodies (depth zero).
  const extent = w + l + bw + bl + 0.5;
  if (Math.abs(dx) > extent || Math.abs(dz) > extent) return -Infinity;
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw),
    bs = Math.sin(b.yaw),
    bc = Math.cos(b.yaw);
  const ac = Math.abs(sin * bs + cos * bc),
    as = Math.abs(sin * bc - cos * bs);
  return Math.min(
    w + bw * ac + bl * as - Math.abs(dx * cos - dz * sin),
    l + bw * as + bl * ac - Math.abs(dx * sin + dz * cos),
    bw + w * ac + l * as - Math.abs(dx * bc - dz * bs),
    bl + w * as + l * ac - Math.abs(dx * bs + dz * bc),
  );
}
export class CollisionGrid {
  cells = new Map();
  locations = new Map();
  clear() {
    this.cells.clear();
    this.locations.clear();
  }
  add(b) {
    if (!shapes[b.mode]) return;
    const at = key(b.x, b.z),
      old = this.locations.get(b);
    if (at === old) return;
    if (old !== undefined) this.cells.get(old)?.delete(b);
    if (!this.cells.has(at)) this.cells.set(at, new Set());
    this.cells.get(at).add(b);
    this.locations.set(b, at);
  }
  hit(x, z, yaw, mode, ignore, previous) {
    const at = key(x, z);
    for (let c = -1; c <= 1; c++)
      for (let r = -1; r <= 1; r++) {
        const list = this.cells.get(at + 2048 * c + r);
        if (!list) continue;
        for (const b of list) {
          if (b === ignore || b.gone) continue;
          const bottom =
            ignore?.flight?.height ?? previous?.flight?.height ?? 0;
          const otherBottom = b.flight?.height || b.airHeight || 0;
          if (
            bottom >= otherBottom + heights[b.mode] ||
            otherBottom >= bottom + heights[mode]
          )
            continue;
          const depth = overlap(x, z, yaw, mode, b);
          if (
            depth > 0.002 &&
            (!previous ||
              depth >
                overlap(previous.x, previous.z, previous.yaw, mode, b) - 0.0001)
          )
            return b;
        }
      }
    return null;
  }
}

export function touchesBuilding(blocked, x, z, yaw, mode) {
  if (blocked(x, z)) return true;
  const [w, l] = shapes[mode],
    s = Math.sin(yaw),
    c = Math.cos(yaw);
  for (const side of [-w, w])
    for (const end of [-l, l])
      if (blocked(x + c * side + s * end, z - s * side + c * end)) return true;
  return false;
}

// Least-overlapping separating axis of two oriented footprints, from A to B.
export function contactNormal(a, b) {
  const ax = Math.sin(a.yaw),
    az = Math.cos(a.yaw),
    bx = Math.sin(b.yaw),
    bz = Math.cos(b.yaw);
  const [aw, al] = shapes[a.mode],
    [bw, bl] = shapes[b.mode];
  let best = -Infinity,
    nx = 0,
    nz = 1;
  for (const [x, z] of [
    [ax, az],
    [az, -ax],
    [bx, bz],
    [bz, -bx],
  ]) {
    const d = (b.x - a.x) * x + (b.z - a.z) * z;
    const gap =
      Math.abs(d) -
      al * Math.abs(ax * x + az * z) -
      aw * Math.abs(az * x - ax * z) -
      bl * Math.abs(bx * x + bz * z) -
      bw * Math.abs(bz * x - bx * z);
    if (gap > best) {
      best = gap;
      const sign = d < 0 ? -1 : 1;
      nx = x * sign;
      nz = z * sign;
    }
  }
  return [nx, nz];
}
