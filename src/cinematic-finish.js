import * as T from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { filmResponse } from "./atmosphere.js";

const vertexShader = `varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function pass(uniforms, fragmentShader, defines = {}) {
  return new T.ShaderMaterial({
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    vertexShader, fragmentShader, defines,
    depthTest: false, depthWrite: false, toneMapped: false, blending: T.NoBlending,
  });
}
const white = new T.Color(1, 1, 1);
const viewSpace = `
  uniform sampler2D depthMap;uniform mat4 unproject;uniform vec2 texel;
  vec3 viewAt(vec2 p){vec4 v=unproject*vec4(vec3(p,texture2D(depthMap,p).r)*2.-1.,1.);return v.xyz/v.w;}
`;

// High dynamic range finish for capable devices: ambient occlusion and contact
// shadows from the depth buffer, sunlit haze between the trees, reflections in
// standing water, bloom, and the film response.
export class CinematicFinish {
  static supported(renderer) {
    return renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
  }
  constructor() {
    this.size = new T.Vector2();
    this.sun = new T.Vector3();
    this.quad = new FullScreenQuad();
    this.occlusion = pass({
      depthMap: null, unproject: new T.Matrix4(), project: new T.Matrix4(), texel: new T.Vector2(), focal: 1, reach: 1,
      sunView: new T.Vector3(0, 1, 0), shafts: 0,
    }, `
      varying vec2 at;uniform float focal,reach,shafts;uniform vec3 sunView;uniform mat4 project;${viewSpace}
      float noise(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
      // How much of the line towards the sun crosses open sky.
      float openSky(){
        if(shafts<.001||sunView.z>-.02) return 0.;
        vec4 c=project*vec4(sunView*100.,1.);
        vec2 to=c.xy/c.w*.5+.5-at;
        to*=min(1.,.55/max(length(to),.001));
        float sum=0.,start=noise(gl_FragCoord.xy+17.);
        for(int i=0;i<14;i++){
          vec2 q=at+to*(float(i)+start)/14.;
          if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) {sum+=.4;continue;}
          sum+=step(.99999,texture2D(depthMap,q).r);
        }
        return sum/14.;
      }
      void main(){
        vec3 p=viewAt(at);
        float far=-p.z;
        float light=openSky();
        if(far>1500.){gl_FragColor=vec4(1.,1.,light,1.);return;}
        // Differences on the shallower side keep normals clean at silhouettes.
        vec3 l=p-viewAt(at-vec2(texel.x,0.)),r=viewAt(at+vec2(texel.x,0.))-p;
        vec3 b=p-viewAt(at-vec2(0.,texel.y)),t=viewAt(at+vec2(0.,texel.y))-p;
        vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
        float radius=mix(2.7,16.,smoothstep(35.,420.,far))*reach;
        float span=clamp(focal*radius/far,texel.y*5.,.22);
        float jitter=noise(gl_FragCoord.xy),turn=6.2831853*jitter;
        float sum=0.;
        for(int i=0;i<TAPS;i++){
          float k=(float(i)+.5)/float(TAPS),a=turn+k*26.7;
          k*=sqrt(k);
          vec2 q=at+vec2(cos(a)*texel.x/texel.y,sin(a))*span*k;
          if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) continue;
          vec3 v=viewAt(q)-p;
          float d2=dot(v,v);
          float fall=max(0.,1.-d2/(radius*radius*1.2));
          sum+=fall*max(0.,dot(v,n)-.012-far*.0011)/sqrt(d2+.0004);
        }
        float ao=clamp(1.-1.75*sum/float(TAPS),0.,1.);
        // Small things meet the ground: a short march towards the sun.
        float contact=1.;
        if(far<90.&&dot(n,sunView)>.05){
          float reachOut=.16+far*.017,hold=.05+far*.006;
          vec3 from=p+n*(.012+far*.0016);
          for(int i=0;i<10;i++){
            float t=(float(i)+jitter)/10.;
            vec3 q=from+sunView*reachOut*t*t;
            vec4 c=project*vec4(q,1.);
            vec2 s=c.xy/c.w*.5+.5;
            if(s.x<0.||s.y<0.||s.x>1.||s.y>1.) break;
            float gap=viewAt(s).z-q.z;
            if(gap>.004+far*.0007&&gap<hold+reachOut*.5){contact=smoothstep(.55,1.,t);break;}
          }
          contact=mix(contact,1.,smoothstep(45.,90.,far));
        }
        gl_FragColor=vec4(mix(ao,1.,smoothstep(900.,1500.,far)),contact,light,1.);
      }`, { TAPS: 16 });
    this.smooth = pass({ image: null, depthMap: null, unproject: new T.Matrix4(), texel: new T.Vector2(), axis: new T.Vector2() }, `
      varying vec2 at;uniform sampler2D image;uniform vec2 axis;${viewSpace}
      void main(){
        float z=viewAt(at).z,weight=1.;vec3 sum=texture2D(image,at).rgb;
        for(int i=-3;i<=3;i++){
          if(i==0) continue;
          vec2 q=at+axis*float(i);
          float w=exp(-float(i*i)*.12)*exp(-abs(viewAt(q).z-z)*28./(1.-z));
          sum+=texture2D(image,q).rgb*w;weight+=w;
        }
        gl_FragColor=vec4(sum/weight,1.);
      }`);
    this.shrink = pass({ image: null, texel: new T.Vector2(), first: 0 }, `
      varying vec2 at;uniform sampler2D image;uniform vec2 texel;uniform float first;
      vec3 tap(vec2 o){
        vec3 c=min(texture2D(image,at+o*texel).rgb,vec3(24.));
        // Only light well above a sunlit wall spills into the lens.
        if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.95,2.6,l)/(1.+.14*l);}
        return c;
      }
      void main(){
        vec3 c=tap(vec2(0.))*4.+tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.));
        gl_FragColor=vec4(c/8.,1.);
      }`);
    this.grow = pass({ image: null, wider: null, texel: new T.Vector2() }, `
      varying vec2 at;uniform sampler2D image,wider;uniform vec2 texel;
      void main(){
        vec3 c=texture2D(wider,at+vec2(-1.,0.)*texel).rgb+texture2D(wider,at+vec2(1.,0.)*texel).rgb
              +texture2D(wider,at+vec2(0.,-1.)*texel).rgb+texture2D(wider,at+vec2(0.,1.)*texel).rgb
              +2.*(texture2D(wider,at+vec2(-.5,.5)*texel).rgb+texture2D(wider,at+vec2(.5,.5)*texel).rgb
              +texture2D(wider,at+vec2(-.5,-.5)*texel).rgb+texture2D(wider,at+vec2(.5,-.5)*texel).rgb);
        gl_FragColor=vec4(texture2D(image,at).rgb*.55+c/12.*.75,1.);
      }`);
    this.compose = pass({
      image: null, shade: null, bloom: null, depthMap: null, unproject: new T.Matrix4(), project: new T.Matrix4(),
      worldFromView: new T.Matrix4(), texel: new T.Vector2(), exposure: 1, glare: 0.1, fogDensity: 0, wet: 0, rain: 0, time: 0,
      horizon: new T.Color(), zenith: new T.Color(), veil: 0, lift: 0, sunView: new T.Vector3(0, 1, 0), sunlight: new T.Color(), shafts: 0, crisp: 0.32,
    }, `
      varying vec2 at;
      uniform sampler2D image,shade,bloom;uniform mat4 project,worldFromView;
      uniform float exposure,glare,fogDensity,wet,rain,time,veil,lift,shafts,crisp;uniform vec3 horizon,zenith,sunView,sunlight;
      ${viewSpace}${filmResponse}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec2 drops(vec2 p){
        // Expanding rings where individual raindrops land.
        vec2 slope=vec2(0.);
        for(int k=0;k<2;k++){
          vec2 cell=floor(p),f=fract(p)-.5;
          float seed=hash(cell+float(k)*19.),phase=fract(time*1.35+seed);
          vec2 to=f-(vec2(hash(cell+3.),hash(cell+7.))-.5)*.5;
          float r=length(to);
          slope+=to/max(r,.01)*sin((r-phase*.48)*46.)*exp(-abs(r-phase*.48)*15.)*(1.-phase);
          p=p*1.7+5.3;
        }
        return slope;
      }
      void main(){
        vec4 source=texture2D(image,at);
        vec3 colour=source.rgb;
        // Recover the fine contrast that filtering takes from distant detail.
        vec3 low=vec3(1e3),high=vec3(0.),around=vec3(0.);
        for(int i=0;i<4;i++){
          vec2 o=i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i)*2.-5.);
          vec3 c=texture2D(image,at+o*texel).rgb;
          low=min(low,c);high=max(high,c);around+=c*.25;
        }
        vec3 mine=colour/(1.+colour),theirs=around/(1.+around);
        mine=clamp(mine+(mine-theirs)*crisp,min(low,colour)/(1.+min(low,colour)),max(high,colour)/(1.+max(high,colour)));
        colour=mine/max(vec3(.001),1.-mine);
        vec3 p=viewAt(at);
        float far=-p.z,clearAir=exp(-fogDensity*fogDensity*far*far);
        // Ground materials leave a low alpha where rainwater is standing.
        float pool=wet>.001?clamp((1.-source.a)/.30,0.,1.):0.;
        if(pool>.004 && far<420.){
          vec3 world=(worldFromView*vec4(p,1.)).xyz;
          vec2 ripple=rain*drops(world.xz*3.1)*.050*(1.-smoothstep(8.,34.,far))
            +.006*vec2(sin(world.x*2.3+time*1.4+world.z),cos(world.z*2.1-time*1.2));
          vec3 n=normalize((vec4(normalize(vec3(ripple.x,1.,ripple.y)),0.)*worldFromView).xyz);
          vec3 eye=normalize(p),ray=reflect(eye,n);
          vec3 up=normalize((worldFromView*vec4(ray,0.)).xyz);
          vec3 seen=mix(horizon,zenith,1.-exp(-max(up.y,0.)*2.4));
          float stride=.35+far*.03,travel=stride*(.4+.6*hash(gl_FragCoord.xy)),hit=0.;
          vec2 found=vec2(0.);
          for(int i=0;i<26;i++){
            vec3 q=p+ray*travel;
            vec4 c=project*vec4(q,1.);
            vec2 s=c.xy/c.w*.5+.5;
            if(c.w<=0.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) break;
            float gap=viewAt(s).z-q.z;
            if(gap>0.&&gap<stride*2.4+.35){found=s;hit=1.;break;}
            stride*=1.17;travel+=stride;
          }
          if(hit>0.){
            vec2 border=smoothstep(vec2(0.),vec2(.09),found)*smoothstep(vec2(0.),vec2(.07),1.-found);
            seen=mix(seen,min(texture2D(image,found).rgb,vec3(6.)),border.x*border.y);
          }
          float fresnel=.035+.965*pow(1.-clamp(-dot(eye,n),0.,1.),4.2);
          colour=mix(colour,seen,pool*clamp(fresnel*1.25,0.,.92)*clearAir);
        }
        vec3 shadeAt=texture2D(shade,at).rgb;
        float ao=shadeAt.r;
        float lit=smoothstep(.25,1.20,dot(colour,vec3(.3,.59,.11))*exposure);
        // Light reflected between nearby surfaces keeps some of their colour.
        vec3 tint=clamp(colour/max(.02,max(colour.r,max(colour.g,colour.b)))*.62,vec3(.08),vec3(.62));
        vec3 a=2.0404*tint-.3324,b=-4.7951*tint+.6417,d=2.7552*tint+.6903;
        vec3 dimmed=max(vec3(ao),((ao*a+b)*ao+d)*ao);
        colour*=mix(vec3(1.),dimmed,clearAir*mix(1.,.50,lit));
        colour*=1.-(1.-shadeAt.g)*.52*lit*clearAir*(1.-veil);
        vec3 look=normalize(p);
        float ahead=max(0.,dot(look,sunView));
        colour+=sunlight*shafts*shadeAt.b*(.30*pow(ahead,5.)+.55*pow(ahead,24.))*(1.-exp(-far*.012));
        colour+=texture2D(bloom,at).rgb*glare;
        vec2 lens=at-.5;
        colour*=1.-.34*dot(lens,lens);
        colour=filmResponse(colour*exposure+lift);
        colour=mix(colour*12.92,1.055*pow(max(colour,vec3(.0031308)),vec3(1./2.4))-.055,step(vec3(.0031308),colour));
        colour+=(hash(gl_FragCoord.xy+fract(time)*61.)-.5)/210.;
        gl_FragColor=vec4(colour,1.);
      }`);
  }
  target(width, height, options = {}) {
    return new T.WebGLRenderTarget(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)), {
      type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, ...options,
    });
  }
  resize(width, height, samples) {
    this.release();
    const depthTexture = new T.DepthTexture(width, height, T.UnsignedIntType);
    this.scene = this.target(width, height, { depthBuffer: true, depthTexture, samples });
    this.scene.texture.name = "campus scene";
    this.shades = [0, 1].map(() => this.target(width / 2, height / 2, { type: T.UnsignedByteType }));
    this.levels = [];
    this.spread = [];
    for (let i = 1; i <= 5; i++) {
      this.levels.push(this.target(width / 2 ** i, height / 2 ** i));
      if (i < 5) this.spread.push(this.target(width / 2 ** i, height / 2 ** i));
    }
    this.width = width;
    this.height = height;
    this.samples = samples;
  }
  draw(renderer, material, target) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }
  render(renderer, scene, camera, { sky, quality, reach = 1, glare = 0.085, time = 0, shafts = 0, sunlight = white }) {
    renderer.getDrawingBufferSize(this.size);
    const { x, y } = this.size, samples = Math.min(4, renderer.capabilities.maxSamples || 0);
    if (this.width !== x || this.height !== y || this.samples !== samples) this.resize(x, y, samples);
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try {
      const depth = this.scene.depthTexture, inverse = camera.projectionMatrixInverse;
      const { occlusion, smooth, shrink, grow, compose } = this;
      occlusion.uniforms.depthMap.value = smooth.uniforms.depthMap.value = compose.uniforms.depthMap.value = depth;
      for (const m of [occlusion, smooth, compose]) {
        m.uniforms.unproject.value.copy(inverse);
        m.uniforms.project?.value.copy(camera.projectionMatrix);
        m.uniforms.texel.value.set(1 / x, 1 / y);
      }
      occlusion.uniforms.focal.value = camera.projectionMatrix.elements[5] * 0.5;
      occlusion.uniforms.reach.value = reach;
      this.sun.copy(sky.solar.value).transformDirection(camera.matrixWorldInverse);
      for (const m of [occlusion, compose]) {
        m.uniforms.sunView.value.copy(this.sun);
        m.uniforms.shafts.value = shafts;
      }
      compose.uniforms.sunlight.value.copy(sunlight);
      const taps = quality === "ultra" ? 26 : 16;
      if (occlusion.defines.TAPS !== taps) {
        occlusion.defines.TAPS = taps;
        occlusion.needsUpdate = true;
      }
      this.draw(renderer, occlusion, this.shades[0]);
      for (const [from, to, dx, dy] of [[0, 1, 2 / x, 0], [1, 0, 0, 2 / y]]) {
        smooth.uniforms.image.value = this.shades[from].texture;
        smooth.uniforms.axis.value.set(dx, dy);
        this.draw(renderer, smooth, this.shades[to]);
      }
      let source = this.scene;
      this.levels.forEach((level, i) => {
        shrink.uniforms.image.value = source.texture;
        shrink.uniforms.texel.value.set(1 / source.width, 1 / source.height);
        shrink.uniforms.first.value = i ? 0 : 1;
        this.draw(renderer, shrink, level);
        source = level;
      });
      for (let i = this.spread.length - 1; i >= 0; i--) {
        grow.uniforms.image.value = this.levels[i].texture;
        grow.uniforms.wider.value = source.texture;
        grow.uniforms.texel.value.set(1 / source.width, 1 / source.height);
        this.draw(renderer, grow, this.spread[i]);
        source = this.spread[i];
      }
      const u = compose.uniforms;
      u.image.value = this.scene.texture;
      u.shade.value = this.shades[0].texture;
      u.bloom.value = source.texture;
      u.worldFromView.value.copy(camera.matrixWorld);
      u.exposure.value = renderer.toneMappingExposure;
      u.glare.value = glare;
      u.fogDensity.value = scene.fog?.density ?? 0;
      u.time.value = time;
      for (const name of ["wet", "rain", "veil"]) u[name].value = sky[name].value;
      u.horizon.value.copy(sky.horizon.value);
      u.zenith.value.copy(sky.zenith.value);
      this.draw(renderer, compose, null);
    } finally {
      renderer.setRenderTarget(null);
      renderer.autoClear = auto;
    }
  }
  release() {
    for (const t of [this.scene, ...(this.shades || []), ...(this.levels || []), ...(this.spread || [])]) t?.dispose();
    this.scene?.depthTexture?.dispose();
    this.scene = null;
  }
  dispose() {
    this.release();
    for (const m of [this.occlusion, this.smooth, this.shrink, this.grow, this.compose]) m.dispose();
    this.quad.dispose();
  }
}
