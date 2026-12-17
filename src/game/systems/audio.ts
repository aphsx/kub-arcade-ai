export type SfxType =
  | 'shoot'
  | 'swing'
  | 'heavy'
  | 'hit'
  | 'crit'
  | 'poise_break'
  | 'perfect_dodge'
  | 'loot'
  | 'coin'
  | 'salvage'
  | 'levelup'
  | 'forge'
  | 'potion'
  | 'footstep'
  | 'dash'
  | 'boss'
  | 'hurt'
  | 'recall_start'
  | 'recall_complete'
  | 'modal_open'
  | 'modal_close'

export interface AudioVolumes {
  master: number // 0..1
  sfx: number // 0..1
  music: number // 0..1
}

const AUDIO_PREFS_KEY = 'vr:audio-prefs:v1'

/**
 * Curated mapping of all 51 CC0 .ogg files under /audio/cc0/rpg-audio/
 * with +/-8% pitch & gain micro-randomization so repeated combat hits feel organic.
 */
const SFX_CLIP_MAP: Record<SfxType, { clips: string[]; gain: number; synthFallback?: boolean }> = {
  swing: {
    clips: [
      '/audio/cc0/rpg-audio/drawKnife1.ogg',
      '/audio/cc0/rpg-audio/drawKnife2.ogg',
      '/audio/cc0/rpg-audio/drawKnife3.ogg',
      '/audio/cc0/rpg-audio/knifeSlice.ogg',
      '/audio/cc0/rpg-audio/knifeSlice2.ogg',
    ],
    gain: 0.42,
  },
  heavy: {
    clips: [
      '/audio/cc0/rpg-audio/chop.ogg',
      '/audio/cc0/rpg-audio/knifeSlice2.ogg',
      '/audio/cc0/rpg-audio/metalPot1.ogg',
    ],
    gain: 0.56,
  },
  shoot: {
    clips: [
      '/audio/cc0/rpg-audio/cloth1.ogg',
      '/audio/cc0/rpg-audio/cloth2.ogg',
      '/audio/cc0/rpg-audio/bookFlip1.ogg',
      '/audio/cc0/rpg-audio/bookFlip2.ogg',
      '/audio/cc0/rpg-audio/bookFlip3.ogg',
    ],
    gain: 0.38,
  },
  hit: {
    clips: [
      '/audio/cc0/rpg-audio/chop.ogg',
      '/audio/cc0/rpg-audio/dropLeather.ogg',
      '/audio/cc0/rpg-audio/metalClick.ogg',
    ],
    gain: 0.45,
  },
  crit: {
    clips: [
      '/audio/cc0/rpg-audio/metalPot1.ogg',
      '/audio/cc0/rpg-audio/metalPot2.ogg',
      '/audio/cc0/rpg-audio/knifeSlice.ogg',
    ],
    gain: 0.55,
    synthFallback: true,
  },
  poise_break: {
    clips: [
      '/audio/cc0/rpg-audio/metalPot3.ogg',
      '/audio/cc0/rpg-audio/metalLatch.ogg',
      '/audio/cc0/rpg-audio/chop.ogg',
    ],
    gain: 0.65,
    synthFallback: true,
  },
  perfect_dodge: {
    clips: [
      '/audio/cc0/rpg-audio/clothBelt.ogg',
      '/audio/cc0/rpg-audio/clothBelt2.ogg',
      '/audio/cc0/rpg-audio/metalClick.ogg',
    ],
    gain: 0.5,
    synthFallback: true,
  },
  dash: {
    clips: [
      '/audio/cc0/rpg-audio/cloth3.ogg',
      '/audio/cc0/rpg-audio/cloth4.ogg',
      '/audio/cc0/rpg-audio/clothBelt.ogg',
    ],
    gain: 0.4,
  },
  footstep: {
    clips: [
      '/audio/cc0/rpg-audio/footstep00.ogg',
      '/audio/cc0/rpg-audio/footstep01.ogg',
      '/audio/cc0/rpg-audio/footstep02.ogg',
      '/audio/cc0/rpg-audio/footstep03.ogg',
      '/audio/cc0/rpg-audio/footstep04.ogg',
      '/audio/cc0/rpg-audio/footstep05.ogg',
      '/audio/cc0/rpg-audio/footstep06.ogg',
      '/audio/cc0/rpg-audio/footstep07.ogg',
      '/audio/cc0/rpg-audio/footstep08.ogg',
      '/audio/cc0/rpg-audio/footstep09.ogg',
    ],
    gain: 0.24,
  },
  coin: {
    clips: [
      '/audio/cc0/rpg-audio/handleCoins.ogg',
      '/audio/cc0/rpg-audio/handleCoins2.ogg',
    ],
    gain: 0.48,
  },
  loot: {
    clips: [
      '/audio/cc0/rpg-audio/handleSmallLeather.ogg',
      '/audio/cc0/rpg-audio/handleSmallLeather2.ogg',
      '/audio/cc0/rpg-audio/beltHandle1.ogg',
      '/audio/cc0/rpg-audio/beltHandle2.ogg',
      '/audio/cc0/rpg-audio/dropLeather.ogg',
    ],
    gain: 0.46,
  },
  salvage: {
    clips: [
      '/audio/cc0/rpg-audio/metalLatch.ogg',
      '/audio/cc0/rpg-audio/handleCoins.ogg',
      '/audio/cc0/rpg-audio/metalClick.ogg',
    ],
    gain: 0.48,
  },
  forge: {
    clips: [
      '/audio/cc0/rpg-audio/metalPot1.ogg',
      '/audio/cc0/rpg-audio/metalPot2.ogg',
      '/audio/cc0/rpg-audio/metalPot3.ogg',
      '/audio/cc0/rpg-audio/metalLatch.ogg',
    ],
    gain: 0.55,
    synthFallback: true,
  },
  potion: {
    clips: [
      '/audio/cc0/rpg-audio/bookPlace1.ogg',
      '/audio/cc0/rpg-audio/bookPlace2.ogg',
      '/audio/cc0/rpg-audio/bookPlace3.ogg',
    ],
    gain: 0.45,
    synthFallback: true,
  },
  modal_open: {
    clips: [
      '/audio/cc0/rpg-audio/bookOpen.ogg',
      '/audio/cc0/rpg-audio/doorOpen_1.ogg',
      '/audio/cc0/rpg-audio/doorOpen_2.ogg',
    ],
    gain: 0.35,
  },
  modal_close: {
    clips: [
      '/audio/cc0/rpg-audio/bookClose.ogg',
      '/audio/cc0/rpg-audio/doorClose_1.ogg',
      '/audio/cc0/rpg-audio/doorClose_2.ogg',
      '/audio/cc0/rpg-audio/doorClose_3.ogg',
      '/audio/cc0/rpg-audio/doorClose_4.ogg',
    ],
    gain: 0.32,
  },
  boss: {
    clips: [
      '/audio/cc0/rpg-audio/creak1.ogg',
      '/audio/cc0/rpg-audio/creak2.ogg',
      '/audio/cc0/rpg-audio/creak3.ogg',
    ],
    gain: 0.55,
    synthFallback: true,
  },
  hurt: {
    clips: [
      '/audio/cc0/rpg-audio/dropLeather.ogg',
      '/audio/cc0/rpg-audio/chop.ogg',
    ],
    gain: 0.5,
    synthFallback: true,
  },
  levelup: {
    clips: [
      '/audio/cc0/rpg-audio/handleCoins2.ogg',
      '/audio/cc0/rpg-audio/metalClick.ogg',
    ],
    gain: 0.45,
    synthFallback: true,
  },
  recall_start: {
    clips: ['/audio/cc0/rpg-audio/bookOpen.ogg'],
    gain: 0.38,
    synthFallback: true,
  },
  recall_complete: {
    clips: ['/audio/cc0/rpg-audio/doorOpen_2.ogg'],
    gain: 0.44,
    synthFallback: true,
  },
}

interface AmbienceTrack {
  osc1: OscillatorNode
  osc2: OscillatorNode
  filter: BiquadFilterNode
  gain: GainNode
  key: string
}

const BIOME_AMBIENCE_TONES: Record<string, { f1: number; f2: number; cutoff: number; vol: number }> = {
  town: { f1: 130.81, f2: 196.0, cutoff: 420, vol: 0.032 }, // Warm C3+G3 pad
  wild: { f1: 110.0, f2: 164.81, cutoff: 360, vol: 0.026 }, // A2+E3 meadow/forest
  harsh: { f1: 92.5, f2: 138.59, cutoff: 300, vol: 0.03 }, // F#2+C#3 desert/mines/frost
  void: { f1: 73.42, f2: 110.0, cutoff: 260, vol: 0.038 }, // D2+A2 obsidian/rift
  boss: { f1: 65.41, f2: 98.0, cutoff: 480, vol: 0.045 }, // Tense C2+G2 boss pulse
}

export class AudioSynth {
  private ctx: AudioContext | null = null
  public enabled = true
  public volumes: AudioVolumes = { master: 0.85, sfx: 0.9, music: 0.65 }
  private readonly bufferCache = new Map<string, AudioBuffer>()
  private readonly loadingUrls = new Set<string>()
  private activeAmbience: AmbienceTrack | null = null
  private currentAmbienceKey = ''
  private preloaded = false

  constructor() {
    this.loadSavedPrefs()
  }

  private loadSavedPrefs(): void {
    if (typeof window === 'undefined') return
    try {
      const raw = window.localStorage.getItem(AUDIO_PREFS_KEY)
      if (!raw) return
      const parsed = JSON.parse(raw) as Partial<AudioVolumes & { enabled: boolean }>
      if (typeof parsed.master === 'number') this.volumes.master = Math.max(0, Math.min(1, parsed.master))
      if (typeof parsed.sfx === 'number') this.volumes.sfx = Math.max(0, Math.min(1, parsed.sfx))
      if (typeof parsed.music === 'number') this.volumes.music = Math.max(0, Math.min(1, parsed.music))
      if (typeof parsed.enabled === 'boolean') this.enabled = parsed.enabled
    } catch {
      // ignore malformed prefs
    }
  }

  private savePrefs(): void {
    if (typeof window === 'undefined') return
    try {
      window.localStorage.setItem(
        AUDIO_PREFS_KEY,
        JSON.stringify({ ...this.volumes, enabled: this.enabled }),
      )
    } catch {
      // ignore quota errors
    }
  }

  public init(): void {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AC) this.ctx = new AC()
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    if (this.ctx && !this.preloaded) {
      this.preloaded = true
      // Preload core combat & footstep .ogg clips lazily in background
      const coreTypes: SfxType[] = ['swing', 'heavy', 'hit', 'crit', 'coin', 'loot', 'footstep', 'dash', 'forge']
      for (const t of coreTypes) {
        for (const url of SFX_CLIP_MAP[t].clips) {
          void this.ensureBuffer(url)
        }
      }
    }
  }

  private async ensureBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null
    const cached = this.bufferCache.get(url)
    if (cached) return cached
    if (this.loadingUrls.has(url)) return null
    this.loadingUrls.add(url)
    try {
      const res = await fetch(url)
      if (!res.ok) return null
      const arr = await res.arrayBuffer()
      if (!this.ctx) return null
      const decoded = await this.ctx.decodeAudioData(arr)
      this.bufferCache.set(url, decoded)
      return decoded
    } catch {
      return null
    } finally {
      this.loadingUrls.delete(url)
    }
  }

  public setVolumes(patch: Partial<AudioVolumes>): AudioVolumes {
    if (typeof patch.master === 'number') this.volumes.master = Math.max(0, Math.min(1, patch.master))
    if (typeof patch.sfx === 'number') this.volumes.sfx = Math.max(0, Math.min(1, patch.sfx))
    if (typeof patch.music === 'number') this.volumes.music = Math.max(0, Math.min(1, patch.music))
    this.updateAmbienceGain()
    this.savePrefs()
    return { ...this.volumes }
  }

  public toggle(): boolean {
    this.enabled = !this.enabled
    this.updateAmbienceGain()
    this.savePrefs()
    return this.enabled
  }

  private updateAmbienceGain(): void {
    if (!this.ctx || !this.activeAmbience) return
    const tone = BIOME_AMBIENCE_TONES[this.activeAmbience.key] ?? BIOME_AMBIENCE_TONES.wild
    const target = this.enabled ? tone.vol * this.volumes.master * this.volumes.music : 0.0001
    const now = this.ctx.currentTime
    this.activeAmbience.gain.gain.cancelScheduledValues(now)
    this.activeAmbience.gain.gain.setValueAtTime(Math.max(0.0001, this.activeAmbience.gain.gain.value), now)
    this.activeAmbience.gain.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + 0.35)
  }

  /** Smooth 1.5s crossfade biome ambience & boss tension bed (zero 404 spam). */
  public setBiomeAmbience(zoneId: number, isRift: boolean, isBoss: boolean): void {
    const key = isBoss
      ? 'boss'
      : isRift || zoneId >= 8
        ? 'void'
        : zoneId === 0
          ? 'town'
          : zoneId >= 4
            ? 'harsh'
            : 'wild'
    if (key === this.currentAmbienceKey) return
    this.currentAmbienceKey = key
    if (!this.ctx) return

    const now = this.ctx.currentTime
    // Fade out previous bed over 1.5s
    if (this.activeAmbience) {
      const old = this.activeAmbience
      this.activeAmbience = null
      try {
        old.gain.gain.cancelScheduledValues(now)
        old.gain.gain.setValueAtTime(Math.max(0.0001, old.gain.gain.value), now)
        old.gain.gain.linearRampToValueAtTime(0.0001, now + 1.5)
        old.osc1.stop(now + 1.55)
        old.osc2.stop(now + 1.55)
      } catch {
        // ignore stopped nodes
      }
    }

    const tone = BIOME_AMBIENCE_TONES[key] ?? BIOME_AMBIENCE_TONES.wild
    try {
      const osc1 = this.ctx.createOscillator()
      const osc2 = this.ctx.createOscillator()
      const filter = this.ctx.createBiquadFilter()
      const gain = this.ctx.createGain()

      osc1.type = 'sine'
      osc2.type = 'triangle'
      osc1.frequency.setValueAtTime(tone.f1, now)
      osc2.frequency.setValueAtTime(tone.f2, now)
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(tone.cutoff, now)

      const targetVol = this.enabled ? tone.vol * this.volumes.master * this.volumes.music : 0.0001
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, targetVol), now + 1.5)

      osc1.connect(filter)
      osc2.connect(filter)
      filter.connect(gain)
      gain.connect(this.ctx.destination)
      osc1.start(now)
      osc2.start(now)

      this.activeAmbience = { osc1, osc2, filter, gain, key }
    } catch {
      // ignore Web Audio init block
    }
  }

  public play(type: SfxType): void {
    if (!this.enabled || !this.ctx) return
    const sfxVol = this.volumes.master * this.volumes.sfx
    if (sfxVol <= 0.001) return

    const spec = SFX_CLIP_MAP[type]
    if (spec && spec.clips.length > 0) {
      const url = spec.clips[Math.floor(Math.random() * spec.clips.length)]
      const buf = this.bufferCache.get(url)
      if (buf) {
        try {
          const src = this.ctx.createBufferSource()
          src.buffer = buf
          // +/-8% pitch & gain micro-randomization
          src.playbackRate.value = 0.92 + Math.random() * 0.16
          const g = this.ctx.createGain()
          g.gain.value = spec.gain * sfxVol * (0.92 + Math.random() * 0.16)
          src.connect(g)
          g.connect(this.ctx.destination)
          src.start(this.ctx.currentTime)
          if (!spec.synthFallback) return
        } catch {
          // fall through to synth
        }
      } else {
        void this.ensureBuffer(url)
      }
    }

    // Crisp synth accent / fallback while buffer decodes
    this.playSynthAccent(type, sfxVol)
  }

  private playSynthAccent(type: SfxType, sfxVol: number): void {
    if (!this.ctx) return
    try {
      const now = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.connect(gain)
      gain.connect(this.ctx.destination)
      const v = (base: number) => Math.max(0.001, base * sfxVol)

      if (type === 'crit' || type === 'poise_break') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(type === 'poise_break' ? 880 : 720, now)
        osc.frequency.exponentialRampToValueAtTime(260, now + 0.14)
        gain.gain.setValueAtTime(v(0.08), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
        osc.start(now)
        osc.stop(now + 0.14)
      } else if (type === 'perfect_dodge') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(880, now)
        osc.frequency.setValueAtTime(1320, now + 0.05)
        gain.gain.setValueAtTime(v(0.09), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2)
        osc.start(now)
        osc.stop(now + 0.2)
      } else if (type === 'levelup' || type === 'forge') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(440, now)
        osc.frequency.setValueAtTime(554, now + 0.07)
        osc.frequency.setValueAtTime(659, now + 0.14)
        osc.frequency.setValueAtTime(880, now + 0.21)
        gain.gain.setValueAtTime(v(0.1), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
        osc.start(now)
        osc.stop(now + 0.36)
      } else if (type === 'boss') {
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(105, now)
        osc.frequency.exponentialRampToValueAtTime(44, now + 0.42)
        gain.gain.setValueAtTime(v(0.12), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
        osc.start(now)
        osc.stop(now + 0.42)
      } else if (type === 'hurt') {
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(140, now)
        osc.frequency.exponentialRampToValueAtTime(58, now + 0.12)
        gain.gain.setValueAtTime(v(0.08), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
        osc.start(now)
        osc.stop(now + 0.12)
      } else if (type === 'recall_start') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(392, now)
        osc.frequency.exponentialRampToValueAtTime(784, now + 0.42)
        gain.gain.setValueAtTime(v(0.08), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
        osc.start(now)
        osc.stop(now + 0.45)
      } else if (type === 'recall_complete') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(523.25, now)
        osc.frequency.setValueAtTime(659.25, now + 0.07)
        osc.frequency.setValueAtTime(783.99, now + 0.14)
        osc.frequency.setValueAtTime(1046.5, now + 0.21)
        gain.gain.setValueAtTime(v(0.1), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44)
        osc.start(now)
        osc.stop(now + 0.44)
      } else if (type === 'potion') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(480, now)
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.16)
        gain.gain.setValueAtTime(v(0.07), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
        osc.start(now)
        osc.stop(now + 0.18)
      } else {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(320, now)
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.07)
        gain.gain.setValueAtTime(v(0.05), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
        osc.start(now)
        osc.stop(now + 0.07)
      }
    } catch {
      // Audio playback blocked or closed
    }
  }

  public dispose(): void {
    if (this.activeAmbience) {
      try {
        this.activeAmbience.osc1.stop()
        this.activeAmbience.osc2.stop()
      } catch {
        // ignore
      }
      this.activeAmbience = null
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}
