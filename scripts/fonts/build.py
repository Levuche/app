"""
Builds the free font catalogue (#1136): the families in families.json, taken
from Google Fonts' own repository at a pinned commit, cut into small WOFF2
files by script (Latin, Latin-ext, Devanagari, Gujarati, Bengali, Tamil,
Arabic, and Japanese in about 120 slices) so a page loads only the letters
it uses.

It writes:

- dist/fonts/<id>/<file>.woff2: the font files, named by their content so
  browsers can keep them for good (a changed file gets a new name);
- dist/fonts/<id>/OFL.txt: each family's licence, kept beside its files;
- src/lib/font-catalogue.json: what the editor and creator pages read
  (families, faces, unicode ranges, file names, pairs, and how to size the
  device's own font so text doesn't move when a family arrives).

Every family is under the SIL Open Font License, so Levuche may serve the
files itself; the licence travels with them. Upload dist/fonts to R2 with the
"Fonts" GitHub workflow (.github/workflows/fonts.yml); see docs/FONTS.md.

Run it with Python 3 and fontTools (with brotli for WOFF2):

    python3 -m pip install fonttools brotli
    python3 scripts/fonts/build.py            # every family
    python3 scripts/fonts/build.py Inter Hind # just these, for a quick look
    python3 scripts/fonts/build.py --measure  # only the fallback sizing, axes and features

Running it again with the same families.json gives the same files.
"""

import hashlib
import io
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent.parent
LIST = Path(__file__).resolve().parent / "families.json"
DIST = ROOT / "dist" / "fonts"
CATALOGUE = ROOT / "src" / "lib" / "font-catalogue.json"

# Arabic is long: its letters, their presentation forms and the Arabic
# mathematical letters, as Google Fonts serves them.
ARABIC = (
    "U+0600-06FF, U+0750-077F, U+0870-0891, U+0897-08E1, U+08E3-08FF, "
    "U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, "
    "U+FE76-FEFC, U+102E0-102FB, U+10E60-10E7E, U+10EC2-10EC7, "
    "U+10EC9-10EEE, U+10EF0-10EFF, U+1EE00-1EE03, U+1EE05-1EE1F, "
    "U+1EE21-1EE22, U+1EE24, U+1EE27, U+1EE29-1EE32, U+1EE34-1EE37, "
    "U+1EE39, U+1EE3B, U+1EE42, U+1EE47, U+1EE49, U+1EE4B, "
    "U+1EE4D-1EE4F, U+1EE51-1EE52, U+1EE54, U+1EE57, U+1EE59, U+1EE5B, "
    "U+1EE5D, U+1EE5F, U+1EE61-1EE62, U+1EE64, U+1EE67-1EE6A, "
    "U+1EE6C-1EE72, U+1EE74-1EE77, U+1EE79-1EE7C, U+1EE7E, "
    "U+1EE80-1EE89, U+1EE8B-1EE9B, U+1EEA1-1EEA3, U+1EEA5-1EEA9, "
    "U+1EEAB-1EEBB, U+1EEF0-1EEF1"
)

# Google Fonts' own ranges for these scripts, so a browser downloads a file
# only when the text has letters from it.
RANGES = {
    "latin": "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, "
    "U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, "
    "U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    "latin-ext": "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, "
    "U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, "
    "U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, "
    "U+A720-A7FF",
    "devanagari": "U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20A8, U+20B9, "
    "U+20F0, U+25CC, U+A830-A839, U+A8E0-A8FF, U+11B00-11B09",
    "gujarati": "U+0951-0952, U+0964-0965, U+0A80-0AFF, U+200C-200D, U+20B9, "
    "U+25CC, U+A830-A839",
    "bengali": "U+0951-0952, U+0964-0965, U+0980-09FE, U+1CD0, U+1CD2, "
    "U+1CD5-1CD6, U+1CD8, U+1CE1, U+1CEA, U+1CED, U+1CF2, U+1CF5-1CF7, "
    "U+200C-200D, U+20B9, U+25CC, U+A8F1, U+11DF0-11DF1",
    "tamil": "U+0964-0965, U+0B82-0BFA, U+200C-200D, U+20B9, U+25CC",
    "arabic": ARABIC,
}

# Japanese has thousands of letters, so Google Fonts cuts it into about 120
# slices by how often each letter is used, and a page downloads only the
# slices its words touch. cjk-slices.json keeps those slices, in order.
SLICES = json.loads((Path(__file__).resolve().parent / "cjk-slices.json").read_text())

CATEGORIES = {
    "SANS_SERIF": "sans",
    "SERIF": "serif",
    "DISPLAY": "display",
    "HANDWRITING": "handwriting",
    "MONOSPACE": "mono",
}

LICENCE_FILES = {"ofl": "OFL.txt", "apache": "LICENSE.txt", "ufl": "UFL.txt"}
LICENCES = {"ofl": "OFL-1.1", "apache": "Apache-2.0", "ufl": "UFL-1.0"}

# How often each letter and the space turn up in English text, in parts per
# thousand: the average width of a line is the average of these widths.
LETTERS = {
    " ": 183, "e": 102, "t": 75, "a": 65, "o": 62, "i": 57, "n": 57,
    "s": 53, "r": 50, "h": 50, "l": 33, "d": 33, "u": 23, "c": 22,
    "m": 20, "f": 18, "w": 17, "g": 16, "y": 16, "p": 15, "b": 13,
    "v": 8, "k": 6, "x": 1, "j": 1, "q": 1, "z": 1,
}

# The fonts nearly every device has, which a page shows until a catalogue
# font arrives, measured as average_width() measures a catalogue font. The
# widths come from Liberation Sans, Serif and Mono, which are made to match
# Arial, Times New Roman and Courier New letter for letter.
FALLBACKS = {
    "Arial": {"unitsPerEm": 2048, "width": 901},
    "Times New Roman": {"unitsPerEm": 2048, "width": 816},
    "Courier New": {"unitsPerEm": 2048, "width": 1229},
}
FALLBACK_FOR = {"serif": "Times New Roman", "mono": "Courier New"}


def codepoints(ranges):
    """The code points in a unicode-range string."""
    points = set()
    for part in ranges.split(","):
        part = part.strip()[2:]
        start, _, end = part.partition("-")
        points.update(range(int(start, 16), int(end or start, 16) + 1))
    return points


def slug(family):
    return re.sub(r"[^a-z0-9]+", "-", family.lower()).strip("-")


def fetch(url):
    with urllib.request.urlopen(url, timeout=120) as response:
        return response.read()


def source_dir(family, licence):
    return f"{licence}/{re.sub(r'[^a-z0-9]', '', family.lower())}"


def metadata(text):
    """The parts of a METADATA.pb we need, without a protobuf library."""
    blocks = re.findall(r"fonts \{(.*?)\n\}", text, re.S)
    fonts = []
    for block in blocks:
        fonts.append(
            {
                "style": re.search(r'style: "(\w+)"', block).group(1),
                "weight": int(re.search(r"weight: (\d+)", block).group(1)),
                "filename": re.search(r'filename: "([^"]+)"', block).group(1),
            }
        )
    axes = {
        m.group(1): (float(m.group(2)), float(m.group(3)))
        for m in re.finditer(
            r'axes \{\s*tag: "(\w+)"\s*min_value: ([\d.]+)\s*max_value: ([\d.]+)',
            text,
        )
    }
    return {
        "name": re.search(r'^name: "([^"]+)"', text, re.M).group(1),
        "category": re.search(r'category: "(\w+)"', text).group(1),
        "subsets": re.findall(r'^subsets: "([\w-]+)"', text, re.M),
        "fonts": fonts,
        "axes": axes,
    }


def find_family(base, family):
    """Fetch a family's metadata from whichever licence folder holds it."""
    for licence in ("ofl", "apache", "ufl"):
        folder = source_dir(family, licence)
        try:
            text = fetch(f"{base}/{folder}/METADATA.pb").decode()
        except urllib.error.HTTPError:
            continue
        return folder, licence, metadata(text)
    raise SystemExit(f"{family}: not found in Google Fonts")


def faces(meta):
    """One face per style: a variable file covers a weight range."""
    seen = {}
    for font in meta["fonts"]:
        variable = "[" in font["filename"]
        key = (font["style"], "var" if variable else font["weight"])
        if key in seen:
            continue
        if variable:
            low, high = meta["axes"].get("wght", (font["weight"], font["weight"]))
            weight = (int(low), int(high))
        else:
            weight = (font["weight"], font["weight"])
        seen[key] = {
            "style": font["style"],
            "weight": weight,
            "filename": font["filename"],
            "variable": variable,
        }
    return list(seen.values())


# The axes a creator can use (#472): weight, width (font-stretch) and
# optical size, which the browser sets from the text size by itself. Any
# other axis is pinned at its default, which keeps files small.
KEPT_AXES = ("wght", "wdth", "opsz")

# The OpenType features a text style can turn on (#472), when a family has
# them: tabular and old-style numbers, small caps, and common and fancy
# ligatures.
FEATURES = ("tnum", "onum", "smcp", "liga", "dlig")


def keep_weight_axis(font, pin=()):
    """Pin every axis but KEPT_AXES at its default (#1136, #472), and those
    in `pin` too: a family whose files would grow too big lists the axes
    it gives up in families.json ("pin")."""
    if "fvar" not in font:
        return font
    pins = {
        a.axisTag: a.defaultValue
        for a in font["fvar"].axes
        if a.axisTag not in KEPT_AXES or a.axisTag in pin
    }
    if not pins:
        return font
    pinned = instancer.instantiateVariableFont(font, pins)
    # Reload, so the subsetter sees plain tables and not the instancer's lazy ones.
    buffer = io.BytesIO()
    pinned.save(buffer)
    buffer.seek(0)
    return TTFont(buffer, recalcTimestamp=False)


def font_details(data):
    """The kept axes beyond weight and the FEATURES a font has (#472)."""
    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    axes = [
        {
            "tag": a.axisTag,
            "min": round(a.minValue, 2),
            "default": round(a.defaultValue, 2),
            "max": round(a.maxValue, 2),
        }
        for a in (font["fvar"].axes if "fvar" in font else [])
        if a.axisTag in KEPT_AXES and a.axisTag != "wght"
    ]
    tags = set()
    if "GSUB" in font and font["GSUB"].table.FeatureList:
        tags = {r.FeatureTag for r in font["GSUB"].table.FeatureList.FeatureRecord}
    return axes, [tag for tag in FEATURES if tag in tags]


def prepare(data, pin=()):
    """The source with every axis but weight pinned, as bytes to cut from:
    pinning a large font once is much quicker than once per slice."""
    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    if "fvar" not in font:
        return data
    pinned = keep_weight_axis(font, pin)
    if pinned is font:
        return data
    buffer = io.BytesIO()
    pinned.save(buffer)
    return buffer.getvalue()


def cut(data, ranges, least=20):
    """A WOFF2 of just these letters, or None when the font has fewer than
    `least` of them (a slice with only shared marks and spaces isn't worth a
    file)."""
    # The file's own date is kept, so the same source always gives the same bytes.
    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    present = set(font.getBestCmap() or {}) & codepoints(ranges)
    if len(present) < max(least, 1):
        return None
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.drop_tables += ["DSIG"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=present)
    subsetter.subset(font)
    out = io.BytesIO()
    font.flavor = "woff2"
    font.save(out)
    return out.getvalue()


def pieces(scripts):
    """Each file to cut for a face, as (script, slice number or 0, ranges):
    one per script, and one per slice for a sliced script like Japanese."""
    for script in scripts:
        if script in SLICES:
            for number, ranges in enumerate(SLICES[script], 1):
                yield script, number, ranges
        else:
            yield script, 0, RANGES[script]


def regular_face(found):
    """The upright face nearest regular weight: the one metrics come from."""
    upright = [f for f in found if f["style"] == "normal"] or found
    return min(upright, key=lambda f: abs(min(max(400, f["weight"][0]), f["weight"][1]) - 400))


def average_width(font):
    """The average advance width of English text, in font units."""
    cmap = font.getBestCmap() or {}
    metrics = font["hmtx"].metrics
    total = weight = 0
    for letter, often in LETTERS.items():
        glyph = cmap.get(ord(letter))
        if glyph is not None:
            total += metrics[glyph][0] * often
            weight += often
    return total / weight if weight else 0


def fallback(data, face, category):
    """How to size the device's own font so text takes the same room while
    this family loads: CSS size-adjust and the ascent, descent and line gap
    overrides, in percent (#1139). None when the font can't be measured."""
    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    if "fvar" in font:
        axes = {a.axisTag: a for a in font["fvar"].axes}
        pins = {tag: a.defaultValue for tag, a in axes.items()}
        if "wght" in axes:
            pins["wght"] = min(max(400, axes["wght"].minValue), axes["wght"].maxValue)
        font = instancer.instantiateVariableFont(font, pins)
    em = font["head"].unitsPerEm
    width = average_width(font)
    if not em or not width:
        return None
    local = FALLBACK_FOR.get(category, "Arial")
    device = FALLBACKS[local]
    size = (width / em) / (device["width"] / device["unitsPerEm"])
    hhea = font["hhea"]
    return {
        "local": local,
        "sizeAdjust": round(size * 100, 2),
        "ascent": round(hhea.ascent / em / size * 100, 2),
        "descent": round(abs(hhea.descent) / em / size * 100, 2),
        "lineGap": round(hhea.lineGap / em / size * 100, 2),
    }


def weight_label(face):
    low, high = face["weight"]
    return str(low) if low == high else f"{low}-{high}"


def build(only):
    config = json.loads(LIST.read_text())
    base = f"https://raw.githubusercontent.com/google/fonts/{config['ref']}"
    wanted_subsets = config["subsets"]
    families = []
    previous = (
        {f["id"]: f for f in json.loads(CATALOGUE.read_text())["families"]}
        if CATALOGUE.exists()
        else {}
    )
    for entry in config["families"]:
        family = entry["family"]
        fid = slug(family)
        if only and family not in only:
            if fid in previous:
                families.append(previous[fid])
            continue
        folder, licence, meta = find_family(base, family)
        if meta["name"] != family:
            raise SystemExit(f"{family}: Google Fonts calls it {meta['name']}")
        out_dir = DIST / fid
        out_dir.mkdir(parents=True, exist_ok=True)
        licence_name = LICENCE_FILES[licence]
        (out_dir / licence_name).write_bytes(fetch(f"{base}/{folder}/{licence_name}"))
        scripts = [s for s in wanted_subsets if s in meta["subsets"]]
        records = []
        found_faces = faces(meta)
        regular = regular_face(found_faces)
        sizing = None
        axes, features = [], []
        for face in found_faces:
            data = fetch(f"{base}/{folder}/{urllib.parse.quote(face['filename'])}")
            source = prepare(data, entry.get("pin", ()))
            face_axes, face_features = font_details(source)
            if face is regular:
                sizing = fallback(data, face, CATEGORIES.get(meta["category"], "sans"))
                axes, features = face_axes, face_features
            # A file that keeps the width axis says its range, for @font-face's
            # font-stretch, so the browser draws any width in it (#472).
            width = next((a for a in face_axes if a["tag"] == "wdth"), None)
            stretch = {"stretch": [width["min"], width["max"]]} if width else {}
            slices = 0
            for script, part, ranges in pieces(scripts):
                woff2 = cut(source, ranges, 0 if script == "latin" or part else 20)
                if woff2 is None:
                    continue
                digest = hashlib.sha256(woff2).hexdigest()[:10]
                label = f"{script}-{part}" if part else script
                name = f"{fid}-{face['style']}-{weight_label(face)}-{label}.{digest}.woff2"
                (out_dir / name).write_bytes(woff2)
                records.append(
                    {
                        "style": face["style"],
                        "weight": list(face["weight"]),
                        "script": script,
                        "unicodeRange": ranges,
                        "file": f"{fid}/{name}",
                        "bytes": len(woff2),
                        **stretch,
                    }
                )
                if part:
                    slices += 1
                else:
                    print(f"  {name} {len(woff2) // 1024} KB")
            if slices:
                print(f"  {face['style']} {weight_label(face)}: {slices} slices")
        found = sorted({r["script"] for r in records}, key=wanted_subsets.index)
        weights = sorted(
            {
                w
                for f in faces(meta)
                for w in range(f["weight"][0], f["weight"][1] + 1)
                if w % 100 == 0 or w == f["weight"][0]
            }
        )
        families.append(
            {
                "id": fid,
                "family": family,
                "category": CATEGORIES.get(meta["category"], "sans"),
                "scripts": found,
                "weights": weights,
                "italic": any(f["style"] == "italic" for f in faces(meta)),
                "variable": any(f["variable"] for f in faces(meta)),
                "licence": LICENCES[licence],
                "licenceFile": f"{fid}/{licence_name}",
                "faces": records,
                **({"fallback": sizing} if sizing else {}),
                **details(axes, features),
            }
        )
        print(f"{family}: {len(records)} files, scripts {', '.join(found)}")
    ids = {f["family"] for f in families}
    for pair in config["pairs"]:
        for role in ("heading", "text"):
            if pair[role] not in ids and not only:
                raise SystemExit(f"pair {pair['id']}: {pair[role]} isn't in the list")
    catalogue = {
        "version": 1,
        "source": f"{config['source']}/tree/{config['ref']}",
        "families": families,
        "pairs": [
            {
                "id": p["id"],
                "name": p["name"],
                "heading": slug(p["heading"]),
                "text": slug(p["text"]),
                **({"script": p["script"]} if "script" in p else {}),
            }
            for p in config["pairs"]
        ],
    }
    CATALOGUE.write_text(json.dumps(catalogue, indent=2, ensure_ascii=False) + "\n")
    total = sum(r["bytes"] for f in families for r in f["faces"])
    print(f"{len(families)} families, {total // 1024} KB in all")


def details(axes, features):
    """A family's axes beyond weight and its features, left out when none."""
    return {
        **({"axes": axes} if axes else {}),
        **({"features": features} if features else {}),
    }


def measure():
    """Add each family's fallback sizing, axes and features to the
    catalogue without cutting files again: only the regular face of each
    family is fetched, and the font files and their names stay exactly as
    they are. A family's axes are only right once its files keep them, so
    build a family again after KEPT_AXES changes."""
    config = json.loads(LIST.read_text())
    base = f"https://raw.githubusercontent.com/google/fonts/{config['ref']}"
    catalogue = json.loads(CATALOGUE.read_text())
    for record in catalogue["families"]:
        folder, _, meta = find_family(base, record["family"])
        face = regular_face(faces(meta))
        data = fetch(f"{base}/{folder}/{urllib.parse.quote(face['filename'])}")
        sizing = fallback(data, face, record["category"])
        for key in ("fallback", "axes", "features"):
            record.pop(key, None)
        if sizing:
            record["fallback"] = sizing
        pin = next(
            (e.get("pin", ()) for e in config["families"] if e["family"] == record["family"]),
            (),
        )
        record.update(details(*font_details(prepare(data, pin))))
        print(f"{record['family']}: {sizing} {record.get('features')}")
    CATALOGUE.write_text(json.dumps(catalogue, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    if sys.argv[1:] == ["--measure"]:
        measure()
    else:
        build(set(sys.argv[1:]))
