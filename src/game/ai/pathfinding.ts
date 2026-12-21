import { getTerrainHeight, getWalkableHeight } from '@/game/world/Heightmap'
import { WORLD_HALF } from '@/game/world/worldLayout'

/**
 * Grid A* over the static terrain (water, steep cliffs). Used only as a fallback when the
 * local steering in AiController gets stuck, so cost stays tiny: cells are classified lazily
 * and cached, searches are capped, and calls are rate-limited per enemy and globally.
 * Trees/props are ignored here — local steering and resolveCollisions handle those.
 */
const CELL = 3
const N = Math.ceil((WORLD_HALF * 2) / CELL)
const WATER_MIN = -0.1
const SLOPE_MAX = 0.8
const MAX_EXPANSIONS = 2200
/** The goal may be at most this many cells from the search start (~ 150u). */
const MAX_SPAN = 50

// 0 = unknown, 1 = walkable, 2 = blocked
const cellState = new Uint8Array(N * N)

const toCell = (v: number) => Math.floor((v + WORLD_HALF) / CELL)
const toWorld = (c: number) => c * CELL - WORLD_HALF + CELL / 2

function walkable(cx: number, cz: number): boolean {
  if (cx < 0 || cz < 0 || cx >= N || cz >= N) return false
  const k = cz * N + cx
  let s = cellState[k]
  if (s === 0) {
    const x = toWorld(cx)
    const z = toWorld(cz)
    let ok = getWalkableHeight(x, z) > WATER_MIN
    if (ok) {
      const gx = getTerrainHeight(x + 1, z) - getTerrainHeight(x - 1, z)
      const gz = getTerrainHeight(x, z + 1) - getTerrainHeight(x, z - 1)
      ok = Math.hypot(gx, gz) / 2 <= SLOPE_MAX
    }
    s = ok ? 1 : 2
    cellState[k] = s
  }
  return s === 1
}

/** Drop the cached classification (call if terrain generation changes at runtime). */
export function resetPathGrid() {
  cellState.fill(0)
}

/** Straight line between two cells entirely on walkable cells. */
function lineClear(ax: number, az: number, bx: number, bz: number): boolean {
  const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az)) * 2
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    if (!walkable(Math.round(ax + (bx - ax) * t), Math.round(az + (bz - az) * t))) return false
  }
  return true
}

// Binary min-heap on f-score, storing cell indices
class Heap {
  private a: number[] = []
  private f: Float32Array
  constructor(f: Float32Array) {
    this.f = f
  }
  get size() {
    return this.a.length
  }
  push(v: number) {
    const a = this.a
    a.push(v)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.f[a[p]] <= this.f[a[i]]) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop(): number {
    const a = this.a
    const top = a[0]
    const last = a.pop() as number
    if (a.length) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < a.length && this.f[a[l]] < this.f[a[m]]) m = l
        if (r < a.length && this.f[a[r]] < this.f[a[m]]) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}

const gScore = new Float32Array(N * N)
const fScore = new Float32Array(N * N)
const cameFrom = new Int32Array(N * N)
const stamp = new Uint32Array(N * N)
let searchId = 0

export interface PathPoint {
  x: number
  z: number
}

/**
 * Returns smoothed waypoints from (sx,sz) to (tx,tz), or null when there is no route
 * within the search budget (e.g. the target sits on the other island with no bridge).
 */
export function findPath(sx: number, sz: number, tx: number, tz: number): PathPoint[] | null {
  const s0x = toCell(sx)
  const s0z = toCell(sz)
  let g0x = toCell(tx)
  let g0z = toCell(tz)
  if (Math.abs(g0x - s0x) > MAX_SPAN || Math.abs(g0z - s0z) > MAX_SPAN) return null
  // Goal on a blocked cell (player on a ledge): nearest walkable neighbour
  if (!walkable(g0x, g0z)) {
    let found = false
    for (let r = 1; r <= 3 && !found; r++) {
      for (let dz = -r; dz <= r && !found; dz++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (walkable(g0x + dx, g0z + dz)) {
            g0x += dx
            g0z += dz
            found = true
          }
        }
      }
    }
    if (!found) return null
  }
  // Start cell may be a blocked one (hugging a cliff): allow leaving it
  const start = s0z * N + s0x
  const goal = g0z * N + g0x
  if (start === goal) return [{ x: tx, z: tz }]

  searchId++
  const heap = new Heap(fScore)
  gScore[start] = 0
  fScore[start] = Math.hypot(g0x - s0x, g0z - s0z)
  cameFrom[start] = -1
  stamp[start] = searchId
  heap.push(start)
  const closed = new Set<number>()
  let expansions = 0
  let reached = false

  while (heap.size && expansions < MAX_EXPANSIONS) {
    const cur = heap.pop()
    if (closed.has(cur)) continue
    closed.add(cur)
    if (cur === goal) {
      reached = true
      break
    }
    expansions++
    const cx = cur % N
    const cz = (cur / N) | 0
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue
        const nx = cx + dx
        const nz = cz + dz
        if (!walkable(nx, nz)) continue
        // no corner cutting between blocked cells
        if (dx && dz && (!walkable(cx + dx, cz) || !walkable(cx, cz + dz))) continue
        const nk = nz * N + nx
        const ng = gScore[cur] + (dx && dz ? 1.4142 : 1)
        if (stamp[nk] !== searchId || ng < gScore[nk]) {
          stamp[nk] = searchId
          gScore[nk] = ng
          fScore[nk] = ng + Math.hypot(g0x - nx, g0z - nz)
          cameFrom[nk] = cur
          heap.push(nk)
        }
      }
    }
  }
  if (!reached) return null

  const cells: number[] = []
  for (let c = goal; c !== -1; c = cameFrom[c]) cells.push(c)
  cells.reverse()
  // String-pull: keep only cells needed to preserve line of sight
  const out: PathPoint[] = []
  let anchor = 0
  for (let i = 1; i < cells.length; i++) {
    const ax = cells[anchor] % N
    const az = (cells[anchor] / N) | 0
    const bx = cells[i] % N
    const bz = (cells[i] / N) | 0
    if (!lineClear(ax, az, bx, bz)) {
      const p = cells[i - 1]
      out.push({ x: toWorld(p % N), z: toWorld((p / N) | 0) })
      anchor = i - 1
    }
  }
  out.push({ x: tx, z: tz })
  return out
}

// ---------- Per-enemy path following (kept out of EnemyEntity) ----------

interface PathState {
  pts: PathPoint[]
  i: number
  goalX: number
  goalZ: number
  expires: number
  nextTry: number
}

const states = new WeakMap<object, PathState>()
let budgetWindowStart = 0
let budgetUsed = 0
const BUDGET_PER_WINDOW = 3
const WINDOW_MS = 100

/** Request a path for a stuck enemy. Rate-limited; returns true if a path was installed. */
export function requestPath(
  enemy: object,
  now: number,
  x: number,
  z: number,
  goalX: number,
  goalZ: number,
): boolean {
  const prev = states.get(enemy)
  if (prev && now < prev.nextTry) return false
  if (now - budgetWindowStart > WINDOW_MS) {
    budgetWindowStart = now
    budgetUsed = 0
  }
  if (budgetUsed >= BUDGET_PER_WINDOW) return false
  budgetUsed++
  const pts = findPath(x, z, goalX, goalZ)
  if (!pts || pts.length === 0) {
    // No route: stay on local steering and don't retry for a while
    states.set(enemy, { pts: [], i: 0, goalX, goalZ, expires: 0, nextTry: now + 2500 })
    return false
  }
  states.set(enemy, { pts, i: 0, goalX, goalZ, expires: now + 8000, nextTry: now + 1200 })
  return true
}

/**
 * If the enemy has an active path whose goal is still near (goalX, goalZ), returns the
 * current waypoint to steer toward (advancing when reached); otherwise null.
 */
export function currentWaypoint(
  enemy: object,
  now: number,
  x: number,
  z: number,
  goalX: number,
  goalZ: number,
): PathPoint | null {
  const st = states.get(enemy)
  if (!st || st.pts.length === 0) return null
  if (now > st.expires || Math.hypot(goalX - st.goalX, goalZ - st.goalZ) > 12) {
    st.pts = []
    return null
  }
  while (st.i < st.pts.length && Math.hypot(st.pts[st.i].x - x, st.pts[st.i].z - z) < 1.8) st.i++
  if (st.i >= st.pts.length) {
    st.pts = []
    return null
  }
  return st.pts[st.i]
}

export function clearPath(enemy: object) {
  states.delete(enemy)
}
