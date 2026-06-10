#!/usr/bin/env python3
"""把 ChatGPT 生的高解析「模擬像素」角色圖，後處理成 paper-doll 部位 PNG。

ChatGPT 的 image gen 不是真 pixel grid：邊緣有抗鋸齒、palette 沒鎖死、透明背景帶半透明殘渣。
本腳本把它硬轉成乾淨的低解析部位素材，並做「物理校準」把部位對齊到統一骨架
（scripts/skeleton.py）——不靠 ChatGPT 自己對齊，靠特徵偵測把它喬到對的位置。

兩種模式：
  --mode align  （預設）：縮放 + 水平置中 + 垂直 top/bottom/center。給 base / 衣服 / 配件 / 球拍。
  --mode hair   ：髮型校準。用髮冠區 centroid 對齊頭中心、垂髮裁到脖底、髮冠底壓眉線。

用法:
  python3 scripts/process_part.py <輸入.png> <輸出.png> [--mode align|hair]
      [--frame WxH] [--colors N]
      [--align bottom|center|top] [--scale 0.0-1.0]
      [--target-w PX]   # 指定部位最終寬度（覆寫 scale）
      [--top PX]        # align=top 時，部位頂端貼在 frame 第幾列
"""
import argparse
import sys
from PIL import Image
import numpy as np

import skeleton as SK


def _chroma_key(im, hex_rgb, tol=60):
    """把純色背景（如 Codex image_gen 給的 solid magenta）flood-fill 成透明。

    Codex/ChatGPT 生圖無真 alpha：背景是實心色（prompt 指定 magenta #FF00FF）。
    從四角種子做連通區 flood-fill，只清「連到邊界的背景色」——角色內部萬一有相近色
    （不太可能是洋紅）不會被誤殺。容差 tol 用 max-channel 距離（洋紅抗鋸齒邊也吃掉）。
    回傳已把背景 alpha 清 0 的 RGBA PIL.Image。
    """
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    r, g, b = (int(hex_rgb[i:i + 2], 16) for i in (0, 2, 4))
    rgb = arr[:, :, :3].astype(np.int16)
    near = (np.abs(rgb[:, :, 0] - r) <= tol) & \
           (np.abs(rgb[:, :, 1] - g) <= tol) & \
           (np.abs(rgb[:, :, 2] - b) <= tol)
    # 連通 flood-fill：從四邊界的背景色像素往內擴，只清連到邊界的背景。
    from collections import deque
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
    # 邊緣殘渣：任何仍不透明、但其實是 bg 色抗鋸齒 fringe 的像素一併清掉。
    # 真實角色色不會是純洋紅，故用較寬 band 抓「明顯偏 bg 色」的 fringe 不會誤殺。
    fringe = near & (arr[:, :, 3] > 0)
    arr[fringe, 3] = 0
    return Image.fromarray(arr, "RGBA")


def _binarize_crop(im, alpha_thresh):
    """alpha 閾值二值化去殘渣 + 裁到 bbox。回傳 (cropped_rgba_arr, bbox)。"""
    arr = np.array(im)
    hard = arr[:, :, 3] > alpha_thresh
    if not hard.any():
        return None, None
    arr[:, :, 3] = np.where(hard, 255, 0).astype(np.uint8)
    ys, xs = np.where(hard)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return arr[y0:y1, x0:x1], (x0, y0, x1, y1)


def _quantize(rgba_arr, colors):
    """palette 量化（只量 RGB，alpha 保留二值）。回傳 PIL.Image RGBA。"""
    im = Image.fromarray(rgba_arr, "RGBA")
    rgb = im.convert("RGB").quantize(colors=colors, method=Image.MAXCOVERAGE).convert("RGB")
    a = rgba_arr[:, :, 3]
    return Image.fromarray(np.dstack([np.array(rgb), a]), "RGBA")


# recolor.ts 的 marker：PRIMARY_MARK=(200,200,200)，重著色用 delta=(r-200) 保留陰影。
PRIMARY_MARK = 200


def _to_marker(rgba_arr, colors, band=22, keep_outline=18):
    """把彩色部位轉成「灰階 marker 色階」，讓 compositor recolor 能任意重著色並保留亮暗。
    依每像素亮度，映射到以 PRIMARY_MARK(200) 為中心、±band 的窄帶灰階。
    關鍵：recolor.ts 的 near() 容差 TOLERANCE=24，所有 marker 灰必須落在 200±24 內
    才會被重著色；超出就維持灰、變色不掉色。故 band 預設 22（200±22=178..222 全在容差內）。
    recolor.ts 用 delta=(r-200) 把亮暗差套回目標色，因此窄帶仍保留陰影層次。
    keep_outline：亮度 ≤ 此值的近黑描邊像素「保持原黑」不轉 marker（描邊不該被重著色）。"""
    arr = rgba_arr.astype(np.float32)
    rgb = arr[:, :, :3]
    a = rgba_arr[:, :, 3]
    op = a > 0
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])
    outline = op & (lum <= keep_outline)             # 近黑描邊：原樣保留
    fill = op & ~outline                              # 其餘可調色填充區
    grey = np.full(lum.shape, PRIMARY_MARK, dtype=np.float32)
    if fill.any():
        lo, hi = lum[fill].min(), lum[fill].max()
        rng = max(1.0, hi - lo)
        norm = (lum - lo) / rng                      # 0(暗)..1(亮)
        # 線性映射到 [200-band, 200+band]，全帶落在 recolor 容差內
        gmark = (PRIMARY_MARK - band) + norm * (2 * band)
        grey = np.where(fill, np.clip(gmark, 0, 255), grey)
    g = grey.astype(np.uint8)
    out = np.dstack([g, g, g, a]).astype(np.uint8)
    # 描邊原樣覆蓋回去（保持黑，不進 recolor 容差）
    out[outline] = rgba_arr[outline]
    # 量化壓成 colors 階灰，維持像素塊感
    return _quantize(out, colors)


# ───────────────────────── align 模式（原行為）─────────────────────────
def process_align(src_path, dst_path, frame, colors, align, scale,
                  alpha_thresh, target_w, top, marker=False, chroma=None, chroma_tol=60):
    im = Image.open(src_path).convert("RGBA")
    if chroma:
        im = _chroma_key(im, chroma, chroma_tol)
    cropped, _ = _binarize_crop(im, alpha_thresh)
    if cropped is None:
        print(f"  ✗ {src_path}: 沒有不透明像素", file=sys.stderr)
        return False
    ch, cw = cropped.shape[:2]
    fw, fh = frame
    if target_w is not None:
        ratio = target_w / cw
    else:
        ratio = min(fw * scale / cw, fh * scale / ch)
    nw, nh = max(1, round(cw * ratio)), max(1, round(ch * ratio))
    resized = Image.fromarray(cropped, "RGBA").resize((nw, nh), Image.NEAREST)
    arr = np.array(resized)
    quantized = _to_marker(arr, colors) if marker else _quantize(arr, colors)

    canvas = Image.new("RGBA", frame, (0, 0, 0, 0))
    px = (fw - nw) // 2
    py = fh - nh if align == "bottom" else (top if align == "top" else (fh - nh) // 2)
    canvas.paste(quantized, (px, py), quantized)
    canvas.save(dst_path)
    print(f"  ✓ [align] {src_path} → {dst_path}  {cw}x{ch}→{nw}x{nh} @({px},{py}) {colors}色")
    return True


# ───────────────────────── hair 模式（物理校準）─────────────────────────
def process_hair(src_path, dst_path, frame, colors, alpha_thresh,
                 crown_w=None, crown_rows=16, side_pad=3, clear_face=0,
                 lift=0, marker=False):
    """髮型校準：
       1. 縮放到髮冠寬 ≈ FACE_WIDTH+2（蓋住頭頂兩側）
       2. 用「髮冠區（最寬列上方 crown_rows 列）」的 centroid 對齊 HEAD_CENTER_X
          —— 垂髮（馬尾束）不參與水平對齊，才不會被拉歪
       3. 髮冠最寬列對到約 BROW_Y（瀏海底壓眉線）
       4. 超過 NECK_BOTTOM_Y 的垂髮裁掉（不垂到肩膀以下）
    """
    im = Image.open(src_path).convert("RGBA")
    cropped, _ = _binarize_crop(im, alpha_thresh)
    if cropped is None:
        print(f"  ✗ {src_path}: 沒有不透明像素", file=sys.stderr)
        return False

    # 1. 縮放：髮冠寬對到頭寬（量原圖最寬列當髮冠寬）
    ch, cw = cropped.shape[:2]
    target = crown_w if crown_w is not None else (SK.FACE_WIDTH + 2)
    ratio = target / cw
    nw, nh = max(1, round(cw * ratio)), max(1, round(ch * ratio))
    resized = np.array(Image.fromarray(cropped, "RGBA").resize((nw, nh), Image.NEAREST))
    op = resized[:, :, 3] > 0

    # 2. 找髮冠：最寬列 + 其上方 crown_rows 列當髮冠區（水平對齊只看髮冠，垂髮不參與）
    widths = np.array([(op[y].sum()) for y in range(nh)])
    widest_y = int(widths.argmax())
    crown_y0 = max(0, widest_y - crown_rows)
    crown_y1 = widest_y + 1
    cys, cxs = np.where(op[crown_y0:crown_y1])
    if len(cxs) == 0:
        cxs = np.where(op.any(axis=0))[0]
    crown_cx = cxs.mean()
    hair_top_y = int(np.where(op.any(axis=1))[0].min())  # 髮型頂端列

    # 3/4. 貼進 frame：
    #   水平 — 髮冠 centroid → HEAD_CENTER_X
    #   垂直 — 髮型頂端 → 頭頂上方 1px（HEAD_TOP_Y-1），讓頭髮從頭頂蓋下來不露膚色
    quantized = _to_marker(resized, colors) if marker else _quantize(resized, colors)
    canvas = Image.new("RGBA", frame, (0, 0, 0, 0))
    px = int(round(SK.HEAD_CENTER_X - crown_cx))
    py = int(round((SK.HEAD_TOP_Y - 1) - hair_top_y)) - lift
    canvas.paste(quantized, (px, py), quantized)

    # 垂髮裁切：清掉 y > NECK_BOTTOM_Y 的列
    carr = np.array(canvas)
    carr[SK.NECK_BOTTOM_Y + 1:, :, 3] = 0

    # 側翹髮裁切：臉部高度（眉線以下到脖底）若有像素戳出頭寬範圍，視為翹髮裁掉。
    # 髮冠以上（頭頂區）保留完整輪廓，只在臉側清乾淨，避免一搓翹髮出框/蓋臉。
    half = (SK.FACE_WIDTH // 2) + side_pad
    xL, xR = SK.HEAD_CENTER_X - half, SK.HEAD_CENTER_X + half
    carr[SK.BROW_Y:SK.NECK_BOTTOM_Y + 1, :xL, 3] = 0
    carr[SK.BROW_Y:SK.NECK_BOTTOM_Y + 1, xR + 1:, 3] = 0

    # 臉部淨空：正面視角下，眉線以下的臉中央區不該有頭髮（馬尾垂束在正面是藏在頭後）。
    # 清掉中央臉寬區的髮，鬢角（兩側貼臉）保留 → 臉露出來不被蓋。
    if clear_face:
        fc_half = clear_face
        fxL, fxR = SK.HEAD_CENTER_X - fc_half, SK.HEAD_CENTER_X + fc_half
        carr[SK.BROW_Y + 2:SK.NECK_BOTTOM_Y + 1, fxL:fxR + 1, 3] = 0
    out = Image.fromarray(carr, "RGBA")
    out.save(dst_path)

    kept = (np.array(out)[:, :, 3] > 0).sum()
    print(f"  ✓ [hair] {src_path} → {dst_path}  scaled {nw}x{nh}, "
          f"crown_cx={crown_cx:.1f}→x{SK.HEAD_CENTER_X}, top={hair_top_y}→y{SK.HEAD_TOP_Y-1}, "
          f"px={px} py={py}, 垂髮裁到y{SK.NECK_BOTTOM_Y}, 留{kept}px, {colors}色")
    return True


# ───────────────────────── racket 模式（握把對齊右手）─────────────────────────
def process_racket(src_path, dst_path, frame, colors, alpha_thresh,
                   target_h=38, hand=None):
    """球拍校準：偵測握把末端（最下/最外的木色 grip 像素），對齊右手握點，
    球拍往右上斜出（拍頭在外、grip 在手），避免拍桿穿過手臂/身體。
       1. 縮放到球拍總長 ≈ target_h
       2. 偵測 grip 末端（handle 最遠端）→ 貼到 HAND_R
    """
    hand = hand if hand is not None else SK.HAND_R
    im = Image.open(src_path).convert("RGBA")
    cropped, _ = _binarize_crop(im, alpha_thresh)
    if cropped is None:
        print(f"  ✗ {src_path}: 沒有不透明像素", file=sys.stderr)
        return False
    ch, cw = cropped.shape[:2]
    ratio = target_h / ch
    nw, nh = max(1, round(cw * ratio)), max(1, round(ch * ratio))
    resized = np.array(Image.fromarray(cropped, "RGBA").resize((nw, nh), Image.NEAREST))
    op = resized[:, :, 3] > 0

    # grip 末端：raw 圖 grip 在左下，拍頭在右上 → 末端 = 最下方那列裡最左的像素
    ys, xs = np.where(op)
    grip_y = int(ys.max())
    grip_row_xs = xs[ys == grip_y]
    grip_x = int(grip_row_xs.min())

    quantized = _quantize(resized, colors)
    canvas = Image.new("RGBA", frame, (0, 0, 0, 0))
    px = int(round(hand[0] - grip_x))
    py = int(round(hand[1] - grip_y))
    canvas.paste(quantized, (px, py), quantized)
    canvas.save(dst_path)
    print(f"  ✓ [racket] {src_path} → {dst_path}  scaled {nw}x{nh}, "
          f"grip=({grip_x},{grip_y})→hand{hand}, px={px} py={py}, {colors}色")
    return True


# ───────────────────────── arm 模式（揮拍前臂+球拍 overlay，輸出帶 grip anchor）─────────────────────────
def process_arm(src_path, dst_path, frame, colors, alpha_thresh,
                target_h=46, hand=None, chroma=None, chroma_tol=60, marker=False):
    """揮拍 overlay：一張「前臂 + 握住的球拍」part。

    跟 base/衣服不同：這張 **不** 塞進 64×80 身體 frame（球拍頭會戳出身體框、被裁掉）。
    它是 runtime 獨立旋轉的第二張 sprite，繞肩(SHOULDER_R)轉、把 grip 釘在手(HAND_R)。
    所以這裡輸出「緊裁、全保留」的 part，並把 grip anchor（part 內手腕座標）寫進 sidecar JSON，
    讓 MatchScene 知道 setOrigin 要對哪個點、貼到 HAND_R。

      1. （可選）chroma-key 去純色背景
      2. 縮放到整體高 ≈ target_h（前臂+球拍總長）
      3. 緊裁 bbox 後輸出（不貼進固定 frame）
      4. 偵測 grip anchor = 前臂末端（最下方那列中點）→ 寫 <dst>.json {anchor:[x,y], hand:[..]}
    marker：前臂膚色輸出灰階 marker（未來可跟身體膚色 recolor 同步）；v1 預設關 = 保留真彩。
    """
    import json
    import os
    hand = hand if hand is not None else SK.HAND_R
    im = Image.open(src_path).convert("RGBA")
    if chroma:
        im = _chroma_key(im, chroma, chroma_tol)
    cropped, _ = _binarize_crop(im, alpha_thresh)
    if cropped is None:
        print(f"  ✗ {src_path}: 沒有不透明像素", file=sys.stderr)
        return False
    ch, cw = cropped.shape[:2]
    # 用「最長邊」對齊 target_h，而非高度——揮拍姿勢有橫有直，按高度縮放會讓
    # 水平招(平抽)爆大、垂直招(殺球)縮小。最長邊當「揮拍 reach」才能讓 5 招體型一致。
    ratio = target_h / max(cw, ch)
    nw, nh = max(1, round(cw * ratio)), max(1, round(ch * ratio))
    resized = np.array(Image.fromarray(cropped, "RGBA").resize((nw, nh), Image.NEAREST))
    op = resized[:, :, 3] > 0

    # grip anchor = 握拍的拳頭中心。拳頭是膚色最密的團塊，姿勢無關地代表「手」。
    # 偵測：膚色(暖橘調)像素的 centroid。膚色 = R 高、G 中、B 低且不太暗(排除描邊)。
    rgb = resized[:, :, :3].astype(int)
    skin = op & (rgb[:, :, 0] > 120) & (rgb[:, :, 1] > 70) & (rgb[:, :, 1] < 200) & \
        (rgb[:, :, 2] < 160) & (rgb[:, :, 0] > rgb[:, :, 2] + 25)
    if skin.sum() >= 8:
        sy, sx = np.where(skin)
        anchor_x, anchor_y = int(round(sx.mean())), int(round(sy.mean()))
    else:
        # fallback：最下方那列中點（垂直握把姿勢）
        ys, xs = np.where(op)
        anchor_y = int(ys.max())
        anchor_x = int(round(xs[ys == anchor_y].mean()))

    quantized = _to_marker(resized, colors) if marker else _quantize(resized, colors)
    quantized.save(dst_path)

    sidecar = os.path.splitext(dst_path)[0] + ".json"
    with open(sidecar, "w") as f:
        json.dump({
            "size": [nw, nh],
            "anchor": [anchor_x, anchor_y],   # part 內握點（setOrigin 正規化 = anchor/size）
            "hand": list(hand),               # 該貼到的身體 frame 手座標
        }, f)
    print(f"  ✓ [arm] {src_path} → {dst_path} ({nw}x{nh}), "
          f"grip anchor=({anchor_x},{anchor_y}) → hand{hand}, sidecar={os.path.basename(sidecar)}, {colors}色"
          + (f", chroma#{chroma}" if chroma else ""))
    return True


# ───────── marker-inplace 模式（不動位置，原地轉灰階 marker 讓 recolor 能調色）─────────
def process_marker_inplace(src_path, dst_path, colors):
    """把已校準好位置的 64×80 部位 PNG 原地轉成灰階 marker，位置/裁切完全不動。
    用於 shirt/配件/球拍等之前 baked 真彩、調不動色的部位，保留先前的物理校準成果。"""
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im)
    out = _to_marker(arr, colors)   # 回傳 PIL.Image RGBA
    out.save(dst_path)
    op = arr[:, :, 3] > 0
    print(f"  ✓ [marker-inplace] {src_path} → {dst_path}  {op.sum()}px → marker(200±22), {colors}色")
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--mode", choices=["align", "hair", "racket", "arm", "marker-inplace"], default="align")
    ap.add_argument("--frame", default="64x80")
    ap.add_argument("--colors", type=int, default=16)
    ap.add_argument("--align", choices=["bottom", "center", "top"], default="bottom")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--alpha-thresh", type=int, default=128)
    ap.add_argument("--target-w", type=int, default=None)
    ap.add_argument("--top", type=int, default=0)
    ap.add_argument("--crown-w", type=int, default=None, help="hair: 髮冠目標寬")
    ap.add_argument("--side-pad", type=int, default=3, help="hair: 臉側保留頭寬±half+pad，外側翹髮裁掉")
    ap.add_argument("--clear-face", type=int, default=0,
                    help="hair: 眉線下臉中央±N清空（馬尾正面前垂束/蓋臉的髮清掉），0=關")
    ap.add_argument("--target-h", type=int, default=38, help="racket: 球拍總長目標 px")
    ap.add_argument("--lift", type=int, default=0, help="hair: 整體往上抬 N px（包頭頂髻太低時用）")
    ap.add_argument("--marker", action="store_true",
                    help="hair: 輸出灰階 marker（亮度→PRIMARY_MARK 200），讓 recolor.ts 能調色")
    ap.add_argument("--chroma", default=None,
                    help="去背：先把此純色背景 flood-fill 成透明（如 FF00FF）。給 Codex/ChatGPT 無 alpha 圖用")
    ap.add_argument("--chroma-tol", type=int, default=60, help="chroma-key 每通道容差（含抗鋸齒邊）")
    a = ap.parse_args()
    fw, fh = (int(x) for x in a.frame.lower().split("x"))

    if a.mode == "hair":
        ok = process_hair(a.src, a.dst, (fw, fh), a.colors, a.alpha_thresh,
                          a.crown_w, side_pad=a.side_pad, clear_face=a.clear_face,
                          lift=a.lift, marker=a.marker)
    elif a.mode == "racket":
        ok = process_racket(a.src, a.dst, (fw, fh), a.colors, a.alpha_thresh,
                            target_h=a.target_h)
    elif a.mode == "arm":
        ok = process_arm(a.src, a.dst, (fw, fh), a.colors, a.alpha_thresh,
                         target_h=a.target_h, chroma=a.chroma, chroma_tol=a.chroma_tol,
                         marker=a.marker)
    elif a.mode == "marker-inplace":
        ok = process_marker_inplace(a.src, a.dst, a.colors)
    else:
        ok = process_align(a.src, a.dst, (fw, fh), a.colors, a.align, a.scale,
                           a.alpha_thresh, a.target_w, a.top, marker=a.marker,
                           chroma=a.chroma, chroma_tol=a.chroma_tol)
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
