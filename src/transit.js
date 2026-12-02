import { busControlLines, busControlDelay } from "./traffic-controls.js";
import { busPose, buildBusLane } from "./bus-path.js";
import { CollisionGrid, touchesBuilding, overlap } from "./collisions.js";

function scheduledPose(bus, clock) {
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
  const distance = l.start + Math.max(0, Math.min(d, l.length));
  return {
    ...busPose(r, distance, bus.pullout),
    distance,
    stop,
    dwell: travel <= 0,
  };
}

export class Transit {
  constructor(routes, controls) {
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
      r.busLane = buildBusLane(r);
      if (controls) r.controlLines = busControlLines(r, controls);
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
      const count = Math.max(
        1,
        Math.min(4, Math.round(r.period / (r.campus ? 470 : 820))),
      );
      for (let i = 0; i < count; i++)
        this.buses.push({
          route: r,
          phase: ((index * 0.371 + i / count + 0.027) % 1) * r.period,
          id: r.number + "-" + (i + 1),
        });
    });
    this.priority = new Map();
    const spawn = new CollisionGrid();
    for (const bus of this.buses) {
      let pose = scheduledPose(bus, 0);
      const limit = bus.phase + bus.route.period;
      while (spawn.hit(pose.x, pose.z, pose.yaw, 8) && bus.phase < limit) {
        bus.phase += 2;
        pose = scheduledPose(bus, 0);
      }
      Object.assign(bus, pose);
      spawn.add(bus);
    }
    this.lastTime = 0;
    this.update(0);
  }
  planCrossings(grid) {
    // Claim the swept footprints before noses meet. When one route passes
    // through the other's current footprint, let the bus already there clear.
    for (const b of this.buses) {
      b.yielding = false;
      b.waitFor ??= new Set();
      b.waitFor.clear();
      b.backFor = null;
      if (
        !b.preview ||
        Math.abs(b.distance - b.previewDistance) >= 0.8 ||
        b.previewOffset !== b.pullout
      ) {
        b.previewDistance = b.distance;
        b.previewOffset = b.pullout;
        b.preview = Array.from({ length: 9 }, (_, i) =>
          busPose(b.route, b.distance + i * 3, b.pullout),
        );
      }
    }
    for (let i = 0; i < this.buses.length; i++) {
      const a = this.buses[i];
      for (let j = i + 1; j < this.buses.length; j++) {
        const b = this.buses[j],
          key = i * this.buses.length + j;
        if (Math.abs(a.x - b.x) > 60 || Math.abs(a.z - b.z) > 60) {
          this.priority.delete(key);
          continue;
        }
        let firstA = Infinity,
          firstB = Infinity;
        for (let u = 0; u < (a.waitingAtLight ? 1 : a.preview.length); u++) {
          const p = a.preview[u];
          for (let v = 0; v < (b.waitingAtLight ? 1 : b.preview.length); v++) {
            const q = b.preview[v];
            if (
              Math.abs(p.x - q.x) < 12.5 &&
              Math.abs(p.z - q.z) < 12.5 &&
              overlap(p.x, p.z, p.yaw, 8, q) > -0.38
            ) {
              firstA = Math.min(firstA, u);
              firstB = Math.min(firstB, v);
            }
          }
        }
        if (firstA === Infinity) {
          this.priority.delete(key);
          continue;
        }
        let leader = this.priority.get(key);
        if (firstA === 0 && firstB > 0) leader = a;
        else if (firstB === 0 && firstA > 0) leader = b;
        else if (!leader) leader = firstA <= firstB ? a : b;
        this.priority.set(key, leader);
        const follower = leader === a ? b : a,
          entry = leader === a ? firstB : firstA;
        // Retain room for the leader's tail, but allow queues to approach.
        if (
          entry <= 2 &&
          !(leader.dwell && (leader === a ? firstA : firstB) > 0)
        ) {
          follower.yielding = true;
          follower.waitFor.add(leader);
          if (leader.contact === follower && leader.queued > 1.5)
            follower.backFor = leader;
        }
      }
    }
    // Pairwise courtesy can form a cycle around a tight intersection. Give
    // the driver with a clear exit a turn while all physical checks stay on.
    if (this.buses.some((b) => b.yielding && b.queued > 2)) {
      const done = new Set(),
        trail = [];
      const visit = (b) => {
        if (done.has(b) || !b.yielding) return;
        const at = trail.indexOf(b);
        if (at !== -1) {
          const cycle = trail.slice(at);
          let best = null,
            score = -Infinity;
          for (const driver of cycle) {
            let clear = 0;
            for (const distance of [0.4, 2, 4, 7, 11]) {
              const p = busPose(
                driver.route,
                driver.distance + distance,
                driver.pullout,
              );
              if (grid.hit(p.x, p.z, p.yaw, 8, driver, driver)) break;
              clear = distance;
            }
            if (clear && driver.grantUntil > this.lastTime) clear += 20;
            if (clear > score) {
              score = clear;
              best = driver;
            }
          }
          if (score > 0) {
            for (const other of cycle) best.waitFor.delete(other);
            best.yielding = best.waitFor.size > 0;
            if (!best.yielding) best.grantUntil = this.lastTime + 2;
          }
          return;
        }
        trail.push(b);
        for (const leader of b.waitFor) visit(leader);
        trail.pop();
        done.add(b);
      };
      for (const b of this.buses) visit(b);
    }
  }
  passingLane(bus, grid, obstacles, blocked) {
    const current = bus.pullout || 0;
    for (const offset of [-1.6, 1.6, -2.45, 2.45, -3.15, 3.15]) {
      if (Math.abs(offset - current) < 0.2) continue;
      let clear = true;
      const steps = Math.ceil(Math.abs(offset - current) / 0.35);
      for (let i = 1; clear && i <= steps + 9; i++) {
        const ahead = Math.max(0, i - steps) * 1.55;
        const shift = current + (offset - current) * Math.min(i / steps, 1);
        const p = busPose(bus.route, bus.distance + ahead, shift);
        clear =
          !grid.hit(p.x, p.z, p.yaw, 8, bus, bus) &&
          !obstacles?.hit(p.x, p.z, p.yaw, 8, null, bus) &&
          !(blocked && touchesBuilding(blocked, p.x, p.z, p.yaw, 8));
      }
      if (clear) return offset;
    }
  }
  update(clock, grid, obstacles, blocked, onContact, giveWay) {
    const elapsed = Math.max(0, clock - this.lastTime);
    this.lastTime = clock;
    if (grid) this.planCrossings(grid);
    for (const bus of this.buses) {
      if (grid && bus.reverseUntil > clock) {
        const backTime = Math.min(elapsed, 0.15) * 0.19;
        const reverse = scheduledPose(bus, this.lastTime - elapsed - backTime);
        if (
          !reverse.dwell &&
          !grid.hit(reverse.x, reverse.z, reverse.yaw, 8, bus, bus) &&
          !obstacles?.hit(reverse.x, reverse.z, reverse.yaw, 8, null, bus) &&
          !(
            blocked &&
            touchesBuilding(blocked, reverse.x, reverse.z, reverse.yaw, 8)
          )
        ) {
          bus.delay = (bus.delay || 0) + elapsed + backTime;
          Object.assign(bus, reverse);
          grid.add(bus);
          continue;
        }
        bus.reverseUntil = 0;
      }
      if (grid && bus.reverseUntil !== undefined) {
        bus.changeLane = this.passingLane(bus, grid, obstacles, blocked);
        bus.reverseUntil = undefined;
      }
      if (grid && bus.changeLane !== undefined) {
        const current = bus.pullout || 0;
        const shift =
          current +
          Math.sign(bus.changeLane - current) *
            Math.min(Math.abs(bus.changeLane - current), elapsed * 0.85);
        const p = busPose(bus.route, bus.distance, shift);
        if (
          !grid.hit(p.x, p.z, p.yaw, 8, bus, bus) &&
          !obstacles?.hit(p.x, p.z, p.yaw, 8, null, bus) &&
          !(blocked && touchesBuilding(blocked, p.x, p.z, p.yaw, 8))
        ) {
          bus.delay = (bus.delay || 0) + elapsed;
          bus.pullout = shift;
          bus.x = p.x;
          bus.z = p.z;
          grid.add(bus);
          if (Math.abs(shift - bus.changeLane) < 0.001)
            bus.changeLane = undefined;
          continue;
        }
        bus.changeLane = undefined;
      }
      let pose = scheduledPose(bus, clock);
      const hold = busControlDelay(bus, clock, elapsed, pose);
      if (hold) pose = scheduledPose(bus, clock - hold);
      const { x, z, yaw } = pose;
      bus.mode = 8;
      const moving = elapsed && Math.hypot(x - bus.x, z - bus.z) > 0.001;
      const hit =
        moving &&
        (grid?.hit(x, z, yaw, 8, bus, bus) ||
          obstacles?.hit(x, z, yaw, 8, null, bus));
      bus.vx = moving ? (x - bus.x) / elapsed : 0;
      bus.vz = moving ? (z - bus.z) / elapsed : 0;
      if (hit || (moving && grid && bus.yielding)) {
        if (hit && bus.contact !== hit) onContact?.(hit, bus.vx, bus.vz, bus);
        if (hit) bus.contact = hit;
        bus.vx = bus.vz = 0;
        bus.delay = (bus.delay || 0) + elapsed;
        bus.queued = (bus.queued || 0) + elapsed;
        if (bus.queued > 0.5 && hit?.edge && !hit.flight && !hit.recovery)
          giveWay?.(bus, hit, elapsed);
        if (
          bus.queued > 4 &&
          hit &&
          (hit.edge || obstacles?.locations.has(hit)) &&
          clock >= (bus.checkPassAt || 0)
        ) {
          bus.checkPassAt = clock + 1.25;
          bus.changeLane = this.passingLane(bus, grid, obstacles, blocked);
          if (bus.changeLane !== undefined) bus.passing = hit;
        }
        if (
          hit?.edge &&
          bus.queued > 7 &&
          bus.changeLane === undefined &&
          clock >= (bus.backupAt || 0) &&
          !bus.yielding
        ) {
          bus.reverseUntil = clock + 2;
          bus.backupAt = clock + 11;
          bus.passing = hit;
        }
        // A long bus can sweep its tail across an opposite lane at a tight
        // bend. The yielding driver backs up along its own tracked route.
        if (bus.backFor && bus.queued > 1.5) {
          const backTime = Math.min(elapsed, 0.15) * 0.17;
          const reverse = scheduledPose(bus, clock - backTime);
          if (
            !reverse.dwell &&
            !grid.hit(reverse.x, reverse.z, reverse.yaw, 8, bus, bus) &&
            !obstacles?.hit(reverse.x, reverse.z, reverse.yaw, 8, null, bus) &&
            !(
              blocked &&
              touchesBuilding(blocked, reverse.x, reverse.z, reverse.yaw, 8)
            )
          ) {
            bus.delay += backTime;
            Object.assign(bus, reverse);
            grid.add(bus);
          }
        }
        continue;
      }
      if (moving) {
        bus.contact = null;
        bus.queued = 0;
      }
      if (
        grid &&
        bus.pullout &&
        bus.passing &&
        Math.hypot(bus.passing.x - x, bus.passing.z - z) > 10
      ) {
        const offset =
          bus.pullout -
          Math.sign(bus.pullout) *
            Math.min(Math.abs(bus.pullout), elapsed * 0.85);
        const p = busPose(bus.route, pose.distance, offset);
        if (
          !grid.hit(p.x, p.z, p.yaw, 8, bus) &&
          !obstacles?.hit(p.x, p.z, p.yaw, 8) &&
          !(blocked && touchesBuilding(blocked, p.x, p.z, p.yaw, 8))
        ) {
          bus.pullout = offset;
          Object.assign(pose, p);
          if (!offset) bus.passing = null;
        }
      }
      if (hold) bus.delay = (bus.delay || 0) + hold;
      bus.x = pose.x;
      bus.z = pose.z;
      bus.yaw = yaw;
      grid?.add(bus);
      bus.dwell = pose.dwell;
      bus.stop = pose.stop;
      bus.nextStop = bus.dwell
        ? pose.stop
        : (pose.stop + 1) % bus.route.stops.length;
      bus.distance = pose.distance;
    }
  }
}
