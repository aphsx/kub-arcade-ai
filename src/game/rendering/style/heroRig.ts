import * as THREE from 'three'
import { markNoPaint } from './toonShading'
import { addInkHulls } from './chibiRig'

/**
 * Drop-in external hero model (e.g. `public/models/characters/knight.glb`, any humanoid rig:
 * Mixamo `mixamorigRightHand`, `RightHand`, `hand.R`, ...). Everything is discovered by name
 * at load time, so no bone names are hard-coded to one file.
 *
 * Pipeline (run once on the loaded GLTF scene, which is then cloned per player):
 *  1. normalize height to HERO_HEIGHT and put the feet on y = 0
 *  2. swap materials to MeshToonMaterial (albedo kept, 3-step NearestFilter gradient)
 *  3. ink hull (BackSide) on the character skinned meshes only
 *  4. expose `handslot.r` / `handslot.l` sockets on the hand bones (the weapon code's convention)
 */

export const HERO_HEIGHT = 1.8
/** glTF is +Z forward; set to Math.PI if a model is authored facing -Z. */
export const HERO_FACING_YAW = 0

/** Engine alias -> candidate clip names (case-insensitive, first match wins). */
const HERO_CLIP_ALIASES: Record<string, string[]> = {
  idle: ['idle'],
  walk: ['walk', 'run'],
  sprint: ['run', 'sprint', 'walk'],
  hit: ['hit', 'hurt', 'damage'],
  death: ['die', 'death', 'dead'],
  melee: ['attack', 'slash', 'melee'],
}
/** Aliases the engine asks for that this rig has no dedicated clip for. */
const HERO_ALIAS_FALLBACK: Record<string, string> = {
  idle_bow: 'idle',
  idle_2h: 'idle',
  dash: 'sprint',
  dodge_back: 'sprint',
  jump_leap: 'sprint',
  aim: 'idle',
  interact: 'idle',
  cast_raise: 'idle',
  shoot_bow: 'melee',
  shoot_magic: 'melee',
  shoot: 'melee',
  cast_shoot: 'melee',
  melee_blade: 'melee',
  melee_stab: 'melee',
  melee_axe: 'melee',
  melee_unarmed: 'melee',
  spin: 'melee',
  block_bash: 'melee',
}

let gradientMap: THREE.DataTexture | null = null
export function getToonGradient(): THREE.DataTexture {
  if (gradientMap) return gradientMap
  // 3 bands: shadow / mid / lit. Single-channel red texture, NearestFilter = hard cel steps.
  const data = new Uint8Array([70, 160, 255])
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  gradientMap = tex
  return tex
}

function toToon(src: THREE.Material): THREE.Material {
  const s = src as THREE.MeshStandardMaterial
  const toon = new THREE.MeshToonMaterial({
    name: s.name,
    color: s.color ? s.color.clone() : new THREE.Color(0xffffff),
    map: s.map ?? null,
    emissive: s.emissive ? s.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: s.emissiveMap ?? null,
    emissiveIntensity: s.emissiveIntensity ?? 1,
    normalMap: s.normalMap ?? null,
    alphaMap: s.alphaMap ?? null,
    transparent: s.transparent,
    opacity: s.opacity,
    alphaTest: s.alphaTest,
    side: s.side === THREE.BackSide ? THREE.BackSide : THREE.FrontSide,
    gradientMap: getToonGradient(),
  })
  if (toon.map) toon.map.colorSpace = THREE.SRGBColorSpace
  if (toon.emissiveMap) toon.emissiveMap.colorSpace = THREE.SRGBColorSpace
  return toon
}

function toonify(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false // skinned bounds are bind-pose; animated limbs would pop
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(toToon) : toToon(mesh.material)
  })
}

const FINGER_RE = /thumb|index|middle|ring|pinky|finger/i

/** Finds the wrist/hand bone for a side. Returns null when the rig has no recognisable hand. */
export function findHandBone(root: THREE.Object3D, side: 'r' | 'l'): THREE.Object3D | null {
  const word = side === 'r' ? 'right' : 'left'
  let best: THREE.Object3D | null = null
  let bestScore = 0
  root.traverse((o) => {
    if (!o.name || (o as THREE.Mesh).isMesh || FINGER_RE.test(o.name)) return
    const n = o.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    let score = 0
    if (n.includes(`${word}hand`) || n.includes(`hand${word}`)) score = 3
    else if (new RegExp(`hand${side}$`).test(n) || new RegExp(`${side}hand$`).test(n)) score = 2
    else if (n.includes(`${word}wrist`) || n.includes(`wrist${word}`)) score = 1
    if (score > bestScore) {
      best = o
      bestScore = score
    }
  })
  return best
}

function addSocket(model: THREE.Object3D, side: 'r' | 'l'): void {
  const hand = findHandBone(model, side)
  if (!hand) return
  const slot = new THREE.Object3D()
  slot.name = `handslot.${side}`
  // Cancel the bone's accumulated scale (cm-authored rigs + our height-fit pivot) so weapons
  // keep their own world size, then apply a small grip offset into the palm.
  model.updateMatrixWorld(true)
  const ws = new THREE.Vector3()
  hand.getWorldScale(ws)
  const rootScale = new THREE.Vector3()
  model.getWorldScale(rootScale)
  const k = ws.x > 1e-6 ? rootScale.x / ws.x : 1
  slot.scale.setScalar(k)
  const palm = 0.06 / Math.max(1e-6, ws.x / Math.max(1e-6, rootScale.x))
  slot.position.set(0, palm, 0)
  hand.add(slot)
}

/** One-time prep of a loaded hero GLTF scene. Returns a wrapper that is cloned per player. */
export function prepareHeroTemplate(scene: THREE.Group, clips: THREE.AnimationClip[]): THREE.Group {
  const wrapper = new THREE.Group()
  wrapper.name = 'HeroRoot'
  wrapper.add(scene)

  toonify(scene)
  markNoPaint(scene)

  // Bind-pose bounds of the skinned meshes -> scale + lift
  wrapper.updateMatrixWorld(true)
  const box = new THREE.Box3()
  scene.traverse((o) => {
    const sm = o as THREE.SkinnedMesh
    if (!sm.isMesh) return
    const b = new THREE.Box3()
    if (sm.isSkinnedMesh) {
      sm.skeleton.update()
      b.copy(sm.geometry.boundingBox ?? (sm.geometry.computeBoundingBox(), sm.geometry.boundingBox!))
      b.applyMatrix4(sm.matrixWorld)
    } else {
      b.setFromObject(sm)
    }
    box.union(b)
  })
  const size = box.getSize(new THREE.Vector3())
  if (!box.isEmpty() && size.y > 1e-4) {
    const s = HERO_HEIGHT / size.y
    scene.scale.multiplyScalar(s)
    scene.position.multiplyScalar(s)
    scene.position.y -= box.min.y * s
    scene.position.x -= ((box.min.x + box.max.x) / 2) * s
    scene.position.z -= ((box.min.z + box.max.z) / 2) * s
  }
  wrapper.rotation.y = HERO_FACING_YAW
  wrapper.updateMatrixWorld(true)

  addInkHulls(wrapper)
  addSocket(wrapper, 'r')
  addSocket(wrapper, 'l')

  wrapper.userData.__hero = true
  wrapper.userData.__heroClips = clips
  wrapper.userData.__stylizedTemplate = true
  return wrapper
}

/** Resolves engine aliases (`idle`, `sprint`, `death`, ...) to this hero's own clips. */
export function resolveHeroClips(clips: THREE.AnimationClip[]): Record<string, THREE.AnimationClip> {
  const byLower = new Map<string, THREE.AnimationClip>()
  for (const c of clips) {
    byLower.set(c.name.toLowerCase(), c)
    const short = c.name.split('|').pop()?.trim().toLowerCase()
    if (short && !byLower.has(short)) byLower.set(short, c)
  }
  const out: Record<string, THREE.AnimationClip> = {}
  for (const [alias, names] of Object.entries(HERO_CLIP_ALIASES)) {
    for (const n of names) {
      const hit = byLower.get(n)
      if (hit) {
        out[alias] = hit
        break
      }
    }
  }
  for (const [alias, target] of Object.entries(HERO_ALIAS_FALLBACK)) {
    if (!out[alias] && out[target]) out[alias] = out[target]
  }
  return out
}

/** Collects bone and clip names for the load-time console report. */
export function describeHero(scene: THREE.Object3D, clips: THREE.AnimationClip[]): string {
  const bones: string[] = []
  scene.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.push(o.name)
  })
  return `[hero] bones(${bones.length}): ${bones.join(', ')}\n[hero] clips(${clips.length}): ${clips.map((c) => c.name).join(', ')}`
}

/**
 * Keeps the feet from sinking below the ground after the mixer wrote this frame's pose
 * (death/knock-down clips with a low hips track). Only ever lifts, so jumps are untouched.
 */
const _p = new THREE.Vector3()
export function groundHero(root: THREE.Object3D | null | undefined): void {
  const d = root?.userData?.__heroFeet as THREE.Object3D[] | undefined
  const inner = root?.children[0]
  if (!root || !inner || !d?.length) return
  // Measure from the fitted rest height each frame so a lift never outlives the clip that needed it.
  const base = (inner.userData.__baseY ??= inner.position.y) as number
  inner.position.y = base
  root.updateMatrixWorld(true)
  let minY = Infinity
  for (const f of d) {
    f.getWorldPosition(_p)
    root.worldToLocal(_p)
    if (_p.y < minY) minY = _p.y
  }
  if (minY < -0.01) {
    inner.position.y = base - minY
    inner.updateMatrixWorld(true)
  }
}
