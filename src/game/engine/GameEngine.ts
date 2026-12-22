import * as THREE from 'three'
import { surfaceAt } from '@/game/audio/surface'
import { HERO_STEP } from '@/game/audio/cues'
import { SOUND_IDS } from '@/game/audio/bank'
import { ParticlePool } from '@/game/rendering/vfx/ParticlePool'
import { isSharedGpuResource } from '@/game/rendering/sharedGpuResources'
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
import { emitFeedNotice } from '@/game/systems/notice'
import { KEY_LABEL } from '@/game/config/keybinds'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { getSiteSlots, type HarvestBand, type HarvestSite } from '@/game/data/harvestSites'
import { QUEST_CHAIN } from '@/game/data/quests'
import {
  ensureQuestSystem,
  resolveQuestTargetCoords,
} from '@/game/systems/QuestManager'
import { createDefaultAdapters, type GameAdapters } from '@/game/adapters'
import {
  calcXpNext,
  MAX_PLAYER_LEVEL,
} from '@/game/combat/DamageFormula'
import { updateEnemiesAi } from '@/game/ai/AiController'
import { type BossControllerContext } from '@/game/ai/BossController'
import { ChunkManager, worldToChunk } from '@/game/world/ChunkManager'
import {
  BIOME_ROSTER,
  VISTA_REVEAL_R,
  VISTA_XP_MULT,
  VISTAS,
  FRONTIER_ENEMY_SPAWNS,
  type FrontierEnemySpawn,
  getRoadDistance,
  HOME_INTERACT_RADIUS,
  HOME_POS,
  HOME_SPAWN,
  HUB_SPAWN,
  WAYSTONES,
  WORLD_HALF,
  getZoneAt,
  ZONES,
} from '@/game/data/zones'
import { rollAffixesForItem } from '@/game/economy/AffixGenerator'
import { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import * as CombatCtrl from '@/game/engine/CombatController'
import * as HeavyCtrl from '@/game/engine/HeavyAttacks'
import * as DevCheatsCtrl from '@/game/engine/DevCheatsController'
import * as ForgeCtrl from '@/game/engine/ForgeController'
import * as ForgingCtrl from '@/game/engine/ForgingController'
import * as GatheringCtrl from '@/game/engine/GatheringController'
import * as LootCtrl from '@/game/engine/LootController'
import * as MarketCtrl from '@/game/engine/MarketController'
import * as RiftCtrl from '@/game/engine/RiftController'
import * as StorageCtrl from '@/game/engine/StorageController'
import * as WorldPoiCtrl from '@/game/engine/WorldPoiController'
import * as FrameSim from '@/game/engine/FrameSimulation'
import * as InputCtrl from '@/game/engine/InputController'
import * as QuestEngineCtrl from '@/game/engine/QuestEngineController'
import * as SpawnCtrl from '@/game/engine/SpawnController'
import { PersistenceController } from '@/game/engine/PersistenceController'
import * as SnapBuilder from '@/game/engine/SnapshotBuilder'
import { SnapshotStore } from '@/game/engine/SnapshotStore'
import { applyEquipmentToCharacter } from '@/game/rendering/equipmentVisuals'
import { CombatVfxManager } from '@/game/rendering/combatVfx'
import { LightBudgetManager } from '@/game/rendering/LightBudgetManager'
import { WorldScene } from '@/game/rendering/world/WorldScene'
import { VfxManager } from '@/game/rendering/vfx/VfxManager'
import { VfxTextureBank } from '@/game/rendering/vfx/VfxTextureBank'
import { drawMinimap, drawWorldMapCanvas, warmTopographicAtlasFromCache } from '@/game/rendering/mapRenderer'
import { loadCachedTerrainSplats } from '@/game/rendering/world/TerrainShader'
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
import { GROUND_STOCK, huntStockLeft, huntStockMinutes } from '@/game/economy/huntStock'
import { applyBand, PackRespawner, type PackHost } from '@/game/engine/PackRespawner'
import {
  bossRespawnKey,
  isBossOnRespawnTimer,
  parseBossRespawnKey,
  scheduleBossRespawn,
} from '@/game/engine/bossRespawn'
import { FogOfWar } from '@/game/world/FogOfWar'
import {
  CALDERA_CENTER,
  getTerrainHeight,
  getWalkableHeight,
  raymarchTerrain,
  setHeightmapRiver,
} from '@/game/world/Heightmap'
import { AudioSynth, type AudioVolumes } from '@/game/systems/audio'
import { stepRage } from '@/game/combat/rage'
import { HeroAnimator, RUN_CYCLE_SPD, stillMotion, WALK_CYCLE_SPD, type HeroMotion } from '@/game/engine/HeroAnimator'
import { HERO_GAIT_SET, WEAPON_ARM_SET } from '@/game/data/heroGaits'
import { WEAPON_STANCES } from '@/game/combat/weaponStances'
import { resolveWeaponCombatProfile, type WeaponKind } from '@/game/combat/weaponProfiles'
import { ClassSkills } from '@/game/engine/ClassSkills'
import {
  SHARED_MARKET_STORAGE_KEY,
  type WalletPlayerSave,
  readSharedMarket,
  readWalletSave,
  shortAddress,
  writeSharedMarket,
} from '@/config/economy'
import {
  applyClassSelection,
  createInitialGameState,
  rememberClass,
  syncEquippedWeaponRef,
} from '@/game/systems/state'
import {
  computePlayerStats,
  getActiveSetBonuses,
  getPlayerAps,
  getPlayerMaxHp,
  getPlayerSpeed,
} from '@/game/systems/stats'
import {
  addItemToGrid,
  findFreeSpot,
} from '@/game/systems/tetris'
import type {
  AnimController,
  AnimatedProp,
  AoeWarning,
  ClassId,
  DevCheatFlags,
  EnemyEntity,
  EnemyType,
  EquipmentSlotId,
  FeedEntry,
  GameState,
  GameUISnapshot,
  ItemInstance,
  MapLayerFlags,
  MapViewTransform,
  MasteryPerkKey,
  MarketCurrency,
  MarketFilter,
  MarketTab,
  MaterialKey,
  ModalId,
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
import { moveWithCollisions, resolveCollisions, settleOnGround } from './collision'
import { findOpenGround, isGroundBlocked } from '@/game/world/groundBlock'
import {
  clearEnemyMeshPool,
  createEnemyEntity,
  ENEMY_CONFIGS,
  releaseEnemyMesh,
  createResourceNodeEntity,
  createTreasureChestEntity,
} from './entities'
import { InkOutlineRenderer } from '@/game/rendering/style/InkOutlineRenderer'
import { QUALITY_PRESETS, resolveQualityTier, type QualityTier } from '@/game/rendering/qualityTier'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'

export interface GameEngineDomRefs {
  worldUiLayer: HTMLDivElement | null
  hurtVignette: HTMLDivElement | null
  minimapCanvas: HTMLCanvasElement | null
  coordsEl: HTMLSpanElement | null
  dashFillEl: HTMLDivElement | null
}

export interface PerfStatsSnapshot {
  fps: number
  avgMs: number
  maxSpikeMs: number
  drawCalls: number
  programs: number
  /** Main-thread time spent inside one rendered frame (simulation + render submit), ms. */
  cpuMs: number
  pixelRatio: number
  qualityTier: QualityTier
  /** 1 = every display refresh; 2 = every other refresh (120 Hz screens held at 60 fps). */
  refreshDivisor: number
  enemiesAlive: number
  enemiesVisible: number
  geometries: number
  textures: number
}

export interface PreviewHelpers {
  cloneChar: (key: string) => ClonedCharacter | null
  cloneWeaponModel: (key: string) => THREE.Object3D | null
  sharedRigAnimations: THREE.AnimationClip[]
  assetsReady: boolean
}

/** Clips of a player model with its own skeleton (Riftborn knight and warrior). */
const OWN_RIG_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['Idle'],
  idle_bow: ['Idle'],
  idle_2h: ['Idle'],
  walk: ['Walk'],
  sprint: ['Run'],
  dash: ['Run'],
  melee: ['Slash'],
  melee_blade: ['Slash'],
  melee_combo1: ['Slash'],
  melee_combo2: ['Backslash'],
  melee_combo3: ['Cleave'],
  melee_stab: ['Stab'],
  melee_axe: ['Cleave'],
  melee_unarmed: ['Punch'],
  block_bash: ['Bash'],
  cast_raise: ['Cast'],
  cast_shoot: ['Release'],
  shoot: ['Release'],
  shoot_bow: ['Release'],
  shoot_magic: ['Release'],
  spin: ['Spin'],
  jump_leap: ['Leap'],
  skill_charge: ['Charge'],
  skill_bulwark: ['Bulwark'],
  skill_sunburst: ['Sunburst'],
  skill_skyfall: ['Skyfall'],
  dodge_back: ['Dodge'],
  hit: ['Hit'],
  death: ['Death'],
  interact: ['Interact'],
}

const CAM_ZOOM_MIN = 5.5
const CAM_ZOOM_MAX = 40
/**
 * Gait tuning vs world scale (character ~1.9u, world 960u). Base speed ~12.2u/s (getPlayerSpeed):
 *   walk 0.36 -> ~4.4u/s (~2.3 body-heights/s), run 0.72 -> ~8.8u/s (~4.6 heights/s),
 *   road run +25% -> ~11u/s, dash 2.4 -> ~29u/s burst (unchanged distance).
 * Crossing the 700u southern island takes ~80s running (~65s on a road); monsters chase at
 * 3.3-6.5u/s, so running out-paces all of them while walking roughly matches the slow ones.
 */
const MOVE_WALK_MULT = 0.36
const MOVE_RUN_MULT = 0.72
const MOVE_DASH_MULT = 2.4
const ROAD_RUN_MULT = 1.25
const PLAYER_RADIUS = 0.65

type SnapshotListener = (snapshot: GameUISnapshot) => void

export class GameEngine {
  public readonly state: GameState
  public readonly adapters: GameAdapters = createDefaultAdapters()
  private readonly obstacleGrid = new SpatialHashGrid<WorldObstacle>(8)
  private readonly chunkManager = new ChunkManager()
  private readonly lightBudget = new LightBudgetManager(58)
  public readonly snapshotStore: SnapshotStore
  private readonly persistence: PersistenceController

  // Reusable per-frame hosts (eliminates 60Hz object allocations in animate())
  private readonly cachedFrameSimHost: FrameSim.FrameSimHost
  private readonly cachedZoneHazardHost: Parameters<typeof FrameSim.stepZoneHazardsAndDiscoveries>[0]
  private readonly cachedVfxCamHost: Parameters<typeof FrameSim.stepVfxAndCamera>[0]
  private readonly cachedBossCtx: BossControllerContext
  private readonly cachedAiCtx: Parameters<typeof updateEnemiesAi>[2]

  // Minimap dirty tracking + rolling 2s Perf Stats
  private lastMiniX = Number.NaN
  private lastMiniZ = Number.NaN
  private lastMiniYaw = Number.NaN
  private lastMiniEventSec = -1
  private isPlayerMovingFast = false
  private readonly frameTimesMs: number[] = []
  private readonly frameTimestampsMs: number[] = []
  private lastFrameTimestamp = 0
  // Graphics tier: sets the pixel-ratio / MSAA / shadow-map ceilings the scaler works under
  private qualityTier: QualityTier = resolveQualityTier('auto')
  // Adaptive resolution: trades pixel ratio for frame time so slow GPUs stay playable
  private maxPixelRatio = Math.min(
    typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    QUALITY_PRESETS[this.qualityTier].maxPixelRatio,
  )
  private pixelRatioCeiling = this.maxPixelRatio
  // Frame pacing: high-refresh screens (120/144/240 Hz) render every Nth refresh so the game holds
  // ~60 fps instead of doing 2-4x the simulation + GPU work for the same gameplay (dt-based sim).
  private lastRafAt = 0
  private rafIntervalEma = 1000 / 60
  private rafSkipCounter = 0
  private refreshDivisor = 1
  // While a modal is open the simulation is paused and the world sits behind a 72% dark, blurred
  // <dialog> backdrop, so the scene is only redrawn a few times per second.
  private lastModalRenderAt = 0
  // Thermal guard (Auto graphics only): a device that keeps missing its frame budget for ~30 s
  // (typically an iPad heating up and throttling) steps down one tier for the rest of the session.
  private qualityAuto = true
  private readonly slowCheckTimes: number[] = []
  private lastAutoTierDropAt = 0
  private prevFrameModalIdle = false
  private cpuFrameMsEma = 0
  private lastResCheck = 0
  private cachedTickStats: ReturnType<typeof computePlayerStats> | null = null
  private cachedTickStatsAt = 0
  private lastResDropAt = 0
  private lastResRaiseAt = 0
  private readonly propInstancer = new PropInstancer()
  private readonly discoveredWaystones = new Set<string>(['ws_sunhaven'])
  private readonly fogOfWar = new FogOfWar()
  private readonly packs = new PackRespawner()
  private fogMistMesh: THREE.Mesh | null = null
  private lastFogX = Number.NaN
  private lastFogZ = Number.NaN
  private readonly devCheats: DevCheatFlags = {
    godMode: false,
    noCooldown: false,
    oneHitKill: false,
    skillsInTown: false,
    ghostMode: false,
    revealMap: false,
  }
  private ghostY = 0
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
  protected readonly targetFogColor = new THREE.Color(0x8bc6e8)
  protected readonly targetSunColor = new THREE.Color(0xfff1cf)
  protected readonly targetHemiSky = new THREE.Color(0xdff4ff)
  protected readonly targetHemiGround = new THREE.Color(0x4b6b3c)
  protected readonly targetAmbientParticleColor = new THREE.Color(0xfef08a)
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
    kind: 'holy'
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
  private readonly skills: ClassSkills
  private readonly assets: AssetLibrary
  private readonly audio = new AudioSynth()
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly inkOutline: InkOutlineRenderer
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
  private readonly aimCenterScratch = new THREE.Vector3()
  private readonly aimClosestScratch = new THREE.Vector3()
  private readonly aiSortScratch: EnemyEntity[] = []
  private dashDirX = 0
  private dashDirZ = 1
  private playerKbX = 0
  private playerKbZ = 0
  private camZoom = 24
  private camZoomTarget = 24
  private cameraMode: 'isometric' | 'third_person' = 'third_person'
  private thirdPersonYaw = 0
  private thirdPersonPitch = 0.34
  private thirdPersonDist = 8.5
  protected camFollowReady = false

  private readonly worldObstacles: WorldObstacle[] = []
  private readonly animatedProps: AnimatedProp[] = []
  protected lavaBurnAcc = 0
  private readonly worldLabels: WorldLabelEntry[] = []
  private readonly resourceNodes: ResourceNode[] = []
  private readonly treasureChests: TreasureChest[] = []
  private readonly enemies: EnemyEntity[] = []
  private readonly projectiles: ProjectileEntity[] = []
  protected readonly slashArcs: Array<{ mesh: THREE.Mesh; life: number; maxLife: number }> = []
  private readonly aoeWarnings: AoeWarning[] = []
  private readonly particlePool: ParticlePool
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
  protected killStreak = 0
  private killStreakTimer = 0
  private combatIdleTimer = 0
  private perfectDodgeBuff = 0
  protected lastBagFullWarnAt = 0
  protected mythicHitCounter = 0
  private hpRegenAcc = 0
  private footstepTimer = 0
  private ambienceCheckTimer = 0
  protected riftArenaRing: THREE.Mesh | null = null
  protected footCompassMesh: THREE.Mesh | null = null
  protected questBeaconMesh: THREE.Mesh | null = null
  private unbindInput: (() => void) | null = null
  protected savedNormalFogColor: number | null = null
  protected savedNormalFogDensity: number | null = null

  private readonly playerGroup = new THREE.Group()
  private playerModelRoot: THREE.Object3D | null = null
  private playerLegL: THREE.Mesh | null = null
  private playerLegR: THREE.Mesh | null = null
  private playerMixer: THREE.AnimationMixer | null = null
  /** Clips of a hero on the Riftborn rig and the weapon they are set up for; null for KayKit heroes */
  private playerClips: { clips: THREE.AnimationClip[]; base: Record<string, THREE.AnimationAction>; kind: WeaponKind | null } | null = null
  private playerAnim: AnimController | null = null
  private playerAnimIdleDelay = 0
  private readonly playerMotion: HeroMotion = stillMotion()
  /** Where the body visibly points: it turns toward playerGroup's yaw instead of snapping to it */
  private bodyYaw = 0
  private bodyRoll = 0
  private lastFacingYaw = 0
  private groundDecalTex: THREE.CanvasTexture | null = null

  private readonly keys: Record<string, boolean> = Object.create(null)
  private mouseDown = false
  private virtualMoveX = 0
  private virtualMoveZ = 0
  private skillAimDir: { x: number; z: number } | null = null
  private virtualSprint = false
  private virtualAttack = false
  private bufferedTouchAttack: { dirX: number; dirZ: number; hasDir: boolean; expiresAt: number } | null = null
  private touchMode = false
  private touchAimIndicator: THREE.Group | null = null
  private touchAimArrowMat: THREE.MeshBasicMaterial | null = null
  protected pinchLastDist: number | null = null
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
  protected pendingBuildingClick: WorldLabelEntry | null = null
  private revision = 0

  private rafId = 0
  private floatingTextRafId = 0
  private floatingTextLastNow = 0
  /** Finished popup elements, hidden and kept in the layer for reuse (no DOM create/remove per hit). */
  private readonly floatingTextPool: HTMLDivElement[] = []
  private lastDashFillHeight = ''
  private readonly floatingProj = new THREE.Vector3()
  private readonly activeFloatingTexts: Array<{
    el: HTMLDivElement
    wx: number
    wy: number
    wz: number
    vx: number
    vy: number
    vz: number
    gravity: number
    elapsed: number
    duration: number
    tiltDeg: number
    peakScale: number
    restScale: number
    punch: boolean
  }> = []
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
      // The scene renders into InkOutlineRenderer's own MSAA target; the default framebuffer only
      // receives one full-screen quad, so a second MSAA backbuffer would be pure waste.
      antialias: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(this.maxPixelRatio)
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.04
    // Ink lines stay on characters/monsters/NPCs (inverted hull); the pass only paints the sky
    this.inkOutline = new InkOutlineRenderer(this.renderer, { edges: false })
    this.inkOutline.setSamples(this.samplesForRatio(this.renderer.getPixelRatio()))

    this.scene = new WorldScene()
    this.vfxManager = new VfxManager(this.scene)
    this.particlePool = new ParticlePool(this.scene)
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
    this.sunLight.shadow.mapSize.width = QUALITY_PRESETS[this.qualityTier].shadowMapSize
    this.sunLight.shadow.mapSize.height = QUALITY_PRESETS[this.qualityTier].shadowMapSize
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

    this.lightBudget.attachToScene(this.scene)

    this.snapshotStore = new SnapshotStore(this.getSnapshot())
    this.persistence = new PersistenceController({
      state: this.state,
      playerGroup: this.playerGroup,
      adapters: this.adapters,
    })

    this.skills = new ClassSkills(
      this.getCombatHost(),
      this.bindHost((self) => ({
        get scene() { return self.scene },
        get assets() { return self.assets },
        get playerPos() { return self.playerGroup.position },
        get camera() { return self.camera },
        get vfxManager() { return self.vfxManager },
        get classId() { return self.state.classId },
        get enemies() { return self.enemies },
        get river() { return self.river },
        get worldObstacles() { return self.worldObstacles },
        get obstacleGrid() { return self.obstacleGrid },
        spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
      })),
    )
    this.cachedFrameSimHost = this.getFrameSimHost()
    this.cachedBossCtx = this.createBossControllerContext()
    this.cachedAiCtx = {
      ...this.cachedBossCtx,
      inSafe: true,
      playerDying: false,
      playerInvuln: 0,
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
      tauntTarget: (enemy) => this.skills.allies.tauntTarget(enemy),
      damageAlly: (ally, rawDmg) => this.skills.allies.damage(ally, rawDmg),
      onBossRegen: (enemy) => {
        this.state.bossActive = enemy
        this.emitHud()
      },
    }
    this.cachedZoneHazardHost = this.bindHost((self) => ({
      state: self.state,
      playerGroup: self.playerGroup,
      adapters: self.adapters,
      audio: self.audio,
      discoveredWaystones: self.discoveredWaystones,
      get lavaBurnAcc() { return self.lavaBurnAcc },
      set lavaBurnAcc(v) { self.lavaBurnAcc = v },
      damagePlayer: (a) => self.damagePlayer(a),
      spawnParticles: (x, y, z, c, n) => self.spawnParticles(x, y, z, c, n),
      pushFeed: (m, c) => self.pushFeed(m, c),
      persistWalletProfile: () => self.persistWalletProfile(),
      emit: () => self.emit(),
    }))
    this.cachedVfxCamHost = this.bindHost((self) => ({
      scene: self.scene,
      camera: self.camera,
      playerGroup: self.playerGroup,
      enemies: self.enemies,
      particlePool: self.particlePool,
      slashArcs: self.slashArcs,
      vfxManager: self.vfxManager,
      get camZoom() { return self.camZoom },
      set camZoom(v) { self.camZoom = v },
      get camZoomTarget() { return self.camZoomTarget },
      camZoomMin: CAM_ZOOM_MIN,
      camZoomMax: CAM_ZOOM_MAX,
      camFollow: self.camFollow,
      get camFollowReady() { return self.camFollowReady },
      set camFollowReady(v) { self.camFollowReady = v },
      get camShake() { return self.camShake },
      set camShake(v) { self.camShake = v },
      get cameraMode() { return self.cameraMode },
      get thirdPersonYaw() { return self.thirdPersonYaw },
      get thirdPersonPitch() { return self.thirdPersonPitch },
      get thirdPersonDist() { return self.thirdPersonDist },
    }))

    this.bindEvents()
  }

  public getPerfStats(): PerfStatsSnapshot {
    const n = this.frameTimesMs.length
    let sum = 0
    let maxSpike = 0
    for (let i = 0; i < n; i++) {
      const ms = this.frameTimesMs[i]
      sum += ms
      if (ms > maxSpike) maxSpike = ms
    }
    const avgMs = n > 0 ? sum / n : 16.6
    const fps = avgMs > 0.1 ? Math.min(240, Math.round(1000 / avgMs)) : 60
    let enemiesAlive = 0
    let enemiesVisible = 0
    for (const e of this.enemies) {
      if (e.dead) continue
      enemiesAlive++
      if (e.mesh.visible) enemiesVisible++
    }
    return {
      fps,
      avgMs: Math.round(avgMs * 10) / 10,
      maxSpikeMs: Math.round(maxSpike * 10) / 10,
      drawCalls: this.inkOutline.lastFrameDrawCalls,
      programs: this.renderer.info.programs?.length ?? 0,
      cpuMs: Math.round(this.cpuFrameMsEma * 10) / 10,
      pixelRatio: Math.round(this.renderer.getPixelRatio() * 100) / 100,
      qualityTier: this.qualityTier,
      refreshDivisor: this.refreshDivisor,
      enemiesAlive,
      enemiesVisible,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
    }
  }

  public getQualityTier(): QualityTier {
    return this.qualityTier
  }

  /** True when the player's setting is Auto: only then may the thermal guard lower the tier. */
  public setQualityAuto(auto: boolean): void {
    this.qualityAuto = auto
    this.slowCheckTimes.length = 0
  }

  /**
   * Called on every resolution-scaler check. When most checks in the last 30 s were slow, the
   * Auto tier steps down once (High -> Balanced -> Low), at most once a minute. The current pixel
   * ratio is kept, so the step only lowers the ceilings the scaler can climb back to.
   */
  private thermalGuard(now: number, slow: boolean): void {
    if (!this.qualityAuto || this.qualityTier === 'low') return
    if (slow) this.slowCheckTimes.push(now)
    while (this.slowCheckTimes.length > 0 && now - this.slowCheckTimes[0] > 30_000) this.slowCheckTimes.shift()
    // Checks run every ~1.5 s, so 30 s holds ~20; 14 slow ones = struggling ~70% of the time
    if (this.slowCheckTimes.length < 14 || now - this.lastAutoTierDropAt < 60_000) return
    this.lastAutoTierDropAt = now
    this.slowCheckTimes.length = 0
    const next: QualityTier = this.qualityTier === 'high' ? 'balanced' : 'low'
    this.applyQualityTier(next, true)
    this.pushFeed(
      `ลดคุณภาพกราฟิกเป็น ${next === 'balanced' ? 'Balanced' : 'Low'} อัตโนมัติเพื่อไม่ให้เครื่องร้อน (ปรับเองได้ใน Settings)`,
      'text-[#94a3b8]',
    )
  }

  /**
   * Switches the graphics tier at runtime: resets the resolution scaler to the tier's pixel-ratio
   * ceiling, caps MSAA, and resizes the sun shadow map. Models, lights, shaders and effects are
   * the same in every tier, so no material recompiles.
   */
  public setQualityTier(tier: QualityTier): void {
    if (this.disposed || tier === this.qualityTier) return
    this.applyQualityTier(tier, false)
  }

  /** keepRatio: lower the ceilings but stay at the current (already reduced) pixel ratio. */
  private applyQualityTier(tier: QualityTier, keepRatio: boolean): void {
    this.qualityTier = tier
    const preset = QUALITY_PRESETS[tier]
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio)
    this.pixelRatioCeiling = this.maxPixelRatio
    const ratio = keepRatio ? Math.min(this.renderer.getPixelRatio(), this.maxPixelRatio) : this.maxPixelRatio
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.inkOutline.setSamples(this.samplesForRatio(ratio))
    const shadow = this.sunLight.shadow
    if (shadow.mapSize.width !== preset.shadowMapSize) {
      shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize)
      shadow.map?.dispose()
      shadow.map = null
    }
    this.frameTimesMs.length = 0
    this.frameTimestampsMs.length = 0
    this.lastResDropAt = 0
    this.lastResRaiseAt = 0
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

  /**
   * Zero-clone fast path for high-frequency HUD/regen/timer ticks:
   * pushes only scalar HUD metrics directly into `SnapshotStore.hudChannel` (<=12 Hz)
   * without running `buildGameUISnapshot()` or cloning inventory/market arrays.
   */
  private emitHud(): void {
    if (this.disposed) return
    const s = this.state
    const pos = this.playerGroup.position
    this.snapshotStore.publishHudFast({
      hp: s.hp,
      maxHp: s.maxHp,
      resource: Math.round(s.resource),
      maxResource: s.maxResource,
      comboPoints: s.comboPoints,
      shieldHp: Math.round(s.shieldHp),
      skillCds: [s.skillCds[0], s.skillCds[1], s.skillCds[2]],
      potionCd: s.potionCd ?? 0,
      rmbHeavyCd: s.rmbHeavyCd ?? 0,
      comboStep: this.comboStep,
      perfectDodgeBuff: this.perfectDodgeBuff,
      foodBuffTime: s.foodBuffTime,
      oilBuffTime: s.oilBuffTime ?? 0,
      shrineBuffTime: s.shrineBuffTime,
      restBuffTime: s.restBuffTime,
      homeRecallCd: s.homeRecallCd,
      recallChannelTime: s.recallChannelTime,
      xp: s.xp,
      xpNext: s.xpNext,
      level: s.level,
      gold: s.gold,
      playerX: pos.x,
      playerZ: pos.z,
      roadSprintActive: this.roadSprintActive,
      nearHome: this.isNearHome(),
      activeEvent: s.activeEvent
        ? {
            zoneId: s.activeEvent.zoneId,
            name: s.activeEvent.name,
            x: s.activeEvent.x,
            z: s.activeEvent.z,
            timeLeft: s.activeEvent.timeLeft,
          }
        : null,
      bossInfo: s.bossActive
        ? {
            name: s.bossActive.name,
            hp: Math.max(0, Math.round(s.bossActive.hp)),
            maxHp: s.bossActive.maxHp,
            poise: Math.max(0, Math.round(s.bossActive.poiseCurrent)),
            maxPoise: s.bossActive.maxPoise,
            poiseBroken: s.bossActive.poiseBrokenTimer > 0,
          }
        : null,
    })
  }

  private emitQueued = false
  private emitQueuedFull = false

  /**
   * Marks the UI snapshot dirty. All emits made during one synchronous run (a frame, an AoE
   * that kills 20 mobs, a click handler) are published once, in a microtask right after it:
   * same final snapshot, one snapshot build / signature / save request instead of dozens.
   */
  private emit(hudOnly = false): void {
    if (this.disposed) return
    if (!hudOnly) this.emitQueuedFull = true
    if (this.emitQueued) return
    this.emitQueued = true
    queueMicrotask(this.flushEmit)
  }

  private readonly flushEmit = (): void => {
    const hudOnly = !this.emitQueuedFull
    this.emitQueued = false
    this.emitQueuedFull = false
    if (this.disposed) return
    if (this.state.started && this.state.walletAddress) {
      this.persistence.scheduleSave()
    }
    this.revision += 1
    const snap = this.getSnapshot()
    this.snapshotStore.publish(snap, { hudOnly })
    for (const listener of this.listeners) {
      listener(snap)
    }
  }

  public getSnapshot(): GameUISnapshot {
    return SnapBuilder.buildGameUISnapshot({
      state: this.state,
      playerGroup: this.playerGroup,
      adapters: this.adapters,
      previewReady: this.previewReady,
      assetsReady: this.assetsReady,
      assetStatusText: this.assetStatusText,
      activeModal: this.activeModal,
      comboStep: this.comboStep,
      perfectDodgeBuff: this.perfectDodgeBuff,
      discoveredWaystones: this.discoveredWaystones,
      roadSprintActive: this.roadSprintActive,
      isNearHome: () => this.isNearHome(),
      feed: this.feed,
      devCheats: this.devCheats,
      cameraMode: this.cameraMode,
      revision: this.revision,
    })
  }

  // =========================================================================
  // =========================================================================
  // CONTROLLER HOST & DEV CHEAT / SANDBOX TESTING API
  // =========================================================================
  private bindHost<T>(factory: (self: GameEngine) => T): T {
    return factory(this)
  }

  private getControllerHost(): DevCheatsCtrl.DevCheatsHost &
    RiftCtrl.RiftHost &
    StorageCtrl.StorageHost &
    MarketCtrl.MarketHost &
    ForgeCtrl.ForgeHost &
    QuestEngineCtrl.QuestEngineHost {
    return this.bindHost((self) => ({
      get state() { return self.state },
      get devCheats() { return self.devCheats },
      get scene() { return self.scene },
      get playerGroup() { return self.playerGroup },
      get discoveredWaystones() { return self.discoveredWaystones },
      get enemies() { return self.enemies },
      get adapters() { return self.adapters },
      get vfxManager() { return self.vfxManager },
      get audio() { return self.audio },
      get riftArenaRing() { return self.riftArenaRing },
      set riftArenaRing(v) { self.riftArenaRing = v },
      get savedNormalFogColor() { return self.savedNormalFogColor },
      set savedNormalFogColor(v) { self.savedNormalFogColor = v },
      get savedNormalFogDensity() { return self.savedNormalFogDensity },
      set savedNormalFogDensity(v) { self.savedNormalFogDensity = v },
      pushFeed: (m, c) => self.pushFeed(m, c),
      persistWalletProfile: () => self.persistWalletProfile(),
      persistMarketBook: () => self.persistMarketBook(),
      emit: () => self.emit(),
      closeModal: () => self.closeModal(),
      openModal: (m) => self.openModal(m),
      isNearHome: () => self.isNearHome(),
      buildPlayerMesh: () => self.buildPlayerMesh(),
      refreshPlayerAppearance: () => self.refreshPlayerAppearance(),
      snapCamFollow: () => self.snapCamFollow(),
      addItemToPlayerPack: (it, silent) => self.addItemToPlayerPack(it, silent),
      advanceQuest: (k, a) => self.advanceQuest(k, a),
      spawnEnemy: (t, x, z, px, pz, ev, ri) => self.spawnEnemy(t, x, z, px, pz, ev, ri),
      applyHitToEnemy: (e, d, c, s, p) => self.applyHitToEnemy(e, d, c, s, p),
      gainXp: (a) => self.gainXp(a),
      rollFarmedItem: (t, ti) => self.rollFarmedItem(t, ti),
    }))
  }

  /** Built once: every member is a live getter/setter or a delegating closure. */
  private combatHostCache: CombatCtrl.CombatHost | null = null

  private getCombatHost(): CombatCtrl.CombatHost {
    if (!this.combatHostCache) {
      this.combatHostCache = this.bindHost<CombatCtrl.CombatHost>((self) => ({
        get state() { return self.state },
        get devCheats() { return self.devCheats },
        get activeModal() { return self.activeModal },
        get disposed() { return self.disposed },
        get touchMode() { return self.touchMode },
        get skills() { return self.skills },
        get scene() { return self.scene },
        get playerGroup() { return self.playerGroup },
        get aimPoint() { return self.aimPoint },
        get enemies() { return self.enemies },
        get projectiles() { return self.projectiles },
        get resourceNodes() { return self.resourceNodes },
        get vfxManager() { return self.vfxManager },
        get combatVfx() { return self.combatVfx },
        get audio() { return self.audio },
        get hurtVignette() { return self.domRefs.hurtVignette },
        get combatIdleTimer() { return self.combatIdleTimer },
        set combatIdleTimer(v) { self.combatIdleTimer = v },
        get hitStopTimer() { return self.hitStopTimer },
        set hitStopTimer(v) { self.hitStopTimer = v },
        get perfectDodgeBuff() { return self.perfectDodgeBuff },
        set perfectDodgeBuff(v) { self.perfectDodgeBuff = v },
        get hurtInvulnTimer() { return self.hurtInvulnTimer },
        set hurtInvulnTimer(v) { self.hurtInvulnTimer = v },
        get skillInvulnTimer() { return self.skillInvulnTimer },
        set skillInvulnTimer(v) { self.skillInvulnTimer = v },
        get comboStep() { return self.comboStep },
        set comboStep(v) { self.comboStep = v },
        get comboResetTimer() { return self.comboResetTimer },
        set comboResetTimer(v) { self.comboResetTimer = v },
        get mythicHitCounter() { return self.mythicHitCounter },
        set mythicHitCounter(v) { self.mythicHitCounter = v },
        get killStreak() { return self.killStreak },
        set killStreak(v) { self.killStreak = v },
        get killStreakTimer() { return self.killStreakTimer },
        set killStreakTimer(v) { self.killStreakTimer = v },
        get playerKbX() { return self.playerKbX },
        set playerKbX(v) { self.playerKbX = v },
        get playerKbZ() { return self.playerKbZ },
        set playerKbZ(v) { self.playerKbZ = v },
        get activeSkillZones() { return self.activeSkillZones },
        updateTouchFacingAim: () => self.updateTouchFacingAim(),
        getEquippedWeaponModel: () => self.getEquippedWeaponModel(),
        getWeaponCombatProfile: () => self.getWeaponCombatProfile(),
        getWeaponCombo: () => (self.playerClips ? WEAPON_STANCES[self.getWeaponCombatProfile().kind].combo : undefined),
        setPlayerHidden: (hidden) => {
          if (self.playerModelRoot) self.playerModelRoot.visible = !hidden
        },
        setPlayerAnim: (n, o) => self.setPlayerAnim(n, o),
        startSkillMotion: (o) => self.startSkillMotion(o),
        enemiesInMeleeArc: (r, d, m) => self.enemiesInMeleeArc(r, d, m),
        facingDotToward: (x, z) => self.facingDotToward(x, z),
        hasMythicPassive: (n) => self.hasMythicPassive(n),
        hasSet4pc: (s) => self.hasSet4pc(s),
        flashEnemyMesh: (e) => self.flashEnemyMesh(e),
        clearEnemyPendingAttack: (e) => self.clearEnemyPendingAttack(e),
        // Same live context the AI uses: only constructor-time refs and delegating closures
        createBossControllerContext: () => self.cachedBossCtx,
        alertNearbyAllies: (s, r) => self.alertNearbyAllies(s, r),
        handleEnemyKill: (e) => self.handleEnemyKill(e),
        tryMeleeHitResourceNode: (r, md, h, hv) =>
          GatheringCtrl.tryMeleeHitResourceNode(self.getGatheringHost(), r, md, h, hv),
        clearRiftArenaVisuals: () => self.clearRiftArenaVisuals(),
        cancelRecallChannel: (r) => self.cancelRecallChannel(r),
        snapCamFollow: () => self.snapCamFollow(),
        triggerCamShake: (a) => self.triggerCamShake(a),
        spawnParticles: (x, y, z, c, n) => self.spawnParticles(x, y, z, c, n),
        spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
        scheduleTimeout: (fn, ms) => self.scheduleTimeout(fn, ms),
        pushFeed: (m, c) => self.pushFeed(m, c),
        persistWalletProfile: () => self.persistWalletProfile(),
        emitHud: () => self.emitHud(),
        emit: () => self.emit(),
      }))
    }
    return this.combatHostCache
  }

  /** Built once: every member is a live getter/setter or a delegating closure. */
  private lootHostCache: LootCtrl.LootHost | null = null

  private getLootHost(): LootCtrl.LootHost {
    if (!this.lootHostCache) {
      this.lootHostCache = this.bindHost<LootCtrl.LootHost>((self) => ({
        get state() { return self.state },
        get scene() { return self.scene },
        get enemies() { return self.enemies },
        get aoeWarnings() { return self.aoeWarnings },
        get enemyFlashTimers() { return self.enemyFlashTimers },
        get adapters() { return self.adapters },
        get vfxManager() { return self.vfxManager },
        get audio() { return self.audio },
        get killStreak() { return self.killStreak },
        set killStreak(v) { self.killStreak = v },
        get killStreakTimer() { return self.killStreakTimer },
        set killStreakTimer(v) { self.killStreakTimer = v },
        spawnWorldDrop: (o) => self.spawnWorldDrop(o),
        rollFarmedItem: (t, ti) => self.rollFarmedItem(t, ti),
        spawnGroundRingAoe: (o) => self.spawnGroundRingAoe(o),
        spawnEnemy: (t, x, z, px, pz, ev, ri) => self.spawnEnemy(t, x, z, px, pz, ev, ri),
        applyHitToEnemy: (e, d, m, f, p) => self.applyHitToEnemy(e, d, m, f, p),
        hasMythicPassive: (n) => self.hasMythicPassive(n),
        hasSet4pc: (s) => self.hasSet4pc(s),
        clearEnemyPendingAttack: (e) => self.clearEnemyPendingAttack(e),
        restoreEnemyFlash: (e) => self.restoreEnemyFlash(e),
        disposeObject3D: (o) => self.disposeObject3D(o),
        spawnParticles: (x, y, z, c, n) => self.spawnParticles(x, y, z, c, n),
        spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
        triggerCamShake: (a) => self.triggerCamShake(a),
        gainXp: (a) => self.gainXp(a),
        advanceQuest: (k, a) => self.advanceQuest(k, a),
        addItemToPlayerPack: (it, s) => self.addItemToPlayerPack(it, s),
        scheduleTimeout: (fn, ms) => self.scheduleTimeout(fn, ms),
        onPackMemberKilled: (e) => self.packs.onKilled(e, self.packHost),
        pushFeed: (m, c) => self.pushFeed(m, c),
        persistWalletProfile: () => self.persistWalletProfile(),
        emit: () => self.emit(),
      }))
    }
    return this.lootHostCache
  }

  private getWorldPoiHost(): WorldPoiCtrl.WorldPoiHost {
    return this.bindHost((self) => ({
      get assets() { return self.assets },
      get animatedProps() { return self.animatedProps },
      get worldObstacles() { return self.worldObstacles },
      get obstacleGrid() { return self.obstacleGrid },
      get shrineStates() { return self.shrineStates },
      spawnResourceNode: (k, x, z, e, st) => {
        const n = self.spawnResourceNode(k, x, z, e, undefined, st)
        if (!e && !st) self.spawnVeinCompanions(k, x, z)
        return n
      },
      spawnHarvestSite: (site) => self.spawnHarvestSite(site),
      attachToChunk: (o, x, z) => self.attachToChunk(o, x, z),
      registerWorldLabel: (o) => self.registerWorldLabel(o),
      openAtlas: () => self.openModal('atlas'),
      activateShrine: (id, k, l) => self.activateShrine(id, k, l),
      extractZone5Loot: () => self.extractZone5Loot(),
    }))
  }

  private getFrameSimHost(): FrameSim.FrameSimHost {
    return this.bindHost((self) => ({
      get state() { return self.state },
      get scene() { return self.scene },
      get camera() { return self.camera },
      get playerGroup() { return self.playerGroup },
      get adapters() { return self.adapters },
      get vfxManager() { return self.vfxManager },
      get audio() { return self.audio },
      get river() { return self.river },
      get worldObstacles() { return self.worldObstacles },
      get enemies() { return self.enemies },
      get projectiles() { return self.projectiles },
      get aoeWarnings() { return self.aoeWarnings },
      get worldDrops() { return self.worldDrops },
      get treasureChests() { return self.treasureChests },
      get resourceNodes() { return self.resourceNodes },
      get ambientPoints() { return self.ambientPoints },
      get ambientPositions() { return self.ambientPositions },
      get ambientSeeds() { return self.ambientSeeds },
      get targetFogColor() { return self.targetFogColor },
      get targetSunColor() { return self.targetSunColor },
      get targetHemiSky() { return self.targetHemiSky },
      get targetHemiGround() { return self.targetHemiGround },
      get targetAmbientParticleColor() { return self.targetAmbientParticleColor },
      get sunLight() { return self.sunLight },
      get hemiLight() { return self.hemiLight },
      get coordsEl() { return self.domRefs.coordsEl ?? null },
      get footCompassMesh() { return self.footCompassMesh },
      set footCompassMesh(v) { self.footCompassMesh = v },
      get questBeaconMesh() { return self.questBeaconMesh },
      set questBeaconMesh(v) { self.questBeaconMesh = v },
      get lastBagFullWarnAt() { return self.lastBagFullWarnAt },
      set lastBagFullWarnAt(v) { self.lastBagFullWarnAt = v },
      get playerRadius() { return PLAYER_RADIUS },
      spawnWorldDrop: (o) => self.spawnWorldDrop(o),
      rollFarmedItem: (t, ti) => self.rollFarmedItem(t, ti),
      applyHitToEnemy: (e, d, m, f, p) => self.applyHitToEnemy(e, d, m, f, p),
      handleEnemyKill: (e) => self.handleEnemyKill(e),
      hitResourceNode: (n, h, hv) => GatheringCtrl.hitResourceNode(self.getGatheringHost(), n, h, hv),
      stepResourceNodes: (dt, tSec) => GatheringCtrl.stepResourceNodes(self.getGatheringHost(), dt, tSec),
      damagePlayer: (a, kb) => self.damagePlayer(a, kb),
      triggerPerfectDodge: (l) => self.triggerPerfectDodge(l),
      spawnParticles: (x, y, z, c, n) => self.spawnParticles(x, y, z, c, n),
      spawnFireStream: (fx, fy, fz, dx, dz, c, s) => self.spawnFireStream(fx, fy, fz, dx, dz, c, s),
      spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
      triggerCamShake: (a) => self.triggerCamShake(a),
      disposeObject3D: (o) => self.disposeObject3D(o),
      damageAlliesAt: (x, z, r, d) => self.skills.allies.damageAt(x, z, r, d),
      canFitItemInPack: (it) => self.canFitItemInPack(it),
      addItemToPlayerPack: (it, s) => self.addItemToPlayerPack(it, s),
      rarityBeamColor: (r) => self.rarityBeamColor(r),
      rarityFeedColor: (r) => self.rarityFeedColor(r),
      gainXp: (a) => self.gainXp(a),
      pushFeed: (m, c) => self.pushFeed(m, c),
      persistWalletProfile: () => self.persistWalletProfile(),
      emit: () => self.emit(),
    }))
  }

  public devToggleCheat(key: keyof DevCheatFlags): void {
    DevCheatsCtrl.devToggleCheat(this.getControllerHost(), key)
    if (key === 'revealMap') {
      this.fogOfWar.setFullBright(this.devCheats.revealMap)
      this.lastMiniEventSec = -1
    } else if (key === 'ghostMode') {
      const pos = this.playerGroup.position
      if (this.devCheats.ghostMode) {
        this.ghostY = pos.y
        this.playerKbX = 0
        this.playerKbZ = 0
        this.activeSkillMotion = null
        this.state.dashTime = 0
      } else {
        settleOnGround(pos, PLAYER_RADIUS, this.river, this.worldObstacles, {
          obstacleGrid: this.obstacleGrid,
        })
        pos.y = getWalkableHeight(pos.x, pos.z) + 0.05
        this.ghostY = pos.y
      }
    }
  }
  public devSetLevel(targetLevel: number): void { DevCheatsCtrl.devSetLevel(this.getControllerHost(), targetLevel) }
  public devAddMastery(delta: number): void { DevCheatsCtrl.devAddMastery(this.getControllerHost(), delta) }
  public devAddStatPoints(amount: number): void { DevCheatsCtrl.devAddStatPoints(this.getControllerHost(), amount) }
  public devFullRestore(): void { DevCheatsCtrl.devFullRestore(this.getControllerHost()) }
  public devSwitchClass(classId: ClassId): void { DevCheatsCtrl.devSwitchClass(this.getControllerHost(), classId) }
  public devAddGold(amount: number): void { DevCheatsCtrl.devAddGold(this.getControllerHost(), amount) }
  public devAddAllMaterials(amount: number): void { DevCheatsCtrl.devAddAllMaterials(this.getControllerHost(), amount) }
  public devUnlockAllWaystones(): void { DevCheatsCtrl.devUnlockAllWaystones(this.getControllerHost()) }
  public devTeleportZone(zoneId: number): void { DevCheatsCtrl.devTeleportZone(this.getControllerHost(), zoneId) }
  public devSpawnItem(templateId: string, opts?: { rarity?: Rarity; plusLevel?: number }): void { DevCheatsCtrl.devSpawnItem(this.getControllerHost(), templateId, opts) }
  public devSetEquippedWeaponPlus(plusLevel: number): void { DevCheatsCtrl.devSetEquippedWeaponPlus(this.getControllerHost(), plusLevel) }
  public devEquipMythicKit(): void { DevCheatsCtrl.devEquipMythicKit(this.getControllerHost()) }
  public devSpawnEnemy(type: EnemyType): void { DevCheatsCtrl.devSpawnEnemy(this.getControllerHost(), type) }
  public devKillNearbyEnemies(radius = 35): void { DevCheatsCtrl.devKillNearbyEnemies(this.getControllerHost(), radius) }

  public getPreviewHelpers(): PreviewHelpers {
    return {
      cloneChar: this.assets.cloneChar,
      cloneWeaponModel: this.assets.cloneWeaponModel,
      sharedRigAnimations: this.assets.sharedRigAnimations,
      assetsReady: this.previewReady || this.assetsReady,
    }
  }

  public async bootstrap(): Promise<void> {
    // 1. Hydrate cached terrain splatmaps & topographic atlas from IndexedDB (fast ~3-8ms on reload)
    //    before building zero-GLB terrain + sky + river so frame 1 skips 147,456 CPU splat samples.
    const [cachedSplats] = await Promise.all([
      loadCachedTerrainSplats(),
      warmTopographicAtlasFromCache(),
    ])
    if (this.disposed) return

    const builderCtx = this.createWorldBuilderContext()
    buildTerrainBase(builderCtx, cachedSplats)
    this.initFogMistOverlay()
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

    // 3. Populate GLB-dependent world structures cooperatively (<= 8ms frame slices),
    //    absorb all world PointLights into the fixed 6-light pool, and pre-warm shaders/textures.
    this.buildPlayerMesh()
    await this.populateWorldStructuresSliced(builderCtx)
    if (this.disposed) return

    const flickerMap = new WeakMap<THREE.Object3D, number>()
    for (let i = this.animatedProps.length - 1; i >= 0; i--) {
      const p = this.animatedProps[i]
      if (p.kind === 'light') {
        flickerMap.set(p.mesh, p.phase || 0)
        this.animatedProps.splice(i, 1)
      }
    }
    this.lightBudget.absorbFromSubtree(this.scene, flickerMap)
    const nowInit = performance.now()
    this.lightBudget.update(
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      nowInit,
      nowInit * 0.001,
      true,
    )

    // Pre-warm shaders & key world textures before unlocking gameplay so first zone entry has 0 hitch
    await this.prewarmShadersAndTextures()
    if (this.disposed) return

    this.assetsReady = true
    this.assetStatusText = ''
    this.emit()

    // Trickle-build remaining lazy terrain chunks (max 1 per idle slice with >10ms budget)
    this.scheduleTerrainTrickle()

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

  private initFogMistOverlay(): void {
    if (this.fogMistMesh) return
    const fogTex = this.fogOfWar.getThreeTexture()
    this.propInstancer.setFogTexture(fogTex)
    const geo = new THREE.PlaneGeometry(170, 170, 1, 1)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uFogMap: { value: fogTex },
        uTime: this.propInstancer.uniforms.uTime,
        uWorldHalf: { value: WORLD_HALF },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFogMap;
        uniform float uTime;
        uniform float uWorldHalf;
        varying vec3 vWorldPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        void main() {
          vec2 uv = clamp((vWorldPos.xz + uWorldHalf) / (uWorldHalf * 2.0), 0.0, 1.0);
          float vis = texture2D(uFogMap, uv).r;
          if (vis > 0.96) discard;
          float n1 = vnoise(vWorldPos.xz * 0.06 + vec2(uTime * 0.05, -uTime * 0.03));
          float n2 = vnoise(vWorldPos.xz * 0.13 + vec2(-uTime * 0.04, uTime * 0.045));
          float wisp = n1 * 0.65 + n2 * 0.35;
          float shroud = 1.0 - smoothstep(0.08, 0.94, vis + (wisp - 0.5) * 0.18);
          float alpha = shroud * (0.78 + wisp * 0.16);
          if (alpha < 0.01) discard;
          vec3 col = mix(vec3(0.008, 0.01, 0.018), vec3(0.028, 0.036, 0.058), wisp);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.renderOrder = 15
    mesh.frustumCulled = false
    mesh.position.set(HUB_SPAWN.x, 5.5, HUB_SPAWN.z)
    this.scene.add(mesh)
    this.fogMistMesh = mesh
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
      fogTexture: this.fogOfWar.getThreeTexture(),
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
        if (!isEvent) this.spawnVeinCompanions(kind, x, z)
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
      onVista: (id) => this.visitVista(id),
    }
  }

  private readonly vistasSeen = new Set<string>()
  /** First visit: reveal fog + one-time XP (8x the zone's average normal-monster XP). Session-only. */
  private visitVista(id: string): void {
    const v = VISTAS.find((k) => k.id === id)
    if (!v) return
    if (this.vistasSeen.has(id)) {
      this.pushFeed(v.th + ' — วิวสวยเหมือนเดิม', 'text-sky-200')
      return
    }
    this.vistasSeen.add(id)
    this.fogOfWar.reveal(v.x, v.z, VISTA_REVEAL_R)
    const roster = BIOME_ROSTER[v.zoneId] ?? []
    const avg = roster.length ? roster.reduce((a, t) => a + ENEMY_CONFIGS[t].xp, 0) / roster.length : 50
    this.gainXp(Math.round(avg * VISTA_XP_MULT))
    this.pushFeed(v.th + ': เปิดแผนที่รอบจุดชมวิว + XP', 'text-sky-300 font-bold')
  }

  private yieldFrame(): Promise<void> {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => resolve())
    })
  }

  private async prewarmShadersAndTextures(): Promise<void> {
    if (this.disposed) return
    const landmarks = this.chunkManager.getCullableLandmarks()
    const prevVis = landmarks.map((lm) => lm.group.visible)
    for (const lm of landmarks) lm.group.visible = true

    try {
      await this.inkOutline.compile(this.scene, this.camera)
    } catch {
      try {
        this.renderer.compile(this.scene, this.camera)
      } catch {
        // Ignore shader pre-warm failures on restricted WebGL drivers
      }
    }

    for (let i = 0; i < landmarks.length; i++) {
      landmarks[i].group.visible = prevVis[i]
    }

    // Pre-upload core world textures so first-sight zone transitions don't stall
    const coreTextures: Array<THREE.Texture | null | undefined> = [
      this.textures.grass,
      this.textures.dirt,
      this.textures.stone,
      this.textures.ripple,
      this.groundDecalTex,
      // Particle textures (the bank was filled by VfxManager's constructor): uploaded here
      // instead of on the first hit/cast that draws each one
      ...VfxTextureBank.loadedTextures(),
    ]
    for (const tex of coreTextures) {
      if (tex) {
        try {
          this.renderer.initTexture(tex)
        } catch {
          // Ignore texture pre-init errors
        }
      }
    }
  }

  private scheduleTerrainTrickle(): void {
    const runSlice = (deadline?: { timeRemaining?: () => number }) => {
      if (this.disposed) return
      const idleMs =
        !deadline || typeof deadline.timeRemaining !== 'function' ? 6 : deadline.timeRemaining()

      // Background backlog in resumable slices that fit the idle period (never a whole ~18 ms
      // chunk in one go); skipped while the player is sprinting/moving fast
      let remaining = 1
      if (idleMs > 2 && !this.isPlayerMovingFast) {
        const px = this.playerGroup.position.x
        const pz = this.playerGroup.position.z
        this.chunkManager.stepTerrainBuild(performance.now() + Math.min(8, idleMs - 1), px, pz, true)
        remaining = this.chunkManager.getPendingTerrainCount()
      }
      if (remaining > 0) {
        if ('requestIdleCallback' in window) {
          ;(
            window as unknown as {
              requestIdleCallback: (cb: (d: { timeRemaining: () => number }) => void) => void
            }
          ).requestIdleCallback(runSlice)
        } else {
          this.scheduleTimeout(() => runSlice(), 48)
        }
      }
    }
    this.scheduleTimeout(() => runSlice(), 180)
  }

  /**
   * Captures newly added non-chunk scene children from an unchunked zone builder into a
   * single Group registered with ChunkManager coarse distance culling using exact Box3 bounds.
   * Never reparents `chunk_*` groups so terrain chunks remain strictly managed by ChunkManager.
   */
  private buildCullableZone(
    name: string,
    buildFn: () => void,
  ): void {
    const beforeSet = new Set(this.scene.children)
    buildFn()
    const added = this.scene.children.filter(
      (child) => !beforeSet.has(child) && !child.name.startsWith('chunk_'),
    )
    if (added.length === 0) return
    const group = new THREE.Group()
    group.name = `zone_cull_${name}`
    for (const child of added) {
      group.add(child)
    }
    this.scene.add(group)
    group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(group)
    if (!box.isEmpty()) {
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      const halfDiag = Math.hypot(size.x, size.z) * 0.5
      this.chunkManager.registerCullableGroup(group, center.x, center.z, Math.max(180, halfDiag + 140))
    }
  }

  private async populateWorldStructuresSliced(builderCtx: WorldBuilderContext): Promise<void> {
    const steps: Array<() => void> = [
      () => buildTerrainProps(builderCtx),
      () => this.buildCullableZone('sunhaven', () => buildSunhavenCitadel(builderCtx)),
      () => this.buildCullableZone('emerald_meadow', () => buildEmeraldMeadow(builderCtx)),
      () => this.buildCullableZone('sunlit_coast', () => buildSunlitCoast(builderCtx)),
      () => this.buildCullableZone('whispering_ruins', () => buildWhisperingRuins(builderCtx)),
      () => this.buildCullableZone('sunscarred_badlands', () => buildSunscarredBadlands(builderCtx)),
      () => this.buildCullableZone('ironcrag_mines', () => buildIroncragMines(builderCtx)),
      () => this.buildCullableZone('frostpeak_tundra', () => buildFrostpeakTundra(builderCtx)),
      () => this.buildCullableZone('wyvern_sanctum', () => buildWyvernSanctum(builderCtx)),
      () => this.buildCullableZone('obsidian_frontier', () => buildObsidianFrontier(builderCtx)),
      () => this.spawnUpgradedWorldPois(),
      () => {
        this.groundDecalTex = growWilds(
          builderCtx,
          this.renderer,
          this.resourceNodes,
          this.treasureChests,
        )
      },
      () =>
        this.propInstancer.flush(this.scene, this.assets.clonePropOrTownV2, this.chunkManager),
    ]

    let sliceStart = performance.now()
    for (const step of steps) {
      if (this.disposed) return
      step()
      if (performance.now() - sliceStart >= 8) {
        await this.yieldFrame()
        if (this.disposed) return
        sliceStart = performance.now()
      }
    }
  }

  private attachToChunk(obj: THREE.Object3D, x: number, z: number): void {
    this.chunkManager.attachObjectToChunk(this.scene, obj, x, z)
  }

  private spawnUpgradedWorldPois(): void {
    WorldPoiCtrl.spawnUpgradedWorldPois(this.getWorldPoiHost())
  }

  protected activateShrine(shrineId: string, kind: 'frenzy' | 'fortune' | 'aegis', label: string): void {
    const st = this.shrineStates.get(shrineId)
    if (st && st.cooldown > 0) {
      this.audio.play('ui_deny')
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
    SnapBuilder.extractZone5Loot({
      state: this.state,
      playerGroup: this.playerGroup,
      audio: this.audio,
      combatVfx: this.combatVfx,
      spawnParticles: (x, y, z, c, n) => this.spawnParticles(x, y, z, c, n),
      pushFeed: (m, c) => this.pushFeed(m, c),
      persistWalletProfile: () => this.persistWalletProfile(),
      emit: () => this.emit(),
    })
  }

  public exportSaveJson(): string {
    const payload = this.persistence.buildWalletSavePayload()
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
    RiftCtrl.clearRiftArenaVisuals(this.getControllerHost())
  }

  private spawnRiftWave(rift: NonNullable<GameState['activeRift']>, count: number): void {
    RiftCtrl.spawnRiftWave(this.getControllerHost(), rift, count)
  }

  public startAbyssalRift(
    tier = 1,
    mutators?: string[],
    juiced = false,
    pushedDeeper = false,
    carryUnbanked?: { gold: number; dust: number; shards: number; items: ItemInstance[] },
  ): void {
    RiftCtrl.startAbyssalRift(this.getControllerHost(), tier, mutators, juiced, pushedDeeper, carryUnbanked)
  }

  public extractRiftSafe(): void { RiftCtrl.extractRiftSafe(this.getControllerHost()) }
  public pushRiftDeeper(): void { RiftCtrl.pushRiftDeeper(this.getControllerHost()) }

  protected startSkillMotion(opts: {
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
    if (this.inKnightSkill()) return
    CombatCtrl.castSkill(this.getCombatHost(), slot)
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
    const hotkey = (opts.hotkey || KEY_LABEL.interact).toUpperCase()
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
  protected raycastInteractableBuilding(): WorldLabelEntry | null {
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

  /** Built once: every member is a live getter/setter or a delegating closure. */
  private gatheringHostCache: GatheringCtrl.GatheringHost | null = null

  private getGatheringHost(): GatheringCtrl.GatheringHost {
    if (!this.gatheringHostCache) {
      this.gatheringHostCache = this.bindHost<GatheringCtrl.GatheringHost>((self) => ({
        get state() { return self.state },
        get scene() { return self.scene },
        get playerGroup() { return self.playerGroup },
        get resourceNodes() { return self.resourceNodes },
        get spatialGrid() { return self.obstacleGrid },
        get audio() { return self.audio },
        get vfxManager() { return self.vfxManager },
        facingDotToward: (x, z) => self.facingDotToward(x, z),
        spawnParticles: (x, y, z, c, n) => self.spawnParticles(x, y, z, c, n),
        spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
        triggerCamShake: (a) => self.triggerCamShake(a),
        setHitStop: (sec) => { self.hitStopTimer = Math.max(self.hitStopTimer, sec) },
        alertEnemiesNear: (x, z, r) => {
          for (const e of self.enemies) {
            if (e.dead) continue
            if (Math.hypot(e.x - x, e.z - z) <= r) {
              e.aiState = 'chase'
            }
          }
        },
        gainXp: (a) => self.gainXp(a),
        advanceQuest: (k, a) => self.advanceQuest(k, a),
        pushFeed: (m, c) => self.pushFeed(m, c),
        addItemToPlayerPack: (it, s) => self.addItemToPlayerPack(it, s),
        spawnWorldDrop: (o) => self.spawnWorldDrop(o),
        spawnEnemy: (t, x, z, hx, hz, ev) => self.spawnEnemy(t, x, z, hx, hz, ev),
        spawnSurgeNode: (kind, x, z) => self.spawnResourceNode(kind, x, z, false, 'pristine', false, true),
        persistWalletProfile: () => self.persistWalletProfile(),
        emit: () => self.emit(),
        emitHud: () => self.emitHud(),
        nextRng: () => self.adapters.rng.nextFloat(),
      }))
    }
    return this.gatheringHostCache
  }

  private getForgingHost(): ForgingCtrl.ForgingHost {
    return this.bindHost((self) => ({
      get state() { return self.state },
      get audio() { return self.audio },
      nextRng: () => self.adapters.rng.nextFloat(),
      addItemToPlayerPack: (it, s) => self.addItemToPlayerPack(it, s),
      refreshPlayerAppearance: () => self.refreshPlayerAppearance(),
      pushFeed: (m, c) => self.pushFeed(m, c),
      persistWalletProfile: () => self.persistWalletProfile(),
      emit: () => self.emit(),
    }))
  }

  public smeltAlloy(alloyKey: import('@/game/types').AlloyKey, count = 1): number {
    return ForgingCtrl.smeltAlloy(this.getForgingHost(), alloyKey, count)
  }

  public forgeModularWeapon(input: ForgingCtrl.ModularForgeInput): ItemInstance | null {
    return ForgingCtrl.forgeModularWeapon(this.getForgingHost(), input)
  }

  public evolveWeapon(archetype: import('@/game/types').ForgeArchetype, targetTier: 2 | 3 | 4 | 5): ItemInstance | null {
    return ForgingCtrl.evolveWeapon(this.getForgingHost(), archetype, targetTier)
  }

  /**
   * Deposits read as veins, not lone pickups: ore / crystal / wood nodes get 1-2 same-kind
   * neighbours 3.4-4.8u away (deterministic per site, on flat dry ground only).
   */
  private spawnVeinCompanions(kind: ResourceKind, x: number, z: number): void {
    if (kind === 'herb' || kind === 'coral' || kind === 'cardExtractor') return
    const h = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453)
    const count = (h % 1) < 0.45 ? 1 : 2
    const base = (h * 7.31) % (Math.PI * 2)
    const baseY = getTerrainHeight(x, z)
    let placed = 0
    for (let i = 0; i < 6 && placed < count; i++) {
      const a = base + (i * Math.PI * 2) / 3 + (i >= 3 ? 0.9 : 0)
      const r = 3.4 + ((h * (i + 3)) % 1) * 1.4
      const nx = x + Math.cos(a) * r
      const nz = z + Math.sin(a) * r
      const ny = getTerrainHeight(nx, nz)
      if (ny < 0.25 || Math.abs(ny - baseY) > 0.9) continue
      if (this.worldObstacles.some((o) => Math.hypot(o.x - nx, o.z - nz) < o.r + 1.6)) continue
      this.spawnResourceNode(kind, nx, nz, false)
      placed++
    }
  }

  /** Fill a harvest site: `active` random free slots get a node tagged with the site. */
  private spawnHarvestSite(site: HarvestSite): void {
    const slots = getSiteSlots(site)
    const order = slots.map((_, i) => i)
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.adapters.rng.nextFloat() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    let placed = 0
    for (const i of order) {
      if (placed >= site.active) break
      const s = slots[i]
      if (this.worldObstacles.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < o.r + 1.1)) continue
      const node = this.spawnResourceNode(site.kind, s.x, s.z, false, undefined, site.band === 'starter', false, site.band, site.maxGrade)
      node.siteId = site.id
      node.slotIndex = i
      node.siteBand = site.band
      placed++
    }
  }

  private spawnResourceNode(
    kind: ResourceKind,
    x: number,
    z: number,
    isEvent = false,
    forcedGrade?: import('@/game/types').OreGrade,
    isStarterNode = false,
    isSurgeNode = false,
    band?: HarvestBand,
    maxGrade?: import('@/game/types').OreGrade,
  ): ResourceNode {
    const { cx, cz } = worldToChunk(x, z)
    const parent =
      !isEvent && !isSurgeNode
        ? (this.chunkManager.getOrCreateChunkGroup(this.scene, cx, cz) ?? this.scene)
        : this.scene
    const grade = GatheringCtrl.rollNodeGrade(
      x,
      z,
      () => this.adapters.rng.nextFloat(),
      forcedGrade,
      { isStarterNode, band, maxGrade },
    )
    const node = createResourceNodeEntity(
      parent,
      this.trunkMat,
      kind,
      x,
      z,
      isEvent,
      grade,
      this.assets,
      isStarterNode,
      isSurgeNode,
    )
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
    const chest = createTreasureChestEntity(parent, x, z, goldAmount, isEvent, this.assets)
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
    // Random camps and summons can land on a cliff face or in water: move them to open ground
    const spot = isGroundBlocked(x, z) ? findOpenGround(x, z) : null
    const home =
      homeX !== undefined && homeZ !== undefined && isGroundBlocked(homeX, homeZ)
        ? findOpenGround(homeX, homeZ)
        : null
    const e = createEnemyEntity(
      this.scene,
      this.assets,
      type,
      spot?.x ?? x,
      spot?.z ?? z,
      home?.x ?? homeX,
      home?.z ?? homeZ,
      isEvent,
      forceElite,
    )
    this.enemies.push(e)
    if (type === 'wyvern') this.state.bossActive = e
    return e
  }

  private readonly viewProbe = new THREE.Vector3()
  private readonly packHost: PackHost = {
    enemies: this.enemies,
    spawnFrontier: (s, alpha, x, z) => this.spawnFrontier(s, alpha, x, z),
    inView: (x, z) => {
      const p = this.viewProbe.set(x, getWalkableHeight(x, z) + 1, z).project(this.camera)
      return p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1
    },
    onLapDone: () => {
      this.audio.play('levelup')
      this.pushFeed('เคลียร์ทุ่งครบรอบ! ฝูงถัดไปจะมีตัว Elite นำมา', 'text-amber-300 font-bold')
    },
  }

  /** One monster of an authored or planned pack, on load and on every respawn. */
  private spawnFrontier(s: FrontierEnemySpawn, alpha = false, x = s.x, z = s.z): EnemyEntity {
    const e = this.spawnEnemy(s.type, x, z, s.homeX, s.homeZ, false, alpha)
    e.spawn = s
    // No two alike: each has its own size and looks its own way
    if (e.role !== 'boss') e.mesh.scale.multiplyScalar(0.9 + Math.random() * 0.22)
    e.mesh.rotation.y = Math.random() * Math.PI * 2
    applyBand(e, s.band)
    return e
  }

  private populateFrontierEnemiesDeferred(batchSize = 24): void {
    let idx = 0
    const spawnBatch = () => {
      if (this.disposed) return
      const end = Math.min(idx + batchSize, FRONTIER_ENEMY_SPAWNS.length)
      for (; idx < end; idx++) {
        const s = FRONTIER_ENEMY_SPAWNS[idx]
        // A boss killed before this page load stays away until its saved timer ends
        if (isBossOnRespawnTimer(this.state, s.type, s.homeX, s.homeZ)) continue
        this.spawnFrontier(s)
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
    if (weaponModel === 'wand') return { color: 0x38bdf8, speed: 30, size: 0.34, shape: 'orb' }
    return { color: 0x4ade80, speed: 34, size: 0.36, shape: 'arrow' }
  }

  /** True while one of the knight's `skill_*` clips is locked in. */
  private inKnightSkill(): boolean {
    return Boolean(this.playerAnim?.locked() && this.playerAnim.current().startsWith('skill_'))
  }

  private setPlayerAnim(
    name: string,
    opts?: { force?: boolean; loop?: boolean; lock?: number; speed?: number },
  ): void {
    if (!this.playerAnim) return
    // A knight skill plays out unless the player dodges, casts again or dies
    if (this.inKnightSkill() && !name.startsWith('skill_') && name !== 'dash' && name !== 'death') return
    const isIdle = name === 'idle' || name === 'idle_bow' || name === 'idle_2h'
    if (
      isIdle &&
      (this.playerAnim.current() === 'walk' || this.playerAnim.current() === 'sprint')
    ) {
      if (this.playerAnimIdleDelay < 0.14 && !opts?.force) return
    }
    if (this.playerAnim.play(name, opts)) this.playerAnimIdleDelay = 0
  }

  /** Heroes on the Riftborn rig stand, walk and swing differently with every weapon. */
  private syncWeaponStance(): void {
    const own = this.playerClips
    const kind = this.getWeaponCombatProfile().kind
    if (!own || !this.playerAnim || !this.playerMixer || own.kind === kind) return
    own.kind = kind
    if (this.playerAnim instanceof HeroAnimator) {
      const base = Object.fromEntries(Object.entries(OWN_RIG_ANIM_ALIASES).map(([alias, [clip]]) => [alias, clip]))
      this.playerAnim.setStance({ ...base, ...WEAPON_STANCES[kind].clips }, WEAPON_ARM_SET[kind])
      return
    }
    const names = Object.entries(WEAPON_STANCES[kind].clips).map(([alias, clip]) => [alias, [clip]])
    const over = this.assets.bindClipAnims(this.playerMixer, own.clips, Object.fromEntries(names))
    const cur = this.playerAnim.current()
    const before = this.playerAnim.actions[cur]
    Object.assign(this.playerAnim.actions, own.base, over)
    // Whatever was playing belongs to the old weapon: fade it out and pick up the same motion
    if (before && this.playerAnim.actions[cur] !== before) {
      before.fadeOut(0.12)
      this.playerAnim.play(cur, { force: true })
    }
  }

  /** Turns the visible body toward its facing and tells the legs which way they are travelling. */
  private stepPlayerBody(dt: number, speed: number, moveYaw: number, run: boolean, attacking: boolean): void {
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
    const yaw = this.playerGroup.rotation.y
    const m = this.playerMotion
    m.speed = speed
    m.dir = speed > 0 ? wrap(moveYaw - yaw) : 0
    m.run = run
    m.carried = this.activeSkillMotion !== null
    m.turn = THREE.MathUtils.damp(m.turn, dt > 0 ? wrap(yaw - this.lastFacingYaw) / dt : 0, 12, dt)
    this.lastFacingYaw = yaw
    const root = this.playerModelRoot
    if (!root) return
    if (m.carried || this.state.dying) {
      this.bodyYaw = yaw
      this.bodyRoll = 0
      root.rotation.z = 0
      if (!m.carried) root.rotation.y = 0
      return
    }
    // The camera steers the chest directly in third person; elsewhere a new direction takes ~0.15 s
    const steered = this.cameraMode === 'third_person' && !this.touchMode
    const left = wrap(yaw - this.bodyYaw)
    const step = steered ? left : left * (1 - Math.exp(-(attacking ? 30 : 16) * dt))
    this.bodyYaw = wrap(this.bodyYaw + step)
    root.rotation.y = wrap(this.bodyYaw - yaw)
    // Lean into the turn while running
    const bank = speed > 0 && dt > 0 ? THREE.MathUtils.clamp((-step / dt) * speed * 0.0028, -0.2, 0.2) : 0
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, bank, 10, dt)
    root.rotation.z = this.bodyRoll
  }

  private snapCamFollow(): void {
    this.camFollow.copy(this.playerGroup.position)
    this.camFollowReady = true
  }

  private buildPlayerMesh(): void {
    // A new body means a new class or a fresh start: summons and pending skills do not carry over
    this.skills.reset()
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
    this.playerClips = null
    this.bodyRoll = 0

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
      const shared = packed.animations === this.assets.sharedRigAnimations
      const gaitSet = HERO_GAIT_SET[cls.modelKey]
      if (!shared && HeroAnimator.supports(packed.animations, gaitSet)) {
        this.playerAnim = new HeroAnimator(this.playerMixer, model, packed.animations, gaitSet, WEAPON_ARM_SET.blade)
        this.playerClips = { clips: packed.animations, base: {}, kind: null }
      } else {
        const actions = shared
          ? this.assets.bindSharedAnims(this.playerMixer, model)
          : this.assets.bindClipAnims(this.playerMixer, packed.animations, OWN_RIG_ANIM_ALIASES)
        this.playerAnim = makeAnimController(this.playerMixer, actions)
        this.playerClips = shared ? null : { clips: packed.animations, base: { ...actions }, kind: 'blade' }
      }
      this.syncWeaponStance()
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

  protected refreshPlayerAppearance(): void {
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
    this.syncWeaponStance()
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
    this.warmAudio()
    rememberClass(classId)
    this.syncAllItemIconUrls()
    this.emit()
  }

  protected persistMarketBook(): void {
    writeSharedMarket(this.state.marketListings, this.state.buyOrders)
  }

  private persistWalletProfile(): void {
    this.persistence.flushSave()
  }

  private hydrateSavedItem(item: ItemInstance): ItemInstance {
    const tpl = ITEM_TEMPLATES[item.templateId]
    if (!tpl) return { ...item }
    return {
      ...item,
      weaponModel: tpl.weaponModel ?? item.weaponModel ?? null,
      weaponScale: tpl.weaponScale ?? item.weaponScale ?? 1,
      offhandModel: tpl.offhandModel ?? item.offhandModel ?? null,
      meshKey: item.meshKey ?? tpl.meshKey ?? null,
    }
  }

  private applyWalletSave(saved: WalletPlayerSave, restoreEquipment = true): void {
    SnapBuilder.applyWalletSaveToState(
      {
        state: this.state,
        adapters: this.adapters,
        hydrateSavedItem: (it) => this.hydrateSavedItem(it),
        syncAllItemIconUrls: () => this.syncAllItemIconUrls(),
      },
      saved,
      restoreEquipment,
    )
    this.applyBossRespawnTimers()
  }

  /**
   * After a save loads: every lair still on its respawn timer loses the boss that the world
   * spawned on boot, and gets its respawn scheduled for the saved deadline. Expired timers are
   * dropped.
   */
  private applyBossRespawnTimers(): void {
    const timers = this.state.bossRespawnAt
    if (!timers) return
    const now = Date.now()
    for (const [key, due] of Object.entries(timers)) {
      if (typeof due !== 'number' || due <= now) {
        delete timers[key]
        continue
      }
      const lair = parseBossRespawnKey(key)
      if (!lair) continue
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i]
        if (e.dead || e.role !== 'boss' || e.isEvent || e.isRift) continue
        if (bossRespawnKey(e.type, e.homeX, e.homeZ) !== key) continue
        if (this.state.bossActive?.id === e.id) this.state.bossActive = null
        this.clearEnemyPendingAttack(e)
        releaseEnemyMesh(e.mesh)
        this.enemies.splice(i, 1)
      }
      scheduleBossRespawn(this.state, lair.type, lair.x, lair.z, due, (fn, ms) => this.scheduleTimeout(fn, ms), {
        enemies: this.enemies,
        spawnEnemy: (t, x, z, hx, hz) => this.spawnEnemy(t, x, z, hx, hz),
      })
    }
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

  /** Binds wallet address as player identity, migrates Guest progress to fresh wallets, or loads wallet save. */
  public syncWalletIdentity(address: string | null): void {
    const prev = this.state.walletAddress?.toLowerCase() ?? null
    const next = address?.toLowerCase() ?? null
    // Save outgoing wallet before switching accounts
    if (prev && prev !== next && this.state.started) {
      this.persistWalletProfile()
    }
    this.state.walletAddress = address
    this.fogOfWar.bindAccount(address)
    this.reloadSharedMarketFromStorage()
    this.tagOwnershipFlags()

    if (address && prev !== next && this.state.started) {
      const saved = readWalletSave(address)
      if (saved) {
        if (saved.classId && saved.classId !== this.state.classId) {
          applyClassSelection(this.state, saved.classId, false, false)
        }
        this.applyWalletSave(saved, true)
        this.buildPlayerMesh()
        this.pushFeed(
          `โหลดโปรไฟล์กระเป๋า ${shortAddress(address)} เรียบร้อย (ข้อมูล Guest แยกเก็บไว้ปลอดภัย)`,
          'text-sky-300 font-bold',
        )
      } else if (!prev) {
        // Smart Guest -> Fresh Wallet migration: preserve active Guest progress
        const hasGuestProgress =
          this.state.level > 1 ||
          this.state.xp > 0 ||
          this.state.gold > 0 ||
          this.state.gridItems.length > 0 ||
          this.discoveredWaystones.size > 1
        if (hasGuestProgress) {
          this.persistence.flushSave()
          this.pushFeed(
            'เชื่อมต่อกระเป๋า KUB สำเร็จ — โอนความคืบหน้าตัวละคร Guest เข้ากระเป๋าเรียบร้อย!',
            'text-emerald-300 font-bold',
          )
        }
      }
    }
    this.emit()
  }

  public startGame(classId: ClassId, playerName: string): void {
    this.audio.init()
    rememberClass(classId)
    const trimmed = playerName.trim()
    const saved = this.state.walletAddress ? readWalletSave(this.state.walletAddress) : null

    if (saved) {
      // Returning player: switch character class without wiping equipment or creating new starter items.
      applyClassSelection(this.state, classId, false, false)
      this.applyWalletSave(saved, true)
      if (trimmed) this.state.playerName = trimmed
    } else {
      // First time picking a character: grant starter equipment & starter pack once.
      applyClassSelection(this.state, classId, true, true)
      if (trimmed) this.state.playerName = trimmed
    }

    this.syncAllItemIconUrls()
    this.tagOwnershipFlags()
    this.buildPlayerMesh()
    this.playerGroup.position.set(HUB_SPAWN.x, 0, HUB_SPAWN.z)
    this.playerGroup.rotation.y = Math.PI // face north into the plaza (fountain / forge / market)
    this.snapCamFollow()
    this.fogOfWar.loadFromStorage()
    this.fogOfWar.reveal(this.playerGroup.position.x, this.playerGroup.position.z, 22, false)
    this.lastFogX = this.playerGroup.position.x
    this.lastFogZ = this.playerGroup.position.z
    this.state.started = true
    this.persistWalletProfile()
    this.warmAudio()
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
      this.audio.play('ui_deny')
      this.pushFeed(
        '🏠 ต้องกลับมาที่บ้านในเมือง Sunhaven เพื่อเปิดคลังเก็บของ! (กด [H] เพื่อวาร์ปกลับบ้าน)',
        'text-[#f2d69b]',
      )
      this.emit()
      return
    }
    this.activeModal = modal
    this.state.paused = modal !== null
    if (modal !== null && typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      document.exitPointerLock?.()
    }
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
      this.audio.play('ui_deny')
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
      settleOnGround(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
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
      '🏠 วาร์ปกลับหน้าบ้านพัก Sunhaven สำเร็จ — คลิกตัวบ้านหรือกด [H] เพื่อเปิดคลัง',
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

  public depositItemToStorage(itemUid: string, gx?: number, gy?: number, rotated?: boolean): void {
    StorageCtrl.depositItemToStorage(this.getControllerHost(), itemUid, gx, gy, rotated)
  }
  public withdrawItemFromStorage(itemUid: string, gx?: number, gy?: number, rotated?: boolean): void {
    StorageCtrl.withdrawItemFromStorage(this.getControllerHost(), itemUid, gx, gy, rotated)
  }
  public moveStorageItem(itemUid: string, gx: number, gy: number, rotated: boolean): void {
    StorageCtrl.moveStorageItem(this.getControllerHost(), itemUid, gx, gy, rotated)
  }
  public depositAllToStorage(keepConsumables = true): void {
    StorageCtrl.depositAllToStorage(this.getControllerHost(), keepConsumables)
  }

  public depositAllMaterialsToVault(): void {
    StorageCtrl.depositAllMaterials(this.getControllerHost())
  }
  public autoPackStorage(): void { StorageCtrl.autoPackStorage(this.getControllerHost()) }
  public withdrawAllFromStorage(): void { StorageCtrl.withdrawAllFromStorage(this.getControllerHost()) }
  public upgradeStorage(): void { StorageCtrl.upgradeStorage(this.getControllerHost()) }
  public depositVaultGold(amount: number): void { StorageCtrl.depositVaultGold(this.getControllerHost(), amount) }
  public withdrawVaultGold(amount: number): void { StorageCtrl.withdrawVaultGold(this.getControllerHost(), amount) }

  public closeModal(): void {
    if (this.activeModal === null && !this.state.paused) return
    const closing = this.activeModal
    this.activeModal = null
    this.state.paused = false
    if (closing === 'forge' || closing === 'alchemy' || closing === 'storage' || closing === 'market' || closing === 'inventory') {
      this.persistence.flushSave()
    }
    this.emit()
  }

  public notify(msg: string, colorClass = 'text-[#e5989b]'): void {
    this.pushFeed(msg, colorClass)
  }

  public toggleSound(): void {
    this.state.soundEnabled = this.audio.toggle()
    this.emit()
  }

  /** Told when the player switches the view (key or HUD button), so the choice can be saved. */
  public onCameraToggled: ((mode: 'isometric' | 'third_person') => void) | null = null

  public toggleCameraMode(): void {
    this.setCameraMode(this.cameraMode === 'isometric' ? 'third_person' : 'isometric', true)
    this.onCameraToggled?.(this.cameraMode)
  }

  /** Switch camera scheme. `announce` posts the control hint to the feed (user-initiated only). */
  public setCameraMode(mode: 'isometric' | 'third_person', announce = false): void {
    if (this.cameraMode === mode) return
    this.cameraMode = mode
    if (this.cameraMode === 'third_person') {
      // Align camera behind the player's current facing direction for a seamless transition
      this.thirdPersonYaw = this.playerGroup.rotation.y + Math.PI
      this.thirdPersonPitch = 0.34
      if (!this.touchMode && !this.activeModal) {
        try {
          this.canvas.requestPointerLock?.()
        } catch {
          // Browser may require a click on the canvas before granting pointer lock
        }
      }
      if (announce) {
        this.pushFeed(
          this.touchMode
            ? 'มุมมอง Third-Person — ลากนิ้วบนจอเพื่อหมุนกล้อง · จอยซ้ายเดิน'
            : 'โหมด Third-Person (3PS) — ขยับเมาส์หัน/เล็ง (คลิกจอเพื่อล็อก) · Esc ปลดเมาส์ · [V] สลับมุมมองบน',
          'text-sky-300 font-bold',
        )
      }
    } else {
      if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
        document.exitPointerLock?.()
      }
      // Align character with the fixed north-facing Isometric camera (-Z)
      this.thirdPersonYaw = 0
      this.playerGroup.rotation.y = Math.PI
      if (announce) {
        this.pushFeed(
          this.touchMode
            ? 'มุมมอง Isometric — จอยซ้ายเดิน · ปุ่มตีล็อกเป้าอัตโนมัติ'
            : 'โหมด Isometric มุมสูง (~55°) · กด [V] กลับ 3PS',
          'text-slate-300',
        )
      }
    }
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
    if (this.inKnightSkill()) return
    HeavyCtrl.triggerRmbHeavy(this.getCombatHost())
  }

  public setVirtualMove(dx: number, dz: number): void {
    const mag = Math.hypot(dx, dz)
    if (mag < 0.08) {
      this.virtualMoveX = 0
      this.virtualMoveZ = 0
      return
    }
    this.touchMode = true
    const clamped = Math.min(1, mag)
    this.virtualMoveX = (dx / mag) * clamped
    this.virtualMoveZ = (dz / mag) * clamped
  }

  public setVirtualSprint(pressed: boolean): void {
    this.virtualSprint = pressed
  }

  public setVirtualAim(dx: number, dz: number): void {
    const mag = Math.hypot(dx, dz)
    if (mag < 0.15) return
    this.setSkillAim(dx, dz)
  }

  /** Phone mode: drag/flick-to-aim a skill or attack. Pass (0,0) to clear. */
  public setSkillAim(dx: number, dz: number): void {
    const mag = Math.hypot(dx, dz)
    if (mag < 0.001) {
      this.skillAimDir = null
      return
    }
    this.touchMode = true
    const nx = dx / mag
    const nz = dz / mag
    this.skillAimDir = { x: nx, z: nz }
    if (this.state.started && !this.state.dying) {
      this.playerGroup.rotation.y = Math.atan2(nx, nz)
      this.updateTouchFacingAim()
    }
  }

  public setVirtualAttack(pressed: boolean): void {
    if (pressed) {
      this.audio.init()
      this.touchMode = true
    }
    this.virtualAttack = pressed
    if (pressed) {
      this.updateTouchFacingAim()
    }
  }

  /**
   * Phone mode: fire one immediate (or buffered up to 220ms) basic attack.
   * When dx/dz are provided (flick-aim), locks the shot along that direction even after finger release.
   */
  public queueVirtualAttack(dx?: number, dz?: number): void {
    this.audio.init()
    this.touchMode = true
    const mag = dx !== undefined && dz !== undefined ? Math.hypot(dx, dz) : 0
    const hasDir = mag > 0.001
    const dirX = hasDir ? dx! / mag : 0
    const dirZ = hasDir ? dz! / mag : 0
    if (hasDir && this.state.started && !this.state.dying) {
      this.playerGroup.rotation.y = Math.atan2(dirX, dirZ)
    }
    this.bufferedTouchAttack = {
      dirX,
      dirZ,
      hasDir,
      expiresAt: performance.now() + 220,
    }
  }

  public setTouchMode(enabled: boolean): void {
    this.touchMode = enabled
    if (!enabled) {
      this.virtualMoveX = 0
      this.virtualMoveZ = 0
      this.virtualSprint = false
      this.virtualAttack = false
      this.bufferedTouchAttack = null
      if (this.touchAimIndicator) this.touchAimIndicator.visible = false
    }
  }

  public getCameraZoom(): number {
    return this.camZoomTarget
  }

  public setCameraZoom(zoom: number): void {
    const clamped = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, zoom))
    this.camZoomTarget = clamped
    this.camZoom = clamped
  }

  public interactNearestPoi(): boolean {
    if (!this.state.started || this.activeModal || this.state.paused) return false
    return this.tryInteractNearestPoi()
  }

  private ensureTouchAimIndicator(): THREE.Group {
    if (this.touchAimIndicator) return this.touchAimIndicator
    const group = new THREE.Group()
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.04, 24), ringMat)
    ring.rotation.x = -Math.PI / 2
    group.add(ring)

    const arrowShape = new THREE.Shape()
    arrowShape.moveTo(0, 1.55)
    arrowShape.lineTo(0.26, 1.12)
    arrowShape.lineTo(-0.26, 1.12)
    arrowShape.closePath()
    const arrowGeo = new THREE.ShapeGeometry(arrowShape)
    arrowGeo.rotateX(Math.PI / 2)
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const arrow = new THREE.Mesh(arrowGeo, arrowMat)
    group.add(arrow)
    group.visible = false
    this.scene.add(group)
    this.touchAimIndicator = group
    this.touchAimArrowMat = arrowMat
    return group
  }

  private readonly touchTargetDir = { x: 0, z: 0 }

  /**
   * Touch aim assist: with no drag-aim, point attacks at the nearest living enemy within
   * ~15u, preferring the one the stick points toward (within 110°). Writes touchTargetDir.
   */
  private findTouchAutoTarget(
    px: number,
    pz: number,
    mvX: number,
    mvZ: number,
    mvMag: number,
  ): boolean {
    const RANGE = 15
    const hasMove = mvMag > 0.08
    const yaw = this.playerGroup.rotation.y
    const fx = hasMove ? mvX / mvMag : Math.sin(yaw)
    const fz = hasMove ? mvZ / mvMag : Math.cos(yaw)
    let best: EnemyEntity | null = null
    let bestScore = Infinity
    for (const e of this.enemies) {
      if (e.dead || e.hp <= 0) continue
      const dx = e.x - px
      const dz = e.z - pz
      const d = Math.hypot(dx, dz)
      if (d > RANGE || d < 0.01) continue
      const cos = (dx * fx + dz * fz) / d
      if (cos < -0.34) continue // behind the player (> ~110°)
      const score = d * (1.6 - 0.6 * Math.max(0, cos))
      if (score < bestScore) {
        bestScore = score
        best = e
      }
    }
    if (!best) return false
    const dx = best.x - px
    const dz = best.z - pz
    const d = Math.hypot(dx, dz)
    this.touchTargetDir.x = dx / d
    this.touchTargetDir.z = dz / d
    return true
  }

  private updateTouchFacingAim(): void {
    const px = this.playerGroup.position.x
    const py = this.playerGroup.position.y
    const pz = this.playerGroup.position.z

    // Aim along drag-aim first, else active movement (joystick or WASD), else current facing yaw
    const kbX =
      (this.keys['d'] || this.keys['arrowright'] ? 1 : 0) -
      (this.keys['a'] || this.keys['arrowleft'] ? 1 : 0)
    const kbZ =
      (this.keys['s'] || this.keys['arrowdown'] ? 1 : 0) -
      (this.keys['w'] || this.keys['arrowup'] ? 1 : 0)
    const rawMoveX = this.virtualMoveX !== 0 || this.virtualMoveZ !== 0 ? this.virtualMoveX : kbX
    const rawMoveZ = this.virtualMoveX !== 0 || this.virtualMoveZ !== 0 ? this.virtualMoveZ : kbZ
    const moveMag = Math.hypot(rawMoveX, rawMoveZ)
    let dirX: number
    let dirZ: number

    if (this.skillAimDir) {
      dirX = this.skillAimDir.x
      dirZ = this.skillAimDir.z
    } else if (this.touchMode && this.findTouchAutoTarget(px, pz, rawMoveX, rawMoveZ, moveMag)) {
      dirX = this.touchTargetDir.x
      dirZ = this.touchTargetDir.z
    } else if (moveMag > 0.08) {
      dirX = rawMoveX / moveMag
      dirZ = rawMoveZ / moveMag
    } else {
      const yaw = this.playerGroup.rotation.y
      dirX = Math.sin(yaw)
      dirZ = Math.cos(yaw)
    }

    this.aimPoint.set(px + dirX * 12, py, pz + dirZ * 12)

    // Update subtle ground aim indicator in Touch Mode
    if (this.touchMode && this.state.started && !this.state.dying) {
      const ind = this.ensureTouchAimIndicator()
      ind.visible = true
      ind.position.set(px, py + 0.08, pz)
      ind.rotation.y = Math.atan2(dirX, dirZ)
      if (this.touchAimArrowMat) {
        this.touchAimArrowMat.color.setHex(this.skillAimDir ? 0xfbbf24 : 0x38bdf8)
      }
    } else if (this.touchAimIndicator) {
      this.touchAimIndicator.visible = false
    }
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

  private readonly centerNDC = new THREE.Vector2(0, 0)

  private transformMoveByCamera(mx: number, mz: number): [number, number] {
    if (this.cameraMode !== 'third_person' || (mx === 0 && mz === 0)) return [mx, mz]
    const inputForward = -mz
    const inputRight = mx
    const fx = -Math.sin(this.thirdPersonYaw)
    const fz = -Math.cos(this.thirdPersonYaw)
    const rx = Math.cos(this.thirdPersonYaw)
    const rz = -Math.sin(this.thirdPersonYaw)
    return [rx * inputRight + fx * inputForward, rz * inputRight + fz * inputForward]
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
    ;[mx, mz] = this.transformMoveByCamera(mx, mz)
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
        pills.push({ label: 'Boss Seal', value: `+${q.rewardSeal}`, colorClass: 'text-[#ff8aa1]', iconSrc: '/stud-ui/icons_ink/key_ink.webp' })
      }
      window.dispatchEvent(
        new CustomEvent('vr:reward-popup', {
          detail: {
            kind: 'quest',
            badge: 'Quest Complete!',
            title: q.title,
            subtitle: 'ภารกิจสำเร็จ! รับรางวัลเรียบร้อยแล้ว',
            rarity: q.rewardSeal ? 'rare' : 'uncommon',
            fallbackIconSrc: '/stud-ui/icons_ink/trophy_ink.webp',
            pills,
            buttonLabel: 'รับรางวัล!',
          },
        }),
      )
    }
    this.emit()
  }

  public enhanceWeapon(useProtection = false): void { void this.enhanceSlot('weapon', useProtection) }
  public async enhanceSlot(slotId: EquipmentSlotId, useProtection = false): Promise<void> { await ForgeCtrl.enhanceSlot(this.getControllerHost(), slotId, useProtection) }
  public repairAllEquipped(): void { ForgeCtrl.repairAllEquipped(this.getControllerHost()) }
  public toggleItemLock(itemUid: string): void { ForgeCtrl.toggleItemLock(this.getControllerHost(), itemUid) }
  public corruptItem(itemUid: string): void { ForgeCtrl.corruptItem(this.getControllerHost(), itemUid) }
  public synthesizeSoulCards(cardUids: string[]): void { ForgeCtrl.synthesizeSoulCards(this.getControllerHost(), cardUids) }
  public reforgeItemAffixes(itemUid: string, lockedAffixIndex?: number): void { ForgeCtrl.reforgeItemAffixes(this.getControllerHost(), itemUid, lockedAffixIndex) }

  public claimSagaQuest(questId: string): void { QuestEngineCtrl.claimSagaQuest(this.getControllerHost(), questId) }
  public togglePinQuest(questId: string): void { QuestEngineCtrl.togglePinQuest(this.getControllerHost(), questId) }
  public sealToArchive(itemUid: string): void { ForgeCtrl.sealToArchive(this.getControllerHost(), itemUid) }
  public extractAffixEssence(itemUid: string, affixIndex: number): void { ForgeCtrl.extractAffixEssence(this.getControllerHost(), itemUid, affixIndex) }
  public imbueAffixEssence(targetUid: string, essenceId: string, replaceIndex = 0): void { ForgeCtrl.imbueAffixEssence(this.getControllerHost(), targetUid, essenceId, replaceIndex) }
  public awakenGear(targetUid: string, fodderUid: string): void { ForgeCtrl.awakenGear(this.getControllerHost(), targetUid, fodderUid) }
  public rerollHuntBoard(): void { QuestEngineCtrl.rerollHuntBoard(this.getControllerHost()) }
  public activateHuntContract(offerId?: string, juiced = false): void { QuestEngineCtrl.activateHuntContract(this.getControllerHost(), offerId, juiced) }
  public claimHuntContract(): void { QuestEngineCtrl.claimHuntContract(this.getControllerHost()) }
  public toggleCompass(): void { QuestEngineCtrl.toggleCompass(this.getControllerHost()) }
  public pingQuestOnAtlas(questId?: string): void { QuestEngineCtrl.pingQuestOnAtlas(this.getControllerHost(), questId) }

  public extractCardFromEquipped(targetSlot: EquipmentSlotId, cardIdx = 0): void { ForgeCtrl.extractCardFromEquipped(this.getControllerHost(), targetSlot, cardIdx) }
  public salvageAllJunk(): void { ForgeCtrl.salvageAllJunk(this.getControllerHost()) }
  public splitGridItemStack(itemUid: string): void { ForgeCtrl.splitGridItemStack(this.getControllerHost(), itemUid) }
  public socketCardIntoEquipped(cardUid: string, targetSlot: EquipmentSlotId): void { ForgeCtrl.socketCardIntoEquipped(this.getControllerHost(), cardUid, targetSlot) }
  public craftRecipe(recipeId: string): void { ForgeCtrl.craftRecipe(this.getControllerHost(), recipeId) }
  public equipFromGrid(itemUid: string, targetSlot?: EquipmentSlotId): void { ForgeCtrl.equipFromGrid(this.getControllerHost(), itemUid, targetSlot) }
  public unequipToGrid(slotId: EquipmentSlotId, targetGx?: number, targetGy?: number, preferredRot?: boolean): void { ForgeCtrl.unequipToGrid(this.getControllerHost(), slotId, targetGx, targetGy, preferredRot) }
  public moveGridItem(itemUid: string, gx: number, gy: number, rotated: boolean): void { ForgeCtrl.moveGridItem(this.getControllerHost(), itemUid, gx, gy, rotated) }
  public autoPackPack(): void { ForgeCtrl.autoPackPack(this.getControllerHost()) }
  public useItem(itemUid: string): void { ForgeCtrl.consumeItem(this.getControllerHost(), itemUid) }
  public dropItem(itemUid: string): void { ForgeCtrl.dropItem(this.getControllerHost(), itemUid) }
  public salvageItemForGold(itemUid: string): void { ForgeCtrl.salvageItemForGold(this.getControllerHost(), itemUid) }

  public openMarketForItem(itemUid: string): void { MarketCtrl.openMarketForItem(this.getControllerHost(), itemUid) }
  public setMarketTab(tab: MarketTab): void { MarketCtrl.setMarketTab(this.getControllerHost(), tab) }
  public setMarketFilter(partial: Partial<MarketFilter>): void { MarketCtrl.setMarketFilter(this.getControllerHost(), partial) }
  public completeMarketBuyOnChain(listingId: string, kubPaidLabel: string, txHash: string): boolean { return MarketCtrl.completeMarketBuyOnChain(this.getControllerHost(), listingId, kubPaidLabel, txHash) }
  public canReceiveMarketBuy(listingId: string) { return MarketCtrl.canReceiveMarketBuy(this.getControllerHost(), listingId) }
  public listGridItem(itemUid: string, rawPrice: number, currency: MarketCurrency = 'KUB'): void { MarketCtrl.listGridItem(this.getControllerHost(), itemUid, rawPrice, currency) }
  public listPouchMaterial(matKey: MaterialKey, tplId: string, rawQty: number, rawPrice: number, unitSuggest: number, currency: MarketCurrency = 'KUB'): void { MarketCtrl.listPouchMaterial(this.getControllerHost(), matKey, tplId, rawQty, rawPrice, unitSuggest, currency) }
  public consumeGridItemAfterOnChainList(itemUid: string, txLabel: string, matKey?: MaterialKey | null): void { MarketCtrl.consumeGridItemAfterOnChainList(this.getControllerHost(), itemUid, txLabel, matKey) }
  public receiveBoughtOnChainRelic(relic: Parameters<typeof MarketCtrl.receiveBoughtOnChainRelic>[1]): void { MarketCtrl.receiveBoughtOnChainRelic(this.getControllerHost(), relic) }
  public cancelListing(listingId: string): void { MarketCtrl.cancelListing(this.getControllerHost(), listingId) }

  /** Post a P2P Buy Order (ตั้งรับซื้อ) for any catalog item at any KUB or USDT micro-price. */
  public postBuyOrder(
    templateId: string,
    rawQty: number,
    rawPrice: number,
    currency: MarketCurrency = 'KUB',
  ): void {
    MarketCtrl.postBuyOrder(this.getControllerHost(), templateId, rawQty, rawPrice, currency)
  }

  public cancelBuyOrder(orderId: string): void {
    MarketCtrl.cancelBuyOrder(this.getControllerHost(), orderId)
  }

  /** Fulfill someone else's Buy Order using a matching tradable item from bag or pouch. */
  public fulfillBuyOrder(orderId: string): boolean {
    return MarketCtrl.fulfillBuyOrder(this.getControllerHost(), orderId)
  }

  /** Lairs whose boss is on its respawn timer, for the Atlas countdown. */
  private getBossRespawnMarkers(): Array<{ x: number; z: number; msLeft: number }> {
    const timers = this.state.bossRespawnAt
    if (!timers) return []
    const now = Date.now()
    const out: Array<{ x: number; z: number; msLeft: number }> = []
    for (const [key, due] of Object.entries(timers)) {
      if (typeof due !== 'number' || due <= now) continue
      const lair = parseBossRespawnKey(key)
      if (lair) out.push({ x: lair.x, z: lair.z, msLeft: due - now })
    }
    return out
  }

  /** Hunting grounds out of rich kills: minutes until each is full again. */
  private getThinGrounds(): Map<string, number> {
    const out = new Map<string, number>()
    for (const key of Object.keys(this.state.huntStock ?? {})) {
      if (huntStockLeft(this.state, key) < GROUND_STOCK / 4) out.set(key, huntStockMinutes(this.state, key))
    }
    return out
  }

  public drawAtlasMap(
    canvas: HTMLCanvasElement,
    selectedZoneId: number,
    hoveredZoneId: number,
    layers: MapLayerFlags,
    view?: MapViewTransform,
  ): void {
    drawWorldMapCanvas(canvas, {
      river: this.river,
      resourceNodes: this.resourceNodes,
      highlightRareNodes: GatheringCtrl.getProspectorBonuses(this.state).highlightRareNodes,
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
      fogOfWar: this.fogOfWar,
      bossRespawns: this.getBossRespawnMarkers(),
      thinGrounds: this.getThinGrounds(),
      selectedZoneId,
      hoveredZoneId,
      layers,
      view,
    })
  }

  // =========================================================================
  // GAMEPLAY LOGIC (Combat, Loot, Quests, World Events)
  // =========================================================================

  protected canFitItemInPack(item: ItemInstance): boolean {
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

  protected addItemToPlayerPack(item: ItemInstance, silent = false) {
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
    if (this.activeModal) emitFeedNotice(msg, colorClass)
    this.feed = [{ id, msg, colorClass }, ...this.feed].slice(0, 4)
    this.emit()
    this.scheduleTimeout(() => {
      const prevLen = this.feed.length
      this.feed = this.feed.filter((f) => f.id !== id)
      if (this.feed.length !== prevLen) this.emit()
    }, 5800)
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count = 8): void {
    const baseGround = getWalkableHeight(x, z)
    for (let i = 0; i < count; i++) {
      this.particlePool.spawnDebris(
        x,
        baseGround + y,
        z,
        (Math.random() - 0.5) * 8,
        3 + Math.random() * 5,
        (Math.random() - 0.5) * 8,
        0.45 + Math.random() * 0.25,
        colorHex,
      )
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
    const len = Math.hypot(dirX, dirZ) || 1
    const nx = dirX / len
    const nz = dirZ / len
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * 0.6
      const py = y + Math.random() * 0.4
      const pz = z + (Math.random() - 0.5) * 0.6
      const spd = speed * (0.65 + Math.random() * 0.55)
      this.particlePool.spawnFire(
        px,
        py,
        pz,
        nx * spd + (Math.random() - 0.5) * 4,
        1.2 + Math.random() * 3.5,
        nz * spd + (Math.random() - 0.5) * 4,
        0.35 + Math.random() * 0.35,
        colors[i % colors.length],
      )
    }
  }

  private createBossControllerContext(): BossControllerContext {
    return {
      scene: this.scene,
      playerPos: this.playerGroup.position,
      aoeWarnings: this.aoeWarnings,
      playAudio: (sfx, at, rate, gain) => this.audio.play(sfx, { x: at?.x, z: at?.z, rate, gain }),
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
      // Shared projectile geometry/materials stay alive for the next shot
      if (m.geometry && !isSharedGpuResource(m.geometry)) m.geometry.dispose()
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats) if (!isSharedGpuResource(mat)) mat.dispose()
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
      // In the wild only its own group answers, so you choose how many you fight
      if ((source.spawn?.route || ally.spawn?.route) && ally.spawn?.packId !== source.spawn?.packId) continue
      if (Math.hypot(ally.x - source.x, ally.z - source.z) <= radius) {
        ally.aiState = 'chase'
      }
    }
  }

  /** Per-frame hosts for the skill-zone/rift and enemy-status steps, built once (live getters). */
  private skillZoneHostCache: Parameters<typeof FrameSim.stepActiveSkillZonesAndRift>[0] | null = null
  private enemyStatusHostCache: Parameters<typeof FrameSim.stepEnemyStatusAndPoise>[0] | null = null

  private getSkillZoneHost(): Parameters<typeof FrameSim.stepActiveSkillZonesAndRift>[0] {
    if (!this.skillZoneHostCache) {
      this.skillZoneHostCache = this.bindHost<Parameters<typeof FrameSim.stepActiveSkillZonesAndRift>[0]>((self) => ({
        get state() { return self.state },
        get playerGroup() { return self.playerGroup },
        get enemies() { return self.enemies },
        get activeSkillZones() { return self.activeSkillZones },
        get shrineStates() { return self.shrineStates },
        get vfxManager() { return self.vfxManager },
        applyHitToEnemy: (e, d, m, f, p) => self.applyHitToEnemy(e, d, m, f, p),
        spawnRiftWave: (r, c) => self.spawnRiftWave(r, c),
        spawnGroundRingAoe: (o) => self.spawnGroundRingAoe(o),
        clearRiftArenaVisuals: () => self.clearRiftArenaVisuals(),
        snapCamFollow: () => self.snapCamFollow(),
        pushFeed: (m, c) => self.pushFeed(m, c),
        emit: () => self.emit(),
      }))
    }
    return this.skillZoneHostCache
  }

  private getEnemyStatusHost(): Parameters<typeof FrameSim.stepEnemyStatusAndPoise>[0] {
    if (!this.enemyStatusHostCache) {
      this.enemyStatusHostCache = this.bindHost<Parameters<typeof FrameSim.stepEnemyStatusAndPoise>[0]>((self) => ({
        get enemies() { return self.enemies },
        get vfxManager() { return self.vfxManager },
        spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
        handleEnemyKill: (e) => self.handleEnemyKill(e),
      }))
    }
    return this.enemyStatusHostCache
  }

  /** Built once (live getters), so spawning a projectile or telegraph allocates no host object. */
  private spawnHostCache: SpawnCtrl.SpawnHost | null = null

  private getSpawnHost(): SpawnCtrl.SpawnHost {
    if (!this.spawnHostCache) {
      this.spawnHostCache = this.bindHost<SpawnCtrl.SpawnHost>((self) => ({
        get scene() { return self.scene },
        get playerGroup() { return self.playerGroup },
        get aimPoint() { return self.aimPoint },
        get aoeWarnings() { return self.aoeWarnings },
        get projectiles() { return self.projectiles },
        get worldDrops() { return self.worldDrops },
        get vfxManager() { return self.vfxManager },
        get audio() { return self.audio },
        get assets() { return self.assets },
        rarityBeamColor: (r) => self.rarityBeamColor(r),
      }))
    }
    return this.spawnHostCache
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
    SpawnCtrl.spawnGroundRingAoe(this.getSpawnHost(), opts)
  }

  private spawnEnemyMeleeTelegraph(
    e: EnemyEntity,
    range: number,
    arcAngle: number,
    colorHex: number,
  ): THREE.Mesh {
    return SpawnCtrl.spawnEnemyMeleeTelegraph(this.getSpawnHost(), e, range, arcAngle, colorHex)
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
    SpawnCtrl.spawnEnemyProjectile(this.getSpawnHost(), e, dirX, dirZ, speed, dmg, color, radius)
  }

  private spawnFloatingText(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    colorClass = 'text-amber-300',
  ): void {
    const layer = this.domRefs.worldUiLayer
    if (!layer || this.disposed) return

    // Hard cap at 40 active popups (O(1) array shift instead of DOM querySelector)
    if (this.activeFloatingTexts.length >= 40) {
      const oldest = this.activeFloatingTexts.shift()
      if (oldest) this.releaseFloatingEl(oldest.el)
    }

    const upper = text.toUpperCase()
    const isHeal = text.startsWith('+') && /emerald|green|lime/.test(colorClass)
    const isCallout = /POISE|BREAK|EXECUTE|PHASE|LEVEL|IMMUNE|BLOCK|DODGE|SHIELD/.test(upper)
    const isStatus = /BURN|BLEED|FROST|SLOW|STUN|POISON/.test(upper)
    const isCrit =
      !isCallout &&
      !isHeal &&
      (upper.includes('CRIT') || (text.includes('!') && /\d/.test(text)))

    const variantClass = isCallout
      ? 'dmg-float-callout'
      : isCrit
        ? 'dmg-float-crit'
        : isHeal
          ? 'dmg-float-heal'
          : isStatus
            ? 'dmg-float-status'
            : ''

    const el = this.floatingTextPool.pop() ?? document.createElement('div')
    el.className = `dmg-float ${variantClass} ${isCrit ? 'text-[#ffe14d]' : colorClass}`.trim()
    el.textContent = text
    el.style.opacity = '0'
    el.style.display = ''
    if (el.parentNode !== layer) layer.appendChild(el)

    const angle = Math.random() * Math.PI * 2
    const horizSpeed = isHeal ? 0.25 : isCallout ? 0.4 : isCrit ? 2.1 : 1.75
    const baseGroundY = getWalkableHeight(worldX, worldZ)

    this.activeFloatingTexts.push({
      el,
      wx: worldX + (Math.random() - 0.5) * (isCrit || isCallout ? 0.55 : 0.75),
      wy: baseGroundY + worldY + (isCrit ? 0.35 : 0.1),
      wz: worldZ + (Math.random() - 0.5) * (isCrit || isCallout ? 0.55 : 0.75),
      vx: Math.cos(angle) * horizSpeed * (0.45 + Math.random() * 0.55),
      vy: isHeal ? 2.3 : isCallout ? 2.8 : isCrit ? 4.4 : isStatus ? 2.2 : 3.4,
      vz: Math.sin(angle) * horizSpeed * (0.45 + Math.random() * 0.55),
      gravity: isHeal ? 1.2 : isCallout ? 4.2 : isCrit ? 8.8 : 7.6,
      elapsed: 0,
      duration: isCallout ? 1.05 : isCrit ? 0.92 : isHeal ? 0.85 : isStatus ? 0.72 : 0.76,
      tiltDeg: isHeal ? 0 : (Math.random() * 2 - 1) * (isCrit ? 11 : isCallout ? 6 : 7),
      peakScale: isCrit ? 1.62 : isCallout ? 1.48 : isStatus ? 1.15 : 1.32,
      restScale: isCrit ? 1.08 : isCallout ? 1.05 : isStatus ? 0.92 : 0.98,
      punch: isCrit || isCallout,
    })

    // Start single shared rAF loop only when idle
    if (!this.floatingTextRafId) {
      this.floatingTextLastNow = performance.now()
      this.floatingTextRafId = window.requestAnimationFrame(this.stepFloatingTexts)
    }
  }

  private releaseFloatingEl(el: HTMLDivElement): void {
    el.style.display = 'none'
    if (this.floatingTextPool.length < 40) this.floatingTextPool.push(el)
    else el.remove()
  }

  private readonly stepFloatingTexts = (now: number): void => {
    const list = this.activeFloatingTexts
    if (this.disposed || list.length === 0) {
      for (let i = 0; i < list.length; i++) list[i].el.remove()
      list.length = 0
      if (this.disposed) {
        for (const el of this.floatingTextPool) el.remove()
        this.floatingTextPool.length = 0
      }
      this.floatingTextRafId = 0
      return
    }
    // Same pacing as the game loop on 105 Hz+ screens (~60 updates/s); motion is dt-based
    if (this.refreshDivisor > 1 && now - this.floatingTextLastNow < 12) {
      this.floatingTextRafId = window.requestAnimationFrame(this.stepFloatingTexts)
      return
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - this.floatingTextLastNow) / 1000))
    this.floatingTextLastNow = now
    const halfW = window.innerWidth * 0.5
    const halfH = window.innerHeight * 0.5
    const proj = this.floatingProj

    let write = 0
    for (let i = 0; i < list.length; i++) {
      const f = list[i]
      f.elapsed += dt
      const p = f.elapsed / f.duration
      if (p >= 1) {
        this.releaseFloatingEl(f.el)
        continue
      }

      f.wx += f.vx * dt
      f.wz += f.vz * dt
      f.wy += f.vy * dt
      f.vy -= f.gravity * dt

      proj.set(f.wx, f.wy, f.wz).project(this.camera)
      if (proj.z > 1) {
        f.el.style.opacity = '0'
      } else {
        const sx = (proj.x + 1) * halfW
        const sy = (1 - proj.y) * halfH

        let scale: number
        if (p < 0.14) {
          const k = p / 0.14
          scale = 0.35 + (f.peakScale - 0.35) * (1 - (1 - k) * (1 - k))
        } else if (p < 0.34) {
          const k = (p - 0.14) / 0.2
          scale = f.peakScale + (f.restScale - f.peakScale) * k
        } else {
          scale = f.restScale * (1 - (p - 0.34) * 0.16)
        }

        const jx = f.punch && p < 0.18 ? (Math.random() - 0.5) * 6 : 0
        const jy = f.punch && p < 0.18 ? (Math.random() - 0.5) * 5 : 0
        const alpha = p < 0.62 ? 1 : 1 - (p - 0.62) / 0.38

        f.el.style.transform = `translate3d(${(sx + jx).toFixed(1)}px, ${(sy + jy).toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)}) rotate(${(f.tiltDeg * (1 - p * 0.35)).toFixed(1)}deg)`
        f.el.style.opacity = alpha.toFixed(3)
      }

      list[write++] = f
    }
    list.length = write

    this.floatingTextRafId = list.length > 0 ? window.requestAnimationFrame(this.stepFloatingTexts) : 0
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

  protected enemiesInMeleeArc(reach: number, minDot: number, maxTargets: number): EnemyEntity[] {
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
  /** Same priority as before (bosses/rift, then fighting mobs, then closest); stable sort, no per-frame closure or slice. */
  private readonly aiPriorityCompare = (a: EnemyEntity, b: EnemyEntity): number => {
    const pPos = this.playerGroup.position
    const pa = a.role === 'boss' || a.isRift ? -100000 : a.aiState !== 'patrol' ? -50000 : 0
    const pb = b.role === 'boss' || b.isRift ? -100000 : b.aiState !== 'patrol' ? -50000 : 0
    const da = (pPos.x - a.x) ** 2 + (pPos.z - a.z) ** 2 + pa
    const db = (pPos.x - b.x) ** 2 + (pPos.z - b.z) ** 2 + pb
    return da - db
  }

  private topAiEnemies(visible: readonly EnemyEntity[], max: number): EnemyEntity[] {
    const sorted = this.copyIntoScratch(this.aiSortScratch, visible).sort(this.aiPriorityCompare)
    if (sorted.length > max) sorted.length = max
    return sorted
  }

  private copyIntoScratch<T>(scratch: T[], src: readonly T[]): T[] {
    scratch.length = src.length
    for (let i = 0; i < src.length; i++) scratch[i] = src[i]
    return scratch
  }

  private updateCursorAimPoint(): void {
    const aimNDC = this.cameraMode === 'third_person' ? this.centerNDC : this.mouseNDC
    this.raycaster.setFromCamera(aimNDC, this.camera)
    const ray = this.raycaster.ray
    let bestEnemy: EnemyEntity | null = null
    let bestRayDist = Infinity
    const center = this.aimCenterScratch
    const closest = this.aimClosestScratch
    const ppx = this.playerGroup.position.x
    const ppz = this.playerGroup.position.z

    for (const e of this.enemies) {
      if (e.dead) continue
      const adx = e.x - ppx
      const adz = e.z - ppz
      if (adx * adx + adz * adz > 42 * 42) continue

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
    if (this.cameraMode === 'third_person') {
      const fx = -Math.sin(this.thirdPersonYaw)
      const fz = -Math.cos(this.thirdPersonYaw)
      this.aimPoint.set(
        this.playerGroup.position.x + fx * 24,
        this.playerGroup.position.y + 1.2,
        this.playerGroup.position.z + fz * 24,
      )
      return
    }
    raymarchTerrain(ray, this.aimPoint)
  }

  private playFootstep(run: boolean): void {
    const p = this.playerGroup.position
    const hero = HERO_STEP[this.state.classId]
    const gain = hero.gain * (run ? 1.2 : 0.85)
    this.audio.play(`step_${surfaceAt(p.x, p.z)}`, { gain, rate: hero.rate * (run ? 1.04 : 1) })
  }

  /** Loads the sounds this hero can meet before they are first needed. */
  private warmAudio(): void {
    const cls = this.state.classId
    const skills = { knight: 'knight_', barbarian: 'berserk_', mage: 'mage_', ranger: 'ranger_', rogue: 'rogue_', summoner: 'summon_' }[cls]
    const shared = /^(step_|hit_|swing_|shot_|heavy_|dash|hurt_|block)/
    this.audio.prewarm(SOUND_IDS.filter((id) => id.startsWith(`voice_${cls}_`) || id.startsWith(skills)))
    this.audio.prewarm(SOUND_IDS.filter((id) => shared.test(id)))
    this.audio.prewarm(SOUND_IDS.filter((id) => /^(mon_|blast_|breath_|boss_|alert_|gather_|ui_|poise_|body_|perfect_)/.test(id)))
  }

  private triggerCamShake(amount: number): void {
    this.camShake = Math.min(0.85, Math.max(this.camShake, amount))
  }

  private triggerPerfectDodge(_label = 'PERFECT DODGE!'): void {
    // True Perfect Dodge: triggers ONLY during active Space Dash i-frames (never hurt/skill invuln)
    if (this.dashInvulnTimer <= 0) return
    this.perfectDodgeBuff = 2.0
    this.state.dashCd = Math.max(0, this.state.dashCd - 0.55)
    this.audio.play('perfect_dodge')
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

  protected flashEnemyMesh(e: EnemyEntity): void {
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

  protected rarityFeedColor(rarity: Rarity): string {
    if (rarity === 'mythic') return 'text-orange-300 font-bold'
    if (rarity === 'epic') return 'text-purple-300 font-semibold'
    if (rarity === 'rare') return 'text-sky-300 font-semibold'
    if (rarity === 'uncommon') return 'text-emerald-300'
    return 'text-[#e6dccb]'
  }

  protected spawnWorldDrop(opts: {
    kind: 'gold' | 'hp_orb' | 'item'
    x: number
    z: number
    amount?: number
    item?: ItemInstance
    spread?: number
  }): void {
    SpawnCtrl.spawnWorldDrop(this.getSpawnHost(), opts)
  }

  protected rollFarmedItem(tplId: string, tier: number): ItemInstance | null {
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

  protected hasSet4pc(setId: string): boolean {
    const sets = getActiveSetBonuses(this.state.equipment)
    return sets.some((s) => s.setId === setId && s.count >= 4)
  }

  private applyHitToEnemy(
    e: EnemyEntity,
    mul = 1,
    isMelee = false,
    forceCrit = false,
    poiseDmg = 14,
  ): void {
    CombatCtrl.applyHitToEnemy(this.getCombatHost(), e, mul, isMelee, forceCrit, poiseDmg)
  }

  private meleeStrike(profile?: ReturnType<GameEngine['getWeaponCombatProfile']>): void {
    CombatCtrl.meleeStrike(this.getCombatHost(), profile)
  }

  private spawnWeaponProjectiles(
    pStyle: ProjectileStyle,
    w: ItemInstance,
    maxRange: number,
    dmgMul: number,
  ): void {
    SpawnCtrl.spawnWeaponProjectiles(this.getSpawnHost(), pStyle, w, maxRange, dmgMul)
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
    let pStyle = this.getProjectileStyleForWeapon(weaponModel)
    let anim = combat.attack
    let dmgMul = combat.dmgMul
    // Casters and archers shoot in threes like every other weapon; the Mage's third star bursts,
    // the Ranger's third arrow pierces
    if (this.playerClips && (combat.attack === 'shoot_magic' || combat.attack === 'shoot_bow')) {
      const step = this.skills.takeDrawnShot() ? 2 : this.comboStep
      anim = `${combat.attack}${step + 1}`
      this.comboStep = ((step + 1) % 3) as 0 | 1 | 2
      this.state.comboStep = this.comboStep
      this.comboResetTimer = 1.6
      if (this.state.classId === 'mage') {
        const star = this.skills.starShot(step, pStyle.speed)
        pStyle = star.style
        dmgMul *= star.mul
      } else if (this.state.classId === 'ranger' && combat.attack === 'shoot_bow') {
        const arrow = this.skills.windShot(step, pStyle.speed)
        pStyle = arrow.style
        dmgMul *= arrow.mul
      } else if (this.state.classId === 'summoner' && combat.attack === 'shoot_magic') {
        pStyle = this.skills.spiritShot(step, pStyle.speed)
      }
    }
    this.setPlayerAnim(anim, { force: true, loop: false, lock: combat.attackLock })
    this.spawnWeaponProjectiles(pStyle, w, combat.range, dmgMul)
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

  protected advanceQuest(key: keyof QuestCounts, amount = 1): void {
    this.state.questCounts[key] = (this.state.questCounts[key] || 0) + amount
    this.emit()
  }

  private handleEnemyKill(e: EnemyEntity): void {
    LootCtrl.handleEnemyKill(this.getLootHost(), e)
  }

  protected handleNodeHarvest(n: ResourceNode): void {
    GatheringCtrl.harvestResourceNode(this.getGatheringHost(), n)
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
    this.audio.play('alert_horn')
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
      this.spawnResourceNode('mythril', spot.x - 2.2, spot.z + 1.5, true, 'pure'),
      this.spawnResourceNode('mythril', spot.x + 2.2, spot.z - 1.2, true, 'pristine'),
    ]
    const chest = this.spawnTreasureChest(spot.x, spot.z, 110, true)
    this.spawnEnemy('chieftain', spot.x + 3.5, spot.z + 3, spot.x, spot.z, true)

    this.state.activeEvent = { ...spot, timeLeft: 90, beamMesh: beam, nodes, chest }
    this.lastEventSec = 90
    this.pushFeed(
      `☄️ World Event: อุกกาบาต Mythril ตกที่${spot.name}! เปิดแผนที่ [M] แล้วรีบวิ่งไปขุด!`,
      'text-sky-300 font-semibold',
    )
    this.audio.play('alert_horn')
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
    CombatCtrl.damagePlayer(this.getCombatHost(), amount, knockback)
  }

  // =========================================================================
  // INPUT & WINDOW EVENTS
  // =========================================================================

  private bindEvents(): void {
    this.unbindInput = InputCtrl.bindInputEvents(
      this.bindHost((self) => ({
        get state() { return self.state },
        get canvas() { return self.canvas },
        get camera() { return self.camera },
        get renderer() { return self.renderer },
        get playerGroup() { return self.playerGroup },
        get audio() { return self.audio },
        get worldLabels() { return self.worldLabels },
        get devCheats() { return self.devCheats },
        get keys() { return self.keys },
        get mouseNDC() { return self.mouseNDC },
        get activeModal() { return self.activeModal },
        get touchMode() { return self.touchMode },
        get mouseDown() { return self.mouseDown },
        set mouseDown(v) { self.mouseDown = v },
        get hoveredPoi() { return self.hoveredPoi },
        set hoveredPoi(v) { self.hoveredPoi = v },
        get pendingBuildingClick() { return self.pendingBuildingClick },
        set pendingBuildingClick(v) { self.pendingBuildingClick = v },
        get camZoom() { return self.camZoomTarget },
        set camZoom(v) { self.camZoomTarget = v },
        get pinchLastDist() { return self.pinchLastDist },
        set pinchLastDist(v) { self.pinchLastDist = v },
        get cameraMode() { return self.cameraMode },
        get thirdPersonYaw() { return self.thirdPersonYaw },
        set thirdPersonYaw(v) { self.thirdPersonYaw = v },
        get thirdPersonPitch() { return self.thirdPersonPitch },
        set thirdPersonPitch(v) { self.thirdPersonPitch = v },
        get thirdPersonDist() { return self.thirdPersonDist },
        set thirdPersonDist(v) { self.thirdPersonDist = v },
        toggleCameraMode: () => self.toggleCameraMode(),
        closeModal: () => self.closeModal(),
        openModal: (m) => self.openModal(m),
        devToggleCheat: (k) => self.devToggleCheat(k),
        triggerDash: () => self.triggerDash(),
        useHotbarSlot: (s) => self.useHotbarSlot(s),
        castSkill: (s) => self.castSkill(s),
        tryInteractNearestPoi: () => self.tryInteractNearestPoi(),
        recallHome: () => self.recallHome(),
        isNearHome: () => self.isNearHome(),
        triggerRmbHeavy: () => self.triggerRmbHeavy(),
        raycastInteractableBuilding: () => self.raycastInteractableBuilding(),
        scheduleTimeout: (fn, ms) => self.scheduleTimeout(fn, ms),
        pushFeed: (m, c) => self.pushFeed(m, c),
        spawnFloatingText: (x, y, z, t, c) => self.spawnFloatingText(x, y, z, t, c),
      })),
    )
  }

  // =========================================================================
  // MAIN 60FPS LOOP
  // =========================================================================

  private readonly animate = (now: number): void => {
    if (this.disposed) return
    this.rafId = window.requestAnimationFrame(this.animate)

    // Frame pacing: measure the display refresh and, on 105 Hz+ screens, run every Nth refresh
    // (120 Hz -> every 2nd = 60 fps). Whole-refresh skips keep frame spacing perfectly even.
    if (this.lastRafAt > 0) {
      const iv = now - this.lastRafAt
      if (iv > 2 && iv < 40) this.rafIntervalEma += (iv - this.rafIntervalEma) * 0.05
    }
    this.lastRafAt = now
    this.refreshDivisor = this.rafIntervalEma < 9.5 ? Math.max(1, Math.round(16.667 / this.rafIntervalEma)) : 1
    if (this.refreshDivisor > 1) {
      this.rafSkipCounter = (this.rafSkipCounter + 1) % this.refreshDivisor
      if (this.rafSkipCounter !== 0) return
    }

    // Behind a modal (simulation paused, world under the dimmed/blurred dialog backdrop): redraw
    // ~5x per second instead of 60, and keep those frames out of the resolution scaler's stats.
    // Effects started from a modal (e.g. the Forge's enhance burst) still play at full rate.
    const modalIdle =
      this.activeModal !== null && this.state.paused && !this.vfxManager.hasActiveOneShotEffects()
    if (modalIdle) {
      if (now - this.lastModalRenderAt < 200) return
      this.lastModalRenderAt = now
    }
    const cpuStart = performance.now()

    const rawFrameMs = this.lastFrameTimestamp > 0 ? now - this.lastFrameTimestamp : 16.6
    this.lastFrameTimestamp = now
    // The first full-rate frame after modal-idle frames spans the idle gap: not a slow frame
    if (!modalIdle && !this.prevFrameModalIdle) {
      this.frameTimesMs.push(rawFrameMs)
      this.frameTimestampsMs.push(now)
    }
    this.prevFrameModalIdle = modalIdle
    while (this.frameTimestampsMs.length > 0 && now - this.frameTimestampsMs[0] > 2000) {
      this.frameTimestampsMs.shift()
      this.frameTimesMs.shift()
    }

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
    // Prefetch the terrain ring around the active chunks in ~1.5 ms slices, so walking across a
    // chunk border no longer builds up to 3-5 chunks (~18 ms each on desktop) in one frame
    this.chunkManager.stepTerrainBuild(
      performance.now() + 1.5,
      this.playerGroup.position.x,
      this.playerGroup.position.z,
      false,
    )
    this.lightBudget.update(this.playerGroup.position.x, this.playerGroup.position.z, now, tSec)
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
        // Flickering volcanic PointLights (skip when culled by LightBudgetManager)
        const l = p.mesh as THREE.PointLight
        if (!l.visible) continue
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
      // Gear/buff stats change rarely: recompute ~8x/s instead of every frame (same gameplay values)
      if (!this.cachedTickStats || now - this.cachedTickStatsAt > 120) {
        this.cachedTickStats = computePlayerStats(this.state)
        this.cachedTickStatsAt = now
      }
      const computedTick = this.cachedTickStats
      this.state.maxResource = computedTick.maxResource
      if (computedTick.resourceRegen > 0 && this.state.resource < this.state.maxResource) {
        this.state.resource = Math.min(
          this.state.maxResource,
          this.state.resource + computedTick.resourceRegen * dt,
        )
      }
      stepRage(this.state, dt, this.combatIdleTimer)
      if (this.state.shieldTime > 0) {
        this.state.shieldTime = Math.max(0, this.state.shieldTime - dt)
        if (this.state.shieldTime === 0 && this.state.classId === 'knight') CombatCtrl.burstSunwall(this.getCombatHost(), false)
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

      FrameSim.stepActiveSkillZonesAndRift(this.getSkillZoneHost(), dt)
      if (skillHudDirty && now - this.lastBuffHudTick > 250) {
        this.lastBuffHudTick = now
        // Only cooldown numbers changed: they are all in the HUD fast patch, so skip the full
        // snapshot (stats, inventory clone, signature) and the profile save it requested
        this.emitHud()
      }

      this.skills.step(dt)

      FrameSim.stepEnemyStatusAndPoise(this.getEnemyStatusHost(), dt)

      let mx = this.virtualMoveX
      let mz = this.virtualMoveZ
      if (this.keys['w'] || this.keys['arrowup']) mz -= 1
      if (this.keys['s'] || this.keys['arrowdown']) mz += 1
      if (this.keys['a'] || this.keys['arrowleft']) mx -= 1
      if (this.keys['d'] || this.keys['arrowright']) mx += 1

      ;[mx, mz] = this.transformMoveByCamera(mx, mz)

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
        const h = `${(1 - this.state.dashCd / this.state.dashMaxCd) * 100}%`
        if (h !== this.lastDashFillHeight) {
          this.lastDashFillHeight = h
          this.domRefs.dashFillEl.style.height = h
        }
      }

      const ghostFlying = this.devCheats.ghostMode && !this.state.dying
      const attacking = !this.state.dying && !ghostFlying && (this.mouseDown || this.virtualAttack)
      const dashing = !this.state.dying && !ghostFlying && this.state.dashTime > 0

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
      let bodySpeed = 0
      let bodyMoveYaw = 0
      let bodyRun = false

      if (ghostFlying) {
        const sprinting = !!this.keys['shift'] || this.virtualSprint
        const flySpd = getPlayerSpeed(this.state) * (sprinting ? 2.6 : 1.45)
        if (hasMoveInput) {
          const len = Math.hypot(mx, mz) || 1
          this.playerGroup.position.x += (mx / len) * flySpd * dt
          this.playerGroup.position.z += (mz / len) * flySpd * dt
          resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
            flying: true,
          })
        }
        const vertInput =
          (this.keys[' '] ? 1 : 0) - (this.keys['x'] || this.keys['z'] ? 1 : 0)
        const vertSpd = sprinting ? 26 : 14
        const groundY = getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.05
        if (vertInput !== 0) {
          this.ghostY += vertInput * vertSpd * dt
        }
        this.ghostY = Math.max(groundY, Math.min(groundY + 80, this.ghostY))
        this.playerGroup.position.y = this.ghostY + Math.sin(tSec * 2.8) * 0.1
        this.setPlayerAnim(this.getWeaponCombatProfile().idle)
        this.playerKbX = 0
        this.playerKbZ = 0
      } else if (dashing || hasMoveInput) {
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
        const onRoadSprint = isRoadSprint ? ROAD_RUN_MULT : 1.0
        // The knight plants their feet through a sword swing instead of sliding at full speed
        const swinging =
          !dashing && this.state.classId === 'knight' && Boolean(this.playerAnim?.locked() && this.playerAnim.current().startsWith('melee'))
        const spd = getPlayerSpeed(this.state) * gaitMult * dodgeBoost * onRoadSprint * (swinging ? 0.45 : !dashing && this.inKnightSkill() ? 0.12 : 1)
        let dirX = this.dashDirX
        let dirZ = this.dashDirZ
        if (!dashing) {
          const len = Math.hypot(mx, mz) || 1
          dirX = mx / len
          dirZ = mz / len
        }
        moveWithCollisions(this.playerGroup.position, dirX * spd * dt, dirZ * spd * dt, PLAYER_RADIUS, this.river, this.worldObstacles, {
          obstacleGrid: this.obstacleGrid,
        })
        this.playerAnimIdleDelay = 0
        const useRunAnim = dashing || sprinting
        const cycleSpd = useRunAnim ? RUN_CYCLE_SPD : WALK_CYCLE_SPD
        const animSpeed = Math.max(0.7, Math.min(2.15, spd / cycleSpd))
        this.setPlayerAnim(useRunAnim ? 'sprint' : 'walk', { speed: animSpeed })
        bodySpeed = spd
        bodyMoveYaw = Math.atan2(dirX, dirZ)
        bodyRun = useRunAnim
        // Heroes with gait clips step when a foot lands (below); the rest keep time
        this.footstepTimer -= dt
        if (!(this.playerAnim instanceof HeroAnimator) && !dashing && this.footstepTimer <= 0) {
          this.playFootstep(useRunAnim)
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
        moveWithCollisions(this.playerGroup.position, this.playerKbX * dt, this.playerKbZ * dt, PLAYER_RADIUS, this.river, this.worldObstacles, {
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
          moveWithCollisions(this.playerGroup.position, motion.dirX * stepDist, motion.dirZ * stepDist, PLAYER_RADIUS, this.river, this.worldObstacles, {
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
      if (!ghostFlying) {
        this.playerGroup.position.y =
          getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.05 + skillJumpY
      }

      // 3D Enemy Cursor Lock-On FIRST, Height-aware terrain raymarch SECOND
      if (this.touchMode) {
        this.updateTouchFacingAim()
      } else {
        this.updateCursorAimPoint()
      }
      if (!this.state.dying && this.activeSkillMotion) {
        this.playerGroup.rotation.y = this.activeSkillMotion.faceYaw
      } else if (!this.state.dying && this.cameraMode === 'third_person' && !this.touchMode) {
        this.playerGroup.rotation.y = this.thirdPersonYaw + Math.PI
      } else if (!this.state.dying && dashing) {
        this.playerGroup.rotation.y = Math.atan2(this.dashDirX, this.dashDirZ)
      } else if (!this.state.dying && (mx !== 0 || mz !== 0) && !this.skillAimDir && (this.touchMode ? !this.virtualAttack : !attacking)) {
        this.playerGroup.rotation.y = Math.atan2(mx, mz)
      } else if (!this.state.dying && (attacking || this.skillAimDir)) {
        const adx = this.aimPoint.x - this.playerGroup.position.x
        const adz = this.aimPoint.z - this.playerGroup.position.z
        if (adx * adx + adz * adz > 0.04) {
          this.playerGroup.rotation.y = Math.atan2(adx, adz)
        }
      }

      // screen right, so a foe on the left is heard on the left
      const view = this.camera.matrixWorld.elements
      this.audio.setListener(this.playerGroup.position.x, this.playerGroup.position.z, view[0], view[2])
      this.stepPlayerBody(dt, bodySpeed, bodyMoveYaw, bodyRun, attacking)

      // Zone detection, Dynamic Per-Zone Atmosphere Fog/Sky Lerp & Safe Zone healing
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      if (curZone.id !== this.lastZoneId) {
        this.lastZoneId = curZone.id
        this.emit()
      }

      this.isPlayerMovingFast = mx !== 0 || mz !== 0 || dashing

      FrameSim.stepZoneHazardsAndDiscoveries(this.cachedZoneHazardHost, curZone.id, dt)

      FrameSim.stepAmbientAtmosphere(this.cachedFrameSimHost, curZone.id, dt, tSec)

      if (curZone.id === 0 && this.state.hp < this.state.maxHp) {
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + 18 * dt)
        if (now - this.lastHealHudTick > 140 || this.state.hp >= this.state.maxHp) {
          this.lastHealHudTick = now
          this.emitHud()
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
          this.emitHud()
        }
      }

      // Attacking — hold F / left mouse / touch hold, OR consume a buffered touch tap/flick
      this.state.fireCd = Math.max(0, this.state.fireCd - dt)
      if (this.bufferedTouchAttack && now > this.bufferedTouchAttack.expiresAt) {
        this.bufferedTouchAttack = null
      }
      const buffered = !this.state.dying ? this.bufferedTouchAttack : null
      const wantsFire = (attacking || Boolean(buffered)) && curZone.id !== 0 && !this.inKnightSkill()
      if (wantsFire && this.state.fireCd <= 0) {
        if (buffered) {
          if (buffered.hasDir) {
            const px = this.playerGroup.position.x
            const py = this.playerGroup.position.y
            const pz = this.playerGroup.position.z
            this.playerGroup.rotation.y = Math.atan2(buffered.dirX, buffered.dirZ)
            this.aimPoint.set(px + buffered.dirX * 12, py, pz + buffered.dirZ * 12)
          } else if (this.touchMode) {
            this.updateTouchFacingAim()
          }
          this.bufferedTouchAttack = null
        }
        const combat = this.getWeaponCombatProfile()
        this.fireArrow(combat)
        const aps = getPlayerAps(this.state)
        this.state.fireCd = Math.max(0.14, 1 / aps)
      }

      FrameSim.stepChestsAndNodes(this.cachedFrameSimHost, dt)
      FrameSim.stepProjectiles(this.cachedFrameSimHost, dt)

      this.packs.tick(dt, this.playerGroup.position.x, this.playerGroup.position.z, this.packHost)

      // Enemy visibility culling + active list (eliminates rendering/animating 160+ distant SkinnedMeshes!)
      const pPos = this.playerGroup.position
      const visibleEnemies = this.visibleEnemiesScratch
      visibleEnemies.length = 0
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i]
        if (e.dead) continue
        const ex = pPos.x - e.x
        const ez = pPos.z - e.z
        const distSq = ex * ex + ez * ez
        const maxVis = e.role === 'boss' || e.isRift ? 92 : 66
        const inRange = distSq <= maxVis * maxVis
        // Seen (and walking) well before they can see you, or they look like they spawned on you
        const inFog = distSq > 30 * 30 && !this.fogOfWar.isExplored(e.x, e.z, 48)
        const isVis = inRange && !inFog
        if (e.mesh.visible !== isVis) e.mesh.visible = isVis
        if (isVis) visibleEnemies.push(e)
      }

      // Follow-player shadow frustum snapped to exact shadow-map texel grid (92 / 1024)
      // so shadows move in crisp texel increments without shimmering/crawling while walking
      const shadowTexel = (46 * 2) / this.sunLight.shadow.mapSize.width
      const snapX = Math.round(pPos.x / shadowTexel) * shadowTexel
      const snapZ = Math.round(pPos.z / shadowTexel) * shadowTexel
      this.sunLight.target.position.set(snapX, 0, snapZ)
      this.sunLight.position.set(snapX + 42, 68, snapZ + 36)

      // Cap simultaneous active AI ticks at <= 30 (prioritizing bosses, combat mobs, then closest)
      const aiEnemies =
        visibleEnemies.length <= 30
          ? visibleEnemies
          : this.topAiEnemies(visibleEnemies, 30)

      // Enemy AI — delegated to AiController + BossController + ChunkManager (capped <= 30 active ticks)
      this.cachedAiCtx.inSafe = curZone.id === 0
      this.cachedAiCtx.playerDying = this.state.dying
      this.cachedAiCtx.playerInvuln = this.state.invuln
      updateEnemiesAi(aiEnemies, dt, this.cachedAiCtx)

      // Zone 7 Lava Hazard for ground enemies: melt damage + shove out of the
      // basin (flying enemies like the Elder Wyvern hover safely overhead)
      FrameSim.stepEnemySeparationAndLava(this.cachedFrameSimHost, visibleEnemies, dt, dashing)
      FrameSim.stepAoeWarnings(this.cachedFrameSimHost, dt)
      FrameSim.stepWorldDrops(this.cachedFrameSimHost, dt, tSec, now)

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
          this.emitHud()
        }
        if (this.state.activeEvent.timeLeft <= 0) this.clearWorldEvent()
      } else {
        this.state.eventTimer -= dt
        if (this.state.eventTimer <= 0) this.triggerMythrilMeteorEvent()
      }
    }

    // Character animation mixers: ONLY tick visible or dying enemies (0 CPU cost for sleeping mobs)
    this.playerAnim?.tick(dt)
    if (this.playerAnim instanceof HeroAnimator) {
      Object.assign(this.playerAnim.motion, this.playerMotion)
      this.playerAnim.update(dt)
      // read in the same frame as the pose, so the sound lands with the foot
      if (this.playerAnim.footfalls > 0) {
        this.playerAnim.footfalls = 0
        if (this.state.dashTime <= 0 && !this.state.dying && !this.playerMotion.carried) this.playFootstep(this.playerMotion.run)
      }
    } else {
      updateStylizedMixer(this.playerMixer, dt)
    }
    FrameSim.stepVfxAndCamera(this.cachedVfxCamHost, dt)

    // Proximity POIs: far = hidden, soft = marker, close = prompt (nearest interact wins)
    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    WorldPoiCtrl.updateWorldPoiLabels(
      this.worldLabels,
      px,
      pz,
      this.camera,
      this.state.started && !this.state.paused && !this.activeModal,
    )
    FrameSim.stepCompassAndBeacon(this.cachedFrameSimHost)

    // POE-style Fog of War progressive exploration reveal (2D maps + 3D terrain & mist veil)
    if (this.state.started) {
      if (
        Number.isNaN(this.lastFogX) ||
        Math.hypot(px - this.lastFogX, pz - this.lastFogZ) >= 2.0
      ) {
        this.lastFogX = px
        this.lastFogZ = pz
        this.fogOfWar.reveal(px, pz, 19)
      }
      this.fogOfWar.syncThreeTexture()
      if (this.fogMistMesh) {
        this.fogMistMesh.position.set(px, this.playerGroup.position.y + 5.5, pz)
      }
      this.fogOfWar.saveToStorage(false)
    }

    // Throttle minimap redraws to ~15 FPS (every 66ms) and skip when stationary & unchanged
    if (this.state.started && this.domRefs.minimapCanvas && now - this.lastMinimapDraw >= 66) {
      const yaw = this.playerGroup.rotation.y
      const movedMini =
        Number.isNaN(this.lastMiniX) ||
        Math.hypot(px - this.lastMiniX, pz - this.lastMiniZ) >= 0.5 ||
        Math.abs(yaw - this.lastMiniYaw) >= 0.04 ||
        this.lastEventSec !== this.lastMiniEventSec
      if (movedMini || now - this.lastMinimapDraw >= 320) {
        this.lastMinimapDraw = now
        this.lastMiniX = px
        this.lastMiniZ = pz
        this.lastMiniYaw = yaw
        this.lastMiniEventSec = this.lastEventSec
        const qsMini = ensureQuestSystem(this.state, () => this.adapters.rng.nextFloat())
        const questTarget = resolveQuestTargetCoords(qsMini)
        drawMinimap(this.domRefs.minimapCanvas, {
          river: this.river,
          resourceNodes: this.resourceNodes,
      highlightRareNodes: GatheringCtrl.getProspectorBonuses(this.state).highlightRareNodes,
          enemies: this.enemies,
          questIndex: this.state.questIndex,
          activeEvent: this.state.activeEvent,
          playerX: px,
          playerZ: pz,
          playerYaw: yaw,
          discoveredWaystones: this.discoveredWaystones,
          questTarget,
          fogOfWar: this.fogOfWar,
        })
      }
    }

    this.propInstancer.cull(this.camera, this.sunLight)
    this.inkOutline.render(this.scene, this.camera, now / 1000)
    if (!modalIdle) this.adaptResolution(now)
    const cpuMs = performance.now() - cpuStart
    this.cpuFrameMsEma = this.cpuFrameMsEma === 0 ? cpuMs : this.cpuFrameMsEma + (cpuMs - this.cpuFrameMsEma) * 0.1
  }

  /**
   * Full MSAA at normal resolution; fewer samples once the resolution scaler has had to step down.
   * Never more than the quality tier allows.
   */
  private samplesForRatio(ratio: number): number {
    const byRatio = ratio >= 1 ? 4 : ratio >= 0.8 ? 2 : 0
    return Math.min(byRatio, QUALITY_PRESETS[this.qualityTier].maxSamples)
  }

  /** Every ~1.5s: lower the render resolution when frames are slow, restore it when there is headroom. */
  private adaptResolution(now: number): void {
    if (now - this.lastResCheck < 1500 || this.frameTimesMs.length < 30) return
    this.lastResCheck = now
    let sum = 0
    for (const ms of this.frameTimesMs) sum += ms
    const avg = sum / this.frameTimesMs.length
    const cur = this.renderer.getPixelRatio()
    this.thermalGuard(now, avg > 22)
    if (this.renderer.getPixelRatio() !== cur) return // the guard just changed tier
    let next = cur
    if (avg > 22 && cur > 0.6) {
      next = Math.max(0.6, cur - 0.2)
      // Dropped soon after a raise: that resolution is too heavy, stop trying it again
      if (now - this.lastResRaiseAt < 6000) this.pixelRatioCeiling = Math.min(this.pixelRatioCeiling, next)
      this.lastResDropAt = now
    } else if (avg < 17.5 && cur < this.pixelRatioCeiling && now - this.lastResDropAt > 5000) {
      next = Math.min(this.pixelRatioCeiling, cur + 0.1)
      this.lastResRaiseAt = now
    }
    if (next !== cur) {
      this.renderer.setPixelRatio(next)
      this.renderer.setSize(window.innerWidth, window.innerHeight)
      this.inkOutline.setSamples(this.samplesForRatio(next))
      // Old samples were measured at the previous resolution
      this.frameTimesMs.length = 0
      this.frameTimestampsMs.length = 0
    }
  }

  private readonly onBeforeUnload = (): void => {
    this.fogOfWar.saveToStorage(true)
    this.persistWalletProfile()
  }

  public dispose(): void {
    if (this.disposed) return
    this.fogOfWar.saveToStorage(true)
    this.fogOfWar.dispose()
    if (this.fogMistMesh) {
      this.scene.remove(this.fogMistMesh)
      this.fogMistMesh.geometry.dispose()
      ;(this.fogMistMesh.material as THREE.Material).dispose()
      this.fogMistMesh = null
    }
    this.persistence.dispose()
    this.snapshotStore.dispose()
    this.disposed = true

    if (this.rafId) window.cancelAnimationFrame(this.rafId)
    for (const id of this.activeTimeouts) window.clearTimeout(id)
    this.activeTimeouts.clear()

    window.removeEventListener('beforeunload', this.onBeforeUnload)
    window.removeEventListener('storage', this.onStorageSync)
    this.unbindInput?.()
    this.unbindInput = null

    for (const d of this.worldDrops) this.disposeObject3D(d.mesh)
    this.worldDrops.length = 0
    this.enemyFlashTimers.clear()
    for (const l of this.worldLabels) l.el?.remove()
    this.worldLabels.length = 0

    this.skills.allies.dispose()
    clearEnemyMeshPool()
    this.combatVfx.dispose()
    this.vfxManager.dispose()
    this.lightBudget.clear()
    this.disposeSceneGraph(this.scene)
    this.groundDecalTex?.dispose()
    this.waterMat.dispose()
    this.riverWaterMat.dispose()
    this.trunkMat.dispose()
    this.textures.dispose()
    this.audio.dispose()
    this.inkOutline.dispose()
    this.renderer.dispose()
    this.listeners.clear()
  }

  /**
   * Recursively disposes unique geometries, materials, InstancedMeshes, and owned
   * textures across the scene graph to prevent VRAM leaks on StrictMode remounts.
   */
  private disposeSceneGraph(root: THREE.Object3D): void {
    const disposedGeos = new Set<THREE.BufferGeometry>()
    const disposedMats = new Set<THREE.Material>()
    const disposedTex = new Set<THREE.Texture>()

    root.traverse((obj) => {
      const inst = obj as THREE.InstancedMesh
      if (inst.isInstancedMesh) {
        inst.dispose()
      }
      const mesh = obj as THREE.Mesh
      if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
        disposedGeos.add(mesh.geometry)
        mesh.geometry.dispose()
      }
      const matField = (mesh as { material?: THREE.Material | THREE.Material[] }).material
      if (!matField) return
      const mats = Array.isArray(matField) ? matField : [matField]
      for (const mat of mats) {
        if (!mat || disposedMats.has(mat)) continue
        disposedMats.add(mat)
        const rec = mat as unknown as Record<string, unknown>
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
          const tex = rec[key]
          if (tex && (tex as THREE.Texture).isTexture && !disposedTex.has(tex as THREE.Texture)) {
            disposedTex.add(tex as THREE.Texture)
            ;(tex as THREE.Texture).dispose()
          }
        }
        mat.dispose()
      }
    })
    root.clear()
  }
}
