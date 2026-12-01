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
  };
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
    f.height += f.vy * h - 6 * h * h;
    f.vy -= 12 * h;
    if (f.height <= 0 && f.vy < 0) {
      body.flight = null;
      body.grace = 1.25;
      return;
    }
  }
}
