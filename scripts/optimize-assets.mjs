#!/usr/bin/env node
/**
 * Optimizes active 3D `.glb` models (dedup + prune + EXT_meshopt_compression),
 * converts `public/stud-ui/*.png` to `.webp` (updating `src/` references),
 * and re-compresses `public/vfx/*.png` while preserving full RGBA alpha.
 *
 * Usage:
 *   node scripts/optimize-assets.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

const ROOT = process.cwd()
const SRC_DIR = path.join(ROOT, 'src')
const MODELS_DIR = path.join(ROOT, 'public', 'models')
const STUD_UI_DIR = path.join(ROOT, 'public', 'stud-ui')
const VFX_DIR = path.join(ROOT, 'public', 'vfx')

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkFiles(full, out)
    else if (entry.isFile()) out.push(full)
  }
  return out
}

async function optimizeGlbs() {
  await MeshoptDecoder.ready
  await MeshoptEncoder.ready

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
    })

  const glbs = walkFiles(MODELS_DIR).filter((f) => f.toLowerCase().endsWith('.glb'))
  let beforeBytes = 0
  let afterBytes = 0
  let optimizedCount = 0
  let skippedCount = 0

  for (const file of glbs) {
    const origSize = fs.statSync(file).size
    beforeBytes += origSize
    try {
      const doc = await io.read(file)
      // Preserve skinning/animation nodes & clips; dedup + prune + animation-safe meshopt
      await doc.transform(
        dedup(),
        prune({ keepLeaves: true }),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
      )
      const outBuf = await io.writeBinary(doc)
      if (outBuf.byteLength < origSize) {
        fs.writeFileSync(file, outBuf)
        afterBytes += outBuf.byteLength
        optimizedCount += 1
      } else {
        afterBytes += origSize
        skippedCount += 1
      }
    } catch (err) {
      console.warn(`Skipped GLB ${path.relative(ROOT, file)}:`, err.message)
      afterBytes += origSize
      skippedCount += 1
    }
  }

  console.log(
    `GLBs: ${glbs.length} processed (${optimizedCount} shrunk, ${skippedCount} unchanged) | ${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB`,
  )
}

async function convertStudUiToWebp() {
  const pngs = walkFiles(STUD_UI_DIR).filter((f) => f.toLowerCase().endsWith('.png'))
  if (pngs.length === 0) {
    console.log('stud-ui: no .png files left to convert.')
    return
  }

  let beforeBytes = 0
  let afterBytes = 0
  const convertedPairs = []

  for (const pngPath of pngs) {
    const origSize = fs.statSync(pngPath).size
    beforeBytes += origSize
    const webpPath = pngPath.replace(/\.png$/i, '.webp')
    const buf = await sharp(pngPath).webp({ quality: 85, effort: 6 }).toBuffer()
    fs.writeFileSync(webpPath, buf)
    afterBytes += buf.byteLength
    convertedPairs.push({
      oldWeb: '/' + path.relative(path.join(ROOT, 'public'), pngPath).split(path.sep).join('/'),
      newWeb: '/' + path.relative(path.join(ROOT, 'public'), webpPath).split(path.sep).join('/'),
      pngPath,
    })
  }

  // Update references in src/
  const srcFiles = walkFiles(SRC_DIR)
  let updatedSrcFiles = 0
  for (const sf of srcFiles) {
    let text = fs.readFileSync(sf, 'utf8')
    let changed = false
    for (const pair of convertedPairs) {
      if (text.includes(pair.oldWeb)) {
        text = text.split(pair.oldWeb).join(pair.newWeb)
        changed = true
      }
    }
    if (changed) {
      fs.writeFileSync(sf, text, 'utf8')
      updatedSrcFiles += 1
    }
  }

  // Remove redundant .png files under public/stud-ui/
  for (const pair of convertedPairs) {
    fs.unlinkSync(pair.pngPath)
  }

  console.log(
    `stud-ui PNG -> WebP: ${pngs.length} files (${updatedSrcFiles} src files updated) | ${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB`,
  )
}

async function optimizeVfxPngs() {
  const pngs = walkFiles(VFX_DIR).filter((f) => f.toLowerCase().endsWith('.png'))
  let beforeBytes = 0
  let afterBytes = 0
  let shrunk = 0

  for (const pngPath of pngs) {
    const origSize = fs.statSync(pngPath).size
    beforeBytes += origSize
    try {
      const buf = await sharp(pngPath)
        .png({ compressionLevel: 9, effort: 10, adaptiveFiltering: true })
        .toBuffer()
      if (buf.byteLength < origSize) {
        fs.writeFileSync(pngPath, buf)
        afterBytes += buf.byteLength
        shrunk += 1
      } else {
        afterBytes += origSize
      }
    } catch (err) {
      console.warn(`Skipped VFX PNG ${path.relative(ROOT, pngPath)}:`, err.message)
      afterBytes += origSize
    }
  }

  console.log(
    `vfx PNGs: ${pngs.length} scanned (${shrunk} shrunk, alpha preserved) | ${(beforeBytes / 1048576).toFixed(2)} MB -> ${(afterBytes / 1048576).toFixed(2)} MB`,
  )
}

await optimizeGlbs()
await convertStudUiToWebp()
await optimizeVfxPngs()
