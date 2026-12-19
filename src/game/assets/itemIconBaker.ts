import * as THREE from 'three'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import { getCachedMany, ICON_CACHE_VER, setCached } from './clientCache'
import {
  buildItemIconMesh,
  disposeObjectResources,
  type CloneModelFn,
} from '@/game/rendering/equipmentVisuals'
import { enqueueOffscreenRender } from '@/game/rendering/SharedOffscreenRenderer'
import type { ItemInstance, ItemTemplate } from '@/game/types'

const RENDER_SIZE = 160
const OUT_SIZE = 160
const INK_COLOR = '#161820'
const OUTLINE_RADIUS = 5.5

const iconCache: Record<string, string> = Object.create(null)
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let readCanvas: HTMLCanvasElement | null = null
let spriteCanvas: HTMLCanvasElement | null = null
let maskCanvas: HTMLCanvasElement | null = null
let outCanvas: HTMLCanvasElement | null = null

function ensureBakeStage(): boolean {
  if (scene && camera && readCanvas && spriteCanvas && maskCanvas && outCanvas) return true
  if (typeof document === 'undefined') return false

  readCanvas = document.createElement('canvas')
  readCanvas.width = RENDER_SIZE
  readCanvas.height = RENDER_SIZE

  spriteCanvas = document.createElement('canvas')
  spriteCanvas.width = OUT_SIZE
  spriteCanvas.height = OUT_SIZE

  maskCanvas = document.createElement('canvas')
  maskCanvas.width = OUT_SIZE
  maskCanvas.height = OUT_SIZE

  outCanvas = document.createElement('canvas')
  outCanvas.width = OUT_SIZE
  outCanvas.height = OUT_SIZE

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(30, 1, 0.05, 40)

  // Bright, punchy cartoon studio lighting to match Stud-ink 2D icons
  const lightKey = new THREE.DirectionalLight(0xffffff, 2.7)
  lightKey.position.set(2.2, 3.6, 3.0)
  scene.add(lightKey)

  const lightFill = new THREE.DirectionalLight(0xc4dcff, 1.25)
  lightFill.position.set(-2.4, 1.4, 1.6)
  scene.add(lightFill)

  const lightRim = new THREE.DirectionalLight(0xfff1c2, 1.8)
  lightRim.position.set(-1.5, 2.5, -2.5)
  scene.add(lightRim)

  const lightAmb = new THREE.AmbientLight(0xffffff, 1.35)
  scene.add(lightAmb)

  return true
}

function frameObject(root: THREE.Object3D): void {
  if (!camera) return
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty()) {
    camera.position.set(0, 0.5, 2.0)
    camera.lookAt(0, 0.4, 0)
    return
  }
  const size = new THREE.Vector3()
  const center = new THREE.Vector3()
  box.getSize(size)
  box.getCenter(center)
  const maxDim = Math.max(size.x, size.y, size.z, 0.2)
  const dist = maxDim * 1.65
  camera.position.set(center.x + dist * 0.42, center.y + dist * 0.28, center.z + dist * 0.96)
  camera.near = Math.max(0.02, dist / 40)
  camera.far = dist * 12
  camera.updateProjectionMatrix()
  camera.lookAt(center)
}

/**
 * Auto-crops the 3D render to its tight visible bounds, scales it up to fill ~82% of the tile,
 * boosts saturation/contrast, and draws a bold #161820 cartoon ink outline + hard shadow
 * so 3D items match the 2D Stud-ink icon style seamlessly.
 */
function stylizeBakedIcon(sourceCanvas: HTMLCanvasElement): string | null {
  if (!readCanvas || !spriteCanvas || !maskCanvas || !outCanvas) return null
  const rCtx = readCanvas.getContext('2d', { willReadFrequently: true })
  const sCtx = spriteCanvas.getContext('2d')
  const mCtx = maskCanvas.getContext('2d')
  const oCtx = outCanvas.getContext('2d')
  if (!rCtx || !sCtx || !mCtx || !oCtx) return null

  rCtx.clearRect(0, 0, RENDER_SIZE, RENDER_SIZE)
  rCtx.drawImage(sourceCanvas, 0, 0, RENDER_SIZE, RENDER_SIZE)

  const img = rCtx.getImageData(0, 0, RENDER_SIZE, RENDER_SIZE)
  const data = img.data
  let minX = RENDER_SIZE
  let minY = RENDER_SIZE
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < RENDER_SIZE; y++) {
    const rowOff = y * RENDER_SIZE * 4
    for (let x = 0; x < RENDER_SIZE; x++) {
      if (data[rowOff + x * 4 + 3] > 14) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (maxX < minX || maxY < minY) return null

  const cropW = maxX - minX + 1
  const cropH = maxY - minY + 1
  // Leave comfortable room for the bold ink outline + bottom drop shadow
  const pad = Math.ceil(OUTLINE_RADIUS + 8)
  const avail = OUT_SIZE - pad * 2
  const scale = Math.min(avail / cropW, avail / cropH)
  const drawW = cropW * scale
  const drawH = cropH * scale
  const dx = (OUT_SIZE - drawW) * 0.5
  const dy = (OUT_SIZE - drawH) * 0.5 - 1

  // 1. Draw vivid, punchy cropped 3D sprite
  sCtx.clearRect(0, 0, OUT_SIZE, OUT_SIZE)
  sCtx.save()
  sCtx.imageSmoothingEnabled = true
  sCtx.imageSmoothingQuality = 'high'
  sCtx.filter = 'saturate(1.38) contrast(1.16) brightness(1.08)'
  sCtx.drawImage(readCanvas, minX, minY, cropW, cropH, dx, dy, drawW, drawH)
  sCtx.restore()

  // 2. Build solid dark ink silhouette mask
  mCtx.clearRect(0, 0, OUT_SIZE, OUT_SIZE)
  mCtx.globalCompositeOperation = 'source-over'
  mCtx.drawImage(spriteCanvas, 0, 0)
  mCtx.globalCompositeOperation = 'source-in'
  mCtx.fillStyle = INK_COLOR
  mCtx.fillRect(0, 0, OUT_SIZE, OUT_SIZE)
  mCtx.globalCompositeOperation = 'source-over'

  // 3. Composite: hard cartoon bottom shadow -> thick smooth ink outline -> vivid 3D sprite
  oCtx.clearRect(0, 0, OUT_SIZE, OUT_SIZE)

  // Hard offset shadow beneath the ink border
  oCtx.save()
  oCtx.globalAlpha = 0.65
  oCtx.drawImage(maskCanvas, 0, OUTLINE_RADIUS + 3.5)
  oCtx.restore()

  // Two concentric rings of silhouette stamps create a smooth, solid cartoon ink stroke
  const rings: Array<{ r: number; steps: number }> = [
    { r: OUTLINE_RADIUS, steps: 20 },
    { r: OUTLINE_RADIUS * 0.52, steps: 12 },
  ]
  for (const ring of rings) {
    for (let i = 0; i < ring.steps; i++) {
      const ang = (i / ring.steps) * Math.PI * 2
      oCtx.drawImage(maskCanvas, Math.cos(ang) * ring.r, Math.sin(ang) * ring.r)
    }
  }

  // Vivid 3D item on top
  oCtx.drawImage(spriteCanvas, 0, 0)

  try {
    return outCanvas.toDataURL('image/png')
  } catch {
    return null
  }
}

function bakeMeshWithRenderer(
  root: THREE.Object3D,
  sharedRenderer: THREE.WebGLRenderer,
  sourceCanvas: HTMLCanvasElement,
): string | null {
  if (!ensureBakeStage() || !scene || !camera) return null
  scene.add(root)
  frameObject(root)
  sharedRenderer.setClearColor(0x000000, 0)
  sharedRenderer.render(scene, camera)
  const url = stylizeBakedIcon(sourceCanvas)
  scene.remove(root)
  disposeObjectResources(root)
  return url
}

export async function bakeItemIconAsync(
  item: ItemTemplate | ItemInstance,
  cloneModelFn?: CloneModelFn,
): Promise<string | null> {
  if (!item?.templateId) return null
  if (iconCache[item.templateId]) return iconCache[item.templateId]
  if (!ensureBakeStage()) return null

  const url = await enqueueOffscreenRender<string | null>(
    RENDER_SIZE,
    RENDER_SIZE,
    (sharedRenderer, sourceCanvas) => {
      const mesh = buildItemIconMesh(item, cloneModelFn)
      return bakeMeshWithRenderer(mesh, sharedRenderer, sourceCanvas)
    },
  )
  if (url) {
    iconCache[item.templateId] = url
    if (ITEM_TEMPLATES[item.templateId]) {
      ITEM_TEMPLATES[item.templateId].iconUrl = url
    }
    void setCached(`${ICON_CACHE_VER}:${item.templateId}`, url)
  }
  return url
}

/**
 * Non-blocking background icon baker: hydrates cached 3D icons from IndexedDB first
 * and only GPU-bakes uncached templates via the single SharedOffscreenRenderer.
 */
export function bakeTemplateIconsDeferred(
  cloneModelFn?: CloneModelFn,
  onBatchComplete?: () => void,
  isCancelled?: () => boolean,
  batchSize = 4,
): void {
  const candidates = Object.values(ITEM_TEMPLATES).filter(
    (tpl) => !iconCache[tpl.templateId] && !getStudIconUrl(tpl),
  )
  if (candidates.length === 0) {
    onBatchComplete?.()
    return
  }

  const keys = candidates.map((tpl) => `${ICON_CACHE_VER}:${tpl.templateId}`)
  void getCachedMany<string>(keys).then((cachedMap) => {
    if (isCancelled?.()) return
    let hydratedAny = false
    const queue: typeof candidates = []
    for (const tpl of candidates) {
      const hit = cachedMap.get(`${ICON_CACHE_VER}:${tpl.templateId}`)
      if (hit && typeof hit === 'string') {
        iconCache[tpl.templateId] = hit
        tpl.iconUrl = hit
        hydratedAny = true
      } else {
        queue.push(tpl)
      }
    }

    if (queue.length === 0) {
      onBatchComplete?.()
      return
    }
    if (hydratedAny) {
      onBatchComplete?.()
    }
    if (!ensureBakeStage()) return

    let idx = 0
    const runSlice = () => {
      if (isCancelled?.()) return
      const slice = queue.slice(idx, idx + batchSize)
      idx += slice.length
      void enqueueOffscreenRender<void>(RENDER_SIZE, RENDER_SIZE, (sharedRenderer, sourceCanvas) => {
        for (const tpl of slice) {
          if (isCancelled?.()) return
          const mesh = buildItemIconMesh(tpl, cloneModelFn)
          const url = bakeMeshWithRenderer(mesh, sharedRenderer, sourceCanvas)
          if (url) {
            iconCache[tpl.templateId] = url
            if (ITEM_TEMPLATES[tpl.templateId]) {
              ITEM_TEMPLATES[tpl.templateId].iconUrl = url
            }
            void setCached(`${ICON_CACHE_VER}:${tpl.templateId}`, url)
          }
        }
      }).then(() => {
        if (isCancelled?.()) return
        if (idx < queue.length) {
          window.setTimeout(runSlice, 0)
        } else {
          onBatchComplete?.()
        }
      })
    }
    window.setTimeout(runSlice, 0)
  })
}

export function getBakedIconUrl(templateId?: string | null): string | null {
  if (!templateId) return null
  if (iconCache[templateId]) return iconCache[templateId]
  return ITEM_TEMPLATES[templateId]?.iconUrl || null
}

const STUD_INK_ICON_BY_TEMPLATE: Record<string, string> = {
  con_hp_potion: '/stud-ui/icons_ink/potion_ink.webp',
  con_mega_potion: '/stud-ui/icons_ink/potion_ink.webp',
  mat_wood: '/stud-ui/icons_ink/torch_ink.webp',
  mat_iron: '/stud-ui/icons_ink/gear_ink.webp',
  mat_rune: '/stud-ui/icons_ink/orb_ink.webp',
  mat_mythril: '/stud-ui/icons_ink/gem_ink.png',
  mat_core: '/stud-ui/icons_ink/chest_ink.webp',
  mat_seal: '/stud-ui/icons_ink/key_ink.webp',
  acc_lucky_charm: '/stud-ui/icons_ink/lucky_charm_ink.webp',
  acc_ruby_ring: '/stud-ui/icons_ink/ruby_ring_ink.webp',
  acc_kub_signet: '/stud-ui/icons_ink/kub_signet_ink.webp',
  acc_dragon_amulet: '/stud-ui/icons_ink/dragon_amulet_ink.webp',
  cloak_traveler: '/stud-ui/icons_ink/traveler_cloak_ink.webp',
  cloak_crimson_royal: '/stud-ui/icons_ink/crimson_royal_cape_ink.webp',
  cloak_astral_mantle: '/stud-ui/icons_ink/astral_mantle_ink.webp',
  cloak_wyvern_wings: '/stud-ui/icons_ink/wyvern_wings_ink.webp',
  wpn_rusty_bow: '/stud-ui/icons_ink/rusty_bow_ink.webp',
  wpn_duelist_rapier: '/stud-ui/icons_ink/rapier_gilded_ink.webp',
  off_hunter_quiver: '/stud-ui/icons_ink/hunter_quiver_ink.webp',
  wpn_runeblade: '/stud-ui/icons_ink/runeblade_emerald_ink.webp',
  wpn_sunforged_blade: '/stud-ui/icons_ink/sunforged_blade_ink.webp',
  wpn_spiked_mace: '/stud-ui/icons_ink/spiked_mace_ink.webp',
  wpn_crag_morningstar: '/stud-ui/icons_ink/crag_morningstar_ink.webp',
  wpn_colossus_warhammer: '/stud-ui/icons_ink/colossus_warhammer_ink.webp',
  wpn_vanguard_spear: '/stud-ui/icons_ink/vanguard_spear_ink.webp',
  wpn_sovereign_halberd: '/stud-ui/icons_ink/sovereign_halberd_ink.webp',
  wpn_apprentice_staff: '/stud-ui/icons_ink/apprentice_staff_ink.webp',
  wpn_ember_wand: '/stud-ui/icons_ink/ember_wand_ink.webp',
  wpn_arcane_staff: '/stud-ui/icons_ink/arcane_staff_ink.webp',
  wpn_starlight_wand: '/stud-ui/icons_ink/starlight_wand_ink.webp',
  wpn_astral_staff: '/stud-ui/icons_ink/astral_staff_ink.webp',
  wpn_rogue_dagger: '/stud-ui/icons_ink/rogue_dagger_ink.webp',
  wpn_iron_knuckles: '/stud-ui/icons_ink/iron_knuckles_ink.webp',
  wpn_shadow_fang: '/stud-ui/icons_ink/shadow_fang_ink.webp',
  wpn_shadow_claws: '/stud-ui/icons_ink/shadow_claws_ink.webp',
  off_oak_shield: '/stud-ui/icons_ink/oak_shield_ink.webp',
  off_iron_kite: '/stud-ui/icons_ink/iron_kite_ink.webp',
  off_aegis_shield: '/stud-ui/icons_ink/aegis_shield_ink.webp',
  off_wind_quiver: '/stud-ui/icons_ink/wind_quiver_ink.webp',
  off_spell_tome: '/stud-ui/icons_ink/spell_tome_ink.webp',
  off_star_grimoire: '/stud-ui/icons_ink/star_grimoire_ink.webp',
  head_iron_helm: '/stud-ui/icons_ink/iron_helm_ink.webp',
  head_bear_pelt: '/stud-ui/icons_ink/bear_pelt_ink.webp',
  head_mage_hat: '/stud-ui/icons_ink/mage_hat_ink.webp',
  wpn_elven_bow: '/stud-ui/icons_ink/elven_bow_ink.webp',
  wpn_mythril_bow: '/stud-ui/icons_ink/mythril_bow_ink.webp',
  wpn_dragon_bow: '/stud-ui/icons_ink/dragon_bow_ink.webp',
  wpn_iron_blade: '/stud-ui/icons_ink/iron_blade_ink.webp',
  wpn_knight_sword: '/stud-ui/icons_ink/knight_sword_ink.webp',
  head_ranger_hood: '/stud-ui/icons_ink/ranger_hood_ink.webp',
  head_mythril_crown: '/stud-ui/icons_ink/mythril_crown_ink.webp',
  head_wyvern_crest: '/stud-ui/icons_ink/wyvern_crest_ink.webp',
  cons_hp_potion: '/stud-ui/icons_ink/hp_potion_ink.webp',
  cons_elixir: '/stud-ui/icons_ink/sovereign_elixir_ink.webp',
  cons_food_atk: '/stud-ui/icons_ink/frontier_feast_ink.webp',
  cons_food_hp: '/stud-ui/icons_ink/hearty_stew_ink.webp',
  mat_astral_ore: '/stud-ui/icons_ink/astral_ore_ink.webp',
  body_steel_plate: '/stud-ui/icons_ink/steel_plate_ink.webp',
  body_fur_harness: '/stud-ui/icons_ink/fur_harness_ink.webp',
  body_arcane_robe: '/stud-ui/icons_ink/arcane_robe_ink.webp',
  body_leather_jerkin: '/stud-ui/icons_ink/leather_jerkin_ink.webp',
  body_shadow_garb: '/stud-ui/icons_ink/shadow_garb_ink.webp',
  body_emerald_mail: '/stud-ui/icons_ink/emerald_mail_ink.webp',
  body_mythril_plate: '/stud-ui/icons_ink/mythril_plate_ink.webp',
  body_dragonscale: '/stud-ui/icons_ink/dragonscale_mail_ink.webp',
}

// gem_ink.png does not exist in icons_ink; map mat_mythril to gear_ink or orb_ink
STUD_INK_ICON_BY_TEMPLATE.mat_mythril = '/stud-ui/icons_ink/orb_ink.webp'

export function getStudIconUrl(item: Partial<ItemInstance> | string | null | undefined): string | null {
  if (!item) return null
  const tplId = typeof item === 'string' ? item : item.templateId
  if (tplId && STUD_INK_ICON_BY_TEMPLATE[tplId]) {
    return STUD_INK_ICON_BY_TEMPLATE[tplId]
  }
  if (typeof item !== 'string') {
    if (item.slot === 'cloak') return '/stud-ui/icons_ink/cloak_crimson_ink.webp'
    if (item.slot === 'body') return '/stud-ui/icons_ink/armor_royal_ink.webp'
    if (item.category === 'consumable') return '/stud-ui/icons_ink/potion_ink.webp'
    if (item.matKey === 'core') return '/stud-ui/icons_ink/chest_ink.webp'
    if (item.matKey === 'rune') return '/stud-ui/icons_ink/orb_ink.webp'
    if (item.matKey === 'iron') return '/stud-ui/icons_ink/gear_ink.webp'
    if (item.matKey === 'wood') return '/stud-ui/icons_ink/torch_ink.webp'
    if (item.matKey === 'seal') return '/stud-ui/icons_ink/key_ink.webp'
  }
  return null
}

export function resolveItemIconUrl(item: Partial<ItemInstance> | string | null | undefined): string | null {
  if (!item) return null
  const studUrl = getStudIconUrl(item)
  if (studUrl) return studUrl
  if (typeof item === 'string') return getBakedIconUrl(item)
  // Always prefer freshly baked 3D icon for this template so 3D visual upgrades update old saved items immediately
  return getBakedIconUrl(item.templateId) || item.iconUrl || null
}

export function applyIconUrlToItem(item: ItemInstance | null | undefined): void {
  if (!item) return
  const url = getStudIconUrl(item) || getBakedIconUrl(item.templateId) || item.iconUrl
  if (url) item.iconUrl = url
}
