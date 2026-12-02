import * as T from "three";
import { playerScooter } from "./traffic-models.js";
import { studentParts, studentRig, addStudentMeshes } from "./students.js";
import { PlayerMotion } from "./player-motion.js";

export function createPlayer(scene, shirtColor = "#732f40", variant = 0, look) {
  const root = new T.Group(),
    rig = studentRig(true),
    paint = new T.MeshLambertMaterial({ vertexColors: true });
  root.visible = false;
  scene.add(root);
  root.add(rig.root);
  // The navigation camera uses -Z forward. All human and vehicle assets use +Z.
  rig.root.rotation.y = Math.PI;
  addStudentMeshes(rig, studentParts(variant, shirtColor, look, true), paint);
  const wheels = playerScooter(paint),
    scooter = wheels.root;
  scooter.rotation.y = Math.PI;
  scooter.castShadow = true;
  root.add(scooter);
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 64;
  const ctx = shadowCanvas.getContext("2d"),
    fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  fade.addColorStop(0, "rgba(40,34,28,.5)");
  fade.addColorStop(1, "rgba(40,34,28,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const contactTexture = new T.CanvasTexture(shadowCanvas);
  contactTexture.colorSpace = T.SRGBColorSpace;
  const contact = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: contactTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.028;
  root.add(contact);
  const motion = new PlayerMotion(rig);
  return {
    root,
    setLook(variant, shirt, look) {
      const parts = studentParts(variant, shirt, look, true);
      for (const [key, bones] of Object.entries(rig.bones)) {
        const meshes = bones.flatMap((bone) =>
          bone.children.filter((child) => child.isMesh),
        );
        const old = meshes[0]?.geometry;
        for (const mesh of meshes) mesh.geometry = parts[key];
        old?.dispose();
      }
    },
    showDroppedScooter(drop) {
      if (!drop) {
        root.add(scooter);
        scooter.position.set(0, 0, 0);
        scooter.rotation.set(0, Math.PI, 0);
        scooter.visible = false;
        return;
      }
      scene.add(scooter);
      scooter.position.set(drop.x, drop.y + 0.21, drop.z);
      scooter.rotation.set(0, drop.yaw + Math.PI, 1.26, "YXZ");
      scooter.visible = true;
    },
    pose(
      position,
      yaw,
      travel,
      riding,
      steer,
      fall,
      kick = 0,
      dt,
      scooterSpeed,
    ) {
      root.position.copy(position);
      root.rotation.y = yaw;
      const settling = motion.update(
        dt,
        travel,
        riding,
        steer,
        fall,
        kick,
        scooterSpeed,
      );
      rig.root.rotation.set(
        fall?.pitch || 0,
        Math.PI,
        fall?.roll || (riding ? motion.bank : 0),
        "YXZ",
      );
      rig.root.position.y = (fall?.height || 0) + 0.18 * (fall?.tuck || 0);
      if (scooter.parent === root) {
        scooter.visible = riding && !fall;
        scooter.rotation.set(0, Math.PI, motion.bank, "YXZ");
        wheels.fork.rotation.y = motion.steer;
        wheels.front.rotation.x = wheels.rear.rotation.x = motion.wheel;
      }
      contact.scale.set(0.75, riding ? 1.36 : 0.72, 1);
      return settling;
    },
  };
}
