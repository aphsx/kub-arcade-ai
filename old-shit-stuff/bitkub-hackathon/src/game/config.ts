// All gameplay numbers live here: balance by editing this file only.

export const MAP = 64; // tiles per side
export const SEED = 960096; // ponytail: one fixed Map (see GLOSSARY "Map"); random seeds later = change this per Match
export const TICK = 0.05; // sim step in seconds (20 Hz)

export const BUILD_PHASE_S = 240;
export const WAVE_GAP_S = 25;
export const WAVE_WARN_S = 15;
// Walkers, Runners, Brutes per Wave; the last one is the final Swarm.
export const WAVES: [number, number, number][] = [
  [25, 0, 0],
  [35, 8, 0],
  [45, 14, 2],
  [60, 20, 4],
  [80, 30, 6],
  [140, 50, 12],
];

export type Stock = "gold" | "wood" | "stone" | "iron" | "oil";
export type Cap = "workers" | "food" | "energy";
export type Resource = Stock | Cap;
export const STOCKS: Stock[] = ["gold", "wood", "stone", "iron", "oil"];
export const START: Record<Stock, number> = { gold: 400, wood: 120, stone: 40, iron: 20, oil: 0 };

export type Terrain = "grass" | "forest" | "stone" | "iron" | "oil" | "water" | "rock";

export type BuildingKind =
  | "command" | "shelter" | "farm" | "sawmill" | "quarry" | "mine" | "oilrig"
  | "generator" | "woodwall" | "stonewall" | "gate" | "tower" | "barracks";

export interface BuildingDef {
  name: string;
  size: number;
  hp: number;
  cost: Partial<Record<Stock, number>>;
  workers?: number; // Workers used
  energy?: number; // Energy used
  food?: number; // Food used
  gives?: Partial<Record<Cap, number>>; // capacity provided
  income?: Partial<Record<Stock, number>>; // flat per second
  harvest?: { res: Stock; tile: Terrain; perTile: number; radius: number }; // per second per tile in radius
  burns?: { res: Stock; perS: number }; // consumed per second to keep `gives` running
  onTile?: Terrain; // must be placed on this terrain
  attack?: { dmg: number; rate: number; range: number; noise: number };
  infect: number; // zombies released when overrun
  desc: string;
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  command: { name: "Command Center", size: 3, hp: 1600, cost: {}, gives: { workers: 6, food: 6, energy: 12 }, income: { gold: 3, wood: 0.6 }, infect: 6, desc: "Lose it and the Match is over." },
  shelter: { name: "Shelter", size: 2, hp: 250, cost: { gold: 30, wood: 12 }, food: 3, energy: 1, gives: { workers: 5 }, income: { gold: 1.2 }, infect: 5, desc: "+5 Workers, +gold. Eats Food." },
  farm: { name: "Farm", size: 3, hp: 300, cost: { gold: 50, wood: 20 }, workers: 2, gives: { food: 10 }, infect: 2, desc: "+10 Food." },
  sawmill: { name: "Sawmill", size: 2, hp: 300, cost: { gold: 40, wood: 10 }, workers: 2, energy: 2, harvest: { res: "wood", tile: "forest", perTile: 0.06, radius: 3 }, infect: 2, desc: "Wood from nearby forest." },
  quarry: { name: "Quarry", size: 2, hp: 350, cost: { gold: 60, wood: 25 }, workers: 3, energy: 2, harvest: { res: "stone", tile: "stone", perTile: 0.07, radius: 3 }, infect: 2, desc: "Stone from nearby rock." },
  mine: { name: "Iron Mine", size: 2, hp: 400, cost: { gold: 80, wood: 30, stone: 20 }, workers: 3, energy: 3, harvest: { res: "iron", tile: "iron", perTile: 0.06, radius: 3 }, infect: 2, desc: "Iron from nearby ore." },
  oilrig: { name: "Oil Pump", size: 1, hp: 300, cost: { gold: 100, wood: 20, iron: 10 }, workers: 2, energy: 4, onTile: "oil", income: { oil: 0.5 }, infect: 1, desc: "Place on an oil seep." },
  generator: { name: "Generator", size: 2, hp: 300, cost: { gold: 60, wood: 20 }, workers: 2, gives: { energy: 20 }, burns: { res: "wood", perS: 0.25 }, infect: 2, desc: "+20 Energy, burns Wood." },
  woodwall: { name: "Wood Wall", size: 1, hp: 220, cost: { wood: 4 }, infect: 0, desc: "Cheap blocker." },
  stonewall: { name: "Stone Wall", size: 1, hp: 700, cost: { stone: 6 }, infect: 0, desc: "Strong blocker." },
  gate: { name: "Gate", size: 1, hp: 600, cost: { wood: 8, stone: 6 }, infect: 0, desc: "Soldiers pass, zombies don't." },
  tower: { name: "Watchtower", size: 1, hp: 450, cost: { gold: 60, wood: 30, stone: 15 }, workers: 2, attack: { dmg: 14, rate: 1.1, range: 7, noise: 9 }, infect: 1, desc: "Shoots zombies in range." },
  barracks: { name: "Barracks", size: 3, hp: 600, cost: { gold: 120, wood: 40, stone: 20 }, workers: 4, energy: 4, infect: 3, desc: "Trains soldiers." },
};

// Shown in this order on the build bar.
export const BUILD_MENU: BuildingKind[] = [
  "shelter", "farm", "sawmill", "quarry", "mine", "oilrig", "generator",
  "woodwall", "stonewall", "gate", "tower", "barracks",
];

export const BARRACKS_UPGRADE: Partial<Record<Stock, number>> = { gold: 150, iron: 30 };

export type ClassKind = "ranger" | "rifleman" | "sniper" | "flamer";
export interface ClassDef {
  name: string;
  cost: Partial<Record<Stock, number>>;
  hp: number; dmg: number; rate: number; range: number; speed: number;
  noise: number; // radius in tiles that wakes zombies when firing
  splash?: number; // area radius (Flamer)
  needsUpgrade?: boolean;
  trainS: number;
  color: number;
}

export const CLASSES: Record<ClassKind, ClassDef> = {
  ranger: { name: "Ranger", cost: { gold: 30 }, hp: 60, dmg: 8, rate: 2.0, range: 4, speed: 2.2, noise: 2, trainS: 4, color: 0x557a3c },
  rifleman: { name: "Rifleman", cost: { gold: 40, iron: 2 }, hp: 110, dmg: 12, rate: 1.2, range: 5, speed: 1.4, noise: 7, trainS: 5, color: 0x3e6aa8 },
  sniper: { name: "Sniper", cost: { gold: 80, wood: 20, iron: 6 }, hp: 50, dmg: 40, rate: 0.5, range: 8, speed: 1.2, noise: 11, needsUpgrade: true, trainS: 7, color: 0xa8925c },
  flamer: { name: "Flamer", cost: { gold: 90, wood: 30, oil: 10 }, hp: 140, dmg: 6, rate: 4, range: 2.5, speed: 1.1, noise: 5, splash: 1.3, needsUpgrade: true, trainS: 7, color: 0x9c4a2c },
};
export const CLASS_LIST: ClassKind[] = ["ranger", "rifleman", "sniper", "flamer"];

export type ZombieKind = "walker" | "runner" | "brute";
export interface ZombieDef { hp: number; dmg: number; rate: number; speed: number; scale: number; color: number }
export const ZOMBIES: Record<ZombieKind, ZombieDef> = {
  walker: { hp: 40, dmg: 6, rate: 1, speed: 0.8, scale: 1.25, color: 0x7a9a5a },
  runner: { hp: 20, dmg: 4, rate: 1.5, speed: 2.0, scale: 1.2, color: 0xa0b860 },
  brute: { hp: 300, dmg: 25, rate: 0.7, speed: 0.6, scale: 1.6, color: 0x5a6e48 },
};

export const ZOMBIE_SIGHT = 5; // tiles: roaming zombies notice soldiers/buildings this close
export const BUILD_RANGE = 6; // new buildings must be within this many tiles of an existing one
export const SIGHT = { building: 6, unit: 6 };
export const ROAMER_CAMPS = 9;
export const ROAMERS_PER_CAMP = 14;
