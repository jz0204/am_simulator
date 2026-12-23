import * as T from "three";
import { asset } from "./assets.js";

export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function painted(width, height, draw, repeat = false) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = matchMedia("(pointer:coarse)").matches ? 4 : 8;
  if (repeat) texture.wrapS = texture.wrapT = T.RepeatWrapping;
  return texture;
}
// Soft cutout edges write a partial alpha, which the finishing pass would read
// as standing water. Adding it to the opaque background keeps the sum at one.
export function solidEdges(material) {
  material.blending = T.CustomBlending;
  material.blendSrc = T.OneFactor;
  material.blendDst = T.ZeroFactor;
  material.blendSrcAlpha = material.blendDstAlpha = T.OneFactor;
  return material;
}
const surfaces = new Map();
const wallReliefs = new Map();
export const lowFootprint = { value: 0 };
const nightRooms = { value: 0 };
function facadeRelief(style) {
  if (!wallReliefs.has(style))
    wallReliefs.set(style, textureFor(style + "-relief", false));
  return wallReliefs.get(style);
}
function roomMask(entry) {
  if (entry.bays) {
    entry.relief ??= facadeRelief(entry.style);
    entry.windowMap.value = entry.relief;
  }
}
export function setWindowLight(night) {
  nightRooms.value = night;
}
let surfaceLoader, surfaceAnisotropy, surfaceChanged, useRelief, skyUniforms;
export function configureSurfaces(
  loader,
  anisotropy,
  quality,
  invalidate,
  sky,
) {
  skyUniforms = sky;
  surfaceLoader = loader;
  surfaceAnisotropy = anisotropy;
  surfaceChanged = invalidate;
  compactLeaves = quality === "mobile" || quality === "balanced";
  setSurfaceQuality(quality);
}
function textureFor(name, isColor) {
  const texture = surfaceLoader.load(
    asset("/data/materials/" + name + ".webp"),
    surfaceChanged,
  );
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = surfaceAnisotropy;
  if (isColor) texture.colorSpace = T.SRGBColorSpace;
  return texture;
}
function applyRelief(entry) {
  if (useRelief && !entry.relief) entry.relief = facadeRelief(entry.style);
  const texture = useRelief ? entry.relief : null;
  if (entry.material.bumpMap === texture) return;
  entry.material.bumpMap = entry.material.specularMap = texture;
  entry.material.needsUpdate = true;
}
export function setSurfaceQuality(quality) {
  lowFootprint.value = quality === "mobile" ? 1 : 0;
  const detail = quality === "high" || quality === "ultra";
  if (detail && compactLeaves && leaves) {
    // Swap in the full leaf sheet once, when a compact start moves up.
    const sharp = textureFor("foliage", true);
    const wait = () => {
      if (!sharp.image) return setTimeout(wait, 100);
      leaves.dispose();
      leaves.source = sharp.source;
      leaves.needsUpdate = true;
      surfaceChanged();
    };
    wait();
  }
  if (detail) compactLeaves = false;
  if (detail === useRelief) return;
  useRelief = detail;
  surfaces.forEach(applyRelief);
}
let leaves, compactLeaves;
export function groundGrain() {
  return textureFor("ground-grain", false);
}
export function turfTexture() {
  return textureFor("turf-sprays", true);
}
export function foliageTexture() {
  return (leaves ??= textureFor(compactLeaves ? "foliage-small" : "foliage", true));
}
export function facadeStyle(building) {
  if (building.n === "Blocker Building") return "precast";
  return building.n === "Sterling C. Evans Library Annex"
    ? "library"
    : building.s;
}
let precast;
function precastPanels() {
  // Each repeat spans eleven metres and one floor of cast concrete.
  const map = painted(
    512,
    256,
    (ctx, w, h) => {
      const rng = random(318);
      for (let bay = 0; bay < 4; bay++) {
        const x = (bay * w) / 4,
          width = w / 4;
        const shade = Math.round(rng() * 6);
        ctx.fillStyle = `rgb(${198 + shade},${188 + shade},${166 + shade})`;
        ctx.fillRect(x, 0, width, h);
        const reveal = ctx.createLinearGradient(x, 0, x + 4, 0);
        reveal.addColorStop(0, "rgba(59,55,48,.40)");
        reveal.addColorStop(0.43, "rgba(59,55,48,.16)");
        reveal.addColorStop(1, "rgba(255,251,235,.18)");
        ctx.fillStyle = reveal;
        ctx.fillRect(x, 0, 4, h);
      }
      for (let i = 0; i < 17000; i++) {
        ctx.fillStyle = i % 2 ? "rgba(78,71,56,.09)" : "rgba(255,249,226,.15)";
        ctx.fillRect(rng() * w, rng() * h, 0.55 + rng() * 1.1, 0.75 + rng());
      }
      ctx.fillStyle = "rgba(80,69,54,.34)";
      ctx.fillRect(0, 0, w, 1.5);
    },
    true,
  );
  const material = new T.MeshLambertMaterial({ map, side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
       float base = 1. - smoothstep(.0, .48, vMapUv.y);
       diffuseColor.rgb *= mix(vec3(1.), vec3(.77, .80, .81), base);`,
    );
  };
  return material;
}
const streetStyles = new Set(["brick", "stone", "glass", "small", "garage"]);

export function facade(style) {
  return surfaceMaterial(style, false);
}

export function buildingFacade(style) {
  return surfaceMaterial(style, streetStyles.has(style));
}

function surfaceMaterial(style, street) {
  if (style === "precast") return (precast ??= precastPanels());
  const key = street ? "street-" + style : style;
  if (!surfaces.has(key)) {
    const bark = style === "oak";
    const material = new T.MeshPhongMaterial({
      map: textureFor(bark ? "oak-bark" : key, true),
      side: T.DoubleSide,
      shininess: bark ? 7 : 38,
      specular: bark ? 0x191b16 : 0x565855,
      bumpScale: bark ? 0.075 : 0.045,
    });
    const bays =
      style === "glass" || style === "library"
        ? 6
        : ["brick", "stone", "small"].includes(style)
          ? 4
          : 0;
    const entry = {
      style,
      material,
      relief: null,
      bays,
      windowMap: { value: null },
    };
    // Red holds displacement, green holds the glazing and polished-metal mask.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.lowFootprint = lowFootprint;
      shader.fragmentShader = "uniform float lowFootprint;\n" + shader.fragmentShader;
      if (street) {
        // Street maps have a ground floor below the typical upper floor. Keep
        // the original per-storey UVs for the relief, room lighting and glass.
        shader.vertexShader =
          "varying float elevationTone;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
           // All segments of an elevation share this foundation datum, even
           // when terrain subdivisions differ slightly in orientation.
           float datum = (modelMatrix * vec4(position, 1.)).y - uv.y * 3.8;
           elevationTone = fract(sin(floor(datum * 8. + .371) * 19.73) * 2893.1);`,
          );
        const mapSample = `
          vec2 storeyUv = vec2(vMapUv.x, .5 * (fract(max(0., vMapUv.y)) + step(1., vMapUv.y)));
          vec2 scale = vec2(1. + lowFootprint * smoothstep(.04,.35,fwidth(vMapUv.x)*${bays || 4}.), .5);
          vec4 sampledDiffuseColor = textureGrad(map, storeyUv, dFdx(vMapUv) * scale, dFdy(vMapUv) * scale);
          sampledDiffuseColor.rgb *= mix(vec3(.89,.84,.79), vec3(1.08,1.09,1.12), elevationTone);
        `;
        shader.fragmentShader =
          "varying float elevationTone;\n" +
          shader.fragmentShader.replace(
            "#include <map_fragment>",
            T.ShaderChunk.map_fragment.replace(
              "vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
              mapSample,
            ),
          );
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <specularmap_fragment>",
        T.ShaderChunk.specularmap_fragment.replace(
          "texelSpecular.r",
          "texelSpecular.g",
        ),
      );
      if (bays && !street) {
        // The handcrafted map has one repeated storey. Street maps already
        // contain their own ground-floor cladding and shaded plinth.
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          T.ShaderChunk.map_fragment.replace(
            "vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
            `vec2 facadeFilter = vec2(1. + lowFootprint * smoothstep(.04,.35,fwidth(vMapUv.x)*${bays}.), 1.);
             vec4 sampledDiffuseColor = textureGrad(map, vMapUv, dFdx(vMapUv)*facadeFilter, dFdy(vMapUv)*facadeFilter);`,
          ) + `
           float footing = 1.0 - smoothstep(-0.12, 1.05, vMapUv.y);
           diffuseColor.rgb *= mix(vec3(1.0), vec3(0.77, 0.81, 0.85), footing);`,
        );
      }
      if (bays) {
        shader.uniforms.nightRooms = nightRooms;
        shader.uniforms.roomMap = entry.windowMap;
        shader.uniforms.glassSky = skyUniforms.zenith;
        shader.uniforms.glassHorizon = skyUniforms.horizon;
        shader.uniforms.glassSun = skyUniforms.solar;
        shader.fragmentShader =
          "uniform float nightRooms;uniform sampler2D roomMap;uniform vec3 glassSky,glassHorizon,glassSun;\n" +
          shader.fragmentShader
            .replace(
              "#include <emissivemap_fragment>",
              `
          #include <emissivemap_fragment>
          float glazing=smoothstep(.39,.63,texture2D(roomMap,vMapUv).g);
          vec2 bay=vMapUv*vec2(${bays}.0,1.);
          vec2 pane=fract(bay);
          vec2 room=floor(bay);
          float seed=fract(sin(dot(room,vec2(41.73,19.17))${street ? "+elevationTone*7.21" : ""})*4387.917);
          // Average fine blind slats into a solid shade at street-view distances.
          float filterWidth=max(fwidth(bay.y),.001);
          float unresolved=lowFootprint*smoothstep(.06,.42,max(fwidth(bay.x),filterWidth));
          float shadeLevel=.83-.42*fract(seed*11.27);
          float blind=step(.57,seed)*smoothstep(shadeLevel-filterWidth,shadeLevel+filterWidth,pane.y);
          blind=mix(blind,.16,unresolved);
          if(nightRooms>.01 && glazing>.01){
            vec3 warm=mix(vec3(.89,.44,.135),vec3(.99,.78,.48),fract(seed*19.3));
            vec3 emission=warm*smoothstep(.48,.53,seed)*(.47+.68*seed);
            totalEmissiveRadiance+=mix(emission,vec3(.45,.29,.15),unresolved)*glazing*nightRooms*(1.-.54*blind);
          }
        `,
            )
            .replace(
              "#include <opaque_fragment>",
              `
          if(glazing>.001){
            vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            vec3 sky=mix(glassHorizon,glassSky,sqrt(clamp(reflected.y,0.,1.)));
            float treeline=.055+.029*sin(reflected.x*14.+reflected.z*8.)+.012*sin(reflected.z*29.);
            float glint=max(dot(glassSun,reflected),0.);
            sky+=vec3(.93,.65,.34)*pow(glint,32.)*(1.-nightRooms);
            vec3 outdoors=mix(vec3(.083,.119,.111),sky*.70,smoothstep(treeline-.085,treeline+.105,reflected.y));
            vec3 face=inverseTransformDirection(normal,viewMatrix);
            vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
            float facing=clamp(dot(eye,face),.16,1.);
            float tangentView=dot(eye,vec3(face.z,0.,-face.x));
            float wallEdge=${bays === 6 ? ".03" : ".185"};
            float innerEdge=min(pane.x-wallEdge,1.-wallEdge-pane.x);
            float reveal=smoothstep(0.,.105,innerEdge)*smoothstep(0.,.10,.87-pane.y);
            // Project the sightline behind the pane onto a recessed room.
            // At an oblique angle the viewer sees the jamb, ceiling or side
            // wall instead of the same painted rectangle in every window.
            float sill=${style === "library" ? ".383" : style === "glass" ? ".215" : ".285"};
            vec2 opening=clamp((pane-vec2(wallEdge,sill))/vec2(1.-2.*wallEdge,.872-sill),0.,1.);
            vec2 ray=-vec2(tangentView,eye.y*.82)/facing;
            vec2 reach=(mix(vec2(0.),vec2(1.),step(0.,ray))-opening)
                / (mix(vec2(-1.),vec2(1.),step(0.,ray))*max(abs(ray),vec2(.0001)));
            float depth=min(min(reach.x,reach.y),1.);
            vec2 interior=clamp(opening+depth*ray,0.,1.);
            vec3 wall=mix(vec3(.073,.077,.065),vec3(.15,.125,.097),seed);
            float endWall=smoothstep(.94,1.,depth);
            vec3 roomLight=mix(wall*mix(.63,.95,interior.y),wall*(.64+.46*interior.y),endWall);
            roomLight=mix(roomLight,vec3(.195,.189,.161),smoothstep(.96,1.,interior.y)*(1.-endWall)*.72);
            float roomDivider=1.-smoothstep(.012,.035,abs(interior.x-(.28+.48*fract(seed*8.1))));
            roomLight*=1.-.40*roomDivider*endWall*(1.-unresolved);
            reveal=mix(reveal,.68,unresolved);
            outgoingLight=mix(outgoingLight,roomLight,glazing*.64*(1.-.86*nightRooms));
            outgoingLight*=mix(1.,.67+.33*reveal,glazing);
            float slats=cos(pane.y*169.)*(1.-smoothstep(.009,.038,filterWidth));
            vec3 fabric=mix(vec3(.22,.205,.173),vec3(.37,.345,.291),seed)*(.92+.08*slats);
            outgoingLight=mix(outgoingLight,fabric,glazing*blind*(.72-.33*nightRooms));
            float fresnel=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.);
            outgoingLight=mix(outgoingLight,outdoors,glazing*(.24+.43*fresnel)*(1.-nightRooms*.91));
          }
          #include <opaque_fragment>
        `,
            );
      }
    };
    material.customProgramCacheKey = () => "campus-facade-" + key;
    roomMask(entry);
    surfaces.set(key, entry);
    applyRelief(entry);
  }
  return surfaces.get(key).material;
}
// Shared by the photo-based building models: what a pane shows of the sky
// and of the room behind it.
const paneShading = `
  uniform float nightRooms;
  uniform vec3 glassSky, glassHorizon, glassSun;
  float hash1(float p){return fract(sin(p*91.345+1.7)*4387.917);}
  vec3 litRoom(float seed){
    vec3 warm=mix(vec3(.89,.44,.135),vec3(.99,.78,.48),fract(seed*19.3));
    return warm*smoothstep(.50,.55,seed)*(.42+.62*seed);
  }
  vec3 windowPane(vec3 lit, vec3 tint, vec2 at, float seed, vec3 view, vec3 n, float unresolved){
    vec3 reflected=inverseTransformDirection(reflect(-view,n),viewMatrix);
    vec3 sky=mix(glassHorizon,glassSky,sqrt(clamp(reflected.y,0.,1.)));
    float treeline=.055+.029*sin(reflected.x*14.+reflected.z*8.)+.012*sin(reflected.z*29.);
    sky+=vec3(.93,.65,.34)*pow(max(dot(glassSun,reflected),0.),48.)*(1.-nightRooms);
    vec3 outdoors=mix(vec3(.066,.092,.080),sky*.74,smoothstep(treeline-.085,treeline+.105,reflected.y));
    vec3 face=inverseTransformDirection(n,viewMatrix), eye=inverseTransformDirection(view,viewMatrix);
    float facing=clamp(dot(eye,face),.16,1.);
    vec2 ray=-vec2(dot(eye,vec3(face.z,0.,-face.x)),eye.y*.82)/facing;
    vec2 reach=(step(0.,ray)-at)/(mix(vec2(-1.),vec2(1.),step(0.,ray))*max(abs(ray),vec2(.0001)));
    float depth=min(min(reach.x,reach.y),1.);
    vec2 interior=clamp(at+depth*ray,0.,1.);
    vec3 wall=mix(vec3(.060,.064,.056),vec3(.135,.113,.088),seed);
    float endWall=smoothstep(.94,1.,depth);
    vec3 room=mix(wall*mix(.6,.95,interior.y),wall*(.62+.46*interior.y),endWall);
    room=mix(room,vec3(.175,.170,.145),smoothstep(.96,1.,interior.y)*(1.-endWall)*.7);
    room=mix(room*(1.+.5*tint),litRoom(seed)*(.55+.45*interior.y)+room*.2,nightRooms);
    float shadeLevel=.86-.5*hash1(seed*37.);
    float slats=.93+.07*cos(at.y*190.)*(1.-smoothstep(.1,.5,unresolved));
    float blind=step(.56,hash1(seed*11.+3.))*smoothstep(shadeLevel-.012,shadeLevel+.012,at.y);
    vec3 fabric=(.35+.65*dot(lit,vec3(.33)))*mix(vec3(.30,.28,.235),vec3(.46,.43,.37),seed)*slats;
    room=mix(room,mix(fabric,litRoom(seed)*.62+.01,nightRooms),blind*.82);
    float fresnel=pow(1.-clamp(dot(view,n),0.,1.),3.);
    return mix(room,outdoors,(.22+.62*fresnel)*(1.-nightRooms*.9));
  }
`;
function paneUniforms(shader) {
  shader.uniforms.nightRooms = nightRooms;
  shader.uniforms.glassSky = skyUniforms.zenith;
  shader.uniforms.glassHorizon = skyUniforms.horizon;
  shader.uniforms.glassSun = skyUniforms.solar;
}
let modelGlass, modelWall;
export function modeledGlass() {
  if (modelGlass) return modelGlass;
  modelGlass = new T.MeshPhongMaterial({ vertexColors: true, specular: "#7d8683", shininess: 90, side: T.DoubleSide });
  modelGlass.onBeforeCompile = (shader) => {
    paneUniforms(shader);
    shader.vertexShader = "varying vec2 pane;\n" + shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\npane=uv;");
    shader.fragmentShader = "varying vec2 pane;\n" + shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + paneShading)
      .replace("#include <opaque_fragment>", `
        float unresolved=smoothstep(.04,.4,max(fwidth(pane.x),fwidth(pane.y)));
        vec2 at=vec2(fract(pane.x),clamp(pane.y,0.,1.));
        vec3 glassColour=windowPane(outgoingLight,diffuseColor.rgb,at,hash1(floor(pane.x)),normalize(vViewPosition),normal,unresolved);
        glassColour+=reflectedLight.directSpecular*.5;
        // Aluminium frame, a meeting rail and the shadow under the head.
        vec2 w=fwidth(pane)*1.1;
        float edge=min(at.x,1.-at.x), side=1.-smoothstep(.028,.028+w.x,edge);
        float bars=max(side,1.-smoothstep(.02,.02+w.y,min(min(at.y,1.-at.y),abs(at.y-.56)+.006)));
        glassColour*=mix(1.,.62,smoothstep(.80,1.,at.y));
        outgoingLight=mix(glassColour,outgoingLight*2.1+.012,bars*mix(1.,.34,unresolved));
        #include <opaque_fragment>`);
  };
  modelGlass.customProgramCacheKey = () => "modeled-glass";
  return modelGlass;
}
export function modeledWall() {
  if (modelWall) return modelWall;
  // Photographed wall colours recolour one scanned brick course. Walls that
  // no photograph covers draw their window grid at the recorded bay width.
  modelWall = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  const brick = textureFor("masonry", true);
  modelWall.onBeforeCompile = (shader) => {
    paneUniforms(shader);
    shader.uniforms.brick = { value: brick };
    shader.vertexShader = "attribute vec4 cell;varying vec4 vCell;varying vec2 course;\n" +
      shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nvCell=cell;course=uv;");
    shader.fragmentShader = "uniform sampler2D brick;varying vec4 vCell;varying vec2 course;float opening=0.;vec2 paneAt;\n" + shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + paneShading)
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        vec3 scan=texture2D(brick,course/2.35).rgb;
        float relief=dot(scan,vec3(.36,.5,.14));
        float far=smoothstep(.10,.9,max(fwidth(course.x),fwidth(course.y)));
        // Mean luminance of the scan is .135 in linear light.
        float tone=mix(clamp(relief/.135,.42,1.75),1.,far*.85);
        diffuseColor.rgb*=pow(tone,.62)*mix(vec3(1.),scan/max(relief,.01)*vec3(.45,1.12,1.6),.07);
        // Splash zone and slow weathering streaks below the coping.
        float streak=sin(course.x*1.9+sin(course.x*.63)*2.1)*.5+.5;
        diffuseColor.rgb*=mix(1.,.80,(1.-smoothstep(.0,.9,course.y))*.8)*(1.-.05*streak);
        if(vCell.z>0.){
          vec2 bay=fract(vCell.xy), metres=bay*vCell.zw;
          float wide=clamp(vCell.z*.5,1.0,2.3), sill=.92, head=min(vCell.w-.42,2.62);
          float ground0=step(vCell.y,1.);
          vec2 low=vec2((vCell.z-wide)*.5,sill), high=vec2((vCell.z+wide)*.5,head);
          vec2 aa=max(fwidth(metres),vec2(.002));
          if(aa.x>vCell.z*.6) aa.x=fwidth(vCell.x)*vCell.z;
          aa.y=max(fwidth(vCell.y)*vCell.w,.002); aa.x=max(fwidth(vCell.x)*vCell.z,.002);
          vec2 inside=smoothstep(low-aa*.5,low+aa*.5,metres)*(1.-smoothstep(high-aa*.5,high+aa*.5,metres));
          opening=inside.x*inside.y;
          paneAt=clamp((metres-low)/(high-low),0.,1.);
          vec2 trimIn=smoothstep(low-vec2(.09,.13)-aa*.5,low-vec2(.09,.13)+aa*.5,metres)*(1.-smoothstep(high+vec2(.09,.19)-aa*.5,high+vec2(.09,.19)+aa*.5,metres));
          float surround=trimIn.x*trimIn.y*(1.-opening)*max(step(metres.y,sill),step(head,metres.y));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.50,.40),surround*.72);
          float under=(1.-smoothstep(.0,.28,sill-.13-metres.y))*step(metres.y,sill-.13)*step(low.x-.09,metres.x)*step(metres.x,high.x+.09);
          diffuseColor.rgb*=1.-.22*under;
        }`)
      .replace("#include <opaque_fragment>", `
        if(opening>.001){
          float unresolved=smoothstep(.04,.4,max(fwidth(vCell.x),fwidth(vCell.y)));
          float seed=hash1(dot(floor(vCell.xy),vec2(1.,17.31))+vCell.z*3.);
          float half2=step(.5,paneAt.x);
          vec3 view=normalize(vViewPosition);
          vec3 pane=windowPane(outgoingLight,vec3(.06),paneAt,seed,view,normal,unresolved);
          // Jambs and head shade the recessed glazing.
          vec3 eye=inverseTransformDirection(view,viewMatrix);
          pane*=mix(.5,1.,smoothstep(0.,.13,1.-paneAt.y+eye.y*.03));
          vec2 w=fwidth(paneAt)*1.1;
          float bars=max(1.-smoothstep(.03,.03+w.x,min(min(paneAt.x,1.-paneAt.x),abs(paneAt.x-.5)+.012)),
                         1.-smoothstep(.022,.022+w.y,min(min(paneAt.y,1.-paneAt.y),abs(paneAt.y-.62)+.008)));
          pane=mix(pane,vec3(.10,.095,.085)*(.35+dot(outgoingLight,vec3(.6))),bars*mix(1.,.3,unresolved));
          outgoingLight=mix(outgoingLight,pane,opening);
        }
        #include <opaque_fragment>`);
  };
  modelWall.customProgramCacheKey = () => "modeled-wall";
  return modelWall;
}
export function signage(
  text,
  bg = "#612938",
  fg = "#faf1dc",
  width = 1024,
  height = 128,
) {
  return painted(width, height, (c, w, h) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.fillStyle = fg;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "bold " + Math.round(h * 0.68) + "px Georgia";
    c.fillText(text, w / 2, h * 0.55, w * 0.93);
  });
}
export function fieldTexture() {
  return painted(1024, 2048, (c, w, h) => {
    const rng = random(12),
      fieldX = 74,
      fieldW = w - 148,
      top = 80,
      full = h - 160,
      yard = full / 120;
    c.fillStyle = "#4d7441";
    c.fillRect(0, 0, w, h);
    for (let k = 0; k < 24; k++) {
      c.fillStyle = k % 2 ? "#537c47" : "#5e874d";
      c.fillRect(fieldX, top + k * yard * 5, fieldW, yard * 5 + 0.5);
    }
    c.fillStyle = "#682e3b";
    c.fillRect(fieldX, top, fieldW, 10 * yard);
    c.fillRect(fieldX, top + 110 * yard, fieldW, 10 * yard);
    c.fillStyle = "#faf5de";
    c.strokeStyle = "#f5f2e3";
    c.lineWidth = 5;
    c.strokeRect(fieldX, top, fieldW, full);
    function endzone(y, rot, text) {
      c.save();
      c.translate(w / 2, y);
      c.rotate(rot);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "bold 113px Georgia";
      c.fillText(text, 0, 4, fieldW * 0.87);
      c.restore();
    }
    endzone(top + yard * 5, Math.PI, "TEXAS A&M");
    endzone(top + yard * 115, 0, "AGGIES");
    for (let n = 10; n <= 110; n++) {
      const y = top + n * yard;
      if (n % 5 === 0) c.fillRect(fieldX, y - 1.7, fieldW, 3.4);
      else
        for (const x of [
          fieldX + 7,
          fieldX + fieldW * 0.38,
          fieldX + fieldW * 0.62,
          fieldX + fieldW - 18,
        ])
          c.fillRect(x, y - 1.3, 12, 2.6);
      if (n % 10 === 0 && n > 10 && n < 110) {
        for (const sign of [-1, 1]) {
          c.save();
          c.translate(w / 2 + sign * fieldW * 0.32, y);
          c.rotate((sign * Math.PI) / 2);
          c.font = "bold 39px Georgia";
          c.textAlign = "center";
          c.fillText(String(50 - Math.abs(60 - n)), 0, 12);
          c.restore();
        }
      }
    }
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(-Math.PI / 2);
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (const [s, x, y, size] of [
      ["A", -68, 20, 103],
      ["M", 67, 20, 103],
      ["T", 0, -7, 172],
    ]) {
      c.font = "bold " + size + "px Georgia";
      c.lineWidth = 7;
      c.strokeStyle = "#fff5e2";
      c.strokeText(s, x, y);
      c.fillStyle = "#662d3b";
      c.fillText(s, x, y);
    }
    c.restore();
    for (let i = 0; i < 85000; i++) {
      c.fillStyle = rng() > 0.5 ? "#e7f6ba18" : "#21391d20";
      c.fillRect(rng() * w, rng() * h, 1, 2);
    }
  });
}
