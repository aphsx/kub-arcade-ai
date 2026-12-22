#!/usr/bin/env node
/**
 * Builds the in-game Knight from the source rig (65 Mixamo-named bones):
 * one palette material, one mesh, game scale, `handslot.r` / `handslot.l` grips, Walk/Run clips generated so the planted foot
 * moves at exactly the speed the engine plays them at (no foot sliding), and keyframed
 * attack / skill / hit / death clips. Idle and Wave come from the source file.
 *
 *   node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Knight_vN.glb
 *
 * With a third argument the same rig and clips carry another body modelled on this skeleton
 * (see scripts/blender/build_warrior.py):
 *
 *   node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Warrior_vN.glb scripts/assets/riftborn-warrior-mesh.glb
 *
 * `--clips` instead of a body writes only the weapon stances of riftborn-weapon-clips.mjs, which every
 * hero on this rig shares:
 *
 *   node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Weapon_Clips_vN.glb --clips
 *
 * `--gaits` writes how each hero walks, runs, strafes and dashes (riftborn-gaits.mjs), plus the arms
 * every weapon is carried with while moving:
 *
 *   node scripts/build-riftborn-knight.mjs scripts/assets/riftborn-knight-source.glb public/models/riftborn/Hero_Gaits_vN.glb --gaits
 *
 * /models is cached as immutable, so bump the file name on every rebuild.
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import * as F from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import * as THREE from 'three'
import { DASHES, GAIT_DIRS, HERO_GAITS } from './riftborn-gaits.mjs'
import { gaitArms, weaponClips, weaponGaits } from './riftborn-weapon-clips.mjs'

const [src, out, third] = process.argv.slice(2)
const CLIPS_ONLY = third === '--clips'
const GAITS_ONLY = third === '--gaits'
const bodySrc = CLIPS_ONLY || GAITS_ONLY ? undefined : third
const SCALE = 1.435 // ~2.4u tall in game
const WEAPON_SIZE = 0.8 // of the KayKit size: the semi-chibi hands and body are slimmer
const WORLD_PER_METRE = SCALE * 1.05 // GameEngine scales the player model by 1.05

await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(src)
const root = doc.getRoot()
let NAME = 'Knight'
if (bodySrc) NAME = await swapBody(bodySrc)
else if (!CLIPS_ONLY && !GAITS_ONLY) reshapeKnightFace()

/** Replaces the source meshes with the ones in `file`, matched to this skin by joint name. */
async function swapBody(file) {
  const body = (await io.read(file)).getRoot()
  const buffer = root.listBuffers()[0]
  const joints = root.listSkins()[0].listJoints().map((n) => n.getName())
  const from = body.listNodes().find((n) => n.getMesh() && n.getSkin())
  const remap = from.getSkin().listJoints().map((n) => joints.indexOf(n.getName()))
  if (remap.includes(-1)) throw new Error('body uses joints that the rig does not have')
  const old = root.listNodes().filter((n) => n.getMesh())
  const copy = (a, array = a.getArray().slice()) =>
    doc.createAccessor().setType(a.getType()).setArray(array).setNormalized(a.getNormalized()).setBuffer(buffer)
  const texture = (t) => t && doc.createTexture(t.getName()).setImage(t.getImage()).setMimeType(t.getMimeType())
  const mesh = doc.createMesh(from.getName())
  for (const prim of from.getMesh().listPrimitives()) {
    const m = prim.getMaterial()
    const next = doc.createPrimitive().setIndices(copy(prim.getIndices()))
    for (const semantic of prim.listSemantics()) {
      const a = prim.getAttribute(semantic)
      next.setAttribute(semantic, semantic === 'JOINTS_0' ? copy(a, Uint8Array.from(a.getArray(), (j) => remap[j])) : copy(a))
    }
    next.setMaterial(
      doc
        .createMaterial(m.getName())
        .setBaseColorTexture(texture(m.getBaseColorTexture()))
        .setMetallicRoughnessTexture(texture(m.getMetallicRoughnessTexture()))
        .setMetallicFactor(1)
        .setRoughnessFactor(1),
    )
    mesh.addPrimitive(next)
  }
  old[0].setMesh(mesh)
  old.slice(1).forEach((n) => n.dispose())
  return from.getName()
}

/**
 * Gives the Knight's own head the face outline the other heroes share (scripts/blender/riftborn_face.py): the chin sits
 * back under a pointed nose and the jaw rises towards the ear. Eyes, hair and everything above them stay put.
 */
function reshapeKnightFace() {
  const ramp = (a, b, v) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const warp = ([x, y, z]) => {
    if (y > 1.32 || y < 1.13) return [x, y, z]
    const face = ramp(0.02, 0.1, z)
    const back = 0.021 * ramp(1.272, 1.203, y) * face
    const nose = 0.006 * Math.exp(-((x / 0.008) ** 2)) * Math.exp(-(((y - 1.288) / 0.009) ** 2)) * ramp(0.12, 0.135, z)
    const jaw = 0.03 * ramp(1.13, 1.205, y) * ramp(1.3, 1.215, y) * ramp(0.1, 0.0, z)
    return [x, y + jaw, z - back + nose]
  }
  const E = 1e-4
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (!['Skin', 'EyeLine'].includes(prim.getMaterial()?.getName())) continue
      const pos = prim.getAttribute('POSITION')
      const nor = prim.getAttribute('NORMAL')
      for (let i = 0; i < pos.getCount(); i++) {
        const p = pos.getElement(i, [])
        const q = warp(p)
        if (q.every((v, k) => v === p[k])) continue
        // normals follow the inverse transpose of the warp's Jacobian
        const col = [0, 1, 2].map((k) => warp(p.map((v, j) => v + (j === k ? E : 0))).map((v, j) => (v - q[j]) / E))
        const m = new THREE.Matrix3().set(col[0][0], col[1][0], col[2][0], col[0][1], col[1][1], col[2][1], col[0][2], col[1][2], col[2][2])
        const n = new THREE.Vector3(...nor.getElement(i, [])).applyMatrix3(m.invert().transpose()).normalize()
        pos.setElement(i, q)
        nor.setElement(i, n.toArray())
      }
    }
  }
}

// ---------------------------------------------------------------- skeleton
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const bones = new Map()
for (const n of root.listSkins()[0].listJoints()) bones.set(n.getName().replace('mixamorig:', ''), n)
const rest = new Map()
for (const [name, n] of bones) {
  rest.set(name, {
    pos: V(...n.getWorldTranslation()),
    rot: new THREE.Quaternion(...n.getWorldRotation()),
    local: new THREE.Quaternion(...n.getRotation()),
    offset: V(...n.getTranslation()),
    parent: n.getParentNode()?.getName().replace('mixamorig:', ''),
  })
}
const order = [...bones.keys()] // parents come before children in the skin's joint list
const quat = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(deg))
const X = V(1, 0, 0)
const Y = V(0, 1, 0)
const Z = V(0, 0, 1)
const rx = (d) => quat(X, d) // + tips "up" forward and "down" backward
const ry = (d) => quat(Y, d)
const rz = (d) => quat(Z, d)
const mul = (...q) => q.reduce((a, b) => a.multiply(b), new THREE.Quaternion())
const smooth = (t) => t * t * (3 - 2 * t)
const lerp = THREE.MathUtils.lerp

/** Rotation that carries the rest (bone direction, forward) frame onto the posed one. */
function aim(fromDir, toDir, forward = Z) {
  const basis = (d, f) => {
    const y = d.clone().normalize()
    const x = V().crossVectors(y, f).normalize()
    return new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y))
  }
  return new THREE.Quaternion().setFromRotationMatrix(basis(toDir, forward).multiply(basis(fromDir, Z).invert()))
}

/** World rotation of a bone in the first frame of Idle (the pose the grips are aligned in). */
function idleRotation(name) {
  const r = rest.get(name)
  const channel = root
    .listAnimations()
    .find((a) => a.getName() === 'Idle')
    .listChannels()
    .find((c) => c.getTargetNode() === bones.get(name) && c.getTargetPath() === 'rotation')
  const local = channel ? new THREE.Quaternion(...channel.getSampler().getOutput().getElement(0, [])) : r.local
  const parent = r.parent && rest.has(r.parent) ? idleRotation(r.parent) : r.rot.clone().multiply(r.local.clone().invert())
  return parent.multiply(local)
}

// Slot axes wanted while the source Idle hangs the arms:
// right: +Y forward (blade), +X down. left: +X up (shield top), +Z outward (shield face).
const SLOT_AXES = {
  RightHand: [V(0, -1, 0), V(0, 0, 1), V(-1, 0, 0)],
  LeftHand: [V(0, 1, 0), V(0, 0, 1), V(1, 0, 0)],
}
const basisQuat = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
const slotLocal = new Map(Object.entries(SLOT_AXES).map(([hand, axes]) => [hand, idleRotation(hand).invert().multiply(basisQuat(...axes))]))

/** `applyWeaponAttachTransform` pitches a blade by this much inside the slot. */
const BLADE_TILT = 0.25

/** Wrist rotation (model space) that points the blade along `dir` with its cutting edge toward `edge`. */
function swordWrist(body, dir, edge, tilt = BLADE_TILT) {
  const y = dir.clone().normalize()
  const x = edge.clone().addScaledVector(y, -edge.dot(y)).normalize()
  const slot = body.clone().multiply(basisQuat(x, y, V().crossVectors(x, y))).multiply(rz(THREE.MathUtils.radToDeg(-tilt)))
  return slot.multiply(slotLocal.get('RightHand').clone().invert()).multiply(rest.get('RightHand').rot.clone().invert())
}

/** Left wrist from the fist itself: `grip` runs out at the thumb, `knuckles` is where the fingers point. */
function leftFist(body, grip, knuckles) {
  const y = grip.clone().normalize()
  const x = knuckles.clone().addScaledVector(y, -knuckles.dot(y)).normalize().negate()
  const slot = body.clone().multiply(basisQuat(x, y, V().crossVectors(x, y)))
  return slot.multiply(slotLocal.get('LeftHand').clone().invert()).multiply(rest.get('LeftHand').rot.clone().invert())
}

/** Wrist rotation that keeps the shield's top up and its face toward `face`. */
function shieldWrist(body, face) {
  const z = face.clone().normalize()
  const x = V(0, 1, 0).addScaledVector(z, -z.y).normalize()
  const slot = body.clone().multiply(basisQuat(x, V().crossVectors(z, x), z))
  return slot.multiply(slotLocal.get('LeftHand').clone().invert()).multiply(rest.get('LeftHand').rot.clone().invert())
}

// ---------------------------------------------------------------- gaits
const GAITS = {
  // speed = the engine's WALK_CYCLE_SPD / RUN_CYCLE_SPD, in model metres per second
  Walk: { speed: 4.6 / WORLD_PER_METRE, T: 0.6, duty: 0.38, front: 0.27, lift: 0.13, drop: 0.05, bob: 0.02, lean: 6, arm: 30, elbow: 28, elbowSwing: 18, twist: 7 },
  Run: { speed: 9.4 / WORLD_PER_METRE, T: 0.5, duty: 0.23, front: 0.25, lift: 0.24, drop: 0.055, bob: 0.035, lean: 15, arm: 48, elbow: 78, elbowSwing: 16, twist: 9 },
}

/** Ankle position (z forward, y up) and foot pitch (+ = toes down) for one leg. */
function footAt(g, p, restAnkle, restBall) {
  const travel = g.speed * g.T * g.duty
  const heel = restAnkle.clone().sub(restBall) // ankle relative to the ball of the foot
  const planted = (s) => {
    // heel strike -> flat -> roll onto the ball before push-off
    const pitch = s < 0.15 ? lerp(-14, 0, s / 0.15) : s < 0.55 ? 0 : lerp(0, 42, smooth((s - 0.55) / 0.45))
    const z = g.front - travel * s
    const ankle = V(restAnkle.x, restAnkle.y, z)
    if (pitch > 0) {
      const ball = V(restAnkle.x, restBall.y, z - heel.z)
      ankle.copy(heel).applyQuaternion(rx(pitch)).add(ball)
    }
    return { ankle, pitch }
  }
  if (p < g.duty) return { ...planted(p / g.duty), stance: true }
  const s = (p - g.duty) / (1 - g.duty)
  const a = planted(1)
  const b = planted(0)
  // cubic from toe-off to heel strike, leaving and arriving at ground speed
  const m = -g.speed * g.T * (1 - g.duty)
  const s2 = s * s
  const s3 = s2 * s
  const z = (2 * s3 - 3 * s2 + 1) * a.ankle.z + (s3 - 2 * s2 + s) * m * 0.45 + (-2 * s3 + 3 * s2) * b.ankle.z + (s3 - s2) * m * 0.45
  const y = lerp(a.ankle.y, b.ankle.y, smooth(s)) + g.lift * Math.sin(Math.PI * Math.pow(s, 0.75))
  const pitch = s < 0.45 ? lerp(a.pitch, 25, smooth(s / 0.45)) : lerp(25, b.pitch, smooth((s - 0.45) / 0.55))
  return { ankle: V(restAnkle.x, y, z), pitch, stance: false }
}

const ON_FOOT = /^(Hips|Spine|Neck|Head|(Left|Right)(UpLeg|Leg|Foot|Toe))/ // everything but the arms
const overReach = new Map() // clip -> how far a planted foot was out of the leg's reach

/**
 * One moment of a hero's gait `g` toward `dir` with the pelvis and feet turned by `hips` (degrees to
 * the character's left). The chest keeps facing ahead. A planted foot moves at exactly `g.speed`.
 */
function gaitPose(name, g, { dir, hips }, t) {
  const p = t / g.T
  const cycle = 2 * Math.PI * p
  const along = V(0, 0, 1).applyQuaternion(ry(dir))
  const ahead = Math.cos(THREE.MathUtils.degToRad(dir - hips)) // 1 = the toes point where we go, -1 = backing up
  const over = Math.cos(cycle - Math.PI * g.duty) // 1 = weight on the left foot, -1 = on the right
  const lean = (k) => new THREE.Quaternion().setFromAxisAngle(V(along.z, 0, -along.x), THREE.MathUtils.degToRad(g.lean * k))
  const swing = -g.twist * Math.cos(cycle) * ahead

  const hipsPos = rest.get('Hips').pos.clone()
  hipsPos.y += -g.bob * Math.cos(2 * (cycle - Math.PI * g.duty)) - g.drop // lowest at mid-stance
  hipsPos.add(V(g.sway * over, 0, 0).applyQuaternion(ry(hips)))
  const answer = -swing * g.shoulders
  const delta = new Map()
  delta.set('Hips', mul(lean(0.45), ry(hips + swing), rz(g.roll * over)))
  delta.set('Spine', mul(lean(0.65), ry(hips * 0.6 + swing * 0.3), rz(g.roll * 0.3 * over)))
  delta.set('Spine1', mul(lean(0.85), ry(hips * 0.25 + answer * 0.5), rz(-g.rock * 0.5 * over)))
  delta.set('Spine2', mul(lean(1), ry(answer), rz(-g.rock * over)))
  delta.set('Neck', mul(lean(0.5), ry(answer * 0.4), rx(g.head * 0.4)))
  delta.set('Head', mul(lean(0.15), rx(g.head + 1.5 * Math.sin(2 * cycle))))

  for (const [side, sign, phase] of [['Left', 1, 0], ['Right', -1, 0.5]]) {
    const ankleR = rest.get(side + 'Foot').pos
    const yaw = hips + sign * g.toe
    const heel = ankleR.clone().sub(rest.get(side + 'ToeBase').pos)
    const base = V(ankleR.x * g.width, 0, 0).applyQuaternion(ry(hips)).add(V(0, ankleR.y, 0))
    const travel = g.speed * g.T * g.duty
    const reach = travel * lerp(0.46, 0.38, Math.max(0, ahead)) // in front of the hips at touchdown
    const planted = (s) => {
      const heelFirst = s < 0.15 ? lerp(-14, 0, s / 0.15) : s < 0.55 ? 0 : lerp(0, 42, smooth((s - 0.55) / 0.45))
      const toeFirst = s < 0.3 ? lerp(24, 0, smooth(s / 0.3)) : s < 0.75 ? 0 : lerp(0, 12, smooth((s - 0.75) / 0.25))
      const pitch = g.speed === 0 ? 0 : lerp(toeFirst, heelFirst, (ahead + 1) / 2)
      const at = base.clone().addScaledVector(along, reach - travel * s)
      if (pitch > 0) at.add(heel.clone().applyQuaternion(mul(ry(yaw), rx(pitch)))).sub(heel.clone().applyQuaternion(ry(yaw)))
      return { at, pitch }
    }
    const q = (p + phase) % 1
    let foot
    if (q < g.duty) foot = { ...planted(q / g.duty), stance: true }
    else {
      const s = (q - g.duty) / (1 - g.duty)
      const [a, b] = [planted(1), planted(0)]
      const m = along.clone().multiplyScalar(-g.speed * g.T * (1 - g.duty) * 0.45) // leaves and lands at ground speed
      const at = a.at.clone().multiplyScalar(2 * s ** 3 - 3 * s * s + 1)
        .addScaledVector(m, 2 * s ** 3 - 3 * s * s + s)
        .addScaledVector(b.at, -2 * s ** 3 + 3 * s * s)
      at.y = lerp(a.at.y, b.at.y, smooth(s)) + g.lift * Math.sin(Math.PI * Math.pow(s, 0.75))
      const hang = lerp(12, 25, Math.max(0, ahead))
      foot = { at, pitch: s < 0.45 ? lerp(a.pitch, hang, smooth(s / 0.45)) : lerp(hang, b.pitch, smooth((s - 0.45) / 0.55)) }
    }
    const short = legIK(delta, hipsPos, side, foot.at, foot.pitch, foot.stance, yaw)
    if (foot.stance) overReach.set(name, Math.max(overReach.get(name) ?? 0, short))
  }
  return solve(delta, hipsPos)
}

function pose(g, t, carry) {
  const p = t / g.T
  const cycle = 2 * Math.PI * p
  const world = new Map() // name -> {pos, rot}
  const delta = new Map() // name -> rotation relative to rest, in model space

  const bob = -g.bob * Math.cos(2 * (cycle - Math.PI * g.duty)) // lowest at mid-stance
  const hipsPos = rest.get('Hips').pos.clone()
  hipsPos.y += bob - g.drop
  hipsPos.x += 0.014 * Math.cos(cycle - Math.PI * g.duty) // weight over the planted (left first) foot
  const hipYaw = -g.twist * Math.cos(cycle) // left hip forward at left heel strike
  delta.set('Hips', mul(ry(hipYaw), rz(2.5 * Math.cos(cycle - Math.PI * g.duty)), rx(g.lean * 0.45)))
  delta.set('Spine', mul(ry(hipYaw * 0.2), rx(g.lean * 0.65)))
  delta.set('Spine1', mul(ry(-hipYaw * 0.4), rx(g.lean * 0.85)))
  delta.set('Spine2', mul(ry(-hipYaw), rx(g.lean)))
  delta.set('Neck', mul(ry(-hipYaw * 0.4), rx(g.lean * 0.5)))
  delta.set('Head', rx(g.lean * 0.15 + 1.5 * Math.sin(2 * cycle)))

  for (const [side, sign, phase] of [['Left', 1, 0], ['Right', -1, 0.5]]) {
    const swing = sign * g.arm * Math.cos(cycle) // + = arm back
    const flex = g.elbow - (g.elbowSwing * swing) / g.arm
    const chest = delta.get('Spine2')
    delta.set(side + 'Shoulder', chest.clone())
    const upper = mul(chest, rx(swing + 4), rz(-sign * 17))
    delta.set(side + 'Arm', upper)
    delta.set(side + 'ForeArm', mul(upper, rx(-flex)))
    if (sign > 0) delta.set('LeftHand', shieldWrist(chest, V(0.85, 0, 0.53)))
    else delta.set('RightHand', swordWrist(chest, V(-0.3, -0.45 + 0.12 * Math.cos(cycle), 0.84), V(0, -1, -0.5)))

    const restAnkle = rest.get(side + 'Foot').pos
    const foot = footAt(g, (p + phase) % 1, restAnkle, rest.get(side + 'ToeBase').pos)
    legIK(delta, hipsPos, side, foot.ankle, foot.pitch, foot.stance)
  }

  if (!carry) return solve(delta, hipsPos)
  const chest = delta.get('Spine2')
  const sway = rx(2.5 * Math.cos(2 * cycle)) // the load bounces a little with each step
  for (const [side, id] of [['Left', 'L'], ['Right', 'R']]) {
    if (!carry[id]) continue
    armRest(side).forEach((from, j) => {
      const turn = new THREE.Quaternion().setFromUnitVectors(from, V(...carry[id][j]).normalize())
      delta.set(side + (j ? 'ForeArm' : 'Arm'), chest.clone().multiply(sway).multiply(turn))
    })
  }
  const blade = carry.blade && V(...carry.blade).normalize().applyQuaternion(sway)
  const edge = carry.edge && V(...carry.edge).normalize()
  if (blade) delta.set('RightHand', swordWrist(chest, blade, edge, carry.tilt))
  if (carry.gripL) delta.set('LeftHand', leftFist(chest, ...carry.gripL.map((v) => V(...v))))
  if (carry.two) gripTwoHanded(delta, hipsPos, blade, edge, 1, carry.gap)
  const posed = solve(delta, hipsPos)
  posed.stow = carry.stow ?? 0
  return posed
}

/** Two-bone IK: bends the knee toward `yaw` so the ankle lands on `target`. Returns what it fell short by. */
function legIK(delta, hipsPos, side, target, pitch, stance, yaw = 0) {
  const hipR = rest.get(side + 'UpLeg')
  const kneeR = rest.get(side + 'Leg')
  const ankleR = rest.get(side + 'Foot')
  const hip = hipR.pos.clone().sub(rest.get('Hips').pos).applyQuaternion(delta.get('Hips')).add(hipsPos)
  const L1 = kneeR.pos.distanceTo(hipR.pos)
  const L2 = ankleR.pos.distanceTo(kneeR.pos)
  const dir = target.clone().sub(hip)
  const short = Math.max(0, dir.length() - (L1 + L2) * 0.999)
  const dist = dir.length() - short
  dir.normalize()
  const turn = ry(yaw)
  const forward = Z.clone().applyQuaternion(turn)
  const a = Math.acos(THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1))
  const pole = forward.clone().addScaledVector(dir, -forward.dot(dir)).normalize()
  const knee = hip.clone().addScaledVector(dir, Math.cos(a) * L1).addScaledVector(pole, Math.sin(a) * L1)
  const ankle = hip.clone().addScaledVector(dir, dist)
  delta.set(side + 'UpLeg', aim(kneeR.pos.clone().sub(hipR.pos), knee.clone().sub(hip), forward))
  delta.set(side + 'Leg', aim(ankleR.pos.clone().sub(kneeR.pos), ankle.sub(knee), forward))
  delta.set(side + 'Foot', mul(turn, rx(pitch)))
  // toes stay on the ground while the heel rolls up
  delta.set(side + 'ToeBase', mul(turn, rx(stance ? Math.min(0, pitch) : pitch)))
  return short
}

/** Turns model-space rotations (relative to rest) into local bone tracks. */
function solve(delta, hipsPos) {
  const world = new Map()
  const local = new Map()
  for (const name of order) {
    const r = rest.get(name)
    const parent = world.get(r.parent)
    let rot
    if (delta.has(name)) rot = delta.get(name).clone().multiply(r.rot)
    else rot = parent ? parent.rot.clone().multiply(r.local) : r.rot.clone()
    const pos = name === 'Hips' ? hipsPos : r.offset.clone().applyQuaternion(parent.rot).add(parent.pos)
    world.set(name, { pos, rot })
    local.set(name, parent ? parent.rot.clone().invert().multiply(rot) : rot)
  }
  return { local, hipsPos, world }
}

/** Height of the lowest boot-sole point (heel, ball, tip) above the floor. */
function lowestSole(world) {
  let low = Infinity
  for (const side of ['Left', 'Right']) {
    const foot = world.get(side + 'Foot')
    const turn = foot.rot.clone().multiply(rest.get(side + 'Foot').rot.clone().invert())
    for (const [y, z] of [[-0.085, -0.045], [-0.085, 0.09], [-0.075, 0.17]]) {
      low = Math.min(low, V(0, y, z).applyQuaternion(turn).add(foot.pos).y)
    }
  }
  return low
}

// ---------------------------------------------------------------- actions (keyframed)
/**
 * A key is a full-body pose. Arms are [upper-arm direction, forearm direction] in chest space
 * (x = character's left, y = up, z = forward). Feet are [x, y, z, pitch] ankle targets;
 * without them the legs follow the hips with `thigh` / `knee` bend in degrees.
 * yaw: + turns toward the character's left. lean: + bends forward.
 */
const GUARD = {
  hips: [0, -0.02, 0], yaw: 0, lean: 3, roll: 0, twist: 0, head: 0,
  L: [[0.26, -0.96, 0.02], [0.18, -0.9, 0.38]],
  R: [[-0.26, -0.96, 0.02], [-0.18, -0.9, 0.38]],
  footL: [0.14, 0.085, 0.02, 0], footR: [-0.14, 0.085, -0.04, 0],
  thigh: [0, 0], knee: [0, 0],
  // sword: blade direction + cutting edge, shield: face direction (all in chest space)
  blade: [-0.12, 0.35, 0.93], edge: [0, -1, 0.35], shield: [0.55, 0, 0.83],
}
const key = (t, over = {}) => ({ ...GUARD, ...over, t })
const BRACED = { hips: [0, -0.07, 0], footL: [0.16, 0.085, 0.12, 0], footR: [-0.16, 0.085, -0.14, 0] }
const LUNGE = { footL: [0.16, 0.085, 0.3, 0], footR: [-0.15, 0.15, -0.2, 22] }
const READY = {
  hips: [0, -0.04, 0], lean: 5, twist: -8,
  L: [[0.36, -0.91, 0.18], [-0.12, -0.22, 0.97]],
  R: [[-0.34, -0.92, 0.04], [-0.14, -0.42, 0.9]],
  footL: [0.16, 0.085, 0.1, 0], footR: [-0.17, 0.085, -0.09, 0],
}

const CHARGING = {
  ...BRACED, hips: [0, -0.09, 0.05], lean: 26, head: -14, twist: -14,
  L: [[0.3, -0.4, 0.87], [-0.6, 0.12, 0.79]], shield: [0.24, 0.1, 0.96],
  R: [[-0.6, -0.65, -0.47], [-0.35, -0.55, -0.76]], blade: [-0.25, -0.1, -0.96], edge: [0, -1, 0.1],
}

const ACTIONS = {
  // guard stance with a slow breath
  Idle: [
    key(0, READY),
    key(1.3, { ...READY, hips: [0, -0.052, 0], lean: 6, head: 2, blade: [-0.12, 0.42, 0.9] }),
    key(2.6, READY),
  ],
  // combo 1: forehand, high right to low left
  Slash: [
    key(0, READY),
    key(0.1, { ...BRACED, twist: -34, lean: 2, R: [[-0.8, 0.05, -0.6], [-0.55, 0.75, -0.35]], L: [[0.45, -0.72, 0.53], [-0.3, -0.1, 0.95]], blade: [-0.45, 0.55, -0.7], edge: [0.6, -0.2, 0.75] }),
    key(0.18, { ...BRACED, ...LUNGE, hips: [0, -0.09, 0.08], twist: 10, lean: 11, R: [[-0.45, -0.2, 0.87], [-0.05, -0.05, 1]], blade: [-0.05, -0.05, 1], edge: [1, -0.35, 0] }),
    key(0.27, { ...BRACED, ...LUNGE, hips: [0, -0.1, 0.09], twist: 40, lean: 15, R: [[0.2, -0.55, 0.81], [0.75, -0.45, 0.48]], L: [[0.55, -0.75, -0.35], [0.35, -0.5, 0.8]], blade: [0.8, -0.45, -0.2], edge: [0.2, -0.2, -1] }),
    key(0.5, READY),
  ],
  // combo 2: backhand, the sword comes back from the left hip
  Backslash: [
    key(0, READY),
    key(0.1, { ...BRACED, twist: 36, lean: 8, R: [[0.3, -0.5, 0.81], [0.85, -0.05, 0.3]], L: [[0.7, -0.65, -0.3], [0.5, -0.4, 0.77]], blade: [0.7, 0.15, -0.7], edge: [-0.7, 0, -0.7] }),
    key(0.18, { ...BRACED, ...LUNGE, hips: [0, -0.09, 0.08], twist: -6, lean: 11, R: [[-0.2, -0.15, 0.97], [-0.2, 0.05, 0.98]], blade: [-0.1, 0.05, 1], edge: [-1, 0.2, 0] }),
    key(0.27, { ...BRACED, ...LUNGE, hips: [0, -0.09, 0.08], twist: -36, lean: 9, R: [[-0.85, 0.05, 0.5], [-0.85, 0.35, 0.3]], L: [[0.35, -0.6, 0.72], [-0.2, -0.1, 0.97]], blade: [-0.85, 0.3, -0.4], edge: [-0.2, 0, -1] }),
    key(0.5, READY),
  ],
  // combo 3: step in and cleave from overhead
  Cleave: [
    key(0, READY),
    key(0.16, { ...BRACED, hips: [0, -0.02, -0.04], lean: -13, twist: -18, head: -6, R: [[-0.4, 0.9, -0.18], [-0.15, 0.55, -0.82]], L: [[0.45, -0.5, 0.74], [-0.3, 0.1, 0.95]], blade: [0, -0.15, -1], edge: [0, 1, -0.15] }),
    key(0.21, { ...BRACED, ...LUNGE, hips: [0, -0.07, 0.06], lean: 6, twist: 0, head: -10, R: [[-0.32, 0.6, 0.73], [-0.12, 0.6, 0.79]], L: [[0.55, -0.62, 0.3], [0.1, -0.3, 0.95]], blade: [0, 0.88, 0.47], edge: [0, -0.47, 0.88] }),
    key(0.25, { ...BRACED, ...LUNGE, hips: [0, -0.14, 0.13], lean: 27, twist: 16, head: -14, R: [[-0.25, -0.2, 0.95], [-0.08, -0.45, 0.89]], L: [[0.65, -0.7, -0.3], [0.45, -0.6, 0.66]], blade: [0.05, -0.25, 0.97], edge: [0, -1, -0.25] }),
    key(0.37, { ...BRACED, ...LUNGE, hips: [0, -0.16, 0.13], lean: 30, twist: 18, head: -15, R: [[-0.25, -0.55, 0.8], [-0.1, -0.75, 0.66]], L: [[0.65, -0.7, -0.3], [0.45, -0.6, 0.66]], blade: [0.1, -0.7, 0.7], edge: [0, -0.7, -0.7] }),
    key(0.62, READY),
  ],
  Stab: [
    key(0, READY),
    key(0.08, { ...BRACED, twist: -26, R: [[-0.4, -0.6, -0.7], [-0.1, 0.05, 1]] }),
    key(0.15, { ...BRACED, ...LUNGE, hips: [0, -0.11, 0.14], twist: 24, lean: 16, R: [[-0.2, -0.05, 0.98], [-0.02, 0.02, 1]], L: [[0.55, -0.6, -0.55], [0.3, -0.8, 0.1]] }),
    key(0.24, { ...BRACED, ...LUNGE, hips: [0, -0.11, 0.13], twist: 22, lean: 15, R: [[-0.2, -0.08, 0.98], [-0.02, 0, 1]] }),
    key(0.38, READY),
  ],
  // two-handed overhead chop
  Chop: [
    key(0, READY),
    key(0.17, { ...BRACED, hips: [0, -0.03, -0.03], lean: -14, head: -6, L: [[0.28, 0.93, 0.15], [-0.25, 0.75, -0.6]], R: [[-0.28, 0.93, 0.15], [0.25, 0.75, -0.6]] }),
    key(0.27, { ...BRACED, ...LUNGE, hips: [0, -0.14, 0.1], lean: 30, head: -14, L: [[0.2, -0.3, 0.93], [-0.2, -0.55, 0.8]], R: [[-0.2, -0.3, 0.93], [0.2, -0.55, 0.8]] }),
    key(0.38, { ...BRACED, ...LUNGE, hips: [0, -0.16, 0.1], lean: 32, head: -16, L: [[0.2, -0.45, 0.87], [-0.2, -0.65, 0.73]], R: [[-0.2, -0.45, 0.87], [0.2, -0.65, 0.73]] }),
    key(0.58, READY),
  ],
  Punch: [
    key(0, READY),
    key(0.07, { ...BRACED, twist: -20, R: [[-0.4, -0.75, -0.5], [-0.1, 0.35, 0.93]] }),
    key(0.13, { ...BRACED, hips: [0, -0.07, 0.08], twist: 28, lean: 10, R: [[-0.12, 0.05, 0.99], [0.05, 0.1, 0.99]] }),
    key(0.34, READY),
  ],
  // shove with the shield arm
  Bash: [
    key(0, READY),
    key(0.09, { ...BRACED, twist: 22, lean: 2, L: [[0.6, -0.65, -0.45], [-0.4, 0.1, 0.9]] }),
    key(0.17, { ...BRACED, ...LUNGE, hips: [0, -0.11, 0.17], twist: -34, lean: 18, L: [[0.3, -0.2, 0.93], [-0.85, 0.25, 0.46]], R: [[-0.5, -0.75, -0.43], [-0.3, -0.8, 0.5]] }),
    key(0.27, { ...BRACED, ...LUNGE, hips: [0, -0.11, 0.16], twist: -32, lean: 17, L: [[0.3, -0.22, 0.93], [-0.85, 0.22, 0.48]] }),
    key(0.42, READY),
  ],
  Cast: [
    key(0, READY),
    key(0.2, { ...BRACED, hips: [0, -0.04, 0], lean: -9, head: -12, twist: -8, R: [[-0.42, 0.85, 0.32], [-0.1, 1, 0.12]], L: [[0.7, -0.6, 0.35], [0.45, -0.1, 0.89]] }),
    key(0.36, { ...BRACED, hips: [0, -0.05, 0], lean: -11, head: -14, twist: -8, R: [[-0.38, 0.9, 0.22], [-0.05, 1, 0]], L: [[0.75, -0.5, 0.4], [0.5, 0.05, 0.87]] }),
    key(0.56, READY),
  ],
  Release: [
    key(0, READY),
    key(0.09, { ...BRACED, twist: -22, R: [[-0.55, -0.5, -0.66], [-0.2, 0.4, 0.89]], L: [[0.35, -0.3, 0.89], [0, 0.1, 1]] }),
    key(0.18, { ...BRACED, hips: [0, -0.08, 0.07], twist: 22, lean: 10, R: [[-0.2, 0.05, 0.98], [-0.02, 0.12, 0.99]], L: [[0.6, -0.7, -0.4], [0.35, -0.75, 0.55]] }),
    key(0.42, READY),
  ],
  Spin: [
    key(0, READY),
    ...[0.08, 0.14, 0.2, 0.26, 0.32, 0.38].map((t, i) =>
      key(t, { yaw: i * 72, hips: [0, -0.09, 0], lean: 12, twist: -10, R: [[-0.95, -0.1, 0.3], [-0.85, 0, 0.52]], L: [[0.9, -0.35, -0.2], [0.8, -0.3, 0.5]], footL: null, footR: null, thigh: [-28, -8], knee: [36, 30] }),
    ),
    key(0.5, { yaw: 360 }),
  ],
  Leap: [
    key(0, READY),
    key(0.08, { hips: [0, -0.15, 0], lean: 22, L: [[0.35, -0.8, -0.5], [0.25, -0.9, 0.35]], R: [[-0.35, -0.8, -0.5], [-0.25, -0.9, 0.35]] }),
    key(0.23, { hips: [0, 0.24, 0], lean: 8, footL: null, footR: null, thigh: [-62, -18], knee: [92, 66], L: [[0.6, 0.55, 0.58], [0.2, 0.8, 0.55]], R: [[-0.45, 0.85, 0.28], [-0.1, 0.9, -0.42]] }),
    key(0.37, { ...BRACED, ...LUNGE, hips: [0, -0.17, 0.05], lean: 26, head: -12, R: [[-0.3, -0.35, 0.89], [0.05, -0.5, 0.86]] }),
    key(0.55, READY),
  ],
  // R: two-handed leaping slam. `two` puts the left hand on the grip and the shield on the back.
  // The blade lands at 0.62s, with the Heavenfall sword (HeavenfallVfx.ts).
  Skyfall: [
    key(0, READY),
    key(0.1, { ...BRACED, two: 1, hips: [0, -0.17, -0.02], lean: 20, twist: -26, head: -10, R: [[-0.3, -0.9, 0.3], [0.45, -0.25, 0.86]], blade: [-0.55, 0.1, -0.83], edge: [-0.4, -0.9, 0.1] }),
    key(0.27, { two: 1, hips: [0, 0.06, 0], lean: -4, twist: -8, footL: null, footR: null, thigh: [-68, -12], knee: [84, 62], R: [[-0.2, 0.72, 0.66], [0.3, 0.92, -0.2]], blade: [0, 0.75, -0.66], edge: [0, 0.66, 0.75] }),
    key(0.47, { two: 1, hips: [0, 0.08, -0.03], lean: -22, head: 8, footL: null, footR: null, thigh: [-46, 8], knee: [78, 84], R: [[-0.2, 0.95, 0.24], [0.36, 0.6, -0.72]], blade: [0, -0.42, -0.9], edge: [0, 0.9, -0.42] }),
    // over the top: without this key the blade would swing down through the body
    key(0.55, { two: 1, hips: [0, 0.02, 0.04], lean: 6, footL: null, footR: null, thigh: [-42, 14], knee: [46, 40], R: [[-0.16, 0.62, 0.77], [0.32, 0.7, 0.64]], blade: [0, 0.88, 0.47], edge: [0, -0.47, 0.88] }),
    key(0.62, { ...BRACED, ...LUNGE, two: 1, hips: [0, -0.2, 0.12], lean: 36, head: -22, R: [[-0.12, -0.28, 0.95], [0.3, -0.42, 0.86]], blade: [0, -0.18, 0.98], edge: [0, -0.98, -0.18] }),
    key(0.72, { ...BRACED, ...LUNGE, two: 1, hips: [0, -0.23, 0.13], lean: 40, head: -24, R: [[-0.12, -0.42, 0.9], [0.3, -0.52, 0.8]], blade: [0, -0.3, 0.95], edge: [0, -0.95, -0.3] }),
    key(0.95, { ...BRACED, ...LUNGE, two: 1, hips: [0, -0.21, 0.12], lean: 37, head: -22, R: [[-0.12, -0.42, 0.9], [0.3, -0.5, 0.81]], blade: [0, -0.28, 0.96], edge: [0, -0.96, -0.28] }),
    key(1.2, READY),
  ],
  // Q: sprint behind the shield, then ram it forward at 0.32s
  Charge: [
    key(0, READY),
    ...[[0.06, [-58, 16], [66, 40]], [0.15, [18, -58], [44, 70]], [0.24, [-58, 18], [70, 44]]].map(([t, thigh, knee]) =>
      key(t, { ...CHARGING, footL: null, footR: null, thigh, knee }),
    ),
    key(0.32, { ...CHARGING, ...LUNGE, hips: [0, -0.13, 0.18], twist: -30, lean: 24, L: [[0.2, -0.15, 0.97], [-0.3, 0.12, 0.95]], shield: [0.5, 0.1, 0.86] }),
    key(0.48, { ...CHARGING, ...LUNGE, hips: [0, -0.14, 0.17], twist: -28, lean: 22, L: [[0.2, -0.18, 0.96], [-0.35, 0.1, 0.93]], shield: [0.47, 0.1, 0.88] }),
    key(0.72, READY),
  ],
  // E: heave the shield up, then plant it and drop behind it
  Bulwark: [
    key(0, READY),
    key(0.13, { ...BRACED, hips: [0, 0, -0.03], lean: -10, twist: 14, L: [[0.4, 0.5, 0.77], [-0.3, 0.85, 0.42]], shield: [0.2, 0.2, 0.96] }),
    key(0.24, { ...BRACED, hips: [0, -0.24, 0.02], footL: [0.17, 0.085, 0.24, 0], footR: [-0.16, 0.15, -0.2, 24], lean: 14, twist: -10, head: -8, L: [[0.3, -0.6, 0.74], [-0.45, -0.1, 0.89]], R: [[-0.7, -0.6, -0.4], [-0.45, -0.3, 0.84]], blade: [-0.35, 0.5, 0.79], shield: [0.1, 0, 0.99] }),
    key(0.5, { ...BRACED, hips: [0, -0.22, 0.02], footL: [0.17, 0.085, 0.24, 0], footR: [-0.16, 0.15, -0.2, 24], lean: 13, twist: -10, head: -8, L: [[0.3, -0.6, 0.74], [-0.45, -0.1, 0.89]], R: [[-0.7, -0.6, -0.4], [-0.45, -0.3, 0.84]], blade: [-0.35, 0.5, 0.79], shield: [0.1, 0, 0.99] }),
    key(0.75, READY),
  ],
  // E again: curl in, then throw the arms open as the dome bursts at 0.16s
  Sunburst: [
    key(0, READY),
    key(0.09, { ...BRACED, hips: [0, -0.16, 0], lean: 26, head: 6, L: [[0.2, -0.6, 0.77], [-0.85, 0.1, 0.5]], R: [[-0.2, -0.6, 0.77], [0.7, 0.2, 0.68]], blade: [0.4, 0.9, 0.1], edge: [0, 0, 1], shield: [0, 0, 1] }),
    key(0.18, { ...BRACED, hips: [0, -0.05, 0.02], lean: -14, head: -10, L: [[0.93, -0.1, 0.1], [0.85, 0.35, 0.4]], R: [[-0.93, -0.1, 0.1], [-0.85, 0.35, 0.4]], blade: [-0.6, 0.78, 0.2], edge: [-0.7, -0.6, 0.3], shield: [0.8, 0, 0.6] }),
    key(0.34, { ...BRACED, hips: [0, -0.06, 0.02], lean: -11, head: -8, L: [[0.93, -0.18, 0.1], [0.85, 0.28, 0.44]], R: [[-0.93, -0.18, 0.1], [-0.85, 0.28, 0.44]], blade: [-0.6, 0.78, 0.2], edge: [-0.7, -0.6, 0.3], shield: [0.8, 0, 0.6] }),
    key(0.56, READY),
  ],
  Dodge: [
    key(0, READY),
    key(0.1, { hips: [0, 0.07, -0.02], lean: 18, head: -10, footL: null, footR: null, thigh: [-48, -6], knee: [62, 48], L: [[0.45, -0.45, 0.77], [0.1, -0.1, 1]], R: [[-0.45, -0.45, 0.77], [-0.1, -0.1, 1]] }),
    key(0.24, { ...BRACED, hips: [0, -0.13, 0], lean: 24, head: -12 }),
    key(0.38, READY),
  ],
  Hit: [
    key(0, READY),
    key(0.07, { hips: [0, -0.06, -0.07], lean: -17, head: -16, twist: 14, roll: 5, L: [[0.75, -0.62, -0.2], [0.55, -0.55, 0.62]], R: [[-0.75, -0.62, -0.2], [-0.55, -0.55, 0.62]], footR: [-0.16, 0.085, -0.17, 0] }),
    key(0.32, READY),
  ],
  Interact: [
    key(0, READY),
    key(0.25, { ...BRACED, lean: 20, R: [[-0.2, -0.55, 0.81], [-0.05, -0.2, 0.98]] }),
    key(0.5, { ...BRACED, lean: 20, R: [[-0.2, -0.55, 0.81], [-0.05, -0.3, 0.95]] }),
    key(0.75, READY),
  ],
  // staggers, drops to the knees, falls onto the back and stays there
  Death: [
    key(0, READY),
    key(0.15, { hips: [0, -0.05, -0.05], lean: -16, head: -20, twist: 16, L: [[0.8, -0.5, -0.3], [0.6, -0.3, 0.74]], R: [[-0.8, -0.5, -0.3], [-0.6, -0.3, 0.74]] }),
    key(0.45, { hips: [0, -0.3, -0.08], lean: 10, head: 18, footL: null, footR: null, thigh: [-38, -30], knee: [88, 80], L: [[0.45, -0.89, 0], [0.3, -0.9, 0.3]], R: [[-0.45, -0.89, 0], [-0.3, -0.9, 0.3]] }),
    key(0.8, { hips: [0, -0.54, -0.28], lean: -86, head: 8, footL: null, footR: null, thigh: [-22, -6], knee: [46, 14], L: [[0.8, -0.6, -0.05], [0.7, -0.7, 0]], R: [[-0.8, -0.6, -0.05], [-0.7, -0.7, 0]] }),
    key(0.92, { hips: [0, -0.5, -0.3], lean: -80, head: 4, footL: null, footR: null, thigh: [-14, -2], knee: [30, 10], L: [[0.85, -0.53, 0], [0.75, -0.66, 0]], R: [[-0.85, -0.53, 0], [-0.75, -0.66, 0]] }),
    key(1.1, { hips: [0, -0.54, -0.31], lean: -88, head: 8, footL: null, footR: null, thigh: [-5, 1], knee: [16, 5], L: [[0.85, -0.53, 0], [0.75, -0.66, 0]], R: [[-0.85, -0.53, 0], [-0.75, -0.66, 0]] }),
  ],
}

const armRest = (side) => [
  rest.get(side + 'ForeArm').pos.clone().sub(rest.get(side + 'Arm').pos).normalize(),
  rest.get(side + 'Hand').pos.clone().sub(rest.get(side + 'ForeArm').pos).normalize(),
]

// Grip centres in the rest pose (source-rig metres, before SCALE)
const GRIPS = { RightHand: V(-0.36, 0.733, 0.008), LeftHand: V(0.405, 0.735, 0.008) }
/** Distance between the two fists on the sword grip. */
const GRIP_GAP = 0.075
let worstReach = 0

/** Left arm IK onto the sword grip just below the right fist, blended in by `weight`. */
function gripTwoHanded(delta, hipsPos, blade, edge, weight, gap = GRIP_GAP) {
  const chest = delta.get('Spine2')
  const { world } = solve(delta, hipsPos)
  const heldAt = (hand, turn) => GRIPS[hand].clone().sub(rest.get(hand).pos).applyQuaternion(turn)
  const grip = heldAt('RightHand', delta.get('RightHand')).add(world.get('RightHand').pos)
  grip.addScaledVector(blade.clone().applyQuaternion(chest), -gap)

  const x = edge.clone().addScaledVector(blade, -edge.dot(blade)).normalize().negate()
  const slot = chest.clone().multiply(basisQuat(x, blade, V().crossVectors(x, blade)))
  const wrist = slot.multiply(slotLocal.get('LeftHand').clone().invert()).multiply(rest.get('LeftHand').rot.clone().invert())
  const target = grip.sub(heldAt('LeftHand', wrist))

  const shoulder = world.get('LeftArm').pos
  const reach = armLength('Left')
  const short = target.distanceTo(shoulder) - reach
  if (weight === 1) worstReach = Math.max(worstReach, short)
  if (short > 0 && gap !== GRIP_GAP) {
    // Too far for the left arm: draw both hands in along the same line
    const pull = shoulder.clone().sub(target).setLength(short + 0.004)
    const elbow = world.get('RightForeArm').pos.clone().sub(world.get('RightArm').pos)
    reachArm(delta, chest, 'Right', world.get('RightArm').pos, world.get('RightHand').pos.clone().add(pull), elbow, 1)
    target.add(pull)
  }
  const out = V(0.8, -0.6, 0).applyQuaternion(chest) // elbow points out and down
  reachArm(delta, chest, 'Left', shoulder, target, out, weight)
  delta.get('LeftHand').slerp(wrist, weight)
}

const armLength = (side) =>
  rest.get(side + 'ForeArm').pos.distanceTo(rest.get(side + 'Arm').pos) + rest.get(side + 'Hand').pos.distanceTo(rest.get(side + 'ForeArm').pos)

/** Two-bone arm IK: puts the wrist on `target` with the elbow toward `out`, blended in by `weight`. */
function reachArm(delta, chest, side, shoulder, target, out, weight) {
  const [restUpper, restFore] = armRest(side)
  const L1 = rest.get(side + 'ForeArm').pos.distanceTo(rest.get(side + 'Arm').pos)
  const L2 = rest.get(side + 'Hand').pos.distanceTo(rest.get(side + 'ForeArm').pos)
  const dir = target.clone().sub(shoulder)
  const dist = Math.min(dir.length(), (L1 + L2) * 0.999)
  dir.normalize()
  const bend = Math.acos(THREE.MathUtils.clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1))
  const pole = out.clone().addScaledVector(dir, -out.dot(dir)).normalize()
  const upper = dir.clone().multiplyScalar(Math.cos(bend)).addScaledVector(pole, Math.sin(bend))
  const fore = dir.clone().multiplyScalar(dist).addScaledVector(upper, -L1).normalize()
  const toChest = chest.clone().invert()
  const turn = (from, to) => chest.clone().multiply(new THREE.Quaternion().setFromUnitVectors(from, to.applyQuaternion(toChest)))
  delta.get(side + 'Arm').slerp(turn(restUpper, upper), weight)
  delta.get(side + 'ForeArm').slerp(turn(restFore, fore), weight)
}

function actionPose(keys, t) {
  let i = 0
  while (i < keys.length - 2 && t > keys[i + 1].t) i++
  const a = keys[i]
  const b = keys[i + 1]
  const w = smooth(THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1))
  const num = (f) => lerp(f(a), f(b), w)
  const hipsPos = rest.get('Hips').pos.clone().add(V(num((k) => k.hips[0]), num((k) => k.hips[1]), num((k) => k.hips[2])))
  const yaw = num((k) => k.yaw)
  const lean = num((k) => k.lean)
  const roll = num((k) => k.roll)
  const twist = num((k) => k.twist)
  // the hips carry `yaw` plus a third of the torso twist; the spine adds the rest
  const body = (part, bend) => mul(ry(yaw + twist * part), rz(roll * part), rx(lean * bend))
  const delta = new Map()
  delta.set('Hips', body(0.3, lean < -40 ? 1 : 0.4))
  delta.set('Spine', body(0.5, lean < -40 ? 1 : 0.62))
  delta.set('Spine1', body(0.75, lean < -40 ? 1 : 0.83))
  delta.set('Spine2', body(1, 1))
  delta.set('Neck', body(0.6, lean < -40 ? 1 : 0.5).multiply(rx(num((k) => k.head) * 0.4)))
  delta.set('Head', body(0.35, lean < -40 ? 1 : 0.2).multiply(rx(num((k) => k.head))))

  const chest = delta.get('Spine2')
  for (const [side, id] of [['Left', 'L'], ['Right', 'R']]) {
    delta.set(side + 'Shoulder', chest.clone())
    const [restUpper, restFore] = armRest(side)
    const dirs = [restUpper, restFore].map((from, j) => {
      const to = V(...a[id][j]).normalize().lerp(V(...b[id][j]).normalize(), w).normalize()
      return new THREE.Quaternion().setFromUnitVectors(from, to)
    })
    delta.set(side + 'Arm', chest.clone().multiply(dirs[0]))
    delta.set(side + 'ForeArm', chest.clone().multiply(dirs[1]))
  }

  const dirOf = (f) => V(...a[f]).normalize().lerp(V(...b[f]).normalize(), w).normalize()
  delta.set('RightHand', swordWrist(chest, dirOf('blade'), dirOf('edge'), a.tilt))
  if (a.gripL && b.gripL) {
    const [grip, knuckles] = a.gripL.map((v, j) => V(...v).normalize().lerp(V(...b.gripL[j]).normalize(), w))
    delta.set('LeftHand', leftFist(chest, grip, knuckles))
  } else delta.set('LeftHand', shieldWrist(chest, dirOf('shield')))
  const two = num((k) => k.two ?? 0)
  if (two > 0) gripTwoHanded(delta, hipsPos, dirOf('blade'), dirOf('edge'), two, a.gap)

  for (const [j, side, id] of [[0, 'Left', 'footL'], [1, 'Right', 'footR']]) {
    // blend between planted (IK) and free (hip-relative) legs
    const free = () => {
      const hips = delta.get('Hips')
      const thigh = num((k) => k.thigh[j])
      const knee = num((k) => k.knee[j])
      return [mul(hips.clone(), rx(thigh)), mul(hips.clone(), rx(thigh + knee)), mul(hips.clone(), rx(thigh + knee))]
    }
    const planted = (k) => {
      const d = new Map(delta)
      const f = k[id]
      legIK(d, hipsPos, side, V(f[0], f[1], f[2]), f[3], true)
      return [d.get(side + 'UpLeg'), d.get(side + 'Leg'), d.get(side + 'Foot')]
    }
    let legs
    if (a[id] && b[id]) {
      const d = new Map(delta)
      legIK(d, hipsPos, side, V(num((k) => k[id][0]), num((k) => k[id][1]), num((k) => k[id][2])), num((k) => k[id][3]), true)
      legs = [d.get(side + 'UpLeg'), d.get(side + 'Leg'), d.get(side + 'Foot')]
    } else {
      const from = a[id] ? planted(a) : free()
      const to = b[id] ? planted(b) : free()
      legs = from.map((q, n) => q.clone().slerp(to[n], w))
    }
    delta.set(side + 'UpLeg', legs[0])
    delta.set(side + 'Leg', legs[1])
    delta.set(side + 'Foot', legs[2])
    delta.set(side + 'ToeBase', legs[2].clone())
  }
  const posed = solve(delta, hipsPos)
  // free legs follow the hips, so lift the body if a sole would sink into the floor
  if (!a.footL || !b.footL) hipsPos.y += Math.max(0, -lowestSole(posed.world))
  posed.stow = a.stow ?? two
  return posed
}

const buffer = root.listBuffers()[0]
const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
function writeClip(name, times, poses, only = /./) {
  root.listAnimations().find((a) => a.getName() === name)?.dispose()
  const anim = doc.createAnimation(name)
  const input = accessor('SCALAR', times)
  const track = (bone, path, type, values) => {
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(accessor(type, Float32Array.from(values)))
    anim.addSampler(sampler)
    anim.addChannel(doc.createAnimationChannel().setTargetNode(bones.get(bone)).setTargetPath(path).setSampler(sampler))
  }
  if (only.test('Hips')) track('Hips', 'translation', 'VEC3', poses.flatMap((q) => q.hipsPos.toArray()))
  for (const bone of order) {
    if (!only.test(bone)) continue
    let prev = null
    const values = poses.flatMap((q) => {
      const r = q.local.get(bone)
      if (prev && prev.dot(r) < 0) r.set(-r.x, -r.y, -r.z, -r.w)
      prev = r
      return r.toArray()
    })
    track(bone, 'rotation', 'VEC4', values)
  }
}

for (const [name, g] of Object.entries(GAITS)) {
  const n = 32
  const times = Float32Array.from({ length: n + 1 }, (_, i) => (i / n) * g.T)
  writeClip(name, times, Array.from(times, (t) => pose(g, t === times[n] ? 0 : t)))
}
const stowed = [] // clips that move the shield onto the back
if (CLIPS_ONLY) {
  for (const [name, [gait, carry]] of Object.entries(weaponGaits)) {
    const g = GAITS[gait]
    const n = 32
    const times = Float32Array.from({ length: n + 1 }, (_, i) => (i / n) * g.T)
    const poses = Array.from(times, (t) => pose(g, t === times[n] ? 0 : t, carry))
    writeClip(name, times, poses)
    if (carry.stow) stowed.push({ name, times, poses })
  }
}
if (GAITS_ONLY) {
  const loop = (T, n, at) => {
    const times = Float32Array.from({ length: n + 1 }, (_, i) => (i / n) * T)
    return [times, Array.from(times, (t, i) => at(i === n ? 0 : t))]
  }
  for (const [hero, gaits] of Object.entries(HERO_GAITS)) {
    for (const gait of ['walk', 'run']) {
      const base = { ...gaits[gait], speed: GAITS[gait === 'walk' ? 'Walk' : 'Run'].speed }
      for (const [id, way] of Object.entries(GAIT_DIRS)) {
        const g = { ...base }
        for (const [field, k] of Object.entries(way.k[gait])) g[field] *= k
        const name = `${hero}_${gait === 'walk' ? 'Walk' : 'Run'}_${id}`
        let clip
        // a foot that cannot reach would slide: lift it off a little sooner instead
        do {
          overReach.delete(name)
          clip = loop(g.T, 24, (t) => gaitPose(name, g, way, t))
        } while (overReach.get(name) > 0.008 && (g.duty *= 0.97) > 0.18)
        writeClip(name, ...clip, ON_FOOT)
      }
    }
    // small steps on the spot while turning
    const step = { ...gaits.walk, speed: 0, duty: 0.55, lift: 0.07, lean: 3, twist: 0, bob: gaits.walk.bob * 0.5 }
    writeClip(`${hero}_Step`, ...loop(step.T, 24, (t) => gaitPose('Step', step, GAIT_DIRS.F, t)), ON_FOOT)
  }
  for (const [set, carry] of Object.entries(gaitArms)) {
    for (const gait of ['Walk', 'Run']) {
      const name = `Arms_${set}_${gait}`
      const [times, poses] = loop(GAITS[gait].T, 24, (t) => pose(GAITS[gait], t, carry))
      writeClip(name, times, poses, /Shoulder|Arm|Hand/)
      if (carry.stow) stowed.push({ name, times, poses })
    }
  }
  for (const [name, keys] of Object.entries(DASHES)) {
    const full = keys.map(({ t, ...k }) => key(t, k))
    const times = Float32Array.from({ length: 13 }, (_, i) => (i / 12) * full.at(-1).t)
    writeClip(name, times, Array.from(times, (t) => actionPose(full, t)), ON_FOOT)
  }
  for (const [name, short] of overReach) if (short > 0.01) console.log('planted foot out of reach', name, short.toFixed(3), 'm')
}
const actions = GAITS_ONLY ? {} : CLIPS_ONLY ? weaponClips(key) : ACTIONS
for (const [name, keys] of Object.entries(actions)) {
  const end = keys[keys.length - 1].t
  const n = Math.ceil(end * 40)
  const times = Float32Array.from({ length: n + 1 }, (_, i) => (i / n) * end)
  const poses = Array.from(times, (t) => actionPose(keys, t))
  writeClip(name, times, poses)
  if (keys.some((k) => k.stow ?? k.two)) stowed.push({ name, times, poses })
}
console.log('left hand short of the grip by', Math.max(0, worstReach).toFixed(3), 'm at worst', CLIPS_ONLY ? '(both hands drawn in to close it)' : '')

// ---------------------------------------------------------------- hands
// Fingers close around a grip in every clip, and `handslot.r` / `handslot.l` carry the
// weapon and shield the same way the KayKit rigs do (see equipmentVisuals.ts).
const CURL = { Index: [62, 78, 55], Middle: [68, 80, 55], Ring: [72, 80, 55], Pinky: [76, 80, 55], Thumb: [18, 34, 30] }
const fingers = new Map() // bone name -> curled local rotation
for (const [side, sign] of [['Left', -1], ['Right', 1]]) {
  for (const [finger, bends] of Object.entries(CURL)) {
    bends.forEach((deg, i) => {
      const name = `${side}Hand${finger}${i + 1}`
      const r = rest.get(name)
      if (!r) return
      const parent = rest.get(r.parent).rot
      fingers.set(name, mul(parent.clone().invert(), rz(sign * deg), parent, r.local))
    })
  }
}
for (const anim of root.listAnimations()) {
  for (const channel of anim.listChannels()) {
    const name = channel.getTargetNode().getName().replace('mixamorig:', '')
    if (channel.getTargetPath() !== 'rotation' || !fingers.has(name)) continue
    const output = channel.getSampler().getOutput()
    const q = fingers.get(name).toArray()
    const values = Float32Array.from({ length: output.getCount() * 4 }, (_, i) => q[i % 4])
    channel.getSampler().setOutput(accessor('VEC4', values))
  }
}

const SLOTS = [
  ['handslot.r', 'RightHand', GRIPS.RightHand],
  ['handslot.l', 'LeftHand', GRIPS.LeftHand],
]
for (const [slot, hand, grip] of SLOTS) {
  const r = rest.get(hand)
  const local = grip.clone().sub(r.pos).applyQuaternion(r.rot.clone().invert())
  const node = doc
    .createNode(slot)
    .setTranslation(local.toArray())
    .setRotation(slotLocal.get(hand).toArray())
    // weapon meshes keep their KayKit size under Knight_Root's scale
    .setScale([WEAPON_SIZE / SCALE, WEAPON_SIZE / SCALE, WEAPON_SIZE / SCALE])
  bones.get(hand).addChild(node)
  if (slot === 'handslot.l') stowShield(node, local, slotLocal.get(hand))
}

/** Two-handed clips carry the shield slot from the left fist to the back, facing away. */
function stowShield(node, heldPos, heldRot) {
  const onBack = basisQuat(V(0, 1, 0), V(1, 0, 0), V(0, 0, -1))
  for (const { name, times, poses } of stowed) {
    const anim = root.listAnimations().find((a) => a.getName() === name)
    const pos = []
    const rot = []
    let prev = null
    for (const { world, stow } of poses) {
      const hand = world.get('LeftHand')
      const spine = world.get('Spine2')
      const chest = spine.rot.clone().multiply(rest.get('Spine2').rot.clone().invert())
      const inHand = hand.rot.clone().invert()
      const p = V(0, 0.02, -0.17).applyQuaternion(chest).add(spine.pos).sub(hand.pos).applyQuaternion(inHand)
      const q = heldRot.clone().slerp(inHand.multiply(chest.multiply(onBack)), stow)
      if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w)
      prev = q
      pos.push(...heldPos.clone().lerp(p, stow).toArray())
      rot.push(...q.toArray())
    }
    const input = accessor('SCALAR', times)
    for (const [path, type, values] of [['translation', 'VEC3', pos], ['rotation', 'VEC4', rot]]) {
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(accessor(type, Float32Array.from(values)))
      anim.addSampler(sampler)
      anim.addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler))
    }
  }
}

// ---------------------------------------------------------------- weapon clips: a skeleton and its tracks, no body
if (CLIPS_ONLY || GAITS_ONLY) {
  const wanted = new Set([...Object.keys(weaponGaits), ...Object.keys(actions)])
  const keep = (name) => (GAITS_ONLY ? /_/.test(name) : wanted.has(name))
  for (const a of root.listAnimations()) if (!keep(a.getName())) a.dispose()
  for (const m of root.listMeshes()) m.dispose()
  for (const s of root.listSkins()) s.dispose()
  await doc.transform(F.resample(GAITS_ONLY ? { tolerance: 5e-4 } : {}), F.prune({ keepLeaves: true }), F.dedup(), F.meshopt({ encoder: MeshoptEncoder, level: GAITS_ONLY ? 'high' : 'medium' }))
  await io.write(out, doc)
  console.log(GAITS_ONLY ? 'gaits' : 'weapon clips', root.listAnimations().map((a) => a.getName()).join())
  process.exit(0)
}

// ---------------------------------------------------------------- one draw call, game scale
if (!bodySrc) await doc.transform(F.palette({ min: 2, blockSize: 4 }))
const meshNodes = root.listNodes().filter((n) => n.getMesh())
const joined = F.joinPrimitives(meshNodes.flatMap((n) => n.getMesh().listPrimitives()))
meshNodes[0].setMesh(doc.createMesh(NAME).addPrimitive(joined)).setName(NAME)
meshNodes.slice(1).forEach((n) => n.dispose())
for (const t of root.listTextures()) t.setName(NAME.toLowerCase() + '_' + (t.getName() || 'palette'))
const scene = root.listScenes()[0]
const top = doc.createNode(NAME + '_Root').setScale([SCALE, SCALE, SCALE])
for (const child of scene.listChildren()) top.addChild(child)
scene.addChild(top)
await doc.transform(F.prune({ keepLeaves: true }), F.dedup(), F.meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10 }))
await io.write(out, doc)
console.log('clips', root.listAnimations().map((a) => a.getName()).join())
