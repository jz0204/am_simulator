import { overlap, touchesBuilding } from "./collisions.js";

// A stalled turn may have no free offset on the actor's current short link.
// Search nearby pavement for a continuous escape with the body's real width.
export function findShoulder(world, actor, bus) {
  const start = { x: actor.x, z: actor.z, i: 0, j: 0 };
  const open = [start],
    seen = new Set([0]);
  const side = Math.cos(bus.yaw),
    back = Math.sin(bus.yaw);
  const sign = (actor.x - bus.x) * side - (actor.z - bus.z) * back < 0 ? -1 : 1;
  const steps = [
    [sign, 0],
    [sign, 1],
    [sign, -1],
    [0, 1],
    [0, -1],
    [-sign, 0],
    [-sign, 1],
    [-sign, -1],
  ];
  for (let n = 0; n < open.length; n++) {
    const p = open[n];
    if (
      n &&
      !bus.preview
        .slice(0, 6)
        .some(
          (b) =>
            overlap(p.x, p.z, actor.yaw, actor.mode, b) > -0.22 &&
            Math.hypot(p.x - b.x, p.z - b.z) < 10,
        ) &&
      (actor.mode !== 1 || world.graph.paved(p.x, p.z))
    ) {
      const points = [];
      for (let at = p; at !== start; at = at.prev) points.push([at.x, at.z]);
      return points.reverse();
    }
    for (const [u, v] of steps) {
      const i = p.i + u,
        j = p.j + v,
        key = i * 64 + j;
      if (Math.abs(i) > 10 || Math.abs(j) > 11 || seen.has(key)) continue;
      const x = start.x + (i * side + j * back) * 0.8,
        z = start.z + (j * side - i * back) * 0.8;
      if (
        isBlocked(world, actor, (p.x + x) * 0.5, (p.z + z) * 0.5, p) ||
        isBlocked(world, actor, x, z, p)
      )
        continue;
      seen.add(key);
      open.push({ i, j, x, z, prev: p });
    }
  }
}
export function isBlocked(world, actor, x, z, p) {
  return (
    touchesBuilding(world.blocked, x, z, actor.yaw, actor.mode) ||
    world.parked.hit(x, z, actor.yaw, actor.mode) ||
    world.grid.hit(x, z, actor.yaw, actor.mode, actor, {
      x: p.x,
      z: p.z,
      yaw: actor.yaw,
    })
  );
}
