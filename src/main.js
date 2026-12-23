import { inject } from "@vercel/analytics";
import { campusAudio } from "./campus-audio.js";
import { welcomeScreen } from "./welcome.js";
import { crashEffects } from "./crash-effects.js";
import { setupClassChange } from "./class-change.js";
import "./style.css";
import "./hud-keys.css";
import { setupRaceUI } from "./scooter-race-ui.js";
import { setupPlay } from "./play-panel.js";
import { asset } from "./assets.js";
import { places, numberFor } from "./places.js";
import { icon, mountIcons } from "./icons.js";
import { CampusMap } from "./map.js";
import { fetchMap } from "./campus.js";
import { Simulator, lightingNames, weatherNames, weatherIcon } from "./simulator.js";
import { AerialMap } from "./aerial.js";
import { inWorld } from "./world.js";

if (import.meta.env.PROD && import.meta.env.VERCEL_HOSTED && !globalThis.__AGGIELAND_FILES__)
  inject();

mountIcons();
for (const link of document.querySelectorAll("a[data-file]"))
  link.href = asset("/data/" + link.dataset.file);
const $ = (id) => document.getElementById(id);
const welcome = $("welcome");
welcome.addEventListener("cancel", (e) => e.preventDefault());

const dialogs = [...document.querySelectorAll("dialog:not(#welcome, #run-countdown)")];
let comics, audio;
const pinBox = $("pins"),
  modeButton = $("mode-switch"),
  joystick = $("joystick");
const gate = document.createElement("button");
gate.id = "stadium-gate";
gate.className = "walk-button gate-button";
gate.hidden = true;
modeButton.after(gate);
const hashIndex = () =>
  Math.max(
    0,
    places.findIndex((p) => p.id === location.hash.slice(1)),
  );
let index = hashIndex(),
  usingLight = "Afternoon",
  usingWeather = "Clear",
  sim,
  map,
  state,
  toastTimer,
  labels = true;
let mapSelection = null,
  routeList = [],
  selectedRoute = null,
  watchTarget = null,
  lastMini = 0,
  cardMode = "";
const pins = places.map((p, i) => {
  const b = document.createElement("button");
  b.className = "scene-pin";
  b.hidden = true;
  b.innerHTML = "<span>" + numberFor(i) + "</span>" + p.name;
  b.setAttribute("aria-label", "Visit " + p.name);
  b.onclick = () => visit(i);
  pinBox.append(b);
  return b;
});
// Each key activates its actual HUD control, including its current on-foot,
// riding or class-run action. The same binding supplies the visible keycap.
const hudBindings = [
  ["mode-switch", "V"],
  ["fly-mode", "U"],
  ["scooter-mode", "E"],
  ["scooter-bell", "J"],
  ["player-kick", "K"],
  ["stadium-gate", "B"],
  ["class-quick", "C"],
  ["race-action", "Q"],
  ["race-dismiss", "Z"],
  ["traffic-quick", "Y", "level-dialog"],
  ["class-again", "C"],
  ["result-next", "C"],
  ["result-done", "X"],
  ["class-end", "X"],
  ["open-map", "M", "map-dialog"],
  ["nav-guide", "G", "guide-dialog"],
  ["simulation-open", "T", "simulation-dialog"],
  ["room-open", "P", "room-dialog"],
  ["help", "H", "controls-dialog"],
  ["credits", "I", "credits-dialog"],
  ["fullscreen", "F"],
  ["time-button", "L"],
  ["weather-button", "O"],
  ["north", "N"],
  ["recenter", "R"],
  ["previous", "["],
  ["next", "]"],
  ["zoom-in", "+"],
  ["zoom-out", "-"],
];
const keyActions = new Map(),
  panelKeys = new Map();
function bindHud(control, key, panel) {
  control.dataset.hudKey = key;
  control.setAttribute("aria-keyshortcuts", key);
  const k = key.toLowerCase();
  if (!keyActions.has(k)) keyActions.set(k, []);
  keyActions.get(k).push(control);
  if (panel) panelKeys.set(panel, k);
}
for (const [id, key, panel] of hudBindings) bindHud($(id), key, panel);
bindHud(document.querySelector(".brand"), "Home");
pins.slice(0, 10).forEach((pin, i) => bindHud(pin, String((i + 1) % 10)));
function locked() {
  return !!sim && document.pointerLockElement === sim.canvas;
}
document.addEventListener("pointerlockchange", () => {
  document.body.classList.toggle("mouse-locked", locked());
  pins.forEach((pin, i) => {
    pin.firstElementChild.textContent =
      locked() && pin.dataset.hudKey ? pin.dataset.hudKey : numberFor(i);
  });
  if (sim) updateMode();
});
let resumePanel = false;
const hintOrbit = $("status-hints").innerHTML;
function toast(text) {
  $("toast").textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 3200);
}
function dismissTime() {
  for (const kind of ["time", "weather"]) {
    $(kind + "-menu").hidden = true;
    $(kind + "-button").setAttribute("aria-expanded", "false");
  }
}
function closeDialogs() {
  dialogs.forEach((d) => {
    if (d.open) d.close();
  });
  dismissTime();
}
function visit(i, animate = true) {
  closeDialogs();
  index = (i + places.length) % places.length;
  const p = places[index];
  $("place-title").textContent = p.name;
  $("place-kicker").textContent =
    "LANDMARK " +
    numberFor(index) +
    " / " +
    String(places.length).padStart(2, "0");
  $("place-area").textContent = p.area.toUpperCase();
  $("place-description").textContent = p.description;
  document
    .querySelectorAll(".guide-row")
    .forEach((row) =>
      row.classList.toggle("current", Number(row.dataset.index) === index),
    );
  pins.forEach((b, j) => b.classList.toggle("selected", j === index));
  if (location.hash.slice(1) !== p.id)
    history.replaceState(null, "", "#" + p.id);
  if (sim) sim.freeName = null;
  if (welcome.open) $("landing").value = String(index);
  cardMode = "";
  sim?.visit(p, animate);
}
function guide(query = "") {
  const list = $("guide-list");
  list.replaceChildren();
  const term = query.trim().toLowerCase();
  places.forEach((p, i) => {
    if (!(p.name + " " + p.area).toLowerCase().includes(term)) return;
    const b = document.createElement("button");
    b.className = "guide-row" + (index === i ? " current" : "");
    b.dataset.index = i;
    b.innerHTML =
      '<img class="guide-thumb" alt="" loading="lazy" decoding="async" src="' +
      asset("/places/" + p.id + ".webp") +
      '"><span class="info"><small>' +
      numberFor(i) +
      " / " +
      p.area +
      "</small><strong>" +
      p.name +
      "</strong></span>" +
      icon("arrow-up-right");
    b.onclick = () => visit(i);
    list.append(b);
  });
  $("no-results").hidden = Boolean(list.children.length);
}
function drawAtlas() {
  if (!map || !$("map-dialog").open) return;
  if (state) state.members = sim?.room?.members;
  const buses = sim?.transit?.buses || [];
  map.atlas($("atlas"), $("atlas-pins"), state, places[index], visit, {
    scope: $("atlas-scope").value,
    route: selectedRoute,
    selection: mapSelection,
    buses,
  });
  map.riders($("atlas-players"), sim?.room?.members);
  watchTarget = null;
  if (selectedRoute) {
    const fx = state?.focusX || 0,
      fz = state?.focusZ || 0;
    for (const b of buses)
      if (
        b.route === selectedRoute &&
        inWorld(b.x, b.z, 15) &&
        (!watchTarget ||
          Math.hypot(b.x - fx, b.z - fz) <
            Math.hypot(watchTarget.x - fx, watchTarget.z - fz))
      )
        watchTarget = b;
  }
  $("atlas-bus").hidden = !selectedRoute || sim?.flat;
  $("atlas-bus").disabled = !watchTarget;
  $("atlas-walk").disabled = $("atlas-ride").disabled =
    !mapSelection || sim?.flat;
}
function changeRoute() {
  selectedRoute =
    routeList.find((r) => r.number === $("atlas-route").value) || null;
  mapSelection = null;
  $("atlas-stop").replaceChildren();
  $("stop-row").hidden = !selectedRoute;
  if (selectedRoute) {
    $("atlas-stop").add(new Option("Choose a stop", ""));
    selectedRoute.stops.forEach(([name, x, z], i) => {
      if (inWorld(x, z, 3))
        $("atlas-stop").add(new Option(String(i + 1) + ". " + name, String(i)));
    });
    $("map-status").textContent =
      "Simulated buses on the mapped route. Choose a stop or a point on the map.";
  } else
    $("map-status").textContent =
      "Select a landmark or tap the map to start anywhere.";
  drawAtlas();
}
function selectPoint(p, name, target) {
  mapSelection = { ...p, name, target };
  $("map-status").textContent = name + " · Choose how to explore.";
  drawAtlas();
}
$("atlas-route").onchange = changeRoute;
$("atlas-scope").onchange = changeRoute;
$("atlas-stop").onchange = () => {
  if (!selectedRoute || $("atlas-stop").value === "") {
    changeRoute();
    return;
  }
  const [name, x, z, i] = selectedRoute.stops[Number($("atlas-stop").value)],
    line = selectedRoute.line[i];
  selectPoint({ x, z }, name, { x: line[0], z: line[1] });
};
$("atlas").onclick = (e) => {
  const p = map.pointAt($("atlas"), e.clientX, e.clientY);
  if (p) {
    $("atlas-stop").value = "";
    selectPoint(p, "Selected location");
  }
};
function goToSelection(ride) {
  if (!mapSelection || sim?.flat) return;
  closeDialogs();
  sim.travelTo(mapSelection.x, mapSelection.z, ride, mapSelection.target);
  sim.freeName = mapSelection.name;
  sim.freeOrigin = { x: mapSelection.x, z: mapSelection.z };
  cardMode = "";
  updateMode();
  sim.canvas.focus();
}
$("atlas-walk").onclick = () => goToSelection(false);
$("atlas-ride").onclick = () => goToSelection(true);
$("atlas-bus").onclick = () => {
  if (!watchTarget) return;
  closeDialogs();
  sim.freeName = null;
  sim.watchBus(watchTarget);
  cardMode = "";
  updateMode();
  sim.canvas.focus();
};
function openDialog(id) {
  const d = $(id);
  if (d.open) return;
  closeDialogs();
  sim?.clearInput();
  if (id === "guide-dialog") {
    $("place-search").value = "";
    guide();
  }
  resumePanel ||= locked();
  d.showModal();
  sim?.setPanel?.(true);
  if (id === "map-dialog") drawAtlas();
  if (id === "guide-dialog") {
    $("nav-explore").classList.remove("active");
    $("nav-guide").classList.add("active");
  }
}
for (const d of dialogs) {
  d.querySelector(".close").addEventListener("click", () => d.close());
  d.addEventListener("click", (e) => {
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        d.close();
    }
  });
  d.addEventListener("close", () => {
    if (!dialogs.some((el) => el.open)) {
      sim?.setPanel?.(false);
      if (resumePanel) sim?.canvas.focus({ preventScroll: true });
      resumePanel = false;
    }
    $("nav-explore").classList.add("active");
    $("nav-guide").classList.remove("active");
  });
}
function updateMode() {
  const walking = sim.walking,
    riding = Boolean(sim.riding);
  const mouseHint = locked()
    ? "<kbd>Esc</kbd> Release mouse"
    : "<kbd>Enter</kbd> Mouse look";
  const flying = Boolean(sim.flyover), fly = $("fly-mode");
  const heightPad = $("flight-height");
  const touchFlight = flying && sim.touch;
  document.body.classList.toggle("touch-flight", touchFlight);
  const host = touchFlight ? heightPad : $("recenter").parentElement;
  if ($("zoom-in").parentElement !== host) {
    for (const id of ["zoom-in", "zoom-out"])
      host.insertBefore($(id), touchFlight ? null : $("recenter"));
  }
  heightPad.hidden = !touchFlight;
  fly.hidden = Boolean(sim.flat || sim.trip || sim.runCountdown);
  fly.textContent = flying ? "Return" : "Fly";
  fly.title = flying ? "Return to your Aggie (U)" : "Fly over campus (U)";
  fly.setAttribute("aria-pressed", String(flying));
  $("scooter-mode").hidden = sim.flat || flying;
  $("scooter-mode").setAttribute("aria-pressed", String(riding));
  $("scooter-mode").querySelector("span").textContent = riding
    ? "Dismount"
    : sim.trip?.scooter
      ? "Pick up scooter"
      : "Ride a scooter";
  $("player-kick").hidden = sim.flat || !walking || riding || flying;
  $("scooter-bell").hidden = !riding;
  $("scooter-brake").hidden =
    !riding || !matchMedia("(pointer:coarse)").matches;
  document.body.classList.toggle("walking", walking);
  modeButton.innerHTML =
    icon(walking ? "orbit" : "walk") +
    "<span>" +
    (walking ? "Back to orbit" : "Explore on foot") +
    "</span>" +
    icon("arrow-up-right");
  $("mode-text").textContent = sim.flat
    ? "Aerial map"
    : flying ? "Campus flyover" : walking
      ? riding
        ? "On a scooter"
        : "On foot"
      : "Orbit view";
  $("status-hints").innerHTML = sim.flat
    ? "<span>Drag to pan</span><span>Scroll to zoom</span>"
    : flying ? (sim.touch ? "<span>Drag to look · pad to fly · hold Up / Down</span>" : "<span>W A S D to fly</span><span>Space to rise · Shift to descend</span>") : riding
      ? "<span>W / S throttle</span><span>A / D steer</span><span>Space brake</span>" +
        (sim.touch ? "" : "<span>" + mouseHint + "</span>")
      : walking
        ? "<span>" +
          icon("mouse") +
          (sim.touch ? "Swipe to look" : mouseHint) +
          "</span><span>W A S D to move</span><span><kbd>Shift</kbd> Sprint</span>"
        : hintOrbit;
  joystick.hidden = !walking || !matchMedia("(pointer:coarse)").matches;
  $("zoom-in").disabled = $("zoom-out").disabled = walking && !flying;
  for (const [id, label] of [["zoom-in", flying ? "Fly higher" : "Zoom in"], ["zoom-out", flying ? "Fly lower" : "Zoom out"]]) {
    $(id).title = label;
    $(id).setAttribute("aria-label", label);
  }
  gate.hidden =
    flying || !walking ||
    !sim.player ||
    Math.hypot(sim.player.x - 175.4, sim.player.z - 416.9) > 218;
}
function switchMode() {
  if (!sim || sim.flat) return;
  sim.switchMode();
  sim.captureMouse();
  updateMode();
  sim.canvas.focus({ preventScroll: true });
}
function renderPins(s) {
  const width = sim.canvas.clientWidth,
    height = sim.canvas.clientHeight,
    boxes = [];
  if (!labels) {
    for (const b of pins) if (!b.hidden) b.hidden = true;
    return;
  }
  const shown = new Set();
  const candidates = places
    .map((p, i) => [i, p, Math.hypot(p.x - s.x, p.z - s.z)])
    .sort((a, b) => (a[0] === index ? -1 : b[0] === index ? 1 : a[2] - b[2]));
  for (const [i, p, d] of candidates) {
    if (!sim.flat && d > (s.walking ? 155 : 1420)) continue;
    const y = sim.flat
      ? 0
      : sim.campus.ground(p.x, p.z) + (i === 0 ? 51 : p.height + 10);
    const q = sim.project(p.x, y, p.z),
      pw = p.name.length * 5.9 + 33;
    if (
      !q.visible ||
      q.x < pw / 2 + 9 ||
      q.x > width - pw / 2 - 12 ||
      q.y < 76 ||
      q.y > height - 18
    )
      continue;
    if (q.x > width - 110 && q.y < 280) continue;
    if (
      q.x < Math.min(450, width * 0.68) &&
      q.y > height - (width < 621 ? 182 : 218)
    )
      continue;
    if (q.x > width - 245 && q.y > height - 175 && width >= 621) continue;
    const box = [q.x - pw / 2, q.y - 28, q.x + pw / 2, q.y + 16];
    if (
      boxes.some(
        (r) =>
          r[0] < box[2] + 8 &&
          r[2] > box[0] - 8 &&
          r[1] < box[3] &&
          r[3] > box[1],
      )
    )
      continue;
    boxes.push(box);
    const b = pins[i];
    b.style.transform =
      "translate(" + q.x.toFixed(1) + "px," + (q.y - 13).toFixed(1) + "px)";
    shown.add(i);
    if (boxes.length >= (width < 621 ? 3 : 5)) break;
  }
  pins.forEach((b, i) => {
    const hidden = !shown.has(i);
    if (b.hidden !== hidden) b.hidden = hidden;
  });
}
function onState(s) {
  $("fly-mode").disabled = Boolean(sim?.racePending && !sim?.flyover);
  audio?.update();
  comics?.update();
  state = s;
  s.trip = sim?.trip;
  s.members = sim?.room?.members;
  if (!sim) return;
  const altitude = sim.flat ? "—" : String(Math.round(s.alt));
  const heading = String(Math.round(s.bearing) % 360).padStart(3, "0");
  if ($("altitude").textContent !== altitude)
    $("altitude").textContent = altitude;
  if ($("heading").textContent !== heading) $("heading").textContent = heading;
  $("needle").style.transform = "rotate(" + -s.bearing + "deg)";
  if (!$("loading").hidden) {
    $("loading").hidden = true;
    document.body.classList.add("arrived");
  }
  const renderSize = sim.canvas.width + " × " + sim.canvas.height + " px";
  if ($("render-size").textContent !== renderSize)
    $("render-size").textContent = renderSize;
  const now = performance.now();
  if (now - lastMini > 125 || !lastMini) {
    map.mini($("mini"), s);
    lastMini = now;
  }
  let title = places[index].name,
    kicker =
      "LANDMARK " +
      numberFor(index) +
      " / " +
      String(places.length).padStart(2, "0"),
    description = places[index].description,
    area = places[index].area;
  if (s.bus) {
    title = s.bus.route.number + " · " + s.bus.route.name;
    kicker = "AGGIESPIRIT";
    area = "Transit";
    description =
      (s.bus.dwell ? "At " : "Next stop · ") +
      s.bus.route.stops[s.bus.nextStop][0];
  } else if (s.walking || s.flying) {
    const selected = places[index];
    const nearest =
      Math.hypot(selected.x - s.x, selected.z - s.z) < 105
        ? selected
        : places.reduce(
            (a, p) =>
              Math.hypot(p.x - s.x, p.z - s.z) <
              Math.hypot(a.x - s.x, a.z - s.z)
                ? p
                : a,
            places[0],
          );
    const close = Math.hypot(nearest.x - s.x, nearest.z - s.z) < 180;
    const named =
      sim.freeName &&
      sim.freeOrigin &&
      Math.hypot(s.x - sim.freeOrigin.x, s.z - sim.freeOrigin.z) < 75 &&
      sim.freeName !== "Selected location";
    title = named
      ? sim.freeName
      : close
        ? nearest.name
        : s.z > 2850
          ? "South Campus"
          : s.x < -650
            ? "West Campus"
            : "Main Campus";
    area = s.riding
      ? Math.round(Math.abs(s.speed) * 2.237) + " mph"
      : "On foot";
    kicker = s.flying ? "CAMPUS FLYOVER" : s.riding ? "SCOOTER" : "CAMPUS WALK";
    if (s.flying) area = Math.round(s.alt) + " m above ground";
    description = !named && close ? nearest.description : "";
  }
  const signature = title + "|" + kicker + "|" + area + "|" + description;
  if (signature !== cardMode) {
    $("place-title").textContent = title;
    $("place-kicker").textContent = kicker;
    $("place-area").textContent = area.toUpperCase();
    $("place-description").textContent = description;
    cardMode = signature;
  }
  renderPins(s);
  const d = Math.hypot(s.x - 175.4, s.z - 416.9);
  const hideGate = !s.walking || d > 218;
  if (gate.hidden !== hideGate) gate.hidden = hideGate;
  if (!hideGate) {
    const action = sim.campus.onField(s.x, s.z)
      ? "Exit to plaza"
      : "Enter field";
    if (gate.textContent !== action) gate.textContent = action;
  }
}
document.querySelector(".brand").onclick = (e) => {
  e.preventDefault();
  if (sim?.walking) switchMode();
  visit(0);
};
$("mode-switch").onclick = switchMode;
function ride() {
  if (!sim || sim.flat) return;
  sim.mountScooter();
  sim.captureMouse();
  updateMode();
  sim.canvas.focus({ preventScroll: true });
}
$("scooter-mode").onclick = ride;
$("fly-mode").onclick = () => {
  sim.toggleFlyover();
  updateMode();
  sim.canvas.focus({preventScroll: true});
  sim.captureMouse();
};
const brake = $("scooter-brake");
brake.onpointerdown = (e) => {
  e.preventDefault();
  brake.setPointerCapture(e.pointerId);
  sim.keys.add(" ");
  sim.invalidate();
};
brake.onpointerup =
  brake.onpointercancel =
  brake.onlostpointercapture =
    () => sim?.keys.delete(" ");
$("campus-activity").onchange = (e) => sim?.setActivity?.(e.target.checked);
gate.onclick = () => {
  sim.gate();
  sim.canvas.focus();
};
$("previous").onclick = () => visit(index - 1);
$("next").onclick = () => visit(index + 1);
$("nav-explore").onclick = () => {
  closeDialogs();
  sim?.canvas.focus();
};
$("nav-guide").onclick = () => openDialog("guide-dialog");
$("open-map").onclick = () => openDialog("map-dialog");
$("help").onclick = () => openDialog("controls-dialog");
$("credits").onclick = () => openDialog("credits-dialog");
$("place-search").oninput = (e) => guide(e.target.value);
for (const [id, direction, scale] of [["zoom-in", 1, 0.78], ["zoom-out", -1, 1.28]]) {
  const button = $(id);
  button.onpointerdown = (event) => {
    if (!sim?.flyover || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    sim.flyover.pointers.set(event.pointerId, direction);
    sim.flyover.nudge = direction * .08;
    sim.invalidate();
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = (event) => {
    const flight = sim?.flyover;
    if (flight?.pointers.delete(event.pointerId) && event.type !== "pointerup")
      flight.nudge = 0;
  };
  button.onclick = (event) => {
    // Pointer presses already drive the flight loop. Keyboard shortcuts and
    // assistive click actions request a brief climb through the same motion.
    if (!sim?.flyover || event.detail === 0) sim?.zoom(scale);
  };
}
$("north").onclick = () => sim?.north();
$("recenter").onclick = () => sim?.visit(places[index]);
$("show-pins").onchange = (e) => {
  labels = e.target.checked;
  if (state) renderPins(state);
};
window.addEventListener("hashchange", () => visit(hashIndex()));
new ResizeObserver(drawAtlas).observe($("atlas-wrap"));
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      await document.documentElement.requestFullscreen();
    else toast("Fullscreen is unavailable in this browser.");
  } catch {
    toast("Fullscreen is unavailable in this view.");
  }
}
$("fullscreen").onclick = fullscreen;
document.addEventListener("fullscreenchange", () =>
  $("fullscreen").setAttribute(
    "aria-label",
    document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen",
  ),
);
const lightIcons = ["sun", "sunset", "moon"];
// The time of day and the weather share one kind of menu.
function skyMenu(kind, names, iconFor, using, choose) {
  const button = $(kind + "-button"),
    menu = $(kind + "-menu");
  function show(name) {
    button.innerHTML =
      icon(iconFor(name)) + "<span>" + name + "</span>" + icon("chevron-down");
    button.title = name;
    [...menu.children].forEach((el, i) =>
      el.setAttribute("aria-checked", String(names[i] === name)),
    );
  }
  names.forEach((name, i) => {
    const b = document.createElement("button");
    b.dataset.hudKey = String(i + 1);
    b.setAttribute("aria-keyshortcuts", b.dataset.hudKey);
    b.setAttribute("role", "menuitemradio");
    b.innerHTML = icon(iconFor(name)) + name;
    b.onclick = () => {
      choose(name);
      dismissTime();
      (locked() ? sim.canvas : button).focus({ preventScroll: true });
    };
    menu.append(b);
  });
  button.onclick = () => {
    const open = menu.hidden;
    dismissTime();
    menu.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) menu.querySelector('[aria-checked="true"]').focus();
  };
  menu.onkeydown = (e) => {
    const opts = [...menu.children],
      i = opts.indexOf(document.activeElement);
    const byKey = opts.find((option) => option.dataset.hudKey === e.key);
    if (byKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      byKey.click();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      opts[
        (i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length
      ].focus();
    }
    if (
      e.key === "Escape" ||
      e.key.toLowerCase() === button.dataset.hudKey.toLowerCase()
    ) {
      e.preventDefault();
      e.stopPropagation();
      dismissTime();
      (locked() ? sim.canvas : button).focus({ preventScroll: true });
    }
  };
  show(using);
  return show;
}
const showLight = skyMenu("time", lightingNames, (name) => lightIcons[lightingNames.indexOf(name)],
  usingLight, (name) => {
    usingLight = name;
    showLight(name);
    sim?.setLight(name);
  });
function chooseWeather(name) {
  usingWeather = name;
  showWeather(name);
  $("weather-setting").value = name;
  sim?.setWeather?.(name);
}
const showWeather = skyMenu("weather", weatherNames, weatherIcon, usingWeather, chooseWeather);
for (const name of weatherNames) $("weather-setting").append(new Option(name, name));
$("weather-setting").onchange = (e) => chooseWeather(e.target.value);
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".time-control")) dismissTime();
});
const moves = [
  "w",
  "a",
  "s",
  "d",
  "arrowleft",
  "arrowright",
  "arrowup",
  "arrowdown",
  "shift",
];
window.addEventListener("keydown", (e) => {
  if (welcome.open || sim?.runCountdown || e.ctrlKey || e.altKey || e.metaKey || e.isComposing)
    return;
  const k = e.key.toLowerCase();
  const dialog = dialogs.find((d) => d.open);
  const editing = e.target.matches(
    "input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]",
  );
  if (dialog) {
    // Press the panel's key a second time to return directly to mouse look.
    // Search inputs and native pickers always keep their normal typing.
    const closeKey = dialog.id === "level-dialog" && dialog.dataset.mode === "run"
      ? "c" : panelKeys.get(dialog.id);
    if (!e.repeat && !editing && closeKey === k) {
      e.preventDefault();
      const recapture = resumePanel;
      dialog.close();
      sim?.setPanel?.(false);
      sim?.canvas.focus({ preventScroll: true });
      if (recapture) sim?.captureMouse?.();
    }
    return;
  }
  if (editing || !$("time-menu").hidden || !$("weather-menu").hidden) return;
  if (!sim) return;
  if (k === "escape" && document.pointerLockElement === sim.canvas) {
    sim.releaseMouse();
    return;
  }
  if (moves.includes(k) || (k === " " && (sim.riding || sim.flyover))) {
    e.preventDefault();
    sim.keys.add(k);
    sim.invalidate?.();
    return;
  }
  if (e.repeat) return;
  if (
    k === "enter" &&
    sim.walking &&
    !locked() &&
    (e.target === sim.canvas || e.target === document.body)
  ) {
    e.preventDefault();
    sim.captureMouse?.();
    return;
  }
  const key = k === "?" ? "h" : k === "=" ? "+" : k;
  const control = keyActions
    .get(key)
    ?.find(
      (button) =>
        !button.disabled &&
        !button.closest("[hidden]") &&
        !(
          sim.flat &&
          [
            "class-quick",
            "simulation-open",
            "room-open",
            "scooter-mode",
            "mode-switch",
          ].includes(button.id)
        ),
    );
  if (control) {
    e.preventDefault();
    control.click();
  }
});
window.addEventListener("keyup", (e) => sim?.keys.delete(e.key.toLowerCase()));
let touchId = null;
function updateStick(e) {
  const r = joystick.getBoundingClientRect(),
    x = e.clientX - r.x - r.width / 2,
    z = e.clientY - r.y - r.height / 2,
    n = Math.max(r.width * 0.34, Math.hypot(x, z));
  sim.stick.x = x / n;
  sim.stick.z = z / n;
  sim.invalidate?.();
  joystick.firstElementChild.style.transform =
    "translate(" + sim.stick.x * 27 + "px," + sim.stick.z * 27 + "px)";
}
joystick.onpointerdown = (e) => {
  if (touchId !== null) return;
  e.preventDefault();
  touchId = e.pointerId;
  joystick.setPointerCapture(touchId);
  updateStick(e);
};
joystick.onpointermove = (e) => {
  if (e.pointerId === touchId) updateStick(e);
};
joystick.onlostpointercapture =
  joystick.onpointercancel =
  joystick.onpointerup =
    () => {
      if (sim) {
        sim.stick.x = sim.stick.z = 0;
      }
      touchId = null;
      joystick.firstElementChild.style.transform = "";
    };
$("render-quality").onchange = (e) => {
  sim?.setQuality?.(e.target.value);
};
async function init() {
  const data = await fetchMap();
  map = new CampusMap(data);
  routeList = data.routes;
  for (const [title, on] of [
    ["On campus", true],
    ["Off campus", false],
  ]) {
    const group = document.createElement("optgroup");
    group.label = title;
    for (const r of routeList.filter((r) => r.campus === on))
      group.append(new Option(r.number + " · " + r.name, r.number));
    $("atlas-route").append(group);
  }
  drawAtlas();
  try {
    sim = await Simulator.create($("world"), data, onState);
    let lastAtlas = 0;
    sim.mapTick = () => {
      const now = performance.now();
      if ($("map-dialog").open && now - lastAtlas >= 250) {
        lastAtlas = now;
        if (selectedRoute) drawAtlas();
        else map.riders($("atlas-players"), sim.room?.members);
      }
    };
    // Scene checks drive the camera from the console on the dev server only.
    if (import.meta.env.DEV) globalThis.__sim = sim;
    sim.setLight(usingLight);
    sim.setWeather(usingWeather);
    const quality = $("render-quality").value;
    if (quality !== sim.quality) sim.setQuality(quality);
  } catch (error) {
    console.warn("3D scene unavailable", error);
    sim = new AerialMap($("world"), onState);
    modeButton.hidden = true;
    $("activity-row").hidden = true;
    $("quality-row").hidden = true;
    $("time-button").hidden = $("weather-button").hidden = true;
    $("north").hidden = true;
    toast("3D is unavailable. Explore the aerial map instead.");
  }
  sim.setPortal?.(true);
  if (!location.hash)
    index = places.findIndex((p) => p.id === "academic-building");
  visit(index, false);
  updateMode();
  if (!sim.flat) {
    const chooseLevel = setupPlay(sim, openDialog, updateMode);
    setupClassChange(sim, updateMode, chooseLevel);
    setupRaceUI(sim);
  } else
    for (const id of ["simulation-open", "room-open", "controls-simulation"])
      $(id).hidden = true;
  if (!sim.flat) {
    audio = campusAudio(sim, $("crash-sound"), $("campus-music"));
    $("scooter-bell").onclick = audio.bell;
    $("player-kick").onclick = () => sim.kick();
    comics = crashEffects(sim, $("comic-layer"), audio);
    await sim.campus.prepareView(
      sim.camera.position,
      sim.controls.target,
      sim.profile,
    );
  } else {
    await sim.image.decode();
    await sim.area.decode().catch(() => {});
    sim.draw();
  }
  welcomeScreen(
    welcome,
    sim,
    index,
    (i, animate) => visit(i, animate),
    () => {
      if (!sim.flat) {
        sim.setPortal(false);
        audio.activate();
        sim.visit(places[index], false);
        sim.switchMode();
        updateMode();
      }
      document.body.classList.add("exploring");
      document.querySelector('meta[name="viewport"]').content =
        "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";
      sim.canvas.focus({ preventScroll: true });
      sim.captureMouse?.();
      sim.onArrival?.();
    },
  );
  sim.start();
  await new Promise(requestAnimationFrame);
  welcome.showModal();
  document.body.classList.remove("booting");
  $("campus-boot").hidden = true;
}
init().catch((error) => {
  console.error(error);
  if (welcome.open) welcome.close();
  $("boot-message").textContent = "Campus could not load.";
  $("campus-boot").querySelector("progress").hidden = true;
  $("boot-retry").hidden = false;
  $("boot-retry").onclick = () => location.reload();
});
