"""Pre-size high-resolution orthophotos for the mobile and balanced renderers."""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parents[1]
source = root / "public/data/photography"
target = source / "compact"
target.mkdir(exist_ok=True)


def compact(path):
    with Image.open(path) as image:
        if image.width <= 1024:
            return None
        output = target / path.name
        if not output.exists() or output.stat().st_mtime < path.stat().st_mtime:
            image.resize((1024, 1024), Image.Resampling.LANCZOS).save(
                output, quality=78, method=3
            )
        return int(path.stem)


with ThreadPoolExecutor(max_workers=4) as pool:
    tiles = sorted(i for i in pool.map(compact, source.glob("*.webp")) if i is not None)
(root / "src/compact-photography.json").write_text(json.dumps(tiles) + "\n")
