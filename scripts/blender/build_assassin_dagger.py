"""Kage's crescent dagger (Blender 5, headless). Origin at the grip, +Z up the blade (+Y in the .glb), edge towards +X.
The game puts one in each hand (equipmentVisuals.ts).

    python scripts/blender/assassin_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_assassin_dagger.py -- <tmp> public/models/riftborn/Assassin_Dagger_v1.glb

Traced from the right-hand drawing in docs/concepts/characters/assassin-weapon-palette.png: grip on x=850, y=757.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
import assassin_atlas as atlas

TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
K = .00118
at = lambda x, y, d=0: V((x - 850) * K, d, (757 - y) * K)
NO = {}
circle = lambda y, r, n=14: [at(850, y) + V(r * math.cos(2 * math.pi * j / n), r * .8 * math.sin(2 * math.pi * j / n), 0) for j in range(n)]
grid([circle(y, r) for y, r in ((676, .021), (757, .0235), (832, .021))], 'wrap', NO, closed=True, caps=True, smooth=60)
tube([at(850, lerp(692, 824, i / 72)) + V(.0232 * math.cos(i / 72 * 11 * math.pi), .0232 * .8 * math.sin(i / 72 * 11 * math.pi), 0) for i in range(73)], .0026, 'wrap_dark', NO, sides=5)
tube([at(850 + 28 * math.cos(2 * math.pi * j / 24), 864 + 28 * math.sin(2 * math.pi * j / 24)) for j in range(24)], .0125, 'steel', NO, closed=True, sides=10)
tube(circle(829, .021), .004, 'steel_dark', NO, closed=True, sides=6)

# guard: a gold crescent with raised horns
top = spline([V(782, 620, 0), V(806, 634, 0), V(852, 648, 0), V(900, 641, 0), V(930, 632, 0)], n=4)
low = spline([V(784, 640, 0), V(794, 670, 0), V(850, 688, 0), V(908, 677, 0), V(927, 640, 0)], n=4)
rows = []
for a, b in zip(top, low):
    r = []
    for t, h in ((0, .010), (.18, .021), (.5, .026), (.82, .021), (1, .010)):
        r.append((a.lerp(b, t), h))
    rows.append([at(p.x, p.y, -h) for p, h in r] + [at(p.x, p.y, h) for p, h in r[::-1]])
grid(rows, 'gold', NO, closed=True, caps=True, smooth=40)

# blade: spine, inner line of the edge, cutting edge, all from the guard to the tip
spine = spline([V(819, 645, 0), V(829, 540, 0), V(831, 440, 0), V(820, 330, 0), V(792, 252, 0), V(763, 188, 0)], n=5)
line = spline([V(859, 645, 0), V(880, 540, 0), V(882, 450, 0), V(864, 340, 0), V(822, 262, 0), V(763, 188, 0)], n=5)
edge = spline([V(879, 645, 0), V(912, 545, 0), V(919, 450, 0), V(904, 320, 0), V(850, 248, 0), V(763, 188, 0)], n=5)
rows = []
n = len(spine)
for i, (a, b, c) in enumerate(zip(spine, line, edge)):
    k = max(.03, 1 - (i / (n - 1)) ** 4)
    sec = [(a, .002), (a.lerp(b, .25), .0085), (a.lerp(b, .6), .012), (b, .0105), (b.lerp(c, .02), .0125), (b.lerp(c, .55), .008), (c, .0006)]
    rows.append([at(p.x, p.y, -h * k) for p, h in sec] + [at(p.x, p.y, h * k) for p, h in sec[::-1]])
mats = ['steel_dark', 'steel', 'steel', 'edge', 'edge', 'edge', 'edge']
grid(rows, lambda i, j: (mats + ['edge', 'edge', 'edge', 'steel', 'steel', 'steel_dark', 'steel_dark'])[j], NO, closed=True, caps=True, smooth=28)
finish('Assassin_Dagger', list(atlas.DAGGER), TMP + '/assassin_dagger_color.png', TMP + '/assassin_dagger_mr.png', OUT, weapon=True)
