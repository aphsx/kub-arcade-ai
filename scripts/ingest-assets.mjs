#!/usr/bin/env node
/**
 * Drop-in CC0 Asset Ingest Pipeline (Quaternius Ultimate Monsters / Stylized Nature / KayKit).
 * Scans `_incoming_assets/` (and existing `public/models/expansion/`) for `.glb` files:
 *  - Copies incoming `.glb`s into `public/models/expansion/monsters/` or `public/models/expansion/props/`
 *  - Parses GLB binary JSON chunk directly in Node to auto-map animation clips & compute normalized `autoScale`
 *  - Emits `src/game/assets/expansionManifest.generated.ts`
 *
 * Usage: node scripts/ingest-assets.mjs
 */

import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const INCOMING_DIR = path.join(ROOT, '_incoming_assets')
const EXP_MONSTERS_DIR = path.join(ROOT, 'public', 'models', 'expansion', 'monsters')
const EXP_PROPS_DIR = path.join(ROOT, 'public', 'models', 'expansion', 'props')
const OUT_MANIFEST = path.join(ROOT, 'src', 'game', 'assets', 'expansionManifest.generated.ts')

const MONSTER_HINTS =
  /wolf|crab|spider|scorpion|mummy|yeti|lich|drake|wraith|knight|stalker|goblin|golem|dragon|skeleton|orc|demon|slime|bat|bear|boar|boss|monster|creature|undead|pirate|bandit|marauder|colossus|templar/i

function walkGlbs(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkGlbs(full, out)
    else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.glb') {
      out.push(full)
    }
  }
  return out
}

function sanitizeKey(fileName) {
  return path
    .basename(fileName, path.extname(fileName))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/**
 * Reads GLB binary header + JSON chunk (chunk 0) directly in Node without Three.js.
 */
function parseGlbJson(filePath) {
  try {
    const buf = fs.readFileSync(filePath)
    if (buf.length < 20) return null
    const magic = buf.readUInt32LE(0)
    if (magic !== 0x46546c67) return null // 'glTF'
    const chunkLen = buf.readUInt32LE(12)
    const chunkType = buf.readUInt32LE(16)
    if (chunkType !== 0x4e4f534a) return null // 'JSON'
    const jsonStr = buf.subarray(20, 20 + chunkLen).toString('utf8')
    return JSON.parse(jsonStr)
  } catch {
    return null
  }
}

function mapAnimationAliases(gltf) {
  const names = (gltf?.animations || []).map((a) => String(a?.name || '')).filter(Boolean)
  const find = (re) => names.find((n) => re.test(n)) || null
  return {
    clips: names,
    idle: find(/idle|stand|breath/i),
    walk: find(/walk|patrol|move/i),
    sprint: find(/run|sprint|gallop|charge|fly/i),
    attack: find(/attack|bite|slash|punch|claw|cast|shoot|swing/i),
    hit: find(/hit|hurt|damage|flinch|recieve/i),
    death: find(/death|die|dead/i),
  }
}

function computeAutoScale(gltf, targetHeight) {
  let minY = Infinity
  let maxY = -Infinity
  const meshes = gltf?.meshes || []
  const accessors = gltf?.accessors || []
  for (const m of meshes) {
    for (const prim of m.primitives || []) {
      const posIdx = prim?.attributes?.POSITION
      if (typeof posIdx !== 'number') continue
      const acc = accessors[posIdx]
      if (Array.isArray(acc?.min) && acc.min.length >= 2) {
        if (acc.min[1] < minY) minY = acc.min[1]
      }
      if (Array.isArray(acc?.max) && acc.max.length >= 2) {
        if (acc.max[1] > maxY) maxY = acc.max[1]
      }
    }
  }
  const height = Number.isFinite(minY) && Number.isFinite(maxY) ? maxY - minY : 0
  if (height <= 0.05) return 1
  const raw = targetHeight / height
  return Math.round(Math.max(0.15, Math.min(6.0, raw)) * 1000) / 1000
}

function main() {
  fs.mkdirSync(EXP_MONSTERS_DIR, { recursive: true })
  fs.mkdirSync(EXP_PROPS_DIR, { recursive: true })

  // 1. Copy incoming GLBs into expansion/monsters or expansion/props
  const incomingGlbs = walkGlbs(INCOMING_DIR)
  let copiedCount = 0
  for (const src of incomingGlbs) {
    const gltf = parseGlbJson(src)
    const hasAnims = Array.isArray(gltf?.animations) && gltf.animations.length > 0
    const isMonster = hasAnims || MONSTER_HINTS.test(src)
    const destDir = isMonster ? EXP_MONSTERS_DIR : EXP_PROPS_DIR
    const dest = path.join(destDir, path.basename(src))
    fs.copyFileSync(src, dest)
    copiedCount += 1
  }

  // 2. Scan all expansion monsters & props and extract metadata
  const monsters = {}
  for (const file of walkGlbs(EXP_MONSTERS_DIR)) {
    const key = sanitizeKey(file)
    const gltf = parseGlbJson(file)
    const animMap = mapAnimationAliases(gltf)
    monsters[key] = {
      url: `/models/expansion/monsters/${path.basename(file)}`,
      autoScale: computeAutoScale(gltf, 1.9),
      animMap,
    }
  }

  const props = {}
  for (const file of walkGlbs(EXP_PROPS_DIR)) {
    const key = sanitizeKey(file)
    const gltf = parseGlbJson(file)
    props[key] = {
      url: `/models/expansion/props/${path.basename(file)}`,
      autoScale: computeAutoScale(gltf, 2.5),
    }
  }

  // 3. Emit TypeScript manifest
  const ts = `/* Auto-generated by scripts/ingest-assets.mjs — do not edit manually */

export interface ExpansionAnimMap {
  clips: string[]
  idle: string | null
  walk: string | null
  sprint: string | null
  attack: string | null
  hit: string | null
  death: string | null
}

export interface ExpansionMonsterEntry {
  url: string
  autoScale: number
  animMap: ExpansionAnimMap
}

export interface ExpansionPropEntry {
  url: string
  autoScale: number
}

export const EXPANSION_MONSTERS: Record<string, ExpansionMonsterEntry> = ${JSON.stringify(monsters, null, 2)}

export const EXPANSION_PROPS: Record<string, ExpansionPropEntry> = ${JSON.stringify(props, null, 2)}
`

  fs.mkdirSync(path.dirname(OUT_MANIFEST), { recursive: true })
  fs.writeFileSync(OUT_MANIFEST, ts, 'utf8')
  console.log(
    `[ingest] Copied ${copiedCount} incoming GLBs. Manifest written: ${Object.keys(monsters).length} monsters, ${Object.keys(props).length} props -> ${path.relative(ROOT, OUT_MANIFEST)}`,
  )
}

main()
