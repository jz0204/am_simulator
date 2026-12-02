"""Bake University Drive frontage from the same OSM ways-*.osm used by prepare-area.py
and the College Station Interactive Map building layer (12). Usage:
  python scripts/prepare-university-drive.py OSM_DIR [CITY_FEATURES_JSON]
The optional cache is a JSON array of queried Esri features in EPSG:26914.
"""

import json
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points, unary_union

project = Path(__file__).resolve().parents[1]
data = project / "public/data"
world = box(-4000, -2400, 2400, 6400)
projector = Transformer.from_crs(4326, 26914, always_xy=True)
nodes, ways, pois = {}, {}, {}
for source in sorted(Path(sys.argv[1]).glob("ways-*.osm")):
    doc = ET.parse(source)
    for node in doc.iterfind("node"):
        key = node.get("id")
        if key in nodes:
            continue
        x, y = projector.transform(float(node.get("lon")), float(node.get("lat")))
        nodes[key] = (round(x - 754800, 1), round(3389800 - y, 1))
        tags = {t.get("k"): t.get("v") for t in node.findall("tag")}
        if tags.get("name") and (
            tags.get("shop")
            or tags.get("amenity")
            in {"restaurant", "fast_food", "pub", "bar", "bank", "cafe"}
        ):
            pois[key] = tags
    for way in doc.iterfind("way"):
        ways[way.get("id")] = (
            [n.get("ref") for n in way.findall("nd")],
            {t.get("k"): t.get("v") for t in way.findall("tag")},
        )
streets = [
    LineString([nodes[k] for k in refs])
    for refs, t in ways.values()
    if t.get("highway")
    and t.get("name") in {"University Drive", "University Drive East"}
    and all(k in nodes for k in refs)
]
road = unary_union(streets).intersection(world)
corridor = road.buffer(130).intersection(world)


def polygon(rings):
    return Polygon(
        [p[:2] for p in rings[0]], [[p[:2] for p in r] for r in rings[1:] if len(r) > 2]
    ).buffer(0)


def read(name):
    return json.loads((data / (name + ".json")).read_text())


def city_features():
    if len(sys.argv) > 2:
        return json.loads(Path(sys.argv[2]).read_text())
    url = "https://gis.cstx.gov/csgis/rest/services/IT_GIS/CollegeStationInteractiveMap/MapServer/12/query?"

    def query(**args):
        with urllib.request.urlopen(
            url + urllib.parse.urlencode(dict(f="json", **args)), timeout=60
        ) as res:
            return json.load(res)

    x, z, u, v = corridor.bounds
    ids = query(
        geometry=f"{x + 754800},{3389800 - v},{u + 754800},{3389800 - z}",
        inSR=26914,
        geometryType="esriGeometryEnvelope",
        spatialRel="esriSpatialRelIntersects",
        returnIdsOnly="true",
    )["objectIds"]
    features = []
    for i in range(0, len(ids), 100):
        features.extend(
            query(
                objectIds=",".join(map(str, ids[i : i + 100])),
                outSR=26914,
                outFields="OBJECTID,FEATURE_TYPE,STORIES,BUILDING_HEIGHT,LIDAR_HEIGHT,LANDUSE_TYPE,PROJECT_STATUS",
                returnGeometry="true",
                geometryPrecision=2,
            )["features"]
        )
    return features


city, city_tags = [], []
for f in city_features():
    attr = f["attributes"]
    if attr.get("PROJECT_STATUS") in {
        "AWAITING REVISIONS",
        "PENDING",
        "APPROVED - DP ISSUED",
    }:
        continue
    # Esri uses winding to mark holes. Symmetric difference also handles detached wings.
    shape = Polygon()
    for r in f["geometry"]["rings"]:
        if len(r) >= 4:
            shape = shape.symmetric_difference(
                Polygon([(x - 754800, 3389800 - y) for x, y in r]).buffer(0)
            )
    for piece in getattr(shape, "geoms", [shape]):
        if (
            piece.geom_type == "Polygon"
            and piece.area >= 18
            and corridor.intersects(piece)
        ):
            city.append(piece)
            city_tags.append(attr)

osm, osm_tags = [], []
for key, (refs, t) in ways.items():
    if (
        not t.get("building")
        or len(refs) < 4
        or refs[0] != refs[-1]
        or not all(k in nodes for k in refs)
    ):
        continue
    p = Polygon([nodes[k] for k in refs]).buffer(0)
    if p.geom_type == "Polygon" and p.area >= 18 and corridor.intersects(p):
        osm.append(p)
        osm_tags.append(t)
otree, ctree = STRtree(osm), STRtree(city)


def match(p, tree, shapes):
    best, index = 0, None
    for i in tree.query(p):
        cover = p.intersection(shapes[i]).area / max(p.area, shapes[i].area)
        if cover > max(best, 0.43):
            best, index = cover, i
    return index


campus, area, detail = map(read, ["campus", "area", "campus-detail"])
university = unary_union([Polygon(r).buffer(0) for r in area["boundary"] if len(r) > 2])
survey = {o[0] for o in read("structure-mesh")["objects"]}
core = campus["buildings"]
existing = core + [
    {"n": n, "r": r, "s": s} for n, s, h, r in area["buildings"] + detail["buildings"]
]
poly = [polygon(b["r"]) for b in existing]
etree = STRtree(poly)
poi_shapes = [Point(nodes[k]) for k in pois]
poi_tags = list(pois.values())
ptree = STRtree(poi_shapes)


def kind_and_label(p, name, t, city):
    label = name or t.get("name", "")
    local = [poi_tags[i] for i in ptree.query(p, predicate="contains")]
    if not label and len(local) == 1:
        label = local[0]["name"]
    business = next((c for c in local if c["name"] == label), {})
    hints = (
        label + " " + t.get("building", "") + " " + (city.get("FEATURE_TYPE") or "")
    ).lower()
    if "parking" in hints or "garage" in hints:
        kind = "garage"
    elif "church" in hints or "methodist" in hints or "baptist" in hints:
        kind = "church"
    elif (
        "hotel" in hints
        or t.get("tourism") in {"motel", "hotel"}
        or " suites" in hints
        or "inn" in label.lower().split()
    ):
        kind = "hotel"
    elif any(k in hints for k in ["dormitory", "residence hall", "apartments"]):
        kind = "housing"
    elif any(
        k in hints for k in ["bank", "clinic", "credit union", "urgent care", "office"]
    ):
        kind = "office"
    elif (
        (t.get("amenity") or business.get("amenity"))
        in {"fast_food", "restaurant", "cafe", "pub", "bar"}
        or t.get("shop")
        or business.get("shop")
    ) or any(
        k in hints
        for k in [
            "retail",
            "grill",
            "cafe",
            "cantina",
            "steakhouse",
            "jewelry",
            "outfitter",
        ]
    ):
        kind = "shop"
    elif t.get("building") == "commercial":
        kind = "office"
    elif "high-density residential" in hints:
        kind = "housing"
    elif any(k in hints for k in ["detached", "house", "low-density residential"]):
        kind = "home"
    elif p.intersection(university).area > p.area / 2:
        kind = "campus"
    elif any(
        k in hints for k in ["center", "centre", "engineering", "fire department"]
    ):
        kind = "office"
    else:
        kind = "shop"
    return kind, label


# Sample the same core/regional elevation grids used by the simulator.
core_h = np.fromfile(data / "elevation.bin", dtype="<i2").reshape(201, 201)
area_h = np.fromfile(data / "area-height.bin", dtype="<i2").reshape(276, 201)


def sample(grid, u, v):
    u = np.clip(u, 0, grid.shape[1] - 1.001)
    v = np.clip(v, 0, grid.shape[0] - 1.001)
    i, j = int(u), int(v)
    a, b = u - i, v - j
    return float(
        (
            (1 - b) * ((1 - a) * grid[j, i] + a * grid[j, i + 1])
            + b * ((1 - a) * grid[j + 1, i] + a * grid[j + 1, i + 1])
        )
        * 0.01
    )


def grade(p):
    x, z = p.x, p.y
    blend = max(0, min(1, (max(abs(x), abs(z)) - 1600) / 64))
    return (1 - blend) * sample(
        core_h, (x + 1600) / 16, (z + 1600) / 16
    ) + blend * sample(area_h, (x + 4000) / 32, (z + 2400) / 32)


def roof_height(p, t, a):
    for field, scale in [("height", 1), ("building:levels", 3.3)]:
        try:
            h = float(t[field]) * scale
            if 2.5 < h < 120:
                return h
        except (ValueError, KeyError):
            pass
    for field, scale in [
        ("LIDAR_HEIGHT", 0.3048),
        ("BUILDING_HEIGHT", 0.3048),
        ("STORIES", 3.5),
    ]:
        h = (a.get(field) or 0) * scale
        if 2.45 < h < 120:
            return h
    return None


# Match the covered-road widths used by the runtime collision grid. Some
# roadside footprints enclose drive-throughs or covered parking entrances.
passage_nodes = area["nodes"]
passages = []
for kind, flags, limit, *ids in area["ways"]:
    if flags & 16 and len(ids) > 1:
        line = LineString(
            [(passage_nodes[i][0] / 10, passage_nodes[i][1] / 10) for i in ids]
        )
        if line.intersects(corridor):
            passages.append(line.buffer([1.6, 2.6, 4, 5.5, 7][kind]))
covered_roads = unary_union(passages)


def outline(r, precision=1):
    return [[round(x, precision), round(z, precision)] for x, z in list(r.coords)[:-1]]


def frontage(p, n, t, c):
    target = nearest_points(p.centroid, road)[1]
    kind, label = kind_and_label(p, n, t, c)
    result = {
        "kind": kind,
        "label": label,
        "street": [round(target.x, 1), round(target.y, 1)],
    }
    if covered_roads.intersection(p).area > 1:
        solid = p.difference(covered_roads).simplify(0.1, preserve_topology=True)
        pieces = [solid] if solid.geom_type == "Polygon" else solid.geoms
        result["passageWings"] = [
            [outline(w.exterior, 2), *[outline(r, 2) for r in w.interiors]]
            for w in pieces
            if w.geom_type == "Polygon" and w.area > 0.3
        ]
    return result


records = []
replaced = []
new_shapes = []
protected = 0
for i, (b, p) in enumerate(zip(existing, poly)):
    if not corridor.intersects(p) or p.area < 10:
        continue
    if (
        i in survey
        or b["n"]
        in {
            "Taco Bell",
            "McDonald's",
            "Blocker Building",
            "Zachry Engineering Education Complex",
        }
        or b.get("soffit") is not None
    ):
        protected += 1
        continue
    oi = match(p, otree, osm)
    ci = match(p, ctree, city)
    t = osm_tags[oi] if oi is not None else {}
    a = city_tags[ci] if ci is not None else {}
    row = {"index": i, "frontage": frontage(p, b["n"], t, a)}
    h = roof_height(p, t, a)
    if h and not b.get("t"):
        top = round(grade(p.representative_point()) + h, 2)
        # Some podiums returned by the municipal layer occupy only the low wing
        # of a taller mapped structure. Keep the existing residential tower.
        if (
            i >= len(core)
            or row["frontage"]["kind"] != "housing"
            or top >= b["r"][0][0][2] - 3
        ):
            row["top"] = top
    if i < len(core):
        replaced.append(p)
    records.append(row)
for shapes, tags, tagtype in [(osm, osm_tags, "osm"), (city, city_tags, "city")]:
    for p, attr in zip(shapes, tags):
        if not world.covers(p) or road.distance(p) < 4:
            continue
        # Keep the newest mapped footprint when a second survey draws the same
        # building differently. Never fill the hole in a mapped courtyard.
        if any(
            Polygon(poly[j].exterior).intersection(p).area
            > min(15, p.area * 0.13, poly[j].area * 0.13)
            for j in etree.query(p)
            if poly[j].geom_type == "Polygon"
        ):
            continue
        if any(
            q.intersection(p).area > min(12, p.area * 0.13, q.area * 0.13)
            for q in new_shapes
        ):
            continue
        t = attr if tagtype == "osm" else {}
        a = attr if tagtype == "city" else {}
        p = p.simplify(0.32, preserve_topology=True)
        h = roof_height(p, t, a) or (3.5 if p.area < 120 else 5)

        records.append(
            {
                "rings": [
                    outline(p.exterior),
                    *[outline(r) for r in p.interiors if Polygon(r).area > 2],
                ],
                "top": round(grade(p.representative_point()) + h, 2),
                "frontage": frontage(p, t.get("name", ""), t, a),
            }
        )
        new_shapes.append(p)
# Retire the original atlas triangles only for the exact core footprints that
# receive a replacement roof. Surveyed landmarks retain their existing spans.
tri = np.fromfile(data / "roof-indices.bin", dtype="<u4").reshape(-1, 3)
verts = np.fromfile(data / "roof-vertices.bin", dtype="<i2").reshape(-1, 3)
centers = verts[tri].mean(axis=1) * 0.1
roof_tree = STRtree(replaced)
dropped = [
    i
    for i, (x, y, z) in enumerate(centers)
    if len(roof_tree.query(Point(x, z), predicate="within"))
]


def spans(indices):
    result = []
    for i in indices:
        if result and result[-1][1] == i:
            result[-1][1] += 1
        else:
            result.append([i, i + 1])
    return result


# Cars and tree stems from the older raster pass occasionally sit inside
# newly mapped walls. Record only those affected placements.
ntree = STRtree(new_shapes)


def indoors(entries):
    return [
        i
        for i, v in enumerate(entries)
        if len(ntree.query(Point(v[0], v[1]), predicate="within"))
    ]


out = {
    "buildings": records,
    "replacedRoofs": spans(dropped),
    "interiorCars": indoors(campus["cars"]),
    "interiorTrees": indoors(campus["trees"]),
    "interiorRegionalTrees": indoors(
        np.fromfile(data / "area-trees.bin", dtype="<i2").reshape(-1, 4)
    ),
}
(project / "src/university-drive.json").write_text(
    json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n"
)
print(
    len(records) - len(new_shapes),
    "remodeled,",
    len(new_shapes),
    "added,",
    protected,
    "retained",
    Counter(r["frontage"]["kind"] for r in records),
)
