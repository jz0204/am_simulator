import sidewalkMask from "./class-sidewalks.json" with { type: "json" };
import routes from "./class-routes.json" with { type: "json" };

const [west, north, maskWidth, maskHeight, packed] = sidewalkMask;
const sidewalkBits = atob(packed);
export function missionSidewalk(x, z) {
  const col = Math.floor(x - west),
    row = Math.floor(z - north);
  if (col < 0 || row < 0 || col >= maskWidth || row >= maskHeight) return false;
  const index = row * maskWidth + col;
  return Boolean(sidewalkBits.charCodeAt(index >> 3) & (1 << (index & 7)));
}

// Endpoints use published classroom assignments. The bell combines archived
// sections into a fictional day; its countdown is scaled for gameplay.
const archived = [
  ["BLOC 163", "HRBB 124", "MATH 311 → CSCE 312", "12:25 PM", "12:45 PM"],
  ["HRBB 124", "ZACH 590", "CSCE 312 lecture → lab", "2:00 PM", "2:35 PM"],
  ["ZACH 598", "BLOC 160", "CSCE 312 lab → MATH 304", "1:30 PM", "1:50 PM"],
];
const stations = [
  "Blocker Hall",
  "Bright Building",
  "Zachry Center",
  "Academic Plaza",
  "Evans Library",
];
export const classes = routes.map(
  ({ origin, destination }, i) =>
    archived[i] ?? [
      stations[origin],
      stations[destination],
      "Campus transfer",
      null,
      null,
    ],
);
export function nextTransfer(index, history, random = Math.random) {
  if (index == null) {
    // Draw a fresh route, while changing the starting station when possible.
    const recent = history.slice(-Math.min(8, history.length));
    const previous = routes[history.at(-1)]?.origin;
    const choices = routes
      .map((_, i) => i)
      .filter((i) => routes[i].origin !== previous && !recent.includes(i));
    return choices[Math.floor(random() * choices.length)];
  }
  const candidates = routes
    .map((route, i) => ({ route, i }))
    .filter(({ route }) => route.origin === routes[index].destination);
  const oldest = Math.min(...candidates.map(({ i }) => history.lastIndexOf(i)));
  const choices = candidates.filter(
    ({ i }) => history.lastIndexOf(i) === oldest,
  );
  return choices[Math.floor(random() * choices.length)].i;
}
export function classTrip(index) {
  const points = routes[index].points,
    length = [0, 0, 0];
  points
    .slice(1)
    .forEach(
      ([x, z, phase], i) =>
        (length[phase] += Math.hypot(x - points[i][0], z - points[i][1])),
    );
  const distanceLeft = new Array(points.length).fill(0);
  for (let i = points.length - 2; i >= 0; i--)
    distanceLeft[i] =
      distanceLeft[i + 1] +
      Math.hypot(
        points[i][0] - points[i + 1][0],
        points[i][1] - points[i + 1][1],
      );
  const limit = Math.ceil(
    (length[0] + length[2]) / 4.0 +
      length[1] / 8.2 +
      points.filter((p) => p[3]).length * 4 +
      38,
  );
  return {
    index,
    points,
    distanceLeft,
    limit,
    remaining: limit,
    next: 1,
    stopped: 0,
    cleared: false,
    score: 100,
    status: "active",
    violations: 0,
    falls: 0,
    knocked: new Set(),
    offroad: 0,
  };
}
export function failTrip(trip, reason) {
  if (trip?.status !== "active") return;

  trip.status = "failed";
  trip.message = reason;
}
function citation(t, reason, points) {
  t.violations++;
  t.score = Math.max(0, t.score - points);
  t.citation = reason + " · −" + points;
  t.noticeTime = 3;
}
export function tickTrip(t, dt, x, z, riding, speed, sidewalk) {
  if (t.status !== "active") return;
  if ((t.remaining -= dt) <= 0) {
    t.remaining = 0;
    failTrip(t, "The class bell rang.");
    return;
  }
  t.noticeTime = Math.max(0, (t.noticeTime || 0) - dt);
  if (!riding || !sidewalk) {
    t.offroad = 0;
    t.sidewalkCited = false;
  } else if (speed > 0.6) {
    t.offroad += dt * speed;
    if (t.offroad > 1.8 && !t.sidewalkCited) {
      citation(t, "Sidewalk riding", 20);
      t.sidewalkCited = true;
    }
  }
  let point = t.points[t.next],
    d = Math.hypot(x - point[0], z - point[1]);
  if (point[3] && riding && !t.cleared) {
    if (d < 11 && speed < 0.45) t.stopped += dt;
    else t.stopped = 0;
    if (t.stopped >= 0.65) t.cleared = true;
    else {
      const prev = t.points[t.next - 1],
        dx = point[0] - prev[0],
        dz = point[1] - prev[1];
      if (
        d < 8 &&
        (x - point[0]) * dx + (z - point[1]) * dz > Math.hypot(dx, dz) * 0.35
      ) {
        citation(t, "Rolled stop", 15);
        t.cleared = true;
      } else return;
    }
  }
  // Follow bends to the corner before pointing across the next street or facade.
  const radius =
    point[3] && t.cleared ? 8 : t.next === t.points.length - 1 ? 5 : 2.5;
  if (d > radius) return;
  if (point[2] === 1) {
    if (!riding) return;
  } else if (riding) return;
  t.next++;
  t.stopped = 0;
  t.cleared = false;
  if (t.next === t.points.length) {
    t.status = "won";
    t.message = "In class before the bell";
  }
}
export function setupClassChange(sim, updateMode) {
  const el = (id) => document.getElementById(id),
    panel = el("class-hud"),
    quick = el("class-quick");
  quick.hidden = false;
  sim.onRideChange = updateMode;
  const history = [];
  let sessionViolations = 0,
    recorded = 0;
  let index = 0,
    oldSettings,
    oldEnabled,
    delay = 0,
    last = 0;

  function start() {
    const t = classTrip(index),
      p = t.points[0],
      q = t.points.find((v) => Math.hypot(v[0] - p[0], v[1] - p[1]) > 8);
    if (sim.room?.role !== "guest") {
      oldSettings ??= { ...sim.activity.settings };
      oldEnabled ??= sim.activityEnabled;
    }
    sim.activity.localBody.flight = null;
    sim.travelTo(p[0], p[1], false, { x: q[0], z: q[1] });
    updateMode();
    sim.activity.localBody.grace = 4;
    sim.trip = t;
    recorded = 0;
    history.push(index);
    quick.hidden = true;
    document.body.classList.add("class-running");
    sim.setArrival(t.points.at(-1));
    el("class-record").hidden = false;
    el("class-result").hidden = true;
    if (sim.room?.role !== "guest") {
      sim.activity.configure({ density: 1.16, madness: true, speed: 1 });
      sim.setActivity(true);
    }
    delay = 0;
    last = performance.now();
    if (el("simulation-dialog").open) el("simulation-dialog").close();
    panel.hidden = false;
    sim.canvas.focus({ preventScroll: true });
    sim.invalidate();
  }
  function restore() {
    if (oldSettings) {
      sim.activity.configure(oldSettings);
      sim.setActivity(oldEnabled);
      oldSettings = oldEnabled = null;
    }
  }
  quick.onclick = el("class-start").onclick = () => {
    index = nextTransfer(null, history);
    start();
  };
  el("result-auto").onchange = () => {
    el("class-auto").checked = el("result-auto").checked;
    delay = 0;
  };
  el("result-done").onclick = () => el("class-end").click();
  el("result-next").onclick = () => {
    index = nextTransfer(index, history);
    start();
  };
  el("class-again").onclick = quick.onclick;
  el("class-end").onclick = () => {
    sim.trip = null;
    sim.setArrival(null);
    quick.hidden = false;
    el("map-name").textContent = "Campus map";
    document.body.classList.remove("class-running");
    el("class-record").hidden = true;
    el("class-result").hidden = true;
    restore();
    panel.hidden = true;
  };
  sim.classTick = (time) => {
    const t = sim.trip;
    if (!t) return;
    const dt = Math.min(1, Math.max(0, (time - last) / 1000));
    last = time;
    if (!sim.panel && !document.hidden) {
      if (t.status === "active") {
        const p = sim.player;
        tickTrip(
          t,
          dt,
          p.x,
          p.z,
          sim.riding,
          Math.abs(sim.scooterSpeed),
          sim.riding &&
            (sim.campus.sidewalk(p.x, p.z) ?? missionSidewalk(p.x, p.z)),
        );
      } else if (
        t.status === "won" &&
        el("class-auto").checked &&
        (delay += dt) >= 8
      ) {
        index = nextTransfer(index, history);
        start();
        return;
      }
    }
    const active = t.status === "active",
      p = t.points[Math.min(t.next, t.points.length - 1)];
    const dx = p[0] - sim.player.x,
      dz = p[1] - sim.player.z;
    el("class-title").textContent =
      classes[index][0] +
      " → " +
      classes[index][1] +
      (classes[index][4] ? " · " + classes[index][4] : "");
    el("map-name").textContent = active
      ? Math.round(Math.hypot(dx, dz) + t.distanceLeft[t.next]) + " m to class"
      : "Campus map";
    el("class-clock").textContent =
      Math.ceil(t.remaining) + "s · " + t.score + "/100";
    el("class-arrow").hidden = !active;
    el("class-arrow").style.transform =
      "rotate(" + (Math.atan2(dx, -dz) + sim.yaw) + "rad)";
    el("class-hint").textContent = active
      ? (p[3] && !t.cleared && Math.hypot(dx, dz) < 32
          ? "STOP · hold still before the sign"
          : p[2] === 1
            ? sim.riding
              ? "Follow the street"
              : "Mount your scooter"
            : sim.riding
              ? "Dismount before the walk"
              : "Walk to " + (p[2] === 2 ? classes[index][1] : "the street")) +
        " · " +
        Math.round(Math.hypot(dx, dz)) +
        " m"
      : t.message +
        (t.status === "won" && el("class-auto").checked
          ? " · next bell in " + Math.max(0, 8 - Math.floor(delay)) + "s"
          : "");
    if (active && (sim.activity.localBody.flight || sim.recovery > 0))
      el("class-hint").textContent = "Getting up…";
    if (t.violations > recorded) {
      sessionViolations += t.violations - recorded;
      recorded = t.violations;
    }
    el("class-violations").textContent = String(t.violations);
    el("class-session").textContent = sessionViolations
      ? " · Session " + sessionViolations
      : "";
    if (t.status === "won") {
      if (el("class-result").hidden) {
        sim.clearInput();
        el("class-result").hidden = false;
        el("result-next").focus({ preventScroll: true });
      }
      panel.hidden = true;
      el("result-next").textContent = el("class-auto").checked
        ? "Next transfer · " + Math.max(0, 8 - Math.floor(delay)) + "s"
        : "Next transfer";
      el("result-auto").checked = el("class-auto").checked;
      el("result-route").textContent =
        classes[index][0] + " → " + classes[index][1];
      el("result-people").textContent = t.knocked.size;
      el("result-falls").textContent = t.falls;
      el("result-score").textContent = t.score + "/100";
      el("result-violations").textContent = t.violations;
      el("result-time").textContent = Math.ceil(t.limit - t.remaining) + "s";
      el("result-early").textContent = Math.floor(t.remaining) + "s";
    }
    el("class-again").hidden = active;
    el("class-notice").textContent =
      active && t.noticeTime > 0 ? t.citation : "";
    if (!active) {
      sim.setArrival(null);
      restore();
    }
  };
}
