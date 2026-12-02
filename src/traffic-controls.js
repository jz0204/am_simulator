// Ground-plane coordinates in metres. Oncoming drivers see a sign's front;
// the travel lane and its shoulder are on the right (-dz, dx).
const road = (e) => e.kind > 0 && Boolean((e.flags | e.reverse.flags) & 1);
const key = (x, z) => Math.floor(x / 32) + "," + Math.floor(z / 32);

export function signalAspect(control, clock) {
  const phase = (clock + control.offset + control.axis * 16) % 32;
  return phase < 11.8 ? "green" : phase < 14.3 ? "amber" : "red";
}

function segmentDistance(x, z, e) {
  const along = Math.max(
    0,
    Math.min(e.len, (x - e.x) * e.dx + (z - e.z) * e.dz),
  );
  return Math.hypot(x - e.x - along * e.dx, z - e.z - along * e.dz);
}

export function roadsidePost(graph, x, z, dx, dz, width, blocked, prefer) {
  const roads = graph
    .nearby(x, z, width + 52)
    .map(({ e }) => e)
    .filter((e) => e.kind > 0);
  const clear = (px, pz) =>
    !blocked?.(px, pz) &&
    roads.every((e) => segmentDistance(px, pz, e) > e.halfWidth + 0.45);
  if (prefer && clear(...prefer)) return prefer;
  for (const back of [0, 2, 4, 7, 10, 15, 20, 26, -4, -9, -15]) {
    for (const extra of [1, 2.2, 3.8, 5.8, 8, 11, 15, 20, 25]) {
      const px = x - dx * back - dz * (width + extra);
      const pz = z - dz * back + dx * (width + extra);
      if (clear(px, pz)) return [px, pz];
    }
  }
  return null;
}

// A stop node just before a junction generally controls traffic approaching
// that junction. Use explicit mapped directions first, then road topology.
function nextJunction(graph, arm) {
  let distance = 0,
    edge = arm;
  for (let i = 0; i < 10 && distance <= 36; i++) {
    distance += edge.len;
    const others = graph.out[edge.b].filter(
      (e) => road(e) && e !== edge.reverse,
    );
    if (others.length >= 2) return distance;
    if (!others.length) break;
    edge = others[0];
  }
  return Infinity;
}

export class TrafficControls {
  constructor(graph, rules = {}) {
    this.items = [];
    this.cells = new Map();
    const signals = [],
      pedestrianNodes = [];
    graph.nodes.forEach(([x, z, type], node) => {
      if (!type) return;
      const rule = rules[node] || {};
      const arms = graph.out[node].filter(road);
      let incoming = arms.map((e) => e.reverse).filter((e) => e.flags & 1);
      if (rule.from) incoming = incoming.filter((e) => rule.from.includes(e.a));
      else if (
        type === 1 &&
        arms.length === 2 &&
        incoming.length === 2 &&
        rule.stop !== "all"
      ) {
        const [a, b] = arms.map((e) => nextJunction(graph, e));
        if (Math.min(a, b) <= 36 && Math.abs(a - b) > 4)
          incoming = [arms[a < b ? 1 : 0].reverse];
      } else if (rule.stop === "minor" && arms.length > 2) {
        const ranked = arms.map((e) => e.kind * 20 + e.halfWidth);
        const major = Math.max(...ranked);
        if (Math.min(...ranked) < major - 1)
          incoming = incoming.filter(
            (e) => e.kind * 20 + e.halfWidth < major - 1,
          );
      }
      const items = [];
      for (const e of incoming) {
        const crossing = arms.filter(
          (a) => Math.abs(a.dx * e.dz - a.dz * e.dx) > 0.4,
        );
        const inset = Math.min(
          e.len * 0.78,
          Math.max(1, ...crossing.map((a) => a.halfWidth + 1.5)),
        );
        const item = {
          id: e.a + "/" + node,
          node,
          type: type === 2 ? "signal" : rule.yield ? "yield" : "stop",
          x: x - inset * e.dx,
          z: z - inset * e.dz,
          dx: e.dx,
          dz: e.dz,
          width: e.halfWidth,
          oneWay: !(e.reverse.flags & 1),
          inset,
        };
        e.control = item;
        item.edge = e;
        items.push(item);
        this.items.push(item);
      }
      if (type === 2) {
        pedestrianNodes.push(node);
        if (items.length) signals.push({ x, z, node, items });
      }
    });
    // Divided roads have multiple graph nodes in a single signalized junction.
    // Set one primary axis and one phase offset for the entire crossing.
    const unassigned = new Set(signals);
    for (const start of signals) {
      if (!unassigned.delete(start)) continue;
      const group = [start];
      for (const member of group) {
        for (const other of unassigned)
          if (Math.hypot(member.x - other.x, member.z - other.z) <= 34) {
            group.push(other);
            unassigned.delete(other);
          }
      }
      const items = group.flatMap((member) => member.items);
      const nodes = new Set(group.map((s) => s.node));
      for (const item of items) {
        // Internal links across a median already lie inside this junction.
        let e = item.edge,
          distance = 0;
        while (distance + e.len <= 40) {
          distance += e.len;
          if (nodes.has(e.a)) {
            delete item.edge.control;
            break;
          }
          const previous = graph.out[e.a].filter((a) => road(a) && a !== e);
          if (previous.length !== 1) break;
          e = previous[0].reverse;
        }
      }
      const main = items.reduce((a, b) => (a.width >= b.width ? a : b));
      for (const item of items) {
        item.axis =
          Math.abs(item.dx * main.dx + item.dz * main.dz) > 0.77 ? 0 : 1;
        item.offset = start.node % 29;
      }
    }
    // Some crossings are mapped as a separate pedestrian node beside the
    // motor junction. Parallel walkers get the green portion of its cycle.
    for (const node of pedestrianNodes) {
      const [x, z] = graph.nodes[node];
      let nearest,
        distance = 36;
      for (const junction of signals) {
        const d = Math.hypot(x - junction.x, z - junction.z);
        if (d < distance) {
          nearest = junction;
          distance = d;
        }
      }
      if (!nearest) continue;
      const ref = nearest.items[0];
      for (const outgoing of graph.out[node]) {
        const e = outgoing.reverse;
        if (!(e.flags & 2)) continue;
        const parallel = Math.abs(e.dx * ref.dx + e.dz * ref.dz) > 0.77;
        e.walkSignal = {
          axis: parallel ? ref.axis : 1 - ref.axis,
          offset: ref.offset,
          inset: Math.min(e.len * 0.6, nearest.node === node ? ref.inset : 1),
        };
      }
    }
    this.items = this.items.filter((c) => c.edge.control === c);
    for (const c of this.items) {
      const cell = key(c.x, c.z);
      if (!this.cells.has(cell)) this.cells.set(cell, []);
      this.cells.get(cell).push(c);
    }
  }
  near(x, z, radius) {
    const found = [];
    for (
      let i = Math.floor((x - radius) / 32);
      i <= Math.floor((x + radius) / 32);
      i++
    )
      for (
        let j = Math.floor((z - radius) / 32);
        j <= Math.floor((z + radius) / 32);
        j++
      )
        for (const c of this.cells.get(i + "," + j) || [])
          if (Math.abs(c.x - x) <= radius && Math.abs(c.z - z) <= radius)
            found.push(c);
    return found;
  }
}

export function approachPosition(control, x, z) {
  const u = x - control.x,
    v = z - control.z;
  return {
    ahead: -u * control.dx - v * control.dz,
    right: v * control.dx - u * control.dz,
  };
}

// Match the bus's swept lane to directed stop bars once when its route loads.
export function busControlLines(route, controls) {
  const lane = route.busLane,
    count = lane.length / 4,
    lines = [];
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count,
      x = lane[i * 4],
      z = lane[i * 4 + 1];
    for (const c of controls.near(x, z, 15)) {
      if (
        c.type === "yield" ||
        lane[i * 4 + 2] * c.dx + lane[i * 4 + 3] * c.dz < 0.7
      )
        continue;
      const a = approachPosition(c, x, z),
        b = approachPosition(c, lane[next * 4], lane[next * 4 + 1]);
      if (
        a.right < (c.oneWay ? -c.width : -0.6) ||
        a.right > c.width + 0.6 ||
        a.ahead < 0 ||
        b.ahead >= 0
      )
        continue;
      const at =
        (route.length +
          ((i + a.ahead / (a.ahead - b.ahead)) * route.length) / count -
          5.9) %
        route.length;
      lines.push({ at, control: c });
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}

export function busControlDelay(bus, clock, elapsed, proposed) {
  const lines = bus.route.controlLines;
  if (!lines?.length || !elapsed) return 0;
  const length = bus.route.length;
  // Find the next front-bumper crossing on this lap.
  let lo = 0,
    hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].at < bus.distance - 0.035) lo = mid + 1;
    else hi = mid;
  }
  const line = lines[lo % lines.length];
  const ahead = line.at - bus.distance + (lo === lines.length ? length : 0);
  const movement = (proposed.distance - bus.distance + length) % length;
  if (ahead > 25 || line !== bus.nextControl) {
    bus.nextControl = line;
    bus.controlWait = 0;
    bus.controlCleared = false;
  }
  bus.waitingAtLight = false;
  if (ahead > 25 || !movement || movement > 25 || bus.controlCleared) return 0;
  const c = line.control;
  const phase = c.type === "signal" ? signalAspect(c, clock) : "stop";
  const v = Math.hypot(bus.vx || 0, bus.vz || 0);
  if (
    phase === "green" ||
    (phase === "amber" && ahead < (v * v) / 6) ||
    (phase === "stop" && bus.controlWait >= 1.35)
  ) {
    if (
      ahead <
      Math.max(0.4, movement + 0.04, phase === "amber" ? (v * v) / 6 : 0)
    )
      bus.controlCleared = true;
    return 0;
  }
  if (ahead < 0.2 && v < 0.6) bus.controlWait += elapsed;
  bus.waitingAtLight = ahead < 1.5;
  const allowed = Math.min(
    Math.max(0, ahead),
    elapsed * Math.sqrt(4 * Math.max(0, ahead)),
  );
  return elapsed * Math.max(0, 1 - allowed / movement);
}
