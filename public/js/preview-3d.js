(function (global) {
  'use strict';

  var DEFAULT_OPTIONS = {
    autoRotate: false,
    bgAlpha: true,
    cameraZ: 4.2,
    cameraY: 1.45,
    lookY: 1.05,
    pedestal: true
  };

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  /**
   * Normalize animClips (Array, Object map, or Map) into a flat Array of AnimationClips.
   */
  function normalizeClips(animClips) {
    if (!animClips) return [];
    if (Array.isArray(animClips)) {
      return animClips.filter(Boolean);
    }
    if (typeof animClips.values === 'function') {
      return Array.from(animClips.values()).filter(Boolean);
    }
    if (typeof animClips === 'object') {
      var list = [];
      var keys = Object.keys(animClips);
      for (var i = 0; i < keys.length; i++) {
        var clip = animClips[keys[i]];
        if (clip && typeof clip === 'object') {
          list.push(clip);
        }
      }
      return list;
    }
    return [];
  }

  /**
   * Find an AnimationClip by exact or case-insensitive name from preferred candidates.
   */
  function findClip(clips, preferredNames) {
    if (!clips || !clips.length) return null;
    var i, j, name, lower;

    // 1. Exact match in priority order
    for (i = 0; i < preferredNames.length; i++) {
      name = preferredNames[i];
      for (j = 0; j < clips.length; j++) {
        if (clips[j] && clips[j].name === name) return clips[j];
      }
    }

    // 2. Case-insensitive exact match
    for (i = 0; i < preferredNames.length; i++) {
      lower = preferredNames[i].toLowerCase();
      for (j = 0; j < clips.length; j++) {
        if (clips[j] && clips[j].name && clips[j].name.toLowerCase() === lower) {
          return clips[j];
        }
      }
    }

    // 3. Case-insensitive substring match
    for (i = 0; i < preferredNames.length; i++) {
      lower = preferredNames[i].toLowerCase();
      for (j = 0; j < clips.length; j++) {
        if (clips[j] && clips[j].name && clips[j].name.toLowerCase().indexOf(lower) !== -1) {
          return clips[j];
        }
      }
    }

    return null;
  }

  /**
   * Create a procedural rune-ring CanvasTexture for the pedestal glow.
   */
  function createRuneRingTexture(THREE) {
    var size = 512;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');
    var cx = size * 0.5;
    var cy = size * 0.5;

    ctx.clearRect(0, 0, size, size);

    // Soft radial aura
    var grad = ctx.createRadialGradient(cx, cy, size * 0.30, cx, cy, size * 0.49);
    grad.addColorStop(0.0, 'rgba(90, 224, 212, 0.0)');
    grad.addColorStop(0.45, 'rgba(244, 198, 106, 0.28)');
    grad.addColorStop(0.62, 'rgba(116, 232, 220, 0.42)');
    grad.addColorStop(0.82, 'rgba(244, 198, 106, 0.16)');
    grad.addColorStop(1.0, 'rgba(244, 198, 106, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
    ctx.fill();

    // Concentric fine rings
    ctx.strokeStyle = 'rgba(255, 226, 154, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.425, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(125, 238, 228, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.365, 0, Math.PI * 2);
    ctx.stroke();

    // Arcane ticks & diamond glyphs around the ring
    var segments = 24;
    for (var i = 0; i < segments; i++) {
      var a = (i / segments) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);

      if (i % 3 === 0) {
        // Diamond rune node
        ctx.fillStyle = 'rgba(255, 236, 178, 0.95)';
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.415);
        ctx.lineTo(6, -size * 0.395);
        ctx.lineTo(0, -size * 0.375);
        ctx.lineTo(-6, -size * 0.395);
        ctx.closePath();
        ctx.fill();
      } else {
        // Small etched tick
        ctx.strokeStyle = 'rgba(150, 240, 232, 0.78)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, -size * 0.41);
        ctx.lineTo(0, -size * 0.38);
        ctx.stroke();
      }

      ctx.restore();
    }

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  /**
   * Build sculpted circular stone + brass pedestal with top surface at y = 0.
   */
  function buildPedestal(THREE) {
    var group = new THREE.Group();
    group.name = 'CharacterPreviewPedestal';
    var ownedDisposables = [];

    var stoneMat = new THREE.MeshStandardMaterial({
      color: 0x3b3835,
      roughness: 0.84,
      metalness: 0.08
    });
    var darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x262423,
      roughness: 0.9,
      metalness: 0.06
    });
    var brassMat = new THREE.MeshStandardMaterial({
      color: 0xc99c4c,
      roughness: 0.34,
      metalness: 0.78
    });
    ownedDisposables.push(stoneMat, darkStoneMat, brassMat);

    // Top stone slab (top at y = 0, height = 0.14)
    var topGeo = new THREE.CylinderGeometry(1.06, 1.12, 0.14, 48);
    var topMesh = new THREE.Mesh(topGeo, stoneMat);
    topMesh.position.y = -0.07;
    topMesh.receiveShadow = true;
    topMesh.castShadow = true;
    group.add(topMesh);
    ownedDisposables.push(topGeo);

    // Lower stepped plinth (y = -0.14 to -0.30)
    var baseGeo = new THREE.CylinderGeometry(1.18, 1.28, 0.16, 48);
    var baseMesh = new THREE.Mesh(baseGeo, darkStoneMat);
    baseMesh.position.y = -0.22;
    baseMesh.receiveShadow = true;
    group.add(baseMesh);
    ownedDisposables.push(baseGeo);

    // Sculpted brass rim bevel around the upper edge
    var rimGeo = new THREE.TorusGeometry(1.065, 0.028, 14, 64);
    var rimMesh = new THREE.Mesh(rimGeo, brassMat);
    rimMesh.rotation.x = Math.PI * 0.5;
    rimMesh.position.y = -0.018;
    group.add(rimMesh);
    ownedDisposables.push(rimGeo);

    // Lower brass accent ring
    var lowerRimGeo = new THREE.TorusGeometry(1.185, 0.018, 12, 64);
    var lowerRimMesh = new THREE.Mesh(lowerRimGeo, brassMat);
    lowerRimMesh.rotation.x = Math.PI * 0.5;
    lowerRimMesh.position.y = -0.145;
    group.add(lowerRimMesh);
    ownedDisposables.push(lowerRimGeo);

    // Glowing rune ring plane sitting just above the pedestal top
    var runeTex = createRuneRingTexture(THREE);
    var runeGeo = new THREE.PlaneGeometry(2.04, 2.04);
    var runeMat = new THREE.MeshBasicMaterial({
      map: runeTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: 0xffdfa0
    });
    var runeMesh = new THREE.Mesh(runeGeo, runeMat);
    runeMesh.rotation.x = -Math.PI * 0.5;
    runeMesh.position.y = 0.004;
    group.add(runeMesh);
    ownedDisposables.push(runeTex, runeGeo, runeMat);

    // Subtle inner glow ring torus
    var glowRingGeo = new THREE.TorusGeometry(0.84, 0.012, 10, 64);
    var glowRingMat = new THREE.MeshBasicMaterial({
      color: 0x7be8dc,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var glowRingMesh = new THREE.Mesh(glowRingGeo, glowRingMat);
    glowRingMesh.rotation.x = Math.PI * 0.5;
    glowRingMesh.position.y = 0.006;
    group.add(glowRingMesh);
    ownedDisposables.push(glowRingGeo, glowRingMat);

    return {
      group: group,
      runeMesh: runeMesh,
      runeMat: runeMat,
      glowRingMat: glowRingMat,
      disposables: ownedDisposables
    };
  }

  /**
   * CharacterPreview3D
   * Live, interactive, animated 3D KayKit Adventurer renderer for any <canvas>.
   */
  function CharacterPreview3D(canvas, options) {
    if (!global.THREE) {
      throw new Error('CharacterPreview3D requires window.THREE (Three.js r128).');
    }
    if (!canvas) {
      throw new Error('CharacterPreview3D requires a valid <canvas> element.');
    }

    var THREE = global.THREE;
    var opts = Object.assign({}, DEFAULT_OPTIONS, options || {});

    this.canvas = canvas;
    this.options = opts;
    this._disposed = false;
    this._running = false;
    this._rafId = 0;
    this._lastTime = 0;
    this._elapsed = 0;
    this._lastWidth = 0;
    this._lastHeight = 0;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: !!opts.bgAlpha,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    if (THREE.sRGBEncoding) {
      this.renderer.outputEncoding = THREE.sRGBEncoding;
    }
    if (THREE.ACESFilmicToneMapping !== undefined) {
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
    }
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (opts.bgAlpha) {
      this.renderer.setClearColor(0x000000, 0);
    } else {
      this.renderer.setClearColor(opts.bgColor !== undefined ? opts.bgColor : 0x171412, 1);
    }

    // Scene & Camera
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
    this._lookTarget = new THREE.Vector3(0, opts.lookY, 0);
    this._baseCameraZ = opts.cameraZ;
    this._baseCameraY = opts.cameraY;

    // Warm RPG studio lighting
    this._setupLighting(THREE);

    // Turntable root (rotates horizontally with user drag / autoRotate)
    this.turntable = new THREE.Group();
    this.turntable.name = 'CharacterPreviewTurntable';
    this.scene.add(this.turntable);

    // Character holder inside turntable (used for celebratory scale pulse without touching model scale)
    this.characterAnchor = new THREE.Group();
    this.characterAnchor.name = 'CharacterPreviewAnchor';
    this.turntable.add(this.characterAnchor);

    // Optional pedestal
    this._pedestalParts = null;
    if (opts.pedestal) {
      this._pedestalParts = buildPedestal(THREE);
      this.turntable.add(this._pedestalParts.group);
    }

    // Orbit / drag rotation state
    this._yaw = 0;
    this._yawVelocity = 0;
    this._pitch = 0; // gentle vertical tilt in radians
    this._targetPitch = 0;
    this._minPitch = -0.22;
    this._maxPitch = 0.32;
    this._isDragging = false;
    this._activePointerId = null;
    this._lastPointerX = 0;
    this._lastPointerY = 0;

    // Character & animation state
    this._classId = null;
    this._equipment = null;
    this._cloneWeaponFn = null;
    this._animClips = [];
    this._modelRoot = null;
    this._mixer = null;
    this._idleAction = null;
    this._oneshotAction = null;
    this._onMixerFinishedBound = this._onMixerFinished.bind(this);

    // Celebratory feedback state (equipment swap)
    this._pulseTimer = 0;
    this._pulseDuration = 0.48;
    this._ringFlare = 0;

    // Bind pointer & loop handlers
    this._onPointerDownBound = this._onPointerDown.bind(this);
    this._onPointerMoveBound = this._onPointerMove.bind(this);
    this._onPointerUpBound = this._onPointerUp.bind(this);
    this._tickBound = this._tick.bind(this);

    this._bindEvents();
    this._updateCameraPosition();
    this.resize();
  }

  CharacterPreview3D.prototype._setupLighting = function (THREE) {
    // Hemisphere ambient fill (warm studio top, cool slate bounce)
    var hemi = new THREE.HemisphereLight(0xfff0d4, 0x2c3947, 0.85);
    hemi.position.set(0, 6, 0);
    this.scene.add(hemi);

    // Key light: warm golden directional light
    var key = new THREE.DirectionalLight(0xffdfa8, 1.45);
    key.position.set(3.2, 5.4, 3.8);
    key.castShadow = true;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 16;
    key.shadow.camera.left = -2.4;
    key.shadow.camera.right = 2.4;
    key.shadow.camera.top = 3.2;
    key.shadow.camera.bottom = -1.2;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    // Rim light: cool sky/teal back-left separation
    var rim = new THREE.DirectionalLight(0x6bd8ec, 0.95);
    rim.position.set(-3.4, 3.6, -3.2);
    this.scene.add(rim);

    // Subtle warm fill from front-left so shadow side stays readable
    var fill = new THREE.DirectionalLight(0xffcba0, 0.45);
    fill.position.set(-2.6, 1.8, 2.8);
    this.scene.add(fill);
  };

  CharacterPreview3D.prototype._bindEvents = function () {
    var canvas = this.canvas;
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    canvas.style.userSelect = 'none';

    canvas.addEventListener('pointerdown', this._onPointerDownBound);
    global.addEventListener('pointermove', this._onPointerMoveBound);
    global.addEventListener('pointerup', this._onPointerUpBound);
    global.addEventListener('pointercancel', this._onPointerUpBound);

    var self = this;
    if (typeof global.ResizeObserver === 'function') {
      this._resizeObserver = new global.ResizeObserver(function () {
        if (!self._disposed) {
          self.resize();
        }
      });
      this._resizeObserver.observe(canvas);
    }
  };

  CharacterPreview3D.prototype._onPointerDown = function (e) {
    if (this._disposed) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

    this._isDragging = true;
    this._activePointerId = e.pointerId;
    this._lastPointerX = e.clientX;
    this._lastPointerY = e.clientY;
    this._yawVelocity = 0;
    this.canvas.style.cursor = 'grabbing';

    if (typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch (_) {
        // Ignore if pointer capture is unavailable
      }
    }
  };

  CharacterPreview3D.prototype._onPointerMove = function (e) {
    if (!this._isDragging || this._disposed) return;
    if (this._activePointerId !== null && e.pointerId !== this._activePointerId) return;

    var dx = e.clientX - this._lastPointerX;
    var dy = e.clientY - this._lastPointerY;
    this._lastPointerX = e.clientX;
    this._lastPointerY = e.clientY;

    var yawDelta = dx * 0.0115;
    this._yaw += yawDelta;
    // Track velocity (rad/sec approx) for smooth inertia after release
    this._yawVelocity = clamp(yawDelta * 42, -9, 9);

    this._targetPitch = clamp(this._targetPitch + dy * 0.0055, this._minPitch, this._maxPitch);
  };

  CharacterPreview3D.prototype._onPointerUp = function (e) {
    if (!this._isDragging) return;
    if (this._activePointerId !== null && e.pointerId !== this._activePointerId) return;

    this._isDragging = false;
    this.canvas.style.cursor = 'grab';

    if (typeof this.canvas.releasePointerCapture === 'function' && this._activePointerId !== null) {
      try {
        this.canvas.releasePointerCapture(this._activePointerId);
      } catch (_) {
        // Ignore if not captured
      }
    }
    this._activePointerId = null;
  };

  CharacterPreview3D.prototype._updateCameraPosition = function () {
    var dx = 0;
    var dy = this._baseCameraY - this._lookTarget.y;
    var dz = this._baseCameraZ;
    var radius = Math.sqrt(dy * dy + dz * dz);
    var baseElev = Math.atan2(dy, dz);
    var elev = clamp(baseElev + this._pitch, -0.15, 0.72);

    this.camera.position.set(
      dx,
      this._lookTarget.y + Math.sin(elev) * radius,
      Math.cos(elev) * radius
    );
    this.camera.lookAt(this._lookTarget);
  };

  CharacterPreview3D.prototype._clearCharacter = function () {
    if (this._mixer) {
      this._mixer.removeEventListener('finished', this._onMixerFinishedBound);
      this._mixer.stopAllAction();
      if (this._modelRoot) {
        this._mixer.uncacheRoot(this._modelRoot);
      }
      this._mixer = null;
    }
    this._idleAction = null;
    this._oneshotAction = null;

    if (this._modelRoot) {
      if (this._modelRoot.parent) {
        this._modelRoot.parent.remove(this._modelRoot);
      }
      this._modelRoot = null;
    }
  };

  CharacterPreview3D.prototype._onMixerFinished = function (e) {
    if (!e || e.action !== this._oneshotAction) return;
    this._oneshotAction = null;
    if (this._idleAction) {
      this._idleAction.reset().fadeIn(0.28).play();
    }
  };

  /**
   * Load and display a KayKit Adventurer character with equipment and idle animation.
   */
  CharacterPreview3D.prototype.setCharacter = function (
    classId,
    equipment,
    cloneCharFn,
    cloneWeaponFn,
    animClips
  ) {
    if (this._disposed) return;

    var THREE = global.THREE;
    this._clearCharacter();

    this._classId = classId;
    this._equipment = equipment || null;
    this._cloneWeaponFn = typeof cloneWeaponFn === 'function' ? cloneWeaponFn : null;
    this._animClips = normalizeClips(animClips);

    if (typeof cloneCharFn !== 'function') return;
    var cloned = cloneCharFn(classId);
    if (!cloned) return;
    var modelRoot = cloned.root && typeof cloned.root.traverse === 'function' ? cloned.root : cloned;
    if (!modelRoot || typeof modelRoot.traverse !== 'function') return;
    if (!this._animClips.length && cloned.animations) {
      this._animClips = normalizeClips(cloned.animations);
    }

    // Ensure shadows & visible materials on character meshes
    modelRoot.traverse(function (obj) {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
    });

    // Normalize scale & ground cleanly on y = 0, centered on X/Z
    modelRoot.position.set(0, 0, 0);
    modelRoot.rotation.set(0, 0, 0);
    modelRoot.scale.set(1, 1, 1);
    modelRoot.updateMatrixWorld(true);

    var box = new THREE.Box3().setFromObject(modelRoot);
    if (!box.isEmpty()) {
      var size = new THREE.Vector3();
      box.getSize(size);
      var targetHeight = 2.0;
      if (size.y > 0.05 && isFinite(size.y)) {
        var uniformScale = clamp(targetHeight / size.y, 0.35, 3.0);
        modelRoot.scale.setScalar(uniformScale);
        modelRoot.updateMatrixWorld(true);
        box.setFromObject(modelRoot);
      }
      var center = new THREE.Vector3();
      box.getCenter(center);
      modelRoot.position.set(-center.x, -box.min.y, -center.z);
    }

    this.characterAnchor.scale.set(1, 1, 1);
    this.characterAnchor.add(modelRoot);
    this._modelRoot = modelRoot;

    // Apply equipment via VERDANT_CATALOG
    if (
      global.VERDANT_CATALOG &&
      typeof global.VERDANT_CATALOG.applyEquipmentToCharacter === 'function'
    ) {
      global.VERDANT_CATALOG.applyEquipmentToCharacter(
        modelRoot,
        classId,
        this._equipment,
        this._cloneWeaponFn
      );
    }

    // Set up AnimationMixer & play Idle_A (fallback Idle_B -> *idle* -> first clip)
    if (this._animClips.length > 0) {
      this._mixer = new THREE.AnimationMixer(modelRoot);
      this._mixer.addEventListener('finished', this._onMixerFinishedBound);

      var idleClip =
        findClip(this._animClips, ['Idle_A', 'Idle_B', 'Idle', 'idle']) ||
        this._animClips[0];

      if (idleClip) {
        this._idleAction = this._mixer.clipAction(idleClip);
        this._idleAction.setLoop(THREE.LoopRepeat, Infinity);
        this._idleAction.reset().fadeIn(0.22).play();
      }
    }

    // Render one immediate frame if not currently looping
    if (!this._running && this._lastWidth > 0 && this._lastHeight > 0) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  /**
   * Swap equipment live without resetting rotation angle, with a brief celebratory reaction.
   */
  CharacterPreview3D.prototype.updateEquipment = function (equipment, cloneWeaponFn) {
    if (this._disposed || !this._modelRoot) return;

    this._equipment = equipment || null;
    if (typeof cloneWeaponFn === 'function') {
      this._cloneWeaponFn = cloneWeaponFn;
    }

    if (
      global.VERDANT_CATALOG &&
      typeof global.VERDANT_CATALOG.applyEquipmentToCharacter === 'function'
    ) {
      global.VERDANT_CATALOG.applyEquipmentToCharacter(
        this._modelRoot,
        this._classId,
        this._equipment,
        this._cloneWeaponFn
      );
    }

    // Celebratory pulse, subtle spin impulse, and rune flare (without resetting yaw)
    this._pulseTimer = this._pulseDuration;
    this._ringFlare = 1.0;
    if (!this._isDragging) {
      this._yawVelocity += 2.35;
    }

    // Play a brief one-shot Interact / Cheer / Wave animation if available
    if (this._mixer && this._animClips.length > 0) {
      var reactClip = findClip(this._animClips, [
        'Interact',
        'Cheer',
        'Use_Item',
        'Wave',
        'Jump_Idle'
      ]);
      if (reactClip && (!this._idleAction || reactClip !== this._idleAction.getClip())) {
        var THREE = global.THREE;
        if (this._oneshotAction) {
          this._oneshotAction.fadeOut(0.12);
        }
        var action = this._mixer.clipAction(reactClip);
        action.reset();
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = false;
        if (this._idleAction) {
          this._idleAction.fadeOut(0.14);
        }
        action.fadeIn(0.14).play();
        this._oneshotAction = action;
      }
    }

    if (!this._running && this._lastWidth > 0 && this._lastHeight > 0) {
      this.renderer.render(this.scene, this.camera);
    }
  };

  /**
   * Match canvas clientWidth / clientHeight safely (ignores hidden / 0-size containers).
   */
  CharacterPreview3D.prototype.resize = function () {
    if (this._disposed || !this.canvas) return false;

    var w = this.canvas.clientWidth || 0;
    var h = this.canvas.clientHeight || 0;
    if (w <= 0 || h <= 0) {
      return false;
    }

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    if (w !== this._lastWidth || h !== this._lastHeight || this.renderer.getPixelRatio() !== dpr) {
      this._lastWidth = w;
      this._lastHeight = h;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    return true;
  };

  CharacterPreview3D.prototype._tick = function (now) {
    if (!this._running || this._disposed) return;
    this._rafId = global.requestAnimationFrame(this._tickBound);

    if (!this._lastTime) {
      this._lastTime = now;
    }
    var dt = Math.min((now - this._lastTime) * 0.001, 0.05);
    this._lastTime = now;
    this._elapsed += dt;

    // Handle hidden/0-size canvas gracefully
    if (!this.resize()) {
      return;
    }

    // Update animation mixer
    if (this._mixer) {
      this._mixer.update(dt);
    }

    // Smooth inertia & optional autoRotate
    if (!this._isDragging) {
      if (Math.abs(this._yawVelocity) > 0.002) {
        this._yaw += this._yawVelocity * dt;
        var damping = Math.exp(-5.2 * dt);
        this._yawVelocity *= damping;
      } else {
        this._yawVelocity = 0;
        if (this.options.autoRotate) {
          this._yaw += 0.42 * dt;
        }
      }
    }

    // Smooth vertical camera tilt damping
    var pitchLerp = 1 - Math.exp(-9.0 * dt);
    this._pitch += (this._targetPitch - this._pitch) * pitchLerp;
    this._updateCameraPosition();

    // Apply horizontal rotation to turntable
    this.turntable.rotation.y = this._yaw;

    // Celebratory scale pop on equipment swap
    if (this._pulseTimer > 0) {
      this._pulseTimer = Math.max(0, this._pulseTimer - dt);
      var t = 1 - (this._pulseTimer / this._pulseDuration);
      var pop = Math.sin(t * Math.PI) * 0.075;
      var s = 1 + pop;
      this.characterAnchor.scale.set(s, 1 + pop * 1.15, s);
      if (this._pulseTimer === 0) {
        this.characterAnchor.scale.set(1, 1, 1);
      }
    }

    // Subtle breathing glow & rotation on the pedestal rune ring
    if (this._pedestalParts) {
      var breathe = 0.5 + 0.5 * Math.sin(this._elapsed * 2.1);
      if (this._ringFlare > 0.001) {
        this._ringFlare *= Math.exp(-4.2 * dt);
      } else {
        this._ringFlare = 0;
      }
      this._pedestalParts.runeMesh.rotation.z = this._elapsed * 0.16;
      this._pedestalParts.runeMat.opacity = clamp(0.56 + breathe * 0.20 + this._ringFlare * 0.35, 0, 1);
      this._pedestalParts.glowRingMat.opacity = clamp(0.32 + breathe * 0.18 + this._ringFlare * 0.45, 0, 1);
    }

    this.renderer.render(this.scene, this.camera);
  };

  /**
   * Start the requestAnimationFrame render loop.
   */
  CharacterPreview3D.prototype.start = function () {
    if (this._disposed || this._running) return;
    this._running = true;
    this._lastTime = 0;
    this.resize();
    this._rafId = global.requestAnimationFrame(this._tickBound);
  };

  /**
   * Stop the requestAnimationFrame render loop so closed modals use 0 CPU/GPU.
   */
  CharacterPreview3D.prototype.stop = function () {
    if (!this._running) return;
    this._running = false;
    if (this._rafId) {
      global.cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    this._lastTime = 0;
  };

  /**
   * Cleanly stop loop, remove listeners, release owned GPU resources, and dispose renderer.
   */
  CharacterPreview3D.prototype.dispose = function () {
    if (this._disposed) return;
    this.stop();
    this._disposed = true;

    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDownBound);
    }
    global.removeEventListener('pointermove', this._onPointerMoveBound);
    global.removeEventListener('pointerup', this._onPointerUpBound);
    global.removeEventListener('pointercancel', this._onPointerUpBound);

    if (this._resizeObserver) {
      try {
        this._resizeObserver.disconnect();
      } catch (_) {
        // Ignore
      }
      this._resizeObserver = null;
    }

    this._clearCharacter();

    if (this._pedestalParts) {
      var disposables = this._pedestalParts.disposables || [];
      for (var i = 0; i < disposables.length; i++) {
        if (disposables[i] && typeof disposables[i].dispose === 'function') {
          disposables[i].dispose();
        }
      }
      if (this._pedestalParts.group && this._pedestalParts.group.parent) {
        this._pedestalParts.group.parent.remove(this._pedestalParts.group);
      }
      this._pedestalParts = null;
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.canvas = null;
  };

  global.CharacterPreview3D = CharacterPreview3D;
})(typeof window !== 'undefined' ? window : this);
