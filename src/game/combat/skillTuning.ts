/**
 * Every balance number of the class skills, in one place. Damage values are multiples of ATK
 * before rank, Skill DMG and crit. `SkillSystem.ts` builds the player-facing text from these,
 * and `engine/ClassSkills.ts` / `engine/AllyController.ts` play them out, so the two never drift.
 *
 * Budget per single target (rank 1): Q ~200%, E ~60-140% plus a tool (escape, taunt, buff),
 * R ~380-460%. Each class's E + R combo adds roughly another 100-250% on top.
 */
export const SKILL_TUNING = {
  berserker: {
    // Rage: earned by fighting, spent on Q / R, or saved to 100 for Berserk (skills cost nothing meanwhile)
    rage: {
      resting: 25, swing: 5, perExtraFoe: 2, extraFoes: 3, finisher: 4, heavy: 8,
      hurt: 4, hurtPerHp: 80, hurtMax: 20, calmAfter: 5, calmPerSec: 8,
      berserkSec: 6, aspd: 0.25, moveSpd: 0.1,
    },
    chain: { reach: 9, halfWidth: 1.3, mul: 0.9, stun: 0.45, slamMul: 1.1, slamRadius: 3.4, burnSec: 3, burnDps: 0.3 },
    howl: { hpCost: 0.1, rage: 30, sec: 8, mul: 0.6, radius: 6, slowSec: 2,
      // every basic swing throws a fire wave that pierces and heals
      waveMul: 0.45, waveRange: 9, waveHalf: 1.5, waveSpeed: 24, finisherSize: 1.5, waveHeal: 0.012, waveHealMax: 3 },
    split: {
      slams: [0.7, 0.9], slamRadius: 4.2, lineMul: 2.0, length: 10, halfWidth: 1.7, stun: 1,
      lavaSec: 5, lavaMul: 0.3, eruptMul: 1.6, eruptStun: 0.6,
    },
  },
  mage: {
    comet: { mul: 1.9, frozenBonus: 0.4, range: 15, speed: 36, radius: 0.8 },
    mirror: { blink: 6, sec: 2, hpPct: 0.2, taunt: 8, mul: 1.4, radius: 4.5, freeze: 1.6 },
    star: {
      range: 15, fall: 1.1, coreMul: 3.8, coreRadius: 3, mul: 2.4, radius: 7, burnSec: 4, burnDps: 0.35,
      stormTicks: 6, stormEvery: 0.5, stormMul: 0.25,
    },
  },
  ranger: {
    gale: { arrows: 5, spread: 0.14, mul: 0.9, extraArrowMul: 0.3, speed: 38, outSec: 0.42 },
    vault: { distance: 5.5, slowRadius: 4.5, slowSec: 2.5, markRange: 16, markMul: 0.8, markSec: 6, markBonus: 0.15 },
    storm: {
      length: 18, halfWidth: 1.8, mul: 2.3, stun: 0.6, ticks: 6, every: 0.5, tickMul: 0.35,
      markRange: 24, markMul: 1.2, circleRadius: 4.5,
    },
  },
  assassin: {
    // Passive: hits from behind. Combo Points: one per third swing that lands, spent by R
    ambush: { backMul: 0.3, critDmg: 0.4, maxPoints: 5 },
    // the dash cuts on the way through; the wound it leaves bursts a moment later
    fang: { distance: 6, halfWidth: 1.7, mul: 0.9, burstMul: 0.8, burstAfter: 0.24, bleedSec: 4, bleedDps: 0.3 },
    // the living shadow taunts, repeats basic swings (echoMul) and Moon Fang (fangEcho)
    shadow: { stealth: 2.5, sec: 5, hpPct: 0.2, taunt: 9, mul: 1.0, radius: 3.4, echoMul: 0.35, echoReach: 3.4, fangEcho: 0.5 },
    cuts: { radius: 6.5, count: 8, shadowCuts: 2, windup: 0.25, sec: 1.25, silence: 0.36, mul: 0.25, woundMul: 0.25,
      perPoint: 0.1, lowHp: 0.35, lowHpBonus: 0.4 },
  },
  summoner: {
    bond: { share: 0.3, guardShare: 0.5 },
    nimbi: { max: 3, sec: 15, hpPct: 0.35, pounceMul: 0.7, biteMul: 0.22, every: 1.1, popMul: 0.9, popRadius: 2.6 },
    moss: { sec: 10, hpPct: 0.9, taunt: 8, landMul: 0.8, landRadius: 3.5, slamMul: 0.45, slamRadius: 3, every: 2,
      meteorMul: 2.2, meteorRadius: 5, meteorStun: 1 },
    dragon: { range: 14, land: 1, landMul: 2, landRadius: 6, stun: 0.8, breathTicks: 6, every: 0.4, breathMul: 0.4,
      breathRange: 10, haste: 1.5 },
  },
} as const
