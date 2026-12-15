// three.js low-poly renderer + mouse/touch input. Reads the Game; only changes it through its public actions.
import * as THREE from "three";
import { MAP, TICK, BUILDINGS, ZOMBIES, CLASS_LIST, type BuildingKind, type Terrain, type ClassKind, type ZombieKind } from "./config";
import { makeBuilding, unitModel, zombieModel, tintMaterial, RAGS } from "./models";
import { Game, idx, rng, type Building } from "./sim";

const TERRAIN_COLOR: Record<Terrain, number> = {
  grass: 0x6f9a4f, forest: 0x557f3e, stone: 0x8c8a80, iron: 0x8a6a55, oil: 0x6f8a4a, water: 0x3f78a8, rock: 0x6d665e,
};
const TERRAIN_H: Record<Terrain, number> = { grass: 0.2, forest: 0.2, stone: 0.22, iron: 0.22, oil: 0.2, water: 0.04, rock: 1.1 };
const flat = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
const ZOMBIE_KINDS: ZombieKind[] = ["walker", "runner", "brute"];

export interface ViewState {
  buildKind: BuildingKind | null;
  selected: number[];
  selectedBuilding: number | null;
  speed: number;
  paused: boolean;
  toast: string;
}

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.5, 300);
  target = new THREE.Vector3(MAP / 2, 0, MAP / 2);
  zoom = 0.75;
  state: ViewState = { buildKind: null, selected: [], selectedBuilding: null, speed: 1, paused: false, toast: "" };
  private terrain: THREE.InstancedMesh;
  private decor: { mesh: THREE.InstancedMesh; tiles: number[]; mats: THREE.Matrix4[]; shown: Uint8Array }[] = [];
  private bMeshes = new Map<number, { g: THREE.Group; bar: THREE.Mesh }>();
  private units = {} as Record<ClassKind, THREE.InstancedMesh>;
  private zombies = {} as Record<ZombieKind, THREE.InstancedMesh>;
  private barBg: THREE.InstancedMesh;
  private barFill: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private tracers: THREE.LineSegments;
  private ghost = new THREE.Group();
  private ghostTile: [number, number] | null = null;
  private boxEl: HTMLDivElement;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private seenVersion = { buildings: -1, fog: -1 };
  private keys = new Set<string>();
  private pointers = new Map<number, { x: number; y: number }>();
  private down: { x: number; y: number; t: number; button: number; touch: boolean } | null = null;
  private pinch = 0;
  private toastTimer = 0;
  private tmp = new THREE.Object3D();
  private ray = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);
  private cleanup: (() => void)[] = [];

  constructor(private host: HTMLElement, public game: Game, private onChange: () => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = "none";
    this.scene.background = new THREE.Color(0x0d1014);
    this.scene.fog = new THREE.Fog(0x0d1014, 40, 110);

    this.scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x3a3020, 1.1));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
    sun.position.set(MAP / 2 + 20, 40, MAP / 2 + 10);
    sun.target.position.set(MAP / 2, 0, MAP / 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
    this.scene.add(sun, sun.target);

    // Terrain: one instanced box per tile, colour carries fog of war.
    const n = MAP * MAP;
    this.terrain = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), n);
    this.terrain.receiveShadow = true;
    const r = rng(7);
    for (let y = 0; y < MAP; y++)
      for (let x = 0; x < MAP; x++) {
        const t = game.terrainAt(x, y), h = TERRAIN_H[t] + (t === "rock" ? r() * 0.8 : 0);
        this.tmp.position.set(x + 0.5, h / 2, y + 0.5); this.tmp.scale.set(1, h, 1); this.tmp.updateMatrix();
        this.terrain.setMatrixAt(idx(x, y), this.tmp.matrix);
        this.terrain.setColorAt(idx(x, y), new THREE.Color(0));
      }
    this.scene.add(this.terrain);

    // Decorations per resource tile: trees, stone, ore, oil.
    const decor = (t: Terrain, geo: THREE.BufferGeometry, color: number, per: number, place: (x: number, y: number, o: THREE.Object3D) => void) => {
      const tiles: number[] = [], mats: THREE.Matrix4[] = [];
      for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) if (game.terrainAt(x, y) === t)
        for (let k = 0; k < per; k++) { this.tmp.rotation.set(0, r() * 6, 0); this.tmp.scale.set(1, 1, 1); place(x, y, this.tmp); this.tmp.updateMatrix(); tiles.push(idx(x, y)); mats.push(this.tmp.matrix.clone()); }
      const mesh = new THREE.InstancedMesh(geo, flat(color), Math.max(1, tiles.length));
      mesh.castShadow = true; mesh.count = tiles.length;
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      tiles.forEach((_, i) => mesh.setMatrixAt(i, zero));
      this.scene.add(mesh);
      this.decor.push({ mesh, tiles, mats, shown: new Uint8Array(tiles.length) });
    };
    decor("forest", new THREE.ConeGeometry(0.3, 0.9, 5).translate(0, 0.65, 0), 0x2f5e2a, 2, (x, y, o) => { o.position.set(x + 0.2 + r() * 0.6, 0, y + 0.2 + r() * 0.6); const s = 0.8 + r() * 0.6; o.scale.set(s, s, s); });
    decor("stone", new THREE.DodecahedronGeometry(0.28, 0).translate(0, 0.3, 0), 0xb0ada2, 2, (x, y, o) => o.position.set(x + 0.25 + r() * 0.5, 0, y + 0.25 + r() * 0.5));
    decor("iron", new THREE.OctahedronGeometry(0.26, 0).translate(0, 0.32, 0), 0xb0603a, 2, (x, y, o) => o.position.set(x + 0.25 + r() * 0.5, 0, y + 0.25 + r() * 0.5));
    decor("oil", new THREE.CylinderGeometry(0.38, 0.38, 0.03, 7).translate(0, 0.21, 0), 0x111111, 1, (x, y, o) => o.position.set(x + 0.5, 0, y + 0.5));

    // Soldiers and zombies: one instanced draw per model; the instance colour tints only uniforms / rags.
    const instanced = (geo: THREE.BufferGeometry, max: number) => {
      const m = new THREE.InstancedMesh(geo, tintMaterial(), max);
      m.castShadow = true;
      m.frustumCulled = false; // instances span the whole map
      for (let i = 0; i < max; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); // instanceColor must exist before the first compile
      m.count = 0;
      this.scene.add(m);
      return m;
    };
    for (const c of CLASS_LIST) this.units[c] = instanced(unitModel(c), 400);
    for (const k of ZOMBIE_KINDS) this.zombies[k] = instanced(zombieModel(k), 4000);
    // Health bars: dark backing + coloured fill, turned to face the camera every frame.
    const barGeo = new THREE.PlaneGeometry(1, 0.07).translate(0.5, 0, 0);
    this.barBg = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false }) /* opaque: a transparent backing would draw after (over) the fill */, 600);
    this.barFill = new THREE.InstancedMesh(barGeo, new THREE.MeshBasicMaterial({ depthTest: false }), 600);
    for (let i = 0; i < 600; i++) this.barFill.setColorAt(i, new THREE.Color(1, 1, 1));
    this.barBg.renderOrder = 10; this.barFill.renderOrder = 11;
    this.barBg.frustumCulled = false; this.barFill.frustumCulled = false;
    this.barBg.count = 0; this.barFill.count = 0;
    this.scene.add(this.barBg, this.barFill);
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.3, 0.4, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7cf07c }), 400);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(2000 * 6), 3));
    tg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(2000 * 6), 3));
    this.tracers = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.tracers.frustumCulled = false;
    this.rings.frustumCulled = false;
    this.scene.add(this.rings, this.tracers, this.ghost);

    this.boxEl = document.createElement("div");
    Object.assign(this.boxEl.style, { position: "absolute", border: "1px solid #7cf07c", background: "rgba(124,240,124,0.12)", pointerEvents: "none", display: "none" });
    host.appendChild(this.boxEl);

    this.bindInput();
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    this.cleanup.push(() => ro.disconnect());
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.boxEl.remove();
  }

  // ---------- public actions for the HUD ----------
  setBuild(kind: BuildingKind | null) {
    this.state.buildKind = kind; this.state.selectedBuilding = null;
    this.ghost.clear(); this.ghostTile = null;
    if (kind) { const g = makeBuilding(kind); g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { const m = o as THREE.Mesh; m.material = (m.material as THREE.Material).clone(); (m.material as THREE.MeshLambertMaterial).transparent = true; (m.material as THREE.MeshLambertMaterial).opacity = 0.6; } }); this.ghost.add(g); this.ghost.visible = false; }
    this.onChange();
  }
  selectAll() { this.state.selected = this.game.units.map((u) => u.id); this.state.selectedBuilding = null; this.onChange(); }
  setSpeed(s: number) { this.state.speed = s; this.state.paused = false; this.onChange(); }
  togglePause() { this.state.paused = !this.state.paused; this.onChange(); }
  deselectBuilding() { this.state.selectedBuilding = null; this.onChange(); }
  toast(msg: string) { this.state.toast = msg; this.toastTimer = 2.5; this.onChange(); }
  focusCommand() { const c = this.game.buildings.get(this.game.commandId); if (c) this.target.set(c.x + 1.5, 0, c.y + 1.5); }

  // ---------- loop ----------
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    if (!this.state.paused) {
      this.acc += dt * this.state.speed;
      let steps = 0;
      while (this.acc >= TICK && steps++ < 12) { this.game.step(); this.acc -= TICK; }
      if (steps >= 12) this.acc = 0;
    }
    if (this.toastTimer > 0 && (this.toastTimer -= dt) <= 0) { this.state.toast = ""; this.onChange(); }
    this.panKeys(dt);
    this.sync();
    this.renderer.render(this.scene, this.camera);
  };

  private panKeys(dt: number) {
    const s = 22 * this.zoom * dt;
    if (this.keys.has("w") || this.keys.has("arrowup")) this.target.z -= s;
    if (this.keys.has("s") || this.keys.has("arrowdown")) this.target.z += s;
    if (this.keys.has("a") || this.keys.has("arrowleft")) this.target.x -= s;
    if (this.keys.has("d") || this.keys.has("arrowright")) this.target.x += s;
    this.target.x = Math.max(0, Math.min(MAP, this.target.x));
    this.target.z = Math.max(0, Math.min(MAP, this.target.z));
    this.camera.position.set(this.target.x, 26 * this.zoom, this.target.z + 19 * this.zoom);
    this.camera.lookAt(this.target);
  }

  private sync() {
    const g = this.game;
    if (this.seenVersion.fog !== g.version.fog) {
      this.seenVersion.fog = g.version.fog;
      const c = new THREE.Color();
      for (let i = 0; i < MAP * MAP; i++) {
        const k = g.visible[i] ? 1 : g.explored[i] ? 0.45 : 0.06;
        const t = g.terrain[i];
        c.setHex(TERRAIN_COLOR[t]);
        if (t === "grass") c.offsetHSL(0, 0, ((i * 2654435761) % 7) / 200 - 0.015);
        c.multiplyScalar(k);
        this.terrain.setColorAt(i, c);
      }
      this.terrain.instanceColor!.needsUpdate = true;
      for (const d of this.decor) {
        let changed = false;
        d.tiles.forEach((t, i) => { if (!d.shown[i] && g.explored[t]) { d.shown[i] = 1; d.mesh.setMatrixAt(i, d.mats[i]); changed = true; } });
        if (changed) d.mesh.instanceMatrix.needsUpdate = true;
      }
    }
    if (this.seenVersion.buildings !== g.version.buildings) {
      this.seenVersion.buildings = g.version.buildings;
      for (const [id, m] of this.bMeshes) if (!g.buildings.has(id)) { this.scene.remove(m.g, m.bar); this.bMeshes.delete(id); }
      for (const b of g.buildings.values()) if (!this.bMeshes.has(b.id)) {
        const mg = makeBuilding(b.kind), s = BUILDINGS[b.kind].size;
        mg.position.set(b.x + s / 2, 0.2, b.y + s / 2);
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.12), new THREE.MeshBasicMaterial({ color: 0x55dd55, depthTest: false }));
        bar.renderOrder = 10;
        this.scene.add(mg, bar);
        this.bMeshes.set(b.id, { g: mg, bar });
      }
      if (this.state.selectedBuilding && !g.buildings.has(this.state.selectedBuilding)) this.state.selectedBuilding = null;
    }
    for (const [id, m] of this.bMeshes) {
      const b = g.buildings.get(id)!, s = BUILDINGS[b.kind].size, f = b.hp / b.maxHp;
      m.bar.visible = f < 0.999 || id === this.state.selectedBuilding;
      if (m.bar.visible) {
        m.bar.position.set(b.x + s / 2, 2.6, b.y + s / 2);
        m.bar.scale.set(Math.max(0.01, f) * s * 0.9, 1, 1);
        m.bar.quaternion.copy(this.camera.quaternion);
        (m.bar.material as THREE.MeshBasicMaterial).color.setHex(f > 0.5 ? 0x55dd55 : f > 0.25 ? 0xe8c547 : 0xdd4444);
      }
    }
    const col = new THREE.Color();
    const now = performance.now() / 1000;
    const bars: { x: number; y: number; h: number; f: number; w: number }[] = [];
    // Soldiers: walking bob and sway, recoil kick when they fire.
    const sel = new Set(this.state.selected);
    const uc = { ranger: 0, rifleman: 0, sniper: 0, flamer: 0 } as Record<ClassKind, number>;
    let ri = 0;
    for (const u of g.units) {
      const m = this.units[u.cls], i = uc[u.cls]++;
      const moving = u.path.length > 0, ph = now * 11 + u.id;
      const kick = u.cooldown > 1 / u.rate - 0.08 ? -0.05 : 0;
      this.tmp.position.set(u.x + Math.cos(u.facing) * kick, 0.2 + (moving ? Math.abs(Math.sin(ph)) * 0.05 : 0), u.y + Math.sin(u.facing) * kick);
      this.tmp.rotation.set(moving ? Math.sin(ph) * 0.07 : 0, -u.facing, 0);
      this.tmp.scale.setScalar(1.25);
      this.tmp.updateMatrix(); m.setMatrixAt(i, this.tmp.matrix);
      m.setColorAt(i, col.setHex(u.color));
      if (sel.has(u.id)) {
        this.tmp.position.set(u.x, 0.215, u.y); this.tmp.rotation.set(0, 0, 0); this.tmp.scale.setScalar(1);
        this.tmp.updateMatrix(); this.rings.setMatrixAt(ri++, this.tmp.matrix);
      }
      if (u.hp < u.maxHp || sel.has(u.id)) bars.push({ x: u.x, y: u.y, h: 1.2, f: u.hp / u.maxHp, w: 0.5 });
    }
    for (const c of CLASS_LIST) { const m = this.units[c]; m.count = uc[c]; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    this.rings.count = ri; this.rings.instanceMatrix.needsUpdate = true;
    this.state.selected = this.state.selected.filter((id) => g.units.some((u) => u.id === id));
    // Zombies (only where the player can currently see): lurch and sway, harder when chasing.
    const zc = { walker: 0, runner: 0, brute: 0 } as Record<ZombieKind, number>;
    for (const z of g.zombies) {
      const tx = Math.floor(z.x), ty = Math.floor(z.y);
      if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP || !g.visible[idx(tx, ty)] || zc[z.kind] >= 4000) continue;
      const m = this.zombies[z.kind], i = zc[z.kind]++;
      const d = ZOMBIES[z.kind], active = z.mode !== "idle";
      const ph = now * (active ? 7 * d.speed + 3 : 2) + z.id * 1.7;
      this.tmp.position.set(z.x, 0.2 + (active ? Math.abs(Math.sin(ph)) * 0.04 * d.scale : 0), z.y);
      this.tmp.rotation.set(Math.sin(ph) * (active ? 0.12 : 0.05), -z.facing, Math.sin(ph * 0.5) * 0.06);
      this.tmp.scale.setScalar(d.scale);
      this.tmp.updateMatrix(); m.setMatrixAt(i, this.tmp.matrix);
      m.setColorAt(i, col.setHex(RAGS[z.id % RAGS.length]));
      if (z.kind === "brute" && z.hp < d.hp) bars.push({ x: z.x, y: z.y, h: 1.5, f: z.hp / d.hp, w: 0.8 });
    }
    for (const k of ZOMBIE_KINDS) { const m = this.zombies[k]; m.count = zc[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; }
    // Health bars (damaged or selected soldiers, damaged Brutes)
    const q = this.camera.quaternion, bp = new THREE.Vector3(), bs = new THREE.Vector3(), bm = new THREE.Matrix4();
    const nb = Math.min(bars.length, 600);
    for (let i = 0; i < nb; i++) {
      const b = bars[i];
      bp.set(b.x - b.w / 2, 0.2 + b.h, b.y);
      this.barBg.setMatrixAt(i, bm.compose(bp, q, bs.set(b.w, 1, 1)));
      this.barFill.setMatrixAt(i, bm.compose(bp, q, bs.set(Math.max(0.001, b.w * b.f), 1, 1)));
      this.barFill.setColorAt(i, col.setHex(b.f > 0.5 ? 0x55dd55 : b.f > 0.25 ? 0xe8c547 : 0xdd4444));
    }
    this.barBg.count = nb; this.barFill.count = nb;
    this.barBg.instanceMatrix.needsUpdate = true; this.barFill.instanceMatrix.needsUpdate = true;
    this.barFill.instanceColor!.needsUpdate = true;
    // Tracers
    const pos = this.tracers.geometry.getAttribute("position") as THREE.BufferAttribute;
    const cols = this.tracers.geometry.getAttribute("color") as THREE.BufferAttribute;
    let ti = 0;
    for (const t of g.tracers) {
      if (ti >= 2000) break;
      pos.setXYZ(ti * 2, t.x1, 0.75, t.y1); pos.setXYZ(ti * 2 + 1, t.x2, 0.55, t.y2);
      const c = t.flame ? [1, 0.45, 0.1] : [1, 0.95, 0.6];
      cols.setXYZ(ti * 2, c[0], c[1], c[2]); cols.setXYZ(ti * 2 + 1, c[0], c[1], c[2]);
      ti++;
    }
    this.tracers.geometry.setDrawRange(0, ti * 2);
    pos.needsUpdate = true; cols.needsUpdate = true;
    // Placement ghost
    if (this.state.buildKind && this.ghostTile) {
      const [x, y] = this.ghostTile, s = BUILDINGS[this.state.buildKind].size;
      this.ghost.visible = true;
      this.ghost.position.set(x + s / 2, 0.2, y + s / 2);
      const ok = !g.placeError(this.state.buildKind, x, y);
      this.ghost.traverse((o) => { if ((o as THREE.Mesh).isMesh) ((o as THREE.Mesh).material as THREE.MeshLambertMaterial).emissive.setHex(ok ? 0x105010 : 0x601010); });
    }
  }

  // ---------- input ----------
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private groundAt(cx: number, cy: number) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.ground, p) ? p : null;
  }
  private tileFor(kind: BuildingKind, p: THREE.Vector3): [number, number] {
    const s = BUILDINGS[kind].size;
    return [Math.floor(p.x - s / 2 + 0.5), Math.floor(p.z - s / 2 + 0.5)];
  }

  private tap(cx: number, cy: number, shift: boolean) {
    const p = this.groundAt(cx, cy);
    if (!p) return;
    const g = this.game;
    if (this.state.buildKind) {
      const kind = this.state.buildKind, [x, y] = this.tileFor(kind, p);
      const err = g.placeError(kind, x, y);
      if (err) this.toast(err);
      else {
        g.place(kind, x, y);
        // Walls stay in build mode so you can draw lines of them.
        if (!["woodwall", "stonewall"].includes(kind)) this.setBuild(null);
      }
      this.onChange();
      return;
    }
    let best: number | null = null, bd = 0.5;
    for (const u of g.units) { const d = (u.x - p.x) ** 2 + (u.y - p.z) ** 2; if (d < bd) { bd = d; best = u.id; } }
    if (best !== null) {
      this.state.selected = shift ? [...new Set([...this.state.selected, best])] : [best];
      this.state.selectedBuilding = null;
    } else if (this.state.selected.length && !shift) {
      g.order(this.state.selected, p.x, p.z);
    } else {
      const b: Building | undefined = g.buildingAt(p.x, p.z);
      this.state.selectedBuilding = b ? b.id : null;
      this.state.selected = [];
    }
    this.onChange();
  }

  private bindInput() {
    const el = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, type: K | string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => t.removeEventListener(type, fn as EventListener));
    };
    on(el, "contextmenu", (e: MouseEvent) => e.preventDefault());
    on(el, "pointerdown", (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) { const [a, b] = [...this.pointers.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.down = null; return; }
      this.down = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button, touch: e.pointerType !== "mouse" };
    });
    on(el, "pointermove", (e: PointerEvent) => {
      const prev = this.pointers.get(e.pointerId);
      if (this.state.buildKind && e.pointerType === "mouse") {
        const p = this.groundAt(e.clientX, e.clientY);
        if (p) this.ghostTile = this.tileFor(this.state.buildKind, p);
      }
      if (!prev) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) this.zoom = Math.max(0.35, Math.min(1.6, this.zoom * (this.pinch / d)));
        this.pinch = d;
        return;
      }
      if (!this.down) return;
      const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
      const dragging = Math.hypot(dx, dy) > 8;
      if (!dragging) return;
      if (this.down.touch || this.down.button === 1 || this.down.button === 2) {
        // Pan: drag the map under the finger.
        const k = 0.045 * this.zoom;
        this.target.x -= (e.clientX - prev.x) * k; this.target.z -= (e.clientY - prev.y) * k;
        this.down.t = -1; // mark as drag
      } else if (this.down.button === 0 && !this.state.buildKind) {
        const r = el.getBoundingClientRect();
        Object.assign(this.boxEl.style, {
          display: "block", left: `${Math.min(this.down.x, e.clientX) - r.left}px`, top: `${Math.min(this.down.y, e.clientY) - r.top}px`,
          width: `${Math.abs(dx)}px`, height: `${Math.abs(dy)}px`,
        });
        this.down.t = -2; // box select
      }
    });
    on(el, "pointerup", (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = 0;
      const d = this.down;
      this.down = null;
      if (!d) return;
      if (d.t === -2) {
        this.boxEl.style.display = "none";
        const r = el.getBoundingClientRect(), v = new THREE.Vector3();
        const [x0, x1] = [Math.min(d.x, e.clientX), Math.max(d.x, e.clientX)], [y0, y1] = [Math.min(d.y, e.clientY), Math.max(d.y, e.clientY)];
        const picked = this.game.units.filter((u) => {
          v.set(u.x, 0.6, u.y).project(this.camera);
          const sx = r.left + ((v.x + 1) / 2) * r.width, sy = r.top + ((1 - v.y) / 2) * r.height;
          return sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1;
        }).map((u) => u.id);
        this.state.selected = e.shiftKey ? [...new Set([...this.state.selected, ...picked])] : picked;
        this.state.selectedBuilding = null;
        this.onChange();
        return;
      }
      if (d.t < 0) return; // was a pan
      if (d.button === 2) {
        if (this.state.buildKind) { this.setBuild(null); return; }
        const p = this.groundAt(e.clientX, e.clientY);
        if (p && this.state.selected.length) this.game.order(this.state.selected, p.x, p.z);
        return;
      }
      if (d.touch && this.state.buildKind) { const p = this.groundAt(e.clientX, e.clientY); if (p) this.ghostTile = this.tileFor(this.state.buildKind, p); }
      this.tap(e.clientX, e.clientY, e.shiftKey);
    });
    on(el, "wheel", (e: WheelEvent) => { e.preventDefault(); this.zoom = Math.max(0.35, Math.min(1.6, this.zoom * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });
    on(window, "keydown", (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === "escape") { this.setBuild(null); this.state.selected = []; this.state.selectedBuilding = null; this.onChange(); }
      if (k === " ") { this.state.paused = !this.state.paused; this.onChange(); }
    });
    on(window, "keyup", (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase()));
    on(window, "blur", () => this.keys.clear());
  }
}
