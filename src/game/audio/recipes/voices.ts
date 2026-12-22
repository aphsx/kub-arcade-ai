/** Throats: the six heroes and the ten kinds of monster. */
import type { Synth } from '../dsp'
import { GLASS, STONE, boom, crackle, debris, fire, screech, shatter, snap, thump, whoosh } from '../materials'
import type { SoundDef } from '../types'

type Formants = ReadonlyArray<readonly [number, number]>
const AH: Formants = [[760, 1], [1180, 0.6], [2600, 0.25]]
const EH: Formants = [[540, 1], [1750, 0.55], [2550, 0.25]]
const OH: Formants = [[470, 1], [820, 0.6], [2500, 0.18]]
const UH: Formants = [[620, 1], [1100, 0.5], [2450, 0.18]]

/** Vocal tracts are shorter in smaller bodies: formants move up with them */
const tract = (f: Formants, k: number): Formants => f.map(([hz, g]) => [hz * k, g] as const)

export const HEROES = ['knight', 'barbarian', 'mage', 'ranger', 'rogue', 'summoner'] as const
export type Hero = (typeof HEROES)[number]

interface Throat {
  f0: number
  tract: number
  rough: number
  breath: number
}

const THROATS: Record<Hero, Throat> = {
  knight: { f0: 135, tract: 1, rough: 0.12, breath: 0.1 },
  barbarian: { f0: 105, tract: 0.9, rough: 0.42, breath: 0.16 },
  mage: { f0: 290, tract: 1.2, rough: 0, breath: 0.14 },
  ranger: { f0: 250, tract: 1.16, rough: 0.03, breath: 0.12 },
  rogue: { f0: 165, tract: 1.04, rough: 0.06, breath: 0.28 },
  summoner: { f0: 320, tract: 1.27, rough: 0, breath: 0.1 },
}

type VoiceEvent = 'effort' | 'big' | 'hurt' | 'death'

const HERO_VOICE: Record<VoiceEvent, (s: Synth, t: Throat) => void> = {
  effort: (s, t) =>
    s.voice({
      dur: s.vary(0.16, 0.2), f0: s.vary(t.f0 * 1.12), f1: t.f0 * 0.92, formants: tract(s.rand() < 0.5 ? UH : EH, t.tract),
      rough: t.rough, breath: t.breath + 0.1, a: 0.012, k: 1.6,
    }),
  big: (s, t) =>
    s.voice({
      dur: 0.5, f0: s.vary(t.f0 * 1.25), f1: t.f0 * 1.5, formants: tract(EH, t.tract), to: tract(AH, t.tract),
      rough: t.rough + 0.12, breath: t.breath, a: 0.05, k: 0.8, r: 0.12,
    }),
  hurt: (s, t) =>
    s.voice({
      dur: s.vary(0.22, 0.15), f0: s.vary(t.f0 * 1.45), f1: t.f0 * 0.85, formants: tract(AH, t.tract), to: tract(UH, t.tract),
      rough: t.rough + 0.1, breath: t.breath, a: 0.008, k: 1.4,
    }),
  death: (s, t) => {
    s.voice({
      dur: 0.85, f0: t.f0 * 1.3, f1: t.f0 * 0.55, formants: tract(AH, t.tract), to: tract(OH, t.tract),
      rough: t.rough + 0.15, breath: t.breath + 0.1, a: 0.03, k: 1.2, r: 0.3,
    })
    s.noise({ at: 0.55, dur: 0.4, f: 1100 * t.tract, f2: 600, q: 1.2, gain: 0.08, a: 0.1 })
  },
}

const HERO_GAIN: Record<VoiceEvent, number> = { effort: 0.2, big: 0.38, hurt: 0.34, death: 0.42 }

export const heroVoices = Object.fromEntries(
  HEROES.flatMap((hero) =>
    (Object.keys(HERO_VOICE) as VoiceEvent[]).map((event) => [
      `voice_${hero}_${event}`,
      {
        dur: event === 'death' ? 1 : event === 'big' ? 0.55 : 0.28,
        gain: HERO_GAIN[event],
        variants: event === 'death' ? 1 : 4,
        jitter: 0.05,
        gap: event === 'effort' ? 0.35 : 0.25,
        draw: (s: Synth) => HERO_VOICE[event](s, THROATS[hero]),
      } satisfies SoundDef,
    ]),
  ),
) as Record<`voice_${Hero}_${VoiceEvent}`, SoundDef>

export const MONSTER_FAMILIES = ['goblin', 'wolf', 'crawler', 'human', 'golem', 'undead', 'crystal', 'yeti', 'dragon', 'wraith'] as const
export type MonsterFamily = (typeof MONSTER_FAMILIES)[number]
export type MonsterEvent = 'aggro' | 'attack' | 'strike' | 'hurt' | 'die' | 'shot'

/** `len` scales the call, `drop` is where the pitch ends */
type Cry = (s: Synth, len: number, drop: number) => void

const goblin: Cry = (s, len, drop) => {
  const f = s.vary(330, 0.15)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: tract(EH, 1.35), to: tract(AH, 1.35), rough: 0.5, breath: 0.12, k: 1.2 })
}
const wolf: Cry = (s, len, drop) => {
  const f = s.vary(150, 0.12)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: [[450, 1], [1100, 0.6], [2300, 0.3]], rough: 0.85, breath: 0.35, k: 1 })
}
const crawler: Cry = (s, len) => {
  const clicks = Math.max(3, Math.round(len * 34))
  for (let i = 0; i < clicks; i++) s.ring((i / clicks) * len * 0.8, [[s.vary(1700, 0.35), 0.5, 0.022], [s.vary(3100, 0.3), 0.3, 0.016]])
  s.noise({ dur: len, f: 5200, f2: 3000, q: 2, gain: 0.3, flutter: 46, a: len * 0.3 })
}
const human: Cry = (s, len, drop) => {
  const f = s.vary(130, 0.18)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: AH, to: UH, rough: 0.25, breath: 0.14, k: 1.3 })
}
const golem: Cry = (s, len, drop) => {
  const f = s.vary(62, 0.1)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: [[220, 1], [480, 0.7], [900, 0.25]], rough: 0.9, breath: 0.5, a: len * 0.2, k: 1 })
  debris(s, 0.02, len * 0.8, 0.35, 450)
}
const undead: Cry = (s, len, drop) => {
  const f = s.vary(105, 0.2)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: OH, to: EH, rough: 0.55, breath: 0.7, a: len * 0.25, k: 1 })
  // bones
  for (let i = 0; i < 7; i++) s.ring(s.rand() * len, [[s.vary(900, 0.4), 0.35, 0.03]])
}
const crystal: Cry = (s, len, drop) => {
  for (const f of [1400, 2100, 2780]) s.tone({ f: s.vary(f, 0.05), f2: f * drop, dur: len, gain: 0.3, fm: 2, fmRatio: 1.5, a: len * 0.15, vib: 0.02, vibHz: 24 })
  s.ring(0, GLASS, 0.25)
}
const yeti: Cry = (s, len, drop) => {
  const f = s.vary(92, 0.1)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: [[380, 1], [850, 0.8], [2100, 0.2]], to: [[620, 1], [1050, 0.7], [2300, 0.2]], rough: 0.6, breath: 0.35, a: len * 0.18, k: 0.9 })
}
const dragon: Cry = (s, len, drop) => {
  const f = s.vary(86, 0.08)
  s.voice({ dur: len, f0: f, f1: f * drop, formants: [[350, 1], [900, 0.9], [1900, 0.45]], rough: 0.85, breath: 0.5, a: len * 0.15, k: 0.8, r: len * 0.25 })
  screech(s, 0, len * 0.8, 620, 0.35)
  s.noise({ dur: len, type: 'lp', f: 500, f2: 200, gain: 0.3, a: len * 0.2, k: 1 })
}
const wraith: Cry = (s, len, drop) => {
  const f = s.vary(430, 0.15)
  s.tone({ f, f2: f * drop * 0.8, dur: len, gain: 0.35, vib: 0.07, vibHz: 7, fm: 1.2, fmRatio: 1.01, a: len * 0.35, k: 1 })
  s.tone({ f: f * 1.06, f2: f * drop * 0.9, dur: len, gain: 0.25, vib: 0.09, vibHz: 5.4, a: len * 0.4, k: 1 })
  s.noise({ dur: len, f: 1900, f2: 700, q: 3, gain: 0.3, a: len * 0.35, k: 1 })
}

interface Kind {
  cry: Cry
  /** How long the aggro call lasts */
  long: number
  /** What the blow itself sounds like */
  strike: (s: Synth) => void
  die: (s: Synth) => void
  shot: (s: Synth) => void
}

const claw = (s: Synth) => {
  whoosh(s, 0, 0.14, 900, 3600, 0.9, 2)
  thump(s, 0.07, 140, 0.08, 0.5)
}
const blade = (s: Synth) => {
  whoosh(s, 0, 0.18, 800, 4200, 0.9, 2.4)
  s.tone({ at: 0.07, f: s.vary(2500), dur: 0.12, gain: 0.08 })
}
const slam = (s: Synth) => {
  boom(s, 0.02, 0.45, 1, 68)
  debris(s, 0.05, 0.35, 0.45, 500)
}
const orb = (s: Synth) => {
  s.tone({ f: s.vary(520), f2: 260, dur: 0.25, gain: 0.7, fm: 2.5, fmRatio: 1.5 })
  whoosh(s, 0, 0.3, 1800, 500, 0.6)
}

const KINDS: Record<MonsterFamily, Kind> = {
  goblin: {
    cry: goblin, long: 0.42, strike: blade,
    die: (s) => goblin(s, 0.55, 0.4),
    shot: (s) => {
      s.tone({ f: 210, f2: 150, dur: 0.12, wave: 'tri', gain: 0.6, vib: 0.1, vibHz: 70 })
      whoosh(s, 0.01, 0.22, 2000, 4200, 0.6, 3)
    },
  },
  wolf: {
    cry: wolf, long: 0.6,
    strike: (s) => {
      // jaws
      snap(s, 0.02, 1800, 1, 0.03)
      s.ring(0.02, [[900, 0.5, 0.04], [1600, 0.3, 0.03]])
      claw(s)
    },
    die: (s) => s.voice({ dur: 0.45, f0: s.vary(640), f1: 260, formants: [[900, 1], [2200, 0.6]], rough: 0.2, breath: 0.2, k: 1.3 }),
    shot: orb,
  },
  crawler: {
    cry: crawler, long: 0.4, strike: claw,
    die: (s) => {
      crawler(s, 0.3, 0.5)
      s.noise({ at: 0.04, dur: 0.25, type: 'lp', f: 2200, f2: 300, gain: 0.8 })
      debris(s, 0.06, 0.25, 0.4, 1500)
    },
    shot: (s) => s.noise({ dur: 0.22, f: 3200, f2: 900, q: 2, a: 0.02 }),
  },
  human: { cry: human, long: 0.4, strike: blade, die: (s) => human(s, 0.6, 0.55), shot: orb },
  golem: {
    cry: golem, long: 0.75, strike: slam,
    die: (s) => {
      golem(s, 0.8, 0.5)
      for (let i = 0; i < 5; i++) s.ring(0.1 + s.rand() * 0.5, STONE, 0.8)
      debris(s, 0.1, 0.75, 0.8, 600)
      boom(s, 0.35, 0.55, 0.7, 60)
    },
    shot: (s) => {
      golem(s, 0.2, 0.8)
      whoosh(s, 0.02, 0.3, 300, 900, 1)
    },
  },
  undead: {
    cry: undead, long: 0.65, strike: blade,
    die: (s) => {
      undead(s, 0.55, 0.6)
      for (let i = 0; i < 12; i++) s.ring(0.15 + s.rand() * 0.45, [[s.vary(760, 0.45), 0.5, 0.045]])
    },
    shot: orb,
  },
  crystal: {
    cry: crystal, long: 0.4,
    strike: (s) => {
      claw(s)
      s.ring(0.06, GLASS, 0.2)
    },
    die: (s) => shatter(s, 0, 0.8, 1),
    shot: (s) => {
      s.ring(0, GLASS, 0.5)
      whoosh(s, 0, 0.25, 4000, 1500, 0.6)
    },
  },
  yeti: {
    cry: yeti, long: 0.85, strike: slam,
    die: (s) => {
      yeti(s, 0.9, 0.5)
      thump(s, 0.6, 80, 0.3, 0.8)
    },
    shot: (s) => {
      s.noise({ dur: 0.4, f: 2600, f2: 900, q: 1, a: 0.05 })
      s.ring(0.02, GLASS, 0.3)
    },
  },
  dragon: {
    cry: dragon, long: 1.15,
    strike: (s) => {
      snap(s, 0.03, 1200, 1, 0.05)
      boom(s, 0.03, 0.35, 0.8, 80)
      whoosh(s, 0, 0.2, 500, 2000, 0.8)
    },
    die: (s) => {
      dragon(s, 1.5, 0.45)
      boom(s, 1.1, 0.6, 0.8, 55)
    },
    shot: (s) => {
      fire(s, 0, 0.5, 1)
      thump(s, 0, 110, 0.2, 0.7)
    },
  },
  wraith: {
    cry: wraith, long: 0.8,
    strike: (s) => {
      whoosh(s, 0, 0.28, 2400, 400, 1, 3)
      s.tone({ at: 0.05, f: 90, f2: 45, dur: 0.25, gain: 0.6 })
    },
    die: (s) => {
      wraith(s, 0.95, 0.3)
      crackle(s, 0.1, 0.5, 0.25, 14)
    },
    shot: (s) => {
      orb(s)
      wraith(s, 0.3, 0.7)
    },
  },
}

const EVENT_GAIN: Record<MonsterEvent, number> = { aggro: 0.34, attack: 0.3, strike: 0.34, hurt: 0.2, die: 0.38, shot: 0.34 }

export const monsterVoices = Object.fromEntries(
  MONSTER_FAMILIES.flatMap((family) => {
    const k = KINDS[family]
    const draws: Record<MonsterEvent, [number, (s: Synth) => void]> = {
      aggro: [k.long + 0.1, (s) => k.cry(s, k.long, 1.18)],
      attack: [k.long * 0.55 + 0.1, (s) => k.cry(s, k.long * 0.55, 1.35)],
      strike: [0.6, k.strike],
      hurt: [0.3, (s) => k.cry(s, Math.min(0.22, k.long * 0.35), 0.75)],
      die: [family === 'dragon' ? 1.8 : 1.15, k.die],
      shot: [0.55, k.shot],
    }
    return (Object.keys(draws) as MonsterEvent[]).map((event) => [
      `mon_${family}_${event}`,
      {
        dur: draws[event][0],
        gain: EVENT_GAIN[event] * (family === 'dragon' ? 1.4 : 1),
        variants: event === 'hurt' ? 4 : 3,
        jitter: 0.09,
        gap: event === 'hurt' ? 0.18 : event === 'aggro' ? 0.45 : 0.09,
        draw: draws[event][1],
      } satisfies SoundDef,
    ])
  }),
) as Record<`mon_${MonsterFamily}_${MonsterEvent}`, SoundDef>
