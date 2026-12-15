import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "./sim";
import * as THREE from "three";
import { unitModel, zombieModel, makeBuilding, TINT_FROM } from "./models";
import { MAP, BUILDINGS, WAVES, BUILD_PHASE_S, WAVE_GAP_S, TICK, CLASS_LIST, type BuildingKind, type ZombieKind } from "./config";

const C = MAP / 2 - 1; // Command Center top-left tile

/** Find the first valid spot for a building near the Command Center. */
function placeNear(g: Game, kind: BuildingKind) {
  for (let r = 3; r < 10; r++)
    for (let a = 0; a < 32; a++) {
      const x = Math.round(C + Math.cos((a / 32) * 6.283) * r), y = Math.round(C + Math.sin((a / 32) * 6.283) * r);
      if (!g.placeError(kind, x, y)) return g.place(kind, x, y);
    }
  return null;
}

test("models build, and only uniform/rag parts take the instance tint", () => {
  const models = [...CLASS_LIST.map(unitModel), ...(["walker", "runner", "brute"] as ZombieKind[]).map(zombieModel)];
  for (const g of models) {
    assert.ok(g.getAttribute("position").count > 0);
    assert.ok(g.getAttribute("color"), "vertex colours");
    const tint = Array.from(g.getAttribute("tint").array);
    assert.ok(tint.includes(1) && tint.includes(0), "some parts tinted, some fixed (skin, gear)");
  }
  for (const k of Object.keys(BUILDINGS) as BuildingKind[]) assert.ok(makeBuilding(k).children.length > 0, k);
});

test("three.js colour chunk still has the line the tint shader patches", () => {
  assert.ok(THREE.ShaderChunk.color_vertex.includes(TINT_FROM));
});

test("same seed gives the same Map and the same Match (deterministic)", () => {
  const a = new Game(), b = new Game();
  assert.deepEqual(a.terrain, b.terrain);
  for (let i = 0; i < 400; i++) { a.step(); b.step(); }
  assert.equal(a.zombies.length, b.zombies.length);
  assert.deepEqual(a.units.map((u) => [u.x, u.y]), b.units.map((u) => [u.x, u.y]));
});

test("start state: Command Center, 3 Rangers, roaming zombies, area around base explored", () => {
  const g = new Game();
  assert.equal(g.buildings.get(g.commandId)?.kind, "command");
  assert.equal(g.units.length, 3);
  assert.ok(g.zombies.length > 50);
  assert.ok(g.zombies.every((z) => z.mode === "idle"));
  assert.equal(g.explored[(C + 1) * MAP + C + 1], 1);
});

test("placement rules: overlap, unexplored ground, cost and Workers are enforced", () => {
  const g = new Game();
  assert.equal(g.placeError("shelter", C, C), "Something is already there");
  const fogged = [...g.terrain.keys()].find((i) => g.terrain[i] === "grass" && !g.explored[i])!;
  assert.equal(g.placeError("shelter", fogged % MAP, Math.floor(fogged / MAP)), "Explore there first");
  const s = placeNear(g, "shelter");
  assert.ok(s, "a Shelter fits near the Command Center");
  g.stock.gold = 0;
  assert.ok(placeNear(g, "farm") === null, "can't build without gold");
  g.stock.gold = 10_000; g.stock.wood = 10_000; g.stock.stone = 10_000;
  while (placeNear(g, "barracks")); // keep building until Workers run out
  assert.ok(g.free("workers") < 4, "Workers cap stops construction");
});

test("Oil Pump only goes on an oil seep", () => {
  const g = new Game();
  g.explored.fill(1);
  const tiles = [...g.terrain.keys()];
  const grass = tiles.find((i) => g.terrain[i] === "grass" && Math.abs((i % MAP) - C) < 5 && Math.abs(Math.floor(i / MAP) - C) < 5 && !g.occ[i])!;
  assert.equal(g.placeError("oilrig", grass % MAP, Math.floor(grass / MAP)), "Needs an oil seep");
});

test("economy: Generator burns Wood; Energy disappears when Wood runs out", () => {
  const g = new Game();
  g.stock.gold = 1000; g.stock.wood = 50;
  assert.ok(placeNear(g, "generator"));
  const before = g.caps().give.energy;
  g.stock.wood = 0;
  assert.ok(g.caps().give.energy < before);
});

test("barracks: training needs the upgrade for Snipers and produces a soldier", () => {
  const g = new Game();
  g.stock = { gold: 5000, wood: 5000, stone: 5000, iron: 5000, oil: 5000 };
  assert.ok(placeNear(g, "shelter"));
  assert.ok(placeNear(g, "farm"), "Shelters eat Food: soldiers need a Farm too");
  const b = placeNear(g, "barracks")!;
  assert.ok(b);
  assert.equal(g.trainError(b, "sniper"), "Upgrade the Barracks first");
  g.train(b, "rifleman");
  for (let i = 0; i < 6 / TICK + 5; i++) g.step();
  assert.equal(g.units.filter((u) => u.cls === "rifleman").length, 1);
  g.upgrade(b);
  assert.equal(g.trainError(b, "sniper"), null);
});

test("Loadout Variants change soldier stats", () => {
  const g = new Game({ ranger: { hp: 0.9, dmg: 1, rate: 1, range: 1.1 } });
  assert.equal(g.units[0].maxHp, 60 * 0.9);
  assert.ok(Math.abs(g.units[0].range - 4.4) < 1e-9);
});

test("gunfire noise wakes idle zombies nearby", () => {
  const g = new Game();
  const z = g.zombies[0];
  const u = g.units[0];
  u.cls = "rifleman"; // Rangers are quiet on purpose; Riflemen are loud
  u.x = z.x + 3; u.y = z.y; u.range = 10; u.cooldown = 0;
  g.step();
  assert.equal(z.mode, "hunt");
});

test("infection: an overrun building releases zombies", () => {
  const g = new Game();
  const s = placeNear(g, "shelter")!;
  g.units = []; // otherwise the starting Rangers shoot the test zombie first
  const zBefore = g.zombies.length;
  s.hp = 1;
  // a free, walkable spot right next to the Shelter
  const spots = [[-0.6, 0.5], [2.6, 0.5], [0.5, -0.6], [0.5, 2.6], [-0.6, 1.5], [2.6, 1.5], [1.5, -0.6], [1.5, 2.6]].map(([dx, dy]) => [s.x + dx, s.y + dy]);
  const [zx, zy] = spots.find(([x, y]) => g.walkable(x, y, false))!;
  g.spawnZombie("walker", zx, zy, "hunt");
  const z = g.zombies[g.zombies.length - 1];
  z.tx = s.x + 1; z.ty = s.y + 1;
  for (let i = 0; i < 40 && g.buildings.has(s.id); i++) g.step();
  assert.ok(!g.buildings.has(s.id), "Shelter destroyed");
  assert.ok(g.zombies.length >= zBefore + 1 + BUILDINGS.shelter.infect - 1);
});

test("phases: horde starts on time, every Wave spawns, and losing the Command Center is defeat", () => {
  const g = new Game();
  while (g.t < BUILD_PHASE_S + 0.1) g.step();
  assert.equal(g.phase, "horde");
  while (g.phase === "horde" && g.t < BUILD_PHASE_S + WAVES.length * WAVE_GAP_S + 1) g.step();
  assert.ok(g.nextWave === WAVES.length || (g.phase as string) === "defeat");
  for (let i = 0; i < 20000 && g.phase === "horde"; i++) g.step();
  assert.equal(g.phase, "defeat", "an undefended colony falls");
  const t = g.t; g.step();
  assert.equal(g.t, t, "the sim stops after the Match ends");
});

test("victory when the last Wave is dead and the Command Center stands", () => {
  const g = new Game();
  while (g.nextWave < WAVES.length) { g.step(); for (const z of g.zombies) if (z.mode === "horde") z.hp = 0; }
  for (let i = 0; i < 5 && g.phase === "horde"; i++) g.step();
  assert.equal(g.phase, "victory");
  assert.equal(g.wavesCleared, WAVES.length);
});
