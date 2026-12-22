/**
 * Every balance number of the class skills, in one place. Damage values are multiples of ATK
 * before rank, Skill DMG and crit. `SkillSystem.ts` builds the player-facing text from these,
 * and `engine/ClassSkills.ts` / `engine/AllyController.ts` play them out, so the two never drift.
 *
 * Budget per single target (rank 1): Q ~200%, E ~60-140% plus a tool (escape, taunt, buff),
 * R ~380-460%. Each class's E + R combo adds roughly another 100-250% on top.
 */
export const SKILL_TUNING = {
  knight: {
    // Passive: one Valor per third swing or charge that lands and per hit the Sunwall soaks; all spent by R
    valor: { max: 3 },
    // the third swing sends blades through the ground beyond the sword
    wave: { mul: 0.7, length: 8, halfWidth: 1.1 },
    // charged from inside Heavenfall, two more lions run beside the first
    lion: { min: 2.5, max: 6, mul: 1.75, radius: 4.2, halfWidth: 1.5, stun: 1.2, breakSec: 5, prideMul: 0.4, prideWidth: 2.4 },
    wall: { hpPct: 0.3, sec: 4, arm: 0.4, radius: 4.8, mul: 0.8, soakMul: 1, slowSec: 2, swordMul: 1.2, swordStun: 0.8 },
    // each Valor drops a ring of swords; the field ends in a burst
    sword: { reach: 4.5, radius: 6.5, mul: 1.8, stun: 1, sec: 6, valorMul: 0.25, valorFirst: 0.4, valorEvery: 0.3, burstMul: 0.6 },
  },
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
    // basics: the third star of a volley bursts. Passive: every volley that lands leaves an orbiting star
    bolt: { finisher: 1.25, burstMul: 0.5, burstRadius: 2.4 },
    surge: { max: 3, starMul: 0.3, reach: 16 },
    // fired through the mirror it splits in three and hits harder
    comet: { mul: 1.9, frozenBonus: 0.4, range: 15, speed: 36, radius: 0.8, mirrorBonus: 0.3, splitMul: 1.2, splitAngle: 0.38 },
    mirror: { blink: 6, sec: 2.6, hpPct: 0.2, taunt: 8, mul: 1.4, radius: 4.5, freeze: 1.6 },
    star: {
      range: 15, fall: 1.1, pull: 4.5, coreMul: 3.8, coreRadius: 3, mul: 2.4, radius: 7, burnSec: 4, burnDps: 0.35,
      stormTicks: 6, stormEvery: 0.5, stormMul: 0.25,
      // the star freezes into a crystal flower, which then breaks
      bloomSec: 1.1, bloomMul: 0.6,
    },
  },
  ranger: {
    // Passive: far targets, and Feathers (one per Talon Shot that lands), all spent by R
    deadeye: { range: 8, bonus: 0.2, maxFeathers: 3 },
    // Third basic shot
    talon: { mul: 1.6, pierce: 3, preyMul: 0.6 },
    gale: { arrows: 5, spread: 0.14, mul: 0.9, extraArrowMul: 0.3, speed: 38, outSec: 0.42 },
    vault: { distance: 5.5, slowRadius: 4.5, slowSec: 2.5, markRange: 16, markMul: 0.8, markSec: 6, markBonus: 0.15, jump: 10 },
    storm: {
      length: 18, halfWidth: 1.8, mul: 2.3, stun: 0.6, ticks: 6, every: 0.5, tickMul: 0.35,
      markRange: 24, markMul: 1.2, circleRadius: 4.5,
      perFeather: 0.12, ticksPerFeather: 1, burstMul: 0.8,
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

/** How the summons move and decide (src/game/ai/SummonBrain.ts). Distances in metres, times in seconds. */
export const SUMMON_BEHAVIOUR = {
  /** Further from the player than this, a summon is brought back */
  recall: 26,
  nimbi: {
    /** Takes on foes this close to the player, and lets go of them past `drop` */
    notice: 13, drop: 15,
    /** Places behind the player: [to the left, behind] */
    places: [[1.5, 1.5], [-1.5, 1.5], [0, 2.6]],
    /** Leaves its place once it is this far off */
    stray: 2.2, followMax: 15, sitAfter: 2.5,
    arrive: 0.32, rush: 16, run: 12,
    /** Leaps from between these distances, at most every `leapEvery` */
    leapMin: 2.4, leapMax: 6, leapEvery: 2.5, crouch: 0.16, leap: 0.3, leapHeight: 1,
    /** Gap to the foe's body while biting; `slack` more before it steps after it */
    touch: 0.75, slack: 0.7, biteContact: 0.16, bitesPerSide: 3, hop: 0.32, backOff: 2.8, dodgeEvery: 6,
  },
  moss: {
    notice: 10, drop: 13, near: 4.5,
    places: [[-2.9, 0.6]],
    stray: 2.6, followMax: 11, walk: 6,
    land: 0.35, roar: 0.6, tauntEvery: 3, tauntSec: 3,
    /** Lets a taunted foe come from this far, for this long, before going to it */
    wait: 5, patience: 1.4, slamContact: 0.3,
  },
} as const
