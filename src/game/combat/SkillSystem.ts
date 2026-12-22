import { SKILL_TUNING as T } from '@/game/combat/skillTuning'
import type { ClassId, MasteryPerkKey, ResourceType } from '@/game/types'

export function getSkillUnlockLevel(slot: 0 | 1 | 2): number {
  if (slot === 0) return 1
  if (slot === 1) return 5
  return 10
}

export function getSkillRankInfo(level: number): {
  rank: 1 | 2 | 3
  dmgMult: number
  cdMult: number
  poiseMult: number
} {
  if (level >= 35) return { rank: 3, dmgMult: 1.3, cdMult: 0.82, poiseMult: 1.35 }
  if (level >= 20) return { rank: 2, dmgMult: 1.15, cdMult: 0.9, poiseMult: 1.15 }
  return { rank: 1, dmgMult: 1.0, cdMult: 1.0, poiseMult: 1.0 }
}

export const MASTERY_PERK_OPTIONS: Array<{
  key: MasteryPerkKey
  label: string
  desc: string
}> = [
  { key: 'bossDmg', label: 'Boss Slayer', desc: '+3% Boss DMG per rank' },
  { key: 'critDmg', label: 'Lethal Precision', desc: '+3% Crit DMG per rank' },
  { key: 'poiseBreak', label: 'Stagger Breaker', desc: '+5% Poise DMG per rank' },
  { key: 'goldFind', label: 'Gilded Fortune', desc: '+3% Gold Find per rank' },
]

export interface SkillSpec {
  slot: 0 | 1 | 2
  key: 'Q' | 'E' | 'R'
  name: string
  cost: number
  cooldown: number
  desc: string
  color: number
}

export interface ClassKitSpec {
  resourceType: ResourceType
  resourceLabel: string
  resourceColor: string
  passiveName: string
  passiveDesc: string
  skills: [SkillSpec, SkillSpec, SkillSpec]
}

/** 1.75 -> "175%" */
const pct = (mul: number) => `${Math.round(mul * 100)}%`
const { valor, wave, lion, wall, sword } = T.knight
const { rage, chain, howl, split } = T.berserker
const { surge, comet, mirror, star } = T.mage
const { deadeye, talon, gale, vault, storm } = T.ranger
const { ambush, fang, shadow, cuts } = T.assassin
const { bond, nimbi, moss, dragon } = T.summoner

export const CLASS_KITS: Record<ClassId, ClassKitSpec> = {
  knight: {
    resourceType: 'mana',
    resourceLabel: 'Mana',
    resourceColor: '#3b82f6',
    passiveName: 'Bulwark Riposte',
    passiveDesc: `Shields reduce incoming damage by 15% and reflect Poise damage. Every third swing sends blades of light ${wave.length}m ahead (${pct(wave.mul)}). Third swings and Lion Charges that land, and hits soaked by Sunwall, give Valor (max ${valor.max}), spent by Heavenfall.`,
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Lion Charge',
        cost: 20,
        cooldown: 6,
        desc: `Charge up to ${lion.max}m behind a lion of light for ${pct(lion.mul)} ATK + Stun (${lion.stun}s) + Armor Break (-25% DEF). From inside Heavenfall a pride of three charges, wider and +${pct(lion.prideMul)}`,
        color: 0x60a5fa,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Sunwall',
        cost: 28,
        cooldown: 11,
        desc: `Dome absorbs ${pct(wall.hpPct)} MaxHP for ${wall.sec}s, then bursts for ${pct(wall.mul)}-${pct(wall.mul + wall.soakMul)} ATK. Press again to burst early; inside Heavenfall it shatters the sword for +${pct(wall.swordMul)}`,
        color: 0x38bdf8,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Heavenfall',
        cost: 45,
        cooldown: 18,
        desc: `Giant light sword strikes for ${pct(sword.mul)} ATK + Stun (${sword.stun}s), then a ${sword.sec}s holy field heals you and damages foes, ending in a ${pct(sword.burstMul)} burst. Each Valor drops a ring of swords for ${pct(sword.valorMul)}`,
        color: 0xfacc15,
      },
    ],
  },
  barbarian: {
    resourceType: 'rage',
    resourceLabel: 'Rage',
    resourceColor: '#ef4444',
    passiveName: 'Bloodfury',
    passiveDesc: `Up to +35% ATK and +12% Life Leech as HP drops. Hitting and getting hit builds Rage; at 100 you go Berserk for ${rage.berserkSec}s: skills cost nothing, +${pct(rage.aspd)} attack speed, +${pct(rage.moveSpd)} move speed.`,
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Hell Chain',
        cost: 20,
        cooldown: 6,
        desc: `Fiery chain (${chain.reach}m) hits for ${pct(chain.mul)} ATK and drags foes in, then an axe slam for ${pct(chain.slamMul)} + Burn. Bosses cannot be dragged: you are pulled to them instead`,
        color: 0xf97316,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Blood Howl',
        cost: 0,
        cooldown: 14,
        desc: `Pay ${pct(howl.hpCost)} of current HP: for ${howl.sec}s every basic attack throws a piercing fire wave (${howl.waveRange}m, ${pct(howl.waveMul)} ATK) that heals you for each foe it hits. Also gives ${howl.rage} Rage, roars for ${pct(howl.mul)} + Slow, and erupts an open Worldsplitter fissure for ${pct(split.eruptMul)}`,
        color: 0xef4444,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Worldsplitter',
        cost: 45,
        cooldown: 18,
        desc: `Three slams (${pct(split.slams[0])}, ${pct(split.slams[1])}, ${pct(split.lineMul)} + Stun ${split.stun}s); the last splits the ground into ${split.lavaSec}s of lava, ${pct(split.lavaMul)} per second`,
        color: 0xdc2626,
      },
    ],
  },
  mage: {
    resourceType: 'mana',
    resourceLabel: 'Mana',
    resourceColor: '#a855f7',
    passiveName: 'Arcane Surge',
    passiveDesc: `Each basic shot that lands leaves a star circling you. With ${surge.max} stars, your next Comet Lance or Falling Sky is a guaranteed Critical and the stars fly at nearby foes for ${pct(surge.starMul)} each.`,
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Comet Lance',
        cost: 22,
        cooldown: 4.5,
        desc: `Piercing comet for ${pct(comet.mul)} ATK + Slow (3s). Frozen foes take +${pct(comet.frozenBonus)} more. Fired through your mirror it splits in three and hits +${pct(comet.mirrorBonus)} harder`,
        color: 0x7dd3fc,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Mirror Rift',
        cost: 26,
        cooldown: 10,
        desc: `Blink back ${mirror.blink}m and leave an ice mirror that taunts foes for ${mirror.sec}s, then bursts for ${pct(mirror.mul)} + Freeze (${mirror.freeze}s)`,
        color: 0x38bdf8,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Falling Sky',
        cost: 50,
        cooldown: 20,
        desc: `The sky pulls foes in, then a giant star falls: ${pct(star.coreMul)} at the core, ${pct(star.mul)} around it + Burn, and the crystal it leaves breaks for ${pct(star.bloomMul)}. If it lands on your ice mirror it also starts a 3s ice storm`,
        color: 0xc084fc,
      },
    ],
  },
  ranger: {
    resourceType: 'energy',
    resourceLabel: 'Energy',
    resourceColor: '#22c55e',
    passiveName: 'Deadeye',
    passiveDesc: `+${pct(deadeye.bonus)} damage to foes more than ${deadeye.range}m away. Every third shot is a piercing Talon Shot for ${pct(talon.mul)}: landing it gives a Feather (max ${deadeye.maxFeathers}) for Stormwing.`,
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Gale Volley',
        cost: 25,
        cooldown: 5,
        desc: `${gale.arrows} piercing arrows (more with multishot) for ${pct(gale.mul)} ATK that fly back and hit again. Extra arrows on the same foe deal ${pct(gale.extraArrowMul)} of that. Hitting on the way back gives a Feather`,
        color: 0x4ade80,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Hawk Vault',
        cost: 20,
        cooldown: 9,
        desc: `Backflip ${vault.distance}m, Slow foes left behind, and your hawk hits one target for ${pct(vault.markMul)} and marks it: +${pct(vault.markBonus)} damage from you for ${vault.markSec}s, and Talon Shots call the hawk for ${pct(talon.preyMul)} more. If the prey dies the mark jumps to another foe. Your next shot is a Talon Shot`,
        color: 0x10b981,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Stormwing',
        cost: 45,
        cooldown: 17,
        desc: `A storm hawk sweeps an ${storm.length}m line for ${pct(storm.mul)} + Stun, leaving a 3s gale (${pct(storm.tickMul)} per 0.5s) that bursts for ${pct(storm.burstMul)}. It hunts a marked target instead: +${pct(storm.markMul)} and the gale follows it. Spends Feathers: +${pct(storm.perFeather)} damage and a longer gale each`,
        color: 0xfacc15,
      },
    ],
  },
  rogue: {
    resourceType: 'energy',
    resourceLabel: 'Energy',
    resourceColor: '#ec4899',
    passiveName: 'Shadow Ambush',
    passiveDesc: `Hits from behind deal +${pct(ambush.backMul)}. Attacks after a Perfect Dodge or from Stealth deal +${pct(ambush.critDmg)} Crit DMG. Every third swing that lands gives a Combo Point.`,
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Moon Fang',
        cost: 25,
        cooldown: 4.5,
        desc: `Dash ${fang.distance}m through foes for ${pct(fang.mul)} ATK; the wound bursts behind you for ${pct(fang.burstMul)} + Bleed. Gains 1 Combo Point, 2 on a hit; a kill resets the cooldown`,
        color: 0xec4899,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Shadow Swap',
        cost: 20,
        cooldown: 11,
        desc: `Stealth ${shadow.stealth}s and leave a living shadow for ${shadow.sec}s: it taunts foes, repeats your basic swings for ${pct(shadow.echoMul)} and Moon Fang for ${pct(shadow.fangEcho)}. Press again to swap places, bursting for ${pct(shadow.mul)}`,
        color: 0xa855f7,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Thousand Cuts',
        cost: 45,
        cooldown: 18,
        desc: `Night falls and you vanish: ${cuts.count} cuts of ${pct(cuts.mul)}, then every wound bursts for ${pct(cuts.woundMul)}. +${pct(cuts.perPoint)} per Combo Point, +${pct(cuts.lowHpBonus)} burst on foes under ${pct(cuts.lowHp)} HP. A living shadow adds ${cuts.shadowCuts} cuts`,
        color: 0xf43f5e,
      },
    ],
  },
  summoner: {
    resourceType: 'mana',
    resourceLabel: 'Mana',
    resourceColor: '#12a5a0',
    passiveName: 'Soul Bond',
    passiveDesc: `Your summons take ${pct(bond.share)} of the damage dealt to you, ${pct(bond.guardShare)} while Mossback stands.`,
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Nimbi Call',
        cost: 20,
        cooldown: 4,
        desc: `Summon a cloud fox (max ${nimbi.max}, ${nimbi.sec}s) that pounces for ${pct(nimbi.pounceMul)} ATK and keeps biting for ${pct(nimbi.biteMul)}. At the limit the oldest one bursts for ${pct(nimbi.popMul)}`,
        color: 0x5eead4,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Moss Guard',
        cost: 28,
        cooldown: 14,
        desc: `Mossback lands for ${pct(moss.landMul)}, then taunts and slams foes (${pct(moss.slamMul)}) for ${moss.sec}s`,
        color: 0x4ade80,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Astraeon Descends',
        cost: 55,
        cooldown: 24,
        desc: `The star dragon lands for ${pct(dragon.landMul)} + Stun, breathes ${dragon.breathTicks} times for ${pct(dragon.breathMul)} and speeds up your summons. Moss Guard during it drops Mossback as a meteor: ${pct(moss.meteorMul)}`,
        color: 0x818cf8,
      },
    ],
  },
}
