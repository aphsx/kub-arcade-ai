"""Models the Warrior on the Riftborn Knight's skeleton (Blender 5, headless).

    python scripts/blender/warrior_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_warrior.py -- <tmp> scripts/assets/riftborn-warrior-mesh.glb

Every shape is traced from the character sheet: front view centred on px 327.3, side view on
671, back view on 1017.5, floor at py 733, 0.002318 m per px. The knight source shares those
proportions, so its rig, sleeves, trousers, gloves and boots are reused; the rest is built here.
Blender space: +X = character's left, -Y = forward, +Z = up. All colour comes from one atlas.
"""
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Vector, geometry, kdtree
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
SIZE, FACE, SWATCH, HAIR = 1024, 640, 64, (640, 0, 1024, 640)
FACE_X0, FACE_Y0, FACE_PX = 277.3, 113.0, 100.0
NAMES = ['skin', 'skin_dark', 'red', 'red_dark', 'scarf', 'vest', 'trousers', 'seam', 'strap', 'strap_dark', 'leather', 'boot', 'sole',
         'glove', 'gold', 'steel', 'steel_light', 'steel_dark', 'gem', 'gem_light', 'hair_in', 'plate_red', 'hole']
M = 0.002318
fx = lambda px: (px - 327.3) * M
sy = lambda px: -(px - 671) * M
bx = lambda px: -(px - 1017.5) * M
Z = lambda py: (733 - py) * M
torso = lambda u, v: (130 + u / 4, 180 + v / 4)  # crops used while tracing
legs = lambda u, v: (210 + u / 5, 480 + v / 5)
side = lambda u, v: (590 + u / 5, 180 + v / 5)
back = lambda u, v: (820 + u / 3, 180 + v / 3)
lerp = lambda a, b, t: a + (b - a) * t
V = lambda *a: Vector(a)

# ------------------------------------------------------------------ source rig and body
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'riftborn-knight-source.glb'))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
arm.animation_data_clear()
arm.data.pose_position = 'REST'
base = {}
for o in list(bpy.data.objects):
    if o.type != 'MESH' or o.name.startswith('Ico'):
        continue
    names = [g.name for g in o.vertex_groups]
    base[o.name.split('.')[0]] = dict(
        v=[o.matrix_world @ v.co for v in o.data.vertices],
        f=[tuple(p.vertices) for p in o.data.polygons],
        w=[{names[g.group]: g.weight for g in v.groups if g.weight > .001} for v in o.data.vertices])


def sampler(*parts, skip=()):
    pts = [(p, w) for n in parts for p, w in zip(base[n]['v'], base[n]['w'])]
    kd = kdtree.KDTree(len(pts))
    for i, (p, _) in enumerate(pts):
        kd.insert(p, i)
    kd.balance()

    def f(p):
        acc = {}
        for _, i, d in kd.find_n(p, 6):
            for b, w in pts[i][1].items():
                if not any(k in b for k in skip):
                    acc[b] = acc.get(b, 0) + w / (d + .004)
        acc = acc or {'mixamorig:Spine2': 1}
        top = sorted(acc.items(), key=lambda k: -k[1])[:4]
        s = sum(w for _, w in top)
        return {b: w / s for b, w in top}
    return f


# straps and plates on the torso must not follow a raised arm
NEAR_TORSO, NEAR_LEG, NEAR_ARM = sampler('Cloth', skip=('Arm', 'Hand')), sampler('Trousers', 'Leather'), sampler('Cloth', 'Gloves')
HEAD = 'mixamorig:Head'
parts = []


def add(verts, faces, mats, weights, uv=None, smooth=35, recalc=True):
    """mats: one swatch name or one per face. weights: sampler, {bone: w}, ('rigid', sampler) or list."""
    if isinstance(mats, str):
        mats = [mats] * len(faces)
    if isinstance(weights, tuple):
        acc = {}
        for p in verts:
            for b, w in weights[1](p).items():
                acc[b] = acc.get(b, 0) + w / len(verts)
        top = sorted(acc.items(), key=lambda k: -k[1])[:4]
        s = sum(w for _, w in top)
        weights = {b: w / s for b, w in top}
    ws = weights if isinstance(weights, list) else [weights(p) for p in verts] if callable(weights) else [weights] * len(verts)
    parts.append(dict(v=[Vector(p) for p in verts], f=faces, m=mats, w=ws, uv=uv, smooth=smooth, recalc=recalc))


# ------------------------------------------------------------------ generic builders
def grid(rows, mats, weights, closed=False, thick=0.0, inner=None, caps=False, **kw):
    """Skins rows of points. thick > 0 makes a double-sided sheet, pushed inwards from the surface."""
    n, m = len(rows), len(rows[0])
    span = m if closed else m - 1
    verts = [p for r in rows for p in r]
    faces, fm = [], []
    mat = (lambda i, j: mats) if isinstance(mats, str) else mats
    for i in range(n - 1):
        for j in range(span):
            faces.append((i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j))
            fm.append(mat(i, j))
    if thick:
        nrm = [Vector() for _ in verts]
        for f in faces:
            a, b, c, d = (verts[k] for k in f)
            q = (c - a).cross(d - b)
            for k in f:
                nrm[k] += q
        mid = sum(verts, Vector()) / len(verts)
        if sum(q.dot(p - mid) for p, q in zip(verts, nrm)) < 0:
            nrm = [-q for q in nrm]
        off = len(verts)
        verts = verts + [p - q.normalized() * thick for p, q in zip(verts, nrm)]
        for f, mm in list(zip(faces, fm)):
            faces.append(tuple(k + off for k in reversed(f)))
            fm.append(inner or mm)
        rim = [(i * m + j, i * m + (j + 1) % m, mat(min(i, n - 2), j)) for i in (0, n - 1) for j in range(span)]
        if not closed:
            rim += [(i * m + j, (i + 1) * m + j, mat(i, min(j, m - 2))) for j in (0, m - 1) for i in range(n - 1)]
        for a, b, mm in rim:
            faces.append((a, b, b + off, a + off))
            fm.append(mm)
    if caps:
        for i in (0, n - 1):
            verts.append(sum((rows[i][j] for j in range(m)), Vector()) / m)
            for j in range(m):
                faces.append((i * m + j, i * m + (j + 1) % m, len(verts) - 1))
                fm.append(mat(min(i, n - 2), j))
    add(verts, faces, fm, weights, **kw)


def loft(rings, mats, weights, n=40, power=2.5, wob=None, **kw):
    """Closed tube from (z, half width, front, back[, y centre]) rings."""
    rows = []
    for i, r in enumerate(rings):
        z, w, f, b = r[:4]
        row = []
        for j in range(n):
            t = 2 * math.pi * j / n
            c, s = math.cos(t), math.sin(t)
            q = lambda a: math.copysign(abs(a) ** (2 / power), a)
            p = V(w * q(s), -(f if c > 0 else b) * q(c), z)
            row.append(wob(p, t, i) if wob else p)
        rows.append(row)
    grid(rows, mats, weights, closed=True, **kw)
    return rows


def cage(rings, n=48, power=2.5):
    rows = loft(rings, 'red', {HEAD: 1}, n, power, caps=True)
    p = parts.pop()
    return BVHTree.FromPolygons(p['v'], p['f'])


def spline(pts, step=None, n=None, closed=False):
    """Catmull-Rom through points of any dimension."""
    p = [Vector(q) for q in pts]
    k = len(p)
    get = (lambda i: p[i % k]) if closed else (lambda i: p[max(0, min(k - 1, i))])
    out = []
    for i in range(k if closed else k - 1):
        a, b, c, d = get(i - 1), get(i), get(i + 1), get(i + 2)
        cnt = n or max(1, round((c - b).length / step))
        for j in range(cnt):
            t = j / cnt
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out if closed else out + [p[-1]]


class View:
    """Orthographic drape: 2D sheet pixels -> first hit on a surface."""

    def __init__(self, bvh, to3, ray):
        self.bvh, self.to3, self.ray = bvh, to3, Vector(ray)

    def __call__(self, u, v, h=0.0):
        p = self.to3(u, v)
        hit = self.bvh.ray_cast(p - self.ray * 2, self.ray)[0]
        if hit is None:
            hit = self.bvh.find_nearest(p - self.ray * .12)[0]
            hit = V(*[hit[i] if abs(self.ray[i]) > .5 else p[i] for i in range(3)])
        return hit - self.ray * h


def front_view(bvh, crop=lambda u, v: (u, v)):
    return View(bvh, lambda u, v: V(fx(crop(u, v)[0]), 0, Z(crop(u, v)[1])), (0, 1, 0))


def back_view(bvh, crop=lambda u, v: (u, v)):
    return View(bvh, lambda u, v: V(bx(crop(u, v)[0]), 0, Z(crop(u, v)[1])), (0, -1, 0))


def side_view(bvh, crop=lambda u, v: (u, v)):  # the character's right side
    return View(bvh, lambda u, v: V(0, sy(crop(u, v)[0]), Z(crop(u, v)[1])), (1, 0, 0))


def inset(poly, d):
    n, out = len(poly), []
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    s = 1 if area > 0 else -1
    for i in range(n):
        a, b, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
        e1, e2 = (b - a).normalized(), (c - b).normalized()
        n1, n2 = Vector((-e1.y, e1.x)) * s, Vector((-e2.y, e2.x)) * s
        m = (n1 + n2).normalized()
        out.append(b + m * min(d / max(.35, m.dot(n1)), 2.2 * d))
    return out


def plate(view, poly, mat, weights, h=.008, base_h=-.004, trim=0, trim_mat='gold', lift=.003, bevel=2.0, step=9, bulge=None):
    """A draped armour plate. trim = border width in crop px, lift = how far the border stands proud."""
    sub = []
    for i in range(len(poly)):
        a, b = Vector(poly[i]), Vector(poly[(i + 1) % len(poly)])
        k = max(1, round((b - a).length / (step * 1.6)))
        sub += [a.lerp(b, j / k) for j in range(k)]
    corners = [Vector(p) for p in poly]

    def ring(d):
        ins = inset(corners, d) if d else corners
        out = []
        for i in range(len(ins)):
            a, b = ins[i], ins[(i + 1) % len(ins)]
            k = max(1, round((corners[(i + 1) % len(ins)] - corners[i]).length / (step * 1.6)))
            out += [a.lerp(b, j / k) for j in range(k)]
        return out
    B = bulge or (lambda u, v: 0)
    top = h + (lift if trim else 0)
    levels = [(sub, base_h, None), (sub, top - .002, trim_mat if trim else mat), (ring(bevel), top, trim_mat if trim else mat)]
    if trim:
        levels += [(ring(trim), top, trim_mat), (ring(trim + bevel * .4), h, trim_mat)]
    n = len(sub)
    verts, faces, fm = [], [], []
    for li, (pts, hh, mm) in enumerate(levels):
        verts += [view(p.x, p.y, hh + (B(p.x, p.y) if hh != base_h else 0)) for p in pts]
        if li:
            for j in range(n):
                a, b = (li - 1) * n, li * n
                faces.append((a + j, a + (j + 1) % n, b + (j + 1) % n, b + j))
                fm.append(mm)
    last = levels[-1][0]
    lo = Vector((min(p.x for p in last), min(p.y for p in last)))
    hi = Vector((max(p.x for p in last), max(p.y for p in last)))
    edges = [(last[i], last[(i + 1) % n]) for i in range(n)]

    def inside(q):
        c = False
        for a, b in edges:
            if (a.y > q.y) != (b.y > q.y) and q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x:
                c = not c
        return c and min((q - geometry.intersect_point_line(q, a, b)[0]).length if 0 <= geometry.intersect_point_line(q, a, b)[1] <= 1 else min((q - a).length, (q - b).length) for a, b in edges) > step * .45
    extra = []
    y = lo.y + step / 2
    while y < hi.y:
        x = lo.x + step / 2
        while x < hi.x:
            if inside(Vector((x, y))):
                extra.append(Vector((x, y)))
            x += step
        y += step
    pts = [Vector(p) for p in last] + extra
    co, _, tris, orig, _, _ = geometry.delaunay_2d_cdt(pts, [], [list(range(n))], 1, 1e-4)
    first = len(verts)
    verts += [view(p.x, p.y, h + B(p.x, p.y)) for p in co]
    faces += [tuple(first + k for k in t) for t in tris]
    fm += [mat] * len(tris)
    add(verts, faces, fm, weights, smooth=30)
    parts[-1]['weld'] = True


def strap(pts, width, surf, mat, weights, h=.006, thick=.006, closed=True, step=.018, axis=None, edge=None, core=(0, 0, 1), back_h=None):
    """A leather band following `pts` (3D guide points) along a surface."""
    path = spline(pts, step=step, closed=closed)
    n = len(path)
    centre = []
    for p in path:
        q, nn, _, _ = surf.find_nearest(p)
        if axis:  # wide bands: push out from the body's axis, so they never dive into a corner
            nn = V(p.x - axis[0], p.y - axis[1], 0).normalized()
        elif nn.dot(p - Vector(core)) < 0:
            nn = -nn
        centre.append((q, nn))
    rows = []
    for i in range(n):
        q, nn = centre[i]
        a = centre[(i - 1) % n if closed else max(0, i - 1)][0]
        b = centre[(i + 1) % n if closed else min(n - 1, i + 1)][0]
        t = (b - a).normalized()
        s = nn.cross(t).normalized()
        if back_h is not None:  # sinks onto the bare back, where no plates lie underneath
            hh = lerp(h, back_h, max(0, min(1, (q.y + .07) / .07)))
        else:
            hh = h
        row = []
        for k, up in ((-.5, 0), (-.5, .75), (-.4, 1), (0, 1.12), (.4, 1), (.5, .75), (.5, 0)):
            e = q + s * k * width
            c, cn, _, _ = surf.find_nearest(e)
            lift = max((c - e).dot(nn), -.012)
            row.append(e + nn * (lift + hh - thick + thick * up * 1.2))
        rows.append(row)
    if closed:
        rows.append(rows[0])
    edge = edge or mat
    grid(rows, lambda i, j: edge if j in (0, 1, 4, 5) else mat, weights, smooth=50)
    parts[-1]['weld'] = True


def tube(pts, radius, mat, weights, closed=False, sides=6, flat=1.0, **kw):
    rows = []
    n = len(pts)
    rad = radius if isinstance(radius, (list, tuple)) else [radius] * n
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n if closed else max(0, i - 1)]
        b = pts[(i + 1) % n if closed else min(n - 1, i + 1)]
        t = (b - a).normalized()
        s = t.cross(V(0, 1, 0) if abs(t.y) < .9 else V(1, 0, 0)).normalized()
        u = s.cross(t)
        rows.append([p + (s * math.cos(k * 2 * math.pi / sides) + u * math.sin(k * 2 * math.pi / sides) * flat) * rad[i] for k in range(sides)])
    if closed:
        rows.append(rows[0])
    grid(rows, mat, weights, closed=True, caps=not closed, smooth=60, **kw)
    parts[-1]['weld'] = True


def rivet(p, normal, r, weights, mat='gold'):
    nn = Vector(normal).normalized()
    s = nn.cross(V(0, 0, 1) if abs(nn.z) < .9 else V(1, 0, 0)).normalized()
    t = nn.cross(s)
    rows = [[p + (s * math.cos(a) + t * math.sin(a)) * r * k + nn * r * hh for a in [i * math.pi / 4 for i in range(8)]] for k, hh in ((1, -.4), (1, .25), (.6, .7))]
    grid(rows, mat, weights, closed=True, caps=True, smooth=60)


def ellipsoid(c, axes, radii, mat, weights, n=16, m=10):
    rows = []
    for i in range(m + 1):
        a = math.pi * min(max(i / m, .02), .98)
        rows.append([c + axes[0] * radii[0] * math.sin(a) * math.cos(b) + axes[1] * radii[1] * math.sin(a) * math.sin(b) + axes[2] * radii[2] * math.cos(a)
                     for b in [2 * math.pi * j / n for j in range(n)]])
    grid(rows, mat, weights, closed=True, caps=True, smooth=80)


def buckle(view, poly, r, weights, h):
    pts = []
    for i in range(len(poly)):
        a, b = Vector(poly[i]), Vector(poly[(i + 1) % len(poly)])
        pts += [a.lerp(b, k) for k in (.12, .5, .88)]
    tube([view(p.x, p.y, h) for p in pts], r, 'gold', weights, closed=True, sides=6)


# ------------------------------------------------------------------ head
def interp(table, z):
    if z >= table[0][0]:
        return table[0][1:]
    for a, b in zip(table, table[1:]):
        if z >= b[0]:
            t = (a[0] - z) / (a[0] - b[0])
            t = t * t * (3 - 2 * t) * .35 + t * .65
            return tuple(lerp(p, q, t) for p, q in zip(a[1:], b[1:]))
    return table[-1][1:]


def build_head():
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
    grid(rows, 'skin', {HEAD: 1}, closed=True, caps=True, smooth=180, uv=uv)
    # neck
    loft([(1.10, .046, .040, .048), (1.16, .040, .036, .046), (1.20, .038, .032, .048), (1.26, .042, .030, .060)], 'skin', NEAR_TORSO, n=20, power=2, smooth=80)
    for p in parts[-1:]:
        p['w'] = [{'mixamorig:Neck': 1}] * len(p['v'])
    for s in (-1, 1):
        # ears: outer edge at px 266, lobe at px 285, seen from the side centred on px 667
        c = V(s * .125, sy(667) - .004, Z(167))
        up = V(s * .16, .16, 1).normalized()
        fwd = V(s * -.42, -.9, .12)
        fwd = (fwd - up * fwd.dot(up)).normalized()
        out = up.cross(fwd).normalized()
        out = out if out.x * s > 0 else -out
        ellipsoid(c, (fwd, out, up), (.0205, .0090, .037), 'skin', {HEAD: 1})
        ellipsoid(c + out * .0052 + fwd * .002 + up * .004, (fwd, out, up), (.0125, .0048, .0225), 'skin_dark', {HEAD: 1}, 12, 8)


# ------------------------------------------------------------------ hair
HC, HH, HY = 1.372, .148, -.020  # shell equator height, crown height, centre
HAIR_LOW = [(HC, .142, .154, .150), (1.345, .139, .137, .150), (1.32, .131, .115, .146), (1.29, .119, .102, .133), (1.245, .092, .092, .100), (1.20, .082, .085, .085)]


def shell(z):
    """Half width, front and back reach (from the centre HY) of the hair volume at height z."""
    if z >= HC:
        s = math.sqrt(max(0.0004, 1 - ((z - HC) / HH) ** 2))
        return tuple(k * s for k in HAIR_LOW[0][1:])
    return interp(HAIR_LOW, z)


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


def lock(pts, widths, thick=.5, seg=4):
    """A tapered hair spike: lens section with a soft ridge, flat side towards the head."""
    k = len(pts)
    path = spline([(p.x, p.y, p.z, w * M) for p, w in zip(pts, widths)], n=seg)
    core = V(0, HY, HC - .01)
    rows = []
    n = len(path)
    for i, q in enumerate(path):
        p = q.to_3d() if len(q) == 3 else V(q[0], q[1], q[2])
        a, b = path[max(0, i - 1)], path[min(n - 1, i + 1)]
        t = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalized()
        out = p - V(core.x, core.y, min(core.z, p.z))
        out = (out - t * out.dot(t)).normalized()
        s = t.cross(out)
        w = max(q[3], .0006)
        rows.append([p + s * w * a1 + out * w * thick * b1 for a1, b1 in ((-1, -.15), (-.55, .55), (0, 1), (.55, .55), (1, -.15), (0, -.7))])
    u0 = rnd.uniform(0, .8)

    def uv(p, _f, j=[0]):
        return None
    grid(rows, 'hair', {HEAD: 1}, closed=True, caps=True, smooth=65)
    parts[-1]['hair'] = (u0, len(rows), 6)


def build_hair():
    # skull cap under the locks, open around the face
    line = lambda az: lerp(112, 150, min(1, az / 70) ** 1.5) if az < 70 else lerp(150, 156, (az - 70) / 25) if az < 95 else lerp(156, 197, min(1, (az - 95) / 30))
    rows = []
    for i in range(11):
        t = i / 10
        row = []
        for j in range(48):
            az = j * 360 / 48
            low = line(abs((az + 180) % 360 - 180))
            top = 72
            py = lerp(top, low, 1 - math.cos(t * math.pi / 2) if t < .55 else lerp(1 - math.cos(.55 * math.pi / 2), 1, (t - .55) / .45))
            q = on_az(az, py, -5)
            row.append(q)
        rows.append(row)
    grid(rows, 'hair_in', {HEAD: 1}, closed=True, thick=.006, smooth=80)
    # `tuck` pulls the tips of the outer locks back along the temples, so the eyes stay clear in profile
    F = lambda pts, lift=0, tuck=0: lock([on_front(x, y, lift + (4 if i else 0)) + V(0, tuck * (i / (len(pts) - 1)) ** 1.6, 0) for i, (x, y, _) in enumerate(pts)], [w for *_, w in pts])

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
    for s in (-1, 1):
        S = lambda pts, lift=0: lock([on_side(x, y, lift, s) for x, y, _ in pts], [w for *_, w in pts])
        S([(708, 96, 4), (697, 116, 9), (689, 137, 9), (685, 156, 7), (685, 171, 4.5), (688.5, 184, .2)], 3)
        S([(712, 100, 4), (704, 120, 8), (698, 141, 7.5), (694, 159, 5), (693, 176, .2)], 2.5)
        S([(712, 90, 4), (694, 101, 10), (678, 119, 10), (664, 134, 7), (645, 144, .2)], 6)
        S([(706, 84, 4), (690, 87, 8), (670, 95, 7), (647, 94, .2)], 7)
        S([(690, 100, 5), (672, 112, 8), (658, 117, 5), (643, 121, .2)], 5)
        S([(676, 116, 6), (662, 136, 9), (655, 156, 8), (654, 176, 6), (657, 196, .2)], 1)
        S([(690, 118, 6), (678, 134, 9), (672, 147, 6), (668, 157, .2)], 3)
    # crown spikes
    lock([V(.050, -.105, 1.484), V(.005, -.060, 1.512), V(-.045, -.005, 1.519), V(-.088, .038, 1.524), V(-.119, .062, 1.565)], [8, 14, 15, 10, .2], .8)
    lock([V(.055, -.110, 1.484), V(.036, -.078, 1.514), V(.008, -.045, 1.533), V(-.014, -.024, 1.552), V(-.025, -.015, 1.594)], [8, 13, 13, 8.5, .2], .8)
    lock([V(.058, -.112, 1.482), V(.074, -.112, 1.508), V(.076, -.108, 1.532), V(.067, -.103, 1.552), V(.053, -.097, 1.569)], [5, 8, 7, 4.5, .2], .8)
    lock([V(.060, -.100, 1.485), V(.080, -.085, 1.506), V(.102, -.065, 1.519), V(.124, -.050, 1.514)], [5, 6, 4, .2], .7)
    # long strands combed from the parting over the crown: (azimuth, tip height py, flick px, half width).
    # The tips line up with the silhouettes of the front (az 90 / 270) and side (az 180) views.
    strands = [(268, 94, 21, 15), (236, 97, 17, 15), (206, 93, 19, 16), (180, 95, 21, 16), (152, 98, 17, 15), (122, 96, 18, 15), (92, 101, 18, 13),
               (274, 124, 13, 11), (250, 128, 18, 14), (222, 126, 14, 15), (194, 130, 20, 15), (166, 129, 20, 15), (138, 126, 15, 14), (112, 130, 17, 14), (88, 128, 20, 13),
               (271, 141, 22, 13), (240, 148, 17, 14), (210, 146, 12, 15), (182, 154, 20, 15), (156, 148, 12, 15), (126, 150, 16, 14), (91, 148, 18, 13),
               (264, 162, 15, 11), (228, 166, 12, 13), (197, 168, 11, 14), (170, 171, 13, 14), (142, 167, 11, 13), (100, 162, 14, 11),
               (246, 186, 5, 10), (218, 188, 6, 12), (188, 191, 7, 13), (160, 189, 6, 12), (134, 187, 6, 11), (115, 186, 5, 10), (232, 195, 3, 8), (128, 195, 3, 8), (204, 196, 3, 9), (174, 197, 3, 9), (147, 196, 3, 8)]
    for az, tip, out, w in strands:
        top = max(76, tip - 66)
        span = tip - top
        sw = 7 if az > 180 else -7
        root = lerp(az, 180 if 90 < az < 270 else az, .15)
        y = lambda k: top + span * k
        lock([on_az(root - sw, y(0), -2), on_az(lerp(root, az, .4) - sw * .8, y(.30), 1.5), on_az(lerp(root, az, .8) - sw * .4, y(.62), 3), on_az(az, y(.86), 3 + out * .28), on_az(az + sw * .5, tip, out)],
             [w * .6, w * .95, w, w * .62, .2], .46)


# ------------------------------------------------------------------ torso
TORSO = [(1.200, .062, .046, .062), (1.178, .092, .060, .080), (1.150, .124, .082, .096), (1.115, .141, .102, .106), (1.07, .147, .116, .110), (1.02, .146, .122, .108),
         (.965, .142, .122, .102), (.91, .139, .121, .096), (.86, .138, .121, .092), (.81, .141, .121, .093), (.77, .148, .121, .098)]
SKIRT = [(.70, .165, .121, .108), (.63, .19, .124, .124), (.56, .21, .128, .14)]


def fold(p, t, i):
    k = max(0, 1 - abs(p.z - .885) / .07)
    r = 1 + .016 * k * math.sin(p.z * 190 + 1.4 * math.sin(3 * t))
    return V(p.x * r, p.y * r, p.z)


def dense(rings, step=.012):
    out = []
    z = rings[0][0]
    while z > rings[-1][0]:
        out.append((z, *interp(rings, z)))
        z -= step
    return out + [rings[-1]]


body = cage(TORSO + SKIRT)


def build_torso():
    loft(dense(TORSO), 'red', NEAR_TORSO, n=56, wob=fold, caps=True, smooth=80)
    f = front_view(body, torso)
    b = back_view(body, back)
    # dark waistcoat with gold piping and a double placket
    plate(f, [(606, 440), (640, 560), (652, 640), (640, 730), (656, 800), (930, 800), (945, 730), (930, 640), (944, 560), (976, 440), (925, 352), (660, 352)], 'vest', NEAR_TORSO, h=.005, trim=15, lift=.0025, step=22)
    for u in (781, 801):
        plate(f, [(u - 7, 600), (u + 7, 600), (u + 7, 790), (u - 7, 790)], 'gold', NEAR_TORSO, h=.009, bevel=1.5, step=20)
    # steel breastplate
    rib = lambda c, w, k: (lambda u, v: k * max(0, 1 - abs(u - c) / w))
    plate(f, [(640, 312), (672, 272), (708, 288), (791, 330), (872, 288), (908, 272), (945, 312), (962, 372), (962, 470), (930, 540), (791, 636), (650, 540), (620, 470), (620, 372)],
          'steel_dark', NEAR_TORSO, h=.010, trim=16, step=20, bulge=rib(791, 170, .010))
    for s in (-1, 1):
        g = lambda u: 791 + s * (u - 791)
        plate(f, [(g(820), 352), (g(905), 304), (g(926), 330), (g(836), 378)], 'steel', NEAR_TORSO, h=.0175, base_h=.004, bevel=4, step=18, bulge=rib(791, 170, .010))
        plate(f, [(g(812), 392), (g(944), 326), (g(948), 338), (g(816), 408)], 'gold', NEAR_TORSO, h=.0165, base_h=.004, bevel=2, step=18, bulge=rib(791, 170, .010))
        plate(f, [(g(791), 574), (g(955), 478), (g(955), 492), (g(791), 590)], 'gold', NEAR_TORSO, h=.0155, base_h=.004, bevel=2, step=18, bulge=rib(791, 170, .010))
    # gem in its gold kite
    plate(f, [(791, 322), (840, 376), (828, 398), (791, 438), (754, 398), (742, 376)], 'gold', NEAR_TORSO, h=.026, base_h=.006, bevel=6, step=14)
    G = [f(791, 334, .029), f(818, 374, .029), f(791, 416, .029), f(764, 374, .029)]
    c = f(791, 374, .043)
    add(G + [c, f(791, 374, .01)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)], ['gem', 'gem', 'gem', 'gem_light'] + ['gem'] * 4, NEAR_TORSO, smooth=5)
    # upper back yoke, back seams
    plate(b, [(452, 126), (736, 126), (738, 244), (592, 284), (448, 244)], 'leather', NEAR_TORSO, h=.006, trim=10, step=18)
    for u in (478, 706):
        plate(b, [(u - 6, 270), (u + 6, 270), (u + (3 if u > 600 else 9), 590), (u - (9 if u > 600 else 3), 590)], 'gold', NEAR_TORSO, h=.005, bevel=1.2, step=18)
    # waistcoat tails below the belt
    hips = front_view(body, torso)
    for s in (-1, 1):
        g = lambda u: 791 + s * (u - 791)
        plate(hips, [(g(796), 880), (g(860), 1032), (g(968), 992), (g(985), 880)], 'vest', NEAR_TORSO, h=.004, base_h=-.002, trim=14, step=22)


def build_belts():
    ax = (0, 0)
    at = lambda az, z, k=1.1: V(math.sin(math.radians(az)) * .16 * k, -math.cos(math.radians(az)) * .125 * k, z)
    # chest cross belts: shoulder -> across the front -> opposite side -> up the back
    for s, h in ((1, .024), (-1, .018)):
        pts = [V(-s * .112, -.02, 1.18), V(-s * .110, -.095, 1.122), V(-s * .092, -.125, 1.062), V(-s * .050, -.145, 1.020), V(0, -.15, .990), V(s * .06, -.145, .957), V(s * .115, -.11, .928),
               V(s * .150, -.03, .914), V(s * .145, .04, .914), V(s * .11, .10, .928), V(s * .055, .115, .962), V(0, .115, 1.000), V(-s * .055, .115, 1.036), V(-s * .098, .10, 1.080), V(-s * .112, .04, 1.165)]
        strap(pts, .040, body, 'strap', NEAR_TORSO, h=h, edge='strap_dark', back_h=h - .011)
    for s in (-1, 1):  # armpit harness
        strap([V(s * .110, -.09, 1.10), V(s * .122, -.11, 1.03), V(s * .140, -.07, .965), V(s * .150, 0, .945), V(s * .140, .06, .965), V(s * .120, .10, 1.04), V(s * .105, .09, 1.12), V(s * .105, 0, 1.175)],
              .030, body, 'strap_dark', NEAR_TORSO, h=.009)
    strap([at(a, Z(384.5)) for a in range(0, 360, 20)], .056, body, 'strap', NEAR_TORSO, h=.022, thick=.010, axis=ax, edge='strap_dark')
    for s in (-1, 1):  # two hip belts crossing at the centre
        strap([at(a, .768 - .036 * abs(math.sin(math.radians(a))) ** 1.2 + s * .010 * math.sin(math.radians(a)) + .004 * s, 1.35) for a in range(0, 360, 20)],
              .040, body_low, 'strap', NEAR_TORSO, h=.016 + .004 * s, axis=ax, edge='strap_dark')
    f = front_view(body, torso)
    buckle(f, [(712, 782), (822, 782), (822, 886), (712, 886)], .0050, NEAR_TORSO, .031)
    plate(f, [(716, 828), (764, 828), (764, 838), (716, 838)], 'gold', NEAR_TORSO, h=.034, base_h=.02, bevel=1.5)
    plate(f, [(612, 772), (642, 772), (642, 862), (612, 862)], 'gold', NEAR_TORSO, h=.038, base_h=.01, bevel=4)
    plate(f, [(936, 790), (964, 790), (988, 828), (964, 872), (936, 872), (958, 828)], 'gold', NEAR_TORSO, h=.039, base_h=.012, bevel=3)
    plate(f, [(856, 780), (882, 780), (882, 878), (856, 878)], 'strap_dark', NEAR_TORSO, h=.033, base_h=.012, bevel=3)
    # chest buckle, belt tip and keeper
    buckle(f, [(752, 442), (806, 470), (764, 546), (708, 520)], .0045, NEAR_TORSO, .034)
    plate(f, [(728, 484), (770, 504), (766, 514), (724, 494)], 'gold', NEAR_TORSO, h=.038, base_h=.02, bevel=1.5)
    plate(f, [(894, 536), (924, 552), (892, 620), (862, 602)], 'strap_dark', NEAR_TORSO, h=.031, base_h=.012, bevel=3)
    for u, v, h in ((840, 545, .0285), (862, 455, .023), (663, 824, .0265), (818, 838, .0265), (906, 830, .0265)):
        p = f(u, v, h)
        rivet(p, (0, -1, 0), .0028, NEAR_TORSO, 'hole')
    for u, v in ((590, 285), (980, 935), (664, 902)):
        rivet(f(u, v, .021), (0, -1, 0), .0036, NEAR_TORSO)
    plate(f, [(566, 934), (596, 908), (612, 950), (588, 954)], 'gold', NEAR_TORSO, h=.030, base_h=.01, bevel=3)
    plate(f, [(614, 890), (634, 882), (650, 940), (630, 948)], 'gold', NEAR_TORSO, h=.030, base_h=.01, bevel=3)
    bk = back_view(body, back)
    for u in (480, 704):
        plate(bk, [(u - 13, 566), (u + 13, 566), (u + 13, 638), (u - 13, 638)], 'strap_dark', NEAR_TORSO, h=.028, base_h=.01, bevel=3)
    # faceted guard hanging below the steel pauldron
    peak = lambda u, v: .014 * max(0, 1 - max(abs(u - 618) / 62, abs(v - 380) / 70))
    plate(f, [(560, 398), (578, 330), (640, 312), (674, 334), (678, 436), (590, 446)], 'steel', NEAR_TORSO, h=.026, base_h=.004, trim=13, step=14, bulge=peak)


def build_skirt():
    """Coat tails: open at the front, slit at the back, piped in gold."""
    for s in (-1, 1):
        cols = [0, .045, .09] + [lerp(.09, .60, i / 9) for i in range(1, 10)] + [.625] + [lerp(.625, .945, i / 6) for i in range(1, 7)] + [1]
        rows_t = [0, .12, .24, .36, .48, .60, .72, .84, .92, 1]
        rows = []
        for t in rows_t:
            row = []
            for c in cols:
                # hem: low at the front corner and the slit, high over the hip
                hem = lerp(.632, .580, abs(2 * c - .96) ** 1.7 if c < .98 else 1)
                z = lerp(.795, hem, t)
                w, f, b = interp([(.795, .150, .126, .098)] + [(q[0], q[1] + .004, q[2] + .004, q[3] + .003) for q in SKIRT], z)
                a0 = math.radians(lerp(38, 39, t))  # front edge
                gap = max(0, (.722 - z) / .143) * 17  # the back slit opens downwards
                a1 = math.radians(180 - gap)
                a = lerp(a0, a1, c)
                q = lambda k: math.copysign(abs(k) ** (2 / 2.5), k)
                ripple = 1 + .012 * t * math.sin(c * 21)
                row.append(V(s * w * q(math.sin(a)) * ripple, -(f if math.cos(a) > 0 else b) * q(math.cos(a)) * ripple, z))
            rows.append(row)
        last = len(cols) - 2
        gold = lambda i, j: 'gold' if i == len(rows_t) - 2 or j == 0 or (j == last and i > 3) or j == 12 else 'red'
        grid(rows, gold, NEAR_TORSO, thick=.007, inner='red_dark', smooth=50)
    f = front_view(skirt_bvh(), torso)
    for s in (-1, 1):  # square knots in the front corners
        g = lambda u: 791 + s * (u - 791)
        plate(f, [(g(1012), 1122), (g(1048), 1122), (g(1056), 1168), (g(1022), 1180)], 'red', NEAR_TORSO, h=.004, base_h=-.003, trim=9, step=16, lift=.002)


def skirt_bvh():
    vs, fs = [], []
    for p in parts[-2:]:
        o = len(vs)
        vs += p['v']
        fs += [tuple(k + o for k in q) for q in p['f']]
    return BVHTree.FromPolygons(vs, fs)


def build_collar():
    # scarf: rolled folds
    prof = [(1.222, .046, .036, .052), (1.226, .056, .050, .060), (1.219, .064, .066, .064), (1.205, .070, .082, .068), (1.192, .067, .083, .066), (1.180, .074, .096, .070), (1.164, .076, .104, .072),
            (1.152, .071, .102, .070), (1.138, .074, .112, .070), (1.120, .066, .112, .066), (1.100, .046, .104, .06)]
    swing = lambda t, i: 1 + .05 * math.sin(i * 2.1 + 1.6 * math.cos(t) + .9 * math.sin(t))
    droop = lambda p, t, i: V(p.x * swing(t, i), p.y * swing(t, i), p.z - (.034 if i < 4 else .022) * max(0, math.cos(t)) ** 1.5 + .010 * max(0, -math.cos(t)))
    loft(prof, 'scarf', NEAR_TORSO, n=36, power=2.1, wob=droop, smooth=80)
    # standing collar
    rows = []
    ts = [0, .2, .4, .6, .8, .93, 1]
    cols = [-1, -.955] + [lerp(-.955, .955, i / 26) for i in range(1, 26)] + [.955, 1]
    for t in ts:
        row = []
        for c in cols:
            a = abs(c)
            ang = math.radians(c * 142)  # from the back
            e = a ** 2.2
            lo = V(math.sin(ang) * lerp(.098, .100, e), math.cos(ang) * lerp(.098, .088, e), lerp(1.150, 1.128, e))
            hi = V(math.sin(ang) * lerp(.112, .206, a ** 3), math.cos(ang) * lerp(.106, .098, e), lerp(1.247, 1.213, e))
            row.append(lo.lerp(hi, t ** .9))
        rows.append(row)
    n = len(cols) - 1
    # rows run left to right with the outside facing out
    grid(rows, lambda i, j: 'gold' if i == len(ts) - 2 or j in (0, n - 1) else 'red', NEAR_TORSO, thick=.008, inner='vest', smooth=45)
    p = parts[-1]
    q = (len(ts) - 1) * n  # inside faces mirror the outer trim
    for k in range(q):
        if p['m'][k] == 'gold':
            p['m'][q + k] = 'gold'


# ------------------------------------------------------------------ shoulders and arms
def shell_plate(T, E, D, mat, weights, s, cy, n=14, power=.85, thick=.008, inner='steel_dark', **kw):
    """Armour shell: T = outer silhouette (x, z), E = its front/back edge (x, z), D = half depth per row."""
    rows = []
    for (tx, tz), (ex, ez), d in zip(T, E, D):
        row = []
        for j in range(n + 1):
            b = -1 if j == 0 else 1 if j == n else lerp(-.955, .955, (j - 1) / (n - 2))
            c = max(0, math.cos(b * math.pi / 2)) ** power
            row.append(V(s * lerp(ex, tx, c), cy - s * d * math.sin(b * math.pi / 2), lerp(ez, tz, c)))
        rows.append(row)
    grid(rows, mat, weights, thick=thick, inner=inner, **kw)
    p = parts[-1]
    return BVHTree.FromPolygons(p['v'], p['f'])


def mean_weights(name, s, zmin=0):
    acc = {}
    for p, w in zip(base[name]['v'], base[name]['w']):
        if p.x * s > .17 and 1.0 < p.z:
            for b, k in w.items():
                acc[b] = acc.get(b, 0) + k
    top = sorted(acc.items(), key=lambda k: -k[1])[:3]
    t = sum(w for _, w in top)
    return {b: w / t for b, w in top}


def facing(bvh, origin, right, up):
    """Drape straight onto a plate: u to the right, v down, in metres * 1000."""
    r, u = Vector(right).normalized(), Vector(up).normalized()
    ray = r.cross(u).normalized()  # into the surface
    ray = ray if ray.dot(Vector(origin) - V(0, 0, 1.05)) < 0 else -ray
    o = Vector(origin)
    return View(bvh, lambda a, b: o + r * a / 1000 - u * b / 1000, ray)


def build_shoulders():
    cy = .012
    # --- right: steel, seen on the image left
    s = -1
    w = mean_weights('Steel', s)
    print('pauldron weights', w)
    stops = [('steel_light', .137, 1.236, .114, 1.118, .078), ('steel_light', .150, 1.206, .121, 1.100, .084), ('plate_red', .166, 1.196, .122, 1.090, .088), ('plate_red', .188, 1.190, .124, 1.083, .092),
             ('steel', .192, 1.196, .126, 1.079, .096), ('steel', .222, 1.186, .140, 1.070, .100), ('steel', .250, 1.166, .160, 1.063, .102), ('steel', .261, 1.135, .180, 1.060, .103),
             ('plate_red', .260, 1.108, .198, 1.058, .101), ('plate_red', .266, 1.090, .208, 1.054, .100), ('steel_light', .272, 1.088, .212, 1.052, .103), ('steel_light', .288, 1.066, .228, 1.040, .106)]
    b = shell_plate([k[1:3] for k in stops], [k[3:5] for k in stops], [k[5] for k in stops], lambda i, j: 'steel_light' if j in (0, 13) and i > 1 else stops[i][0], w, s, cy, smooth=28)
    shell_plate([(.262, 1.072), (.274, 1.045), (.284, 1.022), (.290, 1.010)], [(.205, 1.045), (.216, 1.022), (.224, 1.006), (.230, .996)], [.082, .084, .082, .084],
                lambda i, j: 'steel_light' if i == 2 or j in (0, 13) else 'steel', w, s, cy, smooth=28)
    v = facing(b, (-.262, cy, 1.150), (0, -1, 0), (.62, 0, .78))
    dia = lambda a, c: .016 * max(0, 1 - abs(a) / 60 - abs(c) / 44)
    plate(v, [(0, -44), (62, 8), (34, 14), (0, 42), (-34, 14), (-62, 8)], 'steel_light', w, h=.004, base_h=-.004, trim=6, step=9, bevel=1.2, bulge=dia)
    for y, z, x in ((-.070, 1.112, .19), (.094, 1.112, .19), (-.052, 1.082, .24), (.076, 1.082, .24)):
        q, nn, _, _ = b.find_nearest(V(s * x, y, z))
        nn = nn if nn.dot(q - V(s * .16, cy, 1.05)) > 0 else -nn
        rivet(q + nn * .001, nn, .0065 if x < .2 else .0045, w)
    # --- left: layered leather with gold piping
    s = 1
    w = mean_weights('Steel', s)
    trim = lambda rows, cols: (lambda i, j: 'gold' if i == rows - 2 or j in (0, cols - 1) else 'leather')
    low = [(.186, 1.166, .166, 1.080, .088), (.212, 1.140, .180, 1.070, .090), (.236, 1.104, .198, 1.056, .090), (.255, 1.062, .214, 1.036, .088), (.268, 1.026, .226, 1.014, .085), (.273, 1.012, .231, 1.004, .085)]
    b = shell_plate([k[:2] for k in low], [k[2:4] for k in low], [k[4] for k in low], trim(6, 14), w, s, cy, inner='strap_dark', smooth=40, thick=.007)
    q, nn, _, _ = b.find_nearest(V(.25, -.055, 1.04))
    rivet(q, V(.3, -1, 0), .004, w)
    up = [(.098, 1.183, .098, 1.094, .094), (.107, 1.185, .105, 1.084, .098), (.140, 1.186, .122, 1.070, .102), (.172, 1.180, .148, 1.064, .102), (.200, 1.166, .172, 1.074, .100), (.211, 1.158, .182, 1.082, .099)]
    b = shell_plate([k[:2] for k in up], [k[2:4] for k in up], [k[4] for k in up], lambda i, j: 'gold' if i in (0, 4) or j in (0, 13) else 'leather', w, s, cy, inner='strap_dark', smooth=40, thick=.008)
    for y in (-.088, .108):
        q, nn, _, _ = b.find_nearest(V(.128, y, 1.105))
        rivet(q, V(0, -1 if y < 0 else 1, .2), .006, w)


def build_arms():
    g = base['Gloves']
    keep = [i for i, p in enumerate(g['v']) if p.z > .5]
    cut_part(g, keep, .7185, 'glove')
    sleeve = BVHTree.FromPolygons(parts[-1]['v'], parts[-1]['f'])
    for s, n in ((-1, 'Right'), (1, 'Left')):
        fore = {f'mixamorig:{n}ForeArm': 1}
        # vambrace, traced from the side view (px 635-690, py 322-397) and the front silhouette
        T = [(.316, .962), (.326, .952), (.340, .930), (.352, .900), (.362, .872), (.374, .842), (.386, .818), (.397, .803)]
        E = [(.313, .955), (.306, .934), (.306, .906), (.318, .880), (.334, .852), (.350, .824), (.362, .806), (.370, .794)]
        D = [.008, .034, .052, .056, .050, .043, .041, .043]
        cy = -.004
        b = shell_plate(T, E, D, lambda i, j: 'steel_light' if j in (0, 9) or i in (0, 6) else 'steel', fore, s, cy, n=10, power=.8, thick=.006, smooth=30)
        shell_plate([(.386, .806), (.398, .783), (.413, .757)], [(.366, .792), (.376, .770), (.389, .746)], [.036, .038, .038], lambda i, j: 'steel_light' if j in (0, 9) else 'steel', fore, s, cy, n=10, thick=.006, smooth=30)
        v = facing(b, (s * .352, cy, .885), (0, -s, 0), (-s * .42, 0, .91))
        red = lambda pts: plate(v, pts, 'plate_red', fore, h=.003, base_h=-.004, step=9, bevel=1)
        red([(0, -66), (24, -46), (30, -30), (0, -4), (-30, -30), (-24, -46)])
        red([(0, 16), (18, 40), (24, 66), (-24, 66), (-18, 40)])
        for a, c in ((36, -22), (-36, -22), (28, 56), (-28, 56)):
            rivet(v(a, c, .002), -v.ray, .0042, fore)
        for t_, wd in ((.16, .024), (.80, .020)):  # glove straps
            a, b2 = V(s * .270, .040, .940), V(s * .373, .017, .780)
            c = a.lerp(b2, t_)
            d = (b2 - a).normalized()
            e1 = d.cross(V(0, 1, 0)).normalized()
            e2 = d.cross(e1)
            strap([c + (e1 * math.cos(k * math.pi / 5) + e2 * math.sin(k * math.pi / 5)) * .062 for k in range(10)], wd, sleeve, 'strap', fore, h=.004, core=c)
        # finger tubes along the finger bones, skin coloured
        bone = lambda k: arm.matrix_world @ arm.data.bones[f'mixamorig:{n}Hand{k}'].head_local
        for finger, r in (('Index', .0122), ('Middle', .0128), ('Ring', .0124), ('Pinky', .0108), ('Thumb', .0132)):
            pts = [bone(finger + str(i)) for i in (1, 2, 3, 4)]
            tip = pts[3] + (pts[3] - pts[2]).normalized() * .004
            path = spline([pts[0].lerp(pts[1], .55), pts[1], pts[2], pts[3], tip], n=3)
            rad = [r * (1 if i < len(path) - 4 else (.97, .88, .68, .30)[i - len(path) + 4]) for i in range(len(path))]
            tube(path, rad, 'skin', {}, sides=8)
            p = parts[-1]
            names = [f'mixamorig:{n}Hand{finger}{i}' for i in (1, 2, 3)]
            p['w'] = []
            for co in p['v']:
                z = co.z
                k = 0 if z > pts[1].z else 1 if z > pts[2].z else 2
                p['w'].append({names[k]: 1})
    # strap around the right upper arm only
    l = base['Leather']
    cut_part(l, [i for i, p in enumerate(l['v']) if p.x < -.1 and p.z > .9], None, 'strap')
    c = base['Cloth']
    cut_part(c, [i for i, p in enumerate(c['v']) if abs(p.x) > .13 and p.z > .88], None, 'red')
    for p in parts[-1]['v']:  # keep the shoulder caps inside the pauldrons
        s, k = (1 if p.x > 0 else -1), .10 * max(0, min(1, (p.z - 1.0) / .06))
        p.x, p.y, p.z = lerp(p.x, s * .165, k), lerp(p.y, .020, k), lerp(p.z, 1.06, k)


def cut_part(src, keep, z_cut, mat):
    idx = {k: i for i, k in enumerate(keep)}
    faces = [tuple(idx[k] for k in f) for f in src['f'] if all(k in idx for k in f)]
    verts = [src['v'][k] for k in keep]
    ws = [src['w'][k] for k in keep]
    if z_cut is not None:  # drop the finger ends below the glove's hem
        bm = bmesh.new()
        lay = bm.verts.layers.int.new('i')
        vs = [bm.verts.new(p) for p in verts]
        for i, q in enumerate(vs):
            q[lay] = i
        for f in faces:
            try:
                bm.faces.new([vs[k] for k in f])
            except ValueError:
                pass
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z_cut), plane_no=(0, 0, 1), clear_inner=True)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bm.verts.index_update()
        verts = [q.co.copy() for q in bm.verts]
        faces = [tuple(q.index for q in f.verts) for f in bm.faces]
        bm.free()
        ws = NEAR_ARM
    add(verts, faces, mat, ws, smooth=80, recalc=False)
    parts[-1]['weld'] = True


# ------------------------------------------------------------------ legs
def boot_mat(c):
    if c.z < .012:
        return 'sole'
    if c.z < .080 and c.y < -.052:
        return 'steel'
    if c.z < .105 and c.y < -.026:
        return 'plate_red'
    if c.z < .070 and c.y > .035:
        return 'steel'
    return 'boot'


def build_legs():
    t = base['Trousers']
    slim = []
    for p in t['v']:
        s = 1 if p.x > 0 else -1
        if p.z > .56:
            k = 1 - .09 * min(1, (p.z - .56) / .08)
            slim.append(V(p.x * k, p.y * k, p.z))
        else:
            k = 1 - .16 * max(0, min(1, (.385 - p.z) / .04))
            slim.append(V(s * .1325 + (p.x - s * .1325) * k, .012 + (p.y - .012) * k, p.z))
    add(slim, t['f'], 'trousers', t['w'], smooth=80, recalc=False)
    l = base['Leather']
    keep = [i for i, p in enumerate(l['v']) if p.z < .5]
    # slice the boots where the toe cap, strap and heel cap change colour
    bm = bmesh.new()
    idx = {k: i for i, k in enumerate(keep)}
    vs = [bm.verts.new(l['v'][k]) for k in keep]
    for f in l['f']:
        if all(k in idx for k in f):
            try:
                bm.faces.new([vs[idx[k]] for k in f])
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    for co, no in (((0, -.052, 0), (0, 1, 0)), ((0, -.026, 0), (0, 1, 0)), ((0, .035, 0), (0, 1, 0)), ((0, 0, .070), (0, 0, 1)), ((0, 0, .080), (0, 0, 1)), ((0, 0, .105), (0, 0, 1)), ((0, 0, .012), (0, 0, 1))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    bm.verts.index_update()
    bm.normal_update()
    mats = [boot_mat(f.calc_center_median()) for f in bm.faces]
    # caps and strap stand slightly proud
    puff = {}
    for f, m in zip(bm.faces, mats):
        if m in ('steel', 'plate_red'):
            for q in f.verts:
                puff[q.index] = .004
    verts = [q.co + q.normal * puff.get(q.index, 0) for q in bm.verts]
    add(verts, [tuple(q.index for q in f.verts) for f in bm.faces], mats, sampler('Leather'), smooth=60, recalc=False)
    bm.free()
    g = base['Gloves']
    cut_part(g, [i for i, p in enumerate(g['v']) if p.z < .1], None, 'sole')

    everything = [(p['v'], p['f']) for p in parts[-3:]]
    vs, fs = [], []
    for v, f in everything:
        o = len(vs)
        vs += v
        fs += [tuple(k + o for k in q) for q in f]
    leg = BVHTree.FromPolygons(vs, fs)
    for s, n in ((-1, 'Right'), (1, 'Left')):
        shin = {f'mixamorig:{n}Leg': 1}
        knee = {f'mixamorig:{n}Leg': .6, f'mixamorig:{n}UpLeg': .4}
        cx, cy = s * .1325, .012
        # flared cuff, open at the front
        rows = []
        ts = [0, .25, .5, .75, .9, 1]
        cols = [i / 28 for i in range(29)]
        for t_ in ts:
            row = []
            for c in cols:
                a = math.radians(lerp(38, 322, c))
                e = abs(2 * c - 1) ** 5
                z = lerp(.345, lerp(.240, .222, e), t_)
                w = lerp(.084, .099, t_ ** 1.3)
                d = lerp(.088, .106, t_ ** 1.3)
                row.append(V(cx - math.sin(a) * w, cy - math.cos(a) * d, z))
            rows.append(row)
        grid(rows, lambda i, j: 'gold' if i == 4 or j in (0, 27) else 'strap', shin, thick=.007, inner='strap_dark', smooth=50)
        # shin cylinder that greave and knee shield drape over (centre line at px 262 / 392)
        c0 = -.1504 if s < 0 else .1504
        rr = [(.50, .080, .098), (.42, .083, .102), (.37, .082, .108), (.31, .074, .102), (.25, .064, .092), (.18, .056, .080), (.12, .056, .078), (.07, .062, .100), (.03, .064, .13)]
        rows = [[V(c0 - s * .008 + w * math.sin(a), -d * math.cos(a) + .012, z) for a in [2 * math.pi * k / 32 for k in range(32)]] for z, w, d in rr]
        grid(rows, 'red', shin, closed=True)
        p = parts.pop()
        cyl = BVHTree.FromPolygons(p['v'], p['f'])
        f = View(cyl, (lambda s: lambda u, v: V(s * -fx(210 + u / 5), 0, Z(480 + v / 5)))(s), (0, 1, 0))
        ridge = lambda w, k: (lambda u, v: k * max(0, 1 - abs(u - 262) / w))
        plate(f, [(250, 356), (368, 364), (412, 455), (388, 520), (220, 520), (200, 440)], 'leather', knee, h=.006, base_h=-.010, trim=17, step=22)
        plate(f, [(158, 730), (415, 745), (412, 850), (372, 955), (392, 1035), (362, 1092), (262, 1034), (166, 1070), (160, 1040), (190, 955), (166, 860)], 'steel', shin, h=.006, base_h=-.012, trim=13, trim_mat='steel_light', lift=.002, step=24, bulge=ridge(140, .012))
        plate(f, [(180, 730), (408, 738), (400, 778), (336, 806), (332, 838), (262, 874), (214, 832), (208, 800), (184, 772)], 'plate_red', shin, h=.012, base_h=-.002, trim=10, step=20, lift=.002, bulge=ridge(140, .012))
        plate(f, [(186, 1000), (262, 956), (372, 1002), (380, 1040), (262, 1004), (184, 1040)], 'steel_light', shin, h=.014, base_h=0, bevel=4, step=20, bulge=ridge(140, .012))
        shield = lambda u, v: .024 * max(0, 1 - abs(u - 280) / 165) * (1 - .35 * abs(v - 620) / 150)
        plate(f, [(190, 477), (265, 514), (384, 496), (441, 592), (412, 690), (263, 762), (160, 690), (133, 580)], 'steel', shin, h=.018, base_h=-.012, trim=17, trim_mat='steel_light', step=22, bulge=shield)
        plate(f, [(166, 632), (264, 640), (412, 630), (394, 676), (264, 738), (178, 678)], 'steel_dark', shin, h=.0195, base_h=.006, bevel=1.5, step=20, bulge=shield)
        for u, v in ((192, 540), (364, 560), (190, 650), (360, 656)):
            rivet(f(u, v, .019 + shield(u, v)), (0, -1, .1), .0046, shin)
        # boot straps
        for z, r in ((.212, .058), (.136, .052)):
            strap([V(cx + math.sin(a) * r * 1.3, .012 + math.cos(a) * r * 1.3, z) for a in [2 * math.pi * k / 12 for k in range(12)]], .026, leg, 'strap', NEAR_LEG, h=.006, axis=(cx, .012))
        # trouser seams: front crease and pocket line
        tv = View(leg, (lambda s: lambda u, v: V(s * -fx(210 + u / 5), 0, Z(480 + v / 5)))(s), (0, 1, 0))
        for line in ([(318, 20), (314, 145), (400, 215), (492, 262)], [(318, 175), (300, 340)]):
            pts = [Vector(q) for q in line]
            fine = [pts[i].lerp(pts[i + 1], k / 5) for i in range(len(pts) - 1) for k in range(5)] + [pts[-1]]
            tube([tv(q.x, q.y, .0002) for q in fine], .0013, 'seam', NEAR_LEG, sides=4)
        tb = View(leg, (lambda s: lambda u, v: V(s * -bx(820 + u / 3), 0, Z(180 + v / 3)))(-s), (0, -1, 0))
        pts = [Vector(q) for q in ((436, 900), (434, 975), (480, 1025), (530, 1058))]
        fine = [pts[i].lerp(pts[i + 1], k / 4) for i in range(len(pts) - 1) for k in range(4)] + [pts[-1]]
        tube([tb(q.x, q.y, .0002) for q in fine], .0013, 'seam', NEAR_LEG, sides=4)


# ------------------------------------------------------------------ assemble
body_low = cage([(.86, .150, .130, .100)] + [(z, w + .006, f + .004, b + .006) for z, w, f, b in [(.80, .150, .126, .098), (.77, .154, .126, .102)] + SKIRT])
build_head()
build_hair()
build_torso()
build_belts()
build_skirt()
build_collar()
build_shoulders()
build_arms()
build_legs()

co, faces, uvs, weights, smooth_faces, sharp = [], [], [], [], [], []
meshes = []


def swatch(name):
    i = NAMES.index(name)
    return ((i % 16 + .5) * SWATCH / SIZE, 1 - (FACE + (i // 16 + .5) * SWATCH) / SIZE)


for pi, p in enumerate(parts):
    bm = bmesh.new()
    vl = bm.verts.layers.int.new('src')
    fl = bm.faces.layers.int.new('src')
    vs = []
    for i, c in enumerate(p['v']):
        q = bm.verts.new(c)
        q[vl] = i
        vs.append(q)
    for i, f in enumerate(p['f']):
        if len(set(f)) < 3:
            continue
        try:
            bm.faces.new([vs[k] for k in dict.fromkeys(f)])[fl] = i
        except ValueError:
            pass
    if p.get('weld'):
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
    if p['recalc']:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
    uvl = bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    for f in bm.faces:
        f.smooth = True
        src = f[fl]
        m = p['m'][src]
        if 'hair' in p:
            u0, nrow, sides = p['hair']
            for l in f.loops:
                k = l.vert[vl]
                j = k % sides if k < nrow * sides else 0
                if j == 0 and any(q.vert[vl] % sides == 5 for q in f.loops):
                    j = 6
                u = HAIR[0] + 6 + (u0 + .16 * min(j, 6) / 6) * 372
                v = 8 + max(0, min(1, (1.60 - l.vert.co.z) / .40)) * 624
                l[uvl].uv = (u / SIZE, 1 - v / SIZE)
            continue
        painted = None
        if p['uv']:
            painted = [p['uv'](l.vert.co, f.normal.y < -.02) for l in f.loops]
        if painted and all(painted):
            for l, q in zip(f.loops, painted):
                l[uvl].uv = q
        else:
            for l in f.loops:
                l[uvl].uv = swatch(m)
    me = bpy.data.meshes.new(f'p{pi}')
    src_idx = [v[vl] for v in bm.verts]
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(p['smooth']))
    ob = bpy.data.objects.new(f'p{pi}', me)
    bpy.context.scene.collection.objects.link(ob)
    groups = {}
    for i, k in enumerate(src_idx):
        for b, w in p['w'][k].items():
            groups.setdefault(b, []).append((i, w))
    for b, lst in groups.items():
        g = ob.vertex_groups.new(name=b)
        for i, w in lst:
            g.add([i], w, 'REPLACE')
    meshes.append(ob)

for o in list(bpy.data.objects):
    if o.type == 'MESH' and o not in meshes:
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
ob.name = ob.data.name = 'Warrior'
me = ob.data

# contact shading baked into vertex colours
tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
dirs = []
for i in range(26):
    z = 1 - (i + .5) / 26 * 2
    a = i * 2.399963
    r = math.sqrt(1 - z * z)
    dirs.append(V(r * math.cos(a), r * math.sin(a), z))
ao = []
hair_uv = [False] * len(me.vertices)
face_v = [False] * len(me.vertices)
for l, d in zip(me.loops, me.uv_layers[0].data):
    u, v = d.uv
    if v > 1 - FACE / SIZE:
        (hair_uv if u > HAIR[0] / SIZE else face_v)[l.vertex_index] = True
for v in me.vertices:
    n = v.normal
    o = v.co + n * .0015
    hit = tot = 0
    for d in dirs:
        k = d.dot(n)
        if k <= .1:
            continue
        tot += k
        h = tree.ray_cast(o, d, .07)
        if h[0] is not None:
            hit += k * (1 - h[3] / .07)
    a = 1 - (hit / tot if tot else 0)
    lowest = .78 if face_v[v.index] else .55 if not hair_uv[v.index] else .6
    ao.append(lerp(lowest, 1, min(1, a * 1.15)))
col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
for i, a in enumerate(ao):
    warm = face_v[i]
    col.data[i].color = (a ** .6 if warm else a, a, a ** 1.1 if warm else min(1, a ** .94), 1)
me.color_attributes.active_color = col

mat = bpy.data.materials.new('Warrior')
mat.use_nodes = True
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
tex = nt.nodes.new('ShaderNodeTexImage')
tex.image = bpy.data.images.load(os.path.join(TMP, 'warrior_color.png'))
mr = nt.nodes.new('ShaderNodeTexImage')
mr.image = bpy.data.images.load(os.path.join(TMP, 'warrior_mr.png'))
mr.image.colorspace_settings.name = 'Non-Color'
sep = nt.nodes.new('ShaderNodeSeparateColor')
nt.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
nt.links.new(mr.outputs[0], sep.inputs[0])
nt.links.new(sep.outputs[1], bsdf.inputs['Roughness'])
nt.links.new(sep.outputs[2], bsdf.inputs['Metallic'])
me.materials.clear()
me.materials.append(mat)
for p in me.polygons:
    p.material_index = 0
ob.parent = arm
mod = ob.modifiers.new('Armature', 'ARMATURE')
mod.object = arm
tris = sum(len(p.vertices) - 2 for p in me.polygons)
print('biggest', sorted(((sum(len(f) - 2 for f in p['f']), p['m'][0], len(p['v'])) for p in parts), reverse=True)[:12], 'plates', len(parts))
print('verts', len(me.vertices), 'tris', tris, 'lowest', min(v.co.z for v in me.vertices), 'top', max(v.co.z for v in me.vertices))
bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_influence_nb=4, export_yup=True, export_apply=False)
