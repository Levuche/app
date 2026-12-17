"""
Builds the free font catalogue (#1136): the families in families.json, taken
from Google Fonts' own repository at a pinned commit, cut into small WOFF2
files by script (Latin, Latin-ext, Devanagari) so a page loads only the
letters it uses.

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
    python3 scripts/fonts/build.py --measure  # only the fallback sizing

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
}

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


def keep_weight_axis(font):
    """Pin every axis but weight at its default: smaller files, and phase 5
    adds the other axes (#1136, #472)."""
    if "fvar" not in font:
        return font
    pins = {a.axisTag: a.defaultValue for a in font["fvar"].axes if a.axisTag != "wght"}
    if not pins:
        return font
    pinned = instancer.instantiateVariableFont(font, pins)
    # Reload, so the subsetter sees plain tables and not the instancer's lazy ones.
    buffer = io.BytesIO()
    pinned.save(buffer)
    buffer.seek(0)
    return TTFont(buffer, recalcTimestamp=False)


def cut(data, face, script):
    """A WOFF2 of just one script's letters, or None when the font has none."""
    # The file's own date is kept, so the same source always gives the same bytes.
    font = keep_weight_axis(TTFont(io.BytesIO(data), recalcTimestamp=False))
    wanted = codepoints(RANGES[script])
    present = set(font.getBestCmap() or {}) & wanted
    # A slice with only shared marks and spaces isn't worth a file.
    if script != "latin" and len(present) < 20:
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
        for face in found_faces:
            data = fetch(f"{base}/{folder}/{urllib.parse.quote(face['filename'])}")
            if face is regular:
                sizing = fallback(data, face, CATEGORIES.get(meta["category"], "sans"))
            for script in scripts:
                woff2 = cut(data, face, script)
                if woff2 is None:
                    continue
                digest = hashlib.sha256(woff2).hexdigest()[:10]
                name = f"{fid}-{face['style']}-{weight_label(face)}-{script}.{digest}.woff2"
                (out_dir / name).write_bytes(woff2)
                records.append(
                    {
                        "style": face["style"],
                        "weight": list(face["weight"]),
                        "script": script,
                        "unicodeRange": RANGES[script],
                        "file": f"{fid}/{name}",
                        "bytes": len(woff2),
                    }
                )
                print(f"  {name} {len(woff2) // 1024} KB")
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


def measure():
    """Add each family's fallback sizing to the catalogue without cutting
    files again: only the regular face of each family is fetched, and the
    font files and their names stay exactly as they are."""
    config = json.loads(LIST.read_text())
    base = f"https://raw.githubusercontent.com/google/fonts/{config['ref']}"
    catalogue = json.loads(CATALOGUE.read_text())
    for record in catalogue["families"]:
        folder, _, meta = find_family(base, record["family"])
        face = regular_face(faces(meta))
        data = fetch(f"{base}/{folder}/{urllib.parse.quote(face['filename'])}")
        sizing = fallback(data, face, record["category"])
        record.pop("fallback", None)
        if sizing:
            record["fallback"] = sizing
        print(f"{record['family']}: {sizing}")
    CATALOGUE.write_text(json.dumps(catalogue, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    if sys.argv[1:] == ["--measure"]:
        measure()
    else:
        build(set(sys.argv[1:]))
