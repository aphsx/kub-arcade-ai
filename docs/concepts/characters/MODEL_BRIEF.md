# Riftborn: character model brief

Concept only, dated 2026-12-22. Nothing here is in the game yet. The images in this folder replace the earlier character sheets; do not use the old ones as reference.

## How to use this with another AI chat

Do **one character per chat**. Attach `<name>-turnaround.png` and `<name>-weapon-palette.png`, then paste this, followed by that character's section below:

> Build a game-ready 3D model of the character in the attached turnaround (front, left side, back). Match the silhouette, layers and colours from all three views, and use the hex values given. The style is a stylised semi-chibi anime JRPG hero, about 3.5 heads tall, with big eyes, clean rounded forms and chunky readable details. The black outlines and flat two-tone shading belong to the drawing only: do not model an outline and do not bake cel shading, because the game uses smooth PBR lighting. Model empty hands in an A-pose. Make weapons as separate objects. Before finishing, render front, side and back views, compare them with the reference and fix the differences.

## Technical spec (heroes)

| Item | Requirement |
|---|---|
| File | `.glb`, one skinned mesh, one material, colour atlas up to 1024x1024 |
| Skeleton | The 65 `mixamorig:*` joints of `scripts/assets/riftborn-knight-source.glb`, unchanged. **Do not add bones:** the build script rejects unknown joints |
| Rest pose | Same A-pose, joint positions and proportions as that file (about 1.59 m tall without hats or horns) |
| Cape, coat, long hair, scarf tails | Weight to the existing spine, hip, leg and head joints; leave clearance for running |
| Triangles | 60,000 at most, fewer is better (the current Knight has 56,792) |
| Animation | None in the body file. The build script adds the shared clips |
| Weapons | Separate `.glb` files, origin at the grip. The game attaches them to `handslot.r` and `handslot.l` |
| Never | Outline hulls, toon shaders, copied assets from other games |

Save the body as `scripts/assets/riftborn-<class>-mesh.glb`, then build it (raise the version on every rebuild, since model files are cached):

```bash
node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/<Class>_v1.glb scripts/assets/riftborn-<class>-mesh.glb
```

## Heroes

### Knight: Aldric

Reference: `knight-turnaround.png`, `knight-weapon-palette.png`

- **Look:** Kind, steady young man. Spiky chestnut hair, blue eyes. Silver breastplate with a gold sun crest, round pauldrons with gold rims, blue scarf with a gold clasp, split blue tunic, long blue cape with a large sun on the back, steel bracers and knee plates.
- **Weapon (separate mesh):** one-handed sword and a blue and white kite shield with the sun crest.
- **Palette:** skin #ffd9bd, hair #a5562f, eyes #2f7be0, cloth #2f68c8, cape #234f9e, steel #c5cfdd, gold #e6b34c, leather #7b4a2b, trousers #3b3f50
- **Skills (for poses and VFX later, do not model):** Q Lion Charge, E Sunwall, R Heavenfall. Already in the game.

### Berserker: Bram

Reference: `berserker-turnaround.png`, `berserker-weapon-palette.png`

- **Look:** Hot-blooded young man. Bright red spiky hair with glowing orange ember tips, amber eyes, two scars on his left cheek. Red shirt under a dark open vest, **asymmetric shoulders**: a spiked steel pauldron on his right and a plain leather one on his left. Double belt, red front tabard with an ember star, red scarf with two long torn tails, fingerless gloves.
- **Weapon (separate mesh):** two-handed double-bladed battle axe with ember-orange edges.
- **Palette:** skin #efbd98, hair #c9281e, ember #ff9a3d, eyes #ff9120, shirt #b02a2c, vest #38302f, scarf #e5442e, steel #767985, gold #dda143, leather #6b3d28, trousers #46393a
- **Skills (for poses and VFX later, do not model):** Q Hell Chain (fire chain pulls enemies in), E Blood Howl (roar, the axe ignites), R Worldsplitter (three slams, the ground splits).

### Mage: Lyra

Reference: `mage-turnaround.png`, `mage-weapon-palette.png`

- **Look:** Curious star witch, a young woman. Very long straight lavender hair to the hips, violet eyes. Tall bent witch hat with a gold band, cyan gem and a star hanging at the tip. Short dark capelet, purple robe dress with a scalloped gold hem, white front panel, wide bell sleeves, dark tights, purple boots with stars.
- **Weapon (separate mesh):** long staff: gold ring holding a cyan four-point star.
- **Palette:** skin #ffe2d2, hair #9a8be6, eyes #9a4dff, robe #4c3b99, dark #30265c, panel #efeaff, gold #e6b34c, star #66e2ff, boots #3a2d66, stocking #2b2448
- **Skills (for poses and VFX later, do not model):** Q Comet Lance, E Mirror Rift (blink, leaves an ice clone), R Falling Sky (a giant star falls).

### Ranger: Sylva

Reference: `ranger-turnaround.png`, `ranger-weapon-palette.png`

- **Look:** Cheerful wind elf, a young woman. Golden hair with a swept fringe and one high side ponytail **on her left**, long pointed ears, green eyes, one green and one cream hawk feather on her right. Green shoulder mantle and cloak with leaf-shaped torn hems, hood down, green vest over a cream shirt, leather bracers, tall boots, quiver on the back.
- **Weapon (separate mesh):** recurve bow with green hawk-wing limbs, plus one arrow.
- **Palette:** skin #f8cda9, hair #eab64f, eyes #1fa66a, vest #2f8f62, hood #1f6b4c, cream #f1ead7, gold #e6b34c, leather #7f4d2c, trousers #3c4a42, feather #55d596
- **Skills (for poses and VFX later, do not model):** Q Gale Volley (arrows return), E Hawk Vault (backflip, the hawk marks a target), R Stormwing (a storm hawk sweeps a line).

### Assassin: Kage

Reference: `assassin-turnaround.png`, `assassin-weapon-palette.png`

- **Look:** Quiet young man. Navy spiky hair with one magenta streak across his right eye, magenta eyes, black mask over nose and mouth. Navy long coat with torn, silver-trimmed tails split at the back, black inner layer, small dark shoulder guards, magenta scarf with two long tails, thigh straps.
- **Weapon (separate mesh):** pair of curved crescent daggers with magenta edges and ring pommels, one per hand.
- **Palette:** skin #f3d0bc, hair #2b2f4e, streak #f04a92, eyes #ff3f8e, coat #363a5e, dark #1f2034, scarf #e63e86, steel #9aa0bc, leather #4b3a58
- **Skills (for poses and VFX later, do not model):** Q Moon Fang (dash-through slash), E Shadow Swap (stealth, swap with a shadow), R Thousand Cuts (shadow clones, wounds burst together).

### Summoner: Mirelle

Reference: `summoner-turnaround.png`, `summoner-weapon-palette.png`

- **Look:** Warm, playful young woman who treats her monsters as family. White bob with mint tips and a mint forelock, amber eyes, gold circlet with a coral gem and two curved gold horns (a headpiece). Cream shoulder cape with a coral bow, teal robe with wide coral-trimmed sleeves, coral sash tied at the back with three charms (blue fox, brown golem, purple dragon), cream skirt, dark teal cape with a glowing summoning circle.
- **Weapon (separate mesh):** gold horn-shaped staff holding a rune crystal in the right hand; a teal spellbook with a clasp that floats beside her (its own object).
- **Palette:** skin #ffdcc8, hair #e9f4f0, mint #8fe0cf, eyes #ff9a3c, robe #167f86, deep #0f4f5c, cream #fbf3e1, coral #ff7f5e, gold #e6b34c, rune #6ff5e0, boots #8a5535
- **Skills (for poses and VFX later, do not model):** see the summons below.

## Summons

Each summon is its own `.glb` with its own small skeleton and these clips: Idle, Walk (Nimbi: Run), Attack, Hit, Spawn, Death. Origin on the floor between the feet, front facing +Z like the heroes. Several can be on screen at once, so keep them light. All three carry the same cyan rune colour, which can glow.

### Nimbi

Reference: `nimbi-turnaround.png`

- **Look:** small cloud fox with a big head, huge ears, a gem on the forehead, a coral collar with a gold bell and an oversized cloud-shaped tail with a white tip.
- **Size:** about 0.35 of a hero, 8,000 triangles at most.
- **Palette:** fur #69c4ee, light #f2fbff, tip #2f7fc4, eyes #ff9a3c, rune #6ff5e0, coral #ff7f5e
- **Role:** **Q, Nimbi Call:** calls a fox that rushes the nearest enemy and bites. Up to three at a time.

### Mossback

Reference: `mossback-turnaround.png`

- **Look:** gentle stone golem, egg-shaped body with a sunken face, very large forearms, short legs, moss over head, shoulders and back, small pink flowers, a sprout on top and a round rune in the chest.
- **Size:** about as tall as a hero (without the sprout) but twice as wide, 12,000 triangles at most.
- **Palette:** stone #9a8f86, dark #6d625f, moss #7fb24a, leaf #4f8a3a, rune #6ff5e0, eyes #6ff5e0, flower #ff9fb8, coral #ff7f5e
- **Role:** **E, Moss Guard:** rises between the summoner and the enemies, draws their attacks and gives nearby allies a shield.

### Astraeon

Reference: `astraeon-turnaround.png`

- **Look:** upright young star dragon, friendly but proud. Cream belly plates, gold horns, back spikes and star-tipped tail, large wings: dark starry membrane in front, bright violet on the back.
- **Size:** about 1.7 heroes tall, 20,000 triangles at most.
- **Palette:** scale #6a4fc4, deep #3a2b7d, belly #f3e6ff, wing #b06bff, membrane #2f2a6b, gold #e6b34c, eyes #ffcf4a, star #6ff5e0
- **Role:** **R, Astraeon Descends:** lands with an impact, breathes a sweep of starfire, then flies off.

**Passive, Soul Bond:** while a summon is alive, part of the damage taken goes to it. **Combo:** pressing E during R makes the dragon lift Mossback and drop it as a meteor.
