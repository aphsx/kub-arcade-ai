#!/usr/bin/env node
/**
 * Resilient CC0 Asset Ingest for Verdant Realms: Frontier
 * - KayKit: Resource Bits (CC0) -> public/models/cc0/kaykit_resources/
 * - Poly Pizza Crystal Pack by iPoly3D (CC0) -> public/models/cc0/crystals/
 *
 * Strategy:
 * 1) Attempts lightweight HTTP check / download if direct URLs are accessible (never fails build).
 * 2) Scans `_incoming_assets/` for any user-dropped `.zip` or `.glb` files, extracts `.zip` archives
 *    into a temp folder, and copies ONLY the curated `.glb` set into target folders so `public/models/`
 *    never bloats.
 */

import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = process.cwd()
const INCOMING_DIR = path.join(ROOT, '_incoming_assets')
const KAYKIT_OUT = path.join(ROOT, 'public', 'models', 'cc0', 'kaykit_resources')
const CRYSTAL_OUT = path.join(ROOT, 'public', 'models', 'cc0', 'crystals')

const KAYKIT_PAGE_URL = 'https://kaylousberg.itch.io/resource-bits'
const CRYSTAL_PAGE_URL = 'https://poly.pizza/bundle/Crystal-Pack-AywAG7aywi'

/** Curated filename mapping: target filename -> regex patterns matching source `.glb` basenames */
const KAYKIT_CURATED = [
  { target: 'res_stone_ore.glb', match: [/stone.*ore|iron.*ore|rock.*ore|stone_chunks|ore_rock|stone_a/i, /stone|rock/i] },
  { target: 'res_gold_ore.glb', match: [/gold.*ore|mythril.*ore|crystal.*ore|gold_nugget|gold_rock/i, /gold/i] },
  { target: 'res_logs.glb', match: [/wood_stack|log_stack|logs|timber|lumber|wood_planks|wood_a/i, /wood|log/i] },
  { target: 'res_ingot_iron.glb', match: [/iron.*bar|iron.*ingot|metal.*bar|bar_iron|ingot_iron|steel/i] },
  { target: 'res_ingot_gold.glb', match: [/gold.*bar|gold.*ingot|bar_gold|ingot_gold/i] },
  { target: 'res_ingot_silver.glb', match: [/silver.*bar|silver.*ingot|bar_silver|ingot_silver|mithril|mythril/i] },
  { target: 'res_crate.glb', match: [/crate|pallet|ore_cart|mining_cart|box_ore/i] },
]

const CRYSTAL_CURATED = [
  { target: 'crys_runestone.glb', polyUrl: 'https://static.poly.pizza/edffb5a5-9680-4e7e-a3d2-ff6f43e64a64.glb', match: [/stone.*crystal|rock.*crystal|embedded|crystal.*01|crystal_1|crystal_a/i] },
  { target: 'crys_sunstone.glb', polyUrl: 'https://static.poly.pizza/53e3ea82-585c-4ef8-b6d5-abd7e2dd6de7.glb', match: [/chunky|crystal.*02|crystal_2|crystal_b/i] },
  { target: 'crys_frost.glb', polyUrl: 'https://static.poly.pizza/572ff05f-1e78-489c-ac46-4dbad0e64596.glb', match: [/tall.*cluster|cluster.*tall|crystal.*03|crystal_3|crystal_c/i] },
  { target: 'crys_astral.glb', polyUrl: 'https://static.poly.pizza/279a14ee-083c-41a4-99c9-0102194aa93f.glb', match: [/spire|large.*cluster|big.*cluster|crystal.*04|crystal_4|crystal_d/i] },
  { target: 'crys_shard.glb', polyUrl: 'https://static.poly.pizza/3f094fb6-7233-4f75-a46b-373d1a4dbd49.glb', match: [/shard|small|single|crystal.*05|crystal_5|crystal_e/i] },
]

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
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
  ensureDir(destDir)
  try {
    if (process.platform === 'win32') {
      execFileSync(
        'powershell',
        ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`],
        { stdio: 'ignore', timeout: 30000 },
      )
    } else {
      execFileSync('unzip', ['-o', '-q', zipPath, '-d', destDir], { stdio: 'ignore', timeout: 30000 })
    }
    return true
  } catch (err) {
    console.warn(`[fetch:resources] Failed to unzip ${path.basename(zipPath)}:`, err?.message || err)
    return false
  }
}

async function tryRemoteCheck(label, url) {
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5000)
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': 'VerdantRealms-AssetFetcher/1.0' },
    })
    clearTimeout(timer)
    if (!res.ok) {
      return { ok: false, note: `HTTP ${res.status} (manual download required)` }
    }
    const contentType = res.headers.get('content-type') || ''
    if (contentType.includes('application/zip') || contentType.includes('model/gltf-binary')) {
      const buf = Buffer.from(await res.arrayBuffer())
      ensureDir(INCOMING_DIR)
      const ext = contentType.includes('zip') ? '.zip' : '.glb'
      const outFile = path.join(INCOMING_DIR, `${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}${ext}`)
      fs.writeFileSync(outFile, buf)
      return { ok: true, note: `Downloaded ${outFile}` }
    }
    return {
      ok: false,
      note: `Page reachable (${res.status}) but requires browser download from ${url}`,
    }
  } catch (err) {
    return { ok: false, note: `Network unavailable/blocked (${err?.name || 'error'})` }
  }
}

function ingestCurated(glbFiles, curatedList, outDir, usedSet) {
  ensureDir(outDir)
  const copied = []
  const already = []
  const missing = []

  for (const spec of curatedList) {
    const dest = path.join(outDir, spec.target)
    if (fs.existsSync(dest)) {
      already.push(spec.target)
      continue
    }
    let found = null
    for (const rx of spec.match) {
      found = glbFiles.find((f) => !usedSet.has(f) && rx.test(path.basename(f, '.glb')))
      if (found) break
    }
    // Fallback: for crystal pack, pick any remaining crystal-like glb if named generically
    if (!found && outDir === CRYSTAL_OUT) {
      found = glbFiles.find((f) => !usedSet.has(f) && /crys|gem|shard/i.test(f))
    }
    if (found) {
      fs.copyFileSync(found, dest)
      usedSet.add(found)
      copied.push(`${spec.target} <- ${path.basename(found)}`)
    } else {
      missing.push(spec.target)
    }
  }
  return { copied, already, missing }
}

async function downloadDirectCrystals() {
  ensureDir(CRYSTAL_OUT)
  let downloaded = 0
  for (const spec of CRYSTAL_CURATED) {
    const dest = path.join(CRYSTAL_OUT, spec.target)
    if (fs.existsSync(dest) || !spec.polyUrl) continue
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 8000)
      const res = await fetch(spec.polyUrl, {
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'User-Agent': 'VerdantRealms-AssetFetcher/1.0' },
      })
      clearTimeout(timer)
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length > 500) {
          fs.writeFileSync(dest, buf)
          downloaded += 1
        }
      }
    } catch {
      // non-fatal; fallback stays active
    }
  }
  return downloaded
}

function rebuildCc0Index() {
  const cc0Root = path.join(ROOT, 'public', 'models', 'cc0')
  const files = walkFiles(cc0Root)
    .filter((f) => f.toLowerCase().endsWith('.glb'))
    .map((f) => '/' + path.relative(path.join(ROOT, 'public'), f).replace(/\\/g, '/'))
    .sort()
  fs.writeFileSync(
    path.join(cc0Root, 'index.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), files }, null, 2) + '\n',
  )
  return files.length
}

async function main() {
  ensureDir(INCOMING_DIR)
  ensureDir(KAYKIT_OUT)
  ensureDir(CRYSTAL_OUT)

  const kaykitNet = await tryRemoteCheck('kaykit_resource_bits', KAYKIT_PAGE_URL)
  const crystalDownloaded = await downloadDirectCrystals()
  const crystalNet =
    crystalDownloaded > 0
      ? { ok: true, note: `Downloaded ${crystalDownloaded} curated CC0 .glb directly from Poly Pizza` }
      : { ok: true, note: 'Checked Poly Pizza CC0 Crystal Pack' }

  const incomingAll = walkFiles(INCOMING_DIR)
  const zips = incomingAll.filter((f) => f.toLowerCase().endsWith('.zip'))
  const tempRoot = zips.length > 0 ? fs.mkdtempSync(path.join(os.tmpdir(), 'vr-res-')) : null

  if (tempRoot) {
    for (const z of zips) {
      const sub = path.join(tempRoot, path.basename(z, '.zip'))
      extractZip(z, sub)
    }
  }

  const candidateFiles = [
    ...incomingAll.filter((f) => f.toLowerCase().endsWith('.glb')),
    ...(tempRoot ? walkFiles(tempRoot).filter((f) => f.toLowerCase().endsWith('.glb')) : []),
  ]

  const used = new Set()
  const kaykitRes = ingestCurated(candidateFiles, KAYKIT_CURATED, KAYKIT_OUT, used)
  const crystalRes = ingestCurated(candidateFiles, CRYSTAL_CURATED, CRYSTAL_OUT, used)
  const indexedTotal = rebuildCc0Index()

  if (tempRoot) {
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true })
    } catch {
      // ignore temp cleanup failure
    }
  }

  console.log('\n=== Verdant Realms Resource Asset Ingest ===')
  console.log(`Updated public/models/cc0/index.json (${indexedTotal} .glb files indexed)`)
  console.log(`KayKit Resource Bits: ${kaykitNet.note}`)
  console.log(`  copied: ${kaykitRes.copied.length} | existing: ${kaykitRes.already.length} | missing: ${kaykitRes.missing.length}`)
  console.log(`iPoly3D Crystal Pack: ${crystalNet.note}`)
  console.log(`  copied: ${crystalRes.copied.length} | existing: ${crystalRes.already.length} | missing: ${crystalRes.missing.length}`)

  if (kaykitRes.missing.length > 0 || crystalRes.missing.length > 0) {
    console.log('\n[Fallback Active] Missing .glb files automatically use upgraded procedural ore/crystal meshes.')
    console.log('To upgrade to KayKit / iPoly3D .glb visuals:')
    console.log(`  1. Download KayKit Resource Bits: ${KAYKIT_PAGE_URL}`)
    console.log(`  2. Download iPoly3D Crystal Pack: ${CRYSTAL_PAGE_URL}`)
    console.log('  3. Drop the downloaded .zip (or .glb) files into `_incoming_assets/` and re-run `npm run fetch:resources`.')
  }
}

main().catch((err) => {
  console.warn('[fetch:resources] Non-fatal error:', err?.message || err)
  process.exit(0)
})
