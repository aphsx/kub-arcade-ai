"""Sylva's hawk-wing recurve bow (Blender 5, headless). Origin at the grip, bow along X, string towards +Y (-Z in the .glb).

    python scripts/blender/ranger_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_ranger_bow.py -- <tmp> public/models/riftborn/Ranger_Bow_v1.glb

Traced from docs/concepts/characters/ranger-weapon-palette.png: grip centre at (460, 550), string on x=632.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
import ranger_atlas as atlas

TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
K = .00204
at = lambda x, y, d=0: V((550 - y) * K, (x - 460) * K, d)
NO = {}
half = [(634, 88, 7), (616, 106, 11), (582, 138, 16), (541, 188, 20), (500, 254, 23), (464, 318, 26), (440, 372, 27), (430, 420, 26), (438, 478, 24), (452, 518, 23), (460, 550, 23)]
line = half + [(x, 1100 - y, w) for x, y, w in half[-2::-1]]
path = spline(line, n=3)
n = len(path)
rows = []
for i, p in enumerate(path):
    a, b = path[max(0, i - 1)], path[min(n - 1, i + 1)]
    t = Vector((b.x - a.x, b.y - a.y)).normalized()
    s = Vector((-t.y, t.x))
    d = .016 + .016 * clamp(p.z / 26) ** 2  # half thickness across the bow
    rows.append([at(p.x + s.x * p.z * q, p.y + s.y * p.z * q, d * e) for q, e in ((-1, -.25), (-1, .25), (-.62, .85), (0, 1), (.62, .85), (1, .25), (1, -.25), (.62, -.85), (0, -1), (-.62, -.85))])
grid(rows, lambda i, j: 'wood_dark' if j in (0, 5) else 'wood', NO, closed=True, caps=True, smooth=45)
side = lambda x, y, w, k: at(x + k * w, y)
for m in (lambda y: y, lambda y: 1100 - y):
    # nock ring and gold bands
    for x, y, w, r in ((606, 116, 15, .0085), (430, 402, 29, .0075), (445, 486, 27, .0075)):
        i = min(range(n), key=lambda k: (path[k].x - x) ** 2 + (path[k].y - m(y)) ** 2)
        i = max(1, min(n - 2, i))
        t = Vector((path[i + 1].x - path[i - 1].x, path[i + 1].y - path[i - 1].y)).normalized()
        s = Vector((-t.y, t.x))
        c = path[i]
        tube([at(c.x + s.x * w * math.cos(q * math.pi / 8), c.y + s.y * w * math.cos(q * math.pi / 8), .036 * (w / 27) * math.sin(q * math.pi / 8)) for q in range(16)], r, 'gold', NO, closed=True, sides=7)
    for f in (-1, 1):  # gold studs on both faces
        d = lambda k, h: [at(436 + a * k, m(444 + b * k), f * h) for a, b in ((0, -24), (17, 0), (0, 24), (-17, 0))]
        add(d(1, .026) + d(1, .036) + d(.35, .047), [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4 + i, 4 + (i + 1) % 4, 8 + (i + 1) % 4, 8 + i) for i in range(4)] + [(8, 9, 10, 11)], 'gold', NO, smooth=10)
    # hawk wing: three overlapping rows of feathers on both sides of the limb
    for layer, (mat, hh, feathers) in enumerate((
            ('feather_dark', .020, [((512, 215), (505, 110), 24), ((490, 250), (414, 146), 27), ((470, 290), (358, 206), 27), ((452, 330), (334, 276), 24)]),
            ('feather', .029, [((516, 212), (486, 146), 20), ((496, 246), (424, 186), 23), ((474, 288), (378, 240), 23), ((456, 328), (362, 296), 20)]),
            ('feather_light', .037, [((516, 214), (482, 180), 15), ((496, 250), (446, 220), 17), ((474, 292), (412, 268), 17), ((456, 330), (398, 316), 15)]))):
        for root, tip, w in feathers:
            a, b = Vector(root), Vector(tip)
            ax = (b - a).normalized()
            sd = Vector((-ax.y, ax.x))
            for f in (-1, 1):
                rows = []
                for i in range(8):
                    t = i / 7
                    ww = w * (.62 + .38 * math.sin(math.pi * min(1, t * 1.15))) * (1 - max(0, (t - .62) / .38) ** 1.8) + .3
                    c = a.lerp(b, t)
                    lift = hh * (1 - .45 * t * t)
                    rows.append([at(c.x + sd.x * ww * u, m(c.y + sd.y * ww * u), f * (lift + .005 * (1 - abs(u)))) for u in (-1, -.35, 0, .35, 1)])
                grid(rows, mat, NO, thick=.006, smooth=40)
    # string loop
    tube([at(632, m(100)), at(633, m(120)), at(632, m(150))], .0055, 'string', NO, sides=6)
# leather grip with a spiral wrap
gx = lambda y: 460 - 6 * ((y - 550) / 62) ** 2
grip = [[at(gx(y) + 27 * r * math.cos(q * math.pi / 8), y, .040 * r * math.sin(q * math.pi / 8)) for q in range(16)] for y, r in ((486, .9), (490, 1), (520, 1.04), (550, 1.05), (580, 1.04), (610, 1), (614, .9))]
grid(grip, 'wrap', NO, closed=True, smooth=50)
tube([at(gx(y) + 28.5 * math.cos(q), y, .042 * math.sin(q)) for y, q in [(lerp(494, 606, i / 72), i / 72 * 6 * 2 * math.pi) for i in range(73)]], .0040, 'wrap_dark', NO, sides=5)
tube([at(632, 96), at(632, 550), at(632, 1004)], .0042, 'string', NO, sides=6)
finish('Ranger_Bow', list(atlas.BOW), TMP + '/ranger_bow_color.png', TMP + '/ranger_bow_mr.png', OUT, weapon=True)
