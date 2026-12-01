"""Route archived classes between surveyed entrances on the shipped campus graph."""

import base64
import heapq
import json
import math
from functools import cache
from itertools import pairwise, permutations
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
data = json.loads((root / "public/data/area.json").read_text())
nodes = [(x / 10, z / 10, *control) for x, z, *control in data["nodes"]]
adj = [[] for _ in nodes]
for kind, flags, _, *ids in data["ways"]:
    for a, b in pairwise(ids):
        length = math.dist(nodes[a][:2], nodes[b][:2])
        if length < 0.15:
            continue
        for i, j in [(a, b), (b, a)]:
            walk = bool(flags & 2)
            ride = bool(flags & 1 and kind > 0 and (i == a or not flags & 8))
            if walk or ride:
                adj[i].append((j, length, walk, ride))


@cache
def surface(tile):
    return Image.open(root / f"public/data/surface/{tile}.png").convert("RGB")


def sidewalk(x, z):
    c, u = divmod(x + 4000, 400)
    r, v = divmod(z + 2400, 400)
    tile = surface(int(16 * r + c))
    return (
        tile.getpixel((int(u * tile.width / 400), int(v * tile.height / 400)))[0] > 160
    )


@cache
def street_surface(a, b):
    x, z = nodes[a][:2]
    u, v = nodes[b][:2]
    steps = max(1, math.ceil(math.hypot(u - x, v - z)))
    walk = 0
    for i in range(steps + 1):
        f = i / steps
        walk = walk + 1 if sidewalk(x + (u - x) * f, z + (v - z) * f) else 0
        if walk >= 2:
            return False
    return True


def route(start, finish):
    def nearest(p):
        return min(
            (math.dist(n[:2], p), i)
            for i, n in enumerate(nodes)
            if any(v[2] for v in adj[i])
        )[1]

    a, b = nearest(start), nearest(finish)
    queue = [(0, a, 0, -1)]
    prev = {(a, 0, -1): None}
    dist = {(a, 0, -1): 0}
    while queue:
        cost, i, mode, entry = heapq.heappop(queue)
        if cost != dist[i, mode, entry]:
            continue
        if (i, mode) == (b, 2):
            break
        for j, length, foot, ride in adj[i]:
            for phase, allowed, speed in [(0, foot, 2), (1, ride, 9), (2, foot, 2)]:
                if not allowed or not mode <= phase <= mode + 1:
                    continue
                if phase == 1 and not street_surface(min(i, j), max(i, j)):
                    continue
                if (
                    phase == 2
                    and mode == 1
                    and math.dist(nodes[entry][:2], nodes[i][:2]) < 90
                ):
                    continue
                boarding = (i if mode == 0 else entry) if phase == 1 else -1
                value = cost + length / speed + (3 if phase != mode else 0)
                if value < dist.get((j, phase, boarding), float("inf")):
                    dist[j, phase, boarding] = value
                    prev[j, phase, boarding] = (i, mode, entry)
                    heapq.heappush(queue, (value, j, phase, boarding))
    trace = []
    key = (b, 2, -1)
    while key:
        i, phase, _ = key
        trace.append(
            [
                *nodes[i][:2],
                phase,
                int(bool(len(nodes[i]) > 2 and nodes[i][2] == 1 and phase == 1)),
            ]
        )
        key = prev[key]
    points = [[*start, 0, 0], *reversed(trace), [*finish, 2, 0]]
    # Graph street connectors can end on the sidewalk side of a curb ramp.
    # Walk the connector to the surveyed carriageway before requesting a mount.
    riding = [i for i, p in enumerate(points) if p[2] == 1]
    first, last = riding[0], riding[-1]
    if sidewalk(*points[first - 1][:2]):
        points[first][2:] = [0, 0]
    if sidewalk(*points[last][:2]):
        points[last][2:] = [2, 0]
    return points


# Doorways for the three lecture buildings, plus public approach paths on
# Academic Plaza and the plaza side of Evans Library.
stations = [
    (-16.9, -628.7),
    (307.8, -588.0),
    (126.4, -804.0),
    (86.7, -220.8),
    (338.0, -352.4),
]
archived = [(0, 1), (1, 2), (2, 0)]
pairs = archived + [
    pair for pair in permutations(range(len(stations)), 2) if pair not in archived
]
# Continue beyond the street graph onto the Academic Building steps and the
# library entrance walk. Each path also serves as the exit for the next class.
entry_walks = {
    3: [(103.1, -219.2), (107.7, -223.0)],
    4: [(320.0, -346.0)],
}
runs = [
    [[*p, 0, 0] for p in reversed(entry_walks.get(a, []))]
    + route(stations[a], stations[b])
    + [[*p, 2, 0] for p in entry_walks.get(b, [])]
    for a, b in pairs
]
records = [
    {"origin": a, "destination": b, "points": run}
    for (a, b), run in zip(pairs, runs, strict=True)
]
(root / "src/class-routes.json").write_text(
    json.dumps(records, separators=(",", ":")) + "\n"
)
for run in runs:
    print(
        len(run),
        [
            round(sum(math.dist(a[:2], b[:2]) for a, b in pairwise(run) if b[2] == m))
            for m in range(3)
        ],
        sum(p[3] for p in run),
    )

# The rules must also work while imagery for a new region is streaming.
# Keep a compact one-metre sidewalk mask around every mission street.
pixels = [p for run in runs for p in run]
west = math.floor(min(p[0] for p in pixels)) - 35
north = math.floor(min(p[1] for p in pixels)) - 35
width = math.ceil(max(p[0] for p in pixels)) - west + 35
height = math.ceil(max(p[1] for p in pixels)) - north + 35
bits = bytearray((width * height + 7) // 8)
for index in range(width * height):
    if sidewalk(west + index % width + 0.5, north + index // width + 0.5):
        bits[index // 8] |= 1 << (index % 8)
mask = [west, north, width, height, base64.b64encode(bits).decode()]
(root / "src/class-sidewalks.json").write_text(
    json.dumps(mask, separators=(",", ":")) + "\n"
)
