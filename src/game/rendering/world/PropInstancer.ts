import * as THREE from 'three'
import type { PropAssetKey, TownV2AssetKey } from '@/game/assets/assetManifest'
import { chunkKey, worldToChunk, type ChunkManager } from '@/game/world/ChunkManager'

export type InstancedPropKey = PropAssetKey | TownV2AssetKey

export interface PropInstanceSpec {
  key: InstancedPropKey
  x: number
  y: number
  z: number
  rotY: number
  rotX?: number
  rotZ?: number
  scale: number
  scaleX?: number
  scaleY?: number
  scaleZ?: number
  colorHex?: number
  sway?: boolean
  canopyFade?: boolean
  castShadow?: boolean
}

export interface InstancerUniforms {
  uTime: { value: number }
  uPlayerPos: { value: THREE.Vector3 }
  uCamPos: { value: THREE.Vector3 }
}

/**
 * Foliage prop keys whose instanced materials get the "never crush to black"
 * lift: white base color (instanceColor must not double-multiply a dark
 * GLB baseColorFactor), zero metalness, roughness 0.85 and a faint green
 * emissive floor so canopies stay readable in shade.
 */
const FOLIAGE_KEY_RE = /tree|bush|fern|grass|flower|plant|lily|leaf|shrub|crop|ivy|vine/i

function isFoliagePropKey(key: InstancedPropKey): boolean {
  return FOLIAGE_KEY_RE.test(key)
}

const CANOPY_FADE_GLSL = /* glsl */ `
  vec3 seg = uPlayerPos - uCamPos;
  float segLen2 = max(0.001, dot(seg, seg));
  float tProj = clamp(dot(vWorldPos - uCamPos, seg) / segLen2, 0.0, 1.0);
  if (tProj > 0.12 && tProj < 0.98) {
    vec3 closest = uCamPos + seg * tProj;
    float radial = length(vWorldPos - closest);
    if (radial < 3.1 && vWorldPos.y > uPlayerPos.y + 1.1) {
      float fade = smoothstep(1.1, 3.1, radial);
      ivec2 p = ivec2(mod(gl_FragCoord.xy, 4.0));
      int idx = p.y * 4 + p.x;
      float bayer = 0.0;
      if (idx == 0) bayer = 0.0625;
      else if (idx == 1) bayer = 0.5625;
      else if (idx == 2) bayer = 0.1875;
      else if (idx == 3) bayer = 0.6875;
      else if (idx == 4) bayer = 0.8125;
      else if (idx == 5) bayer = 0.3125;
      else if (idx == 6) bayer = 0.9375;
      else if (idx == 7) bayer = 0.4375;
      else if (idx == 8) bayer = 0.25;
      else if (idx == 9) bayer = 0.75;
      else if (idx == 10) bayer = 0.125;
      else if (idx == 11) bayer = 0.625;
      else if (idx == 12) bayer = 1.0;
      else if (idx == 13) bayer = 0.5;
      else if (idx == 14) bayer = 0.875;
      else bayer = 0.375;
      if (fade < bayer) discard;
    }
  }
`

export function patchMaterialForInstancing(
  baseMat: THREE.Material,
  uniforms: InstancerUniforms,
  opts: {
    sway: boolean
    canopyFade: boolean
    grassDistanceFade?: boolean
    foliageLift?: boolean
  },
): THREE.Material {
  const mat = baseMat.clone()

  // Root-cause fix for pitch-black instanced trees: GLB foliage materials
  // often carry a dark baseColorFactor / vertex colors, and setColorAt()
  // instance colors MULTIPLY on top -> near-black canopies. Force a white
  // base so instanceColor is the only tint, kill metalness, lift roughness
  // and add a subtle emissive floor so shade never crushes to black.
  if (opts.foliageLift) {
    const std = mat as THREE.MeshStandardMaterial
    if ('color' in std) std.color.setHex(0xffffff)
    if ('metalness' in std) std.metalness = 0
    if ('roughness' in std) std.roughness = 0.85
    if ('emissive' in std) {
      ;(std as THREE.MeshStandardMaterial).emissive.setHex(0x0b1f12)
    }
  }

  if (!opts.sway && !opts.canopyFade && !opts.grassDistanceFade) return mat

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos
    shader.uniforms.uCamPos = uniforms.uCamPos

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform vec3 uPlayerPos;
      varying vec3 vWorldPos;`,
    )

    if (opts.sway || opts.grassDistanceFade) {
      const grassFadeCode = opts.grassDistanceFade
        ? `
        float gDist = distance(instOrigin.xz, uPlayerPos.xz);
        float gScale = 1.0 - smoothstep(60.0, 85.0, gDist);
        transformed *= gScale;`
        : ''
      const swayCode = opts.sway
        ? `
        float swayMask = clamp(position.y * 0.25, 0.0, 1.5);
        float phase = uTime * 1.45 + instOrigin.x * 0.23 + instOrigin.z * 0.19;
        transformed.x += sin(phase) * 0.13 * swayMask;
        transformed.z += cos(phase * 0.85) * 0.08 * swayMask;`
        : ''
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 instOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        ${grassFadeCode}
        ${swayCode}`,
      )
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      #ifdef USE_INSTANCING
        vWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`,
    )

    if (opts.canopyFade) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uPlayerPos;
        uniform vec3 uCamPos;
        varying vec3 vWorldPos;`,
      )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `${CANOPY_FADE_GLSL}
        #include <dithering_fragment>`,
      )
    }
  }
  mat.customProgramCacheKey = () =>
    `vr_inst_${opts.sway ? 'sway' : 'static'}_${opts.canopyFade ? 'fade' : 'solid'}_${opts.grassDistanceFade ? 'gfade' : 'gfull'}`
  return mat
}

/**
 * Per-Chunk Batched PropInstancer: groups repeating .glb props (trees, bushes, rocks, flowers)
 * and crossed-quad grass tufts into per-chunk InstancedMeshes attached to ChunkManager groups
 * so distant chunks cost 0 GPU draw calls while active chunks run GLSL wind + canopy fade.
 */
export class PropInstancer {
  public readonly uniforms: InstancerUniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3() },
    uCamPos: { value: new THREE.Vector3() },
  }

  private readonly chunkBuckets = new Map<string, Map<string, PropInstanceSpec[]>>()
  private readonly createdMeshes: THREE.InstancedMesh[] = []

  public add(spec: PropInstanceSpec): void {
    const { cx, cz } = worldToChunk(spec.x, spec.z)
    const cKey = chunkKey(cx, cz)
    let perChunk = this.chunkBuckets.get(cKey)
    if (!perChunk) {
      perChunk = new Map()
      this.chunkBuckets.set(cKey, perChunk)
    }
    const bucketKey = `${spec.key}|${spec.sway ? 1 : 0}|${spec.canopyFade ? 1 : 0}`
    let list = perChunk.get(bucketKey)
    if (!list) {
      list = []
      perChunk.set(bucketKey, list)
    }
    list.push(spec)
  }

  public update(timeSec: number, playerPos: THREE.Vector3, camPos: THREE.Vector3): void {
    this.uniforms.uTime.value = timeSec
    this.uniforms.uPlayerPos.value.copy(playerPos)
    this.uniforms.uCamPos.value.copy(camPos)
  }

  public flush(
    scene: THREE.Scene,
    cloneAsset: (key: InstancedPropKey, scale?: number) => THREE.Object3D | null,
    chunkManager?: ChunkManager,
  ): number {
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    const localMat = new THREE.Matrix4()
    const finalMat = new THREE.Matrix4()
    let totalDrawCalls = 0

    // Cache extracted template submeshes + patched materials across all chunks
    const templateCache = new Map<
      string,
      Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; matrix: THREE.Matrix4 }>
    >()

    const getTemplateSubs = (key: InstancedPropKey, sway: boolean, canopyFade: boolean) => {
      const cacheKey = `${key}|${sway ? 1 : 0}|${canopyFade ? 1 : 0}`
      const cached = templateCache.get(cacheKey)
      if (cached) return cached
      const template = cloneAsset(key, 1)
      if (!template) {
        templateCache.set(cacheKey, [])
        return []
      }
      template.updateMatrixWorld(true)
      const subs: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; matrix: THREE.Matrix4 }> = []
      template.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh || !mesh.geometry || !mesh.material) return
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        subs.push({
          geo: mesh.geometry,
          mat: patchMaterialForInstancing(mat, this.uniforms, {
            sway,
            canopyFade,
            foliageLift: isFoliagePropKey(key),
          }),
          matrix: mesh.matrixWorld.clone(),
        })
      })
      templateCache.set(cacheKey, subs)
      return subs
    }

    for (const [cKey, perChunk] of this.chunkBuckets.entries()) {
      const [cxStr, czStr] = cKey.split(',')
      const cx = Number(cxStr)
      const cz = Number(czStr)
      let targetParent: THREE.Object3D = scene
      if (chunkManager) {
        const rec = chunkManager.getChunk(cx, cz)
        if (rec) {
          if (!rec.group) {
            const g = new THREE.Group()
            g.name = `chunk_${cKey}`
            scene.add(g)
            chunkManager.attachChunkGroup(cx, cz, g)
          }
          if (rec.group) targetParent = rec.group
        }
      }

      for (const [bucketKey, items] of perChunk.entries()) {
        if (items.length === 0) continue
        const [rawKey, swayFlag, fadeFlag] = bucketKey.split('|')
        const key = rawKey as InstancedPropKey
        const sway = swayFlag === '1'
        const canopyFade = fadeFlag === '1'
        const subMeshes = getTemplateSubs(key, sway, canopyFade)

        for (const sub of subMeshes) {
          const inst = new THREE.InstancedMesh(sub.geo, sub.mat, items.length)
          inst.castShadow = items[0].castShadow ?? true
          inst.receiveShadow = true
          inst.frustumCulled = false

          let hasTint = false
          for (let i = 0; i < items.length; i++) {
            const it = items[i]
            dummy.position.set(it.x, it.y, it.z)
            dummy.rotation.set(it.rotX ?? 0, it.rotY, it.rotZ ?? 0)
            dummy.scale.set(
              it.scaleX ?? it.scale,
              it.scaleY ?? it.scale,
              it.scaleZ ?? it.scale,
            )
            dummy.updateMatrix()
            localMat.copy(sub.matrix)
            finalMat.multiplyMatrices(dummy.matrix, localMat)
            inst.setMatrixAt(i, finalMat)
            if (it.colorHex !== undefined) {
              color.setHex(it.colorHex)
              inst.setColorAt(i, color)
              hasTint = true
            } else {
              color.setHex(0xffffff)
              inst.setColorAt(i, color)
            }
          }
          inst.instanceMatrix.needsUpdate = true
          if (hasTint && inst.instanceColor) inst.instanceColor.needsUpdate = true
          inst.computeBoundingSphere()
          inst.frustumCulled = true
          targetParent.add(inst)
          this.createdMeshes.push(inst)
          totalDrawCalls += 1
        }
      }
    }

    this.chunkBuckets.clear()
    return totalDrawCalls
  }

  /**
   * Builds per-chunk InstancedMeshes of crossed-quad grass tufts with vertex wind ripple
   * and smooth vertex-shader distance fade (85u -> 60u from player).
   */
  public addGrassTufts(
    scene: THREE.Scene,
    tufts: Array<{ x: number; y: number; z: number; scale: number; rotY: number; colorHex: number }>,
    chunkManager?: ChunkManager,
  ): void {
    if (tufts.length === 0) return

    const positions = new Float32Array([
      -0.24, 0, 0, 0.24, 0, 0, 0.12, 0.38, 0,
      -0.24, 0, 0, 0.12, 0.38, 0, -0.12, 0.38, 0,
      0, 0, -0.24, 0, 0, 0.24, 0, 0.38, 0.12,
      0, 0, -0.24, 0, 0.38, 0.12, 0, 0.38, -0.12,
    ])
    const normals = new Float32Array(positions.length)
    for (let i = 0; i < normals.length; i += 3) {
      normals[i] = 0
      normals[i + 1] = 1
      normals[i + 2] = 0
    }
    const sharedGeo = new THREE.BufferGeometry()
    sharedGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    sharedGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))

    const baseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    })
    const sharedMat = patchMaterialForInstancing(baseMat, this.uniforms, {
      sway: true,
      canopyFade: false,
      grassDistanceFade: true,
    })

    // Bucket tufts by chunk so only active chunks draw grass
    const byChunk = new Map<string, typeof tufts>()
    for (const t of tufts) {
      const { cx, cz } = worldToChunk(t.x, t.z)
      const cKey = chunkKey(cx, cz)
      let arr = byChunk.get(cKey)
      if (!arr) {
        arr = []
        byChunk.set(cKey, arr)
      }
      arr.push(t)
    }

    const dummy = new THREE.Object3D()
    const col = new THREE.Color()

    for (const [cKey, list] of byChunk.entries()) {
      const [cxStr, czStr] = cKey.split(',')
      const cx = Number(cxStr)
      const cz = Number(czStr)
      let targetParent: THREE.Object3D = scene
      if (chunkManager) {
        const rec = chunkManager.getChunk(cx, cz)
        if (rec) {
          if (!rec.group) {
            const g = new THREE.Group()
            g.name = `chunk_${cKey}`
            scene.add(g)
            chunkManager.attachChunkGroup(cx, cz, g)
          }
          if (rec.group) targetParent = rec.group
        }
      }

      const inst = new THREE.InstancedMesh(sharedGeo, sharedMat, list.length)
      inst.castShadow = false
      inst.receiveShadow = true
      inst.frustumCulled = false

      for (let i = 0; i < list.length; i++) {
        const t = list[i]
        dummy.position.set(t.x, t.y, t.z)
        dummy.rotation.set(0, t.rotY, 0)
        dummy.scale.setScalar(t.scale)
        dummy.updateMatrix()
        inst.setMatrixAt(i, dummy.matrix)
        col.setHex(t.colorHex)
        inst.setColorAt(i, col)
      }
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      inst.computeBoundingSphere()
      inst.frustumCulled = true
      targetParent.add(inst)
      this.createdMeshes.push(inst)
    }
  }

  public dispose(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>()
    const disposedMats = new Set<THREE.Material>()
    for (const m of this.createdMeshes) {
      if (!disposedGeos.has(m.geometry)) {
        m.geometry.dispose()
        disposedGeos.add(m.geometry)
      }
      const mats = Array.isArray(m.material) ? m.material : [m.material]
      for (const mm of mats) {
        if (!disposedMats.has(mm)) {
          mm.dispose()
          disposedMats.add(mm)
        }
      }
    }
    this.createdMeshes.length = 0
  }
}
