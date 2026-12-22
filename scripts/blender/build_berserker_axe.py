"""Bram's two-handed battle axe (Blender 5, headless). Origin at the grip, +Z up the haft (+Y in the .glb).

    python scripts/blender/berserker_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_berserker_axe.py -- <tmp> public/models/riftborn/Berserker_Axe_v2.glb

Traced from docs/concepts/characters/berserker-weapon-palette.png: haft on x=660, grip centre at y=830.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
import berserker_atlas as atlas

TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
K = .00123
at = lambda x, y, d=0: V((x - 660) * K, d, (830 - y) * K)
NO = {}

# haft, wrapped grip, pommel
circle = lambda y, r, n=14: [at(660, y) + V(r * math.cos(2 * math.pi * j / n), r * math.sin(2 * math.pi * j / n), 0) for j in range(n)]
grid([circle(y, .0215) for y in (380, 700)], 'wood', NO, closed=True, smooth=60)
grid([circle(y, .0215) for y in (958, 1035)], 'wood', NO, closed=True, smooth=60)
grid([circle(y, r) for y, r in ((698, .0215), (700, .0245), (830, .0245), (958, .0245), (960, .0215))], 'wrap', NO, closed=True, smooth=40)
turns = 8.5
tube([at(660, lerp(704, 955, i / 102)) + V(.0238 * math.cos(i / 102 * turns * 2 * math.pi), .0238 * math.sin(i / 102 * turns * 2 * math.pi), 0) for i in range(103)], .0028, 'wrap_dark', NO, sides=5)
ellipsoid(at(660, 1055), (V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)), (.0375, .0375, .0375), 'gold', NO, 18, 12)
tube(circle(1026, .024), .0045, 'gold', NO, closed=True, sides=6)

# gold socket
box = lambda x0, x1, y, d: [at(x0, y, -d), at(x1, y, -d), at(x1, y, d), at(x0, y, d)]


def bevel(q, k):
    out = []
    for i in range(4):
        a, b, c = q[i - 1], q[i], q[(i + 1) % 4]
        out += [b + (a - b).normalized() * k, b + (c - b).normalized() * k]
    return out


rows = []
for y, g, d in ((212, -5, .034), (217, 0, .040), (378, 0, .044), (384, -5, .038)):
    t = (y - 212) / 172
    rows.append(bevel(box(lerp(620, 612, t) - g, lerp(700, 708, t) + g, y, d), .009))
grid(rows, 'gold', NO, closed=True, caps=True, smooth=25)
for s in (-1, 1):  # ember diamond on both faces
    d = [at(660 + a, 296 + b, s * .041) for a, b in ((0, -37), (30, 0), (0, 37), (-30, 0))]
    e = [at(660 + a * .45, 296 + b * .45, s * .060) for a, b in ((0, -37), (30, 0), (0, 37), (-30, 0))]
    add(d + e, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4, 5, 6, 7)], 'gem', NO, smooth=5)
# top spike
grid([bevel(box(660 - w, 660 + w, y, w * K * .9), .004 * w / 24) for y, w in ((214, 25), (212, 24), (160, 12.5), (107, .6))], 'steel', NO, closed=True, caps=True, smooth=25)

# blades: rings run round the section, columns from the socket out to the ember edge
curve = lambda pts, n=4: spline([V(*p, 0) for p in pts], n=n)
inner = curve([(894, 112), (870, 160), (868, 200), (884, 285), (870, 370), (870, 430), (894, 474)], 3)
outer = curve([(897, 106), (924, 160), (944, 216), (953, 283), (944, 352), (924, 416), (897, 481)], 3)
n = len(inner)
for s in (-1, 1):
    X = lambda x: 660 + s * (x - 660)
    rows, mats = [], []
    cols = [(0, .024), (.18, .022), (.40, .020), (.62, .018), (.82, .016), (1, .0145), (1.0001, .0165), (1.45, .011), (2, .0006)]
    for c, th in cols:
        front, back = [], []
        for i in range(n):
            t = 2 * i / (n - 1) - 1
            root = V(690, lerp(214, 379, i / (n - 1)), 0)
            if c <= 1.0001:
                p = root.lerp(inner[i], min(c, 1))
                p.y += -t * 13 * math.sin(min(c, 1) * math.pi) * abs(t)  # swept-in neck
            else:
                p = inner[i].lerp(outer[i], c - 1)
            h = th * (1 - .75 * abs(t) ** 5)
            front.append(at(X(p.x), p.y, -h))
            back.append(at(X(p.x), p.y, h))
        rows.append(front + back[::-1])
    grid(rows, lambda i, j: 'edge' if i >= 5 else 'steel', NO, closed=True, caps=True, smooth=28)
    for f in (-1, 1):  # gold bands
        pts = []
        for i in range(13):
            t = i / 6 - 1
            x = 748 + 28 * (1 - t * t)
            pts.append(at(X(x), 296 + 97 * t, f * (.0205 * (1 - .75 * abs(t) ** 5) + .001)))
        tube(pts, .0062, 'gold', NO, sides=6)
finish('Berserker_Axe', list(atlas.AXE), TMP + '/berserker_axe_color.png', TMP + '/berserker_axe_mr.png', OUT, weapon=True)
