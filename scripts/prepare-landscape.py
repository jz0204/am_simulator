"""Bake all 352 landscape tiles. Pass the TAMU feature-query directory used by prepare-campus-detail.py."""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

data = Path(__file__).resolve().parents[1] / "public/data"
survey = Path(sys.argv[1])
size, cols, rows = 160, 16, 22  # 2.5 metres per pixel
width, height = size * cols, size * rows
resample = Image.Resampling.BOX
photo = Image.new("RGB", (width, height))
for i in range(cols * rows):
    with Image.open(data / f"photography/{i}.webp") as tile:
        photo.paste(tile.convert("RGB").resize((size, size), resample),
                    ((i % cols) * size, (i // cols) * size))

# Outside the surveyed campus infer land cover from the surrounding lit ground.
# Use a single mosaic so the neighbourhood never stops at a tile boundary.
small = np.asarray(photo.resize((width // 2, height // 2), resample), dtype=np.float32)
r, g, b = small.transpose(2, 0, 1)
lit = np.clip((np.maximum.reduce([r, g, b]) - 48) / 42, 0, 1)
green = np.clip((g - b - 2) / 15, 0, 1) * np.clip((g - r + 14) / 14, 0, 1)
fraction = gaussian_filter(green * lit, 2.5) / np.maximum(.001, gaussian_filter(lit, 2.5))
fallback = Image.fromarray(np.uint8(255 * fraction)).resize((width, height), Image.Resampling.BILINEAR)
pen = ImageDraw.Draw(fallback)
def pixel(x, z):
    return ((x + 4000) * size / 400, (z + 2400) * size / 400)

for ring in json.loads((data / "area.json").read_text())["boundary"]:
    pen.polygon([pixel(x, z) for x, z in ring], fill=255)

# Sand bunkers and crushed-granite landscape beds share the unclassified value
# in the fine pavement mask. Retain their surveyed outlines in the base cover.
for layer in ["GolfCourses", "Sidewalks", "SportsandRecFields", "Streets"]:
    for feature in json.loads((survey / (layer + ".json")).read_text()):
        if feature["attributes"].get("Type", "").strip() in ("Sand", "Crushed Granite"):
            for ring in feature["geometry"]["rings"]:
                pen.polygon([pixel(e - 754800, 3389800 - n) for e, n in ring], fill=0)

atlas = Image.new("RGBA", (width, height))
for tile in range(cols * rows):
    x, y = tile % cols * size, tile // cols * size
    rect = (x, y, x + size, y + size)
    confidence = np.asarray(fallback.crop(rect), dtype=np.float32) / 255
    with Image.open(data / f"surface/{tile}.png") as mask:
        r, g, b = np.asarray(mask.convert("RGB")).transpose(2, 0, 1)

    def coverage(mask):
        return np.asarray(Image.fromarray(mask.astype("uint8") * 255).resize((size, size), resample)) / 255

    def blend(base, target, weight):
        return base + (target - base) * weight[..., None]

    # No photographic luminance on ground materials: cast shadows belong to the
    # current sun and 3D trees. Survey masks take precedence over the base cover.
    turf = np.maximum(confidence, coverage(g >= 180))
    color = blend(np.array([151, 144, 121]), np.array([105, 137, 82]), turf)
    color = blend(color, np.array([90, 96, 99]), coverage((b >= 53) & (b <= 115) & (r < 128)))
    color = blend(color, np.array([183, 177, 163]), coverage(r >= 128))
    color = blend(color, np.array([74, 112, 118]), coverage(b > 150))
    rgba = Image.fromarray(color.astype("uint8")).convert("RGBA")
    # Keep alpha >= .5 to preserve RGB precision in browser canvas readbacks.
    rgba.putalpha(Image.fromarray(np.uint8(128 + confidence * 127)))
    atlas.paste(rgba, (x, y))
atlas.save(data / "campus-landscape.webp", quality=91, method=5)
