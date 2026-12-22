"""Mirelle's horn staff and spellbook (Blender 5, headless), one per run.

    python scripts/blender/summoner_weapon_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_summoner_weapons.py -- <tmp> public/models/riftborn/Summoner_Staff_v1.glb staff
    blender -b --factory-startup -P scripts/blender/build_summoner_weapons.py -- <tmp> public/models/riftborn/Summoner_Book_v1.glb book

Traced from docs/concepts/characters/summoner-weapon-palette.png. Sizes are weapon-slot units (the slot shows them at
about 0.56 of the body's metres). Staff: origin at the grip, +Z up the haft (+Y in the .glb). Book: origin at its
centre, top at +Z (+Y), front cover facing -Y (+Z).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
import summoner_weapon_atlas as atlas

TMP, OUT, WHAT = sys.argv[sys.argv.index('--') + 1:][:3]
NO = {}
XYZ = (V(1, 0, 0), V(0, 0, 1), V(0, 1, 0))


def torus(c, r, thick, mat, n=32, sides=8, axis='z'):
    ring = [2 * math.pi * k / n for k in range(n)]
    tube([c + (V(math.cos(a), math.sin(a), 0) if axis == 'z' else V(math.cos(a), 0, math.sin(a))) * r for a in ring], thick, mat, NO, closed=True, sides=sides)


def staff():
    K = 2.4 / 1025
    cx, grip = 360, 640
    at = lambda x, y, d=0: V((x - cx) * K, d * K, (grip - y) * K)
    turn = lambda prof, mat, n=14, **kw: grid([[at(cx + r * math.cos(2 * math.pi * j / n), y, r * math.sin(2 * math.pi * j / n)) for j in range(n)] for y, r in prof],
                                              mat, NO, closed=True, caps=True, **{'smooth': 45, **kw})
    # haft, teal grip, gold rings and foot
    turn([(338, 13.5), (520, 12.5), (1040, 12)], 'wood')
    turn([(574, 12), (578, 14.4), (700, 14.4), (704, 12)], 'wrap')
    turns = 5
    tube([at(cx, lerp(582, 696, i / 44)) + V(math.cos(i / 44 * turns * 2 * math.pi), math.sin(i / 44 * turns * 2 * math.pi), 0) * 14.2 * K for i in range(45)], 1.7 * K, 'wrap_dark', NO, sides=5)
    for y in (570, 708):
        turn([(y - 7, 12), (y - 5.5, 17), (y - 2, 19.5), (y + 2, 19.5), (y + 5.5, 17), (y + 7, 12)], 'gold')
    turn([(1010, 12), (1012, 17), (1018, 18), (1024, 16), (1050, 15), (1064, 10), (1070, 2)], 'gold')
    # socket under the horns
    turn([(312, 25), (326, 25), (338, 20), (346, 20), (349, 23), (357, 23), (360, 20), (368, 18.5), (371, 13)], 'gold')
    # crescent of two horns: one thick, rounded body that tapers into the tips
    half = [(319, 47, .8), (306, 62, 8.5), (283, 84, 17.5), (263, 114, 24), (252, 152, 28), (252, 192, 31), (262, 232, 34), (286, 268, 36), (322, 291, 36)]
    pts = spline([V(*p) for p in half + [(360, 298, 35)] + [(2 * cx - x, y, w) for x, y, w in half[::-1]]], n=4)
    tube([at(p.x, p.y) for p in pts], [max(.8, p.z) * K for p in pts], 'gold', NO, sides=13, flat=.74, ends=False)
    for s in (-1, 1):  # two raised bands low on each horn
        for i in (2.9, 5.1):
            q = pts[round(i * 3) + 3]
            a, b = pts[round(i * 3) + 2], pts[round(i * 3) + 4]
            t = V(b.x - a.x, b.y - a.y, 0).normalized()
            nrm = V(-t.y, t.x, 0)
            ring = []
            for j in range(16):
                g = 2 * math.pi * j / 16
                x, y = q.x + nrm.x * q.z * math.cos(g), q.y + nrm.y * q.z * math.cos(g)
                ring.append(at(x if s < 0 else 2 * cx - x, y, q.z * .74 * math.sin(g)))
            tube(ring, 3.6 * K, 'gold_light', NO, closed=True, sides=6)
    # rune crystal: a clean six-sided gem
    prof = [(278, 34), (258, 48), (196, 50), (168, 36), (146, 1)]
    rows = [[at(cx + r * math.cos(math.radians(60 * j + 30)), y, r * .86 * math.sin(math.radians(60 * j + 30))) for j in range(6)] for y, r in prof]
    tone = {0: 'rune_dark', 1: 'rune', 2: 'rune_light', 3: 'rune_light'}
    grid(rows, lambda i, j: tone[i] if (j % 3 != 1 or i != 1) else 'rune_light', NO, closed=True, caps=True, smooth=8)
    # coral gem on a gold seat, both faces
    for s in (-1, 1):
        c = at(cx, 303, s * 27)
        torus(c, 16.5 * K, 4 * K, 'gold_light', n=16, sides=6, axis='y')
        ellipsoid(c, XYZ, (15.5 * K, 15.5 * K, 9 * K), 'coral', NO, 14, 7)
    # ribbon tied under the socket, one tail in front of the other
    torus(at(cx, 382), 15.5 * K, 4.6 * K, 'coral', n=14, sides=6)
    ellipsoid(at(cx + 17, 383, -3), XYZ, (9 * K, 10 * K, 9 * K), 'coral', NO, 12, 8)
    for path, w, d in (([(374, 384, 4), (392, 418, 11), (412, 456, 17), (416, 500, 16), (406, 556, 1)], 1, -5), ([(372, 386, 4), (384, 420, 9), (392, 460, 12), (388, 496, 10), (376, 524, 1)], 1, 8)):
        rows = []
        line = spline([V(*p) for p in path], n=4)
        for i, p in enumerate(line):
            t = i / (len(line) - 1)
            rows.append([at(p.x + u * p.z * w, p.y + 5 * u * t, d + 6 * math.sin(t * 5 + u * 1.3) + 2.5 * (1 - u * u)) for u in (-1, -.5, 0, .5, 1)])
        grid(rows, 'coral', NO, thick=3.4 * K, inner='coral_dark', smooth=60)


def book():
    K = .46 / 480
    at = lambda x, y, d=0: V((x - 900) * K, d * K, (540 - y) * K)

    def rounded(x0, y0, x1, y1, r, n=4):
        out = []
        for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
            out += [(cx + r * math.cos(math.radians(a0 + 90 * k / n)), cy + r * math.sin(math.radians(a0 + 90 * k / n))) for k in range(n + 1)]
        return out
    T = 56  # half thickness of the closed book
    plan = rounded(712, 300, 1100, 780, 16)
    for s in (-1, 1):  # covers, soft on the outside
        solid(plan, 15, lambda x, y, h: at(x, y, s * (T - 15 + h)), 'cover', NO, 6, smooth=50)
    # rounded spine with raised gold bands
    arc = lambda y, r, f=1: [at(722 - 30 * f * math.sin(a) * r, y, -math.cos(a) * T * r) for a in [math.pi * k / 12 for k in range(13)]]
    grid([arc(y, r) for y, r in ((300, .94), (304, 1), (776, 1), (780, .94))], 'cover_dark', NO, thick=12 * K, inner='cover_dark', smooth=60)
    for y in (358, 540, 722):
        tube(arc(y, 1.02), 5.5 * K, 'gold', NO, sides=7)
    # page block with a few leaf lines on the open edges
    D = T - 14
    sq = lambda k, y: [at(720, y, -k), at(1084, y, -k), at(1084, y, k), at(720, y, k)]
    grid([sq(D, 312), sq(D, 768)], 'page', NO, closed=True, caps=True, smooth=10)
    for d in (-26, -9, 9, 26):
        tube([at(724, 311.5, d), at(1084.5, 311.5, d), at(1084.5, 768.5, d), at(724, 768.5, d)], 1.6 * K, 'page_line', NO, sides=5, ends=False)
    for s in (-1, 1):
        f = s * T
        # frame line, corner plates
        frame = rounded(738, 330, 1068, 750, 10, 3)
        tube([at(x, y, f) for x, y in frame], 5 * K, 'gold', NO, closed=True, sides=7)
        for x, y, u, v in ((1103, 297, -1, 1), (1103, 783, -1, -1)):
            tri = [(x, y), (x + 66 * u, y), (x + 56 * u, y + 16 * v), (x + 34 * u, y + 24 * v), (x + 24 * u, y + 34 * v), (x + 16 * u, y + 56 * v), (x, y + 66 * v)]
            solid(tri, 9, lambda a, b, h: at(a, b, s * (T - 3 + h)), 'gold', NO, 2.5, smooth=40)
        # rune ring, six-pointed star, coral gem
        tube([at(900 + 104 * math.cos(2 * math.pi * k / 40), 540 + 104 * math.sin(2 * math.pi * k / 40), f) for k in range(40)], 5.5 * K, 'rune', NO, closed=True, sides=7)
        rim = [(900 + r * math.sin(math.radians(30 * k)), 540 - r * math.cos(math.radians(30 * k))) for k in range(12) for r in ((88 if k % 2 == 0 else 45),)]
        rows = [[at(x, y, s * (T - 2)) for x, y in rim], [at(x, y, s * (T + 3)) for x, y in rim], [at(900 + (x - 900) * .3, 540 + (y - 540) * .3, s * (T + 13)) for x, y in rim]]
        grid(rows, lambda i, j: 'rune' if i == 0 or j % 2 else 'rune_light', NO, closed=True, caps=True, smooth=8)
        torus(at(900, 540, s * (T + 11)), 25 * K, 4 * K, 'gold_light', n=20, sides=6, axis='y')
        ellipsoid(at(900, 540, s * (T + 10)), XYZ, (24 * K, 24 * K, 12 * K), 'coral', NO, 14, 7)
    # clasp folded round the fore-edge
    w = [(1040, T + 1), (1040, T + 9), (1110, T + 9), (1120, T), (1120, -T), (1110, -T - 9), (1040, -T - 9), (1040, -T - 1)]
    inn = [(1044, T - 2), (1060, T - 2), (1100, T - 2), (1106, T - 8), (1106, -T + 8), (1100, -T + 2), (1060, -T + 2), (1044, -T + 2)]
    prof = lambda src, y: [at(x, y, d) for x, d in src]
    grid([prof(inn, 503), prof(w, 503), prof(w, 577), prof(inn, 577)], 'gold', NO, smooth=30)
    for s in (-1, 1):
        ellipsoid(at(1066, 540, s * (T + 9)), XYZ, (10 * K, 10 * K, 5 * K), 'gold_light', NO, 12, 6)
    ellipsoid(at(1120, 540, 0), (V(0, 1, 0), V(0, 0, 1), V(1, 0, 0)), (15 * K, 20 * K, 7 * K), 'coral', NO, 14, 7)


dict(staff=staff, book=book)[WHAT]()
finish('Summoner_' + WHAT.capitalize(), list(atlas.COLORS), TMP + '/summoner_weapon_color.png', TMP + '/summoner_weapon_mr.png', OUT, weapon=True)
