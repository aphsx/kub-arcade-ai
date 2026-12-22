'use client'

import { Camera, Ghost, Sun } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { GameEngine, type PerfStatsSnapshot, type PreviewHelpers } from '@/game/engine/GameEngine'
import type { SnapshotStore } from '@/game/engine/SnapshotStore'
import { resolveQualityTier } from '@/game/rendering/qualityTier'
import type { AudioVolumes } from '@/game/systems/audio'
import type { GameUISnapshot, MapLayerFlags, MapViewTransform, ModalId, StatKey } from '@/game/types'
import { useKubWallet } from '@/hooks/useKubWallet'
import { useVerdantContracts } from '@/hooks/useVerdantContracts'
import { GameHud } from './GameHud'
import type { GameSettings } from './modals/SettingsModal'
import { RewardOverlay } from './RewardOverlay'
import { StartScreen } from './StartScreen'

const DEFAULT_GAME_SETTINGS: GameSettings = {
  controlMode: 'auto',
  touchScale: 1,
  cameraPref: 'auto',
  showPerfStats: false,
  graphicsQuality: 'auto',
}

const loadAlchemyModal = () => import('./modals/AlchemyModal')
const loadAtlasModal = () => import('./modals/AtlasModal')
const loadDevCheatModal = () => import('./modals/DevCheatModal')
const loadForgeModal = () => import('./modals/ForgeModal')
const loadInventoryModal = () => import('./modals/InventoryModal')
const loadMarketModal = () => import('./modals/MarketModal')
const loadQuestModal = () => import('./modals/QuestModal')
const loadRiftGateModal = () => import('./modals/RiftGateModal')
const loadSettingsModal = () => import('./modals/SettingsModal')
const loadStorageModal = () => import('./modals/StorageModal')

const AlchemyModal = lazy(() => loadAlchemyModal().then((m) => ({ default: m.AlchemyModal })))
const AtlasModal = lazy(() => loadAtlasModal().then((m) => ({ default: m.AtlasModal })))
const DevCheatModal = lazy(() => loadDevCheatModal().then((m) => ({ default: m.DevCheatModal })))
const ForgeModal = lazy(() => loadForgeModal().then((m) => ({ default: m.ForgeModal })))
const InventoryModal = lazy(() => loadInventoryModal().then((m) => ({ default: m.InventoryModal })))
const MarketModal = lazy(() => loadMarketModal().then((m) => ({ default: m.MarketModal })))
const QuestModal = lazy(() => loadQuestModal().then((m) => ({ default: m.QuestModal })))
const RiftGateModal = lazy(() => loadRiftGateModal().then((m) => ({ default: m.RiftGateModal })))
const SettingsModal = lazy(() => loadSettingsModal().then((m) => ({ default: m.SettingsModal })))
const StorageModal = lazy(() => loadStorageModal().then((m) => ({ default: m.StorageModal })))

const MODAL_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  alchemy: loadAlchemyModal,
  atlas: loadAtlasModal,
  dev: loadDevCheatModal,
  forge: loadForgeModal,
  inventory: loadInventoryModal,
  market: loadMarketModal,
  quests: loadQuestModal,
  rift: loadRiftGateModal,
  settings: loadSettingsModal,
  storage: loadStorageModal,
}

export function prefetchGameModal(modalId: string | null): void {
  if (!modalId) return
  const loader = MODAL_PREFETCHERS[modalId]
  if (loader) void loader()
}

export function GameShell() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const worldUiRef = useRef<HTMLDivElement | null>(null)
  const hurtVignetteRef = useRef<HTMLDivElement | null>(null)
  const minimapRef = useRef<HTMLCanvasElement | null>(null)
  const coordsRef = useRef<HTMLSpanElement | null>(null)
  const dashFillRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<GameEngine | null>(null)

  const [snapshot, setSnapshot] = useState<GameUISnapshot | null>(null)
  const [snapshotStore, setSnapshotStore] = useState<SnapshotStore | null>(null)
  const [previewHelpers, setPreviewHelpers] = useState<PreviewHelpers | null>(null)
  const [settings, setSettings] = useState<GameSettings>(() => {
    if (typeof window === 'undefined') return DEFAULT_GAME_SETTINGS
    try {
      const raw = window.localStorage.getItem('vr_game_settings')
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameSettings>
        return {
          controlMode:
            parsed.controlMode === 'auto' ||
            parsed.controlMode === 'desktop' ||
            parsed.controlMode === 'touch'
              ? parsed.controlMode
              : 'auto',
          touchScale:
            parsed.touchScale === 0.85 || parsed.touchScale === 1 || parsed.touchScale === 1.15
              ? parsed.touchScale
              : 1,
          cameraPref:
            parsed.cameraPref === 'isometric' || parsed.cameraPref === 'third_person'
              ? parsed.cameraPref
              : 'auto',
          showPerfStats: Boolean(parsed.showPerfStats),
          graphicsQuality:
            parsed.graphicsQuality === 'high' ||
            parsed.graphicsQuality === 'balanced' ||
            parsed.graphicsQuality === 'low'
              ? parsed.graphicsQuality
              : 'auto',
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return DEFAULT_GAME_SETTINGS
  })
  // Primary input is touch when the main pointer is coarse and has no hover (phones, iPad without
  // a mouse). Laptops with touchscreens and iPads with a mouse/keyboard stay in desktop mode.
  const [isTouchDevice, setIsTouchDevice] = useState(() => {
    if (typeof window === 'undefined') return false
    const coarseNoHover = window.matchMedia?.('(pointer: coarse) and (hover: none)').matches
    return Boolean(coarseNoHover)
  })

  // Auto mode follows the LAST input device: touch -> joystick HUD, mouse/keyboard -> desktop HUD
  // (iPad + Magic Keyboard / mouse switches by itself, and back when the screen is touched).
  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') setIsTouchDevice(true)
      else if (e.pointerType === 'mouse') setIsTouchDevice(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (['w', 'a', 's', 'd', ' ', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) {
        setIsTouchDevice(false)
      }
    }
    window.addEventListener('pointerdown', onPointer, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  const [cameraZoom, setCameraZoom] = useState(26)
  const [audioVolumes, setAudioVolumes] = useState<AudioVolumes>({ master: 0.85, sfx: 0.9, music: 0.65 })
  const [perfStats, setPerfStats] = useState<PerfStatsSnapshot | null>(null)

  useEffect(() => {
    if (!settings.showPerfStats) return
    const id = window.setInterval(() => {
      if (engineRef.current) {
        setPerfStats(engineRef.current.getPerfStats())
      }
    }, 350)
    return () => window.clearInterval(id)
  }, [settings.showPerfStats])
  const kubWallet = useKubWallet()
  const verdantContracts = useVerdantContracts({
    marketOpen: snapshot?.activeModal === 'market',
    forgeOpen: snapshot?.activeModal === 'forge',
    inGame: Boolean(snapshot?.started),
  })

  const effectiveTouchMode =
    settings.controlMode === 'touch'
      ? true
      : settings.controlMode === 'desktop'
        ? false
        : isTouchDevice

  useEffect(() => {
    if (snapshot?.activeModal === 'settings' && engineRef.current) {
      setCameraZoom(engineRef.current.getCameraZoom())
      setAudioVolumes(engineRef.current.getAudioVolumes())
    }
  }, [snapshot?.activeModal])

  const handleChangeAudioVolumes = useCallback((patch: Partial<AudioVolumes>) => {
    const next = engineRef.current?.setAudioVolumes(patch)
    if (next) setAudioVolumes(next)
    else setAudioVolumes((prev) => ({ ...prev, ...patch }))
  }, [])

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      try {
        window.localStorage.setItem('vr_game_settings', JSON.stringify(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }, [])

  const handleChangeZoom = useCallback((zoom: number) => {
    engineRef.current?.setCameraZoom(zoom)
    if (engineRef.current) {
      setCameraZoom(engineRef.current.getCameraZoom())
    }
  }, [])

  const handleResetZoom = useCallback(() => {
    engineRef.current?.setCameraZoom(26)
    if (engineRef.current) {
      setCameraZoom(engineRef.current.getCameraZoom())
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const engine = new GameEngine(canvas)
    engineRef.current = engine
    engine.setDomRefs({
      worldUiLayer: worldUiRef.current,
      hurtVignette: hurtVignetteRef.current,
      minimapCanvas: minimapRef.current,
      coordsEl: coordsRef.current,
      dashFillEl: dashFillRef.current,
    })

    setSnapshot(engine.snapshotStore.getUiSnapshot())
    setSnapshotStore(engine.snapshotStore)
    // Subscribe GameShell strictly to uiChannel (event-driven structural state only).
    // Combat HUD ticks (HP/mana/CDs/boss HP) flow through hudChannel directly to GameHud.
    const unsub = engine.snapshotStore.subscribeUi(() => {
      const next = engine.snapshotStore.getUiSnapshot()
      setSnapshot(next)
      if (next.previewReady || next.assetsReady) {
        setPreviewHelpers((prev) => (prev?.assetsReady ? prev : engine.getPreviewHelpers()))
      }
    })

    void engine.bootstrap()

    return () => {
      unsub()
      engine.dispose()
      if (engineRef.current === engine) engineRef.current = null
      setSnapshotStore(null)
    }
  }, [])

  // Graphics tier (auto = High on desktop, Balanced on phones/tablets). Declared after the engine
  // effect so it runs right after construction, before the first frame is rendered.
  useEffect(() => {
    engineRef.current?.setQualityAuto((settings.graphicsQuality ?? 'auto') === 'auto')
    engineRef.current?.setQualityTier(resolveQualityTier(settings.graphicsQuality))
  }, [settings.graphicsQuality])

  // Sync touch mode AFTER GameEngine is instantiated so initial mount on phones/iPads activates it
  useEffect(() => {
    engineRef.current?.setTouchMode(effectiveTouchMode)
  }, [effectiveTouchMode])

  // Camera scheme: explicit preference wins; auto = isometric for touch, 3rd person for PC
  const resolvedCamera: 'isometric' | 'third_person' =
    settings.cameraPref === 'auto'
      ? effectiveTouchMode
        ? 'isometric'
        : 'third_person'
      : settings.cameraPref
  const gameStarted = Boolean(snapshot?.started)
  useEffect(() => {
    if (gameStarted) engineRef.current?.setCameraMode(resolvedCamera)
  }, [resolvedCamera, gameStarted])

  // Wallet address = player identity: sync save & market order ownership whenever wallet changes
  useEffect(() => {
    engineRef.current?.syncWalletIdentity(kubWallet.address ?? null)
  }, [kubWallet.address])

  // Keep HUD-mounted refs synced when GameHud mounts after StartScreen closes
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !snapshot?.started) return
    engine.setDomRefs({
      worldUiLayer: worldUiRef.current,
      hurtVignette: hurtVignetteRef.current,
      minimapCanvas: minimapRef.current,
      coordsEl: coordsRef.current,
      dashFillEl: dashFillRef.current,
    })
  }, [snapshot?.started])

  const handleOpenModal = useCallback((m: ModalId) => engineRef.current?.openModal(m), [])
  const handleCloseModal = useCallback(() => engineRef.current?.closeModal(), [])
  const handleToggleSound = useCallback(() => engineRef.current?.toggleSound(), [])
  const handleDash = useCallback(() => engineRef.current?.triggerDash(), [])
  const handleAllocateStat = useCallback((k: StatKey) => engineRef.current?.allocateStat(k), [])
  const handleClaimQuest = useCallback(() => engineRef.current?.claimQuestReward(), [])
  const handleTeleportEvent = useCallback(() => engineRef.current?.teleportToActiveEvent(), [])
  const handleRecallHome = useCallback(() => engineRef.current?.recallHome(), [])
  const handleVirtualKey = useCallback(
    (k: string, pressed: boolean) => engineRef.current?.setVirtualKey(k, pressed),
    [],
  )
  const handleVirtualMove = useCallback(
    (dx: number, dz: number) => engineRef.current?.setVirtualMove(dx, dz),
    [],
  )
  const handleVirtualSprint = useCallback(
    (pressed: boolean) => engineRef.current?.setVirtualSprint(pressed),
    [],
  )
  const handleVirtualAttack = useCallback(
    (pressed: boolean) => engineRef.current?.setVirtualAttack(pressed),
    [],
  )
  const handleVirtualAttackOnce = useCallback(
    (dx?: number, dz?: number) => engineRef.current?.queueVirtualAttack(dx, dz),
    [],
  )
  const handleSkillAim = useCallback(
    (dx: number, dz: number) => engineRef.current?.setSkillAim(dx, dz),
    [],
  )
  const handleInteractPoi = useCallback(() => engineRef.current?.interactNearestPoi(), [])
  const handleHeavyAttack = useCallback(() => engineRef.current?.triggerRmbHeavy(), [])
  const handleCastSkill = useCallback((slot: 0 | 1 | 2) => engineRef.current?.castSkill(slot), [])
  const handleUseHotbarSlot = useCallback(
    (slot: 1 | 2 | 3) => engineRef.current?.useHotbarSlot(slot),
    [],
  )
  const handleExtractRiftSafe = useCallback(() => engineRef.current?.extractRiftSafe(), [])
  const handlePushRiftDeeper = useCallback(() => engineRef.current?.pushRiftDeeper(), [])
  const handleClaimSagaQuest = useCallback(
    (id: string) => engineRef.current?.claimSagaQuest(id),
    [],
  )
  const handleClaimHuntContract = useCallback(() => engineRef.current?.claimHuntContract(), [])
  const handleToggleCompass = useCallback(() => engineRef.current?.toggleCompass(), [])
  const handlePingQuestOnAtlas = useCallback(
    (id?: string) => engineRef.current?.pingQuestOnAtlas(id),
    [],
  )

  const handleDrawAtlasMap = useCallback(
    (
      canvas: HTMLCanvasElement,
      selectedZoneId: number,
      hoveredZoneId: number,
      layers: MapLayerFlags,
      view?: MapViewTransform,
    ) => {
      engineRef.current?.drawAtlasMap(canvas, selectedZoneId, hoveredZoneId, layers, view)
    },
    [],
  )

  // Close any open game <dialog> when the wallet modal opens so it never blocks WalletConnect/UI
  useEffect(() => {
    const onOpenWallet = () => {
      engineRef.current?.closeModal()
    }
    window.addEventListener('vr:open-wallet', onOpenWallet)
    return () => window.removeEventListener('vr:open-wallet', onOpenWallet)
  }, [])

  const handleOpenWallet = useCallback(() => {
    engineRef.current?.closeModal()
    window.dispatchEvent(new Event('vr:open-wallet'))
  }, [])

  const handleBuyListingOnChain = useCallback(
    async (listingId: string) => {
      const engine = engineRef.current
      if (!engine) return false
      const check = engine.canReceiveMarketBuy(listingId)
      if (!check.ok || !check.listing) {
        engine.notify(check.reason || 'ซื้อไม่ได้')
        return false
      }
      // Send real KUB or Bridged USDT directly to the seller's wallet address
      const paid = await kubWallet.payMarketBuy(
        check.listing.price,
        check.listing.item.name,
        check.listing.sellerAddress,
        check.listing.currency || 'KUB',
      )
      if (!paid) return false
      return engine.completeMarketBuyOnChain(listingId, paid.kubPaid, paid.hash)
    },
    [kubWallet],
  )

  return (
    <>
      <canvas ref={canvasRef} className="game-canvas" />
      <div ref={hurtVignetteRef} className="hurt-vignette" />
      <div
        ref={worldUiRef}
        className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
      />

      {snapshot && !snapshot.assetsReady && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rpg-frame px-4 py-1.5 text-[11px] font-mono-code text-[#d8ccb8]">
          {snapshot.assetStatusText || 'Loading world assets…'}
        </div>
      )}

      {snapshot && (
        <>
          <StartScreen
            visible={!snapshot.started}
            selectedClassId={snapshot.classId}
            previewHelpers={previewHelpers}
            assetsReady={snapshot.assetsReady}
            walletConnected={kubWallet.isConnected}
            walletOnChain={kubWallet.isOnActiveChain}
            shortAddress={kubWallet.shortAddress}
            kubBalanceFormatted={kubWallet.kubBalanceFormatted}
            nativeSymbol={kubWallet.chain.nativeCurrency.symbol}
            walletError={kubWallet.errorMessage}
            onSelectClass={(cid) => engineRef.current?.selectClass(cid)}
            onOpenWallet={handleOpenWallet}
            onDisconnectWallet={() => kubWallet.disconnect()}
            onStartGame={(cid, name) => engineRef.current?.startGame(cid, name)}
          />

          <GameHud
            snapshot={snapshot}
            snapshotStore={snapshotStore}
            previewHelpers={previewHelpers}
            onChainWallet={{
              isConnected: kubWallet.isConnected,
              shortAddress: kubWallet.shortAddress,
              isOnActiveChain: kubWallet.isOnActiveChain,
              isMainnet: kubWallet.isMainnet,
              kubBalanceFormatted: kubWallet.kubBalanceFormatted,
              usdtBalanceFormatted: kubWallet.usdtBalanceFormatted,
              nativeSymbol: kubWallet.chain.nativeCurrency.symbol,
              chainId: kubWallet.chain.id,
            }}
            minimapRef={minimapRef}
            coordsRef={coordsRef}
            dashFillRef={dashFillRef}
            onOpenModal={handleOpenModal}
            onToggleSound={handleToggleSound}
            onDash={handleDash}
            onAllocateStat={handleAllocateStat}
            onClaimQuest={handleClaimQuest}
            onTeleportEvent={handleTeleportEvent}
            onRecallHome={handleRecallHome}
            onVirtualKey={handleVirtualKey}
            onVirtualMove={handleVirtualMove}
            onVirtualSprint={handleVirtualSprint}
            onVirtualAttack={handleVirtualAttack}
            onVirtualAttackOnce={handleVirtualAttackOnce}
            onInteractPoi={handleInteractPoi}
            touchMode={effectiveTouchMode}
            touchScale={settings.touchScale}
            onCastSkill={handleCastSkill}
            onHeavyAttack={handleHeavyAttack}
            onSkillAim={handleSkillAim}
            onUseHotbarSlot={handleUseHotbarSlot}
            onExtractRiftSafe={handleExtractRiftSafe}
            onPushRiftDeeper={handlePushRiftDeeper}
            onClaimSagaQuest={handleClaimSagaQuest}
            onClaimHuntContract={handleClaimHuntContract}
            onToggleCompass={handleToggleCompass}
            onPingQuestOnAtlas={handlePingQuestOnAtlas}
            onPrefetchModal={prefetchGameModal}
            latestMarketTx={verdantContracts.txs[0] ?? null}
          />

          <Suspense fallback={null}>
            {snapshot.activeModal === 'quests' && (
              <QuestModal
                open
                snapshot={snapshot}
                onClose={handleCloseModal}
                onClaimQuest={(id) => engineRef.current?.claimSagaQuest(id)}
                onTogglePinQuest={(id) => engineRef.current?.togglePinQuest(id)}
                onPingQuestOnAtlas={(id) => engineRef.current?.pingQuestOnAtlas(id)}
                onRerollHuntBoard={() => engineRef.current?.rerollHuntBoard()}
                onActivateHuntContract={(offerId, juiced) =>
                  engineRef.current?.activateHuntContract(offerId, juiced)
                }
                onClaimHuntContract={() => engineRef.current?.claimHuntContract()}
                onSealToArchive={(uid) => engineRef.current?.sealToArchive(uid)}
              />
            )}

            {snapshot.activeModal === 'settings' && (
              <SettingsModal
                open
                onClose={handleCloseModal}
                settings={settings}
                effectiveTouchMode={effectiveTouchMode}
                soundEnabled={snapshot.soundEnabled}
                audioVolumes={audioVolumes}
                cameraZoom={cameraZoom}
                onUpdateSettings={handleUpdateSettings}
                onToggleSound={() => engineRef.current?.toggleSound()}
                onChangeAudioVolumes={handleChangeAudioVolumes}
                onChangeZoom={handleChangeZoom}
                onResetZoom={handleResetZoom}
                onExportSaveJson={() => engineRef.current?.exportSaveJson() ?? null}
                onImportSaveJson={(raw) => engineRef.current?.importSaveJson(raw) ?? false}
              />
            )}

            {snapshot.activeModal === 'rift' && (
              <RiftGateModal
                open
                snapshot={snapshot}
                onClose={handleCloseModal}
                onEnterRift={(tier, mutators, juiced) =>
                  engineRef.current?.startAbyssalRift(tier, mutators, juiced, false)
                }
                onRerollMutatorsCost={() => engineRef.current?.spendRiftRerollGold() ?? false}
              />
            )}

            {snapshot.activeModal === 'alchemy' && (
              <AlchemyModal
                open
                snapshot={snapshot}
                onClose={handleCloseModal}
                onCraft={(id) => engineRef.current?.craftRecipe(id)}
                onSynthesizeCards={(uids) => engineRef.current?.synthesizeSoulCards(uids)}
                onExtractEssence={(itemUid, affixIdx) =>
                  engineRef.current?.extractAffixEssence(itemUid, affixIdx)
                }
                onImbueEssence={(targetUid, essenceId, replaceIdx) =>
                  engineRef.current?.imbueAffixEssence(targetUid, essenceId, replaceIdx)
                }
              />
            )}

            {snapshot.activeModal === 'forge' && (
              <ForgeModal
                open
                snapshot={snapshot}
                onChainForge={{
                  contractsReady: verdantContracts.contractsReady,
                  isConnectedOnChain: verdantContracts.isConnectedOnChain,
                  myRelics: verdantContracts.myRelics,
                  busyLabel: verdantContracts.busyLabel,
                  errorMessage: verdantContracts.errorMessage,
                  lastTx: verdantContracts.lastTx,
                  onEnhanceNft: verdantContracts.enhanceNft,
                }}
                onClose={handleCloseModal}
                onEnhance={() => engineRef.current?.enhanceWeapon()}
                onEnhanceSlot={(slotId, useProt) => void engineRef.current?.enhanceSlot(slotId, useProt)}
                onRepairAll={() => engineRef.current?.repairAllEquipped()}
                onReforgeItem={(uid, lockedIdx) => engineRef.current?.reforgeItemAffixes(uid, lockedIdx)}
                onCorruptItem={(uid) => engineRef.current?.corruptItem(uid)}
                onSynthesizeCards={(uids) => engineRef.current?.synthesizeSoulCards(uids)}
                onAwakenGear={(targetUid, fodderUid) => engineRef.current?.awakenGear(targetUid, fodderUid)}
                onExtractEssence={(itemUid, affixIdx) =>
                  engineRef.current?.extractAffixEssence(itemUid, affixIdx)
                }
                onImbueEssence={(targetUid, essenceId, replaceIdx) =>
                  engineRef.current?.imbueAffixEssence(targetUid, essenceId, replaceIdx)
                }
                onSmeltAlloy={(alloyKey, count) => engineRef.current?.smeltAlloy(alloyKey, count)}
                onForgeModular={(input) => engineRef.current?.forgeModularWeapon(input)}
                onEvolveWeapon={(archetype, targetTier) =>
                  engineRef.current?.evolveWeapon(archetype, targetTier)
                }
                onCraft={(id) => engineRef.current?.craftRecipe(id)}
              />
            )}

            {snapshot.activeModal === 'inventory' && (
              <InventoryModal
                open
                snapshot={snapshot}
                previewHelpers={previewHelpers}
                onClose={handleCloseModal}
                onEquipFromGrid={(uid, slot) => engineRef.current?.equipFromGrid(uid, slot)}
                onUnequipToGrid={(slot, gx, gy, rot) =>
                  engineRef.current?.unequipToGrid(slot, gx, gy, rot)
                }
                onMoveGridItem={(uid, gx, gy, rot) =>
                  engineRef.current?.moveGridItem(uid, gx, gy, rot)
                }
                onAutoPack={() => engineRef.current?.autoPackPack()}
                onUseItem={(uid) => engineRef.current?.useItem(uid)}
                onDropItem={(uid) => engineRef.current?.dropItem(uid)}
                onSalvageItem={(uid) => engineRef.current?.salvageItemForGold(uid)}
                onSalvageAllJunk={() => engineRef.current?.salvageAllJunk()}
                onSocketCard={(cardUid, slotId) => engineRef.current?.socketCardIntoEquipped(cardUid, slotId)}
                onExtractCard={(slotId, idx) => engineRef.current?.extractCardFromEquipped(slotId, idx)}
                onReforgeItem={(uid, lockedIdx) => engineRef.current?.reforgeItemAffixes(uid, lockedIdx)}
                onCorruptItem={(uid) => engineRef.current?.corruptItem(uid)}
                onSealToArchive={(uid) => engineRef.current?.sealToArchive(uid)}
                onToggleLockItem={(uid) => engineRef.current?.toggleItemLock(uid)}
                onSplitStack={(uid) => engineRef.current?.splitGridItemStack(uid)}
                onSellItem={(uid) => engineRef.current?.openMarketForItem(uid)}
                onAllocateStat={(k) => engineRef.current?.allocateStat(k)}
                onRespecStats={() => engineRef.current?.respecStats()}
                onChooseMasteryPerk={(k) => engineRef.current?.chooseMasteryPerk(k)}
                onOpenMarket={() => engineRef.current?.openModal('market')}
              />
            )}

            {snapshot.activeModal === 'market' && (
              <MarketModal
                open
                snapshot={snapshot}
                onChainWallet={{
                  isConnected: kubWallet.isConnected,
                  isOnActiveChain: kubWallet.isOnActiveChain,
                  isMainnet: kubWallet.isMainnet,
                  kubBalanceFormatted: kubWallet.kubBalanceFormatted,
                  kubBalanceNumber: kubWallet.kubBalanceNumber,
                  usdtBalanceFormatted: kubWallet.usdtBalanceFormatted,
                  usdtBalanceNumber: kubWallet.usdtBalanceNumber,
                  nativeSymbol: kubWallet.chain.nativeCurrency.symbol,
                  chainId: kubWallet.chain.id,
                  kubUsdtRate: kubWallet.kubUsdtRate,
                  txBusyLabel: kubWallet.txBusyLabel,
                  errorMessage: kubWallet.errorMessage,
                  lastTx: kubWallet.lastTx,
                  onOpenWallet: handleOpenWallet,
                  onSwapKubToUsdt: kubWallet.executeSwapKubToUsdt,
                }}
                onChainMarket={{
                  contractsReady: verdantContracts.contractsReady,
                  isConnectedOnChain: verdantContracts.isConnectedOnChain,
                  walletAddress: kubWallet.address,
                  myRelics: verdantContracts.myRelics,
                  listings: verdantContracts.listings,
                  isListingsLoading: verdantContracts.isListingsLoading,
                  txs: verdantContracts.txs,
                  isTxsLoading: verdantContracts.isTxsLoading,
                  busyLabel: verdantContracts.busyLabel,
                  errorMessage: verdantContracts.errorMessage,
                  lastTx: verdantContracts.lastTx,
                  listingStepper: verdantContracts.listingStepper,
                  onRetryListingStep: verdantContracts.retryListingStep,
                  onDismissListingStepper: verdantContracts.dismissListingStepper,
                  onRefresh: verdantContracts.refreshAll,
                  onListNft: verdantContracts.listNft,
                  onMintAndListItem: async (item, priceInput, currency) => {
                    const rec = await verdantContracts.mintAndListInventoryItem(
                      item,
                      priceInput,
                      currency,
                    )
                    if (rec) {
                      engineRef.current?.consumeGridItemAfterOnChainList(
                        item.uid,
                        rec.label,
                        item.matKey,
                      )
                    }
                    return rec
                  },
                  onBuyNft: async (listing) => {
                    const rec = await verdantContracts.buyNft(listing)
                    if (rec) {
                      engineRef.current?.receiveBoughtOnChainRelic(listing.relic)
                    }
                    return rec
                  },
                  onCancelNftListing: verdantContracts.cancelNftListing,
                  onBuyBossSealUsdt: verdantContracts.buyBossSealWithUsdt,
                }}
                onClose={handleCloseModal}
                onChangeTab={(tab) => engineRef.current?.setMarketTab(tab)}
                onChangeFilter={(partial) => engineRef.current?.setMarketFilter(partial)}
                onBuyListingOnChain={handleBuyListingOnChain}
                onListGridItem={(uid, price, currency) =>
                  engineRef.current?.listGridItem(uid, price, currency)
                }
                onListPouchMaterial={(matKey, tplId, qty, price, suggest, currency) =>
                  engineRef.current?.listPouchMaterial(matKey, tplId, qty, price, suggest, currency)
                }
                onCancelListing={(id) => engineRef.current?.cancelListing(id)}
                onPostBuyOrder={(tplId, qty, price, currency) =>
                  engineRef.current?.postBuyOrder(tplId, qty, price, currency)
                }
                onCancelBuyOrder={(id) => engineRef.current?.cancelBuyOrder(id)}
                onFulfillBuyOrder={(id) => engineRef.current?.fulfillBuyOrder(id)}
              />
            )}

            {snapshot.activeModal === 'atlas' && (
              <AtlasModal
                open
                snapshot={snapshot}
                onClose={handleCloseModal}
                onTeleport={(zoneId) => engineRef.current?.teleportToZone(zoneId)}
                onOpenQuests={() => engineRef.current?.openModal('quests')}
                onDrawMap={handleDrawAtlasMap}
              />
            )}

            {snapshot.activeModal === 'storage' && (
              <StorageModal
                open
                snapshot={snapshot}
                onClose={handleCloseModal}
                onDepositItem={(uid, gx, gy, rot) =>
                  engineRef.current?.depositItemToStorage(uid, gx, gy, rot)
                }
                onWithdrawItem={(uid, gx, gy, rot) =>
                  engineRef.current?.withdrawItemFromStorage(uid, gx, gy, rot)
                }
                onMovePackItem={(uid, gx, gy, rot) =>
                  engineRef.current?.moveGridItem(uid, gx, gy, rot)
                }
                onMoveStorageItem={(uid, gx, gy, rot) =>
                  engineRef.current?.moveStorageItem(uid, gx, gy, rot)
                }
                onDepositAll={(keep) => engineRef.current?.depositAllToStorage(keep)}
                onDepositAllMaterials={() => engineRef.current?.depositAllMaterialsToVault()}
                onWithdrawAll={() => engineRef.current?.withdrawAllFromStorage()}
                onAutoPackPack={() => engineRef.current?.autoPackPack()}
                onAutoPackStorage={() => engineRef.current?.autoPackStorage()}
                onUpgradeStorage={() => engineRef.current?.upgradeStorage()}
                onRestAtHome={() => engineRef.current?.restAtHome()}
                onDepositGold={(amt) => engineRef.current?.depositVaultGold(amt)}
                onWithdrawGold={(amt) => engineRef.current?.withdrawVaultGold(amt)}
                onSalvageItem={(uid) => engineRef.current?.salvageItemForGold(uid)}
                onSellItem={(uid) => engineRef.current?.openMarketForItem(uid)}
              />
            )}

            {IS_DEV_CHEATS_ENABLED && snapshot.activeModal === 'dev' && (
              <DevCheatModal
                open
                snapshot={snapshot}
                onClose={handleCloseModal}
                onToggleCheat={(k) => engineRef.current?.devToggleCheat(k)}
                onSetLevel={(lv) => engineRef.current?.devSetLevel(lv)}
                onAddMastery={(d) => engineRef.current?.devAddMastery(d)}
                onAddStatPoints={(amt) => engineRef.current?.devAddStatPoints(amt)}
                onFullRestore={() => engineRef.current?.devFullRestore()}
                onSwitchClass={(cid) => engineRef.current?.devSwitchClass(cid)}
                onAddGold={(amt) => engineRef.current?.devAddGold(amt)}
                onAddAllMaterials={(amt) => engineRef.current?.devAddAllMaterials(amt)}
                onUnlockAllWaystones={() => engineRef.current?.devUnlockAllWaystones()}
                onTeleportZone={(zid) => engineRef.current?.devTeleportZone(zid)}
                onSpawnItem={(tplId, opts) => engineRef.current?.devSpawnItem(tplId, opts)}
                onEquipMythicKit={() => engineRef.current?.devEquipMythicKit()}
                onSetWeaponPlus={(lv) => engineRef.current?.devSetEquippedWeaponPlus(lv)}
                onSpawnEnemy={(t) => engineRef.current?.devSpawnEnemy(t)}
                onKillNearbyEnemies={() => engineRef.current?.devKillNearbyEnemies()}
                onOpenForgeAnywhere={() => engineRef.current?.openModal('forge')}
              />
            )}
          </Suspense>

          <RewardOverlay />
          {snapshot.cameraMode === 'third_person' && !effectiveTouchMode && !snapshot.activeModal && !snapshot.paused && (
            <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center">
              <div className="relative h-5 w-5 opacity-90 drop-shadow-[0_1px_2px_#161820]">
                <span className="absolute left-1/2 top-0 h-1.5 w-[2px] -translate-x-1/2 rounded-full bg-white" />
                <span className="absolute bottom-0 left-1/2 h-1.5 w-[2px] -translate-x-1/2 rounded-full bg-white" />
                <span className="absolute left-0 top-1/2 h-[2px] w-1.5 -translate-y-1/2 rounded-full bg-white" />
                <span className="absolute right-0 top-1/2 h-[2px] w-1.5 -translate-y-1/2 rounded-full bg-white" />
                <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-300" />
              </div>
            </div>
          )}
          {((snapshot.cameraMode === 'third_person' && !effectiveTouchMode) ||
            (IS_DEV_CHEATS_ENABLED && (snapshot.devCheats.ghostMode || snapshot.devCheats.revealMap))) && (
            <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex flex-wrap items-center justify-center gap-2">
              {snapshot.cameraMode === 'third_person' && !effectiveTouchMode && (
                <div className="flex items-center gap-1.5 rounded-[8px] border-2 border-[#161820] bg-[#7c3aed]/95 px-3 py-1 font-display text-[11px] font-extrabold text-white shadow-[0_3px_0_#161820]">
                  <Camera className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
                  <span className="stud-text-stroke-sm">3RD PERSON</span>
                  <span className="font-mono-code text-[10px] font-bold text-white/95">
                    [P] มุมสูง ~55° · ขยับเมาส์หัน/เล็ง (คลิกจอเพื่อล็อก) · Esc ปลดเมาส์ · Scroll ซูม
                  </span>
                </div>
              )}
              {IS_DEV_CHEATS_ENABLED && snapshot.devCheats.ghostMode && (
                <div className="flex items-center gap-2 rounded-[8px] border-2 border-[#161820] bg-[#0ea5e9]/95 px-3 py-1 font-display text-[11px] font-extrabold text-white shadow-[0_3px_0_#161820]">
                  <Ghost className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
                  <span className="stud-text-stroke-sm">GHOST MODE</span>
                  <span className="font-mono-code text-[10px] font-bold text-white/95">
                    [G] ปิด · [Space] ขึ้น · [X/Z] ลง · [Shift] เร่ง
                  </span>
                </div>
              )}
              {IS_DEV_CHEATS_ENABLED && snapshot.devCheats.revealMap && (
                <div className="flex items-center gap-1.5 rounded-[8px] border-2 border-[#161820] bg-[#f59e0b]/95 px-3 py-1 font-display text-[11px] font-extrabold text-white shadow-[0_3px_0_#161820]">
                  <Sun className="h-3.5 w-3.5 text-white drop-shadow-[0_2px_0_#161820]" />
                  <span className="stud-text-stroke-sm">FULL MAP</span>
                  <span className="font-mono-code text-[10px] font-bold text-white/95">[L] ปิด</span>
                </div>
              )}
            </div>
          )}
          {settings.showPerfStats && perfStats && (
            <div className="fixed bottom-2 left-2 z-50 pointer-events-none px-2.5 py-1 rounded-[6px] border-2 border-[#161820] bg-[#161820]/90 font-mono-code text-[10.5px] font-bold text-[#e2e8f0] shadow-[0_2px_0_#0b0d12] flex flex-wrap items-center gap-x-2 gap-y-0.5 max-w-[calc(100vw-1rem)]">
              <span className={perfStats.fps >= 55 ? 'text-[#4ade80]' : 'text-[#fbbf24]'}>
                {perfStats.fps} FPS
              </span>
              <span className="text-[#64748b]">|</span>
              <span>avg {perfStats.avgMs.toFixed(1)}ms</span>
              <span className="text-[#64748b]">|</span>
              <span className={perfStats.maxSpikeMs <= 20 ? 'text-[#4ade80]' : 'text-[#fb7185]'}>
                spike {perfStats.maxSpikeMs.toFixed(1)}ms
              </span>
              <span className="text-[#64748b]">|</span>
              <span>calls {perfStats.drawCalls}</span>
              <span className="text-[#64748b]">|</span>
              <span className="text-[#38bdf8]">progs {perfStats.programs}</span>
              <span className="text-[#64748b]">|</span>
              <span className={perfStats.cpuMs <= 8 ? 'text-[#4ade80]' : 'text-[#fbbf24]'}>
                cpu {perfStats.cpuMs.toFixed(1)}ms
              </span>
              <span className="text-[#64748b]">|</span>
              <span>
                {perfStats.qualityTier} ×{perfStats.pixelRatio.toFixed(2)}
                {perfStats.refreshDivisor > 1 ? ` 1/${perfStats.refreshDivisor}` : ''}
              </span>
              <span className="text-[#64748b]">|</span>
              <span>
                mobs {perfStats.enemiesVisible}/{perfStats.enemiesAlive}
              </span>
              <span className="text-[#64748b]">|</span>
              <span className="text-[#c084fc]">
                geo {perfStats.geometries} tex {perfStats.textures}
              </span>
            </div>
          )}
        </>
      )}
    </>
  )
}
