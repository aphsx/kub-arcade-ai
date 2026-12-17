import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'
import type { ProceduralTextures } from '@/game/assets/textures'
import { BRIDGE_L, BRIDGE_W, BRIDGES } from '@/game/data/zones'
import type { BridgeSpec, RiverPoint } from '@/game/types'
import { smoothstep, type SeededNoise } from './noise'

export const RIVER_COLS = [-1, -0.86, -0.66, -0.36, 0, 0.36, 0.66, 0.86, 1]

export function generateRiverPoints(noise: SeededNoise): RiverPoint[] {
  const curve = new THREE.CatmullRomCurve3(
    [
      [-295, -22],
      [-255, -14],
      [-215, -26],
      [-175, -18],
      [-145, -12],
      [-118, -16], // West Cursed Bridge -> Zone 8 Obsidian
      [-86, -24],
      [-54, -15],
      [-28, -10],
      [-8, -14], // Central Stone Arch Bridge -> Zone 7 Caldera
      [22, -22],
      [52, -14],
      [78, -10],
      [102, -18], // East Timber/Ice Bridge -> Zones 5-6
      [136, -26],
      [172, -16],
      [212, -10],
      [252, -18],
      [295, -24],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  )

  const pts = curve.getSpacedPoints(560)
  let len = 0
  return pts.map((p, i) => {
    if (i) len += p.distanceTo(pts[i - 1])
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const tx = b.x - a.x
    const tz = b.z - a.z
    const tl = Math.hypot(tx, tz)
    const nearBridge = Math.min(...BRIDGES.map((br) => Math.hypot(p.x - br.x, p.z - br.z)))
    let hw = 3.2 + 3.1 * noise.vnoise(i * 0.035, 7.7)
    hw += (3.2 - hw) * smoothstep(13, 5, nearBridge)
    const bank = (side: number) =>
      hw * (1 + 0.22 * (noise.vnoise(i * 0.16, side) - 0.5) * smoothstep(5, 11, nearBridge))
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
  if (z < -54 || z > 24) return 99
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

export function buildBridgeMesh(
  b: BridgeSpec,
  textures: ProceduralTextures,
  noise: SeededNoise,
  cloneAsset: (key: PropAssetKey, scale?: number) => THREE.Object3D | null,
): THREE.Group {
  const g = new THREE.Group()
  const stone = b.style === 'stone'
  const L = BRIDGE_L
  const W = BRIDGE_W

  const deckMat = stone
    ? new THREE.MeshStandardMaterial({ map: textures.stone, color: 0x9aa3ad, roughness: 0.9 })
    : new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.9, flatShading: true })
  const railMat = stone
    ? new THREE.MeshStandardMaterial({ map: textures.stone, color: 0x7f8891, roughness: 0.9 })
    : new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9, flatShading: true })

  const archY = (t: number) => 0.16 + 0.3 * (1 - 4 * t * t)
  const tilt = (t: number) => -Math.atan((-2.4 * t) / L)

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

  const n = stone ? 9 : 17
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5
    box(
      W * noise.srange(0.95, 1.02),
      stone ? 0.3 : 0.14,
      (L / n) * (stone ? 0.97 : 0.8),
      deckMat,
      noise.srange(-0.07, 0.07),
      archY(t),
      t * L,
      tilt(t),
      noise.srange(-0.035, 0.035),
    )
  }

  const seg = 5
  for (const side of [-1, 1]) {
    const x = side * (W / 2 + 0.12)
    for (let i = 0; i < seg; i++) {
      const t = (i + 0.5) / seg - 0.5
      if (stone) {
        box(0.38, 0.55, (L / seg) * 1.01, railMat, x, archY(t) + 0.3, t * L, tilt(t))
      } else {
        box(0.12, 0.12, (L / seg) * 1.02, railMat, x, archY(t) + 0.85, t * L, tilt(t))
      }
    }
    if (!stone) {
      for (let i = 0; i <= seg; i++) {
        const t = i / seg - 0.5
        box(0.24, 1.0, 0.24, railMat, x, archY(t) + 0.4, t * L, 0, noise.srange(-0.2, 0.2))
      }
    }
    for (const end of [-1, 1]) {
      const r = cloneAsset(noise.srand() < 0.5 ? 'rock_a' : 'rock_c', noise.srange(0.9, 1.3))
      if (r) {
        r.position.set(x + side * 0.5, 0, end * (L / 2 - 0.6))
        r.rotation.y = noise.srand() * 6.28
        g.add(r)
      }
    }
  }

  g.position.set(b.x, 0, b.z)
  g.rotation.y = b.rot
  return g
}
