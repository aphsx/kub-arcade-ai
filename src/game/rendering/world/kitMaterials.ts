import * as THREE from 'three'
import type { KitCloner } from './medievalHouse'

/**
 * Re-skins procedural town geometry (boxes, cylinders, rings) with the hand-painted
 * textures of the CC0 Quaternius Medieval Village MegaKit.
 *
 * The procedural pieces have no meaningful UVs at world scale, so the textures are
 * projected tri-planar in world space: a 30m wall gets the same brick size as a 2m bench.
 * Textures are taken from the already-loaded kit pieces, so no extra downloads.
 */

type KitTexture = 'UnevenBrick' | 'Brick' | 'RockTrim' | 'WoodTrim' | 'Plaster' | 'RoundTiles'

/** Which loaded kit piece carries each texture. */
const TEXTURE_SOURCES: Record<KitTexture, Parameters<KitCloner>[0]> = {
  UnevenBrick: 'mv_wall_uneven_brick_straight',
  Brick: 'mv_prop_chimney',
  RockTrim: 'mv_prop_chimney',
  WoodTrim: 'mv_corner_exterior_wood',
  Plaster: 'mv_wall_plaster_straight',
  RoundTiles: 'mv_roof_round_tiles_4x4',
}

function findKitTexture(clone: KitCloner, name: KitTexture): THREE.Texture | null {
  const piece = clone(TEXTURE_SOURCES[name])
  if (!piece) return null
  let found: THREE.Texture | null = null
  piece.traverse((o) => {
    if (found) return
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial
      if (std.map && m.name.toLowerCase() === `mi_${name.toLowerCase()}`) {
        found = std.map
        return
      }
    }
  })
  return found
}

/** MeshStandardMaterial whose `map` is sampled tri-planar in world space. */
export function createTriplanarMaterial(
  map: THREE.Texture,
  opts: { color?: number; tilesPerUnit?: number; roughness?: number; name?: string } = {},
): THREE.MeshStandardMaterial {
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.RepeatWrapping
  map.needsUpdate = true
  const mat = new THREE.MeshStandardMaterial({
    map,
    color: opts.color ?? 0xffffff,
    roughness: opts.roughness ?? 0.9,
  })
  mat.name = opts.name ?? 'KitTriplanar'
  const scale = opts.tilesPerUnit ?? 0.5
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uKitScale = { value: scale }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKitWorldPos;\nvarying vec3 vKitWorldNormal;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vKitWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vKitWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uKitScale;\nvarying vec3 vKitWorldPos;\nvarying vec3 vKitWorldNormal;',
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec3 kitBlend = pow( abs( normalize( vKitWorldNormal ) ), vec3( 4.0 ) );
          kitBlend /= max( kitBlend.x + kitBlend.y + kitBlend.z, 1e-4 );
          vec3 kitP = vKitWorldPos * uKitScale;
          vec4 kitTex = texture2D( map, kitP.zy ) * kitBlend.x
                      + texture2D( map, kitP.xz ) * kitBlend.y
                      + texture2D( map, kitP.xy ) * kitBlend.z;
          diffuseColor *= kitTex;
        #endif`,
      )
  }
  mat.customProgramCacheKey = () => 'kit_triplanar_v1'
  return mat
}

export interface KitTownMaterials {
  stoneWall: THREE.MeshStandardMaterial
  stoneDark: THREE.MeshStandardMaterial
  stoneLight: THREE.MeshStandardMaterial
  stoneCap: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  woodDark: THREE.MeshStandardMaterial
  plaster: THREE.MeshStandardMaterial
  towerRoof: THREE.MeshStandardMaterial
}

/**
 * Hand-painted replacements for Sunhaven's flat-colour palette, or null if the village
 * kit hasn't loaded (callers keep their flat materials).
 */
export function createKitTownMaterials(clone: KitCloner): KitTownMaterials | null {
  const unevenBrick = findKitTexture(clone, 'UnevenBrick')
  const rockTrim = findKitTexture(clone, 'RockTrim')
  const woodTrim = findKitTexture(clone, 'WoodTrim')
  const plaster = findKitTexture(clone, 'Plaster')
  const tiles = findKitTexture(clone, 'RoundTiles')
  if (!unevenBrick || !rockTrim || !woodTrim || !plaster) return null
  return {
    stoneWall: createTriplanarMaterial(unevenBrick, { color: 0xfff4e2, tilesPerUnit: 0.42, name: 'KitStoneWall' }),
    stoneDark: createTriplanarMaterial(rockTrim, { color: 0xc9c6c0, tilesPerUnit: 0.6, name: 'KitStoneDark' }),
    stoneLight: createTriplanarMaterial(rockTrim, { color: 0xffffff, tilesPerUnit: 0.6, name: 'KitStoneLight' }),
    stoneCap: createTriplanarMaterial(rockTrim, { color: 0xf3ead8, tilesPerUnit: 0.6, name: 'KitStoneCap' }),
    wood: createTriplanarMaterial(woodTrim, { color: 0xffffff, tilesPerUnit: 0.8, name: 'KitWood' }),
    woodDark: createTriplanarMaterial(woodTrim, { color: 0xb59a86, tilesPerUnit: 0.8, name: 'KitWoodDark' }),
    plaster: createTriplanarMaterial(plaster, { color: 0xffffff, tilesPerUnit: 0.35, name: 'KitPlaster' }),
    towerRoof: tiles
      ? createTriplanarMaterial(tiles, { color: 0x8fb0e0, tilesPerUnit: 0.5, name: 'KitTowerRoof' })
      : new THREE.MeshStandardMaterial({ color: 0x3b5984, roughness: 0.75 }),
  }
}
