import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { scooterGeometry } from "./traffic-models.js";

// Coordinates are relative to the student's feet. The student faces local -Z.
export function createPlayer(scene, shirtColor = "#68283d") {
  const root = new T.Group(),
    body = new T.Group(),
    paint = new T.MeshLambertMaterial({ vertexColors: true });
  root.visible = false;
  root.add(body);
  scene.add(root);
  function sculpt(parent, parts) {
    const pieces = parts.map(([shape, color, x, y, z, w, h, d, tilt = 0]) => {
      const geometry =
        shape === "box"
          ? new T.BoxGeometry()
          : new T.SphereGeometry(0.5, 16, 12);
      geometry.scale(w, h, d);
      geometry.rotateX(tilt);
      geometry.translate(x, y, z);
      const c = new T.Color(color),
        values = new Float32Array(geometry.attributes.position.count * 3);
      for (let i = 0; i < values.length; i += 3) c.toArray(values, i);
      geometry.setAttribute("color", new T.BufferAttribute(values, 3));
      return geometry;
    });
    const mesh = new T.Mesh(mergeGeometries(pieces), paint);
    mesh.castShadow = true;
    parent.add(mesh);
    pieces.forEach((p) => p.dispose());
    return mesh;
  }
  const shirt = shirtColor,
    denim = "#36434c",
    skin = "#b97e58",
    hair = "#392a26",
    bag = "#384841";
  sculpt(body, [
    ["oval", denim, 0, 0.91, 0, 0.39, 0.25, 0.27],
    ["oval", shirt, 0, 1.18, 0, 0.53, 0.61, 0.32],
    ["oval", skin, 0, 1.48, -0.01, 0.15, 0.2, 0.15],
    ["oval", skin, 0, 1.65, -0.016, 0.26, 0.32, 0.245],
    ["oval", skin, 0, 1.65, -0.133, 0.064, 0.073, 0.078],
    ["oval", hair, 0, 1.751, 0.004, 0.277, 0.17, 0.27],
    ["oval", hair, 0, 1.677, 0.077, 0.25, 0.18, 0.13],
    ["oval", skin, -0.126, 1.63, 0, 0.041, 0.071, 0.043],
    ["oval", skin, 0.126, 1.63, 0, 0.041, 0.071, 0.043],
    ["oval", "#622d39", 0, 1.79, -0.014, 0.29, 0.12, 0.28],
    ["oval", "#542634", 0, 1.774, -0.14, 0.25, 0.025, 0.19],
    ["oval", bag, 0, 1.2, 0.164, 0.346, 0.48, 0.205],
    ["oval", "#45574d", 0, 1.105, 0.24, 0.28, 0.23, 0.1],
    ["box", "#a78056", 0, 1.23, 0.267, 0.15, 0.018, 0.009],
    ...[-1, 1].flatMap((s) => [
      ["oval", "#293830", s * 0.145, 1.29, -0.05, 0.052, 0.4, 0.24],
      ["oval", "#352b24", s * 0.051, 1.676, -0.126, 0.024, 0.015, 0.015],
    ]),
  ]);
  function pivot(parent, x, y, z) {
    const a = new T.Group();
    a.position.set(x, y, z);
    parent.add(a);
    return a;
  }
  const limbs = [-1, 1].map((side) => {
    const hip = pivot(body, side * 0.102, 0.9, 0),
      knee = pivot(hip, 0, -0.415, 0);
    sculpt(hip, [["oval", denim, 0, -0.2, 0, 0.193, 0.49, 0.209]]);
    sculpt(knee, [
      ["oval", denim, 0, -0.19, 0, 0.148, 0.45, 0.174],
      ["oval", "#ece8d8", 0, -0.368, -0.053, 0.157, 0.115, 0.285],
      ["box", "#b6b5a8", 0, -0.418, -0.048, 0.145, 0.03, 0.255],
    ]);
    const shoulder = pivot(body, side * 0.237, 1.4, 0),
      elbow = pivot(shoulder, side * 0.014, -0.255, 0);
    sculpt(shoulder, [
      ["oval", shirt, 0, -0.08, 0, 0.168, 0.26, 0.18],
      ["oval", skin, 0, -0.206, 0, 0.114, 0.185, 0.13],
    ]);
    sculpt(elbow, [
      ["oval", skin, 0, -0.116, 0, 0.098, 0.257, 0.101],
      ["oval", skin, 0, -0.252, -0.01, 0.09, 0.124, 0.086],
    ]);
    return { side, hip, knee, shoulder, elbow };
  });
  const scooter = new T.Mesh(scooterGeometry(), paint);
  scooter.rotation.y = Math.PI;
  scooter.scale.setScalar(1.13);
  root.add(scooter);
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 64;
  const ctx = shadowCanvas.getContext("2d"),
    fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  fade.addColorStop(0, "rgba(40,34,28,.5)");
  fade.addColorStop(1, "rgba(40,34,28,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const contact = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shadowCanvas),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.028;
  root.add(contact);
  let phase = 0;
  return {
    root,
    pose(position, yaw, travel, riding, steer) {
      phase += Math.min(travel, 0.9) * 3.4;
      root.position.copy(position);
      root.rotation.y = yaw;
      scooter.visible = riding;
      contact.scale.set(0.75, riding ? 1.36 : 0.72, 1);
      const active = travel > 0.0001;
      body.position.set(
        0,
        riding ? 0.208 : active ? Math.abs(Math.sin(phase)) * 0.055 : 0,
        riding ? 0.01 : 0,
      );
      body.rotation.set(
        riding ? -0.06 : active ? -0.085 : 0,
        0,
        riding ? steer * 0.06 : 0,
      );
      for (const { side, hip, knee, shoulder, elbow } of limbs) {
        const stride = active ? Math.sin(phase) * side : 0;
        hip.rotation.x = riding ? side * 0.22 : stride * 0.7;
        knee.rotation.x = riding ? -0.16 : -Math.max(0, -stride) * 0.85;
        shoulder.rotation.x = riding ? 0.57 : -stride * 0.68;
        elbow.rotation.x = riding ? 1.02 : active ? 0.65 : 0.14;
      }
    },
  };
}
