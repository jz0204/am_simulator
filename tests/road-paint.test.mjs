import assert from "node:assert/strict";
import test from "node:test";
import { terrainHeight } from "../src/world.js";
import { Group, Vector3 } from "three";
import { campusRoadPaint, laneStripes } from "../src/road-paint.js";

test("lane separators follow road direction and skip single lanes and covered ways", () => {
  const twoWay = laneStripes(3, 1, 4);
  assert.deepEqual(
    twoWay.map((stripe) => stripe.slice(2)),
    [
      [true, false],
      [false, true],
      [false, true],
      [true, false],
    ],
  );
  assert.ok(twoWay[1][0] < 0 && twoWay[2][0] > 0);
  assert.deepEqual(
    laneStripes(3, 9, 3).map((stripe) => stripe.slice(2)),
    [
      [true, false],
      [true, false],
    ],
  );
  for (const args of [
    [3, 9, 1],
    [1, 1, 2],
    [0, 6, 2],
    [3, 17, 2],
    [2, 1, undefined],
  ])
    assert.deepEqual(laneStripes(...args), []);
});

test("paint stops before intersecting traffic and stays on the graded terrain", () => {
  const scene = new Group();
  const network = {
    nodes: [
      [-30, 0],
      [0, 0],
      [30, 0],
      [0, 30],
    ],
    ways: [
      [3, 1, 12, 0, 1, 2],
      [2, 1, 8, 1, 3],
    ],
  };
  const ground = (x, z) => 4 + x * 0.04 + z * 0.02;
  const update = campusRoadPaint(scene, { network, fixtures: [] }, ground, {
    shadeMaterial() {},
  });
  update(new Vector3(0, 6, 0), "high");
  assert.ok(scene.children.length > 0);
  for (const mesh of scene.children) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i);
      assert.ok(Math.abs(x) >= 5);
      assert.ok(Math.abs(p.getY(i) - ground(x, z) - 0.026) < 0.0001);
    }
  }
  update(new Vector3(1300, 1000, 1300), "mobile");
  assert.equal(scene.children.length, 0);
});

test("navigation and paint use the same diagonal as the visible terrain", () => {
  const height = terrainHeight((x, z) => (x * z) / 256);
  assert.equal(height(0, 0), 0);
  assert.equal(height(8, 8), 0);
  assert.equal(height(12, 12), 0.5);
  assert.equal(height(-8, -8), 0);
  assert.equal(height(16, 16), 1);
});
