"""Generate the original lacquer seal. Requires Pillow (PNG rasterization only)."""
from pathlib import Path

from PIL import Image, ImageDraw

OUTPUT = Path(__file__).resolve().parents[1] / "public" / "icons"
OUTPUT.mkdir(parents=True, exist_ok=True)

# Shared 64-unit geometry for the vector and both antialiased raster sizes.
RECTS = [
    (0, 0, 64, 64, 0, "#16120c"),
    (4, 4, 60, 60, 12, "#bd8e47"),
    (6, 6, 58, 58, 10, "#482719"),
    (8, 8, 56, 56, 8, "#251811"),
    (10, 10, 54, 54, 6, "#7f5832"),
    (11, 11, 53, 53, 5, "#301b14"),
]
POLYGONS = [
    ("#835531", [(12, 46), (24, 39), (40, 39), (52, 46), (52, 50), (12, 50)]),
    ("#b4813e", [(13, 35), (20, 35), (20, 30), (25, 30), (25, 45), (13, 45)]),
    ("#b4813e", [(51, 35), (44, 35), (44, 30), (39, 30), (39, 45), (51, 45)]),
    ("#e0ad62", [(21, 33), (21, 27), (26, 27), (26, 31), (29, 31), (29, 27),
                 (35, 27), (35, 31), (38, 31), (38, 27), (43, 27), (43, 33),
                 (40, 35), (40, 47), (35, 47), (35, 40), (32, 37), (29, 40),
                 (29, 47), (24, 47), (24, 35)]),
    ("#d49a50", [(29, 24), (27, 20), (32, 14), (33, 19), (36, 17), (37, 22), (34, 25)]),
    ("#fae1a1", [(31, 24), (31, 21), (34, 19), (34, 23), (33, 25)]),
]

svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">']
for x, y, right, bottom, radius, color in RECTS:
    svg.append(f'  <rect x="{x}" y="{y}" width="{right-x}" height="{bottom-y}" rx="{radius}" fill="{color}"/>')
for color, points in POLYGONS:
    vertices = " ".join(f"{x},{y}" for x, y in points)
    svg.append(f'  <polygon points="{vertices}" fill="{color}"/>')
(OUTPUT / "favicon.svg").write_bytes(("\n".join([*svg, "</svg>"]) + "\n").encode("utf-8"))

for size in (192, 512):
    scale = size * 4 // 64
    image = Image.new("RGB", (size * 4, size * 4))
    draw = ImageDraw.Draw(image)
    for x, y, right, bottom, radius, color in RECTS:
        draw.rounded_rectangle((x * scale, y * scale, right * scale - 1, bottom * scale - 1),
                               radius * scale, fill=color)
    for color, points in POLYGONS:
        draw.polygon([(x * scale, y * scale) for x, y in points], fill=color)
    image.resize((size, size), Image.Resampling.LANCZOS).save(OUTPUT / f"icon-{size}.png", optimize=True)
