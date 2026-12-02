import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, Scene, Vector3 } from "three";
import { campusExteriors } from "../src/exteriors.js";
import { facadeStyle } from "../src/materials.js";
import { Model, updateLandmarkDetail } from "../src/landmarks/model.js";
import { facadePlanes } from "../src/facade-planes.js";

test("Evans Annex sunshades stay on measured elevations above a sloping entrance", () => {
  const annex = {
    n: "Sterling C. Evans Library Annex",
    s: "brick",
    surveyModel: true,
    elevations: [
      { a: [0, 0], b: [30, 0], side: 1, bottom: -1, top: 14, datum: 0 },
    ],
  };
  const scene = new Scene();
  const ground = (x) => x * 0.2;
  const update = campusExteriors(
    scene,
    {
      buildings: [annex],
      detail: { doors: [], curbs: [], lines: [], rails: [], fountains: [] },
    },
    ground,
  );
  update(new Vector3(15, 4.8, 5), "high");
  const trim = scene.children.filter((mesh) => mesh.count);
  assert.equal(trim.length, 1);
  const matrix = new Matrix4(),
    center = new Vector3(),
    scale = new Vector3();
  for (let i = 0; i < trim[0].count; i++) {
    trim[0].getMatrixAt(i, matrix);
    center.setFromMatrixPosition(matrix);
    scale.setFromMatrixScale(matrix);
    assert.ok(center.y - scale.y / 2 > ground(30) + 2.6);
    assert.ok(center.y + scale.y / 2 < 14);
    assert.equal(scale.x, 30);
  }
  assert.equal(facadeStyle(annex), "library");
  assert.equal(
    facadeStyle({ n: "Sterling C. Evans Library", s: "stone" }),
    "stone",
  );
  update(new Vector3(15, 200, 5), "high");
  assert.ok(scene.children.every((mesh) => mesh.count === 0));
});

test("triangles on a quantized wall share glazing coordinates and a pier return stays solid", () => {
  // 5 cm survey units. The top corners lean slightly to opposite sides of
  // the nominal plane, giving the wall triangles different individual normals.
  const a = [0, 0, 0],
    b = [220, 0, 0],
    c = [220, 100, 1],
    d = [0, 100, -1];
  const e = [220, 0, 20],
    f = [220, 100, 20];
  const points = Int16Array.from([a, b, c, a, c, d, b, e, f, b, f, c].flat());
  const [wallA, wallB, pierA, pierB] = facadePlanes(points, 0, 12);
  assert.equal(wallA, wallB);
  assert.equal(wallA.glazed, true);
  assert.equal(pierA, pierB);
  assert.equal(pierA.glazed, false);
  assert.notEqual(wallA, pierA);
});

test("an open facade frame keeps solid stone across its connected pillars", () => {
  const x = [0, 20, 220, 240],
    y = [0, 20, 220, 240],
    triangles = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      if (i === 1 && j === 1) continue;
      const a = [x[i], y[j], 0],
        b = [x[i + 1], y[j], 0],
        c = [x[i + 1], y[j + 1], 0],
        d = [x[i], y[j + 1], 0];
      triangles.push(a, b, c, a, c, d);
    }
  const faces = facadePlanes(
    Int16Array.from(triangles.flat()),
    0,
    triangles.length,
  );
  const active = faces.filter(Boolean);
  assert.ok(active.length > 0);
  assert.ok(active.every((plane) => !plane.glazed));
});

test("distant landmark batches retain the shell and restore ornaments on approach", () => {
  const landmarks = new Scene();
  const model = new Model({ simplifyAtDistance: true });
  // Add the ornament first to exercise the batch reordering.
  model.box(0, 4, 0, 0.4, 0.5, 0.3, "#ddd4c3");
  model.box(0, 0, 0, 12, 5, 10, "#beb09a");
  const group = model.finish(landmarks, 440, 8, -380);
  const geometry = group.children[0].geometry;
  const eye = new Vector3(440, 8, -230);
  updateLandmarkDetail(landmarks, eye, "mobile");
  assert.equal(group.children.length, 1);
  assert.equal(geometry.drawRange.count, 36);
  const positions = geometry.attributes.position;
  for (let i = 0; i < geometry.drawRange.count; i++)
    assert.ok(Math.abs(positions.getX(i)) === 6);
  updateLandmarkDetail(landmarks, eye, "high");
  assert.equal(geometry.drawRange.count, Infinity);
  assert.equal(positions.count, 72);
});
