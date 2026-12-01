import * as T from "three";

// A small survey-mask readback supplies the turf fraction near the camera.
// World-aligned seeds keep individual grass tufts fixed while the player moves.
export function lawn(scene, photography, ground) {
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
      0.085 + (i % 3) * 0.024,
      z * 1.55 + 0.02,
    );
    colors.push(0.39, 0.46, 0.2, 0.39, 0.46, 0.2, 0.78, 0.83, 0.39);
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    6000,
  );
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
    mesh.visible =
      quality !== "mobile" && texture && p.y - ground(p.x, p.z) < 12;
    if (!mesh.visible) return;
    const cx = Math.floor(p.x / 3) * 3,
      cz = Math.floor(p.z / 3) * 3,
      k = cx + "," + cz + "," + quality;
    if (k === prev && texture === source) return;
    prev = k;
    source = texture;
    const img = texture.image,
      scale = img.width / 800,
      r = quality === "balanced" ? 12 : quality === "ultra" ? 24 : 18,
      spacing = quality === "balanced" ? 0.75 : 0.55;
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
        if (pixels[idx + 1] < 180 || !pixels[idx + 3]) continue;
        dummy.position.set(x, ground(x, z) - 0.014, z);
        dummy.rotation.y = n * 6.283;
        dummy.scale.setScalar(0.55 + n * 0.8);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count, dummy.matrix);
        mesh.setColorAt(
          mesh.count++,
          color.setRGB(0.27 + n * 0.14, 0.32 + n * 0.15, 0.2 + n * 0.05),
        );
      }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}
