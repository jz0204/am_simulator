import { CampusRoom, validCode } from "./rooms.js";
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
  const invited = new URL(location.href).searchParams
    .get("room")
    ?.toUpperCase();
  $("player-name").value = saved("name") || "";
  const room = (sim.room = new CampusRoom(sim, (r) => {
    const active = r.role === "guest" || r.role === "host",
      busy = r.role !== "solo";
    if (lastRole === "guest" && !busy) {
      const { enabled, ...traffic } = local;
      sim.activity.configure(traffic);
      sim.setActivity(enabled);
    }
    if (lastRole === "joining" && r.role === "guest") {
      $("room-dialog").close();
      updateMode();
    }
    lastRole = r.role;
    $("room-entry").hidden = busy;
    $("room-active").hidden = !active;
    $("room-leave").hidden = !busy;
    $("room-leave").textContent =
      r.role === "host" ? "Close room" : active ? "Leave room" : "Cancel";
    $("room-status").textContent = r.status;
    $("room-open").classList.toggle("is-live", active);
    $("room-nav-label").textContent = active
      ? "Room · " + (r.members.size + 1)
      : "Play together";
    if (active) {
      const url = new URL(location.href);
      url.searchParams.set("room", r.code);
      url.hash = "";
      const localFile = url.protocol === "file:";
      $("room-invite").value = localFile ? r.code : url.href;
      $("copy-room").textContent = localFile ? "Copy code" : "Copy link";
      $("active-code").textContent = r.code;
      const people = [
        r.name + " (you)",
        ...[...r.members.values()].map((p) => p.name),
      ];
      $("room-roster").replaceChildren(
        ...people.map((n) => {
          const li = document.createElement("li");
          li.textContent = n;
          return li;
        }),
      );
    }
    renderSettings();
  }));
  const open = (host, code) => {
    const name = $("player-name").value.trim().slice(0, 24);
    saved("name", name);
    try {
      room.open(host, name, code);
    } catch {
      room.leave("Multiplayer requires a browser with WebRTC support.");
    }
  };
  $("room-create").onclick = () => open(true);
  $("room-join-form").onsubmit = (e) => {
    e.preventDefault();
    const code = $("room-code").value.trim().toUpperCase();
    if (!validCode(code)) {
      room.emit("Enter the eight-character room code from your host.");
      return;
    }
    open(false, code);
  };
  $("room-leave").onclick = () => room.leave();
  $("copy-room").onclick = async () => {
    const field = $("room-invite");
    try {
      await navigator.clipboard.writeText(field.value);
      room.emit(
        location.protocol === "file:"
          ? "Room code copied."
          : "Invite link copied.",
      );
    } catch {
      field.select();
      room.emit("Select and copy the invite link.");
    }
  };
  window.addEventListener("pagehide", () => room.leave());
  renderSettings();
  if (validCode(invited)) {
    $("room-code").value = invited;
    sim.onArrival = () => openDialog("room-dialog");
  }
}
