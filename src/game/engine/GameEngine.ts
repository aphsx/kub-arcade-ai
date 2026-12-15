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
import { FRONTIER_ENEMY_SPAWNS, HUB_SPAWN, getZoneAt, ZONES } from '@/game/data/zones'
import { applyEquipmentToCharacter } from '@/game/rendering/equipmentVisuals'
import { drawMinimap, drawWorldMapCanvas } from '@/game/rendering/mapRenderer'
import {
  buildEmeraldMeadow,
  buildIroncragMines,
  buildSunhavenCitadel,
  buildTerrain,
  buildWhisperingRuins,
  buildWyvernSanctum,
  type WorldBuilderContext,
} from '@/game/rendering/world/biomes'
import { createSeededNoise, SCATTER_SEED } from '@/game/rendering/world/noise'
import { createWaterMaterial, generateRiverPoints } from '@/game/rendering/world/river'
import { growWilds } from '@/game/rendering/world/wilds'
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
  getPlayerAtk,
  getPlayerCrit,
  getPlayerDef,
  getPlayerMaxHp,
  getPlayerSpeed,
} from '@/game/systems/stats'
import { addItemToGrid, autoPackGrid, canPlace, findFreeSpot } from '@/game/systems/tetris'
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
  ResourceKind,
  ResourceNode,
  RiverPoint,
  StatKey,
  TreasureChest,
  WeaponModelKey,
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
const SHOOT_HIT_DOT = 0.15
const MOVE_WALK_MULT = 0.48
const MOVE_RUN_MULT = 1.05
const MOVE_DASH_MULT = 2.4
/** World units/sec where walk/run clips look correct at timeScale 1 */
const WALK_CYCLE_SPD = 6.2
const RUN_CYCLE_SPD = 12.8

type SnapshotListener = (snapshot: GameUISnapshot) => void

export class GameEngine {
  public readonly state: GameState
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
  private activeModal: ModalId = null
  private assetsReady = false
  private assetStatusText = 'Loading world assets…'
  private feed: FeedEntry[] = []
  private lastZoneId = -1
  private lastEventSec = -1
  private lastHealHudTick = 0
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
      xp: this.state.xp,
      xpNext: this.state.xpNext,
      statPts: this.state.statPts,
      stats: { ...this.state.stats },
      computedStats: computePlayerStats(this.state),
      hp: this.state.hp,
      maxHp: this.state.maxHp,
      gold: this.state.gold,
      walletAddress: this.state.walletAddress,
      autoFire: this.state.autoFire,
      soundEnabled: this.state.soundEnabled,
      mats: { ...this.state.mats },
      equipment: { ...this.state.equipment },
      equipped: { ...this.state.equipped },
      gridItems: this.state.gridItems.map((it) => ({ ...it })),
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
      worldObstacles: this.worldObstacles,
      animatedProps: this.animatedProps,
      cloneAsset: this.assets.cloneAsset,
      addObstacle: (x, z, r) => this.worldObstacles.push({ x, z, r }),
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
    this.groundDecalTex = growWilds(
      builderCtx,
      this.renderer,
      this.resourceNodes,
      this.treasureChests,
    )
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
  }): void {
    const kind = opts.kind
    const radius = opts.radius ?? (kind === 'interact' ? 4.5 : 0)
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
      if (l.kind !== 'interact' || !l.onInteract) continue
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
  ): EnemyEntity {
    const e = createEnemyEntity(this.scene, this.assets, type, x, z, homeX, homeZ)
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

  private persistWalletProfile(): void {
    const addr = this.state.walletAddress
    if (!addr || !this.state.started) return
    this.lastProfileSaveAt = Date.now()
    const equipmentCopy = {} as EquipmentState
    for (const [slot, item] of Object.entries(this.state.equipment) as Array<
      [keyof EquipmentState, ItemInstance | null]
    >) {
      equipmentCopy[slot] = item ? { ...item } : null
    }
    writeWalletSave(addr, {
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
      questIndex: this.state.questIndex,
      questCounts: { ...this.state.questCounts },
      marketHistory: this.state.marketHistory.slice(0, 60).map((h) => ({ ...h })),
      updatedAt: this.lastProfileSaveAt,
    })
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

  public openModal(modal: ModalId): void {
    this.activeModal = modal
    this.state.paused = modal !== null
    this.mouseDown = false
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

  public teleportToZone(zoneId: number): void {
    const z = ZONES[zoneId]
    if (!z) return
    this.playerGroup.position.set(z.spawn.x, 0, z.spawn.z)
    this.snapCamFollow()
    this.spawnParticles(z.spawn.x, 1.2, z.spawn.z, 0x38bdf8, 12)
    this.audio.play('dash')
    this.pushFeed(`⚡ วาร์ปสู่ ${z.th}`, 'text-amber-200')
    this.emit()
  }

  public teleportToActiveEvent(): void {
    if (this.state.activeEvent) {
      this.teleportToZone(this.state.activeEvent.zoneId)
    }
  }

  public triggerDash(): void {
    if (this.state.dashCd > 0 || this.state.paused || !this.state.started || this.state.dying) {
      return
    }
    this.state.dashCd = this.state.dashMaxCd
    this.state.dashTime = 0.18
    this.state.invuln = 0.35
    this.setPlayerAnim('dash', { force: true, loop: false, lock: 0.28 })
    this.audio.play('dash')
    this.spawnParticles(this.playerGroup.position.x, 0.8, this.playerGroup.position.z, 0xfef08a, 8)
  }

  public allocateStat(key: StatKey): void {
    if (this.state.statPts <= 0) return
    this.state.statPts -= 1
    this.state.stats[key] += 1
    this.audio.play('loot')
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
    this.emit()
  }

  public enhanceWeapon(): void {
    const w = this.state.equipped
    if (w.plus >= 5) return
    const enhIron = 2 + w.plus
    const enhGold = 40 + w.plus * 30
    if (this.state.mats.iron < enhIron || this.state.gold < enhGold) {
      this.pushFeed(`วัตถุดิบไม่พอ: ต้องใช้ Iron ${enhIron} และ Gold ${enhGold} G`, 'text-[#e5989b]')
      return
    }
    this.state.mats.iron -= enhIron
    this.state.gold -= enhGold
    w.plus += 1
    this.refreshPlayerAppearance()
    this.advanceQuest('enhances', 1)
    this.audio.play('forge')
    this.pushFeed(
      `ตีบวก ${w.name} เป็น +${w.plus} สำเร็จ (ATK ${getPlayerAtk(this.state)})`,
      'text-[#f3d48c] font-semibold',
    )
    this.emit()
  }

  public craftRecipe(recipeId: string): void {
    const r = FORGE_RECIPES.find((x) => x.id === recipeId)
    if (!r) return
    const { gold, mats } = this.state
    if (
      gold < r.cost.gold ||
      mats.wood < r.cost.wood ||
      mats.iron < r.cost.iron ||
      mats.rune < r.cost.rune ||
      mats.mythril < r.cost.mythril ||
      mats.core < r.cost.core
    ) {
      return
    }
    this.state.gold -= r.cost.gold
    this.state.mats.wood -= r.cost.wood
    this.state.mats.iron -= r.cost.iron
    this.state.mats.rune -= r.cost.rune
    this.state.mats.mythril -= r.cost.mythril
    this.state.mats.core -= r.cost.core
    this.audio.play('forge')

    if (r.type === 'seal') {
      this.state.mats.seal += 1
      this.pushFeed(
        'คราฟต์ Boss Summoning Seal สำเร็จ — นำไปใช้ที่แท่นบูชาทางเหนือ',
        'text-[#fca5a5]',
      )
    } else {
      const bonusAtk = Math.random() < 0.15 + this.state.stats.luk * 0.04 ? 5 : 0
      const tplMap: Record<string, string> = {
        craft_elven_bow: 'wpn_elven_bow',
        craft_mythril_bow: 'wpn_mythril_bow',
        craft_dragon_bow: 'wpn_dragon_bow',
      }
      const tplId = tplMap[r.id]
      const item = tplId
        ? createItemInstance(tplId, {
            name: bonusAtk ? `${r.name} [Fine]` : r.name,
            baseAtk: (r.baseAtk || 38) + bonusAtk,
            baseCrit: r.baseCrit || 0.15,
            tradable: r.tradable,
            origin: r.tradable ? 'craft' : 'soulbound',
            visualColor: r.bowColor || 0x10b981,
            bowColor: r.bowColor || 0x10b981,
            multishot: r.multishot || 1,
          })
        : null
      if (item) {
        applyIconUrlToItem(item)
        const res = this.addItemToPlayerPack(item)
        if (res.ok) {
          this.persistWalletProfile()
          this.pushFeed(
            `หลอมสำเร็จ: ${item.name} (ATK ${item.baseAtk}) — สวมใส่หรือขายตลาด KUB [B] ได้เลย`,
            'text-[#7ee2b4] font-semibold',
          )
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
    if (item.qty > 1) item.qty -= 1
    else this.state.gridItems.splice(idx, 1)
    this.audio.play('levelup')
    this.pushFeed(`ดื่ม ${item.name} ฟื้นฟู +${heal} HP`, 'text-[#7ee2b4]')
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
    const idx = this.state.gridItems.findIndex((x) => x.uid === itemUid)
    if (idx < 0) return
    const [removed] = this.state.gridItems.splice(idx, 1)
    const goldGain = npcSalvageGold(removed.rarity, removed.plus, removed.qty)
    this.state.gold += goldGain
    this.audio.play('coin')
    this.pushFeed(
      `ย่อย ${removed.name} ให้ NPC รับ +${goldGain} Gold (ไม่เกี่ยวกับ KUB)`,
      'text-[#f3d48c]',
    )
    this.emit()
  }

  public openMarketForItem(itemUid: string): void {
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
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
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

  private startWyvernFireBreath(e: EnemyEntity): void {
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    if (eAnim) eAnim.play('breath', { force: true, loop: false, lock: 1.05 })
    this.audio.play('boss')

    const px = this.playerGroup.position.x
    const pz = this.playerGroup.position.z
    const dx = px - e.x
    const dz = pz - e.z
    const len = Math.hypot(dx, dz) || 1
    const dirX = dx / len
    const dirZ = dz / len
    const breathLen = Math.min(18, Math.max(10, len + 2))
    const midX = e.x + dirX * (breathLen * 0.55)
    const midZ = e.z + dirZ * (breathLen * 0.55)

    // Tip near mouth, wide end toward player
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.8, breathLen, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.3,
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
    cone.position.set(e.x + dirX * (breathLen * 0.5), 1.5, e.z + dirZ * (breathLen * 0.5))
    this.scene.add(cone)

    const mouth = this.getWyvernMouthWorld(e)
    this.spawnFireStream(mouth.x, mouth.y, mouth.z, dirX, dirZ, 14, 16)

    this.aoeWarnings.push({
      x: midX,
      z: midZ,
      r: 4.2,
      timer: 1.05,
      maxTimer: 1.05,
      dmg: 38,
      mesh: cone,
      kind: 'breath',
      fromX: e.x,
      fromZ: e.z,
      fromY: mouth.y,
      dirX,
      dirZ,
      length: breathLen,
      emitAcc: 0,
    })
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
    const v = new THREE.Vector3(worldX, worldY, worldZ).project(this.camera)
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
      const edgeDist = d - e.r
      if (edgeDist > reach) continue
      // Always allow hits on enemies overlapping/hugging the player; otherwise require facing cone
      if (edgeDist > 0.45 && minDot > -1 && this.facingDotToward(e.x, e.z) < minDot) continue
      hits.push({ enemy: e, edgeDist })
    }
    hits.sort((a, b) => a.edgeDist - b.edgeDist)
    return hits.slice(0, maxTargets).map((h) => h.enemy)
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
    mesh.position.set(this.playerGroup.position.x, 1.12, this.playerGroup.position.z)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.y = yaw - Math.PI / 2
    mesh.rotation.x = -Math.PI / 2
    this.scene.add(mesh)
    this.slashArcs.push({ mesh, life: 0.14, maxLife: 0.14 })
  }

  private applyHitToEnemy(e: EnemyEntity, mul = 1): void {
    const isCrit = Math.random() < getPlayerCrit(this.state)
    const dmg = Math.round(
      getPlayerAtk(this.state) * mul * (isCrit ? 1.85 : 1) * (0.92 + Math.random() * 0.16),
    )
    e.hp -= dmg
    this.spawnParticles(e.x, 1.3, e.z, isCrit ? 0xfbbf24 : 0xef4444, isCrit ? 8 : 4)
    this.spawnFloatingText(
      e.x,
      2.3,
      e.z,
      isCrit ? `💥 ${dmg}!` : `${dmg}`,
      isCrit ? 'text-amber-300 text-sm' : 'text-white',
    )
    this.audio.play(isCrit ? 'crit' : 'hit')

    const bar = e.mesh.getObjectByName('hpFill')
    if (bar) bar.scale.x = Math.max(0.01, e.hp / e.maxHp)
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    if (eAnim && e.hp > 0) eAnim.play('hit', { force: true, loop: false, lock: 0.28 })
    if (e.hp <= 0) this.handleEnemyKill(e)
    else {
      // Hit pulls aggro even outside vision
      if (e.aiState === 'patrol' || e.aiState === 'return') e.aiState = 'chase'
      if (e.type === 'wyvern') this.emit()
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
      this.applyHitToEnemy(e, combat.dmgMul)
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
      proj.position.set(
        this.playerGroup.position.x + Math.sin(ang) * 0.9,
        1.35,
        this.playerGroup.position.z + Math.cos(ang) * 0.9,
      )
      this.scene.add(proj)
      const spd = pStyle.speed || 34
      this.projectiles.push({
        mesh: proj,
        vx: Math.sin(ang) * spd,
        vz: Math.cos(ang) * spd,
        life: Math.max(0.25, maxRange / spd),
        ax: Math.sin(ang),
        az: Math.cos(ang),
      })
      proj.userData.dmgMul = dmgMul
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
    this.state.xp += amount
    while (this.state.xp >= this.state.xpNext) {
      this.state.xp -= this.state.xpNext
      this.state.level += 1
      this.state.xpNext = Math.round(this.state.xpNext * 1.45)
      this.state.maxHp = getPlayerMaxHp(this.state)
      this.state.hp = this.state.maxHp
      this.state.statPts += 2
      this.audio.play('levelup')
      this.spawnParticles(
        this.playerGroup.position.x,
        1.5,
        this.playerGroup.position.z,
        0xfbbf24,
        16,
      )
      this.pushFeed(
        `🎉 LEVEL UP! ขึ้นเลเวล ${this.state.level} (+20 Max HP, +2 Stat Points)`,
        'text-amber-300 font-bold',
      )
    }
    this.emit()
  }

  private advanceQuest(key: keyof QuestCounts, amount = 1): void {
    this.state.questCounts[key] = (this.state.questCounts[key] || 0) + amount
    this.emit()
  }

  private tryDropLootFromEnemy(e: EnemyEntity): void {
    const pools: Record<EnemyType, string[]> = {
      goblin: ['cons_hp_potion', 'good_spice', 'acc_lucky_charm', 'cloak_traveler'],
      chieftain: ['wpn_knight_sword', 'off_iron_kite', 'good_silk', 'cons_elixir', 'body_emerald_mail'],
      moss_golem: ['wpn_arcane_staff', 'good_gem', 'cloak_crimson_royal', 'acc_ruby_ring'],
      stone_golem: ['wpn_berserker_axe', 'head_mythril_crown', 'off_aegis_shield', 'good_gem'],
      wyvern: [
        'wpn_dragon_bow',
        'wpn_sunforged_blade',
        'body_dragonscale',
        'head_wyvern_crest',
        'cloak_wyvern_wings',
        'acc_dragon_amulet',
      ],
    }
    const chance =
      e.type === 'wyvern'
        ? 1.0
        : e.type === 'chieftain'
          ? 0.55
          : e.type.includes('golem')
            ? 0.42
            : 0.25

    if (Math.random() < chance) {
      const pool = pools[e.type] || pools.goblin
      const tplId = pool[Math.floor(Math.random() * pool.length)]
      const inst = createItemInstance(tplId, { tradable: true, origin: 'farm' })
      if (!inst) return
      const res = this.addItemToPlayerPack(inst)
      if (res.ok) {
        this.persistWalletProfile()
        this.pushFeed(
          `🎒 ดรอปไอเทม: ${inst.icon || ''} ${inst.name} — สวมใส่หรือตั้งขาย KUB ที่ตลาด [B] ได้เลย!`,
          'text-[#7ee2b4] font-semibold',
        )
      }
    }
  }

  private handleEnemyKill(e: EnemyEntity): void {
    if (e.dead) return
    e.dead = true
    this.spawnParticles(e.x, 1.2, e.z, 0xef4444, 14)
    this.state.gold += e.gold
    this.gainXp(e.xp)
    this.spawnFloatingText(e.x, 2.2, e.z, `+${e.gold} G  +${e.xp} XP`, 'text-amber-300')
    const eAnim = e.mesh.userData.anim as AnimController | undefined
    if (eAnim) eAnim.play('death', { force: true, loop: false, lock: 1.0 })

    if (e.type === 'goblin' || e.type === 'chieftain') {
      this.advanceQuest('goblinKills', 1)
      const woodGain = e.type === 'chieftain' ? 2 : 1
      this.state.mats.wood += woodGain
      if (e.type === 'chieftain') {
        this.state.mats.iron += 1
        this.pushFeed(
          `⚔️ ปราบ Goblin Chieftain! ได้ +${woodGain} Wood, +1 Iron (🔒 Soulbound)`,
          'text-emerald-300',
        )
      }
    } else if (e.type === 'moss_golem') {
      this.state.mats.rune += 1
      this.advanceQuest('runesMined', 1)
      this.pushFeed('🔮 โกเล็มมอสดรอป Runestone +1 (🔒 Soulbound ใช้คราฟต์)', 'text-cyan-300')
    } else if (e.type === 'stone_golem') {
      this.state.mats.iron += 2
      if (Math.random() < 0.3) {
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
        '🔥 โค่น Elder Wyvern! รับ Dragonheart Core (MYTHIC) — คราฟต์หรือขายตลาด KUB [B] ได้เลย!',
        'text-amber-300 font-bold',
      )
    }

    this.tryDropLootFromEnemy(e)
    this.persistWalletProfile()
    e.despawnIn = 0.9

    if (e.type !== 'wyvern') {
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
    this.spawnEnemy('wyvern', -14, -49, -14, -45)
    this.audio.play('boss')
    this.pushFeed(
      '🐉 WORLD BOSS: ELDER WYVERN ปรากฏตัว! หลบวงไฟด้วย SPACE!',
      'text-rose-300 font-bold',
    )
    this.emit()
  }

  private triggerMythrilMeteorEvent(): void {
    if (this.state.activeEvent) return
    const spots = [
      { zoneId: 1, name: 'ป่ามรกตตะวันออก', x: 34, z: 28 },
      { zoneId: 2, name: 'โบราณสถานตะวันตก', x: -32, z: 26 },
      { zoneId: 3, name: 'เหมือง Ironcrag', x: 32, z: -28 },
    ]
    const spot = spots[Math.floor(Math.random() * spots.length)]

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 2.4, 48, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      }),
    )
    beam.position.set(spot.x, 24, spot.z)
    this.scene.add(beam)

    const nodes = [
      this.spawnResourceNode('mythril', spot.x - 2.2, spot.z + 1.5, true),
      this.spawnResourceNode('mythril', spot.x + 2.2, spot.z - 1.2, true),
    ]
    const chest = this.spawnTreasureChest(spot.x, spot.z, 110, true)
    this.spawnEnemy('chieftain', spot.x + 3.5, spot.z + 3, spot.x, spot.z)

    this.state.activeEvent = { ...spot, timeLeft: 45, beamMesh: beam, nodes, chest }
    this.lastEventSec = 45
    this.pushFeed(
      `☄️ World Event: อุกกาบาต Mythril ตกที่${spot.name}! รีบไปขุดแร่ ⛓️ Tradable!`,
      'text-sky-300',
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
    this.state.eventTimer = 50
    this.lastEventSec = -1
    this.emit()
  }

  private damagePlayer(amount: number): void {
    if (this.state.invuln > 0 || this.state.dying) return
    const def = getPlayerDef(this.state)
    const finalDmg = Math.max(1, Math.round(amount - def * 0.45))
    this.state.hp = Math.max(0, this.state.hp - finalDmg)
    this.state.invuln = 0.25
    this.audio.play('hurt')
    this.setPlayerAnim('hit', { force: true, loop: false, lock: 0.28 })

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
      `-${finalDmg}`,
      'text-rose-400',
    )

    if (this.state.hp <= 0) {
      this.state.dying = true
      this.setPlayerAnim('death', { force: true, loop: false, lock: 1.35 })
      this.pushFeed(
        '💀 พ่ายแพ้! ฟื้นคืนชีพที่ประตูเมือง Sunhaven (ไอเทมไม่หาย)',
        'text-rose-300 font-bold',
      )
      this.scheduleTimeout(() => {
        this.state.hp = this.state.maxHp
        this.state.dying = false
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
    } else if (k === 'e') {
      if (!this.activeModal) this.tryInteractNearestPoi()
    } else if (k === 'c') {
      this.openModal(this.activeModal === 'forge' ? null : 'forge')
    } else if (k === 'i') {
      this.openModal(this.activeModal === 'inventory' ? null : 'inventory')
    } else if (k === 'b') {
      this.openModal(this.activeModal === 'market' ? null : 'market')
    } else if (k === 'q') {
      this.openModal(this.activeModal === 'atlas' ? null : 'atlas')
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
  }

  private readonly onMouseDown = (e: MouseEvent): void => {
    if (e.button !== 0) return
    if (e.target === this.canvas) {
      this.audio.init()
      this.mouseDown = true
    }
  }

  private readonly onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDown = false
  }

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.state.paused) return
    this.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, this.camZoom + e.deltaY * 0.012))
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
  }

  // =========================================================================
  // MAIN 60FPS LOOP
  // =========================================================================

  private readonly animate = (now: number): void => {
    if (this.disposed) return
    this.rafId = window.requestAnimationFrame(this.animate)

    const dt = Math.min(0.05, (now - this.lastTime) / 1000)
    this.lastTime = now
    const tSec = now * 0.001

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
      let mx = 0
      let mz = 0
      if (this.keys['w'] || this.keys['arrowup']) mz -= 1
      if (this.keys['s'] || this.keys['arrowdown']) mz += 1
      if (this.keys['a'] || this.keys['arrowleft']) mx -= 1
      if (this.keys['d'] || this.keys['arrowright']) mx += 1

      if (this.state.dashCd > 0) this.state.dashCd = Math.max(0, this.state.dashCd - dt)
      if (this.state.dashTime > 0) this.state.dashTime = Math.max(0, this.state.dashTime - dt)
      if (this.state.invuln > 0) this.state.invuln = Math.max(0, this.state.invuln - dt)
      if (this.domRefs.dashFillEl) {
        this.domRefs.dashFillEl.style.height = `${(1 - this.state.dashCd / this.state.dashMaxCd) * 100}%`
      }

      const attacking = !this.state.dying && (!!this.keys['f'] || this.mouseDown)

      if (!this.state.dying && (mx !== 0 || mz !== 0)) {
        const len = Math.hypot(mx, mz)
        const sprinting = !!this.keys['shift']
        const dashing = this.state.dashTime > 0
        const gaitMult = dashing ? MOVE_DASH_MULT : sprinting ? MOVE_RUN_MULT : MOVE_WALK_MULT
        const spd = getPlayerSpeed(this.state) * gaitMult
        this.playerGroup.position.x += (mx / len) * spd * dt
        this.playerGroup.position.z += (mz / len) * spd * dt
        resolveCollisions(this.playerGroup.position, 0.65, this.river, this.worldObstacles)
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

      // Aim point for shots; face move dir while walking so anim matches travel
      this.raycaster.setFromCamera(this.mouseNDC, this.camera)
      this.raycaster.ray.intersectPlane(this.groundPlane, this.aimPoint)
      if (!this.state.dying && (mx !== 0 || mz !== 0) && !attacking) {
        this.playerGroup.rotation.y = Math.atan2(mx, mz)
      } else {
        const adx = this.aimPoint.x - this.playerGroup.position.x
        const adz = this.aimPoint.z - this.playerGroup.position.z
        if (adx * adx + adz * adz > 0.04) {
          this.playerGroup.rotation.y = Math.atan2(adx, adz)
        }
      }

      // Zone detection & Safe Zone healing
      const curZone = getZoneAt(this.playerGroup.position.x, this.playerGroup.position.z)
      if (curZone.id !== this.lastZoneId) {
        this.lastZoneId = curZone.id
        this.emit()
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
      }

      // Attacking — hold F or left mouse
      this.state.fireCd = Math.max(0, this.state.fireCd - dt)
      const wantsFire = attacking && curZone.id !== 0
      if (wantsFire && this.state.fireCd <= 0) {
        const combat = this.getWeaponCombatProfile()
        this.fireArrow(combat)
        const baseCd = Math.max(0.18, 0.36 - (this.state.stats.agi - 1) * 0.015)
        this.state.fireCd = Math.max(0.14, baseCd * combat.cdMult)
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
            this.state.gold += c.gold
            this.gainXp(25)
            this.audio.play('coin')
            this.spawnParticles(c.x, 1.0, c.z, 0xfbbf24, 14)
            this.spawnFloatingText(c.x, 2.0, c.z, `+${c.gold} G!`, 'text-amber-300')
            this.pushFeed(`🎁 เปิดหีบสมบัติได้ +${c.gold} Gold!`, 'text-amber-300')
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

      // Projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        p.mesh.position.x += p.vx * dt
        p.mesh.position.z += p.vz * dt
        p.life -= dt
        let hit = false

        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j]
          if (e.dead) continue
          const d = Math.hypot(p.mesh.position.x - e.x, p.mesh.position.z - e.z)
          if (d >= e.r + 0.55) continue
          const tox = e.x - this.playerGroup.position.x
          const toz = e.z - this.playerGroup.position.z
          const len = Math.hypot(tox, toz) || 1
          if ((p.ax * tox + p.az * toz) / len < SHOOT_HIT_DOT) continue
          this.applyHitToEnemy(e, (p.mesh.userData.dmgMul as number | undefined) || 1)
          hit = true
          break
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

        if (hit || p.life <= 0) {
          this.scene.remove(p.mesh)
          this.projectiles.splice(i, 1)
        }
      }

      // Enemy AI — vision / chase / leash return / idle patrol
      for (const e of this.enemies) {
        if (e.dead) continue
        const dx = this.playerGroup.position.x - e.x
        const dz = this.playerGroup.position.z - e.z
        const dist = Math.hypot(dx, dz)
        const homeDist = Math.hypot(e.x - e.homeX, e.z - e.homeZ)
        const eAnim = e.mesh.userData.anim as AnimController | undefined
        const inSafe = curZone.id === 0

        if (e.type === 'wyvern') {
          e.specialCd -= dt
          // Fire breath while chasing / attacking at mid range
          if (
            e.specialCd <= 0 &&
            (e.aiState === 'chase' || e.aiState === 'attack') &&
            dist < e.vision &&
            dist > 3.5
          ) {
            e.specialCd = 5.2
            this.startWyvernFireBreath(e)
          }
        }

        // State transitions
        if (inSafe) {
          if (e.aiState === 'chase' || e.aiState === 'attack' || homeDist > 1.4) e.aiState = 'return'
          else e.aiState = 'patrol'
        } else if (e.aiState === 'chase' || e.aiState === 'attack') {
          if (dist > e.vision * 1.45 || homeDist > e.leash) e.aiState = 'return'
          else if (dist <= e.range) e.aiState = 'attack'
          else e.aiState = 'chase'
        } else if (e.aiState === 'return') {
          if (homeDist < 1.25) {
            e.aiState = 'patrol'
            e.think = 0.2
          } else if (!inSafe && dist < e.vision * 0.75 && homeDist < e.leash * 0.85) {
            e.aiState = 'chase'
          }
        } else if (dist < e.vision) {
          e.aiState = dist <= e.range ? 'attack' : 'chase'
        }

        const moveToward = (tx: number, tz: number, spdMul: number, run: boolean) => {
          const mx = tx - e.x
          const mz = tz - e.z
          const md = Math.hypot(mx, mz) || 1
          e.x += (mx / md) * e.speed * spdMul * dt
          e.z += (mz / md) * e.speed * spdMul * dt
          e.mesh.position.set(e.x, 0, e.z)
          e.mesh.rotation.y = Math.atan2(mx, mz)
          if (eAnim && !eAnim.locked()) {
            eAnim.play(run || e.speed > 4.5 ? 'sprint' : 'walk', {
              speed: run ? 1.15 : 0.9,
            })
          }
        }

        if (e.aiState === 'chase') {
          moveToward(this.playerGroup.position.x, this.playerGroup.position.z, 1, true)
        } else if (e.aiState === 'attack') {
          e.mesh.rotation.y = Math.atan2(dx, dz)
          if (dist > e.r + 0.85) {
            moveToward(this.playerGroup.position.x, this.playerGroup.position.z, 0.85, false)
          } else {
            e.atkCd -= dt
            if (e.atkCd <= 0) {
              e.atkCd = e.type === 'wyvern' ? 1.45 : 1.15
              if (eAnim) {
                eAnim.play('melee', {
                  force: true,
                  loop: false,
                  lock: e.type === 'wyvern' ? 0.7 : 0.4,
                })
              }
              if (e.type === 'wyvern') {
                const mouth = this.getWyvernMouthWorld(e)
                this.spawnFireStream(mouth.x, mouth.y, mouth.z, dx, dz, 8, 10)
                this.spawnParticles(this.playerGroup.position.x, 1.2, this.playerGroup.position.z, 0xf97316, 10)
                this.audio.play('hit')
              }
              this.damagePlayer(e.dmg)
            } else if (eAnim && !eAnim.locked()) {
              eAnim.play('idle')
            }
          }
        } else if (e.aiState === 'return') {
          moveToward(e.homeX, e.homeZ, 0.72, false)
        } else {
          // Patrol: wander near home, face travel dir
          e.think -= dt
          if (e.think <= 0) {
            const ang = Math.random() * Math.PI * 2
            const rad = e.patrolR * (0.35 + Math.random() * 0.65)
            e.patrolTx = e.homeX + Math.cos(ang) * rad
            e.patrolTz = e.homeZ + Math.sin(ang) * rad
            e.think = 1.6 + Math.random() * 2.8
          }
          const pd = Math.hypot(e.patrolTx - e.x, e.patrolTz - e.z)
          if (pd > 0.45) {
            moveToward(e.patrolTx, e.patrolTz, 0.42, false)
          } else if (eAnim && !eAnim.locked()) {
            eAnim.play(e.type === 'wyvern' ? 'idle' : 'idle')
            e.mesh.rotation.y += dt * 0.7
          }
        }
      }

      // Boss AoE Resolution (ring / fire breath)
      for (let i = this.aoeWarnings.length - 1; i >= 0; i--) {
        const a = this.aoeWarnings[i]
        a.timer -= dt
        const pct = 1 - a.timer / a.maxTimer

        if (a.kind === 'breath' && a.dirX != null && a.dirZ != null) {
          a.emitAcc = (a.emitAcc || 0) + dt
          if (a.emitAcc >= 0.07) {
            a.emitAcc = 0
            const mouthX = a.fromX ?? a.x
            const mouthZ = a.fromZ ?? a.z
            const mouthY = a.fromY ?? 2.5
            this.spawnFireStream(mouthX, mouthY, mouthZ, a.dirX, a.dirZ, 6, 18)
          }
          const mat = (a.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial
          if (mat?.opacity != null) mat.opacity = 0.22 + pct * 0.35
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
            // Cone hit: along breath axis within length + lateral radius
            const pdx = this.playerGroup.position.x - mouthX
            const pdz = this.playerGroup.position.z - mouthZ
            const along = pdx * a.dirX + pdz * a.dirZ
            const lat = Math.hypot(pdx - a.dirX * along, pdz - a.dirZ * along)
            const halfWidth = 1.2 + (along / a.length) * 3.2
            if (along > 0.5 && along < a.length && lat < halfWidth) {
              this.damagePlayer(a.dmg)
              this.spawnFloatingText(
                this.playerGroup.position.x,
                2.4,
                this.playerGroup.position.z,
                'พ่นไฟ!',
                'text-orange-400',
              )
            }
          } else {
            this.spawnParticles(a.x, 0.6, a.z, 0xf97316, 16)
            if (
              Math.hypot(this.playerGroup.position.x - a.x, this.playerGroup.position.z - a.z) < a.r
            ) {
              this.damagePlayer(a.dmg)
            }
          }
          this.scene.remove(a.mesh)
          this.aoeWarnings.splice(i, 1)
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
      this.camFollow.z += (this.playerGroup.position.z - this.camFollow.z) * k
    }
    this.camera.position.set(
      this.camFollow.x,
      Math.max(1.8, this.camZoom * heightMul),
      this.camFollow.z + this.camZoom * backMul,
    )
    this.camera.lookAt(this.camFollow.x, lookY, this.camFollow.z)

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
