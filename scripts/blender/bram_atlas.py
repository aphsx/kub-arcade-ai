"""Paints the atlas of Bram (new traced head on the Warrior's outfit). Used by build_bram.py.

    python scripts/blender/bram_atlas.py <out-dir>

The face and hair follow docs/concepts/characters/berserker-head.webp; the outfit swatches are the Warrior's.
"""
import random
import sys

try:
    from PIL import Image, ImageDraw, ImageFilter
    from warrior_atlas import COLORS as OUTFIT
except ImportError:  # Blender's Python only reads the layout constants
    Image = ImageDraw = ImageFilter = None
    OUTFIT = {}

SIZE, FACE, SWATCH = 1024, 640, 64
FACE_X0, FACE_Y0, FACE_PX = 109.0, 128.0, 126.0  # window of the head picture shown in the face square
HAIR = (640, 0, 1024, 640)  # left half: v = height on the head; right half: warm tips, v = distance from the tip
COLORS = {**OUTFIT, 'skin': ((255, 199, 169), 0, .75), 'skin_dark': ((230, 152, 122), 0, .8), 'hair_in': ((58, 42, 40), 0, .8)}


def bez(pts, n=40):
    """Catmull-Rom through the points."""
    out = []
    p = [pts[0]] + list(pts) + [pts[-1]]
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n
            out.append(tuple(.5 * (2 * p[i][a] + (p[i + 1][a] - p[i - 1][a]) * t + (2 * p[i - 1][a] - 5 * p[i][a] + 4 * p[i + 1][a] - p[i + 2][a]) * t * t
                             + (3 * p[i][a] - p[i - 1][a] - 3 * p[i + 1][a] + p[i + 2][a]) * t ** 3) for a in range(len(pts[0]))))
    return out + [tuple(pts[-1])]


def paint_face():
    """Drawn in px of the head picture (front centre x=172)."""
    ss = 3
    k = FACE * ss / FACE_PX
    n = FACE * ss
    skin = COLORS['skin'][0]
    img = Image.new('RGB', (n, n), skin)
    Q = lambda pts: [((x - FACE_X0) * k, (y - FACE_Y0) * k) for x, y in pts]
    MID = 172

    def layer(draw_fn, color, blur=0.0, alpha=1.0, clip=None):
        m = Image.new('L', (n, n), 0)
        draw_fn(ImageDraw.Draw(m))
        if blur:
            m = m.filter(ImageFilter.GaussianBlur(blur * k))
        if alpha < 1:
            m = m.point(lambda v: int(v * alpha))
        if clip is not None:
            m = Image.composite(m, Image.new('L', (n, n), 0), clip)
        img.paste(Image.new('RGB', (n, n), color), (0, 0), m)

    def ell(cx, cy, rx, ry):
        return lambda d: d.ellipse(Q([(cx - rx, cy - ry)])[0] + Q([(cx + rx, cy + ry)])[0], fill=255)

    def poly(pts):
        return lambda d: d.polygon(Q(pts), fill=255)

    def stroke(pts):
        """Tapered brush stroke: (x, y, width) points."""
        def f(d):
            for x, y, w in bez(pts, 60):
                (cx, cy), r = Q([(x, y)])[0], w * k / 2
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
        return f

    dark, line = (42, 28, 27), (150, 96, 72)
    layer(ell(MID, 158, 62, 16), (234, 152, 122), 6, .45)  # shade under the fringe
    for s in (-1, 1):
        layer(ell(MID + s * 60, 222, 9, 30), (234, 150, 120), 6, .45)
    for s in (-1, 1):
        layer(ell(MID + s * 36, 213, 11, 6), (248, 150, 126), 5, .45)
    # nose and mouth stay as quiet as in the picture
    layer(stroke([(168.6, 212.4, .5), (170.2, 215.4, 1.4), (172.8, 217.2, 1.8), (175.2, 215.2, .6)]), (214, 152, 118), .4, .7)
    layer(stroke([(162, 231.4, .5), (166, 230.3, 1.4), (170.6, 230.2, .8)]), (120, 78, 64), .15, .9)
    layer(stroke([(174, 230.2, .8), (179, 230.5, 1.4), (184, 231.6, .5)]), (120, 78, 64), .15, .9)
    layer(ell(MID, 236.6, 6, 1.0), (222, 160, 122), 1.0, .5)
    # the old scar on his right cheek
    layer(poly(bez([(147, 205.6), (139.5, 210.4), (133.6, 216), (130, 222), (134.8, 231), (137.4, 222.6), (141, 214.6), (147, 205.6)])), (210, 156, 122), .3, .9)
    layer(stroke([(146, 206.4, .3), (138.8, 211.6, 1.0), (133.6, 217, 1.0), (130.4, 222, .4)]), (166, 112, 84), .2, .7)

    for s in (-1, 1):
        X = lambda x: MID + s * (x - MID)  # drawn for the image-right eye, mirrored for the other
        white = bez([(X(x), y) for x, y in [(191.6, 189), (195, 183), (201, 179), (209, 177.6), (217, 180), (223.4, 187), (221.6, 193.4), (216, 198.6), (207, 201), (198.6, 199.4), (193.6, 195), (191.6, 189)]])
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (206, 146, 112), 1.0, .4)
        layer(poly(white), (250, 246, 242), .12)
        cx = X(204.6)
        layer(ell(cx, 188.4, 10.2, 13.6), dark, .1, 1, mask)
        layer(ell(cx, 188.4, 9.2, 12.6), (122, 62, 34), .1, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, 188.4, 9.2, 12.6)(ImageDraw.Draw(iris))
        layer(ell(cx, 199, 10, 9), (206, 122, 44), 2.0, 1, iris)
        layer(ell(cx, 201, 7, 5.6), (240, 176, 84), 1.4, .95, iris)
        layer(ell(cx, 188.6, 4.2, 6.2), (50, 26, 20), .4, 1, iris)
        layer(ell(cx, 176.5, 13, 7.5), (66, 34, 26), 1.6, .95, iris)
        layer(stroke([(X(192), 187, 2), (X(200), 180.6, 3.4), (X(209), 179, 3.6), (X(217), 182, 3.4), (X(223), 188, 1.8)]), (150, 116, 112), .8, .5, mask)
        # upper lash, heavy towards the outer corner
        layer(stroke([(X(190.6), 189.6, .6), (X(193.4), 184, 1.8), (X(199.6), 178.8, 2.8), (X(208), 176.6, 3.2), (X(216), 178.6, 3.5), (X(222), 183, 3.5), (X(226), 187.4, 1.4)]), dark, .08)
        layer(stroke([(X(223.6), 185.6, 2.6), (X(223.2), 190, 1.4), (X(221.6), 194, .4)]), dark, .08)
        layer(stroke([(X(198), 200.6, .3), (X(205), 201.8, .9), (X(212), 200.4, .3)]), line, .15, .8)
        layer(stroke([(X(196), 177, .4), (X(203), 173.8, .9), (X(211), 173, .9), (X(218), 174.8, .3)]), (204, 144, 108), .25, .85)
        # slanted brow, blunt at the nose side
        layer(poly(bez([(X(184), 178.8), (X(187.4), 173.4), (X(196), 168.8), (X(206), 164.4), (X(220), 161.6), (X(208.6), 169.6), (X(198.4), 174.2), (X(190), 178.6), (X(184), 178.8)])), dark, .12)
        # highlights sit on the same (image-left) side of both eyes
        layer(ell(cx - 4.0, 184.4, 3.2, 3.4), (255, 255, 255), .12)
        layer(ell(cx + 4.2, 195.4, 1.4, 1.7), (255, 236, 200), .25, .8)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    """u = strand tones across a lock."""
    w, h = HAIR[2] - HAIR[0], HAIR[3] - HAIR[1]
    mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))
    hair, deep, glow, sheen = (80, 58, 52), (50, 36, 36), (122, 64, 53), (150, 88, 68)
    rnd = random.Random(5)
    half = w // 2
    tone, edge = Image.new('L', (half, 1), 90), Image.new('L', (half, 1), 128)
    d, e = ImageDraw.Draw(tone), ImageDraw.Draw(edge)
    for _ in range(26):
        x = rnd.uniform(0, half)
        d.line([(x, 0), (x + rnd.choice((3, 5, 8)), 0)], fill=rnd.choice((0, 30, 140, 200)))
    for x in range(0, half, 13):
        e.line([(x, 0), (x + 13, 0)], fill=rnd.randrange(40, 216))
    tone = tone.filter(ImageFilter.GaussianBlur(1.8))
    edge = edge.filter(ImageFilter.GaussianBlur(2.6))
    img = Image.new('RGB', (w, h))
    for x in range(half):
        t, z = tone.getpixel((x, 0)) / 255, edge.getpixel((x, 0)) / 255 - .5
        base = mix(mix(hair, (97, 71, 62), .45 - t), deep, max(0, t - .3) * .8)
        for y in range(h):
            q = 1 - y / h  # left half: 0 = crown, 1 = nape
            c = mix(base, deep, max(0, q - .62) * 1.7 + max(0, .16 - q) * 2.5)
            band = max(0, 1 - abs(q - .34 - z * .16) / .055) * max(0, min(1, .55 + z * 2.2))  # broken up from strand to strand
            img.putpixel((x, y), mix(c, sheen, band * .8))
            img.putpixel((half + x, y), mix(base, glow, max(0, .85 - abs(y / h - .16 - z * .1) / .30)))  # 0 = tip
    return img


def main(out):
    atlas = Image.new('RGB', (SIZE, SIZE), COLORS['skin'][0])
    atlas.paste(paint_face(), (0, 0))
    atlas.paste(paint_hair(), HAIR[:2])
    mr = Image.new('RGB', (SIZE, SIZE), (255, 191, 0))
    mr.paste((255, 140, 0), HAIR)
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        x, y = (i % 16) * SWATCH, FACE + (i // 16) * SWATCH
        atlas.paste(rgb, (x, y, x + SWATCH, y + SWATCH))
        mr.paste((255, int(rough * 255), int(metal * 255)), (x, y, x + SWATCH, y + SWATCH))
    atlas.save(out + '/bram_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/bram_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
