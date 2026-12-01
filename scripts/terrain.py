"""Rebuild the light terrain index buffer from the bundled elevation survey.

Run with Python, numpy and scipy. Every tile keeps its surveyed boundary and
is refined until the elevation error at every interior sample is below 75 cm in the distant mesh.
"""
from pathlib import Path

import numpy as np
from scipy.spatial import Delaunay

data = Path(__file__).resolve().parents[1] / "public" / "data"
elevation = np.fromfile(data / "elevation.bin", dtype="<i2").reshape(201, 201)
z, x = np.mgrid[:51, :51]
points = np.column_stack((x.ravel(), z.ravel()))
boundary = ((x == 0) | (z == 0) | (x == 50) | (z == 50)).ravel()


def tile_indices(heights):
    chosen = boundary.copy()
    while True:
        samples = np.flatnonzero(chosen)
        mesh = Delaunay(points[chosen])
        simplex = mesh.find_simplex(points)
        transform = mesh.transform[simplex]
        weights = np.einsum("ijk,ik->ij", transform[:, :2], points - transform[:, 2])
        weights = np.column_stack((weights, 1 - weights.sum(axis=1)))
        vertices = samples[mesh.simplices]
        interpolated = (weights * heights[vertices[simplex]]).sum(axis=1)
        error = np.abs(heights - interpolated)
        missing = np.flatnonzero((error > 75) & ~chosen)
        if not missing.size:
            return vertices[:, ::-1].astype("<u2").ravel()
        # Refine the worst sample of each triangle, keeping flat areas sparse.
        worst_first = missing[np.argsort(-error[missing])]
        _, first = np.unique(simplex[worst_first], return_index=True)
        chosen[worst_first[first]] = True


with (data / "terrain.bin").open("wb") as out:
    total = 0
    for row in range(4):
        for col in range(4):
            tile = elevation[50 * row:50 * row + 51, 50 * col:50 * col + 51]
            indices = tile_indices(tile.ravel())
            np.array([len(indices)], dtype="<u2").tofile(out)
            indices.tofile(out)
            total += len(indices) // 3
    print(f"Terrain uses {total:,} triangles.")
