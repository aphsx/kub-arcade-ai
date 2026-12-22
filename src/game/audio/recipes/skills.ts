/**
 * The eighteen class skills, their later impacts, and the summons. Names follow the moment the
 * engine plays them: the key press first, then each thing that happens.
 */
import type { Synth } from '../dsp'
import { BELL, GLASS, METAL, PLATE, boom, chain, choir, crackle, debris, fire, screech, shatter, snap, sparkle, thump, whoosh } from '../materials'
import type { SoundDef } from '../types'

/** `big` sounds carry a room tail */
const skill = (dur: number, gain: number, draw: (s: Synth) => void, extra: Partial<SoundDef> = {}): SoundDef => ({
  dur, gain, variants: 2, gap: 0.08, jitter: 0.03, draw, ...extra,
})

const roar = (s: Synth, at: number, dur: number, f0: number, gain = 1) => {
  s.voice({ at, dur, f0, f1: f0 * 0.7, formants: [[420, 1], [950, 0.85], [2200, 0.3]], to: [[620, 1], [1150, 0.7], [2400, 0.3]], rough: 0.75, breath: 0.45, gain, a: 0.05, k: 0.9, r: dur * 0.3 })
  s.noise({ at, dur, type: 'lp', f: 900, f2: 300, gain: gain * 0.3, a: 0.06, k: 1 })
}

export const skillSounds = {
  // ---- Knight: brass, bells and holy light
  knight_charge: skill(0.6, 0.55, (s) => {
    whoosh(s, 0, 0.36, 300, 2600, 1, 1.2)
    roar(s, 0.04, 0.45, 110, 0.7)
    for (let i = 0; i < 4; i++) thump(s, i * 0.07, 110, 0.08, 0.6)
  }),
  knight_roar: skill(1.1, 0.75, (s) => {
    boom(s, 0, 0.55, 1, 85)
    roar(s, 0.01, 0.8, 130, 1)
    s.ring(0, PLATE, 0.5)
    s.echo(0.22)
  }),
  knight_wall: skill(1.3, 0.5, (s) => {
    s.ring(0, BELL, 0.6)
    choir(s, 0, 1.15, 262, 0.55)
    whoosh(s, 0, 0.4, 500, 3200, 0.5)
    sparkle(s, 0.1, 0.7, 784, 0.18, 6)
  }),
  knight_wall_burst: skill(1.2, 0.68, (s) => {
    boom(s, 0, 0.6, 1, 90)
    shatter(s, 0, 0.6, 0.55)
    choir(s, 0, 0.8, 392, 0.4)
    s.echo(0.2)
  }),
  knight_heaven: skill(1.1, 0.55, (s) => {
    choir(s, 0, 1.05, 330, 0.6)
    whoosh(s, 0.05, 0.6, 400, 5200, 0.7, 2)
    s.tone({ at: 0.1, f: 220, f2: 880, dur: 0.55, gain: 0.3, a: 0.4, k: 0 })
  }),
  knight_heaven_slam: skill(2, 0.9, (s) => {
    boom(s, 0, 1.1, 1, 66)
    s.ring(0, BELL, 0.8)
    s.ring(0, PLATE, 0.5)
    choir(s, 0.05, 1.7, 196, 0.6)
    debris(s, 0.08, 0.8, 0.4, 700)
    s.echo(0.3, 0.09)
  }),
  knight_valor: skill(0.8, 0.45, (s) => {
    whoosh(s, 0, 0.16, 4000, 900, 0.6)
    boom(s, 0.12, 0.35, 0.8, 120)
    s.ring(0.12, METAL, 0.5)
    s.ring(0.12, BELL, 0.25)
  }, { variants: 3 }),
  knight_heaven_burst: skill(1.6, 0.75, (s) => {
    boom(s, 0, 0.8, 1, 78)
    choir(s, 0, 1.2, 523, 0.4)
    sparkle(s, 0, 0.9, 1047, 0.3, 10, false)
    s.echo(0.28, 0.085)
  }),
  knight_wave: skill(0.6, 0.34, (s) => {
    whoosh(s, 0, 0.4, 1800, 5000, 0.9, 2.5)
    sparkle(s, 0.02, 0.4, 988, 0.3, 5)
  }, { variants: 3 }),

  // ---- Berserker: chains, fire and broken ground
  berserk_chain: skill(0.7, 0.55, (s) => {
    chain(s, 0, 0.5, 0.8)
    whoosh(s, 0, 0.4, 400, 1900, 0.9)
    fire(s, 0, 0.55, 0.4)
  }),
  berserk_chain_bite: skill(0.6, 0.55, (s) => {
    snap(s, 0, 1500, 1, 0.06)
    s.ring(0, PLATE, 0.6)
    chain(s, 0.02, 0.3, 0.6)
    thump(s, 0, 120, 0.2, 0.8)
  }),
  berserk_slam: skill(1.1, 0.68, (s) => {
    boom(s, 0, 0.65, 1, 74)
    fire(s, 0.03, 0.8, 0.65)
    debris(s, 0.04, 0.5, 0.45, 750)
  }, { variants: 3 }),
  berserk_howl: skill(1.6, 0.72, (s) => {
    roar(s, 0, 1.2, 98, 1)
    roar(s, 0.03, 1.05, 147, 0.5)
    fire(s, 0.1, 1.2, 0.45)
    boom(s, 0, 0.4, 0.6, 80)
    s.echo(0.22)
  }, { variants: 1 }),
  berserk_wave: skill(0.55, 0.34, (s) => {
    fire(s, 0, 0.48, 1)
    whoosh(s, 0, 0.34, 500, 1800, 0.8)
  }, { variants: 3 }),
  berserk_leap: skill(0.7, 0.45, (s) => {
    whoosh(s, 0, 0.5, 200, 1400, 1, 1.1)
    fire(s, 0.1, 0.5, 0.5)
  }),
  berserk_split: skill(2.4, 0.95, (s) => {
    boom(s, 0, 1.3, 1, 56)
    boom(s, 0.12, 0.9, 0.7, 72)
    fire(s, 0.1, 1.8, 0.75)
    debris(s, 0.05, 1.5, 0.7, 500)
    s.echo(0.3, 0.1)
  }, { variants: 1 }),
  berserk_erupt: skill(1.4, 0.72, (s) => {
    boom(s, 0, 0.6, 0.9, 90)
    fire(s, 0, 1.2, 1)
    whoosh(s, 0, 0.6, 300, 2600, 0.6)
  }),

  // ---- Mage: stars, ice and glass
  mage_comet: skill(0.9, 0.55, (s) => {
    s.tone({ f: 440, f2: 1760, dur: 0.16, gain: 0.4, a: 0.08, k: 0 })
    whoosh(s, 0.09, 0.6, 5200, 900, 1, 1.6)
    s.tone({ at: 0.1, f: 1320, f2: 660, dur: 0.6, gain: 0.35, fm: 2, fmRatio: 2.01 })
    s.ring(0.1, GLASS, 0.3)
    thump(s, 0.1, 120, 0.18, 0.6)
  }),
  mage_refract: skill(0.8, 0.45, (s) => {
    s.ring(0, GLASS, 0.6)
    sparkle(s, 0, 0.5, 1175, 0.35, 8)
    whoosh(s, 0, 0.3, 3000, 7000, 0.4)
  }),
  mage_mirror: skill(1, 0.48, (s) => {
    s.tone({ f: 1400, f2: 300, dur: 0.18, gain: 0.4, fm: 3, fmRatio: 1.41 })
    s.ring(0.08, GLASS, 0.55)
    sparkle(s, 0.08, 0.7, 784, 0.25, 7)
    s.noise({ at: 0.05, dur: 0.6, type: 'hp', f: 5000, gain: 0.12, a: 0.2 })
  }),
  mage_mirror_break: skill(1.1, 0.65, (s) => {
    shatter(s, 0, 0.9, 1)
    thump(s, 0, 130, 0.25, 0.7)
    s.echo(0.18)
  }),
  mage_star_fall: skill(1.3, 0.55, (s) => {
    // a long whistle coming down, lasting until the star lands
    s.tone({ f: 2400, f2: 260, dur: 1.15, gain: 0.3, a: 0.9, k: 0, vib: 0.01, vibHz: 11 })
    s.noise({ dur: 1.15, f: 500, f2: 3200, q: 1.2, gain: 0.55, a: 1, k: 0 })
    choir(s, 0.1, 1.1, 147, 0.3)
  }, { variants: 1 }),
  mage_star_land: skill(2.2, 0.95, (s) => {
    boom(s, 0, 1.2, 1, 60)
    s.ring(0, GLASS, 0.6)
    fire(s, 0.05, 1.3, 0.5)
    sparkle(s, 0.02, 1.2, 523, 0.3, 10, false)
    s.echo(0.32, 0.095)
  }, { variants: 1 }),
  mage_bloom: skill(1.4, 0.68, (s) => {
    shatter(s, 0, 1.1, 1)
    boom(s, 0, 0.5, 0.6, 100)
    s.echo(0.25)
  }),
  mage_ice: skill(0.4, 0.28, (s) => {
    s.ring(0, [[s.vary(3000, 0.2), 0.5, 0.18], [s.vary(4600, 0.2), 0.3, 0.12]])
    snap(s, 0, 5200, 0.5)
  }, { variants: 4 }),
  mage_burst: skill(0.5, 0.36, (s) => {
    s.ring(0, GLASS, 0.3)
    thump(s, 0, 170, 0.14, 0.7)
    sparkle(s, 0, 0.3, 988, 0.3, 5, false)
  }, { variants: 3 }),
  mage_star_orbit: skill(0.45, 0.3, (s) => {
    s.tone({ f: s.vary(700), f2: 1800, dur: 0.3, gain: 0.4, fm: 1.5, fmRatio: 2 })
    whoosh(s, 0, 0.3, 1500, 5000, 0.5)
  }, { variants: 3, gap: 0.07 }),

  // ---- Ranger: wind, feathers and the hawk
  ranger_gale: skill(0.75, 0.55, (s) => {
    for (let i = 0; i < 5; i++) {
      s.tone({ at: i * 0.012, f: s.vary(210), f2: 150, dur: 0.1, wave: 'tri', gain: 0.35, vib: 0.1, vibHz: 75 })
      whoosh(s, i * 0.014, 0.34, s.vary(1500), s.vary(5200), 0.4, 3)
    }
    whoosh(s, 0, 0.55, 300, 1500, 0.8, 1)
  }),
  ranger_gale_return: skill(0.7, 0.36, (s) => whoosh(s, 0, 0.6, 1200, 4200, 1, 2.4)),
  ranger_vault: skill(0.8, 0.45, (s) => {
    whoosh(s, 0, 0.3, 400, 3000, 0.9, 1.2)
    // wing beats
    for (const at of [0.08, 0.22, 0.36]) s.noise({ at, dur: 0.11, type: 'lp', f: 1400, f2: 500, gain: 0.8, a: 0.04 })
  }),
  ranger_hawk: skill(0.6, 0.4, (s) => screech(s, 0, 0.42, 2500, 1), { variants: 3, gap: 0.15 }),
  ranger_hawk_strike: skill(0.5, 0.45, (s) => {
    s.noise({ dur: 0.14, f: 4200, f2: 1400, q: 1.5, a: 0.002 })
    thump(s, 0, 150, 0.18, 0.8)
    whoosh(s, 0.02, 0.25, 900, 2400, 0.4)
  }, { variants: 3 }),
  ranger_storm: skill(1.4, 0.7, (s) => {
    screech(s, 0, 0.7, 2200, 1)
    whoosh(s, 0.05, 1.1, 250, 2800, 1, 1)
    whoosh(s, 0.25, 0.9, 1800, 5200, 0.5, 3)
    boom(s, 0.25, 0.5, 0.55, 90)
    s.echo(0.2)
  }, { variants: 1 }),
  ranger_rain: skill(0.55, 0.34, (s) => {
    for (let i = 0; i < 6; i++) {
      const at = s.rand() * 0.22
      whoosh(s, at, 0.08, 5200, 2200, 0.5, 3)
      s.ring(at + 0.07, [[s.vary(480, 0.3), 0.5, 0.05]])
      thump(s, at + 0.07, 160, 0.05, 0.35)
    }
    whoosh(s, 0, 0.45, 500, 1600, 0.5, 1)
  }, { variants: 3, gap: 0.12 }),
  ranger_burst: skill(1.2, 0.68, (s) => {
    boom(s, 0, 0.5, 0.8, 100)
    whoosh(s, 0, 0.9, 3800, 300, 1, 1)
    screech(s, 0.05, 0.45, 2600, 0.6)
  }, { gap: 0.2 }),

  // ---- Assassin: short, sharp and quiet between
  rogue_fang: skill(0.55, 0.52, (s) => {
    whoosh(s, 0, 0.2, 900, 6800, 1, 2)
    s.ring(0.06, METAL, 0.3)
    s.noise({ at: 0.02, dur: 0.3, type: 'lp', f: 1200, f2: 250, gain: 0.45 })
  }),
  rogue_wound: skill(0.55, 0.52, (s) => {
    snap(s, 0, 4200, 1, 0.04)
    s.noise({ dur: 0.18, f: 2400, f2: 700, q: 1.2, a: 0.002 })
    thump(s, 0, 110, 0.25, 0.8)
    s.ring(0, [[3100, 0.25, 0.25]])
  }, { variants: 3 }),
  rogue_shadow: skill(0.9, 0.45, (s) => {
    s.noise({ dur: 0.7, type: 'lp', f: 2200, f2: 180, gain: 0.8, a: 0.08 })
    s.tone({ f: 260, f2: 65, dur: 0.55, gain: 0.45, fm: 2, fmRatio: 0.5, a: 0.03 })
    for (let i = 0; i < 2; i++) whoosh(s, 0.05 + i * 0.12, 0.25, 2600, 500, 0.3, 4)
  }),
  rogue_swap: skill(0.7, 0.55, (s) => {
    whoosh(s, 0, 0.14, 500, 6000, 0.9, 2)
    s.tone({ f: 120, f2: 900, dur: 0.1, gain: 0.35, a: 0.06, k: 0 })
    for (const at of [0.09, 0.14]) {
      s.noise({ at, dur: 0.12, f: s.vary(5200), f2: 1800, q: 2, a: 0.002 })
      s.ring(at, METAL, 0.2)
    }
    thump(s, 0.09, 130, 0.2, 0.7)
  }),
  rogue_cuts: skill(1.3, 0.55, (s) => {
    // the dark closes over everything
    s.tone({ f: 180, f2: 42, dur: 0.9, gain: 0.7, a: 0.02 })
    s.noise({ dur: 1.1, type: 'lp', f: 2600, f2: 120, gain: 0.55, a: 0.04 })
    s.ring(0.04, [[2800, 0.25, 0.7], [2815, 0.2, 0.7]])
  }, { variants: 1 }),
  rogue_cut: skill(0.3, 0.3, (s) => {
    s.noise({ dur: 0.1, f: s.vary(6000, 0.2), f2: s.vary(2200, 0.2), q: 2.4, a: 0.012 })
    s.ring(0.02, [[s.vary(3400, 0.25), 0.2, 0.14]])
    thump(s, 0.02, 200, 0.05, 0.3)
  }, { variants: 6, gap: 0.05, jitter: 0.1 }),
  rogue_finish: skill(1.6, 0.9, (s) => {
    for (let i = 0; i < 7; i++) s.noise({ at: i * 0.012, dur: 0.14, f: s.vary(4800, 0.4), f2: 1200, q: 1.8, gain: 0.6, a: 0.001 })
    boom(s, 0.02, 0.8, 1, 62)
    s.ring(0.02, METAL, 0.5)
    shatter(s, 0.05, 0.6, 0.35)
    s.echo(0.3, 0.09)
  }, { variants: 1 }),

  // ---- Summoner: living things called out of light
  summon_nimbi: skill(0.7, 0.45, (s) => {
    for (const [at, f] of [[0.02, 780], [0.17, 990]] as const) {
      s.voice({ at, dur: 0.14, f0: s.vary(f), f1: f * 1.35, formants: [[1200, 1], [2800, 0.7]], breath: 0.12, k: 1.4 })
    }
    sparkle(s, 0, 0.55, 659, 0.3, 7)
    whoosh(s, 0, 0.3, 600, 2800, 0.4)
  }, { variants: 3 }),
  summon_nimbi_pop: skill(0.6, 0.45, (s) => {
    boom(s, 0, 0.25, 0.5, 160)
    sparkle(s, 0, 0.45, 880, 0.45, 8, false)
  }),
  summon_nimbi_bite: skill(0.25, 0.22, (s) => {
    snap(s, 0.01, s.vary(2400, 0.2), 0.8, 0.02)
    s.voice({ dur: 0.09, f0: s.vary(900, 0.15), f1: 700, formants: [[1300, 1], [2900, 0.6]], k: 1.5, gain: 0.5 })
  }, { variants: 5, gap: 0.11, jitter: 0.12 }),
  summon_moss: skill(1.1, 0.55, (s) => {
    s.voice({ dur: 0.8, f0: 72, f1: 96, formants: [[240, 1], [520, 0.6]], rough: 0.8, breath: 0.4, a: 0.3, k: 0.8 })
    debris(s, 0, 0.7, 0.45, 500)
    whoosh(s, 0.1, 0.5, 900, 250, 0.7)
    sparkle(s, 0.05, 0.6, 392, 0.15, 5)
  }),
  summon_moss_land: skill(1.2, 0.72, (s) => {
    boom(s, 0, 0.7, 1, 65)
    debris(s, 0.03, 0.7, 0.6, 550)
    crackle(s, 0.05, 0.5, 0.25, 18)
  }),
  summon_moss_slam: skill(0.7, 0.45, (s) => {
    boom(s, 0, 0.4, 0.9, 78)
    debris(s, 0.02, 0.35, 0.45, 600)
  }, { variants: 3, gap: 0.3 }),
  summon_meteor: skill(1.8, 0.9, (s) => {
    boom(s, 0, 1.1, 1, 52)
    fire(s, 0.02, 1, 0.55)
    debris(s, 0.05, 1.1, 0.7, 500)
    s.echo(0.28, 0.1)
  }, { variants: 1 }),
  summon_dragon: skill(2, 0.65, (s) => {
    choir(s, 0, 1.6, 220, 0.6)
    sparkle(s, 0, 1, 523, 0.3, 10)
    whoosh(s, 0.1, 1.2, 250, 3200, 0.7, 1.2)
    screech(s, 0.55, 0.8, 900, 0.7)
    s.echo(0.25, 0.09)
  }, { variants: 1 }),
  summon_dragon_land: skill(2.2, 0.95, (s) => {
    boom(s, 0, 1.1, 1, 58)
    roar(s, 0.06, 1.4, 118, 0.85)
    screech(s, 0.1, 0.9, 780, 0.5)
    debris(s, 0.04, 0.8, 0.45, 600)
    s.echo(0.3, 0.1)
  }, { variants: 1 }),
  summon_dragon_breath: skill(0.65, 0.45, (s) => {
    fire(s, 0, 0.6, 0.9)
    s.tone({ f: 660, f2: 440, dur: 0.5, gain: 0.2, fm: 3, fmRatio: 1.5, a: 0.08 })
    sparkle(s, 0, 0.5, 1047, 0.18, 6)
  }, { variants: 3, gap: 0.2 }),
} satisfies Record<string, SoundDef>
