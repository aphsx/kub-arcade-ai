"""Paints the Warrior atlas (face, hair gradient, colour swatches). Used by build_warrior.py.

    python scripts/blender/warrior_atlas.py <out-dir>

Face coordinates are pixels of the character sheet (1344x756, front view centred on x=327.3).
"""
import math
import random
import sys

from PIL import Image, ImageDraw, ImageFilter

SIZE = 1024
FACE = 640  # face square, top-left corner of the atlas
FACE_X0, FACE_Y0, FACE_PX = 277.3, 113.0, 100.0  # sheet window shown in that square
HAIR = (640, 0, 1024, 640)
SWATCH = 64
# name: (sRGB, metallic, roughness)
COLORS = {
    'skin': ((250, 205, 162), 0, .8), 'skin_dark': ((222, 150, 112), 0, .85),
    'red': ((188, 42, 36), 0, .85), 'red_dark': ((128, 24, 27), 0, .88), 'scarf': ((192, 40, 34), 0, .88),
    'vest': ((78, 66, 64), 0, .85), 'trousers': ((84, 73, 67), 0, .9), 'seam': ((46, 38, 35), 0, .95),
    'strap': ((140, 84, 49), 0, .7), 'strap_dark': ((106, 62, 39), 0, .75), 'leather': ((98, 81, 73), 0, .7),
    'boot': ((82, 67, 61), 0, .75), 'sole': ((66, 48, 40), 0, .9), 'glove': ((88, 70, 61), 0, .85),
    'gold': ((214, 168, 92), .45, .42), 'steel': ((126, 126, 134), .5, .42), 'steel_light': ((164, 165, 173), .55, .36),
    'steel_dark': ((84, 84, 92), .5, .45), 'gem': ((226, 34, 28), .1, .15), 'gem_light': ((255, 120, 96), .1, .15),
    'hair_in': ((38, 31, 33), 0, .9), 'plate_red': ((168, 34, 32), .25, .5), 'hole': ((52, 30, 22), 0, .9),
}


def swatch_box(name):
    i = list(COLORS).index(name)
    x, y = (i % 16) * SWATCH, 640 + (i // 16) * SWATCH
    return x, y, x + SWATCH, y + SWATCH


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
    ss = 3
    k = FACE * ss / FACE_PX
    n = FACE * ss
    skin = COLORS['skin'][0]
    img = Image.new('RGB', (n, n), skin)
    P = lambda pts: [((x - FACE_X0) * k, (y - FACE_Y0) * k) for x, y in pts]
    MID = 327.3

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
        return lambda d: d.ellipse(P([(cx - rx, cy - ry)])[0] + P([(cx + rx, cy + ry)])[0], fill=255)

    def poly(pts):
        return lambda d: d.polygon(P(pts), fill=255)

    def stroke(pts):
        """Tapered brush stroke: (x, y, width) points."""
        def f(d):
            for x, y, w in bez(pts, 60):
                (cx, cy), r = P([(x, y)])[0], w * k / 2
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
        return f

    # soft skin shading: cheeks, sides of the jaw, under the lip, nose
    for s in (-1, 1):
        layer(ell(MID + s * 30, 182, 9, 5), (244, 160, 126), 4, .5)
        layer(ell(MID + s * 51, 186, 9, 26), (236, 168, 128), 5, .55)
    layer(ell(MID, 201, 4, 1), (224, 160, 124), 1, .5)
    layer(stroke([(325.2, 185.3, .8), (327.6, 186.2, 1.3), (329.4, 185.6, .7)]), (206, 134, 102), .45, .75)
    layer(stroke([(327.4, 178, 1.2), (327.6, 183, 1.7)]), (255, 232, 200), .8, .8)
    layer(stroke([(318.4, 196.2, .55), (323, 197, 1.0), (327.4, 197.1, 1.1), (332, 197, 1.0), (336.4, 196.2, .55)]), (150, 84, 62), .15, .95)

    for s in (-1, 1):
        X = lambda x: MID + s * (x - MID)  # drawn for the image-right eye, mirrored for the other
        white = bez([(X(x), y) for x, y in [(343.2, 163), (345.6, 157.5), (350, 154), (356, 153), (363, 155.5), (369.2, 161), (368, 166), (363.5, 171), (357, 174.2), (350.5, 174), (346, 170.6), (343.2, 163)]])
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (206, 140, 108), 1.0, .45)
        layer(poly(white), (255, 250, 244), .12)
        cx = X(353.7)
        layer(ell(cx, 163.6, 9.0, 11.1), (58, 26, 14), .08, 1, mask)
        layer(ell(cx, 163.7, 8.2, 10.3), (128, 70, 20), .1, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, 163.7, 8.2, 10.3)(ImageDraw.Draw(iris))
        layer(ell(cx, 171.5, 9, 9), (222, 154, 44), 1.6, 1, iris)
        layer(ell(cx, 173.2, 6.6, 5.4), (255, 206, 92), 1.3, .95, iris)
        layer(ell(cx, 163, 4.0, 5.4), (52, 22, 12), .35, 1, iris)
        layer(ell(cx, 153.6, 11, 6.5), (58, 26, 16), 1.4, .95, iris)
        # shadow of the upper lid on the eye white
        layer(stroke([(X(344), 160, 1.5), (X(350), 155, 3), (X(357), 154, 3.2), (X(364), 156.5, 3), (X(369.5), 161, 1.5)]), (150, 110, 110), .7, .5, mask)
        # upper lash with a flick at the outer corner
        layer(stroke([(X(342.6), 161.6, .5), (X(345.2), 157.2, 1.5), (X(350), 153.6, 2.3), (X(356), 152.4, 2.7), (X(363), 154.4, 3.0), (X(368), 157.8, 2.9), (X(371), 160.6, 1.4)]), (48, 20, 14), .06)
        layer(stroke([(X(369.4), 159.6, 2.2), (X(369), 162.6, 1.2), (X(368), 165, .4)]), (48, 20, 14), .06)
        # lower lash, eyelid fold
        layer(stroke([(X(348), 174.6, .3), (X(353.7), 175.4, .8), (X(360), 174, .3)]), (150, 86, 60), .15, .8)
        layer(stroke([(X(343.5), 153.6, .4), (X(349), 150.6, .9), (X(356), 149.6, .9), (X(362), 150.6, .3)]), (196, 128, 96), .25, .9)
        # brow: thick at the nose side
        layer(poly(bez([(X(339), 150.6), (X(342.4), 146.6), (X(349), 142.8), (X(357), 140.4), (X(367), 140.2), (X(358), 142.2), (X(350), 145.2), (X(344), 148.6), (X(339), 150.6)])), (44, 26, 22), .1)
        # highlights sit on the same (image-left) side of both eyes
        layer(ell(cx - 3.2, 159.2, 2.7, 2.9), (255, 255, 255), .12)
        layer(ell(cx + 3.6, 169.2, 1.3, 1.5), (255, 240, 200), .2, .85)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    """u = across a lock, v = height on the head: a jagged anime highlight ring on dark brown."""
    w, h = HAIR[2] - HAIR[0], HAIR[3] - HAIR[1]
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    mix = lambda a, b, t: tuple(int(a[i] + (b[i] - a[i]) * max(0, min(1, t))) for i in range(3))
    top, mid, low = (82, 70, 70), (84, 70, 67), (54, 45, 49)
    for y in range(h):
        t = y / h
        d.line([(0, y), (w, y)], fill=mix(top, mid, t / .45) if t < .45 else mix(mid, low, (t - .45) / .42))
    rnd = random.Random(7)
    shine = Image.new('L', (w, h), 0)
    s = ImageDraw.Draw(shine)
    x = -10
    while x < w:
        step = rnd.uniform(16, 34)
        c = h * .405
        s.polygon([(x, c - rnd.uniform(0, 14)), (x + step / 2, c - rnd.uniform(16, 44)), (x + step, c - rnd.uniform(0, 14)),
                   (x + step * .8, c + rnd.uniform(10, 24)), (x + step / 2, c + rnd.uniform(28, 70)), (x + step * .2, c + rnd.uniform(10, 24))], fill=int(rnd.choice((0, 60, 120, 170, 210))))
        x += step * .92
    img.paste(Image.new('RGB', (w, h), (158, 110, 92)), (0, 0), shine.filter(ImageFilter.GaussianBlur(2.5)))
    lines = Image.new('L', (w, h), 0)
    s = ImageDraw.Draw(lines)
    for _ in range(26):
        x = rnd.uniform(0, w)
        s.line([(x, 0), (x + rnd.uniform(-14, 14), h)], fill=int(rnd.uniform(40, 120)), width=rnd.choice((2, 3, 4)))
    img.paste(Image.new('RGB', (w, h), (32, 25, 28)), (0, 0), lines.filter(ImageFilter.GaussianBlur(1.2)))
    return img


def main(out):
    atlas = Image.new('RGB', (SIZE, SIZE), (90, 80, 78))
    atlas.paste(paint_face(), (0, 0))
    atlas.paste(paint_hair(), HAIR[:2])
    mr = Image.new('RGB', (SIZE, SIZE), (255, 212, 0))
    for name, (rgb, metal, rough) in COLORS.items():
        box = swatch_box(name)
        atlas.paste(rgb, box)
        mr.paste((255, int(rough * 255), int(metal * 255)), box)
    mr.paste((255, 150, 0), HAIR)
    atlas.save(out + '/warrior_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/warrior_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
