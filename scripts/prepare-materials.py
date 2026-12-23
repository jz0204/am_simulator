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



def street_facade(style):
    """Two storeys of cladding registered to the existing window/relief atlas."""
    source = Image.open(OUT / (style + ".webp")).convert("RGB")
    w, h = source.size
    yy, xx = np.indices((h, w))
    rng = np.random.default_rng(326)
    grain = rng.normal(0, 2.0, (h, w))
    podium = {
        "brick": (183, 164, 140), "small": (172, 155, 131),
        "stone": (192, 180, 158), "glass": (117, 133, 131),
        "garage": (153, 149, 137),
    }[style]
    y_head = 76 if style == "garage" else 49
    y_foot = y_head + (252 if style == "glass" else 226)
    bays = 6 if style == "glass" else 4
    width = w / bays
    aperture = int(width * {"glass": .94, "garage": .87}.get(style, .63))
    sheet = Image.new("RGB", (w, 2 * h))
    for ground in (False, True):
        pixels = np.asarray(source, dtype=float).copy()
        # Clamp framed openings out of all stone, panel and weathering masks.
        window = np.zeros((h, w), dtype=bool)
        for j in range(bays):
            x = int((j + .5) * width - aperture / 2)
            window[y_head-8:y_foot+12, x-8:x+aperture+9] = True
        wall = ~window
        if style in ("glass", "garage"):
            # Slot reveals, insulation joints and two different spandrel types.
            pitch = 128 if style == "garage" else width
            seam = np.minimum(xx % pitch, pitch - xx % pitch)
            horizontal = abs(yy - (334 if style == "glass" else 317))
            tone = grain - 16 * np.exp(-seam * .64) - 29 * np.exp(-horizontal * .36)
            tone += (11 if ground else 5) * np.cos((yy / h) * np.pi) + 2 * np.sin(xx / 85)
            if style == "glass":
                tone -= 5 * (np.floor(xx / pitch) % 3)
            pixels[wall] = (np.array(podium) + tone[:, :, None])[wall]
        else:
            # On the street elevation the lower course is dressed stone. Joints
            # run through the side piers between windows and bond on alternate rows.
            if ground:
                row = yy // 68
                joint_x = (xx + (row % 2) * 67) % 134
                xjoint = np.minimum(joint_x, 134 - joint_x)
                yjoint = np.minimum(yy % 68, 68 - yy % 68)
                unit = .8 * np.sin(row * 2.23 + np.floor((xx + (row % 2) * 67) / 134) * 2.47)
                tone = grain + 3.8 * unit - 21 * np.exp(-xjoint * .75) - 19 * np.exp(-yjoint * .48)
                tone += 4 * np.exp(-((yy % 68) - 3) ** 2 / 4)
                stone = np.array(podium) + tone[:, :, None]
                # Clay halls retain brick piers above the wainscot.
                cladding = wall & ((yy >= 279) | (style == "stone"))
                pixels[cladding] = stone[cladding]
            # Subtle runoff immediately below the projecting sill, not baked sunlight.
            edge = np.minimum(xx % width, width - xx % width) / width
            runoff = np.exp(-np.maximum(0, yy - y_foot - 13) / 33) * (yy > y_foot + 12)
            runoff *= (edge > .17) * (edge < .48) * (3 + 3 * np.cos(xx * .12))
            pixels -= runoff[:, :, None]
        image = Image.fromarray(np.clip(pixels, 0, 255).astype("uint8"))
        pen = ImageDraw.Draw(image)
        def stripe(y, thickness, color):
            pen.rectangle((0, y, w, y + thickness - 1), fill=color)
        if style == "garage":
            stripe(318, 3, "#8b8778")
            stripe(322, 2, "#bcb7a5")
            for j in range(bays):
                x = int((j + .5) * width - aperture / 2)
                left, right = x + 4, x + aperture - 4
                # The deck is open: deep overhead beam, rear wall and two railings.
                pen.polygon([(left, 85), (right, 85), (right, 98),
                             (left, 126)], fill="#4b4b45")
                pen.line((left, 126, right, 98), fill="#606057", width=3)
                for k in (0, 1, 2):
                    a = left + k * (right - left) / 2
                    pen.line((a, 199, a, 272), fill="#85867d", width=2)
                for y in (221, 246, 270):
                    pen.line((left, y + 2, right, y + 2), fill="#454a45", width=3)
                    pen.line((left, y, right, y), fill="#969a8f", width=2)
            stripe(363, 2, "#918b7d")
        elif style == "glass":
            for j in range(bays):
                x = round(j * width)
                pen.line((x, 0, x, h), fill="#54615e", width=4)
                pen.line((x+2, 0, x+2, h), fill="#b4beb5", width=2)
            stripe(17, 4, "#858f88")
            stripe(36, 2, "#b6bdb0")
            stripe(315, 6, "#65726f")
            stripe(322, 2, "#c3c7bb")
            stripe(355, 2, "#8e9990")
        else:
            for j in range(bays):
                x = int((j + .5) * width - aperture / 2)
                if style == "brick":
                    # A soldier-course header, with cut joints and a stone sill.
                    section = source.crop((9, 9, 37, 185)).rotate(90, expand=True)
                    top = 22
                    image.paste(section.resize((aperture + 14, 21)), (x - 7, top))
                    for i in range(13):
                        ax = x - 7 + i * (aperture + 14) / 12
                        pen.line((ax, top, ax, 42), fill="#b59577", width=1)
                    pen.line((x - 8, top, x + aperture + 8, top), fill="#bfaa90", width=2)
                else:
                    top = 24 if style == "stone" else 31
                    pen.rectangle((x-9, top, x+aperture+9, 46), fill="#bbae96")
                    pen.line((x-10, top-1, x+aperture+10, top-1), fill="#d9cbb3", width=3)
                    pen.line((x-9, 45, x+aperture+9, 45), fill="#917f69", width=3)
                    if style == "stone":
                        mid = x + aperture // 2
                        pen.polygon(((mid-12, 23), (mid+12, 23), (mid+9, 48), (mid-9, 48)),
                                    fill="#cfc1a7")
                # Stone sill nosing and the shadow trapped beneath its drip edge.
                pen.rectangle((x-11, y_foot+3, x+aperture+11, y_foot+11), fill="#bdac91")
                pen.line((x-10, y_foot+4, x+aperture+10, y_foot+4), fill="#e1d4b9", width=3)
                pen.line((x-9, y_foot+12, x+aperture+9, y_foot+12), fill="#81715c", width=3)
            if ground:
                stripe(295, 3, "#988b76")
                stripe(299, 4, "#cec0a7")
                stripe(363, 3, "#938674")
            else:
                stripe(4, 2, "#ae9d85")
        sheet.paste(image, (0, h if ground else 0))
    sheet.save(OUT / ("street-" + style + ".webp"), quality=90, method=6)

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


def cut_grass(scan_grain):
    """A metre-wide repeat of clipped blade tips over the photographed thatch."""
    size = scan_grain.width
    # Wrapping strokes across the tile edges keeps
    # the pattern seamless under the renderer's anisotropic mip filtering.
    field = Image.fromarray((89 + np.asarray(scan_grain) * .31).astype("uint8"))
    draw = ImageDraw.Draw(field)
    rng = random.Random(10612)
    for _ in range(3200):
        x, y = rng.uniform(0, size), rng.uniform(0, size)
        grain = .6 * math.sin(x * math.tau / size) + .8 * math.cos(y * math.tau / size)
        for _ in range(4):
            angle = grain + rng.uniform(-1.9, 1.9)
            length = rng.uniform(7, 32)
            dx, dy = length * math.cos(angle), length * math.sin(angle)
            midx, midy = .58 * dx - .085 * dy, .58 * dy + .085 * dx
            shade = rng.randrange(68, 202)
            # Only generate a second copy of a blade if it crosses the seam.
            for ox in ([0, size] if x < 35 else [0, -size] if x > size-35 else [0]):
                for oy in ([0, size] if y < 35 else [0, -size] if y > size-35 else [0]):
                    u, v = x + ox, y + oy
                    draw.polygon([(u, v), (u + midx + 1.4, v + midy - .8),
                                  (u + dx, v + dy), (u + midx - 1.1, v + midy + .7)], fill=shade)
    return field


def turf_sprays():
    """Two cutout strips of overlapping, tapered leaves for near-field turf."""
    rng = random.Random(78412)
    size = 256
    sheet = Image.new("RGBA", (2 * size, size))
    for variant in range(2):
        tile = Image.new("RGBA", (size, size))
        draw = ImageDraw.Draw(tile)
        for _ in range(74):
            root = rng.uniform(23, size - 23)
            tip_y = size * rng.uniform(.07, .74)
            # Edge leaves lean outwards, inner leaves also cross each other.
            bend = (root - size / 2) * .15 + rng.uniform(-36, 36)
            tip = max(3, min(size - 3, root + bend))
            knee = root + (tip - root) * .32
            knee_y = size * .44 + tip_y * .56
            w = rng.uniform(1.8, 4.5)
            tone = rng.randrange(178, 250)
            draw.polygon([(root-w, size), (knee-.68*w, knee_y), (tip, tip_y),
                          (knee+.68*w, knee_y), (root+w, size)],
                         fill=(tone, min(255, tone+6), tone-8, 255))
        sheet.paste(tile, (variant * size, 0))
    sheet.resize((256, 128), Image.Resampling.LANCZOS).save(
        OUT / "turf-sprays.webp", quality=90, method=6
    )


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
    channels[2] = cut_grass(channels[2])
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


def bleed(image):
    """Carry leaf colour under the transparent texels so mipmaps keep clean edges."""
    rgba = np.asarray(image).astype(np.float32)
    colour, weight = rgba[..., :3] * rgba[..., 3:] / 255, rgba[..., 3] / 255
    filled = np.zeros_like(colour)
    known = np.zeros_like(weight)
    size = image.size
    while min(size) >= 1:
        shrink = lambda band: np.asarray(
            Image.fromarray(band).resize(size, Image.Resampling.BOX).resize(image.size, Image.Resampling.BILINEAR)
        )
        w = shrink(weight)
        fresh = (known < 0.5) & (w > 0.004)
        for i in range(3):
            c = shrink(colour[..., i])
            filled[..., i][fresh] = (c / np.maximum(w, 1e-4))[fresh]
        known[fresh] = 1
        size = (size[0] // 2, size[1] // 2)
    solid = rgba[..., 3] > 200
    filled[solid] = rgba[..., :3][solid]
    out = np.dstack([filled.clip(0, 255), rgba[..., 3]]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def foliage():
    """Draw four sprays of small live oak leaves. No photograph is used."""
    cell, over = 1024, 2
    rng = random.Random(1876)
    sheet = Image.new("RGBA", (cell * 2, cell * 2))
    for index in range(4):
        side = cell * over
        canvas = Image.new("RGBA", (side, side))
        draw = ImageDraw.Draw(canvas)
        middle = side / 2

        def leaf(x, y, angle, length, tone):
            # A folded blade: the two halves meet the light at different angles.
            width = length * rng.uniform(0.17, 0.235)
            c, s = math.cos(angle), math.sin(angle)
            bend = rng.uniform(-0.12, 0.12) * length

            def at(u, v):
                v += bend * u * (1 - u) * 4
                return (x + c * u * length - s * v, y + s * u * length + c * v)

            outline = [(0.04, 0.10), (0.16, 0.56), (0.34, 0.93), (0.52, 1), (0.70, 0.84), (0.86, 0.48), (1, 0)]
            pale = rng.random() < 0.10
            old = rng.random() < 0.028
            base = np.array([138, 146, 112] if pale else [132, 128, 62] if old else [90, 108, 52], float)
            base *= np.array([rng.uniform(0.91, 1.09), rng.uniform(0.95, 1.05), rng.uniform(0.86, 1.14)])
            lit = rng.uniform(0.05, 0.24) * rng.choice([-1, 1])
            for sign in (-1, 1):
                shade = base * tone * (1 + sign * lit)
                fill = tuple(int(v) for v in shade.clip(0, 255)) + (255,)
                draw.polygon([at(0, 0), *[at(u, sign * v * width) for u, v in outline]], fill=fill)
            rib = tuple(int(v) for v in (base * tone * 1.26 + 9).clip(0, 255)) + (255,)
            draw.line([at(0, 0), at(0.5, 0), at(0.93, 0)], fill=rib, width=max(1, round(length * 0.028)))

        def twig(x, y, angle, length, tone):
            steps = max(3, round(length / (17 * over)))
            for i in range(steps + 1):
                nx = x + math.cos(angle) * length / steps
                ny = y + math.sin(angle) * length / steps
                draw.line((x, y, nx, ny), fill=(int(96 * tone), int(84 * tone), int(64 * tone), 255), width=2 * over)
                for sign in (-1, 1):
                    if rng.random() < 0.88:
                        leaf(x, y, angle + sign * rng.uniform(0.45, 1.15), rng.uniform(30, 47) * over, tone * rng.uniform(0.86, 1.14))
                x, y = nx, ny
                angle += rng.uniform(-0.17, 0.17)
            for k in range(5):
                leaf(x, y, angle + (k - 2) * 0.5 + rng.uniform(-0.2, 0.2), rng.uniform(31, 47) * over, tone * rng.uniform(0.94, 1.18))

        # Shaded leaves first, then the ones that reach the light.
        for tone, count, reach in ((0.46, 74, 0.36), (0.72, 84, 0.40), (0.98, 74, 0.415)):
            for i in range(count):
                heading = (i + rng.random()) / count * math.tau
                lobe = 0.80 + 0.13 * math.sin(heading * 3 + index * 1.7) + 0.10 * math.sin(heading * 7 + index)
                start = side * reach * math.sqrt(rng.random()) * lobe
                twig(
                    middle + math.cos(heading) * start,
                    middle + math.sin(heading) * start,
                    heading + rng.uniform(-0.85, 0.85),
                    rng.uniform(46, 104) * over,
                    tone,
                )
        canvas = canvas.resize((cell, cell), Image.Resampling.LANCZOS)
        sheet.paste(canvas, ((index % 2) * cell, (index // 2) * cell))
    sheet = bleed(sheet)
    sheet.save(OUT / "foliage.webp", quality=78, alpha_quality=88, method=6, exact=True)
    bleed(sheet.resize((1024, 1024), Image.Resampling.LANCZOS)).save(
        OUT / "foliage-small.webp", quality=78, alpha_quality=88, method=6, exact=True
    )


if __name__ == "__main__":
    foliage()
    masonry()
    paving()
    turf_sprays()
    library_facade()
    for style in ("brick", "stone", "glass", "garage", "small"):
        facade(style)
        street_facade(style)
    for channel, name in (("Diffuse", "oak-bark"), ("Displacement", "oak-relief")):
        im = scan("jolcham_oak_bark_01", channel)
        im.thumbnail((512, 1024), Image.Resampling.LANCZOS)
        if channel == "Displacement":
            im = im.convert("L")
        im.save(OUT / (name + ".webp"), quality=87, method=6)
