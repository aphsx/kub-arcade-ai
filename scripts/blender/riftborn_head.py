"""Face structure and hair of the Riftborn swordsman build, shared by heroes that keep this face.

Shapes are in px of the original character sheet: front centre x=327.3, side view on 671, floor y=733,
0.002318 m per px. Colours come from the hero's own atlas (face square and hair strip).
"""
import random

from riftborn_kit import *  # noqa: F403
import riftborn_face

FACE_X0, FACE_Y0, FACE_PX, HAIR = 277.3, 113.0, 100.0, (640, 0, 1024, 640)
M = 0.002318
fx = lambda px: (px - 327.3) * M
sy = lambda px: -(px - 671) * M
Z = lambda py: (733 - py) * M
HEAD = {B('Head'): 1}


def table(rows_, z):
    if z >= rows_[0][0]:
        return rows_[0][1:]
    for a, b in zip(rows_, rows_[1:]):
        if z >= b[0]:
            t = (a[0] - z) / (a[0] - b[0])
            t = t * t * (3 - 2 * t) * .35 + t * .65
            return tuple(lerp(p, q, t) for p, q in zip(a[1:], b[1:]))
    return rows_[-1][1:]


def traced_skull(uv, nose):
    """The Berserker's face outline (riftborn_face.py) narrowed to this skull; above the brow it is this skull, so hair still fits."""
    k = .106 / (61 * riftborn_face.K)
    rings = [(fd, fy, w * k, *r) for fd, fy, w, *r in riftborn_face.RINGS]
    skull = riftborn_face.build_skull(lambda p, n: uv(p, n) if n.y < -.3 else None, rings, [(y, out * nose, half) for y, out, half in riftborn_face.NOSE], flat=2.5)
    for p in skull['v']:
        if p.z > 1.39:  # lower crown
            p.z = 1.39 + (p.z - 1.39) * (1.476 - 1.39) / (1.4972 - 1.39)
    return skull


def build_head(traced=False, face_uv=None, nose=1):
    """traced: the newer face outline (small chin, slanted jaw, pointed nose); False keeps the first Berserker's. nose: how far it stands out."""
    # front point (y, z), back point (y, z), half width: rings tilt so the jaw rises to the ear
    rings = [(.076, 1.2080, .046, 1.220, .015), (.100, 1.2070, .024, 1.225, .029), (.1135, 1.2115, .006, 1.231, .042), (.121, 1.2190, -.010, 1.238, .0545),
             (.1262, 1.2285, -.025, 1.247, .0668), (.1290, 1.2385, -.040, 1.257, .0768), (.1300, 1.2495, -.055, 1.267, .0850),
             (.1300, 1.261, -.070, 1.277, .0912), (.1297, 1.273, -.082, 1.287, .0962), (.1292, 1.285, -.092, 1.297, .1012),
             (.1286, 1.297, -.099, 1.307, .1030), (.1284, 1.309, -.104, 1.318, .1043), (.1288, 1.321, -.107, 1.329, .1052),
             (.1300, 1.333, -.109, 1.340, .1057), (.1312, 1.345, -.110, 1.351, .1060), (.1318, 1.358, -.111, 1.362, .1060),
             (.1310, 1.374, -.111, 1.376, .1055), (.1270, 1.395, -.109, 1.395, .1035), (.1190, 1.417, -.103, 1.417, .098),
             (.1040, 1.440, -.092, 1.440, .088), (.0800, 1.461, -.072, 1.461, .071), (.0480, 1.476, -.045, 1.476, .046)]
    n = 72
    rows = []
    for f, zf, b, zb, w in rings:
        row = []
        for j in range(n):
            t = 2 * math.pi * j / n
            c, s = math.cos(t), math.sin(t)
            q = lambda a, pw: math.copysign(abs(a) ** (2 / pw), a)
            chin = max(0, min(1, (1.25 - zf) / .04))
            pw = lerp(2.4, 2.0, chin)
            mid = (f + b) / 2
            y = mid + (f - mid) * q(c, pw)
            x = w * q(s, pw)
            z = lerp(zb, zf, (y - b) / (f - b))
            if c > 0:
                g = lambda x0, z0, sx, sz: math.exp(-((abs(x) - x0) / sx) ** 2 - ((z - z0) / sz) ** 2)
                # nose: a small pointed wedge with a soft bridge
                y += .0165 * math.exp(-(abs(x) / .0085) ** 1.6) * math.exp(-((z - 1.279) / (.020 if z > 1.279 else .0075)) ** 2)
                y += .0030 * math.exp(-(x / .010) ** 2) * math.exp(-((z - 1.305) / .02) ** 2)
                y += .0035 * g(0, 1.246, .022, .010) + .003 * g(0, 1.219, .02, .009)
                y -= .0075 * g(.060, 1.322, .026, .020)  # eye sockets
                y += .0030 * g(.060, 1.283, .028, .018)  # cheeks
            row.append(V(x, -y, z))
        rows.append(row)

    def uv(p, face_front):
        u = 327.3 + p.x / M
        v = 733 - p.z / M
        inside = FACE_X0 + .5 < u < FACE_X0 + FACE_PX - .5 and FACE_Y0 + .5 < v < FACE_Y0 + FACE_PX - .5
        if face_front and inside:
            return (u - FACE_X0) / FACE_PX * FACE / SIZE, 1 - (v - FACE_Y0) / FACE_PX * FACE / SIZE
        return None
    face_uv = face_uv or (lambda p, n: uv(p, n.y < -.02))
    if traced:
        skull = traced_skull(face_uv, nose)
    else:
        skull = grid(rows, 'skin', HEAD, closed=True, caps=True, smooth=180, uv=face_uv)
        neck = [(1.10, .046, .044), (1.16, .040, .041), (1.20, .038, .040), (1.26, .042, .045)]
        grid([[V(w * math.sin(a), .008 - d * math.cos(a), z) for a in [2 * math.pi * j / 24 for j in range(24)]] for z, w, d in neck], 'skin', {B('Neck'): 1}, closed=True, smooth=80)
    for s in (-1, 1):
        # ears: outer edge at px 266, lobe at px 285, seen from the side centred on px 667
        c = V(s * .125, sy(667) - .004, Z(167))
        up = V(s * .16, .16, 1).normalized()
        fwd = V(s * -.42, -.9, .12)
        fwd = (fwd - up * fwd.dot(up)).normalized()
        out = up.cross(fwd).normalized()
        out = out if out.x * s > 0 else -out
        ellipsoid(c, (fwd, out, up), (.0205, .0090, .037), 'skin', HEAD)
        ellipsoid(c + out * .0052 + fwd * .002 + up * .004, (fwd, out, up), (.0125, .0048, .0225), 'skin_dark', HEAD, 12, 8)
    return skull


HC, HH, HY = 1.372, .148, -.020  # shell equator height, crown height, centre
HAIR_LOW = [(HC, .142, .154, .150), (1.345, .139, .137, .150), (1.32, .131, .115, .146), (1.29, .119, .102, .133), (1.245, .092, .092, .100), (1.20, .082, .085, .085)]


def shell(z):
    """Half width, front and back reach (from the centre HY) of the hair volume at height z."""
    if z >= HC:
        s = math.sqrt(max(0.0004, 1 - ((z - HC) / HH) ** 2))
        return tuple(k * s for k in HAIR_LOW[0][1:])
    return table(HAIR_LOW, z)


def on_front(px, py, lift=0):
    x, z = fx(px), Z(py)
    w, f, _ = shell(z)
    k = min(.985, abs(x) / w)
    return V(x, HY - (f + lift * M) * (1 - k ** 2.2) ** (1 / 2.2), z)


def on_side(px, py, lift, s):
    y, z = sy(px), Z(py)
    w, f, b = shell(z)
    d = y - HY
    k = min(.985, abs(d) / (f if d < 0 else b))
    return V(s * (w + lift * M) * (1 - k ** 2.2) ** (1 / 2.2), y, z)


def on_az(az, py, lift=0):
    """az: 0 = front, 90 = character's left, 180 = back."""
    z = Z(py)
    w, f, b = shell(z)
    a = math.radians(az)
    c, s = math.cos(a), math.sin(a)
    return V(s * (w + lift * M), HY - c * ((f if c > 0 else b) + lift * M), z)


rnd = random.Random(11)


def lock(pts, widths, thick=.5, seg=4, ember=False):
    """A tapered hair spike: lens section with a soft ridge, flat side towards the head."""
    path = spline([(p.x, p.y, p.z, w * M) for p, w in zip(pts, widths)], n=seg)
    core, rows, uvs, n = V(0, HY, HC - .01), [], [], len(path)
    run = [0]
    for a, b in zip(path, path[1:]):
        run.append(run[-1] + (b - a).length)
    u0 = rnd.uniform(.02, .78)
    for i, q in enumerate(path):
        p = q.to_3d() if len(q) == 3 else V(q[0], q[1], q[2])
        a, b = path[max(0, i - 1)], path[min(n - 1, i + 1)]
        t = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalized()
        out = p - V(core.x, core.y, min(core.z, p.z))
        out = (out - t * out.dot(t)).normalized()
        s = t.cross(out)
        w = max(q[3], .0006)
        rows.append([p + s * w * a1 + out * w * thick * b1 for a1, b1 in ((-1, -.15), (-.55, .55), (0, 1), (.55, .55), (1, -.15), (0, -.7))])
        v = 1 - run[i] / run[-1]  # 0 at the tip
        uvs += [((HAIR[0] + ((.5 if ember else 0) + .5 * (u0 + .18 * k)) * (HAIR[2] - HAIR[0])) / SIZE, 1 - (3 + v * 632) / SIZE) for k in (0, .22, .5, .78, 1, .5)]
    p = grid(rows, 'hair_in', HEAD, closed=True, caps=True, smooth=65)
    p['vuv'] = uvs + [uvs[2], uvs[-4]]


def hair_cap():
    # skull cap under the locks, open around the face
    line = lambda az: lerp(112, 150, min(1, az / 70) ** 1.5) if az < 70 else lerp(150, 156, (az - 70) / 25) if az < 95 else lerp(156, 187, min(1, (az - 95) / 30))
    rows = []
    for i in range(8):
        t = i / 7
        row = []
        for j in range(36):
            az = j * 360 / 36
            low = line(abs((az + 180) % 360 - 180))
            top = 72
            py = lerp(top, low, 1 - math.cos(t * math.pi / 2) if t < .55 else lerp(1 - math.cos(.55 * math.pi / 2), 1, (t - .55) / .45))
            q = on_az(az, py, -5)
            row.append(q)
        rows.append(row)
    grid(rows, 'hair_in', HEAD, closed=True, thick=.006, smooth=80)


def fringe_lock(pts, lift=0, tuck=0, **kw):
    """pts: (px, py, half width) on the front view."""
    lock([on_front(x, y, lift + (4 if i else 0)) + V(0, tuck * (i / (len(pts) - 1)) ** 1.6, 0) for i, (x, y, _) in enumerate(pts)], [w for *_, w in pts], **kw)


def hair_sides():
    for s in (-1, 1):
        S = lambda pts, lift=0: lock([on_side(x, y, lift, s) for x, y, _ in pts], [w for *_, w in pts])
        S([(708, 96, 4), (697, 116, 9), (689, 137, 9), (685, 156, 7), (685, 171, 4.5), (688.5, 184, .2)], 3)
        S([(712, 100, 4), (704, 120, 8), (698, 141, 7.5), (694, 159, 5), (693, 176, .2)], 2.5)
        S([(712, 90, 4), (694, 101, 10), (678, 119, 10), (664, 134, 7), (645, 144, .2)], 6)
        S([(706, 84, 4), (690, 87, 8), (670, 95, 7), (647, 94, .2)], 7)
        S([(690, 100, 5), (672, 112, 8), (658, 117, 5), (643, 121, .2)], 5)
        S([(676, 116, 6), (662, 136, 9), (655, 156, 8), (654, 176, 6), (657, 196, .2)], 1)
        S([(690, 118, 6), (678, 134, 9), (672, 147, 6), (668, 157, .2)], 3)

def strand(az, tip, out, w, **kw):
    """A long strand combed from the parting over the crown: azimuth, tip height py, flick px, half width."""
    top = max(76, tip - 66)
    span = tip - top
    sw = 7 if az > 180 else -7
    root = lerp(az, 180 if 90 < az < 270 else az, .15)
    y = lambda k: top + span * k
    lock([on_az(root - sw, y(0), -2), on_az(lerp(root, az, .4) - sw * .8, y(.30), 1.5), on_az(lerp(root, az, .8) - sw * .4, y(.62), 3), on_az(az, y(.86), 3 + out * .28), on_az(az + sw * .5, tip, out)],
         [w * .6, w * .95, w, w * .62, .2], .46, **kw)


def build_hair():
    """Locks combed from a parting above his left eye. Crown spikes and outer strands glow at the tips."""
    hair_cap()
    # `tuck` pulls the tips of the outer locks back along the temples, so the eyes stay clear in profile
    F = fringe_lock

    # fringe, parted above the character's left eye
    F([(352, 90, 3), (338, 101, 8), (328, 118, 11), (323, 137, 9.5), (319, 153, 5), (316, 166, .2)], 3)
    F([(352, 92, 3), (345, 106, 6), (340, 124, 6.5), (336, 139, 4), (331, 155, .2)], 1)
    F([(353, 92, 3), (350, 106, 5), (346, 122, 4.5), (341, 137, 3), (334, 152, .2)], 2)
    F([(348, 90, 3), (330, 101, 7), (319, 118, 6), (315, 134, 3.6), (313.5, 149, .2)], 1)
    F([(347, 88, 3), (326, 97, 8), (312, 113, 9), (303, 129, 7), (297.5, 141, 3.5), (295, 151, .2)], 2.5)
    F([(344, 88, 3), (318, 96, 8), (302, 112, 9), (293, 129, 8), (287, 144, 5), (283, 159, .2)], 1, .040)
    F([(338, 86, 3), (305, 96, 9), (287, 114, 10), (279, 134, 10), (278, 153, 7), (282, 168, 4), (288, 180, .2)], 1.5, .036)
    F([(328, 88, 4), (291, 97, 10), (274, 115, 10), (269, 135, 9), (270, 146, 5), (272, 158, .2)], 1, .045)
    F([(354, 92, 3), (361, 104, 6), (366, 120, 6), (367.5, 137, 3.6), (366, 153, .2)], 2.5, .024)
    F([(355, 91, 3), (366, 102, 7), (374, 120, 8), (376.5, 140, 7.5), (374, 158, 5), (372, 169, 3), (367.5, 180, .2)], 1.5, .036)
    F([(357, 89, 3), (374, 101, 8), (384, 119, 9), (385, 134, 7), (384, 146, 4), (382, 158, .2)], 1, .045)
    # swept strands lying over the fringe
    F([(349, 87, 3), (334, 87, 6), (318, 92, 6.5), (302, 101, 5), (283, 107, .2)], 6)
    F([(349, 84, 4), (336, 81.5, 6), (322, 81, 6), (305, 71, .2)], 7)
    hair_sides()
    # crown spikes
    lock([V(.050, -.105, 1.484), V(.005, -.060, 1.512), V(-.045, -.005, 1.519), V(-.088, .038, 1.524), V(-.119, .062, 1.565)], [8, 14, 15, 10, .2], .8, ember=True)
    lock([V(.055, -.110, 1.484), V(.036, -.078, 1.514), V(.008, -.045, 1.533), V(-.014, -.024, 1.552), V(-.025, -.015, 1.594)], [8, 13, 13, 8.5, .2], .8, ember=True)
    lock([V(.058, -.112, 1.482), V(.074, -.112, 1.508), V(.076, -.108, 1.532), V(.067, -.103, 1.552), V(.053, -.097, 1.569)], [5, 8, 7, 4.5, .2], .8, ember=True)
    lock([V(.060, -.100, 1.485), V(.080, -.085, 1.506), V(.102, -.065, 1.519), V(.124, -.050, 1.514)], [5, 6, 4, .2], .7, ember=True)
    # long strands combed from the parting over the crown: (azimuth, tip height py, flick px, half width).
    # The tips line up with the silhouettes of the front (az 90 / 270) and side (az 180) views.
    strands = [(268, 94, 21, 15), (236, 97, 17, 15), (206, 93, 19, 16), (180, 95, 21, 16), (152, 98, 17, 15), (122, 96, 18, 15), (92, 101, 18, 13),
               (274, 124, 13, 11), (250, 128, 18, 14), (222, 126, 14, 15), (194, 130, 20, 15), (166, 129, 20, 15), (138, 126, 15, 14), (112, 130, 17, 14), (88, 128, 20, 13),
               (271, 141, 22, 13), (240, 148, 17, 14), (210, 146, 12, 15), (182, 154, 20, 15), (156, 148, 12, 15), (126, 150, 16, 14), (91, 148, 18, 13),
               (264, 162, 15, 11), (228, 166, 12, 13), (197, 168, 11, 14), (170, 171, 13, 14), (142, 167, 11, 13), (100, 162, 14, 11),
               (246, 186, 5, 10), (218, 188, 6, 12), (188, 191, 7, 13), (160, 189, 6, 12), (134, 187, 6, 11), (115, 186, 5, 10), (232, 195, 3, 8), (128, 195, 3, 8), (204, 196, 3, 9), (174, 197, 3, 9), (147, 196, 3, 8)]
    for az, tip, out, w in strands:
        strand(az, tip, out, w, ember=(tip < 125 and not 130 < az < 230) or (tip > 193 and out < 4))
