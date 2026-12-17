import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import {
  ASSET_URLS,
  CHAR_URLS,
  EXPANSION_MONSTERS,
  EXPANSION_PROPS,
  type CharAssetKey,
  type ExpansionAnimMap,
  type PropAssetKey,
} from './assetManifest'
import type { AnimController } from '@/game/types'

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
        m.side = THREE.FrontSide
      })
    }
  })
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
}

export function retargetClipToRoot(
  clip: THREE.AnimationClip | null,
  targetRoot: THREE.Object3D | null,
): THREE.AnimationClip | null {
  if (!clip || !targetRoot) return null
  try {
    const bySanitized: Record<string, string> = Object.create(null)
    targetRoot.traverse((o) => {
      const key = String(o.name || '').replace(/\./g, '')
      if (key && !bySanitized[key]) bySanitized[key] = o.name
    })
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
  private readonly loader = new GLTFLoader()
  private readonly propTemplates: Partial<Record<PropAssetKey, THREE.Group | null>> = {}
  private readonly charGLTFs: Partial<Record<CharAssetKey, StoredCharGLTF | null>> = {}
  private readonly expansionCache = new Map<string, StoredCharGLTF | null>()
  private readonly expansionInFlight = new Map<string, Promise<StoredCharGLTF | null>>()
  private preloadPromise: Promise<void> | null = null
  public sharedRigAnimations: THREE.AnimationClip[] = []
  public ready = false

  private loadGLTF(url: string): Promise<GLTF> {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject)
    })
  }

  public preloadAll(onProgress?: (text: string) => void): Promise<void> {
    if (this.ready) return Promise.resolve()
    if (this.preloadPromise) return this.preloadPromise

    this.preloadPromise = (async () => {
      const propEntries = Object.entries(ASSET_URLS) as Array<[PropAssetKey, string]>
      let doneProps = 0
      await Promise.all(
        propEntries.map(async ([key, url]) => {
          try {
            const gltf = await this.loadGLTF(url)
            preparePropScene(gltf.scene)
            this.propTemplates[key] = gltf.scene
          } catch (err) {
            console.warn('Prop asset failed', key, url, err)
            this.propTemplates[key] = null
          }
          doneProps += 1
          onProgress?.(`Loading props ${doneProps}/${propEntries.length}…`)
        }),
      )

      const charEntries = Object.entries(CHAR_URLS) as Array<[CharAssetKey, string]>
      let doneChars = 0
      await Promise.all(
        charEntries.map(async ([key, url]) => {
          try {
            const gltf = await this.loadGLTF(url)
            prepareCharScene(gltf.scene)
            this.charGLTFs[key] = { scene: gltf.scene, animations: gltf.animations || [] }
          } catch (err) {
            console.warn('Char asset failed', key, url, err)
            this.charGLTFs[key] = null
          }
          doneChars += 1
          onProgress?.(`Loading KayKit adventurers ${doneChars}/${charEntries.length}…`)
        }),
      )

      this.sharedRigAnimations = [
        ...(this.charGLTFs.rig_general?.animations || []),
        ...(this.charGLTFs.rig_movement?.animations || []),
        ...(this.charGLTFs.animMelee?.animations || []),
        ...(this.charGLTFs.animRanged?.animations || []),
      ]
      this.ready = true
    })()

    return this.preloadPromise
  }

  public cloneAsset = (key: PropAssetKey, scale = 1): THREE.Object3D | null => {
    const src = this.propTemplates[key]
    if (!src) return null
    const clone = src.clone(true)
    clone.scale.setScalar(scale)
    return clone
  }

  public cloneChar = (key: string): ClonedCharacter | null => {
    const data = this.charGLTFs[key as CharAssetKey]
    if (!data) return null
    const root = SkeletonUtils.clone(data.scene)
    prepareCharScene(root)
    return {
      root,
      animations: data.animations.length ? data.animations : this.sharedRigAnimations,
    }
  }

  public cloneWeaponModel = (key: string): THREE.Object3D | null => {
    const data = this.charGLTFs[key as CharAssetKey]
    if (!data) return null
    const root = data.scene.clone(true)
    prepareCharScene(root)
    return root
  }

  public getSharedAnimClips(): Record<string, THREE.AnimationClip | null> {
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
    return {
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
    }
  }

  public bindSharedAnims(
    mixer: THREE.AnimationMixer,
    targetRoot: THREE.Object3D,
  ): Record<string, THREE.AnimationAction> {
    const shared = this.getSharedAnimClips()
    const actions: Record<string, THREE.AnimationAction> = {}
    for (const [alias, clip] of Object.entries(shared)) {
      if (!clip) continue
      const adapted = retargetClipToRoot(clip, targetRoot) || clip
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
    fallbackKey: CharAssetKey | PropAssetKey,
    tintColor?: number,
    scaleOverride?: number,
  ): ClonedCharacter | null {
    const monsterMeta = EXPANSION_MONSTERS[primaryKey]
    const propMeta = EXPANSION_PROPS[primaryKey]
    const cached = this.expansionCache.get(primaryKey)

    if (cached) {
      const root = monsterMeta ? SkeletonUtils.clone(cached.scene) : cached.scene.clone(true)
      prepareCharScene(root)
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
