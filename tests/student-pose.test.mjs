import assert from "node:assert/strict";
import test from "node:test";
import { Box3, MeshBasicMaterial, Vector3 } from "three";
import {
  addStudentMeshes,
  studentParts,
  studentPose,
  studentRig,
} from "../src/students.js";
import { runStride, walkStride } from "../src/gait.js";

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
  // A walker's toes pass a few centimetres above the ground.
  assert.ok(lift.every((height) => height > 0.02 && height < 0.09));
  studentPose(rig, 0, 0, true);
  for (const foot of rig.bones.foot) {
    assert.ok(Math.abs(bounds.setFromObject(foot, true).min.y - 0.213) < 0.002);
  }
});

test("planted shoes stay put while the body walks or runs over them", () => {
  for (const [run, stride, contact] of [
    [0, walkStride, 0.5],
    [1, runStride, 0.26],
  ]) {
    const rig = studentRig(true),
      frames = 200;
    for (let i = 0; i < 2; i++) {
      const spots = [];
      for (let f = 4; f < contact * frames; f++) {
        const cycle = f / frames;
        studentPose(rig, (cycle - i * 0.5) * 2 * Math.PI, 1, false, 0, 0, 0, run);
        // The heel carries the landing, then the shoe rolls over its toe.
        const shoe = rig.bones.foot[i];
        const toe = shoe.localToWorld(new Vector3(0, -0.065, 0.177));
        const heel = shoe.localToWorld(new Vector3(0, -0.065, -0.087));
        if (Math.abs(toe.y) > 0.006 || cycle < 0.12) continue;
        toe.z += cycle * stride;
        spots.push(toe);
        assert.ok(Math.min(toe.y, heel.y) > -0.004);
      }
      assert.ok(spots.length > 10);
      for (const spot of spots) assert.ok(spot.distanceTo(spots[0]) < 0.02);
    }
  }
});

test("arms counter the legs and the head stays on the path", () => {
  const rig = studentRig(true);
  studentPose(rig, 0, 1, false);
  const at = (bone, y) => rig.bones[bone].map((b) => b.localToWorld(new Vector3(0, y, 0)));
  const feet = at("foot", 0),
    hands = at("forearm", -0.25);
  assert.ok(feet[0].z > feet[1].z + 0.3);
  assert.ok(hands[1].z > hands[0].z + 0.2);
  for (let i = 0; i < 12; i++) {
    studentPose(rig, (i * Math.PI) / 6, 1, false);
    const gaze = new Vector3(0, 0, 1).transformDirection(rig.bones.head[0].matrixWorld);
    assert.ok(gaze.z > 0.995);
  }
});

test("people waiting keep both shoes down while they breathe and look around", () => {
  const rig = studentRig(true);
  addStudentMeshes(rig, studentParts(1, undefined, {}, true), new MeshBasicMaterial());
  const bounds = new Box3(),
    looks = new Set();
  for (const seed of [1, 40, 333]) {
    const planted = [];
    for (let time = 0; time < 24; time += 3) {
      studentPose(rig, 1.3, 0, false, 0, 0, 0, 0, { time, seed });
      rig.bones.foot.forEach((foot, i) => {
        assert.ok(Math.abs(bounds.setFromObject(foot, true).min.y) < 0.003);
        const spot = foot.getWorldPosition(new Vector3());
        planted[i] ??= spot;
        assert.ok(spot.distanceTo(planted[i]) < 1e-6);
      });
      looks.add(rig.bones.head[0].rotation.y.toFixed(3));
    }
  }
  assert.ok(looks.size > 12);
});
