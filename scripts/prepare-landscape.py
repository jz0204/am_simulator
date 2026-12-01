"""Bake the campus-wide landscape colours from the shipped land cover and orthophotos."""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

data = Path(__file__).resolve().parents[1] / "public/data"
size = 160  # 2.5 metres per pixel, fits a 4096-pixel texture budget
atlas = Image.new("RGB", (size * 16, size * 22))


def blend(base, target, weight):
    return base + (target - base) * weight[..., None]


for tile in range(352):
    photo = Image.open(data / f"photography/{tile}.webp").convert("RGB")
    photo = photo.resize((size, size), Image.Resampling.BOX)
    color = np.asarray(photo, dtype=np.float32)
    broad = np.asarray(photo.filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32)
    red, green, blue = broad.transpose(2, 0, 1)
    luma = red * 0.28 + green * 0.57 + blue * 0.15
    variation = np.clip((luma - 120) * 0.16, -12, 16)[..., None]
    mask = np.asarray(Image.open(data / f"surface/{tile}.png").convert("RGB"))
    r, g, b = mask.transpose(2, 0, 1)
    road = (b >= 53) & (b <= 115) & (r < 128)
    water = b > 150
    lawn = (g >= 180) & (b < 45)
    walk = r >= 128

    def coverage(weights):
        im = Image.fromarray(weights.astype("uint8") * 255)
        return np.asarray(im.resize((size, size), Image.Resampling.BOX)) / 255.0

    # Old aerial captures include deep tree shadows and parked cars. Compress
    # their contrast so 3D trees and vehicles can supply the current lighting.
    leaf = np.clip((green - blue - 3) / 17, 0, 1) * np.clip(
        (green - red + 14) / 13, 0, 1
    )
    neutral = 0.30 * color + 0.27 * broad + np.array([142, 140, 128]) * 0.43
    turf = np.array([100, 143, 78]) + variation
    surface = blend(neutral, turf, np.maximum(leaf * 0.90, coverage(lawn)))
    surface = blend(surface, np.array([89, 94, 96]) + variation * 0.6, coverage(road))
    surface = blend(
        surface, np.array([184, 177, 157]) + variation * 0.4, coverage(walk)
    )
    surface = blend(
        surface, np.array([76, 115, 121]) + variation * 0.4, coverage(water)
    )
    atlas.paste(
        Image.fromarray(surface.clip(0, 255).astype("uint8")),
        ((tile % 16) * size, (tile // 16) * size),
    )

atlas.save(data / "campus-landscape.webp", quality=91, method=5)
