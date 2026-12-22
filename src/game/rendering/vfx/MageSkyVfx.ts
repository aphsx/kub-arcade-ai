import * as THREE from 'three'
import { NOISE } from './RangerWindVfx'
import { Backdrop, SealPool } from './SpectacleVfx'

/** The Mage's big pieces: astral seals (gates for the comet, a halo over her head) and the night that closes around R. */

/** An astrolabe: turning rings, a twelve-point star of thin lines, and four-point stars riding the rim. */
const ASTRAL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  varying vec2 vUv;
  float ring(float r, float at, float w) { return 1.0 - smoothstep(w * 0.55, w, abs(r - at)); }
  mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
  float square(vec2 p, float a, float s) {
    p = abs(turn(a) * p);
    return 1.0 - smoothstep(0.007, 0.016, abs(max(p.x, p.y) - s));
  }
  float star(vec2 p, float s) {
    p = abs(p) / s;
    return 1.0 - smoothstep(0.85, 1.0, pow(p.x, 0.58) + pow(p.y, 0.58));
  }
  void main() {
    vec2 p = (vUv * 2.0 - 1.0) / max(uGrow, 0.05);
    float r = length(p);
    if (r > 1.0) discard;
    float t = uTime * 0.6;
    float ink = max(ring(r, 0.8, 0.018), max(ring(r, 0.7, 0.01), ring(r, 0.34, 0.014)));
    float a = atan(p.x, p.y);
    ink = max(ink, step(0.5, fract((a + t) * 5.7296)) * ring(r, 0.75, 0.032));
    ink = max(ink, max(square(p, t, 0.48), max(square(p, t + 0.5236, 0.48), square(p, t + 1.0472, 0.48))) * 0.85);
    // eight stars on the rim: fold the plane into one sector
    float sector = 0.7854;
    float k = mod(a - t * 1.4 + sector * 0.5, sector) - sector * 0.5;
    float rim = star(vec2(sin(k), cos(k)) * r - vec2(0.0, 0.8), 0.16);
    float heart = star(turn(-t * 2.0) * p, 0.42);
    float disc = 1.0 - smoothstep(0.78, 0.8, r);
    float lit = max(ink, max(rim, heart));
    float alpha = max(lit, disc * 0.4) * uOpacity;
    if (alpha < 0.01) discard;
    vec3 col = mix(vec3(0.03, 0.02, 0.24), vec3(0.08, 0.7, 1.45), ink);
    col = mix(col, vec3(1.3, 1.5, 1.75), max(rim, heart));
    gl_FragColor = vec4(col, alpha);
  }
`

/** Night sky with drifting aurora, twinkling four-point stars and stars falling through it. */
const NIGHT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uGrow;
  uniform float uOpacity;
  varying vec2 vUv;
  ${NOISE}
  float stars(vec2 uv, vec2 n, float t) {
    vec2 q = uv * n;
    vec2 cell = floor(q);
    float pick = hash(cell);
    if (pick < 0.62) return 0.0;
    vec2 off = vec2(hash(cell + 3.0), hash(cell + 9.0)) * 0.5 - 0.25;
    vec2 d = abs(fract(q) - 0.5 - off) / (0.12 + 0.24 * fract(pick * 13.0));
    float twinkle = 0.6 + 0.4 * sin(t * 3.0 + pick * 40.0);
    return (1.0 - smoothstep(0.6, 1.0, pow(d.x, 0.6) + pow(d.y, 0.6))) * twinkle;
  }
  void main() {
    float h = vUv.y;
    float top = 1.0 - smoothstep(0.72, 1.0, h);
    float veil = smoothstep(uGrow * 1.15, uGrow * 1.15 - 0.15, h);
    float base = uOpacity * top * veil * smoothstep(0.0, 0.07, h);
    if (base < 0.01) discard;
    float a = vUv.x * 6.28318;
    vec2 dir = vec2(sin(a), cos(a));
    vec3 col = mix(vec3(0.02, 0.015, 0.11), vec3(0.07, 0.03, 0.26), noise(dir * 3.0 + vec2(h * 4.0, uTime * 0.2)));
    // aurora: curtains hanging from a wavering line
    float wave = 0.24 + 0.16 * noise(dir * 2.2 + uTime * 0.25);
    float curtain = smoothstep(wave, wave + 0.04, h) * exp(-(h - wave) * 5.5);
    curtain *= 0.45 + 0.55 * noise(vec2(dir.x * 16.0 + dir.y * 9.0, uTime * 0.9));
    col += mix(vec3(0.0, 0.55, 0.85), vec3(0.35, 0.05, 0.9), clamp((h - wave) * 3.2, 0.0, 1.0)) * curtain;
    col += vec3(0.9, 1.25, 1.6) * max(stars(vUv, vec2(44.0, 7.0), uTime), 0.7 * stars(vUv + 0.31, vec2(80.0, 13.0), uTime));
    // a falling star in each of twelve slices, each on its own beat
    float slice = vUv.x * 12.0;
    float id = floor(slice);
    float beat = uTime * 0.8 + hash(vec2(id, 1.0));
    float go = fract(beat);
    vec2 q = vec2(fract(slice) - 0.85 + go * 0.75, h - 1.0 + go * 0.75);
    float along = (q.x * -0.5 + q.y * 0.5) * 1.4;
    float across = abs(q.x * 0.5 + q.y * 0.5);
    float streak = step(0.0, along) * exp(-along * 9.0) * (1.0 - smoothstep(0.004, 0.012, across));
    col += vec3(0.7, 1.4, 1.8) * streak * step(0.35, hash(vec2(id, floor(beat))));
    gl_FragColor = vec4(col, base * 0.94);
  }
`

export const astralSeals = (scene: THREE.Scene) => new SealPool(scene, 6, ASTRAL_FRAGMENT)
export const nightSky = (scene: THREE.Scene) => new Backdrop(scene, NIGHT_FRAGMENT, 14)
