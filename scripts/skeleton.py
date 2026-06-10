#!/usr/bin/env python3
"""角色骨架基準點 — 所有部位物理校準的單一真相來源。

從 base_default.png 實測得來（scripts/measure_base.py 可重新量）。
正面 (down) 朝向的骨架。4 方向擴充時，每個朝向各有一組常數。

座標系：64x80 frame，原點左上，y 往下。
"""

# ── 正面 (down) 骨架特徵點 ──────────────────────────────
FRAME = (64, 80)

# 頭部：y0 頂、y0-17 主體、臉最寬在 y19-24
HEAD_TOP_Y = 0
HEAD_CENTER_X = 31          # 頭水平中心（頭髮/帽子對齊這條）
BROW_Y = 16                 # 眉線／瀏海底（頭髮底緣壓在這附近）
FACE_WIDTH = 31             # 頭主體寬（頭髮冠寬度參考）

# 脖子：y31-32 最窄（w=18）
NECK_BOTTOM_Y = 32          # 脖子底＝衣領頂該貼的列
NECK_WIDTH = 18

# 肩：y33 起放寬，y50-53 最寬 w=44
SHOULDER_TOP_Y = 33         # 衣領頂
SHOULDER_WIDEST_Y = 51

# 手：右手在 x46-53 / y44-53；左手對稱 x10-17
HAND_R = (48, 49)           # 右手握點（球拍 grip 末端對齊這）
HAND_L = (16, 49)

# ── 揮拍手臂鏈 pivot（side facing；left 鏡像）─────────────
# 揮拍 overlay sprite 繞 SHOULDER_R 旋轉，把 grip 釘在 HAND_R。
# 單段 rig：只動「肩→腕→拍」這條鏈；ELBOW_R 保留給未來雙段（暫不獨立轉肘）。
SHOULDER_R = (40, 35)       # 右肩：揮拍 sprite 的旋轉 pivot（身體 64×80 frame 內座標）
ELBOW_R = (45, 42)          # 右肘（參考；單段 rig 未用）

# 腳底
FOOT_BOTTOM_Y = 79
