import { storeyDatum } from "./district-architecture.js";
import { roadsideFixtures } from "./roadside-fixtures.js";
import roadsidePosts from "./roadside-posts.json" with { type: "json" };
import trafficRules from "./traffic-rules.json" with { type: "json" };
import { campusWater } from "./water.js";
import { sceneLighting } from "./scene-lighting.js";
import { campusRoadPaint } from "./road-paint.js";
import { furnitureGeometries } from "./street-furniture.js";
import { lawn, pondPlantings } from "./lawn.js";
import * as T from "three";
import { plantTrees } from "./trees.js";
import { instanceLayer, fillLayer } from "./instances.js";
import { asset } from "./assets.js";
import { parkedCars } from "./parking.js";
import {
  configureSurfaces,
  setWindowLight,
  groundGrain,
  setSurfaceQuality,
  buildingFacade,
  fieldTexture,
} from "./materials.js";
import { addLandmarks } from "./architecture.js";
import { updateLandmarkDetail } from "./landmarks/model.js";
import drive from "./university-drive.json" with { type: "json" };
import { addUniversityDrive } from "./landmarks/university-drive.js";
import { addNorthgate, northgateBlocked, northgateCars } from "./landmarks/northgate.js";
import { commonsDining, commonsFurnitureBlocked, prepareCommons } from "./landmarks/commons.js";
import { academicApproach, plazaObstacle } from "./landmarks/academic-plaza.js";
import { addCushing } from "./landmarks/cushing.js";
import { addRudder } from "./landmarks/rudder.js";
import { addOmTower } from "./landmarks/om-tower.js";
import { addOmNeighbors } from "./landmarks/om-neighbors.js";
import { addOmSite, omFurnitureBlocked, omParkedCars } from "./landmarks/om-site.js";
import { addWilliams } from "./landmarks/williams.js";
import { addBushLibrary } from "./landmarks/bush-library.js";
import { addBushPlaza, bushPlazaBlocked } from "./landmarks/bush-plaza.js";
import { addWallMonument, wallMonumentBlocked, wallMonumentSite } from "./landmarks/wall-monument.js";
import { prepareDixieChicken, addDixieChicken } from "./landmarks/dixie-chicken.js";
import { addPlazaDetails } from "./plaza.js";
import { surveyedStructures } from "./structures.js";
import { detailedBuildings, markDetailedBuildings } from "./detailed-buildings.js";
import { campusExteriors } from "./exteriors.js";
import { campusPhotography } from "./photography.js";
import { groundTiles } from "./ground-tiles.js";
import { districtTerrain, districtBuildings } from "./district.js";
import { inWorld, regionalGround, terrainHeight, wallFoot } from "./world.js";

const SIZE = 3200,
  HALF = SIZE / 2,
  TILE = 800,
  CELLS = 201;
const base = "/data/";
async function fetchAsset(path, format) {
  const response = await fetch(asset(base + path));
  if (!response.ok)
    throw Error("Unable to load " + path + " (" + response.status + ")");
  return response[format]();
}
async function compressed(name) {
  if (typeof DecompressionStream !== "undefined") {
    try {
      const res = await fetch(asset(base + name + ".json.gz"));
      if (!res.ok) throw Error("Missing compressed map");
      // Browsers already decode static hosts that send Content-Encoding: gzip.
      if (res.headers.get("Content-Encoding")?.toLowerCase() === "gzip")
        return await res.json();
      return await new Response(
        res.body.pipeThrough(new DecompressionStream("gzip")),
      ).json();
    } catch {
      /* Static hosts can also serve the uncompressed dataset. */
    }
  }
  return fetchAsset(name + ".json", "json");
}
// The photo-based models are an enhancement: without them the surveyed shells
// and map outlines still draw every building.
async function detailedMesh() {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const res = await fetch(asset(base + "detailed-buildings.bin.gz"));
    if (!res.ok) return null;
    const bytes = await res.arrayBuffer(), head = new Uint8Array(bytes, 0, 2);
    if (head[0] !== 0x1f || head[1] !== 0x8b) return bytes;
    return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  } catch {
    return null;
  }
}
export async function fetchMap() {
  const [data, area, routes, detail, structureIndex, detailedIndex, detailedPoints] = await Promise.all([
    compressed("campus"),
    compressed("area"),
    fetchAsset("transit.json", "json"),
    compressed("campus-detail"),
    fetchAsset("structure-mesh.json", "json"),
    fetchAsset("detailed-buildings.json", "json").catch(() => null),
    detailedMesh(),
  ]);
  const detailedExteriors = new Set([
    "Taco Bell",
    "McDonald's",
    "Cushing Memorial Library",
    "Commons",
    "Rudder Tower",
    "Jack K. Williams Administration Building",
  ]);
  const omShells = new Set(["Eller Oceanography and Meteorology Building", "Teague Building", "Animal Industries Building"]);
  for (const building of data.buildings) {
    if (building.n === "Academic Building") building.s = "stone";
    if (building.n === "Commons") prepareCommons(building);
    if (omShells.has(building.n)) building.replacementShell = true;
    if (building.replacementShell || detailedExteriors.has(building.n)) building.customExterior = true;
  }
  const indoorCars = new Set(drive.interiorCars);
  const indoorTrees = new Set(drive.interiorTrees);
  data.cars = data.cars.filter((_, i) => !indoorCars.has(i));
  // The plaza model supplies both of the trees flanking the Sully monument.
  data.trees = data.trees.filter(([x, z], i) => !indoorTrees.has(i) && !(x === 91 && z === -201));
  data.cars.push(...northgateCars, ...omParkedCars);
  data.detail = detail;
  data.fixtures = detail.fixtures;
  for (const [i, h] of Object.entries(detail.heights)) area.buildings[i][2] = h;
  data.extraBuildings = [...area.buildings, ...detail.buildings].map(
    ([n, s, h, r]) => ({
      n,
      s,
      r: r.map((ring) => ring.map(([x, z]) => [x, z, h])),
      outer: true,
    }),
  );
  // The anonymous survey footprint remains collidable under the custom carillon.
  const tower = data.extraBuildings.find((b) =>
    ringContains(b.r[0], -243.7, 66.6),
  );
  if (tower) tower.customExterior = true;
  const library = data.extraBuildings.find(b => b.n === "George Bush Presidential Library & Museum");
  if (library) library.customExterior = true;
  // The enclosed walkway between Evans Library and its annex spans the plaza.
  const bridge = data.buildings.find(
    (b) => !b.n && ringContains(b.r[0], 325.9, -338.8),
  );
  if (bridge) {
    bridge.soffit = bridge.r[0][0][2] - 4.2;
    bridge.s = "glass";
  }
  data.buildings.push(...data.extraBuildings);
  data.structureIndex = structureIndex;
  for (const [i] of structureIndex.objects)
    data.buildings[i].surveyModel = true;
  for (const { index, rings, top, frontage } of drive.buildings) {
    let building;
    if (rings) {
      building = {
        n: frontage.label,
        s: "brick",
        r: rings.map((ring) => ring.map(([x, z]) => [x, z, top])),
      };
      data.buildings.push(building);
    } else {
      building = data.buildings[index];
      if (building.surveyModel || building.customExterior) continue;
      if (top !== undefined) {
        for (const ring of building.r)
          for (const vertex of ring) vertex[2] = top;
      }
    }
    building.customExterior = true;
    building.frontage = frontage;
  }
  prepareDixieChicken(data.buildings);
  if (detailedIndex && detailedPoints?.byteLength === detailedIndex.vertices * 10) {
    data.detailedIndex = detailedIndex;
    data.detailedPoints = detailedPoints;
    markDetailedBuildings(data.buildings, detailedIndex);
  }
  data.land.push(...area.land);
  const nodes = area.nodes.map(([x, z, control]) => [
    x * 0.1,
    z * 0.1,
    control || 0,
  ]);
  data.roads = area.ways.map(([kind, flags, limit, ...ids]) => [
    kind,
    ids.map((i) => nodes[i]),
    flags,
  ]);
  data.network = { nodes, ways: area.ways, lanes: area.lanes || {}, trafficRules };
  data.boundary = area.boundary;
  data.routes = routes;
  return data;
}
async function loadTexture(loader, file, anisotropy) {
  const tex = await loader.loadAsync(asset(base + file));
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}
function groundSampler(grid) {
  return (x, z) => {
    const i = T.MathUtils.clamp((x + HALF) / 16, 0, CELLS - 1.001),
      j = T.MathUtils.clamp((z + HALF) / 16, 0, CELLS - 1.001);
    const a = Math.floor(i),
      b = Math.floor(j),
      dx = i - a,
      dz = j - b,
      k = b * CELLS + a;
    return (
      ((grid[k] * (1 - dx) + grid[k + 1] * dx) * (1 - dz) +
        (grid[k + CELLS] * (1 - dx) + grid[k + CELLS + 1] * dx) * dz) *
      0.01
    );
  };
}
function geometry(positions, uvs, indices) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  if (uvs) g.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  if (indices) g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function addSurface(scene, g, mat, shadow = true) {
  const mesh = new T.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = shadow;
  scene.add(mesh);
  return mesh;
}
function terrain(scene, ground, tiles, horizon, indices) {
  let offset = 0;
  const levels = [];
  for (let k = 0; k < 16; k++) {
    const col = k % 4,
      row = Math.floor(k / 4),
      g = new T.PlaneGeometry(TILE, TILE, 50, 50);
    const count = indices[offset++];
    const fine = g.index,
      coarse = new T.BufferAttribute(
        indices.subarray(offset, offset + count),
        1,
      );
    offset += count;
    g.rotateX(-Math.PI / 2);
    g.translate(-1200 + col * TILE, 0, -1200 + row * TILE);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    g.setIndex(coarse);
    levels.push({
      g,
      fine,
      coarse,
      x: col * TILE - 1200,
      z: row * TILE - 1200,
    });
    addSurface(scene, g, tiles[k], false);
  }
  const pos = [
    -8000, -65, -8000, -8000, -65, 8000, 8000, -65, 8000, 8000, -65, -8000,
  ];
  const uv = [0, 1, 0, 0, 1, 0, 1, 1],
    idx = [0, 1, 2, 0, 2, 3];
  // Join the measured ground to the distant mosaic along each outside edge.
  for (const axis of [0, 1])
    for (const sign of [-1, 1]) {
      for (let j = 0; j <= 200; j++) {
        const n = j * 16 - HALF,
          x = axis ? n : sign * HALF,
          z = axis ? sign * HALF : n;
        const q = pos.length / 3;
        for (const y of [ground(x, z), -65]) {
          pos.push(x, y, z);
          uv.push((x + 8000) / 16000, 1 - (z + 8000) / 16000);
        }
        if (j < 200) idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }
  const backdrop = addSurface(scene, geometry(pos, uv, idx), horizon, false);
  backdrop.renderOrder = 900;
  return (eye, nearGround) => {
    for (const tile of levels) {
      const close =
        nearGround &&
        Math.abs(eye.x - tile.x) < 520 &&
        Math.abs(eye.z - tile.z) < 520;
      tile.g.setIndex(close ? tile.fine : tile.coarse);
    }
  };
}
function roofs(scene, verts, indices, materials, buildings, drop) {
  // Surveyed shells have retired atlas spans. Teague and other replacement
  // shells with a baked roof use the face centroid and their current footprint.
  const replacements = buildings.filter(b => b.replacementShell && !b.surveyModel);
  drop = [...drop, ...drive.replacedRoofs].sort((a, b) => a[0] - b[0]);
  let span = 0;
  const batches = Array.from({ length: 16 }, () => ({ p: [], uv: [] }));
  for (let k = 0; k < indices.length; k += 3) {
    const face = k / 3;
    while (span < drop.length && face >= drop[span][1]) span++;
    if (span < drop.length && face >= drop[span][0]) continue;
    const a = indices[k] * 3,
      b = indices[k + 1] * 3,
      c = indices[k + 2] * 3;
    const cx = (verts[a] + verts[b] + verts[c]) / 30,
      cz = (verts[a + 2] + verts[b + 2] + verts[c + 2]) / 30;
    const col = T.MathUtils.clamp(Math.floor((cx + HALF) / TILE), 0, 3),
      row = T.MathUtils.clamp(Math.floor((cz + HALF) / TILE), 0, 3),
      batch = batches[row * 4 + col];
    if (replacements.some(b => ringContains(b.r[0], cx, cz) &&
        !b.r.slice(1).some(hole => ringContains(hole, cx, cz)))) continue;
    for (const s of [a, b, c]) {
      const x = verts[s] * 0.1,
        z = verts[s + 2] * 0.1;
      batch.p.push(x, verts[s + 1] * 0.1 + 0.04, z);
      batch.uv.push((x + HALF) / TILE - col, 1 - ((z + HALF) / TILE - row));
    }
  }
  for (const b of buildings)
    for (const [ring, top] of (b.surveyModel || b.frontage || b.replacementShell ? [] : b.t) || []) {
      const [[x, z]] = ring,
        col = T.MathUtils.clamp(Math.floor((x + HALF) / TILE), 0, 3),
        row = T.MathUtils.clamp(Math.floor((z + HALF) / TILE), 0, 3),
        batch = batches[row * 4 + col];
      const faces = T.ShapeUtils.triangulateShape(
        ring.map(([x, z]) => new T.Vector2(x, -z)),
        [],
      );
      for (const f of faces)
        for (const i of f) {
          const [x, z] = ring[i];
          batch.p.push(x, top + 0.04, z);
          batch.uv.push((x + HALF) / TILE - col, 1 - ((z + HALF) / TILE - row));
        }
    }
  batches.forEach((b, i) => {
    if (b.p.length) addSurface(scene, geometry(b.p, b.uv), materials[i]);
  });
}
function ringContains(r, x, z) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i],
      b = r[j];
    if (
      a[1] > z !== b[1] > z &&
      x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]
    )
      inside = !inside;
  }
  return inside;
}
function architecture(scene, data, ground) {
  const batches = new Map(),
    coping = new Map(),
    collision = new Map();
  for (const b of [
    ...data.buildings,
    ...data.land
      .filter(([kind]) => kind === 0)
      .map(([, ring]) => ({ r: [ring], water: true })),
  ]) {
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (const [x, z] of b.r[0]) {
      minX = Math.min(x, minX);
      minZ = Math.min(z, minZ);
      maxX = Math.max(x, maxX);
      maxZ = Math.max(z, maxZ);
    }
    if (b.soffit === undefined)
      for (let ix = Math.floor(minX / 50); ix <= Math.floor(maxX / 50); ix++)
        for (
          let iz = Math.floor(minZ / 50);
          iz <= Math.floor(maxZ / 50);
          iz++
        ) {
          const key = ix + "," + iz;
          if (!collision.has(key)) collision.set(key, []);
          collision.get(key).push(b);
        }
    if (
      b.surveyModel ||
      b.customExterior ||
      b.detailed ||
      b.water ||
      b.outer ||
      b.n === "Kyle Field" ||
      b.n === "Reed Arena"
    )
      continue;
    if (!batches.has(b.s)) batches.set(b.s, { p: [], uv: [] });
    const batch = batches.get(b.s);
    const col = Math.floor(((minX + maxX) * 0.5 + 1600) / 400),
      row = Math.floor(((minZ + maxZ) * 0.5 + 1600) / 400);
    const cell = col + "," + row;
    if (!coping.has(cell)) coping.set(cell, []);
    const copingVerts = coping.get(cell);
    const surfaces = b.r.map((ring) => ({ ring, floor: b.soffit }));
    if (b.soffit !== undefined) {
      const ring = b.r[0],
        outline = ring.map(([x, z]) => new T.Vector2(x, -z));
      for (const face of T.ShapeUtils.triangulateShape(outline, [])) {
        for (const i of face)
          copingVerts.push(ring[i][0], b.soffit, ring[i][1]);
      }
    }
    for (const [points, h] of b.t || [])
      surfaces.push({
        ring: points.map(([x, z]) => [x, z, h]),
        floor: b.r[0][0][2],
      });
    for (const { ring, floor } of surfaces) {
      let dist = 0;
      for (let i = 0; i < ring.length; i++) {
        const [x, z, top] = ring[i],
          [nx, nz, end] = ring[(i + 1) % ring.length];
        const y = floor ?? wallFoot(ground, x, z, nx, nz),
          yy = y,
          L = Math.hypot(nx - x, nz - z);
        if (L < 0.05) continue;
        // Both sides share the same absolute storey grid, including on slopes.
        const u = dist / 11,
          uu = (dist + L) / 11,
          level = floor ?? storeyDatum(b, ground);
        batch.p.push(
          x,
          y,
          z,
          nx,
          yy,
          nz,
          nx,
          end,
          nz,
          x,
          y,
          z,
          nx,
          end,
          nz,
          x,
          top,
          z,
        );
        batch.uv.push(
          u,
          (y - level) / 3.8,
          uu,
          (yy - level) / 3.8,
          uu,
          (end - level) / 3.8,
          u,
          (y - level) / 3.8,
          uu,
          (end - level) / 3.8,
          u,
          (top - level) / 3.8,
        );
        const width = 0.19,
          vx = (width * (nz - z)) / L,
          vz = (-width * (nx - x)) / L;
        copingVerts.push(
          x + vx,
          top - 0.48,
          z + vz,
          nx + vx,
          end - 0.48,
          nz + vz,
          nx + vx,
          end + 0.11,
          nz + vz,
          x + vx,
          top - 0.48,
          z + vz,
          nx + vx,
          end + 0.11,
          nz + vz,
          x + vx,
          top + 0.11,
          z + vz,
        );
        dist += L;
      }
    }
  }
  for (const [style, b] of batches)
    addSurface(scene, geometry(b.p, b.uv), buildingFacade(style));
  const copingMaterial = new T.MeshLambertMaterial({
    color: 0xc7bca8,
    side: T.DoubleSide,
  });
  const copingMeshes = [];
  for (const vertices of coping.values()) {
    if (!vertices.length) continue;
    const g = geometry(vertices);
    g.computeBoundingSphere();
    copingMeshes.push(addSurface(scene, g, copingMaterial));
  }
  const lastCopingEye = new T.Vector3(Infinity, Infinity, Infinity);
  let lastCopingQuality;
  function updateCoping(eye, quality) {
    if (lastCopingQuality === quality &&
        (quality === "ultra" || eye.distanceToSquared(lastCopingEye) < 4 ** 2)) return;
    lastCopingQuality = quality;
    lastCopingEye.copy(eye);
    const range = quality === "mobile" ? 180 : 420;
    for (const mesh of copingMeshes) {
      const { center, radius } = mesh.geometry.boundingSphere;
      mesh.visible =
        quality === "ultra" ||
        eye.distanceToSquared(center) < (radius + range) ** 2;
    }
  }
  const passages = new Map();
  for (const [kind, line, flags] of data.roads) {
    if (!(flags & 16)) continue;
    const radius = [1.6, 2.6, 4, 5.5, 7][kind];
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i - 1],
        [xx, zz] = line[i];
      const dx = xx - x,
        dz = zz - z,
        length2 = dx * dx + dz * dz;
      if (!length2) continue;
      for (
        let col = Math.floor((Math.min(x, xx) - radius) / 50);
        col <= Math.floor((Math.max(x, xx) + radius) / 50);
        col++
      )
        for (
          let row = Math.floor((Math.min(z, zz) - radius) / 50);
          row <= Math.floor((Math.max(z, zz) + radius) / 50);
          row++
        ) {
          const key = col + "," + row;
          if (!passages.has(key)) passages.set(key, []);
          passages.get(key).push({ x, z, dx, dz, length2, radius });
        }
    }
  }
  // Survey wall planes can sit outside the simplified map outline.
  const wallCells = new Map();
  for (const b of data.buildings) {
    for (const [[x, z], [u, v]] of b.groundWalls || []) {
      const wall = {
        x,
        z,
        dx: u - x,
        dz: v - z,
        length2: (u - x) ** 2 + (v - z) ** 2,
      };
      for (
        let i = Math.floor((Math.min(x, u) - 0.35) / 12);
        i <= Math.floor((Math.max(x, u) + 0.35) / 12);
        i++
      )
        for (
          let j = Math.floor((Math.min(z, v) - 0.35) / 12);
          j <= Math.floor((Math.max(z, v) + 0.35) / 12);
          j++
        ) {
          const key = i + "," + j;
          if (!wallCells.has(key)) wallCells.set(key, []);
          wallCells.get(key).push(wall);
        }
    }
  }
  const contains = (b, x, z) =>
    ringContains(b.r[0], x, z) &&
    !b.r.slice(1).some((h) => ringContains(h, x, z));
  const buildingAt = (x, z) =>
    collision
      .get(Math.floor(x / 50) + "," + Math.floor(z / 50))
      ?.some((b) => !b.water && contains(b, x, z)) ?? false;
  const blocked = (x, z) => {
    if (!inWorld(x, z, 2)) return true;
    const key = Math.floor(x / 50) + "," + Math.floor(z / 50);
    const nearby = collision.get(key);
    for (const wall of wallCells.get(
      Math.floor(x / 12) + "," + Math.floor(z / 12),
    ) || []) {
      const { x: ax, z: az, dx, dz, length2 } = wall;
      const t = T.MathUtils.clamp(
        ((x - ax) * dx + (z - az) * dz) / length2,
        0,
        1,
      );
      if ((ax + t * dx - x) ** 2 + (az + t * dz - z) ** 2 < 0.35 ** 2)
        return true;
    }
    if (!nearby?.some((b) => contains(b, x, z))) return false;
    return !passages.get(key)?.some((p) => {
      const t = T.MathUtils.clamp(
        ((x - p.x) * p.dx + (z - p.z) * p.dz) / p.length2,
        0,
        1,
      );
      return (
        (p.x + t * p.dx - x) ** 2 + (p.z + t * p.dz - z) ** 2 < p.radius ** 2
      );
    });
  };
  function roofAt(x, z) {
    let top = ground(x, z);
    for (const b of collision.get(Math.floor(x / 50) + "," + Math.floor(z / 50)) || []) {
      if (b.water || !contains(b, x, z)) continue;
      for (const point of b.r[0]) if (Number.isFinite(point[2])) top = Math.max(top, point[2]);
      for (const [, height] of b.t || []) top = Math.max(top, height);
    }
    return top;
  }
  return { blocked, buildingAt, roofAt, updateCoping };
}
function streetDetails(scene, data, ground, lighting, graph) {
  const groups = new Map(),
    obj = new T.Object3D();
  function add(kind, x, y, z, w, h, d, color, rot = 0) {
    if (!groups.has(kind)) groups.set(kind, []);
    obj.position.set(x, y, z);
    obj.scale.set(w, h, d);
    obj.rotation.set(0, rot, 0);
    obj.updateMatrix();
    groups
      .get(kind)
      .push({ x, z, matrix: obj.matrix.clone(), color: new T.Color(color) });
  }
  const inTravelLane = (x, z) => graph.nearby(x, z, 20).some(
    ({ e, d }) => e.kind > 0 && d < e.halfWidth + 0.45,
  );
  function lamp(x, z) {
    if (inTravelLane(x, z)) return;
    add("lamp", x, ground(x, z), z, 1, 1, 1, "#ffffff");
    lighting.addLamp(x, z);
  }
  function bench(x, z, rot = 0) {
    if (inTravelLane(x, z)) return;
    add("bench", x, ground(x, z), z, 1, 1, 1, "#ffffff", rot);
  }
  for (const [type, x, z] of data.fixtures) {
    const y = ground(x, z);
    if (type === "bollard") {
      add("c", x, y + 0.41, z, 0.16, 0.82, 0.16, "#585b53");
      add("c", x, y + 0.72, z, 0.166, 0.075, 0.166, "#c7bc99");
    }
    if (type === "waste_basket") add("basket", x, y, z, 1, 1, 1, "#ffffff");
    if (type === "fire_hydrant") add("hydrant", x, y, z, 1, 1, 1, "#ffffff");
    if (type === "drinking_water") {
      add("b", x, y + 0.46, z, 0.35, 0.92, 0.32, "#808a83");
      add("c", x, y + 0.94, z, 0.42, 0.075, 0.42, "#acb2a8");
    }
    if (type === "street_lamp") lamp(x, z);
    if (type === "bench") bench(x, z);
    if (type === "flagpole") add("c", x, y + 5.8, z, 0.1, 11.6, 0.1, "#a4a49c");
    if (type === "bicycle_parking") {
      for (let k = -2; k <= 2; k++) {
        const postX = x + k * 0.72,
          floor = ground(postX, z);
        for (const side of [-1, 1])
          add(
            "c",
            postX,
            floor + 0.3,
            z + side * 0.33,
            0.028,
            0.6,
            0.028,
            "#7b8481",
          );
        add("rack-arch", postX, floor + 0.6, z, 1, 1, 1, "#7b8481");
      }
    }
  }
  // Follow continuous pedestrian ways. Surveyed poles take priority over
  // reconstructed fixtures, including on west-campus avenues.
  const used = new Map(),
    grid = 18,
    key = (x, z) => Math.floor(x / grid) + "," + Math.floor(z / grid);
  function record(x, z) {
    const k = key(x, z);
    if (!used.has(k)) used.set(k, []);
    used.get(k).push([x, z]);
  }
  for (const item of groups.get("lamp") || []) record(item.x, item.z);
  function occupied(x, z) {
    for (const dx of [-grid, 0, grid])
      for (const dz of [-grid, 0, grid])
        if (
          (used.get(key(x + dx, z + dz)) || []).some(
            ([xx, zz]) => Math.hypot(x - xx, z - zz) < 16,
          )
        )
          return true;
    return false;
  }
  let placed = 0;
  for (const [kind, path, flags] of data.roads) {
    if (kind !== 0 || !(flags & 2) || flags & 16) continue;
    let next = 20;
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [xx, zz] = path[i],
        dx = xx - x,
        dz = zz - z,
        len = Math.hypot(dx, dz);
      for (; next < len; next += 40) {
        const px = x + (dx * next + dz * 2.15) / len,
          pz = z + (dz * next - dx * 2.15) / len;
        if (
          occupied(px, pz) ||
          !data.boundary.some((r) => ringContains(r, px, pz))
        )
          continue;
        record(px, pz);
        lamp(px, pz);
        if (++placed % 10 === 0)
          bench(
            px + (dz * 0.88) / len,
            pz - (dx * 0.88) / len,
            Math.atan2(dz, -dx),
          );
      }
      next -= len;
    }
  }
  bench(61, -233, 0.7);
  bench(82, -240, 0.7);
  const box = new T.BoxGeometry(1, 1, 1),
    cylinder = new T.CylinderGeometry(1, 1, 1, 8),
    rackArch = new T.TorusGeometry(0.33, 0.028, 6, 12, Math.PI).rotateY(
      Math.PI / 2,
    );
  const layers = new Map();
  const material = new T.MeshLambertMaterial();
  const furniture = furnitureGeometries(),
    finish = new T.MeshLambertMaterial({ vertexColors: true });
  const lantern = finish.clone();
  lantern.onBeforeCompile = (shader) => {
    shader.uniforms.lampPower = lighting.night;
    shader.fragmentShader =
      "uniform float lampPower;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance+=vec3(2.1,1.08,.35)*lampPower*smoothstep(.40,.64,vColor.r);",
      );
  };
  for (const [kind, items] of groups) {
    const prop = furniture[kind],
      paint = kind === "lamp" ? lantern : finish;
    const geometry =
      prop?.near ??
      (kind === "b" ? box : kind === "rack-arch" ? rackArch : cylinder);
    layers.set(kind, {
      near: instanceLayer(
        scene,
        geometry,
        prop ? paint : material,
        items.length,
      ),
      far: prop ? instanceLayer(scene, prop.far, paint, items.length) : null,
    });
  }
  const detailRange = { mobile: 35, balanced: 48, high: 72, ultra: 110 };
  let lastX = Infinity,
    lastZ = Infinity,
    lastRadius = -1,
    lastQuality;
  return (eye, altitude, quality) => {
    const radius = altitude > 110 ? 0 : quality === "mobile" ? 135 : 260;
    if (
      radius === lastRadius &&
      quality === lastQuality &&
      Math.hypot(eye.x - lastX, eye.z - lastZ) < 10
    )
      return;
    lastRadius = radius;
    lastQuality = quality;
    lastX = eye.x;
    lastZ = eye.z;
    const nearSquared = detailRange[quality] ** 2;
    for (const [kind, items] of groups) {
      const layer = layers.get(kind),
        near = [],
        far = [];
      if (radius)
        for (const item of items) {
          const ds = (item.x - eye.x) ** 2 + (item.z - eye.z) ** 2;
          if (ds >= radius * radius) continue;
          if (layer.far && ds > nearSquared) far.push(item);
          else near.push(item);
        }
      fillLayer(layer.near, near, !layer.far);
      if (layer.far) fillLayer(layer.far, far, false);
    }
  };
}
export async function createCampus(
  world,
  renderer,
  data,
  profile,
  invalidate,
  sky,
  graph,
) {
  const scene = new T.Group();
  world.add(scene);
  const manager = new T.LoadingManager();
  let texturesReady = Promise.resolve(),
    finishTextures;
  manager.onStart = () => {
    texturesReady = new Promise((resolve) => {
      finishTextures = resolve;
    });
  };
  manager.onLoad = () => finishTextures();
  const loader = new T.TextureLoader(manager),
    aniso = Math.min(12, renderer.capabilities.getMaxAnisotropy());
  configureSurfaces(loader, aniso, profile, invalidate, sky);
  let small = profile === "mobile" || profile === "balanced";
  const initialSamples = small ? Math.min(4, aniso) : aniso;
  const [
    heightmap,
    rv,
    ri,
    terrainIndex,
    treeTex,
    horizon,
    atlas,
    field,
    regionHeight,
    regionAtlas,
    structureMesh,
    landscape,
    treeShape,
  ] = await Promise.all([
    fetchAsset("elevation.bin", "arrayBuffer"),
    fetchAsset("roof-vertices.bin", "arrayBuffer"),
    fetchAsset("roof-indices.bin", "arrayBuffer"),
    fetchAsset("terrain.bin", "arrayBuffer"),
    loadTexture(
      loader,
      small ? "tree-atlas-small.webp" : "tree-atlas.webp",
      initialSamples,
    ),
    loadTexture(
      loader,
      small ? "surroundings-small.webp" : "surroundings.webp",
      initialSamples,
    ),
    loadTexture(loader, "campus-aerial.webp", initialSamples),
    loadTexture(loader, "field.webp", initialSamples).catch(() =>
      fieldTexture(),
    ),
    fetchAsset("area-height.bin", "arrayBuffer"),
    loadTexture(loader, "area-aerial.webp", initialSamples),
    fetchAsset("structure-mesh.bin", "arrayBuffer"),
    loadTexture(loader, "campus-landscape.webp", initialSamples),
    loadTexture(loader, "tree-atlas-shape.webp", initialSamples),
  ]);
  treeShape.colorSpace = T.NoColorSpace;
  const ground = terrainHeight(
    regionalGround(
      new Int16Array(regionHeight),
      groundSampler(new Int16Array(heightmap)),
    ),
  );
  const lighting = sceneLighting(scene, ground, data.buildings, data.cars);
  const water = campusWater(world, renderer, ground, data.land);
  const photography = campusPhotography(invalidate, aniso);
  const grain = groundGrain();
  const tiles = groundTiles(
    loader,
    atlas,
    regionAtlas,
    grain,
    aniso,
    invalidate,
    photography,
    lighting,
    landscape,
    sky,
    water.uniforms,
  );
  const horizonMaterial = new T.MeshLambertMaterial({
    map: horizon,
    color: new T.Color(0.90, 0.78, 0.66),
    side: T.DoubleSide,
  });
  const updateTerrain = terrain(
    scene,
    ground,
    tiles.materials,
    horizonMaterial,
    new Uint16Array(terrainIndex),
  );
  roofs(
    scene,
    new Int16Array(rv),
    new Uint32Array(ri),
    tiles.roofs,
    data.buildings,
    data.structureIndex.replacedRoofs,
  );
  const cameraArm = surveyedStructures(
    scene,
    data,
    structureMesh,
    tiles.roofs,
    ground,
  );
  detailedBuildings(scene, data, data.detailedPoints, tiles.roofs, ground);
  delete data.detailedPoints;
  const {
    blocked: buildingBlocked,
    buildingAt,
    roofAt,
    updateCoping,
  } = architecture(scene, data, ground);
  const updateAreaTerrain = districtTerrain(
    scene,
    ground,
    landscape,
    tiles.materials,
  );
  const updateAreaBuildings = districtBuildings(
    scene,
    data.extraBuildings.filter((b) => !b.surveyModel && !b.customExterior && !b.detailed),
    ground,
    tiles.roofs,
  );
  const multisampled = renderer.getContext().getContextAttributes().antialias;
  const { treeMaterial, updateTrees, regionReady } = plantTrees(
    scene,
    data.trees,
    ground,
    treeTex,
    treeShape,
    () => fetchAsset("area-trees.bin", "arrayBuffer"),
    invalidate,
    lighting,
    multisampled,
    new Set(drive.interiorRegionalTrees),
  );
  let revision = 0;
  function updateTextureQuality(quality) {
    const compact = quality === "mobile" || quality === "balanced";
    if (compact === small) return;
    small = compact;
    const version = ++revision;
    for (const [material, name] of [
      [treeMaterial, "tree-atlas"],
      [horizonMaterial, "surroundings"],
    ]) {
      loadTexture(
        loader,
        name + (compact ? "-small" : "") + ".webp",
        compact ? Math.min(4, aniso) : aniso,
      )
        .then((texture) => {
          if (revision !== version) {
            texture.dispose();
            return;
          }
          material.map.dispose();
          material.map = texture;
          invalidate();
        })
        .catch(() => {
          /* The current atlas remains usable. */
        });
    }
  }
  const grass = lawn(scene, photography, ground, lighting, landscape, multisampled, grain);
  const reeds = pondPlantings(scene, data.land, ground, lighting);
  const landmarks = new T.Group();
  scene.add(landmarks);
  addNorthgate(landmarks, data, ground);
  addUniversityDrive(landmarks, data.buildings.filter((b) => b.frontage), ground);
  addDixieChicken(landmarks, ground);
  const updateAcademic = academicApproach(scene, data.buildings.find(b => b.n === "Academic Building"), ground, loader, invalidate, aniso);
  const updateCommons = commonsDining(scene, ground, loader, invalidate, aniso);
  const museum = new T.Group();
  scene.add(museum);
  const monumentSite = wallMonumentSite(ground);
  // Keep the survey shell and collision data available campus-wide. Build
  // the detailed west entrance and sculpture only on the first approach.
  const nearMuseum = p => (p.x + 1052) ** 2 + (p.z - 1921) ** 2 < 900 ** 2;
  const cushing = addCushing(landmarks, data, ground);
  addRudder(landmarks, data, ground);
  addOmTower(landmarks, data, ground);
  addOmNeighbors(landmarks, data, ground);
  addOmSite(landmarks, ground, lighting);
  const williams = addWilliams(landmarks, data, ground);
  const updateExteriors = campusExteriors(scene, data, ground);
  const updateFixtures = streetDetails(scene, data, ground, lighting, graph);
  const updatePaint = campusRoadPaint(scene, data, ground, lighting, graph.controls);
  const updateCars = parkedCars(scene, data.cars, ground);
  const { fieldY, updateSeating, portico } = addLandmarks(
    scene,
    ground,
    world,
    field,
  );
  const updatePlaza = addPlazaDetails(scene, data, ground);
  function onField(x, z) {
    const dx = x - 175.4,
      dz = z - 416.9,
      c = Math.cos(0.694),
      s = Math.sin(0.694);
    return Math.abs(c * dx - s * dz) < 32 && Math.abs(s * dx + c * dz) < 63;
  }
  const walkHeight = (x, z) =>
    onField(x, z)
      ? fieldY
      : Math.max(
          ground(x, z),
          portico.height(x, z),
          cushing.height(x, z),
          williams.height(x, z),
          monumentSite.height(x, z),
        );
  const blocked = (x, z) =>
    !onField(x, z) &&
    (plazaObstacle(x, z) || commonsFurnitureBlocked(x, z) || omFurnitureBlocked(x, z) || northgateBlocked(x, z) || portico.blocked(x, z) || williams.blocked(x, z) ||
      bushPlazaBlocked(x, z) || wallMonumentBlocked(x, z) || buildingBlocked(x, z));
  const updateSignals = roadsideFixtures(scene, ground, graph.controls, roadsidePosts, blocked);
  let academicReady, commonsReady;
  const updateView = (p, focus, walking, quality, clock = 0) => {
    academicReady = updateAcademic(p, quality);
    commonsReady = updateCommons(p, quality);
    museum.visible = nearMuseum(p) || nearMuseum(focus);
    if (museum.visible) {
      if (!museum.children.length) {
        addBushLibrary(museum, data, ground);
        addBushPlaza(museum, data.fixtures, ground);
        addWallMonument(museum, monumentSite);
      }
      updateLandmarkDetail(museum, p, quality);
    }
    updateLandmarkDetail(landmarks, p, quality);
    lighting.update(p, focus, quality);
    photography.update(p, focus, quality, ground);
    grass(p, quality);
    reeds(p, quality);
    updateTextureQuality(quality);
    setSurfaceQuality(quality);
    updateAreaTerrain(tiles.update(p, focus, quality));
    updateAreaBuildings(p, focus, quality);
    updateTrees(p, focus, quality);
    updateSeating(p, quality);
    updateTerrain(p, walking || p.y - ground(p.x, p.z) < 45);
    // The stadium bowl occludes the surrounding campus at pitch level.
    scene.visible = !(walking && onField(focus.x, focus.z));
    if (scene.visible) {
      const altitude = p.y - ground(p.x, p.z);
      updateExteriors(p, quality);
      updateCoping(p, quality);
      updateCars?.(p, focus, altitude, quality);
      updateFixtures(p, altitude, quality);
      updateSignals(p, altitude, quality, clock);
      updatePaint(p, quality);
      updatePlaza(p, focus, walking, quality, photography.photo.value !== null);
    }
  };
  return {
    ground,
    walkHeight,
    blocked,
    buildingAt,
    roofAt,
    cameraArm,
    updateView,
    async prepareView(eye, focus, quality) {
      updateView(eye, focus, false, quality);
      await Promise.all([tiles.prepare(), photography.ready, regionReady(), commonsReady, academicReady]);
      await texturesReady;
    },
    onField,
    sidewalk: photography.sidewalk,
    updateWater: water.update,
    setLighting(dir, night, veil = 0) {
      water.invalidate();
      lighting.setLight(dir, night, veil);
      setWindowLight(night);
    },
  };
}
