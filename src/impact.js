import { contactNormal } from "./collisions.js";
const mass = { 1: 1450, 2: 72, 4: 96, 8: 11500 };

// Only the closing part of the relative velocity delivers a normal impulse.
// The impulse changes a lighter body's speed more, particularly across its stance.
export function resolveImpact(a, b, vx, vz) {
  const [nx, nz] = contactNormal(a, b);
  const bx = b.vx ?? Math.sin(b.yaw) * (b.speed || 0),
    bz = b.vz ?? Math.cos(b.yaw) * (b.speed || 0);
  const closing = Math.max(0, (vx - bx) * nx + (vz - bz) * nz);
  const impulse = (1.22 * closing) / (1 / mass[a.mode] + 1 / mass[b.mode]);
  const firstApproach = vx * nx + vz * nz;
  const secondApproach = -(bx * nx + bz * nz);
  const fromFirst = firstApproach >= secondApproach;
  // A powered front wheel can unbalance a walker facing either direction,
  // or a rider crossing its path. Test in world space for either contact order.
  function frontWheelHit(rider, target, direction, approach, targetApproach) {
    if (!rider.playerControlled || rider.mode !== 4 || approach <= 1)
      return false;
    const forward =
      direction * (nx * Math.sin(rider.yaw) + nz * Math.cos(rider.yaw));
    if (forward <= 0.55) return false;
    if (target.mode === 2) return true;
    const side = Math.abs(
      nx * Math.cos(target.yaw) - nz * Math.sin(target.yaw),
    );
    return target.mode === 4 && side > 0.7 && approach > targetApproach;
  }
  const firstBraced = frontWheelHit(a, b, 1, firstApproach, secondApproach);
  const secondBraced = frontWheelHit(b, a, -1, secondApproach, firstApproach);
  const tumble = (body, other, sign, ux, uz, braced, struck) => {
    if ((body.proxy && !body.onImpulse) || (body.mode !== 2 && body.mode !== 4))
      return false;
    if (braced) return false;
    // A rider overtaking a pedestrian from behind can stay on the deck.
    // Use the pedestrian's facing and the actual approach, in either body order.
    if (
      body.mode === 4 &&
      other.mode === 2 &&
      -sign * (nx * Math.sin(other.yaw) + nz * Math.cos(other.yaw)) > 0.52 &&
      -sign * (nx * ux + nz * uz) > 1
    )
      return false;
    const change = impulse / mass[body.mode];
    const sideways = Math.abs(
      nx * Math.cos(body.yaw) - nz * Math.sin(body.yaw),
    );
    const strength = Math.max(
      change * (1 + 0.24 * sideways),
      struck ? closing : 0,
    );
    // Momentum carries the rider forward even when a bumper abruptly stops
    // the deck. A blow across the stance adds a small twisting moment.
    const twist = (nx * Math.cos(body.yaw) - nz * Math.sin(body.yaw)) * sign;
    const knock = body.onImpulse || ((...args) => launch(body, ...args));
    return knock(
      ux * 0.82 +
        sign *
          change *
          nx *
          (body.mode === 4 && other.mode !== 2 ? 0.46 : 0.88),
      uz * 0.82 +
        sign *
          change *
          nz *
          (body.mode === 4 && other.mode !== 2 ? 0.46 : 0.88),
      strength,
      twist,
    );
  };
  return {
    // Credit the body contributing more of the speed along the contact normal.
    fromFirst,
    first: tumble(a, b, -1, vx, vz, firstBraced, secondBraced),
    second: tumble(b, a, 1, bx, bz, secondBraced, firstBraced),
    closing,
  };
}

// Short arcade falls keep horizontal movement inside the collision world.
export function launch(body, dx, dz, speed, twist = 0) {
  if (
    !body ||
    !(body.mode === 2 || body.mode === 4) ||
    body.flight ||
    body.grace > 0 ||
    speed < (body.playerControlled ? 5.9 : 2.65)
  )
    return false;
  const n = Math.hypot(dx, dz);
  const scale = n ? Math.min(10, Math.max(n, 0.44 * speed)) / n : 0;
  body.flight = {
    vx: dx * scale,
    vz: dz * scale,
    vy: Math.min(4.8, 1.1 + 0.29 * speed),
    height: 0,
    age: 0,
    slide: 0,
  };
  body.fallAngle = n > 0.02 ? Math.atan2(dx, dz) : body.yaw;
  body.fallSpin = Math.max(-0.45, Math.min(0.45, twist * speed * 0.045));
  body.fallRate = Math.min(6.8, 2.6 + speed * 0.26);
  return true;
}
export function stepFall(body, dt, blocked) {
  const f = body.flight;
  if (!f) return;
  const steps = Math.max(1, Math.ceil(dt / 0.033));
  for (let i = 0; i < steps; i++) {
    const h = dt / steps,
      x = body.x + f.vx * h,
      z = body.z + f.vz * h;
    if (!blocked(x, z)) {
      body.x = x;
      body.z = z;
    } else if (!blocked(x, body.z)) {
      body.x = x;
      f.vz = 0;
    } else if (!blocked(body.x, z)) {
      body.z = z;
      f.vx = 0;
    } else {
      f.vx = 0;
      f.vz = 0;
    }
    f.age += h;
    if (f.grounded) {
      const friction = Math.exp(-15 * h);
      f.vx *= friction;
      f.vz *= friction;
      f.slide += h;
      if (f.slide >= 0.19 || Math.hypot(f.vx, f.vz) < 0.18) {
        body.flight = null;
        body.grace = body.playerControlled ? 1.65 : 1.1;
        return;
      }
    } else {
      f.height += f.vy * h - 4.905 * h * h;
      f.vy -= 9.81 * h;
      if (f.height <= 0 && f.vy < 0) {
        f.height = 0;
        f.vy = 0;
        f.grounded = true;
        f.vx *= 0.46;
        f.vz *= 0.46;
      }
    }
  }
}

export function fallPose(body, yaw, recovery = 0) {
  const f = body.flight;
  if (!f && recovery <= 0) return null;
  const smooth = (n) => {
    const t = Math.max(0, Math.min(1, n));
    return t * t * (3 - 2 * t);
  };
  const stand = f ? 0 : smooth((0.95 - recovery - 0.12) / 0.83);
  const rotation = f ? Math.min(1.44, f.age * (body.fallRate ?? 4)) : 1.44;
  const tilt = rotation * (1 - stand);
  const angle =
    (body.fallAngle ?? yaw) - yaw + ((body.fallSpin || 0) * rotation) / 1.44;
  const brace = f
    ? smooth(f.age / 0.14) * (f.vy > 0 ? 0.58 : 0.95)
    : (1 - stand) * 0.95;
  return {
    pitch: Math.cos(angle) * tilt,
    roll: -Math.sin(angle) * tilt,
    tuck: brace,
    height: f?.height || 0,
  };
}
