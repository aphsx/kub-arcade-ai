import * as THREE from 'three'
import { getWalkableHeight } from '@/game/world/Heightmap'
import { GroundCrack, park } from './BerserkerSkillVfx'
import { UV_VERTEX } from './HeavenfallVfx'
import { BILLBOARD_VERTEX, NOISE, ShapePool, type Tint } from './RangerWindVfx'

/**
 * Basic attacks of the Berserker (a wall of fire torn open by the axe, and the ground bursting under
 * the third blow) and the Summoner (fox spirits that fly from the staff and open into a lotus).
 * The other heroes' basics live with their skills.
 */

/** Fire dragged behind an axe head. The arc is centred on +Y of the plane, turned by `uRoll`. */
const FIRE_SWEEP_FRAGMENT = /* glsl */ `
  uniform float uT;
  uniform float uRoll;
  uniform vec3 uDeep;
  uniform vec3 uLight;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float a = atan(p.x, p.y) - uRoll;
    a = mod(a + 3.14159, 6.28318) - 3.14159;
    float head = mix(-1.0, 1.7, smoothstep(-0.08, 0.32, uT));
    float k = head - a;
    float span = 1.0 - smoothstep(1.05, 1.65, abs(a));
    if (k < 0.0 || r > 0.99 || span <= 0.0) discard;
    // tongues of flame lick outward and trail behind the head
    float n = noise(vec2(a * 5.0 + uT * 5.0, r * 6.0 - uT * 9.0));
    float lick = noise(vec2(a * 11.0 + uT * 8.0, uT * 5.0));
    float width = 0.66 * span * exp(-k * 0.5) * (1.0 - 0.55 * smoothstep(0.4, 1.0, uT));
    float outer = 0.98 - 0.24 * lick * smoothstep(0.0, 0.5, k + uT * 0.4);
    float edge = (r - (outer - width)) / max(width, 0.001);
    if (edge < 0.0 || edge > 1.0) discard;
    float burn = edge * 0.8 + n * 0.45 - smoothstep(0.35, 1.0, uT) * 0.75;
    float alpha = smoothstep(0.24, 0.42, burn);
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(0.05, 0.012, 0.015), uDeep, smoothstep(0.28, 0.5, burn));
    col = mix(col, uLight, smoothstep(0.55, 0.85, burn));
    col = mix(col, vec3(2.0, 1.6, 0.8), smoothstep(0.92, 1.1, burn));
    gl_FragColor = vec4(col, alpha * 0.96);
  }
`

/** A fang of fire leaping out of the ground. */
const FIRE_FANG_FRAGMENT = /* glsl */ `
  uniform float uT;
  uniform vec3 uDeep;
  uniform vec3 uLight;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    float rise = 1.0 - pow(1.0 - min(1.0, uT * 2.6), 3.0);
    float y = vUv.y / max(rise, 0.01);
    if (y > 1.0) discard;
    float n = noise(vec2(vUv.x * 5.0, vUv.y * 4.0 - uT * 7.0));
    float x = abs(vUv.x - 0.5 + (n - 0.5) * 0.3 * y + 0.12 * y * y) * 2.0;
    float w = 0.75 * pow(1.0 - y, 0.75) * smoothstep(-0.12, 0.12, y);
    float heat = (w - x) / 0.5 + (n - 0.5) * 0.4 - smoothstep(0.4, 1.0, uT) * 1.3;
    float alpha = smoothstep(0.0, 0.14, heat);
    if (alpha < 0.01) discard;
    vec3 col = mix(uDeep, uLight, smoothstep(0.15, 0.6, heat));
    col = mix(col, vec3(2.0, 1.6, 0.8), smoothstep(0.75, 1.2, heat));
    gl_FragColor = vec4(col, alpha);
  }
`

/** A spirit lotus: two rows of petals opening inside a thin moon ring. */
const LOTUS_FRAGMENT = /* glsl */ `
  uniform float uT;
  uniform float uRoll;
  uniform vec3 uDeep;
  uniform vec3 uLight;
  varying vec2 vUv;
  float petals(float a, float r, float n, float len, float fat) {
    float k = r / len;
    if (k > 1.0) return 0.0;
    float s = abs(fract(a * n / 6.28318) - 0.5) * 2.0;
    return smoothstep(0.0, 0.12, fat * pow(k, 0.6) * sqrt(1.0 - k) * 1.9 - s);
  }
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float open = 1.0 - pow(1.0 - min(1.0, uT * 1.8), 3.0);
    float a = atan(p.x, p.y) + uRoll + uT * 0.9;
    float fade = 1.0 - smoothstep(0.45, 1.0, uT);
    float back = petals(a + 0.3927, r, 8.0, 0.86 * open, 0.85);
    float front = petals(a, r, 8.0, 0.6 * open, 0.8);
    float at = 0.93 * open;
    float hoop = 1.0 - smoothstep(0.012, 0.03, abs(r - at));
    float heart = 1.0 - smoothstep(0.04, 0.17, r);
    float alpha = max(max(back * 0.6, front * 0.9), max(hoop, heart)) * fade;
    if (alpha < 0.01) discard;
    vec3 col = mix(uDeep, uLight, back * r * 0.75);
    col = mix(col, mix(uDeep * 1.5, uLight, smoothstep(0.1, 0.6, r)), front);
    col = mix(col, vec3(1.8, 1.35, 0.55), max(hoop, heart));
    gl_FragColor = vec4(col, alpha);
  }
`

/** A ribbon along the flight that always turns its width to the camera; its tails sway. */
const SPIRIT_VERTEX = /* glsl */ `
  uniform float uTime;
  varying vec2 vAt; // along (in widths, 0 = nose), across (-1..1)
  varying float vLen;
  varying float vBig;
  void main() {
    float width = length(modelMatrix[0].xyz);
    float len = length(modelMatrix[2].xyz);
    vLen = len / width * 2.0;
    vAt = vec2(uv.x * vLen, uv.y * 2.0 - 1.0);
    vBig = smoothstep(1.6, 1.9, width);
    vec4 p = modelViewMatrix * vec4(0.0, 0.0, -uv.x, 1.0);
    vec3 dir = mat3(modelViewMatrix) * vec3(0.0, 0.0, 1.0);
    vec3 side = normalize(cross(dir, p.xyz) + vec3(0.0, 0.0001, 0.0));
    float sway = sin(uv.x * 7.0 - uTime * 20.0) * 0.2 * uv.x;
    p.xyz += side * (uv.y - 0.5 + sway) * width;
    gl_Position = projectionMatrix * p;
  }
`
const SPIRIT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vAt;
  varying float vLen;
  varying float vBig;
  void main() {
    float x = vAt.x, y = abs(vAt.y);
    // a pointed face, widening to the cheeks, with two ears swept back
    float face = x < 0.75 ? 0.5 * sqrt(clamp(x / 0.75, 0.0, 1.0)) : 0.5 * sqrt(max(0.0, 1.0 - (x - 0.75) / 0.9));
    float head = smoothstep(0.0, 0.08, face - y);
    float e = clamp((x - 0.7) / 0.95, 0.0, 1.0);
    float ear = step(0.7, x) * step(x, 1.65) * smoothstep(0.0, 0.06, 0.2 * (1.0 - e) - abs(y - 0.36 - 0.42 * e));
    // three tails, five for the third shot
    float k = clamp((x - 0.9) / max(vLen - 0.9, 0.01), 0.0, 1.0);
    float tails = 0.0, core = 0.0;
    for (int i = 0; i < 3; i++) {
      if (i == 2 && vBig < 0.5) break;
      float at = float(i) * mix(0.42, 0.36, vBig) * sqrt(k) + 0.05 * sin(k * 12.0 - uTime * 16.0 + float(i) * 2.0) * k;
      float w = 0.2 * sin(3.14159 * pow(k, 0.55)) + 0.02;
      float d = abs(y - at);
      tails = max(tails, (1.0 - smoothstep(w * 0.7, w, d)) * step(0.001, k) * (1.0 - k));
      core = max(core, (1.0 - smoothstep(0.0, w * 0.6, d)) * step(0.001, k) * (1.0 - k));
    }
    float eye = 1.0 - smoothstep(0.05, 0.09, length(vec2((x - 0.72) * 0.6, y - 0.2)));
    float alpha = max(max(head, ear), tails * 0.95);
    if (alpha < 0.01) discard;
    vec3 teal = vec3(0.0, 0.42, 0.5);
    vec3 bright = vec3(0.4, 1.5, 1.45);
    vec3 col = mix(teal, bright, max(core, head * (1.0 - y * 1.4)));
    col = mix(col, vec3(1.8, 1.3, 0.45), max(ear * 0.9, vBig * core * 0.65));
    col = mix(col, vec3(0.0, 0.08, 0.12), eye * head);
    gl_FragColor = vec4(col, alpha);
  }
`

const EMBER: Tint = { deep: new THREE.Color(0.85, 0.07, 0), light: new THREE.Color(1.6, 0.58, 0.04) }
/** While Berserk or howling the fire runs blood red */
const BLOOD: Tint = { deep: new THREE.Color(0.75, 0, 0.03), light: new THREE.Color(1.8, 0.3, 0.05) }
export const SPIRIT: Tint = { deep: new THREE.Color(0, 0.16, 0.3), light: new THREE.Color(0.06, 0.95, 0.88) }

export class BasicAttackVfx {
  private readonly sweeps: ShapePool
  private readonly fangs: ShapePool
  private readonly lotuses: ShapePool
  /** Its own crack: the skills' cracks keep burning under it */
  private readonly quake: GroundCrack
  private readonly spiritGeo = new THREE.PlaneGeometry(1, 1, 24, 1)
  private readonly spiritMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: SPIRIT_VERTEX,
    fragmentShader: SPIRIT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  /** Never shown; boot warms the spirit shader through it */
  private readonly warm = new THREE.Mesh(this.spiritGeo, this.spiritMat)
  private readonly at = new THREE.Vector3()

  constructor(private readonly scene: THREE.Scene) {
    this.sweeps = new ShapePool(scene, 4, new THREE.PlaneGeometry(2, 2), UV_VERTEX, FIRE_SWEEP_FRAGMENT)
    this.fangs = new ShapePool(scene, 10, new THREE.PlaneGeometry(1, 2).translate(0, 0.9, 0), BILLBOARD_VERTEX, FIRE_FANG_FRAGMENT)
    this.lotuses = new ShapePool(scene, 8, new THREE.PlaneGeometry(2, 2), UV_VERTEX, LOTUS_FRAGMENT)
    this.quake = new GroundCrack(scene)
    park(scene, this.warm)
  }

  /** The third blow comes straight down and splits the ground ahead. */
  axeSweep(p: THREE.Vector3, yaw: number, step: 0 | 1 | 2, reach: number, raging: boolean): void {
    const tint = raging ? BLOOD : EMBER
    const size = raging ? 1.15 : 1
    if (step < 2) {
      this.at.set(p.x, p.y + 1.05, p.z)
      // the far side is tipped up toward the camera behind the player
      this.sweeps.start(this.at, reach * 1.4 * size, 0.36, { yaw, pitch: Math.PI / 2 - 0.3, flip: step === 1, tint })
      return
    }
    this.at.set(p.x, p.y + 1.3, p.z)
    this.sweeps.start(this.at, reach * 1.55 * size, 0.42, { yaw: yaw - Math.PI / 2 + 0.4, roll: 1.15, tint })
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    for (let i = 0; i < 5; i++) {
      const side = (i - 2) * 0.95
      const d = reach * 0.8 + (2 - Math.abs(i - 2)) * 0.55
      const x = p.x + sin * d + cos * side
      const z = p.z + cos * d - sin * side
      this.at.set(x, getWalkableHeight(x, z), z)
      this.fangs.start(this.at, (0.95 + (2 - Math.abs(i - 2)) * 0.2) * size, 0.42 + Math.random() * 0.12, { roll: (i - 2) * -0.2, tint })
    }
    const x = p.x + sin * reach * 0.9
    const z = p.z + cos * reach * 0.9
    this.at.set(x, getWalkableHeight(x, z), z)
    this.quake.start(this.at, reach * 0.85, 0.5)
  }

  /** A spirit for one projectile. Geometry and material are shared, so it is free to throw away. */
  spirit(size: number, tail: number, yaw: number): THREE.Mesh {
    const m = new THREE.Mesh(this.spiritGeo, this.spiritMat)
    m.scale.set(size, size, tail)
    m.rotation.y = yaw
    m.renderOrder = 3
    m.frustumCulled = false
    return m
  }

  /** Standing across `yaw`, or lying flat. */
  lotus(pos: THREE.Vector3, size: number, sec: number, yaw: number, flat: boolean): void {
    this.lotuses.start(pos, size, sec, { yaw, roll: Math.random() * 6, pitch: flat ? -Math.PI / 2 : 0, tint: SPIRIT })
  }

  hasActive(): boolean {
    return this.sweeps.active || this.fangs.active || this.lotuses.active || this.quake.active
  }

  update(dt: number): void {
    this.spiritMat.uniforms.uTime.value += dt
    this.sweeps.update(dt)
    this.fangs.update(dt)
    this.lotuses.update(dt)
    this.quake.update(dt)
  }

  stop(): void {
    this.sweeps.stop()
    this.fangs.stop()
    this.lotuses.stop()
    this.quake.stop()
  }

  dispose(): void {
    this.sweeps.dispose()
    this.fangs.dispose()
    this.lotuses.dispose()
    this.quake.dispose()
    this.scene.remove(this.warm)
    this.spiritGeo.dispose()
    this.spiritMat.dispose()
  }
}
