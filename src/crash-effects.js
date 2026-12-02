// Draw each kind of reaction without replacement. Crowded intersections have
// enough consecutive impacts that independent random picks sound repetitive.
const reactions = {
  airborne: [
    "I can see my dorm!",
    "Extra air credit!",
    "Unplanned layover!",
    "Guess I’m a flyer.",
    "Gravity graded that.",
    "That’s my stop!",
    "My backpack flew coach!",
    "Howdy, altitude!",
    "Is flight a lab credit?",
    "Tell my TA I flew!",
  ],
  rider: [
    "Scoot happens.",
    "Handlebars, behave!",
    "Who ordered the wobble?",
    "I meant to park!",
    "Steering is an elective.",
    "Recalculating…",
    "My bell said howdy!",
    "That turn was curved.",
  ],
  pedestrian: [
    "My coffee!",
    "Howdy—whoa!",
    "I yield! I yield!",
    "Saved by the backpack!",
    "Pop quiz?!",
    "There goes my breakfast.",
    "That woke me up!",
    "Personal space, Ags!",
  ],
  transit: [
    "Express to Oopsville.",
    "Next stop: paperwork.",
    "Mind the bonk.",
    "Transfer denied.",
    "Revised bus timetable.",
    "A very local stop.",
  ],
  fender: [
    "Parallel parking final.",
    "The bumpers met.",
    "That’ll buff out?",
    "Group project energy.",
    "An unscheduled carpool.",
    "Awkward four-way Howdy.",
  ],
  sound: [
    "KRAK!",
    "KER-CHUNK!",
    "BONK!",
    "CLANG!",
    "KA-THUNK!",
    "SKRONK!",
    "BWONK!",
  ],
};
function comicDeck() {
  const bags = new Map(),
    previous = new Map();
  return (kind) => {
    let bag = bags.get(kind);
    if (!bag?.length) {
      bag = [...reactions[kind]];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      if (bag.at(-1) === previous.get(kind)) {
        [bag[0], bag[bag.length - 1]] = [bag.at(-1), bag[0]];
      }
      bags.set(kind, bag);
    }
    const line = bag.pop();
    previous.set(kind, line);
    return line;
  };
}

// Local, short-lived comic panels. Use the same contact result that drives physics.
export function crashEffects(sim, layer, soundToggle) {
  let audio,
    last = -Infinity;
  const draw = comicDeck();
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
    const toppled = result.first || result.second;
    const kind = human
      ? toppled
        ? "airborne"
        : a.mode === 4 || b.mode === 4
          ? "rider"
          : "pedestrian"
      : a.mode === 8 || b.mode === 8
        ? "transit"
        : "fender";
    const line = draw(kind);
    el.textContent = human ? line : draw("sound");
    if (!human) {
      const caption = document.createElement("small");
      caption.textContent = line;
      el.append(caption);
    }
    const duration = 1000 + line.length * 24;
    el.style.setProperty("--comic-time", duration + "ms");
    const anchor = document.createElement("span");
    anchor.append(el);
    layer.append(anchor);
    const effect = { anchor, x, y, z, halfWidth: el.offsetWidth * 0.56 + 5 };
    active.add(effect);
    setTimeout(() => {
      anchor.remove();
      active.delete(effect);
    }, duration);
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
        const left = Math.max(
          effect.halfWidth,
          Math.min(sim.viewWidth - effect.halfWidth, screen.x),
        );
        effect.anchor.style.transform =
          "translate(" + left + "px," + screen.y + "px)";
      }
    },
  };
}
