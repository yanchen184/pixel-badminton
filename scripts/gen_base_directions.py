#!/usr/bin/env python3
"""為 base 身形產生「背面 (up)」與「側面 (side)」朝向素材。

設計原則（與專案一致）：程式生成、繼承正面 sprite 的真實調色與陰影，不憑空畫。
骨架見 scripts/skeleton.py；四方向擴充本來就規畫成「每朝向一組常數」。

down（正面）= 既有 base_*.png，不動。
up  （背面）= 正面 silhouette 水平鏡射。chibi 身形左右對稱，背面剪影與正面相同；
              臉是獨立 layer，base 本身已無臉，所以鏡射即得有效背面身體。
side（側面）= 由正面逐列壓窄成「深度」剖面（depth ≈ width * DEPTH_RATIO），
              保留每列的膚色/陰影/描邊取樣，單側手腳前移感由壓窄+置中達成。

輸出：
  base_default_up.png   base_default_side.png
  base_athletic_up.png  base_athletic_side.png
catalog 的 directions map 由 wire 步驟另外加。
"""
import sys
import numpy as np
from PIL import Image

P = "../public/assets/parts"
W, H = 64, 80
CENTER_X = 31  # 與 skeleton.HEAD_CENTER_X 一致

# 側面：身體深度相對正面寬度的比例。chibi 側身比正面窄，但頭仍偏圓。
# 逐區帶給不同比例：頭近圓(0.85)、軀幹中(0.62)、腳掌側面較長(往前 0.9)。
def depth_ratio(y: int) -> float:
    if y <= 25:          # 頭
        return 0.86
    if y <= 32:          # 脖
        return 0.66
    if y <= 55:          # 軀幹/肩
        return 0.60
    if y <= 68:          # 腿
        return 0.74
    return 0.95          # 腳掌（側面腳板朝前，較長）


def load(path):
    return np.array(Image.open(path).convert("RGBA"))


# 背面後腦的「素膚」填色：base 軀幹膚色（正面臉部高光/凹點要抹平）。
SKIN = {"base_default": (255, 224, 162), "base_athletic": (205, 158, 113)}
# 頭部內部區（不含描邊輪廓）— 背面後腦在這框內一律填平膚色。
HEAD_BOX = (8, 25, 19, 45)  # y0,y1,x0,x1（含）


def make_up(front: np.ndarray, stem: str) -> np.ndarray:
    """背面 = 正面水平鏡射 + 後腦抹平。

    對稱身形剪影不變；但正面臉部的高光(255,253,184)、凹點(黑/暗膚)鏡射過去
    會變成「後腦上有臉的殘影」。後腦是光滑的，把 HEAD_BOX 內、非輪廓描邊的
    像素一律填回素膚色。輪廓黑(沿剪影邊緣)保留。
    """
    up = front[:, ::-1, :].copy()
    skin = SKIN[stem]
    y0, y1, x0, x1 = HEAD_BOX
    op = up[:, :, 3] > 0
    for y in range(y0, y1 + 1):
        xs = np.where(op[y])[0]
        if xs.size == 0:
            continue
        lo, hi = int(xs.min()), int(xs.max())
        for x in range(max(x0, lo + 1), min(x1, hi - 1) + 1):  # 內縮 1px 保輪廓
            if up[y, x, 3] == 0:
                continue
            up[y, x, 0], up[y, x, 1], up[y, x, 2] = skin
    return up


# ── 側面 chibi 剖面：手繪逐列 [x_left, x_right] 半身寬 + 鼻凸 ──────────
# 朝向：面朝畫面右側（+x 為臉前方）。左/右 view 由 render 端 flipX 共用此圖。
# 座標對齊 skeleton：頭 y0-25、脖 y31-32、肩 y33 起、軀幹至 y55、腿 y56-79。
# 每列 (y): (left, right) 是該列實心區段；鼻在頭前緣 y19-22 多凸 1px。
SIDE_SPAN = {
    # 頭：圓，比正面窄、偏前。中心約 x31，半徑漸開。
    0: (28, 34), 1: (26, 36), 2: (25, 37), 3: (24, 38),
    4: (23, 39), 5: (22, 40), 6: (22, 41), 7: (21, 41),
    8: (21, 42), 9: (21, 42), 10: (20, 42), 11: (20, 42),
    12: (20, 42), 13: (20, 42), 14: (20, 42), 15: (20, 42),
    16: (20, 42), 17: (20, 42), 18: (20, 43), 19: (20, 43),
    20: (20, 43), 21: (20, 43), 22: (20, 42), 23: (21, 42),
    24: (22, 41), 25: (24, 39),
    # 脖
    26: (26, 38), 27: (27, 38), 28: (27, 38), 29: (27, 38),
    30: (27, 39), 31: (27, 39), 32: (27, 39),
    # 肩→軀幹（側身：背在後 x27、胸腹在前漸凸到 x42）
    33: (26, 40), 34: (26, 41), 35: (25, 42), 36: (25, 42),
    37: (25, 42), 38: (25, 42), 39: (25, 43), 40: (25, 43),
    41: (25, 43), 42: (25, 43), 43: (25, 43), 44: (25, 43),
    45: (25, 43), 46: (25, 43), 47: (25, 43), 48: (25, 43),
    49: (26, 43), 50: (26, 43), 51: (26, 43), 52: (26, 42),
    53: (26, 42), 54: (27, 42), 55: (27, 41),
    # 腿（單腿側影，略前傾）
    56: (28, 40), 57: (28, 40), 58: (28, 40), 59: (28, 40),
    60: (28, 40), 61: (28, 40), 62: (28, 40), 63: (28, 40),
    64: (28, 40), 65: (28, 40), 66: (29, 40), 67: (29, 40),
    68: (29, 40),
    # 腳掌（側面腳板朝前 +x 伸長）
    69: (28, 44), 70: (28, 45), 71: (27, 46), 72: (27, 46),
    73: (27, 46), 74: (27, 46), 75: (27, 46),
}
# 手臂：側身單臂垂在身前，覆在軀幹前緣。 (y範圍, x左, x右)
SIDE_ARM = (38, 55, 40, 44)   # y38-55, x40-44
SIDE_HAND = (52, 56, 39, 44)  # 手在臂下方略寬
# 腳鞋帶（深色鞋）：y69-75
SHOE_Y = (69, 75)
SHOE_COL = (40, 38, 44, 255)
OUTLINE = (0, 0, 0, 255)
SHADOW = (156, 124, 95, 255)


def make_side(front: np.ndarray, stem: str) -> np.ndarray:
    """手繪 chibi 側面剖面。繼承 stem 膚色，前緣亮、後緣(背側)上陰影，黑描邊。"""
    out = np.zeros((H, W, 4), dtype=np.uint8)
    skin = (*SKIN[stem], 255)

    def put(x, y, col):
        if 0 <= x < W and 0 <= y < H:
            out[y, x] = col

    # 1. 填實身體 + 描邊
    for y, (lo, hi) in SIDE_SPAN.items():
        for x in range(lo, hi + 1):
            put(x, y, skin)
        # 背側(後緣 = 左) 加一道陰影柱
        put(lo, y, SHADOW)
        if y <= 25:  # 頭頂後緣多一格陰影更圓
            put(lo + 1, y, SHADOW) if y >= 6 else None

    # 2. 鼻凸：頭前緣 y19-22 往 +x 凸 1px
    for y in range(19, 23):
        hi = SIDE_SPAN[y][1]
        put(hi + 1, y, skin)

    # 3. 手臂 + 手（覆在軀幹前緣）
    ay0, ay1, ax0, ax1 = SIDE_ARM
    for y in range(ay0, ay1 + 1):
        for x in range(ax0, ax1 + 1):
            put(x, y, skin)
        put(ax1, y, SHADOW)  # 臂前緣陰影分界
    hy0, hy1, hx0, hx1 = SIDE_HAND
    for y in range(hy0, hy1 + 1):
        for x in range(hx0, hx1 + 1):
            put(x, y, skin)

    # 4. 鞋（蓋住腳掌膚色）
    sy0, sy1 = SHOE_Y
    for y in range(sy0, sy1 + 1):
        lo, hi = SIDE_SPAN[y]
        for x in range(lo, hi + 1):
            put(x, y, SHOE_COL)

    # 5. 描邊：對最終 alpha 做 1px 外框（凡實心像素、其上下左右有透明者→黑）
    solid = out[:, :, 3] > 0
    outlined = out.copy()
    for y in range(H):
        for x in range(W):
            if not solid[y, x]:
                continue
            edge = (
                x == 0 or not solid[y, x - 1] or
                x == W - 1 or not solid[y, x + 1] or
                y == 0 or not solid[y - 1, x] or
                y == H - 1 or not solid[y + 1, x]
            )
            if edge:
                outlined[y, x] = OUTLINE
    return outlined


def process(stem: str):
    front = load(f"{P}/{stem}.png")
    up = make_up(front, stem)
    side = make_side(front, stem)
    Image.fromarray(up, "RGBA").save(f"{P}/{stem}_up.png")
    Image.fromarray(side, "RGBA").save(f"{P}/{stem}_side.png")
    up_px = int((up[:, :, 3] > 0).sum())
    side_px = int((side[:, :, 3] > 0).sum())
    print(f"  ✓ {stem}: up {up_px}px, side {side_px}px")


def main():
    for stem in ("base_default", "base_athletic"):
        try:
            process(stem)
        except FileNotFoundError:
            print(f"  - {stem} 不存在，略過")


if __name__ == "__main__":
    sys.exit(main())
