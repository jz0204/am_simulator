import { normalizeLook } from "./wardrobe.js";
import { RoomRelay } from "./room-relay.js";
import { Peer } from "peerjs";
import { inWorld } from "./world.js";
const prefix = "aggieland-v2-",
  alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const validCode = (code) =>
  typeof code === "string" && /^[A-HJ-NP-Z2-9]{8}$/.test(code);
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
  p.length === 4 &&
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
        (a.length === 9 || a.length === 10) &&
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
  open(host, name, code) {
    this.leave();
    this.role = host ? "hosting" : "joining";
    this.name = nameFor(name);
    this.code = host ? token() : code;
    const endpoint =
      document.querySelector('meta[name="campus-relay"]')?.content ||
      import.meta.env.VITE_ROOM_RELAY_URL;
    const id = host ? prefix + this.code : prefix + "guest-" + token();
    const peer = (this.peer = endpoint
      ? new RoomRelay(id, endpoint)
      : new Peer(id));
    this.emit("Connecting…");
    const fail = (message) => {
      if (this.peer === peer) this.leave(message);
    };
    this.timeout = setTimeout(
      () =>
        fail("Connection timed out. Check the code or try another network."),
      18000,
    );
    peer.on("error", (e) => {
      if (e.type === "peer-unavailable" && this.role === "host") return;
      fail(
        e.type === "room-full"
          ? "This room is full."
          : e.type === "peer-unavailable"
            ? "Room unavailable. Check that the host is still playing."
            : e.type === "unavailable-id"
              ? "That room code is in use. Create another room."
              : "Couldn’t connect to the room service. Try again.",
      );
    });
    peer.on("close", () => fail("The connection closed."));
    peer.on("disconnected", () => {
      if (!peer.destroyed && this.peer === peer) {
        try {
          peer.reconnect();
        } catch {
          fail("Room service disconnected.");
        }
      }
    });
    peer.on("connection", (c) => {
      if (
        this.peer !== peer ||
        this.role !== "host" ||
        this.connections.size >= 7 ||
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
        this.connections.delete(c.peer);
        this.members.delete(c.peer);
        this.emit();
      };
      c.on("close", drop);
      c.on("error", drop);
      c.on("data", (msg) => {
        if (
          this.peer !== peer ||
          this.connections.get(c.peer) !== c ||
          !poseOK(msg?.pose)
        )
          return;
        last = performance.now();
        const isNew = !this.members.has(c.peer);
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
      const c = (this.uplink = peer.connect(prefix + code, {
        reliable: true,
        serialization: "json",
      }));
      c.on("error", () => fail("The room connection failed."));
      c.on("close", () => fail("The host closed the room."));
      c.on("open", () => this.sendPose(c));
      c.on("data", (msg) => {
        if (this.peer !== peer) return;
        if (msg?.type === "full") {
          fail("This room is full.");
          return;
        }
        if (
          msg?.type !== "state" ||
          !worldOK(msg.world) ||
          !Array.isArray(msg.players) ||
          msg.players.length > 8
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
        const hostMember = members.get(prefix + code);
        if (!hostMember) return;
        const signature = [...members.keys()].join("|");
        this.members = members;
        if (this.role === "joining") {
          this.role = "guest";
          this.sim.arriveAtRoom(hostMember.pose);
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
    clearTimeout(this.timeout);
    this.lastState = performance.now();
    this.emit("");
    this.timer = setInterval(() => this.tick(), 125);
    this.sim.invalidate();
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
        this.leave("The host stopped responding.");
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
  leave(message = "") {
    const peer = this.peer;
    this.peer = null;
    clearInterval(this.timer);
    clearTimeout(this.timeout);
    this.role = "solo";
    this.code = "";
    this.id = "";
    this.signature = "";
    this.connections.clear();
    this.members.clear();
    this.uplink = null;
    peer?.destroy();
    this.sim.leaveRoom?.();
    this.emit(message);
  }
}
