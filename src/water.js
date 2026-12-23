import * as T from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

// A single reflection target serves the nearest visible pond. Other water
// still reflects the sky, including on devices without float render targets.
export function campusWater(scene, renderer, ground, land) {
  const uniforms = {
    pondImage: { value: null },
    pondProjection: { value: new T.Matrix4() },
    pondBounds: { value: new T.Vector4() },
    pondLevel: { value: 0 },
    pondReflection: { value: 0 },
  };
  const ponds = [];
  for (const [kind, ring] of land) {
    if (kind || ring.length < 3) continue;
    const bounds = new T.Box3();
    for (const [x, z] of ring) bounds.expandByPoint(new T.Vector3(x, 0, z));
    if ((bounds.max.x - bounds.min.x) * (bounds.max.z - bounds.min.z) < 100)
      continue;
    const point = bounds.getCenter(new T.Vector3());
    point.y = ground(point.x, point.z);
    bounds.min.y = point.y - 2;
    bounds.max.y = point.y + 2;
    ponds.push({ bounds, point });
  }
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4(),
    inverse = new T.Matrix4();
  const supported = renderer.extensions.has("EXT_color_buffer_float");
  let mirror,
    last,
    refresh = 0;
  function update(camera, quality, time) {
    uniforms.pondReflection.value = 0;
    if (!supported || (quality !== "high" && quality !== "ultra")) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    );
    let pond,
      best = 112;
    for (const candidate of ponds) {
      const d = candidate.bounds.distanceToPoint(camera.position);
      if (
        d < best &&
        camera.position.y > candidate.point.y + 0.15 &&
        frustum.intersectsBox(candidate.bounds)
      ) {
        best = d;
        pond = candidate;
      }
    }
    if (!pond) return;
    if (!mirror) {
      mirror = new Reflector(new T.BufferGeometry(), {
        textureWidth: 512,
        textureHeight: 320,
        multisample: 0,
        clipBias: 0.001,
      });
      mirror.rotation.x = -Math.PI / 2;
    }
    const width = quality === "ultra" ? 1280 : 768;
    if (mirror.getRenderTarget().width !== width) {
      uniforms.pondImage.value = null;
      mirror.getRenderTarget().setSize(width, width * 0.625);
      refresh = 0;
    }
    if (pond !== last || time >= refresh) {
      mirror.position.copy(pond.point);
      mirror.updateMatrixWorld();
      // Unbind the texture before rendering into it, even for terrain outside
      // the wet area. WebGL forbids sampling any active framebuffer attachment.
      uniforms.pondImage.value = null;
      const shadowPending = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      try {
        mirror.onBeforeRender(renderer, scene, camera);
      } finally {
        renderer.shadowMap.needsUpdate = shadowPending;
      }
      inverse.copy(mirror.matrixWorld).invert();
      uniforms.pondProjection.value.multiplyMatrices(
        mirror.material.uniforms.textureMatrix.value,
        inverse,
      );
      uniforms.pondImage.value = mirror.getRenderTarget().texture;
      const { min, max } = pond.bounds;
      uniforms.pondBounds.value.set(min.x, min.z, max.x, max.z);
      uniforms.pondLevel.value = pond.point.y;
      refresh = time + (quality === "ultra" ? 100 : 180);
      last = pond;
    }
    uniforms.pondReflection.value = 1 - T.MathUtils.smoothstep(best, 82, 112);
  }
  return {
    uniforms,
    update,
    invalidate() {
      refresh = 0;
    },
  };
}
