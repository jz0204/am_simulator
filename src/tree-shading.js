import * as T from "three";

// Both representations use the same tree centre, screen-door pattern and
// distance interval. Opaque cutouts retain depth testing throughout the blend.
export function treeFade(shader, radius, centre, detailed) {
  shader.uniforms.treeRange = radius;
  shader.vertexShader =
    "uniform float treeRange; varying float treeDetail;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
    treeDetail=1.-smoothstep(treeRange-18.,treeRange,distance(cameraPosition,${centre}));`,
    );
  shader.fragmentShader =
    "varying float treeDetail;\n" +
    shader.fragmentShader.replace(
      "#include <alphatest_fragment>",
      `#include <alphatest_fragment>
    vec2 tile=mod(floor(gl_FragCoord.xy),4.);
    vec2 lo=mod(tile,2.),hi=floor(tile*.5);
    float threshold=(4.*(2.*lo.x+3.*lo.y-4.*lo.x*lo.y)+2.*hi.x+3.*hi.y-4.*hi.x*hi.y+.5)/16.;
    if (${detailed ? "treeDetail<=threshold" : "treeDetail>threshold"}) discard;`,
    );
}

export function crownShade(shader, foliage) {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <opaque_fragment>",
    `
    #if NUM_DIR_LIGHTS > 0
      float facing=dot(normal,directionalLights[0].direction);
      float sun=smoothstep(-.18,.72,facing);
      float halfTone=smoothstep(-.80,.05,facing);
      vec3 tone=mix(vec3(.59,.79,.93),vec3(.89,.99,.98),halfTone);
      tone=mix(tone,vec3(1.08,1.08,.96),sun);
      float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
      float through=smoothstep(.15,.9,dot(-directionalLights[0].direction,normalize(vViewPosition)));
      float leaf=${foliage};
      outgoingLight=mix(outgoingLight,outgoingLight*tone + diffuseColor.rgb*
        directionalLights[0].color*vec3(.27,.41,.13)*(.18+.82*rim)*through,leaf);
    #endif
    #include <opaque_fragment>`,
  );
}

export function treeTint(x, z, color = new T.Color()) {
  const n = Math.sin(x * 1.31 + z * 0.79) * 4375.3;
  const t = n - Math.floor(n);
  return color.setRGB(0.77 + 0.27 * t, 0.97 + 0.07 * t, 1.13 - 0.24 * t);
}
