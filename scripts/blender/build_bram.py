"""Bram: the head traced from berserker-head.webp on the original Warrior's body and outfit (Blender 5, headless).

    python scripts/blender/bram_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_bram.py -- <tmp> <out.glb>

build_warrior.py is only read: its outfit builders run here, its head and hair are left out.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
TMP, OUT = sys.argv[sys.argv.index('--') + 1:][:2]

path = os.path.join(HERE, 'build_warrior.py')
with open(path, encoding='utf8') as fh:
    source = fh.read()
cut = source.index('build_head()\nbuild_hair()\n')
warrior = {'__file__': path, '__name__': 'warrior'}
exec(compile(source[:cut], path, 'exec'), warrior)
for step in ('torso', 'belts', 'skirt', 'collar', 'shoulders', 'arms', 'legs'):
    warrior['build_' + step]()

from riftborn_kit import *  # noqa: E402,F403  (reloads the rig, so it comes after the Warrior's builders)
import bram_atlas as atlas  # noqa: E402
import riftborn_face as face  # noqa: E402


def face_uv(p, n):
    u, v = (172 + p.x / face.K - atlas.FACE_X0) / atlas.FACE_PX, (250 - (p.z - 1.207) / face.K - atlas.FACE_Y0) / atlas.FACE_PX
    if n.y < -.02 and .005 < u < .995 and .005 < v < .995:
        return u * FACE / SIZE, 1 - v * FACE / SIZE


face.build_skull(face_uv)
face.build_ears()
face.build_hair()
parts.extend({'weld': False, **p, 'uv': None} for p in warrior['parts'])
finish('Bram', warrior['NAMES'], TMP + '/bram_color.png', TMP + '/bram_mr.png', OUT, ao_low=.55)
