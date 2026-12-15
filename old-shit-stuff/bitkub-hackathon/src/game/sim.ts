// Deterministic game simulation: fixed TICK, seeded RNG, no Math.random. Knows nothing about rendering.
import {
  MAP, SEED, TICK, BUILD_PHASE_S, WAVE_GAP_S, WAVE_WARN_S, WAVES, STOCKS, START, BUILDINGS, CLASSES, ZOMBIES,
  ZOMBIE_SIGHT, BUILD_RANGE, SIGHT, ROAMER_CAMPS, ROAMERS_PER_CAMP, BARRACKS_UPGRADE,
  type Stock, type Cap, type Terrain, type BuildingKind, type ClassKind, type ZombieKind,
} from "./config";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A Variant in the Loadout: stat multipliers for every soldier of its Class (see ADR 0001). */
export interface VariantMods { hp: number; dmg: number; rate: number; range: number; color?: number; name?: string }
export type Loadout = Partial<Record<ClassKind, VariantMods>>;

export interface Building {
  id: number; kind: BuildingKind; x: number; y: number; hp: number; maxHp: number;
  cooldown: number; queue: ClassKind[]; qTime: number; upgraded: boolean;
}
export interface Unit {
  id: number; cls: ClassKind; x: number; y: number; hp: number; maxHp: number; cooldown: number;
  path: number[]; dmg: number; rate: number; range: number; color: number; facing: number;
}
export interface Zombie {
  id: number; kind: ZombieKind; x: number; y: number; hp: number; cooldown: number;
  mode: "idle" | "hunt" | "horde"; tx: number; ty: number; homeX: number; homeY: number; think: number; facing: number;
}
export interface Tracer { x1: number; y1: number; x2: number; y2: number; ttl: number; flame: boolean }

export type Phase = "build" | "horde" | "victory" | "defeat";
const BLOCKED: Terrain[] = ["water", "rock"];
const NO_BUILD: Terrain[] = ["water", "rock", "forest", "stone", "iron"];
const idx = (x: number, y: number) => y * MAP + x;
const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP && y < MAP;
const EDGES = ["north", "east", "south", "west"] as const;
export type Edge = (typeof EDGES)[number];

export class Game {
  rand = rng(SEED);
  t = 0;
  phase: Phase = "build";
  terrain: Terrain[] = [];
  occ = new Int32Array(MAP * MAP); // building id per tile, 0 = empty
  explored = new Uint8Array(MAP * MAP);
  visible = new Uint8Array(MAP * MAP);
  stock: Record<Stock, number> = { ...START };
  buildings = new Map<number, Building>();
  units: Unit[] = [];
  zombies: Zombie[] = [];
  tracers: Tracer[] = [];
  log: { t: number; msg: string }[] = [];
  kills = 0;
  wavesCleared = 0;
  nextWave = 0;
  waveEdges: Edge[] = [];
  commandId = 0;
  version = { buildings: 0, fog: 0 };
  private flow = new Float32Array(MAP * MAP);
  private flowDirty = true;
  private nextId = 1;
  private fogTimer = 0;
  private bucketHead = new Int32Array(MAP * MAP);
  private bucketNext: Int32Array = new Int32Array(0);

  constructor(public loadout: Loadout = {}) {
    this.genMap();
    const c = MAP / 2 - 1;
    this.commandId = this.place("command", c, c, true)!.id;
    this.waveEdges = WAVES.map(() => EDGES[Math.floor(this.rand() * 4)]);
    this.spawnRoamers();
    for (let i = 0; i < 3; i++) this.spawnUnit("ranger", c + 1 + (i - 1) * 0.6, c + 3.6);
    this.updateFog();
    this.say("Build up before the horde arrives. Explore the fog with Rangers: they're quiet.");
  }

  // ---------- map ----------
  private genMap() {
    const noise = (cells: number, r: () => number) => {
      const g = Array.from({ length: (cells + 1) ** 2 }, r);
      return (x: number, y: number) => {
        const fx = (x / MAP) * cells, fy = (y / MAP) * cells;
        const ix = Math.floor(fx), iy = Math.floor(fy), dx = fx - ix, dy = fy - iy;
        const s = (t: number) => t * t * (3 - 2 * t);
        const v = (i: number, j: number) => g[(iy + j) * (cells + 1) + ix + i];
        const a = v(0, 0) + (v(1, 0) - v(0, 0)) * s(dx), b = v(0, 1) + (v(1, 1) - v(0, 1)) * s(dx);
        return a + (b - a) * s(dy);
      };
    };
    const h = noise(7, this.rand), f = noise(9, this.rand), h2 = noise(17, this.rand);
    const mid = MAP / 2;
    for (let y = 0; y < MAP; y++)
      for (let x = 0; x < MAP; x++) {
        const d = Math.hypot(x - mid, y - mid);
        const e = h(x, y) * 0.75 + h2(x, y) * 0.25;
        let t: Terrain = "grass";
        if (d > 7) {
          if (e < 0.24) t = "water";
          else if (e > 0.76) t = "rock";
          else if (f(x, y) > 0.62) t = "forest";
        }
        this.terrain[idx(x, y)] = t;
      }
    const cluster = (kind: Terrain, n: number, minD: number, maxD: number, size: number) => {
      for (let k = 0; k < n; k++) {
        for (let tries = 0; tries < 200; tries++) {
          const a = this.rand() * Math.PI * 2, r = minD + this.rand() * (maxD - minD);
          const cx = Math.round(mid + Math.cos(a) * r), cy = Math.round(mid + Math.sin(a) * r);
          if (!inMap(cx, cy) || BLOCKED.includes(this.terrain[idx(cx, cy)])) continue;
          for (let i = 0; i < size; i++) {
            const x = cx + Math.round((this.rand() - 0.5) * 3), y = cy + Math.round((this.rand() - 0.5) * 3);
            if (inMap(x, y) && Math.hypot(x - mid, y - mid) > 6) this.terrain[idx(x, y)] = kind;
          }
          break;
        }
      }
    };
    cluster("forest", 3, 8, 12, 12); // guaranteed wood near the start
    cluster("stone", 2, 9, 13, 8);
    cluster("stone", 5, 14, 28, 8);
    cluster("iron", 2, 13, 18, 7);
    cluster("iron", 4, 19, 30, 7);
    cluster("oil", 2, 14, 20, 1);
    cluster("oil", 5, 20, 30, 1);
  }

  private spawnRoamers() {
    const mid = MAP / 2;
    for (let c = 0; c < ROAMER_CAMPS; c++) {
      const a = (c / ROAMER_CAMPS) * Math.PI * 2 + this.rand() * 0.5, r = 16 + this.rand() * 12;
      const cx = mid + Math.cos(a) * r, cy = mid + Math.sin(a) * r;
      for (let i = 0; i < ROAMERS_PER_CAMP; i++) {
        const x = cx + (this.rand() - 0.5) * 5, y = cy + (this.rand() - 0.5) * 5;
        if (!this.walkable(x, y, false)) continue;
        this.spawnZombie(this.rand() < 0.15 ? "runner" : "walker", x, y, "idle");
      }
    }
  }

  // ---------- helpers ----------
  say(msg: string) { this.log.push({ t: this.t, msg }); if (this.log.length > 6) this.log.shift(); }
  terrainAt(x: number, y: number): Terrain { return inMap(x, y) ? this.terrain[idx(x, y)] : "rock"; }
  walkable(fx: number, fy: number, forUnit: boolean) {
    const x = Math.floor(fx), y = Math.floor(fy);
    if (!inMap(x, y) || BLOCKED.includes(this.terrain[idx(x, y)])) return false;
    const b = this.occ[idx(x, y)];
    if (!b) return true;
    return forUnit && this.buildings.get(b)?.kind === "gate";
  }
  buildingAt(x: number, y: number) { return inMap(x, y) ? this.buildings.get(this.occ[idx(Math.floor(x), Math.floor(y))]) : undefined; }

  caps() {
    const give = { workers: 0, food: 0, energy: 0 }, use = { workers: 0, food: 0, energy: 0 };
    for (const b of this.buildings.values()) {
      const d = BUILDINGS[b.kind];
      const running = !d.burns || this.stock[d.burns.res] > 0;
      if (running) for (const k in d.gives) give[k as Cap] += d.gives[k as Cap]!;
      use.workers += d.workers ?? 0; use.food += d.food ?? 0; use.energy += d.energy ?? 0;
    }
    use.workers += this.units.length; use.food += this.units.length;
    for (const b of this.buildings.values()) { use.workers += b.queue.length; use.food += b.queue.length; }
    return { give, use };
  }
  free(cap: Cap) { const c = this.caps(); return c.give[cap] - c.use[cap]; }
  canAfford(cost: Partial<Record<Stock, number>>) { return STOCKS.every((s) => this.stock[s] >= (cost[s] ?? 0)); }
  private pay(cost: Partial<Record<Stock, number>>) { for (const s of STOCKS) this.stock[s] -= cost[s] ?? 0; }

  /** Why a building can't go here, or null if it can. */
  placeError(kind: BuildingKind, x: number, y: number): string | null {
    const d = BUILDINGS[kind];
    for (let j = 0; j < d.size; j++)
      for (let i = 0; i < d.size; i++) {
        const tx = x + i, ty = y + j;
        if (!inMap(tx, ty)) return "Off the map";
        const t = this.terrain[idx(tx, ty)];
        if (d.onTile ? t !== d.onTile : NO_BUILD.includes(t) || t === "oil") return d.onTile ? "Needs an oil seep" : "Can't build on that ground";
        if (this.occ[idx(tx, ty)]) return "Something is already there";
        if (!this.explored[idx(tx, ty)]) return "Explore there first";
      }
    let near = false;
    for (const b of this.buildings.values()) {
      const bd = BUILDINGS[b.kind];
      if (Math.hypot(b.x + bd.size / 2 - (x + d.size / 2), b.y + bd.size / 2 - (y + d.size / 2)) <= BUILD_RANGE + bd.size / 2) { near = true; break; }
    }
    if (!near) return "Too far from your buildings";
    if (!this.canAfford(d.cost)) return "Not enough resources";
    const c = this.caps();
    if ((d.workers ?? 0) > c.give.workers - c.use.workers) return "Not enough Workers: build Shelters";
    if ((d.food ?? 0) > c.give.food - c.use.food) return "Not enough Food: build Farms";
    if ((d.energy ?? 0) > c.give.energy - c.use.energy) return "Not enough Energy: build Generators";
    return null;
  }

  place(kind: BuildingKind, x: number, y: number, free = false): Building | null {
    if (!free && this.placeError(kind, x, y)) return null;
    const d = BUILDINGS[kind];
    if (!free) this.pay(d.cost);
    const b: Building = { id: this.nextId++, kind, x, y, hp: d.hp, maxHp: d.hp, cooldown: 0, queue: [], qTime: 0, upgraded: false };
    this.buildings.set(b.id, b);
    for (let j = 0; j < d.size; j++) for (let i = 0; i < d.size; i++) this.occ[idx(x + i, y + j)] = b.id;
    this.flowDirty = true; this.version.buildings++;
    return b;
  }

  trainError(b: Building, cls: ClassKind): string | null {
    const c = CLASSES[cls];
    if (c.needsUpgrade && !b.upgraded) return "Upgrade the Barracks first";
    if (b.queue.length >= 5) return "Queue full";
    if (!this.canAfford(c.cost)) return "Not enough resources";
    if (this.free("workers") < 1) return "Not enough Workers";
    if (this.free("food") < 1) return "Not enough Food";
    return null;
  }
  train(b: Building, cls: ClassKind) {
    if (this.trainError(b, cls)) return;
    this.pay(CLASSES[cls].cost);
    if (!b.queue.length) b.qTime = CLASSES[cls].trainS;
    b.queue.push(cls);
  }
  upgrade(b: Building) {
    if (b.upgraded || !this.canAfford(BARRACKS_UPGRADE)) return;
    this.pay(BARRACKS_UPGRADE); b.upgraded = true; this.say("Barracks upgraded: Snipers and Flamers unlocked.");
  }
  demolish(b: Building) { if (b.kind !== "command") this.removeBuilding(b, false); }

  private removeBuilding(b: Building, overrun: boolean) {
    const d = BUILDINGS[b.kind];
    for (let j = 0; j < d.size; j++) for (let i = 0; i < d.size; i++) this.occ[idx(b.x + i, b.y + j)] = 0;
    this.buildings.delete(b.id);
    this.flowDirty = true; this.version.buildings++;
    if (!overrun) return;
    // Infection: an overrun building releases zombies (They Are Billions-style cascade).
    for (let i = 0; i < d.infect; i++) this.spawnZombie("walker", b.x + this.rand() * d.size, b.y + this.rand() * d.size, "horde");
    if (d.infect) this.say(`${d.name} was overrun: ${d.infect} more zombies!`);
    if (b.id === this.commandId) { this.phase = "defeat"; this.say("The Command Center fell."); }
  }

  spawnUnit(cls: ClassKind, x: number, y: number) {
    const c = CLASSES[cls], v = this.loadout[cls];
    const u: Unit = {
      id: this.nextId++, cls, x, y, hp: c.hp * (v?.hp ?? 1), maxHp: c.hp * (v?.hp ?? 1), cooldown: 0, path: [],
      dmg: c.dmg * (v?.dmg ?? 1), rate: c.rate * (v?.rate ?? 1), range: c.range * (v?.range ?? 1), color: v?.color ?? c.color, facing: 0,
    };
    this.units.push(u);
    return u;
  }
  spawnZombie(kind: ZombieKind, x: number, y: number, mode: Zombie["mode"]) {
    this.zombies.push({ id: this.nextId++, kind, x, y, hp: ZOMBIES[kind].hp, cooldown: 0, mode, tx: x, ty: y, homeX: x, homeY: y, think: this.rand(), facing: 0 });
  }

  /** Move order: BFS path on walkable tiles, units spread around the target. */
  order(ids: number[], tx: number, ty: number) {
    const sel = this.units.filter((u) => ids.includes(u.id));
    sel.forEach((u, i) => {
      const ring = Math.ceil(Math.sqrt(i));
      const a = i * 2.4;
      const gx = Math.floor(tx + (i ? Math.cos(a) * ring * 0.7 : 0)), gy = Math.floor(ty + (i ? Math.sin(a) * ring * 0.7 : 0));
      u.path = this.pathTo(Math.floor(u.x), Math.floor(u.y), gx, gy);
    });
  }
  private pathTo(sx: number, sy: number, gx: number, gy: number): number[] {
    if (!inMap(gx, gy)) return [];
    const prev = new Int32Array(MAP * MAP).fill(-1);
    const start = idx(sx, sy), goal = idx(gx, gy);
    const q = [start]; prev[start] = start;
    let best = start, bestD = Infinity;
    for (let h = 0; h < q.length; h++) {
      const cur = q[h], cx = cur % MAP, cy = (cur / MAP) | 0;
      const d = Math.abs(cx - gx) + Math.abs(cy - gy);
      if (d < bestD) { bestD = d; best = cur; }
      if (cur === goal) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, n = idx(nx, ny);
        if (inMap(nx, ny) && prev[n] < 0 && this.walkable(nx, ny, true)) { prev[n] = cur; q.push(n); }
      }
    }
    const path: number[] = [];
    for (let c = best; c !== start; c = prev[c]) path.push(c);
    return path.reverse();
  }

  // ---------- step ----------
  step() {
    if (this.phase === "victory" || this.phase === "defeat") return;
    this.t += TICK;
    if (this.flowDirty) this.buildFlow();
    this.economy();
    this.waves();
    this.buildBuckets();
    this.stepUnits();
    this.stepBuildings();
    this.stepZombies();
    for (const tr of this.tracers) tr.ttl -= TICK;
    this.tracers = this.tracers.filter((t) => t.ttl > 0);
    if ((this.fogTimer -= TICK) <= 0) { this.fogTimer = 0.25; this.updateFog(); }
  }

  private economy() {
    const { give, use } = this.caps();
    const energyEff = use.energy ? Math.min(1, give.energy / use.energy) : 1;
    const foodEff = use.food ? Math.min(1, give.food / use.food) : 1;
    for (const b of this.buildings.values()) {
      const d = BUILDINGS[b.kind];
      const eff = (d.energy ? energyEff : 1) * (d.food ? foodEff : 1);
      for (const k in d.income) this.stock[k as Stock] += d.income[k as Stock]! * eff * TICK;
      if (d.harvest) {
        let n = 0;
        const r = d.harvest.radius;
        for (let j = -r; j < d.size + r; j++) for (let i = -r; i < d.size + r; i++) if (this.terrainAt(b.x + i, b.y + j) === d.harvest.tile) n++;
        this.stock[d.harvest.res] += n * d.harvest.perTile * eff * TICK;
      }
      if (d.burns) this.stock[d.burns.res] = Math.max(0, this.stock[d.burns.res] - d.burns.perS * TICK);
    }
  }

  private waves() {
    if (this.phase === "build" && this.t >= BUILD_PHASE_S) { this.phase = "horde"; this.say("The horde is coming!"); }
    const at = (i: number) => BUILD_PHASE_S + i * WAVE_GAP_S;
    if (this.nextWave < WAVES.length) {
      const due = at(this.nextWave);
      if (this.t >= due - WAVE_WARN_S && this.t - TICK < due - WAVE_WARN_S)
        this.say(`${this.nextWave === WAVES.length - 1 ? "FINAL SWARM" : `Wave ${this.nextWave + 1}`} from the ${this.waveEdges[this.nextWave]} in ${WAVE_WARN_S}s`);
      if (this.t >= due) { this.spawnWave(this.nextWave); this.nextWave++; }
    } else if (this.phase === "horde" && !this.zombies.some((z) => z.mode === "horde")) {
      this.phase = "victory"; this.wavesCleared = WAVES.length; this.say("Victory! The colony survived.");
    }
    if (this.phase === "horde") this.wavesCleared = Math.max(0, this.nextWave - (this.zombies.some((z) => z.mode === "horde") ? 1 : 0));
  }

  /** Seconds until the next Wave arrives (or the horde starts), and which edge. */
  nextWaveInfo() {
    if (this.nextWave >= WAVES.length) return null;
    return { i: this.nextWave, inS: BUILD_PHASE_S + this.nextWave * WAVE_GAP_S - this.t, edge: this.waveEdges[this.nextWave], final: this.nextWave === WAVES.length - 1 };
  }

  private spawnWave(i: number) {
    const [w, r, b] = WAVES[i], edge = this.waveEdges[i];
    const kinds: ZombieKind[] = [...Array(w).fill("walker"), ...Array(r).fill("runner"), ...Array(b).fill("brute")];
    const mid = MAP / 2;
    for (const k of kinds) {
      for (let tries = 0; tries < 30; tries++) {
        const along = mid + (this.rand() - 0.5) * 24, depth = this.rand() * 2;
        const x = edge === "west" ? depth : edge === "east" ? MAP - 1 - depth : along;
        const y = edge === "north" ? depth : edge === "south" ? MAP - 1 - depth : along;
        if (this.walkable(x, y, false) && Number.isFinite(this.flow[idx(Math.floor(x), Math.floor(y))])) { this.spawnZombie(k, x, y, "horde"); break; }
      }
    }
    this.say(i === WAVES.length - 1 ? "The final Swarm is here!" : `Wave ${i + 1} has arrived from the ${edge}!`);
  }

  /** Dijkstra toward the Command Center. Buildings are passable at a cost: zombies chew through walls. */
  private buildFlow() {
    this.flowDirty = false;
    const f = this.flow.fill(Infinity);
    const cc = this.buildings.get(this.commandId);
    if (!cc) return;
    const open: number[] = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { f[idx(cc.x + i, cc.y + j)] = 0; open.push(idx(cc.x + i, cc.y + j)); }
    // ponytail: bucketed queue by integer cost instead of a heap; costs are small integers
    const buckets: number[][] = [open];
    for (let c = 0; c < buckets.length; c++) {
      const bucket = buckets[c];
      if (!bucket) continue;
      for (const cur of bucket) {
        if (f[cur] !== c) continue;
        const cx = cur % MAP, cy = (cur / MAP) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (!inMap(nx, ny)) continue;
          const n = idx(nx, ny);
          if (BLOCKED.includes(this.terrain[n])) continue;
          const cost = c + (this.occ[n] ? 12 : 1);
          if (cost < f[n]) { f[n] = cost; (buckets[cost] ??= []).push(n); }
        }
      }
    }
  }

  private buildBuckets() {
    this.bucketHead.fill(-1);
    if (this.bucketNext.length < this.zombies.length) this.bucketNext = new Int32Array(this.zombies.length * 2);
    this.zombies.forEach((z, i) => {
      const k = idx(Math.max(0, Math.min(MAP - 1, Math.floor(z.x))), Math.max(0, Math.min(MAP - 1, Math.floor(z.y))));
      this.bucketNext[i] = this.bucketHead[k]; this.bucketHead[k] = i;
    });
  }
  private nearestZombie(x: number, y: number, range: number): Zombie | undefined {
    let best: Zombie | undefined, bd = range * range;
    const r = Math.ceil(range);
    for (let j = Math.floor(y) - r; j <= Math.floor(y) + r; j++)
      for (let i = Math.floor(x) - r; i <= Math.floor(x) + r; i++) {
        if (!inMap(i, j)) continue;
        for (let k = this.bucketHead[idx(i, j)]; k >= 0; k = this.bucketNext[k]) {
          const z = this.zombies[k];
          if (z.hp <= 0) continue;
          const d = (z.x - x) ** 2 + (z.y - y) ** 2;
          if (d < bd) { bd = d; best = z; }
        }
      }
    return best;
  }
  private zombiesNear(x: number, y: number, radius: number, fn: (z: Zombie) => void) {
    const r = Math.ceil(radius);
    for (let j = Math.floor(y) - r; j <= Math.floor(y) + r; j++)
      for (let i = Math.floor(x) - r; i <= Math.floor(x) + r; i++) {
        if (!inMap(i, j)) continue;
        for (let k = this.bucketHead[idx(i, j)]; k >= 0; k = this.bucketNext[k]) {
          const z = this.zombies[k];
          if (z.hp > 0 && (z.x - x) ** 2 + (z.y - y) ** 2 <= radius * radius) fn(z);
        }
      }
  }
  /** Gunfire is loud: idle zombies within the radius come to look. */
  private noise(x: number, y: number, radius: number) {
    this.zombiesNear(x, y, radius, (z) => { if (z.mode === "idle") { z.mode = "hunt"; z.tx = x; z.ty = y; } });
  }
  private hit(z: Zombie, dmg: number) {
    if (z.hp <= 0) return;
    z.hp -= dmg;
    if (z.hp <= 0) this.kills++;
    else if (z.mode === "idle") z.mode = "hunt";
  }
  private shoot(fromX: number, fromY: number, z: Zombie, dmg: number, noise: number, splash?: number) {
    if (splash) this.zombiesNear(z.x, z.y, splash, (o) => this.hit(o, dmg));
    else this.hit(z, dmg);
    this.tracers.push({ x1: fromX, y1: fromY, x2: z.x, y2: z.y, ttl: splash ? 0.15 : 0.08, flame: !!splash });
    this.noise(fromX, fromY, noise);
  }

  private stepUnits() {
    for (const u of this.units) {
      u.cooldown -= TICK;
      const target = this.nearestZombie(u.x, u.y, u.range);
      if (target) u.facing = Math.atan2(target.y - u.y, target.x - u.x);
      if (target && u.cooldown <= 0) {
        u.cooldown = 1 / u.rate;
        const c = CLASSES[u.cls];
        this.shoot(u.x, u.y, target, u.dmg, c.noise, c.splash);
      }
      if (u.path.length) {
        const n = u.path[0], nx = (n % MAP) + 0.5, ny = ((n / MAP) | 0) + 0.5;
        const dx = nx - u.x, dy = ny - u.y, d = Math.hypot(dx, dy), s = CLASSES[u.cls].speed * TICK;
        if (!target) u.facing = Math.atan2(dy, dx);
        if (d <= s) { u.x = nx; u.y = ny; u.path.shift(); } else { u.x += (dx / d) * s; u.y += (dy / d) * s; }
      }
    }
    // Soldiers killed by zombies rise as Walkers.
    for (const u of this.units) if (u.hp <= 0) { this.spawnZombie("walker", u.x, u.y, "horde"); this.say(`A ${CLASSES[u.cls].name} was lost and turned.`); }
    this.units = this.units.filter((u) => u.hp > 0);
  }

  private stepBuildings() {
    for (const b of this.buildings.values()) {
      const d = BUILDINGS[b.kind];
      if (d.attack) {
        b.cooldown -= TICK;
        const cx = b.x + 0.5, cy = b.y + 0.5, z = this.nearestZombie(cx, cy, d.attack.range);
        if (z && b.cooldown <= 0) { b.cooldown = 1 / d.attack.rate; this.shoot(cx, cy, z, d.attack.dmg, d.attack.noise); }
      }
      if (b.queue.length && (b.qTime -= TICK) <= 0) {
        const cls = b.queue.shift()!;
        const u = this.spawnUnit(cls, b.x + 1.5, b.y + 3.4);
        u.path = this.pathTo(Math.floor(u.x), Math.floor(u.y), b.x + 1, b.y + 4);
        if (b.queue.length) b.qTime = CLASSES[b.queue[0]].trainS;
      }
    }
  }

  private stepZombies() {
    for (const z of this.zombies) {
      if (z.hp <= 0) continue;
      const def = ZOMBIES[z.kind];
      z.cooldown -= TICK;
      // Fight whatever is in reach: a soldier first, then a building.
      let attacked = false;
      for (const u of this.units) {
        if ((u.x - z.x) ** 2 + (u.y - z.y) ** 2 < 0.55) {
          if (z.cooldown <= 0) { u.hp -= def.dmg; z.cooldown = 1 / def.rate; }
          attacked = true; break;
        }
      }
      if (attacked) continue;
      if ((z.think -= TICK) <= 0) { z.think = 0.5; this.zombieThink(z); }
      if (z.mode === "idle" && Math.hypot(z.tx - z.x, z.ty - z.y) < 0.3) continue;
      let tx = z.tx, ty = z.ty;
      if (z.mode === "horde") {
        // Follow the flow field downhill toward the Command Center.
        const cx = Math.floor(z.x), cy = Math.floor(z.y);
        let best = this.flow[idx(cx, cy)], bx = cx, by = cy;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (!inMap(nx, ny)) continue;
          if (dx && dy && (!this.walkable(cx + dx, cy, false) || !this.walkable(cx, cy + dy, false))) continue;
          const v = this.flow[idx(nx, ny)];
          if (v < best) { best = v; bx = nx; by = ny; }
        }
        tx = bx + 0.5; ty = by + 0.5;
      }
      const dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy) || 1;
      const speed = def.speed * (z.mode === "idle" ? 0.35 : 1) * TICK;
      const nx = z.x + (dx / d) * speed, ny = z.y + (dy / d) * speed;
      z.facing = Math.atan2(dy, dx);
      const blocker = this.buildingAt(nx, ny);
      if (blocker) {
        if (z.cooldown <= 0) {
          z.cooldown = 1 / def.rate; blocker.hp -= def.dmg;
          if (blocker.hp <= 0) this.removeBuilding(blocker, true);
        }
      } else if (this.walkable(nx, ny, false)) { z.x = nx; z.y = ny; }
      else if (this.walkable(nx, z.y, false)) z.x = nx;
      else if (this.walkable(z.x, ny, false)) z.y = ny;
    }
    this.zombies = this.zombies.filter((z) => z.hp > 0);
  }

  private zombieThink(z: Zombie) {
    if (z.mode === "horde") return;
    // Notice nearby soldiers or buildings.
    let bd = ZOMBIE_SIGHT * ZOMBIE_SIGHT, seen: { x: number; y: number } | null = null;
    for (const u of this.units) { const d = (u.x - z.x) ** 2 + (u.y - z.y) ** 2; if (d < bd) { bd = d; seen = u; } }
    if (!seen) {
      const r = ZOMBIE_SIGHT;
      for (let j = -r; j <= r && !seen; j++) for (let i = -r; i <= r; i++) {
        const b = this.buildingAt(z.x + i, z.y + j);
        if (b) { seen = { x: z.x + i, y: z.y + j }; break; }
      }
    }
    if (seen) { z.mode = "hunt"; z.tx = seen.x; z.ty = seen.y; return; }
    if (z.mode === "hunt" && Math.hypot(z.tx - z.x, z.ty - z.y) < 0.8) { z.mode = "idle"; z.homeX = z.x; z.homeY = z.y; }
    if (z.mode === "idle" && this.rand() < 0.15) { z.tx = z.homeX + (this.rand() - 0.5) * 4; z.ty = z.homeY + (this.rand() - 0.5) * 4; }
  }

  private updateFog() {
    this.visible.fill(0);
    const reveal = (x: number, y: number, r: number) => {
      for (let j = Math.floor(y - r); j <= y + r; j++)
        for (let i = Math.floor(x - r); i <= x + r; i++)
          if (inMap(i, j) && (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 <= r * r) { this.visible[idx(i, j)] = 1; this.explored[idx(i, j)] = 1; }
    };
    for (const b of this.buildings.values()) { const s = BUILDINGS[b.kind].size; reveal(b.x + s / 2, b.y + s / 2, SIGHT.building + s / 2); }
    for (const u of this.units) reveal(u.x, u.y, SIGHT.unit);
    this.version.fog++;
  }
}

export { idx, inMap };
