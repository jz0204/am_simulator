"""Bake College Station's OSM paths, intersections and outer campus from survey extracts.

Usage: python scripts/prepare-area.py INPUT_DIR BOUNDARY_OSM
INPUT_DIR contains ways-*.osm (OSM map exports), height.tif (USGS 3DEP,
201 x 276 at 32 m), and image-ROW-COL.jpg (four rows of two NAIP blocks).
The simulator's existing high-resolution core stays in its original files.
"""

import gzip
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer
from shapely.geometry import Polygon, box
from shapely.ops import linemerge

source = Path(sys.argv[1])
out = Path(__file__).resolve().parents[1] / "public" / "data"
forward = Transformer.from_crs(4326, 26914, always_xy=True)
extent = box(-4000, -2400, 2400, 6400)
core = box(-1600, -1600, 1600, 1600)
nodes, controls, ways, relations = {}, {}, {}, {}


def tags(e):
    return {t.get("k"): t.get("v") for t in e.findall("tag")}


for file in [*sorted(source.glob("ways-*.osm")), Path(sys.argv[2])]:
    doc = ET.parse(file)
    for n in doc.iterfind("node"):
        key = int(n.get("id"))
        if key in nodes:
            continue
        x, y = forward.transform(float(n.get("lon")), float(n.get("lat")))
        nodes[key] = (round(x - 754800, 1), round(3389800 - y, 1))
        ctrl = tags(n).get("highway")
        if ctrl in ("traffic_signals", "stop", "give_way"):
            controls[key] = 2 if ctrl == "traffic_signals" else 1
    for w in doc.iterfind("way"):
        key = int(w.get("id"))
        if key not in ways:
            ways[key] = ([int(n.get("ref")) for n in w.findall("nd")], tags(w))
    for e in doc.iterfind("relation"):
        relations[int(e.get("id"))] = (
            [
                (m.get("role"), int(m.get("ref")))
                for m in e.findall("member")
                if m.get("type") == "way"
            ],
            tags(e),
        )


def coordinates(refs):
    return [nodes[n] for n in refs if n in nodes]


def polygons(rings):
    geom = linemerge(rings) if rings else None
    if geom is None:
        return []
    return [
        Polygon(r.coords).buffer(0) for r in getattr(geom, "geoms", [geom]) if r.is_ring
    ]


def pairs(coords):
    return [[round(x, 1), round(z, 1)] for x, z in coords]


def rings(p):
    return [
        pairs(p.exterior.coords[:-1]),
        *[pairs(h.coords[:-1]) for h in p.interiors if Polygon(h).area > 4],
    ]


boundaries = [
    Polygon(coordinates(ways[k][0])).buffer(0)
    for role, k in relations[8556620][0]
    if role == "outer"
]
assert all(extent.covers(p) for p in boundaries)
height = np.asarray(Image.open(source / "height.tif"), dtype=float)
assert height.shape == (276, 201) and np.isfinite(height).all() and height.min() > 40
np.rint((height - 100) * 100).astype("<i2").tofile(out / "area-height.bin")


def elev(x, z):
    col = np.clip((x + 4000) / 32, 0, 199.9999)
    row = np.clip((z + 2400) / 32, 0, 274.9999)
    c = int(col)
    r = int(row)
    u = col - c
    v = row - r
    return (
        (1 - v) * ((1 - u) * height[r, c] + u * height[r, c + 1])
        + v * ((1 - u) * height[r + 1, c] + u * height[r + 1, c + 1])
        - 100
    )


# Add only the portion outside the previously surveyed core to avoid coincident walls.
buildings = []
land = []
claimed = set()


def add_building(shape, t):
    if shape.is_empty or core.covers(shape) or not extent.intersects(shape):
        return
    shape = shape.intersection(extent).difference(core).simplify(0.65)
    for p in getattr(shape, "geoms", [shape]):
        if p.geom_type != "Polygon" or p.area < 10:
            continue
        c = p.representative_point()
        name = t.get("name", "")
        typical = 4 if p.area < 320 else 7.5 if p.area < 1200 else 10.5
        try:
            h = float(t["height"].split(" ")[0])
        except (KeyError, ValueError):
            try:
                h = float(t["building:levels"]) * 3.6
            except (KeyError, ValueError):
                h = typical
        style = (
            "small"
            if p.area < 380
            else "garage"
            if "parking" in name.lower()
            else "stone"
            if p.area > 3200
            else "brick"
        )
        buildings.append(
            [name, style, round(elev(c.x, c.y) + min(65, max(2.6, h)), 1), rings(p)]
        )


for members, t in relations.values():
    if t.get("type") != "multipolygon" or "building" not in t:
        continue
    lines = {"outer": [], "inner": []}
    for role, k in members:
        if role in lines and k in ways:
            points = coordinates(ways[k][0])
            if len(points) > 1:
                lines[role].append(points)
                claimed.add(k)
    holes = polygons(lines["inner"])
    for shell in polygons(lines["outer"]):
        p = shell
        for h in holes:
            if p.covers(h.representative_point()):
                p = p.difference(h)
        add_building(p, t)

roadclasses = {
    "motorway": 4,
    "motorway_link": 4,
    "trunk": 4,
    "trunk_link": 4,
    "primary": 4,
    "primary_link": 3,
    "secondary": 3,
    "secondary_link": 3,
    "tertiary": 3,
    "tertiary_link": 3,
    "residential": 2,
    "unclassified": 2,
    "living_street": 2,
    "service": 1,
    "footway": 0,
    "path": 0,
    "pedestrian": 0,
    "cycleway": 0,
    "steps": 0,
    "track": 1,
}
node_ids = {}
locations = []
network = []
lane_counts = {}


def add_road(prefix, seq, tags):
    lanes = tags.get("lanes", "")
    if lanes.isdigit() and 1 <= int(lanes) <= 10:
        lane_counts[len(network)] = int(lanes)
    network.append(prefix + seq)


def use_node(k):
    if k not in node_ids:
        node_ids[k] = len(locations)
        x, z = nodes[k]
        seq = [round(x * 10), round(z * 10)]
        if k in controls:
            seq.append(controls[k])
        locations.append(seq)
    return node_ids[k]


for key, (refs, t) in sorted(ways.items()):
    pts = coordinates(refs)
    if len(pts) < 2:
        continue
    if "building" in t and key not in claimed and len(pts) > 3 and pts[0] == pts[-1]:
        add_building(Polygon(pts).buffer(0), t)
    nature = t.get("natural") or t.get("landuse") or t.get("leisure")
    if (
        len(pts) > 3
        and pts[0] == pts[-1]
        and nature
        in (
            "water",
            "grass",
            "wood",
            "forest",
            "park",
            "pitch",
            "meadow",
            "golf_course",
        )
    ):
        shape = (
            Polygon(pts).buffer(0).intersection(extent).difference(core).simplify(1.5)
        )
        for p in getattr(shape, "geoms", [shape]):
            if p.geom_type == "Polygon" and p.area > 200:
                land.append([int(nature != "water"), pairs(p.exterior.coords[:-1])])
    highway = t.get("highway")
    if highway not in roadclasses or t.get("indoor") == "yes" or t.get("area") == "yes":
        continue
    kind = roadclasses[highway]
    car = (
        kind > 0
        and t.get("motor_vehicle", t.get("vehicle")) not in ("no", "private")
        and highway != "track"
    )
    foot = (kind == 0 or highway in ("living_street", "track")) and t.get(
        "foot"
    ) not in ("no", "private")
    scooter = (
        (
            foot
            or highway in ("residential", "unclassified", "living_street", "cycleway")
            or "cycleway" in t
        )
        and highway != "steps"
        and t.get("bicycle") not in ("no", "dismount")
    )
    flags = int(car) + 2 * int(foot) + 4 * int(scooter)
    if t.get("access") in ("private", "no") or t.get("service") in (
        "driveway",
        "drive-through",
    ):
        flags = 0
    if flags and any(t.get(k, "no") != "no" for k in ("bridge", "tunnel", "covered")):
        flags |= 16
    oneway = t.get("oneway")
    reverse = oneway == "-1"
    if oneway in ("yes", "1", "true", "-1") or t.get("junction") == "roundabout":
        flags |= 8
    limit = round([0, 4, 8, 11, 14][kind])
    maxspeed = t.get("maxspeed", "").lower()
    try:
        v = float(maxspeed.split()[0])
        limit = round(min(22, max(3, v * (0.44704 if "mph" in maxspeed else 1 / 3.6))))
    except (ValueError, IndexError):
        pass
    seq = []
    prefix = [kind, flags, limit]
    for k in reversed(refs) if reverse else refs:
        if k not in nodes:
            continue
        x, z = nodes[k]
        if -4000 <= x <= 2400 and -2400 <= z <= 6400:
            i = use_node(k)
            if not seq or seq[-1] != i:
                seq.append(i)
        else:
            if len(seq) > 1:
                add_road(prefix, seq, t)
            seq = []
    if len(seq) > 1:
        add_road(prefix, seq, t)
area = {
    "boundary": [rings(p)[0] for p in boundaries],
    "buildings": buildings,
    "land": land,
    "nodes": locations,
    "ways": network,
    "lanes": lane_counts,
}
raw = json.dumps(area, separators=(",", ":"), ensure_ascii=False).encode()
(out / "area.json").write_bytes(raw)
(out / "area.json.gz").write_bytes(gzip.compress(raw, mtime=0))
mosaic = Image.new("RGB", (4096, 5632))
for row in range(4):
    for col in range(2):
        im = Image.open(source / f"image-{row}-{col}.jpg")
        assert im.size == (2048, 1408)
        mosaic.paste(im, (col * 2048, row * 1408))
mosaic.resize((800, 1100), Image.Resampling.LANCZOS).save(
    out / "area-aerial.webp", quality=77, method=5
)
for row in range(11):
    for col in range(8):
        if 3 <= col <= 6 and 1 <= row <= 4:
            continue
        x = col * 512
        y = row * 512
        mosaic.crop((x, y, x + 512, y + 512)).save(
            out / f"area-{row * 8 + col}.webp", quality=83, method=5
        )
print(
    len(buildings),
    "additional buildings,",
    len(locations),
    "network nodes,",
    len(network),
    "ways; university parcels",
    round(sum(p.area for p in boundaries) / 1e6, 2),
    "km²",
)
