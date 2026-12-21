import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'

/**
 * Hand-painted half-timbered houses assembled from the CC0 Quaternius Medieval Village
 * MegaKit (`public/models/quaternius/village/`).
 *
 * Kit conventions (measured from the glTF files):
 * - walls are 2u wide (x: -1..1), ~3.1u tall, exterior face toward +z, pivot on the grid line,
 * - corner posts are 3u tall, so one storey = 3u,
 * - `Roof_RoundTiles_AxB` covers an A (x) by B (z) footprint, ridge along z, base at y = 3,
 * - `Roof_Front_BrickA` is the gable triangle that closes the ±z ends of an A-wide roof.
 *
 * The house is built in kit units, then scaled to the footprint the town layout expects.
 * If any core piece hasn't loaded, `buildMedievalKitHouse` returns null and callers keep
 * their procedural prototype house.
 */

export type KitCloner = (key: PropAssetKey, scale?: number) => THREE.Object3D | null

const STOREY = 3

type Side = '+z' | '-z' | '+x' | '-x'

interface KitLayout {
  /** cells along x and z (1 cell = 2u) */
  cellsX: number
  cellsZ: number
  roof: PropAssetKey
  gable: PropAssetKey
  /** which kit side holds the front door before the house is turned to face +z */
  doorSide: Side
  /** turn applied so the door faces world +z */
  turnY: number
}

/** Kit footprints that have both a roof and a matching gable piece. */
const LAYOUTS = {
  square4: { cellsX: 2, cellsZ: 2, roof: 'mv_roof_round_tiles_4x4', gable: 'mv_roof_front_brick4', doorSide: '+z', turnY: 0 },
  square6: { cellsX: 3, cellsZ: 3, roof: 'mv_roof_round_tiles_6x6', gable: 'mv_roof_front_brick6', doorSide: '+z', turnY: 0 },
  // 4 x 6 with the ridge turned to run along world x (wide, shallow houses); door on kit -x
  wide: { cellsX: 2, cellsZ: 3, roof: 'mv_roof_round_tiles_4x6', gable: 'mv_roof_front_brick4', doorSide: '-x', turnY: Math.PI / 2 },
  // 4 x 6 with the ridge along world z (narrow, deep houses); gable over the door
  deep: { cellsX: 2, cellsZ: 3, roof: 'mv_roof_round_tiles_4x6', gable: 'mv_roof_front_brick4', doorSide: '+z', turnY: 0 },
} satisfies Record<string, KitLayout>

function sideTransform(side: Side, along: number, hx: number, hz: number): { x: number; z: number; rotY: number } {
  switch (side) {
    case '+z':
      return { x: along, z: hz, rotY: 0 }
    case '-z':
      return { x: -along, z: -hz, rotY: Math.PI }
    case '+x':
      return { x: hx, z: -along, rotY: Math.PI / 2 }
    case '-x':
      return { x: -hx, z: along, rotY: -Math.PI / 2 }
  }
}

function tintRoof(root: THREE.Object3D, roofHex: number): void {
  const tint = new THREE.Color(0xffffff).lerp(new THREE.Color(roofHex), 0.6)
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const swap = (m: THREE.Material): THREE.Material => {
      if (!/tile/i.test(m.name)) return m
      const c = m.clone() as THREE.MeshStandardMaterial
      c.color?.multiply(tint)
      return c
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material)
  })
}

export interface MedievalHouseOptions {
  /** world footprint the layout expects */
  width: number
  depth: number
  /** world height of walls + roof the layout expects (used only to cap the vertical scale) */
  height: number
  roofHex: number
  /** stable per-house variation (wall style, shutters) */
  seed?: number
}

/**
 * Builds a kit house facing +z, base at y = 0, scaled to `width` x `depth`.
 * Returns null when the village pieces are not loaded.
 */
export function buildMedievalKitHouse(clone: KitCloner, opts: MedievalHouseOptions): THREE.Group | null {
  const aspect = opts.width / Math.max(opts.depth, 1e-3)
  const layout: KitLayout =
    aspect > 1.25 ? LAYOUTS.wide : aspect < 0.8 ? LAYOUTS.deep : Math.max(opts.width, opts.depth) > 5.4 ? LAYOUTS.square6 : LAYOUTS.square4

  const roof = clone(layout.roof)
  const gableFront = clone(layout.gable)
  const gableBack = clone(layout.gable)
  if (!roof || !gableFront || !gableBack || !clone('mv_wall_plaster_straight')) return null

  const seed = opts.seed ?? 0
  const brickBase = seed % 3 === 1
  const kit = new THREE.Group()
  kit.name = 'medieval_kit_house'
  const hx = layout.cellsX
  const hz = layout.cellsZ

  const plain: PropAssetKey = brickBase ? 'mv_wall_uneven_brick_straight' : 'mv_wall_plaster_straight'
  const windowWall: PropAssetKey = brickBase ? 'mv_wall_uneven_brick_window_wide_round' : 'mv_wall_plaster_window_wide_round'

  const addCell = (side: Side, index: number, cells: number, kind: 'door' | 'window' | 'plain' | 'timber') => {
    const along = -cells + 1 + index * 2
    const t = sideTransform(side, along, hx, hz)
    const cell = new THREE.Group()
    cell.position.set(t.x, 0, t.z)
    cell.rotation.y = t.rotY
    const wallKey: PropAssetKey =
      kind === 'door' ? 'mv_wall_plaster_door_round' : kind === 'window' ? windowWall : kind === 'timber' ? 'mv_wall_plaster_wood_grid' : plain
    const wall = clone(wallKey) ?? clone(plain)
    if (wall) cell.add(wall)
    if (kind === 'door') {
      const door = clone('mv_door_1_round')
      if (door) {
        door.position.x = -0.51 // pivot sits on the hinge; centre it in the arch
        cell.add(door)
      }
    } else if (kind === 'window') {
      const glass = clone('mv_window_wide_round1')
      if (glass) cell.add(glass)
      if ((seed + index) % 2 === 0) {
        const shutters = clone('mv_window_shutters_wide_round_open')
        if (shutters) cell.add(shutters)
      }
    }
    kit.add(cell)
  }

  const sides: Side[] = ['+z', '-z', '+x', '-x']
  for (const side of sides) {
    const cells = side === '+z' || side === '-z' ? layout.cellsX : layout.cellsZ
    const doorIndex = Math.floor(cells / 2)
    for (let i = 0; i < cells; i++) {
      let kind: 'door' | 'window' | 'plain' | 'timber'
      if (side === layout.doorSide) kind = i === doorIndex ? 'door' : 'window'
      else if (side === '-z' || (layout.doorSide === '-x' && side === '+x')) kind = i % 2 === 0 ? 'timber' : 'plain'
      else kind = (i + seed) % 2 === 0 ? 'window' : 'timber'
      addCell(side, i, cells, kind)
    }
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = clone('mv_corner_exterior_wood')
      if (!post) continue
      post.position.set(sx * hx, 0, sz * hz)
      kit.add(post)
    }
  }

  roof.position.set(0, STOREY, 0)
  tintRoof(roof, opts.roofHex)
  kit.add(roof)
  gableFront.position.set(0, STOREY, hz)
  kit.add(gableFront)
  gableBack.position.set(0, STOREY, -hz)
  gableBack.rotation.y = Math.PI
  kit.add(gableBack)

  const chimney = clone('mv_prop_chimney')
  if (chimney) {
    chimney.position.set(hx * 0.45, STOREY + 0.4, -hz * 0.4)
    kit.add(chimney)
  }

  // Turn so the door faces world +z, then scale to the layout's footprint.
  const turned = new THREE.Group()
  kit.rotation.y = layout.turnY
  turned.add(kit)
  const nativeW = layout.turnY !== 0 ? layout.cellsZ * 2 : layout.cellsX * 2
  const nativeD = layout.turnY !== 0 ? layout.cellsX * 2 : layout.cellsZ * 2
  const sx = opts.width / nativeW
  const sz = opts.depth / nativeD
  const nativeH = STOREY + 3.7
  // Keep the vertical scale close to the horizontal one so textures don't stretch,
  // but never more than ~45% taller than the slot the layout reserved.
  const sy = Math.min((sx + sz) / 2, (opts.height * 1.45) / nativeH)
  turned.scale.set(sx, sy, sz)

  const out = new THREE.Group()
  out.name = 'medieval_house'
  out.add(turned)
  out.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh) {
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
  })
  return out
}
