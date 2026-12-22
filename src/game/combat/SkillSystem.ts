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
  icon: string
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

export const CLASS_KITS: Record<ClassId, ClassKitSpec> = {
  knight: {
    resourceType: 'mana',
    resourceLabel: 'Mana',
    resourceColor: '#3b82f6',
    passiveName: 'Bulwark Riposte',
    passiveDesc: 'Shields reduce incoming damage by 15% and reflect Poise damage.',
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Lion Charge',
        icon: '🛡️',
        cost: 20,
        cooldown: 6,
        desc: 'Charge up to 6m behind a lion of light for 175% ATK + Stun (1.2s) + Armor Break (-25% DEF)',
        color: 0x60a5fa,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Sunwall',
        icon: '🔰',
        cost: 28,
        cooldown: 11,
        desc: 'Dome absorbs 30% MaxHP for 4s, then bursts for 80-180% ATK. Press again to burst early; inside Heavenfall it shatters the sword',
        color: 0x38bdf8,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Heavenfall',
        icon: '☀️',
        cost: 45,
        cooldown: 18,
        desc: 'Giant light sword strikes for 180% ATK + Stun (1s), then a 6s holy field heals you and damages foes',
        color: 0xfacc15,
      },
    ],
  },
  barbarian: {
    resourceType: 'rage',
    resourceLabel: 'Rage',
    resourceColor: '#ef4444',
    passiveName: 'Bloodfury',
    passiveDesc: 'Gains up to +35% ATK and +12% Life Leech as HP drops lower.',
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Whirlwind',
        icon: '🌪️',
        cost: 20,
        cooldown: 5,
        desc: 'Spinning cleave hitting all nearby enemies for 180% ATK',
        color: 0xf97316,
      },
      {
        slot: 1,
        key: 'E',
        name: 'War Cry',
        icon: '📣',
        cost: 15,
        cooldown: 12,
        desc: '+20% ATK for 6s and inflicts Bleed on nearby enemies',
        color: 0xef4444,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Earthshatter',
        icon: '🌋',
        cost: 40,
        cooldown: 16,
        desc: 'Leap slam for 320% ATK AoE + instant Poise break & Stun',
        color: 0xdc2626,
      },
    ],
  },
  mage: {
    resourceType: 'mana',
    resourceLabel: 'Mana',
    resourceColor: '#a855f7',
    passiveName: 'Arcane Surge',
    passiveDesc: 'Casting 2 skills empowers the next skill with guaranteed 100% Crit.',
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Arcane Fireball',
        icon: '🔥',
        cost: 22,
        cooldown: 4.5,
        desc: 'Explosive AoE orb dealing 210% ATK + Burn (3s)',
        color: 0xf97316,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Frost Nova',
        icon: '❄️',
        cost: 26,
        cooldown: 10,
        desc: 'Freezes surrounding enemies (2s) and blinks backward',
        color: 0x38bdf8,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Meteor Storm',
        icon: '☄️',
        cost: 50,
        cooldown: 18,
        desc: 'Calls down 6 flaming meteors over 4.5s in target area',
        color: 0xc084fc,
      },
    ],
  },
  ranger: {
    resourceType: 'energy',
    resourceLabel: 'Energy',
    resourceColor: '#22c55e',
    passiveName: 'Deadeye Distance',
    passiveDesc: 'Deals +20% bonus damage to targets farther than 8 units away.',
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Volley Fan',
        icon: '🏹',
        cost: 25,
        cooldown: 5,
        desc: 'Fires 5 piercing arrows in a spread cone (scales with multishot)',
        color: 0x4ade80,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Caltrop Vault',
        icon: '💨',
        cost: 20,
        cooldown: 9,
        desc: 'Backflips away and drops caltrops slowing enemies by 50%',
        color: 0x10b981,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Storm of Arrows',
        icon: '🌧️',
        cost: 45,
        cooldown: 16,
        desc: 'Rains critical arrows in target zone for 4s + Armor Break',
        color: 0xfacc15,
      },
    ],
  },
  rogue: {
    resourceType: 'energy',
    resourceLabel: 'Energy',
    resourceColor: '#ec4899',
    passiveName: 'Shadow Ambush',
    passiveDesc: 'Attacks after Perfect Dodge or from Stealth deal +40% Crit DMG.',
    skills: [
      {
        slot: 0,
        key: 'Q',
        name: 'Shadow Strike',
        icon: '🗡️',
        cost: 25,
        cooldown: 4.5,
        desc: 'Rapid 3-hit slash building Combo Points + Bleed',
        color: 0xec4899,
      },
      {
        slot: 1,
        key: 'E',
        name: 'Smoke Veil',
        icon: '🌫️',
        cost: 20,
        cooldown: 10,
        desc: '2.5s Stealth + +40% move speed; next hit is a guaranteed Crit',
        color: 0xa855f7,
      },
      {
        slot: 2,
        key: 'R',
        name: 'Phantom Flurry',
        icon: '⚡',
        cost: 45,
        cooldown: 16,
        desc: 'Untargetable blink-strikes hitting nearby targets 7 times',
        color: 0xf43f5e,
      },
    ],
  },
}
