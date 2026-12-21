import * as THREE from 'three'

/**
 * The Quaternius Stylized Nature kit ships some leaf atlases in colours that read as "wrong" in
 * a hand-painted forest: TallThick is cobalt blue, Birch is burnt orange, TwistedTree is red and
 * CherryBlossom is saturated violet. Instance tints only multiply, so they can't turn blue into
 * green; this remaps the hue of each leaf texture once at load (bark is left alone) into the
 * game's warm, saturated-but-natural anime palette.
 */
export interface FoliageRecolor {
  /** Target hue 0..1 (HSL) */
  hue: number
  /** Saturation multiplier */
  sat: number
  /** Lightness multiplier */
  light: number
  /** How much of the texture's own hue variation to keep (0..1) */
  keepVariation?: number
}

export const FOLIAGE_RECOLOR: Record<string, FoliageRecolor> = {
  // blue -> deep emerald
  tree_fat: { hue: 0.37, sat: 0.85, light: 1.12, keepVariation: 0.3 },
  // orange -> fresh yellow-green
  tree_simple: { hue: 0.22, sat: 0.8, light: 1.15, keepVariation: 0.35 },
  tree_small: { hue: 0.22, sat: 0.8, light: 1.15, keepVariation: 0.35 },
  // violet -> soft sakura pink (kept as the pastel accent trees)
  tree_oak_fall: { hue: 0.94, sat: 0.62, light: 1.14, keepVariation: 0.3 },
  tree_detailed_fall: { hue: 0.94, sat: 0.62, light: 1.14, keepVariation: 0.3 },
  // red -> olive/jade green
  tree_plateau: { hue: 0.3, sat: 0.8, light: 1.1, keepVariation: 0.3 },
}

const cache = new Map<string, THREE.Texture>()

function recolorTexture(src: THREE.Texture, cfg: FoliageRecolor): THREE.Texture | null {
  const key = `${src.uuid}:${cfg.hue}:${cfg.sat}:${cfg.light}:${cfg.keepVariation ?? 0.3}`
  const hit = cache.get(key)
  if (hit) return hit
  const img = src.image as CanvasImageSource & { width?: number; height?: number }
  const w = img?.width
  const h = img?.height
  if (!w || !h || typeof document === 'undefined') return null

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, w, h)
  const px = data.data
  const c = new THREE.Color()
  const hsl = { h: 0, s: 0, l: 0 }

  // Mean hue of the visible, coloured pixels = the hue we are moving away from
  let sx = 0
  let sy = 0
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue
    c.setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255)
    c.getHSL(hsl)
    if (hsl.s < 0.12) continue
    sx += Math.cos(hsl.h * Math.PI * 2) * hsl.s
    sy += Math.sin(hsl.h * Math.PI * 2) * hsl.s
  }
  const meanHue = (Math.atan2(sy, sx) / (Math.PI * 2) + 1) % 1
  const keep = cfg.keepVariation ?? 0.3

  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue
    c.setRGB(px[i] / 255, px[i + 1] / 255, px[i + 2] / 255)
    c.getHSL(hsl)
    if (hsl.s < 0.05) continue
    let dh = hsl.h - meanHue
    if (dh > 0.5) dh -= 1
    else if (dh < -0.5) dh += 1
    const nh = (cfg.hue + dh * keep + 1) % 1
    const ns = Math.min(1, hsl.s * cfg.sat)
    const nl = Math.min(0.9, hsl.l * cfg.light)
    c.setHSL(nh, ns, nl)
    px[i] = Math.round(c.r * 255)
    px[i + 1] = Math.round(c.g * 255)
    px[i + 2] = Math.round(c.b * 255)
  }
  ctx.putImageData(data, 0, 0)

  const tex = new THREE.CanvasTexture(canvas)
  tex.flipY = src.flipY
  tex.colorSpace = src.colorSpace
  tex.wrapS = src.wrapS
  tex.wrapT = src.wrapT
  tex.anisotropy = src.anisotropy
  tex.channel = src.channel
  tex.needsUpdate = true
  cache.set(key, tex)
  return tex
}

/** Recolors only `Leaves_*` materials of a loaded prop scene; bark and other parts are untouched. */
export function recolorFoliage(key: string, root: THREE.Object3D): void {
  const cfg = FOLIAGE_RECOLOR[key]
  if (!cfg) return
  const done = new Set<THREE.Material>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    mats.forEach((m, idx) => {
      const std = m as THREE.MeshStandardMaterial
      if (done.has(m) || !/leaves/i.test(m.name) || !std.map) return
      const tex = recolorTexture(std.map, cfg)
      if (!tex) return
      // Materials are shared between the kit's template meshes; clone so other keys keep their own
      const clone = std.clone()
      clone.map = tex
      done.add(clone)
      if (Array.isArray(mesh.material)) mesh.material[idx] = clone
      else mesh.material = clone
    })
  })
}
