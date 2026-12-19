/**
 * Clean-Room Three.js 3D-to-2D Stylized Icon Baker
 *
 * - Single shared offscreen WebGLRenderer with sequential promise queue
 * - Automatic idle disposal + WEBGL_lose_context (default 6000ms)
 * - Multi-pass separation: Pass 1 (WebGL cutout) -> Pass 2 (crop/outline/shadow) -> Pass 3 (card)
 * - Failure-safe, versioned IndexedDB persistence
 *   (`v{cacheVersion}:{mode}:{outlineStyle}:p{passDepth}:{size}:{id}:{variantKey ?? 'default'}`)
 */
import * as THREE from 'three'

/** Lighting, color grading, and shading look (independent of outline/border). */
export type IconStyleMode = 'faithful' | 'stylized-icon' | 'glossy-toy'
/** Silhouette outline & drop-shadow preset (composable with any IconStyleMode). */
export type IconOutlineStyle = 'none' | 'ink' | 'sticker'
export type IconPassDepth = 1 | 2 | 3

export interface BakeIconOptions {
  /** Lighting & color look: faithful 3D, punchy RPG, or glossy toy-arcade. */
  mode?: IconStyleMode
  /** Silhouette outline & shadow style: none, medium ink, or thick die-cut sticker. */
  outlineStyle?: IconOutlineStyle
  /** Compositing depth: 1 = cutout, 2 = outline/shadow, 3 = full icon card. */
  passDepth?: IconPassDepth
  /** Output square size in pixels. Default: 128. */
  size?: number
  /** Fraction of inner tile occupied by the cropped subject. Default: 0.82. */
  fillRatio?: number
  /** Minimum alpha (0-255) counted as visible during tight bounds scan. Default: 14. */
  alphaThreshold?: number

  // Pass 2: Outline, Shadow & Grading
  outlineColor?: string
  outlineRadius?: number
  shadowOffsetX?: number
  shadowOffsetY?: number
  shadowBlur?: number
  shadowColor?: string
  saturationBoost?: number
  contrastBoost?: number
  brightnessBoost?: number

  // Pass 3: Icon Card Background & Frame
  bgGradient?: [string, string]
  bgCornerRadius?: number
  bgSunburst?: boolean
  cardBorderColor?: string
  cardBorderWidth?: number
  addSparkle?: boolean

  // Persistence
  /** Bump to invalidate cached IndexedDB icons after model/lighting changes. Default: 1. */
  cacheVersion?: number
  /** Optional suffix (e.g., rarity key) when caching multiple Pass 3 cards for one 3D id. */
  variantKey?: string
}

export type RarityPresetKey = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'

export const RARITY_PRESETS: Record<
  RarityPresetKey,
  Pick<BakeIconOptions, 'bgGradient' | 'cardBorderColor' | 'bgSunburst' | 'addSparkle'>
> = {
  common: {
    bgGradient: ['#5c6b7a', '#353f4b'],
    cardBorderColor: '#1e242c',
    bgSunburst: false,
    addSparkle: false,
  },
  uncommon: {
    bgGradient: ['#34d399', '#059669'],
    cardBorderColor: '#064e3b',
    bgSunburst: false,
    addSparkle: false,
  },
  rare: {
    bgGradient: ['#38bdf8', '#0284c7'],
    cardBorderColor: '#0c4a6e',
    bgSunburst: true,
    addSparkle: false,
  },
  epic: {
    bgGradient: ['#a855f7', '#6b21a8'],
    cardBorderColor: '#3b0764',
    bgSunburst: true,
    addSparkle: true,
  },
  legendary: {
    bgGradient: ['#fbbf24', '#d97706'],
    cardBorderColor: '#78350f',
    bgSunburst: true,
    addSparkle: true,
  },
}

const DEFAULTS = {
  mode: 'stylized-icon' as IconStyleMode,
  outlineStyle: 'ink' as IconOutlineStyle,
  passDepth: 2 as IconPassDepth,
  size: 128,
  fillRatio: 0.82,
  alphaThreshold: 14,
  outlineColor: '#161820',
  outlineRadius: 4.5,
  shadowOffsetX: 0,
  shadowOffsetY: 5,
  shadowColor: 'rgba(22, 24, 32, 0.65)',
  saturationBoost: 1.35,
  contrastBoost: 1.14,
  bgCornerRadius: 16,
  bgSunburst: false,
  cardBorderWidth: 4,
  addSparkle: false,
  cacheVersion: 1,
}

// ============================================================================
// 1. Single Shared Offscreen WebGLRenderer (Sequential Queue + Idle Dispose)
// ============================================================================

export class SharedOffscreenRenderer {
  private renderer: THREE.WebGLRenderer | null = null
  private canvas: HTMLCanvasElement | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private queueTail: Promise<unknown> = Promise.resolve()
  private readonly idleDisposeMs: number

  constructor(idleDisposeMs = 6_000) {
    this.idleDisposeMs = idleDisposeMs
  }

  private cancelIdleTimer(): void {
    if (this.idleTimer !== null) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  private scheduleIdleDispose(): void {
    this.cancelIdleTimer()
    if (typeof window === 'undefined') return
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      this.dispose()
    }, this.idleDisposeMs)
  }

  private ensureContext(width: number, height: number): {
    renderer: THREE.WebGLRenderer
    canvas: HTMLCanvasElement
  } | null {
    if (typeof document === 'undefined') return null
    this.cancelIdleTimer()

    if (!this.renderer || !this.canvas) {
      this.canvas = document.createElement('canvas')
      this.canvas.width = width
      this.canvas.height = height
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      })
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
      this.renderer.setClearColor(0x000000, 0)
      this.renderer.outputColorSpace = THREE.SRGBColorSpace
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping
      this.renderer.toneMappingExposure = 1.18
    }

    this.renderer.setSize(width, height, false)
    return { renderer: this.renderer, canvas: this.canvas }
  }

  public enqueue<T>(
    width: number,
    height: number,
    job: (renderer: THREE.WebGLRenderer, canvas: HTMLCanvasElement) => T,
  ): Promise<T | null> {
    const run = async (): Promise<T | null> => {
      const ctx = this.ensureContext(width, height)
      if (!ctx) return null
      try {
        return job(ctx.renderer, ctx.canvas)
      } catch (err) {
        console.warn('[SharedOffscreenRenderer] Render job failed:', err)
        return null
      } finally {
        this.scheduleIdleDispose()
      }
    }

    const next = this.queueTail.then(run, run)
    this.queueTail = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  public dispose(): void {
    this.cancelIdleTimer()
    if (this.renderer) {
      try {
        const gl = this.renderer.getContext()
        this.renderer.dispose()
        gl?.getExtension('WEBGL_lose_context')?.loseContext()
      } catch {
        // Ignore browser context teardown errors
      }
      this.renderer = null
    }
    this.canvas = null
  }
}

export const sharedIconRenderer = new SharedOffscreenRenderer(6_000)

// ============================================================================
// 2. Pass 1: WebGL Raw 3D Cutout (Box3 Auto-Frame + Mode Lighting + Disposal)
// ============================================================================

function cloneForBake(source: THREE.Object3D, mode: IconStyleMode): THREE.Object3D {
  const cloned = source.clone(true)
  cloned.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    if (mesh.geometry) mesh.geometry = mesh.geometry.clone()
    if (mesh.material) {
      const cloneMat = (src: THREE.Material): THREE.Material => {
        const mat = src.clone()
        if (mode === 'glossy-toy' && 'color' in mat) {
          const std = mat as THREE.MeshStandardMaterial
          if ('metalness' in std && typeof std.metalness === 'number') {
            std.metalness = Math.min(0.2, std.metalness)
          }
          if ('roughness' in std && typeof std.roughness === 'number') {
            std.roughness = Math.min(0.3, Math.max(0.25, std.roughness))
          }
          if ('emissive' in std && std.emissive && std.color) {
            std.emissive.copy(std.color)
            std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 0, 0.16)
          }
          std.needsUpdate = true
        }
        return mat
      }
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMat)
        : cloneMat(mesh.material)
    }
  })
  return cloned
}

function disposeBakedTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) m?.dispose()
    }
  })
}

function buildLightingRig(scene: THREE.Scene, mode: IconStyleMode): void {
  if (mode === 'faithful') {
    const key = new THREE.DirectionalLight(0xffffff, 2.0)
    key.position.set(2.0, 3.2, 3.0)
    scene.add(key)

    const fill = new THREE.DirectionalLight(0xeef4ff, 0.9)
    fill.position.set(-2.2, 1.5, 1.8)
    scene.add(fill)

    const rim = new THREE.DirectionalLight(0xffffff, 0.7)
    rim.position.set(-1.2, 2.0, -2.5)
    scene.add(rim)

    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.85))
  } else if (mode === 'glossy-toy') {
    // High-key candy-plastic lighting: warm-bounce hemisphere eliminates grey/black PBR shadows
    const key = new THREE.DirectionalLight(0xfffdf0, 3.0)
    key.position.set(-2.0, 3.8, 3.2)
    scene.add(key)

    const fill = new THREE.DirectionalLight(0xffe8b8, 1.55)
    fill.position.set(2.5, 1.2, 2.0)
    scene.add(fill)

    const rim = new THREE.DirectionalLight(0xffffff, 2.2)
    rim.position.set(-1.8, 2.6, -2.4)
    scene.add(rim)

    scene.add(new THREE.HemisphereLight(0xffffff, 0xff9e5e, 1.45))
  } else {
    const key = new THREE.DirectionalLight(0xffffff, 2.7)
    key.position.set(2.2, 3.6, 3.0)
    scene.add(key)

    const fill = new THREE.DirectionalLight(0xc4dcff, 1.25)
    fill.position.set(-2.4, 1.4, 1.6)
    scene.add(fill)

    const rim = new THREE.DirectionalLight(0xfff1c2, 1.8)
    rim.position.set(-1.5, 2.5, -2.5)
    scene.add(rim)

    scene.add(new THREE.AmbientLight(0xffffff, 1.35))
  }
}

function autoFrameCamera(camera: THREE.PerspectiveCamera, root: THREE.Object3D): void {
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty()) {
    camera.position.set(0, 0.5, 2.0)
    camera.lookAt(0, 0.4, 0)
    return
  }
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const maxDim = Math.max(size.x, size.y, size.z, 0.2)
  const dist = maxDim * 1.65

  camera.position.set(center.x + dist * 0.42, center.y + dist * 0.28, center.z + dist * 0.96)
  camera.near = Math.max(0.02, dist / 40)
  camera.far = dist * 12
  camera.updateProjectionMatrix()
  camera.lookAt(center)
}

export async function renderPass1Cutout(
  source: THREE.Object3D,
  size: number,
  mode: IconStyleMode,
  offscreen: SharedOffscreenRenderer = sharedIconRenderer,
): Promise<HTMLCanvasElement | null> {
  const renderSize = Math.max(size, 160)

  return offscreen.enqueue<HTMLCanvasElement | null>(renderSize, renderSize, (renderer, glCanvas) => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40)
    buildLightingRig(scene, mode)

    const bakedRoot = cloneForBake(source, mode)
    scene.add(bakedRoot)

    try {
      autoFrameCamera(camera, bakedRoot)
      renderer.toneMappingExposure = mode === 'faithful' ? 1.05 : 1.22
      renderer.setClearColor(0x000000, 0)
      renderer.render(scene, camera)

      const cutout = document.createElement('canvas')
      cutout.width = renderSize
      cutout.height = renderSize
      const ctx = cutout.getContext('2d', { willReadFrequently: true })
      if (!ctx) return null
      ctx.drawImage(glCanvas, 0, 0, renderSize, renderSize)
      return cutout
    } finally {
      scene.remove(bakedRoot)
      disposeBakedTree(bakedRoot)
    }
  })
}

// ============================================================================
// 3. Pass 2 & Pass 3: Canvas2D Tight Crop, Ink Outline, Shadow & Card Frame
// ============================================================================

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
): void {
  const innerR = outerR * 0.24
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR
    const ang = (i * Math.PI) / 4
    const px = cx + Math.cos(ang) * r
    const py = cy + Math.sin(ang) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function findBrightestTopLeftEdge(
  spriteCanvas: HTMLCanvasElement,
  dx: number,
  dy: number,
  drawW: number,
  drawH: number,
  alphaThreshold: number,
): { x: number; y: number } {
  const fallback = { x: dx + drawW * 0.22, y: dy + drawH * 0.14 }
  const ctx = spriteCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return fallback

  const w = spriteCanvas.width
  const h = spriteCanvas.height
  const scanX0 = Math.max(1, Math.floor(dx))
  const scanY0 = Math.max(1, Math.floor(dy))
  const scanX1 = Math.min(w - 2, Math.ceil(dx + drawW * 0.55))
  const scanY1 = Math.min(h - 2, Math.ceil(dy + drawH * 0.55))
  if (scanX1 <= scanX0 || scanY1 <= scanY0) return fallback

  const { data } = ctx.getImageData(0, 0, w, h)
  let bestScore = -1
  let bestX = fallback.x
  let bestY = fallback.y

  for (let y = scanY0; y <= scanY1; y++) {
    for (let x = scanX0; x <= scanX1; x++) {
      const idx = (y * w + x) * 4
      if (data[idx + 3] <= alphaThreshold) continue
      // Only consider pixels on or near the top-left silhouette edge
      const isEdge =
        data[((y - 1) * w + x) * 4 + 3] <= alphaThreshold ||
        data[(y * w + (x - 1)) * 4 + 3] <= alphaThreshold ||
        data[((y + 1) * w + x) * 4 + 3] <= alphaThreshold ||
        data[(y * w + (x + 1)) * 4 + 3] <= alphaThreshold
      if (!isEdge) continue

      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
      const biasTopLeft = (1 - (x - dx) / Math.max(1, drawW)) * 18 + (1 - (y - dy) / Math.max(1, drawH)) * 18
      const score = lum + biasTopLeft
      if (score > bestScore) {
        bestScore = score
        bestX = x
        bestY = y
      }
    }
  }
  return { x: bestX, y: bestY }
}

export function compositeMultiPassIcon(
  pass1Canvas: HTMLCanvasElement,
  opts: BakeIconOptions = {},
): string | null {
  const mode = opts.mode ?? DEFAULTS.mode
  const outlineStyle =
    opts.outlineStyle ?? (mode === 'faithful' ? 'none' : DEFAULTS.outlineStyle)
  const passDepth = opts.passDepth ?? DEFAULTS.passDepth
  const size = opts.size ?? DEFAULTS.size
  const fillRatio = opts.fillRatio ?? DEFAULTS.fillRatio
  const alphaThreshold = opts.alphaThreshold ?? DEFAULTS.alphaThreshold
  const isStylized = mode === 'stylized-icon'
  const isGlossyToy = mode === 'glossy-toy'

  // Outline & shadow are driven strictly by `outlineStyle` (independent of lighting `mode`)
  // and strictly suppressed in Pass 1 (pure cutout) or when `outlineStyle === 'none'`.
  const defaultOutlineR =
    outlineStyle === 'sticker'
      ? Math.max(6, Math.round(size * 0.068))
      : outlineStyle === 'ink'
        ? DEFAULTS.outlineRadius
        : 0
  const outlineRadius =
    passDepth >= 2 && outlineStyle !== 'none' ? (opts.outlineRadius ?? defaultOutlineR) : 0
  const outlineColor =
    opts.outlineColor ?? (outlineStyle === 'sticker' ? '#16102B' : DEFAULTS.outlineColor)
  const shadowOffsetX =
    passDepth >= 2 && outlineStyle !== 'none' ? (opts.shadowOffsetX ?? DEFAULTS.shadowOffsetX) : 0
  const shadowOffsetY =
    passDepth >= 2 && outlineStyle !== 'none'
      ? (opts.shadowOffsetY ??
        (outlineStyle === 'sticker' ? 4 : outlineStyle === 'ink' ? DEFAULTS.shadowOffsetY : 0))
      : 0
  const shadowBlur =
    passDepth >= 2 && outlineStyle !== 'none'
      ? (opts.shadowBlur ?? (outlineStyle === 'sticker' ? 8 : 0))
      : 0
  const shadowColor =
    opts.shadowColor ??
    (outlineStyle === 'sticker' ? 'rgba(22, 16, 43, 0.42)' : DEFAULTS.shadowColor)

  // Color grading & specular brightness are driven strictly by `mode`
  const sat =
    opts.saturationBoost ?? (isGlossyToy ? 1.48 : isStylized ? DEFAULTS.saturationBoost : 1.0)
  const con =
    opts.contrastBoost ?? (isGlossyToy ? 1.12 : isStylized ? DEFAULTS.contrastBoost : 1.0)
  const bri = opts.brightnessBoost ?? (isGlossyToy ? 1.08 : 1.0)

  const srcW = pass1Canvas.width
  const srcH = pass1Canvas.height
  const srcCtx = pass1Canvas.getContext('2d', { willReadFrequently: true })
  if (!srcCtx) return null

  const { data } = srcCtx.getImageData(0, 0, srcW, srcH)
  let minX = srcW
  let minY = srcH
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < srcH; y++) {
    const rowOff = y * srcW * 4
    for (let x = 0; x < srcW; x++) {
      if (data[rowOff + x * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < minX || maxY < minY) return null

  const borderPad = passDepth === 3 ? (opts.cardBorderWidth ?? DEFAULTS.cardBorderWidth) : 0
  const extraPad = Math.ceil(
    outlineRadius +
      shadowBlur * 0.6 +
      Math.max(Math.abs(shadowOffsetX), Math.abs(shadowOffsetY)) * 0.5 +
      borderPad +
      2,
  )
  const avail = Math.max(8, (size - extraPad * 2) * fillRatio)
  const cropW = maxX - minX + 1
  const cropH = maxY - minY + 1
  const scale = Math.min(avail / cropW, avail / cropH)
  const drawW = cropW * scale
  const drawH = cropH * scale
  const dx = (size - drawW) * 0.5
  const dy = (size - drawH) * 0.5 - (shadowOffsetY > 0 ? shadowOffsetY * 0.2 : 0)

  const spriteCanvas = document.createElement('canvas')
  const maskCanvas = document.createElement('canvas')
  const outCanvas = document.createElement('canvas')
  for (const c of [spriteCanvas, maskCanvas, outCanvas]) {
    c.width = size
    c.height = size
  }
  const sCtx = spriteCanvas.getContext('2d')
  const mCtx = maskCanvas.getContext('2d')
  const oCtx = outCanvas.getContext('2d')
  if (!sCtx || !mCtx || !oCtx) return null

  sCtx.imageSmoothingEnabled = true
  sCtx.imageSmoothingQuality = 'high'
  if (sat !== 1 || con !== 1 || bri !== 1) {
    sCtx.filter = `saturate(${sat}) contrast(${con}) brightness(${bri})`
  }
  sCtx.drawImage(pass1Canvas, minX, minY, cropW, cropH, dx, dy, drawW, drawH)
  sCtx.filter = 'none'

  const cornerRadius = opts.bgCornerRadius ?? DEFAULTS.bgCornerRadius
  const cardBorderWidth = opts.cardBorderWidth ?? DEFAULTS.cardBorderWidth

  // Layer 0 (Pass 3): Rounded Card Gradient + Optional Sunburst
  if (passDepth === 3 && opts.bgGradient) {
    oCtx.save()
    traceRoundedRect(
      oCtx,
      cardBorderWidth * 0.5,
      cardBorderWidth * 0.5,
      size - cardBorderWidth,
      size - cardBorderWidth,
      cornerRadius,
    )
    oCtx.clip()

    const grad = oCtx.createLinearGradient(0, 0, 0, size)
    grad.addColorStop(0, opts.bgGradient[0])
    grad.addColorStop(1, opts.bgGradient[1])
    oCtx.fillStyle = grad
    oCtx.fillRect(0, 0, size, size)

    if (opts.bgSunburst) {
      const cx = size * 0.5
      const cy = size * 0.5
      const rayCount = 12
      oCtx.fillStyle = 'rgba(255, 255, 255, 0.14)'
      for (let i = 0; i < rayCount; i++) {
        const a0 = (i / rayCount) * Math.PI * 2
        oCtx.beginPath()
        oCtx.moveTo(cx, cy)
        oCtx.arc(cx, cy, size * 0.85, a0, a0 + Math.PI / rayCount)
        oCtx.closePath()
        oCtx.fill()
      }
    }
    oCtx.restore()
  }

  // Layer 1 & 2 (Pass 2): Offset Drop Shadow + Radial Silhouette Outline
  if (passDepth >= 2 && (outlineRadius > 0 || shadowOffsetX !== 0 || shadowOffsetY !== 0)) {
    if (outlineRadius > 0) {
      // Build solid silhouette mask
      mCtx.clearRect(0, 0, size, size)
      mCtx.drawImage(spriteCanvas, 0, 0)
      mCtx.globalCompositeOperation = 'source-in'
      mCtx.fillStyle = outlineColor
      mCtx.fillRect(0, 0, size, size)
      mCtx.globalCompositeOperation = 'source-over'

      // Concentric rings ensure ultra-thick sticker outlines have zero scalloped gaps
      const rings =
        outlineRadius > 6
          ? [
              { r: outlineRadius, steps: 24 },
              { r: outlineRadius * 0.62, steps: 16 },
              { r: outlineRadius * 0.3, steps: 10 },
            ]
          : [{ r: outlineRadius, steps: 16 }]

      // Layer 1: Drop shadow (soft blur around outer sticker for toy-sticker, or hard offset)
      if (shadowOffsetX !== 0 || shadowOffsetY !== 0 || shadowBlur > 0) {
        oCtx.save()
        if (shadowBlur > 0) {
          oCtx.shadowColor = shadowColor
          oCtx.shadowBlur = shadowBlur
          oCtx.shadowOffsetX = shadowOffsetX
          oCtx.shadowOffsetY = shadowOffsetY
          for (const ring of rings) {
            for (let i = 0; i < ring.steps; i++) {
              const ang = (i / ring.steps) * Math.PI * 2
              oCtx.drawImage(maskCanvas, Math.cos(ang) * ring.r, Math.sin(ang) * ring.r)
            }
          }
        } else {
          // Hard offset silhouette shadow
          const sMask = document.createElement('canvas')
          sMask.width = size
          sMask.height = size
          const smCtx = sMask.getContext('2d')
          if (smCtx) {
            smCtx.drawImage(spriteCanvas, 0, 0)
            smCtx.globalCompositeOperation = 'source-in'
            smCtx.fillStyle = shadowColor
            smCtx.fillRect(0, 0, size, size)
            oCtx.drawImage(sMask, shadowOffsetX, shadowOffsetY)
          }
        }
        oCtx.restore()
      }

      // Layer 2: Solid outer ink / die-cut sticker border
      for (const ring of rings) {
        for (let i = 0; i < ring.steps; i++) {
          const ang = (i / ring.steps) * Math.PI * 2
          oCtx.drawImage(maskCanvas, Math.cos(ang) * ring.r, Math.sin(ang) * ring.r)
        }
      }
    } else if (shadowOffsetX !== 0 || shadowOffsetY !== 0) {
      mCtx.clearRect(0, 0, size, size)
      mCtx.drawImage(spriteCanvas, 0, 0)
      mCtx.globalCompositeOperation = 'source-in'
      mCtx.fillStyle = shadowColor
      mCtx.fillRect(0, 0, size, size)
      mCtx.globalCompositeOperation = 'source-over'
      oCtx.drawImage(maskCanvas, shadowOffsetX, shadowOffsetY)
    }
  }

  // Layer 3: Cropped 3D Subject
  oCtx.drawImage(spriteCanvas, 0, 0)

  // Pass 2 opt-in specular glint placed on the brightest top-left edge pixel
  if (passDepth === 2 && opts.addSparkle === true) {
    const pt = findBrightestTopLeftEdge(spriteCanvas, dx, dy, drawW, drawH, alphaThreshold)
    drawFourPointSparkle(oCtx, pt.x, pt.y, Math.max(7, size * 0.075))
  }

  // Layer 4 (Pass 3): Sparkle + Card Border
  if (passDepth === 3) {
    if (opts.addSparkle) {
      const pt = findBrightestTopLeftEdge(spriteCanvas, dx, dy, drawW, drawH, alphaThreshold)
      drawFourPointSparkle(oCtx, pt.x, pt.y, size * 0.085)
    }
    if (opts.cardBorderColor && cardBorderWidth > 0) {
      oCtx.save()
      traceRoundedRect(
        oCtx,
        cardBorderWidth * 0.5,
        cardBorderWidth * 0.5,
        size - cardBorderWidth,
        size - cardBorderWidth,
        cornerRadius,
      )
      oCtx.strokeStyle = opts.cardBorderColor
      oCtx.lineWidth = cardBorderWidth
      oCtx.stroke()
      oCtx.restore()
    }
  }

  try {
    return outCanvas.toDataURL('image/png')
  } catch {
    return null
  }
}

// ============================================================================
// 4. Failure-Safe Versioned IndexedDB Cache
// ============================================================================

const ICON_DB_NAME = 'threejs-icon-baker-cache'
const ICON_DB_STORE = 'icons'

let idbPromise: Promise<IDBDatabase | null> | null = null
let idbDisabled = false

function openIconDatabase(): Promise<IDBDatabase | null> {
  if (idbDisabled || typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  if (idbPromise) return idbPromise

  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(ICON_DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(ICON_DB_STORE)) {
          req.result.createObjectStore(ICON_DB_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => {
        idbDisabled = true
        resolve(null)
      }
      req.onblocked = () => resolve(null)
    } catch {
      idbDisabled = true
      resolve(null)
    }
  })

  return idbPromise
}

export interface IconCacheKeyParams {
  id: string
  mode: IconStyleMode
  outlineStyle: IconOutlineStyle
  passDepth: IconPassDepth
  size: number
  cacheVersion: number
  variantKey?: string
}

export function buildIconCacheKey(params: IconCacheKeyParams): string {
  const variant = params.variantKey && params.variantKey.length > 0 ? params.variantKey : 'default'
  return `v${params.cacheVersion}:${params.mode}:${params.outlineStyle}:p${params.passDepth}:${params.size}:${params.id}:${variant}`
}

export async function getCachedIcon(params: IconCacheKeyParams): Promise<string | null> {
  try {
    const db = await openIconDatabase()
    if (!db) return null
    const key = buildIconCacheKey(params)
    return await new Promise<string | null>((resolve) => {
      try {
        const req = db.transaction(ICON_DB_STORE, 'readonly').objectStore(ICON_DB_STORE).get(key)
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null)
        req.onerror = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  } catch {
    return null
  }
}

export async function setCachedIcon(params: IconCacheKeyParams, dataUrl: string): Promise<void> {
  try {
    const db = await openIconDatabase()
    if (!db) return
    const key = buildIconCacheKey(params)
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(ICON_DB_STORE, 'readwrite')
        tx.objectStore(ICON_DB_STORE).put(dataUrl, key)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      } catch {
        resolve()
      }
    })
  } catch {
    // Silent fallback for quota / incognito restrictions
  }
}

// ============================================================================
// 5. High-Level Orchestrator
// ============================================================================

const finalIconMemoryCache = new Map<string, string>()
const pass1CutoutMemoryCache = new Map<string, HTMLCanvasElement>()

export function clearIconMemoryCache(): void {
  finalIconMemoryCache.clear()
  pass1CutoutMemoryCache.clear()
}

export async function bakeIcon(
  id: string,
  sourceObject: THREE.Object3D,
  options: BakeIconOptions = {},
): Promise<string | null> {
  const mode = options.mode ?? DEFAULTS.mode
  const outlineStyle =
    options.outlineStyle ?? (mode === 'faithful' ? 'none' : DEFAULTS.outlineStyle)
  const passDepth = options.passDepth ?? DEFAULTS.passDepth
  const cacheVersion = options.cacheVersion ?? DEFAULTS.cacheVersion
  const size = options.size ?? DEFAULTS.size
  const cacheParams: IconCacheKeyParams = {
    id,
    mode,
    outlineStyle,
    passDepth,
    size,
    cacheVersion,
    variantKey: options.variantKey,
  }
  const fullKey = buildIconCacheKey(cacheParams)

  const memHit = finalIconMemoryCache.get(fullKey)
  if (memHit) return memHit

  const idbHit = await getCachedIcon(cacheParams)
  if (idbHit) {
    finalIconMemoryCache.set(fullKey, idbHit)
    return idbHit
  }

  const pass1Key = `pass1:v${cacheVersion}:${mode}:${size}:${id}`
  let cutout = pass1CutoutMemoryCache.get(pass1Key) ?? null
  if (!cutout) {
    cutout = await renderPass1Cutout(sourceObject, size, mode)
    if (!cutout) return null
    pass1CutoutMemoryCache.set(pass1Key, cutout)
  }

  const dataUrl = compositeMultiPassIcon(cutout, options)
  if (!dataUrl) return null

  finalIconMemoryCache.set(fullKey, dataUrl)
  void setCachedIcon(cacheParams, dataUrl)
  return dataUrl
}
