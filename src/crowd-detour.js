import { gaitPerMetre } from "./gait.js";
import { touchesBuilding } from "./collisions.js";

function obstruction(world, actor, x, z, yaw, previous) {
  return (
    touchesBuilding(world.blocked, x, z, yaw, actor.mode) ||
    world.grid.hit(x, z, yaw, actor.mode, actor, previous) ||
    world.parked.hit(x, z, yaw, actor.mode, null, previous)
  );
}

// Turn gradually as the body clears its neighbour. At very close quarters a
// rider can roll straight back or shuffle sideways before turning the bars.
function detourYaw(world, actor, previous, x, z, heading, step) {
  const turn = Math.atan2(
    Math.sin(heading - previous.yaw),
    Math.cos(heading - previous.yaw),
  );
  const yaw =
    previous.yaw + Math.sign(turn) * Math.min(Math.abs(turn), step * 1.4);
  if (!obstruction(world, actor, x, z, yaw, previous)) return yaw;
  if (
    yaw !== previous.yaw &&
    !obstruction(world, actor, x, z, previous.yaw, previous)
  )
    return previous.yaw;
  return null;
}

// Check the complete turn and lane change at foot/scooter width. A connector
// can go around a parked vehicle but must never cut through a courtyard wall.
function clearWaypoints(world, actor, points) {
  let previous = actor;
  for (const [x, z] of points) {
    const dx = x - previous.x,
      dz = z - previous.z;
    const length = Math.hypot(dx, dz);
    const count = Math.ceil(length / 0.14);
    const yaw = Math.atan2(dx, dz);
    const from = previous;
    for (let i = 1; i <= count; i++) {
      const px = from.x + (dx * i) / count,
        pz = from.z + (dz * i) / count;
      const nextYaw = detourYaw(
        world,
        actor,
        previous,
        px,
        pz,
        yaw,
        length / count,
      );
      if (nextYaw === null) return false;
      previous = { x: px, z: pz, yaw: nextYaw };
    }
  }
  return true;
}

export function findDetour(world, actor, allowed, laneFor) {
  const graph = world.graph,
    candidates = [];
  const forward = actor.edge;
  for (const { e } of graph.nearby(actor.x, actor.z, 12)) {
    for (const edge of [e, e.reverse]) {
      if (!(edge.flags & allowed) || !graph.canUse(edge, actor.mode)) continue;
      const along = (actor.x - edge.x) * edge.dx + (actor.z - edge.z) * edge.dz;
      const end = (edge.entranceAt ?? edge.len) - 0.25;
      const lane = laneFor(edge, actor.mode);
      // Allow a longer return to the same lane around an entire stopped bus.
      for (const advance of edge === forward && along + 7 < end
        ? [7, 14]
        : [7]) {
        const s = Math.max(0, Math.min(end, along + advance));
        const x = edge.x + edge.dx * s - edge.dz * lane,
          z = edge.z + edge.dz * s + edge.dx * lane;
        const distance = Math.hypot(x - actor.x, z - actor.z);
        if (distance < 3 || distance > 16) continue;
        const heading = edge.dx * forward.dx + edge.dz * forward.dz;
        candidates.push({ edge, s, x, z, score: distance + 2 * (1 - heading) });
      }
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const candidate of candidates.slice(0, 14)) {
    const { x, z, edge, s } = candidate;
    if (obstruction(world, actor, x, z, Math.atan2(edge.dx, edge.dz))) continue;
    const dx = x - actor.x,
      dz = z - actor.z,
      d = Math.hypot(dx, dz);
    const nx = -dz / d,
      nz = dx / d;
    for (const side of [0, 1.9, -1.9, 3.1, -3.1]) {
      const points = side
        ? [
            [actor.x + nx * side, actor.z + nz * side],
            [x + nx * side, z + nz * side],
            [x, z],
          ]
        : [[x, z]];
      if (clearWaypoints(world, actor, points)) return { edge, s, points };
    }
  }
  return null;
}

export function followDetour(world, actor, dt) {
  const plan = actor.bypass,
    [x, z] = plan.points[0];
  const dx = x - actor.x,
    dz = z - actor.z,
    d = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz);
  const stride = Math.min(d, dt * Math.min(actor.cruise, 2.8));
  const px = actor.x + (dx * stride) / (d || 1),
    pz = actor.z + (dz * stride) / (d || 1);
  const nextYaw = detourYaw(world, actor, actor, px, pz, yaw, stride);
  if (nextYaw === null) {
    actor.speed = actor.vx = actor.vz = 0;
    return false;
  }
  actor.vx = (px - actor.x) / dt;
  actor.vz = (pz - actor.z) / dt;
  actor.x = px;
  actor.z = pz;
  actor.speed = stride / dt;
  actor.gait += stride * gaitPerMetre;
  actor.yaw = nextYaw;
  if (stride >= d) {
    plan.points.shift();
    if (!plan.points.length) {
      actor.bypass = null;
      actor.edge = plan.edge;
      actor.s = plan.s;
      actor.yaw = Math.atan2(plan.edge.dx, plan.edge.dz);
      actor.cleared = false;
      actor.wait = actor.retries = 0;
    }
  }
  return true;
}
