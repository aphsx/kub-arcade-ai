#!/usr/bin/env node
/**
 * Resilient CC0 Kenney Asset Kit Fetcher (Zero external npm deps).
 * Usage:
 *   node scripts/fetch-kenney-cc0.mjs [--force] [--dry-run]
 *
 * Downloads & unpacks free CC0 Kenney kits into:
 *   public/models/cc0/<kit>/
 *   public/audio/cc0/<kit>/
 * Gracefully handles offline/CI environments without failing builds.
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const MODELS_OUT = path.join(ROOT, 'public', 'models', 'cc0')
const AUDIO_OUT = path.join(ROOT, 'public', 'audio', 'cc0')
const FORCE = process.argv.includes('--force')
const DRY_RUN = process.argv.includes('--dry-run')
const TIMEOUT_MS = 120_000

const KENNEY_KITS = [
  {
    // Kenney Nature Kit (CC0) — Whispering Jungle foliage for Zone 3.
    // Installed to public/models/cc0/kenney_nature/ (registered in assetManifest.ts).
    id: 'kenney_nature',
    kind: 'models',
    pageUrl: 'https://kenney.nl/assets/nature-kit',
    url: 'https://kenney.nl/media/pages/assets/nature-kit/7be7008074-1677698939/kenney_nature-kit.zip',
    exts: ['.glb'],
  },
  {
    id: 'graveyard-kit',
    kind: 'models',
    pageUrl: 'https://kenney.nl/assets/graveyard-kit',
    url: 'https://kenney.nl/media/pages/assets/graveyard-kit/0c352527e1-1677698689/kenney_graveyard-kit.zip',
    exts: ['.glb'],
  },
  {
    id: 'pirate-kit',
    kind: 'models',
    pageUrl: 'https://kenney.nl/assets/pirate-kit',
    url: 'https://kenney.nl/media/pages/assets/pirate-kit/f8a22f3c42-1677698952/kenney_pirate-kit.zip',
    exts: ['.glb'],
  },
  {
    id: 'modular-dungeon-kit',
    kind: 'models',
    pageUrl: 'https://kenney.nl/assets/modular-dungeon-kit',
    url: 'https://kenney.nl/media/pages/assets/modular-dungeon-kit/20c2d5e64f-1677698891/kenney_modular-dungeon-kit.zip',
    exts: ['.glb'],
  },
  {
    id: 'rpg-audio',
    kind: 'audio',
    pageUrl: 'https://kenney.nl/assets/rpg-audio',
    url: 'https://kenney.nl/media/pages/assets/rpg-audio/38c14b211a-1677699015/kenney_rpg-audio.zip',
    exts: ['.ogg', '.wav', '.mp3'],
  },
]

/**
 * Kenney gates zips behind a JS donation popup: the asset page carries a
 * `data-download-id` (hex of "assets/<slug>") which resolves a fresh signed
 * URL via /download-link/<id>. Returns candidate zip URLs, freshest first.
 */
async function resolveKitZipUrls(kit) {
  const urls = []
  try {
    const page = await fetch(kit.pageUrl, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (page.ok) {
      const html = await page.text()
      const idMatch = html.match(/data-download-id='([0-9a-f]+)'/i)
      if (idMatch) {
        const linkRes = await fetch(`https://kenney.nl/download-link/${idMatch[1]}`, {
          headers: { Referer: kit.pageUrl, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (linkRes.ok) {
          const data = await linkRes.json()
          if (typeof data.url === 'string' && data.url.startsWith('https://kenney.nl/')) {
            urls.push(data.url)
          }
        }
      }
    }
  } catch {
    // Fall through to static URL
  }
  urls.push(kit.url)
  return urls
}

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
      ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${destDir}' -Force`],
      { stdio: 'ignore', timeout: 120_000 },
    )
  } else {
    execFileSync('unzip', ['-qo', zipPath, '-d', destDir], { stdio: 'ignore', timeout: 120_000 })
  }
}

async function fetchKit(kit) {
  const targetDir = path.join(kit.kind === 'audio' ? AUDIO_OUT : MODELS_OUT, kit.id)
  if (!FORCE && fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
    console.log(`[skip] ${kit.id} already installed at ${path.relative(ROOT, targetDir)}`)
    return { id: kit.id, status: 'skipped', count: 0 }
  }

  if (DRY_RUN) {
    console.log(`[dry-run] Would fetch ${kit.id} -> ${path.relative(ROOT, targetDir)}`)
    return { id: kit.id, status: 'dry-run', count: 0 }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    console.log(`[fetch] Downloading ${kit.id}...`)
    const candidateUrls = await resolveKitZipUrls(kit)
    let res = null
    let lastErr = 'no download URL resolved'
    for (const url of candidateUrls) {
      try {
        const r = await fetch(url, { signal: controller.signal })
        if (!r.ok) {
          lastErr = `HTTP ${r.status} ${r.statusText}`
          continue
        }
        const buf = Buffer.from(await r.arrayBuffer())
        // Verify PK zip magic so HTML error pages are never treated as archives
        if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
          lastErr = 'response is not a valid ZIP archive'
          continue
        }
        res = { buf }
        break
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err)
      }
    }
    if (!res) throw new Error(lastErr)
    const buf = res.buf
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), `kenney-${kit.id}-`))
    const zipPath = path.join(tmpRoot, `${kit.id}.zip`)
    const unpackDir = path.join(tmpRoot, 'unpacked')
    fs.writeFileSync(zipPath, buf)

    extractZip(zipPath, unpackDir)
    const files = walkFiles(unpackDir).filter((f) =>
      kit.exts.includes(path.extname(f).toLowerCase()),
    )

    fs.mkdirSync(targetDir, { recursive: true })
    let copied = 0
    for (const src of files) {
      const dest = path.join(targetDir, path.basename(src))
      fs.copyFileSync(src, dest)
      copied += 1
    }

    fs.rmSync(tmpRoot, { recursive: true, force: true })
    console.log(`[ok] ${kit.id}: unpacked ${copied} files -> ${path.relative(ROOT, targetDir)}`)
    return { id: kit.id, status: 'ok', count: copied }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.warn(`[warn] ${kit.id} skipped (${msg}) — game will use built-in CC0 fallbacks`)
    return { id: kit.id, status: 'failed', count: 0 }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Writes public/models/cc0/index.json listing every .glb actually on disk so the
 * runtime AssetLibrary only fetches files that exist (zero 404 console noise).
 */
function writeCc0IndexManifest() {
  if (DRY_RUN || !fs.existsSync(MODELS_OUT)) return
  const files = walkFiles(MODELS_OUT)
    .filter((f) => path.extname(f).toLowerCase() === '.glb')
    .map((f) => '/' + path.relative(path.join(ROOT, 'public'), f).replace(/\\/g, '/'))
    .sort()
  const indexPath = path.join(MODELS_OUT, 'index.json')
  fs.writeFileSync(
    indexPath,
    JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2) + '\n',
    'utf8',
  )
  console.log(`[ok] Wrote ${path.relative(ROOT, indexPath)} (${files.length} cc0 .glb assets)`)
}

async function main() {
  console.log('=== Kenney CC0 Asset Kit Fetcher ===')
  const results = []
  for (const kit of KENNEY_KITS) {
    results.push(await fetchKit(kit))
  }
  writeCc0IndexManifest()
  const ok = results.filter((r) => r.status === 'ok').length
  const skipped = results.filter((r) => r.status === 'skipped').length
  const failed = results.filter((r) => r.status === 'failed').length
  console.log(`Done: ${ok} fetched, ${skipped} skipped, ${failed} unavailable.`)
}

main().catch((err) => {
  console.warn('[warn] fetch-kenney-cc0 exited gracefully:', err)
  process.exit(0)
})
