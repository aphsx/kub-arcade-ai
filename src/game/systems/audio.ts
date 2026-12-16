export type SfxType =
  | 'shoot'
  | 'swing'
  | 'hit'
  | 'crit'
  | 'loot'
  | 'coin'
  | 'levelup'
  | 'forge'
  | 'dash'
  | 'boss'
  | 'hurt'
  | 'recall_start'
  | 'recall_complete'

/** Procedural Web Audio API sound effects (zero external audio files). */
export class AudioSynth {
  private ctx: AudioContext | null = null
  public enabled = true

  public init(): void {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (AC) this.ctx = new AC()
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
  }

  public toggle(): boolean {
    this.enabled = !this.enabled
    return this.enabled
  }

  public play(type: SfxType): void {
    if (!this.enabled || !this.ctx) return
    try {
      const now = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.connect(gain)
      gain.connect(this.ctx.destination)

      if (type === 'shoot') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(560, now)
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.08)
        gain.gain.setValueAtTime(0.08, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08)
        osc.start(now)
        osc.stop(now + 0.08)
      } else if (type === 'swing') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(280, now)
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.09)
        gain.gain.setValueAtTime(0.075, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09)
        osc.start(now)
        osc.stop(now + 0.09)
      } else if (type === 'hit') {
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(190, now)
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.07)
        gain.gain.setValueAtTime(0.07, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07)
        osc.start(now)
        osc.stop(now + 0.07)
      } else if (type === 'crit') {
        osc.type = 'square'
        osc.frequency.setValueAtTime(720, now)
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.12)
        gain.gain.setValueAtTime(0.08, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
        osc.start(now)
        osc.stop(now + 0.12)
      } else if (type === 'loot' || type === 'coin') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(660, now)
        osc.frequency.setValueAtTime(990, now + 0.07)
        gain.gain.setValueAtTime(0.1, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
        osc.start(now)
        osc.stop(now + 0.22)
      } else if (type === 'levelup' || type === 'forge') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(440, now)
        osc.frequency.setValueAtTime(554, now + 0.08)
        osc.frequency.setValueAtTime(659, now + 0.16)
        osc.frequency.setValueAtTime(880, now + 0.24)
        gain.gain.setValueAtTime(0.12, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42)
        osc.start(now)
        osc.stop(now + 0.42)
      } else if (type === 'dash') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(300, now)
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.12)
        gain.gain.setValueAtTime(0.08, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
        osc.start(now)
        osc.stop(now + 0.12)
      } else if (type === 'boss') {
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(110, now)
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.45)
        gain.gain.setValueAtTime(0.15, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
        osc.start(now)
        osc.stop(now + 0.45)
      } else if (type === 'hurt') {
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(150, now)
        osc.frequency.exponentialRampToValueAtTime(60, now + 0.14)
        gain.gain.setValueAtTime(0.1, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
        osc.start(now)
        osc.stop(now + 0.14)
      } else if (type === 'recall_start') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(392, now)
        osc.frequency.exponentialRampToValueAtTime(784, now + 0.45)
        gain.gain.setValueAtTime(0.09, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5)
        osc.start(now)
        osc.stop(now + 0.5)
      } else if (type === 'recall_complete') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(523.25, now)
        osc.frequency.setValueAtTime(659.25, now + 0.07)
        osc.frequency.setValueAtTime(783.99, now + 0.14)
        osc.frequency.setValueAtTime(1046.5, now + 0.21)
        gain.gain.setValueAtTime(0.13, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48)
        osc.start(now)
        osc.stop(now + 0.48)
      }
    } catch {
      // Audio playback blocked or closed
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}
