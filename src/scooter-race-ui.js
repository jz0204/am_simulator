import { classes } from "./class-change.js";
import { canChallenge, challengeRange } from "./scooter-race.js";

export function setupRaceUI(sim) {
  const room = sim.room,
    el = (id) => document.getElementById(id);
  const hud = el("race-hud"),
    status = el("race-status");
  const action = el("race-action"),
    dismiss = el("race-dismiss");
  let race,
    target,
    notice = "",
    noticeUntil = 0,
    lastDraw = "";
  function render() {
    let title = "",
      primary = "",
      secondary = "";
    if (race) {
      title = race.name;
      if (race.phase === "incoming") {
        title += " challenges you to a scooter race";
        primary = "Accept";
        secondary = "Decline";
      } else if (race.phase === "offered") {
        title = "Challenged " + title;
        secondary = "Cancel";
      } else if (race.phase === "running") {
        title = "Racing " + title + " · " + classes[race.course].room;
      } else title = "Starting race with " + title;
    } else {
      if (notice && Date.now() < noticeUntil) {
        title = notice;
        secondary = "Dismiss";
      }
      if (room.available() && target) {
        primary = title ? "Challenge " + target.name : "Challenge to race";
        if (!title) title = "Nearby Aggie · " + target.name;
      }
    }
    const key = JSON.stringify([title, primary, secondary]);
    if (key === lastDraw) return;
    lastDraw = key;
    hud.hidden = !title;
    status.textContent = title;
    action.textContent = primary;
    action.hidden = !primary;
    dismiss.textContent = secondary;
    dismiss.hidden = !secondary;
  }
  function clear(message) {
    const staged = race && sim.trip?.raceToken === race.token;
    race = null;
    sim.racePending = false;
    if (staged) {
      delete sim.trip.raceToken;
      if (sim.runCountdown) el("run-countdown").close();
      sim.runCountdown = false;
      el("class-end").click();
    }
    notice = message;
    noticeUntil = Date.now() + 7000;
    render();
  }
  sim.onRaceDisconnect = () => {
    target = null;
    if (race) clear("Race ended · connection lost");
    else render();
  };
  sim.onRaceExit = () => {
    if (race) room.raceAction("leave", race.token);
  };
  const visible = (p) =>
    p?.available &&
    canChallenge([sim.player.x, sim.player.z], p.pose, sim.campus.blocked);
  el("room-roster").addEventListener("click", (event) => {
    const button = event.target.closest("[data-challenge]");
    if (!button || race || !room.available()) return;
    const player = room.members.get(button.dataset.challenge);
    if (!visible(player)) return;
    target = player;
    notice = "";
    el("room-dialog").close();
    action.click();
  });
  sim.raceTick = () => {
    if (el("room-dialog").open) {
      for (const button of el("room-roster").querySelectorAll(
        "[data-challenge]",
      ))
        button.hidden =
          Boolean(race) ||
          !room.available() ||
          !visible(room.members.get(button.dataset.challenge));
    }
    if (!race) {
      target = null;
      let best = challengeRange;
      if (room.available())
        for (const p of room.members.values()) {
          if (!p.available) continue;
          const d = Math.hypot(
            sim.player.x - p.pose[0],
            sim.player.z - p.pose[1],
          );
          if (d <= best && visible(p)) {
            best = d;
            target = p;
          }
        }
    } else if (race.phase === "countdown") {
      const left = Math.ceil((race.go - Date.now()) / 1000);
      if (left <= 0) {
        race.phase = "running";
        sim.releaseRace();
      } else el("run-beat").textContent = String(Math.min(3, left));
    } else if (race.phase === "offered" && Date.now() > race.deadline) {
      clear("Challenge expired");
    }
    render();
  };
  action.onclick = () => {
    if (race?.phase === "incoming") {
      if (!room.available()) {
        dismiss.click();
        return;
      }
      race.phase = "accepted";
      room.raceAction("accept", race.token);
    } else if (!race && room.available() && visible(room.members.get(target?.id))) {
      race = {
        token: crypto.randomUUID(),
        phase: "offered",
        other: target.id,
        name: target.name,
        deadline: Date.now() + 22000,
      };
      sim.racePending = true;
      room.raceAction("invite", race.token, target.id);
    }
    render();
  };
  dismiss.onclick = () => {
    if (race) {
      const token = race.token;
      clear("");
      room.raceAction("leave", token);
    } else {
      notice = "";
      render();
    }
  };
  sim.onRace = (event) => {
    if (!event || typeof event.token !== "string") return;
    if (event.phase === "invite" && event.lane === 1 && !race) {
      if (!room.available()) {
        room.raceAction("leave", event.token);
        return;
      }
      const p = room.members.get(event.other);
      if (!p) {
        room.raceAction("leave", event.token);
        return;
      }
      race = {
        token: event.token,
        phase: "incoming",
        name: p.name,
        other: p.id,
      };
      sim.racePending = true;
    }
    if (!race || event.token !== race.token) return;
    if (event.phase === "end") {
      const message = event.winner
        ? (event.winner === room.id ? "You won!" : race.name + " won!") +
          " · " +
          event.reason
        : event.reason;
      clear(message);
      return;
    }
    if (
      event.phase === "prepare" &&
      !room.available() &&
      !sim.trip?.raceToken
    ) {
      room.raceAction("leave", race.token);
      return;
    }
    if (
      event.phase === "prepare" &&
      event.other === race.other &&
      (race.phase === "accepted" || race.phase === "offered") &&
      classes[event.course] &&
      room.available()
    ) {
      race.phase = "loading";
      race.course = event.course;
      for (const d of document.querySelectorAll("dialog[open]")) d.close();
      sim.setPanel(false);
      sim.prepareRace(event.course, event.lane, race.token, event.finish);
      const token = race.token;
      sim.campus
        .prepareView(sim.camera.position, sim.player, sim.profile)
        .then(() => {
          if (race?.token === token && race.phase === "loading")
            room.raceAction("ready", token);
        })
        .catch(() => {
          if (race?.token === token) room.raceAction("leave", token);
        });
    } else if (event.phase === "go" && race.phase === "loading") {
      race.go = event.go - (room.hostOffset || 0);
      race.phase = "countdown";
    }
    render();
  };
}
