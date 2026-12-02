import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { facade, signage } from "../materials.js";

export const shaded = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
});
const white = new T.Color();
const matrix = new T.Matrix4();
const quat = new T.Quaternion();
const v = new T.Vector3();
const one = new T.Vector3(1, 1, 1);

export class Model {
  constructor({ simplifyAtDistance = false } = {}) {
    this.parts = new Map();
    this.simplifyAtDistance = simplifyAtDistance;
  }
  add(geometry, pos, color, rotation = [0, 0, 0], material = shaded) {
    quat.setFromEuler(new T.Euler(...rotation));
    geometry.applyMatrix4(matrix.compose(v.set(...pos), quat, one));
    if (geometry.index) geometry = geometry.toNonIndexed();
    if (material === shaded) {
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      white.set(color);
      for (let i = 0; i < colors.length; i += 3) white.toArray(colors, i);
      geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    }
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(geometry);
  }
  box(x, y, z, w, h, d, color, rot = 0) {
    this.add(new T.BoxGeometry(w, h, d), [x, y, z], color, [0, rot, 0]);
  }
  cutStone(x, y, z, w, h, d, color) {
    this.add(
      new RoundedBoxGeometry(w, h, d, 1, Math.min(0.055, h * 0.22)),
      [x, y, z],
      color,
    );
  }
  brickwork(x, y, z, w, h, d, rotation = 0) {
    const g = new T.BoxGeometry(w, h, d);
    const { position, normal, uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) {
      const sideX = Math.abs(normal.getX(i)) > 0.5,
        top = Math.abs(normal.getY(i)) > 0.5;
      uv.setXY(
        i,
        (sideX ? position.getZ(i) : position.getX(i)) / 2.9,
        (top ? position.getZ(i) : position.getY(i)) / 2.9,
      );
    }
    this.add(g, [x, y, z], null, [0, rotation, 0], facade("masonry"));
  }
  cyl(x, y, z, rt, rb, h, color, n = 12) {
    this.add(new T.CylinderGeometry(rt, rb, h, n), [x, y, z], color);
  }
  strut(a, b, r, color, n = 6) {
    const dir = new T.Vector3(...b).sub(new T.Vector3(...a));
    const geometry = new T.CylinderGeometry(r, r, dir.length(), n);
    geometry.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        dir.normalize(),
      ),
    );
    this.add(
      geometry,
      a.map((x, i) => (x + b[i]) / 2),
      color,
    );
  }
  sign(x, y, z, w, h, text, rot = 0, bg = "#62313c", fg = "#fff4dd") {
    const mat = new T.MeshLambertMaterial({
      map: signage(
        text,
        bg,
        fg,
        1024,
        Math.max(80, Math.round((1024 * h) / w)),
      ),
      side: T.DoubleSide,
    });
    this.add(new T.PlaneGeometry(w, h), [x, y, z], null, [0, rot, 0], mat);
  }
  finish(parent, x, y, z, angle = 0) {
    const group = new T.Group();
    for (const [mat, geos] of this.parts) {
      let ordered = geos;
      let distantVertices = 0;
      if (this.simplifyAtDistance) {
        const shell = [],
          details = [];
        for (const geometry of geos) {
          geometry.computeBoundingSphere();
          if (geometry.boundingSphere.radius < 0.9) details.push(geometry);
          else {
            shell.push(geometry);
            distantVertices += geometry.attributes.position.count;
          }
        }
        // Keep small ornaments at the end of the same vertex buffer. Changing
        // the draw range drops them at a distance without adding a second mesh.
        ordered = shell.concat(details);
      }
      const combined = mergeGeometries(ordered);
      if (this.simplifyAtDistance)
        combined.userData.distantVertices = distantVertices;
      const m = new T.Mesh(combined, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      geos.forEach((g) => g.dispose());
    }
    group.position.set(x, y, z);
    group.rotation.y = angle;
    parent.add(group);
    return group;
  }
}

export function updateLandmarkDetail(landmarks, eye, quality) {
  const range = quality === "mobile" ? 120 : quality === "ultra" ? 360 : 220;
  for (const group of landmarks.children) {
    const near = eye.distanceToSquared(group.position) < range * range;
    if (group.userData.near === near) continue;
    group.userData.near = near;
    for (const mesh of group.children) {
      const g = mesh.geometry;
      g.setDrawRange(0, near ? Infinity : g.userData.distantVertices);
    }
  }
}
