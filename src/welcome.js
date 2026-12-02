import * as T from "three";
import { places } from "./places.js";

export function welcomeScreen(dialog, sim, index, visit, enter) {
  const landing = dialog.querySelector("#landing"),
    look = dialog.querySelector("#aggie-look"),
    shirt = dialog.querySelector("#aggie-shirt"),
    canvas = dialog.querySelector("canvas");
  places.forEach((p, i) => landing.add(new Option(p.name, i)));
  landing.value = String(index);
  landing.onchange = () => visit(Number(landing.value), true);
  let renderer;
  if (!sim.flat) {
    try {
      const saved = JSON.parse(localStorage.getItem("aggieland-look"));
      if ([...look.options].some((o) => o.value === saved?.variant))
        look.value = saved.variant;
      if ([...shirt.options].some((o) => o.value === saved?.shirt))
        shirt.value = saved.shirt;
    } catch {
      /* Storage is optional. */
    }

    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(30, 1, 0.1, 10);
    scene.add(new T.HemisphereLight(0xffeee0, 0xc2bcbb, 2));
    const sun = new T.DirectionalLight(0xffecd6, 2.6);
    sun.position.set(-2, 3, -3);
    scene.add(sun);
    camera.position.set(-0.85, 1.52, -2.2);
    camera.lookAt(0, 1.23, 0);
    try {
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setSize(240, 240, false);
      renderer.outputColorSpace = T.SRGBColorSpace;
    } catch {
      canvas.hidden = true;
    }
    function refresh() {
      sim.look = { variant: Number(look.value), shirt: shirt.value };
      sim.avatar.setLook(Number(look.value), shirt.value);
      if (!renderer) return;
      const root = sim.avatar.root;
      sim.avatar.pose(new T.Vector3(), 0, 0, false, 0, null);
      scene.add(root);
      root.visible = true;
      renderer.render(scene, camera);
      root.visible = false;
      sim.scene.add(root);
    }
    look.onchange = shirt.onchange = refresh;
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
        localStorage.setItem(
          "aggieland-look",
          JSON.stringify({ variant: look.value, shirt: shirt.value }),
        );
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
