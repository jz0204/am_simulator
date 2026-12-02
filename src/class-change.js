import { approachPosition } from "./traffic-controls.js";
import { raceLanes } from "./scooter-race.js";
import { fieldExit, plazaExit } from "./kyle-gate.js";
import sidewalkMask from "./class-sidewalks.json" with { type: "json" };
import { trafficLevels } from "./traffic-levels.js";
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
export function nextClass(candidates, history, random = Math.random) {
  const routed = candidates.filter((c) => !c.guide.bearingOnly);
  const pool = routed.length ? routed : candidates;
  const longest = Math.max(...pool.map((c) => c.guide.distance));
  const minimum = longest >= 450 ? 450 : longest * 0.85;
  const far = pool.filter((c) => c.guide.distance >= minimum);
  const shortest = Math.min(...far.map((c) => c.guide.distance));
  const suitable = far.filter(
    (c) => c.guide.distance <= Math.max(1000, shortest * 1.15),
  );
  // Rotate buildings first, then room assignments within a building.
  function lastBuilding(c) {
    const entrance = classes[c.index].entrance;
    return history.findLastIndex(
      (i) =>
        classes[i].entrance[0] === entrance[0] &&
        classes[i].entrance[1] === entrance[1],
    );
  }
  const oldest = Math.min(...suitable.map(lastBuilding));
  const fresh = suitable.filter((c) => lastBuilding(c) === oldest);
  const lastRoom = Math.min(...fresh.map((c) => history.lastIndexOf(c.index)));
  const choices = fresh.filter(
    (c) => history.lastIndexOf(c.index) === lastRoom,
  );
  return choices[Math.floor(random() * choices.length)];
}

export function classTrip(
  index,
  destination,
  distance,
  walkDistance = 0,
  stops = 0,
  level = "madness",
) {
  // Pace for a brisk run on footpaths and a moving scooter in the street.
  const limit = Math.ceil(
    (13 + (distance - walkDistance) / 11.2 + walkDistance / 7 + stops * 1.6) * trafficLevels[level].pace,
  );
  return {
    index,
    level,
    destination,
    limit,
    remaining: limit,
    status: "active",
    score: 100,
    violations: 0,
    falls: 0,
    knocked: new Set(),
    sidewalkDistance: 0,
    sidewalkAwarded: false,
    sidewalkBonuses: 0,
    sidewalkReadyAt: 0,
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
  t.onCitation?.(reason, points);
}
export function tickTrip(t, dt, x, z, riding, speed, sidewalk) {
  if (t.status !== "active") return;
  t.remaining -= dt;
  const moved = Math.hypot(x - (t.sampleX ?? x), z - (t.sampleZ ?? z));
  t.sampleX = x;
  t.sampleZ = z;
  if (!riding || !sidewalk) {
    t.sidewalkDistance = 0;
    t.sidewalkAwarded = false;
  } else if (speed > 0.6 && !t.sidewalkAwarded) {
    t.sidewalkDistance += Math.min(moved, dt * speed);
    const elapsed = t.limit - t.remaining;
    if (t.sidewalkDistance >= 3 && elapsed >= t.sidewalkReadyAt) {
      t.sidewalkAwarded = true;
      t.sidewalkReadyAt = elapsed + 15;
      t.sidewalkBonuses++;
      t.score += 5;
      t.onSidewalkBonus?.(5);
    }
  }
  if (Math.hypot(x - t.destination[0], z - t.destination[1]) <= 4.5) {
    t.status = "won";
    t.message = "You made it to class!";
  }
}

// Score the sign the player actually approaches, including on a detour.
export function checkStop(t, dt, x, z, riding, speed, graph) {
  const previousX = t.previousX ?? x, previousZ = t.previousZ ?? z;
  const dx = x - previousX, dz = z - previousZ;
  t.previousX = x;
  t.previousZ = z;
  if (!riding || Math.hypot(dx, dz) > 30) {
    t.stop = null;
    return;
  }
  const inLane = (c, right) => right >= (c.oneWay ? -c.width : -0.5) && right <= c.width + 0.25;
  if (t.stop) {
    const { ahead, right } = approachPosition(t.stop.control,x,z);
    if (Math.abs(ahead)>15 || !inLane(t.stop.control,right)) t.stop = null;
  }
  if (!t.stop && Math.hypot(dx,dz) > 0.001) {
    let best = Infinity;
    for (const c of graph.controls.near(x,z,15)) {
      if (c.type !== "stop" || dx*c.dx + dz*c.dz < 0.65*Math.hypot(dx,dz)) continue;
      const current = approachPosition(c,x,z), prior = approachPosition(c,previousX,previousZ);
      if (prior.ahead < -0.2 || current.ahead>12 || !inLane(c,current.right) || current.ahead>=best) continue;
      best = current.ahead;
      t.stop = { control: c, held: 0 };
    }
  }
  const stop = t.stop;
  if (!stop || stop.done) return;
  const { ahead } = approachPosition(stop.control,x,z);
  stop.held = ahead >= -0.35 && ahead < 3.7 && speed < 0.45 ? stop.held + dt : 0;
  if (stop.held >= 0.65) stop.done = true;
  else if (ahead < -0.35) {
    citation(t, "Rolled stop", 15);
    stop.done = true;
  }
}
export function setupClassChange(sim, updateMode, chooseLevel) {
  const el = (id) => document.getElementById(id),
    panel = el("class-hud"),
    quick = el("class-quick"),
    summary = el("run-summary"),
    notice = el("citation-flash");
  let feedbackTimer, nextBonusNotice = 0;
  function clearFeedback() {
    clearTimeout(feedbackTimer);
    notice.replaceChildren();
  }
  function showFeedback(title, description, points, total) {
    const now = performance.now();
    if (points > 0 && now < nextBonusNotice) return;
    nextBonusNotice = now + 4000;
    clearFeedback();
    const line = document.createElement("div");
    line.className = points > 0 ? "citation-slip bonus-slip" : "citation-slip";
    const callout = document.createElement("strong");
    callout.textContent = title;
    const detail = document.createElement("span");
    detail.className = "citation-reason";
    detail.textContent = description + " · ";
    const change = document.createElement("b");
    change.textContent = (points > 0 ? "+" : "−") + Math.abs(points) + " points";
    if (total !== undefined) change.textContent += " · " + total + " total";
    line.append(callout, detail, change);
    notice.append(line);
    feedbackTimer = setTimeout(clearFeedback, points > 0 ? 2300 : 3200);
  }
  const cheers = {
    kick: ["Nice kick!", "Gig ’em!", "Extra credit!"],
    bump: ["Nice bump!", "Scoot happens!", "Class impact!"],
  };
  const nextCheer = { kick: 0, bump: 0 };
  sim.onBonus = (action, points) => {
    const lines = cheers[action];
    showFeedback(lines[nextCheer[action]++ % lines.length], "Knockdown", points,
      sim.trip ? undefined : sim.roamPoints);
  };
  summary.onclick = () => {
    summary.setAttribute(
      "aria-expanded",
      String(summary.getAttribute("aria-expanded") !== "true"),
    );
  };
  quick.hidden = false;
  sim.onRideChange = updateMode;
  const history = [];
  let sessionViolations = 0,
    recorded = 0;
  let index = 0,
    nextIndex,
    last = 0;

  function pickClass(x, z, only, finish) {
    const entrances = new Map();
    const candidates = classes.map((lesson, index) => {
      if (only !== undefined && index !== only) return null;
      const key = lesson.entrance.join(",");
      if (!entrances.has(key)) {
        const entrance = finish ?? sim.safePosition(...lesson.entrance);
        const route = directions(sim.network, entrance, sim.campus.blocked);
        const navigate = (x, z) => {
          if (!sim.campus.onField(x, z)) return route(x, z);
          const outside = route(...plazaExit);
          return {
            ...outside,
            points: [fieldExit, plazaExit, ...outside.points],
            distance:
              Math.hypot(x - fieldExit[0], z - fieldExit[1]) + outside.distance,
            gate: true,
          };
        };
        entrances.set(key, { entrance, navigate, guide: navigate(x, z) });
      }
      return { index, ...entrances.get(key) };
    });
    return only === undefined ? nextClass(candidates, history) : candidates[only];
  }
  const countdown = el("run-countdown"), beat = el("run-beat"), go = el("run-go");
  countdown.addEventListener("cancel", event => event.preventDefault());
  let goTimer;
  function start(level) {
    if (sim.runCountdown || sim.racePending) return;
    sim.runCountdown = true;
    sim.endFlyover();
    updateMode();
    sim.clearInput();
    clearTimeout(goTimer);
    go.hidden = true;
    beat.textContent = "3";
    countdown.showModal();
    if (!sim.walking) sim.switchMode();
    // Give the browser a paint before building the route and changing the crowd.
    requestAnimationFrame(shownAt => requestAnimationFrame(() => {
      prepare(level);
      let number = 3, since = shownAt;
      function advance(time) {
        since ??= time;
        if (time - since >= 1000) {
          number--;
          if (number === 0) {
            document.removeEventListener("visibilitychange", resetBeat);
            countdown.close();
            sim.runCountdown = false;
            last = performance.now();
            panel.hidden = false;
            el("class-record").hidden = false;
            sim.canvas.focus({ preventScroll: true });
            go.hidden = false;
            goTimer = setTimeout(() => { go.hidden = true; }, 650);
            sim.invalidate();
            return;
          }
          beat.textContent = String(number);
          since = time;
        }
        requestAnimationFrame(advance);
      }
      function resetBeat() { since = undefined; }
      document.addEventListener("visibilitychange", resetBeat);
      requestAnimationFrame(advance);
    }));
  }
  function prepare(level, course, finish) {
    const { x, z } = sim.player;
    const choice = course === undefined ? nextIndex ?? pickClass(x, z) : pickClass(x, z, course, finish);
    index = choice.index;
    const { entrance, navigate } = choice,
      guide = navigate(x, z);
    let walk = 0,
      stops = 0,
      prev = [x, z];
    for (const point of guide.points) {
      if (!(guide.gate && point === plazaExit)) {
        const dx = point[0] - prev[0],
          dz = point[1] - prev[1],
          length = Math.hypot(dx, dz);
        const steps = Math.max(1, Math.ceil(length / 12));
        for (let i = 0; i < steps; i++) {
          const f = (i + 0.5) / steps,
            u = prev[0] + dx * f,
            v = prev[1] + dz * f;
          if (!sim.network.nearby(u, v, 7).some(({ e }) => e.kind > 0))
            walk += length / steps;
        }
        if (point[2] === 1) stops++;
      }
      prev = point;
    }
    const t = classTrip(
      index,
      entrance,
      guide.distance,
      Math.min(walk, guide.distance),
      stops,
      level,
    );
    Object.assign(t, { navigate, guide, lastX: x, lastZ: z, sampleX: x, sampleZ: z });
    t.onSidewalkBonus = (points) => {
      const title = t.sidewalkBonuses % 2 ? "This is my way!" : "Forget about the rules!";
      showFeedback(title, "Sidewalk shortcut", points);
    };
    nextBonusNotice = 0;
    t.onCitation = (reason, points) =>
      showFeedback("Brake check!", reason, -points);
    clearFeedback();
    summary.setAttribute("aria-expanded", "false");
    el("run-destination").textContent = classes[index].room;
    summary.setAttribute("aria-label", classes[index].room + ", class details and run controls");
    updateMode();
    sim.activity.localBody.grace = 4;
    sim.clearDroppedScooter();
    sim.trip = t;
    el("class-start").disabled = true;
    recorded = 0;
    history.push(index);
    quick.hidden = true;
    el("traffic-quick").hidden = true;
    document.body.classList.add("class-running");
    sim.setArrival(t.destination);
    el("class-record").hidden = true;
    el("class-result").hidden = true;
    sim.refreshTraffic();
    nextIndex = undefined;
    last = performance.now();
    if (el("simulation-dialog").open) {
      el("simulation-dialog").close();
      sim.setPanel(false);
    }
    panel.hidden = true;
    sim.invalidate();
  }
  sim.prepareRace = (course, lane, token, finish) => {
    sim.clearInput();
    sim.runCountdown = true;
    sim.endFlyover();
    updateMode();
    if (!sim.walking) sim.switchMode();
    sim.riding = true;
    sim.scooterSpeed = 0;
    const [x, z] = raceLanes[lane];
    sim.spawn(x, z, x + 5.44, z + 6.59);
    beat.textContent = "Ready";
    countdown.showModal();
    prepare("madness", course, finish);
    sim.trip.raceToken = token;
  };
  sim.releaseRace = () => {
    countdown.close();
    sim.runCountdown = false;
    last = performance.now();
    panel.hidden = false;
    el("class-record").hidden = false;
    go.hidden = false;
    clearTimeout(goTimer);
    goTimer = setTimeout(() => { go.hidden = true; }, 650);
    sim.canvas.focus({preventScroll:true});
    sim.invalidate();
  };
  quick.onclick = el("class-start").onclick = () => {
    if (sim.racePending || sim.trip?.status === "active") return;
    nextIndex = undefined;
    chooseLevel("run", start);
  };
  el("result-done").onclick = () => el("class-end").click();
  el("result-next").onclick = () => chooseLevel("run", start);
  el("class-again").onclick = quick.onclick;
  el("class-end").onclick = () => {
    if (sim.trip?.raceToken) sim.onRaceExit?.();
    sim.clearDroppedScooter();
    sim.trip = null;
    updateMode();
    el("class-start").disabled = false;
    clearFeedback();
    sim.setArrival(null);
    quick.hidden = false;
    el("traffic-quick").hidden = false;
    el("map-name").textContent = "Campus map";
    document.body.classList.remove("class-running");
    el("class-record").hidden = true;
    el("class-result").hidden = true;
    sim.refreshTraffic();
    panel.hidden = true;
  };
  sim.classTick = (time) => {
    const t = sim.trip;
    if (!t || t.finished || sim.runCountdown) return;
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
    if (t.raceToken && t.status !== "active") {
      if (!t.reported) {
        t.reported = true;
        sim.clearInput();
        sim.room.raceAction(t.status === "won" ? "finish" : "leave", t.raceToken);
      }
      return;
    }
    // Keep collision and arrival checks at simulation speed. The text and
    // direction arrow only need refreshing ten times per second.
    if (t.status === "active" && time < (t.nextHudUpdate ?? 0)) return;
    t.nextHudUpdate = time + 100;
    const active = t.status === "active",
      p =
        t.findScooter && t.scooter
          ? [t.scooter.x, t.scooter.z]
          : t.guide.points[0];
    const dx = p[0] - sim.player.x,
      dz = p[1] - sim.player.z;
    const lesson = classes[index];
    el("run-level").textContent = trafficLevels[t.level].label;
    el("class-title").textContent =
      lesson.course +
      " · " +
      lesson.room +
      (lesson.bell ? " · " + lesson.bell : "");
    el("map-name").textContent = active
      ? Math.round(t.guide.distance) + " m to class"
      : "Campus map";
    const timing = t.remaining < 0
      ? Math.ceil(-t.remaining) + "s late"
      : Math.ceil(t.remaining) + "s";
    el("class-clock").textContent = timing + " · " + t.score + " pts";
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
      ? "Session " + sessionViolations
      : "";
    if (t.status === "won" && !t.finished) {
      sim.clearInput();
      panel.hidden = true;
      el("class-record").hidden = true;
      nextIndex ??= pickClass(sim.player.x, sim.player.z);
      el("result-route").textContent = trafficLevels[t.level].label + " · " + lesson.course + " · " + lesson.room;
      const upcoming = classes[nextIndex.index];
      el("upcoming-room").textContent = upcoming.course + " · " + upcoming.room;
      el("result-people").textContent = t.knocked.size;
      el("result-falls").textContent = t.falls;
      el("result-score").textContent = t.score + " pts";
      el("result-violations").textContent = t.violations;
      el("result-time").textContent = Math.ceil(t.limit - t.remaining) + "s";
      el("result-sidewalks").textContent = t.sidewalkBonuses;
      el("result-early").textContent = t.remaining < 0
        ? timing
        : t.remaining < 1 ? "On the bell" : Math.floor(t.remaining) + "s early";
      el("class-result").hidden = false;
      el("result-heading").focus({ preventScroll: true });
    }
    el("class-again").hidden = active;

    if (!active && !t.finished) {
      t.finished = true;
      clearFeedback();
      summary.setAttribute("aria-expanded", "true");
      el("class-start").disabled = false;
      sim.releaseMouse();
      sim.clearDroppedScooter();
      sim.setArrival(null);
      sim.refreshTraffic();
    }
  };
}
