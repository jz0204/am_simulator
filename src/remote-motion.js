// Each rider's clock starts at zero. Only time differences from the same
// sender are used, so guests and the host need no synchronized clocks.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class RemoteMotion {
  constructor() {
    this.frames = [];
    this.cadence = 0.125;
    this.rate = 1;
    this.cursor = 0;
  }
  receive(pose, stamp, spawn, now) {
    const frames = this.frames;
    const last = frames.at(-1);
    const timed = Number.isFinite(stamp);
    if (last && timed && Number.isFinite(this.stamp) && stamp <= this.stamp) return false;
    if (last && spawn === this.spawn && pose.length === last.pose.length &&
        pose.every((v, i) => v === last.pose[i])) return false;
    const arrivalGap = last ? (now - this.arrival) / 1000 : 0;
    const elapsed = timed && Number.isFinite(this.stamp) ? (stamp - this.stamp) / 1000 : arrivalGap;
    const distance = last ? Math.hypot(pose[0] - last.pose[0], pose[1] - last.pose[1]) : 0;
    // The distance fallback also handles older clients without a spawn counter.
    const reset = !last || (spawn !== undefined && this.spawn !== undefined && spawn !== this.spawn)
      || (spawn === undefined && distance > Math.max(12, 30 * elapsed + 3));
    this.stamp = stamp;
    this.spawn = spawn;
    this.arrival = now;
    if (reset) {
      frames.length = 0;
      frames.push({ time: 0, pose: pose.slice() });
      this.cursor = 0;
      this.rate = 1;
      this.cadence = 0.125;
      return true;
    }
    const span = Math.max(0.016, elapsed, distance / 26);
    const end = last.time + span;
    // Idle poses are not transmitted. Keep the idle interval still, then
    // play the plausible travel interval when the rider starts moving again.
    if (span > Math.max(0.5, 2.5 * this.cadence)) {
      const hold = end - Math.max(this.cadence, distance / (pose[3] ? 17 : 10.5));
      if (hold > last.time) {
        if (this.cursor >= last.time) this.cursor = hold;
        frames.push({ time: hold, pose: last.pose });
      }
    }
    this.starting = this.cursor >= last.time;
    frames.push({ time: end, pose: pose.slice() });
    // A suspended observer can miss many seconds. Bound the backlog and
    // discard obsolete motion without treating the catch-up as an impact.
    if (frames.length > 32) {
      frames.splice(0, frames.length - 2);
      this.cursor = frames[0].time;
      this.rate = 1;
      return true;
    }
    if (span < 2) this.cadence += 0.25 * (clamp(arrivalGap, 0.08, 1.2) - this.cadence);
    // Keep about one packet in reserve. Change playback speed gradually so a
    // late update doesn't move the avatar in a single render frame.
    this.rate = clamp(1 + 0.22 * ((end - this.cursor) / this.cadence - 1.25), 0.85, 1.25);
    return false;
  }
  sample(dt, out) {
    const frames = this.frames;
    this.cursor = Math.min(frames.at(-1).time, this.cursor + (this.starting ? Math.min(dt, 1 / 60) : dt) * this.rate);
    this.starting = false;
    while (frames.length > 1 && frames[1].time <= this.cursor) frames.shift();
    const first = frames[0], next = frames[1];
    const a = first.pose, b = next?.pose ?? a;
    const t = next ? (this.cursor - first.time) / (next.time - first.time) : 0;
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    out.visualYaw = a[2] + angleDelta(a[2], b[2]) * t;
    if (a.length === 8 || (next && b.length === 8)) {
      const lean = out.lean ??= {};
      lean.pitch = (a[4] || 0) * (1 - t) + (b[4] || 0) * t;
      lean.roll = (a[5] || 0) * (1 - t) + (b[5] || 0) * t;
      lean.height = (a[6] || 0) * (1 - t) + (b[6] || 0) * t;
      lean.tuck = (a[7] || 0) * (1 - t) + (b[7] || 0) * t;
    } else out.lean = null;
    return Boolean(next);
  }
}
