"""Lyra's star-ring staff (Blender 5, headless). Origin at the grip, +Z up the shaft (+Y in the .glb).

    python scripts/blender/mage_staff_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_mage_staff.py -- <tmp> public/models/riftborn/Mage_Staff_v1.glb

Traced from docs/concepts/characters/mage-weapon-palette.png: shaft on x=660, ring centre at y=206, grip centre at
y=740. Sizes are weapon-slot units (the slot shows them at about 0.56 of the body's metres): 2.5 long, 1.39 m on her.
The head is drawn at 90 % so that the ring clears her hat.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import *  # noqa: F403
import mage_staff_atlas as atlas

TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
K, CX, CY, GRIP, HEAD_K = 2.5 / 1092, 660, 206, 740, .9
NO = {}
at = lambda x, y, d=0: V((x - CX) * K, d * K, (GRIP - y) * K)
head = lambda x, y, d=0: at(CX + (x - CX) * HEAD_K, 345 + (y - 345) * HEAD_K, d * HEAD_K)  # the ring's foot stays put
TAU = 2 * math.pi


def turn(prof, mat, n=16, **kw):
    return grid([[at(CX + r * math.cos(TAU * j / n), y, r * math.sin(TAU * j / n)) for j in range(n)] for y, r in prof], mat, NO, closed=True, caps=True, **{'smooth': 42, **kw})


def star(cx, cy, points, r, r_in, depth, light, dark, slab=0):
    """Double-sided faceted star: each point has a lit and a shaded half. slab: half thickness of its rim."""
    n = points * 2
    ring = []
    for k in range(n):
        a = TAU * k / n
        q = (r if isinstance(r, (int, float)) else r[k // 2 % len(r)]) if k % 2 == 0 else r_in
        ring.append((cx + q * math.sin(a), cy - q * math.cos(a)))
    # the rim is as thick as the ring where it wraps it and thins out towards the free points
    rim = [slab * (1 - .78 * clamp((math.hypot(x - CX, y - CY) - 136) / 26)) for x, y in ring]
    vs = [head(x, y, -h) for (x, y), h in zip(ring, rim)] + [head(x, y, h) for (x, y), h in zip(ring, rim)] + [head(cx, cy, -depth), head(cx, cy, depth)]
    faces, mats = [], []
    for s in (0, 1):
        for k in range(n):
            faces.append((s * n + k, s * n + (k + 1) % n, 2 * n + s))
            mats.append(light(k) if callable(light) else light if k % 2 else dark)
    for k in range(n) if slab else ():
        faces.append((k, (k + 1) % n, n + (k + 1) % n, n + k))
        mats.append(dark)
    add(vs, faces, mats, NO, smooth=5, weld=not slab)


# shaft with a slow spiral inlay between the collars
turn([(340, 16), (625, 15.6), (1046, 15)], lambda i, j: 'shaft')
for y0, y1, turns in ((384, 618, 1.25), (872, 1034, .9)):
    for ph in (0, .5):
        n = 18
        tube([at(CX, lerp(y0, y1, i / n)) + V(math.cos(TAU * (ph + turns * i / n)), math.sin(TAU * (ph + turns * i / n)), 0) * 14.9 * K for i in range(n + 1)], 1.9 * K, 'inlay', NO, sides=5)
# wrapped grip between the two lower collars
turn([(640, 15), (643, 18.2), (740, 19), (838, 18.2), (841, 15)], 'wrap', smooth=50)
n, turns = 72, 7
tube([at(CX, lerp(645, 836, i / n)) + V(math.cos(TAU * turns * i / n), math.sin(TAU * turns * i / n), 0) * 19.3 * K for i in range(n + 1)], 1.8 * K, 'wrap_dark', NO, sides=4)
# collars
for y, r in ((370, 27), (630, 25), (850, 25)):
    turn([(y - 10, 15), (y - 9, r - 4), (y - 4, r), (y + 4, r), (y + 9, r - 4), (y + 10, 15)], 'gold', 18)
for y in (388, 612, 868):
    turn([(y - 3, 15), (y - 2, 18), (y + 2, 18), (y + 3, 15)], 'gold_dark', 14)
# ferrule: a socket, then the point
turn([(1036, 15), (1038, 20.5), (1047, 21.5), (1056, 19.5)], 'gold_dark')
turn([(1050, 18.5), (1053, 19.5), (1090, 9), (1118, .8)], 'gold', 8, smooth=12)

# socket that carries the ring
turn([(362, 17), (352, 24), (344, 30), (338, 27), (330, 12)], 'gold')

# ring: bevelled section with a dark groove on both faces. (distance from the centre, depth)
R0, R1, D = 101, 140, 17
SEC = [(R0, -D * .5), (R0 + 5, -D), (R0 + 15, -D), (R0 + 16.5, -D + 3), (R1 - 16.5, -D + 3), (R1 - 15, -D), (R1 - 5, -D), (R1, -D * .5)]
SEC += [(r, -d) for r, d in SEC[::-1]]
m = len(SEC)
N = 44
rows = [[head(CX + r * math.sin(TAU * k / N), CY - r * math.cos(TAU * k / N), d) for r, d in SEC] for k in range(N)]
grid(rows, lambda i, j: 'gold_dark' if j in (2, 3, 4, 10, 11, 12) else 'gold', NO, closed=True, ring=True, smooth=35)

# cyan star, held by four fine prongs that run into its points
star(CX, CY, 4, 72, 30, 17, lambda k: ('star_light', 'star', 'star_dark', 'star_dark', 'star', 'star_mid', 'star_mid', 'star_light')[k], None)
for k in range(4):
    a = TAU * k / 4
    p = lambda r: head(CX + r * math.sin(a), CY - r * math.cos(a))
    tube([p(R0 + 3), p(92), p(80), p(62)], [4.4 * K, 3.2 * K, 2.6 * K, 1.2 * K], 'gold', NO, sides=6, ends=False)

# gold stars on the ring
star(CX, 62, 5, 42, 19, 31, 'gold_light', 'gold', 19)
for s in (-1, 1):
    star(CX + s * 144, CY, 4, 32, 12.5, 29, 'gold_light', 'gold', 18.5)
finish('Mage_Staff', list(atlas.COLORS), TMP + '/mage_staff_color.png', TMP + '/mage_staff_mr.png', OUT, weapon=True)
