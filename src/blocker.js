import * as T from "three";

// John R. Blocker Building. Plane endpoints and heights come from the campus
// survey; the tower, lower wings and recessed entry have different wall lines.
// https://www.math.tamu.edu/about/blocker.html
const tower = [
  [-72.75, -688.1],
  [20.65, -677.35],
  [40, -653],
  [38.6, -640.65],
  [-54.8, -651.4],
  [-74.15, -675.75],
];

function ribbonGlass() {
  const material = new T.MeshPhongMaterial({
    color: "#414e51",
    specular: "#909895",
    shininess: 67,
    side: T.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec2 pane;\n" +
      shader.vertexShader.replace(
        "#include <uv_vertex>",
        "#include <uv_vertex>\npane=uv;",
      );
    shader.fragmentShader =
      "varying vec2 pane;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
        float seed=fract(sin(floor(pane.x)*37.17+1.32)*917.35);
        float frameDistance=min(fract(pane.x),1.-fract(pane.x));
        float seam=1.-smoothstep(.012,.024+min(.055,fwidth(pane.x)),frameDistance);
        float blinds=smoothstep(.58,.60,seed)*smoothstep(.50+.31*seed,.54+.31*seed,pane.y);
        vec3 reflection=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
        float sky=smoothstep(-.03,.24,reflection.y);
        outgoingLight*=mix(.62,1.05,seed)*(.62+.22*sky)*(.79+.21*(1.-pane.y));
        outgoingLight+=diffuseColor.rgb*(.36*blinds);
        #ifdef USE_FOG
          outgoingLight=mix(outgoingLight,fogColor*(.11+.19*sky),.18+.15*sky);
        #endif
        outgoingLight=mix(outgoingLight,diffuseColor.rgb*.63,seam);
        #include <opaque_fragment>`,
      );
  };
  return material;
}

export function blockerBuilding(model) {
  const glass = ribbonGlass();
  const concrete = "#d5c8ae",
    reveal = "#928c7c",
    metal = "#575d58";
  // All listed faces run with the building to the right of the outward normal.
  function face(a, b) {
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]),
      dx = (b[0] - a[0]) / width,
      dz = (b[1] - a[1]) / width;
    const yaw = -Math.atan2(dz, dx);
    const xyz = (s, y, out) => [
      a[0] + dx * s + dz * out,
      y,
      a[1] + dz * s - dx * out,
    ];
    const box = (s, y, out, w, h, d, tint) =>
      model.box(...xyz(s, y, out), w, h, d, tint, yaw);
    function glazing(s, y, out, w, h, tilt = 0) {
      const g = new T.PlaneGeometry(w, h);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++)
        uv.setX(i, uv.getX(i) * Math.max(1, Math.round(w / 1.57)));
      g.rotateX(-tilt);
      model.add(g, xyz(s, y, out), null, [0, yaw + Math.PI, 0], glass);
    }
    return { width, box, glazing, xyz, yaw };
  }
  for (let i = 0; i < tower.length; i++) {
    const wall = face(tower[i], tower[(i + 1) % tower.length]);
    const { width, box, glazing } = wall,
      half = width / 2;
    if (i === 0 || i === 3) {
      const base = i === 3 ? 11.45 : 3.75,
        rows = i === 3 ? 5 : 7,
        pitch = (30.7 - base) / rows;
      for (let floor = 0; floor < rows; floor++) {
        const y = base + pitch * floor,
          opening = pitch * 0.53;
        // Keep the mapped north vestibule open up to the third storey.
        const spans =
          i === 0 && floor < 2
            ? [
                [0, 54],
                [60, width],
              ]
            : [[0, width]];
        for (const [start, end] of spans) {
          const middle = (start + end) / 2,
            run = end - start;
          glazing(middle, y + opening / 2, 0.09, run - 0.05, opening + 0.06);
          box(
            middle,
            y + opening + (pitch - opening) / 2,
            0.18,
            run,
            pitch - opening,
            0.42,
            concrete,
          );
          box(middle, y + 0.03, 0.23, run, 0.12, 0.57, reveal);
        }
        for (let pier = 0; pier <= 8; pier++) {
          const s = 0.58 + ((width - 1.16) * pier) / 8;
          if (i === 0 && floor < 2 && s > 54 && s < 60) continue;
          box(
            s,
            y + opening / 2,
            0.19,
            pier === 0 || pier === 8 ? 1.16 : 0.73,
            opening,
            0.48,
            concrete,
          );
        }
      }
    } else {
      // The short ends are solid concrete panels. Shallow recessed joints
      // trace the panel casting positions and continue the tower floor datum.
      const base = 11.45,
        pitch = 3.85;
      const bays = Math.ceil(width / 6),
        w = width / bays;
      for (let floor = 0; floor < 5; floor++)
        for (let bay = 0; bay < bays; bay++)
          box(
            (bay + 0.5) * w,
            base + (floor + 0.5) * pitch,
            0.1,
            w - 0.045,
            pitch - 0.04,
            0.24,
            concrete,
          );
    }
    box(half, 30.66, 0.15, width + 0.15, 0.15, 0.46, "#d1c7b5");
  }

  // The survey steps the actual doors more than two metres behind this
  // fascia. The sloped clerestory and its seams stay above both approach paths.
  const entrance = face([3.3, -630.95], [-22.65, -633.95]);
  const { width, box, glazing, xyz, yaw } = entrance,
    half = width / 2;
  const rise = 1.17,
    reach = 0.9;
  glazing(
    half,
    6.83,
    0.52,
    width - 0.32,
    Math.hypot(rise, reach),
    Math.atan2(reach, rise),
  );
  for (let i = 0; i <= 15; i++) {
    const s = 0.12 + (i * (width - 0.24)) / 15;
    model.strut(
      xyz(s, 6.83 - rise / 2, 0.52 + reach / 2),
      xyz(s, 6.83 + rise / 2, 0.52 - reach / 2),
      0.038,
      metal,
    );
  }
  box(half, 7.49, 0.08, width + 0.2, 0.17, 0.32, concrete);
  box(half, 6.21, 0.87, width + 0.18, 0.16, 0.39, metal);
  box(half, 5.69, 0.31, width, 0.82, 0.74, concrete);
  model.sign(
    ...xyz(half, 5.71, 0.698),
    8.9,
    0.54,
    "JOHN R. BLOCKER BUILDING",
    yaw + Math.PI,
    "#cabc9f",
    "#3d433f",
  );
}
