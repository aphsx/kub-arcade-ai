# Horde survival game (AI Arcade entry)

A They Are Billions-style survival game for the AI Arcade hackathon on KUB Chain: build up, then survive the horde. Players can field soldiers made from designs that Creators publish and players own.

## Language

### Matches

**Map**:
The arena a Match is played on.
_Avoid_: Level, stage

**Match**:
One play of a Map, ending in Victory or defeat.
_Avoid_: Game, round, run, stage

**Build Phase**:
The first part of a Match, before the horde arrives, spent exploring, gathering and building.
_Avoid_: Preparation stage, exploration stage

**Horde Phase**:
The second part of a Match, in which Waves attack.
_Avoid_: Horde defense stage, defense stage

**Wave**:
One group of zombies sent during the Horde Phase.
_Avoid_: Attack, spawn

**Command Center**:
The player's core building, whose loss ends the Match in defeat.
_Avoid_: Base, HQ

**Victory**:
The end of a Match in which the Command Center still stands after the last Wave.
_Avoid_: Clearing the stage, win

**Resource**:
One of the eight things the player's economy runs on: Gold, Workers, Food, Energy, Wood, Stone, Iron and Oil.
_Avoid_: Currency, material

### Soldiers and ownership

**Class**:
A built-in soldier archetype that every player can train: Ranger, Rifleman, Sniper or Flamer.
_Avoid_: Unit type

**Zombie type**:
A kind of enemy in a Wave: Walker, Runner or Brute.
_Avoid_: Enemy class, monster

**Blueprint**:
A design for one Class, published by a Creator: a look plus stat changes that net to zero, with a price and a supply cap.
_Avoid_: Model, skin, template, design

**Variant**:
A player-owned NFT minted from a Blueprint. While it is in the Loadout, every soldier of its Class in the Match uses it.
_Avoid_: Unit NFT, soldier asset, skin

**Loadout**:
A player's pick of at most one owned Variant per Class, fixed when a Match starts.
_Avoid_: Deck, equipment

**Creator**:
Anyone who has published a Blueprint.
_Avoid_: Designer, artist, UGC author
