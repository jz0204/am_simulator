import { MathUtils } from "three";

const { clamp, lerp, smoothstep } = MathUtils;
const rad = Math.PI / 180;

export const thighLength = 0.443,
  calfLength = 0.356,
  ankleHeight = 0.065,
  hipHeight = 0.905;
/** Traffic actors accumulate this much `gait` for every metre they travel. */
export const gaitPerMetre = 3.7;
const toeReach = 0.177,
  heelReach = 0.087;

/** Lowest point of a shoe below its ankle. Lowered toes are a positive pitch. */
export const soleDrop = (pitch) =>
  ankleHeight * Math.cos(pitch) +
  Math.max(toeReach * Math.sin(pitch), -heelReach * Math.sin(pitch));

/** Bend a leg so its ankle lies `down` below and `forward` of the hip. */
export function solveLeg(down, forward, out) {
  out.knee = Math.acos(
    clamp(
      (down * down + forward * forward - thighLength ** 2 - calfLength ** 2) /
        (2 * thighLength * calfLength),
      -1,
      1,
    ),
  );
  out.thigh =
    -Math.atan2(forward, down) -
    Math.atan2(
      calfLength * Math.sin(out.knee),
      thighLength + calfLength * Math.cos(out.knee),
    );
  return out;
}

const wrap = (keys, i) => keys[((i % keys.length) + keys.length) % keys.length];
// Smooth periodic interpolation that keeps the joints' angular velocity.
function curve(keys, cycle) {
  const at = (cycle - Math.floor(cycle)) * keys.length,
    i = Math.floor(at),
    f = at - i;
  const a = wrap(keys, i),
    b = wrap(keys, i + 1);
  const v0 = (b - wrap(keys, i - 1)) * 0.5,
    v1 = (wrap(keys, i + 2) - a) * 0.5,
    d = b - a;
  return a + f * (v0 + f * (3 * d - 2 * v0 - v1 + f * (v0 + v1 - 2 * d)));
}

// A stride starts at heel strike. The planted shoe rolls from heel to toe over
// one fixed spot while the hips travel past it; the lifted shoe then swings to
// the next spot. Joint angles are solved from that path, so feet cannot slide.
function strideTable({ length, contact, strike, hips, shoe, lift, push, reach }) {
  const samples = 60,
    table = { thigh: [], knee: [], shoe: [], air: [] };
  const pitch = (c) => curve(shoe, c) * rad;
  const planted = (c) => {
    const p = pitch(c),
      ball = p > 0 ? toeReach : -heelReach;
    return (
      strike - length * c + ball - ball * Math.cos(p) + ankleHeight * Math.sin(p)
    );
  };
  const height = (c) => {
    if (c < contact) return 0;
    return lift((c - contact) / (1 - contact));
  };
  const swing = 1 - contact,
    leave = planted(contact),
    land = planted(0);
  for (let i = 0; i < samples; i++) {
    const c = i / samples;
    let forward = planted(c);
    if (c >= contact) {
      const u = (c - contact) / swing,
        v0 = -length * swing * push,
        v1 = -length * swing * reach;
      forward =
        (2 * u ** 3 - 3 * u * u + 1) * leave +
        (u ** 3 - 2 * u * u + u) * v0 +
        (3 * u * u - 2 * u ** 3) * land +
        (u ** 3 - u * u) * v1;
    }
    const p = pitch(c);
    const leg = solveLeg(hips(c) - height(c) - soleDrop(p), forward, {});
    table.thigh.push(leg.thigh);
    table.knee.push(leg.knee);
    table.shoe.push(p);
    table.air.push(Math.min(height(c), height((c + 0.5) % 1)));
  }
  return table;
}
/** Metres covered by one stride (two steps) of the standard rig. */
export const walkStride = 1.32,
  runStride = 2.5;
const walk = strideTable({
  length: walkStride,
  contact: 0.61,
  strike: 0.305,
  // Lowest as the weight changes legs, highest as the body passes over the foot.
  hips: (c) => 0.845 - 0.013 * Math.cos(4 * Math.PI * (c - 0.025)),
  shoe: [
    -20, -8, 0, 0, 0, 0, 1, 4, 9, 15, 24, 37, 50, 55, 43, 26, 9, -5, -14, -20,
  ],
  lift: (u) => 0.036 * Math.sin(Math.PI * u) ** 0.8,
  push: 0.3,
  reach: 0.3,
});
const jog = strideTable({
  length: runStride,
  contact: 0.3,
  strike: 0.225,
  // The knees absorb each landing before a short flight.
  hips: (c) => 0.832 - 0.036 * Math.cos(4 * Math.PI * (c - 0.15)),
  shoe: [
    -9, -2, 0, 6, 20, 42, 61, 75, 86, 93, 94, 88, 77, 62, 46, 30, 16, 4, -6, -11,
  ],
  lift: (u) =>
    0.235 * Math.sin(Math.PI * u ** 0.8) ** 1.3 * (1 - 0.25 * u),
  push: 0.3,
  reach: 0.4,
});
export function legCycle(cycle, run, out) {
  for (const joint of ["thigh", "knee", "shoe"])
    out[joint] = run
      ? lerp(curve(walk[joint], cycle), curve(jog[joint], cycle), run)
      : curve(walk[joint], cycle);
  return out;
}
/** Height of a runner's lower shoe between one landing and the next. */
export const flight = (cycle) => Math.max(0, curve(jog.air, cycle));
/** Strides per second that keep the shoes planted at this ground speed. */
export function strideRate(speed, weight, run) {
  const length = lerp(walkStride * Math.max(0.4, weight), runStride, run);
  return Math.min(
    Math.max(0, speed) / length,
    1.3 + 0.4 * run + 0.5 * smoothstep(speed, 5, 10.5),
  );
}
