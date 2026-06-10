#!/usr/bin/env python3
"""從 face_default.png 衍生表情變體（編輯嘴/眼像素）。

face_default 五官位置（實測）：
  左眼 x22-25 y17-25、右眼 x37-40 y17-25
  嘴   y27 x29,33-34 / y29 x30-32（微笑線）
變體：
  face_smile — 嘴往上彎成笑（加 y28 x30-32、移除中性平嘴下緣）
  face_wink  — 右眼閉成一橫線（y21 一列），左眼維持
顏色沿用 face_default 真彩（眼黑/嘴褐），非 marker。
"""
import numpy as np
from PIL import Image

P = "../public/assets/parts"


def load():
    return np.array(Image.open(f"{P}/face_default.png").convert("RGBA"))


def _eye_color(a):
    """取一個眼睛深色像素當「線條色」。"""
    # 左眼瞳 x23 y22 附近
    for y in range(21, 25):
        for x in range(22, 26):
            if a[y, x, 3] > 0:
                return tuple(int(v) for v in a[y, x, :3])
    return (40, 30, 25)


def gen_smile():
    a = load().copy()
    col = _eye_color(a)
    # 笑嘴：y28 x29-33 一條上彎弧，兩端 y27 翹起
    for x in range(29, 34):
        a[28, x] = (*col, 255)
    a[27, 29] = (*col, 255)
    a[27, 33] = (*col, 255)
    # 中性嘴的孤立點 y27 x29/33-34 收成嘴角，y29 那排淡化（保留下唇陰影一格）
    Image.fromarray(a, "RGBA").save(f"{P}/face_smile.png")
    print("  ✓ face_smile 生成（上彎笑嘴）")


def gen_wink():
    a = load().copy()
    col = _eye_color(a)
    # 右眼（x37-40 y17-25）整塊清空，改一條閉眼橫線 y22 x37-40
    a[17:26, 37:41] = (0, 0, 0, 0)
    for x in range(37, 41):
        a[22, x] = (*col, 255)
    Image.fromarray(a, "RGBA").save(f"{P}/face_wink.png")
    print("  ✓ face_wink 生成（右眼眨眼）")


def main():
    gen_smile()
    gen_wink()


if __name__ == "__main__":
    main()
