import * as THREE from 'three'
import type { ProceduralTextures } from '@/game/assets/textures'
import { CLEARINGS, getRoadDistance, warpedClearingDist, WORLD_HALF } from '@/game/data/zones'
import type { RiverPoint } from '@/game/types'
import {
  getOceanCoastFactor,
  getOrganicBiomeWeights,
  sunhavenPolyDistance,
} from '@/game/world/BiomeField'
import {
  CHUNK_GRID_HALF,
  CHUNK_SIZE,
  chunkKey,
  type ChunkManager,
} from '@/game/world/ChunkManager'
import { getTerrainHeight } from '@/game/world/Heightmap'
import { smoothstep, type SeededNoise } from './noise'
import { riverEdgeDistance } from './river'

/**
 * Generates dual 512x512 RGBA Splatmap DataTextures covering all 6+ terrain weights:
 * - SplatA: R = Dirt/Roads/Riverbanks, G = Forest Humus, B = Coastal/Badlands Sand, A = Alpine Stone/Cliffs
 * - SplatB: R = Frostpeak Snow/Ice, G = Volcanic Ash (Zone 7), B = Obsidian Corruption (Zone 8), A = Reserved
 * Builds 7x7 chunked terrain meshes (80x80 units, 48x48 segs each) attached to ChunkManager.
 */
export function buildChunkedTerrainSplatMeshes(
  scene: THREE.Scene,
  textures: ProceduralTextures,
  noise: SeededNoise,
  river: RiverPoint[],
  forestDensityFn: (x: number, z: number) => number,
  chunkManager?: ChunkManager,
): THREE.Mesh[] {
  const span = WORLD_HALF * 2 + 24
  const halfSpan = span * 0.5
  const S = 512
  const dataA = new Uint8Array(S * S * 4)
  const dataB = new Uint8Array(S * S * 4)

  for (let py = 0; py < S; py++) {
    const wz = (py / (S - 1)) * span - halfSpan
    for (let px = 0; px < S; px++) {
      const wx = (px / (S - 1)) * span - halfSpan
      const idx = (py * S + px) * 4

      const bw = getOrganicBiomeWeights(wx, wz)
      const hC = getTerrainHeight(wx, wz)
      const hX = getTerrainHeight(wx + 2.5, wz)
      const hZ = getTerrainHeight(wx, wz + 2.5)
      const slope = Math.hypot(hX - hC, hZ - hC) / 2.5

      // 1) Dirt / feathered spline roads / warped clearings / riverbanks
      let dirt = 0
      const rd = getRoadDistance(wx, wz)
      if (rd < 4.2) {
        const edgeNoise = 0.78 + noise.vnoise(wx * 0.25, wz * 0.25) * 0.28
        dirt = Math.max(dirt, Math.exp(-rd / 1.55) * edgeNoise)
      }
      for (const [cx, cz, r] of CLEARINGS) {
        const normD = warpedClearingDist(wx, wz, cx, cz, r)
        if (normD < 1.12) {
          dirt = Math.max(dirt, 0.48 * smoothstep(1.1, 0.35, normD))
        }
      }
      const re = riverEdgeDistance(river, wx, wz)
      if (re < 4.5) {
        dirt = Math.max(dirt, 0.72 * smoothstep(4.5, 0.2, re))
      }

      // 2) Forest floor humus (Deepwood 1 + Jungle Ruins 3)
      const fd = forestDensityFn(wx, wz)
      let forest = smoothstep(0.32, 0.66, fd) * (0.65 + bw[1] * 0.35 + bw[3] * 0.45) * (1 - dirt * 0.75)

      // 3) Sand (Sunlit Coast 2 + Sunscarred Badlands 4 + Ocean coastline)
      const oceanFactor = getOceanCoastFactor(wx, wz)
      let sand = Math.min(1, bw[2] * 0.92 + bw[4] * 0.95 + oceanFactor * 0.9) * (1 - dirt * 0.5)

      // 4) Alpine Stone & Steep Cliffs (Ironcrag 5 + steep slopes)
      let stone = Math.max(smoothstep(0.32, 0.78, slope), bw[5] * 0.72)

      // 5) Snow & Ice (Frostpeak Tundra 6)
      let snow = bw[6] * (0.95 - smoothstep(0.55, 0.95, slope) * 0.45)

      // 6) Volcanic Ash (Ashen Caldera 7) & Obsidian Corruption (Zone 8)
      let ash = bw[7] * 0.95
      let obsidian = bw[8] * 0.95

      // Keep 7-sided Sunhaven interior clean cobble/dirt
      if (sunhavenPolyDistance(wx, wz) < -1.0) {
        dirt = 0.28
        forest = 0
        sand = 0
        stone = 0.22
        snow = 0
        ash = 0
        obsidian = 0
      }

      dataA[idx] = Math.min(255, Math.round(dirt * 255))
      dataA[idx + 1] = Math.min(255, Math.round(forest * 255))
      dataA[idx + 2] = Math.min(255, Math.round(sand * 255))
      dataA[idx + 3] = Math.min(255, Math.round(stone * 255))

      dataB[idx] = Math.min(255, Math.round(snow * 255))
      dataB[idx + 1] = Math.min(255, Math.round(ash * 255))
      dataB[idx + 2] = Math.min(255, Math.round(obsidian * 255))
      dataB[idx + 3] = Math.min(255, Math.round(oceanFactor * 255))
    }
  }

  const splatTexA = new THREE.DataTexture(dataA, S, S, THREE.RGBAFormat)
  splatTexA.magFilter = THREE.LinearFilter
  splatTexA.minFilter = THREE.LinearFilter
  splatTexA.needsUpdate = true

  const splatTexB = new THREE.DataTexture(dataB, S, S, THREE.RGBAFormat)
  splatTexB.magFilter = THREE.LinearFilter
  splatTexB.minFilter = THREE.LinearFilter
  splatTexB.needsUpdate = true

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.02,
  })

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplatA = { value: splatTexA }
    shader.uniforms.uSplatB = { value: splatTexB }
    shader.uniforms.uDirt = { value: textures.dirt }
    shader.uniforms.uStone = { value: textures.stone }
    shader.uniforms.uSpan = { value: span }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      varying vec3 vTerrainWorld;`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    )

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D uSplatA;
      uniform sampler2D uSplatB;
      uniform sampler2D uDirt;
      uniform sampler2D uStone;
      uniform float uSpan;
      varying vec3 vTerrainWorld;`,
    )

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec2 tileUv = vTerrainWorld.xz * 0.16;
        vec2 splatUv = clamp((vTerrainWorld.xz + uSpan * 0.5) / uSpan, 0.0, 1.0);
        vec4 spA = texture2D(uSplatA, splatUv);
        vec4 spB = texture2D(uSplatB, splatUv);

        vec3 cGrass = texture2D(map, tileUv).rgb;
        vec3 cDirt = texture2D(uDirt, tileUv * 1.15).rgb;
        vec3 cStoneTex = texture2D(uStone, tileUv * 0.85).rgb;
        vec3 cStone = cStoneTex * vec3(0.72, 0.77, 0.84);
        vec3 cMoss = cGrass * vec3(0.50, 0.67, 0.44);
        // Warm golden coastal sand vs terracotta badlands sand
        float badlandsGrad = smoothstep(55.0, 155.0, vTerrainWorld.x);
        vec3 cSand = mix(vec3(0.86, 0.78, 0.56), vec3(0.78, 0.47, 0.28), badlandsGrad) * (0.78 + 0.42 * cDirt.r);
        vec3 cSnow = vec3(0.88, 0.94, 0.99) * (0.88 + 0.22 * cStoneTex.r);
        vec3 cAsh = vec3(0.20, 0.13, 0.12) * (0.75 + 0.5 * cStoneTex.r);
        vec3 cObsidian = vec3(0.15, 0.11, 0.24) * (0.75 + 0.5 * cStoneTex.r);

        vec3 blended = mix(cGrass, cMoss, spA.g * 0.86);
        blended = mix(blended, cSand, spA.b * 0.92);
        blended = mix(blended, cDirt, spA.r * 0.90);
        blended = mix(blended, cStone, spA.a * 0.88);
        blended = mix(blended, cSnow, spB.r * 0.94);
        blended = mix(blended, cAsh, spB.g * 0.94);
        blended = mix(blended, cObsidian, spB.b * 0.94);

        diffuseColor *= vec4(blended, 1.0);
      #endif`,
    )
  }
  mat.customProgramCacheKey = () => 'vr_splat_terrain_6w_v2'

  const meshes: THREE.Mesh[] = []
  const SEG = 48

  for (let cz = -CHUNK_GRID_HALF; cz <= CHUNK_GRID_HALF; cz++) {
    for (let cx = -CHUNK_GRID_HALF; cx <= CHUNK_GRID_HALF; cx++) {
      const centerX = cx * CHUNK_SIZE
      const centerZ = cz * CHUNK_SIZE
      const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, SEG, SEG)
      geo.rotateX(-Math.PI / 2)

      const pos = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i) + centerX
        const wz = pos.getZ(i) + centerZ
        pos.setY(i, getTerrainHeight(wx, wz))
      }
      geo.computeVertexNormals()

      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(centerX, 0, centerZ)
      mesh.receiveShadow = true
      meshes.push(mesh)

      if (chunkManager) {
        const rec = chunkManager.getChunk(cx, cz)
        if (rec) {
          if (!rec.group) {
            const g = new THREE.Group()
            g.name = `chunk_${chunkKey(cx, cz)}`
            scene.add(g)
            chunkManager.attachChunkGroup(cx, cz, g)
          }
          rec.group?.add(mesh)
        } else {
          scene.add(mesh)
        }
      } else {
        scene.add(mesh)
      }
    }
  }

  return meshes
}

/**
 * Animated GLSL molten lava shader for Zone 7 Ashen Caldera fissures & pools.
 */
export function createLavaMaterial(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vPos;
      void main() {
        vUv = uv;
        vPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vPos;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      void main() {
        vec2 p = vPos.xz * 0.28 + vec2(uTime * 0.18, -uTime * 0.12);
        float n1 = vnoise(p);
        float n2 = vnoise(p * 2.2 - vec2(uTime * 0.25, uTime * 0.14));
        float heat = smoothstep(0.32, 0.82, n1 * 0.6 + n2 * 0.4);
        vec3 crust = vec3(0.16, 0.05, 0.04);
        vec3 molten = vec3(0.98, 0.34, 0.05);
        vec3 core = vec3(1.0, 0.86, 0.28);
        vec3 col = mix(crust, molten, heat);
        col = mix(col, core, smoothstep(0.68, 0.96, heat));
        gl_FragColor = vec4(col, 0.96);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  })
}
