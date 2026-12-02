"""Bake distant foliage from the live tree meshes. Requires Pillow, Playwright
with Chromium, and the Vite dev server. Pass the server URL as the first argument.
"""

import base64
import io
import os
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

data = Path(__file__).resolve().parents[1] / "public" / "data"
url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHROMIUM_PATH"),
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    )
    page = browser.new_page()
    page.goto(url.rstrip("/") + "/mark.svg")
    atlas = page.evaluate("""async () => {
      const T = await import('/node_modules/three/build/three.module.js');
      const {closeCanopies} = await import('/src/canopies.js');
      const {configureSurfaces} = await import('/src/materials.js');
      const source = new T.Scene(), manager = new T.LoadingManager();
      const ready = new Promise(resolve => { manager.onLoad = resolve; });
      configureSurfaces(new T.TextureLoader(manager), 4, 'balanced', () => {}, {});
      closeCanopies(source, () => 0, true);
      await ready;

      const renderer = new T.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
      const size = 512;
      renderer.setClearColor(0, 0);
      renderer.setSize(size, size);
      const canvas = document.createElementNS('http://www.w3.org/1999/xhtml','canvas');
      canvas.width = size*8;
      canvas.height = size*4;
      const context = canvas.getContext('2d');
      for (let variant = 0; variant < 3; variant++) {
        const scene = new T.Scene();
        for (let part = 0; part < 2; part++) {
          const mesh = source.children[variant*2+part];
          const material = new T.MeshBasicMaterial({
            map:mesh.material.map, vertexColors:part===1, side:T.DoubleSide, alphaTest:part===1 ? .30 : 0
          });
          scene.add(new T.Mesh(mesh.geometry, material));
        }
        for (let view = 0; view <= 8; view++) {
          const overhead = view === 8, height = overhead ? 1.14 : 1;
          const camera = new T.OrthographicCamera(-.57,.57,height/2,-height/2,.01,10);
          if (overhead) {
            camera.up.set(0,0,-1);
            camera.position.set(0,3,0);
          } else {
            const angle = view*Math.PI/4;
            camera.position.set(3*Math.sin(angle),.5,3*Math.cos(angle));
          }
          camera.lookAt(0,.5,0);
          renderer.render(scene,camera);
          context.drawImage(renderer.domElement,(overhead ? variant : view)*size,(overhead ? 3 : variant)*size);
        }
      }
      return canvas.toDataURL('image/png').split(',')[1];
    }""")
    browser.close()

image = Image.open(io.BytesIO(base64.b64decode(atlas)))
for width, name in [(2048, "tree-atlas"), (1024, "tree-atlas-small")]:
    image.resize((width, width // 2), Image.Resampling.LANCZOS).save(
        data / f"{name}.webp", quality=91, method=6
    )
