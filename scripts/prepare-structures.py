"""Reproject detailed TAMU SketchUp scene objects that match mapped campus buildings.
Input is a cache of I3S 1.6 leaf node documents and decompressed geometry buffers
from SketchupCampus_2082019/SceneServer/layers/0. The source uses per-node geographic offsets.
"""

import json
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import MultiPoint, Polygon

src = Path(sys.argv[1])
out = Path(__file__).resolve().parents[1] / "public/data"
core = json.loads((out / "campus.json").read_text())
area = json.loads((out / "area.json").read_text())
detail = json.loads((out / "campus-detail.json").read_text())
footprints = [
    Polygon(
        [p[:2] for p in b["r"][0]], [[p[:2] for p in ring] for ring in b["r"][1:]]
    ).buffer(0)
    for b in core["buildings"]
]
names = [b["n"] for b in core["buildings"]]
for n, _, h, rings in area["buildings"] + detail["buildings"]:
    footprints.append(Polygon(rings[0], rings[1:]).buffer(0))
    names.append(n)
tree = STRtree(footprints)
matches = {}
tr = Transformer.from_crs(4326, 26914, always_xy=True)
coregrid = np.fromfile(out / "elevation.bin", "<i2").reshape(201, 201)
outergrid = np.fromfile(out / "area-height.bin", "<i2").reshape(276, 201)


def ground(x, z):
    if max(abs(x), abs(z)) <= 1600:
        return coregrid[round((z + 1600) / 16), round((x + 1600) / 16)] * 0.01
    return (
        outergrid[
            min(275, max(0, round((z + 2400) / 32))),
            min(200, max(0, round((x + 4000) / 32))),
        ]
        * 0.01
    )


for leaf in json.loads((src / "leaves.json").read_text()):
    data = (src / (leaf["id"] + ".bin")).read_bytes()
    n, k = map(int, np.frombuffer(data[:8], "<u4"))
    relative = np.frombuffer(data, "<f4", n * 3, 8).reshape(-1, 3)
    lon, lat, y = leaf["mbs"][:3]
    x, north = tr.transform(
        lon + relative[:, 0].astype(float), lat + relative[:, 1].astype(float)
    )
    pts = np.column_stack((x - 754800, relative[:, 2] + y, 3389800 - north))
    ranges = np.frombuffer(data, "<u4", k * 2, 8 + n * 36 + k * 8).reshape(-1, 2)
    for a, b in ranges:
        obj = pts[int(a) * 3 : int(b + 1) * 3].copy()
        count = len(obj) // 3
        if count < 52:
            continue
        hull = MultiPoint(obj[:: max(1, len(obj) // 4000), :][:, [0, 2]]).convex_hull
        if hull.area < 30:
            continue
        best = 0.62
        idx = None
        for i in tree.query(hull):
            poly = footprints[i]
            over = poly.intersection(hull).area
            score = min(over / hull.area, over / max(1, poly.area))
            if score > best:
                idx = int(i)
                best = score
        if idx is None or names[idx] in (
            "Kyle Field",
            "Reed Arena",
            "Academic Building",
            "Albritton Bell Tower",
        ):
            continue
        if idx in matches and matches[idx][0] > count:
            continue
        p = footprints[idx].representative_point()
        base = np.percentile(obj[:, 1], 1)
        if np.percentile(obj[:, 1], 99) - base < 2.4:
            continue
        obj[:, 1] += ground(p.x, p.y) - base
        matches[idx] = (count, obj)
vertices = np.fromfile(out / "roof-vertices.bin", "<i2").reshape(-1, 3) * 0.1
faces = np.fromfile(out / "roof-indices.bin", "<u4").reshape(-1, 3)
from shapely import points

selected = [footprints[i].buffer(0.9) for i in matches if i < len(core["buildings"])]
# Rudder's hand-built tower has its own roof over the mapped footprint.
selected.append(footprints[names.index("Rudder Tower")])
centres = vertices[faces].mean(axis=1)
drop = set(
    STRtree(selected)
    .query(points(centres[:, 0], centres[:, 2]), predicate="intersects")[0]
    .tolist()
)
runs = []
for i in sorted(drop):
    if runs and runs[-1][1] == i:
        runs[-1][1] += 1
    else:
        runs.append([i, i + 1])
chunks = []
lookup = []
start = 0
for i, (count, obj) in sorted(matches.items()):
    ox = round(float(np.mean(obj[:, 0])))
    oz = round(float(np.mean(obj[:, 2])))
    obj[:, 0] -= ox
    obj[:, 2] -= oz
    chunks.append(np.rint(obj * 20).astype("<i2"))
    lookup.append([i, ox, oz, start, len(obj)])
    start += len(obj)
np.concatenate(chunks).tofile(out / "structure-mesh.bin")
(out / "structure-mesh.json").write_text(
    json.dumps({"objects": lookup, "replacedRoofs": runs}, separators=(",", ":"))
)
print(
    len(lookup),
    "matched campus architectural models,",
    start // 3,
    "faces,",
    len(drop),
    "superseded roof faces",
    flush=True,
)
