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
  CHUNK_MAX,
  CHUNK_MIN,
  CHUNK_SIZE,
  chunkCenter,
  type ChunkManager,
  type TerrainChunkBuildJob,
} from '@/game/world/ChunkManager'
import { getTerrainHeight } from '@/game/world/Heightmap'
import { TEMPLE_BRIDGES, WHISPERING_TEMPLE } from '@/game/world/ruins/whisperingRuinsBlueprint'
import { getCached, setCached, SPLAT_CACHE_VER } from '@/game/assets/clientCache'
import { smoothstep, type SeededNoise } from './noise'
import { riverEdgeDistance } from './river'

export interface CachedTerrainSplats {
  dataA: Uint8Array
  dataB: Uint8Array
  dataC: Uint8Array
}

const SPLAT_RES = 384
const SPLAT_BYTES = SPLAT_RES * SPLAT_RES * 4

export async function loadCachedTerrainSplats(): Promise<CachedTerrainSplats | null> {
  const hit = await getCached<CachedTerrainSplats>(SPLAT_CACHE_VER)
  if (
    hit &&
    hit.dataA instanceof Uint8Array &&
    hit.dataB instanceof Uint8Array &&
    hit.dataC instanceof Uint8Array &&
    hit.dataA.byteLength === SPLAT_BYTES &&
    hit.dataB.byteLength === SPLAT_BYTES &&
    hit.dataC.byteLength === SPLAT_BYTES
  ) {
    return hit
  }
  return null
}

/**
 * Generates triple 384x384 RGBA Splatmap DataTextures covering all terrain weights across 960x960:
 * - SplatA: R = Dirt/Roads/Riverbanks, G = Forest Humus, B = Coastal/Badlands Sand, A = Alpine Stone/Cliffs
 * - SplatB: R = Frostpeak Snow/Ice, G = Volcanic Ash (Zone 7), B = Obsidian Corruption (Zone 8), A = Wet Bank
 * - SplatC (Zone 3 Whispering Jungle): R = mossy humus, G = sunken flagstones, B = bridge trails, A = wet moat shoreline rims
 * Builds 12x12 chunked terrain meshes (80x80 units, 36x36 segs each) with seamless analytical world-space normals.
 */
export function buildChunkedTerrainSplatMeshes(
  scene: THREE.Scene,
  textures: ProceduralTextures,
  noise: SeededNoise,
  river: RiverPoint[],
  forestDensityFn: (
    x: number,
    z: number,
    precomputed?: { roadDist?: number; riverEdge?: number; zoneId?: number },
  ) => number,
  chunkManager?: ChunkManager,
  uTime?: { value: number },
  preloadedSplats?: CachedTerrainSplats | null,
  fogTexture?: THREE.DataTexture | null,
): THREE.Mesh[] {
  const span = WORLD_HALF * 2 + 24
  const halfSpan = span * 0.5
  const S = SPLAT_RES
  const step = span / (S - 1)
  const hasCached = Boolean(
    preloadedSplats &&
      preloadedSplats.dataA.byteLength === SPLAT_BYTES &&
      preloadedSplats.dataB.byteLength === SPLAT_BYTES &&
      preloadedSplats.dataC.byteLength === SPLAT_BYTES,
  )
  const dataA = hasCached ? preloadedSplats!.dataA : new Uint8Array(SPLAT_BYTES)
  const dataB = hasCached ? preloadedSplats!.dataB : new Uint8Array(SPLAT_BYTES)
  const dataC = hasCached ? preloadedSplats!.dataC : new Uint8Array(SPLAT_BYTES)

  if (!hasCached) {
  const heightGrid = new Float32Array(S * S)

  // Pass 1: sample heightmap once per splat texel (eliminates 3x redundant calls per pixel)
  for (let py = 0; py < S; py++) {
    const wz = py * step - halfSpan
    const rowOff = py * S
    for (let px = 0; px < S; px++) {
      const wx = px * step - halfSpan
      heightGrid[rowOff + px] = getTerrainHeight(wx, wz)
    }
  }

  for (let py = 0; py < S; py++) {
    const wz = py * step - halfSpan
    const rowOff = py * S
    const nextRowOff = Math.min(S - 1, py + 1) * S
    for (let px = 0; px < S; px++) {
      const wx = px * step - halfSpan
      const idx = (rowOff + px) * 4

      const bw = getOrganicBiomeWeights(wx, wz)
      const hC = heightGrid[rowOff + px]
      const hX = heightGrid[rowOff + Math.min(S - 1, px + 1)]
      const hZ = heightGrid[nextRowOff + px]
      const slope = Math.hypot(hX - hC, hZ - hC) / step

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
      if (re < 4.0) {
        dirt = Math.max(dirt, 0.4 * smoothstep(4.0, 0.4, re))
      }

      // Organic wet-bank band: damp earth hugging the waterline (0..1.2u above
      // water), noise-wobbled edge so no uniform beige ribbon forms. Baked into
      // SplatB.A (previously unused oceanFactor channel).
      let wetBank = 0
      if (re < 4.4 && hC > -0.55 && hC < 1.3) {
        const wob = noise.vnoise(wx * 0.85 + 7.3, wz * 0.85 + 3.1) - 0.5
        wetBank = Math.max(
          wetBank,
          smoothstep(4.4, 0.5, re + wob * 2.2) *
            smoothstep(-0.55, -0.12, hC) *
            (1 - smoothstep(0.72, 1.25, hC)),
        )
      }

      // Derive dominant zoneId from already-computed biome weights (avoids re-running Voronoi)
      let zoneId = 0
      let bestW = bw[0]
      for (let bi = 1; bi < bw.length; bi++) {
        if (bw[bi] > bestW) {
          bestW = bw[bi]
          zoneId = bi
        }
      }

      // 2) Forest floor humus (Deepwood 1 + Jungle Ruins 3)
      const fd = forestDensityFn(wx, wz, { roadDist: rd, riverEdge: re, zoneId })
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
      const sunD = sunhavenPolyDistance(wx, wz)
      if (sunD < -1.0) {
        dirt = 0.28
        forest = 0
        sand = 0
        stone = 0.22
        snow = 0
        ash = 0
        obsidian = 0
      } else if (sunD < 9.5) {
        // Feathered transition skirt outside the walls: packed dirt -> scattered
        // flagstones -> dirt trail -> grass (no abrupt stone-to-grass cutoff).
        const nf = noise.vnoise(wx * 0.33 + 11, wz * 0.33 + 7)
        const feather = 1 - smoothstep(-1.0, 9.0, sunD)
        const scatter = smoothstep(0.34, 0.72, nf)
        const midBand = smoothstep(1.5, 4.5, sunD) * (1 - smoothstep(6.0, 9.2, sunD))
        dirt = Math.max(dirt, Math.min(1, feather * (0.5 + 0.4 * nf)))
        stone = Math.max(stone, scatter * midBand * 0.55)
        const damp = 1 - feather * 0.9
        forest *= damp
        sand *= damp
        snow *= damp
        ash *= damp
        obsidian *= damp
      }

      dataA[idx] = Math.min(255, Math.round(dirt * 255))
      dataA[idx + 1] = Math.min(255, Math.round(forest * 255))
      dataA[idx + 2] = Math.min(255, Math.round(sand * 255))
      dataA[idx + 3] = Math.min(255, Math.round(stone * 255))

      dataB[idx] = Math.min(255, Math.round(snow * 255))
      dataB[idx + 1] = Math.min(255, Math.round(ash * 255))
      dataB[idx + 2] = Math.min(255, Math.round(obsidian * 255))
      dataB[idx + 3] = Math.min(255, Math.round(wetBank * 255))

      // --- Zone 3 Whispering Jungle splat (SSOT: whisperingRuinsBlueprint) ---
      const jungleW = Math.max(0, bw[3] - 0.18) / 0.82
      const tdx = wx - WHISPERING_TEMPLE.x
      const tdz = wz - WHISPERING_TEMPLE.z
      const templeD = Math.hypot(tdx, tdz)
      let jungle = 0
      let flagstone = 0
      let trail = 0
      let wetRim = 0
      if (jungleW > 0.05 && templeD > 5.5) {
        // R: dark mossy humus floor (damp earth variation baked via dirt tex)
        jungle = jungleW * smoothstep(0.25, 0.6, fd + noise.vnoise(wx * 0.11, wz * 0.11) * 0.2) * (1 - dirt * 0.7)
        // G: scattered sunken flagstone patches near ruins & trails
        const flagN = noise.vnoise(wx * 0.42 + 40, wz * 0.42 + 17)
        const nearRuins = 1 - smoothstep(26, 44, templeD)
        flagstone =
          jungleW *
          nearRuins *
          smoothstep(0.58, 0.78, flagN) *
          (1 - smoothstep(1.6, 3.4, rd)) *
          0.85
        // B: feathered dirt trails (3.2u) along the 3 moat bridge approaches
        if (templeD > 4 && templeD < 26) {
          const pa = Math.atan2(tdz, tdx)
          let spokeD = 999
          for (const b of TEMPLE_BRIDGES) {
            let da = Math.abs(pa - b.angle) % (Math.PI * 2)
            if (da > Math.PI) da = Math.PI * 2 - da
            spokeD = Math.min(spokeD, templeD * Math.sin(da))
          }
          trail =
            jungleW *
            smoothstep(2.4, 0.8, spokeD + (noise.vnoise(wx * 0.5, wz * 0.5) - 0.5) * 1.2) *
            smoothstep(5, 8, templeD) *
            (1 - smoothstep(21, 25, templeD))
        }
        // A: wet-earth / pebble shoreline rims where the smooth U-trough
        // crosses the water plane (inner bank ~r8.0, outer bank ~r14.2) —
        // matches the Great River's organic mud edge instead of a hard seam.
        const rimD = Math.min(Math.abs(templeD - 8.0), Math.abs(templeD - 14.2))
        wetRim = jungleW * (1 - smoothstep(0.7, 2.0, rimD + (noise.vnoise(wx * 0.6, wz * 0.6) - 0.5) * 0.9)) * 0.85
      }
      dataC[idx] = Math.min(255, Math.round(jungle * 255))
      dataC[idx + 1] = Math.min(255, Math.round(flagstone * 255))
      dataC[idx + 2] = Math.min(255, Math.round(trail * 255))
      dataC[idx + 3] = Math.min(255, Math.round(wetRim * 255))
    }
  }
  void setCached(SPLAT_CACHE_VER, { dataA, dataB, dataC })
  }

  const splatTexA = new THREE.DataTexture(dataA, S, S, THREE.RGBAFormat)
  splatTexA.magFilter = THREE.LinearFilter
  splatTexA.minFilter = THREE.LinearFilter
  splatTexA.needsUpdate = true

  const splatTexB = new THREE.DataTexture(dataB, S, S, THREE.RGBAFormat)
  splatTexB.magFilter = THREE.LinearFilter
  splatTexB.minFilter = THREE.LinearFilter
  splatTexB.needsUpdate = true

  const splatTexC = new THREE.DataTexture(dataC, S, S, THREE.RGBAFormat)
  splatTexC.magFilter = THREE.LinearFilter
  splatTexC.minFilter = THREE.LinearFilter
  splatTexC.needsUpdate = true

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.02,
  })

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplatA = { value: splatTexA }
    shader.uniforms.uSplatB = { value: splatTexB }
    shader.uniforms.uSplatC = { value: splatTexC }
    shader.uniforms.uDirt = { value: textures.dirt }
    shader.uniforms.uStone = { value: textures.stone }
    shader.uniforms.uSpan = { value: span }
    shader.uniforms.uTime = uTime ?? { value: 0 }
    shader.uniforms.uFogMap = { value: fogTexture ?? null }
    shader.uniforms.uHasFogMap = { value: fogTexture ? 1.0 : 0.0 }
    shader.uniforms.uFogWorldHalf = { value: WORLD_HALF }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      attribute float aCoast;
      varying float vCoast;
      varying vec3 vTerrainWorld;
      varying vec3 vTerrainNormal;`,
    )
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vCoast = aCoast;
      vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vTerrainNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);`,
    )

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform sampler2D uSplatA;
      uniform sampler2D uSplatB;
      uniform sampler2D uSplatC;
      uniform sampler2D uDirt;
      uniform sampler2D uStone;
      uniform float uSpan;
      uniform float uTime;
      uniform sampler2D uFogMap;
      uniform float uHasFogMap;
      uniform float uFogWorldHalf;
      varying vec3 vTerrainWorld;
      varying vec3 vTerrainNormal;
      varying float vCoast;
      float vrCrackGlow = 0.0;
      float vrShoreGlow = 0.0;
      float vrWetBank = 0.0;

      float vrHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vrVNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(vrHash(i), vrHash(i + vec2(1.0, 0.0)), f.x),
          mix(vrHash(i + vec2(0.0, 1.0)), vrHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float vrFbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          s += a * vrVNoise(p);
          p = p * 2.03 + vec2(11.7, 5.3);
          a *= 0.5;
        }
        return s;
      }
      vec2 vrHash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }
      // Voronoi F2-F1 edge distance for glowing magma crack veins
      float vrVoroEdge(vec2 x) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float f1 = 8.0;
        float f2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vrHash2(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) { f2 = f1; f1 = d; }
            else if (d < f2) { f2 = d; }
          }
        }
        return sqrt(f2) - sqrt(f1);
      }`,
    )

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec2 tileUv = vTerrainWorld.xz * 0.16;
        vec2 splatUv = clamp((vTerrainWorld.xz + uSpan * 0.5) / uSpan, 0.0, 1.0);
        vec4 spA = texture2D(uSplatA, splatUv);
        vec4 spB = texture2D(uSplatB, splatUv);
        vec4 spC = texture2D(uSplatC, splatUv);

        vec3 cGrass = texture2D(map, tileUv).rgb;
        vec3 cDirt = texture2D(uDirt, tileUv * 1.15).rgb;
        vec3 cStoneTex = texture2D(uStone, tileUv * 0.85).rgb;
        // Slope-aware triplanar-style UV blend on steep cliffs to prevent rock stretching
        float steepCliff = smoothstep(0.32, 0.72, 1.0 - clamp(vTerrainNormal.y, 0.0, 1.0));
        if (steepCliff > 0.01) {
          float blendX = abs(vTerrainNormal.x) / (abs(vTerrainNormal.x) + abs(vTerrainNormal.z) + 0.001);
          vec3 cCliffXY = texture2D(uStone, vTerrainWorld.xy * 0.14).rgb;
          vec3 cCliffZY = texture2D(uStone, vTerrainWorld.zy * 0.14).rgb;
          cStoneTex = mix(cStoneTex, mix(cCliffXY, cCliffZY, blendX), steepCliff);
        }
        vec3 cStone = cStoneTex * vec3(0.72, 0.77, 0.84);
        vec3 cMoss = cGrass * vec3(0.50, 0.67, 0.44);
        // Warm golden coastal sand vs terracotta badlands sand
        float badlandsGrad = smoothstep(95.0, 265.0, vTerrainWorld.x);
        vec3 cSand = mix(vec3(0.86, 0.78, 0.56), vec3(0.78, 0.47, 0.28), badlandsGrad) * (0.78 + 0.42 * cDirt.r);
        vec3 cSnow = vec3(0.88, 0.94, 0.99) * (0.88 + 0.22 * cStoneTex.r);
        // Cool dark basalt-charcoal volcanic floor — readable but still moody
        // (#2a2430 -> #463d47 range) so red dragons & gold telegraphs pop.
        vec3 cAsh = mix(vec3(0.16, 0.14, 0.185), vec3(0.29, 0.245, 0.27), cStoneTex.g)
          * (0.82 + 0.45 * cStoneTex.r);
        vec3 cObsidian = vec3(0.15, 0.11, 0.24) * (0.75 + 0.5 * cStoneTex.r);

        vec3 blended = mix(cGrass, cMoss, spA.g * 0.86);
        blended = mix(blended, cSand, spA.b * 0.92);
        blended = mix(blended, cDirt, spA.r * 0.90);
        blended = mix(blended, cStone, spA.a * 0.88);
        blended = mix(blended, cSnow, spB.r * 0.94);
        blended = mix(blended, cAsh, spB.g * 0.94);
        blended = mix(blended, cObsidian, spB.b * 0.94);

        // --- Zone 3 Whispering Jungle ground (#2D4F32 humus / #3D422E damp earth) ---
        if (spC.r > 0.01) {
          vec3 cJungle = mix(vec3(0.145, 0.27, 0.17), vec3(0.22, 0.30, 0.19), cDirt.r * 0.8 + cStoneTex.g * 0.2);
          blended = mix(blended, cJungle, spC.r * 0.88);
        }
        // Sunken mossy flagstone patches near the ruins
        if (spC.g > 0.01) {
          vec3 cFlag = cStone * vec3(0.52, 0.58, 0.50) * (0.85 + 0.3 * cDirt.r);
          blended = mix(blended, cFlag, spC.g * 0.8);
        }
        // Feathered dirt trails to the 3 moat bridges
        if (spC.b > 0.01) {
          vec3 cTrail = cDirt * vec3(0.72, 0.78, 0.68);
          blended = mix(blended, cTrail, spC.b * 0.85);
        }
        // Wet pebble shoreline rims along the carved moat banks
        if (spC.a > 0.01) {
          vec3 cWetRim = vec3(0.19, 0.155, 0.11) * (0.8 + 0.42 * cDirt.r);
          blended = mix(blended, cWetRim, spC.a * 0.85);
        }

        // --- Wet riverbank damp earth (smooth FBM edge, always reset per pixel) ---
        vrWetBank = 0.0;
        float wet = spB.a;
        if (wet > 0.01) {
          float wn = vrFbm(vTerrainWorld.xz * 0.45);
          float wetW = smoothstep(0.10, 0.85, wet + (wn - 0.5) * 0.42);
          vec3 cWet = vec3(0.22, 0.185, 0.15) * (0.82 + 0.36 * cDirt.r);
          blended = mix(blended, cWet, wetW * 0.9);
          vrWetBank = wetW;
        }

        // --- Ashen Caldera volcanic detail (only inside ash splat weight) ---
        float ashW = spB.g * (1.0 - spB.b * 0.6);
        // Crack pattern is gated STRICTLY by its biome masks so the Voronoi web
        // can never leak onto grass/meadow/forest/riverbank/snow.
        float calderaCrackW = smoothstep(0.35, 0.70, spB.g);
        float badlandsSandW = spA.b * smoothstep(95.0, 265.0, vTerrainWorld.x);
        float desertCrackW = badlandsSandW * smoothstep(0.4, 0.8, badlandsSandW) * 0.45;
        float crackW = max(calderaCrackW, desertCrackW);
        vrCrackGlow = 0.0;
        vrShoreGlow = 0.0;
        if (crackW > 0.01) {
          // Pulsing Voronoi ember veins (caldera) / dry clay cracks (badlands)
          float ve = vrVoroEdge(vTerrainWorld.xz * 0.3);
          float vein = 1.0 - smoothstep(0.0, 0.08, ve);
          if (calderaCrackW > 0.01) {
            float floorBand = 1.0 - smoothstep(0.4, 2.6, vTerrainWorld.y);
            float pulse = 0.55 + 0.45 * sin(uTime * 1.6 + vTerrainWorld.x * 0.7 + vTerrainWorld.z * 0.9);
            float crackMask = vein * floorBand * calderaCrackW * (0.45 + 0.55 * pulse);
            blended = mix(blended, vec3(0.045, 0.035, 0.04), crackMask * 0.85);
            vrCrackGlow = crackMask * 1.5;
          }
          if (desertCrackW > 0.01) {
            float clayMask = vein * desertCrackW * 0.5;
            blended = mix(blended, vec3(0.52, 0.36, 0.24), clayMask * 0.55);
          }
        }

        if (ashW > 0.02 && calderaCrackW > 0.01) {
          // Molten ember shoreline rim where carved basins meet the magma plane
          //    (terrain height band y in [-0.55, +0.30] around CALDERA_LAVA_Y)
          float shoreBand =
            smoothstep(-0.62, -0.44, vTerrainWorld.y) *
            (1.0 - smoothstep(0.16, 0.34, vTerrainWorld.y));
          if (shoreBand > 0.01) {
            float heat = 1.0 - smoothstep(-0.55, 0.30, vTerrainWorld.y);
            vec3 rimHot = vec3(1.0, 0.35, 0.08);
            vec3 rimCold = vec3(0.09, 0.05, 0.04);
            vec3 rim = mix(rimCold, rimHot, heat);
            float shore = shoreBand * ashW * calderaCrackW * 0.9;
            blended = mix(blended, rim, shore);
            vrShoreGlow = shore * (0.3 + 0.9 * heat);
          }
        }

        // --- Organic Coastal Beach, Wet Sand & Animated Lapping Surf Foam ---
        // Eliminates any harsh grass-meets-cyan-water seam along the South/SW/SE coastline
        // Gated by distance to the painted shore, so low inland ground keeps its own biome colour
        if (vCoast > 0.0 && vTerrainWorld.z > 55.0 && vTerrainWorld.y < 1.35) {
          float southFade = smoothstep(55.0, 95.0, vTerrainWorld.z) * smoothstep(0.0, 0.25, vCoast);
          float coastNoise = vrVNoise(vTerrainWorld.xz * 0.14) * 0.55 + vrVNoise(vTerrainWorld.xz * 0.42) * 0.45;
          float beachBand = (1.0 - smoothstep(-0.15, 0.95 + (coastNoise - 0.5) * 0.55, vTerrainWorld.y)) * southFade;
          vec3 beachSand = mix(vec3(0.84, 0.77, 0.58), vec3(0.74, 0.66, 0.48), coastNoise);
          blended = mix(blended, beachSand, beachBand * 0.88);

          // Wet darkened shoreline band right around water level (y = -0.35)
          float wetShore = smoothstep(-0.75, -0.38, vTerrainWorld.y) * (1.0 - smoothstep(-0.22, 0.18, vTerrainWorld.y)) * southFade;
          blended = mix(blended, blended * vec3(0.62, 0.64, 0.68), wetShore * 0.75);
          vrWetBank = max(vrWetBank, wetShore * 0.85);

          // Animated white surf foam lapping gently along the water's edge
          float surfWave = sin(vTerrainWorld.y * 12.0 - uTime * 2.2 + coastNoise * 5.0) * 0.5 + 0.5;
          float surfLine =
            smoothstep(-0.46, -0.34, vTerrainWorld.y) *
            (1.0 - smoothstep(-0.30, -0.06, vTerrainWorld.y)) *
            smoothstep(0.32, 0.78, surfWave * 0.7 + coastNoise * 0.45) *
            southFade;
          blended = mix(blended, vec3(0.92, 0.97, 1.0), surfLine * 0.82);
        }

        // --- 3D Fog of War (POE-style deep dark shroud on unexplored ground) ---
        if (uHasFogMap > 0.5) {
          vec2 fogUv = clamp((vTerrainWorld.xz + uFogWorldHalf) / (uFogWorldHalf * 2.0), 0.0, 1.0);
          float fogVis = texture2D(uFogMap, fogUv).r;
          float fogNoise = vrVNoise(vTerrainWorld.xz * 0.085 + vec2(uTime * 0.035, -uTime * 0.025));
          float softVis = smoothstep(0.08, 0.94, fogVis + (fogNoise - 0.5) * 0.14 * (1.0 - fogVis));
          vec3 darkShroud = blended * vec3(0.035, 0.042, 0.068) + vec3(0.004, 0.006, 0.012);
          blended = mix(darkShroud, blended, softVis);
        }

        diffuseColor *= vec4(blended, 1.0);
      #endif`,
    )

    // Wet banks read slightly glossier (damp earth, roughness ~0.45)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.45, vrWetBank * 0.85);`,
    )

    // Glowing magma cracks + molten shoreline feed emissive so they read at dusk
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.0, 0.32, 0.05) * (vrCrackGlow + vrShoreGlow * 0.8);`,
    )
  }
  mat.customProgramCacheKey = () => 'vr_splat_terrain_960_v5'

  const meshes: THREE.Mesh[] = []
  const SEG = 36
  const NORM_EPS = 1.0

  /**
   * Builds one terrain chunk in resumable slices: `step(deadline)` fills vertices until the
   * performance.now() deadline and returns true once every vertex is done; `finish()` makes the
   * mesh. A chunk costs ~18 ms of height sampling on a desktop CPU (several times that on an
   * iPad), so prefetching it in small slices avoids a long frame when the player crosses a chunk
   * border. The geometry is identical to a one-shot build.
   */
  const createChunkBuildJob = (cx: number, cz: number): TerrainChunkBuildJob => {
    const centerX = chunkCenter(cx)
    const centerZ = chunkCenter(cz)
    const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, SEG, SEG)
    geo.rotateX(-Math.PI / 2)

    const pos = geo.attributes.position as THREE.BufferAttribute
    const nrm = geo.attributes.normal as THREE.BufferAttribute
    const coast = new Float32Array(pos.count)
    let i = 0
    return {
      step(deadline: number): boolean {
        while (i < pos.count) {
          const wx = pos.getX(i) + centerX
          const wz = pos.getZ(i) + centerZ
          pos.setY(i, getTerrainHeight(wx, wz))
          coast[i] = getOceanCoastFactor(wx, wz)
          // Seamless world-space analytical normals across 80u chunk borders
          const hL = getTerrainHeight(wx - NORM_EPS, wz)
          const hR = getTerrainHeight(wx + NORM_EPS, wz)
          const hD = getTerrainHeight(wx, wz - NORM_EPS)
          const hU = getTerrainHeight(wx, wz + NORM_EPS)
          const nx = hL - hR
          const ny = 2 * NORM_EPS
          const nz = hD - hU
          const invLen = 1 / (Math.hypot(nx, ny, nz) || 1)
          nrm.setXYZ(i, nx * invLen, ny * invLen, nz * invLen)
          i++
          if ((i & 31) === 0 && i < pos.count && performance.now() >= deadline) return false
        }
        return true
      },
      finish(): THREE.Mesh {
        nrm.needsUpdate = true
        geo.setAttribute('aCoast', new THREE.BufferAttribute(coast, 1))
        const mesh = new THREE.Mesh(geo, mat)
        mesh.position.set(centerX, 0, centerZ)
        mesh.receiveShadow = true
        return mesh
      },
    }
  }

  const buildSingleChunkMesh = (cx: number, cz: number): THREE.Mesh => {
    const job = createChunkBuildJob(cx, cz)
    job.step(Number.POSITIVE_INFINITY)
    return job.finish()
  }

  if (chunkManager) {
    // Frame 1: build ONLY the initial 3x3 active chunks (9 chunks) around Sunhaven (0, 0).
    // Remaining 135 chunks are constructed lazily on demand or via idle trickle.
    const initialBuiltKeys: string[] = []
    for (let cz = -1; cz <= 1; cz++) {
      for (let cx = -1; cx <= 1; cx++) {
        const mesh = buildSingleChunkMesh(cx, cz)
        meshes.push(mesh)
        const g = chunkManager.getOrCreateChunkGroup(scene, cx, cz)
        if (g) g.add(mesh)
        else scene.add(mesh)
        initialBuiltKeys.push(`${cx},${cz}`)
      }
    }
    chunkManager.registerLazyTerrainBuilder(scene, buildSingleChunkMesh, initialBuiltKeys, createChunkBuildJob)
  } else {
    for (let cz = CHUNK_MIN; cz <= CHUNK_MAX; cz++) {
      for (let cx = CHUNK_MIN; cx <= CHUNK_MAX; cx++) {
        const mesh = buildSingleChunkMesh(cx, cz)
        meshes.push(mesh)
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
      float fbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          s += a * vnoise(p);
          p = p * 2.03 + vec2(17.3, 9.1);
          a *= 0.5;
        }
        return s;
      }
      void main() {
        // Dual-layer domain-warped FBM: slow-drifting cooled crust islands over
        // fiery orange rivers with yellow-white hottest cores.
        vec2 p = vPos.xz * 0.14;
        vec2 q = vec2(
          fbm(p + vec2(uTime * 0.021, -uTime * 0.013)),
          fbm(p + vec2(5.2, 1.3) - vec2(uTime * 0.017, uTime * 0.011))
        );
        vec2 r = vec2(
          fbm(p + 3.1 * q + vec2(uTime * 0.045, uTime * 0.02)),
          fbm(p + 3.1 * q + vec2(8.1, 2.7) - vec2(uTime * 0.03, -uTime * 0.024))
        );
        float f = fbm(p + 2.6 * r);

        float crust = smoothstep(0.46, 0.7, f);
        float crustDetail = fbm(p * 3.1 + vec2(uTime * 0.05));
        vec3 crustCol = vec3(0.13, 0.045, 0.038) * (0.65 + 0.7 * crustDetail);
        vec3 riverCol = mix(vec3(1.0, 0.33, 0.02), vec3(1.0, 0.85, 0.38), smoothstep(0.52, 0.82, f));
        vec3 col = mix(riverCol, crustCol, crust);
        col = mix(col, vec3(1.0, 0.96, 0.78), smoothstep(0.84, 0.985, f) * (1.0 - crust * 0.4));
        // Subtle darkening at the melt line for depth
        col *= 0.85 + 0.3 * smoothstep(0.3, 0.6, f);
        gl_FragColor = vec4(col, 0.97);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
  })
}
