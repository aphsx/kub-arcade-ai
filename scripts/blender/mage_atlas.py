"""Paints the Mage atlas: face and hair (mage_face.py), colour swatches, cloth and leather. Used by build_mage.py.

    python scripts/blender/mage_atlas.py <out-dir>

Colours are sampled from docs/concepts/characters/mage-sheet.webp, with the darkest ones lifted because the game's
ACES tone mapping sinks them to black.
"""
import os
import random
import sys

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:  # Blender's Python only reads the layout constants
    Image = ImageDraw = ImageFilter = None

SIZE, FACE, SWATCH = 1024, 640, 64
HAIR = (640, 0, 1024, 640)
TEX_Y, TEX = 768, 256  # four painted materials under the two rows of swatches
# name: (sRGB, metallic, roughness)
COLORS = {
    'skin': ((255, 222, 200), 0, .8), 'skin_dark': ((236, 172, 154), 0, .85),
    'robe': ((88, 68, 116), 0, .85), 'robe_dark': ((66, 52, 92), 0, .88), 'robe_in': ((60, 48, 88), 0, .92), 'robe_light': ((112, 88, 142), 0, .82),
    'panel': ((240, 236, 242), 0, .85), 'panel_dark': ((212, 202, 220), 0, .9),
    'gold': ((220, 176, 108), .3, .42), 'gold_light': ((250, 216, 138), .35, .36), 'gold_dark': ((172, 122, 66), .4, .46),
    'gem': ((112, 188, 226), .05, .25), 'gem_light': ((164, 222, 244), .05, .22), 'gem_dark': ((62, 128, 182), .05, .28),
    'belt': ((102, 166, 206), 0, .6), 'belt_dark': ((66, 122, 166), 0, .65), 'belt_light': ((134, 194, 226), 0, .55),
    'strap': ((116, 78, 76), 0, .68), 'strap_dark': ((82, 54, 58), 0, .75), 'hole': ((44, 40, 62), 0, .9),
    'glove': ((74, 62, 76), 0, .8), 'glove_dark': ((54, 45, 58), 0, .85), 'tights': ((82, 68, 86), 0, .8), 'tights_dark': ((60, 50, 66), 0, .85),
    'boot': ((82, 66, 92), 0, .62), 'boot_dark': ((62, 50, 76), 0, .7), 'sole': ((56, 46, 64), 0, .85), 'seam': ((58, 46, 74), 0, .95),
    'hair_in': ((146, 118, 172), 0, .85),
}
TEXTURED = ['robe', 'panel', 'boot', 'tights']
# height range (metres) painted over the square; a second range starts where the first one ends (robe: dress, then hat)
SPANS = {'robe': ((.48, 1.24), (1.24, 1.66)), 'panel': ((.48, 1.16),), 'boot': ((0, .36),), 'tights': ((.32, .76),)}
mix = lambda a, b, t: tuple(int(p + (q - p) * max(0, min(1, t))) for p, q in zip(a, b))


def paint_material(name, seed):
    """Soft painted folds: u across the body, v = height."""
    base = COLORS[name][0]
    rnd = random.Random(seed)
    n = TEX
    img = Image.new('RGB', (n, n), base)
    d = ImageDraw.Draw(img)
    for y in range(n):  # a little lighter at the top of each piece
        d.line([(0, y), (n, y)], fill=mix(mix(base, (255, 236, 255), .07), mix(base, (30, 20, 70), .10), y / n))
    strong = {'robe': (.24, .42, 40), 'panel': (.5, .13, 14), 'boot': (.18, .36, 24), 'tights': (.16, .30, 14)}[name]
    for light in (0, 1):
        m = Image.new('L', (n, n), 0)
        d = ImageDraw.Draw(m)
        for _ in range(strong[2]):
            x, y = rnd.uniform(-10, n), rnd.uniform(-20, n)
            ln = rnd.uniform(40, 130)
            d.line([(x, y), (x + rnd.uniform(-16, 16), y + ln)], fill=int(rnd.uniform(90, 210)), width=int(rnd.uniform(4, 11)))
        m = m.filter(ImageFilter.GaussianBlur(5))
        img.paste(Image.new('RGB', (n, n), mix(base, (255, 226, 255), strong[0]) if light else mix(base, (34, 22, 72), strong[1])), (0, 0), m)
    return img


def main(out):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import mage_face
    atlas = Image.new('RGB', (SIZE, SIZE), COLORS['skin'][0])
    atlas.paste(mage_face.paint_face(), (0, 0))
    atlas.paste(mage_face.paint_hair(), HAIR[:2])
    mr = Image.new('RGB', (SIZE, SIZE), (255, 204, 0))
    mr.paste((255, 128, 0), HAIR)
    for i, (rgb, metal, rough) in enumerate(COLORS.values()):
        x, y = (i % 16) * SWATCH, FACE + (i // 16) * SWATCH
        atlas.paste(rgb, (x, y, x + SWATCH, y + SWATCH))
        mr.paste((255, int(rough * 255), int(metal * 255)), (x, y, x + SWATCH, y + SWATCH))
    for i, name in enumerate(TEXTURED):
        atlas.paste(paint_material(name, i + 3), (i * TEX, TEX_Y))
        mr.paste((255, int(COLORS[name][2] * 255), 0), (i * TEX, TEX_Y, (i + 1) * TEX, SIZE))
    atlas.save(out + '/mage_color.png', optimize=True)
    mr.resize((256, 256), Image.NEAREST).save(out + '/mage_mr.png', optimize=True)


if __name__ == '__main__':
    main(sys.argv[1])
