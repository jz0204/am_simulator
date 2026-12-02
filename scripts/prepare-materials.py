"""Bake tileable campus wall bays from CC0 material scans (Pillow and NumPy)."""

import hashlib
import json
import math
import random
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance

OUT = Path(__file__).resolve().parents[1] / "public/data/materials"
OUT.mkdir(exist_ok=True)
CACHE = Path(tempfile.gettempdir()) / "aggieland-material-scans"
CACHE.mkdir(exist_ok=True)


def fetch(url):
    request = Request(
        url,
        headers={
            "User-Agent": "AggielandCampusSimulator/1.0 (https://github.com/jz0204/am_simulator)"
        },
    )
    return urlopen(request, timeout=40)


def scan(asset, channel):
    meta = CACHE / (asset + ".json")
    if not meta.exists():
        with fetch("https://api.polyhaven.com/files/" + asset) as res:
            meta.write_bytes(res.read())
    entry = json.loads(meta.read_bytes())[channel]["1k"]["jpg"]
    file = CACHE / (asset + "-" + channel + ".jpg")
    if not file.exists() or hashlib.md5(file.read_bytes()).hexdigest() != entry["md5"]:
        with fetch(entry["url"]) as res:
            data = res.read()
        if hashlib.md5(data).hexdigest() != entry["md5"]:
            raise ValueError("Unexpected scan contents: " + asset)
        file.write_bytes(data)
    return Image.open(file).convert("RGB")


def facade(style):
    w, h = 1024, 384
    rng = np.random.default_rng(511)
    brick = style in ("brick", "small")
    asset = "red_bricks_04" if brick else "white_sandstone_bricks_03"
    tw, th = 256, 192
    albedo = np.asarray(
        scan(asset, "Diffuse").resize((tw, th), Image.Resampling.LANCZOS)
    ).astype(float)
    height = np.asarray(
        scan(asset, "Displacement").convert("L").resize((tw, th))
    ).astype(float)
    base = {
        "brick": (155, 100, 77),
        "stone": (186, 172, 145),
        "glass": (136, 149, 147),
        "small": (172, 149, 122),
        "garage": (151, 147, 135),
    }[style]
    if style in ("glass", "garage"):
        background = np.array(base) + rng.normal(0, 2, (h, w, 1))
        elev = np.full((h, w), 135)
    else:
        albedo = base + (albedo - np.mean(albedo, axis=(0, 1))) * 0.71
        background = np.tile(albedo, (3, 5, 1))[:h, :w]
        elev = np.tile(125 + (height - height.mean()) * 0.27, (3, 5))[:h, :w]
    rgb = Image.fromarray(background.clip(0, 255).astype("uint8"))
    surface = Image.fromarray(
        np.dstack((elev, np.full((h, w), 16), np.zeros((h, w))))
        .clip(0, 255)
        .astype("uint8")
    )
    c = ImageDraw.Draw(rgb)
    m = ImageDraw.Draw(surface)

    def rect(bounds, color, height, spec=15):
        c.rectangle(bounds, fill=color)
        m.rectangle(bounds, fill=(height, spec, 0))

    trim = (186, 173, 149) if style != "glass" else (126, 136, 135)
    bays = 6 if style == "glass" else 4
    for j in range(bays):
        step = w / bays
        ww = int(step * ({"glass": 0.94, "garage": 0.87}.get(style, 0.63)))
        x = int((j + 0.5) * step - ww / 2)
        y = 49 if style != "garage" else 76
        hh = 226 if style != "glass" else 252
        # Splayed stone reveal, recessed frame and the projecting sill.
        rect((x - 6, y - 8, x + ww + 6, y + hh + 7), trim, 162)
        rect((x - 2, y - 2, x + ww + 2, y + hh + 2), (69, 70, 63), 100)
        rect((x + 1, y + 2, x + ww - 1, y + hh - 2), (59, 65, 63), 89)
        if style == "garage":
            for v in range(hh - 5):
                a = v / (hh - 5)
                c.line(
                    (x + 3, y + 3 + v, x + ww - 3, y + 3 + v),
                    fill=(int(40 + 42 * a), int(44 + 40 * a), int(43 + 35 * a)),
                )
            for v in (hh * 0.70, hh * 0.83):
                rect((x + 2, y + v, x + ww - 2, y + v + 3), (131, 129, 116), 123)
            rect((x + ww * 0.19, y + 4, x + ww * 0.21, y + hh - 5), (75, 75, 68), 97)
        else:
            # Glazing reflects the sky and a continuous tree line across each pair of panes.
            X, Y = np.meshgrid(np.arange(ww - 6), np.arange(hh - 7))
            sky = np.array([128, 156, 165]) + (Y / (hh - 7))[:, :, None] * np.array(
                [-47, -37, -31]
            )
            # The renderer supplies the reflected horizon in world space. Keep
            # the glazing's base tint quiet across adjacent bays and storeys.
            pane = sky + 3 * np.cos((X[:, :, None] / ww + j) * 2.7)
            pane += rng.normal(0, 1.7, (hh - 7, ww - 6, 1)) + (j % 3 - 1) * 4
            rgb.paste(
                Image.fromarray(pane.clip(0, 255).astype("uint8")), (x + 3, y + 3)
            )
            m.rectangle((x + 3, y + 3, x + ww - 4, y + hh - 5), fill=(84, 178, 0))
            if style != "glass" and j in (1, 3):
                drop = 22 if j == 3 else 46
                rect((x + 4, y + 4, x + ww - 4, y + drop), (150, 150, 135), 89, 62)
                for k in range(y + 8, y + drop, 6):
                    c.line((x + 4, k, x + ww - 4, k), fill=(127, 131, 120))
            for mullion in (
                (x + ww // 2 - 2, y + 2, x + ww // 2 + 2, y + hh - 2),
                (x, y + hh * 0.34, x + ww, y + hh * 0.34 + 4),
            ):
                rect(mullion, (129, 138, 133), 143, 62)
        rect((x - 8, y + hh + 3, x + ww + 8, y + hh + 9), trim, 179)
        c.line(
            (x - 7, y + hh + 9, x + ww + 7, y + hh + 9), fill=(119, 110, 95), width=2
        )
    rect((0, 0, w, 5), trim, 158)
    rgb.save(OUT / (style + ".webp"), quality=90, method=6)
    surface.save(OUT / (style + "-relief.webp"), lossless=True, method=6)


def library_facade():
    # The Evans Annex elevation alternates deep-set ribbon glazing with warm,
    # panel-jointed concrete spandrels. All colour and relief are procedural.
    w, h = 768, 256
    y, x = np.indices((h, w))
    noise = np.random.default_rng(1968).normal(0, 2.4, (h, w))
    shadow = 6 * np.exp(-((y - 15) / 9) ** 2)
    tone = noise - shadow + 1.5 * np.cos(2 * np.pi * x / w)
    rgb = Image.fromarray((np.array([192, 176, 161]) + tone[:, :, None]).clip(0, 255).astype("uint8"))
    relief = Image.new("RGB", (w, h), (147, 12, 0))
    paint, mask = ImageDraw.Draw(rgb), ImageDraw.Draw(relief)
    for seam in range(0, w, w // 3):
        paint.line((seam, 0, seam, h), fill=(152, 139, 127), width=2)
    paint.rectangle((0, 37, w, 162), fill=(66, 65, 59))
    mask.rectangle((0, 37, w, 162), fill=(87, 38, 0))
    for bay in range(6):
        left = bay * w // 6
        for row in range(41, 158):
            t = (row - 41) / 117
            paint.line((left+3, row, left+w//6-3, row),
                       fill=(int(86-18*t), int(99-21*t), int(99-19*t)))
        mask.rectangle((left+3, 41, left+w//6-3, 157), fill=(88, 230, 0))
        paint.line((left+2, 41, left+2, 157), fill=(136, 131, 118))
        paint.line((left, 70, left+w//6, 70), fill=(78, 78, 69), width=2)
        mask.line((left, 70, left+w//6, 70), fill=(112, 44, 0), width=2)
    rgb.save(OUT / "library.webp", quality=89, method=6)
    relief.save(OUT / "library-relief.webp", lossless=True, method=6)


def paving():
    channels = []
    for material in ["asphalt_02", "concrete_floor_02", "grass_ground"]:
        image = (
            scan(material, "Diffuse")
            .convert("L")
            .resize((640, 640), Image.Resampling.LANCZOS)
        )
        a = np.asarray(image).astype(float)
        a = (a - np.mean(a)) * (36 / max(1, np.std(a))) + 128
        channels.append(
            Image.fromarray((np.rint(a / 5) * 5).clip(0, 255).astype("uint8"))
        )
    Image.merge("RGB", channels).save(
        OUT / "ground-grain.webp", lossless=True, method=6
    )


def masonry():
    color = scan("red_bricks_04", "Diffuse").resize(
        (512, 512), Image.Resampling.LANCZOS
    )
    a = np.asarray(color).astype(float)
    a = (a - a.mean(axis=(0, 1))) * 0.68 + [154, 102, 77]
    Image.fromarray(a.clip(0, 255).astype("uint8")).save(
        OUT / "masonry.webp", quality=89, method=6
    )
    h = scan("red_bricks_04", "Displacement").convert("L").resize((512, 512))
    Image.merge("RGB", [h, Image.new("L", h.size, 18), Image.new("L", h.size)]).save(
        OUT / "masonry-relief.webp", quality=90, method=6
    )


def foliage():
    # Individual photographed leaves are distributed along a branching oak-like spray.
    albedo = scan("island_tree_01", "leaves_diff").convert("RGBA")
    albedo.putalpha(scan("island_tree_01", "leaves_alpha").convert("L"))
    w, h = albedo.size
    leaves = []
    for x1, y1, x2, y2 in [
        (0, 0, 0.15, 0.515),
        (0.153, 0, 0.343, 0.417),
        (0.35, 0, 0.51, 0.404),
        (0.51, 0, 0.675, 0.41),
        (0.68, 0, 0.834, 0.433),
    ]:
        leaf = albedo.crop((round(x1 * w), round(y1 * h), round(x2 * w), round(y2 * h)))
        leaf = leaf.crop(leaf.getchannel("A").getbbox())
        leaves.append(leaf)
    rng = random.Random(786)
    canvas = Image.new("RGBA", (640, 640))
    draw = ImageDraw.Draw(canvas)

    def twig(x, y, angle, length, depth):
        endx = x + math.sin(angle) * length
        endy = y - math.cos(angle) * length
        draw.line((x, y, endx, endy), fill=(103, 98, 70, 255), width=2 + depth)
        if depth:
            for t in (0.32, 0.53, 0.74, 0.93):
                for side in [-1, 1]:
                    twig(
                        x + (endx - x) * t,
                        y + (endy - y) * t,
                        angle + side * (0.55 + rng.random() * 0.39),
                        length * (0.35 + (1 - t) * 0.35),
                        depth - 1,
                    )
        else:
            for t in (0.24, 0.51, 0.80, 1):
                for sign in [-1, 1]:
                    L = rng.uniform(31, 55)
                    im = rng.choice(leaves).resize(
                        (int(L * 0.43), int(L)), Image.Resampling.LANCZOS
                    )
                    im = ImageEnhance.Brightness(im).enhance(rng.uniform(0.86, 1.21))
                    a = angle + sign * rng.uniform(0.4, 1.03)
                    px = x + (endx - x) * t + math.sin(a) * L * 0.40
                    py = y + (endy - y) * t - math.cos(a) * L * 0.40
                    im = im.rotate(
                        -math.degrees(a), Image.Resampling.BICUBIC, expand=True
                    )
                    canvas.alpha_composite(
                        im, (round(px - im.width / 2), round(py - im.height / 2))
                    )

    twig(320, 624, -0.06, 370, 2)
    trimmed = canvas.crop(canvas.getchannel("A").getbbox())
    trimmed.thumbnail((508, 508), Image.Resampling.LANCZOS)
    result = Image.new("RGBA", (512, 512))
    result.alpha_composite(
        trimmed, ((512 - trimmed.width) // 2, (512 - trimmed.height) // 2)
    )
    result.save(OUT / "foliage.webp", quality=89, method=6)


if __name__ == "__main__":
    foliage()
    masonry()
    paving()
    library_facade()
    for style in ("brick", "stone", "glass", "garage", "small"):
        facade(style)
    for channel, name in (("Diffuse", "oak-bark"), ("Displacement", "oak-relief")):
        im = scan("jolcham_oak_bark_01", channel)
        im.thumbnail((512, 1024), Image.Resampling.LANCZOS)
        if channel == "Displacement":
            im = im.convert("L")
        im.save(OUT / (name + ".webp"), quality=87, method=6)
