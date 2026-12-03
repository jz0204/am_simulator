import * as T from "three";
import { painted, random } from "../materials.js";
import { Model } from "./model.js";

const longAxis = Math.atan2(31.6, 38.4);
const cos = Math.cos(longAxis), sin = Math.sin(longAxis);

// TAMU Atmospheric Sciences' June 2024 installation photographs show the
// projecting concrete frame, setback observation room and new 12 ft radome.
// https://artsci.tamu.edu/atmos-science/resources/climavision-radar.html
const stone = "#c5b7a2", edge = "#d8cbb5", reveal = "#726b61";
const aluminum = "#6e7677", darkMetal = "#484e50";

function cladding() {
  const rng = random(443);
  const map = painted(256, 144, (c, w, h) => {
    c.fillStyle = "#c3b6a3";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 3500; i++) {
      c.fillStyle = rng() < .5 ? "rgba(81,68,55,.095)" : "rgba(253,243,215,.14)";
      c.fillRect(rng() * w, rng() * h, 1.5, 1);
    }
    c.fillStyle = "rgba(87,78,65,.31)";
    c.fillRect(0, h-1, w, 1);
    c.fillRect(0, 0, 1, h);
  }, true);
  return new T.MeshLambertMaterial({ map });
}

function towerGlass() {
  // Several differently occupied rooms per repeat. Real glazing bars and
  // projecting sills supply depth and cast shadows in front of this surface.
  const map = painted(512, 128, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#647d87"); sky.addColorStop(.45, "#516970");
    sky.addColorStop(.60, "#42565a"); sky.addColorStop(1, "#364447");
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    const rng = random(1969);
    for (let i = 0; i < 8; i++) {
      const x = i * 64;
      c.fillStyle = `rgba(39,42,43,${rng()*.38})`;
      c.fillRect(x, 0, 64, h);
      if (i % 3 === 1) {
        const lower = 18 + rng() * 58;
        c.fillStyle = "rgba(203,202,186,.46)";
        c.fillRect(x, 0, 64, lower);
        c.fillStyle = "rgba(62,71,71,.27)";
        for (let y = 3; y < lower; y += 4) c.fillRect(x, y, 64, 1);
      }
      c.fillStyle = "#363f40"; c.fillRect(x, 0, 2, h);
      c.fillStyle = "#87908e"; c.fillRect(x + 2, 0, 1, h);
    }
    c.fillStyle = "rgba(38,40,37,.44)"; c.fillRect(0, 0, w, 6);
  }, true);
  return new T.MeshPhongMaterial({ map, shininess: 42, specular: "#434b4e" });
}

function tiledPanel(w, h, u, v, offset = 0) {
  const geometry = new T.PlaneGeometry(w, h), uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i)*u+offset, uv.getY(i)*v);
  return geometry;
}

export function addOmTower(parent, data, ground) {
  const building = data.buildings.find(b => b.n === "Eller Oceanography and Meteorology Building");
  if (!building) return;
  const ring = building.r[0];
  const local = ([x,z]) => [x*cos - z*sin, x*sin + z*cos];
  function extent(points) {
    const coords = points.map(local);
    const xs = coords.map(p => p[0]), zs = coords.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs);
    const back = Math.min(...zs), front = Math.max(...zs);
    return { x:(right+left)/2, z:(front+back)/2, w:right-left, d:front-back };
  }
  const footprint = extent(ring);
  const originX = footprint.x*cos + footprint.z*sin;
  const originZ = -footprint.x*sin + footprint.z*cos;
  const base = ground(originX,originZ);
  const grade = (x,z) => ground(originX+x*cos+z*sin,originZ-x*sin+z*cos)-base;
  const floor = Math.min(...ring.map(([x,z]) => ground(x,z)-base))-.48;
  const roof = ring[0][2]-base, {w,d} = footprint;
  const model = new Model({simplifyAtDistance:true}), concrete = cladding(), glass = towerGlass();
  const lobby = 4.35, cap = 2.05, upperFloor = (roof-cap-lobby)/10;
  model.box(0,(roof+floor)/2,0,w-.90,roof-floor,d-.90,"#a89d8b");

  function elevation(turn, width, radius, publicDoor = false, serviceDoor = false) {
    const a = Math.cos(turn), b = Math.sin(turn);
    const pos = (s,y,out) => [s*a+(radius+out)*b, y, -s*b+(radius+out)*a];
    const box = (s,y,out,width,height,depth,color) =>
      model.box(...pos(s,y,out),width,height,depth,color,turn);
    const panel = (s,y,out,width,height,material,u,v,offset) =>
      model.add(tiledPanel(width,height,u,v,offset),pos(s,y,out),null,[0,turn,0],material);
    panel(0,(roof+floor)/2,-.31,width,roof-floor,concrete,width/3.25,(roof-floor)/1.75,0);
    const longFace = width > 40;
    const spine = longFace ? 3.8 : 4.85;
    const halfBank = (width-spine)/2-1.45;
    for (let level = 0; level < 10; level++) {
      const y = lobby + level*upperFloor;
      const h = upperFloor * (level === 9 ? .63 : .54);
      for (const side of [-1,1]) {
        const center = side * (spine+halfBank)/2;
        panel(center,y+upperFloor-.27-h/2,-.27,halfBank,h,glass,halfBank/11,1,
          (level%4)*.125+(side>0?.25:0));
        box(center,y+upperFloor-.27-h,-.19,halfBank,.145,.36,edge);
        box(center,y+upperFloor-.22,-.19,halfBank,.12,.35,reveal);
      }
    }
    // Continuous pale fins carry from the piloti up to the projecting cornice.
    for (const side of [-1,1]) {
      for (const offset of [1.06, longFace ? 8.2 : 4.9, width/2-spine/2-1.1]) {
        const s = side*(width/2-offset);
        box(s,(roof-cap+floor)/2,-.03,.54,roof-cap-floor,.62,stone);
        box(s,(roof-cap+floor)/2,.27,.32,roof-cap-floor,.065,edge);
      }
    }
    panel(0,(lobby+roof-cap)/2,-.225,spine,roof-cap-lobby,concrete,spine/2.1,(roof-cap-lobby)/3.8,0);
    box(0,roof-cap/2,0,width+.46,cap,.92,stone);
    box(0,roof-.085,.04,width+.54,.17,1.04,edge);
    box(0,roof-cap-.09,-.04,width+.30,.17,.69,reveal);

    const [midX,,midZ] = pos(0,0,0);
    const groundLevel = grade(midX,midZ);
    const head = groundLevel+2.88;
    const windowH = 2.26;
    for (const side of [-1,1]) {
      const bank = (width-8.0)/2-1.5;
      panel(side*(4.0+bank/2), head-windowH/2, -.25, bank,windowH,glass,bank/9.6,1,side*.125);
      box(side*(4.0+bank/2), head-windowH,-.15,bank,.16,.38,edge);
    }
    box(0,lobby-.15,-.025,width,.30,.84,edge);
    if (!publicDoor && !serviceDoor) return;
    const doorWidth = publicDoor ? 3.6 : 2.5;
    panel(0,groundLevel+1.30,-.17,doorWidth,2.6,glass,.31,1,.2);
    for (const u of [-doorWidth/2,0,doorWidth/2]) box(u,groundLevel+1.30,-.105,.075,2.6,.14,aluminum);
    box(0,groundLevel+2.59,-.13,doorWidth+.16,.10,.16,aluminum);
    box(0,groundLevel+1.99,-.10,doorWidth,.06,.16,aluminum);
    for (const s of [-.18,.18]) box(s,groundLevel+1.06,-.03,.055,.42,.12,"#c4c7c1");
    if (publicDoor) {
      box(0,head+.54,.39,7.5,.54,1.68,edge);
      box(0,head+.245,.39,7.44,.05,1.65,darkMetal);
      model.sign(...pos(0,head+.54,1.24),7.18,.44,"Eller Oceanography & Meteorology",turn,"#514c46","#f8f2e4");
    }
  }

  elevation(0,w,d/2,false,true);
  elevation(Math.PI,w,d/2,true);
  elevation(Math.PI/2,d,w/2);
  elevation(-Math.PI/2,d,w/2);
  model.box(0,roof-.17,0,w-.52,.16,d-.52,"#b4a58f");

  const [pent, top] = building.t[0];
  const deck = extent(pent), px = deck.x-footprint.x, pz = deck.z-footprint.z;
  const high = top-base;
  const roomBase = high-3.1, roomRoof = high-.92;
  const shaftW = deck.w-2.5, shaftD = deck.d-2.5;
  model.box(px,(roomBase+roof)/2,pz,shaftW,roomBase-roof,shaftD,"#beb29f");
  for (const turn of [0,Math.PI,Math.PI/2,-Math.PI/2]) {
    const a = Math.cos(turn), b = Math.sin(turn);
    const width = Math.abs(a)>.5 ? shaftW : shaftD;
    const depth = Math.abs(a)>.5 ? shaftD : shaftW;
    const pos = (s,y,out) => [px+s*a+(depth/2+out)*b,y,pz-s*b+(depth/2+out)*a];
    model.add(tiledPanel(width,roomBase-roof,width/.84,(roomBase-roof)/.66),pos(0,(roomBase+roof)/2,.012),null,[0,turn,0],concrete);
    const glassW = width+1.55;
    model.add(tiledPanel(glassW,roomRoof-roomBase,glassW/8.1,1),pos(0,(roomRoof+roomBase)/2,.72),null,[0,turn,0],glass);
    for (let i=0; i<=8; i++) model.box(...pos(glassW*(i/8-.5),(roomRoof+roomBase)/2,.76),.11,roomRoof-roomBase,.15,darkMetal,turn);
    model.add(tiledPanel(2.3,2.15,.18,1),pos(width*.18,roof+4.6,.024),null,[0,turn,0],glass);
  }
  model.box(px,roomBase-.20,pz,deck.w-.26,.4,deck.d-.26,edge);
  model.box(px,high-.46,pz,deck.w,.92,deck.d,stone);
  model.box(px,high+.025,pz,deck.w-.22,.05,deck.d-.22,"#a2927e");

  // New X-band installation is inside the white radome, on a raised
  // braced square at the southeast end of the observation-room roof.
  const rx = px, rz = pz+deck.d*.25, platform = high+2.03;
  for (const x of [-1.85,1.85]) for (const z of [-1.85,1.85]) {
    model.box(rx+x,high+1,rz+z,.13,2,.13,aluminum);
    model.strut([rx+x,high+.13,rz+z],[rx-x,platform,rz+z],.046,aluminum);
    model.strut([rx+x,high+.13,rz+z],[rx+x,platform,rz-z],.046,aluminum);
  }
  model.box(rx,platform,rz,4.12,.18,4.12,aluminum);
  const radius = 1.83, domeCenter = platform+1.65;
  model.cyl(rx,platform+.30,rz,1.33,1.34,.56,"#e2e4df",28);
  model.add(new T.SphereGeometry(radius,32,20,0,Math.PI*2,0,2.47),[rx,domeCenter,rz],"#f3f2e9");
  model.cyl(rx,domeCenter,rz,radius+.01,radius+.01,.025,"#d8dbd6",32);
  for (const s of [-1,1]) {
    model.cyl(px+s*(deck.w/2-.7),high+2.55,pz-deck.d/2+.65,.035,.055,5.1,aluminum);
    model.box(px+s*(deck.w/2-.7),high+.33,pz-deck.d/2+.65,.4,.66,.4,darkMetal);
  }
  // Roof-edge posts, handrails and small louvred air handlers establish
  // roof scale in flyover. Keep low equipment clear of the observation room.
  for (const z of [-1,1]) {
    const line = pz+z*(deck.d/2-.28);
    for (let i=0; i<10; i++)
      model.box(px+deck.w*(i/9-.5)*.96,high+.47,line,.055,.94,.055,aluminum);
    model.box(px,high+.93,line,deck.w*.96,.055,.055,aluminum);
  }
  for (const side of [-1,1]) {
    const line = px+side*deck.w*.48;
    for (let i=0; i<12; i++)
      model.box(line,high+.47,pz+(deck.d-.56)*(i/11-.5),.055,.94,.055,aluminum);
    model.box(line,high+.93,pz,.055,.055,deck.d-.56,aluminum);
    const x = side*(w/2-5.2), z = side*(d/2-5.4);
    model.box(x,roof+.61,z,4.6,1.23,3.0,"#a29988");
    model.box(x,roof+1.25,z,4.8,.11,3.2,edge);
    for (let i=0; i<5; i++) model.box(x,roof+.27+i*.16,z+1.505,3.98,.065,.04,darkMetal);
  }

  const group = model.finish(parent,originX,base,originZ,longAxis);
  group.name = "Eller O&M tower and Climavision radar";
  return group;
}
