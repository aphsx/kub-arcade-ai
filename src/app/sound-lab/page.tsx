import { notFound } from 'next/navigation'
import { SoundLab } from './SoundLab'

/** Development only: listen to every sound of the game on its own. */
export default function SoundLabPage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <SoundLab />
}
