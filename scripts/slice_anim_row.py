#!/usr/bin/env python3
"""把 Codex 生的「一招多幀」原始圖（1254×1254 magenta 底，每幀一張）切成
runtime 可播的對齊動畫幀 PNG。

跟 process_part.py 的 align 模式差別：**批次一致註冊（consistent registration）**。
process_align 每張獨立縮放到自己的 bbox → 高舉幀(瘦高)跟掃低幀(矮寬)會被縮到不同
比例、腳點也飄 → 播起來人會抖。動畫幀必須共用「同一個全域縮放 + 同一條腳底基線」，
讓角色釘在原地、只有手臂揮動。

做法：
  1. 每張 chroma-key 去 magenta → alpha
  2. 跨所有幀算「全域縮放」：用所有幀 bbox 的聯集高度當基準，縮到 frame 高 × scale
     （所有幀同一比例 → 體型一致）
  3. 每張各自 binarize→quantize，但用全域比例縮放
  4. 垂直：每張的「腳底（最下方不透明列）」對齊 frame 底 - pad（grounded 一致）
     水平：每張的「身體質心 x」對齊 frame 中心（揮拍時手臂外伸不該把整個人推走，
           用『非手臂主體』的質心較穩 → 近似用全圖質心，arms 對稱外伸影響小）
  5. 輸出 <out_dir>/<name>_f{1..N}.png（64×80, RGBA）

用法:
  python3 scripts/slice_anim_row.py \
      --frames public/assets/anim_src/smash_right_f1.png ... f6.png \
      --out public/assets/anim/smash_right \
      --name smash_right --frame 64x80 --colors 20 --chroma FF00FF \
      --scale 0.96 --foot-pad 1
"""
import argparse
import os
import sys
from collections import deque

import numpy as np
from PIL import Image


def chroma_key(im, hex_rgb, tol=60):
    """flood-fill 純色背景成透明（同 process_part._chroma_key）。"""
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    r, g, b = (int(hex_rgb[i:i + 2], 16) for i in (0, 2, 4))
    rgb = arr[:, :, :3].astype(np.int16)
    near = (np.abs(rgb[:, :, 0] - r) <= tol) & \
           (np.abs(rgb[:, :, 1] - g) <= tol) & \
           (np.abs(rgb[:, :, 2] - b) <= tol)
    bg = np.zeros((h, w), dtype=bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not bg[y, x]:
                bg[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not bg[y, x]:
                bg[y, x] = True
                dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True
                dq.append((ny, nx))
    arr[bg, 3] = 0
    fringe = near & (arr[:, :, 3] > 0)
    arr[fringe, 3] = 0
    return arr


def binarize(arr, thresh=128):
    hard = arr[:, :, 3] > thresh
    out = arr.copy()
    out[:, :, 3] = np.where(hard, 255, 0).astype(np.uint8)
    return out, hard


def quantize(rgba_arr, colors):
    im = Image.fromarray(rgba_arr, "RGBA")
    rgb = im.convert("RGB").quantize(colors=colors, method=Image.MAXCOVERAGE).convert("RGB")
    a = rgba_arr[:, :, 3]
    return Image.fromarray(np.dstack([np.array(rgb), a]), "RGBA")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", nargs="+", required=True, help="原始幀圖（依序）")
    ap.add_argument("--out", required=True, help="輸出目錄")
    ap.add_argument("--name", required=True, help="輸出檔名前綴")
    ap.add_argument("--frame", default="64x80")
    ap.add_argument("--colors", type=int, default=20)
    ap.add_argument("--chroma", default="FF00FF")
    ap.add_argument("--chroma-tol", type=int, default=70)
    ap.add_argument("--scale", type=float, default=0.96,
                    help="角色高度佔 frame 高的比例（共用全域）")
    ap.add_argument("--foot-pad", type=int, default=1, help="腳底離 frame 底的列數")
    a = ap.parse_args()
    fw, fh = (int(x) for x in a.frame.lower().split("x"))
    os.makedirs(a.out, exist_ok=True)

    # ── pass 1：去背 + binarize + 量每幀 bbox，算全域縮放 ──
    keyed = []   # (rgba_binarized, hard_mask)
    max_h = 0
    for p in a.frames:
        im = Image.open(p)
        arr = chroma_key(im, a.chroma, a.chroma_tol)
        barr, hard = binarize(arr)
        if not hard.any():
            print(f"  ✗ {p}: 全透明", file=sys.stderr)
            return 1
        ys = np.where(hard.any(axis=1))[0]
        max_h = max(max_h, int(ys.max() - ys.min() + 1))
        keyed.append((barr, hard))

    # 全域縮放：最高那幀縮到 frame 高 × scale，其餘同比例
    ratio = (fh * a.scale) / max_h
    print(f"全域縮放 ratio={ratio:.4f}（最高幀 {max_h}px → {fh*a.scale:.0f}px）")

    # ── pass 2：每幀同比例縮放、腳底+質心對齊、輸出 ──
    n = len(keyed)
    for i, (barr, hard) in enumerate(keyed, 1):
        ys, xs = np.where(hard)
        y0, y1 = int(ys.min()), int(ys.max() + 1)
        x0, x1 = int(xs.min()), int(xs.max() + 1)
        crop = barr[y0:y1, x0:x1]
        ch, cw = crop.shape[:2]
        nw, nh = max(1, round(cw * ratio)), max(1, round(ch * ratio))
        resized = np.array(Image.fromarray(crop, "RGBA").resize((nw, nh), Image.NEAREST))
        q = quantize(resized, a.colors)
        qarr = np.array(q)
        op = qarr[:, :, 3] > 0

        # 質心 x（水平對齊）+ 腳底列（垂直對齊）
        oy, ox = np.where(op)
        cx = float(ox.mean())
        foot_y = int(oy.max())

        canvas = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
        px = int(round(fw / 2 - cx))
        py = int(round((fh - 1 - a.foot_pad) - foot_y))
        canvas.paste(q, (px, py), q)
        dst = os.path.join(a.out, f"{a.name}_f{i}.png")
        canvas.save(dst)
        kept = int((np.array(canvas)[:, :, 3] > 0).sum())
        print(f"  ✓ f{i}/{n} {cw}x{ch}→{nw}x{nh} @({px},{py}) cx={cx:.1f} foot={foot_y} 留{kept}px → {dst}")

    print(f"完成 {n} 幀 → {a.out}/{a.name}_f*.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
