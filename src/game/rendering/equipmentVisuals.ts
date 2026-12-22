import * as THREE from 'three'
import { resolveWeaponCombatProfile } from '@/game/combat/weaponProfiles'
import { getEnhanceAuraColor } from '@/game/economy/EnhancementSystem'
import type { VfxManager } from '@/game/rendering/vfx/VfxManager'
import type { EquipmentState, ItemInstance, ItemTemplate, Rarity } from '@/game/types'

export type CloneModelFn = (key: string) => THREE.Object3D | null

function getRarityEmissiveIntensity(rarity: Rarity | string): number {
  switch (rarity) {
    case 'uncommon':
      return 0.08
    case 'rare':
      return 0.18
    case 'epic':
      return 0.34
    case 'mythic':
      return 0.52
    default:
      return 0
  }
}

function findBone(root: THREE.Object3D | null, targetName: string): THREE.Object3D | null {
  if (!root) return null
  const exact = root.getObjectByName(targetName)
  if (exact) return exact
  const lower = targetName.toLowerCase()
  const sanitized = lower.replace(/\./g, '')
  let found: THREE.Object3D | null = null
  root.traverse((obj) => {
    if (!found && obj.name) {
      const n = obj.name.toLowerCase()
      if (n === lower || n.replace(/\./g, '') === sanitized) {
        found = obj
      }
    }
  })
  return found
}

export function disposeObjectResources(obj: THREE.Object3D): void {
  obj.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose()
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose()
      }
    }
  })
}

function cloneAndTintMaterial(
  baseMat: THREE.Material,
  visualColor: number | undefined,
  emissiveColor: number | undefined,
  rarity: Rarity | string,
  blendFactor: number,
  extraEmissive = 0,
): THREE.Material {
  const mat = baseMat.clone() as THREE.MeshStandardMaterial
  if (mat.color && visualColor !== undefined && visualColor !== null) {
    const targetCol = new THREE.Color(visualColor)
    mat.color.lerp(targetCol, blendFactor)
  }
  const emIntensity = getRarityEmissiveIntensity(rarity) + extraEmissive
  if (mat.emissive && emIntensity > 0) {
    const emCol = emissiveColor
      ? new THREE.Color(emissiveColor)
      : new THREE.Color(visualColor || 0xffffff)
    mat.emissive.copy(emCol)
    mat.emissiveIntensity = Math.min(0.85, emIntensity)
  }
  return mat
}

function applyTintToMesh(
  mesh: THREE.Mesh,
  visualColor: number | undefined,
  emissiveColor: number | undefined,
  rarity: Rarity | string,
  blendFactor: number,
  extraEmissive = 0,
): void {
  if (!mesh || !mesh.material) return
  if (!mesh.userData.origMat) {
    mesh.userData.origMat = mesh.material
  }
  const orig = mesh.userData.origMat as THREE.Material | THREE.Material[]
  if (Array.isArray(orig)) {
    mesh.material = orig.map((m) =>
      cloneAndTintMaterial(m, visualColor, emissiveColor, rarity, blendFactor, extraEmissive),
    )
  } else {
    mesh.material = cloneAndTintMaterial(
      orig,
      visualColor,
      emissiveColor,
      rarity,
      blendFactor,
      extraEmissive,
    )
  }
}

function restoreMeshMaterial(mesh: THREE.Mesh): void {
  if (mesh?.userData?.origMat) {
    mesh.material = mesh.userData.origMat as THREE.Material | THREE.Material[]
  }
}

function tintAttachmentHierarchy(
  obj: THREE.Object3D,
  visualColor: number | undefined,
  emissiveColor: number | undefined,
  rarity: Rarity | string,
  blendFactor: number,
  extraEmissive = 0,
): void {
  obj.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.isMesh && mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((m) =>
          cloneAndTintMaterial(m, visualColor, emissiveColor, rarity, blendFactor, extraEmissive),
        )
      } else {
        mesh.material = cloneAndTintMaterial(
          mesh.material,
          visualColor,
          emissiveColor,
          rarity,
          blendFactor,
          extraEmissive,
        )
      }
    }
  })
}

function makeStandardMat(
  colorHex: number,
  emissiveHex = 0x000000,
  emissiveIntensity = 0,
  metalness = 0.3,
  roughness = 0.5,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    metalness,
    roughness,
    flatShading: true,
  })
}

function buildProceduralHeadgear(headItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = headItem.visualColor || 0xfacc15
  const em = headItem.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(headItem.rarity)
  const id = headItem.templateId || ''

  if (id.includes('crest') || headItem.rarity === 'mythic') {
    const bandMat = makeStandardMat(col, em, Math.max(0.25, emInt), 0.65, 0.3)
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.055, 6, 12), bandMat)
    band.rotation.x = Math.PI / 2
    band.position.y = 0.36
    group.add(band)

    const hornGeo = new THREE.ConeGeometry(0.07, 0.38, 5)
    const hornL = new THREE.Mesh(hornGeo, bandMat)
    hornL.position.set(-0.26, 0.52, 0.04)
    hornL.rotation.z = 0.55
    hornL.rotation.x = -0.2
    group.add(hornL)

    const hornR = new THREE.Mesh(hornGeo, bandMat)
    hornR.position.set(0.26, 0.52, 0.04)
    hornR.rotation.z = -0.55
    hornR.rotation.x = -0.2
    group.add(hornR)

    const gemMat = makeStandardMat(0xfef08a, 0xf97316, 0.75, 0.2, 0.2)
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), gemMat)
    gem.position.set(0, 0.42, 0.29)
    group.add(gem)
  } else if (id.includes('crown') || headItem.rarity === 'epic' || headItem.rarity === 'rare') {
    const crownMat = makeStandardMat(col, em, Math.max(0.2, emInt), 0.75, 0.25)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.29, 0.14, 8, 1, true), crownMat)
    ring.position.y = 0.4
    group.add(ring)

    const spikeGeo = new THREE.ConeGeometry(0.055, 0.18, 4)
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2
      const spike = new THREE.Mesh(spikeGeo, crownMat)
      spike.position.set(Math.cos(ang) * 0.28, 0.52, Math.sin(ang) * 0.28)
      group.add(spike)
    }
  } else {
    const hoodMat = makeStandardMat(col, em, emInt, 0.15, 0.75)
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hoodMat,
    )
    dome.position.set(0, 0.24, -0.02)
    group.add(dome)

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.37, 0.06, 8), hoodMat)
    brim.position.set(0, 0.24, 0.02)
    group.add(brim)
  }

  return group
}

function buildProceduralCloak(cloakItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = cloakItem.visualColor || 0xdc2626
  const em = cloakItem.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(cloakItem.rarity)

  if (cloakItem.templateId === 'cloak_wyvern_wings') {
    // Sculpted 3D Dragon / Wyvern Flame Wings: matched curved bone rim + scalloped membrane + spine clasp
    const membraneMat = makeStandardMat(col, em || 0xf97316, Math.max(emInt, 0.35), 0.15, 0.55)
    membraneMat.side = THREE.DoubleSide
    const boneMat = makeStandardMat(0x2a1a17, 0x451a03, 0.12, 0.45, 0.5)
    const goldMat = makeStandardMat(0xf59e0b, 0xd97706, 0.25, 0.85, 0.25)

    // Central spine mount clasp on mid-back
    const clasp = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), goldMat)
    clasp.scale.set(0.85, 1.3, 0.55)
    clasp.position.set(0, 0.04, -0.28)
    group.add(clasp)

    // Wing membrane in local space starting at root (0, 0) extending to +X
    const wingShape = new THREE.Shape()
    wingShape.moveTo(0, 0)
    wingShape.quadraticCurveTo(0.28, 0.36, 0.58, 0.58) // shoulder -> wrist
    wingShape.quadraticCurveTo(0.86, 0.68, 1.12, 0.46) // wrist -> wingtip
    // 3 scalloped trailing arches
    wingShape.quadraticCurveTo(0.92, 0.2, 0.88, -0.02)
    wingShape.quadraticCurveTo(0.68, 0.1, 0.54, -0.22)
    wingShape.quadraticCurveTo(0.34, -0.06, 0.2, -0.32)
    wingShape.quadraticCurveTo(0.1, -0.12, 0, -0.18)
    wingShape.closePath()

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 1,
    })

    // Curved leading-edge wing bone using exact same coordinates as wingShape
    const leadingCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.012),
      new THREE.Vector3(0.3, 0.36, 0.012),
      new THREE.Vector3(0.58, 0.58, 0.012),
      new THREE.Vector3(0.88, 0.6, 0.012),
      new THREE.Vector3(1.12, 0.46, 0.012),
    ])
    const leadingBoneGeo = new THREE.TubeGeometry(leadingCurve, 12, 0.032, 6, false)

    // Two internal wing finger ribs from wrist (0.58, 0.58) to scallop tips
    const rib1Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.58, 0.58, 0.012),
      new THREE.Vector3(0.76, 0.28, 0.012),
      new THREE.Vector3(0.88, -0.02, 0.012),
    ])
    const rib1Geo = new THREE.TubeGeometry(rib1Curve, 6, 0.018, 5, false)

    const rib2Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.58, 0.58, 0.012),
      new THREE.Vector3(0.57, 0.18, 0.012),
      new THREE.Vector3(0.54, -0.22, 0.012),
    ])
    const rib2Geo = new THREE.TubeGeometry(rib2Curve, 6, 0.016, 5, false)

    const buildWingSide = (side: -1 | 1) => {
      const pivot = new THREE.Group()
      pivot.position.set(side * 0.1, 0.02, -0.3)
      // Sweep cleanly backward (-Z) behind the back, well clear of head
      pivot.rotation.set(0.12, side * 0.55, side * -0.04)
      pivot.scale.set(side * 0.85, 0.85, 0.85)

      pivot.add(new THREE.Mesh(wingGeo, membraneMat))
      pivot.add(new THREE.Mesh(leadingBoneGeo, boneMat))
      pivot.add(new THREE.Mesh(rib1Geo, boneMat))
      pivot.add(new THREE.Mesh(rib2Geo, boneMat))

      // Small gold claw spike right on the wrist joint (0.58, 0.58)
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.16, 5), goldMat)
      claw.position.set(0.58, 0.65, 0.012)
      claw.rotation.z = -0.35
      pivot.add(claw)

      return pivot
    }

    group.add(buildWingSide(-1))
    group.add(buildWingSide(1))
  } else {
    // Sculpted 3D Adventurer Cape: tapered draped cloth + shoulder mantle + gold clasps
    const clothMat = makeStandardMat(col, em, emInt, 0.12, 0.82)
    clothMat.side = THREE.DoubleSide
    const trimColor = new THREE.Color(col).multiplyScalar(0.65).getHex()
    const mantleMat = makeStandardMat(trimColor, em, emInt * 0.5, 0.15, 0.85)
    const claspMat = makeStandardMat(0xf59e0b, 0xd97706, 0.2, 0.85, 0.25)

    // Tapered cape silhouette (narrow at shoulders, flared with V-notch at bottom)
    const capeShape = new THREE.Shape()
    capeShape.moveTo(-0.24, 0.42)
    capeShape.lineTo(0.24, 0.42)
    capeShape.quadraticCurveTo(0.36, -0.05, 0.42, -0.52)
    capeShape.lineTo(0.14, -0.44)
    capeShape.lineTo(0, -0.56)
    capeShape.lineTo(-0.14, -0.44)
    capeShape.lineTo(-0.42, -0.52)
    capeShape.quadraticCurveTo(-0.36, -0.05, -0.24, 0.42)
    capeShape.closePath()

    const capeGeo = new THREE.ExtrudeGeometry(capeShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 1,
    })
    const cape = new THREE.Mesh(capeGeo, clothMat)
    cape.position.set(0, -0.1, -0.27)
    cape.rotation.x = 0.22
    group.add(cape)

    // Draped upper shoulder mantle
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.16, 10, 1, false, Math.PI * 0.1, Math.PI * 0.8), mantleMat)
    mantle.position.set(0, 0.28, -0.14)
    mantle.rotation.y = Math.PI
    group.add(mantle)

    // Twin metallic collar clasps
    for (const sx of [-0.18, 0.18]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), claspMat)
      stud.position.set(sx, 0.31, -0.22)
      group.add(stud)
    }
  }

  return group
}

function buildFallbackWeapon(weaponModel: string, weaponItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = weaponItem.visualColor || 0x94a3b8
  const em = weaponItem.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(weaponItem.rarity)
  const mat = makeStandardMat(col, em, emInt, 0.55, 0.35)
  const handleMat = makeStandardMat(0x5c3a21, 0x000000, 0, 0.1, 0.8)

  if (weaponModel === 'bow') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.04, 6, 12, Math.PI), mat)
    arc.rotation.z = -Math.PI / 2
    group.add(arc)
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.94, 4), handleMat)
    group.add(str)
  } else if (weaponModel === 'axe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.05, 6), handleMat)
    shaft.position.y = 0.35
    group.add(shaft)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.08), mat)
    head.position.set(0.12, 0.72, 0)
    group.add(head)
  } else if (weaponModel === 'staff') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1.35, 6), handleMat)
    pole.position.y = 0.45
    group.add(pole)
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat)
    orb.position.y = 1.18
    group.add(orb)
  } else {
    const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 6), handleMat)
    group.add(hilt)
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.08), handleMat)
    guard.position.y = 0.14
    group.add(guard)
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.04), mat)
    blade.position.y = 0.58
    group.add(blade)
  }

  return group
}

function buildFallbackShield(offhandItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = offhandItem.visualColor || 0x92400e
  const em = offhandItem.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(offhandItem.rarity)
  const mat = makeStandardMat(col, em, emInt, 0.45, 0.45)
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.66, 0.08), mat)
  group.add(shield)
  return group
}

function buildProceduralQuiver(offhandItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = offhandItem.visualColor || 0x854d0e
  const em = offhandItem.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(offhandItem.rarity)
  const bodyMat = makeStandardMat(col, em, emInt, 0.2, 0.7)
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.58, 7), bodyMat)
  group.add(tube)

  const shaftMat = makeStandardMat(0xe2e8f0, 0x000000, 0, 0.2, 0.6)
  const fletchMat = makeStandardMat(0x22c55e, em, Math.max(0.15, emInt), 0.1, 0.5)
  for (let a = -1; a <= 1; a++) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 4), shaftMat)
    shaft.position.set(a * 0.045, 0.36, a === 0 ? 0.03 : -0.02)
    group.add(shaft)
    const fletch = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.08, 4), fletchMat)
    fletch.position.set(a * 0.045, 0.48, a === 0 ? 0.03 : -0.02)
    group.add(fletch)
  }

  group.position.set(0.16, 0.18, -0.26)
  group.rotation.z = -0.35
  return group
}

function buildProceduralTome(offhandItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = offhandItem.visualColor || 0x6366f1
  const em = offhandItem.emissiveColor || 0x4f46e5
  const emInt = Math.max(0.28, getRarityEmissiveIntensity(offhandItem.rarity))
  const coverMat = makeStandardMat(col, em, emInt, 0.35, 0.4)
  const pageMat = makeStandardMat(0xfef9c3, 0xfde047, 0.25, 0.1, 0.6)

  const cover = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.09), coverMat)
  group.add(cover)

  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.105), pageMat)
  pages.position.x = 0.015
  group.add(pages)

  const runeCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.075, 0),
    makeStandardMat(0xe0f2fe, em, 0.8, 0.2, 0.2),
  )
  runeCore.position.set(0, 0, 0.08)
  group.add(runeCore)

  group.position.set(0.02, 0.08, 0.06)
  group.rotation.set(-0.35, 0, -Math.PI / 2)
  return group
}

function buildAccessoryAura(accItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isEquipAttachment = true
  group.userData.isProceduralEquip = true

  const col = accItem.visualColor || 0x10b981
  const em = accItem.emissiveColor || col
  const emInt = Math.max(0.45, getRarityEmissiveIntensity(accItem.rarity))

  const ringMat = new THREE.MeshBasicMaterial({
    color: col,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  })
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 24), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.y = 0.04
  group.add(ring)

  const gemMat = makeStandardMat(col, em, emInt, 0.3, 0.2)
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), gemMat)
  gem.position.set(0.58, 1.48, 0.12)
  group.add(gem)

  return group
}

function buildProceduralBodyArmor(bodyItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isProceduralEquip = true
  const col = bodyItem.visualColor || 0x64748b
  const em = bodyItem.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(bodyItem.rarity)
  const mat = makeStandardMat(col, em, emInt, 0.55, 0.4)
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.85, 0.32), mat)
  chest.position.y = 0.15
  group.add(chest)
  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), mat)
  pauldronL.position.set(-0.42, 0.42, 0)
  group.add(pauldronL)
  const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 5), mat)
  pauldronR.position.set(0.42, 0.42, 0)
  group.add(pauldronR)
  return group
}

function buildProceduralAccessoryIcon(accItem: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isProceduralEquip = true
  const col = accItem.visualColor || 0x10b981
  const em = accItem.emissiveColor || col
  const emInt = Math.max(0.35, getRarityEmissiveIntensity(accItem.rarity))
  const gemMat = makeStandardMat(col, em, emInt, 0.35, 0.2)
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), gemMat)
  group.add(gem)
  const ringMat = makeStandardMat(0xd4a574, em, emInt * 0.4, 0.8, 0.25)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 6, 16), ringMat)
  ring.rotation.x = Math.PI / 2
  group.add(ring)
  return group
}

function buildProceduralConsumable(item: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isProceduralEquip = true
  const col = item.visualColor || 0xef4444
  const em = item.emissiveColor || col
  const emInt = Math.max(0.2, getRarityEmissiveIntensity(item.rarity))
  const glass = makeStandardMat(col, em, emInt, 0.15, 0.25)
  glass.transparent = true
  glass.opacity = 0.88
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.55, 8), glass)
  bottle.position.y = -0.05
  group.add(bottle)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 6), glass)
  neck.position.y = 0.28
  group.add(neck)
  const cork = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.08, 6),
    makeStandardMat(0x92400e, 0x000000, 0, 0.1, 0.85),
  )
  cork.position.y = 0.38
  group.add(cork)
  return group
}

function buildProceduralGoods(item: ItemTemplate): THREE.Group {
  const group = new THREE.Group()
  group.userData.isProceduralEquip = true
  const col = item.visualColor || 0x94a3b8
  const em = item.emissiveColor || 0x000000
  const emInt = getRarityEmissiveIntensity(item.rarity)
  const mat = makeStandardMat(col, em, Math.max(0.15, emInt), 0.45, 0.4)
  const id = item.templateId || item.matKey || ''
  if (/wood|log/i.test(id)) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.7, 7), mat)
    log.rotation.z = Math.PI / 2
    group.add(log)
  } else if (/iron|mythril|ore|chain/i.test(id)) {
    group.add(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 0.35), mat))
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.28), mat)
    bar.position.y = 0.22
    group.add(bar)
  } else if (/gem|rune|core|crystal/i.test(id)) {
    group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), mat))
  } else if (/spice|silk|cloth/i.test(id)) {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), mat)
    sack.scale.y = 0.85
    group.add(sack)
  } else {
    group.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat))
  }
  return group
}

/** Build a standalone Object3D for offscreen 3D inventory icon baking. */
export function buildItemIconMesh(
  item: ItemTemplate | ItemInstance,
  cloneModelFn?: CloneModelFn,
): THREE.Group {
  const root = new THREE.Group()
  root.userData.isItemIconRoot = true

  const plus = 'plus' in item ? item.plus : 0

  const addOrientedWeapon = (modelKey: string, meshKey?: string | null): boolean => {
    let wObj: THREE.Object3D | null = null
    const lookupKey = meshKey || modelKey
    if (cloneModelFn) {
      try {
        wObj = cloneModelFn(lookupKey) || (lookupKey !== modelKey ? cloneModelFn(modelKey) : null)
      } catch {
        wObj = null
      }
    }
    if (wObj) {
      const isKayKitBit = lookupKey.startsWith('wpn_')
      tintAttachmentHierarchy(
        wObj,
        item.visualColor,
        item.emissiveColor,
        item.rarity,
        isKayKitBit ? 0.28 : 0.55,
        plus ? Math.min(0.25, plus * 0.05) : 0,
      )
      if (modelKey === 'bow') {
        wObj.rotation.set(0.18, 0.32, Math.PI * 0.26)
      } else if (modelKey === 'shield') {
        wObj.rotation.set(-0.08, Math.PI * 0.2, -0.06)
      } else if (modelKey === 'fist') {
        wObj.rotation.set(0.5, Math.PI * 0.35, -0.18)
      } else {
        wObj.rotation.set(0.12, Math.PI * 0.2, -Math.PI * 0.22)
      }
      const sc = item.weaponScale || 1
      wObj.scale.multiplyScalar(sc)
      root.add(wObj)
      return true
    }
    return false
  }

  if (item.weaponModel) {
    if (!addOrientedWeapon(item.weaponModel, item.meshKey)) {
      root.add(buildFallbackWeapon(item.weaponModel, item))
    }
  } else if (item.offhandModel === 'shield') {
    if (!addOrientedWeapon('shield', item.meshKey)) {
      root.add(buildFallbackShield(item))
    }
  } else if (item.offhandModel === 'quiver') {
    const quiver = buildProceduralQuiver(item)
    quiver.position.set(0, 0, 0)
    quiver.rotation.set(0, 0, 0)
    root.add(quiver)
  } else if (item.offhandModel === 'tome') {
    const tome = buildProceduralTome(item)
    tome.position.set(0, 0, 0)
    tome.rotation.set(-0.2, 0.55, 0.1)
    root.add(tome)
  } else if (item.slot === 'head') {
    root.add(buildProceduralHeadgear(item))
  } else if (item.slot === 'cloak') {
    const cloak = buildProceduralCloak(item)
    cloak.position.set(0, -0.2, 0)
    root.add(cloak)
  } else if (item.slot === 'body') {
    root.add(buildProceduralBodyArmor(item))
  } else if (item.slot === 'accessory') {
    root.add(buildProceduralAccessoryIcon(item))
  } else if (item.category === 'consumable' || item.healAmount) {
    root.add(buildProceduralConsumable(item))
  } else {
    root.add(buildProceduralGoods(item))
  }

  return root
}

/**
 * Align a KayKit (or procedural fallback) weapon mesh to the KayKit Adventurers
 * `handslot.r` / `handslot.l` bone convention:
 * - `handslot.r` +Y points forward along the grip axis (in Idle/Walk/Melee_2H_Idle)
 *   and +X points down, so +Z rotation pitches the tip upward.
 * - `handslot.l` in Ranged_Bow_* clips has +Z vertical up and -X pointing forward,
 *   while `bow_withString.gltf` has its length along Z and curved limb along +X.
 */
export function applyWeaponAttachTransform(
  obj: THREE.Object3D,
  weaponModel: string,
  isFallback = false,
): void {
  if (weaponModel === 'bow') {
    if (isFallback) {
      obj.rotation.set(Math.PI / 2, 0, Math.PI)
    } else {
      // KayKit Fantasy Weapons Bits bows have length along X and limb curve along -Z;
      // Ry(-PI/2) maps bow length to Z and limb curve to +X to match handslot.l.
      obj.rotation.set(0, -Math.PI / 2, 0)
    }
  } else if (weaponModel === 'staff' || weaponModel === 'polearm') {
    obj.rotation.set(0, 0, 0.72)
  } else if (weaponModel === 'axe' || weaponModel === 'hammer') {
    obj.rotation.set(0, 0, 0)
  } else if (weaponModel === 'wand') {
    obj.rotation.set(0, 0, 0.35)
  } else if (weaponModel === 'fist') {
    obj.rotation.set(0, Math.PI / 2, 0)
  } else {
    // blade / sword / dagger: forward along handslot.r +Y with a slight heroic upward tilt
    obj.rotation.set(0, 0, 0.25)
  }
}

/** Weapon meshes whose cutting edge faces -X instead of +X */
const EDGE_ON_MINUS_X = new Set(['wpn_axe_c', 'wpn_halberd'])

/**
 * Riftborn rig: +Y of either hand slot runs out of the fist at the thumb, and the knuckles face +X
 * in the right hand (`side` 1) or -X in the left (`side` -1). Shafts and handles go straight through
 * the fist; the stance clips do the aiming.
 */
function gripInFist(obj: THREE.Object3D, weaponModel: string, meshKey: string, side: 1 | -1): void {
  const frame = (x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3) =>
    obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  if (weaponModel === 'bow') {
    // limbs along the fist, belly toward the knuckles of the left hand
    frame(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0))
  } else if (weaponModel === 'fist') {
    // handle along the fist, claws over the knuckles
    frame(new THREE.Vector3(-side, 0, 0), new THREE.Vector3(0, 0, side), new THREE.Vector3(0, 1, 0))
  } else if (weaponModel === 'axe' || weaponModel === 'hammer' || weaponModel === 'polearm' || weaponModel === 'staff') {
    obj.rotation.set(0, EDGE_ON_MINUS_X.has(meshKey) ? Math.PI : 0, 0)
  }
}

/**
 * Align a KayKit (or fallback) shield mesh to `handslot.l`:
 * - Shield local +Y (top) maps to handslot.l +X (world up in Idle/Walk/Run/Attack)
 * - Shield local +Z (armored front face) stays on handslot.l +Z (outward left)
 */
export function applyShieldAttachTransform(obj: THREE.Object3D): void {
  obj.rotation.set(0, 0, -Math.PI / 2)
  obj.position.set(0, 0, 0.06)
}

/** Attach weapons/shields/procedural gear and tint armor on a KayKit Adventurer skeleton. */
export function applyEquipmentToCharacter(
  modelRoot: THREE.Object3D | null,
  equipment: Partial<EquipmentState> | null | undefined,
  cloneModelFn?: CloneModelFn,
  vfxManager?: VfxManager,
): void {
  if (!modelRoot) return
  const eq = equipment || {}
  // Mirelle carries her own horn staff and spellbook; the Mage shares the same items but not the look
  const isSummoner = modelRoot.userData.__rigCacheKey === 'summoner'

  // 1. Remove prior custom equipment attachments
  const toRemove: THREE.Object3D[] = []
  modelRoot.traverse((node) => {
    if (node !== modelRoot && node.userData?.isEquipAttachment) {
      vfxManager?.detachEnhanceAura(node)
      toRemove.push(node)
    }
  })
  for (const node of toRemove) {
    node.parent?.remove(node)
    if (node.userData?.isProceduralEquip) {
      disposeObjectResources(node)
    }
  }

  // 2. Locate skeleton bones
  const handR = findBone(modelRoot, 'handslot.r')
  const handL = findBone(modelRoot, 'handslot.l')
  const headBone = findBone(modelRoot, 'head')
  const chestBone = findBone(modelRoot, 'chest')

  // 3. Classify built-in meshes
  const headMeshes: THREE.Mesh[] = []
  const capeMeshes: THREE.Mesh[] = []
  const quiverMeshes: THREE.Mesh[] = []
  const bodyMeshes: THREE.Mesh[] = []

  modelRoot.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh || !mesh.name) return
    const n = mesh.name
    if (/Helmet|Hat|BearHat|Visor/i.test(n)) {
      headMeshes.push(mesh)
    } else if (/Cape/i.test(n)) {
      capeMeshes.push(mesh)
    } else if (/Quiver/i.test(n)) {
      quiverMeshes.push(mesh)
    } else if (/Body|Arm|Leg/i.test(n)) {
      bodyMeshes.push(mesh)
    }
  })

  // 4. HEADGEAR
  if (eq.head) {
    const isCrownOrCrest =
      eq.head.templateId.includes('crown') ||
      eq.head.templateId.includes('crest') ||
      eq.head.rarity === 'epic' ||
      eq.head.rarity === 'mythic'

    if (headMeshes.length > 0 && !isCrownOrCrest) {
      for (const hm of headMeshes) {
        hm.visible = true
        applyTintToMesh(hm, eq.head.visualColor, eq.head.emissiveColor, eq.head.rarity, 0.45, 0)
      }
    } else {
      for (const hm of headMeshes) {
        hm.visible = false
        restoreMeshMaterial(hm)
      }
      if (headBone) {
        headBone.add(buildProceduralHeadgear(eq.head))
      }
    }
  } else {
    for (const hm of headMeshes) {
      hm.visible = false
      restoreMeshMaterial(hm)
    }
  }

  // 5. CLOAK
  if (eq.cloak) {
    const isWings = eq.cloak.templateId === 'cloak_wyvern_wings'
    if (capeMeshes.length > 0 && !isWings) {
      for (const cm of capeMeshes) {
        cm.visible = true
        applyTintToMesh(cm, eq.cloak.visualColor, eq.cloak.emissiveColor, eq.cloak.rarity, 0.65, 0)
      }
    } else {
      for (const cm of capeMeshes) {
        cm.visible = false
        restoreMeshMaterial(cm)
      }
      if (chestBone) {
        chestBone.add(buildProceduralCloak(eq.cloak))
      }
    }
  } else {
    for (const cm of capeMeshes) {
      cm.visible = false
      restoreMeshMaterial(cm)
    }
  }

  // 6. BODY ARMOR
  for (const bm of bodyMeshes) {
    if (!bm.userData.origMat) bm.userData.origMat = bm.material
    if (eq.body) {
      const extraEm = eq.body.rarity === 'mythic' ? 0.12 : eq.body.rarity === 'epic' ? 0.06 : 0
      applyTintToMesh(bm, eq.body.visualColor, eq.body.emissiveColor, eq.body.rarity, 0.42, extraEm)
    } else {
      restoreMeshMaterial(bm)
    }
  }

  // 7. MAIN HAND WEAPON
  let bowEquippedInLeft = false
  if (eq.weapon) {
    const wModel = eq.weapon.weaponModel || 'blade'
    const weaponBone = wModel === 'bow' ? handL || handR : handR || handL
    if (wModel === 'bow' && weaponBone === handL) {
      bowEquippedInLeft = true
    }

    if (weaponBone) {
      let wObj: THREE.Object3D | null = null
      const meshKey = isSummoner && wModel === 'staff' ? 'wpn_summoner_staff' : eq.weapon.meshKey || wModel
      if (cloneModelFn) {
        try {
          wObj = cloneModelFn(meshKey) || (meshKey !== wModel ? cloneModelFn(wModel) : null)
        } catch {
          wObj = null
        }
      }
      const isFallback = !wObj
      if (!wObj) {
        wObj = buildFallbackWeapon(wModel, eq.weapon)
      } else {
        const plusLvl = eq.weapon.plus || 0
        const auraHex = getEnhanceAuraColor(plusLvl)
        const plusGlow = plusLvl ? Math.min(0.45, plusLvl * 0.045) : 0
        const isKayKitBit = meshKey.startsWith('wpn_')
        tintAttachmentHierarchy(
          wObj,
          eq.weapon.visualColor,
          auraHex ?? eq.weapon.emissiveColor,
          eq.weapon.rarity,
          isKayKitBit ? 0.28 : 0.55,
          plusGlow,
        )
      }

      wObj.userData.isEquipAttachment = true
      wObj.scale.multiplyScalar(eq.weapon.weaponScale || 1.0)

      applyWeaponAttachTransform(wObj, wModel, isFallback)
      const ownRig = Boolean(findBone(modelRoot, 'mixamorigHips'))
      if (ownRig && !isFallback) gripInFist(wObj, wModel, meshKey, 1)

      weaponBone.add(wObj)

      // Claws come in pairs
      if (ownRig && wModel === 'fist' && !isFallback && !eq.offhand && handL) {
        const twin = wObj.clone()
        twin.userData = { isEquipAttachment: true }
        gripInFist(twin, wModel, meshKey, -1)
        handL.add(twin)
      }

      // The crescent daggers are a pair: mirror one into the free left hand (edge down, tip up and out)
      const daggers = meshKey === 'wpn_dagger_a' || (ownRig && resolveWeaponCombatProfile(wModel, eq.weapon).kind === 'dagger')
      if (daggers && !isFallback && !eq.offhand && handL && weaponBone === handR) {
        const twin = wObj.clone()
        twin.userData = { isEquipAttachment: true }
        // on the Riftborn rig the blade runs straight out of the fist, as the stance clips expect
        if (ownRig) twin.rotation.set(0, Math.PI, 0)
        else twin.rotation.set(0.45, Math.PI, 0.25)
        handL.add(twin)
      }
      if (vfxManager && (eq.weapon.plus || 0) >= 7) {
        vfxManager.attachEnhanceAura(wObj, eq.weapon.plus || 0)
      }
    }
  }

  // 8. OFF HAND (shield, quiver, tome)
  const wantQuiver = Boolean(eq.offhand && eq.offhand.offhandModel === 'quiver')
  if (wantQuiver && eq.offhand) {
    if (quiverMeshes.length > 0) {
      for (const qm of quiverMeshes) {
        qm.visible = true
        applyTintToMesh(
          qm,
          eq.offhand.visualColor,
          eq.offhand.emissiveColor,
          eq.offhand.rarity,
          0.5,
          0,
        )
      }
    } else if (chestBone) {
      chestBone.add(buildProceduralQuiver(eq.offhand))
    }
  } else {
    for (const qm of quiverMeshes) {
      qm.visible = false
      restoreMeshMaterial(qm)
    }
  }

  if (eq.offhand && !wantQuiver) {
    const offBone = bowEquippedInLeft ? handR || handL : handL || handR
    if (offBone) {
      if (eq.offhand.offhandModel === 'shield') {
        let sObj: THREE.Object3D | null = null
        const shieldMeshKey = eq.offhand.meshKey || 'shield'
        if (cloneModelFn) {
          try {
            sObj = cloneModelFn(shieldMeshKey) || cloneModelFn('shield')
          } catch {
            sObj = null
          }
        }
        if (!sObj) {
          sObj = buildFallbackShield(eq.offhand)
        } else {
          const isKayKitBit = shieldMeshKey.startsWith('wpn_')
          tintAttachmentHierarchy(
            sObj,
            eq.offhand.visualColor,
            eq.offhand.emissiveColor,
            eq.offhand.rarity,
            isKayKitBit ? 0.25 : 0.55,
            0,
          )
        }
        applyShieldAttachTransform(sObj)
        sObj.userData.isEquipAttachment = true
        offBone.add(sObj)
      } else if (eq.offhand.offhandModel === 'tome') {
        const book = isSummoner ? cloneModelFn?.('wpn_summoner_book') : null
        if (book) {
          // floats beside the hand, top up and cover outwards
          book.userData.isEquipAttachment = true
          book.rotation.set(0, 0, -Math.PI / 2)
          book.position.set(0.3, 0.25, 0.35)
          offBone.add(book)
        } else {
          offBone.add(buildProceduralTome(eq.offhand))
        }
      }
    }
  }

  // 9. ACCESSORY
  if (eq.accessory) {
    modelRoot.add(buildAccessoryAura(eq.accessory))
  }
}
