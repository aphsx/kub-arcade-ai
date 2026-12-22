import { SOUNDS, usedClips, type Layer, type SoundDef, type SoundId } from '@/game/audio/bank'
import { CLIP_META } from '@/game/audio/clips.generated'
import { clipGain, crowdGate } from '@/game/audio/mix'

/** Interface sounds played from the CC0 recordings; everything else is in audio/bank. */
export type ClipId =
  | 'loot'
  | 'coin'
  | 'salvage'
  | 'levelup'
  | 'forge'
  | 'potion'
  | 'recall_start'
  | 'recall_complete'
  | 'modal_open'
  | 'modal_close'

export type AudioId = ClipId | SoundId

export interface PlayOpts {
  /** World position: quieter with distance and panned. Leave out for the player's own sounds */
  x?: number
  z?: number
  gain?: number
  /** Playback rate: below 1 is bigger and lower */
  rate?: number
  /** Seconds to wait, sample accurate */
  delay?: number
}

export interface AudioVolumes {
  master: number // 0..1
  sfx: number // 0..1
  music: number // 0..1
}

const AUDIO_PREFS_KEY = 'vr:audio-prefs:v1'

/**
 * CC0 recordings under /audio/cc0/rpg-audio/ for the interface, with +/-8% pitch and gain
 * variation.
 */
const SFX_CLIP_MAP: Record<ClipId, { clips: string[]; gain: number; synthFallback?: boolean }> = {
  coin: {
    clips: [
      '/audio/cc0/rpg-audio/handleCoins.ogg',
      '/audio/cc0/rpg-audio/handleCoins2.ogg',
    ],
    gain: 0.3,
  },
  loot: {
    clips: [
      '/audio/cc0/rpg-audio/handleSmallLeather.ogg',
      '/audio/cc0/rpg-audio/handleSmallLeather2.ogg',
      '/audio/cc0/rpg-audio/beltHandle1.ogg',
      '/audio/cc0/rpg-audio/beltHandle2.ogg',
      '/audio/cc0/rpg-audio/dropLeather.ogg',
    ],
    gain: 0.3,
  },
  salvage: {
    clips: [
      '/audio/cc0/rpg-audio/metalLatch.ogg',
      '/audio/cc0/rpg-audio/handleCoins.ogg',
      '/audio/cc0/rpg-audio/metalClick.ogg',
    ],
    gain: 0.34,
  },
  forge: {
    clips: [
      '/audio/cc0/rpg-audio/metalPot1.ogg',
      '/audio/cc0/rpg-audio/metalPot2.ogg',
      '/audio/cc0/rpg-audio/metalPot3.ogg',
      '/audio/cc0/rpg-audio/metalLatch.ogg',
    ],
    gain: 0.4,
    synthFallback: true,
  },
  potion: {
    clips: [
      '/audio/cc0/rpg-audio/bookPlace1.ogg',
      '/audio/cc0/rpg-audio/bookPlace2.ogg',
      '/audio/cc0/rpg-audio/bookPlace3.ogg',
    ],
    gain: 0.34,
    synthFallback: true,
  },
  modal_open: {
    clips: [
      '/audio/cc0/rpg-audio/bookOpen.ogg',
      '/audio/cc0/rpg-audio/doorOpen_1.ogg',
      '/audio/cc0/rpg-audio/doorOpen_2.ogg',
    ],
    gain: 0.22,
  },
  modal_close: {
    clips: [
      '/audio/cc0/rpg-audio/bookClose.ogg',
      '/audio/cc0/rpg-audio/doorClose_1.ogg',
      '/audio/cc0/rpg-audio/doorClose_2.ogg',
      '/audio/cc0/rpg-audio/doorClose_3.ogg',
      '/audio/cc0/rpg-audio/doorClose_4.ogg',
    ],
    gain: 0.2,
  },
  levelup: {
    clips: [
      '/audio/cc0/rpg-audio/handleCoins2.ogg',
      '/audio/cc0/rpg-audio/metalClick.ogg',
    ],
    gain: 0.34,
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

/** Metres: full volume inside, silent beyond */
const HEAR_FULL = 7
const HEAR_NONE = 42
const MAX_VOICES = 36

interface AmbienceTrack {
  osc1: OscillatorNode
  osc2: OscillatorNode
  filter: BiquadFilterNode
  gain: GainNode
  key: string
}

const BIOME_AMBIENCE_TONES: Record<string, { f1: number; f2: number; cutoff: number; vol: number }> = {
  town: { f1: 130.81, f2: 196.0, cutoff: 420, vol: 0.016 }, // Warm C3+G3 pad
  wild: { f1: 110.0, f2: 164.81, cutoff: 360, vol: 0.012 }, // A2+E3 meadow/forest
  harsh: { f1: 92.5, f2: 138.59, cutoff: 300, vol: 0.015 }, // F#2+C#3 desert/mines/frost
  void: { f1: 73.42, f2: 110.0, cutoff: 260, vol: 0.02 }, // D2+A2 obsidian/rift
  boss: { f1: 65.41, f2: 98.0, cutoff: 480, vol: 0.028 }, // Tense C2+G2 boss pulse
}

const sfxUrl = (clip: string): string => `/audio/sfx/${clip}.wav`

const isClip = (id: AudioId): id is ClipId => id in SFX_CLIP_MAP

export class AudioSynth {
  private ctx: AudioContext | null = null
  public enabled = true
  public volumes: AudioVolumes = { master: 0.85, sfx: 0.9, music: 0.65 }
  private readonly bufferCache = new Map<string, AudioBuffer>()
  private readonly loadingUrls = new Set<string>()
  private activeAmbience: AmbienceTrack | null = null
  private currentAmbienceKey = ''
  private preloaded = false
  private sfxBus: GainNode | null = null
  private voices = 0
  private readonly lastPlay = new Map<SoundId, number>()
  private readonly lastClip = new Map<Layer, string>()
  private readonly lastCrowd = new Map<string, number>()
  private warmQueue: string[] = []
  private warming = 0
  private readonly listener = { x: 0, z: 0, rx: 1, rz: 0 }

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
      if (AC) {
        this.ctx = new AC({ latencyHint: 'interactive' })
        // one compressor keeps a crowded fight from clipping
        const comp = this.ctx.createDynamicsCompressor()
        comp.threshold.value = -16
        comp.knee.value = 12
        comp.ratio.value = 5
        comp.attack.value = 0.003
        comp.release.value = 0.18
        this.sfxBus = this.ctx.createGain()
        // takes the edge off the top end, which is what tires the ear over a long session
        const soften = this.ctx.createBiquadFilter()
        soften.type = 'highshelf'
        soften.frequency.value = 5000
        soften.gain.value = -5
        this.sfxBus.connect(soften)
        soften.connect(comp)
        comp.connect(this.ctx.destination)
        this.applyBusGain()
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    if (this.ctx && !this.preloaded) {
      this.preloaded = true
      for (const t of ['loot', 'coin', 'forge', 'modal_open', 'modal_close'] as const) {
        for (const url of SFX_CLIP_MAP[t].clips) void this.ensureBuffer(url)
      }
      this.pump()
    }
  }

  /** Where the player stands and which way is screen right, for distance and panning. */
  public setListener(x: number, z: number, rightX: number, rightZ: number): void {
    const len = Math.hypot(rightX, rightZ) || 1
    this.listener.x = x
    this.listener.z = z
    this.listener.rx = rightX / len
    this.listener.rz = rightZ / len
  }

  /** Loads recordings ahead of time, a few at once, so a first cast is never silent. */
  public prewarm(ids: readonly SoundId[]): void {
    for (const clip of usedClips(ids)) {
      const url = sfxUrl(clip)
      if (!this.bufferCache.has(url) && !this.warmQueue.includes(url)) this.warmQueue.push(url)
    }
    this.pump()
  }

  private pump(): void {
    while (this.ctx && this.warming < 4 && this.warmQueue.length) {
      this.warming++
      void this.ensureBuffer(this.warmQueue.shift()!).finally(() => {
        this.warming--
        this.pump()
      })
    }
  }

  /** A clip of this layer that is loaded and, when there is a choice, not the one just heard. */
  private pick(layer: Layer): string | null {
    const all = layer.clips.split(' ')
    const ready = all.filter((c) => this.bufferCache.has(sfxUrl(c)))
    if (ready.length < all.length) for (const c of all) void this.ensureBuffer(sfxUrl(c))
    if (!ready.length) return null
    const last = this.lastClip.get(layer)
    const fresh = ready.length > 1 ? ready.filter((c) => c !== last) : ready
    const clip = fresh[Math.floor(Math.random() * fresh.length)]
    this.lastClip.set(layer, clip)
    return clip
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
    this.applyBusGain()
    this.savePrefs()
    return { ...this.volumes }
  }

  public toggle(): boolean {
    this.enabled = !this.enabled
    this.updateAmbienceGain()
    this.applyBusGain()
    this.savePrefs()
    return this.enabled
  }

  private applyBusGain(): void {
    if (!this.ctx || !this.sfxBus) return
    const target = this.enabled ? this.volumes.master * this.volumes.sfx : 0
    this.sfxBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03)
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

  public play(id: AudioId, opts: PlayOpts = {}): void {
    const ctx = this.ctx
    if (!ctx || !this.sfxBus || !this.enabled || this.volumes.master * this.volumes.sfx <= 0.001) return
    // a suspended context would hold every sound and release them all at once
    if (ctx.state !== 'running') {
      void ctx.resume()
      return
    }

    let gain = opts.gain ?? 1
    let pan = 0
    if (opts.x !== undefined && opts.z !== undefined) {
      const dx = opts.x - this.listener.x
      const dz = opts.z - this.listener.z
      const far = Math.min(1, Math.max(0, (Math.hypot(dx, dz) - HEAR_FULL) / (HEAR_NONE - HEAR_FULL)))
      gain *= (1 - far) * (1 - far)
      if (gain <= 0.01) return
      pan = Math.max(-0.75, Math.min(0.75, (dx * this.listener.rx + dz * this.listener.rz) / 18))
    }

    if (isClip(id)) {
      this.playClip(id, gain, pan)
      return
    }

    const def = SOUNDS[id] as SoundDef
    const at = ctx.currentTime + (opts.delay ?? 0)
    if (at - (this.lastPlay.get(id) ?? -1) < (def.gap ?? 0.03)) return
    const crowd = crowdGate(id)
    if (crowd && at - (this.lastCrowd.get(crowd.key) ?? -1e3) < crowd.gap) return
    if (this.voices >= MAX_VOICES || (this.voices >= MAX_VOICES * 0.7 && gain < 0.3)) return
    this.lastPlay.set(id, at)
    if (crowd) this.lastCrowd.set(crowd.key, at)
    const rate = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (def.jitter ?? 0.05))
    const level = gain * (0.93 + Math.random() * 0.14)
    for (const layer of def.layers) {
      const clip = this.pick(layer)
      if (!clip) continue
      const from = layer.hit ? Math.max(0, CLIP_META[clip][1] - 0.04) : 0
      this.start(this.bufferCache.get(sfxUrl(clip))!, level * clipGain(id, clip, layer.db), rate * (layer.rate ?? 1), pan, at + (layer.at ?? 0), from, layer.dur)
    }
  }

  private start(buffer: AudioBuffer, gain: number, rate: number, pan: number, at: number, from = 0, dur?: number): void {
    const ctx = this.ctx
    if (!ctx || !this.sfxBus) return
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    const g = ctx.createGain()
    if (from > 0) {
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(gain, at + 0.012)
    } else g.gain.setValueAtTime(gain, at)
    if (dur) {
      g.gain.setValueAtTime(gain, at + dur * 0.6)
      g.gain.linearRampToValueAtTime(0, at + dur)
    }
    src.connect(g)
    let out: AudioNode = g
    if (Math.abs(pan) > 0.05 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      g.connect(p)
      out = p
    }
    out.connect(this.sfxBus)
    this.voices++
    src.onended = () => {
      this.voices--
      out.disconnect()
    }
    src.start(at, from)
    if (dur) src.stop(at + dur + 0.02)
  }

  private playClip(id: ClipId, gain: number, pan: number): void {
    if (!this.ctx) return
    const spec = SFX_CLIP_MAP[id]
    const url = spec.clips[Math.floor(Math.random() * spec.clips.length)]
    const buf = this.bufferCache.get(url)
    if (buf) {
      this.start(buf, spec.gain * gain * (0.92 + Math.random() * 0.16), 0.92 + Math.random() * 0.16, pan, this.ctx.currentTime)
      if (!spec.synthFallback) return
    } else void this.ensureBuffer(url)
    // Synth accent, or the whole sound while the recording is still decoding
    this.playSynthAccent(id, gain)
  }

  private playSynthAccent(type: ClipId, level: number): void {
    if (!this.ctx || !this.sfxBus) return
    try {
      const now = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.connect(gain)
      gain.connect(this.sfxBus)
      const v = (base: number) => Math.max(0.001, base * level)

      if (type === 'levelup' || type === 'forge') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(440, now)
        osc.frequency.setValueAtTime(554, now + 0.07)
        osc.frequency.setValueAtTime(659, now + 0.14)
        osc.frequency.setValueAtTime(880, now + 0.21)
        gain.gain.setValueAtTime(v(0.05), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
        osc.start(now)
        osc.stop(now + 0.36)
      } else if (type === 'recall_start') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(392, now)
        osc.frequency.exponentialRampToValueAtTime(784, now + 0.42)
        gain.gain.setValueAtTime(v(0.045), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
        osc.start(now)
        osc.stop(now + 0.45)
      } else if (type === 'recall_complete') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(523.25, now)
        osc.frequency.setValueAtTime(659.25, now + 0.07)
        osc.frequency.setValueAtTime(783.99, now + 0.14)
        osc.frequency.setValueAtTime(1046.5, now + 0.21)
        gain.gain.setValueAtTime(v(0.05), now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44)
        osc.start(now)
        osc.stop(now + 0.44)
      } else if (type === 'potion') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(480, now)
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.16)
        gain.gain.setValueAtTime(v(0.04), now)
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
    this.warmQueue = []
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
      this.sfxBus = null
    }
  }
}
