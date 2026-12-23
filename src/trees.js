import { farFade, leafLight, treeTint } from "./tree-shading.js";
import { lowFootprint, solidEdges } from "./materials.js";
import { closeCanopies } from "./canopies.js";
import * as T from "three";

// The camera-facing canopies cannot cast a shadow. A lumpy crown and a trunk
// stand in for them in the shadow maps only, beyond the range of the branching
// models. Setting the count keeps them out of the visible scene.
let crown, crownMaterial, crownDepth;
function crownShadows(items, ground, radius, eyePoint) {
  if (!crown) {
    crown = new T.IcosahedronGeometry(1, 2);
    const p = crown.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const lump = 0.86 + 0.13 * Math.sin(x * 5.1 + z * 2.3) * Math.cos(y * 4.2 - z * 3.7) + 0.06 * Math.sin(z * 9 + x * 7);
      p.setXYZ(i, x * lump, y * lump * (y < 0 ? 0.72 : 1), z * lump);
    }
    const trunk = new T.CylinderGeometry(0.052, 0.07, 1.3, 5, 1, true).toNonIndexed();
    trunk.translate(0, -1.0, 0);
    const merged = new T.BufferGeometry();
    merged.setAttribute("position", new T.Float32BufferAttribute(
      [...p.array, ...trunk.attributes.position.array], 3));
    crown.dispose();
    trunk.dispose();
    crown = merged;
    crownMaterial = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide });
    crownDepth = new T.MeshDepthMaterial({ side: T.DoubleSide });
    crownDepth.onBeforeCompile = (s) => {
      s.uniforms.treeRange = radius;
      s.uniforms.eyePoint = eyePoint;
      s.vertexShader = "uniform float treeRange;uniform vec3 eyePoint;varying vec3 leafAt;\n" + s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        leafAt=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz))+instanceMatrix[3].xyz;
        if(distance(eyePoint,instanceMatrix[3].xyz)<treeRange-10.) transformed=vec3(0.);`);
      s.fragmentShader = "varying vec3 leafAt;\n" + s.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `#include <alphatest_fragment>
        // Openings between leaf clusters let light through.
        vec3 gap=floor(leafAt*2.1);
        if(fract(sin(dot(gap,vec3(12.989,78.233,37.719)))*43758.5453)<.34) discard;`);
    };
  }
  const mesh = new T.InstancedMesh(crown, crownMaterial, items.length), matrix = new T.Matrix4();
  items.forEach(([x, z, h, w], i) => {
    matrix.makeScale(w * 0.5, h * 0.36, w * 0.5);
    matrix.setPosition(x, ground(x, z) + h * 0.63, z);
    mesh.setMatrixAt(i, matrix);
  });
  mesh.customDepthMaterial = crownDepth;
  mesh.castShadow = true;
  mesh.computeBoundingSphere();
  mesh.onBeforeShadow = () => { mesh.count = items.length; };
  mesh.onBeforeRender = mesh.onAfterShadow = () => { mesh.count = 0; };
  return mesh;
}

// Each distant canopy uses one camera-facing quad. Looking down uses the
// overhead view. Each row holds eight azimuths of one actual close canopy. A
// second atlas holds the direction and openness of its leaf masses, so distant
// crowns take the sun like the close ones.
export function plantTrees(
  scene,
  trees,
  ground,
  texture,
  shape,
  loadRegion,
  invalidate,
  lighting,
  multisampled,
  interiorRegionalTrees,
) {
  const cells = new Map(),
    eyePoint = { value: new T.Vector3() },
    close = closeCanopies(scene, ground, multisampled);
  const material = new T.MeshLambertMaterial({
    map: texture,
    vertexColors: true,
    alphaTest: 0.36,
    alphaToCoverage: multisampled,
  });
  solidEdges(material);
  material.onBeforeCompile = (s) => {
    s.uniforms.lowFootprint = lowFootprint;
    s.uniforms.crownShape = { value: shape };
    s.fragmentShader =
      "#define SNOW_HOLD mix(.35,.16+.62*smoothstep(.45,.95,crownOpen),crownLeaf)\nuniform sampler2D crownShape;uniform float lowFootprint; varying vec4 crownFrame; varying vec2 crownTurn; varying float crownLift,crownRatio; float crownOpen=1.,crownLeaf=1.;\n" +
      s.fragmentShader.replace(
        "#include <normal_fragment_begin>",
        `
      #include <normal_fragment_begin>
      // The baked leaf masses turn with the tree and stretch with its size.
      vec3 mass=vec3(crownForm.x,crownForm.y*crownRatio,crownForm.z);
      mass.xz=vec2(crownTurn.x*mass.x+crownTurn.y*mass.z,crownTurn.x*mass.z-crownTurn.y*mass.x);
      normal=normalize(mat3(viewMatrix)*normalize(mass+vec3(0.,.0001,0.)));
    `,
      );
    s.fragmentShader = s.fragmentShader.replace(
      "#include <map_fragment>",
      `
      float overhead=smoothstep(.64,.91,crownLift);
      vec2 cellSize=vec2(.125,.25);
      vec2 dx=dFdx(vMapUv),dy=dFdy(vMapUv);
      float spread=1.+lowFootprint*smoothstep(.006,.05,max(length(dx),length(dy)));
      vec2 pad=clamp(lowFootprint*(abs(dx)+abs(dy))*.5*spread,.003,.20);
      vec2 uvInTile=clamp(vMapUv,pad,1.-pad);
      dx*=spread;dy*=spread;
      float column=floor(crownFrame.x);
      vec2 sideBase=vec2(column,3.-crownFrame.y);
      vec2 firstAt=(sideBase+uvInTile)*cellSize,secondAt=(vec2(mod(column+1.,8.),sideBase.y)+uvInTile)*cellSize;
      vec4 first=textureGrad(map,firstAt,dx*cellSize,dy*cellSize);
      vec4 second=textureGrad(map,secondAt,dx*cellSize,dy*cellSize);
      float angleMix=smoothstep(.18,.82,fract(crownFrame.x));
      vec4 premul=mix(vec4(first.rgb*first.a,first.a),vec4(second.rgb*second.a,second.a),angleMix);
      vec3 crownForm=mix(textureGrad(crownShape,firstAt,dx*cellSize,dy*cellSize).rgb,textureGrad(crownShape,secondAt,dx*cellSize,dy*cellSize).rgb,angleMix);
      if(overhead>0.) {
        mat2 rotation=mat2(crownFrame.z,crownFrame.w,-crownFrame.w,crownFrame.z);
        vec2 topUV=rotation*(uvInTile-.5)+.5;
        vec2 topAt=(vec2(crownFrame.y,0.)+clamp(topUV,pad,1.-pad))*cellSize;
        vec4 topView=textureGrad(map,topAt,(rotation*dx)*cellSize,(rotation*dy)*cellSize);
        premul=mix(premul,vec4(topView.rgb*topView.a,topView.a),overhead);
        crownForm=mix(crownForm,textureGrad(crownShape,topAt,(rotation*dx)*cellSize,(rotation*dy)*cellSize).rgb,overhead);
      }
      // The length of the baked normal says how open the leaves are to the sky.
      crownForm=crownForm*2.-1.;
      crownOpen=clamp((length(crownForm)-.25)/.75,.10,1.);
      vec4 sideView=vec4(premul.rgb/max(.001,premul.a),premul.a);
      crownLeaf=smoothstep(-.004,.018,sideView.g-sideView.r);
      diffuseColor*=sideView;`,
    );
    leafLight(s, "crownLeaf", "crownOpen");
    farFade(s, close.radius, "position");
    s.vertexShader =
      "varying vec4 crownFrame;varying vec2 crownTurn;varying float crownLift,crownRatio;attribute vec3 extent;attribute vec2 pose;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        [
          "#include <begin_vertex>",
          "vec3 eye=normalize(cameraPosition-position);",
          "vec2 axis=length(eye.xz)<.0001 ? vec2(0.,1.) : normalize(eye.xz);",
          "vec3 right=vec3(axis.y,0.,-axis.x);",
          "vec3 upward=normalize(mix(vec3(0.,1.,0.),cross(eye,right),smoothstep(.45,.94,eye.y)));",
          "float localAngle=atan(axis.x,axis.y)-pose.y;",
          "crownFrame=vec4(mod(localAngle*1.273239545,8.),pose.x,cos(localAngle),sin(localAngle));",
          "crownTurn=vec2(cos(pose.y),sin(pose.y));crownLift=eye.y;crownRatio=abs(extent.z)/max(.1,abs(extent.y)*1.14);",
          "float overhead=smoothstep(.64,.91,eye.y);",
          "transformed += right*extent.x + upward*mix(extent.y,extent.z,overhead);",
        ].join("\n"),
      ).replace(
        "#include <shadowmap_vertex>",
        `#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          // Look up shadows on the sunny side of the crown. Its far side then
          // falls into its own shade, as the branching models do.
          mat4 sunView=directionalShadowMatrix[0];
          worldPosition.xyz-=normalize(vec3(sunView[0][2],sunView[1][2],sunView[2][2]))*abs(extent.x)*1.02;
        #endif
        #include <shadowmap_vertex>`,
      );
  };
  function addCell(items) {
    const p = [],
      uv = [],
      extent = [],
      pose = [],
      normal = [],
      colors = [],
      tint = new T.Color(),
      index = [];
    items.forEach(([x, z, h, w, variant]) => {
      const off = p.length / 3,
        centerY = ground(x, z) + h * 0.5 - 0.1;
      treeTint(x, z, tint);
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        p.push(x, centerY, z);
        normal.push(0, 1, 0);
        colors.push(tint.r, tint.g, tint.b);
        extent.push((u - 0.5) * w * 1.14, (v - 0.5) * h, (v - 0.5) * w * 1.14);
        pose.push(variant % 3, variant * 1.23 + x * 0.37);
        uv.push(u, v);
      }
      index.push(off, off + 1, off + 2, off, off + 2, off + 3);
    });
    const geometry = new T.BufferGeometry();
    for (const [name, array, size] of [
      ["position", p, 3],
      ["uv", uv, 2],
      ["extent", extent, 3],
      ["pose", pose, 2],
      ["normal", normal, 3],
      ["color", colors, 3],
    ]) {
      geometry.setAttribute(name, new T.Float32BufferAttribute(array, size));
    }
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    geometry.boundingSphere.radius += 32;
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.add(crownShadows(items, ground, close.radius, eyePoint));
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

  const region = new Map();
  let regionReady,
    pending = false,
    lastX = Infinity,
    lastZ = Infinity,
    lastFocusX = Infinity,
    lastFocusZ = Infinity,
    lastQuality;
  function updateTrees(eye, focus, quality) {
    close.update(eye, quality);
    eyePoint.value.copy(eye);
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
        regionReady = loadRegion()
          .then((raw) => {
            const records = new Int16Array(raw);
            for (let i = 0; i < records.length; i += 4) {
              if (interiorRegionalTrees.has(i / 4)) continue;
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
          cell.mesh.children[0].dispose();
          cell.mesh.geometry.dispose();
          cell.mesh = null;
        }
      }
    }
  }
  return {
    treeMaterial: material,
    updateTrees,
    regionReady: () => regionReady,
  };
}
