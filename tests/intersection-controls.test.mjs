import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  StreetNetwork,
  CampusActivity,
  Transit,
  CAR,
} from "../src/mobility.js";
import { checkStop, classTrip } from "../src/class-change.js";
import { signalAspect } from "../src/traffic-controls.js";
import poses from "../src/roadside-posts.json" with { type: "json" };
import rules from "../src/traffic-rules.json" with { type: "json" };

function junction(type = 2, trafficRules = {}) {
  return new StreetNetwork({
    nodes: [
      [0, 0, type],
      [0, -70],
      [0, 70],
      [-85, 0],
      [85, 0],
    ],
    ways: [
      [2, 7, 8, 1, 0, 2],
      [2, 7, 8, 3, 0, 4],
    ],
    trafficRules,
  });
}

test("opposing arms share green, crossing traffic waits through amber and all-red", () => {
  const graph = junction(),
    main = graph.out[1][0].control,
    opposite = graph.out[2][0].control,
    cross = graph.out[3][0].control;
  let allRed = 0,
    amber = 0,
    green = 0;
  for (let i = 0; i < 320; i++) {
    const a = signalAspect(main, i / 10),
      b = signalAspect(cross, i / 10);
    assert.equal(a, signalAspect(opposite, i / 10));
    if (a !== "red") assert.equal(b, "red");
    if (a === "red" && b === "red") allRed++;
    if (a === "amber") amber++;
    if (a === "green") green++;
  }
  assert.ok(allRed > 12 && amber > 15 && green > 100);
});

test("a driver stops behind the painted line and proceeds on green", () => {
  const g = junction(),
    e = g.out[1][0],
    c = e.control;
  const sim = new CampusActivity(
    g,
    new Transit([]),
    () => 0,
    () => false,
    null,
  );
  const a = {
    id: 1,
    mode: CAR,
    edge: e,
    s: 51,
    offset: 0,
    yaw: 0,
    speed: 7,
    cruise: 1,
    gait: 0,
    wait: 0,
    cooldown: 0,
    bump: 0,
  };
  sim.position(a);
  sim.actors = [a];
  sim.centers = [{ x: 0, z: 0 }];
  sim.rebuild([]);
  for (let i = 0; i < 180; i++) {
    sim.clock = 21;
    sim.move(0.05, { x: 100, z: 100 }, false);
  }
  assert.equal(a.edge, e);
  assert.ok(Math.abs(e.len - a.s - c.inset - 2.12) < 0.04);
  for (let i = 0; i < 130; i++) {
    sim.clock = 6;
    sim.move(0.05, { x: 100, z: 100 }, false);
  }
  assert.notEqual(a.edge, e);
});

test("scheduled buses hold before the red light and clear the same stop bar on green", () => {
  const graph = junction(),
    c = graph.out[1][0].control;
  const route = {
    number: "QA",
    campus: true,
    line: [
      [0, -70],
      [0, 70],
      [20, 70],
      [20, -70],
      [0, -70],
    ],
    stops: [
      ["A", 0, -70, 0],
      ["B", 0, 70, 1],
    ],
  };
  const transit = new Transit([route], graph.controls),
    bus = transit.buses[0];
  // Release from the scheduled initial dwell on red.
  bus.phase = 17;
  bus.delay = 0;
  const line = route.controlLines.find((l) => l.control === c);
  assert.ok(line);
  let held = 0,
    passed = false;
  for (let i = 1; i < 900; i++) {
    const clock = i * 0.05;
    transit.update(clock);
    if (
      bus.waitingAtLight &&
      bus.distance < line.at + 0.1 &&
      Math.abs(bus.vz) < 0.3
    )
      held += 0.05;
    if (bus.distance > line.at + 2 && held > 0.4) passed = true;
  }
  // Use an offset that brings this approach to red as the bus arrives.
  assert.ok(
    held > 0.4 && passed,
    "bus held and resumed: " + JSON.stringify({ held, passed }),
  );
});

test("a one-direction stop only scores the correct lane, at the painted bar", () => {
  const g = junction(1, { 0: { from: [1] } });
  assert.equal(g.controls.items.length, 1);
  const c = g.controls.items[0],
    t = () => classTrip(0, [50, 50], 100);
  function ride(x, points) {
    const trip = t();
    for (const z of points) checkStop(trip, 0.15, x, z, true, 6, g);
    return trip.violations;
  }
  assert.equal(ride(-1, [c.z - 6, c.z - 2, c.z + 1]), 1);
  assert.equal(ride(1, [c.z - 6, c.z - 2, c.z + 1]), 0);
  assert.equal(ride(1, [c.z + 6, c.z + 2, c.z - 1]), 0);
  const trip = t();
  checkStop(trip, 0.1, -1, c.z - 6, true, 6, g);
  checkStop(trip, 0.1, -1, c.z - 1, true, 2, g);
  for (let i = 0; i < 8; i++) checkStop(trip, 0.1, -1, c.z - 1, true, 0, g);
  checkStop(trip, 0.1, -1, c.z + 1, true, 4, g);
  assert.equal(trip.violations, 0);
});

test("campus sign supports and bus platforms clear mapped vehicle lanes", () => {
  const a = JSON.parse(
    fs.readFileSync(new URL("../public/data/area.json", import.meta.url)),
  );
  const g = new StreetNetwork({
    ...a,
    nodes: a.nodes.map(([x, z, c]) => [x / 10, z / 10, c]),
    trafficRules: rules,
  });
  assert.equal(Object.keys(poses.supports).length, g.controls.items.length);
  for (const c of g.controls.items)
    assert.ok(Object.hasOwn(poses.supports, c.id));
  for (const p of [...Object.values(poses.supports), ...poses.platforms]) {
    assert.ok(p, "every approach has a roadside post");
    for (const { e, d } of g.nearby(p[0], p[1], 19))
      if (e.kind) assert.ok(d > e.halfWidth + 0.43, "post in travel lane " + p);
  }
});

test("a divided intersection shares its phase and has no stop bar across its median", () => {
  const g = new StreetNetwork({
    nodes: [
      [0, 0, 2],
      [0, 16, 2],
      [0, -70],
      [0, 90],
      [-70, 0],
      [70, 0],
      [-70, 16],
      [70, 16],
    ],
    ways: [
      [2, 7, 8, 2, 0, 1, 3],
      [2, 7, 8, 4, 0, 5],
      [2, 7, 8, 6, 1, 7],
    ],
  });
  const median = g.out[0].find((edge) => edge.b === 1);
  assert.equal(median.control, undefined);
  assert.equal(median.reverse.control, undefined);
  const south = g.out[2][0].control,
    north = g.out[3][0].control;
  const crossing = g.out[4][0];
  for (let time = 0; time < 32; time++) {
    assert.equal(signalAspect(south, time), signalAspect(north, time));
    assert.equal(
      signalAspect(crossing.walkSignal, time),
      signalAspect(crossing.control, time),
    );
    if (signalAspect(crossing.walkSignal, time) === "green")
      assert.equal(signalAspect(north, time), "red");
  }
});
