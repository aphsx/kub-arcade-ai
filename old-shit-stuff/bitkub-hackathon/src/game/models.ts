// All low-poly art, built from primitives in code (no model files). Models face +X, stand on y = 0.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BUILDINGS, type BuildingKind, type ClassKind, type ZombieKind } from "./config";

// ---------- painted geometry ----------
// Each part gets a vertex colour; parts marked `tint` are also multiplied by the instance colour,
// so one instanced draw per model can show per-soldier uniforms (Variants) or per-zombie rags.

interface Part { geo: THREE.BufferGeometry; color: number; tint: boolean }
type V3 = [number, number, number];

function part(geo: THREE.BufferGeometry, color: number, at: V3, opts: { rot?: V3; tint?: boolean } = {}): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (opts.rot) g.rotateX(opts.rot[0]).rotateY(opts.rot[1]).rotateZ(opts.rot[2]);
  g.translate(at[0], at[1], at[2]);
  return { geo: g, color, tint: !!opts.tint };
}

function paint(parts: Part[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  const geos = parts.map(({ geo, color, tint }) => {
    const n = geo.getAttribute("position").count;
    const col = new Float32Array(n * 3), t = new Float32Array(n).fill(tint ? 1 : 0);
    c.setHex(color);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("tint", new THREE.BufferAttribute(t, 1));
    return geo;
  });
  const g = mergeGeometries(geos);
  if (!g) throw new Error("mergeGeometries failed");
  return g;
}

export const TINT_FROM = "vColor.rgb *= instanceColor.rgb;";
/** Lambert material whose instance colour only recolours vertices with tint = 1. */
export function tintMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float tint;")
      .replace("#include <color_vertex>", THREE.ShaderChunk.color_vertex.replace(TINT_FROM, "vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, tint );"));
  };
  return m;
}

const B = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const CY = (rt: number, rb: number, h: number, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg);
const CO = (r: number, h: number, seg = 4) => new THREE.ConeGeometry(r, h, seg);
const DOME = (r: number) => new THREE.SphereGeometry(r, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2);

// ---------- soldiers ----------
const WHITE = 0xffffff; // tinted parts: final colour = instance colour
const SKIN = 0xe0b08a, PANTS = 0x353a42, BOOT = 0x2a221c, BELT = 0x5a4030, GUN = 0x2c2e33, WOOD = 0x6e4c2e, STEEL = 0x6f777d;

function body(): Part[] {
  return [
    part(B(0.1, 0.24, 0.1), PANTS, [0, 0.16, 0.06]),
    part(B(0.1, 0.24, 0.1), PANTS, [0, 0.16, -0.06]),
    part(B(0.14, 0.06, 0.11), BOOT, [0.02, 0.03, 0.06]),
    part(B(0.14, 0.06, 0.11), BOOT, [0.02, 0.03, -0.06]),
    part(B(0.17, 0.26, 0.26), WHITE, [0, 0.41, 0], { tint: true }), // uniform
    part(B(0.18, 0.045, 0.27), BELT, [0, 0.3, 0]),
    part(B(0.09, 0.19, 0.08), WHITE, [0.01, 0.45, 0.165], { tint: true }), // upper arms
    part(B(0.09, 0.19, 0.08), WHITE, [0.01, 0.45, -0.165], { tint: true }),
    part(B(0.2, 0.07, 0.07), WHITE, [0.11, 0.37, 0.11], { rot: [0, 0.55, 0], tint: true }), // forearms in to the gun
    part(B(0.2, 0.07, 0.07), WHITE, [0.11, 0.37, -0.08], { rot: [0, -0.45, 0], tint: true }),
    part(B(0.06, 0.06, 0.06), SKIN, [0.2, 0.37, 0.04]), // hands
    part(B(0.06, 0.06, 0.06), SKIN, [0.19, 0.37, 0.0]),
    part(B(0.15, 0.15, 0.15), SKIN, [0.01, 0.63, 0]), // head
  ];
}

const GEAR: Record<ClassKind, () => Part[]> = {
  // Quiet scout: hooded cloak, short carbine.
  ranger: () => [
    part(B(0.18, 0.08, 0.18), WHITE, [-0.005, 0.72, 0], { tint: true }),
    part(CO(0.12, 0.1), WHITE, [-0.03, 0.8, 0], { rot: [0, Math.PI / 4, 0], tint: true }),
    part(B(0.04, 0.34, 0.3), WHITE, [-0.105, 0.43, 0], { tint: true }),
    part(B(0.32, 0.05, 0.05), GUN, [0.22, 0.39, 0.02]),
    part(B(0.1, 0.07, 0.05), WOOD, [0.05, 0.38, 0.02]),
  ],
  // Line infantry: steel helmet, rifle with bayonet, backpack.
  rifleman: () => [
    part(DOME(0.105), STEEL, [0.01, 0.7, 0]),
    part(CY(0.13, 0.13, 0.02, 10), STEEL, [0.01, 0.705, 0]),
    part(B(0.44, 0.05, 0.05), GUN, [0.22, 0.39, 0.02]),
    part(B(0.12, 0.07, 0.05), WOOD, [0.02, 0.38, 0.02]),
    part(B(0.09, 0.015, 0.02), 0xc9cdd0, [0.48, 0.39, 0.02]),
    part(B(0.07, 0.17, 0.2), 0x5a4a32, [-0.12, 0.43, 0]),
  ],
  // Marksman: wide-brim hat, long scoped rifle.
  sniper: () => [
    part(CY(0.2, 0.2, 0.02, 12), 0x5e4a2e, [0.01, 0.71, 0]),
    part(CY(0.09, 0.1, 0.09, 8), 0x5e4a2e, [0.01, 0.765, 0]),
    part(B(0.07, 0.025, 0.205), 0x3a2c1a, [0.01, 0.73, 0]),
    part(B(0.64, 0.04, 0.04), GUN, [0.28, 0.39, 0.02]),
    part(CY(0.026, 0.026, 0.15, 6), 0x15171a, [0.2, 0.43, 0.02], { rot: [0, 0, Math.PI / 2] }),
    part(B(0.15, 0.07, 0.05), WOOD, [0.02, 0.38, 0.02]),
  ],
  // Heavy: gas-mask helmet, twin fuel tanks, flame lance.
  flamer: () => [
    part(B(0.17, 0.17, 0.17), 0x2f3236, [0.0, 0.645, 0]),
    part(B(0.04, 0.07, 0.11), 0x9aa5ad, [0.095, 0.62, 0]),
    part(CY(0.02, 0.02, 0.04, 6), 0x1b1d20, [0.12, 0.6, 0], { rot: [0, 0, Math.PI / 2] }),
    part(CY(0.065, 0.065, 0.34, 8), 0xb8402e, [-0.15, 0.46, 0.07]),
    part(CY(0.065, 0.065, 0.34, 8), 0xb8402e, [-0.15, 0.46, -0.07]),
    part(B(0.02, 0.05, 0.3), 0xe0c040, [-0.15, 0.5, 0]),
    part(B(0.3, 0.07, 0.07), GUN, [0.2, 0.37, 0.02]),
    part(CY(0.045, 0.03, 0.08, 6), 0xd08a30, [0.38, 0.37, 0.02], { rot: [0, 0, Math.PI / 2] }),
  ],
};

export const unitModel = (cls: ClassKind) => paint([...body(), ...GEAR[cls]()]);

// ---------- zombies ----------
const ZPANTS = 0x3a332b, ZBOOT = 0x24201c, BLOOD = 0x6a1e1a, BONE = 0xd8d0b8, EYE = 0xf2e66a;
/** Rag colours; one is picked per zombie as its instance colour. */
export const RAGS = [0x6b5b45, 0x4f5a66, 0x6e4a3e, 0x5a6248, 0x7a7466, 0x4a3f3a, 0x5d6b7a];

const ZOMBIE: Record<ZombieKind, () => Part[]> = {
  // Lurching, arms reaching forward, a little lopsided.
  walker: () => {
    const skin = 0x9fb08a;
    return [
      part(B(0.1, 0.25, 0.1), ZPANTS, [-0.02, 0.14, 0.06], { rot: [0, 0, 0.12] }),
      part(B(0.1, 0.25, 0.1), ZPANTS, [0.03, 0.14, -0.06], { rot: [0, 0, -0.15] }),
      part(B(0.13, 0.05, 0.1), ZBOOT, [0.0, 0.025, 0.07]),
      part(B(0.13, 0.05, 0.1), ZBOOT, [0.05, 0.025, -0.06]),
      part(B(0.17, 0.27, 0.25), WHITE, [0.03, 0.41, 0], { rot: [0, 0, -0.3], tint: true }),
      part(B(0.02, 0.07, 0.09), BLOOD, [0.11, 0.42, 0.05], { rot: [0, 0, -0.3] }),
      part(B(0.15, 0.14, 0.15), skin, [0.12, 0.6, 0.01], { rot: [0.2, 0, -0.15] }),
      part(B(0.02, 0.025, 0.035), EYE, [0.2, 0.615, 0.045]),
      part(B(0.02, 0.025, 0.035), EYE, [0.2, 0.615, -0.03]),
      part(B(0.1, 0.09, 0.09), WHITE, [0.08, 0.5, 0.14], { tint: true }), // torn sleeves
      part(B(0.1, 0.09, 0.09), WHITE, [0.08, 0.48, -0.14], { tint: true }),
      part(B(0.28, 0.065, 0.065), skin, [0.24, 0.52, 0.13], { rot: [0, 0.08, -0.1] }),
      part(B(0.26, 0.065, 0.065), skin, [0.22, 0.47, -0.13], { rot: [0, -0.1, 0.08] }),
    ];
  },
  // Thin, mid-sprint: one arm forward, one back.
  runner: () => {
    const skin = 0xb0b896;
    return [
      part(B(0.085, 0.27, 0.085), ZPANTS, [0.06, 0.15, 0.05], { rot: [0, 0, -0.45] }),
      part(B(0.085, 0.27, 0.085), ZPANTS, [-0.06, 0.15, -0.05], { rot: [0, 0, 0.45] }),
      part(B(0.14, 0.25, 0.21), WHITE, [0.05, 0.38, 0], { rot: [0, 0, -0.5], tint: true }),
      part(B(0.14, 0.13, 0.14), skin, [0.17, 0.53, 0], { rot: [0, 0, -0.2] }),
      part(B(0.02, 0.025, 0.035), EYE, [0.245, 0.545, 0.035]),
      part(B(0.02, 0.025, 0.035), EYE, [0.245, 0.545, -0.035]),
      part(B(0.22, 0.06, 0.06), skin, [0.15, 0.42, 0.13], { rot: [0, 0, -0.4] }),
      part(B(0.22, 0.06, 0.06), skin, [-0.08, 0.38, -0.13], { rot: [0, 0, 0.6] }),
      part(B(0.02, 0.05, 0.07), BLOOD, [0.1, 0.4, -0.04], { rot: [0, 0, -0.5] }),
    ];
  },
  // Huge, bare-chested, knuckles near the ground, bone spurs on the back.
  brute: () => {
    const skin = 0x6f7d5c, dark = 0x5a654a;
    return [
      part(B(0.14, 0.2, 0.14), ZPANTS, [-0.03, 0.11, 0.1]),
      part(B(0.14, 0.2, 0.14), ZPANTS, [-0.03, 0.11, -0.1]),
      part(B(0.26, 0.12, 0.38), WHITE, [-0.01, 0.26, 0], { tint: true }), // ragged trousers
      part(B(0.3, 0.32, 0.42), skin, [0.03, 0.43, 0], { rot: [0, 0, -0.35] }),
      part(B(0.13, 0.12, 0.13), dark, [0.17, 0.57, 0]),
      part(B(0.02, 0.025, 0.035), 0xff4a2a, [0.24, 0.58, 0.03]),
      part(B(0.02, 0.025, 0.035), 0xff4a2a, [0.24, 0.58, -0.03]),
      part(B(0.13, 0.36, 0.13), skin, [0.12, 0.33, 0.27], { rot: [0, 0, -0.25] }),
      part(B(0.13, 0.36, 0.13), skin, [0.12, 0.33, -0.27], { rot: [0, 0, -0.2] }),
      part(B(0.16, 0.12, 0.16), dark, [0.19, 0.12, 0.28]),
      part(B(0.16, 0.12, 0.16), dark, [0.19, 0.12, -0.28]),
      part(CO(0.04, 0.13), BONE, [-0.07, 0.64, 0.09], { rot: [0, 0, 0.5] }),
      part(CO(0.04, 0.11), BONE, [-0.1, 0.6, -0.08], { rot: [0, 0, 0.6] }),
      part(B(0.03, 0.1, 0.12), BLOOD, [0.17, 0.44, -0.08], { rot: [0, 0, -0.35] }),
    ];
  },
};

export const zombieModel = (kind: ZombieKind) => paint(ZOMBIE[kind]());

// ---------- buildings ----------
const flat = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });

function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(color));
  m.position.set(x, y + h / 2, z);
  return m;
}
function cone(r: number, h: number, seg: number, color: number, x = 0, y = 0, z = 0, rotY = 0) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), flat(color));
  m.position.set(x, y + h / 2, z); m.rotation.y = rotY;
  return m;
}
function cyl(r: number, h: number, color: number, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 7), flat(color));
  m.position.set(x, y + h / 2, z);
  return m;
}

/** Building models. Origin = footprint centre, ground level. */
export function makeBuilding(kind: BuildingKind): THREE.Group {
  const g = new THREE.Group();
  const s = BUILDINGS[kind].size;
  const add = (...m: THREE.Object3D[]) => g.add(...m);
  switch (kind) {
    case "command":
      add(box(2.8, 0.5, 2.8, 0x7d6e5b), box(1.8, 1.2, 1.8, 0xb9a88a, 0, 0.5), cone(1.5, 0.9, 4, 0x8e3b2f, 0, 1.7, 0, Math.PI / 4),
        cyl(0.05, 1.4, 0x3a3a3a, 1.1, 0.5, 1.1), box(0.5, 0.3, 0.04, 0xe8c547, 1.35, 1.6, 1.1));
      break;
    case "shelter":
      add(box(1.5, 0.6, 1.3, 0xc8b48c), cone(1.15, 0.7, 4, 0x9c4a2e, 0, 0.6, 0, Math.PI / 4));
      break;
    case "farm":
      add(box(2.9, 0.06, 2.9, 0x8a6a3a));
      for (let i = -1; i <= 1; i++) add(box(2.6, 0.18, 0.35, 0xd9c25a, 0, 0.06, i * 0.8));
      add(box(0.8, 0.6, 0.6, 0xa0442e, 1.0, 0.06, -1.1), cone(0.6, 0.35, 4, 0x6e2e1e, 1.0, 0.66, -1.1, Math.PI / 4));
      break;
    case "sawmill":
      add(box(1.6, 0.7, 1.2, 0x9b7a4e), cone(1.1, 0.4, 4, 0x6f5235, 0, 0.7, 0, Math.PI / 4));
      for (let i = 0; i < 3; i++) { const l = cyl(0.12, 1.4, 0x7a5530, -0.2 + i * 0.25, 0.12, 0.8); l.rotation.z = Math.PI / 2; add(l); }
      break;
    case "quarry":
      add(box(1.8, 0.3, 1.8, 0x77756d), box(1.2, 0.3, 1.2, 0x8f8d84, 0, 0.3), box(0.6, 0.3, 0.6, 0xa4a297, 0, 0.6));
      break;
    case "mine":
      add(box(1.8, 0.8, 1.6, 0x5e5650), box(0.6, 0.5, 0.1, 0x1c1a18, 0, 0, 0.8), box(0.5, 0.25, 0.3, 0x8a6a55, 0.6, 0, 0.9));
      break;
    case "oilrig":
      add(box(0.9, 0.15, 0.9, 0x444444), cone(0.35, 1.6, 4, 0x2e2e2e, 0, 0.15), box(0.6, 0.1, 0.12, 0xd06030, 0.1, 1.2));
      break;
    case "generator":
      add(box(1.6, 0.7, 1.4, 0x6a7078), cyl(0.18, 1.2, 0x4a4e54, 0.5, 0.7, 0.3), cyl(0.18, 0.9, 0x4a4e54, -0.4, 0.7, -0.3),
        box(0.4, 0.2, 0.4, 0xf0d040, -0.4, 0.7, 0.4));
      break;
    case "woodwall":
      add(box(0.96, 0.7, 0.96, 0x8b6a3e));
      for (let i = -1; i <= 1; i++) add(cone(0.12, 0.25, 4, 0x6f5230, i * 0.3, 0.7, 0));
      break;
    case "stonewall":
      add(box(0.98, 0.9, 0.98, 0x9a978d), box(1.0, 0.12, 1.0, 0x86837a, 0, 0.9));
      break;
    case "gate":
      add(box(0.98, 0.9, 0.25, 0x6c5a40, 0, 0, 0), box(0.2, 1.1, 0.98, 0x9a978d, -0.4), box(0.2, 1.1, 0.98, 0x9a978d, 0.4));
      break;
    case "tower":
      add(box(0.7, 1.6, 0.7, 0x8b6a3e), box(1.0, 0.15, 1.0, 0x6f5230, 0, 1.6), cone(0.65, 0.5, 4, 0x8e3b2f, 0, 1.9, 0, Math.PI / 4));
      break;
    case "barracks":
      add(box(2.8, 0.8, 1.8, 0x6b6e4a), cone(1.8, 0.6, 4, 0x4e5236, 0, 0.8, 0, Math.PI / 4),
        cyl(0.05, 1.6, 0x3a3a3a, -1.2, 0, 1.0), box(0.5, 0.3, 0.04, 0xc0392b, -0.95, 1.3, 1.0));
      break;
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.size = s;
  return g;
}
