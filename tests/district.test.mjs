import test from "node:test";
import { Scene, Vector3 } from "three";
import { campusExteriors } from "../src/exteriors.js";
import assert from "node:assert/strict";
import {
  dressDistrictBuilding,
  districtProfile,
  storeyDatum,
} from "../src/district-architecture.js";

const vertices = [
  [-195.9, 2633.4],
  [-207, 2622.8],
  [-216.1, 2632.1],
  [-206, 2642.2],
];
const home = () => ({
  n: "",
  s: "small",
  outer: true,
  r: [vertices.map(([x, z]) => [x, z, 4])],
});
const area = (points) =>
  Math.abs(
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2,
  );

test("a mapped home's four roof slopes cover its footprint and respect courtyard openings", () => {
  const house = home(),
    faces = [];
  const batch = {
    fittings: () => batch,
    polygon(points, color, shingles) {
      if (shingles === true) faces.push(points);
    },
  };
  const triangles = [
    [0, 1, 2],
    [2, 3, 0],
  ];
  assert.equal(districtProfile(house).use, "home");
  assert.equal(
    dressDistrictBuilding(house, () => 0, batch, triangles),
    true,
  );
  assert.ok(faces.every((face) => face.flat().every(Number.isFinite)));
  const total = faces.reduce(
    (a, face) => a + area(face.map(([x, y, z]) => [x, z])),
    0,
  );
  assert.ok(Math.abs(total - area(vertices)) < 0.00001);
  const highest = Math.max(...faces.flat().map((p) => p[1]));
  assert.ok(highest > 5 && highest <= 6.43);
  house.r.push([
    [-205.2, 2633, 4],
    [-206.5, 2633, 4],
    [-206.5, 2634.3, 4],
    [-205.2, 2634.3, 4],
  ]);
  assert.equal(
    dressDistrictBuilding(house, () => 0, batch, triangles),
    false,
  );
});

test("the storey grid follows the lowest terrain crossing while windows share a single elevation", () => {
  const building = {
    r: [
      [
        [0, 0, 9],
        [32, 0, 9],
        [32, 12, 9],
        [0, 12, 9],
      ],
    ],
  };
  const ground = (x, z) => Math.abs(x - 16) * 0.1 + z * 0.025;
  assert.equal(storeyDatum(building, ground), -0.18);
  assert.equal(storeyDatum(building, ground), -0.18);
});

test("named outer survey panels keep their mapped facade when no door was observed", () => {
  const surveyed = {
    ...home(),
    n: "Pump House",
    s: "small",
    surveyModel: true,
    elevations: [
      {
        a: [0, 0],
        b: [7, 0],
        side: 1,
        bottom: 0,
        top: 4,
        datum: 0,
        baseU: 0,
        bayScale: 1,
      },
    ],
  };
  const scene = new Scene(),
    ground = () => 0;
  const update = campusExteriors(
    scene,
    {
      buildings: [surveyed],
      detail: { doors: [], curbs: [], rails: [], lines: [], fountains: [] },
    },
    ground,
  );
  update(new Vector3(3, 2, 5), "high");
  assert.ok(scene.children.some((mesh) => mesh.count > 0));
});
