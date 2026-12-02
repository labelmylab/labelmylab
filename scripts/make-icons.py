#!/usr/bin/env python3
"""Draws every PNG icon from the one source, icons/logo.svg. Needs ImageMagick's `convert`.
Run after editing the logo:  python3 scripts/make-icons.py   (then: npm run sw)"""
import subprocess
import tempfile
from pathlib import Path

ICONS = Path(__file__).resolve().parent.parent / "icons"
# (file, pixels, full_bleed): full-bleed has square corners, for maskable icons and iOS (both apply their own rounding)
OUT = [
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("icon-maskable-512.png", 512, True),
    ("apple-touch-icon.png", 180, True),
    ("favicon-32.png", 32, False),
]

svg = (ICONS / "logo.svg").read_text()
assert 'rx="112"' in svg, "logo.svg background rect changed: update make-icons.py"

for name, px, bleed in OUT:
    with tempfile.NamedTemporaryFile("w", suffix=".svg") as f:
        f.write(svg.replace('rx="112"', 'rx="0"') if bleed else svg)
        f.flush()
        subprocess.run(["convert", "-background", "none", "-density", "384", f.name, "-resize", f"{px}x{px}", str(ICONS / name)], check=True)
    print(f"icons/{name}")
