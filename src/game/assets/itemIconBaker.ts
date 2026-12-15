import * as THREE from 'three'
import { ITEM_TEMPLATES } from '@/game/data/catalog'
import {
  buildItemIconMesh,
  disposeObjectResources,
  type CloneModelFn,
} from '@/game/rendering/equipmentVisuals'
import type { ItemInstance, ItemTemplate } from '@/game/types'

const SIZE = 128

const iconCache: Record<string, string> = Object.create(null)
let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null

function ensureRenderer(): boolean {
  if (renderer && scene && camera) return true
  if (typeof document === 'undefined') return false

  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power',
  })
  renderer.setSize(SIZE, SIZE, false)
  renderer.setPixelRatio(1)
  renderer.setClearColor(0x000000, 0)
  renderer.outputColorSpace = THREE.SRGBColorSpace

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40)

  const lightKey = new THREE.DirectionalLight(0xfff0d8, 2.2)
  lightKey.position.set(2.4, 3.2, 2.8)
  scene.add(lightKey)

  const lightFill = new THREE.DirectionalLight(0xa8c4ff, 0.9)
  lightFill.position.set(-2.2, 1.2, -1.4)
  scene.add(lightFill)

  const lightRim = new THREE.AmbientLight(0xffe6c2, 1.1)
  scene.add(lightRim)

  return true
}

function frameObject(root: THREE.Object3D): void {
  if (!camera) return
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty()) {
    camera.position.set(0, 0.6, 2.4)
    camera.lookAt(0, 0.4, 0)
    return
  }
  const size = new THREE.Vector3()
  const center = new THREE.Vector3()
  box.getSize(size)
  box.getCenter(center)
  const maxDim = Math.max(size.x, size.y, size.z, 0.2)
  const dist = maxDim * 2.15
  camera.position.set(center.x + dist * 0.55, center.y + dist * 0.35, center.z + dist * 0.95)
  camera.near = Math.max(0.02, dist / 40)
  camera.far = dist * 12
  camera.updateProjectionMatrix()
  camera.lookAt(center)
}

function bakeMesh(root: THREE.Object3D): string | null {
  if (!ensureRenderer() || !renderer || !scene || !camera) return null
  scene.add(root)
  frameObject(root)
  renderer.render(scene, camera)
  let url: string | null = null
  try {
    url = renderer.domElement.toDataURL('image/png')
  } catch {
    url = null
  }
  scene.remove(root)
  disposeObjectResources(root)
  return url
}

export function bakeItemIcon(
  item: ItemTemplate | ItemInstance,
  cloneModelFn?: CloneModelFn,
): string | null {
  if (!item?.templateId) return null
  if (iconCache[item.templateId]) return iconCache[item.templateId]
  if (!ensureRenderer()) return null

  const mesh = buildItemIconMesh(item, cloneModelFn)
  const url = bakeMesh(mesh)
  if (url) {
    iconCache[item.templateId] = url
    if (ITEM_TEMPLATES[item.templateId]) {
      ITEM_TEMPLATES[item.templateId].iconUrl = url
    }
  }
  return url
}

export function bakeAllTemplateIcons(cloneModelFn?: CloneModelFn): Record<string, string> {
  if (!ensureRenderer()) return iconCache
  for (const tpl of Object.values(ITEM_TEMPLATES)) {
    bakeItemIcon(tpl, cloneModelFn)
  }
  return iconCache
}

export function getBakedIconUrl(templateId?: string | null): string | null {
  if (!templateId) return null
  if (iconCache[templateId]) return iconCache[templateId]
  return ITEM_TEMPLATES[templateId]?.iconUrl || null
}

export function resolveItemIconUrl(item: Partial<ItemInstance> | string | null | undefined): string | null {
  if (!item) return null
  if (typeof item === 'string') return getBakedIconUrl(item)
  if (item.iconUrl) return item.iconUrl
  return getBakedIconUrl(item.templateId)
}

export function applyIconUrlToItem(item: ItemInstance | null | undefined): void {
  if (!item) return
  const url = item.iconUrl || getBakedIconUrl(item.templateId)
  if (url) item.iconUrl = url
}
