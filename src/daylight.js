import * as T from "three";

export const skies = {
  Afternoon: {
    sky: "#438bb9",
    horizon: "#cfdfdc",
    fog: "#cfdfdc",
    skyLight: "#d6e8ff",
    sun: "#ffe5bf",
    ground: "#c2af97",
    dir: [-0.8, 0.9, 0.39],
    strength: 2.24,
    ambient: 1.52,
    exposure: 1.04,
    twilight: 0,
    haze: 0.21,
  },
  "Golden hour": {
    sky: "#507fae",
    horizon: "#f2cba0",
    fog: "#eacba9",
    skyLight: "#cfddfa",
    sun: "#ffcd8c",
    ground: "#938979",
    dir: [-0.91, 0.42, 0.41],
    strength: 2.85,
    ambient: 1.21,
    exposure: 1.07,
    twilight: 0,
    haze: 0.72,
  },
  "Blue hour": {
    sky: "#273c69",
    horizon: "#a694a6",
    fog: "#a394a7",
    skyLight: "#b7c9f2",
    sun: "#e8af91",
    ground: "#666579",
    dir: [-0.91, 0.135, 0.36],
    strength: 0.63,
    ambient: 0.77,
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
        vec3 base=mix(horizon,zenith,pow(h,.48));
        base+=vec3(.26,.104,.024)*sunward*exp(-h*5.)*haze;
        vec2 p=d.xz/(.20+h)*vec2(1.18,2.82)+vec2(time*.0014,time*.00053);
        float n=clouds(p+vec2(2.8,-3.4)),rim=clouds(p+vec2(2.8,-3.4)+solar.xz*.14)-n;
        float cloud=smoothstep(.48,.70,n)*smoothstep(.008,.16,h);
        float light=clamp(.57+rim*4.+.22*sunward,0.,1.);
        vec3 cloudBase=mix(vec3(.48,.55,.65),vec3(.115,.142,.228),dusk);
        vec3 cloudTop=mix(vec3(1.06,1.04,.98),vec3(.47,.342,.385),dusk);
        vec3 col=mix(base,mix(cloudBase,cloudTop,light),cloud*mix(.37,.80,max(dusk,haze)));
        float angle=max(0.,1.-mu);
        col+=mix(vec3(1.25,.74,.39),vec3(.49,.22,.124),dusk)*exp(-angle*43.)*(1.-cloud*.72);
        col+=vec3(1.45,.94,.54)*exp(-angle*550.)*(1.-cloud*.85)*(1.-dusk*.86);
        col+=vec3(6.,4.7,3.2)*(1.-smoothstep(.000035,.000068,angle))*(1.-cloud*.93)*(1.-dusk);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(new T.SphereGeometry(14500, 32, 16), mat);
}
