import * as THREE from 'three'
import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { createItemInstance } from '@/game/data/catalog'
import { getZoneAt } from '@/game/data/zones'
import { applyNodeGradeVisual } from '@/game/engine/entities'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import { recordQuestEvent } from '@/game/systems/QuestManager'
import type {
  EnemyType,
  GameState,
  ItemInstance,
  OreGrade,
  QuestCounts,
  ResourceNode,
  WorldObstacle,
} from '@/game/types'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type { SpatialHashGrid } from '@/game/world/SpatialHashGrid'

export interface GatheringHost {
  state: GameState
  playerGroup: THREE.Group
  resourceNodes: ResourceNode[]
  spatialGrid: SpatialHashGrid<WorldObstacle>
  audio: AudioSynth
  vfxManager: VfxManager
  facingDotToward: (x: number, z: number) => number
  spawnParticles: (x: number, y: number, z: number, colorHex: number, count?: number) => void
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
  triggerCamShake: (intensity: number) => void
  gainXp: (amount: number) => void
  advanceQuest: (key: keyof QuestCounts, amount?: number) => void
  pushFeed: (msg: string, colorClass?: string) => void
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  spawnWorldDrop: (opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  }) => void
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    homeX: number,
    homeZ: number,
    isEvent?: boolean,
  ) => unknown
  persistWalletProfile: () => void
  emit: () => void
  nextRng: () => number
}

export interface ProspectorBonuses {
  doubleYieldChance: number
  hasProspectorRing: boolean
  highlightRareNodes: boolean
}

export function getProspectorBonuses(state: GameState): ProspectorBonuses {
  let doubleYieldChance = 0
  let hasProspectorRing = false
  let highlightRareNodes = false

  for (const item of Object.values(state.equipment)) {
    if (!item) continue
    if (item.templateId === 'acc_prospector_ring') {
      doubleYieldChance += 0.2
      hasProspectorRing = true
    }
    if (item.socketedCards) {
      for (const cid of item.socketedCards) {
        if (cid === 'card_goblin_miner') {
          doubleYieldChance += 0.25
          highlightRareNodes = true
        }
      }
    }
  }

  return {
    doubleYieldChance: Math.min(0.85, doubleYieldChance),
    hasProspectorRing,
    highlightRareNodes,
  }
}

export function rollNodeGrade(
  x: number,
  z: number,
  rng: () => number,
  forcedGrade?: OreGrade,
): OreGrade {
  if (forcedGrade) return forcedGrade
  const zone = getZoneAt(x, z)
  const highZone = zone.id >= 4
  const r = rng()
  const pristineOdds = highZone ? 0.1 : 0.05
  const pureOdds = highZone ? 0.25 : 0.19
  if (r < pristineOdds) return 'pristine'
  if (r < pristineOdds + pureOdds) return 'pure'
  return 'normal'
}

export function tryMeleeHitResourceNode(
  host: GatheringHost,
  reach: number,
  minDot: number,
  hits = 1,
  isHeavy = false,
): boolean {
  const px = host.playerGroup.position.x
  const pz = host.playerGroup.position.z
  for (const n of host.resourceNodes) {
    if (!n.alive) continue
    const d = Math.hypot(px - n.x, pz - n.z)
    if (d > reach) continue
    if (d > 1.6 && host.facingDotToward(n.x, n.z) < minDot) continue
    hitResourceNode(host, n, hits, isHeavy)
    return true
  }
  return false
}

export function hitResourceNode(
  host: GatheringHost,
  n: ResourceNode,
  hits = 1,
  isHeavy = false,
): void {
  if (!n.alive) return
  n.hitsLeft = Math.max(0, n.hitsLeft - hits)
  n.hp = Math.round((n.hitsLeft / Math.max(1, n.hitsRequired)) * n.maxHp)
  n.wobbleTimer = isHeavy ? 0.24 : 0.16

  const sparkColor =
    n.grade === 'pristine'
      ? 0xfbbf24
      : n.grade === 'pure'
        ? 0x22d3ee
        : n.kind === 'mythril'
          ? 0x38bdf8
          : n.kind === 'astralOre'
            ? 0xd8b4fe
            : 0xd6d3d1

  host.spawnParticles(n.x, 1.05, n.z, sparkColor, isHeavy ? 14 : 6)
  host.audio.play(isHeavy ? 'crit' : 'hit')

  if (isHeavy) {
    host.vfxManager.spawnHitImpact(
      new THREE.Vector3(n.x, getTerrainHeight(n.x, n.z) + 1.0, n.z),
      { heavy: true, color: sparkColor },
    )
    host.triggerCamShake(0.14)
  }

  const hitsDone = n.hitsRequired - n.hitsLeft
  const gradeTag = n.grade === 'pristine' ? 'PRISTINE ' : n.grade === 'pure' ? 'PURE ' : ''
  host.spawnFloatingText(
    n.x,
    1.75,
    n.z,
    `${isHeavy ? 'HEAVY ' : ''}${gradeTag}${hitsDone}/${n.hitsRequired}`,
    n.grade === 'pristine'
      ? 'text-amber-300 font-bold'
      : n.grade === 'pure'
        ? 'text-cyan-300 font-semibold'
        : 'text-stone-200',
  )

  if (n.hitsLeft <= 0) {
    harvestResourceNode(host, n)
  }
}

function getRespawnDuration(grade: OreGrade, isEvent: boolean, rng: () => number): number {
  if (isEvent) return 999
  if (grade === 'pristine') return 42 + rng() * 13 // 42..55s
  if (grade === 'pure') return 36 + rng() * 12 // 36..48s
  return 30 + rng() * 12 // 30..42s
}

function triggerPristineAmbush(host: GatheringHost, n: ResourceNode): void {
  const zone = getZoneAt(n.x, n.z)
  if (zone.id < 3) return
  const guardianType: EnemyType =
    zone.id >= 8
      ? 'void_wraith'
      : zone.id >= 5
        ? 'stone_golem'
        : zone.id >= 4
          ? 'chieftain'
          : 'moss_golem'

  const count = zone.id >= 5 ? 2 : 1
  for (let i = 0; i < count; i++) {
    const ang = host.nextRng() * Math.PI * 2
    const sx = n.x + Math.cos(ang) * 3.4
    const sz = n.z + Math.sin(ang) * 3.4
    host.spawnEnemy(guardianType, sx, sz, n.x, n.z, true)
  }
  host.pushFeed(
    `Living Node Ambush! เหมือง Pristine ปลุกผู้พิทักษ์ ${count} ตัวออกมาปกป้องแร่!`,
    'text-amber-300 font-bold',
  )
  host.audio.play('boss')
}

export function harvestResourceNode(host: GatheringHost, n: ResourceNode): void {
  n.alive = false
  n.mesh.visible = false
  n.respawn = getRespawnDuration(n.grade, n.isEvent, host.nextRng)

  const burstColor =
    n.grade === 'pristine'
      ? 0xfbbf24
      : n.grade === 'pure'
        ? 0x22d3ee
        : n.kind === 'mythril'
          ? 0x38bdf8
          : n.kind === 'rune'
            ? 0x22d3ee
            : 0xa16207
  host.spawnParticles(n.x, 1.0, n.z, burstColor, n.grade === 'pristine' ? 22 : 14)
  host.audio.play('loot')

  const prospector = getProspectorBonuses(host.state)
  const doubled = prospector.doubleYieldChance > 0 && host.nextRng() < prospector.doubleYieldChance
  const mult = doubled ? 2 : 1

  if (prospector.hasProspectorRing) {
    host.state.prospectorBuffTime = 6.0
  }

  const KIND_DROP_MAP: Record<
    string,
    { tplId: string; baseQty: number; xp: number; label: string; color: string; quest?: { key: keyof QuestCounts; matKey: string; zoneId: number } }
  > = {
    wood: { tplId: 'mat_wood', baseQty: 2, xp: 16, label: 'Wood', color: 'text-emerald-300' },
    iron: { tplId: 'mat_iron', baseQty: 2, xp: 24, label: 'Iron Ore', color: 'text-stone-200' },
    rune: {
      tplId: 'mat_rune',
      baseQty: 1,
      xp: 30,
      label: 'Runestone',
      color: 'text-cyan-300',
      quest: { key: 'runesMined', matKey: 'rune', zoneId: 3 },
    },
    mythril: {
      tplId: 'mat_mythril',
      baseQty: 1,
      xp: 45,
      label: 'Mythril Ore',
      color: 'text-sky-300',
      quest: { key: 'mythrilMined', matKey: 'mythril', zoneId: 5 },
    },
    astralOre: { tplId: 'mat_astral_ore', baseQty: 1, xp: 95, label: 'Astral Ore', color: 'text-purple-300 font-bold' },
    herb: { tplId: 'mat_herb', baseQty: 2, xp: 18, label: 'Wild Herb', color: 'text-emerald-300' },
    coral: { tplId: 'mat_coral', baseQty: 2, xp: 26, label: 'Sea Coral', color: 'text-rose-300' },
    sunstone: { tplId: 'mat_sunstone', baseQty: 1, xp: 38, label: 'Sunstone', color: 'text-amber-300' },
    frostcrystal: { tplId: 'mat_frostcrystal', baseQty: 1, xp: 55, label: 'Frostcrystal', color: 'text-sky-200' },
  }

  const spec = KIND_DROP_MAP[n.kind]
  if (spec) {
    const qty = spec.baseQty * mult
    const isAstral = n.kind === 'astralOre'
    const dropItem = createItemInstance(spec.tplId, {
      tradable: true,
      origin: 'farm',
      qty,
      oreGrade: n.grade,
      unextractedZone5: isAstral ? true : undefined,
    })
    if (dropItem) {
      applyIconUrlToItem(dropItem)
      host.spawnWorldDrop({ kind: 'item', x: n.x, z: n.z, item: dropItem, spread: 2.6 })
    }
    host.gainXp(spec.xp)
    if (spec.quest) {
      host.advanceQuest(spec.quest.key, qty)
      recordQuestEvent(host.state, {
        kind: 'harvest_mat',
        targetKey: spec.quest.matKey,
        zoneId: spec.quest.zoneId,
        amount: qty,
      })
    }
    host.spawnFloatingText(
      n.x,
      1.95,
      n.z,
      `${spec.label} ×${qty}${doubled ? ' (PROSPECTOR x2!)' : ''}`,
      spec.color,
    )
    if (isAstral) {
      host.pushFeed(
        'ขุดได้ Astral Ore ดรอปบนพื้น! เก็บแล้วเดินไปที่ Extraction Shrine (ห้ามใช้ [H] วาร์ป)',
        'text-purple-300 font-semibold',
      )
    }
  }

  // 3-Grade catalyst ground drops (Pure / Pristine Ore pop physically onto the ground)
  if (n.grade === 'pure') {
    const pureItem = createItemInstance('mat_pure_ore', {
      tradable: true,
      origin: 'farm',
      qty: 1,
      oreGrade: 'pure',
    })
    if (pureItem) {
      applyIconUrlToItem(pureItem)
      host.spawnWorldDrop({ kind: 'item', x: n.x, z: n.z, item: pureItem, spread: 3.1 })
    }
    host.spawnFloatingText(n.x, 2.45, n.z, 'PURE ORE DROP!', 'text-cyan-300 font-bold')
  } else if (n.grade === 'pristine') {
    const pristineItem = createItemInstance('mat_pristine_ore', {
      tradable: true,
      origin: 'farm',
      qty: 1,
      oreGrade: 'pristine',
    })
    if (pristineItem) {
      applyIconUrlToItem(pristineItem)
      host.spawnWorldDrop({ kind: 'item', x: n.x, z: n.z, item: pristineItem, spread: 3.3 })
    }
    host.spawnFloatingText(n.x, 2.55, n.z, 'PRISTINE ORE DROP!', 'text-amber-300 font-bold')
    triggerPristineAmbush(host, n)
    // 10% Prospector gear jackpot from Pristine veins
    if (host.nextRng() < 0.1) {
      const tpl = host.nextRng() < 0.5 ? 'card_goblin_miner' : 'acc_prospector_ring'
      const bonusItem = createItemInstance(tpl, {
        tradable: true,
        origin: 'farm',
        oreGrade: 'pristine',
      })
      if (bonusItem) {
        applyIconUrlToItem(bonusItem)
        host.spawnWorldDrop({ kind: 'item', x: n.x, z: n.z, item: bonusItem, spread: 2.8 })
        host.pushFeed(`Pristine Jackpot! ดรอป ${bonusItem.name} บนพื้น!`, 'text-amber-300 font-bold')
      }
    }
  }

  host.persistWalletProfile()
  host.emit()
}

function findJitteredRespawnPos(
  host: GatheringHost,
  anchorX: number,
  anchorZ: number,
): { x: number; z: number } {
  for (let attempt = 0; attempt < 8; attempt++) {
    const ang = host.nextRng() * Math.PI * 2
    const dist = 1.0 + host.nextRng() * 3.5 // within ±4.5u of anchor
    const nx = anchorX + Math.cos(ang) * dist
    const nz = anchorZ + Math.sin(ang) * dist
    const h = getTerrainHeight(nx, nz)
    if (h < 0.25) continue // avoid water
    const nearby = host.spatialGrid.queryRadius(nx, nz, 1.8)
    let blocked = false
    for (const obs of nearby) {
      if (Math.hypot(nx - obs.x, nz - obs.z) < obs.r + 1.1) {
        blocked = true
        break
      }
    }
    if (!blocked) return { x: nx, z: nz }
  }
  return { x: anchorX, z: anchorZ }
}

export function stepResourceNodes(host: GatheringHost, dt: number, tSec: number): void {
  if ((host.state.prospectorBuffTime ?? 0) > 0) {
    host.state.prospectorBuffTime = Math.max(0, (host.state.prospectorBuffTime ?? 0) - dt)
  }

  for (const n of host.resourceNodes) {
    if (n.alive) {
      if (n.wobbleTimer > 0) {
        n.wobbleTimer = Math.max(0, n.wobbleTimer - dt)
        const p = Math.sin((n.wobbleTimer / 0.24) * Math.PI) * 0.16
        n.mesh.scale.set(1 + p, Math.max(0.78, 1 - p * 0.7), 1 + p)
        if (n.wobbleTimer === 0) n.mesh.scale.set(1, 1, 1)
      }
      if (n.auraMesh) {
        n.auraMesh.rotation.y = tSec * (n.grade === 'pristine' ? 1.15 : n.grade === 'pure' ? 0.8 : 0.5)
        // Twinkle & bob the star sparkles
        for (const ch of n.auraMesh.children) {
          const baseY = ch.userData.baseY as number | undefined
          if (baseY !== undefined) {
            const ph = (ch.userData.phase as number | undefined) ?? 0
            const twinkle = 0.55 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(tSec * 4.2 + ph), 3)
            ch.position.y = baseY + Math.sin(tSec * 2.4 + ph) * 0.22
            ch.scale.set(0.65 * twinkle, 1.85 * twinkle, 0.65 * twinkle)
          }
        }
      }
      // Subtle specular glint pulse (never blows out 3D facet shading)
      const phase = (n.x * 0.13 + n.z * 0.17) % (Math.PI * 2)
      const glint = Math.pow(0.5 + 0.5 * Math.sin(tSec * 2.5 + phase), 5)
      const boost = n.grade === 'pristine' ? 0.28 : n.grade === 'pure' ? 0.22 : 0.16
      n.mesh.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
          if (mat && typeof mat.userData?.baseEmissiveIntensity === 'number' && mat.userData.baseEmissiveIntensity > 0) {
            mat.emissiveIntensity = mat.userData.baseEmissiveIntensity + glint * boost
          }
        }
      })
    } else {
      n.respawn -= dt
      if (n.respawn <= 0) {
        const pos = findJitteredRespawnPos(host, n.anchorX, n.anchorZ)
        n.x = pos.x
        n.z = pos.z
        n.mesh.position.set(pos.x, getTerrainHeight(pos.x, pos.z), pos.z)
        const nextGrade = rollNodeGrade(pos.x, pos.z, host.nextRng)
        applyNodeGradeVisual(n, nextGrade)
        n.hp = n.maxHp
        n.alive = true
        n.mesh.visible = true
      }
    }
  }
}
