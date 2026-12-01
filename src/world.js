// Metres east and south of NAD83 / UTM 14N (754800, 3389800).
export const bounds = { west: -4000, north: -2400, east: 2400, south: 6400 };
export const tileSize = 800;
export const inWorld = (x, z, margin = 0) =>
  x >= bounds.west + margin &&
  x <= bounds.east - margin &&
  z >= bounds.north + margin &&
  z <= bounds.south - margin;
export const tiles = [];
for (let i = 0; i < 16; i++)
  tiles.push({
    x: (i % 4) * 800 - 1200,
    z: Math.floor(i / 4) * 800 - 1200,
    file: "ground-" + i + ".webp",
    core: true,
  });
for (let row = 0; row < 11; row++)
  for (let col = 0; col < 8; col++) {
    if (col >= 3 && col <= 6 && row >= 1 && row <= 4) continue;
    const i = row * 8 + col;
    tiles.push({
      x: bounds.west + (col + 0.5) * 800,
      z: bounds.north + (row + 0.5) * 800,
      file: "area-" + i + ".webp",
      core: false,
    });
  }
export const areaUV = (x, z) => [
  (x - bounds.west) / (bounds.east - bounds.west),
  (bounds.south - z) / (bounds.south - bounds.north),
];

export function regionalGround(grid, coreGround) {
  return (x, z) => {
    const d = Math.max(0, Math.abs(x) - 1600, Math.abs(z) - 1600);
    if (!d) return coreGround(x, z);
    const u = Math.min(199.99999, Math.max(0, (x - bounds.west) / 32)),
      v = Math.min(274.99999, Math.max(0, (z - bounds.north) / 32));
    const c = Math.floor(u),
      r = Math.floor(v),
      i = r * 201 + c,
      dx = u - c,
      dz = v - r;
    const h =
      (1 - dz) * (grid[i] * (1 - dx) + grid[i + 1] * dx) +
      dz * (grid[i + 201] * (1 - dx) + grid[i + 202] * dx);
    const blend = Math.min(1, d / 64);
    return h * 0.01 * blend + (1 - blend) * coreGround(x, z);
  };
}

// Walking terrain is drawn as triangles between 16 m grid vertices. Sample
// the same diagonal for shoes, curb strips and cast shadows on sloping ground.
export function terrainHeight(sample) {
  return (x, z) => {
    const bx = Math.floor(x / 16) * 16,
      bz = Math.floor(z / 16) * 16;
    if (x === bx && z === bz) return sample(x, z);
    const u = (x - bx) / 16,
      v = (z - bz) / 16,
      b = sample(bx + 16, bz),
      c = sample(bx, bz + 16);
    return u + v < 1
      ? sample(bx, bz) * (1 - u - v) + b * u + c * v
      : sample(bx + 16, bz + 16) * (u + v - 1) + b * (1 - v) + c * (1 - u);
  };
}

// The terrain is planar between grid lines x, z and x+z spaced 16 m apart.
// The lowest point along a straight wall must be at an end or a grid crossing.
export function wallFoot(ground, x, z, u, v) {
  let low = Math.min(ground(x, z), ground(u, v));
  for (const [a, b] of [
    [x, u],
    [z, v],
    [x + z, u + v],
  ]) {
    for (
      let n = 16 * (Math.floor(Math.min(a, b) / 16) + 1);
      n < Math.max(a, b);
      n += 16
    ) {
      const t = (n - a) / (b - a);
      low = Math.min(low, ground(x + (u - x) * t, z + (v - z) * t));
    }
  }
  return low - 0.18;
}
