import { Simulator } from "../src/simulator.js";
import { CollisionGrid } from "../src/collisions.js";
import { Vector3 } from "three";
import test from "node:test";
import assert from "node:assert/strict";
import {
  classTrip,
  tickTrip,
  classes,
  nextClass,
  checkStop,
} from "../src/class-change.js";
import { StreetNetwork } from "../src/mobility.js";
import { directions } from "../src/class-navigation.js";
import { stepFall, launch, resolveImpact } from "../src/impact.js";
import { wallFoot } from "../src/world.js";
import { studentPose, studentRig } from "../src/students.js";

for (const [index, lesson] of classes.entries()) {
  test(
    lesson.room + " accepts arrival by a different route on foot or mounted",
    () => {
      for (const riding of [false, true]) {
        const t = classTrip(index, lesson.entrance, 950);
        for (const [x, z] of [[-300, 40], [-180, 70], lesson.entrance])
          tickTrip(t, 4, x, z, riding, 5, false);
        assert.equal(t.status, "won");
        assert.equal(t.violations, 0);
      }
    },
  );
}
test("a late arrival with a stop violation still completes the run", () => {
  const s = classTrip(0, classes[0].entrance, 900);
  const graph = new StreetNetwork({
    nodes: [
      [0, 0],
      [0, 32, 1],
    ],
    ways: [[1, 7, 6, 0, 1]],
  });
  for (const z of [21, 24, 29, 33]) checkStop(s, 0.1, 0, z, true, 7, graph);
  assert.equal(s.score, 85);
  assert.equal(s.violations, 1);
  assert.equal(s.status, "active");
  tickTrip(s, s.limit + 12, 0, 33, false, 0, false);
  assert.equal(s.remaining, -12);
  assert.equal(s.status, "active");
  tickTrip(s, 1, ...s.destination, true, 5, false);
  assert.equal(s.status, "won");
  assert.equal(s.score, 85);
  tickTrip(s, 20, ...s.destination, true, 8, true);
  assert.equal(s.remaining, -13);
});
test("arrival on the bell succeeds even at zero points", () => {
  const t = classTrip(0, [10, 10], 200);
  t.score = 0;
  tickTrip(t, t.limit, ...t.destination, false, 0, false);
  assert.equal(t.status, "won");
  assert.equal(t.score, 0);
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

test("class runs favor reachable routes of substantial length and rotate buildings", () => {
  const candidates = [60, 530, 750, 1300, 600, 60].map((distance, index) => ({
    index,
    guide: { distance },
  }));
  const history = [];
  for (let step = 0; step < 3; step++) {
    const { index, guide } = nextClass(candidates, history, () => 0.3);
    assert.ok(guide.distance >= 450 && guide.distance <= 1000);
    assert.ok(!history.includes(index));
    history.push(index);
  }
  candidates[2].guide.bearingOnly = true;
  assert.notEqual(nextClass(candidates, [1, 4]).index, 2);
  assert.equal(nextClass([candidates[0], candidates[3]], []).index, 3);
});

test("class deadlines account for street speed, footpaths and stops", () => {
  const limit = (walk, stops) => classTrip(0, [0, 0], 600, walk, stops).limit;
  assert.ok(limit(0, 0) < limit(250, 0));
  assert.ok(limit(250, 0) < limit(250, 3));
  assert.ok(limit(250, 3) < 600 / 5.2 + 45);
});

test("rear impacts spare the rider and a later fall requires retrieving the same scooter", () => {
  const localBody = { x: 0, z: 0, yaw: 0, mode: 4 },
    victim = { id: 17, x: 0, z: 1, yaw: 0, mode: 2, edge: {} };
  const grid = new CollisionGrid();
  grid.add(victim);
  const sim = Object.assign(Object.create(Simulator.prototype), {
    player: new Vector3(),
    trip: classTrip(0, classes[0].entrance, 900),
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
  assert.ok(victim.flight && !localBody.flight);
  assert.equal(sim.trip.falls, 0);
  assert.equal(sim.riding, true);
  launch(localBody, 1, 0, 11);
  sim.knockedDown();
  const drop = sim.trip.scooter;
  assert.deepEqual([...sim.trip.knocked], [17]);
  assert.equal(sim.trip.falls, 1);
  sim.mountScooter();
  assert.equal(sim.riding, false);
  for (let k = 0; k < 30; k++) sim.simulate(0.1);
  assert.equal(localBody.flight, null);
  assert.ok(Math.hypot(sim.player.x - drop.x, sim.player.z - drop.z) > 1.65);
  sim.mountScooter();
  assert.equal(sim.riding, false);
  sim.player.set(drop.x, drop.y, drop.z);
  sim.mountScooter();
  assert.equal(sim.trip.scooter, undefined);
  assert.equal(sim.riding, true);
  assert.equal(sim.trip.status, "active");
  assert.equal(sim.trip.violations, 0);
  assert.equal(sim.trip.score, 105);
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

test("guidance follows either side of a block and reacquires the route from a detour", () => {
  const nodes = [
    [0, 0],
    [0, 50],
    [100, 50],
    [100, 0],
    [0, -50],
    [100, -50],
  ];
  const graph = new StreetNetwork({
    nodes,
    ways: [
      [1, 7, 8, 0, 1, 2, 3],
      [1, 7, 8, 0, 4, 5, 3],
    ],
  });
  const blocked = (x, z) => x > 5 && x < 95 && Math.abs(z) < 45;
  const navigate = directions(graph, [102, 0], blocked);
  const north = navigate(2, -48),
    south = navigate(2, 48);
  assert.ok(north.points[0][1] < 0 && south.points[0][1] > 0);
  assert.deepEqual(north.points.at(-1), [102, 0]);
  assert.deepEqual(navigate(101, 5).points, [[102, 0]]);
  assert.equal(navigate(-800, -800).bearingOnly, true);
});

test("guidance keeps moving forward on a segment longer than the street search radius", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 0],
      [120, 0],
      [220, 0],
      [300, 0],
    ],
    ways: [[1, 7, 8, 0, 1, 2, 3]],
  });
  const navigate = directions(graph, [300, 0], () => false);
  for (let x = 0; x < 300; x += 2.5)
    assert.ok(
      navigate(x, 0).points[0][0] > x,
      "Guidance pointed backward at " + x,
    );
});

test("a fast rider striking a pedestrian from behind stays upright in either contact order", () => {
  for (const reverse of [false, true]) {
    const walker = { x: 0, z: 0, yaw: Math.PI, mode: 2, vz: -1 };
    const rider = { x: 0, z: 0.8, yaw: Math.PI, mode: 4, vz: -12 };
    if (reverse) resolveImpact(walker, rider, 0, -1);
    else resolveImpact(rider, walker, 0, -12);
    assert.ok(walker.flight);
    assert.ok(!rider.flight);
  }
});

test("each class difficulty has a distinct personal deadline", () => {
  const limit = (level) => classTrip(0, [20, 10], 720, 125, 3, level).limit;
  assert.ok(limit("normal") > limit("busy"));
  assert.ok(limit("busy") > limit("madness"));
});

test("sidewalk shortcuts require motion, a new visit and a gap between awards", () => {
  const trip = classTrip(0, [500, 500], 500);
  const bonuses = [];
  trip.onSidewalkBonus = points => bonuses.push(points);
  let x = 0;
  const ride = (distance, sidewalk = true) => {
    for (let i = 0; i < distance; i++) tickTrip(trip, 0.2, ++x, 0, true, 5, sidewalk);
  };
  tickTrip(trip, 2, x, 0, true, 5, true);
  tickTrip(trip, 2, x += 6, 0, false, 3, true);
  ride(2);
  assert.deepEqual(bonuses, []);
  ride(1);
  assert.equal(trip.score, 105);
  ride(1, false);
  ride(4);
  assert.deepEqual(bonuses, [5]);
  ride(1, false);
  tickTrip(trip, 15, x, 0, false, 0, false);
  ride(100);
  assert.deepEqual(bonuses, [5, 5]);
  assert.equal(trip.sidewalkBonuses, 2);
  assert.equal(trip.score, 110);
  assert.equal(trip.violations, 0);
});

test("a kick scores once per NPC and only after a successful knockdown", () => {
  const npc = { id: 21, edge: {}, x: 0, z: -0.9, yaw: 0, mode: 2 };
  const grid = new CollisionGrid();
  grid.add(npc);
  const awards = [];
  const sim = Object.assign(Object.create(Simulator.prototype), {
    walking: true, player: new Vector3(), avatarYaw: Math.PI, kickUntil: 0,
    trip: classTrip(0, classes[0].entrance, 500),
    campus: {blocked: () => false}, invalidate() {},
    activity: {localBody: {}, playerBlocked: (...args) => grid.hit(...args)},
    onBonus: (...args) => awards.push(args),
  });
  sim.kick();
  assert.equal(npc.flight, undefined);
  sim.updateKick(sim.kickUntil - 180); // strike while facing away
  sim.avatarYaw = 0;
  sim.kick(); // still cooling down from the miss
  assert.equal(sim.trip.score, 100);
  sim.kickUntil = 0;
  sim.kick();
  sim.updateKick(sim.kickUntil - 400);
  assert.equal(npc.flight, undefined); // still raising the knee
  sim.updateKick(sim.kickUntil - 220);
  assert.ok(npc.flight);
  assert.equal(sim.trip.score, 110);
  npc.flight = null;
  sim.kickUntil = 0;
  sim.kick();
  sim.updateKick(sim.kickUntil); // a slow frame still resolves the strike exactly once
  assert.deepEqual(awards, [["kick", 10]]);
  sim.trip.status = "won";
  sim.awardKnockdown({...npc, id: 22}, "bump");
  assert.equal(sim.trip.score, 110);
  assert.equal(sim.trip.violations, 0);
});
