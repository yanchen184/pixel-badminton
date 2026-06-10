#!/usr/bin/env python3
"""為所有非-base 部位產生 up(背面) / side(側面) 朝向 marker sprite。

承 gen_base_directions.py 的側面骨架(SIDE_SPAN)，讓上層部位對齊側身 base。
全部維持 marker 灰階(可調色)，繼承來源 sprite 的灰階明暗。

各 layer 朝向規則：
  hair     up=填滿臉洞的後腦罩(鏡射)；side=沿側頭剖面的側髮罩(瀏海在前緣)
  clothes  up=背面(去領口notch、鏡射)；side=側身上衣(壓窄置中、單肩)
  pants    up=鏡射；side=壓窄置中
  accessory headband up=後腦帶(鏡射)；side=側頭帶
            visor    up=後腦帶(無帽簷)；side=側帽(帽簷朝前 +x)
  racket   up=移到另一側(鏡射，背面握)；side=持拍在前(置中偏前)

輸出 *_up.png / *_side.png；catalog directions 由 wire_directions() 寫回。
"""
import json
import numpy as np
from PIL import Image

P = "/Users/yanchen/workspace/boardgame/pixel-badminton/public/assets/parts"
W, H = 64, 80
CENTER_X = 31

# 側身 base 各列深度區段（與 gen_base_directions.SIDE_SPAN 同步，供上層對齊）
SIDE_SPAN = {
    0:(28,34),1:(26,36),2:(25,37),3:(24,38),4:(23,39),5:(22,40),6:(22,41),7:(21,41),
    8:(21,42),9:(21,42),10:(20,42),11:(20,42),12:(20,42),13:(20,42),14:(20,42),15:(20,42),
    16:(20,42),17:(20,42),18:(20,43),19:(20,43),20:(20,43),21:(20,43),22:(20,42),23:(21,42),
    24:(22,41),25:(24,39),26:(26,38),27:(27,38),28:(27,38),29:(27,38),30:(27,39),31:(27,39),
    32:(27,39),33:(26,40),34:(26,41),35:(25,42),36:(25,42),37:(25,42),38:(25,42),39:(25,43),
    40:(25,43),41:(25,43),42:(25,43),43:(25,43),44:(25,43),45:(25,43),46:(25,43),47:(25,43),
    48:(25,43),49:(26,43),50:(26,43),51:(26,43),52:(26,42),53:(26,42),54:(27,42),55:(27,41),
    56:(28,40),57:(28,40),58:(28,40),59:(28,40),60:(28,40),61:(28,40),62:(28,40),63:(28,40),
    64:(28,40),65:(28,40),66:(29,40),67:(29,40),68:(29,40),69:(28,44),70:(28,45),71:(27,46),
    72:(27,46),73:(27,46),74:(27,46),75:(27,46),
}


def load(name):
    return np.array(Image.open(f"{P}/{name}.png").convert("RGBA"))


def save(arr, name):
    Image.fromarray(arr, "RGBA").save(f"{P}/{name}.png")


def opaque(a):
    return a[:, :, 3] > 0


def mirror(a):
    return a[:, ::-1, :].copy()


def squeeze_to_side(a, ratio_fn):
    """逐列把正面區段最近鄰壓窄到 depth，置中 CENTER_X。給 pants 之類純壓縮件。"""
    out = np.zeros((H, W, 4), np.uint8)
    op = opaque(a)
    for y in range(H):
        xs = np.where(op[y])[0]
        if xs.size == 0:
            continue
        x0, x1 = int(xs.min()), int(xs.max())
        sw = x1 - x0 + 1
        dw = max(1, round(sw * ratio_fn(y)))
        idx = np.clip((np.arange(dw) * sw / dw).astype(int) + x0, x0, x1)
        out[y, CENTER_X - dw // 2: CENTER_X - dw // 2 + dw, :] = a[y, idx, :]
    return out


# ── HAIR ────────────────────────────────────────────────────────────
def hair_up(a):
    """背面後腦罩：把每列的左右緣之間整段填實(蓋掉臉洞)，色用該列既有 hair 像素。"""
    out = mirror(a)  # 對稱髮型鏡射；接著補滿臉洞
    op = opaque(out)
    for y in range(H):
        xs = np.where(op[y])[0]
        if xs.size == 0:
            continue
        lo, hi = int(xs.min()), int(xs.max())
        # 該列代表色：取最靠中間的不透明像素值
        mid_candidates = out[y, lo:hi + 1]
        vis = mid_candidates[mid_candidates[:, 3] > 0]
        fill = vis[len(vis) // 2].copy()
        for x in range(lo, hi + 1):
            if out[y, x, 3] == 0:
                out[y, x] = fill
    return out


def hair_side(a):
    """側髮罩：沿側頭 base 剖面，從髮頂罩到 brow，前緣留作臉、後腦包到底。"""
    op = opaque(a)
    ys = np.where(op.any(1))[0]
    if ys.size == 0:
        return np.zeros((H, W, 4), np.uint8)
    y_top, y_bot = int(ys.min()), int(ys.max())
    # 取整張髮的灰階明暗中位數當側髮底色，頂部稍亮
    vals = a[op][:, 0].astype(int)
    base_grey = int(np.median(vals))
    out = np.zeros((H, W, 4), np.uint8)
    for y in range(y_top, y_bot + 1):
        if y not in SIDE_SPAN:
            continue
        lo, hi = SIDE_SPAN[y]
        # 罩住整個頭頂；越靠頂越亮(±18 漸層)
        depth = (y - y_top) / max(1, y_bot - y_top)
        g = int(np.clip(base_grey + (1 - depth) * 14 - 7, 60, 245))
        for x in range(lo, hi + 1):
            out[y, x] = (g, g, g, 255)
        # 前緣(臉側 = 右/+x) 從 brow 線(y>=16) 起讓出 2px 當臉
        if y >= 16:
            out[y, hi] = (0, 0, 0, 0)
            out[y, hi - 1] = (0, 0, 0, 0)
    return out


# ── CLOTHES (shirt) ─────────────────────────────────────────────────
def shirt_up(a):
    """背面上衣：鏡射 + 抹掉領口 notch(把上緣中央凹口填實)。"""
    out = mirror(a)
    op = opaque(out)
    # 找上衣頂列範圍，填平中央 V 領 notch：每列左右緣間補滿
    ys = np.where(op.any(1))[0]
    if ys.size == 0:
        return out
    y_top = int(ys.min())
    for y in range(y_top, min(y_top + 6, H)):
        xs = np.where(op[y])[0]
        if xs.size == 0:
            continue
        lo, hi = int(xs.min()), int(xs.max())
        vis = out[y, lo:hi + 1]
        vis = vis[vis[:, 3] > 0]
        fill = vis[len(vis) // 2].copy()
        for x in range(lo, hi + 1):
            if out[y, x, 3] == 0:
                out[y, x] = fill
    return out


def shirt_side(a):
    """側身上衣：壓窄置中(深度比軀幹)，對齊側 base 肩/軀幹區。
    壓縮後清掉正面領口 V 凹影(上胸內部黑線)，側身看不到正面領口。"""
    def ratio(y):
        return 0.60 if y <= 55 else 0.62
    out = squeeze_to_side(a, ratio)
    op = opaque(out)
    for y in range(30, 45):  # 上胸領口帶
        xs = np.where(op[y])[0]
        if xs.size == 0:
            continue
        lo, hi = int(xs.min()), int(xs.max())
        for x in range(lo + 1, hi):  # 內部(非剪影邊)
            if out[y, x, 3] and out[y, x, 0] < 30:  # 黑色領口影
                # 用同列最近的 marker(灰~200) 像素填回
                for dx in range(1, 6):
                    for nx in (x + dx, x - dx):
                        if lo <= nx <= hi and out[y, nx, 3] and out[y, nx, 0] >= 60:
                            out[y, x] = out[y, nx]
                            break
                    else:
                        continue
                    break
    return out


# ── PANTS ───────────────────────────────────────────────────────────
def pants_up(a):
    return mirror(a)


def pants_side(a):
    return squeeze_to_side(a, lambda y: 0.74)


# ── ACCESSORY ───────────────────────────────────────────────────────
def headband_up(a):
    """後腦髮帶：鏡射(對稱帶)。"""
    return mirror(a)


def headband_side(a):
    """側頭帶：沿側頭剖面在帶子 y 帶畫一條，前緣讓出臉。"""
    op = opaque(a)
    ys = np.where(op.any(1))[0]
    if ys.size == 0:
        return np.zeros((H, W, 4), np.uint8)
    vals = a[op][:, 0].astype(int)
    g = int(np.median(vals))
    out = np.zeros((H, W, 4), np.uint8)
    for y in range(int(ys.min()), int(ys.max()) + 1):
        if y not in SIDE_SPAN:
            continue
        lo, hi = SIDE_SPAN[y]
        for x in range(lo, hi + 1):
            out[y, x] = (g, g, g, 255)
    return out


def visor_side(a):
    """側遮陽帽：頭帶(沿側頭) + 帽簷朝前(+x)伸出。"""
    op = opaque(a)
    ys = np.where(op.any(1))[0]
    if ys.size == 0:
        return np.zeros((H, W, 4), np.uint8)
    vals = a[op][:, 0].astype(int)
    g = int(np.median(vals))
    out = np.zeros((H, W, 4), np.uint8)
    y0, y1 = int(ys.min()), int(ys.max())
    for y in range(y0, y1 + 1):
        if y not in SIDE_SPAN:
            continue
        lo, hi = SIDE_SPAN[y]
        for x in range(lo, hi + 1):
            out[y, x] = (g, g, g, 255)
    # 帽簷：在帽帶下緣 y1 那條，往前(+x)伸 6px
    if y1 in SIDE_SPAN:
        _, hi = SIDE_SPAN[y1]
        for x in range(hi, min(hi + 6, W)):
            out[y1, x] = (g, g, g, 255)
            if y1 + 1 < H:
                out[y1 + 1, x] = (g, g, g, 255)
    return out


# ── RACKET ──────────────────────────────────────────────────────────
def racket_up(a):
    """背面：握拍手換到另一側 → 鏡射。"""
    return mirror(a)


def racket_side(a):
    """側面持拍在身前(+x)。原拍在 x>40 右側，側身時往中前移、略上提。"""
    out = np.zeros((H, W, 4), np.uint8)
    op = opaque(a)
    ys, xs = np.where(op)
    if ys.size == 0:
        return out
    # 整體左移讓拍靠近身體前緣(x~40)，並保持在畫面內
    dx = -6
    for y, x in zip(ys, xs):
        nx = x + dx
        if 0 <= nx < W:
            out[y, nx] = a[y, x]
    return out


# ── 驅動表 ──────────────────────────────────────────────────────────
JOBS = [
    ("hair_ponytail", hair_up, hair_side),
    ("hair_short", hair_up, hair_side),
    ("hair_bun", hair_up, hair_side),
    ("shirt_blue", shirt_up, shirt_side),
    ("shirt_red", shirt_up, shirt_side),
    ("shirt_green", shirt_up, shirt_side),
    ("pants_grey", pants_up, pants_side),
    ("acc_headband", headband_up, headband_side),
    ("acc_visor", headband_up, visor_side),  # visor 後腦同 headband，側面有帽簷
    ("racket_basic", racket_up, racket_side),
    ("racket_pro", racket_up, racket_side),
]


def wire_directions():
    cat_path = f"{P}/partsCatalog.json"
    cat = json.load(open(cat_path, encoding="utf-8"))
    by_id = {p["id"]: p for p in cat["parts"]}
    for stem, _, _ in JOBS:
        p = by_id.get(stem)
        if not p:
            continue
        p["directions"] = {
            "up": f"parts/{stem}_up.png",
            "side": f"parts/{stem}_side.png",
        }
    json.dump(cat, open(cat_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print(f"  ✓ wired directions for {len(JOBS)} parts into catalog")


def main():
    for stem, up_fn, side_fn in JOBS:
        a = load(stem)
        save(up_fn(a), f"{stem}_up")
        save(side_fn(a), f"{stem}_side")
        print(f"  ✓ {stem}: up + side")
    wire_directions()


if __name__ == "__main__":
    main()
