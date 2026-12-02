import * as T from "three";
import { grip, studentPose } from "./students.js";

const { clamp, lerp, smoothstep } = T.MathUtils;
const pelvisInverse = new T.Matrix4(),
  chestInverse = new T.Matrix4();
const ankle = new T.Vector3(),
  flat = new T.Quaternion();
const footRotation = new T.Euler(),
  supportRotation = new T.Quaternion();
const tau = Math.PI * 2;

// The ankle solves in pelvis space. Flatten the shoe in deck/ground space,
// including during lateral weight shifts and when the rear foot turns out.
function plant(bones, i, x, y, z, toeAngle) {
  const hip = bones.thigh[i],
    knee = bones.shin[i],
    shoe = bones.foot[i];
  ankle.set(x, y, z).applyMatrix4(pelvisInverse).sub(hip.position);
  const down = Math.hypot(ankle.x, ankle.y),
    forward = ankle.z;
  const thigh = 0.443,
    calf = 0.356;
  const bend = Math.acos(
    clamp(
      (down * down + forward * forward - thigh * thigh - calf * calf) /
        (2 * thigh * calf),
      -1,
      1,
    ),
  );
  knee.rotation.set(bend, 0, 0);
  hip.rotation.set(
    -Math.atan2(forward, down) -
      Math.atan2(calf * Math.sin(bend), thigh + calf * Math.cos(bend)),
    0,
    Math.atan2(ankle.x, -ankle.y),
    "ZXY",
  );
  flat.setFromEuler(footRotation.set(0, toeAngle, 0));
  shoe.quaternion
    .copy(bones.torso[0].quaternion)
    .multiply(hip.quaternion)
    .multiply(knee.quaternion)
    .invert()
    .multiply(flat);
}

export const kickDuration = 540;
export const kickContact = 0.46;

export class PlayerMotion {
  constructor(rig) {
    this.rig = rig;
    this.phase = this.speed = this.run = this.weight = 0;
    this.bank = this.steer = this.load = this.wheel = 0;
    this.previousRide = undefined;
    this.previousSpeed = 0;
    this.transition = 1;
    this.joints = Object.values(rig.bones).flat();
    this.from = this.joints.map(() => ({
      p: new T.Vector3(),
      q: new T.Quaternion(),
    }));
  }

  update(dt, travel, riding, steer, fall, kick, scooterSpeed) {
    const { rig } = this,
      b = rig.bones,
      t = b.torso[0],
      chest = b.chest[0],
      head = b.head[0];
    // An explicit placement (character picker or fast travel) starts in its resting pose.
    const snap = dt === undefined,
      step = snap ? 0 : Math.min(Math.max(dt, 0), 0.3);
    const ease = (rate) => (snap ? 1 : -Math.expm1(-rate * step));
    const speed = step > 0 ? travel / step : 0;
    if (
      !snap &&
      !fall &&
      this.previousRide !== undefined &&
      riding !== this.previousRide
    ) {
      this.joints.forEach((joint, i) => {
        this.from[i].p.copy(joint.position);
        this.from[i].q.copy(joint.quaternion);
      });
      this.transition = 0;
    }
    if (snap || fall) this.transition = 1;
    const rideSpeed = scooterSpeed ?? speed;
    const acceleration =
      riding && this.previousRide && step > 0
        ? (rideSpeed - this.previousSpeed) / step
        : 0;
    this.previousRide = riding;
    this.previousSpeed = rideSpeed;
    // A low-refresh frame can cover an entire foot contact. Integrate the
    // cadence in small steps while evaluating the expensive rig only once.
    const steps = Math.max(1, Math.ceil(step * 120)),
      h = step / steps;
    const speedBlend = snap ? 1 : -Math.expm1(-12 * h);
    const weightBlend = snap ? 1 : -Math.expm1(-16 * h);
    const runBlend = snap ? 1 : -Math.expm1(-10 * h);
    for (let i = 0; i < steps; i++) {
      this.speed = lerp(this.speed, riding || fall ? 0 : speed, speedBlend);
      this.weight = lerp(
        this.weight,
        smoothstep(this.speed, 0.06, 1.8),
        weightBlend,
      );
      this.run = lerp(this.run, smoothstep(this.speed, 4.5, 9), runBlend);
      this.phase =
        (this.phase +
          tau *
            h *
            this.weight *
            (0.75 + 0.72 * smoothstep(this.speed, 0, 5) + 0.56 * this.run)) %
        tau;
    }
    this.steer = lerp(
      this.steer,
      riding
        ? -steer * (0.46 - 0.28 * smoothstep(Math.abs(rideSpeed), 0, 14))
        : 0,
      ease(14),
    );
    this.bank = lerp(
      this.bank,
      riding ? steer * 0.19 * smoothstep(Math.abs(rideSpeed), 0.4, 9) : 0,
      ease(8),
    );
    this.load = lerp(
      this.load,
      riding ? clamp(acceleration / 11, -1, 1) : 0,
      ease(7),
    );
    if (riding)
      this.wheel = (this.wheel + (Math.sign(rideSpeed) * travel) / 0.122) % tau;

    // Reset non-sagittal joint channels left over from the previous action.
    for (const key of ["thigh", "shin", "foot"])
      for (const joint of b[key]) joint.rotation.set(0, 0, 0, "ZXY");
    chest.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    if (riding && !fall) {
      const crouch = smoothstep(Math.abs(rideSpeed), 0, 14);
      t.position.set(
        -0.13 * this.bank,
        0.14 - 0.045 * crouch - 0.027 * Math.abs(this.load),
        -0.047 + 0.028 * this.load,
      );
      t.rotation.set(0.045 + 0.035 * this.load, 0, 0);
      chest.rotation.set(
        0.075 + 0.09 * crouch + 0.075 * this.load,
        0.23 * this.steer,
        0.22 * this.bank,
      );
      head.rotation.set(
        -0.75 * chest.rotation.x,
        0.32 * this.steer,
        -0.57 * this.bank,
      );
      t.updateMatrix();
      chest.updateMatrix();
      pelvisInverse.copy(t.matrix).invert();
      chestInverse.multiplyMatrices(t.matrix, chest.matrix).invert();
      for (let i = 0; i < 2; i++) {
        const side = i * 2 - 1;
        b.thigh[i].position.x = side * 0.092;
        plant(
          b,
          i,
          side * 0.036,
          0.278,
          side * 0.148 - 0.04,
          side < 0 ? -0.2 : 0.035,
        );
        grip(b.upperArm[i], b.forearm[i], side, chestInverse, this.steer);
      }
    } else {
      const active = kick > 0 && !fall;
      const gather = active
        ? smoothstep(kick, 0, 0.27) * (1 - smoothstep(kick, 0.74, 1))
        : 0;
      const strike = active
        ? smoothstep(kick, 0.25, kickContact) *
          (1 - smoothstep(kick, 0.52, 0.8))
        : 0;
      const balance = active
        ? smoothstep(kick, 0, 0.22) * (1 - smoothstep(kick, 0.78, 1))
        : 0;
      studentPose(
        rig,
        this.phase,
        this.weight * (1 - balance),
        false,
        0,
        0,
        fall?.tuck || 0,
        this.run,
      );
      if (!fall) {
        const swing = Math.sin(this.phase) * this.weight * (1 - balance);
        chest.rotation.set(
          0.04 * this.weight + 0.15 * this.run - 0.18 * strike,
          -0.13 * swing - 0.28 * gather + 0.39 * strike,
          0.035 * swing + 0.1 * balance,
        );
        head.rotation.set(
          -0.72 * chest.rotation.x,
          -0.7 * chest.rotation.y,
          -0.68 * chest.rotation.z,
        );
        if (balance > 0) {
          t.position.x -= 0.065 * balance;
          t.position.y -= 0.053 * gather;
          t.position.z -= 0.042 * gather;
          t.updateMatrix();
          pelvisInverse.copy(t.matrix).invert();
          const support = b.thigh[0],
            shin = b.shin[0],
            shoe = b.foot[0];
          // Enter and leave the planted support stance from the current gait.
          support.updateMatrix();
          shin.updateMatrix();
          shoe.updateMatrix();
          ankle.setFromMatrixPosition(
            chestInverse
              .copy(t.matrix)
              .multiply(support.matrix)
              .multiply(shin.matrix)
              .multiply(shoe.matrix),
          );
          supportRotation.copy(shoe.quaternion);
          plant(
            b,
            0,
            lerp(ankle.x, -0.094, balance),
            lerp(ankle.y, 0.065, balance),
            lerp(ankle.z, 0, balance),
            -0.13 * balance,
          );
          shoe.quaternion.slerp(supportRotation, 1 - balance);
          b.thigh[1].rotation.x -= 1.02 * gather + 0.43 * strike;
          b.shin[1].rotation.x += 1.64 * gather - 1.62 * strike;
          b.foot[1].rotation.x -= 0.22 * gather;
          b.upperArm[0].rotation.x -= 0.58 * gather;
          b.upperArm[1].rotation.x += 0.48 * strike;
          b.upperArm[1].rotation.z += 0.46 * balance;
          b.forearm[0].rotation.x -= 0.52 * balance;
        }
      }
    }
    if (this.transition < 1) {
      this.transition = Math.min(1, this.transition + step / 0.27);
      const u = smoothstep(this.transition, 0, 1);
      this.joints.forEach((joint, i) => {
        joint.position.lerp(this.from[i].p, 1 - u);
        joint.quaternion.slerp(this.from[i].q, 1 - u);
      });
    }
    rig.root.updateMatrixWorld(true);
    return (
      this.transition < 1 ||
      (!riding && speed < 0.05 && (this.weight > 0.002 || this.run > 0.002)) ||
      (riding && Math.abs(this.load) > 0.008)
    );
  }
}
