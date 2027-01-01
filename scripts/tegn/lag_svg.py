"""Gjør linosnittene fra bildefabrikken om til små SVG-er som kan farges i appen.

    python3 scripts/tegn/lag_svg.py <mappe med PNG-er>

Filnavnet blir navnet på tegnet. Hvert tegn lages i to utgaver, slik skrifter har egne snitt for liten tekst:
public/tegn/tann.svg er trykket som det er, og public/tegn/liten/tann.svg har bredere snitt så det kan leses i 30-60 px.
Skriver også src/lib/tegn-filer.ts.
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


TETTE = {"pasta", "ski"}   # så mange tynne snitt at de bare kan utvides litt


def E(r: int):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def les(fil: Path) -> np.ndarray:
    """Svart = 1, renset for løse skjærespor og lagt midt på en flate på 1700 x 1700."""
    g = cv2.imread(str(fil), cv2.IMREAD_GRAYSCALE)
    g = cv2.GaussianBlur(cv2.resize(g, (1664, round(1664 * g.shape[0] / g.shape[1])), interpolation=cv2.INTER_CUBIC), (0, 0), 1.6)
    svart = (g < 128).astype(np.uint8)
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
    s = 1600 / max(svart.shape)
    svart = cv2.resize(svart * 255, (round(svart.shape[1] * s), round(svart.shape[0] * s)), interpolation=cv2.INTER_CUBIC)
    h, b = svart.shape
    flate = np.zeros((1700, 1700), np.uint8)
    flate[(1700 - h) // 2:(1700 - h) // 2 + h, (1700 - b) // 2:(1700 - b) // 2 + b] = svart
    return (cv2.GaussianBlur(flate, (0, 0), 2.2) > 127).astype(np.uint8)


def liten(svart: np.ndarray, styrke: float = 1.0) -> np.ndarray:
    """Bredere snitt. Der de ligger tett, utvides de mindre, ellers spiser de opp motivet. De minste fylles igjen."""
    flate = cv2.morphologyEx(svart, cv2.MORPH_CLOSE, E(22))
    snitt = cv2.bitwise_and(flate, 1 - svart)
    samlet = cv2.bitwise_and(cv2.morphologyEx(snitt, cv2.MORPH_CLOSE, E(11)), flate)
    n, merke, stat, _ = cv2.connectedComponentsWithStats(samlet, connectivity=8)
    behold = np.zeros_like(svart)
    for i in range(1, n):
        if max(stat[i, 2], stat[i, 3]) >= 60 and np.count_nonzero(snitt[merke == i]) >= 660:
            behold[(merke == i) & (snitt == 1)] = 1
    hvitt = cv2.GaussianBlur((1 - svart).astype(np.float32), (0, 0), 34)   # hvor mye hvitt det er i nærheten
    ut = svart.copy()
    for r, fra, til in ((13, 0, .20), (9, .20, .30), (5, .30, .42), (2, .42, 2)):
        ved = ((hvitt >= fra) & (hvitt < til)).astype(np.uint8)
        ut = cv2.bitwise_and(ut, 1 - cv2.dilate(cv2.bitwise_and(behold, ved), E(max(1, round(r * styrke)))))
    ut[(snitt == 1) & (behold == 0)] = 1
    ut = cv2.morphologyEx(ut, cv2.MORPH_CLOSE, E(3))
    n, merke, stat, _ = cv2.connectedComponentsWithStats(ut, connectivity=8)
    for i in range(1, n):
        if stat[i, cv2.CC_STAT_AREA] < 1200:
            ut[merke == i] = 0
    return ut


def svg(svart: np.ndarray, grovt: float) -> str:
    s = SIDE / 1700
    f = lambda p: f"{p.x * s:.1f} {p.y * s:.1f}"
    d = []
    svart = (cv2.GaussianBlur(svart * 255, (0, 0), 2.2) > 127).astype(np.uint8)   # glatter trinnene i kantene
    for kurve in potrace.Bitmap((1 - svart) * 255).trace(turdsize=12, alphamax=0.9, opttolerance=grovt):
        d.append("M" + f(kurve.start_point))
        for x in kurve.segments:
            d.append(f"L{f(x.c)}L{f(x.end_point)}" if x.is_corner else f"C{f(x.c1)} {f(x.c2)} {f(x.end_point)}")
        d.append("Z")
    sti = "".join(d).replace(".0 ", " ").replace(".0L", "L").replace(".0C", "C").replace(".0Z", "Z")
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIDE} {SIDE}"><path fill-rule="evenodd" d="{sti}"/></svg>\n'


if __name__ == "__main__":
    (UT / "liten").mkdir(parents=True, exist_ok=True)
    for fil in sorted(Path(sys.argv[1]).glob("*.png")):
        svart = les(fil)
        stor, sm = svg(svart, 0.6), svg(liten(svart, .35 if fil.stem in TETTE else 1), 1.2)
        (UT / f"{fil.stem}.svg").write_text(stor)
        (UT / "liten" / f"{fil.stem}.svg").write_text(sm)
        print(f"{fil.stem:16}{len(stor) / 1024:6.1f} kB  liten{len(sm) / 1024:6.1f} kB")
    navn = sorted(p.stem for p in UT.glob("*.svg"))
    (ROT / "src/lib/tegn-filer.ts").write_text(
        "// Laget av scripts/tegn/lag_svg.py. Ikke rediger for hånd.\nexport const FILER: readonly string[] = ["
        + ", ".join(f'"{n}"' for n in navn) + "];\n")
