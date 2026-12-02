import * as T from "three";
import { painted } from "../materials.js";

// OSM way 45827879. The elevation and clock surrounds follow the university's
// Cushing Library Albritton photographs 3228479397, 3228478939 and 3229327850.
export function albrittonTower(scene, ground, model) {
  const base = "#cfbea2",
    cap = "#ded0b7",
    bronze = "#57574e";
  const x = -243.45,
    z = 68.7,
    rotation = 0.69;
  const width = 9.36,
    half = width / 2,
    shaft = 6.85;
  const wallTop = 8.35,
    shaftFoot = 10.45,
    belfry = 35.45,
    roof = 42.06;

  // Local face coordinates run from left to right and from the centre outwards.
  function facePoint(angle, across, y, depth) {
    return [
      across * Math.cos(angle) + depth * Math.sin(angle),
      y,
      depth * Math.cos(angle) - across * Math.sin(angle),
    ];
  }
  function faceBox(angle, across, y, depth, w, h, d, color) {
    model.box(...facePoint(angle, across, y, depth), w, h, d, color, angle);
  }
  const brickMap = painted(
    384,
    192,
    (ctx, w, h) => {
      ctx.fillStyle = "#b2a18a";
      ctx.fillRect(0, 0, w, h);
      const columns = 8,
        courses = 12,
        bw = w / columns,
        bh = h / courses;
      const shades = ["#ac9072", "#ae9274", "#ae9378", "#b2987c", "#ab9075"];
      for (let row = 0; row < courses; row++) {
        for (let col = -1; col < columns; col++) {
          const index =
            (((row * 17 + col * 7 + row * col * 11) % shades.length) +
              shades.length) %
            shades.length;
          ctx.fillStyle = shades[index];
          ctx.fillRect(
            (col + (row % 2) * 0.5) * bw + 0.55,
            row * bh + 0.55,
            bw - 1.1,
            bh - 1.2,
          );
        }
      }
    },
    true,
  );
  const masonry = new T.MeshLambertMaterial({ map: brickMap });
  const dial = painted(256, 256, (ctx) => {
    ctx.fillStyle = "#e3ddc7";
    ctx.beginPath();
    ctx.arc(128, 128, 126, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3a3936";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 24px Georgia, serif";
    const numerals = [
      "XII",
      "I",
      "II",
      "III",
      "IV",
      "V",
      "VI",
      "VII",
      "VIII",
      "IX",
      "X",
      "XI",
    ];
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.save();
      ctx.translate(128 + Math.sin(a) * 99, 128 - Math.cos(a) * 99);
      ctx.rotate(i > 3 && i < 9 ? a - Math.PI : a);
      ctx.fillText(numerals[i], 0, 0);
      ctx.restore();
    }
    ctx.strokeStyle = "#333432";
    ctx.lineCap = "round";
    for (const [dx, dy, w] of [
      [-54, -26, 10],
      [50, -69, 6],
    ]) {
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + dx, 128 + dy);
      ctx.lineWidth = w;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(128, 128, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  const clockMat = new T.MeshLambertMaterial({ map: dial, alphaTest: 0.45 });

  // Embed the limestone plinth at all four corners of the existing footprint.
  const y = ground(x, z);
  let low = y;
  for (const across of [-half, half])
    for (const depth of [-half, half]) {
      const [px, , pz] = facePoint(rotation, across, 0, depth);
      low = Math.min(low, ground(x + px, z + pz));
    }
  const bottom = low - y - 0.16;
  model.box(
    0,
    (bottom + 0.19) / 2,
    0,
    width + 0.08,
    0.19 - bottom,
    width + 0.08,
    base,
  );
  for (let i = 0; i < 5; i++) {
    const size = width - ((i + 1) * (width - shaft)) / 5;
    model.box(
      0,
      wallTop + (i + 0.5) * 0.42,
      0,
      size,
      0.42,
      size,
      i % 2 ? base : cap,
    );
  }

  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    // The two major portals are broad; the other pair has a narrower arched
    // recess with slit openings on either side.
    const major = i % 2 === 0,
      opening = major ? 1.46 : 0.65,
      spring = major ? 3.6 : 2.95;
    const front = half,
      depth = 0.43,
      span = major ? half : half - depth;
    const outline = new T.Shape();
    outline.moveTo(-span, 0.14);
    outline.lineTo(-opening, 0.14);
    outline.lineTo(-opening, spring);
    outline.absarc(0, spring, opening, Math.PI, 0, true);
    outline.lineTo(opening, 0.14);
    outline.lineTo(span, 0.14);
    outline.lineTo(span, wallTop);
    outline.lineTo(-span, wallTop);
    outline.closePath();
    const slits = major ? [] : [-2.53, 2.53];
    for (const col of slits) {
      const hole = new T.Path();
      hole.moveTo(col - 0.15, 1.93);
      hole.lineTo(col - 0.15, 3.38);
      hole.lineTo(col + 0.15, 3.38);
      hole.lineTo(col + 0.15, 1.93);
      hole.closePath();
      outline.holes.push(hole);
    }
    const portal = new T.ExtrudeGeometry(outline, {
      depth,
      curveSegments: 8,
      bevelEnabled: false,
    });
    model.add(portal, facePoint(angle, 0, 0, front - depth), base, [
      0,
      angle,
      0,
    ]);
    faceBox(
      angle,
      0,
      (spring + opening) / 2,
      front - 1.05,
      2 * opening + 0.75,
      spring + opening + 0.2,
      0.12,
      "#5a5850",
    );
    const jamb = "#a99a84",
      jointColor = "#c1af93";
    // Fine limestone bed joints end at the curved head and at the slit reveals.
    function openingsAt(height) {
      const gap =
        height < spring
          ? opening
          : Math.sqrt(Math.max(0, opening * opening - (height - spring) ** 2));
      const cuts = gap ? [[-gap, gap]] : [];
      if (height >= 1.93 && height <= 3.38)
        for (const col of slits) cuts.push([col - 0.15, col + 0.15]);
      return cuts.sort((a, b) => a[0] - b[0]);
    }
    function line(across, height, w, h) {
      model.add(
        new T.PlaneGeometry(w, h),
        facePoint(angle, across, height, front + 0.012),
        jointColor,
        [0, angle, 0],
      );
    }
    for (let row = 1; row <= 12; row++) {
      const h = row * 0.65;
      let start = -span;
      for (const [a, b] of [...openingsAt(h), [span, span]]) {
        if (a > start) line((start + a) / 2, h, a - start, 0.019);
        start = b;
      }
      for (let j = -4; j <= 4; j++) {
        const col = j * 1.55 + (row % 2) * 0.775;
        if (Math.abs(col) >= span - 0.025) continue;
        if (
          [h - 0.63, h - 0.32, h].some((y) =>
            openingsAt(y).some(([a, b]) => col > a - 0.012 && col < b + 0.012),
          )
        )
          continue;
        line(col, h - 0.325, 0.018, 0.63);
      }
    }
    faceBox(
      angle,
      0,
      spring * 0.48,
      front - 0.95,
      0.025,
      spring * 0.96,
      0.035,
      bronze,
    );
    faceBox(
      angle,
      0,
      spring - 0.05,
      front - 0.95,
      opening * 2,
      0.055,
      0.055,
      jamb,
    );
    for (const side of [-1, 1])
      faceBox(angle, side * 0.115, 1.1, front - 0.9, 0.029, 0.28, 0.06, bronze);
    for (const col of slits)
      faceBox(
        angle,
        col,
        2.65,
        front - depth - 0.1,
        0.38,
        1.56,
        0.09,
        "#484943",
      );
    if (major) {
      for (const side of [-1, 1]) {
        model.cyl(
          ...facePoint(
            angle,
            side * (opening + 0.12),
            spring / 2,
            front - 0.03,
          ),
          0.17,
          0.18,
          spring,
          cap,
          12,
        );
      }
    }

    // True reveals leave deep shadows inside the five narrow shaft windows.
    const side = shaft / 2,
      edge = major ? side : side - 0.27,
      face = new T.Shape();
    face.moveTo(-edge, shaftFoot);
    face.lineTo(edge, shaftFoot);
    face.lineTo(edge, belfry);
    face.lineTo(-edge, belfry);
    face.closePath();
    for (let j = 0; j < 5; j++) {
      const sill = shaftFoot + 2.35 + j * 3.78,
        hole = new T.Path();
      hole.moveTo(-0.145, sill);
      hole.lineTo(-0.145, sill + 1.14);
      hole.lineTo(0.145, sill + 1.14);
      hole.lineTo(0.145, sill);
      hole.closePath();
      face.holes.push(hole);
      faceBox(angle, 0, sill + 0.57, side - 0.34, 0.36, 1.2, 0.07, "#45413b");
      faceBox(angle, 0, sill - 0.045, side + 0.01, 0.37, 0.09, 0.12, cap);
    }
    const panel = new T.ExtrudeGeometry(face, {
      depth: 0.27,
      bevelEnabled: false,
    });
    const uv = panel.attributes.uv;
    for (let k = 0; k < uv.count; k++)
      uv.setXY(k, uv.getX(k) / 2.1, uv.getY(k) / 1.04);
    model.add(
      panel,
      facePoint(angle, 0, 0, side - 0.27),
      null,
      [0, angle, 0],
      masonry,
    );

    const clockY = 32.73,
      dialR = 1.04;
    for (let j = 0; j < 4; j++) {
      const a = (j * Math.PI) / 2;
      faceBox(
        angle,
        Math.sin(a) * 1.06,
        clockY + Math.cos(a) * 1.06,
        side + 0.045,
        0.33,
        0.33,
        0.16,
        cap,
      );
    }
    model.add(
      new T.TorusGeometry(dialR, 0.105, 7, 36),
      facePoint(angle, 0, clockY, side + 0.08),
      cap,
      [0, angle, 0],
    );
    model.add(
      new T.CircleGeometry(dialR, 40),
      facePoint(angle, 0, clockY, side + 0.038),
      null,
      [0, angle, 0],
      clockMat,
    );

    // Eight shaded openings and a flat cap give the carillon its skyline.
    const colHeight = 4.98,
      colY = belfry + 0.57 + colHeight / 2;
    for (let j = -3; j <= 3; j++) {
      model.cyl(
        ...facePoint(angle, j * 0.8, colY, side - 0.16),
        0.146,
        0.146,
        colHeight,
        cap,
        12,
      );
    }
  }
  model.box(0, belfry + 0.28, 0, shaft + 0.035, 0.56, shaft + 0.035, cap);
  model.box(0, roof - 0.52, 0, shaft + 0.12, 1.04, shaft + 0.12, base);
  for (const cx of [-1, 1])
    for (const cz of [-1, 1]) {
      model.box(
        cx * (shaft / 2 - 0.22),
        belfry + 3.03,
        cz * (shaft / 2 - 0.22),
        0.44,
        5.05,
        0.44,
        base,
      );
    }
  // The recessed playing cabin darkens the slots at street level.
  model.box(0, belfry + 2.7, 0, 2.65, 4.5, 2.65, "#403e36");
  // A recessed support and a tier of cast bells are visible through the slots.
  for (const elevation of [37.8, 39.7]) {
    model.box(0, elevation + 0.55, 0, 5.1, 0.14, 0.18, bronze);
    for (const column of [-1.65, 0, 1.65]) {
      const r = elevation < 38 ? 0.6 : 0.43;
      const profile = [
        [r, 0],
        [r, 0.1],
        [r * 0.78, 0.22],
        [r * 0.54, 0.63],
        [r * 0.39, 0.76],
        [0.09, 0.8],
      ];
      model.add(
        new T.LatheGeometry(
          profile.map(([rad, h]) => new T.Vector2(rad, h)),
          12,
        ),
        [column, elevation - 0.25, 1.55],
        "#80785d",
      );
    }
  }
  return model.finish(scene, x, y, z, rotation);
}
