"""Measure regional tree crowns from USGS EPT returns, NAIP colour and OSM footprints.

Run after prepare-area.py as python scripts/prepare-canopy.py INPUT_DIR LAZ_DIR.
Use level 0–8 blocks from the RedRiver survey in Web Mercator.
"""

import json
import sys
from pathlib import Path

import laspy
import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage

source, blocks = map(Path, sys.argv[1:])
dest = Path(__file__).resolve().parents[1] / "public" / "data"
width, height = 1600, 2200
terrain = np.asarray(Image.open(source / "height.tif"))
reflectance = Image.new("RGB", (width, height))
for row in range(4):
    for col in range(2):
        tile = Image.open(source / f"image-{row}-{col}.jpg")
        reflectance.paste(
            tile.resize((800, 550), Image.Resampling.BILINEAR), (col * 800, row * 550)
        )

area = json.loads((dest / "area.json").read_text())
excluded = Image.new("L", (width, height))
draw = ImageDraw.Draw(excluded)


def pixels(ring):
    return [((x + 4000) / 4, (z + 2400) / 4) for x, z in ring]


for *_, rings in area["buildings"]:
    draw.polygon(pixels(rings[0]), fill=1)
for kind, ring in area["land"]:
    if kind == 0:
        draw.polygon(pixels(ring), fill=1)
for kind, _, _, *ids in area["ways"]:
    points = [(area["nodes"][i][0] / 10, area["nodes"][i][1] / 10) for i in ids]
    draw.line(pixels(points), fill=1, width=[1, 1, 2, 3, 4][kind])
# The central survey already contains higher-density crowns.
draw.rectangle((600, 200, 1400, 1000), fill=1)
roofs_and_roads = ndimage.binary_dilation(np.asarray(excluded), iterations=1)
transform = Transformer.from_crs(3857, 26914, always_xy=True)
tops = np.zeros((height, width), dtype=np.float32)
for file in sorted(blocks.glob("*.laz")):
    if int(file.name.split("-")[0]) > 8:
        continue
    with laspy.open(file) as reader:
        points = reader.read()
    x, y = transform.transform(np.asarray(points.x), np.asarray(points.y))
    col = np.floor((x - 750800) / 4).astype(int)
    row = np.floor((3392200 - y) / 4).astype(int)
    mask = (col >= 0) & (col < width) & (row >= 0) & (row < height)
    mask &= ~np.isin(np.asarray(points.classification), [2, 6, 7, 9, 18])
    c, r = col[mask], row[mask]
    agl = np.asarray(points.z)[mask] - terrain[(r + 4) // 8, (c + 4) // 8]
    keep = (agl >= 3) & (agl < 34)
    np.maximum.at(tops, (r[keep], c[keep]), agl[keep])

red, green, blue = np.asarray(reflectance, dtype=np.float32).transpose(2, 0, 1)
leaf = (green > red * 0.95) & (green > blue * 1.08) & (green < 183)
tops[roofs_and_roads | ~leaf] = 0
surface = ndimage.gaussian_filter(ndimage.maximum_filter(tops, size=3), 0.9)
peaks = (
    (surface == ndimage.maximum_filter(surface, size=5)) & (tops > 3) & (surface > 3)
)
labels, count = ndimage.label(peaks)
centres = ndimage.maximum_position(tops, labels, range(1, count + 1))
# 8 bytes per crown: signed metre coordinates, height in dm, crown width in dm.
records = [
    (
        c * 4 - 3998,
        r * 4 - 2398,
        round(tops[r, c] * 10),
        round(tops[r, c] * (7.4 + (r + c) % 8 * 0.32)),
    )
    for r, c in centres
]
np.asarray(records, dtype="<i2").tofile(dest / "area-trees.bin")
print(f"{len(records):,} regional crowns from survey returns")
