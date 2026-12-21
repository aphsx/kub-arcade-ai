import * as THREE from 'three'
import { ENEMY_REGISTRY, getEnemyDef } from '@/game/ai/EnemyRegistry'
import {
  fitToBounds,
  isOwnedGpuResource,
  makeAnimController,
  markOwnedGpuResource,
  type AssetLibrary,
} from '@/game/assets/assetLoader'
import type { PropAssetKey, TownV2AssetKey } from '@/game/assets/assetManifest'
import { makeUid } from '@/game/data/catalog'
import {
  applyShieldAttachTransform,
  applyWeaponAttachTransform,
} from '@/game/rendering/equipmentVisuals'
import { getZoneAt } from '@/game/data/zones'
import { getTerrainHeight } from '@/game/world/Heightmap'
import type {
  AnimController,
  EnemyEntity,
  EnemyType,
  OreGrade,
  ResourceKind,
  ResourceNode,
  TreasureChest,
} from '@/game/types'

/** Re-exported data-driven Bestiary from EnemyRegistry (23 archetypes + 6 bosses). */
export const ENEMY_CONFIGS = ENEMY_REGISTRY

// Shared HP bar geometries & materials + per-archetype cached bounding height
// (avoids 188x Box3 skinned-mesh traversals & 564 geometry/material allocations on startup)
const cachedEnemyTopY = new Map<EnemyType, number>()
const sharedHpGeoCache = new Map<string, THREE.PlaneGeometry>()
const sharedHpMatCache = new Map<string, THREE.MeshBasicMaterial>()

function getSharedHpGeo(key: string, w: number, h: number, translateHalfX = false): THREE.PlaneGeometry {
  let geo = sharedHpGeoCache.get(key)
  if (!geo) {
    geo = new THREE.PlaneGeometry(w, h)
    if (translateHalfX) geo.translate(w * 0.5, 0, 0)
    sharedHpGeoCache.set(key, geo)
  }
  return geo
}

function getSharedHpMat(color: number, opacity: number): THREE.MeshBasicMaterial {
  const key = `${color}_${opacity}`
  let mat = sharedHpMatCache.get(key)
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity,
    })
    sharedHpMatCache.set(key, mat)
  }
  return mat
}

type NodeMaterialStyle = {
  color?: number
  emissive?: number
  emissiveIntensity?: number
  metalness?: number
  roughness?: number
  flatShading?: boolean
  alphaTest?: number
  transparent?: boolean
  depthWrite?: boolean
  /** Upgrade this material to a glossy MeshPhysicalMaterial gemstone (clearcoat + iridescence + facet glints). */
  gem?: boolean
  clearcoat?: number
  clearcoatRoughness?: number
  iridescence?: number
}

type NodeGlbSpec = {
  key?: TownV2AssetKey
  fallbackGlb: PropAssetKey | TownV2AssetKey
  bounds: [number, number, number]
  tint?: number
  emissive?: number
  emissiveIntensity?: number
  metalness?: number
  /** Upgrade all materials of this node to glossy gemstone physical materials (crystals). */
  gem?: boolean
  /** Per-material colors & glow (matched by GLB material name) keep multi-part props readable instead of flattening them to one tint. */
  materialStyles?: Record<string, NodeMaterialStyle>
  /** Natural/textured nodes keep their palette for Pure/Pristine grades; aura sparkles still communicate grade. */
  gradeGlow?: boolean
}

const NODE_GLB_SPECS: Partial<Record<ResourceKind, NodeGlbSpec>> = {
  wood: {
    key: 'poly_logs',
    fallbackGlb: 'log_stack',
    bounds: [3.2, 1.6, 2.4],
    gradeGlow: false,
    materialStyles: {
      Wood: { color: 0x7c4a24, metalness: 0.02, roughness: 0.78 },
      Wood_Light: {
        color: 0xdfa865,
        emissive: 0x5c3b1a,
        emissiveIntensity: 0.12,
        metalness: 0.02,
        roughness: 0.6,
      },
    },
  },
  herb: {
    key: 'poly_flower_group',
    fallbackGlb: 'flower_purple',
    bounds: [2.4, 2.2, 2.4],
    gradeGlow: false,
    materialStyles: {
      Flowers: {
        emissive: 0x881337,
        emissiveIntensity: 0.26,
        metalness: 0,
        roughness: 0.55,
        alphaTest: 0.35,
        transparent: false,
        depthWrite: true,
      },
      Leaves: {
        emissive: 0x14532d,
        emissiveIntensity: 0.06,
        metalness: 0,
        roughness: 0.72,
        alphaTest: 0.35,
        transparent: false,
        depthWrite: true,
      },
    },
  },
  coral: {
    fallbackGlb: 'kn_mushroom_red',
    bounds: [3.2, 2.7, 3.2],
    tint: 0xf43f5e,
    emissive: 0x881337,
    emissiveIntensity: 0.14,
    metalness: 0.25,
  },
  rune: {
    key: 'crys_runestone',
    fallbackGlb: 'rock_tall',
    bounds: [3.4, 3.8, 3.4],
    tint: 0x06b6d4,
    emissive: 0x0e7490,
    emissiveIntensity: 0.16,
    metalness: 0.45,
    gem: true,
  },
  sunstone: {
    key: 'crys_sunstone',
    fallbackGlb: 'rock_tall2',
    bounds: [3.5, 3.9, 3.5],
    tint: 0xf97316,
    emissive: 0x9a3412,
    emissiveIntensity: 0.18,
    metalness: 0.5,
    gem: true,
  },
  frostcrystal: {
    key: 'crys_frost',
    fallbackGlb: 'rock_tall3',
    bounds: [3.6, 4.0, 3.6],
    tint: 0x38bdf8,
    emissive: 0x075985,
    emissiveIntensity: 0.18,
    metalness: 0.45,
    gem: true,
  },
  astralOre: {
    key: 'crys_astral',
    fallbackGlb: 'rock_tall',
    bounds: [3.9, 4.4, 3.9],
    tint: 0xa855f7,
    emissive: 0x581c87,
    emissiveIntensity: 0.22,
    metalness: 0.55,
    gem: true,
  },
}

export function getHitsRequiredForNode(
  kind: ResourceKind,
  grade: OreGrade,
  x = 0,
  z = 0,
): number {
  if (kind === 'astralOre') return 5
  if (grade === 'pristine') {
    const zone = getZoneAt(x, z)
    return zone.id >= 5 ? 6 : 5
  }
  if (kind === 'wood' || kind === 'herb' || kind === 'coral') {
    return 2
  }
  return grade === 'pure' ? 4 : 3
}

export function getHitsRequiredForGrade(grade: OreGrade): number {
  return grade === 'pristine' ? 5 : grade === 'pure' ? 4 : 3
}

type NodeSheenUniforms = {
  uSheenTime: { value: number }
  uSheenBoost: { value: number }
  uSheenFocus: { value: number }
  uSheenStrength: { value: number }
  uSheenSeed: { value: number }
  uSheenColor: { value: THREE.Color }
  uSheenOrigin: { value: THREE.Vector3 }
}

const NODE_SHEEN_COLORS: Partial<Record<ResourceKind, number>> = {
  wood: 0xffe4a1,
  herb: 0x86efac,
  coral: 0xfda4af,
  iron: 0xf1f5f9,
  mythril: 0x7dd3fc,
  rune: 0x67e8f9,
  sunstone: 0xfde68a,
  frostcrystal: 0xbae6fd,
  astralOre: 0xd8b4fe,
}

function sheenStrengthForGrade(grade: OreGrade): number {
  return grade === 'pristine' ? 0.44 : grade === 'pure' ? 0.34 : 0.24
}

function createNodeSheenUniforms(
  kind: ResourceKind,
  grade: OreGrade,
  x: number,
  y: number,
  z: number,
): NodeSheenUniforms {
  return {
    uSheenTime: { value: 0 },
    uSheenBoost: { value: 1 },
    uSheenFocus: { value: 0 },
    uSheenStrength: { value: sheenStrengthForGrade(grade) },
    uSheenSeed: { value: (x * 0.137 + z * 0.173) % (Math.PI * 2) },
    uSheenColor: { value: new THREE.Color(NODE_SHEEN_COLORS[kind] ?? 0xffffff) },
    uSheenOrigin: { value: new THREE.Vector3(x, y, z) },
  }
}

/** Crisp silhouette Fresnel rim + sheen sweep so gatherable nodes stand out from decorative props. */
function attachNodeSheen(mat: THREE.MeshStandardMaterial, uniforms: NodeSheenUniforms, gem = false, rimScale = 1): void {
  // Keep a reference on the material so GatheringController advances the sweep & proximity focus every frame.
  mat.userData.sheenUniforms = uniforms
  const gemUniform = { value: gem ? 1 : 0 }
  const rimScaleUniform = { value: rimScale }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uSheenGem: gemUniform,
      uSheenRimScale: rimScaleUniform,
    })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSheenOrigin;\nvarying vec3 vNodeSheenPos;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvNodeSheenPos = (modelMatrix * vec4(transformed, 1.0)).xyz - uSheenOrigin;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uSheenTime;\nuniform float uSheenBoost;\nuniform float uSheenFocus;\nuniform float uSheenStrength;\nuniform float uSheenSeed;\nuniform float uSheenGem;\nuniform float uSheenRimScale;\nuniform vec3 uSheenColor;\nuniform vec3 uSheenOrigin;\nvarying vec3 vNodeSheenPos;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
{
  vec3 sheenAxis = normalize(vec3(0.45, 0.85, 0.25));
  float phase = dot(vNodeSheenPos, sheenAxis) * 0.9 - uSheenTime * 1.25 + uSheenSeed;
  float band = pow(max(0.0, sin(phase) * 0.5 + 0.5), 8.0);
  totalEmissiveRadiance += uSheenColor * band * uSheenStrength * (uSheenBoost + uSheenFocus * 0.65) * uSheenRimScale;
  vec3 viewN = normalize(normal);
  float ndv = clamp(abs(viewN.z), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 2.35);
  float baseRim = uSheenGem > 0.5 ? 0.34 : 0.2;
  float focusRim = uSheenFocus * (uSheenGem > 0.5 ? 0.58 : 0.45);
  vec3 rimCol = mix(uSheenColor, vec3(1.0, 0.97, 0.86), 0.25 + uSheenFocus * 0.3);
  totalEmissiveRadiance += rimCol * fresnel * (baseRim + focusRim + 0.1 * (uSheenBoost - 1.0)) * uSheenRimScale;
}`,
      )
  }
  mat.customProgramCacheKey = () => (gem ? 'node-sheen-v4-gem' : 'node-sheen-v4')
}

/** Rebuild a crystal/gem material as MeshPhysicalMaterial with natural clearcoat and soft specular highlights. */
function toGemPhysicalMaterial(src: THREE.Material, style?: NodeMaterialStyle): THREE.MeshPhysicalMaterial {
  const std = src as THREE.MeshStandardMaterial
  const gem = new THREE.MeshPhysicalMaterial({
    name: std.name,
    color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
    map: std.map ?? null,
    alphaMap: std.alphaMap ?? null,
    normalMap: std.normalMap ?? null,
    roughnessMap: std.roughnessMap ?? null,
    metalnessMap: std.metalnessMap ?? null,
    aoMap: std.aoMap ?? null,
    emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: std.emissiveMap ?? null,
    vertexColors: std.vertexColors ?? false,
    flatShading: std.flatShading ?? true,
    side: std.side ?? THREE.FrontSide,
    transparent: std.transparent ?? false,
    opacity: std.opacity ?? 1,
    alphaTest: std.alphaTest ?? 0,
    depthWrite: std.depthWrite ?? true,
    metalness: std.metalness ?? 0.2,
    roughness: std.roughness ?? 0.28,
    emissiveIntensity: std.emissiveIntensity ?? 0,
  })
  gem.clearcoat = style?.clearcoat ?? 0.35
  gem.clearcoatRoughness = style?.clearcoatRoughness ?? 0.22
  gem.ior = 1.5
  gem.specularIntensity = 0.75
  gem.iridescence = style?.iridescence ?? 0
  gem.envMapIntensity = 1.0
  return gem
}

let sharedGlintTexture: THREE.Texture | null | undefined

/** Soft additive 4-point star sprite generated once on a canvas. */
function getGlintSpriteTexture(): THREE.Texture | null {
  if (sharedGlintTexture !== undefined) return sharedGlintTexture
  if (typeof document === 'undefined') {
    sharedGlintTexture = null
    return null
  }
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    sharedGlintTexture = null
    return null
  }
  const c = size / 2
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c)
  glow.addColorStop(0, 'rgba(255,255,255,0.95)')
  glow.addColorStop(0.18, 'rgba(255,255,255,0.55)')
  glow.addColorStop(0.45, 'rgba(255,255,255,0.12)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, size, size)
  ctx.save()
  ctx.shadowColor = 'rgba(255,255,255,0.9)'
  ctx.shadowBlur = 6
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(c, 2)
  ctx.lineTo(c + 4.5, c - 5)
  ctx.lineTo(size - 2, c)
  ctx.lineTo(c + 4.5, c + 5)
  ctx.lineTo(c, size - 2)
  ctx.lineTo(c - 4.5, c + 5)
  ctx.lineTo(2, c)
  ctx.lineTo(c - 4.5, c - 5)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  sharedGlintTexture = tex
  return tex
}

/** Soft twinkling star glints & Pristine light pillar — NO flat ground circles. */
export function buildGradeAuraMesh(grade: OreGrade): THREE.Group {
  const aura = new THREE.Group()
  aura.name = '__node_grade_aura'

  const isPristine = grade === 'pristine'
  const isPure = grade === 'pure'
  const sparkleCount = isPristine ? 6 : isPure ? 4 : 2
  const sparkleColor = isPristine ? 0xfef08a : isPure ? 0x67e8f9 : 0xffffff
  const radius = isPristine ? 1.85 : isPure ? 1.65 : 1.35
  const glintTexture = getGlintSpriteTexture()
  const baseScale = isPristine ? 1.25 : isPure ? 1.0 : 0.78
  const baseOpacity = isPristine ? 0.95 : isPure ? 0.9 : 0.82

  for (let i = 0; i < sparkleCount; i++) {
    const a = (i / sparkleCount) * Math.PI * 2
    let star: THREE.Object3D
    if (glintTexture) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glintTexture,
          color: sparkleColor,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          opacity: baseOpacity,
        }),
      )
      sprite.userData.baseScale = baseScale
      sprite.userData.baseOpacity = baseOpacity
      sprite.scale.set(baseScale, baseScale * 2, 1)
      star = sprite
    } else {
      star = new THREE.Mesh(
        new THREE.OctahedronGeometry(isPristine ? 0.24 : isPure ? 0.2 : 0.16, 0),
        new THREE.MeshBasicMaterial({
          color: sparkleColor,
          transparent: true,
          opacity: baseOpacity,
        }),
      )
      // Elongated star-glint diamond silhouette
      star.scale.set(0.65, 1.85, 0.65)
    }
    star.position.set(
      Math.cos(a) * radius,
      1.55 + (i % 3) * 0.65,
      Math.sin(a) * radius,
    )
    star.userData.baseY = star.position.y
    star.userData.phase = i * 1.4
    aura.add(star)
  }

  if (isPristine) {
    const shimmer = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.56, 7.2, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    shimmer.position.y = 3.6
    aura.add(shimmer)
  }
  return aura
}

function getNodeOutlineColor(kind: ResourceKind, grade: OreGrade): number {
  if (grade === 'pristine') return 0xfbbf24
  if (grade === 'pure') return 0x22d3ee
  return NODE_SHEEN_COLORS[kind] ?? 0xfef08a
}

type NodeOutlineEntry = {
  mesh: THREE.Mesh
  center: THREE.Vector3
  baseScaleOffset: number
}

function getOutlineScaleForGrade(grade: OreGrade, isCutout = false): number {
  if (isCutout) return grade === 'pristine' ? 1.055 : grade === 'pure' ? 1.045 : 1.035
  return grade === 'pristine' ? 1.06 : grade === 'pure' ? 1.05 : 1.04
}

function createCutoutOutlineMaterial(srcMat: THREE.MeshStandardMaterial, colorHex: number): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    map: srcMat.map ?? null,
    alphaMap: srcMat.alphaMap ?? null,
    alphaTest: Math.max(0.2, srcMat.alphaTest || 0.35),
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: 3,
    polygonOffsetUnits: 3,
  })
  // Preserve alpha cutout from texture while forcing pure solid outline RGB color.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.rgb = vec3(1.0);',
    )
  }
  mat.customProgramCacheKey = () => 'node-outline-cutout-v2'
  return mat
}

/** Add a crisp opaque silhouette outline around every resource node mesh (BackSide hull for solids, alpha-cutout for herbs). */
function attachNodeOutlines(root: THREE.Object3D, kind: ResourceKind, grade: OreGrade): void {
  const targets: THREE.Mesh[] = []
  root.traverse((obj) => {
    if (obj.name === '__node_outline' || obj.name === '__node_grade_aura') return
    if (obj.parent?.name === '__node_grade_aura') return
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry) return
    targets.push(mesh)
  })
  if (targets.length === 0) return

  const colorHex = getNodeOutlineColor(kind, grade)
  const solidOutlineMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.BackSide,
    transparent: false,
    depthWrite: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  })
  solidOutlineMat.userData.baseColor = new THREE.Color(colorHex)

  const outlineMats: THREE.MeshBasicMaterial[] = [solidOutlineMat]
  const entries: NodeOutlineEntry[] = []

  for (const mesh of targets) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const bb = mesh.geometry.boundingBox
    const center = new THREE.Vector3()
    if (bb) bb.getCenter(center)

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const cutoutMatSrc = srcMats.find(
      (m) => ((m as THREE.MeshStandardMaterial | undefined)?.alphaTest ?? 0) > 0,
    ) as THREE.MeshStandardMaterial | undefined
    const isCutout = cutoutMatSrc !== undefined

    let matToUse = solidOutlineMat
    if (isCutout) {
      matToUse = createCutoutOutlineMaterial(cutoutMatSrc, colorHex)
      matToUse.userData.baseColor = new THREE.Color(colorHex)
      outlineMats.push(matToUse)
    }

    const outlineScale = getOutlineScaleForGrade(grade, isCutout)
    const outlineMesh = new THREE.Mesh(mesh.geometry, matToUse)
    outlineMesh.name = '__node_outline'
    outlineMesh.castShadow = false
    outlineMesh.receiveShadow = false
    outlineMesh.renderOrder = 0
    // Scale tightly around geometry center so flat-shaded rock/crystal corners stay watertight without swallowing the mesh.
    outlineMesh.position.copy(center).multiplyScalar(1 - outlineScale)
    outlineMesh.scale.setScalar(outlineScale)
    mesh.add(outlineMesh)
    entries.push({
      mesh: outlineMesh,
      center,
      baseScaleOffset: isCutout ? -0.005 : 0,
    })
  }

  root.userData.outlineMaterial = solidOutlineMat
  root.userData.outlineMaterials = outlineMats
  root.userData.outlineEntries = entries
  root.userData.outlineBaseScale = getOutlineScaleForGrade(grade, false)
}

function updateNodeOutlineVisual(root: THREE.Object3D, kind: ResourceKind, grade: OreGrade): void {
  const mats = root.userData.outlineMaterials as THREE.MeshBasicMaterial[] | undefined
  const colorHex = getNodeOutlineColor(kind, grade)
  if (mats) {
    for (const mat of mats) {
      mat.color.setHex(colorHex)
      mat.userData.baseColor = new THREE.Color(colorHex)
    }
  }
  const outlineScale = getOutlineScaleForGrade(grade, false)
  root.userData.outlineBaseScale = outlineScale
  const entries = root.userData.outlineEntries as NodeOutlineEntry[] | undefined
  if (entries) {
    for (const entry of entries) {
      const s = outlineScale + entry.baseScaleOffset
      entry.mesh.position.copy(entry.center).multiplyScalar(1 - s)
      entry.mesh.scale.setScalar(s)
    }
  }
}

export function applyNodeGradeVisual(node: ResourceNode, grade: OreGrade): void {
  node.grade = grade
  const hits = getHitsRequiredForNode(node.kind, grade, node.x, node.z)
  node.hitsRequired = hits
  node.hitsLeft = hits
  node.hitCount = 0
  node.weakSpotTimer = 0
  node.midBurstDone = false
  if (node.auraMesh) {
    node.mesh.remove(node.auraMesh)
    node.auraMesh = null
  }
  const aura = buildGradeAuraMesh(grade)
  if (aura) {
    node.mesh.add(aura)
    node.auraMesh = aura
  }
  updateNodeOutlineVisual(node.mesh, node.kind, grade)
  const sheen = node.mesh.userData.sheenUniforms as NodeSheenUniforms | undefined
  if (sheen) {
    sheen.uSheenStrength.value = sheenStrengthForGrade(grade)
    sheen.uSheenColor.value.setHex(NODE_SHEEN_COLORS[node.kind] ?? 0xffffff)
  }
}

/**
 * Stylised cel-shaded ore boulder (replaces the shared recoloured GLB so iron and mythril no longer
 * look alike): one big faceted rock + 2-3 smaller chunks, with ore crystals breaking out of the surface
 * (3 / 5 / 7 by grade). Seeded per site; re-rolled (rotation + size) on every respawn.
 *  iron    = warm brown-grey rock, silver ore with rusty orange flecks
 *  mythril = cold slate-blue rock, glowing cyan crystal
 */
const ORE_PALETTE = {
  iron: { rock: 0x4a3f3a, rock2: 0x5f524a, ore: 0xdbe4ee, fleck: 0xea580c, glow: 0.45, metal: 0.8, gem: false },
  mythril: { rock: 0x27324a, rock2: 0x3a4766, ore: 0x38e1f5, fleck: 0xa5f3fc, glow: 1.0, metal: 0.35, gem: true },
} as const
function buildOreBoulder(kind: 'iron' | 'mythril', grade: OreGrade, x: number, z: number): THREE.Group {
  const pal = ORE_PALETTE[kind]
  const g = new THREE.Group()
  let seed = Math.floor(Math.abs(Math.sin(x * 4.1414 + z * 9.7373) * 43758.5453) * 1e6) % 2147483647 || 1
  const rnd = () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: pal.rock, roughness: 0.92, flatShading: true })
  const rockMat2 = new THREE.MeshStandardMaterial({ color: pal.rock2, roughness: 0.9, flatShading: true })
  const glow = grade === 'pristine' ? pal.glow + 0.35 : grade === 'pure' ? pal.glow + 0.2 : pal.glow
  const oreMat = new THREE.MeshStandardMaterial({
    color: pal.ore,
    emissive: pal.ore,
    emissiveIntensity: glow,
    metalness: pal.metal,
    roughness: pal.gem ? 0.18 : 0.28,
    flatShading: true,
  })
  oreMat.userData.baseEmissiveIntensity = glow
  const fleckMat = new THREE.MeshStandardMaterial({ color: pal.fleck, emissive: pal.fleck, emissiveIntensity: 0.25, roughness: 0.6, flatShading: true })
  fleckMat.userData.baseEmissiveIntensity = 0.25

  const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), rockMat)
  main.scale.set(1 + rnd() * 0.3, 0.78 + rnd() * 0.22, 1 + rnd() * 0.3)
  main.position.y = 0.68
  main.rotation.set(rnd() * 0.4, rnd() * Math.PI, rnd() * 0.4)
  main.castShadow = true
  g.add(main)
  const nSat = 2 + (rnd() < 0.5 ? 1 : 0)
  for (let i = 0; i < nSat; i++) {
    const a = rnd() * Math.PI * 2
    const sat = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 + rnd() * 0.22, 0), i % 2 ? rockMat : rockMat2)
    sat.position.set(Math.cos(a) * (1.3 + rnd() * 0.25), 0.28, Math.sin(a) * (1.3 + rnd() * 0.25))
    sat.rotation.set(rnd() * 2, rnd() * 3, rnd() * 2)
    sat.castShadow = true
    g.add(sat)
  }
  const nOre = grade === 'pristine' ? 7 : grade === 'pure' ? 5 : 3
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < nOre; i++) {
    const a = (i / nOre) * Math.PI * 2 + rnd() * 0.6
    const el = 0.25 + rnd() * 0.75
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize()
    const big = i === 0
    const geo = pal.gem ? new THREE.ConeGeometry(0.28, 1.25, 5) : new THREE.OctahedronGeometry(0.42, 0)
    const m = new THREE.Mesh(geo, i % 3 === 2 ? fleckMat : oreMat)
    const sz = big ? 1.7 : 0.9 + rnd() * 0.4
    m.scale.setScalar(sz)
    if (!pal.gem) m.scale.y *= 1.35
    m.position.set(dir.x * 1.0, 0.68 + dir.y * 0.8, dir.z * 1.0)
    m.quaternion.setFromUnitVectors(up, dir)
    m.castShadow = true
    g.add(m)
  }
  return g
}

/**
 * "Gather site" dressing: every hittable node sits on a worn ground pad with a ring of kind-coloured
 * chips so the player reads "this one can be struck" at a glance (decor props never get a pad).
 *  - ore: dark slate pad + metallic chips       - crystal: tinted pad + upright shards
 *  - wood: trodden dirt + pale sawdust flakes   - herb / coral: mossy or sandy pad + small tufts
 * Pad grows with grade so pure / pristine nodes feel like richer deposits.
 */
const PAD_STYLE: Record<ResourceKind, { pad: number; chip: number; shape: 'rock' | 'shard' | 'flake' | 'tuft'; emissive: number }> = {
  iron: { pad: 0x2b2f3a, chip: 0xcbd5e1, shape: 'rock', emissive: 0.12 },
  mythril: { pad: 0x1e2a3a, chip: 0x7dd3fc, shape: 'rock', emissive: 0.45 },
  astralOre: { pad: 0x1b1840, chip: 0xd8b4fe, shape: 'rock', emissive: 0.6 },
  rune: { pad: 0x15303a, chip: 0x67e8f9, shape: 'shard', emissive: 0.55 },
  sunstone: { pad: 0x4a2a16, chip: 0xfdba74, shape: 'shard', emissive: 0.5 },
  frostcrystal: { pad: 0x27415a, chip: 0xe0f2fe, shape: 'shard', emissive: 0.4 },
  wood: { pad: 0x5a3b22, chip: 0xe8c48a, shape: 'flake', emissive: 0.05 },
  herb: { pad: 0x2f5d34, chip: 0x86efac, shape: 'tuft', emissive: 0.2 },
  coral: { pad: 0xd9c7a0, chip: 0xfb7185, shape: 'tuft', emissive: 0.25 },
  cardExtractor: { pad: 0x2b2f3a, chip: 0xfbbf24, shape: 'rock', emissive: 0.3 },
}
const padGeo = {
  disc: new THREE.CylinderGeometry(1, 1.08, 0.08, 14),
  rock: new THREE.DodecahedronGeometry(1, 0),
  shard: new THREE.ConeGeometry(0.5, 1.6, 4),
  flake: new THREE.BoxGeometry(1, 0.12, 0.45),
  tuft: new THREE.ConeGeometry(0.4, 1.1, 4),
}
const padMatCache = new Map<number, THREE.MeshStandardMaterial>()
function padMat(color: number, emissive = 0): THREE.MeshStandardMaterial {
  const key = color * 7 + Math.round(emissive * 100)
  let m = padMatCache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true })
    if (emissive > 0) {
      m.emissive.setHex(color)
      m.emissiveIntensity = emissive
    }
    padMatCache.set(key, m)
  }
  return m
}

function buildGatherPad(kind: ResourceKind, grade: OreGrade, x: number, z: number): THREE.Group {
  const st = PAD_STYLE[kind] ?? PAD_STYLE.iron
  const pad = new THREE.Group()
  pad.name = '__gather_pad'
  const gScale = grade === 'pristine' ? 1.25 : grade === 'pure' ? 1.12 : 1
  let seed = Math.floor(Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) * 1e6) % 2147483647 || 1
  const rnd = () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
  const disc = new THREE.Mesh(padGeo.disc, padMat(st.pad))
  const r = 1.9 * gScale
  disc.scale.set(r * (0.92 + rnd() * 0.16), 1, r * (0.92 + rnd() * 0.16))
  disc.position.y = 0.03
  disc.receiveShadow = true
  pad.add(disc)
  const n = 7 + Math.floor(rnd() * 3)
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5
    const rr = r * (0.78 + rnd() * 0.42)
    const sz = 0.12 + rnd() * 0.16
    const m = new THREE.Mesh(padGeo[st.shape], padMat(i % 3 === 0 ? st.pad : st.chip, i % 3 === 0 ? 0 : st.emissive))
    m.position.set(Math.cos(a) * rr, st.shape === 'rock' ? sz * 0.5 : st.shape === 'flake' ? 0.08 : sz * 0.8, Math.sin(a) * rr)
    m.scale.setScalar(sz)
    m.rotation.set(st.shape === 'flake' ? 0 : (rnd() - 0.5) * 0.5, rnd() * Math.PI, st.shape === 'rock' ? rnd() * 2 : (rnd() - 0.5) * 0.4)
    m.castShadow = false
    m.receiveShadow = true
    pad.add(m)
  }
  return pad
}

export function createResourceNodeEntity(
  parent: THREE.Object3D,
  trunkMat: THREE.MeshStandardMaterial,
  kind: ResourceKind,
  x: number,
  z: number,
  isEvent = false,
  grade: OreGrade = 'normal',
  assets?: AssetLibrary,
  isStarterNode = false,
  isSurgeNode = false,
): ResourceNode {
  const g = new THREE.Group()
  const hitsRequired = getHitsRequiredForNode(kind, grade, x, z)
  let maxHp = hitsRequired * 20

  const glbSpec = NODE_GLB_SPECS[kind]
  const groundY = getTerrainHeight(x, z)
  let loadedGlb: THREE.Object3D | null = null
  let nodeSheenUniforms: NodeSheenUniforms | null = null
  if (glbSpec && assets) {
    const candidate =
      (glbSpec.key ? assets.clonePropOrTownV2(glbSpec.key, 1) : null) ??
      assets.clonePropOrTownV2(glbSpec.fallbackGlb, 1)
    if (candidate) {
      const gradeEmissive = grade === 'pristine' ? 0xb45309 : grade === 'pure' ? 0x0e7490 : glbSpec.emissive
      const gradeIntensity =
        grade === 'pristine'
          ? Math.max(0.22, glbSpec.emissiveIntensity ?? 0.18)
          : grade === 'pure'
            ? Math.max(0.16, glbSpec.emissiveIntensity ?? 0.14)
            : (glbSpec.emissiveIntensity ?? 0.1)
      const styled = glbSpec.materialStyles !== undefined
      const hasColorChanges =
        styled || glbSpec.tint !== undefined || gradeEmissive !== undefined || glbSpec.metalness !== undefined
      if (hasColorChanges) {
        nodeSheenUniforms = createNodeSheenUniforms(kind, grade, x, groundY, z)
        candidate.traverse((ch) => {
          if (!(ch as THREE.Mesh).isMesh) return
          const m = ch as THREE.Mesh
          const srcMats = Array.isArray(m.material) ? m.material : [m.material]
          const clonedMats = srcMats.map((srcMat) => {
            const style = styled ? glbSpec.materialStyles?.[srcMat.name] : undefined
            const useGem = style?.gem ?? glbSpec.gem ?? false
            const cloned = useGem
              ? toGemPhysicalMaterial(srcMat, style)
              : (srcMat.clone() as THREE.MeshStandardMaterial)
            if (styled) {
              if (style?.color !== undefined) cloned.color.setHex(style.color)
              if (style?.metalness !== undefined && 'metalness' in cloned) cloned.metalness = style.metalness
              if (style?.roughness !== undefined && 'roughness' in cloned) cloned.roughness = style.roughness
              if (style?.emissive !== undefined && 'emissive' in cloned) cloned.emissive.setHex(style.emissive)
              let intensity = style?.emissiveIntensity ?? 0
              if (glbSpec.gradeGlow !== false && grade !== 'normal' && 'emissive' in cloned) {
                cloned.emissive.setHex(grade === 'pristine' ? 0xb45309 : 0x0e7490)
                intensity = Math.max(grade === 'pristine' ? 0.22 : 0.16, intensity)
              }
              if (style?.flatShading !== undefined) cloned.flatShading = style.flatShading
              if (style?.alphaTest !== undefined) cloned.alphaTest = style.alphaTest
              if (style?.transparent !== undefined) cloned.transparent = style.transparent
              if (style?.depthWrite !== undefined) cloned.depthWrite = style.depthWrite
              if ('emissiveIntensity' in cloned) cloned.emissiveIntensity = intensity
              cloned.userData.baseEmissiveIntensity = intensity
            } else {
              if (glbSpec.tint !== undefined) cloned.color.setHex(glbSpec.tint)
              if (gradeEmissive !== undefined && 'emissive' in cloned) {
                cloned.emissive.setHex(gradeEmissive)
                cloned.emissiveIntensity = gradeIntensity
              }
              if (glbSpec.metalness !== undefined && 'metalness' in cloned) {
                cloned.metalness = glbSpec.metalness
              }
              if ('roughness' in cloned) {
                cloned.roughness = useGem ? 0.26 : kind === 'wood' || kind === 'herb' ? 0.72 : 0.38
              }
              cloned.flatShading = true
              cloned.userData.baseEmissiveIntensity = gradeIntensity
            }
            const isMatteRock = style !== undefined && (style.roughness ?? 0) >= 0.7
            attachNodeSheen(cloned, nodeSheenUniforms!, useGem, isMatteRock ? 0.55 : 1)
            cloned.needsUpdate = true
            return cloned
          })
          m.castShadow = true
          m.receiveShadow = true
          m.material = Array.isArray(m.material) ? clonedMats : clonedMats[0]
        })
      }
      fitToBounds(candidate, glbSpec.bounds[0], glbSpec.bounds[1], glbSpec.bounds[2])
      g.add(candidate)
      loadedGlb = candidate
    }
  }

  if (loadedGlb) {
    // GLB visual attached; skip procedural fallback
  } else if (kind === 'wood') {
    maxHp = 40
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.95, 0.85, 8), trunkMat)
    stump.position.y = 0.42
    stump.castShadow = true
    g.add(stump)
    const cutTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 0.06, 8),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0x92400e, emissiveIntensity: 0.25, roughness: 0.6 }),
    )
    cutTop.position.y = 0.86
    g.add(cutTop)
    const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.7, 7), trunkMat)
    log1.rotation.z = Math.PI / 2
    log1.position.set(0.3, 1.0, 0.28)
    g.add(log1)
  } else if (kind === 'iron' || kind === 'mythril') {
    maxHp = kind === 'iron' ? 65 : isEvent ? 55 : 80
    g.add(buildOreBoulder(kind, grade, x, z))
  } else if (kind === 'astralOre') {
    maxHp = isEvent ? 70 : 110
    const base = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.05, 0),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, flatShading: true }),
    )
    base.position.y = 0.65
    g.add(base)
    const astralMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0x9333ea,
      emissiveIntensity: 1.15,
      metalness: 0.5,
      roughness: 0.15,
      flatShading: true,
    })
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), astralMat)
      sp.position.set(Math.cos((i * Math.PI) / 2) * 0.45, 1.35, Math.sin((i * Math.PI) / 2) * 0.45)
      sp.scale.set(0.7, 1.8, 0.7)
      g.add(sp)
    }
  } else if (kind === 'herb') {
    maxHp = 30
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 0.45,
      roughness: 0.65,
      flatShading: true,
    })
    const bloomMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xeab308,
      emissiveIntensity: 0.7,
      roughness: 0.4,
    })
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 5), leafMat)
      frond.position.set(Math.cos(a) * 0.35, 0.42, Math.sin(a) * 0.35)
      frond.rotation.z = Math.cos(a) * 0.38
      frond.rotation.x = -Math.sin(a) * 0.38
      g.add(frond)
    }
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), bloomMat)
    bloom.position.y = 0.85
    g.add(bloom)
  } else if (kind === 'coral') {
    maxHp = 50
    const coralMat = new THREE.MeshStandardMaterial({
      color: 0xfb7185,
      emissive: 0xe11d48,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      flatShading: true,
    })
    const pearlMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      metalness: 0.3,
      roughness: 0.15,
    })
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 1.15, 6), coralMat)
      branch.position.set(Math.cos(a) * 0.32, 0.58, Math.sin(a) * 0.32)
      branch.rotation.z = Math.cos(a) * 0.3
      branch.rotation.x = -Math.sin(a) * 0.3
      g.add(branch)
    }
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), pearlMat)
    pearl.position.y = 0.55
    g.add(pearl)
  } else if (kind === 'sunstone') {
    maxHp = 75
    const base = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9, 0),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, flatShading: true }),
    )
    base.position.y = 0.55
    g.add(base)
    const sunMat = new THREE.MeshStandardMaterial({
      color: 0xfb923c,
      emissive: 0xf97316,
      emissiveIntensity: 0.9,
      metalness: 0.35,
      roughness: 0.25,
      flatShading: true,
    })
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), sunMat)
      sp.position.set((i - 1) * 0.4, 1.15, (i % 2) * 0.2)
      sp.scale.set(0.75, 1.65, 0.75)
      g.add(sp)
    }
  } else if (kind === 'frostcrystal') {
    maxHp = 90
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.95,
      metalness: 0.25,
      roughness: 0.12,
      flatShading: true,
    })
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.55, 5), iceMat)
      shard.position.set(Math.cos(a) * 0.36, 0.95, Math.sin(a) * 0.36)
      shard.rotation.z = Math.cos(a) * 0.24
      shard.rotation.x = -Math.sin(a) * 0.24
      g.add(shard)
    }
  }

  if (nodeSheenUniforms) g.userData.sheenUniforms = nodeSheenUniforms
  attachNodeOutlines(g, kind, grade)
  g.add(buildGatherPad(kind, grade, x, z)) // added after outlines: the pad itself gets no ink hull
  g.position.set(x, groundY, z)
  const auraMesh = buildGradeAuraMesh(grade)
  if (auraMesh) g.add(auraMesh)
  parent.add(g)
  return {
    id: makeUid('node'),
    kind,
    x,
    z,
    anchorX: x,
    anchorZ: z,
    hp: maxHp,
    maxHp,
    grade,
    hitsLeft: hitsRequired,
    hitsRequired,
    hitCount: 0,
    weakSpotTimer: 0,
    midBurstDone: false,
    isStarterNode,
    isSurgeNode,
    wobbleTimer: 0,
    auraMesh,
    mesh: g,
    alive: true,
    respawn: 0,
    isEvent,
  }
}

export function createTreasureChestEntity(
  parent: THREE.Object3D,
  x: number,
  z: number,
  goldAmount: number,
  isEvent = false,
  assets?: AssetLibrary,
): TreasureChest {
  const g = new THREE.Group()
  let lid: THREE.Object3D | null = null

  const chestKey = isEvent || goldAmount >= 80 ? 'kk_chest_gold' : 'kk_chest'
  const glbChest = assets?.clonePropOrTownV2(chestKey, 0.92)
  if (glbChest) {
    glbChest.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
      if (!lid && o.name.toLowerCase().includes('lid')) {
        lid = o
      }
    })
    g.add(glbChest)
    if (!lid) {
      const dummyLid = new THREE.Object3D()
      g.add(dummyLid)
      lid = dummyLid
    }
  } else {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.75, 0.9),
      new THREE.MeshStandardMaterial({ color: isEvent ? 0xd97706 : 0x78350f, roughness: 0.7 }),
    )
    box.position.y = 0.38
    box.castShadow = true
    g.add(box)

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.16, 0.94),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7 }),
    )
    trim.position.y = 0.68
    g.add(trim)

    const fallbackLid = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.32, 0.9),
      new THREE.MeshStandardMaterial({ color: isEvent ? 0xf59e0b : 0x92400e }),
    )
    fallbackLid.position.y = 0.92
    g.add(fallbackLid)
    lid = fallbackLid
  }

  g.position.set(x, getTerrainHeight(x, z), z)
  parent.add(g)
  return { id: makeUid('chest'), x, z, mesh: g, lid, opened: false, respawn: 0, gold: goldAmount, isEvent }
}

const WYVERN_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['Flying_Idle'],
  walk: ['Fast_Flying', 'Flying_Idle'],
  sprint: ['Fast_Flying', 'Flying_Idle'],
  // Quaternius pack has no fire-breath clip — Punch = rear-up windup, Headbutt = bite
  melee: ['Headbutt', 'Punch'],
  breath: ['Punch', 'Headbutt'],
  hit: ['HitReact'],
  death: ['Death'],
}

const ROOTWOKEN_BASIC_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['idle-loop'],
  walk: ['move-loop'],
  sprint: ['run-loop', 'move-loop'],
  melee: ['signature', 'juggle'],
  melee_axe: ['signature', 'juggle'],
  shoot_magic: ['juggle', 'signature'],
  hit: ['hit'],
  death: ['death'],
  spawn: ['spawn'],
}

const ROOTWOKEN_SWORDSMAN_ANIM_ALIASES: Record<string, string[]> = {
  idle: ['idle-loop'],
  walk: ['move-loop'],
  sprint: ['run-loop', 'move-loop'],
  melee: ['slash', 'side_swipe'],
  melee_axe: ['overhead', 'side_swipe', 'slash'],
  shoot_magic: ['side_swipe', 'signature'],
  breath: ['signature', 'overhead'],
  hit: ['hit'],
  death: ['death'],
  spawn: ['spawn'],
}

export function createEnemyMesh(type: EnemyType, assets: AssetLibrary): THREE.Group {
  const g = new THREE.Group()
  const def = getEnemyDef(type)
  const packed = assets.loadModelWithFallback(
    def.modelKey,
    def.fallbackModelKey,
    type === 'wyvern' ? undefined : def.tintColor,
    def.scale,
  )
  // Pool bookkeeping: what this body is, so a later spawn of the same type can reuse it
  g.userData.enemyType = type
  g.userData.modelIsFallback = packed ? packed.isFallback === true : null

  if (packed) {
    const model = packed.root

    if (type === 'wyvern') {
      // Quaternius Dragon Evolved -> brighter crimson world-boss look
      model.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh || !mesh.material) return
        const wasArray = Array.isArray(mesh.material)
        const src: THREE.Material[] = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]
        const mapped = src.map((m) => {
          const c = markOwnedGpuResource(m.clone() as THREE.MeshStandardMaterial)
          const name = (m.name || '').toLowerCase()
          if (c.color) {
            if (name.includes('horn')) c.color.setHex(0xfde68a)
            else if (name.includes('secondary')) c.color.setHex(0xfbbf24)
            else if (name.includes('eye_white') || name.includes('eye white')) c.color.setHex(0xfef3c7)
            else if (name.includes('eye_black') || name.includes('eye black')) c.color.setHex(0x0f172a)
            else {
              c.color.setHex(0xb91c1c)
              c.emissive?.setHex(0x7f1d1d)
              if (c.emissiveIntensity != null) c.emissiveIntensity = 0.35
            }
          }
          return c
        })
        mesh.material = wasArray ? mapped : mapped[0]
      })
      model.position.y = 1.1
    } else if (def.flying) {
      model.position.y = 0.85
    }

    g.add(model)
    const mixer = new THREE.AnimationMixer(model)
    const isDragonRig = def.fallbackModelKey === 'wyvern' && packed.isFallback !== false
    const isRootwokenBasic = def.fallbackModelKey === 'rootwoken_skeleton' && packed.isFallback !== false
    const isRootwokenSwordsman = def.fallbackModelKey === 'rootwoken_swordsman' && packed.isFallback !== false
    const isCustomAnimatedRig = isDragonRig || isRootwokenBasic || isRootwokenSwordsman
    const actions = isDragonRig
      ? assets.bindClipAnims(mixer, packed.animations, WYVERN_ANIM_ALIASES)
      : isRootwokenBasic
        ? assets.bindClipAnims(mixer, packed.animations, ROOTWOKEN_BASIC_ANIM_ALIASES)
        : isRootwokenSwordsman
          ? assets.bindClipAnims(mixer, packed.animations, ROOTWOKEN_SWORDSMAN_ANIM_ALIASES)
          : packed.animMap && !packed.isFallback
            ? assets.bindClipAnims(mixer, packed.animations, {
                idle: packed.animMap.idle ? [packed.animMap.idle] : ['Idle'],
                walk: packed.animMap.walk ? [packed.animMap.walk] : ['Walk'],
                sprint: packed.animMap.sprint ? [packed.animMap.sprint] : ['Run'],
                melee: packed.animMap.attack ? [packed.animMap.attack] : ['Attack'],
                melee_axe: packed.animMap.attack ? [packed.animMap.attack] : ['Attack'],
                shoot_magic: packed.animMap.attack ? [packed.animMap.attack] : ['Attack'],
                hit: packed.animMap.hit ? [packed.animMap.hit] : ['Hit'],
                death: packed.animMap.death ? [packed.animMap.death] : ['Death'],
              })
            : assets.bindSharedAnims(mixer, model)
    const anim = makeAnimController(mixer, actions)
    g.userData.mixer = mixer
    g.userData.anim = anim
    anim.play('idle', { force: true })

    if (!isCustomAnimatedRig && packed.isFallback !== false) {
      const rHand = model.getObjectByName('handslot.r') || model.getObjectByName('handslotr')
      const lHand = model.getObjectByName('handslot.l') || model.getObjectByName('handslotl')
      if (def.weaponKey) {
        const wHand = def.weaponKey === 'bow' ? lHand || rHand : rHand || lHand
        if (wHand) {
          const w = assets.cloneWeaponModel(def.weaponKey)
          if (w) {
            applyWeaponAttachTransform(w, def.weaponKey, false)
            wHand.add(w)
          }
        }
      }
      if (def.shield && lHand) {
        const sh = assets.cloneWeaponModel('shield')
        if (sh) {
          applyShieldAttachTransform(sh)
          lHand.add(sh)
        }
      }
    }
  }

  if (type !== 'wyvern') {
    const isMiniBoss = def.role === 'boss'
    const isBruiser = def.role === 'bruiser'

    // Dynamically measure scaled 3D model height once per archetype so HP bar NEVER clips inside big monsters
    let topY = cachedEnemyTopY.get(type)
    if (topY === undefined) {
      topY = isMiniBoss ? 4.6 : isBruiser ? 3.2 : type === 'void_wraith' ? 3.6 : 2.3
      if (packed) {
        g.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(packed.root)
        if (Number.isFinite(box.max.y) && box.max.y > 0.5) {
          topY = box.max.y
        }
      }
      cachedEnemyTopY.set(type, topY)
    }

    const tierKey = isMiniBoss ? 'boss' : isBruiser ? 'bruiser' : 'normal'
    const barW = isMiniBoss ? 2.9 : isBruiser ? 2.15 : 1.7
    const barH = isMiniBoss ? 0.32 : isBruiser ? 0.24 : 0.2
    const pad = 0.08
    const innerW = barW - pad * 2
    const innerH = barH - pad * 2

    const barGroup = new THREE.Group()
    barGroup.name = 'hpBarGroup'
    barGroup.position.y = Math.max(2.6, topY + (isMiniBoss ? 0.85 : 0.65))
    g.userData.hpBarGroup = barGroup

    // Outer frame (gold for Mini-Boss, amber for Bruiser, dark slate for normal)
    const borderColor = isMiniBoss ? 0xfbbf24 : isBruiser ? 0xf59e0b : 0x161820
    const barBorder = new THREE.Mesh(
      getSharedHpGeo(`border_${tierKey}`, barW + 0.1, barH + 0.1),
      getSharedHpMat(borderColor, 0.95),
    )
    barBorder.renderOrder = 998
    barGroup.add(barBorder)

    const barBg = new THREE.Mesh(
      getSharedHpGeo(`bg_${tierKey}`, barW, barH),
      getSharedHpMat(0x09090b, 0.92),
    )
    barBg.renderOrder = 999
    barGroup.add(barBg)

    const fillColor = isMiniBoss
      ? 0xf43f5e
      : type === 'void_wraith'
        ? 0xc084fc
        : type === 'chieftain'
          ? 0xf59e0b
          : type === 'moss_golem'
            ? 0x22d3ee
            : 0xef4444
    const barFill = new THREE.Mesh(
      getSharedHpGeo(`fill_${tierKey}`, innerW, innerH, true),
      getSharedHpMat(fillColor, 1),
    )
    barFill.position.set(-innerW * 0.5, 0, 0.01)
    barFill.renderOrder = 1000
    barFill.name = 'hpFill'
    barGroup.add(barFill)

    // Optional gold Poise bar beneath HP bar for Bosses & Bruisers
    if (isMiniBoss || isBruiser) {
      const pH = isMiniBoss ? 0.11 : 0.08
      const pBg = new THREE.Mesh(
        getSharedHpGeo(`pbg_${tierKey}`, barW, pH),
        getSharedHpMat(0x161820, 0.92),
      )
      pBg.position.set(0, -(barH * 0.5 + pH * 0.5 + 0.04), 0)
      pBg.renderOrder = 999
      barGroup.add(pBg)

      const pFillGeo = markOwnedGpuResource(new THREE.PlaneGeometry(innerW, Math.max(0.04, pH - 0.03)))
      pFillGeo.translate(innerW * 0.5, 0, 0)
      const pFill = new THREE.Mesh(pFillGeo, getSharedHpMat(0xfbbf24, 0.96))
      pFill.name = 'poiseFill'
      pFill.position.set(-innerW * 0.5, -(barH * 0.5 + pH * 0.5 + 0.04), 0.01)
      pFill.renderOrder = 1000
      barGroup.add(pFill)
    }

    g.add(barGroup)
  }

  return g
}

/**
 * Releases everything one enemy instance owns once it leaves the world for good: the
 * animation mixer's cached bindings, each cloned skeleton's GPU bone texture, and the
 * geometries/materials flagged as owned (tinted material clones, elite ring, poise bar).
 * Shared template geometry/materials (hp bars, untinted rigs, weapons) are left alone.
 */
// ---------------------------------------------------------------------------
// Enemy body pool
// ---------------------------------------------------------------------------
// Respawns used to clone a whole rig every time (SkeletonUtils.clone + chibi rig binding +
// tinted material clones + mixer/clip bindings), the heaviest allocation in the game, while the
// dead body of the same type was thrown away 0.9 s after its death animation. Bodies are now
// parked per type and handed to the next spawn of that type after a reset that restores exactly
// what a freshly built body looks like (scale, rotation, visibility, bars, emissive, animation).
const MAX_POOLED_PER_TYPE = 6
const enemyMeshPool = new Map<EnemyType, THREE.Group[]>()

function isPoolableEnemyMesh(mesh: THREE.Object3D): boolean {
  const type = mesh.userData.enemyType as EnemyType | undefined
  return (
    type !== undefined &&
    type !== 'wyvern' &&
    mesh.userData.modelIsFallback !== null &&
    mesh.userData.modelIsFallback !== undefined &&
    mesh.userData.anim !== undefined
  )
}

/** Puts a body that left the world back to its freshly-built state (pose aside, see acquire). */
function resetPooledEnemyMesh(mesh: THREE.Group): void {
  const ring = mesh.getObjectByName('eliteRing') as THREE.Mesh | undefined
  if (ring) {
    ring.parent?.remove(ring)
    ring.geometry.dispose()
    ;(ring.material as THREE.Material).dispose()
  }
  mesh.scale.set(1, 1, 1)
  mesh.rotation.set(0, 0, 0)
  mesh.visible = true
  const bars = mesh.userData.hpBarGroup as THREE.Object3D | undefined
  if (bars) {
    bars.visible = true
    bars.quaternion.identity()
  }
  const hpFill = mesh.getObjectByName('hpFill')
  if (hpFill) hpFill.scale.x = 1
  const poiseFill = mesh.getObjectByName('poiseFill')
  if (poiseFill) poiseFill.scale.x = 1
  // A hit flash may have been running when the body was removed
  mesh.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || !m.material) return
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const std = mat as THREE.MeshStandardMaterial
      if (!std.emissive || std.userData._origEmissive === undefined) continue
      std.emissive.setHex(std.userData._origEmissive as number)
      std.emissiveIntensity = (std.userData._origEmissiveInt as number) ?? 0
    }
  })
  const mixer = mesh.userData.mixer as THREE.AnimationMixer | undefined
  mixer?.stopAllAction()
}

/**
 * Returns a body that leaves the world for good: parked in the pool when it can be reused,
 * otherwise fully disposed (see disposeEnemyMesh).
 */
export function releaseEnemyMesh(mesh: THREE.Group): void {
  if (!isPoolableEnemyMesh(mesh)) {
    disposeEnemyMesh(mesh)
    return
  }
  const type = mesh.userData.enemyType as EnemyType
  const list = enemyMeshPool.get(type) ?? []
  if (list.length >= MAX_POOLED_PER_TYPE) {
    disposeEnemyMesh(mesh)
    return
  }
  mesh.parent?.remove(mesh)
  resetPooledEnemyMesh(mesh)
  list.push(mesh)
  enemyMeshPool.set(type, list)
}

/** A parked body of this type that matches the model a fresh build would use right now. */
function acquirePooledEnemyMesh(type: EnemyType, assets: AssetLibrary): THREE.Group | null {
  const list = enemyMeshPool.get(type)
  if (!list || list.length === 0) return null
  const def = getEnemyDef(type)
  const wantFallback = assets.wouldUseFallback(def.modelKey)
  while (list.length > 0) {
    const mesh = list.pop()!
    if (mesh.userData.modelIsFallback !== wantFallback) {
      // The real model finished loading since this body was built: build a new one instead
      disposeEnemyMesh(mesh)
      continue
    }
    const oldAnim = mesh.userData.anim as AnimController
    const mixer = mesh.userData.mixer as THREE.AnimationMixer
    // Fresh controller (no leftover state/lock from the death clip), same bound actions
    const anim = makeAnimController(mixer, oldAnim.actions)
    mesh.userData.anim = anim
    anim.play('idle', { force: true })
    return mesh
  }
  return null
}

/** Disposes every parked body (engine teardown). */
export function clearEnemyMeshPool(): void {
  for (const list of enemyMeshPool.values()) {
    for (const mesh of list) disposeEnemyMesh(mesh)
  }
  enemyMeshPool.clear()
}

export function disposeEnemyMesh(mesh: THREE.Object3D): void {
  mesh.parent?.remove(mesh)
  const mixer = mesh.userData.mixer as THREE.AnimationMixer | undefined
  if (mixer) {
    mixer.stopAllAction()
    mixer.uncacheRoot(mixer.getRoot())
  }
  mesh.userData.mixer = undefined
  mesh.userData.anim = undefined
  const skeletons = new Set<THREE.Skeleton>()
  mesh.traverse((o) => {
    const skinned = o as THREE.SkinnedMesh
    if (skinned.isSkinnedMesh && skinned.skeleton && !skeletons.has(skinned.skeleton)) {
      skeletons.add(skinned.skeleton)
      skinned.skeleton.dispose()
    }
    const m = o as THREE.Mesh
    if (m.geometry && isOwnedGpuResource(m.geometry)) m.geometry.dispose()
    const mat = m.material
    if (!mat) return
    for (const x of Array.isArray(mat) ? mat : [mat]) {
      if (isOwnedGpuResource(x)) x.dispose()
    }
  })
}

export function createEnemyEntity(
  scene: THREE.Scene,
  assets: AssetLibrary,
  type: EnemyType,
  x: number,
  z: number,
  homeX?: number,
  homeZ?: number,
  isEvent = false,
  forceElite = false,
): EnemyEntity {
  const cfg = ENEMY_CONFIGS[type]
  const mesh = acquirePooledEnemyMesh(type, assets) ?? createEnemyMesh(type, assets)
  mesh.position.set(x, getTerrainHeight(x, z), z)

  const canBeElite = cfg.role !== 'boss'
  const eliteChance = cfg.zoneId >= 6 ? 0.16 : 0.12
  const isElite = canBeElite && (forceElite || Math.random() < eliteChance)
  const eliteAffixes: Array<'vampiric' | 'fire_ring' | 'teleporter' | 'frost_aura'> = []

  let hp = cfg.hp
  let dmg = cfg.dmg
  let xp = cfg.xp
  let gold = cfg.gold
  let maxPoise =
    cfg.role === 'boss'
      ? Math.min(600, 240 + cfg.zoneId * 48)
      : cfg.role === 'bruiser'
        ? Math.min(220, 120 + cfg.zoneId * 12)
        : Math.min(100, 40 + cfg.zoneId * 8)

  if (isElite) {
    mesh.scale.multiplyScalar(1.25)
    hp = Math.round(hp * 2.6)
    dmg = Math.round(dmg * 1.35)
    xp = Math.round(xp * 3.5)
    gold = Math.round(gold * 4.0)
    maxPoise = Math.min(220, Math.round(maxPoise * 1.8))

    const affixPool: Array<'vampiric' | 'fire_ring' | 'teleporter' | 'frost_aura'> = [
      'vampiric',
      'fire_ring',
      'teleporter',
      'frost_aura',
    ]
    const count = cfg.zoneId >= 5 || forceElite ? 2 : 1
    for (let i = 0; i < count && affixPool.length > 0; i++) {
      const idx = Math.floor(Math.random() * affixPool.length)
      eliteAffixes.push(affixPool.splice(idx, 1)[0])
    }

    // Golden elite ground ring aura
    const ring = new THREE.Mesh(
      markOwnedGpuResource(new THREE.RingGeometry(cfg.r * 0.95, cfg.r * 1.28, 24)),
      markOwnedGpuResource(
        new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    )
    ring.name = 'eliteRing'
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.08
    mesh.add(ring)
  }

  scene.add(mesh)
  const hx = homeX ?? x
  const hz = homeZ ?? z

  return {
    id: makeUid('mob'),
    type,
    role: cfg.role,
    name: isElite ? `[ELITE] ${cfg.name}` : cfg.name,
    x,
    z,
    homeX: hx,
    homeZ: hz,
    hp,
    maxHp: hp,
    def: cfg.def,
    dmg,
    speed: cfg.speed,
    xp,
    gold,
    r: isElite ? cfg.r * 1.15 : cfg.r,
    range: cfg.range,
    preferredRange: cfg.preferredRange,
    vision: cfg.vision,
    leash: cfg.leash,
    patrolR: cfg.patrolR,
    windup: cfg.windup,
    atkInterval: cfg.atkInterval,
    poise: cfg.poise,
    maxPoise,
    poiseCurrent: maxPoise,
    poiseBrokenTimer: 0,
    poiseRegenDelay: 0,
    flying: cfg.flying,
    aiState: 'patrol',
    patrolTx: x,
    patrolTz: z,
    think: 0.4 + Math.random() * 1.2,
    atkCd: 0.5,
    specialCd: cfg.specialCd * (0.65 + Math.random() * 0.35),
    recoverTimer: 0,
    pendingAtk: null,
    kbX: 0,
    kbZ: 0,
    phase: 1,
    isElite,
    eliteAffixes,
    eliteAffixCd: isElite ? 3.5 + Math.random() * 2.5 : 0,
    archetypeCd: 2.5 + Math.random() * 2.0,
    statuses: [],
    isEvent,
    isRift: false,
    mesh,
  }
}
