---
name: threejs-3d-to-2d-stylized-icon-baker
description: Build a runtime 3D-to-2D icon baker for Three.js and React Three Fiber apps that turns .glb/.gltf 3D models into crisp 2D inventory icons, item portraits, and UI thumbnails using a single shared offscreen WebGLRenderer, multi-pass Canvas2D compositing (tight alpha crop, cartoon ink outline, drop shadow, rarity card frames), and versioned IndexedDB caching—without hitting browser WebGL context limits.
---

# Three.js 3D-to-2D Stylized Icon Baker

Runtime pipeline for baking Three.js / React Three Fiber `Object3D` meshes (`.glb`/`.gltf` weapons, props, characters, products) into crisp 2D PNG DataURLs. Uses **one** shared offscreen WebGL context, **multi-pass Canvas2D compositing**, and **versioned IndexedDB persistence** so icons bake once and load instantaneously on repeat visits.

---

## Step 0: Mandatory Pre-Flight Questions (Ask Before Coding)

**STOP — before writing or modifying any code, always ask the user these two brief questions:**

1. **Visual Style Mode — Which look do you want?**
   - **Option 1 — Faithful 3D Mode (`'faithful'`):** Looks as close to the real 3D model as possible (neutral studio lighting, original colors/textures, minimal or no outline, transparent background).
   - **Option 2 — Stylized Game Icon Mode (`'stylized-icon'`):** Cartoon/RPG badge aesthetic (punchier 3-point lighting, boosted saturation/contrast, bold dark ink outline, hard offset drop shadow, optional glossy rounded card background with radial sunburst rays, rarity border, and top-left highlight sparkle).
2. **Output Pass Depth — Which compositing level do you need?**
   - **Pass 1 only:** Transparent, auto-framed 3D cutout.
   - **Pass 2:** Tight-cropped cutout with cartoon ink outline + drop shadow (transparent background).
   - **Pass 3:** Full composited icon card (rounded gradient background, optional sunburst rays, rarity border frame, top-left sparkle).

Only proceed to implementation after the user confirms both choices (or explicitly asks for defaults).

---

## Core Non-Negotiable Constraints

Never violate these five engineering rules:

1. **Single Shared Offscreen Renderer:** Never instantiate `new THREE.WebGLRenderer()` per icon, item slot, or React component. Route all offscreen renders through **one** lazy-initialized `SharedOffscreenRenderer` driven by a sequential promise queue.
2. **Idle Context Disposal:** Automatically dispose the offscreen renderer and call `gl.getExtension('WEBGL_lose_context')?.loseContext()` after an idle timeout (default `6000ms`). Mobile browsers and Safari enforce a strict ~16 active WebGL context limit—leaking contexts crashes the main 3D canvas.
3. **Multi-Pass Separation (Bake 3D Once, Reuse Anywhere):** Strictly separate WebGL rendering (**Pass 1**) from Canvas2D styling (**Pass 2**) and card compositing (**Pass 3**). Cache Pass 1 cutouts in memory so swapping rarity backgrounds, borders, or hover frames runs purely in Canvas2D without re-initializing WebGL.
4. **Versioned IndexedDB Persistence:** Persist final DataURLs under key `v{cacheVersion}:{mode}:{id}` (or include a preset suffix for Pass 3 variants). Wrap all IndexedDB access in silent `try/catch` fallbacks so SSR, Safari private/incognito mode, and quota-exceeded browsers degrade gracefully without throwing.
5. **Strict Memory Hygiene:** Always clone the source `Object3D` cleanly for baking (`cloneForBake`), remove it from the temporary scene, and dispose every cloned geometry and material in a `finally` block right after copying pixels to 2D canvas. Verify `renderer.info.memory.geometries` and `textures` remain flat across 50+ consecutive bakes.

---

## Architecture & Data Flow

```text
bakeIcon(id, sourceObject, options)
   │
   ├─► 1. In-Memory Map Hit? ───────────────────────────────► return DataURL
   │
   ├─► 2. IndexedDB Hit (`v{cacheVersion}:{mode}:{id}`)? ──► warm memory ─► return DataURL
   │
   ├─► 3. Pass 1 Cutout Cache Hit? (same 3D model, new card style)
   │        │
   │        └─ (miss) ─► Sequential SharedOffscreenRenderer Queue (1 WebGL context)
   │                        └─► Pass 1: Box3 Auto-Frame + Mode Lighting + WebGL Render
   │                                    └─► Copy to 2D Canvas + Dispose Cloned 3D Resources
   │                                    └─► Schedule 6000ms Idle Context Loss
   │
   ├─► 4. Pass 2 (Canvas2D): Tight Alpha Crop -> Saturation/Contrast -> Drop Shadow -> 16-Step Ink Outline
   │
   ├─► 5. Pass 3 (Canvas2D, optional): Rounded Card BG -> Sunburst Rays -> Top-Left Sparkle -> Card Border
   │
   └─► 6. Write to In-Memory Map + IndexedDB ───────────────► return PNG DataURL
```

---

## Complete TypeScript Reference Implementation

Drop these modules into your Three.js / React Three Fiber project (requires only `three`).

### 1. Types & Configuration (`IconStyleMode` & `BakeIconOptions`)

```ts
import * as THREE from 'three'

export type IconStyleMode = 'faithful' | 'stylized-icon'
export type IconPassDepth = 1 | 2 | 3

export interface BakeIconOptions {
  /** Visual preset: neutral 3D render vs. punchy cartoon-ink game icon. */
  mode?: IconStyleMode
  /** Controls which compositing passes run (1 = cutout, 2 = outline/shadow, 3 = full card). */
  passDepth?: IconPassDepth
  /** Output square dimension in pixels. Default: 128. */
  size?: number
  /** Fraction of available inner tile height/width the cropped subject fills. Default: 0.82. */
  fillRatio?: number
  /** Minimum alpha (0-255) considered visible during tight bounding-box scan. Default: 14. */
  alphaThreshold?: number

  // --- Pass 2: Outline, Shadow & Color Grading ---
  outlineColor?: string
  outlineRadius?: number
  shadowOffsetX?: number
  shadowOffsetY?: number
  shadowColor?: string
  saturationBoost?: number
  contrastBoost?: number

  // --- Pass 3: Icon Card Background & Frame ---
  bgGradient?: [string, string]
  bgCornerRadius?: number
  bgSunburst?: boolean
  cardBorderColor?: string
  cardBorderWidth?: number
  addSparkle?: boolean

  // --- Persistence ---
  /** Bump to invalidate cached IndexedDB icons after model or lighting changes. Default: 1. */
  cacheVersion?: number
  /** Optional suffix (e.g. rarity key) when caching multiple Pass 3 cards for the same 3D id. */
  variantKey?: string
}

const DEFAULT_OPTIONS: Required<
  Pick<
    BakeIconOptions,
    | 'mode'
    | 'passDepth'
    | 'size'
    | 'fillRatio'
    | 'alphaThreshold'
    | 'outlineColor'
    | 'outlineRadius'
    | 'shadowOffsetX'
    | 'shadowOffsetY'
    | 'shadowColor'
    | 'saturationBoost'
    | 'contrastBoost'
    | 'bgCornerRadius'
    | 'bgSunburst'
    | 'cardBorderWidth'
    | 'addSparkle'
    | 'cacheVersion'
  >
> = {
  mode: 'stylized-icon',
  passDepth: 2,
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
```

### 2. `SharedOffscreenRenderer` (Single Context + Idle Auto-Dispose)

```ts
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

  /** Runs a render job sequentially on the single shared offscreen WebGL context. */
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

  /** Explicitly releases GPU memory and forces WebGL context loss. */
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
```

### 3. Pass 1: `renderPass1Cutout()` (Auto-Framing, Mode Lighting & Disposal)

```ts
function cloneForBake(source: THREE.Object3D): THREE.Object3D {
  const cloned = source.clone(true)
  cloned.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    // Clone geometry & materials so disposal never corrupts the caller's live asset
    if (mesh.geometry) {
      mesh.geometry = mesh.geometry.clone()
    }
    if (mesh.material) {
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map((m) => m.clone())
        : mesh.material.clone()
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
  } else {
    // Punchy 3-point studio rig for cartoon / stylized icons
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

/**
 * Pass 1: Renders the cloned 3D object onto a standalone transparent 2D canvas
 * using the single SharedOffscreenRenderer, then immediately disposes cloned GPU resources.
 */
export async function renderPass1Cutout(
  source: THREE.Object3D,
  size: number,
  mode: IconStyleMode,
  offscreen: SharedOffscreenRenderer = sharedIconRenderer,
): Promise<HTMLCanvasElement | null> {
  // Supersample slightly for crisp alpha edges before Pass 2 cropping
  const renderSize = Math.max(size, 160)

  return offscreen.enqueue<HTMLCanvasElement | null>(renderSize, renderSize, (renderer, glCanvas) => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40)
    buildLightingRig(scene, mode)

    const bakedRoot = cloneForBake(source)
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
      ctx.clearRect(0, 0, renderSize, renderSize)
      ctx.drawImage(glCanvas, 0, 0, renderSize, renderSize)
      return cutout
    } finally {
      scene.remove(bakedRoot)
      disposeBakedTree(bakedRoot)
    }
  })
}
```

### 4. Pass 2 & Pass 3: `compositeMultiPassIcon()` (Canvas2D Post-Process)

```ts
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

/**
 * Pass 2 + Pass 3: Tight-crops the Pass 1 cutout and composites optional
 * card background, drop shadow, 16-step ink outline, boosted subject, sparkle, and border.
 */
export function compositeMultiPassIcon(
  pass1Canvas: HTMLCanvasElement,
  opts: BakeIconOptions = {},
): string | null {
  const mode = opts.mode ?? DEFAULT_OPTIONS.mode
  const passDepth = opts.passDepth ?? DEFAULT_OPTIONS.passDepth
  const size = opts.size ?? DEFAULT_OPTIONS.size
  const fillRatio = opts.fillRatio ?? DEFAULT_OPTIONS.fillRatio
  const alphaThreshold = opts.alphaThreshold ?? DEFAULT_OPTIONS.alphaThreshold

  const isStylized = mode === 'stylized-icon'
  const outlineRadius =
    passDepth >= 2 ? (opts.outlineRadius ?? (isStylized ? DEFAULT_OPTIONS.outlineRadius : 0)) : 0
  const outlineColor = opts.outlineColor ?? DEFAULT_OPTIONS.outlineColor
  const shadowOffsetX = opts.shadowOffsetX ?? DEFAULT_OPTIONS.shadowOffsetX
  const shadowOffsetY =
    passDepth >= 2 ? (opts.shadowOffsetY ?? (isStylized ? DEFAULT_OPTIONS.shadowOffsetY : 0)) : 0
  const shadowColor = opts.shadowColor ?? DEFAULT_OPTIONS.shadowColor
  const sat = opts.saturationBoost ?? (isStylized ? DEFAULT_OPTIONS.saturationBoost : 1.0)
  const con = opts.contrastBoost ?? (isStylized ? DEFAULT_OPTIONS.contrastBoost : 1.0)

  const srcW = pass1Canvas.width
  const srcH = pass1Canvas.height
  const srcCtx = pass1Canvas.getContext('2d', { willReadFrequently: true })
  if (!srcCtx) return null

  // 1. Tight alpha bounding-box scan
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

  // 2. Aspect-preserving scale with padding reserved for outline, shadow & card border
  const borderPad = passDepth === 3 ? (opts.cardBorderWidth ?? DEFAULT_OPTIONS.cardBorderWidth) : 0
  const extraPad = Math.ceil(outlineRadius + Math.max(Math.abs(shadowOffsetX), Math.abs(shadowOffsetY)) * 0.5 + borderPad + 2)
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

  // Prepare cropped (and optionally color-boosted) subject sprite
  sCtx.imageSmoothingEnabled = true
  sCtx.imageSmoothingQuality = 'high'
  if (sat !== 1 || con !== 1) {
    sCtx.filter = `saturate(${sat}) contrast(${con})`
  }
  sCtx.drawImage(pass1Canvas, minX, minY, cropW, cropH, dx, dy, drawW, drawH)
  sCtx.filter = 'none'

  // --- Layer 0 (Pass 3): Optional Rounded Card Background + Radial Sunburst Rays ---
  const cornerRadius = opts.bgCornerRadius ?? DEFAULT_OPTIONS.bgCornerRadius
  const cardBorderWidth = opts.cardBorderWidth ?? DEFAULT_OPTIONS.cardBorderWidth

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
        const a1 = a0 + Math.PI / rayCount
        oCtx.beginPath()
        oCtx.moveTo(cx, cy)
        oCtx.arc(cx, cy, size * 0.85, a0, a1)
        oCtx.closePath()
        oCtx.fill()
      }
    }
    oCtx.restore()
  }

  // --- Layer 1 & Layer 2 (Pass 2): Drop Shadow + 16-Step Radial Silhouette Outline ---
  if (passDepth >= 2 && (outlineRadius > 0 || shadowOffsetX !== 0 || shadowOffsetY !== 0)) {
    // Layer 1: Offset drop shadow via source-in silhouette mask
    if (shadowOffsetX !== 0 || shadowOffsetY !== 0) {
      mCtx.clearRect(0, 0, size, size)
      mCtx.drawImage(spriteCanvas, 0, 0)
      mCtx.globalCompositeOperation = 'source-in'
      mCtx.fillStyle = shadowColor
      mCtx.fillRect(0, 0, size, size)
      mCtx.globalCompositeOperation = 'source-over'
      oCtx.drawImage(maskCanvas, shadowOffsetX, shadowOffsetY)
    }

    // Layer 2: 16-step radial ink outline via source-in silhouette mask
    if (outlineRadius > 0) {
      mCtx.clearRect(0, 0, size, size)
      mCtx.drawImage(spriteCanvas, 0, 0)
      mCtx.globalCompositeOperation = 'source-in'
      mCtx.fillStyle = outlineColor
      mCtx.fillRect(0, 0, size, size)
      mCtx.globalCompositeOperation = 'source-over'

      const steps = 16
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2
        oCtx.drawImage(maskCanvas, Math.cos(ang) * outlineRadius, Math.sin(ang) * outlineRadius)
      }
    }
  }

  // --- Layer 3 (Pass 1 Subject): Draw Cropped 3D Subject On Top ---
  oCtx.drawImage(spriteCanvas, 0, 0)

  // --- Layer 4 (Pass 3 Polish): Optional Top-Left Sparkle + Rounded Card Border ---
  if (passDepth === 3) {
    if (opts.addSparkle) {
      drawFourPointSparkle(oCtx, size * 0.22, size * 0.22, size * 0.085)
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
```

### 5. Failure-Safe Versioned IndexedDB Cache Helpers

```ts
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

export function buildIconCacheKey(
  id: string,
  mode: IconStyleMode,
  version: number,
  variantKey?: string,
): string {
  const base = `v${version}:${mode}:${id}`
  return variantKey ? `${base}:${variantKey}` : base
}

export async function getCachedIcon(
  id: string,
  mode: IconStyleMode,
  version: number,
  variantKey?: string,
): Promise<string | null> {
  try {
    const db = await openIconDatabase()
    if (!db) return null
    const key = buildIconCacheKey(id, mode, version, variantKey)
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

export async function setCachedIcon(
  id: string,
  mode: IconStyleMode,
  version: number,
  dataUrl: string,
  variantKey?: string,
): Promise<void> {
  try {
    const db = await openIconDatabase()
    if (!db) return
    const key = buildIconCacheKey(id, mode, version, variantKey)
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
```

### 6. High-Level `bakeIcon()` Orchestrator

```ts
const finalIconMemoryCache = new Map<string, string>()
const pass1CutoutMemoryCache = new Map<string, HTMLCanvasElement>()

/**
 * End-to-end 3D-to-2D icon baker:
 * 1) Checks in-memory Map -> 2) Checks IndexedDB -> 3) Reuses or renders Pass 1 cutout
 * -> 4) Runs Canvas2D Pass 2/3 compositing -> 5) Writes back to memory & IndexedDB.
 */
export async function bakeIcon(
  id: string,
  sourceObject: THREE.Object3D,
  options: BakeIconOptions = {},
): Promise<string | null> {
  const mode = options.mode ?? DEFAULT_OPTIONS.mode
  const version = options.cacheVersion ?? DEFAULT_OPTIONS.cacheVersion
  const size = options.size ?? DEFAULT_OPTIONS.size
  const fullKey = buildIconCacheKey(id, mode, version, options.variantKey)

  // 1. Fast in-memory hit
  const memHit = finalIconMemoryCache.get(fullKey)
  if (memHit) return memHit

  // 2. IndexedDB hit (zero WebGL startup on reload)
  const idbHit = await getCachedIcon(id, mode, version, options.variantKey)
  if (idbHit) {
    finalIconMemoryCache.set(fullKey, idbHit)
    return idbHit
  }

  // 3. Reuse Pass 1 cutout if the same 3D model is being re-styled (e.g., new rarity card)
  const pass1Key = `pass1:v${version}:${mode}:${size}:${id}`
  let cutout = pass1CutoutMemoryCache.get(pass1Key) ?? null
  if (!cutout) {
    cutout = await renderPass1Cutout(sourceObject, size, mode)
    if (!cutout) return null
    pass1CutoutMemoryCache.set(pass1Key, cutout)
  }

  // 4. Composite Pass 2 / Pass 3 in Canvas2D
  const dataUrl = compositeMultiPassIcon(cutout, options)
  if (!dataUrl) return null

  // 5. Persist to memory + IndexedDB
  finalIconMemoryCache.set(fullKey, dataUrl)
  void setCachedIcon(id, mode, version, dataUrl, options.variantKey)
  return dataUrl
}
```

---

## Rarity Preset Examples (Optional Quick Reference for Pass 3)

Drop these starter values directly into `BakeIconOptions` (`passDepth: 3`) when building RPG/inventory icon cards:

| Preset | `bgGradient` (`[top, bottom]`) | `cardBorderColor` | `bgSunburst` | `addSparkle` |
|---|---|---|---|---|
| **Common** | `['#5c6b7a', '#353f4b']` | `#1e242c` | `false` | `false` |
| **Uncommon** | `['#34d399', '#059669']` | `#064e3b` | `false` | `false` |
| **Rare** | `['#38bdf8', '#0284c7']` | `#0c4a6e` | `true` | `false` |
| **Epic** | `['#a855f7', '#6b21a8']` | `#3b0764` | `true` | `true` |
| **Legendary** | `['#fbbf24', '#d97706']` | `#78350f` | `true` | `true` |

---

## Verification Checklist

Confirm every item before considering the integration complete:

- [ ] **Step 0 Completed:** Asked the user for both Visual Style Mode (`faithful` vs. `stylized-icon`) and Output Pass Depth (`1`, `2`, or `3`) before writing code.
- [ ] **Single WebGL Context:** Baking 50+ icons creates only **1** `WebGLRenderer`, and disposes + triggers `WEBGL_lose_context` after the idle timeout (`6000ms`).
- [ ] **Flat GPU Memory:** `renderer.info.memory.geometries` and `renderer.info.memory.textures` do not climb across repeated bakes, and the caller's live source `Object3D` remains uncorrupted.
- [ ] **Tight Silhouette Cropping:** Models with large transparent margins or off-center pivots crop tightly to their visible pixels (`alpha > alphaThreshold`) and fill `fillRatio` cleanly without clipping outlines or shadows.
- [ ] **Pass 1 Reuse:** Re-baking the same `id` with a different `bgGradient` / `variantKey` skips WebGL entirely and composites purely in Canvas2D.
- [ ] **Zero-WebGL Reload:** Refreshing the page serves cached icons from IndexedDB without initializing `SharedOffscreenRenderer`.
- [ ] **Clean Invalidation:** Incrementing `cacheVersion` or switching `mode` isolates and regenerates icons cleanly without stale collisions.
