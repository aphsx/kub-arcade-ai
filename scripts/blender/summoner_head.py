"""Mirelle's face, bob, headband, forehead gem and antlers.

Hair is built from ribbons laid on one smooth volume (`shell`): a crown above the headband, a back curtain of
pointed locks starting under it, the fringe on its own surface, and two long side locks that cross over the band.
"""
from summoner_common import *  # noqa: F403
from riftborn_head import HEAD, build_head
from summoner_atlas import HAIR

# arc from the crown: (s, y, half width, front, back)
PROFILE = [(0, 42, .1, .1, .1), (12, 42.8, 12, 11, 13), (28, 46.5, 28, 25, 32), (42, 53, 40, 40, 44), (56, 63, 51, 55, 54), (74, 78, 62, 69, 63), (96, 100, 70, 75, 70),
           (116, 120, 73.5, 76, 73.5), (136, 140, 78, 76, 78), (157, 160, 84, 76, 84), (171, 174, 86, 76, 86), (183, 186, 82, 74, 82), (198, 200, 74, 70, 74), (210, 212, 65, 62, 65)]
BY_Y = [r[1:] for r in PROFILE]
BY_S = PROFILE


def on_ring(w, f, b, az, y, lift):
    """Front half is rounder in plan than the back half; az 0 = front, 90 = her left, 180 = back."""
    c, s = math.cos(math.radians(az)), math.sin(math.radians(az))
    if c > 0:
        e = 2 / 1.55
        return pt((w + lift) * math.copysign(abs(s) ** e, s), -(f + lift) * c ** e, y)
    return pt((w + lift) * s, -(b + lift) * c, y)


shell = lambda az, y, lift=0: on_ring(*interp(BY_Y, y), az, y, lift)


def band_y(az):
    """Middle line of the headband, sinking from the forehead to behind the ears and up again at the back."""
    az %= 360
    return interp([(0, 65.6), (22, 68), (45, 77.5), (68, 88.5), (90, 96.5), (105, 97.5), (125, 92), (150, 80), (168, 74.2), (180, 73.4)], min(az, 360 - az))[0]


def below_band(az, y, lift=0):
    """`shell`, with y 80 pulled onto the headband so every lock starts underneath it."""
    return shell(az, lerp(band_y(az), 130, (y - 80) / 50) if y < 130 else y, lift)


def fringe_at(x, y, lift=0):
    f = interp([(58, 51), (66, 57.5), (74, 65), (85, 72.5), (100, 78), (115, 78), (130, 74), (142, 69)], y)[0]
    k = min(.985, abs(x) / 53)
    return pt(x, -(f + lift) * (1 - k ** 1.75) ** (1 / 1.75), y)


def hair_uv(u, y, mint):
    """u 0..1 across a lock. The left half of the strip turns mint low down, the right half stays silver."""
    x = HAIR[0] + 3 + ((0 if mint else .5) + .5 * clamp(u) * .97) * (HAIR[2] - HAIR[0] - 4)
    return x / SIZE, 1 - (HAIR[1] + clamp((214 - y) / 172, .02, .965) * (HAIR[3] - HAIR[1])) / SIZE


y_of = lambda p: FLOOR - p.z / M
US = (-1, -.82, -.45, 0, .45, .82, 1)


def skin_rows(rows, us, mint, **kw):
    """Closed ribbon sections -> part with hair uv."""
    p = grid(rows, 'hair_in', HEAD, closed=True, caps=True, **{'smooth': 70, **kw})
    uv = [hair_uv(u * .5 + .5, y_of(q), mint) for r in rows for u, q in zip(us, r)]
    p['vuv'] = uv + [uv[3], uv[-len(us) + 3]]
    return p


def ribbon(at, keys, lift=1.5, bulge=3.0, thick=3.0, mint=True, n=3):
    """keys: (y, left, right) along the lock, on the surface `at(a, y, lift)`; it ends in a point."""
    path = spline([V(*k) for k in keys], n=n)
    full = max(abs(k[2] - k[1]) for k in keys)
    rows, us = [], US + (.5, -.5)
    for i, (y, a, b) in enumerate(path):
        k = clamp(abs(b - a) / full, .03) ** .7
        o = (lift + 1) * clamp((y - 72) / 40, .3) - 1  # pressed flat under the headband
        k *= clamp((y - 60) / 45, .35)
        rows.append([at(lerp(a, b, u * .5 + .5), y, o + bulge * k * (1 - abs(u) ** 2.4)) for u in US] + [at(lerp(a, b, u * .5 + .5), y, o - thick * k) for u in (.5, -.5)])
    return skin_rows(rows, us, mint)


def ribbon3(A, Mid, C, thick=.12, mint=True, n=3):
    """Lock through three curves in space: front edge, ridge, back edge (same number of points, meeting at the tip)."""
    A, Mid, C = (spline(q, n=n) for q in (A, Mid, C))
    rows, us = [], US + (.5, -.5)
    for a, m, c in zip(A, Mid, C):
        mid, w = (a + c) / 2, c - a
        rise = m - mid
        out = rise.normalized() if rise.length > 1e-6 else V(0, 0, 1)
        rows.append([mid + w * u * .5 + rise * (1 - abs(u) ** 2.2) for u in US] + [mid + w * u * .5 - out * w.length * thick for u in (.5, -.5)])
    return skin_rows(rows, us, mint)


# ------------------------------------------------------------------ face
def new_nose(skull):
    """Swaps the shared nose, a sharp wedge on a coarse grid, for a small soft one with enough points to shade cleanly."""
    n = 72
    rows = [skull['v'][k:k + n] for k in range(0, len(skull['v']) - 2, n)]
    for _ in range(14):  # flatten the old one into the cheeks
        for r in rows:
            for j in (-1, 0, 1):
                if 140 < y_of(r[j]) < 172:
                    r[j].y = lerp(r[-2].y, r[2].y, (j + 2) / 4) - (1.0 - abs(j) * .4) * M
    fine = []
    for a, b in zip(rows, rows[1:]):
        fine.append(a)
        if 142 < y_of(a[0]) < 172:
            fine.append([(p + q) / 2 for p, q in zip(a, b)])
    fine.append(rows[-1])
    out = []
    for r in fine:
        row = []
        for j in range(n):
            row.append(r[j])
            if j < 3 or j > n - 4:  # extra columns down the middle of the face
                p0, p1, p2, p3 = r[j - 1], r[j], r[(j + 1) % n], r[(j + 2) % n]
                row += [p1.lerp(p2, .5) + (p1 + p2 - p0 - p3) / 16]
        out.append(row)
    for r in out:
        for p in r:
            if p.y < 0 and abs(p.x) < 16 * M:
                y, x = y_of(p), p.x / M
                h = interp([(138, 0), (146, .8), (154, 2.9), (160.5, 6.0), (163.5, 4.5), (167, 1.2), (171, 0)], y)[0]
                p.y -= h * M * math.exp(-(abs(x) / interp([(140, 3.2), (155, 3.8), (163, 5.2)], y)[0]) ** 1.8)
    parts.remove(skull)
    return grid(out, 'skin', HEAD, closed=True, caps=True, smooth=180, uv=skull['uv'])


def build_face():
    n0 = len(parts)
    skull = build_head()
    del parts[-4:]  # the shared round ears

    def soften(p):  # slimmer, rounder jaw
        y = y_of(p)
        k = interp([(150, 1), (162, .975), (172, .93), (182, .885), (190, .86), (198, .86)], y)[0]
        return V(p.x * k, p.y, p.z)
    skull['v'] = [soften(p) for p in skull['v']]
    skull = new_nose(skull)
    for s, _ in SIDES:
        prof = [(44, 9, 151, 8, 15.5), (54, 9.5, 150, 8.6, 16), (61, 9.5, 147.5, 7.6, 13.5), (68, 9.6, 143, 5.2, 8.6), (73, 9.8, 139.4, 2.6, 4), (75.5, 10, 137.4, .5, .8)]
        path = spline([V(x, d, y, ).to_3d() for x, d, y, *_ in prof], n=2)
        rad = spline([V(a, b, 0) for *_, a, b in prof], n=2)
        grid([[pt(s * (q.x - .25 * r.x * math.cos(t)), q.y + r.x * math.cos(t), q.z + r.y * math.sin(t)) for t in [2 * math.pi * j / 16 for j in range(16)]] for q, r in zip(path, rad)],
             'skin', HEAD, closed=True, caps=True, smooth=80)
        ax = V(s * .80, -.60, 0).normalized()
        up = V(0, 0, 1)
        ellipsoid(pt(s * 60.2, 5.6, 148.5), (ax.cross(up), up, ax), (4.0 * M, 8.6 * M, 2.6 * M), 'skin_dark', HEAD, 12, 8)
    return skull


# ------------------------------------------------------------------ hair
GROOVES = (0, 24, 50, 78, 104, 128, 150, 180, 210, 232, 256, 282, 310, 336)


def crown():
    n, rows, uv = 98, [], []
    edges = GROOVES + (360,)
    s_at = lambda az: interp([(r[1], r[0]) for r in BY_S], band_y(az) + 2)[0]
    for k in range(10):
        row = []
        for j in range(n):
            u = (j % 7) / 7
            az = lerp(edges[j // 7], edges[j // 7 + 1], u)
            s = s_at(az) * (k / 9) ** .9
            y, w, f, b = interp(BY_S, s)
            q = on_ring(w, f, b, az, y, -1.1 * abs(2 * u - 1) ** 5 * clamp((s - 16) / 25))
            q.z -= 2.6 * M * math.exp(-(q.x / (6 * M)) ** 2) * clamp((78 - y) / 25)  # parting
            row.append(q)
            uv.append(hair_uv(.1 + .8 * u, y, False))
        rows.append(row)
    p = grid(rows, 'hair_in', HEAD, closed=True, caps=True, smooth=80)
    p['vuv'] = uv + [hair_uv(.5, 42, False), hair_uv(.5, 100, False)]


def under_layer():
    """Closes the volume behind the locks; cut away over the ears."""
    azs = [62 + 3 * i for i in range(79)]
    low = lambda az: interp([(62, 112), (76, 118), (86, 130), (93, 133.5), (101, 144), (109, 162), (122, 173), (180, 178)], min(az, 360 - az))[0]
    rows, uv = [], []
    for side in (0, 1):  # out, then back inside
        for i in (0, 2, 4, 5.5, 7) if side == 0 else (7, 4, 0):
            row = []
            for az in azs:
                y = lerp(band_y(az), low(az), i / 7)
                row.append(shell(az, y, -2.2 - (3.5 if side else 0) - 3.5 * clamp((102 - min(az, 360 - az)) / 20)))
                uv.append(hair_uv(.12 + .1 * math.sin(az * .8) ** 2, y + 14 * clamp((y - 120) / 30), True))
            rows.append(row)
    p = grid(rows, 'hair_in', HEAD, smooth=70)
    p['vuv'] = uv


def back_locks():
    """(body azimuth, half width there, tip azimuth, tip height), mirrored; the middle lock lies on top."""
    def row(table, lift, bulge):
        for body, hw, tip, ty in table:
            for s in (1, -1):
                K = lambda y, k, h: (lambda c: (y, c - h, c + h) if s > 0 else (y, 360 - c - h, 360 - c + h))(lerp(body, tip, k))
                ribbon(below_band, [K(80, 0, hw), K(105, 0, hw), K(130, 0, hw), K(150, 0, hw), K(ty - 32, .04, hw), K(ty - 20, .22, hw * .82), K(ty - 9, .58, hw * .44), K(ty, 1, .15)], lift, bulge)
    row(((124, 11, 115, 193), (145, 11.5, 150, 205), (167, 10, 171, 208)), -1.2, 2.0)
    row(((113, 13.5, 96, 200), (155.5, 14.5, 164, 206)), .8, 2.4)
    row(((134, 15, 130, 198),), 1.8, 2.6)
    ribbon(below_band, [(80, 165, 195), (110, 165, 195), (140, 165, 195), (160, 165, 195), (176, 166.5, 193.5), (190, 171, 189), (201, 176, 184), (209, 179.8, 180.2)], 1.4, 2.6)


def fringe():
    F = lambda keys, lift, bulge: ribbon(fringe_at, keys, lift, bulge, 2.6, mint=False)
    for s in (1, -1):
        G = lambda keys, lift, bulge=1.8: F([(y, *sorted((s * a, s * b))) for y, a, b in keys], lift, bulge)
        G([(64, 5, 24), (90, 7, 23.5), (108, 7, 21.5), (119, 6.6, 19.5), (127, 7.5, 15.5), (135, 10.5, 10.9)], -1.4)
        G([(62, 13, 44), (78, 14, 46), (92, 18, 48), (106, 25.5, 49), (117, 31, 48.6), (126, 36.5, 46.5), (134, 42.4, 42.8)], .2)
        G([(66, 38, 51), (90, 40, 51.6), (110, 42, 51.8), (125, 45, 51.4), (139, 49, 49.3)], -.8)
    F([(62, -20, 19), (85, -21, 20), (101, -20.5, 19.5), (112, -17, 17), (122, -11, 13.5), (131, -3.5, 8.6), (140, 3.7, 4.1)], 2.0, 1.8)


def side_locks():
    """From the parting over the headband, down in front of the ears, tips curling in under the jaw."""
    # upper part on the shell: (y, azimuth of the front edge, ridge, back edge, lift)
    top = [(45.5, 14, 38, 62, -2), (51, 18, 40, 63, 2.2), (57, 25, 45, 64, 5.2), (64, 32, 50, 67, 6), (73, 38, 55, 72, 6), (84, 42.5, 60, 77, 5)]
    for s, _ in SIDES:
        S = lambda k, over: [shell(s * r[k], r[0] + (r[k] - 40) * .06, r[4] + over) for r in top]
        P = lambda *pts: [pt(s * x, d, y) for x, d, y in pts]
        A = S(1, 0) + P((46, -45, 100), (47.5, -39.5, 118), (48, -35, 138), (47.5, -33, 157), (45, -32.5, 176), (41, -33.5, 195), (36.6, -35, 211))
        R = S(2, 2.2) + P((64, -33, 100), (65.5, -28, 118), (66, -24.5, 138), (65, -23, 157), (60.5, -23.5, 176), (51.5, -28.5, 195), (36.8, -35.2, 211))
        C = S(3, 0) + P((71.8, -12, 100), (70.8, -8.5, 118), (69.5, -5, 138), (68, -3.5, 157), (64, -6, 176), (54, -16.5, 195), (37, -35.4, 211))
        ribbon3(A, R, C)
        # shorter tips splitting off the front and back edges, rising slowly out of the lock
        ribbon3(P((54, -37, 100), (50.5, -37.5, 114), (47.6, -36.2, 130), (45, -36.4, 150), (41, -36, 167)), P((54.2, -36.9, 100), (54.5, -34.6, 114), (56, -32.4, 130), (52, -34.8, 150), (41.2, -36, 167)),
                P((54.4, -36.8, 100), (57, -30, 114), (59, -26, 130), (53.5, -30, 150), (41.4, -35.6, 167)))
        ribbon3(P((67.6, -14, 122), (65.6, -18, 136), (64.5, -19, 152), (63.8, -18, 168), (61, -16, 183), (56.5, -12, 196)), P((67.8, -13.6, 122), (69.6, -12, 136), (70.6, -10, 152), (69.4, -9, 168), (65.4, -10, 183), (56.7, -11.8, 196)),
                P((67.6, -13, 122), (68.5, -5, 136), (69.5, -1, 152), (68.4, 0, 168), (64.4, -3, 183), (56.9, -11.6, 196)))


# ------------------------------------------------------------------ headband, gem, antlers
def headband():
    rows = []
    for t, o in ((-1, -1.5), (-1, 2.3), (-.86, 3.4), (-.4, 3.9), (.4, 3.9), (.86, 3.4), (1, 2.3), (1, -1.5)):
        rows.append([shell(360 * j / 60, band_y(360 * j / 60) + 7.8 * t, o) for j in range(60)])
    grid(rows, 'cream', HEAD, closed=True, smooth=50)


def gem():
    c = lambda x, y, l: fringe_at(x, y, l)
    ring = lambda k, l: [c(a * k, 111 + b * k, l) for a, b in ((0, -10), (6.3, 0), (0, 10), (-6.3, 0))]
    v = ring(1, 2.5) + ring(1, 5.2) + ring(.80, 6.4) + [c(0, 111, 8.4)]
    f = [(i + 4 * r, (i + 1) % 4 + 4 * r, (i + 1) % 4 + 4 + 4 * r, i + 4 + 4 * r) for r in (0, 1) for i in range(4)] + [(8 + i, 8 + (i + 1) % 4, 12) for i in range(4)]
    add(v, f, ['gem_dark'] * 8 + ['gem_light', 'gem', 'gem', 'gem_light'], HEAD, smooth=5)


def antlers():
    for s, _ in SIDES:
        P = lambda *q: pt(s * q[0], q[1], q[2])

        def branch(pts, sides=11, n=3):
            q = spline([Vector((*P(*p[:3]), p[3] * M)) for p in pts], n=n)
            tube([p.to_3d() if len(p) == 3 else V(p[0], p[1], p[2]) for p in q], [p[3] for p in q], 'antler', HEAD, sides=sides, smooth=180)
        branch([(36, -17, 86, 9.6), (43.5, -14, 76, 9.4), (51, -10, 66, 8.6), (60, -4, 56.5, 7.8), (71, 4, 50, 7), (81, 11, 42.5, 6), (88, 16, 32, 5), (91.4, 18.5, 21, 3.7), (91, 18, 11.5, 1.3)])
        branch([(59, -5, 58, 6), (62.5, -7, 48, 5), (62.5, -8.5, 40, 3.9), (61, -9, 32.5, 1.5)], 10)
        branch([(68, 2, 52, 5.6), (78, 11, 53.5, 4.6), (87, 17.5, 53.5, 3.4), (94, 20.5, 50.8, 1.2)], 10)


def build():
    build_face()
    crown()
    under_layer()
    back_locks()
    fringe()
    side_locks()
    headband()
    gem()
    antlers()
