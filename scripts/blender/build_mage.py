"""Models Lyra the Mage on the Riftborn rig (Blender 5, headless).

    python scripts/blender/mage_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_mage.py -- <tmp> scripts/assets/riftborn-mage-mesh.glb [head,outfit,limbs]

Traced from docs/concepts/characters/mage-sheet.webp; coordinates are explained in mage_common.py.
The optional last argument builds only the named modules, for quick looks.
"""
import importlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mage_common import finish_mage

ARGS = sys.argv[sys.argv.index('--') + 1:]
TMP, OUT = ARGS[:2]
for name in (ARGS[2] if len(ARGS) > 2 else 'head,outfit,limbs').split(','):
    importlib.import_module('mage_' + name).build()
finish_mage(OUT, TMP)
