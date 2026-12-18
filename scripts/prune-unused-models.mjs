#!/usr/bin/env node
/**
 * Prunes unreferenced `.glb` files under `public/models/`.
 *
 * Usage:
 *   node scripts/prune-unused-models.mjs --dry-run
 *   node scripts/prune-unused-models.mjs --apply
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const SRC_DIR = path.join(ROOT, 'src')
const PUBLIC_DIR = path.join(ROOT, 'public')
const MODELS_DIR = path.join(PUBLIC_DIR, 'models')

const args = new Set(process.argv.slice(2))
const APPLY = args.has('--apply')
const DRY_RUN = !APPLY || args.has('--dry-run')

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else if (entry.isFile()) out.push(full)
  }
  return out
}

function toPosixWebPath(absPath) {
  return '/' + path.relative(PUBLIC_DIR, absPath).split(path.sep).join('/')
}

function buildReferencedSet() {
  const referencedWebPaths = new Set()
  const referencedBasenames = new Set()
  const srcFiles = walkFiles(SRC_DIR)

  const webPathRegex = /['"`](\/models\/[^'"`\s]+?\.glb)['"`]/g
  const basenameRegex = /([A-Za-z0-9_.-]+\.glb)/g

  for (const file of srcFiles) {
    const text = fs.readFileSync(file, 'utf8')
    for (const m of text.matchAll(webPathRegex)) {
      referencedWebPaths.add(m[1])
    }
    for (const m of text.matchAll(basenameRegex)) {
      referencedBasenames.add(m[1])
    }
  }

  return { referencedWebPaths, referencedBasenames }
}

function removeEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return 0
  let removed = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = path.join(dir, entry.name)
      removed += removeEmptyDirs(sub)
    }
  }
  if (dir !== MODELS_DIR && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir)
    removed += 1
  }
  return removed
}

function syncIndexJson(indexPath, keptWebPaths) {
  if (!fs.existsSync(indexPath)) return
  try {
    const data = JSON.parse(fs.readFileSync(indexPath, 'utf8'))
    if (!Array.isArray(data.files)) return
    const filtered = data.files.filter((f) => {
      if (!f.endsWith('.glb')) return true
      return keptWebPaths.has(f)
    })
    const updated = {
      ...data,
      generatedAt: new Date().toISOString(),
      files: filtered,
    }
    fs.writeFileSync(indexPath, JSON.stringify(updated, null, 2) + '\n', 'utf8')
    console.log(`Synced ${path.relative(ROOT, indexPath)}: ${data.files.length} -> ${filtered.length} entries`)
  } catch (err) {
    console.warn(`Could not sync ${indexPath}:`, err.message)
  }
}

const { referencedWebPaths, referencedBasenames } = buildReferencedSet()
const allGlbs = walkFiles(MODELS_DIR).filter((f) => f.toLowerCase().endsWith('.glb'))

const kept = []
const orphans = []
let keptBytes = 0
let orphanBytes = 0

for (const absPath of allGlbs) {
  const webPath = toPosixWebPath(absPath)
  const base = path.basename(absPath)
  const size = fs.statSync(absPath).size

  // Keep if exact web path is referenced OR basename is referenced in src/
  const isReferenced = referencedWebPaths.has(webPath) || referencedBasenames.has(base)
  if (isReferenced) {
    kept.push({ absPath, webPath, size })
    keptBytes += size
  } else {
    orphans.push({ absPath, webPath, size })
    orphanBytes += size
  }
}

console.log(`Mode: ${DRY_RUN ? 'DRY-RUN (no files modified)' : 'APPLY'}`)
console.log(`Total .glb scanned: ${allGlbs.length}`)
console.log(`Kept referenced:    ${kept.length} (${(keptBytes / 1048576).toFixed(2)} MB)`)
console.log(`Orphans to prune:   ${orphans.length} (${(orphanBytes / 1048576).toFixed(2)} MB)`)

if (!DRY_RUN) {
  for (const item of orphans) {
    fs.unlinkSync(item.absPath)
  }
  const removedDirs = removeEmptyDirs(MODELS_DIR)
  const keptWebPathSet = new Set(kept.map((k) => k.webPath))
  syncIndexJson(path.join(MODELS_DIR, 'cc0', 'index.json'), keptWebPathSet)
  syncIndexJson(path.join(MODELS_DIR, 'town_v2', 'index.json'), keptWebPathSet)
  console.log(`Deleted ${orphans.length} orphan .glb files and ${removedDirs} empty directories.`)
}
