import * as T from "three";
import { loft, model, rod } from "./model-geometry.js";

const outfits = [
  {
    shirt: "#732f40",
    denim: "#3b4b55",
    skin: "#bf8867",
    hair: "#3b2a25",
    bag: "#43594e",
  },
  {
    shirt: "#768e91",
    denim: "#47484a",
    skin: "#8d5b42",
    hair: "#302422",
    bag: "#ac7953",
  },
  {
    shirt: "#c8bd9f",
    denim: "#536576",
    skin: "#d6a485",
    hair: "#5c4131",
    bag: "#435163",
  },
  {
    shirt: "#546880",
    denim: "#605c51",
    skin: "#a67151",
    hair: "#392e29",
    bag: "#79604c",
  },
];
const partNames = ["torso", "upperArm", "forearm", "thigh", "shin"];
export function studentParts(variant = 0, shirtColor) {
  const { denim, skin, hair, bag } = outfits[variant],
    shirt = shirtColor || outfits[variant].shirt;
  const cuff = new T.Color(shirt).multiplyScalar(0.82),
    stitch = "#b6a17d";
  function body(b, c, part, oval) {
    const section = (rings, color, x = 0, y = 0, z = 0, sides = 16, p = 1) =>
      part(loft(rings, sides, p), color, x, y, z);
    const seam = (a, e, r, color) => part(rod(a, e, r, r, 5), color, 0, 0, 0);
    section(
      [
        [0.81, 0.155, 0.1],
        [0.87, 0.19, 0.138],
        [0.95, 0.18, 0.127],
        [1.015, 0.16, 0.12],
      ],
      denim,
    );
    // The dropped, slightly flared hem and shoulder shelf give the clothing its own volume.
    section(
      [
        [0.925, 0.181, 0.13],
        [0.944, 0.193, 0.145],
        [1.05, 0.172, 0.133],
        [1.22, 0.184, 0.143, 0.007],
        [1.34, 0.212, 0.151, 0.011],
        [1.392, 0.216, 0.119],
        [1.43, 0.151, 0.094],
        [1.455, 0.087, 0.076],
      ],
      shirt,
    );
    section(
      [
        [0.923, 0.181, 0.133],
        [0.932, 0.193, 0.146],
        [0.945, 0.194, 0.146],
      ],
      cuff,
    );
    section(
      [
        [1.432, 0.086, 0.073],
        [1.458, 0.086, 0.073],
        [1.538, 0.066, 0.073, 0.003],
      ],
      skin,
    );
    section(
      [
        [1.44, 0.096, 0.083],
        [1.456, 0.091, 0.081],
      ],
      cuff,
    );
    section(
      [
        [1.49, 0.046, 0.044, 0.024],
        [1.515, 0.077, 0.079, 0.017],
        [1.555, 0.101, 0.097, 0.013],
        [1.61, 0.111, 0.109, 0.008],
        [1.666, 0.115, 0.112],
        [1.729, 0.109, 0.108, -0.002],
        [1.773, 0.081, 0.077],
        [1.786, 0.043, 0.045],
      ],
      skin,
      0,
      0,
      0,
      16,
    );
    // A separate hairline leaves the forehead visible from the front.
    section(
      [
        [1.692, 0.11, 0.1, -0.014],
        [1.726, 0.117, 0.12, -0.008],
        [1.767, 0.104, 0.104, -0.012],
        [1.799, 0.057, 0.064, -0.018],
      ],
      hair,
    );
    oval(0, 1.657, -0.075, 0.203, 0.178, 0.11, hair);
    for (const side of [-1, 1]) {
      oval(side * 0.112, 1.608, 0, 0.039, 0.06, 0.037, skin);
      oval(side * 0.048, 1.64, 0.108, 0.027, 0.011, 0.008, "#45332c");
      seam(
        [side * 0.027, 1.66, 0.108],
        [side * 0.072, 1.661, 0.093],
        0.0045,
        hair,
      );
    }
    oval(0, 1.611, 0.112, 0.046, 0.061, 0.052, skin);
    seam([-0.024, 1.558, 0.107], [0.024, 1.558, 0.106], 0.0028, "#956858");
    if (variant === 0) {
      section(
        [
          [1.702, 0.123, 0.123],
          [1.718, 0.128, 0.129],
          [1.761, 0.118, 0.117],
          [1.797, 0.084, 0.092],
          [1.817, 0.02, 0.021],
        ],
        "#65283c",
      );
      oval(0, 1.711, 0.115, 0.234, 0.025, 0.177, "#552333");
      for (const side of [-1, 1])
        seam(
          [side * 0.081, 1.73, 0.087],
          [side * 0.041, 1.799, 0.047],
          0.0023,
          "#aa7880",
        );
      b(0, 1.746, 0.117, 0.012, 0.032, 0.006, "#e4dbcc");
      b(0, 1.759, 0.119, 0.029, 0.008, 0.007, "#e4dbcc");
    } else if (variant === 1) {
      oval(0, 1.689, -0.115, 0.128, 0.128, 0.144, hair);
      oval(0, 1.58, -0.145, 0.113, 0.19, 0.101, hair, -0.16);
    } else {
      for (let j = 0; j < 5; j++) {
        const x = (j - 2) * 0.04;
        oval(
          x,
          1.728,
          0.078 - Math.abs(x) * 0.3,
          0.07,
          0.066,
          0.078,
          hair,
          (j - 2) * 0.14,
        );
      }
    }
    // The pack is a shaped shell with a separate front compartment and zip piping.
    section(
      [
        [0.975, 0.122, 0.046],
        [1.008, 0.154, 0.059],
        [1.104, 0.16, 0.066],
        [1.304, 0.161, 0.064],
        [1.365, 0.139, 0.055],
        [1.4, 0.091, 0.035],
      ],
      bag,
      0,
      0,
      -0.151,
      16,
      0.63,
    );
    section(
      [
        [1.01, 0.101, 0.029],
        [1.027, 0.132, 0.041],
        [1.137, 0.132, 0.042],
        [1.174, 0.108, 0.029],
      ],
      bag,
      0,
      0,
      -0.206,
      12,
      0.62,
    );
    seam([-0.113, 1.156, -0.243], [0.109, 1.156, -0.243], 0.004, "#b3aaa0");
    b(0.087, 1.14, -0.25, 0.011, 0.034, 0.009, stitch, -0.16);
    b(0, 1.267, -0.218, 0.061, 0.043, 0.01, "#ae906a");
    for (const side of [-1, 1]) {
      const strap = [
        [side * 0.126, 1.32, -0.155],
        [side * 0.135, 1.419, -0.064],
        [side * 0.142, 1.416, 0.045],
        [side * 0.137, 1.327, 0.122],
        [side * 0.142, 1.168, 0.104],
        [side * 0.153, 1.025, -0.063],
      ];
      for (let j = 1; j < strap.length; j++)
        seam(strap[j - 1], strap[j], 0.017, "#3a4140");
      b(side * 0.137, 1.228, 0.112, 0.041, 0.022, 0.014, "#87877b");
    }
    if (variant === 2 || variant === 3) {
      b(-0.086, 1.295, 0.15, 0.072, 0.069, 0.005, cuff);
      b(-0.086, 1.333, 0.151, 0.078, 0.008, 0.008, shirt);
    }
  }
  const torso = model(body);
  const upperArm = model((b, c, p) => {
    p(
      loft(
        [
          [-0.285, 0.047, 0.048],
          [-0.23, 0.052, 0.055],
          [-0.13, 0.061, 0.066],
          [-0.068, 0.073, 0.073],
          [0.017, 0.061, 0.064],
        ],
        10,
      ),
      skin,
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.173, 0.07, 0.072],
          [-0.16, 0.075, 0.079],
          [-0.055, 0.085, 0.086],
          [0.005, 0.077, 0.08],
          [0.043, 0.05, 0.054],
        ],
        12,
      ),
      shirt,
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.173, 0.071, 0.073],
          [-0.161, 0.076, 0.08],
        ],
        12,
      ),
      cuff,
      0,
      0,
      0,
    );
  });
  const forearm = model((b, c, p, oval) => {
    p(
      loft(
        [
          [-0.248, 0.031, 0.031, 0.009],
          [-0.195, 0.036, 0.037],
          [-0.106, 0.05, 0.052],
          [-0.038, 0.051, 0.053],
          [0.019, 0.046, 0.047],
        ],
        10,
      ),
      skin,
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.294, 0.026, 0.026, 0.024],
          [-0.274, 0.039, 0.033, 0.024],
          [-0.23, 0.04, 0.033, 0.016],
          [-0.205, 0.031, 0.029, 0.01],
        ],
        10,
      ),
      skin,
      0,
      0,
      0,
    );
    oval(0, -0.247, 0.043, 0.042, 0.071, 0.033, skin, -0.3);
  });
  const thigh = model((b, c, p) =>
    p(
      loft(
        [
          [-0.445, 0.063, 0.071, 0.013],
          [-0.385, 0.07, 0.078, 0.007],
          [-0.23, 0.082, 0.093],
          [-0.09, 0.097, 0.114],
          [0.053, 0.093, 0.11],
        ],
        12,
        0.9,
      ),
      denim,
      0,
      0,
      0,
    ),
  );
  const shin = model((b, c, p) => {
    p(
      loft(
        [
          [-0.385, 0.056, 0.061],
          [-0.342, 0.061, 0.067],
          [-0.217, 0.069, 0.076, -0.013],
          [-0.104, 0.076, 0.08, -0.015],
          [0.022, 0.066, 0.073, 0.006],
        ],
        12,
        0.9,
      ),
      denim,
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.4, 0.063, 0.109, 0.038],
          [-0.382, 0.068, 0.13, 0.044],
          [-0.354, 0.068, 0.13, 0.044],
          [-0.33, 0.061, 0.1, 0.028],
          [-0.305, 0.053, 0.065, -0.006],
        ],
        12,
        0.76,
      ),
      "#e3ded0",
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.421, 0.063, 0.132, 0.045],
          [-0.395, 0.071, 0.136, 0.045],
          [-0.388, 0.069, 0.135, 0.045],
        ],
        12,
        0.72,
      ),
      "#a9a398",
      0,
      0,
      0,
    );
    for (let j = 0; j < 3; j++)
      b(
        0,
        -0.325 - j * 0.006,
        0.05 + j * 0.022,
        0.069,
        0.007,
        0.007,
        "#f5f0e4",
      );
  });
  return { torso, upperArm, forearm, thigh, shin };
}
export function studentRig() {
  const root = new T.Group(),
    torso = new T.Group();
  torso.position.y = -0.035;
  root.add(torso);
  const bones = {
    torso: [torso],
    upperArm: [],
    forearm: [],
    thigh: [],
    shin: [],
  };
  function joint(key, parent, x, y) {
    const bone = new T.Group();
    bone.position.set(x, y, 0);
    parent.add(bone);
    bones[key].push(bone);
    return bone;
  }
  for (const s of [-1, 1]) {
    const arm = joint("upperArm", torso, s * 0.211, 1.384);
    joint("forearm", arm, 0, -0.268);
    const hip = joint("thigh", torso, s * 0.098, 0.905);
    joint("shin", hip, 0, -0.443);
  }
  return { root, bones };
}
const down = new T.Vector3(0, -1, 0),
  palm = new T.Vector3(0, -0.251, 0.022).normalize();
const reach = new T.Vector3(),
  bend = new T.Vector3(),
  upper = new T.Vector3(),
  lower = new T.Vector3();
const unrotate = new T.Quaternion(),
  localTorso = new T.Matrix4();
function grip(arm, elbow, side) {
  const forearmLength = 0.252,
    upperLength = 0.268;
  reach
    .set(side * 0.188, 1.19, 0.247)
    .applyMatrix4(localTorso)
    .sub(arm.position);
  const distance = Math.min(
    reach.length(),
    upperLength + forearmLength - 0.0001,
  );
  reach.normalize();
  // Keep the elbow behind and slightly outside the shoulder at every steering angle.
  bend.set(side * 0.36, 0, -1);
  bend.addScaledVector(reach, -bend.dot(reach)).normalize();
  const along =
    (upperLength ** 2 - forearmLength ** 2 + distance ** 2) / (2 * distance);
  upper
    .copy(reach)
    .multiplyScalar(along)
    .addScaledVector(
      bend,
      Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2)),
    );
  lower.copy(reach).multiplyScalar(distance).sub(upper).normalize();
  arm.quaternion.setFromUnitVectors(down, upper.normalize());
  lower.applyQuaternion(unrotate.copy(arm.quaternion).invert());
  elbow.quaternion.setFromUnitVectors(palm, lower);
}
// The rig faces +Z. Poses are shared by the player and the instanced crowd.
export function studentPose(
  rig,
  phase,
  amount,
  riding,
  lean = 0,
  bump = 0,
  tuck = 0,
) {
  // Match the sole of the walking shoe to the ground and the rider to the deck.

  const { bones } = rig,
    t = bones.torso[0];
  t.position.set(
    0,
    riding ? 0.183 : -0.035 + 0.014 * Math.abs(Math.sin(phase)) * amount,
    riding ? -0.034 : 0,
  );
  t.rotation.set(
    riding ? 0.065 : amount * 0.029 + tuck * 0.29,
    0,
    riding ? lean * 0.055 + bump * 0.105 : tuck * 0.09,
  );
  if (riding) {
    t.updateMatrix();
    localTorso.copy(t.matrix).invert();
  }
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1,
      swing = side * Math.sin(phase) * amount;
    const hip = bones.thigh[i],
      knee = bones.shin[i],
      arm = bones.upperArm[i],
      elbow = bones.forearm[i];
    hip.position.x = side * (riding ? 0.069 : 0.098);
    hip.rotation.x = riding ? -0.17 + side * 0.28 : -swing * 0.61;
    knee.rotation.x = riding ? 0.23 : Math.max(0, -swing) * 0.73 + 0.036;
    if (tuck > 0) {
      hip.rotation.x -= tuck * (0.68 + 0.18 * side);
      knee.rotation.x += tuck * (1.08 - 0.15 * side);
      arm.rotation.set(
        (-1.08 + side * 0.28) * tuck,
        side * tuck * 0.25,
        side * (0.07 + 0.91 * tuck),
      );
      elbow.rotation.set(-0.16 - 0.82 * tuck, 0, 0);
    } else if (riding) grip(arm, elbow, side);
    else {
      arm.rotation.set(swing * 0.47, 0, side * 0.072);
      elbow.rotation.set(-0.16 - 0.37 * amount, 0, 0);
    }
  }
  rig.root.updateMatrixWorld(true);
}
export function addStudentMeshes(rig, parts, material) {
  for (const key of partNames)
    for (const bone of rig.bones[key]) {
      const mesh = new T.Mesh(parts[key], material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bone.add(mesh);
    }
}
