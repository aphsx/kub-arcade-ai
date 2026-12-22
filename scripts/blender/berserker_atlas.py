"""Paints the Berserker atlas (face, hair with ember tips, colour swatches). Used by build_berserker.py.

    python scripts/blender/berserker_atlas.py <out-dir>

The face keeps the construction of the hero it replaces (px of that sheet, front centre x=327.3), with
Bram's ember eyes, red brows and scars.
"""
import math
import random
import sys

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:  # Blender's Python only reads the layout constants
    Image = ImageDraw = ImageFilter = None

SIZE, FACE, SWATCH = 1024, 640, 64
FACE_X0, FACE_Y0, FACE_PX = 277.3, 113.0, 100.0  # sheet window shown in the face square
HAIR = (640, 0, 1024, 640)  # u = ember field (tip at the right), v = height on the head
hexa = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
# name: (sRGB, metallic, roughness). Hues are the brief's palette; the dark ones are lifted because the
# game's ACES light would otherwise crush them to black and hide the folds.
COLORS = {
    'skin': (hexa('#efbd98'), 0, .75), 'skin_dark': ((229, 170, 134), 0, .8),
    'shirt': ((192, 46, 46), 0, .8), 'shirt_dark': ((136, 32, 36), 0, .85), 'tabard': ((158, 38, 42), 0, .8),
    'vest': ((84, 73, 71), 0, .75), 'vest_in': ((56, 47, 48), 0, .9), 'scarf': (hexa('#e5442e'), 0, .8), 'scarf_dark': ((172, 46, 38), 0, .85),
    'steel': ((146, 150, 164), .3, .42), 'steel_light': ((176, 180, 194), .3, .38), 'steel_dark': ((108, 104, 126), .3, .48),
    'gold': (hexa('#dda143'), .35, .38), 'leather': ((132, 78, 51), 0, .65), 'leather_light': ((156, 95, 60), 0, .65), 'leather_dark': ((108, 62, 43), 0, .7),
    'sole': ((80, 46, 38), 0, .85), 'trousers': ((98, 82, 82), 0, .85), 'seam': ((44, 34, 38), 0, .9), 'ember': (hexa('#ff9a3d'), 0, .3), 'ember_light': ((255, 190, 110), 0, .25),
    'hair_in': ((120, 22, 22), 0, .8),
}


def swatch_box(i):
    x, y = (i % 16) * SWATCH, FACE + (i // 16) * SWATCH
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
        layer(ell(MID + s * 30, 182, 9, 5), (238, 138, 112), 4, .5)
        layer(ell(MID + s * 51, 186, 9, 26), (222, 158, 122), 5, .5)
    layer(ell(MID, 201, 4, 1), (224, 160, 124), 1, .5)
    layer(stroke([(325.2, 185.3, .8), (327.6, 186.2, 1.3), (329.4, 185.6, .7)]), (206, 134, 102), .45, .75)
    layer(stroke([(327.4, 178, 1.2), (327.6, 183, 1.7)]), (255, 232, 200), .8, .8)
    layer(stroke([(317.6, 197.9, .7), (322, 196.8, 1.2), (327.4, 196.2, 1.3), (333, 196.8, 1.2), (337.4, 197.9, .7)]), (112, 52, 58), .15, .95)

    for s in (-1, 1):
        X = lambda x: MID + s * (x - MID)  # drawn for the image-right eye, mirrored for the other
        white = bez([(X(x), y) for x, y in [(343.2, 163), (345.6, 157.5), (350, 154), (356, 153), (363, 155.5), (369.2, 161), (368, 166), (363.5, 171), (357, 174.2), (350.5, 174), (346, 170.6), (343.2, 163)]])
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (206, 140, 108), 1.0, .45)
        layer(poly(white), (255, 250, 244), .12)
        cx = X(353.7)
        layer(ell(cx, 163.6, 9.0, 11.1), (58, 26, 14), .08, 1, mask)
        layer(ell(cx, 163.7, 8.2, 10.3), (176, 84, 14), .1, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, 163.7, 8.2, 10.3)(ImageDraw.Draw(iris))
        layer(ell(cx, 171.5, 9, 9), (255, 145, 32), 1.8, 1, iris)
        layer(ell(cx, 173.2, 6.6, 5.4), (255, 196, 92), 1.3, .95, iris)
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
        layer(poly(bez([(X(339), 150.6), (X(342.4), 146.6), (X(349), 142.8), (X(357), 140.4), (X(367), 140.2), (X(358), 142.2), (X(350), 145.2), (X(344), 148.6), (X(339), 150.6)])), (120, 20, 20), .1)
        # highlights sit on the same (image-left) side of both eyes
        layer(ell(cx - 3.2, 159.2, 2.7, 2.9), (255, 255, 255), .12)
        layer(ell(cx + 3.6, 169.2, 1.3, 1.5), (255, 240, 200), .2, .85)
    # two scars on his left cheek
    for a, b, w in (((350.6, 184.6), (361.2, 198.0), 2.5), ((357.4, 183.6), (365.8, 192.4), 2.0)):
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        layer(stroke([(*a, w * .35), (*mid, w), (*b, w * .35)]), (180, 80, 62), .2)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    """u: 0-.5 red strand tones across a lock, .5-1 the same strand turning to ember; v = distance from the tip."""
    w, h = HAIR[2] - HAIR[0], HAIR[3] - HAIR[1]
    mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))
    hair, deep, ember, hot = hexa('#c9281e'), (150, 24, 24), hexa('#ff9a3d'), (255, 190, 98)
    rnd = random.Random(5)
    half = w // 2
    tone = Image.new('L', (half, 1), 90)
    d = ImageDraw.Draw(tone)
    for _ in range(34):
        x = rnd.uniform(0, half)
        d.line([(x, 0), (x + rnd.choice((2, 3, 5)), 0)], fill=rnd.choice((0, 30, 150, 220)))
    tone = tone.filter(ImageFilter.GaussianBlur(1.3))
    img = Image.new('RGB', (w, h))
    for x in range(half):
        t = tone.getpixel((x, 0)) / 255
        for y in range(h):
            k = y / h  # 0 = tip, 1 = root
            red = mix(mix(hair, (218, 58, 38), .5 - t), deep, max(0, t - .3) * .75 + max(0, k - .75) * .8)
            img.putpixel((x, y), red)
            img.putpixel((half + x, y), mix(mix(hot, ember, k / .10), red, (k - .13 - .10 * (t - .4)) / .20))
    return img


AXE = {  # name: (sRGB, metallic, roughness), one row of swatches
    'steel': ((160, 164, 178), .3, .38), 'steel_dark': ((90, 88, 108), .35, .45), 'edge': (hexa('#ff7a33'), 0, .3), 'gold': (hexa('#e6b34c'), .35, .36),
    'wood': ((116, 68, 45), 0, .7), 'wrap': ((168, 42, 44), 0, .8), 'wrap_dark': ((88, 20, 26), 0, .85), 'gem': (hexa('#ff7a33'), 0, .15),
}


def main(out):
    axe, axe_mr = Image.new('RGB', (len(AXE) * 16, 16)), Image.new('RGB', (len(AXE) * 16, 16))
    for i, (rgb, metal, rough) in enumerate(AXE.values()):
        axe.paste(rgb, (i * 16, 0, i * 16 + 16, 16))
        axe_mr.paste((255, int(rough * 255), int(metal * 255)), (i * 16, 0, i * 16 + 16, 16))
    axe.save(out + '/berserker_axe_color.png')
    axe_mr.save(out + '/berserker_axe_mr.png')
    atlas = Image.new('RGB', (SIZE, SIZE), COLORS['skin'][0])
    atlas.paste(paint_face(), (0, 0))
    atlas.paste(paint_hair(), HAIR[:2])
    mr = Image.new('RGB', (SIZE, SIZE), (255, 191, 0))
    mr.paste((255, 140, 0), HAIR)
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        atlas.paste(rgb, swatch_box(i))
        mr.paste((255, int(rough * 255), int(metal * 255)), swatch_box(i))
    atlas.save(out + '/berserker_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/berserker_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
