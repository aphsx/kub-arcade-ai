'use client'

import {
  Download,
  Gamepad2,
  Keyboard,
  Monitor,
  MonitorSmartphone,
  RotateCcw,
  Save,
  Settings,
  Upload,
  Volume2,
} from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import { VersionBadge } from '@/components/game/VersionBadge'
import { KEY_GUIDE } from '@/game/config/keybinds'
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
  { id: 'auto', label: 'อัตโนมัติ', sub: 'เลือกให้ตามเครื่อง' },
  { id: 'high', label: 'สูง', sub: 'ภาพคมที่สุด' },
  { id: 'balanced', label: 'กลาง', sub: 'เครื่องเย็นกว่า' },
  { id: 'low', label: 'ต่ำ', sub: 'ลื่น ประหยัดแบต' },
]

type SettingsTab = 'controls' | 'video' | 'audio' | 'save'

const TABS: Array<{ id: SettingsTab; label: string; icon: typeof Keyboard }> = [
  { id: 'controls', label: 'ควบคุม', icon: Keyboard },
  { id: 'video', label: 'ภาพ', icon: Monitor },
  { id: 'audio', label: 'เสียง', icon: Volume2 },
  { id: 'save', label: 'เซฟ', icon: Save },
]

interface SettingsModalProps {
  open: boolean
  onClose: () => void
  settings: GameSettings
  effectiveTouchMode: boolean
  cameraMode: 'isometric' | 'third_person'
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
  { id: 'auto', label: 'อัตโนมัติ', sub: 'ตามอุปกรณ์ที่ใช้', icon: MonitorSmartphone },
  { id: 'desktop', label: 'คีย์บอร์ด', sub: 'คีย์บอร์ด + เมาส์', icon: Keyboard },
  { id: 'touch', label: 'จอสัมผัส', sub: 'จอยและปุ่มบนจอ', icon: Gamepad2 },
]

const CAMERA_PREF_OPTIONS: Array<{ id: CameraPrefSetting; label: string; sub: string }> = [
  { id: 'auto', label: 'อัตโนมัติ', sub: 'ตามอุปกรณ์ที่ใช้' },
  { id: 'third_person', label: 'ตามหลัง', sub: 'หมุนกล้องได้' },
  { id: 'isometric', label: 'มุมสูง', sub: 'เห็นรอบตัว' },
]

const TOUCH_GUIDE: Array<[string, string]> = [
  ['จอยซ้าย', 'เดิน ลากสุดขอบ = วิ่ง'],
  ['ปุ่มใหญ่ขวา', 'กดค้างเพื่อโจมตี'],
  ['แตะตึก', 'เปิดใช้งาน'],
  ['สองนิ้ว', 'ซูมกล้อง'],
]

const SCALE_OPTIONS: Array<{ value: TouchScaleSetting; label: string }> = [
  { value: 0.85, label: 'เล็ก' },
  { value: 1, label: 'ปกติ' },
  { value: 1.15, label: 'ใหญ่' },
]

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rpg-frame p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[13px] font-extrabold text-white stud-text-stroke-sm">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function OptionButton({
  active,
  label,
  sub,
  icon,
  onClick,
}: {
  active: boolean
  label: string
  sub: string
  icon?: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`stud-btn p-2 flex flex-col items-center text-center gap-0.5 ${active ? 'stud-btn-green' : 'stud-btn-slate'}`}
    >
      {icon}
      <span className="font-display text-xs font-extrabold stud-text-stroke-sm">{label}</span>
      <span className="text-[10px] text-white/85 leading-tight">{sub}</span>
    </button>
  )
}

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`stud-btn min-w-[64px] px-3 py-1 text-[11px] font-extrabold stud-text-stroke-sm ${on ? 'stud-btn-green' : 'stud-btn-slate'}`}
    >
      {on ? 'เปิด' : 'ปิด'}
    </button>
  )
}

export function SettingsModal({
  open,
  onClose,
  settings,
  effectiveTouchMode,
  cameraMode,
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
  const [tab, setTab] = useState<SettingsTab>('controls')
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
          : { ok: false, text: 'ไฟล์เซฟไม่ถูกต้องหรือไม่รองรับ ' },
      )
    } catch {
      setSaveNotice({ ok: false, text: 'อ่านไฟล์เซฟไม่สำเร็จ' })
    }
  }

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      title="ตั้งค่า"
      subtitle="กด Esc เพื่อกลับเข้าเกม"
      icon={<Settings className="h-4 w-4 text-white drop-shadow-[0_2px_0_#161820]" />}
      headerGradient="linear-gradient(180deg, #64748b 0%, #334155 100%)"
      maxWidthClass="max-w-xl"
      heightClass="h-[min(80vh,600px,calc(100dvh-1.5rem))]"
    >
      <div role="tablist" className="grid shrink-0 grid-cols-4 gap-1.5 border-b-[3px] border-[#161820] bg-[#2b303d] p-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`stud-btn inline-flex items-center justify-center gap-1.5 py-1.5 font-display text-xs font-extrabold stud-text-stroke-sm ${
              tab === id ? 'stud-btn-blue' : 'stud-btn-slate'
            }`}
          >
            <Icon className="h-3.5 w-3.5 drop-shadow-[0_2px_0_#161820]" />
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#232834]">
        {tab === 'controls' && (
          <>
            {effectiveTouchMode ? (
              <Section title="วิธีเล่นบนจอสัมผัส">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[11.5px]">
                  {TOUCH_GUIDE.map(([key, label]) => (
                    <div key={key} className="contents">
                      <dt className="font-bold text-[#ffd624]">{key}</dt>
                      <dd className="text-[#e2e8f0]">{label}</dd>
                    </div>
                  ))}
                </dl>
              </Section>
            ) : (
              <Section title="ปุ่มทั้งหมด">
                <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
                  {KEY_GUIDE.map((group) => (
                    <div key={group.title} className="space-y-1.5">
                      <h3 className="text-[11px] font-bold text-[#ffd624]">{group.title}</h3>
                      {group.rows.map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-2 text-[11.5px] text-[#e2e8f0]">
                          <span>{row.label}</span>
                          <span className="flex shrink-0 gap-1">
                            {row.keys.map((k) => (
                              <kbd key={k} className="keycap">{k}</kbd>
                            ))}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </Section>
            )}

            <Section title="อุปกรณ์ที่ใช้เล่น">
              <div className="grid grid-cols-3 gap-2">
                {CONTROL_MODE_OPTIONS.map(({ id, label, sub, icon: Icon }) => (
                  <OptionButton
                    key={id}
                    active={settings.controlMode === id}
                    label={label}
                    sub={sub}
                    icon={<Icon className="h-5 w-5 text-white drop-shadow-[0_2px_0_#161820]" />}
                    onClick={() => onUpdateSettings({ controlMode: id })}
                  />
                ))}
              </div>
              {effectiveTouchMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-bold text-[#e2e8f0]">ขนาดปุ่มบนจอ</span>
                  <div className="flex items-center gap-1.5">
                    {SCALE_OPTIONS.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        aria-pressed={settings.touchScale === s.value}
                        onClick={() => onUpdateSettings({ touchScale: s.value })}
                        className={`stud-btn px-3 py-1 text-[11px] font-extrabold stud-text-stroke-sm ${
                          settings.touchScale === s.value ? 'stud-btn-green' : 'stud-btn-slate'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </Section>
          </>
        )}

        {tab === 'video' && (
          <>
            <Section title="มุมกล้อง">
              <div className="grid grid-cols-3 gap-2">
                {CAMERA_PREF_OPTIONS.map((opt) => (
                  <OptionButton
                    key={opt.id}
                    active={settings.cameraPref === opt.id}
                    label={opt.label}
                    sub={opt.sub}
                    onClick={() => onUpdateSettings({ cameraPref: opt.id })}
                  />
                ))}
              </div>
              {/* The slider drives the high camera only; the follow camera zooms with the wheel */}
              {cameraMode === 'isometric' && (
                <label className="flex items-center gap-3 pt-1 text-xs font-bold text-[#e2e8f0]">
                  <span className="shrink-0">ระยะกล้อง</span>
                  <input
                    type="range"
                    min={6}
                    max={40}
                    step={1}
                    value={Math.round(cameraZoom)}
                    onChange={(e) => onChangeZoom(Number(e.target.value))}
                    className="w-full accent-[#ffd624] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={onResetZoom}
                    aria-label="รีเซ็ตระยะกล้อง"
                    title="รีเซ็ตระยะกล้อง"
                    className="stud-btn stud-btn-slate p-1.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </label>
              )}
            </Section>

            <Section title="คุณภาพภาพ">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {GRAPHICS_QUALITY_OPTIONS.map((opt) => (
                  <OptionButton
                    key={opt.id}
                    active={(settings.graphicsQuality ?? 'auto') === opt.id}
                    label={opt.label}
                    sub={opt.sub}
                    onClick={() => onUpdateSettings({ graphicsQuality: opt.id })}
                  />
                ))}
              </div>
            </Section>

            <Section
              title="แสดง FPS และข้อมูลเครื่อง"
              aside={
                <Toggle
                  label="แสดง FPS และข้อมูลเครื่อง"
                  on={settings.showPerfStats}
                  onClick={() => onUpdateSettings({ showPerfStats: !settings.showPerfStats })}
                />
              }
            >
              {null}
            </Section>
          </>
        )}

        {tab === 'audio' && (
          <Section title="เสียงในเกม" aside={<Toggle label="เสียงในเกม" on={soundEnabled} onClick={onToggleSound} />}>
            {audioVolumes && onChangeAudioVolumes && (
              <div className={`space-y-3 ${soundEnabled ? '' : 'opacity-50'}`}>
                {(
                  [
                    ['master', 'เสียงรวม', audioVolumes.master],
                    ['sfx', 'เอฟเฟกต์', audioVolumes.sfx],
                    ['music', 'บรรยากาศ', audioVolumes.music],
                  ] as const
                ).map(([key, label, val]) => (
                  <label key={key} className="grid grid-cols-[76px_1fr_40px] items-center gap-3 text-xs font-bold text-[#e2e8f0]">
                    <span>{label}</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={!soundEnabled}
                      value={Math.round(val * 100)}
                      onChange={(e) => onChangeAudioVolumes({ [key]: Number(e.target.value) / 100 })}
                      className="w-full accent-[#38bdf8] cursor-pointer"
                    />
                    <span className="text-right font-mono-code text-[11px] text-[#ffd624]">{Math.round(val * 100)}%</span>
                  </label>
                ))}
              </div>
            )}
          </Section>
        )}

        {tab === 'save' && (
          <>
            {(onExportSaveJson || onImportSaveJson) && (
              <Section title="สำรองเซฟ">
                <p className="text-[11.5px] text-[#cbd5e1]">
                  เกมเซฟในเบราว์เซอร์นี้ให้เอง ดาวน์โหลดไฟล์เก็บไว้ถ้าจะย้ายเครื่องหรือล้างเบราว์เซอร์
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportSave}
                    className="stud-btn stud-btn-blue px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
                  >
                    <Download className="h-3.5 w-3.5" />
                    ดาวน์โหลดเซฟ
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="stud-btn stud-btn-slate px-3 py-1.5 text-[11px] font-extrabold stud-text-stroke-sm inline-flex items-center gap-1.5"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    โหลดเซฟจากไฟล์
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
                    role="status"
                    className={`text-[11px] font-bold px-2.5 py-1.5 rounded-[6px] border-2 border-[#161820] ${
                      saveNotice.ok ? 'bg-emerald-950/70 text-emerald-300' : 'bg-rose-950/70 text-rose-300'
                    }`}
                  >
                    {saveNotice.text}
                  </div>
                )}
              </Section>
            )}
            <Section title="เวอร์ชันเกม" aside={<VersionBadge />}>
              {null}
            </Section>
          </>
        )}
      </div>
    </ModalFrame>
  )
}
