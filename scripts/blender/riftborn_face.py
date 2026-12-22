"""Anime head traced from a hero's front and side picture: small chin, slanted lower face, pointed nose tip.

All shapes are in px of the Berserker head picture: front centre x=172, side view facing left with the neck
axis on x=684, chin y=250, .0018846 m per px. build_skull() and build_ears() take edited copies of the tables, so
another hero can keep the construction and change the jaw.
"""
import random

from riftborn_kit import *  # noqa: F403

K = .0018846
HEAD = {B('Head'): 1}
P = lambda x, d, y: V(x * K, (d - 680) * K, 1.207 + (250 - y) * K)  # x from the centre line, depth, height
gauss = lambda a, s: math.exp(-(a / s) ** 2)
pw_ = lambda a, p: math.copysign(abs(a) ** (2 / p), a)

# front (depth, y) | side = outline of the face seen from the front (half width, depth, y) | back (depth, y)
RINGS = [
    (630, 249.8, 5, 637, 250, 645, 249), (626.2, 248, 12.5, 638, 248.6, 656, 246.5), (623.8, 245, 21, 642, 245.4, 664, 242), (621.6, 241, 29.5, 647, 240.6, 672, 236),
    (619.6, 237, 36.8, 653, 235, 684, 229), (617.6, 232.5, 42.4, 660, 228.4, 698, 221), (615.8, 228, 46.6, 666.5, 221, 711, 213.5), (614.6, 223, 50, 672, 213, 722, 206.5),
    (614.2, 217.5, 53, 677, 205, 731, 200.5), (614.4, 212, 55.4, 680.5, 198.4, 728.0, 195.5), (614.8, 206.5, 57.2, 683, 193, 732.5, 191), (615, 201, 58.6, 684, 188.4, 735.5, 187),
    (614.9, 196, 59.6, 685, 184.4, 737.5, 183), (614.5, 191, 60.3, 685, 180.4, 739.0, 179), (613.8, 185.5, 60.8, 685, 176, 740.0, 174.5), (612.9, 179, 61, 685, 171, 741.0, 169),
    (612, 171.5, 61, 685, 165, 741.0, 163), (611.4, 162, 60.6, 685, 157, 741.0, 156), (611.8, 150, 59.8, 685, 147, 739.0, 147), (614.4, 136, 57.8, 684, 135, 735.0, 135),
    (620.6, 121, 52.8, 683, 121, 727.0, 121), (631, 107, 44, 682, 107, 713.0, 107), (648, 96, 30, 681, 96, 704, 96)]
# centre line of the nose: y, how far it stands out, half width
NOSE = [(188, 0, 4), (194, 1.0, 4.2), (199, 3.2, 4.4), (204, 7.2, 4.8), (207.6, 10.4, 5.0), (210, 10.8, 5.2), (213, 8.4, 6.2), (217, 5.0, 7.5), (221, 2.6, 9), (226, 1.0, 10), (231, 0, 10)]


def build_skull(uv, rings=RINGS, nose=NOSE, mat='skin', flat=2.12):
    """flat: superellipse power from the cheeks up; higher keeps the front flatter out to the eye corners."""
    keys = [(i, *r) for i, r in enumerate(rings)]
    steps = []
    for i in range(len(rings) - 1):
        k = 3 if 6 <= i <= 11 else 1
        steps += [i + j / k for j in range(k)]
    dense, m = [0, 1.5, 3.1, 5, 7.4, 10.5, 14.5], 14
    rows = []
    for i in steps + [len(rings) - 1]:
        fd, fy, w, sd, sz, bd, by = interp(keys, i)
        pw = lerp(1.9, flat, clamp(i / 7))
        side = [math.asin(clamp(min(x, w * .34 * x / dense[-1]) / w) ** (pw / 2)) for x in dense]
        side += [lerp(side[-1], math.pi, ((j + 1) / m) ** .92) for j in range(m)]
        row = []
        for t in side + [-t for t in side[-2:0:-1]]:
            c, s = math.cos(t), math.sin(t)
            x = w * pw_(s, pw)
            q = pw_(abs(c), pw)
            d, y = (lerp(sd, fd, q), lerp(sz, fy, q)) if c > 0 else (lerp(sd, bd, q), lerp(sz, by, q))
            if c > 0:
                out, half = interp(nose, y)
                d -= out * math.exp(-(abs(x) / half) ** 1.7)
                d += 1.8 * gauss(abs(x) - 31, 13) * gauss(y - 184, 12)  # eye sockets
                d -= 1.2 * gauss(abs(x) - 33, 14) * gauss(y - 209, 11)  # cheeks
            row.append(P(x, d, y))
        rows.append(row)
    skull = grid(rows, mat, HEAD, closed=True, caps=True, smooth=180, uv=uv)
    neck = [(1.10, .046, .044), (1.16, .040, .041), (1.20, .038, .040), (1.25, .040, .038), (1.29, .036, .030)]
    grid([[V(w * math.sin(a), .010 - d * math.cos(a), z) for a in [2 * math.pi * j / 24 for j in range(24)]] for z, w, d in neck], 'skin', {B('Neck'): 1}, closed=True, smooth=80)
    return skull


EAR = [(681, 211), (685.5, 214.5), (691, 212), (697, 205), (701.5, 196), (703.4, 186), (701, 177.5), (695.5, 173.4), (689.5, 174.6), (685, 180), (682, 188), (680.4, 197), (679.8, 205)]


def build_ears(outline=EAR, root=57, lean=.62):
    """A shell with a rolled rim round a shaded bowl; the back edge stands away from the head."""
    line = spline([V(d, y) .to_3d() for d, y in outline], n=2, closed=True)
    mid = V(690.5, 193, 0)
    # (scale towards the middle, height over the head)
    prof = [(.90, -7), (1.0, -1.5), (1.0, 1.2), (.93, 3.0), (.80, 2.8), (.70, .4), (.45, -.6)]
    for s in (-1, 1):
        rows = []
        for k, h in prof:
            row = []
            for q in line:
                r = mid.lerp(q, k)
                lift = clamp((r.x - 679) / 25)
                x = root + lean * 25 * lift ** 1.1 + h - .10 * max(0, r.y - 196)
                row.append(P(s * x, r.x, r.y))
            rows.append(row)
        grid(rows, lambda i, j: 'skin' if i < 4 else 'skin_dark', HEAD, closed=True, caps=True, smooth=70)


# ------------------------------------------------------------------ hair
SIDE_D = 682  # depth where the hair is widest
# y, half width, front depth, back depth of the hair volume (spikes excluded)
SHELL = [(67, 4, 660, 690), (69, 22, 640, 705), (74, 36, 627, 718), (82, 49, 617, 730), (91, 60, 609, 740), (102, 69, 602, 748), (120, 77.5, 595, 757), (140, 80.5, 593.5, 761), (160, 80, 595, 761),
         (175, 76.5, 599, 758), (190, 70, 604.5, 751), (205, 63, 609, 743), (220, 54, 616, 733), (234, 46, 628, 724)]


def surf(az, y, lift=0):
    """az: 0 = front, 90 = character's left, 180 = back."""
    w, f, b = interp(SHELL, y)
    c, s = math.cos(math.radians(az)), math.sin(math.radians(az))
    return P((w + lift) * s, SIDE_D + ((f - lift - SIDE_D) if c > 0 else (b + lift - SIDE_D)) * abs(c), y)


def front(x, y, lift=0):
    w, f, _ = interp(SHELL, y)
    k = clamp((x - 172) / w, -.985, .985)
    return P(x - 172, SIDE_D + (f - lift - SIDE_D) * math.sqrt(1 - k * k), y)


def side(d, y, s, lift=0):
    w, f, b = interp(SHELL, y)
    k = clamp((d - SIDE_D) / ((SIDE_D - f) if d < SIDE_D else (b - SIDE_D)), -.985, .985)
    return P(s * (w + lift) * math.sqrt(1 - k * k), d, y)


rnd = random.Random(11)
HAIR_Y0, HAIR_Y1 = 64, 236  # heights covered by the hair strip of the atlas


def lock(pts, widths, thick=.36, glow=False, seg=3):
    """A tapered lock, flat side towards the head. Its colour follows the height on the head, so the sheen lines
    up from lock to lock; glow: colour runs from a warm tip to the root instead."""
    path = spline([(p.x, p.y, p.z, w * K) for p, w in zip(pts, widths)], n=seg)
    n, core = len(path), P(0, 684, 128)
    xyz = [V(q[0], q[1], q[2]) for q in path]
    run = [0]
    for a, b in zip(xyz, xyz[1:]):
        run.append(run[-1] + (b - a).length)
    u0, rows, uvs, last = rnd.uniform(.02, .60), [], [], None
    for i, p in enumerate(xyz):
        t = (xyz[min(n - 1, i + 1)] - xyz[max(0, i - 1)]).normalized()
        out = p - V(core.x, core.y, min(core.z, p.z))
        out = (out - t * out.dot(t)).normalized()
        if last:  # carry the frame along, so a tip that turns upwards does not twist
            out = last.lerp(out, .35)
            out = (out - t * out.dot(t)).normalized()
        last = out
        s, w = t.cross(out), max(path[i][3], .0006)
        ring = [p + s * w * a + out * w * thick * b for a, b in ((-1, -.2), (-.55, .55), (0, .85), (.55, .55), (1, -.2), (0, -.7))]
        rows.append(ring)
        for q, k in zip(ring, (0, .25, .5, .75, 1, .5)):
            y = 250 - (q.z - 1.207) / K
            v = 1 - run[i] / run[-1] if glow else 1 - clamp((y - HAIR_Y0) / (HAIR_Y1 - HAIR_Y0))
            uvs.append(((640 + 384 * ((.5 if glow else 0) + .5 * (u0 + .36 * k))) / SIZE, 1 - (3 + v * 632) / SIZE))
    p = grid(rows, 'hair_in', HEAD, closed=True, caps=True, smooth=75)
    p['vuv'] = uvs + [uvs[2], uvs[-4]]


def build_cap():
    def low(az):
        return interp([(0, 122), (30, 128), (52, 150), (68, 168), (84, 168), (100, 172), (112, 206), (128, 230), (180, 236)], az)[0]
    rows = []
    for i in range(8):
        t = i / 7
        rows.append([surf(az, lerp(69, low(abs((az + 180) % 360 - 180)), t ** 1.5), -3.5) for az in range(0, 360, 10)])
    grid(rows, 'hair_in', HEAD, closed=True, smooth=80)


def build_hair():
    build_cap()

    def F(pts, lift=0, tuck=0, **kw):  # tuck: the tip lies back along the temple
        lock([front(x, y, lift + (2.5 if i else 0)) + V(0, tuck * K * (i / (len(pts) - 1)) ** 1.6, 0) for i, (x, y, _) in enumerate(pts)], [w for *_, w in pts], **kw)
    # fringe, parted above his left eye
    F([(204, 90, 4), (190, 106, 10), (179, 126, 14), (173, 146, 14), (168, 166, 9.5), (159.5, 190, .2)], 1.5)
    F([(204, 92, 4), (199, 110, 8), (194, 130, 9), (188, 150, 7), (178, 181, .2)], 0)
    F([(203, 91, 4), (178, 104, 10), (163, 122, 10), (157, 142, 6.5), (155.5, 172, .2)], .5)
    F([(200, 90, 4), (170, 100, 10), (150, 118, 12), (141, 138, 9), (134.5, 153, 5), (133, 175, .2)], 1, 5)
    F([(196, 88, 4), (160, 97, 11), (134, 114, 13), (122, 136, 12), (117, 158, 9), (116.5, 180, 6.5), (121, 208, .2)], 1, 25)
    F([(206, 92, 4), (213, 108, 6), (217.5, 126, 7), (220, 144, 5.5), (222, 174, .2)], .5)
    F([(207, 91, 4), (220, 104, 9), (229, 122, 11), (232.5, 142, 10.5), (232, 162, 8.5), (229, 184, 5.5), (225, 208, .2)], 1, 25)
    F([(212, 74, 7), (192, 76, 11), (172, 82, 12), (152, 92, 10), (128, 110, .2)], 1)
    F([(196, 72, 7), (206, 80, 10), (220, 91, 11), (234, 106, 9), (243, 126, .2)], 1)
    # swept strands lying over the fringe
    F([(203, 92, 4), (188, 92, 7), (168, 98, 8.5), (146, 109, 7.5), (117, 118, .2)], 6, glow=True)
    F([(205, 90, 4), (193, 82, 8), (176, 80, 8), (161, 81, 5.5), (146, 74, .2)], 6)
    for s in (-1, 1):
        def S(pts, lift=0, **kw):
            lock([side(d, y, s, lift) for d, y, _ in pts], [w for *_, w in pts], **kw)
        # in front of the ear, then the layers that sweep back over it
        S([(652, 74, 7), (636, 96, 12), (633, 118, 12), (639, 142, 9), (648, 170, .2)], -1)
        S([(658, 73, 8), (648, 96, 13), (646, 120, 13), (651, 146, 11), (655, 168, 8), (657.5, 201, .2)], 1)
        S([(666, 72, 8), (662, 98, 13), (663, 122, 13), (668, 148, 11), (670.5, 170, 8), (667.5, 210, .2)], .5)
        S([(672, 72, 8), (678, 104, 14), (686, 130, 13), (693, 151, 8), (700, 170, .2)], 2)
        S([(680, 72, 8), (696, 104, 14), (710, 130, 13), (720, 152, 9), (729, 183, .2)], 2.5)
        S([(688, 72, 8), (708, 98, 14), (724, 120, 13), (736, 142, 9), (746, 168, .2)], 3)
        S([(662, 90, 4), (686, 93, 9), (704, 101, 8), (727, 112, .2)], 6)
        S([(672, 100, 4), (696, 118, 9), (710, 134, 7), (726, 145, .2)], 6)
        S([(704, 165, 5), (706, 184, 9), (703, 204, 7), (697, 229, .2)], -3)
        S([(716, 165, 6), (720, 188, 11), (717, 208, 8), (712, 233, .2)], -2)
    # crest running from the front right to the back left
    lock([P(26, 700, 88), P(2, 672, 80), P(-24, 642, 76), P(-46, 621, 75), P(-59, 611, 69), P(-64, 608, 58)], [12, 21, 20, 15, 8, .2], .8, True, 4)
    lock([P(30, 706, 88), P(20, 692, 76), P(5, 674, 67), P(-6, 663, 60), P(-12, 658, 52), P(-13, 657, 42.5)], [12, 20, 17, 12, 6.5, .2], .85, True, 4)
    lock([P(32, 704, 92), P(41, 716, 80), P(43, 719, 70), P(37, 713, 62), P(28, 705, 55)], [6, 9.5, 8.5, 5.5, .2], .8, True)
    lock([P(32, 706, 92), P(44, 722, 85), P(56, 737, 81.5), P(68, 751, 87)], [5, 6.5, 5, .2], .7, True)

    def T(az, tip, out, w, glow=False, thick=.32):
        """A layer strand from the crown: azimuth, tip height, how far the tip flicks out, half width."""
        y0 = max(70, tip - 84)
        y = lambda k: lerp(y0, tip, k)
        turn = -8 if az > 180 else 8
        lock([surf(az - turn, y(0), -4), surf(az - turn * .7, y(.28), 1.5), surf(az - turn * .4, y(.6), 2.5), surf(az, y(.84), 3 + out * .28), surf(az + turn * .3, tip, out)], [w * .55, w, w, w * (.66 if thick < .5 else .8), .2], thick, glow)
    # outline spikes of the front view (90 / 270) and of the side view (0 / 180)
    for a in ((290, 103, 31, 18, True), (276, 141, 13, 13), (268, 161, 23, 17), (264, 187, 17, 14), (80, 112, 21, 17, True), (92, 146, 21, 16), (90, 170, 17, 15), (96, 188, 16, 12),
              (322, 106, 27, 15, True), (180, 131, 19, 19), (184, 168, 21, 19), (176, 196, 20, 16)):
        T(*a, **({'glow': False} if len(a) < 5 else {}), thick=.72)
    for az, tip, out, w, g in ((312, 158, 13, 9, False), (212, 112, 14, 17, False), (150, 114, 14, 17, False), (238, 128, 14, 16, False), (122, 128, 14, 16, False),
                               (206, 148, 11, 18, False), (156, 150, 11, 18, False), (234, 158, 13, 16, False), (128, 158, 13, 16, False), (108, 150, 12, 14, False), (252, 150, 12, 14, False),
                               (200, 184, 7, 17, False), (164, 186, 7, 17, False), (222, 180, 9, 16, False), (140, 180, 9, 16, False), (242, 184, 9, 13, False), (118, 184, 9, 13, False),
                               (232, 212, 4, 12, False), (128, 212, 4, 12, False), (182, 206, 7, 17, False), (100, 168, 5, 13, False), (260, 168, 5, 13, False), (214, 230, 4, 14, False), (146, 230, 4, 14, False), (198, 238, 1, 15, False), (180, 240, 0, 15, False), (162, 238, 1, 15, False)):
        T(az, tip, out, w, g)
