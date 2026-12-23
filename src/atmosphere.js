import * as T from "three";

// Scene-wide shading rules, applied once to Three's shared shader chunks so
// every lit material on campus follows them without its own copy.
//
// The campus scene has two directional lights. The first is the sun. The
// second never lights anything: its shadow map is the wide outer cascade, and
// its colour carries the weather to every lit shader as (wetness, snow, haze).
const chunk = T.ShaderChunk;

chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(
  /DirectionalLight directionalLight;[\s\S]*?#pragma unroll_loop_end/,
  `DirectionalLight directionalLight = directionalLights[0];
  getDirectionalLightInfo( directionalLight, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if ( receiveShadow ) {
      DirectionalLightShadow nearShadow = directionalLightShadows[0];
      float sunlit = getShadow( directionalShadowMap[0], nearShadow.shadowMapSize, nearShadow.shadowIntensity, nearShadow.shadowBias, nearShadow.shadowRadius, vDirectionalShadowCoord[0] );
      #if NUM_DIR_LIGHT_SHADOWS > 1
        vec2 cascadeEdge = abs( vDirectionalShadowCoord[0].xy / vDirectionalShadowCoord[0].w - .5 ) * 2.;
        float outer = smoothstep( .86, .98, max( cascadeEdge.x, cascadeEdge.y ) );
        if ( outer > 0. ) {
          DirectionalLightShadow farShadow = directionalLightShadows[1];
          sunlit = mix( sunlit, getShadow( directionalShadowMap[1], farShadow.shadowMapSize, farShadow.shadowIntensity, farShadow.shadowBias, farShadow.shadowRadius, vDirectionalShadowCoord[1] ), outer );
        }
      #endif
      directLight.color *= sunlit;
    }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`,
);

// Rain darkens absorbent surfaces and snow settles on whatever faces the sky.
chunk.emissivemap_fragment += `
#if defined( RE_Direct ) && NUM_DIR_LIGHTS > 1 && ! defined( SHELTERED )
{
  vec3 weather = directionalLights[1].color;
  if ( weather.x + weather.y > .001 ) {
    float skyward = inverseTransformDirection( normal, viewMatrix ).y;
    diffuseColor.rgb *= 1. - weather.x * ( .20 + .16 * max( skyward, 0. ) );
    float settled = smoothstep( .80 - .62 * weather.y, 1.06 - .40 * weather.y, skyward ) * weather.y;
    #ifdef SNOW_HOLD
      settled *= SNOW_HOLD;
    #endif
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .80, .83, .88 ), settled * .94 );
  }
}
#endif
`;

// Three applies fog after tone mapping. Scattered light belongs to the scene,
// so mix it in first and brighten it towards the sun.
chunk.fog_fragment = "";
chunk.tonemapping_fragment = `
#ifdef USE_FOG
{
  float haze = 1. - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  vec3 airlight = fogColor;
  #if defined( RE_Direct ) && NUM_DIR_LIGHTS > 1
    float sunward = max( dot( normalize( - vViewPosition ), directionalLights[0].direction ), 0. );
    airlight += directionalLights[0].color * directionalLights[1].color.z * ( .035 * sunward * sunward + .11 * pow( sunward, 9. ) );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, airlight, haze );
}
#endif
` + chunk.tonemapping_fragment;

// A film-like response based on the AgX curve, with a gentle contrast grade.
// The same function finishes the direct and the post-processed renderers.
export const filmResponse = `
vec3 filmResponse( vec3 color ) {
  const mat3 inset = mat3( .856627153315983, .137318972929847, .11189821299995, .0951212405381588, .761241990602591, .0767994186031903, .0482516061458583, .101439036467562, .811302368396859 );
  const mat3 outset = mat3( 1.1271005818144368, -.1413297634984383, -.14132976349843826, -.11060664309660323, 1.157823702216272, -.11060664309660294, -.016493938717834573, -.016493938717834257, 1.2519364065950405 );
  const mat3 to2020 = mat3( .6274, .0691, .0164, .3293, .9195, .0880, .0433, .0113, .8956 );
  const mat3 from2020 = mat3( 1.6605, -.1246, -.0182, -.5876, 1.1329, -.1006, -.0728, -.0083, 1.1187 );
  color = inset * ( to2020 * color );
  color = clamp( ( log2( max( color, 1e-10 ) ) + 12.47393 ) / 16.5, 0., 1. );
  vec3 x2 = color * color, x4 = x2 * x2;
  color = 15.5 * x4 * x2 - 40.14 * x4 * color + 31.96 * x4 - 6.868 * x2 * color + .4298 * x2 + .1191 * color - .00232;
  color = pow( max( color, 0. ), vec3( 1.33 ) );
  color = mix( vec3( dot( color, vec3( .2126, .7152, .0722 ) ) ), color, 1.27 );
  color = pow( max( outset * color, 0. ), vec3( 2.2 ) );
  return clamp( from2020 * color, 0., 1. );
}
`;
chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(
  "vec3 CustomToneMapping( vec3 color ) { return color; }",
  filmResponse + "vec3 CustomToneMapping( vec3 color ) { return filmResponse( color * toneMappingExposure ); }",
);
export const toneMapping = T.CustomToneMapping;
