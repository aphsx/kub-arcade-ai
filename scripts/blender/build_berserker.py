"""Models Bram the Berserker on the Riftborn rig (Blender 5, headless).

    python scripts/blender/berserker_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_berserker.py -- <tmp> scripts/assets/riftborn-berserker-mesh.glb [stage]

Face, hair cut and body proportions stay those of the previous hero; the outfit is traced from
docs/concepts/characters/berserker-turnaround.png at 2494 px wide: front view centred on x=510, side view
(his left) on 1245, back view on 1983, floor at y=1430, 1.25 mm per px. Numbers below are those pixels:
pt(x, d, y) = x to his left, d towards the back, y down the sheet.
Optional stage 1 = body, 2 = + hair, 3 = + outfit (default, everything).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
from riftborn_head import build_hair, build_head
import berserker_atlas as atlas

ARGS = sys.argv[sys.argv.index('--') + 1:]
TMP, OUT = ARGS[:2]
STAGE = int(ARGS[2]) if len(ARGS) > 2 else 3
M = .00125
pt = lambda x, d, y: V(x * M, d * M, (1430 - y) * M)
SIDES = ((1, 'Left'), (-1, 'Right'))
q_ = lambda a, pw: math.copysign(abs(a) ** (2 / pw), a)
CORD = .0052  # radius of the raised gold piping


def around(ring, az, y, pw=2.4, cx=0, cd=0, off=0):
    """Point of a superellipse ring (half width, front, back); az in degrees, 0 = front, 90 = his left."""
    w, f, b = (k + off for k in ring)
    c, s = math.cos(math.radians(az)), math.sin(math.radians(az))
    return pt(cx + w * q_(s, pw), cd - (f if c > 0 else b) * q_(c, pw), y)


def az_of(x, w, pw=2.4):
    """Angle whose point sits at half width x."""
    return math.degrees(math.asin(clamp((x / w) ** (pw / 2))))


def loft(table, mats, weights, n=48, pw=2.4, step=9, cx=0, cd=0, off=0, wob=None, caps=True, **kw):
    y0, y1 = table[0][0], table[-1][0]
    k = max(2, round(abs(y1 - y0) / step))
    rows = []
    for i in range(k + 1):
        y = lerp(y0, y1, i / k)
        r = [around(interp(table, y), 360 * j / n, y, pw, cx, cd, off) for j in range(n)]
        rows.append([wob(p) for p in r] if wob else r)
    return grid(rows, mats, weights, closed=True, caps=caps, **{'smooth': 80, **kw})


def wrap(table, az, top, bottom, mat, rim, weights, cx=0, cd=0, off=6, ridge=0, narrow=0, thick=.008, inner='steel_dark', nu=10, nv=6, pw=2.3, **kw):
    """A shaped plate wrapped round a limb: u runs -1..1 across `az` degrees each side of the front."""
    us = [-1, -.96, -.84] + [lerp(-.84, .84, i / nu) for i in range(1, nu)] + [.84, .96, 1]
    vs = [0, .025, .08] + [lerp(.08, .92, i / nv) for i in range(1, nv)] + [.92, .975, 1]
    rows = []
    for v in vs:
        row = []
        for u in us:
            y = lerp(top(u), bottom(u), v)
            o = off + ridge * (1 - abs(u)) - (3 if abs(u) == 1 or v in (0, 1) else 0) + (1.6 if abs(u) >= .84 or v <= .08 or v >= .92 else 0)
            row.append(around(interp(table, y), u * az * (1 - narrow * v), y, pw, cx, cd, o))
        rows.append(row)
    n, m = len(vs) - 1, len(us) - 1
    return grid(rows, lambda i, j: rim if i < 2 or j < 2 or i >= n - 2 or j >= m - 2 else mat, weights, thick=thick, inner=inner, **{'smooth': 28, **kw})


# ------------------------------------------------------------------ skinning
TORSO_W = sampler('Cloth', skip=('Arm', 'Hand', 'Leg', 'Foot', 'Toe'))


def SKIRT_W(p):
    """Hips above, shared with the thighs further down so the hem opens on a stride."""
    k = .62 * clamp((.74 - p.z) / .18)
    side = clamp(.5 + p.x / .10)
    return top4({B('Hips'): 1 - k, B('LeftUpLeg'): k * side, B('RightUpLeg'): k * (1 - side)})


# ------------------------------------------------------------------ body: the shared limbs
def build_body():
    keep = lambda f: f
    # sleeves, shoulder caps tucked inside the pauldrons
    def tuck(p):
        s, k = (1 if p.x > 0 else -1), .10 * clamp((p.z - 1.0) / .06)
        return V(lerp(p.x, s * .165, k), lerp(p.y, .020, k), lerp(p.z, 1.06, k))
    cut('Cloth', keep(lambda p: abs(p.x) > .13 and p.z > .88), 'shirt', move=tuck)

    def slim(p):
        s = 1 if p.x > 0 else -1
        if p.z > .56:
            k = 1 - .09 * min(1, (p.z - .56) / .08)
            return V(p.x * k, p.y * k, p.z)
        k = 1 - .16 * clamp((.385 - p.z) / .04)
        return V(s * .1325 + (p.x - s * .1325) * k, .012 + (p.y - .012) * k, p.z)
    cut('Trousers', lambda p: True, 'trousers', move=slim)
    cut('Leather', lambda p: p.z < .5, lambda c: 'sole' if c.z < .022 else 'leather', planes=[((0, 0, .022), (0, 0, 1))], smooth=60)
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
    # fingerless gloves: bare from the middle joint down, with a rolled hem on every finger
    cut('Gloves', lambda p: p.z > .5, lambda c: 'skin' if c.z < .680 else 'vest', planes=[((0, 0, .680), (0, 0, 1))])


# ------------------------------------------------------------------ torso
TORSO = [(476, 40, 34, 42), (490, 70, 50, 58), (508, 100, 66, 73), (532, 114, 76, 79), (566, 118, 84, 82), (605, 118, 87, 81), (640, 116, 85, 79), (672, 111, 80, 75),
         (706, 106, 74, 71), (740, 103, 70, 69), (772, 107, 71, 71), (805, 114, 74, 74), (840, 118, 76, 77), (880, 122, 72, 78)]


def fold(p):
    k = max(0, 1 - abs(p.z - .885) / .07)
    t = math.atan2(p.x, -p.y)
    r = 1 + .014 * k * math.sin(p.z * 190 + 1.4 * math.sin(3 * t))
    return V(p.x * r, p.y * r, p.z)


VX = lambda y: interp([(478, 37), (540, 34), (610, 28), (655, 26), (700, 31), (770, 42)], y)[0]  # vest opening, half width


def build_torso():
    loft(TORSO, 'shirt', TORSO_W, n=36, wob=fold, step=22)
    rows, edges = [], ([], [])
    ys = [500 + 17 * i for i in range(17)]
    for y in ys:
        ring = interp(TORSO, y)
        a0 = az_of(VX(y), ring[0] + 7)
        cols = [a0, a0 + 2.5] + [lerp(a0 + 2.5, 357.5 - a0, i / 36) for i in range(1, 36)] + [357.5 - a0, 360 - a0]
        rows.append([fold(around(ring, a, y, off=7)) for a in cols])
        for e, a in zip(edges, (a0 + 1.5, 358.5 - a0)):
            e.append(fold(around(ring, a, y, off=8)))
    vest = grid(rows, 'vest', TORSO_W, thick=.007, inner='vest_in', smooth=60, back=False)
    for e in edges:
        tube(e, CORD, 'gold', TORSO_W, sides=7)
    front = [fold(around(interp(TORSO, y), 0, y, off=.6)) for y in range(520, 772, 18)]
    tube(front, .0016, 'shirt_dark', TORSO_W, sides=5)
    surf = bvh(loft(TORSO, 'vest', TORSO_W, n=56, wob=fold, off=7))
    parts.pop()
    # baldric: right shoulder, ember clasp, left ribs, up the back; a second strap crosses it behind
    g = lambda x, d, y: pt(x, d, y)
    strap([g(-108, -40, 540), g(-100, -72, 580), g(-60, -88, 614), g(-7, -96, 656), g(50, -84, 688), g(100, -48, 708), g(112, 8, 716), g(98, 60, 708), g(40, 82, 664), g(-24, 88, 622), g(-88, 68, 566), g(-106, 20, 520)],
          .034, surf, 'leather', TORSO_W, h=.012, thick=.007, edge='leather_dark')
    strap([g(100, 40, 508), g(100, 66, 552), g(44, 86, 610), g(-24, 86, 662), g(-86, 62, 712), g(-104, 30, 752)], .032, surf, 'leather', TORSO_W, h=.008, thick=.007, closed=False, edge='leather_dark')
    # ember diamond on a gold seat
    f0 = 107
    seat = [(-7, 620), (24, 656), (-7, 692), (-38, 656)]
    solid(seat, .006, lambda x, y, h: pt(x, -f0 + 4, y) - V(0, h, 0), 'gold', TORSO_W, 4)
    dia = lambda k, d: [pt(-7 + a * k, -d, 656 + b * k) for a, b in ((0, -29), (24.5, 0), (0, 29), (-24.5, 0))]
    v = dia(1, f0 - 1) + dia(1, f0 + 3) + dia(.42, f0 + 13)
    fc = [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4 + i, 4 + (i + 1) % 4, 8 + (i + 1) % 4, 8 + i) for i in range(4)] + [(8, 9, 10, 11)]
    add(v, fc, ['ember'] * 7 + ['ember_light'] * 2, TORSO_W, smooth=5)


def frame(x0, y0, x1, y1, bar, d, h, mat, weights):
    """Square buckle with softened edges."""
    r = lambda k, hh: [pt(x, -d, y) - V(0, hh, 0) for x, y in ((x0 + k, y0 + k), (x1 - k, y0 + k), (x1 - k, y1 - k), (x0 + k, y1 - k))]
    grid([r(0, 0), r(0, h * .7), r(2, h), r(bar - 2, h), r(bar, h * .7), r(bar, 0)], mat, weights, closed=True, smooth=30)


def build_belts():
    for y0, y1, off, mat in ((755, 797, 7, 'leather'), (801, 843, 9, 'leather_dark')):
        rows = []
        for t, o in ((0, -4), (0, 3), (.05, 5.5), (.16, 6), (.84, 6), (.95, 5.5), (1, 3), (1, -4)):
            row = []
            for j in range(40):
                az = 360 * j / 40
                y = lerp(y0, y1, t) + 5 * math.cos(math.radians(az))
                row.append(around(interp(TORSO, lerp(y0, y1, .5)), az, y, off=off + o))
            rows.append(row)
        grid(rows, mat, TORSO_W, closed=True, smooth=50)
    d = interp(TORSO, 776)[1] + 11
    frame(-28, 752, 28, 802, 12, d, .011, 'gold', TORSO_W)
    d = interp(TORSO, 822)[1] + 13
    frame(-28, 798, 28, 855, 12, d, .012, 'gold', TORSO_W)
    for x in (62, -62):  # keepers
        for y, dd in ((781, 13), (827, 15)):
            ring = interp(TORSO, y)
            a = az_of(abs(x), ring[0] + dd) * (1 if x > 0 else -1)
            tube([around(ring, a, y + 5 * math.cos(math.radians(a)) + k, off=dd + .5) for k in (-19, 0, 19)], .0042, 'leather_light', TORSO_W, sides=6, flat=.8)


SKIRT = [(818, 116, 76, 78), (850, 126, 82, 84), (885, 139, 88, 91), (925, 153, 93, 99), (960, 162, 96, 104)]


def build_skirt():
    for s in (-1, 1):
        cols = 20
        hem = lambda c: interp([(0, 940), (.28, 928), (.5, 921), (.72, 926), (1, 940)], c)[0]
        P = {}
        rows = []
        for i in range(8):
            t = i / 7
            row = []
            for j in range(cols + 1):
                c = j / cols
                y = lerp(824, hem(c), t)
                ring = interp(SKIRT, y)
                a0, a1 = az_of(lerp(50, 76, t), ring[0], 2.5), 180 - az_of(lerp(1.5, 11, t), ring[0], 2.5)
                rip = 3.2 * t * math.sin(c * 20 + s)
                p = around(ring, s * lerp(a0, a1, c), y, 2.5, off=rip)
                P[i, j] = p
                row.append(p)
            rows.append(row)
        grid(rows, 'shirt', SKIRT_W, thick=.006, inner='shirt_dark', smooth=60)
        path = [P[i, 0] for i in range(8)] + [P[7, j] for j in range(1, cols + 1)] + [P[i, cols] for i in range(6, -1, -1)]
        tube(path, CORD, 'gold', SKIRT_W, sides=7)
        mid = cols // 2  # side seam
        tube([P[i, mid] for i in range(8)], CORD * .8, 'gold', SKIRT_W, sides=6)
    # tabard
    depth = lambda y: interp([(836, 88), (925, 100), (1056, 90)], y)[0]
    half = lambda y: interp([(836, 46), (1000, 55), (1056, 57)], y)[0]
    foot = lambda u: lerp(1052, 1000, abs(u))
    T = lambda u, t, o=0: (lambda y: pt(u * half(y), -(depth(y) + o - 9 * u * u), y))(lerp(836, foot(u), t))
    us = [i / 5 - 1 for i in range(11)]
    grid([[T(u, i / 10) for u in us] for i in range(11)], 'tabard', SKIRT_W, thick=.006, inner='shirt_dark', smooth=40)
    edge = [T(-1, i / 10) for i in range(11)] + [T(u, 1) for u in us[1:]] + [T(1, i / 10) for i in range(9, -1, -1)]
    tube(edge, CORD, 'gold', SKIRT_W, sides=7)
    star = []
    for k in range(8):
        r = 41 if k % 2 == 0 else 12.5
        a = math.radians(45 * k)
        star.append((r * math.sin(a) * (1 if k % 2 == 0 else 1), 928 - r * math.cos(a)))
    solid(star, .006, lambda x, y, h: pt(x, -(depth(y) - 9 * (x / half(y)) ** 2) + 1.5, y) - V(0, h, 0), 'ember', SKIRT_W, 3, smooth=30)


# ------------------------------------------------------------------ scarf
def build_scarf():
    W = lambda p: top4({**{k: v * .75 for k, v in TORSO_W(p).items()}, B('Neck'): .25})
    n, m, rows = 40, 20, []
    for i in range(m):
        a = 2 * math.pi * i / m
        row = []
        for j in range(n):
            t = 2 * math.pi * j / n
            c, s = math.cos(t), math.sin(t)
            # two wound rolls: creases travel up and down round the neck
            crease = sum(k * math.exp(-(((a - c0 - .35 * math.sin(t * f + g) + math.pi) % (2 * math.pi) - math.pi) / .19) ** 2)
                         for c0, f, g, k in ((.35, 1, .4, .36), (5.5, 2, 1.7, .30), (1.2, 1, 2.6, .28)))
            rr = 1 - crease
            rad, h = 31 * rr, lerp(43, 39, .5 - .5 * c) * rr
            w = 80 + rad * math.cos(a) + (6 if a > math.pi else 0) * abs(math.sin(a))
            f = 66 + rad * math.cos(a) + (14 if a > math.pi else 0) * abs(math.sin(a))
            b = 63 + rad * math.cos(a)
            cy = 505 + 10 * max(0, c) ** 2 - 6 * abs(s) - 7 * max(0, -c)
            dip = 12 * max(0, c) ** 3 * max(0, math.sin(a))
            row.append(pt(w * s, 4 - (f if c > 0 else b) * c, cy - h * math.sin(a) + dip))
        rows.append(row)
    grid(rows, 'scarf', W, closed=True, ring=True, smooth=80)
    # two long torn tails thrown over the back
    for tail in ((-8, 0, 27, 45, [(-4, 58, 466), (-6, 94, 474), (-6, 116, 520), (-6, 134, 600), (-7, 158, 690), (-10, 178, 780), (-14, 206, 862)], (24, -34, 4)),
                 (-40, 1, 24, 37, [(-30, 58, 470), (-36, 90, 480), (-48, 110, 530), (-68, 128, 610), (-86, 154, 690), (-102, 182, 764), (-118, 212, 818)], (-10, -22, 26))):
        _, k, w0, w1, line, torn = tail
        path = spline([V(*p) for p in line], n=3)
        L = len(path) - 1
        us = [i / 8 * 2 - 1 for i in range(9)]
        rows = []
        for i, p in enumerate(path):
            t = i / L
            w = lerp(w0, w1, t ** .8)
            row = []
            for u in us:
                bow = -6 * (u * u) + 6 * math.sin(u * 3.4 + t * 6 + k * 2) * t
                drop = 0
                if t > .80:  # swallow-tail tear
                    e = (t - .80) / .20
                    drop = e * e * (torn[1] * math.exp(-((u - .1) / .38) ** 2) + lerp(torn[2], torn[0], (u + 1) / 2))
                row.append(pt(p.x + u * w, p.y + bow, p.z + drop))
            rows.append(row)
        grid(rows, 'scarf', lambda p: top4({B('Spine2'): clamp((p.z - .84) / .2) + .15, B('Spine1'): .5 * (1 - clamp((p.z - .84) / .2)), B('Spine'): .25 * (1 - clamp((p.z - .84) / .2))}), thick=.0065, inner='scarf_dark', smooth=70)


# ------------------------------------------------------------------ shoulders, arms, legs
def dome(cx, cd, rim, rx, ry, height, dip, mat, weights, s, lean=0, inner='steel_dark'):
    """Rounded pauldron cap; its rim hangs lowest at the front and back."""
    n, m, rows = 32, 9, []
    for i in range(m + 1):
        a = lerp(.06, 1, i / m) * math.pi / 2
        r, h = math.sin(a) ** .86, math.cos(a) ** .9
        row = []
        for j in range(n):
            t = 2 * math.pi * j / n
            c, sn = math.cos(t), math.sin(t)
            y = rim - height * h + dip * abs(c) ** 1.6 * r ** 3
            row.append(pt(s * (cx + rx * r * q_(sn, 2.2) - lean * h), cd - ry * r * q_(c, 2.2), y))
        rows.append(row)
    p = grid(rows, mat, weights, closed=True, thick=.007, inner=inner, smooth=60)
    cap = [rows[0][j] for j in range(n)]
    add(cap + [sum(cap, Vector()) / n + V(0, 0, .0006)], [(j, (j + 1) % n, n) for j in range(n)], mat, weights, smooth=80)
    return p, rows[-1]


def shoulder_w(s):
    acc = {}
    for p, w in SOURCE['Steel']:
        if p.x * s > .17 and p.z > 1.0:
            for b, k in w.items():
                acc[b] = acc.get(b, 0) + k
    return top4(acc)


def build_shoulders():
    # right: steel with two gold horns and a second lame
    w = shoulder_w(-1)
    cap, rim = dome(157, 16, 580, 66, 78, 101, 26, 'steel', w, -1, lean=6)
    tube([p + V(0, 0, .001) for p in rim], CORD * 1.15, 'gold', w, closed=True, sides=7)
    lame = []
    for y, r, o in ((574, .95, 0), (590, .985, 0), (606, .97, 0), (616, .93, 0), (619, .90, 0)):
        lame.append([pt(-(162 + 64 * r * q_(math.sin(t), 2.2)), 16 - 76 * r * q_(math.cos(t), 2.2), y + 24 * abs(math.cos(t)) ** 1.6) for t in [2 * math.pi * j / 40 for j in range(40)]])
    grid(lame, 'steel', w, closed=True, thick=.006, inner='steel_dark', smooth=50, back=False)
    surf = bvh(cap)
    for (x, y), tip, r in (((-186, 500), (-196, 426), 21), ((-133, 482), (-117, 406), 20)):
        base = surf.find_nearest(pt(x, 8, y))[0]
        a, b = base, pt(tip[0], 8, tip[1])
        ax = (b - a).normalized()
        a = a - ax * .012
        path = [a.lerp(b, i / 9) + V(-.006 if x < -160 else .004, 0, 0) * math.sin(i / 9 * math.pi) for i in range(10)]
        tube(path, [max(.0008, r * M * (1 - (i / 9) ** 1.25)) for i in range(10)], 'gold', w, sides=12, ends=False)
        c = a + ax * .015
        u = ax.cross(V(0, 1, 0)).normalized()
        v = ax.cross(u)
        tube([c + (u * math.cos(k * math.pi / 8) + v * math.sin(k * math.pi / 8)) * r * M * .98 for k in range(16)], .0042, 'steel_light', w, closed=True, sides=6)
    for d in (-1, 1):
        q, nn, _, _ = surf.find_nearest(pt(-158, 16 + d * 90, 540))
        nn = nn if nn.dot(q - pt(-157, 16, 560)) > 0 else -nn
        u = nn.cross(V(0, 0, 1)).normalized()
        ellipsoid(q, (u, nn.cross(u), nn), (.0098, .0098, .006), 'gold', w, 14, 8)
    # left: plain leather
    w = shoulder_w(1)
    _, rim = dome(153, 16, 564, 58, 74, 94, 20, 'vest', w, 1, lean=8, inner='vest_in')
    tube(rim, CORD, 'gold', w, closed=True, sides=8)


def build_vambraces():
    for s, n in SIDES:
        W = {B(n + 'ForeArm'): 1}
        el, wr = joint(n + 'ForeArm'), joint(n + 'Hand')
        L = (wr - el).length
        ax = (wr - el) / L
        u = V(s, 0, 0)
        u = (u - ax * u.dot(ax)).normalized()  # outwards
        v = ax.cross(u).normalized()
        v = v if v.y < 0 else -v  # forwards
        arm_ = [p - el for name in ('Gloves', 'Cloth') for p, _ in SOURCE[name] if p.x * s > .2 and p.z > .7]

        def section(t):
            """Centre and half axes of the arm itself, so the steel always clears it."""
            near = [p for p in arm_ if abs(p.dot(ax) / L - t) < .10]
            a, b = [p.dot(u) for p in near], [p.dot(v) for p in near]
            return (max(a) + min(a)) / 2, (max(a) - min(a)) / 2, (max(b) + min(b)) / 2, (max(b) - min(b)) / 2
        raw = [(t, *section(t)) for t in (.04, .28, .52, .76, .93)]
        # an even taper reads as forged metal, not as a tight sleeve
        fit = [(t, a, max(r, lerp(.050, .037, t)), b, max(d, lerp(.052, .041, t))) for t, a, r, b, d in raw]

        def ring(t, off, arch=0, k=28):
            a, r, b, d = interp(fit, t)
            out = []
            for j in range(k):
                q = 2 * math.pi * j / k
                out.append(el + ax * (t * L - arch * math.cos(q)) + u * (a + math.cos(q) * (r + off)) + v * (b + math.sin(q) * (d + off)))
            return out
        prof = [(.03, .001, .014), (.05, .006, .014), (.28, .005, .009), (.52, .005, .003), (.76, .005, 0), (.92, .0055, -.004), (.94, .001, -.004)]
        steel = grid([ring(*p) for p in prof], 'steel', W, closed=True, thick=.005, inner='steel_dark', smooth=60)
        tube(ring(.045, .0065, .014), CORD, 'gold', W, closed=True, sides=7)
        tube(ring(.93, .006, -.004), CORD, 'gold', W, closed=True, sides=7)
        strap(ring(.50, .006, .003, 9), .016, bvh(steel), 'leather', W, h=.0045, thick=.005, core=sum(ring(.5, 0), Vector()) / 28, edge='leather_dark')
        for ts in ((.12, .24, .36), (.62, .74, .84)):  # raised ridge down the outside
            tube([ring(t, .0055)[0] for t in ts], .0028, 'steel_light', W, sides=6)


LEG = [(1070, 62, 70, 74), (1134, 63, 71, 76), (1182, 59, 62, 74), (1230, 51, 47, 70), (1286, 46, 40, 68), (1334, 46, 41, 70), (1374, 50, 56, 72), (1400, 50, 74, 72)]


def build_legs():
    for s, n in SIDES:
        shin, knee = {B(n + 'Leg'): 1}, {B(n + 'Leg'): .6, B(n + 'UpLeg'): .4}
        cx, cd = s * 106, 9
        # turned-down cuff with a gold hem
        rows = []
        for y, o in ((1149, 2), (1147, 8), (1152, 12), (1175, 11), (1198, 9.5), (1210, 9), (1212, 5)):
            rows.append([around(interp(LEG, y), 12 * j, y - 5 * math.cos(math.radians(24 * j)), 2.3, cx, cd, o) for j in range(30)])
        grid(rows, 'leather_light', shin, closed=True, smooth=60)
        tube([around(interp(LEG, 1208), 12 * j, 1208 - 5 * math.cos(math.radians(24 * j)), 2.3, cx, cd, 9.5) for j in range(30)], CORD, 'gold', shin, closed=True)
        # greave, then the knee plate over it
        wrap(LEG, 57, lambda u: 1190, lambda u: lerp(1376, 1346, abs(u)), 'steel', 'steel_light', shin, cx, cd, off=7, ridge=13, narrow=.2)
        wrap(LEG, 62, lambda u: 1100 + 36 * abs(u) ** 1.5, lambda u: lerp(1250, 1196, abs(u)), 'steel_light', 'steel', knee, cx, cd, off=15, ridge=16, narrow=.32)
        top = [around(interp(LEG, 1100 + 36 * abs(u) ** 1.5), u * 62, 1100 + 36 * abs(u) ** 1.5, 2.3, cx, cd, 15 + 16 * (1 - abs(u))) for u in [i / 8 - 1 for i in range(17)]]
        tube(top, CORD * 1.1, 'gold', knee)
        tube([around(interp(LEG, y), 0, y, 2.3, cx, cd, 31.5) for y in (1122, 1150, 1180, 1205, 1226)], .0032, 'steel_light', knee, sides=6)
        tube([around(interp(LEG, y), 0, y, 2.3, cx, cd, 20.5) for y in range(1256, 1362, 21)], .0030, 'steel_light', shin, sides=6)


# ------------------------------------------------------------------ run
build_head()
if STAGE >= 2:
    build_hair()
build_body()
if STAGE < 3:
    loft(TORSO, 'shirt', TORSO_W, n=56, wob=fold)
else:
    build_torso()
    build_belts()
    build_skirt()
    build_scarf()
    build_shoulders()
    build_vambraces()
    build_legs()
finish('Berserker', list(atlas.COLORS), TMP + '/berserker_color.png', TMP + '/berserker_mr.png', OUT)
