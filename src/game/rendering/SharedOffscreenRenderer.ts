import * as THREE from 'three'
import { retargetClipToRoot, type ClonedCharacter } from '@/game/assets/assetLoader'
import { getCached, setCached } from '@/game/assets/clientCache'
import {
  applyEquipmentToCharacter,
  disposeObjectResources,
  type CloneModelFn,
} from '@/game/rendering/equipmentVisuals'
import type { EquipmentState } from '@/game/types'
import { resolveWeaponCombatProfile } from '@/game/combat/weaponProfiles'
import { WEAPON_STANCES } from '@/game/combat/weaponStances'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'

export const PORTRAIT_CACHE_VER = 'portrait-v30'

const IDLE_DISPOSE_MS = 6_000
const portraitMemoryCache = new Map<string, string>()

let sharedRenderer: THREE.WebGLRenderer | null = null
let sharedCanvas: HTMLCanvasElement | null = null
let idleTimer: number | null = null
let queueTail: Promise<unknown> = Promise.resolve()

function cancelIdleDispose(): void {
  if (idleTimer !== null) {
    window.clearTimeout(idleTimer)
    idleTimer = null
  }
}

function scheduleIdleDispose(): void {
  cancelIdleDispose()
  if (typeof window === 'undefined') return
  idleTimer = window.setTimeout(() => {
    idleTimer = null
    disposeSharedOffscreenRenderer()
  }, IDLE_DISPOSE_MS)
}

export function disposeSharedOffscreenRenderer(): void {
  cancelIdleDispose()
  if (sharedRenderer) {
    try {
      sharedRenderer.dispose()
      sharedRenderer.forceContextLoss()
    } catch {
      // Ignore WebGL context cleanup errors
    }
    sharedRenderer = null
  }
  sharedCanvas = null
}

function ensureSharedRenderer(width: number, height: number): {
  renderer: THREE.WebGLRenderer
  canvas: HTMLCanvasElement
} | null {
  if (typeof document === 'undefined') return null
  cancelIdleDispose()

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

/**
 * Runs an offscreen WebGL render job sequentially on the single shared renderer
 * and schedules automatic idle disposal + context loss after 6s of inactivity.
 */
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
    } catch (err) {
      console.warn('SharedOffscreenRenderer job failed:', err)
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

export interface CharacterPortraitRequest {
  cacheKey?: string
  persistToIdb?: boolean
  width: number
  height: number
  modelKey: string
  equipment: EquipmentState
  cloneChar: (key: string) => ClonedCharacter | null
  cloneWeaponModel?: CloneModelFn
  sharedRigAnimations?: THREE.AnimationClip[]
  cameraZ?: number
  cameraY?: number
  lookY?: number
  pedestalColor?: number
  showPedestal?: boolean
}

/**
 * Renders a crisp 3D character portrait DataURL using the shared offscreen WebGL
 * renderer, with optional memory + IndexedDB caching.
 */
export async function renderCharacterPortraitSnapshot(
  req: CharacterPortraitRequest,
): Promise<string | null> {
  const fullKey = req.cacheKey ? `${PORTRAIT_CACHE_VER}:${req.cacheKey}` : null
  if (fullKey) {
    const mem = portraitMemoryCache.get(fullKey)
    if (mem) return mem
    if (req.persistToIdb) {
      const cached = await getCached<string>(fullKey)
      if (cached && typeof cached === 'string') {
        portraitMemoryCache.set(fullKey, cached)
        return cached
      }
    }
  }

  const dataUrl = await enqueueOffscreenRender<string | null>(
    req.width,
    req.height,
    (renderer, canvas) => {
      const cloned = req.cloneChar(req.modelKey)
      if (!cloned) return null

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(34, req.width / req.height, 0.1, 40)
      camera.position.set(0, req.cameraY ?? 1.38, req.cameraZ ?? 3.85)
      camera.lookAt(0, req.lookY ?? 0.96, 0)

      const hemi = new THREE.HemisphereLight(0xf6f9ff, 0x3b4863, 1.35)
      scene.add(hemi)
      const key = new THREE.DirectionalLight(0xfff5e4, 2.2)
      key.position.set(2.4, 3.8, 3.2)
      scene.add(key)
      const rim = new THREE.DirectionalLight(0x9bd3ff, 1.35)
      rim.position.set(-2.5, 2.2, -2.6)
      scene.add(rim)

      const root = cloned.root
      root.position.set(0, 0, 0)
      root.rotation.set(0, 0.28, 0)
      applyEquipmentToCharacter(root, req.equipment, req.cloneWeaponModel)
      scene.add(root)

      let pedestalGeo: THREE.CylinderGeometry | null = null
      let pedestalMat: THREE.MeshStandardMaterial | null = null
      let rimGeo: THREE.TorusGeometry | null = null
      let rimMat: THREE.MeshStandardMaterial | null = null
      if (req.showPedestal) {
        pedestalGeo = new THREE.CylinderGeometry(1.0, 1.12, 0.18, 28)
        pedestalMat = new THREE.MeshStandardMaterial({
          color: 0x242836,
          roughness: 0.55,
          metalness: 0.25,
        })
        const ped = new THREE.Mesh(pedestalGeo, pedestalMat)
        ped.position.y = -0.1
        scene.add(ped)

        rimGeo = new THREE.TorusGeometry(1.03, 0.032, 10, 48)
        rimMat = new THREE.MeshStandardMaterial({
          color: req.pedestalColor ?? 0x2ca4ff,
          emissive: req.pedestalColor ?? 0x2ca4ff,
          emissiveIntensity: 0.6,
          roughness: 0.3,
        })
        const ring = new THREE.Mesh(rimGeo, rimMat)
        ring.rotation.x = Math.PI * 0.5
        ring.position.y = -0.01
        scene.add(ring)
      }

      // Apply first idle pose frame with retargeting so KayKit shared rig clips bind cleanly (no T-pose)
      const clips = cloned.animations.length ? cloned.animations : req.sharedRigAnimations || []
      // Heroes on the Riftborn rig hold each weapon in its own stance
      const weapon = req.equipment?.weapon
      const stance = WEAPON_STANCES[resolveWeaponCombatProfile(weapon?.weaponModel ?? null, weapon).kind].clips.idle
      const rawIdle =
        (stance && clips.some((c) => c.name === 'Backslash') && clips.find((c) => c.name === stance)) ||
        clips.find((c) => /^idle(_a|_b)?$/i.test(c.name)) ||
        clips.find((c) => /idle/i.test(c.name)) ||
        clips[0] ||
        null
      const idle = rawIdle ? retargetClipToRoot(rawIdle, root) || rawIdle : null
      let mixer: THREE.AnimationMixer | null = null
      if (idle) {
        mixer = new THREE.AnimationMixer(root)
        const action = mixer.clipAction(idle)
        action.play()
        updateStylizedMixer(mixer, 0.35)
        root.updateMatrixWorld(true)
      }

      renderer.setClearColor(0x000000, 0)
      renderer.render(scene, camera)
      mixer?.stopAllAction() // after the render: stopping puts the bones back in the bind pose

      let url: string | null = null
      try {
        url = canvas.toDataURL('image/webp', 0.9)
      } catch {
        try {
          url = canvas.toDataURL('image/png')
        } catch {
          url = null
        }
      }

      scene.remove(root)
      disposeObjectResources(root)
      pedestalGeo?.dispose()
      pedestalMat?.dispose()
      rimGeo?.dispose()
      rimMat?.dispose()
      return url
    },
  )

  if (dataUrl && fullKey) {
    portraitMemoryCache.set(fullKey, dataUrl)
    if (req.persistToIdb) {
      void setCached(fullKey, dataUrl)
    }
  }
  return dataUrl
}
