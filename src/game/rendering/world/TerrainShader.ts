import * as THREE from 'three'
import type { ProceduralTextures } from '@/game/assets/textures'
import { CLEARINGS, ROADS, TOWN_CENTER, WORLD_HALF } from '@/game/data/zones'
import type { RiverPoint } from '@/game/types'
import { getTerrainHeight } from '@/game/world/Heightmap'
import { smoothstep, type SeededNoise } from './noise'
import { riverEdgeDistance } from './river'

function roadDist(x: number, z: number): number {
  let best = Infinity
  for (const r of ROADS) {
    const a = x - r.x
    const b = r.z - z
    const c = Math.cos(r.rot)
    const s = Math.sin(r.rot)
    const u = Math.abs(a * c + b * s) - r.w / 2
    const v = Math.abs(b * c - a * s) - r.h / 2
    best = Math.min(best, Math.hypot(Math.max(u, 0), Math.max(v, 0)))
  }
  return best
}

/**
 * Generates a 512x512 RGBA Splatmap DataTexture:
 * - R = Packed Dirt / Roads / Riverbanks
 * - G = Deep Mossy Forest Floor
 * - B = Highland Stone / Steep Slopes / Ruins
 * - A = Biome Corruption (Volcanic Ash in Zone 4, Dark Obsidian in Zone 5)
 */
export function buildTerrainSplatMesh(
  textures: ProceduralTextures,
  noise: SeededNoise,
  river: RiverPoint[],
  forestDensityFn: (x: number, z: number) => number,
): THREE.Mesh {
  const W = WORLD_HALF * 2
  const SEG = 192
  const geo = new THREE.PlaneGeometry(W + 32, W + 32, SEG, SEG)
  geo.rotateX(-Math.PI / 2)

  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    pos.setY(i, getTerrainHeight(x, z))
  }
  geo.computeVertexNormals()

  const S = 512
  const data = new Uint8Array(S * S * 4)
  const span = W + 32
  const halfSpan = span * 0.5

  for (let py = 0; py < S; py++) {
    const wz = (py / (S - 1)) * span - halfSpan
    for (let px = 0; px < S; px++) {
      const wx = (px / (S - 1)) * span - halfSpan
      const idx = (py * S + px) * 4

      // Dirt / roads / clearings / riverbanks
      let dirt = 0
      const rd = roadDist(wx, wz)
      if (rd < 4.5) {
        dirt = Math.max(dirt, Math.exp(-rd / 1.8) * (0.82 + noise.vnoise(wx * 0.3, wz * 0.3) * 0.25))
      }
      for (const [cx, cz, r] of CLEARINGS) {
        const d = Math.hypot(wx - cx, wz - cz)
        if (d < r * 1.15) {
          dirt = Math.max(dirt, 0.55 * smoothstep(r * 1.1, r * 0.35, d))
        }
      }
      const re = riverEdgeDistance(river, wx, wz)
      if (re < 4.5) {
        dirt = Math.max(dirt, 0.72 * smoothstep(4.5, 0.2, re))
      }

      // Forest floor moss weight
      const fd = forestDensityFn(wx, wz)
      const forest = smoothstep(0.34, 0.65, fd) * (1 - dirt * 0.7)

      // Slope / highland stone weight (Zone 3 & steep slopes)
      const hC = getTerrainHeight(wx, wz)
      const hX = getTerrainHeight(wx + 2, wz)
      const hZ = getTerrainHeight(wx, wz + 2)
      const slope = Math.hypot(hX - hC, hZ - hC) / 2
      let stone = smoothstep(0.28, 0.72, slope)
      if (wx > 36 && wz < -16) {
        stone = Math.max(stone, 0.52 * smoothstep(36, 75, wx) * smoothstep(-16, -45, wz))
      }

      // Corruption: Zone 4 Ashen Caldera + Zone 5 Obsidian Frontier
      let corrupt = 0
      const cald = smoothstep(54, 24, Math.hypot(wx + 6, wz + 108))
      corrupt = Math.max(corrupt, cald * 0.95)
      if (wx < -42 && wz < -14) {
        const z5 = smoothstep(-42, -74, wx) * smoothstep(-14, -36, wz)
        corrupt = Math.max(corrupt, z5 * 0.95)
      }

      // Keep Sunhaven interior clean
      if (Math.abs(wx - TOWN_CENTER.x) < 22 && Math.abs(wz - TOWN_CENTER.z) < 22) {
        dirt = 0.25
        forest * 0
        stone = 0.2
        corrupt = 0
      }

      data[idx] = Math.min(255, Math.round(dirt * 255))
      data[idx + 1] = Math.min(255, Math.round(forest * 255))
      data[idx + 2] = Math.min(255, Math.round(stone * 255))
      data[idx + 3] = Math.min(255, Math.round(corrupt * 255))
    }
  }

  const splatTex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat)
  splatTex.magFilter = THREE.LinearFilter
  splatTex.minFilter = THREE.LinearFilter
  splatTex.needsUpdate = true

  const mat = new THREE.MeshStandardMaterial({
    map: textures.grass,
    roughness: 0.94,
    metalness: 0.02,
  })

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplat = { value: splatTex }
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
      uniform sampler2D uSplat;
      uniform sampler2D uDirt;
      uniform sampler2D uStone;
      uniform float uSpan;
      varying vec3 vTerrainWorld;`,
    )

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec2 tileUv = vTerrainWorld.xz * 0.16;
        vec2 splatUv = (vTerrainWorld.xz + uSpan * 0.5) / uSpan;
        vec4 sp = texture2D(uSplat, clamp(splatUv, 0.0, 1.0));

        vec3 cGrass = texture2D(map, tileUv).rgb;
        vec3 cDirt = texture2D(uDirt, tileUv * 1.15).rgb;
        vec3 cStone = texture2D(uStone, tileUv * 0.85).rgb * vec3(0.72, 0.76, 0.82);
        vec3 cMoss = cGrass * vec3(0.54, 0.68, 0.42);
        // Zone 5 (west) gets violet-obsidian tint; Zone 4 (center) gets volcanic ash
        float isZ5 = smoothstep(-38.0, -68.0, vTerrainWorld.x);
        vec3 cAsh = mix(vec3(0.18, 0.12, 0.11), vec3(0.14, 0.11, 0.21), isZ5) * (0.75 + 0.5 * cStone.r);

        vec3 blended = mix(cGrass, cMoss, sp.g * 0.88);
        blended = mix(blended, cDirt, sp.r * 0.92);
        blended = mix(blended, cStone, sp.b * 0.88);
        blended = mix(blended, cAsh, sp.a * 0.94);

        diffuseColor *= vec4(blended, 1.0);
      #endif`,
    )
  }
  mat.customProgramCacheKey = () => 'vr_splat_terrain_v1'

  const mesh = new THREE.Mesh(geo, mat)
  mesh.receiveShadow = true
  return mesh
}

/**
 * Animated GLSL molten lava shader for Zone 4 Ashen Caldera fissures & pools.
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
