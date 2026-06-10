#!/usr/bin/env python3
"""把 base_default.png / base_athletic.png 上「畫死的背心+短褲」剝成裸體（膚色），
並把短褲抽出成獨立可換 marker pants 部位。

根因：base 自帶衣褲 → 疊 shirt 部位時領口雙層、且褲子不可換。
做法：
  1. 依顏色在 y39..62 區帶內抓出背心(灰211/陰影100)、短褲(灰170)像素
  2. base：那些像素改填「最近的膚色」→ 裸體
  3. pants：把短褲像素位置原樣搬到新 canvas，轉 marker(可調色)，存成 pants_*.png
描邊(黑)保留不動。
"""
import sys
import numpy as np
from PIL import Image

SKIN_TORSO = (255, 224, 162)   # base 軀幹膚色
SKIN_LEG = (255, 224, 162)     # base 腿膚色（同色）
ZONE = (34, 63)                # 衣物 y 帶（含背心領口肩帶 y34-38）


def _near(rgb, c, t=18):
    return ((np.abs(rgb[:, :, 0] - c[0]) <= t) &
            (np.abs(rgb[:, :, 1] - c[1]) <= t) &
            (np.abs(rgb[:, :, 2] - c[2]) <= t))


def _is_grey(rgb, vmin, vmax, sat=22):
    """灰布料：R≈G≈B（去彩度 sat 內）且亮度在 [vmin,vmax]。膚色偏暖(R>G>B)會被排除。"""
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    achroma = (mx - mn) <= sat
    val = (r + g + b) / 3.0
    return achroma & (val >= vmin) & (val <= vmax)


def _to_marker(rgb_region, op_mask, band=22):
    """把一塊區域的衣物像素轉成 marker 灰階（200±band），其餘透明。"""
    lum = (0.299 * rgb_region[:, :, 0] + 0.587 * rgb_region[:, :, 1] +
           0.114 * rgb_region[:, :, 2])
    out = np.zeros((*op_mask.shape, 4), dtype=np.uint8)
    if op_mask.any():
        lo, hi = lum[op_mask].min(), lum[op_mask].max()
        rng = max(1.0, hi - lo)
        norm = (lum - lo) / rng
        grey = (200 - band) + norm * (2 * band)
        grey = np.clip(grey, 0, 255).astype(np.uint8)
        out[op_mask, 0] = grey[op_mask]
        out[op_mask, 1] = grey[op_mask]
        out[op_mask, 2] = grey[op_mask]
        out[op_mask, 3] = 255
    return out


def strip_one(base_path, skin_torso, skin_leg):
    a = np.array(Image.open(base_path).convert("RGBA"))
    rgb = a[:, :, :3].astype(int)
    op = a[:, :, 3] > 0
    zone = np.zeros_like(op)
    zone[ZONE[0]:ZONE[1], :] = True

    # 背心：灰布料 亮度 130-220（含 211 主色、189/144 陰影）；領口暗影 100 系也算
    vest = op & zone & (_is_grey(rgb, 130, 225) | _near(rgb, (100, 99, 95), 22))
    # 短褲：灰布料 亮度 130-200，限在腿部 y 帶（避免和背心重疊誤判）
    shorts = op & zone & _is_grey(rgb, 130, 205)
    # 背心/短褲按 y 分界：y<54 算背心，y>=54 算短褲
    split = np.zeros_like(op)
    split[54:, :] = True
    shorts = shorts & split
    vest = vest & ~split

    # 1. base 剝衣：背心→軀幹膚色，短褲→腿膚色
    nude = a.copy()
    nude[vest, 0], nude[vest, 1], nude[vest, 2] = skin_torso
    nude[shorts, 0], nude[shorts, 1], nude[shorts, 2] = skin_leg

    return nude, vest, shorts, a


def main():
    P = "../public/assets/parts"
    # base_default
    nude, vest, shorts, orig = strip_one(f"{P}/base_default.png", SKIN_TORSO, SKIN_LEG)
    Image.fromarray(nude, "RGBA").save(f"{P}/base_default.png")
    print(f"  ✓ base_default 剝衣：背心{vest.sum()}px+短褲{shorts.sum()}px → 膚色")

    # 抽短褲 → 獨立 marker pants（用 default 的短褲形狀當灰短褲）
    pants = _to_marker(orig[:, :, :3].astype(float), shorts)
    Image.fromarray(pants, "RGBA").save(f"{P}/pants_grey.png")
    print(f"  ✓ pants_grey 抽出：{shorts.sum()}px marker")

    # base_athletic（精瘦身形）同樣剝衣（若它也自帶衣褲）
    try:
        na, va, sa, _ = strip_one(f"{P}/base_athletic.png", (205, 158, 113), (205, 158, 113))
        Image.fromarray(na, "RGBA").save(f"{P}/base_athletic.png")
        print(f"  ✓ base_athletic 剝衣：背心{va.sum()}px+短褲{sa.sum()}px → 膚色")
    except FileNotFoundError:
        print("  - base_athletic 不存在，略過")


if __name__ == "__main__":
    sys.exit(main())
