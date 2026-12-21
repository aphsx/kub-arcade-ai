import * as THREE from 'three'

/**
 * Semi-chibi proportions + ink hull for the KayKit "Rig_Medium" characters.
 *
 * The stock KayKit adventurers are ~2.5 heads tall. The target look is a JRPG/MMO
 * semi-chibi of ~3.5 heads: a slightly smaller head, longer legs and torso, a touch
 * longer arms. We get there at pose time, without touching the .glb files:
 *
 * - the head bone is scaled down (helmet/hair meshes follow it),
 * - limb and spine joints are pushed further from their parents, which stretches the
 *   skinned geometry between joints (longer thighs, shins, torso, forearms),
 * - the hips are lifted by however far the stretch pushed the lowest foot down this frame,
 *   measured in world space, so feet stay planted when standing and nothing floats when
 *   the legs are horizontal (death, knock-down, sitting).
 *
 * The animation mixer rewrites bone transforms every frame, so `applyChibiPose` runs right
 * after each mixer update. It remembers the value it wrote last, so a bone the mixer did
 * not touch this frame is never stretched twice.
 *
 * Rigs that don't have the KayKit bone names (Quaternius monsters, expansion creatures)
 * are left as they are.
 */

const HEAD_SCALE = 0.74
const LIMB_STRETCH: Record<string, number> = {
  'lowerleg.l': 1.42,
  'lowerleg.r': 1.42,
  'foot.l': 1.42,
  'foot.r': 1.42,
  chest: 1.16,
  spine: 1.12,
  'lowerarm.l': 1.12,
  'lowerarm.r': 1.12,
  'wrist.l': 1.12,
  'wrist.r': 1.12,
}
const REQUIRED_BONES = ['head', 'hips', 'chest', 'lowerleg.l', 'foot.l']


interface ChibiBoneRef {
  bone: THREE.Object3D
  stretch: number
  lastOut: THREE.Vector3 | null
}

interface ChibiRigData {
  head: THREE.Object3D
  headLast: THREE.Vector3 | null
  hips: THREE.Object3D
  hipsLast: THREE.Vector3 | null
  /** lift added to the hips last time, in the hips' parent space */
  lastLift: THREE.Vector3 | null
  /** lowest points of the leg chains (toes, falling back to feet) */
  feet: THREE.Object3D[]
  bones: ChibiBoneRef[]
}

const _tmpWorld = new THREE.Vector3()
const _tmpA = new THREE.Vector3()
const _tmpB = new THREE.Vector3()

function lowestFootY(feet: THREE.Object3D[]): number {
  let minY = Infinity
  for (const f of feet) {
    f.getWorldPosition(_tmpWorld)
    if (_tmpWorld.y < minY) minY = _tmpWorld.y
  }
  return minY
}

const RIG_KEY = '__chibiRig'

function findBones(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>()
  root.traverse((o) => {
    if (!o.name) return
    // GLTFLoader sanitises dots out of node names in some paths ("lowerlegl")
    const name = o.name
    if (!map.has(name)) map.set(name, o)
    const dotless = name.replace(/\./g, '')
    if (!map.has(dotless)) map.set(dotless, o)
  })
  return map
}

function getBone(map: Map<string, THREE.Object3D>, name: string): THREE.Object3D | undefined {
  return map.get(name) ?? map.get(name.replace(/\./g, ''))
}

/**
 * One-time prep of a loaded character GLTF scene (the template that gets cloned):
 * marks it prepared (ink outlines were removed on 2026-12-22; kept as the single prep hook).
 */
export function prepareStylizedCharacterTemplate(scene: THREE.Object3D, _opts: { inkHull?: boolean } = {}): void {
  if (scene.userData.__stylizedTemplate) return
  scene.userData.__stylizedTemplate = true
}

/** Binds semi-chibi proportions to a freshly cloned character (KayKit Rig_Medium only). */
export function bindChibiRig(root: THREE.Object3D): void {
  if (root.userData[RIG_KEY]) return

  const map = findBones(root)
  if (!REQUIRED_BONES.every((n) => getBone(map, n))) return

  const bones: ChibiBoneRef[] = []
  for (const [name, stretch] of Object.entries(LIMB_STRETCH)) {
    const bone = getBone(map, name)
    if (bone) bones.push({ bone, stretch, lastOut: null })
  }

  const feet: THREE.Object3D[] = []
  for (const side of ['l', 'r']) {
    const tip = getBone(map, `toes.${side}`) ?? getBone(map, `foot.${side}`)
    if (tip) feet.push(tip)
  }

  const data: ChibiRigData = {
    head: getBone(map, 'head')!,
    headLast: null,
    hips: getBone(map, 'hips')!,
    hipsLast: null,
    lastLift: null,
    feet,
    bones,
  }
  root.userData[RIG_KEY] = data
  applyChibiPose(root)
}

/** Re-applies semi-chibi proportions after the mixer has written this frame's pose. */
export function applyChibiPose(root: THREE.Object3D | null | undefined): void {
  const data = root?.userData?.[RIG_KEY] as ChibiRigData | undefined
  if (!data) return

  const hp = data.hips.position
  const hipsRewritten = !(data.hipsLast && hp.equals(data.hipsLast))
  let limbsRewritten = false
  for (const ref of data.bones) {
    if (!(ref.lastOut && ref.bone.position.equals(ref.lastOut))) {
      limbsRewritten = true
      break
    }
  }

  if (hipsRewritten || limbsRewritten) {
    // Bring every bone back to the mixer's pose (undo last frame's edit where the mixer
    // didn't overwrite it), so the measurement below starts from the true animated pose.
    for (const ref of data.bones) {
      if (ref.lastOut && ref.bone.position.equals(ref.lastOut)) ref.bone.position.divideScalar(ref.stretch)
    }
    if (!hipsRewritten && data.lastLift) hp.sub(data.lastLift)

    const hipsParent = data.hips.parent
    if (data.feet.length && hipsParent) data.hips.updateMatrixWorld(true)
    const before = data.feet.length ? lowestFootY(data.feet) : 0

    for (const ref of data.bones) {
      ref.bone.position.multiplyScalar(ref.stretch)
      ref.lastOut = (ref.lastOut ?? new THREE.Vector3()).copy(ref.bone.position)
    }

    // Lift the hips by how far the stretch pushed the lowest foot down (in world space).
    // Upright legs: lift = leg extension. Horizontal legs (death pose): lift ~ 0.
    const lift = (data.lastLift ?? new THREE.Vector3()).set(0, 0, 0)
    if (data.feet.length && hipsParent) {
      data.hips.updateMatrixWorld(true)
      const drop = Math.max(0, before - lowestFootY(data.feet))
      if (drop > 0) {
        data.hips.getWorldPosition(_tmpA)
        _tmpB.copy(_tmpA)
        _tmpB.y += drop
        hipsParent.worldToLocal(_tmpA)
        hipsParent.worldToLocal(_tmpB)
        lift.copy(_tmpB).sub(_tmpA)
        hp.add(lift)
      }
    }
    data.lastLift = lift
    data.hipsLast = (data.hipsLast ?? new THREE.Vector3()).copy(hp)
  }

  const hs = data.head.scale
  if (!(data.headLast && hs.equals(data.headLast))) {
    hs.multiplyScalar(HEAD_SCALE)
    data.headLast = (data.headLast ?? new THREE.Vector3()).copy(hs)
  }
}

/** `mixer.update(dt)` followed by the semi-chibi pose pass for that mixer's root. */
export function updateStylizedMixer(mixer: THREE.AnimationMixer | null | undefined, dt: number): void {
  if (!mixer) return
  mixer.update(dt)
  applyChibiPose(mixer.getRoot() as THREE.Object3D)
}
