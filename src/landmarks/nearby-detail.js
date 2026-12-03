import * as T from "three";
import { asset } from "../assets.js";
import { shaded } from "./model.js";

export function nearbyDetail(
  center,
  path,
  loader,
  invalidate,
  anisotropy,
  build,
) {
  let detail,
    atlas,
    pending,
    wanted = false,
    retryAt = 0;
  function release() {
    for (const mesh of detail.children) {
      mesh.geometry.dispose();
      if (mesh.material !== shaded) {
        mesh.material.dispose();
      }
    }
    atlas.dispose();
    atlas = null;
    detail.removeFromParent();
    detail = null;
  }
  return (eye, quality) => {
    const range =
      quality === "mobile"
        ? 125
        : quality === "balanced"
          ? 165
          : quality === "ultra"
            ? 315
            : 230;
    const distance = eye.distanceToSquared(center);
    // A wider exit radius keeps circling the block from churning GPU buffers.
    wanted = distance < (range + (wanted ? 55 : 0)) ** 2;
    if (!wanted) {
      if (detail) release();
      return;
    }
    if (!detail && !pending && performance.now() >= retryAt) {
      pending = loader
        .loadAsync(asset(path))
        .then((texture) => {
          if (!wanted) {
            texture.dispose();
            return;
          }
          texture.colorSpace = T.SRGBColorSpace;
          texture.anisotropy = Math.min(4, anisotropy);
          detail = build(texture);
          atlas = texture;
          invalidate();
        })
        .catch(() => {
          retryAt = performance.now() + 15000;
        })
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
}
