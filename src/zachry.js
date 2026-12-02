// The two long glazed end walls of Zachry, in metres from the campus mesh.
// Reference: https://stories.tamu.edu/wp-content/uploads/2021/02/Zachry_003.jpg
// The quad elevation layers dark canopy steel over glazing and pale masonry.
const endWalls = [
  { a: [97.5, -842.65], b: [137.5, -793.85], side: 1 },
  { a: [177.55, -908.2], b: [217.5, -859.4], side: -1 },
];

export function zachrySunshades(model) {
  for (const { a, b, side } of endWalls) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = (b[0] - a[0]) / length;
    const dz = (b[1] - a[1]) / length;
    const yaw = -Math.atan2(dz, dx);
    function beam(along, height, offset, width, thickness, depth, color) {
      model.box(
        a[0] + along * dx - side * dz * offset,
        height,
        a[1] + along * dz + side * dx * offset,
        width,
        thickness,
        depth,
        color,
        yaw,
      );
    }

    // Keep the first storey and its doors completely clear. The surrounds
    // return into their measured wall, carrying the overhanging metalwork.
    const left = 1.2,
      right = length - 1.2;
    const center = (left + right) / 2;
    for (const along of [left, right]) {
      beam(along, 12.45, 0.32, 0.85, 13.9, 0.94, "#c8bda8");
    }
    beam(center, 19.38, 0.46, right - left + 0.85, 0.4, 1.3, "#b7b1a3");
    beam(center, 19.2, 0.9, right - left, 0.12, 0.76, "#58605d");

    const screenEnd = left + 9.5;
    beam(screenEnd, 12.4, 0.24, 0.29, 13.6, 0.62, "#727772");
    for (let y = 6.0; y < 18.85; y += 0.88) {
      beam(
        (left + screenEnd) / 2,
        y,
        0.33,
        screenEnd - left - 0.35,
        0.22,
        0.64,
        "#9b8e7f",
      );
    }

    // Broad horizontal blades and their narrow, shadowed undersides read
    // from the quad without drawing a separate mesh for every mullion.
    if (side === 1) {
      // The open canopy bears on the surveyed 19.5 m roof edge.
      const reach = 2.5;
      for (const offset of [0, reach])
        beam(right - 12, 21.33, offset, 24.3, 0.29, 0.24, "#4d504d");
      for (let i = 0; i <= 6; i++) {
        const station = right - 24 + i * 4;
        beam(station, 20.36, -0.1, 0.19, 1.94, 0.24, "#595a54");
        beam(station, 21.32, reach / 2, 0.17, 0.22, reach + 0.34, "#525550");
      }
      for (const offset of [0.65, 1.25, 1.85])
        beam(right - 12, 21.44, offset, 24.15, 0.12, 0.12, "#7c7970");
    }
    const span = right - screenEnd;
    for (const y of [9.72, 14.27]) {
      beam(screenEnd + span / 2, y, 0.5, span, 0.23, 1.08, "#b4aa98");
      beam(screenEnd + span / 2, y - 0.15, 0.84, span, 0.085, 0.34, "#596360");
      for (let s = screenEnd + 2.6; s < right - 0.8; s += 5.2)
        beam(s, y - 0.23, 0.33, 0.13, 0.28, 0.75, "#727873");
    }
  }
}
