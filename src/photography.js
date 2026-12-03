import * as T from "three";
import { asset } from "./assets.js";
import compactTiles from "./compact-photography.json" with { type: "json" };

const compact = new Set(compactTiles);

// Four adjacent orthophotos share a sliding atlas. Render the previous patch
// until all four replacements are ready so crossing a tile edge stays seamless.
export function campusPhotography(invalidate, anisotropy) {
  const origin = { value: new T.Vector2(-100000, -100000) },
    photo = { value: null },
    cover = { value: null };
  const cache = new Map(),
    loader = new T.ImageLoader();
  let requested = "",
    targetX = Infinity,
    targetZ = Infinity,
    targetSize = 0,
    version = 0,
    ready = Promise.resolve();
  function get(tile, size) {
    const id = tile + "|" + size;
    // The standalone edition already holds every original in memory.
    const small = size === 1024 && compact.has(tile) && !globalThis.__AGGIELAND_FILES__;
    const photoPath = "photography/" + (small ? "compact/" : "") + tile + ".webp";
    if (!cache.has(id))
      cache.set(
        id,
        Promise.all(
          [photoPath, "surface/" + tile + ".png"].map(
            async (path) => {
              const image = await loader.loadAsync(asset("/data/" + path));
              if (image.width <= size) return image;
              const compact = document.createElement("canvas");
              compact.width = compact.height = size;
              compact.getContext("2d").drawImage(image, 0, 0, size, size);
              return compact;
            },
          ),
        ).catch((error) => {
          cache.delete(id);
          throw error;
        }),
      );
    const row = cache.get(id);
    cache.delete(id);
    cache.set(id, row);
    while (cache.size > (size === 1024 ? 6 : 8))
      cache.delete(cache.keys().next().value);
    return row;
  }
  function atlas(rows, channel, size) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size * 2;
    const ctx = canvas.getContext("2d", { willReadFrequently: channel === 1 });
    rows.forEach((images, i) =>
      ctx.drawImage(
        images[channel],
        (i % 2) * size,
        (i >> 1) * size,
        size,
        size,
      ),
    );
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = channel === 0 ? T.SRGBColorSpace : T.NoColorSpace;
    tex.anisotropy = Math.min(anisotropy, 8);
    if (channel === 1) {
      tex.generateMipmaps = false;
      tex.minFilter = tex.magFilter = T.LinearFilter;
    }
    return tex;
  }
  let maskTile, maskPixels, blockX, blockZ;
  return {
    sidewalk(x, z) {
      const tex = cover.value;
      if (!tex) return null;
      const img = tex.image,
        px = Math.floor(((x - origin.value.x) * img.width) / 800),
        py = Math.floor(((z - origin.value.y) * img.height) / 800);
      if (px < 0 || py < 0 || px >= img.width || py >= img.height) return null;
      const bx = px & ~31,
        bz = py & ~31;
      if (tex !== maskTile || bx !== blockX || bz !== blockZ) {
        maskTile = tex;
        blockX = bx;
        blockZ = bz;
        maskPixels = img.getContext("2d").getImageData(bx, bz, 32, 32).data;
      }
      return maskPixels[((py - bz) * 32 + px - bx) * 4] > 160;
    },
    get ready() {
      return ready;
    },
    origin,
    photo,
    cover,
    update(eye, focus, quality, ground) {
      if (eye.y - ground(eye.x, eye.z) > 170) return;
      const size = quality === "mobile" || quality === "balanced" ? 1024 : 2048;
      // The atlas overlaps the next one by 400 m. Leave a little margin
      // before replacing it, especially when riding along a tile boundary.
      if (
        requested &&
        size === targetSize &&
        Math.abs(focus.x - targetX) < 230 &&
        Math.abs(focus.z - targetZ) < 230
      )
        return;
      const col = T.MathUtils.clamp(
          Math.floor((focus.x + 4000) / 400 - 0.5),
          0,
          14,
        ),
        row = T.MathUtils.clamp(
          Math.floor((focus.z + 2400) / 400 - 0.5),
          0,
          20,
        );
      const key = col + "," + row + "," + size;
      if (requested === key) return;
      requested = key;
      targetSize = size;
      targetX = -4000 + (col + 1) * 400;
      targetZ = -2400 + (row + 1) * 400;
      const rev = ++version,
        i = row * 16 + col;
      ready = Promise.all(
        [i, i + 1, i + 16, i + 17].map((tile) => get(tile, size)),
      )
        .then((rows) => {
          if (rev !== version) return;
          const p = atlas(rows, 0, size),
            m = atlas(rows, 1, 1024);
          photo.value?.dispose();
          cover.value?.dispose();
          photo.value = p;
          cover.value = m;
          origin.value.set(-4000 + 400 * col, -2400 + 400 * row);
          invalidate();
        })
        .catch(() => {
          if (rev === version)
            setTimeout(() => {
              if (rev === version) {
                requested = "";
                invalidate();
              }
            }, 6000);
        });
    },
  };
}
