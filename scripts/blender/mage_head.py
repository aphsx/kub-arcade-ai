"""Lyra's head: face, long straight hair and witch hat. Traced in sheet px, see mage_common.py."""
from mage_common import *  # noqa: F403
import bmesh
import bpy
from mathutils.kdtree import KDTree
import mage_face as paint
import riftborn_head

rnd = random.Random(4)
HAIR = atlas.HAIR


# ------------------------------------------------------------------ face
def build_face():
    """The shared head with a finer skull: extra columns round the nose keep its bridge free of shading seams."""
    first = len(parts)
    riftborn_head.build_head()
    rings = [(.070, 1.2070, .046, 1.220, .012), (.0950, 1.2045, .024, 1.225, .024), (.1062, 1.2090, .006, 1.231, .0355), (.1125, 1.2175, -.010, 1.238, .0470),
             (.1168, 1.2280, -.025, 1.247, .0585), (.1204, 1.2385, -.040, 1.257, .0692), (.1240, 1.2495, -.055, 1.267, .0785),
             (.1270, 1.261, -.070, 1.277, .0858), (.1287, 1.273, -.082, 1.287, .0918), (.1290, 1.285, -.092, 1.297, .0970),
             (.1286, 1.297, -.099, 1.307, .1002), (.1284, 1.309, -.104, 1.318, .1026), (.1288, 1.321, -.107, 1.329, .1042),
             (.1300, 1.333, -.109, 1.340, .1052), (.1312, 1.345, -.110, 1.351, .1058), (.1318, 1.358, -.111, 1.362, .1060),
             (.1310, 1.374, -.111, 1.376, .1055), (.1270, 1.395, -.109, 1.395, .1035), (.1190, 1.417, -.103, 1.417, .098), (.1040, 1.440, -.092, 1.440, .088), (.0800, 1.461, -.072, 1.461, .071), (.0480, 1.476, -.045, 1.476, .046)]
    keys = [(i, *r) for i, r in enumerate(rings)]
    steps = []
    for i in range(len(rings) - 1):
        k = 3 if 5 <= i <= 9 else 1
        steps += [i + j / k for j in range(k)]
    # sideways position of each column: dense at the nose, coarse at the back
    half = [0, .0028, .0056, .0088, .0125, .017, .0225, .029]
    m = 17
    rows = []
    for i in steps + [len(rings) - 1]:
        f, zf, b, zb, w = interp(keys, i)
        chin = clamp((1.25 - zf) / .04)
        pw = lerp(2.4, 1.85, chin)
        mid = (f + b) / 2
        side = []
        for x in half:
            x = min(x, w * .3 * x / half[-1]) if w * .3 < half[-1] else x
            t = math.asin(clamp(x / w) ** (pw / 2))
            side.append(t)
        side += [lerp(side[-1], math.pi, ((j + 1) / m) ** .92) for j in range(m)]
        row = []
        for t in side + [-t for t in side[-2:0:-1]]:
            c, s = math.cos(t), math.sin(t)
            y, x = mid + (f - mid) * q_(c, pw), w * q_(s, pw)
            z = lerp(zb, zf, (y - b) / (f - b))
            if c > 0:
                g = lambda x0, z0, sx, sz: math.exp(-((abs(x) - x0) / sx) ** 2 - ((z - z0) / sz) ** 2)
                drop = math.exp(-((z - 1.2795) / .021) ** 2) if z > 1.2795 else clamp(1 - (1.2795 - z) / .036) ** 1.25
                y += .0172 * math.exp(-(abs(x) / .0118) ** 1.6) * drop
                y += .0025 * math.exp(-(x / .012) ** 2) * math.exp(-((z - 1.305) / .02) ** 2)
                y += .0012 * g(0, 1.246, .022, .010) + .003 * g(0, 1.219, .02, .009)
                y -= .0070 * g(.060, 1.322, .026, .020)
                y += .0030 * g(.060, 1.283, .028, .018)
            row.append(V(x, -y, z))
        rows.append(row)

    def uv(p, n):
        u, v = (fx_inv(p.x) - paint.X0) / paint.FACE_PX, (733 - p.z / M - paint.Y0) / paint.FACE_PX
        if n.y < -.02 and .005 < u < .995 and .005 < v < .995:
            return u * FACE / SIZE, 1 - v * FACE / SIZE
    parts.pop(first)
    grid(rows, 'skin', HEAD, closed=True, caps=True, smooth=180, uv=uv)


fx_inv = lambda x: 293.5 + x / M


# ------------------------------------------------------------------ hair
def HAIR_W(p):
    """Rides on the head, then on the back, so a turning head does not drag the ends through the shoulders."""
    h = clamp((p.z - 1.10) / .13)
    h = h * h * (3 - 2 * h)
    lo = clamp((1.04 - p.z) / .22)
    return top4({B('Head'): h, B('Spine2'): (1 - h) * (1 - .75 * lo), B('Spine1'): (1 - h) * .75 * lo})


def hair_uv(u, py, back):
    lo, hi = paint.BACK if back else paint.FRONT
    v = clamp((py - lo) / (hi - lo), .006, .994)
    u = .012 + clamp(u) * (paint.SPLIT - .03) if back else paint.SPLIT + .015 + clamp(u) * (.97 - paint.SPLIT)
    return (HAIR[0] + u * (HAIR[2] - HAIR[0])) / SIZE, 1 - (HAIR[1] + v * (HAIR[3] - HAIR[1])) / SIZE


py_of = lambda z: 733 - z / M
SECTION = ((-1, -.1), (-.74, .52), (-.46, .74), (-.18, 1.0), (.12, .86), (.36, .98), (.70, .56), (1, -.1), (.5, -.45), (-.5, -.45))

BROAD = ((-1, -.1), (-.80, .46), (-.42, .86), (0, 1.0), (.42, .86), (.80, .46), (1, -.1), (0, -.45))


def lock(pts, widths, thick=.4, seg=4, back=False, core=None, tone=None, W=HEAD, section=SECTION, span=.16):
    """A tapered hair clump with strand ridges, flat side towards `core`. widths in sheet px."""
    path = spline([(p.x, p.y, p.z, w * M) for p, w in zip(pts, widths)], n=seg)
    rows, uvs, n = [], [], len(path)
    u0 = rnd.uniform(0, 1 - span) if tone is None else tone
    prev = None
    for i, q in enumerate(path):
        p = V(q[0], q[1], q[2])
        a, b = path[max(0, i - 1)], path[min(n - 1, i + 1)]
        t = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalized()
        out = p - (core(p) if core else V(0, -.004, min(1.365, p.z)))
        out = out - t * out.dot(t)
        out = out.normalized() if out.length > 1e-4 else prev
        if prev is not None:
            out = out * .6 + prev * .4
            out = (out - t * out.dot(t)).normalized()
        prev = out
        s = t.cross(out)
        w = max(q[3], .0005)
        rows.append([p + s * w * x + out * w * thick * y for x, y in section])
        uvs += [hair_uv(u0 + span * (x + 1) / 2, py_of(p.z), back) for x, _ in section]
    p = grid(rows, 'hair_in', W, closed=True, caps=True, smooth=70)
    k = len(section)
    p['vuv'] = uvs + [uvs[2], uvs[-k + 2]]


WX, WF, WB = .141, .152, .136  # half axes of the hair volume at the height of the brow
SHELL = [(100, .90), (112, .985), (125, 1.0), (140, 1.0), (160, 1.0), (190, .97), (215, .90)]


def on_head(az, py, lift=0):
    k = interp(SHELL, py)[0]
    a = math.radians(az)
    c, s = math.cos(a), math.sin(a)
    return V(s * (WX * k + lift), -.004 - c * ((WF if c > 0 else WB) * k + lift), Z(py))


def on_front(px, py, lift=0):
    k = interp(SHELL, py)[0]
    x = fx(px)
    r = min(.97, abs(x) / (WX * k + lift))
    return V(x, -.004 - (WF * k + lift) * (1 - r ** 2.3) ** (1 / 2.3), Z(py))


# the curtain: (py, half width px, y at the edge, y at the back)
CURTAIN = [(100, 52, .030, .114), (116, 53, .033, .122), (128, 56, .034, .129), (165, 57.5, .036, .136), (200, 59.5, .040, .141), (220, 65, .055, .153), (240, 74, .078, .173), (260, 81, .094, .192),
           (300, 86, .104, .219), (330, 87, .108, .223), (350, 86, .110, .212), (365, 84, .110, .186), (381, 82, .110, .150)]


def on_back(az, py, lift=0):
    """az: -90 (her right edge) .. 0 (spine) .. 90 (her left edge)."""
    hw, ye, yb = interp(CURTAIN, py)
    a = math.radians(az)
    return V(q_(math.sin(a), 2.5) * (hw * M + lift), ye + (yb - ye + lift) * q_(max(0, math.cos(a)), 2.5), Z(py))


def tucked(p, soft=0):
    """Keeps the roots under the tilted hat: nothing rises above the seat of the crown."""
    top = Z(121 + p.y / M * .218)
    return V(p.x, p.y, min(p.z, top + soft))


def build_hair():
    # cap under the fringe and the brim, open at the face and over the ears
    line = lambda a: 126 if a < 45 else lerp(126, 152, (a - 45) / 25) if a < 70 else 154 if a < 98 else lerp(154, 172, clamp((a - 98) / 20))
    rows, uvs = [], []
    for i in range(7):
        r = []
        for j in range(48):
            az = j * 7.5
            low = line(abs((az + 180) % 360 - 180))
            py = lerp(113 - 32 * math.cos(math.radians(az)) * .5, low, i / 6)
            r.append(tucked(on_head(az, py, -.010)))
            uvs.append(hair_uv((j * .11) % .95, py, 90 < az < 270))
        rows.append(r)
    p = grid(rows, 'hair_in', HEAD, closed=True, smooth=80)
    p['vuv'] = uvs

    # back curtain: a grooved sheet with layered clumps over it
    n, pys = 36, (112, 130, 150, 172, 194, 214, 234, 252, 270, 288, 306)
    rows, uvs = [], []
    for i, py in enumerate(pys):
        rows.append([])
        for j in range(n + 1):
            az = lerp(-84, 84, j / n)
            y = py - (14 if i == len(pys) - 1 and j % 4 in (0, 1) else 0)
            uvs.append(hair_uv((j // 4 * .29 + .02 * (j % 4)) % .95, py, True))
            p = on_back(az, y, -.008 - .010 * clamp((py - 270) / 50))
            rows[-1].append(tucked(p) if i < 2 else p)
    p = grid(rows, 'hair_in', HAIR_W, thick=.006, smooth=80)
    p['vuv'] = uvs + uvs
    behind = lambda p: V(p.x * .55, -.10, p.z)

    def strand(az, w, tip, lift=.003, top=112, th=.34, dy=0, seg=3):
        """tip: (px from the centre, py)."""
        x1, y1 = tip
        pts, ws = [], []
        for t, k in ((0, .74), (.16, .80), (.34, .86), (.52, .95), (.68, 1), (.80, .86), (.91, .52), (1, .0)):
            py = lerp(top, y1, t)
            p = on_back(az, py, lift - .016 * (t == 0))
            e = clamp((t - .62) / .38) ** 1.7
            p.x = lerp(p.x, x1 * M, e)
            p.y += dy * e
            pts.append(tucked(p) if t < .1 else p)
            ws.append(max(w * k, .2))
        lock(pts, ws, th, seg, True, behind, W=HAIR_W, section=BROAD, span=.26)
    for az, w, tip in ((12, 14, (12, 344)), (35, 14, (36, 341)), (58, 14, (60, 337)), (78, 11, (72, 330))):
        for s in (-1, 1):
            strand(s * az, w, (s * tip[0], tip[1] + 3 * s), -.012, dy=-.012, seg=2)
    for az, w, tip, lift in ((88, 9, (69, 346), -.006), (72, 17, (76, 361), -.001), (47, 18.5, (48, 368), .003), (23, 18.5, (21, 372), .001)):
        for s in (-1, 1):
            strand(s * az, w, (s * tip[0], tip[1] + s), lift, th=.27)
    strand(0, 20, (0, 382), .006, th=.27)

    # fringe: (px, py, half width)
    def F(pts, lift=.004, seg=3, th=.34):
        k = len(pts) - 1
        lock([on_front(x, max(y, 118 if i else 110), lift - .016 * (i == 0) + .003 * math.sin(math.pi * i / k)) + V(0, .016 * (i / k) ** 2.4, 0) for i, (x, y, _) in enumerate(pts)], [w for *_, w in pts], th, seg)
    F([(292, 100, 13), (292, 116, 17), (293, 132, 16.5), (295.5, 146, 12), (297.5, 155, 6.5), (298, 159.5, .3)], .005, 3, .22)
    F([(280, 100, 6), (278.5, 116, 7.5), (279.5, 132, 7), (283, 146, 4.5), (287.5, 157.5, .2)], .003)
    F([(306, 100, 6), (306.5, 116, 7.5), (307, 132, 6), (305, 145, 3.8), (302, 155.5, .2)], .004)
    for s in (-1, 1):
        m = lambda q: [(293.5 + s * x, y, w) for x, y, w in q]
        F(m([(28, 100, 7), (28.5, 116, 8), (28.5, 131, 5.8), (30, 144, 3.2), (31.5, 154, .2)]), .004)
        F(m([(37, 100, 8), (38, 116, 10), (39, 132, 9), (41, 146, 6), (42.5, 160, .2)]), .002)
        F(m([(47, 100, 7), (48, 116, 8), (48, 132, 6.5), (48, 146, 3.6), (48.5, 157, .2)]), .000)
        # cheek lock, curling in to a point beside the mouth
        P = lambda x, side, y: V(s * x * M, sy(side), Z(y))
        lock([P(45, 698, 107), P(52, 700, 125), P(55, 697, 144), P(52, 694, 162), P(46, 695, 176), P(36.5, 701, 188)], [7, 10, 10.5, 9, 6, .2], .36)
        # long side lock in front of the ear, over the collar to the chest
        lock([P(50, 684, 110), P(56.5, 683, 128), P(57, 681, 150), P(57, 681, 176), P(53.5, 683, 200), P(48.5, 690, 222), P(41, 700, 240), P(33, 708, 254)], [8, 12, 12.5, 12, 11, 8.5, 5, .2], .40, 3, W=HAIR_W)
        lock([P(47, 693, 108), P(53, 694, 127), P(55, 692, 152), P(51, 691, 178), P(46, 694, 202), P(40, 701, 224), P(33, 708, 247)], [5, 8, 9, 9.5, 8.5, 6, .2], .45, 3, W=HAIR_W)
        # behind the ear
        lock([P(45, 650, 123), P(54, 648, 139), P(57, 646, 170), P(58, 644, 196), P(63, 640, 218), P(72, 632, 240), P(79, 625, 262), P(78, 621, 286)], [8, 10, 9, 8, 7, 6, 4, .2], .45, 3, True, W=HAIR_W)


# ------------------------------------------------------------------ hat
TILT = math.radians(12.3)
UP, FWD = V(0, math.sin(TILT), math.cos(TILT)), V(0, -math.cos(TILT), math.sin(TILT))
SIDE = V(1, 0, 0)
BASE = V(0, sy(666), Z(114))


# where the cloth is pinched under the folded tip, as (view, path in sheet px, half width in px, depth in m)
CREASES = [('R', [(616, 72), (618, 62), (622, 53), (630, 41)], 3.6, .008), ('R', [(616, 75), (625, 68), (636, 60), (650, 52)], 4.0, .009),
           ('R', [(616, 80), (627, 81), (638, 80), (653, 77)], 3.6, .007), ('L', [(622, 84), (632, 86), (644, 84), (656, 78)], 3.6, .006),
           ('B', [(1020, 70), (1030, 67), (1040, 59), (1045, 46)], 3.8, .006), ('B', [(1018, 75), (1036, 77), (1052, 72), (1067, 59)], 4.4, .009),
           ('B', [(1016, 84), (1024, 84), (1034, 88), (1048, 91)], 3.6, .006)]


def hat_uv(p, n):
    """Painted cloth straight through from the front, so it never jumps between two faces of the irregular mesh."""
    k, (lo, hi) = atlas.TEXTURED.index('robe'), atlas.SPANS['robe'][1]
    return (k + clamp(.5 + p.x / .94, .01, .99)) * atlas.TEX / SIZE, 1 - (atlas.TEX_Y + clamp((hi - p.z) / (hi - lo), .01, .99) * atlas.TEX) / SIZE


def crown_mesh(rows, horn):
    """Crown and folded tip fused into one skin (voxel remesh), creased along CREASES, then thinned out."""
    m, vs, fs = len(rows[0]), [p for r in rows for p in r], []
    for i in range(len(rows) - 1):
        fs += [(i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j) for j in range(m)]
    fs += [tuple(reversed(range(m))), tuple(range(len(vs) - m, len(vs)))]
    k, o = 20, len(vs)
    for i, q in enumerate(horn):
        d = (V(*horn[min(len(horn) - 1, i + 1)][:3]) - V(*horn[max(0, i - 1)][:3])).normalized()
        e = d.cross(V(0, 0, 1)).normalized()
        f = e.cross(d)
        vs += [V(*q[:3]) + (e * math.cos(t) + f * math.sin(t)) * max(q[3], .0028) for t in (2 * math.pi * j / k for j in range(k))]
    for i in range(len(horn) - 1):
        fs += [(o + i * k + j, o + i * k + (j + 1) % k, o + (i + 1) * k + (j + 1) % k, o + (i + 1) * k + j) for j in range(k)]
    fs += [tuple(o + j for j in reversed(range(k))), tuple(range(len(vs) - k, len(vs)))]

    def baked(verts, faces, kind, **kw):
        me = bpy.data.meshes.new('crown')
        me.from_pydata(verts, [], faces)
        ob = bpy.data.objects.new('crown', me)
        bpy.context.scene.collection.objects.link(ob)
        mod = ob.modifiers.new('m', kind)
        for key, val in kw.items():
            setattr(mod, key, val)
        out = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(ob)
        return out
    me = baked(vs, fs, 'REMESH', mode='VOXEL', voxel_size=.0032)
    bm = bmesh.new()
    bm.from_mesh(me)
    soft = [v for v in bm.verts if v.co.x < fx(346)]
    for _ in range(9):
        bmesh.ops.smooth_vert(bm, verts=soft, factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    move, dark = {}, {}
    for view, path, w, depth in CREASES:
        pts = spline([V(*p, 0) for p in path], n=5)
        for v in bm.verts:
            face = v.normal.y if view == 'B' else v.normal.x if view == 'L' else -v.normal.x
            if face < .1:
                continue
            py = 733 - v.co.z / M
            q = V(1055 - v.co.x / M if view == 'B' else 668.5 - v.co.y / M, py, 0)
            best = None
            for i in range(len(pts) - 1):
                d = pts[i + 1] - pts[i]
                t = clamp((q - pts[i]).dot(d) / d.length_squared)
                off = q - (pts[i] + d * t)
                if best is None or off.length < best[0]:
                    best = (off.length, d.x * off.y - d.y * off.x, (i + t) / (len(pts) - 1))
            r = best[0] / (w * (1.1 - .55 * best[2]))
            if r > 2:
                continue
            fade = min(1, (face - .1) * 3) * (1 - best[2] ** 3) * clamp(best[2] * 5 + .15)
            # a soft roll of cloth on one side, falling into a sharp fold
            h = (-max(0, 1 - r) ** 1.5 + .4 * math.sin(math.pi * clamp(r / 2)) ** 2) * depth
            if v not in move or abs(h * fade) > abs(move[v]):
                move[v] = h * fade
            if best[1] > 0 or r < .25:
                dark[v] = max(dark.get(v, 0), fade ** .5 * clamp((1.15 - r) * 2.2))
    for v, h in move.items():
        v.co += v.normal * h
    for _ in range(2):
        bmesh.ops.smooth_vert(bm, verts=list(move), factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    shade = KDTree(len(bm.verts))
    for i, v in enumerate(bm.verts):
        shade.insert(v.co, i)
    shade.balance()
    tone = [dark.get(v, 0) for v in bm.verts]
    crown_top = Z(116)
    TINTS.append(lambda q: 1 - .5 * tone[shade.find(q)[1]] if q.z > crown_top and shade.find(q)[2] < .004 else 1)
    me = bpy.data.meshes.new('creased')
    bm.to_mesh(me)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    me = baked([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons], 'DECIMATE', ratio=5200 / tris)
    fs = [tuple(p.vertices) for p in me.polygons]
    crown = add([v.co.copy() for v in me.vertices], fs, 'robe', HEAD, smooth=80, uv=hat_uv)
    return bvh(crown)


def build_hat():
    n = 48
    ang = [2 * math.pi * j / n for j in range(n)]

    def brim(u, down=0):
        """u: 0 at the crown, 1 at the rim."""
        r = []
        for a in ang:
            c, s = math.cos(a), math.sin(a)
            wave = .005 * u * u * math.sin(3 * a + .6)
            rx, ry = lerp(.137, .288, u), lerp(.141, .289, u)
            r.append(BASE + SIDE * rx * s + FWD * (ry * c + .013 * u) + UP * (-.054 * math.copysign(abs(u) ** 1.12, u) + wave - down))
        return r
    rows = [brim(u) for u in (-.10, 0, .25, .5, .75, .95)] + [brim(.99, .0012), brim(1, .004), brim(.985, .0072), brim(.93, .0085)] + [brim(u, .009) for u in (.6, .3, 0, -.08)]
    grid(rows, lambda i, j: 'robe' if i < 5 else 'robe_dark' if i < 9 else 'robe_in', HEAD, closed=True, smooth=60)

    # crown: rings from the brim to the peak; (back py, back px, front py, front px) on the side view, (right, left) on the front view
    levels = [(128, 603, 100, 729, 233.5, 353), (112, 607, 89, 720, 241.5, 346), (92, 611.5, 78, 713, 248.5, 340), (78, 613, 64, 700, 256, 335), (64, 612.5, 52.5, 688, 263.5, 331),
              (52, 613, 43.5, 679, 270, 328), (43, 616, 37, 665, 279.5, 325), (35, 620.5, 31, 651, 290, 320.5), (28.5, 626.5, 26.5, 640, 299, 315.5), (24.5, 631, 24, 634, 306, 310)]
    rows = []
    for i in [k / 2 for k in range(2 * len(levels) - 1)]:
        bz, bs, fz, fs, x0, x1 = (lerp(levels[int(i)][q], levels[min(len(levels) - 1, int(i) + 1)][q], i % 1) for q in range(6))
        row = []
        for a in ang:
            c, s = math.cos(a), math.sin(a)
            k = 1 + .012 * math.sin(3 * a + i) * clamp(i - 1)
            row.append(V(fx((x0 + x1) / 2 + (x1 - x0) / 2 * s * k), sy((bs + fs) / 2 + (fs - bs) / 2 * c * k), Z((bz + fz) / 2 + (fz - bz) / 2 * c)))
        rows.append(row)
    # the folded tip: (px front, px side, py, radius)
    horn = spline([(fx(a), sy(b), Z(c), d * M) for a, b, c, d in ((303, 630, 44, 14), (314, 616, 46.5, 15), (328, 602, 53.5, 14.5), (339.5, 591, 61, 11.8), (349.5, 581, 64.3, 8.2), (360, 571, 63.6, 4.4), (370.5, 561, 60.5, .3))], n=3)
    tree = crown_mesh([[p - UP * .02 for p in rows[0]]] + rows, horn)
    # band
    def ring(h, off):
        r = []
        for a in ang:
            o = BASE + UP * h
            d = FWD * math.cos(a) + SIDE * math.sin(a)
            hit = tree.ray_cast(o + d * .3, -d)[0]
            r.append(hit + d * off)
        return r
    grid([ring(.002, 0), ring(.002, .0045), ring(.0055, .0065), ring(.0075, .0050), ring(.030, .0050), ring(.032, .0065), ring(.0355, .0045), ring(.0355, -.001)],
         lambda i, j: 'gold' if i in (3,) else 'gold_light' if i in (2, 4, 5) else 'gold_dark', HEAD, closed=True, smooth=40)
    # star
    c = V(0, sy(723), Z(88.5))
    nn = (FWD * .93 + UP * .50).normalized()
    nn = V(0, -Z(0) * 0 - .82, .57).normalized()
    up = (V(0, 0, 1) - nn * nn.z).normalized()
    right = V(1, 0, 0)
    R = 17.5 * M
    rim = [c + right * math.sin(i * math.pi / 5) * (R if i % 2 == 0 else R * .47) + up * math.cos(i * math.pi / 5) * (R if i % 2 == 0 else R * .47) for i in range(10)]
    vs = [p - nn * .008 for p in rim] + [p + nn * .003 for p in rim] + [c + nn * .015]
    add(vs, [(i, (i + 1) % 10, 10 + (i + 1) % 10, 10 + i) for i in range(10)] + [(10 + i, 10 + (i + 1) % 10, 20) for i in range(10)],
        ['gold_dark'] * 10 + ['gold' if i % 2 else 'gold_light' for i in range(10)], HEAD, smooth=5)


def build():
    build_face()
    build_hair()
    build_hat()
