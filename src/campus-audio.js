import { asset } from "./assets.js";

const scores = ["academic-walk", "class-dash"];
export function campusAudio(sim, effects, music) {
  let ctx,
    mix,
    effectsBus,
    playing,
    desired,
    entered = false,
    suspendedForPage = false;
  let nextBell = 0,
    nextTraffic = 0,
    nextHorn = 0,
    nextCrash = 0;
  const loaded = new Map(),
    cooldown = new WeakMap();
  const settings = [effects, music];
  for (const toggle of settings) {
    try {
      toggle.checked = localStorage.getItem(toggle.id) !== "off";
    } catch {}
    toggle.onchange = () => {
      try {
        localStorage.setItem(toggle.id, toggle.checked ? "on" : "off");
      } catch {}
      if (effectsBus)
        effectsBus.gain.setTargetAtTime(
          effects.checked ? 1 : 0,
          ctx.currentTime,
          0.015,
        );
      if (entered) activate();
    };
  }
  function sample(name) {
    if (!loaded.has(name))
      loaded.set(
        name,
        fetch(asset("/audio/" + name + ".mp3"))
          .then((r) => {
            if (!r.ok) throw Error("Audio unavailable");
            return r.arrayBuffer();
          })
          .then((bytes) => ctx.decodeAudioData(bytes))
          .catch(() => {
            loaded.delete(name);
            return null;
          }),
      );
    return loaded.get(name);
  }
  function activate() {
    entered = true;
    if (!music.checked && !effects.checked) {
      refreshScore();
      return;
    }
    try {
      if (!ctx) {
        ctx = new AudioContext();
        mix = ctx.createDynamicsCompressor();
        mix.connect(ctx.destination);
        effectsBus = ctx.createGain();
        effectsBus.gain.value = effects.checked ? 1 : 0;
        effectsBus.connect(mix);
      }
      if (!document.hidden && ctx.state !== "running")
        ctx.resume().catch(() => {});
      if (effects.checked)
        for (const name of [
          "scooter-bell",
          "clatter",
          "car-horn",
          "voice-1",
          "voice-2",
          "voice-3",
          "voice-4",
        ])
          sample(name);
      refreshScore();
    } catch {
      /* Audio availability does not affect movement. */
    }
  }
  async function refreshScore() {
    const name =
      music.checked && entered && ctx
        ? scores[Number(sim.trip?.status === "active")]
        : null;
    if (name === desired) return;
    desired = name;
    const old = playing;
    playing = null;
    if (old) {
      old.level.gain.cancelAndHoldAtTime
        ? old.level.gain.cancelAndHoldAtTime(ctx.currentTime)
        : old.level.gain.cancelScheduledValues(ctx.currentTime);
      old.level.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.65);
      old.source.stop(ctx.currentTime + 0.67);
    }
    if (!name) return;
    const buffer = await sample(name);
    if (desired !== name || playing) return;
    if (!buffer) {
      desired = null;
      return;
    }
    const source = ctx.createBufferSource(),
      level = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    level.gain.setValueAtTime(0, ctx.currentTime);
    level.gain.linearRampToValueAtTime(0.2, ctx.currentTime + 1.2);
    source.connect(level).connect(mix);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
    };
    source.start();
    playing = { source, level };
  }
  async function sound(name, x, z, volume = 1) {
    if (!entered || !effects.checked || !ctx || document.hidden) return;
    const dx = x - sim.player.x,
      dz = z - sim.player.z,
      dist = Math.hypot(dx, dz);
    if (dist > 58) return;
    const buffer = await sample(name);
    if (
      !buffer ||
      !effects.checked ||
      ctx.state !== "running" ||
      document.hidden
    )
      return;
    const source = ctx.createBufferSource(),
      level = ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = 0.97 + Math.random() * 0.06;
    level.gain.value = volume / (1 + dist * 0.085);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.min(
      0.88,
      Math.max(
        -0.88,
        (dx * Math.cos(sim.yaw) - dz * Math.sin(sim.yaw)) / Math.max(4, dist),
      ),
    );
    source.connect(level).connect(pan).connect(effectsBus);
    source.start();
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      pan.disconnect();
    };
  }
  function bell() {
    const now = performance.now();
    if (!sim.walking || !sim.riding || now < nextBell) return;
    nextBell = now + 620;
    sound("scooter-bell", sim.player.x, sim.player.z, 0.9);
    sim.room?.ringBell();
  }
  function collision(a, b, result) {
    if (!entered || !sim.walking || result.closing < 2.2) return;
    const x = (a.x + b.x) * 0.5,
      z = (a.z + b.z) * 0.5,
      now = performance.now();
    if (
      now < nextCrash ||
      Math.hypot(sim.player.x - x, sim.player.z - z) > 55 ||
      cooldown.get(a) > now ||
      cooldown.get(b) > now
    )
      return;
    nextCrash = now + 340;
    cooldown.set(a, now + 1350);
    cooldown.set(b, now + 1350);
    const person = [a.mode, b.mode].some((m) => m === 2 || m === 4);
    const gain = Math.min(0.9, 0.3 + result.closing * 0.045);
    sound(
      person ? (a.mode === 4 || b.mode === 4 ? "clatter" : "scuff") : "fender",
      x,
      z,
      gain,
    );
    if (person)
      sound("voice-" + (1 + Math.floor(Math.random() * 4)), x, z, gain);
  }
  function update() {
    if (!entered || document.hidden) return;
    refreshScore();
    const now = performance.now();
    if (!effects.checked || !sim.walking || sim.panel || now < nextTraffic)
      return;
    nextTraffic = now + 950;
    if (now < nextHorn) return;
    const near = [...sim.transit.buses, ...sim.activity.actors].find(
      (a) =>
        !a.gone &&
        ((a.mode === 8 && !a.dwell && a.queued > 2) ||
          (a.mode === 1 && a.retries > 1 && a.speed < 1 && a.bump > 0.05)) &&
        Math.hypot(a.x - sim.player.x, a.z - sim.player.z) < 35,
    );
    if (near) {
      sound(near.mode === 8 ? "bus-horn" : "car-horn", near.x, near.z, 0.63);
      nextHorn = now + 6500 + Math.random() * 4000;
    }
  }
  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) {
      suspendedForPage = ctx.state === "running";
      ctx.suspend().catch(() => {});
    } else if (suspendedForPage) {
      suspendedForPage = false;
      ctx.resume().catch(() => {});
    }
  });
  sim.hearCampus = (type, x, z) => {
    if (type === "bell") {
      sound("scooter-bell", x, z, 0.85);
      return;
    }
    if (performance.now() < nextCrash || !sim.walking) return;
    nextCrash = performance.now() + 350;
    sound(
      type === "fender" ? "fender" : type === "rider" ? "clatter" : "scuff",
      x,
      z,
      0.68,
    );
    if (type !== "fender")
      sound("voice-" + (1 + Math.floor(Math.random() * 4)), x, z, 0.7);
  };
  return { activate, update, collision, bell };
}
