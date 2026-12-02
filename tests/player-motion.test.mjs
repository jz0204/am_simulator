import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { PlayerMotion, kickContact } from "../src/player-motion.js";
import { studentRig } from "../src/students.js";

test("steering, braking and leaning preserve palm and ankle contacts", () => {
  const rig = studentRig(true),
    m = new PlayerMotion(rig);
  for (let j = 0; j < 140; j++) {
    const speed = Math.min(j * 0.24, 16) - Math.max(0, j - 85) * 0.21,
      steer = Math.sin(j * 0.06);
    m.update(1 / 60, speed / 60, true, steer, null, 0, speed);
    for (let i = 0; i < 2; i++) {
      const side = 2 * i - 1;
      const palm = rig.bones.forearm[i].localToWorld(
        new Vector3(0, -0.251, 0.022),
      );
      const grip = new Vector3(side * 0.188, 0, -0.053)
        .applyAxisAngle(new Vector3(0, 1, 0), m.steer)
        .add(new Vector3(0, 1.19, 0.3));
      assert.ok(palm.distanceTo(grip) < 0.003);
      const ankle = rig.bones.foot[i].getWorldPosition(new Vector3());
      assert.ok(
        ankle.distanceTo(
          new Vector3(side * 0.036, 0.278, side * 0.148 - 0.04),
        ) < 0.002,
      );
    }
  }
});
test("kick chambers, reaches forward from a planted foot and recovers to rest", () => {
  const rig = studentRig(true),
    m = new PlayerMotion(rig);
  function frame(progress) {
    m.update(1 / 60, 0, false, 0, null, progress, 0);
    return rig.bones.foot.map((j) => j.getWorldPosition(new Vector3()));
  }
  const start = frame(0),
    chamber = frame(0.25),
    strike = frame(kickContact),
    end = frame(1);
  assert.ok(strike[1].z - chamber[1].z > 0.35);
  assert.ok(strike[1].z - start[1].z > 0.68);
  assert.ok(Math.abs(strike[0].y - 0.065) < 0.002);
  assert.ok(start[1].distanceTo(end[1]) < 0.001);
});
test("sprint cadence is frame-rate independent and eases back to rest", () => {
  const modes = [30, 60, 120].map((fps) => {
    const m = new PlayerMotion(studentRig(true));
    for (let i = 0; i < 2 * fps; i++)
      m.update(1 / fps, 10.5 / fps, false, 0, null, 0, 0);
    const phase = m.phase;
    assert.ok(m.run > 0.99);
    m.update(1 / fps, 0, false, 0, null, 0, 0);
    assert.ok(m.weight > 0.9);
    for (let i = 0; i < fps; i++) m.update(1 / fps, 0, false, 0, null, 0, 0);
    assert.ok(m.weight < 0.002);
    return phase;
  });
  assert.ok(Math.max(...modes) - Math.min(...modes) < 0.22);
});
