import assert from "node:assert/strict";
import test from "node:test";
import { RemoteMotion } from "../src/remote-motion.js";

test("multiple riders advance between uneven network updates, stop exactly and ignore stale packets", () => {
  for (const interval of [125, 700]) {
    const frames = Array.from({length: 12}, (_, i) => new RemoteMotion());
    const out = frames.map(() => ({}));
    let next = 0, sequence = 0, movingFrames = 0;
    const speed = 17;
    const step = 1000 / 60;
    for (let i = 0; i < 450; i++) {
      const now = i * step;
      const packet = now >= next && next < 6000;
      if (packet) {
        for (let j = 0; j < frames.length; j++) {
          const stamp = sequence * interval;
          frames[j].receive([speed * stamp / 1000, j, 0, 1], stamp, 1, now);
          frames[j].receive([-100, j, 0, 1], stamp - 1, 1, now);
        }
        sequence++;
        next = sequence * interval + [0, 50, -35, 25][sequence % 4];
      }
      for (let j = 0; j < frames.length; j++) {
        const prev = out[j].x ?? 0;
        frames[j].sample(step / 1000, out[j]);
        const dx = out[j].x - prev;
        assert.ok(dx >= -1e-8 && dx <= speed * .021 + 1e-6, String(dx));
        assert.equal(out[j].z, j);
        if (!j && !packet && dx > .01) movingFrames++;
      }
    }
    assert.ok(movingFrames > 200);
    assert.ok(Math.abs(out[0].x - (sequence-1)*interval*speed/1000) < .001);
  }
});

test("a turn crosses the short yaw arc, while fast travel resets position and cadence", () => {
  const motion = new RemoteMotion(), out = {};
  motion.receive([0,0,3.12,0], 0, 0, 0);
  motion.receive([1,0,-3.12,0,.4,.1,1,.5], 125, 0, 125);
  motion.sample(.06, out);
  assert.ok(Math.abs(out.visualYaw) > 3 && out.lean.height > 0 && out.lean.height < 1);
  assert.equal(motion.receive([2,0,0,0], 130, 1, 130), true);
  motion.sample(.01, out);
  assert.equal(out.x, 2);
  assert.equal(out.lean, null);
});

test("an idle observer wakes smoothly after a long quiet period", () => {
  const motion = new RemoteMotion(), out = {};
  motion.receive([0,0,0,0], 0, 1, 0);
  motion.sample(.1,out);
  motion.receive([.8,0,0,0], 10000, 1, 10001);
  motion.sample(.35,out);
  assert.ok(out.x > 0 && out.x < .25);
  for (let i=0;i<30;i++) motion.sample(1/60,out);
  assert.equal(out.x,.8);
});

test("scooter corners follow the recorded path without cutting through the turn", () => {
  const motion = new RemoteMotion(), out = {};
  for (const [stamp, pose] of [
    [0, [0, 0, 0, 1]], [125, [2, 0, 0, 1]], [250, [2, 2, Math.PI/2, 1]],
  ]) motion.receive(pose, stamp, 1, stamp + 25);
  let sawFirst = false, sawSecond = false;
  for (let i=0; i<30; i++) {
    motion.sample(1/60, out);
    if (out.x>0 && out.x<2) { sawFirst=true; assert.equal(out.z, 0); }
    if (out.z>0) { sawSecond=true; assert.equal(out.x, 2); }
  }
  assert.ok(sawFirst && sawSecond);
  assert.equal(out.z, 2);
});
