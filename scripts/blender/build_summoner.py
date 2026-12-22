"""Models Mirelle the Summoner on the Riftborn rig (Blender 5, headless).

    python scripts/blender/summoner_atlas.py <tmp>
    blender -b --factory-startup -P scripts/blender/build_summoner.py -- <tmp> scripts/assets/riftborn-summoner-mesh.glb [head|outfit]

Traced from docs/concepts/characters/summoner-sheet.webp; coordinates are explained in summoner_common.py.
The optional last argument builds only one half, for quick looks.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riftborn_kit import finish
import summoner_atlas as atlas
import summoner_head
import summoner_outfit

ARGS = sys.argv[sys.argv.index('--') + 1:]
TMP, OUT = ARGS[:2]
ONLY = ARGS[2] if len(ARGS) > 2 else None
if ONLY != 'outfit':
    summoner_head.build()
if ONLY != 'head':
    summoner_outfit.build()
finish('Summoner', list(atlas.COLORS), TMP + '/summoner_color.png', TMP + '/summoner_mr.png', OUT)
