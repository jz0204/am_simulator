import { crownShade, treeFade, treeTint } from "./tree-shading.js";
import { uploadInstances } from "./instances.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { lowFootprint, random, foliageTexture, facade } from "./materials.js";

export function closeCanopies(scene, ground, multisampled) {
  const bins = new Map(),
    obj = new T.Object3D(),
    wood = facade("oak").clone(),
    radius = { value: 55 },
    tint = new T.Color(),
    green = new T.MeshLambertMaterial({
      map: foliageTexture(),
      vertexColors: true,
      alphaTest: 0.3,
      alphaToCoverage: multisampled,
      side: T.DoubleSide,
      emissive: 0x111808,
    });
  // Both sides of a bent spray use the lighting normal of the broad crown.
  green.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      T.ShaderChunk.normal_fragment_begin.replace(
        "normal *= faceDirection;",
        "",
      ),
    );
    shader.uniforms.lowFootprint = lowFootprint;
    shader.fragmentShader = "uniform float lowFootprint;\n" + shader.fragmentShader.replace(
      "#include <map_fragment>",
      T.ShaderChunk.map_fragment.replace(
        "texture2D( map, vMapUv )",
        "texture2D(map,vMapUv,lowFootprint*.8*smoothstep(.012,.09,max(fwidth(vMapUv.x),fwidth(vMapUv.y))))",
      ),
    );
    crownShade(shader, "1.");
    treeFade(
      shader,
      radius,
      "instanceMatrix[3].xyz+vec3(0.,instanceMatrix[1].y*.5-.1,0.)",
      true,
    );
  };
  wood.onBeforeCompile = (shader) =>
    treeFade(
      shader,
      radius,
      "instanceMatrix[3].xyz+vec3(0.,instanceMatrix[1].y*.5-.1,0.)",
      true,
    );
  const groups = [];
  for (let variant = 0; variant < 3; variant++) {
    const rng = random(129 + variant * 97),
      bark = [],
      leaves = [],
      up = new T.Vector3(0, 1, 0);
    function limb(a, b, r, s) {
      const d = b.clone().sub(a),
        g = new T.CylinderGeometry(
          s,
          r,
          d.length(),
          r >= 0.025 ? 10 : r >= 0.016 ? 7 : 5,
          1,
          true,
        );
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          uv.getX(i) * Math.max(0.32, r * 30),
          uv.getY(i) * d.length() * 8,
        );
      g.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(up, d.normalize()),
      );
      const mid = a.clone().lerp(b, 0.5);
      g.translate(mid.x, mid.y, mid.z);
      bark.push(g);
    }
    const base = new T.Vector3(0.006, 0.075, -0.003);
    const fork = new T.Vector3(0.022 * (variant - 1), 0.32, 0.016);
    limb(new T.Vector3(), base, 0.059, 0.039);
    limb(base, fork, 0.04, 0.029);
    for (let i = 0; i < 6; i++) {
      const a = ((i + rng() * 0.4) * Math.PI) / 3,
        length = 0.073 + rng() * 0.055;
      const mid = new T.Vector3(
        Math.cos(a) * length * 0.45,
        0.021,
        Math.sin(a) * length * 0.45,
      );
      limb(base, mid, 0.021, 0.014);
      limb(
        mid,
        new T.Vector3(length * Math.cos(a), 0.002, length * Math.sin(a)),
        0.015,
        0.0045,
      );
    }
    for (let j = 0; j < 12; j++) {
      const theta = (j + 0.3 * rng()) * 2.4;
      // A central leader and lower scaffold limbs make a layered crown.
      // The low, spreading oak carries its longest limbs nearly horizontally.
      const leader = j % 5 === 0;
      const r = leader ? .075 + .07 * rng() : (.19 + rng() * .18) * [1.17, .88, 1.02][variant];
      const rise = (leader ? .70 : [.48, .61, .54][variant])
        + .055 * Math.sin(theta * 2. + variant);
      const joint = new T.Vector3(
        Math.cos(theta) * r * 0.63,
        rise - .16 + rng() * .09,
        Math.sin(theta) * r * 0.63,
      );
      const origin = base.clone().lerp(fork, 0.55 + rng() * 0.45);
      const crook = origin.clone().lerp(joint, 0.43);
      crook.y += 0.02 + rng() * 0.026;
      limb(origin, crook, 0.025, 0.018);
      limb(crook, joint, 0.018, 0.011);
      for (let k = 0; k < 3; k++) {
        const angle = theta + (k - 1) * (0.32 + 0.28 * rng());
        const end = new T.Vector3(
          Math.cos(angle) * r,
          rise + rng() * 0.18 + 0.24 * (0.3 - r),
          Math.sin(angle) * r,
        );
        const elbow = joint.clone().lerp(end, .61);
        elbow.x -= Math.sin(theta) * .017;
        elbow.z += Math.cos(theta) * .017;
        elbow.y += .026;
        limb(joint, elbow, .012, .007);
        limb(elbow, end, .0072, .0025);
        for (let h = 0; h < 5; h++) {
          const leaf = new T.PlaneGeometry(
            0.22 + rng() * 0.13,
            0.22 + rng() * 0.1,
            2,
            1,
          );
          const pos = leaf.attributes.position,
            uvs = leaf.attributes.uv;
          for (let i = 0; i < pos.count; i++) {
            const u = uvs.getX(i) * 2 - 1,
              v = uvs.getY(i);
            pos.setZ(i, 0.043 * (1 - u * u) + 0.016 * v);
            pos.setY(i, pos.getY(i) - 0.027 * u * u);
          }
          // Outer sprays follow the branch. Interior sprays rise toward the light.
          leaf.rotateZ((rng() - 0.5) * 0.7);
          leaf.rotateX((h === 0 ? 1.28 : h % 2 ? .76 : .36) + rng() * .64);
          leaf.rotateY(Math.PI * 0.5 - angle + (rng() - 0.5) * 1.9);
          leaf.translate(
            end.x + (rng() - 0.5) * 0.13,
            end.y + rng() * 0.13,
            end.z + (rng() - 0.5) * 0.13,
          );
          const normals = leaf.attributes.normal,
            n = new T.Vector3();
          for (let i = 0; i < normals.count; i++) {
            n.set(
              pos.getX(i) * 1.7,
              0.35 + (pos.getY(i) - 0.55) * 0.9,
              pos.getZ(i) * 1.7,
            ).normalize();
            normals.setXYZ(i, n.x, n.y, n.z);
          }
          const colors = new Float32Array(pos.count * 3);
          for (let i = 0; i < pos.count; i++) {
            const light =
              0.41 +
              0.53 * pos.getY(i) +
              0.17 * Math.min(1, Math.hypot(pos.getX(i), pos.getZ(i)) * 2.4) +
              rng() * 0.05;
            const sun = T.MathUtils.smoothstep(pos.getY(i), 0.42, 0.87);
            colors.set(
              [light * (0.85 + 0.18 * sun), light, light * (0.97 - 0.13 * sun)],
              i * 3,
            );
          }
          leaf.setAttribute("color", new T.BufferAttribute(colors, 3));
          leaves.push(leaf);
        }
      }
    }
    groups.push(
      [bark, leaves].map((parts, i) => {
        const geo = mergeGeometries(parts);
        parts.forEach((p) => p.dispose());
        const mesh = new T.InstancedMesh(geo, i ? green : wood, 512);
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
    lastQuality = quality;
    changed = false;
    radius.value = quality === "mobile" ? 44 : 66;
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
