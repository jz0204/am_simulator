import { normalizeLook } from "./wardrobe.js";
import { RoomRelay } from "./room-relay.js";
import { CampusLink } from "./campus-link.js";
import { RaceHost } from "./scooter-race.js";
import { classes } from "./class-change.js";
import { Peer } from "peerjs";
import { inWorld } from "./world.js";
const publicId = "aggieland-v5-campus",
  alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const token = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(8)),
    (n) => alphabet[n % 32],
  ).join("");
const nameFor = (name) =>
  String(name ?? "")
    .trim()
    .slice(0, 24) || "Aggie";
const poseOK = (p) =>
  Array.isArray(p) &&
  (p.length === 4 ||
    (p.length === 8 &&
      Math.abs(p[4]) <= 2 &&
      Math.abs(p[5]) <= 2 &&
      p[6] >= 0 &&
      p[6] <= 3 &&
      p[7] >= 0 &&
      p[7] <= 1)) &&
  p.every(Number.isFinite) &&
  inWorld(p[0], p[1]) &&
  (p[3] === 0 || p[3] === 1);
function playerLook(look) {
  return Number.isInteger(look?.variant) &&
    look.variant >= 0 &&
    look.variant < 4 &&
    typeof look.shirt === "string" &&
    /^#[0-9a-f]{6}$/i.test(look.shirt)
    ? normalizeLook(look)
    : undefined;
}
export class CampusRoom {
  constructor(sim, changed) {
    this.sim = sim;
    this.changed = changed;
    this.connections = new Map();
    this.members = new Map();
    this.races = new RaceHost(
      id => id === this.id ? { pose: sim.roomPose(), available: this.available() } : this.members.get(id),
      (id, event) => id === this.id ? sim.onRace?.(event) : this.connections.get(id)?.send({type:"race-event", event}),
      () => [0,1,3,4][Math.floor(Math.random()*4)],
      course => sim.safePosition(...classes[course].entrance),
      Date.now, sim.campus.blocked,
    );
    this.status = "";
    this.role = "solo";
  }
  emit(message) {
    if (message !== undefined) this.status = message;
    this.changed(this);
  }
  available() {
    return this.sim.walking && !this.sim.trip && !this.sim.runCountdown;
  }
  raceAction(action, token, other) {
    const msg = {type:"race-action", action, token, other};
    if (this.role === "host") this.races.action(this.id,msg);
    else if (this.role === "guest") {
      if (action === "finish") this.sendPose(this.uplink);
      this.uplink?.send(msg);
    }
  }
  enter(name) {
    if (this.online) return;
    this.online = true;
    this.name = nameFor(name);
    this.attempt(true);
  }
  attempt(host) {
    if (!this.online) return;
    this.role = host ? "hosting" : "joining";
    const endpoint =
      document.querySelector('meta[name="campus-relay"]')?.content ||
      import.meta.env.VITE_ROOM_RELAY_URL;
    const id = host ? publicId : "aggieland-v5-guest-" + token();
    const httpBackup = !endpoint && (import.meta.env.VITE_CAMPUS_LINK === "1" || location.hostname.endsWith(".vercel.app"));
    let peer;
    try {
      peer = this.peer = endpoint ? new RoomRelay(id, endpoint) : new Peer(id);
    } catch {
      this.retry();
      return;
    }
    this.emit("Connecting to campus…");
    const retry = () => {
      if (this.peer === peer) this.retry();
    };
    this.timeout = setTimeout(retry, 18000);
    peer.on("error", (e) => {
      if (this.peer !== peer) return;
      if (e.type === "unavailable-id" && host) {
        this.disconnect();
        this.attempt(false);
      } else if (!(this.role === "host" && e.type === "peer-unavailable"))
        retry();
    });
    peer.on("close", retry);
    peer.on("disconnected", retry);
    peer.on("connection", (channel) => {
      const key = channel.metadata?.campusLink;
      const c = httpBackup && typeof key === "string" && /^[a-f0-9]{32}$/.test(key)
        ? new CampusLink(channel, key, 0) : channel;
      if (
        this.peer !== peer ||
        this.role !== "host" ||
        this.connections.has(c.peer)
      ) {
        c.on("open", () => {
          c.send({ type: "full" });
          setTimeout(() => c.close(), 160);
        });
        return;
      }
      this.connections.set(c.peer, c);
      let last = performance.now();
      const drop = () => {
        if (this.peer !== peer || this.connections.get(c.peer) !== c) return;
        this.connections.delete(c.peer);
        this.members.delete(c.peer);
        this.races.leave(c.peer);
        this.sim.invalidate();
        this.emit();
      };
      c.on("close", drop);
      c.on("error", drop);
      c.on("data", (msg) => {
        if (this.peer !== peer || this.connections.get(c.peer) !== c) return;
        if (msg?.type === "race-action") {
          this.races.action(c.peer,msg);
          return;
        }
        const member = this.members.get(c.peer);
        if (
          msg?.type === "bell" &&
          member?.pose[3] &&
          performance.now() >= (c.nextBell || 0)
        ) {
          c.nextBell = performance.now() + 600;
          this.broadcastSound("bell", member.pose[0], member.pose[1], c.peer);
          return;
        }
        if (
          msg?.type === "contact" && typeof msg.person === "string" &&
          member &&
          performance.now() >= (c.nextContact || 0)
        ) {
          c.nextContact = performance.now() + 180;
          this.sim.remoteContact?.(member, msg);
          return;
        }
        if (!poseOK(msg?.pose)) return;
        last = performance.now();
        const isNew = member?.name !== nameFor(msg.name);
        this.members.set(c.peer, {
          id: c.peer,
          name: nameFor(msg.name),
          pose: msg.pose,
          stamp: Number.isSafeInteger(msg.stamp) ? msg.stamp : undefined,
          spawn: Number.isSafeInteger(msg.spawn) ? msg.spawn : undefined,
          look: playerLook(msg.look),
          available: msg.available === true,
        });
        if (isNew || !Number.isSafeInteger(msg.stamp) || member?.stamp !== msg.stamp) this.sim.invalidate();
        if (isNew) this.emit();
      });
      c.lastSeen = () => last;
    });
    peer.on("open", (id) => {
      if (this.peer !== peer) return;
      this.id = id;
      this.hostOffset = null;
      if (host) {
        this.role = "host";
        this.connected();
        return;
      }
      const key = httpBackup ? crypto.randomUUID().replaceAll("-", "") : null;
      const channel = peer.connect(publicId, {
        metadata: key ? { campusLink: key } : undefined,
        reliable: true,
        serialization: "json",
      });
      const c = this.uplink = key ? new CampusLink(channel, key, 1) : channel;
      c.on("error", retry);
      c.on("close", retry);
      c.on("open", () => this.sendPose(c));
      c.on("data", (msg) => {
        if (this.peer !== peer) return;
        if (
          this.role === "guest" &&
          msg?.type === "sound" &&
          msg.sound === "bell" &&
          Number.isFinite(msg.x) &&
          Number.isFinite(msg.z)
        ) {
          this.sim.hearCampus?.(msg.sound, msg.x, msg.z);
          return;
        }
        if (
          this.role === "guest" &&
          msg?.type === "push" &&
          Array.isArray(msg.force) &&
          msg.force.length === 4 &&
          msg.force.every((n) => Number.isFinite(n) && Math.abs(n) <= 60)
        ) {
          this.sim.receiveImpulse?.(msg.force);
          return;
        }
        if (msg?.type === "race-event" && this.role === "guest") {
          this.sim.onRace?.(msg.event);
          return;
        }
        if (msg?.type === "full") {
          retry();
          return;
        }
        if (
          msg?.type !== "state" ||
          !Array.isArray(msg.players) ||
          msg.players.length > 512
        )
          return;
        const members = new Map();
        for (const p of msg.players)
          if (
            p &&
            typeof p.id === "string" &&
            p.id !== this.id &&
            poseOK(p.pose)
          )
            members.set(p.id, {
              id: p.id,
              name: nameFor(p.name),
              pose: p.pose,
              stamp: Number.isSafeInteger(p.stamp) ? p.stamp : undefined,
              spawn: Number.isSafeInteger(p.spawn) ? p.spawn : undefined,
              look: playerLook(p.look),
              available: p.available === true,
            });
        const hostMember = members.get(publicId);
        if (!hostMember) return;
        const signature = [...members.values()]
          .map((p) => p.id + p.name)
          .join("|");
        this.members = members;
        if (this.role === "joining") {
          this.role = "guest";
          this.connected();
        }
        if (Number.isFinite(msg.hostTime)) {
          const offset = msg.hostTime - Date.now();
          this.hostOffset = Math.max(this.hostOffset ?? offset, offset);
        }
        this.lastState = performance.now();
        this.sim.invalidate();
        if (this.signature !== signature) {
          this.signature = signature;
          this.emit();
        }
      });
    });
  }
  connected() {
    this.attempts = 0;
    clearTimeout(this.timeout);
    this.lastState = performance.now();
    this.emit("");
    this.timer = setInterval(() => this.tick(), 125);
    this.sim.invalidate();
  }
  pushPlayer(id, force) {
    const peer = this.connections.get(id);
    if (
      !peer?.open ||
      force[2] < 5.9 ||
      performance.now() < (peer.nextFall || 0)
    )
      return false;
    peer.nextFall = performance.now() + 2350;
    peer.send({ type: "push", force });
    return true;
  }
  ringBell() {
    if (this.role === "guest") this.uplink?.send({ type: "bell" });
    else if (this.role === "host")
      this.broadcastSound(
        "bell",
        this.sim.player.x,
        this.sim.player.z,
        this.id,
      );
  }
  broadcastSound(sound, x, z, except) {
    if (this.role !== "host") return;
    if (
      except !== this.id &&
      Math.hypot(this.sim.player.x - x, this.sim.player.z - z) < 60
    )
      this.sim.hearCampus?.(sound, x, z);
    for (const [id, p] of this.members)
      if (id !== except && Math.hypot(p.pose[0] - x, p.pose[1] - z) < 60)
        this.connections.get(id)?.send({ type: "sound", sound, x, z });
  }
  localPresence() {
    const pose = this.sim.roomPose(), spawn = this.sim.spawnSerial || 0;
    const key = JSON.stringify([spawn, pose]);
    if (this.poseKey !== key) {
      this.poseKey = key;
      this.poseStamp = Math.max((this.poseStamp || 0) + 1, Math.round(performance.now()));
    }
    return { available: this.available(), name: this.name, look: this.sim.look,
      pose, stamp: this.poseStamp, spawn };
  }
  sendPose(c) {
    if (!c?.open) return;
    const message = this.localPresence();
    this.sendPresence(c, message, JSON.stringify(message));
  }
  sendPresence(c, message, key) {
    const now = performance.now();
    if (key === c.lastPresence && now - c.sentAt < 4500) return;
    c.lastPresence = key;
    c.sentAt = now;
    c.send(message.type === "state" ? {...message,hostTime:Date.now()} : message);
  }
  tick() {
    this.sim.raceTick?.();
    if (this.role === "guest") {
      if (performance.now() - this.lastState > 40000) {
        this.retry();
        return;
      }
      this.sendPose(this.uplink);
      return;
    }
    this.races.tick();
    if (!this.connections.size) return;
    const players = [
      { id: this.id, ...this.localPresence() },
      ...this.members.values(),
    ];
    const message = { type: "state", players };
    const key = JSON.stringify(message);
    for (const [id, c] of this.connections) {
      if (performance.now() - c.lastSeen() > 45000) {
        c.close();
        continue;
      }
      const player = this.members.get(id);
      if (!c.open || !player || c.bufferSize > 1) continue;
      this.sendPresence(c, message, key);
    }

  }
  retry() {
    this.disconnect();
    if (!this.online) return;
    this.emit("Reconnecting to campus…");
    this.attempts = Math.min(5, (this.attempts || 0) + 1);
    this.retryTimer = setTimeout(
      () => this.attempt(true),
      500 * 2 ** this.attempts + Math.random() * 800,
    );
  }
  leave() {
    this.online = false;
    this.disconnect();
    this.emit("");
  }
  disconnect() {
    const peer = this.peer;
    this.peer = null;
    clearTimeout(this.retryTimer);
    clearInterval(this.timer);
    clearTimeout(this.timeout);
    this.role = "solo";
    this.id = "";
    this.signature = "";
    this.uplink?.close();
    for (const link of this.connections.values()) link.close();
    this.connections.clear();
    this.members.clear();
    this.races.byRider.clear();
    this.sim.onRaceDisconnect?.();
    this.uplink = null;
    peer?.destroy();
    this.sim.leaveRoom?.();
  }
}
