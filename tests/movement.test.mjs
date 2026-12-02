import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { Simulator } from "../src/simulator.js";

function walker() {
  return Object.assign(Object.create(Simulator.prototype), {
    walking: true,
    player: new Vector3(),
    yaw: 0,
    pitch: 0,
    avatarYaw: 0,
    visualYaw: 0,
    footVX: 0,
    footVZ: 0,
    chaseArm: 1,
    chaseHead: 1.54,
    stick: { x: 0, z: 0 },
    keys: new Set(),
    activity: { localBody: {} },
    camera: new PerspectiveCamera(),
    campus: { onField: () => false, walkHeight: () => 0, blocked: () => false },
    avatar: { pose() {} },
    invalidate() {},
    advance(dx, dz) {
      this.player.x += dx;
      this.player.z += dz;
    },
  });
}

test("walking, turning, and releasing travel the same distance at 30 and 120 Hz", () => {
  function path(hz) {
    const sim = walker();
    for (const keys of [["w"], ["d", "shift"], []]) {
      sim.keys = new Set(keys);
      for (let i = 0; i < hz / 2; i++) sim.updateMovement(1 / hz);
    }
    assert.equal(sim.footVX, 0);
    assert.equal(sim.footVZ, 0);
    assert.ok(sim.player.x > 4 && sim.player.z < -2);
    return sim.player;
  }
  assert.ok(path(30).distanceTo(path(120)) < 0.004);
});

test("the chase camera retracts at a wall and eases back without clipping", () => {
  const sim = walker();
  sim.campus.blocked = (_x, z) => z >= 2;
  sim.updateChase(1 / 60);
  const near = sim.camera.position.z;
  assert.ok(near < 2);
  sim.campus.blocked = () => false;
  sim.updateChase(1 / 60);
  assert.ok(sim.camera.position.z > near && sim.camera.position.z < 3);
  for (let i = 0; i < 90; i++) sim.updateChase(1 / 60);
  assert.ok(sim.camera.position.z > 5.39);
});

test("a scooter eases into steering and centers its handlebars after release", () => {
  const s = walker();
  Object.assign(s, {
    paveX: 0,
    paveZ: 0,
    onPavement: true,
    steering: 0,
    scooterSpeed: 0,
  });
  s.ride(1 / 60, 1, 0, 0, 0);
  assert.ok(s.steering < 0 && s.steering > -0.35);
  for (let i = 0; i < 60; i++) s.ride(1 / 60, 1, 0, 0, 0);
  assert.ok(s.steering < -0.99);
  for (let i = 0; i < 60; i++) s.ride(1 / 60, 0, 0, 0, 0);
  assert.equal(s.steering, 0);
  assert.equal(s.scooterSpeed, 0);
});

test("a measured overhang retracts the camera while the walkway stays open", async () => {
  const { cameraObstructions } = await import("../src/structures.js");
  const index = cameraObstructions();
  index.add(
    new Vector3(-4, 2, -2),
    new Vector3(4, 2, -2),
    new Vector3(0, 2, 7),
  );
  const sim = walker();
  sim.pitch = 0.6;
  sim.campus.cameraArm = index.arm;
  sim.updateChase();
  assert.ok(sim.camera.position.y < 2);
  sim.player.x = 10;
  sim.updateChase();
  assert.equal(sim.chaseArm, 1);
});

test("multiplayer guests simulate traffic around their own player and keep it after disconnect", () => {
  const sim = walker();
  const local = sim.activity.localBody, pedestrian = { id: 17 };
  let step, cleared = false;
  sim.activity.actors = [pedestrian];
  sim.activity.settings = { speed: 1.5 };
  sim.activity.simulate = (...args) => { step = args; };
  sim.activityEnabled = true;
  sim.room = { role: "guest" };
  sim.shared = { update(dt) { cleared = dt === 0; return [{ x: 1200, z: 900 }]; } };
  sim.simulate(0.1);
  assert.ok(Math.abs(step[0] - .15) < 1e-8);
  assert.deepEqual(step[5], [local]);
  sim.leaveRoom();
  assert.ok(cleared);
  assert.equal(sim.activity.actors[0], pedestrian);
});

test("a spectator host resolves a side ram between guests using their latest network positions", () => {
  const sim = walker();
  const attacker = { id: "maroon", pose: [0, 0, -Math.PI / 2, 1] };
  const opponent = { id: "gold", pose: [1, 0, 0, 1] };
  const struck = [];
  sim.shared = { people: new Map() };
  sim.room = {
    id: "spectator",
    members: new Map([[attacker.id, attacker], [opponent.id, opponent]]),
    pushPlayer(id, force) {
      if (force[2] < 5.9) return false;
      struck.push(id);
      return true;
    },
  };
  const hit = { person: opponent.id, vx: 13, vz: 0 };
  sim.remoteContact(attacker, hit);
  assert.deepEqual(struck, [opponent.id]);
  opponent.pose[0] = 50;
  sim.remoteContact(attacker, hit);
  sim.remoteContact(attacker, { ...hit, person: attacker.id });
  assert.deepEqual(struck, [opponent.id]);
});
