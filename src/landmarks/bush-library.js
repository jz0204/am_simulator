import * as T from "three";
import { painted, random } from "../materials.js";
import { Model } from "./model.js";

// Axes measured on the west entrance of survey object 1453. The south wing
// runs along local +x and the flag court lies in front of the doors, along +z.
const origin = [-1064.55, 1921.9];
const angle = -Math.PI / 2 + 0.0325;
const frame = "#746e5e";
const granite = "#786e62";

function limestone() {
  const map = painted(
    384,
    256,
    (ctx, w, h) => {
      const rng = random(4197);
      ctx.fillStyle = "#9d9382";
      ctx.fillRect(0, 0, w, h);
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const tint = Math.round(rng() * 7);
          ctx.fillStyle = `rgb(${198 + tint},${185 + tint},${163 + tint})`;
          ctx.fillRect(col * 128 + 0.9, row * 128 + 0.9, 127, 127);
        }
      }
      for (let i = 0; i < 12500; i++) {
        ctx.fillStyle = i % 2 ? "rgba(85,75,63,.09)" : "rgba(255,249,229,.16)";
        ctx.fillRect(rng() * w, rng() * h, rng() * 1.4 + 0.5, rng() + 0.45);
      }
    },
    true,
  );
  return new T.MeshLambertMaterial({ map });
}

// The glass and the carved entrance lettering share one material and draw.
function glazingAndLetters() {
  const map = painted(1024, 512, (ctx, w) => {
    const height = 380;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#849c9e");
    sky.addColorStop(0.42, "#748b8e");
    sky.addColorStop(0.68, "#596f70");
    sky.addColorStop(1, "#485552");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, height + 3);
    const rng = random(1989);
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      ctx.moveTo(0, height);
      let crest = 0.72;
      for (let x = 0; x <= w + 4; x += 3) {
        crest = T.MathUtils.clamp(crest + (rng() - 0.49) * 0.036, 0.59, 0.82);
        ctx.lineTo(x, height * (crest + layer * 0.1));
      }
      ctx.lineTo(w, height);
      ctx.fillStyle = layer ? "#3e4b48" : "#50615c";
      ctx.fill();
    }
    ctx.fillStyle = "#caba9f";
    ctx.fillRect(0, 384, w, 128);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    function line(text, baseline, height, spacing) {
      ctx.font = `${height}px Georgia,serif`;
      for (let i = 0; i < text.length; i++) {
        const x = w / 2 + (i - (text.length - 1) / 2) * spacing;
        ctx.fillStyle = "#dfd2ba";
        ctx.fillText(text[i], x + 0.8, baseline + 1.7);
        ctx.fillStyle = "#61594c";
        ctx.fillText(text[i], x, baseline);
      }
    }
    line("GEORGE BUSH LIBRARY", 440, 39, 37);
    line("AND MUSEUM", 483, 20, 25);
  });
  return new T.MeshLambertMaterial({ map });
}

export function addBushLibrary(scene, data, ground) {
  const building = data.buildings.find(
    (b) => b.n === "George Bush Presidential Library & Museum",
  );
  if (!building) return;
  const model = new Model({ simplifyAtDistance: true });
  const stone = limestone(),
    glazing = glazingAndLetters();
  const ca = Math.cos(angle),
    sa = Math.sin(angle);
  const grade = (u, v) =>
    ground(origin[0] + u * ca + v * sa, origin[1] - u * sa + v * ca);
  const entranceGrade = grade(-1.55, -3.2);

  // Project the panel joints at their real scale around reveals and soffits.
  function slab(x, z, width, depth, foot, top) {
    const y = (top + foot) / 2;
    const geo = new T.BoxGeometry(width, top - foot, depth);
    const { normal, position, uv } = geo.attributes;
    for (let i = 0; i < uv.count; i++) {
      const px = position.getX(i) + x,
        pz = position.getZ(i) + z;
      uv.setXY(
        i,
        (Math.abs(normal.getX(i)) > 0.5 ? pz : px) / 7.5,
        (Math.abs(normal.getY(i)) > 0.5 ? pz : position.getY(i) + y) / 3.2,
      );
    }
    model.add(geo, [x, y, z], null, [0, 0, 0], stone);
  }
  function panel(x, y, z, w, h, isSign = false) {
    const geo = new T.PlaneGeometry(w, h),
      uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(
        i,
        uv.getX(i),
        isSign ? 0.004 + uv.getY(i) * 0.239 : 0.263 + uv.getY(i) * 0.733,
      );
    }
    model.add(geo, [x, y, z], null, [0, 0, 0], glazing);
  }
  function curtainWall(center, z, width, bottom, top, bays, tiers) {
    panel(center, (bottom + top) / 2, z, width, top - bottom);
    for (let i = 0; i <= bays; i++) {
      const x = center + (i / bays - 0.5) * width;
      model.box(
        x,
        (bottom + top) / 2,
        z + 0.055,
        0.085,
        top - bottom,
        0.12,
        frame,
      );
    }
    for (let i = 0; i <= tiers; i++)
      model.box(
        center,
        bottom + ((top - bottom) * i) / tiers,
        z + 0.095,
        width,
        0.09,
        0.15,
        frame,
      );
  }

  // The surveyed west face is a closed plane at z=-3.35. The glazing sits
  // immediately outside it and the limestone surround stands proud of it.
  const center = -1.55,
    wingTop = 8.91,
    openingTop = 4.82;
  const width = 34.9,
    opening = 23.6,
    pier = (width - opening) / 2;
  const foot = Math.min(grade(-19, -2), grade(16, -2)) - 0.22;
  for (const side of [-1, 1]) {
    const x = center + (side * (opening + pier)) / 2;
    slab(x, -2.98, pier, 0.95, foot, wingTop);
    model.box(x, foot + 0.49, -2.47, pier, 0.98, 0.11, granite);
  }
  slab(center, -2.98, width, 0.95, openingTop, wingTop);
  model.box(center, wingTop - 0.13, -2.47, width, 0.22, 0.13, "#bbaa90");
  model.box(
    center,
    openingTop - 0.11,
    -2.96,
    opening + 0.04,
    0.2,
    0.77,
    "#827665",
  );
  curtainWall(center, -3.18, opening, entranceGrade, openingTop - 0.22, 12, 6);

  // The two bronze doors sit behind the deeper stone-and-granite canopy.
  const doorWidth = 1.35,
    doorHeight = 2.6;
  for (const side of [-1, 1]) {
    const x = center + side * (doorWidth / 2 + 0.06);
    model.box(
      x,
      entranceGrade + doorHeight / 2,
      -2.95,
      doorWidth + 0.12,
      doorHeight + 0.15,
      0.1,
      "#776e5f",
    );
    model.box(
      x,
      entranceGrade + doorHeight / 2,
      -2.886,
      doorWidth - 0.08,
      doorHeight - 0.15,
      0.07,
      "#354748",
    );
    model.box(
      x - side * 0.46,
      entranceGrade + 1.12,
      -2.82,
      0.047,
      0.51,
      0.1,
      "#c7b991",
    );
    const column = center + side * 5.36;
    const low = grade(column, -0.53) - 0.2,
      top = entranceGrade + 6.36;
    model.cyl(
      column,
      (low + top) / 2,
      -0.53,
      0.5,
      0.53,
      top - low,
      granite,
      24,
    );
    model.cyl(column, top - 0.1, -0.53, 0.63, 0.6, 0.25, "#928779", 24);
  }
  const soffit = entranceGrade + 6.34,
    canopyTop = soffit + 2.07;
  slab(center, -1.28, 16.6, 3.82, soffit, canopyTop);
  model.box(center, soffit - 0.04, -1.25, 16.28, 0.1, 3.62, "#918777");
  panel(center, (soffit + canopyTop) / 2, 0.641, 15.9, 1.94, true);

  // The shallow metal cap spans the measured limestone drum. The narrow
  // punched openings in its upper course read above the entrance cornice.
  const drumX = -1.0,
    drumZ = -22.35;
  model.cyl(drumX, 10.76, drumZ, 12.4, 12.4, 3.7, "#cdbda4", 64);
  model.cyl(drumX, 12.89, drumZ, 12.44, 12.44, 0.62, "#c1ae91", 64);
  for (let i = 0; i < 32; i++) {
    const a = ((i + 0.5) * Math.PI) / 16;
    model.box(
      drumX + Math.sin(a) * 12.41,
      11.56,
      drumZ + Math.cos(a) * 12.41,
      0.47,
      0.64,
      0.09,
      "#786f60",
      a,
    );
  }
  const profile = [];
  for (let i = 0; i <= 10; i++) {
    const t = (i * Math.PI) / 20;
    profile.push(
      new T.Vector2(Math.sin(t) * 11.12, 15.35 + 1.94 * Math.cos(t)),
    );
  }
  model.add(new T.LatheGeometry(profile, 64), [drumX, 0, drumZ], "#aca698");

  // The glass link lies almost eight metres farther back than either wing.
  curtainWall(20.54, -10.97, 9.23, grade(20.5, -11) - 0.12, 8.88, 4, 7);
  slab(20.54, -10.65, 9.4, 1.0, -0.77, -0.4);
  // Ashlar-clad exhibition halls, with long dark strips beneath the stone.
  const southFoot = Math.min(grade(25, -3), grade(80, -3)) - 0.25;
  slab(52.49, -3.19, 54.63, 0.38, -0.32, 10.68);
  curtainWall(52.49, -3.09, 54.61, southFoot + 0.35, -0.35, 22, 2);
  model.box(52.49, southFoot + 0.17, -3.03, 54.7, 0.34, 0.25, granite);
  // Stone returns continue around the near corner, including the blind wall
  // behind the wing and its deep shadow line below the projecting coping.
  slab(79.97, -22.08, 0.33, 37.54, southFoot, 10.68);
  slab(52.53, -41.1, 54.61, 0.39, southFoot, 10.68);
  slab(25.12, -7.19, 0.36, 7.88, southFoot, 10.68);
  slab(15.96, -7.19, 0.36, 7.88, foot, wingTop);
  slab(-19.02, -7.79, 0.39, 9.0, foot, wingTop);
  const group = model.finish(scene, origin[0], 0, origin[1], angle);
  group.name = "George Bush Presidential Library and Museum";
  return group;
}
