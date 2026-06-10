#!/usr/bin/env python3
"""把「側面 (side)」朝向從『站樁垂手』改成『揮拍預備』pose。

北極星 reference/target.jpg：場上 chibi 永遠側身、球拍高舉斜向網子。
原本 gen_base_directions.py 的 side 是手臂垂在身前 (SIDE_ARM y38-55)，看起來像正面
站樁；本腳本只改「跟揮拍有關」的三類 side 素材，其餘 side（頭髮/臉/褲/配件）不動：

  1. base_*_side.png   — 後手臂由肩 (y34) 斜舉到高舉的手 (~y14, 前伸到 x46)
  2. racket_*_side.png — 握把對到高舉的手，拍面再往上前方延伸（高過頭）
  3. shirt_*_side.png  — 袖子跟著斜舉，補上原本垂手留下的空洞（保留 recolor marker）

座標朝向：面朝畫面右側 (+x 為臉前方/網子方向)；render 端 right view 由 flipX 共用。
chibi 在場上只有 ~24px 高，揮拍「讀感」主要來自球拍高舉 + 手臂斜角，故不追求像素級
袖子貼合，只求剪影對。

依賴既有 *_side.png（gen_base_directions 先跑）取膚色/marker 來源，原地覆寫。
"""
import sys
import numpy as np
from PIL import Image

P = "../public/assets/parts"
W, H = 64, 80

# 與 gen_base_directions 一致的膚色（覆寫 base 用）
SKIN = {"base_default": (255, 224, 162), "base_athletic": (205, 158, 113)}
OUTLINE = (0, 0, 0, 255)
SHADOW = (156, 124, 95, 255)

# shirt recolor marker：灰階主色（200±22）。沿用既有 shirt_side 取樣，不自訂顏色。


def load(stem):
    return np.array(Image.open(f"{P}/{stem}.png").convert("RGBA"))


def save(stem, arr):
    Image.fromarray(arr, "RGBA").save(f"{P}/{stem}.png")


# ── 揮拍手臂骨架 ───────────────────────────────────────────────
# 既有 racket_side 已是「握把低 (y47) → 拍面高 (y12) 斜舉」的揮拍拍。球拍不動，
# 只把後手臂從肩 (y34) 斜向前下方接到握把 (HAND≈grip)，形成「手握低、拍高舉」的
# 揮拍預備姿勢（與站樁垂手的差異：手臂往 +x 前伸而非垂直下垂）。
SHOULDER = (32, 35)   # 肩關節（軀幹前上緣）
HAND = (43, 46)       # 握拍的手（對到既有 racket_side 握把 ~(43,47)）
ARM_HALF = 2          # 手臂半寬（粗 ~5px）


def arm_pixels():
    """沿肩→手連線畫出有厚度的手臂；回傳 {(x,y)} 集合（含內部填色）。"""
    (x0, y0), (x1, y1) = SHOULDER, HAND
    pts = set()
    steps = max(abs(x1 - x0), abs(y1 - y0)) * 2
    for i in range(steps + 1):
        t = i / steps
        cx = x0 + (x1 - x0) * t
        cy = y0 + (y1 - y0) * t
        for dx in range(-ARM_HALF, ARM_HALF + 1):
            for dy in range(-ARM_HALF, ARM_HALF + 1):
                if dx * dx + dy * dy <= ARM_HALF * ARM_HALF + 1:
                    pts.add((int(round(cx)) + dx, int(round(cy)) + dy))
    return pts


def outline_inplace(arr):
    """對 alpha>0 的像素做 1px 黑外框（與 gen_base_directions 同規則）。"""
    solid = arr[:, :, 3] > 0
    for y in range(H):
        for x in range(W):
            if not solid[y, x]:
                continue
            if (x == 0 or not solid[y, x - 1] or x == W - 1 or not solid[y, x + 1]
                    or y == 0 or not solid[y - 1, x] or y == H - 1 or not solid[y + 1, x]):
                arr[y, x] = OUTLINE


def remove_old_arm(arr):
    """清掉舊的垂手（gen_base_directions SIDE_ARM y38-55, x40-44 的垂直外凸柱）。
    只清軀幹前緣 x>=40 的外凸柱，保留軀幹本體（x<=39）。新斜臂再覆上。"""
    for y in range(36, 57):
        for x in range(40, 47):
            arr[y, x] = (0, 0, 0, 0)


def make_base_swing(stem):
    arr = load(f"{stem}_side")        # 站樁 side 當底（含頭/軀幹/腿/腳）
    skin = (*SKIN[stem], 255)
    remove_old_arm(arr)
    # 重畫斜舉手臂（覆在軀幹前上方）
    for (x, y) in arm_pixels():
        if 0 <= x < W and 0 <= y < H:
            arr[y, x] = skin
    # 手臂後緣（靠身側）打一道陰影增加立體
    for (x, y) in arm_pixels():
        if 0 <= x < W and 0 <= y < H and (x - 1, y) not in arm_pixels():
            arr[y, x] = SHADOW
    outline_inplace(arr)
    save(f"{stem}_side", arr)
    return int((arr[:, :, 3] > 0).sum())


# 球拍不動：既有 racket_*_side 已是「握把低、拍面高舉」的揮拍拍，新斜臂接到其握把即可。


# ── 衣服袖子：補一條短袖蓋住上臂段（保留 marker，避免裸臂飄浮）─────
def make_shirt_sleeve(stem):
    arr = load(f"{stem}_side")
    ys, xs = np.where(arr[:, :, 3] > 0)
    if len(xs) == 0:
        return 0
    # 取軀幹中段 marker 像素當袖色，確保 recolor 一致。
    sample = None
    for x in range(int(xs.min()), int(xs.max()) + 1):
        if arr[46, x, 3] > 0:
            sample = tuple(int(v) for v in arr[46, x])
            break
    if sample is None:
        sample = (200, 200, 200, 255)
    # 沿肩→上臂前段（y35→~y41，前伸到 x40）鋪短袖；前臂(往握把那段)露膚。
    (x0, y0), (x1, y1) = SHOULDER, (40, 41)
    steps = max(abs(x1 - x0), abs(y1 - y0)) * 2
    for i in range(steps + 1):
        t = i / steps
        cx = int(round(x0 + (x1 - x0) * t))
        cy = int(round(y0 + (y1 - y0) * t))
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                if dx * dx + dy * dy <= 5:
                    px, py = cx + dx, cy + dy
                    if 0 <= px < W and 0 <= py < H:
                        arr[py, px] = sample
    save(f"{stem}_side", arr)
    return int((arr[:, :, 3] > 0).sum())


def main():
    print("揮拍 pose：base + racket + shirt 的 side 改寫")
    for stem in ("base_default", "base_athletic"):
        try:
            px = make_base_swing(stem)
            print(f"  ✓ {stem}_side 揮拍手臂 {px}px")
        except FileNotFoundError:
            print(f"  - {stem}_side 不存在，先跑 gen_base_directions.py")
    print("  · racket_side 不動（既有已是揮拍拍，斜臂接到其握把）")
    for stem in ("shirt_blue", "shirt_green", "shirt_red"):
        try:
            px = make_shirt_sleeve(stem)
            print(f"  ✓ {stem}_side 斜袖 {px}px")
        except FileNotFoundError:
            print(f"  - {stem}_side 不存在，略過")


if __name__ == "__main__":
    sys.exit(main())
