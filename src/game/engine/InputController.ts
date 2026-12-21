import type * as THREE from 'three'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { getZoneAt } from '@/game/data/zones'
import type { AudioSynth } from '@/game/systems/audio'
import type { DevCheatFlags, GameState, ModalId, WorldLabelEntry } from '@/game/types'

const CAM_ZOOM_MIN = 5.5
const CAM_ZOOM_MAX = 40

export interface InputHost {
  state: GameState
  canvas: HTMLCanvasElement
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  playerGroup: THREE.Group
  audio: AudioSynth
  worldLabels: WorldLabelEntry[]
  devCheats: DevCheatFlags
  keys: Record<string, boolean>
  mouseNDC: THREE.Vector2
  activeModal: ModalId
  touchMode: boolean
  mouseDown: boolean
  hoveredPoi: WorldLabelEntry | null
  pendingBuildingClick: WorldLabelEntry | null
  camZoom: number
  pinchLastDist: number | null
  cameraMode: 'isometric' | 'third_person'
  thirdPersonYaw: number
  thirdPersonPitch: number
  thirdPersonDist: number
  toggleCameraMode: () => void
  closeModal: () => void
  openModal: (modal: ModalId) => void
  devToggleCheat: (key: keyof DevCheatFlags) => void
  triggerDash: () => void
  useHotbarSlot: (slot: 1 | 2 | 3) => void
  castSkill: (slot: 0 | 1 | 2) => void
  tryInteractNearestPoi: () => void
  recallHome: () => void
  toggleSound: () => void
  triggerRmbHeavy: () => void
  raycastInteractableBuilding: () => WorldLabelEntry | null
  scheduleTimeout: (fn: () => void, ms: number) => void
  pushFeed: (msg: string, colorClass?: string) => void
  spawnFloatingText: (x: number, y: number, z: number, text: string, colorClass?: string) => void
}

export function bindInputEvents(host: InputHost): () => void {
  let orbitDragging = false
  let orbitButton = -1
  let orbitStartX = 0
  let orbitStartY = 0
  let orbitLastX = 0
  let orbitLastY = 0
  let orbitMoved = false

  const onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null
    const tag = target?.tagName || ''
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape') host.closeModal()
      return
    }
    const k = e.key.toLowerCase()
    host.keys[k] = true
    if (!host.state.started) return
    if (k === 'escape') {
      if (host.activeModal) host.closeModal()
    } else if (IS_DEV_CHEATS_ENABLED && (k === '`' || k === 'f9')) {
      e.preventDefault()
      if (!e.repeat) host.openModal(host.activeModal === 'dev' ? null : 'dev')
    } else if (IS_DEV_CHEATS_ENABLED && (k === 'g' || e.code === 'KeyG')) {
      if (!host.activeModal) {
        e.preventDefault()
        if (!e.repeat) host.devToggleCheat('ghostMode')
      }
    } else if (IS_DEV_CHEATS_ENABLED && (k === 'l' || e.code === 'KeyL')) {
      if (!host.activeModal) {
        e.preventDefault()
        if (!e.repeat) host.devToggleCheat('revealMap')
      }
    } else if (k === ' ') {
      if (!host.activeModal) {
        e.preventDefault()
        if (!host.devCheats.ghostMode) host.triggerDash()
      }
    } else if (k === '1') {
      if (!host.activeModal) host.useHotbarSlot(1)
    } else if (k === '2') {
      if (!host.activeModal) host.useHotbarSlot(2)
    } else if (k === '3') {
      if (!host.activeModal) host.useHotbarSlot(3)
    } else if (k === 'r') {
      if (!host.activeModal) host.castSkill(2)
    } else if (k === 'e') {
      if (!host.activeModal) {
        const curZone = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
        const nearestPoi = host.worldLabels.find((l) => {
          if (!l.onInteract) return false
          const ip = l.interactPos ?? l.pos
          return (
            Math.hypot(host.playerGroup.position.x - ip.x, host.playerGroup.position.z - ip.z) <=
            l.radius
          )
        })
        if (nearestPoi || (curZone.id === 0 && !host.devCheats.skillsInTown)) host.tryInteractNearestPoi()
        else host.castSkill(1)
      }
    } else if (k === 'c') {
      const curZone = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
      if (host.activeModal === 'forge') {
        host.openModal(null)
      } else if (curZone.id === 0) {
        host.openModal('forge')
      } else {
        host.pushFeed('🔨 ต้องกลับไปที่โรงตีเหล็กในเมือง Sunhaven Citadel [H] เพื่อตีเหล็ก!', 'text-amber-300')
      }
    } else if (k === 'i') {
      host.openModal(host.activeModal === 'inventory' ? null : 'inventory')
    } else if (k === 'j') {
      host.openModal(host.activeModal === 'quests' ? null : 'quests')
    } else if (k === 'b') {
      host.openModal(host.activeModal === 'market' ? null : 'market')
    } else if (k === 'q') {
      const curZone = getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z)
      if (!host.activeModal && (curZone.id !== 0 || host.devCheats.skillsInTown)) {
        host.castSkill(0)
      } else {
        host.openModal(host.activeModal === 'atlas' ? null : 'atlas')
      }
    } else if (k === 'tab') {
      e.preventDefault()
      host.openModal(host.activeModal === 'atlas' ? null : 'atlas')
    } else if (k === 'v') {
      host.openModal(host.activeModal === 'storage' ? null : 'storage')
    } else if (k === 'h') {
      if (!host.activeModal) host.recallHome()
    } else if (k === 'm') {
      host.toggleSound()
    } else if (k === 'p' || e.code === 'KeyP') {
      if (!host.activeModal) {
        e.preventDefault()
        if (!e.repeat) host.toggleCameraMode()
      }
    } else if (k === 'pageup') {
      if (!host.activeModal) {
        e.preventDefault()
        host.camZoom = Math.max(CAM_ZOOM_MIN, host.camZoom - 3.5)
      }
    } else if (k === 'pagedown') {
      if (!host.activeModal) {
        e.preventDefault()
        host.camZoom = Math.min(CAM_ZOOM_MAX, host.camZoom + 3.5)
      }
    }
  }

  const onKeyUp = (e: KeyboardEvent): void => {
    host.keys[e.key.toLowerCase()] = false
  }

  const onMouseMove = (e: MouseEvent): void => {
    if (
      host.cameraMode === 'third_person' &&
      !host.activeModal &&
      document.pointerLockElement === host.canvas
    ) {
      host.mouseNDC.x = 0
      host.mouseNDC.y = 0
      host.thirdPersonYaw -= e.movementX * 0.0032
      host.thirdPersonPitch = Math.max(0.08, Math.min(1.18, host.thirdPersonPitch + e.movementY * 0.0028))
      return
    }
    host.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
    host.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
    if (orbitDragging && host.cameraMode === 'third_person' && !host.activeModal) {
      const dx = e.clientX - orbitLastX
      const dy = e.clientY - orbitLastY
      orbitLastX = e.clientX
      orbitLastY = e.clientY
      if (!orbitMoved && Math.hypot(e.clientX - orbitStartX, e.clientY - orbitStartY) > 5) {
        orbitMoved = true
      }
      if (orbitMoved) {
        host.thirdPersonYaw -= dx * 0.0065
        host.thirdPersonPitch = Math.max(0.08, Math.min(1.18, host.thirdPersonPitch + dy * 0.0055))
        return
      }
    }
    const hit = e.target === host.canvas ? host.raycastInteractableBuilding() : null
    if (hit !== host.hoveredPoi) {
      if (host.hoveredPoi?.el) host.hoveredPoi.el.classList.remove('world-poi--hovered')
      host.hoveredPoi = hit
      if (hit?.el) hit.el.classList.add('world-poi--hovered')
      host.canvas.style.cursor = hit ? 'pointer' : ''
    }
  }

  const onMouseDown = (e: MouseEvent): void => {
    if ((e.button === 1 || e.button === 2) && e.target === host.canvas) {
      e.preventDefault()
      host.audio.init()
      host.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
      host.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
      if (host.cameraMode === 'third_person') {
        orbitDragging = true
        orbitButton = e.button
        orbitStartX = e.clientX
        orbitStartY = e.clientY
        orbitLastX = e.clientX
        orbitLastY = e.clientY
        orbitMoved = false
        return
      }
      if (e.button === 2) host.triggerRmbHeavy()
      return
    }
    if (e.button !== 0) return
    if (e.target === host.canvas) {
      host.audio.init()
      host.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
      host.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
      const hitBuilding = host.raycastInteractableBuilding()
      if (hitBuilding?.onInteract) {
        host.pendingBuildingClick = hitBuilding
        return
      }
      host.pendingBuildingClick = null
      if (host.cameraMode === 'third_person' && document.pointerLockElement !== host.canvas) {
        try {
          host.canvas.requestPointerLock?.()
        } catch {
          // Ignore browsers rejecting pointer lock
        }
      }
      if (!host.touchMode) {
        host.mouseDown = true
      }
    }
  }

  const onMouseUp = (e: MouseEvent): void => {
    if (orbitDragging && e.button === orbitButton) {
      const wasClick = e.button === 2 && !orbitMoved
      orbitDragging = false
      orbitButton = -1
      orbitMoved = false
      if (wasClick && !host.activeModal && !host.state.paused) {
        host.triggerRmbHeavy()
      }
      return
    }
    if (e.button !== 0) return
    host.mouseDown = false
    const pending = host.pendingBuildingClick
    host.pendingBuildingClick = null
    if (!pending?.onInteract || host.activeModal || host.state.paused) return
    host.mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1
    host.mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1
    const px = host.playerGroup.position.x
    const pz = host.playerGroup.position.z
    const clickAnchor = pending.interactPos ?? pending.pos
    const dist = Math.hypot(clickAnchor.x - px, clickAnchor.z - pz)
    const maxDist = pending.clickRadius ?? 14
    if (dist <= maxDist) {
      host.scheduleTimeout(() => {
        if (!host.activeModal && !host.state.paused) {
          pending.onInteract?.()
        }
      }, 0)
    } else {
      host.pushFeed(`เดินเข้าไปใกล้ ${pending.title} อีกนิดเพื่อใช้งาน`, 'text-[#f2d69b]')
      host.spawnFloatingText(
        pending.pos.x,
        3.2,
        pending.pos.z,
        'เดินเข้าใกล้เพื่อใช้งาน',
        'text-amber-200',
      )
    }
  }

  const onWheel = (e: WheelEvent): void => {
    if (host.state.paused || host.activeModal) return
    if (e.target === host.canvas) {
      e.preventDefault()
    }
    if (host.cameraMode === 'third_person') {
      const step = Math.sign(e.deltaY) * Math.min(2.4, Math.max(0.7, Math.abs(e.deltaY) * 0.012))
      host.thirdPersonDist = Math.max(3.5, Math.min(22, host.thirdPersonDist + step))
      return
    }
    const step = Math.sign(e.deltaY) * Math.min(4.0, Math.max(1.2, Math.abs(e.deltaY) * 0.02))
    host.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, host.camZoom + step))
  }

  // One-finger drag on the bare canvas orbits the 3rd-person camera (touch / iPad without mouse lock).
  // Touches on the HUD never reach the canvas, so the stick and buttons are unaffected.
  let lookTouchId: number | null = null
  let lookLastX = 0
  let lookLastY = 0

  const onCanvasTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 1 && lookTouchId === null) {
      lookTouchId = e.touches[0].identifier
      lookLastX = e.touches[0].clientX
      lookLastY = e.touches[0].clientY
    } else if (e.touches.length >= 2) {
      lookTouchId = null
    }
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      host.pinchLastDist = Math.hypot(dx, dy)
    }
  }

  const onCanvasTouchMove = (e: TouchEvent): void => {
    if (
      e.touches.length === 1 &&
      lookTouchId !== null &&
      host.cameraMode === 'third_person' &&
      host.touchMode &&
      !host.state.paused &&
      !host.activeModal
    ) {
      const t = Array.from(e.touches).find((x) => x.identifier === lookTouchId)
      if (t) {
        e.preventDefault()
        host.thirdPersonYaw -= (t.clientX - lookLastX) * 0.0075
        host.thirdPersonPitch = Math.max(0.08, Math.min(1.18, host.thirdPersonPitch + (t.clientY - lookLastY) * 0.0055))
        lookLastX = t.clientX
        lookLastY = t.clientY
      }
      return
    }
    if (host.state.paused || host.activeModal || e.touches.length !== 2) return
    e.preventDefault()
    const dx = e.touches[0].clientX - e.touches[1].clientX
    const dy = e.touches[0].clientY - e.touches[1].clientY
    const dist = Math.hypot(dx, dy)
    if (host.pinchLastDist !== null) {
      const delta = host.pinchLastDist - dist
      host.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, host.camZoom + delta * 0.045))
    }
    host.pinchLastDist = dist
  }

  const onCanvasTouchEnd = (e: TouchEvent): void => {
    if (e.touches.length === 0) lookTouchId = null
    if (e.touches.length < 2) {
      host.pinchLastDist = null
    }
  }

  const onResize = (): void => {
    host.camera.aspect = window.innerWidth / window.innerHeight
    host.camera.updateProjectionMatrix()
    host.renderer.setSize(window.innerWidth, window.innerHeight)
  }

  const onContextMenu = (e: MouseEvent): void => {
    if (e.target === host.canvas) e.preventDefault()
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mousedown', onMouseDown)
  window.addEventListener('mouseup', onMouseUp)
  window.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('resize', onResize)
  host.canvas.addEventListener('contextmenu', onContextMenu)
  host.canvas.addEventListener('touchstart', onCanvasTouchStart, { passive: true })
  host.canvas.addEventListener('touchmove', onCanvasTouchMove, { passive: false })
  host.canvas.addEventListener('touchend', onCanvasTouchEnd, { passive: true })

  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('mousemove', onMouseMove)
    window.removeEventListener('mousedown', onMouseDown)
    window.removeEventListener('mouseup', onMouseUp)
    window.removeEventListener('wheel', onWheel)
    window.removeEventListener('resize', onResize)
    host.canvas.removeEventListener('contextmenu', onContextMenu)
    host.canvas.removeEventListener('touchstart', onCanvasTouchStart)
    host.canvas.removeEventListener('touchmove', onCanvasTouchMove)
    host.canvas.removeEventListener('touchend', onCanvasTouchEnd)
  }
}
