import * as T from "three";
import { model, rod } from "./model-geometry.js";

const iron = "#424e49",
  rim = "#647066",
  wood = ["#8c6848", "#967657", "#9b7853", "#8b694e"];
function tube(points, radius) {
  return new T.TubeGeometry(
    new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
    12,
    radius,
    6,
    false,
  );
}
function bench() {
  return model((box, cylinder, part) => {
    for (let i = 0; i < 6; i++)
      box(0, 0.472, -0.219 + i * 0.082, 1.88, 0.045, 0.072, wood[i % 4]);
    for (let i = 0; i < 3; i++)
      box(
        0,
        0.625 + i * 0.118,
        0.225 + i * 0.022,
        1.88,
        0.093,
        0.042,
        wood[(i + 1) % 4],
        0.16,
      );
    for (const x of [-0.7, 0.7]) {
      for (const z of [-0.151, 0.17]) {
        box(x, 0.027, z, 0.142, 0.045, 0.136, iron);
        part(
          rod([x, 0.046, z], [x, 0.432, z * 0.86], 0.028, 0.021, 6),
          iron,
          0,
          0,
          0,
        );
      }
      box(x, 0.423, 0, 0.073, 0.055, 0.515, rim);
      part(
        tube(
          [
            [x, 0.438, -0.18],
            [x, 0.635, -0.18],
            [x, 0.687, -0.105],
            [x, 0.697, 0.145],
            [x, 0.62, 0.2],
          ],
          0.021,
        ),
        iron,
        0,
        0,
        0,
      );
      part(
        rod([x, 0.43, 0.17], [x, 0.966, 0.284], 0.029, 0.023),
        iron,
        0,
        0,
        0,
      );
      for (let i = 0; i < 3; i++)
        cylinder(
          x,
          0.625 + i * 0.118,
          0.197 + i * 0.022,
          0.008,
          0.008,
          0.01,
          rim,
          0,
          Math.PI / 2,
        );
    }
    box(0, 0.363, 0.026, 1.44, 0.062, 0.055, iron);
  });
}
function lamp() {
  return model((b, c, p) => {
    const profile = [
      [0.006, 0.2],
      [0.05, 0.2],
      [0.075, 0.17],
      [0.17, 0.157],
      [0.2, 0.138],
      [0.48, 0.128],
      [0.58, 0.11],
      [0.63, 0.119],
      [0.68, 0.09],
      [5.45, 0.064],
      [5.53, 0.1],
      [5.61, 0.085],
    ];
    p(
      new T.LatheGeometry(
        profile.map(([y, r]) => new T.Vector2(r, y)),
        12,
      ),
      iron,
      0,
      0,
      0,
    );
    c(0, 5.68, 0, 0.205, 0.093, 0.14, rim, 0, 0, 8);
    c(0, 5.966, 0, 0.302, 0.196, 0.45, "#e1d6b5", 0, 0, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      p(
        rod(
          [Math.sin(a) * 0.198, 5.73, Math.cos(a) * 0.198],
          [Math.sin(a) * 0.305, 6.195, Math.cos(a) * 0.305],
          0.013,
          0.015,
          5,
        ),
        iron,
        0,
        0,
        0,
      );
    }
    c(0, 6.214, 0, 0.331, 0.319, 0.062, iron, 0, 0, 6);
    c(0, 6.309, 0, 0.082, 0.343, 0.15, rim, 0, 0, 6);
    c(0, 6.416, 0, 0.021, 0.075, 0.103, iron);
  });
}
function hydrant() {
  return model((b, c, p, oval) => {
    const red = "#a8513c",
      brass = "#ad9568";
    c(0, 0.08, 0, 0.202, 0.23, 0.15, red, 0, 0, 12);
    c(0, 0.39, 0, 0.161, 0.17, 0.52, red, 0, 0, 12);
    c(0, 0.68, 0, 0.214, 0.214, 0.07, red, 0, 0, 12);
    oval(0, 0.736, 0, 0.385, 0.188, 0.385, red);
    c(0, 0.84, 0, 0.065, 0.066, 0.083, brass, 0, 0, 5);
    for (const side of [-1, 1]) {
      c(side * 0.177, 0.535, 0, 0.087, 0.101, 0.124, red, Math.PI / 2);
      c(side * 0.253, 0.535, 0, 0.095, 0.095, 0.061, brass, Math.PI / 2);
      c(side * 0.291, 0.535, 0, 0.044, 0.044, 0.032, red, Math.PI / 2, 0, 5);
    }
    c(0, 0.44, 0.161, 0.117, 0.115, 0.12, red, 0, Math.PI / 2);
    c(0, 0.44, 0.232, 0.107, 0.114, 0.047, brass, 0, Math.PI / 2, 10);
  });
}
function basket() {
  return model((b, c, p) => {
    c(0, 0.46, 0, 0.286, 0.229, 0.78, "#363d35", 0, 0, 16);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      p(
        rod(
          [0.245 * Math.sin(a), 0.12, 0.245 * Math.cos(a)],
          [0.304 * Math.sin(a), 0.824, 0.304 * Math.cos(a)],
          0.015,
          0.018,
          5,
        ),
        rim,
        0,
        0,
        0,
      );
    }
    for (const [y, r] of [
      [0.1, 0.24],
      [0.3, 0.259],
      [0.8, 0.299],
      [0.858, 0.303],
    ])
      p(new T.TorusGeometry(r, 0.025, 5, 20), iron, 0, y, 0, Math.PI / 2);
    c(0, 0.758, 0, 0.28, 0.25, 0.067, "#292f2b", 0, 0, 16);
  });
}
export function furnitureGeometries() {
  return {
    bench: {
      near: bench(),
      far: model((b) => {
        b(0, 0.47, 0, 1.88, 0.08, 0.5, wood[0]);
        b(0, 0.77, 0.24, 1.88, 0.32, 0.056, wood[1], 0.16);
        for (const x of [-0.7, 0.7]) b(x, 0.23, 0, 0.09, 0.46, 0.34, iron);
      }),
    },
    lamp: {
      near: lamp(),
      far: model((b, c) => {
        c(0, 2.86, 0, 0.07, 0.13, 5.72, iron, 0, 0, 6);
        c(0, 5.96, 0, 0.3, 0.19, 0.48, "#e1d6b5", 0, 0, 6);
        c(0, 6.28, 0, 0.07, 0.33, 0.16, rim, 0, 0, 6);
      }),
    },
    hydrant: {
      near: hydrant(),
      far: model((b, c) => {
        c(0, 0.43, 0, 0.16, 0.2, 0.82, "#a8513c");
        b(0, 0.54, 0, 0.56, 0.15, 0.16, "#ad9568");
      }),
    },
    basket: {
      near: basket(),
      far: model((b, c) => c(0, 0.45, 0, 0.3, 0.24, 0.82, iron, 0, 0, 8)),
    },
  };
}
