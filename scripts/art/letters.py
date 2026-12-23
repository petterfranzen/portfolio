"""
Cuts the name out of a plate, and trims the two typefaces to what the site uses.

    python scripts/art/letters.py <anybody.woff2> <archivo.woff2>

Writes src/build/letters.json (paths for the wide and the tall plate) and
src/fonts/*.woff2. Needs fonttools, brotli and skia-pathops. Both faces are under the OFL.
"""
import json
import sys

from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.ttLib.removeOverlaps import removeOverlaps
from fontTools.varLib.instancer import instantiateVariableFont as fix

display, text = sys.argv[1:3]


def glyphs(font, word, gap):
    """The word's glyphs, set tight: `gap` units between their ink."""
    names, table = [font.getBestCmap()[ord(c)] for c in word], font.getGlyphSet()
    x, row = 0, []
    for name in names:
        pen = BoundsPen(table)
        table[name].draw(pen)
        left, _, right, _ = pen.bounds
        row.append((name, x - left, right - left))
        x += right - left + gap
    return table, row, x - gap


def natural(font, word, gap):
    return glyphs(font, word, gap)[2]


def best(word, aspect, gap):
    """The font width at which the word is `aspect` times as wide as its capitals are high."""
    lo, hi = 50.0, 150.0
    for _ in range(9):
        mid = (lo + hi) / 2
        f = fix(TTFont(display), {"wght": 900, "wdth": mid})
        if natural(f, word, gap) / f["OS/2"].sCapHeight < aspect:
            lo = mid
        else:
            hi = mid
    return fix(TTFont(display), {"wght": 900, "wdth": round((lo + hi) / 2, 1)})


def plate(width, row_height, leading, gap):
    d, y, spots = "", 0, []
    for word in ("PETTER", "FRANZÉN"):
        font = best(word, width / row_height, gap)
        # A stroke laid over another would otherwise punch a hole in the plate's cut-out.
        removeOverlaps(font, [font.getBestCmap()[ord(c)] for c in set(word)])
        cap = font["OS/2"].sCapHeight
        table, row, total = glyphs(font, word, gap)
        sx, sy = width / total, row_height / cap
        for name, x, ink in row:
            pen = SVGPathPen(table, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip("."))
            table[name].draw(TransformPen(pen, Transform(sx, 0, 0, -sy, x * sx, y + row_height)))
            d += pen.getCommands()
            spots.append((name, x * sx, ink * sx, y))
        y += row_height + leading
    return {"width": width, "height": round(y - leading), "d": d}


json.dump({"wide": plate(1200, 262, 58, 14), "tall": plate(360, 176, 42, 14)}, open("src/build/letters.json", "w"))

chars = "".join(map(chr, range(32, 127))) + "ÅÄÖÉåäöé·–—’‘“”…−×↗→↓←°"
for source, limits, name in ((display, {"wght": 900, "wdth": (50, 100)}, "anybody"), (text, {"wdth": 100, "wght": (400, 700)}, "archivo")):
    font = fix(TTFont(source), limits)
    options = Options()
    options.flavor, options.layout_features = "woff2", ["kern", "liga", "calt", "tnum", "mark"]
    s = Subsetter(options)
    s.populate(text=chars)
    s.subset(font)
    font.flavor = "woff2"
    font.save(f"src/fonts/{name}.woff2")
