import * as THREE from 'three'
import {
  getSharedAssetLibrary,
  makeAnimController,
  type AssetLibrary,
  type ClonedCharacter,
} from '@/game/assets/assetLoader'
import {
  applyIconUrlToItem,
  bakeTemplateIconsDeferred,
} from '@/game/assets/itemIconBaker'
import { createProceduralTextures, type ProceduralTextures } from '@/game/assets/textures'
import { CLASSES, createItemInstance, ITEM_TEMPLATES, makeUid } from '@/game/data/catalog'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { QUEST_CHAIN, SCRIP_EXCHANGE_ITEMS } from '@/game/data/quests'
import {
  buildSingleRequisition,
  canFulfillRequisition,
  createHuntContractForLevel,
  ensureQuestSystem,
  generateRequisitionBoard,
  getActiveMainAct,
  getQuestDef,
  isItemEligibleForRequisition,
  recordQuestEvent,
  resolveQuestTargetCoords,
} from '@/game/systems/QuestManager'
import { FORGE_RECIPES } from '@/game/data/recipes'
import { createDefaultAdapters, type GameAdapters } from '@/game/adapters'
import {
  calcDamageToEnemy,
  calcDefenseMitigation,
  calcXpNext,
  getMultishotPerProjectileMul,
  hasClassWeaponMastery,
  MAX_PLAYER_LEVEL,
} from '@/game/combat/DamageFormula'
import { CLASS_KITS, getSkillRankInfo, getSkillUnlockLevel } from '@/game/combat/SkillSystem'
import {
  applyStatusToEnemy,
  getEnemyEffectiveDef,
  hasEnemyStatus,
  tickEnemyStatuses,
} from '@/game/combat/StatusSystem'
import { updateEnemiesAi } from '@/game/ai/AiController'
import {
  checkBossPhaseTransitions,
  type BossControllerContext,
} from '@/game/ai/BossController'
import { ChunkManager, worldToChunk } from '@/game/world/ChunkManager'
import {
  EXTRACTION_SHRINES,
  FRONTIER_ENEMY_SPAWNS,
  getRoadDistance,
  HOME_INTERACT_RADIUS,
  HOME_POS,
  HOME_SPAWN,
  HUB_SPAWN,
  SHRINES_OF_POWER,
  WAYSTONES,
  getZoneAt,
  ZONES,
} from '@/game/data/zones'
import {
  MONSTER_CARDS,
  rollAffixesForItem,
  rollMonsterCardDrop,
  synthesizeSoulCardResult,
} from '@/game/economy/AffixGenerator'
import {
  calcRepairRequirements,
  getEnhanceRule,
  getSalvageYield,
  resolveAbyssalCorruption,
  resolveEnhancement,
} from '@/game/economy/EnhancementSystem'
import {
  createAbyssalRift,
  getRiftEnemyMultipliers,
  RIFT_ARENA_CENTER,
  RIFT_ARENA_RADIUS,
} from '@/game/world/RiftManager'
import { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import { applyEquipmentToCharacter } from '@/game/rendering/equipmentVisuals'
import { CombatVfxManager } from '@/game/rendering/combatVfx'
import { VfxManager } from '@/game/rendering/vfx/VfxManager'
import { VfxTextureBank } from '@/game/rendering/vfx/VfxTextureBank'
import { drawMinimap, drawWorldMapCanvas } from '@/game/rendering/mapRenderer'
import { RecallChannelVfx } from '@/game/rendering/recallVfx'
import {
  buildEmeraldMeadow,
  buildFrostpeakTundra,
  buildIroncragMines,
  buildObsidianFrontier,
  buildSunhavenCitadel,
  buildSunlitCoast,
  buildSunscarredBadlands,
  buildTerrainBase,
  buildTerrainProps,
  buildWhisperingRuins,
  buildWyvernSanctum,
  type WorldBuilderContext,
} from '@/game/rendering/world/biomes'
import { createSeededNoise, SCATTER_SEED } from '@/game/rendering/world/noise'
import { PropInstancer } from '@/game/rendering/world/PropInstancer'
import {
  createRiverWaterMaterial,
  createWaterMaterial,
  generateRiverPoints,
} from '@/game/rendering/world/river'
import { growWilds } from '@/game/rendering/world/wilds'
import {
  CALDERA_CENTER,
  CALDERA_LAVA_Y,
  getCalderaLavaRepel,
  getTerrainHeight,
  getWalkableHeight,
  raymarchTerrain,
  setHeightmapRiver,
} from '@/game/world/Heightmap'
import { AudioSynth, type AudioVolumes } from '@/game/systems/audio'
import { resolveWeaponCombatProfile } from '@/game/engine/CombatController'
import { pickSmartLootTemplateId, resolveEnemyLootTable } from '@/game/engine/LootController'
import {
  SHARED_MARKET_STORAGE_KEY,
  type WalletPlayerSave,
  formatKubPrice,
  readSharedMarket,
  readWalletSave,
  sanitizeMarketPrice,
  shortAddress,
  suggestKubPrice,
  writeSharedMarket,
} from '@/config/economy'
import {
  applyClassSelection,
  createInitialGameState,
  syncEquippedWeaponRef,
} from '@/game/systems/state'
import {
  computePlayerStats,
  getActiveSetBonuses,
  getPlayerAps,
  getPlayerAtk,
  getPlayerCrit,
  getPlayerCritDmg,
  getPlayerDef,
  getPlayerMaxHp,
  getPlayerSpeed,
} from '@/game/systems/stats'
import {
  addItemToGrid,
  autoPackGrid,
  canPlace,
  findFreeSpot,
  getStorageTier,
  STORAGE_TIERS,
} from '@/game/systems/tetris'
import type {
  AnimController,
  AnimatedProp,
  AoeWarning,
  BuyOrder,
  ClassId,
  DevCheatFlags,
  EquipmentState,
  EnemyEntity,
  EnemyType,
  EquipmentSlotId,
  FeedEntry,
  GameState,
  GameUISnapshot,
  ItemInstance,
  MapLayerFlags,
  MasteryPerkKey,
  MarketCurrency,
  MarketFilter,
  MarketListing,
  MarketTab,
  MaterialKey,
  ModalId,
  ParticleEntity,
  ProjectileEntity,
  ProjectileStyle,
  QuestCounts,
  Rarity,
  ResourceKind,
  ResourceNode,
  RiverPoint,
  StatKey,
  TreasureChest,
  WeaponModelKey,
  WorldDropEntity,
  WorldLabelEntry,
  WorldObstacle,
} from '@/game/types'
import { resolveCollisions } from './collision'
import {
  createEnemyEntity,
  createResourceNodeEntity,
  createTreasureChestEntity,
} from './entities'

export interface GameEngineDomRefs {
  worldUiLayer: HTMLDivElement | null
  hurtVignette: HTMLDivElement | null
  minimapCanvas: HTMLCanvasElement | null
  coordsEl: HTMLSpanElement | null
  dashFillEl: HTMLDivElement | null
}

export interface PreviewHelpers {
  cloneChar: (key: string) => ClonedCharacter | null
  cloneWeaponModel: (key: string) => THREE.Object3D | null
  sharedRigAnimations: THREE.AnimationClip[]
  assetsReady: boolean
}

const CAM_ZOOM_MIN = 5.5
const CAM_ZOOM_MAX = 40
const MOVE_WALK_MULT = 0.48
const MOVE_RUN_MULT = 1.05
const MOVE_DASH_MULT = 2.4
const PLAYER_RADIUS = 0.65
/** World units/sec where walk/run clips look correct at timeScale 1 */
const WALK_CYCLE_SPD = 6.2
const RUN_CYCLE_SPD = 12.8

type SnapshotListener = (snapshot: GameUISnapshot) => void

export class GameEngine {
  public readonly state: GameState
  public readonly adapters: GameAdapters = createDefaultAdapters()
  private readonly obstacleGrid = new SpatialHashGrid<WorldObstacle>(8)
  private readonly chunkManager = new ChunkManager()
  private readonly propInstancer = new PropInstancer()
  private readonly discoveredWaystones = new Set<string>(['ws_sunhaven'])
  private readonly devCheats: DevCheatFlags = {
    godMode: false,
    noCooldown: false,
    oneHitKill: false,
    skillsInTown: false,
  }
  private activeSkillMotion: {
    dirX: number
    dirZ: number
    totalDist: number
    movedDist: number
    elapsed: number
    duration: number
    jumpHeight: number
    spinTurns: number
    backflip: boolean
    trailColor: number
    trailAcc: number
    faceYaw: number
    onArrive?: (x: number, z: number) => void
  } | null = null
  private pendingWaystoneTarget: { zoneId: number; x: number; z: number; costGold: number; name: string } | null = null
  private lastMinimapDraw = 0
  private readonly visibleEnemiesScratch: EnemyEntity[] = []
  private readonly recallVfx = new RecallChannelVfx()
  private readonly vfxManager: VfxManager
  private readonly combatVfx: CombatVfxManager
  private readonly targetFogColor = new THREE.Color(0x8bc6e8)
  private readonly targetSunColor = new THREE.Color(0xfff1cf)
  private readonly targetHemiSky = new THREE.Color(0xdff4ff)
  private readonly targetHemiGround = new THREE.Color(0x4b6b3c)
  private readonly targetAmbientParticleColor = new THREE.Color(0xfef08a)
  private readonly hemiLight: THREE.HemisphereLight
  private readonly sunLight: THREE.DirectionalLight
  private readonly ambientPoints: THREE.Points
  private readonly ambientPositions: Float32Array
  private readonly ambientSeeds: Float32Array
  private hitStopTimer = 0
  private roadSprintActive = false
  private dashInvulnTimer = 0
  private hurtInvulnTimer = 0
  private skillInvulnTimer = 0
  private comboStep: 0 | 1 | 2 = 0
  private comboResetTimer = 0
  private readonly activeSkillZones: Array<{
    kind: 'holy' | 'arrow_rain'
    x: number
    z: number
    radius: number
    remaining: number
    tickAcc: number
    interval: number
    forceCrit: boolean
    rankMul: number
    poiseMul: number
  }> = []
  private readonly assets: AssetLibrary
  private readonly audio = new AudioSynth()
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly textures: ProceduralTextures
  private readonly waterMat: THREE.MeshPhongMaterial
  private readonly riverWaterMat: THREE.ShaderMaterial
  private readonly riverWaterUniforms = { uTime: { value: 0 } }
  private readonly trunkMat: THREE.MeshStandardMaterial
  private readonly river: RiverPoint[]

  private domRefs: GameEngineDomRefs = {
    worldUiLayer: null,
    hurtVignette: null,
    minimapCanvas: null,
    coordsEl: null,
    dashFillEl: null,
  }

  private readonly raycaster = new THREE.Raycaster()
  private readonly mouseNDC = new THREE.Vector2(0, 0)
  private readonly aimPoint = new THREE.Vector3(0, 0, 38)
  private readonly camFollow = new THREE.Vector3(HUB_SPAWN.x, 0, HUB_SPAWN.z)
  private readonly enemyPosScratch = new THREE.Vector3()
  private dashDirX = 0
  private dashDirZ = 1
  private playerKbX = 0
  private playerKbZ = 0
  private camZoom = 11
  private camFollowReady = false

  private readonly worldObstacles: WorldObstacle[] = []
  private readonly animatedProps: AnimatedProp[] = []
  private lavaBurnAcc = 0
  private readonly worldLabels: WorldLabelEntry[] = []
  private readonly resourceNodes: ResourceNode[] = []
  private readonly treasureChests: TreasureChest[] = []
  private readonly enemies: EnemyEntity[] = []
  private readonly projectiles: ProjectileEntity[] = []
  private readonly slashArcs: Array<{ mesh: THREE.Mesh; life: number; maxLife: number }> = []
  private readonly aoeWarnings: AoeWarning[] = []
  private readonly particles: ParticleEntity[] = []
  private readonly worldDrops: WorldDropEntity[] = []
  private readonly enemyFlashTimers = new Map<string, number>()
  private readonly shrineStates = new Map<
    string,
    {
      cooldown: number
      orbMat: THREE.MeshStandardMaterial
      beam: THREE.Mesh
      ring: THREE.Mesh
      color: number
    }
  >()

  private camShake = 0
  private killStreak = 0
  private killStreakTimer = 0
  private combatIdleTimer = 0
  private perfectDodgeBuff = 0
  private lastBagFullWarnAt = 0
  private mythicHitCounter = 0
  private hpRegenAcc = 0
  private footstepTimer = 0
  private ambienceCheckTimer = 0
  private riftArenaRing: THREE.Mesh | null = null
  private footCompassMesh: THREE.Mesh | null = null
  private questBeaconMesh: THREE.Mesh | null = null
  private savedNormalFogColor: number | null = null
  private savedNormalFogDensity: number | null = null

  private readonly playerGroup = new THREE.Group()
  private playerModelRoot: THREE.Object3D | null = null
  private playerLegL: THREE.Mesh | null = null
  private playerLegR: THREE.Mesh | null = null
  private playerMixer: THREE.AnimationMixer | null = null
  private playerAnim: AnimController | null = null
  private playerAnimIdleDelay = 0
  private groundDecalTex: THREE.CanvasTexture | null = null

  private readonly keys: Record<string, boolean> = Object.create(null)
  private mouseDown = false
  private virtualMoveX = 0
  private virtualMoveZ = 0
  private virtualSprint = false
  private virtualAttack = false
  private touchMode = false
  private pinchLastDist: number | null = null
  private activeModal: ModalId = null
  private previewReady = false
  private assetsReady = false
  private assetStatusText = 'Loading world assets…'
  private feed: FeedEntry[] = []
  private lastZoneId = -1
  private lastNearHome = false
  private lastEventSec = -1
  private lastHealHudTick = 0
  private lastBuffHudTick = 0
  private hoveredPoi: WorldLabelEntry | null = null
  private pendingBuildingClick: WorldLabelEntry | null = null
  private revision = 0

  private rafId = 0
  private lastTime = 0
  private onStorageSync = (e: StorageEvent): void => {
    if (e.key !== SHARED_MARKET_STORAGE_KEY) return
    this.reloadSharedMarketFromStorage()
  }
  private readonly activeTimeouts = new Set<number>()
  private readonly listeners = new Set<SnapshotListener>()
  private disposed = false

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.state = createInitialGameState()
    this.assets = getSharedAssetLibrary()
    this.textures = createProceduralTextures()
    this.waterMat = createWaterMaterial(this.textures.ripple)
    this.riverWaterMat = createRiverWaterMaterial(this.riverWaterUniforms.uTime)
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92 })

    const noiseForRiver = createSeededNoise(SCATTER_SEED)
    this.river = generateRiverPoints(noiseForRiver)
    setHeightmapRiver(this.river)

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.04

    this.scene = new THREE.Scene()
    this.vfxManager = new VfxManager(this.scene)
    this.combatVfx = new CombatVfxManager(this.scene, this.vfxManager)
    this.scene.background = new THREE.Color(0x8bc6e8)
    this.scene.fog = new THREE.FogExp2(0x9bd0ec, 0.0068)

    this.camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / window.innerHeight,
      0.35,
      280,
    )

    this.hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x4b6b3c, 1.45)
    this.scene.add(this.hemiLight)

    this.sunLight = new THREE.DirectionalLight(0xfff1cf, 2.3)
    this.sunLight.position.set(42, 68, 36)
    this.sunLight.castShadow = true
    this.sunLight.shadow.mapSize.width = 1024
    this.sunLight.shadow.mapSize.height = 1024
    this.sunLight.shadow.camera.near = 10
    this.sunLight.shadow.camera.far = 160
    const d = 46
    this.sunLight.shadow.camera.left = -d
    this.sunLight.shadow.camera.right = d
    this.sunLight.shadow.camera.top = d
    this.sunLight.shadow.camera.bottom = -d
    this.sunLight.shadow.bias = -0.0005
    this.scene.add(this.sunLight)
    this.scene.add(this.sunLight.target)

    // 250-particle per-biome ambient atmosphere emitter (leaves, sea spray, wisps, sand, snow, embers, void ash)
    const AMBIENT_COUNT = 250
    this.ambientPositions = new Float32Array(AMBIENT_COUNT * 3)
    this.ambientSeeds = new Float32Array(AMBIENT_COUNT * 3)
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      this.ambientPositions[i * 3] = (Math.random() - 0.5) * 46
      this.ambientPositions[i * 3 + 1] = Math.random() * 14
      this.ambientPositions[i * 3 + 2] = (Math.random() - 0.5) * 46
      this.ambientSeeds[i * 3] = Math.random() * Math.PI * 2
      this.ambientSeeds[i * 3 + 1] = 0.6 + Math.random() * 0.9
      this.ambientSeeds[i * 3 + 2] = Math.random()
    }
    const ambGeo = new THREE.BufferGeometry()
    ambGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientPositions, 3))
    const ambMat = new THREE.PointsMaterial({
      map: VfxTextureBank.get('softGlow'),
      color: 0xfef08a,
      size: 0.26,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    this.ambientPoints = new THREE.Points(ambGeo, ambMat)
    this.ambientPoints.frustumCulled = false
    this.scene.add(this.ambientPoints)

    this.bindEvents()
  }

  public setDomRefs(refs: Partial<GameEngineDomRefs>): void {
    this.domRefs = { ...this.domRefs, ...refs }
    if (this.domRefs.worldUiLayer) {
      for (const label of this.worldLabels) {
        if (label.el && !label.el.parentNode) {
          this.domRefs.worldUiLayer.appendChild(label.el)
        }
      }
    }
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(): void {
    if (this.disposed) return
    if (this.state.started && this.state.walletAddress && Date.now() - this.lastProfileSaveAt > 1500) {
      this.persistWalletProfile()
    }
    this.revision += 1
    const snap = this.getSnapshot()
    for (const listener of this.listeners) {
      listener(snap)
    }
  }

  public getSnapshot(): GameUISnapshot {
    const pos = this.playerGroup.position
    const currentZone = getZoneAt(pos.x, pos.z)
    return {
      started: this.state.started,
      paused: this.state.paused,
      previewReady: this.previewReady,
      assetsReady: this.assetsReady,
      assetStatusText: this.assetStatusText,
      activeModal: this.activeModal,
      classId: this.state.classId,
      playerName: this.state.playerName,
      level: this.state.level,
      masteryLevel: this.state.masteryLevel,
      xp: this.state.xp,
      xpNext: this.state.xpNext,
      statPts: this.state.statPts,
      stats: { ...this.state.stats },
      computedStats: computePlayerStats(this.state),
      hp: this.state.hp,
      maxHp: this.state.maxHp,
      resource: Math.round(this.state.resource),
      maxResource: this.state.maxResource,
      resourceType: this.state.resourceType,
      comboPoints: this.state.comboPoints,
      skillCds: [...this.state.skillCds] as [number, number, number],
      skillMaxCds: [...this.state.skillMaxCds] as [number, number, number],
      shieldHp: Math.round(this.state.shieldHp),
      foodBuffTime: this.state.foodBuffTime,
      foodBuffType: this.state.foodBuffType,
      oilBuffTime: this.state.oilBuffTime ?? 0,
      oilBuffType: this.state.oilBuffType ?? null,
      potionCd: this.state.potionCd ?? 0,
      potionMaxCd: this.state.potionMaxCd ?? 3,
      rmbHeavyCd: this.state.rmbHeavyCd ?? 0,
      rmbHeavyMaxCd: this.state.rmbHeavyMaxCd ?? 2.2,
      comboStep: this.comboStep,
      perfectDodgeBuff: this.perfectDodgeBuff,
      masteryPerks: { ...(this.state.masteryPerks ?? {}) },
      masteryPerkPoints: this.state.masteryPerkPoints ?? 0,
      shrineBuffTime: this.state.shrineBuffTime,
      shrineBuffType: this.state.shrineBuffType,
      activeRift: this.state.activeRift ? { ...this.state.activeRift } : null,
      riftBestTier: this.state.riftBestTier,
      defeatedBosses: [...this.state.defeatedBosses],
      discoveredWaystones: Array.from(this.discoveredWaystones),
      roadSprintActive: this.roadSprintActive,
      gold: this.state.gold,
      walletAddress: this.state.walletAddress,
      autoFire: this.state.autoFire,
      soundEnabled: this.state.soundEnabled,
      mats: { ...this.state.mats },
      equipment: { ...this.state.equipment },
      equipped: { ...this.state.equipped },
      gridItems: this.state.gridItems.map((it) => ({ ...it })),
      storageItems: this.state.storageItems.map((it) => ({ ...it })),
      storageLevel: this.state.storageLevel,
      vaultGold: this.state.vaultGold,
      nearHome: this.isNearHome(),
      restBuffTime: this.state.restBuffTime,
      homeRecallCd: this.state.homeRecallCd,
      homeRecallMaxCd: this.state.homeRecallMaxCd,
      recallChannelTime: this.state.recallChannelTime,
      recallChannelMax: this.state.recallChannelMax,
      marketTab: this.state.marketTab,
      marketFocusUid: this.state.marketFocusUid,
      marketFilter: { ...this.state.marketFilter },
      marketListings: this.state.marketListings.slice(),
      buyOrders: this.state.buyOrders.slice(),
      marketHistory: this.state.marketHistory.slice(),
      questIndex: this.state.questIndex,
      questCounts: { ...this.state.questCounts },
      questSystem: ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat()),
      atlasPingPos: this.state.atlasPingPos ?? null,
      playerX: this.playerGroup.position.x,
      playerZ: this.playerGroup.position.z,
      currentZone,
      activeEvent: this.state.activeEvent
        ? {
            zoneId: this.state.activeEvent.zoneId,
            name: this.state.activeEvent.name,
            x: this.state.activeEvent.x,
            z: this.state.activeEvent.z,
            timeLeft: this.state.activeEvent.timeLeft,
          }
        : null,
      bossInfo: this.state.bossActive
        ? {
            name: this.state.bossActive.name,
            hp: Math.max(0, Math.round(this.state.bossActive.hp)),
            maxHp: this.state.bossActive.maxHp,
            poise: Math.max(0, Math.round(this.state.bossActive.poiseCurrent)),
            maxPoise: this.state.bossActive.maxPoise,
            poiseBroken: this.state.bossActive.poiseBrokenTimer > 0,
          }
        : null,
      feed: this.feed.slice(),
      devCheats: { ...this.devCheats },
      revision: this.revision,
    }
  }

  // =========================================================================
  // DEV CHEAT / SANDBOX TESTING API
  // =========================================================================
  public devToggleCheat(key: keyof DevCheatFlags): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    this.devCheats[key] = !this.devCheats[key]
    if (key === 'noCooldown' && this.devCheats.noCooldown) {
      this.state.skillCds = [0, 0, 0]
      this.state.rmbHeavyCd = 0
      this.state.potionCd = 0
      this.state.resource = this.state.maxResource
    }
    if (key === 'godMode' && this.devCheats.godMode) {
      this.state.hp = this.state.maxHp
    }
    this.pushFeed(
      `[DEV] ${key}: ${this.devCheats[key] ? 'ON' : 'OFF'}`,
      this.devCheats[key] ? 'text-emerald-300 font-bold' : 'text-slate-300',
    )
    this.emit()
  }

  public devSetLevel(targetLevel: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const clamped = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(targetLevel)))
    const delta = clamped - this.state.level
    this.state.level = clamped
    this.state.xp = 0
    this.state.xpNext = calcXpNext(clamped)
    if (delta > 0) {
      this.state.statPts += delta * 2
    }
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = this.state.maxHp
    this.state.resource = this.state.maxResource
    this.vfxManager.spawnLevelUp(this.playerGroup.position.clone())
    this.audio.play('levelup')
    this.pushFeed(`[DEV] ตั้งเลเวลเป็น Lv.${clamped} (Stat Pts: ${this.state.statPts})`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devAddMastery(delta: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    this.state.level = MAX_PLAYER_LEVEL
    this.state.masteryLevel = Math.max(0, this.state.masteryLevel + Math.floor(delta))
    this.state.statPts += Math.max(0, Math.floor(delta))
    this.state.masteryPerkPoints = (this.state.masteryPerkPoints ?? 0) + Math.max(1, Math.floor(delta / 5))
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = this.state.maxHp
    this.vfxManager.spawnLevelUp(this.playerGroup.position.clone())
    this.pushFeed(`[DEV] Mastery Lv.${this.state.masteryLevel}`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devAddStatPoints(amount: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    this.state.statPts += Math.max(1, Math.floor(amount))
    this.pushFeed(`[DEV] +${amount} Stat Points`, 'text-sky-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devFullRestore(): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = this.state.maxHp
    this.state.resource = this.state.maxResource
    this.state.skillCds = [0, 0, 0]
    this.state.rmbHeavyCd = 0
    this.state.potionCd = 0
    this.state.homeRecallCd = 0
    this.state.dashCd = 0
    this.pushFeed('[DEV] รีเซ็ต HP / Resource / Cooldown ทั้งหมดแล้ว', 'text-emerald-300 font-bold')
    this.emit()
  }

  public devSwitchClass(classId: ClassId): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const clsDef = CLASSES[classId]
    if (!clsDef) return
    this.state.classId = classId
    this.state.resourceType = clsDef.resourceType ?? 'mana'
    this.state.resource = this.state.maxResource
    this.state.skillCds = [0, 0, 0]
    this.state.comboPoints = 0
    // Equip class-matching weapon if current weapon cannot cast this class's skills
    if (!hasClassWeaponMastery(classId, this.state.equipment.weapon)) {
      const starterWpnId = clsDef.starterEquipment.weapon
      if (starterWpnId) {
        const wpn = createItemInstance(starterWpnId)
        if (wpn) {
          this.state.equipment.weapon = wpn
          this.state.equipped = wpn
        }
      }
    }
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = this.state.maxHp
    this.buildPlayerMesh()
    this.vfxManager.spawnLevelUp(this.playerGroup.position.clone())
    this.pushFeed(`[DEV] เปลี่ยนอาชีพเป็น ${clsDef.name} (${clsDef.thTitle})`, 'text-purple-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devAddGold(amount: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    this.state.gold += Math.floor(amount)
    this.audio.play('coin')
    this.pushFeed(`[DEV] +${amount.toLocaleString()} Gold`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devAddAllMaterials(amount: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const keys = Object.keys(this.state.mats) as MaterialKey[]
    for (const k of keys) {
      this.state.mats[k] = (this.state.mats[k] ?? 0) + Math.floor(amount)
    }
    this.pushFeed(`[DEV] +${amount} วัตถุดิบทั้งหมด (${keys.length} ชนิด)`, 'text-emerald-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devUnlockAllWaystones(): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    for (const ws of WAYSTONES) {
      this.discoveredWaystones.add(ws.id)
    }
    this.pushFeed(`[DEV] ปลดล็อก Waystone ครบทุกโซน (${WAYSTONES.length} จุด)`, 'text-sky-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devTeleportZone(zoneId: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const z = ZONES.find((zn) => zn.id === zoneId)
    if (!z) return
    const ws = WAYSTONES.find((w) => w.zoneId === zoneId)
    if (ws) this.discoveredWaystones.add(ws.id)
    const tx = z.spawn.x
    const tz = z.spawn.z
    const ty = getWalkableHeight(tx, tz)
    this.playerGroup.position.set(tx, ty, tz)
    this.vfxManager.spawnPortalSwirl(new THREE.Vector3(tx, ty, tz), 0x38bdf8)
    this.audio.play('levelup')
    this.pushFeed(`[DEV] วาร์ปไป ${z.name} (${z.th})`, 'text-sky-300 font-bold')
    this.closeModal()
    this.emit()
  }

  public devSpawnItem(templateId: string, opts?: { rarity?: Rarity; plusLevel?: number }): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const inst = createItemInstance(templateId)
    if (!inst) return
    if (opts?.rarity) {
      inst.rarity = opts.rarity
      if (inst.slot) {
        rollAffixesForItem(inst, opts.rarity === 'mythic' ? 3 : 2, () => this.adapters.rng.nextFloat())
      }
    }
    if (opts?.plusLevel && opts.plusLevel > 0 && inst.slot) {
      inst.plus = Math.min(15, Math.floor(opts.plusLevel))
    }
    const res = addItemToGrid(this.state.gridItems, inst)
    if (!res) {
      this.audio.play('hit')
      this.pushFeed('[DEV] กระเป๋าเต็ม! เคลียร์ช่องก่อนเสกไอเทม', 'text-rose-300 font-bold')
      return
    }
    this.audio.play('coin')
    this.pushFeed(
      `[DEV] เสก ${inst.name}${inst.plus ? ` +${inst.plus}` : ''} (${inst.rarity.toUpperCase()})`,
      'text-amber-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public devSetEquippedWeaponPlus(plusLevel: number): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const wpn = this.state.equipment.weapon
    if (!wpn) return
    wpn.plus = Math.max(0, Math.min(15, Math.floor(plusLevel)))
    this.state.equipped = wpn
    this.buildPlayerMesh()
    this.vfxManager.spawnEnhanceResult(
      this.playerGroup.position.clone(),
      wpn.plus >= 12 ? 'mythic' : 'success',
    )
    this.pushFeed(`[DEV] อัปเกรดอาวุธเป็น +${wpn.plus}`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devEquipMythicKit(): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const cls = this.state.classId
    const classWeapons: Record<ClassId, string> = {
      knight: 'wpn_dragon_blade',
      barbarian: 'wpn_wyvern_axe',
      mage: 'wpn_astral_staff',
      ranger: 'wpn_starfall_bow',
      rogue: 'wpn_shadow_dagger',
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
      rollAffixesForItem(inst, 3, () => this.adapters.rng.nextFloat())
      this.state.equipment[s.slot] = inst
      if (s.slot === 'weapon') this.state.equipped = inst
    }
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = this.state.maxHp
    this.buildPlayerMesh()
    this.vfxManager.spawnEnhanceResult(this.playerGroup.position.clone(), 'mythic')
    this.pushFeed(`[DEV] สวมชุด Mythic +15 ครบเซ็ตสำหรับ ${cls.toUpperCase()}!`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public devSpawnEnemy(type: EnemyType): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const yaw = this.playerGroup.rotation.y
    const sx = this.playerGroup.position.x + Math.sin(yaw) * 8.5
    const sz = this.playerGroup.position.z + Math.cos(yaw) * 8.5
    this.spawnEnemy(type, sx, sz)
    this.vfxManager.spawnPortalSwirl(new THREE.Vector3(sx, getWalkableHeight(sx, sz), sz), 0xef4444)
    this.pushFeed(`[DEV] เสกมอนสเตอร์ ${type} ด้านหน้า`, 'text-rose-300 font-bold')
    this.emit()
  }

  public devKillNearbyEnemies(radius = 35): void {
    if (!IS_DEV_CHEATS_ENABLED) return
    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    let killed = 0
    for (const e of this.enemies) {
      if (e.dead) continue
      if (Math.hypot(e.x - px, e.z - pz) <= radius) {
        this.applyHitToEnemy(e, 9999, true, true, 9999)
        killed += 1
      }
    }
    this.pushFeed(`[DEV] กวาดมอนสเตอร์รอบตัว ${killed} ตัว`, 'text-rose-300 font-bold')
    this.emit()
  }

  public getPreviewHelpers(): PreviewHelpers {
    return {
      cloneChar: this.assets.cloneChar,
      cloneWeaponModel: this.assets.cloneWeaponModel,
      sharedRigAnimations: this.assets.sharedRigAnimations,
      assetsReady: this.previewReady || this.assetsReady,
    }
  }

  public async bootstrap(): Promise<void> {
    // 1. Immediately build zero-GLB terrain + sky + river and start the 3D render loop
    //    so the sunlit 3D world renders behind StartScreen on frame 1 (zero dark screen).
    const builderCtx = this.createWorldBuilderContext()
    buildTerrainBase(builderCtx)
    this.playerGroup.position.set(HUB_SPAWN.x, 0, HUB_SPAWN.z)
    this.snapCamFollow()
    window.addEventListener('storage', this.onStorageSync)
    window.addEventListener('beforeunload', this.onBeforeUnload)
    this.lastTime = performance.now()
    this.rafId = window.requestAnimationFrame(this.animate)

    // 2. Load 3D GLB assets (Phase 1: 5 hero classes first -> instant StartScreen previews;
    //    Phase 2: world props + remaining chars + CC0 packs in parallel).
    try {
      await this.assets.preloadAll(
        (text) => {
          if (this.disposed) return
          this.assetStatusText = text
          this.emit()
        },
        () => {
          if (this.disposed) return
          this.previewReady = true
          this.emit()
        },
      )
    } catch (err) {
      console.warn('Asset preload issue', err)
    }
    if (this.disposed) return

    this.previewReady = true

    // 3. Populate GLB-dependent world structures, foliage & player mesh
    this.populateWorldStructures(builderCtx)
    this.buildPlayerMesh()

    this.assetsReady = true
    this.assetStatusText = ''
    this.emit()

    // 4. Populate frontier enemies & bake 3D item icons in non-blocking slices
    this.populateFrontierEnemiesDeferred()
    try {
      bakeTemplateIconsDeferred(
        this.assets.cloneWeaponModel,
        () => {
          if (this.disposed) return
          this.syncAllItemIconUrls()
          this.emit()
        },
        () => this.disposed,
      )
    } catch (bakeErr) {
      console.warn('Item icon bake issue', bakeErr)
    }
  }

  private scheduleTimeout(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.activeTimeouts.delete(id)
      if (!this.disposed) fn()
    }, ms)
    this.activeTimeouts.add(id)
  }

  private syncAllItemIconUrls(): void {
    this.state.gridItems.forEach((it) => applyIconUrlToItem(it))
    this.state.storageItems.forEach((it) => applyIconUrlToItem(it))
    ;(Object.keys(this.state.equipment) as EquipmentSlotId[]).forEach((slot) => {
      applyIconUrlToItem(this.state.equipment[slot])
    })
    applyIconUrlToItem(this.state.equipped)
    this.state.marketListings.forEach((l) => applyIconUrlToItem(l.item))
  }

  private createWorldBuilderContext(): WorldBuilderContext {
    const noise = createSeededNoise(SCATTER_SEED)
    return {
      scene: this.scene,
      textures: this.textures,
      waterMat: this.waterMat,
      riverWaterMat: this.riverWaterMat,
      trunkMat: this.trunkMat,
      river: this.river,
      noise,
      instancer: this.propInstancer,
      chunkManager: this.chunkManager,
      worldObstacles: this.worldObstacles,
      animatedProps: this.animatedProps,
      cloneAsset: this.assets.cloneAsset,
      loadTownModel: (key, tintHex) => {
        const res = this.assets.loadModelWithFallback(key, undefined, tintHex)
        return res ? res.root : null
      },
      addObstacle: (x, z, r) => {
        const ob = { x, z, r }
        this.worldObstacles.push(ob)
        this.obstacleGrid.insert(ob)
      },
      registerWorldLabel: (opts) => this.registerWorldLabel(opts),
      spawnResourceNode: (kind, x, z, isEvent) => {
        this.spawnResourceNode(kind, x, z, isEvent)
      },
      spawnTreasureChest: (x, z, gold, isEvent) => {
        this.spawnTreasureChest(x, z, gold, isEvent)
      },
      openModal: (m) => this.openModal(m),
      trySummonBoss: () => this.trySummonBoss(),
      onRiftInteract: () => {
        if (this.state.level < 10) {
          this.pushFeed('Abyssal Rift ปลดล็อกที่ Lv.10!', 'text-amber-300 font-bold')
          return
        }
        this.openModal('rift')
      },
      addChunkObject: (obj, x, z) => this.attachToChunk(obj, x, z),
    }
  }

  private populateWorldStructures(builderCtx: WorldBuilderContext): void {
    buildTerrainProps(builderCtx)
    buildSunhavenCitadel(builderCtx)
    buildEmeraldMeadow(builderCtx)
    buildSunlitCoast(builderCtx)
    buildWhisperingRuins(builderCtx)
    buildSunscarredBadlands(builderCtx)
    buildIroncragMines(builderCtx)
    buildFrostpeakTundra(builderCtx)
    buildWyvernSanctum(builderCtx)
    buildObsidianFrontier(builderCtx)
    this.spawnUpgradedWorldPois()
    this.groundDecalTex = growWilds(
      builderCtx,
      this.renderer,
      this.resourceNodes,
      this.treasureChests,
    )
    this.propInstancer.flush(this.scene, this.assets.clonePropOrTownV2, this.chunkManager)
  }

  private attachToChunk(obj: THREE.Object3D, x: number, z: number): void {
    this.chunkManager.attachObjectToChunk(this.scene, obj, x, z)
  }

  private spawnUpgradedWorldPois(): void {
    // 1. Expanded Frontier Harvest Nodes across all 8 wild zones (76 total with biomes.ts nodes)
    // Zone 1: Extra Wood (2) + Wild Herbs (8)
    const z1Wood: Array<[number, number]> = [
      [154, 152],
      [96, 98],
    ]
    for (const [nx, nz] of z1Wood) this.spawnResourceNode('wood', nx, nz, false)

    const z1Herbs: Array<[number, number]> = [
      [88, 122],
      [112, 156],
      [148, 108],
      [172, 134],
      [198, 114],
      [162, 62],
      [134, 88],
      [210, 146],
    ]
    for (const [nx, nz] of z1Herbs) this.spawnResourceNode('herb', nx, nz, false)

    // Zone 2: Sunlit Coast — Coral/Pearls (8) + Driftwood (2)
    const z2Coral: Array<[number, number]> = [
      [-44, 310],
      [-26, 344],
      [12, 338],
      [42, 318],
      [-62, 294],
      [-94, 342],
      [28, 362],
      [-4, 368],
    ]
    for (const [nx, nz] of z2Coral) this.spawnResourceNode('coral', nx, nz, false)
    for (const [nx, nz] of [
      [-28, 266],
      [18, 282],
    ] as Array<[number, number]>) {
      this.spawnResourceNode('wood', nx, nz, false)
    }

    // Zone 3: Whispering Jungle Ruins — Wild Herbs (6)
    const z3Herbs: Array<[number, number]> = [
      [-146, 128],
      [-164, 72],
      [-208, 124],
      [-224, 88],
      [-186, 144],
      [-138, 86],
    ]
    for (const [nx, nz] of z3Herbs) this.spawnResourceNode('herb', nx, nz, false)

    // Zone 4: Sunscarred Badlands — Sunstone (8)
    const z4Sunstone: Array<[number, number]> = [
      [252, 162],
      [284, 214],
      [318, 178],
      [334, 224],
      [298, 248],
      [266, 232],
      [362, 206],
      [312, 146],
    ]
    for (const [nx, nz] of z4Sunstone) this.spawnResourceNode('sunstone', nx, nz, false)

    // Zone 5: Ironcrag Highlands — Extra Iron (2) + Extra Mythril (2)
    for (const [nx, nz] of [
      [196, -98],
      [224, -158],
    ] as Array<[number, number]>) {
      this.spawnResourceNode('iron', nx, nz, false)
    }
    for (const [nx, nz] of [
      [246, -138],
      [208, -198],
    ] as Array<[number, number]>) {
      this.spawnResourceNode('mythril', nx, nz, false)
    }

    // Zone 6: Frostpeak Tundra — Frostcrystal (8)
    const z6Frost: Array<[number, number]> = [
      [268, -242],
      [304, -282],
      [338, -264],
      [322, -318],
      [286, -328],
      [368, -296],
      [344, -356],
      [252, -278],
    ]
    for (const [nx, nz] of z6Frost) this.spawnResourceNode('frostcrystal', nx, nz, false)

    // Zone 8: Astral Ore resource nodes (Extraction Zone, 6 nodes)
    const astralSpots: Array<[number, number]> = [
      [-256, -184],
      [-284, -216],
      [-248, -284],
      [-216, -134],
      [-298, -172],
      [-236, -238],
    ]
    for (const [ax, az] of astralSpots) {
      this.spawnResourceNode('astralOre', ax, az, false)
    }

    // 1b. 9 Biome Waystones (1 per biome, discover within 6u for Atlas Fast Travel)
    const wsBaseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 })
    const wsGemMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    })
    for (const ws of WAYSTONES) {
      // Zone 0 Sunhaven waystone is built inside buildSunhavenCitadel from
      // SUNHAVEN_LANDMARKS (single source of truth).
      // Zone 3 Whispering Ruins waystone obelisk is built inside
      // buildWhisperingRuins from whisperingRuinsBlueprint (single source).
      if (ws.zoneId === 0 || ws.zoneId === 3) continue
      const wy = getTerrainHeight(ws.x, ws.z)
      const g = new THREE.Group()
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 0.45, 6), wsBaseMat)
      plinth.position.y = 0.22
      plinth.receiveShadow = true
      g.add(plinth)
      const pillar = this.assets.cloneAsset('pillar', 1.45)
      if (pillar) {
        pillar.position.y = 0.4
        g.add(pillar)
      }
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), wsGemMat)
      crystal.position.y = 2.8
      g.add(crystal)
      this.animatedProps.push({ mesh: crystal, kind: 'float', baseY: 2.8, phase: ws.zoneId * 0.9 })
      g.position.set(ws.x, wy, ws.z)
      this.attachToChunk(g, ws.x, ws.z)
      this.worldObstacles.push({ x: ws.x, z: ws.z, r: 1.25 })
      this.obstacleGrid.insert({ x: ws.x, z: ws.z, r: 1.25 })
      this.registerWorldLabel({
        kind: 'interact',
        title: ws.th,
        action: 'เปิดแผนที่ Waystone [Q]',
        pos: new THREE.Vector3(ws.x, wy + 3.4, ws.z),
        radius: 6,
        softRadius: 14,
        onInteract: () => this.openModal('atlas'),
      })
    }

    // 2. Shrines of Power (Frenzy, Fortune, Aegis) — Kenney open-source stone pillar + glowing arcane shrine
    const shrineColors = { frenzy: 0xef4444, fortune: 0xfacc15, aegis: 0x38bdf8 } as const
    const stoneBaseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 })
    const stoneRimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.82 })
    for (const sh of SHRINES_OF_POWER) {
      const sy = getTerrainHeight(sh.x, sh.z)
      const col = shrineColors[sh.kind]
      const g = new THREE.Group()

      // Stepped octagonal stone dais
      const step1 = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.95, 0.34, 8), stoneRimMat)
      step1.position.y = 0.17
      step1.receiveShadow = true
      g.add(step1)
      const step2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.28, 8), stoneBaseMat)
      step2.position.y = 0.48
      step2.receiveShadow = true
      g.add(step2)

      // Glowing rune ring around pedestal
      const runeRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.42, 0.06, 8, 24),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }),
      )
      runeRing.rotation.x = Math.PI / 2
      runeRing.position.y = 0.38
      g.add(runeRing)

      // Open-source Kenney pillar.glb centerpiece (fallback to sculpted column if missing)
      const glbPillar = this.assets.cloneAsset('pillar', 1.75)
      if (glbPillar) {
        glbPillar.position.y = 0.55
        g.add(glbPillar)
      } else {
        const fallback = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 2.4, 8), stoneBaseMat)
        fallback.position.y = 1.75
        g.add(fallback)
      }

      // Floating glowing crystal + halo ring
      const orbGroup = new THREE.Group()
      const orbMat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 1.15,
        roughness: 0.2,
        metalness: 0.3,
      })
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), orbMat)
      orb.scale.set(0.85, 1.35, 0.85)
      orbGroup.add(orb)
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.78, 0.045, 8, 24),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 }),
      )
      halo.rotation.x = Math.PI / 3
      orbGroup.add(halo)
      orbGroup.position.y = 3.55
      g.add(orbGroup)

      // Subtle vertical aura beam
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.72, 6.2, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      )
      beam.position.y = 3.2
      g.add(beam)

      g.position.set(sh.x, sy, sh.z)
      this.attachToChunk(g, sh.x, sh.z)
      const shrineOb = { x: sh.x, z: sh.z, r: 1.45 }
      this.worldObstacles.push(shrineOb)
      this.obstacleGrid.insert(shrineOb)
      this.shrineStates.set(sh.id, { cooldown: 0, orbMat, beam, ring: runeRing, color: col })
      this.animatedProps.push({ mesh: orbGroup, kind: 'float', baseY: 3.55, phase: sh.x * 0.2 })
      this.registerWorldLabel({
        kind: 'interact',
        title: sh.label,
        action: 'รับบัฟ 90s (CD 3 นาที)',
        hotkey: 'E',
        pos: new THREE.Vector3(sh.x, sy + 4.3, sh.z),
        radius: 5.5,
        softRadius: 14,
        hitRoot: g,
        clickRadius: 8,
        onInteract: () => this.activateShrine(sh.id, sh.kind, sh.label),
      })
    }

    // 3. Zone 5 Extraction Shrines — stepped obsidian dais + 4 Kenney stone pillars + glowing teal beacon
    const exStoneMat = new THREE.MeshStandardMaterial({ color: 0x3f3856, roughness: 0.78 })
    const exTrimMat = new THREE.MeshStandardMaterial({ color: 0x2a243b, roughness: 0.82 })
    for (const ex of EXTRACTION_SHRINES) {
      const ey = getTerrainHeight(ex.x, ex.z)
      const g = new THREE.Group()

      // Stepped circular obsidian sanctuary platform
      const base1 = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.9, 0.3, 12), exTrimMat)
      base1.position.y = 0.15
      base1.receiveShadow = true
      g.add(base1)
      const base2 = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.2, 0.24, 12), exStoneMat)
      base2.position.y = 0.42
      base2.receiveShadow = true
      g.add(base2)

      // 4 surrounding Kenney open-source stone pillars angled slightly inward
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + Math.PI / 4
        const px = Math.cos(ang) * 2.15
        const pz = Math.sin(ang) * 2.15
        const pil = this.assets.cloneAsset('pillar', 1.45)
        if (pil) {
          pil.traverse((o) => {
            const m = o as THREE.Mesh
            if (m.isMesh && m.material) {
              const cm = (Array.isArray(m.material) ? m.material[0] : m.material).clone() as THREE.MeshStandardMaterial
              if (cm.color) cm.color.setHex(0x53486e)
              m.material = cm
            }
          })
          pil.position.set(px, 0.3, pz)
          pil.rotation.y = -ang
          g.add(pil)
        }
      }

      // Glowing teal rune ring + floating extraction crystal
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.72, 0.08, 8, 28),
        new THREE.MeshStandardMaterial({
          color: 0x2dd4bf,
          emissive: 0x14b8a6,
          emissiveIntensity: 1.15,
        }),
      )
      ring.rotation.x = Math.PI / 2
      ring.position.y = 0.56
      g.add(ring)

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({
          color: 0x5eead4,
          emissive: 0x14b8a6,
          emissiveIntensity: 1.25,
          roughness: 0.2,
        }),
      )
      crystal.scale.set(0.8, 1.4, 0.8)
      crystal.position.y = 2.45
      g.add(crystal)
      this.animatedProps.push({ mesh: crystal, kind: 'float', baseY: 2.45, phase: ex.x * 0.15 })

      // Tall semi-transparent beacon beam visible through Zone 5 fog
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.78, 16, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x5eead4,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      )
      beam.position.y = 8.4
      g.add(beam)

      g.position.set(ex.x, ey, ex.z)
      this.attachToChunk(g, ex.x, ex.z)
      this.registerWorldLabel({
        kind: 'interact',
        title: ex.label,
        action: 'ส่งของ Zone 5 เข้าคลังปลอดภัย',
        hotkey: 'E',
        pos: new THREE.Vector3(ex.x, ey + 4.1, ex.z),
        radius: 6.5,
        softRadius: 18,
        hitRoot: g,
        clickRadius: 9,
        onInteract: () => this.extractZone5Loot(),
      })
    }

    // Sunhaven Abyssal Rift Portal & Training Dummy are built inside
    // buildSunhavenCitadel from SUNHAVEN_LANDMARKS (single source of truth).
  }

  private activateShrine(shrineId: string, kind: 'frenzy' | 'fortune' | 'aegis', label: string): void {
    const st = this.shrineStates.get(shrineId)
    if (st && st.cooldown > 0) {
      this.audio.play('hit')
      this.pushFeed(
        `แท่นพลังกำลังฟื้นฟู (รออีก ${Math.ceil(st.cooldown)} วินาที)`,
        'text-[#94a3b8]',
      )
      return
    }
    if (st) {
      st.cooldown = 180
      st.orbMat.color.setHex(0x475569)
      st.orbMat.emissiveIntensity = 0.08
      st.beam.visible = false
      st.ring.visible = false
    }
    const col = kind === 'frenzy' ? 0xef4444 : kind === 'fortune' ? 0xfacc15 : 0x38bdf8
    this.state.shrineBuffType = kind
    this.state.shrineBuffTime = 90
    this.audio.play('levelup')
    this.combatVfx.spawnShockwave(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      4.5,
      col,
      0.55,
    )
    this.combatVfx.spawnPillar(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      col,
      1.2,
      5.5,
    )
    this.spawnParticles(this.playerGroup.position.x, this.playerGroup.position.y + 1.5, this.playerGroup.position.z, col, 22)
    this.pushFeed(`รับพรจาก ${label} (90 วินาที · แท่นฟื้นฟูใน 3 นาที)`, 'text-amber-300 font-bold')
    this.emit()
  }

  public extractZone5Loot(): void {
    let extracted = 0
    let astralOreExtracted = 0
    for (let i = this.state.gridItems.length - 1; i >= 0; i--) {
      const it = this.state.gridItems[i]
      if (it.unextractedZone5) {
        const qty = it.qty || 1
        extracted += qty
        if (it.matKey === 'astralOre' || it.templateId === 'mat_astral_ore') {
          astralOreExtracted += qty
          this.state.mats.astralOre += qty
          this.state.gridItems.splice(i, 1)
        } else {
          it.unextractedZone5 = false
        }
      }
    }
    if (extracted <= 0) {
      this.pushFeed('แท่น Extraction พร้อมใช้งาน — ไม่มีไอเทม Zone 8 ค้างในกระเป๋า', 'text-[#94a3b8]')
      return
    }
    this.audio.play('levelup')
    this.combatVfx.spawnShockwave(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      5.0,
      0x2dd4bf,
      0.6,
    )
    this.combatVfx.spawnPillar(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      0x5eead4,
      1.3,
      7.0,
    )
    this.spawnParticles(this.playerGroup.position.x, this.playerGroup.position.y + 1.6, this.playerGroup.position.z, 0x2dd4bf, 24)
    this.pushFeed(
      `Extract สำเร็จ! เก็บไอเทม Zone 8 (${extracted} ชิ้น${astralOreExtracted > 0 ? ` · +${astralOreExtracted} Astral Ore เข้าคลัง` : ''}) ปลอดภัย 100%`,
      'text-purple-300 font-bold',
    )
    if (astralOreExtracted > 0) {
      recordQuestEvent(this.state, { kind: 'extract_astral', zoneId: 8, amount: astralOreExtracted })
    }
    this.persistWalletProfile()
    this.emit()
  }

  public exportSaveJson(): string {
    const payload = this.buildWalletSavePayload()
    return this.adapters.persistence.exportBackupJson(payload)
  }

  public importSaveJson(raw: string): boolean {
    try {
      const migrated = this.adapters.persistence.importBackupJson(raw)
      if (migrated.classId && migrated.classId !== this.state.classId) {
        applyClassSelection(this.state, migrated.classId, false)
      }
      this.applyWalletSave(migrated, true)
      this.buildPlayerMesh()
      this.persistWalletProfile()
      this.pushFeed('✅ นำเข้าไฟล์เซฟ JSON สำเร็จ!', 'text-emerald-300 font-bold')
      this.emit()
      return true
    } catch {
      this.pushFeed('❌ ไฟล์เซฟ JSON ไม่ถูกต้อง', 'text-rose-300')
      return false
    }
  }

  public spendRiftRerollGold(): boolean {
    if (this.state.gold < 50) return false
    this.state.gold -= 50
    this.audio.play('coin')
    this.persistWalletProfile()
    this.emit()
    return true
  }

  private clearRiftArenaVisuals(): void {
    if (this.riftArenaRing) {
      this.scene.remove(this.riftArenaRing)
      this.riftArenaRing.geometry.dispose()
      ;(this.riftArenaRing.material as THREE.Material).dispose()
      this.riftArenaRing = null
    }
    if (this.savedNormalFogColor !== null && this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.setHex(this.savedNormalFogColor)
      this.scene.fog.density = this.savedNormalFogDensity ?? 0.0045
      this.savedNormalFogColor = null
      this.savedNormalFogDensity = null
    }
    // Remove any lingering Rift enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].isRift) {
        this.scene.remove(this.enemies[i].mesh)
        this.enemies.splice(i, 1)
      }
    }
  }

  private spawnRiftWave(rift: NonNullable<GameState['activeRift']>, count: number): void {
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
      const mob = this.spawnEnemy(t, rx, rz, cx, cz, true, Math.random() < 0.25)
      mob.isRift = true
      mob.vision = 48
      mob.leash = 52
      mob.maxHp = Math.round(mob.maxHp * mults.hpMult)
      mob.hp = mob.maxHp
      mob.def = Math.round(mob.def * mults.defMult)
      mob.dmg = Math.round(mob.dmg * mults.dmgMult)
    }
  }

  public startAbyssalRift(
    tier = 1,
    mutators?: string[],
    juiced = false,
    pushedDeeper = false,
    carryUnbanked?: { gold: number; dust: number; shards: number; items: ItemInstance[] },
  ): void {
    if (this.state.level < 10) {
      this.pushFeed('Abyssal Rift ปลดล็อกที่ Lv.10!', 'text-amber-300 font-bold')
      return
    }
    if (!pushedDeeper && this.state.activeRift && !this.state.activeRift.completed) {
      this.pushFeed('คุณอยู่ใน Abyssal Rift แล้ว! เคลียร์รอบนี้ให้จบก่อน', 'text-amber-300')
      return
    }
    if (!pushedDeeper) {
      if (this.state.mats.riftKey < 1) {
        this.pushFeed('ต้องใช้ 1 Rift Key (คราฟต์ได้ที่โรงตีเหล็ก)', 'text-rose-300')
        return
      }
      if (juiced && (this.state.gold < 120 || this.state.mats.rune < 1)) {
        this.pushFeed('ต้องใช้ 120 Gold + 1 Runestone สำหรับ Juice Rift', 'text-rose-300')
        return
      }
      this.state.mats.riftKey -= 1
      if (juiced) {
        this.state.gold -= 120
        this.state.mats.rune -= 1
      }
    }

    this.clearRiftArenaVisuals()
    const rift = createAbyssalRift(tier, () => this.adapters.rng.nextFloat(), {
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
    this.state.activeRift = rift

    // Isolated Void Arena + distinct violet-crimson FogExp2 override
    const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
    const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
    const rad = rift.arenaRadius ?? RIFT_ARENA_RADIUS
    const arenaY = getWalkableHeight(cx, cz) + 0.08
    if (this.scene.fog instanceof THREE.FogExp2 && this.savedNormalFogColor === null) {
      this.savedNormalFogColor = this.scene.fog.color.getHex()
      this.savedNormalFogDensity = this.scene.fog.density
      this.scene.fog.color.setHex(0x1f0a2e)
      this.scene.fog.density = 0.011
    }
    const ringGeo = new THREE.RingGeometry(rad - 0.8, rad + 0.4, 48)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.riftArenaRing = new THREE.Mesh(ringGeo, ringMat)
    this.riftArenaRing.rotation.x = -Math.PI / 2
    this.riftArenaRing.position.set(cx, arenaY + 0.25, cz)
    this.scene.add(this.riftArenaRing)

    this.playerGroup.position.set(cx, arenaY, cz)
    this.snapCamFollow()
    this.spawnRiftWave(rift, 6)
    this.vfxManager.spawnPortalSwirl(new THREE.Vector3(cx, arenaY + 0.5, cz), 0xa855f7)
    this.audio.play('boss')
    this.pushFeed(
      `${pushedDeeper ? 'PUSH DEEPER 2×! ' : ''}เปิด Abyssal Rift Tier ${rift.tier}! Mutators: ${rift.mutators.join(', ')}`,
      'text-purple-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public extractRiftSafe(): void {
    const rift = this.state.activeRift
    if (!rift || !rift.portalsSpawned) return
    const g = rift.unbankedGold ?? 0
    const d = rift.unbankedDust ?? 0
    const s = rift.unbankedShards ?? 0
    const items = rift.unbankedItems ?? []
    this.state.gold += g
    this.state.mats.arcaneDust += d
    this.state.mats.reforgeShards += s
    for (const it of items) {
      applyIconUrlToItem(it)
      this.addItemToPlayerPack(it)
    }
    this.clearRiftArenaVisuals()
    this.state.activeRift = null
    this.playerGroup.position.set(HUB_SPAWN.x, getWalkableHeight(HUB_SPAWN.x, HUB_SPAWN.z), HUB_SPAWN.z)
    this.snapCamFollow()
    this.audio.play('levelup')
    this.pushFeed(
      `Extract Rift สำเร็จ! รับ +${g} G, +${d} Dust, +${s} Shards${items.length ? ` และไอเทม ${items.length} ชิ้น` : ''}`,
      'text-emerald-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public pushRiftDeeper(): void {
    const rift = this.state.activeRift
    if (!rift || !rift.portalsSpawned) return
    const carry = {
      gold: rift.unbankedGold ?? 0,
      dust: rift.unbankedDust ?? 0,
      shards: rift.unbankedShards ?? 0,
      items: rift.unbankedItems ?? [],
    }
    this.startAbyssalRift(rift.tier + 1, undefined, rift.juiced, true, carry)
  }

  private startSkillMotion(opts: {
    dirX: number
    dirZ: number
    distance: number
    duration: number
    jumpHeight?: number
    spinTurns?: number
    backflip?: boolean
    trailColor?: number
    faceYaw?: number
    onArrive?: (x: number, z: number) => void
  }): void {
    if (this.activeSkillMotion && this.playerModelRoot) {
      this.playerModelRoot.rotation.x = 0
      this.playerModelRoot.rotation.y = 0
    }
    const len = Math.hypot(opts.dirX, opts.dirZ) || 1
    this.activeSkillMotion = {
      dirX: opts.dirX / len,
      dirZ: opts.dirZ / len,
      totalDist: Math.max(0, opts.distance),
      movedDist: 0,
      elapsed: 0,
      duration: Math.max(0.08, opts.duration),
      jumpHeight: opts.jumpHeight ?? 0,
      spinTurns: opts.spinTurns ?? 0,
      backflip: opts.backflip ?? false,
      trailColor: opts.trailColor ?? 0x38bdf8,
      trailAcc: 0,
      faceYaw: opts.faceYaw ?? Math.atan2(opts.dirX, opts.dirZ),
      onArrive: opts.onArrive,
    }
  }

  public castSkill(slot: 0 | 1 | 2): void {
    if (!this.state.started || this.state.dying || this.activeModal) return
    const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
    if (curZone.id === 0 && !this.devCheats.skillsInTown) {
      this.pushFeed('🛡️ อยู่ในเมืองปลอดภัย — ออกนอกเมืองเพื่อใช้สกิล', 'text-slate-300')
      return
    }
    const kit = CLASS_KITS[this.state.classId]
    const spec = kit.skills[slot]
    if (!spec) return
    const reqLv = getSkillUnlockLevel(slot)
    if (this.state.level < reqLv) {
      this.pushFeed(`🔒 สกิล ${spec.key} (${spec.name}) ปลดล็อกที่ Lv.${reqLv}`, 'text-amber-300')
      return
    }
    if (!this.devCheats.noCooldown && this.state.skillCds[slot] > 0) return

    const computed = computePlayerStats(this.state)
    const rankInfo = getSkillRankInfo(this.state.level)
    if (!hasClassWeaponMastery(this.state.classId, this.state.equipment.weapon)) {
      this.pushFeed(`⚠️ ต้องสวมอาวุธตรงสาย ${this.state.classId.toUpperCase()} เพื่อปลดล็อกสกิล ${spec.key}`, 'text-amber-300')
      return
    }
    if (!this.devCheats.noCooldown && this.state.resource < spec.cost) {
      this.pushFeed(`⚡ ${kit.resourceLabel} ไม่พอ (ต้องการ ${spec.cost})`, 'text-sky-300')
      return
    }

    if (!this.devCheats.noCooldown) {
      this.state.resource = Math.max(0, this.state.resource - spec.cost)
      const cd = Math.max(1.2, spec.cooldown * rankInfo.cdMult * (1 - computed.cdr))
      this.state.skillCds[slot] = cd
      this.state.skillMaxCds[slot] = cd
    } else {
      this.state.skillCds[slot] = 0
    }

    if (this.touchMode) {
      this.updateTouchFacingAim()
    }

    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    const dx = this.aimPoint.x - px
    const dz = this.aimPoint.z - pz
    const len = Math.hypot(dx, dz) || 1
    const dirX = dx / len
    const dirZ = dz / len

    // Mage passive (unlocked at Lv.5): every 3rd skill is guaranteed 100% Crit
    let forceCrit = false
    if (this.state.classId === 'mage' && this.state.level >= 5) {
      this.state.mageCastCount += 1
      if (this.state.mageCastCount >= 3) {
        forceCrit = true
        this.state.mageCastCount = 0
        this.pushFeed('✨ Arcane Surge! สกิลนี้ติดคริติคอล 100%', 'text-purple-300 font-bold')
      }
    }

    this.audio.play(slot === 2 ? 'boss' : 'crit')
    this.spawnFloatingText(px, 2.7, pz, `${spec.name}!`, 'text-amber-200 font-bold')

    const hitInRadius = (
      cx: number,
      cz: number,
      radius: number,
      mul: number,
      statuses?: Array<{ kind: 'burn' | 'bleed' | 'freeze' | 'slow' | 'stun' | 'armor_break'; dur: number; dps?: number }>,
      poiseDmg = 28,
      overrideCrit?: boolean,
    ) => {
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - cx, e.z - cz) <= radius + e.r) {
          this.applyHitToEnemy(
            e,
            mul * rankInfo.dmgMult * (1 + (computed.skillDmgPct ?? 0)),
            true,
            overrideCrit ?? forceCrit,
            poiseDmg * rankInfo.poiseMult,
          )
          if (statuses && !e.dead) {
            for (const st of statuses) {
              applyStatusToEnemy(e, st.kind, st.dur, { dps: st.dps })
              this.vfxManager.spawnStatusTick(
                new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z),
                st.kind,
              )
            }
          }
        }
      }
    }

    const cls = this.state.classId
    const aimYaw = Math.atan2(dirX, dirZ)
    this.playerGroup.rotation.y = aimYaw
    if (cls === 'knight') {
      if (slot === 0) {
        // Shield Bash: smooth forward lunge over 0.18s with blue charge trail, slamming on arrival
        this.setPlayerAnim('block_bash', { force: true, loop: false, lock: 0.32 })
        this.startSkillMotion({
          dirX,
          dirZ,
          distance: 3.4,
          duration: 0.18,
          jumpHeight: 0.25,
          trailColor: 0x60a5fa,
          faceYaw: aimYaw,
          onArrive: (nx, nz) => {
            if (this.disposed || this.state.dying) return
            this.triggerCamShake(0.18)
            this.vfxManager.spawnShieldBash(new THREE.Vector3(nx, getWalkableHeight(nx, nz), nz), aimYaw, 4.4)
            hitInRadius(
              nx,
              nz,
              4.2,
              1.75,
              [
                { kind: 'stun', dur: 1.2 },
                { kind: 'armor_break', dur: 5 },
              ],
              52,
            )
          },
        })
      } else if (slot === 1) {
        this.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.42 })
        this.state.shieldHp = Math.round(this.state.maxHp * 0.3)
        this.state.shieldTime = 4.0
        this.vfxManager.spawnAegisCast(new THREE.Vector3(px, getWalkableHeight(px, pz), pz))
      } else {
        // Real 6s pulsing holy consecration field (1.0s ticks: +6% MaxHP heal + 0.75x AoE)
        this.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.5 })
        this.vfxManager.spawnHolyZone(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 6.5, 6.0)
        this.activeSkillZones.push({
          kind: 'holy',
          x: px,
          z: pz,
          radius: 6.5,
          remaining: 6.0,
          tickAcc: 1.0,
          interval: 1.0,
          forceCrit,
          rankMul: rankInfo.dmgMult,
          poiseMul: rankInfo.poiseMult,
        })
      }
    } else if (cls === 'barbarian') {
      if (slot === 0) {
        // Whirlwind: full 360 spinning cleave animation + slight forward drift
        this.setPlayerAnim('spin', { force: true, loop: false, lock: 0.42 })
        this.startSkillMotion({
          dirX,
          dirZ,
          distance: 1.1,
          duration: 0.36,
          spinTurns: 1.5,
          trailColor: 0xf97316,
          faceYaw: aimYaw,
        })
        this.vfxManager.spawnWhirlwindBurst(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 5.2)
        hitInRadius(px, pz, 5.2, 1.85, undefined, 34)
      } else if (slot === 1) {
        this.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.44 })
        this.state.warCryTime = 6.0
        this.vfxManager.spawnWarCry(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 6.4)
        hitInRadius(px, pz, 6.0, 0.85, [{ kind: 'bleed', dur: 4, dps: computed.atk * 0.35 }], 26)
      } else {
        // Earthshatter: true airborne Leap Slam (2.6u parabolic arc over 0.34s) slamming on landing!
        this.setPlayerAnim('jump_leap', { force: true, loop: false, lock: 0.46 })
        this.startSkillMotion({
          dirX,
          dirZ,
          distance: 4.8,
          duration: 0.34,
          jumpHeight: 2.6,
          trailColor: 0xf97316,
          faceYaw: aimYaw,
          onArrive: (nx, nz) => {
            if (this.disposed || this.state.dying) return
            this.setPlayerAnim('melee_axe', { force: true, loop: false, lock: 0.28 })
            this.triggerCamShake(0.45)
            this.audio.play('boss')
            this.vfxManager.spawnEarthshatter(new THREE.Vector3(nx, getWalkableHeight(nx, nz), nz), 6.0)
            for (const e of this.enemies) {
              if (e.dead) continue
              if (Math.hypot(e.x - nx, e.z - nz) <= 6.0 + e.r) {
                const massivePoise = e.role === 'boss' ? e.maxPoise * 0.6 : e.maxPoise * 1.1
                this.applyHitToEnemy(e, 3.2 * rankInfo.dmgMult, true, forceCrit, massivePoise)
                if (!e.dead) applyStatusToEnemy(e, 'stun', 1.4)
              }
            }
          },
        })
      }
    } else if (cls === 'mage') {
      if (slot === 0) {
        this.setPlayerAnim('cast_shoot', { force: true, loop: false, lock: 0.34 })
        // Traveling Fireball orb (28u/s) that explodes in 3.6u AoE + Burn on impact
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.38, 10, 10),
          new THREE.MeshBasicMaterial({ color: 0xfef08a }),
        )
        const sx = px + dirX * 1.1
        const sz = pz + dirZ * 1.1
        const sy = getWalkableHeight(sx, sz) + 1.3
        orb.position.set(sx, sy, sz)
        this.scene.add(orb)
        this.vfxManager.spawnFireballCast(new THREE.Vector3(sx, sy, sz), aimYaw)
        this.vfxManager.spawnFireballTrail(orb)
        this.projectiles.push({
          mesh: orb,
          vx: dirX * 28,
          vz: dirZ * 28,
          life: 0.9,
          ax: dirX,
          az: dirZ,
          owner: 'player',
          dmg: 2.1 * rankInfo.dmgMult,
          radius: 0.65,
          color: 0xf97316,
          splashRadius: 3.6,
          inflictStatus: 'burn',
          poiseDmg: 32 * rankInfo.poiseMult,
        })
      } else if (slot === 1) {
        // Frost Nova + smooth backward Arcane Glide over 0.2s (no instant teleport!)
        this.setPlayerAnim('dodge_back', { force: true, loop: false, lock: 0.3 })
        const fromPos = new THREE.Vector3(px, getWalkableHeight(px, pz) + 1.0, pz)
        this.vfxManager.spawnFrostNova(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 5.5)
        hitInRadius(px, pz, 5.5, 1.25, [{ kind: 'freeze', dur: 2.0 }], 30)
        this.startSkillMotion({
          dirX: -dirX,
          dirZ: -dirZ,
          distance: 4.5,
          duration: 0.2,
          jumpHeight: 0.55,
          trailColor: 0x38bdf8,
          faceYaw: aimYaw,
          onArrive: (nx, nz) => {
            if (this.disposed || this.state.dying) return
            this.vfxManager.spawnArcaneBlink(fromPos, new THREE.Vector3(nx, getWalkableHeight(nx, nz) + 1.0, nz))
          },
        })
      } else {
        this.setPlayerAnim('cast_raise', { force: true, loop: false, lock: 0.52 })
        // 6 staggered meteors plummeting from sky over 4.2s (0.7s intervals)
        const tx = px + dirX * Math.min(15, len)
        const tz = pz + dirZ * Math.min(15, len)
        for (let m = 0; m < 6; m++) {
          const ang = (m / 6) * Math.PI * 2 + Math.random() * 0.6
          const rad = m === 0 ? 0 : 1.5 + Math.random() * 4.2
          const mx = tx + Math.cos(ang) * rad
          const mz = tz + Math.sin(ang) * rad
          this.scheduleTimeout(() => {
            if (this.disposed || this.state.dying) return
            this.vfxManager.spawnMeteorStrike(
              new THREE.Vector3(mx, getWalkableHeight(mx, mz), mz),
              4.2,
              0.46,
              () => {
                if (this.disposed || this.state.dying) return
                this.triggerCamShake(0.28)
                this.audio.play('boss')
                hitInRadius(mx, mz, 4.2, 0.95, [{ kind: 'burn', dur: 4, dps: computed.atk * 0.45 }], 24)
              },
            )
          }, m * 700)
        }
      }
    } else if (cls === 'ranger') {
      if (slot === 0) {
        this.setPlayerAnim('shoot_bow', { force: true, loop: false, lock: 0.34 })
        // Piercing Volley Fan arrows
        const w = this.state.equipment.weapon || this.state.equipped
        const count = 5 + Math.max(0, (w.multishot || 1) - 1)
        const baseAng = aimYaw
        this.vfxManager.spawnVolleyMuzzle(
          new THREE.Vector3(px + dirX * 0.8, getWalkableHeight(px, pz) + 1.25, pz + dirZ * 0.8),
          baseAng,
        )
        for (let i = 0; i < count; i++) {
          const ang = baseAng + (i - (count - 1) / 2) * 0.14
          const mesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.03, 1.45, 5),
            new THREE.MeshBasicMaterial({ color: 0x4ade80 }),
          )
          mesh.rotation.x = Math.PI / 2
          mesh.rotation.z = -ang
          const sx = px + Math.sin(ang)
          const sz = pz + Math.cos(ang)
          mesh.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
          this.scene.add(mesh)
          this.vfxManager.spawnProjectileTrail(mesh, 0x4ade80, 'traceArrow')
          this.projectiles.push({
            mesh,
            vx: Math.sin(ang) * 38,
            vz: Math.cos(ang) * 38,
            life: 0.75,
            ax: Math.sin(ang),
            az: Math.cos(ang),
            owner: 'player',
            dmg: 1.25 * rankInfo.dmgMult,
            radius: 0.55,
            color: 0x4ade80,
            pierceLeft: 6,
            hitEnemyIds: new Set<string>(),
            poiseDmg: 16 * rankInfo.poiseMult,
          })
        }
      } else if (slot === 1) {
        // Caltrop Vault: true airborne backflip (1.8u jump + 360 pitch flip over 0.32s)!
        this.setPlayerAnim('jump_leap', { force: true, loop: false, lock: 0.36 })
        const dropPos = new THREE.Vector3(px, getWalkableHeight(px, pz), pz)
        this.vfxManager.spawnCaltropBurst(dropPos)
        hitInRadius(px, pz, 4.8, 0.9, [{ kind: 'slow', dur: 3.5 }], 22)
        this.startSkillMotion({
          dirX: -dirX,
          dirZ: -dirZ,
          distance: 5.0,
          duration: 0.32,
          jumpHeight: 1.8,
          backflip: true,
          trailColor: 0x4ade80,
          faceYaw: aimYaw,
          onArrive: (nx, nz) => {
            if (this.disposed || this.state.dying) return
            this.vfxManager.spawnDashBurst(
              new THREE.Vector3(nx, getWalkableHeight(nx, nz) + 0.5, nz),
              new THREE.Vector3(-dirX, 0, -dirZ),
              false,
            )
          },
        })
      } else {
        this.setPlayerAnim('shoot_bow', { force: true, loop: false, lock: 0.44 })
        // 4.0s pulsing arrow rain zone (0.5s ticks, guaranteed crit + Armor Break)
        const tx = px + dirX * Math.min(16, len)
        const tz = pz + dirZ * Math.min(16, len)
        this.vfxManager.spawnArrowRainZone(new THREE.Vector3(tx, getWalkableHeight(tx, tz), tz), 6.5, 4.0)
        this.activeSkillZones.push({
          kind: 'arrow_rain',
          x: tx,
          z: tz,
          radius: 6.5,
          remaining: 4.0,
          tickAcc: 0.5,
          interval: 0.5,
          forceCrit: true,
          rankMul: rankInfo.dmgMult,
          poiseMul: rankInfo.poiseMult,
        })
      }
    } else if (cls === 'rogue') {
      if (slot === 0) {
        // 3 rapid timed slashes over 0.36s with smooth forward micro-lunge
        this.state.comboPoints = Math.min(5, this.state.comboPoints + 2)
        this.startSkillMotion({
          dirX,
          dirZ,
          distance: 1.6,
          duration: 0.24,
          trailColor: 0xec4899,
          faceYaw: aimYaw,
        })
        for (let s = 0; s < 3; s++) {
          this.scheduleTimeout(() => {
            if (this.disposed || this.state.dying) return
            this.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.16, speed: 1.45 })
            const cx = this.playerGroup.position.x + dirX * 1.6
            const cz = this.playerGroup.position.z + dirZ * 1.6
            this.vfxManager.spawnShadowStrike(
              new THREE.Vector3(cx, getWalkableHeight(cx, cz) + 1.15, cz),
              aimYaw,
              s,
            )
            this.audio.play('swing')
            hitInRadius(cx, cz, 3.6, 0.68, s === 2 ? [{ kind: 'bleed', dur: 4, dps: computed.atk * 0.4 }] : undefined, 16)
          }, s * 120)
        }
      } else if (slot === 1) {
        this.setPlayerAnim('dash', { force: true, loop: false, lock: 0.28 })
        this.state.stealthTime = 2.5
        this.perfectDodgeBuff = Math.max(this.perfectDodgeBuff, 2.5)
        this.vfxManager.spawnSmokeVeil(new THREE.Vector3(px, getWalkableHeight(px, pz), pz), 3.2)
      } else {
        // 7 rapid timed dash-strikes crisscrossing the zone over 1.05s with skill invulnerability
        this.skillInvulnTimer = Math.max(this.skillInvulnTimer, 1.1)
        this.state.invuln = Math.max(this.state.invuln, 1.1)
        const bonus = 1 + this.state.comboPoints * 0.25
        this.state.comboPoints = 0
        const anchorX = px
        const anchorZ = pz
        for (let s = 0; s < 7; s++) {
          this.scheduleTimeout(() => {
            if (this.disposed || this.state.dying) return
            this.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.16, speed: 1.6 })
            const ang = (s / 7) * Math.PI * 2
            const curX = this.playerGroup.position.x
            const curZ = this.playerGroup.position.z
            const targetX = s === 6 ? anchorX : anchorX + Math.cos(ang) * 2.4
            const targetZ = s === 6 ? anchorZ : anchorZ + Math.sin(ang) * 2.4
            const ddx = targetX - curX
            const ddz = targetZ - curZ
            const dLen = Math.hypot(ddx, ddz) || 1
            const from = new THREE.Vector3(curX, getWalkableHeight(curX, curZ) + 1, curZ)
            const to = new THREE.Vector3(targetX, getWalkableHeight(targetX, targetZ) + 1, targetZ)
            this.vfxManager.spawnShadowBlink(from, to)
            this.startSkillMotion({
              dirX: ddx / dLen,
              dirZ: ddz / dLen,
              distance: Math.min(3.8, dLen),
              duration: 0.11,
              trailColor: 0xf43f5e,
              faceYaw: Math.atan2(ddx, ddz),
            })
            this.audio.play('swing')
            hitInRadius(anchorX, anchorZ, 6.2, 0.45 * bonus, s === 6 ? [{ kind: 'bleed', dur: 4, dps: computed.atk * 0.45 }] : undefined, 14)
          }, s * 145)
        }
      }
    }

    this.emit()
  }

  private registerWorldLabel(opts: {
    kind: 'landmark' | 'interact'
    title: string
    action?: string
    hotkey?: string
    pos: THREE.Vector3
    interactPos?: THREE.Vector3 | null
    radius?: number
    softRadius?: number
    onInteract?: (() => void) | null
    hitRoot?: THREE.Object3D | null
    clickRadius?: number
  }): void {
    const kind = opts.kind
    const radius = opts.radius ?? (kind === 'interact' ? 4.5 : opts.onInteract ? 6.5 : 0)
    const softRadius = opts.softRadius ?? (kind === 'interact' ? 9 : 14)
    const hotkey = (opts.hotkey || 'E').toUpperCase()
    const action = opts.action || opts.title
    const onInteract = opts.onInteract ?? null

    const el = document.createElement('button')
    el.type = 'button'
    el.className = `world-poi world-poi--${kind}`
    el.style.display = 'none'
    el.setAttribute('aria-label', opts.title)
    if (onInteract) {
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onInteract()
      })
    } else {
      el.tabIndex = -1
      el.style.pointerEvents = 'none'
    }
    if (this.domRefs.worldUiLayer) {
      this.domRefs.worldUiLayer.appendChild(el)
    }
    this.worldLabels.push({
      id: makeUid('lbl'),
      kind,
      title: opts.title,
      action,
      hotkey,
      pos: opts.pos.clone(),
      interactPos: opts.interactPos ? opts.interactPos.clone() : null,
      radius,
      softRadius,
      onInteract,
      hitRoot: opts.hitRoot ?? null,
      clickRadius: opts.clickRadius ?? 12,
      el,
      showLevel: 0,
    })
  }

  /** Nearest interactable POI within activate radius, or null. */
  private nearestInteractPoi(): WorldLabelEntry | null {
    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    let best: WorldLabelEntry | null = null
    let bestD = Infinity
    for (const l of this.worldLabels) {
      if (!l.onInteract || l.radius <= 0) continue
      const ip = l.interactPos ?? l.pos
      const dx = ip.x - px
      const dz = ip.z - pz
      const d = Math.hypot(dx, dz)
      if (d <= l.radius && d < bestD) {
        best = l
        bestD = d
      }
    }
    return best
  }

  /** Raycasts against 3D building meshes registered with onInteract. */
  private raycastInteractableBuilding(): WorldLabelEntry | null {
    if (!this.state.started || this.state.paused || this.activeModal) return null
    const targets: THREE.Object3D[] = []
    for (const l of this.worldLabels) {
      if (l.onInteract && l.hitRoot) targets.push(l.hitRoot)
    }
    if (targets.length === 0) return null
    this.raycaster.setFromCamera(this.mouseNDC, this.camera)
    const hits = this.raycaster.intersectObjects(targets, true)
    if (hits.length === 0) return null
    let cur: THREE.Object3D | null = hits[0].object
    while (cur) {
      const found = this.worldLabels.find((l) => l.hitRoot === cur && l.onInteract)
      if (found) return found
      cur = cur.parent
    }
    return null
  }

  private tryInteractNearestPoi(): boolean {
    const poi = this.nearestInteractPoi()
    if (!poi?.onInteract) return false
    poi.onInteract()
    return true
  }

  private spawnResourceNode(
    kind: ResourceKind,
    x: number,
    z: number,
    isEvent = false,
  ): ResourceNode {
    const { cx, cz } = worldToChunk(x, z)
    const parent = !isEvent
      ? (this.chunkManager.getOrCreateChunkGroup(this.scene, cx, cz) ?? this.scene)
      : this.scene
    const node = createResourceNodeEntity(parent, this.trunkMat, kind, x, z, isEvent)
    this.resourceNodes.push(node)
    return node
  }

  private spawnTreasureChest(
    x: number,
    z: number,
    goldAmount: number,
    isEvent = false,
  ): TreasureChest {
    const { cx, cz } = worldToChunk(x, z)
    const parent = !isEvent
      ? (this.chunkManager.getOrCreateChunkGroup(this.scene, cx, cz) ?? this.scene)
      : this.scene
    const chest = createTreasureChestEntity(parent, x, z, goldAmount, isEvent)
    this.treasureChests.push(chest)
    return chest
  }

  private spawnEnemy(
    type: EnemyType,
    x: number,
    z: number,
    homeX?: number,
    homeZ?: number,
    isEvent = false,
    forceElite = false,
  ): EnemyEntity {
    const e = createEnemyEntity(this.scene, this.assets, type, x, z, homeX, homeZ, isEvent, forceElite)
    this.enemies.push(e)
    if (type === 'wyvern') this.state.bossActive = e
    return e
  }

  private populateFrontierEnemiesDeferred(batchSize = 24): void {
    let idx = 0
    const spawnBatch = () => {
      if (this.disposed) return
      const end = Math.min(idx + batchSize, FRONTIER_ENEMY_SPAWNS.length)
      for (; idx < end; idx++) {
        const s = FRONTIER_ENEMY_SPAWNS[idx]
        this.spawnEnemy(s.type, s.x, s.z, s.homeX, s.homeZ)
      }
      if (idx < FRONTIER_ENEMY_SPAWNS.length) {
        this.scheduleTimeout(spawnBatch, 0)
      }
    }
    this.scheduleTimeout(spawnBatch, 0)
  }

  private getEquippedWeaponModel(): WeaponModelKey | null {
    const w = this.state.equipment.weapon || this.state.equipped
    if (!w || w.uid === 'unarmed') return null
    return w.weaponModel || ITEM_TEMPLATES[w.templateId]?.weaponModel || null
  }

  /** Combat + idle aliases keyed off equipped weaponModel (delegated to CombatController). */
  private getWeaponCombatProfile() {
    const model = this.getEquippedWeaponModel()
    const w = this.state.equipment.weapon || this.state.equipped
    return resolveWeaponCombatProfile(model, w)
  }

  private getProjectileStyleForWeapon(weaponModel: WeaponModelKey | null): ProjectileStyle {
    if (weaponModel === 'staff') return { color: 0xc084fc, speed: 25, size: 0.44, shape: 'orb' }
    return { color: 0x4ade80, speed: 34, size: 0.36, shape: 'arrow' }
  }

  private setPlayerAnim(
    name: string,
    opts?: { force?: boolean; loop?: boolean; lock?: number; speed?: number },
  ): void {
    if (!this.playerAnim) return
    const isIdle = name === 'idle' || name === 'idle_bow' || name === 'idle_2h'
    if (
      isIdle &&
      (this.playerAnim.current() === 'walk' || this.playerAnim.current() === 'sprint')
    ) {
      if (this.playerAnimIdleDelay < 0.14 && !opts?.force) return
    }
    if (this.playerAnim.play(name, opts)) this.playerAnimIdleDelay = 0
  }

  private snapCamFollow(): void {
    this.camFollow.copy(this.playerGroup.position)
    this.camFollowReady = true
  }

  private buildPlayerMesh(): void {
    const prevPos =
      this.playerGroup.position.lengthSq() > 0.01
        ? this.playerGroup.position.clone()
        : new THREE.Vector3(HUB_SPAWN.x, 0, HUB_SPAWN.z)

    while (this.playerGroup.children.length) {
      this.playerGroup.remove(this.playerGroup.children[0])
    }
    this.playerLegL = null
    this.playerLegR = null
    this.playerModelRoot = null
    this.playerMixer = null
    this.playerAnim = null

    const cls = CLASSES[this.state.classId] || CLASSES.ranger
    const packed = this.assets.cloneChar(cls.modelKey)
    if (packed) {
      const model = packed.root
      model.scale.setScalar(1.05)
      this.playerModelRoot = model
      this.playerGroup.add(model)
      applyEquipmentToCharacter(
        model,
        this.state.equipment,
        this.assets.cloneWeaponModel,
        this.vfxManager,
      )
      this.playerMixer = new THREE.AnimationMixer(model)
      const actions = this.assets.bindSharedAnims(this.playerMixer, model)
      this.playerAnim = makeAnimController(this.playerMixer, actions)
      this.setPlayerAnim(this.getWeaponCombatProfile().idle, { force: true })
    } else {
      const tunicMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.7 })
      const leatherMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xfcd5b5, roughness: 0.75 })
      this.playerLegL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.75, 0.32), leatherMat)
      this.playerLegL.position.set(-0.22, 0.38, 0)
      this.playerGroup.add(this.playerLegL)
      this.playerLegR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.75, 0.32), leatherMat)
      this.playerLegR.position.set(0.22, 0.38, 0)
      this.playerGroup.add(this.playerLegR)
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.05, 8), tunicMat)
      torso.position.y = 1.25
      this.playerGroup.add(torso)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 10), skinMat)
      head.position.y = 2.05
      this.playerGroup.add(head)
    }

    this.playerGroup.position.copy(prevPos)
    if (!this.playerGroup.parent) this.scene.add(this.playerGroup)
    if (!this.recallVfx.group.parent) this.scene.add(this.recallVfx.group)
  }

  private refreshPlayerAppearance(): void {
    syncEquippedWeaponRef(this.state)
    this.state.maxHp = getPlayerMaxHp(this.state)
    if (this.state.hp > this.state.maxHp) this.state.hp = this.state.maxHp
    if (this.playerModelRoot) {
      applyEquipmentToCharacter(
        this.playerModelRoot,
        this.state.equipment,
        this.assets.cloneWeaponModel,
        this.vfxManager,
      )
    }
    if (this.playerAnim && !this.playerAnim.locked() && !this.state.dying) {
      const idleName = this.getWeaponCombatProfile().idle
      const cur = this.playerAnim.current()
      if (cur === 'idle' || cur === 'idle_bow' || cur === 'idle_2h') {
        this.setPlayerAnim(idleName, { force: true })
      }
    }
  }

  // =========================================================================
  // PUBLIC COMMANDS (Called by React UI)
  // =========================================================================

  public selectClass(classId: ClassId): void {
    applyClassSelection(this.state, classId, true)
    this.syncAllItemIconUrls()
    this.emit()
  }

  private persistMarketBook(): void {
    writeSharedMarket(this.state.marketListings, this.state.buyOrders)
  }

  private lastProfileSaveAt = 0

  private buildWalletSavePayload(): WalletPlayerSave {
    this.lastProfileSaveAt = Date.now()
    const equipmentCopy = {} as EquipmentState
    for (const [slot, item] of Object.entries(this.state.equipment) as Array<
      [keyof EquipmentState, ItemInstance | null]
    >) {
      equipmentCopy[slot] = item ? { ...item } : null
    }
    return {
      classId: this.state.classId,
      playerName: this.state.playerName,
      level: this.state.level,
      xp: this.state.xp,
      xpNext: this.state.xpNext,
      statPts: this.state.statPts,
      stats: { ...this.state.stats },
      gold: this.state.gold,
      mats: { ...this.state.mats },
      equipment: equipmentCopy,
      gridItems: this.state.gridItems.map((it) => ({ ...it })),
      storageItems: this.state.storageItems.map((it) => ({ ...it })),
      storageLevel: this.state.storageLevel,
      vaultGold: this.state.vaultGold,
      questIndex: this.state.questIndex,
      questCounts: { ...this.state.questCounts },
      questSystem: ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat()),
      atlasPingPos: this.state.atlasPingPos ?? null,
      playerX: this.playerGroup.position.x,
      playerZ: this.playerGroup.position.z,
      marketHistory: this.state.marketHistory.slice(0, 60).map((h) => ({ ...h })),
      updatedAt: this.lastProfileSaveAt,
    }
  }

  private persistWalletProfile(): void {
    const addr = this.state.walletAddress
    if (!addr || !this.state.started) return
    const payload = this.buildWalletSavePayload()
    void this.adapters.persistence.saveProfile(addr, payload)
    // Shared Account Vault across all classes for this wallet
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(
          `vr:shared-vault:v1:${addr.toLowerCase()}`,
          JSON.stringify({
            storageItems: payload.storageItems,
            storageLevel: payload.storageLevel,
            vaultGold: payload.vaultGold,
          }),
        )
      } catch {
        // ignore storage quota errors
      }
    }
  }

  private hydrateSavedItem(item: ItemInstance): ItemInstance {
    const tpl = ITEM_TEMPLATES[item.templateId]
    if (!tpl) return { ...item }
    return {
      ...item,
      weaponModel: item.weaponModel ?? tpl.weaponModel ?? null,
      weaponScale: item.weaponScale ?? tpl.weaponScale ?? 1,
      offhandModel: item.offhandModel ?? tpl.offhandModel ?? null,
    }
  }

  private applyWalletSave(saved: WalletPlayerSave, restoreEquipment = true): void {
    this.state.playerName = saved.playerName || this.state.playerName
    this.state.level = saved.level || 1
    this.state.xp = saved.xp || 0
    this.state.xpNext = saved.xpNext || 100
    this.state.statPts = saved.statPts || 0
    if (saved.stats) {
      this.state.stats = { ...this.state.stats, ...saved.stats }
    }
    this.state.gold = saved.gold
    this.state.mats = { ...this.state.mats, ...saved.mats }
    if (restoreEquipment && saved.equipment) {
      const nextEq = { ...this.state.equipment }
      for (const [slot, item] of Object.entries(saved.equipment) as Array<
        [keyof EquipmentState, ItemInstance | null]
      >) {
        nextEq[slot] = item ? this.hydrateSavedItem(item) : null
      }
      this.state.equipment = nextEq
      if (nextEq.weapon) {
        this.state.equipped = nextEq.weapon
      }
    }
    this.state.gridItems = saved.gridItems.map((it) => this.hydrateSavedItem(it))
    this.state.storageItems = Array.isArray(saved.storageItems)
      ? saved.storageItems.map((it) => this.hydrateSavedItem(it))
      : []
    this.state.storageLevel =
      typeof saved.storageLevel === 'number'
        ? Math.max(1, Math.min(STORAGE_TIERS.length, saved.storageLevel))
        : 1
    this.state.vaultGold = typeof saved.vaultGold === 'number' ? Math.max(0, saved.vaultGold) : 0
    // Hydrate Shared Account Vault if present for this wallet
    if (typeof window !== 'undefined' && this.state.walletAddress) {
      try {
        const rawVault = window.localStorage.getItem(`vr:shared-vault:v1:${this.state.walletAddress.toLowerCase()}`)
        if (rawVault) {
          const parsed = JSON.parse(rawVault) as {
            storageItems?: ItemInstance[]
            storageLevel?: number
            vaultGold?: number
          }
          if (Array.isArray(parsed.storageItems)) {
            this.state.storageItems = parsed.storageItems.map((it) => this.hydrateSavedItem(it))
          }
          if (typeof parsed.storageLevel === 'number') {
            this.state.storageLevel = Math.max(1, Math.min(STORAGE_TIERS.length, parsed.storageLevel))
          }
          if (typeof parsed.vaultGold === 'number') {
            this.state.vaultGold = Math.max(0, parsed.vaultGold)
          }
        }
      } catch {
        // ignore malformed shared vault
      }
    }
    if (typeof saved.questIndex === 'number') {
      this.state.questIndex = saved.questIndex
    }
    if (saved.questCounts) {
      this.state.questCounts = { ...this.state.questCounts, ...saved.questCounts }
    }
    if (saved.questSystem) {
      this.state.questSystem = saved.questSystem
    }
    ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    if (Array.isArray(saved.marketHistory)) {
      this.state.marketHistory = saved.marketHistory.map((h) => ({ ...h }))
    }
    this.syncAllItemIconUrls()
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = Math.min(this.state.hp, this.state.maxHp) || this.state.maxHp
  }

  private tagOwnershipFlags(): void {
    const me = this.state.walletAddress?.toLowerCase() ?? null
    for (const l of this.state.marketListings) {
      l.isMine = Boolean(me && l.sellerAddress && l.sellerAddress.toLowerCase() === me)
    }
    for (const b of this.state.buyOrders) {
      b.isMine = Boolean(me && b.buyerAddress && b.buyerAddress.toLowerCase() === me)
    }
  }

  private reloadSharedMarketFromStorage(): void {
    const shared = readSharedMarket()
    if (!shared) return
    this.state.marketListings = shared.listings
    this.state.buyOrders = shared.buyOrders
    this.state.marketListings.forEach((l) => applyIconUrlToItem(l.item))
    this.tagOwnershipFlags()
    this.emit()
  }

  /** Binds wallet address as player identity, loads wallet-scoped save & recalculates market ownership. */
  public syncWalletIdentity(address: string | null): void {
    const prev = this.state.walletAddress?.toLowerCase() ?? null
    const next = address?.toLowerCase() ?? null
    // Save outgoing wallet before switching accounts
    if (prev && prev !== next && this.state.started) {
      this.persistWalletProfile()
    }
    this.state.walletAddress = address
    this.reloadSharedMarketFromStorage()
    this.tagOwnershipFlags()

    if (address && prev !== next && this.state.started) {
      const saved = readWalletSave(address)
      if (saved) {
        if (saved.classId && saved.classId !== this.state.classId) {
          applyClassSelection(this.state, saved.classId, false)
        }
        this.applyWalletSave(saved)
        this.buildPlayerMesh()
      }
    }
    this.emit()
  }

  public startGame(classId: ClassId, playerName: string): void {
    this.audio.init()
    applyClassSelection(this.state, classId, true)
    const trimmed = playerName.trim()
    if (trimmed) this.state.playerName = trimmed

    // Restore complete per-wallet save if this wallet has played before.
    // If the player picked a different class on the start screen, keep the new class's starter gear
    // so a melee class never inherits a saved bow/staff from another class.
    if (this.state.walletAddress) {
      const saved = readWalletSave(this.state.walletAddress)
      if (saved) {
        const sameClass = !saved.classId || saved.classId === classId
        this.applyWalletSave(saved, sameClass)
        if (trimmed) this.state.playerName = trimmed
      }
    }

    this.syncAllItemIconUrls()
    this.tagOwnershipFlags()
    this.buildPlayerMesh()
    this.playerGroup.position.set(HUB_SPAWN.x, 0, HUB_SPAWN.z)
    this.playerGroup.rotation.y = Math.PI // face north into the plaza (fountain / forge / market)
    this.snapCamFollow()
    this.state.started = true
    this.persistWalletProfile()
    this.audio.play('levelup')
    const clsName = CLASSES[this.state.classId]?.name || this.state.classId
    const idTag = this.state.walletAddress
      ? `🆔 ${shortAddress(this.state.walletAddress)}`
      : 'โหมด Guest (เชื่อม Wallet เพื่อซื้อขาย P2P)'
    this.pushFeed(
      `ยินดีต้อนรับ ${this.state.playerName} (${clsName}) · ${idTag} — เริ่มที่ประตูเมือง Sunhaven · โรงตีเหล็ก [C] · ตลาด KUB [B]`,
      'text-[#f2d69b]',
    )
    this.emit()
  }

  public isNearHome(): boolean {
    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    if (getZoneAt(px, pz).id === 0) return true
    return Math.hypot(px - HOME_POS.x, pz - HOME_POS.z) <= HOME_INTERACT_RADIUS
  }

  public openModal(modal: ModalId): void {
    if (modal === 'dev' && !IS_DEV_CHEATS_ENABLED) return
    if (modal === 'storage' && !this.isNearHome()) {
      this.audio.play('hit')
      this.pushFeed(
        '🏠 ต้องกลับมาที่บ้านในเมือง Sunhaven เพื่อเปิดคลังเก็บของ! (กด [H] เพื่อวาร์ปกลับบ้าน)',
        'text-[#f2d69b]',
      )
      this.emit()
      return
    }
    this.activeModal = modal
    this.state.paused = modal !== null
    this.mouseDown = false
    this.virtualAttack = false
    this.virtualMoveX = 0
    this.virtualMoveZ = 0
    this.virtualSprint = false
    if (this.hoveredPoi?.el) {
      this.hoveredPoi.el.classList.remove('world-poi--hovered')
      this.hoveredPoi = null
    }
    this.canvas.style.cursor = ''
    this.emit()
  }

  public recallHome(): void {
    if (!this.state.started || this.state.dying) return
    if (this.state.recallChannelTime > 0) return
    if (this.state.gridItems.some((it) => it.unextractedZone5)) {
      this.pushFeed(
        'ไม่สามารถวาร์ปกลับเมืองได้ — นำไอเทม Zone 8 ไป Extract ที่ Extraction Shrine ก่อน!',
        'text-rose-400 font-bold',
      )
      this.audio.play('hit')
      return
    }
    if (this.state.homeRecallCd > 0) {
      this.pushFeed(
        `🏠 วาร์ปกลับบ้านกำลังคูลดาวน์ (${Math.ceil(this.state.homeRecallCd)} วิ)`,
        'text-[#e5989b]',
      )
      return
    }
    this.activeModal = null
    this.state.paused = false
    this.state.recallChannelTime = this.state.recallChannelMax
    this.recallVfx.showAt(
      this.playerGroup.position.x,
      this.playerGroup.position.y,
      this.playerGroup.position.z,
    )
    this.setPlayerAnim('shoot_magic', { force: true, loop: true, speed: 0.65 })
    this.audio.play('recall_start')
    this.pushFeed(
      '✨ กำลังร่ายเวทย์วาร์ปกลับ Sunhaven (2.5 วิ — อย่าขยับหรือโดนโจมตี)',
      'text-sky-300 font-semibold',
    )
    this.emit()
  }

  private cancelRecallChannel(reason?: string): void {
    if (this.state.recallChannelTime <= 0) return
    this.state.recallChannelTime = 0
    this.pendingWaystoneTarget = null
    this.recallVfx.hide()
    this.setPlayerAnim(this.getWeaponCombatProfile().idle, { force: true })
    if (reason) this.pushFeed(reason, 'text-amber-300')
    this.emit()
  }

  private completeRecallChannel(): void {
    this.state.recallChannelTime = 0
    this.recallVfx.hide()

    if (this.pendingWaystoneTarget) {
      const target = this.pendingWaystoneTarget
      this.pendingWaystoneTarget = null
      if (target.costGold > 0) {
        this.state.gold = Math.max(0, this.state.gold - target.costGold)
      }
      const ty = getWalkableHeight(target.x, target.z) + 0.05
      this.playerGroup.position.set(target.x, ty, target.z)
      resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
        obstacleGrid: this.obstacleGrid,
      })
      this.playerGroup.position.y =
        getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.05
      this.playerKbX = 0
      this.playerKbZ = 0
      this.snapCamFollow()
      this.setPlayerAnim(this.getWeaponCombatProfile().idle, { force: true })
      this.spawnParticles(this.playerGroup.position.x, 1.3, this.playerGroup.position.z, 0x38bdf8, 22)
      this.audio.play('recall_complete')
      this.pushFeed(`⚡ วาร์ปสู่ ${target.name} สำเร็จ!`, 'text-sky-300 font-semibold')
      this.persistWalletProfile()
      this.emit()
      return
    }

    const homeY = getWalkableHeight(HOME_SPAWN.x, HOME_SPAWN.z) + 0.05
    this.playerGroup.position.set(HOME_SPAWN.x, homeY, HOME_SPAWN.z)
    this.playerGroup.rotation.y = -Math.PI / 2
    this.playerKbX = 0
    this.playerKbZ = 0
    this.snapCamFollow()
    this.state.homeRecallCd = this.state.homeRecallMaxCd
    this.setPlayerAnim(this.getWeaponCombatProfile().idle, { force: true })
    // Golden-cyan arrival burst at Sunhaven Home
    this.spawnParticles(HOME_SPAWN.x, 1.3, HOME_SPAWN.z, 0xffd624, 20)
    this.spawnParticles(HOME_SPAWN.x, 1.6, HOME_SPAWN.z, 0x38bdf8, 16)
    this.audio.play('recall_complete')
    this.pushFeed(
      '🏠 วาร์ปกลับหน้าบ้านพัก Sunhaven สำเร็จ — คลิกตัวบ้านหรือกด [E] เพื่อเปิดคลัง',
      'text-[#f2d69b] font-semibold',
    )
    this.emit()
  }

  public restAtHome(): void {
    if (!this.isNearHome()) {
      this.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อพักผ่อน!', 'text-[#e5989b]')
      return
    }
    this.state.hp = this.state.maxHp
    this.state.restBuffTime = 300
    this.audio.play('levelup')
    this.spawnParticles(
      this.playerGroup.position.x,
      1.3,
      this.playerGroup.position.z,
      0x4ade80,
      16,
    )
    this.pushFeed(
      '✨ พักผ่อนที่บ้านเต็มอิ่ม! ฟื้นเลือดเต็ม 100% + บัฟ Well-Rested (+15% XP & +10% ความเร็ว 5 นาที)',
      'text-emerald-300 font-semibold',
    )
    this.emit()
  }

  public depositItemToStorage(
    itemUid: string,
    gx?: number,
    gy?: number,
    rotated?: boolean,
  ): void {
    if (!this.isNearHome()) {
      this.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อฝากของเข้าคลัง!', 'text-[#e5989b]')
      return
    }
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const tier = getStorageTier(this.state.storageLevel)
    const item = this.state.gridItems[idx]
    const clone: ItemInstance = { ...item }
    const rot = rotated ?? item.rotated
    if (
      gx !== undefined &&
      gy !== undefined &&
      canPlace(this.state.storageItems, clone, gx, gy, rot, undefined, tier.cols, tier.rows)
    ) {
      clone.gx = gx
      clone.gy = gy
      clone.rotated = rot
      this.state.storageItems.push(clone)
    } else {
      const res = addItemToGrid(this.state.storageItems, clone, tier.cols, tier.rows)
      if (!res.ok) {
        this.pushFeed('คลังเก็บของเต็มแล้ว! อัปเกรดขยายคลังเพื่อเพิ่มพื้นที่', 'text-[#e5989b]')
        this.audio.play('hit')
        return
      }
    }
    this.state.gridItems.splice(idx, 1)
    this.audio.play('loot')
    this.persistWalletProfile()
    this.emit()
  }

  public withdrawItemFromStorage(
    itemUid: string,
    gx?: number,
    gy?: number,
    rotated?: boolean,
  ): void {
    if (!this.isNearHome()) {
      this.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อเบิกของจากคลัง!', 'text-[#e5989b]')
      return
    }
    const idx = this.state.storageItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const item = this.state.storageItems[idx]
    const clone: ItemInstance = { ...item }
    const rot = rotated ?? item.rotated
    if (
      gx !== undefined &&
      gy !== undefined &&
      canPlace(this.state.gridItems, clone, gx, gy, rot)
    ) {
      clone.gx = gx
      clone.gy = gy
      clone.rotated = rot
      this.state.gridItems.push(clone)
    } else {
      const res = addItemToGrid(this.state.gridItems, clone)
      if (!res.ok) {
        this.pushFeed('กระเป๋าเต็ม! เคลียร์พื้นที่กระเป๋าก่อนเบิกของ', 'text-[#e5989b]')
        this.audio.play('hit')
        return
      }
    }
    this.state.storageItems.splice(idx, 1)
    this.audio.play('loot')
    this.persistWalletProfile()
    this.emit()
  }

  public moveStorageItem(itemUid: string, gx: number, gy: number, rotated: boolean): void {
    if (!this.isNearHome()) return
    const item = this.state.storageItems.find((x) => x.uid === itemUid)
    if (!item) return
    const tier = getStorageTier(this.state.storageLevel)
    if (!canPlace(this.state.storageItems, item, gx, gy, rotated, itemUid, tier.cols, tier.rows)) {
      return
    }
    item.gx = gx
    item.gy = gy
    item.rotated = rotated
    this.persistWalletProfile()
    this.emit()
  }

  public depositAllToStorage(keepConsumables = true): void {
    if (!this.isNearHome()) {
      this.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อฝากของเข้าคลัง!', 'text-[#e5989b]')
      return
    }
    const tier = getStorageTier(this.state.storageLevel)
    const remaining: ItemInstance[] = []
    let movedCount = 0
    let blockedCount = 0

    for (const item of this.state.gridItems) {
      if (keepConsumables && (item.category === 'consumable' || item.healAmount > 0)) {
        remaining.push(item)
        continue
      }
      const clone: ItemInstance = { ...item }
      const res = addItemToGrid(this.state.storageItems, clone, tier.cols, tier.rows)
      if (res.ok) {
        movedCount += 1
      } else {
        remaining.push(item)
        blockedCount += 1
      }
    }

    this.state.gridItems = remaining
    if (movedCount > 0) {
      this.audio.play('loot')
      this.pushFeed(
        blockedCount > 0
          ? `📦 ฝากของเข้าคลัง ${movedCount} ชิ้น (เหลือ ${blockedCount} ชิ้นเพราะคลังเต็ม)`
          : `📦 ฝากของเข้าคลังทั้งหมด ${movedCount} ชิ้นเรียบร้อย`,
        'text-emerald-300',
      )
      this.persistWalletProfile()
      this.emit()
    } else if (blockedCount > 0) {
      this.audio.play('hit')
      this.pushFeed('คลังเก็บของเต็มแล้ว! อัปเกรดขยายคลังเพื่อเก็บเพิ่ม', 'text-[#e5989b]')
    } else {
      this.pushFeed('ไม่มีไอเทมในกระเป๋าที่ต้องฝาก', 'text-[#c8bba6]')
    }
  }

  public autoPackStorage(): void {
    if (!this.isNearHome()) return
    const tier = getStorageTier(this.state.storageLevel)
    autoPackGrid(this.state.storageItems, tier.cols, tier.rows)
    this.audio.play('loot')
    this.persistWalletProfile()
    this.emit()
  }

  public withdrawAllFromStorage(): void {
    if (!this.isNearHome()) {
      this.pushFeed('🏠 ต้องอยู่ที่บ้านเพื่อเบิกของจากคลัง!', 'text-[#e5989b]')
      return
    }
    const remaining: ItemInstance[] = []
    let movedCount = 0
    let blockedCount = 0

    for (const item of this.state.storageItems) {
      const clone: ItemInstance = { ...item }
      const res = addItemToGrid(this.state.gridItems, clone)
      if (res.ok) {
        movedCount += 1
      } else {
        remaining.push(item)
        blockedCount += 1
      }
    }

    this.state.storageItems = remaining
    if (movedCount > 0) {
      this.audio.play('loot')
      this.pushFeed(
        blockedCount > 0
          ? `🎒 เบิกของใส่กระเป๋า ${movedCount} ชิ้น (เหลือในคลัง ${blockedCount} ชิ้นเพราะกระเป๋าเต็ม)`
          : `🎒 เบิกของจากคลังทั้งหมด ${movedCount} ชิ้นเรียบร้อย`,
        'text-sky-300',
      )
      this.persistWalletProfile()
      this.emit()
    } else if (blockedCount > 0) {
      this.audio.play('hit')
      this.pushFeed('กระเป๋าเต็ม! เคลียร์พื้นที่กระเป๋าก่อนเบิกของ', 'text-[#e5989b]')
    }
  }

  public upgradeStorage(): void {
    if (!this.isNearHome()) return
    const cur = getStorageTier(this.state.storageLevel)
    if (cur.upgradeCost <= 0 || this.state.storageLevel >= STORAGE_TIERS.length) {
      this.pushFeed('คลังเก็บของอัปเกรดถึงระดับสูงสุดแล้ว!', 'text-[#f2d69b]')
      return
    }
    if (this.state.gold < cur.upgradeCost) {
      this.pushFeed(`Gold ไม่พอ! ต้องใช้ ${cur.upgradeCost} G เพื่อขยายคลัง`, 'text-[#e5989b]')
      this.audio.play('hit')
      return
    }
    this.state.gold -= cur.upgradeCost
    this.state.storageLevel += 1
    const next = getStorageTier(this.state.storageLevel)
    this.audio.play('levelup')
    this.pushFeed(
      `🏠 ขยายคลังเก็บของเป็น Lv.${next.level} ${next.label} (${next.cells} ช่อง) สำเร็จ!`,
      'text-[#f3d48c] font-semibold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public depositVaultGold(amount: number): void {
    if (!this.isNearHome()) return
    const safe = Math.min(this.state.gold, Math.max(0, Math.floor(amount)))
    if (safe <= 0) return
    this.state.gold -= safe
    this.state.vaultGold += safe
    this.audio.play('coin')
    this.persistWalletProfile()
    this.emit()
  }

  public withdrawVaultGold(amount: number): void {
    if (!this.isNearHome()) return
    const safe = Math.min(this.state.vaultGold, Math.max(0, Math.floor(amount)))
    if (safe <= 0) return
    this.state.vaultGold -= safe
    this.state.gold += safe
    this.audio.play('coin')
    this.persistWalletProfile()
    this.emit()
  }

  public closeModal(): void {
    if (this.activeModal === null && !this.state.paused) return
    this.activeModal = null
    this.state.paused = false
    this.emit()
  }

  public notify(msg: string, colorClass = 'text-[#e5989b]'): void {
    this.pushFeed(msg, colorClass)
  }

  public toggleSound(): void {
    this.state.soundEnabled = this.audio.toggle()
    this.emit()
  }

  public getAudioVolumes(): AudioVolumes {
    return { ...this.audio.volumes }
  }

  public setAudioVolumes(patch: Partial<AudioVolumes>): AudioVolumes {
    return this.audio.setVolumes(patch)
  }

  public respecStats(): void {
    const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
    if (curZone.id !== 0) {
      this.pushFeed('🏛️ ต้องอยู่ในเมือง Sunhaven Citadel เพื่อรีเซ็ตสเตตัส', 'text-amber-300')
      return
    }
    const cost = 150 + this.state.level * 25
    if (this.state.gold < cost) {
      this.pushFeed(`🪙 Gold ไม่พอสำหรับการรีเซ็ต (ต้องการ ${cost} G)`, 'text-rose-300')
      return
    }
    const base = CLASSES[this.state.classId].baseStats
    const spent =
      Math.max(0, this.state.stats.str - base.str) +
      Math.max(0, this.state.stats.agi - base.agi) +
      Math.max(0, (this.state.stats.int ?? base.int) - base.int) +
      Math.max(0, (this.state.stats.vit ?? base.vit) - base.vit) +
      Math.max(0, this.state.stats.luk - base.luk)
    if (spent <= 0) {
      this.pushFeed('ℹ️ ยังไม่มีแต้มสเตตัสที่ถูกอัพให้รีเซ็ต', 'text-slate-300')
      return
    }
    this.state.gold -= cost
    this.state.stats = { ...base }
    this.state.statPts += spent
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.hp = Math.min(this.state.hp, this.state.maxHp)
    this.audio.play('levelup')
    this.pushFeed(`🔄 รีเซ็ตสเตตัสสำเร็จ! คืน ${spent} แต้ม (จ่าย ${cost} G)`, 'text-emerald-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public chooseMasteryPerk(key: MasteryPerkKey): void {
    const pts = this.state.masteryPerkPoints ?? 0
    if (pts <= 0) return
    if (!this.state.masteryPerks) this.state.masteryPerks = {}
    this.state.masteryPerks[key] = (this.state.masteryPerks[key] ?? 0) + 1
    this.state.masteryPerkPoints = pts - 1
    this.audio.play('levelup')
    this.pushFeed(`⭐ ปลดล็อก Mastery Perk: ${key} (Rank ${this.state.masteryPerks[key]})`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public useHotbarSlot(slot: 1 | 2 | 3): void {
    if (!this.state.started || this.state.dying || this.activeModal) return
    if (slot === 1) {
      if ((this.state.potionCd ?? 0) > 0) return
      const potions = this.state.gridItems
        .filter((it) => it.category === 'consumable' && it.healAmount > 0 && !it.templateId.includes('food'))
        .sort((a, b) => b.healAmount - a.healAmount)
      if (potions.length === 0) {
        this.pushFeed('🧪 ไม่มียาฟื้นฟูเลือดในกระเป๋า [1]', 'text-slate-300')
        return
      }
      this.useItem(potions[0].uid)
      this.state.potionCd = this.state.potionMaxCd ?? 3
      this.emit()
      return
    }
    if (slot === 2) {
      const food = this.state.gridItems.find((it) => it.templateId.includes('food'))
      if (!food) {
        this.pushFeed('🍖 ไม่มีอาหารบัฟในกระเป๋า [2]', 'text-slate-300')
        return
      }
      this.useItem(food.uid)
      return
    }
    const oil = this.state.gridItems.find((it) => it.templateId.includes('oil'))
    if (oil) {
      this.useItem(oil.uid)
      return
    }
    const elixir = this.state.gridItems.find((it) => it.templateId === 'cons_elixir')
    if (elixir && (this.state.potionCd ?? 0) <= 0) {
      this.useItem(elixir.uid)
      this.state.potionCd = this.state.potionMaxCd ?? 3
      this.emit()
      return
    }
    this.pushFeed('🛢️ ไม่มี Weapon Oil ในกระเป๋า [3]', 'text-slate-300')
  }

  public triggerRmbHeavy(): void {
    if (!this.state.started || this.state.dying || this.activeModal) return
    if ((this.state.rmbHeavyCd ?? 0) > 0) return
    const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
    if (curZone.id === 0) return

    this.state.rmbHeavyCd = this.state.rmbHeavyMaxCd ?? 2.2
    this.combatIdleTimer = 0
    if (this.touchMode) this.updateTouchFacingAim()

    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    const dx = this.aimPoint.x - px
    const dz = this.aimPoint.z - pz
    const len = Math.hypot(dx, dz) || 1
    const dirX = dx / len
    const dirZ = dz / len
    const yaw = Math.atan2(dirX, dirZ)
    this.playerGroup.rotation.y = yaw

    const wModel = this.getEquippedWeaponModel()
    const combat = this.getWeaponCombatProfile()
    const isDagger = combat.attack === 'melee_stab'
    const computed = computePlayerStats(this.state)

    if (wModel === 'bow') {
      this.setPlayerAnim('shoot_bow', { force: true, loop: false, lock: 0.34 })
      this.audio.play('shoot')
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.04, 1.8, 6),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
      )
      mesh.rotation.x = Math.PI / 2
      mesh.rotation.z = -yaw
      const sx = px + dirX * 1.0
      const sz = pz + dirZ * 1.0
      mesh.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
      this.scene.add(mesh)
      this.vfxManager.spawnProjectileTrail(mesh, 0xfbbf24)
      this.projectiles.push({
        mesh,
        vx: dirX * 42,
        vz: dirZ * 42,
        life: 0.85,
        ax: dirX,
        az: dirZ,
        owner: 'player',
        dmg: 1.95,
        radius: 0.55,
        color: 0xfbbf24,
        pierceLeft: 4,
        hitEnemyIds: new Set<string>(),
        poiseDmg: 36,
      })
    } else if (wModel === 'staff') {
      this.setPlayerAnim('shoot_magic', { force: true, loop: false, lock: 0.38 })
      this.audio.play('shoot')
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xc084fc }),
      )
      const sx = px + dirX * 1.0
      const sz = pz + dirZ * 1.0
      orb.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
      this.scene.add(orb)
      this.vfxManager.spawnProjectileTrail(orb, 0xc084fc)
      this.projectiles.push({
        mesh: orb,
        vx: dirX * 28,
        vz: dirZ * 28,
        life: 0.85,
        ax: dirX,
        az: dirZ,
        owner: 'player',
        dmg: 1.85,
        radius: 0.62,
        color: 0xc084fc,
        splashRadius: 3.4,
        inflictStatus: 'burn',
        poiseDmg: 34,
      })
    } else if (wModel === 'axe') {
      this.setPlayerAnim('melee_axe', { force: true, loop: false, lock: 0.45 })
      this.audio.play('crit')
      this.triggerCamShake(0.26)
      const tx = px + dirX * 1.5
      const tz = pz + dirZ * 1.5
      this.vfxManager.spawnShockwave(new THREE.Vector3(tx, getWalkableHeight(tx, tz), tz), 3.8, 0xf97316, 0.42)
      this.vfxManager.spawnSlashArc(new THREE.Vector3(px, this.playerGroup.position.y + 1.2, pz), {
        style: 'finisher',
        radius: 3.6,
        yaw,
        color: 0xf97316,
      })
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - tx, e.z - tz) <= 3.8 + e.r) {
          this.applyHitToEnemy(e, 2.1, true, false, 58)
        }
      }
    } else if (isDagger) {
      this.setPlayerAnim('melee_stab', { force: true, loop: false, lock: 0.28 })
      this.audio.play('swing')
      const tx = px + dirX * 1.4
      const tz = pz + dirZ * 1.4
      this.combatVfx.spawnXSlash(tx, tz, 0xc084fc, 2.5)
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - tx, e.z - tz) <= 2.8 + e.r) {
          const bonusCrit = Math.random() < 0.25
          this.applyHitToEnemy(e, 0.85, true, bonusCrit, 18)
          if (!e.dead) {
            this.applyHitToEnemy(e, 0.85, true, bonusCrit, 18)
            if (!e.dead) applyStatusToEnemy(e, 'bleed', 4.0, { dps: computed.atk * 0.35 })
          }
        }
      }
    } else {
      this.setPlayerAnim('melee_blade', { force: true, loop: false, lock: 0.36 })
      this.audio.play('crit')
      this.startSkillMotion({
        dirX,
        dirZ,
        distance: 2.3,
        duration: 0.16,
        jumpHeight: 0.2,
        trailColor: 0x38bdf8,
        faceYaw: yaw,
        onArrive: (nx, nz) => {
          if (this.disposed || this.state.dying) return
          this.vfxManager.spawnSlashArc(new THREE.Vector3(nx, getWalkableHeight(nx, nz) + 1.15, nz), {
            style: 'finisher',
            radius: 3.3,
            yaw,
            color: 0x38bdf8,
          })
          const targets = this.enemiesInMeleeArc(3.4, 0.15, 4)
          for (const e of targets) {
            this.applyHitToEnemy(e, 1.85, true, false, 46)
          }
        },
      })
    }
    this.emit()
  }

  public setVirtualKey(key: string, pressed: boolean): void {
    this.keys[key.toLowerCase()] = pressed
  }

  public setVirtualMove(dx: number, dz: number): void {
    const mag = Math.hypot(dx, dz)
    if (mag < 0.08) {
      this.virtualMoveX = 0
      this.virtualMoveZ = 0
      this.virtualSprint = false
      return
    }
    const clamped = Math.min(1, mag)
    this.virtualMoveX = (dx / mag) * clamped
    this.virtualMoveZ = (dz / mag) * clamped
    // Roblox-style outer-ring auto-sprint
    this.virtualSprint = clamped >= 0.82
  }

  public setVirtualAttack(pressed: boolean): void {
    if (pressed) this.audio.init()
    this.virtualAttack = pressed
  }

  public setTouchMode(enabled: boolean): void {
    this.touchMode = enabled
    if (!enabled) {
      this.virtualMoveX = 0
      this.virtualMoveZ = 0
      this.virtualSprint = false
      this.virtualAttack = false
    }
  }

  public getCameraZoom(): number {
    return this.camZoom
  }

  public setCameraZoom(zoom: number): void {
    this.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, zoom))
  }

  public interactNearestPoi(): boolean {
    if (!this.state.started || this.activeModal || this.state.paused) return false
    return this.tryInteractNearestPoi()
  }

  private updateTouchFacingAim(): void {
    const px = this.playerGroup.position.x
    const py = this.playerGroup.position.y
    const pz = this.playerGroup.position.z
    const moveMag = Math.hypot(this.virtualMoveX, this.virtualMoveZ)
    if (moveMag > 0.1) {
      this.aimPoint.set(
        px + (this.virtualMoveX / moveMag) * 10,
        py,
        pz + (this.virtualMoveZ / moveMag) * 10,
      )
      return
    }
    const yaw = this.playerGroup.rotation.y
    this.aimPoint.set(px + Math.sin(yaw) * 10, py, pz + Math.cos(yaw) * 10)
  }

  public teleportToZone(zoneId: number): void {
    if (this.state.dying) return
    const z = ZONES[zoneId]
    const ws = WAYSTONES.find((w) => w.zoneId === zoneId)
    if (!z || !ws) return

    // Blocked while holding unextracted Zone 8 loot
    const hasUnextracted = this.state.gridItems.some((it) => it.unextractedZone5)
    if (hasUnextracted) {
      this.pushFeed(
        '⚠️ ไม่สามารถใช้ Waystone ได้ขณะถือไอเทม Zone 8 ที่ยังไม่ Extract! เดินไปที่ Extraction Shrine ก่อน',
        'text-rose-300 font-bold',
      )
      return
    }

    if (zoneId !== 0 && !this.discoveredWaystones.has(ws.id)) {
      this.pushFeed(
        `🔒 ยังไม่ค้นพบ ${ws.th} — เดินเข้าใกล้เสา Waystone ในโซน ${z.th} เพื่อปลดล็อก!`,
        'text-amber-300',
      )
      return
    }

    const nearWaystone = WAYSTONES.some(
      (w) =>
        (w.zoneId === 0 || this.discoveredWaystones.has(w.id)) &&
        Math.hypot(this.playerGroup.position.x - w.x, this.playerGroup.position.z - w.z) <= 9.5,
    )
    const effectiveCost = nearWaystone ? 0 : ws.costGold
    if (effectiveCost > 0 && this.state.gold < effectiveCost) {
      this.pushFeed(`ทองไม่พอสำหรับวาร์ปไป ${z.th} (ต้องการ ${effectiveCost} G)`, 'text-rose-300')
      return
    }

    // 1.5s channel via RecallVfx
    this.pendingWaystoneTarget = {
      zoneId,
      x: ws.x,
      z: ws.z + 2.4,
      costGold: effectiveCost,
      name: z.th,
    }
    this.state.recallChannelMax = 1.5
    this.state.recallChannelTime = 1.5
    this.audio.play('dash')
    this.pushFeed(
      `กำลังเปิดประตูมิติสู่ ${z.th} (1.5 วินาที)${effectiveCost > 0 ? ` — ค่าใช้จ่าย ${effectiveCost} G` : ' — ฟรี (เชื่อมต่อเสา Waystone)'}...`,
      'text-sky-300 font-bold',
    )
    this.emit()
  }

  public teleportToActiveEvent(): void {
    if (!this.state.activeEvent) return
    // Real ARPG rule: World Events show on map/minimap — players travel there instead of free instant-warping
    this.openModal('atlas')
    this.pushFeed(
      `🗺️ ดูตำแหน่งอุกกาบาต Mythril บนแผนที่ (${this.state.activeEvent.name}) แล้ววิ่งไปขุดได้เลย!`,
      'text-sky-300',
    )
  }

  public triggerDash(): void {
    if (this.state.dashCd > 0 || this.state.paused || !this.state.started || this.state.dying) {
      return
    }
    // Lock dash vector: current movement keys if held, else facing direction
    let mx = this.virtualMoveX
    let mz = this.virtualMoveZ
    if (this.keys['w'] || this.keys['arrowup']) mz -= 1
    if (this.keys['s'] || this.keys['arrowdown']) mz += 1
    if (this.keys['a'] || this.keys['arrowleft']) mx -= 1
    if (this.keys['d'] || this.keys['arrowright']) mx += 1
    const len = Math.hypot(mx, mz)
    if (len > 0.01) {
      this.dashDirX = mx / len
      this.dashDirZ = mz / len
    } else {
      const yaw = this.playerGroup.rotation.y
      this.dashDirX = Math.sin(yaw)
      this.dashDirZ = Math.cos(yaw)
    }

    const onRoadOutOfCombat =
      this.combatIdleTimer >= 2.5 &&
      getRoadDistance(this.playerGroup.position.x, this.playerGroup.position.z) < 4.0
    this.state.dashCd = onRoadOutOfCombat ? this.state.dashMaxCd * 0.6 : this.state.dashMaxCd
    this.state.dashTime = 0.18
    this.dashInvulnTimer = 0.36
    this.state.invuln = Math.max(this.state.invuln, 0.36)
    // Dash-Cancel: immediately cancel attack recovery
    this.state.fireCd = Math.min(this.state.fireCd, 0.05)
    this.setPlayerAnim('dash', { force: true, loop: false, lock: 0.24 })
    this.audio.play('dash')
    this.vfxManager.spawnDashBurst(
      new THREE.Vector3(this.playerGroup.position.x, this.playerGroup.position.y + 0.8, this.playerGroup.position.z),
      new THREE.Vector3(this.dashDirX, 0, this.dashDirZ),
      false,
    )
    // Mythic Passive #2: Dash leaves a shadow clone exploding after 0.8s for 65% ATK AoE
    if (this.hasMythicPassive('shadow clone')) {
      const cx = this.playerGroup.position.x
      const cz = this.playerGroup.position.z
      this.vfxManager.spawnShadowBlink(
        new THREE.Vector3(cx, getWalkableHeight(cx, cz) + 0.8, cz),
        new THREE.Vector3(cx + this.dashDirX * 2.5, getWalkableHeight(cx, cz) + 0.8, cz + this.dashDirZ * 2.5),
      )
      this.scheduleTimeout(() => {
        if (!this.state.started || this.state.dying) return
        this.vfxManager.spawnShockwave(new THREE.Vector3(cx, getWalkableHeight(cx, cz) + 0.1, cz), 3.6, 0xa855f7)
        for (const e of this.enemies) {
          if (e.dead) continue
          if (Math.hypot(e.x - cx, e.z - cz) <= 3.6 + e.r) {
            this.applyHitToEnemy(e, 0.65, true, false, 14)
          }
        }
      }, 800)
    }
  }

  public allocateStat(key: StatKey): void {
    if (this.state.statPts <= 0) return
    this.state.statPts -= 1
    this.state.stats[key] = (this.state.stats[key] ?? 10) + 1
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.state.maxResource = computePlayerStats(this.state).maxResource
    this.audio.play('loot')
    this.persistWalletProfile()
    this.emit()
  }

  public claimQuestReward(): void {
    const q = QUEST_CHAIN[this.state.questIndex]
    if (!q) return
    const cur = this.state.questCounts[q.key] || 0
    if (cur < q.target) return
    this.state.gold += q.rewardGold
    if (q.rewardSeal) this.state.mats.seal += q.rewardSeal
    this.state.questIndex += 1
    this.gainXp(q.rewardXp)
    this.audio.play('levelup')
    this.pushFeed(
      `🎁 รับรางวัลเควส "${q.title}" (+${q.rewardGold} G, +${q.rewardXp} XP)`,
      'text-emerald-300 font-bold',
    )
    if (typeof window !== 'undefined') {
      const pills: Array<{ label: string; value: string; colorClass?: string; iconSrc?: string }> = [
        { label: '', value: `+${q.rewardGold} G`, colorClass: 'text-[#ffd624]', iconSrc: '/stud-ui/icons_ink/gold_coin.svg' },
        { label: 'XP', value: `+${q.rewardXp}`, colorClass: 'text-[#60a5fa]' },
      ]
      if (q.rewardKub) {
        pills.push({ label: '', value: `+${q.rewardKub} KUB`, colorClass: 'text-[#4ade80]', iconSrc: '/stud-ui/icons_ink/kub_coin.svg' })
      }
      if (q.rewardSeal) {
        pills.push({ label: 'Boss Seal', value: `+${q.rewardSeal}`, colorClass: 'text-[#ff8aa1]', iconSrc: '/stud-ui/icons_ink/key_ink.png' })
      }
      window.dispatchEvent(
        new CustomEvent('vr:reward-popup', {
          detail: {
            kind: 'quest',
            badge: 'Quest Complete!',
            title: q.title,
            subtitle: 'ภารกิจสำเร็จ! รับรางวัลเรียบร้อยแล้ว',
            rarity: q.rewardSeal ? 'rare' : 'uncommon',
            fallbackIconSrc: '/stud-ui/icons_ink/trophy_ink.png',
            pills,
            buttonLabel: 'รับรางวัล!',
          },
        }),
      )
    }
    this.emit()
  }

  public enhanceWeapon(useProtection = false): void {
    void this.enhanceSlot('weapon', useProtection)
  }

  public async enhanceSlot(slotId: EquipmentSlotId, useProtection = false): Promise<void> {
    const item = this.state.equipment[slotId]
    if (!item) {
      this.pushFeed(`ไม่มีอุปกรณ์สวมใส่ในช่อง ${slotId}`, 'text-[#e5989b]')
      return
    }
    if (item.corrupted) {
      this.pushFeed(`${item.name} ถูก Abyssal Corrupt แล้ว — ไม่สามารถตีบวกต่อได้`, 'text-purple-300 font-bold')
      return
    }
    const rule = getEnhanceRule(item.plus || 0)
    if (!rule) {
      this.pushFeed(`${item.name} ตีบวกเต็ม +15 แล้ว!`, 'text-amber-300')
      return
    }
    if (
      this.state.mats.iron < rule.ironCost ||
      this.state.gold < rule.goldCost ||
      this.state.mats.arcaneDust < rule.dustCost
    ) {
      this.pushFeed(
        `วัตถุดิบไม่พอ: Gold ${rule.goldCost} G · Iron ${rule.ironCost}${rule.dustCost ? ` · Dust ${rule.dustCost}` : ''}`,
        'text-[#e5989b]',
      )
      return
    }

    let canProtect = false
    if (useProtection && rule.protectionMat) {
      if (this.state.mats[rule.protectionMat] > 0) {
        this.state.mats[rule.protectionMat] -= 1
        canProtect = true
      } else {
        this.pushFeed(`ไม่มี ${rule.protectionLabel} ในคลัง`, 'text-[#e5989b]')
        return
      }
    }

    this.state.mats.iron -= rule.ironCost
    this.state.gold -= rule.goldCost
    this.state.mats.arcaneDust -= rule.dustCost

    const { roll } = await this.adapters.rng.rollEnhancement(item.uid, item.plus || 0)
    const outcome = resolveEnhancement(item, roll, canProtect)
    this.audio.play(outcome.success ? 'forge' : 'hurt')
    this.vfxManager.spawnEnhanceResult(
      this.playerGroup.position.clone(),
      outcome.destroyed
        ? 'destroy'
        : outcome.success
          ? (item.plus || 0) >= 12
            ? 'mythic'
            : 'success'
          : 'fail',
    )
    this.advanceQuest('enhances', 1)

    if (outcome.destroyed) {
      this.state.equipment[slotId] = null
      syncEquippedWeaponRef(this.state)
      this.state.mats.arcaneDust += 12
      this.pushFeed(
        `💥 ตีบวกล้มเหลว! ${item.name} แตกสลายกลายเป็น +12 Arcane Dust`,
        'text-rose-400 font-bold',
      )
    } else if (outcome.success) {
      recordQuestEvent(this.state, { kind: 'enhance_plus', amount: outcome.newPlus })
      const statLine = slotId === 'weapon' ? `ATK ${getPlayerAtk(this.state)}` : `DEF ${getPlayerDef(this.state)}`
      this.pushFeed(
        `✨ ตีบวก ${item.name} เป็น +${outcome.newPlus} สำเร็จ! (${statLine})${outcome.milestoneUnlocked ? ` · ${outcome.milestoneUnlocked}` : ''}`,
        'text-[#f3d48c] font-semibold',
      )
    } else {
      this.pushFeed(
        outcome.protectedUsed
          ? `🛡️ ตีบวกไม่ติด แต่ ${rule.protectionLabel} ป้องกันระดับ +${outcome.newPlus} ไว้ได้!`
          : `⚠️ ตีบวกไม่ติด — ${item.name} ลดระดับเหลือ +${outcome.newPlus}`,
        'text-amber-300',
      )
    }

    this.state.maxHp = getPlayerMaxHp(this.state)
    this.refreshPlayerAppearance()
    this.persistWalletProfile()
    this.emit()
  }

  public repairAllEquipped(): void {
    const items = Object.values(this.state.equipment)
    const req = calcRepairRequirements(items)
    if (req.gold <= 0) {
      this.pushFeed('อุปกรณ์ทุกชิ้นสภาพสมบูรณ์ 100%', 'text-slate-300')
      return
    }
    if (
      this.state.gold < req.gold ||
      this.state.mats.iron < req.iron ||
      this.state.mats.rune < req.rune ||
      this.state.mats.arcaneDust < req.arcaneDust
    ) {
      const parts = [`${req.gold} G`]
      if (req.iron > 0) parts.push(`${req.iron} Iron`)
      if (req.rune > 0) parts.push(`${req.rune} Rune`)
      if (req.arcaneDust > 0) parts.push(`${req.arcaneDust} Dust`)
      this.pushFeed(`วัตถุดิบไม่พอซ่อมแซม (ต้องการ ${parts.join(' + ')})`, 'text-rose-300')
      return
    }
    this.state.gold -= req.gold
    this.state.mats.iron -= req.iron
    this.state.mats.rune -= req.rune
    this.state.mats.arcaneDust -= req.arcaneDust
    for (const it of items) {
      if (it && it.slot) it.durability = it.maxDurability ?? 100
    }
    this.audio.play('forge')
    this.pushFeed(
      `ซ่อมแซมอุปกรณ์ทุกชิ้นเต็ม 100% (-${req.gold} G${req.iron ? `, -${req.iron} Iron` : ''}${req.rune ? `, -${req.rune} Rune` : ''}${req.arcaneDust ? `, -${req.arcaneDust} Dust` : ''})`,
      'text-emerald-300 font-semibold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public toggleItemLock(itemUid: string): void {
    const item =
      this.state.gridItems.find((x) => x.uid === itemUid) ||
      this.state.storageItems.find((x) => x.uid === itemUid) ||
      (Object.values(this.state.equipment).find((x) => x?.uid === itemUid) ?? null)
    if (!item) return
    item.locked = !item.locked
    this.audio.play('loot')
    this.pushFeed(
      item.locked ? `ล็อกไอเทม ${item.name} แล้ว (กันเผลอแยกส่วน/เผา)` : `ปลดล็อกไอเทม ${item.name} แล้ว`,
      'text-slate-200',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public corruptItem(itemUid: string): void {
    const item =
      this.state.gridItems.find((x) => x.uid === itemUid) ||
      (Object.values(this.state.equipment).find((x) => x?.uid === itemUid) ?? null)
    if (!item || !item.slot) return
    if (item.locked) {
      this.pushFeed('ปลดล็อกไอเทมก่อนใช้ Abyssal Corruption!', 'text-amber-300')
      return
    }
    if (item.corrupted) {
      this.pushFeed(`${item.name} ถูก Corrupt ไปแล้ว ไม่สามารถทำซ้ำได้`, 'text-purple-300')
      return
    }
    const tier = Math.max(1, Math.ceil((item.reqLevel ?? 1) / 12))
    const goldCost = 250 + tier * 150
    if ((this.state.mats.corruptionOrb ?? 0) < 1 || this.state.gold < goldCost) {
      this.pushFeed(`ต้องการ 1 Corruption Orb + ${goldCost} G สำหรับ Abyssal Corruption`, 'text-rose-300')
      return
    }
    this.state.mats.corruptionOrb = Math.max(0, (this.state.mats.corruptionOrb ?? 0) - 1)
    this.state.gold -= goldCost
    const res = resolveAbyssalCorruption(item, () => this.adapters.rng.nextFloat())
    this.audio.play(res.kind === 'brick' ? 'hurt' : 'boss')
    this.vfxManager.spawnEnhanceResult(
      new THREE.Vector3(this.playerGroup.position.x, this.playerGroup.position.y + 1.2, this.playerGroup.position.z),
      res.kind === 'brick' ? 'destroy' : 'mythic',
    )
    this.pushFeed(`${res.headline} ${res.detail}`, res.kind === 'brick' ? 'text-rose-400 font-bold' : 'text-purple-300 font-bold')
    recordQuestEvent(this.state, { kind: 'corrupt_item', amount: 1 })
    this.state.maxHp = getPlayerMaxHp(this.state)
    this.persistWalletProfile()
    this.emit()
  }

  public synthesizeSoulCards(cardUids: string[]): void {
    const unique = Array.from(new Set(cardUids)).slice(0, 3)
    if (unique.length < 3) {
      this.pushFeed('เลือก Monster Soul Card ที่ปลดล็อกแล้ว 3 ใบเพื่อสังเคราะห์', 'text-amber-300')
      return
    }
    const items = unique
      .map((uid) => this.state.gridItems.find((x) => x.uid === uid && x.cardId && !x.locked))
      .filter((x): x is ItemInstance => Boolean(x))
    if (items.length < 3) {
      this.pushFeed('การ์ดบางใบถูกล็อกหรือไม่อยู่ในกระเป๋า', 'text-rose-300')
      return
    }
    if (this.state.mats.arcaneDust < 10 || this.state.gold < 180) {
      this.pushFeed('ต้องการ 10 Arcane Dust + 180 G เพื่อสังเคราะห์ Soul Card', 'text-rose-300')
      return
    }
    this.state.mats.arcaneDust -= 10
    this.state.gold -= 180
    const burnedIds = items.map((x) => x.cardId!)
    for (const it of items) {
      const idx = this.state.gridItems.findIndex((x) => x.uid === it.uid)
      if (idx >= 0) {
        if (this.state.gridItems[idx].qty > 1) this.state.gridItems[idx].qty -= 1
        else this.state.gridItems.splice(idx, 1)
      }
    }
    const newCardId = synthesizeSoulCardResult(burnedIds, () => this.adapters.rng.nextFloat())
    const newCard = createItemInstance(newCardId, { tradable: true, origin: 'craft' })
    if (newCard) {
      applyIconUrlToItem(newCard)
      this.addItemToPlayerPack(newCard)
      this.audio.play('levelup')
      this.pushFeed(`สังเคราะห์ Soul Card สำเร็จ! ได้รับ ${newCard.name}`, 'text-amber-300 font-bold')
    }
    recordQuestEvent(this.state, { kind: 'synthesize_card', amount: 1 })
    this.persistWalletProfile()
    this.emit()
  }

  public reforgeItemAffixes(itemUid: string, lockedAffixIndex?: number): void {
    const item =
      this.state.gridItems.find((x) => x.uid === itemUid) ||
      (Object.values(this.state.equipment).find((x) => x?.uid === itemUid) ?? null)
    if (!item || !item.slot) return
    if (item.corrupted) {
      this.pushFeed(`${item.name} ถูก Abyssal Corrupt แล้ว — ไม่สามารถรีโรล Affix ได้`, 'text-purple-300 font-bold')
      return
    }
    const isLocked = typeof lockedAffixIndex === 'number' && lockedAffixIndex >= 0
    const dustNeed = isLocked ? 15 : 5
    const shardNeed = isLocked ? 3 : 1
    const runeNeed = isLocked ? 2 : 0
    const goldNeed = isLocked ? 350 : 120
    if (
      this.state.mats.arcaneDust < dustNeed ||
      this.state.mats.reforgeShards < shardNeed ||
      this.state.mats.rune < runeNeed ||
      this.state.gold < goldNeed
    ) {
      this.pushFeed(
        isLocked
          ? `Locked Reforge ต้องการ ${dustNeed} Dust + ${shardNeed} Shards + ${runeNeed} Runes + ${goldNeed} G`
          : `Reforge ต้องการ ${dustNeed} Dust + ${shardNeed} Shard + ${goldNeed} G`,
        'text-rose-300',
      )
      return
    }
    this.state.mats.arcaneDust -= dustNeed
    this.state.mats.reforgeShards -= shardNeed
    this.state.mats.rune -= runeNeed
    this.state.gold -= goldNeed
    rollAffixesForItem(item, isLocked ? 3 : 2, () => this.adapters.rng.nextFloat(), lockedAffixIndex)
    this.audio.play('forge')
    this.vfxManager.spawnEnhanceResult(
      new THREE.Vector3(this.playerGroup.position.x, this.playerGroup.position.y + 1.2, this.playerGroup.position.z),
      'success',
    )
    this.pushFeed(
      `${isLocked ? 'Locked ' : ''}รีโรล Affix ของ ${item.name} สำเร็จ! (Q${item.quality}%)`,
      'text-cyan-300 font-semibold',
    )
    recordQuestEvent(this.state, { kind: 'reforge_item', amount: 1 })
    this.persistWalletProfile()
    this.emit()
  }

  public claimSagaQuest(questId: string): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    const def = getQuestDef(questId)
    const prog = qs.quests[questId]
    if (!def || !prog || !prog.completed || prog.claimed) return
    prog.claimed = true

    if (def.rewards.gold) this.state.gold += def.rewards.gold
    if (def.rewards.xp) this.gainXp(def.rewards.xp)
    if (def.rewards.statPts) this.state.statPts += def.rewards.statPts
    if (def.rewards.mats) {
      for (const [k, v] of Object.entries(def.rewards.mats) as Array<[keyof GameState['mats'], number]>) {
        if (v) this.state.mats[k] = ((this.state.mats[k] as number) || 0) + v
      }
    }
    if (def.rewards.rareGearRoll) {
      const rarePool = ['wpn_runeblade', 'wpn_elven_bow', 'wpn_arcane_staff', 'wpn_shadow_fang', 'body_emerald_mail']
      const inst = this.rollFarmedItem(rarePool[Math.floor(Math.random() * rarePool.length)], 2)
      if (inst) this.addItemToPlayerPack(inst)
    }

    if (def.layer === 'main') {
      const nextAct = getActiveMainAct(qs)
      qs.pinnedIds = qs.pinnedIds.filter((id) => id !== questId)
      if (nextAct && !qs.pinnedIds.includes(nextAct.id)) {
        qs.pinnedIds = [nextAct.id, ...qs.pinnedIds].slice(0, 2)
        qs.lastBanner = {
          id: `act_${Date.now()}`,
          badge: `ACT ${nextAct.actNumber} UNLOCKED`,
          title: nextAct.title,
          subtitle: nextAct.summary,
          tone: 'gold',
        }
      }
    } else {
      qs.pinnedIds = qs.pinnedIds.filter((id) => id !== questId)
    }

    this.audio.play('levelup')
    this.pushFeed(
      `รับรางวัลเควส "${def.title}" สำเร็จ!${def.rewards.statPts ? ` (+${def.rewards.statPts} Stat Pts)` : ''}`,
      'text-amber-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public togglePinQuest(questId: string): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    if (qs.pinnedIds.includes(questId)) {
      qs.pinnedIds = qs.pinnedIds.filter((id) => id !== questId)
    } else {
      qs.pinnedIds = [questId, ...qs.pinnedIds].slice(0, 2)
    }
    this.persistWalletProfile()
    this.emit()
  }

  public fulfillRequisition(reqId: string, selectedItemUids: string[] = []): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    const idx = qs.requisitions.findIndex((r) => r.id === reqId)
    if (idx < 0) return
    const order = qs.requisitions[idx]
    if (!canFulfillRequisition(this.state, order, selectedItemUids)) {
      this.pushFeed('ยังส่งมอบใบสั่งนี้ไม่ได้ — ตรวจสอบวัตถุดิบหรืออุปกรณ์ที่ปลดล็อกแล้ว', 'text-rose-300')
      return
    }
    if (order.matCosts) {
      for (const [k, need] of Object.entries(order.matCosts) as Array<[keyof GameState['mats'], number]>) {
        if (need) this.state.mats[k] = Math.max(0, ((this.state.mats[k] as number) || 0) - need)
      }
    }
    const burnCount = order.gearBurn?.count ?? order.cardBurnCount ?? 0
    if (burnCount > 0) {
      const eligible = this.state.gridItems.filter((it) => isItemEligibleForRequisition(it, order))
      const chosen =
        selectedItemUids.length >= burnCount
          ? selectedItemUids
              .map((uid) => eligible.find((it) => it.uid === uid))
              .filter((x): x is ItemInstance => Boolean(x))
              .slice(0, burnCount)
          : eligible.slice(0, burnCount)
      for (const it of chosen) {
        const gIdx = this.state.gridItems.findIndex((x) => x.uid === it.uid)
        if (gIdx >= 0) {
          if (this.state.gridItems[gIdx].qty > 1) this.state.gridItems[gIdx].qty -= 1
          else this.state.gridItems.splice(gIdx, 1)
        }
      }
    }
    this.gainXp(order.rewards.xp)
    this.state.mats.frontierScrip = (this.state.mats.frontierScrip ?? 0) + order.rewards.frontierScrip
    for (const [k, v] of Object.entries(order.rewards.mats) as Array<[keyof GameState['mats'], number]>) {
      if (v) this.state.mats[k] = ((this.state.mats[k] as number) || 0) + v
    }
    qs.requisitionsCompleted += 1
    qs.requisitions[idx] = buildSingleRequisition(this.state.level, order.kind, () =>
      this.adapters.rng.nextFloat(),
    )
    qs.lastBanner = {
      id: `req_${Date.now()}`,
      badge: 'REQUISITION FULFILLED',
      title: order.title,
      subtitle: `+${order.rewards.frontierScrip} Frontier Scrip · +${order.rewards.xp} XP`,
      tone: 'cyan',
    }
    this.audio.play('levelup')
    this.pushFeed(`ส่งมอบ "${order.title}" สำเร็จ! รับ +${order.rewards.frontierScrip} Frontier Scrip`, 'text-cyan-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public rerollRequisitionBoard(): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    const cost = 80 + this.state.level * 10
    if (this.state.gold < cost) {
      this.pushFeed(`ต้องใช้ ${cost} G เพื่อรีโรลบอร์ดใบสั่ง`, 'text-rose-300')
      return
    }
    this.state.gold -= cost
    qs.requisitions = generateRequisitionBoard(this.state.level, () => this.adapters.rng.nextFloat())
    this.audio.play('coin')
    this.pushFeed(`รีโรลบอร์ด Frontier Requisitions แล้ว (-${cost} G)`, 'text-cyan-300')
    this.persistWalletProfile()
    this.emit()
  }

  public exchangeFrontierScrip(exchangeId: string): void {
    const spec = SCRIP_EXCHANGE_ITEMS.find((x) => x.id === exchangeId)
    if (!spec) return
    if ((this.state.mats.frontierScrip ?? 0) < spec.scripCost) {
      this.pushFeed(`Frontier Scrip ไม่พอ (ต้องการ ${spec.scripCost})`, 'text-rose-300')
      return
    }
    this.state.mats.frontierScrip = (this.state.mats.frontierScrip ?? 0) - spec.scripCost
    this.state.mats[spec.matKey] = ((this.state.mats[spec.matKey] as number) || 0) + spec.qty
    this.audio.play('loot')
    this.pushFeed(`แลก ${spec.label} สำเร็จ (-${spec.scripCost} Scrip)`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public activateHuntContract(): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    if (qs.activeContract && !qs.activeContract.completed) {
      this.pushFeed('มี Hunt Contract กำลังดำเนินอยู่แล้ว — ปราบเป้าหมายปัจจุบันก่อน!', 'text-amber-300')
      return
    }
    const fee = 150 + this.state.level * 15
    if ((this.state.mats.huntContract ?? 0) < 1 || this.state.gold < fee) {
      this.pushFeed(`ต้องการ 1 Hunt Contract Scroll + ${fee} G เพื่อเริ่มสัญญาออกล่า`, 'text-rose-300')
      return
    }
    this.state.mats.huntContract = Math.max(0, (this.state.mats.huntContract ?? 0) - 1)
    this.state.gold -= fee
    const { contract, spawnTypes } = createHuntContractForLevel(this.state.level, () =>
      this.adapters.rng.nextFloat(),
    )
    const spawnedIds: string[] = []
    spawnTypes.forEach((t, i) => {
      const ang = (i / Math.max(1, spawnTypes.length)) * Math.PI * 2
      const sx = contract.targetX + Math.cos(ang) * 4.5
      const sz = contract.targetZ + Math.sin(ang) * 4.5
      const mob = this.spawnEnemy(t, sx, sz, contract.targetX, contract.targetZ, true, true)
      mob.name = `[CONTRACT] ${mob.name}`
      spawnedIds.push(mob.id)
    })
    contract.enemyIds = spawnedIds
    qs.activeContract = contract
    qs.lastBanner = {
      id: `hc_${Date.now()}`,
      badge: `HUNT CONTRACT · Z${contract.zoneId}`,
      title: contract.title,
      subtitle: `เป้าหมายปรากฏตัวที่โซน ${contract.zoneId} — ดูหมุดสีทองบนแผนที่!`,
      tone: 'purple',
    }
    this.audio.play('boss')
    this.pushFeed(`เริ่ม Hunt Contract: ${contract.title} (โซน ${contract.zoneId})!`, 'text-purple-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public claimHuntContract(): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    const c = qs.activeContract
    if (!c || !c.completed || c.claimed) return
    c.claimed = true
    const xpGain = 650 + c.tier * 450
    const shardsGain = 2 + c.tier
    const scripGain = 18 + c.tier * 8
    this.gainXp(xpGain)
    this.state.mats.reforgeShards += shardsGain
    this.state.mats.frontierScrip = (this.state.mats.frontierScrip ?? 0) + scripGain
    if (Math.random() < 0.45) {
      this.state.mats.corruptionOrb = (this.state.mats.corruptionOrb ?? 0) + 1
      this.pushFeed('โบนัส Hunt Contract! รับ Abyssal Corruption Orb ×1!', 'text-purple-300 font-bold')
    }
    qs.contractsCompleted += 1
    qs.activeContract = null
    this.audio.play('levelup')
    this.pushFeed(
      `ปิดสัญญา "${c.title}" สำเร็จ! รับ +${xpGain} XP, +${shardsGain} Shards, +${scripGain} Scrip`,
      'text-amber-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public toggleCompass(): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    qs.compassEnabled = !qs.compassEnabled
    this.persistWalletProfile()
    this.emit()
  }

  public pingQuestOnAtlas(questId?: string): void {
    const qs = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    const target = resolveQuestTargetCoords(qs, questId)
    if (target) {
      this.state.atlasPingPos = { x: target.x, z: target.z, label: target.label }
    }
    this.openModal('atlas')
  }

  public extractCardFromEquipped(targetSlot: EquipmentSlotId, cardIdx = 0): void {
    const target = this.state.equipment[targetSlot]
    if (!target || !target.socketedCards || target.socketedCards.length <= cardIdx) {
      this.pushFeed('ไม่มีการ์ดวิญญาณในอุปกรณ์นี้', 'text-rose-300')
      return
    }
    if ((this.state.mats.cardExtractor ?? 0) < 1) {
      this.pushFeed('ต้องการ Card Extractor ×1 (คราฟต์ได้ที่โรงตีเหล็ก)', 'text-rose-300')
      return
    }
    const cardId = target.socketedCards[cardIdx]
    const cardInst = createItemInstance(cardId, { tradable: true, origin: 'farm' })
    if (!cardInst) return
    applyIconUrlToItem(cardInst)
    const placed = addItemToGrid(this.state.gridItems, cardInst)
    if (!placed.ok) {
      this.pushFeed('กระเป๋าเต็ม! เคลียร์ช่องว่างก่อนถอดการ์ด', 'text-rose-300')
      return
    }
    this.state.mats.cardExtractor = Math.max(0, (this.state.mats.cardExtractor ?? 0) - 1)
    target.socketedCards = target.socketedCards.filter((_, idx) => idx !== cardIdx)
    this.audio.play('loot')
    this.pushFeed(`ถอด ${cardInst.name} ออกจาก ${target.name} สำเร็จ!`, 'text-amber-300 font-bold')
    this.persistWalletProfile()
    this.emit()
  }

  public salvageAllJunk(): void {
    let count = 0
    let totalGold = 0
    let totalDust = 0
    let totalShards = 0
    for (let i = this.state.gridItems.length - 1; i >= 0; i--) {
      const it = this.state.gridItems[i]
      if (!it.slot) continue
      if (it.rarity !== 'common' && it.rarity !== 'uncommon') continue
      if (it.locked || it.plus > 0 || (it.socketedCards && it.socketedCards.length > 0)) continue
      const yld = getSalvageYield(it.rarity, it.plus)
      const qty = Math.max(1, it.qty || 1)
      totalGold += yld.gold * qty
      totalDust += yld.arcaneDust * qty
      totalShards += yld.reforgeShards * qty
      this.state.gridItems.splice(i, 1)
      count += qty
    }
    if (count === 0) {
      this.pushFeed('ไม่มีอุปกรณ์ Common/Uncommon (+0) ที่แยกส่วนได้ในกระเป๋า', 'text-slate-400')
      return
    }
    this.state.gold += totalGold
    this.state.mats.arcaneDust += totalDust
    this.state.mats.reforgeShards += totalShards
    this.audio.play('salvage')
    this.pushFeed(
      `แยกส่วนอุปกรณ์ ${count} ชิ้น รับ +${totalGold} G, +${totalDust} Dust${totalShards > 0 ? `, +${totalShards} Shards` : ''}`,
      'text-[#f3d48c] font-semibold',
    )
    recordQuestEvent(this.state, { kind: 'salvage_item', amount: count })
    this.persistWalletProfile()
    this.emit()
  }

  public splitGridItemStack(itemUid: string): void {
    const item = this.state.gridItems.find((x) => x.uid === itemUid)
    if (!item || !item.stackable || (item.qty || 1) <= 1) return
    const splitQty = Math.floor(item.qty / 2)
    if (splitQty < 1) return
    const clone: ItemInstance = {
      ...item,
      uid: makeUid('split'),
      qty: splitQty,
    }
    const spot = findFreeSpot(this.state.gridItems, clone)
    if (!spot) {
      this.pushFeed('กระเป๋าเต็ม! ไม่มีช่องว่างสำหรับแยกกองไอเทม', 'text-rose-300')
      return
    }
    item.qty -= splitQty
    clone.gx = spot.gx
    clone.gy = spot.gy
    clone.rotated = spot.rotated
    this.state.gridItems.push(clone)
    this.audio.play('loot')
    this.persistWalletProfile()
    this.emit()
  }

  public socketCardIntoEquipped(cardUid: string, targetSlot: EquipmentSlotId): void {
    const idx = this.state.gridItems.findIndex((x) => x.uid === cardUid)
    const target = this.state.equipment[targetSlot]
    if (idx < 0 || !target || !target.sockets) {
      this.pushFeed('อุปกรณ์นี้ไม่มีช่อง Socket ว่าง', 'text-rose-300')
      return
    }
    const cardItem = this.state.gridItems[idx]
    if (!cardItem.cardId || !MONSTER_CARDS[cardItem.cardId]) return
    const existing = target.socketedCards ?? []
    if (existing.length >= target.sockets) {
      this.pushFeed(`ช่อง Socket ของ ${target.name} เต็มแล้ว`, 'text-rose-300')
      return
    }
    target.socketedCards = [...existing, cardItem.cardId]
    if (cardItem.qty > 1) cardItem.qty -= 1
    else this.state.gridItems.splice(idx, 1)
    this.audio.play('levelup')
    this.pushFeed(`🃏 ใส่ ${cardItem.name} ลงใน ${target.name} สำเร็จ!`, 'text-amber-300 font-bold')
    recordQuestEvent(this.state, { kind: 'socket_card', amount: 1 })
    this.persistWalletProfile()
    this.emit()
  }

  public craftRecipe(recipeId: string): void {
    const r = FORGE_RECIPES.find((x) => x.id === recipeId)
    if (!r) return
    const { gold, mats } = this.state
    const dustNeed = r.cost.arcaneDust ?? 0
    const herbNeed = r.cost.herb ?? 0
    const coralNeed = r.cost.coral ?? 0
    const sunstoneNeed = r.cost.sunstone ?? 0
    const frostNeed = r.cost.frostcrystal ?? 0
    const astralNeed = r.cost.astralOre ?? 0
    const wardShardNeed = r.cost.dragonwardShard ?? 0
    if (
      gold < r.cost.gold ||
      mats.wood < r.cost.wood ||
      mats.iron < r.cost.iron ||
      mats.rune < r.cost.rune ||
      mats.mythril < r.cost.mythril ||
      mats.core < r.cost.core ||
      mats.arcaneDust < dustNeed ||
      (mats.herb ?? 0) < herbNeed ||
      (mats.coral ?? 0) < coralNeed ||
      (mats.sunstone ?? 0) < sunstoneNeed ||
      (mats.frostcrystal ?? 0) < frostNeed ||
      (mats.astralOre ?? 0) < astralNeed ||
      (mats.dragonwardShard ?? 0) < wardShardNeed
    ) {
      return
    }
    this.state.gold -= r.cost.gold
    this.state.mats.wood -= r.cost.wood
    this.state.mats.iron -= r.cost.iron
    this.state.mats.rune -= r.cost.rune
    this.state.mats.mythril -= r.cost.mythril
    this.state.mats.core -= r.cost.core
    this.state.mats.arcaneDust -= dustNeed
    this.state.mats.herb = Math.max(0, (this.state.mats.herb ?? 0) - herbNeed)
    this.state.mats.coral = Math.max(0, (this.state.mats.coral ?? 0) - coralNeed)
    this.state.mats.sunstone = Math.max(0, (this.state.mats.sunstone ?? 0) - sunstoneNeed)
    this.state.mats.frostcrystal = Math.max(0, (this.state.mats.frostcrystal ?? 0) - frostNeed)
    this.state.mats.astralOre = Math.max(0, (this.state.mats.astralOre ?? 0) - astralNeed)
    this.state.mats.dragonwardShard = Math.max(0, (this.state.mats.dragonwardShard ?? 0) - wardShardNeed)
    recordQuestEvent(this.state, { kind: 'craft_item', amount: 1 })
    this.audio.play('forge')

    if (r.type === 'seal') {
      this.state.mats.seal += 1
      this.pushFeed(
        'คราฟต์ Boss Summoning Seal สำเร็จ — นำไปใช้ที่แท่นบูชาทางเหนือ',
        'text-[#fca5a5]',
      )
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('vr:reward-popup', {
            detail: {
              kind: 'craft',
              badge: 'Forge Success!',
              title: r.name,
              subtitle: 'หลอมตราซัมมอนบอสสำเร็จ — นำไปใช้ที่แท่นบูชาทางเหนือ',
              rarity: r.rarity,
              item: { templateId: 'mat_seal', matKey: 'seal', name: r.name, rarity: r.rarity, icon: '🔑' },
              pills: [
                { label: 'SEAL', value: `${this.state.mats.seal}`, colorClass: 'text-[#ff8aa1]', iconSrc: '/stud-ui/icons_ink/key_ink.png' },
              ],
              buttonLabel: 'เก็บเข้ากระเป๋า!',
            },
          }),
        )
      }
    } else if (r.type === 'material' && r.matOutput) {
      this.state.mats[r.matOutput.key] = (this.state.mats[r.matOutput.key] || 0) + r.matOutput.qty
      this.pushFeed(`🧪 หลอมสำเร็จ: ${r.name} ×${r.matOutput.qty}`, 'text-cyan-300 font-semibold')
      this.persistWalletProfile()
    } else {
      const tplId = r.templateId
      const item = tplId
        ? createItemInstance(tplId, {
            tradable: r.tradable,
            origin: r.tradable ? 'craft' : 'soulbound',
            qty: r.id === 'alch_hp_potion' ? 3 : 1,
          })
        : null
      if (item) {
        if (item.slot) {
          rollAffixesForItem(item, r.tier ?? 2, () => this.adapters.rng.nextFloat())
        }
        applyIconUrlToItem(item)
        const res = this.addItemToPlayerPack(item)
        if (res.ok) {
          this.persistWalletProfile()
          this.pushFeed(
            `หลอมสำเร็จ: ${item.name}${item.quality ? ` (Q${item.quality}%)` : ''} — เก็บเข้ากระเป๋าแล้ว`,
            'text-[#7ee2b4] font-semibold',
          )
          if (typeof window !== 'undefined') {
            const pills: Array<{ label: string; value: string; colorClass?: string }> = []
            if (item.baseAtk) pills.push({ label: 'ATK', value: String(item.baseAtk), colorClass: 'text-[#ffd624]' })
            if (item.baseDef) pills.push({ label: 'DEF', value: String(item.baseDef), colorClass: 'text-[#60a5fa]' })
            if (item.quality) pills.push({ label: 'QUAL', value: `${item.quality}%`, colorClass: 'text-[#4ade80]' })
            if (item.multishot > 1) {
              pills.push({ label: 'SHOTS', value: `×${item.multishot}`, colorClass: 'text-[#ff8aa1]' })
            }
            window.dispatchEvent(
              new CustomEvent('vr:reward-popup', {
                detail: {
                  kind: 'craft',
                  badge: (item.quality ?? 100) >= 110 ? 'Masterwork Forge!' : 'Forge Success!',
                  title: item.name,
                  subtitle: item.tradable ? 'หลอมสำเร็จ! สวมใส่หรือขายบนตลาด KUB ได้' : 'หลอมสำเร็จ! เก็บเข้ากระเป๋าแล้ว',
                  rarity: item.rarity,
                  item,
                  pills,
                  buttonLabel: 'เก็บเข้ากระเป๋า!',
                },
              }),
            )
          }
        }
      }
    }
    this.emit()
  }

  public equipFromGrid(itemUid: string, targetSlot?: EquipmentSlotId): void {
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const item = this.state.gridItems[idx]
    const slot = targetSlot || item.slot
    if (!slot || item.slot !== slot) {
      this.pushFeed(`ไม่สามารถสวมใส่ ${item.name} ลงในช่องนี้ได้`, 'text-[#e5989b]')
      return
    }
    const reqLv = item.reqLevel ?? ITEM_TEMPLATES[item.templateId]?.reqLevel ?? 1
    if (this.state.level < reqLv) {
      this.pushFeed(`ต้องการ Lv.${reqLv} เพื่อสวมใส่ ${item.name} (ปัจจุบัน Lv.${this.state.level})`, 'text-rose-400 font-bold')
      this.audio.play('hit')
      return
    }
    const prev = this.state.equipment[slot]
    this.state.gridItems.splice(idx, 1)
    if (prev) {
      let placed = false
      if (canPlace(this.state.gridItems, prev, item.gx, item.gy, false)) {
        prev.gx = item.gx
        prev.gy = item.gy
        prev.rotated = false
        this.state.gridItems.push(prev)
        placed = true
      } else {
        const spot = findFreeSpot(this.state.gridItems, prev)
        if (spot) {
          prev.gx = spot.gx
          prev.gy = spot.gy
          prev.rotated = spot.rotated
          this.state.gridItems.push(prev)
          placed = true
        }
      }
      if (!placed) {
        this.state.gridItems.splice(idx, 0, item)
        this.pushFeed('กระเป๋า Tetris ไม่มีพื้นที่ว่างพอสลับอุปกรณ์ชิ้นเดิม!', 'text-[#e5989b]')
        return
      }
    }
    this.state.equipment[slot] = item
    this.refreshPlayerAppearance()
    this.audio.play('loot')
    this.pushFeed(
      `สวมใส่ ${item.icon || ''} ${item.name} แล้ว (ATK ${getPlayerAtk(this.state)} · DEF ${getPlayerDef(this.state)})`,
      'text-[#8ecae6]',
    )
    this.emit()
  }

  public unequipToGrid(
    slotId: EquipmentSlotId,
    targetGx?: number,
    targetGy?: number,
    preferredRot?: boolean,
  ): void {
    const item = this.state.equipment[slotId]
    if (!item) return
    let placed = false
    if (typeof targetGx === 'number' && typeof targetGy === 'number') {
      const tryRots = preferredRot ? [true, false] : [false, true]
      for (const rot of tryRots) {
        if (canPlace(this.state.gridItems, item, targetGx, targetGy, rot)) {
          item.gx = targetGx
          item.gy = targetGy
          item.rotated = rot
          this.state.gridItems.push(item)
          placed = true
          break
        }
      }
    }
    if (!placed) {
      const spot = findFreeSpot(this.state.gridItems, item)
      if (!spot) {
        this.pushFeed('กระเป๋า Tetris เต็ม! ไม่สามารถถอดอุปกรณ์ออกได้', 'text-[#e5989b]')
        return
      }
      item.gx = spot.gx
      item.gy = spot.gy
      item.rotated = spot.rotated
      this.state.gridItems.push(item)
    }
    this.state.equipment[slotId] = null
    this.refreshPlayerAppearance()
    this.audio.play('hit')
    this.pushFeed(`ถอด ${item.name} เก็บลงกระเป๋าแล้ว`, 'text-[#c8bba6]')
    this.emit()
  }

  public moveGridItem(itemUid: string, gx: number, gy: number, rotated: boolean): void {
    const item = this.state.gridItems.find((x) => x.uid === itemUid)
    if (!item) return
    if (!canPlace(this.state.gridItems, item, gx, gy, rotated, itemUid)) return
    item.gx = gx
    item.gy = gy
    item.rotated = rotated
    this.emit()
  }

  public autoPackPack(): void {
    autoPackGrid(this.state.gridItems)
    this.audio.play('loot')
    this.emit()
  }

  public useItem(itemUid: string): void {
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const item = this.state.gridItems[idx]
    if (item.category !== 'consumable' && !(item.healAmount > 0)) return
    const heal = item.healAmount || 60
    this.state.hp = Math.min(this.state.maxHp, this.state.hp + heal)
    if (item.templateId === 'cons_food_atk') {
      this.state.foodBuffType = 'atk'
      this.state.foodBuffTime = 900
      this.pushFeed('ทาน Frontier Feast! ATK +15% เป็นเวลา 15 นาที', 'text-amber-300 font-semibold')
    } else if (item.templateId === 'cons_food_hp') {
      this.state.foodBuffType = 'hp'
      this.state.foodBuffTime = 900
      this.state.maxHp = getPlayerMaxHp(this.state)
      this.pushFeed('ทาน Hearty Stew! Max HP +20% เป็นเวลา 15 นาที', 'text-emerald-300 font-semibold')
    } else if (item.templateId === 'cons_oil_flame') {
      this.state.oilBuffType = 'flame'
      this.state.oilBuffTime = 600
      this.pushFeed('เคลือบอาวุธด้วย Flame Oil! โจมตีติด Burn 10 นาที', 'text-orange-300 font-semibold')
    } else if (item.templateId === 'cons_oil_bleed') {
      this.state.oilBuffType = 'bleed'
      this.state.oilBuffTime = 600
      this.pushFeed('เคลือบอาวุธด้วย Venom Oil! โจมตีติด Bleed 10 นาที', 'text-rose-300 font-semibold')
    } else if (item.templateId === 'cons_oil_frost') {
      this.state.oilBuffType = 'frost'
      this.state.oilBuffTime = 600
      this.pushFeed('เคลือบอาวุธด้วย Frost Oil! โจมตีติด Slow 10 นาที', 'text-sky-300 font-semibold')
    } else {
      this.pushFeed(`ดื่ม ${item.name} ฟื้นฟู +${heal} HP`, 'text-[#7ee2b4]')
    }
    if (item.qty > 1) item.qty -= 1
    else this.state.gridItems.splice(idx, 1)
    this.audio.play('levelup')
    this.persistWalletProfile()
    this.emit()
  }

  public dropItem(itemUid: string): void {
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const [removed] = this.state.gridItems.splice(idx, 1)
    this.pushFeed(`ทิ้งไอเทม ${removed.name} ออกจากกระเป๋าแล้ว`, 'text-[#9e9384]')
    this.emit()
  }

  public salvageItemForGold(itemUid: string): void {
    let removed: ItemInstance | undefined
    const gridIdx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (gridIdx >= 0) {
      ;[removed] = this.state.gridItems.splice(gridIdx, 1)
    } else {
      const storageIdx = this.state.storageItems.findIndex((x) => x.uid === itemUid)
      if (storageIdx >= 0) {
        ;[removed] = this.state.storageItems.splice(storageIdx, 1)
      }
    }
    if (!removed) return
    if (removed.locked) {
      this.pushFeed('ไอเทมนี้ถูกล็อกอยู่ — ปลดล็อกก่อนแยกส่วน', 'text-amber-300')
      return
    }
    const yld = getSalvageYield(removed.rarity, removed.plus)
    const qty = Math.max(1, removed.qty || 1)
    this.state.gold += yld.gold * qty
    this.state.mats.arcaneDust += yld.arcaneDust * qty
    this.state.mats.reforgeShards += yld.reforgeShards * qty
    this.audio.play('salvage')
    recordQuestEvent(this.state, { kind: 'salvage_item', amount: qty })
    this.pushFeed(
      `ขาย ${removed.name} รับ +${yld.gold * qty} G, +${yld.arcaneDust * qty} Arcane Dust${yld.reforgeShards ? `, +${yld.reforgeShards * qty} Reforge Shards` : ''}`,
      'text-[#f3d48c]',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public openMarketForItem(itemUid: string): void {
    const inStorageIdx = this.state.storageItems.findIndex((x) => x.uid === itemUid)
    if (inStorageIdx >= 0) {
      const item = this.state.storageItems[inStorageIdx]
      const res = addItemToGrid(this.state.gridItems, { ...item })
      if (!res.ok) {
        this.pushFeed('กระเป๋าเต็ม! เคลียร์พื้นที่กระเป๋าก่อนส่งขายตลาด', 'text-[#e5989b]')
        this.audio.play('hit')
        return
      }
      this.state.storageItems.splice(inStorageIdx, 1)
      this.persistWalletProfile()
    }
    this.state.marketFocusUid = itemUid
    this.state.marketTab = 'sell'
    this.openModal('market')
  }

  public setMarketTab(tab: MarketTab): void {
    this.state.marketTab = tab
    if (tab !== 'sell') this.state.marketFocusUid = null
    this.emit()
  }

  public setMarketFilter(partial: Partial<MarketFilter>): void {
    this.state.marketFilter = { ...this.state.marketFilter, ...partial }
    this.emit()
  }

  /** Completes a market purchase AFTER the real KUB on-chain tx confirms. */
  public completeMarketBuyOnChain(
    listingId: string,
    kubPaidLabel: string,
    txHash: string,
  ): boolean {
    const idx = this.state.marketListings.findIndex((x) => x.id === listingId)
    if (idx < 0) return false
    const listing = this.state.marketListings[idx]

    const copy: ItemInstance = {
      ...listing.item,
      uid: makeUid('buy'),
      tradable: true,
      origin: 'market',
    }
    applyIconUrlToItem(copy)
    const res = this.addItemToPlayerPack(copy, true)
    if (!res.ok) {
      this.pushFeed(
        `กระเป๋า Tetris เต็ม! ไม่พอใส่ ${copy.name} (${copy.w}×${copy.h}) — กด [I] เพื่อจัดเรียงก่อน`,
        'text-[#e5989b]',
      )
      return false
    }
    if (copy.matKey && this.state.mats[copy.matKey] !== undefined) {
      this.state.mats[copy.matKey] += copy.qty || 1
    }

    this.state.marketListings.splice(idx, 1)
    this.persistMarketBook()
    this.persistWalletProfile()
    const itemName = listing.item.name
    const cur = listing.currency || 'KUB'
    this.state.marketHistory.unshift({
      id: makeUid('hist'),
      type: 'BUY',
      name: itemName,
      counterparty: listing.seller,
      amount: -listing.price,
      currency: cur,
      time: new Date().toLocaleTimeString(),
      txHash,
    })
    this.audio.play('coin')
    this.pushFeed(
      `⛓️ ซื้อ ${itemName} สำเร็จ (-${kubPaidLabel} ${cur}) — สวมใส่หรือขายต่อได้ทันที`,
      'text-[#7ee2b4] font-semibold',
    )
    this.emit()
    return true
  }

  /** Pack-space + listing check before sending a real KUB market tx. */
  public canReceiveMarketBuy(listingId: string): {
    ok: boolean
    reason?: string
    listing?: MarketListing
  } {
    const listing = this.state.marketListings.find((x) => x.id === listingId)
    if (!listing) return { ok: false, reason: 'รายการหมดแล้ว' }
    if (listing.isMine) return { ok: false, reason: 'ไม่สามารถซื้อรายการของตัวเองได้', listing }
    const spot = findFreeSpot(this.state.gridItems, listing.item)
    if (!spot) {
      return {
        ok: false,
        reason: `กระเป๋าเต็ม (${listing.item.w}×${listing.item.h}) — จัด [I] ก่อน`,
        listing,
      }
    }
    return { ok: true, listing }
  }

  public listGridItem(
    itemUid: string,
    rawPrice: number,
    currency: MarketCurrency = 'KUB',
  ): void {
    if (!this.state.walletAddress) {
      this.pushFeed('เชื่อม KUB Wallet ก่อนตั้งขาย เพื่อให้คนซื้อโอนเงินเข้ากระเป๋าคุณได้', 'text-[#e5989b]')
      return
    }
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const it = this.state.gridItems[idx]

    if (!it.tradable) {
      this.pushFeed('ไอเทม Starter / Soulbound ขายบนตลาดไม่ได้ (ย่อยเป็น Gold ได้)', 'text-[#e5989b]')
      return
    }

    const [removed] = this.state.gridItems.splice(idx, 1)
    const suggest = suggestKubPrice(removed.suggestPrice, removed.qty, removed.plus)
    const price = sanitizeMarketPrice(
      Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : suggest,
      currency,
    )
    const displayName = `${removed.name}${removed.plus ? ` +${removed.plus}` : ''}${removed.qty > 1 ? ` ×${removed.qty}` : ''}`
    this.state.marketListings.unshift({
      id: makeUid('mkt'),
      seller: `${this.state.playerName} (${shortAddress(this.state.walletAddress)})`,
      sellerAddress: this.state.walletAddress,
      sellerClass: this.state.classId,
      item: removed,
      name: displayName,
      price,
      currency,
      suggest,
      isMine: true,
      createdAt: Date.now(),
    })
    this.persistMarketBook()
    this.persistWalletProfile()
    this.state.marketFocusUid = null
    this.advanceQuest('marketListed', 1)
    this.audio.play('coin')
    this.pushFeed(
      `ตั้งขาย ${displayName} ราคา ${formatKubPrice(price, currency)} ${currency} แล้ว (เงินเข้ากระเป๋า ${shortAddress(this.state.walletAddress)})`,
      'text-[#7ee2b4]',
    )
    this.state.marketTab = 'mine'
    this.emit()
  }

  public listPouchMaterial(
    matKey: MaterialKey,
    tplId: string,
    rawQty: number,
    rawPrice: number,
    unitSuggest: number,
    currency: MarketCurrency = 'KUB',
  ): void {
    if (!this.state.walletAddress) {
      this.pushFeed('เชื่อม KUB Wallet ก่อนตั้งขาย เพื่อให้คนซื้อโอนเงินเข้ากระเป๋าคุณได้', 'text-[#e5989b]')
      return
    }
    const have = this.state.mats[matKey] || 0
    if (have <= 0) return
    const qty = Math.max(1, Math.min(have, Math.floor(rawQty) || 1))
    const fallback = unitSuggest * qty
    const price = sanitizeMarketPrice(
      Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : fallback,
      currency,
    )
    this.state.mats[matKey] -= qty
    const inst = createItemInstance(tplId, { qty, tradable: true, origin: 'farm' })
    if (!inst) return
    applyIconUrlToItem(inst)
    const displayName = `${inst.name}${qty > 1 ? ` ×${qty}` : ''}`
    this.state.marketListings.unshift({
      id: makeUid('mkt'),
      seller: `${this.state.playerName} (${shortAddress(this.state.walletAddress)})`,
      sellerAddress: this.state.walletAddress,
      sellerClass: this.state.classId,
      item: inst,
      name: displayName,
      price,
      currency,
      suggest: fallback,
      isMine: true,
      createdAt: Date.now(),
    })
    this.persistMarketBook()
    this.persistWalletProfile()
    this.advanceQuest('marketListed', 1)
    this.audio.play('coin')
    this.pushFeed(
      `ตั้งขาย ${displayName} ราคา ${formatKubPrice(price, currency)} ${currency} บนตลาด P2P แล้ว`,
      'text-[#7ee2b4]',
    )
    this.state.marketTab = 'mine'
    this.emit()
  }

  /** Remove a grid item or pouch material once it has been minted & escrowed on VerdantMarketplace on-chain. */
  public consumeGridItemAfterOnChainList(
    itemUid: string,
    txLabel: string,
    matKey?: MaterialKey | null,
  ): void {
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx >= 0) {
      this.state.gridItems.splice(idx, 1)
    } else if (matKey && (this.state.mats[matKey] || 0) > 0) {
      this.state.mats[matKey] -= 1
    }
    this.persistWalletProfile()
    this.audio.play('coin')
    this.pushFeed(`⛓️ ${txLabel} (ขึ้น Blockchain แล้ว)`, 'text-[#7ee2b4] font-semibold')
    this.emit()
  }

  /** Deliver a purchased on-chain ERC-721 relic directly into the player's in-game backpack. */
  public receiveBoughtOnChainRelic(relic: {
    name: string
    rarity: ItemInstance['rarity']
    atk: number
    def: number
    critBps: number
    multishot: number
    plusLevel: number
  }): void {
    const inst = createItemInstance('wpn_runeblade', {
      name: relic.name,
      rarity: relic.rarity,
      baseAtk: relic.atk || 0,
      baseDef: relic.def || 0,
      baseCrit: relic.critBps ? relic.critBps / 10000 : 0,
      multishot: relic.multishot > 1 ? relic.multishot : 1,
      plus: relic.plusLevel || 0,
      tradable: true,
      origin: 'market',
    })
    if (inst) {
      applyIconUrlToItem(inst)
      addItemToGrid(this.state.gridItems, inst)
    }
    this.persistWalletProfile()
    this.audio.play('levelup')
    this.pushFeed(`⛓️ ได้รับ ${relic.name} จาก KUB Blockchain เข้ากระเป๋าแล้ว!`, 'text-[#7ee2b4] font-semibold')
    this.emit()
  }

  public cancelListing(listingId: string): void {
    const idx = this.state.marketListings.findIndex((x) => x.id === listingId)
    if (idx < 0) return
    const l = this.state.marketListings[idx]
    if (l.item.matKey && this.state.mats[l.item.matKey] !== undefined && l.item.category === 'goods') {
      this.state.mats[l.item.matKey] += l.item.qty || 1
    } else {
      const res = this.addItemToPlayerPack({ ...l.item, uid: makeUid('ret') }, true)
      if (!res.ok) {
        this.pushFeed('กระเป๋า Tetris เต็ม! ไม่สามารถรับไอเทมคืนได้', 'text-[#e5989b]')
        return
      }
    }
    this.state.marketListings.splice(idx, 1)
    this.persistMarketBook()
    this.persistWalletProfile()
    this.emit()
  }

  /** Post a P2P Buy Order (ตั้งรับซื้อ) for any catalog item at any KUB or USDT micro-price. */
  public postBuyOrder(
    templateId: string,
    rawQty: number,
    rawPrice: number,
    currency: MarketCurrency = 'KUB',
  ): void {
    if (!this.state.walletAddress) {
      this.pushFeed('เชื่อม KUB Wallet ก่อนตั้งรับซื้อ เพื่อระบุตัวตนผู้รับซื้อ', 'text-[#e5989b]')
      return
    }
    const tpl = ITEM_TEMPLATES[templateId]
    if (!tpl) return
    const qty = Math.max(1, Math.min(99, Math.floor(rawQty) || 1))
    const priceKub = sanitizeMarketPrice(
      Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 0.00001,
      currency,
    )
    const order: BuyOrder = {
      id: makeUid('bid'),
      buyer: `${this.state.playerName} (${shortAddress(this.state.walletAddress)})`,
      buyerAddress: this.state.walletAddress,
      templateId: tpl.templateId,
      itemName: tpl.name,
      rarity: tpl.rarity,
      qty,
      priceKub,
      currency,
      isMine: true,
      createdAt: Date.now(),
    }
    this.state.buyOrders.unshift(order)
    this.persistMarketBook()
    this.audio.play('coin')
    this.pushFeed(
      `ตั้งรับซื้อ ${tpl.name}${qty > 1 ? ` ×${qty}` : ''} ราคา ${formatKubPrice(priceKub, currency)} ${currency} แล้ว`,
      'text-[#7dd3fc]',
    )
    this.state.marketTab = 'bids'
    this.emit()
  }

  public cancelBuyOrder(orderId: string): void {
    const idx = this.state.buyOrders.findIndex((x) => x.id === orderId)
    if (idx < 0) return
    this.state.buyOrders.splice(idx, 1)
    this.persistMarketBook()
    this.emit()
  }

  /** Fulfill someone else's Buy Order using a matching tradable item from bag or pouch. */
  public fulfillBuyOrder(orderId: string): boolean {
    if (!this.state.walletAddress) {
      this.pushFeed('เชื่อม KUB Wallet ก่อนขายให้คำสั่งรับซื้อ', 'text-[#e5989b]')
      return false
    }
    const idx = this.state.buyOrders.findIndex((x) => x.id === orderId)
    if (idx < 0) return false
    const order = this.state.buyOrders[idx]
    if (order.isMine) {
      this.pushFeed('ไม่สามารถขายให้คำสั่งรับซื้อของตัวเองได้', 'text-[#e5989b]')
      return false
    }

    const tpl = ITEM_TEMPLATES[order.templateId]
    // 1) Check pouch material first if it's a material template
    if (tpl?.matKey && (this.state.mats[tpl.matKey] || 0) >= order.qty) {
      this.state.mats[tpl.matKey] -= order.qty
    } else {
      // 2) Otherwise look for a matching tradable item in Tetris bag
      const bagIdx = this.state.gridItems.findIndex(
        (it) => it.templateId === order.templateId && it.tradable && (it.qty || 1) >= order.qty,
      )
      if (bagIdx < 0) {
        this.pushFeed(
          `ไม่มี ${order.itemName} (Tradable ×${order.qty}) ในกระเป๋าสำหรับส่งมอบ`,
          'text-[#e5989b]',
        )
        return false
      }
      const found = this.state.gridItems[bagIdx]
      if ((found.qty || 1) > order.qty) {
        found.qty -= order.qty
      } else {
        this.state.gridItems.splice(bagIdx, 1)
      }
    }

    this.state.buyOrders.splice(idx, 1)
    this.persistMarketBook()
    this.persistWalletProfile()
    this.state.marketHistory.unshift({
      id: makeUid('bidfill'),
      type: 'SELL',
      name: `${order.itemName}${order.qty > 1 ? ` ×${order.qty}` : ''}`,
      counterparty: order.buyer,
      amount: order.priceKub,
      time: new Date().toLocaleTimeString(),
    })
    this.advanceQuest('marketListed', 1)
    this.audio.play('coin')
    this.pushFeed(
      `🤝 ส่งมอบ ${order.itemName} ให้ ${order.buyer} ที่ราคา ${formatKubPrice(order.priceKub)} KUB แล้ว (Escrow on-chain Phase 2)`,
      'text-[#7ee2b4] font-semibold',
    )
    this.emit()
    return true
  }

  public drawAtlasMap(
    canvas: HTMLCanvasElement,
    selectedZoneId: number,
    hoveredZoneId: number,
    layers: MapLayerFlags,
  ): void {
    drawWorldMapCanvas(canvas, {
      river: this.river,
      resourceNodes: this.resourceNodes,
      enemies: this.enemies,
      questIndex: this.state.questIndex,
      activeEvent: this.state.activeEvent,
      playerX: this.playerGroup.position.x,
      playerZ: this.playerGroup.position.z,
      playerYaw: this.playerGroup.rotation.y,
      discoveredWaystones: this.discoveredWaystones,
      questTarget:
        this.state.atlasPingPos ??
        resolveQuestTargetCoords(ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())),
      selectedZoneId,
      hoveredZoneId,
      layers,
    })
  }

  // =========================================================================
  // GAMEPLAY LOGIC (Combat, Loot, Quests, World Events)
  // =========================================================================

  private canFitItemInPack(item: ItemInstance): boolean {
    if (item.stackable) {
      const addQty = Math.max(1, Math.floor(item.qty) || 1)
      let room = 0
      for (const existing of this.state.gridItems) {
        if (!existing || !existing.stackable || existing.templateId !== item.templateId) continue
        const maxStack = existing.maxStack || item.maxStack || 99
        const curQty = Math.max(1, Math.floor(existing.qty) || 1)
        if (curQty < maxStack) room += maxStack - curQty
        if (room >= addQty) return true
      }
    }
    return findFreeSpot(this.state.gridItems, item) !== null
  }

  private addItemToPlayerPack(item: ItemInstance, silent = false) {
    applyIconUrlToItem(item)
    const res = addItemToGrid(this.state.gridItems, item)
    if (!res.ok && !silent) {
      this.pushFeed(
        `กระเป๋า Tetris เต็ม! ไม่สามารถเก็บ ${item.name} ได้ — กด [I] เพื่อจัดเรียงหรือขายของ`,
        'text-[#e5989b]',
      )
    }
    return res
  }

  private pushFeed(msg: string, colorClass = 'text-[#e6dccb]'): void {
    const id = makeUid('feed')
    this.feed = [{ id, msg, colorClass }, ...this.feed].slice(0, 4)
    this.emit()
    this.scheduleTimeout(() => {
      const prevLen = this.feed.length
      this.feed = this.feed.filter((f) => f.id !== id)
      if (this.feed.length !== prevLen) this.emit()
    }, 5800)
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count = 8): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex })
    const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22)
    const baseGround = getWalkableHeight(x, z)
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, baseGround + y, z)
      this.scene.add(m)
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 8,
        vy: 3 + Math.random() * 5,
        vz: (Math.random() - 0.5) * 8,
        life: 0.45 + Math.random() * 0.25,
      })
    }
  }

  /** Directed fire burst (dragon breath / impact sparks). */
  private spawnFireStream(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count = 10,
    speed = 14,
  ): void {
    const colors = [0xf97316, 0xef4444, 0xfbbf24, 0xfb923c]
    const geo = new THREE.SphereGeometry(0.18, 5, 5)
    const len = Math.hypot(dirX, dirZ) || 1
    const nx = dirX / len
    const nz = dirZ / len
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.92,
      })
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x + (Math.random() - 0.5) * 0.6, y + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.6)
      this.scene.add(m)
      const spd = speed * (0.65 + Math.random() * 0.55)
      this.particles.push({
        mesh: m,
        vx: nx * spd + (Math.random() - 0.5) * 4,
        vy: 1.2 + Math.random() * 3.5,
        vz: nz * spd + (Math.random() - 0.5) * 4,
        life: 0.35 + Math.random() * 0.35,
      })
    }
  }

  private createBossControllerContext(): BossControllerContext {
    return {
      scene: this.scene,
      playerPos: this.playerGroup.position,
      aoeWarnings: this.aoeWarnings,
      playAudio: (sfx) => this.audio.play(sfx),
      triggerCamShake: (intensity) => this.triggerCamShake(intensity),
      spawnParticles: (x, y, z, colorHex, count) => this.spawnParticles(x, y, z, colorHex, count),
      spawnFireStream: (x, y, z, dirX, dirZ, count, speed) =>
        this.spawnFireStream(x, y, z, dirX, dirZ, count, speed),
      spawnGroundRingAoe: (opts) => this.spawnGroundRingAoe(opts),
      spawnPillar: (x, z, color, radius, duration) =>
        this.combatVfx.spawnPillar(x, z, color, radius, duration),
      spawnExplosion: (x, z, color, radius, duration, height) =>
        this.combatVfx.spawnExplosion(x, z, color, radius, duration, height),
      spawnEnemy: (type, x, z, homeX, homeZ, isEvent) =>
        this.spawnEnemy(type, x, z, homeX, homeZ, isEvent),
      pushFeed: (text, colorClass) => this.pushFeed(text, colorClass),
    }
  }

  private disposeObject3D(obj: THREE.Object3D): void {
    this.scene.remove(obj)
    obj.traverse((child) => {
      const m = child as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        mats.forEach((mat) => mat.dispose())
      }
    })
  }

  private clearEnemyPendingAttack(e: EnemyEntity): void {
    if (e.pendingAtk?.telegraph) {
      this.disposeObject3D(e.pendingAtk.telegraph)
    }
    e.pendingAtk = null
  }

  private alertNearbyAllies(source: EnemyEntity, radius = 9.5): void {
    for (const ally of this.enemies) {
      if (ally === source || ally.dead || ally.aiState !== 'patrol') continue
      if (Math.hypot(ally.x - source.x, ally.z - source.z) <= radius) {
        ally.aiState = 'chase'
      }
    }
  }

  private spawnGroundRingAoe(opts: {
    x: number
    z: number
    r: number
    timer: number
    dmg: number
    color: number
    fxColor?: number
    knockback?: number
    hitLabel?: string
    sourceId?: string
  }): void {
    const group = new THREE.Group()
    group.position.set(opts.x, 0.08, opts.z)

    const border = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.2, opts.r - 0.22), opts.r, 32),
      new THREE.MeshBasicMaterial({
        color: opts.color,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    border.rotation.x = -Math.PI / 2
    group.add(border)

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(opts.r, 32),
      new THREE.MeshBasicMaterial({
        color: opts.color,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    fill.rotation.x = -Math.PI / 2
    fill.scale.setScalar(0.05)
    group.add(fill)

    this.scene.add(group)
    this.aoeWarnings.push({
      x: opts.x,
      z: opts.z,
      r: opts.r,
      timer: opts.timer,
      maxTimer: opts.timer,
      dmg: opts.dmg,
      mesh: group,
      fillMesh: fill,
      kind: 'ring',
      knockback: opts.knockback,
      hitLabel: opts.hitLabel,
      fxColor: opts.fxColor ?? opts.color,
      sourceId: opts.sourceId,
    })
  }

  private spawnEnemyMeleeTelegraph(
    e: EnemyEntity,
    range: number,
    arcAngle: number,
    colorHex: number,
  ): THREE.Mesh {
    const outerR = Math.max(1.2, range)
    const innerR = Math.max(0.3, e.r * 0.45)
    const geo = new THREE.RingGeometry(innerR, outerR, 18, 1, -arcAngle / 2, arcAngle)
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(e.x, 0.09, e.z)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = e.mesh.rotation.y - Math.PI / 2
    mesh.rotation.x = -Math.PI / 2
    this.scene.add(mesh)
    return mesh
  }

  private spawnEnemyProjectile(
    e: EnemyEntity,
    dirX: number,
    dirZ: number,
    speed: number,
    dmg: number,
    color: number,
    radius = 0.42,
  ): void {
    const len = Math.hypot(dirX, dirZ) || 1
    const nx = dirX / len
    const nz = dirZ / len
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 10, 10),
      new THREE.MeshBasicMaterial({ color }),
    )
    const spawnDist = e.r + 0.5
    orb.position.set(e.x + nx * spawnDist, 1.45, e.z + nz * spawnDist)
    this.scene.add(orb)
    this.projectiles.push({
      mesh: orb,
      vx: nx * speed,
      vz: nz * speed,
      life: 1.85,
      ax: nx,
      az: nz,
      owner: 'enemy',
      dmg,
      radius,
      color,
    })
    this.audio.play('shoot')
  }

  private spawnFloatingText(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    colorClass = 'text-amber-300',
  ): void {
    const layer = this.domRefs.worldUiLayer
    if (!layer) return
    const v = new THREE.Vector3(
      worldX,
      getWalkableHeight(worldX, worldZ) + worldY,
      worldZ,
    ).project(this.camera)
    if (v.z > 1) return
    const sx = (v.x * 0.5 + 0.5) * window.innerWidth
    const sy = (-v.y * 0.5 + 0.5) * window.innerHeight
    const el = document.createElement('div')
    el.className = `dmg-float text-xs ${colorClass}`
    el.textContent = text
    el.style.left = `${sx}px`
    el.style.top = `${sy}px`
    layer.appendChild(el)

    let t = 0
    const step = () => {
      if (this.disposed) {
        el.remove()
        return
      }
      t += 0.032
      el.style.top = `${sy - t * 38}px`
      el.style.opacity = `${Math.max(0, 1 - t)}`
      if (t < 1) window.requestAnimationFrame(step)
      else el.remove()
    }
    window.requestAnimationFrame(step)
  }

  private getFacingDir(): { x: number; z: number } {
    const yaw = this.playerGroup.rotation.y
    return { x: Math.sin(yaw), z: Math.cos(yaw) }
  }

  private facingDotToward(x: number, z: number): number {
    const dx = x - this.playerGroup.position.x
    const dz = z - this.playerGroup.position.z
    const len = Math.hypot(dx, dz)
    if (len < 0.0001) return 1
    const f = this.getFacingDir()
    return (f.x * dx + f.z * dz) / len
  }

  private enemiesInMeleeArc(reach: number, minDot: number, maxTargets: number): EnemyEntity[] {
    const hits: Array<{ enemy: EnemyEntity; edgeDist: number }> = []
    for (const e of this.enemies) {
      if (e.dead) continue
      const d = Math.hypot(this.playerGroup.position.x - e.x, this.playerGroup.position.z - e.z)
      // Extra +0.45 reach forgiveness so huge bosses (Wyvern r=3.4, Colossus r=1.85) are always hittable in melee
      const edgeDist = d - e.r
      if (edgeDist > reach + 0.45) continue
      // Always allow hits on enemies hugging the player or huge bosses within close range
      if (edgeDist > 0.95 && minDot > -1 && this.facingDotToward(e.x, e.z) < Math.min(minDot, 0.25)) {
        continue
      }
      hits.push({ enemy: e, edgeDist })
    }
    hits.sort((a, b) => a.edgeDist - b.edgeDist)
    return hits.slice(0, maxTargets).map((h) => h.enemy)
  }

  /**
   * AAA ARPG 3D Cursor Targeting:
   * Tests mouse ray against alive enemies' 3D body spheres FIRST (so hovering a flying Wyvern,
   * tall Colossus, or hillside Goblin snaps aim dead-center onto them instead of the dirt behind them!).
   * Falls back to raymarchTerrain() when hovering empty ground.
   */
  private updateCursorAimPoint(): void {
    this.raycaster.setFromCamera(this.mouseNDC, this.camera)
    const ray = this.raycaster.ray
    let bestEnemy: EnemyEntity | null = null
    let bestRayDist = Infinity
    const center = new THREE.Vector3()
    const closest = new THREE.Vector3()

    for (const e of this.enemies) {
      if (e.dead) continue
      const dToPlayer = Math.hypot(
        e.x - this.playerGroup.position.x,
        e.z - this.playerGroup.position.z,
      )
      if (dToPlayer > 42) continue

      const groundY = getWalkableHeight(e.x, e.z)
      const bodyH = e.type === 'wyvern' ? 3.8 : e.role === 'boss' ? 2.6 : 1.4
      const hitR = Math.max(1.25, e.r * 1.35)
      center.set(e.x, groundY + bodyH, e.z)

      ray.closestPointToPoint(center, closest)
      const distToCenter = closest.distanceTo(center)
      if (distToCenter <= hitR) {
        const rayDist = ray.origin.distanceTo(closest)
        if (rayDist < bestRayDist) {
          bestRayDist = rayDist
          bestEnemy = e
        }
      }
    }

    if (bestEnemy) {
      this.aimPoint.set(bestEnemy.x, getWalkableHeight(bestEnemy.x, bestEnemy.z) + 1.2, bestEnemy.z)
      return
    }
    raymarchTerrain(ray, this.aimPoint)
  }

  private triggerCamShake(amount: number): void {
    this.camShake = Math.min(0.85, Math.max(this.camShake, amount))
  }

  private triggerPerfectDodge(_label = 'PERFECT DODGE!'): void {
    // True Perfect Dodge: triggers ONLY during active Space Dash i-frames (never hurt/skill invuln)
    if (this.dashInvulnTimer <= 0) return
    this.perfectDodgeBuff = 2.0
    this.state.dashCd = Math.max(0, this.state.dashCd - 0.55)
    this.audio.play('dash')
    this.vfxManager.spawnDashBurst(
      new THREE.Vector3(
        this.playerGroup.position.x,
        this.playerGroup.position.y + 0.9,
        this.playerGroup.position.z,
      ),
      new THREE.Vector3(this.dashDirX, 0, this.dashDirZ),
      true,
    )
    this.spawnFloatingText(
      this.playerGroup.position.x,
      2.5,
      this.playerGroup.position.z,
      'PERFECT DODGE!',
      'text-amber-300 font-extrabold text-sm',
    )
    this.emit()
  }

  private flashEnemyMesh(e: EnemyEntity): void {
    e.mesh.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !m.material) return
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial
        if (!std.emissive) continue
        if (std.userData._origEmissive === undefined) {
          std.userData._origEmissive = std.emissive.getHex()
          std.userData._origEmissiveInt = std.emissiveIntensity ?? 0
        }
        std.emissive.setHex(0xffffff)
        std.emissiveIntensity = 0.65
      }
    })
    this.enemyFlashTimers.set(e.id, 0.09)
  }

  private restoreEnemyFlash(e: EnemyEntity): void {
    e.mesh.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !m.material) return
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial
        if (!std.emissive || std.userData._origEmissive === undefined) continue
        std.emissive.setHex(std.userData._origEmissive as number)
        std.emissiveIntensity = (std.userData._origEmissiveInt as number) ?? 0
      }
    })
  }

  private rarityBeamColor(rarity: Rarity): number {
    if (rarity === 'mythic') return 0xf97316
    if (rarity === 'epic') return 0xc084fc
    if (rarity === 'rare') return 0x38bdf8
    if (rarity === 'uncommon') return 0x34d399
    return 0xe2e8f0
  }

  private rarityFeedColor(rarity: Rarity): string {
    if (rarity === 'mythic') return 'text-orange-300 font-bold'
    if (rarity === 'epic') return 'text-purple-300 font-semibold'
    if (rarity === 'rare') return 'text-sky-300 font-semibold'
    if (rarity === 'uncommon') return 'text-emerald-300'
    return 'text-[#e6dccb]'
  }

  private spawnWorldDrop(opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  }): void {
    const group = new THREE.Group()
    const ang = Math.random() * Math.PI * 2
    const spd = (opts.spread ?? 3.6) * (0.55 + Math.random() * 0.65)
    const vx = Math.cos(ang) * spd
    const vz = Math.sin(ang) * spd
    const vy = opts.kind === 'item' ? 6.2 + Math.random() * 1.8 : 4.8 + Math.random() * 1.6

    if (opts.kind === 'gold') {
      const coin = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.24, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xd97706,
          emissiveIntensity: 0.75,
          metalness: 0.7,
          roughness: 0.2,
        }),
      )
      group.add(coin)
    } else if (opts.kind === 'hp_orb') {
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 10, 10),
        new THREE.MeshStandardMaterial({
          color: 0xf43f5e,
          emissive: 0xe11d48,
          emissiveIntensity: 0.9,
          roughness: 0.2,
        }),
      )
      group.add(orb)
    } else if (opts.item) {
      const col = this.rarityBeamColor(opts.item.rarity)
      const isHigh = opts.item.rarity === 'epic' || opts.item.rarity === 'mythic'
      const isRare = opts.item.rarity === 'rare' || isHigh

      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(isHigh ? 0.38 : 0.3, 0),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.85,
          metalness: 0.4,
          roughness: 0.2,
        }),
      )
      group.add(gem)

      // Ground halo ring
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.35, isHigh ? 0.85 : 0.6, 20),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: isHigh ? 0.65 : 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      )
      halo.rotation.x = -Math.PI / 2
      halo.position.y = -0.32
      group.add(halo)

      // Vertical rarity light pillar (taller & brighter for Rare / Epic / Mythic)
      if (opts.item.rarity !== 'common') {
        const beamH = opts.item.rarity === 'mythic' ? 7.5 : opts.item.rarity === 'epic' ? 5.5 : isRare ? 3.8 : 2.2
        const beamR = opts.item.rarity === 'mythic' ? 0.24 : opts.item.rarity === 'epic' ? 0.18 : 0.12
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(beamR * 0.45, beamR, beamH, 10, 1, true),
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: isHigh ? 0.38 : 0.24,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        )
        beam.position.y = beamH * 0.5 - 0.3
        group.add(beam)
        if (opts.item.rarity === 'rare' || opts.item.rarity === 'epic' || opts.item.rarity === 'mythic') {
          this.vfxManager.spawnLootBeamParticles(
            new THREE.Vector3(opts.x, getWalkableHeight(opts.x, opts.z), opts.z),
            opts.item.rarity,
          )
        }
      }
    }

    group.position.set(opts.x, 0.8, opts.z)
    this.scene.add(group)
    this.worldDrops.push({
      id: makeUid('drp'),
      kind: opts.kind,
      x: opts.x,
      y: 0.8,
      z: opts.z,
      vx,
      vy,
      vz,
      amount: opts.amount,
      item: opts.item,
      mesh: group,
      age: 0,
      maxAge: opts.kind === 'item' ? 50 : 28,
    })
  }

  private rollFarmedItem(tplId: string, tier: number): ItemInstance | null {
    const inst = createItemInstance(tplId, { tradable: true, origin: 'farm' })
    if (!inst) return null
    applyIconUrlToItem(inst)
    if (inst.slot) {
      rollAffixesForItem(inst, tier, () => this.adapters.rng.nextFloat())
    }
    return inst
  }

  private hasMythicPassive(needle: string): boolean {
    const lower = needle.toLowerCase()
    for (const it of Object.values(this.state.equipment)) {
      if (it?.mythicPassive && it.mythicPassive.toLowerCase().includes(lower)) return true
    }
    return false
  }

  private hasSet4pc(setId: string): boolean {
    const sets = getActiveSetBonuses(this.state.equipment)
    return sets.some((s) => s.setId === setId && s.count >= 4)
  }

  private fireDragonFlameWave(originX: number, originZ: number, dirX: number, dirZ: number): void {
    const yaw = Math.atan2(dirX, dirZ)
    this.vfxManager.spawnSlashArc(
      new THREE.Vector3(originX, getWalkableHeight(originX, originZ) + 1.1, originZ),
      { style: 'finisher', radius: 6.2, arcAngle: Math.PI * 0.55, yaw, roll: 0, flip: false },
    )
    for (const e of this.enemies) {
      if (e.dead) continue
      const dx = e.x - originX
      const dz = e.z - originZ
      const dist = Math.hypot(dx, dz)
      if (dist <= 6.8 + e.r) {
        const dot = (dx * dirX + dz * dirZ) / Math.max(0.01, dist)
        if (dot >= 0.35) {
          this.applyHitToEnemy(e, 0.72, false, false, 12)
          if (!e.dead) applyStatusToEnemy(e, 'burn', 3.0, { dps: getPlayerAtk(this.state) * 0.2 })
        }
      }
    }
  }

  private applyPoiseDamage(e: EnemyEntity, rawPoiseDmg: number): void {
    if (e.dead || rawPoiseDmg <= 0 || e.poiseBrokenTimer > 0) return
    const computed = computePlayerStats(this.state)
    const perkMult = 1 + (this.state.masteryPerks?.poiseBreak ?? 0) * 0.05 + (computed.poiseBreakPct ?? 0)
    e.poiseCurrent = Math.max(0, e.poiseCurrent - rawPoiseDmg * perkMult)
    e.poiseRegenDelay = 4.0
    const pBar = e.mesh.getObjectByName('poiseFill')
    if (pBar) pBar.scale.x = Math.max(0.001, e.poiseCurrent / Math.max(1, e.maxPoise))

    if (e.poiseCurrent <= 0) {
      e.poiseBrokenTimer = 2.5
      this.clearEnemyPendingAttack(e)
      if (!e.statuses) e.statuses = []
      const existingStun = e.statuses.find((s) => s.kind === 'stun')
      if (existingStun) existingStun.remaining = Math.max(existingStun.remaining, 2.5)
      else e.statuses.push({ kind: 'stun', remaining: 2.5 })

      this.hitStopTimer = Math.max(this.hitStopTimer, 0.05)
      this.triggerCamShake(0.28)
      this.vfxManager.spawnPoiseBreak(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z))
      this.audio.play('crit')
      this.spawnFloatingText(
        e.x,
        e.type === 'wyvern' ? 4.8 : 2.8,
        e.z,
        'POISE BREAK!',
        'text-amber-300 font-extrabold text-sm',
      )
    }
  }

  private applyHitToEnemy(
    e: EnemyEntity,
    mul = 1,
    isMelee = false,
    forceCrit = false,
    poiseDmg = 14,
  ): void {
    this.combatIdleTimer = 0
    const computed = computePlayerStats(this.state)
    const critChance = getPlayerCrit(this.state) + (this.perfectDodgeBuff > 0 ? 0.22 : 0)
    const isStealthCrit = this.state.stealthTime > 0
    const isCrit = forceCrit || isStealthCrit || Math.random() < Math.min(0.95, critChance)
    if (isStealthCrit) this.state.stealthTime = 0

    let critDmg = getPlayerCritDmg(this.state)
    // Rogue passive (Lv.5+): +40% Crit DMG after Perfect Dodge or Stealth
    if (this.state.classId === 'rogue' && this.state.level >= 5 && (this.perfectDodgeBuff > 0 || isStealthCrit)) {
      critDmg += 0.4
    }

    let bonusDmgMult = 1
    if (e.role === 'boss') bonusDmgMult += computed.bossDmg
    else bonusDmgMult += computed.normalMobDmg ?? 0
    // Poise Break bonus: +35% incoming damage during break
    if (e.poiseBrokenTimer > 0) bonusDmgMult *= 1.35
    // Ranger passive (Lv.5+): +20% bonus damage beyond 8 units
    if (this.state.classId === 'ranger' && this.state.level >= 5) {
      const dist = Math.hypot(e.x - this.playerGroup.position.x, e.z - this.playerGroup.position.z)
      if (dist >= 8) bonusDmgMult += 0.2
    }

    const enemyDef = getEnemyEffectiveDef(e)
    const baseDmg = calcDamageToEnemy(
      computed.atk,
      mul,
      isCrit,
      critDmg,
      enemyDef,
      computed.armorPen,
      bonusDmgMult,
    )
    const dmg = this.devCheats.oneHitKill ? Math.max(99999, e.hp + 100) : baseDmg
    e.hp -= dmg
    this.applyPoiseDamage(e, poiseDmg * (isCrit ? 1.25 : 1.0))

    // Weapon Oil buff proc
    if ((this.state.oilBuffTime ?? 0) > 0 && this.state.oilBuffType && !e.dead) {
      if (this.state.oilBuffType === 'flame') {
        applyStatusToEnemy(e, 'burn', 3.0, { dps: computed.atk * 0.25 })
      } else if (this.state.oilBuffType === 'bleed') {
        applyStatusToEnemy(e, 'bleed', 3.5, { dps: computed.atk * 0.25 })
      } else if (this.state.oilBuffType === 'frost') {
        applyStatusToEnemy(e, 'slow', 2.5, { magnitude: 0.4 })
      }
    }

    // Barbarian Rage gain on hit
    if (this.state.classId === 'barbarian') {
      this.state.resource = Math.min(this.state.maxResource, this.state.resource + 6)
    }

    // Life Leech
    if (computed.lifeLeech > 0 && dmg > 0) {
      const heal = Math.max(1, Math.round(dmg * computed.lifeLeech))
      this.state.hp = Math.min(this.state.maxHp, this.state.hp + heal)
    }

    // Elder Wyvern Soul Card burn proc
    const hasWyvernCard = Object.values(this.state.equipment).some((it) =>
      it?.socketedCards?.includes('card_elder_wyvern'),
    )
    if (hasWyvernCard && !e.dead) {
      applyStatusToEnemy(e, 'burn', 3.0, { dps: computed.atk * 0.28 })
    }

    // Mythic Passive #3: Crits have 20% chance to trigger Armor Break (-25% DEF, 4s)
    if (isCrit && !e.dead && this.hasMythicPassive('armor break') && Math.random() < 0.2) {
      applyStatusToEnemy(e, 'armor_break', 4.0)
      this.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'armor_break')
    }

    // Mythic Passive #4 (Every 5th hit) & Dragonforged 4pc (15% on hit): Dragon Flame Wave
    if (mul >= 0.8) {
      this.mythicHitCounter += 1
      const triggerMythicWave = this.hasMythicPassive('5th hit') && this.mythicHitCounter % 5 === 0
      const triggerSetWave = this.hasSet4pc('dragonforged_sovereign') && Math.random() < 0.15
      if (triggerMythicWave || triggerSetWave) {
        const px = this.playerGroup.position.x
        const pz = this.playerGroup.position.z
        const dx = e.x - px
        const dz = e.z - pz
        const dlen = Math.hypot(dx, dz) || 1
        this.fireDragonFlameWave(px, pz, dx / dlen, dz / dlen)
      }
    }

    this.flashEnemyMesh(e)
    if (isCrit) {
      this.triggerCamShake(0.14)
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.032)
      this.combatVfx.spawnShockwave(e.x, e.z, 0xfbbf24, Math.max(1.8, e.r * 1.4), 0.26)
    }
    this.vfxManager.spawnHitImpact(
      new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 1.25, e.z),
      { crit: isCrit, heavy: mul >= 1.35, color: isCrit ? 0xfbbf24 : 0xef4444 },
    )
    this.spawnFloatingText(
      e.x,
      e.type === 'wyvern' ? 4.2 : 2.3,
      e.z,
      isCrit ? `💥 ${dmg}!` : `${dmg}`,
      isCrit ? 'text-amber-300 text-sm font-bold' : 'text-white',
    )
    this.audio.play(isCrit ? 'crit' : 'hit')

    const bar = e.mesh.getObjectByName('hpFill')
    if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)

    // Poise-aware hit reaction: bosses & heavy golems cannot be stunlocked out of attacks
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    const canFlinch = e.hp > 0 && e.aiState !== 'windup' && Math.random() > e.poise
    if (eAnim && canFlinch) {
      eAnim.play('hit', { force: true, loop: false, lock: 0.22 })
    }

    // Light melee knockback scaled by (1 - poise) so skirmishers don't clip into player
    if (isMelee && e.hp > 0 && e.poise < 0.95) {
      const kx = e.x - this.playerGroup.position.x
      const kz = e.z - this.playerGroup.position.z
      const klen = Math.hypot(kx, kz) || 1
      const kbStrength = (isCrit ? 8.5 : 5.5) * (1 - e.poise)
      e.kbX += (kx / klen) * kbStrength
      e.kbZ += (kz / klen) * kbStrength
    }

    if (e.hp <= 0) {
      this.handleEnemyKill(e)
      return
    }

    // Multi-phase Boss transitions (Elder Wyvern 65% & 30% HP)
    checkBossPhaseTransitions(e, this.createBossControllerContext())

    // Hit pulls aggro (unless enemy is actively evading past its leash) + alerts nearby pack
    const homeDist = Math.hypot(e.x - e.homeX, e.z - e.homeZ)
    const inSafe = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z).id === 0
    if (!inSafe) {
      if (e.aiState === 'patrol' || (e.aiState === 'return' && homeDist < e.leash * 0.85)) {
        e.aiState = 'chase'
      }
      this.alertNearbyAllies(e, 9.5)
    }
    if (e.role === 'boss') {
      this.state.bossActive = e
      this.emit()
    }
  }

  private meleeStrike(profile?: ReturnType<GameEngine['getWeaponCombatProfile']>): void {
    const combat = profile || this.getWeaponCombatProfile()
    const w = this.state.equipment.weapon || this.state.equipped
    const slashColor =
      w?.rarity === 'mythic'
        ? 0xf59e0b
        : w?.rarity === 'epic'
          ? 0x38bdf8
          : w?.emissiveColor || w?.visualColor || 0xe2e8f0

    // 3-Hit Combo Chain: Step 0 (0.95x), Step 1 (1.08x +15% arc, flipped), Step 2 Finisher (1.45x +25% reach, 2.5x Poise, hit-stop)
    const step = this.comboStep
    const stepDmgMul = step === 2 ? 1.45 : step === 1 ? 1.08 : 0.95
    const stepReach = step === 2 ? combat.range * 1.25 : combat.range
    const stepArc = step === 1 ? combat.arcAngle * 1.15 : step === 2 ? combat.arcAngle * 1.2 : combat.arcAngle
    const wModel = this.getEquippedWeaponModel()
    const basePoise = wModel === 'axe' ? 24 : wModel === 'blade' && combat.attack !== 'melee_stab' ? 18 : 12
    const stepPoise = step === 2 ? basePoise * 2.5 : basePoise

    this.comboStep = ((step + 1) % 3) as 0 | 1 | 2
    this.state.comboStep = this.comboStep
    this.comboResetTimer = 1.1

    this.setPlayerAnim(combat.attack, { force: true, loop: false, lock: combat.attackLock })
    this.audio.play(step === 2 ? 'crit' : 'swing')
    const slashStyle =
      step === 2
        ? 'finisher'
        : wModel === 'axe'
          ? 'axe'
          : combat.attack === 'melee_stab'
            ? 'dagger'
            : 'sword'
    this.vfxManager.spawnSlashArc(
      new THREE.Vector3(
        this.playerGroup.position.x,
        this.playerGroup.position.y + 1.15,
        this.playerGroup.position.z,
      ),
      {
        style: slashStyle,
        radius: stepReach,
        arcAngle: stepArc,
        yaw: this.playerGroup.rotation.y,
        flip: step === 1,
        color: step === 2 ? 0xfbbf24 : slashColor,
      },
    )

    const targets = this.enemiesInMeleeArc(stepReach, combat.minDot, combat.maxTargets)
    if (step === 2 && targets.length > 0) {
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.045)
      this.triggerCamShake(0.2)
    }
    for (const e of targets) {
      this.applyHitToEnemy(e, combat.dmgMul * stepDmgMul, true, false, stepPoise)
    }

    // Melee weapons can also chop trees / mine ore & rune nodes within reach
    const nodeReach = combat.range + 0.95
    for (const n of this.resourceNodes) {
      if (!n.alive) continue
      const d = Math.hypot(this.playerGroup.position.x - n.x, this.playerGroup.position.z - n.z)
      if (d > nodeReach) continue
      if (d > 1.55 && this.facingDotToward(n.x, n.z) < combat.minDot) continue
      n.hp -= Math.round(getPlayerAtk(this.state) * combat.dmgMul)
      this.spawnParticles(n.x, 1.0, n.z, n.kind === 'mythril' ? 0x38bdf8 : 0xd6d3d1, 5)
      this.audio.play('hit')
      if (n.hp <= 0) this.handleNodeHarvest(n)
      break
    }
  }

  private spawnWeaponProjectiles(
    pStyle: ProjectileStyle,
    w: ItemInstance,
    maxRange: number,
    dmgMul: number,
  ): void {
    const dx = this.aimPoint.x - this.playerGroup.position.x
    const dz = this.aimPoint.z - this.playerGroup.position.z
    const baseAngle = Math.atan2(dx, dz)
    const count = w.multishot || 1
    const spread = count > 1 ? 0.16 : 0
    const color =
      w.rarity === 'mythic'
        ? 0xf59e0b
        : w.rarity === 'epic'
          ? 0x38bdf8
          : w.emissiveColor || pStyle.color || 0xfef08a

    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (i - (count - 1) / 2) * spread
      let proj: THREE.Mesh
      if (pStyle.shape === 'orb') {
        proj = new THREE.Mesh(
          new THREE.SphereGeometry(0.24 * (pStyle.size || 1), 8, 8),
          new THREE.MeshBasicMaterial({ color }),
        )
      } else {
        proj = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 1.25, 5),
          new THREE.MeshBasicMaterial({ color }),
        )
        proj.rotation.x = Math.PI / 2
        proj.rotation.z = -ang
      }
      const sx = this.playerGroup.position.x + Math.sin(ang) * 0.9
      const sz = this.playerGroup.position.z + Math.cos(ang) * 0.9
      const sy = getWalkableHeight(sx, sz) + 1.28
      proj.position.set(sx, sy, sz)
      this.scene.add(proj)
      if (i === 0) {
        this.vfxManager.spawnMuzzleFlash(
          new THREE.Vector3(sx, sy, sz),
          new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)),
          color,
        )
      }
      const spd = pStyle.speed || 34
      const perProjMul = dmgMul * getMultishotPerProjectileMul(count)
      this.projectiles.push({
        mesh: proj,
        vx: Math.sin(ang) * spd,
        vz: Math.cos(ang) * spd,
        life: Math.max(0.25, maxRange / spd),
        ax: Math.sin(ang),
        az: Math.cos(ang),
        owner: 'player',
        dmg: perProjMul,
        radius: pStyle.shape === 'orb' ? 0.52 : 0.45,
        color,
        poiseDmg: 10,
      })
    }
    this.audio.play('shoot')
  }

  private fireArrow(profile?: ReturnType<GameEngine['getWeaponCombatProfile']>): void {
    const combat = profile || this.getWeaponCombatProfile()

    // Blade / dagger / axe / fists: always swing in melee — never spawn projectiles
    if (combat.mode === 'melee') {
      this.meleeStrike(combat)
      return
    }

    // Bow / staff only
    const weaponModel = this.getEquippedWeaponModel()
    const w = this.state.equipment.weapon || this.state.equipped
    const pStyle = this.getProjectileStyleForWeapon(weaponModel)
    this.setPlayerAnim(combat.attack, { force: true, loop: false, lock: combat.attackLock })
    this.spawnWeaponProjectiles(pStyle, w, combat.range, combat.dmgMul)
  }

  private gainXp(amount: number): void {
    const mult = this.state.restBuffTime > 0 ? 1.15 : 1
    this.state.xp += Math.round(amount * mult)
    while (this.state.xp >= this.state.xpNext) {
      this.state.xp -= this.state.xpNext
      if (this.state.level < MAX_PLAYER_LEVEL) {
        this.state.level += 1
        this.state.xpNext = calcXpNext(this.state.level)
        this.state.statPts += 2
        if (this.state.level === 5) {
          this.pushFeed('🔓 Lv.5 ปลดล็อกสกิล [E] และ Class Passive!', 'text-amber-300 font-bold')
        } else if (this.state.level === 10) {
          this.pushFeed('🔓 Lv.10 ปลดล็อกท่าไม้ตาย [R] และประตู Abyssal Rift!', 'text-purple-300 font-bold')
        } else if (this.state.level === 20) {
          this.pushFeed('⭐ Lv.20 Skill Rank 2! สกิลแรงขึ้น +15%, คูลดาวน์ลดลง -10%', 'text-amber-300 font-bold')
        } else if (this.state.level === 35) {
          this.pushFeed('⭐ Lv.35 Skill Rank 3! สกิลแรงขึ้น +30%, คูลดาวน์ลดลง -18%, โบนัส Poise DMG!', 'text-amber-300 font-bold')
        }
      } else {
        this.state.masteryLevel += 1
        this.state.xpNext = calcXpNext(MAX_PLAYER_LEVEL + this.state.masteryLevel)
        this.state.statPts += 1
        if (this.state.masteryLevel % 5 === 0) {
          this.state.masteryPerkPoints = (this.state.masteryPerkPoints ?? 0) + 1
          this.pushFeed(
            `🏆 Mastery Lv.${this.state.masteryLevel}! รับ +1 Mastery Perk Point (เลือกได้ในหน้าต่าง Inventory)`,
            'text-amber-300 font-bold',
          )
        }
      }
      this.state.maxHp = getPlayerMaxHp(this.state)
      this.state.hp = this.state.maxHp
      this.audio.play('levelup')
      this.combatVfx.spawnPillar(this.playerGroup.position.x, this.playerGroup.position.z, 0xffd624, 1.8, 1.0)
      this.combatVfx.spawnShockwave(this.playerGroup.position.x, this.playerGroup.position.z, 0xffd624, 4.5, 0.55)
      this.spawnParticles(
        this.playerGroup.position.x,
        1.5,
        this.playerGroup.position.z,
        0xfbbf24,
        16,
      )
      this.pushFeed(
        this.state.masteryLevel > 0
          ? `🌟 MASTERY LV.${this.state.masteryLevel}! (+1% Magic Find, +1 Stat Point)`
          : `🎉 LEVEL UP! ขึ้นเลเวล ${this.state.level} (+18 Max HP, +2 Stat Points)`,
        'text-amber-300 font-bold',
      )
    }
    this.emit()
  }

  private advanceQuest(key: keyof QuestCounts, amount = 1): void {
    this.state.questCounts[key] = (this.state.questCounts[key] || 0) + amount
    this.emit()
  }

  private tryDropLootFromEnemy(e: EnemyEntity, goldMult = 1): void {
    // 1) Physical Gold Coin burst (all enemies pop coins onto the ground!)
    const totalGold = Math.round(e.gold * goldMult)
    const coinCount =
      e.type === 'wyvern' ? 6 : e.type === 'chieftain' || e.type === 'stone_golem' ? 3 : 2
    const perCoin = Math.max(1, Math.round(totalGold / coinCount))
    for (let i = 0; i < coinCount; i++) {
      this.spawnWorldDrop({
        kind: 'gold',
        x: e.x,
        z: e.z,
        amount: i === coinCount - 1 ? Math.max(1, totalGold - perCoin * (coinCount - 1)) : perCoin,
        spread: e.type === 'wyvern' ? 6.5 : 3.2,
      })
    }

    // 2) Health Orbs — keeps combat flow smooth without constant trips back to town
    const hpRatio = this.state.hp / Math.max(1, this.state.maxHp)
    if (e.type === 'wyvern') {
      for (let i = 0; i < 2; i++) {
        this.spawnWorldDrop({
          kind: 'hp_orb',
          x: e.x,
          z: e.z,
          amount: Math.round(this.state.maxHp * 0.35),
          spread: 5.5,
        })
      }
    } else {
      const orbChance =
        e.type === 'chieftain' || e.type === 'stone_golem'
          ? hpRatio < 0.85
            ? 0.85
            : 0.45
          : hpRatio < 0.7
            ? 0.42
            : 0.22
      if (Math.random() < orbChance) {
        this.spawnWorldDrop({
          kind: 'hp_orb',
          x: e.x,
          z: e.z,
          amount: Math.round(this.state.maxHp * 0.2),
          spread: 3.0,
        })
      }
    }

    // 3) Class-inclusive tiered equipment & item drops with LUK scaling (delegated to LootController)
    const computed = computePlayerStats(this.state)
    const lukBonus = Math.max(0, this.state.stats.luk - 1) * 0.005 + computed.magicFind * 0.15
    const table = resolveEnemyLootTable(e)
    const baseChance =
      e.type === 'wyvern'
        ? 1.0
        : e.role === 'boss'
          ? 0.85
          : e.isElite
            ? 0.9
            : e.type === 'chieftain'
              ? 0.45
              : e.type === 'stone_golem'
                ? 0.38
                : e.type === 'moss_golem'
                  ? 0.32
                  : 0.24

    // Disciplined Wyvern drops: 1-2 Rare/Epic + 18% Mythic chance (no guaranteed double Mythic)
    const rolls = e.type === 'wyvern' ? 2 : e.isElite ? 2 : 1
    for (let r = 0; r < rolls; r++) {
      if (Math.random() >= Math.min(0.95, baseChance + lukBonus) && e.type !== 'wyvern') continue
      const rareChance =
        e.type === 'wyvern'
          ? Math.min(0.35, 0.18 + computed.magicFind * 0.1)
          : Math.min(0.4, 0.18 + lukBonus)
      const pickList = Math.random() < rareChance ? table.rare : table.common
      const tplId = pickSmartLootTemplateId(pickList, this.state.classId)
      const inst = this.rollFarmedItem(tplId, table.tier)
      if (!inst) continue
      if (e.type === 'void_wraith' && inst.matKey === 'astralOre') {
        inst.unextractedZone5 = true
      }
      this.spawnWorldDrop({
        kind: 'item',
        x: e.x,
        z: e.z,
        item: inst,
        spread: e.type === 'wyvern' ? 6.0 : 3.4,
      })
    }

    // Monster Soul Card drop roll (keeps low-level zones economically valuable forever)
    const cardId = rollMonsterCardDrop(
      e.type,
      computed.magicFind,
      this.state.activeRift?.tier ?? 0,
      () => this.adapters.rng.nextFloat(),
    )
    if (cardId) {
      const cardInst = createItemInstance(cardId, { tradable: true, origin: 'farm' })
      if (cardInst) {
        applyIconUrlToItem(cardInst)
        this.spawnWorldDrop({ kind: 'item', x: e.x, z: e.z, item: cardInst, spread: 3.5 })
        this.audio.play('levelup')
        this.pushFeed(`🃏 JACKPOT! ดรอปการ์ดวิญญาณหายาก: ${cardInst.name}!`, 'text-amber-300 font-bold')
      }
    }

    // Elite, Boss milestone & Rift kill progress
    if (e.isElite) {
      this.state.mats.arcaneDust += 4
    }
    if (e.role === 'boss' && !this.state.defeatedBosses.includes(e.type)) {
      this.state.defeatedBosses.push(e.type)
    }
    if (e.isRift && this.state.activeRift && !this.state.activeRift.completed) {
      const rift = this.state.activeRift
      // Volatile Dead mutator: mobs explode on death after 0.9s red telegraph ring
      if (rift.mutators.some((m) => m.includes('Volatile Dead'))) {
        this.spawnGroundRingAoe({
          x: e.x,
          z: e.z,
          r: 3.4,
          timer: 0.9,
          dmg: Math.round(e.dmg * 1.1),
          color: 0xef4444,
          fxColor: 0xf97316,
          hitLabel: 'Volatile Dead!',
          sourceId: e.id,
        })
      }
      if (!rift.guardianSpawned) {
        rift.kills += e.isElite ? 2 : 1
        if (rift.kills >= rift.targetKills) {
          rift.guardianSpawned = true
          // Clear remaining Rift trash before Guardian arrives
          for (let i = this.enemies.length - 1; i >= 0; i--) {
            if (this.enemies[i].isRift && this.enemies[i].id !== e.id) {
              this.scene.remove(this.enemies[i].mesh)
              this.enemies.splice(i, 1)
            }
          }
          const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
          const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
          const guardianTypes: EnemyType[] = ['colossus', 'frostpeak_sovereign', 'abyssal_stalker']
          const gType = guardianTypes[(rift.tier - 1) % guardianTypes.length]
          const mults = getRiftEnemyMultipliers(rift.tier, rift.mutators, rift.juiced, rift.pushedDeeper)
          const guardian = this.spawnEnemy(gType, cx, cz - 8, cx, cz, true)
          guardian.isRift = true
          guardian.maxHp = Math.round(guardian.maxHp * mults.hpMult * 0.9)
          guardian.hp = guardian.maxHp
          guardian.dmg = Math.round(guardian.dmg * mults.dmgMult)
          guardian.name = `RIFT GUARDIAN (T${rift.tier})`
          this.state.bossActive = guardian
          this.triggerCamShake(0.45)
          this.audio.play('boss')
          this.pushFeed(
            `RIFT GUARDIAN ปรากฏตัวแล้ว! ปราบเพื่อรับน้ำพุไอเทม Abyssal Rift Tier ${rift.tier}`,
            'text-purple-300 font-bold',
          )
        }
      } else if (rift.guardianSpawned && e.role === 'boss') {
        rift.completed = true
        rift.portalsSpawned = true
        const clearSec = Math.round(rift.maxTime - rift.timeLeft)
        const mults = getRiftEnemyMultipliers(rift.tier, rift.mutators, rift.juiced, rift.pushedDeeper)
        this.state.riftBestTier = Math.max(this.state.riftBestTier, rift.tier)
        const bonusGold = Math.round((180 + rift.tier * 65) * mults.goldMult)
        const bonusDust = Math.round((12 + rift.tier * 4) * mults.dustMult)
        const bonusShards = Math.round((2 + Math.floor(rift.tier / 2)) * mults.dustMult)
        const bonusXp = Math.round((450 + rift.tier * 140) * (rift.pushedDeeper ? 1.5 : 1))
        this.gainXp(bonusXp)
        rift.unbankedGold = (rift.unbankedGold ?? 0) + bonusGold
        rift.unbankedDust = (rift.unbankedDust ?? 0) + bonusDust
        rift.unbankedShards = (rift.unbankedShards ?? 0) + bonusShards
        // Rift-exclusive drop roll: Dragonward Scroll or Rift Soul Card
        if (Math.random() < (rift.juiced ? 0.55 : 0.35)) {
          this.state.mats.dragonwardScroll = (this.state.mats.dragonwardScroll ?? 0) + 1
          this.pushFeed('Rift Exclusive! รับ Dragonward Scroll +1', 'text-amber-300 font-bold')
        }
        const riftGearPool = ['wpn_sunforged_blade', 'wpn_dragon_bow', 'wpn_void_fang', 'wpn_inferno_cleaver', 'wpn_celestial_staff', 'body_dragonscale', 'head_wyvern_crest']
        const pick = riftGearPool[Math.floor(Math.random() * riftGearPool.length)]
        const dropItem = this.rollFarmedItem(pick, Math.min(4, 2 + Math.floor(rift.tier / 3)))
        if (dropItem) {
          rift.unbankedItems = [...(rift.unbankedItems ?? []), dropItem]
        }
        // Spawn Blue & Red portal swirls at arena center
        const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
        const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
        const ay = getWalkableHeight(cx, cz) + 0.5
        this.vfxManager.spawnPortalSwirl(new THREE.Vector3(cx - 4, ay, cz), 0x38bdf8)
        this.vfxManager.spawnPortalSwirl(new THREE.Vector3(cx + 4, ay, cz), 0xef4444)
        this.audio.play('levelup')
        recordQuestEvent(this.state, { kind: 'clear_rift', amount: 1 })
        if (this.state.walletAddress) {
          void this.adapters.leaderboard.submitRiftClear({
            walletAddress: this.state.walletAddress,
            playerName: this.state.playerName,
            classId: this.state.classId,
            highestTier: rift.tier,
            bestClearSec: clearSec,
            updatedAt: Date.now(),
          })
        }
        this.pushFeed(
          `เคลียร์ Rift T${rift.tier} ใน ${clearSec}s! เลือก Blue Portal (เก็บของปลอดภัย) หรือ Red Portal (Push Deeper T${rift.tier + 1} 2×)!`,
          'text-amber-300 font-bold',
        )
      }
    }
  }

  private handleEnemyKill(e: EnemyEntity): void {
    if (e.dead) return
    const wasBurning = hasEnemyStatus(e, 'burn')
    e.dead = true
    this.clearEnemyPendingAttack(e)
    this.restoreEnemyFlash(e)
    this.enemyFlashTimers.delete(e.id)

    // Mythic Passive #1: Burning enemies explode on death for 40% ATK AoE
    if (wasBurning && this.hasMythicPassive('explode on death')) {
      this.vfxManager.spawnFireballExplosion(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z) + 0.5, e.z), 3.6)
      for (const other of this.enemies) {
        if (other.dead || other.id === e.id) continue
        if (Math.hypot(other.x - e.x, other.z - e.z) <= 3.6 + other.r) {
          this.applyHitToEnemy(other, 0.4, false, false, 8)
        }
      }
    }

    // Shadowstalker 4pc: Kills reset Dash cooldown
    if (this.hasSet4pc('shadowstalker')) {
      this.state.dashCd = 0
    }

    // Cancel any unfinished AoE telegraphs belonging to the slain enemy
    for (let i = this.aoeWarnings.length - 1; i >= 0; i--) {
      if (this.aoeWarnings[i].sourceId === e.id) {
        this.disposeObject3D(this.aoeWarnings[i].mesh)
        this.aoeWarnings.splice(i, 1)
      }
    }

    // Kill Streak Momentum (+8% XP & Gold per streak, up to +40% at x5+)
    this.killStreak = this.killStreakTimer > 0 ? this.killStreak + 1 : 1
    this.killStreakTimer = 7.5
    const streakBonus = Math.min(0.4, Math.max(0, this.killStreak - 1) * 0.08)
    const xpGain = Math.round(e.xp * (1 + streakBonus))

    this.spawnParticles(e.x, 1.2, e.z, 0xef4444, e.type === 'wyvern' ? 32 : 14)
    if (e.type === 'wyvern') this.triggerCamShake(0.65)
    else if (e.role === 'bruiser') this.triggerCamShake(0.22)

    this.gainXp(xpGain)
    const streakTag = this.killStreak >= 2 ? `  🔥×${this.killStreak}` : ''
    this.spawnFloatingText(
      e.x,
      e.type === 'wyvern' ? 4.2 : 2.3,
      e.z,
      `+${xpGain} XP${streakTag}`,
      this.killStreak >= 3 ? 'text-amber-300 font-bold' : 'text-amber-200',
    )
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    if (eAnim) eAnim.play('death', { force: true, loop: false, lock: 1.0 })

    if (this.state.bossActive?.id === e.id) {
      this.state.bossActive = null
    }
    if (e.type === 'goblin' || e.type === 'chieftain') {
      this.advanceQuest('goblinKills', 1)
      const woodGain = e.type === 'chieftain' ? 2 : 1
      this.state.mats.wood += woodGain
      if (e.type === 'chieftain') {
        this.state.mats.iron += 1
        this.pushFeed(
          `⚔️ ปราบ Goblin Chieftain! ได้ +${woodGain} Wood, +1 Iron — เดินเก็บของดรอปบนพื้นได้เลย!`,
          'text-emerald-300',
        )
      }
    } else if (e.type === 'moss_golem') {
      this.state.mats.rune += 1
      this.advanceQuest('runesMined', 1)
      this.pushFeed('🔮 โกเล็มมอสดรอป Runestone +1 (🔒 Soulbound ใช้คราฟต์)', 'text-cyan-300')
    } else if (e.type === 'stone_golem') {
      this.state.mats.iron += 2
      if (Math.random() < 0.35 + Math.max(0, this.state.stats.luk - 1) * 0.008) {
        this.state.mats.mythril += 1
        this.advanceQuest('mythrilMined', 1)
        this.pushFeed(
          '💎 โชคดี! Ironcrag Golem ดรอป Mythril Ore +1 — ขายในตลาด KUB [B] ได้เลย!',
          'text-sky-300 font-bold',
        )
      }
    } else if (e.type === 'wyvern') {
      this.state.bossActive = null
      this.state.mats.core += 1
      this.advanceQuest('bossKills', 1)
      this.audio.play('levelup')
      this.pushFeed(
        '🔥 โค่น Elder Wyvern! รับ Dragonheart Core (MYTHIC) + น้ำพุไอเทม Mythic บนพื้น!',
        'text-amber-300 font-bold',
      )
    }

    const killZone = getZoneAt(e.x, e.z).id
    recordQuestEvent(this.state, {
      kind: 'kill_zone_mobs',
      zoneId: killZone,
      amount: 1,
      isElite: e.isElite,
      isBoss: e.role === 'boss',
    })
    recordQuestEvent(this.state, {
      kind: 'kill_enemy',
      targetKey: e.type,
      zoneId: killZone,
      amount: 1,
      isElite: e.isElite,
      isBoss: e.role === 'boss',
    })
    const qsNow = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
    if (qsNow.activeContract && !qsNow.activeContract.completed && qsNow.activeContract.enemyIds.includes(e.id)) {
      qsNow.activeContract.slainTargets += 1
      if (qsNow.activeContract.slainTargets >= qsNow.activeContract.totalTargets) {
        qsNow.activeContract.completed = true
        qsNow.lastBanner = {
          id: `hc_done_${Date.now()}`,
          badge: 'HUNT CONTRACT COMPLETE',
          title: qsNow.activeContract.title,
          subtitle: 'กดรับรางวัลที่ Quest Tracker ด้านขวา หรือ [J]',
          tone: 'purple',
        }
        this.audio.play('levelup')
        this.pushFeed(`ปราบเป้าหมาย Hunt Contract ครบแล้ว! กดรับรางวัลได้เลย`, 'text-purple-300 font-bold')
      }
    }

    this.tryDropLootFromEnemy(e, 1 + streakBonus)
    this.persistWalletProfile()
    e.despawnIn = 0.9

    if (e.type !== 'wyvern' && !e.isEvent) {
      this.scheduleTimeout(() => {
        // Per-chunk active cap instead of legacy global alive < 18 cap
        const targetChunk = worldToChunk(e.homeX, e.homeZ)
        const sameChunkAlive = this.enemies.filter((x) => {
          if (x.dead) return false
          const c = worldToChunk(x.homeX, x.homeZ)
          return c.cx === targetChunk.cx && c.cz === targetChunk.cz
        }).length
        if (sameChunkAlive < 10) {
          this.spawnEnemy(
            e.type,
            e.homeX + (Math.random() - 0.5) * 4,
            e.homeZ + (Math.random() - 0.5) * 4,
            e.homeX,
            e.homeZ,
          )
        }
      }, 12000)
    }
    this.emit()
  }

  private handleNodeHarvest(n: ResourceNode): void {
    n.alive = false
    n.mesh.visible = false
    n.respawn = n.isEvent ? 999 : 16
    this.spawnParticles(
      n.x,
      1.0,
      n.z,
      n.kind === 'mythril' ? 0x38bdf8 : n.kind === 'rune' ? 0x22d3ee : 0xa16207,
      12,
    )
    this.audio.play('loot')

    if (n.kind === 'wood') {
      this.state.mats.wood += 2
      this.gainXp(16)
      this.spawnFloatingText(n.x, 1.8, n.z, '+2 🪵 Wood', 'text-emerald-300')
    } else if (n.kind === 'iron') {
      this.state.mats.iron += 2
      this.gainXp(24)
      this.spawnFloatingText(n.x, 1.8, n.z, '+2 🪨 Iron', 'text-stone-200')
    } else if (n.kind === 'rune') {
      this.state.mats.rune += 1
      this.gainXp(30)
      this.advanceQuest('runesMined', 1)
      recordQuestEvent(this.state, { kind: 'harvest_mat', targetKey: 'rune', zoneId: 3, amount: 1 })
      this.spawnFloatingText(n.x, 1.8, n.z, '+1 🔮 Runestone', 'text-cyan-300')
    } else if (n.kind === 'mythril') {
      this.state.mats.mythril += 1
      this.gainXp(45)
      this.advanceQuest('mythrilMined', 1)
      recordQuestEvent(this.state, { kind: 'harvest_mat', targetKey: 'mythril', zoneId: 5, amount: 1 })
      this.spawnFloatingText(n.x, 2.0, n.z, '+1 💎 Mythril', 'text-sky-300')
      this.pushFeed(
        '💎 ขุดได้ Mythril Ore — เอาไปคราฟต์หรือตั้งขายในตลาด KUB [B] ได้เลย!',
        'text-sky-300',
      )
    } else if (n.kind === 'astralOre') {
      // Zone 8 Extraction Integrity: NEVER credit permanent mats.astralOre until extracted at a Shrine
      const oreItem = createItemInstance('mat_astral_ore', {
        tradable: true,
        origin: 'farm',
        unextractedZone5: true,
      })
      if (oreItem) {
        applyIconUrlToItem(oreItem)
        this.addItemToPlayerPack(oreItem)
      }
      this.gainXp(95)
      this.spawnFloatingText(n.x, 2.1, n.z, '+1 Astral Ore (Unextracted)', 'text-purple-300 font-bold')
      this.pushFeed(
        'ขุดได้ Astral Ore! เดินไปที่ Extraction Shrine เพื่อเก็บเข้าคลังอย่างปลอดภัย (ห้ามใช้ [H] วาร์ป)',
        'text-purple-300 font-semibold',
      )
    } else if (n.kind === 'herb') {
      this.state.mats.herb = (this.state.mats.herb ?? 0) + 2
      this.gainXp(18)
      this.spawnFloatingText(n.x, 1.8, n.z, '+2 Wild Herb', 'text-emerald-300')
    } else if (n.kind === 'coral') {
      this.state.mats.coral = (this.state.mats.coral ?? 0) + 2
      this.gainXp(26)
      this.spawnFloatingText(n.x, 1.8, n.z, '+2 Sea Coral', 'text-rose-300')
    } else if (n.kind === 'sunstone') {
      this.state.mats.sunstone = (this.state.mats.sunstone ?? 0) + 1
      this.gainXp(38)
      this.spawnFloatingText(n.x, 1.9, n.z, '+1 Sunstone', 'text-amber-300')
    } else if (n.kind === 'frostcrystal') {
      this.state.mats.frostcrystal = (this.state.mats.frostcrystal ?? 0) + 1
      this.gainXp(55)
      this.spawnFloatingText(n.x, 2.0, n.z, '+1 Frostcrystal', 'text-sky-200')
    }
    this.persistWalletProfile()
    this.emit()
  }

  public trySummonBoss(): void {
    if (this.state.bossActive) {
      this.pushFeed('🔥 Elder Wyvern อยู่ในสนามแล้ว!', 'text-rose-300')
      return
    }
    if (this.state.mats.seal < 1) {
      this.pushFeed(
        '🔑 ต้องใช้ 1 Boss Seal! ไปคราฟต์ได้ที่โรงตีเหล็ก [C] หรือทำเควส #5',
        'text-amber-300',
      )
      return
    }
    this.state.mats.seal -= 1
    this.spawnEnemy('wyvern', CALDERA_CENTER.x, CALDERA_CENTER.z - 4, CALDERA_CENTER.x, CALDERA_CENTER.z)
    this.audio.play('boss')
    this.pushFeed(
      '🐉 WORLD BOSS: ELDER WYVERN ปรากฏตัว! หลบวงไฟด้วย SPACE!',
      'text-rose-300 font-bold',
    )
    this.emit()
  }

  private triggerMythrilMeteorEvent(): void {
    if (this.state.activeEvent) return
    // Open clearings on the 960x960 map (zero tree/river overlap)
    const spots = [
      { zoneId: 1, name: 'ป่ามรกตตะวันออก', x: 126, z: 126 },
      { zoneId: 3, name: 'โบราณสถานตะวันตก', x: -192, z: 119 },
      { zoneId: 5, name: 'เหมือง Ironcrag', x: 175, z: -130 },
    ]
    const spot = spots[Math.floor(Math.random() * spots.length)]
    const sy = getTerrainHeight(spot.x, spot.z)

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 2.4, 48, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      }),
    )
    beam.position.set(spot.x, sy + 24, spot.z)
    this.scene.add(beam)

    const nodes = [
      this.spawnResourceNode('mythril', spot.x - 2.2, spot.z + 1.5, true),
      this.spawnResourceNode('mythril', spot.x + 2.2, spot.z - 1.2, true),
    ]
    const chest = this.spawnTreasureChest(spot.x, spot.z, 110, true)
    this.spawnEnemy('chieftain', spot.x + 3.5, spot.z + 3, spot.x, spot.z, true)

    this.state.activeEvent = { ...spot, timeLeft: 90, beamMesh: beam, nodes, chest }
    this.lastEventSec = 90
    this.pushFeed(
      `☄️ World Event: อุกกาบาต Mythril ตกที่${spot.name}! เปิดแผนที่ [TAB] แล้วรีบวิ่งไปขุด!`,
      'text-sky-300 font-semibold',
    )
    this.audio.play('boss')
    this.emit()
  }

  private clearWorldEvent(): void {
    if (!this.state.activeEvent) return
    this.scene.remove(this.state.activeEvent.beamMesh)
    this.state.activeEvent.nodes.forEach((n) => {
      this.scene.remove(n.mesh)
      const idx = this.resourceNodes.indexOf(n)
      if (idx >= 0) this.resourceNodes.splice(idx, 1)
    })
    if (this.state.activeEvent.chest) {
      this.scene.remove(this.state.activeEvent.chest.mesh)
      const idx = this.treasureChests.indexOf(this.state.activeEvent.chest)
      if (idx >= 0) this.treasureChests.splice(idx, 1)
    }
    this.state.activeEvent = null
    this.state.eventTimer = 120
    this.lastEventSec = -1
    this.emit()
  }

  private damagePlayer(amount: number, knockback?: { fromX: number; fromZ: number; force: number }): void {
    if (this.devCheats.godMode || this.state.invuln > 0 || this.state.dying) return
    if (this.state.recallChannelTime > 0) {
      this.cancelRecallChannel('⚠️ การวาร์ปกลับบ้านถูกขัดจังหวะจากการโจมตี!')
    }
    this.combatIdleTimer = 0
    const def = getPlayerDef(this.state)
    let rawAmt = amount
    // Knight passive: equipping a shield reduces incoming damage by 15%
    if (this.state.classId === 'knight' && this.state.equipment.offhand?.offhandModel === 'shield') {
      rawAmt *= 0.85
    }
    let finalDmg = calcDefenseMitigation(rawAmt, def, 0)

    // Absorb Shield (e.g. Aegis Bulwark)
    if (this.state.shieldHp > 0 && this.state.shieldTime > 0) {
      const absorbed = Math.min(this.state.shieldHp, finalDmg)
      this.state.shieldHp -= absorbed
      finalDmg -= absorbed
    }

    // Barbarian builds Rage on taking damage
    if (this.state.classId === 'barbarian') {
      this.state.resource = Math.min(this.state.maxResource, this.state.resource + 10)
    }

    // Slight combat durability wear on equipped armor
    if (finalDmg > 0 && Math.random() < 0.25) {
      const body = this.state.equipment.body
      if (body && body.durability !== undefined && body.durability > 0) {
        body.durability = Math.max(0, body.durability - 1)
      }
    }

    this.state.hp = Math.max(0, this.state.hp - finalDmg)
    this.hurtInvulnTimer = 0.28
    this.state.invuln = Math.max(this.state.invuln, 0.28)
    // Knight passive (Lv.5+): Shield reflects Poise damage to nearby melee attackers
    if (this.state.classId === 'knight' && this.state.level >= 5 && this.state.equipment.offhand?.offhandModel === 'shield') {
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - this.playerGroup.position.x, e.z - this.playerGroup.position.z) <= e.range + 1.5) {
          this.applyPoiseDamage(e, 26)
          break
        }
      }
    }
    // Ironcrag Sentinel 4pc: Reflect 20% melee damage taken
    if (finalDmg > 0 && this.hasSet4pc('ironcrag_sentinel')) {
      const refl = Math.max(4, Math.round(finalDmg * 0.2))
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - this.playerGroup.position.x, e.z - this.playerGroup.position.z) <= e.range + 2.0) {
          e.hp -= refl
          this.spawnFloatingText(e.x, 2.0, e.z, `-${refl}`, 'text-amber-300 text-xs font-bold')
          if (e.hp <= 0) this.handleEnemyKill(e)
          break
        }
      }
    }
    this.audio.play('hurt')
    this.triggerCamShake(finalDmg >= 18 ? 0.38 : 0.18)
    this.setPlayerAnim('hit', { force: true, loop: false, lock: 0.25 })

    if (knockback && knockback.force > 0 && this.state.shieldTime <= 0) {
      const kbResist = computePlayerStats(this.state).kbResistPct ?? 0
      const effForce = knockback.force * Math.max(0.1, 1 - kbResist)
      const kx = this.playerGroup.position.x - knockback.fromX
      const kz = this.playerGroup.position.z - knockback.fromZ
      const klen = Math.hypot(kx, kz) || 1
      this.playerKbX += (kx / klen) * effForce
      this.playerKbZ += (kz / klen) * effForce
    }

    const vig = this.domRefs.hurtVignette
    if (vig) {
      vig.style.opacity = '1'
      this.scheduleTimeout(() => {
        if (this.domRefs.hurtVignette) this.domRefs.hurtVignette.style.opacity = '0'
      }, 160)
    }
    this.spawnFloatingText(
      this.playerGroup.position.x,
      2.3,
      this.playerGroup.position.z,
      finalDmg > 0 ? `-${finalDmg}` : '🛡️ BLOCK',
      finalDmg > 0 ? 'text-rose-400' : 'text-sky-300',
    )

    if (this.state.hp <= 0) {
      this.state.dying = true
      if (this.state.activeRift) {
        const lostLoot = this.state.activeRift.pushedDeeper
        this.clearRiftArenaVisuals()
        this.state.activeRift = null
        this.pushFeed(
          lostLoot
            ? 'พ่ายแพ้ขณะ Push Deeper! สูญเสียของรางวัลที่ยังไม่ได้ Extract ใน Rift ทั้งหมด'
            : 'พ่ายแพ้ใน Abyssal Rift — กลับสู่ Sunhaven Citadel',
          'text-rose-400 font-bold',
        )
      }
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      // Death Penalty: Zones 1-4 (-5% current-level XP, -10% durability, reset streak & food)
      const xpLost = Math.floor(this.state.xp * 0.05)
      this.state.xp = Math.max(0, this.state.xp - xpLost)
      this.killStreak = 0
      this.killStreakTimer = 0
      this.state.foodBuffTime = 0
      this.state.foodBuffType = null
      for (const it of Object.values(this.state.equipment)) {
        if (it && it.slot) {
          it.durability = Math.max(0, (it.durability ?? 100) - 10)
        }
      }

      // Zone 8 Extraction risk: drop ONLY unextracted bag items (equipped gear & NFTs 100% safe!)
      let droppedZ5 = 0
      if (curZone.id === 8) {
        const before = this.state.gridItems.length
        this.state.gridItems = this.state.gridItems.filter((it) => !it.unextractedZone5)
        droppedZ5 = before - this.state.gridItems.length
      }

      this.setPlayerAnim('death', { force: true, loop: false, lock: 1.35 })
      this.pushFeed(
        curZone.id === 8
          ? `💀 พ่ายแพ้ใน Obsidian Frontier! เสียไอเทมที่ยังไม่ Extract ${droppedZ5} ชิ้น (อุปกรณ์สวมใส่/NFT ปลอดภัย 100%)`
          : `💀 พ่ายแพ้! เสีย ${xpLost} XP (-5%), Durability -10% และบัฟอาหาร (อุปกรณ์สวมใส่ไม่หาย)`,
        'text-rose-300 font-bold',
      )
      this.persistWalletProfile()
      this.scheduleTimeout(() => {
        this.state.hp = this.state.maxHp
        this.state.dying = false
        this.state.invuln = 1.5
        this.playerKbX = 0
        this.playerKbZ = 0
        this.playerGroup.position.set(HUB_SPAWN.x, 0, HUB_SPAWN.z)
        this.playerGroup.rotation.y = Math.PI
        this.snapCamFollow()
        this.setPlayerAnim(this.getWeaponCombatProfile().idle, { force: true })
        this.emit()
      }, 1300)
    }
    this.emit()
  }

  // =========================================================================
  // INPUT & WINDOW EVENTS
  // =========================================================================

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null
    const tag = target?.tagName || ''
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape') this.closeModal()
      return
    }
    const k = e.key.toLowerCase()
    this.keys[k] = true
    if (!this.state.started) return
    if (k === 'escape') {
      if (this.activeModal) this.closeModal()
    } else if (IS_DEV_CHEATS_ENABLED && (k === '`' || k === 'f9')) {
      e.preventDefault()
      this.openModal(this.activeModal === 'dev' ? null : 'dev')
    } else if (k === ' ') {
      if (!this.activeModal) {
        e.preventDefault()
        this.triggerDash()
      }
    } else if (k === '1') {
      if (!this.activeModal) this.useHotbarSlot(1)
    } else if (k === '2') {
      if (!this.activeModal) this.useHotbarSlot(2)
    } else if (k === '3') {
      if (!this.activeModal) this.useHotbarSlot(3)
    } else if (k === 'r') {
      if (!this.activeModal) this.castSkill(2)
    } else if (k === 'e') {
      if (!this.activeModal) {
        const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
        const nearestPoi = this.worldLabels.find((l) => {
          if (!l.onInteract) return false
          const ip = l.interactPos ?? l.pos
          return (
            Math.hypot(this.playerGroup.position.x - ip.x, this.playerGroup.position.z - ip.z) <=
            l.radius
          )
        })
        if (nearestPoi || (curZone.id === 0 && !this.devCheats.skillsInTown)) this.tryInteractNearestPoi()
        else this.castSkill(1)
      }
    } else if (k === 'c') {
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      if (this.activeModal === 'forge') {
        this.openModal(null)
      } else if (curZone.id === 0) {
        this.openModal('forge')
      } else {
        this.pushFeed('🔨 ต้องกลับไปที่โรงตีเหล็กในเมือง Sunhaven Citadel [H] เพื่อตีเหล็ก!', 'text-amber-300')
      }
    } else if (k === 'i') {
      this.openModal(this.activeModal === 'inventory' ? null : 'inventory')
    } else if (k === 'j') {
      this.openModal(this.activeModal === 'quests' ? null : 'quests')
    } else if (k === 'b') {
      this.openModal(this.activeModal === 'market' ? null : 'market')
    } else if (k === 'q') {
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      if (!this.activeModal && (curZone.id !== 0 || this.devCheats.skillsInTown)) {
        this.castSkill(0)
      } else {
        this.openModal(this.activeModal === 'atlas' ? null : 'atlas')
      }
    } else if (k === 'tab') {
      e.preventDefault()
      this.openModal(this.activeModal === 'atlas' ? null : 'atlas')
    } else if (k === 'v') {
      this.openModal(this.activeModal === 'storage' ? null : 'storage')
    } else if (k === 'h') {
      if (!this.activeModal) this.recallHome()
    } else if (k === 'm') {
      this.toggleSound()
    }
  }

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.key.toLowerCase()] = false
  }

  private readonly onMouseMove = (e: MouseEvent): void => {
    this.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
    this.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
    const hit = e.target === this.canvas ? this.raycastInteractableBuilding() : null
    if (hit !== this.hoveredPoi) {
      if (this.hoveredPoi?.el) this.hoveredPoi.el.classList.remove('world-poi--hovered')
      this.hoveredPoi = hit
      if (hit?.el) hit.el.classList.add('world-poi--hovered')
      this.canvas.style.cursor = hit ? 'pointer' : ''
    }
  }

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (e.button === 2 && e.target === this.canvas) {
      e.preventDefault()
      this.audio.init()
      this.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
      this.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
      this.triggerRmbHeavy()
      return
    }
    if (e.button !== 0) return
    if (e.target === this.canvas) {
      this.audio.init()
      this.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
      this.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
      const hitBuilding = this.raycastInteractableBuilding()
      if (hitBuilding?.onInteract) {
        this.pendingBuildingClick = hitBuilding
        return
      }
      this.pendingBuildingClick = null
      if (!this.touchMode) {
        this.mouseDown = true
      }
    }
  }

  private readonly onMouseUp = (e: MouseEvent): void => {
    if (e.button !== 0) return
    this.mouseDown = false
    const pending = this.pendingBuildingClick
    this.pendingBuildingClick = null
    if (!pending?.onInteract || this.activeModal || this.state.paused) return
    this.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
    this.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    const clickAnchor = pending.interactPos ?? pending.pos
    const dist = Math.hypot(clickAnchor.x - px, clickAnchor.z - pz)
    const maxDist = pending.clickRadius ?? 14
    if (dist <= maxDist) {
      // Defer to next macrotask so the current click never light-dismisses <dialog closedby="any">
      this.scheduleTimeout(() => {
        if (!this.activeModal && !this.state.paused) {
          pending.onInteract?.()
        }
      }, 0)
    } else {
      this.pushFeed(`เดินเข้าไปใกล้ ${pending.title} อีกนิดเพื่อใช้งาน`, 'text-[#f2d69b]')
      this.spawnFloatingText(
        pending.pos.x,
        3.2,
        pending.pos.z,
        'เดินเข้าใกล้เพื่อใช้งาน',
        'text-amber-200',
      )
    }
  }

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.state.paused) return
    this.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, this.camZoom + e.deltaY * 0.012))
  }

  private readonly onCanvasTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      this.pinchLastDist = Math.hypot(dx, dy)
    }
  }

  private readonly onCanvasTouchMove = (e: TouchEvent): void => {
    if (this.state.paused || e.touches.length !== 2) return
    const dx = e.touches[0].clientX - e.touches[1].clientX
    const dy = e.touches[0].clientY - e.touches[1].clientY
    const dist = Math.hypot(dx, dy)
    if (this.pinchLastDist !== null) {
      const delta = this.pinchLastDist - dist
      this.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, this.camZoom + delta * 0.035))
    }
    this.pinchLastDist = dist
  }

  private readonly onCanvasTouchEnd = (e: TouchEvent): void => {
    if (e.touches.length < 2) {
      this.pinchLastDist = null
    }
  }

  private readonly onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(window.innerWidth, window.innerHeight)
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    if (e.target === this.canvas) e.preventDefault()
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('mousedown', this.onMouseDown)
    window.addEventListener('mouseup', this.onMouseUp)
    window.addEventListener('wheel', this.onWheel, { passive: true })
    window.addEventListener('resize', this.onResize)
    this.canvas.addEventListener('contextmenu', this.onContextMenu)
    this.canvas.addEventListener('touchstart', this.onCanvasTouchStart, { passive: true })
    this.canvas.addEventListener('touchmove', this.onCanvasTouchMove, { passive: true })
    this.canvas.addEventListener('touchend', this.onCanvasTouchEnd, { passive: true })
  }

  // =========================================================================
  // MAIN 60FPS LOOP
  // =========================================================================

  private readonly animate = (now: number): void => {
    if (this.disposed) return
    this.rafId = window.requestAnimationFrame(this.animate)

    let dt = Math.min(0.05, (now - this.lastTime) / 1000)
    this.lastTime = now
    const tSec = now * 0.001

    // Update GLSL wind sway, lava shader, Canopy Occlusion Fade, Chunk culling & 3D Combat VFX
    this.propInstancer.update(tSec, this.playerGroup.position, this.camera.position)
    this.riverWaterUniforms.uTime.value = tSec
    this.chunkManager.updateActiveChunks(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      this.camZoom,
    )
    this.combatVfx.update(dt, this.playerGroup.position, this.state.shieldHp)

    // Environmental props animation
    for (const p of this.animatedProps) {
      if (p.kind === 'water') {
        this.textures.ripple.offset.x = -(tSec * 0.05) % 1
      } else if (p.kind === 'sway') {
        p.mesh.rotation.z = Math.sin(tSec * 1.8 + (p.phase || 0)) * 0.05
      } else if (p.kind === 'flame') {
        const sc = 0.85 + Math.sin(tSec * 14 + (p.phase || 0)) * 0.22
        p.mesh.scale.set(sc, 0.9 + Math.cos(tSec * 18 + (p.phase || 0)) * 0.25, sc)
      } else if (p.kind === 'float') {
        p.mesh.position.y = (p.baseY || 0) + Math.sin(tSec * 2.5 + (p.phase || 0)) * 0.28
        p.mesh.rotation.y = tSec * 1.4
      } else if (p.kind === 'rune') {
        // Counter-rotating altar rune rings: surge 2.5x when player is on the
        // dais or the Elder Wyvern boss is active
        const mat = (p.mesh as THREE.Mesh).material as THREE.ShaderMaterial
        if (mat?.uniforms?.uBoost) {
          const ddx = this.playerGroup.position.x - CALDERA_CENTER.x
          const ddz = this.playerGroup.position.z - CALDERA_CENTER.z
          const onDais = Math.hypot(ddx, ddz) < 14
          const target = this.state.bossActive || onDais ? 1 : 0
          const cur = mat.uniforms.uBoost.value as number
          mat.uniforms.uBoost.value = cur + (target - cur) * Math.min(1, dt * 4)
        }
      } else if (p.kind === 'light') {
        // Flickering volcanic PointLights
        const l = p.mesh as THREE.PointLight
        const base = (l.userData.baseI as number | undefined) ?? l.intensity
        l.intensity =
          base *
          (0.72 +
            0.22 * Math.sin(tSec * 11 + (p.phase || 0)) +
            0.12 * Math.sin(tSec * 23.7 + (p.phase || 0) * 1.7))
      } else if (p.kind === 'spores') {
        // Soft glowing cyan-emerald spore motes: each particle rises gently
        // through its own 0..cycle band above its terrain height, plus a slow
        // horizontal drift — fireflies, not snow confetti on the floor.
        const attr = (p.mesh as THREE.Points).geometry.attributes
          .position as THREE.BufferAttribute
        const arr = attr.array as Float32Array
        const ud = p.mesh.userData as { baseY?: Float32Array; cycle?: number }
        const baseY = ud.baseY
        const cycle = ud.cycle ?? 2.6
        const n = arr.length / 3
        for (let i = 0; i < n; i++) {
          const speed = 0.16 + ((i * 37) % 11) * 0.012
          const phase = (i * 0.6180339887) % 1
          const ii = i * 3
          const ground = baseY ? baseY[i] : arr[ii + 1] - 1.4
          // Hover band 1.2u..~3.7u above each mote's own terrain height
          const rise = ((tSec * speed + phase * cycle) % cycle) / cycle
          arr[ii + 1] = ground + 1.2 + rise * 2.5 + Math.sin(tSec * 0.9 + i * 1.7) * 0.22
          arr[ii] += Math.sin(tSec * 0.5 + i * 0.8) * 0.12 * dt
          arr[ii + 2] += Math.cos(tSec * 0.45 + i * 0.6) * 0.1 * dt
        }
        attr.needsUpdate = true
      } else if (p.kind === 'embers') {
        // Rising ember particles above carved lava basins
        const attr = (p.mesh as THREE.Points).geometry.attributes
          .position as THREE.BufferAttribute
        const arr = attr.array as Float32Array
        for (let i = 0; i < arr.length; i += 3) {
          arr[i + 1] += (0.9 + (((i * 13) % 17) / 17) * 0.9) * dt * 1.7
          arr[i] += Math.sin(tSec * 0.8 + i * 0.7) * 0.12 * dt
          if (arr[i + 1] > -0.26) arr[i + 1] = -1.55
        }
        attr.needsUpdate = true
      }
    }

    if (this.state.started && !this.state.paused) {
      // Hit-Stop micro-slowdown on heavy crits for tactile combat feel
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt)
        dt *= 0.18
      }

      // Tick Q/E/R skill cooldowns, resource regen, buffs, and Abyssal Rift timer
      let skillHudDirty = false
      for (let i = 0; i < 3; i++) {
        if (this.state.skillCds[i] > 0) {
          this.state.skillCds[i] = Math.max(0, this.state.skillCds[i] - dt)
          skillHudDirty = true
        }
      }
      const computedTick = computePlayerStats(this.state)
      this.state.maxResource = computedTick.maxResource
      if (computedTick.resourceRegen > 0 && this.state.resource < this.state.maxResource) {
        this.state.resource = Math.min(
          this.state.maxResource,
          this.state.resource + computedTick.resourceRegen * dt,
        )
      }
      if (this.state.shieldTime > 0) {
        this.state.shieldTime = Math.max(0, this.state.shieldTime - dt)
        if (this.state.shieldTime === 0) this.state.shieldHp = 0
      }
      if (this.state.stealthTime > 0) this.state.stealthTime = Math.max(0, this.state.stealthTime - dt)
      if (this.state.warCryTime > 0) this.state.warCryTime = Math.max(0, this.state.warCryTime - dt)
      if (this.state.foodBuffTime > 0) {
        this.state.foodBuffTime = Math.max(0, this.state.foodBuffTime - dt)
        if (this.state.foodBuffTime === 0) this.state.foodBuffType = null
      }
      if ((this.state.oilBuffTime ?? 0) > 0) {
        this.state.oilBuffTime = Math.max(0, (this.state.oilBuffTime ?? 0) - dt)
        if (this.state.oilBuffTime === 0) this.state.oilBuffType = null
      }
      // Soul Card passive HP regen
      const hpRegenPct = computedTick.hpRegenPct ?? 0
      if (hpRegenPct > 0 && this.state.hp > 0 && this.state.hp < this.state.maxHp) {
        this.hpRegenAcc += dt
        if (this.hpRegenAcc >= 1.0) {
          this.hpRegenAcc -= 1.0
          this.state.hp = Math.min(this.state.maxHp, this.state.hp + Math.max(1, Math.round(this.state.maxHp * hpRegenPct)))
        }
      }
      if ((this.state.potionCd ?? 0) > 0) {
        this.state.potionCd = Math.max(0, (this.state.potionCd ?? 0) - dt)
        skillHudDirty = true
      }
      if ((this.state.rmbHeavyCd ?? 0) > 0) {
        this.state.rmbHeavyCd = Math.max(0, (this.state.rmbHeavyCd ?? 0) - dt)
        skillHudDirty = true
      }
      if (this.comboResetTimer > 0) {
        this.comboResetTimer = Math.max(0, this.comboResetTimer - dt)
        if (this.comboResetTimer === 0 && this.comboStep !== 0) {
          this.comboStep = 0
          this.state.comboStep = 0
        }
      }
      if (this.dashInvulnTimer > 0) this.dashInvulnTimer = Math.max(0, this.dashInvulnTimer - dt)
      if (this.hurtInvulnTimer > 0) this.hurtInvulnTimer = Math.max(0, this.hurtInvulnTimer - dt)
      if (this.skillInvulnTimer > 0) this.skillInvulnTimer = Math.max(0, this.skillInvulnTimer - dt)

      // Tick persistent skill zones (Knight Judgement Holy Field & Ranger Storm of Arrows)
      for (let zi = this.activeSkillZones.length - 1; zi >= 0; zi--) {
        const z = this.activeSkillZones[zi]
        z.remaining -= dt
        z.tickAcc += dt
        if (z.tickAcc >= z.interval) {
          z.tickAcc -= z.interval
          if (z.kind === 'holy') {
            this.vfxManager.spawnHolyZoneTick(new THREE.Vector3(z.x, getWalkableHeight(z.x, z.z), z.z), z.radius)
            this.state.hp = Math.min(this.state.maxHp, this.state.hp + Math.round(this.state.maxHp * 0.06))
            for (const e of this.enemies) {
              if (e.dead) continue
              if (Math.hypot(e.x - z.x, e.z - z.z) <= z.radius + e.r) {
                this.applyHitToEnemy(e, 0.75 * z.rankMul, true, z.forceCrit, 16 * z.poiseMul)
                if (!e.dead) applyStatusToEnemy(e, 'armor_break', 4)
              }
            }
          } else {
            this.vfxManager.spawnArrowRainTick(new THREE.Vector3(z.x, getWalkableHeight(z.x, z.z), z.z), z.radius)
            for (const e of this.enemies) {
              if (e.dead) continue
              if (Math.hypot(e.x - z.x, e.z - z.z) <= z.radius + e.r) {
                this.applyHitToEnemy(e, 0.55 * z.rankMul, false, true, 10 * z.poiseMul)
                if (!e.dead) applyStatusToEnemy(e, 'armor_break', 5)
              }
            }
          }
        }
        if (z.remaining <= 0) {
          this.activeSkillZones.splice(zi, 1)
        }
      }
      if (this.state.shrineBuffTime > 0) {
        this.state.shrineBuffTime = Math.max(0, this.state.shrineBuffTime - dt)
        if (this.state.shrineBuffTime === 0) this.state.shrineBuffType = null
      }
      for (const st of this.shrineStates.values()) {
        if (st.cooldown > 0) {
          st.cooldown = Math.max(0, st.cooldown - dt)
          if (st.cooldown === 0) {
            st.orbMat.color.setHex(st.color)
            st.orbMat.emissiveIntensity = 1.15
            st.beam.visible = true
            st.ring.visible = true
          }
        }
      }
      if (this.state.activeRift && !this.state.activeRift.completed) {
        const rift = this.state.activeRift
        rift.timeLeft = Math.max(0, rift.timeLeft - dt)
        // Enforce isolated Void Arena boundary (cannot walk out)
        const cx = rift.arenaX ?? RIFT_ARENA_CENTER.x
        const cz = rift.arenaZ ?? RIFT_ARENA_CENTER.z
        const maxR = (rift.arenaRadius ?? RIFT_ARENA_RADIUS) - 1.5
        const rdx = this.playerGroup.position.x - cx
        const rdz = this.playerGroup.position.z - cz
        const rDist = Math.hypot(rdx, rdz)
        if (rDist > maxR && rDist > 0.01) {
          this.playerGroup.position.x = cx + (rdx / rDist) * maxR
          this.playerGroup.position.z = cz + (rdz / rDist) * maxR
        }
        // Continuous Wave Spawner (never soft-locks!)
        if (!rift.guardianSpawned) {
          rift.waveTimer = Math.max(0, (rift.waveTimer ?? 2.0) - dt)
          const aliveRiftMobs = this.enemies.filter((e) => !e.dead && e.isRift).length
          if (rift.waveTimer <= 0 && aliveRiftMobs < 5) {
            this.spawnRiftWave(rift, 5)
            rift.waveTimer = 3.5
          }
        }
        // Meteor Hazard mutator: periodic meteor telegraph every 10s
        if (rift.mutators.some((m) => m.includes('Meteor Hazard'))) {
          rift.meteorTimer = Math.max(0, (rift.meteorTimer ?? 10.0) - dt)
          if (rift.meteorTimer <= 0) {
            rift.meteorTimer = 10.0
            this.spawnGroundRingAoe({
              x: this.playerGroup.position.x,
              z: this.playerGroup.position.z,
              r: 3.6,
              timer: 1.15,
              dmg: Math.round(90 + rift.tier * 22),
              color: 0xf97316,
              fxColor: 0xef4444,
              hitLabel: 'Meteor Hazard!',
            })
          }
        }
        if (rift.timeLeft === 0) {
          this.pushFeed('หมดเวลา Abyssal Rift! วาร์ปกลับ Sunhaven Citadel', 'text-rose-300 font-bold')
          this.clearRiftArenaVisuals()
          this.state.activeRift = null
          this.playerGroup.position.set(HUB_SPAWN.x, getWalkableHeight(HUB_SPAWN.x, HUB_SPAWN.z), HUB_SPAWN.z)
          this.snapCamFollow()
          this.emit()
        }
      }
      if (skillHudDirty && now - this.lastBuffHudTick > 250) {
        this.lastBuffHudTick = now
        this.emit()
      }

      // Tick enemy status effects (Burn, Bleed, Freeze, Slow, Stun, Armor Break) + Poise Break/Regen
      for (const e of this.enemies) {
        if (e.dead) continue
        if (e.poiseBrokenTimer > 0) {
          e.poiseBrokenTimer = Math.max(0, e.poiseBrokenTimer - dt)
          if (e.poiseBrokenTimer === 0) {
            e.poiseCurrent = e.maxPoise
            const pBar = e.mesh.getObjectByName('poiseFill')
            if (pBar) pBar.scale.x = 1
          }
        } else if (e.poiseRegenDelay > 0) {
          e.poiseRegenDelay = Math.max(0, e.poiseRegenDelay - dt)
        } else if (e.poiseCurrent < e.maxPoise) {
          e.poiseCurrent = Math.min(e.maxPoise, e.poiseCurrent + e.maxPoise * 0.2 * dt)
          const pBar = e.mesh.getObjectByName('poiseFill')
          if (pBar) pBar.scale.x = Math.max(0.001, e.poiseCurrent / Math.max(1, e.maxPoise))
        }

        if (!e.statuses || e.statuses.length === 0) continue
        const moving = e.aiState === 'chase' || e.aiState === 'patrol'
        const { dotDamage, burnDamage, bleedDamage } = tickEnemyStatuses(e, dt, moving)
        if (dotDamage > 0) {
          e.hp -= dotDamage
          e.dotBurnAcc = (e.dotBurnAcc ?? 0) + burnDamage
          e.dotBleedAcc = (e.dotBleedAcc ?? 0) + bleedDamage
          e.dotFloatAcc = (e.dotFloatAcc ?? 0) + dt
          if (e.dotFloatAcc >= 0.55) {
            e.dotFloatAcc = 0
            if (e.dotBurnAcc >= 1) {
              const bDmg = Math.round(e.dotBurnAcc)
              e.dotBurnAcc = 0
              this.spawnFloatingText(e.x, e.type === 'wyvern' ? 3.9 : 2.1, e.z, `${bDmg}`, 'text-[#fb923c] font-bold')
              this.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'burn')
            }
            if (e.dotBleedAcc >= 1) {
              const blDmg = Math.round(e.dotBleedAcc)
              e.dotBleedAcc = 0
              this.spawnFloatingText(e.x + 0.35, e.type === 'wyvern' ? 3.7 : 1.95, e.z, `${blDmg}`, 'text-[#ef4444] font-bold')
              this.vfxManager.spawnStatusTick(new THREE.Vector3(e.x, getWalkableHeight(e.x, e.z), e.z), 'bleed')
            }
          }
          const bar = e.mesh.getObjectByName('hpFill')
          if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)
          if (e.hp <= 0) this.handleEnemyKill(e)
        }
      }

      let mx = this.virtualMoveX
      let mz = this.virtualMoveZ
      if (this.keys['w'] || this.keys['arrowup']) mz -= 1
      if (this.keys['s'] || this.keys['arrowdown']) mz += 1
      if (this.keys['a'] || this.keys['arrowleft']) mx -= 1
      if (this.keys['d'] || this.keys['arrowright']) mx += 1

      if (this.state.dashCd > 0) this.state.dashCd = Math.max(0, this.state.dashCd - dt)
      if (this.state.dashTime > 0) this.state.dashTime = Math.max(0, this.state.dashTime - dt)
      if (this.state.invuln > 0) this.state.invuln = Math.max(0, this.state.invuln - dt)
      if (this.state.restBuffTime > 0) {
        this.state.restBuffTime = Math.max(0, this.state.restBuffTime - dt)
      }
      if (this.state.homeRecallCd > 0) {
        this.state.homeRecallCd = Math.max(0, this.state.homeRecallCd - dt)
      }
      const nearHomeNow = this.isNearHome()
      if (nearHomeNow !== this.lastNearHome) {
        this.lastNearHome = nearHomeNow
        this.emit()
      } else if (
        (this.state.restBuffTime > 0 || this.state.homeRecallCd > 0) &&
        now - this.lastBuffHudTick > 1000
      ) {
        this.lastBuffHudTick = now
        this.emit()
      }
      if (this.perfectDodgeBuff > 0) this.perfectDodgeBuff = Math.max(0, this.perfectDodgeBuff - dt)
      if (this.killStreakTimer > 0) {
        this.killStreakTimer = Math.max(0, this.killStreakTimer - dt)
        if (this.killStreakTimer === 0) this.killStreak = 0
      }
      this.combatIdleTimer += dt
      if (this.domRefs.dashFillEl) {
        this.domRefs.dashFillEl.style.height = `${(1 - this.state.dashCd / this.state.dashMaxCd) * 100}%`
      }

      const attacking = !this.state.dying && (!!this.keys['f'] || this.mouseDown || this.virtualAttack)
      const dashing = !this.state.dying && this.state.dashTime > 0

      // Recall Channeling tick: cancels cleanly on movement, dash, or attack
      if (this.state.recallChannelTime > 0) {
        if (mx !== 0 || mz !== 0 || attacking || dashing) {
          this.cancelRecallChannel('ยกเลิกการวาร์ปกลับบ้าน')
        } else {
          this.state.recallChannelTime = Math.max(0, this.state.recallChannelTime - dt)
          const progress = 1 - this.state.recallChannelTime / Math.max(0.1, this.state.recallChannelMax)
          this.recallVfx.showAt(
            this.playerGroup.position.x,
            this.playerGroup.position.y,
            this.playerGroup.position.z,
          )
          this.recallVfx.update(dt, progress)
          this.setPlayerAnim('shoot_magic', { loop: true, speed: 0.65 })
          if (now - this.lastBuffHudTick > 90) {
            this.lastBuffHudTick = now
            this.emit()
          }
          if (this.state.recallChannelTime <= 0) {
            this.completeRecallChannel()
          }
        }
      }
      const hasMoveInput = !this.state.dying && (mx !== 0 || mz !== 0)

      if (dashing || hasMoveInput) {
        const sprinting = !!this.keys['shift'] || this.virtualSprint
        const gaitMult = dashing ? MOVE_DASH_MULT : sprinting ? MOVE_RUN_MULT : MOVE_WALK_MULT
        const dodgeBoost = this.perfectDodgeBuff > 0 && !dashing ? 1.18 : 1.0
        const isRoadSprint =
          !dashing &&
          this.combatIdleTimer >= 2.5 &&
          getRoadDistance(this.playerGroup.position.x, this.playerGroup.position.z) < 4.0
        if (isRoadSprint !== this.roadSprintActive) {
          this.roadSprintActive = isRoadSprint
          this.emit()
        }
        const onRoadSprint = isRoadSprint ? 1.4 : 1.0
        const spd = getPlayerSpeed(this.state) * gaitMult * dodgeBoost * onRoadSprint
        let dirX = this.dashDirX
        let dirZ = this.dashDirZ
        if (!dashing) {
          const len = Math.hypot(mx, mz) || 1
          dirX = mx / len
          dirZ = mz / len
        }
        this.playerGroup.position.x += dirX * spd * dt
        this.playerGroup.position.z += dirZ * spd * dt
        resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
          obstacleGrid: this.obstacleGrid,
        })
        this.playerAnimIdleDelay = 0
        const useRunAnim = dashing || sprinting
        const cycleSpd = useRunAnim ? RUN_CYCLE_SPD : WALK_CYCLE_SPD
        const animSpeed = Math.max(0.7, Math.min(2.15, spd / cycleSpd))
        this.setPlayerAnim(useRunAnim ? 'sprint' : 'walk', { speed: animSpeed })
        // Synced CC0 footsteps (faster cadence during +40% road sprint)
        this.footstepTimer -= dt
        if (!dashing && this.footstepTimer <= 0) {
          this.audio.play('footstep')
          this.footstepTimer = isRoadSprint ? 0.24 : useRunAnim ? 0.31 : 0.42
        }
        if (!this.playerAnim && this.playerLegL && this.playerLegR) {
          const legRate = 4.5 * animSpeed * (useRunAnim ? 1.35 : 1)
          const legAmp = useRunAnim ? 0.65 : 0.42
          this.playerLegL.rotation.x = Math.sin(tSec * legRate * Math.PI * 2) * legAmp
          this.playerLegR.rotation.x = -Math.sin(tSec * legRate * Math.PI * 2) * legAmp
        }
      } else if (!this.state.dying) {
        this.playerAnimIdleDelay += dt
        this.setPlayerAnim(this.getWeaponCombatProfile().idle)
        if (!this.playerAnim && this.playerLegL && this.playerLegR) {
          this.playerLegL.rotation.x *= 0.85
          this.playerLegR.rotation.x *= 0.85
        }
      }

      // Apply & decay player knockback (e.g., Wyvern wing gust / Golem quake)
      this.ambienceCheckTimer -= dt
      if (this.ambienceCheckTimer <= 0) {
        this.ambienceCheckTimer = 0.8
        const zNow = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
        this.audio.setBiomeAmbience(zNow.id, Boolean(this.state.activeRift), Boolean(this.state.bossActive))
      }
      if (Math.abs(this.playerKbX) > 0.05 || Math.abs(this.playerKbZ) > 0.05) {
        this.playerGroup.position.x += this.playerKbX * dt
        this.playerGroup.position.z += this.playerKbZ * dt
        resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
          obstacleGrid: this.obstacleGrid,
        })
        const damp = Math.exp(-9 * dt)
        this.playerKbX *= damp
        this.playerKbZ *= damp
      } else {
        this.playerKbX = 0
        this.playerKbZ = 0
      }

      // Smooth Skill Motion update (lunge, leap slam, airborne backflip, whirlwind spin, phantom dash)
      let skillJumpY = 0
      const motion = this.activeSkillMotion
      if (motion && !this.state.dying) {
        motion.elapsed += dt
        const rawT = Math.min(1, motion.elapsed / motion.duration)
        const distProgress = motion.jumpHeight >= 1.5 ? rawT : 1 - Math.pow(1 - rawT, 2.2)
        const targetDist = motion.totalDist * distProgress
        const stepDist = Math.max(0, targetDist - motion.movedDist)
        if (stepDist > 0.0001) {
          motion.movedDist += stepDist
          this.playerGroup.position.x += motion.dirX * stepDist
          this.playerGroup.position.z += motion.dirZ * stepDist
          resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
            obstacleGrid: this.obstacleGrid,
          })
        }
        if (motion.jumpHeight > 0) {
          skillJumpY = 4 * motion.jumpHeight * rawT * (1 - rawT)
        }
        if (this.playerModelRoot) {
          if (motion.backflip) {
            this.playerModelRoot.rotation.x = -rawT * Math.PI * 2
          }
          if (motion.spinTurns !== 0) {
            this.playerModelRoot.rotation.y = rawT * Math.PI * 2 * motion.spinTurns
          }
        }
        motion.trailAcc += dt
        if (motion.trailAcc >= 0.035 && motion.totalDist > 0.5) {
          motion.trailAcc = 0
          this.vfxManager.spawnMotionTrail(
            new THREE.Vector3(
              this.playerGroup.position.x,
              getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.95 + skillJumpY,
              this.playerGroup.position.z,
            ),
            new THREE.Vector3(motion.dirX, 0, motion.dirZ),
            motion.trailColor,
          )
        }
        if (rawT >= 1) {
          const cb = motion.onArrive
          const ax = this.playerGroup.position.x
          const az = this.playerGroup.position.z
          this.activeSkillMotion = null
          if (this.playerModelRoot) {
            this.playerModelRoot.rotation.x = 0
            this.playerModelRoot.rotation.y = 0
          }
          cb?.(ax, az)
        }
      }

      // Snap player Y cleanly to walkable terrain OR bridge deck (+0.05 lift + active skill jump arc)
      this.playerGroup.position.y =
        getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.05 + skillJumpY

      // 3D Enemy Cursor Lock-On FIRST, Height-aware terrain raymarch SECOND
      if (this.touchMode) {
        this.updateTouchFacingAim()
      } else {
        this.updateCursorAimPoint()
      }
      if (!this.state.dying && this.activeSkillMotion) {
        this.playerGroup.rotation.y = this.activeSkillMotion.faceYaw
      } else if (!this.state.dying && dashing) {
        this.playerGroup.rotation.y = Math.atan2(this.dashDirX, this.dashDirZ)
      } else if (!this.state.dying && (mx !== 0 || mz !== 0) && !attacking) {
        this.playerGroup.rotation.y = Math.atan2(mx, mz)
      } else {
        const adx = this.aimPoint.x - this.playerGroup.position.x
        const adz = this.aimPoint.z - this.playerGroup.position.z
        if (adx * adx + adz * adz > 0.04) {
          this.playerGroup.rotation.y = Math.atan2(adx, adz)
        }
      }

      // Zone detection, Dynamic Per-Zone Atmosphere Fog/Sky Lerp & Safe Zone healing
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      if (curZone.id !== this.lastZoneId) {
        this.lastZoneId = curZone.id
        this.emit()
      }

      // Zone 7 Lava Hazard: periodic Burn damage while standing inside carved
      // magma basins (terrain below the shared magma plane at y=-0.55)
      if (
        curZone.id === 7 &&
        !this.state.dying &&
        Math.hypot(
          this.playerGroup.position.x - CALDERA_CENTER.x,
          this.playerGroup.position.z - CALDERA_CENTER.z,
        ) < 58 &&
        getTerrainHeight(this.playerGroup.position.x, this.playerGroup.position.z) <
          CALDERA_LAVA_Y + 0.05
      ) {
        this.lavaBurnAcc += dt
        if (this.lavaBurnAcc >= 0.85) {
          this.lavaBurnAcc = 0
          this.damagePlayer(7)
          this.spawnParticles(
            this.playerGroup.position.x,
            this.playerGroup.position.y + 0.5,
            this.playerGroup.position.z,
            0xff6a1a,
            10,
          )
        }
      } else {
        this.lavaBurnAcc = 0
      }

      // Boss HUD Bar Boundary Check: auto-clear top boss bar when leaving arena/leash or entering safe zone
      if (this.state.bossActive) {
        const b = this.state.bossActive
        const bDist = Math.hypot(this.playerGroup.position.x - b.x, this.playerGroup.position.z - b.z)
        const maxRange = Math.max(32, b.leash + 10)
        if (b.dead || curZone.id === 0 || bDist > maxRange) {
          this.state.bossActive = null
          this.emit()
        }
      }
      // Auto-discover Waystones within 6u
      for (const ws of WAYSTONES) {
        if (this.discoveredWaystones.has(ws.id)) continue
        const wd = Math.hypot(
          this.playerGroup.position.x - ws.x,
          this.playerGroup.position.z - ws.z,
        )
        if (wd <= 6.0) {
          this.discoveredWaystones.add(ws.id)
          recordQuestEvent(this.state, { kind: 'discover_waystone', zoneId: ws.zoneId, amount: 1 })
          this.audio.play('levelup')
          this.spawnParticles(ws.x, getTerrainHeight(ws.x, ws.z) + 2.2, ws.z, 0x38bdf8, 18)
          this.pushFeed(`🧭 ค้นพบ Waystone: ${ws.th}! ปลดล็อก Fast Travel ในแผนที่ [Q]`, 'text-sky-300 font-bold')
          this.emit()
        }
      }

      const zoneAtmo: Record<
        number,
        {
          color: number
          density: number
          sun: number
          sky: number
          ground: number
          hemi: number
          particle: number
          vx: number
          vy: number
          vz: number
        }
      > = {
        0: { color: 0x8bc6e8, density: 0.0040, sun: 0xfff3d4, sky: 0xdff4ff, ground: 0x567844, hemi: 1.45, particle: 0xfef08a, vx: 0.5, vy: 0.25, vz: 0.3 }, // Sunhaven sunlit pollen
        1: { color: 0x7fbda8, density: 0.0050, sun: 0xfef2cc, sky: 0xd1fae5, ground: 0x3b6334, hemi: 1.45, particle: 0x86efac, vx: 1.1, vy: -0.65, vz: 0.6 }, // Emerald Deepwood leaves
        2: { color: 0x8ad4ee, density: 0.0044, sun: 0xfff7dc, sky: 0xe0f2fe, ground: 0x789860, hemi: 1.45, particle: 0xbae6fd, vx: 2.2, vy: 0.15, vz: -1.4 }, // Sunlit Coast sea spray
        3: { color: 0x1d3b38, density: 0.0058, sun: 0xd8f0d8, sky: 0xbfe8d8, ground: 0x2d4f32, hemi: 1.42, particle: 0x2ee8d6, vx: 0.25, vy: 0.5, vz: -0.2 }, // Whispering Ruins misty jungle teal + cyan spirit spores
        4: { color: 0xd9a878, density: 0.0056, sun: 0xffd8a8, sky: 0xfef3c7, ground: 0x8c5a32, hemi: 1.45, particle: 0xfdba74, vx: 3.6, vy: -0.25, vz: 1.4 }, // Badlands desert sand
        5: { color: 0x8ea2b8, density: 0.0058, sun: 0xe2ecff, sky: 0xcbd5e1, ground: 0x475569, hemi: 1.45, particle: 0xcbd5e1, vx: 1.6, vy: -0.4, vz: 0.8 }, // Ironcrag mountain dust
        6: { color: 0xcce2f2, density: 0.0066, sun: 0xe8f4ff, sky: 0xf0f9ff, ground: 0x94a3b8, hemi: 1.45, particle: 0xf8fafc, vx: 1.4, vy: -2.4, vz: 0.9 }, // Frostpeak falling snow
        7: { color: 0x55303a, density: 0.0064, sun: 0xffd2a1, sky: 0x9a7ba6, ground: 0xe06a24, hemi: 1.42, particle: 0xffa050, vx: 0.8, vy: 2.2, vz: 0.6 }, // Caldera smoky violet + warm volcanic under-bounce
        8: { color: 0x1c1629, density: 0.0108, sun: 0xb794f4, sky: 0x3b1e66, ground: 0x1b122b, hemi: 1.1, particle: 0xc084fc, vx: -0.6, vy: 0.85, vz: 0.5 }, // Obsidian void ash
      }
      const atmo = zoneAtmo[curZone.id] || zoneAtmo[0]
      const lerpAmt = Math.min(1, dt * 1.8)
      this.targetFogColor.setHex(atmo.color)
      this.targetSunColor.setHex(atmo.sun)
      this.targetHemiSky.setHex(atmo.sky)
      this.targetHemiGround.setHex(atmo.ground)
      this.targetAmbientParticleColor.setHex(atmo.particle)
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.lerp(this.targetFogColor, lerpAmt)
        this.scene.fog.density += (atmo.density - this.scene.fog.density) * lerpAmt
      }
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.lerp(this.targetFogColor, lerpAmt)
      }
      this.sunLight.color.lerp(this.targetSunColor, lerpAmt)
      this.hemiLight.color.lerp(this.targetHemiSky, lerpAmt)
      this.hemiLight.groundColor.lerp(this.targetHemiGround, lerpAmt)
      this.hemiLight.intensity += (atmo.hemi - this.hemiLight.intensity) * lerpAmt

      // Update 250-particle ambient atmosphere around player
      const ambMat = this.ambientPoints.material as THREE.PointsMaterial
      ambMat.color.lerp(this.targetAmbientParticleColor, lerpAmt)
      const pxAmb = this.playerGroup.position.x
      const pyAmb = this.playerGroup.position.y
      const pzAmb = this.playerGroup.position.z
      const posAttr = this.ambientPoints.geometry.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < 250; i++) {
        const i3 = i * 3
        const ph = this.ambientSeeds[i3]
        const sp = this.ambientSeeds[i3 + 1]
        let ax = this.ambientPositions[i3] + (atmo.vx + Math.sin(tSec * 1.2 + ph) * 0.45) * sp * dt
        let ay = this.ambientPositions[i3 + 1] + atmo.vy * sp * dt
        let az = this.ambientPositions[i3 + 2] + (atmo.vz + Math.cos(tSec * 1.1 + ph) * 0.45) * sp * dt

        if (ax - pxAmb > 24) ax -= 48
        else if (ax - pxAmb < -24) ax += 48
        if (az - pzAmb > 24) az -= 48
        else if (az - pzAmb < -24) az += 48
        if (ay > pyAmb + 14) ay = pyAmb + 0.5
        else if (ay < pyAmb + 0.2) ay = pyAmb + 13.5

        this.ambientPositions[i3] = ax
        this.ambientPositions[i3 + 1] = ay
        this.ambientPositions[i3 + 2] = az
      }
      posAttr.needsUpdate = true
      if (this.domRefs.coordsEl) {
        this.domRefs.coordsEl.textContent = `${Math.round(this.playerGroup.position.x)}, ${Math.round(this.playerGroup.position.z)}`
      }

      if (curZone.id === 0 && this.state.hp < this.state.maxHp) {
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + 18 * dt)
        if (now - this.lastHealHudTick > 140 || this.state.hp >= this.state.maxHp) {
          this.lastHealHudTick = now
          this.emit()
        }
      } else if (
        curZone.id !== 0 &&
        !this.state.dying &&
        this.combatIdleTimer >= 6.0 &&
        this.state.hp < this.state.maxHp
      ) {
        // Gentle out-of-combat breather regen so roaming between camps feels smooth
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + this.state.maxHp * 0.03 * dt)
        if (now - this.lastHealHudTick > 250 || this.state.hp >= this.state.maxHp) {
          this.lastHealHudTick = now
          this.emit()
        }
      }

      // Attacking — hold F or left mouse (smooth asymptotic APS from DamageFormula)
      this.state.fireCd = Math.max(0, this.state.fireCd - dt)
      const wantsFire = attacking && curZone.id !== 0
      if (wantsFire && this.state.fireCd <= 0) {
        const combat = this.getWeaponCombatProfile()
        this.fireArrow(combat)
        const aps = getPlayerAps(this.state)
        this.state.fireCd = Math.max(0.14, 1 / aps)
      }

      // Treasure Chests
      for (const c of this.treasureChests) {
        if (!c.opened) {
          const d = Math.hypot(
            this.playerGroup.position.x - c.x,
            this.playerGroup.position.z - c.z,
          )
          if (d < 2.2) {
            c.opened = true
            c.respawn = c.isEvent ? 999 : 35
            c.lid.rotation.x = -1.1
            this.gainXp(25)
            this.audio.play('coin')
            this.spawnParticles(c.x, 1.0, c.z, 0xfbbf24, 16)

            // Pop gold coins out of the chest
            const coins = c.isEvent ? 4 : 3
            const per = Math.max(1, Math.round(c.gold / coins))
            for (let ci = 0; ci < coins; ci++) {
              this.spawnWorldDrop({
                kind: 'gold',
                x: c.x,
                z: c.z,
                amount: ci === coins - 1 ? Math.max(1, c.gold - per * (coins - 1)) : per,
                spread: 3.4,
              })
            }

            // Treasure chests also drop real tradable gear/consumables onto the ground!
            const dropChance = c.isEvent ? 1.0 : 0.52
            if (Math.random() < dropChance) {
              const chestPool = c.isEvent
                ? [
                    'wpn_mythril_bow',
                    'wpn_runeblade',
                    'wpn_titan_cleaver',
                    'wpn_astral_staff',
                    'body_mythril_plate',
                    'cloak_astral_mantle',
                    'acc_kub_signet',
                  ]
                : [
                    'cons_hp_potion',
                    'cons_elixir',
                    'acc_lucky_charm',
                    'acc_ruby_ring',
                    'wpn_elven_bow',
                    'wpn_knight_sword',
                    'wpn_shadow_fang',
                    'off_wind_quiver',
                    'good_silk',
                    'good_gem',
                  ]
              const tplId = chestPool[Math.floor(Math.random() * chestPool.length)]
              const inst = this.rollFarmedItem(tplId, c.isEvent ? 3 : 2)
              if (inst) {
                this.spawnWorldDrop({ kind: 'item', x: c.x, z: c.z, item: inst, spread: 3.0 })
              }
            }

            this.pushFeed('🎁 เปิดหีบสมบัติ! ทองและของรางวัลกระเด็นออกมาบนพื้นแล้ว', 'text-amber-300')
            this.emit()
          }
        } else {
          c.respawn -= dt
          if (c.respawn <= 0) {
            c.opened = false
            c.lid.rotation.x = 0
          }
        }
      }

      // Resource Node Respawn
      for (const n of this.resourceNodes) {
        if (!n.alive) {
          n.respawn -= dt
          if (n.respawn <= 0) {
            n.alive = true
            n.hp = n.maxHp
            n.mesh.visible = true
          }
        }
      }

      // Projectiles (player arrows/orbs + enemy rune bolts) — terrain-hugging + swept segment collision (zero tunneling!)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        const prevX = p.mesh.position.x
        const prevZ = p.mesh.position.z
        const nextX = prevX + p.vx * dt
        const nextZ = prevZ + p.vz * dt
        p.mesh.position.x = nextX
        p.mesh.position.z = nextZ
        p.mesh.position.y = getWalkableHeight(nextX, nextZ) + 1.25
        p.life -= dt
        let hit = false

        if (p.owner === 'player') {
          const segX = nextX - prevX
          const segZ = nextZ - prevZ
          const segLen2 = segX * segX + segZ * segZ
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j]
            if (e.dead) continue
            let tSeg = 0
            if (segLen2 > 0.0001) {
              tSeg = Math.max(0, Math.min(1, ((e.x - prevX) * segX + (e.z - prevZ) * segZ) / segLen2))
            }
            const cx = prevX + segX * tSeg
            const cz = prevZ + segZ * tSeg
            const d = Math.hypot(cx - e.x, cz - e.z)
            if (d < e.r + p.radius + 0.35) {
              if (p.hitEnemyIds?.has(e.id)) continue
              p.hitEnemyIds?.add(e.id)
              this.applyHitToEnemy(e, p.dmg || 1, false, false, p.poiseDmg ?? 10)
              if (p.inflictStatus && !e.dead) {
                const cAtk = computePlayerStats(this.state).atk
                applyStatusToEnemy(e, p.inflictStatus, 3.0, { dps: cAtk * 0.4 })
              }
              if (p.splashRadius && p.splashRadius > 0) {
                this.vfxManager.spawnFireballExplosion(
                  new THREE.Vector3(cx, getWalkableHeight(cx, cz), cz),
                  p.splashRadius,
                )
                const cAtk = computePlayerStats(this.state).atk
                for (const other of this.enemies) {
                  if (other.dead || other.id === e.id) continue
                  if (Math.hypot(other.x - cx, other.z - cz) <= p.splashRadius + other.r) {
                    this.applyHitToEnemy(other, (p.dmg || 1) * 0.75, false, false, (p.poiseDmg ?? 16) * 0.7)
                    if (p.inflictStatus && !other.dead) {
                      applyStatusToEnemy(other, p.inflictStatus, 3.0, { dps: cAtk * 0.4 })
                    }
                  }
                }
                hit = true
                break
              }
              if (p.pierceLeft && p.pierceLeft > 0) {
                p.pierceLeft -= 1
              } else {
                hit = true
                break
              }
            }
          }

          if (!hit) {
            for (const n of this.resourceNodes) {
              if (!n.alive) continue
              if (Math.hypot(p.mesh.position.x - n.x, p.mesh.position.z - n.z) < 1.35) {
                n.hp -= getPlayerAtk(this.state)
                this.spawnParticles(n.x, 1.0, n.z, n.kind === 'mythril' ? 0x38bdf8 : 0xd6d3d1, 4)
                this.audio.play('hit')
                if (n.hp <= 0) this.handleNodeHarvest(n)
                hit = true
                break
              }
            }
          }
        } else {
          // Enemy projectile: blocked by Safe Zone, hits player if not dashing/invuln
          const pZone = getZoneAt(p.mesh.position.x, p.mesh.position.z)
          if (pZone.id === 0) {
            hit = true
          } else {
            const pd = Math.hypot(
              p.mesh.position.x - this.playerGroup.position.x,
              p.mesh.position.z - this.playerGroup.position.z,
            )
            if (pd < PLAYER_RADIUS + p.radius) {
              this.spawnParticles(p.mesh.position.x, 1.2, p.mesh.position.z, p.color ?? 0x22d3ee, 8)
              if (this.state.invuln > 0) {
                this.triggerPerfectDodge('⚡ หลบเวทย์ได้!')
              } else {
                this.damagePlayer(p.dmg)
              }
              hit = true
            }
          }
        }

        if (hit || p.life <= 0) {
          this.disposeObject3D(p.mesh)
          this.projectiles.splice(i, 1)
        }
      }

      // Enemy visibility culling + active list (eliminates rendering/animating 160+ distant SkinnedMeshes!)
      const pPos = this.playerGroup.position
      const visibleEnemies = this.visibleEnemiesScratch
      visibleEnemies.length = 0
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]
        if (e.dead) continue
        const ex = pPos.x - e.x
        const ez = pPos.z - e.z
        const maxVis = e.role === 'boss' || e.isRift ? 92 : 66
        const isVis = ex * ex + ez * ez <= maxVis * maxVis
        if (e.mesh.visible !== isVis) e.mesh.visible = isVis
        if (isVis) visibleEnemies.push(e)
      }

      // Follow-player shadow frustum (snapped to 2u grid to prevent shadow shimmer)
      const snapX = Math.round(pPos.x * 0.5) * 2
      const snapZ = Math.round(pPos.z * 0.5) * 2
      this.sunLight.target.position.set(snapX, 0, snapZ)
      this.sunLight.position.set(snapX + 42, 68, snapZ + 36)

      // Cap simultaneous active AI ticks at <= 30 (prioritizing bosses, combat mobs, then closest)
      const aiEnemies =
        visibleEnemies.length <= 30
          ? visibleEnemies
          : [...visibleEnemies]
              .sort((a, b) => {
                const pa = a.role === 'boss' || a.isRift ? -100000 : a.aiState !== 'patrol' ? -50000 : 0
                const pb = b.role === 'boss' || b.isRift ? -100000 : b.aiState !== 'patrol' ? -50000 : 0
                const da = (pPos.x - a.x) ** 2 + (pPos.z - a.z) ** 2 + pa
                const db = (pPos.x - b.x) ** 2 + (pPos.z - b.z) ** 2 + pb
                return da - db
              })
              .slice(0, 30)

      // Enemy AI — delegated to AiController + BossController + ChunkManager (capped <= 30 active ticks)
      updateEnemiesAi(aiEnemies, dt, {
        ...this.createBossControllerContext(),
        inSafe: curZone.id === 0,
        playerDying: this.state.dying,
        playerInvuln: this.state.invuln,
        playerRadius: PLAYER_RADIUS,
        river: this.river,
        worldObstacles: this.worldObstacles,
        obstacleGrid: this.obstacleGrid,
        chunkManager: this.chunkManager,
        enemyPosScratch: this.enemyPosScratch,
        clearEnemyPendingAttack: (enemy) => this.clearEnemyPendingAttack(enemy),
        alertNearbyAllies: (source, radius) => this.alertNearbyAllies(source, radius),
        triggerPerfectDodge: (label) => this.triggerPerfectDodge(label),
        damagePlayer: (rawDmg) => this.damagePlayer(rawDmg),
        spawnEnemyProjectile: (enemy, dirX, dirZ, speed, dmg, colorHex, radius) =>
          this.spawnEnemyProjectile(enemy, dirX, dirZ, speed, dmg, colorHex, radius),
        spawnEnemyMeleeTelegraph: (enemy, range, arcAngle, colorHex) =>
          this.spawnEnemyMeleeTelegraph(enemy, range, arcAngle, colorHex),
        onBossRegen: (enemy) => {
          this.state.bossActive = enemy
          this.emit()
        },
      })

      // Zone 7 Lava Hazard for ground enemies: melt damage + shove out of the
      // basin (flying enemies like the Elder Wyvern hover safely overhead)
      for (const e of visibleEnemies) {
        if (e.dead || e.flying) continue
        if (
          Math.hypot(e.x - CALDERA_CENTER.x, e.z - CALDERA_CENTER.z) > 58 ||
          getTerrainHeight(e.x, e.z) > CALDERA_LAVA_Y - 0.02
        ) {
          continue
        }
        e.hp -= 16 * dt
        const repel = getCalderaLavaRepel(e.x, e.z)
        if (repel) {
          e.x += repel.x * 3.4 * dt
          e.z += repel.z * 3.4 * dt
          e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
        }
        const eBar = e.mesh.getObjectByName('hpFill')
        if (eBar) eBar.scale.x = Math.max(0.01, e.hp / e.maxHp)
        if (e.hp <= 0) this.handleEnemyKill(e)
      }

      // Pairwise enemy-to-enemy soft separation + player-enemy body separation + HP bar billboard (visible enemies ONLY!)
      for (let i = 0; i < visibleEnemies.length; i++) {
        const a = visibleEnemies[i]
        if (a.dead) continue
        // Cached HP bar group ref (zero recursive getObjectByName per frame)
        const barGroup =
          (a.mesh.userData.hpBarGroup as THREE.Object3D | undefined) ??
          a.mesh.getObjectByName('hpBarGroup')
        if (barGroup) {
          const distToP = Math.hypot(pPos.x - a.x, pPos.z - a.z)
          const maxBarDist = a.role === 'boss' ? 32 : 24
          const showBar =
            distToP <= maxBarDist && (a.hp < a.maxHp || distToP <= 15 || a.role === 'boss')
          barGroup.visible = showBar
          if (showBar) {
            barGroup.quaternion.copy(a.mesh.quaternion).invert().multiply(this.camera.quaternion)
          }
        }

        if (!a.flying) {
          for (let j = i + 1; j < visibleEnemies.length; j++) {
            const b = visibleEnemies[j]
            if (b.dead || b.flying) continue
            const sdx = b.x - a.x
            const sdz = b.z - a.z
            const minD = a.r + b.r + 0.15
            const d2 = sdx * sdx + sdz * sdz
            if (d2 < minD * minD && d2 > 0.0001) {
              const d = Math.sqrt(d2)
              const push = (minD - d) * 0.5
              const nx = sdx / d
              const nz = sdz / d
              a.x -= nx * push
              a.z -= nz * push
              b.x += nx * push
              b.z += nz * push
              a.mesh.position.set(a.x, getWalkableHeight(a.x, a.z) + 0.08, a.z)
              b.mesh.position.set(b.x, getWalkableHeight(b.x, b.z) + 0.08, b.z)
            }
          }
        }

        // Universal per-frame ground clamp: guarantees NO monster can EVER sink underground
        const safeGroundY = getWalkableHeight(a.x, a.z)
        a.mesh.position.set(a.x, a.flying ? safeGroundY + 1.15 : safeGroundY + 0.08, a.z)

        // Prevent player & enemy from overlapping (skip while player is dashing through)
        if (!dashing && !this.state.dying) {
          const pdx = pPos.x - a.x
          const pdz = pPos.z - a.z
          const minPD = a.r + PLAYER_RADIUS
          const pd2 = pdx * pdx + pdz * pdz
          if (pd2 < minPD * minPD && pd2 > 0.0001) {
            const pd = Math.sqrt(pd2)
            const overlap = minPD - pd
            const nx = pdx / pd
            const nz = pdz / pd
            const enemyShare = a.poise >= 0.9 ? 0 : 0.35
            const playerShare = 1 - enemyShare
            pPos.x += nx * overlap * playerShare
            pPos.z += nz * overlap * playerShare
            if (enemyShare > 0) {
              a.x -= nx * overlap * enemyShare
              a.z -= nz * overlap * enemyShare
              a.mesh.position.set(a.x, 0, a.z)
            }
            resolveCollisions(pPos, PLAYER_RADIUS, this.river, this.worldObstacles)
          }
        }
      }

      // Boss & Monster AoE Resolution (ground rings + fire breath cone)
      for (let i = this.aoeWarnings.length - 1; i >= 0; i--) {
        const a = this.aoeWarnings[i]
        a.timer -= dt
        const pct = Math.min(1, Math.max(0, 1 - a.timer / Math.max(0.01, a.maxTimer)))

        if (a.kind === 'breath' && a.dirX != null && a.dirZ != null) {
          a.emitAcc = (a.emitAcc || 0) + dt
          if (a.emitAcc >= 0.065) {
            a.emitAcc = 0
            const mouthX = a.fromX ?? a.x
            const mouthZ = a.fromZ ?? a.z
            const mouthY = a.fromY ?? 2.5
            this.spawnFireStream(mouthX, mouthY, mouthZ, a.dirX, a.dirZ, 6, 18)
          }
          const mat = (a.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial
          if (mat?.opacity != null) mat.opacity = 0.2 + pct * 0.42
        } else if (a.fillMesh) {
          a.fillMesh.scale.setScalar(Math.max(0.05, pct))
          const mat = a.fillMesh.material as THREE.MeshBasicMaterial
          if (mat?.opacity != null) mat.opacity = 0.18 + pct * 0.38
        } else {
          a.mesh.scale.setScalar(0.6 + pct * 0.4)
        }

        if (a.timer <= 0) {
          if (a.kind === 'breath' && a.dirX != null && a.dirZ != null && a.length) {
            const mouthX = a.fromX ?? a.x
            const mouthZ = a.fromZ ?? a.z
            const mouthY = a.fromY ?? 2.5
            this.spawnFireStream(mouthX, mouthY, mouthZ, a.dirX, a.dirZ, 28, 22)
            this.spawnParticles(a.x, 1.2, a.z, 0xef4444, 22)
            const pdx = pPos.x - mouthX
            const pdz = pPos.z - mouthZ
            const along = pdx * a.dirX + pdz * a.dirZ
            const lat = Math.hypot(pdx - a.dirX * along, pdz - a.dirZ * along)
            const halfWidth = 0.85 + (Math.max(0, along) / a.length) * 2.85
            if (along >= -0.4 && along <= a.length + 0.4 && lat <= halfWidth + PLAYER_RADIUS * 0.5) {
              if (this.state.invuln > 0) {
                this.triggerPerfectDodge('⚡ หลบไฟได้!')
              } else {
                this.damagePlayer(a.dmg)
                if (a.hitLabel) {
                  this.spawnFloatingText(pPos.x, 2.5, pPos.z, a.hitLabel, 'text-orange-400')
                }
              }
            }
          } else {
            this.spawnParticles(a.x, 0.7, a.z, a.fxColor ?? 0xf97316, 18)
            if (a.r >= 3.5) this.triggerCamShake(0.26)
            if (Math.hypot(pPos.x - a.x, pPos.z - a.z) < a.r + PLAYER_RADIUS * 0.35) {
              if (this.state.invuln > 0) {
                this.triggerPerfectDodge('⚡ หลบได้!')
              } else {
                this.damagePlayer(
                  a.dmg,
                  a.knockback ? { fromX: a.x, fromZ: a.z, force: a.knockback } : undefined,
                )
                if (a.hitLabel) {
                  this.spawnFloatingText(pPos.x, 2.5, pPos.z, a.hitLabel, 'text-amber-300')
                }
              }
            }
          }
          this.disposeObject3D(a.mesh)
          this.aoeWarnings.splice(i, 1)
        }
      }

      // Physical World Drops: bounce physics, hover/spin, magnetic pickup & full-bag persistence
      for (let i = this.worldDrops.length - 1; i >= 0; i--) {
        const d = this.worldDrops[i]
        d.age += dt

        // Arc bounce until settled on ground
        if (d.y > 0.48 || d.vy > 0) {
          d.x += d.vx * dt
          d.z += d.vz * dt
          d.y += d.vy * dt
          d.vy -= 18 * dt
          if (d.y <= 0.48) {
            d.y = 0.48
            if (Math.abs(d.vy) > 1.8) {
              d.vy = -d.vy * 0.35
              d.vx *= 0.5
              d.vz *= 0.5
            } else {
              d.vy = 0
              d.vx = 0
              d.vz = 0
            }
          }
        }

        const dx = pPos.x - d.x
        const dz = pPos.z - d.z
        const dist = Math.hypot(dx, dz)

        // Magnetic pull for gold & HP orbs, and for items ONLY when they actually fit in the bag!
        const itemFits = d.kind !== 'item' || (!!d.item && this.canFitItemInPack(d.item))
        const magnetR = d.kind === 'item' ? 2.8 : 4.8
        const pickupR = d.kind === 'item' ? 1.35 : 1.25
        if (!this.state.dying && d.age > 0.25 && itemFits && dist < magnetR && dist > 0.01) {
          const pullSpd = d.kind === 'item' ? 11 : 16
          d.x += (dx / dist) * pullSpd * dt
          d.z += (dz / dist) * pullSpd * dt
        }
        // Reset per-drop warn flag only after player walks away from it
        if (d.kind === 'item' && d.nextWarnAt && dist > 3.2) {
          d.nextWarnAt = 0
        }

        const groundY = getTerrainHeight(d.x, d.z)
        const hoverY = groundY + d.y + (d.vy === 0 ? Math.sin(tSec * 4.2 + i) * 0.14 : 0)
        d.mesh.position.set(d.x, hoverY, d.z)
        d.mesh.rotation.y += dt * (d.kind === 'item' ? 1.8 : 2.8)

        let collected = false
        if (!this.state.dying && d.age > 0.22 && dist < pickupR) {
          if (d.kind === 'gold') {
            const gain = d.amount || 5
            this.state.gold += gain
            this.audio.play('coin')
            this.spawnFloatingText(d.x, 1.7, d.z, `+${gain} G`, 'text-amber-300')
            this.emit()
            collected = true
          } else if (d.kind === 'hp_orb') {
            const heal = d.amount || 25
            this.state.hp = Math.min(this.state.maxHp, this.state.hp + heal)
            this.audio.play('loot')
            this.spawnParticles(pPos.x, 1.2, pPos.z, 0xf43f5e, 8)
            this.spawnFloatingText(pPos.x, 2.2, pPos.z, `+${heal} HP`, 'text-rose-300 font-bold')
            this.emit()
            collected = true
          } else if (d.kind === 'item' && d.item) {
            if (itemFits) {
              const res = this.addItemToPlayerPack(d.item, true)
              if (res.ok) {
                this.persistWalletProfile()
                this.audio.play(
                  d.item.rarity === 'mythic' || d.item.rarity === 'epic' ? 'levelup' : 'loot',
                )
                this.spawnParticles(d.x, 1.1, d.z, this.rarityBeamColor(d.item.rarity), 12)
                this.spawnFloatingText(
                  pPos.x,
                  2.5,
                  pPos.z,
                  `${d.item.icon || '🎒'} ${d.item.name}`,
                  this.rarityFeedColor(d.item.rarity),
                )
                this.pushFeed(
                  `🎒 เก็บได้ ${d.item.icon || ''} ${d.item.name} — สวมใส่ [I] หรือตั้งขาย KUB [B] ได้เลย!`,
                  this.rarityFeedColor(d.item.rarity),
                )
                this.emit()
                collected = true
              }
            } else if (!d.nextWarnAt && now >= this.lastBagFullWarnAt) {
              d.nextWarnAt = 1
              this.lastBagFullWarnAt = now + 10000
              this.pushFeed(
                `กระเป๋าเต็ม! ${d.item.name} ยังวางอยู่บนพื้น — กด [H] กลับบ้านไปฝากคลัง หรือกด [I] เคลียร์ช่อง`,
                'text-[#e5989b]',
              )
            }
          }
        }

        if (collected || d.age >= d.maxAge) {
          this.disposeObject3D(d.mesh)
          this.worldDrops.splice(i, 1)
        }
      }

      // Tick enemy hit-flash timers
      if (this.enemyFlashTimers.size > 0) {
        for (const [id, rem] of this.enemyFlashTimers.entries()) {
          const next = rem - dt
          if (next <= 0) {
            this.enemyFlashTimers.delete(id)
            const target = this.enemies.find((en) => en.id === id)
            if (target) this.restoreEnemyFlash(target)
          } else {
            this.enemyFlashTimers.set(id, next)
          }
        }
      }

      // Dynamic World Event Countdown
      if (this.state.activeEvent) {
        this.state.activeEvent.timeLeft -= dt
        const sec = Math.max(0, Math.ceil(this.state.activeEvent.timeLeft))
        if (sec !== this.lastEventSec) {
          this.lastEventSec = sec
          this.emit()
        }
        if (this.state.activeEvent.timeLeft <= 0) this.clearWorldEvent()
      } else {
        this.state.eventTimer -= dt
        if (this.state.eventTimer <= 0) this.triggerMythrilMeteorEvent()
      }
    }

    // Character animation mixers: ONLY tick visible or dying enemies (0 CPU cost for sleeping mobs)
    this.playerAnim?.tick(dt)
    this.playerMixer?.update(dt)
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (!e.dead && !e.mesh.visible) continue
      const eAnim = e.mesh.userData.anim as AnimController | undefined
      const eMixer = e.mesh.userData.mixer as THREE.AnimationMixer | undefined
      if (e.dead) {
        e.despawnIn = (e.despawnIn || 0) - dt
        eAnim?.tick(dt)
        eMixer?.update(dt)
        if (e.despawnIn <= 0) {
          e.mesh.parent?.remove(e.mesh)
          this.enemies.splice(i, 1)
        }
        continue
      }
      eAnim?.tick(dt)
      eMixer?.update(dt)
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.vy -= 14 * dt
      p.life -= dt
      p.mesh.scale.setScalar(Math.max(0.01, p.life * 1.5))
      if (p.life <= 0) {
        this.scene.remove(p.mesh)
        this.particles.splice(i, 1)
      }
    }

    // Stationary Melee Slash Arcs (fade out right where the swing occurred)
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const s = this.slashArcs[i]
      s.life -= dt
      const t = Math.max(0, s.life / s.maxLife)
      const mat = s.mesh.material as THREE.MeshBasicMaterial
      mat.opacity = t * 0.62
      s.mesh.scale.setScalar(1 + (1 - t) * 0.14)
      if (s.life <= 0) {
        this.scene.remove(s.mesh)
        s.mesh.geometry.dispose()
        mat.dispose()
        this.slashArcs.splice(i, 1)
      }
    }

    this.vfxManager.update(dt)

    // Smooth Zoom-Aware Follow Camera
    const zoomT = Math.max(
      0,
      Math.min(1, (this.camZoom - CAM_ZOOM_MIN) / (CAM_ZOOM_MAX - CAM_ZOOM_MIN)),
    )
    const heightMul = 0.28 + zoomT * 0.64
    const backMul = 1.12 - zoomT * 0.34
    const lookY = 1.55 * (1 - zoomT)
    if (!this.camFollowReady) {
      this.camFollow.copy(this.playerGroup.position)
      this.camFollowReady = true
    } else {
      const k = 1 - Math.exp(-14 * dt)
      this.camFollow.x += (this.playerGroup.position.x - this.camFollow.x) * k
      this.camFollow.y += (this.playerGroup.position.y - this.camFollow.y) * k
      this.camFollow.z += (this.playerGroup.position.z - this.camFollow.z) * k
    }
    let shakeX = 0
    let shakeY = 0
    if (this.camShake > 0.005) {
      shakeX = (Math.random() - 0.5) * this.camShake
      shakeY = (Math.random() - 0.5) * this.camShake * 0.7
      this.camShake *= Math.exp(-16 * dt)
    } else {
      this.camShake = 0
    }
    this.camera.position.set(
      this.camFollow.x + shakeX,
      this.camFollow.y + Math.max(1.8, this.camZoom * heightMul) + shakeY,
      this.camFollow.z + this.camZoom * backMul,
    )
    this.camera.lookAt(this.camFollow.x, this.camFollow.y + lookY, this.camFollow.z)

    // Proximity POIs: far = hidden, soft = marker, close = prompt (nearest interact wins)
    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    let nearestInteract: WorldLabelEntry | null = null
    let nearestInteractD = Infinity
    for (const l of this.worldLabels) {
      if (l.kind !== 'interact') continue
      const ip = l.interactPos ?? l.pos
      const d = Math.hypot(ip.x - px, ip.z - pz)
      if (d <= l.radius && d < nearestInteractD) {
        nearestInteract = l
        nearestInteractD = d
      }
    }

    for (const l of this.worldLabels) {
      if (!l.el) continue
      const ip = l.interactPos ?? l.pos
      const d = Math.hypot(ip.x - px, ip.z - pz)
      const leavePad = 1.4
      let want: 0 | 1 | 2 = 0
      if (l.kind === 'landmark') {
        if (d <= l.softRadius) want = 2
        else if ((l.showLevel || 0) > 0 && d <= l.softRadius + leavePad) want = 2
      } else {
        if (d <= l.radius) want = nearestInteract === l ? 2 : 1
        else if (d <= l.softRadius) want = 1
        else if ((l.showLevel || 0) > 0 && d <= l.softRadius + leavePad) want = 1
      }

      const v = l.pos.clone().project(this.camera)
      const onScreen =
        this.state.started &&
        !this.state.paused &&
        !this.activeModal &&
        want > 0 &&
        v.z < 1 &&
        Math.abs(v.x) < 1.15 &&
        Math.abs(v.y) < 1.15

      if (!onScreen) {
        if (l.showLevel !== 0) {
          l.showLevel = 0
          l.el.style.display = 'none'
        }
        continue
      }

      if (l.showLevel !== want) {
        l.showLevel = want
        const isPrompt = want === 2
        const isMarker = want === 1
        const clickable = !!l.onInteract
        l.el.className = `world-poi world-poi--${l.kind}${isMarker ? ' world-poi--marker' : ''}${
          isPrompt ? ' world-poi--prompt' : ''
        }${clickable ? ' world-poi--clickable' : ''}`
        if (l.kind === 'landmark') {
          l.el.replaceChildren()
          const title = document.createElement('span')
          title.className = 'world-poi__title'
          title.textContent = l.title
          l.el.appendChild(title)
        } else if (isMarker) {
          l.el.replaceChildren()
          const dot = document.createElement('span')
          dot.className = 'world-poi__dot'
          dot.setAttribute('aria-hidden', 'true')
          l.el.appendChild(dot)
        } else {
          l.el.replaceChildren()
          const key = document.createElement('span')
          key.className = 'world-poi__key'
          key.textContent = l.hotkey
          const copy = document.createElement('span')
          copy.className = 'world-poi__copy'
          const title = document.createElement('span')
          title.className = 'world-poi__title'
          title.textContent = l.title
          const action = document.createElement('span')
          action.className = 'world-poi__action'
          action.textContent = l.action
          copy.append(title, action)
          l.el.append(key, copy)
        }
        l.el.style.display = 'flex'
        l.el.style.opacity = isMarker ? '0.72' : '1'
      }

      l.el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`
      l.el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`
    }

    // 3D Foot Compass Chevron (r = 1.6u orbiting feet) & Soft Golden Vertical Beacon (< 65u)
    if (this.state.started) {
      const qsComp = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
      const compTarget = qsComp.compassEnabled ? resolveQuestTargetCoords(qsComp) : null
      if (compTarget) {
        if (!this.footCompassMesh) {
          const geo = new THREE.ConeGeometry(0.28, 0.72, 3)
          geo.rotateX(Math.PI / 2)
          this.footCompassMesh = new THREE.Mesh(
            geo,
            new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85, depthWrite: false }),
          )
          this.scene.add(this.footCompassMesh)
        }
        const dx = compTarget.x - this.playerGroup.position.x
        const dz = compTarget.z - this.playerGroup.position.z
        const dist = Math.hypot(dx, dz)
        if (dist > 3.5) {
          const ang = Math.atan2(dx, dz)
          this.footCompassMesh.visible = true
          this.footCompassMesh.position.set(
            this.playerGroup.position.x + Math.sin(ang) * 1.6,
            this.playerGroup.position.y + 0.32,
            this.playerGroup.position.z + Math.cos(ang) * 1.6,
          )
          this.footCompassMesh.rotation.y = ang
        } else {
          this.footCompassMesh.visible = false
        }
        if (dist < 65 && dist > 3.0) {
          if (!this.questBeaconMesh) {
            this.questBeaconMesh = new THREE.Mesh(
              new THREE.CylinderGeometry(0.22, 0.55, 22, 10, 1, true),
              new THREE.MeshBasicMaterial({
                color: 0xfbbf24,
                transparent: true,
                opacity: 0.22,
                side: THREE.DoubleSide,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
              }),
            )
            this.scene.add(this.questBeaconMesh)
          }
          this.questBeaconMesh.visible = true
          this.questBeaconMesh.position.set(compTarget.x, getWalkableHeight(compTarget.x, compTarget.z) + 11, compTarget.z)
        } else if (this.questBeaconMesh) {
          this.questBeaconMesh.visible = false
        }
      } else {
        if (this.footCompassMesh) this.footCompassMesh.visible = false
        if (this.questBeaconMesh) this.questBeaconMesh.visible = false
      }
    }

    // Throttle minimap redraws to ~12 Hz (every 85ms) instead of 60 Hz
    if (this.state.started && this.domRefs.minimapCanvas && now - this.lastMinimapDraw >= 85) {
      this.lastMinimapDraw = now
      const qsMini = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
      const questTarget = resolveQuestTargetCoords(qsMini)
      drawMinimap(this.domRefs.minimapCanvas, {
        river: this.river,
        resourceNodes: this.resourceNodes,
        enemies: this.enemies,
        questIndex: this.state.questIndex,
        activeEvent: this.state.activeEvent,
        playerX: this.playerGroup.position.x,
        playerZ: this.playerGroup.position.z,
        playerYaw: this.playerGroup.rotation.y,
        discoveredWaystones: this.discoveredWaystones,
        questTarget,
      })
    }

    this.renderer.render(this.scene, this.camera)
  }

  private readonly onBeforeUnload = (): void => {
    this.persistWalletProfile()
  }

  public dispose(): void {
    if (this.disposed) return
    this.persistWalletProfile()
    this.disposed = true

    if (this.rafId) window.cancelAnimationFrame(this.rafId)
    for (const id of this.activeTimeouts) window.clearTimeout(id)
    this.activeTimeouts.clear()

    window.removeEventListener('beforeunload', this.onBeforeUnload)
    window.removeEventListener('storage', this.onStorageSync)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('mousemove', this.onMouseMove)
    window.removeEventListener('mousedown', this.onMouseDown)
    window.removeEventListener('mouseup', this.onMouseUp)
    window.removeEventListener('wheel', this.onWheel)
    window.removeEventListener('resize', this.onResize)
    this.canvas.removeEventListener('contextmenu', this.onContextMenu)
    this.canvas.removeEventListener('touchstart', this.onCanvasTouchStart)
    this.canvas.removeEventListener('touchmove', this.onCanvasTouchMove)
    this.canvas.removeEventListener('touchend', this.onCanvasTouchEnd)

    for (const d of this.worldDrops) this.disposeObject3D(d.mesh)
    this.worldDrops.length = 0
    this.enemyFlashTimers.clear()
    for (const l of this.worldLabels) l.el?.remove()
    this.worldLabels.length = 0

    this.combatVfx.dispose()
    this.vfxManager.dispose()
    this.groundDecalTex?.dispose()
    this.waterMat.dispose()
    this.riverWaterMat.dispose()
    this.trunkMat.dispose()
    this.textures.dispose()
    this.audio.dispose()
    this.renderer.dispose()
    this.listeners.clear()
  }
}
