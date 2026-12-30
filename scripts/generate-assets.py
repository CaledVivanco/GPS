"""Genera iconos PWA de VivaGo a partir de formas vectoriales renderizadas
con supersampling. No usa recursos externos."""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
ICONS = PUBLIC / "icons"
ICONS.mkdir(parents=True, exist_ok=True)


def mix(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def render(size: int, maskable: bool) -> Image.Image:
    scale = 4
    s = size * scale
    image = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    top = (5, 39, 56)
    bottom = (8, 100, 110)
    gradient = Image.new("RGBA", (s, s))
    gp = gradient.load()
    for y in range(s):
        t = y / max(1, s - 1)
        col = mix(top, bottom, t**1.25)
        for x in range(s):
            gp[x, y] = (*col, 255)
    if maskable:
        image.alpha_composite(gradient)
    else:
        mask = Image.new("L", (s, s), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, s - 1, s - 1), radius=round(s * 0.225), fill=255)
        image.paste(gradient, (0, 0), mask)

    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((s * 0.08, -s * 0.1, s * 0.92, s * 0.76), fill=(37, 188, 180, 80))
    glow = glow.filter(ImageFilter.GaussianBlur(s * 0.075))
    image.alpha_composite(Image.composite(glow, Image.new("RGBA", (s, s)), image.getchannel("A")))

    draw = ImageDraw.Draw(image, "RGBA")
    # Halo dorado: sol caribeño.
    sun_center = (s * 0.725, s * 0.265)
    sun_radius = s * 0.071
    draw.ellipse(
        (
            sun_center[0] - sun_radius,
            sun_center[1] - sun_radius,
            sun_center[0] + sun_radius,
            sun_center[1] + sun_radius,
        ),
        fill=(244, 201, 126, 245),
    )
    for i in range(12):
        angle = i * math.pi / 6
        r1 = sun_radius * 1.38
        r2 = sun_radius * (1.78 if i % 2 == 0 else 1.62)
        draw.line(
            (
                sun_center[0] + math.cos(angle) * r1,
                sun_center[1] + math.sin(angle) * r1,
                sun_center[0] + math.cos(angle) * r2,
                sun_center[1] + math.sin(angle) * r2,
            ),
            fill=(244, 201, 126, 180),
            width=max(2, round(s * 0.012)),
        )

    # Ondas turquesa del Caribe.
    for index, (baseline, opacity, width_factor) in enumerate(
        [(0.715, 120, 0.022), (0.765, 170, 0.026), (0.825, 220, 0.032)]
    ):
        points = []
        for x in range(round(s * -0.05), round(s * 1.05), max(2, scale)):
            y = baseline * s + math.sin((x / s) * math.pi * 3.2 + index * 1.05) * s * (0.032 + index * 0.006)
            points.append((x, y))
        draw.line(points, fill=(65, 224, 209, opacity), width=max(3, round(s * width_factor)), joint="curve")

    # Pin de ubicación en blanco arena.
    cx, cy = s * 0.47, s * 0.435
    r = s * 0.205
    shadow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.ellipse((cx - r * 0.95, cy - r * 0.84, cx + r * 1.05, cy + r * 1.0), fill=(0, 20, 30, 115))
    sd.polygon([(cx - r * 0.66, cy + r * 0.48), (cx + r * 0.67, cy + r * 0.54), (cx, cy + r * 1.72)], fill=(0, 20, 30, 115))
    shadow = shadow.filter(ImageFilter.GaussianBlur(s * 0.028))
    image.alpha_composite(shadow)
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(250, 247, 239, 255))
    draw.polygon([(cx - r * 0.71, cy + r * 0.37), (cx + r * 0.71, cy + r * 0.37), (cx, cy + r * 1.62)], fill=(250, 247, 239, 255))
    inner = r * 0.61
    draw.ellipse((cx - inner, cy - inner, cx + inner, cy + inner), fill=(7, 59, 75, 255))
    # V de VivaGo dentro del pin.
    vw = max(4, round(s * 0.032))
    draw.line(
        [(cx - inner * 0.48, cy - inner * 0.27), (cx, cy + inner * 0.36), (cx + inner * 0.5, cy - inner * 0.34)],
        fill=(244, 201, 126, 255),
        width=vw,
        joint="curve",
    )
    return image.resize((size, size), Image.Resampling.LANCZOS)


def save(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)


save(render(192, False), ICONS / "icon-192.png")
save(render(512, False), ICONS / "icon-512.png")
save(render(512, True), ICONS / "icon-maskable-512.png")
save(render(180, True), PUBLIC / "apple-touch-icon.png")
favicon = render(64, False)
favicon.save(PUBLIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
print("Iconos VivaGo generados en public/icons y public/favicon.ico")
