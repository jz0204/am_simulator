import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CollisionGrid } from "../src/collisions.js";
import {
  CampusActivity,
  StreetNetwork,
  Transit,
  CAR,
} from "../src/mobility.js";

test("the scheduled fleet starts clear and keeps serving shared campus approaches", () => {
  const routes = JSON.parse(
    readFileSync(new URL("../public/data/transit.json", import.meta.url)),
  );
  const transit = new Transit(routes),
    grid = new CollisionGrid();
  const waited = new Map();
  // These service phases used to place two buses in the same bay at spawn.
  for (const b of transit.buses) {
    assert.equal(grid.hit(b.x, b.z, b.yaw, 8), null, b.id);
    grid.add(b);
  }
  // 06 and 15 formerly wedged across the shared turn near the MSC at t=72 s.
  for (let tick = 1; tick <= 3000; tick++) {
    transit.update(tick * 0.1, grid);
    for (const b of transit.buses) {
      assert.equal(grid.hit(b.x, b.z, b.yaw, 8, b), null, b.id);
      const idle = !b.dwell && !b.vx && !b.vz ? (waited.get(b) || 0) + 0.1 : 0;
      assert.ok(idle < 45, b.id + " failed to clear a shared approach");
      waited.set(b, idle);
    }
  }
});

test("a crossing car leaves room for the entire scheduled bus, then proceeds", () => {
  const transit = new Transit([
    {
      number: "06",
      line: [
        [0, -90],
        [0, 90],
        [100, 90],
        [100, -90],
        [0, -90],
      ],
      stops: [
        ["south", 0, -90, 0],
        ["north", 0, 90, 1],
      ],
      campus: true,
    },
  ]);
  const bus = transit.buses[0];
  bus.phase = 0;
  transit.update(39);
  const z = bus.z + 14;
  const graph = new StreetNetwork({
    nodes: [
      [-40, z],
      [0, z],
      [40, z],
    ],
    ways: [[3, 1, 10, 0, 1, 2]],
  });
  const activity = new CampusActivity(
    graph,
    transit,
    () => 0,
    () => false,
    null,
  );
  const edge = graph.out[0][0];
  const car = {
    mode: CAR,
    edge,
    id: 9,
    s: 26,
    yaw: Math.PI / 2,
    speed: 7,
    cruise: 1,
    gait: 0,
    bump: 0,
    cooldown: 0,
    wait: 0,
  };
  activity.position(car);
  activity.actors = [car];
  activity.centers = [{ x: 0, z }];
  activity.rebuild([]);
  const eye = { x: 80, z: 80 };
  let slowed = false;
  for (let i = 1; i <= 180; i++) {
    activity.clock = 39 + i * 0.05;
    transit.update(activity.clock, activity.grid);
    activity.move(0.05, eye, false);
    if (car.x < 0 && car.speed < 6) slowed = true;
    assert.equal(activity.grid.hit(bus.x, bus.z, bus.yaw, 8, bus), null);
  }
  assert.ok(slowed);
  assert.ok(car.x > 12);
  assert.equal(activity.contacts, 0);
});

test("a stopped NPC draws aside on a clear shoulder while the bus passes", () => {
  const transit = new Transit([
    {
      number: "06",
      line: [
        [0, -90],
        [0, 90],
        [100, 90],
        [100, -90],
        [0, -90],
      ],
      stops: [
        ["south", 0, -90, 0],
        ["north", 0, 90, 1],
      ],
      campus: true,
    },
  ]);
  const bus = transit.buses[0];
  bus.phase = 0;
  transit.update(39);
  const graph = new StreetNetwork({
    nodes: [
      [0, -90],
      [0, 90],
    ],
    ways: [[3, 7, 10, 0, 1]],
  });
  const activity = new CampusActivity(
    graph,
    transit,
    () => 0,
    () => false,
    null,
  );
  const rider = {
    mode: 4,
    edge: graph.out[0][0],
    id: 23,
    s: bus.z + 105,
    yaw: 0,
    speed: 0,
    cruise: 0,
    gait: 0,
    bump: 0,
    cooldown: 0,
    wait: 0,
  };
  activity.position(rider);
  activity.actors = [rider];
  activity.centers = [rider];
  activity.rebuild([]);
  const startX = rider.x,
    startZ = rider.z;
  let maxShift = 0;
  for (let i = 1; i <= 160; i++) {
    activity.clock = 39 + i * 0.05;
    transit.update(
      activity.clock,
      activity.grid,
      activity.parked,
      activity.blocked,
      undefined,
      (bus, actor) => activity.yieldToBus(bus, actor),
    );
    const { x, z } = rider;
    activity.move(0.05, { x: 80, z: 80 }, false);
    assert.ok(
      Math.hypot(rider.x - x, rider.z - z) < 0.2,
      "yielding should be continuous",
    );
    maxShift = Math.max(maxShift, Math.abs(rider.x - startX));
    assert.equal(activity.grid.hit(bus.x, bus.z, bus.yaw, 8, bus), null);
  }
  assert.ok(maxShift > 1);
  assert.ok(bus.z > startZ + 8);
});

test("a bus checks an open passing lane and returns after a parked obstruction", () => {
  const transit = new Transit([
    {
      number: "test",
      campus: true,
      line: [
        [0, -120],
        [0, 120],
        [100, 120],
        [100, -120],
        [0, -120],
      ],
      stops: [
        ["A", 0, -120, 0],
        ["B", 0, 120, 1],
      ],
    },
  ]);
  const bus = transit.buses[0],
    grid = new CollisionGrid(),
    parked = new CollisionGrid();
  bus.phase = 0;
  transit.update(40);
  const vehicle = { x: bus.x, z: bus.z + 18, mode: 1, yaw: 0 };
  parked.add(vehicle);
  grid.add(bus);
  let shifted = false;
  for (let i = 1; i <= 440; i++) {
    transit.update(40 + i * 0.05, grid, parked, () => false);
    shifted ||= Math.abs(bus.pullout || 0) > 2;
    assert.equal(parked.hit(bus.x, bus.z, bus.yaw, 8), null);
  }
  assert.ok(shifted);
  assert.ok(bus.z > vehicle.z + 15);
  assert.ok(Math.abs(bus.pullout || 0) < 0.01);
});

test("ambient riders turn away from the MSC bus apron and can use its parallel path", () => {
  const graph = new StreetNetwork({
    nodes: [
      [-346, 65],
      [-309, 65],
      [-290, 65],
      [-245, 65],
      [-309, 100],
      [-245, 100],
    ],
    ways: [
      [2, 13, 10, 0, 1, 2, 3],
      [0, 6, 0, 1, 4, 5],
    ],
  });
  const incoming = graph.out[0][0];
  const entrance = graph.out[1].find((e) => e.b === 2);
  assert.equal(graph.canUse(entrance, CAR), false);
  const alternate = graph.next(incoming, 4);
  assert.equal(alternate.kind, 0);
  assert.equal(
    entrance.flags & 1,
    1,
    "mission navigation retains its surveyed access flags",
  );
});
