import test from "node:test";
import assert from "node:assert/strict";
import { RaceHost, challengeRange } from "../src/scooter-race.js";

function campus() {
  const players = new Map(
    ["A", "B", "C"].map((id, i) => [id, { available: true, pose: [i * 2, 0] }]),
  );
  const events = [];
  let now = 1000;
  const host = new RaceHost(
    (id) => players.get(id),
    (id, msg) => events.push({ id, ...msg }),
    () => 3,
    () => [100, 200],
    () => now,
  );
  const action = (id, action, other, token = "test-race") =>
    host.action(id, { action, other, token });
  const advance = (ms) => {
    now += ms;
    host.tick();
  };
  return { players, events, host, action, advance };
}

test("a near invitation reserves only the two riders and needs the recipient's acceptance", () => {
  const { action, events, host, players } = campus();
  players.get("B").pose[0] = challengeRange + 1;
  action("A", "invite", "B");
  assert.equal(host.byRider.size, 0);
  players.get("B").pose[0] = 1;
  players.get("B").available = false;
  action("A", "invite", "B");
  assert.equal(host.byRider.size, 0);
  players.get("B").available = true;
  action("A", "invite", "B");
  action("C", "invite", "B", "other-race");
  action("A", "accept");
  action("C", "accept");
  action("B", "accept", undefined, "old-token");
  assert.equal(host.byRider.get("A").phase, "invite");
  assert.equal(host.byRider.has("C"), false);
  action("B", "leave");
  assert.equal(host.byRider.size, 0);
  assert.equal(
    events.some((e) => e.phase === "prepare"),
    false,
  );
});

test("both riders must be ready before a shared start, and the host validates one winner", () => {
  const { action, events, advance, players, host } = campus();
  action("A", "invite", "B");
  action("B", "accept");
  const plans = events.filter((e) => e.phase === "prepare");
  assert.deepEqual(
    plans.map((e) => [e.course, e.lane, e.finish]),
    [
      [3, 0, [100, 200]],
      [3, 1, [100, 200]],
    ],
  );
  action("A", "ready");
  action("A", "ready");
  assert.ok(!events.some((e) => e.phase === "go"));
  action("B", "ready");
  const starts = events.filter((e) => e.phase === "go");
  assert.equal(starts.length, 2);
  assert.equal(starts[0].go, starts[1].go);
  players.get("B").pose = [100, 200];
  action("B", "finish");
  assert.equal(host.byRider.size, 2);
  advance(3600);
  action("A", "finish");
  assert.equal(host.byRider.size, 2);
  action("B", "finish");
  action("A", "finish");
  action("B", "finish");
  assert.deepEqual(
    events.filter((e) => e.phase === "end").map((e) => e.winner),
    ["B", "B"],
  );
  assert.equal(host.byRider.size, 0);
});

test("departure, expired invites and missing readiness release both riders", () => {
  for (const scenario of [
    "expired",
    "departed",
    "loading-timeout",
    "forfeit",
  ]) {
    const { host, action, advance, events } = campus();
    action("A", "invite", "B");
    if (scenario === "expired") advance(21000);
    if (scenario === "departed") host.leave("A");
    if (scenario === "loading-timeout") {
      action("B", "accept");
      action("A", "ready");
      advance(46000);
    }
    if (scenario === "forfeit") {
      action("B", "accept");
      action("A", "ready");
      action("B", "ready");
      action("B", "leave");
    }
    assert.equal(host.byRider.size, 0, scenario);
    assert.equal(
      events.at(-1).winner || null,
      scenario === "forfeit" ? "A" : null,
    );
  }
});

test("a wall blocks an invitation, and leaving range before accept cancels it", () => {
  const { host, action, events, players } = campus();
  host.blocked = () => true;
  action("A", "invite", "B");
  assert.equal(host.byRider.size, 0);
  host.blocked = () => false;
  action("A", "invite", "B");
  players.get("B").pose = [200, 400];
  action("B", "accept");
  assert.equal(host.byRider.size, 0);
  assert.ok(!events.some((e) => e.phase === "prepare"));
});
