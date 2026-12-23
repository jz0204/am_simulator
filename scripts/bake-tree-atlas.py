"""Bake the distant views of the campus trees from their live meshes. Requires
Pillow, NumPy, Playwright with Chromium, and the Vite dev server. Pass the server
URL as the first argument.
"""

import base64
import importlib.util
import os
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
data = root / "public" / "data"
spec = importlib.util.spec_from_file_location("materials", root / "scripts" / "prepare-materials.py")
materials = importlib.util.module_from_spec(spec)
spec.loader.exec_module(materials)


def save(width, height, colour, shape):
    """Fill the space around each crown, then write both sheets."""
    colour = Image.frombytes("RGBA", (width, height), colour)
    shape = Image.frombytes("RGBA", (width, height), shape)
    for size, name in [(width, "tree-atlas"), (width // 2, "tree-atlas-small")]:
        view = colour if size == width else colour.resize((size, size // 2), Image.Resampling.BOX)
        materials.bleed(view).save(data / f"{name}.webp", quality=86, alpha_quality=90, method=6, exact=True)
    half = materials.bleed(shape.resize((width // 2, height // 2), Image.Resampling.BOX)).convert("RGB")
    half.save(data / "tree-atlas-shape.webp", quality=88, method=6)


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright

    url = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_PATH"),
            args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
        )
        page = browser.new_page()
        page.goto(url.rstrip("/") + "/mark.svg")
        atlas = page.evaluate("""async () => {
          const {bakeTreeAtlas} = await import('/scripts/bake-tree-atlas.js');
          const sheet = await bakeTreeAtlas(), text = {};
          for (const name of ['colour','shape']) {
            let binary = '';
            for (let i = 0; i < sheet[name].length; i += 32768)
              binary += String.fromCharCode(...sheet[name].subarray(i, i + 32768));
            text[name] = btoa(binary);
          }
          return {width:sheet.width, height:sheet.height, ...text};
        }""")
        browser.close()
    save(atlas["width"], atlas["height"], base64.b64decode(atlas["colour"]), base64.b64decode(atlas["shape"]))
