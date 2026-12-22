import * as THREE from 'three'

/** Hidden branches refreshed per frame, so none stays out of date for more than a second or two */
const REFRESH = 8

/**
 * three recomputes the matrices of the whole scene graph every frame, hidden branches included. In
 * Riftborn nine objects in ten are hidden (distant chunks, sleeping monsters, parked effects), so
 * those are skipped here and brought up to date in the frame they are shown, before it is drawn.
 *
 * Only direct children are looked at: chunks, monsters and effects are all added to the scene itself.
 */
export class WorldScene extends THREE.Scene {
  private readonly stale = new WeakSet<THREE.Object3D>()
  private readonly known = new WeakSet<THREE.Object3D>()
  private cursor = 0

  constructor() {
    super()
    // The world itself never moves. Left on, this marks the root as changed every frame, which
    // forces every object below it to be recomputed.
    this.matrixAutoUpdate = false
  }

  override updateMatrixWorld(force?: boolean): void {
    let all = force === true
    if (this.matrixWorldNeedsUpdate || all) {
      this.matrixWorld.copy(this.matrix)
      this.matrixWorldNeedsUpdate = false
      all = true
    }
    const { children, known, stale } = this
    const n = children.length
    if (this.cursor >= n) this.cursor = 0
    const from = this.cursor
    this.cursor += REFRESH
    for (let i = 0; i < n; i++) {
      const child = children[i]
      if (!child.visible && !all && known.has(child) && (i < from || i >= from + REFRESH)) {
        stale.add(child)
        continue
      }
      const first = !known.has(child)
      if (first) known.add(child)
      child.updateMatrixWorld(all || first || stale.delete(child))
    }
  }
}
