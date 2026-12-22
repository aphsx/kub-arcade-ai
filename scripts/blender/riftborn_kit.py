"""Shared modelling helpers for Riftborn heroes (Blender 5, headless). No character design lives here.

Blender space: +X = character's left, -Y = forward, +Z = up, metres. A hero script calls add()/grid()/...
to collect parts, then finish() welds, skins, bakes soft contact shading and exports one mesh.
"""
import math
import os

import bpy
import bmesh
from mathutils import Vector, kdtree
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
SIZE, FACE, SWATCH = 1024, 640, 64  # atlas: face square top-left, hair strip to its right, swatches below
V = lambda *a: Vector(a)
lerp = lambda a, b, t: a + (b - a) * t
clamp = lambda t, a=0.0, b=1.0: max(a, min(b, t))
B = lambda name: 'mixamorig:' + name
parts = []

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, '..', 'assets', 'riftborn-knight-source.glb'))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
arm.animation_data_clear()
arm.data.pose_position = 'REST'
SOURCE = {}  # the shared body: skin weights are sampled from it, limbs are cut out of it
SOURCE_FACES = {}
for o in list(bpy.data.objects):
    if o.type != 'MESH' or o.name.startswith('Ico'):
        continue
    names = [g.name for g in o.vertex_groups]
    SOURCE[o.name.split('.')[0]] = [(o.matrix_world @ v.co, {names[g.group]: g.weight for g in v.groups if g.weight > .001}) for v in o.data.vertices]
    SOURCE_FACES[o.name.split('.')[0]] = [tuple(p.vertices) for p in o.data.polygons]
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    bpy.data.objects.remove(o)


def joint(name):
    return arm.matrix_world @ arm.data.bones[B(name)].head_local


def top4(acc):
    top = sorted(acc.items(), key=lambda k: -k[1])[:4]
    s = sum(w for _, w in top)
    return {b: w / s for b, w in top}


def sampler(*names, skip=()):
    pts = [q for n in names for q in SOURCE[n]]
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
        return top4(acc or {B('Spine2'): 1})
    return f


def add(verts, faces, mats, weights, smooth=40, uv=None, recalc=True, weld=False):
    """mats: swatch name or one per face. weights: {bone: w} or f(point). uv: f(point, normal) -> atlas uv or None."""
    verts = [Vector(p) for p in verts]
    parts.append(dict(v=verts, f=faces, m=[mats] * len(faces) if isinstance(mats, str) else mats,
                      w=[weights(p) for p in verts] if callable(weights) else [weights] * len(verts), uv=uv, smooth=smooth, recalc=recalc, weld=weld))
    return parts[-1]


def bvh(*ps):
    vs, fs = [], []
    for p in ps:
        o = len(vs)
        vs += p['v']
        fs += [tuple(k + o for k in f) for f in p['f']]
    return BVHTree.FromPolygons(vs, fs)


def grid(rows, mats, weights, closed=False, ring=False, thick=0.0, inner=None, caps=False, back=True, **kw):
    """Skins rows of points. closed: columns wrap. ring: rows wrap. thick: double-sided sheet, pushed inwards;
    back=False keeps only the turned-in edge, for plates nobody sees from behind."""
    n, m = len(rows), len(rows[0])
    span = m if closed else m - 1
    verts = [p for r in rows for p in r]
    faces, fm = [], []
    mat = (lambda i, j: mats) if isinstance(mats, str) else mats
    for i in range(n if ring else n - 1):
        for j in range(span):
            k = (i + 1) % n
            faces.append((i * m + j, i * m + (j + 1) % m, k * m + (j + 1) % m, k * m + j))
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
        for f, mm in list(zip(faces, fm)) if back else ():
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
            verts.append(sum(rows[i], Vector()) / m)
            for j in range(m):
                faces.append((i * m + j, i * m + (j + 1) % m, len(verts) - 1))
                fm.append(mat(min(i, n - 2), j))
    return add(verts, faces, fm, weights, **kw)


def interp(table, z):
    """Smooth lookup in rows of (key, values...), keys in either order."""
    t = table if table[0][0] < table[-1][0] else table[::-1]
    if z <= t[0][0]:
        return tuple(t[0][1:])
    if z >= t[-1][0]:
        return tuple(t[-1][1:])
    i = next(i for i in range(len(t) - 1) if z <= t[i + 1][0])
    a, b, c, d = t[max(0, i - 1)], t[i], t[i + 1], t[min(len(t) - 1, i + 2)]
    k = (z - b[0]) / (c[0] - b[0])
    h = c[0] - b[0]
    out = []
    for n in range(1, len(b)):
        m1 = (c[n] - a[n]) / (c[0] - a[0])
        m2 = (d[n] - b[n]) / (d[0] - b[0])
        out.append((2 * k ** 3 - 3 * k * k + 1) * b[n] + (k ** 3 - 2 * k * k + k) * h * m1 + (3 * k * k - 2 * k ** 3) * c[n] + (k ** 3 - k * k) * h * m2)
    return tuple(out)


def spline(pts, n=6, closed=False):
    """Catmull-Rom through points of any dimension, n steps per span."""
    p = [Vector(q) for q in pts]
    k = len(p)
    get = (lambda i: p[i % k]) if closed else (lambda i: p[max(0, min(k - 1, i))])
    out = []
    for i in range(k if closed else k - 1):
        a, b, c, d = get(i - 1), get(i), get(i + 1), get(i + 2)
        for j in range(n):
            t = j / n
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out if closed else out + [p[-1]]


def tube(pts, radius, mat, weights, closed=False, sides=8, flat=1.0, ends=True, **kw):
    """Round cord with domed ends. radius: number or one per point. flat < 1 squashes it."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    rad = list(radius) if isinstance(radius, (list, tuple)) else [radius] * n
    if not closed and ends:
        a, b = (pts[0] - pts[1]).normalized() * rad[0], (pts[-1] - pts[-2]).normalized() * rad[-1]
        pts = [pts[0] + a * .95, pts[0] + a * .65] + pts + [pts[-1] + b * .65, pts[-1] + b * .95]
        rad = [rad[0] * .3, rad[0] * .76] + rad + [rad[-1] * .76, rad[-1] * .3]
        n += 4
    rows, s = [], None
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n if closed else max(0, i - 1)]
        b = pts[(i + 1) % n if closed else min(n - 1, i + 1)]
        t = (b - a).normalized()
        if s is None:
            s = t.cross(V(0, 1, 0) if abs(t.y) < .9 else V(1, 0, 0))
        s = (s - t * s.dot(t)).normalized()
        u = s.cross(t)
        rows.append([p + (s * math.cos(k * 2 * math.pi / sides) + u * math.sin(k * 2 * math.pi / sides) * flat) * rad[i] for k in range(sides)])
    return grid(rows, mat, weights, closed=True, ring=closed, caps=not closed, **{'smooth': 80, **kw})


def ellipsoid(c, axes, radii, mat, weights, n=20, m=12, **kw):
    rows = []
    for i in range(m + 1):
        a = math.pi * clamp(i / m, .02, .98)
        rows.append([c + axes[0] * radii[0] * math.sin(a) * math.cos(b) + axes[1] * radii[1] * math.sin(a) * math.sin(b) + axes[2] * radii[2] * math.cos(a)
                     for b in [2 * math.pi * j / n for j in range(n)]])
    return grid(rows, mat, weights, closed=True, caps=True, **{'smooth': 80, **kw})


def solid(poly, depth, to3, mat, weights, bevel, **kw):
    """Extruded 2D outline with a rounded front edge. to3(u, v, h) maps to space, h = height off the surface."""
    n = len(poly)
    area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
    s = 1 if area > 0 else -1

    def inset(d):
        out = []
        for i in range(n):
            a, b, c = Vector(poly[i - 1]), Vector(poly[i]), Vector(poly[(i + 1) % n])
            e1, e2 = (b - a).normalized(), (c - b).normalized()
            n1, n2 = V(-e1.y, e1.x) * s, V(-e2.y, e2.x) * s
            m = (n1 + n2).normalized()
            out.append(b + m * min(d / max(.35, m.dot(n1)), 2.5 * d))
        return out
    rings = [(inset(0), 0), (inset(0), depth * .6), (inset(bevel * .35), depth * .88), (inset(bevel), depth)]
    return grid([[to3(p.x, p.y, h) for p in r] for r, h in rings], mat, weights, closed=True, caps=True, **{'smooth': 45, **kw})


def strap(pts, width, surf, mat, weights, h=.006, thick=.006, closed=True, axis=None, edge=None, core=(0, 0, 1), back_h=None):
    """A leather band following `pts` (3D guide points) along a surface."""
    path = spline(pts, n=4, closed=closed)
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
    edge = edge or mat
    return grid(rows, lambda i, j: edge if j in (0, 1, 4, 5) else mat, weights, ring=closed, smooth=50)


def cut(name, keep, mats, weights=None, planes=(), move=None, **kw):
    """Takes a piece of the shared body. keep: f(point); mats: swatch or f(face centre); planes: (point, normal) colour cuts."""
    pts = SOURCE[name]
    idx = [i for i, (p, _) in enumerate(pts) if keep(p)]
    bm = bmesh.new()
    lay = bm.verts.layers.int.new('i')
    vs = {}
    for i in idx:
        vs[i] = bm.verts.new(pts[i][0])
        vs[i][lay] = i
    for f in SOURCE_FACES[name]:
        if all(i in vs for i in f):
            try:
                bm.faces.new([vs[i] for i in f])
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    for co, no in planes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    fm = mats if isinstance(mats, str) else [mats(f.calc_center_median()) for f in bm.faces]
    bm.free()
    p = add(verts, faces, fm, weights or sampler(name), recalc=False, **{'smooth': 80, **kw})
    if move:
        p['v'] = [move(q) for q in p['v']]
    return p


def finish(name, swatches, color_png, mr_png, out, ao_low=.7, weapon=False):
    """weapon: no skeleton, and the textures are one row of swatches."""
    def swatch(n):
        i = swatches.index(n)
        if weapon:
            return (i + .5) / len(swatches), .5
        return (i % 16 + .5) * SWATCH / SIZE, 1 - (FACE + (i // 16 + .5) * SWATCH) / SIZE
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
            own = [p['vuv'][l.vert[vl]] for l in f.loops] if 'vuv' in p else [p['uv'](l.vert.co, f.normal) for l in f.loops] if p['uv'] else [None]
            for k, l in enumerate(f.loops):
                l[uvl].uv = own[k] if all(own) else swatch(p['m'][f[fl]])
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
            for b, w in ({} if weapon else p['w'][k]).items():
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

    # soft contact shading in vertex colours (no cel bands): just enough to seat the layers
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    dirs = []
    for i in range(32):
        z = 1 - (i + .5) / 32 * 2
        a, r = i * 2.399963, math.sqrt(1 - z * z)
        dirs.append(V(r * math.cos(a), r * math.sin(a), z))
    face_v = set()
    for l, d in zip(me.loops, me.uv_layers[0].data):
        if not weapon and d.uv[1] > 1 - FACE / SIZE and d.uv[0] < FACE / SIZE:
            face_v.add(l.vertex_index)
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
        a = lerp(.86 if v.index in face_v else ao_low, 1, clamp((1 - (hit / tot if tot else 0)) * 1.15))
        col.data[v.index].color = (a, a, a, 1)
    me.color_attributes.active_color = col

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex, mr = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeTexImage')
    tex.image, mr.image = bpy.data.images.load(os.path.abspath(color_png)), bpy.data.images.load(os.path.abspath(mr_png))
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
    if weapon:
        bpy.data.objects.remove(arm)
    else:
        ob.parent = arm
        ob.modifiers.new('Armature', 'ARMATURE').object = arm
    print('BUDGET', sum(b for b, _ in budget), sorted(budget, reverse=True)[:14])
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(out), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False, export_influence_nb=4, export_yup=True, export_apply=False)
