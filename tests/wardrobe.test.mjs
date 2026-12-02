import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeLook, wardrobe } from "../src/wardrobe.js";
import { studentParts } from "../src/students.js";

test("the original tan-pack preset restores its curls, skin and backpack", () => {
  const look = normalizeLook({ variant: "3", shirt: "#536c4b" });
  assert.equal(look.variant, 2);
  assert.equal(look.skin, 3);
  assert.equal(look.pack, 3);
  assert.equal(look.shirt, "#536c4b");
  assert.deepEqual(normalizeLook(JSON.parse(JSON.stringify(look))), look);
});

test("different clothes, hairstyles and builds change the student's mesh", () => {
  function meshes(fields) {
    const look = normalizeLook({ ...normalizeLook(), ...fields });
    return studentParts(look.variant, look.shirt, look);
  }
  const plain = meshes({});
  for (const [field, part] of Object.entries({
    variant: "torso",
    fit: "torso",
    top: "upperArm",
    bottom: "thigh",
    hair: "torso",
    skin: "forearm",
    pack: "torso",
  })) {
    const attribute = ["hair", "skin", "pack", "bottom", "top"].includes(field)
      ? "color"
      : "position";
    const before = plain[part].attributes[attribute].array;
    for (let i = 1; i < wardrobe[field].length; i++) {
      const changed = meshes({ [field]: i });
      assert.notDeepEqual(
        changed[part].attributes[attribute].array,
        before,
        field + " " + i,
      );
      for (const g of Object.values(changed)) g.dispose();
    }
  }
  for (const g of Object.values(plain)) g.dispose();
});
