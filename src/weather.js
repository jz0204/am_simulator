import * as T from "three";
import { random } from "./materials.js";

// Falling rain and snow live in a box that wraps around the camera, so a few
// thousand instances fill the view at any speed. Splashes use fixed positions
// on the ground beside the camera.
const amounts = { mobile: 0.28, balanced: 0.55, high: 1, ultra: 1.5 };
const drops = 5200, flakes = 6400, splashes = 420;
const box = new T.Vector3(46, 26, 46);

function scattered(count, seed) {
  const rng = random(seed), offsets = new Float32Array(count * 4);
  for (let i = 0; i < offsets.length; i++) offsets[i] = rng();
  return new T.InstancedBufferAttribute(offsets, 4);
}
function card(count, seed) {
  const plane = new T.PlaneGeometry(1, 1), geometry = new T.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute("uv", plane.attributes.uv);
  geometry.setAttribute("seed", scattered(count, seed));
  geometry.instanceCount = 0;
  return geometry;
}
function layer(scene, geometry, uniforms, vertexShader, fragmentShader) {
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    transparent: true, depthWrite: false, side: T.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1002;
  scene.add(mesh);
  return mesh;
}

export function precipitation(scene, sky) {
  const shared = {
    time: { value: 0 },
    wind: { value: new T.Vector2() },
    span: { value: box },
    tone: { value: new T.Color() },
    strength: { value: 0 },
  };
  const finish = `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>`;
  const rain = layer(scene, card(drops, 911), shared, `
    attribute vec4 seed;uniform float time,strength;uniform vec2 wind;uniform vec3 span;varying vec2 at;varying float fade;
    void main(){
      vec3 velocity=vec3(wind.x,-9.2-seed.w*2.4,wind.y);
      vec3 p=seed.xyz*span+velocity*time;
      p=mod(p-cameraPosition+span*.5,span)-span*.5;
      vec3 along=normalize(velocity),eye=normalize(p);
      vec3 across=normalize(cross(along,eye));
      float away=length(p);
      // A streak is the distance a drop covers during one exposure.
      p+=along*position.y*(.24+.20*seed.w)+across*position.x*max(.0042,away*.00105);
      at=uv;fade=smoothstep(.7,2.4,away)*(1.-smoothstep(span.x*.30,span.x*.5,away))*(.55+.45*seed.w);
      gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+p,1.);
    }`, `
    uniform vec3 tone;uniform float strength;varying vec2 at;varying float fade;
    void main(){
      float edge=1.-abs(at.x*2.-1.);
      gl_FragColor=vec4(tone,edge*smoothstep(0.,.25,at.y)*smoothstep(1.,.55,at.y)*fade*strength*.58);${finish}
    }`);
  const snow = layer(scene, card(flakes, 2207), shared, `
    attribute vec4 seed;uniform float time;uniform vec2 wind;uniform vec3 span;varying vec2 at;varying float fade;
    void main(){
      vec3 p=seed.xyz*span+vec3(wind.x*.55,-.95-seed.w*.75,wind.y*.55)*time;
      p.x+=.34*sin(time*(.7+seed.w)+seed.x*40.);
      p.z+=.31*cos(time*(.8+seed.y*.6)+seed.z*37.);
      p=mod(p-cameraPosition+span*.5,span)-span*.5;
      float away=length(p);
      vec4 v=viewMatrix*vec4(cameraPosition+p,1.);
      v.xy+=position.xy*max(.014+.021*seed.w,away*.0016);
      at=uv*2.-1.;fade=smoothstep(.5,1.5,away)*(1.-smoothstep(span.x*.32,span.x*.5,away));
      gl_Position=projectionMatrix*v;
    }`, `
    uniform vec3 tone;uniform float strength;varying vec2 at;varying float fade;
    void main(){
      float soft=1.-smoothstep(.25,1.,length(at));
      gl_FragColor=vec4(tone*1.25,soft*fade*strength*.86);${finish}
    }`);
  const landing = card(splashes, 53), spots = new Float32Array(splashes * 3);
  const spot = new T.InstancedBufferAttribute(spots, 3);
  spot.setUsage(T.DynamicDrawUsage);
  landing.setAttribute("spot", spot);
  const splash = layer(scene, landing, shared, `
    attribute vec4 seed;attribute vec3 spot;uniform float time;varying vec2 at;varying float phase,fade;
    void main(){
      phase=fract(time*(1.7+seed.w)+seed.x);
      vec4 v=viewMatrix*vec4(spot,1.);
      float away=length(v.xyz);
      v.xy+=vec2(position.x,position.y+.42)*(.045+.075*phase)*(.7+.6*seed.y);
      at=vec2(uv.x*2.-1.,uv.y);
      fade=1.-smoothstep(9.,17.,away);
      gl_Position=projectionMatrix*v;
    }`, `
    uniform vec3 tone;uniform float strength;varying vec2 at;varying float phase,fade;
    void main(){
      // A short crown of water that opens as it falls back.
      float ring=exp(-pow((abs(at.x)-(.20+.62*phase))/.13,2.))*smoothstep(.9,.1,at.y);
      float jet=exp(-at.x*at.x*70.)*smoothstep(.85,.2,at.y)*(1.-phase);
      gl_FragColor=vec4(tone,(ring+jet*.7)*(1.-phase)*fade*strength*.55);${finish}
    }`);

  let cellX = Infinity, cellZ = Infinity;
  const rng = random(4021), jitter = Array.from({ length: splashes * 2 }, () => rng());
  function placeSplashes(eye, height) {
    const step = 1.5, side = Math.ceil(Math.sqrt(splashes));
    const cx = Math.round(eye.x / step), cz = Math.round(eye.z / step);
    if (cx === cellX && cz === cellZ) return;
    cellX = cx;
    cellZ = cz;
    for (let i = 0; i < splashes; i++) {
      // Wrap a fixed lattice so existing splashes stay put as the eye moves.
      const a = i % side, b = Math.floor(i / side), half = side >> 1;
      const col = cx - half + ((((a - cx + half) % side) + side) % side),
        row = cz - half + ((((b - cz + half) % side) + side) % side);
      const x = (col + jitter[i * 2]) * step, z = (row + jitter[i * 2 + 1]) * step;
      spots[i * 3] = x;
      spots[i * 3 + 1] = height(x, z) + 0.012;
      spots[i * 3 + 2] = z;
    }
    spot.needsUpdate = true;
  }
  return {
    // Returns whether anything is falling and needs another frame.
    update(eye, air, { quality, time, ground, height, still }) {
      const amount = amounts[quality] ?? 1, aloft = eye.y - ground;
      const wet = still ? 0 : air.rain, cold = still ? 0 : air.snow;
      shared.time.value = time % 600;
      shared.wind.value.set(1.15, 0.45).multiplyScalar(air.wind);
      shared.tone.value.copy(sky.horizon.value).multiplyScalar(1.35);
      shared.tone.value.r += 0.03;
      shared.tone.value.g += 0.035;
      shared.tone.value.b += 0.04;
      shared.strength.value = Math.max(wet, cold);
      rain.visible = wet > 0.01;
      rain.geometry.instanceCount = Math.floor(Math.min(drops, drops * wet * amount * 0.8));
      snow.visible = cold > 0.01;
      snow.geometry.instanceCount = Math.floor(Math.min(flakes, flakes * cold * amount * 0.7));
      splash.visible = wet > 0.05 && aloft < 14;
      if (splash.visible) {
        placeSplashes(eye, height);
        splash.geometry.instanceCount = Math.floor(Math.min(splashes, splashes * amount));
      }
      return rain.visible || snow.visible;
    },
  };
}

// Lightning arrives in short irregular bursts. Each strike reports how long
// its thunder takes to arrive.
export function lightning(onStrike) {
  let next = 0, pulses = [];
  return (time, storm) => {
    if (storm < 0.5) {
      next = 0;
      pulses = [];
      return 0;
    }
    if (!next) next = time + 1.6 + Math.random() * 3;
    if (time >= next) {
      const near = Math.random(), power = 0.45 + near * 0.55;
      pulses = [[time, power], [time + 0.09 + Math.random() * 0.06, power * 0.6]];
      if (Math.random() > 0.45) pulses.push([time + 0.27 + Math.random() * 0.12, power * 0.8]);
      next = time + 5.5 + Math.random() * 11;
      onStrike?.({ power, delay: 0.5 + (1 - near) * 4.2 });
    }
    let light = 0;
    for (const [at, power] of pulses)
      if (time >= at) light += power * Math.exp(-(time - at) * 11);
    return Math.min(1.2, light);
  };
}
