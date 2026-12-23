"""
Compresses the rendered PNGs into src/world/*.webp at the sizes the page uses.

    python scripts/art/pack.py <dir-with-pngs>
"""
import os
import sys

from PIL import Image

src = sys.argv[1]
JOBS = {
    # name: (source, crop as fractions or None, width, quality, alpha quality)
    "sky-wide": ("sky-wide", None, 1920, 90, 0),
    "sky-tall": ("sky-tall", None, 900, 90, 0),
    "cloud-a": ("cloud-a", "trim", 1300, 52, 70),
    "cloud-b": ("cloud-b", "trim", 1300, 52, 70),
    "city-far": ("city-far", (0, 0.1, 1, 1), 2000, 58, 70),
    "city-near": ("city-near", (0, 0, 1, 1), 1600, 50, 70),
    "roof": ("room-roof", (0, 0, 1, 1), 1500, 60, 80),
    **{f"room-{r}": (f"room-{r}", (0.04, 0.05, 0.96, 1), 1380, 58, 0) for r in ("research", "code", "games", "qa", "door")},
    "vault": ("room-bench", None, 1800, 52, 0),
    "rock": ("room-cellar", None, 1100, 40, 0),
}
total = 0
for name, (file, crop, width, quality, alpha) in JOBS.items():
    path = f"{src}/{file}.png"
    if not os.path.exists(path):
        print("missing", path)
        continue
    im = Image.open(path)
    im = im.convert("RGBA" if alpha else "RGB")
    if crop == "trim":
        im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 6 else 0).getbbox())
    elif crop:
        w, h = im.size
        im = im.crop((round(crop[0] * w), round(crop[1] * h), round(crop[2] * w), round(crop[3] * h)))
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    out = f"src/world/{name}.webp"
    im.save(out, quality=quality, method=6, **({"alpha_quality": alpha} if alpha else {}))
    size = os.path.getsize(out)
    total += size
    print(f"{name:14} {im.width}x{im.height} {size / 1024:.0f} kB")
print(f"{total / 1024:.0f} kB in all")
