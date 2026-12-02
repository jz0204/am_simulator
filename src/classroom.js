import * as T from "three";
import { model } from "./model-geometry.js";
import { painted, random } from "./materials.js";
import { createPlayer } from "./player.js";

// A representative teaching room seen on arrival. The board and furniture
// follow the lesson; the campus map keeps the outdoor entrance coordinates.
export function classroomView(look) {
  const scene = new T.Scene();
  scene.background = new T.Color("#c3cdd1");
  const camera = new T.PerspectiveCamera(54, 1, 0.1, 40);
  const daylight = new T.DirectionalLight("#ffe7c0", 2.0);
  daylight.position.set(5, 4, 2);
  daylight.castShadow = true;
  daylight.shadow.mapSize.set(512, 512);
  Object.assign(daylight.shadow.camera, {
    left: -9,
    right: 9,
    top: 8,
    bottom: -8,
    near: 0.2,
    far: 30,
  });
  daylight.shadow.camera.updateProjectionMatrix();
  daylight.shadow.normalBias = 0.018;
  scene.add(
    daylight,
    new T.HemisphereLight("#e9f1fb", "#b5a18e", 1.85),
    new T.AmbientLight("#f3eadb", 0.48),
  );
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.79,
  });
  function furnish(draw, casts = true) {
    const mesh = new T.Mesh(model(draw), paint);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  furnish((box) => {
    box(0, -0.095, 0, 11, 0.18, 14, "#a29b8d");
    box(0, 1.98, -6.4, 11, 4, 0.16, "#d4c7b5");
    box(-5.45, 1.98, 0, 0.15, 4, 13, "#c5baa9");
    box(5.45, 0.49, 0, 0.18, 0.98, 13, "#c9bda9");
    box(0, 3.98, 0, 11, 0.14, 13, "#e7dfce");
    box(0, 0.095, -6.27, 11, 0.18, 0.09, "#6c6358");
    box(0, 2.11, -6.26, 5.89, 1.89, 0.13, "#6b6152");
    box(0, 1.15, -6.13, 5.93, 0.065, 0.24, "#afa99b");
    for (let x = -5; x < 6; x += 1)
      box(x, 0.001, 0, 0.011, 0.007, 13, "#8a8478");
    for (let z = -6; z < 7; z += 1)
      box(0, 0.001, z, 11, 0.007, 0.011, "#8a8478");
    // Sills and transoms line the glazed side wall.
    for (let z = -4.8; z < 5.6; z += 2.3) {
      box(5.41, 2.23, z, 0.06, 2.5, 2.24, "#c6ddd9");
      box(5.33, 2.23, z - 1.11, 0.14, 2.5, 0.064, "#686f69");
      box(5.32, 2.78, z, 0.16, 0.055, 2.24, "#73796e");
      box(5.27, 1.0, z, 0.38, 0.09, 2.3, "#e3d9c5");
    }
    for (const x of [-2.5, 1.9])
      for (const z of [-3.7, 0.3, 4.2]) {
        box(x, 3.87, z, 1.8, 0.12, 0.46, "#ada89b");
        box(x, 3.8, z, 1.66, 0.03, 0.39, "#fff7dc");
      }
    box(-3.8, 0.51, -4.8, 1.64, 1.02, 0.63, "#8e654b");
    box(-3.8, 1.05, -4.8, 1.77, 0.09, 0.73, "#56483d");
    box(-3.8, 1.26, -4.8, 0.56, 0.31, 0.07, "#333939");
  }, false);
  // A continuous panorama behind the mullions gives the tall windows a horizon.
  const windowMap = painted(1536, 320, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#9fc5d8");
    sky.addColorStop(0.64, "#e1e7db");
    sky.addColorStop(1, "#abc08e");
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    const rng = random(318);
    for (let layer = 0; layer < 2; layer++) {
      for (let x = -40; x < w + 80; x += 12 + rng() * 37) {
        const y = h * (0.86 - 0.12 * Math.sin(x * 0.009)) + rng() * 32,
          r = 22 + rng() * 43;
        c.fillStyle = layer ? "#667e60" : "#93a492";
        c.beginPath();
        c.arc(x, y + layer * 30, r, 0, Math.PI * 2);
        c.fill();
      }
    }
  });
  const windows = new T.Mesh(
    new T.PlaneGeometry(11.55, 2.46),
    new T.MeshBasicMaterial({ map: windowMap }),
  );
  windows.rotation.y = -Math.PI / 2;
  windows.position.set(5.37, 2.23, -0.2);
  scene.add(windows);
  furnish((box) => {
    for (const z of [-2.8, -0.65, 1.5, 3.65])
      for (const x of [-3.3, -1.45, 1.45, 3.3]) {
        box(x, 0.78, z, 1.61, 0.074, 0.77, "#b48c63");
        for (const side of [-0.63, 0.63]) {
          box(x + side, 0.39, z, 0.052, 0.73, 0.43, "#636463");
          box(x + side, 0.055, z, 0.14, 0.07, 0.56, "#514c45");
        }
        box(x, 0.46, z + 0.59, 0.56, 0.08, 0.51, "#673847");
        box(x, 0.71, z + 0.81, 0.56, 0.43, 0.06, "#793d48", -0.11);
        for (const leg of [-0.21, 0.21])
          for (const depth of [0.4, 0.77])
            box(x + leg, 0.22, z + depth, 0.039, 0.43, 0.039, "#575b57");
      }
  });
  const terminals = furnish((box) => {
    for (const z of [-2.8, -0.65, 1.5, 3.65])
      for (const x of [-3.3, -1.45, 1.45, 3.3]) {
        box(x, 0.84, z - 0.09, 0.39, 0.025, 0.24, "#434747");
        box(x, 0.95, z - 0.12, 0.07, 0.22, 0.06, "#434747");
        box(x, 1.18, z - 0.12, 0.64, 0.38, 0.06, "#363c3d");
        box(x, 1.18, z - 0.083, 0.58, 0.316, 0.018, "#506c77");
        box(x, 0.83, z + 0.17, 0.43, 0.03, 0.16, "#515454");
      }
  });
  const books = furnish((box) => {
    const rng = random(42);
    for (const z of [-4.3, -1.3, 1.7]) {
      box(-5.01, 1.1, z, 0.45, 2.2, 2.05, "#795b46");
      for (let k = 0; k < 4; k++) {
        box(-4.96, 0.15 + k * 0.51, z, 0.56, 0.055, 2.05, "#b28d68");
        for (let j = 0; j < 13; j++) {
          const h = 0.31 + rng() * 0.12;
          box(
            -4.85,
            0.18 + k * 0.51 + h * 0.5,
            z - 0.89 + j * 0.142,
            0.27,
            h,
            0.105,
            ["#793f46", "#556665", "#9c805a", "#535966"][Math.floor(rng() * 4)],
          );
        }
      }
    }
  });
  const board = new T.Mesh(
    new T.PlaneGeometry(5.74, 1.76),
    new T.MeshBasicMaterial(),
  );
  board.position.set(0, 2.11, -6.18);
  scene.add(board);
  const student = createPlayer(scene, look?.shirt, look?.variant, look);
  student.root.visible = true;
  student.pose(new T.Vector3(0.05, 0, 3.75), -0.12, 0, false, 0, null);
  let previous;
  return (renderer, aspect, lesson, lightName) => {
    if (lesson !== previous) {
      previous = lesson;
      daylight.shadow.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true;
      const lab = lesson.course.startsWith("CSCE");
      terminals.visible = lab;
      books.visible = lesson.room === "Evans Library";
      board.material.map?.dispose();
      board.material.map = painted(1536, 480, (c, w, h) => {
        c.fillStyle = "#304940";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "#d8ccaa";
        c.font = "500 41px sans-serif";
        c.fillText(lesson.room.toUpperCase(), 68, 83);
        c.fillStyle = "#fbf4de";
        c.font = "italic 118px Georgia";
        c.fillText(lesson.course, 62, 258, w - 120);
        c.strokeStyle = "#a8b2a0";
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(66, 305);
        c.lineTo(w - 66, 305);
        c.stroke();
        const topic = lab
          ? "Computer organization"
          : lesson.course.startsWith("MATH")
            ? "Linear algebra"
            : books.visible
              ? "Finding and evaluating sources"
              : "Seminar discussion";
        c.fillStyle = "#e1e6d4";
        c.font = "48px Georgia";
        c.fillText(topic, 68, 403);
      });
      board.material.needsUpdate = true;
    }
    daylight.intensity =
      lightName === "Blue hour"
        ? 0.55
        : lightName === "Golden hour"
          ? 1.65
          : 2.0;
    camera.aspect = aspect;
    camera.position.set(
      aspect < 1 ? 0.55 : 2.75,
      aspect < 1 ? 1.95 : 2.1,
      aspect < 1 ? 6.25 : 5.7,
    );
    camera.lookAt(aspect < 1 ? 0 : -1.45, aspect < 1 ? 0.98 : 1.27, -4.3);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
}
