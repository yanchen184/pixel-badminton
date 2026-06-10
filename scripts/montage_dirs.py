#!/usr/bin/env python3
"""把治裝完整角色在 down/up/side(+左鏡射) 四方向合成成 montage，驗四方向美術。

忠實複刻 CharacterCompositor + recolor.ts：marker(200/120±24) 依 palette 換色、
保陰影 delta；LAYER_ORDER 疊層；side 的 left view 由 flipX 得來。
"""
import json
import numpy as np
from PIL import Image

ASSETS = "/Users/yanchen/workspace/boardgame/pixel-badminton/public/assets"
P = f"{ASSETS}/parts"
LAYER_ORDER = ["base", "face", "pants", "clothes", "hair", "accessory", "racket"]
PRIMARY = (200, 200, 200)
SECONDARY = (120, 120, 120)
TOL = 24

cat = json.load(open(f"{P}/partsCatalog.json", encoding="utf-8"))
PARTS = {p["id"]: p for p in cat["parts"]}


def hexrgb(h):
    n = int(h[1:], 16)
    return (n >> 16) & 255, (n >> 8) & 255, n & 255


def near(px, mark):
    return all(abs(int(px[i]) - mark[i]) <= TOL for i in range(3))


def recolor(a, primary, secondary):
    out = a.copy()
    prim = hexrgb(primary) if primary else None
    sec = hexrgb(secondary) if secondary else None
    for y in range(a.shape[0]):
        for x in range(a.shape[1]):
            if a[y, x, 3] == 0:
                continue
            px = a[y, x]
            if prim and near(px, PRIMARY):
                d = int(px[0]) - PRIMARY[0]
                out[y, x, :3] = [np.clip(prim[i] + d, 0, 255) for i in range(3)]
            elif sec and near(px, SECONDARY):
                d = int(px[0]) - SECONDARY[0]
                out[y, x, :3] = [np.clip(sec[i] + d, 0, 255) for i in range(3)]
    return out


def asset_for(pid, direction):
    p = PARTS[pid]
    if direction == "down":
        return p["asset"]
    return p.get("directions", {}).get(direction, p["asset"])


def composite(manifest, direction):
    canvas = Image.new("RGBA", (64, 80), (0, 0, 0, 0))
    for cat_ in LAYER_ORDER:
        if cat_ not in manifest:
            continue
        pid, pal = manifest[cat_]
        a = np.array(Image.open(f"{ASSETS}/{asset_for(pid, direction)}").convert("RGBA"))
        p = PARTS[pid]
        if pal and p.get("colorRoles"):
            a = recolor(a, pal.get("primary"), pal.get("secondary"))
        canvas.alpha_composite(Image.fromarray(a, "RGBA"))
    return canvas


def main():
    manifest = {
        "base": ("base_default", {"primary": "#f0c9a0"}),
        "face": ("face_default", None),
        "pants": ("pants_grey", {"primary": "#555a63"}),
        "clothes": ("shirt_blue", {"primary": "#2b4fb0"}),
        "hair": ("hair_ponytail", {"primary": "#5a3a1e"}),
        "accessory": ("acc_visor", {"primary": "#3aa0e8"}),
        "racket": ("racket_basic", {"primary": "#d8d8d8"}),
    }
    scale = 6
    cw, ch = 64 * scale, 80 * scale
    views = [("down", False, "front"), ("up", False, "back"),
             ("side", False, "right"), ("side", True, "left")]
    m = Image.new("RGBA", (cw * 4 + 50, ch + 20), (40, 40, 60, 255))
    for i, (d, mir, _) in enumerate(views):
        c = composite(manifest, d).resize((cw, ch), Image.NEAREST)
        if mir:
            c = c.transpose(Image.FLIP_LEFT_RIGHT)
        m.alpha_composite(c, (10 + i * (cw + 10), 10))
    out = "/tmp/montage_dirs.png"
    m.convert("RGB").save(out)
    print(f"saved {out}  (front, back, right, left)")


if __name__ == "__main__":
    main()
