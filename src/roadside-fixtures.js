import * as T from "three";
import { painted } from "./materials.js";
import { instanceLayer, fillLayer } from "./instances.js";
import { signalAspect } from "./traffic-controls.js";

function plate(type) {
  const map = painted(192, 192, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2);
    const path = (r) => {
      ctx.beginPath();
      if (type === "bus") ctx.roundRect(-r * 0.72, -r, r * 1.44, r * 2, 9);
      else {
        const sides = type === "stop" ? 8 : 3,
          angle = type === "stop" ? Math.PI / 8 : Math.PI / 2;
        for (let i = 0; i < sides; i++) {
          const a = angle + (2 * Math.PI * i) / sides;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
      }
    };
    path(93);
    ctx.fillStyle = type === "bus" ? "#542536" : "#aa292f";
    ctx.fill();
    path(86);
    ctx.strokeStyle = "#fff6e2";
    ctx.lineWidth = 4;
    ctx.stroke();
    if (type === "yield") {
      path(72);
      ctx.fillStyle = "#fffbef";
      ctx.fill();
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = type === "yield" ? "#9f2028" : "#fff9e9";
    ctx.font =
      type === "stop"
        ? "bold 57px Arial"
        : type === "yield"
          ? "bold 29px Arial"
          : "bold 43px Arial";
    ctx.fillText(type.toUpperCase(), 0, type === "yield" ? -9 : 0);
  });
  const material = new T.MeshLambertMaterial({
    map,
    alphaTest: 0.5,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "#include <map_fragment>\n if (!gl_FrontFacing) diffuseColor.rgb=vec3(0.42,0.45,0.44);",
    );
  };
  return material;
}

export function roadsideFixtures(scene, ground, controls, baked, blocked) {
  const fixtures = [],
    kinds = new Map(),
    transform = new T.Object3D();
  const metal = new T.MeshLambertMaterial({ color: 0xc3c3b9 });
  const dark = new T.MeshLambertMaterial({ color: 0x353a38 });
  const yellow = new T.MeshLambertMaterial({ color: 0xb89240 });
  const box = new T.BoxGeometry(1, 1, 1);
  const tube = new T.CylinderGeometry(0.5, 0.5, 1, 10);
  const head = new T.CircleGeometry(0.145, 14);
  const activeLamp = new T.MeshBasicMaterial();
  for (const [name, geo, mat] of [
    ["post", tube, metal],
    ["arm", box, metal],
    ["housing", box, yellow],
    ["face", box, dark],
    ["hood", box, dark],
    ["lens", head, activeLamp],
    ...["stop", "yield", "bus"].map((type) => [
      type,
      new T.PlaneGeometry(1, 1),
      plate(type),
    ]),
  ])
    kinds.set(name, { geo, mat, parts: [], visible: [] });
  function part(f, name, x, y, z, w, h, d, yaw, lamp) {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, 0);
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    const item = { f, matrix: transform.matrix.clone(), lamp };
    kinds.get(name).parts.push(item);
  }
  for (const c of controls.items) {
    const p = baked.supports[c.id];
    if (p)
      fixtures.push({
        x: p[0],
        z: p[1],
        control: c,
        type: c.type,
        dx: c.dx,
        dz: c.dz,
      });
  }
  for (const [x, z, yaw] of baked.platforms)
    fixtures.push({ x, z, dx: Math.sin(yaw), dz: Math.cos(yaw), type: "bus" });
  for (const f of fixtures) {
    const { x, z, dx, dz, type, control: c } = f;
    if (blocked(x, z)) continue;
    const floor = ground(x, z),
      yaw = Math.atan2(-dx, -dz);
    if (type !== "signal") {
      const h = type === "bus" ? 2.85 : 2.55;
      part(f, "post", x, floor + h * 0.5, z, 0.081, h, 0.081, yaw);
      part(
        f,
        type,
        x - dx * 0.048,
        floor + h - 0.28,
        z - dz * 0.048,
        0.89,
        0.89,
        1,
        yaw,
      );
      continue;
    }
    const h = 5.85;
    const reach = Math.min(
      13,
      Math.max(1.45, (x - c.x) * -dz + (z - c.z) * dx - c.width * 0.55),
    );
    const hx = x + dz * reach,
      hz = z - dx * reach;
    part(f, "post", x, floor + h / 2, z, 0.23, h, 0.23, yaw);
    part(
      f,
      "arm",
      (x + hx) / 2,
      floor + h - 0.08,
      (z + hz) / 2,
      reach,
      0.13,
      0.13,
      yaw,
    );
    const cy = floor + h - 0.68;
    part(f, "housing", hx, cy, hz, 0.52, 1.38, 0.32, yaw);
    part(
      f,
      "face",
      hx - dx * 0.164,
      cy,
      hz - dz * 0.164,
      0.43,
      1.29,
      0.035,
      yaw,
    );
    for (let i = 0; i < 3; i++) {
      const ly = cy + 0.41 - i * 0.41;
      part(f, "lens", hx - dx * 0.19, ly, hz - dz * 0.19, 1, 1, 1, yaw, i);
      part(
        f,
        "hood",
        hx - dx * 0.26,
        ly + 0.16,
        hz - dz * 0.26,
        0.34,
        0.045,
        0.19,
        yaw,
      );
    }
  }
  for (const [name, k] of kinds) {
    k.mesh = instanceLayer(scene, k.geo, k.mat, k.parts.length);
    if (name === "lens") k.mesh.castShadow = false;
  }
  const on = ["#ff5148", "#ffcb42", "#4df3a2"].map((s) => new T.Color(s));
  const off = ["#3c201e", "#433521", "#17382d"].map((s) => new T.Color(s));
  let oldX = Infinity,
    oldZ = Infinity,
    oldRange,
    oldTick;
  return (eye, altitude, quality, clock) => {
    const radius = altitude > 175 ? 0 : quality === "mobile" ? 190 : 330;
    const changed =
      radius !== oldRange || Math.hypot(eye.x - oldX, eye.z - oldZ) > 12;
    if (changed) {
      oldX = eye.x;
      oldZ = eye.z;
      oldRange = radius;
      for (const k of kinds.values()) {
        k.visible = radius
          ? k.parts.filter(
              ({ f }) =>
                (f.x - eye.x) ** 2 + (f.z - eye.z) ** 2 < radius * radius,
            )
          : [];
        fillLayer(k.mesh, k.visible, false);
      }
    }
    const tick = Math.floor(clock * 8);
    if (changed || tick !== oldTick) {
      const k = kinds.get("lens");
      k.visible.forEach(({ f, lamp }, i) => {
        const phase = signalAspect(f.control, clock);
        const lit = lamp === (phase === "red" ? 0 : phase === "amber" ? 1 : 2);
        k.mesh.setColorAt(i, (lit ? on : off)[lamp]);
      });
      if (k.visible.length) k.mesh.instanceColor.needsUpdate = true;
      oldTick = tick;
    }
  };
}
