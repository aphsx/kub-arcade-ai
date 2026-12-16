import type { Metadata } from 'next'
import { Cinzel, Fredoka, Inter, JetBrains_Mono, Noto_Sans_Thai } from 'next/font/google'
import type { ReactNode } from 'react'
import { Web3Providers } from '@/providers/Web3Providers'
import './globals.css'

const fredoka = Fredoka({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-fredoka',
  display: 'swap',
})

const cinzel = Cinzel({
  subsets: ['latin'],
  weight: ['600', '700', '800', '900'],
  variable: '--font-cinzel',
  display: 'swap',
})

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
})

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-noto-thai',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'VERDANT REALMS: FRONTIER — 3D Fantasy Open-World ARPG & KUB P2P Economy',
  description:
    '3D Fantasy Open-World ARPG on KUB Chain with KayKit Adventurers, Tetris Inventory, 3D Equipment, Blacksmith Forge, and KUB Grand Exchange.',
  icons: {
    icon: '/favicon.svg',
  },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="th"
      className={`${fredoka.variable} ${cinzel.variable} ${inter.variable} ${jetbrainsMono.variable} ${notoSansThai.variable}`}
    >
      <body>
        <Web3Providers>{children}</Web3Providers>
      </body>
    </html>
  )
}
