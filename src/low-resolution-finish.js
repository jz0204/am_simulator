import { FramebufferTexture, LinearFilter, ShaderMaterial, Vector2 } from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// Work in display space after tone mapping. The map and HUD use their own
// canvases/DOM and never pass through this filter.
export class LowResolutionFinish {
  constructor() {
    this.size = new Vector2();
    this.material = new ShaderMaterial({
      uniforms: { frame: { value: null }, texel: { value: new Vector2() } },
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `varying vec2 screenUV;
        void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
        varying vec2 screenUV;
        uniform sampler2D frame;
        uniform vec2 texel;
        float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
        void main(){
          vec3 center=texture2D(frame,screenUV).rgb;
          vec3 nw=texture2D(frame,screenUV+texel*vec2(-1.,1.)).rgb;
          vec3 ne=texture2D(frame,screenUV+texel).rgb;
          vec3 sw=texture2D(frame,screenUV-texel).rgb;
          vec3 se=texture2D(frame,screenUV+texel*vec2(1.,-1.)).rgb;
          vec4 y=vec4(luma(nw),luma(ne),luma(sw),luma(se));
          float yc=luma(center);
          float low=min(yc,min(min(y.x,y.y),min(y.z,y.w)));
          float high=max(yc,max(max(y.x,y.y),max(y.z,y.w)));
          float range=high-low;
          // Isolated details such as mullions and distant signs have no
          // consistent contour. Smoothing those removes their only dark pixel.
          vec2 tangent=vec2(-(y.x+y.y-y.z-y.w),y.y+y.w-y.x-y.z);
          float coherence=max(abs(tangent.x),abs(tangent.y))/max(.001,2.*range);
          if(range>max(.045,high*.10) && coherence>.32){
            tangent=clamp(tangent/(min(abs(tangent.x),abs(tangent.y))+.035),-2.,2.)*texel;
            vec3 along=.5*(texture2D(frame,screenUV+tangent*.32).rgb+
                           texture2D(frame,screenUV-tangent*.32).rgb);
            center=mix(center,along,.55*smoothstep(.32,.85,coherence));
          }
          float sharpen=clamp(.38*(yc-dot(y,vec4(.25))),-.035,.035);
          float filtered=luma(center);
          center+=clamp(sharpen,low-filtered,high-filtered);
          gl_FragColor=vec4(center,1.);
        }`,
    });
    this.quad = new FullScreenQuad(this.material);
  }
  render(renderer) {
    renderer.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    if (!this.texture || this.texture.image.width !== x || this.texture.image.height !== y) {
      this.texture?.dispose();
      this.texture = new FramebufferTexture(x, y);
      this.texture.minFilter = this.texture.magFilter = LinearFilter;
      this.material.uniforms.frame.value = this.texture;
      this.material.uniforms.texel.value.set(1 / x, 1 / y);
    }
    renderer.copyFramebufferToTexture(this.texture);
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = clear;
    }
  }
  dispose() {
    this.texture?.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}
