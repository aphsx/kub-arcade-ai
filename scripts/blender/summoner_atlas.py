"""Paints the Summoner atlas (face, silver-to-mint hair, cape glow, colour swatches). Used by build_summoner.py.

    python scripts/blender/summoner_atlas.py <out-dir>

The face keeps the shared Riftborn construction (px of that sheet, front centre x=327.3), softened for a
young woman: amber eyes, thin pale brows, small smile.
"""
import math
import random
import sys

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:  # Blender's Python only reads the layout constants
    Image = ImageDraw = ImageFilter = None

SIZE, FACE, SWATCH = 1024, 640, 64
FACE_X0, FACE_Y0, FACE_PX = 277.3, 113.0, 100.0  # window shown in the face square
HAIR = (640, 0, 1024, 640)  # u = strand tone across a lock, v = distance from the tip
GLOW = (0, 768, 256, 1024)  # soft halo under the summoning circle on the cape
hexa = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
# name: (sRGB, metallic, roughness). Read off the sheet; the dark teals are lifted for the game's ACES light.
COLORS = {
    'skin': (hexa('#fddcc4'), 0, .75), 'skin_dark': ((238, 178, 154), 0, .8),
    'teal': ((38, 122, 130), 0, .8), 'teal_dark': ((28, 88, 102), 0, .85), 'teal_light': ((58, 146, 150), 0, .8), 'cape': ((36, 112, 124), 0, .8), 'cape_in': ((30, 84, 98), 0, .9),
    'cream': ((246, 236, 218), 0, .85), 'cream_dark': ((218, 200, 180), 0, .9), 'fur': ((250, 240, 222), 0, .95), 'fur_dark': ((226, 210, 192), 0, .95),
    'legging': ((236, 224, 206), 0, .85), 'white': ((246, 244, 236), 0, .8),
    'coral': ((240, 104, 78), 0, .75), 'coral_dark': ((200, 76, 60), 0, .8), 'gold': ((214, 172, 98), .3, .42), 'gold_light': ((232, 202, 138), .25, .42), 'gold_dark': ((170, 126, 74), .3, .5),
    'boot': ((140, 86, 58), 0, .6), 'boot_light': ((166, 106, 74), 0, .58), 'boot_dark': ((98, 58, 44), 0, .7), 'sole': ((84, 56, 46), 0, .85),
    'gem': ((72, 206, 200), 0, .15), 'gem_light': ((164, 246, 236), 0, .12), 'gem_dark': ((36, 150, 152), 0, .2), 'rune': ((120, 255, 240), 0, .4),
    'antler': ((206, 170, 112), 0, .55), 'antler_light': ((232, 204, 150), 0, .55), 'hair_in': ((176, 178, 198), 0, .7), 'hair_line': ((190, 190, 208), 0, .7),
}


def swatch_box(i):
    x, y = (i % 16) * SWATCH, FACE + (i // 16) * SWATCH
    return x, y, x + SWATCH, y + SWATCH


clip01 = lambda t: max(0.0, min(1.0, t))
mix = lambda a, b, t: tuple(int(p + (q - p) * clip01(t)) for p, q in zip(a, b))
bump = lambda x, c, w: math.exp(-((x - c) / w) ** 2)
# painted cloth and leather: 128 px tiles right of the cape. u runs across (front to back on closed pieces), v down.
TILE = 128
TILES = ('sleeve', 'tunic', 'panel', 'tabard', 'legging', 'boot', 'sash', 'capelet', 'pleat', 'bodice', 'fur', 'foot')
TONES = {  # tile: (swatch, light, dark)
    'sleeve': ('teal', (72, 156, 158), (20, 78, 94)), 'tunic': ('teal', (70, 154, 156), (20, 78, 94)), 'panel': ('teal', (66, 150, 152), (20, 78, 94)), 'tabard': ('teal', (66, 150, 152), (20, 80, 96)),
    'legging': ('legging', (252, 246, 234), (196, 178, 162)), 'boot': ('boot', (188, 126, 88), (88, 50, 38)), 'foot': ('boot', (194, 132, 94), (88, 50, 38)), 'sash': ('coral', (255, 140, 108), (184, 62, 50)),
    'capelet': ('cream', (255, 250, 238), (214, 192, 170)), 'pleat': ('cream', (254, 247, 234), (204, 184, 168)), 'bodice': ('cream', (255, 249, 236), (214, 194, 174)), 'fur': ('fur', (255, 253, 244), (206, 184, 164)),
}


def tile_box(name):
    k = TILES.index(name)
    return 256 + (k % 6) * TILE, 768 + (k // 6) * TILE


def shade(name, u, v):
    """Painted relief: above 0 leans to the light tone, below 0 to the dark one."""
    seam = lambda x, c, w=.012: -.8 * bump(x, c, w)
    stitch = lambda x, c, along: .55 * bump(x, c, .010) * (math.sin(along * 95) > 0)
    if name == 'sleeve':  # u 0 = outside of the arm; the elbow sits at v .63
        k = .45 * bump(u, .15, .28) * bump(v, .48, .16) - .35 * clip01(u - .55)
        for c, a, w, s in ((.555, -.10, .022, -.75), (.625, .02, .026, -.9), (.70, .13, .024, -.7), (.59, -.04, .02, .5), (.665, .07, .02, .5)):
            k += s * bump(v, c + a * (1 - u), w) * clip01((u - .12) * 2.2)
        for c, s in ((.22, -.5), (.48, -.7), (.78, -.55), (.35, .4), (.62, .4)):  # flare towards the cuff
            k += s * bump(u, c + .06 * (1 - v), .055 + .05 * v) * clip01((v - .70) / .25)
        return k + seam(u, .985, .02)
    if name == 'tunic':
        k = .5 * bump(u, .24, .13) * bump(v, .44, .10) - .55 * bump(v, .575 + .05 * u, .035) * bump(u, .24, .2) - .4 * bump(u, .5, .09)
        for c, s in ((.2, -.5), (.3, .4), (.38, -.6), (.47, .35), (.6, -.5), (.75, -.4), (.9, -.4)):
            k += s * bump(u, c + .05 * (v - .7), .028) * bump(v, .72, .10)
        return k + seam(u, .5) - .5 * bump(u, .36 + .10 * (v - .3), .02) * bump(v, .36, .07)
    if name == 'panel':
        k = -.8 * clip01(1 - v / .22) + .15 * v
        for c, a, s in ((.14, .02, .35), (.27, .05, -.65), (.36, .06, .45), (.52, .05, -.6), (.62, .04, .4), (.78, .02, -.55), (.90, .0, .3)):
            k += s * bump(u, c + a * v, .022 + .045 * v) * clip01(.25 + v)
        return k
    if name == 'tabard':
        return -.9 * clip01(1 - v / .25) + .35 * bump(u, .5, .22) * v - .45 * bump(u, .22, .10) * v - .45 * bump(u, .80, .09) * v
    if name == 'legging':  # knee at v .6
        k = .6 * bump(u, .0, .22) * bump(v, .57, .09) - .65 * bump(v, .70 + .16 * u, .03) * bump(u, .12, .22) - .7 * clip01(1 - v / .22) - .4 * clip01((u - .6) * 1.6)
        for c, a in ((.58, .06), (.64, .0), (.70, -.07)):
            k -= .6 * bump(v, c + a * (1 - u), .014) * clip01((u - .45) * 2)
        return k + seam(u, .5, .010) * .7
    if name == 'boot':
        k = .75 * bump(u, .27, .10) * (1 - .5 * v) - .5 * bump(u, .56, .15) - .45 * clip01((u - .75) * 3) - .55 * clip01(1 - v / .22)
        return k - .7 * bump(v, .74, .022) + .5 * bump(v, .80, .025) - .7 * bump(v, .87, .02) + seam(u, .985, .02) + stitch(u, .93, v)
    if name == 'foot':  # v 0 = heel, 1 = toe; u across the foot
        a = abs(2 * u - 1)
        k = .8 * bump(u, .5, .15) * bump(v, .84, .07) + .4 * bump(u, .5, .10) * bump(v, .62, .12) - .6 * clip01((a - .72) * 3)
        arc = .30 - .20 * (1 - a) ** .8  # heel counter
        return k + seam(v, arc, .010) * clip01((a - .25) * 4) + stitch(v, arc - .035, a * .6) * clip01((a - .3) * 4)
    if name == 'sash':
        k = .35 * bump(v, .28, .14) - .4 * clip01((v - .8) * 4)
        for c, a, f, s in ((.18, .06, 5, -.6), (.42, .09, 4, -.8), (.52, .09, 4, .55), (.70, .07, 5, -.7), (.80, .06, 5, .4)):
            k += s * bump(v, c + a * math.sin(u * f + c * 9), .028)
        return k
    if name == 'capelet':
        k = .35 * bump(v, .45, .22) - .75 * clip01(1 - v / .24) - .75 * clip01((v - .74) * 3.6)
        for c, s in ((.12, -.4), (.24, -.5), (.31, .3), (.42, -.45), (.5, .3), (.58, -.45), (.69, .3), (.76, -.5), (.88, -.4)):
            k += s * bump(u, .5 + (c - .5) * (.9 + .15 * v), .016 + .018 * v) * clip01(v * 1.6)
        return k + seam(u, .285, .006) + seam(u, .715, .006)
    if name == 'pleat':
        return -.9 * clip01(1 - u / .22) + .35 * bump(u, .62, .18) - .35 * clip01((u - .85) * 5) - .6 * clip01(1 - v / .5) + .15 * v
    if name == 'bodice':
        k = .4 * bump(v, .40, .14) * bump(u, .5, .3) - .6 * bump(v, .60 - .05 * math.cos((u - .5) * 5), .035)
        for c, s in ((.80, .38), (.90, .30)):
            k -= s * bump(v, c - .10 * (u - .5) ** 2 * 4 + .05 * (u - .5), .022)
        return k - .5 * clip01(1 - v / .2) - .5 * clip01((abs(u - .5) - .40) * 8)
    # fur: v 0 = root, melting into the roll, 1 = tip, a little darker like the ends on the sheet
    return (.35 * bump(v, .45, .2) * bump(u, .5, .2) - .75 * clip01((v - .5) * 2) - .55 * clip01((abs(u - .5) - .2) * 3.4)) * clip01(v * 4)


def paint_tile(name):
    """The outer few pixels of open tiles return to the flat swatch, so painted and plain faces meet without a line."""
    tone, light, dark = TONES[name]
    base = COLORS[tone][0]
    img = Image.new('RGB', (TILE, TILE))
    fade_u = name in ('panel', 'tabard')
    fade_v = name in ('sleeve', 'panel', 'tabard', 'boot')
    for x in range(TILE):
        for y in range(TILE):
            u, v = clip01((x - 3) / (TILE - 7)), clip01((y - 3) / (TILE - 7))
            k = shade(name, u, v)
            if fade_u:
                k *= clip01(min(u, 1 - u) / .05)
            if fade_v:
                k *= clip01((1 - v) / .06)
            img.putpixel((x, y), mix(base, light, k * .75) if k > 0 else mix(base, dark, -k * .75))
    return img.filter(ImageFilter.GaussianBlur(.6))


CAPE_VIEW = (-130, 262, 260, 330)  # sheet px shown in the cape tile: left, top, width, height


def paint_glow():
    """The back of the cape: long painted folds, with a cyan halo under the summoning circle."""
    n = GLOW[2] - GLOW[0]
    base = COLORS['cape'][0]
    img = Image.new('RGB', (n, n), base)
    X0, Y0, W, H = CAPE_VIEW
    for i in range(n):
        for j in range(n):
            x, y = X0 + (i + .5) / n * W, Y0 + (j + .5) / n * H
            half = 79 + (y - 290) * .178
            u, t = x / half, clip01((y - 290) / 270)
            k = -.9 * clip01(1 - (y - 288) / 34)
            # swags under the capelet, then folds falling to the hem
            for c, w, s in ((330, 6, -.55), (341, 7, .3), (352, 6, -.35)):
                k += s * bump(y, c - 34 * u * u, w) * clip01(1 - abs(u) * 1.35)
            for c, a, s in ((.30, .12, -.5), (.42, .14, .4), (.56, .10, -.7), (.68, .06, .45), (.80, .02, -.55)):
                k += s * bump(abs(u), c + a * t, .035 + .05 * t) * clip01((y - 330) / 70)
            k += .25 * bump(u, 0, .22) * t
            k *= clip01((.93 - abs(u)) / .05)
            img.putpixel((i, j), mix(base, (62, 148, 154), k * .8) if k > 0 else mix(base, (18, 66, 84), -k * .8))
    ss = lambda x, y: ((x - X0) / W * n, (y - Y0) / H * n)
    m = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(m)
    ring = lambda r, w: d.line([ss(r * math.sin(a / 30 * math.pi), 428 - r * math.cos(a / 30 * math.pi)) for a in range(61)], fill=255, width=w)
    ring(54, 6)
    ring(43, 3)
    for q in range(4):
        a = q * math.pi / 2
        d.line([ss(54 * math.sin(a), 428 - 54 * math.cos(a)), ss(69 * math.sin(a), 428 - 69 * math.cos(a))], fill=255, width=6)
    for flip in (0, math.pi):
        d.line([ss(36 * math.sin(flip + q * 2 * math.pi / 3), 428 - 36 * math.cos(flip + q * 2 * math.pi / 3)) for q in range(4)], fill=255, width=5)
    halo = m.filter(ImageFilter.GaussianBlur(5)).point(lambda v: min(165, int(v * 1.5)))
    img.paste(Image.new('RGB', (n, n), (70, 214, 214)), (0, 0), halo)
    return img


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
    """Drawn in px of Mirelle's own sheet (front centre x=237, floor 747, 2.19 mm per px)."""
    ss = 3
    n = FACE * ss
    k = n / FACE_PX * .00219 / .002318
    skin = COLORS['skin'][0]
    img = Image.new('RGB', (n, n), skin)
    MID = 237
    top = 747 - (733 - FACE_Y0) * .002318 / .00219  # sheet y at the top of the window
    P = lambda pts: [((x - MID) * k + n / 2, (y - top) * k) for x, y in pts]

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

    lash, line = (74, 40, 32), (150, 98, 82)
    for s in (-1, 1):
        layer(ell(MID + s * 32, 162, 9, 4.6), (246, 164, 144), 3.6, .38)
    layer(stroke([(236, 162.5, .5), (237, 165, .9), (237.6, 166, .4)]), (206, 140, 116), .3, .8)
    layer(ell(237.4, 160, 1.6, 2.6), (255, 236, 220), 1, .7)
    layer(stroke([(226.6, 177.4, .4), (230.5, 178.7, .8), (237, 179.5, .9), (243.5, 178.7, .8), (247.4, 177.4, .4)]), (158, 88, 78), .12, .95)
    layer(ell(237, 184, 4, 1), (240, 178, 154), 1, .5)
    for s in (-1, 1):
        X = lambda x: MID + s * (x - MID)  # drawn for the image-right eye, mirrored for the other
        white = bez([(X(x), y) for x, y in [(253, 143), (254.4, 138.4), (259, 135), (265, 134), (272, 134.6), (278.4, 138), (281.4, 142.4), (279.6, 148.6), (274.6, 153.4), (267, 155.6), (260, 154.6), (255, 149.6), (253, 143)]])
        mask = Image.new('L', (n, n), 0)
        poly(white)(ImageDraw.Draw(mask))
        layer(poly(white), (228, 164, 142), 1.1, .4)
        layer(poly(white), (255, 251, 247), .12)
        cx, cy = X(265.4), 144.4
        layer(ell(cx, cy, 8.9, 11.4), (98, 52, 30), .08, 1, mask)
        iris = Image.new('L', (n, n), 0)
        ell(cx, cy, 8.1, 10.6)(ImageDraw.Draw(iris))
        layer(ell(cx, cy, 8.1, 10.6), (176, 96, 40), .1, 1, mask)
        layer(ell(cx, cy + 7.4, 8.6, 7.4), (238, 158, 62), 1.7, 1, iris)
        layer(ell(cx, cy + 9.2, 6, 4.4), (255, 212, 122), 1.2, .95, iris)
        layer(ell(cx, cy - .2, 3.6, 5), (96, 46, 26), .5, .95, iris)
        layer(ell(cx, cy - 9.6, 10.4, 6), (100, 52, 34), 1.5, .95, iris)
        layer(stroke([(X(254), 140.4, 1.6), (X(259), 136.4, 2.8), (X(265), 135.2, 3), (X(273), 136.4, 3), (X(280), 141, 1.6)]), (176, 142, 140), .7, .5, mask)
        # lash: thick over the eye, flicking up past the outer corner
        layer(stroke([(X(251.6), 142.4, .4), (X(253.6), 138.4, 1.4), (X(258), 134.9, 2.2), (X(265), 133.5, 2.7), (X(272), 134.2, 3), (X(278), 137.4, 3.1), (X(282), 140.4, 2.2), (X(285.6), 141.2, .6)]), lash, .06)
        layer(stroke([(X(281), 140.6, 2.2), (X(281.4), 144, 1.3), (X(279.8), 148.4, .4)]), lash, .06)
        layer(stroke([(X(259.6), 155.6, .3), (X(266), 156.4, .8), (X(272.4), 155, .3)]), line, .12, .85)
        layer(stroke([(X(253.6), 134.4, .3), (X(258.6), 131.2, .8), (X(266), 129.9, .8), (X(273), 131, .3)]), (208, 146, 124), .2, .9)
        layer(stroke([(X(251.6), 122.6, .5), (X(256), 121.2, 1.2), (X(262), 120.5, 1.5), (X(268), 121.2, 1.2), (X(275), 123.6, .4)]), (182, 172, 180), .12, .9)
        layer(ell(cx - 4.2, 140.3, 2.4, 2.6), (255, 255, 255), .1)
        layer(ell(cx + 3.6, 149.6, 1.3, 1.5), (255, 240, 206), .2, .9)
    return img.resize((FACE, FACE), Image.LANCZOS)


def paint_hair():
    """u: strand tone across a lock, twice: 0-.5 silver turning mint low down, .5-1 silver all the way.
    v follows the height on the head: 0 = y 214 of the sheet, 1 = y 42."""
    w, h = HAIR[2] - HAIR[0], HAIR[3] - HAIR[1]
    mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))
    ease = lambda t: (lambda c: c * c * (3 - 2 * c))(max(0, min(1, t)))
    rnd = random.Random(5)
    half = w // 2
    tone = Image.new('L', (half, 1), 60)
    d = ImageDraw.Draw(tone)
    for _ in range(6):
        x = rnd.uniform(half * .1, half * .9)
        d.line([(x, 0), (x + rnd.choice((4, 7, 11)), 0)], fill=rnd.choice((0, 20, 100, 130)))
    tone = tone.filter(ImageFilter.GaussianBlur(4))
    light, silver, shade = (255, 255, 253), (232, 232, 235), (178, 179, 194)
    mint, mint_light, mint_deep = (150, 214, 208), (192, 234, 226), (98, 172, 174)
    img = Image.new('RGB', (w, h))
    for x in range(half):
        u = x / (half - 1)
        edge = abs(2 * u - 1) ** 5  # the valley between two locks
        t = tone.getpixel((x, 0)) / 255
        for y in range(h):
            sy = 214 - y / h * 172
            # jagged anime shine round the head, with a cool shadow under it
            jag = 7 * abs((u * 5.5) % 1 * 2 - 1) + 4 * abs((u * 13 + .3) % 1 * 2 - 1)
            sheen = clip01((sy - 84 + jag * .5) / 4) * clip01((103 + jag - sy) / 5) * (1 - edge)
            under = clip01((sy - 100 - jag) / 6) * clip01((140 - sy) / 26)
            hair_line = max(0, math.sin(u * 47 + 2 * math.sin(u * 11))) ** 8
            c = mix(mix(silver, light, .25 - t + sheen), shade, edge * .85 + t * .30 + under * .20 + hair_line * .22 * (1 - sheen))
            m = mix(mix(mint_light, mint, ease((sy - 158 + 10 * t) / 34)), mint_deep, edge * .7 + t * .3)
            img.putpixel((half + x, y), c)
            img.putpixel((x, y), mix(c, m, ease((sy - 146 + 14 * (t - .3)) / 34)))
    return img


def main(out):
    atlas = Image.new('RGB', (SIZE, SIZE), COLORS['skin'][0])
    atlas.paste(paint_face(), (0, 0))
    atlas.paste(paint_hair(), HAIR[:2])
    atlas.paste(paint_glow(), GLOW[:2])
    for name in TILES:
        atlas.paste(paint_tile(name), tile_box(name))
    mr = Image.new('RGB', (SIZE, SIZE), (255, 191, 0))
    mr.paste((255, 140, 0), HAIR)
    mr.paste((255, 205, 0), (0, 768, SIZE, SIZE))
    for name in ('boot', 'foot'):
        x, y = tile_box(name)
        mr.paste((255, 150, 0), (x, y, x + TILE, y + TILE))
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        atlas.paste(rgb, swatch_box(i))
        mr.paste((255, int(rough * 255), int(metal * 255)), swatch_box(i))
    atlas.save(out + '/summoner_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/summoner_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
