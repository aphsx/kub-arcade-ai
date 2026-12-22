import type * as THREE from 'three'
import { IS_DEV_CHEATS_ENABLED } from '@/game/config/devCheats'
import { getHeldKeyName, getKeyAction } from '@/game/config/keybinds'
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
  isNearHome: () => boolean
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

  const toggleModal = (modal: ModalId): void => host.openModal(host.activeModal === modal ? null : modal)

  const onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null
    const tag = target?.tagName || ''
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape') host.closeModal()
      return
    }
    host.keys[getHeldKeyName(e)] = true
    if (!host.state.started) return
    // Browser shortcuts (Ctrl+R, Ctrl+C, ...) must never cast a skill or open a window
    if (e.ctrlKey || e.metaKey || e.altKey) return

    if (IS_DEV_CHEATS_ENABLED) {
      if (e.code === 'Backquote' || e.code === 'F9') {
        e.preventDefault()
        if (!e.repeat) toggleModal('dev')
        return
      }
      const cheat = e.code === 'KeyG' ? 'ghostMode' : e.code === 'KeyL' ? 'revealMap' : null
      if (cheat && !host.activeModal) {
        e.preventDefault()
        if (!e.repeat) host.devToggleCheat(cheat)
        return
      }
    }

    const action = getKeyAction(e)
    if (!action) return
    const inWorld = !host.activeModal

    switch (action) {
      case 'menu':
        if (host.activeModal) host.closeModal()
        // Another layer (reward popup, wallet) handles its own Esc
        else if (!e.repeat && !document.querySelector('dialog[open]')) host.openModal('settings')
        break
      case 'map':
        e.preventDefault()
        if (!e.repeat) toggleModal('atlas')
        break
      case 'inventory':
      case 'quests':
      case 'market':
        if (!e.repeat) toggleModal(action)
        break
      case 'forge':
        if (e.repeat) break
        if (host.activeModal === 'forge' || getZoneAt(host.playerGroup.position.x, host.playerGroup.position.z).id === 0) {
          toggleModal('forge')
        } else {
          host.pushFeed('ต้องกลับไปที่โรงตีเหล็กในเมือง Sunhaven [H] เพื่อตีเหล็ก!', 'text-amber-300')
        }
        break
      case 'home':
        if (e.repeat) break
        if (host.activeModal === 'storage' || (inWorld && host.isNearHome())) toggleModal('storage')
        else if (inWorld) host.recallHome()
        break
      case 'dash':
        if (!inWorld) break
        e.preventDefault()
        if (!host.devCheats.ghostMode) host.triggerDash()
        break
      case 'skillQ':
        if (inWorld) host.castSkill(0)
        break
      case 'skillE':
        if (inWorld) host.castSkill(1)
        break
      case 'skillR':
        if (inWorld) host.castSkill(2)
        break
      case 'item1':
        if (inWorld) host.useHotbarSlot(1)
        break
      case 'item2':
        if (inWorld) host.useHotbarSlot(2)
        break
      case 'item3':
        if (inWorld) host.useHotbarSlot(3)
        break
      case 'interact':
        if (inWorld && !e.repeat) host.tryInteractNearestPoi()
        break
      case 'camera':
        if (inWorld && !e.repeat) host.toggleCameraMode()
        break
      case 'zoomIn':
      case 'zoomOut':
        if (!inWorld) break
        e.preventDefault()
        host.camZoom = Math.max(CAM_ZOOM_MIN, Math.min(CAM_ZOOM_MAX, host.camZoom + (action === 'zoomIn' ? -3.5 : 3.5)))
        break
    }
  }

  const onKeyUp = (e: KeyboardEvent): void => {
    host.keys[getHeldKeyName(e)] = false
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
