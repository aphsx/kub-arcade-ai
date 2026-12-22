"""Mirelle's body and clothes: tunic, sash, split skirt, pleats, wide sleeves, capelet, cape and boots."""
import random

from summoner_common import *  # noqa: F403
from summoner_atlas import CAPE_VIEW, GLOW, TILE, tile_box

rnd = random.Random(7)
ease = lambda t: (lambda k: k * k * (3 - 2 * k))(clamp(t))
CORD = 1.0 * M

# ------------------------------------------------------------------ skinning
TORSO_W = sampler('Cloth', skip=('Arm', 'Hand', 'Leg', 'Foot', 'Toe'))
SHOULDER_W = sampler('Cloth', skip=('Hand', 'ForeArm', 'Leg', 'Foot', 'Toe'))
LEG_W = sampler('Trousers', skip=('Toe', 'Hand', 'Arm'))


def SKIRT_W(p):
    """Hips above, handed to the thighs further down, so every skirt layer opens together on a stride."""
    k = .80 * ease((.79 - p.z) / .30)
    side = ease(.5 + p.x / .16)
    return top4({B('Hips'): 1 - k, B('LeftUpLeg'): k * side, B('RightUpLeg'): k * (1 - side)})


def CAPE_W(p):
    """Hangs from the chest, follows the hips lower down and yields a little to the thighs at the hem."""
    k = ease((1.0 - p.z) / .34)
    leg = .40 * ease((.72 - p.z) / .34)
    shin = .22 * ease((.60 - p.z) / .20)  # of the leg share: a kicked-up heel pushes the hem out
    side = ease(.5 + p.x / .34)
    up = {B('Spine2'): (1 - k) * .7, B('Spine1'): (1 - k) * .3}
    if p.z > .60:
        return top4({**up, B('Hips'): k * (1 - leg), B('LeftUpLeg'): k * leg * side, B('RightUpLeg'): k * leg * (1 - side)})
    # low on the cape: each half shared by its own hip, thigh and shin; the middle only by hips and thighs
    n, q = ('Left', side) if side > .5 else ('Right', 1 - side)
    own = 2 * q - 1
    return top4({B('Hips'): 1 - leg, B(n + 'UpLeg'): leg * (q - shin * own), B(n + 'Leg'): leg * shin * own, B('RightUpLeg' if n == 'Left' else 'LeftUpLeg'): leg * (1 - q)})


def CAPELET_W(p):
    """The shoulder cape gives with the arms but is mostly carried by the chest."""
    w = SHOULDER_W(p)
    side = ease((abs(p.x) / M - 45) / 60)
    n = 'Left' if p.x > 0 else 'Right'
    acc = {b: v * .5 for b, v in w.items()}
    acc[B('Spine2')] = acc.get(B('Spine2'), 0) + .5 * (1 - side)
    acc[B(n + 'Shoulder')] = acc.get(B(n + 'Shoulder'), 0) + .28 * side
    acc[B(n + 'Arm')] = acc.get(B(n + 'Arm'), 0) + .22 * side
    return top4(acc)


def painted(part, tile, us, vs, keep=None):
    """Lays the outer face of a grid on a painted tile. us, vs: 0..1 per column / row. Vertices that keep(i, j)
    rejects, and everything on the inside, stay on the flat swatches."""
    x, y = tile_box(tile)
    uv = [((x + 3 + clamp(u) * (TILE - 7)) / 1024, 1 - (y + 3 + clamp(v) * (TILE - 7)) / 1024) if keep is None or keep(i, j) else None for i, v in enumerate(vs) for j, u in enumerate(us)]
    part['vuv'] = uv + [None] * (len(part['v']) - len(uv))
    return part


half_turn = lambda n: [1 - abs(2 * j / n - 1) for j in range(n)]  # closed pieces: front 0 -> back 1, mirrored
span = lambda n: [i / (n - 1) for i in range(n)]


# ------------------------------------------------------------------ torso
TORSO = [(218, 27, 24, 28), (228, 38, 35, 35), (242, 52, 47, 41), (258, 60, 56, 44), (276, 64, 62.5, 45), (292, 64.5, 64, 45), (310, 63, 62.5, 43), (328, 61, 59, 41), (345, 60, 57, 40), (360, 61, 57, 41), (384, 65, 58, 45)]


def on_torso(x, y, off=0):
    """Point of the tunic front at sheet offset x."""
    w, f, _ = (k + off for k in interp(TORSO, y))
    k = clamp(abs(x) / w, 0, .995)
    return pt(x, -f * (1 - k ** 2.4) ** (1 / 2.4), y)


def ribbon(rows_, mat, weights, **kw):
    return grid(rows_, mat, weights, **{'smooth': 50, **kw})


def band_on(surf, pts, half, mat, weights, h=1.6, n=3, normal=None):
    """Flat raised trim following pts (x, y) on surf(x, y, off): a low rounded profile."""
    path = [tuple(q) for q in spline([V(x, y, 0) for x, y in pts], n=n)] if n > 1 else [(x, y, 0) for x, y in pts]
    rows = []
    for i, p in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        t = V(b[0] - a[0], b[1] - a[1], 0).normalized()
        nx, ny = -t.y, t.x
        rows.append([surf(p[0] + nx * k * half, p[1] + ny * k * half, o) for k, o in ((-1, -.6), (-1, h * .7), (-.6, h), (.6, h), (1, h * .7), (1, -.6))])
    return ribbon(rows, mat, weights)


def build_torso():
    def gather(p):  # the tunic blouses a little over the sash
        k = max(0, 1 - abs(p.z - (FLOOR - 334) * M) / .035)
        t = math.atan2(p.x, -p.y)
        r = 1 + .022 * k * k * (1 + .5 * math.sin(7 * t))
        return V(p.x * r, p.y * r, p.z)
    t_ = loft(TORSO, 'teal', TORSO_W, n=36, step=12, wob=gather)
    painted(t_, 'tunic', half_turn(36), span((len(t_['v']) - 2) // 36))
    edge = lambda y: interp([(236, 24), (256, 28), (280, 27.5), (305, 23.5), (330, 19.5), (350, 18.5)], y)[0]
    ys = [234 + 6 * i for i in range(20)]
    lift = lambda y: 1.6 + 1.2 * max(0, 1 - abs(y - 334) / 16) ** 2
    painted(ribbon([[on_torso(edge(y) * u, y, lift(y)) for u in [i / 6 - 1 for i in range(13)]] for y in ys], 'cream', TORSO_W, smooth=80), 'bodice', span(13), span(len(ys)))
    # crease under the bust and a pair of soft folds at the waist
    for s in (-1, 1):
        band_on(lambda x, y, o: on_torso(x, y, o + lift(y)), [(s * (edge(y) + 2), y) for y in range(234, 352, 9)], 3.1, 'gold', TORSO_W, n=1, h=1.9)
        band_on(lambda x, y, o: on_torso(x, y, o + .6 + (lift(y) - 1.6)), [(s * (edge(y) + 12.5), y) for y in range(246, 352, 9)], 1.0, 'gold_light', TORSO_W, n=1, h=1.2)
    # V yoke
    for s in (-1, 1):
        band_on(lambda x, y, o: on_torso(x, y, o + 1.6), [(s * 23, 254), (s * 12, 263), (0, 272.5)], 2.0, 'gold', TORSO_W, n=2, h=1.7)
    # standing collar, open in a V at the throat
    W = lambda p: top4({**{k: v * .6 for k, v in TORSO_W(p).items()}, B('Neck'): .4 + .6 * clamp((p.z - 1.13) / .06)})
    top = lambda a: interp([(0, 221), (8, 216), (24, 203), (40, 199), (70, 196), (110, 191), (180, 188)], a)[0]
    azs = [2, 5, 9, 14, 20, 27, 35, 45] + [lerp(45, 315, i / 22) for i in range(1, 22)] + [315, 325, 333, 340, 346, 351, 355, 358]
    ring = lambda y: interp([(186, 23.5, 22, 24), (200, 24.5, 23.5, 25), (214, 28, 27, 28), (224, 34, 31, 34), (234, 42, 38, 39)], y)
    rows = []
    for t, o in ((0, 0), (.35, 0), (.62, 0), (.78, 0), (.80, 1.3), (.9, 1.6), (1, 1.2)):
        rows.append([around(ring(yy), a, yy, 2.1, cd=3, off=o) for a in azs for yy in [lerp(234, top(min(a, 360 - a)), t)]])
    n = len(azs) - 1
    grid(rows, lambda i, j: 'gold' if i >= 4 or j < 2 or j >= n - 2 else 'teal', W, thick=.004, inner='teal_dark', smooth=45)


# ------------------------------------------------------------------ sash
def build_sash():
    n, rows = 40, []
    prof = 14
    for i in range(prof + 1):
        t = i / prof
        row = []
        for j in range(n):
            az = 360 * j / n
            a = math.radians(az)
            # wrapped folds: two creases drift diagonally round the waist
            crease = sum(k * math.exp(-((t - c0 - d * math.sin(a * f + g)) / .075) ** 2) for c0, d, f, g, k in ((.32, .15, 1, .5, 3.0), (.66, .14, 1, 2.6, 3.0), (.5, .30, 1, 1.9, 1.8)))
            o = 6.6 * (1 - abs(2 * t - 1) ** 5) - crease - (1.5 if i in (0, prof) else 0)
            y = lerp(344.5, 374.5, t) + 1.5 * math.cos(a)
            row.append(around(interp(TORSO, 358), az, y, off=o))
        rows.append(row)
    painted(grid(rows, 'coral', TORSO_W, closed=True, smooth=80), 'sash', half_turn(n), span(prof + 1))
    ring = interp(TORSO, 358)

    def front(x, y, off):  # hugging the waist, then riding on the skirt panel
        a = on_torso(x, min(y, 372), off + 6)
        if y <= 372:
            return a
        return a.lerp(skirt_front(x, y, off + 3.2), ease((y - 372) / 14)) if y < 386 else skirt_front(x, y, off + 3.2)
    W = lambda p: SKIRT_W(p) if p.z < (FLOOR - 378) * M else TORSO_W(p)
    # two hanging tails: (centre line x, y, half width)
    for line, slope, lift in (([(51, 362, 6), (52, 378, 8.5), (53, 400, 10), (54, 428, 11.5), (54, 456, 13)], 4.5, 1.0), ([(57, 361, 4), (66, 377, 6), (75, 396, 8), (83, 416, 9.5), (90, 434, 10.5)], -9, 3.0)):
        path = spline([V(*p) for p in line], n=5)
        L = len(path) - 1
        us = [i / 6 * 2 - 1 for i in range(7)]
        rows = []
        for i, p in enumerate(path):
            a, b = path[max(0, i - 1)], path[min(L, i + 1)]
            d = V(b.x - a.x, b.y - a.y, 0).normalized()
            t = i / L
            rows.append([front(p.x + -d.y * -u * p.z, p.y + d.x * -u * p.z + slope * u * -1 * ease((t - .8) / .2), lift + 1.3 * math.sin(u * 3.6 + t * 3) * (.4 + t)) for u in us])
        x0, y0 = tile_box('sash')
        tail = grid(rows, 'coral', W, thick=.0052, inner='coral_dark', smooth=70)
        # folds run down the length here, so the tile lies on its side
        tail['vuv'] = [((x0 + 4 + i / (len(rows) - 1) * 118) / 1024, 1 - (y0 + 4 + j / 6 * 118) / 1024) for i in range(len(rows)) for j in range(7)] + [None] * (len(tail['v']) - 7 * len(rows))
    # the knot: a fat loop over the band, with one fold in it
    c = on_torso(52, 358, 9)
    out = (c - pt(0, 0, 358)).normalized()
    side = out.cross(V(0, 0, 1)).normalized() * -1
    up = V(0, 0, 1)
    rows = []
    for i in range(15):
        a = math.pi * clamp(i / 14, .03, .97)
        row = []
        for j in range(22):
            b = 2 * math.pi * j / 22
            r = 1 - .15 * math.exp(-((math.cos(b) * .9 + .45 * math.cos(a) - .15) / .16) ** 2) - .12 * math.exp(-((math.cos(b) * .9 - .3 * math.cos(a) + .4) / .14) ** 2)
            row.append(c + (side * 11.5 * math.sin(a) ** .8 * math.cos(b) + out * 7.5 * math.sin(a) * math.sin(b)) * M * r + up * 13.5 * math.cos(a) * M)
        rows.append(row)
    grid(rows, 'coral', TORSO_W, closed=True, caps=True, smooth=80)


# ------------------------------------------------------------------ skirts
SKIRT = [(366, 59, 53, 40), (374, 65, 59, 45), (382, 70.5, 62, 48), (400, 78.5, 64, 53), (430, 91, 67, 62), (470, 106, 71, 73), (500, 114, 74, 80)]
PLEATS = [(372, 60, 54, 42), (400, 72, 57, 48), (440, 88, 63, 60), (480, 102, 70, 70), (535, 113, 78, 77)]
OPEN = lambda y: interp([(366, 15), (376, 17), (392, 20.5), (420, 28), (460, 38.5), (494, 46.5)], y)[0]  # panel edge, half width


def skirt_front(x, y, off=0):
    w, f, _ = (k + off for k in interp(SKIRT, y))
    k = clamp(abs(x) / w, 0, .995)
    return pt(x, -f * (1 - k ** 2.3) ** (1 / 2.3), y)


def build_skirts():
    # pleated underskirt: knife pleats, each lapping over the next
    count, n, rows = 13, 13 * 6, []
    ts = [0, .3, .55, .78, .9, 1]
    for t in ts:
        row = []
        for j in range(n):
            az = 360 * (j // 6 + [0, .05, .3, .6, .93, .98][j % 6]) / count + 360 / count / 2
            a = math.radians(az)
            saw = [0, .8, 1, 1, .85, .10][j % 6]
            hem = 525 + 7.5 * math.cos(a) ** 3 - 7 * abs(math.sin(a)) ** 3 + 1.8 * saw
            y = lerp(376, hem, t)
            row.append(around(interp(PLEATS, y), az, y, 2.2, off=-4 + 8.5 * saw * (.15 + .85 * t)))
        rows.append(row)
    painted(grid(rows, 'cream', SKIRT_W, closed=True, thick=.004, inner='cream_dark', smooth=38), 'pleat', [(0, .2, .45, .75, .95, 1)[j % 6] for j in range(n)], ts)
    for k, half in ((.925, .012),):  # gold line above the hem
        line = []
        for t in (k - half, k - half * .9, k + half * .9, k + half):
            r = []
            for j in range(n):
                a_, b_ = rows[-2][j], rows[-1][j]
                q = a_.lerp(b_, (t - .9) / .1)
                out = V(q.x, q.y, 0).normalized()
                r.append(q + out * M * (1.0 if abs(t - k) < half * .95 else -.3))
            line.append(r)
        grid(line, 'gold', SKIRT_W, closed=True, smooth=40)

    # teal panels: one per side, meeting at the back
    hem = lambda c: interp([(0, 494), (.12, 488), (.3, 477), (.46, 470.5), (.62, 473), (.8, 480), (1, 486)], c)[0]

    def at(s, c, y, off=0):
        ring = interp(SKIRT, y)
        a0 = az_of(OPEN(y), ring[0], 2.3)
        wave = 1.6 * clamp((y - 390) / 80) * math.sin(c * 15 + .4) * min(1, 6 * c, 6 * (1 - c))
        return around(ring, s * lerp(a0, 179.6, c), y, 2.3, off=off + wave)

    cs = [0, .010, .030, .040] + [lerp(.04, 1, i / 20) for i in range(1, 21)]
    for s in (-1, 1):
        ts = [i / 6 for i in range(7)]
        rows = [[at(s, c, lerp(368, hem(c) - 8.5, t), 1.3 if .005 < c < .035 else 0) for c in cs] for t in ts]
        rows += [[at(s, c, hem(c) - 7.5, 1.5) for c in cs], [at(s, c, hem(c) - 1, 1.5) for c in cs], [at(s, c, hem(c), .6) for c in cs]]
        nr = len(rows) - 1
        grid(rows, lambda i, j: 'gold' if i >= nr - 3 or j < 3 else 'teal', SKIRT_W, thick=.0055, inner='teal_dark', smooth=50)
        painted(parts[-1], 'panel', cs, [k * .98 for k in ts] + [1, 1, 1], lambda i, j: i <= nr - 3 and j >= 3)
        # thin inner line, turned into a little square at the front corner
        lc = lambda y: .098 - .012 * clamp((y - 380) / 100)
        yb = lambda c: hem(c) - 18
        down = [(lc(y), y) for y in [lerp(378, yb(.09) - 10, i / 10) for i in range(11)]]
        c0 = lc(yb(.09))
        P = lambda pts: [at(s, c, y, 1.0) for c, y in pts]
        tube(P(down + [(c0, yb(c0))] + [(c, yb(c)) for c in [lerp(c0, .985, i / 26) for i in range(1, 27)]]), .85 * M, 'gold_light', SKIRT_W, sides=5)
        tube(P([(c0, yb(c0) - 10), (c0 + .045, yb(c0) - 11.5), (c0 + .045, yb(c0) - 2.5)]), .85 * M, 'gold_light', SKIRT_W, sides=5)
    # tabard
    half = lambda y: interp([(368, 16.5), (400, 20), (440, 24.5), (470, 27.5)], y)[0]
    foot = lambda u: lerp(494, 467, abs(u))
    T = lambda u, t, o=0: (lambda y: skirt_front(u * half(min(y, 470)), y, o - 2.6 * ease((y - 372) / 6) + 6.5 * ease((y - 385) / 90)))(lerp(368, foot(u), t))
    us = [-1, -.97, -.80, -.76, -.5, -.25, 0, .25, .5, .76, .80, .97, 1]
    vs = [i / 10 * .93 for i in range(11)] + [.945, .99, 1]
    grid([[T(u, v, 1.4 if (abs(u) > .78 and abs(u) < .99) or .94 < v < .995 else 0) for u in us] for v in vs], lambda i, j: 'gold' if j < 3 or j >= len(us) - 4 or i >= 10 else 'teal', SKIRT_W, thick=.005, inner='teal_dark', smooth=40)
    painted(parts[-1], 'tabard', [.5 + u * .62 for u in us], vs, lambda i, j: 3 <= j <= len(us) - 4 and i <= 10)


# ------------------------------------------------------------------ legs and boots
# y, centre x, centre d, half width, front, back
LEGS = [(440, 38, 0, 37, 40, 40), (480, 43, 0, 32, 35, 35), (520, 47.5, 0, 26.5, 30, 31), (545, 50, -1, 25, 28, 29), (562, 52, -2, 25.5, 29, 29), (580, 53.5, -1, 24.5, 27, 29), (600, 55.5, 2, 23, 24, 28), (640, 58, 5, 21, 21, 26)]


def build_legs():
    for s, n in SIDES:
        rows = []
        for i in range(16):
            y = lerp(470, 626, i / 15)
            cx, cd, w, f, b = interp(LEGS, y)
            knee = .9 * math.exp(-((y - 564) / 14) ** 2)
            rows.append([around((w, f + knee, b), 360 * j / 20, y, 2.1, s * cx, cd) for j in range(20)])
        side = 'Left' if s > 0 else 'Right'
        lw = lambda p, side=side: top4({b: v for b, v in LEG_W(p).items() if side in b or 'Hips' in b} or {B(side + 'UpLeg'): 1})
        painted(grid(rows, 'legging', lw, closed=True, caps=True, smooth=80), 'legging', half_turn(20), span(16))


SHAFT = [(586, 26, 25, 30), (606, 27, 25.5, 30), (630, 26, 24, 30), (655, 24, 21.5, 29), (675, 22.5, 20.5, 28), (690, 23, 23, 28), (708, 18, 19, 22)]


def build_boots():
    fw = sampler('Leather', 'Gloves')
    for s, n in SIDES:
        shin = {B(n + 'Leg'): 1}
        cx = lambda y: s * interp([(586, 54.5), (640, 58.5), (700, 62)], y)[0]
        cd = lambda y: interp([(586, 3), (640, 6), (700, 10)], y)[0]
        ank = lambda p, n=n: (lambda k: top4({B(n + 'Leg'): 1 - k, B(n + 'Foot'): k}))(ease(((FLOOR - 684) * M - p.z) / .05))
        S = lambda a, y, o=0: around(interp(SHAFT, y), a, y, 2.2, cx(y), cd(y), o)
        # shaft with a soft double wrinkle at the ankle
        rows = []
        ys = [604, 616, 628, 640, 652, 664, 674, 680, 685, 689, 692, 696, 701, 707]
        for y in ys:
            w = 2.0 * math.exp(-((y - 685) / 3.2) ** 2) - 1.0 * math.exp(-((y - 692) / 2.4) ** 2) + .8 * math.exp(-((y - 698) / 3) ** 2)
            rows.append([S(360 * j / 22, y, w) for j in range(22)])
        painted(grid(rows, 'boot', ank, closed=True, caps=True, smooth=80), 'boot', half_turn(22), [(y - 604) / 103 for y in ys])
        # foot: rings from heel to toe, turned slightly outwards; (forward, half width, height, centre height)
        turn = math.radians(15) * s
        o = pt(s * 63, 12, FLOOR)
        fwd, sd = V(math.sin(turn), -math.cos(turn), 0), V(math.cos(turn), math.sin(turn), 0)
        prof = [(-33, 13, 34), (-31, 19, 46), (-24, 22.5, 54), (-10, 24, 60), (4, 24.5, 61), (15, 25, 57), (25, 26, 46), (33, 27, 37.5), (42, 28, 31), (52, 28.5, 29), (62, 26, 27), (70, 20.5, 22.5), (75, 12.5, 16)]
        path = [V(*p) for p in prof]
        rows = []
        for f, w, h in path:
            r = []
            for j in range(16):
                a = math.pi * j / 15  # half shell standing on the sole
                r.append(o + (fwd * f + sd * math.copysign(abs(math.cos(a)) ** .8, math.cos(a)) * w) * M + V(0, 0, (7 + (h - 7) * math.sin(a) ** .72) * M))
            rows.append(r)
        foot = painted(grid(rows, 'boot', fw, caps=True, smooth=80), 'foot', span(16), [(p.x + 33) / 108 for p in path])
        # sole with a separate heel
        outline = []
        for f, w, _ in path:
            outline.append((f, w + 1.6))
        rim = [(f, w) for f, w in outline] + [(f, -w) for f, w in outline[::-1]]
        rim = [(outline[0][0] - 1.5, 0)] + rim[:len(outline)] + [(outline[-1][0] + 2.5, 0)] + rim[len(outline):]
        lay = lambda z, k, keep=lambda f: f: [o + (fwd * keep(f) * k + sd * w * k) * M + V(0, 0, z * M) for f, w in rim]
        grid([lay(3.0, .97), lay(3.6, 1), lay(9, 1), lay(10, .985)], 'sole', fw, closed=True, caps=True, smooth=50)
        heel = lambda f: min(f, -4)
        grid([lay(.2, .97, heel), lay(.8, .99, heel), lay(4, .99, heel)], 'sole', fw, closed=True, caps=True, smooth=50)
        ball = lambda f: max(f, 14)
        grid([lay(.2, .96, ball), lay(.8, .985, ball), lay(4, .985, ball)], 'sole', fw, closed=True, caps=True, smooth=50)
        # seams: toe cap, heel counter, front line
        near = bvh(foot)

        def seam(f0, bend, lo, hi, r=.75, k=17):
            pts = []
            for i in range(k):
                a = lerp(lo, hi, i / (k - 1))
                q = o + fwd * (f0 + bend * math.sin(a) ** 2) * M + V(0, 0, 9 * M)
                d = (sd * math.cos(a) + V(0, 0, 1) * math.sin(a)).normalized()
                h = near.ray_cast(q + d * .3, -d)[0]
                if h:
                    pts.append(h)
            tube(pts, r * M, 'boot_dark', fw, sides=5)
        seam(38, -5, .06, math.pi - .06)
        # turned-down cuff, notched in front, with a gold hem
        low = lambda a: interp([(0, 604), (6, 607), (22, 633), (40, 631), (90, 625), (180, 621)], a)[0]
        azs = [4, 6.5, 11, 17, 22, 30] + [lerp(30, 330, i / 15) for i in range(1, 15)] + [330, 338, 343, 349, 353.5, 356]
        dip = lambda a: 7 * math.exp(-(a / 26) ** 2)
        rows = []
        for t, of, dy in ((0, -1.5, 1.5), (0, 1.2, -1.2), (0, 4.2, -.6), (.06, 5.8, 1), (.35, 6.2, 0), (.78, 7.0, 0), (.80, 8.2, 0), (.97, 8.6, 0), (1, 7.6, 0)):
            r = []
            for a in azs:
                m_ = min(a, 360 - a)
                lo_, hi_ = max(low(m_), 602 + dip(m_)), 590 + dip(m_)
                # the last fifth becomes a constant-width hem
                y = lerp(hi_, lo_ - 5.5, t / .78) if t <= .78 else lerp(lo_ - 5.5, lo_, (t - .78) / .22)
                r.append(S(a, y + dy, of))
            rows.append(r)
        nz = len(azs) - 1
        grid(rows, lambda i, j: 'gold' if i >= 5 or j < 2 or j >= nz - 2 else 'cream', shin, thick=.004, inner='cream_dark', smooth=50)
        # boot rim seen through the notch
        grid([[S(a, y, of) for a in range(-52, 53, 8)] for y, of in ((609, 0), (609.5, 2.4), (612, 3), (621, 3), (623.5, 2.4), (624, 0))], 'boot_light', shin, smooth=50)
        # criss-cross cords down to a framed diamond, then the front seam
        F = lambda x, y, of: S(math.degrees(math.asin(clamp(x / (interp(SHAFT, y)[0] + of), -.99, .99))), y, of)
        for k in (-1, 1):
            tube([F(lerp(-11, 6, i / 6) * k, lerp(624, 640, i / 6), 1.4 + .5 * (k > 0)) for i in range(7)], 1.5 * M, 'gold', shin, sides=6)
        dia = lambda w, h, of: [F(a * w, 647 + b * h, of) for a, b in ((0, -1), (1, 0), (0, 1), (-1, 0))]
        def densify(q, k=3):
            return [q[i].lerp(q[(i + 1) % 4], j / k) for i in range(4) for j in range(k)]
        grid([dia(10.5, 14.5, .4), dia(10.5, 14.5, 2.6), dia(9.4, 13, 3.6), dia(7.2, 10, 3.6), dia(6.6, 9.2, 2.2)], 'gold', shin, closed=True, smooth=25)
        a_, b_ = dia(7, 9.8, 2.4), dia(2.6, 3.8, 5.4)
        add(a_ + b_, [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4, 5, 6, 7)], ['gem_light', 'gem', 'gem_dark', 'gem', 'gem_light'], shin, smooth=5)
        tube([F(0, y, .1 + (2.0 * math.exp(-((y - 685) / 3.2) ** 2))) for y in range(662, 698, 4)], .7 * M, 'boot_dark', ank, sides=5)


# ------------------------------------------------------------------ arms
def build_arms():
    for s, n in SIDES:
        a, b, c = joint(n + 'Arm'), joint(n + 'ForeArm'), joint(n + 'Hand')
        L1, L2 = (b - a).length / M, (c - b).length / M
        d1, d2 = (b - a).normalized(), (c - b).normalized()

        def frame(t):
            """Point on the arm t px from the shoulder joint, with outward and forward axes."""
            k = ease((t - L1 + 22) / 44)
            p = a + d1 * t * M if t < L1 else b + d2 * (t - L1) * M
            soft = max(0, 1 - abs(t - L1) / 22) * 1.2 * M
            ax = d1.lerp(d2, k).normalized()
            u = V(s, 0, 0)
            u = (u - ax * u.dot(ax)).normalized()
            v = ax.cross(u).normalized()
            v = v if v.y < 0 else -v
            return p + (d2 - d1) * soft, ax, u, v

        def at(t, ang, ru, rv, cu=0, cv=0):
            p, ax, u, v = frame(t)
            q = math.radians(ang)
            return p + (u * (cu + ru * q_(math.cos(q), 2.15)) + v * (cv + rv * q_(math.sin(q), 2.15))) * M

        def W(p, n=n):
            t = (p - a).dot(d1) / M
            k = ease((t - L1 + 16) / 32)
            sh = .55 * (1 - ease((t + 14) / 34))
            return top4({B(n + 'Shoulder'): sh * .6, B('Spine2'): sh * .4, B(n + 'Arm'): (1 - sh) * (1 - k), B(n + 'ForeArm'): (1 - sh) * k})
        END = L1 + 82
        # (t, out, forward, centre out): wide sleeve hanging open towards the wrist
        SL = [(-26, 15, 17, -4), (-12, 23, 25, -4), (6, 25.5, 27, -3), (40, 24.5, 25, -1), (66, 23.5, 25, 0), (L1, 25, 26.5, 0), (L1 + 30, 29.5, 30, -1), (L1 + 58, 34.5, 34, -2), (END, 39, 38, -3)]

        def sl(t, ang, off=0):
            ru, rv, cu = interp(SL, t)
            q = math.radians(ang)
            fold_ = 1.4 * math.exp(-((t - L1 + 6 - 7 * math.cos(q)) / 5) ** 2) - 1.5 * math.exp(-((t - L1 - 4 - 7 * math.cos(q)) / 5) ** 2)  # elbow crease
            hang = 1.1 * clamp((t - L1) / 40) * math.sin(3 * q + .7)
            return at(t, ang, ru + off + fold_ + hang, rv + off + fold_ + hang, cu)
        m = 24
        A = [360 * j / m for j in range(m)]
        ts = [-26, -14, 0, 20, 38, 50] + [lerp(50, END - 14, i / 12) for i in range(1, 13)]
        rows = [[sl(t, q) for q in A] for t in ts]
        painted(grid(rows, 'teal', W, closed=True, caps=False, smooth=80), 'sleeve', half_turn(m), [(t + 26) / (END + 12) for t in ts])
        add([p for p in rows[0]] + [sum(rows[0], Vector()) / m], [(j, (j + 1) % m, m) for j in range(m)], 'teal', W)
        # white cuff: turned over at the opening and running back inside
        cuff = [(END - 14, -.5), (END - 14, 1.6), (END - 12.8, 2.4), (END - 1.4, 2.6), (END, 1.8), (END + .2, -.6), (END - 1.5, -2.0), (END - 10, -3), (END - 20, -5), (END - 30, -10), (END - 34, -24)]
        grid([[sl(t, q, o) for q in A] for t, o in cuff], lambda i, j: 'white' if i < 7 else 'teal_dark', W, closed=True, smooth=50)
        # white line with a peak on the outside of the sleeve, and the gold diamond under it
        line = []
        for i in range(73):
            ang = i * 5
            d = abs((ang + 180) % 360 - 180)
            line.append((END - 21 - max(0, 1 - d / 42) * 30, ang))
        rows = []
        for i in range(72):
            (t0, _), (t, q), (t1, _) = line[i - 1 if i else 71], line[i], line[i + 1]
            rows.append([sl(t + k, q, o) for k, o in ((-1.7, -.3), (-1.5, .9), (1.5, .9), (1.7, -.3))])
        grid(rows, 'white', W, ring=True, smooth=50)
        D = lambda w, h, o: [sl(END - 29 + y * h, x * w, o) for x, y in ((0, -1), (1, 0), (0, 1), (-1, 0))]
        grid([D(14, 9.5, -.3), D(14, 9.5, 1.2), D(8, 5.5, 1.2), D(8, 5.5, -.3)], 'gold', W, closed=True, smooth=20)
        # cream half sleeve with a gold hem
        rows = [[sl(t, q, o) for q in A] for t, o in ((-24, 1), (-10, 3), (6, 4), (24, 4.6), (42, 5.2), (51, 5.4))]
        grid(rows, 'cream', W, closed=True, smooth=80)
        grid([[sl(t, q, o) for q in A] for t, o in ((50, 4.8), (50.2, 6.4), (51.4, 7.0), (56.4, 7.2), (57.6, 6.6), (58, 5), (57, .5))], 'gold', W, closed=True, smooth=45)
    build_hands()


def build_hands():
    """The shared palm with five separate fingers along the finger bones."""
    zc = .722
    palm = cut('Gloves', lambda p: .66 < p.z < .845, 'skin', planes=[((0, 0, zc), (0, 0, 1))])
    keep = [f for f in palm['f'] if sum(palm['v'][k].z for k in f) / len(f) > zc]
    count = {}
    for f in keep:
        for a, b in zip(f, f[1:] + f[:1]):
            count.setdefault(frozenset((a, b)), []).append((a, b))
    for s in (1, -1):  # the palm narrows into the finger roots
        low = [k for k, q in enumerate(palm['v']) if q.x * s > 0 and q.z < zc + .003]
        c = sum((palm['v'][k] for k in low), Vector()) / max(1, len(low))
        for k, q in enumerate(palm['v']):
            if q.x * s > 0:
                f = 1 - .20 * ease((zc + .020 - q.z) / .020)
                q.x, q.y = c.x + (q.x - c.x) * f, c.y + (q.y - c.y) * f
    for s in (1, -1):  # close the knuckles with a soft dome
        rim = [e[0] for e in count.values() if len(e) == 1 and all(abs(palm['v'][k].z - zc) < .0015 and palm['v'][k].x * s > 0 for k in e[0])]
        if not rim:
            continue
        c = sum((palm['v'][a] for a, _ in rim), Vector()) / len(rim) + V(0, 0, -.007)
        palm['v'].append(c)
        palm['w'].append({B(('Left' if s > 0 else 'Right') + 'Hand'): 1})
        keep += [(b, a, len(palm['v']) - 1) for a, b in rim]
    palm['f'], palm['m'] = keep, ['skin'] * len(keep)
    for s, n in SIDES:
        for finger, r in (('Index', .0122), ('Middle', .0127), ('Ring', .0123), ('Pinky', .0110), ('Thumb', .0128)):
            names = [n + 'Hand' + finger + str(i) for i in (1, 2, 3, 4)]
            pts = [joint(k) for k in names]
            path = spline([pts[0].lerp(pts[1], .1 if finger == 'Thumb' else .35), pts[1], pts[2], pts[3], pts[3] + (pts[3] - pts[2]).normalized() * .003], n=2)
            q = len(path)
            rad = [r * (1.04, 1.05, 1.0, .98, 1.0, .96, .90, .74, .34)[min(8, round(i * 8 / (q - 1)))] for i in range(q)]

            def w(p, pts=pts, names=names):
                k = 0 if p.z > pts[1].z else 1 if p.z > pts[2].z else 2
                return {B(names[k]): 1}
            tube(path, rad, 'skin', w, sides=6, ends=False)


# ------------------------------------------------------------------ capelet and fur
COLLAR = [(24, -47, 232), (40, -38, 224), (57, -20, 214.5), (65, 3, 209), (60, 26, 209), (42, 43, 214), (20, 51, 219), (0, 53, 221)]
HEM = [(27, -60, 247), (50, -57, 256), (80, -45, 264), (104, -22, 266.5), (113, 8, 267), (104, 36, 273), (78, 54, 282), (40, 63, 291), (0, 66, 295)]


def loop(side, n):
    """Mirrors a half path into a full one from her right front, round the back, to her left front; n even points."""
    half = [V(*p) for p in side]
    full = spline([V(-p.x, p.y, p.z) for p in half] + half[-2::-1], n=8)
    run = [0]
    for a, b in zip(full, full[1:]):
        run.append(run[-1] + (b - a).length)
    out, j = [], 0
    for i in range(n):
        L = run[-1] * i / (n - 1)
        while j < len(run) - 2 and run[j + 1] < L:
            j += 1
        out.append(full[j].lerp(full[j + 1], clamp((L - run[j]) / (run[j + 1] - run[j]))))
    return out


def fur(path, rad, flat, tufts, weights, seed=1):
    """A plush roll: a soft core under overlapping combed tufts, each a broad flat leaf ending in a point."""
    r_ = random.Random(seed)
    P = [pt(*p) for p in path]
    n = len(P)
    frames = []
    for i, p in enumerate(P):
        t = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized()
        out = V(p.x, p.y - .006, 0)
        out = (out - t * out.dot(t)).normalized()
        dn = t.cross(out).normalized()
        dn = dn if dn.z < 0 else -dn
        frames.append((p, t, out, dn))
    taper = lambda k: rad * M * min(1, .55 + 5 * min(k, 1 - k))
    core = []
    for i, (p, t, out, dn) in enumerate(frames):
        R = taper(i / (n - 1))
        core.append([p + (out * math.cos(a) * flat + dn * math.sin(a)) * R for a in [2 * math.pi * j / 12 for j in range(12)]])
    grid(core[::2], 'fur', weights, closed=True, caps=True, smooth=180)

    def at(k):
        x = clamp(k) * (n - 1)
        i = min(n - 2, int(x))
        a, b = frames[i], frames[i + 1]
        return [a[q].lerp(b[q], x - i) for q in range(4)]
    for ang0, size, count, wide, lift in ((-1.0, -.75, tufts * .5, .52, .16), (-.55, 1.5, tufts * .45, .66, .08), (.25, 1.3, tufts * .5, .70, .10), (.80, 1.05, tufts, .56, .20)):
        count = round(count)
        for j in range(count):
            k = (j + r_.uniform(.25, .75)) / count
            if not .012 < k < .988:
                continue
            p, t, out, dn = at(k)
            sgn = 1 if k > .5 else -1  # combed from the middle of the back towards the front
            R, L = taper(k), size * r_.uniform(.8, 1.2)
            lean, w0 = sgn * r_.uniform(.25, .75), wide * r_.uniform(.85, 1.2)
            rings = []
            for f, w in ((0, .4), (.3, .95), (.68, .7), (1, .015)):
                a = min(1.3, ang0 + f * L * .75)  # never curls in under the cape
                nrm = (out * math.cos(a) + dn * math.sin(a) * flat).normalized()
                tang = (dn * math.cos(a) - out * math.sin(a) * flat).normalized() * (1 if L > 0 else -1)
                on = p + (out * math.cos(a) * flat + dn * math.sin(a)) * R + t * lean * R * f ** 1.3 + nrm * R * (lift * f - .05 * (1 - f)) + tang * R * .5 * f ** 2.2
                h = R * .085 * (1 - f * .8) * min(1, .3 + 3 * f)
                w *= R * w0
                rings.append([on - t * w - nrm * h, on - t * w * .45 + nrm * h * .75, on + t * w * .45 + nrm * h * .75, on + t * w - nrm * h, on - nrm * h * 1.5])
            painted(grid(rings, 'fur', weights, closed=True, smooth=75), 'fur', (0, .3, .7, 1, .5), (0, .3, .68, 1))


def build_capelet():
    n = 41
    a, b = loop(COLLAR, n), loop(HEM, n)
    rows = []
    for i in range(7):
        t = i / 6
        row = []
        for j in range(n):
            p = a[j].lerp(b[j], t)
            k = j / (n - 1)
            sidew = math.sin(math.pi * clamp(abs(2 * k - 1) * 1.0)) ** .8 if 0 < k < 1 else 0
            bul = math.sin(math.pi * t) * lerp(2.5, 9.5, sidew)
            out = V(p.x, p.y, 0).normalized()
            row.append(pt(p.x + out.x * bul, p.y + out.y * bul, p.z - bul * .75 * sidew))
        rows.append(row)
    painted(grid(rows, 'cream', CAPELET_W, thick=.006, inner='cream_dark', smooth=80), 'capelet', span(n), span(7))
    fur(a, 15.5, .74, 26, CAPELET_W, seed=3)
    fur(b, 15.5, .66, 38, CAPELET_W, seed=5)


def build_bow():
    W = lambda p: {B('Spine2'): 1}
    d0 = -62  # depth of the knot
    for s in (-1, 1):
        # loop: a flattened, pinched pillow
        rows = []
        for i in range(13):
            t = i / 12
            x = lerp(2, 34, t)
            h = interp([(0, 4.5), (.25, 6.5), (.6, 10), (.85, 11.5), (.96, 10), (1, 7)], t)[0]
            th = interp([(0, 3.5), (.3, 5.5), (.7, 6.5), (.92, 4.5), (1, 1.2)], t)[0]
            cy = 237 + 1.5 * t + 2.5 * t * t
            r = []
            for j in range(16):
                a = 2 * math.pi * j / 16
                pinch = 1 - .32 * (1 - t) * math.exp(-(math.sin(a) / .35) ** 2)
                r.append(pt(s * x, d0 + 9 * t * t - th * math.cos(a) * pinch, cy - h * math.sin(a) + 2 * t * abs(math.cos(a))))
            rows.append(r)
        grid(rows, 'coral', W, closed=True, caps=True, smooth=80)
        # crease inside the loop
        tube([pt(s * x, d0 - z, y) for x, z, y in ((5, 4.0, 236), (12, 6.0, 236.2), (19, 6.6, 237))], .8 * M, 'coral_dark', W, sides=5)
        # tail
        rows = []
        for i in range(9):
            t = i / 8
            cx, cy = lerp(4, 20, t), lerp(241, 276, t)
            w = lerp(4, 8.5, t)
            r = []
            for u in [k / 4 * 2 - 1 for k in range(5)]:
                x, y = cx + u * w * .97, cy + (-u * 3.2) * (.4 + .6 * t)
                back = on_torso(x, max(y, 246), 0)
                r.append(V(s * x * M, min(back.y - 3.4 * M, lerp((d0 - 1) * M, back.y - 5 * M, ease(t * 1.4))) - 1.2 * M * math.sin(u * 2.6 + 1) * t, (FLOOR - y) * M))
            rows.append(r)
        grid(rows, 'coral', W, thick=.0042, inner='coral_dark', smooth=60)
    rows = []
    for i in range(9):
        a = math.pi * clamp(i / 8, .05, .95)
        rows.append([pt(5.6 * q_(math.cos(b), 3) * math.sin(a) ** .5, d0 - 1.5 - 7 * math.sin(b) * math.sin(a) ** .5, 237 - 7.8 * math.cos(a)) for b in [2 * math.pi * j / 16 for j in range(16)]])
    grid(rows, 'coral', W, closed=True, caps=True, smooth=80)


# ------------------------------------------------------------------ cape
EDGE = [(268, 74, 40), (290, 79, 48), (340, 84.5, 58), (400, 93, 68), (480, 110, 78), (548, 125, 85)]
MID = [(268, 49), (290, 56), (340, 68), (400, 82), (480, 100), (548, 111), (584, 115)]
CAPE_HEM = lambda u: interp([(0, 584), (.25, 580.5), (.48, 570), (.68, 556.5), (.85, 551), (1, 548)], abs(u))[0]
CX, CY = 0, 428  # centre of the summoning circle


def cape(x, y, off=0):
    """Back of the cape at sheet offset x (her left positive)."""
    w, de = interp(EDGE, min(y, 548))
    if y > 548:
        w += (y - 548) * .2
    dm = interp(MID, y)[0]
    u = clamp(x / w, -1, 1)
    folds = 7.5 * ease((y - 440) / 130) * math.cos((abs(u) - .60) * 13) * ease(abs(u) / .35) * (1 - abs(u) ** 8) + 3.2 * math.exp(-((y - 312) / 22) ** 2) * math.cos(u * 9)
    d = lerp(dm, de, abs(u) ** 2.3) + folds + off
    return pt(x, d, y)


def build_cape():
    us = [-1, -.995, -.94, -.93] + [lerp(-.93, .93, i / 24) for i in range(1, 24)] + [.93, .94, .995, 1]
    rows = []
    vs = [i / 13 for i in range(14)]
    for k in range(len(vs) + 3):
        r = []
        for u in us:
            hem = CAPE_HEM(u)
            y = lerp(268, hem - 8.6, vs[k]) if k < len(vs) else (hem - 7.8, hem - .8, hem)[k - len(vs)]
            w = interp(EDGE, min(y, 548))[0] + max(0, y - 548) * .2
            trim = 1.5 if (.935 < abs(u) < .999 or 0 <= k - len(vs) < 2) else 0
            r.append(cape(u * w, y, trim))
        rows.append(r)
    nv, nu = len(vs) - 1, len(us) - 1

    def glow(p, nn):
        x, y = p.x / M, FLOOR - p.z / M
        u, v = (x - CAPE_VIEW[0]) / CAPE_VIEW[2], (y - CAPE_VIEW[1]) / CAPE_VIEW[3]
        half = interp(EDGE, min(y, 548))[0] + max(0, y - 548) * .2
        if nn.y > .1 and abs(x) < .932 * half and y < CAPE_HEM(x / half) - 8.2:
            return (GLOW[0] + u * 256) / 1024, 1 - (GLOW[1] + v * 256) / 1024
        return None
    grid(rows, lambda i, j: 'gold' if i >= nv or j < 3 or j >= nu - 3 else 'cape', CAPE_W, thick=.0055, inner='cape_in', smooth=60, uv=glow)

    # summoning circle: raised rune lines
    G = lambda x, y, o: cape(CX + x, CY + y, o)

    def line(pts, half, closed=True):
        """Flat raised strip along pts (x, y)."""
        n = len(pts)
        rows_ = []
        for i in range(n):
            a, b, c = V(*pts[i - 1 if closed or i else 0], 0), V(*pts[i], 0), V(*pts[(i + 1) % n if closed else min(n - 1, i + 1)], 0)
            e1, e2 = (b - a), (c - b)
            e1 = e1.normalized() if e1.length > 1e-6 else e2.normalized()
            e2 = e2.normalized() if e2.length > 1e-6 else e1
            m = V(-e1.y - e2.y, e1.x + e2.x, 0).normalized()
            k = half / max(.35, m.dot(V(-e1.y, e1.x, 0)))
            rows_.append([G(b.x + m.x * k * q, b.y + m.y * k * q, o) for q, o in ((-1, -.4), (-.9, 1.3), (.9, 1.3), (1, -.4))])
        grid(rows_, 'rune', CAPE_W, ring=closed, smooth=30)
    circle = []
    for q in range(8):
        base = q * 45
        long_ = q % 2 == 0
        spike, wide = (69, 13) if long_ else (61.5, 6)
        circle.append((spike * math.sin(math.radians(base)), -spike * math.cos(math.radians(base))))
        nxt = 45 - (6 if long_ else 13)
        for j in range(6):
            a = math.radians(base + lerp(wide, nxt, j / 5))
            circle.append((54 * math.sin(a), -54 * math.cos(a)))
    line(circle, 2.2)
    line([(43 * math.sin(k * math.pi / 24), -43 * math.cos(k * math.pi / 24)) for k in range(48)], .9)
    for flip in (0, 180):
        tri = [(36 * math.sin(math.radians(flip + 120 * k)), -36 * math.cos(math.radians(flip + 120 * k))) for k in range(3)]
        pts = [tuple(lerp(tri[i][q], tri[(i + 1) % 3][q], j / 5) for q in (0, 1)) for i in range(3) for j in range(5)]
        line(pts, 1.9)
    for q in range(4):  # small solid darts inside the long points
        a = math.radians(90 * q)
        R = lambda x, y: (x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))
        o = [R(0, -56), R(5, -44.5), R(-5, -44.5)]
        add([G(*p, 1.2) for p in o] + [G(*p, -.4) for p in o], [(0, 1, 2), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], 'rune', CAPE_W, smooth=20)


def build():
    for f in (build_legs, build_boots, build_torso, build_skirts, build_sash, build_arms, build_cape, build_capelet, build_bow):
        n = len(parts)
        f()
        print('PART', f.__name__, sum(len(q) - 2 for p in parts[n:] for q in p['f']))
