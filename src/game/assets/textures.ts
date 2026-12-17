import * as THREE from 'three'

export interface ProceduralTextures {
  grass: THREE.CanvasTexture
  cobble: THREE.CanvasTexture
  dirt: THREE.CanvasTexture
  stone: THREE.CanvasTexture
  volcanic: THREE.CanvasTexture
  ripple: THREE.CanvasTexture
  tudorWall: THREE.CanvasTexture
  dispose: () => void
}

function createCanvasTexture(
  size: number,
  drawFn: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  drawFn(ctx, size)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function createProceduralTextures(): ProceduralTextures {
  const grass = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#4e8a3e'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * s
        const y = Math.random() * s
        ctx.fillStyle = Math.random() > 0.5 ? '#5b9b47' : '#3f7631'
        ctx.fillRect(x, y, 3 + Math.random() * 4, 2 + Math.random() * 5)
      }
      for (let i = 0; i < 65; i++) {
        ctx.fillStyle = Math.random() > 0.35 ? '#75b557' : '#d9c562'
        ctx.beginPath()
        ctx.arc(Math.random() * s, Math.random() * s, 1.5 + Math.random() * 1.5, 0, Math.PI * 2)
        ctx.fill()
      }
    },
    16,
    16,
  )

  const cobble = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#7b7468'
      ctx.fillRect(0, 0, s, s)
      const rows = 8
      const cols = 8
      const rw = s / cols
      const rh = s / rows
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ox = (r % 2) * (rw * 0.5)
          const shade = 148 + Math.floor(Math.random() * 34)
          ctx.fillStyle = `rgb(${shade}, ${shade - 6}, ${shade - 16})`
          ctx.fillRect(((c * rw + ox) % s) + 2, r * rh + 2, rw - 4, rh - 4)
        }
      }
    },
    6,
    6,
  )

  const dirt = createCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#9c7c54'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 350; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? '#b39064' : '#7d603e'
        ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3)
      }
    },
    8,
    8,
  )

  const stone = createCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#687380'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? '#7e8a98' : '#505a66'
        ctx.fillRect(
          Math.random() * s,
          Math.random() * s,
          5 + Math.random() * 6,
          4 + Math.random() * 5,
        )
      }
    },
    10,
    10,
  )

  const volcanic = createCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#2d2426'
      ctx.fillRect(0, 0, s, s)
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = Math.random() > 0.4 ? '#3d3033' : '#1f181a'
        ctx.fillRect(Math.random() * s, Math.random() * s, 6, 6)
      }
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.55)'
      ctx.lineWidth = 2
      for (let i = 0; i < 5; i++) {
        ctx.beginPath()
        let x = Math.random() * s
        let y = Math.random() * s
        ctx.moveTo(x, y)
        for (let k = 0; k < 5; k++) {
          x += (Math.random() - 0.5) * 45
          y += (Math.random() - 0.5) * 45
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
    },
    5,
    5,
  )

  const ripple = createCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#d3e2ea'
    ctx.fillRect(0, 0, s, s)
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * s
      const y = Math.random() * s
      const l = 14 + Math.random() * 46
      const bow = (Math.random() - 0.5) * 8
      ctx.strokeStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.45})`
      ctx.lineWidth = 1 + Math.random() * 2.5
      for (const ox of [0, -s]) {
        for (const oy of [0, -s]) {
          ctx.beginPath()
          ctx.moveTo(x + ox, y + oy)
          ctx.quadraticCurveTo(x + ox + l / 2, y + oy + bow, x + ox + l, y + oy)
          ctx.stroke()
        }
      }
    }
  })

  const tudorWall = createCanvasTexture(
    128,
    (ctx, s) => {
      ctx.fillStyle = '#ebe1cf'
      ctx.fillRect(0, 0, s, s)
      ctx.fillStyle = '#5c3c24'
      ctx.fillRect(0, 0, s, 12)
      ctx.fillRect(0, s - 12, s, 12)
      ctx.fillRect(0, 0, 12, s)
      ctx.fillRect(s - 12, 0, 12, s)
      ctx.fillRect(s / 2 - 5, 0, 10, s)
      ctx.strokeStyle = '#5c3c24'
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.moveTo(10, 10)
      ctx.lineTo(s - 10, s - 10)
      ctx.stroke()
    },
    1,
    1,
  )

  return {
    grass,
    cobble,
    dirt,
    stone,
    volcanic,
    ripple,
    tudorWall,
    dispose() {
      grass.dispose()
      cobble.dispose()
      dirt.dispose()
      stone.dispose()
      volcanic.dispose()
      ripple.dispose()
      tudorWall.dispose()
    },
  }
}

/**
 * Soft radial-gradient glow sprite for THREE.Points particles — replaces the
 * default hard square point sprite so spores/ambient motes read as fireflies.
 */
export function createSoftGlowTexture(size = 64): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  g.addColorStop(0.7, 'rgba(255,255,255,0.14)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
