"""Stream the CC0 Texas StratMap 2021 orthophotos into self-hosted 400 m tiles."""

import io
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

import numpy as np
from PIL import Image, ImageStat
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

data = Path(__file__).resolve().parents[1] / "public/data"
dest = data / "photography"
dest.mkdir(exist_ok=True)
campus = unary_union(
    [
        Polygon(r).buffer(0)
        for r in json.loads((data / "area.json").read_text())["boundary"]
    ]
).buffer(90)
service = "https://imagery.geographic.texas.gov/server/rest/services/StratMap/StratMap21_NCCIR_CapArea_Brazos_Kerr/ImageServer/exportImage"

city = "https://gis.cstx.gov/csgis/rest/services/_Imagery/2021_Cached_Aerials_WGS84/MapServer/export"
older = service.replace(
    "StratMap21_NCCIR_CapArea_Brazos_Kerr", "StratMap19_NCCIR_6in_Brazos"
)


def valid(image):
    # The state service represents unavailable pyramid levels as an opaque
    # monochrome checkerboard even when it returns HTTP 200 and a valid JPEG.
    sample = np.asarray(image)[::4, ::4, :3].astype(int)
    neutral = sample.max(2) - sample.min(2) < 3
    extreme = (sample.max(2) < 8) | (sample.min(2) > 247)
    mask = neutral & extreme
    return (
        not (
            mask.reshape(16, mask.shape[0] // 16, 16, mask.shape[1] // 16).mean((1, 3))
            > 0.85
        ).any()
        and min(ImageStat.Stat(image.resize((64, 64))).stddev) > 4
    )


def bake(index):
    col, row = index % 16, index // 16
    x, z = -4000 + col * 400, -2400 + row * 400
    destination = dest / f"{index}.webp"
    if destination.exists() and valid(Image.open(destination)):
        return
    size = 2048 if campus.intersects(box(x, z, x + 400, z + 400)) else 1024
    west, north = 754800 + x, 3389800 - z
    query = urlencode(
        dict(
            bbox=f"{west},{north - 400},{west + 400},{north}",
            bboxSR=26914,
            imageSR=26914,
            size=f"{size},{size}",
            bandIds="0,1,2",
            interpolation="RSP_BilinearInterpolation",
            format="jpg",
            compressionQuality=90,
            f="image",
        )
    )
    for attempt in range(5):
        try:
            with urlopen(
                (
                    [city, service, older][min(attempt, 2)]
                    if size == 2048
                    else [service, city, older][min(attempt, 2)]
                )
                + "?"
                + query,
                timeout=45,
            ) as response:
                image = Image.open(io.BytesIO(response.read())).convert("RGB")
            if image.size != (size, size) or not valid(image):
                raise ValueError(f"Missing aerial coverage for tile {index}")
            temp = destination.with_suffix(".tmp")
            image.save(temp, format="WEBP", quality=74, method=3)
            temp.replace(destination)
            return
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2**attempt)


with ThreadPoolExecutor(max_workers=5) as pool:
    for i, _ in enumerate(pool.map(bake, range(352))):
        if i % 32 == 0:
            print(i + 1, "of 352 tiles", flush=True)
