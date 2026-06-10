#!/usr/bin/env python3
"""
Generate a 3/4 LEFT↔RIGHT badminton arena (開羅-style) as independent layered PNGs
+ manifest. Reference: Bob's target screenshot (memory pixel-badminton-visual-target,
reference/target.jpg) — the net stands VERTICAL in the screen centre and the two
players face off LEFT vs RIGHT.

The court is a TRAPEZOID viewed at a 3/4 angle: the far baseline (drawn on the
LEFT) is short, the near baseline (drawn on the RIGHT) is tall, giving fake depth.
The sim works in a clean rectangular logic space; this art and the runtime renderer
share the SAME projection (see src/game/court/projection.ts — keep the anchor
constants below in sync).

Logic court (cx,cy ∈ [0,1]):
  cx  = position across the net (0=top baseline … 1=bottom baseline) → screen Y
  cy  = far→near (0=far/left … 1=near/right)                         → screen X
The net runs at cy=0.5 → a VERTICAL line at the horizontal screen centre.

Canvas: 1280x720 logic, rendered at 2x = 2560x1440 for crisp downscale.

Run:  python3 scripts/gen_court.py
"""
import json
import os
from PIL import Image, ImageDraw, ImageFont

SCALE = 2
LW, LH = 1280, 720
W, H = LW * SCALE, LH * SCALE
COURT_ID = "main"
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "assets", "courts", COURT_ID)
os.makedirs(OUT_DIR, exist_ok=True)

# ── L↔R trapezoid projection (logic court rect -> screen quad) ────────────
# These anchors MUST match src/game/court/projection.ts DEFAULT_PROJECTION.
# Layout: net vertical in the horizontal screen centre; depth runs UP→DOWN
# (top baseline narrow, bottom baseline wide).
#   cx ∈ [0,1] = baseline→baseline (DEPTH)        → screen Y (top→bottom)
#   cy ∈ [0,1] = across the net (side1→side0)     → screen X (left→right)
TOP_Y = 250      # screen y of the top (far) baseline, cx=0
BOT_Y = 660      # screen y of the bottom (near) baseline, cx=1
FAR_HALF = 230   # half screen-x spread at the top (narrow)
NEAR_HALF = 430  # half screen-x spread at the bottom (wide)
CENTER_X = LW // 2  # horizontal screen centre (the vertical net)


def project(cx: float, cy: float):
    """Logic court (cx,cy in [0,1]) -> screen (x,y) in LOGIC px (pre-scale)."""
    y = TOP_Y + (BOT_Y - TOP_Y) * cx
    half = FAR_HALF + (NEAR_HALF - FAR_HALF) * cx
    x = CENTER_X + (cy - 0.5) * 2 * half
    return x, y


def projS(cx: float, cy: float):
    """Same, scaled to the 2x art canvas."""
    x, y = project(cx, cy)
    return x * SCALE, y * SCALE


def canvas():
    return Image.new("RGBA", (W, H), (0, 0, 0, 0))


def save(img, name):
    img.save(os.path.join(OUT_DIR, name))
    return f"courts/{COURT_ID}/{name}"


def s(v):  # scale helper
    return v * SCALE


# ── backdrop: arena floor + outdoor surround ─────────────────────────────
def backdrop():
    img = Image.new("RGBA", (W, H), (38, 34, 72, 255))  # deep night-blue arena
    d = ImageDraw.Draw(img)
    # very subtle tile bands on the arena floor (kept dark — night mood)
    for i in range(0, LH, 60):
        c = (42, 38, 78) if (i // 60) % 2 == 0 else (34, 30, 66)
        d.rectangle([0, s(i), W, s(i + 60)], fill=c + (255,))
    # top stands strip handled by stands(); left & right outdoor dark-green margins
    d.rectangle([0, s(190), s(70), H], fill=(40, 70, 52, 255))
    d.rectangle([W - s(70), s(190), W, H], fill=(40, 70, 52, 255))
    # leafy trees on the side margins: a brown trunk + a 3-blob layered canopy with
    # a lighter top highlight, so they read as trees (not flat rings) like the target.
    for (tx, ty) in [(35, 250), (35, 430), (35, 610), (1245, 250), (1245, 430), (1245, 610)]:
        # trunk
        d.rectangle([s(tx - 4), s(ty + 10), s(tx + 4), s(ty + 30)], fill=(86, 60, 40, 255))
        # canopy: dark base ring of 3 overlapping blobs (night-dimmed)
        for (ox, oy, rr) in [(-14, 2, 18), (14, 2, 18), (0, -10, 20)]:
            d.ellipse([s(tx + ox - rr), s(ty + oy - rr), s(tx + ox + rr), s(ty + oy + rr)],
                      fill=(34, 62, 44, 255))
        # mid green fill
        d.ellipse([s(tx - 22), s(ty - 22), s(tx + 22), s(ty + 16)], fill=(50, 86, 60, 255))
        # top-left moonlit highlight
        d.ellipse([s(tx - 16), s(ty - 20), s(tx + 6), s(ty - 2)], fill=(70, 110, 78, 255))
    return img


# ── stands: tiered bleacher seating behind the court (upper area) ────────
# Three stepped tiers, each a darker riser + lighter seat-bench lip, so the
# crowd reads as sitting on raked bleachers (like the target), not a flat wall.
STAND_TIERS = [(64, 92), (92, 120), (120, 150)]  # (top, bottom) screen-y per tier


def stands():
    """Brown bleacher seating rows behind the court — like the target's wooden
    stadium seats (warm brown risers + a darker seat-back shadow per row)."""
    img = canvas()
    d = ImageDraw.Draw(img)
    x0, x1 = s(70), W - s(70)
    for i, (ty, by) in enumerate(STAND_TIERS):
        # warm wooden brown seat block, slightly lighter toward the front rows
        seat = (104 + i * 8, 74 + i * 6, 52 + i * 4)
        shade = (78 + i * 6, 54 + i * 4, 38 + i * 3)     # seat-back shadow strip
        gap = (40, 38, 56)                                # dark gap between seat blocks
        d.rectangle([x0, s(ty), x1, s(by)], fill=seat + (255,))
        d.rectangle([x0, s(ty), x1, s(ty + 4)], fill=shade + (255,))        # top shadow lip
        d.rectangle([x0, s(by - 3), x1, s(by)], fill=gap + (255,))          # gap under the row
        # vertical seat dividers so individual chair slots read like the target
        for x in range(80, LW - 80, 22):
            d.rectangle([s(x), s(ty + 3), s(x) + s(1), s(by - 4)], fill=shade + (255,))
    return img


# ── crowd: rows of tiny chibi spectators sitting in the stands ────────────
def _spectator(d, cx, cy, sk, hr, sh, cap):
    """Draw one ~14px-tall chibi spectator at (cx,cy) top-left, in LOGIC px.
    Big round head + small body, optional cap — reads as a real little person
    (Kairo crowd), not a blurred blob. cap=None → bare hair."""
    def px(x, y, w, h, col):
        d.rectangle([s(cx + x), s(cy + y), s(cx + x + w), s(cy + y + h)], fill=col + (255,))
    # body / shoulders (sitting, so just a shirt block)
    px(1, 9, 12, 7, sh)
    px(2, 15, 3, 2, sk)            # tiny hands on lap
    px(9, 15, 3, 2, sk)
    # head (big, round-ish)
    px(2, 1, 10, 9, sk)
    px(1, 3, 1, 5, sk); px(12, 3, 1, 5, sk)   # round the head sides
    # eyes
    px(4, 5, 2, 2, (40, 30, 28))
    px(8, 5, 2, 2, (40, 30, 28))
    # hair / cap on top
    if cap is not None:
        px(1, 0, 12, 3, cap)      # cap crown
        px(2, 3, 11, 1, cap)      # brim
        hi = tuple(min(255, c + 40) for c in cap)
        px(1, 0, 12, 1, hi)       # cap highlight
    else:
        px(2, 0, 10, 4, hr)       # hair cap
        px(1, 2, 1, 3, hr); px(12, 2, 1, 3, hr)


def crowd():
    img = canvas()
    d = ImageDraw.Draw(img)
    skin = [(232, 188, 150), (210, 158, 118), (180, 138, 104), (238, 200, 168)]
    hair = [(58, 42, 34), (38, 38, 46), (122, 88, 56), (188, 190, 198), (96, 62, 40)]
    shirt = [(182, 72, 82), (70, 112, 182), (92, 152, 102), (204, 172, 72),
             (152, 92, 162), (210, 138, 96), (96, 168, 178)]
    caps = [None, None, (200, 80, 80), (70, 120, 190), (230, 230, 230), None, (90, 160, 110)]
    # one row of spectators seated ON each bleacher tier, packed tighter so the
    # stands look full; alternate rows offset so back rows peek between fronts.
    for r, (ty, by) in enumerate(STAND_TIERS):
        seat_y = by - 20  # sit so the body fills the seat block, head above the lip
        offset = (r % 2) * 11
        for i, x in enumerate(range(80 + offset, LW - 84, 22)):
            j = i + r * 5
            _spectator(d, x, seat_y,
                       skin[j % len(skin)], hair[(j * 2) % len(hair)],
                       shirt[j % len(shirt)], caps[(j * 3) % len(caps)])
    return img


# ── banners: PIXEL CUP / BADMINTON / SPORTS title strip ──────────────────
def _banner_font(px):
    """Bold TTF at pixel height `px`, binarized (no anti-alias) for a crisp
    pixel-ish read that matches the Kairo bitmap banners. Falls back to PIL's
    default bitmap font when no system TTF is available (cross-platform safety)."""
    for path in (
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ):
        try:
            return ImageFont.truetype(path, px)
        except Exception:
            continue
    return ImageFont.load_default()


def banners():
    img = canvas()
    d = ImageDraw.Draw(img)
    d.fontmode = "1"  # binarized glyphs → clean pixel edges, no grey AA fringe
    y0, y1 = s(150), s(186)
    font = _banner_font(s(20))
    segs = [
        (70, 250, (108, 70, 170), "SPORTS"),
        (250, 560, (40, 90, 170), "PIXEL CUP"),
        (720, 1030, (180, 70, 80), "BADMINTON"),
        (1030, 1210, (60, 140, 90), "SPORTS"),
    ]
    for (x0, x1, col, label) in segs:
        d.rectangle([s(x0), y0, s(x1), y1], fill=col + (255,))
        d.rectangle([s(x0), y0, s(x1), y0 + s(3)], fill=tuple(min(255, c + 40) for c in col) + (255,))
        # Centre the label in the segment using real glyph metrics.
        bbox = d.textbbox((0, 0), label, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        cx = (s(x0) + s(x1)) // 2
        cy = (y0 + y1) // 2
        tx = cx - tw // 2 - bbox[0]
        ty = cy - th // 2 - bbox[1]
        d.text((tx + s(1), ty + s(1)), label, font=font, fill=(0, 0, 0, 90))  # drop shadow
        d.text((tx, ty), label, font=font, fill=(248, 248, 248, 255))
    return img


# ── floor: the green trapezoid court plane (L↔R halves) ──────────────────
def floor():
    img = canvas()
    d = ImageDraw.Draw(img)
    # Clean deep-green court plane like the Kairo target — NO fake mown stripes.
    # Just two flat halves split at the net (cy=0.5): the far half a touch deeper,
    # the near half a touch lighter, for subtle depth. The white court lines (drawn
    # in court_lines on top) provide all the texture the target shows.
    far = [projS(0, 0.0), projS(1, 0.0), projS(1, 0.5), projS(0, 0.5)]
    near = [projS(0, 0.5), projS(1, 0.5), projS(1, 1.0), projS(0, 1.0)]
    d.polygon(far, fill=(44, 104, 70, 255))   # far half — deeper green
    d.polygon(near, fill=(52, 118, 80, 255))  # near half — slightly lighter
    return img


# ── court_lines: boundary + service + center on the trapezoid ────────────
def court_lines():
    img = canvas()
    d = ImageDraw.Draw(img)
    line = (240, 240, 240, 255)
    lw = max(2, int(s(2)))

    def pline(a, b, fill=line, width=lw):
        d.line([projS(*a), projS(*b)], fill=fill, width=width)

    # outer boundary (the trapezoid edges)
    pline((0, 0), (1, 0)); pline((1, 0), (1, 1))
    pline((1, 1), (0, 1)); pline((0, 1), (0, 0))
    # center net line (vertical on screen, at cy=0.5)
    pline((0, 0.5), (1, 0.5))
    # singles side lines (inset from the top/bottom baselines)
    pline((0.08, 0), (0.08, 1), fill=(240, 240, 240, 200))
    pline((0.92, 0), (0.92, 1), fill=(240, 240, 240, 200))
    # short service lines (each side of the net)
    pline((0, 0.34), (1, 0.34), fill=(240, 240, 240, 200))
    pline((0, 0.66), (1, 0.66), fill=(240, 240, 240, 200))
    # center service line on each half (only away from the net)
    pline((0.5, 0), (0.5, 0.34), fill=(240, 240, 240, 180))
    pline((0.5, 0.66), (0.5, 1), fill=(240, 240, 240, 180))
    return img


# ── net: vertical center net + blue posts + umpire chair ─────────────────
def net():
    img = canvas()
    d = ImageDraw.Draw(img)
    # The net runs along cy=0.5 (the vertical screen centre line), from the top
    # baseline (cx=0) down to the bottom baseline (cx=1). It stands net_h px tall
    # on screen, lifted upward from the floor line.
    top_x, top_y = projS(0, 0.5)
    bot_x, bot_y = projS(1, 0.5)
    net_h = s(34)  # slimmer, lower net to match the target's thin mesh
    # net mesh: a thin vertical band along the cy=0.5 floor line, lifted by net_h.
    mesh = [(top_x, top_y - net_h), (bot_x, bot_y - net_h), (bot_x, bot_y), (top_x, top_y)]
    d.polygon(mesh, fill=(225, 228, 236, 70))
    # mesh strings (vertical), denser toward the bottom (near)
    steps = 48
    for i in range(steps + 1):
        t = i / steps
        mx = top_x + (bot_x - top_x) * t
        my = top_y + (bot_y - top_y) * t
        d.line([(mx, my - net_h), (mx, my)], fill=(210, 214, 224, 90), width=1)
    # white tape along the top edge of the net
    d.line([(top_x, top_y - net_h), (bot_x, bot_y - net_h)], fill=(248, 248, 248, 255), width=s(3))
    # slim blue posts at both ends (top baseline + bottom baseline)
    for (px, py) in ((top_x, top_y), (bot_x, bot_y)):
        d.rectangle([px - s(2), py - net_h - s(4), px + s(2), py], fill=(60, 110, 200, 255))
        d.rectangle([px - s(4), py, px + s(4), py + s(6)], fill=(40, 80, 160, 255))  # base
    # umpire chair just above the TOP post (behind the far court, like the target)
    ux, uy = top_x, top_y - net_h
    d.rectangle([ux - s(9), uy - s(30), ux + s(9), uy + s(4)], fill=(70, 80, 120, 255))
    d.rectangle([ux - s(14), uy - s(38), ux + s(14), uy - s(24)], fill=(90, 100, 150, 255))  # seat
    return img


# ── scoreboard bg (minimal; HUD draws live numbers) ──────────────────────
def scoreboard_bg():
    img = canvas()
    d = ImageDraw.Draw(img)
    d.rectangle([W // 2 - s(70), s(8), W // 2 + s(70), s(54)],
                fill=(18, 20, 32, 235), outline=(110, 120, 150, 255), width=s(2))
    return img


LAYERS = [
    ("backdrop", backdrop, 0, True),
    ("stands", stands, 1, True),
    ("crowd", crowd, 2, True),
    ("banners", banners, 3, True),
    ("floor", floor, 4, True),
    ("court_lines", court_lines, 5, True),
    ("net", net, 7, True),        # z 6 = players (between lines and net front)
    ("scoreboard", scoreboard_bg, 8, True),
]


def main():
    manifest = {
        "courtId": COURT_ID,
        "scale": SCALE,
        "logic": {"width": LW, "height": LH},
        "playerZ": 6,
        # Field names kept for schema compat; reinterpreted for L↔R (see projection.ts).
        "projection": {
            "farY": TOP_Y, "nearY": BOT_Y,
            "farHalf": FAR_HALF, "nearHalf": NEAR_HALF, "centerX": CENTER_X,
        },
        "layers": [],
    }
    for name, fn, z, enabled in LAYERS:
        asset = save(fn(), f"{name}.png")
        manifest["layers"].append({"name": name, "asset": asset, "z": z, "enabled": enabled})
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"generated L<->R court '{COURT_ID}' with {len(LAYERS)} layers")


if __name__ == "__main__":
    main()
