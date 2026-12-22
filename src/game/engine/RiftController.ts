import * as THREE from 'three'
import type { GameAdapters } from '@/game/adapters'
import { applyIconUrlToItem } from '@/game/assets/itemIconBaker'
import { HUB_SPAWN } from '@/game/data/zones'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import type { EnemyEntity, EnemyType, GameState, ItemInstance } from '@/game/types'
import { releaseEnemyMesh } from '@/game/engine/entities'
import { getWalkableHeight } from '@/game/world/Heightmap'
import {
  createAbyssalRift,
  getRiftEnemyMultipliers,
  RIFT_ARENA_CENTER,
  RIFT_ARENA_RADIUS,
} from '@/game/world/RiftManager'

export interface RiftHost {
  state: GameState
  scene: THREE.Scene
  playerGroup: THREE.Group
  enemies: EnemyEntity[]
  adapters: GameAdapters
  vfxManager: VfxManager
  audio: AudioSynth
  riftArenaRing: THREE.Mesh | null
  savedNormalFogColor: number | null
  savedNormalFogDensity: number | null
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
  snapCamFollow: () => void
  addItemToPlayerPack: (item: ItemInstance, silent?: boolean) => { ok: boolean }
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    patrolX?: number,
    patrolZ?: number,
    isEvent?: boolean,
    isRift?: boolean,
  ) => EnemyEntity
}

export function clearRiftArenaVisuals(host: RiftHost): void {
  if (host.riftArenaRing) {
    host.scene.remove(host.riftArenaRing)
    host.riftArenaRing.geometry.dispose()
    ;(host.riftArenaRing.material as THREE.Material).dispose()
    host.riftArenaRing = null
  }
  if (host.savedNormalFogColor !== null && host.scene.fog instanceof THREE.FogExp2) {
    host.scene.fog.color.setHex(host.savedNormalFogColor)
    host.scene.fog.density = host.savedNormalFogDensity ?? 0.0045
    host.savedNormalFogColor = null
    host.savedNormalFogDensity = null
  }
  for (let i = host.enemies.length - 1; i >= 0; i--) {
    if (host.enemies[i].isRift) {
      releaseEnemyMesh(host.enemies[i].mesh)
      host.enemies.splice(i, 1)
    }
  }
}

export function spawnRiftWave(
  host: RiftHost,
  rift: NonNullable<GameState['activeRift']>,
  count: number,
): void {
  const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
  const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
  const rad = (rift.arenaRadius ?? RIFT_ARENA_RADIUS) - 6
  const mults = getRiftEnemyMultipliers(rift.tier, rift.mutators, rift.juiced, rift.pushedDeeper)
  const tierPools: EnemyType[][] = [
    ['goblin', 'goblin_archer', 'forest_wolf', 'chieftain'],
    ['moss_golem', 'jungle_spider', 'dune_scorpion', 'sunscarred_mummy'],
    ['stone_golem', 'crystal_stalker', 'frostfang_wolf', 'glacial_yeti'],
    ['void_wraith', 'ash_templar', 'flame_drake', 'blighted_knight'],
  ]
  const pool = tierPools[Math.min(tierPools.length - 1, Math.floor((rift.tier - 1) / 3))]
  for (let i = 0; i < count; i++) {
    const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.55
    const dist = 10 + Math.random() * Math.max(6, rad - 12)
    const rx = cx + Math.cos(ang) * dist
    const rz = cz + Math.sin(ang) * dist
    const t = pool[Math.floor(Math.random() * pool.length)]
    const mob = host.spawnEnemy(t, rx, rz, cx, cz, true, Math.random() < 0.25)
    mob.isRift = true
    mob.vision = 48
    mob.leash = 52
    mob.maxHp = Math.round(mob.maxHp * mults.hpMult)
    mob.hp = mob.maxHp
    mob.def = Math.round(mob.def * mults.defMult)
    mob.dmg = Math.round(mob.dmg * mults.dmgMult)
  }
}

export function startAbyssalRift(
  host: RiftHost,
  tier = 1,
  mutators?: string[],
  juiced = false,
  pushedDeeper = false,
  carryUnbanked?: { gold: number; dust: number; shards: number; items: ItemInstance[] },
): void {
  if (host.state.level < 10) {
    host.pushFeed('Abyssal Rift ปลดล็อกที่ Lv.10!', 'text-amber-300 font-bold')
    return
  }
  if (!pushedDeeper && host.state.activeRift && !host.state.activeRift.completed) {
    host.pushFeed('คุณอยู่ใน Abyssal Rift แล้ว! เคลียร์รอบนี้ให้จบก่อน', 'text-amber-300')
    return
  }
  if (!pushedDeeper) {
    if (host.state.mats.riftKey < 1) {
      host.pushFeed('ต้องใช้ 1 Rift Key (คราฟต์ได้ที่โรงตีเหล็ก)', 'text-rose-300')
      return
    }
    if (juiced && (host.state.gold < 120 || host.state.mats.rune < 1)) {
      host.pushFeed('ต้องใช้ 120 Gold + 1 Runestone สำหรับ Juice Rift', 'text-rose-300')
      return
    }
    host.state.mats.riftKey -= 1
    if (juiced) {
      host.state.gold -= 120
      host.state.mats.rune -= 1
    }
  }

  clearRiftArenaVisuals(host)
  const rift = createAbyssalRift(tier, () => host.adapters.rng.nextFloat(), {
    mutators,
    juiced,
    pushedDeeper,
  })
  if (carryUnbanked) {
    rift.unbankedGold = carryUnbanked.gold
    rift.unbankedDust = carryUnbanked.dust
    rift.unbankedShards = carryUnbanked.shards
    rift.unbankedItems = carryUnbanked.items
  }
  host.state.activeRift = rift

  const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
  const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
  const rad = rift.arenaRadius ?? RIFT_ARENA_RADIUS
  const arenaY = getWalkableHeight(cx, cz) + 0.08
  if (host.scene.fog instanceof THREE.FogExp2 && host.savedNormalFogColor === null) {
    host.savedNormalFogColor = host.scene.fog.color.getHex()
    host.savedNormalFogDensity = host.scene.fog.density
    host.scene.fog.color.setHex(0x1f0a2e)
    host.scene.fog.density = 0.011
  }
  const ringGeo = new THREE.RingGeometry(rad - 0.8, rad + 0.4, 48)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  host.riftArenaRing = new THREE.Mesh(ringGeo, ringMat)
  host.riftArenaRing.rotation.x = -Math.PI / 2
  host.riftArenaRing.position.set(cx, arenaY + 0.25, cz)
  host.scene.add(host.riftArenaRing)

  host.playerGroup.position.set(cx, arenaY, cz)
  host.snapCamFollow()
  spawnRiftWave(host, rift, 6)
  host.vfxManager.spawnPortalSwirl(new THREE.Vector3(cx, arenaY + 0.5, cz), 0xa855f7)
  host.audio.play('alert_horn')
  host.pushFeed(
    `${pushedDeeper ? 'PUSH DEEPER 2×! ' : ''}เปิด Abyssal Rift Tier ${rift.tier}! Mutators: ${rift.mutators.join(', ')}`,
    'text-purple-300 font-bold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function extractRiftSafe(host: RiftHost): void {
  const rift = host.state.activeRift
  if (!rift || !rift.portalsSpawned) return
  const g = rift.unbankedGold ?? 0
  const d = rift.unbankedDust ?? 0
  const s = rift.unbankedShards ?? 0
  const items = rift.unbankedItems ?? []
  host.state.gold += g
  host.state.mats.arcaneDust += d
  host.state.mats.reforgeShards += s
  for (const it of items) {
    applyIconUrlToItem(it)
    host.addItemToPlayerPack(it)
  }
  clearRiftArenaVisuals(host)
  host.state.activeRift = null
  host.playerGroup.position.set(HUB_SPAWN.x, getWalkableHeight(HUB_SPAWN.x, HUB_SPAWN.z), HUB_SPAWN.z)
  host.snapCamFollow()
  host.audio.play('levelup')
  host.pushFeed(
    `Extract Rift สำเร็จ! รับ +${g} G, +${d} Dust, +${s} Shards${items.length ? ` และไอเทม ${items.length} ชิ้น` : ''}`,
    'text-emerald-300 font-bold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function pushRiftDeeper(host: RiftHost): void {
  const rift = host.state.activeRift
  if (!rift || !rift.portalsSpawned) return
  const carry = {
    gold: rift.unbankedGold ?? 0,
    dust: rift.unbankedDust ?? 0,
    shards: rift.unbankedShards ?? 0,
    items: rift.unbankedItems ?? [],
  }
  startAbyssalRift(host, rift.tier + 1, undefined, rift.juiced, true, carry)
}
