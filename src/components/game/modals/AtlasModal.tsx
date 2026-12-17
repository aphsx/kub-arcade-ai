'use client'

import { Compass, Lock, Navigation, ScrollText, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { WAYSTONES, WORLD_HALF, ZONES } from '@/game/data/zones'
import type { GameUISnapshot, MapLayerFlags } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface AtlasModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onTeleport: (zoneId: number) => void
  onOpenQuests?: () => void
  onDrawMap: (
    canvas: HTMLCanvasElement,
    selectedZoneId: number,
    hoveredZoneId: number,
    layers: MapLayerFlags,
  ) => void
}

export function AtlasModal({
  open,
  snapshot,
  onClose,
  onTeleport,
  onOpenQuests,
  onDrawMap,
}: AtlasModalProps) {
  const [pickedZoneId, setPickedZoneId] = useState<number | null>(null)
  const [hoveredZoneId, setHoveredZoneId] = useState(-1)
  const [layers, setLayers] = useState<MapLayerFlags>({
    resources: true,
    enemies: true,
    waypoints: true,
  })
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const selectedZoneId = pickedZoneId ?? snapshot.currentZone.id

  const handleClose = () => {
    setPickedZoneId(null)
    setHoveredZoneId(-1)
    onClose()
  }

  useEffect(() => {
    if (!open || !canvasRef.current) return
    onDrawMap(canvasRef.current, selectedZoneId, hoveredZoneId, layers)
  }, [open, selectedZoneId, hoveredZoneId, layers, snapshot.revision, onDrawMap])

  const findZoneNearPointer = (ev: React.MouseEvent<HTMLCanvasElement>): number => {
    const mapCanvas = canvasRef.current
    if (!mapCanvas) return -1
    const rect = mapCanvas.getBoundingClientRect()
    const cx = ((ev.clientX - rect.left) / rect.width) * mapCanvas.width
    const cy = ((ev.clientY - rect.top) / rect.height) * mapCanvas.height
    let hit = -1
    let bestD = 32
    WAYSTONES.forEach((ws) => {
      const px = ((ws.x + WORLD_HALF) / (WORLD_HALF * 2)) * mapCanvas.width
      const py = ((ws.z + WORLD_HALF) / (WORLD_HALF * 2)) * mapCanvas.height
      const d = Math.hypot(cx - px, cy - py)
      if (d < bestD) {
        bestD = d
        hit = ws.zoneId
      }
    })
    return hit
  }

  const selZ = ZONES[selectedZoneId] || ZONES[0]
  const selWs = WAYSTONES.find((w) => w.zoneId === selZ.id) ?? WAYSTONES[0]
  const discoveredSet = new Set(snapshot.discoveredWaystones)
  const selUnlocked = selZ.id === 0 || (selWs ? discoveredSet.has(selWs.id) : false)
  const discoveredCount = WAYSTONES.filter((w) => w.zoneId === 0 || discoveredSet.has(w.id)).length
  const px = snapshot.playerX ?? 0
  const pz = snapshot.playerZ ?? 0
  const nearWaystone = WAYSTONES.some(
    (w) => (w.zoneId === 0 || discoveredSet.has(w.id)) && Math.hypot(px - w.x, pz - w.z) <= 9.5,
  )
  const selFee = nearWaystone ? 0 : selWs.costGold

  return (
    <ModalFrame
      open={open}
      onClose={handleClose}
      title="Frontier World Atlas & Waystones"
      subtitle="แผนที่โลกและเครือข่ายเสาวาร์ป · คลิกเลือกโซน · ดับเบิลคลิกเพื่อวาร์ปทันที (ยืนใกล้เสาวาร์ป = ฟรี!)"
      icon={<Compass className="h-4 w-4 text-[#ffd624]" />}
      headerGradient="linear-gradient(180deg, #3b82f6 0%, #1d4ed8 100%)"
      maxWidthClass="max-w-[980px]"
      heightClass="h-[min(88vh,740px,calc(100dvh-1.5rem))]"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y-[3px] divide-[#161820] overflow-y-auto lg:grid-cols-12 lg:divide-x-[3px] lg:divide-y-0 lg:overflow-hidden">
        {/* Left: Interactive World Map */}
        <div className="lg:col-span-7 lg:min-h-0 lg:overflow-hidden p-3.5 bg-[#363c4a]/90 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] shrink-0">
            <div className="flex items-center gap-2 text-[#cfd7e8]">
              <span className="font-display uppercase tracking-wider font-extrabold text-[#ffd624] stud-text-stroke-sm">
                Frontier Map
              </span>
              {nearWaystone && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-[#16a34a] border-2 border-[#161820] text-white font-display text-[9.5px] font-extrabold stud-text-stroke-sm">
                  <Sparkles className="h-3 w-3" />
                  เชื่อมต่อเสาวาร์ป · ฟรี 0 G
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  ['resources', 'Ores'],
                  ['enemies', 'Hostiles'],
                  ['waypoints', 'Waypoints'],
                ] as Array<[keyof MapLayerFlags, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className={`stud-btn px-2.5 py-0.5 text-[10px] font-extrabold stud-text-stroke-sm ${
                    layers[key] ? 'stud-btn-blue' : 'stud-btn-slate opacity-80'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="rpg-slot p-2 flex-1 min-h-0 flex items-center justify-center bg-[#1b1f29]">
            <canvas
              ref={canvasRef}
              width={640}
              height={640}
              style={{ cursor: hoveredZoneId >= 0 ? 'pointer' : 'crosshair' }}
              className="aspect-square max-h-full max-w-full w-auto h-full rounded-[6px] border-2 border-[#161820] block"
              onMouseMove={(ev) => setHoveredZoneId(findZoneNearPointer(ev))}
              onMouseLeave={() => setHoveredZoneId(-1)}
              onClick={(ev) => {
                const hit = findZoneNearPointer(ev)
                if (hit >= 0) setPickedZoneId(hit)
              }}
              onDoubleClick={(ev) => {
                const hit = findZoneNearPointer(ev)
                if (hit >= 0) {
                  const hitWs = WAYSTONES.find((w) => w.zoneId === hit)
                  if (hit === 0 || (hitWs && discoveredSet.has(hitWs.id))) {
                    onTeleport(hit)
                    handleClose()
                  }
                }
              }}
            />
          </div>
        </div>

        {/* Right: Unified Region Inspector & All 9 Waystones */}
        <div className="lg:col-span-5 lg:min-h-0 lg:overflow-hidden flex flex-col bg-[#2f3442]/90">
          {/* Selected Region Card (Sticky Top) */}
          <div className="p-3 shrink-0 border-b-[3px] border-[#161820] bg-[#262b38]">
            <div className="rounded-[10px] border-[3px] border-[#161820] bg-[#242834] overflow-hidden shadow-[0_3px_0_#161820]">
              <div
                className="relative px-3.5 py-2 border-b-[3px] border-[#161820] flex items-center justify-between gap-2 overflow-hidden"
                style={{ background: selZ.color }}
              >
                <div className="stud-bg-pattern pointer-events-none absolute inset-0 opacity-20" />
                <div className="relative z-10 min-w-0">
                  <div className="font-display text-sm font-black tracking-wider uppercase stud-text-stroke-sm truncate">
                    {selZ.name}
                  </div>
                  <div className="text-[11px] font-bold text-white/95 stud-text-stroke-sm truncate">
                    {selZ.th}
                  </div>
                </div>
                <span className="relative z-10 font-mono-code text-[10px] font-extrabold px-2 py-0.5 rounded-[5px] bg-[#161820]/85 border border-white/25 text-[#ffd624] shrink-0">
                  {selZ.tier}
                </span>
              </div>

              <div className="p-2.5 space-y-2">
                <p className="text-[11px] text-[#dce4f5] leading-snug rounded-[7px] border-2 border-[#161820] bg-[#1a1e28] px-2.5 py-1.5">
                  {selZ.desc}
                </p>
                <div className="text-[10px] font-semibold text-[#aeb8cc]">{selZ.hint}</div>
                <button
                  type="button"
                  disabled={!selUnlocked}
                  onClick={() => {
                    if (!selUnlocked) return
                    onTeleport(selZ.id)
                    handleClose()
                  }}
                  className={`stud-btn w-full py-2 text-xs font-extrabold tracking-wide uppercase stud-text-stroke-sm inline-flex items-center justify-center gap-1.5 ${
                    selUnlocked ? 'stud-btn-gold' : 'stud-btn-slate opacity-60 cursor-not-allowed'
                  }`}
                >
                  {selUnlocked ? (
                    <>
                      <Navigation className="h-3.5 w-3.5" />
                      <span>
                        วาร์ปไป {selZ.th} ({selFee > 0 ? `${selFee} G` : 'ฟรี'})
                      </span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>ยังไม่ปลดล็อก — เดินไปใกล้เสา Waystone ในโซนนี้</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Waystone Network List (All 9 Zones) */}
          <div className="p-3 flex-1 min-h-0 overflow-y-auto space-y-1.5">
            <div className="flex items-center justify-between text-[10.5px] pb-0.5">
              <span className="font-display uppercase tracking-[0.12em] text-[#ffd624] font-extrabold stud-text-stroke-sm">
                Waystone Network ({discoveredCount}/{ZONES.length})
              </span>
              <span className="font-mono-code text-[9.5px] text-[#9aa5bd]">
                {nearWaystone ? 'ฟรีทุกเสา!' : 'วาร์ปไกลเสีย Gold'}
              </span>
            </div>
            {ZONES.map((z) => {
              const active = z.id === selZ.id
              const ws = WAYSTONES.find((w) => w.zoneId === z.id)
              const unlocked = z.id === 0 || (ws ? discoveredSet.has(ws.id) : false)
              const fee = nearWaystone ? 0 : (ws?.costGold ?? 0)
              return (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setPickedZoneId(z.id)}
                  onDoubleClick={() => {
                    if (!unlocked) return
                    onTeleport(z.id)
                    handleClose()
                  }}
                  className={`w-full text-left px-3 py-2 rounded-[8px] border-2 border-[#161820] transition flex items-center justify-between cursor-pointer ${
                    active
                      ? 'bg-[#2b3346] ring-2 ring-[#ffe600]'
                      : unlocked
                        ? 'bg-[#222733] hover:bg-[#292f3d]'
                        : 'bg-[#1b1f29] opacity-70 hover:opacity-90'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {unlocked ? (
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-[#161820] shrink-0"
                        style={{ background: z.color }}
                      />
                    ) : (
                      <Lock className="h-3 w-3 text-[#94a3b8] shrink-0" />
                    )}
                    <span className="font-display text-xs font-extrabold truncate text-white stud-text-stroke-sm">
                      Z{z.id} · {z.th}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`font-mono-code text-[9.5px] font-extrabold px-1.5 py-0.5 rounded bg-[#161820] ${
                        fee === 0 ? 'text-[#4ade80]' : 'text-[#ffd624]'
                      }`}
                    >
                      {fee === 0 ? 'FREE' : `${fee}G`}
                    </span>
                    <span className="font-mono-code text-[9.5px] text-[#9aa5bd]">
                      {z.tier.split(' ')[0]} {z.tier.split(' ')[1] || ''}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Clean Footer Shortcut to Dedicated Quest Modal [J] */}
          {onOpenQuests && (
            <div className="p-2.5 shrink-0 border-t-[3px] border-[#161820] bg-[#242834]">
              <button
                type="button"
                onClick={onOpenQuests}
                className="stud-btn stud-btn-gold w-full py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center justify-center gap-1.5"
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span>เปิดหน้าต่างเควส & ใบสั่งเผาของ [J]</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalFrame>
  )
}
