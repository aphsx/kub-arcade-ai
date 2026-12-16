import * as THREE from 'three'

/**
 * Zero-infra procedural 3D Recall Channeling Portal VFX (League / Albion Town Portal style):
 * - Counter-rotating outer gold & inner cyan arcane rings
 * - Rising translucent light pillar that intensifies toward 100%
 * - 20 orbiting upward-spiraling magic sparks
 */
export class RecallChannelVfx {
  public readonly group = new THREE.Group()
  private readonly outerRing: THREE.Mesh
  private readonly innerRing: THREE.Mesh
  private readonly beam: THREE.Mesh
  private readonly beamMat: THREE.MeshBasicMaterial
  private readonly sparks: Array<{ mesh: THREE.Mesh; angle: number; speed: number; hOff: number; r: number }> = []

  constructor() {
    this.group.visible = false

    // Outer golden rune ring
    const outerGeo = new THREE.RingGeometry(1.45, 1.72, 32)
    outerGeo.rotateX(-Math.PI / 2)
    this.outerRing = new THREE.Mesh(
      outerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffd624,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    this.outerRing.position.y = 0.08
    this.group.add(this.outerRing)

    // Inner cyan magic circle (hexagonal/octagonal arcane look)
    const innerGeo = new THREE.RingGeometry(0.85, 1.12, 8)
    innerGeo.rotateX(-Math.PI / 2)
    this.innerRing = new THREE.Mesh(
      innerGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    this.innerRing.position.y = 0.11
    this.group.add(this.innerRing)

    // Rising light pillar
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.45, 7.5, 18, 1, true), this.beamMat)
    this.beam.position.y = 3.75
    this.group.add(this.beam)

    // Orbiting upward-spiraling sparks
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0)
    const cyanMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    const goldMat = new THREE.MeshBasicMaterial({ color: 0xffd624 })
    for (let i = 0; i < 20; i++) {
      const m = new THREE.Mesh(sparkGeo, i % 2 === 0 ? cyanMat : goldMat)
      this.group.add(m)
      this.sparks.push({
        mesh: m,
        angle: (i / 20) * Math.PI * 2,
        speed: 2.2 + (i % 4) * 0.55,
        hOff: (i / 20) * 3.8,
        r: 1.0 + (i % 3) * 0.28,
      })
    }
  }

  public showAt(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z)
    this.group.visible = true
  }

  public hide(): void {
    this.group.visible = false
  }

  public update(dt: number, progress01: number): void {
    if (!this.group.visible) return
    const p = Math.max(0, Math.min(1, progress01))
    this.outerRing.rotation.y += dt * (1.8 + p * 3.2)
    this.innerRing.rotation.y -= dt * (2.6 + p * 4.0)

    const pulse = 0.92 + Math.sin(p * Math.PI * 8) * 0.08
    const beamWidth = (1.15 - p * 0.45) * pulse
    this.beam.scale.set(beamWidth, 0.4 + p * 0.9, beamWidth)
    this.beamMat.opacity = 0.16 + p * 0.42

    for (const s of this.sparks) {
      s.angle += dt * s.speed * (1 + p * 1.4)
      s.hOff = (s.hOff + dt * (1.8 + p * 2.5)) % 4.2
      const radius = s.r * (1.05 - p * 0.35)
      s.mesh.position.set(Math.cos(s.angle) * radius, 0.2 + s.hOff, Math.sin(s.angle) * radius)
      s.mesh.rotation.y += dt * 4
      const sc = 0.65 + (1 - s.hOff / 4.2) * 0.75
      s.mesh.scale.setScalar(sc)
    }
  }

  public dispose(): void {
    this.group.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (m.isMesh) {
        m.geometry?.dispose()
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose())
        else m.material?.dispose()
      }
    })
  }
}
