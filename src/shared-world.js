import { CollisionGrid } from "./collisions.js";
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
    this.playerGrid = new CollisionGrid();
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
  update(dt) {
    const s = this.sim,
      members = s.room?.members || new Map(),
      alpha = 1 - Math.exp(-Math.max(0.016, dt) * 15);
    this.playerGrid.clear();
    if (!members.size && !this.people.size) return;
    for (const [id, p] of this.people)
      if (!members.has(id)) {
        this.people.delete(id);
        if (!p.avatar) continue;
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
      }
    for (const {
      id,
      name,
      look,
      pose: [x, z, yaw, rideFlag, pitch, roll, height, tuck],
    } of members.values()) {
      // Three.js skips a subtree only when visible is the boolean false.
      const riding = rideFlag === 1;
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
          avatar: null,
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
        p.avatar?.setName(name);
      }
      p.airHeight = height || 0;
      p.mode = riding ? SCOOTER : FOOT;
      this.playerGrid.add(p);
      const eye = s.camera.position;
      const range = s.walking ? 185 : 550;
      if ((eye.x - p.x) ** 2 + (eye.z - p.z) ** 2 > range ** 2) {
        if (p.avatar) p.avatar.root.visible = false;
        continue;
      }
      p.avatar ??= skin(s.scene, id, name, look);
      // Once interpolation settles, keep the standing rig exactly as drawn.
      const settled = Math.abs(p.x-x)+Math.abs(p.z-z)+Math.abs(blendAngle(p.visualYaw,yaw,1)-p.visualYaw) < 0.0001;
      const idle = settled && pitch === undefined && p.mode === p.drawnMode;
      if (idle && p.wasIdle && !p.settling && p.avatar.root.visible) continue;
      p.drawnMode = p.mode;
      p.wasIdle = idle;
      p.position.set(p.x, s.campus.walkHeight(p.x, p.z), p.z);
      p.avatar.root.visible = true;
      p.settling = p.avatar.pose(
        p.position,
        p.visualYaw,
        Math.hypot(p.x - oldX, p.z - oldZ),
        riding,
        0,
        pitch === undefined ? null : { pitch, roll, height, tuck },
        0, dt,
      );
    }
  }
}
