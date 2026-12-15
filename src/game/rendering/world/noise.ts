export const SCATTER_SEED = 1337

export interface SeededNoise {
  srand: () => number
  srange: (a: number, b: number) => number
  vnoise: (x: number, z: number) => number
  fbm: (x: number, z: number) => number
}

export function smoothstep(e0: number, e1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

export function createSeededNoise(seed = SCATTER_SEED): SeededNoise {
  let state = seed
  const srand = (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const srange = (a: number, b: number): number => a + srand() * (b - a)
  const lattice = Array.from({ length: 1024 }, () => srand())

  const vnoise = (x: number, z: number): number => {
    const xi = Math.floor(x)
    const zi = Math.floor(z)
    const xf = x - xi
    const zf = z - zi
    const h = (i: number, j: number) =>
      lattice[(Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & 1023]
    const u = xf * xf * (3 - 2 * xf)
    const v = zf * zf * (3 - 2 * zf)
    const a = h(xi, zi)
    const b = h(xi + 1, zi)
    const c = h(xi, zi + 1)
    const d = h(xi + 1, zi + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
  }

  const fbm = (x: number, z: number): number =>
    vnoise(x, z) * 0.65 + vnoise(x * 2.3 + 17, z * 2.3 + 9) * 0.35

  return { srand, srange, vnoise, fbm }
}
