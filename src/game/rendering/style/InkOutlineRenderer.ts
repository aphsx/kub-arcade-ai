import * as THREE from 'three'

/**
 * Painted sky + optional screen-space ink outline, drawn as one full-screen pass.
 *
 * The art direction keeps ink lines on characters only (inverted hull in chibiRig.ts),
 * so the game constructs this with `edges: false`: the pass then only paints the sky and
 * applies tone mapping. The edge detector is kept for experiments (`edges: true`).
 *
 * The scene renders into an MSAA half-float target with a depth texture. The composite
 * shader then:
 * - finds silhouettes and creases from the Laplacian of inverse depth (1/z is linear across
 *   any flat surface in screen space, so flat ground and walls stay clean while object
 *   edges and folds get a line),
 * - darkens those pixels toward a warm ink tone (colour-aware, like inked anime cels),
 *   fading lines out with distance so far-away terrain doesn't turn into noise,
 * - paints a soft vertical gradient and cloud wash into the sky (depth = far plane),
 * - applies the renderer's tone mapping + output colour space, like three's OutputPass.
 *
 * Covers everything that writes depth, including InstancedMesh props and skinned rigs,
 * for one extra draw. Falls back to a plain render when WebGL2 isn't available.
 */
export class InkOutlineRenderer {
  public enabled = true
  /**
   * Draw calls of the whole last frame (scene incl. shadow pass + composite quad). three resets
   * renderer.info on every render() call, so reading it afterwards only shows the quad.
   */
  public lastFrameDrawCalls = 0

  private readonly renderer: THREE.WebGLRenderer
  private readonly target: THREE.WebGLRenderTarget | null
  private readonly quadScene = new THREE.Scene()
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly material: THREE.ShaderMaterial | null
  private readonly size = new THREE.Vector2()

  constructor(renderer: THREE.WebGLRenderer, opts: { edges?: boolean } = {}) {
    this.renderer = renderer
    if (!renderer.capabilities.isWebGL2) {
      this.target = null
      this.material = null
      this.enabled = false
      return
    }

    const depthTexture = new THREE.DepthTexture(1, 1)
    depthTexture.type = THREE.UnsignedIntType
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture,
      depthBuffer: true,
    })
    this.target.texture.name = 'InkOutline.color'

    this.material = new THREE.ShaderMaterial({
      name: 'InkOutlineComposite',
      defines: opts.edges ? { INK_EDGES: '' } : {},
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: depthTexture },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uLineWidth: { value: 1 },
        uNear: { value: 0.1 },
        uFar: { value: 100 },
        uInk: { value: new THREE.Color(0x2a1c22) },
        uInkStrength: { value: 0.82 },
        uFadeStart: { value: 34 },
        uFadeEnd: { value: 120 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4( position.xy, 0.0, 1.0 );
        }
      `,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <packing>
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uTexel;
        uniform float uLineWidth;
        uniform float uNear;
        uniform float uFar;
        uniform vec3 uInk;
        uniform float uInkStrength;
        uniform float uFadeStart;
        uniform float uFadeEnd;
        uniform float uTime;
        varying vec2 vUv;

        float viewDist( vec2 uv ) {
          float d = texture2D( tDepth, uv ).x;
          return -perspectiveDepthToViewZ( d, uNear, uFar );
        }

        float hash12( vec2 p ) {
          vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
          p3 += dot( p3, p3.yzx + 33.33 );
          return fract( ( p3.x + p3.y ) * p3.z );
        }
        float vnoise( vec2 p ) {
          vec2 i = floor( p ), f = fract( p );
          vec2 u = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash12( i ), hash12( i + vec2( 1, 0 ) ), u.x ),
                      mix( hash12( i + vec2( 0, 1 ) ), hash12( i + vec2( 1, 1 ) ), u.x ), u.y );
        }

        void main() {
          vec3 col = texture2D( tColor, vUv ).rgb;
          float rawDepth = texture2D( tDepth, vUv ).x;

          if ( rawDepth >= 0.99999 ) {
            // Painted sky: lighter haze at the horizon, deeper tone overhead, soft cloud wash
            float h = smoothstep( 0.15, 1.0, vUv.y );
            vec3 sky = mix( col * 1.08 + vec3( 0.035, 0.03, 0.02 ), col * 0.84, h );
            float clouds = vnoise( vec2( vUv.x * 3.0 + uTime * 0.006, vUv.y * 7.0 ) ) * 0.6
                         + vnoise( vec2( vUv.x * 7.0 - uTime * 0.01, vUv.y * 15.0 ) ) * 0.4;
            sky = mix( sky, sky * 1.18 + vec3( 0.06 ), smoothstep( 0.55, 0.85, clouds ) * 0.45 * h );
            col = sky;
          }

          #ifdef INK_EDGES
          vec2 o = uTexel * uLineWidth;
          float d0 = viewDist( vUv );
          float w0 = 1.0 / d0;
          float wl = 1.0 / viewDist( vUv - vec2( o.x, 0.0 ) );
          float wr = 1.0 / viewDist( vUv + vec2( o.x, 0.0 ) );
          float wd = 1.0 / viewDist( vUv - vec2( 0.0, o.y ) );
          float wu = 1.0 / viewDist( vUv + vec2( 0.0, o.y ) );

          // Laplacian of 1/z: zero on any flat surface, large at silhouettes and creases
          float lap = abs( wl + wr + wd + wu - 4.0 * w0 ) / max( w0, 1e-5 );
          float edge = smoothstep( 0.018, 0.05, lap );
          edge *= 1.0 - smoothstep( uFadeStart, uFadeEnd, d0 );

          vec3 inked = mix( col * 0.28, uInk, 0.45 );
          col = mix( col, inked, edge * uInkStrength );
          #endif

          gl_FragColor = vec4( col, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
    })

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material)
    quad.frustumCulled = false
    this.quadScene.add(quad)
  }

  public render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, timeSec = 0): void {
    const target = this.target
    const material = this.material
    if (!this.enabled || !target || !material) {
      this.renderer.render(scene, camera)
      this.lastFrameDrawCalls = this.renderer.info.render.calls
      return
    }

    this.renderer.getDrawingBufferSize(this.size)
    const w = Math.max(1, Math.floor(this.size.x))
    const h = Math.max(1, Math.floor(this.size.y))
    if (target.width !== w || target.height !== h) target.setSize(w, h)

    const u = material.uniforms
    u.uTexel.value.set(1 / w, 1 / h)
    // ~1 CSS px line on standard screens, slightly bolder on high-DPI
    u.uLineWidth.value = Math.max(1, this.renderer.getPixelRatio() * 0.9)
    u.uNear.value = camera.near
    u.uFar.value = camera.far
    u.uTime.value = timeSec

    const prevTarget = this.renderer.getRenderTarget()
    this.renderer.setRenderTarget(target)
    this.renderer.render(scene, camera)
    const sceneCalls = this.renderer.info.render.calls
    this.renderer.setRenderTarget(prevTarget)
    this.renderer.render(this.quadScene, this.quadCamera)
    this.lastFrameDrawCalls = sceneCalls + this.renderer.info.render.calls
  }

  /**
   * Compiles every shader of the scene for the target `render` draws into. Compiled for the canvas
   * they would be different programs (tone mapping, colour space), built again on first sight.
   */
  public async compile(scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const { renderer } = this
    const prevTarget = renderer.getRenderTarget()
    renderer.setRenderTarget(this.enabled ? this.target : null)
    let ready: Promise<unknown>
    try {
      ready = renderer.compileAsync(scene, camera)
    } finally {
      renderer.setRenderTarget(prevTarget)
    }
    await ready
  }

  /** MSAA sample count of the scene target (0 = off). Reallocates only when it changes. */
  public setSamples(samples: number): void {
    if (!this.target || this.target.samples === samples) return
    this.target.samples = samples
    this.target.dispose()
  }

  public dispose(): void {
    this.target?.depthTexture?.dispose()
    this.target?.dispose()
    this.material?.dispose()
    for (const child of this.quadScene.children) {
      ;(child as THREE.Mesh).geometry?.dispose()
    }
  }
}
