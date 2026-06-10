#!/usr/bin/env python3
"""程式生成乾淨的 pixel-art 配件（marker 可調色），取代醜的占位方塊。

配件貼在頭上，依 base_default 頭部輪廓走，不超出頭寬。
輸出皆為 marker：填色像素灰階 200±band（recolor 可調），描邊近黑保留。

  acc_headband — 額前細髮帶（y14-16 三列），順頭弧，前緣一條深色描邊
  acc_visor    — 遮陽帽：額帶(y10-13) + 前突帽簷(y14-16 往下前伸)，帽簷有陰影層次

座標系 64x80，HEAD_CENTER_X=31。頭部各列 x 範圍見 scripts/skeleton.py 實測。
"""
import numpy as np
from PIL import Image

# base_default 頭部各列 x[min,max]（實測）
HEAD_SPAN = {
    4: (20, 42), 5: (19, 44), 6: (18, 45), 7: (18, 45), 8: (18, 45),
    9: (17, 46), 10: (16, 46), 11: (16, 46), 12: (16, 46), 13: (16, 46),
    14: (16, 46), 15: (16, 46), 16: (16, 46), 17: (16, 46),
    18: (15, 47), 19: (14, 48),
}
PRIMARY_MARK = 200
OUTLINE = (28, 22, 18, 255)   # 近黑前緣描邊（保留不被 recolor）


def _mark(lum_lo, lum_hi, t):
    """t in [0,1] → marker grey 灰階，t=0 最暗、t=1 最亮。band 22 內。"""
    band = 22
    g = int(round((PRIMARY_MARK - band) + t * (2 * band)))
    return (g, g, g, 255)


def _inset(y, left_pad, right_pad):
    """取得某列頭弧 x 範圍並左右內縮。"""
    lo, hi = HEAD_SPAN[y]
    return lo + left_pad, hi - right_pad


def gen_headband():
    """額前細髮帶：y14-16 三列，貼頭弧，中段亮、上下緣稍暗，前下緣黑描邊。"""
    img = np.zeros((80, 64, 4), dtype=np.uint8)
    rows = {14: 0.55, 15: 1.0, 16: 0.7}  # 中列最亮，立體感
    for y, t in rows.items():
        lo, hi = _inset(y, 1, 1)
        for x in range(lo, hi + 1):
            img[y, x] = _mark(0, 0, t)
    # 底緣(y16)整條壓黑描邊，讓髮帶下緣清楚
    lo, hi = _inset(16, 1, 1)
    for x in range(lo, hi + 1):
        img[17, x] = OUTLINE
    return Image.fromarray(img, "RGBA")


def gen_visor():
    """遮陽帽：額帶 y10-13（貼頭弧）+ 前突帽簷 y14-16（往前下伸、比頭略寬）。"""
    img = np.zeros((80, 64, 4), dtype=np.uint8)
    # 額帶：y10-13，上暗下亮的圓筒感
    band_rows = {10: 0.45, 11: 0.75, 12: 0.95, 13: 0.85}
    for y, t in band_rows.items():
        lo, hi = _inset(y, 1, 1)
        for x in range(lo, hi + 1):
            img[y, x] = _mark(0, 0, t)
    # 帽簷：y14-16，比頭略寬 2px（遮陽往前伸），下列漸窄+變暗形成弧
    brim = {14: (2, 0.6), 15: (1, 0.45), 16: (-2, 0.3)}  # (額外外擴, 亮度)
    cx = 31
    for y, (grow, t) in brim.items():
        lo, hi = HEAD_SPAN[14]
        lo -= grow
        hi += grow
        for x in range(lo, hi + 1):
            img[y, x] = _mark(0, 0, t)
    # 帽簷前緣(y16)黑描邊收邊
    lo, hi = HEAD_SPAN[14]
    lo += 2; hi -= 2
    for x in range(lo, hi + 1):
        img[17, x] = OUTLINE
    return Image.fromarray(img, "RGBA")


def main():
    P = "../public/assets/parts"
    gen_headband().save(f"{P}/acc_headband.png")
    print("  ✓ acc_headband 生成（額前細髮帶 marker）")
    gen_visor().save(f"{P}/acc_visor.png")
    print("  ✓ acc_visor 生成（遮陽帽 marker）")


if __name__ == "__main__":
    main()
