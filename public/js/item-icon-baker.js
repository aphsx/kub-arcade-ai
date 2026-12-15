/**
 * Bake inventory icons from 3D meshes (KayKit weapons + procedural fallbacks).
 * Caches data-URL PNGs keyed by templateId.
 */
(function (global) {
  'use strict';

  var SIZE = 128;
  var cache = Object.create(null);
  var renderer = null;
  var scene = null;
  var camera = null;
  var lightKey = null;
  var lightFill = null;
  var lightRim = null;
  var ready = false;

  function ensureRenderer(THREE) {
    if (ready && renderer) return true;
    if (!THREE) return false;

    var canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;

    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power'
    });
    renderer.setSize(SIZE, SIZE, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);
    if (THREE.sRGBEncoding) {
      renderer.outputEncoding = THREE.sRGBEncoding;
    }

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);

    lightKey = new THREE.DirectionalLight(0xfff0d8, 1.15);
    lightKey.position.set(2.4, 3.2, 2.8);
    scene.add(lightKey);

    lightFill = new THREE.DirectionalLight(0xa8c4ff, 0.45);
    lightFill.position.set(-2.2, 1.2, -1.4);
    scene.add(lightFill);

    lightRim = new THREE.AmbientLight(0xffe6c2, 0.55);
    scene.add(lightRim);

    ready = true;
    return true;
  }

  function disposeHierarchy(root) {
    if (!root) return;
    root.traverse(function (node) {
      if (node.geometry && typeof node.geometry.dispose === 'function') {
        node.geometry.dispose();
      }
      if (node.material) {
        var mats = Array.isArray(node.material) ? node.material : [node.material];
        for (var i = 0; i < mats.length; i++) {
          if (mats[i] && typeof mats[i].dispose === 'function') mats[i].dispose();
        }
      }
    });
  }

  function frameObject(THREE, root) {
    root.updateMatrixWorld(true);
    var box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) {
      camera.position.set(0, 0.6, 2.4);
      camera.lookAt(0, 0.4, 0);
      return;
    }
    var size = new THREE.Vector3();
    var center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    var maxDim = Math.max(size.x, size.y, size.z, 0.2);
    var dist = maxDim * 2.15;
    camera.position.set(center.x + dist * 0.55, center.y + dist * 0.35, center.z + dist * 0.95);
    camera.near = Math.max(0.02, dist / 40);
    camera.far = dist * 12;
    camera.updateProjectionMatrix();
    camera.lookAt(center);
  }

  function bakeMesh(THREE, root) {
    if (!ensureRenderer(THREE) || !root) return null;
    scene.add(root);
    frameObject(THREE, root);
    renderer.render(scene, camera);
    var url = null;
    try {
      url = renderer.domElement.toDataURL('image/png');
    } catch (err) {
      url = null;
    }
    scene.remove(root);
    disposeHierarchy(root);
    return url;
  }

  function bakeItem(item, cloneModelFn) {
    if (!item || !item.templateId) return null;
    if (cache[item.templateId]) return cache[item.templateId];

    var THREE = global.THREE;
    var CAT = global.VERDANT_CATALOG;
    if (!THREE || !CAT || typeof CAT.buildItemIconMesh !== 'function') return null;
    if (!ensureRenderer(THREE)) return null;

    var mesh = CAT.buildItemIconMesh(THREE, item, cloneModelFn);
    if (!mesh) return null;
    var url = bakeMesh(THREE, mesh);
    if (url) {
      cache[item.templateId] = url;
      if (CAT.ITEM_TEMPLATES[item.templateId]) {
        CAT.ITEM_TEMPLATES[item.templateId].iconUrl = url;
      }
    }
    return url;
  }

  function bakeAllTemplates(cloneModelFn) {
    var CAT = global.VERDANT_CATALOG;
    var THREE = global.THREE;
    if (!CAT || !THREE) return cache;
    ensureRenderer(THREE);
    var ids = Object.keys(CAT.ITEM_TEMPLATES || {});
    for (var i = 0; i < ids.length; i++) {
      var tpl = CAT.ITEM_TEMPLATES[ids[i]];
      if (!tpl) continue;
      bakeItem(tpl, cloneModelFn);
    }
    return cache;
  }

  function get(templateId) {
    if (!templateId) return null;
    if (cache[templateId]) return cache[templateId];
    var CAT = global.VERDANT_CATALOG;
    if (CAT && CAT.ITEM_TEMPLATES[templateId] && CAT.ITEM_TEMPLATES[templateId].iconUrl) {
      return CAT.ITEM_TEMPLATES[templateId].iconUrl;
    }
    return null;
  }

  function applyToItem(item) {
    if (!item) return item;
    var url = item.iconUrl || get(item.templateId);
    if (url) item.iconUrl = url;
    return item;
  }

  function applyToItemList(list) {
    if (!Array.isArray(list)) return;
    for (var i = 0; i < list.length; i++) applyToItem(list[i]);
  }

  global.ItemIconBaker = {
    bakeAllTemplates: bakeAllTemplates,
    bakeItem: bakeItem,
    get: get,
    applyToItem: applyToItem,
    applyToItemList: applyToItemList,
    cache: cache
  };
})(window);
