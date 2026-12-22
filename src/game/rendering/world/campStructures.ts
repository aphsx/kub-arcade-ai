import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PropAssetKey, TownV2AssetKey } from '@/game/assets/assetManifest'
import {
  BOSS_LAIRS,
  WORLD_CAMPS,
  type BossLair,
  type CampKind,
  type CampSpec,
} from '@/game/data/zones'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type { WorldBuilderContext } from './biomes'

/**
 * Camp and lair structures, one builder per `CampKind` (data/zones.ts WORLD_CAMPS / BOSS_LAIRS).
 *
 * Every builder works in the camp's local frame: +lz is the camp's back (tents, walls, wreck),
 * -lz its open front, (0,0) the centre where the monsters stand. Procedural pieces are merged
 * into one mesh per material per camp (a camp costs ~4-8 draw calls), materials are shared by
 * every camp, and kit GLBs are only used where the game already loads them.
 */

// --------------------------------------------------------------------------- materials
type MatKey =
  | 'wood' | 'woodDark' | 'plank' | 'hide' | 'hideDark' | 'canvas' | 'canvasRed' | 'canvasBlue'
  | 'canvasSand' | 'clothBlack' | 'clothGreen' | 'clothCrimson' | 'clothViolet' | 'bone' | 'rope'
  | 'stone' | 'stoneMoss' | 'stoneDark' | 'sandstone' | 'sandstoneDark' | 'obsidian' | 'iron'
  | 'gold' | 'ember' | 'voidGlow' | 'ice' | 'snow' | 'dirt' | 'ore' | 'mythril' | 'void' | 'shroom' | 'hull'

const MAT_SPECS: Record<MatKey, { c: number; e?: number; ei?: number; r?: number; m?: number; basic?: boolean; side?: boolean }> = {
  wood: { c: 0x7a4f2c },
  woodDark: { c: 0x4e3220 },
  plank: { c: 0x9a7246 },
  hull: { c: 0x7d5a38, side: true },
  hide: { c: 0x9b7650 },
  hideDark: { c: 0x6e5034 },
  canvas: { c: 0xe8dcbc },
  canvasRed: { c: 0xb4483a },
  canvasBlue: { c: 0x3f5f8f },
  canvasSand: { c: 0xd9b77e },
  clothBlack: { c: 0x232229, side: true },
  clothGreen: { c: 0x4f7a2a, side: true },
  clothCrimson: { c: 0x8f1f24, side: true },
  clothViolet: { c: 0x5b2a86, side: true },
  bone: { c: 0xede3c8, r: 0.7 },
  rope: { c: 0xc7ad7c },
  stone: { c: 0x8f949b },
  stoneMoss: { c: 0x7d9478 },
  stoneDark: { c: 0x5d6168 },
  sandstone: { c: 0xd4a76c },
  sandstoneDark: { c: 0xa9794a },
  obsidian: { c: 0x2b2438, e: 0x3b1670, ei: 0.25, r: 0.35, m: 0.2 },
  iron: { c: 0x5b6168, r: 0.5, m: 0.6 },
  gold: { c: 0xf2c14e, r: 0.35, m: 0.7 },
  ember: { c: 0xff8a3d, basic: true },
  voidGlow: { c: 0xc084fc, basic: true },
  ice: { c: 0xbfe6ff, e: 0x38bdf8, ei: 0.45, r: 0.2, m: 0.1 },
  snow: { c: 0xf4f8ff, r: 0.95 },
  dirt: { c: 0x6e5238 },
  ore: { c: 0x6c6f75 },
  mythril: { c: 0x7fb8ff, e: 0x2563eb, ei: 0.35, r: 0.3, m: 0.4 },
  void: { c: 0x0b0710, basic: true },
  shroom: { c: 0xa7f3d0, basic: true },
}

const mats = new Map<MatKey, THREE.Material>()
function mat(k: MatKey): THREE.Material {
  let m = mats.get(k)
  if (m) return m
  const s = MAT_SPECS[k]
  if (s.basic) {
    m = new THREE.MeshBasicMaterial({ color: s.c })
  } else {
    m = new THREE.MeshStandardMaterial({
      color: s.c,
      roughness: s.r ?? 0.86,
      metalness: s.m ?? 0,
      emissive: s.e ?? 0x000000,
      emissiveIntensity: s.ei ?? 0,
      flatShading: true,
      side: s.side ? THREE.DoubleSide : THREE.FrontSide,
    })
  }
  mats.set(k, m)
  return m
}

// --------------------------------------------------------------------------- kit
const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler(0, 0, 0, 'YXZ')
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()

interface Xf {
  /** Local position; y is above the ground at that point unless `abs` is set. */
  x: number
  y?: number
  z: number
  ry?: number
  rx?: number
  rz?: number
  sx?: number
  sy?: number
  sz?: number
  /** y is above the camp centre's ground, not the local ground (for decks and platforms). */
  flat?: boolean
}

/** Collects procedural parts of one camp in its local frame and merges them per material. */
class Kit {
  private parts = new Map<MatKey, THREE.BufferGeometry[]>()
  readonly ctx: WorldBuilderContext
  readonly cx: number
  readonly cz: number
  readonly rot: number
  readonly baseY: number
  private readonly cs: number
  private readonly sn: number

  constructor(ctx: WorldBuilderContext, cx: number, cz: number, rot: number) {
    this.ctx = ctx
    this.cx = cx
    this.cz = cz
    this.rot = rot
    this.baseY = getTerrainHeight(cx, cz)
    this.cs = Math.cos(rot)
    this.sn = Math.sin(rot)
  }

  /** Local -> world XZ. */
  wx(lx: number, lz: number): number {
    return this.cx + lx * this.cs + lz * this.sn
  }
  wz(lx: number, lz: number): number {
    return this.cz - lx * this.sn + lz * this.cs
  }
  groundY(lx: number, lz: number): number {
    return getTerrainHeight(this.wx(lx, lz), this.wz(lx, lz))
  }

  add(k: MatKey, geo: THREE.BufferGeometry, t: Xf): void {
    const wx = this.wx(t.x, t.z)
    const wz = this.wz(t.x, t.z)
    const y = (t.flat ? this.baseY : getTerrainHeight(wx, wz)) + (t.y ?? 0)
    _e.set(t.rx ?? 0, this.rot + (t.ry ?? 0), t.rz ?? 0, 'YXZ')
    _q.setFromEuler(_e)
    _m.compose(_p.set(wx, y, wz), _q, _s.set(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1))
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_m)
    geo.dispose()
    let list = this.parts.get(k)
    if (!list) this.parts.set(k, (list = []))
    list.push(g)
  }

  block(lx: number, lz: number, r: number): void {
    this.ctx.addObstacle(this.wx(lx, lz), this.wz(lx, lz), r)
  }

  /** Kit GLB placed in the camp frame (null when the pack is not loaded). */
  asset(key: PropAssetKey, scale: number, t: Xf, block = 0): THREE.Object3D | null {
    const o = this.ctx.cloneAsset(key, scale)
    return o ? this.placeObj(o, t, block) : null
  }
  town(key: TownV2AssetKey, scale: number, t: Xf, block = 0): THREE.Object3D | null {
    const o = this.ctx.loadTownModel?.(key) ?? null
    if (!o) return null
    o.scale.multiplyScalar(scale)
    return this.placeObj(o, t, block)
  }
  private placeObj(o: THREE.Object3D, t: Xf, block: number): THREE.Object3D {
    const wx = this.wx(t.x, t.z)
    const wz = this.wz(t.x, t.z)
    o.position.set(wx, (t.flat ? this.baseY : getTerrainHeight(wx, wz)) + (t.y ?? 0), wz)
    o.rotation.set(t.rx ?? 0, this.rot + (t.ry ?? 0), t.rz ?? 0, 'YXZ')
    this.ctx.scene.add(o)
    if (block > 0) this.block(t.x, t.z, block)
    return o
  }

  /** Instanced boulder (blocks movement like the wilds rocks). */
  rock(lx: number, lz: number, scale: number, variant: number, tint?: number, sink = 0.14): void {
    const keys: PropAssetKey[] = ['rock_a', 'rock_b', 'rock_c', 'rock_tall', 'rock_tall2', 'rock_tall3']
    const wx = this.wx(lx, lz)
    const wz = this.wz(lx, lz)
    this.ctx.instancer.add({
      key: keys[((variant % keys.length) + keys.length) % keys.length],
      x: wx,
      y: getTerrainHeight(wx, wz) - Math.min(0.8, scale * sink),
      z: wz,
      rotY: variant * 1.37 + this.rot,
      scale,
      colorHex: tint,
      sway: false,
      canopyFade: false,
      castShadow: true,
    })
    this.ctx.addObstacle(wx, wz, Math.min(3.4, scale * 0.42))
  }

  bush(lx: number, lz: number, scale: number, variant: number, tint?: number): void {
    const wx = this.wx(lx, lz)
    const wz = this.wz(lx, lz)
    this.ctx.instancer.add({
      key: variant % 2 === 0 ? 'bush' : 'bush_sm',
      x: wx,
      y: getTerrainHeight(wx, wz) - 0.12,
      z: wz,
      rotY: variant * 0.9,
      scale,
      colorHex: tint,
      sway: true,
      canopyFade: false,
      castShadow: false,
    })
  }

  campfire(lx: number, lz: number, scale = 3.0, phase = 0): void {
    const fire = this.asset('campfire', scale, { x: lx, z: lz })
    if (fire) this.ctx.animatedProps.push({ mesh: fire, kind: 'flame', phase })
    this.block(lx, lz, 1.2)
  }

  build(): void {
    for (const [k, list] of this.parts) {
      if (list.length === 0) continue
      const merged = mergeGeometries(list, false)
      for (const g of list) g.dispose()
      if (!merged) continue
      merged.computeBoundingSphere()
      const mesh = new THREE.Mesh(merged, mat(k))
      const basic = MAT_SPECS[k].basic === true
      mesh.castShadow = !basic
      mesh.receiveShadow = !basic
      mesh.name = `camp_${k}`
      this.ctx.scene.add(mesh)
    }
    this.parts.clear()
  }
}

// --------------------------------------------------------------------------- shared pieces
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const cyl = (rt: number, rb: number, h: number, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg)
const cone = (r: number, h: number, seg = 6) => new THREE.ConeGeometry(r, h, seg)
const ball = (r: number, ws = 6, hs = 4) => new THREE.SphereGeometry(r, ws, hs)
const crystal = (r: number) => new THREE.OctahedronGeometry(r, 0)

/** Deterministic 0..1 per camp + index (no shared noise state). */
function h01(seed: number, i: number): number {
  const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453
  return v - Math.floor(v)
}

/** Sharpened log stake, leaning outward from the camp centre. */
function stake(k: Kit, lx: number, lz: number, h: number, lean: number, m: MatKey = 'wood'): void {
  const a = Math.atan2(lx, lz)
  k.add(m, cyl(0.2, 0.24, h, 6), { x: lx, z: lz, y: h / 2 - 0.15, ry: a, rx: lean })
  k.add(m, cone(0.2, 0.55, 6), { x: lx + Math.sin(a) * lean * h, z: lz + Math.cos(a) * lean * h, y: h + 0.1, ry: a, rx: lean })
}

/** Stake palisade on an arc (angles in the camp frame, 0 = straight back). */
function palisade(k: Kit, r: number, a0: number, a1: number, h: number, seed: number, gap = 0.95): void {
  const step = gap / r
  let i = 0
  for (let a = a0; a <= a1; a += step, i++) {
    const rr = r + (h01(seed, i) - 0.5) * 0.4
    const lx = Math.sin(a) * rr
    const lz = Math.cos(a) * rr
    stake(k, lx, lz, h * (0.82 + h01(seed + 3, i) * 0.3), 0.06 + h01(seed + 5, i) * 0.08)
    if (i % 2 === 0) k.block(lx, lz, 0.75)
  }
}

/** Hide teepee: cone + poles poking out of the top + dark door flap. */
function teepee(k: Kit, lx: number, lz: number, r: number, h: number, m: MatKey, ry: number): void {
  k.add(m, cone(r, h, 7), { x: lx, z: lz, y: h / 2 - 0.05, ry })
  for (let i = 0; i < 3; i++) {
    const a = ry + (i / 3) * Math.PI * 2
    k.add('woodDark', cyl(0.06, 0.08, 1.3, 4), { x: lx + Math.sin(a) * 0.14, z: lz + Math.cos(a) * 0.14, y: h + 0.35, rx: 0.3, ry: a })
  }
  k.add('void', box(0.9, 1.3, 0.1), { x: lx + Math.sin(ry) * -r * 0.62, z: lz + Math.cos(ry) * -r * 0.62, y: 0.65, ry, rx: -0.42 })
  k.block(lx, lz, r * 0.85)
}

/** Triangular-prism canvas tent along its local z (open end facing -z). */
function aTent(k: Kit, lx: number, lz: number, w: number, d: number, h: number, m: MatKey, ry: number): void {
  const shape = new THREE.Shape()
  shape.moveTo(-w / 2, 0)
  shape.lineTo(w / 2, 0)
  shape.lineTo(0, h)
  shape.closePath()
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false })
  g.translate(0, 0, -d / 2)
  k.add(m, g, { x: lx, z: lz, y: -0.02, ry })
  k.add('woodDark', cyl(0.06, 0.06, d + 0.6, 4), { x: lx, z: lz, y: h + 0.02, ry, rx: Math.PI / 2 })
  k.add('void', box(w * 0.42, h * 0.55, 0.06), { x: lx - Math.sin(ry) * (d / 2 + 0.02), z: lz - Math.cos(ry) * (d / 2 + 0.02), y: h * 0.27, ry })
  k.block(lx, lz, Math.max(w, d) * 0.48)
}

/** Four posts + sagging cloth roof. */
function canopy(k: Kit, lx: number, lz: number, w: number, d: number, h: number, m: MatKey, ry: number): void {
  const c = Math.cos(ry)
  const s = Math.sin(ry)
  for (const [px, pz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
    k.add('wood', cyl(0.08, 0.1, h + (pz > 0 ? 0.4 : 0), 5), { x: lx + px * c + pz * s, z: lz - px * s + pz * c, y: (h + (pz > 0 ? 0.4 : 0)) / 2 })
  }
  k.add(m, box(w + 0.4, 0.06, d + 0.3), { x: lx, z: lz, y: h + 0.2, ry, rx: -0.09 })
}

function banner(k: Kit, lx: number, lz: number, h: number, cloth: MatKey, ry = 0): void {
  k.add('woodDark', cyl(0.07, 0.09, h, 5), { x: lx, z: lz, y: h / 2 })
  k.add('woodDark', cyl(0.05, 0.05, 1.3, 4), { x: lx, z: lz, y: h - 0.25, ry, rz: Math.PI / 2 })
  k.add(cloth, box(1.15, 1.8, 0.04), { x: lx, z: lz, y: h - 1.2, ry })
  k.block(lx, lz, 0.4)
}

function skull(k: Kit, lx: number, lz: number, y: number, ry: number, s = 1): void {
  k.add('bone', ball(0.32 * s, 6, 5), { x: lx, z: lz, y, ry, sy: 0.9 })
  k.add('bone', box(0.34 * s, 0.16 * s, 0.3 * s), { x: lx + Math.sin(ry) * -0.08, z: lz + Math.cos(ry) * -0.08, y: y - 0.24 * s, ry })
  k.add('void', box(0.1 * s, 0.1 * s, 0.05), { x: lx + Math.sin(ry) * -0.3 * s + Math.cos(ry) * 0.12 * s, z: lz + Math.cos(ry) * -0.3 * s - Math.sin(ry) * 0.12 * s, y: y + 0.02, ry })
  k.add('void', box(0.1 * s, 0.1 * s, 0.05), { x: lx + Math.sin(ry) * -0.3 * s - Math.cos(ry) * 0.12 * s, z: lz + Math.cos(ry) * -0.3 * s + Math.sin(ry) * 0.12 * s, y: y + 0.02, ry })
}

/** Goblin skull totem: pole, stacked skulls, horns. */
function totem(k: Kit, lx: number, lz: number, ry: number): void {
  k.add('woodDark', cyl(0.14, 0.2, 3.6, 6), { x: lx, z: lz, y: 1.8 })
  skull(k, lx, lz, 3.0, ry, 1.15)
  skull(k, lx, lz, 2.25, ry + 0.4, 0.9)
  for (const side of [-1, 1]) {
    k.add('bone', cone(0.1, 0.7, 5), { x: lx + Math.cos(ry) * side * 0.38, z: lz - Math.sin(ry) * side * 0.38, y: 3.35, rz: -side * 0.9, ry })
  }
  k.add('clothGreen', box(0.7, 0.9, 0.04), { x: lx, z: lz, y: 1.25, ry })
  k.block(lx, lz, 0.45)
}

function bones(k: Kit, lx: number, lz: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const a = h01(seed, i) * Math.PI * 2
    const d = 0.3 + h01(seed + 1, i) * 1.4
    k.add('bone', cyl(0.06, 0.07, 0.8 + h01(seed + 2, i) * 0.5, 4), {
      x: lx + Math.cos(a) * d,
      z: lz + Math.sin(a) * d,
      y: 0.07,
      ry: h01(seed + 3, i) * 6,
      rz: Math.PI / 2,
    })
  }
  skull(k, lx, lz, 0.25, h01(seed, 9) * 6, 0.8)
}

/** Spit roast over the fire. */
function spit(k: Kit, lx: number, lz: number, ry: number): void {
  for (const side of [-1, 1]) {
    const px = lx + Math.cos(ry) * side * 1.3
    const pz = lz - Math.sin(ry) * side * 1.3
    k.add('woodDark', cyl(0.06, 0.07, 1.6, 4), { x: px, z: pz, y: 0.8 })
  }
  k.add('woodDark', cyl(0.04, 0.04, 2.9, 4), { x: lx, z: lz, y: 1.5, ry, rz: Math.PI / 2 })
  k.add('hideDark', ball(0.38, 6, 4), { x: lx, z: lz, y: 1.45, ry, sx: 1.6, sy: 0.8 })
}

/** Raised lookout: 4 posts, platform, railing, pointed roof. */
function lookout(k: Kit, lx: number, lz: number, h: number, roof: MatKey, ry: number): void {
  const half = 1.25
  const c = Math.cos(ry)
  const s = Math.sin(ry)
  for (const [px, pz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
    k.add('wood', cyl(0.13, 0.17, h + 1.6, 5), { x: lx + px * c + pz * s, z: lz - px * s + pz * c, y: (h + 1.6) / 2 })
  }
  k.add('plank', box(3.1, 0.22, 3.1), { x: lx, z: lz, y: h, ry })
  for (const [px, pz, w, d] of [[0, -half, 2.8, 0.1], [0, half, 2.8, 0.1], [-half, 0, 0.1, 2.8], [half, 0, 0.1, 2.8]]) {
    k.add('wood', box(w, 0.12, d), { x: lx + px * c + pz * s, z: lz - px * s + pz * c, y: h + 0.75, ry })
  }
  k.add(roof, cone(2.4, 1.6, 4), { x: lx, z: lz, y: h + 2.4, ry: ry + Math.PI / 4 })
  // ladder
  k.add('wood', box(0.08, h, 0.08), { x: lx - s * -half * 1.3 - c * 0.3, z: lz - c * -half * 1.3 + s * 0.3, y: h / 2, ry, rx: 0.16 })
  k.add('wood', box(0.08, h, 0.08), { x: lx - s * -half * 1.3 + c * 0.3, z: lz - c * -half * 1.3 - s * 0.3, y: h / 2, ry, rx: 0.16 })
  k.block(lx, lz, 2.0)
}

/** Upturned rowboat hull (half cylinder). */
function rowboat(k: Kit, lx: number, lz: number, ry: number): void {
  const g = new THREE.CylinderGeometry(0.9, 0.9, 3.6, 10, 1, false, 0, Math.PI)
  k.add('plank', g, { x: lx, z: lz, y: 0.05, ry, rz: Math.PI / 2, sz: 0.55 })
  k.block(lx, lz, 1.3)
}

function barrel(k: Kit, lx: number, lz: number, s = 1): void {
  k.add('wood', cyl(0.42 * s, 0.38 * s, 1.0 * s, 8), { x: lx, z: lz, y: 0.5 * s })
  k.add('iron', cyl(0.44 * s, 0.44 * s, 0.07, 8), { x: lx, z: lz, y: 0.78 * s })
  k.add('iron', cyl(0.44 * s, 0.44 * s, 0.07, 8), { x: lx, z: lz, y: 0.22 * s })
}

function crate(k: Kit, lx: number, lz: number, s: number, ry: number, y = 0): void {
  k.add('plank', box(s, s, s), { x: lx, z: lz, y: y + s / 2, ry })
  k.add('woodDark', box(s + 0.04, 0.1, s + 0.04), { x: lx, z: lz, y: y + s * 0.5, ry })
}

/** Curved ribs (ship hull or giant ribcage) along local z. */
function ribs(k: Kit, lx: number, lz: number, n: number, len: number, r: number, m: MatKey, ry: number, roll: number): void {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5
    const rr = r * (1 - Math.abs(t) * 0.55)
    const g = new THREE.TorusGeometry(rr, 0.16, 4, 9, Math.PI * (0.78 - Math.abs(t) * 0.2))
    g.rotateZ(Math.PI * 0.11)
    k.add(m, g, { x: lx + Math.sin(ry) * t * len, z: lz + Math.cos(ry) * t * len, y: rr * 0.55, ry: ry + Math.PI / 2, rz: roll })
  }
  k.add(m, box(0.35, 0.3, len * 1.05), { x: lx, z: lz, y: 0.12, ry })
}

function pillar(k: Kit, lx: number, lz: number, h: number, w: number, m: MatKey, broken: boolean, seed: number): void {
  k.add(m, box(w * 1.3, 0.35, w * 1.3), { x: lx, z: lz, y: 0.17 })
  k.add(m, box(w, h, w), { x: lx, z: lz, y: h / 2 + 0.3, ry: h01(seed, 1) * 0.2 })
  if (!broken) k.add(m, box(w * 1.25, 0.3, w * 1.25), { x: lx, z: lz, y: h + 0.45 })
  else k.add(m, box(w * 0.9, 0.5, w * 0.7), { x: lx + 0.9, z: lz + 0.5, y: 0.25, ry: h01(seed, 2) * 3, rz: 0.4 })
  k.block(lx, lz, w * 0.75)
}

function obelisk(k: Kit, lx: number, lz: number, h: number, w: number, m: MatKey, cap: MatKey): void {
  const g = new THREE.CylinderGeometry(w * 0.48, w * 0.72, h, 4)
  k.add(m, g, { x: lx, z: lz, y: h / 2, ry: Math.PI / 4 })
  k.add(cap, cone(w * 0.5, w * 0.8, 4), { x: lx, z: lz, y: h + w * 0.4, ry: Math.PI / 4 })
  k.block(lx, lz, w * 0.6)
}

function emberBowl(k: Kit, lx: number, lz: number, h: number, stone: MatKey, glow: MatKey = 'ember'): void {
  k.add(stone, cyl(0.22, 0.32, h, 6), { x: lx, z: lz, y: h / 2 })
  k.add(stone, cyl(0.65, 0.35, 0.45, 7), { x: lx, z: lz, y: h + 0.2 })
  k.add(glow, cone(0.48, 0.9, 6), { x: lx, z: lz, y: h + 0.75 })
  k.block(lx, lz, 0.6)
}

function shardRing(k: Kit, lx: number, lz: number, r: number, n: number, h: number, m: MatKey, seed: number): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + h01(seed, i) * 0.4
    const hh = h * (0.6 + h01(seed + 1, i) * 0.6)
    k.add(m, crystal(0.9), {
      x: lx + Math.sin(a) * r,
      z: lz + Math.cos(a) * r,
      y: hh * 0.45,
      ry: a,
      rx: 0.25,
      sx: 0.7,
      sy: hh * 0.6,
      sz: 0.7,
    })
    k.block(lx + Math.sin(a) * r, lz + Math.cos(a) * r, 0.9)
  }
}

function snowMound(k: Kit, lx: number, lz: number, r: number): void {
  k.add('snow', ball(r, 7, 4), { x: lx, z: lz, y: -r * 0.55, sy: 0.55 })
}

function crates(k: Kit, lx: number, lz: number, ry: number): void {
  if (!k.town('kk_crates_stacked', 1.05, { x: lx, z: lz, ry }, 1.15)) {
    crate(k, lx, lz, 1.0, ry)
    crate(k, lx + 0.6, lz + 0.9, 0.8, ry + 0.4)
    k.block(lx, lz, 1.1)
  }
}

function barrels(k: Kit, lx: number, lz: number, ry: number): void {
  if (!k.town('kk_barrel_small_stack', 1.05, { x: lx, z: lz, ry }, 1.0)) {
    barrel(k, lx, lz)
    barrel(k, lx + 0.9, lz + 0.3)
    k.block(lx, lz, 1.0)
  }
}

// --------------------------------------------------------------------------- camp kinds
type Builder = (k: Kit, seed: number, big: boolean) => void

const goblinCamp: Builder = (k, seed, big) => {
  k.campfire(0, 0, 3.0, seed)
  spit(k, 0, 0, 0.3)
  teepee(k, 0, 6.2, 2.5, 3.8, 'hide', 0)
  teepee(k, -5.8, 3.6, 2.0, 3.1, 'hideDark', -0.9)
  if (big) teepee(k, 5.9, 3.4, 2.1, 3.3, 'hide', 0.9)
  palisade(k, 10.5, -1.9, 1.9, 2.4, seed)
  totem(k, -3.6, -4.2, 0)
  banner(k, 3.9, -4.4, 4.2, 'clothGreen')
  bones(k, -6.6, -1.2, 6, seed)
  crates(k, 4.8, 0.6, 0.4)
  barrels(k, -3.0, 8.4, -0.5)
  for (let i = -1; i <= 1; i++) {
    const a = Math.PI + i * 0.6
    k.add('wood', cyl(0.24, 0.28, 2.0, 6), { x: Math.sin(a) * 3.9, z: Math.cos(a) * 3.9, y: 0.24, ry: a, rz: Math.PI / 2 })
  }
  if (big) lookout(k, 7.2, 7.0, 4.2, 'hideDark', 0.3)
}

const den: Builder = (k, seed) => {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3
    if (Math.abs(Math.sin(a / 2)) > 0.97) continue // keep the front open
    const d = 7 + (i % 2) * 1.4
    k.rock(Math.sin(a) * d, Math.cos(a) * d, 2.4 + (i % 3) * 0.4, i)
  }
  bones(k, -2.5, 2.5, 7, seed)
  bones(k, 2.8, -1.0, 5, seed + 7)
  // fallen log the pack sleeps against
  k.add('woodDark', cyl(0.45, 0.55, 6.0, 7), { x: 0.5, z: 4.6, y: 0.4, ry: 1.3, rz: Math.PI / 2 })
  k.block(0.5, 4.6, 1.2)
}

const nest: Builder = (k, seed) => {
  const desert = k.cx > 150 && k.cz > 80
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4
    k.rock(Math.sin(a) * 6.8, Math.cos(a) * 6.8, 1.4 + h01(seed, i) * 0.9, i, desert ? 0xc9955f : 0x6f8a6c)
  }
  if (desert) {
    ribs(k, 3.2, 3.5, 6, 6.5, 2.2, 'bone', 0.7, 0.3)
  } else {
    // egg sacs and web-wrapped bundles
    for (let i = 0; i < 9; i++) {
      const a = h01(seed + 2, i) * Math.PI * 2
      const d = 2.5 + h01(seed + 3, i) * 3
      k.add('bone', ball(0.35 + h01(seed + 4, i) * 0.25, 6, 5), { x: Math.sin(a) * d, z: Math.cos(a) * d + 1.5, y: 0.25, sy: 1.25 })
    }
    k.add('canvas', ball(0.45, 6, 5), { x: -2.4, z: 3.8, y: 0.6, sy: 1.9 })
  }
  bones(k, 1.5, -2.0, 6, seed)
}

const smugglerCamp: Builder = (k, seed) => {
  k.campfire(0, 0, 2.8, seed)
  aTent(k, -4.2, 5.4, 3.4, 4.2, 2.8, 'canvas', -0.25)
  aTent(k, 3.9, 5.8, 3.0, 3.6, 2.5, 'canvasRed', 0.3)
  banner(k, 0.2, 8.8, 5.4, 'clothBlack')
  skull(k, 0.2, 8.75, 4.55, 0, 0.75)
  barrels(k, 6.6, 2.0, 0.3)
  crates(k, -6.8, 1.6, -0.2)
  barrel(k, 5.5, -1.6)
  rowboat(k, -7.0, -3.4, 0.9)
  // seats + a plank table
  k.add('plank', box(2.2, 0.12, 1.1), { x: 2.8, z: -3.0, y: 0.82, ry: 0.4 })
  for (const sx of [-0.85, 0.85]) k.add('woodDark', box(0.12, 0.8, 0.9), { x: 2.8 + sx * Math.cos(0.4), z: -3.0 - sx * Math.sin(0.4), y: 0.4, ry: 0.4 })
  k.block(2.8, -3.0, 1.0)
  for (let i = 0; i < 4; i++) {
    const a = -1.2 + i * 0.8
    k.add('rope', cyl(0.07, 0.09, 1.3, 4), { x: Math.sin(a) * 9.5, z: Math.cos(a) * 9.5, y: 0.65 })
  }
}

const pirateLair: Builder = (k, seed) => {
  // Captain's shack at the back, open sand arena in front of it
  const sx = 0
  const sz = 10.5
  k.add('plank', box(6.4, 0.3, 4.6), { x: sx, z: sz, y: 0.45, flat: true })
  for (const [px, pz] of [[-3, -2.1], [3, -2.1], [-3, 2.1], [3, 2.1]]) k.add('woodDark', cyl(0.18, 0.2, 1.2, 5), { x: sx + px, z: sz + pz, y: 0.0, flat: true })
  k.add('plank', box(6.0, 2.8, 0.2), { x: sx, z: sz + 2.1, y: 2.0, flat: true })
  k.add('plank', box(0.2, 2.8, 4.2), { x: sx - 3.0, z: sz, y: 2.0, flat: true })
  k.add('plank', box(0.2, 2.8, 4.2), { x: sx + 3.0, z: sz, y: 2.0, flat: true })
  k.add('plank', box(2.0, 2.8, 0.2), { x: sx - 2.0, z: sz - 2.1, y: 2.0, flat: true })
  k.add('plank', box(2.0, 2.8, 0.2), { x: sx + 2.0, z: sz - 2.1, y: 2.0, flat: true })
  k.add('canvasRed', box(7.0, 0.16, 5.4), { x: sx, z: sz + 0.2, y: 3.55, rx: 0.18, flat: true })
  k.block(sx - 1.8, sz, 2.4)
  k.block(sx + 1.8, sz, 2.4)
  banner(k, -5.6, 8.0, 7.0, 'clothBlack')
  skull(k, -5.6, 7.95, 5.95, 0, 0.9)
  // cannons on log carriages facing the sea side
  for (const side of [-1, 1]) {
    const cx = side * 8.2
    k.add('woodDark', box(1.2, 0.5, 1.7), { x: cx, z: 4.0, y: 0.3, ry: side * 0.5 })
    k.add('iron', cyl(0.26, 0.34, 2.3, 8), { x: cx, z: 4.0, y: 0.85, ry: side * 0.5 + Math.PI, rx: Math.PI / 2 - 0.15 })
    k.block(cx, 4.0, 1.1)
  }
  barrels(k, 6.2, 9.4, 0.2)
  crates(k, -8.6, 9.6, 0.5)
  rowboat(k, 10.5, 0.5, 1.2)
  for (const [px, pz] of [[-4, -6], [4.5, -6.5]]) {
    if (!k.town('kk_torch_lit', 1.35, { x: px, z: pz }, 0.4)) k.asset('lantern', 2.0, { x: px, z: pz }, 0.4)
  }
  bones(k, -3.0, -8.0, 5, seed)
}

const wreck: Builder = (k, seed) => {
  // Beached hull lying on its side behind the open sand, bow (narrow end) towards +x
  const roll = 0.55
  k.add('hull', new THREE.CylinderGeometry(1.2, 2.9, 13, 12, 1, true, Math.PI, Math.PI), { x: 0, z: 7.0, y: 1.1, rz: Math.PI / 2, rx: roll })
  k.add('hull', new THREE.CircleGeometry(2.9, 12, Math.PI / 2, Math.PI), { x: -6.5, z: 7.0, y: 1.1, ry: Math.PI / 2, rz: -roll })
  for (let i = 0; i < 5; i++) {
    const t = i / 4 - 0.5
    const rr = 2.9 - (t + 0.5) * 1.5
    const g = new THREE.TorusGeometry(rr + 0.15, 0.13, 4, 9, Math.PI * 0.95)
    g.rotateZ(Math.PI * 1.02)
    k.add('woodDark', g, { x: t * 11, z: 7.0, y: 1.1, ry: Math.PI / 2, rz: -roll })
  }
  k.add('woodDark', box(13.5, 0.4, 0.4), { x: 0, z: 7.0 + Math.sin(roll) * 2.6, y: 1.1 - Math.cos(roll) * 2.6 + 0.3 })
  // snapped mast lying across the sand + torn sail
  k.add('woodDark', cyl(0.22, 0.3, 8.5, 6), { x: -1.0, z: 2.6, y: 0.35, ry: 0.5, rz: Math.PI / 2 })
  k.add('canvas', box(3.2, 0.05, 2.4), { x: -3.4, z: 1.4, y: 0.12, ry: 0.4, rz: 0.12 })
  for (let i = 0; i < 6; i++) {
    const a = h01(seed, i) * Math.PI * 2
    k.add('plank', box(0.35, 0.08, 1.8 + h01(seed + 1, i)), { x: Math.cos(a) * (4 + i), z: Math.sin(a) * 3 - 1, y: 0.05, ry: a })
  }
  barrels(k, 5.8, 2.5, 0.4)
  barrel(k, -6.0, -1.2)
  crate(k, 4.4, -3.4, 1.0, 0.6)
  for (let i = -3; i <= 3; i++) k.block(i * 2, 7.0, 2.2)
  k.block(-1.0, 2.6, 0.6)
}

const shrine: Builder = (k, seed, big) => {
  const m: MatKey = 'stoneMoss'
  // low cracked flagstone floor the skeletons stand on (top ~0.1u above the ground)
  k.add('stone', cyl(5.2, 5.5, 0.3, 8), { x: 0, z: 2.0, y: -0.05, ry: Math.PI / 8, flat: true })
  if (big) k.add(m, cyl(2.4, 2.8, 0.5, 8), { x: 0, z: 4.6, y: 0.1, ry: Math.PI / 8, flat: true })
  // back arch
  pillar(k, -2.4, 7.0, 4.4, 1.0, m, false, seed)
  pillar(k, 2.4, 7.0, 4.4, 1.0, m, false, seed + 1)
  k.add(m, box(6.2, 0.8, 1.2), { x: 0, z: 7.0, y: 5.1 })
  k.add('void', box(3.6, 4.2, 0.2), { x: 0, z: 7.3, y: 2.4 })
  // ring of broken pillars
  for (let i = 0; i < (big ? 6 : 4); i++) {
    const a = -2.0 + (i / ((big ? 6 : 4) - 1)) * 4.0
    pillar(k, Math.sin(a) * 6.4, Math.cos(a) * 6.4 + 1, 1.6 + h01(seed, i) * 2.4, 0.8, m, h01(seed + 4, i) > 0.4, seed + i)
  }
  // fallen column across the front
  k.add(m, cyl(0.45, 0.45, 4.5, 8), { x: -5.0, z: -3.5, y: 0.4, ry: 0.9, rz: Math.PI / 2 })
  k.block(-5.0, -3.5, 1.0)
  for (let i = 0; i < 10; i++) {
    const a = h01(seed + 6, i) * Math.PI * 2
    const d = 4 + h01(seed + 7, i) * 4
    k.add('shroom', ball(0.16 + h01(seed + 8, i) * 0.1, 5, 3), { x: Math.sin(a) * d, z: Math.cos(a) * d, y: 0.12, sy: 0.6 })
  }
  for (let i = 0; i < 4; i++) k.bush(Math.sin(i * 1.7) * 8.5, Math.cos(i * 1.7) * 8.5 + 2, 1.6, i, 0x8cc9b3)
}

const tomb: Builder = (k, seed) => {
  const m: MatKey = 'sandstone'
  // facade at the back with a dark doorway
  k.add(m, box(9.0, 5.6, 2.4), { x: 0, z: 7.0, y: 2.6 })
  k.add('sandstoneDark', box(9.8, 0.9, 2.8), { x: 0, z: 7.0, y: 5.6 })
  k.add('void', box(2.4, 3.4, 0.3), { x: 0, z: 5.75, y: 1.7 })
  for (const side of [-1, 1]) {
    k.add('sandstoneDark', box(1.2, 4.8, 1.2), { x: side * 1.9, z: 5.6, y: 2.4 })
    obelisk(k, side * 5.6, 3.0, 4.6, 0.9, m, 'gold')
  }
  for (let i = 0; i < 3; i++) k.add('sandstoneDark', box(4.2 - i * 0.6, 0.3, 0.9), { x: 0, z: 4.6 - i * 0.9, y: 0.15 + (2 - i) * 0.3 })
  for (let i = -3; i <= 3; i++) k.block(i * 1.4, 7.0, 1.5)
  // urns and buried blocks
  for (let i = 0; i < 5; i++) {
    const a = -1.3 + i * 0.65
    k.add('sandstoneDark', ball(0.45, 7, 5), { x: Math.sin(a) * 4.6, z: Math.cos(a) * 4.6 - 1.5, y: 0.4, sy: 1.15 })
  }
  k.add(m, box(1.6, 1.0, 1.2), { x: -6.0, z: -3.5, y: 0.2, ry: 0.6, rz: 0.2 })
  k.block(-6.0, -3.5, 1.0)
  bones(k, 3.5, -3.0, 5, seed)
}

const caravan: Builder = (k, seed) => {
  // one wagon on its side, one tipped forward, cargo spilt across the sand
  k.asset('cart', 2.85, { x: -4.2, z: 4.8, ry: 0.6, rz: 1.35, y: 0.6 }, 1.8)
  k.asset('cart', 2.85, { x: 4.0, z: 5.4, ry: -0.5, rx: 0.25 }, 1.8)
  canopy(k, 0, 8.5, 3.6, 2.6, 2.6, 'canvasSand', 0)
  k.add('canvasRed', box(2.4, 0.04, 1.6), { x: 1.3, z: 7.6, y: 1.3, rz: 0.9, ry: 0.2 })
  k.block(0, 8.5, 1.8)
  crates(k, 6.8, 1.2, 0.5)
  crate(k, -1.8, 2.4, 0.9, 0.7)
  crate(k, 2.0, -2.8, 0.8, 1.2)
  for (let i = 0; i < 5; i++) {
    const a = h01(seed, i) * Math.PI * 2
    k.add('canvasSand', ball(0.5, 6, 4), { x: Math.cos(a) * (2 + i), z: Math.sin(a) * 2 + 1, y: 0.25, sy: 0.6, sx: 1.2 })
  }
  ribs(k, -7.0, -2.0, 5, 4.5, 1.6, 'bone', 0.9, 0.2)
  barrel(k, -2.6, 6.8)
}

const bridgehead: Builder = (k, seed) => {
  const dark = k.cx < -100
  // cheval-de-frise barricade across the front: crossed sharpened stakes
  for (let i = -3; i <= 3; i++) {
    const lx = i * 1.9
    for (const s of [-1, 1]) {
      k.add(dark ? 'obsidian' : 'wood', cyl(0.13, 0.16, 3.0, 5), { x: lx, z: -6.0, y: 0.9, rz: s * 0.75, ry: 0 })
    }
    k.block(lx, -6.0, 0.9)
  }
  k.add(dark ? 'obsidian' : 'woodDark', cyl(0.14, 0.14, 13.6, 5), { x: 0, z: -6.0, y: 0.9, rz: Math.PI / 2 })
  if (dark) {
    // ruined dark-stone watch post with void braziers
    pillar(k, -5.5, 4.5, 4.8, 1.3, 'stoneDark', false, seed)
    pillar(k, 5.5, 4.5, 3.0, 1.3, 'stoneDark', true, seed + 1)
    k.add('stoneDark', box(4.6, 0.9, 1.4), { x: -3.4, z: 4.5, y: 4.0, rz: -0.25 })
    emberBowl(k, -2.5, -3.6, 1.2, 'stoneDark', 'voidGlow')
    emberBowl(k, 2.5, -3.6, 1.2, 'stoneDark', 'voidGlow')
    banner(k, 0, 6.5, 5.2, 'clothViolet')
  } else {
    lookout(k, 5.2, 4.5, 4.6, 'hideDark', -0.3)
    teepee(k, -4.8, 4.8, 2.0, 3.0, 'hideDark', 0.4)
    k.campfire(-0.5, 1.0, 2.4, seed)
    banner(k, 0, 6.8, 4.8, 'clothCrimson')
    crates(k, -6.5, 1.0, 0.3)
  }
}

const mine: Builder = (k, seed) => {
  // hillside of boulders with a timbered portal cut into it
  for (let i = 0; i < 7; i++) {
    const a = -1.25 + (i / 6) * 2.5
    k.rock(Math.sin(a) * 8.0, Math.cos(a) * 8.0 + 2.0, 3.4 + h01(seed, i) * 1.6, i + 3, 0x7a8390, 0.08)
  }
  const pz = 6.0
  k.add('void', box(3.6, 3.4, 1.6), { x: 0, z: pz + 0.6, y: 1.7 })
  for (const side of [-1, 1]) {
    k.add('wood', box(0.5, 4.0, 0.5), { x: side * 2.1, z: pz, y: 2.0 })
    k.add('wood', box(0.3, 2.4, 0.3), { x: side * 1.55, z: pz - 0.1, y: 3.2, rz: side * -0.6 })
  }
  k.add('wood', box(5.4, 0.55, 0.6), { x: 0, z: pz, y: 4.15 })
  k.block(0, pz + 0.5, 2.6)
  // rails out of the mouth
  for (const side of [-0.6, 0.6]) k.add('iron', box(0.12, 0.12, 13.0), { x: side, z: pz - 6.5, y: 0.1 })
  for (let i = 0; i < 12; i++) k.add('woodDark', box(1.8, 0.12, 0.32), { x: 0, z: pz - 0.6 - i * 1.05, y: 0.04 })
  // ore carts
  for (const [cz, tilt, ore] of [[pz - 4.5, 0, 'ore'], [pz - 10.5, 0.4, 'mythril']] as Array<[number, number, MatKey]>) {
    k.add('woodDark', box(1.4, 0.9, 1.9), { x: tilt ? 0.6 : 0, z: cz, y: 0.75, rz: tilt })
    for (const [wx, wz] of [[-0.75, -0.65], [0.75, -0.65], [-0.75, 0.65], [0.75, 0.65]]) {
      k.add('iron', cyl(0.28, 0.28, 0.12, 8), { x: wx + (tilt ? 0.6 : 0), z: cz + wz, y: 0.28, rz: Math.PI / 2 })
    }
    for (let j = 0; j < 4; j++) k.add(ore, crystal(0.32), { x: (tilt ? 0.6 : 0) + (j - 1.5) * 0.3, z: cz + (j % 2) * 0.3, y: 1.3, ry: j })
    k.block(tilt ? 0.6 : 0, cz, 1.2)
  }
  // headframe winch
  for (const side of [-1, 1]) k.add('wood', box(0.35, 6.0, 0.35), { x: 5.2 + side * 1.2, z: 0.5, y: 2.8, rz: side * 0.2 })
  k.add('iron', new THREE.TorusGeometry(0.9, 0.12, 4, 10), { x: 5.2, z: 0.5, y: 5.6 })
  k.add('wood', box(3.0, 0.3, 0.3), { x: 5.2, z: 0.5, y: 5.6 })
  k.block(5.2, 0.5, 1.3)
  // ore heap + lanterns
  for (let i = 0; i < 6; i++) k.add('ore', crystal(0.5 + h01(seed + 2, i) * 0.35), { x: -5.0 + h01(seed + 3, i) * 1.8, z: -1.0 + h01(seed + 4, i) * 1.8, y: 0.3, ry: i })
  k.block(-4.2, -0.2, 1.4)
  for (const px of [-3.0, 3.0]) k.asset('lantern', 1.6, { x: px, z: pz - 1.6 }, 0.3)
}

const cave: Builder = (k, seed) => {
  // horseshoe of boulders around a dark mouth, snow drifts and old kills
  for (let i = 0; i < 6; i++) {
    const a = -1.4 + (i / 5) * 2.8
    k.rock(Math.sin(a) * 6.8, Math.cos(a) * 6.8 + 1.5, 3.6 + h01(seed, i) * 1.5, i + 1, 0xc8dce8, 0.08)
  }
  k.add('void', ball(2.6, 8, 5), { x: 0, z: 7.2, y: 0.4, sy: 0.9, sz: 0.5 })
  k.rock(0, 9.6, 5.2, 2, 0xc8dce8, 0.05)
  for (let i = 0; i < 6; i++) snowMound(k, Math.sin(i * 1.9) * 7.5, Math.cos(i * 1.9) * 5.5 - 1, 1.8 + h01(seed + 1, i) * 1.2)
  for (let i = 0; i < 5; i++) {
    const a = h01(seed + 3, i) * Math.PI * 2
    k.add('ice', crystal(0.5 + h01(seed + 4, i) * 0.4), { x: Math.sin(a) * 5.2, z: Math.cos(a) * 4 + 3, y: 0.5, sy: 2.2, rx: 0.3, ry: a })
  }
  bones(k, -2.2, 0.5, 8, seed)
  bones(k, 2.8, -2.5, 6, seed + 5)
}

const expedition: Builder = (k) => {
  aTent(k, -3.6, 5.0, 3.0, 3.8, 2.5, 'canvas', -0.3)
  aTent(k, 3.4, 5.4, 2.8, 3.4, 2.3, 'canvasRed', 0.35)
  snowMound(k, -3.0, 6.2, 1.6)
  snowMound(k, 4.2, 6.4, 1.3)
  // cold fire ring
  for (let i = 0; i < 7; i++) k.add('stoneDark', ball(0.32, 5, 4), { x: Math.sin(i * 0.9) * 1.0, z: Math.cos(i * 0.9) * 1.0, y: 0.12, sy: 0.7 })
  // sled
  k.add('plank', box(1.2, 0.25, 2.6), { x: -5.8, z: -1.5, y: 0.5, ry: 0.6 })
  for (const s of [-0.5, 0.5]) k.add('woodDark', box(0.08, 0.12, 3.0), { x: -5.8 + s * Math.cos(0.6), z: -1.5 - s * Math.sin(0.6), y: 0.18, ry: 0.6 })
  crate(k, -5.8, -1.5, 0.7, 0.6, 0.6)
  k.block(-5.8, -1.5, 1.2)
  crates(k, 6.4, 1.0, -0.4)
  // toppled flag
  k.add('woodDark', cyl(0.06, 0.07, 4.0, 5), { x: 1.5, z: -4.0, y: 0.35, ry: 1.1, rz: 1.45 })
  k.add('canvasBlue', box(1.0, 0.04, 1.4), { x: 3.0, z: -4.4, y: 0.08, ry: 1.1 })
  for (let i = 0; i < 4; i++) snowMound(k, Math.sin(i * 2.3 + 1) * 8, Math.cos(i * 2.3 + 1) * 7, 2.0)
}

const templarPost: Builder = (k, seed) => {
  aTent(k, -4.0, 5.6, 3.2, 4.0, 2.9, 'clothCrimson', -0.2)
  aTent(k, 4.0, 5.8, 3.0, 3.8, 2.7, 'clothBlack', 0.25)
  k.add('obsidian', box(2.4, 1.0, 1.4), { x: 0, z: 2.5, y: 0.5 })
  k.add('ember', box(1.6, 0.08, 0.7), { x: 0, z: 2.5, y: 1.04 })
  k.block(0, 2.5, 1.2)
  for (const [px, pz] of [[-6.5, -1.5], [6.5, -1.5], [-3.2, -5.5], [3.2, -5.5]]) emberBowl(k, px, pz, 1.4, 'stoneDark')
  banner(k, 0, 8.6, 5.6, 'clothCrimson')
  for (let i = 0; i < 5; i++) {
    const a = 1.6 + i * 0.75
    k.add('obsidian', cone(0.5, 2.6 + h01(seed, i) * 1.4, 5), { x: Math.sin(a) * 9, z: Math.cos(a) * 9, y: 1.2, rx: 0.15 })
    k.block(Math.sin(a) * 9, Math.cos(a) * 9, 0.6)
  }
}

const rift: Builder = (k, seed) => {
  shardRing(k, 0, 1.5, 7.5, 9, 5.5, 'obsidian', seed)
  shardRing(k, 0, 1.5, 4.0, 5, 2.2, 'obsidian', seed + 9)
  // the tear: a dark disc with a violet rim, floating above a scorched circle
  const core = new THREE.Group()
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.12, 14), mat('void'))
  disc.rotation.x = Math.PI / 2
  core.add(disc)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.14, 5, 18), mat('voidGlow'))
  core.add(rim)
  const y = k.baseY + 2.6
  core.position.set(k.wx(0, 1.5), y, k.wz(0, 1.5))
  k.ctx.scene.add(core)
  k.ctx.animatedProps.push({ mesh: core, kind: 'float', baseY: y, phase: seed })
  k.add('obsidian', cyl(3.0, 3.2, 0.12, 12), { x: 0, z: 1.5, y: 0.02 })
  for (let i = 0; i < 8; i++) {
    const a = h01(seed + 2, i) * Math.PI * 2
    k.add('voidGlow', crystal(0.18), { x: Math.sin(a) * (3 + i * 0.6), z: Math.cos(a) * (3 + i * 0.5) + 1.5, y: 0.15, ry: a })
  }
}

const fort: Builder = (k, seed) => {
  // tall stake wall all round, gate in front flanked by towers
  palisade(k, 13.0, -2.6, 2.6, 3.6, seed, 0.85)
  lookout(k, -5.3, -12.0, 4.8, 'hideDark', 0)
  lookout(k, 5.3, -12.0, 4.8, 'hideDark', 0)
  k.add('woodDark', box(11.4, 0.6, 0.6), { x: 0, z: -12.1, y: 6.6 })
  skull(k, 0, -12.35, 6.15, 0, 1.4)
  // war camp inside, arena kept open in the middle
  teepee(k, 0, 9.0, 3.0, 4.6, 'hide', 0)
  teepee(k, -7.2, 6.4, 2.3, 3.6, 'hideDark', -0.8)
  teepee(k, 7.4, 6.2, 2.3, 3.6, 'hideDark', 0.8)
  k.campfire(0, 4.2, 3.4, seed)
  totem(k, -5.5, -6.0, 0)
  totem(k, 5.5, -6.0, 0)
  banner(k, -9.0, 0.5, 5.0, 'clothGreen')
  banner(k, 9.0, 0.5, 5.0, 'clothGreen')
  bones(k, 8.0, -3.0, 7, seed)
  crates(k, -9.2, 3.4, 0.4)
  barrels(k, 4.0, 11.0, -0.3)
}

const standingStones: Builder = (k, seed) => {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2
    const lx = Math.sin(a) * 11.5
    const lz = Math.cos(a) * 11.5
    const fallen = i === 2 || i === 5
    const h = 4.2 + h01(seed, i) * 2.2
    if (fallen) {
      k.add('stoneMoss', box(1.4, h, 1.0), { x: lx, z: lz, y: 0.5, ry: a + 1.2, rz: Math.PI / 2 - 0.1 })
      k.block(lx, lz, 1.4)
    } else {
      k.add(i % 3 === 0 ? 'stoneMoss' : 'stone', box(1.5, h, 1.1), { x: lx, z: lz, y: h / 2 - 0.2, ry: a, rz: (h01(seed + 1, i) - 0.5) * 0.15 })
      k.block(lx, lz, 1.0)
    }
  }
  k.add('stoneDark', cyl(2.6, 2.9, 0.4, 8), { x: 0, z: 0, y: 0.1 })
  for (let i = 0; i < 6; i++) k.add('mythril', crystal(0.35), { x: Math.sin(i) * 2.0, z: Math.cos(i) * 2.0, y: 0.35, sy: 1.8, ry: i })
}

const BUILDERS: Partial<Record<CampKind, Builder>> = {
  goblin: goblinCamp,
  den,
  nest,
  smuggler: smugglerCamp,
  pirate_lair: pirateLair,
  wreck,
  shrine,
  tomb,
  caravan,
  bridgehead,
  mine,
  cave,
  expedition,
  templar: templarPost,
  rift,
  fort,
  standing_stones: standingStones,
}

function buildOne(ctx: WorldBuilderContext, c: CampSpec | BossLair, seed: number): void {
  const b = BUILDERS[c.kind]
  if (!b) return
  const k = new Kit(ctx, c.x, c.z, c.rot)
  const big = 'members' in c ? c.members.length >= 5 || (c.chest ?? 0) >= 80 : true
  b(k, seed, big)
  k.build()
  if ('chest' in c && c.chest) {
    ctx.spawnTreasureChest(k.wx(2.2, -2.8), k.wz(2.2, -2.8), c.chest, false)
  }
  if ('name' in c && c.kind !== 'none') {
    ctx.registerWorldLabel({
      kind: 'landmark',
      title: c.name,
      pos: new THREE.Vector3(c.x, k.baseY + 5.5, c.z),
      softRadius: 18,
    })
  }
}

/** Builds every camp and boss lair of one zone (call from that zone's builder so it joins its cull group). */
export function buildZoneCamps(ctx: WorldBuilderContext, zoneId: number): void {
  WORLD_CAMPS.forEach((c, i) => {
    if (c.zoneId === zoneId) buildOne(ctx, c, i + 1)
  })
  BOSS_LAIRS.forEach((l, i) => {
    if (l.zoneId === zoneId) buildOne(ctx, l, 101 + i)
  })
}
