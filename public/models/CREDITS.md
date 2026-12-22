# 3D assets

- Nature Kit by [Kenney](https://kenney.nl/assets/nature-kit) — CC0
- Fantasy Town Kit by [Kenney](https://kenney.nl/assets/fantasy-town-kit) — CC0
- KayKit Adventurers 2.0 + Skeletons 1.1 + Fantasy Weapons Bits 1.0 (Free) by [Kay Lousberg](https://www.kaylousberg.com) — CC0 (`kaykit/`: player classes, skeleton monsters, 25 fantasy weapon/shield models in `kaykit/weapons/`, Rig_Medium animations)
- Dragon Evolved from [Ultimate Monsters](https://quaternius.com/packs/ultimatemonsters.html) by [Quaternius](https://quaternius.com) — CC0 (`quaternius/Dragon_Evolved.glb`, Elder Wyvern boss; recoloured red in-game)
- Stylized Nature MegaKit (standard) by [Quaternius](https://quaternius.com/packs/stylizednaturemegakit.html) — CC0 (`quaternius/nature/`: Ghibli-style hand-painted trees, bushes, flowers, rocks and grass; replaces the Kenney Nature trees/rocks/bushes in `ASSET_URLS`, normalised to the old sizes via `PROP_FIT`)
- Medieval Village MegaKit (standard) by [Quaternius](https://quaternius.com/packs/medievalvillagemegakit.html) — CC0 (`quaternius/village/`: modular plaster/brick walls, timber corners, doors, windows, round-tile roofs, chimney; assembled into Sunhaven houses by `src/game/rendering/world/medievalHouse.ts`)
- Rootwoken Skeleton Pair 0.1.1 by [Flaapjan](https://flaapjan.itch.io/rootwoken-skeleton-pair) — Free personal/commercial license (`rootwoken/basic_skeleton.glb`, `rootwoken/skeleton_swordsman.glb` + 18 embedded animations)
- Riftborn Knight (`riftborn/Knight_v13.glb`) — original model made for this project; own skeleton with idle, walk, run, combat and death clips. Replaces the KayKit Knight as the player class model
- Riftborn weapon stances (`riftborn/Weapon_Clips_v4.glb`) — original animation clips made for this project, on the Knight's skeleton.
- Riftborn hero gaits (`riftborn/Hero_Gaits_v1.glb`) — original walk, run, strafe and dash clips made for this project, on the Knight's skeleton.
- Riftborn Warrior (`riftborn/Warrior_v3.glb`) — original model made for this project from the project's own character sheet; shares the Knight's skeleton and clips. Replaces the KayKit Barbarian as the player class model
- Riftborn Berserker and his axe (`riftborn/Berserker_v4.glb`, `riftborn/Berserker_Axe_v2.glb`) — original models made for this project from `docs/concepts/characters`; the body shares the Knight's skeleton, limbs and clips. The Warrior above is kept but not loaded by any class.
- Riftborn Assassin and his dagger (`riftborn/Assassin_v4.glb`, `riftborn/Assassin_Dagger_v1.glb`) — original models made for this project from `docs/concepts/characters`; the body shares the Knight's skeleton, limbs and clips.
- Riftborn Ranger and her bow (`riftborn/Ranger_v2.glb`, `riftborn/Ranger_Bow_v1.glb`) — original models made for this project from `docs/concepts/characters`; the body shares the Knight's skeleton, limbs and clips.
- Riftborn Mage and her staff (`riftborn/Mage_v5.glb`, `riftborn/Mage_Staff_v1.glb`) — original models made for this project from `docs/concepts/characters/mage-sheet.webp`; the body shares the Knight's skeleton and clips.
- Riftborn Summoner, her horn staff and spellbook (`riftborn/Summoner_v3.glb`, `riftborn/Summoner_Staff_v1.glb`, `riftborn/Summoner_Book_v1.glb`) — original models made for this project from `docs/concepts/characters/summoner-sheet.webp`; the body shares the Knight's skeleton, hands and clips.
- Riftborn summons Nimbi, Mossback and Astraeon (`riftborn/Summon_Nimbi_v1.glb`, `riftborn/Summon_Mossback_v1.glb`, `riftborn/Summon_Astraeon_v1.glb`) — original models made for this project from the turnaround sheets in `docs/concepts/characters`, built by `scripts/blender/build_summons.py`.
- Riftborn monsters (`riftborn/Monster_Goblin_v1.glb`, `riftborn/Monster_CrystalWolf_v1.glb`, `riftborn/Monster_ForestWolf_v1.glb` and `riftborn/Monster_FrostWolf_v2.glb` (repainted CrystalWolf), `riftborn/Monster_UndeadKnight_v1.glb`) — models from the project's own monster pack (`scripts/assets/MonsterPack.zip`), slimmed by `scripts/build-monsters.mjs`

Attribution appreciated, not required.
