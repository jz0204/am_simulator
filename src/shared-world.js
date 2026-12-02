import { fallPose } from "./impact.js";
import * as T from "three";
import { createPlayer } from "./player.js";
import { FOOT, SCOOTER } from "./mobility.js";

const blendAngle = (a, b, t) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const rounded = (x, scale = 10) => Math.round(x * scale) / scale;
const colors = ["#344b6b", "#4c6243", "#74394d", "#8b6148", "#53577c"];
function skin(scene, id, name, look) {
  const h = [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
  const avatar = createPlayer(
    scene,
    look?.shirt ?? colors[h % colors.length],
    look?.variant ?? h % 4,
    look,
  );
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 64;
  const c = canvas.getContext("2d");
  c.fillStyle = "#39262ce8";
  c.roundRect(1, 3, 382, 58, 22);
  c.fill();
  c.fillStyle = "#fff6e3";
  c.textAlign = "center";
  c.font = "500 32px sans-serif";
  c.fillText(name, 192, 43, 358);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const tag = new T.Sprite(
    new T.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  tag.position.y = 2.27;
  tag.scale.set(2.1, 0.35, 1);
  avatar.root.add(tag);
  avatar.setName = (value) => {
    c.clearRect(0, 0, 384, 64);
    c.beginPath();
    c.fillStyle = "#39262ce8";
    c.roundRect(1, 3, 382, 58, 22);
    c.fill();
    c.fillStyle = "#fff6e3";
    c.fillText(value, 192, 43, 358);
    texture.needsUpdate = true;
  };
  return avatar;
}
export class SharedWorld {
  constructor(sim) {
    this.sim = sim;
    this.people = new Map();
    this.traffic = new Map();
  }
  pose() {
    const s = this.sim,
      p = s.player;
    const lean = fallPose(
      s.activity.localBody,
      s.avatarYaw + Math.PI,
      s.recovery,
    );
    return [
      rounded(p.x, 100),
      rounded(p.z, 100),
      rounded(s.avatarYaw, 1000),
      Number(s.riding),
      ...(lean
        ? [lean.pitch, lean.roll, lean.height, lean.tuck].map((v) =>
            rounded(v, 100),
          )
        : []),
    ];
  }
  snapshot(pose) {
    const s = this.sim,
      a = s.activity,
      actors = [];
    for (const n of a.actors)
      if (!n.gone && Math.hypot(n.x - pose[0], n.z - pose[1]) < 530) {
        const fall = fallPose(n, n.yaw, n.recovery);
        actors.push([
          n.id,
          n.mode,
          rounded(n.x),
          rounded(n.z),
          rounded(n.yaw, 100),
          rounded(n.speed),
          n.shade,
          rounded(n.gait % 6.283),
          rounded(n.bump),
          rounded(fall?.height || 0, 100),
          ...(fall
            ? [fall.pitch, fall.roll, fall.tuck].map((v) => rounded(v, 100))
            : []),
        ]);
      }
    actors.sort(
      (a, b) =>
        Math.hypot(a[2] - pose[0], a[3] - pose[1]) -
        Math.hypot(b[2] - pose[0], b[3] - pose[1]),
    );
    return {
      actors: actors.slice(0, 320),
      clock: rounded(a.clock, 100),
      delays: s.transit.buses.map((b) => rounded(b.delay || 0, 100)),
      busOffsets: s.transit.buses.map((b) => rounded(b.pullout || 0, 100)),
      settings: { ...a.settings, enabled: s.activityEnabled },
    };
  }
  receive(w) {
    const s = this.sim,
      a = s.activity;
    a.clock = w.clock;
    s.transit.buses.forEach((b, i) => {
      b.delay = w.delays[i] || 0;
      b.pullout = w.busOffsets?.[i] || 0;
    });
    s.transit.update(w.clock);
    const settings = w.settings;
    Object.assign(a.settings, {
      density: settings.density,
      speed: settings.speed,
      madness: settings.madness,
    });
    s.activityEnabled = settings.enabled;
    s.onRoomSettings?.();
    const active = new Map();
    for (const [
      id,
      mode,
      x,
      z,
      yaw,
      speed,
      shade,
      gait,
      bump,
      airHeight = 0,
      pitch,
      roll,
      tuck,
    ] of w.actors) {
      const actor = this.traffic.get(id) || { id, x, z, yaw };
      Object.assign(actor, {
        mode,
        airHeight,
        remoteFall:
          pitch === undefined ? null : { pitch, roll, tuck, height: airHeight },
        proxy: true,
        tx: x,
        tz: z,
        tyaw: yaw,
        speed,
        shade,
        gait,
        bump,
      });
      active.set(id, actor);
    }
    this.traffic = active;
    a.actors = [...active.values()];
    s.invalidate();
  }
  update(dt) {
    const s = this.sim,
      members = s.room?.members || new Map(),
      alpha = 1 - Math.exp(-Math.max(0.016, dt) * 15);
    for (const [id, p] of this.people)
      if (!members.has(id)) {
        p.avatar.root.removeFromParent();
        const materials = new Set();
        p.avatar.root.traverse((o) => {
          if (o.isMesh) o.geometry.dispose();
          if (o.material) materials.add(o.material);
        });
        for (const m of materials) {
          m.map?.dispose();
          m.dispose();
        }
        this.people.delete(id);
      }
    for (const {
      id,
      name,
      look,
      pose: [x, z, yaw, riding, pitch, roll, height, tuck],
    } of members.values()) {
      let p = this.people.get(id);
      if (!p) {
        p = {
          x,
          z,
          yaw,
          proxy: true,
          playerControlled: true,
          playerId: id,
          name,
          visualYaw: yaw,
          position: new T.Vector3(),
          avatar: skin(s.scene, id, name, look),
        };
        this.people.set(id, p);
      }
      const oldX = p.x,
        oldZ = p.z,
        t = Math.hypot(p.x - x, p.z - z) > 18 ? 1 : alpha;
      p.x += (x - p.x) * t;
      p.z += (z - p.z) * t;
      p.visualYaw = blendAngle(p.visualYaw, yaw, t);
      p.yaw = p.visualYaw + Math.PI;
      p.vx = (p.x - oldX) / Math.max(0.016, dt);
      p.vz = (p.z - oldZ) / Math.max(0.016, dt);
      if (s.room?.role === "host")
        p.onImpulse ??= (...args) => s.room.pushPlayer(id, args);
      else p.onImpulse = null;
      if (p.name !== name) {
        p.name = name;
        p.avatar.setName(name);
      }
      p.airHeight = height || 0;
      p.mode = riding ? SCOOTER : FOOT;
      p.position.set(p.x, s.campus.walkHeight(p.x, p.z), p.z);
      p.avatar.root.visible = true;
      p.avatar.pose(
        p.position,
        p.visualYaw,
        Math.hypot(p.x - oldX, p.z - oldZ),
        riding,
        0,
        pitch === undefined ? null : { pitch, roll, height, tuck },
      );
    }
    for (const a of this.traffic.values()) {
      a.x += (a.tx - a.x) * alpha;
      a.z += (a.tz - a.z) * alpha;
      a.yaw = blendAngle(a.yaw, a.tyaw, alpha);
    }
    return [...this.people.values()];
  }
  clear() {
    this.traffic.clear();
    this.update(0);
  }
}
