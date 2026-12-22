"""
Checks and prepares a font a creator uploaded to Levuche (app#1145).

A font file is code a browser runs, so before it's kept it goes through the
OpenType Sanitizer (the same checks Chrome and Firefox run), is refused if
its maker forbids embedding it in web pages, loses glyphs no letter reaches
and its TrueType hinting, and is saved as WOFF2. What comes out is what the
page serves.

Run as a small web server in the Cloudflare Container that the fonts
checker Worker starts (server.py), and from the tests (test_check_font.py).
"""

from __future__ import annotations

import io
import os
import tempfile

import ots
from fontTools import subset
from fontTools.ttLib import TTFont, TTLibError

# The most a sent file can be (as MAX_FONT_UPLOAD_BYTES in src/lib/fonts.ts).
MAX_SENT_BYTES = 10 * 1024 * 1024

SIGNATURES = (b"\x00\x01\x00\x00", b"OTTO", b"true", b"wOFF", b"wOF2")


class Refused(Exception):
    """A font that can't be kept, with a short reason the app knows."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def _restricted(font: TTFont) -> bool:
    """Whether the maker forbids embedding (as font-meta.ts reads fsType)."""
    if "OS/2" not in font:
        return False
    fs_type = font["OS/2"].fsType
    return bool(fs_type & 0x0200) or (fs_type & 0x000F) == 0x0002


def prepare_font(sent: bytes) -> bytes:
    """The font as WOFF2, ready to serve, or Refused with why not."""
    if not sent or len(sent) > MAX_SENT_BYTES:
        raise Refused("too-big")
    if sent[:4] == b"ttcf":
        raise Refused("wrong-type")
    if sent[:4] not in SIGNATURES:
        raise Refused("wrong-type")
    with tempfile.TemporaryDirectory() as work:
        given = os.path.join(work, "given")
        clean = os.path.join(work, "clean")
        with open(given, "wb") as file:
            file.write(sent)
        try:
            ots.sanitize(given, clean, capture_output=True, check=True)
        except ots.CalledProcessError:
            raise Refused("broken") from None
        try:
            font = TTFont(clean)
        except (TTLibError, Exception):
            raise Refused("broken") from None
    if _restricted(font):
        raise Refused("restricted")
    options = subset.Options()
    # Keep every letter, feature, name and variation; drop only glyphs no
    # letter or feature reaches, and hinting, which screens no longer need.
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.name_legacy = True
    options.notdef_outline = True
    options.glyph_names = False
    options.hinting = False
    options.legacy_kern = True
    options.symbol_cmap = True
    options.recalc_bounds = True
    try:
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=font.getBestCmap().keys())
        subsetter.subset(font)
    except Exception:
        raise Refused("broken") from None
    font.flavor = "woff2"
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()
