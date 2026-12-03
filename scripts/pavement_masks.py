"""Add a signed pavement-edge distance to the survey masks' alpha channel."""

import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter


def academic_court(image):
    """Replace the outdated central planting outline with the two Sully tree beds."""
    # Local metres across and in front of the monument on tile 90 (400 m square).
    zz, xx = np.mgrid[:image.height, :image.width]
    dx = (xx + 0.5) * 400 / image.width - 84.89
    dz = -400 + (zz + 0.5) * 400 / image.height + 206.44
    angle = 0.69 - np.pi / 2
    u = np.cos(angle) * dx - np.sin(angle) * dz
    v = np.sin(angle) * dx + np.cos(angle) * dz
    patch = (np.abs(u) < 12.15) & (v > -10.7) & (v < 5.4)
    distance = (np.hypot((np.abs(u)-7.5)/3.65, (v+1.4)/2.85) - 1) * 2.85
    walk = np.clip(0.5 + distance / (400/image.width), 0, 1)
    rgba = np.array(image)
    rgba[patch, 0] = np.rint(255 * walk[patch])
    rgba[patch, 1] = 255 - rgba[patch, 0]
    rgba[patch, 2] = 0
    rgba[patch, 3] = np.rint(np.clip(182 + 24*distance[patch], 128, 255))
    return Image.fromarray(rgba)


def bake_pavement(folder):
    size, halo, cols, rows = 1024, 12, 16, 22
    full = slice(halo, -halo)
    axes = {
        0: (full, slice(None)),
        -1: (slice(0, halo), slice(-halo, None)),
        1: (slice(-halo, None), slice(0, halo)),
    }

    @lru_cache(maxsize=20)
    def coverage(index):
        pixels = np.asarray(Image.open(folder / f"{index}.png").convert("RGB"))
        walk = pixels[:, :, 0]
        blue = pixels[:, :, 2].astype("uint16")
        street = np.where(blue <= 115, np.minimum(255, blue * 3), 0).astype("uint8")
        return np.stack([walk, street], axis=-1)

    for index in range(cols * rows):
        row, col = divmod(index, cols)
        padded = np.pad(
            coverage(index), ((halo, halo), (halo, halo), (0, 0)), mode="edge"
        )
        for dz in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not (dx or dz) or not (
                    0 <= col + dx < cols and 0 <= row + dz < rows
                ):
                    continue
                source = coverage(index + dz * cols + dx)
                oy, iy = axes[dz]
                ox, ix = axes[dx]
                padded[oy, ox] = source[iy, ix]

        # Resolve fractional edge coverage from the supersampled vector raster.
        # A distance measured only to thresholded pixel centres leaves a repeating
        # scallop along diagonal brick bands. The local coverage gradient locates
        # the boundary between pixels for the nearest metre of the material.
        fields = []
        for channel in range(2):
            fraction = padded[:, :, channel].astype("float32") / 255
            mask = fraction >= 0.5
            if not mask.any():
                fields.append(np.full(mask.shape, -10.0, dtype="float32"))
                continue
            distance = np.where(
                mask,
                distance_transform_edt(mask) - 0.5,
                0.5 - distance_transform_edt(~mask),
            )
            distance = gaussian_filter(distance, 0.85)
            opacity = gaussian_filter(fraction, 1.15)
            gz, gx = np.gradient(opacity)
            # Linearize the Gaussian CDF near its midpoint. Blend back to the
            # metric distance before the derivative flattens out.
            local = (opacity - 0.5) / np.maximum(0.10, np.hypot(gx, gz))
            blend = np.clip(1.7 - np.abs(distance), 0.0, 1.0)
            fields.append(distance + blend * (np.clip(local, -1.7, 1.7) - distance))
        distance = np.maximum(*fields)[full, full] * (400 / size)
        alpha = np.round(np.clip(182 + 24 * distance, 128, 255)).astype("uint8")
        file = folder / f"{index}.png"
        # RGB stays at full survey resolution. Alpha >= .5 also preserves its
        # precision through the premultiplied Canvas backing store on phones.
        image = Image.open(file).convert("RGB")
        image.putalpha(Image.fromarray(alpha))
        if index == 90:
            image = academic_court(image)
        image.save(file, compress_level=7)


if __name__ == "__main__":
    bake_pavement(Path(sys.argv[1]))
