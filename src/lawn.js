import { uploadInstances } from "./instances.js";
import * as T from "three";
import { random } from "./materials.js";

// A small survey-mask readback supplies the turf fraction near the camera.
// World-aligned seeds keep individual grass tufts fixed while the player moves.
export function lawn(scene, photography, ground, lighting, landscape) {
  // Sample the same campus-wide base as the shader, including previously
  // unmarked planting beds. Fine survey pixels still exclude paths and roads.
  const atlas = document.createElement("canvas");
  atlas.width = 1280;
  atlas.height = 1760;
  const ctx = atlas.getContext("2d");
  ctx.drawImage(landscape.image, 0, 0, atlas.width, atlas.height);
  const basePixels = ctx.getImageData(0, 0, atlas.width, atlas.height).data;
  const base = new Uint8Array(atlas.width * atlas.height);
  for (let i = 0; i < base.length; i++) base[i] = basePixels[i * 4 + 3];
  atlas.width = atlas.height = 1;
  const geometry = new T.BufferGeometry(),
    pos = [],
    colors = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.399,
      x = Math.cos(a) * 0.07,
      z = Math.sin(a) * 0.07;
    pos.push(
      x - 0.012,
      0,
      z,
      x + 0.012,
      0,
      z,
      x * 1.55,
      0.055 + (i % 3) * 0.016,
      z * 1.55 + 0.02,
    );
    colors.push(0.37, 0.56, 0.34, 0.37, 0.56, 0.34, 0.61, 0.76, 0.42);
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  // Upward normals keep the slender blades lit as part of the ground cover.
  const normals = new Float32Array(pos.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geometry.setAttribute("normal", new T.BufferAttribute(normals, 3));
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      T.ShaderChunk.normal_fragment_begin.replace(
        "normal *= faceDirection;",
        "",
      ),
    );
  };
  lighting.shadeMaterial(material);
  const mesh = new T.InstancedMesh(geometry, material, 6000);
  mesh.receiveShadow = true;
  mesh.count = 0;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const dummy = new T.Object3D(),
    color = new T.Color();
  let prev = "",
    source;
  const rand = (x, z) => {
    let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return (p, quality) => {
    const texture = photography.cover.value;
    mesh.visible = texture && p.y - ground(p.x, p.z) < 12;
    if (!mesh.visible) return;
    const cx = Math.floor(p.x / 3) * 3,
      cz = Math.floor(p.z / 3) * 3,
      k = cx + "," + cz + "," + quality;
    if (k === prev && texture === source) return;
    prev = k;
    source = texture;
    const img = texture.image,
      scale = img.width / 800,
      r =
        quality === "mobile"
          ? 9
          : quality === "balanced"
            ? 12
            : quality === "ultra"
              ? 24
              : 18,
      spacing =
        quality === "mobile" ? 0.92 : quality === "balanced" ? 0.75 : 0.55;
    const ox = photography.origin.value.x,
      oz = photography.origin.value.y;
    const left = Math.floor((cx - r - ox) * scale),
      top = Math.floor((cz - r - oz) * scale),
      width = Math.ceil((2 * r + 2) * scale);
    const pixels = img
      .getContext("2d")
      .getImageData(left, top, width, width).data;
    mesh.count = 0;
    for (let i = Math.ceil((cx - r) / spacing); i < (cx + r) / spacing; i++)
      for (let j = Math.ceil((cz - r) / spacing); j < (cz + r) / spacing; j++) {
        const n = rand(i, j),
          x = (i + n) * spacing,
          z = (j + rand(j, i + 9)) * spacing;
        if ((x - cx) ** 2 + (z - cz) ** 2 > r * r) continue;
        const idx =
          4 *
          ((Math.floor((z - oz) * scale) - top) * width +
            Math.floor((x - ox) * scale) -
            left);
        if (!pixels[idx + 3] || pixels[idx] > 16 || pixels[idx + 2] > 8)
          continue;
        if (pixels[idx + 1] < 180) {
          const col = Math.floor((x + 4000) / 5),
            row = Math.floor((z + 2400) / 5);
          if (
            col < 0 || col >= 1280 || row < 0 || row >= 1760 ||
            base[row * 1280 + col] < 230
          ) continue;
        }
        dummy.position.set(x, ground(x, z) - 0.014, z);
        dummy.rotation.y = n * 6.283;
        dummy.scale.setScalar(0.48 + n * 0.55);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count, dummy.matrix);
        mesh.setColorAt(
          mesh.count++,
          color.setRGB(0.27 + n * 0.14, 0.32 + n * 0.15, 0.2 + n * 0.05),
        );
      }
    uploadInstances(mesh);
  };
}

// Patches of longer grass soften natural pond banks. Surveyed water polygons
// determine the bank; the clumps themselves are a landscape reconstruction.
export function pondPlantings(scene, land, ground, lighting) {
  const pos = [],
    col = [],
    indices = [];
  for (let i = 0; i < 17; i++) {
    const angle = i * 2.4,
      dx = Math.cos(angle),
      dz = Math.sin(angle),
      reach = 0.13 + (i % 5) * 0.041;
    const width = 0.014 + (i % 3) * 0.006,
      height = 0.33 + (i % 7) * 0.055,
      start = pos.length / 3;
    for (const [spread, h, w] of [
      [0.26, 0, 1],
      [0.62, 0.64, 0.72],
      [1.28, 1, 0.06],
    ]) {
      for (const side of [-1, 1]) {
        pos.push(
          dx * spread * reach - dz * width * w * side,
          height * h,
          dz * spread * reach + dx * width * w * side,
        );
        const tip = i % 4 === 0;
        col.push(
          0.15 + h * (tip ? 0.42 : 0.18),
          0.22 + h * (tip ? 0.3 : 0.16),
          0.07 + h * (tip ? 0.23 : 0.06),
        );
      }
    }
    indices.push(
      start,
      start + 1,
      start + 2,
      start + 2,
      start + 1,
      start + 3,
      start + 2,
      start + 3,
      start + 4,
      start + 4,
      start + 3,
      start + 5,
    );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  lighting.shadeMaterial(mat);
  const mesh = new T.InstancedMesh(geo, mat, 2400);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  mesh.count = 0;
  scene.add(mesh);
  const patches = [],
    dummy = new T.Object3D(),
    rng = random(12422);
  for (const [kind, ring] of land) {
    if (kind || ring.length < 3) continue;
    const area = ring.reduce((sum, [x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return sum + x * v - z * u;
    }, 0);
    if (Math.abs(area) < 1100) continue;
    const side = Math.sign(area),
      points = [];
    let chain = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i],
        [u, v] = ring[(i + 1) % ring.length],
        dx = u - x,
        dz = v - z,
        length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      for (
        let at = 0.25 + rng() * 0.35;
        at < length;
        at += 0.4 + rng() * 0.51
      ) {
        const t = chain + at;
        if (Math.sin(t * 0.28) + 0.66 * Math.cos(t * 0.073) < 0.35) continue;
        const inset = (rng() * 1.65 + 0.22) * side;
        points.push([
          x + (dx * at + dz * inset) / length,
          z + (dz * at - dx * inset) / length,
          rng() * 6.28,
          0.55 + rng() * 0.65,
        ]);
      }
      chain += length;
    }
    if (points.length) {
      const xs = ring.map((p) => p[0]),
        zs = ring.map((p) => p[1]);
      patches.push({
        points,
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        z0: Math.min(...zs),
        z1: Math.max(...zs),
      });
    }
  }
  let oldX = Infinity,
    oldZ = Infinity,
    oldRange;
  return (eye, quality) => {
    const range =
      eye.y - ground(eye.x, eye.z) > 36 ? 0 : quality === "mobile" ? 32 : 65;
    if (range === oldRange && Math.hypot(eye.x - oldX, eye.z - oldZ) < 5)
      return;
    oldX = eye.x;
    oldZ = eye.z;
    oldRange = range;
    mesh.count = 0;
    if (range)
      for (const bed of patches) {
        if (
          eye.x + range < bed.x0 ||
          eye.x - range > bed.x1 ||
          eye.z + range < bed.z0 ||
          eye.z - range > bed.z1
        )
          continue;
        for (const [x, z, yaw, size] of bed.points) {
          if (
            mesh.count >= mesh.instanceMatrix.count ||
            Math.hypot(eye.x - x, eye.z - z) > range
          )
            continue;
          dummy.position.set(x, ground(x, z) - 0.025, z);
          dummy.rotation.y = yaw;
          dummy.scale.setScalar(size);
          dummy.updateMatrix();
          mesh.setMatrixAt(mesh.count++, dummy.matrix);
        }
      }
    mesh.visible = mesh.count > 0;
    uploadInstances(mesh);
  };
}
