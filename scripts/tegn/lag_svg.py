"""Gjør linosnittene fra bildefabrikken om til små SVG-er som kan farges i appen.

    python3 scripts/tegn/lag_svg.py <mappe med PNG-er>

Filnavnet blir navnet på tegnet (tann.png -> public/tegn/tann.svg). Skriver også src/lib/tegn-filer.ts.
Krever: pip install pillow numpy opencv-python-headless potracer
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import potrace

ROT = Path(__file__).resolve().parents[2]
UT = ROT / "public" / "tegn"
SIDE = 400          # tegnets koordinatsystem
LUFT = 8            # luft rundt tegnet


def svg(fil: Path) -> str:
    g = cv2.imread(str(fil), cv2.IMREAD_GRAYSCALE)
    g = cv2.GaussianBlur(cv2.resize(g, (1664, round(1664 * g.shape[0] / g.shape[1])), interpolation=cv2.INTER_CUBIC), (0, 0), 1.6)
    svart = (g < 128).astype(np.uint8)
    # Løse skjærespor utenfor motivet blir støy når tegnet er lite
    n, merke, stat, _ = cv2.connectedComponentsWithStats(svart, connectivity=8)
    storst = stat[1:, cv2.CC_STAT_AREA].max()
    for i in range(1, n):
        if stat[i, cv2.CC_STAT_AREA] < storst * 0.004:
            svart[merke == i] = 0
    # og bittesmå hvite prikker inni de svarte flatene
    n, merke, stat, _ = cv2.connectedComponentsWithStats(1 - svart, connectivity=4)
    for i in range(1, n):
        if stat[i, cv2.CC_STAT_AREA] < 90:
            svart[merke == i] = 1
    ys, xs = np.nonzero(svart)
    svart = svart[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, b = svart.shape
    s = (SIDE - 2 * LUFT) / max(h, b)
    dx, dy = (SIDE - b * s) / 2, (SIDE - h * s) / 2
    f = lambda p: f"{p.x * s + dx:.1f} {p.y * s + dy:.1f}"
    d = []
    for kurve in potrace.Bitmap((1 - svart) * 255).trace(turdsize=12, alphamax=0.9, opttolerance=0.6):
        d.append("M" + f(kurve.start_point))
        for x in kurve.segments:
            d.append(f"L{f(x.c)}L{f(x.end_point)}" if x.is_corner else f"C{f(x.c1)} {f(x.c2)} {f(x.end_point)}")
        d.append("Z")
    sti = "".join(d).replace(".0 ", " ").replace(".0L", "L").replace(".0C", "C").replace(".0Z", "Z")
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIDE} {SIDE}"><path fill-rule="evenodd" d="{sti}"/></svg>\n'


if __name__ == "__main__":
    UT.mkdir(parents=True, exist_ok=True)
    for fil in sorted(Path(sys.argv[1]).glob("*.png")):
        t = svg(fil)
        (UT / f"{fil.stem}.svg").write_text(t)
        print(f"{fil.stem:16}{len(t) / 1024:6.1f} kB")
    navn = sorted(p.stem for p in UT.glob("*.svg"))
    (ROT / "src/lib/tegn-filer.ts").write_text(
        "// Laget av scripts/tegn/lag_svg.py. Ikke rediger for hånd.\nexport const FILER: readonly string[] = ["
        + ", ".join(f'"{n}"' for n in navn) + "];\n")
