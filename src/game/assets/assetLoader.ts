import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { bindChibiRig, prepareStylizedCharacterTemplate } from '@/game/rendering/style/chibiRig'
import { buildProceduralKnight } from '@/game/rendering/style/proceduralKnight'
import { describeHero, prepareHeroTemplate, resolveHeroClips } from '@/game/rendering/style/heroRig'
import {
  ASSET_URLS,
  PROP_FIT,
  type PropFit,
  CHAR_URLS,
  EXPANSION_MONSTERS,
  EXPANSION_PROPS,
  TOWN_V2_ASSETS,
  type CharAssetKey,
  type ExpansionAnimMap,
  type PropAssetKey,
  type TownV2AssetEntry,
  type TownV2AssetKey,
} from './assetManifest'
import { GLB_CACHE_VER, getCached, setCached } from './clientCache'
import type { AnimController } from '@/game/types'

/**
 * Normalizes any loaded 3D group (new CC0 pack or built-in fallback) to fit
 * strictly inside `[targetW, targetH, targetD]` (Heroic Diorama scale where
 * player height = 1.8u) with `box.min.y === 0` and X/Z centered on local origin.
 *
 * Wraps existing children in an inner normalized pivot so the caller can freely
 * set `group.position` and `group.rotation.y` without disturbing `min.y === 0`.
 */
export function fitToBounds(
  group: THREE.Object3D,
  targetW: number,
  targetH: number,
  targetD: number,
): THREE.Object3D {
  group.updateMatrixWorld(true)
  const rawBox = new THREE.Box3().setFromObject(group)
  if (rawBox.isEmpty()) return group

  const size = rawBox.getSize(new THREE.Vector3())
  const sx = size.x > 1e-4 ? targetW / size.x : 1
  const sy = size.y > 1e-4 ? targetH / size.y : 1
  const sz = size.z > 1e-4 ? targetD / size.z : 1
  // Uniform scale preserves silhouette proportions while fitting strictly within bounds
  const s = Math.min(sx, sy, sz)

  const pivot = new THREE.Group()
  pivot.name = '__fitToBounds_pivot'
  const existingChildren = [...group.children]
  for (const child of existingChildren) {
    pivot.add(child)
  }
  pivot.scale.setScalar(s)
  pivot.updateMatrixWorld(true)

  const scaledBox = new THREE.Box3().setFromObject(pivot)
  if (!scaledBox.isEmpty()) {
    const center = scaledBox.getCenter(new THREE.Vector3())
    pivot.position.set(-center.x, -scaledBox.min.y, -center.z)
  }
  group.add(pivot)
  group.updateMatrixWorld(true)
  return group
}

/** Optional external hero models, keyed by the class modelKey they replace. Missing files are skipped silently. */
const HERO_URLS: Record<string, string> = {
  knight: '/models/characters/knight.glb',
}

const FOOT_BONE_RE = /foot|toe|ankle/i

export interface ClonedCharacter {
  root: THREE.Object3D
  animations: THREE.AnimationClip[]
  isFallback?: boolean
  animMap?: ExpansionAnimMap
}

interface StoredCharGLTF {
  scene: THREE.Group
  animations: THREE.AnimationClip[]
}

function preparePropScene(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace
        // Alpha-cut foliage cards (Quaternius leaves/grass) must stay double-sided
        if (!(m.alphaTest > 0)) m.side = THREE.FrontSide
      })
    }
  })
}

/**
 * Normalises a real-world-scale prop (Quaternius Stylized Nature MegaKit) to the size its
 * Kenney predecessor had, keeping the trunk/base pivot at the origin and the base at y≈0.
 */
function fitPropToLegacySize(scene: THREE.Group, fit: PropFit): THREE.Group {
  const box = new THREE.Box3().setFromObject(scene)
  const size = box.getSize(new THREE.Vector3())
  const footprint = Math.max(size.x, size.z)
  let s = fit.mode === 'height' ? fit.size / Math.max(size.y, 1e-4) : fit.size / Math.max(footprint, 1e-4)
  if (fit.maxFootprint && footprint * s > fit.maxFootprint) s = fit.maxFootprint / Math.max(footprint, 1e-4)
  const wrapper = new THREE.Group()
  wrapper.name = `${scene.name || 'prop'}_fit`
  scene.scale.multiplyScalar(s)
  scene.position.multiplyScalar(s)
  wrapper.add(scene)
  wrapper.updateMatrixWorld(true)
  const fitted = new THREE.Box3().setFromObject(wrapper)
  scene.position.y -= fitted.min.y + 0.04
  if (fit.center) {
    scene.position.x -= (fitted.min.x + fitted.max.x) / 2
    scene.position.z -= (fitted.min.z + fitted.max.z) / 2
  }
  // Painted textures are already coloured: biome tints should only nudge them
  wrapper.userData.softTint = true
  wrapper.updateMatrixWorld(true)
  return wrapper
}

function prepareCharScene(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial
        if (std.map) std.map.colorSpace = THREE.SRGBColorSpace
      })
    }
  })
  // Anime look: ink hull around skinned meshes, no world-space paint drift on characters
  prepareStylizedCharacterTemplate(root)
}

export function retargetClipToRoot(
  clip: THREE.AnimationClip | null,
  targetRoot: THREE.Object3D | null,
  precomputedBySanitized?: Record<string, string>,
): THREE.AnimationClip | null {
  if (!clip || !targetRoot) return null
  try {
    let bySanitized = precomputedBySanitized
    if (!bySanitized) {
      bySanitized = Object.create(null) as Record<string, string>
      targetRoot.traverse((o) => {
        const key = String(o.name || '').replace(/\./g, '')
        if (key && !bySanitized![key]) bySanitized![key] = o.name
      })
    }
    const tracks: THREE.KeyframeTrack[] = []
    for (const src of clip.tracks) {
      const dot = src.name.lastIndexOf('.')
      if (dot < 0) continue
      const nodePath = src.name.slice(0, dot)
      const prop = src.name.slice(dot + 1)
      const leaf = (nodePath.split('/').pop() || '')
        .split('|')
        .pop()
        ?.replace(/\./g, '')
      if (!leaf) continue
      const realName = bySanitized[leaf]
      if (!realName) continue
      const track = src.clone()
      track.name = `${realName}.${prop}`
      tracks.push(track)
    }
    if (!tracks.length) return null
    return new THREE.AnimationClip(clip.name, clip.duration, tracks)
  } catch (err) {
    console.warn('retargetClipToRoot failed', clip.name, err)
    return null
  }
}

export function makeAnimController(
  mixer: THREE.AnimationMixer,
  actions: Record<string, THREE.AnimationAction>,
): AnimController {
  let stateName = ''
  let lock = 0
  return {
    actions,
    mixer,
    tick(dt: number) {
      if (lock > 0) lock = Math.max(0, lock - dt)
    },
    locked() {
      return lock > 0
    },
    current() {
      return stateName
    },
    play(name, opts = {}) {
      const action = actions[name]
      if (!action) return false
      const force = !!opts.force
      const loop = opts.loop !== false
      const lockFor = opts.lock || 0
      if (!force && lock > 0) return false
      if (!force && stateName === name && loop) {
        if (opts.speed != null) action.setEffectiveTimeScale(opts.speed || 1)
        return false
      }
      const prev = actions[stateName]
      if (prev && prev !== action) prev.fadeOut(0.08)
      action.reset()
      action.setEffectiveTimeScale(opts.speed || 1)
      action.setEffectiveWeight(1)
      if (loop) {
        action.setLoop(THREE.LoopRepeat, Infinity)
        action.clampWhenFinished = false
      } else {
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
      }
      action.fadeIn(0.08).play()
      stateName = name
      if (lockFor > 0) lock = lockFor
      return true
    },
  }
}

/** Singleton-friendly cacheable GLTF loader for Kenney props and KayKit characters/rigs. */
export class AssetLibrary {
  private readonly loader: GLTFLoader
  private readonly propTemplates: Partial<Record<PropAssetKey, THREE.Group | null>> = {}
  private readonly townV2Templates: Partial<Record<TownV2AssetKey, THREE.Group | null>> = {}
  private readonly townV2InFlight = new Map<TownV2AssetKey, Promise<THREE.Group | null>>()
  private townV2AvailableUrls: Set<string> | null = null
  private readonly charGLTFs: Partial<Record<CharAssetKey, StoredCharGLTF | null>> = {}
  private readonly heroTemplates: Record<string, THREE.Group> = {}
  private readonly expansionCache = new Map<string, StoredCharGLTF | null>()
  private readonly expansionInFlight = new Map<string, Promise<StoredCharGLTF | null>>()
  private cachedSharedAnimClips: Record<string, THREE.AnimationClip | null> | null = null
  private readonly retargetedSharedClipsCache = new Map<string, Record<string, THREE.AnimationClip>>()
  private preloadPromise: Promise<void> | null = null
  public sharedRigAnimations: THREE.AnimationClip[] = []
  public ready = false

  constructor() {
    this.loader = new GLTFLoader()
    this.loader.setMeshoptDecoder(MeshoptDecoder)
  }

  private async loadGLTF(url: string): Promise<GLTF> {
    const cacheKey = `${GLB_CACHE_VER}:${url}`
    const resourcePath = url.slice(0, url.lastIndexOf('/') + 1)

    const cachedBuf = await getCached<ArrayBuffer>(cacheKey)
    if (cachedBuf instanceof ArrayBuffer && cachedBuf.byteLength > 0) {
      try {
        return await this.loader.parseAsync(cachedBuf, resourcePath)
      } catch {
        // Corrupt or stale cached buffer: fall through to fresh network fetch
      }
    }

    const res = await fetch(url)
    if (!res.ok) {
      throw new Error(`Failed to fetch GLB ${url}: HTTP ${res.status}`)
    }
    const buf = await res.arrayBuffer()
    void setCached(cacheKey, buf)
    return await this.loader.parseAsync(buf, resourcePath)
  }

  public preloadAll(
    onProgress?: (text: string) => void,
    onStartCharsReady?: () => void,
  ): Promise<void> {
    if (this.ready) {
      onStartCharsReady?.()
      return Promise.resolve()
    }
    if (this.preloadPromise) return this.preloadPromise

    const START_SCREEN_CHAR_KEYS: ReadonlySet<CharAssetKey> = new Set([
      'knight',
      'barbarian',
      'mage',
      'ranger',
      'rogue',
      'rig_general',
      'animMelee',
      'animRanged',
      'bow',
      'blade',
      'axe',
      'staff',
      'shield',
      'wpn_sword_a',
      'wpn_axe_a',
      'wpn_staff_a',
      'wpn_bow_a',
      'wpn_dagger_a',
      'wpn_shield_a',
    ])

    this.preloadPromise = (async () => {
      const propEntries = Object.entries(ASSET_URLS) as Array<[PropAssetKey, string]>
      const allCharEntries = Object.entries(CHAR_URLS) as Array<[CharAssetKey, string]>
      const priorityCharEntries = allCharEntries.filter(([k]) => START_SCREEN_CHAR_KEYS.has(k))
      const restCharEntries = allCharEntries.filter(([k]) => !START_SCREEN_CHAR_KEYS.has(k))

      let done = 0
      let total = propEntries.length + allCharEntries.length
      let lastEmitAt = 0

      const emitProgress = (label: string, force = false) => {
        if (!onProgress) return
        const now = performance.now()
        if (!force && now - lastEmitAt < 100) return
        lastEmitAt = now
        onProgress(`${label} ${done}/${total}…`)
      }

      const loadCharEntry = async ([key, url]: [CharAssetKey, string]) => {
        try {
          const gltf = await this.loadGLTF(url)
          prepareCharScene(gltf.scene)
          this.charGLTFs[key] = { scene: gltf.scene, animations: gltf.animations || [] }
        } catch (err) {
          console.warn('Char asset failed', key, url, err)
          this.charGLTFs[key] = null
        }
        done += 1
        emitProgress('Loading world assets')
      }

      // Tier 0 (Boot Critical): load the 5 hero classes + idle rig + starter weapons first
      // so StartScreen portraits appear immediately without queuing behind world props.
      await Promise.all([...priorityCharEntries.map(loadCharEntry), this.loadHeroModels()])
      this.sharedRigAnimations = [
        ...(this.charGLTFs.rig_general?.animations || []),
        ...(this.charGLTFs.animMelee?.animations || []),
        ...(this.charGLTFs.animRanged?.animations || []),
      ]
      onStartCharsReady?.()

      // Tier 1 (Immediate Post-Boot): load world props + remaining enemy rigs in parallel
      // so playable world unlocks without blocking on optional Tier 2 town_v2/cc0 clutter.
      const loadProps = Promise.all(
        propEntries.map(async ([key, url]) => {
          try {
            const gltf = await this.loadGLTF(url)
            preparePropScene(gltf.scene)
            const fit = PROP_FIT[key]
            this.propTemplates[key] = fit ? fitPropToLegacySize(gltf.scene, fit) : gltf.scene
          } catch (err) {
            console.warn('Prop asset failed', key, url, err)
            this.propTemplates[key] = null
          }
          done += 1
          emitProgress('Loading world assets')
        }),
      )

      const loadRestChars = Promise.all(restCharEntries.map(loadCharEntry))
      const loadTownV2 = this.preloadTownV2IfPresent(
        (deltaTotal) => {
          total += deltaTotal
        },
        () => {
          done += 1
          emitProgress('Loading world assets')
        },
      )

      await Promise.all([loadProps, loadRestChars, loadTownV2])

      this.sharedRigAnimations = [
        ...(this.charGLTFs.rig_general?.animations || []),
        ...(this.charGLTFs.rig_movement?.animations || []),
        ...(this.charGLTFs.animMelee?.animations || []),
        ...(this.charGLTFs.animRanged?.animations || []),
      ]
      this.cachedSharedAnimClips = null
      this.retargetedSharedClipsCache.clear()

      emitProgress('Building world', true)
      this.ready = true
    })()

    return this.preloadPromise
  }

  private async loadHeroModels(): Promise<void> {
    // Built-in procedural knight is the default; a real GLB at HERO_URLS overrides it.
    this.heroTemplates.knight = buildProceduralKnight()
    await Promise.all(
      Object.entries(HERO_URLS).map(async ([key, url]) => {
        try {
          const head = await fetch(url, { method: 'HEAD' })
          const type = head.headers.get('content-type') || ''
          if (!head.ok || type.includes('text/html')) return
          const gltf = await this.loadGLTF(url)
          console.info(describeHero(gltf.scene, gltf.animations))
          this.heroTemplates[key] = prepareHeroTemplate(gltf.scene, gltf.animations)
        } catch (err) {
          console.warn('Hero model failed, using KayKit', key, err)
        }
      }),
    )
  }

  private async preloadTownV2IfPresent(
    onDiscovered?: (count: number) => void,
    onItemDone?: () => void,
  ): Promise<void> {
    try {
      const available = new Set<string>()
      await Promise.all(
        ['/models/town_v2/index.json', '/models/cc0/index.json'].map(async (indexUrl) => {
          try {
            const res = await fetch(`${indexUrl}?v=kaykit-dungeon-1`, { cache: 'no-store' })
            if (!res.ok) return
            const data = (await res.json()) as { files?: string[] }
            for (const f of Array.isArray(data.files) ? data.files : []) available.add(f)
          } catch {
            // Index absent (offline/CI): that pack simply contributes no URLs
          }
        }),
      )
      this.townV2AvailableUrls = available
      const entries = (
        Object.entries(TOWN_V2_ASSETS) as Array<[TownV2AssetKey, (typeof TOWN_V2_ASSETS)[TownV2AssetKey]]>
      ).filter(([, meta]) => available.has(meta.url))
      if (entries.length === 0) return

      onDiscovered?.(entries.length)
      await Promise.all(
        entries.map(async ([key, meta]) => {
          try {
            const gltf = await this.loadGLTF(meta.url)
            preparePropScene(gltf.scene)
            this.townV2Templates[key] = gltf.scene
          } catch {
            this.townV2Templates[key] = null
          }
          onItemDone?.()
        }),
      )
    } catch {
      // Offline or index.json absent: fall back cleanly to built-in CC0 models
      this.townV2AvailableUrls = new Set()
    }
  }

  public preloadTownV2Key(key: TownV2AssetKey): Promise<boolean> {
    if (key in this.townV2Templates) {
      return Promise.resolve(this.townV2Templates[key] !== null)
    }
    const meta = TOWN_V2_ASSETS[key]
    if (!meta) return Promise.resolve(false)
    if (this.townV2AvailableUrls && !this.townV2AvailableUrls.has(meta.url)) {
      this.townV2Templates[key] = null
      return Promise.resolve(false)
    }
    const existing = this.townV2InFlight.get(key)
    if (existing) return existing.then((v) => v !== null)

    const p = this.loadGLTF(meta.url)
      .then((gltf) => {
        preparePropScene(gltf.scene)
        this.townV2Templates[key] = gltf.scene
        this.townV2InFlight.delete(key)
        return gltf.scene
      })
      .catch(() => {
        this.townV2Templates[key] = null
        this.townV2InFlight.delete(key)
        return null
      })
    this.townV2InFlight.set(key, p)
    return p.then((v) => v !== null)
  }

  /**
   * Clones either a built-in `PropAssetKey` or a `TownV2AssetKey` (falling back
   * cleanly to its configured built-in `fallbackKey` when the v2 `.glb` is not present).
   */
  public clonePropOrTownV2 = (
    key: PropAssetKey | TownV2AssetKey,
    scale = 1,
  ): THREE.Object3D | null => {
    if (key in TOWN_V2_ASSETS) {
      const v2Key = key as TownV2AssetKey
      const src = this.townV2Templates[v2Key]
      if (src) {
        const clone = src.clone(true)
        clone.scale.setScalar(scale)
        return clone
      }
      const meta: TownV2AssetEntry = TOWN_V2_ASSETS[v2Key]
      const fb = meta.fallbackKey
      return fb ? this.cloneAsset(fb, scale) : null
    }
    return this.cloneAsset(key as PropAssetKey, scale)
  }

  public cloneAsset = (key: PropAssetKey, scale = 1): THREE.Object3D | null => {
    const src = this.propTemplates[key]
    if (!src) return null
    const clone = src.clone(true)
    clone.scale.setScalar(scale)
    return clone
  }

  public cloneChar = (key: string): ClonedCharacter | null => {
    const hero = this.heroTemplates[key]
    if (hero) {
      const root = SkeletonUtils.clone(hero)
      root.userData.__hero = true
      root.userData.__heroClips = hero.userData.__heroClips
      const feet: THREE.Object3D[] = []
      root.traverse((o) => {
        if ((o as THREE.Bone).isBone && FOOT_BONE_RE.test(o.name)) feet.push(o)
      })
      root.userData.__heroFeet = feet
      return { root, animations: hero.userData.__heroClips as THREE.AnimationClip[] }
    }
    const data = this.charGLTFs[key as CharAssetKey]
    if (!data) return null
    const root = SkeletonUtils.clone(data.scene)
    root.userData.__rigCacheKey = key
    bindChibiRig(root)
    return {
      root,
      animations: data.animations.length ? data.animations : this.sharedRigAnimations,
    }
  }

  public cloneWeaponModel = (key: string): THREE.Object3D | null => {
    const data = this.charGLTFs[key as CharAssetKey]
    if (!data) return null
    return data.scene.clone(true)
  }

  public getSharedAnimClips(): Record<string, THREE.AnimationClip | null> {
    if (this.cachedSharedAnimClips) return this.cachedSharedAnimClips
    const clips: THREE.AnimationClip[] = []
    for (const k of ['rig_movement', 'rig_general', 'animMelee', 'animRanged'] as const) {
      const d = this.charGLTFs[k]
      if (d?.animations) clips.push(...d.animations)
    }
    const by: Record<string, THREE.AnimationClip> = Object.create(null)
    for (const c of clips) by[c.name] = c

    const pick = (...names: string[]): THREE.AnimationClip | null => {
      for (const n of names) if (by[n]) return by[n]
      return null
    }

    const shootBow = pick(
      'Ranged_Bow_Release',
      'Ranged_Bow_Release_Up',
      'Ranged_2H_Shoot',
      'Ranged_1H_Shoot',
    )
    const meleeBlade = pick(
      'Melee_1H_Attack_Slice_Diagonal',
      'Melee_1H_Attack_Slice_Horizontal',
      'Melee_1H_Attack_Chop',
      'Melee_1H_Attack_Stab',
    )
    const result: Record<string, THREE.AnimationClip | null> = {
      idle: pick('Idle_A', 'Idle_B', 'Melee_Unarmed_Idle'),
      idle_bow: pick('Ranged_Bow_Idle', 'Idle_A', 'Idle_B'),
      idle_2h: pick('Melee_2H_Idle', 'Idle_A', 'Idle_B'),
      walk: pick('Walking_A', 'Walking_B', 'Walking_C'),
      sprint: pick('Running_A', 'Running_B'),
      dash: pick('Jump_Full_Short', 'Jump_Start', 'Jump_Full_Long'),
      // Weapon-specific attacks (player uses these via getWeaponCombatProfile)
      shoot_bow: shootBow,
      shoot_magic: pick(
        'Ranged_Magic_Shoot',
        'Ranged_Magic_Spellcasting',
        'Ranged_Magic_Raise',
        'Ranged_1H_Shoot',
      ),
      melee_blade: meleeBlade,
      melee_stab: pick(
        'Melee_1H_Attack_Stab',
        'Melee_1H_Attack_Slice_Diagonal',
        'Melee_1H_Attack_Chop',
      ),
      melee_axe: pick(
        'Melee_2H_Attack_Chop',
        'Melee_2H_Attack_Slice',
        'Melee_2H_Attack_Spin',
        'Melee_1H_Attack_Chop',
      ),
      melee_unarmed: pick(
        'Melee_Unarmed_Attack_Punch_A',
        'Melee_Unarmed_Attack_Kick',
        'Melee_1H_Attack_Chop',
      ),
      // Legacy aliases (enemies / fallbacks)
      shoot: shootBow,
      aim: pick('Ranged_Bow_Aiming_Idle', 'Ranged_Bow_Draw', 'Ranged_2H_Aiming', 'Ranged_1H_Aiming'),
      melee: meleeBlade,
      hit: pick('Hit_A', 'Hit_B', 'Melee_Block_Hit'),
      death: pick('Death_A', 'Death_B'),
      interact: pick('Interact', 'Use_Item', 'PickUp'),
      // Dedicated skill animations (KayKit Adventurers CC0 rig with safe fallbacks)
      spin: pick('Melee_2H_Attack_Spin', 'Melee_2H_Attack_Slice', 'Melee_1H_Attack_Slice_Horizontal'),
      jump_leap: pick('Jump_Full_Long', 'Jump_Full_Short', 'Jump_Start'),
      dodge_back: pick('Dodge_Backward', 'Jump_Full_Short', 'Running_A'),
      block_bash: pick('Melee_Block_Attack', 'Melee_Block', 'Melee_1H_Attack_Chop'),
      cast_raise: pick('Ranged_Magic_Raise', 'Spellcast_Raise', 'Ranged_Magic_Spellcasting', 'Cheer'),
      cast_shoot: pick('Ranged_Magic_Shoot', 'Ranged_Magic_Spellcasting', 'Ranged_Magic_Raise'),
    }
    if (clips.length > 0) {
      this.cachedSharedAnimClips = result
    }
    return result
  }

  public bindSharedAnims(
    mixer: THREE.AnimationMixer,
    targetRoot: THREE.Object3D,
  ): Record<string, THREE.AnimationAction> {
    if (targetRoot.userData.__hero) {
      const heroActions: Record<string, THREE.AnimationAction> = {}
      const resolved = resolveHeroClips(targetRoot.userData.__heroClips as THREE.AnimationClip[])
      for (const [alias, clip] of Object.entries(resolved)) {
        const action = mixer.clipAction(clip)
        action.enabled = true
        action.clampWhenFinished = false
        heroActions[alias] = action
      }
      return heroActions
    }
    const cacheKey = targetRoot.userData.__rigCacheKey as string | undefined
    let adaptedMap = cacheKey ? this.retargetedSharedClipsCache.get(cacheKey) : undefined

    if (!adaptedMap) {
      const shared = this.getSharedAnimClips()
      const bySanitized: Record<string, string> = Object.create(null)
      targetRoot.traverse((o) => {
        const key = String(o.name || '').replace(/\./g, '')
        if (key && !bySanitized[key]) bySanitized[key] = o.name
      })
      adaptedMap = {}
      for (const [alias, clip] of Object.entries(shared)) {
        if (!clip) continue
        adaptedMap[alias] = retargetClipToRoot(clip, targetRoot, bySanitized) || clip
      }
      if (cacheKey) {
        this.retargetedSharedClipsCache.set(cacheKey, adaptedMap)
      }
    }

    const actions: Record<string, THREE.AnimationAction> = {}
    for (const [alias, adapted] of Object.entries(adaptedMap)) {
      const action = mixer.clipAction(adapted)
      action.enabled = true
      action.clampWhenFinished = false
      actions[alias] = action
    }
    return actions
  }

  /** Bind a model's own clips to engine aliases (e.g. Quaternius Dragon). */
  public bindClipAnims(
    mixer: THREE.AnimationMixer,
    clips: THREE.AnimationClip[],
    aliasMap: Record<string, string[]>,
  ): Record<string, THREE.AnimationAction> {
    const byName: Record<string, THREE.AnimationClip> = Object.create(null)
    for (const clip of clips) {
      byName[clip.name] = clip
      const short = clip.name.split('|').pop()?.trim()
      if (short) byName[short] = clip
    }
    const actions: Record<string, THREE.AnimationAction> = {}
    for (const [alias, names] of Object.entries(aliasMap)) {
      let clip: THREE.AnimationClip | undefined
      for (const n of names) {
        if (byName[n]) {
          clip = byName[n]
          break
        }
      }
      if (!clip) continue
      const action = mixer.clipAction(clip)
      action.enabled = true
      action.clampWhenFinished = false
      actions[alias] = action
    }
    return actions
  }

  private applyTint(root: THREE.Object3D, tintColor: number): void {
    const tint = new THREE.Color(tintColor)
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      const cloneMat = (m: THREE.Material) => {
        const c = m.clone() as THREE.MeshStandardMaterial
        if (c.color) c.color.multiply(tint)
        return c
      }
      mesh.material = Array.isArray(mesh.material)
        ? mesh.material.map(cloneMat)
        : cloneMat(mesh.material)
    })
  }

  /**
   * Lazy-loads an expansion monster/prop `.glb` on demand (never during initial boot)
   * and caches the parsed GLTF in memory.
   */
  public preloadExpansionKey(primaryKey: string): Promise<boolean> {
    if (this.expansionCache.has(primaryKey)) {
      return Promise.resolve(this.expansionCache.get(primaryKey) !== null)
    }
    const existing = this.expansionInFlight.get(primaryKey)
    if (existing) {
      return existing.then((v) => v !== null)
    }
    const entry = EXPANSION_MONSTERS[primaryKey] ?? EXPANSION_PROPS[primaryKey]
    if (!entry) return Promise.resolve(false)

    const p = this.loadGLTF(entry.url)
      .then((gltf) => {
        prepareCharScene(gltf.scene)
        const stored: StoredCharGLTF = { scene: gltf.scene, animations: gltf.animations || [] }
        this.expansionCache.set(primaryKey, stored)
        this.expansionInFlight.delete(primaryKey)
        return stored
      })
      .catch((err) => {
        console.warn('Expansion model lazy-load failed', primaryKey, entry.url, err)
        this.expansionCache.set(primaryKey, null)
        this.expansionInFlight.delete(primaryKey)
        return null
      })

    this.expansionInFlight.set(primaryKey, p)
    return p.then((v) => v !== null)
  }

  /**
   * Zero-crash resilient lazy loader for expansion monsters & biome props:
   * - If `primaryKey` is already cached in `expansionCache`, returns it scaled & optionally tinted.
   * - Otherwise triggers background lazy-load (if registered in expansionManifest) and immediately
   *   clones `fallbackKey` (from the built-in 105 `.glb` assets) with `tintColor` + `scaleOverride`.
   */
  public loadModelWithFallback(
    primaryKey: string,
    fallbackKey?: CharAssetKey | PropAssetKey,
    tintColor?: number,
    scaleOverride?: number,
  ): ClonedCharacter | null {
    // 1. Check Sunhaven Town v2 CC0 packs first
    if (primaryKey in TOWN_V2_ASSETS) {
      const v2Key = primaryKey as TownV2AssetKey
      const v2Cached = this.townV2Templates[v2Key]
      if (v2Cached) {
        const root = v2Cached.clone(true)
        root.userData.__isTownV2Native = true
        preparePropScene(root)
        if (scaleOverride !== undefined) root.scale.setScalar(scaleOverride)
        if (tintColor !== undefined) this.applyTint(root, tintColor)
        return { root, animations: [], isFallback: false }
      }
      const meta: TownV2AssetEntry = TOWN_V2_ASSETS[v2Key]
      const resolvedFallback = fallbackKey ?? meta.fallbackKey
      if (resolvedFallback) {
        const propObj = this.cloneAsset(resolvedFallback as PropAssetKey, scaleOverride ?? 1)
        if (propObj) {
          if (tintColor !== undefined) this.applyTint(propObj, tintColor)
          return { root: propObj, animations: [], isFallback: true }
        }
      }
      return null
    }

    const monsterMeta = EXPANSION_MONSTERS[primaryKey]
    const propMeta = EXPANSION_PROPS[primaryKey]
    const cached = this.expansionCache.get(primaryKey)

    if (cached) {
      const root = monsterMeta ? SkeletonUtils.clone(cached.scene) : cached.scene.clone(true)
      root.userData.__rigCacheKey = `exp:${primaryKey}`
      if (monsterMeta) bindChibiRig(root)
      const baseScale = monsterMeta?.autoScale ?? propMeta?.autoScale ?? 1
      root.scale.setScalar(scaleOverride ?? baseScale)
      if (tintColor !== undefined) this.applyTint(root, tintColor)
      return {
        root,
        animations: cached.animations.length ? cached.animations : this.sharedRigAnimations,
        isFallback: false,
        animMap: monsterMeta?.animMap,
      }
    }

    // Trigger non-blocking lazy load if available in expansion manifest
    if (monsterMeta || propMeta) {
      void this.preloadExpansionKey(primaryKey)
    }

    if (!fallbackKey) return null

    // Seamless fallback to built-in character or prop model
    if (fallbackKey in CHAR_URLS) {
      const cloned = this.cloneChar(fallbackKey)
      if (!cloned) return null
      if (scaleOverride !== undefined) cloned.root.scale.setScalar(scaleOverride)
      if (tintColor !== undefined) this.applyTint(cloned.root, tintColor)
      return { ...cloned, isFallback: true }
    }

    const propObj = this.cloneAsset(fallbackKey as PropAssetKey, scaleOverride ?? 1)
    if (!propObj) return null
    if (tintColor !== undefined) this.applyTint(propObj, tintColor)
    return { root: propObj, animations: [], isFallback: true }
  }
}

let sharedAssetLibrary: AssetLibrary | null = null

export function getSharedAssetLibrary(): AssetLibrary {
  if (!sharedAssetLibrary) {
    sharedAssetLibrary = new AssetLibrary()
  }
  return sharedAssetLibrary
}
