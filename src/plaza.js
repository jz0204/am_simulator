import { leafMaterial } from "./tree-shading.js";
import { Crown, limb } from "./foliage.js";
import * as T from "three";
import { pavingFunctions } from "./pavement.js";
import { lowFootprint, facade, foliageTexture, painted, random } from "./materials.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Spreading live oak with long scaffold limbs that dip towards the ground,
// flared roots, and leaf masses at the ends of its branches.
function centuryOak(scene, ground) {
  const rng = random(1924),
    bark = [],
    crown = new Crown(2207);
  const origin = new T.Vector3(67.1, ground(67.1, -246), -246),
    local = new T.Group();
  const vec = (x, y, z) => new T.Vector3(x, y, z);
  const branch = (points, radii, sides = 8) =>
    bark.push(limb(points, radii, sides, points.length * 4, Math.max(1, Math.round(radii[0] * 4)), 0.42));
  const mass = (at, size) => crown.lobe(at, size, Math.round(9 + size * 6.5), 1.75, 0.72);
  branch(
    [
      vec(0, -0.4, 0),
      vec(0.2, 1.1, 0.1),
      vec(0.55, 2.5, 0.12),
      vec(1.3, 4.3, 0),
    ],
    [0.98, 0.76, 0.66, 0.16],
    14,
  );
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2,
      r = 11 + rng() * 5,
      dx = Math.cos(a),
      dz = Math.sin(a);
    branch(
      [
        vec(dx * 0.35, 0.75, dz * 0.35),
        vec(dx * 1.05, 0.12, dz * 1.1),
        vec(dx * (1.7 + rng() * 0.7), -0.16, dz * (1.7 + rng() * 0.7)),
      ],
      [0.40, 0.25, 0.09],
    );
    const fork = vec(dx * r * 0.52, 3.8 + rng() * 2, dz * r * 0.52);
    branch(
      [
        vec(0.5, 2.3, 0.2),
        vec(dx * r * 0.24, 3.5 + rng(), dz * r * 0.24),
        fork,
      ],
      [0.52, 0.38, 0.26],
      10,
    );
    for (let j = 0; j < 4; j++) {
      const a2 = a + (j - 1.5) * 0.26,
        ex = Math.cos(a2) * r,
        ez = Math.sin(a2) * r;
      const end = vec(ex, 4 + (j % 2) * 2 + rng() * 2, ez);
      branch(
        [
          fork,
          vec((ex + fork.x) * 0.52, 4 + rng() * 3, (ez + fork.z) * 0.52),
          end,
        ],
        [0.26, 0.19, 0.085],
      );
      mass(end, 1.7);
      for (let k = 0; k < 3; k++) {
        const leaf = end
          .clone()
          .add(vec(rng() * 5 - 2.5, 1 + rng() * 2.2, rng() * 5 - 2.5));
        branch([end, end.clone().lerp(leaf, 0.5).add(vec(0, 0.25, 0)), leaf], [0.10, 0.06, 0.02], 6);
        mass(leaf, 1.45);
      }
      const mid = fork.clone().lerp(end, 0.24);
      mid.y += 2.4 + rng() * 3;
      branch([fork, fork.clone().lerp(mid, 0.5).add(vec(0.2, 0.1, -0.2)), mid], [0.185, 0.12, 0.05], 6);
      mass(mid, 2.3);
    }
  }
  for (let i = 0; i < 18; i++) {
    const a = i * 0.86,
      r = rng() * 7,
      p = vec(Math.cos(a) * r, 9.6 + rng() * 2.4, Math.sin(a) * r);
    mass(p, 2.1);
  }
  const wood = new T.Mesh(mergeGeometries(bark), facade("oak"));
  bark.forEach((part) => part.dispose());
  const canopy = new T.Mesh(
    crown.build(vec(0, 6.5, 0), vec(15, 6.5, 15)),
    leafMaterial({ map: foliageTexture(), multisampled: true }),
  );
  for (const part of [wood, canopy]) {
    part.castShadow = part.receiveShadow = true;
    local.add(part);
  }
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
  const m = new T.MeshPhongMaterial({ map, shininess: 19, specular: terrain ? 0x11160f : 0x303437 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, water);
    s.uniforms.lowFootprint = lowFootprint;
    s.uniforms.planMap = { value: landscape };
    s.uniforms.waterSun = sky.solar;
    s.uniforms.waterSky = sky.zenith;
    s.uniforms.waterHorizon = sky.horizon;
    s.uniforms.waterTime = sky.time;
    s.uniforms.waterDusk = sky.dusk;
    s.uniforms.wetGround = sky.wet;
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
      "#define SNOW_HOLD snowHold\nfloat snowHold=1.,standing=0.; uniform float wetGround; varying vec2 groundXZ; uniform float lowFootprint; uniform sampler2D pondImage;uniform mat4 pondProjection;uniform vec4 pondBounds;uniform float pondLevel,pondReflection; uniform sampler2D planMap; uniform vec3 waterSun,waterSky,waterHorizon; uniform float waterTime,waterDusk; uniform vec2 photoOrigin; uniform sampler2D nearPhoto, landCover, fineGround; uniform bool terrainSurface;\n" +
      pavingFunctions +
      s.fragmentShader
        .replace(
          "#include <map_fragment>",
          `
        #include <map_fragment>
        vec2 campusUV=(groundXZ+vec2(4000.,2400.))/vec2(6400.,8800.);
        vec4 landscape=texture2D(planMap,vec2(campusUV.x,1.-campusUV.y));
        vec3 plan=landscape.rgb;
        if(terrainSurface){
          // The survey colours open country a uniform green. Bring it to the
          // tone of the lawns, with fields and pasture of different dryness.
          float green=smoothstep(.012,.075,plan.g-max(plan.r,plan.b));
          float field=texture2D(fineGround,groundXZ*.0021).g*.6+texture2D(fineGround,groundXZ*.0093+.2).r*.4;
          vec3 pasture=mix(vec3(.082,.106,.040),vec3(.168,.160,.082),smoothstep(.36,.66,field));
          plan=mix(plan,pasture*(.55+.45*clamp(plan.g/.22,.4,1.7)),green*.80);
          diffuseColor.rgb=plan;
        }
        float waterWeight=0.;
        vec2 patchUV=(groundXZ-photoOrigin)/800.;
        float dist=length(cameraPosition.xz-groundXZ);
        if(all(greaterThanEqual(patchUV,vec2(0.))) && all(lessThanEqual(patchUV,vec2(1.)))){
          vec2 at=vec2(patchUV.x,1.-patchUV.y);
          float edge=min(min(patchUV.x,1.-patchUV.x),min(patchUV.y,1.-patchUV.y));
          float weight=smoothstep(0.,.045,edge);
          vec4 cover=texture2D(landCover,at);
          vec3 shade=terrainSurface?plan:texture2D(nearPhoto,at).rgb;
          if(terrainSurface && dist<340.){
            vec2 align=mat2(.771,.637,-.637,.771)*groundXZ;
            vec2 deriv=max(fwidth(align),vec2(.0001));
            float footprint=max(deriv.x,deriv.y);
            vec3 grains=texture2D(fineGround,groundXZ*.43).rgb-.5;
            float broad=texture2D(fineGround,groundXZ*.071).g-.5;
            // Slightly bend the nap so the one-metre blade repeat breaks up across a bed.
            vec2 nap=align+vec2(.36*sin(align.y*.64),.31*sin(align.x*.49));
            float turf=texture2D(fineGround,nap*.86).b-.5;
            float border=(cover.a*255.-182.)/24.;
            float aa=max(.045,min(.48,footprint));
            float inside=smoothstep(-aa,aa,border);
            float w=cover.r,r=min(1.,cover.b*3.)*(1.-smoothstep(.46,.71,cover.b));
            float walk=inside*w/max(.035,r+w),road=inside*r/max(.035,r+w);
            // Base cover continues below tree crowns and across streamed tile edges.
            float grassWeight=max(cover.g,clamp((landscape.a*255.-128.)/127.,0.,1.));
            float stripe=.5+.5*cos(align.x*.91+.22*sin(align.y*.032));
            vec3 grass=lawnTone(fineGround,groundXZ,3.);
            float fine=1.-lowFootprint*smoothstep(.035,.23,footprint);
            stripe=mix(stripe,.5,lowFootprint*smoothstep(.4,3.,footprint));
            vec3 lawn=grass*(.95+.10*stripe)*(1.+broad*.20+fine*(grains.b*.42+turf*1.05));
            lawn+=vec3(.026,.022,.006)*max(turf,0.)*fine;
            // Nearby, shade gathers between the blades.
            float thatch=texture2D(fineGround,nap*2.7).b-.5;
            lawn*=1.+.9*thatch*(1.-smoothstep(.006,.05,footprint));
            // Loose stone and darker soil between it share the scanned aggregate.
            float stone=smoothstep(.115,.33,grains.r)*(1.-smoothstep(.015,.085,footprint));
            vec3 mineral=mix(vec3(.251,.202,.133),vec3(.42,.358,.252),stone);
            mineral*=1.+grains.g*.48+broad*.25;
            vec3 surface=mix(mineral,lawn,grassWeight);
            surface=mix(surface,streetFinish(groundXZ,align,border,grains.r,broad,footprint),road);
            surface=mix(surface,sidewalkFinish(align,groundXZ,border,grains.g,footprint),walk);
            float nearFade=1.-smoothstep(125.,340.,dist);
            float hard=clamp(road+walk,0.,1.);
            if(wetGround>.001){
              // Water collects in shallow dips and along the gutter line.
              float dip=textureLod(fineGround,groundXZ*.019,2.6).g*.64+textureLod(fineGround,groundXZ*.053+.37,2.).r*.36;
              float gutter=road*(1.-smoothstep(.1,.9,abs(border-.45)));
              float puddle=smoothstep(.500,.552,dip+gutter*.10);
              standing=nearFade*wetGround*hard*mix(.30+.12*road,1.,puddle);
              surface*=1.-hard*wetGround*(.16+.26*puddle);
            }
            // Traffic and footsteps wear snow off the paving first.
            float worn=texture2D(fineGround,groundXZ*.037).r*.55+texture2D(fineGround,groundXZ*.31).g*.45;
            snowHold=1.-nearFade*(road*smoothstep(.36,.60,worn)*.92+walk*smoothstep(.45,.66,worn)*.68);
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
          // Two drifting layers of ripples. Their own mip levels calm the water
          // with distance, and broad breezes leave patches of it smoother.
          vec2 near=texture2D(fineGround,groundXZ*.083+vec2(.011,.007)*waterTime,1.6).rg
                   +texture2D(fineGround,groundXZ.yx*.127-vec2(.009,.013)*waterTime,1.6).gr-1.;
          vec2 broad=textureLod(fineGround,groundXZ*.0091+vec2(.0011,.0007)*waterTime,3.).rg-.5;
          vec2 slope=near*(.085+.22*max(0.,broad.x))+broad*.035;
          vec3 n=normalize(vec3(slope.x,1.,slope.y));
          vec3 reflected=reflect(-eye,n);
          reflected.y=abs(reflected.y);
          vec3 skyColor=mix(waterHorizon,waterSky,pow(clamp(reflected.y,0.,1.),.46));
          float fresnel=.030+.90*pow(1.-clamp(dot(n,eye),0.,1.),4.4);
          float sunTrack=pow(max(dot(reflected,waterSun),0.),100.);
          vec3 surroundings=skyColor*.86;
          if(pondReflection>.001 && all(greaterThanEqual(groundXZ,pondBounds.xy)) && all(lessThanEqual(groundXZ,pondBounds.zw))){
            // The surveyed surface sits slightly off the mirror's own level.
            float surfaceY=cameraPosition.y-eye.y*length(vViewPosition);
            vec4 proj=pondProjection*vec4(groundXZ.x,2.*pondLevel-surfaceY,groundXZ.y,1.);
            vec2 coord=proj.xy/max(.001,proj.w)+slope*vec2(.041,.062);
            // Ripples can push a lookup just past the picture. Hold its edge there.
            float margin=min(min(coord.x,coord.y),min(1.-coord.x,1.-coord.y));
            if(proj.w>0. && margin>-.08)
              surroundings=mix(surroundings,texture2D(pondImage,clamp(coord,.002,.998)).rgb*.92,smoothstep(-.08,-.03,margin)*pondReflection);
          }
          // Silty green in the shallows, darker where the bed drops away.
          vec3 body=mix(vec3(.052,.060,.030),vec3(.016,.033,.026),smoothstep(.62,1.,waterWeight));
          vec3 lake=mix(body*(1.-.72*waterDusk),surroundings,fresnel);
          lake+=vec3(1.35,.96,.52)*sunTrack*(1.-waterDusk*.84)*1.6;
          outgoingLight=mix(outgoingLight,lake,waterWeight);
        }
        standing*=1.-waterWeight;
        #ifdef TONE_MAPPING
          if(standing>.004){
            // Without the screen-space pass, wet paving mirrors only the sky.
            vec3 eye=normalize(inverseTransformDirection(vViewPosition,viewMatrix));
            float glance=.035+.965*pow(1.-clamp(eye.y,0.,1.),4.2);
            vec3 seen=mix(waterHorizon,waterSky,1.-exp(-max(eye.y,0.)*2.4));
            outgoingLight=mix(outgoingLight,seen*.72,standing*clamp(glance*1.1,0.,.8));
          }
        #endif
        #include <opaque_fragment>
        #ifndef TONE_MAPPING
          // The finishing pass reads low alpha as standing water.
          gl_FragColor.a=1.-.30*standing;
        #endif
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
export function addPlazaDetails(scene, data, ground) {
  centuryOak(scene, ground);
  let paths,
    lastX = Infinity,
    lastZ = Infinity,
    lastWalking,
    lastQuality;
  return (eye, focus, walking, quality, photographic) => {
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
