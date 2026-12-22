import type * as THREE from 'three'

/**
 * Direct references to an enemy's HP / poise bar fills, stored on the body when it is built
 * (`buildEnemyMesh` in entities.ts). Same objects `getObjectByName('hpFill' | 'poiseFill')`
 * returns, without a depth-first search through the whole skinned rig every frame.
 * Leaf module (type-only import) so AI, combat and frame code can use it without import cycles.
 */
export function enemyHpFill(mesh: THREE.Object3D): THREE.Object3D | undefined {
  return mesh.userData.hpFill as THREE.Object3D | undefined
}

/** The boss/bruiser poise bar fill, if this body has one. */
export function enemyPoiseFill(mesh: THREE.Object3D): THREE.Object3D | undefined {
  return mesh.userData.poiseFill as THREE.Object3D | undefined
}
