import { gaitPerMetre } from "./gait.js";
import { TrafficControls, signalAspect } from "./traffic-controls.js";
import { busPose } from "./bus-path.js";
import { findShoulder, isBlocked } from "./bus-shoulder.js";
import { findDetour, followDetour } from "./crowd-detour.js";
import { resolveImpact, stepFall } from "./impact.js";
import { trafficSettings } from "./traffic-levels.js";
export { Transit } from "./transit.js";
import { CollisionGrid, touchesBuilding, overlap } from "./collisions.js";
const CELL = 180;
export const CAR = 1,
  FOOT = 2,
  SCOOTER = 4;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

function trafficLane(edge, mode) {
  if (mode === CAR) return edge.kind >= 3 ? 2 : edge.kind === 1 ? 0.85 : 1.45;
  return mode === SCOOTER && edge.kind > 0 ? 2.15 : 0.23;
}
function riderWeave(a, madness) {
  return a.mode === SCOOTER && a.reckless && madness
    ? Math.sin(a.gait * 0.075 + a.id) *
        (1.12 + 0.3 * Math.sin(a.id + a.gait * 0.022))
    : 0;
}

function overlapsBusApproach(bus, pose, mode, samples) {
  if (!bus.preview) return false;
  for (let i = 0; i < samples; i++) {
    if (overlap(pose.x, pose.z, pose.yaw, mode, bus.preview[i]) > 0.002)
      return true;
  }
  return false;
}

export class StreetNetwork {
  constructor({ nodes, ways, lanes = {}, trafficRules = {} }) {
    this.nodes = nodes;
    this.out = nodes.map(() => []);
    this.cells = new Map();
    this.randomState = 1270624;
    let id = 0;
    for (const [way, [kind, flags, limit, ...ids]] of ways.entries()) {
      const halfWidth = Math.max([0, 2.4, 3.4, 4.8, 6.2][kind], (lanes[way] || 0) * 1.68);
      for (let i = 1; i < ids.length; i++) {
        const a = ids[i - 1],
          b = ids[i],
          [x, z] = nodes[a],
          [xx, zz] = nodes[b],
          len = Math.hypot(xx - x, zz - z);
        if (len < 0.15) continue;
        const dx = (xx - x) / len,
          dz = (zz - z) / len,
          legal = flags & 7;
        const forward = {
          id: id++,
          a,
          b,
          x,
          z,
          len,
          dx,
          dz,
          kind,
          limit,
          flags: legal,
        };
        const reverse = {
          id: id++,
          a: b,
          b: a,
          x: xx,
          z: zz,
          len,
          dx: -dx,
          dz: -dz,
          kind,
          limit,
          flags: flags & 8 ? legal & FOOT : legal,
        };
        forward.halfWidth = reverse.halfWidth = halfWidth;
        forward.reverse = reverse;
        reverse.reverse = forward;
        this.out[a].push(forward);
        this.out[b].push(reverse);
        for (
          let c = Math.floor(Math.min(x, xx) / CELL);
          c <= Math.floor(Math.max(x, xx) / CELL);
          c++
        )
          for (
            let r = Math.floor(Math.min(z, zz) / CELL);
            r <= Math.floor(Math.max(z, zz) / CELL);
            r++
          ) {
            const k = c + "," + r;
            if (!this.cells.has(k)) this.cells.set(k, []);
            this.cells.get(k).push(forward);
          }
      }
    }
    this.controls = new TrafficControls(this, trafficRules);
    // Route ambient motor traffic around the MSC bus turnaround. Its
    // one-way circle is only 28 metres across, and the scheduled routes
    // already fill the circulating lane when they turn. Footpaths, the
    // player's map and the surveyed transit lines keep their original access.
    const feeders = [];
    for (const { e } of this.nearby(-244, 68, 25)) {
      if (!e.kind || !(e.flags & CAR)) continue;
      e.busTurnaround = e.reverse.busTurnaround = true;
      feeders.push(e, e.reverse);
    }
    for (let i = 0; i < feeders.length; i++) {
      const outgoing = feeders[i];
      for (const arm of this.out[outgoing.a]) {
        const approach = arm.reverse;
        if (approach.busTurnaround || !(approach.flags & CAR)) continue;
        // A one-way feeder without another onward turn should not admit
        // traffic which would have to disappear at the roundabout entrance.
        if (this.out[approach.b].some((n) => !n.busTurnaround && n.flags & CAR))
          continue;
        approach.busTurnaround = true;
        feeders.push(approach);
      }
    }
    // Keep the surrounding terminal bays free for buses. Only the inner
    // circle needs upstream one-way feeders redirected at the previous turn.
    for (const { e } of this.nearby(-244, 65, 62)) {
      if (e.kind && e.flags & CAR)
        e.busTurnaround = e.reverse.busTurnaround = true;
    }
  }
  markEntrances(doors, buildingAt, blocked = buildingAt) {
    this.blocked = blocked;
    this.access = new Map();
    // Only an approach into a doorway should absorb traffic. People travelling
    // along the front of the building keep moving past the entrance.
    for (const [x, z] of doors) {
      for (const { e } of this.nearby(x, z, 6)) {
        if (e.kind !== 0) continue;
        for (const edge of [e, e.reverse]) {
          const dx = x - edge.x,
            dz = z - edge.z;
          const along = dx * edge.dx + dz * edge.dz;
          const side = Math.abs(dx * edge.dz - dz * edge.dx);
          if (side < 3 && along >= 0 && Math.abs(edge.len - along) <= 4)
            edge.entranceAt = Math.max(0, Math.min(along, edge.len) - 1);
        }
      }
    }
    // Some surveyed paths terminate at unlabelled entrances.
    for (let id = 0; id < this.nodes.length; id++) {
      const exits = this.out[id];
      if (exits.length !== 1 || exits[0].kind !== 0) continue;
      const e = exits[0].reverse,
        [x, z] = this.nodes[id];
      if (buildingAt(x, z) || buildingAt(x + e.dx * 2, z + e.dz * 2))
        e.entranceAt = Math.max(0, e.len - 1);
    }
    // Recessed doors may sit several metres behind the collision outline.
    // Complete the approach at the first wall the arriving body would meet.
    for (const exits of this.out)
      for (const e of exits) {
        if (e.entranceAt === undefined) continue;
        for (let s = 0; s <= e.entranceAt; s += 0.5) {
          if (blocked(e.x + s * e.dx, e.z + s * e.dz)) {
            e.entranceAt = Math.max(0, s - 0.6);
            break;
          }
        }
      }
  }
  random() {
    this.randomState =
      (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }
  nearby(x, z, radius) {
    const seen = new Set(),
      found = [];
    for (
      let c = Math.floor((x - radius) / CELL);
      c <= Math.floor((x + radius) / CELL);
      c++
    )
      for (
        let r = Math.floor((z - radius) / CELL);
        r <= Math.floor((z + radius) / CELL);
        r++
      )
        for (const e of this.cells.get(c + "," + r) || []) {
          if (seen.has(e.id)) continue;
          seen.add(e.id);
          const along = clamp((x - e.x) * e.dx + (z - e.z) * e.dz, 0, e.len);
          const d = Math.hypot(e.x + along * e.dx - x, e.z + along * e.dz - z);
          if (d <= radius) found.push({ e, d });
        }
    return found;
  }
  paved(x, z) {
    return this.nearby(x, z, 10).some(
      ({ e, d }) => d < [1.9, 3.2, 4.2, 5.5, 7.5][e.kind],
    );
  }
  // The survey includes indoor connectors and paths whose drawn line clips a
  // wall. Validate each travel direction at its actual lane width when used.
  // Classroom navigation has its own graph and can still route to these nodes.
  canUse(edge, mode) {
    if (edge.busTurnaround && mode !== FOOT) return false;
    if (!this.blocked) return true;
    const key = edge.id * 8 + mode;
    if (this.access.has(key)) return this.access.get(key);
    const yaw = Math.atan2(edge.dx, edge.dz),
      lane = trafficLane(edge, mode);
    const end =
      mode !== CAR && edge.entranceAt !== undefined
        ? Math.max(0, edge.entranceAt - 1)
        : edge.len;
    const steps = Math.max(1, Math.ceil(end / 1.35));
    let open = true;
    for (let i = 0; i <= steps && open; i++) {
      const along = (end * i) / steps;
      open = !touchesBuilding(
        this.blocked,
        edge.x + along * edge.dx - edge.dz * lane,
        edge.z + along * edge.dz + edge.dx * lane,
        yaw,
        mode,
      );
    }
    this.access.set(key, open);
    return open;
  }
  next(e, mode, reckless = false, crowd) {
    const allowed = reckless ? mode | CAR : mode;
    const options = this.out[e.b].filter(
      (n) => n.flags & allowed && n.b !== e.a && this.canUse(n, mode),
    );
    if (!options.length)
      return e.reverse.flags & allowed && this.canUse(e.reverse, mode)
        ? e.reverse
        : null;
    if (options.length === 1) return options[0];
    let total = 0;
    const weights = options.map((n) => {
      const align = clamp(e.dx * n.dx + e.dz * n.dz, -1, 1);
      // Walkers and riders can take a different branch before joining a queue.
      const neighbours =
        (crowd?.get(n.id) || 0) + (crowd?.get(n.reverse.id) || 0);
      const crowding = 1 + (neighbours * 8) / Math.max(3, n.len);
      const w =
        ((reckless
          ? 0.4 + 2 * (1 - Math.abs(align))
          : 0.32 + (1 + align) * 0.63) *
          (mode === CAR && n.kind === 1 && e.kind > 1 ? 0.35 : 1)) /
        crowding;
      total += w;
      return w;
    });
    let pick = this.random() * total;
    return (
      options.find((n, i) => (pick -= weights[i]) <= 0) ||
      options[options.length - 1]
    );
  }
}
export class CampusActivity {
  constructor(graph, transit, ground, blocked, models) {
    this.graph = graph;
    this.transit = transit;
    this.ground = ground;
    this.blocked = blocked;
    this.models = models;
    this.actors = [];
    this.grid = new CollisionGrid();
    this.nextId = 1;
    this.contacts = 0;
    this.settings = trafficSettings("quiet");
    this.centers = [];
    this.parked = new CollisionGrid();
    this.localBody = { playerControlled: true, x: 0, z: 0, yaw: 0, mode: FOOT };
    this.clock = 0;
    this.lastStock = -Infinity;
    this.lastX = Infinity;
    this.lastZ = Infinity;
  }
  position(a) {
    const { edge: e, s } = a;
    const lane =
      trafficLane(e, a.mode) +
      (a.offset || 0) +
      riderWeave(a, this.settings.madness);
    a.x = e.x + e.dx * s - Math.cos(a.yaw) * lane;
    a.z = e.z + e.dz * s + Math.sin(a.yaw) * lane;
  }
  inBusApproach(actor, buses, previous) {
    for (const b of buses) {
      if (
        Math.abs(b.x - actor.x) > 32 ||
        Math.abs(b.z - actor.z) > 32 ||
        !b.preview
      )
        continue;
      if (
        overlapsBusApproach(b, actor, actor.mode, 6) &&
        !(previous && overlapsBusApproach(b, previous, actor.mode, 6))
      )
        return b;
    }
  }
  stock(x, z, radius, mobile, zone) {
    const graph = this.graph,
      candidates = graph.nearby(x, z, radius).sort((a, b) => a.d - b.d);
    const { density, scooters, madness } = this.settings;
    const local = this.actors.filter((a) => a.zone === zone);
    // New arrivals should never materialize inside the front or tail sweep
    // of an approaching bus. Existing road users still cross and can collide.
    const departures = new CollisionGrid();
    for (const bus of this.transit.buses) {
      if (!bus.route?.busLane || Math.hypot(x - bus.x, z - bus.z) > radius + 30)
        continue;
      for (let i = 0; i <= 5; i++)
        departures.add(
          bus.preview?.[i] ??
            busPose(bus.route, bus.distance + i * 3, bus.pullout),
        );
    }
    const cars = mobile ? 28 : 54, walkers = mobile ? 43 : 76;
    for (const [mode, cap, spacing] of [
      [CAR, madness ? Math.round(cars * .78) : cars, madness ? 70 : 55],
      [FOOT, madness ? Math.round(walkers * .79) : walkers, madness ? 35 : 28],
      [SCOOTER, !(scooters || madness) ? 0 : madness ? (mobile ? 65 : 108) : mobile ? 21 : 36, madness ? 8 : 80],
    ]) {
      const edges = candidates.filter(({ e }) => Boolean(e.flags & mode));
      const target = Math.min(
        Math.round(cap * density),
        Math.ceil(
          (edges.reduce((s, { e }) => s + e.len, 0) /
            spacing) *
            density,
        ),
      );
      const cohort = local.filter((a) => a.mode === mode);
      for (const a of cohort.slice(target)) a.gone = true;
      let need = target - cohort.length;
      for (
        let attempts = 0;
        need > 0 && edges.length && attempts < cap * 6;
        attempts++
      ) {
        const selected =
          edges[
            Math.floor(
              graph.random() ** (madness && mode === SCOOTER ? 3.5 : 1.8) *
                edges.length,
            )
          ].e;
        const edge =
          selected.reverse.flags & mode && graph.random() < 0.5
            ? selected.reverse
            : selected;
        if (!graph.canUse(edge, mode)) continue;
        const cruise =
          mode === CAR
            ? 0.78 + graph.random() * 0.3
            : mode === FOOT
              ? 1.05 + graph.random() * 0.58
              : 3.6 + graph.random() * 2.0;
        const a = {
          mode,
          reckless: mode === SCOOTER && graph.random() < 0.77,
          zone,
          id: this.nextId++,
          offset: mode === CAR ? 0 : (graph.random() - 0.5) * 0.68,
          bump: 0,
          cooldown: 0,
          edge,
          s:
            graph.random() *
            (mode !== CAR ? (edge.entranceAt ?? edge.len) : edge.len),
          yaw: Math.atan2(edge.dx, edge.dz),
          cruise,
          speed: mode === CAR ? edge.limit * cruise : cruise,
          gait: graph.random() * 6,
          shade: Math.floor(graph.random() * 88),
          wait: 0,
          cleared: false,
        };
        this.position(a);
        if (
          Math.hypot(a.x - x, a.z - z) < (mode === FOOT ? 4 : 14) ||
          touchesBuilding(this.blocked, a.x, a.z, a.yaw, mode) ||
          this.grid.hit(a.x, a.z, a.yaw, mode) ||
          departures.hit(a.x, a.z, a.yaw, mode) ||
          this.parked.hit(a.x, a.z, a.yaw, mode) ||
          local.some(
            (b) =>
              b.mode === mode &&
              (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <
                (mode === CAR ? 50 : mode === SCOOTER ? 12 : 2.5),
          )
        )
          continue;
        this.actors.push(a);
        local.push(a);
        this.grid.add(a);
        need--;
      }
    }
  }
  move(dt, eye, walking) {
    const lanes = new Map(),
      crowd = new Map();
    for (const a of this.actors) {
      if (a.gone) continue;
      if (a.mode === CAR) {
        if (!lanes.has(a.edge.id)) lanes.set(a.edge.id, []);
        lanes.get(a.edge.id).push(a);
      } else crowd.set(a.edge.id, (crowd.get(a.edge.id) || 0) + 1);
    }
    // Reserve the last few metres of a junction. A car on the crossing keeps
    // its turn until its tail clears, so perpendicular queues can take turns.
    this.crossings ??= new Map();
    for (const [node, reservation] of this.crossings) {
      const car = reservation.car;
      if (car.edge.b === node && Math.abs(car.s - reservation.position) > 0.4) {
        reservation.position = car.s;
        reservation.moved = this.clock;
      }
      const stalled =
        car.edge.b === node && this.clock - reservation.moved > 3.8;
      if (stalled) car.yieldUntil = this.clock + 2.2;
      if (
        stalled ||
        car.gone ||
        !lanes.get(car.edge.id)?.includes(car) ||
        (car.edge.b !== node && (car.edge.a !== node || car.s > 6)) ||
        car.retries >= 3
      )
        this.crossings.delete(node);
    }
    const approaching = new Map();
    for (const lane of lanes.values())
      for (const car of lane) {
        const e = car.edge,
          distance = e.len - car.s;
        if (
          this.graph.nodes[e.b][2] === 2 ||
          distance > 14 ||
          car.yieldUntil > this.clock ||
          car.gone ||
          car.retries >= 3 ||
          this.crossings.has(e.b) ||
          this.graph.out[e.b].filter((next) => next.flags & CAR).length < 3
        )
          continue;
        const other = approaching.get(e.b);
        if (!other || distance < other.edge.len - other.s)
          approaching.set(e.b, car);
      }
    for (const [node, car] of approaching)
      this.crossings.set(node, { car, position: car.s, moved: this.clock });
    const localBuses = this.transit.buses.filter((b) =>
      this.centers.some((p) => Math.hypot(b.x - p.x, b.z - p.z) < 820),
    );
    for (const a of this.actors) {
      if (a.gone) continue;
      a.grace = Math.max(0, (a.grace || 0) - dt);
      a.recovery = Math.max(0, (a.recovery || 0) - dt);
      if (a.flight) {
        a.busManeuver = null;
        a.bypass = null;
        stepFall(
          a,
          dt,
          (x, z) =>
            touchesBuilding(this.blocked, x, z, a.yaw, a.mode) ||
            this.grid.hit(x, z, a.yaw, a.mode, a, a) ||
            this.parked.hit(x, z, a.yaw, a.mode, null, a),
        );
        if (!a.flight) {
          const e = a.edge;
          a.s = clamp((a.x - e.x) * e.dx + (a.z - e.z) * e.dz, 0, e.len);
          const base =
            trafficLane(e, a.mode) + riderWeave(a, this.settings.madness);
          a.offset = (a.z - e.z) * e.dx - (a.x - e.x) * e.dz - base;
          a.speed = 0;
          a.cooldown = a.recovery = 0.95;
        }
        this.grid.add(a);
        continue;
      }
      if (!a.busManeuver && !a.bypass && !a.recovery && a.speed < 1) {
        const bus = this.inBusApproach(a, localBuses);
        if (bus && !bus.dwell && !bus.waitingAtLight) this.yieldToBus(bus, a);
      }
      if (a.busManeuver) {
        this.moveAside(a, dt);
        continue;
      }
      a.bump = Math.max(0, a.bump - dt * 1.9);
      a.cooldown = Math.max(0, a.cooldown - dt);
      if (a.cooldown > 0) {
        a.vx = a.vz = 0;
        continue;
      }
      if (a.bypass) {
        const moved = followDetour(this, a, dt);
        if (!moved && this.clock >= (a.tryDetourAt ?? 0)) {
          const allowed =
            a.mode | (a.reckless && this.settings.madness ? CAR : 0);
          a.bypass = findDetour(this, a, allowed, trafficLane) || a.bypass;
          a.tryDetourAt = this.clock + 1.5;
        }
        if (!a.bypass) {
          a.offset = -riderWeave(a, this.settings.madness);
          a.stallSince = undefined;
        }
        this.grid.add(a);
        continue;
      }
      const e = a.edge,
        remaining = e.len - a.s;
      let speed =
        a.mode === CAR
          ? e.limit * a.cruise
          : a.cruise * (a.mode === SCOOTER && this.settings.madness ? 2.45 : 1);
      let clearDistance = Infinity;
      if (a.mode === CAR) {
        let gap = Infinity;
        for (const b of lanes.get(e.id) || [])
          if (b !== a && b.s > a.s) gap = Math.min(gap, b.s - a.s - 5.2);
        for (const b of localBuses) {
          const x = b.x - a.x,
            z = b.z - a.z,
            forward = x * e.dx + z * e.dz;
          if (
            forward > 0 &&
            forward < 45 &&
            Math.abs(x * e.dz - z * e.dx) < 2.5 &&
            e.dx * Math.sin(b.yaw) + e.dz * Math.cos(b.yaw) > 0.45
          )
            gap = Math.min(gap, forward - 9);
          // Leave the crossing open for an approaching bus. Cars already in
          // the box may clear it before the bus arrives.
          const bx = Math.sin(b.yaw),
            bz = Math.cos(b.yaw);
          const cross = e.dx * bz - e.dz * bx;
          if (Math.abs(cross) > 0.48 && !b.dwell && !b.waitingAtLight && !b.yielding) {
            const toCrossing = (x * bz - z * bx) / cross;
            const busToCrossing = (x * e.dz - z * e.dx) / cross;
            if (
              toCrossing >= 5 &&
              toCrossing < Math.min(32, remaining + 4) &&
              busToCrossing > -7 &&
              busToCrossing < 19
            ) {
              gap = Math.min(gap, toCrossing - 5);
            }
          }
        }
        if (walking) {
          const x = eye.x - a.x,
            z = eye.z - a.z,
            forward = x * e.dx + z * e.dz;
          if (forward > 0 && Math.abs(x * e.dz - z * e.dx) < 1.6)
            gap = Math.min(gap, forward - 3.1);
        }
        const crossing = this.crossings.get(e.b)?.car;
        if (crossing && crossing !== a && remaining > 3.5)
          gap = Math.min(gap, remaining - 3.5);
        speed = Math.min(speed, Math.max(0, gap * 0.75));
        clearDistance = Math.max(0, gap);
      }
      if (a.mode === FOOT && e.walkSignal && !a.cleared) {
        const gap = remaining - e.walkSignal.inset - 0.3;
        if (gap < -0.15 || (gap < .3 && signalAspect(e.walkSignal,this.clock) === "green")) {
          a.cleared = true;
        } else if (signalAspect(e.walkSignal,this.clock) !== "green") {
          speed = Math.min(speed, Math.sqrt(4 * Math.max(0,gap)));
          clearDistance = Math.min(clearDistance, Math.max(0,gap));
        }
      }
      const control = e.control;
      if (control && a.mode !== FOOT && !a.cleared) {
        const nose = a.mode === CAR ? 2.12 : 0.57;
        const gap = remaining - control.inset - nose;
        const aspect = control.type === "signal" && signalAspect(control, this.clock);
        const braking = a.speed * a.speed / 8;
        const yielding = control.type === "yield" && gap < 15 && gap > -0.4 &&
          this.actors.some(other => {
            if (other === a || other.gone || other.mode !== CAR || other.speed < 0.5) return false;
            const ox = control.x - other.x, oz = control.z - other.z;
            const along = ox * other.edge.dx + oz * other.edge.dz;
            return Math.abs(other.edge.dx * e.dz - other.edge.dz * e.dx) > 0.45 &&
              along > -4 && along < 3 + other.speed * 2 &&
              Math.abs(ox * other.edge.dz - oz * other.edge.dx) < control.inset + 7;
          });
        const mustHold = yielding || aspect === "red" ||
          (aspect === "amber" && gap > braking) ||
          (control.type === "stop" && a.wait < 1.35);
        if (gap < -0.4 || (!mustHold && gap <= Math.max(0.2, aspect === "amber" ? braking : 0))) {
          a.cleared = true;
        } else if (mustHold) {
          const approach = Math.max(0, gap);
          speed = Math.min(speed, Math.sqrt(6 * approach));
          clearDistance = Math.min(clearDistance, approach);
          if (approach < 0.3 && a.speed < 0.5) a.wait += dt;
        }
      }
      a.speed += clamp(
        speed - a.speed,
        -5 * dt,
        (a.mode === SCOOTER && this.settings.madness ? 6 : 2.1) * dt,
      );
      let distance = Math.min(clearDistance, Math.max(0, a.speed * dt));
      if (distance === clearDistance) a.speed = 0;
      if (!distance) {
        a.vx = a.vz = 0;
        continue;
      }
      const oldX = a.x,
        oldZ = a.z,
        oldYaw = a.yaw,
        oldGait = a.gait,
        oldOffset = a.offset || 0,
        oldS = a.s;
      // A recovery can leave a rider several metres outside the lane. Ease back
      // as they travel so they do not carry that offset into the next building.
      if (a.mode !== CAR && Math.abs(oldOffset) > 0.34)
        a.offset -=
          Math.sign(oldOffset) *
          Math.min(Math.abs(oldOffset) - 0.34, distance * 0.32);
      a.gait += distance * gaitPerMetre;
      for (let hops = 0; hops < 12 && distance > 0; hops++) {
        const room = a.edge.len - a.s;
        if (
          a.mode !== CAR &&
          a.edge.entranceAt !== undefined &&
          a.s + distance >= a.edge.entranceAt
        ) {
          a.gone = true;
          break;
        }
        if (distance < room) {
          a.s += distance;
          break;
        }
        const next =
          a.detour?.a === a.edge.b
            ? a.detour
            : this.graph.next(
                a.edge,
                a.mode,
                a.reckless && this.settings.madness,
                a.mode === CAR ? undefined : crowd,
              );
        a.detour = null;
        if (!next) {
          a.gone = true;
          break;
        }
        distance -= room;
        if (a.mode !== CAR)
          a.offset =
            (a.offset || 0) +
            trafficLane(a.edge, a.mode) -
            trafficLane(next, a.mode);
        a.edge = next;
        a.s = 0;
        a.wait = 0;
        a.cleared = false;
      }
      if (a.gone) continue;
      a.yaw +=
        wrap(Math.atan2(a.edge.dx, a.edge.dz) - a.yaw) * Math.min(1, dt * 8);
      this.position(a);
      const previous = { x: oldX, z: oldZ, yaw: oldYaw };
      if (this.inBusApproach(a, localBuses, previous)) {
        Object.assign(a, {
          edge: e,
          s: oldS,
          offset: oldOffset,
          gait: oldGait,
          x: oldX,
          z: oldZ,
          yaw: oldYaw,
          speed: 0,
          vx: 0,
          vz: 0,
        });
        continue;
      }
      const other =
        this.grid.hit(a.x, a.z, a.yaw, a.mode, a, previous) ||
        this.parked.hit(a.x, a.z, a.yaw, a.mode, null, previous);
      const wallHit = touchesBuilding(this.blocked, a.x, a.z, a.yaw, a.mode);
      if (
        wallHit &&
        a.mode !== CAR &&
        a.edge.entranceAt !== undefined &&
        a.edge.entranceAt - a.s < 6
      ) {
        a.gone = true;
        continue;
      }
      if (other || wallHit) {
        const dx = a.x - oldX,
          dz = a.z - oldZ;
        const stepLength = Math.hypot(dx, dz) || 1;
        const vx = (a.speed * dx) / stepLength,
          vz = (a.speed * dz) / stepLength;
        a.edge = e;
        a.offset = oldOffset;
        a.gait = oldGait;
        a.s = oldS;
        a.x = oldX;
        a.z = oldZ;
        a.yaw = oldYaw;
        a.bump = clamp(a.speed * 0.16, 0.18, 1);
        // Campus users who brush past each other only stop and step aside. Falls
        // need a player, or the crowded riders of Scooter Madness.
        const played = other && (other.playerControlled || other.proxy);
        if (other && (this.settings.madness || played)) {
          const result = resolveImpact(a, other, vx, vz);
          this.onCollision?.(a, other, result);
          if (result.first && other === this.localBody && !result.fromFirst)
            this.onPlayerHit?.(a);
          if (result.second && other === this.localBody) this.onImpact?.();
        }
        a.speed = 0;
        a.cooldown = a.mode === CAR ? 0.38 : 0.24 + this.graph.random() * 0.42;
        if (other) {
          this.contacts++;
          if (other.id && other.edge) other.bump = Math.max(other.bump, 0.32);
        }
        a.retries = (a.retries || 0) + 1;
        if (a.mode === CAR) {
          // Give opposing traffic space. Test the pull-out before committing it.
          if (a.retries >= 2 + (a.id % 3)) {
            const exits = this.graph.out[e.b].filter(
              (n) => n.flags & CAR && n.b !== e.a && this.graph.canUse(n, CAR),
            );
            if (exits.length > 1)
              a.detour = exits[(a.id + a.retries) % exits.length];
            const offset = a.offset || 0,
              shift = 0.48;
            for (const side of [1, -1]) {
              a.offset = clamp(offset + side * shift, -2.2, 2.2);
              a.s = Math.max(0, oldS - 0.72);
              this.position(a);
              if (
                !touchesBuilding(this.blocked, a.x, a.z, a.yaw, a.mode) &&
                !this.grid.hit(a.x, a.z, a.yaw, CAR, a, previous) &&
                !this.parked.hit(a.x, a.z, a.yaw, CAR, null, previous)
              )
                break;
              a.s = oldS;
              a.offset = offset;
              a.x = oldX;
              a.z = oldZ;
            }
          }
        } else {
          const old = a.offset;
          const shift =
            (this.graph.random() > 0.5 ? 1 : -1) *
            (0.32 + this.graph.random() * 0.46);
          a.offset =
            old + clamp(clamp(old + shift, -1.15, 1.15) - old, -0.78, 0.78);
          this.position(a);
          if (
            touchesBuilding(this.blocked, a.x, a.z, a.yaw, a.mode) ||
            this.parked.hit(a.x, a.z, a.yaw, a.mode, null, previous) ||
            this.grid.hit(a.x, a.z, a.yaw, a.mode, a, previous)
          ) {
            a.offset = old;
            a.x = oldX;
            a.z = oldZ;
          }
        }
        if (a.mode !== CAR && !a.flight) {
          if (
            a.stallSince === undefined ||
            this.clock - (a.lastContact ?? 0) > 2 ||
            Math.hypot(a.x - a.stallX, a.z - a.stallZ) > 2.2
          ) {
            a.stallSince = this.clock;
            a.stallX = a.x;
            a.stallZ = a.z;
          }
          a.lastContact = this.clock;
          if (
            this.clock - a.stallSince > 2 &&
            this.clock >= (a.tryDetourAt ?? 0)
          ) {
            a.tryDetourAt = this.clock + 2;
            const allowed =
              a.mode | (a.reckless && this.settings.madness ? CAR : 0);
            a.bypass = findDetour(this, a, allowed, trafficLane);
          }
        }
        if (
          a.mode !== CAR &&
          !a.bypass &&
          a.retries >= 3 &&
          (wallHit || !other?.flight)
        ) {
          // Turn back on the same patch of pavement. Snapping to the opposite
          // lane here used to strand riders between the next rider and a wall.
          const reverse = e.reverse;
          const allowed =
            a.mode | (a.reckless && this.settings.madness ? CAR : 0);
          if (reverse.flags & allowed) {
            const along =
              (a.x - reverse.x) * reverse.dx + (a.z - reverse.z) * reverse.dz;
            const lateral =
              (a.z - reverse.z) * reverse.dx - (a.x - reverse.x) * reverse.dz;
            const yaw = Math.atan2(reverse.dx, reverse.dz);
            if (
              !touchesBuilding(this.blocked, a.x, a.z, yaw, a.mode) &&
              !this.grid.hit(a.x, a.z, yaw, a.mode, a, previous) &&
              !this.parked.hit(a.x, a.z, yaw, a.mode, null, previous)
            ) {
              a.edge = reverse;
              a.s = clamp(along, 0, reverse.len);
              a.yaw = yaw;
              a.offset =
                lateral -
                trafficLane(reverse, a.mode) -
                riderWeave(a, this.settings.madness);
              a.retries = 0;
              a.cleared = false;
              a.wait = 0;
            }
          }
        } else if (a.mode === CAR && a.retries >= 9 && e.reverse.flags & CAR) {
          const prior = [a.edge, a.s, a.yaw, a.offset, a.x, a.z];
          a.edge = e.reverse;
          a.s = e.len - a.s;
          a.yaw = Math.atan2(-e.dx, -e.dz);
          a.offset = 0;
          this.position(a);
          if (
            this.grid.hit(a.x, a.z, a.yaw, a.mode, a) ||
            this.parked.hit(a.x, a.z, a.yaw, a.mode) ||
            touchesBuilding(this.blocked, a.x, a.z, a.yaw, a.mode)
          )
            [a.edge, a.s, a.yaw, a.offset, a.x, a.z] = prior;
          else {
            a.retries = 0;
            a.wait = 0;
            a.cleared = false;
          }
        }
        a.vx = a.vz = 0;
      } else {
        a.retries = 0;
        const dx = a.x - oldX,
          dz = a.z - oldZ;
        const scale = a.speed / (Math.hypot(dx, dz) || 1);
        a.vx = dx * scale;
        a.vz = dz * scale;
      }
      this.grid.add(a);
    }
  }
  configure(settings) {
    Object.assign(this.settings, settings);
    this.lastStock = -Infinity;
  }
  rebuild(bodies) {
    this.grid.clear();
    for (const b of this.transit.buses) this.grid.add(b);
    for (const a of this.actors) if (!a.gone) this.grid.add(a);
    for (const b of bodies) this.grid.add(b);
  }
  simulate(dt, eye, focus, walking, quality, bodies) {
    const mobile = quality === "mobile",
      radius = walking ? (mobile ? 220 : 315) : mobile ? 430 : 590;
    const centers = [focus];
    for (const b of bodies)
      if (centers.every((p) => Math.hypot(p.x - b.x, p.z - b.z) > radius))
        centers.push(b);
    this.rebuild(bodies);
    if (
      centers.length !== this.centers.length ||
      centers.some(
        (p, i) =>
          Math.hypot(p.x - this.centers[i]?.x, p.z - this.centers[i]?.z) > 48,
      ) ||
      this.clock - this.lastStock > 2.2 ||
      walking !== this.wasWalking ||
      this.quality !== quality
    ) {
      this.actors = this.actors.filter(
        (a) =>
          !a.gone &&
          centers[a.zone] &&
          Math.hypot(a.x - centers[a.zone].x, a.z - centers[a.zone].z) <
            radius * 1.32,
      );
      this.rebuild(bodies);
      centers.forEach((p, i) => this.stock(p.x, p.z, radius, mobile, i));
      this.actors = this.actors.filter((a) => !a.gone);
      this.rebuild(bodies);
      this.centers = centers.map((p) => ({ x: p.x, z: p.z }));
      this.wasWalking = walking;
      this.quality = quality;
      this.lastStock = this.clock;
      this.lastX = focus.x;
      this.lastZ = focus.z;
    }
    const steps = Math.ceil(dt / 0.055);
    for (let i = 0; i < steps; i++) {
      const step = dt / steps;
      this.clock += step;
      this.transit.update(
        this.clock,
        this.grid,
        this.parked,
        this.blocked,
        (body, vx, vz, bus) => {
          const result = resolveImpact(bus, body, vx, vz);
          this.onCollision?.(bus, body, result);
          if (result.second && body === this.localBody) this.onImpact?.();
        },
        (bus, person) => this.yieldToBus(bus, person),
      );
      this.move(step, eye, walking);
    }
  }
  yieldToBus(bus, actor) {
    if (this.clock < (actor.tryBusAt || 0)) return;
    if (actor.busManeuver?.points.length) return;
    if (actor.bypass && actor.speed > 0.1 && !(bus.queued > 2)) return;
    actor.tryBusAt = this.clock + 1;
    const points = findShoulder(this, actor, bus);
    if (points) {
      actor.busManeuver = { bus, points };
      actor.bypass = null;
    }
  }
  moveAside(actor, dt) {
    const plan = actor.busManeuver,
      goal = plan.points[0];
    if (goal) {
      const dx = goal[0] - actor.x,
        dz = goal[1] - actor.z,
        d = Math.hypot(dx, dz);
      const f = Math.min(1, (dt * 1.9) / (d || 0.01));
      const x = actor.x + dx * f,
        z = actor.z + dz * f;
      if (isBlocked(this, actor, x, z, actor)) {
        // Replan from the real pose when traffic cuts across the escape.
        if (this.clock >= actor.tryBusAt) {
          actor.tryBusAt = this.clock + 1;
          const points = findShoulder(this, actor, plan.bus);
          if (points) plan.points = points;
        }
        actor.speed = 0;
        return;
      }
      actor.x = x;
      actor.z = z;
      actor.speed = (d * f) / dt;
      actor.gait += d * f * gaitPerMetre;
      if (f === 1) plan.points.shift();
      this.grid.add(actor);
      return;
    }
    actor.speed = 0;
    if (
      Math.hypot(actor.x - plan.bus.x, actor.z - plan.bus.z) < 12 ||
      this.clock < actor.tryBusAt
    )
      return;
    actor.tryBusAt = this.clock + 1;
    const join = findDetour(this, actor, actor.mode, trafficLane);
    if (join) {
      actor.bypass = join;
      actor.busManeuver = null;
    }
  }
  playerBlocked(x, z, yaw, mode, previous) {
    return (
      this.grid.hit(x, z, yaw, mode, this.localBody, previous) ||
      this.parked.hit(x, z, yaw, mode, null, previous)
    );
  }
  update(eye, focus, walking, quality, visible, direction) {
    const m = this.models;
    m.begin(this.clock);
    if (!visible) {
      m.finish();
      return;
    }
    const x = focus.x,
      z = focus.z,
      mobile = quality === "mobile",
      radius = walking ? (mobile ? 220 : 315) : mobile ? 430 : 590;
    for (const a of this.actors) {
      if (a.gone || Math.hypot(a.x - x, a.z - z) > radius * 1.32) continue;
      const h = this.ground(a.x, a.z) + 0.035;
      // Keep nearby shadow casters detailed even behind the player. More
      // distant actors behind the camera only need their reflection proxy.
      const dx = a.x - eye.x,
        dz = a.z - eye.z;
      const behind = direction && dx * direction.x + dz * direction.z < -20;
      const far =
        behind ||
        Math.hypot(dx, dz) >
          (mobile
            ? 24
            : quality === "balanced"
              ? 39
              : quality === "ultra"
                ? 76
                : 56);
      if (a.mode === CAR) m.car(a, h, far);
      else m.person(a, h, a.mode === SCOOTER, far);
    }
    for (const bus of this.transit.buses)
      if (Math.hypot(bus.x - x, bus.z - z) < (walking ? 520 : 1100))
        m.bus(bus, this.ground(bus.x, bus.z) + 0.04);
    m.finish();
  }
}
