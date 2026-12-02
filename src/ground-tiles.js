import { groundMaterial } from "./plaza.js";
import { asset } from "./assets.js";
import { SRGBColorSpace } from "three";

import { tiles, areaUV } from "./world.js";

// Both base atlases stay resident while nearby photographic tiles stream in.
export function groundTiles(
  loader,
  atlas,
  areaAtlas,
  grain,
  anisotropy,
  invalidate,
  photography,
  lighting,
  landscape,
  sky,
  water,
) {
  const base = tiles.map(({ core, x, z }, i) => {
    const texture = (core ? atlas : areaAtlas).clone();
    if (core) {
      texture.repeat.set(0.25, 0.25);
      texture.offset.set((i % 4) * 0.25, (3 - Math.floor(i / 4)) * 0.25);
    } else {
      texture.repeat.set(1 / 8, 1 / 11);
      texture.offset.set(...areaUV(x - 400, z + 400));
    }
    return texture;
  });
  const materials = base.map((t) =>
    lighting.shadeMaterial(
      groundMaterial(t, grain, photography, landscape, sky, water),
    ),
  );
  const roofs = base.map((t) =>
    groundMaterial(t, grain, photography, landscape, sky, water, false),
  );
  const resident = new Map(),
    pending = new Set(),
    retryAfter = new Map();
  const tileLimit = { mobile: 3, balanced: 4, high: 8, ultra: 16 };
  let wanted = [],
    limit = 0,
    samples = atlas.anisotropy,
    timer,
    lastX = Infinity,
    lastZ = Infinity,
    lastEyeX = Infinity,
    lastEyeZ = Infinity;

  let initialTilesReady;
  function trim() {
    for (const [id, texture] of resident) {
      if (resident.size <= limit) break;
      if (wanted.includes(id)) continue;
      materials[id].map = roofs[id].map = base[id];
      resident.delete(id);
      texture.dispose();
    }
  }
  function pump() {
    for (const id of wanted) {
      if (pending.size >= 2) break;
      if (
        resident.has(id) ||
        pending.has(id) ||
        (retryAfter.get(id) ?? 0) > Date.now()
      )
        continue;
      pending.add(id);
      loader
        .loadAsync(asset("/data/" + tiles[id].file))
        .then((texture) => {
          if (!wanted.includes(id)) {
            texture.dispose();
            return;
          }
          texture.colorSpace = SRGBColorSpace;
          texture.anisotropy = samples;
          materials[id].map = roofs[id].map = texture;
          resident.set(id, texture);
          trim();
          invalidate();
        })
        .catch(() => {
          // The complete lower-resolution map remains usable during a network error.
          retryAfter.set(id, Date.now() + 30000);
        })
        .finally(() => {
          pending.delete(id);
          pump();
        });
    }
    if (initialTilesReady && !pending.size) {
      initialTilesReady();
      initialTilesReady = null;
    }
  }
  function distance(id, x, z) {
    const { x: cx, z: cz } = tiles[id];
    // Prefer the tile containing the point, using its centre to break ties.
    return (
      Math.hypot(
        Math.max(0, Math.abs(x - cx) - 400),
        Math.max(0, Math.abs(z - cz) - 400),
      ) +
      0.001 * Math.hypot(x - cx, z - cz)
    );
  }
  function update(eye, focus, quality) {
    if (
      limit === tileLimit[quality] &&
      Math.hypot(focus.x - lastX, focus.z - lastZ) < 65 &&
      Math.hypot(eye.x - lastEyeX, eye.z - lastEyeZ) < 100
    )
      return wanted;
    lastX = focus.x;
    lastZ = focus.z;
    lastEyeX = eye.x;
    lastEyeZ = eye.z;
    limit = tileLimit[quality];
    const next =
      quality === "mobile" || quality === "balanced"
        ? Math.min(4, anisotropy)
        : anisotropy;
    if (next !== samples) {
      samples = next;
      for (const texture of [...base, ...resident.values()]) {
        texture.anisotropy = samples;
        texture.needsUpdate = true;
      }
    }
    const order = base.map((t, id) => ({
      id,
      score: Math.min(
        distance(id, focus.x, focus.z),
        distance(id, eye.x, eye.z) + 100,
      ),
    }));
    wanted = order
      .sort((a, b) => a.score - b.score)
      .slice(0, limit)
      .map((t) => t.id);
    trim();
    clearTimeout(timer);
    timer = setTimeout(pump, 150);
    return wanted;
  }
  window.addEventListener("online", () => {
    retryAfter.clear();
    pump();
  });
  return {
    materials,
    roofs,
    update,
    prepare() {
      clearTimeout(timer);
      return new Promise((resolve) => {
        initialTilesReady = resolve;
        pump();
      });
    },
  };
}
