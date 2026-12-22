"""
Tests for the fonts checker (app#1145), with the test fonts the app's own
tests use (src/test/fonts, made by scripts/make-test-fonts.py). Run with
`python3 -m unittest discover fonts-checker/container` from the app.
"""

from __future__ import annotations

import io
import pathlib
import unittest

from fontTools.ttLib import TTFont

from check_font import Refused, prepare_font

FONTS = pathlib.Path(__file__).resolve().parents[2] / "src" / "test" / "fonts"


def font(name: str) -> bytes:
    return (FONTS / name).read_bytes()


class PrepareFont(unittest.TestCase):
    def test_every_kind_becomes_woff2_with_its_letters(self):
        for name in ("bold-italic.ttf", "bold-italic.woff", "serif.otf", "variable.ttf"):
            with self.subTest(name=name):
                sent = font(name)
                prepared = prepare_font(sent)
                self.assertEqual(prepared[:4], b"wOF2")
                before = TTFont(io.BytesIO(sent))
                after = TTFont(io.BytesIO(prepared))
                self.assertEqual(
                    set(before.getBestCmap()), set(after.getBestCmap())
                )
                self.assertEqual(
                    before["name"].getDebugName(1), after["name"].getDebugName(1)
                )

    def test_a_variable_font_keeps_its_axes(self):
        after = TTFont(io.BytesIO(prepare_font(font("variable.ttf"))))
        self.assertEqual(
            [axis.axisTag for axis in after["fvar"].axes], ["wght", "wdth"]
        )

    def test_woff2_is_smaller_than_what_was_sent(self):
        sent = font("variable.ttf")
        self.assertLess(len(prepare_font(sent)), len(sent))

    def test_fonts_that_cant_be_kept_are_refused_with_a_reason(self):
        cases = {
            "restricted": font("restricted.ttf"),
            "broken": font("bold-italic.ttf")[:300],
            "wrong-type": b"GIF89a not a font",
            "too-big": b"",
        }
        for reason, sent in cases.items():
            with self.subTest(reason=reason):
                with self.assertRaises(Refused) as refused:
                    prepare_font(sent)
                self.assertEqual(refused.exception.reason, reason)

    def test_a_font_that_only_allows_preview_is_kept(self):
        self.assertEqual(prepare_font(font("preview.ttf"))[:4], b"wOF2")


if __name__ == "__main__":
    unittest.main()
