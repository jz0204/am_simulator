// Local, short-lived comic panels. Use the same contact result that drives physics.
export function crashEffects(sim, layer, soundToggle) {
  let audio,
    last = -Infinity;
  const active = new Set(),
    recent = new WeakMap();
  function enableAudio() {
    if (!soundToggle.checked) return;
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch {
      /* Visual reactions work without audio. */
    }
  }
  soundToggle.addEventListener("change", enableAudio);
  function tone(human, gain) {
    if (audio?.state !== "running" || !soundToggle.checked) return;
    const t = audio.currentTime,
      duration = human ? 0.31 : 0.22;
    const voice = audio.createOscillator(),
      filter = audio.createBiquadFilter(),
      volume = audio.createGain();
    voice.type = human ? "sawtooth" : "triangle";
    voice.frequency.setValueAtTime(human ? 290 : 165, t);
    voice.frequency.exponentialRampToValueAtTime(
      human ? 490 : 48,
      t + duration * 0.32,
    );
    voice.frequency.exponentialRampToValueAtTime(
      human ? 197 : 36,
      t + duration,
    );
    filter.type = human ? "bandpass" : "lowpass";
    filter.frequency.setValueAtTime(human ? 930 : 870, t);
    filter.frequency.exponentialRampToValueAtTime(
      human ? 1380 : 140,
      t + duration,
    );
    volume.gain.setValueAtTime(0.0001, t);
    volume.gain.exponentialRampToValueAtTime(Math.max(0.002, gain), t + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    voice.connect(filter).connect(volume).connect(audio.destination);
    voice.start(t);
    voice.stop(t + duration);
    voice.onended = () => {
      voice.disconnect();
      filter.disconnect();
      volume.disconnect();
    };
  }
  sim.activity.onCollision = (a, b, result) => {
    if (!sim.walking || sim.panel || result.closing < 2.2) return;
    const x = (a.x + b.x) * 0.5,
      z = (a.z + b.z) * 0.5,
      d = Math.hypot(sim.player.x - x, sim.player.z - z);
    const now = performance.now();
    if (
      d > 40 ||
      now - last < 250 ||
      (recent.get(a) ?? 0) > now ||
      (recent.get(b) ?? 0) > now
    )
      return;
    const y = sim.campus.walkHeight(x, z) + 2.45,
      screen = sim.project(x, y, z);
    if (
      !screen.visible ||
      screen.x < 0 ||
      screen.y < 0 ||
      screen.x > sim.viewWidth ||
      screen.y > sim.viewHeight
    )
      return;
    const human = [a.mode, b.mode].some((m) => m === 2 || m === 4);
    const el = document.createElement("b");
    el.className = human ? "comic-yelp" : "comic-crash";
    el.textContent = human
      ? result.first || result.second
        ? "YIKES!"
        : "Oof!"
      : "CRUNCH!";
    const anchor = document.createElement("span");
    anchor.append(el);
    layer.append(anchor);
    const effect = { anchor, x, y, z };
    active.add(effect);
    setTimeout(() => {
      anchor.remove();
      active.delete(effect);
    }, 820);
    last = now;
    recent.set(a, now + 1450);
    recent.set(b, now + 1450);
    tone(human, 0.13 * (1 - d / 48));
  };
  return {
    enableAudio,
    update() {
      for (const effect of active) {
        if (!sim.walking || sim.panel) {
          effect.anchor.remove();
          active.delete(effect);
          continue;
        }
        const screen = sim.project(effect.x, effect.y, effect.z);
        effect.anchor.hidden = !screen.visible;
        effect.anchor.style.transform =
          "translate(" + screen.x + "px," + screen.y + "px)";
      }
    },
  };
}
