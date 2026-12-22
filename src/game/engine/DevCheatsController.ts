import * as THREE from 'three'
import type { GameAdapters } from '@/game/adapters'
import { calcXpNext, MAX_PLAYER_LEVEL } from '@/game/combat/DamageFormula'
import { RESTING_RAGE } from '@/game/combat/rage'
import { CLASS_KITS } from '@/game/combat/SkillSystem'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { CLASSES, createItemInstance, ITEM_TEMPLATES } from '@/game/data/catalog'
import { WAYSTONES, ZONES } from '@/game/data/zones'
import { rollAffixesForItem } from '@/game/economy/AffixGenerator'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { AudioSynth } from '@/game/systems/audio'
import { grantPhysicalMaterial, isPhysicalMaterialKey, syncPhysicalMatsMirror } from '@/game/systems/materialLedger'
import { getPlayerMaxHp } from '@/game/systems/stats'
import { addItemToGrid } from '@/game/systems/tetris'
import type {
  ClassId,
  DevCheatFlags,
  EnemyEntity,
  EnemyType,
  EquipmentSlotId,
  GameState,
  MaterialKey,
  Rarity,
} from '@/game/types'
import { getWalkableHeight } from '@/game/world/Heightmap'

export interface DevCheatsHost {
  state: GameState
  devCheats: DevCheatFlags
  playerGroup: THREE.Group
  discoveredWaystones: Set<string>
  enemies: EnemyEntity[]
  adapters: GameAdapters
  vfxManager: VfxManager
  audio: AudioSynth
  pushFeed: (msg: string, colorClass?: string) => void
  persistWalletProfile: () => void
  emit: () => void
  closeModal: () => void
  buildPlayerMesh: () => void
  spawnEnemy: (
    type: EnemyType,
    x: number,
    z: number,
    patrolX?: number,
    patrolZ?: number,
    isEvent?: boolean,
    isRift?: boolean,
  ) => EnemyEntity
  applyHitToEnemy: (
    e: EnemyEntity,
    rawDmg: number,
    isCrit?: boolean,
    silent?: boolean,
    poiseDmg?: number,
  ) => void
}

export function devToggleCheat(host: DevCheatsHost, key: keyof DevCheatFlags): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  host.devCheats[key] = !host.devCheats[key]
  if (key === 'noCooldown' && host.devCheats.noCooldown) {
    host.state.skillCds = [0, 0, 0]
    host.state.rmbHeavyCd = 0
    host.state.potionCd = 0
    host.state.resource = host.state.maxResource
  }
  if (key === 'godMode' && host.devCheats.godMode) {
    host.state.hp = host.state.maxHp
  }
  if (key === 'ghostMode') {
    const pos = host.playerGroup.position
    const groundY = getWalkableHeight(pos.x, pos.z) + 0.05
    if (host.devCheats.ghostMode) {
      pos.y = Math.max(pos.y, groundY + 2.5)
    } else {
      pos.y = groundY
    }
  }
  host.pushFeed(
    `[DEV] ${key}: ${host.devCheats[key] ? 'ON' : 'OFF'}`,
    host.devCheats[key] ? 'text-emerald-300 font-bold' : 'text-slate-300',
  )
  host.emit()
}

export function devSetLevel(host: DevCheatsHost, targetLevel: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const clamped = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(targetLevel)))
  const delta = clamped - host.state.level
  host.state.level = clamped
  host.state.xp = 0
  host.state.xpNext = calcXpNext(clamped)
  if (delta > 0) {
    host.state.statPts += delta * 2
  }
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.state.hp = host.state.maxHp
  host.state.resource = host.state.maxResource
  host.vfxManager.spawnLevelUp(host.playerGroup.position.clone())
  host.audio.play('levelup')
  host.pushFeed(`[DEV] ตั้งเลเวลเป็น Lv.${clamped} (Stat Pts: ${host.state.statPts})`, 'text-amber-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devAddMastery(host: DevCheatsHost, delta: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  host.state.level = MAX_PLAYER_LEVEL
  host.state.masteryLevel = Math.max(0, host.state.masteryLevel + Math.floor(delta))
  host.state.statPts += Math.max(0, Math.floor(delta))
  host.state.masteryPerkPoints = (host.state.masteryPerkPoints ?? 0) + Math.max(1, Math.floor(delta / 5))
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.state.hp = host.state.maxHp
  host.vfxManager.spawnLevelUp(host.playerGroup.position.clone())
  host.pushFeed(`[DEV] Mastery Lv.${host.state.masteryLevel}`, 'text-amber-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devAddStatPoints(host: DevCheatsHost, amount: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  host.state.statPts += Math.max(1, Math.floor(amount))
  host.pushFeed(`[DEV] +${amount} Stat Points`, 'text-sky-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devFullRestore(host: DevCheatsHost): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.state.hp = host.state.maxHp
  host.state.resource = host.state.maxResource
  host.state.skillCds = [0, 0, 0]
  host.state.rmbHeavyCd = 0
  host.state.potionCd = 0
  host.state.homeRecallCd = 0
  host.state.dashCd = 0
  host.pushFeed('[DEV] รีเซ็ต HP / Resource / Cooldown ทั้งหมดแล้ว', 'text-emerald-300 font-bold')
  host.emit()
}

export function devSwitchClass(host: DevCheatsHost, classId: ClassId): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const clsDef = CLASSES[classId]
  if (!clsDef) return
  const kit = CLASS_KITS[classId]
  host.state.classId = classId
  host.state.resourceType = kit.resourceType
  host.state.skillMaxCds = [kit.skills[0].cooldown, kit.skills[1].cooldown, kit.skills[2].cooldown]
  host.state.skillCds = [0, 0, 0]
  host.state.comboPoints = 0
  host.state.mageCastCount = 0
  // Keep all equipped items & inventory completely intact — never delete or spawn starter items on switch.
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.state.hp = host.state.maxHp
  host.state.resource = kit.resourceType === 'rage' ? RESTING_RAGE : host.state.maxResource
  host.state.berserkTime = 0
  host.buildPlayerMesh()
  host.vfxManager.spawnLevelUp(host.playerGroup.position.clone())
  host.pushFeed(`[DEV] เปลี่ยนอาชีพเป็น ${clsDef.name} (${clsDef.thTitle}) — เก็บของที่สวมใส่เดิมไว้ครบ`, 'text-purple-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devAddGold(host: DevCheatsHost, amount: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  host.state.gold += Math.floor(amount)
  host.audio.play('coin')
  host.pushFeed(`[DEV] +${amount.toLocaleString()} Gold`, 'text-amber-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devAddAllMaterials(host: DevCheatsHost, amount: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const qty = Math.max(1, Math.floor(amount))
  const keys = Object.keys(host.state.mats) as MaterialKey[]
  for (const k of keys) {
    if (isPhysicalMaterialKey(k)) {
      grantPhysicalMaterial(host.state, k, qty)
    } else {
      host.state.mats[k] = (host.state.mats[k] ?? 0) + qty
    }
  }
  syncPhysicalMatsMirror(host.state)
  host.pushFeed(`[DEV] +${qty} วัตถุดิบทั้งหมด (${keys.length} ชนิด · เพิ่มเข้าเป้/คลังจริงแล้ว)`, 'text-emerald-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devUnlockAllWaystones(host: DevCheatsHost): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  for (const ws of WAYSTONES) {
    host.discoveredWaystones.add(ws.id)
  }
  host.pushFeed(`[DEV] ปลดล็อก Waystone ครบทุกโซน (${WAYSTONES.length} จุด)`, 'text-sky-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devTeleportZone(host: DevCheatsHost, zoneId: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const z = ZONES.find((zn) => zn.id === zoneId)
  if (!z) return
  const ws = WAYSTONES.find((w) => w.zoneId === zoneId)
  if (ws) host.discoveredWaystones.add(ws.id)
  // Dev QA: `?warp=x,z` in the page URL overrides the zone spawn (inspect any spot of the map).
  const warpQ =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('warp') : null
  const [wqx, wqz] = warpQ ? warpQ.split(',').map(Number) : []
  const tx = Number.isFinite(wqx) ? wqx : z.spawn.x
  const tz = Number.isFinite(wqz) ? wqz : z.spawn.z
  const ty = getWalkableHeight(tx, tz)
  host.playerGroup.position.set(tx, ty, tz)
  host.vfxManager.spawnPortalSwirl(new THREE.Vector3(tx, ty, tz), 0x38bdf8)
  host.audio.play('levelup')
  host.pushFeed(`[DEV] วาร์ปไป ${z.name} (${z.th})`, 'text-sky-300 font-bold')
  host.closeModal()
  host.emit()
}

export function devSpawnItem(
  host: DevCheatsHost,
  templateId: string,
  opts?: { rarity?: Rarity; plusLevel?: number },
): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const inst = createItemInstance(templateId)
  if (!inst) return
  if (opts?.rarity) {
    inst.rarity = opts.rarity
    if (inst.slot) {
      rollAffixesForItem(inst, opts.rarity === 'mythic' ? 3 : 2, () => host.adapters.rng.nextFloat())
    }
  }
  if (opts?.plusLevel && opts.plusLevel > 0 && inst.slot) {
    inst.plus = Math.min(15, Math.floor(opts.plusLevel))
  }
  const res = addItemToGrid(host.state.gridItems, inst)
  if (!res) {
    host.audio.play('hit')
    host.pushFeed('[DEV] กระเป๋าเต็ม! เคลียร์ช่องก่อนเสกไอเทม', 'text-rose-300 font-bold')
    return
  }
  host.audio.play('coin')
  host.pushFeed(
    `[DEV] เสก ${inst.name}${inst.plus ? ` +${inst.plus}` : ''} (${inst.rarity.toUpperCase()})`,
    'text-amber-300 font-bold',
  )
  host.persistWalletProfile()
  host.emit()
}

export function devSetEquippedWeaponPlus(host: DevCheatsHost, plusLevel: number): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const wpn = host.state.equipment.weapon
  if (!wpn) return
  wpn.plus = Math.max(0, Math.min(15, Math.floor(plusLevel)))
  host.state.equipped = wpn
  host.buildPlayerMesh()
  host.vfxManager.spawnEnhanceResult(
    host.playerGroup.position.clone(),
    wpn.plus >= 12 ? 'mythic' : 'success',
  )
  host.pushFeed(`[DEV] อัปเกรดอาวุธเป็น +${wpn.plus}`, 'text-amber-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devEquipMythicKit(host: DevCheatsHost): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const cls = host.state.classId
  const classWeapons: Record<ClassId, string> = {
    knight: 'wpn_dragon_blade',
    barbarian: 'wpn_wyvern_axe',
    mage: 'wpn_astral_staff',
    ranger: 'wpn_starfall_bow',
    rogue: 'wpn_shadow_dagger',
    summoner: 'wpn_astral_staff',
  }
  const weaponId = ITEM_TEMPLATES[classWeapons[cls]]
    ? classWeapons[cls]
    : CLASSES[cls].starterEquipment.weapon
  const slots: Array<{ slot: EquipmentSlotId; tplId: string | null; plus: number }> = [
    { slot: 'weapon', tplId: weaponId, plus: 15 },
    { slot: 'body', tplId: ITEM_TEMPLATES.body_dragon_plate ? 'body_dragon_plate' : CLASSES[cls].starterEquipment.body, plus: 12 },
    { slot: 'head', tplId: ITEM_TEMPLATES.head_dragon_crown ? 'head_dragon_crown' : CLASSES[cls].starterEquipment.head, plus: 12 },
    { slot: 'offhand', tplId: CLASSES[cls].starterEquipment.offhand, plus: 12 },
  ]
  for (const s of slots) {
    if (!s.tplId) continue
    const inst = createItemInstance(s.tplId)
    if (!inst) continue
    inst.rarity = 'mythic'
    inst.plus = s.plus
    rollAffixesForItem(inst, 3, () => host.adapters.rng.nextFloat())
    host.state.equipment[s.slot] = inst
    if (s.slot === 'weapon') host.state.equipped = inst
  }
  host.state.maxHp = getPlayerMaxHp(host.state)
  host.state.hp = host.state.maxHp
  host.buildPlayerMesh()
  host.vfxManager.spawnEnhanceResult(host.playerGroup.position.clone(), 'mythic')
  host.pushFeed(`[DEV] สวมชุด Mythic +15 ครบเซ็ตสำหรับ ${cls.toUpperCase()}!`, 'text-amber-300 font-bold')
  host.persistWalletProfile()
  host.emit()
}

export function devSpawnEnemy(host: DevCheatsHost, type: EnemyType): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const yaw = host.playerGroup.rotation.y
  const sx = host.playerGroup.position.x + Math.sin(yaw) * 8.5
  const sz = host.playerGroup.position.z + Math.cos(yaw) * 8.5
  host.spawnEnemy(type, sx, sz)
  host.vfxManager.spawnPortalSwirl(new THREE.Vector3(sx, getWalkableHeight(sx, sz), sz), 0xef4444)
  host.pushFeed(`[DEV] เสกมอนสเตอร์ ${type} ด้านหน้า`, 'text-rose-300 font-bold')
  host.emit()
}

export function devKillNearbyEnemies(host: DevCheatsHost, radius = 35): void {
  if (!IS_DEV_CHEATS_ENABLED) return
  const px = host.playerGroup.position.x
  const pz = host.playerGroup.position.z
  let killed = 0
  for (const e of host.enemies) {
    if (e.dead) continue
    if (Math.hypot(e.x - px, e.z - pz) <= radius) {
      host.applyHitToEnemy(e, 9999, true, true, 9999)
      killed += 1
    }
  }
  host.pushFeed(`[DEV] กวาดมอนสเตอร์รอบตัว ${killed} ตัว`, 'text-rose-300 font-bold')
  host.emit()
}
