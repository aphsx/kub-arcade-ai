"""Paints the one-row swatch textures of Mirelle's staff and spellbook. Used by build_summoner_weapons.py.

    python scripts/blender/summoner_weapon_atlas.py <out-dir>
"""
import sys

try:
    from PIL import Image
except ImportError:  # Blender's Python only reads the swatch names
    Image = None

# name: (sRGB, metallic, roughness). Gold, teal and coral follow the character sheet, the rest the weapon concept.
COLORS = {
    'gold': ((226, 178, 88), .3, .38), 'gold_light': ((240, 206, 132), .25, .38), 'gold_dark': ((176, 126, 64), .3, .48),
    'wood': ((142, 88, 56), 0, .65), 'wood_dark': ((104, 62, 44), 0, .7), 'wrap': ((38, 122, 130), 0, .8), 'wrap_dark': ((26, 84, 96), 0, .85),
    'rune': ((111, 245, 224), 0, .15), 'rune_light': ((178, 255, 240), 0, .12), 'rune_dark': ((66, 200, 196), 0, .18),
    'coral': ((244, 112, 84), 0, .6), 'coral_dark': ((202, 80, 62), 0, .75),
    'cover': ((22, 84, 98), 0, .6), 'cover_dark': ((20, 70, 84), 0, .7), 'page': ((250, 240, 220), 0, .85), 'page_line': ((216, 198, 170), 0, .9),
}


def main(out):
    color, mr = Image.new('RGB', (len(COLORS) * 16, 16)), Image.new('RGB', (len(COLORS) * 16, 16))
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        color.paste(rgb, (i * 16, 0, i * 16 + 16, 16))
        mr.paste((255, int(rough * 255), int(metal * 255)), (i * 16, 0, i * 16 + 16, 16))
    color.save(out + '/summoner_weapon_color.png')
    mr.save(out + '/summoner_weapon_mr.png')


if __name__ == '__main__':
    main(sys.argv[1])
