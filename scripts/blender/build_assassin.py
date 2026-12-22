"""Models Kage the Assassin on the Riftborn rig (Blender 5, headless).

    python scripts/blender/assassin_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_assassin.py -- <tmp> scripts/assets/riftborn-assassin-mesh.glb

Traced from docs/concepts/characters/assassin-sheet.webp (1344 x 756): front view centred on x=273, side view
(his left) on 684, back view on 1072, floor at y=733, 0.002318 m per px. Numbers below are those pixels:
pt(x, d, y) = x to his left, d towards the back, y down the sheet.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
import riftborn_head as head
from riftborn_head import HEAD, build_head, fringe_lock, hair_cap, lock, strand
import assassin_atlas as atlas

TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
M = .002318
pt = lambda x, d, y: V(x * M, d * M, (733 - y) * M)
SIDES = ((1, 'Left'), (-1, 'Right'))
q_ = lambda a, pw: math.copysign(abs(a) ** (2 / pw), a)
CORD = 1.9 * M  # raised magenta piping


def around(ring, az, y, pw=2.4, cx=0, cd=0, off=0):
    """Point of a superellipse ring (half width, front, back); az in degrees, 0 = front, 90 = his left."""
    w, f, b = (k + off for k in ring)
    c, s = math.cos(math.radians(az)), math.sin(math.radians(az))
    return pt(cx + w * q_(s, pw), cd - (f if c > 0 else b) * q_(c, pw), y)


az_of = lambda x, w, pw=2.4: math.degrees(math.asin(clamp((x / w) ** (pw / 2))))


def loft(table, mats, weights, n=40, pw=2.4, step=8, cx=0, cd=0, off=0, wob=None, **kw):
    y0, y1 = table[0][0], table[-1][0]
    k = max(2, round(abs(y1 - y0) / step))
    rows = []
    for i in range(k + 1):
        y = lerp(y0, y1, i / k)
        r = [around(interp(table, y), 360 * j / n, y, pw, cx, cd, off) for j in range(n)]
        rows.append([wob(p) for p in r] if wob else r)
    return grid(rows, mats, weights, closed=True, **{'smooth': 80, 'caps': True, **kw})


TORSO_W = sampler('Cloth', skip=('Arm', 'Hand', 'Leg', 'Foot', 'Toe'))


def SKIRT_W(p):
    """Hips above, handed to the thigh of the same side further down: both slits open on a stride."""
    k = .94 * clamp((.76 - p.z) / .15)
    side = clamp(.5 + p.x / .05)
    return top4({B('Hips'): 1 - k, B('LeftUpLeg'): k * side, B('RightUpLeg'): k * (1 - side)})


# ------------------------------------------------------------------ hair and mask
def build_hair():
    hair_cap()
    F = lambda pts, *a, **kw: fringe_lock([(x + 54.3, y, w) for x, y, w in pts], *a, **kw)
    # magenta streak over his right eye, then the navy fringe either side of the parting
    F([(293, 91, 3), (287, 103, 9), (281, 118, 12.5), (275, 135, 11), (268, 152, 6.5), (260.5, 168, .2)], -6, ember=True)
    F([(295, 94, 2), (295, 111, 5), (291, 129, 6), (286, 143, 4), (279, 156, .2)], -7, ember=True)
    F([(290, 89, 3), (274, 97, 9), (264, 114, 10), (259, 132, 6.5), (255, 149, .2)], -5)
    F([(288, 88, 3), (264, 94, 10), (250, 111, 11), (243, 132, 7.5), (239.5, 153, .2)], -3, .020)
    F([(285, 87, 3), (250, 92, 11), (232, 110, 13), (226, 132, 11), (227, 152, 7.5), (229, 170, 4.5), (233, 187, .2)], .5, .052)
    F([(280, 86, 3), (241, 90, 11), (221, 108, 12), (214, 127, 8), (213, 139, 4), (215, 148, .2)], 1, .055)
    F([(299, 90, 3), (306, 101, 7), (311, 118, 8), (313, 137, 5), (313.5, 155, .2)], 2.5, .022)
    F([(301, 90, 3), (314, 101, 9), (320, 119, 11), (321, 141, 8), (319, 162, 5), (314.5, 183, .2)], .5, .052)
    F([(303, 88, 3), (322, 100, 9), (332, 117, 8), (334, 130, 5), (333, 143, .2)], 1, .055)
    F([(293, 86, 3), (272, 84, 8), (250, 90, 8), (232, 100, 6), (215, 114, .2)], 6)
    for s in (-1, 1):  # in front of, over and behind the ear, which stays bare
        for lift, pts in ((3, ((672, 92, 4), (667, 112, 9), (664, 134, 8.5), (664, 156, 5.5), (668, 181, .2))), (4, ((676, 94, 4), (676, 112, 9), (677, 130, 7), (681, 150, .2))),
                          (5, ((668, 92, 4), (684, 104, 10), (698, 120, 9), (707, 136, 6), (713, 152, .2))), (7, ((666, 86, 4), (684, 88, 8), (704, 97, 7), (724, 104, .2))),
                          (3, ((684, 106, 5), (702, 120, 9), (716, 138, 8), (724, 156, .2))), (1, ((668, 90, 4), (657, 104, 10), (650, 122, 9), (650, 140, 4), (653, 152, .2))), (0, ((684, 112, 6), (697, 130, 10.5), (704, 152, 10), (706, 174, 7), (702, 193, .2))),
                          (1, ((694, 112, 6), (709, 136, 9), (713, 158, 8), (712, 178, 6), (707, 197, .2)))):
            lock([head.on_side(1355 - x, y, lift, s) for x, y, _ in pts], [w for *_, w in pts], seg=3)
    # crown: (px x, depth, py, half width) read off the front and side views
    SP = lambda pts, thick=.75: lock([pt(x - 273, d, y) for x, d, y, _ in pts], [w for *_, w in pts], thick)
    SP([(292, -14, 88, 7), (275, -14, 79, 14), (257, -14, 73, 15), (244, -16, 66, 9.5), (237, -20, 51, .2)])
    SP([(275, -2, 82, 7), (252, -4, 78, 12), (238, -6, 81, 11), (227, -8, 80, 6), (218, -10, 72, .2)])
    SP([(262, 0, 84, 8), (240, 0, 87, 14), (222, 0, 95, 15), (207, -1, 99, 9), (192, -3, 94, .2)])
    SP([(292, -10, 90, 6), (284, -26, 80, 12), (274, -40, 74, 11), (264, -50, 70, 7), (255, -60, 62, .2)])
    SP([(288, -20, 88, 6), (276, -40, 85, 10), (266, -58, 88, 9), (259, -72, 94, 5.5), (254, -86, 100, .2)], .6)
    SP([(296, -4, 94, 6), (303, 3, 82, 8), (304, 9, 72, 7), (298, 14, 63, 4.5), (289, 18, 55, .2)])
    SP([(298, 4, 92, 5), (303, 12, 83, 6.5), (313, 22, 79, 5.5), (322, 32, 80, 3.4), (329, 40, 84, .2)])
    SP([(290, 0, 82, 7), (282, 16, 75, 14), (277, 30, 75, 14), (274, 42, 80, 8.5), (270, 54, 85, .2)])
    # long strands; tips sit on the silhouettes of the front (az 90 / 270) and side (az 180) views
    for row in ((268, 125, 14, 14), (240, 98, 18, 15), (212, 92, 20, 15), (150, 96, 20, 15), (120, 98, 18, 14), (90, 111, 18, 13), (180, 120, 22, 16),
                (92, 132, 18, 13), (270, 143, 23, 14), (246, 128, 18, 14), (218, 126, 18, 15), (196, 132, 19, 15), (162, 128, 20, 15), (138, 126, 17, 14), (112, 126, 16, 14),
                (92, 149, 15, 11), (240, 150, 18, 14), (210, 148, 16, 15), (180, 150, 20, 16), (154, 148, 16, 15), (124, 150, 17, 14),
                (238, 165, 22, 12), (121, 165, 21, 11), (228, 168, 14, 13), (197, 170, 14, 14), (168, 171, 14, 14), (142, 168, 13, 13), (127, 178, 10, 10),
                (236, 189, 6, 9), (218, 189, 7, 12), (188, 192, 7, 13), (160, 190, 7, 12), (134, 187, 6, 11), (124, 189, 6, 9), (204, 197, 3, 9), (174, 198, 3, 9), (147, 197, 3, 8)):
        strand(*row, seg=3)


def build_mask(skull):
    """Cloth stretched over nose and chin: every level is the convex hull of the face, a little off the skin."""
    tree = bvh(skull)
    n, azs = 27, [lerp(-112, 112, i / 26) for i in range(27)]
    top = lambda az: interp([(0, 173.2), (12, 175.5), (45, 182), (80, 186), (112, 189)], abs(az))[0]
    bottom = lambda az: interp([(0, 218), (22, 213.5), (45, 205.5), (70, 199), (112, 196)], abs(az))[0]
    C = 6  # axis depth
    rows = []
    for i in range(11):
        t = i / 10
        polar = []
        for az in azs:
            a = math.radians(az)
            y = lerp(top(az), bottom(az), t)
            o, probe = pt(0, C, y), pt(0, C, min(y, interp([(0, 205), (50, 203), (80, 190), (112, 186)], abs(az))[0]))  # the jaw rises towards the ear
            d = V(math.sin(a), -math.cos(a), 0)
            hit = tree.ray_cast(probe + d * .4, -d)[0]
            polar.append((o, d, ((hit - probe).length if hit else .06) * (1 - .13 * clamp((y - 203) / 15))))
        # hull: raise each radius to any chord between neighbours
        rad = [r for *_, r in polar]
        for k in range(n):
            for a in range(k):
                for b in range(k + 1, n):
                    if azs[b] - azs[a] > 120:
                        break
                    A, B_ = [V(math.sin(math.radians(azs[q])), math.cos(math.radians(azs[q])), 0) * polar[q][2] for q in (a, b)]
                    e, u = B_ - A, V(math.sin(math.radians(azs[k])), math.cos(math.radians(azs[k])), 0)
                    den = u.x * e.y - u.y * e.x
                    if abs(den) > 1e-9:
                        rad[k] = max(rad[k], (A.x * e.y - A.y * e.x) / den)
        lift = (1.2 if i in (0, 10) else 2.2) * M
        rows.append([o + d * (r + lift) for (o, d, _), r in zip(polar, rad)])
    rows.append([p.lerp(pt(0, C, 216), .45) + V(0, 0, -.004) for p in rows[-1]])
    grid(rows, 'mask', HEAD, thick=.004, back=False, smooth=60)
    tube([rows[0][j] for j in range(n)], 1.0 * M, 'black_in', HEAD, sides=5)
    ring = lambda y, w, f, b: [around((w, f, b), 20 * j, y, 2.1, cd=5) for j in range(18)]
    grid([ring(*r) for r in ((186, 29, 14, 27), (196, 26, 22, 24), (208, 24, 24, 23), (224, 25, 24, 24), (240, 30, 26, 26))], 'mask', {B('Neck'): .6, B('Head'): .4}, closed=True, smooth=80)


# ------------------------------------------------------------------ body: the shared limbs
def build_body():
    def tuck(p):
        s, k = (1 if p.x > 0 else -1), .10 * clamp((p.z - 1.0) / .06)
        return V(lerp(p.x, s * .165, k), lerp(p.y, .020, k), lerp(p.z, 1.06, k))
    cut('Cloth', lambda p: abs(p.x) > .13 and p.z > .88, 'coat_dark', move=tuck)

    def slim(p):
        s = 1 if p.x > 0 else -1
        if p.z > .56:
            k = 1 - .09 * min(1, (p.z - .56) / .08)
            return V(p.x * k, p.y * k, p.z)
        k = 1 - .12 * clamp((.35 - p.z) / .03) - .07 * clamp((.45 - p.z) / .05) * clamp((p.z - .33) / .03)
        return V(s * .1325 + (p.x - s * .1325) * k, .012 + (p.y - .012) * k, p.z)
    zp = (733 - 556) * M
    cut('Trousers', lambda p: True, lambda c: 'puff' if c.z < zp else 'trousers', planes=[((0, 0, zp), (0, 0, 1))], move=slim)
    cut('Leather', lambda p: p.z < .5, lambda c: 'sole' if c.z < .022 else 'boot', planes=[((0, 0, .022), (0, 0, 1))], smooth=60)
    for s, n in SIDES:  # soles: the shared footprint as a clean slab
        foot = [p for p, _ in SOURCE['Gloves'] if p.z < .1 and p.x * s > 0]
        c = sum(foot, Vector()) / len(foot)
        rim = []
        for j in range(28):
            d = V(math.sin(2 * math.pi * j / 28) * .5, -math.cos(2 * math.pi * j / 28), 0).normalized()
            rim.append(max(foot, key=lambda p: (p - c).dot(d)))
        rim = [p for i, p in enumerate(rim) if (p - rim[i - 1]).to_2d().length > .002]
        lay = lambda z, k: [V(c.x + (p.x - c.x) * k, c.y + (p.y - c.y) * k, z) for p in rim]
        grid([lay(.0005, .97), lay(.004, 1), lay(.022, 1), lay(.026, .96)], 'sole', sampler('Gloves'), closed=True, caps=True, smooth=50)
    cut('Gloves', lambda p: p.z > .5, 'glove')


# ------------------------------------------------------------------ torso
TORSO = [(219, 22, 18, 22), (229, 38, 27, 31), (241, 52, 36, 40), (256, 60, 42, 43), (274, 62, 46, 44), (295, 61, 47, 43), (315, 59.5, 46, 42), (335, 57.5, 44.5, 41), (352, 57, 44, 40),
         (366, 58.5, 45, 40.5), (380, 59, 45, 41), (396, 61, 45, 42)]
VX = lambda y: interp([(226, 36), (240, 35), (255, 32), (300, 23), (340, 12.5), (368, 3.5), (380, 3)], y)[0]  # coat opening, half width


def fold(p):
    """Soft gathers where the coat blouses over the belt."""
    k = max(0, 1 - abs(p.z - (733 - 358) * M) / .05)
    t = math.atan2(p.x, -p.y)
    r = 1 + .035 * k * k + .010 * k * math.sin(p.z * 210 + 1.4 * math.sin(3 * t))
    return V(p.x * r, p.y * r, p.z)


on_coat = lambda az, y, off=3.6: fold(around(interp(TORSO, y), az, y, off=off))


def build_torso():
    loft(TORSO, 'black', TORSO_W, n=24, step=16, caps=False)
    rows, edges = [], ([], [])
    ys = [240 + 7.3 * i for i in range(20)]
    for y in ys:
        w = interp(TORSO, y)[0] + 3.6
        a0 = az_of(VX(y), w)
        sink = 3.6 - 3 * clamp((256 - y) / 12)
        rows.append([on_coat(a, y, sink) for a in [a0] + [lerp(a0, 360 - a0, i / 32) for i in range(1, 32)] + [360 - a0]])
        a1 = az_of(VX(y) + 1.6, w)
        for e, a in zip(edges, (a1, 360 - a1)) if y > 253 else ():  # above this the scarf covers the lapels
            e.append(on_coat(a, y, 4.0))
    grid(rows, 'coat', TORSO_W, thick=.006, inner='coat_in', smooth=60, back=False)
    for e in edges:  # flat silver lapel
        tube(e, 2.7 * M, 'trim', TORSO_W, sides=8, flat=.75)
    tube([around(interp(TORSO, y), 0, y, off=.5) for y in range(262, 372, 12)], .7 * M, 'black_in', TORSO_W, sides=5)
    for y in (276, 298, 320):  # magenta bands across the black layer
        a = az_of(VX(y) + 3, interp(TORSO, y)[0])
        band = []
        for dy, o in ((-3.6, .2), (-3.4, 1.7), (-2.4, 2.3), (2.4, 2.3), (3.4, 1.7), (3.6, .2)):
            band.append([around(interp(TORSO, y + dy), lerp(-a, a, i / 10), y + dy, off=o) for i in range(11)])
        grid(band, 'pink', TORSO_W, smooth=50)
    # chest piping: lapel -> ribs -> back chevron, plus the short branch under the arm
    for s in (-1, 1):
        a0 = az_of(VX(311) + 4, interp(TORSO, 311)[0])
        line = [(a0, 310), (40, 317), (58, 325), (76, 331), (95, 333), (115, 331), (135, 325), (152, 317), (166, 311), (180, 303.5)]
        tube([on_coat(s * a, y, 4.2) for a, y in [tuple(q) for q in spline([V(a, y, 0).to_2d() for a, y in line], n=3)]], CORD * .85, 'pink', TORSO_W, sides=5)
        tube([on_coat(s * a, y, 4.2) for a, y in ((44, 318.5), (45, 312), (49, 306), (60, 301), (72, 298))], CORD * .8, 'pink', TORSO_W, sides=5)
        hole = [(56, 258), (62, 278), (70, 296), (80, 307), (90, 310), (100, 307), (110, 296), (118, 278), (124, 258)]
        tube([on_coat(s * a, y, 4.0) for a, y in hole], CORD * .9, 'trim', TORSO_W, sides=6)
        for a in (28, 152):  # seams
            tube([on_coat(s * a, y, 3.8) for y in range(330, 372, 8)], .6 * M, 'coat_in', TORSO_W, sides=4)
    tube([on_coat(180, y, 3.8) for y in range(312, 372, 8)], .6 * M, 'coat_in', TORSO_W, sides=4)
    # black under-tunic with its magenta hem, seen between the coat fronts
    under = [(390, 59, 44, 42), (415, 61, 45, 44), (446, 64, 46, 46)]
    loft(under, 'black', SKIRT_W, n=26, step=18, caps=False, thick=.005, inner='black_in', back=False)
    a = 46
    grid([[around(interp(under, y), lerp(-a, a, i / 12), y, off=o) for i in range(13)] for y, o in ((433.2, 0), (433.6, 1.6), (434.6, 2.2), (440.4, 2.2), (441.4, 1.6), (441.8, 0))], 'pink', SKIRT_W, smooth=50)


# ------------------------------------------------------------------ belts, pouch
def band(centre, half, off, mat, weights, ring_at, n=44):
    rows = []
    for t, o in ((-1, -3), (-1, 1.2), (-.88, 2.4), (-.7, 2.8), (.7, 2.8), (.88, 2.4), (1, 1.2), (1, -3)):
        rows.append([around(ring_at(centre(360 * j / n)), 360 * j / n, centre(360 * j / n) + half * t, off=off + o) for j in range(n)])
    return grid(rows, mat, weights, closed=True, smooth=50)


def rect(x0, y0, x1, y1, d, r=3):
    return [pt(x, -d, y) for x, y in ((x0 + r, y0), (x1 - r, y0), (x1, y0 + r), (x1, y1 - r), (x1 - r, y1), (x0 + r, y1), (x0, y1 - r), (x0, y0 + r))]


def build_belts():
    ring_at = lambda y: interp(TORSO, 384)
    band(lambda az: 385, 11.5, 4.5, 'leather', TORSO_W, ring_at)
    d = ring_at(0)[1] + 7.2
    tube(rect(-18.5, 377, 9.5, 401 - 5, d + 1.6, 2.5), 2.1 * M, 'steel', TORSO_W, closed=True, sides=8)
    tube([pt(-18, -d - 2.4, 386.5), pt(-10, -d - 3.2, 386.5), pt(-3, -d - 1.6, 386.5)], 1.3 * M, 'steel', TORSO_W, sides=7)
    # the tongue of the belt: a second layer ending in a round tip, with its keeper and holes
    ring = ring_at(0)
    rows = []
    for i in range(12):
        x = lerp(-6, 45, i / 11)
        h = 9.2 * (1 - max(0, (x - 35) / 10.5) ** 2.4) ** .5
        a = az_of(abs(x), ring[0] + 9.5) * (1 if x > 0 else -1)
        rows.append([around(ring, a, 385 + h * t, off=o) for t, o in ((-1, 6.4), (-1, 9), (-.8, 9.8), (.8, 9.8), (1, 9), (1, 6.4))])
    grid(rows, 'leather_light', TORSO_W, caps=False, smooth=45)
    for x, r in ((28, 0), (16, 1), (34, 1), (-38, 1)):
        a = az_of(abs(x), ring[0] + 9.5) * (1 if x > 0 else -1)
        if r:
            q = around(ring, a, 385, off=9.8 if x > 0 else 7.2)
            ellipsoid(q, (V(1, 0, 0), V(0, 0, 1), V(0, 1, 0)), (1.5 * M, 1.5 * M, .7 * M), 'leather_dark', TORSO_W, 8, 5)
        else:
            grid([[around(ring, a + da, 385 + t * 12.6, off=o) for t in (-1, -.5, 0, .5, 1)] for da, o in ((-3.4, 8), (-3, 11.2), (3, 11.2), (3.4, 8))], 'leather', TORSO_W, smooth=40)
    # slack second belt hanging to his right hip
    hang = lambda az: 408 - 15 * math.sin(math.radians(az)) + 1.5 * math.cos(math.radians(az))
    band(hang, 7.2, 5.4, 'leather', SKIRT_W, lambda y: interp(COAT, max(398, y)))
    # pouch on his left hip
    a = math.radians(62)
    out = V(math.sin(a), -math.cos(a), 0)
    side = V(math.cos(a), math.sin(a), 0)
    c = around(interp(COAT, 398), 62, 396, off=2)
    W = {B('Hips'): .85, B('LeftUpLeg'): .15}
    P = lambda u, y, h: c + side * u * M + V(0, 0, (396 - y) * M) + out * h * M

    def box(prof, mat, x=1.0):
        """prof: (y, half width, front) rows of a rounded box standing on the hip."""
        rows = []
        for y, w, h in prof:
            w *= x
            rows.append([P(-w, y, 0), P(-w, y, h - 4), P(-w + 1.2, y, h - 1.2), P(-w + 4, y, h), P(w - 4, y, h), P(w - 1.2, y, h - 1.2), P(w, y, h - 4), P(w, y, 0)])
        grid(rows, mat, W, closed=True, caps=True, smooth=45)
    box([(371, 15, 13), (374, 17.5, 16), (398, 18, 18), (416, 17.5, 18), (422, 16, 16), (424, 13, 13)], 'leather_dark')
    box([(367.4, 15, 12), (369, 18, 17), (374, 19, 20), (386, 19, 21), (393, 18.4, 21), (396.5, 15, 20.4), (397.4, 11, 18)], 'leather')
    tube([P(-18.6, 372, 19.4), P(-18.6, 386, 20.6), P(-17.4, 393, 20.6), P(-13, 396, 20.8), P(0, 397, 21), P(13, 396, 20.8), P(17.4, 393, 20.6), P(18.6, 386, 20.6), P(18.6, 372, 19.4)], .9 * M, 'leather_light', W, sides=6)
    ellipsoid(P(0, 390, 21.4), (side, V(0, 0, 1), out), (2.7 * M, 2.7 * M, 1.6 * M), 'steel', W, 12, 6)
    box([(402, 3.4, 18.4), (403, 4, 19.6), (411, 4, 19.6), (412, 3.4, 18.4)], 'leather')


# ------------------------------------------------------------------ coat tails
COAT = [(392, 63, 48, 45), (425, 73, 54, 52), (480, 90, 59, 64), (530, 102, 60, 74), (572, 110, 60, 81)]
FRONT = lambda y: interp([(392, 17), (425, 24), (460, 29), (500, 37), (545, 46), (572, 51.5)], y)[0]
BACK = lambda y: interp([(392, .6), (430, 1), (470, 5), (530, 14), (572, 22)], y)[0]


def build_coat():
    # one half per side: hem tips at the front edge, the back corner and the back slit, peaks between them
    hem = lambda c: interp([(0, 571), (.13, 552), (.27, 535), (.43, 547), (.58, 570), (.72, 548), (.84, 533), (.93, 550), (1, 573)], c)[0]
    knots = [(0, 571), (.27, 535), (.58, 570), (.84, 533), (1, 573)]

    def hem_y(c):  # straight runs between tips read as cut cloth, not as waves
        i = next(i for i in range(4) if c <= knots[i + 1][0] + 1e-9)
        k = (c - knots[i][0]) / (knots[i + 1][0] - knots[i][0])
        return lerp(knots[i][1], knots[i + 1][1], k) * .6 + hem(c) * .4

    def at(s, c, y, off=0):
        ring = interp(COAT, y)
        a0, a1 = az_of(FRONT(y), ring[0], 2.6), 180 - az_of(BACK(y), ring[0], 2.6)
        t = clamp((y - 400) / 170)
        rip = 2.0 * t * math.sin(c * 17 + .6) * min(1, 8 * c, 8 * (1 - c))
        flare = 11 * t ** 4 * math.exp(-((c - .58) / .09) ** 2)  # throws the corner tip outwards
        return around(ring, s * lerp(a0, a1, c), y, 2.6, off=off + rip + flare)

    cs = sorted({0, .028, .27, .58, .84, .965, 1, *[round(i / 20, 4) for i in range(2, 19) if i != 12]})
    ts = [i / 9 for i in range(10)]
    nc = len(cs)
    for s in (-1, 1):
        rows = [[at(s, c, lerp(392, hem_y(c) - 9, t)) for c in cs] for t in ts] + [[at(s, c, hem_y(c)) for c in cs]]
        nr = len(rows) - 1
        grid(rows, lambda i, j: 'trim' if i == nr - 1 or cs[j + 1] <= .029 or cs[j] >= .964 else 'coat', SKIRT_W, thick=.006, inner='coat_in', smooth=50)
        # magenta line above the hem, hooked up at both ends
        line = [(.075, hem_y(.075) - 27), (.075, hem_y(.075) - 20)] + [(c, hem_y(c) - 14) for c in [lerp(.075, .915, i / 40) for i in range(41)]] + [(.915, hem_y(.915) - 20), (.915, hem_y(.915) - 27)]
        tube([at(s, c, y, .9) for c, y in line], CORD * .75, 'pink', SKIRT_W, sides=6)
        for c in (.17, .42):
            tube([at(s, c, lerp(404, hem_y(c) - 20, i / 8), .2) for i in range(9)], .6 * M, 'coat_in', SKIRT_W, sides=5)


# ------------------------------------------------------------------ scarf
def build_scarf():
    W = lambda p: top4({**{k: v * .75 for k, v in TORSO_W(p).items()}, B('Neck'): .25})
    folds = ((.42, 1, .4, .46), (5.72, 1, 1.9, .50), (5.0, 2, 1.2, .30), (1.1, 1, 2.6, .28))  # angle round the roll, waves, phase, depth
    valley = lambda t, c0, f, g: c0 + .26 * math.sin(t * f + g)

    def roll(a, t, lift=0):
        c, s = math.cos(t), math.sin(t)
        crease = sum(k * math.exp(-(((a - valley(t, c0, f, g) + math.pi) % (2 * math.pi) - math.pi) / .20) ** 2) for c0, f, g, k in folds)
        rr = 1 - .8 * crease
        low, high = clamp(-math.sin(a)), clamp(math.sin(a))
        rad, h = 14.5 * rr + lift, (25 - 2 * low) * (1 - .25 * crease)
        w, f, b = 38 + rad * math.cos(a) + 23 * low, 32 + rad * math.cos(a) + 23 * low, 35 + rad * math.cos(a) + 13 * low
        dip = 21 * max(0, c) ** 3 * (low + .35 * high) + 4 * max(0, -c) * low
        return pt(w * s, 4 - (f if c > 0 else b) * c, 228 + 5 * max(0, c) ** 2 - 1.5 * abs(s) - 2 * max(0, -c) - h * math.sin(a) + dip)
    n, m = 38, 26
    grid([[roll(2 * math.pi * i / m, 2 * math.pi * j / n) for j in range(n)] for i in range(m)], 'scarf', W, closed=True, ring=True, smooth=80)
    for (c0, f, g, _), t0, t1 in ((folds[0], -2.6, 1.9), (folds[1], -2.1, 2.7), (folds[2], -1.2, 1.4)):
        ts = [lerp(t0, t1, i / 22) for i in range(23)]
        tube([roll(valley(t, c0, f, g), t, .5) for t in ts], [1.5 * M * math.sin(math.pi * (i + .6) / 23.2) ** .6 for i in range(23)], 'scarf_dark', W, sides=5, ends=False)

    def TAIL_W(p):
        k = clamp(((733 - 250) * M - p.z) / .50)
        return top4({B('Spine2'): (1 - k) ** 2 + .1, B('Spine1'): 1.2 * k * (1 - k), B('Spine'): .5 * k, B('Hips'): .7 * k * k})
    for s in (-1, 1):  # two long torn tails, one over each shoulder blade
        path = spline([V(*p) for p in ((30, 44, 232), (32, 56, 250), (34.5, 65, 295), (36, 71, 345), (36, 75, 398), (41, 85, 440), (52, 101, 478))], n=3)
        half = lambda y: interp([(232, 9), (260, 10), (330, 13), (400, 13.5), (440, 17), (478, 20.5)], y)[0]
        L, us, rows = len(path) - 1, [i / 8 * 2 - 1 for i in range(9)], []
        for i, p in enumerate(path):
            t = i / L
            row = []
            for u in us:
                bow = -8 * u * u + 3 * math.sin(u * 3.2 + t * 5 + s) * t
                drop = clamp((t - .78) / .22) ** 2 * interp([(-1, 21), (-.6, 14), (.1, 0), (.5, 3), (1, 8)], u)[0]
                row.append(pt(s * (p.x + u * half(p.z)), p.y + bow, p.z + drop))
            rows.append(row)
        grid(rows, 'scarf', TAIL_W, thick=.0065, inner='scarf_dark', smooth=70)


# ------------------------------------------------------------------ arm plates
class Limb:
    """Frame along a bone: t px down the limb, angle 0 = outwards, 90 = forwards."""

    def __init__(self, s, a, b, src):
        self.o = joint(a)
        self.ax = (joint(b) - self.o).normalized()
        u = V(s, 0, 0)
        self.u = (u - self.ax * u.dot(self.ax)).normalized()
        v = self.ax.cross(self.u).normalized()
        self.v = v if v.y < 0 else -v
        side = 'Left' if s > 0 else 'Right'
        self.src = [p - self.o for name in src for p, w in SOURCE[name] if sum(k for b_, k in w.items() if side in b_ and ('Arm' in b_ or 'Hand' in b_)) > .6]

    def fit(self, t):
        """Centre and half axes of the bare limb at t px (robust to thumbs and seams)."""
        near = [p for p in self.src if abs(p.dot(self.ax) / M - t) < 9]
        a, b = sorted(p.dot(self.u) / M for p in near), sorted(p.dot(self.v) / M for p in near)
        return (a[0] + a[-1]) / 2, (a[-1] - a[0]) / 2, (b[0] + b[-1]) / 2, (b[-1] - b[0]) / 2

    def at(self, t, ang, cu, ru, cv, rv):
        q = math.radians(ang)
        return self.o + self.ax * t * M + self.u * (cu + ru * q_(math.cos(q), 2.2)) * M + self.v * (cv + rv * q_(math.sin(q), 2.2)) * M


def plate(limb, table, start, end, amax, mat, rim, weights, inner='armor_dark', cord=CORD, nu=18, nv=8, rim_mat=None):
    """Curved plate: angle runs -amax..amax, length from start(k) to end(k), k = |angle| / amax. Returns the outline."""
    P = {}
    rows = []
    for i in range(nv + 1):
        row = []
        for j in range(nu + 1):
            k = j / nu * 2 - 1
            t = lerp(start(abs(k)), end(abs(k)), i / nv)
            P[i, j] = limb.at(t, k * (amax(t) if callable(amax) else amax), *interp(table, t))
            row.append(P[i, j])
        rows.append(row)
    grid(rows, mat, weights, thick=.006, inner=inner, smooth=50)
    edge = [P[0, j] for j in range(nu + 1)] + [P[i, nu] for i in range(1, nv + 1)] + [P[nv, j] for j in range(nu - 1, -1, -1)] + [P[i, 0] for i in range(nv - 1, 0, -1)]
    edge = [p for i, p in enumerate(edge) if (p - edge[i - 1]).length > .0015]
    tube(edge, cord, rim, weights, closed=True, sides=6)


def shoulder_w(s):
    acc = {}
    for p, w in SOURCE['Steel']:
        if p.x * s > .17 and p.z > 1.0:
            for b, k in w.items():
                acc[b] = acc.get(b, 0) + k
    return top4(acc)


def cuff(limb, t, half, off, mat, weights):
    """Strap round the bare limb."""
    ring = lambda tt, o: [limb.at(tt, 20 * j, *(lambda c: (c[0], c[1] + o, c[2], c[3] + o))(limb.fit(t))) for j in range(18)]
    grid([ring(t - half, off - 1.4), ring(t - half * .8, off), ring(t + half * .8, off), ring(t + half, off - 1.4)], mat, weights, closed=True, smooth=50)


def build_arms():
    for s, n in SIDES:
        up = Limb(s, n + 'Arm', n + 'ForeArm', ('Cloth',))
        w = shoulder_w(s)
        lower = {B(n + 'Arm'): 1}
        # pauldron: (t, centre out, half out, centre forward, half forward)
        cap = [(-33, 0, 17, -1, 24), (-22, 0, 25, -1, 31), (-10, 0, 30, -1, 35), (12, 0, 33, 0, 37), (34, 0, 31, 0, 35)]
        lame = [(24, 0, 28, 0, 32), (40, 0, 28, 0, 31), (57, 0, 28.5, 0, 30)]
        plate(up, lame, lambda k: 24, lambda k: 55 if k < .82 else lerp(55, 32, (k - .82) / .18), 98, 'armor', 'pink', top4({**w, B(n + 'Arm'): 1.5}), cord=CORD * 1.45)
        plate(up, cap, lambda k: -32 + 25 * k * k, lambda k: 33 if k < .80 else lerp(33, 12, (k - .80) / .20), 110, 'armor', 'pink', w, cord=CORD * 1.65)
        q = up.at(3, 90, 0, 0, 0, 38)
        for ang in (92, -92):  # diamond studs
            q = up.at(2, ang, *interp(cap, 2))
            o = (q - up.at(2, 0, 0, 0, 0, 0)).normalized()
            e = up.ax
            f = o.cross(e).normalized()
            e = f.cross(o)
            r = 3.4 * M
            add([q + e * r, q + f * r, q - e * r, q - f * r, q + o * r * .9], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], 'pink', w, smooth=10)
        cuff(up, 50, 4.2, 1.6, 'pink_dark', lower)

        fore = {B(n + 'ForeArm'): 1}
        fa = Limb(s, n + 'ForeArm', n + 'Hand', ('Cloth', 'Gloves'))
        base = [(t, *fa.fit(t)) for t in (6, 24, 42, 60, 78)]
        tab = [(t, a, max(r, lerp(20, 15, i / 4)) + 3.4 + (2.2 if i == 0 else 0), b, max(d, lerp(20, 16, i / 4)) + 3.4 + (1.6 if i == 0 else 0)) for i, (t, a, r, b, d) in enumerate(base)]
        wide = lambda t: interp([(-2, 62), (6, 80), (22, 100), (44, 86), (64, 88), (80, 98)], t)[0]
        plate(fa, tab, lambda k: -3 + 21 * k ** 2.2, lambda k: 77, wide, 'armor', 'pink', fore, cord=CORD * 1.5)
        for t, a in ((26, 40), (26, -40)):  # rivets
            q = fa.at(t, a, *interp(tab, t))
            ellipsoid(q, (fa.ax, fa.u, fa.v), (1.8 * M,) * 3, 'armor_light', fore, 8, 6)
        cuff(fa, 34, 4, 1.8, 'pink_dark', fore)
        cuff(fa, 69, 4, 1.8, 'pink_dark', fore)
        # small plate over the back of the hand
        hand = {B(n + 'Hand'): 1}
        a, r, b, d = fa.fit(80)
        back = [(76, a, max(r, 14) + 3, b, max(d, 15) + 2.6), (92, a + 2, max(r, 14) + 2.4, b, max(d, 15) + 2), (106, a + 1, max(r, 14) + 1.4, b, max(d, 15) + 1.4)]
        plate(fa, back, lambda k: 77, lambda k: 102 - 5 * k * k, 72, 'armor', 'trim', hand, cord=CORD * .9, nu=12, nv=4)


# ------------------------------------------------------------------ boots
LEG = [(586, 29, 25, 29), (600, 28.5, 25, 29), (616, 28, 24.5, 28.5), (630, 24.5, 23, 27.5), (650, 23.5, 22, 27), (675, 24, 22.5, 28), (690, 25, 27, 29)]


def build_boots():
    for s, n in SIDES:
        shin = {B(n + 'Leg'): 1}
        cx, cd = s * 57, 13
        # turned-down cuff, notched in front, magenta hem
        low = lambda az: interp([(0, 602), (7, 604), (20, 627), (34, 626), (70, 621), (120, 616), (180, 615)], az)[0]
        azs = [3, 7, 12, 20, 28] + [lerp(28, 332, i / 24) for i in range(1, 24)] + [332, 340, 348, 353, 357]
        rows = []
        for t, o in ((0, -2), (0, 1.5), (.08, 3), (.4, 3.2), (.75, 4), (1, 4.6)):
            rows.append([around(interp(LEG, y), a, y, 2.3, cx, cd, o) for a in azs for y in [lerp(590, low(min(a, 360 - a)), t)]])
        grid(rows, 'boot_light', shin, thick=.005, inner='black_in', smooth=50)
        hem = [around(interp(LEG, low(min(a, 360 - a)) - 1.2), a, low(min(a, 360 - a)) - 1.2, 2.3, cx, cd, 5) for a in azs]
        tube([around(interp(LEG, 592), 2, 592, 2.3, cx, cd, 3.4)] + hem + [around(interp(LEG, 592), 358, 592, 2.3, cx, cd, 3.4)], CORD, 'pink', shin, sides=7)
        # shin guard
        us = [i / 6 - 1 for i in range(13)]
        A = lambda u, y, o=0: around(interp(LEG, y), u * lerp(58, 50, (y - 604) / 82), y, 2.0, cx, cd, 1.4 + 4.5 * (1 - abs(u)) * clamp((y - 612) / 24) + o)
        foot = lambda u: 688 - 7 * (1 - u * u)
        grid([[A(u, lerp(606, foot(u), i / 7)) for u in us] for i in range(8)], 'armor', shin, thick=.005, inner='armor_dark', smooth=24, back=False)
        tube([A(-1, lerp(606, 688, i / 7), .3) for i in range(8)] + [A(u, foot(u), .3) for u in us[1:]] + [A(1, lerp(688, 606, i / 7), .3) for i in range(1, 8)], CORD * .55, 'armor_light', shin, sides=6)
        tube([A(0, y, .4) for y in range(612, 680, 11)], .9 * M, 'armor_light', shin, sides=5)
        # seams hugging the boot: toe cap and instep plate
        near = bvh(dict(v=[p for p, _ in SOURCE['Leather']], f=[f for f in SOURCE_FACES['Leather'] if all(SOURCE['Leather'][i][0].x * s > 0 and SOURCE['Leather'][i][0].z < .3 for i in f)]))
        fw = sampler('Leather')
        for d0, y0, r in ((-20, 712, 1.0),):
            seam = []
            for k in range(13):
                a = lerp(-78, 78, k / 12)
                o = pt(s * 62, d0, 722)
                dirn = V(math.sin(math.radians(a)), -.35 * math.cos(math.radians(a)), math.cos(math.radians(a))).normalized()
                hit = near.ray_cast(o + dirn * .3, -dirn)[0]
                if hit:
                    seam.append(hit + dirn * .0008)
            if len(seam) > 4:
                tube(seam, r * M, 'sole', fw, sides=5)


# ------------------------------------------------------------------ run
skull = build_head(traced=True)
build_mask(skull)
build_hair()
build_body()
build_torso()
build_coat()
build_belts()
build_scarf()
build_arms()
build_boots()
finish('Assassin', list(atlas.COLORS), TMP + '/assassin_color.png', TMP + '/assassin_mr.png', OUT)
