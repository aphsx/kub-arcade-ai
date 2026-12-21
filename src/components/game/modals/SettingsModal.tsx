'use client'

import {
  Activity,
  Download,
  Gamepad2,
  Keyboard,
  MonitorSmartphone,
  RotateCcw,
  Settings,
  Sliders,
  Upload,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useRef, useState } from 'react'
import type { QualitySetting } from '@/game/rendering/qualityTier'
import type { AudioVolumes } from '@/game/systems/audio'
import { ModalFrame } from './ModalFrame'

export type ControlModeSetting = 'auto' | 'desktop' | 'touch'
export type TouchScaleSetting = 0.85 | 1 | 1.15
/** auto = phones/tablets (touch) -> isometric, keyboard + mouse -> third person */
export type CameraPrefSetting = 'auto' | 'isometric' | 'third_person'

export interface GameSettings {
  controlMode: ControlModeSetting
  touchScale: TouchScaleSetting
  cameraPref: CameraPrefSetting
  showPerfStats: boolean
  /** auto = High on desktops/laptops, Balanced on phones and tablets (iPad) */
  graphicsQuality: QualitySetting
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  controlMode: 'auto',
  touchScale: 1,
  cameraPref: 'auto',
  showPerfStats: false,
  graphicsQuality: 'auto',
}

const GRAPHICS_QUALITY_OPTIONS: Array<{ id: QualitySetting; label: string; sub: string }> = [
  { id: 'auto', label: 'Auto', sub: 'PC = High · iPad/มือถือ = Balanced' },
  { id: 'high', label: 'High', sub: 'ภาพเต็มเหมือนเดิม' },
  { id: 'balanced', label: 'Balanced', sub: 'ภาพเท่าเดิม ความละเอียดลดนิด เครื่องเย็นกว่า' },
  { id: 'low', label: 'Low', sub: 'เน้นลื่น/ประหยัดแบต' },
]

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  settings: GameSettings
  effectiveTouchMode: boolean
  soundEnabled: boolean
  audioVolumes?: AudioVolumes
  cameraZoom: number
  onUpdateSettings: (patch: Partial<GameSettings>) => void
  onToggleSound: () => void
  onChangeAudioVolumes?: (patch: Partial<AudioVolumes>) => void
  onChangeZoom: (zoom: number) => void
  onResetZoom: () => void
  onExportSaveJson?: () => string | null
  onImportSaveJson?: (raw: string) => boolean
}

const CONTROL_MODE_OPTIONS: Array<{
  id: ControlModeSetting
  label: string
  sub: string
  icon: typeof MonitorSmartphone
}> = [
  {
    id: 'auto',
    label: 'อัตโนมัติ',
    sub: 'ตรวจจับ PC / iPad เอง',
    icon: MonitorSmartphone,
  },
  {
    id: 'desktop',
    label: 'คีย์บอร์ด + เมาส์',
    sub: 'ซ่อนจอยสติกเสมอ',
    icon: Keyboard,
  },
  {
    id: 'touch',
    label: 'จอยสติก / iPad',
    sub: 'แสดงจอย + ปุ่มตี',
    icon: Gamepad2,
  },
]

const CAMERA_PREF_OPTIONS: Array<{ id: CameraPrefSetting; label: string; sub: string }> = [
  { id: 'auto', label: 'อัตโนมัติ', sub: 'จอสัมผัส = Isometric · PC = 3rd Person' },
  { id: 'isometric', label: 'Isometric', sub: 'มุมสูง เห็นรอบตัว ล็อกเป้าง่าย' },
  { id: 'third_person', label: '3rd Person', sub: 'กล้องตามหลัง · ลากนิ้ว/เมาส์หมุนกล้อง' },
]

const SCALE_OPTIONS: Array<{ value: TouchScaleSetting; label: string }> = [
  { value: 0.85, label: 'เล็ก 85%' },
  { value: 1, label: 'ปกติ 100%' },
  { value: 1.15, label: 'ใหญ่ 115%' },
]

export function SettingsModal({
  open,
  onClose,
  settings,
  effectiveTouchMode,
  soundEnabled,
  audioVolumes,
  cameraZoom,
  onUpdateSettings,
  onToggleSound,
  onChangeAudioVolumes,
  onChangeZoom,
  onResetZoom,
  onExportSaveJson,
  onImportSaveJson,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [saveNotice, setSaveNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const handleExportSave = () => {
    const json = onExportSaveJson?.()
    if (!json) {
      setSaveNotice({ ok: false, text: 'ไม่พบข้อมูลเซฟให้ส่งออก' })
      return
    }
    try {
      const blob = new Blob([json], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `riftborn-save-v2-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      setSaveNotice({ ok: true, text: 'ส่งออกไฟล์เซฟ (.json) สำเร็จ!' })
    } catch {
      setSaveNotice({ ok: false, text: 'ไม่สามารถดาวน์โหลดไฟล์เซฟได้' })
    }
  }

  const handleImportFile = async (file: File | null) => {
    if (!file) return
    try {
      const raw = await file.text()
      const ok = onImportSaveJson?.(raw) ?? false
      setSaveNotice(
        ok
          ? { ok: true, text: 'นำเข้าไฟล์เซฟสำเร็จ! ตัวละครและไอเทมถูกโหลดแล้ว' }
          : { ok: false, text: 'ไฟล์เซฟไม่ถูกต้องหรือไม่รองรับ (ต้องเป็น SAVE_SCHEMA_VERSION v2)' },
      )
    } catch {
      setSaveNotice({ ok: false, text: 'อ่านไฟล์เซฟไม่สำเร็จ' })
    }
  }
  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="ตั้งค่าเกม"
      subtitle="การควบคุม (PC / iPad) · เสียง · ระยะกล้อง"
      icon={<Settings className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />}
      headerGradient="linear-gradient(180deg, #64748b 0%, #334155 100%)"
      maxWidthClass="max-w-xl"
      heightClass="h-[min(80vh,calc(100dvh-1.5rem))]"
    >
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#232834]">
        {/* Section 1: Control Mode */}
        <section className="rpg-frame p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gamepad2 className="h-4 w-4 text-[#3df24c] drop-shadow-[0_2px_0_#161820]" />
              <h2 className="font-display text-sm font-extrabold text-white stud-text-stroke-sm">
                โหมดการควบคุม (PC / iPad)
              </h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded-[5px] border-2 border-[#161820] font-mono-code text-[10px] font-extrabold stud-text-stroke-sm ${
                effectiveTouchMode ? 'bg-[#16a34a] text-white' : 'bg-[#3b4252] text-[#cfd7e8]'
              }`}
            >
              {effectiveTouchMode ? 'จอยสติก: เปิดอยู่' : 'จอยสติก: ปิดอยู่'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {CONTROL_MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon
              const active = settings.controlMode === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ controlMode: opt.id })}
                  className={`stud-btn p-2.5 flex flex-col items-center text-center gap-1 ${
                    active ? 'stud-btn-green ring-2 ring-[#ffd624]' : 'stud-btn-slate'
                  }`}
                >
                  <Icon className="h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />
                  <span className="font-display text-xs font-extrabold stud-text-stroke-sm">
                    {opt.label}
                  </span>
                  <span className="text-[10px] text-white/85 leading-tight">{opt.sub}</span>
                </button>
              )
            })}
          </div>

          {/* Camera scheme */}
          <div className="pt-2 border-t-2 border-[#161820]/60 space-y-2">
            <div className="text-xs font-bold text-[#e2e8f0]">มุมกล้อง (กด [P] สลับได้ในเกม)</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {CAMERA_PREF_OPTIONS.map((opt) => {
                const active = settings.cameraPref === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ cameraPref: opt.id })}
                    className={`stud-btn p-2 flex flex-col items-center text-center gap-0.5 ${
                      active ? 'stud-btn-green ring-2 ring-[#ffd624]' : 'stud-btn-slate'
                    }`}
                  >
                    <span className="font-display text-xs font-extrabold stud-text-stroke-sm">{opt.label}</span>
                    <span className="text-[10px] text-white/85 leading-tight">{opt.sub}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Touch Controls Fine-Tuning */}
          <div className="pt-2 border-t-2 border-[#161820]/60">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#e2e8f0]">
                <Sliders className="h-3.5 w-3.5 text-[#ffd624]" />
                <span>ขนาดจอยและปุ่ม (iPad / มือถือ)</span>
              </div>
              <div className="flex items-center gap-1.5">
                {SCALE_OPTIONS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => onUpdateSettings({ touchScale: s.value })}
                    className={`stud-btn px-2.5 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm ${
                      settings.touchScale === s.value ? 'stud-btn-blue' : 'stud-btn-slate'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Audio & Camera */}
        <section className="rpg-frame p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[#38bdf8] drop-shadow-[0_2px_0_#161820]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#ff4769] drop-shadow-[0_2px_0_#161820]" />
              )}
              <div>
                <div className="font-display text-xs font-extrabold text-white stud-text-stroke-sm">
                  เสียงเอฟเฟกต์ (SFX)
                </div>
                <div className="text-[10.5px] text-[#94a3b8]">คีย์ลัด [M]</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className={`stud-btn px-3 py-1.5 text-xs font-extrabold stud-text-stroke-sm min-w-[84px] ${
                soundEnabled ? 'stud-btn-green' : 'stud-btn-pink'
              }`}
            >
              {soundEnabled ? 'เปิดเสียง' : 'ปิดเสียง'}
            </button>
          </div>

          {audioVolumes && onChangeAudioVolumes && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t-2 border-[#161820]/60">
              {(
                [
                  ['master', 'Master', audioVolumes.master],
                  ['sfx', 'SFX', audioVolumes.sfx],
                  ['music', 'Ambience', audioVolumes.music],
                ] as const
              ).map(([key, label, val]) => (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px] font-mono-code text-[#cbd5e1]">
                    <span className="font-bold">{label}</span>
                    <span className="text-[#ffd624] font-extrabold">{Math.round(val * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(val * 100)}
                    onChange={(e) => onChangeAudioVolumes({ [key]: Number(e.target.value) / 100 })}
                    className="w-full accent-[#38bdf8] cursor-pointer"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="pt-2 border-t-2 border-[#161820]/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#e2e8f0]">
                <ZoomIn className="h-3.5 w-3.5 text-[#ffd624]" />
                <span>ระยะซูมกล้อง</span>
                <span className="font-mono-code text-[11px] text-[#ffd624]">
                  {Math.round(cameraZoom)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeZoom(cameraZoom - 3)}
                  className="stud-btn stud-btn-slate p-1.5"
                  title="ซูมเข้า"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeZoom(cameraZoom + 3)}
                  className="stud-btn stud-btn-slate p-1.5"
                  title="ซูมออก"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onResetZoom}
                  className="stud-btn stud-btn-slate px-2 py-1 text-[10.5px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>รีเซ็ต</span>
                </button>
              </div>
            </div>
            <input
              type="range"
              min={16}
              max={42}
              step={1}
              value={Math.round(cameraZoom)}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              className="w-full accent-[#ffd624] cursor-pointer"
            />
          </div>

          {/* Graphics quality tier */}
          <div className="pt-2 border-t-2 border-[#161820]/60 space-y-2">
            <div className="text-xs font-bold text-[#e2e8f0]">คุณภาพกราฟิก</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GRAPHICS_QUALITY_OPTIONS.map((opt) => {
                const active = (settings.graphicsQuality ?? 'auto') === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ graphicsQuality: opt.id })}
                    className={`stud-btn p-2 flex flex-col items-center text-center gap-0.5 ${
                      active ? 'stud-btn-green ring-2 ring-[#ffd624]' : 'stud-btn-slate'
                    }`}
                  >
                    <span className="font-display text-xs font-extrabold stud-text-stroke-sm">{opt.label}</span>
                    <span className="text-[10px] text-white/85 leading-tight">{opt.sub}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="pt-2 border-t-2 border-[#161820]/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#e2e8f0]">
              <Activity className="h-3.5 w-3.5 text-[#38bdf8]" />
              <span>Show Perf Stats (FPS / Spike / Draw / Shaders)</span>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ showPerfStats: !settings.showPerfStats })}
              className={`stud-btn px-3 py-1 text-[11px] font-extrabold stud-text-stroke-sm ${
                settings.showPerfStats ? 'stud-btn-green' : 'stud-btn-slate'
              }`}
            >
              {settings.showPerfStats ? 'ON' : 'OFF'}
            </button>
          </div>
        </section>

        {/* Section 3: Save Backup (Export / Import JSON v2) */}
        {(onExportSaveJson || onImportSaveJson) && (
          <section className="rpg-frame p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
                สำรองข้อมูลเซฟ (JSON Save Backup · v2)
              </div>
              <span className="font-mono-code text-[10px] text-[#9aa5bd]">Track A Local Save</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportSave}
                className="stud-btn stud-btn-blue px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Save (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="stud-btn stud-btn-green px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import Save (.json)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null
                  void handleImportFile(f)
                  e.target.value = ''
                }}
              />
            </div>
            {saveNotice && (
              <div
                className={`text-[11px] font-bold px-2.5 py-1.5 rounded-[6px] border-2 border-[#161820] ${
                  saveNotice.ok
                    ? 'bg-emerald-950/70 text-emerald-300'
                    : 'bg-rose-950/70 text-rose-300'
                }`}
              >
                {saveNotice.text}
              </div>
            )}
          </section>
        )}

        {/* Section 4: Quick Controls Guide */}
        <section className="rpg-frame p-3.5 space-y-2">
          <div className="font-display text-xs font-extrabold text-[#ffd624] stud-text-stroke-sm">
            วิธีควบคุม
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#cbd5e1]">
            <div className="rounded-[7px] bg-[#1a1e28] border-2 border-[#161820] p-2.5 space-y-1">
              <div className="font-bold text-white">PC (คีย์บอร์ด + เมาส์)</div>
              <div>WASD เดิน · SHIFT วิ่ง · SPACE Dash</div>
              <div>คลิกซ้าย โจมตี · Q / E / R ใช้สกิล</div>
              <div>I กระเป๋า · B ร้านค้า · H กลับบ้าน · C โรงตีเหล็ก</div>
            </div>
            <div className="rounded-[7px] bg-[#1a1e28] border-2 border-[#161820] p-2.5 space-y-1">
              <div className="font-bold text-white">iPad / Touch (สไตล์ Roblox)</div>
              <div>จอยซ้าย เดินและหันหน้า 360° (ลากสุดขอบ = วิ่ง)</div>
              <div>ปุ่มขวา กดค้างโจมตีตามทิศที่หัน + สกิล Q/E/R + Dash</div>
              <div>แตะตึกในเมืองเพื่อใช้งาน · 2 นิ้ว Pinch ซูมกล้อง</div>
            </div>
          </div>
        </section>
      </div>
    </ModalFrame>
  )
}
