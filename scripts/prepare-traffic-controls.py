"""Resolve OSM stop/yield/signal directions onto the baked street graph.

Run after prepare-area.py, passing the same directory of ways-*.osm extracts.
Coordinates use the simulator's NAD83 UTM 14N origin. Requires GDAL Python.
"""
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from osgeo import osr

root = Path(__file__).resolve().parents[1]
network = json.loads((root / "public/data/area.json").read_text())
indices = {tuple(n[:2]): i for i, n in enumerate(network["nodes"])}
wgs, utm = osr.SpatialReference(), osr.SpatialReference()
wgs.ImportFromEPSG(4326)
wgs.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
utm.ImportFromEPSG(26914)
project = osr.CoordinateTransformation(wgs, utm)
nodes, tags, roads = {}, {}, {}
for source in sorted(Path(sys.argv[1]).glob("ways-*.osm")):
    for _, el in ET.iterparse(source, events=("end",)):
        if el.tag == "node":
            key = el.get("id")
            if key not in nodes:
                x, y, _ = project.TransformPoint(float(el.get("lon")), float(el.get("lat")))
                nodes[key] = indices.get((round((x - 754800) * 10), round((3389800 - y) * 10)))
                t = {e.get("k"): e.get("v") for e in el.findall("tag")}
                if nodes[key] is not None and t.get("highway") in ("stop", "give_way", "traffic_signals"):
                    tags[key] = t
            el.clear()
        elif el.tag == "way":
            t = {e.get("k"): e.get("v") for e in el.findall("tag")}
            if t.get("highway") and t["highway"] not in ("footway", "cycleway", "path", "steps", "pedestrian"):
                roads[el.get("id")] = [n.get("ref") for n in el.findall("nd")]
            el.clear()

result = {}
for key, t in tags.items():
    rule = {}
    if t["highway"] == "give_way":
        rule["yield"] = True
    if t.get("stop") in ("all", "minor"):
        rule["stop"] = t["stop"]
    direction = t.get("direction", t.get("traffic_signals:direction"))
    if direction in ("forward", "backward"):
        upstream = set()
        for refs in roads.values():
            if key not in refs:
                continue
            k = refs.index(key) + (-1 if direction == "forward" else 1)
            if 0 <= k < len(refs) and nodes.get(refs[k]) is not None:
                upstream.add(nodes[refs[k]])
        if upstream:
            rule["from"] = sorted(upstream)
    if rule:
        result[nodes[key]] = rule
if not result:
    raise ValueError("No mapped controls matched the baked graph")
(root / "src/traffic-rules.json").write_text(json.dumps(result, separators=(",", ":"), sort_keys=True) + "\n")
