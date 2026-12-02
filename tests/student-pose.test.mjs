import assert from "node:assert/strict";
import test from "node:test";
import { Box3, MeshBasicMaterial, Vector3 } from "three";
import {
  addStudentMeshes,
  studentParts,
  studentPose,
  studentRig,
} from "../src/students.js";

test("both palms stay on the scooter grips while turning and crossing a bump", () => {
  const rig = studentRig();
  for (const [steer, bump] of [
    [0, 0],
    [-1, 0.8],
    [1, 0.8],
  ]) {
    studentPose(rig, 2, 0.7, true, steer, bump);
    rig.bones.forearm.forEach((arm, i) => {
      const palm = arm.localToWorld(new Vector3(0, -0.251, 0.022));
      const grip = new Vector3((i * 2 - 1) * 0.188, 1.19, 0.247);
      assert.ok(palm.distanceTo(grip) < 0.002);
    });
  }
  studentPose(rig, 0, 0, false);
  const standing = studentRig();
  studentPose(standing, 0, 0, false);
  for (const key of Object.keys(standing.bones))
    rig.bones[key].forEach((bone, i) => {
      assert.ok(bone.matrixWorld.equals(standing.bones[key][i].matrixWorld));
    });
});

test("standing shoes meet the terrain at the navigation origin", () => {
  const rig = studentRig();
  addStudentMeshes(rig, studentParts(0, "#732f40"), new MeshBasicMaterial());
  studentPose(rig, 0, 0, false);
  const bounds = new Box3().setFromObject(rig.root, true);
  assert.ok(Math.abs(bounds.min.y) < 0.003);
});

test("walking transfers support between shoes and a mounted rider plants both feet on the deck", () => {
  const rig = studentRig();
  addStudentMeshes(rig, studentParts(2), new MeshBasicMaterial());
  const bounds = new Box3(),
    lift = [0, 0];
  for (let i = 0; i < 24; i++) {
    studentPose(rig, (i * Math.PI) / 12, 1, false);
    const floor = rig.bones.foot.map((foot, side) => {
      const y = bounds.setFromObject(foot, true).min.y;
      lift[side] = Math.max(lift[side], y);
      return y;
    });
    assert.ok(Math.abs(Math.min(...floor)) < 0.002);
  }
  assert.ok(lift.every((height) => height > 0.06));
  studentPose(rig, 0, 0, true);
  for (const foot of rig.bones.foot) {
    assert.ok(Math.abs(bounds.setFromObject(foot, true).min.y - 0.213) < 0.002);
  }
});
