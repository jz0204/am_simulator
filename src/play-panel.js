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
    lastRole = "solo",
    local = { ...sim.activity.settings, enabled: sim.activityEnabled };
  const renderSettings = () => {
    const s = sim.activity.settings,
      guest = sim.room?.role === "guest",
      key = [s.speed, s.density, s.madness, sim.activityEnabled, guest].join(
        ",",
      );
    if (key === signature) return;
    signature = key;
    $("traffic-settings").disabled = guest;
    $("host-controls").hidden = !guest;
    $("traffic-speed").value = String(s.speed);
    $("traffic-density").value = String(s.density);
    document.querySelector(
      'input[name="traffic-mode"][value="' +
        (s.madness ? "madness" : "normal") +
        '"]',
    ).checked = true;
    $("campus-activity").checked = sim.activityEnabled;
    $("traffic-description").textContent = s.madness
      ? "Scooter riders rush to class, squeeze past walkers and pile up at crossings."
      : "Cars, buses, pedestrians and scooter riders follow campus routes.";
  };
  $("traffic-settings").onchange = () => {
    if (sim.room?.role === "guest") return;
    const s = {
      speed: Number($("traffic-speed").value),
      density: Number($("traffic-density").value),
      madness: $("scooter-madness").checked,
    };
    sim.activity.configure(s);
    sim.setActivity($("campus-activity").checked);
    local = { ...s, enabled: sim.activityEnabled };
    renderSettings();
    sim.invalidate();
  };
  sim.onRoomSettings = renderSettings;
  const nameField = $("player-name");
  nameField.value =
    saved("name") ||
    "Aggie " +
      String(1000 + (crypto.getRandomValues(new Uint16Array(1))[0] % 9000));
  const room = (sim.room = new CampusRoom(sim, (r) => {
    const active = r.role === "host" || r.role === "guest";
    if (lastRole === "guest" && r.role !== "guest") {
      const { enabled, ...traffic } = local;
      sim.activity.configure(traffic);
      sim.setActivity(enabled);
    }
    lastRole = r.role;
    $("room-status").textContent = active
      ? "Exploring the public campus"
      : r.status;
    $("room-open").classList.toggle("is-live", active);
    $("room-nav-label").textContent = active
      ? "Campus · " + (r.members.size + 1)
      : "Campus online";
    $("room-roster").replaceChildren(
      ...(active
        ? [r.name + " (you)", ...[...r.members.values()].map((p) => p.name)]
        : []
      ).map((name) => {
        const item = document.createElement("li");
        item.textContent = name;
        return item;
      }),
    );
    renderSettings();
  }));
  nameField.onchange = () => {
    nameField.value = nameField.value.trim().slice(0, 24) || "Aggie";
    saved("name", nameField.value);
    room.name = nameField.value;
    room.emit();
  };
  sim.onArrival = () => room.enter(nameField.value);
  window.addEventListener("pagehide", () => room.leave());
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && document.body.classList.contains("exploring"))
      room.enter(nameField.value);
  });
  renderSettings();
}
