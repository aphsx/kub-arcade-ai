"""Lyra's sleeves, turned cuffs, fingerless gloves, tights and boots. Used by build_mage.py.

Outlines are sheet px (see mage_common.py), measured on her right side and mirrored; dx = px from the centre line.
"""
from mage_common import *  # noqa: F403

TAU = 2 * math.pi
bump = lambda x, c, w: math.exp(-((x - c) / w) ** 2)
ease = lambda t: (lambda k: k * k * (3 - 2 * k))(clamp(t))


def paint(part, name, cy, w, z0, z1):
    """Wraps a painted material by depth, so its folds meet at the sides instead of jumping from front to back."""
    k = atlas.TEXTURED.index(name)
    part['uv'] = lambda p, _: ((k + clamp(.5 + (p.y - cy) / w, .02, .98)) * atlas.TEX / SIZE, 1 - (atlas.TEX_Y + clamp((z1 - p.z) / (z1 - z0), .02, .98) * atlas.TEX) / SIZE)
    return part


def sew(rows, mats, weights, **kw):
    """Closed rows; mats: one swatch per gap between rows."""
    return grid(rows, lambda i, j: mats[i], weights, closed=True, **{'smooth': 50, **kw})


# ------------------------------------------------------------------ sleeves
# (dx, py, depth y, radius px): centre line of the sleeve
SLEEVE = [(44, 252, .026, 18), (66, 264, .030, 20.5), (88, 298, .034, 20), (110, 332, .036, 19.2), (128, 359, .029, 19), (141, 378, .022, 18), (149, 388, .019, 16.5)]


def arm_path(s, n):
    pts = spline([(dx, py, y / M, r) for dx, py, y, r in SLEEVE], n=n)
    return [(V(s * p[0] * M, p[2] * M, Z(p[1])), p[3] * M) for p in pts]


def frame(path, i, s):
    a, b = path[max(0, i - 1)][0], path[min(len(path) - 1, i + 1)][0]
    d = (b - a).normalized()
    u = V(s, 0, 0)
    u = (u - d * u.dot(d)).normalized()  # towards the outside of the arm
    f = V(0, -1, 0)
    f = (f - d * f.dot(d) - u * f.dot(u)).normalized()  # forward
    return d, u, f


def sleeve(s, n):
    el = joint(n + 'ForeArm')
    axis = (joint(n + 'Hand') - joint(n + 'Arm')).normalized()

    def W(p):
        k = ease((p - el).dot(axis) / .11 + .5)
        out = clamp((abs(p.x) - .115) / .075)
        up = {B(n + 'Arm'): .35 + .65 * out, B(n + 'Shoulder'): .65 * (1 - out)}
        return top4({**{b: w * (1 - k) for b, w in up.items()}, B(n + 'ForeArm'): k})
    path = arm_path(s, 5)
    m, rows = len(path), []
    for i, (c, r) in enumerate(path):
        d, u, f = frame(path, i, s)
        t = i / 5  # one unit per span of SLEEVE
        row = []
        for j in range(18):
            a = TAU * j / 18
            ca, sa = math.cos(a), math.sin(a)  # ca: outside, sa: front
            inner = clamp(.5 - .5 * math.cos(a - math.radians(130)))
            g = 0
            for tc, w, h, ph in ((1.55, .24, .8, 2.2), (2.55, .20, 1.5, 1.2), (3.1, .20, 1.7, 2.2), (3.75, .24, 1.3, .4), (4.35, .2, 1.4, 3.4)):
                q = t - tc - .30 * math.sin(a + ph)  # creases run round the arm on a slant and fade out
                g += h * (bump(q, 0, w) - .85 * bump(q, w * 1.7, w * .8)) * (.35 + .65 * clamp(.5 + .5 * math.cos(a - ph)))
            row.append(c + (u * ca + f * sa) * (r + g * M))
        rows.append(row)
    paint(grid(rows, 'robe', W, closed=True, caps=True, smooth=80), 'robe', .03, .12, .70, 1.14)


NOTCH = 14.5  # depth of the zigzag, px


def cuff(s, n):
    """Turned-up cuff: gold hem at the hand, gold line that dips into a V at the front, outside, back and inside."""
    W = {B(n + 'ForeArm'): 1}
    top, bot = V(s * 134.5 * M, .024, Z(369.5)), V(s * 153.5 * M, .015, Z(394))
    d = (bot - top)
    L = d.length
    d.normalize()
    u = V(s, 0, 0)
    u = (u - d * u.dot(d)).normalized()
    f = V(0, -1, 0)
    f = (f - d * f.dot(d) - u * f.dot(u)).normalized()
    R = lambda a: lerp(24.6, 26.6, a / (L / M)) * M  # a: px down from the upper edge
    P = lambda th, a, h: top + d * a * M + (u * math.cos(th) + f * math.sin(th)) * (R(a) + h)
    # upper edge as a closed polyline (arc px, px down)
    k = 25
    edge = []
    for q in range(4):
        c = math.pi / 2 * (q + 1)
        lean = .05 if q % 2 == 0 else 0
        for dt, a in ((-.60, .2), (-.41, 0), (-.25, -.4), (-.02 + lean, NOTCH), (.24, -.4), (.42, 0), (.62, .2), (.79, .4)):
            edge.append(Vector(((c + dt) * k, a)))
    m, per = len(edge), TAU * k

    def off(w):
        out = []
        for i, p in enumerate(edge):
            a = edge[i - 1] - (Vector((per, 0)) if i == 0 else Vector((0, 0)))
            b = edge[(i + 1) % m] + (Vector((per, 0)) if i == m - 1 else Vector((0, 0)))
            e1, e2 = (p - a).normalized(), (b - p).normalized()
            n1, n2 = Vector((-e1.y, e1.x)), Vector((-e2.y, e2.x))
            h = (n1 + n2).normalized()
            out.append(p + h * min(w / max(.4, h.dot(n1)), 1.9 * w))
        return out
    ln = lambda ps, h: [P(p.x / k, p.y, h) for p in ps]
    g0, g1 = off(.5), off(3.6)
    aL = L / M
    even = [edge[i].x / k for i in range(m)]
    mid = lambda t: [P(lerp(p.x / k, th, t), lerp(p.y, aL - 4.2, t), .0012 * math.sin(math.pi * t) * (1 + math.sin(3 * th))) for p, th in zip(g1, even)]
    flat = lambda a, h: [P(th, a, h) for th in even]
    rows = [[P(th, 17, -.013) for th in even], ln(edge, -.0055), ln(edge, .0010), ln(g0, .0032), ln(g1, .0032), ln(g1, .0002), mid(.5), flat(aL - 4.2, .0002), flat(aL - 4.2, .0034), flat(aL - .5, .0036), flat(aL, .0016),
            flat(aL, -.0050), flat(aL - 3.4, -.0060), flat(aL - 4, -.0085), flat(aL - 17, -.0165)]
    sew(rows, ['robe_in', 'gold_dark', 'gold', 'gold', 'gold', 'robe', 'robe', 'gold', 'gold', 'gold', 'gold', 'gold_dark', 'gold_dark', 'robe_in'], W, smooth=42)


# ------------------------------------------------------------------ gloves and fingers
def hand(s, n):
    J = lambda k: joint(n + 'Hand' + k)
    # palm: (centre x, centre y, z, half thickness, half width)
    prof = [(.350, .020, .824, .0225, .0265), (.364, .017, .797, .0220, .0262), (.374, .013, .770, .0215, .0320), (.384, .011, .746, .0200, .0400), (.392, .010, .729, .0180, .0445), (.3965, .010, .719, .0145, .0440), (.3990, .010, .713, .0080, .0400)]
    ks = [(.048, 'Pinky'), (.024, 'Ring'), (-.002, 'Middle'), (-.028, 'Index')]

    def WP(p):
        k = ease((.815 - p.z) / .04)
        a = ease((.741 - p.z) / .022)  # below the knuckles the glove follows the fingers
        w = {B(n + 'ForeArm'): 1 - k, B(n + 'Hand'): k * (1 - a)}
        for y, f in ks:
            w[B(f'{n}Hand{f}1')] = k * a * math.exp(-((p.y - y) / .012) ** 2)
        return top4(w)
    rows = []
    for i, q in enumerate(spline(prof, n=2)):
        x, y, z, a, b = q
        row = []
        for j in range(20):
            t = TAU * j / 20
            c, sn = math.cos(t), math.sin(t)
            fy = y + q_(sn, 2.5) * b  # soft furrows between the fingers
            knuckle = .0022 * ease((.742 - z) / .03) * (math.cos((fy + .002) / .0253 * TAU) - .6)
            pad = .0035 * bump(z, .752, .016) * max(0, -c)
            row.append(V(s * (x + q_(c, 2.5) * a + knuckle * q_(c, 2.5) - (0 if c > 0 else pad)), y + q_(sn, 2.5) * b, z + .22 * q_(c, 2.5) * a))
        rows.append(row)
    grid(rows, 'glove', WP, closed=True, caps=True, smooth=80)

    # seam along the back of the hand and a wrist seam on the thumb side
    for y0, y1 in ((.004, -.004), (.028, .034)):
        surf = parts[-1] if y0 == .004 else surf
        v = View(bvh(surf), lambda a, c: V(0, a, c), (-s, 0, 0))
        tube([v(lerp(y0 * .5 + .008, y1, t), lerp(.782, .728, t), .0004) for t in (0, .25, .5, .75, 1)], .0010, 'glove_dark', WP, sides=5)

    # thumb base, blending into the palm
    th = [J('Thumb' + str(i)) for i in (1, 2, 3, 4)]
    TW = [B(n + 'HandThumb' + str(i)) for i in (1, 2, 3)]

    def W_T(p):
        a, b = clamp((th[1].z + .006 - p.z) / .012), clamp((th[2].z + .005 - p.z) / .010)
        return top4({TW[0]: 1 - a, TW[1]: a * (1 - b), TW[2]: a * b})
    base = spline([V(s * .374, .004, .775), th[0].lerp(th[1], .45), th[1], th[2] + V(0, 0, .004)], n=3)
    k = len(base)
    tube(base, [lerp(.0195, .0128, ease(i / (k - 1) * 1.25)) for i in range(k)], 'glove', lambda p: top4({**{b: w * clamp((.768 - p.z) / .02) for b, w in W_T(p).items()}, B(n + 'Hand'): 1 - clamp((.768 - p.z) / .02)}), sides=10, ends=False)

    def finger(path, r, w):
        m = len(path)
        rad = []
        for i in range(m):
            t = i / (m - 1)
            rad.append(r * (1 + .04 * bump(t, .45, .12) - .16 * t))
        d, r1 = (path[-1] - path[-2]).normalized(), rad[-1]
        tip = path[-1] - d * r1 * .45  # a true half ball at the end
        path = path[:-1] + [tip + d * r1 * k for k in (0, .5, .8, .95, 1)]
        rad = rad[:-1] + [r1 * k for k in (1, .87, .6, .31, .04)]
        tube(path, rad, 'skin', w, sides=8, ends=False)

    finger(spline([th[1].lerp(th[2], .6), th[2], th[2].lerp(th[3], .5), th[3] + V(0, 0, -.001)], n=3), .0110, W_T)
    for name, r, out in (('Index', .0103, -.0010), ('Middle', .0107, 0), ('Ring', .0101, 0), ('Pinky', .0089, .0010)):
        p = [J(name + str(i)) for i in (1, 2, 3, 4)]
        nm = [B(f'{n}Hand{name}{i}') for i in (1, 2, 3)]

        def WF(q, p=p, nm=nm):
            a, b, c = clamp((.735 - q.z) / .014), clamp((p[1].z + .005 - q.z) / .010), clamp((p[2].z + .005 - q.z) / .010)
            return top4({B(n + 'Hand'): 1 - a, nm[0]: a * (1 - b), nm[1]: a * b * (1 - c), nm[2]: a * b * c})
        dn = (p[1] - p[0]).normalized()
        c = p[1].lerp(p[2], .16) + V(s * -.0008, 0, 0)
        tube([c - dn * .026, c - dn * .014, c - dn * .0015, c, c], [r * .85, r * 1.18, r * 1.22, r * 1.16, r * .9], 'glove', WF, sides=8, ends=False)
        finger(spline([p[1].lerp(p[2], .06), p[1].lerp(p[2], .45), p[2], p[2].lerp(p[3], .5), p[3] + (p[3] - p[2]).normalized() * .002], n=2), r, WF)


# ------------------------------------------------------------------ legs
# (py, centre dx, half width, centre side px, half depth) of the tights
LEG = [(425, 34, 30, 668, 37), (450, 36, 30.5, 670, 36), (480, 40, 28.5, 673.5, 33), (507, 43.5, 26, 675, 29.5), (530, 45.5, 23, 674.5, 26), (548, 46, 21.6, 673, 24.8), (562, 48.5, 21.6, 669, 24.8), (578, 51, 21.6, 663.5, 24.6), (592, 53, 21, 661, 23.5), (606, 54, 19.5, 660, 22.5)]
# boot shaft and foot: (py, centre dx, half width, back px, front px)
SHAFT = [(600, 54, 21.5, 634, 686), (627, 55.5, 21, 633, 683), (640, 56.5, 19.2, 635, 681), (655, 57.5, 17.2, 637, 679), (668, 58.3, 16.2, 638, 678), (675, 59, 17.6, 635.5, 681), (680, 59.4, 18, 634.5, 681.5), (685, 59.8, 17, 636, 682), (691, 61, 17.3, 634, 688)]


def tights(s, n):
    kn = joint(n + 'Leg').z

    def W(p):
        k = ease((kn + .050 - p.z) / .10)
        h = ease((p.z - .60) / .10)
        return top4({B(n + 'UpLeg'): (1 - k) * (1 - .75 * h), B('Hips'): .75 * h * (1 - k), B(n + 'Leg'): k})
    rows = []
    for q in range(18):
        py = lerp(LEG[0][0], LEG[-1][0], q / 17)
        c, w, y, d = interp(LEG, py)
        row = []
        for j in range(18):
            a = TAU * j / 18
            sn, cs = math.sin(a), math.cos(a)  # 0 = front, sn > 0 outside
            knee = 1.1 * bump(py, 553, 9) * max(0, cs) ** 3 - .8 * bump(py, 570, 6) * max(0, cs) ** 3
            back = -.8 * bump(py, 556, 6) * max(0, -cs) ** 2 + .6 * bump(py, 548, 4) * max(0, -cs) ** 2
            row.append(V(s * (c + sn * (w + knee + back)) * M, sy(y + cs * (d + knee + back)), Z(py)))
        rows.append(row)
    return paint(grid(rows, 'tights', W, closed=True, caps=True, smooth=80), 'tights', 0, .17, .28, .74)


def pelvis():
    rows = [[V(w * M * q_(math.sin(TAU * j / 20), 2.3), .002 - d * M * q_(math.cos(TAU * j / 20), 2.3), Z(py)) for j in range(20)]
            for py, w, d in ((378, 44, 31), (400, 53, 36), (425, 60, 41), (445, 58, 40), (460, 42, 31), (470, 20, 17))]
    grid(rows, 'tights', {B('Hips'): 1}, closed=True, caps=True, smooth=80)


def FOOT_W(s, n):
    def W(p):
        k = ease((.135 - p.z) / .07)
        t = ease((-.038 - p.y) / .045) * clamp((.095 - p.z) / .03)
        return top4({B(n + 'Leg'): 1 - k, B(n + 'Foot'): k * (1 - t), B(n + 'ToeBase'): k * t})
    return W


def foot_ring(s, py, back, front, wb, wf, pw=2.25, off=0, count=22, z=None):
    """Horizontal slice of the foot, splayed outwards: heel half width wb, ball half width wf."""
    mid, half = (back + front) / 2, (front - back) / 2 + off
    row = []
    for j in range(count):
        a = TAU * j / count
        if z:  # the sole needs its points along the sides, to cut the heel
            a += .27 * math.sin(2 * a)
        sn, cs = math.sin(a), math.cos(a)
        y = mid + half * q_(cs, pw)
        t = clamp((y - 640) / 70)
        hw = lerp(wb, wf, ease(t)) + off
        cx = 60.5 + 7.0 * clamp((y - 650) / 72)
        row.append(V(s * (cx + hw * q_(sn, pw)) * M, sy(y), Z(py) if z is None else z(y)))
    return row


def boot(s, n):
    W = FOOT_W(s, n)
    rows = []
    for q in range(21):
        py = lerp(SHAFT[0][0], SHAFT[-1][0], (q / 20) ** .75)
        c, w, b, f = interp(SHAFT, py)
        row = []
        for j in range(20):
            a = TAU * j / 20
            sn, cs = math.sin(a), math.cos(a)
            t = py - 1.8 * math.sin(2 * a + .8) - 1.6 * cs  # slanted ankle wrinkles
            g = .9 * bump(t, 671, 2.6) - 1.0 * bump(t, 676.5, 1.8) + .8 * bump(t, 681, 2.4) - .8 * bump(t, 686, 1.8) + .5 * bump(t, 654, 4) * max(0, cs)
            row.append(V(s * (c + sn * (w + g)) * M, sy((b + f) / 2 + cs * ((f - b) / 2 + g)), Z(py)))
        rows.append(row)
    for py, b, f, wb, wf in ((694.5, 633, 692, 17.6, 19), (698, 632, 698, 17.8, 20.5), (701, 631.5, 705, 18, 22), (703.3, 631, 711, 18, 23), (705.5, 631, 716, 18, 23.8), (709, 631, 721, 18, 24.6), (713.5, 631, 725, 18, 25), (718.5, 631.5, 726.5, 18, 25.2), (728, 632, 726.5, 17.8, 25)):
        rows.append(foot_ring(s, py, b, f, wb, wf, count=20))
    b_ = paint(grid(rows, 'boot', W, closed=True, smooth=80), 'boot', -.02, .24, 0, .36)
    surf = bvh(b_)
    # sole with a low heel: welt, side wall, hollow arch
    arch = lambda y: ease((y - 657) / 5) * ease((684 - y) / 12)
    top_z = lambda y: Z(lerp(718, 725.5, ease((y - 640) / 45)))
    low_z = lambda y: .0005 + .0125 * arch(y)
    R = lambda off, z, pw=2.35: foot_ring(s, 0, 631.5, 726.5, 17.8, 25, pw, off, 26, z)
    under = R(.3, low_z)
    spine_ = [V((p.x + under[-j % len(under)].x) / 2, p.y, p.z) for j, p in enumerate(under)]  # flat underside, zipped along the middle
    sew([R(-.6, lambda y: top_z(y) + .002), R(.8, lambda y: top_z(y)), R(.9, lambda y: top_z(y) - .0030), R(.3, lambda y: top_z(y) - .0045), R(.9, lambda y: top_z(y) - .0065), R(.9, lambda y: low_z(y) + .003), under, spine_],
        ['boot_dark', 'boot_dark', 'seam', 'sole', 'sole', 'sole', 'sole'], W, smooth=50)
    # stitched seams: back seam, side seam sweeping to the sole, toe cap
    seam = lambda v, pts: tube([v(p[0], p[1], .0006) for p in spline([(*q, 0) for q in pts], n=4)], .0014, 'boot_dark', W, sides=4)
    for sd in (1, -1):
        ov = View(surf, lambda a, c: V(0, sy(a), Z(c)), (-sd * s, 0, 0))
        seam(ov, ((676, 691), (668, 697), (657, 703), (649, 710), (646, 716)))
    dv = View(surf, lambda a, c: V(s * a * M, sy(c), 0), (0, 0, -1))
    seam(dv, ((47, 703), (53, 707), (66, 709.5), (79, 706.5), (85.5, 702)))
    return surf


def boot_cuff(s, n):
    W = {B(n + 'Leg'): 1}
    # (py, centre dx, half width, back px, front px)
    T = [(578, 52.6, 27.0, 632.5, 689.5), (590, 53, 28, 632, 690), (604, 54, 28.8, 629, 691), (618, 55.5, 29.8, 625, 692), (632, 56, 30.4, 623, 692.5)]

    def S(az, z, off=0):  # az 0 = front, 90 = outside
        py = 733 - z / M
        c, w, b, f = interp(T, py)
        a = math.radians(az)
        k = 1 + .012 * math.sin(a * 5 + 1) * clamp((py - 592) / 20)
        return V(s * (c * M + math.sin(a) * (w * M * k + off)), sy((b + f) / 2) - math.cos(a) * ((f - b) / 2 * M * k + off), z)
    front = lambda az: .5 + .5 * math.cos(math.radians(az))
    top = lambda az: Z(585.5 + 10.5 * front(az) ** 1.6)
    low = lambda az: Z(615.5 + 12.0 * front(az) ** 1.8)
    open_ = lambda t: lerp(11.5, 25, t)
    az = lambda c, t: lerp(open_(t), 360 - open_(t), c)
    n_ = 22
    hem = [(i / n_, low(az(i / n_, 1))) for i in range(n_ + 1)]
    drape(S, hem, lambda c: top(az(c, 0)), az, 'robe', W, rows=3, thick=.005, band=0)
    paint(parts[-1], 'robe', .02, .17, .24, .36)
    side_ = lambda c: [(az(c, t), lerp(top(az(c, t)), low(az(c, t)), t)) for t in (0, .5)]
    border(S, side_(0) + [(az(c, 1), z) for c, z in hem] + side_(1)[::-1], 'gold', W, 0, .0085, .005, inside=(180, top(180)), scale=.068)
    # V fold between the flaps
    vz = [(-1, 596.5), (-.5, 600.5), (0, 605), (.5, 600.5), (1, 596.5)]
    drape(S, [(c, Z(py)) for c, py in vz], lambda c: top(0) + .002, lambda c, t: c * lerp(16, 15, t), 'robe_dark', W, off=-.0035, rows=2, thick=.004, band=0)
    border(S, [(c * 15, Z(py)) for c, py in vz], 'gold', W, -.0035, .0058, .004, inside=(0, top(0) + .03), scale=.068)
    # rolled top edge, closing onto the leg
    rows = []
    for off, dz in ((-.0052, -.006), (.0012, -.0015), (.0010, .0020), (-.0020, .0052), (-.0075, .0056), (-.0150, -.0050)):
        rows.append([S(360 * j / 22, top(360 * j / 22) + dz, off) for j in range(22)])
    sew(rows, ['robe', 'robe', 'robe', 'robe', 'robe_in'], W, smooth=80)
    paint(parts[-1], 'robe', .02, .17, .24, .36)


def build():
    pelvis()
    for s, n in SIDES:
        sleeve(s, n)
        cuff(s, n)
        hand(s, n)
        tights(s, n)
        boot(s, n)
        boot_cuff(s, n)
