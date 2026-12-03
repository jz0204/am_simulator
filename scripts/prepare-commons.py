"""Bake original lobby window, glazed door and wayfinding panels into one small atlas."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import random

rng = random.Random(440)
im = Image.new("RGB", (1024, 512))
d = ImageDraw.Draw(im)
# Two adjacent banks of lobby glass. Paint the room behind the reflection so
# the recessed windows stay opaque and batch with the doors in a single draw.
for y in range(384):
    t = y / 384
    col = (int(137 - 68*t), int(160 - 82*t), int(165 - 94*t))
    d.line((0, y, 1023, y), fill=col)
for x in range(0,1024,84):
    d.polygon([(x-40,0),(x-25,0),(x+46,98),(x+41,100)],fill="#809193")
    d.line((x+8,28,x+35,64),fill="#e3d9ba",width=3)
horizon = [(x, int(184 + rng.uniform(-15,16))) for x in range(0,1032,8)]
d.polygon(horizon+[(1024,304),(0,304)], fill="#5f7470")
for x in (46,209,414,569,778,952):
    d.line((x,0,x+1,52),fill="#818e89",width=2)
    d.ellipse((x-12,49,x+12,58),fill="#ead7a5")
for x in (62,236,412,607,836,976):
    d.rectangle((x-17,237,x+17,261),fill="#967a58")
    d.line((x-14,260,x-18,299),fill="#494f4d",width=4)
    d.line((x+12,260,x+16,297),fill="#494f4d",width=4)
    d.ellipse((x-46,255,x+40,264),fill="#bcab8e")
    d.rectangle((x-5,263,x,298),fill="#58605b")
for x in (0,512):
    for px in (x+2,x+253,x+508):
        d.rectangle((px,0,px+3,383),fill="#485357")
        d.line((px+3,0,px+3,383),fill="#a4aaaa")
d.rectangle((0,92,1023,96),fill="#4e5b5e")
d.rectangle((0,365,1023,383),fill="#626c69")
# Brushed double doors have paired stiles, rails and accessible pull handles.
for x in (518,763):
    for px in (x,x+241): d.rectangle((px,73,px+6,382),fill="#a4abab")
    for y in (76,241,365):d.rectangle((x,y,x+245,y+7),fill="#a5acab")
for x in (739,787):
    d.rounded_rectangle((x-3,193,x+3,238),radius=3,fill="#dedbd1")
d.rectangle((0,384,1023,511),fill="#513039")
def label(text,box,size):
    f=ImageFont.truetype("DejaVuSans.ttf",size)
    d.text(box,text,font=f,fill="#f8f2df",anchor="mm")
label("THE COMMONS",(330,450),58)
d.line((654,410,654,487),fill="#bd9f78",width=2)
label("DINING HALL",(840,450),33)
out=Path(__file__).resolve().parents[1]/"public/data/materials/commons-lobby.webp"
im.save(out,quality=88,method=6)
