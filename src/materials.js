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
  if (detail === useRelief) return;
  useRelief = detail;
  surfaces.forEach(applyRelief);
}
let leaves;
export function groundGrain() {
  return textureFor("ground-grain", false);
}
export function turfTexture() {
  return textureFor("turf-sprays", true);
}
export function foliageTexture() {
  return (leaves ??= textureFor("foliage", true));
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
