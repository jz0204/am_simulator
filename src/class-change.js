import { fieldExit, plazaExit } from "./kyle-gate.js";
import sidewalkMask from "./class-sidewalks.json" with { type: "json" };
import { directions } from "./class-navigation.js";

const [west, north, maskWidth, maskHeight, packed] = sidewalkMask;
const sidewalkBits = atob(packed);
export function missionSidewalk(x, z) {
  const col = Math.floor(x - west),
    row = Math.floor(z - north);
  if (col < 0 || row < 0 || col >= maskWidth || row >= maskHeight) return false;
  const index = row * maskWidth + col;
  return Boolean(sidewalkBits.charCodeAt(index >> 3) & (1 << (index & 7)));
}

// Room assignments with a course code are from archived TAMU syllabi.
export const classes = [
  { room: "BLOC 163", course: "MATH 311", entrance: [-16.9, -628.7] },
  {
    room: "HRBB 124",
    course: "CSCE 312",
    bell: "12:45 PM",
    entrance: [318.6, -573.3],
  },
  {
    room: "ZACH 590",
    course: "CSCE 312 lab",
    bell: "2:35 PM",
    entrance: [126.4, -804],
  },
  { room: "Academic Building", course: "Seminar", entrance: [107.7, -223] },
  { room: "Evans Library", course: "Research workshop", entrance: [320, -346] },
  {
    room: "BLOC 160",
    course: "MATH 304",
    bell: "1:50 PM",
    entrance: [-16.9, -628.7],
  },
];
export function nextClass(x, z, history, random = Math.random) {
  const available = classes
    .map((_, i) => i)
    .filter(
      (i) =>
        Math.hypot(classes[i].entrance[0] - x, classes[i].entrance[1] - z) > 55,
    );
  const oldest = Math.min(...available.map((i) => history.lastIndexOf(i)));
  const choices = available.filter((i) => history.lastIndexOf(i) === oldest);
  return choices[Math.floor(random() * choices.length)];
}
export function classTrip(index, destination, distance) {
  const limit = Math.ceil(distance / 5.2 + 45);
  return {
    index,
    destination,
    limit,
    remaining: limit,
    status: "active",
    score: 100,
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
  if (Math.hypot(x - t.destination[0], z - t.destination[1]) <= 4.5) {
    t.status = "won";
    t.message = "In class before the bell";
  }
}

// Score the sign the player actually approaches, including on a detour.
export function checkStop(t, dt, x, z, riding, speed, graph) {
  const dx = x - (t.previousX ?? x),
    dz = z - (t.previousZ ?? z);
  t.previousX = x;
  t.previousZ = z;
  if (!riding) {
    t.stop = null;
    return;
  }
  if (t.stop && Math.hypot(x - t.stop.x, z - t.stop.z) > 14) t.stop = null;
  if (!t.stop && Math.hypot(dx, dz) > 0.001) {
    for (const { e, d } of graph.nearby(x, z, 12)) {
      if (!e.kind || d > 6) continue;
      for (const edge of [e, e.reverse]) {
        const [u, v, control] = graph.nodes[edge.b];
        const ahead = (u - x) * edge.dx + (v - z) * edge.dz;
        if (
          control === 1 &&
          dx * edge.dx + dz * edge.dz > 0.6 * Math.hypot(dx, dz) &&
          ahead > 0 &&
          Math.hypot(u - x, v - z) <= 12
        ) {
          t.stop = { x: u, z: v, dx: edge.dx, dz: edge.dz, held: 0 };
          break;
        }
      }
      if (t.stop) break;
    }
  }
  const stop = t.stop;
  if (!stop || stop.done) return;
  stop.held = speed < 0.45 ? stop.held + dt : 0;
  if (stop.held >= 0.65) stop.done = true;
  else if ((x - stop.x) * stop.dx + (z - stop.z) * stop.dz > 0.35) {
    citation(t, "Rolled stop", 15);
    stop.done = true;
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
    nextIndex,
    last = 0;

  function start() {
    if (!sim.walking) sim.switchMode();
    const { x, z } = sim.player;
    index = nextIndex ?? nextClass(x, z, history);
    const entrance = sim.safePosition(...classes[index].entrance);
    const route = directions(sim.network, entrance, sim.campus.blocked);
    const navigate = (x, z) => {
      if (!sim.campus.onField(x, z)) return route(x, z);
      const outside = route(...plazaExit);
      return {
        points: [fieldExit, plazaExit, ...outside.points],
        distance:
          Math.hypot(x - fieldExit[0], z - fieldExit[1]) + outside.distance,
        gate: true,
      };
    };
    const guide = navigate(x, z);
    const t = classTrip(index, entrance, guide.distance);
    Object.assign(t, { navigate, guide, lastX: x, lastZ: z });
    if (sim.room?.role !== "guest") {
      oldSettings ??= { ...sim.activity.settings };
      oldEnabled ??= sim.activityEnabled;
    }
    updateMode();
    sim.activity.localBody.grace = 4;
    sim.clearDroppedScooter();
    sim.trip = t;
    recorded = 0;
    history.push(index);
    quick.hidden = true;
    document.body.classList.add("class-running");
    sim.setArrival(t.destination);
    el("class-record").hidden = false;
    el("class-result").hidden = true;
    if (sim.room?.role !== "guest") {
      sim.activity.configure({ density: 1.16, madness: true, speed: 1 });
      sim.setActivity(true);
    }
    nextIndex = undefined;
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
    nextIndex = undefined;
    start();
  };
  el("result-done").onclick = () => el("class-end").click();
  el("result-next").onclick = start;
  el("class-again").onclick = quick.onclick;
  el("class-end").onclick = () => {
    sim.clearDroppedScooter();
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
    if (t.status === "active" && !sim.panel && !document.hidden) {
      const p = sim.player;
      if (Math.hypot(p.x - t.lastX, p.z - t.lastZ) >= 2.5) {
        t.guide = t.navigate(p.x, p.z);
        t.lastX = p.x;
        t.lastZ = p.z;
      }
      checkStop(
        t,
        dt,
        p.x,
        p.z,
        sim.riding,
        Math.abs(sim.scooterSpeed),
        sim.network,
      );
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
    }
    const active = t.status === "active",
      p =
        t.findScooter && t.scooter
          ? [t.scooter.x, t.scooter.z]
          : t.guide.points[0];
    const dx = p[0] - sim.player.x,
      dz = p[1] - sim.player.z;
    const lesson = classes[index];
    el("class-title").textContent =
      lesson.course +
      " · " +
      lesson.room +
      (lesson.bell ? " · " + lesson.bell : "");
    el("map-name").textContent = active
      ? Math.round(t.guide.distance) + " m to class"
      : "Campus map";
    el("class-clock").textContent =
      Math.ceil(t.remaining) + "s · " + t.score + "/100";
    el("class-arrow").hidden = !active;
    el("class-arrow").style.transform =
      "rotate(" + (Math.atan2(dx, -dz) + sim.yaw) + "rad)";
    el("class-hint").textContent = active
      ? (t.stop && !t.stop.done
          ? "Stop at the sign"
          : t.guide.bearingOnly
            ? "Classroom bearing"
            : t.guide.points.length === 1
              ? "Enter the glowing ring"
              : "Toward " + lesson.room) +
        " · " +
        Math.round(Math.hypot(dx, dz)) +
        " m"
      : t.message;
    if (active && t.guide.gate)
      el("class-hint").textContent =
        "Leave through the plaza exit · " +
        Math.ceil(Math.hypot(dx, dz)) +
        " m";
    if (active && t.findScooter && t.scooter)
      el("class-hint").textContent =
        Math.hypot(dx, dz) <= 1.65
          ? "Pick up your scooter · E or Ride"
          : "Return to your scooter · " + Math.ceil(Math.hypot(dx, dz)) + " m";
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
      nextIndex ??= nextClass(sim.player.x, sim.player.z, history);
      el("result-route").textContent = lesson.course + " · " + lesson.room;
      const upcoming = classes[nextIndex];
      el("upcoming-room").textContent = upcoming.course + " · " + upcoming.room;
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
      sim.clearDroppedScooter();
      sim.setArrival(null);
      restore();
    }
  };
}
