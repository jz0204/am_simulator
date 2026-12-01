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
  const tumble = (body, sign, ux, uz) => {
    if (body.proxy || (body.mode !== 2 && body.mode !== 4)) return false;
    const change = impulse / mass[body.mode];
    const sideways = Math.abs(
      nx * Math.cos(body.yaw) - nz * Math.sin(body.yaw),
    );
    const strength = change * (1 + 0.24 * sideways);
    return launch(
      body,
      ux * 0.32 + sign * change * nx,
      uz * 0.32 + sign * change * nz,
      strength,
    );
  };
  return {
    first: tumble(a, -1, vx, vz),
    second: tumble(b, 1, bx, bz),
    closing,
  };
}

// Short arcade falls keep horizontal movement inside the collision world.
export function launch(body, dx, dz, speed) {
  if (
    !body ||
    !(body.mode === 2 || body.mode === 4) ||
    body.flight ||
    body.grace > 0 ||
    speed < 3.3
  )
    return false;
  const n = Math.hypot(dx, dz) || 1,
    power = Math.min(6.8, speed * 0.56);
  body.flight = {
    vx: (power * dx) / n,
    vz: (power * dz) / n,
    vy: Math.min(5, 2.4 + speed * 0.23),
    height: 0,
    age: 0,
  };
  body.fallAngle = Math.atan2(dx, dz);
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
    } else {
      f.vx = 0;
      f.vz = 0;
    }
    f.age += h;
    f.height += f.vy * h - 6 * h * h;
    f.vy -= 12 * h;
    if (f.height <= 0 && f.vy < 0) {
      body.flight = null;
      body.grace = 1.25;
      return;
    }
  }
}

export function fallPose(body, yaw, recovery = 0) {
  const f = body.flight;
  if (!f && recovery <= 0) return null;
  const blend = f ? Math.min(1, f.age / 0.24) : Math.min(1, recovery / 0.75);
  const eased = blend * blend * (3 - 2 * blend);
  const angle = (body.fallAngle ?? yaw) - yaw;
  return {
    pitch: Math.cos(angle) * 1.23 * eased,
    roll: -Math.sin(angle) * 1.23 * eased,
    tuck: eased,
    height: f?.height || 0,
  };
}
