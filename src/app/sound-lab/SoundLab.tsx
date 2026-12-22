'use client'

import { useRef } from 'react'
import { SOUND_IDS, type SoundId } from '@/game/audio/bank'
import { AudioSynth } from '@/game/systems/audio'

const GROUPS: Array<[string, RegExp]> = [
  ['เสียงเท้าและการเคลื่อนไหว', /^(step_|gear_|dash|perfect_dodge|hurt_impact|block|body_fall)/],
  ['ฟัน / ยิง', /^(swing_|shot_)/],
  ['ตีโดน / โจมตีหนัก', /^(hit_|poise_break|heavy_)/],
  ['เสียงตัวละคร', /^voice_/],
  ['สกิล', /^(knight_|berserk_|mage_|ranger_|rogue_|summon_)/],
  ['มอนสเตอร์', /^mon_/],
  ['โลกและ UI', /^(blast_|breath_|boss_phase|alert_horn|ui_deny|forge_fail|gather_)/],
]

export function SoundLab() {
  const synth = useRef<AudioSynth | null>(null)

  const play = (id: SoundId) => {
    synth.current ??= new AudioSynth()
    synth.current.init()
    // a fresh context needs a moment to start running
    setTimeout(() => synth.current?.play(id), 30)
  }

  return (
    <main className="h-screen space-y-4 overflow-y-auto bg-[#232633] p-4 text-white">
      <h1 className="font-display stud-text-stroke-sm text-2xl">Sound Lab ({SOUND_IDS.length})</h1>
      {GROUPS.map(([title, match]) => (
        <section key={title} className="rpg-frame p-3">
          <h2 className="font-display stud-text-stroke-sm mb-2">{title}</h2>
          <div className="flex flex-wrap gap-2">
            {SOUND_IDS.filter((id) => match.test(id)).map((id) => (
              <button key={id} type="button" className="stud-btn stud-btn-blue font-mono-code px-2 py-1 text-xs" onClick={() => play(id)}>
                {id}
              </button>
            ))}
          </div>
        </section>
      ))}
    </main>
  )
}
