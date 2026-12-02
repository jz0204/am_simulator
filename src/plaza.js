import * as T from "three";
import { pavingFunctions } from "./pavement.js";
import { facade, foliageTexture, painted, random } from "./materials.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Spreading live oak with curving scaffold limbs, flared roots and leaf sprays.
function centuryOak(scene, ground) {
  const rng = random(1924),
    bark = [],
    pos = [],
    uv = [],
    norm = [],
    colors = [],
    idx = [];
  const origin = new T.Vector3(67.1, ground(67.1, -246), -246),
    local = new T.Group();
  function limb(points, radii) {
    const curve = new T.CatmullRomCurve3(points);
    const n = points.length * 4,
      rings = 8;
    const frame = curve.computeFrenetFrames(n, false),
      p = [],
      uvs = [],
      ids = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        pt = curve.getPointAt(u),
        fr = u * (radii.length - 1),
        k = Math.min(Math.floor(fr), radii.length - 2),
        r = T.MathUtils.lerp(radii[k], radii[k + 1], fr - k);
      for (let j = 0; j <= rings; j++) {
        const a = (j / rings) * Math.PI * 2,
          v = pt
            .clone()
            .addScaledVector(frame.normals[i], r * Math.cos(a))
            .addScaledVector(frame.binormals[i], r * Math.sin(a));
        p.push(v.x, v.y, v.z);
        uvs.push((j / rings) * 2, u * 4);
        if (i < n && j < rings) {
          const a = i * (rings + 1) + j;
          ids.push(
            a,
            a + 1,
            a + rings + 1,
            a + 1,
            a + rings + 2,
            a + rings + 1,
          );
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    g.setIndex(ids);
    g.computeVertexNormals();
    bark.push(g);
  }
  function cluster(center, size) {
    for (let i = 0; i < 32; i++) {
      const a = rng() * Math.PI * 2,
        h = rng() * 2 - 1,
        r = Math.sqrt(1 - h * h),
        v = new T.Vector3(r * Math.cos(a), h, r * Math.sin(a));
      const p = center.clone().addScaledVector(v, size * (0.3 + rng() * 0.7));
      const width = (1.3 + rng()) * size;
      const side = new T.Vector3(
        Math.cos(a + 0.7),
        rng() * 0.31,
        Math.sin(a + 0.7),
      )
        .normalize()
        .multiplyScalar(width * 0.53);
      const rise = new T.Vector3(
        Math.cos(a) * 0.65,
        rng() * 0.85 + 0.18,
        Math.sin(a) * 0.65,
      )
        .normalize()
        .multiplyScalar(width * 0.55);
      const count = pos.length / 3;
      const color = 0.79 + 0.22 * rng() + 0.055 * h;
      for (const [s, t] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const vert = p
          .clone()
          .addScaledVector(side, s)
          .addScaledVector(rise, t);
        pos.push(vert.x, vert.y, vert.z);
        norm.push(v.x * 0.4, 0.8 + v.y * 0.1, v.z * 0.4);
        uv.push((s + 1) / 2, (t + 1) / 2);
        colors.push(color, color, color * 0.93);
      }
      idx.push(count, count + 1, count + 2, count, count + 2, count + 3);
    }
  }
  const vec = (x, y, z) => new T.Vector3(x, y, z);
  limb(
    [
      vec(0, -0.4, 0),
      vec(0.2, 1.1, 0.1),
      vec(0.55, 2.5, 0.12),
      vec(1.3, 4.3, 0),
    ],
    [1.02, 0.78, 0.67, 0.43],
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2,
      r = 11 + rng() * 5,
      dx = Math.cos(a),
      dz = Math.sin(a);
    limb(
      [
        vec(0.2, 0.45, 0),
        vec(dx * 1.5, 0.22, dz * 1.6),
        vec(dx * 3.1, 0.05, dz * 3.4),
      ],
      [0.45, 0.25, 0.055],
    );
    const fork = vec(dx * r * 0.52, 3.8 + rng() * 2, dz * r * 0.52);
    limb(
      [
        vec(0.5, 2.3, 0.2),
        vec(dx * r * 0.24, 3.5 + rng(), dz * r * 0.24),
        fork,
      ],
      [0.52, 0.38, 0.26],
    );
    for (let j = 0; j < 4; j++) {
      const a2 = a + (j - 1.5) * 0.26,
        ex = Math.cos(a2) * r,
        ez = Math.sin(a2) * r;
      const end = vec(ex, 4 + (j % 2) * 2 + rng() * 2, ez);
      limb(
        [
          fork,
          vec((ex + fork.x) * 0.52, 4 + rng() * 3, (ez + fork.z) * 0.52),
          end,
        ],
        [0.26, 0.19, 0.085],
      );
      cluster(end, 1.8);
      for (let k = 0; k < 3; k++) {
        const leaf = end
          .clone()
          .add(vec(rng() * 5 - 2.5, 1 + rng() * 2.2, rng() * 5 - 2.5));
        limb([end, leaf], [0.11, 0.025]);
        cluster(leaf, 1.4);
      }
      const mid = fork.clone().lerp(end, 0.24);
      mid.y += 2.4 + rng() * 3;
      limb([fork, mid], [0.185, 0.06]);
      cluster(mid, 2.3);
    }
  }
  for (let i = 0; i < 18; i++) {
    const a = i * 0.86,
      r = rng() * 7,
      p = vec(Math.cos(a) * r, 10 + rng() * 2.7, Math.sin(a) * r);
    cluster(p, 2.1);
  }
  const wood = new T.Mesh(mergeGeometries(bark), facade("oak"));
  wood.castShadow = wood.receiveShadow = true;
  local.add(wood);
  const g = new T.BufferGeometry();
  for (const [name, arr, n] of [
    ["position", pos, 3],
    ["uv", uv, 2],
    ["normal", norm, 3],
    ["color", colors, 3],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(arr, n));
  g.setIndex(idx);
  const mat = new T.MeshLambertMaterial({
    map: foliageTexture(),
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.45,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;",
    );
  };
  const canopy = new T.Mesh(g, mat);
  canopy.castShadow = true;
  local.add(canopy);
  local.position.copy(origin);
  scene.add(local);
  return local;
}
export function groundMaterial(
  map,
  detail,
  photography,
  landscape,
  sky,
  water,
  terrain = true,
) {
  const m = new T.MeshPhongMaterial({ map, shininess: 19, specular: 0x303437 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, water);
    s.uniforms.planMap = { value: landscape };
    s.uniforms.waterSun = sky.solar;
    s.uniforms.waterSky = sky.zenith;
    s.uniforms.waterHorizon = sky.horizon;
    s.uniforms.waterTime = sky.time;
    s.uniforms.waterDusk = sky.dusk;
    s.uniforms.terrainSurface = { value: terrain };
    s.uniforms.fineGround = { value: detail };
    s.uniforms.photoOrigin = photography.origin;
    s.uniforms.nearPhoto = photography.photo;
    s.uniforms.landCover = photography.cover;
    s.vertexShader =
      "varying vec2 groundXZ;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ngroundXZ=(modelMatrix*vec4(position,1.)).xz;",
      );
    s.fragmentShader =
      "varying vec2 groundXZ; uniform sampler2D pondImage;uniform mat4 pondProjection;uniform vec4 pondBounds;uniform float pondLevel,pondReflection; uniform sampler2D planMap; uniform vec3 waterSun,waterSky,waterHorizon; uniform float waterTime,waterDusk; uniform vec2 photoOrigin; uniform sampler2D nearPhoto, landCover, fineGround; uniform bool terrainSurface;\n" +
      pavingFunctions +
      s.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
        #include <map_fragment>
        vec2 campusUV=(groundXZ+vec2(4000.,2400.))/vec2(6400.,8800.);
        vec3 plan=texture2D(planMap,vec2(campusUV.x,1.-campusUV.y)).rgb;
        if(terrainSurface) diffuseColor.rgb=mix(diffuseColor.rgb,plan,.92);
        float waterWeight=0.;
        vec2 patchUV=(groundXZ-photoOrigin)/800.;
        float dist=length(cameraPosition.xz-groundXZ);
        if(all(greaterThanEqual(patchUV,vec2(0.))) && all(lessThanEqual(patchUV,vec2(1.)))){
          vec2 at=vec2(patchUV.x,1.-patchUV.y);
          vec3 aerial=texture2D(nearPhoto,at).rgb;
          float edge=min(min(patchUV.x,1.-patchUV.x),min(patchUV.y,1.-patchUV.y));
          float weight=smoothstep(0.,.045,edge);
          vec4 cover=texture2D(landCover,at);
          vec3 shade=terrainSurface?diffuseColor.rgb:aerial;
          if(terrainSurface && dist<340.){
            vec2 align=mat2(.771,.637,-.637,.771)*groundXZ;
            vec2 deriv=max(fwidth(align),vec2(.0001));
            float footprint=max(deriv.x,deriv.y);
            vec3 grains=texture2D(fineGround,groundXZ*.43).rgb-.5;
            float broad=texture2D(fineGround,groundXZ*.071).g-.5;
            float turf=texture2D(fineGround,align*.27).b-.5;
            float luma=dot(aerial,vec3(.28,.57,.15));
            float green=smoothstep(.03,.22,(aerial.g-aerial.b)/max(.045,aerial.g))*smoothstep(.83,1.,aerial.g/max(.045,aerial.r));
            float border=(cover.a*255.-182.)/24.;
            float aa=max(.045,min(.48,footprint));
            float inside=smoothstep(-aa,aa,border);
            float w=cover.r,r=min(1.,cover.b*3.)*(1.-smoothstep(.46,.71,cover.b));
            float walk=inside*w/max(.035,r+w),road=inside*r/max(.035,r+w);
            float grassWeight=max(smoothstep(.72,.97,cover.g),green*(1.-max(walk,max(smoothstep(.04,.72,cover.g),min(1.,cover.b*3.)))));
            // A subtle mowing pattern reads as a lawn in motion. High-frequency
            // texture stays at blade scale, while the survey supplies the outline.
            float stripe=.5+.5*cos(align.x*.84+sin(align.y*.043)*.16);
            float moisture=.5+.5*sin(align.x*.068+.9*sin(align.y*.11))*cos(align.y*.081)+broad*.27;
            float worn=(1.-smoothstep(.11,1.05,abs(border)))*.23;
            vec3 grass=mix(vec3(.109,.227,.084),vec3(.162,.264,.082),smoothstep(.15,.92,moisture));
            // Short blade strokes stay anchored to the turf and fade below pixel size.
            vec2 blades=align*vec2(10.,17.);
            blades.x+=.43*sin(blades.y*.81);
            vec2 tuft=fract(blades)-.5;
            float blade=(1.-smoothstep(.035,.16,abs(tuft.x+.38*tuft.y)))*
              (1.-smoothstep(.08,.43,abs(tuft.y)))*stoneHash(floor(blades));
            vec3 lawn=mix(grass,vec3(.255,.239,.125),worn)*(.87+.18*luma+.057*stripe)*(1.+turf*.40+grains.r*.13);
            lawn+=vec3(.054,.052,.018)*blade*(1.-smoothstep(.018,.14,footprint));
            vec3 surface=mix(mix(plan,aerial,.13),lawn,grassWeight);
            surface=mix(surface,streetFinish(groundXZ,align,border,grains.r,broad,footprint),road);
            surface=mix(surface,sidewalkFinish(align,groundXZ,border,grains.g,footprint),walk);
            float nearFade=1.-smoothstep(125.,340.,dist);
            waterWeight=weight*nearFade*smoothstep(.55,.91,cover.b);
            shade=mix(shade,surface,nearFade);
          }
          diffuseColor.rgb=mix(diffuseColor.rgb,shade,weight);
        }
      `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
        if(waterWeight>.001){
          vec3 eye=normalize(inverseTransformDirection(vViewPosition,viewMatrix));
          float pixel=max(fwidth(groundXZ.x),fwidth(groundXZ.y));
          vec2 p=groundXZ+vec2(sin(groundXZ.y*.255+waterTime*.10),cos(groundXZ.x*.218-waterTime*.08))*1.25;
          vec2 waveA=vec2(1.36,.82),waveB=vec2(-1.1,2.35);
          vec2 slope=waveA*.016*cos(dot(p,waveA)+waterTime*.90)
                    +waveB*.014*cos(dot(p,waveB)-waterTime*1.12);
          slope+=vec2(.025,.018)*cos(dot(p,vec2(3.9,6.7))+waterTime*2.2)*(1.-smoothstep(.12,.55,pixel));
          vec3 n=normalize(vec3(slope.x,1.,slope.y));
          vec3 reflected=reflect(-eye,n);
          vec3 skyColor=mix(waterHorizon,waterSky,pow(clamp(reflected.y,0.,1.),.46));
          float fresnel=.20+.43*pow(1.-clamp(dot(n,eye),0.,1.),3.);
          float sunTrack=pow(max(dot(reflected,waterSun),0.),100.);
          vec3 surroundings=skyColor*.47;
          if(pondReflection>.001 && all(greaterThanEqual(groundXZ,pondBounds.xy)) && all(lessThanEqual(groundXZ,pondBounds.zw))){
            vec4 proj=pondProjection*vec4(groundXZ.x,pondLevel,groundXZ.y,1.);
            vec2 coord=proj.xy/max(.001,proj.w)+slope*vec2(.041,.062);
            float margin=min(min(coord.x,coord.y),min(1.-coord.x,1.-coord.y));
            if(proj.w>0. && margin>0.)
              surroundings=mix(surroundings,texture2D(pondImage,coord).rgb*.77,smoothstep(0.,.04,margin)*pondReflection);
          }
          vec3 lake=mix(vec3(.032,.106,.087)*(1.-.54*waterDusk),surroundings,fresnel);
          lake+=vec3(1.35,.96,.52)*sunTrack*(1.-waterDusk*.84);
          outgoingLight=mix(outgoingLight,lake,waterWeight);
        }
        #include <opaque_fragment>
      `,
        );
  };
  return m;
}
function streetSurfaces(scene, data, ground) {
  const paths = painted(
    768,
    256,
    (c, w, h) => {
      const rng = random(372),
        pixels = c.createImageData(w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const at = (y * w + x) * 4,
            lane = Math.floor(x / 256),
            u = x % 256,
            noise = (rng() - 0.5) * (lane ? 35 : 20);
          const rgb = lane ? [82, 84, 82] : [186, 175, 160];
          for (let k = 0; k < 3; k++) pixels.data[at + k] = rgb[k] + noise;
          pixels.data[at + 3] = lane
            ? Math.round(185 * Math.min(1, u / 17, (255 - u) / 17))
            : 255;
        }
      c.putImageData(pixels, 0, 0);
      c.fillStyle = "#807b6c";
      c.fillRect(0, 0, 256, 1.5);
      c.fillStyle = "#ece2cc82";
      c.fillRect(0, 2, 256, 1.5);
      c.fillStyle = "#8e867e";
      c.fillRect(0, 0, 1, h);
      c.fillRect(255, 0, 1, h);
    },
    true,
  );
  const cells = new Map();
  for (const [kind, line, flags] of data.roads) {
    const surface = kind === 0 ? 0 : kind >= 3 && !(flags & 8) ? 2 : 1;
    const halfWidth = [0.93, 2.15, 3.1, 4.5, 5.8][kind];
    let dist = 0;
    for (let j = 1; j < line.length; j++) {
      const [x, z] = line[j - 1],
        [xx, zz] = line[j],
        dx = xx - x,
        dz = zz - z,
        length = Math.hypot(dx, dz);
      if (length < 0.05) continue;
      const col = Math.floor((x + xx) / 320),
        row = Math.floor((z + zz) / 320),
        key = col + "," + row;
      if (!cells.has(key))
        cells.set(key, {
          x: (col + 0.5) * 160,
          z: (row + 0.5) * 160,
          r: 114,
          segments: [],
          mesh: null,
        });
      const cell = cells.get(key);
      cell.r = Math.max(
        cell.r,
        Math.hypot(x - cell.x, z - cell.z),
        Math.hypot(xx - cell.x, zz - cell.z),
      );
      cell.segments.push({ x, z, dx, dz, length, dist, surface, halfWidth });
      dist += length;
    }
  }
  const material = new T.MeshLambertMaterial({
    map: paths,
    transparent: true,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  function buildCell(segments) {
    const p = [],
      uv = [],
      idx = [];
    for (const { x, z, dx, dz, length, dist, surface, halfWidth } of segments) {
      const rx = (dz / length) * halfWidth,
        rz = (-dx / length) * halfWidth,
        n = Math.ceil(length / 4);
      for (let k = 0; k <= n; k++) {
        const t = k / n,
          cx = x + dx * t,
          cz = z + dz * t,
          count = p.length / 3;
        for (const sign of [-1, 1]) {
          const vx = cx + sign * rx,
            vz = cz + sign * rz;
          p.push(vx, ground(vx, vz) + (surface ? 0.065 : 0.11), vz);
          uv.push(
            (surface + (sign < 0 ? 0.004 : 0.996)) / 3,
            (dist + length * t) / (surface ? 5 : 2.2),
          );
        }
        if (k < n)
          idx.push(
            count,
            count + 1,
            count + 2,
            count + 1,
            count + 3,
            count + 2,
          );
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  return (eye, walking, range) => {
    for (const cell of cells.values()) {
      const distance = Math.hypot(eye.x - cell.x, eye.z - cell.z) - cell.r;
      if (walking && distance < range) {
        cell.mesh ??= buildCell(cell.segments);
        cell.mesh.visible = true;
      } else if (cell.mesh) {
        cell.mesh.visible = false;
        if (distance > range + 320) {
          cell.mesh.removeFromParent();
          cell.mesh.geometry.dispose();
          cell.mesh = null;
        }
      }
    }
  };
}
export function addPlazaDetails(scene, data, ground, oakSprite) {
  let tree,
    paths,
    lastX = Infinity,
    lastZ = Infinity,
    lastWalking,
    lastQuality;
  return (eye, focus, walking, quality, photographic) => {
    const close =
      Math.min(
        Math.hypot(eye.x - 67, eye.y - 15, eye.z + 246),
        Math.hypot(focus.x - 67, focus.z + 246),
      ) < 145;
    if (close && !tree) tree = centuryOak(scene, ground);
    oakSprite.visible = !close;
    if (tree) tree.visible = close;
    const atStreetLevel =
      !photographic && (walking || eye.y - ground(eye.x, eye.z) < 32);
    if (!paths && atStreetLevel) paths = streetSurfaces(scene, data, ground);
    if (
      !paths ||
      (quality === lastQuality &&
        atStreetLevel === lastWalking &&
        Math.hypot(eye.x - lastX, eye.z - lastZ) < 25)
    )
      return;
    lastQuality = quality;
    lastWalking = atStreetLevel;
    lastX = eye.x;
    lastZ = eye.z;
    const range = quality === "mobile" ? 130 : 230;
    paths(eye, atStreetLevel, range);
  };
}
