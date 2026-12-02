import * as T from "three";

export const skies = {
  Afternoon: {
    sky: "#4589bd",
    horizon: "#d5e3e9",
    fog: "#d5e3e9",
    skyLight: "#dce8ff",
    sun: "#ffe5bf",
    ground: "#c3b49d",
    dir: [-0.8, 0.9, 0.39],
    strength: 2.04,
    ambient: 1.64,
    exposure: 1.04,
    twilight: 0,
    haze: 0.21,
  },
  "Golden hour": {
    sky: "#657eb9",
    horizon: "#ffd0ae",
    fog: "#eacbbb",
    skyLight: "#d8dafa",
    sun: "#ffc694",
    ground: "#938979",
    dir: [-0.91, 0.42, 0.41],
    strength: 2.58,
    ambient: 1.39,
    exposure: 1.07,
    twilight: 0,
    haze: 0.72,
  },
  "Blue hour": {
    sky: "#354975",
    horizon: "#c1a2b8",
    fog: "#b4a0b4",
    skyLight: "#c4d1f3",
    sun: "#e8af91",
    ground: "#666579",
    dir: [-0.91, 0.135, 0.36],
    strength: 0.63,
    ambient: 0.88,
    exposure: 0.95,
    twilight: 1,
    haze: 0.87,
  },
};
export function campusSky() {
  const uniforms = {
    zenith: { value: new T.Color() },
    horizon: { value: new T.Color() },
    solar: { value: new T.Vector3() },
    dusk: { value: 0 },
    haze: { value: 0 },
    time: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform vec3 zenith,horizon,solar;uniform float dusk,haze,time;varying vec3 ray;
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      float clouds(vec2 p){
        mat2 turn=mat2(.83,.55,-.55,.83);
        float n=.54*noise(p);p=turn*p*2.08+18.8;
        n+=.26*noise(p);p=turn*p*2.1+31.9;
        n+=.13*noise(p);return n+.07*noise(p*2.16);
      }
      void main(){
        vec3 d=normalize(ray);float h=max(d.y,0.),mu=clamp(dot(d,solar),-1.,1.);
        float sunward=pow(max(0.,dot(normalize(d.xz+vec2(.00001)),normalize(solar.xz))),3.2);
        vec3 base=mix(horizon,zenith,pow(h,.59));
        float sunset=smoothstep(.3,.8,haze);
        float belt=exp(-pow((h-.105)/.115,2.));
        base+=vec3(.22,.081,.028)*sunward*exp(-h*5.)*haze;
        base=mix(base,vec3(.68,.40,.55),.18*belt*(1.-sunward)*sunset);

        // A high cirrus veil and a lower bank travel at different apparent speeds.
        vec2 skyUV=d.xz/(.16+h);
        vec2 drift=vec2(time*.0016,time*.00045);
        vec2 veilUV=skyUV*vec2(1.2,4.8)+vec2(-3.8,1.3)+drift*.45;
        veilUV.y+=.74*sin(veilUV.x*1.7)+noise(veilUV*.58);
        float veil=smoothstep(.47,.78,clouds(veilUV))*smoothstep(.02,.23,h);
        base=mix(base,mix(vec3(.94,.95,1.),vec3(.52,.43,.59),sunset),veil*.32);

        vec2 p=skyUV*vec2(1.82,2.12)+vec2(3.2,-2.3)+drift;
        vec2 warp=vec2(noise(p*.48),noise(p*.48+15.));
        p+=.87*(warp-.5);
        float n=clouds(p);
        float sunSample=clouds(p+solar.xz*.24);
        float density=smoothstep(.43,.73,n);
        float cloud=density*smoothstep(.007,.125,h);
        float crest=clamp(.58+3.6*(n-sunSample)+.23*sunward,0.,1.);
        vec3 underside=mix(vec3(.52,.65,.78),vec3(.43,.33,.46),sunset);
        vec3 lit=mix(vec3(1.16,1.15,1.12),vec3(1.48,.89,.63),sunset);
        underside=mix(underside,vec3(.19,.19,.34),dusk*.70);
        lit=mix(lit,vec3(.79,.50,.63),dusk*.76);
        float angle=max(0.,1.-mu);
        vec3 silver=vec3(.38,.27,.18)*sunward*(1.-density)*exp(-angle*3.);
        vec3 col=mix(base,mix(underside,lit,crest)+silver,cloud*.84);
        float transmission=1.-cloud*.80;
        col+=mix(vec3(1.09,.64,.35),vec3(.49,.22,.16),dusk)*exp(-angle*24.)*transmission;
        col+=vec3(1.34,.96,.64)*exp(-angle*460.)*transmission*(1.-dusk*.85);
        col+=vec3(5.5,4.4,3.2)*(1.-smoothstep(.000031,.000085,angle))*transmission*(1.-dusk);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(new T.SphereGeometry(14500, 32, 16), mat);
}
