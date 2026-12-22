"""Models Sylva the Ranger on the Riftborn rig (Blender 5, headless).

    python scripts/blender/ranger_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_ranger.py -- <tmp> scripts/assets/riftborn-ranger-mesh.glb [stage]

Traced from docs/concepts/characters/ranger-sheet.webp (1344x756): front view centred on px 223, side view
(her right side) on 675, back view on 1120, floor at py 747, 0.0021875 m per px. Body proportions, face
structure and the draped-plate method are those of build_warrior.py.
Blender space: +X = her left, -Y = forward, +Z = up. Optional stage 1 = body, 2 = + hair, 3 = everything.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import geometry
import riftborn_kit as kit
from riftborn_kit import *  # noqa: F403
from riftborn_head import build_head
import ranger_atlas as atlas

ARGS = sys.argv[sys.argv.index('--') + 1:]
TMP, OUT = ARGS[:2]
STAGE = int(ARGS[2]) if len(ARGS) > 2 else 3
M = .0021875
fx = lambda px: (px - 223) * M
sy = lambda px: -(px - 675) * M
bx = lambda px: -(px - 1120) * M
Z = lambda py: (747 - py) * M
face_ = lambda u, v: (110 + u / 5, 10 + v / 5)  # crops used while tracing
side_ = lambda u, v: (520 + u / 5, 10 + v / 5)
body_ = lambda u, v: (20 + u / 4, 180 + v / 4)
SIDES = ((1, 'Left'), (-1, 'Right'))
HEAD = {B('Head'): 1}
q_ = lambda a, pw: math.copysign(abs(a) ** (2 / pw), a)
rnd = random.Random(4)


# ------------------------------------------------------------------ draping (as on the Warrior)
class View:
    """Orthographic drape: sheet pixels -> first hit on a surface."""

    def __init__(self, tree, to3, ray):
        self.bvh, self.to3, self.ray = tree, to3, Vector(ray)

    def __call__(self, u, v, h=0.0):
        p = self.to3(u, v)
        hit = self.bvh.ray_cast(p - self.ray * 2, self.ray)[0]
        if hit is None:
            hit = self.bvh.find_nearest(p - self.ray * .12)[0]
            hit = V(*[hit[i] if abs(self.ray[i]) > .5 else p[i] for i in range(3)])
        return hit - self.ray * h


def front_view(tree, crop=body_):
    return View(tree, lambda u, v: V(fx(crop(u, v)[0]), 0, Z(crop(u, v)[1])), (0, 1, 0))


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


def plate(view, poly, mat, weights, h=.008, base_h=-.004, trim=0, trim_mat='trim', lift=.002, bevel=2.0, step=9, bulge=None):
    """A draped piece with a rounded edge. trim = border width in crop px, lift = how far the border stands proud."""
    corners = [Vector(p) for p in poly]

    def ring(d):
        ins = inset(corners, d) if d else corners
        out = []
        for i in range(len(ins)):
            a, b = ins[i], ins[(i + 1) % len(ins)]
            k = max(1, round((corners[(i + 1) % len(ins)] - corners[i]).length / (step * 1.6)))
            out += [a.lerp(b, j / k) for j in range(k)]
        return out
    bump = bulge or (lambda u, v: 0)
    top = h + (lift if trim else 0)
    m0 = trim_mat if trim else mat
    levels = [(ring(0), base_h, None), (ring(0), top - .002, m0), (ring(bevel), top, m0)]
    if trim:
        levels += [(ring(trim), top, trim_mat), (ring(trim + bevel * .4), h, trim_mat)]
    n = len(levels[0][0])
    verts, faces, fm = [], [], []
    for li, (pts, hh, mm) in enumerate(levels):
        verts += [view(p.x, p.y, hh + (bump(p.x, p.y) if hh != base_h else 0)) for p in pts]
        if li:
            for j in range(n):
                a, b = (li - 1) * n, li * n
                faces.append((a + j, a + (j + 1) % n, b + (j + 1) % n, b + j))
                fm.append(mm)
    last = levels[-1][0]
    lo = Vector((min(p.x for p in last), min(p.y for p in last)))
    hi = Vector((max(p.x for p in last), max(p.y for p in last)))
    edges = [(last[i], last[(i + 1) % n]) for i in range(n)]

    def dist(q, a, b):
        c, t = geometry.intersect_point_line(q, a, b)
        return (q - c.to_2d()).length if 0 <= t <= 1 else min((q - a).length, (q - b).length)

    def inside(q):
        c = False
        for a, b in edges:
            if (a.y > q.y) != (b.y > q.y) and q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x:
                c = not c
        return c and min(dist(q, a, b) for a, b in edges if (b - a).length > 1e-6) > step * .45
    extra = []
    y = lo.y + step / 2
    while y < hi.y:
        x = lo.x + step / 2
        while x < hi.x:
            if inside(Vector((x, y))):
                extra.append(Vector((x, y)))
            x += step
        y += step
    co, _, tris, _, _, _ = geometry.delaunay_2d_cdt([Vector(p) for p in last] + extra, [], [list(range(n))], 1, 1e-4)
    first = len(verts)
    verts += [view(p.x, p.y, h + bump(p.x, p.y)) for p in co]
    faces += [tuple(first + k for k in t) for t in tris]
    fm += [mat] * len(tris)
    return add(verts, faces, fm, weights, smooth=30, weld=True)


def rivet(p, normal, r, weights, mat='gold'):
    nn = Vector(normal).normalized()
    s = nn.cross(V(0, 0, 1) if abs(nn.z) < .9 else V(1, 0, 0)).normalized()
    t = nn.cross(s)
    grid([[p + (s * math.cos(a) + t * math.sin(a)) * r * k + nn * r * hh for a in [i * math.pi / 4 for i in range(8)]] for k, hh in ((1, -.4), (1, .25), (.62, .7))],
         mat, weights, closed=True, caps=True, smooth=60)


def buckle(view, poly, r, weights, h, mat='gold'):
    pts = []
    for i in range(len(poly)):
        a, b = Vector(poly[i]), Vector(poly[(i + 1) % len(poly)])
        pts += [a.lerp(b, k) for k in (.12, .5, .88)]
    tube([view(p.x, p.y, h) for p in pts], r, mat, weights, closed=True, sides=8)


# ------------------------------------------------------------------ surfaces of revolution: tunic, cape, skirt
def surface(table, pw=2.4, ripple=None):
    """S(az, z, off): az in degrees, 0 = front, 90 = her left. table rows: (z, half width, front, back)."""
    def S(az, z, off=0):
        w, f, b = interp(table, z)
        c, s = math.cos(math.radians(az)), math.sin(math.radians(az))
        k = 1 + (ripple(az, z) if ripple else 0)
        return V((w * k + off) * q_(s, pw), -((f if c > 0 else b) * k + off) * q_(c, pw), z)
    return S


def az_at(S, x, z):
    """Front azimuth whose point sits at x."""
    lo, hi = 0, 90
    for _ in range(30):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if S(m, z).x < x else (lo, m)
    return lo


def leaf_hem(keys, long=6):
    """Hem samples (c, z) from alternating tip / notch keys; the long side of each leaf bellies out."""
    out = []
    for (c0, z0), (c1, z1) in zip(keys, keys[1:]):
        k = long if abs(c1 - c0) > .045 else 2
        for i in range(k):
            f = i / k
            e = f ** 1.15 if z1 > z0 else 1 - (1 - f) ** 1.15
            out.append((lerp(c0, c1, f), lerp(z0, z1, e)))
    return out + [keys[-1]]


def drape(S, hem, top, az_of_c, mat, weights, off=0, rows=9, thick=.006, inner='green_in', band=.010, edges=(True, True), scale=.2, smooth=70):
    """Hanging cloth: columns follow `hem` [(c, z)], with a flat raised border along the open edges and the hem."""
    pos = lambda c, t, z1: (az_of_c(c, t), lerp(top(c), z1, t))
    grid([[S(*pos(c, i / rows, z), off) for c, z in hem] for i in range(rows + 1)], mat, weights, thick=thick, inner=inner, smooth=smooth)
    path = [pos(c, 1, z) for c, z in hem]
    if edges[0]:
        path = [pos(hem[0][0], i / rows, hem[0][1]) for i in range(rows)] + path
    if edges[1]:
        path += [pos(hem[-1][0], i / rows, hem[-1][1]) for i in range(rows - 1, -1, -1)]
    flat = [Vector((math.radians(a) * scale, z)) for a, z in path]
    mid = Vector((sum(p.x for p in flat) / len(flat), max(p.y for p in flat)))
    n = len(flat)

    def shifted(d):
        out = []
        for i, p in enumerate(flat):
            e1 = (p - flat[i - 1]).normalized() if i else (flat[1] - p).normalized()
            e2 = (flat[i + 1] - p).normalized() if i < n - 1 else e1
            n1, n2 = Vector((-e1.y, e1.x)), Vector((-e2.y, e2.x))
            m = n1 + n2
            m = m.normalized() if m.length > .05 else n1
            out.append(p + m * min(d / max(.4, m.dot(n1)), 1.9 * d))
        return out
    sign = 1
    probe = shifted(.004)
    if sum((q - p).dot(mid - p) for p, q in zip(flat, probe)) < 0:
        sign = -1
    to3 = lambda ps, h: [S(math.degrees(p.x / scale), p.y, off + h) for p in ps]
    a, b, c = flat, shifted(sign * band * .12), shifted(sign * band * .88)
    grid([to3(a, -thick * .6), to3(a, .0012), to3(b, .003), to3(c, .003), to3(shifted(sign * band), -.001)], 'trim', weights, smooth=40)


# ------------------------------------------------------------------ skinning
TORSO_W = sampler('Cloth', skip=('Arm', 'Hand', 'Leg', 'Foot', 'Toe'))


def SKIRT_W(p):
    k = .62 * clamp((.76 - p.z) / .20)
    side = clamp(.5 + p.x / .10)
    return top4({B('Hips'): 1 - k, B('LeftUpLeg'): k * side, B('RightUpLeg'): k * (1 - side)})


def CAPE_W(p):
    """The cape rides on the chest and is carried by the upper arm where it covers it."""
    n = 'Left' if p.x > 0 else 'Right'
    k = clamp((abs(p.x) - .095) / .13)
    k = k * k * (3 - 2 * k)
    acc = {b: w * (1 - k) for b, w in TORSO_W(p).items()}
    acc[B(n + 'Arm')] = acc.get(B(n + 'Arm'), 0) + .72 * k
    acc[B(n + 'Shoulder')] = acc.get(B(n + 'Shoulder'), 0) + .28 * k
    return top4(acc)


def lighten(p, ratio, weights, mats=None):
    """Thins out a piece of the shared body; weights and colours are taken again from the source."""
    me = bpy.data.meshes.new('tmp')
    me.from_pydata(p['v'], [], p['f'])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('tmp', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = ratio
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    p['v'] = [v.co.copy() for v in out.vertices]
    p['f'] = [tuple(f.vertices) for f in out.polygons]
    p['m'] = [mats(f.center) if mats else p['m'][0] for f in out.polygons]
    p['w'] = [weights(v) for v in p['v']]
    bpy.data.objects.remove(ob)
    return p


# ------------------------------------------------------------------ ears
def build_ears():
    del parts[-4:]  # the shared head's round ears
    for s in (-1, 1):
        root, tip = V(s * .099, .006, 1.316), V(s * .216, .092, 1.366)
        ax = tip - root
        L = ax.length
        ax.normalize()
        up = V(0, 0, 1)
        up = (up - ax * up.dot(ax)).normalized()
        fwd = ax.cross(up)
        fwd = fwd if fwd.y < 0 else -fwd
        prof = [(-.12, .020, .026), (0, .025, .034), (.14, .026, .037), (.32, .023, .031), (.52, .0175, .021), (.72, .011, .012), (.88, .0052, .0055), (1, .0004, .0004)]
        rows = []
        for i in range(17):
            t = lerp(-.12, 1, i / 16)
            hi, lo = (k * 1.2 for k in interp(prof, t))
            c = root + ax * L * t + up * .004 * math.sin(t * math.pi)
            th = lerp(.0085, .0015, clamp(t))
            row = []
            for u, d in ((1, 0), (.86, .9), (.66, .55), (.35, -.35), (0, -.55), (-.35, -.35), (-.68, .35), (-.88, .7), (-1, 0), (-.6, -1.1), (0, -1.5), (.6, -1.1)):
                row.append(c + up * (hi if u > 0 else lo) * u + fwd * th * d)
            rows.append(row)
        grid(rows, lambda i, j: 'skin_dark' if 2 <= j <= 5 and 1 < i < 13 else 'skin', HEAD, closed=True, caps=True, smooth=80)


# ------------------------------------------------------------------ hair
C0 = V(0, -.004, 1.365)
WX, WF, WB, WU, WD = .146, .157, .152, .172, .165  # half axes: side, front, back, up, down


def on_shell(d, lift=0):
    """Point of the hair volume in the direction d of its unit sphere."""
    d = Vector(d).normalized()
    p = V(d.x * WX, d.y * (WF if d.y < 0 else WB), d.z * (WU if d.z > 0 else WD))
    return C0 + p + p.normalized() * lift


def unit(p):
    p = p - C0
    return V(p.x / WX, p.y / (WF if p.y < 0 else WB), p.z / (WU if p.z > 0 else WD)).normalized()


def on_front(u, v, lift=0, tuck=0):
    px, py = face_(u, v)
    x, z = fx(px), Z(py)
    k = 1 - min(.93, (x / WX) ** 2 + ((z - C0.z) / (WU if z > C0.z else .30)) ** 2)
    return V(x, C0.y - WF * math.sqrt(k) - lift + tuck, z)


def hair_uv(u, v, tail):
    w = HAIR[2] - HAIR[0]
    u = atlas.HAIR_SPLIT + .015 + u * (.97 - atlas.HAIR_SPLIT) if tail else .01 + u * (atlas.HAIR_SPLIT - .03)
    return (HAIR[0] + u * w) / SIZE, 1 - (4 + clamp(v) * 630) / SIZE


HAIR = atlas.HAIR
by_height = lambda z: (1.60 - z) / .43
SECTION = ((-1, -.1), (-.66, .60), (-.24, 1.0), (.10, .84), (.40, .96), (.74, .52), (1, -.1), (0, -.5))


def lock(pts, widths, thick=.42, seg=4, tail=False, core=None, tone=None):
    """A tapered hair clump with strand ridges, flat side towards the head. widths in metres."""
    path = spline([(p.x, p.y, p.z, w) for p, w in zip(pts, widths)], n=seg)
    rows, uvs, n = [], [], len(path)
    run = [0]
    for a, b in zip(path, path[1:]):
        run.append(run[-1] + (b - a).length)
    u0 = rnd.uniform(.0, .8) if tone is None else tone
    prev = None
    for i, q in enumerate(path):
        p = V(q[0], q[1], q[2])
        a, b = path[max(0, i - 1)], path[min(n - 1, i + 1)]
        t = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalized()
        c = core(p) if core else V(0, C0.y, min(C0.z, p.z))
        out = p - c
        out = out - t * out.dot(t)
        out = out.normalized() if out.length > 1e-4 else prev
        if prev is not None:
            out = (out * .6 + prev * .4)
            out = (out - t * out.dot(t)).normalized()
        prev = out
        s = t.cross(out)
        w = max(q[3], .0006)
        rows.append([p + s * w * x + out * w * thick * y for x, y in SECTION])
        v = run[i] / run[-1] if tail else by_height(p.z)
        uvs += [hair_uv(u0 + .18 * (x + 1) / 2, v, tail) for x, _ in SECTION]
    p = grid(rows, 'hair_in', HEAD, closed=True, caps=True, smooth=70)
    k = len(SECTION)
    p['vuv'] = uvs + [uvs[2], uvs[-k + 2]]
    return p


TIE = V(0, .137, 1.462)


def build_hair():
    # combed scalp: a polar sheet centred on the tie, grooved along the strands
    T = unit(TIE)
    e1 = T.cross(V(1, 0, 0)).normalized()
    e2 = T.cross(e1).normalized()
    low = [(-.17, 1.452), (-.12, 1.448), (-.085, 1.405), (-.05, 1.345), (.0, 1.330), (.03, 1.300), (.06, 1.262), (.09, 1.247), (.16, 1.243)]
    n, m = 100, 12
    seams = sorted(rnd.uniform(0, n) for _ in range(20))
    groove = [min(min(abs(j - s), n - abs(j - s)) for s in seams) for j in range(n)]
    rows = [[] for _ in range(m + 1)]
    uvs = [[] for _ in range(m + 1)]
    for j in range(n):
        ph = 2 * math.pi * j / n
        dirn = e1 * math.cos(ph) + e2 * math.sin(ph)
        at = lambda th: on_shell(T * math.cos(th) + dirn * math.sin(th))
        th = .1
        while th < 2.75:
            p = at(th)
            if p.z < interp(low, p.y)[0]:
                break
            th += .02
        strand = sum(1 for s in seams if s < j) % len(seams)
        for i in range(m + 1):
            t = i / m
            a = lerp(.07, th, t)
            g = -.0038 * math.exp(-(groove[j] / .8) ** 2) * math.sin(math.pi * clamp(.12 + t * .9)) + .0010 * math.sin(strand * 2.4)
            p = on_shell(T * math.cos(a) + dirn * math.sin(a), g - (.006 * clamp((t - .9) / .1)))
            rows[i].append(p)
            uvs[i].append(hair_uv((strand * .37 + .02 * groove[j]) % .95, by_height(p.z), False))
    p = grid(rows, 'hair_in', HEAD, closed=True, thick=.007, smooth=80, back=False)
    flat = [q for r in uvs for q in r]
    p['vuv'] = flat + flat

    # layered clumps over it, from the hairline back to the tie
    def swept(start, w, lift=.003, bend=0):
        a = unit(start)
        pts = []
        for i in range(6):
            t = i / 5 * .93
            d = a.lerp(T, t) + V(0, 0, bend * math.sin(math.pi * t))
            pts.append(on_shell(d, lift * math.sin(math.pi * clamp(.1 + t))))
        lock(pts, [w * .7, w * 1.25, w * 1.3, w * 1.1, w * .75, w * .4], .17, seg=3)
    for s in (-1, 1):
        for x, y, z, w, b in ((.020, -.10, 1.52, .022, .05), (.060, -.085, 1.505, .023, .04), (.098, -.065, 1.475, .023, .03), (.128, -.045, 1.435, .023, .0), (.142, -.030, 1.395, .021, -.04),
                              (.140, -.004, 1.352, .019, -.10), (.122, .040, 1.305, .017, -.10), (.098, .072, 1.272, .016, -.06), (.055, .108, 1.256, .016, -.02)):
            swept(V(s * x, y, z), w, bend=b)
        # wisps on the nape
        lock([V(s * .070, .070, 1.272), V(s * .072, .080, 1.250), V(s * .076, .098, 1.236)], [.008, .006, .0002], .5)
        lock([V(s * .040, .086, 1.268), V(s * .038, .092, 1.244), V(s * .034, .088, 1.224)], [.009, .006, .0002], .5)

    # fringe: (u, v, half width) on the 5x face crop, combed from the whorl
    def F(pts, lift=.006, tuck=.007):
        k = len(pts) - 1
        lock([on_front(u, v, lift + (.004 if i else -.004), tuck * (i / k) ** 1.5) for i, (u, v, _) in enumerate(pts)], [w / 5 * M for *_, w in pts], .32, seg=4)
    F([(600, 200, 14), (615, 330, 60), (625, 440, 52), (612, 545, 30), (592, 628, .5)], .004)
    F([(598, 200, 14), (560, 330, 62), (530, 450, 54), (520, 555, 32), (511, 645, .5)], .009)
    F([(592, 200, 14), (490, 310, 60), (447, 430, 50), (418, 520, 30), (400, 604, .5)], .006)
    F([(596, 202, 10), (516, 330, 36), (490, 450, 30), (463, 535, 16), (446, 590, .5)], .003)
    F([(584, 200, 14), (440, 290, 62), (380, 400, 54), (350, 520, 34), (332, 618, .5)], .009, .012)
    F([(606, 202, 14), (672, 300, 44), (708, 400, 38), (752, 500, 28), (806, 610, .5)], .006, .012)
    F([(612, 202, 14), (720, 290, 54), (775, 400, 48), (800, 510, 32), (812, 625, .5)], .010, .016)
    # side locks framing the face: wide seen from the side
    hug = lambda x, y, z, h: on_shell(unit(V(x, y, z)), h)
    for s in (-1, 1):
        lock([hug(s * .010, -.088, 1.52, -.006), hug(s * .070, -.092, 1.48, .002), hug(s * .118, -.080, 1.435, .006), V(s * .143, -.056, 1.365), V(s * .143, -.044, 1.300), V(s * .130, -.046, 1.240), V(s * .104, -.062, 1.198), V(s * .079, -.080, 1.168)],
             [.006, .022, .031, .032, .031, .026, .015, .0003], .40)
        lock([hug(s * .020, -.095, 1.51, -.002), hug(s * .078, -.110, 1.46, .008), V(s * .114, -.110, 1.418), V(s * .124, -.096, 1.360), V(s * .118, -.092, 1.312), V(s * .092, -.106, 1.276)], [.005, .016, .021, .018, .011, .0003], .42)
        lock([V(s * .120, -.040, 1.455), V(s * .146, -.018, 1.395), V(s * .149, -.012, 1.320), V(s * .141, -.022, 1.255), V(s * .132, -.030, 1.196)], [.008, .018, .020, .013, .0003], .42)
    lock([V(-.128, -.050, 1.440), V(-.146, -.034, 1.400), V(-.156, -.036, 1.374), V(-.176, -.044, 1.372)], [.010, .014, .009, .0003], .5)
    lock([V(.136, -.030, 1.300), V(.146, -.018, 1.254), V(.156, -.012, 1.222), V(.178, -.012, 1.216)], [.010, .012, .008, .0003], .5)

    # ponytail
    d = V(0, .55, .62).normalized()
    s1 = V(1, 0, 0)
    s2 = d.cross(s1)
    ring = [TIE + d * .010 + (s1 * math.cos(k * math.pi / 10) + s2 * math.sin(k * math.pi / 10)) * .031 for k in range(20)]
    tube(ring, .0125, 'tie', HEAD, closed=True, sides=10)
    line = [V(0, .136, 1.458), V(0, .160, 1.510), V(0, .200, 1.528), V(0, .234, 1.482), V(0, .238, 1.390), V(0, .222, 1.300), V(0, .224, 1.215), V(0, .250, 1.135)]
    axis = spline(line, n=6)
    core = lambda p: min(axis, key=lambda a: (a - p).length)

    def tail(ox, oy, w, end, flick=(0, 0, 0), th=.72):
        """One clump of the tail: offset from the centre line, half width, how far down it goes."""
        k = len(line)
        pts, ws = [], []
        for i, p in enumerate(line):
            t = i / (k - 1)
            if t > end + .06:
                break
            spread = (.35, .85, 1.0, 1.05, 1.1, 1.0, .72, .30)[i]
            a, b = line[max(0, i - 1)], line[min(k - 1, i + 1)]
            out = V(1, 0, 0).cross((b - a).normalized())
            pts.append(p + V(ox * spread, 0, 0) + out * oy * spread)
            ws.append(w * (.6, .95, 1.1, 1.15, 1.18, 1.05, .80, .42)[i])
        pts[-1] = pts[-1] + V(*flick)
        ws[-1] = .0004
        if len(ws) > 3:
            ws[-2] *= .92
        lock(pts, ws, th, seg=4, tail=True, core=lambda p: core(p) - V(0, 0, 0))
    for ox, oy, w, end, fl in ((.004, .028, .030, 1, (.004, .004, -.014)), (.033, .012, .032, 1, (.004, -.004, .024)), (-.031, .014, .032, 1, (-.022, .012, .034)),
                               (.016, -.026, .036, .86, (.012, -.012, -.030)), (-.018, -.026, .036, 1, (.006, -.016, .040)), (-.044, -.006, .024, .86, (-.026, .040, .010))):
        tail(ox, oy, w, end, fl)
    # leaves tucked beside the tie, on her right
    for base, tip, w in ((V(-.088, .108, 1.476), V(-.156, .172, 1.604), .026), (V(-.090, .112, 1.468), V(-.190, .184, 1.512), .019)):
        ax = tip - base
        L = ax.length
        ax.normalize()
        n_ = (V(-.35, -1, .15) - ax * V(-.35, -1, .15).dot(ax)).normalized()
        sd = ax.cross(n_)
        rows = []
        for i in range(12):
            t = i / 11
            hw = w * (math.sin(math.pi * clamp(t) ** .72) ** .85 + .06 * (1 - t))
            c = base + ax * L * t + n_ * .012 * math.sin(math.pi * t)
            rows.append([c + sd * hw * u - n_ * .010 * abs(u) ** 1.5 + n_ * (.0022 if u == 0 else 0) for u in (-1, -.6, -.2, 0, .2, .6, 1)])
        grid(rows, lambda i, j: 'leaf_dark' if i < 3 else 'leaf_mid' if i < 6 or (j in (2, 3) and i < 9) else 'leaf', HEAD, thick=.0035, inner='leaf_mid', smooth=40)
    ellipsoid(V(-.086, .108, 1.470), (V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)), (.010, .010, .010), 'tie', HEAD, 10, 8)


# ------------------------------------------------------------------ torso
TORSO = [(1.200, .056, .044, .056), (1.178, .086, .058, .074), (1.150, .118, .078, .090), (1.115, .134, .098, .099), (1.07, .139, .114, .103), (1.02, .139, .121, .101), (.965, .135, .119, .095),
         (.91, .131, .113, .089), (.86, .130, .111, .086), (.81, .137, .114, .090), (.77, .147, .118, .097), (.70, .160, .118, .106), (.63, .172, .116, .112)]
FOLDS = lambda az, z: .014 * max(0, 1 - abs(z - .885) / .055) * math.sin(z * 190 + 1.4 * math.sin(3 * math.radians(az)))
TS = surface(TORSO, 2.5, FOLDS)


def ring_(S, z, off=0, n=48):
    return [S(360 * j / n, z, off) for j in range(n)]


def cage(S, zs, off=0):
    p = grid([ring_(S, z, off) for z in zs], 'green', HEAD, closed=True, caps=True)
    parts.pop()
    return bvh(p)


def build_torso():
    zs = [lerp(1.150, .752, i / 26) for i in range(27)]
    grid([ring_(TS, z, 0, 36) for z in zs], 'green', TORSO_W, closed=True, caps=True, smooth=80)
    f = front_view(cage(TS, zs))
    # shirt showing in the V, light facing and the placket
    plate(f, [(768, 236), (864, 236), (864, 290), (816, 372), (768, 290)], 'cream', TORSO_W, h=.003, step=16)
    tube([f(816, v, .0032) for v in range(260, 366, 16)], .0013, 'cream_dark', TORSO_W, sides=5)
    for s in (-1, 1):
        g = lambda u: 816 + s * (u - 816)
        plate(f, [(g(862), 236), (g(882), 236), (g(882), 290), (g(824), 402), (g(816), 402), (g(816), 372), (g(862), 286)], 'trim', TORSO_W, h=.0055, bevel=2, step=16)
        plate(f, [(g(820), 398), (g(838), 398), (g(838), 720), (g(820), 720)], 'trim', TORSO_W, h=.004, bevel=2, step=20)
        for line in ([(976, 300), (966, 420), (972, 560), (968, 700)],):  # princess seams
            tube(spline([f(g(u), v, .0004) for u, v in line], n=5), .0014, 'seam', TORSO_W, sides=5)
    # the back seam
    b = View(f.bvh, lambda u, v: V(bx(u), 0, Z(v)), (0, -1, 0))
    tube([b(1120, v, .0004) for v in range(290, 350, 6)], .0014, 'seam', TORSO_W, sides=5)


def build_collar():
    # standing collar, open at the throat
    cols = [-1, -.95] + [lerp(-.95, .95, i / 28) for i in range(1, 28)] + [.95, 1]
    rows = []
    for t in (0, .3, .6, .84, .92, 1):
        row = []
        for c in cols:
            a = abs(c)
            an = math.radians(c * lerp(174, 140, t))
            r = lerp(.062, .067, t)
            z = lerp(lerp(1.140, 1.112, a ** 3), lerp(1.232, 1.205, a ** 4), t)
            row.append(V(math.sin(an) * (r + .012 * t * a ** 6), .010 + math.cos(an) * lerp(.066, .070, t) * (1 if a < .5 else lerp(1, 1.08, (a - .5) * 2)), z))
        rows.append(row)
    n = len(cols) - 1
    W = lambda p: {B('Spine2'): .5, B('Neck'): .5}
    grid(rows, lambda i, j: 'trim' if i >= 3 or j in (0, n - 1) else 'green', W, thick=.007, inner='green_dark', smooth=50)


CAPE = [(1.200, .070, .070, .072), (1.175, .116, .092, .094), (1.150, .160, .108, .110), (1.120, .202, .120, .120), (1.085, .238, .129, .128), (1.045, .264, .135, .134), (1.00, .282, .138, .140), (.94, .294, .140, .146)]
CS = surface(CAPE, 2.25, lambda az, z: .045 * clamp((1.13 - z) / .16) * math.sin(math.radians(az) * 9 + .6) * (1 - .4 * math.cos(math.radians(2 * az))))


def neckline(az):
    """Height of the hood's roll round the neck: low at the clasp, high behind."""
    back = (1 - math.cos(math.radians(az))) / 2
    return lerp(1.110, 1.176, clamp(back * 2.2) ** .5) - .008 * clamp((back - .6) / .4)


def build_cape():
    half = [(0, 1.012), (.020, 1.054), (.089, .985), (.107, 1.050), (.2125, 1.004), (.235, 1.062), (.425, 1.018), (.455, 1.054), (.590, .996), (.615, 1.044), (.735, .980), (.760, 1.034), (.870, .966), (.895, 1.020), (1, .946)]
    keys = half + [(2 - c, z) for c, z in half[-2::-1]]

    def az(c, t):
        a0 = lerp(2.5, 12.5, t ** .8)
        return lerp(a0, 360 - a0, c / 2)
    drape(CS, leaf_hem(keys, 4), lambda c: neckline(az(c, 0)) + .004, az, 'green', CAPE_W, rows=8, band=.0085)
    # hood lying on the shoulders: a rolled ring, thin at the clasp and deep behind
    n, m, rows = 44, 18, []
    for i in range(m):
        a = 2 * math.pi * i / m
        row = []
        for j in range(n):
            t = 2 * math.pi * j / n
            c, s = math.cos(t), math.sin(t)
            back = clamp((1 - c) / 2)
            side = abs(s)
            rr = lerp(.019, .040, clamp(back * 2) ** .55) + .006 * back
            fold_ = 1 - .17 * math.exp(-(((a - 1.0 - .5 * back) + math.pi) % (2 * math.pi) - math.pi) ** 2 / .05) * clamp(back * 3) - .13 * math.exp(-(((a - 5.6 + .4 * back) + math.pi) % (2 * math.pi) - math.pi) ** 2 / .04)
            out, up = math.cos(a) * rr * fold_, math.sin(a) * rr * fold_ * lerp(1.0, .85, side)
            w, f, b = .122, .108, .094
            cz = neckline(math.degrees(t))
            x = (w + out) * s
            y = .008 - ((f if c > 0 else b) + out) * c
            if a > math.pi:  # the empty hood hangs down to a point at the back
                hang = clamp((back - .45) / .55) ** 1.3 * (1 - .75 * side ** 1.5)
                up *= 1 + 2.3 * hang
                y += .026 * hang * abs(math.sin(a)) ** .6
            row.append(V(x, y, cz + up))
        rows.append(row)
    W = lambda p: top4({**{k: v * .8 for k, v in CAPE_W(p).items()}, B('Neck'): .2})
    grid(rows, lambda i, j: 'green_dark' if 7 <= i <= 13 else 'green', W, closed=True, ring=True, smooth=80)
    # clasp
    c = V(0, -.128, Z(body_(0, 240)[1]))
    ax = (V(1, 0, 0), V(0, .16, 1).normalized(), V(0, -1, .16).normalized())
    ellipsoid(c, ax, (.0215, .0215, .007), 'gold_dark', TORSO_W, 18, 6)
    tube([c + ax[2] * .005 + (ax[0] * math.cos(k * math.pi / 12) + ax[1] * math.sin(k * math.pi / 12)) * .0185 for k in range(24)], .0036, 'gold', TORSO_W, closed=True, sides=8)
    ellipsoid(c + ax[2] * .004, ax, (.0135, .0135, .0085), 'gold', TORSO_W, 14, 7)


# ------------------------------------------------------------------ belts, pouch, quiver
SKIRT = [(.84, .134, .116, .092), (.80, .146, .122, .101), (.74, .166, .128, .118), (.66, .200, .134, .138), (.58, .230, .139, .154), (.50, .254, .143, .166)]
SS = surface(SKIRT, 2.4, lambda az, z: .035 * clamp((.76 - z) / .22) * math.sin(math.radians(az) * 8 + 1.0))


def build_belts():
    f = front_view(cage(TS, [lerp(1.20, .66, i / 40) for i in range(41)]))
    # baldric: right shoulder, buckle, left ribs, up the back
    surf = f.bvh
    strap([V(-.082, -.09, 1.125), V(-.045, -.13, 1.062), V(.012, -.13, 1.006), V(.062, -.125, .960), V(.110, -.090, .925), V(.142, -.01, .905), V(.120, .070, .935), V(.040, .105, 1.00), V(-.040, .105, 1.075), V(-.075, .09, 1.12)],
          .030, surf, 'leather', TORSO_W, h=.010, thick=.007, closed=False, edge='leather_dark')
    buckle(f, [(856, 446), (884, 474), (846, 526), (818, 498)], .0036, TORSO_W, .0205)
    plate(f, [(834, 470), (868, 500), (862, 508), (828, 478)], 'gold', TORSO_W, h=.021, base_h=.01, bevel=1.5, step=12)
    plate(f, [(910, 504), (928, 520), (892, 558), (874, 540)], 'leather_light', TORSO_W, h=.0195, base_h=.006, bevel=3, step=12)
    # waist belt with a big buckle, tip and keeper
    ax = (0, 0)
    at = lambda a, z, k=1.1: V(math.sin(math.radians(a)) * .15 * k, -math.cos(math.radians(a)) * .12 * k, z)
    strap([at(a, .838) for a in range(0, 360, 24)], .052, surf, 'leather', TORSO_W, h=.012, thick=.009, axis=ax, edge='leather_dark')
    plate(f, [(806, 704), (984, 704), (1014, 738), (984, 772), (806, 772)], 'leather_light', TORSO_W, h=.0175, base_h=.004, bevel=4, step=22)
    buckle(f, [(750, 700), (852, 700), (852, 798), (750, 798)], .0052, TORSO_W, .021)
    plate(f, [(752, 742), (790, 742), (790, 754), (752, 754)], 'gold', TORSO_W, h=.025, base_h=.012, bevel=2, step=14)
    plate(f, [(890, 698), (916, 698), (916, 790), (890, 790)], 'leather', TORSO_W, h=.021, base_h=.004, bevel=4, step=16)
    for u, h in ((694, .0135), (856, .0185), (946, .0185)):
        rivet(f(u, 742, h), (0, -1, 0), .0030, TORSO_W, 'hole')
    # two hip belts crossing under the buckle
    hips = cage(SS, [lerp(.84, .56, i / 24) for i in range(25)], .009)
    for s in (-1, 1):
        strap([V(math.sin(math.radians(a)) * .19, -math.cos(math.radians(a)) * .15, .779 - .022 * abs(math.sin(math.radians(a))) - s * .010 * math.sin(math.radians(a))) for a in range(0, 360, 24)],
              .029, hips, 'leather', SKIRT_W, h=.007 + .0025 * s, thick=.007, axis=ax, edge='leather_dark')

    # pouch on her left hip
    a = math.radians(58)
    n = V(math.sin(a), -math.cos(a), .10).normalized()
    c = V(.170, -.062, .772)
    up = V(-.10, 0, 1)
    up = (up - n * up.dot(n)).normalized()
    r = up.cross(n)
    r = r if r.x > 0 else -r
    W = lambda p: {B('Hips'): .85, B('LeftUpLeg'): .15}
    T = lambda u, v, h: c + r * u + up * v + n * h
    rounded = lambda w, h, k: [(sx * (w - k + k * math.cos(t)), sz * (h - k + k * math.sin(t))) for sx, sz, ts in ((1, 1, (0, .5, 1)), (-1, 1, (1, .5, 0)), (-1, -1, (0, .5, 1)), (1, -1, (1, .5, 0))) for t in [q * math.pi / 2 for q in ts]]
    solid([(u * (1 + .06 * (v < 0)), v) for u, v in rounded(.043, .056, .016)], .040, T, 'leather', W, .010)
    flap = [(-.046, .054), (.046, .054), (.047, .006), (.034, -.012), (0, -.022), (-.034, -.012), (-.047, .006)]
    solid(flap, .0475, T, 'leather_light', W, .005)
    solid([(u * .82, lerp(.016, v, .82)) for u, v in flap], .0500, T, 'leather', W, .003)
    solid([(-.008, .004), (.008, .004), (.008, -.034), (0, -.040), (-.008, -.034)], .0530, T, 'leather_dark', W, .002)
    rivet(T(0, -.012, .0535), n, .0055, W)


def build_quiver():
    W = {B('Spine2'): .75, B('Spine1'): .25}
    top, bot = V(-.104, .190, 1.070), V(.052, .147, .790)
    ax = (top - bot)
    L = ax.length
    ax.normalize()
    u = ax.cross(V(0, 1, 0)).normalized()
    v = ax.cross(u)
    circ = lambda t, r, n=20, k=1.0: [bot + ax * L * t + (u * math.cos(2 * math.pi * j / n) + v * math.sin(2 * math.pi * j / n) * k) * r for j in range(n)]
    grid([circ(t, r) for t, r in ((0, .020), (.004, .033), (.02, .037), (.3, .040), (.6, .043), (.93, .046), (.96, .0465))], 'leather', W, closed=True, caps=True, smooth=50)
    band = lambda t0, t1, r, mat: grid([circ(t0, r - .004), circ(t0 + .004, r), circ(t1 - .004, r), circ(t1, r - .004)], mat, W, closed=True, smooth=40)
    band(.03, .085, .0410, 'leather_light')
    band(.84, 1.0, .0510, 'leather_light')
    tube(circ(1.0, .0475), .0042, 'leather_dark', W, closed=True, sides=8)
    tube(circ(.84, .0500), .0026, 'leather_dark', W, closed=True, sides=6)
    grid([circ(.99, .046), circ(.985, .001)], 'hole', W, closed=True)
    # stitched seam and a pointed flap on the outside
    tube([bot + ax * L * t + v * -1 * lerp(.0385, .0462, t) * (1 if v.y < 0 else -1) for t in (.1, .3, .5, .7, .82)], .0016, 'stitch', W, sides=5)
    o = -v if v.y < 0 else v
    P = lambda a, b, h: bot + ax * (L * .84 - b) + (u * math.sin(a / .046) + o * math.cos(a / .046)) * (.0455 + h)
    solid([(-.034, -.004), (.034, -.004), (.028, .020), (.008, .026), (0, .044), (-.008, .026), (-.028, .020)], .005, P, 'leather_light', W, .002)
    # arrows
    for k, (a, b, h, tw) in enumerate(((-.016, .004, .110, .2), (.015, -.010, .125, 1.1), (.004, .018, .096, 2.0), (-.004, -.020, .118, .7))):
        p = bot + ax * L * .9 + u * a + v * b
        d = (ax + u * a * 2.4 + v * b * 2.4).normalized()
        e = p + d * h
        tube([p, e], .0036, 'shaft', W, sides=6)
        x1 = d.cross(V(0, 1, 0)).normalized()
        x2 = d.cross(x1)
        for q in range(3):
            an = tw + q * 2 * math.pi / 3
            o_ = x1 * math.cos(an) + x2 * math.sin(an)
            s_ = d.cross(o_) * .0011
            base = [e - d * .064 + o_ * .002, e - d * .056 + o_ * .017, e - d * .008 + o_ * .019, e - d * .001 + o_ * .012, e - d * .004 + o_ * .002]
            vs = [w + s_ for w in base] + [w - s_ for w in base]
            nn = len(base)
            add(vs, [tuple(range(nn)), tuple(range(2 * nn - 1, nn - 1, -1))] + [(i, (i + 1) % nn, nn + (i + 1) % nn, nn + i) for i in range(nn)], 'feather' if q else 'feather_dark', W, smooth=20)


# ------------------------------------------------------------------ tunic skirt
def leaf_mark(S, az, z, tilt, size, off, w):
    """Small embroidered leaf."""
    ca, sa = math.cos(tilt), math.sin(tilt)
    pts = [(0, -1), (.30, -.45), (.34, .05), (.18, .6), (0, 1), (-.18, .6), (-.34, .05), (-.30, -.45)]

    def to3(x, y, h):
        a = az + math.degrees((x * ca - y * sa) * size / .19)
        return S(a, z + (x * sa + y * ca) * size, off + h)
    solid(pts, .0024, to3, 'trim', w, .06)


def build_skirt():
    # inner front panels, split at the centre
    for s in (-1, 1):
        hem = [(i / 6, lerp(.612, .650, i / 6)) for i in range(7)]
        az = lambda c, t: s * lerp(lerp(.6, 13, t ** 1.2), 46, c)
        drape(SS, hem, lambda c: .826, az, 'green', SKIRT_W, off=-.004, rows=6, band=.0105, edges=(True, False))
        leaf_mark(SS, s * 20.5, .640, s * -.30, .017, -.0025, SKIRT_W)
    # long outer skirt with leaf points
    half = [(0, .535), (.155, .628), (.285, .558), (.32, .620), (.50, .536), (.535, .614), (.70, .520), (.73, .604), (.862, .510), (.892, .594), (1, .494)]
    keys = half + [(2 - c, z) for c, z in half[-2::-1]]
    a0 = lambda t: lerp(33, 30, t)
    az = lambda c, t: lerp(a0(t), 360 - a0(t), c / 2)
    drape(SS, leaf_hem(keys, 5), lambda c: .826, az, 'green', SKIRT_W, off=.005, rows=7, band=.0125)
    for s in (-1, 1):
        leaf_mark(SS, s * 43, .592, s * -.55, .024, .0065, SKIRT_W)


# ------------------------------------------------------------------ arms
def arm_ring(s, n, t, off, k=22, flare=0):
    """Ring round the upper arm; t = 0 shoulder, 1 elbow."""
    a, b = joint(n + 'Arm'), joint(n + 'ForeArm')
    ax = (b - a).normalized()
    u = V(s, 0, 0)
    u = (u - ax * u.dot(ax)).normalized()
    v = ax.cross(u)
    c = a.lerp(b, t)
    return [c + (u * math.cos(2 * math.pi * j / k) + v * math.sin(2 * math.pi * j / k)) * off - ax * flare * math.cos(2 * math.pi * j / k) for j in range(k)]


def shell_plate(T, E, D, mat, weights, s, cy, n=12, power=.8, thick=.006, inner='leather_dark', **kw):
    """Armour shell: T = outer silhouette (x, z), E = its front/back edge (x, z), D = half depth per row."""
    rows = []
    for (tx, tz), (ex, ez), d in zip(T, E, D):
        row = []
        for j in range(n + 1):
            b = -1 if j == 0 else 1 if j == n else lerp(-.94, .94, (j - 1) / (n - 2))
            c = max(0, math.cos(b * math.pi / 2)) ** power
            row.append(V(s * lerp(ex, tx, c), cy - s * d * math.sin(b * math.pi / 2), lerp(ez, tz, c)))
        rows.append(row)
    return bvh(grid(rows, mat, weights, thick=thick, inner=inner, **kw))


def build_arms():
    # puffed shirt sleeve between the tunic cuff and the bracer
    for s, n in SIDES:
        a, b, c = joint(n + 'Arm'), joint(n + 'ForeArm'), joint(n + 'Hand')
        path = [(a.lerp(b, t), r) for t, r in ((.50, .046), (.60, .053), (.72, .056), (.84, .0565), (.94, .055))] + [(b.lerp(c, t), r) for t, r in ((.03, .0555), (.11, .055), (.18, .050), (.24, .042))]
        rows = []
        for i, (o, r) in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)][0] - path[max(0, i - 1)][0]).normalized()
            u = V(s, 0, 0)
            u = (u - d * u.dot(d)).normalized()
            v = d.cross(u)
            rows.append([o + (u * math.cos(q) + v * math.sin(q)) * r * (1 + .045 * math.sin(i * 2.3 + 1.7 * math.sin(q + .5))) for q in [2 * math.pi * k / 20 for k in range(20)]])
        grid(rows, 'cream', sampler('Cloth', 'Gloves'), closed=True, smooth=80)
    # gloves end at the knuckles; separate fingers below
    near_arm = sampler('Cloth', 'Gloves')
    src = SOURCE['Gloves']
    bm = bmesh.new()
    vs = {i: bm.verts.new(p) for i, (p, _) in enumerate(src) if p.z > .5}
    for f in SOURCE_FACES['Gloves']:
        if all(i in vs for i in f):
            try:
                bm.faces.new([vs[i] for i in f])
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, .7185), plane_no=(0, 0, 1), clear_inner=True)
    for s, n in SIDES:  # cut the glove square inside the bracer
        el, wr = joint(n + 'ForeArm'), joint(n + 'Hand')
        bad = [q for q in bm.verts if q.co.x * s > 0 and (q.co - el.lerp(wr, .20)).dot(wr - el) < 0]
        bmesh.ops.delete(bm, geom=bad, context='VERTS')
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.verts.index_update()
    g = add([q.co.copy() for q in bm.verts], [tuple(q.index for q in f.verts) for f in bm.faces], 'glove', near_arm, smooth=80, recalc=False, weld=True)
    bm.free()
    lighten(g, .62, near_arm)
    glove = bvh(g)
    for s, n in SIDES:
        up, fore = {B(n + 'Arm'): 1}, {B(n + 'ForeArm'): 1}
        SW = lambda p: top4({B(n + 'Shoulder'): .5 * (1 - clamp((abs(p.x) - .13) / .07)), B(n + 'Arm'): .5 + .5 * clamp((abs(p.x) - .13) / .07)})
        # short sleeve with a banded cuff
        prof = [(.16, .030), (.22, .042), (.30, .047), (.45, .054), (.58, .061), (.60, .0625), (.735, .066), (.75, .0635)]
        grid([arm_ring(s, n, t, r, flare=.010 * clamp(t)) for t, r in prof], lambda i, j: 'trim' if i in (5, 6) else 'green_dark', SW, closed=True, thick=.006, inner='green_in', smooth=60)
        # bracer: a shaped plate over a wrapped cuff with two straps
        el, wr = joint(n + 'ForeArm'), joint(n + 'Hand')
        d = (wr - el).normalized()
        e1 = d.cross(V(0, 1, 0)).normalized()
        e2 = d.cross(e1)
        ring = lambda t, r, k=18: [el.lerp(wr, t) + (e1 * math.cos(2 * math.pi * j / k) + e2 * math.sin(2 * math.pi * j / k)) * r for j in range(k)]
        cuffp = []
        for t, h in ((.10, .003), (.13, .006), (.20, .006), (.23, .004), (.5, .004), (.80, .004), (.83, .006), (.92, .006), (.95, .002)):
            row = []
            c = el.lerp(wr, t)
            dirs = [(p - c).normalized() for p in ring(t, .075)]
            rad = [(glove.ray_cast(c + k * .075, -k)[0] or c + k * .04) for k in dirs]
            rad = [max((q - c).length, lerp(.050, .036, t)) for q in rad]
            for _ in range(4):
                rad = [max(q, (rad[i - 1] + q + rad[(i + 1) % len(rad)]) / 3) for i, q in enumerate(rad)]
            rad = [lerp(q, sum(rad) / len(rad), .8 * (1 - clamp((t - .1) / .3))) for q in rad]
            row = [c + k * (min(q, lerp(.060, .046, t)) + h) for k, q in zip(dirs, rad)]
            cuffp.append(row)
        cuff = grid(cuffp, lambda i, j: 'leather_dark' if i in (0, 1, 2, 5, 6, 7) else 'glove', fore, closed=True, smooth=50)
        for t in (.36, .66):
            strap([el.lerp(wr, t) + (e1 * math.cos(k * math.pi / 4) + e2 * math.sin(k * math.pi / 4)) * .07 for k in range(8)], .017, bvh(cuff), 'leather', fore, h=.0032, thick=.005, core=el.lerp(wr, t), edge='leather_dark')
        T = [(.322, .952), (.331, .940), (.343, .915), (.355, .888), (.366, .860), (.378, .832), (.390, .808), (.398, .796)]
        E = [(.284, .928), (.283, .916), (.294, .892), (.307, .866), (.320, .840), (.334, .815), (.348, .794), (.356, .784)]
        D = [.043, .050, .051, .049, .046, .043, .041, .039]
        b = shell_plate(T, E, D, lambda i, j: 'leather_light' if j in (0, 11) or i in (0, 6) else 'leather', fore, s, .010, smooth=35)
        o = V(s * .362, .010, .872)
        right, upv = V(0, -s, 0), V(-s * .40, 0, .916).normalized()
        ray = right.cross(upv).normalized()
        ray = ray if ray.x * s < 0 else -ray
        v = View(b, lambda a, c: o + right * a / 1000 - upv * c / 1000, ray)
        for a_, c_ in ((30, -46), (-30, -46), (24, 44), (-24, 44)):
            rivet(v(a_, c_, .001), -ray, .0045, fore, 'gold_dark')
        for sg in (-1, 1):  # tooled scrolls
            tube(spline([v(sg * x, y, .0006) for x, y in ((4, -58), (15, -40), (13, -12), (5, 14), (9, 36), (3, 52))], n=4), .0015, 'leather_light', fore, sides=5)
        for sg, t in ((1, .36), (1, .66), (-1, .36), (-1, .66)):
            c = el.lerp(wr, t)
            dr = (V(-s * .55, sg * -1, 0) - d * V(-s * .55, sg * -1, 0).dot(d)).normalized()
            hit = bvh(cuff).ray_cast(c + dr * .1, -dr)[0]
            if hit:
                rivet(hit + dr * .0055, dr, .0042, fore)
        # fingers
        bone = lambda k: joint(n + 'Hand' + k)
        for finger, r in (('Index', .0116), ('Middle', .0121), ('Ring', .0116), ('Pinky', .0102), ('Thumb', .0126)):
            pts = [bone(finger + str(i)) for i in (1, 2, 3, 4)]
            path = spline([pts[0].lerp(pts[1], .5), pts[1], pts[2], pts[3], pts[3] + (pts[3] - pts[2]).normalized() * .004], n=3)
            k = len(path)
            rad = [r * (1 if i < k - 5 else (.99, .95, .86, .68, .30)[i - k + 5]) for i in range(k)]
            names = [B(f'{n}Hand{finger}{i}') for i in (1, 2, 3)]
            tube(path, rad, 'skin', lambda p: {names[0 if p.z > pts[1].z else 1 if p.z > pts[2].z else 2]: 1}, sides=8)
            a_ = path[1]
            dd = (path[2] - path[0]).normalized()
            x1 = dd.cross(V(0, 1, 0)).normalized()
            x2 = dd.cross(x1)
            tube([a_ + (x1 * math.cos(q * math.pi / 4) + x2 * math.sin(q * math.pi / 4)) * r * 1.02 for q in range(8)], .0026, 'glove', {names[0]: 1}, closed=True, sides=5)


# ------------------------------------------------------------------ legs
def build_legs(boots=True):
    def slim(p):
        s = 1 if p.x > 0 else -1
        k = lerp(.80, .92, clamp((p.z - .50) / .12))
        cx = lerp(.127, .095, clamp((p.z - .36) / .30))
        q = V(s * cx + (p.x - s * cx) * k, .004 + (p.y - .004) * lerp(.86, .95, clamp((p.z - .50) / .12)), p.z)
        return V(q.x if q.x * s > .001 else p.x, q.y, p.z)

    def boot(p):
        s, k = (1 if p.x > 0 else -1), lerp(1, .88, clamp((p.z - .06) / .10))
        return V(s * .1325 + (p.x - s * .1325) * k, .012 + (p.y - .012) * k, p.z)
    t = cut('Trousers', lambda p: True, 'trousers', move=slim)
    l = cut('Leather', lambda p: p.z < .5, lambda c: 'sole' if c.z < .022 else 'leather', planes=[((0, 0, .022), (0, 0, 1))], move=boot, smooth=70)
    for s, n in SIDES:
        foot = [p for p, _ in SOURCE['Gloves'] if p.z < .1 and p.x * s > 0]
        c = sum(foot, Vector()) / len(foot)
        rim = []
        for j in range(28):
            d = V(math.sin(2 * math.pi * j / 28) * .5, -math.cos(2 * math.pi * j / 28), 0).normalized()
            rim.append(max(foot, key=lambda p: (p - c).dot(d)))
        rim = [p for i, p in enumerate(rim) if (p - rim[i - 1]).to_2d().length > .002]
        lay = lambda z, k: [V(c.x + (p.x - c.x) * k, c.y + (p.y - c.y) * k, z) for p in rim]
        grid([lay(.0005, .97), lay(.004, 1), lay(.022, 1), lay(.026, .96)], 'sole', sampler('Gloves'), closed=True, caps=True, smooth=50)
    lighten(t, .6, sampler('Trousers'))
    lighten(l, .62, sampler('Leather'), lambda c: 'sole' if c.z < .022 else 'leather')
    leg, near = bvh(t, l), sampler('Trousers', 'Leather')
    for s, n in SIDES:
        shin = {B(n + 'Leg'): 1}
        cx, cy = s * .130, .008
        # turned-down cuff, notched at the front
        cols = [0, .03] + [lerp(.03, .97, i / 22) for i in range(1, 22)] + [.97, 1]
        for layer, (z0, z1, w0, w1, d0, d1) in enumerate(((.346, .252, .065, .073, .078, .088),)):
            rows = []
            for v in (0, .06, .3, .6, .82, .90, 1):
                row = []
                for c in cols:
                    e = abs(2 * c - 1)
                    a = math.radians(lerp(lerp(4, 24, v ** 1.2), 360 - lerp(4, 24, v ** 1.2), c))
                    z = lerp(z0, lerp(z1, z1 - .022, e ** 6), v)
                    puff = .006 * math.sin(math.pi * v)
                    row.append(V(cx + math.sin(a) * (lerp(w0, w1, v) + puff), cy - math.cos(a) * (lerp(d0, d1, v) + puff), z))
                rows.append(row)
            k = len(cols) - 2
            grid(rows, lambda i, j: 'leather_dark' if i >= 5 or j in (0, k) else 'leather_light', shin, thick=.007, inner='leather_dark', smooth=50)
        # ankle strap with a side buckle, instep and heel seams
        def ankle(a, z, h):
            d = V(math.sin(a) * s, -math.cos(a), 0)
            o = V(s * .136, .012, z)
            hit = leg.ray_cast(o + d * .16, -d)[0] or o + d * .05
            return hit + d * h
        zc = lambda a: .104 + .010 * math.cos(a)
        grid([[ankle(2 * math.pi * k / 24, zc(2 * math.pi * k / 24) + dz, h) for k in range(24)] for dz, h in ((-.0125, -.002), (-.0125, .004), (-.010, .006), (.010, .006), (.0125, .004), (.0125, -.002))],
             lambda i, j: 'leather' if i == 2 else 'leather_dark', near, closed=True, smooth=45)
        fv = View(leg, lambda a, c: V(s * a, 0, c), (0, 1, 0))
        tube(spline([fv(.1325 + (.004 if z > .15 else .008), z, .0004) for z in (.245, .20, .16, .125)], n=4), .0015, 'stitch', near, sides=5)
        ov = View(leg, lambda a, c: V(0, a, c), (-s, 0, 0))
        tube(spline([ov(y, z, .0004) for y, z in ((-.050, .044), (-.020, .050), (.006, .064), (.018, .100), (.016, .150), (.014, .220))], n=3), .0015, 'stitch', near, sides=5)
        q = [Vector(k) for k in ((.62, -.016), (1.02, -.016), (1.02, .016), (.62, .016))]
        side = lambda p, h: ankle(p.x, zc(p.x) + p.y, h)
        tube([side(q[i].lerp(q[(i + 1) % 4], k), .0085) for i in range(4) for k in (.15, .5, .85)], .0032, 'gold', near, closed=True, sides=7)
        tube([side(Vector((a, 0)), .0095) for a in (.80, .90, 1.0)], .0024, 'gold', near, sides=6)
        # trouser creases
        for line in ([(.092, .60), (.108, .52), (.118, .44), (.122, .37)],):
            tube(spline([fv(a, c, .0002) for a, c in line], n=5), .0013, 'seam', near, sides=5)


# ------------------------------------------------------------------ export: painted materials + tinted contact shading
def finish(name, out):
    names = list(atlas.COLORS)

    def swatch(n):
        i = names.index(n)
        return (i % 16 + .5) * SWATCH / SIZE, 1 - (FACE + (i // 16 + .5) * SWATCH) / SIZE

    def painted(n, co, front):
        k = atlas.TEXTURED.index(n)
        u = clamp(.5 + co.x / .92 * (1 if front else -1), .01, .99)
        v = clamp((1.22 - co.z) / 1.22 * 2 % 1, .01, .99) if n in ('leather', 'trousers') else clamp((1.24 - co.z) / .76, .01, .99)
        return (k + u) * atlas.TEX / SIZE, 1 - (atlas.TEX_Y + v * atlas.TEX) / SIZE
    meshes, budget = [], []
    for pi, p in enumerate(parts):
        bm = bmesh.new()
        vl, fl = bm.verts.layers.int.new('src'), bm.faces.layers.int.new('src')
        vs = []
        for i, c in enumerate(p['v']):
            q = bm.verts.new(c)
            q[vl] = i
            vs.append(q)
        for i, f in enumerate(p['f']):
            f = tuple(dict.fromkeys(f))
            if len(f) > 2:
                try:
                    bm.faces.new([vs[k] for k in f])[fl] = i
                except ValueError:
                    pass
        if p['weld']:
            bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
        if p['recalc']:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-6)
        bm.normal_update()
        uvl = bm.loops.layers.uv.new('UVMap')
        for f in bm.faces:
            f.smooth = True
            m = p['m'][f[fl]]
            own = [p['vuv'][l.vert[vl]] for l in f.loops] if 'vuv' in p else [p['uv'](l.vert.co, f.normal) for l in f.loops] if p['uv'] else [None]
            zs = [l.vert.co.z for l in f.loops]
            wraps = m in ('leather', 'trousers') and max(zs) > .61 > min(zs)
            for k, l in enumerate(f.loops):
                l[uvl].uv = own[k] if all(own) else painted(m, l.vert.co, f.normal.y < 0) if m in atlas.TEXTURED and not wraps else swatch(m)
        budget.append((sum(len(f.verts) - 2 for f in bm.faces), p['m'][0]))
        me = bpy.data.meshes.new(f'p{pi}')
        src = [v[vl] for v in bm.verts]
        bm.to_mesh(me)
        bm.free()
        me.set_sharp_from_angle(angle=math.radians(p['smooth']))
        ob = bpy.data.objects.new(f'p{pi}', me)
        bpy.context.scene.collection.objects.link(ob)
        groups = {}
        for i, k in enumerate(src):
            for b, w in p['w'][k].items():
                if w > .004:
                    groups.setdefault(b, []).append((i, w))
        for b, lst in groups.items():
            assert b in arm.data.bones, b
            g = ob.vertex_groups.new(name=b)
            for i, w in lst:
                g.add([i], w, 'REPLACE')
        meshes.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    me = ob.data
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    dirs = []
    for i in range(32):
        z = 1 - (i + .5) / 32 * 2
        a, r = i * 2.399963, math.sqrt(1 - z * z)
        dirs.append(V(r * math.cos(a), r * math.sin(a), z))
    kind = {}
    for l, d in zip(me.loops, me.uv_layers[0].data):
        if d.uv[1] > 1 - FACE / SIZE:
            kind[l.vertex_index] = 'face' if d.uv[0] < FACE / SIZE else 'hair'
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for v in me.vertices:
        hit = tot = 0
        for d in dirs:
            k = d.dot(v.normal)
            if k > .1:
                tot += k
                h = tree.ray_cast(v.co + v.normal * .0015, d, .07)
                if h[0] is not None:
                    hit += k * (1 - h[3] / .07)
        t = kind.get(v.index)
        a = lerp(.82 if t == 'face' else .66 if t == 'hair' else .58, 1, clamp((1 - (hit / tot if tot else 0)) * 1.15))
        # occluded skin and hair go warm, cloth goes slightly cool
        col.data[v.index].color = (a ** .6, a, a ** 1.1, 1) if t else (a, a, a ** .94, 1)
    me.color_attributes.active_color = col
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex, mr = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage')
    tex.image, mr.image = bpy.data.images.load(os.path.abspath(TMP + '/ranger_color.png')), bpy.data.images.load(os.path.abspath(TMP + '/ranger_mr.png'))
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
    ob.modifiers.new('Armature', 'ARMATURE').object = arm
    print('BUDGET', sum(b for b, _ in budget), sorted(budget, reverse=True)[:8])
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(out), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False, export_influence_nb=4, export_yup=True, export_apply=False)


# ------------------------------------------------------------------ run
marks = []


def run(*builders):
    for b in builders:
        n = len(parts)
        b()
        marks.append((sum(len(f) - 2 for p in parts[n:] for f in p['f']), b.__name__))


run(lambda: build_head(traced=True, nose=.88), build_ears)
if STAGE >= 2:
    run(build_hair)
run(build_arms, build_legs, build_torso, build_skirt)
if STAGE >= 3:
    run(build_collar, build_cape, build_belts, build_quiver)
print('BUDGET', marks)
finish('Ranger', OUT)
