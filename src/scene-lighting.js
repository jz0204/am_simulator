import * as T from "three";
import { random } from "./materials.js";

const cellSize = 80,
  extent = 240;
function canvas(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}
function crownStamp(seed) {
  const surface = canvas(160),
    c = surface.getContext("2d"),
    rng = random(seed);
  // Small gaps between lobes let shafts of daylight reach the path.
  for (let i = 0; i < 124; i++) {
    const a = rng() * Math.PI * 2,
      r = Math.sqrt(rng()) * 57,
      x = 80 + Math.cos(a) * r,
      y = 80 + Math.sin(a) * r,
      s = 8 + rng() * 14;
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, "rgba(252,0,0,.67)");
    g.addColorStop(0.61, "rgba(247,0,0,.55)");
    g.addColorStop(1, "rgba(220,0,0,0)");
    c.fillStyle = g;
    c.fillRect(x - s, y - s, s * 2, s * 2);
  }
  c.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 360; i++) {
    const x = 16 + rng() * 128,
      y = 16 + rng() * 128,
      s = 1.1 + rng() * 3.1;
    c.fillStyle = "rgba(0,0,0," + (0.15 + rng() * 0.55) + ")";
    c.beginPath();
    c.ellipse(x, y, s, s * 0.62, rng() * 3, 0, Math.PI * 2);
    c.fill();
  }
  return surface;
}
function groundStamp(channel, falloff) {
  const surface = canvas(96),
    c = surface.getContext("2d"),
    g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [t, a] of falloff)
    g.addColorStop(t, "rgba(" + channel + "," + a + ")");
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 96);
  return surface;
}
export function sceneLighting(scene, ground, buildings, parkedCars = []) {
  const trees = new Map(),
    cars = new Map(),
    lamps = new Map(),
    stamps = [17, 31, 67, 107].map(crownStamp),
    pool = groundStamp("0,255,0", [
      [0, 0.96],
      [0.21, 0.82],
      [0.45, 0.49],
      [0.72, 0.16],
      [1, 0],
    ]),
    rootShade = groundStamp("0,0,255", [
      [0, 0.98],
      [0.18, 0.82],
      [0.45, 0.39],
      [0.76, 0.12],
      [1, 0],
    ]);
  const map = canvas(640),
    c = map.getContext("2d", { alpha: false }),
    texture = new T.CanvasTexture(map);
  texture.colorSpace = T.NoColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const origin = { value: new T.Vector2(1e6, 1e6) },
    strength = { value: 0 },
    contact = { value: new T.Vector3(0.37, 0.37, 0.37) },
    night = { value: 0 },
    solar = new T.Vector3(-0.9, 0.45, 0.42);
  let lastQuality,
    diffuse = 0,
    changed = true;
  function insert(grid, item) {
    const key =
      Math.floor(item[0] / cellSize) + "," + Math.floor(item[1] / cellSize);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(item);
    changed = true;
  }
  function collect(grid, x, z, r, each) {
    for (
      let j = Math.floor((z - r) / cellSize);
      j <= Math.floor((z + r) / cellSize);
      j++
    )
      for (
        let i = Math.floor((x - r) / cellSize);
        i <= Math.floor((x + r) / cellSize);
        i++
      )
        for (const p of grid.get(i + "," + j) || []) each(p);
  }
  // Cache wall segments by location. The same ground-light texture can carry
  // foundation contact shade and Low's approximate building shadows.
  for (const car of parkedCars) insert(cars, car);
  const walls = new Map();
  for (const building of buildings) {
    if (building.water || building.soffit !== undefined) continue;
    for (const ring of building.r) {
      for (let i = 0; i < ring.length; i++) {
        const [x, z, roof] = ring[i],
          [endX, endZ] = ring[(i + 1) % ring.length];
        const count = Math.ceil(Math.hypot(endX - x, endZ - z) / cellSize);
        for (let j = 0; j < count; j++) {
          const ax = x + ((endX - x) * j) / count,
            az = z + ((endZ - z) * j) / count;
          const bx = x + ((endX - x) * (j + 1)) / count,
            bz = z + ((endZ - z) * (j + 1)) / count;
          insert(walls, [
            (ax + bx) / 2,
            (az + bz) / 2,
            ax,
            az,
            bx,
            bz,
            Math.max(0, roof - ground(ax, az)),
          ]);
        }
      }
    }
  }
  function wallShade(x, z, low) {
    const foot = new Path2D(),
      cast = new Path2D();
    collect(
      walls,
      x,
      z,
      extent * 0.5 + cellSize + 55,
      ([cx, cz, ax, az, bx, bz, height]) => {
        const reach = extent * 0.5 + cellSize * 0.5 + (low ? 55 : 2);
        if (Math.abs(cx - x) > reach || Math.abs(cz - z) > reach) return;
        foot.moveTo(ax, az);
        foot.lineTo(bx, bz);
        if (!low) return;
        const scale = Math.min(55, height / Math.max(0.22, solar.y));
        const dx = -scale * solar.x,
          dz = -scale * solar.z;
        if ((bx - ax) * dz - (bz - az) * dx < 0) {
          [ax, bx] = [bx, ax];
          [az, bz] = [bz, az];
        }
        cast.moveTo(ax, az);
        cast.lineTo(bx, bz);
        cast.lineTo(bx + dx, bz + dz);
        cast.lineTo(ax + dx, az + dz);
        cast.closePath();
      },
    );
    if (low) {
      c.fillStyle = "rgba(210,0,0,.78)";
      c.save();
      c.filter = "blur(" + (1.4 + (1 - solar.y) * 1.9) + "px)";
      c.fill(cast);
      c.restore();
    }
    c.lineCap = "round";
    const bands = low
      ? [[5.2, 0.06], [3.1, 0.10], [1.6, 0.19], [0.68, 0.27]]
      : [[3.6, 0.13], [1.65, 0.23], [0.64, 0.34]];
    for (const [width, alpha] of bands) {
      c.lineWidth = width;
      c.strokeStyle = "rgba(0,0,255," + alpha + ")";
      c.stroke(foot);
    }
  }
  const geometry = new T.PlaneGeometry(1, 1);
  const halos = new T.InstancedMesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { brightness: night },
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      vertexShader: `varying vec2 point;void main(){point=uv*2.-1.;vec4 at=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);at.xy+=position.xy*clamp(-at.z*.026,2.25,4.3);gl_Position=projectionMatrix*at;}`,
      fragmentShader: `varying vec2 point;uniform float brightness;void main(){float r=length(point);float soft=exp(-r*r*7.)*.12+exp(-r*r*32.)*.16;float core=exp(-r*r*160.)*.66;gl_FragColor=vec4(vec3(1.,.60,.255),brightness*(soft+core)*(1.-smoothstep(.72,1.,r)));}`,
    }),
    480,
  );
  halos.count = 0;
  halos.visible = false;
  halos.frustumCulled = false;
  halos.renderOrder = 4;
  scene.add(halos);
  const matrix = new T.Matrix4();
  // Fixture locations are in the landmark models' local coordinate systems.
  // Reuse two lamps for the nearest entrance; their targets follow the facade.
  const entrances = [
    [120.8, -233.8, 0.69, [-22, 0.15, 14.5], [-15, 13, 4.0], 1250],
    [-243.45, 68.7, 0.69, [-7, 0.5, 2.7], [-2, 24, 2.3], 1150],
    [-366.1, 893.4, 0.69, [6, 0.5, 78], [4, 8.3, 71.5], 670],
    [175.4, 416.9, 0.694, [-126, 1.4, 16], [-118, 24, 14], 1650],
  ].map(([x, z, yaw, from, to, power], index) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      base = ground(x, z);
    function point([u, h, v], side) {
      if (index === 2) u *= side;
      else v *= side;
      return new T.Vector3(x + c * u + s * v, base + h, z - s * u + c * v);
    }
    return {
      power,
      fixtures: [-1, 1].map((side) => [point(from, side), point(to, side)]),
    };
  });
  const washes = [0, 1].map(
    () => new T.SpotLight(0xffd4a0, 0, 62, 0.55, 0.9, 2),
  );
  function setLight(dir, dusk, overcast = 0) {
    solar.copy(dir);
    night.value = dusk;
    diffuse = overcast;
    changed = true;
  }
  function lightEntrance(focus) {
    let nearest,
      range = 155;
    if (night.value)
      for (const site of entrances) {
        const pos = site.fixtures[0][0],
          d = Math.hypot(focus.x - pos.x, focus.z - pos.z);
        if (d < range) {
          range = d;
          nearest = site;
        }
      }
    washes.forEach((light, i) => {
      if (nearest) {
        const [from, to] = nearest.fixtures[i];
        light.position.copy(from);
        light.target.position.copy(to);
        light.intensity =
          nearest.power * (1 - T.MathUtils.smoothstep(range, 110, 155));
        if (!light.parent) scene.add(light, light.target);
      } else if (light.parent) {
        light.removeFromParent();
        light.target.removeFromParent();
      }
    });
  }
  function update(eye, focus, quality) {
    const x = focus.x,
      z = focus.z,
      last = origin.value;
    if (
      !changed &&
      lastQuality === quality &&
      Math.abs(x - last.x - extent / 2) < 14 &&
      Math.abs(z - last.y - extent / 2) < 14
    )
      return;
    changed = false;
    lastQuality = quality;
    lightEntrance(focus);
    const ox = Math.floor((x - extent / 2) / 4) * 4,
      oz = Math.floor((z - extent / 2) / 4) * 4;
    origin.value.set(ox, oz);
    const scale = map.width / extent;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.fillStyle = "#000";
    c.fillRect(0, 0, map.width, map.height);
    c.setTransform(scale, 0, 0, scale, -ox * scale, -oz * scale);
    const y = Math.max(0.22, solar.y),
      angle = Math.atan2(-solar.z, -solar.x);
    const low = quality === "mobile";
    // Real tree shadows cover the other settings; the patch only adds the
    // softer loss of skylight under a crown. Overcast light has no direction.
    strength.value = (low ? 0.57 : 0.15) * (1 - diffuse * 0.62);
    if (low) {
      const light = (1 - night.value * 0.7) * (0.8 + 0.2 * y);
      contact.value.set(0.41 * light, 0.36 * light, 0.29 * light);
    } else contact.value.setScalar(.37);
    collect(trees, x, z, extent * 0.5 + 77, ([tx, tz, h, w, v]) => {
      const projection = (h * 0.64) / y,
        px = tx - projection * solar.x,
        pz = tz - projection * solar.z;
      const width = w * 1.04,
        length = width * (1 + 0.25 / y);
      if (
        px + length < ox ||
        px - length > ox + extent ||
        pz + length < oz ||
        pz - length > oz + extent
      )
        return;
      c.save();
      c.translate(px, pz);
      c.rotate(angle);
      c.globalAlpha = 0.86;
      c.drawImage(
        stamps[Math.abs(v) % 4],
        -length * 0.5,
        -width * 0.5,
        length,
        width,
      );
      c.restore();
      if (quality === "mobile") {
        c.beginPath();
        c.moveTo(tx, tz);
        c.lineTo(px, pz);
        c.lineWidth = Math.max(0.16, w * 0.027);
        c.strokeStyle = "rgba(167,0,0,.55)";
        c.stroke();
      }
    });
    c.globalCompositeOperation = "lighter";
    wallShade(x, z, quality === "mobile");
    collect(trees, x, z, extent * 0.72, ([tx, tz, h, w]) => {
      if (low) {
        const canopy = w * 0.55;
        c.globalAlpha = 0.24;
        c.drawImage(rootShade, tx - canopy, tz - canopy, canopy * 2, canopy * 2);
        c.globalAlpha = 1;
      }
      const radius = Math.max(1, w * 0.29);
      c.drawImage(rootShade, tx - radius, tz - radius, radius * 2, radius * 2);
    });
    if (low) {
      collect(cars, x, z, extent * 0.5 + 8, ([cx, cz, yaw]) => {
        c.save();
        const reach = 0.65 / y;
        c.translate(cx - solar.x * reach, cz - solar.z * reach);
        c.rotate(-yaw);
        c.globalAlpha = 0.7;
        c.drawImage(rootShade, -1.75, -3.15, 3.5, 6.3);
        c.restore();
        c.save();
        c.translate(cx, cz);
        c.rotate(-yaw);
        c.drawImage(rootShade, -1.48, -2.68, 2.96, 5.36);
        c.restore();
      });
    }
    halos.count = 0;
    if (night.value) {
      collect(lamps, x, z, extent * 0.72, ([lx, lz]) => {
        c.drawImage(pool, lx - 10, lz - 10, 20, 20);
        if (halos.count < halos.instanceMatrix.count)
          halos.setMatrixAt(
            halos.count++,
            matrix.makeTranslation(lx, ground(lx, lz) + 5.97, lz),
          );
      });
    }
    halos.visible = halos.count > 0;
    halos.instanceMatrix.needsUpdate = true;
    texture.needsUpdate = true;
  }
  function shadeMaterial(mat) {
    const original = mat.onBeforeCompile;
    mat.onBeforeCompile = function (shader, renderer) {
      original.call(this, shader, renderer);
      shader.uniforms.contactShade = contact;
      shader.uniforms.lightPatch = { value: texture };
      shader.uniforms.patchOrigin = origin;
      shader.uniforms.canopyShade = strength;
      shader.uniforms.lampPower = night;
      shader.vertexShader =
        "varying vec2 patchXZ;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n\nvec4 shadePosition=vec4(position,1.);\n#ifdef USE_INSTANCING\nshadePosition=instanceMatrix*shadePosition;\n#endif\npatchXZ=(modelMatrix*shadePosition).xz;",
        );
      shader.fragmentShader =
        "varying vec2 patchXZ;uniform vec2 patchOrigin;uniform sampler2D lightPatch;uniform vec3 contactShade;uniform float canopyShade,lampPower;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        vec2 p=(patchXZ-patchOrigin)/240.;
        float e=min(min(p.x,p.y),min(1.-p.x,1.-p.y));
        vec3 shade=texture2D(lightPatch,vec2(p.x,1.-p.y)).rgb*smoothstep(0.,.10,e);
        outgoingLight*=1.-vec3(1.,.87,.71)*shade.r*canopyShade*(1.-.75*lampPower);
        outgoingLight*=1.-contactShade*shade.b;
        outgoingLight+=diffuseColor.rgb*vec3(1.10,.56,.18)*shade.g*lampPower;
        #include <opaque_fragment>
      `,
        );
    };
    // Three includes the callback in its program cache key. Keep the underlying
    // terrain shader distinct from paint, which only needs this lighting patch.
    mat.customProgramCacheKey = () => original.toString() + "campusLightPatch";
    return mat;
  }
  return {
    night,
    addTree: (t) => insert(trees, t),
    addLamp: (x, z) => insert(lamps, [x, z]),
    setLight,
    update,
    shadeMaterial,
  };
}
