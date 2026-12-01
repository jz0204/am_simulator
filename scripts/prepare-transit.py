"""Bake simulated AggieSpirit trips from TAMU GIS route linework and numbered stops.

Usage: python scripts/prepare-transit.py DIR
DIR contains OSM bus relation/full XML files named bus-ID.osm and query results
for layer 1 (routes) and the even-numbered stop layers 2–48 of the
TAMU Bus Routes with STC Visualization of Stop Times feature service, in EPSG:26914.
The output uses metres east/south of the simulator origin. It includes regular
numbered routes that visit the mapped world. Service times are simulated.
"""

import heapq
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from itertools import pairwise
from pathlib import Path

from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import substring

source = Path(sys.argv[1])
dest = Path(__file__).resolve().parents[1] / "public" / "data" / "transit.json"


def features(i):
    return json.loads((source / f"tamu-bus-{i}.json").read_text())["features"]


def local(x, y):
    return (round(x - 754800, 1), round(3389800 - y, 1))


stops = defaultdict(dict)
project = Transformer.from_crs(4326, 26914, always_xy=True)
for f in (f for layer in range(2, 49, 2) for f in features(layer)):
    a = f["attributes"]
    g = f.get("geometry")
    if not a.get("StopName") or not a.get("StopNum"):
        continue
    if g and "x" in g:
        point = local(g["x"], g["y"])
    elif -97 < (a.get("Longitude") or 0) < -96 and 30 < (a.get("Latitude") or 0) < 31:
        point = local(*project.transform(a["Longitude"], a["Latitude"]))
    else:
        continue
    stops[a["Route"]][a["StopNum"]] = (a["StopName"].strip(), point)
colors = {
    "01": "#cc553e",
    "03": "#437cb0",
    "04": "#824a51",
    "05": "#957335",
    "06": "#456b58",
    "07": "#a96230",
    "08": "#737cb1",
}


def ordered_trip(paths, platforms):
    # Multipart layers may share a trunk in both directions. Split segments at
    # their actual junctions and route on these lines between the numbered stops.
    lines = []
    endpoints = set()
    for p in paths:
        pts = [local(*v[:2]) for v in p]
        endpoints.update((pts[0], pts[-1]))
        lines.extend(LineString([a, b]) for a, b in pairwise(pts) if a != b)
    tree = STRtree(lines)
    adj = defaultdict(dict)
    splits = [[] for s in lines]

    def join(a, b):
        if a == b:
            return
        adj[a][b] = adj[b][a] = math.dist(a, b)

    allpts = {p for ln in lines for p in ln.coords}
    for xy in allpts:
        pt = Point(xy)
        # A few endpoints in the source sit on the opposite lane of the same street.
        radius = 9 if xy in endpoints else 0.65
        for i in tree.query(pt, predicate="dwithin", distance=radius):
            line = lines[i]
            d = line.project(pt)
            projected = line.interpolate(d)
            q = (round(projected.x, 1), round(projected.y, 1))
            if xy != q:
                join(xy, q)
            splits[i].append((d, q))
    points = []
    for name, xy in platforms:
        pt = Point(xy)
        i = tree.nearest(pt)
        ln = lines[i]
        d = ln.project(pt)
        p = ln.interpolate(d)
        q = (round(p.x, 1), round(p.y, 1))
        splits[i].append((d, q))
        points.append(q)
    for row in splits:
        row.sort()
        for (_, a), (_, b) in pairwise(row):
            join(a, b)

    def shortest(a, b):
        queue = [(0, a)]
        prev = {}
        cost = {a: 0}
        while queue:
            d, k = heapq.heappop(queue)
            if k == b:
                break
            if d > cost[k]:
                continue
            for n, l in adj[k].items():
                nd = d + l
                if nd < cost.get(n, float("inf")):
                    cost[n] = nd
                    prev[n] = k
                    heapq.heappush(queue, (nd, n))
        if b not in cost:
            raise ValueError(f"Disconnected published linework {a} to {b}")
        seq = [b]
        while seq[-1] != a:
            seq.append(prev[seq[-1]])
        return seq[::-1]

    out = []
    marks = []
    for i, (name, xy) in enumerate(platforms):
        marks.append([name, *xy, len(out)])
        leg = shortest(points[i], points[(i + 1) % len(points)])
        if len(leg) > 1:
            out.extend(list(LineString(leg).simplify(0.85).coords)[:-1])
    out.append(points[0])
    return out, marks


def follow_members(ways, platforms):
    """Trace ways in relation order, including turnarounds between successive stops."""
    junctions = []
    for left, right in zip(ways, ways[1:] + ways[:1]):
        shared = set(left).intersection(right)
        if shared:
            a = min(
                sorted(shared),
                key=lambda p: (
                    min(math.dist(p, left[0]), math.dist(p, left[-1]))
                    + min(math.dist(p, right[0]), math.dist(p, right[-1]))
                ),
            )
            junctions.append((a, a))
        else:
            a, b = min(
                ((p, q) for p in (left[0], left[-1]) for q in (right[0], right[-1])),
                key=lambda pair: math.dist(*pair),
            )
            if math.dist(a, b) > 12:
                raise ValueError("Relation members have a gap")
            junctions.append((a, b))
    shape = []
    for i, way in enumerate(ways):
        start = way.index(junctions[i - 1][1])
        end = way.index(junctions[i][0])
        if way[0] == way[-1]:
            section = (
                way[start : end + 1] if start < end else way[start:-1] + way[: end + 1]
            )
        elif start != end:
            section = (
                way[start : end + 1] if start < end else way[end : start + 1][::-1]
            )
        else:
            raise ValueError("Ambiguous turn in the published sequence")
        for p in section:
            if not shape or p != shape[-1]:
                shape.append(p)
    if shape[-1] != shape[0]:
        shape.append(shape[0])
    line = LineString(shape)
    length = line.length
    segments = [LineString([a, b]) for a, b in pairwise(shape)]
    distances = [0]
    for segment in segments:
        distances.append(distances[-1] + segment.length)
    tree = STRtree(segments)
    choices = []
    for _, xy in platforms:
        point = Point(xy)
        near = point.distance(segments[tree.nearest(point)])
        if near > 65:
            raise ValueError("Stop outside the published member sequence")
        hits = {}
        for j in tree.query(point, predicate="dwithin", distance=near + 9):
            along = (distances[j] + segments[j].project(point)) % length
            hits[along] = min(
                hits.get(along, float("inf")), point.distance(segments[j]) ** 2
            )
        choices.append(hits)
    # A road may be visited twice in opposite directions. Choose all platforms
    # jointly so their projections progress in stop order through exactly one lap.
    best = None
    for first, first_cost in choices[0].items():
        states = {first: (first_cost, [first])}
        for hits in choices[1:]:
            following = {}
            for distance, cost in hits.items():
                d = first + ((distance - first) % length)
                candidates = [
                    (oldcost + cost, path + [d])
                    for prev, (oldcost, path) in states.items()
                    if d >= prev
                ]
                if candidates:
                    following[d] = min(candidates, key=lambda state: state[0])
            states = following
        if states:
            result = min(states.values(), key=lambda state: state[0])
            if best is None or result[0] < best[0]:
                best = result
    if best is None:
        raise ValueError("Stop order does not match the full member trace")
    positions = best[1] + [best[1][0] + length]
    full = LineString(shape + shape[1:])
    out = []
    marks = []
    for i, (name, xy) in enumerate(platforms):
        marks.append([name, *xy, len(out)])
        leg = substring(full, positions[i], positions[i + 1]).simplify(0.6)
        out.extend([(round(x, 1), round(z, 1)) for x, z in list(leg.coords)[:-1]])
    out.append(out[0])
    return out, marks


# Align the published service with the lane geometry tagged for each bus in OpenStreetMap.
# Paired inbound/outbound relations share the same published stop sequence.
numbers = {
    "bonfire": "01",
    "yell practice": "03",
    "gig em": "04",
    "bush school": "05",
    "12th man": "06",
    "airport": "07",
    "howdy": "08",
    "reveille": "12",
    "old army": "15",
    "excel": "22",
    "rudder": "26",
    "ring dance": "27",
    "elephant walk": "31",
    "fish camp": "34",
    "hullabaloo": "35",
    "matthew gaines": "36",
    "century tree": "40",
    "rellis": "47",
}
osm = defaultdict(dict)
platform_legs = defaultdict(list)
for file in sorted(source.glob("bus-*.osm")):
    doc = ET.parse(file)
    rel = doc.find(f"relation[@id='{file.stem[4:]}']")
    tags = {t.get("k"): t.get("v") for t in rel.findall("tag")}
    number = tags.get("ref") or numbers.get(tags.get("name", "").lower())
    if number not in numbers.values():
        continue
    ns = {
        e.get("id"): project.transform(float(e.get("lon")), float(e.get("lat")))
        for e in doc.iterfind("node")
    }
    nodetags = {
        e.get("id"): {t.get("k"): t.get("v") for t in e.findall("tag")}
        for e in doc.iterfind("node")
    }
    platforms = []
    for m in rel.findall("member"):
        k = m.get("ref")
        if (
            m.get("type") == "node"
            and m.get("role", "").startswith("platform")
            and k in ns
        ):
            xy = local(*ns[k])
            name = nodetags[k].get("name")
            if not name and stops[number]:
                name = min(stops[number].values(), key=lambda v: math.dist(v[1], xy))[0]
            if not platforms or math.dist(xy, platforms[-1][1]) > 2:
                platforms.append((name or "Bus stop", xy))
    if platforms:
        # Some OSM relations omit their terminal platform from the member list.
        # Restore the named terminus from the university stop inventory.
        for field, idx in [("from", 0), ("to", -1)]:
            terminal = tags.get(field, "").strip().lower()
            candidates = [v for v in stops[number].values() if v[0].lower() == terminal]
            if candidates and terminal not in {v[0].lower() for v in platforms}:
                closest = min(
                    candidates, key=lambda v: math.dist(v[1], platforms[idx][1])
                )
                if math.dist(closest[1], platforms[idx][1]) > 100:
                    if idx == 0:
                        platforms.insert(0, closest)
                    else:
                        platforms.append(closest)

    permitted = {
        m.get("ref")
        for m in rel.findall("member")
        if m.get("type") == "way" and "platform" not in m.get("role", "")
    }
    for way in doc.iterfind("way"):
        if way.get("id") in permitted:
            line = [ns[n.get("ref")] for n in way.findall("nd") if n.get("ref") in ns]
            if len(line) > 1:
                osm[number][way.get("id")] = line
    ordered_ways = [
        osm[number][m.get("ref")]
        for m in rel.findall("member")
        if m.get("type") == "way"
        and m.get("ref") in permitted
        and m.get("ref") in osm[number]
    ]
    if platforms:
        platform_legs[number].append(
            (platforms, [[local(*p) for p in way] for way in ordered_ways])
        )
routes = []
for f in sorted(features(1), key=lambda f: f["attributes"]["RouteNum"]):
    a = f["attributes"]
    number = a["RouteNum"]
    if not number.isdigit():
        continue
    ordered = [v for _, v in sorted(stops[number].items())]
    if not any(-4000 < x < 2400 and -2400 < z < 6400 for _, (x, z) in ordered):
        continue
    ordered = [
        (
            name
            or re.sub(
                r"^\s*\d+[.)]\s*", "", str(a.get("Stop" + str(n), "") or "")
            ).strip()
            or f"Stop {n}",
            xy,
        )
        for n, (name, xy) in zip(sorted(stops[number]), ordered)
    ]
    legs = platform_legs[number]
    if legs:
        # Prefer the campus departure for paired outward and return relations.
        legs = sorted(
            legs,
            key=lambda l: min(
                math.dist(l[0][0][1], p) for p in [(-60, -60), (200, 80)]
            ),
        )
        platforms = list(legs[0][0])
        ordered_ways = list(legs[0][1])
        for leg, ways in legs[1:]:
            if math.dist(platforms[-1][1], leg[-1][1]) < math.dist(
                platforms[-1][1], leg[0][1]
            ):
                leg = leg[::-1]
                ways = ways[::-1]
            if math.dist(platforms[-1][1], leg[0][1]) < 8:
                leg = leg[1:]
            platforms.extend(leg)
            ordered_ways.extend(ways)
        if len(platforms) > 2 and math.dist(platforms[0][1], platforms[-1][1]) < 8:
            platforms.pop()
    else:
        platforms = ordered
        ordered_ways = []
    try:
        try:
            if not ordered_ways:
                raise ValueError("No ordered ways")
            line, marks = follow_members(ordered_ways, platforms)
            source_used = "Ordered OSM route members and platforms"
        except ValueError:
            line, marks = ordered_trip(list(osm[number].values()), platforms)
            source_used = "OSM route ways and platforms"
    except (ValueError, TypeError):
        line, marks = ordered_trip(f["geometry"]["paths"], ordered)
        source_used = "TAMU GIS route shape and stops"
    # Consecutive co-located platforms can share a point index.
    assert (
        len(line) > 2 and line[0] == line[-1] and all(m[3] < len(line) for m in marks)
    )
    name = a["RouteName"].strip()
    routes.append(
        {
            "number": number,
            "name": name,
            "color": colors.get(number, "#946376"),
            "line": line,
            "stops": marks,
            "campus": a["Campus"] == "On",
            "alignment": source_used,
        }
    )
    print(
        number,
        name,
        len(marks),
        "stops",
        round(LineString(line).length),
        "m",
        source_used,
    )
dest.write_text(json.dumps(routes, separators=(",", ":"), ensure_ascii=False))
