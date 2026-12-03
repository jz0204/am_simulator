// Local x follows the long side of the O&M footprint. Positive z faces the
// service court, negative z faces the lawn and its diagonal pedestrian walk.
import * as T from "three";
import { Model } from "./model.js";

const cx = 507.55, cz = -461.2;
const yaw = Math.atan2(31.6, 38.4), c = Math.cos(yaw), s = Math.sin(yaw);
function world(u, v) {
  return [cx + c * u + s * v, cz - s * u + c * v];
}

const benchU = -4.7, rackU = 9.1, furnitureV = -24.0;
export function omFurnitureBlocked(x, z) {
  if ((x - 555.15) ** 2 + (z + 411.60) ** 2 < .84 ** 2) return true;
  const dx = x - cx, dz = z - cz;
  if (Math.abs(dx) > 28 || Math.abs(dz) > 28) return false;
  const u = c * dx - s * dz, v = s * dx + c * dz;
  return Math.abs(v - furnitureV) < 0.46 && Math.abs(u - benchU) < 1.3 ||
    Math.abs(v - furnitureV) < 0.58 && Math.abs(u - rackU) < 1.84;
}

// Static cars use the same geometry, contact shadows and colliders as the
// campus parking layer. Leave the striped service aisle and the door clear.
export const omParkedCars = [
  [-10.8, 25.1, 1], [-7.9, 25.1, 0], [16.0, 25.1, 4], [16.0, 39.3, 5],
].map(([u, v, paint]) => [...world(u, v), yaw, paint]);

export function addOmSite(parent, ground, lighting) {
  const m = new Model({ simplifyAtDistance: true });
  const paving = new Model({ simplifyAtDistance: true });
  const base = ground(cx, cz);
  const grade = (u, v) => ground(...world(u, v)) - base;
  // Follow grade across each slab. Long level boxes would float at the lip
  // of the drive and interfere visually with the original terrain.
  function slab(u, v, width, depth, color, lift) {
    const g = new T.PlaneGeometry(width, depth, Math.ceil(width / 2.2), Math.ceil(depth / 2.2));
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, grade(u + pos.getX(i), v + pos.getZ(i)) + lift);
    }
    g.computeVertexNormals();
    paving.add(g, [u, 0, v], color);
  }

  // Two surveyed planting islands flank the approach. The connector runs
  // through their opening then turns onto the narrow strip at the lobby.
  function limestone(u, v, width, depth, cols, rows) {
    slab(u, v, width, depth, "#a49e90", .051);
    const w = width / cols, d = depth / rows;
    for (let row = 0; row < rows; row++)
      for (let col = 0; col < cols; col++)
        slab(u + (col + .5) * w - width / 2, v + (row + .5) * d - depth / 2,
          w - .027, d - .027, (row + col) % 3 ? "#c9bfab" : "#c4bba7", .060);
  }
  limestone(.5, -16.53, 12.4, 1.66, 6, 1);
  limestone(3.94, -20.14, 4.9, 5.56, 2, 3);
  limestone(2.1, -25.06, 21.4, 4.28, 10, 2);

  for (const [u, v, radius] of [[-9,-19.7,.82],[-6.8,-20.7,.73],[-4.6,-19.5,.88],[-2.1,-20.5,.70],
    [10.7,-19.4,.84],[13,-20.0,.68]]) {
    const y = grade(u, v);
    for (let k = 0; k < 4; k++) {
      const a = k * 2.4 + u;
      const leaves = new T.IcosahedronGeometry(1, 1);
      leaves.scale(radius * .69, .35 + .03 * k, radius * .57);
      m.add(leaves, [u + .42 * Math.sin(a), y + .24, v + .38 * Math.cos(a)],
        ["#5b6948","#65734c","#6e794e","#556546"][k]);
    }
  }

  const by = grade(benchU, furnitureV);
  for (const dx of [-.85,.85])
    m.box(benchU + dx, by + .2, furnitureV, .12,.43,.5,"#474b48");
  for (let k = 0; k < 5; k++)
    m.box(benchU, by + .46, furnitureV - .22 + k * .11, 2.35,.07,.088,"#966c48");
  for (const dx of [-.85,.85])
    m.box(benchU + dx, by + .67, furnitureV + .23, .08,.48,.07,"#474b48");
  for (const h of [.67,.83])
    m.box(benchU, by + h, furnitureV + .23, 2.35,.13,.06,"#966c48");

  for (let i = -1.5; i <= 1.5; i += 1) {
    const u = rackU + i, y = grade(u, furnitureV);
    for (const k of [-1,1]) {
      m.cyl(u, y + .34, furnitureV + k * .4, .042,.042,.65,"#656e6a",8);
      m.cyl(u, y + .073, furnitureV + k * .4, .094,.094,.04,"#646965",8);
    }
    for (let j = 0; j < 6; j++) {
      const point = (n) => [u,y + .66 + .23 * Math.sin(Math.PI * n / 6),
        furnitureV + .4 * Math.cos(Math.PI * n / 6)];
      m.strut(point(j),point(j+1),.042,"#727975",8);
    }
  }

  // Carry the paved service apron through to the mapped access road.
  slab(4.8, 28.65, 41, 14.3, "#686763", .042);
  slab(16, 37.2, 15, 8.85, "#686763", .044);
  for (const [left, count, v] of [[-15.15,5,25.1],[8.75,5,25.1],[8.75,5,39.3]]) {
    const towardWall = v < 30 ? -1 : 1;

    for (let i = 0; i <= count; i++)
      slab(left + 2.9*i, v, .105, 5.55, "#d7d1bb", .061);
    for (let i = 0; i < count; i++) {
      const u = left + 2.9*(i+.5), stop = v + towardWall * 2.1;
      m.box(u, grade(u, stop)+.096, stop, 1.64,.15,.21,"#b2ab99");
    }
  }
  const apron = paving.finish(parent, cx, base, cz, yaw);
  apron.name = "O&M paving and parking stripes";
  for (const mesh of apron.children) {
    mesh.material = lighting.shadeMaterial(mesh.material.clone());
    mesh.castShadow = false;
  }
  const group = m.finish(parent, cx, base, cz, yaw);
  group.name = "O&M lawn approach and service court";
}
