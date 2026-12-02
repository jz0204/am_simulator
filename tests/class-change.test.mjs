import { Simulator } from "../src/simulator.js";
import { CollisionGrid } from "../src/collisions.js";
import { Vector3 } from "three";
import test from "node:test";
import assert from "node:assert/strict";
import {
  classTrip,
  tickTrip,
  missionSidewalk,
  classes,
  nextTransfer,
} from "../src/class-change.js";
import { stepFall, launch, resolveImpact } from "../src/impact.js";
import { wallFoot } from "../src/world.js";
import { studentPose, studentRig } from "../src/students.js";

for (let index = 0; index < classes.length; index++) {
  test(
    "transfer " + (index + 1) + " allows a legal trip with a traffic delay",
    () => {
      const t = classTrip(index);
      let [x, z] = t.points[0];
      tickTrip(t, 16, x, z, false, 0, false);
      for (let i = 0; i < 6000 && t.status === "active"; i++) {
        const [u, v, phase, stop] = t.points[t.next],
          dx = u - x,
          dz = v - z,
          d = Math.hypot(dx, dz);
        const riding = phase === 1,
          speed = stop && !t.cleared && d < 6 ? 0 : riding ? 7 : 3.6;
        const step = Math.min(speed * 0.05, d);
        if (d) {
          x += (dx / d) * step;
          z += (dz / d) * step;
        }
        tickTrip(t, 0.05, x, z, riding, speed, missionSidewalk(x, z));
      }
      assert.equal(t.status, "won");
      assert.equal(t.score, 100);
      assert.ok(t.remaining > 5);
    },
  );
}
test("violations are scored once per incident and only the missed bell ends the trip", () => {
  const t = classTrip(0);
  tickTrip(t, 0.25, 0, 0, true, 10, true);
  assert.equal(t.score, 80);
  assert.equal(t.violations, 1);
  assert.equal(t.status, "active");
  tickTrip(t, 0.5, 0, 0, true, 10, true);
  tickTrip(t, 1, 0, 0, true, 0, true);
  tickTrip(t, 0.5, 0, 0, true, 10, true);
  assert.equal(t.violations, 1);
  tickTrip(t, 0.25, 0, 0, true, 10, false);
  tickTrip(t, 0.25, 0, 0, true, 10, true);
  assert.equal(t.violations, 2);
  const s = classTrip(0);
  s.next = s.points.findIndex((p) => p[3]);
  const p = s.points[s.next],
    q = s.points[s.next - 1];
  const len = Math.hypot(p[0] - q[0], p[1] - q[1]);
  tickTrip(
    s,
    0.1,
    p[0] + (p[0] - q[0]) / len,
    p[1] + (p[1] - q[1]) / len,
    true,
    7,
    false,
  );
  assert.equal(s.score, 85);
  assert.equal(s.violations, 1);
  assert.equal(s.status, "active");
  assert.ok(s.next > s.points.indexOf(p));
  s.next = s.points.length - 1;
  const end = s.points.at(-1);
  tickTrip(s, 0.1, end[0], end[1], false, 0, false);
  assert.equal(s.status, "won");
  const u = classTrip(0);
  tickTrip(u, u.limit + 1, 0, 0, false, 0, false);
  assert.equal(u.status, "failed");
  assert.equal(u.violations, 0);
});
test("airborne bodies land and recover without crossing a wall", () => {
  for (const mode of [2, 4]) {
    const body = { x: 0, z: 0, mode };
    assert.ok(launch(body, 1, 0, 10));
    stepFall(body, 0.2, (x) => x > 1.5);
    assert.ok(body.flight.height > 0.4);
    stepFall(body, 1, (x) => x > 1.5);
    assert.ok(body.x <= 1.5);
    assert.equal(body.flight, null);
  }
});
test("posing a crowd rider preserves world elevation", () => {
  const rig = studentRig();
  rig.root.position.set(9, 18, -5);
  studentPose(rig, 1, 0.8, true);
  assert.equal(rig.root.position.y, 18);
  assert.ok(rig.bones.torso[0].matrixWorld.elements[13] > 18);
});
test("a long facade covers a terrain hollow between its endpoints", () => {
  assert.ok(wallFoot((x, z) => Math.abs(x - 32) / 5, 0, 0, 64, 0) < 0);
});

test("the next bell leaves the arrival station with a choice of four destinations", () => {
  const history = [0],
    first = classTrip(0).points.at(-1);
  const choices = new Set();
  for (let i = 0; i < 4; i++) {
    const next = nextTransfer(0, history, () => 0.5);
    assert.deepEqual(classTrip(next).points[0].slice(0, 2), first.slice(0, 2));
    choices.add(next);
    history.push(next);
  }
  assert.equal(choices.size, 4);
});

test("a rider can knock someone over, recover and remount in the same scored transfer", () => {
  const localBody = { x: 0, z: 0, yaw: 0, mode: 4 },
    victim = { id: 17, x: 0, z: 1, yaw: 0, mode: 2, edge: {} };
  const grid = new CollisionGrid();
  grid.add(victim);
  const sim = Object.assign(Object.create(Simulator.prototype), {
    player: new Vector3(),
    trip: classTrip(0),
    riding: true,
    walking: true,
    scooterSpeed: 10,
    yaw: 0,
    avatarYaw: 0,
    activityEnabled: true,
    campus: { blocked: () => false, walkHeight: () => 0, onField: () => false },
    activity: {
      localBody,
      settings: { speed: 1 },
      playerBlocked: (x, z, yaw, mode, previous) =>
        grid.hit(x, z, yaw, mode, localBody, previous),
      simulate() {},
    },
    shared: { update: () => [] },
    invalidate() {},
  });
  sim.advance(0, 0.5);
  assert.ok(victim.flight && localBody.flight);
  assert.deepEqual([...sim.trip.knocked], [17]);
  assert.equal(sim.trip.falls, 1);
  sim.mountScooter();
  assert.equal(sim.riding, false);
  for (let k = 0; k < 30; k++) sim.simulate(0.1);
  assert.equal(localBody.flight, null);
  sim.mountScooter();
  assert.equal(sim.riding, true);
  assert.equal(sim.trip.status, "active");
  assert.equal(sim.trip.violations, 0);
  assert.equal(sim.trip.score, 100);
});

test("relative approach and side contact determine who falls", () => {
  const scooter = () => ({ x: 0, z: 0, mode: 4, yaw: 0 });
  const person = (x, z) => ({ x, z, mode: 2, yaw: 0 });
  let a = scooter(),
    b = person(0.6, 0);
  assert.equal(resolveImpact(a, b, 0, 12).closing, 0);
  a = scooter();
  b = { ...scooter(), z: 1, vz: 10, vx: 0 };
  assert.equal(resolveImpact(a, b, 0, 10).second, false);
  a = scooter();
  b = person(0, 1);
  const rear = resolveImpact(a, b, 0, 5);
  assert.equal(rear.first, false);
  assert.equal(rear.second, true);
  a = scooter();
  b = { x: 0, z: 2.4, yaw: 0, mode: 1 };
  const bumper = resolveImpact(a, b, 0, 11);
  assert.equal(bumper.first, true);
  assert.equal(bumper.second, false);
});

test("one-click runs change the departure station and avoid recent routes", () => {
  const history = [];
  for (let n = 0; n < 45; n++) {
    const i = nextTransfer(null, history, () => 0.42);
    assert.ok(!history.slice(-8).includes(i));
    if (history.length)
      assert.notDeepEqual(
        classTrip(i).points[0],
        classTrip(history.at(-1)).points[0],
      );
    history.push(i);
  }
});

test("mounting early advances the departure waypoint and arrival still requires walking", () => {
  const t = classTrip(0);
  const departure = t.next;
  tickTrip(t, 0.05, ...t.points[departure].slice(0, 2), true, 2, false);
  assert.equal(t.next, departure + 1);
  t.next = t.points.length - 1;
  const end = t.points.at(-1).slice(0, 2);
  tickTrip(t, 0.05, ...end, true, 1, false);
  assert.equal(t.status, "active");
  tickTrip(t, 0.05, ...end, false, 0, false);
  assert.equal(t.status, "won");
});
