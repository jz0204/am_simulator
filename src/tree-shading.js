import * as T from "three";
import { breeze } from "./foliage.js";
import { lowFootprint, solidEdges } from "./materials.js";

// Leaf cards of the branching trees and the campus oaks. `scale` converts one
// metre into the units of the model; `fade` names the distance hand-over.
export function leafMaterial({ map, multisampled, scale = 1, radius = null, centre = "", vertexColors = false }) {
  const material = new T.MeshLambertMaterial({
    map,
    alphaTest: 0.40,
    alphaToCoverage: multisampled,
    vertexColors,
    side: T.DoubleSide,
  });
  solidEdges(material);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = breeze;
    shader.uniforms.lowFootprint = lowFootprint;
    shader.vertexShader = `attribute vec2 spray;varying vec2 vSpray;uniform vec2 breeze;
${shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vSpray=spray;
      {
        #ifdef USE_INSTANCING
          vec3 foot=(modelMatrix*instanceMatrix[3]).xyz;
        #else
          vec3 foot=modelMatrix[3].xyz;
        #endif
        // A slow lean of the whole crown and a quick flutter of each spray.
        float gust=sin(breeze.x*.83+foot.x*.061+foot.z*.043)*.62+sin(breeze.x*1.71+foot.x*.12)*.38;
        float phase=spray.x*41.+dot(position,vec3(3.1,2.3,2.7))*${(1 / scale).toFixed(4)};
        transformed.xz+=vec2(.84,.54)*gust*breeze.y*spray.y*${(0.075 * scale).toFixed(5)};
        transformed+=normal*sin(breeze.x*3.3+phase)*breeze.y*(.3+.7*spray.y)*${(0.028 * scale).toFixed(5)};
      }`)}`;
    shader.fragmentShader = `#define SNOW_HOLD (.16+.62*smoothstep(.45,.95,vSpray.y))
varying vec2 vSpray;uniform float lowFootprint;
${shader.fragmentShader
      .replace("#include <map_fragment>", `
      vec2 grainX=dFdx(vMapUv),grainY=dFdy(vMapUv);
      vec4 sampledDiffuseColor=texture2D(map,vMapUv,-.35+lowFootprint*.6);
      diffuseColor*=sampledDiffuseColor;
      // Keep the crown as dense in the distance as it is up close.
      float shrink=.5*log2(max(max(dot(grainX,grainX),dot(grainY,grainY)),1e-12))+log2(float(textureSize(map,0).x));
      diffuseColor.a*=1.+.17*clamp(shrink,0.,6.);
      // A card seen edge-on would read as a green streak.
      vec3 cardNormal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      diffuseColor.a*=smoothstep(.10,.44,abs(dot(cardNormal,normalize(vViewPosition))));`)
      // Both sides of a card use the lighting normal of the leaf mass.
      .replace("#include <normal_fragment_begin>", T.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""))}`;
    leafLight(shader, "1.", "vSpray.y");
    if (radius) nearFade(shader, radius, centre, "vSpray.x*.94+.03");
  };
  return material;
}

// Sunlight on a leaf mass: soft wrap, light passing through the outer leaves,
// a waxy sheen, and less sky deep between the masses.
export function leafLight(shader, leaf, open) {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <aomap_fragment>",
    `#if NUM_DIR_LIGHTS > 0
    {
      float leaf=${leaf},open=${open};
      vec3 towardsSun=directionalLights[0].direction,towardsEye=normalize(vViewPosition);
      float facing=dot(normal,towardsSun);
      float behind=pow(clamp(dot(-towardsSun,towardsEye),0.,1.),3.);
      float through=(.10+.62*behind)*smoothstep(-.95,.35,facing)*open*open;
      float wrap=max(0.,(facing+.32)/1.32)-max(0.,facing);
      reflectedLight.directDiffuse*=mix(1.,.38+.62*open,leaf);
      reflectedLight.directDiffuse+=leaf*directLight.color*RECIPROCAL_PI*diffuseColor.rgb*(vec3(1.35,1.50,.45)*through+wrap*.75*open);
      float sheen=pow(clamp(dot(normal,normalize(towardsSun+towardsEye)),0.,1.),9.);
      reflectedLight.directDiffuse+=leaf*directLight.color*sheen*.0075*open*smoothstep(.02,.16,diffuseColor.g);
      reflectedLight.indirectDiffuse*=mix(1.,.10+.90*open,leaf);
      // Neighbouring leaves pass green light on to each other.
      reflectedLight.indirectDiffuse*=mix(vec3(1.),vec3(.97,1.10,.80),leaf*(1.-open));
    }
    #endif
    #include <aomap_fragment>`,
  );
}

// The branching trees give way to their distant views over eighteen metres.
// The distant view fills in behind, then the sprays drop out one at a time.
export function nearFade(shader, radius, centre, share) {
  fadeDistance(shader, radius, centre);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <alphatest_fragment>",
    `#include <alphatest_fragment>
    if (min(1.,treeDetail*1.35)<=${share}) discard;`,
  );
}
export function farFade(shader, radius, centre) {
  fadeDistance(shader, radius, centre);
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <alphatest_fragment>",
    `diffuseColor.a*=1.-smoothstep(.62,1.,treeDetail);
    #include <alphatest_fragment>`,
  );
}
function fadeDistance(shader, radius, centre) {
  shader.uniforms.treeRange = radius;
  shader.vertexShader =
    "uniform float treeRange; varying float treeDetail;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
    treeDetail=1.-smoothstep(treeRange-18.,treeRange,distance(cameraPosition,${centre}));`,
    );
  shader.fragmentShader = "varying float treeDetail;\n" + shader.fragmentShader;
}

// Small differences between neighbouring trees: older leaves, fresh growth.
export function treeTint(x, z, color = new T.Color()) {
  const part = (a, b) => {
    const n = Math.sin(x * a + z * b) * 4375.3;
    return n - Math.floor(n);
  };
  const light = 0.66 + 0.24 * part(1.31, 0.79), warm = part(0.73, 1.87) - 0.5;
  return color.setRGB(light * (1 + 0.15 * warm), light, light * (1 - 0.20 * warm));
}
