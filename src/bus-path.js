// Smooth the survey's polylines over the length of a wheelbase. The centre,
// heading and lane offset all follow the same bend through an intersection.
function linePoint(route, distance) {
  distance = (distance + route.length) % route.length;
  let lo = 0,
    hi = route.line.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (route.cumulative[mid] <= distance) lo = mid;
    else hi = mid;
  }
  const a = route.line[lo],
    b = route.line[lo + 1];
  const f =
    (distance - route.cumulative[lo]) /
    (route.cumulative[lo + 1] - route.cumulative[lo] || 1);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

export function buildBusLane(route) {
  const count = Math.max(8, Math.ceil(route.length / 1.5)),
    samples = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const distance = (route.length * i) / count;
    const a = linePoint(route, distance - 3),
      b = linePoint(route, distance + 3);
    const c = linePoint(route, distance);
    let dx = b[0] - a[0],
      dz = b[1] - a[1];
    if (Math.hypot(dx, dz) < 0.01) {
      dx = b[0] - c[0];
      dz = b[1] - c[1];
    }
    const length = Math.hypot(dx, dz) || 1;
    dx /= length;
    dz /= length;
    samples[4 * i] = (a[0] + 2 * c[0] + b[0]) * 0.25 - dz * 1.9;
    samples[4 * i + 1] = (a[1] + 2 * c[1] + b[1]) * 0.25 + dx * 1.9;
    samples[4 * i + 2] = dx;
    samples[4 * i + 3] = dz;
  }
  return samples;
}
export function busPose(route, distance, offset = 0) {
  const lane = route.busLane,
    count = lane.length / 4;
  const t = (distance / route.length) * count,
    i = Math.floor(t),
    f = t - i;
  const a = (i % count) * 4,
    b = ((i + 1) % count) * 4;
  const yaw = Math.atan2(
    lane[a + 2] + (lane[b + 2] - lane[a + 2]) * f,
    lane[a + 3] + (lane[b + 3] - lane[a + 3]) * f,
  );
  return {
    x: lane[a] + (lane[b] - lane[a]) * f - Math.cos(yaw) * offset,
    z: lane[a + 1] + (lane[b + 1] - lane[a + 1]) * f + Math.sin(yaw) * offset,
    mode: 8,
    yaw,
  };
}
