import * as THREE from 'three'
import { getToonGradient } from './heroRig'
import { markNoPaint } from './toonShading'

/**
 * Hand-built semi-chibi starter knight (~4.3 heads, 1.8u tall, feet on y = 0, facing +Z):
 * short spiky brown hair, blue eyes, cobalt tunic + scarf, steel breastplate / pauldrons /
 * vambraces / knee guards, brown leather strap, belt + pouch, dark trousers, leather boots.
 *
 * It is a plain Object3D joint hierarchy (no external file), animated by keyframe clips
 * named Idle / Run / Attack / Hit / Die that target the joints by name. `handslot.r` and
 * `handslot.l` sit on the hands (weapon convention: slot +Y = along the grip, pointing +Z),
 * `head` and `chest` joints exist for headgear and cloaks. Mesh names deliberately avoid
 * /Body|Arm|Leg|Helmet|Cape/ so the equipment code never re-tints the hand-painted palette.
 */

const C = {
  blue: 0x2f5fb4,
  blueDark: 0x24498c,
  steel: 0xc3ccd8,
  gold: 0xd2a94c,
  leather: 0x7b4a28,
  leatherDark: 0x5a3519,
  trousers: 0x2c2c33,
  hair: 0x8b4a24,
  skin: 0xf4cba3,
  eye: 0x3b8de0,
  ink: 0x2a1c22,
}

const INK_THICKNESS = 0.014 // world units; hull is expanded per-axis from each part's size

const mats = new Map<number, THREE.MeshToonMaterial>()
function toon(color: number): THREE.MeshToonMaterial {
  let m = mats.get(color)
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient() })
    mats.set(color, m)
  }
  return m
}

let inkMat: THREE.MeshBasicMaterial | null = null
function ink(): THREE.MeshBasicMaterial {
  return (inkMat ??= new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide }))
}

function part(
  name: string,
  geo: THREE.BufferGeometry,
  color: number,
  pos: [number, number, number] = [0, 0, 0],
  opts: { scale?: [number, number, number]; rot?: [number, number, number]; outline?: boolean } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, toon(color))
  mesh.name = name
  mesh.position.set(...pos)
  if (opts.scale) mesh.scale.set(...opts.scale)
  if (opts.rot) mesh.rotation.set(...opts.rot)
  mesh.castShadow = true
  mesh.receiveShadow = true
  if (opts.outline !== false) {
    // Inverted hull: same geometry, BackSide, grown by a constant world thickness on every axis
    geo.computeBoundingBox()
    const size = geo.boundingBox!.getSize(new THREE.Vector3())
    const grow = (n: number, s: number) => 1 + (INK_THICKNESS * 2) / Math.max(1e-3, n * Math.abs(s))
    const sc = opts.scale ?? [1, 1, 1]
    const hull = new THREE.Mesh(geo, ink())
    hull.name = 'InkHull'
    hull.scale.set(grow(size.x, sc[0]), grow(size.y, sc[1]), grow(size.z, sc[2]))
    const c = geo.boundingBox!.getCenter(new THREE.Vector3())
    hull.position.set(c.x * (1 - hull.scale.x), c.y * (1 - hull.scale.y), c.z * (1 - hull.scale.z))
    hull.userData.__inkHull = true
    mesh.add(hull)
  }
  return mesh
}

function joint(name: string, parent: THREE.Object3D, pos: [number, number, number]): THREE.Object3D {
  const j = new THREE.Object3D()
  j.name = name
  j.position.set(...pos)
  parent.add(j)
  return j
}

const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 12)
const sph = (r: number) => new THREE.SphereGeometry(r, 16, 12)
const cyl = (rt: number, rb: number, h: number, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg)
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)

// ---------------------------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------------------------

const PELVIS_Y = 0.79
export const KNIGHT_JOINTS = [
  'pelvis', 'spine', 'chest', 'head',
  'shoulderL', 'elbowL', 'shoulderR', 'elbowR',
  'hipL', 'kneeL', 'hipR', 'kneeR',
] as const
type JointName = (typeof KNIGHT_JOINTS)[number]
type V3 = [number, number, number]

/** A-pose rest rotations (arms ~25 deg out, slight elbow bend). */
const REST: Record<JointName, V3> = {
  pelvis: [0, 0, 0],
  spine: [0, 0, 0],
  chest: [0, 0, 0],
  head: [0, 0, 0],
  shoulderL: [0, 0, 0.42],
  elbowL: [-0.18, 0, 0],
  shoulderR: [0, 0, -0.42],
  elbowR: [-0.18, 0, 0],
  hipL: [0, 0, 0.04],
  kneeL: [0, 0, 0],
  hipR: [0, 0, -0.04],
  kneeR: [0, 0, 0],
}

function buildBody(root: THREE.Group): void {
  const pelvis = joint('pelvis', root, [0, PELVIS_Y, 0])
  const spine = joint('spine', pelvis, [0, 0, 0])
  const chest = joint('chest', spine, [0, 0.3, 0])
  const head = joint('head', chest, [0, 0.43, 0.01])

  // --- torso ---
  spine.add(part('tunic', cyl(0.205, 0.235, 0.46), C.blue, [0, 0.17, 0], { scale: [1, 1, 0.82] }))
  spine.add(part('tunicSkirt', cyl(0.235, 0.3, 0.22, 16), C.blue, [0, -0.07, 0], { scale: [1, 1, 0.85] }))
  spine.add(part('tunicTrim', cyl(0.3, 0.305, 0.03, 16), C.gold, [0, -0.17, 0], { scale: [1, 1, 0.85], outline: false }))
  spine.add(part('belt', cyl(0.24, 0.24, 0.07, 16), C.leather, [0, 0.04, 0], { scale: [1, 1, 0.84] }))
  spine.add(part('buckle', box(0.09, 0.07, 0.03), C.gold, [0, 0.04, 0.208]))
  spine.add(part('pouch', box(0.1, 0.12, 0.07), C.leatherDark, [0.25, -0.03, 0.04]))

  chest.add(part('breastplate', cyl(0.215, 0.195, 0.3, 16), C.steel, [0, 0.05, 0.015], { scale: [1, 1, 0.86] }))
  chest.add(part('plateTrim', cyl(0.222, 0.2, 0.025, 16), C.gold, [0, -0.1, 0.015], { scale: [1, 1, 0.86], outline: false }))
  chest.add(part('strap', box(0.07, 0.4, 0.02), C.leather, [0, 0.05, 0.19], { rot: [0.05, 0, 0.62] }))
  chest.add(part('scarf', cyl(0.12, 0.165, 0.1), C.blueDark, [0, 0.27, 0]))
  chest.add(part('neck', cyl(0.07, 0.08, 0.1), C.skin, [0, 0.27, 0], { outline: false }))

  // --- head (origin = head centre so headgear attaches cleanly) ---
  head.add(part('face', sph(0.215), C.skin, [0, 0, 0], { scale: [1, 0.96, 0.96] }))
  head.add(part('hairCap', new THREE.SphereGeometry(0.228, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), C.hair, [0, 0.03, -0.015], { rot: [-0.18, 0, 0] }))
  head.add(part('hairBack', sph(0.2), C.hair, [0, -0.01, -0.08]))
  const spikes: Array<[V3, V3, number, number]> = [
    [[0, 0.22, 0.02], [-0.1, 0, 0], 0.09, 0.2],
    [[0.09, 0.2, 0.0], [-0.05, 0, -0.55], 0.075, 0.18],
    [[-0.09, 0.2, 0.0], [-0.05, 0, 0.55], 0.075, 0.18],
    [[0.17, 0.12, -0.02], [0, 0, -1.0], 0.07, 0.15],
    [[-0.17, 0.12, -0.02], [0, 0, 1.0], 0.07, 0.15],
    [[0, 0.19, -0.1], [-0.7, 0, 0], 0.08, 0.17],
    [[0.08, 0.1, 0.17], [1.15, 0, -0.25], 0.055, 0.15],
    [[-0.03, 0.12, 0.18], [1.1, 0, 0.1], 0.05, 0.14],
    [[-0.12, 0.09, 0.15], [1.05, 0, 0.4], 0.05, 0.13],
  ]
  for (const [p, r, rad, h] of spikes) head.add(part('hairSpike', new THREE.ConeGeometry(rad, h, 8), C.hair, p, { rot: r }))
  for (const sx of [-1, 1]) {
    head.add(part('eyeWhite', sph(0.04), 0xffffff, [sx * 0.08, -0.01, 0.185], { scale: [1, 1.15, 0.4], outline: false }))
    head.add(part('eye', sph(0.03), C.eye, [sx * 0.08, -0.012, 0.2], { scale: [1, 1.2, 0.35], outline: false }))
    head.add(part('eyePupil', sph(0.014), 0x14213a, [sx * 0.08, -0.012, 0.208], { scale: [1, 1.2, 0.3], outline: false }))
    head.add(part('ear', sph(0.035), C.skin, [sx * 0.21, -0.02, 0], { scale: [0.6, 1, 0.8], outline: false }))
  }

  // --- arms (L = +x, R = -x) ---
  for (const [side, sx] of [['L', 1], ['R', -1]] as const) {
    const shoulder = joint(`shoulder${side}`, chest, [sx * 0.29, 0.15, 0])
    shoulder.add(part('pauldron', new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), C.steel, [sx * 0.015, 0.02, 0], { scale: [1.05, 0.9, 1] }))
    shoulder.add(part('pauldronTrim', new THREE.TorusGeometry(0.128, 0.011, 6, 20), C.gold, [sx * 0.015, -0.035, 0], { rot: [Math.PI / 2, 0, 0], outline: false }))
    shoulder.add(part('sleeveUp', cap(0.065, 0.17), C.blue, [0, -0.15, 0]))
    const elbow = joint(`elbow${side}`, shoulder, [0, -0.3, 0])
    elbow.add(part('sleeveLow', cap(0.058, 0.13), C.blue, [0, -0.12, 0]))
    elbow.add(part('vambrace', cyl(0.07, 0.062, 0.16, 10), C.steel, [0, -0.13, 0]))
    elbow.add(part('cuff', cyl(0.066, 0.066, 0.05, 10), C.leather, [0, -0.225, 0]))
    const hand = joint(`hand${side}`, elbow, [0, -0.3, 0])
    hand.add(part('glove', sph(0.068), C.leatherDark, [0, 0.01, 0.005], { scale: [0.95, 1.15, 1] }))
    const slot = new THREE.Object3D()
    slot.name = `handslot.${side.toLowerCase()}`
    // Weapon convention (equipmentVisuals): +Y = forward along the grip, +X = down (right hand) /
    // up (left hand), +Z = outward. Build that frame in rig-root space, then cancel the rest-pose
    // rotation of the shoulder/elbow chain so it holds when the arms are in the A-pose.
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, sx, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(sx, 0, 0),
    )
    const want = new THREE.Quaternion().setFromRotationMatrix(basis)
    const sh = REST[`shoulder${side}`]
    const el = REST[`elbow${side}`]
    const chain = new THREE.Quaternion()
      .setFromEuler(new THREE.Euler(sh[0], sh[1], sh[2], 'XYZ'))
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(el[0], el[1], el[2], 'XYZ')))
    slot.quaternion.copy(chain.invert().multiply(want))
    slot.position.set(0, -0.035, 0.0)
    hand.add(slot)
  }

  // --- legs ---
  for (const [side, sx] of [['L', 1], ['R', -1]] as const) {
    const hip = joint(`hip${side}`, pelvis, [sx * 0.115, -0.05, 0])
    hip.add(part('trouserUp', cap(0.088, 0.2), C.trousers, [0, -0.17, 0]))
    const knee = joint(`knee${side}`, hip, [0, -0.35, 0])
    knee.add(part('trouserLow', cap(0.078, 0.18), C.trousers, [0, -0.16, 0]))
    knee.add(part('kneePad', new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), C.steel, [0, -0.02, 0.06], { rot: [Math.PI / 2 + 0.2, 0, 0], scale: [1, 0.8, 1] }))
    knee.add(part('greave', cyl(0.085, 0.075, 0.2, 10), C.steel, [0, -0.2, 0.012]))
    knee.add(part('bootCuff', cyl(0.1, 0.092, 0.07, 12), C.leather, [0, -0.27, 0]))
    const foot = joint(`foot${side}`, knee, [0, -0.34, 0])
    foot.add(part('bootShaft', cyl(0.085, 0.09, 0.12, 12), C.leather, [0, 0.03, 0]))
    foot.add(part('bootFoot', box(0.15, 0.1, 0.27), C.leather, [0, -0.02, 0.06], { scale: [1, 1, 1] }))
    foot.add(part('bootToe', sph(0.075), C.leather, [0, -0.02, 0.185], { scale: [1, 0.72, 0.9] }))
  }
}

// ---------------------------------------------------------------------------------------------
// Animation clips (Idle / Run / Attack / Hit / Die) driving the joints by name
// ---------------------------------------------------------------------------------------------

type Spec = Partial<Record<JointName, V3[] | V3>>

function makeClip(name: string, duration: number, times: number[], spec: Spec, pelvisPos: V3[]): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = []
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  for (const j of KNIGHT_JOINTS) {
    const s = spec[j]
    const frames: V3[] = !s ? times.map(() => REST[j]) : Array.isArray(s[0]) ? (s as V3[]) : times.map(() => s as V3)
    const values: number[] = []
    for (const f of frames) {
      e.set(f[0], f[1], f[2], 'XYZ')
      q.setFromEuler(e)
      values.push(q.x, q.y, q.z, q.w)
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${j}.quaternion`, times, values))
  }
  tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, pelvisPos.flat()))
  return new THREE.AnimationClip(name, duration, tracks)
}

function buildClips(): THREE.AnimationClip[] {
  const P = PELVIS_Y
  const [rL, rR] = [REST.shoulderL, REST.shoulderR]

  // Idle: gentle breathing bob, arms sway a touch
  const idle = makeClip('Idle', 2, [0, 1, 2], {
    chest: [[0, 0, 0], [0.035, 0, 0], [0, 0, 0]],
    head: [[0, 0, 0], [-0.03, 0.04, 0], [0, 0, 0]],
    shoulderL: [rL, [0, 0, 0.46], rL],
    shoulderR: [rR, [0, 0, -0.46], rR],
    elbowL: [[-0.18, 0, 0], [-0.24, 0, 0], [-0.18, 0, 0]],
    elbowR: [[-0.18, 0, 0], [-0.24, 0, 0], [-0.18, 0, 0]],
  }, [[0, P, 0], [0, P - 0.012, 0], [0, P, 0]])

  // Run: forward lean, alternating stride, bent elbows, double bounce per cycle
  const t = [0, 0.16, 0.32, 0.48, 0.64]
  const thighA = [-0.85, 0, 0.8, 0, -0.85]
  const thighB = [0.8, 0, -0.85, 0, 0.8]
  const shinA = [0.2, 0.1, 0.9, 1.4, 0.2]
  const shinB = [0.9, 1.4, 0.2, 0.1, 0.9]
  const armA = [0.75, 0, -0.75, 0, 0.75]
  const armB = [-0.75, 0, 0.75, 0, -0.75]
  const run = makeClip('Run', 0.64, t, {
    spine: t.map(() => [0.2, 0, 0] as V3),
    chest: [[0, 0.12, 0], [0, 0, 0], [0, -0.12, 0], [0, 0, 0], [0, 0.12, 0]],
    head: t.map(() => [-0.12, 0, 0] as V3),
    hipL: thighA.map((x) => [x, 0, 0.04] as V3),
    hipR: thighB.map((x) => [x, 0, -0.04] as V3),
    kneeL: shinA.map((x) => [x, 0, 0] as V3),
    kneeR: shinB.map((x) => [x, 0, 0] as V3),
    shoulderL: armA.map((x) => [x, 0, 0.22] as V3),
    shoulderR: armB.map((x) => [x, 0, -0.22] as V3),
    elbowL: t.map(() => [-1.15, 0, 0] as V3),
    elbowR: t.map(() => [-1.15, 0, 0] as V3),
  }, [[0, P - 0.05, 0], [0, P, 0], [0, P - 0.05, 0], [0, P, 0], [0, P - 0.05, 0]])

  // Attack: right-handed overhead windup, diagonal slash, lunge, recover
  const at = [0, 0.16, 0.3, 0.45, 0.6]
  const attack = makeClip('Attack', 0.6, at, {
    spine: [[0, 0, 0], [-0.05, 0.45, 0], [0.12, -0.5, 0], [0.08, -0.2, 0], [0, 0, 0]],
    chest: [[0, 0, 0], [-0.12, 0.2, 0], [0.22, -0.3, 0], [0.1, -0.1, 0], [0, 0, 0]],
    head: [[0, 0, 0], [0.05, -0.2, 0], [0.1, 0.25, 0], [0, 0.08, 0], [0, 0, 0]],
    shoulderR: [[-0.1, 0, -0.42], [-2.7, 0.3, -0.35], [-1.0, -0.2, -0.3], [-0.5, 0, -0.35], [-0.1, 0, -0.42]],
    elbowR: [[-0.18, 0, 0], [-1.2, 0, 0], [-0.25, 0, 0], [-0.3, 0, 0], [-0.18, 0, 0]],
    shoulderL: [[0, 0, 0.42], [0.4, 0, 0.5], [0.5, 0, 0.7], [0.3, 0, 0.5], [0, 0, 0.42]],
    hipL: [[0, 0, 0.04], [0.25, 0, 0.04], [-0.6, 0, 0.04], [-0.35, 0, 0.04], [0, 0, 0.04]],
    kneeL: [[0, 0, 0], [0.3, 0, 0], [0.5, 0, 0], [0.3, 0, 0], [0, 0, 0]],
    hipR: [[0, 0, -0.04], [-0.2, 0, -0.04], [0.45, 0, -0.04], [0.25, 0, -0.04], [0, 0, -0.04]],
    kneeR: [[0, 0, 0], [0.35, 0, 0], [0.55, 0, 0], [0.3, 0, 0], [0, 0, 0]],
  }, [[0, P, 0], [0, P, -0.06], [0, P - 0.06, 0.2], [0, P - 0.04, 0.12], [0, P, 0]])

  // Hit: recoil backwards
  const ht = [0, 0.1, 0.4]
  const hit = makeClip('Hit', 0.4, ht, {
    spine: [[0, 0, 0], [-0.3, 0, 0.08], [0, 0, 0]],
    chest: [[0, 0, 0], [-0.15, 0, 0], [0, 0, 0]],
    head: [[0, 0, 0], [-0.35, 0, 0.1], [0, 0, 0]],
    shoulderL: [rL, [0.3, 0, 0.8], rL],
    shoulderR: [rR, [0.3, 0, -0.8], rR],
    hipL: [[0, 0, 0.04], [0.25, 0, 0.04], [0, 0, 0.04]],
    hipR: [[0, 0, -0.04], [-0.3, 0, -0.04], [0, 0, -0.04]],
  }, [[0, P, 0], [0, P - 0.03, -0.12], [0, P, 0]])

  // Die: stagger, then fall flat on the back (pelvis -90 deg about X puts feet on +Z, face up)
  const dt = [0, 0.25, 0.7, 1.1]
  const die = makeClip('Die', 1.1, dt, {
    pelvis: [[0, 0, 0], [-0.25, 0, 0], [-1.35, 0, 0.1], [-Math.PI / 2, 0, 0]],
    spine: [[0, 0, 0], [-0.2, 0, 0], [0, 0, 0], [0, 0, 0]],
    head: [[0, 0, 0], [-0.3, 0, 0], [-0.1, 0, 0.1], [0.15, 0, 0.12]],
    shoulderL: [rL, [0.3, 0, 0.8], [-0.2, 0, 1.0], [-0.1, 0, 1.15]],
    shoulderR: [rR, [0.3, 0, -0.8], [-0.2, 0, -1.0], [-0.1, 0, -1.15]],
    elbowL: [[-0.18, 0, 0], [-0.6, 0, 0], [-0.3, 0, 0], [-0.2, 0, 0]],
    elbowR: [[-0.18, 0, 0], [-0.6, 0, 0], [-0.3, 0, 0], [-0.2, 0, 0]],
    hipL: [[0, 0, 0.04], [0.2, 0, 0.1], [0.05, 0, 0.2], [0, 0, 0.18]],
    hipR: [[0, 0, -0.04], [-0.1, 0, -0.1], [0.05, 0, -0.2], [0, 0, -0.14]],
    kneeL: [[0, 0, 0], [0.5, 0, 0], [0.25, 0, 0], [0.15, 0, 0]],
    kneeR: [[0, 0, 0], [0.7, 0, 0], [0.3, 0, 0], [0.1, 0, 0]],
  }, [[0, P, 0], [0, P - 0.05, -0.15], [0, 0.4, -0.35], [0, 0.19, -0.4]])

  return [idle, run, attack, hit, die]
}

/** Builds the template knight (~1.8u tall, feet on y=0 at rest). Cloned per player. */
export function buildProceduralKnight(): THREE.Group {
  const root = new THREE.Group()
  root.name = 'ProceduralKnight'
  buildBody(root)
  markNoPaint(root)
  root.userData.__hero = true
  root.userData.__heroClips = buildClips()
  return root
}
