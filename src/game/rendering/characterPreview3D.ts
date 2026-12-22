import * as THREE from 'three'
import { resolveWeaponCombatProfile } from '@/game/combat/weaponProfiles'
import { WEAPON_STANCES } from '@/game/combat/weaponStances'
import type { ClonedCharacter } from '@/game/assets/assetLoader'
import { applyEquipmentToCharacter, type CloneModelFn } from '@/game/rendering/equipmentVisuals'
import type { EquipmentState } from '@/game/types'
import { updateStylizedMixer } from '@/game/rendering/style/chibiRig'

export interface CharacterPreviewOptions {
  autoRotate?: boolean
  bgAlpha?: boolean
  bgColor?: number
  cameraZ?: number
  cameraY?: number
  lookY?: number
  pedestal?: boolean
  pedestalColor?: number
}

const DEFAULT_OPTIONS: Required<Omit<CharacterPreviewOptions, 'bgColor'>> & {
  bgColor?: number
} = {
  autoRotate: false,
  bgAlpha: true,
  cameraZ: 4.2,
  cameraY: 1.45,
  lookY: 1.05,
  pedestal: true,
  pedestalColor: 0x2ca4ff,
}

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val
}

function findClip(
  clips: THREE.AnimationClip[],
  preferredNames: string[],
): THREE.AnimationClip | null {
  if (!clips.length) return null

  for (const name of preferredNames) {
    const found = clips.find((c) => c.name === name)
    if (found) return found
  }
  for (const name of preferredNames) {
    const lower = name.toLowerCase()
    const found = clips.find((c) => c.name.toLowerCase() === lower)
    if (found) return found
  }
  for (const name of preferredNames) {
    const lower = name.toLowerCase()
    const found = clips.find((c) => c.name.toLowerCase().includes(lower))
    if (found) return found
  }
  return null
}

function createRuneRingTexture(): THREE.CanvasTexture {
  const size = 512
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const cx = size * 0.5
  const cy = size * 0.5

  ctx.clearRect(0, 0, size, size)

  const grad = ctx.createRadialGradient(cx, cy, size * 0.3, cx, cy, size * 0.49)
  grad.addColorStop(0.0, 'rgba(90, 224, 212, 0.0)')
  grad.addColorStop(0.45, 'rgba(244, 198, 106, 0.28)')
  grad.addColorStop(0.62, 'rgba(116, 232, 220, 0.42)')
  grad.addColorStop(0.82, 'rgba(244, 198, 106, 0.16)')
  grad.addColorStop(1.0, 'rgba(244, 198, 106, 0.0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = 'rgba(255, 226, 154, 0.85)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.425, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(125, 238, 228, 0.65)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.365, 0, Math.PI * 2)
  ctx.stroke()

  const segments = 24
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(a)
    if (i % 3 === 0) {
      ctx.fillStyle = 'rgba(255, 236, 178, 0.95)'
      ctx.beginPath()
      ctx.moveTo(0, -size * 0.415)
      ctx.lineTo(6, -size * 0.395)
      ctx.lineTo(0, -size * 0.375)
      ctx.lineTo(-6, -size * 0.395)
      ctx.closePath()
      ctx.fill()
    } else {
      ctx.strokeStyle = 'rgba(150, 240, 232, 0.78)'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(0, -size * 0.41)
      ctx.lineTo(0, -size * 0.38)
      ctx.stroke()
    }
    ctx.restore()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

interface PedestalParts {
  group: THREE.Group
  runeMesh: THREE.Mesh
  runeMat: THREE.MeshBasicMaterial
  glowRingMat: THREE.MeshBasicMaterial
  disposables: Array<{ dispose: () => void }>
}

function buildPedestal(accentColor = 0x2ca4ff): PedestalParts {
  const group = new THREE.Group()
  group.name = 'CharacterPreviewPedestal'
  const disposables: Array<{ dispose: () => void }> = []

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x2b3142,
    roughness: 0.42,
    metalness: 0.18,
  })
  const studMat = new THREE.MeshStandardMaterial({
    color: 0x3a4258,
    roughness: 0.35,
    metalness: 0.22,
  })
  const inkBaseMat = new THREE.MeshStandardMaterial({
    color: 0x161820,
    roughness: 0.65,
    metalness: 0.1,
  })
  const accentRimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.35,
  })
  disposables.push(deckMat, studMat, inkBaseMat, accentRimMat)

  // Upper Stud platform
  const topGeo = new THREE.CylinderGeometry(1.06, 1.12, 0.12, 48)
  const topMesh = new THREE.Mesh(topGeo, deckMat)
  topMesh.position.y = -0.06
  topMesh.receiveShadow = true
  topMesh.castShadow = true
  group.add(topMesh)
  disposables.push(topGeo)

  // Chunky dark ink base
  const baseGeo = new THREE.CylinderGeometry(1.18, 1.26, 0.14, 48)
  const baseMesh = new THREE.Mesh(baseGeo, inkBaseMat)
  baseMesh.position.y = -0.19
  baseMesh.receiveShadow = true
  group.add(baseMesh)
  disposables.push(baseGeo)

  // 8 raised 3D Stud bumps around outer ring
  const studGeo = new THREE.CylinderGeometry(0.092, 0.098, 0.042, 16)
  disposables.push(studGeo)
  const studCount = 8
  const studRadius = 0.91
  for (let i = 0; i < studCount; i++) {
    const angle = (i / studCount) * Math.PI * 2
    const stud = new THREE.Mesh(studGeo, studMat)
    stud.position.set(Math.cos(angle) * studRadius, 0.015, Math.sin(angle) * studRadius)
    stud.receiveShadow = true
    stud.castShadow = true
    group.add(stud)
  }

  // Glowing class-colored neon rim
  const rimGeo = new THREE.TorusGeometry(1.075, 0.03, 14, 64)
  const rimMesh = new THREE.Mesh(rimGeo, accentRimMat)
  rimMesh.rotation.x = Math.PI * 0.5
  rimMesh.position.y = -0.012
  group.add(rimMesh)
  disposables.push(rimGeo)

  // Lower dark-steel trim ring
  const lowerRimGeo = new THREE.TorusGeometry(1.185, 0.02, 12, 64)
  const lowerRimMesh = new THREE.Mesh(lowerRimGeo, studMat)
  lowerRimMesh.rotation.x = Math.PI * 0.5
  lowerRimMesh.position.y = -0.125
  group.add(lowerRimMesh)
  disposables.push(lowerRimGeo)

  // Rotating hologram rune disc tinted to class accent
  const runeTex = createRuneRingTexture()
  const runeGeo = new THREE.PlaneGeometry(1.66, 1.66)
  const runeMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: accentColor,
  })
  const runeMesh = new THREE.Mesh(runeGeo, runeMat)
  runeMesh.rotation.x = -Math.PI * 0.5
  runeMesh.position.y = 0.005
  group.add(runeMesh)
  disposables.push(runeTex, runeGeo, runeMat)

  // Inner glowing energy ring
  const glowRingGeo = new THREE.TorusGeometry(0.73, 0.014, 10, 64)
  const glowRingMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const glowRingMesh = new THREE.Mesh(glowRingGeo, glowRingMat)
  glowRingMesh.rotation.x = Math.PI * 0.5
  glowRingMesh.position.y = 0.008
  group.add(glowRingMesh)
  disposables.push(glowRingGeo, glowRingMat)

  return { group, runeMesh, runeMat, glowRingMat, disposables }
}

/** Live interactive 360° animated 3D KayKit character turntable previewer. */
export class CharacterPreview3D {
  public canvas: HTMLCanvasElement | null
  public options: Required<Omit<CharacterPreviewOptions, 'bgColor'>> & { bgColor?: number }

  private renderer: THREE.WebGLRenderer | null
  private scene: THREE.Scene | null
  private camera: THREE.PerspectiveCamera | null
  private turntable: THREE.Group
  private characterAnchor: THREE.Group
  private pedestalParts: PedestalParts | null = null
  private lookTarget: THREE.Vector3
  private baseCameraZ: number
  private baseCameraY: number

  private disposed = false
  private running = false
  private rafId = 0
  private lastTime = 0
  private elapsed = 0
  private lastWidth = 0
  private lastHeight = 0

  private yaw = 0
  private yawVelocity = 0
  private pitch = 0
  private targetPitch = 0
  private readonly minPitch = -0.22
  private readonly maxPitch = 0.32
  private isDragging = false
  private activePointerId: number | null = null
  private lastPointerX = 0
  private lastPointerY = 0

  private equipment: Partial<EquipmentState> | null = null
  private cloneWeaponFn: CloneModelFn | null = null
  private animClips: THREE.AnimationClip[] = []
  private modelRoot: THREE.Object3D | null = null
  private mixer: THREE.AnimationMixer | null = null
  private idleAction: THREE.AnimationAction | null = null
  private oneshotAction: THREE.AnimationAction | null = null

  private pulseTimer = 0
  private readonly pulseDuration = 0.48
  private ringFlare = 0
  private resizeObserver: ResizeObserver | null = null

  constructor(canvas: HTMLCanvasElement, options?: CharacterPreviewOptions) {
    this.canvas = canvas
    this.options = { ...DEFAULT_OPTIONS, ...options }

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: this.options.bgAlpha,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      })
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
      this.renderer.outputColorSpace = THREE.SRGBColorSpace
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping
      this.renderer.toneMappingExposure = 1.08
      this.renderer.shadowMap.enabled = true
      this.renderer.shadowMap.type = THREE.PCFShadowMap
      if (this.options.bgAlpha) {
        this.renderer.setClearColor(0x000000, 0)
      } else {
        this.renderer.setClearColor(this.options.bgColor ?? 0x171412, 1)
      }
    } catch (err) {
      console.warn('[CharacterPreview3D] WebGLRenderer unavailable:', err)
      this.renderer = null
    }

    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60)
    this.lookTarget = new THREE.Vector3(0, this.options.lookY, 0)
    this.baseCameraZ = this.options.cameraZ
    this.baseCameraY = this.options.cameraY

    this.setupLighting()

    this.turntable = new THREE.Group()
    this.turntable.name = 'CharacterPreviewTurntable'
    this.scene.add(this.turntable)

    this.characterAnchor = new THREE.Group()
    this.characterAnchor.name = 'CharacterPreviewAnchor'
    this.turntable.add(this.characterAnchor)

    if (this.options.pedestal) {
      this.pedestalParts = buildPedestal(this.options.pedestalColor)
      this.turntable.add(this.pedestalParts.group)
    }

    this.bindEvents()
    this.updateCameraPosition()
    this.resize()
  }

  private setupLighting(): void {
    if (!this.scene) return
    const hemi = new THREE.HemisphereLight(0xfff0d4, 0x2c3947, 1.55)
    hemi.position.set(0, 6, 0)
    this.scene.add(hemi)

    const key = new THREE.DirectionalLight(0xffdfa8, 2.5)
    key.position.set(3.2, 5.4, 3.8)
    key.castShadow = true
    key.shadow.mapSize.width = 1024
    key.shadow.mapSize.height = 1024
    key.shadow.camera.near = 0.5
    key.shadow.camera.far = 16
    key.shadow.camera.left = -2.4
    key.shadow.camera.right = 2.4
    key.shadow.camera.top = 3.2
    key.shadow.camera.bottom = -1.2
    key.shadow.bias = -0.0005
    this.scene.add(key)

    const rim = new THREE.DirectionalLight(0x6bd8ec, 1.6)
    rim.position.set(-3.4, 3.6, -3.2)
    this.scene.add(rim)

    const fill = new THREE.DirectionalLight(0xffcba0, 0.9)
    fill.position.set(-2.6, 1.8, 2.8)
    this.scene.add(fill)
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.disposed || !this.canvas) return
    if (e.button !== 0 && e.pointerType === 'mouse') return
    this.isDragging = true
    this.activePointerId = e.pointerId
    this.lastPointerX = e.clientX
    this.lastPointerY = e.clientY
    this.yawVelocity = 0
    this.canvas.style.cursor = 'grabbing'
    try {
      this.canvas.setPointerCapture(e.pointerId)
    } catch {
      // Ignore if capture unsupported
    }
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging || this.disposed) return
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return
    const dx = e.clientX - this.lastPointerX
    const dy = e.clientY - this.lastPointerY
    this.lastPointerX = e.clientX
    this.lastPointerY = e.clientY

    const yawDelta = dx * 0.0115
    this.yaw += yawDelta
    this.yawVelocity = clamp(yawDelta * 42, -9, 9)
    this.targetPitch = clamp(this.targetPitch + dy * 0.0055, this.minPitch, this.maxPitch)
  }

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (!this.isDragging || !this.canvas) return
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return
    this.isDragging = false
    this.canvas.style.cursor = 'grab'
    if (this.activePointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this.activePointerId)
      } catch {
        // Ignore
      }
    }
    this.activePointerId = null
  }

  private readonly onMixerFinished = (e: { action: THREE.AnimationAction }): void => {
    if (!e || e.action !== this.oneshotAction) return
    this.oneshotAction = null
    if (this.idleAction) {
      this.idleAction.reset().fadeIn(0.28).play()
    }
  }

  private bindEvents(): void {
    if (!this.canvas) return
    this.canvas.style.touchAction = 'none'
    this.canvas.style.cursor = 'grab'
    this.canvas.style.userSelect = 'none'

    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('pointercancel', this.onPointerUp)

    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.disposed) this.resize()
      })
      this.resizeObserver.observe(this.canvas)
    }
  }

  private updateCameraPosition(): void {
    if (!this.camera) return
    const dy = this.baseCameraY - this.lookTarget.y
    const dz = this.baseCameraZ
    const radius = Math.sqrt(dy * dy + dz * dz)
    const baseElev = Math.atan2(dy, dz)
    const elev = clamp(baseElev + this.pitch, -0.15, 0.72)

    this.camera.position.set(
      0,
      this.lookTarget.y + Math.sin(elev) * radius,
      Math.cos(elev) * radius,
    )
    this.camera.lookAt(this.lookTarget)
  }

  private clearCharacter(): void {
    if (this.mixer) {
      this.mixer.removeEventListener('finished', this.onMixerFinished)
      this.mixer.stopAllAction()
      if (this.modelRoot) this.mixer.uncacheRoot(this.modelRoot)
      this.mixer = null
    }
    this.idleAction = null
    this.oneshotAction = null

    if (this.modelRoot) {
      this.modelRoot.parent?.remove(this.modelRoot)
      this.modelRoot = null
    }
  }

  public setCharacter(
    classId: string,
    equipment: Partial<EquipmentState> | null,
    cloneCharFn: (key: string) => ClonedCharacter | null,
    cloneWeaponFn: CloneModelFn | null,
    animClips: THREE.AnimationClip[],
  ): void {
    if (this.disposed) return
    this.clearCharacter()

    this.equipment = equipment
    this.cloneWeaponFn = cloneWeaponFn
    this.animClips = animClips.filter(Boolean)

    const cloned = cloneCharFn(classId)
    if (!cloned) return
    const modelRoot = cloned.root
    // A model with its own skeleton (Riftborn knight, warrior) brings its own clips
    if (cloned.animations?.length) {
      this.animClips = cloned.animations.filter(Boolean)
    }

    modelRoot.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) {
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
      }
    })

    modelRoot.position.set(0, 0, 0)
    modelRoot.rotation.set(0, 0, 0)
    modelRoot.scale.set(1, 1, 1)
    modelRoot.updateMatrixWorld(true)

    const box = new THREE.Box3().setFromObject(modelRoot)
    if (!box.isEmpty()) {
      const size = new THREE.Vector3()
      box.getSize(size)
      if (size.y > 0.05 && Number.isFinite(size.y)) {
        const uniformScale = clamp(2.0 / size.y, 0.35, 3.0)
        modelRoot.scale.setScalar(uniformScale)
        modelRoot.updateMatrixWorld(true)
        box.setFromObject(modelRoot)
      }
      const center = new THREE.Vector3()
      box.getCenter(center)
      modelRoot.position.set(-center.x, -box.min.y, -center.z)
    }

    this.characterAnchor.scale.set(1, 1, 1)
    this.characterAnchor.add(modelRoot)
    this.modelRoot = modelRoot

    applyEquipmentToCharacter(modelRoot, this.equipment, this.cloneWeaponFn || undefined)

    if (this.animClips.length > 0) {
      this.mixer = new THREE.AnimationMixer(modelRoot)
      this.mixer.addEventListener('finished', this.onMixerFinished)
      const idleClip = this.pickIdleClip()
      if (idleClip) {
        this.idleAction = this.mixer.clipAction(idleClip)
        this.idleAction.setLoop(THREE.LoopRepeat, Infinity)
        this.idleAction.reset().fadeIn(0.22).play()
      }
    }

    if (!this.running && this.lastWidth > 0 && this.lastHeight > 0 && this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera)
    }
  }

  private pickIdleClip(): THREE.AnimationClip | null {
    const weapon = this.equipment?.weapon
    const wModel = weapon?.weaponModel
    const stance = WEAPON_STANCES[resolveWeaponCombatProfile(wModel ?? null, weapon).kind].clips.idle
    const own = stance && this.animClips.some((c) => c.name === 'Backslash') && findClip(this.animClips, [stance])
    if (own) return own
    const preferred =
      wModel === 'bow'
        ? ['Bow_Idle', 'Ranged_Bow_Idle', 'Idle_A', 'Idle_B', 'Idle', 'idle']
        : wModel === 'axe' || wModel === 'hammer' || wModel === 'polearm'
          ? ['Melee_2H_Idle', 'Idle_A', 'Idle_B', 'Idle', 'idle']
          : ['Idle_A', 'Idle_B', 'Idle', 'idle']
    return findClip(this.animClips, preferred) || this.animClips[0] || null
  }

  public updateEquipment(
    equipment: Partial<EquipmentState> | null,
    cloneWeaponFn?: CloneModelFn | null,
  ): void {
    if (this.disposed || !this.modelRoot) return
    this.equipment = equipment
    if (cloneWeaponFn) this.cloneWeaponFn = cloneWeaponFn

    applyEquipmentToCharacter(this.modelRoot, this.equipment, this.cloneWeaponFn || undefined)

    if (this.mixer && this.animClips.length > 0) {
      const nextIdle = this.pickIdleClip()
      if (nextIdle && (!this.idleAction || this.idleAction.getClip() !== nextIdle)) {
        if (this.idleAction) this.idleAction.fadeOut(0.16)
        this.idleAction = this.mixer.clipAction(nextIdle)
        this.idleAction.setLoop(THREE.LoopRepeat, Infinity)
        this.idleAction.reset().fadeIn(0.16).play()
      }
    }

    this.pulseTimer = this.pulseDuration
    this.ringFlare = 1.0
    if (!this.isDragging) {
      this.yawVelocity += 2.35
    }

    if (this.mixer && this.animClips.length > 0) {
      const reactClip = findClip(this.animClips, [
        'Interact',
        'Cheer',
        'Use_Item',
        'Wave',
        'Jump_Idle',
      ])
      if (reactClip && (!this.idleAction || reactClip !== this.idleAction.getClip())) {
        if (this.oneshotAction) this.oneshotAction.fadeOut(0.12)
        const action = this.mixer.clipAction(reactClip)
        action.reset()
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = false
        if (this.idleAction) this.idleAction.fadeOut(0.14)
        action.fadeIn(0.14).play()
        this.oneshotAction = action
      }
    }

    if (!this.running && this.lastWidth > 0 && this.lastHeight > 0 && this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera)
    }
  }

  public resize(): boolean {
    if (this.disposed || !this.canvas || !this.renderer || !this.camera) return false
    const w = this.canvas.clientWidth || 0
    const h = this.canvas.clientHeight || 0
    if (w <= 0 || h <= 0) return false

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    if (w !== this.lastWidth || h !== this.lastHeight || this.renderer.getPixelRatio() !== dpr) {
      this.lastWidth = w
      this.lastHeight = h
      this.renderer.setPixelRatio(dpr)
      this.renderer.setSize(w, h, false)
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
    }
    return true
  }

  private readonly tick = (now: number): void => {
    if (!this.running || this.disposed) return
    this.rafId = window.requestAnimationFrame(this.tick)

    if (!this.lastTime) this.lastTime = now
    const dt = Math.min((now - this.lastTime) * 0.001, 0.05)
    this.lastTime = now
    this.elapsed += dt

    if (!this.resize()) return
    updateStylizedMixer(this.mixer, dt)

    if (!this.isDragging) {
      if (Math.abs(this.yawVelocity) > 0.002) {
        this.yaw += this.yawVelocity * dt
        this.yawVelocity *= Math.exp(-5.2 * dt)
      } else {
        this.yawVelocity = 0
        if (this.options.autoRotate) {
          this.yaw += 0.42 * dt
        }
      }
    }

    const pitchLerp = 1 - Math.exp(-9.0 * dt)
    this.pitch += (this.targetPitch - this.pitch) * pitchLerp
    this.updateCameraPosition()
    this.turntable.rotation.y = this.yaw

    if (this.pulseTimer > 0) {
      this.pulseTimer = Math.max(0, this.pulseTimer - dt)
      const t = 1 - this.pulseTimer / this.pulseDuration
      const pop = Math.sin(t * Math.PI) * 0.075
      const s = 1 + pop
      this.characterAnchor.scale.set(s, 1 + pop * 1.15, s)
      if (this.pulseTimer === 0) this.characterAnchor.scale.set(1, 1, 1)
    }

    if (this.pedestalParts) {
      const breathe = 0.5 + 0.5 * Math.sin(this.elapsed * 2.1)
      this.ringFlare = this.ringFlare > 0.001 ? this.ringFlare * Math.exp(-4.2 * dt) : 0
      this.pedestalParts.runeMesh.rotation.z = this.elapsed * 0.16
      this.pedestalParts.runeMat.opacity = clamp(0.56 + breathe * 0.2 + this.ringFlare * 0.35, 0, 1)
      this.pedestalParts.glowRingMat.opacity = clamp(
        0.32 + breathe * 0.18 + this.ringFlare * 0.45,
        0,
        1,
      )
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera)
    }
  }

  public renderOnce(): void {
    if (this.disposed || !this.renderer || !this.scene || !this.camera) return
    updateStylizedMixer(this.mixer, 0.016)
    this.renderer.render(this.scene, this.camera)
  }

  public start(): void {
    if (this.disposed || this.running) return
    this.running = true
    this.lastTime = 0
    this.resize()
    this.rafId = window.requestAnimationFrame(this.tick)
  }

  public stop(): void {
    if (!this.running) return
    this.running = false
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
    this.lastTime = 0
  }

  public dispose(): void {
    if (this.disposed) return
    this.stop()
    this.disposed = true

    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    }
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('pointercancel', this.onPointerUp)

    if (this.resizeObserver) {
      try {
        this.resizeObserver.disconnect()
      } catch {
        // Ignore
      }
      this.resizeObserver = null
    }

    this.clearCharacter()

    if (this.pedestalParts) {
      for (const d of this.pedestalParts.disposables) d.dispose()
      this.pedestalParts.group.parent?.remove(this.pedestalParts.group)
      this.pedestalParts = null
    }

    if (this.renderer) {
      this.renderer.dispose()
      // Do NOT call forceContextLoss(): React reuses the same <canvas> across
      // StrictMode double-mounts and InventoryModal close/reopen cycles.
      this.renderer = null
    }
    this.scene = null
    this.camera = null
    this.canvas = null
  }
}
