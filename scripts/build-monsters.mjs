#!/usr/bin/env node
/**
 * Builds the game versions of the monsters in scripts/assets/MonsterPack.zip (Goblin,
 * UndeadKnight, CrystalWolf):
 *   - fewer triangles (they spawn in packs), 1024 px webp texture, meshopt compression
 *   - drops KHR_materials_specular, which would make three.js use the costlier physical shader
 *   - adds hand nodes the game hangs weapons on: `Grip_blade` (right), `Grip_bow` (left)
 *   - adds the Goblin's `Shoot_Bow` clip, which the pack does not have
 *   - makes the Forest and Frostfang wolves from the CrystalWolf: no crystals, new fur and eyes
 *
 * Usage: node scripts/build-monsters.mjs [--plain <dir>]
 * `--plain` also writes uncompressed copies for checking in Blender. Model files are cached by
 * url, so raise the version in OUT (and in assetManifest.ts) on every rebuild.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import * as F from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import * as THREE from 'three'

const ZIP = 'scripts/assets/MonsterPack.zip'
const OUT = 'public/models/riftborn'
const BLADE_LEAN = 1.0
/** Fur colour at full light, how far the dark paint is lifted, and the eye colour. */
const FOREST_COAT = { fur: [235, 190, 148], gain: 1.75, gamma: 0.92, eye: (r, g, b) => [r, Math.min(255, g + r * 0.5), Math.round(b * 0.4)] }
const FROST_COAT = { fur: [112, 164, 222], gain: 2.1, gamma: 0.95, eye: (r, g) => [Math.round(g * 0.6), Math.round(r * 0.8), r] }
const MONSTERS = [
  { src: 'Goblin/Goblin.glb', out: 'Monster_Goblin_v1.glb', tris: 7000, blade: 0.36, bow: 0.62 },
  { src: 'UndeadKnight/UndeadKnight.glb', out: 'Monster_UndeadKnight_v1.glb', tris: 8000, blade: 0.98 },
  { src: 'CrystalWolf/CrystalWolf.glb', out: 'Monster_CrystalWolf_v1.glb', tris: 7500 },
  { src: 'CrystalWolf/CrystalWolf.glb', out: 'Monster_ForestWolf_v1.glb', tris: 7000, coat: FOREST_COAT },
  { src: 'CrystalWolf/CrystalWolf.glb', out: 'Monster_FrostWolf_v2.glb', tris: 7000, coat: FROST_COAT },
]

/** Reads one file out of a zip (stored or deflated). */
function unzip(zip, name) {
  let p = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  const count = zip.readUInt16LE(p + 10)
  p = zip.readUInt32LE(p + 16)
  for (let i = 0; i < count; i++) {
    const [nameLen, extraLen, commentLen] = [28, 30, 32].map((o) => zip.readUInt16LE(p + o))
    if (zip.toString('utf8', p + 46, p + 46 + nameLen) === name) {
      const local = zip.readUInt32LE(p + 42)
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const data = zip.subarray(start, start + zip.readUInt32LE(p + 20))
      return zip.readUInt16LE(p + 10) === 0 ? data : zlib.inflateRawSync(data)
    }
    p += 46 + nameLen + extraLen + commentLen
  }
  throw new Error(`${name} is not in ${ZIP}`)
}

/** A copy of the skeleton as three.js objects, standing in the first frame of `clip`. */
function poseSkeleton(doc, clip) {
  const objs = new Map()
  for (const n of doc.getRoot().listNodes()) {
    const o = new THREE.Object3D()
    o.name = n.getName()
    o.position.fromArray(n.getTranslation())
    o.quaternion.fromArray(n.getRotation())
    o.scale.fromArray(n.getScale())
    objs.set(n, o)
  }
  for (const [n, o] of objs) for (const c of n.listChildren()) o.add(objs.get(c))
  const anim = doc.getRoot().listAnimations().find((a) => a.getName() === clip)
  for (const ch of anim.listChannels()) {
    const o = objs.get(ch.getTargetNode())
    const v = ch.getSampler().getOutput().getElement(0, [])
    if (ch.getTargetPath() === 'rotation') o.quaternion.fromArray(v)
    else if (ch.getTargetPath() === 'translation') o.position.fromArray(v)
  }
  const by = Object.fromEntries([...objs].map(([, o]) => [o.name, o]))
  const roots = [...objs.values()].filter((o) => !o.parent)
  const refresh = () => roots.forEach((r) => r.updateMatrixWorld(true))
  refresh()
  return { by, refresh }
}

const wPos = (o) => o.getWorldPosition(new THREE.Vector3())
const wRot = (o) => o.getWorldQuaternion(new THREE.Quaternion())

/** Turns a bone by a world-space rotation. */
function turn(skel, name, q) {
  const o = skel.by[name]
  o.quaternion.copy(wRot(o.parent).invert().multiply(q).multiply(wRot(o)))
  skel.refresh()
}
/** Points a bone at a world direction, measured to the joint `tip`. */
function aim(skel, name, tip, dir) {
  const from = wPos(skel.by[tip]).sub(wPos(skel.by[name])).normalize()
  turn(skel, name, new THREE.Quaternion().setFromUnitVectors(from, dir.clone().normalize()))
}

/** Full draw: left shoulder and bow arm toward the target (+Z), right hand at the chin. */
function drawPose(doc, pull) {
  const s = poseSkeleton(doc, 'Idle')
  const yaw = (a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)
  turn(s, 'Spine', yaw(-0.4))
  turn(s, 'Chest', yaw(-0.55))
  turn(s, 'Head', yaw(0.85))
  const fwd = new THREE.Vector3(0.05, 0.08, 1)
  aim(s, 'UpperArm_L', 'LowerArm_L', fwd)
  aim(s, 'LowerArm_L', 'Hand_L', fwd)
  aim(s, 'Hand_L', 'Middle1_L', fwd)
  aim(s, 'UpperArm_R', 'LowerArm_R', new THREE.Vector3(-0.85, 0.1, pull ? -0.45 : 0.35))
  const bowHand = wPos(s.by.Hand_L)
  const nock = wPos(s.by.Head).add(new THREE.Vector3(-0.1, 0.02, pull ? 0.12 : 0.2))
  if (!pull) nock.lerp(bowHand, 0.55)
  aim(s, 'LowerArm_R', 'Hand_R', nock.sub(wPos(s.by.LowerArm_R)))
  return s
}

const SHOOT = [
  [0, 'idle'],
  [0.14, 'nock'],
  [0.34, 'draw'],
  [0.4, 'draw'],
  [0.56, 'nock'],
  [0.85, 'idle'],
]
const SHOOT_BONES = ['Spine', 'Chest', 'Head', 'UpperArm_L', 'LowerArm_L', 'Hand_L', 'UpperArm_R', 'LowerArm_R']

function addShootClip(doc) {
  const poses = { idle: poseSkeleton(doc, 'Idle'), nock: drawPose(doc, false), draw: drawPose(doc, true) }
  const buffer = doc.getRoot().listBuffers()[0]
  const idle = doc.getRoot().listAnimations().find((a) => a.getName() === 'Idle')
  const clip = doc.createAnimation('Shoot_Bow')
  const add = (node, pathName, times, values, type) => {
    const sampler = doc
      .createAnimationSampler()
      .setInput(doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer))
      .setOutput(doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer))
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(pathName).setSampler(sampler))
  }
  for (const ch of idle.listChannels()) {
    const node = ch.getTargetNode()
    const p = ch.getTargetPath()
    const out = ch.getSampler().getOutput()
    if (p === 'rotation' && SHOOT_BONES.includes(node.getName())) {
      const keys = SHOOT.map(([, pose]) => poses[pose].by[node.getName()].quaternion.clone())
      // keep neighbouring keys on the same side, or the slerp takes the long way round
      keys.forEach((q, i) => i && q.dot(keys[i - 1]) < 0 && q.set(-q.x, -q.y, -q.z, -q.w))
      add(node, p, SHOOT.map(([t]) => t), keys.flatMap((q) => q.toArray()), 'VEC4')
    } else {
      const v = out.getElement(0, [])
      add(node, p, [0, 0.85], [...v, ...v], out.getType())
    }
  }
}

/** An ordinary wolf: takes the crystals off and repaints the black-violet fur. */
async function repaintWolf(doc, coat) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) if (p.getMaterial().getName().endsWith('_Crystal')) p.dispose()
  }
  const tex = doc.getRoot().listTextures()[0]
  const { data, info } = await sharp(tex.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let i = 0; i < data.length; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    if (r > b * 1.35 && r > 70) {
      // Eyes; tongue, gums, teeth and claws stay as painted
      if (r > 185 && g < 130) data.set(coat.eye(r, g, b), i)
      continue
    }
    // Crystal stains left in the coat count as plain fur
    const violet = b > g * 1.45 && b > 90
    const l = violet ? 0.3 : (0.3 * r + 0.59 * g + 0.11 * b) / 255
    const v = Math.min(1, coat.gain * l ** coat.gamma)
    data.set(coat.fur.map((c) => Math.round(v * c)), i)
  }
  tex.setImage(await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer()).setMimeType('image/png')
}

function addGrip(doc, name, socket, quat, scale) {
  const node = doc.createNode(name).setRotation(quat.toArray()).setScale([scale, scale, scale])
  doc.getRoot().listNodes().find((n) => n.getName() === socket).addChild(node)
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO()
  .setLogger(new Logger(Logger.Verbosity.WARN))
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const zip = fs.readFileSync(ZIP)
const plainDir = process.argv.includes('--plain') ? process.argv[process.argv.indexOf('--plain') + 1] : null
const countTris = (doc) =>
  doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0)

for (const m of MONSTERS) {
  const doc = await io.readBinary(new Uint8Array(unzip(zip, m.src)))
  doc.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'KHR_materials_specular')?.dispose()
  if (m.coat) await repaintWolf(doc, m.coat)
  if (m.blade) {
    // Socket +Z leaves the fist on the thumb side and +Y points past the knuckles: the blade (its
    // own +Y) leans between them, so it is held forward and leads the hand through a swing
    const flat = new THREE.Vector3(1, 0, 0)
    const blade = new THREE.Vector3(0, Math.sin(BLADE_LEAN), Math.cos(BLADE_LEAN))
    const frame = new THREE.Matrix4().makeBasis(blade.clone().cross(flat), blade, flat)
    addGrip(doc, 'Grip_blade', 'Socket_R', new THREE.Quaternion().setFromRotationMatrix(frame), m.blade)
  }
  if (m.bow) {
    // At full draw the bow stands upright (its length is +X) with the arrow (+Z) toward the target
    const upright = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1))
    const socket = wRot(drawPose(doc, true).by.Socket_L)
    addGrip(doc, 'Grip_bow', 'Socket_L', socket.invert().multiply(new THREE.Quaternion().setFromRotationMatrix(upright)), m.bow)
    addShootClip(doc)
  }
  const before = countTris(doc)
  await doc.transform(
    F.weld(),
    F.simplify({ simplifier: MeshoptSimplifier, ratio: m.tris / before, error: 0.02 }),
    F.resample(),
    F.prune({ keepLeaves: true }),
    F.dedup(),
    F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }),
  )
  if (plainDir) await io.write(path.join(plainDir, m.out), doc)
  await doc.transform(F.meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10 }))
  const file = path.join(OUT, m.out)
  await io.write(file, doc)
  console.log(`${m.out}: ${before} -> ${countTris(doc)} triangles, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`)
}
