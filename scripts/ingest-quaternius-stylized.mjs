#!/usr/bin/env node
/**
 * Ingests the CC0 Quaternius packs used by the anime / hand-painted art direction:
 *
 *   - Stylized Nature MegaKit (standard, glTF)   -> public/models/quaternius/nature/
 *   - Medieval Village MegaKit (standard, glTF)  -> public/models/quaternius/village/
 *
 * Both packs are CC0 1.0 by Quaternius (https://quaternius.com). Download them yourself
 * (quaternius.com / itch.io, or a CC0 mirror) and pass the folders that hold the .gltf files.
 *
 * Each selected model is written as a single self-contained .glb:
 *   - normal / roughness / ORM maps are dropped (toon shading doesn't use them, and they
 *     triple download size), materials become fully rough + non-metal,
 *   - base colour textures are resized to <= 512px and re-encoded as WebP,
 *   - dedup + prune + meshopt compression (same pipeline as optimize-assets.mjs).
 *
 * Usage:
 *   node scripts/ingest-quaternius-stylized.mjs --nature <dir> --village <dir>
 */
import fs from 'node:fs'
import path from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'

const ROOT = process.cwd()
const OUT_NATURE = path.join(ROOT, 'public', 'models', 'quaternius', 'nature')
const OUT_VILLAGE = path.join(ROOT, 'public', 'models', 'quaternius', 'village')

/** Nature models referenced from src/game/assets/assetManifest.ts (QUATERNIUS_NATURE). */
export const NATURE_MODELS = [
  'CommonTree_1',
  'CommonTree_2',
  'CommonTree_4',
  'CommonTree_5',
  'CherryBlossom_4',
  'CherryBlossom_5',
  'TallThick_1',
  'Pine_2',
  'Pine_3',
  'Birch_1',
  'Birch_4',
  'TwistedTree_5',
  'Bush_Large',
  'Bush_Common',
  'Flower_3_Group',
  'Flower_4_Group',
  'Rock_Big_1',
  'Rock_Big_2',
  'Rock_Medium_1',
  'Rock_Medium_3',
  'Rock_Medium_4',
  'Grass_Common_Tall',
]

/** Modular village pieces used by src/game/rendering/world/medievalHouse.ts. */
export const VILLAGE_MODELS = [
  'Wall_Plaster_Straight',
  'Wall_Plaster_WoodGrid',
  'Wall_Plaster_Window_Wide_Round',
  'Wall_Plaster_Door_Round',
  'Wall_UnevenBrick_Straight',
  'Wall_UnevenBrick_Window_Wide_Round',
  'Corner_Exterior_Wood',
  'Door_1_Round',
  'Window_Wide_Round1',
  'WindowShutters_Wide_Round_Open',
  'Roof_RoundTiles_4x4',
  'Roof_RoundTiles_4x6',
  'Roof_RoundTiles_6x6',
  'Roof_Front_Brick4',
  'Roof_Front_Brick6',
  'Prop_Chimney',
  'Prop_Crate',
  'Prop_Wagon',
  'Prop_WoodenFence_Single',
]

function argValue(flag) {
  const i = process.argv.indexOf(flag)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function ingest(io, srcDir, names, outDir) {
  fs.mkdirSync(outDir, { recursive: true })
  let total = 0
  for (const name of names) {
    const src = path.join(srcDir, `${name}.gltf`)
    if (!fs.existsSync(src)) {
      console.warn(`  missing ${name}.gltf — skipped`)
      continue
    }
    const doc = await io.read(src)
    for (const mat of doc.getRoot().listMaterials()) {
      mat.setNormalTexture(null)
      mat.setMetallicRoughnessTexture(null)
      mat.setOcclusionTexture(null)
      mat.setMetallicFactor(0)
      mat.setRoughnessFactor(1)
    }
    await doc.transform(
      dedup(),
      prune({ keepLeaves: false }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    )
    const out = path.join(outDir, `${name}.glb`)
    await io.write(out, doc)
    const size = fs.statSync(out).size
    total += size
    console.log(`  ${name}.glb  ${(size / 1024).toFixed(0)} KB`)
  }
  console.log(`  -> ${(total / 1024 / 1024).toFixed(2)} MB in ${path.relative(ROOT, outDir)}`)
}

async function main() {
  const natureDir = argValue('--nature')
  const villageDir = argValue('--village')
  if (!natureDir && !villageDir) {
    console.error('Usage: node scripts/ingest-quaternius-stylized.mjs --nature <dir> --village <dir>')
    process.exit(1)
  }
  await MeshoptDecoder.ready
  await MeshoptEncoder.ready
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

  if (natureDir) {
    console.log('Stylized Nature MegaKit')
    await ingest(io, path.resolve(natureDir), NATURE_MODELS, OUT_NATURE)
  }
  if (villageDir) {
    console.log('Medieval Village MegaKit')
    await ingest(io, path.resolve(villageDir), VILLAGE_MODELS, OUT_VILLAGE)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
