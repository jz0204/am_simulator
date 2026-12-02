import { resolveImpact, stepFall } from "./impact.js";
import { CollisionGrid, touchesBuilding } from "./collisions.js";
const CELL = 180;
export const CAR = 1,
  FOOT = 2,
  SCOOTER = 4;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export class StreetNetwork {
  constructor({ nodes, ways }) {
    this.nodes = nodes;
    this.out = nodes.map(() => []);
    this.cells = new Map();
    this.randomState = 1270624;
    let id = 0;
    for (const [kind, flags, limit, ...ids] of ways) {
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
  }
  markEntrances(doors, buildingAt, blocked = buildingAt) {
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
  next(e, mode, reckless = false) {
    const allowed = reckless ? mode | CAR : mode;
    const options = this.out[e.b].filter(
      (n) => n.flags & allowed && n.b !== e.a,
    );
    if (!options.length) return e.reverse.flags & mode ? e.reverse : null;
    if (options.length === 1) return options[0];
    let total = 0;
    const weights = options.map((n) => {
      const align = clamp(e.dx * n.dx + e.dz * n.dz, -1, 1);
      const w =
        (reckless
          ? 0.4 + 2 * (1 - Math.abs(align))
          : 0.32 + (1 + align) * 0.63) *
        (mode === CAR && n.kind === 1 && e.kind > 1 ? 0.35 : 1);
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
export class Transit {
  constructor(routes) {
    this.routes = routes;
    this.buses = [];
    routes.forEach((r, index) => {
      const cum = [0];
      for (let i = 1; i < r.line.length; i++)
        cum.push(
          cum[i - 1] +
            Math.hypot(
              r.line[i][0] - r.line[i - 1][0],
              r.line[i][1] - r.line[i - 1][1],
            ),
        );
      r.cumulative = cum;
      r.length = cum[cum.length - 1];
      r.legs = [];
      r.period = 0;
      r.stops.forEach(([name, x, z, idx], i) => {
        const start = cum[idx],
          end = i === r.stops.length - 1 ? r.length : cum[r.stops[i + 1][3]],
          length = end - start;
        const speed = Math.min(
          r.campus ? 9 : 12,
          Math.sqrt(Math.max(0, (2 * length) / (1 / 1.1 + 1 / 1.5))),
        );
        const accel = speed / 1.1,
          brake = speed / 1.5,
          cruise = speed
            ? Math.max(0, length / speed - (accel + brake) / 2)
            : 0;
        const dwell = i === 0 ? 27 : 11 + ((i * 7) % 6),
          duration = dwell + accel + cruise + brake;
        r.legs.push({
          name,
          start,
          length,
          t: r.period,
          dwell,
          accel,
          brake,
          cruise,
          speed,
          duration,
        });
        r.period += duration;
      });
      const count = clamp(Math.round(r.period / (r.campus ? 470 : 820)), 1, 4);
      for (let i = 0; i < count; i++)
        this.buses.push({
          route: r,
          phase: ((index * 0.371 + i / count + 0.027) % 1) * r.period,
          id: r.number + "-" + (i + 1),
        });
    });
    this.lastTime = 0;
    this.update(0);
  }
  update(clock, grid, obstacles, blocked, onContact) {
    const elapsed = Math.max(0, clock - this.lastTime);
    this.lastTime = clock;
    for (const bus of this.buses) {
      const r = bus.route,
        t =
          (((clock + bus.phase - (bus.delay || 0)) % r.period) + r.period) %
          r.period;
      let stop = r.legs.findIndex((l) => t < l.t + l.duration);
      if (stop < 0) stop = r.legs.length - 1;
      const l = r.legs[stop],
        travel = t - l.t - l.dwell;
      let d = 0;
      if (travel > 0) {
        if (travel < l.accel) d = 0.55 * travel * travel;
        else if (travel < l.accel + l.cruise)
          d = l.speed * (travel - l.accel * 0.5);
        else {
          const remaining = Math.max(0, l.duration - l.dwell - travel);
          d = l.length - 0.75 * remaining * remaining;
        }
      }
      const distance = l.start + clamp(d, 0, l.length);
      let lo = 0,
        hi = r.line.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (r.cumulative[mid] <= distance) lo = mid;
        else hi = mid;
      }
      const a = r.line[lo],
        b = r.line[lo + 1],
        len = r.cumulative[lo + 1] - r.cumulative[lo];
      const dx = (b[0] - a[0]) / (len || 1),
        dz = (b[1] - a[1]) / (len || 1),
        s = distance - r.cumulative[lo];
      const offset = 1.35 + (bus.pullout || 0);
      const x = a[0] + dx * s - dz * offset,
        z = a[1] + dz * s + dx * offset,
        yaw = Math.atan2(dx, dz);
      bus.mode = 8;
      const moving = elapsed && Math.hypot(x - bus.x, z - bus.z) > 0.001;
      const hit =
        moving &&
        (grid?.hit(x, z, yaw, 8, bus, bus) ||
          obstacles?.hit(x, z, yaw, 8, null, bus));
      bus.vx = moving ? (x - bus.x) / elapsed : 0;
      bus.vz = moving ? (z - bus.z) / elapsed : 0;
      if (hit) {
        onContact?.(hit, bus.vx, bus.vz, bus);
        bus.vx = bus.vz = 0;
        bus.delay = (bus.delay || 0) + elapsed;
        bus.queued = (bus.queued || 0) + elapsed;
        // A long obstruction can be a parked car or another stopped bus.
        // Creep sideways only if the entire next body fits.
        if (bus.queued > 3.5 && hit.mode !== FOOT && hit.mode !== SCOOTER) {
          for (const side of [1, -1]) {
            const delta = side * Math.min(0.14, elapsed * 0.85),
              off = (bus.pullout || 0) + delta;
            if (Math.abs(off) > 3.15) continue;
            const sx = bus.x - dz * delta,
              sz = bus.z + dx * delta;
            if (
              grid.hit(sx, sz, bus.yaw, 8, bus, bus) ||
              obstacles?.hit(sx, sz, bus.yaw, 8, null, bus) ||
              blocked?.(sx, sz)
            )
              continue;
            bus.pullout = off;
            bus.x = sx;
            bus.z = sz;
            grid.add(bus);
            break;
          }
        }
        continue;
      }
      if (moving) bus.queued = 0;
      bus.x = x;
      bus.z = z;
      bus.yaw = yaw;
      grid?.add(bus);
      bus.dwell = travel <= 0;
      bus.stop = stop;
      bus.nextStop = bus.dwell ? stop : (stop + 1) % r.stops.length;
      bus.distance = distance;
    }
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
    this.settings = { density: 1, speed: 1, madness: false };
    this.centers = [];
    this.parked = new CollisionGrid();
    this.localBody = { x: 0, z: 0, yaw: 0, mode: FOOT };
    this.clock = 0;
    this.lastStock = -Infinity;
    this.lastX = Infinity;
    this.lastZ = Infinity;
  }
  position(a) {
    const { edge: e, s } = a;
    const weave =
      a.mode === SCOOTER && a.reckless && this.settings.madness
        ? Math.sin(a.gait * 0.075 + a.id) *
          (1.12 + 0.3 * Math.sin(a.id + a.gait * 0.022))
        : 0;
    const lane =
      weave +
      (a.offset || 0) +
      (a.mode === CAR
        ? e.kind >= 3
          ? 2.0
          : e.kind === 1
            ? 0.85
            : 1.45
        : a.mode === SCOOTER && e.kind > 0
          ? 2.15
          : 0.23);
    a.x = e.x + e.dx * s - Math.cos(a.yaw) * lane;
    a.z = e.z + e.dz * s + Math.sin(a.yaw) * lane;
  }
  stock(x, z, radius, mobile, zone) {
    const graph = this.graph,
      candidates = graph.nearby(x, z, radius).sort((a, b) => a.d - b.d);
    const { density, madness } = this.settings;
    const local = this.actors.filter((a) => a.zone === zone);
    for (const [mode, cap] of [
      [CAR, mobile ? 22 : 42],
      [FOOT, mobile ? 34 : 60],
      [SCOOTER, madness ? (mobile ? 65 : 108) : mobile ? 21 : 36],
    ]) {
      const edges = candidates.filter(({ e }) => Boolean(e.flags & mode));
      const target = Math.min(
        Math.round(cap * density),
        Math.ceil(
          (edges.reduce((s, { e }) => s + e.len, 0) /
            (mode === CAR ? 70 : mode === FOOT ? 35 : madness ? 8 : 80)) *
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
          s: graph.random() * edge.len,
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
          this.parked.hit(a.x, a.z, a.yaw, mode) ||
          local.some(
            (b) =>
              b.mode === mode &&
              (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < (mode === CAR ? 50 : 1.7),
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
    const lanes = new Map();
    for (const a of this.actors)
      if (a.mode === CAR) {
        if (!lanes.has(a.edge.id)) lanes.set(a.edge.id, []);
        lanes.get(a.edge.id).push(a);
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
        stepFall(
          a,
          dt,
          (x, z) =>
            this.blocked(x, z) ||
            this.grid.hit(x, z, a.yaw, a.mode, a, a) ||
            this.parked.hit(x, z, a.yaw, a.mode, null, a),
        );
        if (!a.flight) {
          const e = a.edge;
          a.s = clamp((a.x - e.x) * e.dx + (a.z - e.z) * e.dz, 0, e.len);
          const base = a.mode === SCOOTER && e.kind > 0 ? 2.15 : 0.23;
          a.offset = (a.z - e.z) * e.dx - (a.x - e.x) * e.dz - base;
          a.speed = 0;
          a.cooldown = a.recovery = 0.95;
        }
        this.grid.add(a);
        continue;
      }
      a.bump = Math.max(0, a.bump - dt * 1.9);
      a.cooldown = Math.max(0, a.cooldown - dt);
      if (a.cooldown > 0) {
        a.vx = a.vz = 0;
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
      const control = this.graph.nodes[e.b][2];
      if (control && !a.cleared) {
        const red =
          control === 2 &&
          (Math.floor(this.clock / 11) +
            Math.floor(e.b / 11) +
            (Math.abs(e.dx) > Math.abs(e.dz) ? 1 : 0)) %
            2 ===
            0;
        if (red || (control === 1 && a.mode !== FOOT && a.wait < 1.35)) {
          const approach = Math.max(
            0,
            remaining - (a.mode === CAR ? 2.6 : 0.45),
          );
          speed = Math.min(speed, Math.sqrt(4 * approach));
          clearDistance = Math.min(clearDistance, approach);
          if (approach < 0.35) a.wait += dt;
        } else if (remaining < 3.2) a.cleared = true;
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
        oldS = a.s;
      a.gait += distance * 3.7;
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
              );
        a.detour = null;
        if (!next) {
          a.gone = true;
          break;
        }
        distance -= room;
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
        a.s = oldS;
        a.x = oldX;
        a.z = oldZ;
        a.yaw = oldYaw;
        a.bump = clamp(a.speed * 0.16, 0.18, 1);
        if (other) {
          const result = resolveImpact(a, other, vx, vz);
          this.onCollision?.(a, other, result);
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
              (n) => n.flags & CAR && n.b !== e.a,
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
          a.offset = clamp(
            old +
              (this.graph.random() > 0.5 ? 1 : -1) *
                (0.32 + this.graph.random() * 0.46),
            -1.15,
            1.15,
          );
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
        if (a.retries >= (a.mode === CAR ? 9 : 4) && e.reverse.flags & a.mode) {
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
      );
      this.move(step, eye, walking);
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
    m.begin();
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
    const drawn = new Set();
    for (const route of this.transit.routes)
      for (const [name, sx, sz, idx] of route.stops) {
        if ((sx - x) ** 2 + (sz - z) ** 2 > (walking ? 155 : 320) ** 2)
          continue;
        const id = Math.round(sx / 5) + "," + Math.round(sz / 5);
        if (drawn.has(id)) continue;
        drawn.add(id);
        const a = route.line[idx],
          b = route.line[idx + 1] || a;
        m.stop(
          sx,
          sz,
          this.ground(sx, sz),
          Math.atan2(b[0] - a[0], b[1] - a[1]),
        );
      }
    m.finish();
  }
}
