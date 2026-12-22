/**
 * Small offline synthesiser. Every combat sound of the game is drawn into a Float32Array from
 * these building blocks, so there are no audio files to download and each hero, weapon and
 * monster can have its own voice. No imports: Node scripts load this file directly.
 */
export const SAMPLE_RATE = 32000

export type Wave = 'sine' | 'tri' | 'saw' | 'square'
export type FilterKind = 'lp' | 'hp' | 'bp'

export interface Env {
  /** Start, seconds */
  at?: number
  dur: number
  gain?: number
  /** Attack, seconds */
  a?: number
  /** Decay curve: higher dies faster. 0 holds until the release */
  k?: number
  /** Fade at the end, seconds */
  r?: number
}

export interface ToneOpts extends Env {
  f: number
  /** Frequency at the end (exponential glide) */
  f2?: number
  wave?: Wave
  /** Vibrato depth as a share of f, and its rate in Hz */
  vib?: number
  vibHz?: number
  /** FM: modulator = f * ratio, index = depth */
  fm?: number
  fmRatio?: number
  drive?: number
}

export interface NoiseOpts extends Env {
  type?: FilterKind
  f: number
  f2?: number
  q?: number
  /** Amplitude modulation in Hz, for rattles and flames */
  flutter?: number
}

export interface VoiceOpts extends Env {
  f0: number
  f1?: number
  /** Vowel formants as [frequency, gain] */
  formants: ReadonlyArray<readonly [number, number]>
  /** Formants drift to these over the sound */
  to?: ReadonlyArray<readonly [number, number]>
  breath?: number
  /** 0..1 gravel in the throat */
  rough?: number
}

/** [frequency, gain, decay seconds] of one ringing mode */
export type Mode = readonly [number, number, number]

class Biquad {
  private b0 = 0
  private b1 = 0
  private b2 = 0
  private a1 = 0
  private a2 = 0
  private x1 = 0
  private x2 = 0
  private y1 = 0
  private y2 = 0

  set(type: FilterKind, f: number, q: number): void {
    const w = (2 * Math.PI * Math.min(f, SAMPLE_RATE * 0.45)) / SAMPLE_RATE
    const cos = Math.cos(w)
    const alpha = Math.sin(w) / (2 * q)
    const a0 = 1 + alpha
    if (type === 'lp') {
      this.b0 = (1 - cos) / 2 / a0
      this.b1 = (1 - cos) / a0
      this.b2 = this.b0
    } else if (type === 'hp') {
      this.b0 = (1 + cos) / 2 / a0
      this.b1 = -(1 + cos) / a0
      this.b2 = this.b0
    } else {
      this.b0 = alpha / a0
      this.b1 = 0
      this.b2 = -alpha / a0
    }
    this.a1 = (-2 * cos) / a0
    this.a2 = (1 - alpha) / a0
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2
    this.x2 = this.x1
    this.x1 = x
    this.y2 = this.y1
    this.y1 = y
    return y
  }
}

const oscillate = (wave: Wave, phase: number): number => {
  const p = phase - Math.floor(phase)
  if (wave === 'sine') return Math.sin(p * Math.PI * 2)
  if (wave === 'tri') return 1 - 4 * Math.abs(p - 0.5)
  if (wave === 'saw') return 2 * p - 1
  return p < 0.5 ? 1 : -1
}

export class Synth {
  readonly out: Float32Array
  private seed: number

  constructor(seconds: number, seed: number) {
    this.out = new Float32Array(Math.max(1, Math.ceil(seconds * SAMPLE_RATE)))
    this.seed = seed >>> 0 || 1
  }

  /** 0..1, the same every time for the same seed */
  rand(): number {
    let s = this.seed
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    this.seed = s >>> 0
    return this.seed / 4294967296
  }

  /** `v` shifted by up to `amount` of itself either way */
  vary(v: number, amount = 0.08): number {
    return v * (1 + (this.rand() * 2 - 1) * amount)
  }

  /** Runs `sample(t, x)` over the envelope window; t in seconds from `at`, x in 0..1 */
  private paint(o: Env, sample: (t: number, x: number) => number): void {
    const start = Math.floor((o.at ?? 0) * SAMPLE_RATE)
    const n = Math.min(this.out.length - start, Math.floor(o.dur * SAMPLE_RATE))
    const a = Math.max(1, (o.a ?? 0.003) * SAMPLE_RATE)
    const r = Math.max(1, (o.r ?? Math.min(0.02, o.dur * 0.3)) * SAMPLE_RATE)
    const k = o.k ?? 2
    const gain = o.gain ?? 1
    for (let i = 0; i < n; i++) {
      const x = i / n
      const env = Math.min(1, i / a) * Math.min(1, (n - i) / r) * (k > 0 ? Math.pow(1 - x, k) : 1)
      this.out[start + i] += sample(i / SAMPLE_RATE, x) * env * gain
    }
  }

  tone(o: ToneOpts): void {
    const wave = o.wave ?? 'sine'
    const ratio = o.f2 ? o.f2 / o.f : 1
    let phase = 0
    let mod = 0
    this.paint(o, (t, x) => {
      let f = o.f * Math.pow(ratio, x)
      if (o.vib) f *= 1 + o.vib * Math.sin(2 * Math.PI * (o.vibHz ?? 6) * t)
      phase += f / SAMPLE_RATE
      let p = phase
      if (o.fm) {
        mod += (f * (o.fmRatio ?? 2)) / SAMPLE_RATE
        p += (Math.sin(mod * Math.PI * 2) * o.fm * (1 - x)) / (2 * Math.PI)
      }
      const v = oscillate(wave, p)
      return o.drive ? Math.tanh(v * o.drive) : v
    })
  }

  noise(o: NoiseOpts): void {
    const filter = new Biquad()
    const type = o.type ?? 'bp'
    const q = o.q ?? 1
    const ratio = o.f2 ? o.f2 / o.f : 1
    let i = 0
    this.paint(o, (t, x) => {
      if (i++ % 32 === 0) filter.set(type, o.f * Math.pow(ratio, x), q)
      let v = filter.run(this.rand() * 2 - 1)
      if (type === 'bp') v *= Math.sqrt(q) * 1.6
      if (o.flutter) v *= 0.55 + 0.45 * Math.sin(2 * Math.PI * o.flutter * t + Math.sin(t * 37))
      return v
    })
  }

  /** Struck metal, wood, stone or glass: a handful of ringing sine modes */
  ring(at: number, modes: ReadonlyArray<Mode>, gain = 1): void {
    for (const [f, g, decay] of modes) {
      const freq = this.vary(f, 0.015)
      this.tone({ at, f: freq, dur: decay, gain: g * gain, k: 3, a: 0.001 })
    }
  }

  /** A throat: glottal buzz and breath through vowel formants */
  voice(o: VoiceOpts): void {
    const bands = o.formants.map(() => new Biquad())
    const ratio = o.f1 ? o.f1 / o.f0 : 1
    let phase = 0
    let jitter = 1
    let i = 0
    this.paint(o, (t, x) => {
      if (i % 32 === 0) {
        bands.forEach((b, n) => {
          const from = o.formants[n][0]
          const to = o.to?.[n]?.[0] ?? from
          b.set('bp', from + (to - from) * x, 6)
        })
      }
      if (i++ % 160 === 0) jitter = 1 + (this.rand() - 0.5) * (0.03 + (o.rough ?? 0) * 0.3)
      phase += (o.f0 * Math.pow(ratio, x) * jitter * (1 + 0.012 * Math.sin(t * 34))) / SAMPLE_RATE
      const p = phase - Math.floor(phase)
      let source = p < 0.6 ? Math.sin((p / 0.6) * Math.PI) - 0.38 : -0.38
      source += (this.rand() * 2 - 1) * (o.breath ?? 0.08)
      if (o.rough) source *= 1 - o.rough * 0.7 * (0.5 + 0.5 * Math.sin(phase * Math.PI))
      let v = 0
      for (let n = 0; n < bands.length; n++) v += bands[n].run(source) * o.formants[n][1]
      return Math.tanh(v * (5 + (o.rough ?? 0) * 10))
    })
  }

  /** Many tiny bursts: gravel, snow, leaves, sparks, falling debris */
  grains(o: Env & { count: number; f: number; spread?: number; q?: number; len?: number; type?: FilterKind }): void {
    const at = o.at ?? 0
    for (let n = 0; n < o.count; n++) {
      const x = this.rand()
      this.noise({
        at: at + x * o.dur,
        dur: (o.len ?? 0.012) * (0.5 + this.rand()),
        f: this.vary(o.f, o.spread ?? 0.5),
        q: o.q ?? 2,
        type: o.type,
        gain: (o.gain ?? 1) * (0.4 + this.rand() * 0.6) * (1 - x * ((o.k ?? 1) > 0 ? 0.7 : 0)),
        k: 2,
        a: 0.0008,
      })
    }
  }

  /** Cheap room tail for big skills: a few damped feedback delays */
  echo(mix = 0.25, delay = 0.071, feedback = 0.4): void {
    for (const [d, g] of [[delay, 1], [delay * 1.53, 0.8], [delay * 2.21, 0.6]] as const) {
      const n = Math.floor(d * SAMPLE_RATE)
      const line = new Float32Array(n)
      let low = 0
      for (let i = 0; i < this.out.length; i++) {
        const j = i % n
        const wet = line[j]
        low += (wet - low) * 0.45
        line[j] = this.out[i] + low * feedback
        this.out[i] += wet * mix * g
      }
    }
  }

  /** Soft clip, peak normalise and de-click: every sound leaves at the same level */
  finish(peak = 0.9): Float32Array {
    let max = 0
    for (let i = 0; i < this.out.length; i++) max = Math.max(max, Math.abs(this.out[i]))
    if (max === 0) return this.out
    const norm = 1.4 / max
    const tail = Math.min(this.out.length, Math.floor(SAMPLE_RATE * 0.012))
    const scale = peak / Math.tanh(1.4)
    for (let i = 0; i < this.out.length; i++) {
      const fade = Math.min(1, (this.out.length - i) / tail)
      this.out[i] = Math.tanh(this.out[i] * norm) * scale * fade
    }
    return this.out
  }
}
