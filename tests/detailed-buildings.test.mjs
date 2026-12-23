import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { markDetailedBuildings } from "../src/detailed-buildings.js";

const file = (name) => readFileSync(new URL("../public/data/" + name, import.meta.url));
const index = JSON.parse(file("detailed-buildings.json"));
const raw = gunzipSync(file("detailed-buildings.bin.gz"));
const points = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
const read = (name) => JSON.parse(gunzipSync(file(name + ".json.gz"))).buildings;
const buildings = [
  ...read("campus"),
  ...["area", "campus-detail"].flatMap(read).map(([n]) => ({ n })),
];

test("each detailed model replaces the mapped building of the same name", () => {
  assert.ok(index.buildings.length >= 100);
  markDetailedBuildings(buildings, index);
  const marked = buildings.filter((b) => b.detailed);
  assert.equal(marked.length, index.buildings.length);
  assert.ok(marked.every((b) => (b.n || "") === b.detailed[1]));
});

test("detailed models cover the vertex file exactly and stay near their site", () => {
  const groups = index.buildings.flatMap((b) => b[7]).sort((a, b) => a[2] - b[2]);
  let next = 0;
  for (const [kind, , start, count] of groups) {
    assert.ok(index.kinds[kind]);
    assert.equal(start, next);
    assert.equal(count % 3, 0);
    next += count;
  }
  assert.equal(next, index.vertices);
  assert.equal(points.length, index.vertices * 5);
  for (let i = 0; i < points.length; i += 5) {
    assert.ok(Math.hypot(points[i], points[i + 2]) / 50 < 260);
    assert.ok(points[i + 1] / 50 > -20 && points[i + 1] / 50 < 80);
  }
});
