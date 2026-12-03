"""Original atlas for the Academic Building, Sully's plinth and the Military Walk seal."""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

rng = random.Random(462)
im = Image.new("RGB", (1024, 1024), "#b9a88c")
d = ImageDraw.Draw(im)
# Four masonry bays. The final 64 pixels below the basement disappear into grade.
for row in range(106):
    y = row * 6
    for x in range(-30 + (row % 2) * 15, 1024, 30):
        n = rng.randrange(-7, 8)
        d.rectangle((x, y, x+28, y+4), fill=(202+n, 182+n, 149+n))
for x in range(128, 1024, 256):
    for top, height, width in [(21, 83, 141), (156, 108, 126), (318, 108, 126), (486, 62, 139)]:
        l, r, b = x - width//2, x + width//2, top + height
        d.rectangle((l-8, top-7, r+8, b+6), fill="#ac987c")
        d.rectangle((l-2, top-2, r+2, b), fill="#524f46")
        for y in range(top+4, b-3):
            t = (y-top)/height
            v = rng.randrange(-2,3)
            d.line((l+5,y,r-5,y),fill=(int(111-48*t)+v,int(127-56*t)+v,int(132-60*t)+v))
        d.polygon([(l+6,top+height*.72),(x-27,top+height*.57),(x-14,top+height*.6),(x+9,top+height*.46),(r-6,top+height*.57),(r-6,b-5),(l+6,b-5)],fill="#606d65")
        d.rectangle((x-2,top,x+2,b),fill="#514f48")
        d.rectangle((l,top+height*.39,r,top+height*.39+3),fill="#56564d")
        d.rectangle((l-12,b,r+12,b+4),fill="#dac8a9")
        d.line((l-11, b+6, r+11, b+6), fill="#8e7c64",width=2)
for y, width, color in [(4,8,"#d7c4a0"),(112,6,"#a39174"),(120,6,"#dac7a7"),(131,4,"#a08d72"),(440,8,"#c5b498"),(451,5,"#a5947e")]:
    d.rectangle((0,y,1023,y+width),fill=color)
serif="/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"
def label(text, xy, size, color):
    d.text(xy,text,font=ImageFont.truetype(serif,size),fill=color,anchor="mm")
# Cast-metal seal viewed from above, with raised circular lettering.
cx,cy=192,832
for radius,color in [(191,"#68675e"),(184,"#454946"),(181,"#828378"),(175,"#5a5d56"),(142,"#76776c"),(137,"#424844"),(132,"#74766b"),(115,"#51564f")]:
    d.ellipse((cx-radius,cy-radius,cx+radius,cy+radius), fill=color)
text="TEXAS A&M UNIVERSITY"
for i,ch in enumerate(text):
    a=math.radians(-166+i*152/(len(text)-1))
    glyph=Image.new("RGBA",(34,34));gd=ImageDraw.Draw(glyph)
    gd.text((17,17),ch,font=ImageFont.truetype(serif,19),fill="#c0bcaa",anchor="mm")
    glyph=glyph.rotate(-math.degrees(a)-90,Image.Resampling.BICUBIC)
    im.paste(glyph,(round(cx+159*math.cos(a)-17),round(cy+159*math.sin(a)-17)),glyph)
for side in (-1,1):
    for i in range(13):
        a=math.radians(9+i*7)
        x,y=cx+side*107*math.sin(a),cy+96*math.cos(a)
        d.polygon([(x,y),(x+side*10,y-12),(x+side*12,y-18),(x+side*2,y-13)],fill="#999b8d")
star=[(cx+(77 if i%2==0 else 33)*math.sin(i*math.pi/5),cy-14-(77 if i%2==0 else 33)*math.cos(i*math.pi/5)) for i in range(10)]
for i in range(10):
    d.polygon([(cx,cy-14),star[i],star[(i+1)%10]],fill="#939588" if i%2 else "#696d65")
label("1876",(cx,cy+83),29,"#c0bdaf")
for dx in (-27, 0, 27):
    points = [(cx+dx+(7 if i%2==0 else 3)*math.sin(i*math.pi/5),
               cy+153-(7 if i%2==0 else 3)*math.cos(i*math.pi/5)) for i in range(10)]
    d.polygon(points, fill="#b0afa1")
d.rectangle((390,640,1023,1023),fill="#bdafa0")
label("LAWRENCE",(706,738),55,"#6a6055")
label("SULLIVAN ROSS",(706,820),55,"#6a6055")
label("1838   –   1898",(706,913),33,"#75695c")
# One cutout spray from the two multi-stem crape myrtles.
im = im.convert("RGBA")
d = ImageDraw.Draw(im)
d.rectangle((850,958,1023,1023), fill=(0,0,0,0))
for i in range(180):
    a=rng.uniform(0,2*math.pi)
    radius=math.sqrt(rng.random())
    x,y=935+radius*74*math.cos(a),989+radius*23*math.sin(a)
    d.ellipse((x-4,y-2,x+4,y+2),fill=rng.choice(["#6f7953","#586b4a","#83905d","#997784","#ba8e9b"]))
im.save(Path(__file__).resolve().parents[1]/"public/data/materials/academic-plaza.webp",quality=87,method=6)
