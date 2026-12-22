'use client'

import { useState } from 'react'
import {
  Archive,
  Award,
  Check,
  CheckCircle2,
  Compass,
  Crosshair,
  Flame,
  Lock,
  MapPin,
  Pin,
  RefreshCw,
  ScrollText,
  Sparkles,
  Swords,
} from 'lucide-react'
import { ItemIcon } from '@/components/game/ItemIcon'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { DISCOVERY_QUESTS, MAIN_SAGA_QUESTS, MASTERY_QUESTS } from '@/game/data/quests'
import { ZONES } from '@/game/data/zones'
import { MONSTER_CARDS } from '@/game/economy/AffixGenerator'
import {
  canSealToArchive,
  computeArchiveBonuses,
  getArchiveEntryId,
  RELIC_ARCHIVE_SHELVES,
} from '@/game/economy/ItemUtilitySystem'
import { isQuestUnlocked } from '@/game/systems/QuestManager'
import type { GameUISnapshot, ItemInstance, MaterialKey, SagaQuestDef } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface QuestModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onClaimQuest: (questId: string) => void
  onTogglePinQuest: (questId: string) => void
  onPingQuestOnAtlas: (questId?: string) => void
  onRerollHuntBoard: () => void
  onActivateHuntContract: (offerId: string, juiced: boolean) => void
  onClaimHuntContract: () => void
  onSealToArchive: (itemUid: string) => void
}

type QuestTab = 'main' | 'contracts' | 'archive'
type ArchiveSubTab = 'shelves' | 'milestones'

const MAT_LABELS: Partial<Record<MaterialKey, string>> = {
  wood: 'Wood',
  iron: 'Iron',
  rune: 'Runestone',
  mythril: 'Mythril',
  herb: 'Herb',
  coral: 'Coral',
  sunstone: 'Sunstone',
  frostcrystal: 'Frostcrystal',
  astralOre: 'Astral Ore',
  arcaneDust: 'Arcane Dust',
  reforgeShards: 'Reforge Shard',
  stabilizer: 'Stabilizer',
  blessedStabilizer: 'Blessed Stab.',
  dragonwardScroll: 'Dragonward',
  dragonwardShard: 'Dragonward Shard',
  riftKey: 'Rift Key',
  cardExtractor: 'Card Extractor',
  corruptionOrb: 'Corruption Orb',
}

function resolveArchivePreviewItem(entryId: string): Partial<ItemInstance> {
  if (entryId in MONSTER_CARDS) {
    const card = MONSTER_CARDS[entryId as keyof typeof MONSTER_CARDS]
    return {
      templateId: entryId,
      cardId: card.id,
      name: card.name,
      rarity: 'rare',
      category: 'goods',
      icon: '🃏',
    }
  }
  const tpl = ITEM_TEMPLATES[entryId]
  if (tpl) return tpl
  return { templateId: entryId, name: entryId, rarity: 'common', icon: '📦' }
}

export function QuestModal({
  open,
  snapshot,
  onClose,
  onClaimQuest,
  onTogglePinQuest,
  onPingQuestOnAtlas,
  onRerollHuntBoard,
  onActivateHuntContract,
  onClaimHuntContract,
  onSealToArchive,
}: QuestModalProps) {
  const [tab, setTab] = useState<QuestTab>('main')
  const [archiveSubTab, setArchiveSubTab] = useState<ArchiveSubTab>('shelves')
  const [selectedMainId, setSelectedMainId] = useState<string>('main_act1_warlord')
  const [juicedMap, setJuicedMap] = useState<Record<string, boolean>>({})

  const qs = snapshot.questSystem
  if (!qs) return null

  const sealedIds = snapshot.relicArchive ?? []
  const sealedSet = new Set(sealedIds)
  const archiveBonuses = computeArchiveBonuses(sealedIds)

  const activeMainDef: SagaQuestDef =
    MAIN_SAGA_QUESTS.find((q) => q.id === selectedMainId) ?? MAIN_SAGA_QUESTS[0]
  const activeMainProg = qs.quests[activeMainDef.id]
  const activeMainUnlocked = isQuestUnlocked(qs, activeMainDef)
  const activeMainPinned = qs.pinnedIds.includes(activeMainDef.id)

  const claimableMain = MAIN_SAGA_QUESTS.filter(
    (q) => qs.quests[q.id]?.completed && !qs.quests[q.id]?.claimed,
  ).length
  const claimableMilestones = [...MASTERY_QUESTS, ...DISCOVERY_QUESTS].filter(
    (q) => qs.quests[q.id]?.completed && !qs.quests[q.id]?.claimed,
  ).length
  const sealableBagItems = snapshot.gridItems.filter((it) => canSealToArchive(it, sealedIds))
  const tab3BadgeCount = claimableMilestones + sealableBagItems.length

  const rerollCost = 80 + snapshot.level * 10
  const activeContract = qs.activeContract
  const contractBoard = qs.contractBoard ?? []

  const activeBonusChips: string[] = []
  if (archiveBonuses.atkPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.atkPct * 100)}% ATK`)
  if (archiveBonuses.bossDmgPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.bossDmgPct * 100)}% Boss DMG`)
  if (archiveBonuses.maxHpFlat > 0) activeBonusChips.push(`+${archiveBonuses.maxHpFlat} Max HP`)
  if (archiveBonuses.critPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.critPct * 100)}% Crit`)
  if (archiveBonuses.cdrPct > 0) activeBonusChips.push(`-${Math.round(archiveBonuses.cdrPct * 100)}% CDR`)
  if (archiveBonuses.moveSpdPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.moveSpdPct * 100)}% Move`)
  if (archiveBonuses.aspdPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.aspdPct * 100)}% ASPD`)
  if (archiveBonuses.armorPenPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.armorPenPct * 100)}% Armor Pen`)
  if (archiveBonuses.magicFindPct > 0) activeBonusChips.push(`+${Math.round(archiveBonuses.magicFindPct * 100)}% Magic Find`)

  return (
    <ModalFrame
      open={open}
      icon={<ScrollText className="w-5 h-5 text-[#ffd624] drop-shadow-[0_2px_0_#161820]" />}
      title="บันทึกนักผจญภัย · สัญญาออกล่า · คลังสะสม"
      subtitle={`ปิดสัญญาออกล่า ${qs.contractsCompleted} ครั้ง · คลังสะสม ${archiveBonuses.completedShelfIds.length}/${RELIC_ARCHIVE_SHELVES.length} ชั้น`}
      maxWidthClass="max-w-5xl"
      onClose={onClose}
    >
      {/* Stud UI Top Tabs Strip */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#202430] border-b-[3px] border-[#161820]">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('main')}
            className={`stud-btn px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
              tab === 'main' ? 'stud-btn-gold' : 'stud-btn-slate'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>เนื้อเรื่องหลัก</span>
            {claimableMain > 0 && (
              <span className="px-1.5 rounded-full bg-[#ef4444] border border-[#161820] text-white text-[9.5px] font-black">
                {claimableMain}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('contracts')}
            className={`stud-btn px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
              tab === 'contracts' ? 'stud-btn-pink' : 'stud-btn-slate'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>สัญญาออกล่า</span>
            {activeContract?.completed && !activeContract.claimed && (
              <span className="px-1.5 rounded-full bg-[#ffd624] border border-[#161820] text-[#161820] text-[9.5px] font-black">
                !
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('archive')}
            className={`stud-btn px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
              tab === 'archive' ? 'stud-btn-blue' : 'stud-btn-slate'
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>คลังสะสม &amp; เป้าหมาย</span>
            {tab3BadgeCount > 0 && (
              <span className="px-1.5 rounded-full bg-[#4ade80] border border-[#161820] text-[#161820] text-[9.5px] font-black">
                {tab3BadgeCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10.5px] font-mono-code">
          <span className="rounded-[7px] bg-[#1c202a] border-2 border-[#161820] shadow-[0_2px_0_#161820] px-2.5 py-1 text-[#ffd624] font-extrabold">
            {snapshot.gold.toLocaleString()} G
          </span>
          <span className="rounded-[7px] bg-[#1c202a] border-2 border-[#161820] shadow-[0_2px_0_#161820] px-2.5 py-1 text-[#38bdf8] font-extrabold">
            Archive {archiveBonuses.completedShelfIds.length}/{RELIC_ARCHIVE_SHELVES.length}
          </span>
        </div>
      </div>

      {/* TAB 1: MAIN FRONTIER SAGA */}
      {tab === 'main' && (
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-3 p-4 bg-[#262b37] overflow-hidden">
          <div className="md:col-span-5 min-h-0 overflow-y-auto space-y-2 pr-1">
            {MAIN_SAGA_QUESTS.map((q) => {
              const prog = qs.quests[q.id]
              const unlocked = isQuestUnlocked(qs, q)
              const selected = q.id === activeMainDef.id
              const isClaimed = Boolean(prog?.claimed)
              const isReady = Boolean(prog?.completed && !isClaimed)
              const doneSteps = (prog?.objectives ?? []).filter((o) => o.progress >= o.target).length
              const totalSteps = q.objectives.length

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setSelectedMainId(q.id)}
                  className={`w-full text-left rounded-[10px] p-2.5 border-2 transition ${
                    selected
                      ? 'bg-[#333b4d] border-[#ffd624] shadow-[0_3px_0_#161820]'
                      : 'bg-[#1c202a] border-[#161820] shadow-[0_2px_0_#161820] hover:bg-[#242a38]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[12px] font-extrabold text-white stud-text-stroke-sm truncate">
                      {q.title}
                    </span>
                    {isClaimed ? (
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-[#166534] border border-[#161820] text-[#4ade80] text-[9px] font-extrabold shrink-0">
                        DONE
                      </span>
                    ) : isReady ? (
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-[#ffd624] border border-[#161820] text-[#161820] text-[9px] font-black shrink-0">
                        รับรางวัล!
                      </span>
                    ) : !unlocked ? (
                      <Lock className="w-3.5 h-3.5 text-[#64748b] shrink-0" />
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-[#141720] border border-[#161820] font-mono-code text-[9.5px] font-bold text-[#38bdf8] shrink-0">
                        Z{q.zoneId} · Lv.{q.recLevel}+
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px]">
                    <span className="text-[#9aa5bd] font-semibold">
                      {ZONES[q.zoneId]?.name || `Zone ${q.zoneId}`} ({doneSteps}/{totalSteps})
                    </span>
                    {q.rewards.statPts ? (
                      <span className="font-mono-code text-[#ffd624] font-extrabold">
                        +{q.rewards.statPts} Stat Pts
                      </span>
                    ) : null}
                  </div>
                </button>
              )
            })}
          </div>

          <div className="md:col-span-7 min-h-0 overflow-y-auto rpg-slot p-4 flex flex-col justify-between gap-4 border-[3px] border-[#161820] shadow-[0_3px_0_#161820]">
            <div className="space-y-3.5">
              <div className="rounded-[9px] bg-[#1c202a] border-2 border-[#161820] p-3 flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-mono-code font-bold uppercase tracking-wider text-[#ffd624]">
                    ACT {activeMainDef.actNumber} · ZONE {activeMainDef.zoneId} · REC. LV.{activeMainDef.recLevel}+
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-white stud-text-stroke-sm mt-0.5">
                    {activeMainDef.title}
                  </h3>
                  <p className="text-[11.5px] text-[#cfd7e8] mt-1 leading-relaxed">
                    {activeMainDef.summary}
                  </p>
                </div>
                {activeMainProg?.claimed && (
                  <span className="px-2 py-1 rounded-[6px] bg-[#166534] border-2 border-[#161820] text-[#4ade80] text-[10px] font-extrabold shrink-0">
                    สำเร็จแล้ว
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#9aa5bd]">
                  เป้าหมายภารกิจ
                </div>
                {(activeMainProg?.objectives ?? []).map((obj) => {
                  const done = obj.progress >= obj.target
                  const pct = Math.min(100, Math.round((obj.progress / Math.max(1, obj.target)) * 100))
                  return (
                    <div
                      key={obj.id}
                      className={`rounded-[8px] px-3 py-2 border-2 border-[#161820] shadow-[0_2px_0_#161820] ${
                        done ? 'bg-[#1b3329]' : 'bg-[#1c202a]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11.5px] font-bold text-white flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${done ? 'text-[#4ade80]' : 'text-[#475569]'}`}
                          />
                          {obj.label}
                        </span>
                        <span
                          className={`font-mono-code text-[11px] font-extrabold ${
                            done ? 'text-[#4ade80]' : 'text-[#ffd624]'
                          }`}
                        >
                          {obj.progress}/{obj.target}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-[#12151c] border border-[#161820] overflow-hidden">
                        <div
                          className={`h-full transition-all ${done ? 'bg-[#4ade80]' : 'bg-[#38bdf8]'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="space-y-1.5">
                <div className="font-display text-[11px] font-extrabold uppercase tracking-wider text-[#9aa5bd]">
                  รางวัลเมื่อสำเร็จ
                </div>
                <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono-code font-extrabold">
                  {activeMainDef.rewards.xp ? (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#1e3a5f] border-2 border-[#161820] shadow-[0_2px_0_#161820] text-[#7dd3fc]">
                      +{activeMainDef.rewards.xp.toLocaleString()} XP
                    </span>
                  ) : null}
                  {activeMainDef.rewards.gold ? (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#453112] border-2 border-[#161820] shadow-[0_2px_0_#161820] text-[#ffd624]">
                      +{activeMainDef.rewards.gold.toLocaleString()} G
                    </span>
                  ) : null}
                  {activeMainDef.rewards.statPts ? (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#164e32] border-2 border-[#161820] shadow-[0_2px_0_#161820] text-[#4ade80]">
                      +{activeMainDef.rewards.statPts} Stat Pts ถาวร
                    </span>
                  ) : null}
                  {activeMainDef.rewards.rareGearRoll ? (
                    <span className="px-2.5 py-1 rounded-[6px] bg-[#312e81] border-2 border-[#161820] shadow-[0_2px_0_#161820] text-[#c7d2fe]">
                      สุ่มอุปกรณ์ Rare+ ×1
                    </span>
                  ) : null}
                  {activeMainDef.rewards.mats &&
                    Object.entries(activeMainDef.rewards.mats).map(([k, v]) => (
                      <span
                        key={k}
                        className="px-2.5 py-1 rounded-[6px] bg-[#3b1f54] border-2 border-[#161820] shadow-[0_2px_0_#161820] text-[#e9d5ff]"
                      >
                        {MAT_LABELS[k as MaterialKey] || k} ×{v}
                      </span>
                    ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t-2 border-[#161820]">
              <button
                type="button"
                onClick={() => onPingQuestOnAtlas(activeMainDef.id)}
                className="stud-btn stud-btn-blue px-3.5 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>ดูตำแหน่งบนแผนที่</span>
              </button>

              <button
                type="button"
                disabled={!activeMainUnlocked || Boolean(activeMainProg?.claimed)}
                onClick={() => onTogglePinQuest(activeMainDef.id)}
                className={`stud-btn px-3.5 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 disabled:opacity-45 ${
                  activeMainPinned ? 'stud-btn-green' : 'stud-btn-slate'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
                <span>{activeMainPinned ? 'ปักหมุดแล้ว' : 'ปักหมุด Tracker'}</span>
              </button>

              {activeMainProg?.completed && !activeMainProg.claimed && (
                <button
                  type="button"
                  onClick={() => onClaimQuest(activeMainDef.id)}
                  className="stud-btn stud-btn-gold px-4 py-1.5 text-[11.5px] font-extrabold stud-text-stroke-sm ml-auto inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>รับรางวัลทันที</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ENDLESS HUNT CONTRACTS */}
      {tab === 'contracts' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-[#262b37] space-y-3">
          <div className="rpg-slot px-3.5 py-2.5 border-2 border-[#161820] shadow-[0_2px_0_#161820] flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] text-[#cfd7e8] font-semibold">
              เลือกล่าฝูง <b className="text-[#c084fc]">Elite / Apex Mini-Boss</b> ได้ไม่จำกัดรอบ — ติ๊ก{' '}
              <b className="text-[#ffd624]">Apex Juice</b> เพื่ออัปเกรดรางวัล +65% การันตี Rift Key และลุ้น Ward Shard เพิ่ม
            </div>
            <button
              type="button"
              disabled={snapshot.gold < rerollCost}
              onClick={onRerollHuntBoard}
              className="stud-btn stud-btn-blue px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 disabled:opacity-45 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>รีกระดาน ({rerollCost} G)</span>
            </button>
          </div>

          {activeContract && (
            <div className="rounded-[10px] border-[3px] border-[#c084fc] bg-[#2e1e42] p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_3px_0_#161820]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-[5px] bg-[#a855f7] border border-[#161820] text-white text-[9.5px] font-black uppercase">
                    {activeContract.juiced ? 'APEX JUICED ACTIVE' : 'ACTIVE CONTRACT'}
                  </span>
                  <span className="text-[11px] font-mono-code font-bold text-[#e9d5ff]">
                    Zone {activeContract.zoneId} · ({activeContract.targetX}, {activeContract.targetZ})
                  </span>
                </div>
                <div className="font-display text-sm font-extrabold text-white stud-text-stroke-sm">
                  {activeContract.title}
                </div>
                <div className="text-[11px] text-[#e9d5ff] font-semibold">
                  {activeContract.targetNames} — กำจัดแล้ว{' '}
                  <b className="text-[#ffd624] font-mono-code">
                    {activeContract.slainTargets}/{activeContract.totalTargets}
                  </b>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onPingQuestOnAtlas('hunt_contract')}
                  className="stud-btn stud-btn-blue px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>ดูหมุดเป้าหมาย</span>
                </button>
                {activeContract.completed && !activeContract.claimed && (
                  <button
                    type="button"
                    onClick={onClaimHuntContract}
                    className="stud-btn stud-btn-gold px-4 py-1.5 text-[11.5px] font-extrabold stud-text-stroke-sm"
                  >
                    รับรางวัลสัญญา
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {contractBoard.map((offer) => {
              const juiced = Boolean(juicedMap[offer.id])
              const ownedJuiceMat = (snapshot.mats[offer.juiceMat] as number) || 0
              const canAffordGold = snapshot.gold >= offer.goldFee
              const canAffordJuice = !juiced || ownedJuiceMat >= offer.juiceQty
              const busy = Boolean(activeContract && !activeContract.completed)
              return (
                <div
                  key={offer.id}
                  className="rpg-slot p-3.5 flex flex-col justify-between gap-2.5 border-[3px] border-[#161820] shadow-[0_3px_0_#161820]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-[13px] font-extrabold text-white stud-text-stroke-sm">
                        {offer.title}
                      </span>
                      <span className="px-2 py-0.5 rounded-[6px] bg-[#1c202a] border-2 border-[#161820] text-[#38bdf8] text-[9.5px] font-mono-code font-extrabold shrink-0">
                        Z{offer.zoneId} · Lv.{offer.recLevel}+
                      </span>
                    </div>
                    <div className="text-[11px] text-[#cfd7e8] font-semibold flex items-center gap-1.5">
                      <Swords className="w-3.5 h-3.5 text-[#fda4af] shrink-0" />
                      <span>{offer.targetNames}</span>
                    </div>
                    <div className="text-[10.5px] text-[#ffd624] font-bold">
                      รางวัล: {offer.rewardsPreview}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t-2 border-[#161820]">
                    <label className="flex items-center justify-between gap-2 text-[10.5px] cursor-pointer select-none bg-[#1c202a] px-2.5 py-1.5 rounded-[7px] border-2 border-[#161820]">
                      <span className="flex items-center gap-1.5 text-[#fde68a] font-bold">
                        <input
                          type="checkbox"
                          checked={juiced}
                          onChange={(e) =>
                            setJuicedMap((prev) => ({ ...prev, [offer.id]: e.target.checked }))
                          }
                          className="accent-[#ffd624]"
                        />
                        <Flame className="w-3.5 h-3.5 text-[#ffa629]" />
                        <span>Apex Juice (+65% รางวัล · การันตี Rift Key)</span>
                      </span>
                      <span
                        className={`font-mono-code text-[10px] font-extrabold ${
                          ownedJuiceMat >= offer.juiceQty ? 'text-[#4ade80]' : 'text-[#fca5a5]'
                        }`}
                      >
                        {offer.juiceLabel} ({ownedJuiceMat})
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={busy || !canAffordGold || !canAffordJuice}
                      onClick={() => onActivateHuntContract(offer.id, juiced)}
                      className={`stud-btn w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm disabled:opacity-45 ${
                        juiced ? 'stud-btn-orange' : 'stud-btn-pink'
                      }`}
                    >
                      {busy
                        ? 'กำลังดำเนินสัญญาอื่นอยู่'
                        : juiced
                          ? `เปิด Apex Hunt (${offer.goldFee} G + ${offer.juiceLabel})`
                          : `รับสัญญาออกล่า (${offer.goldFee} G)`}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* TAB 3: RELIC ARCHIVE + PROGRESSION MILESTONES (STUD UI MATCHED) */}
      {tab === 'archive' && (
        <div className="flex-1 min-h-0 flex flex-col bg-[#262b37] overflow-hidden">
          {/* Sub-header: Account Bonuses + Clean Pill Switcher */}
          <div className="shrink-0 px-4 pt-3 pb-2.5 border-b-2 border-[#161820] flex flex-wrap items-center justify-between gap-2 bg-[#232834]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setArchiveSubTab('shelves')}
                className={`stud-btn px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
                  archiveSubTab === 'shelves' ? 'stud-btn-gold' : 'stud-btn-slate'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>คลังสะสม ({archiveBonuses.completedShelfIds.length}/{RELIC_ARCHIVE_SHELVES.length})</span>
                {sealableBagItems.length > 0 && (
                  <span className="px-1.5 rounded-full bg-[#4ade80] border border-[#161820] text-[#161820] text-[9px] font-black">
                    +{sealableBagItems.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setArchiveSubTab('milestones')}
                className={`stud-btn px-3 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
                  archiveSubTab === 'milestones' ? 'stud-btn-green' : 'stud-btn-slate'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>เป้าหมายเสริม ({MASTERY_QUESTS.filter((q) => qs.quests[q.id]?.claimed).length}/{MASTERY_QUESTS.length})</span>
                {claimableMilestones > 0 && (
                  <span className="px-1.5 rounded-full bg-[#ffd624] border border-[#161820] text-[#161820] text-[9px] font-black">
                    {claimableMilestones}
                  </span>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeBonusChips.length > 0 ? (
                activeBonusChips.map((chip) => (
                  <span
                    key={chip}
                    className="px-2 py-0.5 rounded-[6px] bg-[#164e32] border-2 border-[#161820] text-[#4ade80] text-[10px] font-mono-code font-extrabold"
                  >
                    {chip}
                  </span>
                ))
              ) : (
                <span className="text-[10.5px] text-[#9aa5bd] font-semibold">
                  สะสมครบแต่ละชั้นเพื่อปลดพลังถาวรทั้งไอดี
                </span>
              )}
            </div>
          </div>

          {/* Sub-tab A: Visual Relic Archive Trophy Shelves */}
          {archiveSubTab === 'shelves' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {RELIC_ARCHIVE_SHELVES.map((shelf) => {
                  const count = shelf.entryIds.filter((id) => sealedSet.has(id)).length
                  const complete = count >= shelf.entryIds.length
                  return (
                    <div
                      key={shelf.id}
                      className={`rpg-slot p-3 border-[3px] shadow-[0_3px_0_#161820] flex flex-col gap-2.5 ${
                        complete ? 'border-[#ffd624]' : 'border-[#161820]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display text-[12.5px] font-extrabold text-white stud-text-stroke-sm">
                            {shelf.title}
                          </div>
                          <div
                            className={`text-[10.5px] font-extrabold ${
                              complete ? 'text-[#ffd624]' : 'text-[#4ade80]'
                            }`}
                          >
                            {complete ? '✓ เปิดใช้งานแล้ว: ' : 'โบนัสถาวร: '}
                            {shelf.bonusLabel}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-[6px] font-mono-code text-[10px] font-extrabold border-2 border-[#161820] shrink-0 ${
                            complete
                              ? 'bg-[#ffd624] text-[#161820]'
                              : 'bg-[#1c202a] text-[#cfd7e8]'
                          }`}
                        >
                          {count}/{shelf.entryIds.length}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        {shelf.entryIds.map((entryId) => {
                          const preview = resolveArchivePreviewItem(entryId)
                          const hasSealed = sealedSet.has(entryId)
                          const bagMatch = !hasSealed
                            ? sealableBagItems.find((it) => getArchiveEntryId(it) === entryId)
                            : undefined

                          return (
                            <button
                              key={entryId}
                              type="button"
                              disabled={!bagMatch}
                              onClick={() => bagMatch && onSealToArchive(bagMatch.uid)}
                              title={
                                hasSealed
                                  ? `${preview.name} (ผนึกแล้ว)`
                                  : bagMatch
                                    ? `คลิกเพื่อผนึก ${bagMatch.name} เข้าคลังสะสม`
                                    : `${preview.name} (ยังไม่ได้สะสม)`
                              }
                              className={`relative rounded-[9px] p-2 border-2 flex flex-col items-center justify-center gap-1 text-center transition ${
                                hasSealed
                                  ? 'bg-[#1d352a] border-[#4ade80] shadow-[0_2px_0_#161820]'
                                  : bagMatch
                                    ? 'bg-[#1e3d2f] border-[#ffd624] shadow-[0_2px_0_#161820] hover:brightness-110 cursor-pointer'
                                    : 'bg-[#181c25] border-[#161820] opacity-60'
                              }`}
                            >
                              {hasSealed && (
                                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#4ade80] border border-[#161820] text-[#161820] flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              )}
                              {bagMatch && (
                                <span className="absolute -top-1.5 right-1 px-1.5 rounded bg-[#ffd624] text-[#161820] text-[8.5px] font-black border border-[#161820]">
                                  ผนึก!
                                </span>
                              )}
                              <div className={hasSealed || bagMatch ? '' : 'grayscale opacity-75'}>
                                <ItemIcon
                                  item={bagMatch ?? preview}
                                  imgClassName="w-9 h-9 object-contain pointer-events-none"
                                  emojiClassName="text-2xl leading-none pointer-events-none"
                                />
                              </div>
                              <span className="text-[9px] font-bold text-[#e2e8f0] leading-tight line-clamp-2">
                                {preview.name}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Sub-tab B: 6 Progression Milestones (Stud UI Cards) */}
          {archiveSubTab === 'milestones' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[...MASTERY_QUESTS, ...DISCOVERY_QUESTS.filter((dq) => isQuestUnlocked(qs, dq))].map((q) => {
                  const prog = qs.quests[q.id]
                  const claimed = Boolean(prog?.claimed)
                  const ready = Boolean(prog?.completed && !claimed)
                  const pinned = qs.pinnedIds.includes(q.id)
                  return (
                    <div
                      key={q.id}
                      className={`rpg-slot p-3.5 border-[3px] shadow-[0_3px_0_#161820] flex flex-col justify-between gap-2.5 ${
                        ready
                          ? 'border-[#ffd624]'
                          : claimed
                            ? 'border-[#4ade80]/60 opacity-80'
                            : 'border-[#161820]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-[13px] font-extrabold text-white stud-text-stroke-sm">
                            {q.title}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {claimed ? (
                              <span className="px-2 py-0.5 rounded-[5px] bg-[#166534] border border-[#161820] text-[#4ade80] text-[9px] font-extrabold">
                                DONE
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onTogglePinQuest(q.id)}
                                  className={`px-2 py-0.5 rounded-[5px] border border-[#161820] text-[9.5px] font-extrabold transition ${
                                    pinned
                                      ? 'bg-[#166534] text-[#4ade80]'
                                      : 'bg-[#1c202a] text-[#38bdf8] hover:brightness-110'
                                  }`}
                                >
                                  {pinned ? 'ปักหมุดแล้ว' : 'ปักหมุด'}
                                </button>
                                <span className="px-2 py-0.5 rounded-[5px] bg-[#1c202a] border border-[#161820] font-mono-code text-[9.5px] font-bold text-[#9aa5bd]">
                                  Lv.{q.recLevel}+
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <p className="text-[11px] text-[#cfd7e8]">{q.summary}</p>
                        <div className="space-y-1.5">
                          {(prog?.objectives ?? []).map((o) => {
                            const done = o.progress >= o.target
                            return (
                              <div
                                key={o.id}
                                className="flex items-center justify-between px-2.5 py-1.5 rounded-[7px] bg-[#1c202a] border-2 border-[#161820] text-[10.5px]"
                              >
                                <span className="font-bold text-white">{o.label}</span>
                                <span
                                  className={`font-mono-code font-extrabold ${
                                    done ? 'text-[#4ade80]' : 'text-[#ffd624]'
                                  }`}
                                >
                                  {o.progress}/{o.target}
                                </span>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t-2 border-[#161820]">
                        <div className="flex flex-wrap gap-1 text-[9.5px] font-mono-code font-extrabold">
                          {q.rewards.xp ? (
                            <span className="px-2 py-0.5 rounded-[5px] bg-[#1e3a5f] border border-[#161820] text-[#7dd3fc]">
                              +{q.rewards.xp} XP
                            </span>
                          ) : null}
                          {q.rewards.mats &&
                            Object.entries(q.rewards.mats).map(([k, v]) => (
                              <span
                                key={k}
                                className="px-2 py-0.5 rounded-[5px] bg-[#3b1f54] border border-[#161820] text-[#e9d5ff]"
                              >
                                {MAT_LABELS[k as MaterialKey] || k} ×{v}
                              </span>
                            ))}
                        </div>
                        {ready && (
                          <button
                            type="button"
                            onClick={() => onClaimQuest(q.id)}
                            className="stud-btn stud-btn-gold px-3.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm shrink-0"
                          >
                            รับรางวัล
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </ModalFrame>
  )
}
