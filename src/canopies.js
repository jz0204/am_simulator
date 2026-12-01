import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { random, painted } from "./materials.js";

function leafCluster() {
  return painted(256, 256, (c, w, h) => {
    const rng = random(223);
    function stem(x, y, angle, len, depth) {
      const ex = x + Math.sin(angle) * len,
        ey = y - Math.cos(angle) * len;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(ex, ey);
      c.lineWidth = depth + 1;
      c.strokeStyle = "#726851";
      c.stroke();
      for (let j = 1; j < 11; j++)
        for (const side of [-1, 1]) {
          const u = j / 11,
            rad = angle + side * (0.48 + rng() * 0.5),
            px = x + (ex - x) * u,
            py = y + (ey - y) * u,
            leaf = 5 + rng() * 6;
          c.save();
          c.translate(px, py);
          c.rotate(rad);
          const shade = 90 + rng() * 65;
          c.fillStyle =
            "rgb(" +
            Math.round(shade * 0.81) +
            "," +
            Math.round(shade) +
            "," +
            Math.round(shade * 0.53) +
            ")";
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(-leaf * 0.47, -leaf * 0.4, 0, -leaf * 1.5);
          c.quadraticCurveTo(leaf * 0.45, -leaf * 0.48, 0, 0);
          c.fill();
          c.restore();
        }
      if (depth)
        for (const s of [-1, 0, 1])
          stem(
            ex,
            ey,
            angle + s * (0.38 + rng() * 0.42),
            len * (0.55 + rng() * 0.12),
            depth - 1,
          );
    }
    for (let i = 0; i < 7; i++)
      stem(w * 0.5, h * 0.95, (i - 3) * 0.27, 52 + rng() * 17, 3);
  });
}
export function closeCanopies(scene, ground) {
  const bins = new Map(),
    obj = new T.Object3D(),
    wood = new T.MeshLambertMaterial({ color: "#746956" }),
    green = new T.MeshLambertMaterial({
      map: leafCluster(),
      alphaTest: 0.29,
      side: T.DoubleSide,
      emissive: 0x111808,
    });
  const groups = [];
  for (let variant = 0; variant < 3; variant++) {
    const rng = random(129 + variant * 97),
      bark = [],
      leaves = [],
      up = new T.Vector3(0, 1, 0);
    function limb(a, b, r, s) {
      const d = b.clone().sub(a),
        g = new T.CylinderGeometry(s, r, d.length(), 7);
      g.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(up, d.normalize()),
      );
      const mid = a.clone().lerp(b, 0.5);
      g.translate(mid.x, mid.y, mid.z);
      bark.push(g);
    }
    const fork = new T.Vector3(0.014, 0.31, 0);
    limb(new T.Vector3(), fork, 0.045, 0.028);
    for (let j = 0; j < 12; j++) {
      const theta = (j + 0.3 * rng()) * 2.4,
        r = 0.16 + rng() * 0.19;
      const joint = new T.Vector3(
        Math.cos(theta) * r * 0.66,
        0.39 + rng() * 0.13,
        Math.sin(theta) * r * 0.66,
      );
      limb(fork, joint, 0.021, 0.012);
      for (let k = 0; k < 3; k++) {
        const angle = theta + (k - 1) * 0.47;
        const end = new T.Vector3(
          Math.cos(angle) * r,
          0.57 + rng() * 0.23,
          Math.sin(angle) * r,
        );
        limb(joint, end, 0.013, 0.005);
        for (let h = 0; h < 6; h++) {
          const leaf = new T.PlaneGeometry(
            0.22 + rng() * 0.13,
            0.22 + rng() * 0.1,
          );
          leaf.rotateX(rng() * 1.8 - 0.6);
          leaf.rotateY(rng() * 6.28);
          leaf.rotateZ(rng() * 0.55 - 0.275);
          leaf.translate(
            end.x + (rng() - 0.5) * 0.13,
            end.y + rng() * 0.13,
            end.z + (rng() - 0.5) * 0.13,
          );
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
        mesh.castShadow = !i;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        scene.add(mesh);
        return mesh;
      }),
    );
  }
  const center = { value: new T.Vector2(1e5, 1e5) },
    radius = { value: 0 };
  let lastQuality,
    changed = true;
  function add(t) {
    const k = Math.floor(t[0] / 100) + "," + Math.floor(t[1] / 100);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(t);
    changed = true;
  }
  function update(p, quality) {
    if (
      !changed &&
      lastQuality === quality &&
      Math.hypot(center.value.x - p.x, center.value.y - p.z) < 5 &&
      radius.value > 0 === p.y - ground(p.x, p.z) < 42
    )
      return;
    lastQuality = quality;
    changed = false;
    const range =
      p.y - ground(p.x, p.z) < 42 ? (quality === "mobile" ? 35 : 55) : 0;
    radius.value = range;
    center.value.set(p.x, p.z);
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
          if (Math.hypot(p.x - x, p.z - z) >= range) continue;
          obj.position.set(x, ground(x, z), z);
          obj.rotation.y = v * 1.23 + x * 0.37;
          obj.scale.set(w, h, w);
          obj.updateMatrix();
          for (const m of groups[v % 3])
            if (m.count < m.instanceMatrix.count)
              m.setMatrixAt(m.count++, obj.matrix);
        }
    for (const m of groups.flat()) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
  return { add, update, center, radius };
}
