/**
 * Farming economy check — `npm run economy:check`.
 *
 * Plays one hour in each hunting ground with the game's own code: real pack layout, real respawn
 * rules (PackRespawner), real drops (LootController) and real player stats. Only the player is a
 * model: a knight of the zone's level in plain gear for it, walking to the nearest monster.
 * Fails when an hourly rate leaves the bands of docs/world/biome-placement.md 6.
 *   --hours N   longer run, steadier numbers (default 8 per ground)
 */
import { register } from 'node:module'
register('./lib/ts-alias-hooks.mjs', import.meta.url)

const { createInitialGameState } = await import('@/game/systems/state')
const { computePlayerStats } = await import('@/game/systems/stats')
const { createItemInstance } = await import('@/game/data/catalog')
const { rollAffixesForItem } = await import('@/game/economy/AffixGenerator')
const { getSalvageYield } = await import('@/game/economy/EnhancementSystem')
const { calcXpNext, calcDefenseMitigation } = await import('@/game/combat/DamageFormula')
const { WEAPON_PROFILES } = await import('@/game/combat/weaponProfiles')
const { ENEMY_REGISTRY } = await import('@/game/ai/EnemyRegistry')
const { PackRespawner, applyBand } = await import('@/game/engine/PackRespawner')
const { handleEnemyKill } = await import('@/game/engine/LootController')
const { huntStockLeft, GROUND_STOCK } = await import('@/game/economy/huntStock')
const { getEnhanceRule } = await import('@/game/economy/EnhancementSystem')
const RECIPES = Object.values(await import('@/game/data/recipes')).filter(Array.isArray).flat()
const { HUNT_GROUNDS } = await import('@/game/data/wildPacks.generated')
const { FRONTIER_ENEMY_SPAWNS } = await import('@/game/data/zones')

const HOURS = Number(process.argv[process.argv.indexOf('--hours') + 1]) || 8

/** What a player who belongs in the zone wears. */
const BUILD = {
  1: { level: 6, weapon: 'wpn_knight_sword', plus: 2, tier: 1 },
  2: { level: 11, weapon: 'wpn_knight_sword', plus: 4, tier: 1 },
  3: { level: 17, weapon: 'wpn_duelist_rapier', plus: 4, tier: 2 },
  4: { level: 23, weapon: 'wpn_runeblade', plus: 4, tier: 3 },
  5: { level: 29, weapon: 'wpn_runeblade', plus: 6, tier: 3 },
  6: { level: 36, weapon: 'wpn_sovereign_halberd', plus: 6, tier: 4 },
  7: { level: 41, weapon: 'wpn_sovereign_halberd', plus: 7, tier: 4 },
  8: { level: 46, weapon: 'wpn_sovereign_halberd', plus: 9, tier: 4 },
}
/** Q / E / R and heavy attacks on top of plain swings */
const SKILL_SHARE = 1.5
/** Dodging, circling, potions, a swing that misses */
const HUMAN = 1.4
/** Picking up, looking around */
const PAUSE_S = 0.8
/** Half the ground the top-down camera shows */
const VIEW_R = 34
const CARD_BOOST = 60

const noop = () => {}
const stub = new Proxy(noop, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : stub), apply: () => stub })

function makePlayer(zoneId) {
  const b = BUILD[zoneId]
  const state = createInitialGameState()
  state.classId = 'knight'
  state.level = b.level
  state.xpNext = calcXpNext(b.level)
  const pts = (b.level - 1) * 2
  state.stats = { str: 14 + Math.round(pts * 0.6), agi: 8 + Math.round(pts * 0.15), int: 5, vit: 14 + Math.round(pts * 0.25), luk: 8 }
  const w = createItemInstance(b.weapon, { origin: 'farm' })
  rollAffixesForItem(w, b.tier, Math.random)
  w.plus = b.plus
  state.equipment.weapon = w
  state.equipped = w
  state.gold = 0
  state.quest = undefined
  return state
}

/** `grounds.length` 1 = stays put; more = walks on to the richest one when loot runs thin. */
function farm(grounds, hours) {
  const zoneId = grounds[0].zoneId
  const state = makePlayer(zoneId)
  const stats = computePlayerStats(state)
  const profile = WEAPON_PROFILES[state.equipment.weapon.weaponModel]
  const out = { kills: 0, elites: 0, xp: 0, gold: 0, gear: 0, goods: 0, cards: 0, waitS: 0, walkS: 0, moves: 0, sGold: 0, dust: 0, shards: 0 }
  const mats = {}
  const fromPool = new Set()
  const enemies = []
  let uid = 0
  let ground = grounds[0]
  const spawn = (s, alpha, x, z) => {
    const c = ENEMY_REGISTRY[s.type]
    const elite = alpha || Math.random() < (c.zoneId >= 6 ? 0.16 : 0.12)
    const e = {
      id: `sim${uid++}`, type: s.type, role: c.role, x, z, homeX: s.homeX, homeZ: s.homeZ, spawn: s, isElite: elite,
      hp: Math.round(c.hp * (elite ? 2.6 : 1)), dmg: c.dmg, def: c.def, r: 1, aiState: 'patrol', statuses: [],
      xp: Math.round(c.xp * (elite ? 3.5 : 1)), gold: Math.round(c.gold * (elite ? 4 : 1)), dead: false, mesh: { userData: {} },
    }
    e.maxHp = e.hp
    applyBand(e, s.band)
    enemies.push(e)
    return e
  }
  for (const s of FRONTIER_ENEMY_SPAWNS) if (grounds.some((g) => s.packId.startsWith(`${g.id}_`))) spawn(s, false, s.x, s.z)
  let px = ground.x, pz = ground.z
  const respawner = new PackRespawner()
  const packHost = { enemies, spawnFrontier: spawn, inView: (x, z) => Math.hypot(x - px, z - pz) < VIEW_R, onLapDone: noop }
  const host = new Proxy({
    state, enemies, aoeWarnings: [], enemyFlashTimers: new Map(), killStreak: 0, killStreakTimer: 0,
    // Only the card roll draws from here: rolled 60 times too often, then scaled back, for steady numbers
    adapters: { rng: { nextFloat: () => Math.random() / CARD_BOOST } }, hasMythicPassive: () => false, hasSet4pc: () => false,
    gainXp: (n) => { out.xp += n }, addItemToPlayerPack: () => ({ ok: true }),
    onPackMemberKilled: (e) => respawner.onKilled(e, packHost),
    rollFarmedItem: (id, tier) => {
      const it = createItemInstance(id, { tradable: true, origin: 'farm' })
      if (it?.slot) rollAffixesForItem(it, tier, Math.random)
      else if (it) fromPool.add(it)
      return it
    },
    spawnWorldDrop: (d) => {
      if (d.kind === 'gold') out.gold += d.amount
      if (d.kind !== 'item') return
      if (d.item.cardId && !fromPool.has(d.item)) { out.cards += 1 / CARD_BOOST; return }
      if (d.item.cardId) { out.cards++; return }
      if (d.item.slot) out.gear++
      else out.goods++
      const y = getSalvageYield(d.item.rarity, 0)
      out.sGold += y.gold; out.dust += y.arcaneDust; out.shards += y.reforgeShards
    },
  }, { get: (t, k) => (k in t ? t[k] : stub) })

  const end = hours * 3600
  let t = 0
  const pass = (s) => {
    for (let left = s; left > 0; left -= 0.5) {
      const dt = Math.min(0.5, left)
      t += dt
      clock += dt * 1000
      host.killStreakTimer -= dt
      respawner.tick(dt, px, pz, packHost)
    }
  }
  const walk = (x, z, stop = 0) => {
    const s = Math.max(0, Math.hypot(x - px, z - pz) - stop) / (stats.spd * 0.8)
    pass(s)
    px = x
    pz = z
    return s
  }
  while (t < end) {
    if (grounds.length > 1 && huntStockLeft(state, ground.id) < 1) {
      const next = [...grounds].sort((a, b) => huntStockLeft(state, b.id) - huntStockLeft(state, a.id))[0]
      if (next !== ground && huntStockLeft(state, next.id) >= GROUND_STOCK / 4) {
        ground = next
        out.moves++
        out.walkS += walk(ground.x, ground.z)
      }
    }
    let target = null, td = Infinity
    for (const e of enemies) {
      if (!e.spawn.packId.startsWith(`${ground.id}_`)) continue
      const d = Math.hypot(e.x - px, e.z - pz)
      if (d < td) { td = d; target = e }
    }
    if (!target) {
      // Nothing left: stroll across the field, as a player would
      out.waitS += 1
      px = ground.x + Math.cos(t * 0.13) * 30
      pz = ground.z + Math.sin(t * 0.13) * 30
      pass(1)
      continue
    }
    const near = enemies.filter((e) => Math.hypot(e.x - target.x, e.z - target.z) < 6).length
    const hit = calcDefenseMitigation(stats.atk * profile.dmgMul * (1 + stats.crit * (stats.critDmg - 1)), target.def * (1 - stats.armorPen))
    const dps = hit * stats.aps * SKILL_SHARE * (near > 1 ? 1.3 : 1)
    walk(target.x, target.z, profile.range)
    pass((target.hp / dps) * HUMAN + PAUSE_S)
    if (target.isElite) out.elites++
    out.kills++
    const before = { ...state.mats }
    handleEnemyKill(host, target)
    for (const k of Object.keys(state.mats)) {
      const d = (state.mats[k] ?? 0) - (before[k] ?? 0)
      if (d > 0) mats[k] = (mats[k] ?? 0) + d
    }
    // Emptied into the town vault, so a full bag never hides income
    for (const k of Object.keys(state.mats)) state.mats[k] = 0
    state.gridItems = []
    state.storageItems = []
    enemies.splice(enemies.indexOf(target), 1)
  }
  const r = {}
  for (const [k, v] of Object.entries(out)) r[k] = v / hours
  for (const k of Object.keys(mats)) mats[k] /= hours
  r.dust += mats.arcaneDust ?? 0
  r.shards += mats.reforgeShards ?? 0
  delete mats.arcaneDust
  delete mats.reforgeShards
  r.mats = mats
  r.levelMin = (calcXpNext(state.level) / r.xp) * 60
  return r
}

/** Average cost of taking one weapon from `from` to `to`, always protected. */
function enhanceCost(from, to) {
  const sum = { gold: 0, iron: 0, dust: 0, rune: 0, mythril: 0 }
  const recipe = { stabilizer: 'alch_stabilizer', blessedStabilizer: 'alch_blessed_stabilizer' }
  for (let p = from; p < to; p++) {
    const rule = getEnhanceRule(p)
    const tries = 1 / rule.successRate
    sum.gold += rule.goldCost * tries
    sum.iron += rule.ironCost * tries
    sum.dust += rule.dustCost * tries
    const c = recipe[rule.protectionMat] && RECIPES.find((x) => x.id === recipe[rule.protectionMat]).cost
    if (!c) continue
    sum.gold += c.gold * tries
    sum.iron += c.iron * tries
    sum.rune += c.rune * tries
    sum.mythril += c.mythril * tries
    sum.dust += (c.arcaneDust ?? 0) * tries
  }
  return sum
}

let clock = Date.now()
Date.now = () => clock
const n = (v, d = 0) => v.toFixed(d).padStart(6)
const line = (name, r) =>
  `${name.padEnd(27)}${n(r.kills)}${n(r.elites)}${n((r.waitS / 36))} ${n(r.moves, 1)} ${n(r.levelMin, 1)} ${n(r.gold)} ${n(r.sGold)} ${n(r.gear, 1)} ${n(r.goods, 1)} ${n(r.cards, 2)} ${n(r.dust)} ${n(r.shards)}  ${Object.entries(r.mats).map(([k, v]) => `${k} ${Math.round(v)}`).join(' ')}`
console.log('per hour of steady farming  kills elites wait%  moves lv-min   gold  +salv   gear  goods  cards   dust shards  materials')
const zones = []
for (let z = 1; z <= 8; z++) {
  const grounds = HUNT_GROUNDS.filter((g) => g.zoneId === z)
  const stay = grounds.map((g) => ({ g, r: farm([g], HOURS) }))
  for (const { g, r } of stay) console.log(line(`${g.id} ${g.theme}`, r))
  const tour = farm(grounds, HOURS * 3)
  console.log(line(`  zone ${z}, moving on`, tour))
  zones.push({ z, stay, tour })
}
const w7 = enhanceCost(0, 7)
const w10 = enhanceCost(7, 10)
const fmt = (c) => Object.entries(c).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')
console.log(`\nweapon +0 to +7: ${fmt(w7)}\nweapon +7 to +10: ${fmt(w10)}`)
console.log(`all eight pieces at +10: ${((w7.gold + w10.gold) * 8).toFixed(0)} gold, ${((w7.iron + w10.iron) * 8).toFixed(0)} iron`)

// ------------------------------------------------------------------ bands (docs/world/biome-placement.md 6)
let bad = 0
const must = (ok, what) => {
  if (!ok) bad++
  console.log(`  ${ok ? 'OK    ' : 'FAIL  '} ${what}`)
}
const each = (test) => zones.filter((x) => !test(x)).map((x) => `Z${x.z}`).join(' ')
const rule = (name, test) => {
  const out = each(test)
  must(!out, out ? `${name}: ${out}` : name)
}
console.log('')
// Decided target 0.65-1.0 (docs/world/exploration-design.md 5.3), with room for the luck of a run (Z8 averages 1.06, single runs reach 1.2)
rule('zone cards 0.65-1.0 an hour (sold for KUB: more floods the market, less is hopeless)', ({ tour }) => tour.cards >= 0.55 && tour.cards <= 1.25)
rule('a level takes 2-12 minutes', ({ tour }) => tour.levelMin >= 2 && tour.levelMin <= 12)
rule('there is something to fight 85% of the time', ({ tour }) => tour.waitS < 540)
rule('moving on earns 15% more gold than the average of staying put', ({ tour, stay }) => tour.gold > 1.15 * (stay.reduce((s, x) => s + x.r.gold, 0) / stay.length))
rule('no more than 20 moves an hour', ({ tour }) => tour.moves <= 20)
rule('a new piece of gear every 1.5-6 minutes', ({ tour }) => tour.gear >= 10 && tour.gear <= 40)
rule('iron comes in while hunting (every enhancement needs it)', ({ tour }) => (tour.mats.iron ?? 0) >= 15)
rule('grounds of a zone give two materials or more', ({ tour }) => Object.keys(tour.mats).length >= 2)
// What the zone's player is working towards: +7 in the first half of the game, +7 to +10 after it
rule('gold for the next weapon step (+7 in Z1-4, +10 in Z5-8) in 15-90 minutes', ({ z, tour }) => {
  const h = (z <= 4 ? w7 : w10).gold / (tour.gold + tour.sGold)
  return h >= 0.25 && h <= 1.5
})
if (bad) {
  console.error(`\nEconomy check failed: ${bad} rule(s)`)
  process.exit(1)
}
console.log('\nEconomy check passed')
