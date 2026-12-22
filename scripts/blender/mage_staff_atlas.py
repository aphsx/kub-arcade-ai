"""Paints the one-row swatch textures of Lyra's star-ring staff. Used by build_mage_staff.py.

    python scripts/blender/mage_staff_atlas.py <out-dir>
"""
import sys

try:
    from PIL import Image
except ImportError:  # Blender's Python only reads the swatch names
    Image = None

# name: (sRGB, metallic, roughness). Gold follows the outfit; the violet is lifted so ACES does not sink it to black.
COLORS = {
    'gold': ((224, 178, 98), .35, .38), 'gold_light': ((252, 220, 140), .3, .34), 'gold_dark': ((172, 122, 66), .35, .46),
    'star': ((92, 212, 246), 0, .16), 'star_light': ((176, 242, 255), 0, .12), 'star_mid': ((126, 226, 252), 0, .14), 'star_dark': ((58, 158, 218), 0, .2),
    'shaft': ((104, 82, 178), 0, .55), 'inlay': ((150, 126, 220), 0, .45), 'shaft_dark': ((74, 58, 134), 0, .6),
    'wrap': ((78, 62, 122), 0, .82), 'wrap_dark': ((54, 42, 90), 0, .88),
}


def main(out):
    color, mr = Image.new('RGB', (len(COLORS) * 16, 16)), Image.new('RGB', (len(COLORS) * 16, 16))
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        color.paste(rgb, (i * 16, 0, i * 16 + 16, 16))
        mr.paste((255, int(rough * 255), int(metal * 255)), (i * 16, 0, i * 16 + 16, 16))
    color.save(out + '/mage_staff_color.png')
    mr.save(out + '/mage_staff_mr.png')


if __name__ == '__main__':
    main(sys.argv[1])
