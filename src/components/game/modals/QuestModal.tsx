'use client'

import {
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
import { useState } from 'react'
import { MAIN_SAGA_QUESTS, MASTERY_QUESTS, SCRIP_EXCHANGE_ITEMS } from '@/game/data/quests'
import {
  canFulfillRequisition,
  isItemEligibleForRequisition,
  isQuestUnlocked,
} from '@/game/systems/QuestManager'
import type { GameUISnapshot, MaterialKey } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface QuestModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onClaimQuest: (questId: string) => void
  onTogglePinQuest: (questId: string) => void
  onPingQuestOnAtlas: (questId?: string) => void
  onFulfillRequisition: (reqId: string, selectedUids: string[]) => void
  onRerollRequisitions: () => void
  onExchangeScrip: (exchangeId: string) => void
  onActivateHuntContract: () => void
  onClaimHuntContract: () => void
}

type QuestTab = 'main' | 'requisitions' | 'contracts'

const MAT_LABELS: Partial<Record<MaterialKey, string>> = {
  wood: 'Timber',
  iron: 'Iron',
  rune: 'Rune',
  mythril: 'Mythril',
  core: 'Core',
  arcaneDust: 'Dust',
  reforgeShards: 'Shards',
  stabilizer: 'Stabilizer',
  blessedStabilizer: 'Blessed Stab.',
  dragonwardScroll: 'Dragonward',
  dragonwardShard: 'Ward Shard',
  riftKey: 'Rift Key',
  astralOre: 'Astral Ore',
  herb: 'Herb',
  coral: 'Coral',
  sunstone: 'Sunstone',
  frostcrystal: 'Frost',
  cardExtractor: 'Card Ext.',
  corruptionOrb: 'Corrupt Orb',
  frontierScrip: 'Scrip',
  huntContract: 'Hunt Scroll',
}

export function QuestModal({
  open,
  snapshot,
  onClose,
  onClaimQuest,
  onTogglePinQuest,
  onPingQuestOnAtlas,
  onFulfillRequisition,
  onRerollRequisitions,
  onExchangeScrip,
  onActivateHuntContract,
  onClaimHuntContract,
}: QuestModalProps) {
  const [tab, setTab] = useState<QuestTab>('main')
  const [selectedMainId, setSelectedMainId] = useState<string>(MAIN_SAGA_QUESTS[0].id)
  const [reqSelections, setReqSelections] = useState<Record<string, string[]>>({})

  const qs = snapshot.questSystem
  if (!qs) return null

  const activeMain = MAIN_SAGA_QUESTS.find((q) => q.id === selectedMainId) || MAIN_SAGA_QUESTS[0]
  const activeMainProg = qs.quests[activeMain.id]
  const activeMainUnlocked = isQuestUnlocked(qs, activeMain)
  const rerollCost = 80 + snapshot.level * 10
  const huntFee = 150 + snapshot.level * 15
  const scrip = snapshot.mats.frontierScrip ?? 0

  const toggleReqItem = (reqId: string, uid: string, maxPick: number) => {
    setReqSelections((prev) => {
      const cur = prev[reqId] ?? []
      if (cur.includes(uid)) {
        return { ...prev, [reqId]: cur.filter((x) => x !== uid) }
      }
      if (cur.length >= maxPick) {
        return { ...prev, [reqId]: [...cur.slice(1), uid] }
      }
      return { ...prev, [reqId]: [...cur, uid] }
    })
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      icon={<ScrollText className="h-5 w-5 text-[#ffd624] drop-shadow-[0_2px_0_#161820]" />}
      title="Frontier Quests & Contracts [J]"
      subtitle="เนื้อเรื่องหลัก 8 บท · ใบสั่งเผาของลดเงินเฟ้อ · สัญญาออกล่า Elite ไม่จำกัดรอบ"
      maxWidthClass="max-w-4xl"
      heightClass="h-[min(86vh,calc(100dvh-1.5rem))]"
    >
      <div className="flex flex-col flex-1 min-h-0 bg-[#252a36]">
        {/* Top Tabs */}
        <div className="px-4 py-2.5 border-b-[3px] border-[#161820] bg-[#1e222d] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['main', 'เนื้อเรื่องหลัก (8 Acts)', ScrollText],
                ['requisitions', 'ใบสั่งเผาของ / Requisitions', Flame],
                ['contracts', 'สัญญาออกล่า & เสริม', Crosshair],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`stud-btn px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
                  tab === id ? 'stud-btn-gold' : 'stud-btn-slate'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 font-mono-code text-[10.5px]">
            <span className="px-2 py-1 rounded-[6px] bg-[#2a2f3d] border-2 border-[#161820] text-[#38bdf8] font-extrabold">
              Scrip: {scrip}
            </span>
            <span className="px-2 py-1 rounded-[6px] bg-[#2a2f3d] border-2 border-[#161820] text-[#c084fc] font-extrabold">
              Hunt Scrolls: {snapshot.mats.huntContract ?? 0}
            </span>
          </div>
        </div>

        {/* TAB 1: MAIN SAGA ACTS (2-Column) */}
        {tab === 'main' && (
          <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-0 overflow-hidden">
            <div className="md:col-span-5 border-b md:border-b-0 md:border-r-2 border-[#161820] p-3 space-y-1.5 overflow-y-auto">
              {MAIN_SAGA_QUESTS.map((act) => {
                const prog = qs.quests[act.id]
                const unlocked = isQuestUnlocked(qs, act)
                const isSel = activeMain.id === act.id
                const pinned = qs.pinnedIds.includes(act.id)
                return (
                  <button
                    key={act.id}
                    type="button"
                    onClick={() => setSelectedMainId(act.id)}
                    className={`w-full text-left rpg-slot px-3 py-2 flex items-center justify-between gap-2 transition ${
                      isSel ? 'ring-2 ring-[#ffd624] bg-[#2c3345]' : 'hover:bg-[#2a3040]'
                    } ${!unlocked ? 'opacity-60' : ''}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-code text-[9.5px] font-extrabold px-1.5 py-0.5 rounded bg-[#161820] text-[#ffd624]">
                          Z{act.zoneId} · Lv.{act.recLevel}
                        </span>
                        {pinned && <Pin className="h-3 w-3 text-[#38bdf8] shrink-0" />}
                      </div>
                      <div className="font-display text-xs font-extrabold truncate text-white stud-text-stroke-sm mt-0.5">
                        {act.title}
                      </div>
                    </div>
                    <div className="shrink-0">
                      {prog?.claimed ? (
                        <CheckCircle2 className="h-4 w-4 text-[#4ade80]" />
                      ) : prog?.completed ? (
                        <span className="px-1.5 py-0.5 rounded bg-[#eab308] text-[#161820] font-mono-code text-[9px] font-black">
                          CLAIM
                        </span>
                      ) : !unlocked ? (
                        <Lock className="h-3.5 w-3.5 text-[#94a3b8]" />
                      ) : null}
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="md:col-span-7 p-4 overflow-y-auto space-y-3 bg-[#2a303e]/80">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-code text-[10px] font-bold text-[#ffd624] uppercase">
                    Main Frontier Saga · Zone {activeMain.zoneId} · Rec. Lv.{activeMain.recLevel}
                  </div>
                  <h3 className="font-display text-base font-extrabold text-white stud-text-stroke-sm">
                    {activeMain.title}
                  </h3>
                </div>
                {activeMainProg?.claimed && (
                  <span className="px-2 py-0.5 rounded-[5px] bg-[#16a34a] border-2 border-[#161820] font-display text-[10px] font-extrabold text-white">
                    COMPLETED
                  </span>
                )}
              </div>

              <p className="text-xs text-[#cbd5e1] leading-relaxed">{activeMain.summary}</p>

              {/* Objectives */}
              <div className="rpg-slot p-3 space-y-2">
                <div className="font-display text-[11px] font-extrabold uppercase text-[#93c5fd] stud-text-stroke-sm">
                  ภารกิจย่อย
                </div>
                {activeMainProg?.objectives.map((obj) => {
                  const done = obj.progress >= obj.target
                  return (
                    <div key={obj.id} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={done ? 'text-[#4ade80] font-bold line-through' : 'text-white font-semibold'}>
                          {obj.label}
                        </span>
                        <span className="font-mono-code text-[10.5px] font-extrabold text-[#ffd624]">
                          {obj.progress}/{obj.target}
                        </span>
                      </div>
                      <div className="h-1.5 rounded bg-[#161820] overflow-hidden">
                        <div
                          className={`h-full ${done ? 'bg-[#4ade80]' : 'bg-[#38bdf8]'}`}
                          style={{ width: `${Math.min(100, (obj.progress / Math.max(1, obj.target)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Rewards */}
              <div className="rpg-slot p-3 space-y-2">
                <div className="font-display text-[11px] font-extrabold uppercase text-[#ffd624] stud-text-stroke-sm">
                  ของรางวัล
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono-code text-[10.5px]">
                  {activeMain.rewards.statPts && (
                    <span className="px-2 py-0.5 rounded bg-[#422006] border-2 border-[#f59e0b] text-[#ffd624] font-extrabold">
                      +{activeMain.rewards.statPts} Stat Pts
                    </span>
                  )}
                  {activeMain.rewards.gold && (
                    <span className="px-2 py-0.5 rounded bg-[#1e222d] border border-[#161820] text-[#fde68a] font-bold">
                      +{activeMain.rewards.gold} G
                    </span>
                  )}
                  {activeMain.rewards.xp && (
                    <span className="px-2 py-0.5 rounded bg-[#1e222d] border border-[#161820] text-[#7dd3fc] font-bold">
                      +{activeMain.rewards.xp.toLocaleString()} XP
                    </span>
                  )}
                  {activeMain.rewards.rareGearRoll && (
                    <span className="px-2 py-0.5 rounded bg-[#1e222d] border border-[#161820] text-[#38bdf8] font-bold">
                      Rare Gear Roll
                    </span>
                  )}
                  {activeMain.rewards.mats &&
                    Object.entries(activeMain.rewards.mats).map(([k, v]) => (
                      <span
                        key={k}
                        className="px-2 py-0.5 rounded bg-[#1e222d] border border-[#161820] text-[#c084fc] font-bold"
                      >
                        +{v} {MAT_LABELS[k as MaterialKey] || k}
                      </span>
                    ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onPingQuestOnAtlas(activeMain.id)}
                  className="stud-btn stud-btn-blue px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  <span>ดูตำแหน่งบนแผนที่</span>
                </button>
                {activeMainUnlocked && !activeMainProg?.claimed && (
                  <button
                    type="button"
                    onClick={() => onTogglePinQuest(activeMain.id)}
                    className="stud-btn stud-btn-slate px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
                  >
                    <Pin className="h-3.5 w-3.5" />
                    <span>{qs.pinnedIds.includes(activeMain.id) ? 'เลิกปักหมุด' : 'ปักหมุด'}</span>
                  </button>
                )}
                {activeMainProg?.completed && !activeMainProg.claimed && (
                  <button
                    type="button"
                    onClick={() => onClaimQuest(activeMain.id)}
                    className="stud-btn stud-btn-gold px-4 py-1.5 text-xs font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>รับรางวัล</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ENDLESS ANTI-INFLATION REQUISITIONS + SCRIP EXCHANGE */}
        {tab === 'requisitions' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#cbd5e1]">
                เผาแร่/อุปกรณ์/การ์ดที่ไม่ใช้เพื่อรับ <strong className="text-[#38bdf8]">Frontier Scrip</strong>, Keys และ Orbs (ไม่จำกัดรอบ · เสร็จแล้วสุ่มใบใหม่ทันที · ข้ามไอเทมที่ล็อกไว้เสมอ)
              </div>
              <button
                type="button"
                disabled={snapshot.gold < rerollCost}
                onClick={onRerollRequisitions}
                className={`stud-btn px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5 ${
                  snapshot.gold >= rerollCost ? 'stud-btn-blue' : 'stud-btn-slate opacity-60'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reroll Board ({rerollCost} G)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {qs.requisitions.map((order) => {
                const pickedUids = reqSelections[order.id] ?? []
                const burnCount = order.gearBurn?.count ?? order.cardBurnCount ?? 0
                const eligibleItems =
                  burnCount > 0
                    ? snapshot.gridItems.filter((it) => isItemEligibleForRequisition(it, order))
                    : []
                const ready = canFulfillRequisition(
                  { ...snapshot, mats: snapshot.mats, gridItems: snapshot.gridItems } as never,
                  order,
                  pickedUids,
                )
                return (
                  <div key={order.id} className="rpg-slot p-3 flex flex-col justify-between gap-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-extrabold text-white stud-text-stroke-sm">
                          {order.title}
                        </span>
                        <span className="font-mono-code text-[9.5px] font-extrabold px-1.5 py-0.5 rounded bg-[#161820] text-[#38bdf8]">
                          T{order.tier}
                        </span>
                      </div>

                      {/* Burn Requirements */}
                      <div className="flex flex-wrap gap-1 font-mono-code text-[10px]">
                        {order.killTarget && (
                          <span
                            className={`px-1.5 py-0.5 rounded border border-[#161820] ${
                              order.killTarget.progress >= order.killTarget.target
                                ? 'bg-[#14532d] text-[#4ade80]'
                                : 'bg-[#1e222d] text-[#fda4af]'
                            }`}
                          >
                            {order.killTarget.label}: {order.killTarget.progress}/{order.killTarget.target}
                          </span>
                        )}
                        {order.matCosts &&
                          Object.entries(order.matCosts).map(([k, need]) => {
                            const have = snapshot.mats[k as MaterialKey] ?? 0
                            const ok = have >= (need ?? 0)
                            return (
                              <span
                                key={k}
                                className={`px-1.5 py-0.5 rounded border border-[#161820] ${
                                  ok ? 'bg-[#1e222d] text-[#cbd5e1]' : 'bg-[#3a1620] text-[#ff8aa1]'
                                }`}
                              >
                                {MAT_LABELS[k as MaterialKey] || k} {have}/{need}
                              </span>
                            )
                          })}
                        {order.gearBurn && (
                          <span className="px-1.5 py-0.5 rounded bg-[#2e1065] border border-[#161820] text-[#e9d5ff]">
                            เผาอุปกรณ์ {order.gearBurn.minRarity.toUpperCase()}+
                            {order.gearBurn.minPlus ? ` (+${order.gearBurn.minPlus}+)` : ''} ×{order.gearBurn.count}
                          </span>
                        )}
                        {order.cardBurnCount && (
                          <span className="px-1.5 py-0.5 rounded bg-[#2e1065] border border-[#161820] text-[#fde68a]">
                            เผา Soul Card ×{order.cardBurnCount}
                          </span>
                        )}
                      </div>

                      {/* Inline Unlocked Item Picker */}
                      {burnCount > 0 && (
                        <div className="pt-1">
                          {eligibleItems.length === 0 ? (
                            <div className="text-[10px] text-[#94a3b8]">
                              ไม่มีไอเทมที่ปลดล็อกและตรงเงื่อนไขในกระเป๋า
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1 max-h-[56px] overflow-y-auto">
                              {eligibleItems.slice(0, 8).map((it) => {
                                const picked = pickedUids.includes(it.uid)
                                return (
                                  <button
                                    key={it.uid}
                                    type="button"
                                    onClick={() => toggleReqItem(order.id, it.uid, burnCount)}
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border transition ${
                                      picked
                                        ? 'bg-[#eab308] text-[#161820] border-[#161820]'
                                        : 'bg-[#1e222d] text-[#cbd5e1] border-[#334155]'
                                    }`}
                                  >
                                    {it.name}
                                    {it.plus > 0 ? ` +${it.plus}` : ''}
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Rewards */}
                      <div className="flex flex-wrap gap-1 pt-1 border-t border-[#161820]/60 font-mono-code text-[10px]">
                        <span className="text-[#38bdf8] font-bold">+{order.rewards.frontierScrip} Scrip</span>
                        <span className="text-[#93c5fd]">· +{order.rewards.xp} XP</span>
                        {Object.entries(order.rewards.mats).map(([k, v]) => (
                          <span key={k} className="text-[#ffd624] font-bold">
                            · +{v} {MAT_LABELS[k as MaterialKey] || k}
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => {
                        onFulfillRequisition(order.id, pickedUids)
                        setReqSelections((prev) => ({ ...prev, [order.id]: [] }))
                      }}
                      className={`stud-btn w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm ${
                        ready ? 'stud-btn-green' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      {ready ? 'ส่งมอบ & รับรางวัล' : 'วัตถุดิบ/เงื่อนไขไม่ครบ'}
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Frontier Scrip Exchange */}
            <div className="rpg-frame p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                  Frontier Scrip Exchange (Utility Only — Zero Gold Print)
                </span>
                <span className="font-mono-code text-xs font-extrabold text-[#38bdf8]">
                  มีอยู่: {scrip} Scrip
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {SCRIP_EXCHANGE_ITEMS.map((ex) => {
                  const can = scrip >= ex.scripCost
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      disabled={!can}
                      onClick={() => onExchangeScrip(ex.id)}
                      title={ex.desc}
                      className={`stud-btn p-2 text-center flex flex-col items-center gap-0.5 ${
                        can ? 'stud-btn-blue' : 'stud-btn-slate opacity-55'
                      }`}
                    >
                      <span className="font-display text-[10.5px] font-extrabold stud-text-stroke-sm">
                        {ex.label}
                      </span>
                      <span className="font-mono-code text-[9.5px] text-[#ffd624] font-extrabold">
                        {ex.scripCost} Scrip
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: HUNT CONTRACTS & 6 MASTERY QUESTS */}
        {tab === 'contracts' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Layer 3: Hunt Contract Card */}
            <div className="rpg-frame p-3.5 space-y-2.5 bg-[#241b35]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Swords className="h-4 w-4 text-[#c084fc]" />
                  <div>
                    <div className="font-display text-sm font-extrabold text-white stud-text-stroke-sm">
                      Hunt Contracts (สัญญาออกล่า Elite ไม่จำกัดรอบ)
                    </div>
                    <div className="text-[10.5px] text-[#cbd5e1]">
                      เรียกฝูง Elite / Mini-Boss พิเศษในโซนตามเลเวลของคุณ — ดรอป Shards, การ์ด และโอกาสรับ Corruption Orb
                    </div>
                  </div>
                </div>
                <span className="font-mono-code text-[10.5px] text-[#e9d5ff] font-bold">
                  สำเร็จแล้ว: {qs.contractsCompleted}
                </span>
              </div>

              {qs.activeContract ? (
                <div className="rpg-slot p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                      {qs.activeContract.title} (Zone {qs.activeContract.zoneId})
                    </div>
                    <div className="font-mono-code text-[10.5px] text-[#cbd5e1]">
                      {qs.activeContract.targetNames}: {qs.activeContract.slainTargets}/
                      {qs.activeContract.totalTargets}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onPingQuestOnAtlas(qs.activeContract!.id)}
                      className="stud-btn stud-btn-blue px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      <span>ดูบนแผนที่</span>
                    </button>
                    {qs.activeContract.completed && !qs.activeContract.claimed && (
                      <button
                        type="button"
                        onClick={onClaimHuntContract}
                        className="stud-btn stud-btn-gold px-3.5 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm"
                      >
                        รับรางวัลสัญญา
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={(snapshot.mats.huntContract ?? 0) < 1 || snapshot.gold < huntFee}
                  onClick={onActivateHuntContract}
                  className={`stud-btn px-4 py-2 text-xs font-extrabold stud-text-stroke-sm ${
                    (snapshot.mats.huntContract ?? 0) >= 1 && snapshot.gold >= huntFee
                      ? 'stud-btn-pink'
                      : 'stud-btn-slate opacity-60'
                  }`}
                >
                  เปิดสัญญาออกล่า (1 Hunt Scroll + {huntFee} G)
                </button>
              )}
            </div>

            {/* Layer 1B: 6 Mastery Quests */}
            <div className="space-y-2">
              <div className="font-display text-xs font-extrabold uppercase tracking-wider text-[#38bdf8] stud-text-stroke-sm">
                Mastery & Economy Quests (ครั้งเดียว — รางวัล Catalyst/Keys)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {MASTERY_QUESTS.map((mq) => {
                  const prog = qs.quests[mq.id]
                  const pinned = qs.pinnedIds.includes(mq.id)
                  return (
                    <div key={mq.id} className="rpg-slot p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-extrabold text-white stud-text-stroke-sm">
                          {mq.title}
                        </span>
                        {prog?.claimed ? (
                          <CheckCircle2 className="h-4 w-4 text-[#4ade80] shrink-0" />
                        ) : (
                          <button
                            type="button"
                            onClick={() => onTogglePinQuest(mq.id)}
                            className="text-[10px] font-bold text-[#38bdf8] hover:underline"
                          >
                            {pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}
                          </button>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[#cbd5e1]">{mq.summary}</div>
                      <div className="space-y-0.5 font-mono-code text-[10px]">
                        {prog?.objectives.map((o) => (
                          <div key={o.id} className="flex justify-between text-[#94a3b8]">
                            <span>{o.label}</span>
                            <span className={o.progress >= o.target ? 'text-[#4ade80] font-bold' : 'text-[#ffd624]'}>
                              {o.progress}/{o.target}
                            </span>
                          </div>
                        ))}
                      </div>
                      {prog?.completed && !prog.claimed && (
                        <button
                          type="button"
                          onClick={() => onClaimQuest(mq.id)}
                          className="stud-btn stud-btn-gold w-full py-1 text-[11px] font-extrabold stud-text-stroke-sm"
                        >
                          รับรางวัล
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalFrame>
  )
}
