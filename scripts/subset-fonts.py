#!/usr/bin/env python3
"""Rebuild apps/web/src/fonts from the system's Liberation Sans (needs fonttools and brotli).

Each style is split in two WOFF2 files so most readers only download the Latin one. A subset is a
modified version under the SIL OFL, so it may not use the reserved name "Liberation".
"""
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

SOURCE = Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/liberation")
OUT = Path(__file__).resolve().parent.parent / "apps/web/src/fonts"
# Indonesian, Western and Central European text, punctuation, currency, arrows.
LATIN = "U+0000-017F,U+0192,U+0218-021B,U+02C6-02DD,U+0300-036F,U+2000-206F,U+20A0-20C0,U+2113,U+2116,U+2122,U+2190-2193,U+2212,U+2215,U+25A0-25CF,U+FEFF,U+FFFD"
STYLES = {"Regular": ("normal", "400"), "Italic": ("italic", "400"), "Bold": ("normal", "500 700"), "BoldItalic": ("italic", "500 700")}


def ranges(codepoints):
    out = []
    for point in sorted(codepoints):
        if out and point == out[-1][1] + 1:
            out[-1][1] = point
        else:
            out.append([point, point])
    return ",".join(f"U+{a:04X}" if a == b else f"U+{a:04X}-{b:04X}" for a, b in out)


latin = set(subset.parse_unicodes(LATIN))
css = ["/* Liberation Sans glyphs, renamed as the SIL Open Font License requires (see ./LICENSE). Built by scripts/subset-fonts.py. */"]
for style, (slant, weight) in STYLES.items():
    path = SOURCE / f"LiberationSans-{style}.ttf"
    every = set(TTFont(path).getBestCmap())
    for part, points in (("latin", every & latin), ("rest", every - latin)):
        font = TTFont(path)
        options = subset.Options(layout_features=["*"], name_IDs=["*"], name_languages=["*"])
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=points)
        subsetter.subset(font)
        for record in font["name"].names:
            if record.nameID in (1, 3, 4, 6, 16, 18):
                text = record.toUnicode().replace("Liberation Sans", "Semai Sans").replace("LiberationSans", "SemaiSans")
                record.string = text
        font.flavor = "woff2"
        name = f"SemaiSans-{style}-{part}.woff2"
        font.save(OUT / name)
        local = f'local("Liberation Sans{"" if style == "Regular" else " " + style.replace("BoldItalic", "Bold Italic")}"), local("LiberationSans{"" if style == "Regular" else "-" + style}"), '
        css.append(f'@font-face {{ font-family: "Semai Sans"; font-weight: {weight}; font-style: {slant}; font-display: swap; src: {local}url("./{name}") format("woff2"); unicode-range: {ranges(points)}; }}')
(OUT / "semai-sans.css").write_text("\n".join(css) + "\n")
