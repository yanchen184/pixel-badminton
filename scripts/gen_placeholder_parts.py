#!/usr/bin/env python3
"""
Generate clean hard-edged 64x80 placeholder part sprites (transparent bg).

These are intentionally flat-color + 1px dark outline so the paper-doll pipeline
(compositor -> sim -> render) runs end-to-end before any hand-drawn / GPT art
exists. Real parts later just overwrite these PNGs at the same paths; the catalog
and code don't change.

Colors here are the "primary" role drawn in a neutral tone; the compositor recolors
at runtime via palette swap, so the source uses a recolor-friendly marker tone.

Run:  python3 scripts/gen_placeholder_parts.py
Out:  public/assets/parts/*.png  +  public/assets/parts/partsCatalog.json
"""
import json
import os
from PIL import Image, ImageDraw

W, H = 64, 80
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "parts")
os.makedirs(OUT_DIR, exist_ok=True)

OUTLINE = (30, 26, 40, 255)
TRANSPARENT = (0, 0, 0, 0)

# The "recolor" tone: a flat mid gray the compositor maps to palette.primary.
# We keep the marker pure so runtime hue-replace is unambiguous.
PRIMARY_MARK = (200, 200, 200, 255)
SECONDARY_MARK = (120, 120, 120, 255)


def new_canvas():
    return Image.new("RGBA", (W, H), TRANSPARENT)


def outline_rect(d, box, fill):
    """Filled rect with a 1px hard dark outline (true pixel look)."""
    x0, y0, x1, y1 = box
    d.rectangle([x0, y0, x1, y1], fill=fill, outline=OUTLINE, width=1)


def save(img, name):
    path = os.path.join(OUT_DIR, name)
    img.save(path)
    return f"parts/{name}"


# ---- base body (chibi torso + legs + head shape) ----
def base_default():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    # head
    outline_rect(d, (22, 8, 42, 28), (240, 201, 160, 255))
    # body
    outline_rect(d, (24, 28, 40, 54), PRIMARY_MARK)
    # legs
    outline_rect(d, (26, 54, 31, 72), (235, 200, 158, 255))
    outline_rect(d, (33, 54, 38, 72), (235, 200, 158, 255))
    # shoes
    outline_rect(d, (25, 70, 32, 75), (245, 245, 245, 255))
    outline_rect(d, (32, 70, 39, 75), (245, 245, 245, 255))
    return img


# ---- shirts (cover torso) ----
def shirt(color_name, mark):
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (23, 27, 41, 55), mark)
    # little collar notch
    d.line([(31, 28), (33, 31)], fill=OUTLINE)
    return img


# ---- hair variants (sit on/around head, upper portion only) ----
def hair_ponytail():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (20, 4, 44, 18), PRIMARY_MARK)      # top
    outline_rect(d, (14, 14, 22, 40), PRIMARY_MARK)     # tail down left
    return img


def hair_short():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (20, 4, 44, 16), PRIMARY_MARK)
    outline_rect(d, (20, 12, 24, 24), PRIMARY_MARK)
    outline_rect(d, (40, 12, 44, 24), PRIMARY_MARK)
    return img


def hair_bun():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (20, 5, 44, 16), PRIMARY_MARK)
    outline_rect(d, (28, 0, 36, 7), PRIMARY_MARK)       # bun on top
    return img


# ---- accessories (headband / visor, small) ----
def acc_headband():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (21, 12, 43, 16), PRIMARY_MARK)
    return img


def acc_visor():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (20, 11, 44, 15), PRIMARY_MARK)
    outline_rect(d, (16, 14, 26, 17), PRIMARY_MARK)     # brim
    return img


def acc_none():
    return new_canvas()  # truly empty accessory slot


# ---- rackets (held to the right of the body) ----
def racket_basic():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (44, 34, 48, 58), (150, 110, 70, 255))  # handle
    d.ellipse([42, 14, 56, 34], outline=OUTLINE, fill=PRIMARY_MARK)  # head
    d.ellipse([45, 17, 53, 31], outline=(90, 90, 90, 255))          # strings ring
    return img


def racket_pro():
    img = new_canvas()
    d = ImageDraw.Draw(img)
    outline_rect(d, (44, 32, 48, 58), (40, 40, 50, 255))
    d.ellipse([40, 10, 58, 34], outline=OUTLINE, fill=PRIMARY_MARK)
    return img


PARTS = [
    ("base", "base_default", "預設身形", base_default, ["primary"], {"primary": "#f0c9a0"}),
    ("clothes", "shirt_blue", "藍上衣", lambda: shirt("blue", PRIMARY_MARK), ["primary"], {"primary": "#2b4fb0"}),
    ("clothes", "shirt_red", "紅上衣", lambda: shirt("red", PRIMARY_MARK), ["primary"], {"primary": "#c23b3b"}),
    ("clothes", "shirt_green", "綠上衣", lambda: shirt("green", PRIMARY_MARK), ["primary"], {"primary": "#2f9e54"}),
    ("hair", "hair_ponytail", "馬尾", hair_ponytail, ["primary"], {"primary": "#5a3a1e"}),
    ("hair", "hair_short", "短髮", hair_short, ["primary"], {"primary": "#2a2a2a"}),
    ("hair", "hair_bun", "包頭", hair_bun, ["primary"], {"primary": "#7a5230"}),
    ("accessory", "acc_none", "無", acc_none, ["primary"], {"primary": "#ffffff"}),
    ("accessory", "acc_headband", "髮帶", acc_headband, ["primary"], {"primary": "#e8503a"}),
    ("accessory", "acc_visor", "遮陽帽", acc_visor, ["primary"], {"primary": "#3aa0e8"}),
    ("racket", "racket_basic", "基本球拍", racket_basic, ["primary"], {"primary": "#d8d8d8"}),
    ("racket", "racket_pro", "專業球拍", racket_pro, ["primary"], {"primary": "#e8c84a"}),
]


def main():
    catalog = {"frame": {"width": W, "height": H}, "parts": []}
    for category, pid, label, fn, roles, default_pal in PARTS:
        asset = save(fn(), f"{pid}.png")
        catalog["parts"].append({
            "id": pid,
            "category": category,
            "label": label,
            "asset": asset,
            "colorRoles": roles,
            "defaultPalette": default_pal,
        })
    cat_path = os.path.join(OUT_DIR, "partsCatalog.json")
    with open(cat_path, "w", encoding="utf-8") as f:
        json.dump(catalog, f, ensure_ascii=False, indent=2)
    print(f"generated {len(PARTS)} parts + catalog at {OUT_DIR}")


if __name__ == "__main__":
    main()
