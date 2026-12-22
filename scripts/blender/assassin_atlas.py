"""Paints the Assassin atlas (face, hair with magenta streak, colour swatches) and his dagger swatches.

    python scripts/blender/assassin_atlas.py <out-dir>
"""
import random
import sys

from berserker_atlas import FACE, FACE_PX, FACE_X0, FACE_Y0, HAIR, SIZE, Image, ImageDraw, ImageFilter, bez, hexa, swatch_box

# name: (sRGB, metallic, roughness). Dark hues are lifted from the sheet, the game's ACES light crushes them.
COLORS = {
    'skin': (hexa('#f3cba8'), 0, .75), 'skin_dark': ((231, 178, 146), 0, .8),
    'coat': ((75, 80, 115), 0, .78), 'coat_dark': ((61, 65, 95), 0, .82), 'coat_in': ((54, 56, 80), 0, .9), 'trim': ((142, 145, 172), 0, .6),
    'black': ((74, 73, 84), 0, .8), 'black_in': ((48, 47, 57), 0, .9), 'mask': ((66, 65, 75), 0, .8), 'glove': ((68, 67, 77), 0, .7),
    'armor': ((79, 84, 121), .3, .34), 'armor_light': ((132, 138, 176), .3, .34), 'armor_dark': ((56, 59, 86), .3, .5),
    'pink': ((236, 72, 130), 0, .55), 'pink_dark': ((166, 56, 104), 0, .75), 'scarf': ((236, 70, 130), 0, .8), 'scarf_dark': ((184, 50, 102), 0, .85),
    'leather': ((146, 98, 68), 0, .62), 'leather_light': ((168, 116, 82), 0, .62), 'leather_dark': ((108, 70, 50), 0, .7),
    'steel': ((186, 184, 178), .35, .36), 'trousers': ((78, 77, 90), 0, .85), 'puff': ((61, 65, 95), 0, .85),
    'boot': ((70, 68, 78), 0, .6), 'boot_light': ((90, 88, 100), 0, .55), 'sole': ((50, 48, 58), 0, .85), 'hair_in': ((46, 49, 76), 0, .7),
}

DAGGER = {  # one row of swatches
    'steel': (hexa('#9aa0bc'), .35, .34), 'steel_dark': ((112, 112, 156), .35, .4), 'edge': (hexa('#ff5a9e'), 0, .3), 'gold': (hexa('#e6b34c'), .35, .36),
    'wrap': ((52, 53, 80), 0, .8), 'wrap_dark': ((30, 30, 48), 0, .85),
}


def paint_face():
    ss = 3
    k, n = FACE * ss / FACE_PX, FACE * ss
    img = Image.new('RGB', (n, n), COLORS['skin'][0])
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

    ell = lambda cx, cy, rx, ry: lambda d: d.ellipse(P([(cx - rx, cy - ry)])[0] + P([(cx + rx, cy + ry)])[0], fill=255)
    poly = lambda pts: lambda d: d.polygon(P(pts), fill=255)

    def stroke(pts):
        def f(d):
            for x, y, w in bez(pts, 60):
                (cx, cy), r = P([(x, y)])[0], w * k / 2
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
        return f

    ink = (24, 20, 34)
    for s in (-1, 1):
        layer(ell(MID + s * 30, 180, 9, 4), (240, 150, 126), 4, .45)
        X = lambda x: MID + s * (x - MID)
        # a narrower, sharper eye than the swordsmen: flat upper lid, flick at the outer corner
        white = bez([(X(x), y) for x, y in [(341.6, 164), (343.6, 159), (347.4, 156), (353, 155), (360, 156.6), (366, 160.6), (365, 166), (361.4, 170.8), (355, 174), (348.6, 173.6), (344, 170.2), (341.6, 164)]])
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (214, 150, 124), 1.0, .45)
        layer(poly(white), (255, 250, 250), .12)
        cx = X(352.2)
        layer(ell(cx, 164.6, 8.2, 10.2), (92, 10, 58), .08, 1, mask)
        layer(ell(cx, 164.7, 7.4, 9.4), (190, 22, 110), .1, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, 164.7, 7.4, 9.4)(ImageDraw.Draw(iris))
        layer(ell(cx, 171.5, 8.4, 7), (240, 70, 158), 1.6, 1, iris)
        layer(ell(cx, 173.2, 6, 4.6), (255, 142, 204), 1.2, .95, iris)
        layer(ell(cx, 163.6, 3.4, 4.6), (86, 6, 52), .35, 1, iris)
        layer(ell(cx, 155, 10, 5.8), (96, 8, 58), 1.3, .95, iris)
        layer(stroke([(X(342), 161, 1.5), (X(348), 156.6, 3), (X(354), 155.6, 3.2), (X(361), 157.6, 3), (X(366.5), 161, 1.5)]), (140, 104, 130), .7, .5, mask)
        layer(stroke([(X(340.4), 163, .5), (X(343), 158.6, 1.4), (X(347.4), 155.4, 2.2), (X(353), 154.2, 2.7), (X(360), 155.6, 2.9), (X(365.4), 158.6, 2.6), (X(370.6), 160, .7)]), ink, .06)
        layer(stroke([(X(366), 159.6, 2.2), (X(366.2), 163, 1.3), (X(365), 166, .4)]), ink, .06)
        layer(stroke([(X(346), 174.4, .3), (X(352.6), 175.2, .8), (X(359), 173.6, .3)]), (168, 100, 90), .15, .8)
        layer(stroke([(X(343), 154.6, .4), (X(348), 151.8, .9), (X(355), 151, .9), (X(361), 152.6, .3)]), (206, 140, 116), .25, .9)
        # brow: low and thick at the nose, thin at the temple
        layer(poly(bez([(X(338.6), 153.8), (X(341.4), 150), (X(348), 146.4), (X(356), 144), (X(366), 143.6), (X(357), 146), (X(349), 149), (X(343), 152.4), (X(338.6), 153.8)])), ink, .1)
        layer(ell(cx - 3, 160.4, 2.4, 2.6), (255, 255, 255), .12)
        layer(ell(cx + 3.2, 169.6, 1.2, 1.4), (255, 220, 240), .2, .85)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    """u: 0-.5 navy strands across a lock, .5-1 the magenta streak; v = distance from the tip."""
    w, h = HAIR[2] - HAIR[0], HAIR[3] - HAIR[1]
    mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))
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
            sheen = max(0, 1 - abs(k - .55) / .16) * (.5 + .5 * (1 - t))  # soft band of light half way up
            for x0, base, light, deep in ((0, (52, 56, 88), (102, 108, 148), (33, 35, 60)), (half, (238, 76, 134), (255, 150, 192), (178, 40, 98))):
                c = mix(mix(base, light, .35 - t * .7), deep, max(0, t - .3) * .8 + max(0, k - .8) * .7)
                img.putpixel((x0 + x, y), mix(c, light, sheen * .45))
    return img


def main(out):
    dag, dag_mr = Image.new('RGB', (len(DAGGER) * 16, 16)), Image.new('RGB', (len(DAGGER) * 16, 16))
    for i, (rgb, metal, rough) in enumerate(DAGGER.values()):
        dag.paste(rgb, (i * 16, 0, i * 16 + 16, 16))
        dag_mr.paste((255, int(rough * 255), int(metal * 255)), (i * 16, 0, i * 16 + 16, 16))
    dag.save(out + '/assassin_dagger_color.png')
    dag_mr.save(out + '/assassin_dagger_mr.png')
    atlas = Image.new('RGB', (SIZE, SIZE), COLORS['skin'][0])
    atlas.paste(paint_face(), (0, 0))
    atlas.paste(paint_hair(), HAIR[:2])
    mr = Image.new('RGB', (SIZE, SIZE), (255, 191, 0))
    mr.paste((255, 125, 0), HAIR)
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        atlas.paste(rgb, swatch_box(i))
        mr.paste((255, int(rough * 255), int(metal * 255)), swatch_box(i))
    atlas.save(out + '/assassin_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/assassin_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
