"""Sheet coordinates, cloth helpers and the exporter shared by the Mage scripts (see build_mage.py).

Traced from docs/concepts/characters/mage-sheet.webp (1344x756): front view centred on px 293.5, side view (her
right side, facing right) on 668.5, back view on 1055, floor at py 733, 0.002318 m per px, which is also the scale of
riftborn_head.py. Blender space: +X = her left, -Y = forward, +Z = up. The draping method is the Warrior's.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import geometry
from riftborn_kit import *  # noqa: F403
import mage_atlas as atlas

M = .002318
fx = lambda px: (px - 293.5) * M
sy = lambda px: -(px - 668.5) * M
bx = lambda px: -(px - 1055) * M
Z = lambda py: (733 - py) * M
SIDES = ((1, 'Left'), (-1, 'Right'))
HEAD = {B('Head'): 1}
q_ = lambda a, pw: math.copysign(abs(a) ** (2 / pw), a)


# ------------------------------------------------------------------ draping: sheet px -> first hit on a surface
class View:
    def __init__(self, tree, to3, ray):
        self.bvh, self.to3, self.ray = tree, to3, Vector(ray)

    def __call__(self, u, v, h=0.0):
        p = self.to3(u, v)
        hit = self.bvh.ray_cast(p - self.ray * 2, self.ray)[0]
        if hit is None:
            hit = self.bvh.find_nearest(p - self.ray * .12)[0]
            hit = V(*[hit[i] if abs(self.ray[i]) > .5 else p[i] for i in range(3)])
        return hit - self.ray * h


front_view = lambda tree: View(tree, lambda u, v: V(fx(u), 0, Z(v)), (0, 1, 0))
back_view = lambda tree: View(tree, lambda u, v: V(bx(u), 0, Z(v)), (0, -1, 0))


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


def plate(view, poly, mat, weights, h=.008, base_h=-.004, trim=0, trim_mat='gold', lift=.002, bevel=.5, step=2.4, bulge=None):
    """A draped piece with a rounded edge; poly, trim width, bevel and step are in sheet px, heights in metres."""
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
    grid([[p + (s * math.cos(a) + t * math.sin(a)) * r * k + nn * r * hh for a in [i * math.pi / 5 for i in range(10)]] for k, hh in ((1, -.4), (1, .25), (.62, .7))],
         mat, weights, closed=True, caps=True, smooth=60)


def buckle(view, poly, r, weights, h, mat='gold'):
    pts = []
    for i in range(len(poly)):
        a, b = Vector(poly[i]), Vector(poly[(i + 1) % len(poly)])
        pts += [a.lerp(b, k) for k in (.12, .5, .88)]
    tube([view(p.x, p.y, h) for p in pts], r, mat, weights, closed=True, sides=8)


def gem(at, n, up, w, h, depth, weights, light='gem_light', mid='gem', dark='gem_dark', rim=None):
    """A faceted diamond: w, h half sizes; the four facets run light (top) to dark (bottom)."""
    n, up = Vector(n).normalized(), Vector(up)
    up = (up - n * up.dot(n)).normalized()
    s = up.cross(n)
    k = [at + up * h, at + s * w, at - up * h, at - s * w]
    add([p - n * .003 for p in k] + k + [at + n * depth], [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)] + [(4 + i, 4 + (i + 1) % 4, 8) for i in range(4)],
        [dark] * 4 + [mid, dark, mid, light], weights, smooth=5)['casts'] = False
    if rim:
        tube([k[i].lerp(k[(i + 1) % 4], t) for i in range(4) for t in (.04, .5, .96)], rim, 'gold', weights, closed=True, sides=6)['casts'] = False


# ------------------------------------------------------------------ surfaces of revolution and hanging cloth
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


def ring_(S, z, off=0, n=48):
    return [S(360 * j / n, z, off) for j in range(n)]


def cage(S, zs, off=0):
    """Ray-cast target of a surface, without adding geometry."""
    p = grid([ring_(S, z, off) for z in zs], 'robe', HEAD, closed=True, caps=True)
    parts.pop()
    return bvh(p)


def border(S, path, mat, weights, off=0, band=.010, thick=.006, inside=None, scale=.2, lift=.003):
    """A flat raised band along a path of (azimuth, z) on S. inside: an (az, z) point on the side the band grows to."""
    flat = [Vector((math.radians(a) * scale, z)) for a, z in path]
    n = len(flat)
    mid = Vector((math.radians(inside[0]) * scale, inside[1])) if inside else Vector((sum(p.x for p in flat) / n, max(p.y for p in flat)))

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
    sign = -1 if sum((q - p).dot(mid - p) for p, q in zip(flat, shifted(.004))) < 0 else 1
    to3 = lambda ps, h: [S(math.degrees(p.x / scale), p.y, off + h) for p in ps]
    return grid([to3(flat, -thick * .6), to3(flat, lift * .4), to3(shifted(sign * band * .12), lift), to3(shifted(sign * band * .88), lift), to3(shifted(sign * band), -.001)], mat, weights, smooth=40)


def drape(S, hem, top, az_of_c, mat, weights, off=0, rows=9, thick=.006, inner='robe_in', band=.010, edges=(True, True), smooth=70, trim='gold'):
    """Hanging cloth: columns follow `hem` [(c, z)], with a flat raised border along the open edges and the hem."""
    pos = lambda c, t, z1: (az_of_c(c, t), lerp(top(c), z1, t))
    grid([[S(*pos(c, i / rows, z), off) for c, z in hem] for i in range(rows + 1)], mat, weights, thick=thick, inner=inner, smooth=smooth)
    path = [pos(c, 1, z) for c, z in hem]
    if edges[0]:
        path = [pos(hem[0][0], i / rows, hem[0][1]) for i in range(rows)] + path
    if edges[1]:
        path += [pos(hem[-1][0], i / rows, hem[-1][1]) for i in range(rows - 1, -1, -1)]
    if band:
        border(S, path, trim, weights, off, band, thick)


# ------------------------------------------------------------------ skinning
TORSO_W = sampler('Cloth', skip=('Arm', 'Hand', 'Leg', 'Foot', 'Toe'))


def SKIRT_W(p):
    k = .62 * clamp((.76 - p.z) / .20)
    side = clamp(.5 + p.x / .10)
    return top4({B('Hips'): 1 - k, B('LeftUpLeg'): k * side, B('RightUpLeg'): k * (1 - side)})


def CAPE_W(p):
    """The capelet rides on the chest and is carried by the upper arm where it covers it."""
    n = 'Left' if p.x > 0 else 'Right'
    k = clamp((abs(p.x) - .095) / .13)
    k = k * k * (3 - 2 * k)
    acc = {b: w * (1 - k) for b, w in TORSO_W(p).items()}
    acc[B(n + 'Arm')] = acc.get(B(n + 'Arm'), 0) + .72 * k
    acc[B(n + 'Shoulder')] = acc.get(B(n + 'Shoulder'), 0) + .28 * k
    return top4(acc)


# ------------------------------------------------------------------ export: painted materials + tinted contact shading
TINTS = []  # f(point) -> brightness, for painted shadow the ray-cast shading cannot give


def finish_mage(out, tmp):
    names = list(atlas.COLORS)

    def swatch(n):
        i = names.index(n)
        return (i % 16 + .5) * SWATCH / SIZE, 1 - (FACE + (i // 16 + .5) * SWATCH) / SIZE

    def painted(n, co, front, zmax):
        k = atlas.TEXTURED.index(n)
        lo, hi = next(r for r in atlas.SPANS[n] if zmax <= r[1] + 1e-6 or r is atlas.SPANS[n][-1])
        u = clamp(.5 + co.x / .94 * (1 if front else -1), .01, .99)
        v = clamp((hi - co.z) / (hi - lo), .01, .99)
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
            zmax = max(l.vert.co.z for l in f.loops)
            for k, l in enumerate(f.loops):
                l[uvl].uv = own[k] if all(own) else painted(m, l.vert.co, f.normal.y < 0, zmax) if m in atlas.TEXTURED else swatch(m)
        budget.append((sum(len(f.verts) - 2 for f in bm.faces), p['m'][0], pi))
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
    ob.name = ob.data.name = 'Mage'
    me = ob.data
    tree = bvh(*[p for p in parts if p.get('casts', True)])  # small ornaments would smudge the coarse cloth around them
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
        a = lerp(.86 if t == 'face' else .68 if t == 'hair' else .60, 1, clamp((1 - (hit / tot if tot else 0)) * 1.15))
        for f in TINTS:
            a *= f(v.co)
        # occluded skin goes warm, hair and cloth go slightly violet
        col.data[v.index].color = (a ** .6, a, a ** 1.05, 1) if t == 'face' else (a ** .92, a, a ** .82, 1)
    me.color_attributes.active_color = col
    mat = bpy.data.materials.new('Mage')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex, mr = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage')
    tex.image, mr.image = bpy.data.images.load(os.path.abspath(tmp + '/mage_color.png')), bpy.data.images.load(os.path.abspath(tmp + '/mage_mr.png'))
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
    print('BUDGET', sum(b[0] for b in budget), sorted(budget, reverse=True)[:16])
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(out), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False, export_influence_nb=4, export_yup=True, export_apply=False)
