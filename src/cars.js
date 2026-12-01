import * as T from "three";
import { model, rod } from "./model-geometry.js";

// Body stations run from the rear bumper to the nose. The lower edge of each
// side panel follows the wheel openings instead of covering the tyres.
function panel(points, indices, shades) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
  g.setAttribute(
    "uv",
    new T.Float32BufferAttribute(
      points.flatMap(() => [0, 0]),
      2,
    ),
  );
  g.setIndex(indices);
  g.computeVertexNormals();
  if (shades)
    g.setAttribute(
      "color",
      new T.Float32BufferAttribute(
        shades.flatMap((v) => new T.Color(v).toArray()),
        3,
      ),
    );
  return g;
}
function coachwork(tall) {
  const stations = [
    -2.06, -1.87, -1.74, -0.75, -0.28, 0.42, 0.79, 1.72, 1.92, 2.085,
  ];
  for (const axle of [-1.25, 1.22])
    for (let i = 0; i <= 12; i++)
      stations.push(axle + 0.378 * Math.cos((i * Math.PI) / 12));
  stations.sort((a, b) => a - b);
  const points = [],
    indices = [];
  for (const [i, z] of stations.entries()) {
    const end = Math.max(0, (Math.abs(z) - 1.65) / 0.44),
      w = 0.888 - end ** 1.5 * 0.16;
    const hood =
      0.915 +
      0.045 * (tall ? 1 : 0) -
      0.15 * Math.max(0, (z - 0.82) / 1.27) -
      0.083 * Math.max(0, (-z - 1.3) / 0.76);
    const dz = Math.min(Math.abs(z + 1.25), Math.abs(z - 1.22)),
      bottom =
        dz < 0.379
          ? 0.332 + Math.sqrt(Math.max(0, 0.378 ** 2 - dz ** 2))
          : 0.316;
    const ring = [
      [-w * 0.93, bottom],
      [-w, bottom + 0.035],
      [-w, hood - 0.092],
      [-w * 0.935, hood],
      [-w * 0.68, hood + 0.033],
      [0, hood + 0.055],
      [w * 0.68, hood + 0.033],
      [w * 0.935, hood],
      [w, hood - 0.092],
      [w, bottom + 0.035],
      [w * 0.93, bottom],
    ];
    const n = ring.length;
    for (const [x, y] of ring) points.push([x, y, z]);
    if (i)
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n,
          a = (i - 1) * n + j,
          b = (i - 1) * n + k,
          c = i * n + k,
          d = i * n + j;
        indices.push(a, d, b, b, d, c);
      }
  }
  const n = 11,
    k = points.length - n;
  for (let i = 1; i < n - 1; i++)
    indices.push(0, i, i + 1, k, k + i + 1, k + i);
  return panel(points, indices);
}
function windowPane(a, b, c, d) {
  return panel(
    [a, b, c, d],
    [0, 1, 3, 1, 2, 3],
    ["#394c50", "#8ba6af", "#a4b6b8", "#4c6061"],
  );
}
export function carGeometry(tall = false) {
  const high = tall ? 1.62 : 1.41,
    rear = tall ? -1.58 : -1.38,
    roofRear = tall ? -1.42 : -0.83,
    roofFront = 0.39,
    bottom = 0.93 + (tall ? 0.047 : 0),
    white = "#ffffff";
  const low = (s, z) => [s * 0.831, bottom, z],
    top = (s, z) => [s * 0.672, high, z];
  const body = model((box, c, p) => {
    p(coachwork(tall), white, 0, 0, 0);
    p(
      panel(
        [
          top(-1, roofRear),
          top(-1, roofFront),
          top(1, roofFront),
          top(1, roofRear),
          [0, high + 0.047, (roofRear + roofFront) / 2],
        ],
        [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4],
      ),
      white,
      0,
      0,
      0,
    );
    for (const side of [-1, 1]) {
      for (const [a, b] of [
        [low(side, rear), top(side, roofRear)],
        [top(side, roofFront), low(side, 1.05)],
        [top(side, roofRear), top(side, roofFront)],
      ])
        p(rod(a, b, 0.039, 0.043, 6), white, 0, 0, 0);
      box(side * 0.874, bottom - 0.107, -0.71, 0.027, 0.026, 0.143, "#d0cec3");
      box(side * 0.874, bottom - 0.1, 0.39, 0.027, 0.026, 0.143, "#d0cec3");
      box(side * 0.912, bottom + 0.114, 0.662, 0.16, 0.072, 0.152, white);
      if (tall)
        box(side * 0.51, high + 0.063, -0.44, 0.042, 0.047, 1.55, "#717474");
    }
  });
  const trim = model((box, c, p) => {
    for (const s of [-1, 1]) {
      p(
        windowPane(
          low(s, rear),
          top(s, roofRear),
          top(s, roofFront),
          low(s, 1.05),
        ),
        "#ffffff",
        0,
        0,
        0,
      );
      p(rod(low(s, -0.16), top(s, -0.2), 0.033, 0.037, 6), "#343e40", 0, 0, 0);
      p(rod(low(s, rear), low(s, 1.05), 0.013, 0.013, 5), "#b0b5af", 0, 0, 0);
      p(
        rod(
          [s * 0.892, 0.844, -0.16],
          [s * 0.892, 0.38, -0.19],
          0.006,
          0.006,
          4,
        ),
        "#484e4b",
        0,
        0,
        0,
      );
      for (const z of [-1.25, 1.22]) {
        for (const [r, width, color] of [
          [0.329, 0.162, "#303536"],
          [0.213, 0.173, "#717a7d"],
          [0.165, 0.181, "#3c4547"],
        ])
          c(s * 0.814, 0.33, z, r, r, width, color, Math.PI / 2, 0, 18);
        for (let i = 0; i < 7; i++) {
          const a = (i * Math.PI * 2) / 7;
          p(
            rod(
              [s * 0.912, 0.33 + 0.046 * Math.sin(a), z + 0.046 * Math.cos(a)],
              [
                s * 0.912,
                0.33 + 0.181 * Math.sin(a + 0.13),
                z + 0.181 * Math.cos(a + 0.13),
              ],
              0.018,
              0.012,
              5,
            ),
            "#b9c0c0",
            0,
            0,
            0,
          );
        }
        c(
          s * 0.915,
          0.33,
          z,
          0.055,
          0.055,
          0.015,
          "#a8adac",
          Math.PI / 2,
          0,
          10,
        );
      }
      box(s * 0.547, 0.697, 2.081, 0.302, 0.098, 0.03, "#798782");
      box(s * 0.547, 0.716, 2.099, 0.29, 0.033, 0.013, "#eee7c8");
      box(s * 0.633, 0.737, -2.063, 0.218, 0.099, 0.02, "#953e3a");
      box(s * 0.632, 0.764, -2.078, 0.204, 0.024, 0.013, "#de7867");
      box(s * 0.89, 0.366, 0.015, 0.027, 0.045, 1.54, "#485051");
    }
    p(
      windowPane(
        low(-1, 1.05),
        top(-1, roofFront),
        top(1, roofFront),
        low(1, 1.05),
      ),
      white,
      0,
      0,
      0,
    );
    p(
      windowPane(
        low(1, rear),
        top(1, roofRear),
        top(-1, roofRear),
        low(-1, rear),
      ),
      white,
      0,
      0,
      0,
    );
    for (const side of [-1, 1])
      p(
        rod(
          [side * 0.55, bottom + 0.03, 1.017],
          [side * 0.09, bottom + 0.077, 0.961],
          0.009,
          0.009,
          5,
        ),
        "#333b3c",
        0,
        0,
        0,
      );
    box(0, 0.565, 2.093, 0.83, 0.162, 0.024, "#374041");
    for (let i = 0; i < 3; i++)
      box(0, 0.52 + i * 0.045, 2.108, 0.76, 0.009, 0.012, "#929c98");
    box(0, 0.593, -2.074, 0.29, 0.119, 0.024, "#dfdbca");
  });
  return { body, trim };
}
export function distantCarGeometry(tall = false) {
  return model((b) => {
    b(0, 0.63, 0, 1.76, 0.62, 4.1, "#ffffff");
    b(
      0,
      tall ? 1.22 : 1.12,
      -0.18,
      1.43,
      tall ? 0.56 : 0.38,
      tall ? 2.36 : 1.84,
      "#697c80",
    );
  });
}
export function carMaterial() {
  return new T.MeshPhongMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    shininess: 42,
    specular: "#626b6b",
  });
}
