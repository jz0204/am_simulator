// The TAMU fixture layer locates the eight flagpoles and fountain. The two
// curved beds follow the orthophoto, leaving the east–west plaza walk open.
import * as T from "three";
import { painted } from "../materials.js";
import { Model } from "./model.js";

const centerX = -1088.2, centerZ = 1923.4;

function flagMaterial() {
  const texture = painted(494, 260, (ctx, w, h) => {
    const stripe = h / 13, canton = w * 0.4;
    for (let i = 0; i < 13; i++) {
      ctx.fillStyle = i % 2 ? "#f5efdf" : "#a73946";
      ctx.fillRect(0, i * stripe, w, stripe);
    }
    ctx.fillStyle = "#344963";
    ctx.fillRect(0, 0, canton, stripe * 7);
    ctx.fillStyle = "#fcf7e9";
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 6 - row % 2; col++) {
        const x = canton * (2 * col + 1 + row % 2) / 12;
        const y = stripe * 7 * (row + 1) / 10;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const angle = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 2.1 : 5.2;
          ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  });
  return new T.MeshLambertMaterial({ map: texture, side: T.DoubleSide });
}

// Use the same breeze in the colour and shadow passes.
function ripple(material, clock) {
  material.onBeforeCompile = shader => {
    shader.uniforms.plazaTime = clock;
    shader.vertexShader = 'uniform float plazaTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.x += uv.x * 0.16 * sin(position.z * 2.8 + plazaTime);',
    );
  };
}

export function bushPlazaBlocked(x, z) {
  const dx = x - centerX, dz = z - centerZ;
  if (Math.abs(dx) > 14 || Math.abs(dz) > 14) return false;
  const radius = Math.hypot(dx, dz);
  return radius < 4.1 || (radius > 9.55 && radius < 13.5 && Math.abs(dz + dx * 0.035) > radius * 0.31);
}

export function addBushPlaza(parent, fixtures, ground) {
  const m = new Model({ simplifyAtDistance: true });
  const floor = ground(centerX, centerZ);
  const flags = flagMaterial(), clock = { value: 0 };
  ripple(flags, clock);
  for (const [kind, x, z] of fixtures) {
    if (kind !== "flagpole" || Math.hypot(x - centerX, z - centerZ) > 15) continue;
    const cloth = new T.PlaneGeometry(1, 1, 16, 4);
    const { position, uv } = cloth.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      const billow = Math.sin(u * 9 + z) * 0.32 + 0.14 * Math.sin(4 * u + v * 2);
      position.setXYZ(i, u * (0.24 + billow), v * 1.45 - u * (0.21 + 0.1 * v), -u * 2.76);
    }
    cloth.computeVertexNormals();
    m.add(cloth, [x - centerX, ground(x, z) - floor + 10.0, z - centerZ], null, [0, 0, 0], flags);
  }

  // The stock basin and its jets already occupy the mapped fountain footprint.
  // The inner dish sits in that water, below the jet tips.
  m.cyl(0, 0.34, 0, 1.52, 1.34, 0.48, "#968474", 48);
  m.cyl(0, 0.62, 0, 1.57, 1.52, 0.09, "#c2afa0", 48);
  m.cyl(0, 0.668, 0, 1.39, 1.39, 0.02, "#778f8b", 48);
  let seed = 41;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const leaves = painted(192, 192, (ctx, w, h) => {
    ctx.fillStyle = "#566c45";
    ctx.fillRect(0, 0, w, h);
    const tones = ["#41563c", "#60744c", "#718258", "#506740", "#849068"];
    for (let i = 0; i < 3700; i++) {
      const x = random() * w, y = random() * h;
      ctx.fillStyle = tones[i % tones.length];
      ctx.beginPath();
      ctx.ellipse(x, y, 1.5 + random() * 3.5, 1.15, random() * Math.PI, 0, 2 * Math.PI);
      ctx.fill();
    }
  }, true);
  const hedge = new T.MeshLambertMaterial({ map: leaves, vertexColors: true });
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 36; i++) {
      const a = 0.32 + i * (Math.PI - 0.64) / 36;
      for (let row = 0; row < 3; row++) {
        const r = 10.15 + 1.28 * row, theta = side * a - 0.035;
        const x = r * Math.cos(theta), z = r * Math.sin(theta);
        const shrub = new T.SphereGeometry(1, 8, 5);
        const colors = [], brightness = 0.83 + 0.15 * random();
        for (let v = 0; v < shrub.attributes.position.count; v++) {
          const tint = brightness * (0.77 + 0.23 * shrub.attributes.position.getY(v));
          colors.push(tint, tint, tint * (row === 0 ? 0.77 : 0.95));
        }
        shrub.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
        shrub.scale(0.88 + 0.26 * random(), 0.34 + 0.16 * random(), 0.9);
        m.add(shrub, [x, ground(centerX + x, centerZ + z) - floor + 0.24, z],
          null, [0, random() * 3.14, 0], hedge);
      }
    }
  }
  const group = m.finish(parent, centerX, floor, centerZ);
  const cloth = group.children.find(mesh => mesh.material === flags);
  if (cloth) {
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: flags.map, side: T.DoubleSide });
    ripple(depth, clock);
    cloth.customDepthMaterial = depth;
    cloth.onBeforeRender = cloth.onBeforeShadow = () => { clock.value = performance.now() * 0.0016; };
  }
}
