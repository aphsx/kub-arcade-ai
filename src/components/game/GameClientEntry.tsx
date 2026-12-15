'use client'

import dynamic from 'next/dynamic'

const GameShell = dynamic(() => import('./GameShell').then((mod) => mod.GameShell), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 flex items-center justify-center bg-[#14171a] text-[#d8ccb8] font-mono-code text-xs">
      Initializing Verdant Realms…
    </div>
  ),
})

export function GameClientEntry() {
  return <GameShell />
}
