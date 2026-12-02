import assert from "node:assert/strict";
import { test } from "node:test";
import { launch, resolveImpact, stepFall, fallPose } from "../src/impact.js";

test("moderate side impacts topple NPCs while the player can brace; hard impacts still drop the player", () => {
  const car = { x: -2, z: 0, mode: 1, yaw: Math.PI / 2 };
  const person = (playerControlled) => ({
    x: 0,
    z: 0,
    mode: 2,
    yaw: 0,
    playerControlled,
  });
  assert.equal(resolveImpact(car, person(false), 3.5, 0).second, true);
  assert.equal(resolveImpact(car, person(true), 3.5, 0).second, false);
  const player = person(true);
  assert.equal(resolveImpact(car, player, 10, 0).second, true);
  assert.ok(player.flight.vx > 0);
  const glance = resolveImpact(car, person(false), 0, 10);
  assert.ok(glance.closing < 1e-9);
  assert.equal(glance.second, false);
});

test("a hard fall carries momentum, slides along a wall and settles into recovery", () => {
  const npc = { x: 0, z: 0, yaw: 0, mode: 2 };
  assert.ok(launch(npc, 5, 3, 10, 0.65));
  let apex = 0,
    touched = false,
    slideSpeed = Infinity;
  for (let i = 0; npc.flight && i < 180; i++) {
    stepFall(npc, 1 / 90, (x) => x > 0.7);
    assert.ok(npc.x <= 0.7);
    if (!npc.flight) break;
    apex = Math.max(apex, npc.flight.height);
    if (npc.flight.grounded) {
      assert.equal(npc.flight.height, 0);
      assert.ok(Math.abs(npc.flight.vz) <= slideSpeed);
      slideSpeed = Math.abs(npc.flight.vz);
      touched = true;
    }
  }
  assert.ok(apex > 0.55 && touched && npc.z > 1);
  assert.equal(npc.flight, null);
  const prone = fallPose(npc, 0, 0.95),
    standing = fallPose(npc, 0, 0.05);
  assert.ok(Math.abs(prone.roll) > Math.abs(standing.roll));
});
