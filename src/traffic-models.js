import { uploadInstances } from "./instances.js";
import { fallPose } from "./impact.js";
import * as T from "three";
import { gaitPerMetre, walkStride } from "./gait.js";
import { model, loft, rod } from "./model-geometry.js";
import {
  distantStudent,
  studentParts,
  studentPose,
  studentRig,
} from "./students.js";
import { carGeometry, carMaterial, distantCarGeometry } from "./cars.js";
import { painted, signage } from "./materials.js";

const material = new T.MeshLambertMaterial({ vertexColors: true });
const temp = new T.Object3D(),
  identity = new T.Color(0xffffff);
const distantSteps = 6;
const pavement = "#383b39",
  silver = "#a8b0ad",
  glass = "#526a71";

function layer(scene, geometry, cap, mat = material) {
  const m = new T.InstancedMesh(geometry, mat, cap);
  m.count = 0;
  m.frustumCulled = false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  m.castShadow = false;
  m.receiveShadow = false;
  scene.add(m);
  return m;
}
function place(
  m,
  x,
  y,
  z,
  yaw,
  color = identity,
  pitch = 0,
  scale = 1,
  roll = 0,
) {
  if (m.count >= m.instanceMatrix.count) return;
  temp.rotation.order = "YXZ";
  temp.position.set(x, y, z);
  temp.rotation.set(pitch, yaw, roll, "YXZ");
  temp.scale.setScalar(scale);
  temp.updateMatrix();
  m.setMatrixAt(m.count, temp.matrix);
  m.setColorAt(m.count, color);
  m.count++;
}
function wheel(c, x, y, z, r, w) {
  c(x, y, z, r, r, w, pavement, Math.PI / 2, 0, 10);
  c(x, y, z, r * 0.48, r * 0.48, w + 0.015, silver, Math.PI / 2, 0, 8);
}
function scooterDeck(b, c, p, detailed) {
  b(0, 0.16, -0.035, 0.174, 0.07, 0.65, "#666f70");
  b(0, 0.202, -0.035, 0.161, 0.022, 0.58, "#333934");
  if (!detailed) return;
  b(0, 0.234, -0.415, 0.049, 0.023, 0.014, "#ac4941");
  for (let j = 0; j < 6; j++)
    b(0, 0.215, -0.234 + j * 0.073, 0.118, 0.005, 0.009, "#58615d");
}
function scooterFork(b, c, p, detailed) {
  p(
    rod([0, 0.19, 0.285], [0, 1.187, 0.249], 0.028, 0.022, 10),
    "#773744",
    0,
    0,
    0,
  );
  b(0, 1.19, 0.247, 0.47, 0.036, 0.044, "#414a49");
  if (!detailed) return;
  for (const side of [-1, 1]) {
    p(
      rod(
        [side * 0.031, 0.127, 0.35],
        [side * 0.031, 0.266, 0.314],
        0.012,
        0.017,
      ),
      "#858d8a",
      0,
      0,
      0,
    );
    b(side * 0.185, 1.19, 0.247, 0.102, 0.05, 0.054, "#303536");
    p(
      rod(
        [side * 0.128, 1.166, 0.258],
        [side * 0.195, 1.145, 0.28],
        0.006,
        0.008,
      ),
      "#9b9f98",
      0,
      0,
      0,
    );
  }
  const cable = new T.CatmullRomCurve3(
    [
      [0.137, 1.168, 0.26],
      [0.14, 1.02, 0.326],
      [0.052, 0.8, 0.343],
      [0.025, 0.293, 0.309],
    ].map((v) => new T.Vector3(...v)),
  );
  p(new T.TubeGeometry(cable, 12, 0.004, 5, false), "#343a38", 0, 0, 0);
  b(0, 1.207, 0.244, 0.064, 0.019, 0.06, "#303a3d");
  b(0, 1.219, 0.245, 0.042, 0.005, 0.035, "#9bb6a7");
  b(0, 1.114, 0.273, 0.053, 0.031, 0.027, "#f1e6c0");
}
function scooterWheel(c, p, z) {
  const tire = new T.TorusGeometry(0.088, 0.033, 7, 20);
  tire.rotateY(Math.PI / 2);
  p(tire, "#323635", 0, 0.122, z);
  const rim = new T.TorusGeometry(0.076, 0.011, 5, 18);
  rim.rotateY(Math.PI / 2);
  p(rim, "#a8aba1", 0, 0.122, z);
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5;
    p(
      rod(
        [0, 0.122, z],
        [0, 0.122 + 0.076 * Math.sin(a), z + 0.076 * Math.cos(a)],
        0.008,
        0.006,
        5,
      ),
      "#818784",
      0,
      0,
      0,
    );
  }
  c(0, 0.122, z, 0.025, 0.025, 0.073, "#939787", Math.PI / 2);
}
function scooterFender(p, z) {
  const fender = new T.TorusGeometry(0.132, 0.019, 5, 14, Math.PI * 0.95);
  fender.rotateY(Math.PI / 2);
  p(fender, "#525c5a", 0, 0.119, z);
}
export function scooterGeometry(detailed = true) {
  return model((b, c, p) => {
    scooterDeck(b, c, p, detailed);
    scooterFork(b, c, p, detailed);
    for (const z of [-0.35, 0.35]) {
      if (detailed) {
        scooterWheel(c, p, z);
        scooterFender(p, z);
      } else wheel(c, 0, 0.121, z, 0.12, 0.048);
    }
  });
}

// Only player avatars need rotating wheels and a steering column. Ambient
// traffic keeps its single instanced scooter mesh.
export function playerScooter(paint) {
  const root = new T.Group();
  function mesh(parent, geometry) {
    const m = new T.Mesh(geometry, paint);
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  mesh(
    root,
    model((b, c, p) => {
      scooterDeck(b, c, p, true);
      scooterFender(p, -0.35);
    }),
  );
  const fork = mesh(
    root,
    model((b, c, p) => {
      scooterFork(b, c, p, true);
      scooterFender(p, 0.35);
    }).translate(0, 0, -0.3),
  );
  fork.position.z = 0.3;
  const wheelShape = model((b, c, p) => scooterWheel(c, p, 0)).translate(
    0,
    -0.122,
    0,
  );
  const front = mesh(fork, wheelShape),
    rear = mesh(root, wheelShape);
  front.position.set(0, 0.122, 0.05);
  rear.position.set(0, 0.122, -0.35);
  return { root, fork, front, rear };
}
export function makeTrafficModels(scene) {
  const layers = [];
  function pool(g, n, mat) {
    const m = layer(scene, g, n, mat);
    layers.push(m);
    return m;
  }
  const contactTexture = painted(64, 64, (c, w, h) => {
    const fade = c.createRadialGradient(w / 2, h / 2, 3, w / 2, h / 2, w / 2);
    fade.addColorStop(0, "rgba(41,34,28,.6)");
    fade.addColorStop(0.55, "rgba(41,34,28,.42)");
    fade.addColorStop(1, "rgba(41,34,28,0)");
    c.fillStyle = fade;
    c.fillRect(0, 0, w, h);
  });
  const contacts = pool(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    270,
    new T.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  contacts.renderOrder = 2;
  function shadow(x, y, z, yaw, w, d) {
    if (contacts.count >= contacts.instanceMatrix.count) return;
    temp.position.set(x, y + 0.15, z);
    temp.rotation.set(0, yaw, 0);
    temp.scale.set(w, 1, d);
    temp.updateMatrix();
    contacts.setMatrixAt(contacts.count++, temp.matrix);
  }
  const carPaint = carMaterial();
  const cars = [false, true].map((tall) => {
    const g = carGeometry(tall);
    return {
      body: pool(g.body, 92, carPaint),
      trim: pool(g.trim, 92, carPaint),
    };
  });
  const distantPeople = Array.from({ length: 4 }, (_, variant) =>
    [
      ...Array.from({ length: distantSteps }, (_, i) =>
        pool(distantStudent(variant, false, i / distantSteps), 275),
      ),
      pool(distantStudent(variant, false), 275),
      pool(distantStudent(variant, true), 275),
    ],
  );
  const distantScooter = pool(scooterGeometry(false), 193);
  const distantCar = pool(distantCarGeometry(), 92);
  const rig = studentRig(true);
  const students = Array.from({ length: 4 }, (_, variant) =>
    Object.fromEntries(
      Object.entries(studentParts(variant, undefined, {}, true)).map(
        ([key, geometry]) => [
        key,
          pool(geometry, rig.bones[key].length * 260),
        ],
      ),
    ),
  );
  const scooters = pool(scooterGeometry(), 190);
  for (const m of [
    ...students.flatMap(Object.values),
    scooters,
    ...cars.flatMap(Object.values),
  ]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  const busBody = pool(
    model((b, c, p) => {
      // Round the shoulders and bumper corners while retaining the full-width bus profile.
      p(
        loft(
          [
            [0.31, 1.19, 5.61],
            [0.42, 1.25, 5.72],
            [1.4, 1.26, 5.75],
            [2.66, 1.246, 5.73],
            [2.78, 1.19, 5.68],
            [2.84, 1.07, 5.6],
          ],
          64,
          0.17,
        ),
        "#dfdaca",
        0,
        0,
        0,
      );
      b(0, 0.91, 0, 2.519, 0.49, 10.96, "#733342");
      b(0, 1.197, 0, 2.529, 0.073, 10.88, "#a99173");
      p(
        loft(
          [
            [2.78, 0.86, 1.93],
            [2.95, 0.85, 1.89],
            [3.11, 0.72, 1.8],
          ],
          24,
          0.28,
        ),
        "#aaafa8",
        0,
        0,
        -0.8,
      );
      for (let j = 0; j < 9; j++)
        b(0, 3.114, -1.93 + j * 0.29, 1.23, 0.012, 0.047, "#777e77");
      b(0, 2.03, 5.743, 2.22, 1.01, 0.04, "#455b60");
      b(0, 2.21, 5.771, 2.12, 0.26, 0.013, "#697f82");
      b(0, 2.08, 5.79, 0.038, 1.03, 0.026, "#363f3f");
      b(0, 2.45, -5.739, 1.98, 0.45, 0.052, glass);
      b(0, 2.71, 5.753, 1.89, 0.29, 0.077, "#292c27");
      for (const side of [-1, 1]) {
        for (const z of [-4.71, -3.36, -2.01, -0.66, 0.69, 2.04, 3.39, 4.74]) {
          b(side * 1.253, 2.037, z, 0.049, 1.065, 1.3, "#414a49");
          b(side * 1.281, 2.075, z, 0.013, 0.89, 1.19, "#597079");
          b(side * 1.29, 2.376, z, 0.012, 0.194, 1.17, "#85999a");
          b(side * 1.294, 2.27, z, 0.012, 0.028, 1.19, "#4b5655");
        }
        for (const z of [-3.19, 3.63]) {
          const arch = new T.TorusGeometry(
            0.549,
            0.052,
            6,
            18,
            Math.PI,
          ).rotateY(Math.PI / 2);
          p(arch, "#565a54", side * 1.267, 0.49, z);
          c(
            side * 1.23,
            0.5,
            z,
            0.49,
            0.49,
            0.207,
            pavement,
            Math.PI / 2,
            0,
            22,
          );
          c(
            side * 1.341,
            0.5,
            z,
            0.302,
            0.31,
            0.042,
            "#a6aaa2",
            Math.PI / 2,
            0,
            18,
          );
          c(
            side * 1.368,
            0.5,
            z,
            0.169,
            0.21,
            0.055,
            "#727c79",
            Math.PI / 2,
            0,
            12,
          );
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            c(
              side * 1.375,
              0.5 + 0.247 * Math.cos(a),
              z + 0.247 * Math.sin(a),
              0.033,
              0.032,
              0.016,
              "#535c58",
              Math.PI / 2,
              0,
              6,
            );
          }
        }
        b(side * 0.93, 0.92, 5.73, 0.346, 0.25, 0.08, "#666d67");
        for (const x of [0.86, 1.0])
          b(side * x, 0.958, 5.782, 0.114, 0.106, 0.021, "#ede3c5");
        b(side * 1.05, 1.125, -5.742, 0.142, 0.42, 0.035, "#a84942");
        p(
          rod(
            [side * 1.1, 2.39, 5.24],
            [side * 1.43, 2.33, 5.24],
            0.021,
            0.019,
          ),
          "#3f4746",
          0,
          0,
          0,
        );
        b(side * 1.443, 2.19, 5.24, 0.12, 0.292, 0.16, "#465150");
        b(side * 1.443, 2.19, 5.144, 0.09, 0.226, 0.017, "#a3b4b0");
        p(
          rod(
            [side * 0.91, 1.572, 5.792],
            [side * 0.36, 2.1, 5.793],
            0.016,
            0.011,
          ),
          "#303a37",
          0,
          0,
          0,
        );
        p(
          rod(
            [side * 0.12, 2.07, 5.802],
            [side * 0.67, 2.19, 5.805],
            0.011,
            0.012,
          ),
          "#2c3534",
          0,
          0,
          0,
        );
        for (let j = 0; j < 6; j++)
          b(
            side * 1.266,
            0.47 + j * 0.066,
            -4.67,
            0.023,
            0.026,
            0.91,
            "#6c736a",
          );
      }
      for (const z of [4.29, 4.89, -0.19, 0.41]) {
        b(1.297, 1.4, z, 0.041, 1.98, 0.587, "#37423f");
        b(1.323, 1.73, z, 0.017, 1.12, 0.475, "#607a7e");
        b(1.324, 0.7, z, 0.018, 0.41, 0.469, "#5c6158");
        b(1.338, 1.77, z, 0.012, 0.033, 0.48, "#45504c");
      }
      for (let j = 0; j < 9; j++)
        b(0, 1.12 + j * 0.084, -5.752, 1.6, 0.033, 0.025, "#68746c");
      for (const side of [-1, 1])
        b(side * 0.83, 2.693, 5.779, 0.116, 0.045, 0.038, "#d49b4d");
      b(0, 0.476, 5.741, 2.29, 0.206, 0.14, "#777c74");
      b(0, 0.52, -5.741, 2.3, 0.19, 0.14, "#777c74");
    }),
    40,
  );
  const busVinyl = pool(
    new T.PlaneGeometry(3.48, 0.37),
    80,
    new T.MeshLambertMaterial({
      map: signage("AggieSpirit", "#733342", "#fff3da", 512, 64),
    }),
  );
  const signs = new Map();
  const life = { time: 0, seed: 0 };
  let elapsed = 0;
  const paint = [
    "#d4cdc0",
    "#a6aaab",
    "#657781",
    "#a55b59",
    "#e5dfca",
    "#625f5b",
  ].map((c) => new T.Color(c));
  return {
    begin(clock = life.time) {
      elapsed = Math.max(0, clock - life.time);
      life.time = clock;
      for (const m of layers) m.count = 0;
    },
    car(a, h, far) {
      if (far) {
        place(distantCar, a.x, h, a.z, a.yaw, paint[a.shade % paint.length]);
        return;
      }
      shadow(a.x, h, a.z, a.yaw, 2.6, 5.15);
      const car = cars[Number(a.shade % 4 === 0)];
      place(car.body, a.x, h, a.z, a.yaw, paint[a.shade % paint.length]);
      place(car.trim, a.x, h, a.z, a.yaw);
    },
    person(a, h, riding, far) {
      const fall = fallPose(a, a.yaw, a.recovery);
      const lift = fall?.height || a.airHeight || 0;
      riding = riding && !fall && !a.airHeight;
      const variant = a.shade % students.length,
        layers = students[variant];
      const size = 0.94 + (a.shade % 9) * 0.014;
      // Steps match the ground covered. Starting and stopping take a moment.
      const step = a.gait / (gaitPerMetre * walkStride * size),
        pace = Math.min(1, a.speed * 1.6);
      a.pace =
        a.pace === undefined
          ? pace
          : pace + (a.pace - pace) * Math.exp(-9 * elapsed);
      if (
        far ||
        layers.torso.count >= layers.torso.instanceMatrix.count ||
        (riding && scooters.count >= scooters.instanceMatrix.count)
      ) {
        const distantWalk = distantPeople[variant][
          riding
            ? distantSteps + 1
            : a.pace < 0.4
              ? distantSteps
              : Math.floor((((step % 1) + 1) % 1) * distantSteps)
        ];
        if (
          distantWalk.count >= distantWalk.instanceMatrix.count ||
          (riding &&
            distantScooter.count >= distantScooter.instanceMatrix.count)
        )
          return;
        place(
          distantWalk,
          a.x,
          h + lift + (riding ? 0.213 * size : 0),
          a.z,
          a.yaw,
          identity,
          fall?.pitch || 0,
          size,
          fall?.roll || 0,
        );
        if (riding)
          place(distantScooter, a.x, h + lift, a.z, a.yaw, identity, 0, size);
        return;
      }
      shadow(a.x, h, a.z, a.yaw, 0.81, riding ? 1.55 : 0.72);
      if (riding) place(scooters, a.x, h + lift, a.z, a.yaw, identity, 0, size);
      rig.root.position.set(a.x, h + lift + 0.18 * (fall?.tuck || 0), a.z);
      rig.root.rotation.set(fall?.pitch || 0, a.yaw, fall?.roll || 0, "YXZ");
      rig.root.scale.setScalar(size);

      life.seed = 1 + ((a.id ?? a.shade) % 977);
      studentPose(
        rig,
        step * 2 * Math.PI,
        a.pace,
        riding,
        0,
        a.bump || 0,
        fall?.tuck || 0,
        0,
        life,
      );
      for (const [key, pool] of Object.entries(layers))
        for (const bone of rig.bones[key]) {
          if (pool.count < pool.instanceMatrix.count)
            pool.setMatrixAt(pool.count++, bone.matrixWorld);
        }
    },
    bus(b, h) {
      shadow(b.x, h, b.z, b.yaw, 3.5, 12.6);
      place(busBody, b.x, h, b.z, b.yaw);
      for (const side of [-1, 1]) {
        const x = side * 1.264,
          z = -1.3;
        place(
          busVinyl,
          b.x + x * Math.cos(b.yaw) + z * Math.sin(b.yaw),
          h + 0.911,
          b.z - x * Math.sin(b.yaw) + z * Math.cos(b.yaw),
          b.yaw + (side * Math.PI) / 2,
        );
      }
      let sign = signs.get(b.route.number);
      if (!sign) {
        const tex = signage(
          b.route.number + "  " + b.route.name.toUpperCase(),
          "#242827",
          "#f7be65",
          384,
          60,
        );
        sign = pool(
          new T.PlaneGeometry(1.82, 0.28),
          8,
          new T.MeshBasicMaterial({ map: tex }),
        );
        signs.set(b.route.number, sign);
      }
      place(
        sign,
        b.x + Math.sin(b.yaw) * 5.81,
        h + 2.71,
        b.z + Math.cos(b.yaw) * 5.81,
        b.yaw,
      );
    },
    finish() {
      for (const m of layers) {
        m.visible = m.count > 0;
        uploadInstances(m);
      }
    },
  };
}
