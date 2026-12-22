"""Paints the Ranger atlas (face, hair, colour swatches, cloth and leather). Used by build_ranger.py.

    python scripts/blender/ranger_atlas.py <out-dir>

Face shapes are traced on docs/concepts/characters/ranger-sheet.webp (1344x756) enlarged 5x from (110, 10);
C() turns those into the face window shared by the Riftborn heroes (px of the first sheet, centre x=327.3).
"""
import math
import random
import sys

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:  # Blender's Python only reads the layout constants
    Image = ImageDraw = ImageFilter = None

SIZE, FACE, SWATCH = 1024, 640, 64
FACE_X0, FACE_Y0, FACE_PX = 277.3, 113.0, 100.0
HAIR = (640, 0, 1024, 640)  # left 62%: head hair, v = height; right: ponytail, v = distance from the tie
HAIR_SPLIT = .62
TEX_Y, TEX = 768, 256  # four painted materials under the swatches
# name: (sRGB, metallic, roughness)
COLORS = {
    'skin': ((252, 214, 184), 0, .8), 'skin_dark': ((236, 164, 142), 0, .85),
    'green': ((84, 134, 72), 0, .85), 'green_dark': ((56, 100, 62), 0, .88), 'green_in': ((44, 80, 54), 0, .9),
    'trim': ((150, 184, 104), 0, .8), 'cream': ((242, 236, 224), 0, .85), 'cream_dark': ((206, 194, 184), 0, .9),
    'leather': ((138, 84, 54), 0, .65), 'leather_light': ((168, 108, 72), 0, .62), 'leather_dark': ((100, 58, 40), 0, .72),
    'glove': ((98, 70, 50), 0, .8), 'trousers': ((62, 84, 76), 0, .88), 'seam': ((40, 56, 50), 0, .95), 'stitch': ((84, 48, 34), 0, .9),
    'gold': ((222, 176, 88), .4, .4), 'gold_dark': ((170, 120, 56), .4, .45), 'sole': ((74, 48, 38), 0, .9), 'hole': ((56, 32, 24), 0, .9),
    'hair_in': ((176, 124, 58), 0, .85), 'shaft': ((112, 76, 56), 0, .8), 'feather': ((214, 200, 178), 0, .85), 'feather_dark': ((168, 150, 134), 0, .9),
    'leaf': ((122, 178, 72), 0, .6), 'leaf_mid': ((84, 152, 76), 0, .6), 'leaf_dark': ((46, 116, 90), 0, .6), 'tie': ((92, 54, 38), 0, .8),
}
TEXTURED = ['green', 'green_dark', 'leather', 'trousers']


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


mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))


def paint_face():
    ss = 3
    k = FACE * ss / FACE_PX
    n = FACE * ss
    img = Image.new('RGB', (n, n), COLORS['skin'][0])
    MID = 565
    R = .18874  # crop px -> face window px
    C = lambda u, v: ((327.3 + (u - MID) * R - FACE_X0) * k, (733 - (737 - v / 5) * .94372 - FACE_Y0) * k)

    def layer(draw_fn, color, blur=0.0, alpha=1.0, clip=None):
        m = Image.new('L', (n, n), 0)
        draw_fn(ImageDraw.Draw(m))
        if blur:
            m = m.filter(ImageFilter.GaussianBlur(blur * R * k))
        if alpha < 1:
            m = m.point(lambda v: int(v * alpha))
        if clip is not None:
            m = Image.composite(m, Image.new('L', (n, n), 0), clip)
        img.paste(Image.new('RGB', (n, n), color), (0, 0), m)

    ell = lambda cx, cy, rx, ry: lambda d: d.ellipse(C(cx - rx, cy - ry) + C(cx + rx, cy + ry), fill=255)
    poly = lambda pts: lambda d: d.polygon([C(*p) for p in pts], fill=255)

    def stroke(pts):
        """Tapered brush stroke: (u, v, width)."""
        def f(d):
            for x, y, w in bez(pts, 60):
                (cx, cy), r = C(x, y), w * R * k / 2
                d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
        return f

    for s in (-1, 1):
        layer(ell(MID + s * 172, 772, 46, 24), (250, 158, 138), 20, .55)
        layer(ell(MID + s * 270, 790, 46, 140), (238, 176, 150), 26, .5)
    layer(ell(MID, 868, 20, 5), (232, 170, 146), 5, .5)
    layer(stroke([(560, 772, 3), (568, 775, 7), (575, 771, 3)]), (226, 144, 122), 1.6, .8)
    layer(stroke([(566, 738, 6), (567, 760, 9)]), (255, 236, 216), 4, .8)
    layer(stroke([(518, 836, 3), (538, 843, 5.5), (565, 846, 5), (592, 843, 5.5), (612, 836, 3)]), (176, 92, 80), .8, .95)

    for s in (-1, 1):
        X = lambda u: MID + s * (u - MID)
        E = lambda pts: [(X(p[0]), *p[1:]) for p in pts]
        white = bez(E([(654, 664), (664, 636), (696, 616), (740, 616), (776, 636), (788, 660), (777, 692), (746, 714), (706, 720), (672, 708), (657, 686), (654, 664)]))
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (226, 160, 136), 5, .5)
        layer(poly(white), (255, 252, 248), .6)
        cx, cy = X(703), 667
        layer(ell(cx, cy, 43, 55), (16, 58, 46), .5, 1, mask)
        layer(ell(cx, cy, 38.5, 50), (34, 104, 78), .6, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, cy, 38.5, 50)(ImageDraw.Draw(iris))
        layer(ell(cx, cy + 36, 40, 40), (80, 158, 90), 9, 1, iris)
        layer(ell(cx, cy + 46, 29, 25), (176, 232, 122), 7, .95, iris)
        layer(ell(cx, cy - 3, 18, 25), (12, 50, 42), 2, 1, iris)
        layer(ell(cx, cy - 50, 52, 31), (14, 56, 48), 7, .9, iris)
        layer(stroke(E([(654, 655, 8), (690, 625, 16), (735, 622, 17), (786, 655, 8)])), (150, 122, 130), 4, .5, mask)
        # upper lash: a full curve with a winged outer corner
        layer(stroke(E([(645, 652, 2), (660, 630, 8), (692, 610, 13), (735, 607, 16), (772, 626, 17), (792, 645, 13), (806, 656, 2)])), (56, 32, 24), .4)
        layer(stroke(E([(774, 632, 11), (788, 655, 8), (792, 676, 2)])), (56, 32, 24), .4)
        layer(stroke(E([(676, 720, 1.5), (706, 725, 4), (744, 718, 1.5)])), (190, 112, 88), .8, .8)
        layer(stroke(E([(655, 612, 2), (690, 592, 4.5), (735, 588, 4.5), (770, 600, 1.5)])), (222, 156, 126), 1.2, .9)
        layer(stroke(E([(642, 566, 5), (672, 553, 10), (712, 546, 10), (762, 556, 3)])), (182, 128, 58), .7)
        layer(ell(cx - 15, cy - 20, 12, 13.5), (255, 255, 255), .6)
        layer(ell(cx + 15, cy + 25, 6, 7), (236, 255, 214), 1, .85)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    """Honey blond with soft strand tones and a jagged highlight ring."""
    w, h = HAIR[2] - HAIR[0], HAIR[3] - HAIR[1]
    split = int(w * HAIR_SPLIT)
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        d.line([(0, y), (split, y)], fill=mix((236, 194, 110), (242, 201, 118), t / .4) if t < .4 else mix((242, 201, 118), (212, 160, 84), (t - .4) / .55))
        d.line([(split, y), (w, y)], fill=mix((214, 160, 80), (240, 194, 106), t / .2) if t < .2 else mix((240, 194, 106), (206, 148, 72), (t - .35) / .65))
    rnd = random.Random(7)
    shine = Image.new('L', (w, h), 0)
    s = ImageDraw.Draw(shine)
    for x0, x1, c in ((0, split, h * .41), (split, w, h * .27)):
        x = x0
        while x < x1:
            step = rnd.uniform(16, 34)
            s.polygon([(x, c - rnd.uniform(0, 10)), (x + step / 2, c - rnd.uniform(16, 38)), (x + step, c - rnd.uniform(0, 10)),
                       (x + step * .8, c + rnd.uniform(8, 20)), (x + step / 2, c + rnd.uniform(24, 60)), (x + step * .2, c + rnd.uniform(8, 20))], fill=rnd.choice((40, 110, 170, 220)))
            x += step * .92
    img.paste(Image.new('RGB', (w, h), (255, 232, 168)), (0, 0), shine.filter(ImageFilter.GaussianBlur(3)))
    for color, count, lo, hi in (((178, 122, 54), 30, 40, 130), ((250, 214, 136), 16, 40, 100)):
        lines = Image.new('L', (w, h), 0)
        s = ImageDraw.Draw(lines)
        for _ in range(count):
            x = rnd.uniform(0, w)
            s.line([(x, 0), (x + rnd.uniform(-10, 10), h)], fill=int(rnd.uniform(lo, hi)), width=rnd.choice((2, 3, 4)))
        img.paste(Image.new('RGB', (w, h), color), (0, 0), lines.filter(ImageFilter.GaussianBlur(1.4)))
    return img


def paint_material(name, seed):
    """Soft painted folds (cloth) or worn mottling (leather): u across the body, v = height."""
    base = COLORS[name][0]
    rnd = random.Random(seed)
    n = TEX
    img = Image.new('RGB', (n, n), base)
    leather = name == 'leather'
    for light in (0, 1):
        m = Image.new('L', (n, n), 0)
        d = ImageDraw.Draw(m)
        for _ in range(60 if leather else 26):
            x, y = rnd.uniform(-10, n), rnd.uniform(-10, n)
            if leather:
                r = rnd.uniform(4, 16)
                d.ellipse((x, y, x + r * 1.6, y + r), fill=int(rnd.uniform(30, 90)))
            else:
                ln = rnd.uniform(50, 130)
                d.line([(x, y), (x + rnd.uniform(-16, 16), y + ln)], fill=int(rnd.uniform(50, 120)), width=int(rnd.uniform(4, 11)))
        m = m.filter(ImageFilter.GaussianBlur(4 if leather else 5))
        img.paste(Image.new('RGB', (n, n), mix(base, (255, 246, 190), .26) if light else mix(base, (24, 40, 52), .42)), (0, 0), m)
    return img


BOW = {  # name: (sRGB, metallic, roughness), one row of swatches
    'wood': ((134, 84, 50), 0, .6), 'wood_dark': ((92, 54, 36), 0, .65), 'wrap': ((52, 104, 72), 0, .85), 'wrap_dark': ((34, 72, 52), 0, .9),
    'gold': ((224, 178, 88), .4, .38), 'feather': ((104, 190, 124), 0, .75), 'feather_light': ((160, 214, 142), 0, .75), 'feather_dark': ((56, 134, 92), 0, .8),
    'string': ((226, 226, 206), 0, .7),
}


def main(out):
    bow, bow_mr = Image.new('RGB', (len(BOW) * 16, 16)), Image.new('RGB', (len(BOW) * 16, 16))
    for i, (rgb, metal, rough) in enumerate(BOW.values()):
        bow.paste(rgb, (i * 16, 0, i * 16 + 16, 16))
        bow_mr.paste((255, int(rough * 255), int(metal * 255)), (i * 16, 0, i * 16 + 16, 16))
    bow.save(out + '/ranger_bow_color.png')
    bow_mr.save(out + '/ranger_bow_mr.png')
    atlas = Image.new('RGB', (SIZE, SIZE), COLORS['skin'][0])
    atlas.paste(paint_face(), (0, 0))
    atlas.paste(paint_hair(), HAIR[:2])
    mr = Image.new('RGB', (SIZE, SIZE), (255, 204, 0))
    mr.paste((255, 128, 0), HAIR)
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        x, y = (i % 16) * SWATCH, FACE + (i // 16) * SWATCH
        atlas.paste(rgb, (x, y, x + SWATCH, y + SWATCH))
        mr.paste((255, int(rough * 255), int(metal * 255)), (x, y, x + SWATCH, y + SWATCH))
    for i, name in enumerate(TEXTURED):
        atlas.paste(paint_material(name, i + 3), (i * TEX, TEX_Y))
        mr.paste((255, int(COLORS[name][2] * 255), 0), (i * TEX, TEX_Y, (i + 1) * TEX, SIZE))
    atlas.save(out + '/ranger_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/ranger_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
