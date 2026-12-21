import * as THREE from 'three'

/**
 * Global "anime JRPG" look: cel-shaded lighting + hand-painted colour drift.
 *
 * Instead of swapping every MeshStandardMaterial in the game (terrain, instanced props,
 * KayKit rigs, Kenney town kits all use it, often with custom onBeforeCompile hooks), we
 * patch three's built-in lighting chunks once, before the first shader compiles:
 *
 * - Direct light (sun, point, spot) is quantised into 3 tones: shadow, mid, lit.
 * - Shadow-map edges are tightened so cast shadows read as flat painted shapes.
 * - A soft rim light lifts silhouettes on the lit side (anime key/rim feel).
 * - Albedo gets a world-space "brush" drift (value + warm/cool hue), a painted top-light
 *   gradient and a small saturation lift, so flat Kenney palettes read as hand-painted.
 *
 * Skinned meshes (characters) skip the painted drift automatically (a varying set from
 * USE_SKINNING in the vertex stage) so their colours don't swim as they move. Other
 * materials can opt out with `material.defines.TOON_NO_PAINT = ''` (note: three resets
 * `defines` on MeshStandardMaterial.clone(), so this is best-effort for weapons).
 *
 * Indirect light (hemisphere sky/ground) is left smooth: it becomes the cool, bluish
 * shadow colour that hand-painted fantasy towns use.
 */

let installed = false

/** Shared helpers, injected once into each lit material's pars chunk. */
const TOON_HELPERS = /* glsl */ `
#ifndef TOON_HELPERS_DEFINED
#define TOON_HELPERS_DEFINED

varying float vToonSkinned;

float toonBand( float nl ) {
	// shadow -> mid (0.72) -> lit (1.0), with narrow soft steps so edges stay clean
	return smoothstep( 0.04, 0.12, nl ) * 0.72 + smoothstep( 0.46, 0.54, nl ) * 0.28;
}

float toonHash( vec2 p ) {
	p = fract( p * vec2( 123.34, 456.21 ) );
	p += dot( p, p + 45.32 );
	return fract( p.x * p.y );
}

float toonNoise( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = toonHash( i );
	float b = toonHash( i + vec2( 1.0, 0.0 ) );
	float c = toonHash( i + vec2( 0.0, 1.0 ) );
	float d = toonHash( i + vec2( 1.0, 1.0 ) );
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y );
}

vec3 toonPaint( vec3 col, vec3 viewPos, vec3 viewNormal ) {
	// view -> world without a matrix inverse (view matrix rotation is orthonormal)
	vec3 worldPos = ( vec4( viewPos, 0.0 ) * viewMatrix ).xyz + cameraPosition;
	vec3 worldN = normalize( ( vec4( viewNormal, 0.0 ) * viewMatrix ).xyz );

	vec2 q = worldPos.xz + vec2( worldPos.y * 0.37, worldPos.y * 0.61 );
	float broad = toonNoise( q * 0.16 );
	float stroke = toonNoise( q * 0.85 + broad * 2.0 );

	// brush value variation
	col *= 1.0 + ( broad - 0.5 ) * 0.16 + ( stroke - 0.5 ) * 0.07;
	// warm / cool hue drift, like layered paint
	col = mix( col, col * vec3( 1.07, 1.0, 0.88 ), smoothstep( 0.55, 0.85, broad ) * 0.55 );
	col = mix( col, col * vec3( 0.9, 0.97, 1.1 ), smoothstep( 0.45, 0.15, broad ) * 0.45 );
	// painted top-light: up-facing faces brighter, undersides darker
	col *= 0.88 + 0.2 * clamp( worldN.y * 0.5 + 0.5, 0.0, 1.0 );

	float l = dot( col, vec3( 0.299, 0.587, 0.114 ) );
	return max( mix( vec3( l ), col, 1.14 ), 0.0 );
}

vec3 toonCharacterColor( vec3 col ) {
	float l = dot( col, vec3( 0.299, 0.587, 0.114 ) );
	return max( mix( vec3( l ), col, 1.12 ), 0.0 );
}

vec3 toonRim( vec3 lightColor, float nl, vec3 normal, vec3 viewDir, vec3 albedo ) {
	float rim = smoothstep( 0.58, 0.66, 1.0 - saturate( dot( normal, viewDir ) ) );
	return lightColor * BRDF_Lambert( albedo ) * rim * step( 0.18, nl ) * 0.55;
}

#endif
`

/** Shadow step lives in lights_pars_begin so every lit shader that reads sun shadows has it. */
const TOON_SHADOW_HELPER = /* glsl */ `
#ifndef TOON_SHADOW_STEP_DEFINED
#define TOON_SHADOW_STEP_DEFINED
float toonShadowStep( float s ) {
	return smoothstep( 0.32, 0.62, s );
}
#endif
`

/** Vertex side: tells the fragment whether this draw is a skinned character. */
const TOON_VERTEX_PARS = /* glsl */ `
varying float vToonSkinned;
`
const TOON_VERTEX_MAIN = /* glsl */ `
#ifdef USE_SKINNING
	vToonSkinned = 1.0;
#else
	vToonSkinned = 0.0;
#endif
`

/** Applied at the top of each lit material's lighting setup, before material structs are built. */
const PAINT_DIFFUSE = /* glsl */ `
#ifdef TOON_NO_PAINT
	diffuseColor.rgb = toonCharacterColor( diffuseColor.rgb );
#else
	diffuseColor.rgb = vToonSkinned > 0.5
		? toonCharacterColor( diffuseColor.rgb )
		: toonPaint( diffuseColor.rgb, - vViewPosition, normal );
#endif
`

function replaceOnce(src: string, find: string, replacement: string, label: string, from = 0): string {
  const idx = src.indexOf(find, from)
  if (idx < 0) {
    console.warn(`[toonShading] could not patch ${label}; keeping three.js default`)
    return src
  }
  return src.slice(0, idx) + replacement + src.slice(idx + find.length)
}

function patchDirect(chunk: string, fnName: string, label: string): string {
  const start = chunk.indexOf(`void ${fnName}`)
  if (start < 0) {
    console.warn(`[toonShading] ${fnName} missing; keeping three.js default`)
    return chunk
  }
  return replaceOnce(
    chunk,
    'vec3 irradiance = dotNL * directLight.color;',
    `vec3 irradiance = toonBand( dotNL ) * directLight.color;
	reflectedLight.directDiffuse += toonRim( directLight.color, dotNL, geometryNormal, geometryViewDir, material.diffuseColor );`,
    label,
    start,
  )
}

/**
 * Patches three.js shader chunks for the whole app. Safe to call many times; must run
 * before the first lit material compiles (GameEngine, previews and icon bakers call it).
 */
export function installToonShading(): void {
  if (installed) return
  installed = true
  const C = THREE.ShaderChunk as unknown as Record<string, string>

  // Helpers + banded direct light per lighting model
  C.lights_physical_pars_fragment = TOON_HELPERS + patchDirect(C.lights_physical_pars_fragment, 'RE_Direct_Physical', 'physical direct light')
  C.lights_lambert_pars_fragment = TOON_HELPERS + patchDirect(C.lights_lambert_pars_fragment, 'RE_Direct_Lambert', 'lambert direct light')
  C.lights_phong_pars_fragment = TOON_HELPERS + patchDirect(C.lights_phong_pars_fragment, 'RE_Direct_BlinnPhong', 'phong direct light')

  // Softer, flatter PBR highlight so props read as painted rather than plastic
  C.lights_physical_pars_fragment = replaceOnce(
    C.lights_physical_pars_fragment,
    'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );',
    'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material ) * 0.45;',
    'physical specular',
  )

  // Painted albedo drift (runs after normals are known, before material structs are filled)
  C.lights_physical_fragment = PAINT_DIFFUSE + C.lights_physical_fragment
  C.lights_lambert_fragment = PAINT_DIFFUSE + C.lights_lambert_fragment
  C.lights_phong_fragment = PAINT_DIFFUSE + C.lights_phong_fragment

  // Skinned flag for the fragment stage (both chunks are in every lit standard vertex shader)
  C.shadowmap_pars_vertex = TOON_VERTEX_PARS + C.shadowmap_pars_vertex
  C.shadowmap_vertex = C.shadowmap_vertex + TOON_VERTEX_MAIN

  // Crisp cast-shadow shapes from the sun (directional lights only)
  C.lights_pars_begin = C.lights_pars_begin + TOON_SHADOW_HELPER
  const begin = C.lights_fragment_begin
  const lines = begin.split('\n').map((line) => {
    if (!line.includes('getShadow( directionalShadowMap')) return line
    return line.replace('? getShadow(', '? toonShadowStep( getShadow(').replace(') : 1.0;', ') ) : 1.0;')
  })
  C.lights_fragment_begin = lines.join('\n')
}

/** Marks a material (or every material under a root) so it skips the world-space paint drift. */
export function markNoPaint(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const defines = (m.defines ??= {}) as Record<string, string>
      if (defines.TOON_NO_PAINT === undefined) {
        defines.TOON_NO_PAINT = ''
        m.needsUpdate = true
      }
    }
  })
}

/** Renderer defaults for the stylised look: neutral tone mapping keeps the bright palette saturated. */
export function applyToonRendererSettings(renderer: THREE.WebGLRenderer, exposure = 1): void {
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = exposure
}
