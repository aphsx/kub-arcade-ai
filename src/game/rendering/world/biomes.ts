import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PropAssetKey, TownV2AssetKey } from '@/game/assets/assetManifest'
import { createSoftGlowTexture, type ProceduralTextures } from '@/game/assets/textures'
import { BRIDGES, SIGNPOSTS, VISTAS, type VistaSpec } from '@/game/data/zones'
import { getCoastDistance } from '@/game/world/worldMap'
import type {
  AnimatedProp,
  ModalId,
  ResourceKind,
  RiverPoint,
  WorldObstacle,
} from '@/game/types'
import {
  CALDERA_CENTER,
  CALDERA_LAVA_BASINS,
  CALDERA_LAVA_Y,
  getTerrainHeight,
  HOLLOW_KEEP_CENTER,
} from '@/game/world/Heightmap'
import {
  TEMPLE,
  TEMPLE_BRIDGES,
  TEMPLE_LANDMARKS,
  templeBridgeFrame,
  WHISPERING_TEMPLE,
} from '@/game/world/ruins/whisperingRuinsBlueprint'
import type { ChunkManager } from '@/game/world/ChunkManager'
import type { SeededNoise } from './noise'
import type { PropInstancer } from './PropInstancer'
import {
  buildBridgeMesh,
  buildRiverRibbonGeometry,
  buildWaterGeometry,
  dressRiverbanks,
} from './river'
import { buildSunhavenCitadelV2, buildSunhavenFloorMesh } from './sunhavenCitadel'
import {
  buildChunkedTerrainSplatMeshes,
  createLavaMaterial,
  type CachedTerrainSplats,
} from './TerrainShader'
import { computeForestDensity } from './wilds'

export const TREE_KEYS: PropAssetKey[] = [
  'tree_oak',
  'tree_detailed',
  'tree_tall',
  'tree_pine',
  'tree_pine_round',
  'tree_fat',
  'tree_simple',
  'tree_plateau',
  'tree_small',
]

export const TREE_FALL_KEYS: PropAssetKey[] = ['tree_oak_fall', 'tree_detailed_fall']

export const DESIGN = {
  town: { cx: 0, cz: 40, halfW: 15, halfD: 14 },
  civicDist: 9.2,
  houseScale: 3.3,
  stallScale: 2.35,
  forgeScale: 3.05,
  fountainScale: 2.35,
  treeRoad: 5.6,
  treeGrove: 6.2,
} as const

export interface WorldBuilderContext {
  scene: THREE.Scene
  textures: ProceduralTextures
  waterMat: THREE.MeshPhongMaterial
  riverWaterMat: THREE.ShaderMaterial
  trunkMat: THREE.MeshStandardMaterial
  river: RiverPoint[]
  noise: SeededNoise
  instancer: PropInstancer
  chunkManager?: ChunkManager
  fogTexture?: THREE.DataTexture
  worldObstacles: WorldObstacle[]
  animatedProps: AnimatedProp[]
  cloneAsset: (key: PropAssetKey, scale?: number) => THREE.Object3D | null
  /** Optional resilient CC0 Town v2 loader backed by AssetLibrary.loadModelWithFallback. */
  loadTownModel?: (key: TownV2AssetKey, tintHex?: number) => THREE.Object3D | null
  addObstacle: (x: number, z: number, r: number) => void
  registerWorldLabel: (opts: {
    kind: 'landmark' | 'interact'
    title: string
    action?: string
    hotkey?: string
    pos: THREE.Vector3
    /** XZ anchor for proximity/activate checks (defaults to `pos`). */
    interactPos?: THREE.Vector3 | null
    radius?: number
    softRadius?: number
    onInteract?: (() => void) | null
    hitRoot?: THREE.Object3D | null
    clickRadius?: number
  }) => void
  /** Engine hooks for landmark interactables that are not simple modals. */
  onRiftInteract?: () => void
  /** Optional helper to attach non-Sunhaven PointLights into chunk buckets. */
  addChunkObject?: (obj: THREE.Object3D, x: number, z: number) => void
  spawnResourceNode: (kind: ResourceKind, x: number, z: number, isEvent?: boolean) => void
  spawnTreasureChest: (x: number, z: number, goldAmount: number, isEvent?: boolean) => void
  openModal: (modal: ModalId) => void
  trySummonBoss: () => void
  /** First visit to a lookout (reveal + one-time XP). */
  onVista?: (id: string) => void
}

export function plantBush(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  scale = 1.7,
  variant = 0,
  colorHex?: number,
): THREE.Object3D | null {
  ctx.instancer.add({
    key: variant % 2 === 0 ? 'bush' : 'bush_sm',
    x,
    y: getTerrainHeight(x, z) - 0.14,
    z,
    rotY: variant * 0.8,
    scale,
    colorHex,
    sway: true,
    canopyFade: false,
    castShadow: false,
  })
  return null
}

export function plantRock(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  scale = 3.5,
  variant = 0,
  rotY = 0,
  colorHex?: number,
): THREE.Object3D | null {
  const keys: PropAssetKey[] = [
    'rock_a',
    'rock_b',
    'rock_c',
    'rock_tall',
    'rock_tall2',
    'rock_tall3',
  ]
  ctx.instancer.add({
    key: keys[((variant % keys.length) + keys.length) % keys.length],
    x,
    y: getTerrainHeight(x, z) - Math.min(0.8, scale * 0.14),
    z,
    rotY,
    scale,
    colorHex,
    sway: false,
    canopyFade: false,
    castShadow: true,
  })
  ctx.addObstacle(x, z, Math.min(3.4, scale * 0.42))
  return null
}

export function buildStylizedTree(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  scale = 1,
  autumn = false,
  variant = 0,
): THREE.Object3D {
  const finalScale = scale * ctx.noise.srange(0.82, 1.18)
  const rotY = ctx.noise.srand() * Math.PI * 2
  const keys = autumn ? TREE_FALL_KEYS : TREE_KEYS
  const key = keys[((variant % keys.length) + keys.length) % keys.length]
  const modelScale = DESIGN.treeRoad * finalScale * (autumn ? 1.05 : 1)
  const m = ctx.cloneAsset(key, modelScale)
  if (m) {
    m.position.set(x, 0, z)
    m.rotation.y = rotY
    ctx.scene.add(m)
    ctx.animatedProps.push({ mesh: m, kind: 'sway', phase: ctx.noise.srand() * 6.28 })
    ctx.addObstacle(x, z, 0.7 * finalScale)
    return m
  }
  const g = new THREE.Group()
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22 * finalScale, 0.38 * finalScale, 2.0 * finalScale, 7),
    ctx.trunkMat,
  )
  trunk.position.y = 1.0 * finalScale
  g.add(trunk)
  const canopy = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.15 * finalScale, 1),
    new THREE.MeshStandardMaterial({
      color: autumn ? 0xd98a2b : 0x2f7d32,
      flatShading: true,
    }),
  )
  canopy.position.y = 2.3 * finalScale
  g.add(canopy)
  g.position.set(x, 0, z)
  ctx.scene.add(g)
  ctx.addObstacle(x, z, 0.7 * finalScale)
  return g
}

function placeTownPiece(
  ctx: WorldBuilderContext,
  parent: THREE.Object3D,
  key: PropAssetKey,
  x: number,
  y: number,
  z: number,
  rotY: number,
  scale: number,
): THREE.Object3D | null {
  const m = ctx.cloneAsset(key, scale)
  if (!m) return null
  m.position.set(x, y, z)
  m.rotation.y = rotY
  parent.add(m)
  return m
}

/** Clones materials under `root` and tints them toward `hex` (keeps texture detail). */
function tintObjectHex(root: THREE.Object3D, hex: number): void {
  const tint = new THREE.Color(hex)
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || !m.material) return
    const cloneOne = (mat: THREE.Material): THREE.Material => {
      const c = mat.clone() as THREE.MeshStandardMaterial
      if (c.color) c.color.multiply(tint)
      return c
    }
    m.material = Array.isArray(m.material)
      ? m.material.map(cloneOne)
      : cloneOne(m.material)
  })
}

function buildTudorHouse(
  ctx: WorldBuilderContext,
  x: number,
  z: number,
  rotY = 0,
  wood = false,
  scale: number = DESIGN.houseScale,
  opts?: { roofTone?: number | null; plinth?: boolean },
): THREE.Group {
  const g = new THREE.Group()
  const s = scale
  const wallK: PropAssetKey = wood ? 'wall_wood' : 'wall'
  const doorK: PropAssetKey = wood ? 'wall_wood_door' : 'wall_door'
  const winK: PropAssetKey = wood ? 'wall_wood_win' : 'wall_win'
  const roofMesh = placeTownPiece(ctx, g, 'roof', 0, s, 0, -Math.PI / 2, s)
  const placed = [
    placeTownPiece(ctx, g, doorK, 0, 0, 0, -Math.PI / 2, s),
    placeTownPiece(ctx, g, winK, 0, 0, 0, Math.PI / 2, s),
    placeTownPiece(ctx, g, wallK, 0, 0, 0, Math.PI, s),
    placeTownPiece(ctx, g, wallK, 0, 0, 0, 0, s),
    placeTownPiece(ctx, g, 'chimney', s * 0.28, s * 1.05, s * 0.05, 0, s),
  ]
  // Muted medieval roof tone (terracotta / slate / blue / cedar palette)
  const tone = opts?.roofTone
  if (roofMesh && tone != null) tintObjectHex(roofMesh, tone)
  // Low stone foundation skirt so the house sits grounded on the paving
  if (opts?.plinth !== false) {
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(s * 1.52, 0.62, s * 1.3),
      new THREE.MeshStandardMaterial({ map: ctx.textures.stone, color: 0x9a917f, roughness: 0.96 }),
    )
    plinth.position.y = 0.31
    plinth.receiveShadow = true
    plinth.castShadow = false
    g.add(plinth)
  }
  if (!placed.some(Boolean)) {
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 2.6, 3.6),
      new THREE.MeshStandardMaterial({ map: ctx.textures.tudorWall, roughness: 0.85 }),
    )
    walls.position.y = 1.9
    g.add(walls)
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 2.2, 4),
      new THREE.MeshStandardMaterial({ color: 0xa8432a, flatShading: true }),
    )
    roof.position.y = 4.2
    roof.rotation.y = Math.PI / 4
    g.add(roof)
  }
  g.position.set(x, 0, z)
  g.rotation.y = rotY
  ctx.scene.add(g)
  ctx.addObstacle(x, z, 2.2)
  return g
}

/**
 * Builds the zero-GLB terrain base (chunked splatmap meshes, Sunhaven stone floor,
 * ocean, and river) so the live 3D world can render on frame 1 while GLBs download.
 */
export function buildTerrainBase(
  ctx: WorldBuilderContext,
  preloadedSplats?: CachedTerrainSplats | null,
): void {
  buildChunkedTerrainSplatMeshes(
    ctx.scene,
    ctx.textures,
    ctx.noise,
    ctx.river,
    (x, z, pre) => computeForestDensity(ctx.noise, ctx.river, x, z, [], pre),
    ctx.chunkManager,
    ctx.instancer.uniforms.uTime,
    preloadedSplats,
    ctx.fogTexture,
  )

  // Exact 7-sided stone-paved Sunhaven Citadel interior (NO interior grass)
  ctx.scene.add(buildSunhavenFloorMesh(ctx))

  // Surrounding sea + Great River channel — one world-wide depth-aware stylized GLSL water
  // sheet (baked real shoreline depth -> soft wet-sand feathering, contour-hugging surf foam, crisp FBM caustics)
  const OCEAN_Y = -0.35
  const oceanGeo = new THREE.PlaneGeometry(1600, 1600, 256, 256)
  oceanGeo.rotateX(-Math.PI / 2)
  const oPos = oceanGeo.attributes.position
  const oDepth = new Float32Array(oPos.count)
  for (let i = 0; i < oPos.count; i++) {
    const wx = oPos.getX(i)
    const wz = oPos.getZ(i)
    const cd = getCoastDistance(wx, wz)
    // Far inland / far offshore the depth is analytic; only the shelf needs real heights.
    if (cd > 14) oDepth[i] = -6
    else if (cd < -90) oDepth[i] = 3.4
    else oDepth[i] = OCEAN_Y - getTerrainHeight(wx, wz)
  }
  oceanGeo.setAttribute('aDepth', new THREE.BufferAttribute(oDepth, 1))

  const oceanMat = new THREE.ShaderMaterial({
    uniforms: { uTime: ctx.instancer.uniforms.uTime },
    vertexShader: /* glsl */ `
      attribute float aDepth;
      varying vec3 vWorld;
      varying float vDepth;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vDepth = aDepth;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      varying float vDepth;

      float oHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float oNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(oHash(i), oHash(i + vec2(1.0, 0.0)), f.x),
          mix(oHash(i + vec2(0.0, 1.0)), oHash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float oFbm(vec2 p) {
        float v = 0.0;
        v += oNoise(p) * 0.55;
        v += oNoise(p * 2.13 + vec2(17.3, 9.2)) * 0.30;
        v += oNoise(p * 4.41 + vec2(-11.4, 23.7)) * 0.15;
        return v;
      }

      void main() {
        // Gentle noise-perturbed shoreline so water laps organically over sand
        vec2 p = vWorld.xz;
        float shoreWobble = (oNoise(p * 0.22 + vec2(uTime * 0.12, -uTime * 0.08)) - 0.5) * 0.16;
        float d = vDepth + shoreWobble;
        if (d < -0.08) discard;

        float shallowT = smoothstep(0.0, 1.25, d);
        float deepT = smoothstep(0.85, 4.2, d);

        vec3 shoreTint = vec3(0.32, 0.80, 0.78);
        vec3 shallowCol = vec3(0.14, 0.62, 0.72);
        vec3 midCol = vec3(0.07, 0.40, 0.62);
        vec3 deepCol = vec3(0.03, 0.19, 0.38);

        vec3 col = mix(shoreTint, shallowCol, shallowT);
        col = mix(col, midCol, smoothstep(0.0, 0.55, deepT));
        col = mix(col, deepCol, smoothstep(0.42, 1.0, deepT));

        // Fine multi-octave water ripples & subtle caustic shimmer (no giant blurry blobs)
        float n1 = oFbm(p * 0.28 + vec2(uTime * 0.16, -uTime * 0.11));
        float n2 = oFbm(p * 0.54 + vec2(-uTime * 0.14, uTime * 0.19));
        float caustic = smoothstep(0.56, 0.78, n1 * 0.55 + n2 * 0.45);
        col += vec3(0.24, 0.48, 0.52) * caustic * mix(0.32, 0.14, deepT);

        // Crisp sun-glint micro-sparkles on wave crests
        float glint = smoothstep(0.76, 0.90, n2) * smoothstep(0.55, 0.80, n1);
        col += vec3(0.75, 0.94, 1.0) * glint * 0.38;

        // Animated contour-hugging shoreline surf foam bands
        float foamNoise = oFbm(p * 0.45 - vec2(0.0, uTime * 0.22));
        float edgeFoam = (1.0 - smoothstep(0.0, 0.26, d)) * smoothstep(0.30, 0.62, foamNoise + 0.25);
        float waveBand = sin(d * 8.5 - uTime * 2.1 + foamNoise * 3.8) * 0.5 + 0.5;
        float surfLine = smoothstep(0.78, 0.96, waveBand) * (1.0 - smoothstep(0.18, 1.35, d)) * smoothstep(0.35, 0.68, foamNoise);
        float totalFoam = clamp(edgeFoam * 0.85 + surfLine * 0.65, 0.0, 0.92);
        col = mix(col, vec3(0.92, 0.98, 1.0), totalFoam);

        // Soft feathered alpha at very edge -> rich translucent water offshore
        float alpha = smoothstep(-0.04, 0.22, d) * mix(0.68, 0.94, deepT);
        alpha = max(alpha, totalFoam * 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
  })
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat)
  oceanMesh.position.set(0, OCEAN_Y, 0)
  oceanMesh.renderOrder = 2
  ctx.scene.add(oceanMesh)

  if (ctx.river.length > 1) {
    const riverMesh = new THREE.Mesh(buildRiverRibbonGeometry(ctx.river), ctx.riverWaterMat)
    riverMesh.position.y = -0.32
    riverMesh.receiveShadow = true
    ctx.scene.add(riverMesh)
  }
}

/**
 * Builds GLB-dependent terrain props (bridges + riverbank dressing) after preloadAll.
 */
export function buildTerrainProps(ctx: WorldBuilderContext): void {
  BRIDGES.forEach((b, idx) => {
    const bm = buildBridgeMesh(b, idx, ctx)
    bm.position.y = 0.04
    if (b.broken) {
      // Collapsed span: keep the two abutment ends, drop the middle third, and
      // scatter fallen masonry in the gap (painting: "broken bridge, opens from the north").
      const keep = b.len * 0.5 - 9
      bm.children = bm.children.filter((c) => Math.abs(c.position.z) > keep)
      const rubble = new THREE.MeshStandardMaterial({ color: 0x8a8f96, flatShading: true, roughness: 0.95 })
      for (let k = 0; k < 9; k++) {
        const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7 + ((k * 37) % 10) * 0.12, 0), rubble)
        r.position.set(((k * 53) % 9) * 0.5 - 2, -0.2 + ((k * 17) % 5) * 0.05, ((k * 29) % 19) - 9)
        r.rotation.set(k, k * 1.7, k * 0.6)
        bm.add(r)
      }
    }
    ctx.scene.add(bm)
    // West Cursed Bridge archway into Zone 5 Obsidian Frontier
    if (idx === 0) {
      const gate = ctx.cloneAsset('cgate', 2.4)
      if (gate) {
        gate.position.set(b.x, 0.1, b.z - 5.2)
        gate.rotation.y = b.rot
        ctx.scene.add(gate)
      }
      for (const side of [-2.8, 2.8]) {
        const lan = ctx.cloneAsset('lantern', 1.7)
        if (lan) {
          lan.position.set(b.x + side, 0.1, b.z - 4.8)
          ctx.scene.add(lan)
        }
      }
    }
  })

  // Ecological riverbank dressing: reeds, half-submerged boulders, biome accents
  dressRiverbanks(ctx)
}

export function buildTerrain(ctx: WorldBuilderContext): void {
  buildTerrainBase(ctx)
  buildTerrainProps(ctx)
}

export function buildSunhavenCitadel(rawCtx: WorldBuilderContext): void {
  buildSunhavenCitadelV2(rawCtx)
}

/** Small authored pond with shore dressing (same language as wilds pools). */
function placeCampPond(ctx: WorldBuilderContext, x: number, z: number, r = 2.4): void {
  const rings = [0, 0.35, 0.55, 0.72, 0.86, 0.95, 1]
  const sx = 1.15
  const ax = r * sx
  const az = r / sx
  const pool = new THREE.Mesh(
    buildWaterGeometry(28, rings.length, (i, j) => {
      const a = (i / 27) * Math.PI * 2
      const f = rings[j] * (1 + 0.08 * Math.sin(a * 3 + 0.4))
      return [x + Math.cos(a) * ax * f, z + Math.sin(a) * az * f, 1 - rings[j], x / 6, z / 6]
    }),
    ctx.waterMat,
  )
  pool.position.y = getTerrainHeight(x, z) + 0.08
  pool.receiveShadow = true
  ctx.scene.add(pool)
  ctx.animatedProps.push({ mesh: pool, kind: 'water' })
  ctx.addObstacle(x, z, Math.max(ax, az) * 0.85)

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.35
    const bx = x + Math.cos(a) * (r + 0.85)
    const bz = z + Math.sin(a) * (r * 0.9 + 0.7)
    plantBush(ctx, bx, bz, 1.15 + (i % 3) * 0.15, i)
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 1.1
    plantRock(ctx, x + Math.cos(a) * (r + 0.55), z + Math.sin(a) * (r + 0.4), 1.1 + i * 0.2, i, a)
  }
}

function buildGoblinCamp(
  ctx: WorldBuilderContext,
  cx: number,
  cz: number,
  opts: { rot: number; largeTent: boolean; phase: number },
): void {
  const back = opts.rot
  const fx = Math.sin(back)
  const fz = Math.cos(back)
  const rx = Math.cos(back)
  const rz = -Math.sin(back)
  const baseY = getTerrainHeight(cx, cz)

  // Main Tent behind fire (hero-proportioned scale 4.2-4.8 instead of dollhouse 2.5)
  const tx = cx + fx * 5.2
  const tz = cz + fz * 5.2
  const tent = ctx.cloneAsset(opts.largeTent ? 'tent' : 'tent_sm', opts.largeTent ? 4.8 : 4.2)
  if (tent) {
    tent.position.set(tx, getTerrainHeight(tx, tz) - 0.08, tz)
    tent.rotation.y = back + Math.PI
    ctx.scene.add(tent)
  }
  ctx.addObstacle(tx, tz, 2.8)

  // Secondary flank tent for large camps
  if (opts.largeTent) {
    const t2x = cx - rx * 5.6 + fx * 2.2
    const t2z = cz - rz * 5.6 + fz * 2.2
    const tent2 = ctx.cloneAsset('tent_sm', 3.8)
    if (tent2) {
      tent2.position.set(t2x, getTerrainHeight(t2x, t2z) - 0.08, t2z)
      tent2.rotation.y = back + Math.PI * 0.72
      ctx.scene.add(tent2)
      ctx.addObstacle(t2x, t2z, 2.3)
    }
  }

  // Campfire center (scaled up)
  const fire = ctx.cloneAsset('campfire', 3.2)
  if (fire) {
    fire.position.set(cx, baseY, cz)
    ctx.scene.add(fire)
    ctx.animatedProps.push({ mesh: fire, kind: 'flame', phase: opts.phase })
  }

  // Seat logs in a tidy front arc (3 logs so they never look like a wall)
  for (let i = -1; i <= 1; i++) {
    const ang = back + Math.PI + i * 0.55
    const lx = cx + Math.sin(ang) * 4.0
    const lz = cz + Math.cos(ang) * 4.0
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 2.0, 6), ctx.trunkMat)
    log.rotation.z = Math.PI / 2
    log.rotation.y = ang
    log.position.set(lx, getTerrainHeight(lx, lz) + 0.24, lz)
    ctx.scene.add(log)
  }
  ctx.addObstacle(cx, cz, 1.3)

  // Supply cart + KayKit banner + torch on flanks (clear of front seat logs)
  const cartX = cx + rx * 5.6 - fx * 0.4
  const cartZ = cz + rz * 5.6 - fz * 0.4
  const cart = ctx.cloneAsset('cart', 2.85)
  if (cart) {
    cart.position.set(cartX, getTerrainHeight(cartX, cartZ), cartZ)
    cart.rotation.y = back + 0.55
    ctx.scene.add(cart)
    ctx.addObstacle(cartX, cartZ, 1.8)
  }
  const flagX = cx + rx * 3.8 + fx * 4.8
  const flagZ = cz + rz * 3.8 + fz * 4.8
  const flag = ctx.loadTownModel?.('kk_banner_shield_red') ?? ctx.cloneAsset('banner', 2.4)
  if (flag) {
    flag.scale.setScalar(1.35)
    flag.position.set(flagX, getTerrainHeight(flagX, flagZ) + 1.15, flagZ)
    flag.rotation.y = back + Math.PI
    ctx.scene.add(flag)
  }
  const lanX = cx - rx * 3.8 + fx * 1.4
  const lanZ = cz - rz * 3.8 + fz * 1.4
  const lantern = ctx.loadTownModel?.('kk_torch_lit') ?? ctx.cloneAsset('lantern', 2.5)
  if (lantern) {
    lantern.scale.setScalar(1.35)
    lantern.position.set(lanX, getTerrainHeight(lanX, lanZ), lanZ)
    ctx.scene.add(lantern)
  }

  // KayKit Dungeon Pack barrels & stacked crates tucked beside tent & cart (zero log overlap)
  const crateX = cx - rx * 4.4 + fx * 3.9
  const crateZ = cz - rz * 4.4 + fz * 3.9
  const campCrates = ctx.loadTownModel?.('kk_crates_stacked')
  if (campCrates) {
    campCrates.scale.setScalar(1.05)
    campCrates.position.set(crateX, getTerrainHeight(crateX, crateZ), crateZ)
    campCrates.rotation.y = back + 0.45
    ctx.scene.add(campCrates)
    ctx.addObstacle(crateX, crateZ, 1.15)
  }
  const barrelX = cx + rx * 5.6 + fx * 2.4
  const barrelZ = cz + rz * 5.6 + fz * 2.4
  const campBarrels = ctx.loadTownModel?.('kk_barrel_small_stack') ?? ctx.loadTownModel?.('kk_barrel_large')
  if (campBarrels) {
    campBarrels.scale.setScalar(1.05)
    campBarrels.position.set(barrelX, getTerrainHeight(barrelX, barrelZ), barrelZ)
    campBarrels.rotation.y = back - 0.5
    ctx.scene.add(campBarrels)
    ctx.addObstacle(barrelX, barrelZ, 1.0)
  }

  // Rock + bush ring framing the larger camp perimeter
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2
    const dist = 8.4 + (i % 2) * 1.2
    const px = cx + Math.cos(a) * dist
    const pz = cz + Math.sin(a) * dist
    if (i % 2 === 0) plantRock(ctx, px, pz, 2.0 + (i % 3) * 0.35, i, a)
    else plantBush(ctx, px, pz, 1.85 + (i % 3) * 0.25, i)
  }

  ctx.spawnTreasureChest(cx - fx * 2.6 + rx * 2.0, cz - fz * 2.6 + rz * 2.0, 55, false)
}

let signWoodMat: THREE.MeshStandardMaterial | null = null
let signBoardMat: THREE.MeshStandardMaterial | null = null
let signPoleGeo: THREE.CylinderGeometry | null = null
let signBoardGeo: THREE.BoxGeometry | null = null

/** Wooden waymarker: pole + board. Text shows as a world label (no per-sign texture). */
function buildSignpost(ctx: WorldBuilderContext, x: number, z: number, rot: number, lines: string[]): void {
  signWoodMat ??= new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 })
  signBoardMat ??= new THREE.MeshStandardMaterial({ color: 0xb98a52, roughness: 0.85 })
  signPoleGeo ??= new THREE.CylinderGeometry(0.1, 0.13, 2.6, 6)
  signBoardGeo ??= new THREE.BoxGeometry(1.5, 0.55, 0.1)
  const g = new THREE.Group()
  const y = getTerrainHeight(x, z)
  const pole = new THREE.Mesh(signPoleGeo, signWoodMat)
  pole.position.y = 1.3
  g.add(pole)
  for (let i = 0; i < Math.min(3, lines.length); i++) {
    const b = new THREE.Mesh(signBoardGeo, signBoardMat)
    b.position.set(0.05 * (i % 2 ? 1 : -1), 2.25 - i * 0.62, 0.1)
    b.rotation.y = (i % 2 ? 1 : -1) * 0.08
    g.add(b)
  }
  g.position.set(x, y, z)
  g.rotation.y = rot
  ctx.scene.add(g)
  ctx.addObstacle(x, z, 0.5)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: lines.join('  ·  '),
    pos: new THREE.Vector3(x, y + 3.4, z),
    softRadius: 9,
  })
}

/** Wolf Den: ring of tall rocks with a bare clearing; the pack sits inside (data/zones.ts camps). */
function buildWolfDen(ctx: WorldBuilderContext, cx: number, cz: number): void {
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3
    const d = 7 + (i % 2) * 1.4
    plantRock(ctx, cx + Math.cos(a) * d, cz + Math.sin(a) * d, 2.4 + (i % 3) * 0.4, i, a)
  }
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'Wolf Den (ถ้ำหมาป่า)',
    pos: new THREE.Vector3(cx, getTerrainHeight(cx, cz) + 4, cz),
    softRadius: 20,
  })
}

let vistaStoneMat: THREE.MeshStandardMaterial | null = null
/** Lookout cairn: stacked stones on the summit; interact once for the view. */
function buildVista(ctx: WorldBuilderContext, v: VistaSpec): void {
  vistaStoneMat ??= new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.95 })
  const y = getTerrainHeight(v.x, v.z)
  const g = new THREE.Group()
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75 - i * 0.14, 0), vistaStoneMat)
    s.position.y = 0.55 + i * 0.7
    s.rotation.set(i, i * 1.7, 0)
    g.add(s)
  }
  g.position.set(v.x, y, v.z)
  ctx.scene.add(g)
  ctx.addObstacle(v.x, v.z, 1.1)
  ctx.registerWorldLabel({
    kind: 'interact',
    title: v.th,
    action: 'ชมวิว [E]',
    pos: new THREE.Vector3(v.x, y + 3.6, v.z),
    radius: 4.5,
    softRadius: 10,
    onInteract: () => ctx.onVista?.(v.id),
  })
}

export function buildEmeraldMeadow(ctx: WorldBuilderContext): void {
  // 1) Three distinct Goblin camps + Pond landmark (960x960 scaled)
  buildGoblinCamp(ctx, 114, 158, { rot: Math.PI, largeTent: false, phase: 1.1 })
  buildGoblinCamp(ctx, 185, 78, { rot: 0.4, largeTent: true, phase: 2.2 })
  placeCampPond(ctx, 150, 116, 4.2)
  buildGoblinCamp(ctx, 355, 60, { rot: -0.6, largeTent: false, phase: 0.7 }) // Pine Raiders (shoreline camp)
  buildWolfDen(ctx, 225, 15)
  for (const sg of SIGNPOSTS) buildSignpost(ctx, sg.x, sg.z, sg.rot, sg.lines)
  for (const v of VISTAS) if (v.zoneId === 1) buildVista(ctx, v)

  // 2) Deepwood Goblin Warlord Timber Fort (236, 178) — off main East Trail
  const fx = 236
  const fz = 178
  const fy = getTerrainHeight(fx, fz)
  buildGoblinCamp(ctx, fx, fz, { rot: -Math.PI * 0.7, largeTent: true, phase: 3.1 })
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 1.45 - Math.PI * 0.2
    const wx = fx + Math.cos(ang) * 9.5
    const wz = fz + Math.sin(ang) * 9.5
    const wall = ctx.cloneAsset(i === 3 ? 'wall_wood_door' : 'wall_wood', 2.4)
    if (wall) {
      wall.position.set(wx, getTerrainHeight(wx, wz) - 0.15, wz)
      wall.rotation.y = -ang + Math.PI / 2
      ctx.scene.add(wall)
      ctx.addObstacle(wx, wz, 1.2)
    }
  }
  const flag = ctx.cloneAsset('cflag', 2.4)
  if (flag) {
    flag.position.set(fx + 5.5, fy, fz - 4.5)
    ctx.scene.add(flag)
  }

  // 3) Riverside Watermill Vignette (88, -14): Tudor mill house + mounted waterwheel right on the Great River bank
  const millHouse = buildTudorHouse(ctx, 88, -14, -0.25, true, 2.8)
  const millY = getTerrainHeight(88, -14)
  millHouse.position.y = millY
  const wm = ctx.cloneAsset('watermill', 2.4)
  if (wm) {
    wm.position.set(88.2, millY + 1.35, -17.2)
    wm.rotation.y = -0.25
    ctx.scene.add(wm)
  }
  const millCart = ctx.cloneAsset('cart', 1.9)
  if (millCart) {
    millCart.position.set(83.5, getTerrainHeight(83.5, -10.5), -10.5)
    millCart.rotation.y = 0.8
    ctx.scene.add(millCart)
    ctx.addObstacle(83.5, -10.5, 1.3)
  }

  // 4) Road verge dressing from East Gate into Deepwood
  for (let x = 36; x <= 96; x += 5.5) {
    plantBush(ctx, x, 148, 1.35, Math.floor(x))
    plantBush(ctx, x + 1.5, 134, 1.3, Math.floor(x) + 3)
  }
}

/**
 * Radial-ring variant of the Great River water shader for the sunken temple
 * moat: translucent turquoise-teal, animated ripple + sheen, a radial depth
 * gradient (deep at r~10.5 fading to shallow at both carved banks), broken
 * shoreline foam and a soft edge fade so no hard polygon rim ever shows.
 */
function createMoatWaterMaterial(
  uTime: { value: number },
  center: THREE.Vector2,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime, uCenter: { value: center } },
    vertexShader: /* glsl */ `
      uniform vec2 uCenter;
      varying float vR;
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vR = distance(wp.xz, uCenter);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vR;
      varying vec3 vWorld;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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
        // Radial depth: deepest mid-moat (~r10.5), shallow toward both banks
        float depth = smoothstep(8.0, 9.9, vR) * (1.0 - smoothstep(11.7, 13.9, vR));
        vec3 shallowC = vec3(0.20, 0.56, 0.51);
        vec3 deepC = vec3(0.045, 0.19, 0.225);
        vec3 col = mix(shallowC, deepC, smoothstep(0.05, 0.85, depth));

        // Animated ripple + sheen (two scrolling noise layers)
        vec2 uv = vWorld.xz * 0.55;
        float n1 = vnoise(uv + vec2(uTime * 0.045, -uTime * 0.028));
        float n2 = vnoise(uv * 2.4 - vec2(uTime * 0.06, uTime * 0.04));
        col += vec3(0.30, 0.55, 0.50) * (n1 * 0.5 + n2 * 0.5) * 0.10 * (0.4 + 0.6 * depth);
        float sheen = smoothstep(0.58, 0.92, n2) * depth;
        col += vec3(0.45, 0.75, 0.70) * sheen * 0.14;

        // Broken shoreline foam hugging both carved banks (~r8.1 / ~r14.1)
        float shore = max(
          1.0 - smoothstep(0.0, 1.5, abs(vR - 8.1)),
          1.0 - smoothstep(0.0, 1.5, abs(vR - 14.1))
        );
        float foamN = vnoise(vec2(vR * 3.5 - uTime * 0.45, uTime * 0.15));
        float foam = shore * smoothstep(0.42, 0.8, foamN * 0.6 + 0.4 * sin(vR * 5.0 - uTime * 1.4));
        col = mix(col, vec3(0.82, 0.94, 0.90), clamp(foam, 0.0, 1.0) * 0.4);

        // Edge fade so the ring never shows a hard polygon rim
        float edge = smoothstep(7.15, 7.9, vR) * (1.0 - smoothstep(13.6, 14.65, vR));
        float alpha = clamp(edge * (0.62 + 0.30 * depth) + foam * 0.15, 0.0, 0.92);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

export function buildWhisperingRuins(ctx: WorldBuilderContext): void {
  const { x: cx, z: cz } = WHISPERING_TEMPLE
  const moss = TEMPLE.mossTint
  const cyan = TEMPLE.runeCyan
  const islandY = TEMPLE.islandHeight
  const noise = ctx.noise

  /** Loads a Town v2 / CC0 model with the mossy weathered stone tint; null-safe. */
  const placeTown = (
    key: TownV2AssetKey,
    x: number,
    y: number,
    z: number,
    opts: {
      scale?: number
      rotY?: number
      rotX?: number
      rotZ?: number
      tint?: number | null
    } = {},
  ): THREE.Object3D | null => {
    const m = ctx.loadTownModel?.(key, opts.tint === null ? undefined : (opts.tint ?? moss))
    if (!m) return null
    m.position.set(x, y, z)
    m.rotation.set(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0)
    if (opts.scale !== undefined) m.scale.setScalar(opts.scale)
    ctx.scene.add(m)
    return m
  }

  // ------------------------------------------------------------------
  // 1) Sunken Moat — translucent river-style water ring + shoreline dressing
  // ------------------------------------------------------------------
  // Custom radial GLSL water matching the Great River look (translucent
  // turquoise-teal, animated ripple/sheen, deep mid-ring -> shallow banks).
  const moatMat = createMoatWaterMaterial(
    ctx.instancer.uniforms.uTime,
    new THREE.Vector2(cx, cz),
  )
  const moat = new THREE.Mesh(
    new THREE.RingGeometry(7.1, 14.7, 96),
    moatMat,
  )
  moat.rotation.x = -Math.PI / 2
  moat.position.set(cx, TEMPLE.waterY, cz)
  moat.receiveShadow = true
  ctx.scene.add(moat)

  // Soft shoreline foam rings (additive, zero-cost shimmer)
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xbfeee0,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  for (const [rIn, rOut] of [
    [13.9, 14.8],
    [7.0, 7.9],
  ] as const) {
    const foam = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 64), foamMat)
    foam.rotation.x = -Math.PI / 2
    foam.position.set(cx, TEMPLE.waterY + 0.03, cz)
    ctx.scene.add(foam)
  }

  // Lily pads + reed clumps hugging both moat banks
  const lilySpots: Array<[number, number, number]> = []
  for (let i = 0; i < 18; i++) {
    const a = noise.srand() * Math.PI * 2
    const r = noise.srange(12.4, 14.2)
    const lx = cx + Math.cos(a) * r
    const lz = cz + Math.sin(a) * r
    const lf = templeBridgeFrame(lx, lz)
    if (lf && Math.abs(lf.lateral) < TEMPLE.bridgeHalfWidth + 1.6) continue
    lilySpots.push([lx, lz, noise.srange(0.8, 1.5)])
  }
  for (const [lx, lz, ls] of lilySpots) {
    instancerSafeAdd(ctx, 'kn_lily_large', lx, TEMPLE.waterY + 0.02, lz, {
      scale: ls,
      rotY: noise.srand() * Math.PI * 2,
      colorHex: [0x2f7d4f, 0x3f9e5f, 0x256b44][Math.floor(noise.srand() * 3)],
    })
  }
  // Reeds + mossy boulders lining BOTH moat banks to hide the jagged
  // terrain/water seam — bridge landings stay completely clear.
  const onBridgeMouth = (rx: number, rz: number) => {
    const f = templeBridgeFrame(rx, rz)
    return f !== null && Math.abs(f.lateral) < TEMPLE.bridgeHalfWidth + 2.0
  }
  for (let i = 0; i < 30; i++) {
    const a = noise.srand() * Math.PI * 2
    const bank = i % 2 === 0 ? noise.srange(7.7, 8.6) : noise.srange(13.3, 14.1)
    const rx = cx + Math.cos(a) * bank
    const rz = cz + Math.sin(a) * bank
    if (onBridgeMouth(rx, rz)) continue
    const ry = getTerrainHeight(rx, rz)
    if (i % 3 === 0) {
      // Mossy boulder skirt breaking the waterline
      if (ry < -0.9) continue
      instancerSafeAdd(ctx, 'kc_rocks_small', rx, ry - 0.18, rz, {
        scale: noise.srange(0.7, 1.5),
        rotY: noise.srand() * Math.PI * 2,
        colorHex: 0x4c5f4a,
        castShadow: true,
      })
    } else {
      // Reed / fern clump
      instancerSafeAdd(ctx, 'bush_sm', rx, ry - 0.1, rz, {
        scale: noise.srange(0.9, 1.6),
        rotY: noise.srand() * Math.PI * 2,
        colorHex: 0x27503c,
        sway: true,
      })
    }
  }

  // ------------------------------------------------------------------
  // 2) Three walkable stone bridges across the moat (SSOT: TEMPLE_BRIDGES)
  // ------------------------------------------------------------------
  // Weathered light-grey mossy stone — readable against the moat water
  // (was near-black charcoal which read as asphalt).
  const bridgeStoneMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x748274,
    roughness: 0.9,
    metalness: 0,
  })
  // Flat walkable stone deck: top surface at waterY + 0.15 (matches
  // getTempleBridgeDeckHeight — Math.max(deck, terrain) gives bank ramps).
  const deckTop = TEMPLE.waterY + 0.15
  for (const spec of TEMPLE_BRIDGES) {
    const ux = Math.cos(spec.angle)
    const uz = Math.sin(spec.angle)
    // Span r ~6.6 (island edge) -> ~15.5 (outer bank), overlapping both banks
    const midR = 11.05
    const bx = cx + ux * midR
    const bz = cz + uz * midR
    const deckLen = 9.0

    const bridge = new THREE.Group()

    // Use open-source CC0 Kenney Castle Kit `bridge-straight.glb` (`kc_bridge_straight`)
    const sample = ctx.loadTownModel?.('kc_bridge_straight', 0x9aa89b) ?? null
    if (sample) {
      sample.updateMatrixWorld(true)
      const rawBox = new THREE.Box3().setFromObject(sample)
      const rawSize = rawBox.getSize(new THREE.Vector3())
      const segW = Math.max(0.2, rawSize.x)
      const segL = Math.max(0.2, rawSize.z)
      const segCount = 3
      const scaleX = (TEMPLE.bridgeWidth + 0.35) / segW
      const scaleZ = (deckLen / segCount + 0.15) / segL
      const scaleY = Math.min(scaleX, 1.8) * 0.62

      for (let i = 0; i < segCount; i++) {
        const seg = i === 0 ? sample : ctx.loadTownModel?.('kc_bridge_straight', 0x9aa89b)
        if (!seg) continue
        seg.scale.set(scaleX, scaleY, scaleZ)
        seg.updateMatrixWorld(true)
        const sBox = new THREE.Box3().setFromObject(seg)
        const sCenter = sBox.getCenter(new THREE.Vector3())
        const t = (i + 0.5) / segCount - 0.5
        seg.position.set(-sCenter.x, deckTop - sBox.max.y + 0.28, t * deckLen - sCenter.z)
        bridge.add(seg)
      }
    } else {
      // Fallback stone slab if GLB unavailable
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(TEMPLE.bridgeWidth, 0.5, deckLen),
        bridgeStoneMat,
      )
      deck.position.y = deckTop - 0.25
      deck.castShadow = true
      deck.receiveShadow = true
      bridge.add(deck)
    }

    bridge.position.set(bx, 0, bz)
    bridge.rotation.y = Math.PI / 2 - spec.angle
    ctx.scene.add(bridge)
    // Mossy boulders flanking each bridge mouth
    for (const side of [-1, 1]) {
      const px = -uz * side
      const pz = ux * side
      for (const endR of [TEMPLE.bridgeInnerR - 0.6, TEMPLE.bridgeOuterR + 1.2]) {
        const rx = cx + ux * endR + px * (TEMPLE.bridgeHalfWidth + 0.9)
        const rz = cz + uz * endR + pz * (TEMPLE.bridgeHalfWidth + 0.9)
        const ry = getTerrainHeight(rx, rz)
        if (ry < -0.4) continue
        instancerSafeAdd(ctx, 'kc_rocks_small', rx, ry - 0.15, rz, {
          scale: noise.srange(0.9, 1.6),
          rotY: noise.srand() * Math.PI * 2,
          colorHex: 0x55684f,
          castShadow: true,
        })
      }
    }
  }

  // ------------------------------------------------------------------
  // 3) Inner Sanctum — 2-tier stepped stone dais + Waystone obelisk
  // ------------------------------------------------------------------
  const daisStoneMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.stone,
    color: 0x748274,
    roughness: 0.9,
    metalness: 0,
  })
  const dais = new THREE.Group()
  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 6.6, 0.44, 8), daisStoneMat)
  tier1.position.y = islandY + 0.22
  tier1.castShadow = true
  tier1.receiveShadow = true
  dais.add(tier1)
  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.7, 0.4, 8), daisStoneMat)
  tier2.position.y = islandY + 0.44 + 0.2
  tier2.castShadow = true
  tier2.receiveShadow = true
  dais.add(tier2)
  dais.position.set(cx, 0, cz)
  ctx.scene.add(dais)

  // Clean open tier tops — NO tile clutter (the old wall_block fallback ring
  // read as a pile of grey cubes). Waystone sits centered & unobstructed.
  const tileTop2 = islandY + 0.84

  // Weathered light-grey ruin stone shared by obelisk / pillars / arch —
  // procedural so the Waystone is ALWAYS visible regardless of GLB packs.
  const ruinStoneMat = new THREE.MeshStandardMaterial({
    color: 0x8c968b,
    roughness: 0.9,
    metalness: 0,
  })

  // Waystone Obelisk — 1.1u x 1.1u base, ~4.4u tall, centered on the upper
  // dais with a glowing cyan rune core on top (bound to ws_ruins trigger).
  const obelisk = new THREE.Group()
  const obBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), ruinStoneMat)
  obBase.position.y = 0.225
  obBase.castShadow = true
  const obShaft = new THREE.Mesh(new THREE.BoxGeometry(0.78, 3.6, 0.78), ruinStoneMat)
  obShaft.position.y = 0.45 + 1.8
  obShaft.castShadow = true
  const obCap = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.32, 0.98), ruinStoneMat)
  obCap.position.y = 0.45 + 3.6 + 0.16
  obCap.castShadow = true
  obelisk.add(obBase, obShaft, obCap)
  obelisk.position.set(cx, tileTop2, cz)
  ctx.scene.add(obelisk)
  const runeCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.72, 0),
    new THREE.MeshStandardMaterial({
      color: cyan,
      emissive: 0x0d9488,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    }),
  )
  runeCore.scale.set(0.8, 1.4, 0.8)
  runeCore.position.set(cx, tileTop2 + 4.35, cz)
  ctx.scene.add(runeCore)
  ctx.animatedProps.push({ mesh: runeCore, kind: 'float', baseY: tileTop2 + 4.35, phase: 0.4 })
  const runeRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.05, 8, 28),
    new THREE.MeshBasicMaterial({ color: cyan, transparent: true, opacity: 0.7 }),
  )
  runeRing.rotation.x = Math.PI / 2
  runeRing.position.set(cx, tileTop2 + 0.12, cz)
  ctx.scene.add(runeRing)
  ctx.addObstacle(cx, cz, 1.35)

  // Waystone PointLight #1 of 2 (chunk-culled when far from Zone 3)
  const wsLight = new THREE.PointLight(cyan, 55, 17, 1.6)
  wsLight.position.set(cx, tileTop2 + 4.5, cz)
  wsLight.userData.baseI = 55
  if (ctx.addChunkObject) ctx.addChunkObject(wsLight, cx, cz)
  else ctx.scene.add(wsLight)
  ctx.animatedProps.push({ mesh: wsLight, kind: 'light', phase: 0.8 })

  // North backdrop ONLY: 1 mossy stone archway behind the Waystone + 4
  // substantial weathered pillars on the island rim (r = 5.4). South/front
  // stays open for the camera. Procedural so proportions are guaranteed.
  // NOTE: pillars/arch stand on the lower dais tier top (rimY), not tileTop2.
  const rimY = islandY + 0.44
  const archA = -Math.PI / 2
  const archCx = cx + Math.cos(archA) * 5.7
  const archCz = cz + Math.sin(archA) * 5.7
  const archPx = -Math.sin(archA)
  const archPz = Math.cos(archA)
  for (const side of [-1, 1]) {
    const postX = archCx + archPx * side * 1.75
    const postZ = archCz + archPz * side * 1.75
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.48, 3.0, 7),
      ruinStoneMat,
    )
    post.position.set(postX, rimY + 1.5, postZ)
    post.castShadow = true
    ctx.scene.add(post)
    ctx.addObstacle(postX, postZ, 0.6)
  }
  const archLintel = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 0.6, 0.85),
    ruinStoneMat,
  )
  archLintel.position.set(archCx, rimY + 3.15, archCz)
  archLintel.rotation.y = -archA - Math.PI / 2
  archLintel.castShadow = true
  ctx.scene.add(archLintel)

  const pillarAngles = [-Math.PI / 2 - 1.02, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5, -Math.PI / 2 + 1.02]
  pillarAngles.forEach((a, i) => {
    const px = cx + Math.cos(a) * 5.4
    const pz = cz + Math.sin(a) * 5.4
    const broken = i === 0 || i === 3
    const h = broken ? noise.srange(1.9, 2.4) : noise.srange(3.0, 4.0)
    const pil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.55, h, 8),
      ruinStoneMat,
    )
    pil.position.set(px, rimY + h / 2, pz)
    pil.rotation.z = broken ? (i === 0 ? 0.16 : -0.13) : i % 2 === 0 ? 0.04 : -0.06
    pil.castShadow = true
    ctx.scene.add(pil)
    if (!broken) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.28, 1.15),
        ruinStoneMat,
      )
      cap.position.set(px, rimY + h + 0.14, pz)
      cap.rotation.y = a
      cap.castShadow = true
      ctx.scene.add(cap)
    }
    ctx.addObstacle(px, pz, 0.6)
  })

  // Rubble, mossy rocks and glowing mushroom clusters hugging the dais
  for (let i = 0; i < 14; i++) {
    const a = noise.srand() * Math.PI * 2
    const r = noise.srange(6.9, 13.2)
    const rx = cx + Math.cos(a) * r
    const rz = cz + Math.sin(a) * r
    const ry = getTerrainHeight(rx, rz)
    if (ry < -0.35) continue
    placeTown('kk_rubble_half', rx, ry - 0.12, rz, {
      scale: noise.srange(0.9, 1.6),
      rotY: noise.srand() * Math.PI * 2,
      rotZ: noise.srange(-0.12, 0.12),
      tint: 0x9aa88e,
    })
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31
    const rr = i % 2 === 0 ? noise.srange(13.9, 15.4) : noise.srange(8.1, 9.0)
    const rx = cx + Math.cos(a) * rr
    const rz = cz + Math.sin(a) * rr
    const ry = getTerrainHeight(rx, rz)
    if (ry < -0.55) continue
    instancerSafeAdd(
      ctx,
      i % 3 === 0 ? 'kc_rocks_large' : 'kc_rocks_small',
      rx,
      ry - 0.2,
      rz,
      {
        scale: noise.srange(0.8, 1.7),
        rotY: noise.srand() * Math.PI * 2,
        colorHex: 0x55684f,
        castShadow: true,
      },
    )
  }

  // ------------------------------------------------------------------
  // 4) Bioluminescent Spirit-Spore mushrooms (instanced, emissive)
  // ------------------------------------------------------------------
  const mushSpots: Array<{ x: number; y: number; z: number; s: number; violet: boolean }> = []
  const addMushSpot = (mx: number, mz: number, violet: boolean) => {
    const my = getTerrainHeight(mx, mz)
    if (my < -0.3) return
    mushSpots.push({
      x: mx,
      y: my + 0.04,
      z: mz,
      s: noise.srange(0.55, 1.45),
      violet,
    })
  }
  // Moat banks + island edge
  for (let i = 0; i < 40; i++) {
    const a = noise.srand() * Math.PI * 2
    const r = i % 3 === 0 ? noise.srange(8.2, 9.4) : noise.srange(12.2, 14.0)
    addMushSpot(cx + Math.cos(a) * r, cz + Math.sin(a) * r, noise.srand() < 0.3)
  }
  // Dais corners & outer ruin ring
  for (let i = 0; i < 34; i++) {
    const a = noise.srand() * Math.PI * 2
    const r = noise.srange(7.2, 23)
    addMushSpot(cx + Math.cos(a) * r, cz + Math.sin(a) * r, noise.srand() < 0.35)
  }
  buildGlowMushroomInstanced(ctx, mushSpots)

  // ------------------------------------------------------------------
  // 5) Outer landmarks — Aqueduct Gate, Explorer Camp, micro-ruins
  // ------------------------------------------------------------------
  buildAqueductGate(ctx, placeTown)
  buildExplorerCamp(ctx, placeTown)
  for (const mr of TEMPLE_LANDMARKS.microRuins) {
    buildMicroRuin(ctx, placeTown, mr.x, mr.z)
  }

  // ------------------------------------------------------------------
  // 6) Drifting cyan-emerald Spirit Spore / firefly particles (<=45 soft
  //    radial-glow sprites hovering 1.2u-3.8u above the ground — no more
  //    white square confetti points)
  // ------------------------------------------------------------------
  const sporeCount = 40
  const sporePos = new Float32Array(sporeCount * 3)
  const sporeBaseY = new Float32Array(sporeCount)
  for (let i = 0; i < sporeCount; i++) {
    const a = noise.srand() * Math.PI * 2
    const r = Math.sqrt(noise.srand()) * 26
    const sx = cx + Math.cos(a) * r
    const sz = cz + Math.sin(a) * r
    const gy = getTerrainHeight(sx, sz)
    sporePos[i * 3] = sx
    sporePos[i * 3 + 1] = gy + noise.srange(1.2, 3.8)
    sporePos[i * 3 + 2] = sz
    sporeBaseY[i] = gy
  }
  const sporeGeo = new THREE.BufferGeometry()
  sporeGeo.setAttribute('position', new THREE.BufferAttribute(sporePos, 3))
  const spores = new THREE.Points(
    sporeGeo,
    new THREE.PointsMaterial({
      map: createSoftGlowTexture(64),
      color: 0x42f5d8,
      size: 0.55,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  )
  spores.frustumCulled = false
  // baseY per particle drives a gentle rise-and-fade cycle above each mote's
  // own terrain height (no global floor band -> nothing sits on ground).
  spores.userData = { baseY: sporeBaseY, cycle: 3.0 }
  ctx.scene.add(spores)
  ctx.animatedProps.push({ mesh: spores, kind: 'spores' })

  // ------------------------------------------------------------------
  // 7) Rune nodes, treasure & labels (all coords relative to WHISPERING_TEMPLE SSOT)
  // ------------------------------------------------------------------
  ctx.spawnTreasureChest(cx + 8, cz + 16, 95, false)
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'Whispering Ruins (Sunken Temple)',
    pos: new THREE.Vector3(cx, tileTop2 + 6.4, cz),
    softRadius: 22,
  })
  ctx.registerWorldLabel({
    kind: 'interact',
    title: 'เสาวาร์ปโบราณสถาน',
    action: 'เปิดแผนที่ Waystone [Q]',
    pos: new THREE.Vector3(cx, tileTop2 + 5.6, cz),
    radius: 6,
    softRadius: 14,
    onInteract: () => ctx.openModal('atlas'),
  })
}

/** Thin instancer wrapper so optional CC0 keys never crash when absent. */
function instancerSafeAdd(
  ctx: WorldBuilderContext,
  key: TownV2AssetKey | PropAssetKey,
  x: number,
  y: number,
  z: number,
  opts: {
    scale: number
    rotY?: number
    colorHex?: number
    sway?: boolean
    castShadow?: boolean
  },
): void {
  ctx.instancer.add({
    key,
    x,
    y,
    z,
    rotY: opts.rotY ?? 0,
    scale: opts.scale,
    colorHex: opts.colorHex,
    sway: opts.sway ?? false,
    canopyFade: false,
    castShadow: opts.castShadow ?? false,
  })
}

/**
 * Merged stem+cap mushroom geometry instanced twice (cyan / violet emissive)
 * for the Zone 3 Spirit Spore bioluminescence layer. Zero dynamic lights.
 */
function buildGlowMushroomInstanced(
  ctx: WorldBuilderContext,
  spots: Array<{ x: number; y: number; z: number; s: number; violet: boolean }>,
): void {
  if (spots.length === 0) return
  const stem = new THREE.CylinderGeometry(0.05, 0.09, 0.24, 5)
  stem.translate(0, 0.12, 0)
  const cap = new THREE.SphereGeometry(0.17, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2)
  cap.scale(1, 0.72, 1)
  cap.translate(0, 0.22, 0)
  const geo = mergeGeometries([stem, cap])
  if (!geo) return

  const dummy = new THREE.Object3D()
  for (const violet of [false, true]) {
    const list = spots.filter((s) => s.violet === violet)
    if (list.length === 0) continue
    const mat = new THREE.MeshStandardMaterial({
      color: violet ? 0x6f56c9 : 0x1f9e8f,
      emissive: violet ? TEMPLE.sporeViolet : TEMPLE.runeCyan,
      emissiveIntensity: 1.7,
      roughness: 0.6,
    })
    const inst = new THREE.InstancedMesh(geo, mat, list.length)
    inst.castShadow = false
    inst.receiveShadow = false
    const col = new THREE.Color()
    list.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z)
      dummy.rotation.set(0, (i * 2.399) % (Math.PI * 2), 0)
      dummy.scale.setScalar(s.s)
      dummy.updateMatrix()
      inst.setMatrixAt(i, dummy.matrix)
      inst.setColorAt(i, col.setScalar(0.85 + ((i * 13) % 7) * 0.04))
    })
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    inst.computeBoundingSphere()
    inst.frustumCulled = true
    ctx.scene.add(inst)
  }
}

/** Broken Aqueduct Gate ~22u along the NE trail approach into the ruins. */
function buildAqueductGate(
  ctx: WorldBuilderContext,
  placeTown: (
    key: TownV2AssetKey,
    x: number,
    y: number,
    z: number,
    opts?: {
      scale?: number
      rotY?: number
      rotX?: number
      rotZ?: number
      tint?: number | null
    },
  ) => THREE.Object3D | null,
): void {
  const g = TEMPLE_LANDMARKS.aqueductGate
  // Trail direction gate -> temple
  const dx = WHISPERING_TEMPLE.x - g.x
  const dz = WHISPERING_TEMPLE.z - g.z
  const dLen = Math.hypot(dx, dz) || 1
  const ux = dx / dLen
  const uz = dz / dLen
  const px = -uz
  const pz = ux
  const gateAng = Math.atan2(uz, ux)

  for (const side of [-1, 1]) {
    const wx = g.x + px * side * 3.1
    const wz = g.z + pz * side * 3.1
    const wy = getTerrainHeight(wx, wz)
    const wall = placeTown('kk_wall_arched', wx, wy - 0.15, wz, {
      scale: 1.7,
      rotY: -gateAng - Math.PI / 2,
      tint: null,
    })
    if (wall) ctx.addObstacle(wx, wz, 1.3)
    const colX = g.x + px * side * 4.9
    const colZ = g.z + pz * side * 4.9
    const colY = getTerrainHeight(colX, colZ)
    const pil = placeTown('kk_pillar_decorated', colX, colY - 0.05, colZ, {
      scale: 1.6,
      rotZ: side * 0.06,
      tint: null,
    })
    if (pil) ctx.addObstacle(colX, colZ, 0.9)
    // Fallen rubble + hanging vines at the gate mouth
    placeTown('kk_rubble_half', g.x + px * side * 1.8, getTerrainHeight(g.x + px * side * 1.8, g.z + pz * side * 1.8) - 0.1, g.z + pz * side * 1.8, {
      scale: 1.2,
      rotY: side,
      tint: 0x9aa88e,
    })
    instancerSafeAdd(ctx, 'kn_fern', g.x + px * side * 2.6, getTerrainHeight(g.x + px * side * 2.6, g.z + pz * side * 2.6) - 0.05, g.z + pz * side * 2.6, {
      scale: 1.4,
      rotY: side * 2,
      colorHex: 0x1f4a38,
      sway: true,
    })
  }
}

/** Abandoned explorer camp vignette ~26u SW of the temple. */
function buildExplorerCamp(
  ctx: WorldBuilderContext,
  placeTown: (
    key: TownV2AssetKey,
    x: number,
    y: number,
    z: number,
    opts?: {
      scale?: number
      rotY?: number
      rotX?: number
      rotZ?: number
      tint?: number | null
    },
  ) => THREE.Object3D | null,
): void {
  const c = TEMPLE_LANDMARKS.explorerCamp
  const ground = (x: number, z: number) => getTerrainHeight(x, z)

  // Trampled dirt patch
  placeTown('ks_patch_dirt', c.x, ground(c.x, c.z) + 0.03, c.z, {
    scale: 2.6,
    tint: null,
  })
  // Canvas tent
  const tent = placeTown('ks_tent_canvas', c.x - 3.4, ground(c.x - 3.4, c.z + 2.2) - 0.05, c.z + 2.2, {
    scale: 2.3,
    rotY: 0.7,
    tint: null,
  })
  if (tent) ctx.addObstacle(c.x - 3.4, c.z + 2.2, 2.0)
  // Campfire pit + warm flame cone (PointLight #2 of 2)
  const fireX = c.x + 0.5
  const fireZ = c.z - 0.5
  placeTown('ks_campfire_pit', fireX, ground(fireX, fireZ), fireZ, {
    scale: 1.8,
    tint: null,
  })
  const fireFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 1.1, 7),
    new THREE.MeshBasicMaterial({
      color: 0xffa030,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  )
  fireFlame.position.set(fireX, ground(fireX, fireZ) + 0.85, fireZ)
  ctx.scene.add(fireFlame)
  ctx.animatedProps.push({ mesh: fireFlame, kind: 'flame', phase: 2.2 })
  const fireLight = new THREE.PointLight(0xff9a3c, 42, 13, 1.7)
  fireLight.position.set(fireX, ground(fireX, fireZ) + 1.6, fireZ)
  fireLight.userData.baseI = 42
  if (ctx.addChunkObject) ctx.addChunkObject(fireLight, fireX, fireZ)
  else ctx.scene.add(fireLight)
  ctx.animatedProps.push({ mesh: fireLight, kind: 'light', phase: 1.9 })
  // Supplies: wood stack, signpost, crates & chest
  placeTown('ks_resource_wood', c.x + 3.6, ground(c.x + 3.6, c.z + 1.4), c.z + 1.4, {
    scale: 1.5,
    rotY: -0.4,
    tint: null,
  })
  placeTown('ks_resource_wood', c.x + 4.1, ground(c.x + 4.1, c.z + 0.6), c.z + 0.6, {
    scale: 1.2,
    rotY: 0.9,
    tint: null,
  })
  placeTown('ks_signpost', c.x - 1.2, ground(c.x - 1.2, c.z - 3.4), c.z - 3.4, {
    scale: 1.6,
    rotY: 2.4,
    tint: null,
  })
  placeTown('kk_crates_stacked', c.x + 2.4, ground(c.x + 2.4, c.z - 2.2), c.z - 2.2, {
    scale: 1.05,
    rotY: 0.3,
    tint: null,
  })
  placeTown('kk_barrel_large_decorated', c.x + 3.4, ground(c.x + 3.4, c.z - 1.3), c.z - 1.3, {
    scale: 1.0,
    rotY: -0.5,
    tint: null,
  })
  const chest = placeTown('kk_chest', c.x - 4.6, ground(c.x - 4.6, c.z - 1.4), c.z - 1.4, {
    scale: 0.95,
    rotY: -0.8,
    tint: null,
  })
  if (chest) ctx.addObstacle(c.x - 4.6, c.z - 1.4, 0.9)
  // Mossy rocks ringing the clearing
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4
    const rr = noiseFreeRand(i) * 3.4 + 5.2
    const rx = c.x + Math.cos(a) * rr
    const rz = c.z + Math.sin(a) * rr
    instancerSafeAdd(ctx, i % 2 ? 'kc_rocks_small' : 'kc_rocks_large', rx, ground(rx, rz) - 0.15, rz, {
      scale: 0.8 + (i % 3) * 0.35,
      rotY: i,
      colorHex: 0x55684f,
      castShadow: true,
    })
  }
}

/** Deterministic 0..1 hash for camp dressing (no noise state needed). */
function noiseFreeRand(i: number): number {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Half-buried ruin cluster: broken wall + leaning pillars + glow shrooms. */
function buildMicroRuin(
  ctx: WorldBuilderContext,
  placeTown: (
    key: TownV2AssetKey,
    x: number,
    y: number,
    z: number,
    opts?: {
      scale?: number
      rotY?: number
      rotX?: number
      rotZ?: number
      tint?: number | null
    },
  ) => THREE.Object3D | null,
  x: number,
  z: number,
): void {
  const rot = (x * 0.37 + z * 0.11) % Math.PI
  const wall = placeTown('kk_wall_broken', x, getTerrainHeight(x, z) - 0.4, z, {
    scale: 1.35,
    rotY: rot,
    rotZ: 0.06,
    tint: 0x8a9a86,
  })
  if (wall) ctx.addObstacle(x, z, 1.2)
  for (const [ox, oz, lean] of [
    [1.9, 0.8, 0.11],
    [-1.7, -1.1, -0.09],
  ] as const) {
    const px = x + ox
    const pz = z + oz
    const pil = placeTown('kk_pillar', px, getTerrainHeight(px, pz) - 0.1, pz, {
      scale: 1.4,
      rotY: rot + 0.6,
      rotZ: lean,
      tint: null,
    })
    if (pil) ctx.addObstacle(px, pz, 0.8)
  }
  // Glow mushroom cluster marking the spawn anchor
  for (let i = 0; i < 5; i++) {
    const a = rot + i * 1.9
    const mx = x + Math.cos(a) * (1.2 + (i % 3) * 0.7)
    const mz = z + Math.sin(a) * (1.2 + (i % 3) * 0.7)
    const my = getTerrainHeight(mx, mz)
    if (my < -0.2) continue
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.22 * (1 + (i % 2) * 0.4), 6, 5),
      new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? TEMPLE.sporeViolet : TEMPLE.runeCyan,
      }),
    )
    cap.position.set(mx, my + 0.2, mz)
    ctx.scene.add(cap)
  }
}

export function buildIroncragMines(ctx: WorldBuilderContext): void {
  // 1) Grand NE Mountain Cliff Rim framing scaled Ironcrag Highlands (BIOME_SEEDS[5] = 185, -148)
  const rim: Array<[number, number, number]> = [
    [112, -218, 7.6],
    [146, -224, 8.2],
    [186, -222, 8.8],
    [224, -214, 8.4],
    [258, -196, 8.0],
    [274, -162, 7.6],
    [276, -124, 7.2],
    [262, -92, 6.6],
    [238, -74, 5.8],
  ]
  rim.forEach(([x, z, s], i) => {
    plantRock(ctx, x, z, s, 3 + (i % 3), i * 0.45, 0x73808f)
  })

  // 2) Upper Quarry Staging Camp (162, -108)
  const qx = 162
  const qz = -108
  const qy = getTerrainHeight(qx, qz)
  const tent = ctx.cloneAsset('tent_sm', 2.7)
  if (tent) {
    tent.position.set(qx - 4.5, getTerrainHeight(qx - 4.5, qz - 3), qz - 3)
    tent.rotation.y = 0.6
    ctx.scene.add(tent)
    ctx.addObstacle(qx - 4.5, qz - 3, 1.8)
  }
  const fire = ctx.cloneAsset('campfire', 2.1)
  if (fire) {
    fire.position.set(qx, qy, qz)
    ctx.scene.add(fire)
    ctx.animatedProps.push({ mesh: fire, kind: 'flame', phase: 1.5 })
  }
  const qCart = ctx.cloneAsset('cart', 2.0)
  if (qCart) {
    qCart.position.set(qx + 4.2, getTerrainHeight(qx + 4.2, qz + 2), qz + 2)
    qCart.rotation.y = -0.5
    ctx.scene.add(qCart)
    ctx.addObstacle(qx + 4.2, qz + 2, 1.4)
  }

  // 3) Main Mine Shaft Complex (218, -162)
  const sx = 218
  const sz = -162
  const sy = getTerrainHeight(sx, sz)
  const shaft = new THREE.Group()
  const darkOpening = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 3.8, 2.2),
    new THREE.MeshBasicMaterial({ color: 0x09090b }),
  )
  darkOpening.position.set(0, 1.9, 0)
  shaft.add(darkOpening)
  ;[-2.5, 2.5].forEach((bx) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.4, 0.5), ctx.trunkMat)
    beam.position.set(bx, 2.2, 1.1)
    shaft.add(beam)
  })
  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.55, 0.6), ctx.trunkMat)
  topBeam.position.set(0, 4.3, 1.1)
  shaft.add(topBeam)
  const cartM = ctx.cloneAsset('cart', 2.0)
  if (cartM) {
    cartM.position.set(0, 0, 3.4)
    shaft.add(cartM)
  }
  shaft.position.set(sx, sy - 0.1, sz)
  shaft.rotation.y = -0.45
  ctx.scene.add(shaft)
  ctx.addObstacle(sx, sz, 3.2)

  // Lantern posts & rocks around shaft yard
  ;[
    [sx - 4.5, sz + 3.5],
    [sx + 4.5, sz + 3.0],
    [sx - 2.0, sz - 4.5],
  ].forEach(([lx, lz], i) => {
    const lantern = ctx.cloneAsset('lantern', 1.6)
    if (lantern) {
      lantern.position.set(lx, getTerrainHeight(lx, lz), lz)
      ctx.scene.add(lantern)
    }
    plantBush(ctx, lx + (i - 1) * 1.0, lz + 1.4, 1.4, i, 0x8ea894)
  })
}

/** Flickering GLSL flame cone for braziers (animated purely in-shader via uTime). */
function createFlameMaterial(uTime: { value: number }): THREE.ShaderMaterial {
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

const obsidianBrazierMat = new THREE.MeshStandardMaterial({
  color: 0x3d3748,
  roughness: 0.55,
  metalness: 0.3,
  flatShading: true,
})

/** Stone brazier bowl + animated GLSL flame cone. Returns the group for placement. */
function buildFlamingBrazier(
  ctx: WorldBuilderContext,
  x: number,
  y: number,
  z: number,
  scale = 1,
): THREE.Group {
  const g = new THREE.Group()
  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62 * scale, 0.34 * scale, 0.55 * scale, 8),
    obsidianBrazierMat,
  )
  bowl.position.y = 0.85 * scale
  bowl.castShadow = true
  g.add(bowl)
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.6 * scale, 0.07 * scale, 6, 14),
    obsidianBrazierMat,
  )
  rim.rotation.x = Math.PI / 2
  rim.position.y = 1.12 * scale
  g.add(rim)
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12 * scale, 0.2 * scale, 0.85 * scale, 6),
    obsidianBrazierMat,
  )
  stem.position.y = 0.42 * scale
  g.add(stem)
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.5 * scale, 1.7 * scale, 8),
    createFlameMaterial(ctx.instancer.uniforms.uTime),
  )
  flame.position.y = 1.85 * scale
  g.add(flame)
  // Glowing ember bed inside the bowl
  const coals = new THREE.Mesh(
    new THREE.SphereGeometry(0.4 * scale, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xff5a14 }),
  )
  coals.scale.y = 0.35
  coals.position.y = 1.08 * scale
  g.add(coals)
  ctx.animatedProps.push({ mesh: coals, kind: 'flame', phase: x * 0.7 + z * 0.3 })
  g.position.set(x, y, z)
  return g
}

/**
 * Counter-rotating additive GLSL rune ring disc for the Wyvern altar.
 * uDir spins the glyph pattern; uBoost (driven by GameEngine) surges brightness/speed.
 */
function createRuneRingMaterial(
  uTime: { value: number },
  dir: 1 | -1,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uDir: { value: dir },
      uBoost: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uDir;
      uniform float uBoost;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0 || r < 0.05) discard;
        float a = atan(p.y, p.x);
        float spin = uTime * 0.4 * uDir * (1.0 + uBoost * 1.5);
        float rings = 0.0;
        // 5 concentric rune circles
        for (int i = 1; i <= 5; i++) {
          float rr = float(i) / 6.0;
          rings += 1.0 - smoothstep(0.0, 0.035, abs(r - rr));
        }
        // Draconic radial ticks
        float tickBand = smoothstep(0.16, 0.3, r) * smoothstep(0.94, 0.8, r);
        float ticks = pow(abs(sin(a * 18.0 + spin * 4.0 + floor(r * 6.0) * 1.9)), 10.0);
        // Arcane glyph dashes between rings
        float glyph = pow(abs(sin(a * 9.0 - spin * 2.6 + r * 14.0)), 14.0)
          * smoothstep(0.34, 0.42, r) * smoothstep(0.72, 0.62, r);
        float inner = (1.0 - smoothstep(0.0, 0.03, abs(r - 0.1)))
          + (1.0 - smoothstep(0.0, 0.025, abs(r - 0.52)));
        float glow = rings * 0.55 + ticks * tickBand + glyph * 0.8 + inner * 0.7;
        glow *= 0.55 + 0.75 * uBoost + 0.15 * sin(uTime * 2.2);
        vec3 col = mix(vec3(1.0, 0.3, 0.04), vec3(1.0, 0.88, 0.5), smoothstep(0.35, 1.0, glow));
        float alpha = clamp(glow, 0.0, 1.0) * 0.9;
        gl_FragColor = vec4(col * 1.8, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

/** Dark obsidian tint pass for cloned .glb materials. */
function tintObsidianDark(obj: THREE.Object3D, hex = 0x2b2833): void {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone() as THREE.MeshStandardMaterial
    if (mat.color) mat.color.setHex(hex)
    if (mat.roughness !== undefined) mat.roughness = Math.min(mat.roughness, 0.8)
    mesh.material = mat
  })
}

export function buildWyvernSanctum(ctx: WorldBuilderContext): void {
  // Aligned with Heightmap flat Caldera arena center (-8, -126)
  const cx = CALDERA_CENTER.x
  const cz = CALDERA_CENTER.z
  const cy = getTerrainHeight(cx, cz)

  // ------------------------------------------------------------------
  // 1) ONE shared animated GLSL Magma Plane at y=-0.55 centered directly
  //    beneath CALDERA_CENTER so all 3 carved lava basins + fissure glow!
  // ------------------------------------------------------------------
  const lavaMat = createLavaMaterial(ctx.instancer.uniforms.uTime)
  const magma = new THREE.Mesh(new THREE.PlaneGeometry(148, 112, 1, 1), lavaMat)
  magma.rotation.x = -Math.PI / 2
  magma.position.set(cx + 2, CALDERA_LAVA_Y, cz + 4)
  magma.renderOrder = 1
  ctx.scene.add(magma)

  // ------------------------------------------------------------------
  // 2) Hexagonal Basalt Column Clusters — Giant's Causeway crater rim
  //    (instanced, flat-shaded obsidian-slate with base heat-glow gradient)
  // ------------------------------------------------------------------
  const basaltGeo = new THREE.CylinderGeometry(0.82, 1.0, 1, 6, 3)
  basaltGeo.translate(0, 0.5, 0)
  const basaltMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.05,
    flatShading: true,
  })
  basaltMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = ctx.instancer.uniforms.uTime
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vColY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvColY = position.y;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying float vColY;\nuniform float uTime;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float bHeat = pow(1.0 - clamp(vColY, 0.0, 1.0), 2.4);
        totalEmissiveRadiance += vec3(1.0, 0.3, 0.04) * bHeat * (0.45 + 0.2 * sin(uTime * 1.8 + vColY * 8.0));`,
      )
  }
  basaltMat.customProgramCacheKey = () => 'vr_basalt_heat_v1'

  const dummy = new THREE.Object3D()
  const basaltSpots: Array<{
    x: number
    z: number
    y: number
    h: number
    r: number
    rot: number
    tint: number
  }> = []

  // Horseshoe crater cliff rim encircling the sanctum (south approach gap kept open)
  for (let i = 0; i < 210; i++) {
    const ang = (i / 210) * Math.PI * 2 + ctx.noise.srand() * 0.05
    // Keep southern approach corridor (ang ≈ +PI/2) open for the Dragon Gate road
    if (Math.sin(ang) > 0.72 && Math.abs(Math.cos(ang)) < 0.55) continue
    const rr = 40 + ctx.noise.srange(0, 8)
    const x = cx + Math.cos(ang) * rr
    const z = cz + Math.sin(ang) * rr
    // Taller toward the north/back rim for a dramatic crater silhouette
    const northBias = Math.max(0, -Math.sin(ang)) * 4.5
    basaltSpots.push({
      x,
      z,
      y: getTerrainHeight(x, z) - ctx.noise.srange(0.4, 1.4),
      h: ctx.noise.srange(2.5, 9.5) + northBias,
      r: ctx.noise.srange(0.7, 1.8),
      rot: ctx.noise.srand() * Math.PI,
      tint: [0x464052, 0x3e3848, 0x504a5e, 0x353042, 0x5a5368][i % 5],
    })
  }

  // Jagged shoreline outcrops framing each carved lava basin
  for (const b of CALDERA_LAVA_BASINS) {
    const n = 26
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + b.x * 0.01
      const rr = b.r * ctx.noise.srange(0.92, 1.12)
      const x = b.x + Math.cos(ang) * rr
      const z = b.z + Math.sin(ang) * rr
      basaltSpots.push({
        x,
        z,
        y: getTerrainHeight(x, z) - ctx.noise.srange(0.6, 1.6),
        h: ctx.noise.srange(1.4, 4.2),
        r: ctx.noise.srange(0.6, 1.3),
        rot: ctx.noise.srand() * Math.PI,
        tint: [0x3c3646, 0x4a4258, 0x2f2a3a][i % 3],
      })
    }
  }

  const basaltMesh = new THREE.InstancedMesh(basaltGeo, basaltMat, basaltSpots.length)
  basaltMesh.castShadow = true
  basaltMesh.receiveShadow = true
  const basaltCol = new THREE.Color()
  basaltSpots.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z)
    dummy.rotation.set(0, s.rot, 0)
    dummy.scale.set(s.r, s.h, s.r)
    dummy.updateMatrix()
    basaltMesh.setMatrixAt(i, dummy.matrix)
    basaltMesh.setColorAt(i, basaltCol.setHex(s.tint))
    if (s.r > 1.05) ctx.addObstacle(s.x, s.z, s.r * 0.85)
  })
  basaltMesh.instanceMatrix.needsUpdate = true
  if (basaltMesh.instanceColor) basaltMesh.instanceColor.needsUpdate = true
  basaltMesh.computeBoundingSphere()
  ctx.scene.add(basaltMesh)

  // ------------------------------------------------------------------
  // 3) Colossal Dragon Ribcage Arches over the southern approach road
  // ------------------------------------------------------------------
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0xbfb5a8,
    roughness: 0.9,
    flatShading: true,
  })
  const vertebraGeo = new THREE.IcosahedronGeometry(0.34, 0)
  const vertebraSpots: Array<{ x: number; y: number; z: number; s: number }> = []
  // Anchored relative to CALDERA_CENTER so ribcage arches frame the southern Caldera approach
  const ribZ = [cz + 42, cz + 31, cz + 20, cz + 11]
  for (const rz of ribZ) {
    const span = 17 + ctx.noise.srange(-1.5, 1.5)
    const archH = 8.5 + ctx.noise.srange(-1, 1.6)
    const pts: THREE.Vector3[] = []
    const STEPS = 9
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS
      const lx = -span / 2 + span * t
      const wx = cx + lx
      const groundY = getTerrainHeight(wx, rz)
      // Rib curve: legs buried at both ends, crest at center
      const archT = Math.sin(t * Math.PI)
      const y = groundY - 1.6 + archT * archH + Math.sin(t * Math.PI * 2) * 0.8
      pts.push(new THREE.Vector3(wx, y, rz))
    }
    const curve = new THREE.CatmullRomCurve3(pts)
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.3, 6, false), ribMat)
    tube.castShadow = true
    ctx.scene.add(tube)
    // Vertebrae beads along the spine
    for (let i = 2; i <= STEPS - 2; i++) {
      const p = pts[i]
      if (Math.sin((i / STEPS) * Math.PI) < 0.45) continue
      vertebraSpots.push({ x: p.x, y: p.y + 0.32, z: p.z, s: 0.8 + ctx.noise.srand() * 0.5 })
    }
  }
  if (vertebraSpots.length > 0) {
    const vMesh = new THREE.InstancedMesh(vertebraGeo, ribMat, vertebraSpots.length)
    vMesh.castShadow = true
    vertebraSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z)
      dummy.rotation.set(0, ctx.noise.srand() * Math.PI, 0)
      dummy.scale.setScalar(s.s)
      dummy.updateMatrix()
      vMesh.setMatrixAt(i, dummy.matrix)
    })
    vMesh.instanceMatrix.needsUpdate = true
    vMesh.computeBoundingSphere()
    ctx.scene.add(vMesh)
  }

  // ------------------------------------------------------------------
  // 4) Shattered Dragon Gate framing the southern approach relative to CALDERA_CENTER
  // ------------------------------------------------------------------
  const gx = cx
  const gz = cz + 56
  const gy = getTerrainHeight(gx, gz)
  const gate = ctx.cloneAsset('cgate', 4.6)
  if (gate) {
    tintObsidianDark(gate, 0x4d4458)
    gate.position.set(gx, gy - 0.05, gz)
    ctx.scene.add(gate)
  }
  // Broken wall halves + tattered banners flanking the gate (relative to gx, gz, monumental scale)
  const gateRuins: Array<[PropAssetKey, number, number, number, number]> = [
    ['cwall_half', gx - 7.5, gz + 2.5, 0.5, 3.8],
    ['cwall_half', gx + 7.5, gz - 2.5, -0.4, 3.6],
    ['cwall_half', gx + 14.5, gz + 1.5, -0.6, 3.6],
    ['cflag_banner', gx - 8.4, gz + 4.4, 0.3, 3.6],
    ['cflag_banner', gx + 8.6, gz - 4.4, -0.3, 3.4],
  ]
  for (const [key, px, pz, rot, s] of gateRuins) {
    const m = ctx.cloneAsset(key, s)
    if (m) {
      tintObsidianDark(m, 0x453d52)
      m.position.set(px, getTerrainHeight(px, pz) - 0.18, pz)
      m.rotation.y = rot
      ctx.scene.add(m)
    }
  }
  // Twin flaming braziers guarding the gate
  ctx.scene.add(buildFlamingBrazier(ctx, gx - 8.4, getTerrainHeight(gx - 8.4, gz + 5.0), gz + 5.0, 1.45))
  ctx.scene.add(buildFlamingBrazier(ctx, gx + 8.4, getTerrainHeight(gx + 8.4, gz + 5.0), gz + 5.0, 1.45))
  for (const sx of [-7.4, 7.4]) {
    const tw = ctx.cloneAsset('ctower_base', 3.8)
    if (tw) {
      tw.position.set(gx + sx, getTerrainHeight(gx + sx, gz) - 0.08, gz)
      ctx.scene.add(tw)
      ctx.addObstacle(gx + sx, gz, 2.6)
    }
  }

  // ------------------------------------------------------------------
  // 5) Grand Stepped Obsidian Dais — 3 concentric beveled octagonal tiers
  // ------------------------------------------------------------------
  const dais = new THREE.Group()
  const daisMat = new THREE.MeshStandardMaterial({
    color: 0x3a3444,
    roughness: 0.62,
    metalness: 0.18,
    flatShading: true,
  })
  const daisDark = new THREE.MeshStandardMaterial({
    color: 0x2a2532,
    roughness: 0.7,
    metalness: 0.22,
    flatShading: true,
  })
  const tiers: Array<[number, number, number, number]> = [
    [9.5, 10.4, 0.2, 0.4],
    [7.8, 8.6, 0.6, 0.4],
    [6.2, 7.0, 1.0, 0.4],
  ]
  for (const [rt, rb, y, h] of tiers) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 8), daisMat)
    t.position.y = y + h / 2 - 0.2
    t.receiveShadow = true
    t.castShadow = true
    dais.add(t)
    // Glowing ember trim ring at each tier lip
    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(rt + 0.05, 0.05, 6, 8),
      new THREE.MeshBasicMaterial({ color: 0xff6a1a }),
    )
    trim.rotation.x = Math.PI / 2
    trim.rotation.z = Math.PI / 8
    trim.position.y = y + h - 0.18
    dais.add(trim)
  }

  // 4 Cardinal stone stairways (dark-tinted castle stairs)
  for (const [dx, dz, rotY] of [
    [1, 0, -Math.PI / 2],
    [-1, 0, Math.PI / 2],
    [0, 1, Math.PI],
    [0, -1, 0],
  ] as Array<[number, number, number]>) {
    const stairs = ctx.cloneAsset('cstairs', 2.4)
    if (stairs) {
      tintObsidianDark(stairs, 0x3d3748)
      stairs.position.set(dx * 10.1, 0.28, dz * 10.1)
      stairs.rotation.y = rotY
      dais.add(stairs)
    } else {
      for (let s = 0; s < 4; s++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 1.15), daisDark)
        step.position.set(dx * (9.9 - s * 1.05), 0.32 + s * 0.24, dz * (9.9 - s * 1.05))
        step.rotation.y = Math.atan2(dx, dz)
        dais.add(step)
      }
    }
  }

  // Dual counter-rotating GLSL rune rings (additive, surge on dais/boss)
  for (const [dir, rr, y] of [
    [1, 6.1, 1.3],
    [-1, 5.4, 1.34],
  ] as Array<[1 | -1, number, number]>) {
    const ringMat = createRuneRingMaterial(ctx.instancer.uniforms.uTime, dir)
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(rr * 2, rr * 2), ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = y
    ring.renderOrder = 3
    dais.add(ring)
    ctx.animatedProps.push({ mesh: ring, kind: 'rune', phase: dir })
  }

  // Central Dragonheart Pedestal & Beacon
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.9, 0.8, 8), daisDark)
  plinth.position.y = 1.6
  plinth.castShadow = true
  dais.add(plinth)
  const heart = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.85, 0),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.15,
      metalness: 0.4,
    }),
  )
  heart.scale.set(0.85, 1.4, 0.85)
  heart.position.y = 2.5
  dais.add(heart)
  ctx.animatedProps.push({ mesh: heart, kind: 'float', baseY: 2.5, phase: 0.5 })
  // Vertical golden-amber energy column fading into the sky
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 1.05, 26, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  beam.position.y = 14.2
  dais.add(beam)

  dais.position.set(cx, cy - 0.02, cz)
  ctx.scene.add(dais)

  // ------------------------------------------------------------------
  // 6) Six Towering Flaming Obsidian Obelisks (r = 8.8, two broken)
  // ------------------------------------------------------------------
  const obAngles = [45, 105, 165, 225, 285, 345].map((d) => (d * Math.PI) / 180)
  obAngles.forEach((ang, i) => {
    const ox = cx + Math.cos(ang) * 8.8
    const oz = cz + Math.sin(ang) * 8.8
    const oy = getTerrainHeight(ox, oz)
    const broken = i === 1 || i === 4
    const pil = ctx.cloneAsset('pillar', broken ? 3.0 : 3.4)
    const og = new THREE.Group()
    og.position.set(ox, oy - 0.15, oz)
    if (pil) {
      tintObsidianDark(pil, 0x3a3444)
      const bb = new THREE.Box3().setFromObject(pil)
      const h = bb.max.y - bb.min.y
      pil.position.y = -bb.min.y
      og.add(pil)
      // Glowing vertical rune strips on intact obelisks
      if (!broken) {
        const stripMat = new THREE.MeshBasicMaterial({
          color: 0xff6a1a,
          transparent: true,
          opacity: 0.85,
        })
        for (const face of [0, Math.PI / 2]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, h * 0.55, 0.08), stripMat)
          strip.position.set(Math.sin(face) * 0.55, h * 0.42, Math.cos(face) * 0.55)
          strip.rotation.y = face
          og.add(strip)
        }
        // Flaming brazier crowning the obelisk (child of the obelisk group)
        og.add(buildFlamingBrazier(ctx, 0, h + 0.15, 0, 0.85))
      }
      if (broken) {
        og.rotation.z = i === 1 ? 0.42 : -0.38
        og.position.y = oy - 0.7
      }
    } else {
      const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 6.2, 6), daisMat)
      ob.position.y = 3.1
      og.add(ob)
      if (!broken) {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 3.4, 0.1),
          new THREE.MeshBasicMaterial({ color: 0xff6a1a }),
        )
        strip.position.set(0.6, 2.6, 0)
        og.add(strip)
      }
    }
    ctx.scene.add(og)
    ctx.addObstacle(ox, oz, 1.15)
  })

  // ------------------------------------------------------------------
  // 7) Rising ember particles strictly above the carved lava basins
  // ------------------------------------------------------------------
  const emberCount = 260
  const emberPos = new Float32Array(emberCount * 3)
  let ei = 0
  let guard = 0
  while (ei < emberCount && guard++ < emberCount * 30) {
    const b = CALDERA_LAVA_BASINS[ei % CALDERA_LAVA_BASINS.length]
    const a = ctx.noise.srand() * Math.PI * 2
    const rr = Math.sqrt(ctx.noise.srand()) * b.r * 0.85
    const x = b.x + Math.cos(a) * rr
    const z = b.z + Math.sin(a) * rr
    if (getTerrainHeight(x, z) > CALDERA_LAVA_Y - 0.05) continue
    emberPos[ei * 3] = x
    emberPos[ei * 3 + 1] = ctx.noise.srange(-1.55, -0.35)
    emberPos[ei * 3 + 2] = z
    ei++
  }
  const emberGeo = new THREE.BufferGeometry()
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3))
  emberGeo.setDrawRange(0, ei)
  const embers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: 0xff8a3c,
      size: 0.22,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  )
  embers.frustumCulled = false
  ctx.scene.add(embers)
  ctx.animatedProps.push({ mesh: embers, kind: 'embers' })

  // ------------------------------------------------------------------
  // 8) Volcanic Point Lights — altar center + two hovering over lava basins
  // ------------------------------------------------------------------
  const mkVolcanoLight = (x: number, y: number, z: number, intensity: number, phase: number) => {
    const l = new THREE.PointLight(0xff6a1a, intensity, 28, 1.6)
    l.position.set(x, y, z)
    l.userData.baseI = intensity
    if (ctx.addChunkObject) ctx.addChunkObject(l, x, z)
    else ctx.scene.add(l)
    ctx.animatedProps.push({ mesh: l, kind: 'light', phase })
  }
  mkVolcanoLight(cx, cy + 7.5, cz, 90, 0.4)
  mkVolcanoLight(CALDERA_LAVA_BASINS[0].x, CALDERA_LAVA_Y + 3.2, CALDERA_LAVA_BASINS[0].z, 70, 1.7)
  mkVolcanoLight(CALDERA_LAVA_BASINS[1].x, CALDERA_LAVA_Y + 3.2, CALDERA_LAVA_BASINS[1].z, 70, 3.1)

  // ------------------------------------------------------------------
  // Landmark label + boss summon hook
  // ------------------------------------------------------------------
  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'แท่น Wyvern (Ashen Caldera)',
    action: 'อัญเชิญบอส (3 Phases)',
    hotkey: 'E',
    pos: new THREE.Vector3(cx, cy + 5.2, cz),
    radius: 8.5,
    softRadius: 18,
    clickRadius: 14,
    hitRoot: dais,
    onInteract: () => ctx.trySummonBoss(),
  })
}

/**
 * Zone 5: The Obsidian Frontier (High-Risk Extraction Zone, x < -46, z <= -14)
 * Built with dark-obsidian tinted Castle Kit ruins, cliff ridges, and glowing void spores.
 */
export function buildObsidianFrontier(ctx: WorldBuilderContext): void {
  const tintObsidian = (obj: THREE.Object3D) => {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone() as THREE.MeshStandardMaterial
      if (mat.color) mat.color.setHex(0x53486e)
      mat.roughness = 0.72
      if (mat.emissive) {
        mat.emissive.setHex(0x2e1065)
        mat.emissiveIntensity = 0.14
      }
      mesh.material = mat
    })
  }

  const placeRuinedPiece = (key: PropAssetKey, x: number, z: number, rotY: number, scale: number, obR = 1.4) => {
    const m = ctx.cloneAsset(key, scale)
    if (!m) return
    tintObsidian(m)
    m.position.set(x, getTerrainHeight(x, z) - 0.15, z)
    m.rotation.y = rotY
    ctx.scene.add(m)
    if (obR > 0) ctx.addObstacle(x, z, obR)
  }

  // 1) Outer Bastion Checkpoint (-206, -96) — aligned with West Bridge road
  placeRuinedPiece('cgate', -206, -96, 0, 2.6, 0)
  placeRuinedPiece('ctower_mid_win', -212, -96, 0.2, 2.4, 2.0)
  placeRuinedPiece('ctower_mid_win', -200, -96, -0.2, 2.4, 2.0)
  placeRuinedPiece('cwall_half', -217, -98, 0.3, 2.2, 1.3)
  placeRuinedPiece('cwall_half', -195, -98, -0.3, 2.2, 1.3)
  for (const sx of [-4.2, 4.2]) {
    const lan = ctx.cloneAsset('lantern', 1.8)
    if (lan) {
      lan.position.set(-206 + sx, getTerrainHeight(-206 + sx, -92.5), -92.5)
      ctx.scene.add(lan)
    }
  }

  // 2) The Hollow Keep — aligned with Heightmap flat keep dais (HOLLOW_KEEP_CENTER)
  const kx = HOLLOW_KEEP_CENTER.x
  const kz = HOLLOW_KEEP_CENTER.z
  placeRuinedPiece('ctower_mid_win', kx - 12, kz - 10, 0.4, 2.6, 2.2)
  placeRuinedPiece('ctower_mid_win', kx + 12, kz - 10, -0.4, 2.6, 2.2)
  placeRuinedPiece('cwall_corner', kx - 12, kz + 10, Math.PI / 2, 2.5, 1.8)
  placeRuinedPiece('cwall_corner', kx + 12, kz + 10, 0, 2.5, 1.8)
  placeRuinedPiece('cwall_half', kx, kz - 12, 0, 2.6, 1.6)
  placeRuinedPiece('cflag_banner', kx - 8, kz + 8, 0.3, 2.4, 0)
  placeRuinedPiece('cflag_banner', kx + 8, kz + 8, -0.3, 2.4, 0)

  // 3) Outer NW Cliff Wall framing the Abyssal Ridge (scaled for 960x960)
  const nwCliffs: Array<[number, number, number]> = [
    [-342, -138, 7.4],
    [-354, -208, 8.2],
    [-336, -276, 8.6],
    [-286, -328, 8.8],
    [-216, -346, 8.0],
    [-144, -334, 7.4],
  ]
  nwCliffs.forEach(([x, z, s], i) => {
    plantRock(ctx, x, z, s, 3 + (i % 3), i * 0.6, 0x7d7099)
  })

  // 4) Glowing violet void-spore mushrooms across full Zone 8
  const sporeMat = new THREE.MeshBasicMaterial({ color: 0xc084fc })
  for (let i = 0; i < 64; i++) {
    const sx = -112 - ((i * 37) % 248)
    const sz = -52 - ((i * 53) % 276)
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.36, 6, 5), sporeMat)
    cap.position.set(sx, getTerrainHeight(sx, sz) + 0.25, sz)
    if (ctx.addChunkObject) ctx.addChunkObject(cap, sx, sz)
    else ctx.scene.add(cap)
  }

  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'The Hollow Keep (Zone 8)',
    pos: new THREE.Vector3(kx, getTerrainHeight(kx, kz) + 5.2, kz),
    softRadius: 22,
  })
}

/**
 * Zone 2: Sunlit Coast & Smuggler's Cove (Southern beaches, pirate cove, wooden dock & Captain Dreadtide's stronghold)
 */
export function buildSunlitCoast(ctx: WorldBuilderContext): void {
  const cx = -10
  const cz = 336
  const cy = getTerrainHeight(cx, cz)

  // 1) Smuggler's Cove Pirate Camp (tents, campfire, supply carts, lanterns, wooden palisade)
  buildGoblinCamp(ctx, cx - 22, cz - 26, { rot: 0.4, largeTent: true, phase: 0.8 })
  buildGoblinCamp(ctx, cx + 28, cz - 14, { rot: -0.9, largeTent: false, phase: 2.1 })

  // 2) Captain Dreadtide's Coastal Dock & Watchtower overlooking the southern ocean
  const dockGroup = new THREE.Group()
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x8b6239, roughness: 0.85, flatShading: true })
  const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.45, 16), plankMat)
  deck.position.set(0, 0.6, 4)
  deck.castShadow = true
  deck.receiveShadow = true
  dockGroup.add(deck)
  for (const px of [-3.2, 3.2]) {
    for (const pz of [-3, 1.5, 6, 10.5]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 2.8, 6), ctx.trunkMat)
      post.position.set(px, -0.3, pz)
      dockGroup.add(post)
    }
  }
  dockGroup.position.set(cx, Math.max(0.15, cy), cz + 12)
  ctx.scene.add(dockGroup)

  const flag = ctx.cloneAsset('cflag_banner', 2.6)
  if (flag) {
    flag.position.set(cx - 4.5, getTerrainHeight(cx - 4.5, cz + 6), cz + 6)
    ctx.scene.add(flag)
  }
  for (const [bx, bz] of [
    [cx - 4.2, cz + 8.5],
    [cx + 4.2, cz + 8.5],
  ]) {
    ctx.scene.add(buildFlamingBrazier(ctx, bx, getTerrainHeight(bx, bz), bz, 0.9))
  }

  // 3) Coastal limestone arches & beach boulders framing the bay
  const coastRocks: Array<[number, number, number]> = [
    [-76, 326, 6.2],
    [-44, 344, 5.4],
    [42, 342, 5.8],
    [82, 318, 6.4],
    [-98, 290, 5.2],
    [96, 286, 5.5],
  ]
  coastRocks.forEach(([x, z, s], i) => {
    plantRock(ctx, x, z, s, 2 + (i % 3), i * 0.7, 0xb8ad96)
  })

  ctx.registerWorldLabel({
    kind: 'landmark',
    title: "Smuggler's Cove (Zone 2)",
    pos: new THREE.Vector3(cx, Math.max(0.5, cy) + 4.8, cz + 8),
    softRadius: 24,
  })
}

/**
 * Zone 4: Sunscarred Badlands (Stepped Sandstone Pyramid, Desert Obelisks & Pharaoh's Colossus Arena)
 */
export function buildSunscarredBadlands(ctx: WorldBuilderContext): void {
  const cx = 302
  const cz = 192
  const cy = getTerrainHeight(cx, cz)

  // 1) Stepped Sandstone Ziggurat / Pharaoh's Pyramid Dais
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xc9965b, roughness: 0.84, flatShading: true })
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.35 })
  const pyr = new THREE.Group()
  const levels: Array<[number, number, number]> = [
    [13.5, 1.4, 0.7],
    [10.2, 1.4, 2.1],
    [7.0, 1.4, 3.5],
    [3.8, 1.2, 4.8],
  ]
  for (const [w, h, y] of levels) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), sandMat)
    tier.position.y = y
    tier.castShadow = true
    tier.receiveShadow = true
    pyr.add(tier)
  }
  const capstone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.8, 4), trimMat)
  capstone.rotation.y = Math.PI / 4
  capstone.position.y = 6.8
  pyr.add(capstone)
  pyr.position.set(cx + 18, getTerrainHeight(cx + 18, cz - 14) - 0.3, cz - 14)
  ctx.scene.add(pyr)
  ctx.addObstacle(cx + 18, cz - 14, 7.2)

  // 2) Ring of 6 Sandstone Obelisks & Twin Braziers framing Pharaoh's Arena
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.3
    const ox = cx + Math.cos(ang) * 14
    const oz = cz + Math.sin(ang) * 14
    const oy = getTerrainHeight(ox, oz)
    const pil = ctx.cloneAsset('pillar', 3.0)
    if (pil) {
      pil.position.set(ox, oy - 0.15, oz)
      ctx.scene.add(pil)
      ctx.addObstacle(ox, oz, 1.1)
    }
    if (i % 2 === 0) {
      ctx.scene.add(buildFlamingBrazier(ctx, ox + Math.cos(ang) * -2.2, oy, oz + Math.sin(ang) * -2.2, 0.95))
    }
  }

  // 3) Badlands Explorer Outpost & Red-Rock Mesas
  buildGoblinCamp(ctx, cx - 44, cz + 26, { rot: 1.1, largeTent: false, phase: 1.4 })
  const mesas: Array<[number, number, number]> = [
    [252, 236, 7.2],
    [288, 258, 7.8],
    [348, 224, 8.4],
    [356, 162, 8.0],
    [324, 128, 7.0],
    [254, 146, 6.4],
  ]
  mesas.forEach(([x, z, s], i) => {
    plantRock(ctx, x, z, s, 3 + (i % 3), i * 0.55, 0xb87444)
  })

  ctx.registerWorldLabel({
    kind: 'landmark',
    title: "Pharaoh's Ruins (Zone 4)",
    pos: new THREE.Vector3(cx, cy + 5.2, cz),
    softRadius: 24,
  })
}

/**
 * Zone 6: Frostpeak Tundra (Frozen Bastion, Glowing Glacier Monoliths & Frostpeak Sovereign Arena)
 */
export function buildFrostpeakTundra(ctx: WorldBuilderContext): void {
  const cx = 316
  const cz = -302
  const cy = getTerrainHeight(cx, cz)

  const tintFrost = (obj: THREE.Object3D) => {
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone() as THREE.MeshStandardMaterial
      if (mat.color) mat.color.setHex(0xbcd8eb)
      mat.roughness = 0.55
      if (mat.emissive) {
        mat.emissive.setHex(0x0284c7)
        mat.emissiveIntensity = 0.16
      }
      mesh.material = mat
    })
  }

  // 1) Frozen Ruined Bastion framing Frostpeak Sovereign's Lair
  const pieces: Array<[PropAssetKey, number, number, number, number, number]> = [
    ['cgate', cx - 14, cz + 18, 0.55, 2.7, 0],
    ['ctower_mid_win', cx - 12, cz - 12, 0.4, 2.6, 2.2],
    ['ctower_mid_win', cx + 14, cz - 10, -0.4, 2.6, 2.2],
    ['cwall_half', cx + 2, cz - 16, 0.1, 2.5, 1.5],
    ['cflag_banner', cx - 8, cz + 12, 0.3, 2.4, 0],
    ['cflag_banner', cx + 8, cz + 12, -0.3, 2.4, 0],
  ]
  for (const [key, x, z, rot, sc, obR] of pieces) {
    const m = ctx.cloneAsset(key, sc)
    if (!m) continue
    tintFrost(m)
    m.position.set(x, getTerrainHeight(x, z) - 0.15, z)
    m.rotation.y = rot
    ctx.scene.add(m)
    if (obR > 0) ctx.addObstacle(x, z, obR)
  }

  // 2) Glowing Cyan Glacier Monoliths ringing the Frostpeak Throne
  const iceMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.75,
    roughness: 0.18,
    metalness: 0.25,
    flatShading: true,
  })
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2
    const mx = cx + Math.cos(ang) * 13.5
    const mz = cz + Math.sin(ang) * 13.5
    const my = getTerrainHeight(mx, mz)
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), iceMat)
    spire.scale.set(0.75, 2.6, 0.75)
    spire.position.set(mx, my + 2.1, mz)
    ctx.scene.add(spire)
    ctx.addObstacle(mx, mz, 1.0)
  }

  // 3) Frostpeak Expedition Camp & Glacier Crags
  buildGoblinCamp(ctx, cx - 44, cz + 42, { rot: -0.5, largeTent: false, phase: 2.6 })
  const crags: Array<[number, number, number]> = [
    [262, -338, 7.6],
    [308, -352, 8.4],
    [358, -334, 8.2],
    [372, -276, 7.8],
    [354, -226, 7.0],
    [266, -244, 6.8],
  ]
  crags.forEach(([x, z, s], i) => {
    plantRock(ctx, x, z, s, 3 + (i % 3), i * 0.65, 0xc8e0f0)
  })

  ctx.registerWorldLabel({
    kind: 'landmark',
    title: 'Frostpeak Citadel (Zone 6)',
    pos: new THREE.Vector3(cx, cy + 5.4, cz),
    softRadius: 24,
  })
}
