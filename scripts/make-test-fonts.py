"""
Makes the small fonts the upload tests read (app#1146), in
src/test/fonts/: each a few letters drawn as boxes, with the names,
weights, styles, axes and embedding rights the tests check. Run again only
to change them; the files are kept in the repo:

    python3 scripts/make-test-fonts.py

Needs fontTools and brotli (pip install fonttools brotli).
"""
import io
import os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.t2CharStringPen import T2CharStringPen
from fontTools.ttLib import TTFont

OUT = os.path.join(os.path.dirname(__file__), "..", "src", "test", "fonts")
# A few Latin, Latin-ext and Devanagari letters, so script coverage shows.
LATIN = [0x41, 0x42, 0x61, 0x62]
LATIN_EXT = [0x100, 0x141]
DEVANAGARI = [0x915, 0x928]
# One test letter pair for each other script the catalogue has (app#1153).
OTHER_SCRIPTS = [0xA95, 0xAA8, 0x995, 0x9A8, 0xB95, 0xBA8, 0x628, 0x645, 0x3042, 0x65E5]


def box(pen, wide=500):
    pen.moveTo((50, 0))
    pen.lineTo((50, 700))
    pen.lineTo((wide - 50, 700))
    pen.lineTo((wide - 50, 0))
    pen.closePath()


def build(family, style, weight, italic, fs_type, codes, cff=False, axes=None):
    names = [".notdef"] + [f"uni{c:04X}" for c in codes]
    fb = FontBuilder(1000, isTTF=not cff)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({c: f"uni{c:04X}" for c in codes})
    if cff:
        charstrings = {}
        for name in names:
            pen = T2CharStringPen(500, None)
            box(pen)
            charstrings[name] = pen.getCharString()
        fb.setupCFF(f"{family}-{style}".replace(" ", ""), {}, charstrings, {})
    else:
        glyphs = {}
        for name in names:
            pen = TTGlyphPen(None)
            box(pen)
            glyphs[name] = pen.glyph()
        fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({n: (500, 50) for n in names})
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupNameTable({"familyName": family, "styleName": style})
    fb.setupOS2(
        usWeightClass=weight,
        fsType=fs_type,
        fsSelection=(0x01 if italic else 0x40),
    )
    fb.setupPost(italicAngle=-10 if italic else 0)
    if axes:
        fb.setupFvar(axes, [])
        if not cff:
            fb.setupGvar({})
    fb.font["head"].macStyle = 0x02 if italic else 0
    return fb.font


def save(font, stem, flavors=("ttf",)):
    for flavor in flavors:
        buf = io.BytesIO()
        f = TTFont(io.BytesIO(_bytes(font)))
        if flavor in ("woff", "woff2"):
            f.flavor = flavor
        f.save(buf, reorderTables=True)
        ext = "otf" if flavor == "otf" else flavor
        with open(os.path.join(OUT, f"{stem}.{ext}"), "wb") as out:
            out.write(buf.getvalue())


def _bytes(font):
    buf = io.BytesIO()
    font.save(buf)
    return buf.getvalue()


os.makedirs(OUT, exist_ok=True)
save(
    build("Test Sans", "Bold Italic", 700, True, 0, LATIN + LATIN_EXT),
    "bold-italic",
    ("ttf", "woff", "woff2"),
)
save(
    build("Test Serif", "Regular", 400, False, 8, LATIN, cff=True),
    "serif",
    ("otf", "woff2"),
)
save(
    build(
        "Test Variable",
        "Regular",
        400,
        False,
        0,
        LATIN + DEVANAGARI,
        axes=[("wght", 100, 400, 900, "Weight"), ("wdth", 75, 100, 125, "Width")],
    ),
    "variable",
    ("ttf", "woff2"),
)
# Letters of every catalogue script, so each is found (app#1153).
save(
    build("Test Scripts", "Regular", 400, False, 0, LATIN + OTHER_SCRIPTS),
    "scripts",
)
# Embedding not allowed: restricted licence.
save(build("Test Locked", "Regular", 400, False, 2, LATIN), "restricted")
# Preview and print only: fine for a web page.
save(build("Test Preview", "Regular", 400, False, 4, LATIN), "preview")
print("made", sorted(os.listdir(OUT)))
