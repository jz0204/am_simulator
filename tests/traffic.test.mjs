import { test } from "node:test";
import assert from "node:assert/strict";
import { CollisionGrid, overlap } from "../src/collisions.js";
import {
  CampusActivity,
  StreetNetwork,
  Transit,
  FOOT,
  SCOOTER,
} from "../src/mobility.js";
import { trafficSettings } from "../src/traffic-levels.js";

test("oriented vehicle boxes span cells and let overlapping walkers step out", () => {
  const grid = new CollisionGrid(),
    bus = { x: 13.9, z: 0, mode: 8, yaw: Math.PI / 2 };
  grid.add(bus);
  assert.equal(grid.hit(19, 0, 0, FOOT), bus);
  assert.equal(grid.hit(13.9, 2.3, 0, FOOT), null);
  assert.equal(grid.hit(19.8, 0, 0, FOOT, null, { x: 19, z: 0, yaw: 0 }), null);
  bus.x = 50;
  grid.add(bus);
  assert.equal(grid.hit(19, 0, 0, FOOT), null);
});
test("a speeding scooter stops at a crossing pedestrian and resumes when clear", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 0, 0],
      [0, 80, 0],
    ],
    ways: [[0, 6, 0, 0, 1]],
  });
  const sim = new CampusActivity(
    graph,
    new Transit([]),
    () => 0,
    () => false,
    null,
  );
  const a = {
    id: 1,
    mode: SCOOTER,
    edge: graph.out[0][0],
    zone: 0,
    s: 10,
    offset: 0,
    yaw: 0,
    speed: 12,
    cruise: 5,
    gait: 0,
    wait: 0,
    cooldown: 0,
    bump: 0,
  };
  sim.position(a);
  sim.actors = [a];
  sim.settings.madness = true;
  const walker = { x: a.x, z: 13, yaw: 0, mode: FOOT };
  sim.rebuild([walker]);
  for (let i = 0; i < 5; i++) sim.move(0.05, walker, true);
  assert.ok(sim.contacts > 0);
  assert.ok(a.speed === 0 && a.z < walker.z);
  assert.equal(sim.grid.hit(a.x, a.z, a.yaw, a.mode, a), null);
  sim.rebuild([]);
  for (let i = 0; i < 75; i++) sim.move(0.05, walker, false);
  assert.ok(a.z > 20);
});
test("a scheduled bus holds its route position at contact and resumes without jumping", () => {
  const route = {
    number: "01",
    line: [
      [0, 0],
      [0, 300],
      [0, 0],
    ],
    stops: [
      ["A", 0, 0, 0],
      ["B", 0, 300, 1],
    ],
    campus: true,
  };
  const transit = new Transit([route]),
    bus = transit.buses[0];
  bus.phase = 0;
  transit.update(34);
  const grid = new CollisionGrid(),
    walker = { x: bus.x, z: bus.z + 6.3, yaw: 0, mode: FOOT };
  grid.add(walker);
  grid.add(bus);
  const z = bus.z;
  for (let i = 1; i <= 20; i++) transit.update(34 + i * 0.05, grid);
  assert.ok(bus.z - z < 1);
  assert.ok(bus.delay > 0.7);
  grid.clear();
  const stopped = bus.z;
  transit.update(35.05, grid);
  assert.ok(bus.z > stopped && bus.z < stopped + 1);
});

test("a car pulls around a fixed obstruction without overlapping it", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 0, 0],
      [0, 90, 0],
    ],
    ways: [[3, 1, 10, 0, 1]],
  });
  const world = new CampusActivity(
    graph,
    new Transit([]),
    () => 0,
    () => false,
    null,
  );
  const edge = graph.out[0][0],
    car = {
      id: 2,
      mode: 1,
      edge,
      s: 10,
      yaw: 0,
      speed: 7,
      cruise: 0.9,
      gait: 0,
      offset: 0,
      cooldown: 0,
      bump: 0,
      wait: 0,
    };
  world.position(car);
  world.actors = [car];
  world.rebuild([]);
  world.parked.add({ x: car.x, z: 22, yaw: 0, mode: 1 });
  let passed = false;
  for (let i = 0; i < 1200; i++) {
    world.move(0.05, { x: 80, z: 80 }, false);
    assert.ok(!world.parked.hit(car.x, car.z, car.yaw, 1));
    if (car.z > 29) {
      passed = true;
      break;
    }
  }
  assert.ok(passed);
});

test("an airborne rider clears a car roof and lands in its collision volume", () => {
  const grid = new CollisionGrid(),
    rider = { mode: SCOOTER, x: 0, z: 0, yaw: 0, flight: { height: 2 } };
  grid.add(rider);
  assert.equal(grid.hit(0, 0, 0, 1), null);
  rider.flight.height = 0.6;
  assert.equal(grid.hit(0, 0, 0, 1), rider);
});

test("walking and riding arrivals leave the collision grid at the entrance", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 0],
      [0, 18],
    ],
    ways: [[0, 6, 0, 0, 1]],
  });
  graph.markEntrances([[0, 18]], () => false);
  const edge = graph.out[0][0];
  assert.equal(edge.reverse.entranceAt, undefined);
  for (const mode of [FOOT, SCOOTER]) {
    const activity = new CampusActivity(
      graph,
      new Transit([]),
      () => 0,
      () => false,
      null,
    );
    const a = {
      id: 1,
      mode,
      edge,
      s: 16.98,
      offset: 0,
      yaw: 0,
      speed: 4,
      cruise: 4,
      gait: 0,
      wait: 0,
      cooldown: 0,
      bump: 0,
    };
    activity.position(a);
    activity.actors = [a];
    activity.rebuild([]);
    activity.move(0.05, { x: 30, z: 30 }, false);
    assert.equal(a.gone, true);
    assert.equal(activity.grid.hit(a.x, a.z, 0, FOOT), null);
  }
});

test("perpendicular cars take turns crossing the same junction", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, -35],
      [0, 0],
      [0, 35],
      [-35, 0],
      [35, 0],
    ],
    ways: [
      [2, 7, 9, 0, 1, 2],
      [2, 7, 9, 3, 1, 4],
    ],
  });
  const activity = new CampusActivity(
    graph,
    new Transit([]),
    () => 0,
    () => false,
    null,
  );
  const cars = [0, 3].map((from, i) => {
    const edge = graph.out[from][0];
    const car = {
      id: i + 1,
      mode: 1,
      edge,
      s: 24 - i * 2,
      offset: 0,
      yaw: Math.atan2(edge.dx, edge.dz),
      speed: 7,
      cruise: 1,
      gait: 0,
      wait: 0,
      cooldown: 0,
      bump: 0,
      detour: graph.out[1].find((e) => e.b === (i ? 4 : 2)),
    };
    activity.position(car);
    return car;
  });
  activity.actors = cars;
  activity.rebuild([]);
  let yielded = false;
  const crossed = new Set();
  for (let i = 0; i < 110; i++) {
    activity.move(0.05, { x: 100, z: 100 }, false);
    for (const car of cars) if (car.edge.a === 1) crossed.add(car.id);
    if (cars[1].edge.a === 3 && cars[1].speed < 4) yielded = true;
  }
  assert.ok(yielded);
  assert.equal(crossed.size, 2);
  assert.equal(activity.contacts, 0);
});

test("riders reject a street connector through a facade and choose the open turn", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, -10],
      [0, 0],
      [0, 18],
      [10, 0],
    ],
    ways: [
      [0, 6, 0, 0, 1, 2],
      [0, 6, 0, 1, 3],
    ],
  });
  graph.markEntrances(
    [],
    () => false,
    (x, z) => Math.abs(x) < 3 && z > 6 && z < 10,
  );
  const incoming = graph.out[0][0];
  for (const mode of [FOOT, SCOOTER]) {
    assert.equal(graph.next(incoming, mode, true).b, 3);
    assert.equal(
      graph.canUse(
        graph.out[1].find((e) => e.b === 2),
        mode,
      ),
      false,
    );
  }
});

test("a rider bypasses a stationary bus on a one-way link using clear pavement", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 0],
      [0, 90],
    ],
    ways: [[0, 12, 6, 0, 1]],
  });
  const blocked = (x) => x < -1.4;
  graph.markEntrances([], () => false, blocked);
  const world = new CampusActivity(
    graph,
    new Transit([]),
    () => 0,
    blocked,
    null,
  );
  const edge = graph.out[0][0];
  const rider = {
    id: 1,
    mode: SCOOTER,
    edge,
    s: 7,
    offset: 0,
    yaw: 0,
    speed: 4,
    cruise: 4,
    gait: 0,
    wait: 0,
    cooldown: 0,
    bump: 0,
  };
  world.position(rider);
  world.actors = [rider];
  world.rebuild([]);
  world.parked.add({ mode: 8, x: rider.x, z: 16, yaw: 0 });
  let detoured = false;
  for (let i = 0; i < 800 && rider.z < 27; i++) {
    world.clock += 0.05;
    world.move(0.05, { x: 80, z: 80 }, false);
    detoured ||= !!rider.bypass;
    assert.equal(world.parked.hit(rider.x, rider.z, rider.yaw, SCOOTER), null);
    assert.ok(!blocked(rider.x) && !rider.gone);
  }
  assert.ok(detoured && rider.z >= 27);
});

test("new riders keep the departure lane clear even while a bus is dwelling", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 42],
      [0, 53],
      [15, 42],
      [15, 53],
    ],
    ways: [
      [0, 6, 0, 0, 1],
      [0, 6, 0, 2, 3],
    ],
  });
  const bus = {
    x: 0,
    z: 36,
    yaw: 0,
    mode: 8,
    dwell: true,
    route: { busLane: true },
  };
  bus.preview = Array.from({ length: 6 }, (_, i) => ({
    ...bus,
    z: bus.z + i * 3,
  }));
  const sim = new CampusActivity(
    graph,
    { buses: [bus] },
    () => 0,
    () => false,
    null,
  );
  sim.settings.madness = true;
  sim.stock(30, 80, 100, false, 0);
  assert.ok(sim.actors.some((a) => a.mode === SCOOTER));
  assert.ok(sim.actors.some((a) => a.x > 12));
  for (const a of sim.actors)
    for (const pose of bus.preview)
      assert.ok(overlap(a.x, a.z, a.yaw, a.mode, pose) <= 0.002);
});

test("exploring starts calm, and the traffic levels bring scooter riders in", () => {
  const graph = new StreetNetwork({
    nodes: [
      [0, 0],
      [0, 90],
      [15, 0],
      [15, 90],
    ],
    ways: [
      [0, 6, 0, 0, 1],
      [0, 6, 0, 2, 3],
    ],
  });
  const sim = new CampusActivity(graph, { buses: [] }, () => 0, () => false, null);
  assert.equal(sim.settings.madness, false);
  const riders = () => sim.actors.filter((a) => a.mode === SCOOTER && !a.gone).length;
  sim.stock(30, 40, 100, false, 0);
  assert.equal(riders(), 0);
  sim.configure(trafficSettings("busy"));
  sim.stock(30, 40, 100, false, 0);
  assert.ok(riders() > 0);
  sim.configure(trafficSettings("quiet"));
  sim.stock(30, 40, 100, false, 0);
  assert.equal(riders(), 0);
});
