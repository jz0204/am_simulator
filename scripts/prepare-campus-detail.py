"""Bake TAMU GIS surfaces, complementary structures, and lidar roof levels.

Input arguments are a directory of university feature queries (EPSG:26914,
one JSON feature list per layer), a directory of OSM ways-*.osm extracts,
and the USGS RedRiver EPT LAZ directory used by prepare-canopy.py.
"""

import gzip
import json
import math
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

import laspy
import numpy as np
from PIL import Image, ImageDraw
from pavement_masks import bake_pavement
from pyproj import Transformer
from shapely import STRtree, contains_xy
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union

src, osm, lidar = map(Path, sys.argv[1:])
out = Path(__file__).resolve().parents[1] / "public/data"
area = json.loads((out / "area.json").read_text())
core = json.loads((out / "campus.json").read_text())
world = box(-4000, -2400, 2400, 6400)


def features(layer):
    return json.loads((src / (layer + ".json")).read_text())


def local(pt):
    return (round(pt[0] - 754800, 2), round(3389800 - pt[1], 2))


def polys(geom):
    if geom.geom_type == "Polygon":
        return [geom] if not geom.is_empty else []
    return [
        p
        for p in getattr(geom, "geoms", [])
        if p.geom_type == "Polygon" and not p.is_empty
    ]


def rings(p):
    return [
        [[round(x, 1), round(z, 1)] for x, z in r.coords[:-1]]
        for r in [p.exterior, *p.interiors]
    ]


def feature_shape(f):
    # Esri exterior rings are clockwise in projected east/north coordinates.
    rings = [Polygon(list(map(local, r))) for r in f["geometry"]["rings"] if len(r) > 3]
    shells = [p.buffer(0) for p in rings if p.exterior.is_ccw]
    holes = [p.buffer(0) for p in rings if not p.exterior.is_ccw]
    poly = unary_union(shells).difference(unary_union(holes)).intersection(world)
    return polys(poly.simplify(0.19))


def write(name, data):
    raw = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode()
    (out / f"{name}.json").write_bytes(raw)
    (out / f"{name}.json.gz").write_bytes(gzip.compress(raw, mtime=0))


# Put each measured roof in a common 4 m grid to estimate its eave and ridge.
grid = np.full((2200, 1600), -100, np.float32)
tr = Transformer.from_crs(3857, 26914, always_xy=True)
for f in sorted(lidar.glob("*.laz")):
    if int(f.name.split("-")[0]) > 8:
        continue
    p = laspy.read(f)
    x, y = tr.transform(np.asarray(p.x), np.asarray(p.y))
    z = np.asarray(p.z) - 100
    c = np.floor((x - 750800) / 4).astype(int)
    r = np.floor((3392200 - y) / 4).astype(int)
    keep = (
        (r >= 0)
        & (r < 2200)
        & (c >= 0)
        & (c < 1600)
        & (np.asarray(p.classification) != 7)
    )
    np.maximum.at(grid, (r[keep], c[keep]), z[keep])
heights = np.fromfile(out / "area-height.bin", dtype="<i2").reshape(276, 201) * 0.01


def ground(x, z):
    return heights[
        min(275, max(0, round((z + 2400) / 32))),
        min(200, max(0, round((x + 4000) / 32))),
    ]


def roof_samples(p):
    x, z, X, Z = p.bounds
    left = max(0, math.floor((x + 4000) / 4))
    top = max(0, math.floor((z + 2400) / 4))
    right = min(1600, math.ceil((X + 4000) / 4))
    bottom = min(2200, math.ceil((Z + 2400) / 4))
    h = grid[top:bottom, left:right]
    r, c = np.mgrid[top:bottom, left:right]
    wx = c * 4 - 3998
    wz = r * 4 - 2398
    good = contains_xy(p, wx, wz) & (h > ground(p.centroid.x, p.centroid.y) + 2.6)
    return wx[good], wz[good], h[good]


allbuild = [
    Polygon([(x, z) for x, z, y in b["r"][0]]).buffer(0) for b in core["buildings"]
]
outer = [Polygon(b[3][0], b[3][1:]).buffer(0) for b in area["buildings"]]
allbuild.extend(outer)
idx = STRtree(allbuild)
added = []
rooflevels = {}
raised = []


def measure(poly, fallback):
    x, z, h = roof_samples(poly)
    floor = ground(poly.centroid.x, poly.centroid.y)
    if len(h) < max(3, poly.area * 0.012):
        return fallback
    base = round(float(np.percentile(h, 35)), 1)
    if not floor + 2.6 < base < floor + 80:
        return fallback
    if len(h) > 20:
        high = np.percentile(h, 82)
        mask = (h > base + 2.8) & (h < high + 2)
        if high > base + 3 and np.sum(mask) > 4:
            parts = unary_union(
                [box(a - 2, b - 2, a + 2, b + 2) for a, b in zip(x[mask], z[mask])]
            ).intersection(poly.buffer(-0.35))
            for p in polys(parts):
                if p.area > 48:
                    raised.append(
                        [base, round(float(high), 1), rings(p.simplify(0.85))]
                    )
    return base


for i, (poly, b) in enumerate(zip(outer, area["buildings"])):
    if poly.area > 24:
        rooflevels[i] = float(measure(poly, b[2]))
for f in features("Structures"):
    for p in feature_shape(f):
        if p.area < 12:
            continue
        near = idx.query(p.buffer(2))
        covered = unary_union([allbuild[n] for n in near])
        if (
            not covered.is_empty
            and p.intersection(covered.buffer(1)).area > p.area * 0.12
        ):
            continue
        h = measure(
            p,
            round(ground(p.centroid.x, p.centroid.y) + (4.2 if p.area < 300 else 8), 1),
        )
        added.append(
            [
                f["attributes"]["Abbrev"].strip(),
                "small" if p.area < 180 else "stone",
                float(h),
                rings(p),
            ]
        )
        allbuild.append(p)
# A surface mask supplies continuous material changes at survey boundaries.
layers = []
curbs = []
tracks = []
fountains = []
markings = []
fixtures = set()
entrances = set()
for k, r in core["land"] + area["land"]:
    layers.append((Polygon(r).buffer(0), 1 if k else 5))


# Join adjacent survey parcels before drawing curbs. Bound the setback by both
# adjoining segment lengths so rounding never consumes a narrow path or island.
def round_ring(ring):
    points = list(ring.coords)[:-1]
    result = []
    for i, (x, z) in enumerate(points):
        ax, az = points[i - 1]
        bx, bz = points[(i + 1) % len(points)]
        left, right = math.hypot(ax - x, az - z), math.hypot(bx - x, bz - z)
        if min(left, right) < 0.01:
            continue
        ax, az = (ax - x) / left, (az - z) / left
        bx, bz = (bx - x) / right, (bz - z) / right
        turn = math.acos(max(-1, min(1, -ax * bx - az * bz)))
        cut = min(0.43 * left, 0.43 * right, 0.95 * math.tan(turn / 2))
        if cut < 0.13:
            result.append((x, z))
            continue
        count = min(8, max(2, math.ceil(cut / 0.26)))
        for j in range(count + 1):
            t = j / count
            result.append(
                (
                    x + cut * ((1 - t) ** 2 * ax + t * t * bx),
                    z + cut * ((1 - t) ** 2 * az + t * t * bz),
                )
            )
    return result if len(result) >= 3 else points


walk_features = list(features("Sidewalks"))
survey_walks = [
    p
    for f in walk_features
    if f["attributes"].get("Type", "").strip() not in ("Sand", "Crushed Granite")
    for p in feature_shape(f)
]
walk_index = STRtree(survey_walks)
for k, flags, s, *ids in area["ways"]:
    pts = [(area["nodes"][i][0] * 0.1, area["nodes"][i][1] * 0.1) for i in ids]
    line = LineString(pts)
    if k == 0:
        nearby = walk_index.query(line.buffer(1.2))
        if len(nearby):
            measured = unary_union([survey_walks[i] for i in nearby])
            # Do not paint a second, wider path over a measured sidewalk.
            if measured.buffer(1.15).covers(line):
                continue
            line = line.difference(measured)
    if not line.is_empty:
        layers.append(
            (line.buffer([1.05, 2, 3.1, 4.6, 6.1][k], quad_segs=5), 2 if k == 0 else 3)
        )
counts = Counter()
for layer, material in [
    ("GolfCourses", 1),
    ("SportsandRecFields", 1),
    ("Ponds", 5),
    ("ParkingLots", 4),
    ("AirportRunway", 7),
    ("Streets", 3),
    ("Sidewalks", 2),
    ("CampusPoolsFountains", 5),
]:
    if layer == "Sidewalks":
        counts[layer] += len(survey_walks)
        joined = unary_union(survey_walks).simplify(0.42, preserve_topology=True)
        for part in polys(joined):
            rounded = Polygon(
                round_ring(part.exterior), [round_ring(r) for r in part.interiors]
            ).buffer(0)
            for p in polys(rounded):
                layers.append((p, 2))
                for ring in rings(p):
                    curbs.append([2, ring + [ring[0]]])
    for f in walk_features if layer == "Sidewalks" else features(layer):
        if layer == "Sidewalks" and f["attributes"].get("Type", "").strip() not in (
            "Sand",
            "Crushed Granite",
        ):
            continue
        for p in feature_shape(f):
            counts[layer] += 1
            kind = f["attributes"].get("Type", "").strip()
            code = 6 if kind in ("Sand", "Crushed Granite") else material
            if layer == "GolfCourses" and kind == "Course":
                continue
            if layer == "ParkingLots" and f["attributes"]["LotType"] not in (
                "Surface",
                " ",
            ):
                continue
            layers.append((p, code))
            if layer in ("Sidewalks", "CampusPoolsFountains"):
                for ring in rings(p):
                    if len(ring) > 2:
                        curbs.append(
                            [2 if layer == "Sidewalks" else 5, ring + [ring[0]]]
                        )
            if layer == "CampusPoolsFountains" and kind == "Fountain":
                c = p.representative_point()
                fountains.append(
                    [round(c.x, 1), round(c.y, 1), min(2.5, math.sqrt(p.area) / 5)]
                )
for name, lines in [("Railroad", tracks), ("SportsandRecFieldLine", markings)]:
    for f in features(name):
        for path in f["geometry"]["paths"]:
            line = LineString(list(map(local, path))).intersection(world)
            for l in getattr(line, "geoms", [line]):
                if l.geom_type == "LineString" and l.length > 1:
                    lines.append(
                        [[round(x, 1), round(z, 1)] for x, z in l.simplify(0.15).coords]
                    )
for p in allbuild:
    layers.append((p, 8))
layers = [(g, k) for g, k in layers if not g.is_empty]
index = STRtree([l[0] for l in layers])
folder = out / "surface"
folder.mkdir(exist_ok=True)
# Independent shader weights interpolate across mapped boundaries without steps.
palette = [
    0,
    0,
    0,
    0,
    255,
    0,
    255,
    0,
    0,
    0,
    0,
    85,
    0,
    0,
    85,
    0,
    0,
    255,
    0,
    0,
    0,
    0,
    0,
    85,
    0,
    0,
    85,
]
scale = 2048 / 400
for tile in range(352):
    x = -4000 + (tile % 16) * 400
    z = -2400 + tile // 16 * 400
    frame = box(x, z, x + 400, z + 400)
    im = Image.new("P", (2048, 2048))
    im.putpalette(palette)
    for n in sorted(index.query(frame)):
        geom, k = layers[n]
        for p in polys(geom.intersection(frame)):
            coordinates = lambda r: [
                ((xx - x) * scale, (zz - z) * scale) for xx, zz in r.coords
            ]
            # A stencil preserves surfaces beneath courtyards and traffic islands.
            left, top, right, bottom = p.bounds
            ox = math.floor((left - x) * scale)
            oy = math.floor((top - z) * scale)
            mask = Image.new(
                "1",
                (
                    max(1, math.ceil((right - x) * scale) - ox + 1),
                    max(1, math.ceil((bottom - z) * scale) - oy + 1),
                ),
            )
            pen = ImageDraw.Draw(mask)
            for j, r in enumerate([p.exterior, *p.interiors]):
                pen.polygon(
                    [(a - ox, b - oy) for a, b in coordinates(r)], fill=int(j == 0)
                )
            im.paste(int(k), (ox, oy, ox + mask.width, oy + mask.height), mask)
    im.convert("RGB").resize((1024, 1024), Image.Resampling.BOX).save(
        folder / f"{tile}.png", compress_level=7
    )
bake_pavement(folder)
convert = Transformer.from_crs(4326, 26914, always_xy=True)
for file in osm.glob("ways-*.osm"):
    for node in ET.parse(file).iterfind("node[tag]"):
        t = {v.get("k"): v.get("v") for v in node.findall("tag")}
        k = (
            t.get("amenity")
            or t.get("highway")
            or t.get("barrier")
            or t.get("man_made")
            or t.get("emergency")
        )
        if t.get("entrance", "no") == "no" and k not in (
            "bench",
            "street_lamp",
            "bollard",
            "waste_basket",
            "bicycle_parking",
            "traffic_signals",
            "stop",
            "fire_hydrant",
            "flagpole",
            "drinking_water",
            "crossing",
        ):
            continue
        x, z = local(convert.transform(float(node.get("lon")), float(node.get("lat"))))
        if not world.contains(Point(x, z)):
            continue
        if t.get("entrance", "no") != "no":
            entrances.add((round(x, 1), round(z, 1)))
        elif k:
            if k == "crossing":
                markings = t.get("crossing:markings", "")
                if markings == "lines":
                    k = "crossing_lines"
                elif (
                    markings.startswith(("zebra", "ladder"))
                    or markings == "yes"
                    or (not markings and t.get("crossing") in ("marked", "zebra"))
                ):
                    k = "crossing_marked"
            fixtures.add((k, round(x, 1), round(z, 1)))
write(
    "campus-detail",
    dict(
        buildings=added,
        heights=rooflevels,
        raised=raised,
        # A short chord is sufficient once the geometry is rounded and sampled
        # to decimetres. Avoid extra instances for collinear curb pieces.
        curbs=[
            [kind, list(LineString(path).simplify(0.065).coords) if kind == 2 else path]
            for kind, path in curbs
        ],
        rails=tracks,
        lines=markings,
        fountains=fountains,
        fixtures=sorted(fixtures),
        doors=sorted(entrances),
    ),
)
print(
    counts,
    len(added),
    "added structures",
    len(raised),
    "roof sections",
    len(fixtures),
    "fixtures",
    len(entrances),
    "entrances",
    flush=True,
)
