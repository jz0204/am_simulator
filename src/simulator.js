import { LowResolutionFinish } from "./low-resolution-finish.js";
import { fieldExit, plazaExit } from "./kyle-gate.js";
import { touchesBuilding } from "./collisions.js";
import { createArrival } from "./arrival.js";
import { classroomView } from "./classroom.js";
import { classes, failTrip } from "./class-change.js";
import { resolveImpact, launch, stepFall, fallPose } from "./impact.js";
import { toneMapping } from "./atmosphere.js";
import { skies as lighting, weathers, atmosphere, blendAtmosphere, campusSky } from "./daylight.js";
import { precipitation, lightning } from "./weather.js";
import { CinematicFinish } from "./cinematic-finish.js";
import { breeze } from "./foliage.js";
import { bounds, inWorld } from "./world.js";
import { CampusActivity, StreetNetwork, Transit, clamp } from "./mobility.js";
import { makeTrafficModels } from "./traffic-models.js";
import { SharedWorld } from "./shared-world.js";
import { createPlayer } from "./player.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createCampus } from "./campus.js";
import { kickDuration, kickContact } from "./player-motion.js";

const rad = Math.PI / 180,
  up = new T.Vector3(0, 1, 0);
export class Simulator {
  static async create(canvas, data, onState) {
    const sim = new Simulator(canvas, onState);
    sim.network = new StreetNetwork(data.network);
    sim.campus = await createCampus(
      sim.scene,
      sim.renderer,
      data,
      sim.profile,
      () => sim.invalidate(),
      sim.sky.material.uniforms,
      sim.network,
    );
    sim.setLight(sim.lightName);
    sim.network.markEntrances(
      data.detail.doors,
      sim.campus.buildingAt,
      sim.campus.blocked,
    );
    sim.transit = new Transit(data.routes, sim.network.controls);
    sim.activity = new CampusActivity(
      sim.network,
      sim.transit,
      sim.campus.ground,
      sim.campus.blocked,
      makeTrafficModels(sim.scene),
    );
    for (const [x, z, yaw] of data.cars || [])
      sim.activity.parked.add({ x, z, yaw, mode: 1 });
    sim.activity.onPlayerHit = (npc) => sim.awardKnockdown(npc, "bump");
    sim.activity.onImpact = () => sim.knockedDown();
    sim.arrival = createArrival(sim.scene, sim.campus.walkHeight);
    sim.avatar = createPlayer(sim.scene);
    sim.shared = new SharedWorld(sim);
    return sim;
  }
  constructor(canvas, onState) {
    this.canvas = canvas;
    this.onState = onState;
    this.touch = matchMedia("(pointer:coarse)").matches;
    this.quality = "auto";
    this.automaticProfile = this.touch
      ? "mobile"
      : (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
          (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)
        ? "balanced"
        : "high";
    this.motionRatio = 1.25;
    this.motionScale = 1;
    this.moving = false;
    this.activeFrames = 0;
    this.frameAverage = 16.7;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: !this.touch,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = toneMapping;
    this.renderer.shadowMap.enabled = this.profile !== "mobile";
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0xe1decf, 0.00039);
    this.sky = campusSky();
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 1000;
    this.scene.add(this.sky);
    this.hemi = new T.HemisphereLight(0xfff1d8, 0x979785, 1.5);
    this.scene.add(this.hemi);
    this.sun = new T.DirectionalLight(0xfff3e1, 2);
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.scene.add(this.sun, this.sun.target);
    Object.assign(this.sun.shadow.camera, { near: 1, far: 1800 });
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.00012;
    // This light only supplies the outer shadow cascade and the weather
    // values that atmosphere.js reads from its colour. It must follow the sun.
    this.outer = new T.DirectionalLight(0x000000, 1);
    this.outer.shadow.autoUpdate = false;
    this.outer.castShadow = this.profile === "high" || this.profile === "ultra";
    this.scene.add(this.outer, this.outer.target);
    Object.assign(this.outer.shadow.camera, { near: 1, far: 4600 });
    this.outer.shadow.mapSize.set(2048, 2048);
    this.outer.shadow.normalBias = 0.42;
    this.outer.shadow.bias = -0.00016;
    this.precipitation = precipitation(this.scene, this.sky.material.uniforms);
    this.lightning = lightning((strike) => this.hearThunder?.(strike));
    this.camera = new T.PerspectiveCamera(47, 1, 0.24, 16500);
    this.camera.rotation.order = "YXZ";
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enableZoom = !this.touch;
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
    this.kickUntil = 0;
    this.roamPoints = 0;
    this.roamKnockdowns = new WeakSet();
    this.stick = { x: 0, z: 0 };
    this.player = new T.Vector3();
    this.avatarYaw = 0;
    this.visualYaw = 0;
    this.footVX = this.footVZ = 0;
    this.chaseArm = 1;
    this.chaseHead = 0;
    this.stepDistance = 0;
    this.walking = false;
    this.flyover = null;
    this.riding = false;
    this.scooterSpeed = 0;
    this.steering = 0;
    this.activityEnabled = true;
    this.paveX = Infinity;
    this.paveZ = Infinity;
    this.invalidate();
    this.last = 0;
    this.point = new T.Vector3();
    this.direction = new T.Vector3();
    this.shadowCenter = new T.Vector2(Infinity, Infinity);
    this.sunlight = new T.Color();
    this.outerCenter = new T.Vector2(Infinity, Infinity);
    this.lightDir = new T.Vector3();
    this.weatherName = "Clear";
    this.setLight("Afternoon");
    this.reduced = matchMedia("(prefers-reduced-motion:reduce)").matches;
    this.resize = new ResizeObserver(() => this.resizeCanvas());
    this.resize.observe(canvas);
    this.bindLook();
    this.resizeCanvas();
  }
  get profile() {
    return this.quality === "auto" ? this.automaticProfile : this.quality;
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
    if (!["auto", "mobile", "balanced", "high", "ultra"].includes(quality))
      return;
    this.quality = quality;
    const shadows = this.profile !== "mobile";
    if (shadows && this.lowFinish) {
      this.lowFinish.dispose();
      this.lowFinish = null;
    }
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      // Shadow receivers use a different shader/sampler layout. Refresh cached
      // programs before disposing their old depth texture on a live switch.
      const materials = new Set();
      this.scene.traverse((object) => {
        if (object.material)
          for (const m of [].concat(object.material)) materials.add(m);
      });
      for (const m of materials) m.needsUpdate = true;
    }
    const sizes = { mobile: 512, balanced: 1024, high: 2048, ultra: 4096 };
    const shadowSize = Math.min(
      sizes[this.profile],
      this.renderer.capabilities.maxTextureSize,
    );
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const cinematic = this.profile === "high" || this.profile === "ultra";
    this.outer.castShadow = cinematic;
    const clouds = this.sky.material, layers = cinematic ? 14 : 7;
    if (clouds.defines.CLOUD_STEPS !== layers) {
      clouds.defines.CLOUD_STEPS = layers;
      clouds.needsUpdate = true;
    }
    this.outer.shadow.mapSize.set(shadowSize, shadowSize);
    for (const { shadow } of [this.sun, this.outer])
      if (shadow.map) {
        shadow.map.dispose();
        shadow.map = null;
      }
    if (!cinematic && this.finish) {
      this.finish.dispose();
      this.finish = null;
    }
    this.shadowCenter.x = this.outerCenter.x = Infinity;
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
          ? Math.max(native, 1.5) * (this.moving ? this.motionScale : 1)
          : this.profile === "balanced"
            ? Math.min(
                native,
                this.moving && this.quality === "auto" ? this.motionRatio : 1,
                1,
              )
            : this.quality === "high" && this.moving
              ? native * this.motionScale
              : this.quality === "auto" && this.moving
                ? Math.min(native, this.motionRatio)
                : native;
    const ratio = Math.min(
      requested,
      Math.sqrt(pixels / (w * h)),
      this.renderer.capabilities.maxTextureSize / Math.max(w, h),
    );
    if (
      this.canvas.width !== Math.floor(w * ratio) ||
      this.canvas.height !== Math.floor(h * ratio)
    )
      this.renderer.setDrawingBufferSize(w, h, ratio);
    if (this.portal) {
      // Frame the landmark in the space beside the card, or above it on phones.
      const phone = w <= 600;
      this.camera.setViewOffset(
        w,
        h,
        phone ? 0 : -Math.min(210, w * 0.17),
        phone ? h * 0.21 : 0,
        w,
        h,
      );
    } else this.camera.clearViewOffset();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }
  captureMouse() {
    if (
      !this.walking ||
      this.panel ||
      this.touch ||
      (this.trip?.status === "won" && !this.runCountdown) ||
      document.pointerLockElement ||
      !this.canvas.requestPointerLock
    )
      return;
    try {
      this.canvas.requestPointerLock()?.catch(() => {});
    } catch {
      /* Drag-look remains available when the browser disallows capture. */
    }
  }
  releaseMouse() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  bindLook() {
    let last = null;
    const look = (dx, dy) => {
      this.yaw -= dx * 0.004;
      this.pitch = T.MathUtils.clamp(this.pitch + dy * 0.0034, this.flyover ? -0.55 : -0.16, this.flyover ? 1.5 : 0.98);
      this.invalidate();
    };
    document.addEventListener("pointerlockchange", () => {
      last = null;
      this.looking = false;
      this.canvas.classList.remove("dragging");
      if (document.pointerLockElement !== this.canvas) this.clearInput();
      this.invalidate();
    });
    document.addEventListener("mousemove", (e) => {
      if (
        document.pointerLockElement === this.canvas &&
        this.walking &&
        !this.panel
      )
        look(e.movementX, e.movementY);
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      this.canvas.focus({ preventScroll: true });
      if (!this.walking || last || e.button !== 0) return;
      if (document.pointerLockElement === this.canvas) return;
      this.looking = true;
      last = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add("dragging");
      if (e.pointerType === "mouse") this.captureMouse();
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.walking || !last || e.pointerId !== last.id) return;
      if (document.pointerLockElement === this.canvas) return;
      look(e.clientX - last.x, e.clientY - last.y);
      last.x = e.clientX;
      last.y = e.clientY;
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
    if (this.flyover) {
      this.flyover.pointers.clear();
      this.flyover.climbSpeed = this.flyover.nudge = 0;
    }
    this.steering = 0;
    this.footVX = this.footVZ = 0;
    this.scooterSpeed = 0;
    this.keys.clear();
    this.stick.x = this.stick.z = 0;
  }
  setLight(name) {
    const air = atmosphere(name, this.weatherName);
    if (!air) return;
    this.lightName = name;
    this.airChange = null;
    this.applyAir(air, true);
  }
  setWeather(name) {
    const air = atmosphere(this.lightName, name);
    if (!air || name === this.weatherName) return;
    this.weatherName = name;
    if (this.reduced || this.portal) {
      this.airChange = null;
      this.applyAir(air, true);
      return;
    }
    // Let the front move in over a few seconds. Lamps and ground shade are
    // redrawn once, half way through.
    this.airChange = { from: blendAtmosphere(this.air, this.air, 1), to: air, start: 0, lamps: false };
    this.invalidate();
  }
  changeAir(time) {
    const change = this.airChange;
    if (!change) return false;
    change.start ||= time;
    const p = Math.min(1, (time - change.start) / 3200),
      f = p * p * (3 - 2 * p);
    const lamps = p >= 0.5 && !change.lamps;
    change.lamps ||= lamps;
    this.mixedAir = blendAtmosphere(change.from, change.to, f, this.mixedAir);
    if (p >= 1) this.airChange = null;
    this.applyAir(p >= 1 ? change.to : this.mixedAir, false, lamps && change.to);
    return p < 1;
  }
  applyAir(air, moveSun, lamps = moveSun && air) {
    this.air = air;
    const sky = this.sky.material.uniforms;
    sky.dusk.value = air.twilight;
    for (const key of ["haze", "cover", "veil", "wet", "rain", "settled"])
      sky[key].value = air[key];
    for (const key of ["zenith", "horizon", "cloudLit", "cloudShade"])
      sky[key].value.copy(air[key]);
    sky.sunColour.value.copy(air.sun);
    sky.fogTone.value.copy(air.fog);
    sky.fogDensity.value = air.fogDensity;
    this.renderer.toneMappingExposure = air.exposure;
    this.sun.color.copy(air.sun);
    this.sun.intensity = air.strength;
    this.sun.shadow.intensity = this.outer.shadow.intensity = air.shadow;
    this.outer.color.setRGB(air.wet, air.settled, air.glow);
    this.hemi.color.copy(air.skyLight);
    this.hemi.groundColor.copy(air.ground);
    this.hemi.intensity = air.ambient;
    this.scene.fog.color.copy(air.fog);
    this.scene.fog.density = air.fogDensity;
    if (moveSun) {
      this.lightDir.copy(air.dir);
      sky.solar.value.copy(this.lightDir);
      this.shadowCenter.x = this.outerCenter.x = Infinity;
    }
    if (lamps) this.campus?.setLighting(this.lightDir, lamps.lamps, lamps.veil);
    this.hearWeather?.(air);
    this.invalidate();
  }
  // Snap the shadow volume to its own texel grid so edges stay still while
  // the player moves through it.
  placeShadow(light, focus, span, reach, blur) {
    const texel = (2 * span) / light.shadow.mapSize.x,
      z = this.lightDir,
      x = (this.lightRight ??= new T.Vector3()).crossVectors(up, z).normalize(),
      y = (this.lightUp ??= new T.Vector3()).crossVectors(z, x),
      at = light.target.position.set(focus.x, this.campus.ground(focus.x, focus.z), focus.z);
    const u = at.dot(x), v = at.dot(y);
    at.addScaledVector(x, Math.round(u / texel) * texel - u);
    at.addScaledVector(y, Math.round(v / texel) * texel - v);
    light.position.copy(at).addScaledVector(z, reach);
    light.shadow.radius = clamp(blur / texel, 1.15, 5.6);
    Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span });
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.needsUpdate = true;
    this.renderer.shadowMap.needsUpdate = true;
  }
  setPortal(enabled) {
    this.portal = enabled;
    this.controls.autoRotate = enabled && !this.reduced;
    this.controls.autoRotateSpeed = 0.48;
    this.resizeCanvas();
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
    const clear = (px, pz) =>
      !touchesBuilding(
        this.campus.blocked,
        px,
        pz,
        this.yaw || 0,
        this.riding ? 4 : 2,
      );
    if (clear(x, z)) return [x, z];
    for (let r = 2; r <= 220; r += 2)
      for (let a = 0; a < Math.PI * 2; a += 0.31) {
        const xx = x + r * Math.sin(a),
          zz = z + r * Math.cos(a);
        if (clear(xx, zz)) return [xx, zz];
      }
    return this.place.walk;
  }
  spawn(x, z, lookX, lookZ, throughGate = false) {
    this.endFlyover();
    if (this.trip && !throughGate)
      failTrip(this.trip, "Fast travel ended the run");
    if (this.activity) this.activity.localBody.flight = null;
    this.recovery = 0;
    this.transition = null;
    this.steering = 0;
    [x, z] = this.safePosition(x, z);
    this.footVX = this.footVZ = 0;
    this.spawnSerial = (this.spawnSerial || 0) + 1;
    this.player.set(x, this.campus.walkHeight(x, z), z);
    this.yaw = -Math.atan2(lookX - x, z - lookZ);
    this.avatarYaw = this.yaw;
    this.pitch = 0.055;
    this.stepDistance = 0;
    this.kickUntil = 0;
    this.updateChase();
    this.invalidate();
  }
  updateChase(dt) {
    const p = this.player;
    const follow = dt === undefined ? 1 : -Math.expm1(-16 * dt);
    const delta = this.avatarYaw - this.visualYaw;
    this.visualYaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * follow;
    const animatingKick = Boolean(this.kickUntil);
    const kick = this.updateKick(performance.now());
    const settling = this.avatar.pose(
      p,
      this.visualYaw,
      this.stepDistance,
      this.riding,
      this.riding ? -this.steering : 0,
      fallPose(
        this.activity.localBody,
        this.avatarYaw + Math.PI,
        this.recovery,
      ),
      kick,
      dt,
      this.scooterSpeed,
    );
    this.stepDistance = 0;
    const pitch = clamp(this.pitch, -0.16, 0.98),
      distance = this.touch ? 4.7 : 5.4,
      s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    const horizontal = distance * Math.cos(pitch),
      rise = 0.72 + Math.sin(pitch) * distance;
    this.chaseHead += (p.y + 1.54 - this.chaseHead) * follow;
    const head = Math.max(p.y + 1.26, this.chaseHead),
      field = this.campus.onField(p.x, p.z);
    let targetArm =
      this.campus.cameraArm?.(
        p.x,
        head,
        p.z,
        s * horizontal,
        rise,
        c * horizontal,
      ) ?? 1;
    for (let n = 1; n <= 18; n++) {
      const t = n / 18,
        x = p.x + s * horizontal * t,
        z = p.z + c * horizontal * t;
      if (
        (!field &&
          (this.campus.blocked(x, z) ||
            this.campus.blocked(x + c * 0.3, z - s * 0.3) ||
            this.campus.blocked(x - c * 0.3, z + s * 0.3))) ||
        head + rise * t < this.campus.walkHeight(x, z) + 0.32
      ) {
        targetArm = Math.min(targetArm, Math.max(0.045, (n - 1) / 18));
        break;
      }
    }
    // Retract immediately at walls, ease outward when the corridor opens.
    if (targetArm <= this.chaseArm || dt === undefined)
      this.chaseArm = targetArm;
    else this.chaseArm += (targetArm - this.chaseArm) * -Math.expm1(-7 * dt);
    const arm = this.chaseArm;
    this.camera.position.set(
      p.x + s * horizontal * arm,
      head + rise * arm,
      p.z + c * horizontal * arm,
    );
    this.camera.lookAt(p.x - s * 0.7, head + 0.04, p.z - c * 0.7);
    return (
      settling || animatingKick || Math.abs(this.chaseHead - p.y - 1.54) > 0.004 ||
      arm < targetArm - 0.001 ||
      Math.abs(Math.sin(delta * 0.5)) > 0.008
    );
  }
  toggleFlyover() {
    if (this.flyover) { this.endFlyover(); return; }
    if (this.trip || this.runCountdown || this.racePending || this.panel ||
        this.activity.localBody.flight || this.recovery > 0) return;
    if (!this.walking) this.switchMode();
    this.clearInput();
    this.riding = false;
    this.kickUntil = 0;
    this.avatar.pose(this.player, this.avatarYaw, 0, false, 0, null);
    this.flyover = {
      focus: this.player.clone(), height: 95, pitch: this.pitch, yaw: this.yaw,
      pointers: new Map(), climbSpeed: 0, nudge: 0,
    };
    this.pitch = 0.78;
    this.updateFlyover(0,0,0,0,0);
    this.onRideChange?.();
    this.invalidate();
  }
  endFlyover() {
    if (!this.flyover) return;
    this.pitch = this.flyover.pitch;
    this.yaw = this.flyover.yaw;
    this.flyover = null;
    this.clearInput();
    this.updateChase();
    this.onRideChange?.();
    this.invalidate();
  }
  updateFlyover(dt, dx, dz, turn, pitch) {
    const flight = this.flyover, point = flight.focus;
    this.yaw += turn * dt * 1.4;
    this.pitch = clamp(this.pitch - pitch * dt, -0.55, 1.5);
    let up = this.keys.has(" "), down = this.keys.has("shift");
    for (const direction of flight.pointers.values()) {
      if (direction > 0) up = true;
      else down = true;
    }
    const step = Math.min(dt, 0.1);
    const pulse = Math.sign(flight.nudge) * Math.min(step, Math.abs(flight.nudge));
    flight.nudge -= pulse;
    const axis = up || down ? Number(up) - Number(down) : step ? pulse / step : 0;
    const targetSpeed = axis * 85;
    const response = axis ? 5.8 : 11;
    const difference = flight.climbSpeed - targetSpeed;
    const decay = -Math.expm1(-response * step);
    // Integrate the velocity curve over the frame, including its braking tail.
    const climb = targetSpeed * step + difference * decay / response;
    flight.height = clamp(flight.height + climb, 30, 600);
    flight.climbSpeed -= difference * decay;
    if (Math.abs(flight.climbSpeed) < .05 ||
        (flight.height === 30 && flight.climbSpeed < 0) ||
        (flight.height === 600 && flight.climbSpeed > 0)) flight.climbSpeed = 0;
    const speed = clamp(flight.height * 0.85, 35, 170);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    point.x = clamp(point.x + (dx*cos - dz*sin)*speed*dt, bounds.west+3, bounds.east-3);
    point.z = clamp(point.z + (-dx*sin - dz*cos)*speed*dt, bounds.north+3, bounds.south-3);
    point.y = this.campus.ground(point.x, point.z);
    const y = Math.max(point.y + flight.height, this.campus.roofAt(point.x, point.z) + 8);
    this.camera.position.set(point.x, y, point.z);
    const horizontal = Math.cos(this.pitch);
    this.camera.lookAt(point.x-sin*horizontal, y-Math.sin(this.pitch), point.z-cos*horizontal);
    if (dx || dz || turn || pitch || climb) this.invalidate();
  }
  switchMode() {
    this.endFlyover();
    if (this.walking) this.releaseMouse();
    if (this.trip) failTrip(this.trip, "Left street view");
    this.transition = null;
    this.clearInput();
    this.following = null;
    this.kickUntil = 0;
    this.walking = !this.walking;
    this.riding = false;
    this.avatar.root.visible = this.walking;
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
      const { x, z } = this.player,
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
  setArrival(point) {
    this.arrival.set(point);
  }
  parkClassScooter() {
    if (this.trip?.status === "active" && !this.trip.scooter) {
      const { x, z } = this.player;
      this.trip.scooter = {
        x,
        z,
        y: this.campus.walkHeight(x, z),
        yaw: this.avatarYaw,
      };
      this.avatar?.showDroppedScooter(this.trip.scooter);
    }
  }
  awardKnockdown(npc, action) {
    if (!npc.edge || (npc.mode !== 2 && npc.mode !== 4)) return;
    const points = action === "kick" ? 10 : 5;
    if (this.trip) {
      if (this.trip.status !== "active" || this.trip.knocked.has(npc.id)) return;
      this.trip.knocked.add(npc.id);
      this.trip.score += points;
    } else {
      if (this.roamKnockdowns.has(npc)) return;
      this.roamKnockdowns.add(npc);
      this.roamPoints += points;
    }
    this.onBonus?.(action, points);
  }
  kick() {
    const now = performance.now();
    if (
      !this.walking || this.flyover || this.riding || this.panel ||
      this.activity.localBody.flight || this.recovery > 0 ||
      now < this.kickUntil || (this.trip && this.trip.status !== "active")
    ) return;
    this.kickUntil = now + kickDuration;
    this.kickConnected = false;
    this.invalidate();
  }
  updateKick(now) {
    if (!this.kickUntil || !this.walking || this.riding) return 0;
    if (this.trip && this.trip.status !== "active") {
      this.kickUntil = 0;
      return 0;
    }
    const progress = clamp(1 - (this.kickUntil - now) / kickDuration, 0, 1);
    if (progress >= kickContact && !this.kickConnected) {
      this.kickConnected = true;
      this.strike();
    }
    if (progress >= 1) this.kickUntil = 0;
    return progress;
  }
  strike() {
    const yaw = this.visualYaw ?? this.avatarYaw;
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    for (const reach of [0.35, 0.62, 0.9]) {
      const x = this.player.x + reach * dx, z = this.player.z + reach * dz;
      if (touchesBuilding(this.campus.blocked, x, z, yaw, 2)) return;
      const npc = this.activity.playerBlocked(x, z, yaw, 2);
      if (!npc) continue;
      if (npc.edge && launch(npc, dx * 4, dz * 4, 4.5)) {
        this.activity.onCollision?.(this.activity.localBody, npc, {
          first: false,
          second: true,
          closing: 4.5,
        });
        this.awardKnockdown(npc, "kick");
      }
      return;
    }
  }
  knockedDown() {
    this.endFlyover();
    this.kickUntil = 0;
    this.parkClassScooter();
    if (this.trip?.scooter) this.trip.findScooter = true;
    this.steering = 0;
    this.footVX = this.footVZ = 0;
    this.scooterSpeed = 0;
    this.riding = false;
    this.recovery = 0;
    if (this.trip?.status === "active") this.trip.falls++;
    this.onRideChange?.();
    this.invalidate();
  }
  clearDroppedScooter() {
    if (this.trip?.scooter) {
      delete this.trip.scooter;
      this.trip.findScooter = false;
      this.avatar?.showDroppedScooter(null);
      this.onRideChange?.();
    }
  }
  mountScooter() {
    if (this.flyover) return;
    if (this.activity.localBody.flight || this.recovery > 0) return;
    if (!this.walking) this.switchMode();
    const drop = this.trip?.scooter;
    if (drop) {
      if (Math.hypot(drop.x - this.player.x, drop.z - this.player.z) > 1.65) {
        this.trip.findScooter = true;
        this.invalidate();
        return;
      }
      this.clearDroppedScooter();
    } else if (this.riding) this.parkClassScooter();
    this.footVX = this.footVZ = 0;
    this.steering = 0;
    this.kickUntil = 0;
    this.riding = !this.riding;
    this.avatarYaw = this.yaw;
    this.scooterSpeed = 0;

    this.pitch = 0.16;
    this.invalidate();
  }
  travelTo(x, z, ride = false, target) {
    if (!inWorld(x, z)) return;
    if (!this.walking) this.switchMode();
    this.clearInput();
    this.riding = ride;

    this.spawn(x, z, target?.x ?? x, target?.z ?? z - 25);
    this.pitch = 0.16;
    this.invalidate();
  }
  roomPose() {
    return this.shared.pose();
  }
  receiveImpulse(force) {
    if (this.walking && launch(this.activity.localBody, ...force))
      this.knockedDown();
  }
  peerContactBody(member) {
    if (!member) return null;
    const [x, z, yaw, riding] = member.pose;
    const visual = this.shared.people.get(member.id);
    const current = visual && Math.hypot(visual.x - x, visual.z - z) < 1.5 &&
      Math.hypot(visual.vx, visual.vz) <= 30;
    return {
      x, z, yaw: yaw + Math.PI, mode: riding ? 4 : 2,
      vx: current ? visual.vx : 0, vz: current ? visual.vz : 0,
      proxy: true, playerControlled: true, playerId: member.id,
      onImpulse: (...force) => this.room.pushPlayer(member.id, force),
    };
  }
  remoteContact(member, msg) {
    if (
      !Number.isFinite(msg.vx) ||
      !Number.isFinite(msg.vz) ||
      Math.hypot(msg.vx, msg.vz) > 30
    )
      return;
    // The host can be watching elsewhere or have its render loop suspended.
    // Resolve the contact at the riders' network positions.
    const actor = this.peerContactBody(member);
    const target = msg.person === this.room.id
      ? this.activity.localBody
      : this.peerContactBody(this.room.members.get(msg.person));
    if (
      !actor ||
      !target ||
      Math.hypot(member.pose[0] - target.x, member.pose[1] - target.z) > 5.5 ||
      msg.person === member.id
    )
      return;
    const result = resolveImpact(actor, target, msg.vx, msg.vz);
    if (result.second && target === this.activity.localBody) this.knockedDown();
    this.activity.onCollision?.(actor, target, result);
  }
  leaveRoom() {
    if (!this.shared) return;
    this.shared.update(0);
    this.invalidate();
  }
  simulate(dt, viewDt = dt) {
    const a = this.activity,
      p = this.player;
    this.shared.update(viewDt);
    if (this.shared.animating) this.dirty = true;
    a.localBody.grace = Math.max(0, (a.localBody.grace || 0) - dt);
    this.recovery = Math.max(0, (this.recovery || 0) - dt);
    if (a.localBody.flight) {
      stepFall(
        a.localBody,
        dt,
        (x, z) =>
          touchesBuilding(
            this.campus.blocked,
            x,
            z,
            this.avatarYaw,
            a.localBody.mode,
          ) ||
          a.playerBlocked(x, z, this.avatarYaw, a.localBody.mode, a.localBody),
      );
      if (!a.localBody.flight) this.recovery = 0.95;
      p.set(
        a.localBody.x,
        this.campus.walkHeight(a.localBody.x, a.localBody.z),
        a.localBody.z,
      );
      this.invalidate();
    }
    Object.assign(a.localBody, {
      vx: this.motionX || 0,
      vz: this.motionZ || 0,
      x: p.x,
      z: p.z,
      yaw: this.avatarYaw + Math.PI,
      mode: this.riding ? 4 : 2,
    });
    this.motionX = this.motionZ = 0;
    const t = this.walking ? p : this.controls.target;
    a.simulate(
      this.activityEnabled ? dt * a.settings.speed : 0,
      p,
      t,
      this.walking,
      this.profile,
      this.walking ? [a.localBody] : [],
    );
  }
  setActivity(enabled) {
    this.activityEnabled = enabled;
    this.simLast = 0;
    clearTimeout(this.ambientTimer);
    this.invalidate();
  }
  setPanel(open) {
    if (open) this.kickUntil = 0;
    if (open) this.releaseMouse();
    this.panel = open;
    this.clearInput();
    this.simLast = 0;
    this.invalidate();
  }
  scheduleActivity() {
    if (
      (this.trip || this.activityEnabled) &&
      !document.hidden
    ) {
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
  advance(x, z, footSpeed = 0) {
    const p = this.player,
      n = Math.max(1, Math.ceil(Math.hypot(x, z) / 0.38));
    const oldX = p.x,
      oldZ = p.z;
    const mode = this.riding ? 4 : 2,
      a = this.activity;
    const speed = this.riding ? Math.abs(this.scooterSpeed) : footSpeed;
    const length = Math.hypot(x, z) || 1;
    this.motionX = (x / length) * speed;
    this.motionZ = (z / length) * speed;
    const contacted = new Set();
    const blocked = (x, z) => {
      if (touchesBuilding(this.campus.blocked, x, z, this.avatarYaw, mode))
        return true;
      const previous = {
        x: p.x,
        z: p.z,
        yaw: this.avatarYaw,
      };
      const hit = a.playerBlocked(x, z, this.avatarYaw, mode, previous) ||
        this.shared?.playerGrid?.hit(x, z, this.avatarYaw, mode, null, previous);
      if (hit && !contacted.has(hit)) {
        contacted.add(hit);
        Object.assign(a.localBody, {
          x: p.x,
          z: p.z,
          yaw: this.avatarYaw + Math.PI,
          mode,
        });
        const result = resolveImpact(
          a.localBody,
          hit,
          this.motionX,
          this.motionZ,
        );
        if (this.room?.role === "guest" && hit.proxy && result.closing > 1) {
          this.room.sendPose(this.room.uplink);
          this.room.uplink?.send({
            type: "contact",
            person: hit.playerId,
            vx: this.motionX,
            vz: this.motionZ,
          });
        }
        a.onCollision?.(a.localBody, hit, result);
        if (result.second && result.fromFirst) this.awardKnockdown(hit, "bump");
        if (result.first) this.knockedDown();
        else this.scooterSpeed *= result.closing > 3 ? 0.25 : 0.8;
      }
      return !!hit;
    };
    for (let i = 0; i < n; i++) {
      if (x && !blocked(p.x + x / n, p.z)) p.x += x / n;
      if (a.localBody.flight) break;
      if (z && !blocked(p.x, p.z + z / n)) p.z += z / n;
      if (a.localBody.flight) break;
    }
    if (
      this.campus.onField(p.x, p.z) &&
      Math.hypot(p.x - fieldExit[0], p.z - fieldExit[1]) < 2.3
    ) {
      this.gate();
      return length;
    }
    p.y = this.campus.walkHeight(p.x, p.z);
    this.stepDistance = Math.hypot(p.x - oldX, p.z - oldZ);
    this.invalidate();
    return Math.hypot(p.x - oldX, p.z - oldZ);
  }
  ride(dt, steer, throttle, turn, pitch) {
    const p = this.player;
    if (Math.hypot(p.x - this.paveX, p.z - this.paveZ) > 1.6) {
      this.onPavement = this.network.paved(p.x, p.z);
      this.paveX = p.x;
      this.paveZ = p.z;
    }
    const braking =
      this.keys.has(" ") || (throttle < -0.1 && this.scooterSpeed > 0.12);
    const limit = this.onPavement ? 17 : 10;
    const goal = braking
      ? 0
      : throttle >= 0
        ? throttle * limit
        : throttle * 1.5;
    const acceleration = braking ? 13 : Math.abs(throttle) < 0.05 ? 2.0 : 6.8;
    this.scooterSpeed += clamp(
      goal - this.scooterSpeed,
      -acceleration * dt,
      acceleration * dt,
    );
    if (Math.abs(this.scooterSpeed) < 0.025) this.scooterSpeed = 0;
    const targetSteer = clamp(turn - steer, -1, 1);
    const response = -Math.expm1(-18 * dt);
    const turnDistance =
      targetSteer * dt + ((this.steering - targetSteer) * response) / 18;
    this.steering += (targetSteer - this.steering) * response;
    if (!targetSteer && Math.abs(this.steering) < 0.002) this.steering = 0;
    this.yaw +=
      turnDistance *
      (1.4 - Math.min(0.52, Math.abs(this.scooterSpeed) * 0.064)) *
      (this.scooterSpeed < -0.1 ? -1 : 1);
    this.pitch = clamp(this.pitch + pitch * dt, -0.16, 0.98);
    this.avatarYaw = this.yaw;
    const dist = this.scooterSpeed * dt;
    if (
      dist &&
      this.advance(-Math.sin(this.yaw) * dist, -Math.cos(this.yaw) * dist) <
        Math.abs(dist) * 0.32
    )
      this.scooterSpeed = 0;
    if (dist || turnDistance || pitch) this.invalidate();
  }
  gate() {
    if (this.campus.onField(this.player.x, this.player.z))
      this.spawn(...plazaExit, 46, 180, true);
    else this.spawn(177, 439, 146, 362, true);
  }
  zoom(scale) {
    if (this.flyover) {
      this.flyover.nudge = scale < 1 ? .15 : -.15;
      this.invalidate();
      return;
    }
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
    if (this.runCountdown || this.trip?.status === "won") return;
    if (this.activity.localBody.flight || this.recovery > 0) return;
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
    if (this.flyover) {
      this.updateFlyover(dt, dx, dz, turn, pitch);
      return;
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
          -0.16,
          0.98,
        );
        this.invalidate();
      }

      if (!len && Math.hypot(this.footVX, this.footVZ) < 0.05) {
        this.footVX = this.footVZ = 0;
        return;
      }
      const speed = k.has("shift") || (this.touch && len > 0.88) ? 10.5 : 5;
      const s = Math.sin(this.yaw),
        c = Math.cos(this.yaw);
      const vx = (dx * c - dz * s) * speed,
        vz = (-dx * s - dz * c) * speed;
      // Integrate the response over the frame so turn distances agree at
      // different refresh rates. Releasing the stick brakes more quickly.
      const rate = len ? 15 : 32,
        response = -Math.expm1(-rate * dt);
      const x = vx * dt + ((this.footVX - vx) * response) / rate;
      const z = vz * dt + ((this.footVZ - vz) * response) / rate;
      this.footVX += (vx - this.footVX) * response;
      this.footVZ += (vz - this.footVZ) * response;
      if (Math.hypot(x, z) > 0.00001) {
        this.avatarYaw = Math.atan2(-x, -z);
        this.advance(x, z, Math.hypot(this.footVX, this.footVZ));
      }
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
      const simDt = this.simLast
        ? Math.min((time - this.simLast) / 1000, 0.35)
        : 0;
      this.simLast = time;
      this.simulate(
        this.runCountdown || (this.panel && this.trip?.status === "active")
          ? 0
          : simDt,
        simDt,
      );
      this.classTick?.(time);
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
          (this.flyover || !(this.keys.size === 1 && this.keys.has("shift")))) ||
        Boolean(this.flyover?.pointers.size || this.flyover?.nudge || this.flyover?.climbSpeed) ||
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
        if (this.walking) {
          if (!this.flyover) damped = this.updateChase(dt);
          if (damped) this.dirty = true;
        } else damped = this.controls.update(dt);
      }
      const continuous = Boolean(
        this.shared.animating || this.kickUntil ||
          this.transition ||
          hasInput ||
          Math.hypot(this.footVX, this.footVZ) >= 0.05 ||
          damped ||
          Math.abs(this.scooterSpeed) > 0.02 ||
          (this.riding && this.steering !== 0),
      );
      if (this.quality !== "balanced")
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
      const changing = this.changeAir(time);
      let falling = false, stormy = false;
      const street = this.walking && !this.flyover, cp = this.camera.position,
        t = this.flyover?.focus ?? (street ? this.player : this.controls.target);
      this.camera.getWorldDirection(this.direction);
      const bearing =
        (Math.atan2(this.direction.x, -this.direction.z) / rad + 360) % 360;
      if (this.trip?.status === "won" && !this.trip.raceToken) {
        this.drawClassroom ??= classroomView(this.look);
        this.drawClassroom(
          this.renderer,
          this.camera.aspect,
          classes[this.trip.index],
          this.lightName,
        );
      } else {
        const span = street
          ? this.profile === "balanced"
            ? 62
            : 84
          : Math.max(105, Math.min(540, cp.distanceTo(t) * 0.83));
        const shift = Math.hypot(
          t.x - this.shadowCenter.x,
          t.z - this.shadowCenter.y,
        );
        // Reuse the last projection between updates. On a slow renderer
        // drawing the whole campus shadow map on every frame compounds stalls.
        // Fast machines keep walkers' shadows attached to their steps.
        const lively =
          (this.profile === "high" || this.profile === "ultra") && elapsed < 28;
        const interval = clamp(
          elapsed * 2.1,
          lively ? 30 : this.profile === "balanced" ? 240 : 140,
          1800,
        );
        const movingShadow =
          street &&
          shift > 0.22 &&
          (time - (this.lastShadowDraw || 0) > interval || !continuous);
        if (
          shift > span * 0.21 ||
          Math.abs(span - (this.shadowSpan || 0)) > 8 ||
          movingShadow ||
          (street &&
            this.activityEnabled &&
            this.profile !== "mobile" &&
            time - (this.lastShadowDraw || 0) > Math.max(lively ? 60 : 350, interval))
        ) {
          this.shadowSpan = span;
          this.lastShadowDraw = time;
          this.shadowCenter.set(t.x, t.z);
          this.placeShadow(this.sun, t, span, 750, this.air.twilight || this.lightName === "Golden hour" ? 0.27 : 0.15);
        }
        // The outer cascade carries building and tree shadows to the middle
        // distance. It has no moving casters worth redrawing for.
        if (this.outer.castShadow) {
          const wide = Math.min(1500, span * (street ? 5 : 3.2));
          if (
            Math.hypot(t.x - this.outerCenter.x, t.z - this.outerCenter.y) > wide * 0.12 ||
            Math.abs(wide - (this.outerSpan || 0)) > wide * 0.12
          ) {
            this.outerSpan = wide;
            this.outerCenter.set(t.x, t.z);
            this.placeShadow(this.outer, t, wide, 2300, 0.4);
          }
        }
        this.sky.position.copy(cp);
        const seconds = time * 0.001, sky = this.sky.material.uniforms;
        if (!this.reduced) {
          sky.time.value = seconds;
          breeze.value.set(seconds % 3600, this.air.wind);
          sky.drift.value += Math.min(0.2, elapsed * 0.001) * this.air.wind * 0.0042;
          const flash = this.lightning(seconds, this.air.storm);
          sky.flash.value = flash;
          this.hemi.intensity = this.air.ambient * (1 + flash * 3.4);
          stormy = flash > 0.01;
        }
        this.campus.updateView(cp, t, street, this.profile, this.activity.clock);
        this.activity.update(
          street ? this.player : cp,
          t,
          street,
          this.profile,
          !(street && this.campus.onField(t.x, t.z)),
          street ? this.direction : undefined,
        );
        this.campus.updateWater(this.camera, this.profile, time);
        this.arrival.update(this.reduced ? 0 : time * 0.001);
        falling = this.precipitation.update(cp, this.air, {
          quality: this.profile,
          time: seconds,
          ground: this.campus.ground(cp.x, cp.z),
          height: this.campus.walkHeight,
          still: this.reduced,
        });
        if (this.outer.castShadow && CinematicFinish.supported(this.renderer)) {
          this.finish ??= new CinematicFinish();
          this.finish.render(this.renderer, this.scene, this.camera, {
            sky,
            quality: this.profile,
            time: this.reduced ? 0 : seconds % 1000,
            sunlight: this.sunlight.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.16),
            shafts: this.air.glow * (1 - this.air.veil),
          });
        } else this.renderer.render(this.scene, this.camera);
        if (this.profile === "mobile") {
          this.lowFinish ??= new LowResolutionFinish();
          this.lowFinish.render(this.renderer);
        }
      }
      this.onState({
        x: street ? t.x : cp.x,
        z: street ? t.z : cp.z,
        focusX: t.x,
        focusZ: t.z,
        bearing,
        alt: cp.y - this.campus.ground(cp.x, cp.z),
        walking: street,
        flying: Boolean(this.flyover),
        riding: this.riding,
        speed: this.scooterSpeed,
        bus: this.following,
      });
      this.inFrame = false;
      if (falling || stormy || changing) this.dirty = true;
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
    if (this.quality === "high" || this.quality === "ultra") {
      let next = this.motionScale;
      if (this.activeFrames >= 12 && this.frameAverage > 25)
        next = Math.max(0.8, next - (this.frameAverage > 40 ? 0.2 : 0.1));
      if (this.activeFrames >= 60 && this.frameAverage < 16.8)
        next = Math.min(1, next + 0.05);
      if (next !== this.motionScale) {
        this.motionScale = next;
        this.activeFrames = 0;
        this.resizeCanvas();
      }
      return;
    }
    let next = this.motionRatio;
    const lowPhone = this.touch && this.profile === "mobile";
    // Preserve one scene sample per CSS pixel while frame times allow it.
    // Keep a cheaper fallback for sustained stalls and a separate recovery threshold.
    const floor = lowPhone ? (this.frameAverage > 40 ? 0.85 : 1) : 0.75;
    if (this.activeFrames >= 12 && this.frameAverage > 21 && next > floor)
      next = Math.max(floor, next - 0.15);
    if (lowPhone && this.activeFrames >= 45 && this.frameAverage < 30 && next < 1)
      next = 1;
    if (this.activeFrames >= 45 && this.frameAverage < 17.8)
      next = Math.min(1.65, next + 0.125);
    if (next === this.motionRatio) return;
    this.motionRatio = next;
    this.activeFrames = 0;
    this.resizeCanvas();
  }
}
export const lightingNames = Object.keys(lighting);
export const weatherNames = Object.keys(weathers);
export const weatherIcon = (name) => weathers[name].icon;
