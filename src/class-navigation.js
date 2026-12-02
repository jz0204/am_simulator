// Build the routes toward a single entrance once. A detour then needs only a
// local street lookup, even when the next class is across campus.
function clearSegment(x, z, u, v, blocked) {
  const dx = u - x,
    dz = v - z,
    length = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(length / 0.52));
  const sx = length ? (-dz * 0.33) / length : 0,
    sz = length ? (dx * 0.33) / length : 0;
  for (let i = 1; i <= steps; i++) {
    const px = x + (dx * i) / steps,
      pz = z + (dz * i) / steps;
    if (
      blocked(px, pz) ||
      blocked(px + sx, pz + sz) ||
      blocked(px - sx, pz - sz)
    )
      return false;
  }
  return true;
}

const edgeClearance = new WeakMap();

function buildRouteFinder(graph, end, blocked) {
  const nodes = graph.nodes,
    cost = new Float64Array(nodes.length).fill(Infinity),
    next = new Int32Array(nodes.length).fill(-1),
    pending = new Uint8Array(nodes.length),
    queue = [];
  if (edgeClearance.get(graph)?.blocked !== blocked)
    edgeClearance.set(graph, { blocked, checked: new Map() });
  const { checked } = edgeClearance.get(graph);
  function connectors(x, z, radius) {
    const candidates = new Set();
    for (const { e } of graph.nearby(x, z, radius)) {
      candidates.add(e.a);
      candidates.add(e.b);
    }
    return [...candidates]
      .map((id) => ({ id, d: Math.hypot(nodes[id][0] - x, nodes[id][1] - z) }))
      .filter((p) => p.d <= radius)
      .sort((a, b) => a.d - b.d);
  }
  for (const { id, d } of connectors(...end, 65)) {
    if (!clearSegment(...end, ...nodes[id].slice(0, 2), blocked)) continue;
    cost[id] = d;
    queue.push(id);
    pending[id] = 1;
  }
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    pending[id] = 0;
    for (const edge of graph.out[id]) {
      if (!(edge.reverse.flags & 7)) continue;
      const candidate = cost[id] + edge.len;
      if (candidate >= cost[edge.b]) continue;
      const key = Math.min(edge.id, edge.reverse.id);
      if (!checked.has(key))
        checked.set(
          key,
          !blocked(edge.x, edge.z) &&
            clearSegment(
              edge.x,
              edge.z,
              nodes[edge.b][0],
              nodes[edge.b][1],
              blocked,
            ),
        );
      if (!checked.get(key)) continue;
      cost[edge.b] = candidate;
      next[edge.b] = id;
      if (!pending[edge.b]) {
        pending[edge.b] = 1;
        queue.push(edge.b);
      }
    }
  }
  function routeFrom(x, z) {
    const direct = Math.hypot(end[0] - x, end[1] - z);
    if (direct < 65 && clearSegment(x, z, ...end, blocked))
      return { points: [end], distance: direct };
    let best = Infinity,
      join = -1;
    for (const radius of [45, 140, 400]) {
      for (const { id, d } of connectors(x, z, radius)) {
        const total = d + cost[id];
        if (
          total >= best ||
          !clearSegment(x, z, ...nodes[id].slice(0, 2), blocked)
        )
          continue;
        best = total;
        join = id;
      }
      if (join >= 0) break;
    }
    const points = [];
    for (let id = join; id >= 0; id = next[id]) points.push(nodes[id]);
    points.push(end);
    return {
      points,
      distance: join < 0 ? direct : best,
      bearingOnly: join < 0,
    };
  }

  return routeFrom;
}

// Share distance trees between candidate evaluation and later runs. Guidance
// progress belongs to a single run, even when two rooms share an entrance.
const routeFinders = new WeakMap();
export function directions(graph, end, blocked) {
  if (routeFinders.get(graph)?.blocked !== blocked)
    routeFinders.set(graph, { blocked, byEntrance: new Map() });
  const { byEntrance } = routeFinders.get(graph),
    key = end.join(",");
  if (!byEntrance.has(key))
    byEntrance.set(key, buildRouteFinder(graph, end, blocked));
  const routeFrom = byEntrance.get(key);
  let route,
    target = 0,
    previous,
    bestRemaining;
  return (x, z) => {
    if (route && !route.bearingOnly) {
      const [u, v] = route.points[target],
        [ax, az] = previous;
      const dx = u - ax,
        dz = v - az;
      const t = Math.max(
        0,
        Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
      );
      const d = Math.hypot(x - u, z - v);
      if (
        Math.hypot(ax + t * dx - x, az + t * dz - z) > 4 ||
        d > bestRemaining + 5
      )
        route = null;
      else bestRemaining = Math.min(bestRemaining, d);
    }
    if (!route || route.bearingOnly) {
      route = routeFrom(x, z);
      target = 0;
      previous = [x, z];
      bestRemaining = Infinity;
    }
    while (target + 1 < route.points.length) {
      const [u, v] = route.points[target];
      if (Math.hypot(x - u, z - v) > 3) break;
      const [nextX, nextZ] = route.points[target + 1];
      if (!clearSegment(x, z, nextX, nextZ, blocked)) break;
      previous = route.points[target++];
      bestRemaining = Infinity;
    }
    const points = route.points.slice(target);
    let distance = Math.hypot(points[0][0] - x, points[0][1] - z);
    for (let i = 1; i < points.length; i++)
      distance += Math.hypot(
        points[i][0] - points[i - 1][0],
        points[i][1] - points[i - 1][1],
      );
    return { points, distance, bearingOnly: route.bearingOnly };
  };
}
