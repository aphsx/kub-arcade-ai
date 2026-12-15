import * as THREE from 'three'
import { CLEARINGS, ROADS, WORLD_HALF, ZONES } from '@/game/data/zones'
import type { ResourceNode, TreasureChest } from '@/game/types'
import { buildStylizedTree, plantBush, type WorldBuilderContext } from './biomes'
import { smoothstep } from './noise'
import { buildWaterGeometry, riverEdgeDistance } from './river'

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

interface PoolInfo {
  x: number
  z: number
  r: number
}

export function growWilds(
  ctx: WorldBuilderContext,
  renderer: THREE.WebGLRenderer,
  resourceNodes: ResourceNode[],
  treasureChests: TreasureChest[],
): THREE.CanvasTexture | null {
  const { noise, river, worldObstacles } = ctx
  const pools: PoolInfo[] = []

  const inLandmark = (x: number, z: number, pad: number): boolean =>
    Math.abs(x) > WORLD_HALF - 3 ||
    Math.abs(z) > WORLD_HALF - 3 ||
    (x > -21 - pad && x < 21 + pad && z > 20 - pad && z < 60 + pad) ||
    riverEdgeDistance(river, x, z) < 1.2 + pad ||
    Math.hypot(x + 14, z + 45) < 26 + pad ||
    Math.hypot(x + 42, z - 18) < 21 + pad ||
    (x > 18 - pad && x < 66 + pad && z > -53 - pad && z < -22 + pad)

  const isClear = (x: number, z: number, pad: number): boolean =>
    !(
      inLandmark(x, z, pad) ||
      roadDist(x, z) < 1.4 + pad ||
      CLEARINGS.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + pad) ||
      ZONES.some((zn) => Math.hypot(x - zn.spawn.x, z - zn.spawn.z) < 5 + pad) ||
      worldObstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 1.2 + pad) ||
      resourceNodes.some((n) => Math.hypot(x - n.x, z - n.z) < 2.4 + pad) ||
      treasureChests.some((c) => Math.hypot(x - c.x, z - c.z) < 2.4 + pad)
    )

  const forestDensity = (x: number, z: number): number => {
    let d = noise.fbm(x * 0.05, z * 0.05)
    d += (noise.vnoise(x * 0.22 + 40, z * 0.22 + 40) - 0.5) * 0.16
    d -= 0.3 * Math.exp(-roadDist(x, z) / 3.5)
    d += 0.16 * Math.exp(-Math.max(0, riverEdgeDistance(river, x, z)) / 4)
    for (const p of pools) {
      d += 0.12 * Math.exp(-Math.max(0, Math.hypot(x - p.x, z - p.z) - p.r) / 4)
    }
    if (x > 22 && z > -8) d += 0.07
    return d
  }

  // 1) Organic Water Pools
  const RINGS = [0, 0.25, 0.45, 0.6, 0.72, 0.82, 0.9, 0.96, 1]
  for (let gx = -WORLD_HALF; gx < WORLD_HALF; gx += 7) {
    for (let gz = -WORLD_HALF; gz < WORLD_HALF; gz += 7) {
      const x = gx + noise.srand() * 7
      const z = gz + noise.srand() * 7
      const r = noise.srange(2.2, 4.0)
      if (noise.fbm(x * 0.045 + 300, z * 0.045 + 300) < 0.6 || noise.srand() < 0.35) continue
      if (pools.some((p) => Math.hypot(x - p.x, z - p.z) < 14) || !isClear(x, z, r + 2)) continue

      const sx = noise.srange(0.75, 1.35)
      const ax = r * sx
      const az = r / sx
      const rot = noise.srand() * Math.PI
      const k = [
        noise.srange(0.08, 0.16),
        noise.srand() * 6,
        noise.srange(0.05, 0.1),
        noise.srand() * 6,
        noise.srange(0.02, 0.05),
        noise.srand() * 6,
      ]
      const wob = (a: number) =>
        1 +
        k[0] * Math.sin(a * 2 + k[1]) +
        k[2] * Math.sin(a * 3 + k[3]) +
        k[4] * Math.sin(a * 7 + k[5])

      const pool = new THREE.Mesh(
        buildWaterGeometry(41, RINGS.length, (i, j) => {
          const a = (i / 40) * Math.PI * 2
          const f = wob(a) * RINGS[j]
          const lx = Math.cos(a) * ax * f
          const lz = Math.sin(a) * az * f
          const wx = x + lx * Math.cos(rot) - lz * Math.sin(rot)
          const wz = z + lx * Math.sin(rot) + lz * Math.cos(rot)
          return [wx, wz, 1 - RINGS[j], wx / 6, wz / 6]
        }),
        ctx.waterMat,
      )
      pool.position.y = 0.06
      pool.receiveShadow = true
      ctx.scene.add(pool)
      pools.push({ x, z, r: Math.max(ax, az) })

      const long = ax > az ? [Math.cos(rot), Math.sin(rot)] : [-Math.sin(rot), Math.cos(rot)]
      const reach = Math.abs(ax - az)
      const thin = Math.min(ax, az)
      for (const t of [-1, 0, 1]) {
        ctx.addObstacle(x + long[0] * t * reach, z + long[1] * t * reach, thin * 0.9)
      }

      const shore = (a: number, out: number): [number, number] => {
        const t = a - rot
        const rr = (out * wob(t)) / Math.hypot(Math.cos(t) / ax, Math.sin(t) / az)
        return [x + Math.cos(a) * rr, z + Math.sin(a) * rr]
      }
      const arc = noise.srand() * Math.PI * 2
      for (let i = 0, n = 3 + Math.floor(noise.srand() * 4); i < n; i++) {
        const [bx, bz] = shore(arc + noise.srange(-1.0, 1.0), noise.srange(1.05, 1.3))
        plantBush(ctx, bx, bz, noise.srange(1.0, 1.6), 1 + 2 * Math.floor(noise.srand() * 3))
      }
      for (let i = 0, n = 2 + Math.floor(noise.srand() * 3); i < n; i++) {
        const [sx2, sz2] = shore(arc + Math.PI + noise.srange(-0.9, 0.9), noise.srange(0.95, 1.1))
        const st = ctx.cloneAsset(noise.srand() < 0.5 ? 'rock_a' : 'rock_c', noise.srange(0.45, 0.85))
        if (st) {
          st.position.set(sx2, 0, sz2)
          st.rotation.y = noise.srand() * 6.28
          ctx.scene.add(st)
        }
      }
    }
  }

  // 2) Trees & Undergrowth
  const CELL = 2.4
  for (let gx = -WORLD_HALF; gx < WORLD_HALF; gx += CELL) {
    for (let gz = -WORLD_HALF; gz < WORLD_HALF; gz += CELL) {
      const x = gx + noise.srand() * CELL
      const z = gz + noise.srand() * CELL
      const p = smoothstep(0.5, 0.68, forestDensity(x, z))
      const roll = noise.srand()
      if ((roll < p || roll > 0.993) && isClear(x, z, 0.3)) {
        const species = Math.floor(noise.fbm(x * 0.045 + 200, z * 0.045 + 200) * 16 + noise.srand() * 2.5)
        const autumn = noise.fbm(x * 0.035 + 500, z * 0.035 + 500) > 0.63 && noise.srand() < 0.75
        buildStylizedTree(ctx, x, z, 0.8 + 0.35 * p, autumn, species)
      } else if (p > 0.08 && p < 0.6 && noise.srand() < 0.22 && isClear(x, z, -0.6)) {
        plantBush(ctx, x, z, noise.srange(1.2, 2.1), Math.floor(noise.srand() * 8))
      }
    }
  }

  // 3) Ground Decal Painting
  return paintGround(ctx, renderer, pools, forestDensity)
}

function paintGround(
  ctx: WorldBuilderContext,
  renderer: THREE.WebGLRenderer,
  pools: PoolInfo[],
  forestDensity: (x: number, z: number) => number,
): THREE.CanvasTexture | null {
  const S = 2048
  const W = WORLD_HALF * 2
  const k = S / W
  const px = (v: number) => (v + WORLD_HALF) * k
  const mk = () => {
    const c = document.createElement('canvas')
    c.width = S
    c.height = S
    return c
  }
  const blob = (
    c2d: CanvasRenderingContext2D,
    x: number,
    z: number,
    r: number,
    rgb: string,
    a: number,
  ) => {
    const X = px(x)
    const Y = px(z)
    const R = r * k
    const g = c2d.createRadialGradient(X, Y, 0, X, Y, R)
    g.addColorStop(0, `rgba(${rgb},${a})`)
    g.addColorStop(0.55, `rgba(${rgb},${a * 0.75})`)
    g.addColorStop(1, `rgba(${rgb},0)`)
    c2d.fillStyle = g
    c2d.fillRect(X - R, Y - R, R * 2, R * 2)
  }

  const out = mk()
  const octx = out.getContext('2d')
  const mask = mk()
  const mctx = mask.getContext('2d')
  if (!octx || !mctx) return null

  const { noise, river, textures } = ctx
  for (let x = -WORLD_HALF; x < WORLD_HALF; x += 1.3) {
    for (let z = -WORLD_HALF; z < WORLD_HALF; z += 1.3) {
      const jx = x + noise.srand() * 1.3
      const jz = z + noise.srand() * 1.3
      const f =
        smoothstep(0.42, 0.7, forestDensity(jx, jz)) *
        smoothstep(WORLD_HALF - 1, WORLD_HALF - 6, Math.max(Math.abs(jx), Math.abs(jz)))
      if (f > 0.02) blob(octx, jx, jz, 2.4, '52,62,28', 0.28 * f)

      let w = noise.fbm(jx * 0.11 + 700, jz * 0.11 + 700) - 0.25 * f
      const rd = roadDist(jx, jz)
      // Soft dirt trails (no rectangular road meshes) — same language as goblin clearings
      if (rd < 3.4) {
        const trail =
          Math.exp(-rd / 1.15) * (0.72 + noise.vnoise(jx * 0.55, jz * 0.55) * 0.55)
        w += 0.62 * trail
      }
      for (const [cx, cz, r] of CLEARINGS) {
        const d = Math.hypot(jx - cx, jz - cz)
        // Wobbly edge so clearings don't read as hard circles
        const edge = r * (0.88 + noise.vnoise(jx * 0.35 + 9, jz * 0.35 + 9) * 0.22)
        w += 0.38 * smoothstep(edge, edge * 0.28, d)
      }
      for (const p of pools) {
        w += 0.4 * smoothstep(p.r + 2.2, p.r, Math.hypot(jx - p.x, jz - p.z))
      }
      const re = riverEdgeDistance(river, jx, jz)
      if (re < 3.2) {
        w += 0.5 * smoothstep(3.2, 0.2, re) * (0.6 + noise.vnoise(jx * 0.4, jz * 0.4) * 0.8)
      }
      // Boss ash tint under the dirt mask weight near sanctum
      const bossD = Math.hypot(jx + 14, jz + 45)
      if (bossD < 18) w += 0.18 * smoothstep(18, 6, bossD)

      if (w > 0.58) {
        blob(mctx, jx, jz, 1.05 + (w - 0.58) * 5.5, '255,255,255', Math.min(1, (w - 0.58) * 5.2))
      }
    }
  }

  const dirtImg = textures.dirt.image as CanvasImageSource | undefined
  if (dirtImg) {
    const pat = mctx.createPattern(dirtImg, 'repeat')
    if (pat) {
      if (typeof DOMMatrix !== 'undefined') {
        pat.setTransform(new DOMMatrix().scale(0.37))
      }
      mctx.globalCompositeOperation = 'source-in'
      mctx.fillStyle = pat
      mctx.fillRect(0, 0, S, S)
      octx.drawImage(mask, 0, 0)
    }
  }

  for (const p of pools) blob(octx, p.x, p.z, p.r + 0.9, '74,58,36', 0.7)
  for (const p of river) {
    for (const sd of [-1, 1]) {
      const hw = sd < 0 ? p.hwL : p.hwR
      blob(octx, p.x + p.nx * sd * hw, p.z + p.nz * sd * hw, 1.5, '70,56,36', 0.22)
    }
  }

  // Soft ash soil in Wyvern Sanctum (replaces hard volcanic disc)
  blob(octx, -14, -45, 17, '48,34,30', 0.42)
  blob(octx, -10, -40, 9, '56,38,32', 0.28)
  blob(octx, -18, -48, 8, '42,30,28', 0.26)

  const tex = new THREE.CanvasTexture(out)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const decal = new THREE.Mesh(
    new THREE.PlaneGeometry(W, W),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1 }),
  )
  decal.rotation.x = -Math.PI / 2
  decal.position.y = 0.01
  decal.receiveShadow = true
  ctx.scene.add(decal)
  return tex
}
