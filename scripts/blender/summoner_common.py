"""Sheet coordinates and small helpers shared by the Summoner scripts.

Traced from docs/concepts/characters/summoner-sheet.webp (1344 x 756): front view centred on x=237, side view
(facing right) on 676, back view on 1107, floor at y=747, 2.19 mm per px. Numbers in the Summoner scripts are
those pixels: pt(x, d, y) = x to her left, d towards the back, y down the sheet.
"""
from riftborn_kit import *  # noqa: F403

M = .00219
FLOOR = 747
pt = lambda x, d, y: V(x * M, d * M, (FLOOR - y) * M)
SIDES = ((1, 'Left'), (-1, 'Right'))
q_ = lambda a, pw: math.copysign(abs(a) ** (2 / pw), a)


def around(ring, az, y, pw=2.4, cx=0, cd=0, off=0):
    """Point of a superellipse ring (half width, front, back); az in degrees, 0 = front, 90 = her left."""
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
