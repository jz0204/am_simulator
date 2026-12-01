"""Download the campus feature and I3S input files used by the geometry bakers."""

import gzip
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

cache = Path(sys.argv[1])
surfaces = cache / "surfaces"
structures = cache / "structures"
surfaces.mkdir(parents=True, exist_ok=True)
structures.mkdir(exist_ok=True)
catalog = "https://www.arcgis.com/sharing/rest/content/items/"
scene = "https://services1.arcgis.com/qr14biwnHA6Vis6l/arcgis/rest/services/SketchupCampus_2082019/SceneServer/layers/0/nodes/"
layers = {
    "Structures": "588e08deda2c4eff99f988a6aac11a4c",
    "Sidewalks": "fbded2710f0f4a41bf8e06c6d41f1ce3",
    "Streets": "cdb47ce652a3466fa400093c60948bd1",
    "ParkingLots": "22fa00325613411081c8f1706e17c6cc",
    "Ponds": "3c74ea8b32684235bdb7b6c7109cd83d",
    "Railroad": "ee7f91145f914f4f8bc0b4336e02bb6c",
    "SportsandRecFieldLine": "76f7b28dab80448f870f4de7a194f44d",
    "AirportRunway": "5e5165bf932a446db797434f9343028c",
    "CampusPoolsFountains": "cd47d4c9eb3a49da919fc2c798e9f850",
    "GolfCourses": "96780a03fe614a12aedf05324d2c6058",
    "SportsandRecFields": "e9b4d7d4c58f4a8c8229aadf588cabf6",
}


def download(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=45) as response:
                payload = response.read()
            return (
                gzip.decompress(payload) if payload.startswith(b"\x1f\x8b") else payload
            )
        except OSError:
            if attempt == 2:
                raise
            time.sleep(2**attempt)


def arcgis(url, **params):
    data = json.loads(download(url + "?" + urlencode(dict(f="json", **params))))
    if "error" in data:
        raise ValueError(data["error"])
    return data


def fetch_features(item):
    name, item_id = item
    destination = surfaces / (name + ".json")
    if destination.exists():
        return
    service = arcgis(catalog + item_id)["url"].rstrip("/")
    features = []
    for layer in arcgis(service)["layers"]:
        query = f"{service}/{layer['id']}/query"
        ids = arcgis(query, where="1=1", returnIdsOnly="true")["objectIds"]
        for start in range(0, len(ids), 110):
            features.extend(
                arcgis(
                    query,
                    objectIds=",".join(map(str, ids[start : start + 110])),
                    outFields="*",
                    outSR=26914,
                    geometryPrecision=2,
                    maxAllowableOffset=0.13,
                )["features"]
            )
    destination.write_text(json.dumps(features, separators=(",", ":")))


def cached(path, url):
    if not path.exists():
        data = download(url)
        pending = path.with_suffix(".tmp")
        pending.write_bytes(data)
        pending.replace(path)
    return path


def node(name):
    return json.loads(
        cached(structures / (name + ".json"), scene + name + "?f=json").read_bytes()
    )


with ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(fetch_features, layers.items()))
    frontier = ["root"]
    leaves = []
    while frontier:
        batch = list(pool.map(node, frontier))
        frontier = []
        for entry in batch:
            children = entry.get("children") or []
            frontier.extend(child["id"] for child in children)
            if not children:
                leaves.append(entry)

    def geometry(entry):
        name = entry["id"]
        cached(structures / (name + ".bin"), scene + name + "/geometries/0")

    list(pool.map(geometry, leaves))
    (structures / "leaves.json").write_text(json.dumps(leaves))
