#!/usr/bin/env node
/**
 * Resilient CC0 1.0 VFX sprite fetcher for Verdant Realms: Frontier.
 * Downloads curated Kenney Particle Pack sprites from Calinou/kenney-particle-pack
 * into public/vfx/cc0/particles/ (total <= 3 MB). Skips already-present valid PNGs.
 */
import fs from 'node:fs'
import path from 'node:path'

const OUT_DIR = path.resolve(process.cwd(), 'public', 'vfx', 'cc0', 'particles')
const BASE_URLS = [
  'https://raw.githubusercontent.com/Calinou/kenney-particle-pack/master/addons/kenney_particle_pack',
  'https://raw.githubusercontent.com/Calinou/kenney-particle-pack/main/addons/kenney_particle_pack',
]

const FILES = [
  'fire_01.png',
  'fire_02.png',
  'flame_01.png',
  'flame_03.png',
  'spark_01.png',
  'spark_04.png',
  'spark_05.png',
  'spark_06.png',
  'star_04.png',
  'star_07.png',
  'star_08.png',
  'smoke_01.png',
  'smoke_04.png',
  'smoke_07.png',
  'magic_01.png',
  'magic_02.png',
  'magic_03.png',
  'magic_04.png',
  'magic_05.png',
  'circle_01.png',
  'circle_02.png',
  'circle_03.png',
  'circle_05.png',
  'flare_01.png',
  'light_01.png',
  'light_02.png',
  'light_03.png',
  'slash_01.png',
  'slash_02.png',
  'slash_03.png',
  'slash_04.png',
  'scratch_01.png',
  'twirl_01.png',
  'twirl_02.png',
  'twirl_03.png',
  'scorch_01.png',
  'scorch_02.png',
  'scorch_03.png',
  'trace_01.png',
  'trace_05.png',
  'trace_06.png',
  'dirt_01.png',
  'dirt_02.png',
  'muzzle_01.png',
  'muzzle_04.png',
]

fs.mkdirSync(OUT_DIR, { recursive: true })

async function fetchOne(filename) {
  const dest = path.join(OUT_DIR, filename)
  if (fs.existsSync(dest) && fs.statSync(dest).size > 200) {
    return { filename, status: 'cached', bytes: fs.statSync(dest).size }
  }

  let lastErr = null
  for (const base of BASE_URLS) {
    const url = `${base}/${filename}`
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'verdant-realms-vfx-fetcher/1.0' },
          signal: AbortSignal.timeout(15000),
        })
        if (!res.ok) {
          lastErr = new Error(`HTTP ${res.status} for ${url}`)
          continue
        }
        const buf = Buffer.from(await res.arrayBuffer())
        // Validate PNG signature
        if (buf.length < 16 || buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
          lastErr = new Error(`Invalid PNG payload for ${filename}`)
          continue
        }
        fs.writeFileSync(dest, buf)
        return { filename, status: 'downloaded', bytes: buf.length }
      } catch (err) {
        lastErr = err
      }
    }
  }
  return { filename, status: 'failed', bytes: 0, error: String(lastErr) }
}

async function main() {
  const results = []
  // Bounded concurrency (6 at a time)
  for (let i = 0; i < FILES.length; i += 6) {
    const batch = FILES.slice(i, i + 6)
    const out = await Promise.all(batch.map(fetchOne))
    results.push(...out)
  }

  let totalBytes = 0
  let okCount = 0
  let failCount = 0
  for (const r of results) {
    if (r.status === 'failed') {
      failCount += 1
      console.warn(`[fetch:vfx] FAILED ${r.filename}: ${r.error}`)
    } else {
      okCount += 1
      totalBytes += r.bytes
    }
  }

  const totalKb = (totalBytes / 1024).toFixed(1)
  console.log(`[fetch:vfx] Ready: ${okCount}/${FILES.length} PNGs (${totalKb} KB) in ${OUT_DIR}`)
  if (failCount > 0) {
    console.warn(`[fetch:vfx] ${failCount} sprites failed; VfxTextureBank will use procedural CanvasTexture fallbacks.`)
  }
}

main().catch((err) => {
  console.error('[fetch:vfx] Unexpected error:', err)
  process.exitCode = 1
})
