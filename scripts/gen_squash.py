#!/usr/bin/env python3
"""把所有部位的「腿」段垂直壓縮，讓 chibi 從 1:3.1 偏高比例變成 ~1:2 矮胖（對齊
北極星 reference/target.jpg 的 squat chibi）。

為什麼用「壓腿」而不是整張重畫
────────────────────────────────
skeleton.py 是所有 overlay 物理校準的單一真相來源：頭髮壓在 BROW_Y=16、衣領貼
NECK_BOTTOM_Y=32、球拍握把對 HAND_R=(48,49)、臉在 y17-29…全部落在 **y<54**。
腿段（base 的腿 + pants + 部分 shirt 下襬）落在 **y>=SPLIT_Y**，與上述校準點完全
不重疊。因此只要對 y>=SPLIT_Y 的像素做等比垂直壓縮，就能縮短身高、把比例壓成
矮胖，而**不動到任何已校準的 landmark 之間的相對關係**。

壓完腿會在髖以下出現空白（腳上移）。sprite 在場上用 setOrigin(0.5,1)＝底邊中心
對齊球場腳點，所以必須把腳列拉回 frame 底（FOOT_BOTTOM_Y）。做法是：壓腿butt 到
髖線後，算出 **base 部位**的腳列位移量 delta，再對**每個部位套用同一個 delta**
整張下移 → 腳回到底邊、部位之間仍對齊（球拍握把/衣領/頭髮全部一起位移，相對不
變），頭頂上方多出的空白是透明的，無影響。

可重跑、冪等（idempotent）：每次都從 _orig 備份重壓，不會越壓越扁。

吃 64x80 frame 的所有 *.png（含 _up / _side）。
"""
import glob
import os
import shutil
import numpy as np
from PIL import Image

P = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "parts")
ORIG = os.path.join(P, "_orig_preSquash")  # 原圖備份（第一次跑時建立，之後都從這壓）
W, H = 64, 80

# 壓縮帶：把 y>=SPLIT_Y 的腿段（含 shirt 下襬、pants、腿、腳）垂直壓成 SQUASH
# 倍高，**頂端緊貼 SPLIT_Y**（腿從髖部往下掛，不留縫）。整張因此變矮 → squat。
#
# SPLIT_Y 取在「髖線」：base 在 y54-56 收腰（像素數 43→37→33→27），腿真正起點是
# y57。所有校準 landmark 都 <=54（skeleton），故 SPLIT_Y=57 不動到任何校準點，
# 且各部位共用同一 frame → 同一 SPLIT_Y、同一 SQUASH 壓縮 → 部位之間仍對齊。
SPLIT_Y = 57          # 髖線：腿段起點（base 收腰結束、腿開始）
SQUASH = 0.30         # 腿段壓到原高的 30% → 腿極短、head:total≈1:1.97，逼近目標 1:1.83
                      # 註：上半身(髮頂→y56)固定佔 56px=頭高1.75x，是 total 的下限；
                      # 腿再壓也到不了 1:1.83（那需軀幹更短），0.30 是「腿不消失」下的最矮胖。
FOOT_BOTTOM_Y = 79    # 腳底列（skeleton.FOOT_BOTTOM_Y）；壓完整張下移讓腳回到這裡
BASE_FOOT_REF = "base_default.png"  # 用它的腳列算全體共用的下移量


def ensure_backup():
    """第一次跑：把現有 parts 全複製到 _orig_preSquash。之後都從備份壓。"""
    if os.path.isdir(ORIG):
        return
    os.makedirs(ORIG)
    for f in glob.glob(os.path.join(P, "*.png")):
        shutil.copy2(f, os.path.join(ORIG, os.path.basename(f)))
    print(f"  · 建立原圖備份 → {ORIG}")


def squash_legs(arr: np.ndarray) -> np.ndarray:
    """把 y>=SPLIT_Y 的腿段垂直壓縮 SQUASH 倍，**頂端緊貼 SPLIT_Y**往下鋪
    （腿從髖部掛下來，不留縫）。上半身 (y<SPLIT_Y) 原封不動。"""
    out = np.zeros_like(arr)
    out[:SPLIT_Y] = arr[:SPLIT_Y]  # 上半身原封不動

    leg = arr[SPLIT_Y:]            # 腿段原始像素
    leg_h = leg.shape[0]
    new_h = max(1, int(round(leg_h * SQUASH)))
    # 最近鄰垂直縮放（保 pixel-art 硬邊）
    src_rows = (np.arange(new_h) / SQUASH).astype(int)
    src_rows = np.clip(src_rows, 0, leg_h - 1)
    squashed = leg[src_rows]       # (new_h, W, 4)

    # 貼回：頂端緊貼 SPLIT_Y，往下鋪 new_h 列（腿掛在髖部下，整張因此變矮）
    top = SPLIT_Y
    bottom = min(H, top + new_h)
    out[top:bottom] = squashed[: bottom - top]
    return out


def lowest_opaque_row(arr: np.ndarray) -> int:
    """最底一列仍有不透明像素的 y（找不到回 -1）。"""
    rows = np.where(arr[:, :, 3].max(axis=1) > 0)[0]
    return int(rows[-1]) if len(rows) else -1


def shift_down(arr: np.ndarray, dy: int) -> np.ndarray:
    """整張往下位移 dy 列（dy<=0 不動）。底部超出的捨棄、頂部補透明。"""
    if dy <= 0:
        return arr
    out = np.zeros_like(arr)
    out[dy:] = arr[: H - dy]
    return out


def main():
    ensure_backup()

    # 先算全體共用的下移量：base 壓完腿後，腳列從哪裡掉到 FOOT_BOTTOM_Y。
    base = np.array(Image.open(os.path.join(ORIG, BASE_FOOT_REF)).convert("RGBA"))
    base_squashed = squash_legs(base)
    delta = FOOT_BOTTOM_Y - lowest_opaque_row(base_squashed)
    delta = max(0, delta)
    print(f"  · 壓腿後 base 腳列 y={lowest_opaque_row(base_squashed)} → 全體下移 {delta} 列回到 y={FOOT_BOTTOM_Y}")

    n = 0
    for f in sorted(glob.glob(os.path.join(ORIG, "*.png"))):
        name = os.path.basename(f)
        arr = np.array(Image.open(f).convert("RGBA"))
        if arr.shape[:2] != (H, W):
            # 非標準 frame（如 acc_none 透明佔位）直接原樣複製
            shutil.copy2(f, os.path.join(P, name))
            continue
        out = shift_down(squash_legs(arr), delta)
        Image.fromarray(out, "RGBA").save(os.path.join(P, name))
        n += 1
    print(f"壓腿完成：{n} 張 64x80 部位壓成矮胖 (SPLIT_Y={SPLIT_Y}, SQUASH={SQUASH}, 下移={delta})")


if __name__ == "__main__":
    main()
