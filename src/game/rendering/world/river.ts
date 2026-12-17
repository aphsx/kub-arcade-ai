import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'
import { BRIDGE_L, BRIDGE_W, BRIDGES } from '@/game/data/zones'
import type { BridgeSpec, RiverPoint } from '@/game/types'
import { getOrganicBiomeWeights } from '@/game/world/BiomeField'
import { getTerrainHeight } from '@/game/world/Heightmap'
import { smoothstep, type SeededNoise } from './noise'
import { patchMaterialForInstancing } from './PropInstancer'
import type { WorldBuilderContext } from './biomes'

export const RIVER_COLS = [-1, -0.86, -0.66, -0.36, 0, 0.36, 0.66, 0.86, 1]

export function generateRiverPoints(noise: SeededNoise): RiverPoint[] {
  // Natural sweeping river: originates in the NE Frostpeak/Ironcrag mountain headwaters,
  // sweeps gracefully through all 3 bridges without artificial sine-wave zigzags,
  // and widens into a natural western sea estuary.
  const curve = new THREE.CatmullRomCurve3(
    [
      [495, -112], // NE Frostpeak mountain headwaters
      [392, -88],
      [294, -56],
      [175, -31], // East Timber/Ice Bridge -> Zones 5-6
      [88, -16],  // Gentle valley bend past Emerald Watermill
      [-14, -24], // Central Stone Arch Bridge -> Zone 7 Caldera
      [-108, -36], // Broad northern arc around Whispering Jungle
      [-202, -28], // West Cursed Bridge -> Zone 8 Obsidian
      [-312, -10], // Sweeping descent toward western coast
      [-418, 22],
      [-505, 52], // Western estuary draining into the sea
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  )

  const pts = curve.getSpacedPoints(880)
  let len = 0
  return pts.map((p, i) => {
    if (i) len += p.distanceTo(pts[i - 1])
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const tx = b.x - a.x
    const tz = b.z - a.z
    const tl = Math.hypot(tx, tz)
    const nearBridge = Math.min(...BRIDGES.map((br) => Math.hypot(p.x - br.x, p.z - br.z)))
    // Natural upstream-to-estuary widening: narrower in NE headwaters (~3.2u), wider in West estuary (~7.2u)
    const flowProgress = i / Math.max(1, pts.length - 1)
    let hw = 3.0 + flowProgress * 3.8 + 1.6 * noise.vnoise(i * 0.025, 7.7)
    hw += (3.4 - hw) * smoothstep(14, 5, nearBridge)
    const bank = (side: number) =>
      hw * (1 + 0.24 * (noise.vnoise(i * 0.14, side) - 0.5) * smoothstep(5, 12, nearBridge))
    return {
      x: p.x,
      z: p.z,
      nx: -tz / tl,
      nz: tx / tl,
      hw,
      hwL: bank(31),
      hwR: bank(57),
      len,
    }
  })
}

export function riverEdgeDistance(river: RiverPoint[], x: number, z: number): number {
  if (z < -130 || z > 72) return 99
  let best = 99
  for (let i = 0; i < river.length; i += 2) {
    const p = river[i]
    best = Math.min(best, Math.hypot(x - p.x, z - p.z) - p.hw)
  }
  return best
}

export function createWaterMaterial(rippleTex: THREE.CanvasTexture): THREE.MeshPhongMaterial {
  return new THREE.MeshPhongMaterial({
    map: rippleTex,
    vertexColors: true,
    transparent: true,
    emissive: 0x0f4c75,
    shininess: 85,
    specular: 0xbbeeff,
    side: THREE.DoubleSide,
  })
}

export function buildWaterGeometry(
  rows: number,
  cols: number,
  at: (i: number, j: number) => [number, number, number, number, number],
): THREE.BufferGeometry {
  const pos: number[] = []
  const col: number[] = []
  const uv: number[] = []
  const nrm: number[] = []
  const idx: number[] = []

  const deep = new THREE.Color(0x1e88e5).convertSRGBToLinear()
  const shallow = new THREE.Color(0x64d8ff).convertSRGBToLinear()
  const c = new THREE.Color()

  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const [x, z, d, u, v] = at(i, j)
      pos.push(x, 0, z)
      nrm.push(0, 1, 0)
      uv.push(u, v)
      c.copy(shallow).lerp(deep, smoothstep(0, 0.4, d))
      col.push(c.r, c.g, c.b, smoothstep(0, 0.14, d))
      if (i < rows - 1 && j < cols - 1) {
        const a = i * cols + j
        idx.push(a, a + cols, a + 1, a + cols, a + cols + 1, a + 1)
      }
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

// =========================================================================
// Stylized multi-biome flowing river shader
// =========================================================================

interface RiverBiomeStyle {
  shallow: number
  deep: number
  /** downstream flow speed multiplier */
  speed: number
  /** 0..1 misty sheen strength */
  mist: number
  /** 0..1 violet specular edge (obsidian) */
  spec: number
  /** 0..1 heavy whitewater rapids foam (frostpeak) */
  foam: number
}

const RIVER_BIOME_STYLES: RiverBiomeStyle[] = [
  // 0 Sunhaven Citadel — sunlit emerald valley
  { shallow: 0x4ad4c4, deep: 0x13668a, speed: 1.0, mist: 0.1, spec: 0.0, foam: 0.0 },
  // 1 Emerald Deepwood — clear sunlit emerald-turquoise
  { shallow: 0x4ad4c4, deep: 0x13668a, speed: 1.0, mist: 0.15, spec: 0.0, foam: 0.0 },
  // 2 Sunlit Coast estuary — bright tropical turquoise flaring to ocean
  { shallow: 0x5ee0e8, deep: 0x1474a8, speed: 1.35, mist: 0.0, spec: 0.2, foam: 0.3 },
  // 3 Whispering Jungle Ruins — deep mystic teal, misty sheen
  { shallow: 0x2ba89e, deep: 0x0e4754, speed: 0.75, mist: 0.6, spec: 0.0, foam: 0.0 },
  // 4 Sunscarred Badlands — warm mineral teal
  { shallow: 0x46c8d8, deep: 0x0f5f7a, speed: 0.9, mist: 0.05, spec: 0.0, foam: 0.1 },
  // 5 Ironcrag Highlands — cold steel blue
  { shallow: 0x6fc4e0, deep: 0x1d4f74, speed: 1.1, mist: 0.1, spec: 0.3, foam: 0.2 },
  // 6 Frostpeak Tundra headwaters — crystal ice-blue rapids
  { shallow: 0x7ce8ff, deep: 0x2088c4, speed: 2.2, mist: 0.2, spec: 0.4, foam: 1.0 },
  // 7 Ashen Caldera — dark ash-teal (river never reaches, safe fallback)
  { shallow: 0x3a8a96, deep: 0x143038, speed: 0.8, mist: 0.3, spec: 0.0, foam: 0.4 },
  // 8 Obsidian Frontier — dark haunted slate-indigo, violet edge
  { shallow: 0x332d4a, deep: 0x131020, speed: 0.65, mist: 0.35, spec: 1.0, foam: 0.0 },
]

function hexToRgb(hex: number, out: [number, number, number]): void {
  out[0] = ((hex >> 16) & 255) / 255
  out[1] = ((hex >> 8) & 255) / 255
  out[2] = (hex & 255) / 255
}

/**
 * River ribbon geometry with per-vertex baked biome water styling:
 * - uv.x = distanceAlongRiver (world units, downstream)
 * - uv.y in [0,1]: 0.0 left bank -> 0.5 center -> 1.0 right bank
 * - aShallow / aDeep = blended biome water colors along the spline
 * - aMisc = (flowSpeed, mist, violetSpec, rapidsFoam)
 */
export function buildRiverRibbonGeometry(river: RiverPoint[]): THREE.BufferGeometry {
  const rows = river.length
  const cols = RIVER_COLS.length
  const pos: number[] = []
  const nrm: number[] = []
  const uv: number[] = []
  const aShallow: number[] = []
  const aDeep: number[] = []
  const aMisc: number[] = []
  const idx: number[] = []

  const sh: [number, number, number] = [0, 0, 0]
  const dp: [number, number, number] = [0, 0, 0]

  for (let i = 0; i < rows; i++) {
    const p = river[i]
    for (let j = 0; j < cols; j++) {
      const s = RIVER_COLS[j]
      const hw = s < 0 ? p.hwL : p.hwR
      const x = p.x + p.nx * s * hw
      const z = p.z + p.nz * s * hw
      pos.push(x, 0, z)
      nrm.push(0, 1, 0)
      uv.push(p.len, (s + 1) / 2)

      const bw = getOrganicBiomeWeights(x, z)
      let sr = 0
      let sg = 0
      let sb = 0
      let dr = 0
      let dg = 0
      let db = 0
      let speed = 0
      let mist = 0
      let spec = 0
      let foam = 0
      let wsum = 0
      for (let bi = 0; bi < RIVER_BIOME_STYLES.length; bi++) {
        const w = bw[bi]
        if (w <= 0.001) continue
        const st = RIVER_BIOME_STYLES[bi]
        hexToRgb(st.shallow, sh)
        hexToRgb(st.deep, dp)
        sr += sh[0] * w
        sg += sh[1] * w
        sb += sh[2] * w
        dr += dp[0] * w
        dg += dp[1] * w
        db += dp[2] * w
        speed += st.speed * w
        mist += st.mist * w
        spec += st.spec * w
        foam += st.foam * w
        wsum += w
      }
      const inv = wsum > 0 ? 1 / wsum : 0
      aShallow.push(sr * inv, sg * inv, sb * inv)
      aDeep.push(dr * inv, dg * inv, db * inv)
      aMisc.push(speed * inv, mist * inv, spec * inv, foam * inv)

      if (i < rows - 1 && j < cols - 1) {
        const a = i * cols + j
        idx.push(a, a + cols, a + 1, a + cols, a + cols + 1, a + 1)
      }
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aShallow', new THREE.Float32BufferAttribute(aShallow, 3))
  g.setAttribute('aDeep', new THREE.Float32BufferAttribute(aDeep, 3))
  g.setAttribute('aMisc', new THREE.Float32BufferAttribute(aMisc, 4))
  g.setIndex(idx)
  return g
}

/**
 * Custom stylized GLSL river material: translucent shore fade, animated
 * broken shoreline foam, downstream flow streaks, per-biome color/speed blend.
 */
export function createRiverWaterMaterial(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: /* glsl */ `
      attribute vec3 aShallow;
      attribute vec3 aDeep;
      attribute vec4 aMisc;
      varying vec2 vUv;
      varying vec3 vShallow;
      varying vec3 vDeep;
      varying vec4 vMisc;
      varying float vDepth;
      void main() {
        vUv = uv;
        vShallow = aShallow;
        vDeep = aDeep;
        vMisc = aMisc;
        vDepth = 1.0 - abs(2.0 * uv.y - 1.0);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vShallow;
      varying vec3 vDeep;
      varying vec4 vMisc;
      varying float vDepth;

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
        for (int i = 0; i < 3; i++) {
          s += a * vnoise(p);
          p = p * 2.03 + vec2(11.3, 7.9);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        float shore = min(vUv.y, 1.0 - vUv.y);
        float edgeN = vnoise(vec2(vUv.x * 0.30, vUv.y * 6.0) + vec2(-uTime * 0.3 * vMisc.x, 3.7));
        float edgeFactor = smoothstep(0.0, 0.18, shore * 1.2 + (edgeN - 0.5) * 0.10);
        float alpha = smoothstep(0.0, 0.08, shore) * mix(0.62, 0.94, edgeFactor);
        alpha *= 0.88 + 0.12 * vDepth;

        vec3 col = mix(vShallow, vDeep, smoothstep(0.08, 0.8, vDepth));

        float speed = vMisc.x;
        // Downstream flow streaks (two scrolling noise layers along -uv.x)
        vec2 fuv = vec2(vUv.x * 0.05 - uTime * 0.32 * speed, vUv.y * 3.2);
        float streak = fbm(fuv);
        float streak2 = vnoise(vec2(vUv.x * 0.12 - uTime * 0.55 * speed, vUv.y * 7.0));
        col += vec3(0.72, 0.88, 0.95) * smoothstep(0.58, 0.88, streak) * 0.16 * (0.35 + 0.65 * vDepth);
        col += vec3(0.55, 0.78, 0.9) * smoothstep(0.66, 0.95, streak2) * 0.10;

        // Broken, gently undulating shoreline foam band
        float foamZone = 1.0 - smoothstep(0.08, 0.24, edgeFactor);
        float foamN = vnoise(vec2(vUv.x * 0.45 - uTime * 0.8 * speed, vUv.y * 9.0));
        float foamWave = 0.5 + 0.5 * sin(vUv.x * 1.4 - uTime * 2.2 * speed + foamN * 6.2831);
        float foam = foamZone * smoothstep(0.40, 0.8, foamN * 0.55 + foamWave * 0.6);
        foam *= 0.55 + 0.45 * clamp(speed * 0.6, 0.0, 1.0);

        // Frostpeak rapids whitewater
        float rapidN = vnoise(vec2(vUv.x * 0.20 - uTime * 0.9 * speed, vUv.y * 5.0));
        foam += vMisc.w * smoothstep(0.48, 0.85, rapidN) * smoothstep(0.25, 0.9, vDepth) * 0.8;

        col = mix(col, vec3(0.91, 0.97, 1.0), clamp(foam, 0.0, 1.0) * 0.85);

        // Jungle mist sheen + Obsidian violet specular edge
        col += vec3(0.5, 0.72, 0.68) * vMisc.y * 0.07;
        float violet = vMisc.z * (1.0 - edgeFactor) * smoothstep(0.1, 0.45, shore);
        col = mix(col, vec3(0.42, 0.36, 0.72), violet * 0.45);

        float glint = smoothstep(0.8, 0.97, streak2) * vDepth;
        col += vec3(1.0) * glint * 0.16;

        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

// =========================================================================
// Riverbank ecological dressing (reeds, boulders, biome accents)
// =========================================================================

/** Crossed-quad reed cluster with vertex-colored cattail heads (h ~1.15u). */
function createReedGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const col: number[] = []
  const blade = new THREE.Color(0x5d7a3a)
  const bladeDry = new THREE.Color(0x8a7a42)
  const head = new THREE.Color(0x6e4f2a)
  const W = 0.045
  const H = 1.15
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI
    const dx = Math.cos(a) * W
    const dz = Math.sin(a) * W
    const lean = k === 2 ? 0.12 : 0
    const tx = dx + lean
    const tz = dz + lean * 0.6
    const c = k === 1 ? bladeDry : blade
    const quad = [
      [-dx, 0, -dz],
      [dx, 0, dz],
      [tx, H * 0.92, tz],
      [-tx, H * 0.92, -tz],
    ]
    for (const [q0, q1, q2] of [
      [0, 1, 2],
      [0, 2, 3],
    ] as const) {
      for (const vi of [q0, q1, q2]) {
        pos.push(quad[vi][0], quad[vi][1], quad[vi][2])
        col.push(c.r, c.g, c.b)
      }
    }
    // Cattail seed head near the tip
    const hy = H * 0.82
    const hx = tx * 0.8
    const hz = tz * 0.8
    const hd = 0.05
    const headQuad = [
      [hx - hd, hy, hz - hd],
      [hx + hd, hy, hz + hd],
      [hx + hd, hy + 0.34, hz + hd],
      [hx - hd, hy + 0.34, hz - hd],
    ]
    for (const [q0, q1, q2] of [
      [0, 1, 2],
      [0, 2, 3],
    ] as const) {
      for (const vi of [q0, q1, q2]) {
        pos.push(headQuad[vi][0], headQuad[vi][1], headQuad[vi][2])
        col.push(head.r, head.g, head.b)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

/**
 * Dresses the Great River banks: instanced swaying reeds/cattails, half-submerged
 * shoreline boulders (large ones registered as obstacles), and biome-specific
 * accents (bushes/logs, ruined pillars + lily pads, ice shelves/pines, obsidian snags).
 */
export function dressRiverbanks(ctx: WorldBuilderContext): void {
  const { river, noise, instancer } = ctx
  const reeds: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = []
  const pads: Array<{ x: number; y: number; z: number; s: number; r: number; c: number }> = []

  const nearBridge = (x: number, z: number): boolean =>
    BRIDGES.some((b) => Math.hypot(x - b.x, z - b.z) < 16)

  const rockKeys: PropAssetKey[] = ['rock_a', 'rock_b', 'rock_c', 'rock_tall2', 'rock_tall3']

  for (let i = 6; i < river.length - 6; i += 3) {
    const p = river[i]
    if (nearBridge(p.x, p.z)) continue

    const bw = getOrganicBiomeWeights(p.x, p.z)
    const w0 = bw[0]
    const w1 = bw[1]
    const w2 = bw[2]
    const w3 = bw[3]
    const w6 = bw[6]
    const w8 = bw[8]
    const greenBank = w1 + w3 * 0.8 + w2 * 0.9 + w0 * 0.5

    // Outer bend detection: river midpoint of neighbors vs actual point
    const prev = river[Math.max(0, i - 5)]
    const next = river[Math.min(river.length - 1, i + 5)]
    const bend = (p.x - (prev.x + next.x) * 0.5) * p.nx + (p.z - (prev.z + next.z) * 0.5) * p.nz
    const outerSign = bend >= 0 ? 1 : -1
    const tPrevX = p.x - prev.x
    const tPrevZ = p.z - prev.z
    const tNextX = next.x - p.x
    const tNextZ = next.z - p.z
    const tl1 = Math.hypot(tPrevX, tPrevZ) || 1
    const tl2 = Math.hypot(tNextX, tNextZ) || 1
    const align = (tPrevX * tNextX + tPrevZ * tNextZ) / (tl1 * tl2)
    const slowBend = align > 0.985

    // --- Reeds / cattails on meadow, ruins & estuary shores (~35% coverage) ---
    if (greenBank > 0.3 && noise.srand() < 0.38) {
      const clusters = 1 + (noise.srand() < 0.5 ? 1 : 0)
      for (let c = 0; c < clusters; c++) {
        const side = noise.srand() < 0.5 ? -1 : 1
        const hw = side < 0 ? p.hwL : p.hwR
        const cx = p.x + p.nx * side * (hw + 0.35 + noise.srand() * 0.9) + p.nz * noise.srange(-0.9, 0.9)
        const cz = p.z + p.nz * side * (hw + 0.35 + noise.srand() * 0.9) - p.nx * noise.srange(-0.9, 0.9)
        const cy = getTerrainHeight(cx, cz)
        if (cy < -0.2 || cy > 1.8) continue
        const tufts = 3 + Math.floor(noise.srand() * 3)
        for (let t = 0; t < tufts; t++) {
          const rx = cx + noise.srange(-0.7, 0.7)
          const rz = cz + noise.srange(-0.7, 0.7)
          const ry = getTerrainHeight(rx, rz)
          if (ry < -0.25) continue
          const h = noise.srange(1.0, 1.8)
          reeds.push({
            x: rx,
            y: ry - 0.04,
            z: rz,
            s: h / 1.15,
            r: noise.srand() * Math.PI,
            c: noise.srange(0.85, 1.1),
          })
        }
      }
    }

    // --- Half-submerged shoreline boulders on outer bends & rapids ---
    const bendness = Math.min(1, Math.abs(bend) / 3)
    const wantRocks =
      (bendness > 0.35 && noise.srand() < 0.28 + bendness * 0.3) ||
      (w6 > 0.4 && noise.srand() < 0.32) ||
      noise.srand() < 0.06
    if (wantRocks) {
      const side = outerSign
      const hw = side < 0 ? p.hwL : p.hwR
      const count = 2 + Math.floor(noise.srand() * 2)
      for (let r = 0; r < count; r++) {
        const off = hw + 0.3 + noise.srand() * 1.7
        const rx = p.x + p.nx * side * off + p.nz * noise.srange(-1.2, 1.2)
        const rz = p.z + p.nz * side * off - p.nx * noise.srange(-1.2, 1.2)
        const gy = getTerrainHeight(rx, rz)
        const big = noise.srand() < 0.4
        const scale = big ? noise.srange(2.0, 3.6) : noise.srange(0.8, 1.7)
        const tint =
          w6 > 0.4
            ? 0xe8f1f8
            : w8 > 0.4
              ? 0x2b2440
              : w3 > 0.4
                ? 0x7d94a8
                : noise.srange(0, 1) < 0.5
                  ? 0x9aa89e
                  : 0x8b97a4
        const y = Math.min(gy, -0.35) - scale * 0.38
        ctx.instancer.add({
          key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
          x: rx,
          y,
          z: rz,
          rotY: noise.srand() * Math.PI * 2,
          rotX: noise.srange(-0.14, 0.14),
          rotZ: noise.srange(-0.14, 0.14),
          scale,
          colorHex: tint,
          sway: false,
          canopyFade: false,
          castShadow: true,
        })
        if (big && scale > 2.2) ctx.addObstacle(rx, rz, scale * 0.4)
      }
    }

    // --- Biome-specific bank accents ---
    if (noise.srand() < 0.3) {
      const side = noise.srand() < 0.5 ? -1 : 1
      const hw = side < 0 ? p.hwL : p.hwR
      const off = hw + noise.srange(0.9, 2.3)
      const ax = p.x + p.nx * side * off + p.nz * noise.srange(-1.4, 1.4)
      const az = p.z + p.nz * side * off - p.nx * noise.srange(-1.4, 1.4)
      const ay = getTerrainHeight(ax, az)
      if (ay > -0.3 && ay < 9) {
        if ((w1 > 0.35 || w0 > 0.35) && noise.srand() < 0.6) {
          // Deepwood / Valley: overhanging bushes, log stacks, wildflowers
          const roll = noise.srand()
          if (roll < 0.5) {
            ctx.instancer.add({
              key: noise.srand() < 0.5 ? 'bush' : 'bush_sm',
              x: ax,
              y: ay - 0.1,
              z: az,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(1.3, 2.2),
              colorHex: noise.srange(0, 1) < 0.3 ? 0xd8f0c8 : undefined,
              sway: true,
              canopyFade: false,
              castShadow: false,
            })
          } else if (roll < 0.72) {
            ctx.instancer.add({
              key: 'log_stack',
              x: ax,
              y: ay - 0.05,
              z: az,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(0.9, 1.4),
              sway: false,
              canopyFade: false,
              castShadow: false,
            })
          } else {
            ctx.instancer.add({
              key: noise.srand() < 0.5 ? 'flower_purple' : 'flower_yellow',
              x: ax,
              y: ay - 0.04,
              z: az,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(1.1, 1.7),
              sway: true,
              canopyFade: false,
              castShadow: false,
            })
          }
        } else if (w3 > 0.35) {
          // Whispering Ruins: half-submerged tilted pillar + lily pads on slow bends
          if (slowBend && noise.srand() < 0.55) {
            const padsHere = 4 + Math.floor(noise.srand() * 3)
            for (let k = 0; k < padsHere; k++) {
              const pa = noise.srand() * Math.PI * 2
              const pr = noise.srange(0.4, 1.6)
              const px = p.x + Math.cos(pa) * pr + p.nz * noise.srange(-0.6, 0.6)
              const pz = p.z + Math.sin(pa) * pr - p.nx * noise.srange(-0.6, 0.6)
              pads.push({
                x: px,
                y: -0.3,
                z: pz,
                s: noise.srange(0.5, 1.15),
                r: noise.srand() * Math.PI,
                c: noise.srange(0.85, 1.15),
              })
            }
          } else {
            ctx.instancer.add({
              key: 'pillar',
              x: ax,
              y: Math.min(ay, -0.2) - 0.55,
              z: az,
              rotY: noise.srand() * Math.PI * 2,
              rotX: noise.srange(-0.35, 0.35),
              rotZ: noise.srange(-0.3, 0.3),
              scale: noise.srange(1.5, 2.3),
              colorHex: 0x9fb4c8,
              sway: false,
              canopyFade: false,
              castShadow: true,
            })
            ctx.addObstacle(ax, az, 0.9)
          }
        } else if (w6 > 0.35) {
          // Frostpeak: white-tinted ice shelves + alpine pines on bank slopes
          ctx.instancer.add({
            key: rockKeys[Math.floor(noise.srand() * rockKeys.length)],
            x: ax,
            y: ay - 0.3,
            z: az,
            rotY: noise.srand() * Math.PI * 2,
            scale: noise.srange(1.6, 3.0),
            colorHex: 0xe8f1f8,
            sway: false,
            canopyFade: false,
            castShadow: true,
          })
          if (noise.srand() < 0.5 && ay > 0.4) {
            ctx.instancer.add({
              key: 'tree_pine',
              x: ax + noise.srange(-2, 2),
              y: getTerrainHeight(ax + noise.srange(-2, 2), az + noise.srange(-2, 2)) - 0.06,
              z: az + noise.srange(-2, 2),
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(3.6, 5.4),
              colorHex: 0xd8effa,
              sway: true,
              canopyFade: true,
              castShadow: false,
            })
          }
        } else if (w8 > 0.35) {
          // Obsidian Frontier: dark charred snags + jagged obsidian rocks
          if (noise.srand() < 0.5) {
            ctx.instancer.add({
              key: 'rock_tall2',
              x: ax,
              y: ay - 0.4,
              z: az,
              rotY: noise.srand() * Math.PI * 2,
              rotZ: noise.srange(-0.22, 0.22),
              scale: noise.srange(1.4, 2.6),
              colorHex: 0x241f38,
              sway: false,
              canopyFade: false,
              castShadow: true,
            })
          } else {
            ctx.instancer.add({
              key: 'tree_simple',
              x: ax,
              y: ay - 0.06,
              z: az,
              rotY: noise.srand() * Math.PI * 2,
              scale: noise.srange(3.4, 4.8),
              colorHex: 0x3a3350,
              sway: true,
              canopyFade: true,
              castShadow: false,
            })
          }
        }
      }
    }
  }

  // --- Instanced reeds (one draw call, GLSL wind sway + distance fade) ---
  if (reeds.length > 0) {
    const geo = createReedGeometry()
    const mat = patchMaterialForInstancing(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        side: THREE.DoubleSide,
      }),
      instancer.uniforms,
      { sway: true, canopyFade: false },
    )
    const inst = new THREE.InstancedMesh(geo, mat, reeds.length)
    inst.castShadow = false
    inst.receiveShadow = false
    inst.frustumCulled = false
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    reeds.forEach((r, i) => {
      dummy.position.set(r.x, r.y, r.z)
      dummy.rotation.set(0, r.r, 0)
      dummy.scale.setScalar(r.s)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
      col.setHex(0xffffff).multiplyScalar(r.c)
      inst.setColorAt(i, col)
    })
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    inst.computeBoundingSphere()
    inst.frustumCulled = true
    ctx.scene.add(inst)
  }

  // --- Instanced lily pads (Whispering Ruins slow bends) ---
  if (pads.length > 0) {
    const geo = new THREE.CircleGeometry(0.55, 8)
    geo.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.75,
      side: THREE.DoubleSide,
    })
    const inst = new THREE.InstancedMesh(geo, mat, pads.length)
    inst.castShadow = false
    inst.receiveShadow = true
    inst.frustumCulled = false
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    pads.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(0, p.r, 0)
      dummy.scale.setScalar(p.s)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
      col.setHex(0x3e7d4f).multiplyScalar(p.c)
      inst.setColorAt(i, col)
    })
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    inst.computeBoundingSphere()
    inst.frustumCulled = true
    ctx.scene.add(inst)
  }
}

// =========================================================================
// Bridges — 3 distinct biome-matched arched crossings
// =========================================================================

/** Small flickering GLSL flame cone for bridge braziers. */
function createBridgeFlameMaterial(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float fhash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float fnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(fhash(i), fhash(i + vec2(1.0, 0.0)), f.x),
          mix(fhash(i + vec2(0.0, 1.0)), fhash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      void main() {
        vec2 p = vec2(vUv.x * 3.0, vUv.y * 2.4 - uTime * 1.5);
        float n = fnoise(p) * 0.62 + fnoise(p * 2.31 + 7.7) * 0.38;
        float body = smoothstep(0.02, 0.3, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y));
        float flick = 0.62 + 0.38 * sin(uTime * 9.0 + vUv.y * 11.0);
        vec3 col = mix(vec3(1.0, 0.82, 0.25), vec3(1.0, 0.32, 0.04), vUv.y);
        col = mix(col, vec3(0.85, 0.12, 0.02), smoothstep(0.68, 1.0, vUv.y));
        float a = body * smoothstep(0.18, 0.72, n + 0.3 * flick);
        gl_FragColor = vec4(col * 1.7, a * 0.92);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

/** Stone brazier + animated flame for the central stone bridge. */
function buildBridgeBrazier(
  ctx: WorldBuilderContext,
  g: THREE.Group,
  x: number,
  y: number,
  z: number,
): void {
  const bowl = ctx.cloneAsset('campfire', 1.35)
  if (bowl) {
    bowl.position.set(x, y, z)
    g.add(bowl)
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 1.5, 8),
    createBridgeFlameMaterial(ctx.instancer.uniforms.uTime),
  )
  flame.position.set(x, y + 1.15, z)
  g.add(flame)
  const coals = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5a14 }),
  )
  coals.scale.y = 0.35
  coals.position.set(x, y + 0.55, z)
  g.add(coals)
  ctx.animatedProps.push({ mesh: coals, kind: 'flame', phase: x * 0.7 + z * 0.3 })
}

export function buildBridgeMesh(
  b: BridgeSpec,
  index: number,
  ctx: WorldBuilderContext,
): THREE.Group {
  const g = new THREE.Group()
  const { textures, noise, cloneAsset } = ctx
  const L = BRIDGE_L
  const W = BRIDGE_W

  const archY = (t: number) => 0.16 + 0.3 * (1 - 4 * t * t)
  const tilt = (t: number) => -Math.atan((-2.4 * t) / L)
  const deckTop = (t: number) => archY(t) + 0.1

  const style = index === 0 ? 'iron' : index === 1 ? 'stone' : 'timber'

  const mats =
    style === 'timber'
      ? {
          deck: new THREE.MeshStandardMaterial({ color: 0x7a5335, roughness: 0.85 }),
          rail: new THREE.MeshStandardMaterial({ color: 0x5d3d24, roughness: 0.9 }),
          stone: new THREE.MeshStandardMaterial({
            map: textures.stone,
            color: 0xa8b0b8,
            roughness: 0.9,
          }),
          dirt: new THREE.MeshStandardMaterial({ color: 0x8f7350, roughness: 1 }),
        }
      : style === 'stone'
        ? {
            deck: new THREE.MeshStandardMaterial({
              map: textures.stone,
              color: 0x9aa3ad,
              roughness: 0.88,
            }),
            rail: new THREE.MeshStandardMaterial({
              map: textures.stone,
              color: 0x8b95a1,
              roughness: 0.9,
            }),
            stone: new THREE.MeshStandardMaterial({
              map: textures.stone,
              color: 0x9aa3ad,
              roughness: 0.88,
            }),
            dirt: new THREE.MeshStandardMaterial({ color: 0x8f7350, roughness: 1 }),
          }
        : {
            deck: new THREE.MeshStandardMaterial({
              map: textures.stone,
              color: 0x4a4258,
              roughness: 0.82,
              metalness: 0.15,
            }),
            rail: new THREE.MeshStandardMaterial({
              map: textures.stone,
              color: 0x35304a,
              roughness: 0.6,
              metalness: 0.35,
            }),
            stone: new THREE.MeshStandardMaterial({
              map: textures.stone,
              color: 0x4a4258,
              roughness: 0.85,
            }),
            dirt: new THREE.MeshStandardMaterial({ color: 0x6e5a48, roughness: 1 }),
          }

  const box = (
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry = 0,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, 0)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }

  // --- Deck ---
  if (style === 'timber') {
    // Warm multi-plank deck with visible plank gaps
    const n = 15
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5
      box(
        W * noise.srange(0.95, 1.02),
        0.13,
        (L / n) * 0.74,
        mats.deck,
        noise.srange(-0.06, 0.06),
        archY(t) + 0.02,
        t * L,
        tilt(t),
        noise.srange(-0.04, 0.04),
      )
    }
    // Under-deck stringers following the arch
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const t = (k + 0.5) / 5 - 0.5
        box(0.26, 0.24, (L / 5) * 0.98, mats.rail, sx * W * 0.32, archY(t) - 0.14, t * L, tilt(t))
      }
    }
    // Side posts + top rail + diagonal railing beams
    const seg = 6
    for (const side of [-1, 1]) {
      const x = side * (W / 2 + 0.05)
      for (let i = 0; i <= seg; i++) {
        const t = i / seg - 0.5
        box(0.16, 1.05, 0.16, mats.rail, x, deckTop(t) + 0.45, t * L, tilt(t), noise.srange(-0.15, 0.15))
      }
      for (let i = 0; i < seg; i++) {
        const t = (i + 0.5) / seg - 0.5
        box(0.1, 0.1, (L / seg) * 1.02, mats.rail, x, deckTop(t) + 0.95, t * L, tilt(t))
        // diagonal brace between posts
        const t0 = i / seg - 0.5
        const t1 = (i + 1) / seg - 0.5
        const z0 = t0 * L
        const z1 = t1 * L
        const y0 = deckTop(t0) + 0.15
        const y1 = deckTop(t1) + 0.85
        const len = Math.hypot(z1 - z0, y1 - y0)
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.09, len, 0.09), mats.rail)
        brace.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2)
        brace.rotation.x = Math.atan2(y1 - y0, z1 - z0)
        brace.castShadow = true
        g.add(brace)
      }
    }
    // Heavy stone masonry abutments embedded into both banks
    for (const end of [-1, 1]) {
      box(W + 2.6, 1.8, 2.8, mats.stone, 0, 0.32, end * (L / 2 - 0.3), tilt(end * 0.5))
      box(W + 1.4, 0.5, 3.4, mats.stone, 0, 1.25, end * (L / 2 - 0.3), tilt(end * 0.5))
    }
    // Warm glowing lantern posts on each bridge end (2 per end)
    for (const end of [-1, 1]) {
      for (const side of [-1, 1]) {
        const lan = cloneAsset('lantern', 1.5)
        if (lan) {
          lan.position.set(side * (W / 2 + 0.6), deckTop(end * 0.46) + 0.15, end * (L / 2 - 1.0))
          g.add(lan)
        }
      }
    }
    // Dirt road approaches blending onto the deck
    for (const end of [-1, 1]) {
      box(W + 2.0, 0.16, 5.4, mats.dirt, 0, 0.1, end * (L / 2 + 2.6), 0)
      box(W + 1.2, 0.1, 2.2, mats.dirt, 0, 0.16, end * (L / 2 - 0.2), tilt(end * 0.5))
    }
  } else if (style === 'stone') {
    // Central arched stone bridge: multi-segment weathered cobblestone deck
    const n = 9
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5
      box(
        W * noise.srange(0.97, 1.03),
        0.34,
        (L / n) * 0.96,
        mats.deck,
        noise.srange(-0.05, 0.05),
        archY(t) + 0.08,
        t * L,
        tilt(t),
        noise.srange(-0.03, 0.03),
      )
    }
    // Castle wall-half parapets following the arch on both sides
    const seg = 6
    for (const side of [-1, 1]) {
      const x = side * (W / 2 + 0.1)
      for (let i = 0; i < seg; i++) {
        const t = (i + 0.5) / seg - 0.5
        box(0.42, 0.62, (L / seg) * 1.02, mats.rail, x, deckTop(t) + 0.3, t * L, tilt(t))
        box(0.5, 0.12, (L / seg) * 1.02, mats.stone, x, deckTop(t) + 0.68, t * L, tilt(t))
      }
    }
    // Corner bollards (castle wall pillars)
    for (const end of [-1, 1]) {
      for (const side of [-1, 1]) {
        const pil = cloneAsset('cwall_pillar', 1.15)
        if (pil) {
          pil.position.set(side * (W / 2 - 0.15), deckTop(end * 0.44), end * (L / 2 - 0.8))
          pil.rotation.y = side * end * 0.4
          g.add(pil)
        }
      }
    }
    // Twin flaming braziers marking the crossing ends
    for (const end of [-1, 1]) {
      for (const side of [-1, 1]) {
        buildBridgeBrazier(ctx, g, side * (W / 2 + 0.9), 0.12, end * (L / 2 + 0.4))
      }
    }
    // Stone abutments + dirt approaches
    for (const end of [-1, 1]) {
      box(W + 2.8, 1.9, 2.6, mats.stone, 0, 0.34, end * (L / 2 - 0.3), tilt(end * 0.5))
      box(W + 1.6, 0.45, 3.2, mats.stone, 0, 1.32, end * (L / 2 - 0.3), tilt(end * 0.5))
      box(W + 2.0, 0.16, 5.4, mats.dirt, 0, 0.1, end * (L / 2 + 2.6), 0)
    }
  } else {
    // West Cursed Iron-Stone Bridge: dark obsidian arch + iron gate frame
    const n = 9
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5
      box(
        W * noise.srange(0.96, 1.02),
        0.3,
        (L / n) * 0.95,
        mats.deck,
        noise.srange(-0.05, 0.05),
        archY(t) + 0.06,
        t * L,
        tilt(t),
        noise.srange(-0.03, 0.03),
      )
    }
    // Iron-stone railings (castle narrow walls) along both edges
    const seg = 6
    for (const side of [-1, 1]) {
      const x = side * (W / 2 + 0.08)
      for (let i = 0; i < seg; i++) {
        const t = (i + 0.5) / seg - 0.5
        const wall = cloneAsset('cwall_narrow', 0.85)
        if (wall) {
          wall.position.set(x, deckTop(t) - 0.05, t * L)
          wall.rotation.set(tilt(t), 0, 0)
          g.add(wall)
        } else {
          box(0.34, 0.6, (L / seg) * 1.02, mats.rail, x, deckTop(t) + 0.28, t * L, tilt(t))
        }
      }
    }
    // Iron archway frame spanning the deck center (signals Extraction Zone)
    const gate = cloneAsset('cmetal_gate', 1.5)
    if (gate) {
      gate.position.set(0, archY(0) + 0.15, 0)
      gate.rotation.y = Math.PI / 2
      g.add(gate)
    }
    // Eerie violet-glowing lantern posts at both ends
    for (const end of [-1, 1]) {
      for (const side of [-1, 1]) {
        const lan = cloneAsset('lantern', 1.45)
        if (lan) {
          lan.position.set(side * (W / 2 + 0.55), deckTop(end * 0.46) + 0.1, end * (L / 2 - 0.9))
          g.add(lan)
        }
        const glow = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 8, 6),
          new THREE.MeshBasicMaterial({ color: 0x8b5cf6 }),
        )
        glow.position.set(side * (W / 2 + 0.55), deckTop(end * 0.46) + 2.1, end * (L / 2 - 0.9))
        g.add(glow)
      }
    }
    // Obsidian abutments + dirt approaches
    for (const end of [-1, 1]) {
      box(W + 2.8, 1.9, 2.6, mats.stone, 0, 0.34, end * (L / 2 - 0.3), tilt(end * 0.5))
      box(W + 2.0, 0.16, 5.4, mats.dirt, 0, 0.1, end * (L / 2 + 2.6), 0)
    }
  }

  g.position.set(b.x, 0, b.z)
  g.rotation.y = b.rot
  return g
}
