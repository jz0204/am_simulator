import { normalizeLook } from "./wardrobe.js";
import { RoomRelay } from "./room-relay.js";
import { CampusLink } from "./campus-link.js";
import { Peer } from "peerjs";
import { inWorld } from "./world.js";
const publicId = "aggieland-v3-campus",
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
function settingsOK(s) {
  return (
    s &&
    [0, 0.5, 1, 1.5].includes(s.density) &&
    [0.5, 1, 1.5, 2].includes(s.speed) &&
    typeof s.madness === "boolean" &&
    typeof s.enabled === "boolean"
  );
}
const positions = new Set([1, 2, 4]);
function worldOK(w) {
  return (
    w &&
    Number.isFinite(w.clock) &&
    w.clock >= 0 &&
    settingsOK(w.settings) &&
    Array.isArray(w.delays) &&
    w.delays.length <= 80 &&
    w.delays.every((n) => Number.isFinite(n) && n >= 0) &&
    (w.busOffsets === undefined ||
      (Array.isArray(w.busOffsets) &&
        w.busOffsets.length === w.delays.length &&
        w.busOffsets.every(
          (n) => Number.isFinite(n) && Math.abs(n) <= 3.15,
        ))) &&
    Array.isArray(w.actors) &&
    w.actors.length <= 320 &&
    w.actors.every(
      (a) =>
        Array.isArray(a) &&
        (a.length === 9 || a.length === 10 || a.length === 13) &&
        a.every(Number.isFinite) &&
        positions.has(a[1]) &&
        inWorld(a[2], a[3], -200),
    )
  );
}
export class CampusRoom {
  constructor(sim, changed) {
    this.sim = sim;
    this.changed = changed;
    this.connections = new Map();
    this.members = new Map();
    this.status = "";
    this.role = "solo";
  }
  emit(message) {
    if (message !== undefined) this.status = message;
    this.changed(this);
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
    const id = host ? publicId : "aggieland-v3-guest-" + token();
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
        this.emit();
      };
      c.on("close", drop);
      c.on("error", drop);
      c.on("data", (msg) => {
        if (this.peer !== peer || this.connections.get(c.peer) !== c) return;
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
          msg?.type === "contact" &&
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
          look: playerLook(msg.look),
        });
        if (isNew) this.emit();
      });
      c.lastSeen = () => last;
    });
    peer.on("open", (id) => {
      if (this.peer !== peer) return;
      this.id = id;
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
          ["bell", "fender", "rider", "pedestrian"].includes(msg.sound) &&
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
        if (
          this.role === "guest" &&
          msg?.type === "knocked" &&
          Number.isSafeInteger(msg.id) &&
          this.sim.trip?.status === "active"
        ) {
          this.sim.trip.knocked.add(msg.id);
          return;
        }
        if (msg?.type === "full") {
          retry();
          return;
        }
        if (
          msg?.type !== "state" ||
          !worldOK(msg.world) ||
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
              look: playerLook(p.look),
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
        this.lastState = performance.now();
        this.sim.receiveWorld(msg.world);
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
  sendPose(c) {
    if (c?.open)
      c.send({
        name: this.name,
        pose: this.sim.roomPose(),
        look: this.sim.look,
      });
  }
  tick() {
    if (this.role === "guest") {
      if (performance.now() - this.lastState > 40000) {
        this.retry();
        return;
      }
      this.sendPose(this.uplink);
      return;
    }
    const now = performance.now();
    if (document.hidden && this.members.size && this.lastTick)
      this.sim.simulate(Math.min(0.5, (now - this.lastTick) / 1000));
    this.lastTick = now;
    const players = [
      {
        id: this.id,
        name: this.name,
        pose: this.sim.roomPose(),
        look: this.sim.look,
      },
      ...this.members.values(),
    ];
    for (const [id, c] of this.connections) {
      if (performance.now() - c.lastSeen() > 45000) {
        c.close();
        continue;
      }
      const player = this.members.get(id);
      if (!c.open || !player || c.bufferSize > 1) continue;
      c.send({
        type: "state",
        players,
        world: this.sim.shareWorld(player.pose),
      });
    }
    if (this.members.size) this.sim.invalidate();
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
    this.uplink = null;
    peer?.destroy();
    this.sim.leaveRoom?.();
    this.lastTick = 0;
  }
}
