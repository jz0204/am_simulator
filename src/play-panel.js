import { trafficLevels, trafficSettings } from "./traffic-levels.js";
import { CampusRoom } from "./rooms.js";
const $ = (id) => document.getElementById(id);
function saved(key, value) {
  try {
    if (value === undefined) return localStorage.getItem("aggieland-" + key);
    localStorage.setItem("aggieland-" + key, value);
  } catch {}
}
export function setupPlay(sim, openDialog, updateMode) {
  const quality = $("render-quality"),
    stored = saved("quality");
  if ([...quality.options].some((o) => o.value === stored)) {
    quality.value = stored;
    sim.setQuality(stored);
  }
  quality.addEventListener("change", () => saved("quality", quality.value));
  $("simulation-open").onclick = $("controls-simulation").onclick = () =>
    openDialog("simulation-dialog");
  $("room-open").onclick = () => openDialog("room-dialog");
  let signature = "",
    local = { ...sim.activity.settings, enabled: sim.activityEnabled };
  const renderSettings = () => {
    const s = sim.activity.settings,
      key = [s.speed, s.density, s.scooters, s.madness, sim.activityEnabled, sim.trip?.status].join(
        ",",
      );
    if (key === signature) return;
    signature = key;
    $("traffic-settings").disabled = sim.trip?.status === "active";
    $("traffic-speed").value = String(s.speed);
    $("traffic-density").value = String(s.density);
    document.querySelector(
      'input[name="traffic-mode"][value="' +
        (s.madness ? "madness" : "normal") +
        '"]',
    ).checked = true;
    $("scooter-riders").checked = s.scooters;
    $("scooter-riders").disabled = s.madness;
    $("campus-activity").checked = sim.activityEnabled;
    $("traffic-description").textContent = s.madness
      ? "Scooter riders rush to class, squeeze past walkers and pile up at crossings."
      : s.scooters
        ? "Cars, buses, pedestrians and scooter riders follow campus routes."
        : "Cars, buses and pedestrians follow campus routes.";
  };
  $("traffic-settings").onchange = () => {
    const s = {
      speed: Number($("traffic-speed").value),
      density: Number($("traffic-density").value),
      scooters: $("scooter-riders").checked || $("scooter-madness").checked,
      madness: $("scooter-madness").checked,
    };
    local = { ...s, enabled: $("campus-activity").checked };
    sim.refreshTraffic();
  };
  sim.refreshTraffic = () => {
    const preset = sim.trip?.status === "active" ? trafficLevels[sim.trip.level] : null;
    const { density, speed, scooters, madness } = preset || local;
    sim.activity.configure({ density, speed, scooters, madness });
    sim.setActivity(preset ? true : local.enabled);
    renderSettings();
  };
  const applyExploreTraffic = (level) => {
    local = { ...trafficSettings(level), enabled: true };
    sim.refreshTraffic();
  };
  const nameField = $("player-name");
  $("pages-multiplayer").hidden = !location.hostname.endsWith(".github.io");
  const welcomeName = $("welcome-name");
  const pick = (words) => words[Math.floor(Math.random() * words.length)];
  const nickname = pick(["Howdy", "Maroon", "Sleepy", "Zippy", "Midnight", "Disco", "Spicy", "Turbo", "Cosmic", "Lucky", "Sunny", "Sneaky"])
    + " " + pick(["Armadillo", "Waffle", "Grackle", "Squirrel", "Taco", "Scooter", "Possum", "Biscuit", "Bluebonnet", "Badger", "Roadrunner", "Raccoon"]);
  welcomeName.placeholder = nameField.placeholder = nickname;
  welcomeName.value = saved("name") || "";
  $("welcome-name-row").hidden = false;
  const room = (sim.room = new CampusRoom(sim, (r) => {
    const active = r.role === "host" || r.role === "guest";
    $("room-status").textContent = active
      ? (r.members.size ? "Connected to the public campus." : "Connected. You’re the only Aggie here.")
      : r.status;
    $("room-open").classList.toggle("is-live", active);
    $("room-nav-label").textContent = active
      ? "Campus · " + (r.members.size + 1)
      : "Campus online";
    $("room-roster").replaceChildren(
      ...(active
        ? [{name:r.name + " (you)"}, ...r.members.values()]
        : []
      ).map((player) => {
        const item = document.createElement("li");
        item.textContent = player.name;
        if (player.id) {
          const challenge = document.createElement("button");
          challenge.type = "button";
          challenge.textContent = "Challenge";
          challenge.setAttribute("aria-label","Challenge " + player.name + " to race");
          challenge.dataset.challenge = player.id;
          challenge.hidden = true;
          item.append(challenge);
        }
        return item;
      }),
    );
    renderSettings();
  }));
  const setName = (value) => {
    const name = value.trim().slice(0, 24) || nickname;
    nameField.value = welcomeName.value = name;
    saved("name", name);
    room.name = name;
  };
  nameField.onchange = () => {
    setName(nameField.value);
    room.emit();
  };
  sim.onArrival = () => {
    setName(welcomeName.value);
    room.enter(room.name);
  };
  window.addEventListener("pagehide", () => room.leave());
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && document.body.classList.contains("exploring"))
      room.enter(nameField.value);
  });
  const picker = $("level-dialog");
  const choices = [...picker.querySelectorAll("[data-level]")];
  let selectLevel;
  const chooseLevel = (mode, accept) => {
    picker.querySelector(".close").title = "Cancel (Esc)";
    const run = mode === "run";
    selectLevel = accept;
    picker.dataset.mode = mode;
    $("level-title").textContent = run ? "Choose your run" : "Campus traffic";
    $("level-intro").textContent = run
      ? "Choose your traffic level. Try to beat the bell, or take the scenic route."
      : "Choose the traffic on your campus.";
    for (const button of choices) {
      const key = button.dataset.level;
      button.hidden = run && key === "quiet";
      const active = sim.activity.settings;
      const preset = trafficLevels[key];
      const selected = !run && sim.activityEnabled && active.density === preset.density &&
        active.speed === preset.speed && active.scooters === preset.scooters &&
        active.madness === preset.madness;
      button.classList.toggle("current", selected);
      if (selected) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    openDialog("level-dialog");
    choices.find(button => !button.hidden).focus({preventScroll:true});
  };
  for (const button of choices) button.onclick = () => {
    picker.close();
    sim.setPanel(false);
    selectLevel(button.dataset.level);
    sim.canvas.focus({preventScroll:true});
    sim.captureMouse();
  };
  picker.addEventListener("keydown", (event) => {
    const button = choices.find(b => !b.hidden && b.dataset.shortcut === event.key);
    if (!button || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    button.click();
  });
  $("traffic-quick").hidden = false;
  $("traffic-quick").onclick = () => chooseLevel("traffic", applyExploreTraffic);
  renderSettings();
  return chooseLevel;
}
