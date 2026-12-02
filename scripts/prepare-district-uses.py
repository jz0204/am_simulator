"""Preserve the OSM building uses dropped by the area-size facade classification.
Run after prepare-area.py: python scripts/prepare-district-uses.py OSM_DIR
Reads the same ways-*.osm extracts. No downloads or network access.
"""
import json
import sys
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree as ET

from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import Polygon

root = Path(__file__).resolve().parents[1]
project = Transformer.from_crs(4326, 26914, always_xy=True)
nodes, ways = {}, {}
for path in sorted(Path(sys.argv[1]).glob("ways-*.osm")):
    doc = ET.parse(path)
    for n in doc.iterfind("node"):
        if n.get("id") in nodes:
            continue
        x, y = project.transform(float(n.get("lon")), float(n.get("lat")))
        nodes[n.get("id")] = (x - 754800, 3389800 - y)
    for w in doc.iterfind("way"):
        tags = {t.get("k"): t.get("v") for t in w.iterfind("tag")}
        if tags.get("building"):
            ways[w.get("id")] = (tags, [n.get("ref") for n in w.iterfind("nd")])

types = {
    "house": "home", "detached": "home", "semidetached_house": "home",
    "apartments": "apartments", "residential": "apartments", "dormitory": "apartments",
    "shed": "service", "service": "service", "barn": "service",
    "industrial": "workshop", "hangar": "hangar", "warehouse": "workshop",
    "retail": "retail", "commercial": "commercial", "office": "commercial",
}
shapes, uses = [], []
for tags, refs in ways.values():
    use = types.get(tags["building"])
    if not use or len(refs) < 4 or refs[0] != refs[-1] or any(n not in nodes for n in refs):
        continue
    poly = Polygon([nodes[n] for n in refs]).buffer(0)
    if not poly.is_empty:
        shapes.append(poly)
        uses.append(use)

index = STRtree(shapes)
data = root / "public" / "data"
read = lambda file: json.loads((data / file).read_text())
core = read("campus.json")["buildings"]
area = read("area.json")["buildings"]
detail = read("campus-detail.json")
raised = [Polygon(r[0], r[1:]).buffer(0) for _, _, r in detail["raised"]]
upper = STRtree(raised)
result = defaultdict(list)
for rings in [*(b["r"] for b in core), *(b[3] for b in area), *(b[3] for b in detail["buildings"])]:
    points = [[p[:2] for p in ring] for ring in rings]
    poly = Polygon(points[0], points[1:]).buffer(0)
    if poly.is_empty:
        continue
    hits = [k for k in index.query(poly.representative_point()) if shapes[k].intersection(poly).area > .83 * max(poly.area, shapes[k].area)]
    if not hits:
        continue
    use = uses[hits[0]]
    # Surveyed high roof volumes take precedence over an inferred residential pitch.
    if use in {"apartments", "home"} and len(upper.query(poly, predicate="intersects")):
        use += "Flat"
    x, z = points[0][0]
    result[use].append((round(x*10)+40000)*90000 + round(z*10)+24000)

result = {use: sorted(set(keys)) for use, keys in sorted(result.items())}
print({use: len(keys) for use, keys in result.items()})
(root / "src" / "district-uses.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")
