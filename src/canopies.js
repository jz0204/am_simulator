import { leafMaterial, nearFade, treeTint } from "./tree-shading.js";
import { uploadInstances } from "./instances.js";
import * as T from "three";
import { foliageTexture, facade } from "./materials.js";
import { shadeTree } from "./foliage.js";

const ranges = { mobile: 44, balanced: 58, high: 82, ultra: 120 };

export function closeCanopies(scene, ground, multisampled) {
  const bins = new Map(),
    obj = new T.Object3D(),
    wood = facade("oak").clone(),
    radius = { value: 55 },
    tint = new T.Color(),
    centre = "instanceMatrix[3].xyz+vec3(0.,instanceMatrix[1].y*.5-.1,0.)",
    // Crowns are ten or twelve metres wide, so a metre is about a tenth.
    green = leafMaterial({ map: foliageTexture(), multisampled, scale: 0.09, radius, centre });
  wood.onBeforeCompile = (shader) => {
    shader.vertexShader = "attribute vec2 spray;varying float shelter;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nshelter=spray.y;");
    shader.fragmentShader = "varying float shelter;\n" +
      shader.fragmentShader.replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse*=shelter;\n#include <aomap_fragment>");
    nearFade(shader, radius, centre, ".30");
  };
  const groups = [];
  for (let variant = 0; variant < 3; variant++) {
    const tree = shadeTree(variant);
    groups.push(
      [tree.wood, tree.leaves].map((geometry, i) => {
        const mesh = new T.InstancedMesh(geometry, i ? green : wood, 512);
        mesh.count = 0;
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        scene.add(mesh);
        return mesh;
      }),
    );
  }
  const center = new T.Vector3(Infinity, Infinity, Infinity);
  let lastQuality,
    changed = true;
  function add(t) {
    const k = Math.floor(t[0] / 100) + "," + Math.floor(t[1] / 100);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(t);
    changed = true;
  }
  function update(p, quality) {
    if (!changed && lastQuality === quality && center.distanceToSquared(p) < 16)
      return;
    if (lastQuality !== quality)
      for (const [, leaves] of groups) {
        const all = leaves.geometry.index.count / 12;
        leaves.geometry.setDrawRange(0, 12 * Math.ceil(all * (quality === "mobile" ? 0.62 : 1)));
      }
    lastQuality = quality;
    changed = false;
    radius.value = ranges[quality] ?? ranges.high;
    const range = radius.value + 5;
    center.copy(p);
    groups.flat().forEach((m) => (m.count = 0));
    for (
      let c = Math.floor((p.x - range) / 100);
      range && c <= Math.floor((p.x + range) / 100);
      c++
    )
      for (
        let r = Math.floor((p.z - range) / 100);
        r <= Math.floor((p.z + range) / 100);
        r++
      )
        for (const [x, z, h, w, v] of bins.get(c + "," + r) || []) {
          const y = ground(x, z);
          if (Math.hypot(p.x - x, p.z - z, p.y - y - h * 0.5 + 0.1) >= range)
            continue;
          obj.position.set(x, y, z);
          obj.rotation.y = v * 1.23 + x * 0.37;
          obj.scale.set(w, h, w);
          obj.updateMatrix();
          for (const m of groups[v % 3])
            if (m.count < m.instanceMatrix.count) {
              if (m.material === green)
                m.setColorAt(m.count, treeTint(x, z, tint));
              m.setMatrixAt(m.count++, obj.matrix);
            }
        }
    for (const m of groups.flat()) {
      m.visible = m.count > 0;
      uploadInstances(m);
    }
  }
  return { add, update, radius };
}
