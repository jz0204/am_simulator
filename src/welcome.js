import * as T from "three";
import { wardrobe, shirtColors, normalizeLook } from "./wardrobe.js";
import { places } from "./places.js";

export function welcomeScreen(dialog, sim, index, visit, enter) {
  const landing = dialog.querySelector("#landing"),
    canvas = dialog.querySelector("canvas");
  places.forEach((p, i) => landing.add(new Option(p.name, i)));
  landing.value = String(index);
  landing.onchange = () => visit(Number(landing.value), true);
  let renderer;
  if (!sim.flat) {
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem("aggieland-look"));
    } catch {
      /* Start with the default outfit when storage is unavailable. */
    }
    const initial = normalizeLook(saved);
    const fields = {};
    for (const [key, choices] of Object.entries({
      ...wardrobe,
      shirt: shirtColors,
    })) {
      const select = dialog.querySelector(
        "#aggie-" + (key === "variant" ? "look" : key),
      );
      for (const [value, label] of Object.entries(choices))
        select.add(new Option(label, value));
      select.value = String(initial[key]);
      fields[key] = select;
      select.onchange = refresh;
    }
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(30, 1, 0.1, 10);
    scene.add(new T.HemisphereLight(0xffeee0, 0xc2bcbb, 2));
    const sun = new T.DirectionalLight(0xffecd6, 2.6);
    sun.position.set(-2, 3, -3);
    scene.add(sun);
    camera.position.set(-0.95, 1.17, -3.65);
    camera.lookAt(0, 0.89, 0);
    try {
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setSize(224, 304, false);
      camera.aspect = 224 / 304;
      camera.updateProjectionMatrix();
      renderer.outputColorSpace = T.SRGBColorSpace;
    } catch {
      canvas.hidden = true;
    }
    function refresh() {
      sim.look = normalizeLook(
        Object.fromEntries(
          Object.entries(fields).map(([k, el]) => [k, el.value]),
        ),
      );
      sim.avatar.setLook(sim.look.variant, sim.look.shirt, sim.look);
      if (!renderer) return;
      const root = sim.avatar.root;
      sim.avatar.pose(new T.Vector3(), 0, 0, false, 0, null);
      scene.add(root);
      root.visible = true;
      renderer.render(scene, camera);
      root.visible = false;
      sim.scene.add(root);
    }
    refresh();
  } else {
    dialog.querySelector(".aggie-builder").hidden = true;
    dialog.querySelector("#welcome-title").textContent =
      "Explore the campus map";
  }
  const start = dialog.querySelector("#enter-campus");
  start.disabled = false;
  start.textContent = "Start exploring →";
  start.onclick = () => {
    start.disabled = true;
    if (!sim.flat) {
      try {
        localStorage.setItem("aggieland-look", JSON.stringify(sim.look));
      } catch {
        /* Private browsing can disable storage. */
      }
    }
    renderer?.dispose();
    renderer?.forceContextLoss();
    dialog.close();
    enter();
  };
}
