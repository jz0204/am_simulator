import { closeCanopies } from "./canopies.js";
import * as T from "three";

// Each distant canopy uses one camera-facing quad. Looking down uses the
// overhead photograph-style sprite from the second half of the same atlas.
export function plantTrees(
  scene,
  trees,
  ground,
  texture,
  loadRegion,
  invalidate,
  lighting,
  multisampled,
) {
  const cells = new Map(),
    close = closeCanopies(scene, ground, multisampled);
  const material = new T.MeshLambertMaterial({
    map: texture,
    alphaTest: 0.36,
    alphaToCoverage: multisampled,
    emissive: 0x111609,
  });
  material.onBeforeCompile = (s) => {
    s.fragmentShader =
      "varying vec2 crownUV; varying vec3 crownRight,crownEye;\n" +
      s.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        `
      #include <normal_fragment_begin>
      vec2 q=clamp(crownUV,vec2(-1.),vec2(1.));
      vec3 bulge=normalize(crownRight*q.x+vec3(0.,.43+q.y*.53,0.)+crownEye*sqrt(max(.02,1.-dot(q,q)))*.67);
      normal=normalize(mat3(viewMatrix)*bulge);
    `,
      );
    s.uniforms.closeCenter = close.center;
    s.uniforms.closeRadius = close.radius;
    s.vertexShader =
      "varying vec2 crownUV;varying vec3 crownRight,crownEye;attribute vec3 extent;uniform vec2 closeCenter; uniform float closeRadius;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "vec3 eye=normalize(cameraPosition-position);",
          "vec2 axis=length(eye.xz)<.0001 ? vec2(0.,1.) : normalize(eye.xz);",
          "vec3 right=vec3(axis.y,0.,-axis.x);",
          "vec3 upward=cross(eye,right);",
          "crownUV=(fract(uv*4.)-.5)*2.;crownEye=eye;crownRight=right;",
          "float overhead=smoothstep(.64,.91,eye.y);",
          "transformed += right*extent.x + upward*mix(extent.y,extent.z,overhead);",
          "if(overhead>.65) vMapUv.y -= .5;",
          "if(distance(closeCenter,position.xz)<closeRadius)transformed.y-=800.;",
        ].join("\n"),
      );
  };
  function addCell(items) {
    const p = [],
      uv = [],
      extent = [],
      normal = [],
      index = [];
    items.forEach(([x, z, h, w, variant]) => {
      const off = p.length / 3,
        centerY = ground(x, z) + h * 0.5 - 0.1,
        tx = variant % 4,
        ty = Math.floor(variant / 4);
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        p.push(x, centerY, z);
        normal.push(0, 1, 0);
        extent.push((u - 0.5) * w * 1.14, (v - 0.5) * h, (v - 0.5) * w * 1.14);
        uv.push(
          (tx + 0.002 + u * 0.996) / 4,
          1 - (ty + 1 - 0.002 - v * 0.996) / 4,
        );
      }
      index.push(off, off + 1, off + 2, off, off + 2, off + 3);
    });
    const geometry = new T.BufferGeometry();
    for (const [name, array, size] of [
      ["position", p, 3],
      ["uv", uv, 2],
      ["extent", extent, 3],
      ["normal", normal, 3],
    ]) {
      geometry.setAttribute(name, new T.Float32BufferAttribute(array, size));
    }
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += 32;
    const mesh = new T.Mesh(geometry, material);
    scene.add(mesh);
    return mesh;
  }
  for (const t of trees) {
    const [x, z] = t;
    if (
      Math.hypot(x - 67.1, z + 246) < 16 ||
      Math.hypot(x + 243.7, z - 66.6) < 12 ||
      Math.hypot(x - 638, z + 1012) < 22
    )
      continue;
    close.add(t);
    lighting.addTree(t);
    const key = Math.floor((x + 1600) / 800) + 4 * Math.floor((z + 1600) / 800);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(t);
  }
  for (const items of cells.values()) addCell(items);
  lighting.addTree([67.1, -246, 15, 32, 0]);
  const oakSprite = addCell([[67.1, -246, 15, 32, 0]]);
  const region = new Map();
  let pending = false,
    lastX = Infinity,
    lastZ = Infinity,
    lastFocusX = Infinity,
    lastFocusZ = Infinity,
    lastQuality;
  function updateTrees(eye, focus, quality) {
    close.update(eye, quality);
    if (!region.size) {
      if (
        !pending &&
        Math.max(
          Math.abs(eye.x),
          Math.abs(eye.z),
          Math.abs(focus.x),
          Math.abs(focus.z),
        ) > 880
      ) {
        pending = true;
        loadRegion()
          .then((raw) => {
            const records = new Int16Array(raw);
            for (let i = 0; i < records.length; i += 4) {
              const x = records[i],
                z = records[i + 1],
                col = Math.floor(x / 800),
                row = Math.floor(z / 800),
                key = col + "," + row;
              if (!region.has(key))
                region.set(key, {
                  x: (col + 0.5) * 800,
                  z: (row + 0.5) * 800,
                  items: [],
                  mesh: null,
                });
              const tree = [
                x,
                z,
                records[i + 2] / 10,
                records[i + 3] / 10,
                (i >>> 2) % 8,
              ];
              close.add(tree);
              lighting.addTree(tree);
              region.get(key).items.push(tree);
            }
            invalidate();
          })
          .catch(() => {
            pending = false;
          });
      }
      return;
    }
    if (
      lastQuality === quality &&
      Math.hypot(eye.x - lastX, eye.z - lastZ) < 130 &&
      Math.hypot(focus.x - lastFocusX, focus.z - lastFocusZ) < 130
    )
      return;
    lastX = eye.x;
    lastZ = eye.z;
    lastFocusX = focus.x;
    lastFocusZ = focus.z;
    lastQuality = quality;
    const range = quality === "mobile" ? 900 : 1500;
    for (const cell of region.values()) {
      const d =
        Math.min(
          Math.hypot(cell.x - eye.x, cell.z - eye.z),
          Math.hypot(cell.x - focus.x, cell.z - focus.z),
        ) - 565;
      if (d < range) {
        cell.mesh ??= addCell(cell.items);
        cell.mesh.visible = true;
      } else if (cell.mesh) {
        cell.mesh.visible = false;
        if (d > range + 650) {
          cell.mesh.removeFromParent();
          cell.mesh.geometry.dispose();
          cell.mesh = null;
        }
      }
    }
  }
  return { oakSprite, updateTrees };
}
