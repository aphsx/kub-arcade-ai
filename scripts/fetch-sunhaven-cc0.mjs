#!/usr/bin/env node
/**
 * Sunhaven Citadel CC0 Asset Fetcher & Incoming Scanner (Zero external npm deps).
 * Usage:
 *   node scripts/fetch-sunhaven-cc0.mjs [--force] [--dry-run]
 *
 * 1. Fetches Kenney Castle Kit & Kenney Survival Kit into:
 *      public/models/town_v2/kenney_castle/
 *      public/models/town_v2/kenney_survival/
 *    (Wrapped in safe try/catch so offline/CI builds never fail.)
 * 2. Scans `_incoming_assets/` for dropped KayKit Dungeon Pack `.glb` files
 *    and copies matching assets into:
 *      public/models/town_v2/kaykit_dungeon/
 * 3. Writes `public/models/town_v2/index.json` so the runtime AssetLibrary only
 *    fetches files that actually exist on disk (zero 404 console noise).
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const OUT_ROOT = path.join(ROOT, 'public', 'models', 'town_v2')
const INCOMING_DIR = path.join(ROOT, '_incoming_assets')
const FORCE = process.argv.includes('--force')
const DRY_RUN = process.argv.includes('--dry-run')
const TIMEOUT_MS = 20_000

const KENNEY_PACKS = [
  {
    id: 'kenney_castle',
    pageUrl: 'https://kenney.nl/assets/castle-kit',
    fallbackZipUrls: [
      'https://kenney.nl/media/pages/assets/castle-kit/c81643850c-1677698501/kenney_castle-kit.zip',
    ],
    wantedFiles: new Set([
      'wall.glb',
      'wall-half.glb',
      'tower-square-build-a.glb',
      'tower-square-mid.glb',
      'gate.glb',
      'stairs-stone.glb',
      'flag-banner-long.glb',
      'rocks-small.glb',
      'rocks-large.glb',
      'bridge-straight.glb',
    ]),
  },
  {
    id: 'kenney_survival',
    pageUrl: 'https://kenney.nl/assets/survival-kit',
    fallbackZipUrls: [
      'https://kenney.nl/media/pages/assets/survival-kit/61c6282a10-1677699082/kenney_survival-kit.zip',
    ],
    wantedFiles: new Set([
      'structure.glb',
      'structure-canvas.glb',
      'structure-roof.glb',
      'workbench-anvil.glb',
      'workbench-grind.glb',
      'tent-canvas.glb',
      'campfire-pit.glb',
      'chest.glb',
      'resource-stone.glb',
      'resource-wood.glb',
      'barrel.glb',
      'box.glb',
      'box-large.glb',
      'fence.glb',
      'signpost.glb',
      'patch-grass-large.glb',
    ]),
  },
]

const KAYKIT_DUNGEON_WANTED = new Set([
  'floor_tile_large.glb',
  'floor_foundation_allsides.glb',
  'wall_arched.glb',
  'pillar_decorated.glb',
  'pillar.glb',
  'rubble_half.glb',
  'torch_lit.glb',
  'torch_mounted.glb',
  'chest_gold.glb',
  'chest.glb',
  'keg.glb',
  'coin_stack.glb',
  'rack_weapons.glb',
  'crates_stacked.glb',
  'table_medium.glb',
  'bench.glb',
  'banner_red.glb',
  'banner_blue.glb',
  'banner_yellow.glb',
  'bottle_A_brown.glb',
  'candle_triple.glb',
  'wall_broken.glb',
  'stairs_wide.glb',
])

const KAYKIT_LOWER_MAP = new Map(
  [...KAYKIT_DUNGEON_WANTED].map((name) => [name.toLowerCase(), name]),
)

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else out.push(full)
  }
  return out
}

function extractZip(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  if (process.platform === 'win32') {
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: 'ignore', timeout: 40_000 },
    )
  } else {
    execFileSync('unzip', ['-qo', zipPath, '-d', destDir], { stdio: 'ignore', timeout: 40_000 })
  }
}

async function fetchWithTimeout(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function resolveKenneyZipUrls(pack) {
  const urls = []
  try {
    const res = await fetchWithTimeout(pack.pageUrl)
    if (res.ok) {
      const html = await res.text()
      // Kenney gates zips behind a donation popup: resolve the fresh signed
      // URL via /download-link/<data-download-id> (hex of "assets/<slug>").
      const idMatch = html.match(/data-download-id='([0-9a-f]+)'/i)
      if (idMatch) {
        try {
          const linkRes = await fetch(`https://kenney.nl/download-link/${idMatch[1]}`, {
            headers: { Referer: pack.pageUrl, Accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          })
          if (linkRes.ok) {
            const data = await linkRes.json()
            if (typeof data.url === 'string' && data.url.startsWith('https://kenney.nl/')) {
              urls.push(data.url)
            }
          }
        } catch {
          // Fall through to static scraping
        }
      }
      const matches = html.match(/https:\/\/kenney\.nl\/media\/pages\/assets\/[^"'<>]+\.zip/gi)
      if (matches) {
        for (const m of matches) {
          if (!urls.includes(m)) urls.push(m)
        }
      }
    }
  } catch {
    // Fall back to known URLs
  }
  for (const u of pack.fallbackZipUrls) {
    if (!urls.includes(u)) urls.push(u)
  }
  return urls
}

async function fetchKenneyPack(pack) {
  const targetDir = path.join(OUT_ROOT, pack.id)
  if (
    !FORCE &&
    fs.existsSync(targetDir) &&
    fs.readdirSync(targetDir).some((f) => f.toLowerCase().endsWith('.glb'))
  ) {
    console.log(`[skip] ${pack.id} already populated at ${path.relative(ROOT, targetDir)}`)
    return { id: pack.id, status: 'skipped', count: 0 }
  }

  if (DRY_RUN) {
    console.log(`[dry-run] Would fetch ${pack.id} -> ${path.relative(ROOT, targetDir)}`)
    return { id: pack.id, status: 'dry-run', count: 0 }
  }

  try {
    const candidateUrls = await resolveKenneyZipUrls(pack)
    let zipBuf = null
    let lastErr = 'no download URL found'
    for (const url of candidateUrls) {
      try {
        console.log(`[fetch] Trying ${pack.id} from ${url}...`)
        const res = await fetchWithTimeout(url)
        if (!res.ok) {
          lastErr = `HTTP ${res.status} ${res.statusText}`
          continue
        }
        const buf = Buffer.from(await res.arrayBuffer())
        // Verify PK zip magic header (0x50 0x4B) so HTML/error pages are never treated as zips
        if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
          lastErr = 'response is not a valid ZIP archive'
          continue
        }
        zipBuf = buf
        break
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err)
      }
    }
    if (!zipBuf) throw new Error(lastErr)

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), `sunhaven-${pack.id}-`))
    const zipPath = path.join(tmpRoot, `${pack.id}.zip`)
    const unpackDir = path.join(tmpRoot, 'unpacked')
    fs.writeFileSync(zipPath, zipBuf)
    extractZip(zipPath, unpackDir)

    const allFiles = walkFiles(unpackDir)
    const glbFiles = allFiles.filter((f) => path.extname(f).toLowerCase() === '.glb')

    fs.mkdirSync(targetDir, { recursive: true })
    let copied = 0
    for (const src of glbFiles) {
      const base = path.basename(src)
      if (!pack.wantedFiles.has(base)) continue
      const dest = path.join(targetDir, base)
      fs.copyFileSync(src, dest)
      copied += 1
    }

    // Copy any companion Textures/ folder if referenced by external textures
    for (const src of allFiles) {
      if (src.toLowerCase().includes(`${path.sep}textures${path.sep}`) && /\.(png|jpg|jpeg)$/i.test(src)) {
        const texDir = path.join(targetDir, 'Textures')
        fs.mkdirSync(texDir, { recursive: true })
        fs.copyFileSync(src, path.join(texDir, path.basename(src)))
      }
    }

    fs.rmSync(tmpRoot, { recursive: true, force: true })
    console.log(`[ok] ${pack.id}: extracted ${copied} .glb files -> ${path.relative(ROOT, targetDir)}`)
    return { id: pack.id, status: 'ok', count: copied }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[warn] ${pack.id} unavailable (${msg}) — game will use built-in CC0 fallbacks`)
    return { id: pack.id, status: 'failed', count: 0 }
  }
}

function scanIncomingKayKit() {
  const targetDir = path.join(OUT_ROOT, 'kaykit_dungeon')
  if (!fs.existsSync(INCOMING_DIR)) {
    console.log(`[info] No _incoming_assets/ directory found; skipping KayKit Dungeon scan.`)
    return { id: 'kaykit_dungeon', status: 'skipped', count: 0 }
  }

  const incomingFiles = walkFiles(INCOMING_DIR).filter(
    (f) => path.extname(f).toLowerCase() === '.glb',
  )
  if (incomingFiles.length === 0) {
    console.log(`[info] No .glb files found in _incoming_assets/.`)
    return { id: 'kaykit_dungeon', status: 'skipped', count: 0 }
  }

  let copied = 0
  if (!DRY_RUN) fs.mkdirSync(targetDir, { recursive: true })
  for (const src of incomingFiles) {
    const baseLower = path.basename(src).toLowerCase()
    const canonical = KAYKIT_LOWER_MAP.get(baseLower)
    if (!canonical) continue
    if (DRY_RUN) {
      console.log(`[dry-run] Would copy ${path.relative(ROOT, src)} -> public/models/town_v2/kaykit_dungeon/${canonical}`)
      copied += 1
      continue
    }
    fs.copyFileSync(src, path.join(targetDir, canonical))
    copied += 1
  }

  console.log(`[ok] kaykit_dungeon: imported ${copied} .glb files from _incoming_assets/`)
  return { id: 'kaykit_dungeon', status: 'ok', count: copied }
}

function writeIndexManifest() {
  if (DRY_RUN) return
  fs.mkdirSync(OUT_ROOT, { recursive: true })
  const files = walkFiles(OUT_ROOT)
    .filter((f) => path.extname(f).toLowerCase() === '.glb')
    .map((f) => '/' + path.relative(path.join(ROOT, 'public'), f).replace(/\\/g, '/'))
    .sort()

  const indexPath = path.join(OUT_ROOT, 'index.json')
  fs.writeFileSync(
    indexPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2) + '\n',
    'utf8',
  )
  console.log(`[ok] Wrote ${path.relative(ROOT, indexPath)} (${files.length} town_v2 .glb assets)`)
}

async function main() {
  console.log('=== Sunhaven Citadel CC0 Asset Pipeline (3 Packs) ===')
  for (const pack of KENNEY_PACKS) {
    await fetchKenneyPack(pack)
  }
  scanIncomingKayKit()
  writeIndexManifest()
}

main().catch((err) => {
  console.warn('[warn] fetch-sunhaven-cc0 exited gracefully:', err)
  process.exit(0)
})
