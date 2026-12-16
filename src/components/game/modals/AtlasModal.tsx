'use client'

import { Compass } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { QUEST_CHAIN } from '@/game/data/quests'
import { WORLD_HALF, ZONES } from '@/game/data/zones'
import type { GameUISnapshot, MapLayerFlags } from '@/game/types'
import { ModalFrame } from './ModalFrame'

interface AtlasModalProps {
  open: boolean
  snapshot: GameUISnapshot
  onClose: () => void
  onTeleport: (zoneId: number) => void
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
  onDrawMap,
}: AtlasModalProps) {
  const [pickedZoneId, setPickedZoneId] = useState<number | null>(null)
  const [hoveredZoneId, setHoveredZoneId] = useState(-1)
  const [drawerTab, setDrawerTab] = useState<'region' | 'quests'>('region')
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
    ZONES.forEach((z) => {
      const px = ((z.spawn.x + WORLD_HALF) / (WORLD_HALF * 2)) * mapCanvas.width
      const py = ((z.spawn.z + WORLD_HALF) / (WORLD_HALF * 2)) * mapCanvas.height
      const d = Math.hypot(cx - px, cy - py)
      if (d < bestD) {
        bestD = d
        hit = z.id
      }
    })
    return hit
  }

  const selZ = ZONES[selectedZoneId] || ZONES[0]

  return (
    <ModalFrame
      open={open}
      onClose={handleClose}
      title="Atlas of the Frontier"
      subtitle="คลิกที่หมุดดินแดนบนแผนที่เพื่อดูรายละเอียดหรือวาร์ปเดินทางทันที"
      icon={<Compass className="h-4 w-4 text-[#c084fc]" />}
      headerGradient="linear-gradient(180deg, #a64dff 0%, #6818cc 100%)"
      maxWidthClass="max-w-5xl"
      heightClass="h-[min(90vh,calc(100dvh-1.5rem))]"
    >
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
        {/* Left: Interactive World Map */}
        <div className="lg:col-span-7 lg:min-h-0 lg:overflow-y-auto p-4 bg-[#363c4a]/90 flex flex-col gap-2.5 border-b-[3px] lg:border-b-0 lg:border-r-[3px] border-[#161820]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
            <div className="flex items-center gap-2 text-[#c8d0e0]">
              <span className="font-display uppercase tracking-wider font-extrabold stud-text-stroke-sm">
                Frontier Cartography
              </span>
              <span className="text-[#8f99b0]">·</span>
              <span className="text-[#b4bed4]">คลิกหมุดเพื่อเลือก · ดับเบิลคลิกเพื่อวาร์ป</span>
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
                  className={`px-2 py-0.5 text-[10px] font-mono-code ${
                    layers[key] ? 'rpg-btn-brass font-bold' : 'rpg-btn-iron'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="parchment-frame p-1.5 flex-1 flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={560}
              height={480}
              style={{ cursor: hoveredZoneId >= 0 ? 'pointer' : 'crosshair' }}
              className="w-full h-auto max-h-[450px] block"
              onMouseMove={(ev) => setHoveredZoneId(findZoneNearPointer(ev))}
              onMouseLeave={() => setHoveredZoneId(-1)}
              onClick={(ev) => {
                const hit = findZoneNearPointer(ev)
                if (hit >= 0) {
                  setPickedZoneId(hit)
                  setDrawerTab('region')
                }
              }}
              onDoubleClick={(ev) => {
                const hit = findZoneNearPointer(ev)
                if (hit >= 0) {
                  onTeleport(hit)
                  handleClose()
                }
              }}
            />
          </div>
        </div>

        {/* Right: Region Inspector & Quest Chronicle Drawer */}
        <div className="lg:col-span-5 lg:min-h-0 lg:overflow-y-auto flex flex-col bg-[#2f3442]/90">
          <div className="flex shrink-0 border-b-[3px] border-[#161820] bg-[#242834]">
            <button
              type="button"
              onClick={() => setDrawerTab('region')}
              className={`flex-1 py-2.5 text-[11px] font-display uppercase tracking-wider font-extrabold cursor-pointer ${
                drawerTab === 'region'
                  ? 'bg-[#ffd624] stud-text-stroke-sm border-r-[3px] border-[#161820]'
                  : 'text-[#b4bed4] hover:text-white border-r-[3px] border-[#161820]'
              }`}
            >
              Region &amp; Waypoint
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('quests')}
              className={`flex-1 py-2.5 text-[11px] font-display uppercase tracking-wider font-extrabold cursor-pointer ${
                drawerTab === 'quests'
                  ? 'bg-[#ffd624] stud-text-stroke-sm'
                  : 'text-[#b4bed4] hover:text-white'
              }`}
            >
              Quest Chronicle
            </button>
          </div>

          <div className="p-4 flex-1 overflow-y-auto space-y-3">
            {drawerTab === 'region' ? (
              <>
                <div className="rpg-slot p-3.5 space-y-2.5" style={{ borderLeft: `3px solid ${selZ.color}` }}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div
                        className="font-display text-sm font-bold tracking-wider uppercase"
                        style={{ color: selZ.color }}
                      >
                        {selZ.name}
                      </div>
                      <div className="text-xs font-semibold text-[#f3ead8] mt-0.5">{selZ.th}</div>
                    </div>
                    <span className="font-mono-code text-[10px] px-2 py-0.5 rounded-sm bg-[#12100e] border border-[#b89862]/30 text-[#d6cbb8]">
                      {selZ.tier}
                    </span>
                  </div>
                  <p className="max-h-[96px] overflow-y-auto pr-1 text-[11.5px] text-[#c8bba6] leading-relaxed">
                    {selZ.desc}
                  </p>
                  <div className="text-[10.5px] text-[#a89b86] pt-1 border-t border-[#b89862]/15">
                    {selZ.hint}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onTeleport(selZ.id)
                      handleClose()
                    }}
                    className="rpg-btn-brass w-full py-2 text-xs font-extrabold tracking-wide uppercase"
                  >
                    Fast Travel สู่ {selZ.name}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[10px] font-display uppercase tracking-[0.16em] text-[#9e9384] font-bold">
                    Discovered Waypoints ({ZONES.length})
                  </div>
                  {ZONES.map((z) => (
                    <button
                      key={z.id}
                      type="button"
                      onClick={() => setPickedZoneId(z.id)}
                      className={`w-full text-left px-3 py-2 rounded-sm border transition flex items-center justify-between cursor-pointer ${
                        z.id === selZ.id
                          ? 'border-[#cfa969]/70 bg-[#241f18]'
                          : 'border-[#b89862]/15 bg-[#14110e] hover:border-[#b89862]/45'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2 h-2 rotate-45 shrink-0" style={{ background: z.color }} />
                        <span className="text-xs font-semibold text-[#efe8dc] truncate">{z.th}</span>
                      </div>
                      <span className="font-mono-code text-[9.5px] text-[#9e9384] shrink-0">
                        {z.tier}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <div className="text-[10px] font-display uppercase tracking-[0.16em] text-[#cfa969] font-bold">
                  Main Frontier Chronicle
                </div>
                {QUEST_CHAIN.map((q, i) => {
                  const done = i < snapshot.questIndex
                  const active = i === snapshot.questIndex
                  const cur = Math.min(q.target, snapshot.questCounts[q.key] || 0)
                  return (
                    <div
                      key={q.id}
                      className={`rpg-slot p-3 space-y-1 ${
                        active
                          ? 'border-[#cfa969]/80 bg-[#221c14]'
                          : done
                            ? 'opacity-60'
                            : 'opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11.5px] font-semibold ${
                            active
                              ? 'text-[#f5efe4]'
                              : done
                                ? 'text-[#7ee2b4] line-through'
                                : 'text-[#b8ab96]'
                          }`}
                        >
                          {i + 1}. {q.title}
                        </span>
                        <span
                          className={`font-mono-code text-[10px] shrink-0 ${
                            active
                              ? 'text-[#f2d69b] font-bold'
                              : done
                                ? 'text-[#7ee2b4]'
                                : 'text-[#8a7f70]'
                          }`}
                        >
                          {done ? 'DONE' : `${cur}/${q.target}`}
                        </span>
                      </div>
                      {active && <div className="text-[10.5px] text-[#a89b86]">{q.hint}</div>}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  )
}
