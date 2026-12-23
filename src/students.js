import * as T from "three";
import { loft, model, rod } from "./model-geometry.js";

import { hairColors, skinTones } from "./wardrobe.js";
import {
  ankleHeight,
  calfLength,
  flight,
  hipHeight,
  legCycle,
  soleDrop,
  solveLeg,
  thighLength,
} from "./gait.js";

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
export function studentParts(
  variant = 0,
  shirtColor,
  look = {},
  articulated = false,
) {
  const { denim } = outfits[variant],
    bag = outfits[look.pack ?? variant].bag,
    hair = hairColors[look.hair] ?? outfits[variant].hair,
    skin = skinTones[look.skin] || outfits[variant].skin,
    jacket = look.top === 1,
    knit = look.top === 2,
    shorts = look.bottom === 1,
    skirt = look.bottom === 2,
    sleeve = jacket ? "#e3d6bf" : shirtColor || outfits[variant].shirt,
    shirt = shirtColor || outfits[variant].shirt;
  const cuff = new T.Color(shirt).multiplyScalar(0.82),
    stitch = "#b6a17d";
  function body(b, c, part, fullOval, region) {
    // Small locks, ears and eyes occupy only a handful of pixels at street distance.
    function oval(x, y, z, w, h, d, color, tilt = 0) {
      if (Math.max(w, h, d) >= 0.1)
        return fullOval(x, y, z, w, h, d, color, tilt);
      part(
        new T.SphereGeometry(0.5, 8, 4).scale(w, h, d),
        color,
        x,
        y,
        z,
        tilt,
      );
    }
    const section = (rings, color, x = 0, y = 0, z = 0, sides = 16, p = 1) =>
      part(loft(rings, sides, p), color, x, y, z);
    const seam = (a, e, r, color) => part(rod(a, e, r, r, 5), color, 0, 0, 0);
    if (!region || region === "pelvis") {
      section(
        [
          [0.829, 0.14, 0.095],
          [0.87, 0.19, 0.138],
          [0.95, 0.18, 0.127],
          [1.015, 0.151, 0.116],
        ],
        denim,
      );
      if (skirt) {
        const pleats = loft(
          [
            [0.65, 0.245, 0.178],
            [0.68, 0.243, 0.176],
            [0.89, 0.204, 0.15],
            [0.97, 0.175, 0.133],
          ],
          48,
        );
        const v = pleats.attributes.position;
        for (let i = 0; i < v.count; i++) {
          const fold = i % 3 === 0 ? 0.94 : 1;
          v.setXYZ(i, v.getX(i) * fold, v.getY(i), v.getZ(i) * fold);
        }
        pleats.computeVertexNormals();
        part(pleats, denim, 0, 0, 0);
      }
    }
    if (!region || region === "chest") {
      // The dropped, slightly flared hem and shoulder shelf give the clothing its own volume.
      section(
        [
          [0.925, 0.181, 0.13],
          [0.944, 0.193, 0.145],
          [1.05, 0.172, 0.133],
          [1.22, 0.17, 0.139, 0.007],
          [1.34, 0.194, 0.133, 0.008],
          [1.392, knit ? 0.165 : 0.197, 0.115],
          [1.423, 0.149, 0.09],
          [knit ? 1.438 : 1.455, knit ? 0.109 : 0.087, knit ? 0.09 : 0.076],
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
          [1.432, 0.065, 0.065],
          [1.458, 0.062, 0.067],
          [1.548, 0.052, 0.062, 0.003],
        ],
        skin,
      );
      if (!knit)
        section(
          [
            [1.44, 0.096, 0.083],
            [1.456, 0.091, 0.081],
          ],
          cuff,
        );
      if (knit) {
        section(
          [
            [1.434, 0.107, 0.089],
            [1.447, 0.09, 0.078],
            [1.47, 0.06, 0.065],
          ],
          skin,
        );
        for (const side of [-1, 1])
          seam(
            [side * 0.074, 1.454, 0.087],
            [side * 0.038, 1.405, 0.105],
            0.005,
            cuff,
          );
      }
      if (jacket) {
        seam([0, 0.943, 0.151], [0, 1.352, 0.153], 0.005, "#ded3be");
        for (const side of [-1, 1]) {
          seam(
            [side * 0.15, 1.014, 0.086],
            [side * 0.1, 1.094, 0.116],
            0.006,
            cuff,
          );
          seam(
            [side * 0.075, 1.448, 0.074],
            [side * 0.038, 1.368, 0.127],
            0.009,
            sleeve,
          );
        }
        b(-0.07, 1.319, 0.145, 0.044, 0.047, 0.009, sleeve);
      }
    }
    if (!region || region === "head") {
      // A broad cheek plane and narrower jaw leave room for a readable face at walking distance.
      const cheeks = variant === 1 ? 0.092 : 0.099;
      section(
        [
          [1.508, 0.036, 0.038, 0.035],
          [1.524, 0.058, 0.064, 0.026],
          [1.548, 0.074, 0.079, 0.014],
          [1.58, cheeks, 0.092, 0.005],
          [1.613, cheeks + 0.003, 0.098],
          [1.657, 0.098, 0.105, -0.003],
          [1.692, 0.094, 0.104, -0.008],
          [1.724, 0.074, 0.086, -0.009],
          [1.741, 0.044, 0.055, -0.008],
        ],
        skin,
        0,
        0,
        0,
        18,
        0.92,
      );
      const lips = new T.Color(skin).lerp(new T.Color("#874f42"), 0.4);
      const lid = new T.Color(skin).multiplyScalar(0.77);
      for (const side of [-1, 1]) {
        oval(side * cheeks, 1.603, -0.002, 0.027, 0.047, 0.032, skin);
        // Warm off-white leaves the eyes legible without making the pupils look like buttons.
        const eyeX = side * 0.039;
        oval(eyeX, 1.622, 0.091, 0.029, 0.01, 0.01, "#d5c4ad");
        oval(eyeX, 1.622, 0.097, 0.01, 0.01, 0.006, "#44382f");
        seam(
          [side * 0.024, 1.626, 0.097],
          [side * 0.053, 1.625, 0.09],
          0.0024,
          lid,
        );
        seam(
          [side * 0.024, 1.641, 0.1],
          [side * 0.047, 1.645, 0.096],
          0.0039,
          hair,
        );
        seam(
          [side * 0.047, 1.645, 0.096],
          [side * 0.062, 1.641, 0.087],
          0.0031,
          hair,
        );
        seam([0, 1.559, 0.101], [side * 0.019, 1.558, 0.097], 0.0025, lips);
      }
      section(
        [
          [1.579, 0.009, 0.009, 0.099],
          [1.584, 0.019, 0.015, 0.104],
          [1.594, 0.014, 0.02, 0.106],
          [1.618, 0.01, 0.012, 0.099],
          [1.639, 0.007, 0.006, 0.098],
        ],
        skin,
        0,
        0,
        0,
        10,
      );
      // A cut hairline follows the nape, ears and temples on the same continuous shell.
      const scalp = loft(
        [
          [0, 0.105, 0.113],
          [0.32, 0.111, 0.118],
          [0.63, 0.108, 0.118],
          [0.84, 0.094, 0.102],
          [1, 0.047, 0.061],
        ],
        18,
      );
      const pos = scalp.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          z = pos.getZ(i),
          h = pos.getY(i);
        const angle = ((i % 18) * Math.PI) / 9,
          front = Math.cos(angle);
        const line =
          1.584 +
          0.091 * Math.max(0, front) -
          0.015 * Math.max(0, -front) +
          0.023 * Math.abs(Math.sin(angle)) -
          0.009 * Math.sin(3 * angle);
        const beneathCap = variant === 0 ? 1 - h * 0.16 : 1;
        pos.setXYZ(
          i,
          x * beneathCap,
          line + ((variant === 0 ? 1.727 : 1.754) - line) * h,
          z * beneathCap - 0.007,
        );
      }
      scalp.computeVertexNormals();
      part(scalp, hair, 0, 0, 0);
      if (variant === 0) {
        section(
          [
            [1.67, 0.108, 0.117],
            [1.686, 0.11, 0.119],
            [1.725, 0.098, 0.106],
            [1.748, 0.074, 0.085],
            [1.765, 0.021, 0.025],
          ],
          "#65283c",
        );
        oval(0, 1.684, 0.105, 0.19, 0.014, 0.148, "#552333", -0.045);
        for (const side of [-1, 1])
          seam(
            [side * 0.069, 1.696, 0.088],
            [side * 0.039, 1.748, 0.054],
            0.0018,
            "#a6737f",
          );
        b(0, 1.708, 0.113, 0.009, 0.027, 0.004, "#ece2ce");
        b(0, 1.717, 0.114, 0.022, 0.006, 0.005, "#ece2ce");
      } else if (variant === 1) {
        oval(0, 1.65, -0.116, 0.092, 0.088, 0.105, hair);
        section(
          [
            [1.45, 0.019, 0.024, -0.154],
            [1.483, 0.031, 0.035, -0.148],
            [1.545, 0.042, 0.048, -0.147],
            [1.595, 0.034, 0.038, -0.14],
            [1.643, 0.026, 0.031, -0.136],
          ],
          hair,
        );
        oval(0, 1.625, -0.14, 0.064, 0.017, 0.063, cuff);
      } else if (variant === 3 && look.skin !== undefined) {
        for (const side of [-1, 1]) {
          oval(
            side * 0.088,
            1.591,
            -0.015,
            0.07,
            0.2,
            0.135,
            hair,
            side * 0.065,
          );
          oval(side * 0.073, 1.55, -0.059, 0.077, 0.115, 0.097, hair);
        }
        oval(0, 1.573, -0.087, 0.179, 0.179, 0.086, hair);
        oval(0.049, 1.681, 0.072, 0.115, 0.066, 0.063, hair, -0.26);
      } else {
        const curlTone = new T.Color(hair).multiplyScalar(1.12);
        // Flattened, overlapping locks give curls a hairline even in silhouette.
        for (let j = 0; j < 11; j++) {
          const a = j * 2.4;
          const r = Math.sqrt(j / 11);
          oval(
            Math.sin(a) * 0.085 * r,
            1.743 - 0.047 * r * r,
            Math.cos(a) * 0.099 * r - 0.006,
            0.078,
            0.048,
            0.077,
            j % 3 === 0 ? curlTone : hair,
          );
        }
      }
    }
    if (!region || region === "chest") {
      // The pack is a shaped shell with a separate front compartment and zip piping.
      section(
        [
          [0.975, 0.122, 0.046],
          [1.008, 0.154, 0.059],
          [1.104, 0.146, 0.077],
          [1.275, 0.139, 0.075],
          [1.344, 0.116, 0.058],
          [1.383, 0.067, 0.031],
        ],
        bag,
        0,
        0,
        -0.143,
        16,
        0.81,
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
      b(0, 1.266, -0.22, 0.045, 0.027, 0.008, "#aa8963");
      for (const side of [-1, 1]) {
        const waypoints = [
          [side * 0.103, 1.322, -0.157],
          [side * 0.11, 1.403, -0.08],
          [side * 0.116, 1.445, -0.018],
          [side * 0.117, 1.418, 0.076],
          [side * 0.114, 1.345, 0.129],
          [side * 0.123, 1.238, 0.124],
          [side * 0.133, 1.179, 0.111],
          [side * 0.166, 1.113, 0.063],
          [side * 0.178, 1.067, -0.017],
          [side * 0.143, 1.046, -0.119],
        ].map((point) => new T.Vector3(...point));
        const curve = new T.CatmullRomCurve3(waypoints);
        const segments = 18,
          sides = 5;
        const strap = new T.TubeGeometry(curve, segments, 0.012, sides, false);
        const vertices = strap.attributes.position;
        const v = new T.Vector3();
        for (let i = 0; i < vertices.count; i++) {
          const axis = curve.getPointAt(Math.floor(i / (sides + 1)) / segments);
          v.fromBufferAttribute(vertices, i).sub(axis);
          vertices.setXYZ(
            i,
            axis.x + v.x * 1.5,
            axis.y + v.y,
            axis.z + v.z * 0.85,
          );
        }
        strap.computeVertexNormals();
        part(strap, "#424744", 0, 0, 0);
        b(side * 0.124, 1.225, 0.132, 0.034, 0.015, 0.009, "#89877b");
      }
      if (variant === 0) {
        const ink = "#d1c4af";
        b(-0.066, 1.305, 0.135, 0.041, 0.007, 0.005, ink, 0, -0.26);
        b(-0.066, 1.293, 0.135, 0.007, 0.026, 0.005, ink, 0, -0.26);
      }
      if (variant === 2 || variant === 3) {
        b(-0.086, 1.295, 0.15, 0.072, 0.069, 0.005, cuff);
        b(-0.086, 1.333, 0.151, 0.078, 0.008, 0.008, shirt);
      }
    }
  }
  const buildRegion = (name) => model((...args) => body(...args, name));
  const torso = articulated ? buildRegion("pelvis") : model(body);
  const chest = articulated ? buildRegion("chest") : null;
  const head = articulated ? buildRegion("head") : null;
  for (const piece of [torso, chest]) {
    if (!look.fit || !piece) continue;
    const v = piece.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const y = v.getY(i);
      if (y > 1.46) continue;
      const waist = Math.max(0, 1 - Math.abs(y - 1.07) / 0.29);
      const width =
        look.fit === 1
          ? 1 - 0.18 * waist
          : 1 + 0.095 * Math.max(0, 1 - Math.abs(y - 1.28) / 0.48);
      v.setX(i, v.getX(i) * width);
    }
    piece.computeVertexNormals();
  }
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
      jacket ? sleeve : skin,
      0,
      0,
      0,
    );
    if (knit) {
      p(
        loft(
          [
            [-0.1, 0.069, 0.069],
            [-0.04, 0.073, 0.071],
            [0.025, 0.055, 0.057],
            [0.044, 0.029, 0.034],
          ],
          12,
        ),
        skin,
        0,
        0,
        0,
      );
      return;
    }
    p(
      loft(
        [
          [-0.173, 0.063, 0.066],
          [-0.16, 0.064, 0.068],
          [-0.055, 0.074, 0.078],
          [0.005, 0.067, 0.072],
          [0.03, 0.053, 0.056],
          [0.046, 0.025, 0.032],
        ],
        12,
      ),
      sleeve,
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.173, 0.064, 0.067],
          [-0.161, 0.065, 0.069],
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
      jacket ? sleeve : skin,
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
    if (articulated) {
      // The elbow and wrist stay rounded when the arm folds around the grips.
      oval(0, -0.004, -0.006, 0.093, 0.094, 0.091, jacket ? sleeve : skin);
    }
    oval(0, -0.247, 0.043, 0.042, 0.071, 0.033, skin, -0.3);
  });
  const thigh = model((b, c, p) => {
    if (shorts)
      p(
        loft(
          [
            [-0.29, 0.09, 0.099],
            [-0.27, 0.091, 0.099],
            [-0.09, 0.104, 0.118],
            [0.053, 0.097, 0.113],
          ],
          12,
        ),
        "#a89978",
        0,
        0,
        0,
      );
    p(
      loft(
        [
          [-0.473, 0.043, 0.047, 0.009],
          [-0.448, 0.065, 0.07, 0.01],
          [-0.385, 0.07, 0.078, 0.007],
          [-0.23, 0.082, 0.093],
          [-0.09, 0.097, 0.114],
          [0.053, 0.093, 0.11],
        ],
        12,
        0.9,
      ),
      shorts || skirt ? skin : denim,
      0,
      0,
      0,
    );
  });
  const shin = model((b, c, p, oval) => {
    if (articulated) {
      const kneeTone = shorts || skirt ? skin : denim;
      oval(0, 0.002, 0.013, 0.122, 0.102, 0.124, kneeTone);
    }
    p(
      loft(
        [
          [-0.354, 0.046, 0.053],
          [-0.334, 0.051, 0.059],
          [-0.217, 0.069, 0.076, -0.013],
          [-0.104, 0.076, 0.08, -0.015],
          [0.008, 0.065, 0.07, 0.006],
          [0.037, 0.045, 0.051, 0.004],
        ],
        12,
        0.9,
      ),
      shorts || skirt ? skin : denim,
      0,
      0,
      0,
    );
  });
  const foot = model((b, c, p) => {
    p(
      loft(
        [
          [-0.343, 0.046, 0.054, -0.008],
          [-0.315, 0.043, 0.049, -0.009],
          [-0.295, 0.044, 0.048, -0.01],
        ],
        10,
      ),
      "#c7c5bc",
      0,
      0,
      0,
    );
    const upper = ["#b4aba0", "#aaa9a0", "#a5acac", "#b6ada1"][variant];
    p(
      loft(
        [
          [-0.399, 0.054, 0.116, 0.044],
          [-0.386, 0.06, 0.128, 0.045],
          [-0.367, 0.061, 0.123, 0.042],
          [-0.346, 0.058, 0.109, 0.032],
          [-0.319, 0.051, 0.073, 0.005],
          [-0.3, 0.047, 0.056, -0.009],
        ],
        12,
        0.8,
      ),
      upper,
      0,
      0,
      0,
    );
    p(
      loft(
        [
          [-0.421, 0.055, 0.132, 0.045],
          [-0.402, 0.062, 0.137, 0.045],
          [-0.389, 0.061, 0.135, 0.045],
        ],
        12,
        0.77,
      ),
      "#ddd8c9",
      0,
      0,
      0,
    );
    if (articulated) {
      const heel = new T.Color(upper).multiplyScalar(0.74);
      p(
        loft(
          [
            [-0.39, 0.046, 0.038, -0.047],
            [-0.361, 0.05, 0.04, -0.046],
            [-0.331, 0.044, 0.035, -0.04],
            [-0.319, 0.034, 0.029, -0.035],
          ],
          14,
        ),
        heel,
        0,
        0,
        0,
      );
    }
    for (let j = 0; j < 3; j++) {
      const y = -0.313 - j * 0.009,
        z = 0.039 + j * 0.021;
      b(0, y, z, 0.052, 0.005, 0.008, "#ede7dc", 0.29, 0, j % 2 ? 0.12 : -0.12);
    }
  });
  foot.translate(0, 0.356, 0);
  const parts = { torso, upperArm, forearm, thigh, shin, foot };
  if (articulated) {
    parts.chest = chest.translate(0, -0.95, 0);
    parts.head = head.translate(0, -1.5, 0);
  }
  return parts;
}
// Bake the silhouette and outfit together so a distant shirt tint never reaches exposed skin.
export function distantStudent(variant, riding, step) {
  const { shirt, denim, skin, hair, bag } = outfits[variant];
  let joint;
  if (step !== undefined) {
    // Bake one moment of the shared walk so distant crowds still take steps.
    const rig = studentRig();
    studentPose(rig, step * 2 * Math.PI, 1, false);
    joint = (key, i, y = 0) =>
      rig.bones[key][i].localToWorld(new T.Vector3(0, y, 0)).toArray();
  }
  return model((box, cylinder, part) => {
    const section = (rings, color) => part(loft(rings, 7), color, 0, 0, 0);
    const limb = (start, end, r1, r2, color) => {
      const a = new T.Vector3(...start),
        b = new T.Vector3(...end),
        d = b.clone().sub(a);
      const geo = new T.CylinderGeometry(r2, r1, d.length() + 0.025, 7);
      geo.applyQuaternion(
        new T.Quaternion().setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          d.normalize(),
        ),
      );
      a.lerp(b, 0.5);
      part(geo, color, a.x, a.y, a.z);
    };
    section(
      [
        [0.84, 0.16, 0.11],
        [0.96, 0.168, 0.12],
        [1.28, 0.18, 0.127],
        [1.37, 0.188, 0.112],
        [1.415, 0.08, 0.073],
      ],
      shirt,
    );
    section(
      [
        [1.4, 0.053, 0.057],
        [1.51, 0.054, 0.062],
        [1.535, 0.077, 0.081],
        [1.605, 0.093, 0.098],
        [1.7, 0.084, 0.088],
      ],
      skin,
    );
    section(
      [
        [1.624, 0.096, 0.102, -0.004],
        [1.686, 0.1, 0.104, -0.006],
        [1.72, 0.061, 0.067],
      ],
      variant === 0 ? "#65283c" : hair,
    );
    if (variant === 0) box(0, 1.655, 0.098, 0.159, 0.016, 0.114, "#65283c");
    if (variant === 1) box(0, 1.565, -0.122, 0.071, 0.14, 0.074, hair, -0.18);
    box(0, 1.137, -0.139, 0.235, 0.351, 0.129, bag, 0.05);
    for (const side of [-1, 1]) {
      const z = riding ? side * 0.13 : side * 0.054,
        x = side * (riding ? 0.052 : 0.093);
      const i = (side + 1) / 2;
      const knee = joint?.("shin", i) ?? [x, 0.405, z * 0.66],
        ankle = joint?.("foot", i) ?? [x, 0.065, z];
      limb([side * 0.089, 0.89, 0], knee, 0.093, 0.066, denim);
      limb(knee, ankle, 0.067, 0.045, denim);
      if (joint) {
        const heel = joint("foot", i, -0.04),
          tilt = Math.atan2(ankle[2] - heel[2], ankle[1] - heel[1]);
        box(
          heel[0],
          heel[1] - 0.035 * Math.sin(tilt),
          heel[2] + 0.035 * Math.cos(tilt),
          0.111,
          0.082,
          0.226,
          "#c5c2b8",
          tilt,
        );
      } else box(x, 0.041, z + 0.035, 0.111, 0.082, 0.226, "#c5c2b8");
      const shoulder = [side * 0.186, 1.351, 0],
        elbow = joint?.("forearm", i) ?? [
          side * 0.219,
          1.096,
          riding ? -0.021 : side * 0.032,
        ];
      const hand = riding
        ? [side * 0.183, 0.99, 0.245]
        : joint?.("forearm", i, -0.25) ??
          [side * 0.236, 0.837, side * 0.051 + 0.026];
      const cuff = shoulder.map((v, i) => v + (elbow[i] - v) * 0.63);
      limb(shoulder, cuff, 0.067, 0.064, shirt);
      limb(cuff, elbow, 0.048, 0.042, skin);
      limb(elbow, hand, 0.044, 0.029, skin);
    }
  });
}
export function studentRig(articulated = false) {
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
    foot: [],
  };
  function joint(key, parent, x, y) {
    const bone = new T.Group();
    bone.position.set(x, y, 0);
    parent.add(bone);
    bones[key].push(bone);
    return bone;
  }
  let shoulderParent = torso;
  if (articulated) {
    bones.chest = [];
    bones.head = [];
    shoulderParent = joint("chest", torso, 0, 0.95);
    joint("head", shoulderParent, 0, 0.55);
  }
  for (const s of [-1, 1]) {
    const arm = joint(
      "upperArm",
      shoulderParent,
      s * 0.192,
      articulated ? 0.434 : 1.384,
    );
    joint("forearm", arm, 0, -0.268);
    const hip = joint("thigh", torso, s * 0.098, 0.905);
    const knee = joint("shin", hip, 0, -0.443);
    joint("foot", knee, 0, -0.356);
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
  localTorso = new T.Matrix4(),
  localChest = new T.Matrix4();
export function grip(
  arm,
  elbow,
  side,
  inverseChest = localTorso,
  steering = 0,
) {
  const forearmLength = 0.252,
    upperLength = 0.268;
  reach
    .set(
      side * 0.188 * Math.cos(steering) - 0.053 * Math.sin(steering),
      1.19,
      0.3 - side * 0.188 * Math.sin(steering) - 0.053 * Math.cos(steering),
    )
    .applyMatrix4(inverseChest)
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
const ankleTarget = new T.Vector3(),
  leg = {},
  rest = {};
function deckStance(hip, knee, foot, side, pitch) {
  // Solve to two staggered shoe positions on the deck. The ankle is 65 mm above the sole.
  ankleTarget
    .set(side * 0.047, 0.213 + ankleHeight, side * 0.148 - 0.04)
    .applyMatrix4(localTorso);
  const forward = ankleTarget.z - hip.position.z,
    down = hip.position.y - ankleTarget.y;
  solveLeg(down, forward, leg);
  hip.rotation.set(leg.thigh, 0, 0);
  knee.rotation.set(leg.knee, 0, 0);
  foot.rotation.set(-pitch - leg.thigh - leg.knee, 0, 0);
}
const pelvis = new T.Vector3(),
  hipOffset = [new T.Vector3(), new T.Vector3()],
  level = new T.Quaternion(),
  limb = new T.Quaternion(),
  shoeAngle = new T.Quaternion(),
  euler = new T.Euler();
const calm = { time: 0, seed: 0 };
// A repeatable value between -1 and 1 that gives each person their own habits.
const habit = (seed, n) =>
  seed ? (((Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1 * 2 - 1 : 0;

// Both legs are posed against the ground, then expressed in the moving pelvis,
// so hip sway and rotation never drag a planted shoe sideways.
function stand(rig, phase, amount, run, life) {
  const { bones } = rig,
    t = bones.torso[0],
    chest = bones.chest?.[0],
    head = bones.head?.[0];
  const cycle = phase / (2 * Math.PI),
    idle = 1 - amount;
  // The right leg leads at zero and carries the body through the next half turn.
  const lead = Math.cos(phase) * amount,
    bear = Math.sin(phase) * amount;
  // At rest the weight settles over one hip and the other knee relaxes.
  const settle = (0.45 + 0.55 * habit(life.seed, 1)) * idle;
  const pitch = 0.015 * amount + 0.075 * run,
    yaw = (0.075 + 0.05 * run) * lead,
    roll = -0.042 * bear + 0.038 * settle;
  t.rotation.set(pitch, yaw, roll);
  level.copy(t.quaternion).invert();
  pelvis.set(
    (-0.021 + 0.01 * run) * bear + 0.021 * settle,
    0,
    0,
  );
  let highest = -Infinity;
  for (let i = 0; i < 2; i++) {
    const hip = bones.thigh[i];
    hip.position.x = (i * 2 - 1) * 0.094;
    hipOffset[i].set(hip.position.x, 0, 0).applyQuaternion(t.quaternion);
    highest = Math.max(highest, hipOffset[i].y);
  }
  let sole = Infinity;
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1,
      offset = hipOffset[i];
    const track = side * T.MathUtils.lerp(0.098, 0.062 - 0.036 * run, amount);
    const splay = Math.asin((track - pelvis.x - offset.x) / 0.8);
    legCycle(cycle + i * 0.5, run, leg);
    if (idle > 0) {
      const free = Math.max(0, -side * settle);
      solveLeg(
        (0.797 + offset.y - highest) / Math.cos(splay),
        0.012 * side * (1 - Math.abs(settle)) + 0.055 * free - offset.z,
        rest,
      );
      leg.thigh = T.MathUtils.lerp(rest.thigh, leg.thigh, amount);
      leg.knee = T.MathUtils.lerp(rest.knee, leg.knee, amount);
      leg.shoe *= amount;
    }
    const shin = leg.thigh + leg.knee;
    limb.setFromEuler(euler.set(leg.thigh, 0, splay, "ZXY"));
    bones.thigh[i].quaternion.copy(level).multiply(limb);
    bones.shin[i].rotation.set(leg.knee, 0, 0);
    limb.setFromEuler(euler.set(shin, 0, splay, "ZXY")).invert();
    shoeAngle.setFromEuler(
      euler.set(leg.shoe, side * (0.11 - 0.07 * run), 0, "YXZ"),
    );
    bones.foot[i].quaternion.copy(limb).multiply(shoeAngle);
    sole = Math.min(
      sole,
      offset.y -
        (thighLength * Math.cos(leg.thigh) + calfLength * Math.cos(shin)) *
          Math.cos(splay) -
        soleDrop(leg.shoe),
    );
  }
  // The lower shoe always carries the weight, which gives the hips their rise and fall.
  pelvis.y = -sole + run * amount * flight(cycle);
  t.position
    .set(0, -hipHeight, 0)
    .applyQuaternion(t.quaternion)
    .add(pelvis);

  const breath = Math.sin(life.time * 1.65 + life.seed);
  let slope = pitch;
  if (chest) {
    chest.rotation.set(
      0.02 * amount + 0.085 * run + 0.011 * breath + 0.02 * habit(life.seed, 2),
      -yaw - (0.095 + 0.12 * run) * lead,
      -roll * 1.15,
    );
    slope += chest.rotation.x;
    // Eyes stay on the path, with an occasional look around.
    const glance =
      life.seed &&
      Math.sin(life.time * 0.31 + life.seed * 2.1) *
        Math.sin(life.time * 0.173 + life.seed) *
        (0.2 + 0.45 * idle);
    head.rotation.set(
      -0.8 * slope + 0.045 * habit(life.seed, 3) + 0.05 * Math.abs(glance),
      -0.9 * (yaw + chest.rotation.y) + glance,
      -0.8 * (roll + chest.rotation.z),
    );
  }
  const vigour = 1 + 0.28 * habit(life.seed, 4);
  for (let i = 0; i < 2; i++) {
    const side = i * 2 - 1;
    // Each arm swings with the opposite leg and trails it slightly.
    const back = Math.cos(phase - 0.2 + i * Math.PI) * amount;
    const swing = T.MathUtils.lerp(
      (0.03 + 0.31 * back) * vigour,
      0.16 + 0.66 * back,
      run,
    );
    const ahead = amount ? (amount - back) * 0.5 : 0;
    bones.upperArm[i].rotation.set(
      swing + (0.03 - 0.03 * side) * idle - slope,
      -side * 0.3 * run * ahead,
      side * (0.085 + 0.006 * breath + 0.05 * run),
    );
    bones.forearm[i].rotation.set(
      T.MathUtils.lerp(
        -0.2 - 0.04 * side * idle - 0.27 * ahead * vigour,
        -1.42 - 0.3 * ahead,
        run * amount,
      ),
      0,
      0,
    );
  }
}

// All street-level players and students share this rig and distance-driven phase.
export function studentPose(
  rig,
  phase,
  amount,
  riding,
  lean = 0,
  bump = 0,
  tuck = 0,
  run = 0,
  life = calm,
) {
  const { bones } = rig,
    t = bones.torso[0],
    chest = bones.chest?.[0],
    head = bones.head?.[0];
  if (!riding && tuck <= 0) stand(rig, phase, amount, run, life);
  else {
    t.position.set(0, riding ? 0.14 : -0.035, riding ? -0.05 : 0);
    t.rotation.set(
      riding ? 0.049 : tuck * 0.29,
      0,
      riding ? lean * 0.055 + bump * 0.085 : tuck * 0.09,
    );
    chest?.rotation.set(riding ? 0.12 + 0.05 * bump : 0, 0, 0);
    head?.rotation.set(
      riding ? -0.11 : 0,
      riding && life.seed
        ? 0.24 * Math.sin(life.time * 0.43 + life.seed) * Math.sin(life.time * 0.19)
        : 0,
      0,
    );
    if (riding) {
      t.updateMatrix();
      localTorso.copy(t.matrix).invert();
      if (chest) {
        chest.updateMatrix();
        localChest.multiplyMatrices(t.matrix, chest.matrix).invert();
      }
    }
    for (let i = 0; i < 2; i++) {
      const side = i * 2 - 1,
        hip = bones.thigh[i],
        knee = bones.shin[i],
        foot = bones.foot[i];
      const arm = bones.upperArm[i],
        elbow = bones.forearm[i];
      hip.position.x = side * (riding ? 0.051 : 0.094);
      if (riding) {
        deckStance(hip, knee, foot, side, t.rotation.x);
        grip(arm, elbow, side, chest ? localChest : localTorso);
      } else {
        hip.rotation.set(-tuck * (0.72 + 0.34 * side), 0, 0);
        knee.rotation.set(0.07 + tuck * (1.1 - 0.22 * side), 0, 0);
        foot.rotation.set(-0.23 * tuck, 0, 0);
        arm.rotation.set(
          (-1.08 + side * 0.28) * tuck,
          side * tuck * 0.25,
          side * (0.07 + 0.91 * tuck),
        );
        elbow.rotation.set(-0.16 - 0.82 * tuck, 0, 0);
      }
    }
  }
  rig.root.updateMatrixWorld(true);
}
export function addStudentMeshes(rig, parts, material) {
  for (const key of Object.keys(rig.bones))
    for (const bone of rig.bones[key]) {
      const mesh = new T.Mesh(parts[key], material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      bone.add(mesh);
    }
}
