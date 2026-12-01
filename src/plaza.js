import * as T from "three";
import { painted, random } from "./materials.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function leafSpray() {
  return painted(256, 256, (c, w, h) => {
    const rng = random(37);
    function twig(x, y, angle, length, depth) {
      const xx = x + Math.sin(angle) * length,
        yy = y - Math.cos(angle) * length;
      c.strokeStyle = depth > 1 ? "#665f40" : "#717247";
      c.lineWidth = depth + 1;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(xx, yy);
      c.stroke();
      for (let i = 1; i <= 7; i++) {
        const f = i / 8,
          l = 12 + rng() * 9;
        for (const side of [-1, 1]) {
          const a = angle + side * (0.5 + rng() * 0.55),
            sx = x + (xx - x) * f,
            sy = y + (yy - y) * f;
          const green = 71 + Math.floor(rng() * 50);
          c.save();
          c.translate(sx, sy);
          c.rotate(a);
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(-l * 0.51, -l * 0.45, 0, -l);
          c.quadraticCurveTo(l * 0.48, -l * 0.42, 0, 0);
          c.fillStyle =
            "rgb(" +
            Math.round(green * 0.79) +
            "," +
            green +
            "," +
            Math.round(green * 0.5) +
            ")";
          c.fill();
          c.strokeStyle = "#d2c78577";
          c.lineWidth = 0.7;
          c.beginPath();
          c.moveTo(0, -1);
          c.lineTo(0, -l * 0.85);
          c.stroke();
          c.restore();
        }
      }
      if (depth)
        for (const s of [-1, 0, 1])
          twig(
            xx,
            yy,
            angle + s * (0.54 + rng() * 0.22),
            length * (0.53 + rng() * 0.15),
            depth - 1,
          );
    }
    twig(w * 0.5, h, -0.08, 82, 3);
  });
}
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
  const barkTex = painted(
    256,
    512,
    (c, w, h) => {
      c.fillStyle = "#695b46";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2000; i++) {
        let x = rng() * w,
          y = rng() * h;
        c.strokeStyle = rng() > 0.45 ? "#423e30a0" : "#9c8f7394";
        c.lineWidth = 0.6 + rng() * 3;
        c.beginPath();
        c.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += rng() * 5 - 2.5;
          y += rng() * 10;
          c.lineTo(x, y);
        }
        c.stroke();
      }
    },
    true,
  );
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
  const wood = new T.Mesh(
    mergeGeometries(bark),
    new T.MeshLambertMaterial({ map: barkTex, side: T.DoubleSide }),
  );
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
    map: leafSpray(),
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
export function groundMaterial(map, detail, photography) {
  const m = new T.MeshLambertMaterial({ map });
  m.onBeforeCompile = (s) => {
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
      "varying vec2 groundXZ; uniform vec2 photoOrigin; uniform sampler2D nearPhoto, landCover, fineGround;\n" +
      s.fragmentShader.replace(
        "#include <map_fragment>",
        `
        #include <map_fragment>
        vec2 patchUV=(groundXZ-photoOrigin)/800.;
        float dist=length(cameraPosition.xz-groundXZ);
        if(all(greaterThanEqual(patchUV,vec2(0.))) && all(lessThanEqual(patchUV,vec2(1.)))){
          vec2 at=vec2(patchUV.x,1.-patchUV.y);
          vec3 aerial=texture2D(nearPhoto,at).rgb;
          float edge=min(min(patchUV.x,1.-patchUV.x),min(patchUV.y,1.-patchUV.y));
          float weight=smoothstep(0.,.045,edge);
          vec3 cover=texture2D(landCover,at).rgb;
          vec3 shade=aerial;
          if(dist<115.){
            float fine=texture2D(fineGround,groundXZ*.53).r-.5;
            float broad=texture2D(fineGround,groundXZ*.071).g-.5;
            vec2 align=mat2(.83,.557,-.557,.83)*groundXZ;
            float grass=texture2D(fineGround,align*.34).b;
            float nearFade=1.-smoothstep(32.,115.,dist);
            float luma=dot(aerial,vec3(.28,.57,.15));
            float green=smoothstep(.03,.22,(aerial.g-aerial.b)/max(.045,aerial.g))*smoothstep(.83,1.,aerial.g/max(.045,aerial.r));
            float grassWeight=max(cover.g,green*(1.-max(cover.r,max(cover.g,min(1.,cover.b*3.)))));
            vec3 lawn=mix(aerial,vec3(.19,.235,.09)*(.65+luma),.67)*(1.+(grass-.5)*.75+fine*.35);
            vec3 surface=mix(aerial*(1.+fine*.86+broad*.16),lawn,grassWeight);
            vec2 seams=abs(fract(align/2.2+.5)-.5)*2.2;
            float joint=1.-smoothstep(.008,.025,min(seams.x,seams.y));
            vec3 concrete=mix(aerial,vec3(.44,.405,.33)*(.77+.45*luma),.82)*(1.+fine*.45+broad*.12-joint*.25);
            surface=mix(surface,concrete,cover.r);
            vec3 water=mix(aerial,vec3(.085,.19,.18),.6)*(1.+.13*sin(groundXZ.x*2.9+groundXZ.y*5.+broad*5.));
            surface=mix(surface,water,smoothstep(.4,.97,cover.b));
            shade=mix(aerial,surface,nearFade);
          }
          diffuseColor.rgb=mix(diffuseColor.rgb,shade,weight);
        }
      `,
      );
  };
  return m;
}
export function microTexture() {
  const rng = random(511);
  const t = painted(
    256,
    256,
    (c, w, h) => {
      const im = c.createImageData(w, h);
      for (let i = 0; i < im.data.length; i += 4) {
        const v = 76 + rng() * 102;
        im.data[i] = v;
        im.data[i + 1] = 80 + 85 * rng();
        im.data[i + 2] = 90 + 65 * rng();
        im.data[i + 3] = 255;
      }
      c.putImageData(im, 0, 0);
      for (let i = 0; i < 11000; i++) {
        const x = rng() * w,
          y = rng() * h,
          light = rng() > 0.45;
        c.strokeStyle = light ? "rgba(148,147,215,.65)" : "rgba(93,104,50,.72)";
        c.lineWidth = 0.6 + rng() * 1.2;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x - 2 + rng() * 5, y - 2 - rng() * 6);
        c.stroke();
      }
    },
    true,
  );
  t.colorSpace = T.NoColorSpace;
  return t;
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
      // Centre markings belong only to mapped two-way arterial roads.
      c.fillStyle = "#d7b363d0";
      c.fillRect(638, 0, 1.9, h);
      c.fillRect(642, 0, 1.9, h);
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
