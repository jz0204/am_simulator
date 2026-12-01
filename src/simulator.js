import { bounds, inWorld } from "./world.js";
import { CampusActivity, StreetNetwork, Transit, clamp } from "./mobility.js";
import { makeTrafficModels, scooterBars } from "./traffic-models.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCampus } from "./campus.js";

const rad = Math.PI / 180,
  up = new T.Vector3(0, 1, 0);
const lighting = {
  Afternoon: {
    sky: "#90bdcf",
    horizon: "#e0e2cf",
    fog: "#d8dccb",
    sun: "#fff1d6",
    ground: "#a5a18a",
    dir: [-0.88, 0.65, 0.68],
    strength: 1.95,
    ambient: 1.39,
  },
  "Golden hour": {
    sky: "#abb5cb",
    horizon: "#f3cc9d",
    fog: "#e4c69f",
    sun: "#ffd3a0",
    ground: "#9c8b76",
    dir: [-0.92, 0.37, 0.5],
    strength: 2.65,
    ambient: 1.32,
  },
  "Blue hour": {
    sky: "#485d87",
    horizon: "#c2aec1",
    fog: "#9c98aa",
    sun: "#edbba5",
    ground: "#686777",
    dir: [-0.87, 0.2, -0.3],
    strength: 1.12,
    ambient: 1.09,
  },
};
function makeSky() {
  return new T.Mesh(
    new T.SphereGeometry(14500, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new T.Color() },
        horizon: { value: new T.Color() },
        solar: { value: new T.Vector3() },
      },
      vertexShader:
        "varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: [
        "varying vec3 dir;uniform vec3 zenith;uniform vec3 horizon;uniform vec3 solar;",
        "float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
        "float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}",
        "void main(){vec3 d=normalize(dir);float h=max(d.y,0.);vec3 col=mix(horizon,zenith,pow(h,.46));",
        "vec2 p=d.xz/max(.08,d.y+.13)*vec2(1.1,2.4);float n=noise(p*3.)*.55+noise(p*8.)*.29+noise(p*22.)*.16;",
        "col=mix(col,vec3(.90,.88,.79),smoothstep(.53,.78,n)*smoothstep(.0,.14,h)*.40);",
        "float s=max(dot(d,normalize(solar)),0.);col+=vec3(.46,.35,.22)*pow(s,35.)+vec3(1.5,1.35,1.)*smoothstep(.9996,.99992,s);gl_FragColor=vec4(col,1.);",
        "#include <tonemapping_fragment>",
        "#include <colorspace_fragment>",
        "}",
      ].join("\n"),
    }),
  );
}
export class Simulator {
  static async create(canvas, data, onState) {
    const sim = new Simulator(canvas, onState);
    sim.campus = await createCampus(
      sim.scene,
      sim.renderer,
      data,
      sim.profile,
      () => sim.invalidate(),
    );
    sim.network = new StreetNetwork(data.network);
    sim.transit = new Transit(data.routes);
    sim.activity = new CampusActivity(
      sim.network,
      sim.transit,
      sim.campus.ground,
      sim.campus.blocked,
      makeTrafficModels(sim.scene),
    );
    sim.bars = scooterBars();
    sim.camera.add(sim.bars);
    sim.scene.add(sim.camera);
    return sim;
  }
  constructor(canvas, onState) {
    this.canvas = canvas;
    this.onState = onState;
    this.touch = matchMedia("(pointer:coarse)").matches;
    this.quality = "auto";
    this.motionRatio = 1.25;
    this.moving = false;
    this.activeFrames = 0;
    this.frameAverage = 16.7;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: !this.touch,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.shadowMap.enabled = this.profile !== "mobile";
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0xe1decf, 0.00039);
    this.sky = makeSky();
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 1000;
    this.scene.add(this.sky);
    this.hemi = new T.HemisphereLight(0xfff1d8, 0x979785, 1.5);
    this.scene.add(this.hemi);
    this.sun = new T.DirectionalLight(0xfff3e1, 2);
    this.sun.castShadow = true;
    this.scene.add(this.sun, this.sun.target);
    Object.assign(this.sun.shadow.camera, {
      near: 1,
      far: 1800,
      left: -365,
      right: 365,
      top: 365,
      bottom: -365,
    });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.24;
    this.sun.shadow.bias = -0.00012;
    this.camera = new T.PerspectiveCamera(47, 1, 0.24, 16500);
    this.camera.rotation.order = "YXZ";
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.rotateSpeed = 0.61;
    this.controls.zoomSpeed = 0.88;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 1450;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = 1.49;
    this.controls.addEventListener("change", () => this.invalidate());
    this.controls.addEventListener("start", () => {
      this.dragging = true;
      canvas.focus({ preventScroll: true });
      canvas.classList.add("dragging");
    });
    this.controls.addEventListener("end", () => {
      this.dragging = false;
      canvas.classList.remove("dragging");
      this.invalidate();
    });
    this.keys = new Set();
    this.stick = { x: 0, z: 0 };
    this.walking = false;
    this.riding = false;
    this.scooterSpeed = 0;
    this.activityEnabled = true;
    this.paveX = Infinity;
    this.paveZ = Infinity;
    this.invalidate();
    this.last = 0;
    this.point = new T.Vector3();
    this.direction = new T.Vector3();
    this.shadowCenter = new T.Vector2(Infinity, Infinity);
    this.lightDir = new T.Vector3();
    this.setLight("Golden hour");
    this.reduced = matchMedia("(prefers-reduced-motion:reduce)").matches;
    this.resize = new ResizeObserver(() => this.resizeCanvas());
    this.resize.observe(canvas);
    this.bindLook();
    this.resizeCanvas();
  }
  get profile() {
    return this.quality === "auto"
      ? this.touch
        ? "mobile"
        : "high"
      : this.quality;
  }
  schedule() {
    if (
      this.renderFrame &&
      !this.inFrame &&
      !this.framePending &&
      !document.hidden
    ) {
      this.framePending = requestAnimationFrame(this.renderFrame);
    }
  }
  invalidate() {
    this.dirty = true;
    this.schedule();
  }
  setQuality(quality) {
    if (!["auto", "balanced", "high", "ultra"].includes(quality)) return;
    this.quality = quality;
    this.renderer.shadowMap.enabled = this.profile !== "mobile";
    const sizes = { mobile: 512, balanced: 1024, high: 2048, ultra: 4096 };
    const shadowSize = Math.min(
      sizes[this.profile],
      this.renderer.capabilities.maxTextureSize,
    );
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.shadowCenter.x = Infinity;
    this.resizeCanvas();
  }
  resizeCanvas() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.viewWidth = w;
    this.viewHeight = h;
    const native = window.devicePixelRatio || 1;
    const pixels = {
      mobile: 1050000,
      balanced: 1700000,
      high: 8500000,
      ultra: 16777216,
    }[this.profile];
    const requested =
      this.profile === "mobile"
        ? Math.min(native, this.moving ? this.motionRatio : 1.75)
        : this.quality === "ultra"
          ? Math.max(native, 1.5)
          : this.quality === "balanced"
            ? Math.min(native, 1)
            : native;
    const ratio = Math.min(
      requested,
      Math.sqrt(pixels / (w * h)),
      this.renderer.capabilities.maxTextureSize / Math.max(w, h),
    );
    this.renderer.setDrawingBufferSize(w, h, ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }
  bindLook() {
    let last = null;
    this.canvas.addEventListener("pointerdown", (e) => {
      this.canvas.focus({ preventScroll: true });
      if (!this.walking || last || e.button !== 0) return;
      this.looking = true;
      last = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add("dragging");
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.walking || !last || e.pointerId !== last.id) return;
      this.yaw -= (e.clientX - last.x) * 0.004;
      this.pitch = T.MathUtils.clamp(
        this.pitch - (e.clientY - last.y) * 0.0034,
        -1.27,
        1.3,
      );
      last.x = e.clientX;
      last.y = e.clientY;
      this.invalidate();
    });
    const end = (e) => {
      if (last?.id === e.pointerId) {
        this.looking = false;
        this.invalidate();
        last = null;
        this.canvas.classList.remove("dragging");
      }
    };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
    this.canvas.addEventListener("lostpointercapture", end);
    window.addEventListener("blur", () => this.clearInput());
    document.addEventListener("visibilitychange", () => {
      this.clearInput();
      this.last = this.simLast = 0;
      clearTimeout(this.ambientTimer);
      if (!document.hidden) this.invalidate();
    });
  }
  clearInput() {
    this.scooterSpeed = 0;
    this.keys.clear();
    this.stick.x = this.stick.z = 0;
  }
  setLight(name) {
    const l = lighting[name];
    if (!l) return;
    this.sky.material.uniforms.zenith.value.set(l.sky);
    this.sky.material.uniforms.horizon.value.set(l.horizon);
    this.lightDir.set(...l.dir).normalize();
    this.sky.material.uniforms.solar.value.copy(this.lightDir);
    this.sun.color.set(l.sun);
    this.sun.intensity = l.strength;
    this.hemi.color.set(name === "Blue hour" ? "#b6c7e7" : "#e0e8ec");
    this.hemi.groundColor.set(l.ground);
    this.hemi.intensity = l.ambient;
    this.scene.fog.color.set(l.fog);
    this.shadowCenter.x = Infinity;
    this.invalidate();
  }
  preset(place) {
    const [distance, bearing, angle] = place.orbit;
    const range = distance * Math.max(1, 1.02 / this.camera.aspect);
    const target = new T.Vector3(
      place.x,
      this.campus.ground(place.x, place.z) + place.height,
      place.z,
    );
    const pos = target
      .clone()
      .add(
        new T.Vector3(
          Math.sin(bearing * rad) * Math.cos(angle * rad),
          Math.sin(angle * rad),
          -Math.cos(bearing * rad) * Math.cos(angle * rad),
        ).multiplyScalar(range),
      );
    return { target, pos };
  }
  visit(place, animate = true) {
    this.following = null;
    this.place = place;
    this.clearInput();
    this.transition = null;
    if (this.walking) {
      this.spawn(...place.walk, ...place.look);
      return;
    }
    const { pos, target } = this.preset(place);
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    if (animate && !this.reduced) {
      this.transition = {
        start: performance.now(),
        duration: Math.min(
          1400,
          620 + pos.distanceTo(this.camera.position) * 0.42,
        ),
        a: this.camera.position.clone(),
        b: pos,
        from: this.controls.target.clone(),
        to: target,
      };
      this.controls.enabled = false;
    } else {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.enabled = true;
      this.controls.update();
    }
    this.invalidate();
  }
  safePosition(x, z) {
    x = clamp(x, bounds.west + 3, bounds.east - 3);
    z = clamp(z, bounds.north + 3, bounds.south - 3);
    if (!this.campus.blocked(x, z)) return [x, z];
    for (let r = 2; r <= 220; r += 2)
      for (let a = 0; a < Math.PI * 2; a += 0.31) {
        const xx = x + r * Math.sin(a),
          zz = z + r * Math.cos(a);
        if (!this.campus.blocked(xx, zz)) return [xx, zz];
      }
    return this.place.walk;
  }
  spawn(x, z, lookX, lookZ) {
    this.transition = null;
    [x, z] = this.safePosition(x, z);
    this.camera.position.set(
      x,
      this.campus.walkHeight(x, z) + (this.riding ? 1.88 : 1.73),
      z,
    );
    this.yaw = -Math.atan2(lookX - x, z - lookZ);
    this.pitch =
      this.place.id === "albritton-tower"
        ? 0.28
        : this.place.id === "academic-building"
          ? 0.15
          : 0.045;
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.invalidate();
  }
  switchMode() {
    this.transition = null;
    this.clearInput();
    this.following = null;
    this.walking = !this.walking;
    this.riding = false;
    this.bars.visible = false;
    this.controls.enabled = !this.walking;
    this.camera.fov = this.walking ? 65 : 47;
    this.camera.updateProjectionMatrix();
    if (this.walking) {
      const t = this.controls.target;
      if (Math.hypot(t.x - this.place.x, t.z - this.place.z) > 95) {
        this.camera.getWorldDirection(this.direction);
        this.spawn(
          t.x,
          t.z,
          t.x + this.direction.x * 20,
          t.z + this.direction.z * 20,
        );
      } else this.spawn(...this.place.walk, ...this.place.look);
    } else {
      const { x, z } = this.camera.position,
        ground = this.campus.ground(x, z);
      if (Math.hypot(x - this.place.x, z - this.place.z) < 185)
        this.visit(this.place, false);
      else {
        this.controls.target.set(x, ground + 2, z);
        this.camera.position.set(x + 104, ground + 100, z + 115);
        this.controls.update();
      }
    }
    this.shadowCenter.x = Infinity;
    this.invalidate();
    return this.walking;
  }
  watchBus(bus) {
    if (this.walking) this.switchMode();
    this.clearInput();
    this.following = bus;
    this.transition = null;
    this.controls.enabled = true;
    const h = this.campus.ground(bus.x, bus.z);
    this.controls.target.set(bus.x, h + 1.7, bus.z);
    this.camera.position.set(
      bus.x + Math.cos(bus.yaw) * 14 + Math.sin(bus.yaw) * 15,
      h + 7,
      bus.z - Math.sin(bus.yaw) * 14 + Math.cos(bus.yaw) * 15,
    );
    this.controls.update();
    this.invalidate();
  }
  mountScooter() {
    if (!this.walking) this.switchMode();
    this.riding = !this.riding;
    this.bars.visible = this.riding;
    this.scooterSpeed = 0;
    if (
      this.riding &&
      this.campus.onField(this.camera.position.x, this.camera.position.z)
    )
      this.gate();
    const p = this.camera.position;
    p.y = this.campus.walkHeight(p.x, p.z) + (this.riding ? 1.88 : 1.73);
    this.pitch = 0.015;
    this.invalidate();
  }
  travelTo(x, z, ride = false, target) {
    if (!inWorld(x, z)) return;
    if (!this.walking) this.switchMode();
    this.clearInput();
    this.riding = ride;
    this.bars.visible = ride;
    this.spawn(x, z, target?.x ?? x, target?.z ?? z - 25);
    this.pitch = 0.025;
    this.invalidate();
  }
  setActivity(enabled) {
    this.activityEnabled = enabled;
    this.simLast = 0;
    clearTimeout(this.ambientTimer);
    this.invalidate();
  }
  setPanel(open) {
    this.panel = open;
    this.clearInput();
    this.simLast = 0;
    this.invalidate();
  }
  scheduleActivity() {
    if (this.activityEnabled && !document.hidden) {
      const delay = this.panel
        ? 350
        : this.walking
          ? this.touch
            ? 50
            : 35
          : this.touch
            ? 85
            : 65;
      this.ambientTimer = setTimeout(() => this.invalidate(), delay);
    }
  }
  advance(x, z, eyeHeight) {
    const p = this.camera.position,
      n = Math.max(1, Math.ceil(Math.hypot(x, z) / 0.38));
    const oldX = p.x,
      oldZ = p.z;
    for (let i = 0; i < n; i++) {
      if (!this.campus.blocked(p.x + x / n, p.z)) p.x += x / n;
      if (!this.campus.blocked(p.x, p.z + z / n)) p.z += z / n;
    }
    p.y = this.campus.walkHeight(p.x, p.z) + eyeHeight;
    this.invalidate();
    return Math.hypot(p.x - oldX, p.z - oldZ);
  }
  ride(dt, steer, throttle, turn, pitch) {
    const p = this.camera.position;
    if (Math.hypot(p.x - this.paveX, p.z - this.paveZ) > 1.6) {
      this.onPavement = this.network.paved(p.x, p.z);
      this.paveX = p.x;
      this.paveZ = p.z;
    }
    const braking =
      this.keys.has(" ") || (throttle < -0.1 && this.scooterSpeed > 0.12);
    const limit = this.onPavement ? 6.7 : 3.4;
    const goal = braking
      ? 0
      : throttle >= 0
        ? throttle * limit
        : throttle * 1.5;
    const acceleration = braking ? 6.6 : Math.abs(throttle) < 0.05 ? 1.0 : 2.5;
    this.scooterSpeed += clamp(
      goal - this.scooterSpeed,
      -acceleration * dt,
      acceleration * dt,
    );
    if (Math.abs(this.scooterSpeed) < 0.025) this.scooterSpeed = 0;
    this.yaw +=
      (turn - steer) *
      dt *
      (1.4 - Math.min(0.52, Math.abs(this.scooterSpeed) * 0.064)) *
      (this.scooterSpeed < -0.1 ? -1 : 1);
    this.pitch = clamp(this.pitch + pitch * dt, -0.95, 1.12);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.bars.rotation.z = steer * 0.075;
    const dist = this.scooterSpeed * dt;
    if (
      dist &&
      this.advance(
        -Math.sin(this.yaw) * dist,
        -Math.cos(this.yaw) * dist,
        1.88,
      ) <
        Math.abs(dist) * 0.32
    )
      this.scooterSpeed = 0;
    if (dist || steer || turn || pitch) this.invalidate();
  }
  gate() {
    const d = Math.hypot(
      this.camera.position.x - 175.4,
      this.camera.position.z - 416.9,
    );
    if (d < 100) this.spawn(70, 289, 46, 180);
    else this.spawn(177, 439, 146, 362);
  }
  zoom(scale) {
    if (this.walking) return;
    this.transition = null;
    this.controls.enabled = true;
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(T.MathUtils.clamp(offset.length() * scale, 12, 1450));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.invalidate();
  }
  north() {
    if (this.walking) {
      this.yaw = 0;
      this.pitch = 0.02;
    } else {
      this.transition = null;
      this.controls.enabled = true;
      const v = this.camera.position.clone().sub(this.controls.target);
      this.camera.position.set(
        this.controls.target.x,
        this.camera.position.y,
        this.controls.target.z + Math.hypot(v.x, v.z),
      );
      this.controls.update();
    }
    this.invalidate();
  }
  updateMovement(dt) {
    const k = this.keys,
      down = (key) => Number(k.has(key));
    let dx = down("d") - down("a") + this.stick.x,
      dz = down("w") - down("s") - this.stick.z;
    const turn = down("arrowleft") - down("arrowright"),
      pitch = down("arrowup") - down("arrowdown");
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }
    if (this.riding) {
      this.ride(dt, dx, dz, turn, pitch);
      return;
    }
    if (this.walking) {
      if (turn || pitch) {
        this.yaw += turn * dt * 1.45;
        this.pitch = T.MathUtils.clamp(
          this.pitch + pitch * dt * 1.05,
          -1.27,
          1.3,
        );
        this.invalidate();
      }
      this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
      if (!len) return;
      const speed = (k.has("shift") ? 4.7 : 1.85) * dt,
        s = Math.sin(this.yaw),
        c = Math.cos(this.yaw);
      const x = (dx * c - dz * s) * speed,
        z = (-dx * s - dz * c) * speed;
      this.advance(x, z, 1.73);
    } else {
      const target = this.controls.target,
        cp = this.camera.position;
      if (turn || pitch) {
        const sp = new T.Spherical().setFromVector3(cp.clone().sub(target));
        sp.theta += turn * dt * 1.1;
        sp.phi = T.MathUtils.clamp(sp.phi + pitch * dt * 0.78, 0.08, 1.49);
        cp.copy(target).add(this.point.setFromSpherical(sp));
        this.invalidate();
      }
      if (len) {
        const speed =
          cp.distanceTo(target) * dt * (k.has("shift") ? 1.1 : 0.48);
        const right = this.point.setFromMatrixColumn(this.camera.matrix, 0);
        right.y = 0;
        right.normalize();
        const forward = new T.Vector3().crossVectors(up, right);
        const offset = right
          .multiplyScalar(dx * speed)
          .addScaledVector(forward, dz * speed);
        cp.add(offset);
        target.add(offset);
        this.invalidate();
      }
      const x = clamp(target.x, bounds.west + 12, bounds.east - 12),
        z = clamp(target.z, bounds.north + 12, bounds.south - 12);
      cp.x += x - target.x;
      cp.z += z - target.z;
      target.x = x;
      target.z = z;
      const ground = this.campus.ground(x, z);
      target.y = T.MathUtils.clamp(target.y, ground, ground + 62);
      cp.y = Math.max(cp.y, this.campus.ground(cp.x, cp.z) + 2);
    }
  }
  project(x, y, z) {
    const v = this.point.set(x, y, z).project(this.camera);
    return {
      x: (v.x + 1) * 0.5 * this.viewWidth,
      y: (1 - v.y) * 0.5 * this.viewHeight,
      visible: v.z > 0 && v.z < 1,
    };
  }
  start() {
    this.renderFrame = (time) => {
      this.framePending = 0;
      clearTimeout(this.ambientTimer);
      if (document.hidden) return;
      this.inFrame = true;
      const simDt =
        this.activityEnabled && this.simLast
          ? Math.min((time - this.simLast) / 1000, 0.35)
          : 0;
      this.simLast = time;
      this.activity.clock += simDt;
      this.transit.update(this.activity.clock);
      if (this.panel) {
        this.mapTick?.();
        this.inFrame = false;
        this.last = 0;
        this.scheduleActivity();
        return;
      }
      const elapsed = this.lastDraw ? time - this.lastDraw : 0;
      const hasInput =
        (this.keys.size > 0 &&
          !(this.keys.size === 1 && this.keys.has("shift"))) ||
        this.stick.x !== 0 ||
        this.stick.z !== 0;
      let damped = false;
      const dt = this.last ? Math.min((time - this.last) / 1000, 0.3) : 0.016;
      this.last = time;
      if (this.following) {
        const bus = this.following;
        if (hasInput || !inWorld(bus.x, bus.z, 8)) this.following = null;
        else {
          const delta = this.point
            .set(bus.x, this.campus.ground(bus.x, bus.z) + 1.7, bus.z)
            .sub(this.controls.target);
          this.camera.position.add(delta);
          this.controls.target.add(delta);
        }
      }
      if (this.transition) {
        const t = this.transition,
          p = Math.min(1, (time - t.start) / t.duration),
          f = p * p * (3 - 2 * p);
        this.controls.target.lerpVectors(t.from, t.to, f);
        this.camera.position.lerpVectors(t.a, t.b, f);
        this.camera.position.y +=
          Math.sin(Math.PI * f) * Math.min(110, t.a.distanceTo(t.b) * 0.12);
        this.camera.lookAt(this.controls.target);
        this.invalidate();
        if (p >= 1) {
          this.transition = null;
          this.controls.enabled = true;
          this.controls.update();
        }
      } else {
        this.updateMovement(dt);
        if (!this.walking) damped = this.controls.update();
      }
      const continuous = Boolean(
        this.transition ||
          hasInput ||
          damped ||
          Math.abs(this.scooterSpeed) > 0.02,
      );
      if (this.profile === "mobile")
        this.adaptResolution(
          continuous || this.dragging || this.looking,
          elapsed,
        );
      if (!this.dirty) {
        this.inFrame = false;
        if (continuous) this.schedule();
        else this.last = 0;
        return;
      }
      this.lastDraw = time;
      this.dirty = false;
      const cp = this.camera.position,
        t = this.walking ? cp : this.controls.target;
      if (
        Math.hypot(t.x - this.shadowCenter.x, t.z - this.shadowCenter.y) > 55
      ) {
        this.shadowCenter.set(t.x, t.z);
        this.sun.target.position.set(t.x, this.campus.ground(t.x, t.z), t.z);
        this.sun.position
          .copy(this.sun.target.position)
          .addScaledVector(this.lightDir, 750);
        const span = this.walking
          ? 160
          : Math.max(270, Math.min(590, cp.distanceTo(t)));
        Object.assign(this.sun.shadow.camera, {
          left: -span,
          right: span,
          top: span,
          bottom: -span,
        });
        this.sun.shadow.camera.updateProjectionMatrix();
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.sky.position.copy(cp);
      this.camera.getWorldDirection(this.direction);
      const bearing =
        (Math.atan2(this.direction.x, -this.direction.z) / rad + 360) % 360;
      this.campus.updateView(cp, t, this.walking, this.profile);
      this.activity.update(
        simDt,
        cp,
        t,
        this.walking,
        this.profile,
        !(this.walking && this.campus.onField(cp.x, cp.z)),
      );
      this.renderer.render(this.scene, this.camera);
      this.onState({
        x: cp.x,
        z: cp.z,
        focusX: t.x,
        focusZ: t.z,
        bearing,
        alt: cp.y - this.campus.ground(cp.x, cp.z),
        walking: this.walking,
        riding: this.riding,
        speed: this.scooterSpeed,
        bus: this.following,
      });
      this.inFrame = false;
      if (continuous || this.dirty) this.schedule();
      else {
        this.last = 0;
        this.scheduleActivity();
      }
    };
    this.invalidate();
  }
  adaptResolution(moving, elapsed) {
    if (this.moving !== moving) {
      this.moving = moving;
      this.activeFrames = 0;
      this.frameAverage = 16.7;
      this.resizeCanvas();
      return;
    }
    if (!moving || !elapsed) return;
    this.frameAverage = 0.8 * this.frameAverage + 0.2 * Math.min(100, elapsed);
    this.activeFrames++;
    let next = this.motionRatio;
    if (this.activeFrames >= 10 && this.frameAverage > 21)
      next = Math.max(0.75, next - 0.2);
    if (this.activeFrames >= 45 && this.frameAverage < 17.8)
      next = Math.min(1.65, next + 0.125);
    if (next === this.motionRatio) return;
    this.motionRatio = next;
    this.activeFrames = 0;
    this.resizeCanvas();
  }
}
export const lightingNames = Object.keys(lighting);
