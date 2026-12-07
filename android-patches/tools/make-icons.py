#!/usr/bin/env python3
"""
Generates the StreamMask launcher icons (shield + visor) and the PWA icons.

Outputs:
  android-patches/res/mipmap-<density>/ic_launcher.png
  android-patches/res/mipmap-<density>/ic_launcher_round.png
  android-patches/res/mipmap-<density>/ic_launcher_foreground.png
  www/icon-192.png, www/icon-512.png

Usage: python3 android-patches/tools/make-icons.py   (requires Pillow)
"""

import math
import os

from PIL import Image, ImageDraw, ImageFilter

CYAN = (56, 189, 248, 255)
DARK = (9, 9, 11, 255)

HERE = os.path.dirname(os.path.abspath(__file__))
PATCHES = os.path.dirname(HERE)
ROOT = os.path.dirname(PATCHES)

DENSITIES = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def _bezier(p0, p1, p2, steps):
    pts = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        pts.append(
            (
                u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
                u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
            )
        )
    return pts


def mask_icon(size, width_ratio=0.72):
    """Cyan AI-mask badge: a shield-shaped face with dark eye slots and a mouth."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    w = size * width_ratio
    h = w * 1.18
    cx = size / 2
    top = (size - h) / 2
    mid = top + h * 0.52
    bottom = top + h

    left = cx - w / 2
    right = cx + w / 2

    points = [(left, top + h * 0.08)]
    steps = max(20, size // 3)
    # slight dome across the top
    points += _bezier((left, top + h * 0.08), (cx, top - h * 0.06), (right, top + h * 0.08), steps)
    points.append((right, mid))
    # tapered bottom
    points += _bezier((right, mid), (right - w * 0.14, bottom - h * 0.02), (cx, bottom), steps)
    points += _bezier((cx, bottom), (left + w * 0.14, bottom - h * 0.02), (left, mid), steps)[1:]
    points.append((left, top + h * 0.08))

    draw.polygon(points, fill=CYAN)

    # Eye slots
    eye_w = w * 0.23
    eye_h = h * 0.115
    eye_y = top + h * 0.30
    gap = w * 0.055
    r = eye_h / 2
    draw.rounded_rectangle([cx - gap - eye_w, eye_y, cx - gap, eye_y + eye_h], radius=r, fill=DARK)
    draw.rounded_rectangle([cx + gap, eye_y, cx + gap + eye_w, eye_y + eye_h], radius=r, fill=DARK)

    # Mouth
    mouth_w = w * 0.30
    mouth_h = max(2, h * 0.055)
    mouth_y = top + h * 0.58
    draw.rounded_rectangle(
        [cx - mouth_w / 2, mouth_y, cx + mouth_w / 2, mouth_y + mouth_h],
        radius=mouth_h / 2,
        fill=DARK,
    )
    return img


def icon(size, background=True, round_bg=False, width_ratio=0.72):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if background:
        draw = ImageDraw.Draw(img)
        inset = 0
        if round_bg:
            draw.ellipse([inset, inset, size - 1 - inset, size - 1 - inset], fill=DARK)
        else:
            draw.rounded_rectangle(
                [inset, inset, size - 1 - inset, size - 1 - inset],
                radius=int(size * 0.225),
                fill=DARK,
            )
    badge = mask_icon(size, width_ratio)
    if background:
        glow = badge.filter(ImageFilter.GaussianBlur(max(2, size * 0.045)))
        img = Image.alpha_composite(img, glow)
    return Image.alpha_composite(img, badge)


def main():
    for density, factor in DENSITIES.items():
        out_dir = os.path.join(PATCHES, "res", f"mipmap-{density}")
        os.makedirs(out_dir, exist_ok=True)

        legacy = int(48 * factor)
        foreground = int(108 * factor)

        icon(legacy).save(os.path.join(out_dir, "ic_launcher.png"))
        icon(legacy, round_bg=True, width_ratio=0.70).save(
            os.path.join(out_dir, "ic_launcher_round.png")
        )
        # Adaptive foreground: transparent, content inside the 66/108 safe zone.
        icon(foreground, background=False, width_ratio=0.50).save(
            os.path.join(out_dir, "ic_launcher_foreground.png")
        )

    www = os.path.join(ROOT, "www")
    os.makedirs(www, exist_ok=True)
    icon(512).save(os.path.join(www, "icon-512.png"))
    icon(192).save(os.path.join(www, "icon-192.png"))

    print("Icons written to android-patches/res/mipmap-* and www/")


if __name__ == "__main__":
    main()
