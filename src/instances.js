import * as T from "three";

export function instanceLayer(scene, geometry, material, capacity) {
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.visible = false;
  mesh.count = 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
export function fillLayer(mesh, items, paint = true) {
  mesh.count = items.length;
  mesh.visible = items.length > 0;
  if (!mesh.visible) return;
  items.forEach((item, i) => {
    mesh.setMatrixAt(i, item.matrix);
    if (paint) mesh.setColorAt(i, item.color);
  });
  uploadInstances(mesh);
  mesh.computeBoundingSphere();
}

export function uploadInstances(mesh) {
  if (!mesh.count) return;
  for (const buffer of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!buffer) continue;
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, mesh.count * buffer.itemSize);
    buffer.needsUpdate = true;
  }
}
