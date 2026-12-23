import * as T from "three";

export const skies = {
  Afternoon: {
    sky: "#2a72c8",
    horizon: "#c3dcf0",
    fog: "#b4cbdd",
    skyLight: "#cfdefa",
    sun: "#fff0d6",
    ground: "#8f8a72",
    cloudLit: "#fffdf8",
    cloudShade: "#8fa3b8",
    dir: [-0.8, 0.9, 0.39],
    strength: 5.6,
    ambient: 1.55,
    exposure: 1.34,
    overcast: "#aab4bd",
    twilight: 0,
    haze: 0.21,
    glow: 0.5,
  },
  "Golden hour": {
    sky: "#3d6cb4",
    horizon: "#f5c890",
    fog: "#d8b896",
    skyLight: "#b4c8f6",
    sun: "#ffb766",
    ground: "#8c7a66",
    cloudLit: "#ffd9ae",
    cloudShade: "#83799c",
    dir: [-0.91, 0.42, 0.41],
    strength: 6.8,
    ambient: 1.0,
    exposure: 1.66,
    overcast: "#a89f9f",
    twilight: 0,
    haze: 0.72,
    glow: 1,
  },
  "Blue hour": {
    sky: "#1d2f5c",
    horizon: "#a9849b",
    fog: "#7c6f8b",
    skyLight: "#8ea3dc",
    sun: "#e59a80",
    ground: "#4a4a5c",
    cloudLit: "#d08f8f",
    cloudShade: "#4a4a6e",
    dir: [-0.91, 0.135, 0.36],
    strength: 0.75,
    ambient: 0.72,
    exposure: 1.5,
    overcast: "#454b60",
    twilight: 1,
    haze: 0.87,
    glow: 0.6,
  },
};

// Weather is independent of the time of day. `cover` is cloud amount, `veil`
// how far the sky turns to a uniform overcast, `sun` and `ambient` scale the
// light, `dim` darkens cloud and haze, and `fog` is an exponential density.
export const weathers = {
  Clear: { icon: "sun", cover: 0.16, veil: 0, sun: 1, ambient: 1, dim: 1, fog: 0.00036, shadow: 1, wet: 0, rain: 0, snow: 0, settled: 0, wind: 0.6, storm: 0 },
  "Partly cloudy": { icon: "cloud-sun", cover: 0.47, veil: 0.06, sun: 0.92, ambient: 1.08, dim: 1, fog: 0.00044, shadow: 0.96, wet: 0, rain: 0, snow: 0, settled: 0, wind: 1, storm: 0 },
  Overcast: { icon: "cloud", cover: 0.93, veil: 0.82, sun: 0.16, ambient: 1.62, dim: 0.9, fog: 0.0009, shadow: 0.55, wet: 0, rain: 0, snow: 0, settled: 0, wind: 1.3, storm: 0 },
  Rain: { icon: "rain", cover: 0.99, veil: 0.92, sun: 0.07, ambient: 1.36, dim: 0.72, fog: 0.0021, shadow: 0.4, wet: 1, rain: 0.62, snow: 0, settled: 0, wind: 1.8, storm: 0 },
  Thunderstorm: { icon: "storm", cover: 1, veil: 0.94, sun: 0.03, ambient: 0.98, dim: 0.46, fog: 0.0030, shadow: 0.3, wet: 1, rain: 1, snow: 0, settled: 0, wind: 3.4, storm: 1 },
  Fog: { icon: "fog", cover: 0.86, veil: 0.96, sun: 0.10, ambient: 1.5, dim: 1.22, fog: 0.0118, shadow: 0.35, wet: 0.28, rain: 0, snow: 0, settled: 0, wind: 0.35, storm: 0 },
  Snow: { icon: "snow", cover: 0.97, veil: 0.92, sun: 0.12, ambient: 1.72, dim: 1.12, fog: 0.0030, shadow: 0.4, wet: 0, rain: 0, snow: 1, settled: 1, wind: 0.8, storm: 0 },
};

const colour = (value) => new T.Color(value);
// Combine a time of day and a weather into plain numbers and colours that can
// be interpolated while one changes into the other.
export function atmosphere(time, weather) {
  const l = skies[time], w = weathers[weather];
  if (!l || !w) return null;
  const grey = colour(l.overcast).multiplyScalar(w.dim);
  const neutral = colour("#ffffff");
  const fogMix = Math.min(1, w.veil * 1.02);
  return {
    zenith: colour(l.sky).lerp(grey.clone().multiplyScalar(0.80), w.veil),
    horizon: colour(l.horizon).lerp(grey.clone().multiplyScalar(1.06), w.veil),
    fog: colour(l.fog).lerp(grey, fogMix),
    cloudLit: colour(l.cloudLit).lerp(grey.clone().multiplyScalar(1.18), w.veil),
    cloudShade: colour(l.cloudShade).lerp(grey.clone().multiplyScalar(0.66), w.veil),
    skyLight: colour(l.skyLight).lerp(neutral, w.veil * 0.72),
    ground: colour(l.ground).lerp(neutral, w.settled * 0.72),
    sun: colour(l.sun).lerp(neutral, w.veil * 0.45),
    dir: new T.Vector3(...l.dir).normalize(),
    strength: l.strength * w.sun,
    ambient: l.ambient * w.ambient,
    exposure: l.exposure * (1 + 0.42 * w.veil * (1 - l.twilight * 0.6)),
    fogDensity: w.fog * (l.twilight ? 1.18 : 1),
    shadow: (l.twilight ? 0.7 : 0.97) * w.shadow,
    twilight: l.twilight,
    // Streetlights also come on under a dark storm.
    lamps: Math.max(l.twilight, w.storm * 0.72),
    haze: l.haze * (1 - w.veil),
    glow: l.glow * (1 - w.veil * 0.85),
    cover: w.cover,
    veil: w.veil,
    wet: w.wet,
    rain: w.rain,
    snow: w.snow,
    settled: w.settled,
    wind: w.wind,
    storm: w.storm,
  };
}
export function blendAtmosphere(from, to, t, out = {}) {
  for (const key in to) {
    const a = from[key], b = to[key];
    if (typeof b === "number") out[key] = a + (b - a) * t;
    else out[key] = (out[key] ?? b.clone()).copy(a).lerp(b, t);
  }
  out.dir.normalize();
  return out;
}

function cloudNoise() {
  const size = 256, data = new Uint8Array(size * size);
  let seed = 77123;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const texture = new T.DataTexture(data, size, size, T.RedFormat);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
export function campusSky() {
  const uniforms = {
    zenith: { value: new T.Color() },
    horizon: { value: new T.Color() },
    solar: { value: new T.Vector3() },
    sunColour: { value: new T.Color() },
    cloudLit: { value: new T.Color() },
    cloudShade: { value: new T.Color() },
    dusk: { value: 0 },
    haze: { value: 0 },
    cover: { value: 0.4 },
    veil: { value: 0 },
    flash: { value: 0 },
    wet: { value: 0 },
    rain: { value: 0 },
    settled: { value: 0 },
    mirror: { value: 0 },
    drift: { value: 0 },
    time: { value: 0 },
    fogTone: { value: new T.Color() },
    fogDensity: { value: 0 },
    noiseMap: { value: cloudNoise() },
  };
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform vec3 zenith,horizon,solar,sunColour,cloudLit,cloudShade,fogTone;
      uniform float dusk,haze,cover,veil,flash,drift,fogDensity;
      uniform sampler2D noiseMap;
      varying vec3 ray;
      const mat2 turn=mat2(.80,.60,-.60,.80);
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(noiseMap,(i+f+.5)/256.).r;}
      float billow(vec2 p){
        float n=.5*noise(p);p=turn*p*2.03+17.3;
        n+=.25*noise(p);p=turn*p*2.07+31.9;
        n+=.135*noise(p);p=turn*p*2.11+5.7;
        n+=.072*noise(p);p=turn*p*2.17+9.1;
        return n+.043*noise(p);
      }
      float amount;
      float cloudDensity(vec2 p,float level){
        float shape=billow(p)+.13*(noise(p*.37+4.)-.5);
        float bank=level<.22?(.22-level)*1.9:(level-.22)*.92;
        float edge=mix(.74,.20,amount)+bank*bank*.42;
        // Rounded tops with a crisp outline over a flatter, softer base.
        shape+=(noise(p*11.3+level*3.)-.5)*.055+(noise(p*23.7-level*5.)-.5)*.026;
        return smoothstep(edge,edge+mix(.17,.095,level),shape);
      }
      void main(){
        vec3 d=normalize(ray);
        float h=max(d.y,0.),mu=clamp(dot(d,solar),-1.,1.);
        float sunward=pow(max(0.,dot(normalize(d.xz+vec2(.00001)),normalize(solar.xz))),2.6);
        float clear=1.-veil;
        // Longer optical paths near the horizon wash the blue out.
        vec3 base=mix(horizon,zenith,1.-exp(-h*mix(3.3,2.1,veil)));
        base+=vec3(.42,.17,.055)*sunward*exp(-h*4.2)*haze*clear;
        float belt=exp(-pow((h-.10)/.10,2.));
        base=mix(base,vec3(.42,.26,.38),.22*belt*(1.-sunward)*smoothstep(.3,.8,haze)*clear);
        float angle=max(0.,1.-mu);
        vec3 aureole=sunColour*(.22*exp(-angle*9.)+.55*exp(-angle*85.))*mix(1.,.5,dusk);

        // Thin ice cloud, high above the cumulus.
        vec2 plane=d.xz/(.13+h);
        vec2 streak=mat2(.94,.34,-.34,.94)*plane*vec2(.75,3.1)+vec2(-3.8+drift*.35,1.3);
        streak.y+=.74*sin(streak.x*1.1)+noise(streak*.58);
        float cirrus=smoothstep(.45,.86,billow(streak))*smoothstep(.03,.30,h)*clear;
        base=mix(base,cloudLit*.92,cirrus*.34);

        amount=cover;
        float through=1.;
        vec3 scattered=vec3(0.);
        if(d.y>.012){
          float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          vec2 lift=solar.xz/(solar.y+.42)*.20;
          vec2 slope=d.xz/(d.y+.055);
          for(int i=0;i<CLOUD_STEPS;i++){
            float level=(float(i)+jitter)/float(CLOUD_STEPS);
            vec2 p=slope*(1.+.20*level)*1.28+vec2(drift,drift*.31);
            float density=cloudDensity(p,level);
            if(density<.012) continue;
            float toSun=cloudDensity(p+lift,min(1.,level+.22))*.75+cloudDensity(p+lift*2.4,min(1.,level+.5))*.5;
            float light=exp(-toSun*mix(2.1,1.2,veil))*(.62+.38*level);
            vec3 tone=mix(cloudShade,cloudLit,clamp(light*1.18,0.,1.));
            // Forward scattering leaves a bright rim around the sun.
            tone+=sunColour*(.75*exp(-angle*10.))*(1.-density)*clear;
            float alpha=1.-exp(-density*11./float(CLOUD_STEPS));
            scattered+=through*alpha*tone;
            through*=1.-alpha;
            if(through<.02) break;
          }
        }
        float horizonFade=smoothstep(.012,.17,d.y);
        vec3 haloed=base+aureole*mix(1.,through,horizonFade)*clear;
        haloed+=sunColour*46.*(1.-smoothstep(.000028,.000062,angle))*pow(through,3.)*clear*(1.-dusk*.93);
        float cloud=(1.-through)*horizonFade;
        vec3 col=mix(haloed,scattered/max(.001,1.-through),cloud*.97);
        // Under a complete overcast the deck keeps soft, slow structure.
        float deck=billow(plane*.55+vec2(drift*.6,2.))-.5;
        col*=1.+veil*deck*.42*smoothstep(.02,.35,h);
        col+=flash*vec3(.62,.70,1.)*(.25+.75*billow(plane*.8+7.))*smoothstep(-.02,.25,d.y);
        // The haze over the ground is a layer some sixty metres deep, so level
        // rays pass through far more of it than steep ones.
        float murk=fogDensity*62./max(d.y,.012);
        col=mix(col,fogTone*(1.+flash*.8),1.-exp(-pow(murk,1.3)));
        gl_FragColor=vec4(max(col,0.),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    defines: { CLOUD_STEPS: 7 },
  });
  return new T.Mesh(new T.SphereGeometry(14500, 32, 16), mat);
}
