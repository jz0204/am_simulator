"""Add a signed pavement-edge distance to the survey masks' alpha channel."""

import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter


def bake_pavement(folder):
    size, halo, cols, rows = 1024, 12, 16, 22
    full = slice(halo, -halo)
    axes = {
        0: (full, slice(None)),
        -1: (slice(0, halo), slice(-halo, None)),
        1: (slice(-halo, None), slice(0, halo)),
    }

    @lru_cache(maxsize=20)
    def classes(index):
        pixels = np.asarray(Image.open(folder / f"{index}.png").convert("RGB"))
        walk = pixels[:, :, 0] >= 128
        street = (~walk) & (pixels[:, :, 2] >= 43) & (pixels[:, :, 2] <= 115)
        return walk.astype("uint8") + street.astype("uint8") * 2

    for index in range(cols * rows):
        row, col = divmod(index, cols)
        padded = np.pad(classes(index), halo, mode="edge")
        for dz in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not (dx or dz) or not (
                    0 <= col + dx < cols and 0 <= row + dz < rows
                ):
                    continue
                source = classes(index + dz * cols + dx)
                oy, iy = axes[dz]
                ox, ix = axes[dx]
                padded[oy, ox] = source[iy, ix]

        # Negative outside; positive on each side of a street/sidewalk seam.
        # Filtering the distance, rather than the colours, smooths diagonal
        # edges without blurring the asphalt or the brick at the boundary.
        distance = np.full(padded.shape, -10.0, dtype="float32")
        if np.any(padded):
            outside = padded == 0
            distance[outside] = 0.5 - distance_transform_edt(outside)[outside]
            for kind in (1, 2):
                mask = padded == kind
                if mask.any():
                    distance[mask] = distance_transform_edt(mask)[mask] - 0.5
        distance = gaussian_filter(distance, 0.78)[full, full] * (400 / size)
        alpha = np.round(np.clip(182 + 24 * distance, 128, 255)).astype("uint8")
        file = folder / f"{index}.png"
        # RGB stays at full survey resolution. Alpha >= .5 also preserves its
        # precision through the premultiplied Canvas backing store on phones.
        image = Image.open(file).convert("RGB")
        image.putalpha(Image.fromarray(alpha))
        image.save(file, compress_level=7)


if __name__ == "__main__":
    bake_pavement(Path(sys.argv[1]))
