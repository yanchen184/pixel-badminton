#!/usr/bin/env python3
"""把 base 烘焙臉上的五官（眼/鼻/嘴）抽成獨立 face 部位層。

根因：五官畫死在 base 上 → 不能換表情。
做法：
  1. 在臉內部 zone（避開頭外緣描邊）抓「比膚色暗」的像素 = 五官
  2. face_default.png：把這些像素原位搬到新 canvas（保留原色，非 marker — 眼睛不調色）
  3. base：那些像素改填鄰近膚色 → 乾淨臉
五官顏色保留烘焙真彩（眼黑、嘴紅褐），不轉 marker。

臉內部 zone（避開 y16-25 頭外緣兩側描邊）：x18..44, y17..29。
"""
import numpy as np
from PIL import Image

# 臉內部框（內縮避開頭兩側輪廓描邊 x16-18 / x44-45：那是 base 剪影，不可搬走）
FACE_X = (20, 43)   # 含 20..42
FACE_Y = (17, 30)   # 含
SKIN_FILL = (255, 224, 162)   # base_default 臉膚色
SKIN_FILL_ATH = (205, 158, 113)


def _skin_sample(a, y, x, skin_default):
    """取像素附近的膚色：直接用已知臉膚色常數，穩定。"""
    return skin_default


def extract(base_path, skin_fill):
    a = np.array(Image.open(base_path).convert("RGBA"))
    rgb = a[:, :, :3].astype(int)
    op = a[:, :, 3] > 0
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # 膚色亮度基準（臉中心 skin）
    skin_lum = 0.299 * skin_fill[0] + 0.587 * skin_fill[1] + 0.114 * skin_fill[2]

    zone = np.zeros_like(op)
    zone[FACE_Y[0]:FACE_Y[1], FACE_X[0]:FACE_X[1]] = True
    # 五官 = 臉內 + 不透明 + 明顯比膚色暗（差 > 35：含眼黑/陰影 131，排除膚陰影 166）
    feature = op & zone & (lum < skin_lum - 35)

    face = np.zeros_like(a)
    face[feature] = a[feature]              # 保留真彩五官

    nude = a.copy()
    nude[feature, 0] = skin_fill[0]
    nude[feature, 1] = skin_fill[1]
    nude[feature, 2] = skin_fill[2]
    return Image.fromarray(nude, "RGBA"), Image.fromarray(face, "RGBA"), int(feature.sum())


def main():
    P = "../public/assets/parts"
    nude, face, n = extract(f"{P}/base_default.png", SKIN_FILL)
    nude.save(f"{P}/base_default.png")
    face.save(f"{P}/face_default.png")
    print(f"  ✓ base_default 抽臉 {n}px → face_default.png，base 補膚色")

    na, _, m = extract(f"{P}/base_athletic.png", SKIN_FILL_ATH)
    na.save(f"{P}/base_athletic.png")
    print(f"  ✓ base_athletic 抽臉 {m}px → 補膚色（共用 face_default）")


if __name__ == "__main__":
    main()
