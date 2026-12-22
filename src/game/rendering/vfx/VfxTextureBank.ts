import * as THREE from 'three'

export type VfxTextureKey =
  | 'flame'
  | 'flameAlt'
  | 'fire'
  | 'fireAlt'
  | 'spark'
  | 'sparkBolt'
  | 'sparkBurst'
  | 'star'
  | 'starSharp'
  | 'starBurst'
  | 'smoke'
  | 'smokePuff'
  | 'smokeDark'
  | 'magic'
  | 'magicRune'
  | 'magicFrost'
  | 'magicArcane'
  | 'magicHoly'
  | 'ring'
  | 'ringThin'
  | 'ringHalo'
  | 'ringGlow'
  | 'flare'
  | 'slash'
  | 'slashAlt'
  | 'slashHeavy'
  | 'slashArc'
  | 'scratch'
  | 'twirl'
  | 'twirlSwirl'
  | 'twirlVortex'
  | 'scorch'
  | 'scorchCrater'
  | 'scorchCrack'
  | 'trace'
  | 'traceStreak'
  | 'traceArrow'
  | 'softGlow'
  | 'lightBeam'
  | 'lightHalo'
  | 'dirt'
  | 'dirtChunk'
  | 'muzzle'
  | 'muzzleCone'

const TEXTURE_URLS: Record<VfxTextureKey, string> = {
  flame: '/vfx/cc0/particles/flame_01.png',
  flameAlt: '/vfx/cc0/particles/flame_03.png',
  fire: '/vfx/cc0/particles/fire_01.png',
  fireAlt: '/vfx/cc0/particles/fire_02.png',
  spark: '/vfx/cc0/particles/spark_04.png',
  sparkBolt: '/vfx/cc0/particles/spark_05.png',
  sparkBurst: '/vfx/cc0/particles/spark_06.png',
  star: '/vfx/cc0/particles/star_07.png',
  starSharp: '/vfx/cc0/particles/star_08.png',
  starBurst: '/vfx/cc0/particles/star_04.png',
  smoke: '/vfx/cc0/particles/smoke_04.png',
  smokePuff: '/vfx/cc0/particles/smoke_01.png',
  smokeDark: '/vfx/cc0/particles/smoke_07.png',
  magic: '/vfx/cc0/particles/magic_04.png',
  magicRune: '/vfx/cc0/particles/magic_01.png',
  magicFrost: '/vfx/cc0/particles/magic_05.png',
  magicArcane: '/vfx/cc0/particles/magic_02.png',
  magicHoly: '/vfx/cc0/particles/magic_03.png',
  ring: '/vfx/cc0/particles/circle_02.png',
  ringThin: '/vfx/cc0/particles/circle_01.png',
  ringHalo: '/vfx/cc0/particles/circle_03.png',
  ringGlow: '/vfx/cc0/particles/circle_05.png',
  flare: '/vfx/cc0/particles/flare_01.png',
  slash: '/vfx/cc0/particles/slash_01.png',
  slashAlt: '/vfx/cc0/particles/slash_02.png',
  slashHeavy: '/vfx/cc0/particles/slash_03.png',
  slashArc: '/vfx/cc0/particles/slash_04.png',
  scratch: '/vfx/cc0/particles/scratch_01.png',
  twirl: '/vfx/cc0/particles/twirl_01.png',
  twirlSwirl: '/vfx/cc0/particles/twirl_02.png',
  twirlVortex: '/vfx/cc0/particles/twirl_03.png',
  scorch: '/vfx/cc0/particles/scorch_01.png',
  scorchCrater: '/vfx/cc0/particles/scorch_02.png',
  scorchCrack: '/vfx/cc0/particles/scorch_03.png',
  trace: '/vfx/cc0/particles/trace_01.png',
  traceStreak: '/vfx/cc0/particles/trace_05.png',
  traceArrow: '/vfx/cc0/particles/trace_06.png',
  softGlow: '/vfx/cc0/particles/light_02.png',
  lightBeam: '/vfx/cc0/particles/light_01.png',
  lightHalo: '/vfx/cc0/particles/light_03.png',
  dirt: '/vfx/cc0/particles/dirt_01.png',
  dirtChunk: '/vfx/cc0/particles/dirt_02.png',
  muzzle: '/vfx/cc0/particles/muzzle_01.png',
  muzzleCone: '/vfx/cc0/particles/muzzle_04.png',
}

function createProceduralFallbackCanvas(key: VfxTextureKey): HTMLCanvasElement {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  const cx = size * 0.5
  const cy = size * 0.5
  ctx.clearRect(0, 0, size, size)

  if (key === 'ring') {
    const grad = ctx.createRadialGradient(cx, cy, size * 0.28, cx, cy, size * 0.48)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(0.55, 'rgba(255,255,255,0.95)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  } else if (key === 'slash' || key === 'slashHeavy') {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(-0.35)
    const grad = ctx.createLinearGradient(-cx, 0, cx, 0)
    grad.addColorStop(0, 'rgba(255,255,255,0)')
    grad.addColorStop(0.45, 'rgba(255,255,255,0.95)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(0, 0, size * 0.46, key === 'slashHeavy' ? size * 0.14 : size * 0.09, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  } else if (key === 'spark' || key === 'star' || key === 'flare') {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.25, 'rgba(255,255,255,0.7)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillRect(cx - 2, size * 0.12, 4, size * 0.76)
    ctx.fillRect(size * 0.12, cy - 2, size * 0.76, 4)
  } else {
    // Soft feathered radial glow (smoke, flame, fire, magic, twirl, scorch, trace, softGlow)
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.65)')
    grad.addColorStop(0.7, 'rgba(255,255,255,0.2)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }

  return canvas
}

/**
 * Lazy-loaded, cached CC0 VFX texture bank.
 * Immediately returns a feathered procedural CanvasTexture (never a solid white square)
 * and upgrades in-place once the corresponding Kenney CC0 PNG finishes loading.
 */
class VfxTextureBankImpl {
  private readonly cache = new Map<VfxTextureKey, THREE.Texture>()

  public get(key: VfxTextureKey): THREE.Texture {
    const existing = this.cache.get(key)
    if (existing) return existing

    const fallbackCanvas =
      typeof document !== 'undefined' ? createProceduralFallbackCanvas(key) : null
    const tex = fallbackCanvas ? new THREE.CanvasTexture(fallbackCanvas) : new THREE.Texture()
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.needsUpdate = true
    this.cache.set(key, tex)

    if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        tex.image = img
        tex.needsUpdate = true
      }
      img.onerror = () => {
        // Keep feathered procedural CanvasTexture fallback silently
      }
      img.src = TEXTURE_URLS[key]
    }

    return tex
  }

  /** Every texture created so far (boot pre-uploads them so a skill's first cast doesn't upload mid-fight). */
  public loadedTextures(): IterableIterator<THREE.Texture> {
    return this.cache.values()
  }

  public preloadAll(): void {
    for (const key of Object.keys(TEXTURE_URLS) as VfxTextureKey[]) {
      this.get(key)
    }
  }

  public dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose()
    }
    this.cache.clear()
  }
}

export const VfxTextureBank = new VfxTextureBankImpl()
