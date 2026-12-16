import * as THREE from 'three'
import type { PropAssetKey } from '@/game/assets/assetManifest'

export interface PropInstanceSpec {
  key: PropAssetKey
  x: number
  y: number
  z: number
  rotY: number
  scale: number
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

function patchMaterialForInstancing(
  baseMat: THREE.Material,
  uniforms: InstancerUniforms,
  opts: { sway: boolean; canopyFade: boolean },
): THREE.Material {
  const mat = baseMat.clone()
  if (!opts.sway && !opts.canopyFade) return mat

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime
    shader.uniforms.uPlayerPos = uniforms.uPlayerPos
    shader.uniforms.uCamPos = uniforms.uCamPos

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      varying vec3 vWorldPos;`,
    )

    if (opts.sway) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayMask = clamp(position.y * 0.25, 0.0, 1.5);
        #ifdef USE_INSTANCING
          vec4 instOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 instOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float phase = uTime * 1.45 + instOrigin.x * 0.23 + instOrigin.z * 0.19;
        transformed.x += sin(phase) * 0.13 * swayMask;
        transformed.z += cos(phase * 0.85) * 0.08 * swayMask;`,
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
    `vr_inst_${opts.sway ? 'sway' : 'static'}_${opts.canopyFade ? 'fade' : 'solid'}`
  return mat
}

/**
 * Batches repeating .glb props (trees, bushes, rocks, grass tufts) into THREE.InstancedMesh
 * with GLSL vertex wind sway and 4x4 Bayer Canopy Occlusion Fade for 60 FPS dense forests.
 */
export class PropInstancer {
  public readonly uniforms: InstancerUniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3() },
    uCamPos: { value: new THREE.Vector3() },
  }

  private readonly buckets = new Map<string, PropInstanceSpec[]>()
  private readonly createdMeshes: THREE.InstancedMesh[] = []

  public add(spec: PropInstanceSpec): void {
    const bucketKey = `${spec.key}|${spec.sway ? 1 : 0}|${spec.canopyFade ? 1 : 0}`
    let list = this.buckets.get(bucketKey)
    if (!list) {
      list = []
      this.buckets.set(bucketKey, list)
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
    cloneAsset: (key: PropAssetKey, scale?: number) => THREE.Object3D | null,
  ): number {
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    const localMat = new THREE.Matrix4()
    const finalMat = new THREE.Matrix4()
    let totalDrawCalls = 0

    for (const [bucketKey, items] of this.buckets.entries()) {
      if (items.length === 0) continue
      const [rawKey, swayFlag, fadeFlag] = bucketKey.split('|')
      const key = rawKey as PropAssetKey
      const sway = swayFlag === '1'
      const canopyFade = fadeFlag === '1'

      const template = cloneAsset(key, 1)
      if (!template) continue
      template.updateMatrixWorld(true)

      const subMeshes: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; matrix: THREE.Matrix4 }> = []
      template.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh || !mesh.geometry || !mesh.material) return
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
        subMeshes.push({
          geo: mesh.geometry,
          mat: patchMaterialForInstancing(mat, this.uniforms, { sway, canopyFade }),
          matrix: mesh.matrixWorld.clone(),
        })
      })

      for (const sub of subMeshes) {
        const inst = new THREE.InstancedMesh(sub.geo, sub.mat, items.length)
        inst.castShadow = items[0].castShadow ?? true
        inst.receiveShadow = true
        inst.frustumCulled = false

        let hasTint = false
        for (let i = 0; i < items.length; i++) {
          const it = items[i]
          dummy.position.set(it.x, it.y, it.z)
          dummy.rotation.set(0, it.rotY, 0)
          dummy.scale.setScalar(it.scale)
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
        scene.add(inst)
        this.createdMeshes.push(inst)
        totalDrawCalls += 1
      }
    }

    this.buckets.clear()
    return totalDrawCalls
  }

  /**
   * Builds a single draw-call InstancedMesh of crossed-quad grass tufts with vertex wind ripple.
   */
  public addGrassTufts(
    scene: THREE.Scene,
    tufts: Array<{ x: number; y: number; z: number; scale: number; rotY: number; colorHex: number }>,
  ): void {
    if (tufts.length === 0) return

    // Crossed-quad soft grass tuft geometry (natural height & width, never spiky black triangles)
    const positions = new Float32Array([
      // Quad A
      -0.24, 0, 0, 0.24, 0, 0, 0.12, 0.38, 0,
      -0.24, 0, 0, 0.12, 0.38, 0, -0.12, 0.38, 0,
      // Quad B (90 deg rotated)
      0, 0, -0.24, 0, 0, 0.24, 0, 0.38, 0.12,
      0, 0, -0.24, 0, 0.38, 0.12, 0, 0.38, -0.12,
    ])
    const normals = new Float32Array(positions.length)
    for (let i = 0; i < normals.length; i += 3) {
      normals[i] = 0
      normals[i + 1] = 1
      normals[i + 2] = 0
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))

    // Use MeshBasicMaterial so double-sided blades never turn pitch-black from back-face shading
    const baseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    })
    const mat = patchMaterialForInstancing(baseMat, this.uniforms, { sway: true, canopyFade: false })

    const inst = new THREE.InstancedMesh(geo, mat, tufts.length)
    inst.castShadow = false
    inst.receiveShadow = true
    inst.frustumCulled = false

    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    for (let i = 0; i < tufts.length; i++) {
      const t = tufts[i]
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
    scene.add(inst)
    this.createdMeshes.push(inst)
  }

  public dispose(): void {
    for (const m of this.createdMeshes) {
      m.geometry.dispose()
      if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose())
      else m.material.dispose()
    }
    this.createdMeshes.length = 0
  }
}
