/**
 * Clean-Room Single-Context 3D-to-2D Cartoon-Ink Item Icon Baker
 *
 * - Routes all offscreen Three.js renders through ONE WebGLRenderer queue.
 * - Auto-disposes + forces context loss after 6s idle (zero WebGL context leaks).
 * - Auto-frames via Box3, tight-crops alpha bounds, boosts saturation, and stamps
 *   a 2-ring #161820 cartoon ink outline + hard bottom drop shadow via Canvas2D.
 * - Persists DataURLs to a failure-safe, versioned IndexedDB cache.
 */
import * as THREE from 'three'

export interface IconBakeOptions {
  size?: number
  inkColor?: string
  outlineRadius?: number
  cacheVersion?: string
}

const DEFAULT_SIZE = 160
const DEFAULT_INK = '#161820'
const DEFAULT_OUTLINE_RADIUS = 5.5
const IDLE_DISPOSE_MS = 6_000
const IDB_NAME = 'game-ui-icon-cache-v1'
const IDB_STORE = 'kv'

// --- 1. Failure-Safe IndexedDB Cache (SSR / Incognito safe) ---

let dbPromise: Promise<IDBDatabase | null> | null = null
let dbDisabled = false

function openIconDb(): Promise<IDBDatabase | null> {
  if (dbDisabled || typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => {
        dbDisabled = true
        resolve(null)
      }
      req.onblocked = () => resolve(null)
    } catch {
      dbDisabled = true
      resolve(null)
    }
  })
  return dbPromise
}

export async function getCachedIcon(key: string): Promise<string | null> {
  try {
    const db = await openIconDb()
    if (!db) return null
    return await new Promise((resolve) => {
      const req = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key)
      req.onsuccess = () => resolve((req.result as string | undefined) ?? null)
      req.onerror = () => resolve(null)
    })
  } catch {
    return null
  }
}

export async function setCachedIcon(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openIconDb()
    if (!db) return
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(dataUrl, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    })
  } catch {
    // Silent fallback on quota or private-mode restrictions
  }
}

// --- 2. Single Shared Offscreen WebGLRenderer Queue ---

let sharedRenderer: THREE.WebGLRenderer | null = null
let sharedCanvas: HTMLCanvasElement | null = null
let idleTimer: number | null = null
let queueTail: Promise<unknown> = Promise.resolve()

export function disposeSharedOffscreenRenderer(): void {
  if (idleTimer !== null) {
    window.clearTimeout(idleTimer)
    idleTimer = null
  }
  if (sharedRenderer) {
    try {
      sharedRenderer.dispose()
      sharedRenderer.forceContextLoss()
    } catch {
      // Ignore cleanup errors
    }
    sharedRenderer = null
  }
  sharedCanvas = null
}

function scheduleIdleDispose(): void {
  if (idleTimer !== null) window.clearTimeout(idleTimer)
  if (typeof window === 'undefined') return
  idleTimer = window.setTimeout(() => {
    idleTimer = null
    disposeSharedOffscreenRenderer()
  }, IDLE_DISPOSE_MS)
}

function ensureSharedRenderer(width: number, height: number) {
  if (typeof document === 'undefined') return null
  if (idleTimer !== null) {
    window.clearTimeout(idleTimer)
    idleTimer = null
  }
  if (!sharedRenderer || !sharedCanvas) {
    sharedCanvas = document.createElement('canvas')
    sharedCanvas.width = width
    sharedCanvas.height = height
    sharedRenderer = new THREE.WebGLRenderer({
      canvas: sharedCanvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    })
    sharedRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    sharedRenderer.setClearColor(0x000000, 0)
    sharedRenderer.outputColorSpace = THREE.SRGBColorSpace
    sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping
    sharedRenderer.toneMappingExposure = 1.22
  }
  sharedRenderer.setSize(width, height, false)
  return { renderer: sharedRenderer, canvas: sharedCanvas }
}

export function enqueueOffscreenRender<T>(
  width: number,
  height: number,
  job: (renderer: THREE.WebGLRenderer, canvas: HTMLCanvasElement) => T,
): Promise<T | null> {
  const run = async (): Promise<T | null> => {
    const ctx = ensureSharedRenderer(width, height)
    if (!ctx) return null
    try {
      return job(ctx.renderer, ctx.canvas)
    } catch {
      return null
    } finally {
      scheduleIdleDispose()
    }
  }
  const next = queueTail.then(run, run)
  queueTail = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

// --- 3. Studio Lighting, Box3 Auto-Framing & Canvas2D Cartoon-Ink Stylizer ---

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry?.dispose()
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) m?.dispose()
  })
}

function createStudioStage(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40)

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
  return { scene, camera }
}

function frameObject(camera: THREE.PerspectiveCamera, root: THREE.Object3D): void {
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

function stylizeCanvasToInkIcon(
  sourceCanvas: HTMLCanvasElement,
  size: number,
  inkColor: string,
  outlineRadius: number,
): string | null {
  const readCanvas = document.createElement('canvas')
  const spriteCanvas = document.createElement('canvas')
  const maskCanvas = document.createElement('canvas')
  const outCanvas = document.createElement('canvas')
  for (const c of [readCanvas, spriteCanvas, maskCanvas, outCanvas]) {
    c.width = size
    c.height = size
  }

  const rCtx = readCanvas.getContext('2d', { willReadFrequently: true })
  const sCtx = spriteCanvas.getContext('2d')
  const mCtx = maskCanvas.getContext('2d')
  const oCtx = outCanvas.getContext('2d')
  if (!rCtx || !sCtx || !mCtx || !oCtx) return null

  rCtx.drawImage(sourceCanvas, 0, 0, size, size)
  const { data } = rCtx.getImageData(0, 0, size, size)

  // Tight alpha bounding-box scan
  let minX = size
  let minY = size
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < size; y++) {
    const row = y * size * 4
    for (let x = 0; x < size; x++) {
      if (data[row + x * 4 + 3] > 14) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < minX || maxY < minY) return null

  const cropW = maxX - minX + 1
  const cropH = maxY - minY + 1
  const pad = Math.ceil(outlineRadius + 8)
  const avail = size - pad * 2
  const scale = Math.min(avail / cropW, avail / cropH)
  const drawW = cropW * scale
  const drawH = cropH * scale
  const dx = (size - drawW) * 0.5
  const dy = (size - drawH) * 0.5 - 1

  // 1. Vivid cropped 3D sprite
  sCtx.imageSmoothingEnabled = true
  sCtx.imageSmoothingQuality = 'high'
  sCtx.filter = 'saturate(1.38) contrast(1.16) brightness(1.08)'
  sCtx.drawImage(readCanvas, minX, minY, cropW, cropH, dx, dy, drawW, drawH)

  // 2. Solid dark ink silhouette mask
  mCtx.drawImage(spriteCanvas, 0, 0)
  mCtx.globalCompositeOperation = 'source-in'
  mCtx.fillStyle = inkColor
  mCtx.fillRect(0, 0, size, size)
  mCtx.globalCompositeOperation = 'source-over'

  // 3. Hard offset drop shadow
  oCtx.save()
  oCtx.globalAlpha = 0.65
  oCtx.drawImage(maskCanvas, 0, outlineRadius + 3.5)
  oCtx.restore()

  // 4. Two concentric rings of silhouette stamps for smooth cartoon ink border
  const rings = [
    { r: outlineRadius, steps: 20 },
    { r: outlineRadius * 0.52, steps: 12 },
  ]
  for (const ring of rings) {
    for (let i = 0; i < ring.steps; i++) {
      const ang = (i / ring.steps) * Math.PI * 2
      oCtx.drawImage(maskCanvas, Math.cos(ang) * ring.r, Math.sin(ang) * ring.r)
    }
  }

  // 5. Vivid 3D sprite on top
  oCtx.drawImage(spriteCanvas, 0, 0)
  return outCanvas.toDataURL('image/png')
}

const memoryCache = new Map<string, string>()

/**
 * Bakes any Three.js Object3D (e.g., cloned weapon/item GLB) into a stylized
 * cartoon-ink 2D PNG DataURL, cached in memory + IndexedDB.
 */
export async function bakeStylizedItemIcon(
  templateId: string,
  buildMesh: () => THREE.Object3D,
  opts: IconBakeOptions = {},
): Promise<string | null> {
  const size = opts.size ?? DEFAULT_SIZE
  const inkColor = opts.inkColor ?? DEFAULT_INK
  const outlineRadius = opts.outlineRadius ?? DEFAULT_OUTLINE_RADIUS
  const cacheKey = `${opts.cacheVersion ?? 'icon-v1'}:${templateId}`

  const mem = memoryCache.get(cacheKey)
  if (mem) return mem

  const cached = await getCachedIcon(cacheKey)
  if (cached) {
    memoryCache.set(cacheKey, cached)
    return cached
  }

  const url = await enqueueOffscreenRender<string | null>(size, size, (renderer, canvas) => {
    const { scene, camera } = createStudioStage()
    const root = buildMesh()
    scene.add(root)
    frameObject(camera, root)
    renderer.setClearColor(0x000000, 0)
    renderer.render(scene, camera)
    const result = stylizeCanvasToInkIcon(canvas, size, inkColor, outlineRadius)
    scene.remove(root)
    disposeObjectTree(root)
    return result
  })

  if (url) {
    memoryCache.set(cacheKey, url)
    void setCachedIcon(cacheKey, url)
  }
  return url
}
