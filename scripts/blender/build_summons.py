"""The Summoner's three creatures, after docs/concepts/characters/*-turnaround.png.

blender -b --factory-startup -P scripts/blender/build_summons.py [-- preview_dir]

Vertex colours only, one skinned mesh each, two materials (body, cyan glow). Every bone points straight
up, so in the game its local axes are the world's and src/game/engine/SummonRig.ts can pose it directly.
Blender space: +X = the creature's left, -Y = forward, +Z = up, metres.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'riftborn')
V = lambda x, y, z: Vector((x, y, z))


def linear(hexcol):
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return tuple(f(int(hexcol[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1,)


class Creature:
    def __init__(self, name):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.name = name
        self.parts = []  # (verts, faces, colour, glow, weights(p) -> {bone: w}, sharp)
        self.bones = {}

    def bone(self, name, head, parent=None):
        self.bones[name] = (Vector(head), parent)

    def add(self, verts, faces, colour, bone, glow=False, sharp=60):
        w = bone if callable(bone) else (lambda p, b=bone: {b: 1.0})
        part = (verts, faces, colour, glow, w, sharp)
        self.parts.append(part)
        return part


# --- shapes ------------------------------------------------------------------------------------

def from_bm(bm):
    bm.verts.ensure_lookup_table()
    bm.verts.index_update()
    verts = [v.co.copy() for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return verts, faces


def blob(c, rx, ry, rz, sub=3, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    m = rot or Matrix.Identity(3)
    for v in bm.verts:
        v.co = Vector(c) + m @ Vector((v.co.x * rx, v.co.y * ry, v.co.z * rz))
    return from_bm(bm)


def spline(pts, n):
    p = [Vector(q) for q in pts]
    get = lambda i: p[max(0, min(len(p) - 1, i))]
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = get(i - 1), get(i), get(i + 1), get(i + 2)
        for j in range(n):
            t = j / n
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-1]]


def tube(pts, radii, sides=10, n=5, flat=1.0):
    """A limb through `pts`; `radii` are read along the path. Closed by a point at each end."""
    path = spline(pts, n)
    verts, faces = [], []
    side = None
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if side is None:
            side = t.cross(V(0, 1, 0) if abs(t.y) < .9 else V(1, 0, 0))
        side = (side - t * side.dot(t)).normalized()
        up = side.cross(t)
        k = i / (len(path) - 1) * (len(radii) - 1)
        lo = min(int(k), len(radii) - 2)
        r = radii[lo] + (radii[lo + 1] - radii[lo]) * (k - lo)
        verts += [p + (side * math.cos(a) + up * math.sin(a) * flat) * r for a in (2 * math.pi * s / sides for s in range(sides))]
    for i in range(len(path) - 1):
        for s in range(sides):
            a, b = i * sides + s, i * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    for end, i in ((0, 0), (1, len(path) - 1)):
        t = (path[i] - path[i - 1 if i else 1]).normalized()
        verts.append(path[i] + t * radii[-1 if end else 0] * .6)
        tip = len(verts) - 1
        for s in range(sides):
            a, b = i * sides + s, i * sides + (s + 1) % sides
            faces.append((a, b, tip) if end else (b, a, tip))
    return verts, faces


def fused(shapes, voxel, tris, smooth=3):
    """Melts several shapes into one soft surface."""
    verts, faces = [], []
    for vs, fs in shapes:
        o = len(verts)
        verts += vs
        faces += [tuple(i + o for i in f) for f in fs]
    me = bpy.data.meshes.new('f')
    me.from_pydata(verts, [], faces)
    ob = bpy.data.objects.new('f', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    md = ob.modifiers.new('r', 'REMESH')
    md.mode, md.voxel_size = 'VOXEL', voxel
    sm = ob.modifiers.new('s', 'SMOOTH')
    sm.factor, sm.iterations = .6, smooth
    dg = bpy.context.evaluated_depsgraph_get()
    count = sum(len(p.vertices) - 2 for p in ob.evaluated_get(dg).to_mesh().polygons)
    de = ob.modifiers.new('d', 'DECIMATE')
    de.ratio = min(1, tris / count)
    dg = bpy.context.evaluated_depsgraph_get()
    res = ob.evaluated_get(dg).to_mesh()
    out = [v.co.copy() for v in res.vertices], [tuple(p.vertices) for p in res.polygons]
    bpy.data.objects.remove(ob)
    return out


def rocky(shape, noise, seed=0):
    """Chips a shape into stone facets."""
    verts, faces = shape
    out = []
    for i, v in enumerate(verts):
        h = math.sin(v.x * 31.7 + v.y * 17.3 + v.z * 23.9 + seed) * 43758.5453
        out.append(v + Vector((math.sin(h), math.sin(h * 1.7), math.sin(h * 2.3))) * noise)
    return out, faces


class Surface:
    """Paints crisp patches onto an existing shape: the patch is a grid dropped onto it from one side."""

    def __init__(self, shape):
        self.tree = BVHTree.FromPolygons(shape[0], shape[1])

    def drop(self, origin, direction, lift):
        hit, normal, _, _ = self.tree.ray_cast(origin, direction)
        if hit is None:
            hit, normal, _, _ = self.tree.find_nearest(origin + direction * 2)
        return hit - direction * lift + normal * lift * .3, normal

    def patch(self, rows, to_ray, lift=.006, cols=12):
        """rows: (v, half width) from top to bottom; to_ray(u, v) -> (origin, direction)."""
        verts, faces = [], []
        for v, half in rows:
            for i in range(cols + 1):
                u = (i / cols * 2 - 1) * half
                verts.append(self.drop(*to_ray(u, v), lift)[0])
        for r in range(len(rows) - 1):
            for i in range(cols):
                a = r * (cols + 1) + i
                faces.append((a, a + cols + 1, a + cols + 2, a + 1))
        return verts, faces

    def disc(self, cu, cv, ru, rv, to_ray, lift=.006, n=18, rings=3, tilt=0):
        c, s = math.cos(tilt), math.sin(tilt)
        verts = [self.drop(*to_ray(cu, cv), lift)[0]]
        for k in range(1, rings + 1):
            for i in range(n):
                a = 2 * math.pi * i / n
                x, y = math.cos(a) * ru * k / rings, math.sin(a) * rv * k / rings
                verts.append(self.drop(*to_ray(cu + x * c - y * s, cv + x * s + y * c), lift)[0])
        faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
        for k in range(rings - 1):
            for i in range(n):
                a, b = 1 + k * n + i, 1 + k * n + (i + 1) % n
                faces.append((a, a + n, b + n, b))
        return verts, faces


front = lambda u, v: (V(u, -5, v), V(0, 1, 0))
back = lambda u, v: (V(u, 5, v), V(0, -1, 0))


def star(c, r, normal=V(0, -1, 0), pinch=.28, depth=.4):
    """A four-pointed star with a little thickness."""
    n = normal.normalized()
    right = n.cross(V(0, 0, 1)).normalized() if abs(n.z) < .9 else V(1, 0, 0)
    up = right.cross(n)
    ring = []
    for i in range(8):
        a = math.pi / 2 + i * math.pi / 4
        k = r * (1 if i % 2 == 0 else pinch) * (1 if i % 4 == 0 else .72 if i % 2 == 0 else 1)
        ring.append(Vector(c) + (right * math.cos(a) + up * math.sin(a)) * k)
    verts = ring + [Vector(c) + n * r * depth, Vector(c) - n * r * depth]
    faces = [(i, (i + 1) % 8, 8) for i in range(8)] + [((i + 1) % 8, i, 9) for i in range(8)]
    return verts, faces


def fan(points, normal, thick):
    """A flat polygon (first point is the hub) given thickness along `normal`."""
    n = len(points)
    off = Vector(normal).normalized() * thick / 2
    verts = [Vector(p) + off for p in points] + [Vector(p) - off for p in points]
    faces = [(0, i, i + 1) for i in range(1, n - 1)] + [(n, n + i + 1, n + i) for i in range(1, n - 1)]
    faces += [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    return verts, faces


def eye(cr, surf, x, z, rx, rz, iris, dark, bone, tilt=0, brow=None):
    """Layered anime eye painted on the head: rim, iris, pupil, two highlights."""
    cr.add(*surf.disc(x, z, rx * 1.16, rz * 1.14, front, .004, tilt=tilt), dark, bone)
    cr.add(*surf.disc(x, z, rx, rz, front, .009, tilt=tilt), iris, bone)
    cr.add(*surf.disc(x, z - rz * .06, rx * .55, rz * .62, front, .013), dark, bone)
    s = 1 if x > 0 else -1
    cr.add(*surf.disc(x - rx * .28, z + rz * .36, rx * .28, rz * .26, front, .017, n=10, rings=2), 'ffffff', bone)
    cr.add(*surf.disc(x + rx * .26 * s, z - rz * .38, rx * .14, rz * .13, front, .017, n=8, rings=1), 'ffffff', bone)


def tail_weights(points, names):
    """Blends a tail between its bones by how far along the tail a vertex is."""
    path = spline(points, 8)

    def f(p):
        i = min(range(len(path)), key=lambda k: (path[k] - p).length_squared)
        t = i / (len(path) - 1) * len(names)
        k = min(int(t), len(names) - 1)
        frac = t - k
        if frac < .3 and k > 0:
            a = .5 + frac / .6
            return {names[k]: a, names[k - 1]: 1 - a}
        if frac > .7 and k < len(names) - 1:
            a = .5 + (1 - frac) / .6
            return {names[k]: a, names[k + 1]: 1 - a}
        return {names[k]: 1.0}
    return f


# --- Nimbi: a small cloud fox -------------------------------------------------------------------

def nimbi():
    cr = Creature('Nimbi')
    fur, light, tip, deep, gold, dark, coral = '6cc4ee', 'f2fbff', '2f7fc4', '2a6cb4', 'e8a33c', '23253a', 'ff6f5e'
    cr.bone('root', (0, 0, 0))
    cr.bone('body', (0, 0, .22), 'root')
    cr.bone('head', (0, -.02, .44), 'body')
    for s, side in ((1, 'L'), (-1, 'R')):
        cr.bone('arm' + side, (s * .13, -.03, .38), 'body')
        cr.bone('leg' + side, (s * .09, 0, .2), 'root')
    cr.bone('tail1', (0, .14, .22), 'body')
    cr.bone('tail2', (0, .34, .34), 'tail1')

    body = fused([blob((0, 0, .27), .15, .135, .17), blob((0, 0, .39), .11, .105, .11)], .014, 900)
    cr.add(*body, fur, 'body')
    bs = Surface(body)
    for s, side in ((1, 'L'), (-1, 'R')):
        cr.add(*fused([tube([(s * .09, 0, .24), (s * .095, -.005, .1), (s * .095, -.015, .05)], [.085, .06, .055])], .012, 260), fur, 'leg' + side)
        cr.add(*blob((s * .097, -.04, .035), .062, .082, .038, 2), light, 'leg' + side)
        cr.add(*fused([tube([(s * .1, -.02, .39), (s * .2, -.05, .31), (s * .25, -.07, .26)], [.052, .042, .038])], .011, 240), fur, 'arm' + side)
        cr.add(*blob((s * .262, -.075, .245), .048, .048, .042, 2), light, 'arm' + side)
    # chest ruff: a fan of soft locks under the bow
    for x, z, ln in ((0, .33, .12), (.05, .35, .1), (-.05, .35, .1), (.095, .375, .07), (-.095, .375, .07)):
        p, _ = bs.drop(V(x, -5, z + .02), V(0, 1, 0), .01)
        cr.add(*tube([p + V(0, .02, .035), p + V(0, -.012, -.01), p + V(x * .25, -.005, -ln * .75)], [.04, .034, .004], 8, 4, .55), light, 'body')

    head = fused([
        blob((0, -.02, .62), .225, .19, .195),
        blob((0, -.1, .555), .15, .11, .09),
        blob((.15, -.01, .565), .1, .085, .075), blob((-.15, -.01, .565), .1, .085, .075),
    ], .013, 2000)
    cr.add(*head, fur, 'head')
    hs = Surface(head)
    cr.add(*hs.patch([(.6, .03), (.585, .075), (.565, .17), (.54, .2), (.51, .16), (.475, .09), (.455, .02)], front, .005, 20), light, 'head')
    for s in (1, -1):
        for z, out in ((.6, .06), (.56, .075), (.515, .06)):  # cheek tufts
            cr.add(*tube([(s * .17, -.01, z), (s * (.2 + out * .5), 0, z - .008), (s * (.205 + out), .01, z - .005)], [.04, .028, .003], 8, 4, .6), fur if z > .52 else light, 'head')
        eye(cr, hs, s * .088, .628, .048, .058, gold, dark, 'head')
        cr.add(*hs.disc(s * .075, .718, .028, .017, front, .006, tilt=s * .45), light, 'head')  # brow dot
        # ears
        base, peak = V(s * .13, -.01, .75), V(s * .235, .01, 1.02)
        cr.add(*tube([base, base.lerp(peak, .5) + V(s * .012, 0, 0), peak], [.095, .072, .004], 12, 5, .5), fur, 'head')
        inner = [base.lerp(peak, k) + V(0, -.046 * (1 - k * .75), 0) for k in (.16, .5, .86)]
        cr.add(*tube(inner, [.052, .04, .003], 10, 5, .35), deep, 'head')
        for dx, k in ((-.028, .42), (.022, .34), (0, .5)):
            a = base.lerp(peak, .2) + V(s * dx, -.055, 0)
            cr.add(*tube([a, base.lerp(peak, k) + V(s * dx * 1.2, -.055, 0)], [.016, .002], 6, 3, .4), tip, 'head')
    cr.add(*blob((0, -.214, .582), .026, .016, .018, 2), dark, 'head')
    for s in (1, -1):  # smile
        cr.add(*tube([hs.drop(*front(s * u, v), .006)[0] for u, v in ((0, .555), (.02, .538), (.048, .552))], [.0045, .0055, .0035], 6, 4), dark, 'head')
    cr.add(*tube([(0, -.214, .57), hs.drop(*front(0, .555), .006)[0]], [.0045, .0045], 6, 2), dark, 'head')
    # the forehead gem
    g, _ = hs.drop(*front(0, .728), .012)
    cr.add([g + V(0, 0, .062), g + V(.038, .006, 0), g + V(0, 0, -.052), g + V(-.038, .006, 0), g + V(0, -.026, .004)],
           [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], '6ff5e0', 'head', glow=True, sharp=10)

    # coral collar and bow
    ring = [V(.118 * math.cos(a), .108 * math.sin(a), .425) for a in (2 * math.pi * i / 16 for i in range(17))]
    cr.add(*tube(ring, [.022, .022], 8, 2), coral, 'body')
    knot = V(0, -.135, .418)
    cr.add(*blob(knot, .03, .026, .028, 2), coral, 'body')
    for s in (1, -1):
        cr.add(*fan([knot, knot + V(s * .085, .004, .042), knot + V(s * .1, .006, 0), knot + V(s * .085, .004, -.038)], (0, 1, 0), .018), coral, 'body', sharp=30)
        cr.add(*fan([knot, knot + V(s * .055, -.004, -.1), knot + V(s * .018, -.004, -.092)], (0, 1, 0), .014), coral, 'body', sharp=30)

    # the big cloud tail, white at the tip
    path = [(0, .12, .2), (.05, .28, .18), (.13, .42, .3), (.17, .44, .47), (.17, .41, .52)]
    tw = tail_weights(path, ['tail1', 'tail2'])
    cr.add(*fused([tube(path, [.05, .1, .14, .12, .06], 12)], .016, 1100), fur, tw)
    cr.add(*fused([tube([(.17, .44, .47), (.175, .41, .56), (.165, .36, .645)], [.14, .098, .004], 14)], .012, 500), light, 'tail2')
    for i in range(7):  # ragged locks where the white meets the blue
        a = 2 * math.pi * i / 7
        at = V(.17, .44, .47) + V(math.cos(a), math.sin(a) * .9, math.sin(a) * -.3) * .122
        cr.add(*tube([at + V(0, -.004, .035), at + V(math.cos(a) * .012, math.sin(a) * .012, -.06)], [.045, .003], 8, 3, .6), light, 'tail2')
    for off in ((.09, -.01, .47), (-.01, .02, .5), (.04, -.07, .48)):
        a = V(.17, .43, .46)
        cr.add(*tube([a, a.lerp(a + V(*off) - V(.04, .02, .42), 1) + V(0, 0, .06)], [.06, .004], 8, 4, .6), light, 'tail2')
    return cr


# --- Mossback: a gentle stone golem --------------------------------------------------------------

def mossback():
    cr = Creature('Mossback')
    stone, dark, moss, moss2, leaf, pink, rim = '9d938a', '6f6660', '7fb24a', '95c455', '57923c', 'ff9fb8', '6b7078'
    cr.bone('root', (0, 0, 0))
    cr.bone('body', (0, 0, .55), 'root')
    cr.bone('head', (0, -.02, 1.62), 'body')
    for s, side in ((1, 'L'), (-1, 'R')):
        cr.bone('arm' + side, (s * .6, 0, 1.45), 'body')
        cr.bone('leg' + side, (s * .25, 0, .55), 'root')

    body = fused([blob((0, 0, 1.14), .53, .42, .67, 4), blob((0, .03, 1.5), .46, .37, .42, 4)], .032, 1500, 2)
    body = rocky(body, .012)
    cr.add(*body, stone, 'body', sharp=28)
    bs = Surface(body)
    # sunken face: a smooth plate with a brow ledge
    cr.add(*bs.patch([(1.74, .1), (1.71, .2), (1.63, .255), (1.52, .26), (1.43, .22), (1.38, .13), (1.36, .03)], front, .012, 16), 'aaa097', 'body', sharp=50)
    brim = [bs.drop(*front(x, z), .014)[0] for x, z in ((-.29, 1.45), (-.3, 1.6), (-.2, 1.73), (0, 1.775), (.2, 1.73), (.3, 1.6), (.29, 1.45))]
    cr.add(*tube(brim, [.022, .036, .045, .048, .045, .036, .022], 6, 3), stone, 'body', sharp=28)
    for s in (1, -1):
        cr.add(*bs.disc(s * .115, 1.575, .052, .082, front, .03), '6ff5e0', 'body', glow=True)
        cr.add(*bs.disc(s * .1, 1.605, .016, .024, front, .038, n=8, rings=1), 'ffffff', 'body', glow=True)
    cr.add(*tube([bs.drop(*front(x, z), .026)[0] for x, z in ((-.07, 1.47), (-.03, 1.448), (0, 1.444), (.03, 1.448), (.07, 1.47))], [.008, .012, .012, .012, .008], 6, 3), '4a423e', 'body')

    # rune core in the chest
    c, _ = bs.drop(*front(0, 1.04), 0)
    y = c.y
    ring = [V(.175 * math.cos(a), y - .035, 1.04 + .175 * math.sin(a)) for a in (2 * math.pi * i / 20 for i in range(21))]
    cr.add(*tube(ring, [.045, .045], 8, 2), rim, 'body', sharp=30)
    cr.add(*fan([V(0, y - .02, 1.04)] + [V(.16 * math.cos(a), y - .02, 1.04 + .16 * math.sin(a)) for a in (2 * math.pi * i / 20 for i in range(21))], (0, 1, 0), .06), '34505c', 'body')
    cr.add(*star(V(0, y - .065, 1.04), .15, depth=.22), '6ff5e0', 'body', glow=True, sharp=10)

    # cracks
    for pts in (((-.3, 1.33), (-.34, 1.22), (-.29, 1.15), (-.33, 1.04)), ((.36, .82), (.27, .76), (.29, .66)), ((.1, 1.34), (.19, 1.28), (.17, 1.22)), ((-.14, .72), (-.2, .65), (-.17, .58))):
        cr.add(*tube([bs.drop(*front(x, z), .002)[0] for x, z in pts], [.004, .01, .009, .002][:len(pts)], 5, 2), dark, 'body')

    for s, side in ((1, 'L'), (-1, 'R')):
        leg = 'leg' + side
        cr.add(*rocky(fused([tube([(s * .24, 0, .6), (s * .26, 0, .3), (s * .27, 0, .16)], [.2, .17, .175], 8)], .03, 220, 1), .008, 3), stone, leg, sharp=28)
        cr.add(*rocky(fused([blob((s * .28, -.06, .09), .2, .25, .1)], .03, 180, 1), .006, 5), stone, leg, sharp=28)
        for dx in (-.09, 0, .09):
            cr.add(*rocky(blob((s * .28 + dx, -.27, .06), .048, .07, .05, 2), .004, 7), stone, leg, sharp=28)
        arm = 'arm' + side
        cr.add(*rocky(fused([blob((s * .58, 0, 1.44), .21, .23, .22), tube([(s * .6, 0, 1.42), (s * .72, -.01, 1.14)], [.17, .14], 8)], .03, 330, 1), .01, 11), stone, arm, sharp=28)
        fore = fused([tube([(s * .73, -.02, 1.14), (s * .79, -.04, .92), (s * .8, -.06, .7)], [.16, .235, .2], 9)], .032, 420, 1)
        cr.add(*rocky(fore, .012, 13), stone, arm, sharp=28)
        cr.add(*rocky(blob((s * .8, -.06, .56), .17, .19, .15, 3), .012, 17), stone, arm, sharp=28)
        for i, dy in enumerate((-.14, -.045, .05)):
            cr.add(*rocky(blob((s * (.74 + .01 * i), dy - .07, .46), .085, .055, .085, 2), .006, i), stone, arm, sharp=28)
        cr.add(*rocky(blob((s * .65, -.17, .58), .07, .085, .1, 2), .006, 19), stone, arm, sharp=28)
        cr.add(*tube([(s * .87, -.265, .98), (s * .82, -.285, .88), (s * .86, -.275, .8)], [.004, .012, .003], 5, 2), dark, arm)

    # moss mantle: leaves laid in shingle rows over head, shoulders and back
    mantle = fused([blob((0, .09, 1.62), .46, .36, .34, 3), blob((.56, .02, 1.56), .25, .27, .19, 3), blob((-.56, .02, 1.56), .25, .27, .19, 3), blob((0, .26, 1.36), .4, .24, .36, 3)], .035, 1100, 2)
    trim = [(v, f) for v, f in [mantle]]
    verts, faces = mantle
    keep = []  # the face must stay clear
    for f in faces:
        m = sum((verts[i] for i in f), Vector()) / len(f)
        if not (m.y < -.08 and abs(m.x) < .34 and m.z < 1.8):
            keep.append(f)

    def over(bone_of):
        return lambda p: {bone_of(p): 1.0}
    shoulder = over(lambda p: 'armL' if p.x > .52 else 'armR' if p.x < -.52 else 'body')
    cr.add(verts, keep, moss, shoulder, sharp=70)
    ms = BVHTree.FromPolygons(verts, keep)
    n = 190
    for i in range(n):  # leaves spread evenly, hanging down the surface
        zz = 1 - 2 * (i + .5) / n
        a = i * 2.399963
        d = V(math.sqrt(1 - zz * zz) * math.cos(a), math.sqrt(1 - zz * zz) * math.sin(a), zz)
        side = 0 if abs(d.x) < .75 or zz > .5 else (1 if d.x > 0 else -1)
        o = V(side * .56, .02, 1.56) if side else V(0, .14, 1.52)
        hit, nrm, _, _ = ms.ray_cast(o + d * 2, -d)
        if hit is None or nrm.dot(d) < 0 or (hit.y < -.02 and abs(hit.x) < .36 and hit.z < 1.82):
            continue
        down = (V(0, 0, -1) + nrm * nrm.z).normalized() if abs(nrm.z) < .95 else V(d.x, d.y, 0).normalized()
        across = nrm.cross(down).normalized()
        p = hit + nrm * .018
        leafpts = [p - down * .06, p - down * .02 + across * .075, p + down * .055 + across * .045 + nrm * .02, p + down * .105 + nrm * .035,
                   p + down * .055 - across * .045 + nrm * .02, p - down * .02 - across * .075]
        cr.add(*fan(leafpts, nrm, .022), (moss2, moss, moss, leaf)[i % 4] if hit.z < 1.5 else (moss2, moss)[i % 2], shoulder, sharp=40)
    for x, yy, z in ((.54, -.14, 1.72), (-.48, -.16, 1.72), (.2, .5, 1.56), (-.3, .46, 1.3), (.04, .5, 1.12), (.38, .34, 1.72), (-.16, -.19, 1.92), (-.58, .08, 1.74)):
        hit, nrm, _, _ = ms.find_nearest(V(x, yy, z))
        p = hit + nrm * .042
        t = nrm.orthogonal().normalized()
        b = nrm.cross(t)
        for k in range(5):
            a = 2 * math.pi * k / 5
            d = t * math.cos(a) + b * math.sin(a)
            cr.add(*fan([p, p + d * .03 + nrm.cross(d) * .022, p + d * .056, p + d * .03 - nrm.cross(d) * .022], nrm, .012), pink, shoulder, sharp=30)
        cr.add(*blob(p + nrm * .012, .016, .016, .016, 1), 'ffd966', shoulder)
    # the sprout
    cr.add(*tube([(0, .02, 1.9), (-.01, .02, 2.06), (0, .01, 2.2)], [.03, .022, .018], 8), moss2, 'head')
    for s in (1, -1):
        base = V(0, .01, 2.2)
        pts = [base, base + V(s * .07, -.02, .1), base + V(s * .19, -.015, .15), base + V(s * .27, 0, .13), base + V(s * .19, .012, .05), base + V(s * .08, .006, .012)]
        cr.add(*fan(pts, (0, 1, .25), .022), moss2 if s > 0 else moss, 'head', sharp=35)
        cr.add(*tube([base, base + V(s * .12, -.028, .085), base + V(s * .23, -.015, .125)], [.009, .007, .002], 5, 3), leaf, 'head')
    return cr


# --- Astraeon: a young star dragon ----------------------------------------------------------------

def astraeon():
    cr = Creature('Astraeon')
    scale, deep, belly, seam, muzzle = '6a4fc4', '3a2b7d', 'f3e6ff', 'b9a6dc', 'eee4fb'
    gold, gold2, eyes, dark, membrane, violet = 'e6b34c', 'f6cd6c', 'ffcf4a', '1d1838', '2f2a6b', '8a63e0'
    cr.bone('root', (0, 0, 0))
    cr.bone('body', (0, 0, .95), 'root')
    cr.bone('head', (0, -.04, 2.05), 'body')
    for s, side in ((1, 'L'), (-1, 'R')):
        cr.bone('arm' + side, (s * .42, -.04, 1.75), 'body')
        cr.bone('leg' + side, (s * .28, 0, .9), 'root')
        cr.bone('wing' + side, (s * .24, .32, 1.95), 'body')
    cr.bone('tail1', (0, .35, .75), 'body')
    cr.bone('tail2', (0, .85, .38), 'tail1')
    cr.bone('tail3', (0, 1.3, .42), 'tail2')

    body = fused([blob((0, .02, 1.12), .47, .4, .55, 4), blob((0, 0, 1.55), .37, .31, .46, 4), blob((0, -.02, 1.95), .25, .23, .3, 3)], .034, 3200)
    cr.add(*body, scale, 'body')
    bs = Surface(body)
    plates = [(2.06, .13), (1.92, .17), (1.72, .22), (1.52, .25), (1.32, .29), (1.12, .31), (.92, .27), (.76, .18), (.66, .07)]
    rows = []
    for (z0, w0), (z1, w1) in zip(plates, plates[1:]):
        rows += [(z0 + (z1 - z0) * k / 3, w0 + (w1 - w0) * k / 3) for k in range(3)]
    cr.add(*bs.patch(rows + [plates[-1]], front, .012, 16), belly, 'body')
    for z, w in plates[1:-1]:
        cr.add(*tube([bs.drop(*front(u * w, z - .02 * (1 - u * u)), .02)[0] for u in (-.99, -.6, -.2, .2, .6, .99)], [.006, .011, .012, .012, .011, .006], 5, 2), seam, 'body')

    head = fused([
        blob((0, -.03, 2.47), .41, .36, .37, 4),
        blob((0, .02, 2.2), .2, .19, .2),
        blob((0, -.3, 2.34), .23, .2, .16),
    ], .026, 3200)
    cr.add(*head, scale, 'head')
    hs = Surface(head)
    snout = fused([blob((0, -.36, 2.31), .235, .2, .15, 4), blob((0, -.3, 2.24), .19, .16, .1, 3)], .02, 1100)
    cr.add(*snout, muzzle, 'head')
    ss = Surface(snout)
    for s in (1, -1):
        cr.add(*ss.disc(s * .075, 2.375, .022, .016, front, .006, n=10, rings=1), '5b4a82', 'head')
        eye(cr, hs, s * .16, 2.545, .082, .092, eyes, dark, 'head', tilt=s * .12)
        brow = [hs.drop(*front(s * x, z), .014)[0] for x, z in ((.07, 2.66), (.16, 2.7), (.27, 2.66))]
        cr.add(*tube(brow, [.012, .022, .006], 6, 4), deep, 'head')
        f0, _ = ss.drop(*front(s * .085, 2.215), .0)
        cr.add(*tube([f0 + V(0, -.006, .01), f0 + V(0, -.014, -.075)], [.03, .002], 8, 3), 'ffffff', 'head')
        cr.add(*tube([(s * .2, .02, 2.74), (s * .3, .08, 2.94), (s * .34, .2, 3.08), (s * .32, .32, 3.15)], [.115, .09, .055, .004], 10, 6), gold, 'head')
    cr.add(*tube([ss.drop(*front(x, z), .006)[0] for x, z in ((-.15, 2.265), (-.08, 2.225), (0, 2.245), (.08, 2.225), (.15, 2.265))], [.006, .009, .009, .009, .006], 6, 4), '5b4a82', 'head')
    st, _ = hs.drop(*front(0, 2.71), .02)
    cr.add(*star(st, .11, V(0, -1, .28), depth=.25), '6ff5e0', 'head', glow=True, sharp=10)

    for s, side in ((1, 'L'), (-1, 'R')):
        arm = 'arm' + side
        cr.add(*fused([tube([(s * .3, -.02, 1.76), (s * .56, -.08, 1.5), (s * .71, -.13, 1.27)], [.16, .115, .1])], .022, 620), scale, arm)
        cr.add(*blob((s * .735, -.14, 1.22), .11, .11, .105, 3), scale, arm)
        for dx, dy in ((-.06, -.075), (.015, -.09), (.085, -.05)):
            a = V(s * (.735 + dx), -.14 + dy, 1.17)
            cr.add(*tube([a, a + V(s * .012, -.03, -.085), a + V(s * .016, -.02, -.13)], [.034, .022, .002], 8, 3), gold2, arm)
        leg = 'leg' + side
        cr.add(*fused([blob((s * .28, .03, .78), .23, .26, .34), tube([(s * .31, .02, .62), (s * .33, -.02, .3), (s * .33, -.05, .16)], [.16, .13, .13])], .024, 850), scale, leg)
        cr.add(*blob((s * .34, -.13, .1), .17, .23, .105, 3), scale, leg)
        for dx in (-.095, 0, .095):
            a = V(s * .34 + dx, -.31, .075)
            cr.add(*tube([a, a + V(0, -.08, -.02), a + V(0, -.13, -.055)], [.047, .03, .003], 8, 3), gold2, leg)

    # wings: violet arm bones, a starry dark membrane in front, bright violet behind
    for s, side in ((1, 'L'), (-1, 'R')):
        wing = 'wing' + side
        P = lambda x, z, y=.0: V(s * x, .42 + x * .16 + y, z)
        root, elbow, top = P(.2, 1.98, -.08), P(.72, 2.55), P(1.12, 3.02)
        tips = [P(1.82, 2.7), P(1.72, 1.72), P(1.2, 1.38), P(.72, 1.22)]
        hollow = [P(1.56, 2.16), P(1.38, 1.7), P(.98, 1.5), P(.48, 1.45)]
        edge = [top, tips[0], hollow[0], tips[1], hollow[1], tips[2], hollow[2], tips[3], hollow[3], P(.24, 1.4)]
        hub = elbow
        for col, dy in ((membrane, -.012), (violet, .012)):
            pts = [hub + V(0, dy, 0)] + [p + V(0, dy, 0) for p in edge] + [root + V(0, dy, 0)]
            cr.add(*fan(pts, (0, 1, 0), .02), col, wing, sharp=30)
        cr.add(*tube([root, elbow, top], [.075, .06, .045], 8), scale, wing)
        for t in tips[:3]:
            cr.add(*tube([top, top.lerp(t, .5) + V(0, 0, .04), t], [.042, .03, .008], 6, 4), scale, wing)
        cr.add(*blob(top + V(0, 0, .03), .05, .05, .06, 2), violet, wing)
        for x, z, r in ((1.36, 2.3, .055), (1.5, 1.98, .03), (1.04, 1.78, .032), (.86, 2.1, .022), (1.2, 2.62, .026), (.66, 1.66, .024), (1.6, 2.5, .02)):
            cr.add(*star(P(x, z, -.04), r, depth=.2), '6ff5e0', wing, glow=True, sharp=10)

    # tail: thick at the hips, star-tipped, with a cream underside and gold spines
    path = [(0, .22, .86), (0, .62, .5), (0, 1.04, .3), (.08, 1.42, .34), (.2, 1.66, .56), (.3, 1.74, .84)]
    tw = tail_weights(path, ['tail1', 'tail2', 'tail3'])
    cr.add(*fused([tube(path, [.3, .235, .17, .115, .07, .036], 12, 6)], .026, 1500), scale, tw)
    under = [V(*q) + V(0, 0, -r * .5) for q, r in zip(path[:4], (.3, .235, .17, .115))]
    cr.add(*tube(under, [.21, .17, .12, .06], 12, 6, .62), belly, tw)
    end = V(.3, 1.74, .86)
    cr.add(*star(end + V(0, 0, .13), .2, V(.35, -.6, .1), pinch=.3, depth=.3), gold2, 'tail3', sharp=10)
    # spines down the back
    for z, sz in ((2.2, .085), (1.92, .1), (1.62, .11), (1.32, .1)):
        hit, nrm = bs.drop(*back(0, z), .0) if z < 2.1 else hs.drop(*back(0, z), .0)
        cr.add(*tube([hit - nrm * .03, hit + nrm * sz * .8 + V(0, 0, sz * .35), hit + nrm * sz + V(0, 0, sz * .8)], [sz * .62, sz * .3, .003], 8, 3, .55), gold, 'body' if z < 2.1 else 'head')
    return cr


# --- assembly, export, preview --------------------------------------------------------------------

def material(name, emissive=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = .72
    col = nt.nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Color'
    nt.links.new(col.outputs[0], bsdf.inputs['Base Color'])
    if emissive:
        bsdf.inputs['Emission Color'].default_value = linear('6ff5e0')
        bsdf.inputs['Emission Strength'].default_value = .75
    return m


def assemble(cr):
    arm_data = bpy.data.armatures.new(cr.name)
    arm = bpy.data.objects.new(cr.name, arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (head, parent) in cr.bones.items():
        b = arm_data.edit_bones.new(name)
        b.head, b.tail = head, head + V(0, 0, .1)
        b.roll = 0
        if parent:
            b.parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')

    mats = [material(cr.name), material(cr.name + 'Glow', True)]
    meshes = []
    for i, (verts, faces, colour, glow, weights, sharp) in enumerate(cr.parts):
        bm = bmesh.new()
        vs = [bm.verts.new(v) for v in verts]
        for f in faces:
            f = tuple(dict.fromkeys(f))
            if len(f) > 2:
                try:
                    bm.faces.new([vs[k] for k in f])
                except ValueError:
                    pass
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        for f in bm.faces:
            f.smooth = True
            f.material_index = 1 if glow else 0
        me = bpy.data.meshes.new(f'p{i}')
        bm.to_mesh(me)
        bm.free()
        for m in mats:
            me.materials.append(m)
        me.set_sharp_from_angle(angle=math.radians(sharp))
        ob = bpy.data.objects.new(f'p{i}', me)
        bpy.context.scene.collection.objects.link(ob)
        rgba = linear(colour)
        attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for d in attr.data:
            d.color = rgba
        groups = {}
        for v in me.vertices:
            for b, w in weights(v.co).items():
                assert b in cr.bones, b
                groups.setdefault(b, []).append((v.index, w))
        for b, lst in groups.items():
            g = ob.vertex_groups.new(name=b)
            for vi, w in lst:
                g.add([vi], w, 'REPLACE')
        meshes.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = cr.name + 'Body'
    me = ob.data

    # soft contact shading, as on the heroes
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    dirs = []
    for i in range(24):
        z = 1 - (i + .5) / 24 * 2
        a, r = i * 2.399963, math.sqrt(1 - z * z)
        dirs.append(V(r * math.cos(a), r * math.sin(a), z))
    reach = max(ob.dimensions) * .05
    col = me.color_attributes['Color']
    shade = []
    for v in me.vertices:
        hit = tot = 0
        for d in dirs:
            k = d.dot(v.normal)
            if k > .1:
                tot += k
                h = tree.ray_cast(v.co + v.normal * reach * .03, d, reach)
                if h[0] is not None:
                    hit += k * (1 - h[3] / reach)
        shade.append(.72 + .28 * min(1, (1 - (hit / tot if tot else 0)) * 1.15))
    for v, a in zip(me.vertices, shade):
        c = col.data[v.index].color
        col.data[v.index].color = (c[0] * a, c[1] * a, c[2] * a, 1)
    me.color_attributes.active_color = col

    ob.parent = arm
    ob.modifiers.new('Armature', 'ARMATURE').object = arm
    print('BUDGET', cr.name, sum(len(p.vertices) - 2 for p in me.polygons), 'tris', tuple(round(d, 2) for d in ob.dimensions))
    return ob


def preview(cr, ob, folder):
    """Front, side and back, like the turnaround sheets."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    sh = scene.display.shading
    sh.light, sh.color_type, sh.show_shadows, sh.show_cavity = 'STUDIO', 'VERTEX', False, False
    scene.view_settings.view_transform = 'Standard'
    scene.render.film_transparent = False
    world = bpy.data.worlds.new('w')
    world.color = (.42, .45, .48)
    scene.world = world
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('c', cam)
    scene.collection.objects.link(co)
    scene.camera = co
    pts = [v.co for v in ob.data.vertices]
    zmax = max(p.z for p in pts)
    span = max(max(p.x for p in pts) - min(p.x for p in pts), max(p.y for p in pts) - min(p.y for p in pts), zmax) * 1.12
    scene.render.resolution_x = scene.render.resolution_y = 640
    cam.ortho_scale = span
    for view, d in (('front', V(0, -1, 0)), ('side', V(1, 0, 0)), ('back', V(0, 1, 0)), ('three', V(.6, -.8, .25))):
        mid = V(0, (max(p.y for p in pts) + min(p.y for p in pts)) / 2 if view == 'side' else 0, zmax / 2)
        co.location = mid + d.normalized() * 20
        co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(folder, f'{cr.name}_{view}.png')
        bpy.ops.render.render(write_still=True)


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for make in (nimbi, mossback, astraeon):
    cr = make()
    ob = assemble(cr)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'Summon_{cr.name}_v1.glb'), export_format='GLB', export_animations=False,
                              export_vertex_color='MATERIAL', export_influence_nb=4, export_yup=True, export_apply=False)
    if args:
        preview(cr, ob, args[0])
