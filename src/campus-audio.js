import { asset } from "./assets.js";

const reactions = {
  brush: ["oops-us", "whoopsie", "hey", "sorry", "oops-uk", "uh-oh"],
  fall: ["oof", "watch-out-uk", "whoa", "ow", "watch-out-au", "yikes"],
};
export function campusAudio(sim, effects, music) {
  let ctx,
    mix,
    effectsBus,
    musicPlayer,
    musicLevel,
    currentTrack,
    desired,
    fadeTimer,
    retryAfter = 0,
    entered = false,
    suspendedForPage = false;
  let nextBell = 0,
    nextTraffic = 0,
    nextHorn = 0,
    nextCrash = 0,
    nextVoice = 0;
  const bags = { brush: [], fall: [] };
  let lastVoice;
  function nextReaction(kind) {
    const bag = bags[kind];
    if (!bag.length) bag.push(...reactions[kind]);
    let index = Math.floor(Math.random() * bag.length);
    if (bag[index] === lastVoice) index = (index + 1) % bag.length;
    [lastVoice] = bag.splice(index, 1);
    return lastVoice;
  }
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
        // Stream full performances; only the short sound effects use decoded buffers.
        musicPlayer = new Audio();
        musicPlayer.loop = true;
        musicPlayer.preload = "none";
        musicLevel = ctx.createGain();
        musicLevel.gain.value = 0;
        ctx.createMediaElementSource(musicPlayer).connect(musicLevel).connect(mix);
      }
      if (!document.hidden && ctx.state !== "running")
        ctx.resume().catch(() => {});
      if (effects.checked)
        for (const name of [
          "scooter-bell",
          "clatter",
          "car-horn",
          "scuff",
          "soft-thump",
          ...reactions.brush,
          ...reactions.fall,
        ])
          sample(name);
      refreshWeather();
      refreshScore();
    } catch {
      /* Audio availability does not affect movement. */
    }
  }
  function refreshScore() {
    if (!musicPlayer) return;
    const name = music.checked && entered && !document.hidden
      ? (sim.trip?.status === "active" ? "travel-light" : "mountain-sun")
      : null;
    if (name === desired || (name && performance.now() < retryAfter)) return;
    desired = name;
    clearTimeout(fadeTimer);
    const level = musicLevel.gain;
    level.setTargetAtTime(0, ctx.currentTime, 0.07);
    function startTrack() {
      if (!name) {
        musicPlayer.pause();
        return;
      }
      if (currentTrack !== name) {
        musicPlayer.src = asset("/audio/" + name + ".mp3");
        currentTrack = name;
      }
      musicPlayer.play().then(() => {
        if (desired === name)
          level.setTargetAtTime(0.095, ctx.currentTime, 0.28);
      }).catch(() => {
        if (desired !== name) return;
        desired = null;
        currentTrack = null;
        retryAfter = performance.now() + 3000;
      });
    }
    if (musicPlayer.paused || document.hidden) startTrack();
    else fadeTimer = setTimeout(startTrack, 300);
  }
  // Rain, wind and thunder are filtered noise, shaped as they play.
  let noise, rainLevel, windLevel, air;
  function weatherBus() {
    if (!ctx || rainLevel) return Boolean(rainLevel);
    noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let drift = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = Math.random() * 2 - 1;
      drift = 0.97 * drift + 0.03 * white;
      samples[i] = white * 0.42 + drift * 2.6;
    }
    // Overlap the two ends so the loop has no audible seam.
    const seam = Math.floor(ctx.sampleRate * 0.25), end = samples.length - seam;
    for (let i = 0; i < seam; i++) {
      const t = i / seam;
      samples[end + i] = samples[end + i] * (1 - t) + samples[i] * t;
    }
    const strand = (type, frequency, q, offset) => {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
      source.buffer = noise;
      source.loop = true;
      source.loopStart = 0.25;
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      level.gain.value = 0;
      source.connect(filter).connect(level).connect(effectsBus);
      source.start(0, offset);
      return { filter, level };
    };
    rainLevel = strand("highpass", 1500, 0.4, 0.4).level.gain;
    const wind = strand("bandpass", 260, 0.8, 1.7);
    windLevel = wind.level.gain;
    const gust = ctx.createOscillator(), depth = ctx.createGain();
    gust.frequency.value = 0.11;
    depth.gain.value = 90;
    gust.connect(depth).connect(wind.filter.frequency);
    gust.start();
    return true;
  }
  function refreshWeather() {
    if (!air || (!rainLevel && !(air.rain > 0.01 || air.wind > 1.5)) || !weatherBus()) return;
    const now = ctx.currentTime, outside = entered && !document.hidden ? 1 : 0;
    rainLevel.setTargetAtTime(outside * air.rain * 0.13, now, 0.6);
    windLevel.setTargetAtTime(outside * Math.max(0, air.wind - 1.2) * 0.10, now, 0.9);
  }
  function thunder({ power, delay }) {
    if (!entered || !effects.checked || !ctx || ctx.state !== "running" || !weatherBus()) return;
    const at = ctx.currentTime + delay, length = 3.2 + Math.random() * 2.4;
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = "lowpass";
    // A close strike cracks first. A distant one arrives as a low roll.
    filter.frequency.setValueAtTime(140 + 1500 * power * power, at);
    filter.frequency.exponentialRampToValueAtTime(75, at + length);
    level.gain.setValueAtTime(0.0001, at);
    level.gain.exponentialRampToValueAtTime(0.55 * power, at + 0.05 + 0.3 * (1 - power));
    for (let t = 0.5; t < length - 0.6; t += 0.35 + Math.random() * 0.4)
      level.gain.linearRampToValueAtTime(
        0.5 * power * (1 - t / length) * (0.45 + Math.random() * 0.75), at + t);
    level.gain.linearRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(level).connect(effectsBus);
    source.start(at, Math.random() * 2);
    source.stop(at + length + 0.05);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      level.disconnect();
    };
  }
  sim.hearWeather = (next) => {
    air = { rain: sim.reduced ? next.rain * 0.7 : next.rain, wind: next.wind };
    refreshWeather();
  };
  sim.hearThunder = thunder;
  if (sim.air) sim.hearWeather(sim.air);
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
    if (!entered || !effects.checked || !sim.walking || sim.panel || sim.runCountdown || result.closing < 2.2) return;
    const x = (a.x + b.x) * 0.5,
      z = (a.z + b.z) * 0.5,
      now = performance.now(),
      distance = Math.hypot(sim.player.x - x, sim.player.z - z);
    if (
      now < nextCrash ||
      distance > 55 ||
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
      person ? gain * 0.25 : gain * 0.72,
    );
    const hardHit = result.first || result.second || result.closing >= 6;
    if (person && hardHit) sound("soft-thump", x, z, gain * 0.27);
    if (person && now >= nextVoice && distance < 18) {
      nextVoice = now + 2600 + Math.random() * 1000;
      sound(nextReaction(hardHit ? "fall" : "brush"), x, z, hardHit ? 0.23 : 0.19);
    }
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
    refreshScore();
    if (document.hidden) {
      suspendedForPage = ctx.state === "running";
      ctx.suspend().catch(() => {});
    } else if (suspendedForPage) {
      suspendedForPage = false;
      ctx.resume().catch(() => {});
    }
  });
  sim.hearCampus = (type, x, z) => {
    if (type === "bell") sound("scooter-bell", x, z, 0.85);
  };
  return { activate, update, collision, bell };
}
