import assert from "node:assert/strict";
import test from "node:test";
import { Scene, Texture, Vector3 } from "three";
import { commonsDining } from "../src/landmarks/commons.js";

test("Commons discards a late texture and releases detail only after leaving the buffer zone", async (t) => {
  const path = "/data/materials/commons-lobby.webp";
  globalThis.__AGGIELAND_FILES__ = { [path]: "embedded-atlas" };
  t.after(() => {
    delete globalThis.__AGGIELAND_FILES__;
  });
  const scene = new Scene(),
    requests = [];
  const loader = {
    loadAsync(url) {
      assert.equal(url, "embedded-atlas");
      return new Promise((resolve) => requests.push(resolve));
    },
  };
  const update = commonsDining(
    scene,
    () => 3.6,
    loader,
    () => {},
    4,
  );
  const eye = new Vector3(573, 5, -203);
  const move = (x) => update(eye.setX(573 + x), "mobile");

  move(700);
  assert.equal(requests.length, 0);
  const first = move(25);
  assert.equal(move(80), first);
  move(700);
  let disposals = 0;
  const texture = () => {
    const map = new Texture();
    map.addEventListener("dispose", () => disposals++);
    return map;
  };
  requests[0](texture());
  await first;
  assert.equal(disposals, 1);
  assert.equal(scene.children.length, 1);

  const second = move(80);
  requests[1](texture());
  await second;
  const detail = scene.getObjectByName("Commons lobby and dining terrace");
  assert.equal(detail.children.length, 2);
  move(155);
  assert.equal(detail.parent, scene);
  move(190);
  assert.equal(disposals, 2);
  assert.equal(detail.parent, null);
  assert.equal(scene.children[0].name, "Commons Dining Hall");
});
