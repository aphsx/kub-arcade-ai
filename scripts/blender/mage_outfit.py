"""Lyra's dress, front panel, collar, hooded capelet, belt and skirt (see build_mage.py). Numbers are sheet px or metres."""
from mage_common import *  # noqa: F403

# ------------------------------------------------------------------ body of the dress: (z, half width, front, back)
TORSO = [(1.160, .078, .054, .064), (1.140, .118, .078, .086), (1.110, .131, .099, .097), (1.070, .134, .117, .101), (1.030, .132, .126, .100), (.990, .128, .120, .096),
         (.950, .1225, .108, .090), (.910, .120, .101, .084), (.870, .123, .101, .080), (.830, .130, .104, .082), (.790, .138, .108, .090)]


def folds(az, z):
    """Creases gathering above the belt and under the bust."""
    a = math.radians(az)
    waist = math.exp(-((z - .895) / .030) ** 2) * math.sin(z * 175 + 1.7 * math.sin(2 * a) + 1.1 * math.cos(3 * a))
    bust = math.exp(-((z - .965) / .022) ** 2) * math.cos(2 * a) * math.sin(z * 120 + 2 * math.sin(a))
    return .015 * waist + .009 * bust


TS = surface(TORSO, 2.4, folds)
SKIRT = [(.875, .124, .101, .081), (.840, .1295, .104, .082), (.817, .137, .110, .087), (.795, .151, .115, .096), (.772, .165, .122, .109), (.7255, .186, .133, .129), (.679, .205, .142, .144),
         (.633, .222, .150, .155), (.586, .238, .157, .165), (.547, .250, .162, .171), (.500, .262, .167, .177)]
KS = surface(SKIRT, 2.25, lambda az, z: .028 * clamp((.80 - z) / .25) * math.cos(math.radians(az) * 8))
CAPE = [(1.190, .080, .064, .072), (1.168, .115, .083, .092), (1.138, .158, .104, .106), (1.095, .205, .121, .115), (1.055, .238, .131, .120), (1.030, .253, .135, .122), (1.000, .262, .138, .125), (.950, .268, .140, .128)]
_C = surface(CAPE, 2.2, lambda az, z: .032 * clamp((1.12 - z) / .10) * math.sin(math.radians(az) * 7 + .5) * abs(math.cos(math.radians(az))))


def CS(az, z, off=0):
    """The capelet, swept back at the sides, where the arms hang."""
    p = _C(az, z, off)
    p.x += math.copysign(.007 * math.exp(-((z - 1.105) / .035) ** 2) * math.sin(math.radians(az)) ** 4, p.x)  # room for the shoulder
    k = clamp(abs(p.x) / .23)
    return p + V(0, .034 * k * k * (3 - 2 * k), 0)


def az_back(S, x, z):
    lo, hi = 90, 180
    for _ in range(30):
        m = (lo + hi) / 2
        lo, hi = (lo, m) if S(m, z).x < x else (m, hi)
    return lo


def SKW(p):
    """Skirt: hips at the waist, thighs further down; the middle is shared so the panel stays whole."""
    k = clamp((.80 - p.z) / .24)
    k = .80 * k * k * (3 - 2 * k)
    side = clamp(.5 + p.x / .21)
    side = side * side * (3 - 2 * side)
    return top4({B('Hips'): 1 - k, B('LeftUpLeg'): k * side, B('RightUpLeg'): k * (1 - side)})


def CPW(p):
    """Capelet: over the shoulder joint it moves with the sleeve underneath."""
    n = 'Left' if p.x > 0 else 'Right'
    k = clamp((abs(p.x) - .085) / .095)
    k = k * k * (3 - 2 * k)
    acc = {b: w * (1 - k) for b, w in TORSO_W(p).items()}
    for b, w in ((n + 'Arm', .86), (n + 'Shoulder', .14)):
        acc[B(b)] = acc.get(B(b), 0) + w * k
    return top4(acc)


def ornament(S, az, z, w, h, off, weights, tilt=0, depth=.0045):
    p = S(az, z, off)
    e = S(az + 2, z, off) - S(az - 2, z, off)
    up = (S(az, z + .01, off) - S(az, z - .01, off)).normalized()
    n = e.cross(up).normalized()
    n = n if n.dot(V(p.x, p.y, 0)) > 0 else -n
    gem(p, n, up + e.normalized() * tilt, w * M, h * M, depth, weights(p), 'gold_light' if w > 5 else 'gold', 'gold', 'gold_dark')


def seam(S, pts, weights, r=.0013, off=.0010):
    tube(spline([S(a, z, off) for a, z in pts], n=4), r, 'robe_in', weights, sides=4)


# ------------------------------------------------------------------ dress
def build_torso():
    zs = [lerp(1.160, .800, i / 20) for i in range(21)]
    grid([ring_(TS, z, 0, 42) for z in zs], 'robe', TORSO_W, closed=True, caps=True, smooth=80)
    f = front_view(cage(TS, zs))
    for s in (-1, 1):
        seam(TS, [(s * a, z) for a, z in ((62, 1.08), (56, 1.02), (54, .95), (55, .90), (52, .865))], TORSO_W)
        seam(TS, [(s * a, z) for a, z in ((128, 1.08), (134, 1.0), (138, .93), (136, .865))], TORSO_W)
    # white panel with its V neckline; it creases under the bust
    crease = lambda u, v: .0022 * math.exp(-((v - 300) / 7) ** 2) - .0022 * math.exp(-((v - 314) / 6) ** 2) + .0016 * math.sin((v - 340) * .28 + (u - 293) * .05) * clamp((v - 335) / 15)
    plate(f, [(270, 263), (293.5, 276), (317, 263), (322.5, 302), (320.5, 335), (321.5, 372), (265.5, 372), (266.5, 335), (264.5, 302)], 'panel', TORSO_W, h=.0060, trim=4.6, lift=.0028, step=5, bulge=crease)
    for v in (297.5, 336):
        up = f(293.5, v - 9) - f(293.5, v + 9)  # lies on the slope of the chest
        gem(f(293.5, v, .0078), V(1, 0, 0).cross(up), up, 6.6 * M, 11 * M, .0062, TORSO_W, rim=.0013)
    # throat piece: a gold fork over a white keyhole
    W = lambda p: {B('Spine2'): .7, B('Neck'): .3}
    y_piece = [(290, 234), (297, 234), (298.5, 241), (307, 253), (300.5, 253), (293.5, 245), (286.5, 253), (280, 253), (288.5, 241)]
    plate(f, [(293.5, 242), (303, 254), (284, 254)], 'panel', W, h=.0030, step=8)
    plate(f, y_piece, 'gold', W, h=.0065, bevel=.8, step=8)


def build_collar():
    table = [(1.222, .0550, .0530, .0560), (1.200, .0560, .0550, .0570), (1.170, .0640, .0600, .0640), (1.135, .0800, .0720, .0760)]
    base = surface(table, 2.1)
    S = lambda az, z, off=0: base(az, z, off) + V(0, .006, 0)
    W = lambda p: {B('Spine2'): .5, B('Neck'): .5}
    top = lambda az: 1.2235 - .0145 * clamp((abs(180 - az) - 60) / 100)
    n = 28
    open_ = lambda t: lerp(2, 27, t)  # half opening in degrees
    rows = []
    for i in range(6):
        t = i / 5
        rows.append([])
        for j in range(n + 1):
            a0 = open_(t)
            az = lerp(a0, 360 - a0, j / n)
            rows[-1].append(S(az, lerp(1.146, top(az), t)))
    grid(rows, 'robe_dark', W, thick=.005, inner='robe_in', smooth=60)
    left = [(open_(t), lerp(1.146, top(open_(t)), t)) for t in (0, .33, .66)]
    path = left + [(lerp(open_(1), 360 - open_(1), j / n), top(lerp(open_(1), 360 - open_(1), j / n))) for j in range(n + 1)] + [(360 - a, z) for a, z in left[::-1]]
    border(S, path, 'gold', W, band=.0080, thick=.005, inside=(180, 1.15), scale=.057, lift=.0025)


# ------------------------------------------------------------------ hood and capelet
def build_cape():
    x_edge = lambda z: lerp(.040, .070, clamp((1.095 - z) / .125))
    hem_z = lambda az: 1.0315 - (.066 * clamp((90 - az) / 62) ** 1.5 if az < 90 else .068 * math.sin(math.radians(az - 90)) ** 2)
    a1 = az_at(CS, x_edge(.967), .967)
    n = 23
    half = [lerp(a1, 180, i / n) for i in range(n + 1)]
    hem = [(a, hem_z(a)) for a in half] + [(360 - a, hem_z(a)) for a in half[-2::-1]]

    ztop = lambda c: lerp(1.104, 1.172, clamp((min(c, 360 - c) - a1) / 45) ** .8)  # the front starts under the strap

    def az(c, t):
        z = lerp(ztop(c), hem_z(min(c, 360 - c)), t)
        a0 = az_at(CS, x_edge(z), z)
        return 180 + (c - 180) * (180 - a0) / (180 - a1)
    drape(CS, hem, ztop, az, 'robe', CPW, rows=8, band=.0122, thick=.006)

    # the hood lies on the shoulders: a rolled ring, thin at the strap, deep behind, hanging to a soft point
    m, k = 16, 44

    wrap = lambda q: (q + math.pi) % (2 * math.pi) - math.pi

    def hood(a, t):
        c, s = math.cos(t), math.sin(t)
        back = clamp((1 - c) / 2)
        side = abs(s)
        d = abs(wrap(t)) * 180 / math.pi
        cz, rr, f = interp([(0, 1.106, .007, .104), (18, 1.114, .010, .104), (38, 1.133, .0165, .102), (60, 1.153, .026, .100), (90, 1.164, .034, .096), (180, 1.166, .040, .096)], d)
        fold_ = 1 - .17 * math.exp(-wrap(a - 1.0 - .5 * back) ** 2 / .05) * clamp(back * 3) - .13 * math.exp(-wrap(a - 5.6 + .4 * back) ** 2 / .04)
        out, up = math.cos(a) * rr * fold_, math.sin(a) * rr * fold_
        w, b = .110, .090
        x = (w + out) * s
        y = .010 - ((f if c > 0 else b) + out) * c
        if a > math.pi:
            hang = clamp((back - .45) / .55) ** 1.3 * (1 - .75 * side ** 1.5)
            up *= 1 + 1.9 * hang
            y += .012 * hang * abs(math.sin(a))
        return V(x, y, cz + up - out * (.68 * side + .30 * back))
    rows = [[hood(2 * math.pi * i / m, 2 * math.pi * j / k) for j in range(k)] for i in range(m)]
    W = lambda p: top4({**{b: v * .8 for b, v in CPW(p).items()}, B('Neck'): .2})
    grid(rows, lambda i, j: 'robe_in' if 6 <= i <= 10 else 'robe', W, closed=True, ring=True, smooth=80)
    for s in (-1, 1):  # gold edge of the opening
        tube([hood(2.35, s * t) + V(0, -.001, .001) for t in [lerp(.22, 1.75, i / 14) for i in range(15)]], [.0033] * 12 + [.0028, .002, .001], 'gold', W, sides=6)

    # strap and buttons
    zs = [lerp(1.172, 1.0, i / 24) for i in range(25)]
    f = front_view(cage(CS, zs, .004))
    sag = lambda u: 3.2 * (1 - ((u - 293.5) / 25) ** 2)
    us = [lerp(268.5, 318.5, i / 10) for i in range(11)]
    poly = [(u, 249.8 + sag(u)) for u in us] + [(u, 261.2 + sag(u)) for u in us[::-1]]
    plate(f, poly, 'strap', TORSO_W, h=.0100, base_h=-.002, trim=2.0, trim_mat='strap_dark', lift=.0012, bevel=.8, step=5)
    for u in (268.7, 318.3):
        p = f(u, 256, .0105)
        nn = V((u - 293.5) * .012, -1, .22).normalized()
        e1 = V(0, 0, 1).cross(nn).normalized()
        ax = (e1, nn.cross(e1), nn)
        ellipsoid(p, ax, (.0128, .0128, .0052), 'gold_dark', TORSO_W, 18, 8)
        tube([p + nn * .003 + (e1 * math.cos(q * math.pi / 9) + ax[1] * math.sin(q * math.pi / 9)) * .0108 for q in range(18)], .0024, 'gold', TORSO_W, closed=True, sides=6)
        ellipsoid(p + nn * .0025, ax, (.0074, .0074, .0052), 'gold_light', TORSO_W, 14, 8)


# ------------------------------------------------------------------ belt
def build_belt():
    BS = surface([(.90, .133, .117, .083), (.843, .1335, .117, .083), (.817, .1385, .1175, .0895), (.80, .141, .119, .092)], 2.4)
    z0, z1 = Z(380.5), Z(358.5)
    prof = [(0, -.012), (0, .002), (.05, .0042), (.13, .0046), (.17, .0040), (.21, .0046), (.5, .0052), (.79, .0046), (.83, .0040), (.87, .0046), (.95, .0042), (1, .002), (1, -.012)]
    mats = ['belt_dark', 'belt_dark', 'belt', 'belt_dark', 'belt_dark', 'belt', 'belt', 'belt_dark', 'belt_dark', 'belt', 'belt_dark', 'belt_dark']
    grid([ring_(BS, lerp(z0, z1, t), h, 48) for t, h in prof], lambda i, j: mats[i], TORSO_W, closed=True, smooth=50)
    f = front_view(cage(BS, [lerp(.80, .90, i / 12) for i in range(13)]))
    # free end with its rounded tip, buckle, prong, holes
    tip = [(298, 362.5), (326, 362.5), (332, 364.5), (335.5, 369), (335.5, 376), (332, 381), (326, 383.3), (298, 382.5)]
    plate(f, tip, 'belt_light', TORSO_W, h=.0098, base_h=.001, trim=1.8, trim_mat='belt_dark', lift=.0008, bevel=.7, step=5)
    plate(f, [(278, 362), (309, 362), (309, 383), (278, 383)], 'belt', TORSO_W, h=.0095, base_h=.001, bevel=.8, step=7)
    x0, x1, y0, y1, c = 278.5, 308.5, 361.5, 384.5, 2.5
    r = [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]
    buckle(f, r, .0052, TORSO_W, .0145)
    tube([f(u, 373, h) for u, h in ((279, .0185), (283, .0175), (288.5, .0125))], [.0034, .0030, .0022], 'gold_light', TORSO_W, sides=6)
    for u, h in ((266.5, .0052), (321.5, .0100)):
        rivet(f(u, 372.5, h - .0008), (0, -1, 0), .0036, TORSO_W, 'hole')


# ------------------------------------------------------------------ skirt
def build_skirt():
    f_ = lambda px, py: (az_at(KS, abs(fx(px)), Z(py)), Z(py))
    b_ = lambda px, py: (az_back(KS, abs(bx(px)), Z(py)), Z(py))
    keys = [f_(332, 489), f_(364.5, 506.5), f_(379.5, 483), (91, Z(501)), b_(968.5, 484), b_(982, 507), b_(1015.5, 490), (180, Z(515))]
    a1 = keys[0][0] - 5
    keys[0] = (a1, Z(486))
    hem = []
    for (a, z), (b, y) in zip(keys, keys[1:]):
        k = 4
        for i in range(k):
            t = i / k
            hem.append((lerp(a, b, t), lerp(z, y, t)))
    hem.append(keys[-1])
    hem += [(360 - a, z) for a, z in hem[-2::-1]]
    edge = lambda z: lerp(27.5, 39, clamp((Z(383) - z) / (Z(487) - Z(383)) * -1)) * M  # panel half width

    def az(c, t):
        z = lerp(.868, Z(486), t)
        a0 = az_at(KS, edge(z), z) - 5
        return 180 + (c - 180) * (180 - a0) / (180 - a1)
    drape(KS, hem, lambda c: .868, az, 'robe', SKW, rows=8, band=.0155, edges=(False, False), thick=.006)
    # front panel
    ph = [(c, lerp(Z(515), Z(488), abs(c))) for c in (-1, -.7, -.42, -.24, -.1, 0, .1, .24, .42, .7, 1)]
    paz = lambda c, t: c * az_at(KS, edge(lerp(.868, Z(488), t)), lerp(.868, Z(488), t))
    drape(KS, ph, lambda c: .868, paz, 'panel', SKW, off=.0065, rows=10, band=.0122, thick=.006, inner='panel_dark')
    for v, w, h in ((420, 8, 13.6), (466.5, 8.4, 14.6)):
        p = KS(0, Z(v), .0070)
        up = KS(0, Z(v) + .02, 0) - KS(0, Z(v) - .02, 0)
        gem(p, V(1, 0, 0).cross(up), up, w * M, h * M, .0070, SKW(p), rim=.0014)
    # gold finials on the notches, loose diamonds between them, seams up to the belt
    for s in (-1, 1):
        for i, lift in ((2, 9.5), (4, 9.5), (6, 9)):
            a, z = keys[i]
            ornament(KS, s * a, z + (lift + 3.5) * M, 4.6, 8.6, .0022, SKW)
            seam(KS, [(s * lerp(a, a * .97 + 2, t), lerp(z + 26 * M, .825, t)) for t in (0, .5, 1)], SKW, .0009)
        a, z = f_(353.7, 458)
        ornament(KS, s * a, z, 6, 13, .0018, SKW, -s * .10)
        a, z = b_(992, 458)
        ornament(KS, s * a, z, 6, 13, .0018, SKW, s * .10)
    # dark underskirt, closed below
    rows = [ring_(KS, z, -.012, 36) for z in (.84, .78, .72, .67)]
    rows += [[V(p.x * k, p.y * k, z) for p in rows[-1]] for k, z in ((.93, .655), (.6, .662), (.25, .668))]
    grid(rows, 'robe_in', SKW, closed=True, caps=True, smooth=80)


def build():
    build_torso()
    build_collar()
    build_cape()
    build_belt()
    build_skirt()
