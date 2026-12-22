"""Painted face and hair strip of the Mage atlas (see mage_atlas.py).

Face shapes are traced in px of docs/concepts/characters/mage-sheet.webp (front view, centre x = 293.5). The window is
the one every Riftborn hero shares: 100 px square, centred on the face.
"""
import random

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:
    Image = ImageDraw = ImageFilter = None

FACE, FACE_PX = 640, 100.0
X0, Y0 = 243.5, 113.0
HAIR_W, HAIR_H, SPLIT = 384, 640, .6  # left: back hair, right: fringe and side locks; both by height
BACK, FRONT = (100, 385), (100, 256)  # sheet px painted over the strip height
SKIN = (255, 215, 188)
# more saturated than the sheet: the game's daylight washes lavender out to grey
LAV, LAV_LT, LAV_DK, SHINE = (190, 156, 214), (202, 172, 224), (146, 110, 178), (228, 204, 241)
mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))


def bez(pts, n=40):
    """Catmull-Rom through the points."""
    out, p = [], [pts[0]] + list(pts) + [pts[-1]]
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for k in range(n):
            t = k / n
            out.append(tuple(.5 * (2 * q + (r - o) * t + (2 * o - 5 * q + 4 * r - s) * t * t + (3 * q - o - 3 * r + s) * t ** 3) for o, q, r, s in zip(a, b, c, d)))
    return out + [tuple(pts[-1])]


def paint_face():
    ss = 3
    n = FACE * ss
    k = n / FACE_PX
    img = Image.new('RGB', (n, n), SKIN)
    C = lambda x, y: ((x - X0) * k, (y - Y0) * k)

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

    ell = lambda cx, cy, rx, ry: lambda d: d.ellipse(C(cx - rx, cy - ry) + C(cx + rx, cy + ry), fill=255)
    poly = lambda pts: lambda d: d.polygon([C(*p) for p in pts], fill=255)

    def stroke(pts):
        def f(d):
            for x, y, w in bez(pts, 70):
                (cx, cy), r = C(x, y), w * k / 2
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
        return f

    MID = 293.5
    for s in (-1, 1):
        layer(ell(MID + s * 25, 182.5, 9, 4.6), (252, 160, 146), 3.4, .52)
        layer(ell(MID + s * 49, 180, 8, 28), (240, 182, 160), 5, .45)
        layer(ell(MID + s * 25, 154, 13, 6), (246, 190, 168), 3, .3)
    layer(ell(MID, 202, 4, 1), (236, 176, 156), 1, .45)
    layer(stroke([(292.2, 183.2, .5), (293.5, 184, 1.2), (294.8, 183.2, .5)]), (226, 150, 132), .4, .4)
    layer(stroke([(285, 195.9, .35), (289, 197.4, .65), (293.5, 197.9, .7), (298, 197.4, .65), (302, 195.9, .35)]), (198, 126, 116), .15, .85)
    for s in (-1, 1):
        E = lambda pts: [(MID + s * p[0], *p[1:]) for p in pts]
        white = bez(E([(15.6, 165), (17, 159.8), (21, 157), (27.5, 156.4), (33.5, 159), (37, 163.6), (36, 170), (31.5, 175), (25, 176.6), (19.2, 174.6), (16.2, 170.4), (15.6, 165)]))
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (232, 166, 150), .9, .45)
        layer(poly(white), (255, 252, 253), .12)
        cx, cy = MID + s * 24.7, 166
        layer(ell(cx, cy, 8.1, 10.6), (66, 34, 104), .1, 1, mask)
        layer(ell(cx, cy, 7.3, 9.8), (112, 70, 176), .12, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, cy, 7.3, 9.8)(ImageDraw.Draw(iris))
        layer(ell(cx, cy + 7, 7.8, 6.6), (168, 120, 224), 1.4, 1, iris)
        layer(ell(cx, cy + 8.7, 5.4, 4.2), (224, 184, 252), 1.2, .95, iris)
        layer(ell(cx, cy - 9, 10, 6.6), (74, 38, 122), 1.6, .9, iris)
        layer(ell(cx, cy + .6, 3.2, 4.4), (62, 26, 112), .55, 1, iris)
        layer(stroke(E([(15.5, 163.4, 1.6), (21, 158.6, 3), (28.5, 158.2, 3), (37, 163.4, 1.6)])), (146, 122, 156), .8, .5, mask)
        lash = (72, 36, 38)
        layer(stroke(E([(14.8, 163.2, .5), (17, 159.2, 1.5), (21.4, 156.4, 2.3), (27, 155.8, 2.8), (33, 158, 3.1), (37.6, 161.4, 2.6), (41.6, 164.2, .4)])), lash, .08)
        layer(stroke(E([(35.6, 161, 2.4), (38.2, 165, 2), (36.6, 170.8, .4)])), lash, .08)
        layer(stroke(E([(20, 177, .3), (26, 177.8, .7), (32.5, 176, .3)])), (204, 128, 120), .16, .75)
        layer(stroke(E([(15, 156.3, .4), (20.5, 153.8, .85), (27.5, 152.8, .85), (33.5, 154.4, .3)])), (218, 152, 134), .22, .95)
        layer(stroke(E([(12.8, 144.8, .8), (18, 143.4, 1.5), (26, 143, 1.4), (34.5, 145.2, .4)])), (138, 96, 130), .15)
        layer(ell(cx - 3.9, cy - 3.4, 2.1, 2.3), (255, 255, 255), .1)
        layer(ell(cx + 3, cy + 5, 1.1, 1.3), (250, 236, 255), .2, .85)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    w, h, split = HAIR_W, HAIR_H, int(HAIR_W * SPLIT)
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    ramp = lambda stops, y: next((mix(a[1], b[1], (y - a[0]) / (b[0] - a[0])) for a, b in zip(stops, stops[1:]) if y <= b[0]), stops[-1][1])
    shade = (160, 128, 188)
    back = [(100, shade), (178, shade), (192, LAV), (250, LAV_LT), (300, LAV), (345, (166, 130, 194)), (385, LAV_DK)]
    front = [(100, shade), (126, shade), (138, LAV_LT), (160, LAV), (205, LAV_LT), (256, (166, 130, 194))]
    for y in range(h):
        d.line([(0, y), (split, y)], fill=ramp(back, BACK[0] + (BACK[1] - BACK[0]) * y / h))
        d.line([(split, y), (w, y)], fill=ramp(front, FRONT[0] + (FRONT[1] - FRONT[0]) * y / h))
    rnd = random.Random(7)
    shine = Image.new('L', (w, h), 0)
    s = ImageDraw.Draw(shine)
    for x0, x1, (lo, hi), top, bot in ((0, split, BACK, (256, 272), (280, 300)), (split, w, FRONT, (180, 190), (196, 210))):
        y = lambda r: h * (rnd.uniform(*r) - lo) / (hi - lo)
        up, dn, x = [(x0, y(top))], [(x0, y(bot))], x0
        while x < x1:  # one crisp zigzag band: teeth up and down
            a, b = rnd.uniform(9, 20), rnd.uniform(7, 15)
            up += [(x + a, y((top[0] - 8, top[0]))), (x + a + b, y((top[0] + 4, top[1] - 4)))]
            dn += [(x + a, y((bot[1] - 2, bot[1] + 8))), (x + a + b, y((bot[0], bot[0] + 5)))]
            x += a + b
        s.polygon(up + dn[::-1], fill=150)
    clip = Image.new('L', (w, h), 0)
    clip.paste(shine.crop((0, 0, w, h)))
    img.paste(Image.new('RGB', (w, h), SHINE), (0, 0), clip.filter(ImageFilter.GaussianBlur(.9)))
    for color, count, lo, hi in ((LAV_DK, 13, 30, 80), (SHINE, 9, 20, 60)):
        lines = Image.new('L', (w, h), 0)
        s = ImageDraw.Draw(lines)
        for _ in range(count):
            x = rnd.uniform(0, w)
            s.line([(x, 0), (x + rnd.uniform(-10, 10), h)], fill=int(rnd.uniform(lo, hi)), width=rnd.choice((2, 3, 4)))
        img.paste(Image.new('RGB', (w, h), color), (0, 0), lines.filter(ImageFilter.GaussianBlur(1.3)))
    return img
