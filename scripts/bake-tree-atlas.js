// Draws the distant views of the campus trees from their live meshes. Runs in a
// browser page served by Vite; bake-tree-atlas.py saves what it returns.
import * as T from "three";
import { shadeTree } from "../src/foliage.js";
import { configureSurfaces, facade, foliageTexture } from "../src/materials.js";

const cell = 256, over = 4;
const vertexShader = `attribute vec2 spray;varying vec2 at;varying vec3 mass,place;varying float open;
void main(){at=uv;mass=normal;open=spray.y;vec4 p=modelViewMatrix*vec4(position,1.);place=p.xyz;gl_Position=projectionMatrix*p;}`;
const paint = (map, leaf, shape) => new T.ShaderMaterial({
  uniforms: { map: { value: map } }, side: T.DoubleSide, vertexShader,
  fragmentShader: `varying vec2 at;varying vec3 mass,place;varying float open;uniform sampler2D map;
    void main(){
      vec2 a=dFdx(at),b=dFdy(at);vec4 c=texture2D(map,at);
      ${leaf ? `float shrink=.5*log2(max(max(dot(a,a),dot(b,b)),1e-12))+log2(float(textureSize(map,0).x));
      float grazing=abs(normalize(cross(dFdx(place),dFdy(place))).z);
      if(c.a*(1.+.17*clamp(shrink,0.,6.))*smoothstep(.10,.44,grazing)<.40) discard;` : ""}
      ${shape ? "gl_FragColor=vec4(normalize(mass)*(.25+.75*open)*.5+.5,1.);"
        : `gl_FragColor=linearToOutputTexel(vec4(c.rgb*${leaf ? "1." : "mix(.45,1.,open)"},1.));`}
    }`,
});

export async function bakeTreeAtlas() {
  const manager = new T.LoadingManager(), ready = new Promise((resolve) => { manager.onLoad = resolve; });
  configureSurfaces(new T.TextureLoader(manager), 4, "high", () => {}, {});
  const maps = [facade("oak").map, foliageTexture()];
  await ready;
  const renderer = new T.WebGLRenderer({ antialias: false, alpha: true, premultipliedAlpha: true });
  renderer.setClearColor(0, 0);
  const side = cell * over, target = new T.WebGLRenderTarget(side, side);
  target.texture.colorSpace = T.SRGBColorSpace;
  const raw = new Uint8Array(side * side * 4), sheets = [false, true].map(() => new Uint8ClampedArray(cell * 8 * cell * 4 * 4));
  for (let variant = 0; variant < 3; variant++) {
    const tree = shadeTree(variant);
    [false, true].forEach((shape, sheet) => {
      const scene = new T.Scene();
      scene.add(new T.Mesh(tree.wood, paint(maps[0], false, shape)), new T.Mesh(tree.leaves, paint(maps[1], true, shape)));
      for (let view = 0; view <= 8; view++) {
        const overhead = view === 8, height = overhead ? 1.14 : 1;
        const camera = new T.OrthographicCamera(-0.57, 0.57, height / 2, -height / 2, 0.01, 10);
        if (overhead) {
          camera.up.set(0, 0, -1);
          camera.position.set(0, 3, 0);
        } else {
          const angle = (view * Math.PI) / 4;
          camera.position.set(3 * Math.sin(angle), 0.5, 3 * Math.cos(angle));
        }
        camera.lookAt(0, 0.5, 0);
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, side, side, raw);
        const left = (overhead ? variant : view) * cell, top = (overhead ? 3 : variant) * cell;
        for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
          let r = 0, g = 0, b = 0, n = 0;
          for (let j = 0; j < over; j++) for (let i = 0; i < over; i++) {
            const k = 4 * ((side - 1 - (y * over + j)) * side + x * over + i);
            if (raw[k + 3]) { r += raw[k]; g += raw[k + 1]; b += raw[k + 2]; n++; }
          }
          if (n) sheets[sheet].set([r / n, g / n, b / n, (255 * n) / (over * over)], 4 * ((top + y) * cell * 8 + left + x));
        }
      }
    });
  }
  renderer.dispose();
  return { width: cell * 8, height: cell * 4, colour: sheets[0], shape: sheets[1] };
}
