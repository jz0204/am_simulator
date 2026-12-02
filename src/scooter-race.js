// Only the public-campus host arbitrates invitations, starts and finishes.
export const challengeRange = 24;
export const raceLanes = [
  [96, -785.3],
  [98.4, -787.3],
];
export function canChallenge(a, b, blocked) {
  if (!a || !b) return false;
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const distance = Math.hypot(dx, dz);
  if (distance > challengeRange) return false;
  const steps = Math.ceil(distance / 1.5);
  for (let i = 1; i < steps; i++) {
    if (blocked?.(a[0] + (dx * i) / steps, a[1] + (dz * i) / steps))
      return false;
  }
  return true;
}
export class RaceHost {
  constructor(
    player,
    send,
    chooseCourse,
    destination,
    now = Date.now,
    blocked,
  ) {
    Object.assign(this, {
      player,
      send,
      chooseCourse,
      destination,
      now,
      blocked,
    });
    this.byRider = new Map();
  }
  near(a, b) {
    return canChallenge(a?.pose, b?.pose, this.blocked);
  }
  notify(r, phase, extra = {}) {
    const [a, b] = r.riders;
    for (const [lane, id, other] of [
      [0, a, b],
      [1, b, a],
    ])
      this.send(id, { token: r.token, phase, other, lane, ...extra });
  }
  end(r, reason, winner) {
    for (const id of r.riders) this.byRider.delete(id);
    this.notify(r, "end", { reason, winner });
  }
  leave(id) {
    const r = this.byRider.get(id);
    if (r)
      this.end(
        r,
        "Opponent left",
        r.phase === "running" ? r.riders.find((p) => p !== id) : null,
      );
  }
  tick() {
    for (const [id, r] of this.byRider)
      if (id === r.riders[0] && this.now() >= r.expires)
        this.end(
          r,
          r.phase === "invite" ? "Challenge expired" : "Race timed out",
        );
  }
  action(id, msg) {
    if (
      !msg ||
      typeof msg.token !== "string" ||
      !/^[A-Za-z0-9-]{8,48}$/.test(msg.token)
    )
      return;
    const now = this.now(),
      player = this.player(id);
    if (!player) return;
    const r = this.byRider.get(id);
    if (msg.action === "invite") {
      if (r?.token === msg.token && r.riders[0] === id) return;
      const other = this.player(msg.other);
      if (
        r ||
        id === msg.other ||
        !player.available ||
        !other?.available ||
        this.byRider.has(msg.other) ||
        !this.near(player, other)
      ) {
        this.send(id, {
          token: msg.token,
          phase: "end",
          reason: "Rider unavailable",
        });
        return;
      }
      const race = {
        token: msg.token,
        riders: [id, msg.other],
        phase: "invite",
        expires: now + 20000,
      };
      this.byRider.set(id, race);
      this.byRider.set(msg.other, race);
      this.notify(race, "invite");
      return;
    }
    if (!r || msg.token !== r.token) return;
    if (now >= r.expires) {
      this.tick();
      return;
    }
    const other = r.riders.find((p) => p !== id);
    if (msg.action === "leave") {
      this.end(
        r,
        r.phase === "invite" ? "Challenge closed" : "Race forfeited",
        r.phase === "running" ? other : null,
      );
    } else if (
      msg.action === "accept" &&
      r.phase === "invite" &&
      id === r.riders[1]
    ) {
      if (
        !player.available ||
        !this.player(other)?.available ||
        !this.near(player, this.player(other))
      ) {
        this.end(r, "Rider out of range");
        return;
      }
      r.phase = "loading";
      r.expires = now + 45000;
      r.course = this.chooseCourse();
      r.finish = this.destination(r.course);
      r.ready = new Set();
      this.notify(r, "prepare", { course: r.course, finish: r.finish });
    } else if (msg.action === "ready" && r.phase === "loading") {
      r.ready.add(id);
      if (r.ready.size === 2) {
        r.phase = "running";
        r.go = now + 3500;
        r.expires = now + 600000;
        this.notify(r, "go", { go: r.go });
      }
    } else if (
      msg.action === "finish" &&
      r.phase === "running" &&
      now >= r.go
    ) {
      const [x, z] = r.finish;
      if (Math.hypot(x - player.pose[0], z - player.pose[1]) <= 4.6)
        this.end(r, "First to class", id);
    }
  }
}
