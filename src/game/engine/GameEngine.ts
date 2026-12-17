import * as THREE from 'three'
import {
  getSharedAssetLibrary,
  makeAnimController,
  type AssetLibrary,
  type ClonedCharacter,
} from '@/game/assets/assetLoader'
import {
  applyIconUrlToItem,
  bakeAllTemplateIcons,
} from '@/game/assets/itemIconBaker'
import { createProceduralTextures, type ProceduralTextures } from '@/game/assets/textures'
import { CLASSES, createItemInstance, ITEM_TEMPLATES, makeUid } from '@/game/data/catalog'
import { QUEST_CHAIN } from '@/game/data/quests'
import { FORGE_RECIPES } from '@/game/data/recipes'
import { createDefaultAdapters, type GameAdapters } from '@/game/adapters'
import {
  calcDamageToEnemy,
  calcDefenseMitigation,
  calcXpNext,
  hasClassWeaponMastery,
  MAX_PLAYER_LEVEL,
} from '@/game/combat/DamageFormula'
import { CLASS_KITS } from '@/game/combat/SkillSystem'
import {
  applyStatusToEnemy,
  getEnemyEffectiveDef,
  getEnemySpeedMultiplier,
  hasEnemyStatus,
  tickEnemyStatuses,
} from '@/game/combat/StatusSystem'
import {
  EXTRACTION_SHRINES,
  FRONTIER_ENEMY_SPAWNS,
  HOME_INTERACT_RADIUS,
  HOME_POS,
  HOME_SPAWN,
  HUB_SPAWN,
  SHRINES_OF_POWER,
  getZoneAt,
  ZONES,
} from '@/game/data/zones'
import {
  MONSTER_CARDS,
  rollAffixesForItem,
  rollMonsterCardDrop,
} from '@/game/economy/AffixGenerator'
import { generateUtcBounties } from '@/game/economy/BountySystem'
import {
  calcRepairAllCost,
  getEnhanceRule,
  getSalvageYield,
  resolveEnhancement,
} from '@/game/economy/EnhancementSystem'
import { createAbyssalRift, getRiftEnemyMultipliers } from '@/game/world/RiftManager'
import { SpatialHashGrid } from '@/game/world/SpatialHashGrid'
import { applyEquipmentToCharacter } from '@/game/rendering/equipmentVisuals'
import { CombatVfxManager } from '@/game/rendering/combatVfx'
import { drawMinimap, drawWorldMapCanvas } from '@/game/rendering/mapRenderer'
import { RecallChannelVfx } from '@/game/rendering/recallVfx'
import {
  buildEmeraldMeadow,
  buildIroncragMines,
  buildObsidianFrontier,
  buildSunhavenCitadel,
  buildTerrain,
  buildWhisperingRuins,
  buildWyvernSanctum,
  type WorldBuilderContext,
} from '@/game/rendering/world/biomes'
import { createSeededNoise, SCATTER_SEED } from '@/game/rendering/world/noise'
import { PropInstancer } from '@/game/rendering/world/PropInstancer'
import { createWaterMaterial, generateRiverPoints } from '@/game/rendering/world/river'
import { growWilds } from '@/game/rendering/world/wilds'
import {
  getTerrainHeight,
  getWalkableHeight,
  raymarchTerrain,
  setHeightmapRiver,
} from '@/game/world/Heightmap'
import { AudioSynth } from '@/game/systems/audio'
import {
  SHARED_MARKET_STORAGE_KEY,
  type WalletPlayerSave,
  formatKubPrice,
  npcSalvageGold,
  readSharedMarket,
  readWalletSave,
  sanitizeMarketPrice,
  shortAddress,
  suggestKubPrice,
  writeSharedMarket,
  writeWalletSave,
} from '@/config/economy'
import {
  applyClassSelection,
  createInitialGameState,
  syncEquippedWeaponRef,
} from '@/game/systems/state'
import {
  computePlayerStats,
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
  EquipmentState,
  EnemyEntity,
  EnemyType,
  EquipmentSlotId,
  FeedEntry,
  GameState,
  GameUISnapshot,
  ItemInstance,
  MapLayerFlags,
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
  private readonly propInstancer = new PropInstancer()
  private readonly recallVfx = new RecallChannelVfx()
  private readonly combatVfx: CombatVfxManager
  private readonly targetFogColor = new THREE.Color(0x8bc6e8)
  private hitStopTimer = 0
  private dummyHits: Array<{ t: number; dmg: number }> = []
  private readonly assets: AssetLibrary
  private readonly audio = new AudioSynth()
  private readonly canvas: HTMLCanvasElement
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly textures: ProceduralTextures
  private readonly waterMat: THREE.MeshPhongMaterial
  private readonly trunkMat: THREE.MeshStandardMaterial
  private readonly river: RiverPoint[]

  private domRefs: GameEngineDomRefs = {
    worldUiLayer: null,
    hurtVignette: null,
    minimapCanvas: null,
    coordsEl: null,
    dashFillEl: null,
  }

  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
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
    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92 })

    const noiseForRiver = createSeededNoise(SCATTER_SEED)
    this.river = generateRiverPoints(noiseForRiver)
    setHeightmapRiver(this.river)

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(window.innerWidth, window.innerHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.04

    this.scene = new THREE.Scene()
    this.combatVfx = new CombatVfxManager(this.scene)
    this.scene.background = new THREE.Color(0x8bc6e8)
    this.scene.fog = new THREE.FogExp2(0x9bd0ec, 0.0068)

    this.camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / window.innerHeight,
      0.35,
      280,
    )

    const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x4b6b3c, 1.45)
    this.scene.add(hemiLight)

    const sunLight = new THREE.DirectionalLight(0xfff1cf, 2.3)
    sunLight.position.set(42, 68, 36)
    sunLight.castShadow = true
    sunLight.shadow.mapSize.width = 2048
    sunLight.shadow.mapSize.height = 2048
    sunLight.shadow.camera.near = 10
    sunLight.shadow.camera.far = 190
    const d = 78
    sunLight.shadow.camera.left = -d
    sunLight.shadow.camera.right = d
    sunLight.shadow.camera.top = d
    sunLight.shadow.camera.bottom = -d
    sunLight.shadow.bias = -0.0005
    this.scene.add(sunLight)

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
      shrineBuffTime: this.state.shrineBuffTime,
      shrineBuffType: this.state.shrineBuffType,
      bounties: this.state.bounties.map((b) => ({ ...b })),
      activeRift: this.state.activeRift ? { ...this.state.activeRift } : null,
      riftBestTier: this.state.riftBestTier,
      dummyDps: this.state.dummyDps,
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
            hp: this.state.bossActive.hp,
            maxHp: this.state.bossActive.maxHp,
          }
        : null,
      feed: this.feed.slice(),
      revision: this.revision,
    }
  }

  public getPreviewHelpers(): PreviewHelpers {
    return {
      cloneChar: this.assets.cloneChar,
      cloneWeaponModel: this.assets.cloneWeaponModel,
      sharedRigAnimations: this.assets.sharedRigAnimations,
      assetsReady: this.assetsReady,
    }
  }

  public async bootstrap(): Promise<void> {
    try {
      await this.assets.preloadAll((text) => {
        if (this.disposed) return
        this.assetStatusText = text
        this.emit()
      })
    } catch (err) {
      console.warn('Asset preload issue', err)
    }
    if (this.disposed) return

    try {
      bakeAllTemplateIcons(this.assets.cloneWeaponModel)
      this.syncAllItemIconUrls()
    } catch (bakeErr) {
      console.warn('Item icon bake issue', bakeErr)
    }

    this.assetsReady = true
    this.assetStatusText = ''

    this.buildWorld()
    this.buildPlayerMesh()
    this.populateFrontierEnemies()

    window.addEventListener('storage', this.onStorageSync)
    window.addEventListener('beforeunload', this.onBeforeUnload)
    this.lastTime = performance.now()
    this.rafId = window.requestAnimationFrame(this.animate)
    this.emit()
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

  private buildWorld(): void {
    const noise = createSeededNoise(SCATTER_SEED)
    const builderCtx: WorldBuilderContext = {
      scene: this.scene,
      textures: this.textures,
      waterMat: this.waterMat,
      trunkMat: this.trunkMat,
      river: this.river,
      noise,
      instancer: this.propInstancer,
      worldObstacles: this.worldObstacles,
      animatedProps: this.animatedProps,
      cloneAsset: this.assets.cloneAsset,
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
    }

    buildTerrain(builderCtx)
    buildSunhavenCitadel(builderCtx)
    buildEmeraldMeadow(builderCtx)
    buildWhisperingRuins(builderCtx)
    buildIroncragMines(builderCtx)
    buildWyvernSanctum(builderCtx)
    buildObsidianFrontier(builderCtx)
    this.spawnUpgradedWorldPois()
    this.groundDecalTex = growWilds(
      builderCtx,
      this.renderer,
      this.resourceNodes,
      this.treasureChests,
    )
    this.propInstancer.flush(this.scene, this.assets.cloneAsset)
  }

  private spawnUpgradedWorldPois(): void {
    // 1. Zone 5: Astral Ore resource nodes (Extraction Zone)
    const astralSpots: Array<[number, number]> = [
      [-114, -94],
      [-138, -128],
      [-126, -110],
      [-98, -74],
    ]
    for (const [ax, az] of astralSpots) {
      this.spawnResourceNode('astralOre', ax, az, false)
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
      this.scene.add(g)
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
      this.scene.add(g)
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

    // 4. Sunhaven Abyssal Rift Portal (11.5, 75.5)
    const riftGroup = new THREE.Group()
    const riftRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.6, 0.22, 10, 24),
      new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: 0x7e22ce,
        emissiveIntensity: 1.1,
      }),
    )
    riftRing.position.y = 2.1
    riftGroup.add(riftRing)
    riftGroup.position.set(11.5, 0, 75.5)
    this.scene.add(riftGroup)
    this.animatedProps.push({ mesh: riftRing, kind: 'float', baseY: 2.1, phase: 1.1 })
    this.registerWorldLabel({
      kind: 'interact',
      title: 'Abyssal Rift Portal',
      action: 'เข้า Rift (1 Key)',
      hotkey: 'E',
      pos: new THREE.Vector3(11.5, 4.1, 75.5),
      radius: 5.5,
      softRadius: 13,
      hitRoot: riftGroup,
      clickRadius: 9,
      onInteract: () => this.startAbyssalRift(Math.max(1, this.state.riftBestTier + 1)),
    })

    // 5. Sunhaven Training Dummy (9.5, 88)
    const dummy = new THREE.Group()
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.24, 2.2, 8),
      this.trunkMat,
    )
    post.position.y = 1.1
    dummy.add(post)
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.45, 1.1, 8),
      new THREE.MeshStandardMaterial({ color: 0xd6b48a, roughness: 0.9 }),
    )
    torso.position.y = 1.6
    dummy.add(torso)
    dummy.position.set(9.5, 0, 88)
    this.scene.add(dummy)
    this.registerWorldLabel({
      kind: 'interact',
      title: 'Training Dummy (ทดสอบ DPS)',
      action: 'ทดสอบสกิล / DPS',
      hotkey: 'E',
      pos: new THREE.Vector3(9.5, 2.9, 88),
      radius: 5.0,
      softRadius: 10,
      hitRoot: dummy,
      clickRadius: 8,
      onInteract: () => this.strikeTrainingDummy(),
    })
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
    for (const it of this.state.gridItems) {
      if (it.unextractedZone5) {
        it.unextractedZone5 = false
        extracted += it.qty || 1
      }
    }
    if (extracted <= 0) {
      this.pushFeed('แท่น Extraction พร้อมใช้งาน — ไม่มีไอเทม Zone 5 ค้างในกระเป๋า', 'text-[#94a3b8]')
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
      `Extract สำเร็จ! เก็บไอเทม Zone 5 (${extracted} ชิ้น) ปลอดภัย 100%`,
      'text-purple-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  private strikeTrainingDummy(): void {
    const computed = computePlayerStats(this.state)
    const isCrit = Math.random() < computed.crit
    const dmg = calcDamageToEnemy(computed.atk, 1.0, isCrit, computed.critDmg, 25, computed.armorPen)
    const now = performance.now()
    this.dummyHits.push({ t: now, dmg })
    this.dummyHits = this.dummyHits.filter((h) => now - h.t <= 5000)
    const total = this.dummyHits.reduce((acc, h) => acc + h.dmg, 0)
    this.state.dummyDps = Math.round(total / 5)
    this.spawnFloatingText(9.5, 2.6, 42, isCrit ? `💥 ${dmg}!` : `${dmg}`, 'text-amber-300 font-bold')
    this.audio.play(isCrit ? 'crit' : 'hit')
    this.pushFeed(`🎯 Training Dummy: ${dmg} DMG · Rolling 5s DPS: ${this.state.dummyDps}`, 'text-amber-200')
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

  public advanceBounty(key: 'kills' | 'elites' | 'mines' | 'bosses' | 'rifts' | 'crafts', amount = 1): void {
    let changed = false
    for (const b of this.state.bounties) {
      if (b.key === key && !b.claimed && b.progress < b.target) {
        b.progress = Math.min(b.target, b.progress + amount)
        changed = true
      }
    }
    if (changed) this.emit()
  }

  public claimBounty(bountyId: string): void {
    const b = this.state.bounties.find((x) => x.id === bountyId)
    if (!b || b.claimed || b.progress < b.target) return
    b.claimed = true
    this.state.gold += b.rewardGold
    this.state.mats.arcaneDust += b.rewardDust
    this.state.mats.riftKey += b.rewardRiftKey
    this.audio.play('levelup')
    this.pushFeed(
      `🏆 รับรางวัล Bounty: +${b.rewardGold} G, +${b.rewardDust} Arcane Dust${b.rewardRiftKey ? `, +${b.rewardRiftKey} Rift Key` : ''}`,
      'text-amber-300 font-bold',
    )
    this.persistWalletProfile()
    this.emit()
  }

  public startAbyssalRift(tier = 1): void {
    if (this.state.activeRift && !this.state.activeRift.completed) {
      this.pushFeed('⚠️ คุณอยู่ใน Abyssal Rift แล้ว! เคลียร์รอบนี้ให้จบก่อน', 'text-amber-300')
      return
    }
    if (this.state.mats.riftKey < 1) {
      this.pushFeed('🔑 ต้องใช้ 1 Rift Key (คราฟต์ใน Forge หรือรับจาก Daily Bounty)', 'text-rose-300')
      return
    }
    this.state.mats.riftKey -= 1
    const rift = createAbyssalRift(tier, () => this.adapters.rng.nextFloat())
    this.state.activeRift = rift
    const mults = getRiftEnemyMultipliers(rift.tier, rift.mutators)
    // Teleport to Whispering Ruins / Rift Clearing (height-safe) and spawn scaled Rift pack
    const riftY = getWalkableHeight(-98, 56) + 0.05
    this.playerGroup.position.set(-98, riftY, 56)
    resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
      obstacleGrid: this.obstacleGrid,
    })
    this.snapCamFollow()
    const types: EnemyType[] = ['goblin', 'moss_golem', 'stone_golem', 'void_wraith']
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2
      const rx = -98 + Math.cos(ang) * 11
      const rz = 56 + Math.sin(ang) * 11
      const t = types[Math.min(types.length - 1, Math.floor((rift.tier - 1) / 3) + (i % 2))]
      const mob = this.spawnEnemy(t, rx, rz, -98, 56, true)
      mob.isRift = true
      mob.maxHp = Math.round(mob.maxHp * mults.hpMult)
      mob.hp = mob.maxHp
      mob.def = Math.round(mob.def * mults.defMult)
      mob.dmg = Math.round(mob.dmg * mults.dmgMult)
    }
    this.audio.play('boss')
    this.pushFeed(
      `🌀 เปิด Abyssal Rift Tier ${rift.tier}! Mutators: ${rift.mutators.join(', ')}`,
      'text-purple-300 font-bold',
    )
    this.emit()
  }

  public castSkill(slot: 0 | 1 | 2): void {
    if (!this.state.started || this.state.dying || this.activeModal) return
    const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
    if (curZone.id === 0) {
      this.pushFeed('🛡️ อยู่ในเมืองปลอดภัย — ออกนอกเมืองเพื่อใช้สกิล', 'text-slate-300')
      return
    }
    const kit = CLASS_KITS[this.state.classId]
    const spec = kit.skills[slot]
    if (!spec) return
    if (this.state.skillCds[slot] > 0) return

    const computed = computePlayerStats(this.state)
    if (!computed.hasWeaponMastery) {
      this.pushFeed(`⚠️ ต้องสวมอาวุธตรงสาย ${this.state.classId.toUpperCase()} เพื่อปลดล็อกสกิล ${spec.key}`, 'text-amber-300')
      return
    }
    if (this.state.resource < spec.cost) {
      this.pushFeed(`⚡ ${kit.resourceLabel} ไม่พอ (ต้องการ ${spec.cost})`, 'text-sky-300')
      return
    }

    this.state.resource = Math.max(0, this.state.resource - spec.cost)
    const cd = Math.max(1.2, spec.cooldown * (1 - computed.cdr))
    this.state.skillCds[slot] = cd
    this.state.skillMaxCds[slot] = cd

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

    // Mage passive: every 3rd skill is guaranteed 100% Crit
    let forceCrit = false
    if (this.state.classId === 'mage') {
      this.state.mageCastCount += 1
      if (this.state.mageCastCount >= 3) {
        forceCrit = true
        this.state.mageCastCount = 0
        this.pushFeed('✨ Arcane Surge! สกิลนี้ติดคริติคอล 100%', 'text-purple-300 font-bold')
      }
    }

    this.audio.play(slot === 2 ? 'boss' : 'crit')
    this.spawnParticles(px, 1.3, pz, spec.color, slot === 2 ? 24 : 14)
    this.spawnFloatingText(px, 2.7, pz, `${spec.icon} ${spec.name}!`, 'text-amber-200 font-bold')

    const hitInRadius = (
      cx: number,
      cz: number,
      radius: number,
      mul: number,
      status?: { kind: 'burn' | 'bleed' | 'freeze' | 'slow' | 'stun' | 'armor_break'; dur: number; dps?: number },
    ) => {
      for (const e of this.enemies) {
        if (e.dead) continue
        if (Math.hypot(e.x - cx, e.z - cz) <= radius + e.r) {
          this.applyHitToEnemy(e, mul, true, forceCrit)
          if (status && !e.dead) {
            applyStatusToEnemy(e, status.kind, status.dur, { dps: status.dps })
          }
        }
      }
    }

    const cls = this.state.classId
    if (cls === 'knight') {
      if (slot === 0) {
        this.playerGroup.position.x += dirX * 3.2
        this.playerGroup.position.z += dirZ * 3.2
        this.combatVfx.spawnShockwave(this.playerGroup.position.x, this.playerGroup.position.z, 0x60a5fa, 4.4, 0.36)
        hitInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 4.2, 1.75, { kind: 'stun', dur: 1.2 })
        hitInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 4.2, 0.01, { kind: 'armor_break', dur: 5 })
      } else if (slot === 1) {
        this.state.shieldHp = Math.round(this.state.maxHp * 0.3)
        this.state.shieldTime = 4.0
        this.combatVfx.spawnShockwave(px, pz, 0x38bdf8, 3.0, 0.35)
      } else {
        this.state.hp = Math.min(this.state.maxHp, this.state.hp + Math.round(this.state.maxHp * 0.28))
        this.combatVfx.spawnPillar(px, pz, 0xfacc15, 2.2, 0.9)
        this.combatVfx.spawnShockwave(px, pz, 0xfacc15, 6.8, 0.65)
        hitInRadius(px, pz, 6.5, 2.8, { kind: 'armor_break', dur: 6 })
      }
    } else if (cls === 'barbarian') {
      if (slot === 0) {
        this.combatVfx.spawnShockwave(px, pz, 0xf97316, 5.4, 0.35)
        this.spawnMeleeSlashArc(5.0, Math.PI * 1.95, 0xf97316)
        hitInRadius(px, pz, 5.2, 1.85)
      } else if (slot === 1) {
        this.state.warCryTime = 6.0
        this.combatVfx.spawnShockwave(px, pz, 0xef4444, 6.4, 0.45)
        hitInRadius(px, pz, 6.0, 0.85, { kind: 'bleed', dur: 4, dps: computed.atk * 0.35 })
      } else {
        this.playerGroup.position.x += dirX * 4.5
        this.playerGroup.position.z += dirZ * 4.5
        this.triggerCamShake(0.42)
        this.combatVfx.spawnExplosion(this.playerGroup.position.x, this.playerGroup.position.z, 0xdc2626, 5.2, 0.45)
        hitInRadius(this.playerGroup.position.x, this.playerGroup.position.z, 6.0, 3.2, { kind: 'stun', dur: 1.4 })
      }
    } else if (cls === 'mage') {
      if (slot === 0) {
        const tx = px + dirX * Math.min(14, len)
        const tz = pz + dirZ * Math.min(14, len)
        this.combatVfx.spawnExplosion(tx, tz, 0xf97316, 4.2, 0.4)
        this.spawnParticles(tx, 1.2, tz, 0xf97316, 18)
        hitInRadius(tx, tz, 4.5, 2.1, { kind: 'burn', dur: 3, dps: computed.atk * 0.45 })
      } else if (slot === 1) {
        this.combatVfx.spawnShockwave(px, pz, 0x38bdf8, 5.8, 0.48)
        hitInRadius(px, pz, 5.5, 1.25, { kind: 'freeze', dur: 2.0 })
        this.playerGroup.position.x -= dirX * 4.5
        this.playerGroup.position.z -= dirZ * 4.5
      } else {
        const tx = px + dirX * Math.min(15, len)
        const tz = pz + dirZ * Math.min(15, len)
        this.triggerCamShake(0.45)
        this.combatVfx.spawnSkyVolley(tx, tz, 6.5, 0xf97316, 12)
        this.combatVfx.spawnExplosion(tx, tz, 0xc084fc, 5.5, 0.55)
        this.spawnParticles(tx, 2.0, tz, 0xc084fc, 28)
        hitInRadius(tx, tz, 6.8, 3.4, { kind: 'burn', dur: 4, dps: computed.atk * 0.5 })
      }
    } else if (cls === 'ranger') {
      if (slot === 0) {
        const w = this.state.equipment.weapon || this.state.equipped
        const count = 5 + Math.max(0, (w.multishot || 1) - 1)
        const baseAng = Math.atan2(dirX, dirZ)
        this.combatVfx.spawnShockwave(px, pz, 0x4ade80, 2.6, 0.25)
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
          this.projectiles.push({
            mesh,
            vx: Math.sin(ang) * 38,
            vz: Math.cos(ang) * 38,
            life: 0.75,
            ax: Math.sin(ang),
            az: Math.cos(ang),
            owner: 'player',
            dmg: 1.25,
            radius: 0.55,
            color: 0x4ade80,
          })
        }
      } else if (slot === 1) {
        this.combatVfx.spawnShockwave(px, pz, 0x2dd4bf, 4.8, 0.45)
        hitInRadius(px, pz, 4.8, 0.9, { kind: 'slow', dur: 3.5 })
        this.playerGroup.position.x -= dirX * 5.0
        this.playerGroup.position.z -= dirZ * 5.0
      } else {
        const tx = px + dirX * Math.min(16, len)
        const tz = pz + dirZ * Math.min(16, len)
        this.combatVfx.spawnSkyVolley(tx, tz, 6.5, 0xfacc15, 18)
        this.spawnParticles(tx, 2.2, tz, 0xfacc15, 26)
        hitInRadius(tx, tz, 6.5, 3.1, { kind: 'armor_break', dur: 5 })
      }
    } else if (cls === 'rogue') {
      if (slot === 0) {
        this.state.comboPoints = Math.min(5, this.state.comboPoints + 2)
        this.combatVfx.spawnXSlash(px + dirX * 1.8, pz + dirZ * 1.8, 0xec4899, 2.6)
        hitInRadius(px + dirX * 1.6, pz + dirZ * 1.6, 3.6, 1.9, { kind: 'bleed', dur: 4, dps: computed.atk * 0.4 })
      } else if (slot === 1) {
        this.state.stealthTime = 2.5
        this.perfectDodgeBuff = Math.max(this.perfectDodgeBuff, 2.5)
        this.combatVfx.spawnExplosion(px, pz, 0xa855f7, 3.2, 0.4, 0.8)
      } else {
        this.state.invuln = Math.max(this.state.invuln, 1.1)
        const bonus = 1 + this.state.comboPoints * 0.25
        this.state.comboPoints = 0
        this.combatVfx.spawnXSlash(px, pz, 0xf43f5e, 4.2)
        this.combatVfx.spawnShockwave(px, pz, 0xf43f5e, 6.2, 0.42)
        hitInRadius(px, pz, 6.2, 2.9 * bonus, { kind: 'bleed', dur: 4, dps: computed.atk * 0.45 })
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
      const dx = l.pos.x - px
      const dz = l.pos.z - pz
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
    const node = createResourceNodeEntity(this.scene, this.trunkMat, kind, x, z, isEvent)
    this.resourceNodes.push(node)
    return node
  }

  private spawnTreasureChest(
    x: number,
    z: number,
    goldAmount: number,
    isEvent = false,
  ): TreasureChest {
    const chest = createTreasureChestEntity(this.scene, x, z, goldAmount, isEvent)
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
  ): EnemyEntity {
    const e = createEnemyEntity(this.scene, this.assets, type, x, z, homeX, homeZ, isEvent)
    this.enemies.push(e)
    if (type === 'wyvern') this.state.bossActive = e
    return e
  }

  private populateFrontierEnemies(): void {
    for (const s of FRONTIER_ENEMY_SPAWNS) {
      this.spawnEnemy(s.type, s.x, s.z, s.homeX, s.homeZ)
    }
  }

  private getEquippedWeaponModel(): WeaponModelKey | null {
    const w = this.state.equipment.weapon || this.state.equipped
    if (!w || w.uid === 'unarmed') return null
    return w.weaponModel || ITEM_TEMPLATES[w.templateId]?.weaponModel || null
  }

  /** Combat + idle aliases keyed off equipped weaponModel (not class). */
  private getWeaponCombatProfile(): {
    mode: 'melee' | 'ranged'
    range: number
    minDot: number
    maxTargets: number
    dmgMul: number
    cdMult: number
    attack: string
    attackLock: number
    idle: string
    arcAngle: number
  } {
    const model = this.getEquippedWeaponModel()
    if (model === 'bow') {
      return {
        mode: 'ranged',
        range: 25,
        minDot: -1,
        maxTargets: 1,
        dmgMul: 1.0,
        cdMult: 0.96,
        attack: 'shoot_bow',
        attackLock: 0.34,
        idle: 'idle_bow',
        arcAngle: 0,
      }
    }
    if (model === 'staff') {
      return {
        mode: 'ranged',
        range: 17,
        minDot: -1,
        maxTargets: 1,
        dmgMul: 1.12,
        cdMult: 1.08,
        attack: 'shoot_magic',
        attackLock: 0.42,
        idle: 'idle',
        arcAngle: 0,
      }
    }
    if (model === 'axe') {
      return {
        mode: 'melee',
        range: 3.35,
        minDot: 0.05,
        maxTargets: 5,
        dmgMul: 1.38,
        cdMult: 1.28,
        attack: 'melee_axe',
        attackLock: 0.5,
        idle: 'idle_2h',
        arcAngle: Math.PI * 1.05,
      }
    }
    if (model === 'blade') {
      const w = this.state.equipment.weapon || this.state.equipped
      const tpl = w ? ITEM_TEMPLATES[w.templateId] : undefined
      const scale = w?.weaponScale ?? tpl?.weaponScale ?? 1
      const isDagger = !!(
        w &&
        (scale <= 0.75 ||
          /dagger|knife|fang|kris/i.test(String(w.templateId || '') + ' ' + String(w.name || '')))
      )
      if (isDagger) {
        return {
          mode: 'melee',
          range: 2.05,
          minDot: 0.45,
          maxTargets: 1,
          dmgMul: 1.0,
          cdMult: 0.72,
          attack: 'melee_stab',
          attackLock: 0.28,
          idle: 'idle',
          arcAngle: Math.PI * 0.42,
        }
      }
      return {
        mode: 'melee',
        range: 2.85,
        minDot: 0.25,
        maxTargets: 3,
        dmgMul: 1.18,
        cdMult: 1.0,
        attack: 'melee_blade',
        attackLock: 0.4,
        idle: 'idle',
        arcAngle: Math.PI * 0.8,
      }
    }
    return {
      mode: 'melee',
      range: 1.85,
      minDot: 0.5,
      maxTargets: 1,
      dmgMul: 0.9,
      cdMult: 0.85,
      attack: 'melee_unarmed',
      attackLock: 0.34,
      idle: 'idle',
      arcAngle: Math.PI * 0.35,
    }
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
      applyEquipmentToCharacter(model, this.state.equipment, this.assets.cloneWeaponModel)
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
      marketHistory: this.state.marketHistory.slice(0, 60).map((h) => ({ ...h })),
      updatedAt: this.lastProfileSaveAt,
    }
  }

  private persistWalletProfile(): void {
    const addr = this.state.walletAddress
    if (!addr || !this.state.started) return
    const payload = this.buildWalletSavePayload()
    void this.adapters.persistence.saveProfile(addr, payload)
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
    if (typeof saved.questIndex === 'number') {
      this.state.questIndex = saved.questIndex
    }
    if (saved.questCounts) {
      this.state.questCounts = { ...this.state.questCounts, ...saved.questCounts }
    }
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
    this.recallVfx.hide()
    this.setPlayerAnim(this.getWeaponCombatProfile().idle, { force: true })
    if (reason) this.pushFeed(reason, 'text-amber-300')
    this.emit()
  }

  private completeRecallChannel(): void {
    this.state.recallChannelTime = 0
    this.recallVfx.hide()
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
    if (!z) return
    const y = getWalkableHeight(z.spawn.x, z.spawn.z) + 0.05
    this.playerGroup.position.set(z.spawn.x, y, z.spawn.z)
    resolveCollisions(this.playerGroup.position, PLAYER_RADIUS, this.river, this.worldObstacles, {
      obstacleGrid: this.obstacleGrid,
    })
    this.playerGroup.position.y =
      getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.05
    this.playerKbX = 0
    this.playerKbZ = 0
    this.snapCamFollow()
    this.spawnParticles(this.playerGroup.position.x, 1.2, this.playerGroup.position.z, 0x38bdf8, 12)
    this.audio.play('dash')
    this.pushFeed(`⚡ วาร์ปสู่ ${z.th}`, 'text-amber-200')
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

    this.state.dashCd = this.state.dashMaxCd
    this.state.dashTime = 0.18
    this.state.invuln = 0.36
    this.setPlayerAnim('dash', { force: true, loop: false, lock: 0.28 })
    this.audio.play('dash')
    this.spawnParticles(this.playerGroup.position.x, 0.8, this.playerGroup.position.z, 0xfef08a, 8)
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
    this.advanceQuest('enhances', 1)
    this.advanceBounty('crafts', 1)

    if (outcome.destroyed) {
      this.state.equipment[slotId] = null
      syncEquippedWeaponRef(this.state)
      this.state.mats.arcaneDust += 12
      this.pushFeed(
        `💥 ตีบวกล้มเหลว! ${item.name} แตกสลายกลายเป็น +12 Arcane Dust`,
        'text-rose-400 font-bold',
      )
    } else if (outcome.success) {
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
    const cost = calcRepairAllCost(items)
    if (cost <= 0) {
      this.pushFeed('🔧 อุปกรณ์ทุกชิ้นสภาพสมบูรณ์ 100%', 'text-slate-300')
      return
    }
    if (this.state.gold < cost) {
      this.pushFeed(`Gold ไม่พอซ่อมแซม (ต้องการ ${cost} G)`, 'text-rose-300')
      return
    }
    this.state.gold -= cost
    for (const it of items) {
      if (it && it.slot) it.durability = it.maxDurability ?? 100
    }
    this.audio.play('forge')
    this.pushFeed(`🔧 ซ่อมแซมอุปกรณ์ทุกชิ้นเต็ม 100% (-${cost} G)`, 'text-emerald-300 font-semibold')
    this.persistWalletProfile()
    this.emit()
  }

  public reforgeItemAffixes(itemUid: string): void {
    const item =
      this.state.gridItems.find((x) => x.uid === itemUid) ||
      (Object.values(this.state.equipment).find((x) => x?.uid === itemUid) ?? null)
    if (!item || !item.slot) return
    if (this.state.mats.arcaneDust < 5 || this.state.mats.reforgeShards < 1) {
      this.pushFeed('ต้องการ 5 Arcane Dust + 1 Reforging Shard เพื่อรีโรล Affix', 'text-rose-300')
      return
    }
    this.state.mats.arcaneDust -= 5
    this.state.mats.reforgeShards -= 1
    rollAffixesForItem(item, 2, () => this.adapters.rng.nextFloat())
    this.audio.play('forge')
    this.pushFeed(`🎲 รีโรล Affix ของ ${item.name} สำเร็จ! (Q${item.quality}%)`, 'text-cyan-300 font-semibold')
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
    this.persistWalletProfile()
    this.emit()
  }

  public craftRecipe(recipeId: string): void {
    const r = FORGE_RECIPES.find((x) => x.id === recipeId)
    if (!r) return
    const { gold, mats } = this.state
    const dustNeed = r.cost.arcaneDust ?? 0
    if (
      gold < r.cost.gold ||
      mats.wood < r.cost.wood ||
      mats.iron < r.cost.iron ||
      mats.rune < r.cost.rune ||
      mats.mythril < r.cost.mythril ||
      mats.core < r.cost.core ||
      mats.arcaneDust < dustNeed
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
    this.audio.play('forge')
    this.advanceBounty('crafts', 1)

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
      this.pushFeed('🍖 ทาน Frontier Feast! ATK +15% เป็นเวลา 15 นาที', 'text-amber-300 font-semibold')
    } else if (item.templateId === 'cons_food_hp') {
      this.state.foodBuffType = 'hp'
      this.state.foodBuffTime = 900
      this.state.maxHp = getPlayerMaxHp(this.state)
      this.pushFeed('🍲 ทาน Hearty Stew! Max HP +20% เป็นเวลา 15 นาที', 'text-emerald-300 font-semibold')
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
    const yld = getSalvageYield(removed.rarity, removed.plus)
    const qty = Math.max(1, removed.qty || 1)
    this.state.gold += yld.gold * qty
    this.state.mats.arcaneDust += yld.arcaneDust * qty
    this.state.mats.reforgeShards += yld.reforgeShards * qty
    this.audio.play('coin')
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

  private getWyvernMouthWorld(e: EnemyEntity): THREE.Vector3 {
    const head = e.mesh.getObjectByName('Head')
    if (head) {
      const p = new THREE.Vector3()
      head.getWorldPosition(p)
      return p
    }
    const yaw = e.mesh.rotation.y
    return new THREE.Vector3(e.x + Math.sin(yaw) * 3.2, 4.2, e.z + Math.cos(yaw) * 3.2)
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

  private startWyvernFireBreath(e: EnemyEntity): void {
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    const castTime = e.phase === 2 ? 0.92 : 1.05
    if (eAnim) eAnim.play('breath', { force: true, loop: false, lock: castTime + 0.2 })
    this.audio.play('boss')

    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    const dx = px - e.x
    const dz = pz - e.z
    const len = Math.hypot(dx, dz) || 1
    const dirX = dx / len
    const dirZ = dz / len
    e.mesh.rotation.y = Math.atan2(dirX, dirZ)

    // Start cone from front of dragon mouth, not body center
    const startOffset = e.r * 0.65
    const startX = e.x + dirX * startOffset
    const startZ = e.z + dirZ * startOffset
    const breathLen = Math.min(16, Math.max(9.5, len - startOffset + 3.0))
    const midX = startX + dirX * (breathLen * 0.5)
    const midZ = startZ + dirZ * (breathLen * 0.5)

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, breathLen, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    const quat = new THREE.Quaternion()
    quat.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(-dirX, 0, -dirZ).normalize(),
    )
    cone.quaternion.copy(quat)
    cone.position.set(midX, 1.35, midZ)
    this.scene.add(cone)

    const mouth = this.getWyvernMouthWorld(e)
    this.spawnFireStream(mouth.x, mouth.y, mouth.z, dirX, dirZ, 14, 16)

    this.aoeWarnings.push({
      x: midX,
      z: midZ,
      r: 3.6,
      timer: castTime,
      maxTimer: castTime,
      dmg: Math.round(e.dmg * 1.35),
      mesh: cone,
      kind: 'breath',
      fromX: startX,
      fromZ: startZ,
      fromY: mouth.y,
      dirX,
      dirZ,
      length: breathLen,
      emitAcc: 0,
      sourceId: e.id,
      hitLabel: '🔥 พ่นไฟ!',
    })

    // Lock Wyvern in place during breath windup so it never flies away from its own cone
    e.aiState = 'windup'
    e.pendingAtk = {
      kind: 'breath',
      timer: castTime,
      maxTimer: castTime,
      dirX,
      dirZ,
      range: breathLen,
      dmg: Math.round(e.dmg * 1.35),
    }
  }

  private startWyvernMeteorBarrage(e: EnemyEntity): void {
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    const castTime = e.phase === 2 ? 1.05 : 1.22
    if (eAnim) eAnim.play('breath', { force: true, loop: false, lock: castTime })
    this.audio.play('boss')

    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    const dx = px - e.x
    const dz = pz - e.z
    const len = Math.hypot(dx, dz) || 1
    e.mesh.rotation.y = Math.atan2(dx, dz)

    const ringCount = e.phase === 2 ? 3 : 2
    const dmg = Math.round(e.dmg * 1.25)
    for (let i = 0; i < ringCount; i++) {
      let tx = px
      let tz = pz
      if (i > 0) {
        const ang = (Math.PI * 2 * i) / ringCount + Math.random() * 0.9
        const rad = 3.8 + Math.random() * 2.8
        tx = px + Math.cos(ang) * rad
        tz = pz + Math.sin(ang) * rad
      }
      this.spawnGroundRingAoe({
        x: tx,
        z: tz,
        r: 3.5,
        timer: castTime + i * 0.14,
        dmg,
        color: 0xf97316,
        fxColor: 0xef4444,
        hitLabel: '☄️ อุกกาบาตไฟ!',
        sourceId: e.id,
      })
    }

    e.aiState = 'windup'
    e.pendingAtk = {
      kind: 'meteor',
      timer: 0.72,
      maxTimer: 0.72,
      dirX: dx / len,
      dirZ: dz / len,
      range: 24,
      dmg,
    }
  }

  private startWyvernWingGust(e: EnemyEntity): void {
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    const castTime = e.phase === 2 ? 0.85 : 1.0
    if (eAnim) eAnim.play('melee', { force: true, loop: false, lock: castTime + 0.15 })
    this.audio.play('boss')

    this.spawnGroundRingAoe({
      x: e.x,
      z: e.z,
      r: 6.4,
      timer: castTime,
      dmg: Math.round(e.dmg * 0.95),
      color: 0xfbbf24,
      fxColor: 0xf97316,
      knockback: 18,
      hitLabel: '💨 กระพือปีก!',
      sourceId: e.id,
    })

    e.aiState = 'windup'
    e.pendingAtk = {
      kind: 'gust',
      timer: castTime,
      maxTimer: castTime,
      dirX: 0,
      dirZ: 1,
      range: 6.4,
      dmg: Math.round(e.dmg * 0.95),
    }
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

  private spawnMeleeSlashArc(range: number, arcAngle: number, colorHex: number): void {
    const outerR = Math.max(1.15, Math.min(range * 0.92, 3.2))
    const innerR = Math.max(0.45, outerR - 0.55)
    const geo = new THREE.RingGeometry(innerR, outerR, 14, 1, -arcAngle / 2, arcAngle)
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    const yaw = this.playerGroup.rotation.y
    mesh.position.set(
      this.playerGroup.position.x,
      this.playerGroup.position.y + 1.12,
      this.playerGroup.position.z,
    )
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = yaw - Math.PI / 2
    mesh.rotation.x = -Math.PI / 2
    this.scene.add(mesh)
    this.slashArcs.push({ mesh, life: 0.14, maxLife: 0.14 })
  }

  private triggerCamShake(amount: number): void {
    this.camShake = Math.min(0.85, Math.max(this.camShake, amount))
  }

  private triggerPerfectDodge(label = '⚡ หลบได้!'): void {
    this.perfectDodgeBuff = 1.8
    this.state.dashCd = Math.max(0, this.state.dashCd - 0.55)
    this.audio.play('dash')
    this.spawnParticles(
      this.playerGroup.position.x,
      1.1,
      this.playerGroup.position.z,
      0x38bdf8,
      10,
    )
    this.spawnFloatingText(
      this.playerGroup.position.x,
      2.4,
      this.playerGroup.position.z,
      label,
      'text-sky-300 font-bold',
    )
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

  private applyHitToEnemy(e: EnemyEntity, mul = 1, isMelee = false, forceCrit = false): void {
    this.combatIdleTimer = 0
    const computed = computePlayerStats(this.state)
    const critChance = computed.crit + (this.perfectDodgeBuff > 0 ? 0.22 : 0)
    const isStealthCrit = this.state.stealthTime > 0
    const isCrit = forceCrit || isStealthCrit || Math.random() < Math.min(0.95, critChance)
    if (isStealthCrit) this.state.stealthTime = 0

    let critDmg = computed.critDmg
    // Rogue passive: +40% Crit DMG after Perfect Dodge or Stealth
    if (this.state.classId === 'rogue' && (this.perfectDodgeBuff > 0 || isStealthCrit)) {
      critDmg += 0.4
    }

    let bonusDmgMult = 1
    if (e.role === 'boss') bonusDmgMult += computed.bossDmg
    // Ranger passive: +20% bonus damage beyond 8 units
    if (this.state.classId === 'ranger') {
      const dist = Math.hypot(e.x - this.playerGroup.position.x, e.z - this.playerGroup.position.z)
      if (dist >= 8) bonusDmgMult += 0.2
    }

    const enemyDef = getEnemyEffectiveDef(e)
    const dmg = calcDamageToEnemy(
      computed.atk,
      mul,
      isCrit,
      critDmg,
      enemyDef,
      computed.armorPen,
      bonusDmgMult,
    )
    e.hp -= dmg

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

    this.flashEnemyMesh(e)
    if (isCrit) {
      this.triggerCamShake(0.14)
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.032)
      this.combatVfx.spawnShockwave(e.x, e.z, 0xfbbf24, Math.max(1.8, e.r * 1.4), 0.26)
    }
    this.spawnParticles(e.x, 1.3, e.z, isCrit ? 0xfbbf24 : 0xef4444, isCrit ? 9 : 4)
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

    // 3-Phase Elder Wyvern transitions (65% -> Phase 2 Flight/Whelps, 30% -> Phase 3 Enrage)
    if (e.type === 'wyvern' && e.phase === 1 && e.hp <= e.maxHp * 0.65) {
      e.phase = 2
      e.specialCd = Math.min(e.specialCd, 1.2)
      this.audio.play('boss')
      this.triggerCamShake(0.45)
      this.combatVfx.spawnPillar(e.x, e.z, 0xf97316, 4.2, 1.1)
      this.combatVfx.spawnExplosion(e.x, e.z, 0xf97316, 8.5, 0.65, 2.0)
      this.spawnParticles(e.x, 3.0, e.z, 0xf97316, 26)
      // Summon 2 Wyvern Whelps (fast skirmishers)
      this.spawnEnemy('goblin', e.x - 5, e.z + 3, e.homeX, e.homeZ, true)
      this.spawnEnemy('goblin', e.x + 5, e.z + 3, e.homeX, e.homeZ, true)
      this.pushFeed(
        '🔥 ELDER WYVERN Phase 2 (65% HP): เรียกลูกสมุน + ฝนดาวตกเพลิง!',
        'text-amber-300 font-bold',
      )
    } else if (e.type === 'wyvern' && e.phase === 2 && e.hp <= e.maxHp * 0.3) {
      e.phase = 3
      e.speed *= 1.2
      e.atkInterval = Math.max(0.95, e.atkInterval * 0.8)
      e.specialCd = Math.min(e.specialCd, 0.9)
      this.audio.play('boss')
      this.triggerCamShake(0.55)
      this.combatVfx.spawnPillar(e.x, e.z, 0xef4444, 5.0, 1.25)
      this.combatVfx.spawnExplosion(e.x, e.z, 0xef4444, 10.5, 0.75, 2.2)
      this.spawnParticles(e.x, 3.4, e.z, 0xef4444, 34)
      this.pushFeed(
        '🌋 ELDER WYVERN Phase 3 ENRAGE (30% HP): โจมตีไวสุดขีด + วงไฟรอบสนาม!',
        'text-rose-300 font-bold',
      )
    }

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
    this.setPlayerAnim(combat.attack, { force: true, loop: false, lock: combat.attackLock })
    this.audio.play('swing')
    this.spawnMeleeSlashArc(combat.range, combat.arcAngle, slashColor)

    const targets = this.enemiesInMeleeArc(combat.range, combat.minDot, combat.maxTargets)
    for (const e of targets) {
      this.applyHitToEnemy(e, combat.dmgMul, true)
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
      proj.position.set(sx, getWalkableHeight(sx, sz) + 1.28, sz)
      this.scene.add(proj)
      const spd = pStyle.speed || 34
      this.projectiles.push({
        mesh: proj,
        vx: Math.sin(ang) * spd,
        vz: Math.cos(ang) * spd,
        life: Math.max(0.25, maxRange / spd),
        ax: Math.sin(ang),
        az: Math.cos(ang),
        owner: 'player',
        dmg: dmgMul,
        radius: pStyle.shape === 'orb' ? 0.52 : 0.45,
        color,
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
      } else {
        this.state.masteryLevel += 1
        this.state.xpNext = calcXpNext(MAX_PLAYER_LEVEL + this.state.masteryLevel)
        this.state.statPts += 1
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

    // 3) Class-inclusive tiered equipment & item drops with LUK scaling
    const pools: Record<EnemyType, { tier: number; common: string[]; rare: string[] }> = {
      goblin: {
        tier: 1,
        common: ['cons_hp_potion', 'good_spice', 'cloak_traveler', 'acc_lucky_charm'],
        rare: ['wpn_elven_bow', 'wpn_knight_sword', 'off_iron_kite', 'wpn_shadow_fang'],
      },
      chieftain: {
        tier: 2,
        common: ['wpn_knight_sword', 'wpn_elven_bow', 'off_iron_kite', 'good_silk', 'cons_elixir'],
        rare: ['body_emerald_mail', 'wpn_runeblade', 'off_wind_quiver', 'acc_ruby_ring'],
      },
      moss_golem: {
        tier: 2,
        common: ['wpn_arcane_staff', 'good_gem', 'cloak_crimson_royal', 'acc_ruby_ring', 'cons_elixir'],
        rare: ['wpn_runeblade', 'off_star_grimoire', 'cloak_astral_mantle', 'wpn_shadow_fang'],
      },
      stone_golem: {
        tier: 3,
        common: ['wpn_berserker_axe', 'good_gem', 'cons_elixir', 'body_emerald_mail'],
        rare: [
          'head_mythril_crown',
          'off_aegis_shield',
          'body_mythril_plate',
          'wpn_titan_cleaver',
          'wpn_astral_staff',
          'acc_kub_signet',
        ],
      },
      wyvern: {
        tier: 4,
        common: [
          'wpn_titan_cleaver',
          'wpn_astral_staff',
          'body_mythril_plate',
          'off_star_grimoire',
          'acc_kub_signet',
        ],
        rare: [
          'wpn_dragon_bow',
          'wpn_sunforged_blade',
          'body_dragonscale',
          'head_wyvern_crest',
          'cloak_wyvern_wings',
          'acc_dragon_amulet',
        ],
      },
      warlord: {
        tier: 2,
        common: ['wpn_knight_sword', 'wpn_elven_bow', 'body_emerald_mail', 'acc_ruby_ring'],
        rare: ['wpn_runeblade', 'wpn_berserker_axe', 'cloak_crimson_royal', 'off_wind_quiver'],
      },
      colossus: {
        tier: 3,
        common: ['wpn_berserker_axe', 'body_emerald_mail', 'good_gem', 'cons_elixir'],
        rare: ['head_mythril_crown', 'body_mythril_plate', 'off_aegis_shield', 'wpn_titan_cleaver'],
      },
      void_wraith: {
        tier: 4,
        common: ['mat_astral_ore', 'wpn_astral_staff', 'cloak_astral_mantle', 'acc_kub_signet'],
        rare: ['wpn_dragon_bow', 'wpn_sunforged_blade', 'body_dragonscale', 'head_wyvern_crest'],
      },
    }

    const computed = computePlayerStats(this.state)
    const lukBonus = Math.max(0, this.state.stats.luk - 1) * 0.005 + computed.magicFind * 0.15
    const table = pools[e.type] || pools.goblin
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
      const tplId = pickList[Math.floor(Math.random() * pickList.length)]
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

    // Bounty & Rift kill progress
    this.advanceBounty('kills', 1)
    if (e.isElite) {
      this.state.mats.arcaneDust += 4
      this.advanceBounty('elites', 1)
    }
    if (e.role === 'boss') {
      this.advanceBounty('bosses', 1)
    }
    if (e.isRift && this.state.activeRift && !this.state.activeRift.completed) {
      this.state.activeRift.kills += 1
      if (
        !this.state.activeRift.guardianSpawned &&
        this.state.activeRift.kills >= this.state.activeRift.targetKills
      ) {
        this.state.activeRift.guardianSpawned = true
        const guardian = this.spawnEnemy('colossus', e.x + 3, e.z + 3, e.homeX, e.homeZ, true)
        guardian.isRift = true
        guardian.name = `RIFT GUARDIAN (T${this.state.activeRift.tier})`
        this.pushFeed(`🌀 RIFT GUARDIAN ปรากฏตัวแล้ว! ปราบเพื่อปิด Abyssal Rift Tier ${this.state.activeRift.tier}`, 'text-purple-300 font-bold')
      } else if (this.state.activeRift.guardianSpawned && e.role === 'boss') {
        const rift = this.state.activeRift
        rift.completed = true
        const clearSec = Math.round(rift.maxTime - rift.timeLeft)
        this.state.riftBestTier = Math.max(this.state.riftBestTier, rift.tier)
        this.state.mats.arcaneDust += 10 + rift.tier * 3
        this.state.mats.reforgeShards += 2 + Math.floor(rift.tier / 2)
        this.advanceBounty('rifts', 1)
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
          `🏆 เคลียร์ Abyssal Rift Tier ${rift.tier} ใน ${clearSec}s! รับ +${10 + rift.tier * 3} Dust & Reforge Shards`,
          'text-amber-300 font-bold',
        )
        this.state.activeRift = null
      }
    }
  }

  private handleEnemyKill(e: EnemyEntity): void {
    if (e.dead) return
    e.dead = true
    this.clearEnemyPendingAttack(e)
    this.restoreEnemyFlash(e)
    this.enemyFlashTimers.delete(e.id)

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

    this.tryDropLootFromEnemy(e, 1 + streakBonus)
    this.persistWalletProfile()
    e.despawnIn = 0.9

    if (e.type !== 'wyvern' && !e.isEvent) {
      this.scheduleTimeout(() => {
        const alive = this.enemies.filter((x) => !x.dead).length
        if (alive < 18) {
          this.spawnEnemy(
            e.type,
            e.homeX + (Math.random() - 0.5) * 4,
            e.homeZ + (Math.random() - 0.5) * 4,
            e.homeX,
            e.homeZ,
          )
        }
      }, 11000)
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
      this.spawnFloatingText(n.x, 1.8, n.z, '+1 🔮 Runestone', 'text-cyan-300')
    } else if (n.kind === 'mythril') {
      this.state.mats.mythril += 1
      this.gainXp(45)
      this.advanceQuest('mythrilMined', 1)
      this.spawnFloatingText(n.x, 2.0, n.z, '+1 💎 Mythril', 'text-sky-300')
      this.pushFeed(
        '💎 ขุดได้ Mythril Ore — เอาไปคราฟต์หรือตั้งขายในตลาด KUB [B] ได้เลย!',
        'text-sky-300',
      )
    } else if (n.kind === 'astralOre') {
      this.state.mats.astralOre += 1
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
      this.spawnFloatingText(n.x, 2.1, n.z, '+1 🌠 Astral Ore (Unextracted)', 'text-purple-300 font-bold')
      this.pushFeed(
        '🌠 ขุดได้ Astral Ore! เดินไปที่ Extraction Shrine เพื่อเก็บเข้าคลังอย่างปลอดภัย',
        'text-purple-300 font-semibold',
      )
    }
    this.advanceBounty('mines', 1)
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
    this.spawnEnemy('wyvern', -6, -112, -6, -108)
    this.audio.play('boss')
    this.pushFeed(
      '🐉 WORLD BOSS: ELDER WYVERN ปรากฏตัว! หลบวงไฟด้วย SPACE!',
      'text-rose-300 font-bold',
    )
    this.emit()
  }

  private triggerMythrilMeteorEvent(): void {
    if (this.state.activeEvent) return
    // Open clearings on the 320x320 map (zero tree/river overlap)
    const spots = [
      { zoneId: 1, name: 'ป่ามรกตตะวันออก', x: 66, z: 92 },
      { zoneId: 2, name: 'โบราณสถานตะวันตก', x: -98, z: 56 },
      { zoneId: 3, name: 'เหมือง Ironcrag', x: 76, z: -68 },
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
    if (this.state.invuln > 0 || this.state.dying) return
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
    this.state.invuln = 0.28
    this.audio.play('hurt')
    this.triggerCamShake(finalDmg >= 18 ? 0.38 : 0.18)
    this.setPlayerAnim('hit', { force: true, loop: false, lock: 0.25 })

    if (knockback && knockback.force > 0 && this.state.shieldTime <= 0) {
      const kx = this.playerGroup.position.x - knockback.fromX
      const kz = this.playerGroup.position.z - knockback.fromZ
      const klen = Math.hypot(kx, kz) || 1
      this.playerKbX += (kx / klen) * knockback.force
      this.playerKbZ += (kz / klen) * knockback.force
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

      // Zone 5 Extraction risk: drop ONLY unextracted Zone 5 bag items (equipped gear & NFTs 100% safe!)
      let droppedZ5 = 0
      if (curZone.id === 5) {
        const before = this.state.gridItems.length
        this.state.gridItems = this.state.gridItems.filter((it) => !it.unextractedZone5)
        droppedZ5 = before - this.state.gridItems.length
      }

      this.setPlayerAnim('death', { force: true, loop: false, lock: 1.35 })
      this.pushFeed(
        curZone.id === 5
          ? `💀 พ่ายแพ้ใน Zone 5! เสียไอเทมที่ยังไม่ Extract ${droppedZ5} ชิ้น (อุปกรณ์สวมใส่/NFT ปลอดภัย 100%)`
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
    } else if (k === ' ') {
      if (!this.activeModal) {
        e.preventDefault()
        this.triggerDash()
      }
    } else if (k === '1') {
      if (!this.activeModal) this.castSkill(0)
    } else if (k === '2') {
      if (!this.activeModal) this.castSkill(1)
    } else if (k === '3') {
      if (!this.activeModal) this.castSkill(2)
    } else if (k === 'r') {
      if (!this.activeModal) this.castSkill(2)
    } else if (k === 'e') {
      if (!this.activeModal) {
        const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
        const nearestPoi = this.worldLabels.find(
          (l) =>
            l.onInteract &&
            Math.hypot(this.playerGroup.position.x - l.pos.x, this.playerGroup.position.z - l.pos.z) <=
              l.radius,
        )
        if (nearestPoi || curZone.id === 0) this.tryInteractNearestPoi()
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
    } else if (k === 'b') {
      this.openModal(this.activeModal === 'market' ? null : 'market')
    } else if (k === 'q') {
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      if (!this.activeModal && curZone.id !== 0) {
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
    const dist = Math.hypot(pending.pos.x - px, pending.pos.z - pz)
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

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('mousedown', this.onMouseDown)
    window.addEventListener('mouseup', this.onMouseUp)
    window.addEventListener('wheel', this.onWheel, { passive: true })
    window.addEventListener('resize', this.onResize)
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

    // Update GLSL wind sway, lava shader, Canopy Occlusion Fade & 3D Combat VFX
    this.propInstancer.update(tSec, this.playerGroup.position, this.camera.position)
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
        this.state.activeRift.timeLeft = Math.max(0, this.state.activeRift.timeLeft - dt)
        if (this.state.activeRift.timeLeft === 0) {
          this.pushFeed('⏳ หมดเวลา Abyssal Rift! วาร์ปกลับ Sunhaven Citadel', 'text-rose-300 font-bold')
          this.state.activeRift = null
          this.playerGroup.position.set(HUB_SPAWN.x, 0, HUB_SPAWN.z)
          this.snapCamFollow()
          this.emit()
        }
      }
      if (skillHudDirty && now - this.lastBuffHudTick > 250) {
        this.lastBuffHudTick = now
        this.emit()
      }

      // Tick enemy status effects (Burn, Bleed, Freeze, Slow, Stun, Armor Break)
      for (const e of this.enemies) {
        if (e.dead || !e.statuses || e.statuses.length === 0) continue
        const moving = e.aiState === 'chase' || e.aiState === 'patrol'
        const { dotDamage } = tickEnemyStatuses(e, dt, moving)
        if (dotDamage > 0) {
          e.hp -= dotDamage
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
        const spd = getPlayerSpeed(this.state) * gaitMult * dodgeBoost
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

      // Snap player Y cleanly to walkable terrain OR bridge deck (+0.05 lift prevents feet clipping)
      this.playerGroup.position.y =
        getWalkableHeight(this.playerGroup.position.x, this.playerGroup.position.z) + 0.05

      // 3D Enemy Cursor Lock-On FIRST, Height-aware terrain raymarch SECOND
      if (this.touchMode) {
        this.updateTouchFacingAim()
      } else {
        this.updateCursorAimPoint()
      }
      if (!this.state.dying && dashing) {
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
      const zoneAtmo: Record<number, { color: number; density: number }> = {
        0: { color: 0x8bc6e8, density: 0.0042 },
        1: { color: 0x7fbda8, density: 0.0052 },
        2: { color: 0x688fa1, density: 0.0076 },
        3: { color: 0x93a4b8, density: 0.0056 },
        4: { color: 0x4a2924, density: 0.0085 },
        5: { color: 0x1c1629, density: 0.0112 },
      }
      const atmo = zoneAtmo[curZone.id] || zoneAtmo[0]
      this.targetFogColor.setHex(atmo.color)
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.lerp(this.targetFogColor, Math.min(1, dt * 1.8))
        this.scene.fog.density += (atmo.density - this.scene.fog.density) * Math.min(1, dt * 1.8)
      }
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.lerp(this.targetFogColor, Math.min(1, dt * 1.8))
      }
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
              this.applyHitToEnemy(e, p.dmg || 1, false)
              hit = true
              break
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

      // Enemy AI — distinct archetypes, telegraphed windups, collision, leash & boss phases
      const inSafe = curZone.id === 0
      const pPos = this.playerGroup.position

      for (const e of this.enemies) {
        if (e.dead) continue
        const dx = pPos.x - e.x
        const dz = pPos.z - e.z
        const dist = Math.hypot(dx, dz)
        const homeDist = Math.hypot(e.x - e.homeX, e.z - e.homeZ)
        const eAnim = e.mesh.userData.anim as AnimController | undefined
        const cdMul = e.type === 'wyvern' && e.phase === 2 ? 0.78 : 1.0

        // Tick cooldowns
        if (e.atkCd > 0) e.atkCd = Math.max(0, e.atkCd - dt)
        if (e.specialCd > 0) e.specialCd = Math.max(0, e.specialCd - dt)

        // Apply & decay knockback velocity
        if (Math.abs(e.kbX) > 0.05 || Math.abs(e.kbZ) > 0.05) {
          this.enemyPosScratch.set(e.x + e.kbX * dt, 0, e.z + e.kbZ * dt)
          resolveCollisions(this.enemyPosScratch, e.r, this.river, this.worldObstacles, {
            flying: e.flying,
            avoidSafeZone: true,
            obstacleGrid: this.obstacleGrid,
          })
          e.x = this.enemyPosScratch.x
          e.z = this.enemyPosScratch.z
          e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
          const damp = Math.exp(-10 * dt)
          e.kbX *= damp
          e.kbZ *= damp
        } else {
          e.kbX = 0
          e.kbZ = 0
        }

        const collisionOpts = {
          flying: e.flying,
          avoidSafeZone: true,
          obstacleGrid: this.obstacleGrid,
        }

        const moveToward = (tx: number, tz: number, spdMul: number, run: boolean, faceTarget = true) => {
          const prevX = e.x
          const prevZ = e.z
          const mx = tx - prevX
          const mz = tz - prevZ
          const md = Math.hypot(mx, mz)
          if (md < 0.02) return

          const step = e.speed * spdMul * dt
          const moveDist = Math.min(step, md)
          const baseDirX = mx / md
          const baseDirZ = mz / md

          const trySteer = (angleRad: number): { x: number; z: number; moved: number } => {
            const cs = Math.cos(angleRad)
            const sn = Math.sin(angleRad)
            const sx = baseDirX * cs - baseDirZ * sn
            const sz = baseDirX * sn + baseDirZ * cs
            this.enemyPosScratch.set(prevX + sx * moveDist, 0, prevZ + sz * moveDist)
            resolveCollisions(this.enemyPosScratch, e.r, this.river, this.worldObstacles, collisionOpts)
            const x = this.enemyPosScratch.x
            const z = this.enemyPosScratch.z
            return { x, z, moved: Math.hypot(x - prevX, z - prevZ) }
          }

          let avoidTimer = e.avoidTimer ?? 0
          const prefSide: 1 | -1 = e.avoidSide ?? (e.id.charCodeAt(0) % 2 === 0 ? 1 : -1)

          // Primary attempt: curve around obstacle if currently steering, else straight
          let chosen =
            !e.flying && avoidTimer > 0
              ? trySteer(prefSide * 1.08)
              : trySteer(0)

          if (avoidTimer > 0) {
            avoidTimer = Math.max(0, avoidTimer - dt)
            e.avoidTimer = avoidTimer
          }

          // If blocked by tree/rock/building/river, probe tangent detour angles and commit a side
          if (!e.flying && moveDist > 0.01 && chosen.moved < moveDist * 0.48) {
            const probeAngles = [
              prefSide * 1.15,
              -prefSide * 1.15,
              prefSide * 1.85,
              -prefSide * 1.85,
            ]
            let best = chosen
            let bestSide: 1 | -1 = prefSide
            for (let pi = 0; pi < probeAngles.length; pi++) {
              const cand = trySteer(probeAngles[pi])
              if (cand.moved > best.moved + 0.004) {
                best = cand
                bestSide = probeAngles[pi] >= 0 ? 1 : -1
              }
            }
            if (best.moved > chosen.moved + 0.002) {
              chosen = best
              e.avoidSide = bestSide
              e.avoidTimer = 0.65
            }
          }

          e.x = chosen.x
          e.z = chosen.z
          e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)

          // Track stuck state so mobs never moonwalk endlessly into an obstacle
          if (!e.flying && moveDist > 0.01 && chosen.moved < moveDist * 0.25) {
            e.stuckTimer = (e.stuckTimer ?? 0) + dt
            if (e.aiState === 'patrol' && e.stuckTimer > 0.4) {
              e.think = 0
              e.stuckTimer = 0
              e.avoidSide = prefSide === 1 ? -1 : 1
            } else if (e.aiState === 'chase' && e.stuckTimer > 0.65) {
              e.avoidSide = prefSide === 1 ? -1 : 1
              e.avoidTimer = 0.9
              e.stuckTimer = 0
            } else if (e.aiState === 'return' && e.stuckTimer > 2.0) {
              // Failsafe: snap back to clear home position if leashed behind a river/cliff
              this.enemyPosScratch.set(e.homeX, 0, e.homeZ)
              resolveCollisions(this.enemyPosScratch, e.r, this.river, this.worldObstacles, collisionOpts)
              e.x = this.enemyPosScratch.x
              e.z = this.enemyPosScratch.z
              e.mesh.position.set(e.x, getWalkableHeight(e.x, e.z) + 0.05, e.z)
              e.stuckTimer = 0
              e.avoidTimer = 0
            }
          } else {
            e.stuckTimer = 0
          }

          const actualDx = e.x - prevX
          const actualDz = e.z - prevZ
          if (faceTarget) {
            if (chosen.moved > 0.01) {
              e.mesh.rotation.y = Math.atan2(actualDx, actualDz)
            } else if (md > 0.05) {
              e.mesh.rotation.y = Math.atan2(mx, mz)
            }
          }
          if (eAnim && !eAnim.locked()) {
            if (chosen.moved > 0.004) {
              eAnim.play(run || e.speed * spdMul > 4.4 ? 'sprint' : 'walk', {
                speed: run ? 1.15 : 0.92,
              })
            } else {
              eAnim.play('idle')
            }
          }
        }

        // Safe zone immediately cancels combat & sends enemy home
        if (inSafe || this.state.dying) {
          if (e.aiState === 'windup') this.clearEnemyPendingAttack(e)
          if (e.aiState !== 'patrol' && homeDist > 1.4) e.aiState = 'return'
          else if (homeDist <= 1.4) e.aiState = 'patrol'
        }

        // 1) WINDUP: committed to attack — stands ground so player can dodge!
        if (e.aiState === 'windup' && e.pendingAtk) {
          const pa = e.pendingAtk
          pa.timer -= dt
          // Ranged caster slightly tracks during first half of windup, then locks aim
          if (pa.kind === 'ranged' && pa.timer > pa.maxTimer * 0.45 && dist > 0.1) {
            pa.dirX = dx / dist
            pa.dirZ = dz / dist
            e.mesh.rotation.y = Math.atan2(dx, dz)
          }
          if (pa.telegraph) {
            const mat = (pa.telegraph as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
            if (mat) {
              const pct = 1 - Math.max(0, pa.timer) / Math.max(0.01, pa.maxTimer)
              mat.opacity = 0.22 + pct * 0.48
            }
          }

          if (pa.timer <= 0) {
            if (pa.kind === 'melee') {
              // Check if player is STILL in strike range & front arc when swing lands
              const curDx = pPos.x - e.x
              const curDz = pPos.z - e.z
              const curDist = Math.hypot(curDx, curDz)
              const inReach = curDist <= pa.range + PLAYER_RADIUS
              const dot = curDist > 0.01 ? (curDx * pa.dirX + curDz * pa.dirZ) / curDist : 1
              const inArc = curDist <= e.r + 0.85 || dot >= 0.15

              if (e.type === 'wyvern') {
                const mouth = this.getWyvernMouthWorld(e)
                this.spawnFireStream(mouth.x, mouth.y, mouth.z, pa.dirX, pa.dirZ, 10, 11)
              }

              if (inReach && inArc && !inSafe) {
                if (this.state.invuln > 0) {
                  this.triggerPerfectDodge('⚡ หลบได้!')
                } else {
                  this.damagePlayer(pa.dmg)
                }
              }
            } else if (pa.kind === 'ranged') {
              this.spawnEnemyProjectile(e, pa.dirX, pa.dirZ, 14.5, pa.dmg, 0x22d3ee, 0.42)
            }
            // AoE attacks (slam/breath/meteor/gust) resolve in aoeWarnings
            this.clearEnemyPendingAttack(e)
            e.aiState = 'recover'
            e.recoverTimer = e.type === 'wyvern' ? 0.35 * cdMul : e.role === 'bruiser' ? 0.34 : 0.2
          }
          continue
        }

        // 2) RECOVER: brief post-attack pause (punish window)
        if (e.aiState === 'recover') {
          e.recoverTimer -= dt
          if (eAnim && !eAnim.locked()) eAnim.play('idle')
          if (e.recoverTimer <= 0) {
            e.aiState = dist <= e.range ? 'attack' : 'chase'
          }
          continue
        }

        // 3) State Transitions
        if (!inSafe && !this.state.dying) {
          if (e.aiState === 'chase' || e.aiState === 'attack') {
            if (dist > e.vision * 1.55 || homeDist > e.leash) {
              e.aiState = 'return'
            } else if (dist <= e.range) {
              e.aiState = 'attack'
            } else {
              e.aiState = 'chase'
            }
          } else if (e.aiState === 'return') {
            if (homeDist < 1.35) {
              e.aiState = 'patrol'
              e.think = 0.25
            } else if (dist < e.vision * 0.7 && homeDist < e.leash * 0.75) {
              e.aiState = 'chase'
            }
          } else if (dist < e.vision) {
            e.aiState = dist <= e.range ? 'attack' : 'chase'
            this.alertNearbyAllies(e, 8.5)
          }
        }

        // 4) Special Abilities (Boss, Bruisers, Casters) while in combat
        if ((e.aiState === 'chase' || e.aiState === 'attack') && e.specialCd <= 0 && !inSafe) {
          if (e.type === 'wyvern' && dist < e.vision) {
            if (dist <= 5.8 && Math.random() < 0.45) {
              e.specialCd = 5.4 * cdMul
              this.startWyvernWingGust(e)
              continue
            } else if (dist >= 4.2 && dist <= 16.5 && Math.random() < 0.58) {
              e.specialCd = 5.0 * cdMul
              this.startWyvernFireBreath(e)
              continue
            } else {
              e.specialCd = 5.6 * cdMul
              this.startWyvernMeteorBarrage(e)
              continue
            }
          } else if (e.type === 'chieftain' && dist <= 4.4) {
            const wind = 0.92
            e.specialCd = 6.2
            e.atkCd = Math.max(e.atkCd, 0.9)
            e.mesh.rotation.y = Math.atan2(dx, dz)
            if (eAnim) eAnim.play('melee_axe', { force: true, loop: false, lock: wind + 0.15 })
            this.audio.play('swing')
            this.spawnGroundRingAoe({
              x: e.x + (dx / (dist || 1)) * 1.1,
              z: e.z + (dz / (dist || 1)) * 1.1,
              r: 3.6,
              timer: wind,
              dmg: Math.round(e.dmg * 1.55),
              color: 0xf59e0b,
              fxColor: 0xf97316,
              hitLabel: '🪓 ทุบพื้น!',
              sourceId: e.id,
            })
            e.aiState = 'windup'
            e.pendingAtk = {
              kind: 'slam',
              timer: wind,
              maxTimer: wind,
              dirX: dx / (dist || 1),
              dirZ: dz / (dist || 1),
              range: 3.6,
              dmg: Math.round(e.dmg * 1.55),
            }
            continue
          } else if (e.type === 'stone_golem' && dist <= 5.0) {
            const wind = 1.08
            e.specialCd = 6.6
            e.atkCd = Math.max(e.atkCd, 1.0)
            e.mesh.rotation.y = Math.atan2(dx, dz)
            if (eAnim) eAnim.play('melee_axe', { force: true, loop: false, lock: wind + 0.15 })
            this.audio.play('boss')
            this.spawnGroundRingAoe({
              x: e.x,
              z: e.z,
              r: 4.6,
              timer: wind,
              dmg: Math.round(e.dmg * 1.5),
              color: 0xef4444,
              fxColor: 0x94a3b8,
              knockback: 12,
              hitLabel: '💥 แผ่นดินไหว!',
              sourceId: e.id,
            })
            e.aiState = 'windup'
            e.pendingAtk = {
              kind: 'slam',
              timer: wind,
              maxTimer: wind,
              dirX: dx / (dist || 1),
              dirZ: dz / (dist || 1),
              range: 4.6,
              dmg: Math.round(e.dmg * 1.5),
            }
            continue
          } else if (e.type === 'moss_golem' && dist <= 4.0) {
            const wind = 0.95
            e.specialCd = 6.8
            e.atkCd = Math.max(e.atkCd, 0.9)
            e.mesh.rotation.y = Math.atan2(dx, dz)
            if (eAnim) eAnim.play('shoot_magic', { force: true, loop: false, lock: wind })
            this.spawnGroundRingAoe({
              x: e.x,
              z: e.z,
              r: 3.8,
              timer: wind,
              dmg: Math.round(e.dmg * 1.35),
              color: 0x22d3ee,
              fxColor: 0x22d3ee,
              knockback: 10,
              hitLabel: '🔮 คลื่นรูน!',
              sourceId: e.id,
            })
            e.aiState = 'windup'
            e.pendingAtk = {
              kind: 'slam',
              timer: wind,
              maxTimer: wind,
              dirX: dx / (dist || 1),
              dirZ: dz / (dist || 1),
              range: 3.8,
              dmg: Math.round(e.dmg * 1.35),
            }
            continue
          }
        }

        // 5) Movement & Basic Attack Execution
        if (e.aiState === 'chase') {
          moveToward(pPos.x, pPos.z, e.type === 'wyvern' && e.phase === 2 ? 1.15 : 1.0, true)
        } else if (e.aiState === 'attack') {
          e.mesh.rotation.y = Math.atan2(dx, dz)

          if (e.role === 'caster') {
            // Ranged caster: backs away if player is too close, fires Rune Bolts at range
            if (dist < e.preferredRange - 2.6 && dist > 2.8) {
              const awayX = e.x - (dx / (dist || 1)) * 3
              const awayZ = e.z - (dz / (dist || 1)) * 3
              moveToward(awayX, awayZ, 0.65, false, false)
              e.mesh.rotation.y = Math.atan2(dx, dz)
            }
            if (e.atkCd <= 0) {
              const dirX = dx / (dist || 1)
              const dirZ = dz / (dist || 1)
              if (dist <= 2.75) {
                // Close-range staff slap
                e.atkCd = 1.25
                if (eAnim) eAnim.play('melee', { force: true, loop: false, lock: 0.45 })
                e.aiState = 'windup'
                e.pendingAtk = {
                  kind: 'melee',
                  timer: 0.36,
                  maxTimer: 0.36,
                  dirX,
                  dirZ,
                  range: 2.6,
                  dmg: Math.round(e.dmg * 0.85),
                }
              } else {
                // Ranged Rune Bolt
                e.atkCd = e.atkInterval
                if (eAnim) eAnim.play('shoot_magic', { force: true, loop: false, lock: e.windup + 0.15 })
                this.spawnParticles(e.x + dirX * 1.0, 1.6, e.z + dirZ * 1.0, 0x22d3ee, 5)
                e.aiState = 'windup'
                e.pendingAtk = {
                  kind: 'ranged',
                  timer: e.windup,
                  maxTimer: e.windup,
                  dirX,
                  dirZ,
                  range: e.range,
                  dmg: e.dmg,
                }
              }
            } else if (eAnim && !eAnim.locked() && dist >= e.preferredRange - 2.6) {
              eAnim.play('idle')
            }
          } else {
            // Melee enemies & Boss bite
            const strikeReach = e.range
            if (dist > strikeReach * 0.92) {
              moveToward(pPos.x, pPos.z, 0.85, false)
            } else if (e.atkCd <= 0) {
              const dirX = dx / (dist || 1)
              const dirZ = dz / (dist || 1)
              const wind = e.windup * cdMul
              e.atkCd = e.atkInterval * cdMul
              if (eAnim) {
                const animName =
                  e.type === 'chieftain' || e.type === 'stone_golem' ? 'melee_axe' : 'melee'
                eAnim.play(animName, { force: true, loop: false, lock: wind + 0.2 })
              }
              const showTelegraph = e.type !== 'goblin'
              const telegraph = showTelegraph
                ? this.spawnEnemyMeleeTelegraph(
                    e,
                    strikeReach + 0.35,
                    e.type === 'wyvern' ? Math.PI * 0.72 : Math.PI * 0.65,
                    e.type === 'wyvern' ? 0xf97316 : 0xef4444,
                  )
                : null
              e.aiState = 'windup'
              e.pendingAtk = {
                kind: 'melee',
                timer: wind,
                maxTimer: wind,
                dirX,
                dirZ,
                range: strikeReach + 0.35,
                dmg: e.dmg,
                telegraph,
              }
            } else if (eAnim && !eAnim.locked()) {
              eAnim.play('idle')
            }
          }
        } else if (e.aiState === 'return') {
          moveToward(e.homeX, e.homeZ, 0.82, false)
          // Regenerate HP while returning home so leashed monsters reset cleanly
          if (e.hp < e.maxHp) {
            e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.14 * dt)
            const bar = e.mesh.getObjectByName('hpFill')
            if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)
            if (e.role === 'boss') {
      this.state.bossActive = e
      this.emit()
    }
          }
        } else {
          // Patrol: wander near home, pick a collision-free point so mobs don't walk into trees/rocks
          e.think -= dt
          if (e.think <= 0) {
            const ang = Math.random() * Math.PI * 2
            const rad = e.patrolR * (0.35 + Math.random() * 0.65)
            this.enemyPosScratch.set(e.homeX + Math.cos(ang) * rad, 0, e.homeZ + Math.sin(ang) * rad)
            resolveCollisions(this.enemyPosScratch, e.r + 0.25, this.river, this.worldObstacles, collisionOpts)
            e.patrolTx = this.enemyPosScratch.x
            e.patrolTz = this.enemyPosScratch.z
            e.think = 1.6 + Math.random() * 2.8
          }
          const pd = Math.hypot(e.patrolTx - e.x, e.patrolTz - e.z)
          if (pd > 0.45) {
            moveToward(e.patrolTx, e.patrolTz, 0.42, false)
          } else if (eAnim && !eAnim.locked()) {
            eAnim.play('idle')
            e.mesh.rotation.y += dt * 0.55
          }
        }
      }

      // Pairwise enemy-to-enemy soft separation + player-enemy body separation + HP bar billboard
      for (let i = 0; i < this.enemies.length; i++) {
        const a = this.enemies[i]
        if (a.dead) continue
        // Distance + combat culling on enemy HP bar so distant enemies NEVER clutter the screen
        const barGroup = a.mesh.getObjectByName('hpBarGroup')
        if (barGroup) {
          const distToP = Math.hypot(
            this.playerGroup.position.x - a.x,
            this.playerGroup.position.z - a.z,
          )
          const maxBarDist = a.role === 'boss' ? 32 : 24
          const showBar =
            distToP <= maxBarDist && (a.hp < a.maxHp || distToP <= 15 || a.role === 'boss')
          barGroup.visible = showBar
          if (showBar) {
            barGroup.quaternion.copy(a.mesh.quaternion).invert().multiply(this.camera.quaternion)
          }
        }

        if (!a.flying) {
          for (let j = i + 1; j < this.enemies.length; j++) {
            const b = this.enemies[j]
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

    // Character animation mixers always tick
    this.playerAnim?.tick(dt)
    this.playerMixer?.update(dt)
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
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
      const d = Math.hypot(l.pos.x - px, l.pos.z - pz)
      if (d <= l.radius && d < nearestInteractD) {
        nearestInteract = l
        nearestInteractD = d
      }
    }

    for (const l of this.worldLabels) {
      if (!l.el) continue
      const d = Math.hypot(l.pos.x - px, l.pos.z - pz)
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

    if (this.state.started && this.domRefs.minimapCanvas) {
      drawMinimap(this.domRefs.minimapCanvas, {
        river: this.river,
        resourceNodes: this.resourceNodes,
        enemies: this.enemies,
        questIndex: this.state.questIndex,
        activeEvent: this.state.activeEvent,
        playerX: this.playerGroup.position.x,
        playerZ: this.playerGroup.position.z,
        playerYaw: this.playerGroup.rotation.y,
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
    this.canvas.removeEventListener('touchstart', this.onCanvasTouchStart)
    this.canvas.removeEventListener('touchmove', this.onCanvasTouchMove)
    this.canvas.removeEventListener('touchend', this.onCanvasTouchEnd)

    for (const d of this.worldDrops) this.disposeObject3D(d.mesh)
    this.worldDrops.length = 0
    this.enemyFlashTimers.clear()
    for (const l of this.worldLabels) l.el?.remove()
    this.worldLabels.length = 0

    this.groundDecalTex?.dispose()
    this.waterMat.dispose()
    this.trunkMat.dispose()
    this.textures.dispose()
    this.audio.dispose()
    this.renderer.dispose()
    this.listeners.clear()
  }
}
