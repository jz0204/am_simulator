import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { random } from "./materials.js";

// Seconds and strength of the wind, shared by every leafy material.
export const breeze = { value: new T.Vector2(0, 0.6) };

// A crown is a set of rounded leaf masses at the ends of its branches. Small
// curved cards cover each mass. They take their lighting from the shape of the
// mass, and from how much sky the neighbouring masses leave open.
export class Crown {
  constructor(seed) {
    this.rng = random(seed);
    this.lobes = [];
    this.cards = [];
  }
  lobe(centre, radius, count, size, squash = 0.82, bloom = null) {
    const lobe = { centre, radius, squash, bloom };
    this.lobes.push(lobe);
    for (let i = 0; i < count; i++) this.cards.push({ lobe, i, count, size });
  }
  build(centre, reach) {
    const { rng, lobes } = this, cards = this.cards.slice();
    // A shuffled order lets compact devices draw an even share of every crown.
    for (let i = cards.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    const position = [], normal = [], uv = [], spray = [], colour = [], index = [];
    const out = new T.Vector3(), face = new T.Vector3(), side = new T.Vector3(), rise = new T.Vector3(),
      at = new T.Vector3(), n = new T.Vector3(), whole = new T.Vector3();
    const openness = () => {
      let open = 1;
      for (const { centre: c, radius } of lobes) {
        const dx = c.x - at.x, dy = c.y - at.y, dz = c.z - at.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > radius * radius * 16) continue;
        const d = Math.sqrt(d2) || 1e-6, towards = (dx * n.x + dy * n.y + dz * n.z) / d;
        if (d < radius * 0.80) open *= 0.66 + 0.34 * (d / (radius * 0.80));
        else open *= 1 - 0.50 * Math.min(1, (radius * radius) / d2) * Math.max(0, towards + 0.25) / 1.25;
      }
      return Math.max(0.12, open);
    };
    for (const { lobe, i, count, size } of cards) {
      // Even coverage over the mass, thinner on its hidden underside.
      const y = 1 - ((i + 0.5) / count) * 1.72, angle = i * 2.39996 + rng() * 0.7, ring = Math.sqrt(Math.max(0, 1 - y * y));
      out.set(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
      const depth = 0.70 + 0.34 * rng();
      const base = lobe.centre.clone().add(new T.Vector3(out.x, out.y * lobe.squash, out.z).multiplyScalar(lobe.radius * depth));
      face.copy(out).add(new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(1.55)).normalize();
      side.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(face).normalize();
      rise.crossVectors(face, side);
      const half = size * (0.40 + rng() * 0.22), curl = half * (0.18 + rng() * 0.30);
      const tile = Math.floor(rng() * 4), u0 = (tile % 2) * 0.5, v0 = Math.floor(tile / 2) * 0.5, share = rng();
      const flower = lobe.bloom && out.y + rng() * 0.5 > 0.05 ? lobe.bloom : [1, 1, 1];
      const first = position.length / 3;
      for (const v of [-1, 1]) for (const u of [-1, 0, 1]) {
        at.copy(base).addScaledVector(side, u * half).addScaledVector(rise, v * half).addScaledVector(face, -curl * u * u);
        n.copy(at).sub(lobe.centre).divideScalar(lobe.radius);
        whole.copy(at).sub(centre).divide(reach);
        n.multiplyScalar(0.92).addScaledVector(whole, 0.62).addScaledVector(face, 0.42);
        n.y += 0.10;
        n.normalize();
        position.push(at.x, at.y, at.z);
        normal.push(n.x, n.y, n.z);
        uv.push(u0 + (u + 1) * 0.25, v0 + (v + 1) * 0.25);
        spray.push(share, openness());
        colour.push(...flower);
      }
      index.push(first, first + 1, first + 3, first + 3, first + 1, first + 4, first + 1, first + 2, first + 4, first + 4, first + 2, first + 5);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geometry.setAttribute("spray", new T.Float32BufferAttribute(spray, 2));
    if (lobes.some((lobe) => lobe.bloom)) geometry.setAttribute("color", new T.Float32BufferAttribute(colour, 3));
    geometry.setIndex(index);
    return geometry;
  }
}

// A tapering limb along a smooth curve.
export function limb(points, radii, sides = 7, steps = points.length * 2, wrap = 1, run = 1) {
  const curve = new T.CatmullRomCurve3(points), frame = curve.computeFrenetFrames(steps, false), length = curve.getLength();
  const position = [], normal = [], uv = [], index = [], at = new T.Vector3(), n = new T.Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, k = Math.min(Math.floor(t * (radii.length - 1)), radii.length - 2);
    const r = T.MathUtils.lerp(radii[k], radii[k + 1], t * (radii.length - 1) - k);
    curve.getPointAt(t, at);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      n.copy(frame.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frame.binormals[i], Math.sin(a));
      position.push(at.x + n.x * r, at.y + n.y * r, at.z + n.z * r);
      normal.push(n.x, n.y, n.z);
      uv.push((j / sides) * wrap, t * length * run);
      if (i < steps && j < sides) {
        const a0 = i * (sides + 1) + j, b0 = a0 + sides + 1;
        index.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

// Campus shade trees in unit size: a low spreading live oak, an upright oak
// and an older live oak with an uneven crown. Every instance scales one of them.
const habits = [
  { base: 0.40, top: 0.90, spread: 0.42, fork: 0.23, rings: [[0.04, 8, 1], [0.38, 9, 1.02], [0.72, 8, 0.80], [0.96, 5, 0.42]], lean: 0.00 },
  { base: 0.36, top: 0.92, spread: 0.36, fork: 0.27, rings: [[0.06, 6, 0.86], [0.32, 8, 1.02], [0.62, 7, 0.94], [0.84, 5, 0.66], [0.99, 3, 0.28]], lean: 0.01 },
  { base: 0.42, top: 0.88, spread: 0.43, fork: 0.21, rings: [[0.02, 7, 1.04], [0.34, 9, 0.98], [0.74, 7, 0.82], [0.99, 4, 0.44]], lean: 0.035 },
];
export function shadeTree(variant) {
  const habit = habits[variant], rng = random(711 + variant * 193), crown = new Crown(97 + variant * 41), bark = [];
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const sites = [];
  habit.rings.forEach(([t, count, reach], ring) => {
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.5 * (ring % 2) + (rng() - 0.5) * 0.55) / count) * Math.PI * 2;
      const uneven = 1 + 0.13 * Math.sin(angle * 2 + variant * 2.1) + (rng() - 0.5) * 0.24;
      const r = habit.spread * reach * uneven * 0.80, radius = (0.112 + rng() * 0.046) * (1 - 0.10 * t);
      sites.push({ radius, at: V(Math.cos(angle) * r + habit.lean, T.MathUtils.lerp(habit.base, habit.top - radius * 0.6, t) + (rng() - 0.5) * 0.055, Math.sin(angle) * r) });
    }
  });
  for (let i = 0; i < 5; i++) {
    const angle = i * 2.4 + 0.6, r = habit.spread * 0.36;
    sites.push({ radius: 0.13, at: V(Math.cos(angle) * r, T.MathUtils.lerp(habit.base, habit.top, 0.34 + i * 0.10), Math.sin(angle) * r) });
  }
  for (const { at, radius } of sites) crown.lobe(at, radius, 18, 0.200);

  const fork = V(0.012 * (variant - 1), habit.fork, 0.008);
  bark.push(limb([V(0, -0.02, 0), V(0.004, 0.035, 0.002), V(-0.004, habit.fork * 0.55, 0.004), fork], [0.050, 0.033, 0.027, 0.028], 11, 9, 2, 7));
  for (let i = 0; i < 6; i++) {
    const a = ((i + rng() * 0.5) / 6) * Math.PI * 2, reach = 0.062 + rng() * 0.03;
    bark.push(limb([V(0, 0.050, 0), V(Math.cos(a) * reach * 0.5, 0.012, Math.sin(a) * reach * 0.5), V(Math.cos(a) * reach, -0.008, Math.sin(a) * reach)], [0.022, 0.012, 0.004], 6, 4, 1, 7));
  }
  // Each limb leaves the nearest part of the framework already in place.
  const nodes = [{ at: fork, radius: 0.026 }];
  for (const site of sites.sort((a, b) => a.at.distanceToSquared(fork) - b.at.distanceToSquared(fork))) {
    let from = nodes[0], best = Infinity;
    for (const node of nodes) {
      const cost = node.at.distanceTo(site.at) + node.at.distanceTo(fork) * 0.42 + Math.max(0, node.at.y - site.at.y + 0.01) * 5;
      if (cost < best) { best = cost; from = node; }
    }
    const length = from.at.distanceTo(site.at), start = Math.min(from.radius * 0.88, 0.0055 + length * 0.052);
    const bow = V(rng() - 0.5, 0.30 + rng() * 0.5, rng() - 0.5).multiplyScalar(length * 0.17);
    const a = from.at.clone().lerp(site.at, 0.36).add(bow), b = from.at.clone().lerp(site.at, 0.70).addScaledVector(bow, 0.62);
    bark.push(limb([from.at, a, b, site.at], [start, start * 0.80, start * 0.58, 0.0034], start > 0.013 ? 8 : 6, 7, start > 0.013 ? 1 : 0.5, 7));
    nodes.push({ at: a, radius: start * 0.80 }, { at: b, radius: start * 0.58 });
    for (let k = 0; k < 4; k++) {
      const angle = k * 1.7 + rng() * 1.4, tip = site.at.clone().add(V(Math.cos(angle), 0.15 + rng() * 0.8, Math.sin(angle)).multiplyScalar(site.radius * 0.86));
      bark.push(limb([b.clone().lerp(site.at, 0.3 + k * 0.2), site.at.clone().lerp(tip, 0.45).add(V(0, 0.012, 0)), tip], [0.0042, 0.0028, 0.0010], 4, 3, 0.4, 7));
    }
  }
  const middle = V(habit.lean * 0.5, T.MathUtils.lerp(habit.base, habit.top, 0.36), 0);
  const leaves = crown.build(middle, V(habit.spread, (habit.top - habit.base) * 0.62, habit.spread));
  const wood = mergeGeometries(bark);
  bark.forEach((part) => part.dispose());
  // The bark inside the crown sees less of the sky.
  const position = wood.attributes.position, spray = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    spray[i * 2] = 0.5;
    spray[i * 2 + 1] = 1 - 0.52 * T.MathUtils.smoothstep(position.getY(i), habit.fork * 0.85, habit.base + 0.10);
  }
  wood.setAttribute("spray", new T.BufferAttribute(spray, 2));
  // Keep every variant inside the frame of its distant views.
  leaves.computeBoundingBox();
  const { min, max } = leaves.boundingBox, across = 0.535 / Math.max(-min.x, max.x, -min.z, max.z), up = 0.982 / max.y;
  for (const part of [wood, leaves]) part.scale(across, up, across);
  return { wood, leaves };
}
