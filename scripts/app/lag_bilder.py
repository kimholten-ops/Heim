# Lager bildene telefonen trenger: oppstartsbilder til iPhone, varselikon til Android og src/lib/oppstart.ts.
# Kjør fra repoet: python3 scripts/app/lag_bilder.py   (krever Pillow og playwright)
import re
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
import io

FORM = re.search(r' d="([^"]+)"', Path("public/logo.svg").read_text()).group(1)
ROSE = lambda farge: f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="23 23 354 354" width="100%" height="100%"><path fill="{farge}" d="{FORM}"/></svg>'
# Bredde, høyde og tetthet for iPhone-skjermene, i CSS-piksler
SKJERMER = [(440, 956, 3), (430, 932, 3), (428, 926, 3), (420, 912, 3), (414, 896, 3), (414, 896, 2), (402, 874, 3), (393, 852, 3), (390, 844, 3), (375, 812, 3), (375, 667, 2)]

with sync_playwright() as p:
    nettleser = p.chromium.launch()
    linjer = []
    for b, h, t in SKJERMER:
        side = nettleser.new_page(viewport={"width": b, "height": h}, device_scale_factor=t)
        side.set_content(f'<body style="margin:0;height:100vh;display:grid;place-items:center;background:#fffaf1"><div style="width:112px;height:112px">{ROSE("#2e1f18")}</div>')
        bilde = Image.open(io.BytesIO(side.screenshot())).convert("RGB").quantize(16)
        navn = f"{b * t}x{h * t}.png"
        bilde.save(f"public/oppstart/{navn}", optimize=True)
        linjer.append(f'  {{ url: "/oppstart/{navn}", media: "(device-width: {b}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {t}) and (orientation: portrait)" }},')
        side.close()
    side = nettleser.new_page(viewport={"width": 96, "height": 96})
    side.set_content(f'<body style="margin:0;padding:8px;width:80px;height:80px;background:transparent">{ROSE("#fff")}')
    side.screenshot(path="public/varsel-96.png", omit_background=True)
    nettleser.close()

Path("src/lib/oppstart.ts").write_text("// Laget av scripts/app/lag_bilder.py. iPhone viser bildet mens Heim starter fra hjemskjermen.\nexport const OPPSTART = [\n" + "\n".join(linjer) + "\n];\n")
