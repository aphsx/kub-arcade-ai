/**
 * Tetris Inventory & Character Paperdoll Module
 * Attaches window.TetrisInventory (classic browser script, no ES modules).
 */
(function (global) {
  'use strict';

  var GRID_COLS = 8;
  var GRID_ROWS = 6;
  var CELL_PX = 46;
  var TOTAL_CELLS = GRID_COLS * GRID_ROWS;

  var RARITY_ORDER = {
    mythic: 5,
    epic: 4,
    rare: 3,
    uncommon: 2,
    common: 1
  };

  var DEFAULT_RARITY_STYLE = {
    common:   { label: 'Common',     hex: '#a8a29e', border: 'border-[#78716c]/55', text: 'text-[#d6d3d1]', bg: 'bg-[#1a1714]' },
    uncommon: { label: 'Masterwork', hex: '#4ade80', border: 'border-[#4ade80]/55', text: 'text-[#86efac]', bg: 'bg-[#121e17]' },
    rare:     { label: 'Rare',       hex: '#38bdf8', border: 'border-[#38bdf8]/55', text: 'text-[#7dd3fc]', bg: 'bg-[#111b24]' },
    epic:     { label: 'Epic',       hex: '#c084fc', border: 'border-[#c084fc]/60', text: 'text-[#d8b4fe]', bg: 'bg-[#1c1424]' },
    mythic:   { label: 'Mythic',     hex: '#f59e0b', border: 'border-[#f59e0b]/70', text: 'text-[#fcd34d]', bg: 'bg-[#241a0f]' }
  };

  var SLOT_META = {
    head:      { id: 'head',      label: 'Head',      glyph: '👑' },
    cloak:     { id: 'cloak',     label: 'Cloak',     glyph: '🧣' },
    weapon:    { id: 'weapon',    label: 'Weapon',    glyph: '⚔️' },
    body:      { id: 'body',      label: 'Body',      glyph: '🛡️' },
    offhand:   { id: 'offhand',   label: 'Off-hand',  glyph: '🔮' },
    accessory: { id: 'accessory', label: 'Accessory', glyph: '💍' }
  };

  var LEFT_SLOTS = ['head', 'weapon', 'body'];
  var RIGHT_SLOTS = ['cloak', 'offhand', 'accessory'];

  var CLASS_LABELS = {
    ranger:   { name: 'Ranger',   color: '#4ade80' },
    knight:   { name: 'Knight',   color: '#60a5fa' },
    warrior:  { name: 'Warrior',  color: '#f87171' },
    paladin:  { name: 'Paladin',  color: '#fbbf24' },
    mage:     { name: 'Arcanist', color: '#c084fc' },
    rogue:    { name: 'Rogue',    color: '#fb923c' },
    assassin: { name: 'Assassin', color: '#f472b6' }
  };

  // =========================================================================
  // 1. TETRIS GRID ENGINE
  // =========================================================================

  function getDims(item, rotated) {
    if (!item) return { w: 1, h: 1 };
    var isRot = rotated === undefined ? Boolean(item.rotated) : Boolean(rotated);
    var baseW = Math.max(1, parseInt(item.w, 10) || 1);
    var baseH = Math.max(1, parseInt(item.h, 10) || 1);
    return isRot ? { w: baseH, h: baseW } : { w: baseW, h: baseH };
  }

  function canPlace(gridItems, item, gx, gy, rotated, ignoreUid) {
    if (!item) return false;
    var x = Math.floor(gx);
    var y = Math.floor(gy);
    var dims = getDims(item, rotated);

    if (x < 0 || y < 0 || x + dims.w > GRID_COLS || y + dims.h > GRID_ROWS) {
      return false;
    }

    var list = Array.isArray(gridItems) ? gridItems : [];
    for (var i = 0; i < list.length; i++) {
      var other = list[i];
      if (!other || other === item) continue;
      if (ignoreUid != null && other.uid === ignoreUid) continue;

      var od = getDims(other, other.rotated);
      var ox = other.gx;
      var oy = other.gy;

      var overlaps =
        x < ox + od.w &&
        x + dims.w > ox &&
        y < oy + od.h &&
        y + dims.h > oy;

      if (overlaps) return false;
    }
    return true;
  }

  function findFreeSpot(gridItems, item) {
    if (!item) return null;
    var baseW = Math.max(1, parseInt(item.w, 10) || 1);
    var baseH = Math.max(1, parseInt(item.h, 10) || 1);
    var rotations = baseW !== baseH ? [false, true] : [false];

    for (var r = 0; r < rotations.length; r++) {
      var rot = rotations[r];
      var dims = getDims(item, rot);
      for (var gy = 0; gy <= GRID_ROWS - dims.h; gy++) {
        for (var gx = 0; gx <= GRID_COLS - dims.w; gx++) {
          if (canPlace(gridItems, item, gx, gy, rot, item.uid)) {
            return { gx: gx, gy: gy, rotated: rot };
          }
        }
      }
    }
    return null;
  }

  function addItemToGrid(gridItems, item) {
    if (!Array.isArray(gridItems) || !item) {
      return { ok: false, reason: 'invalid' };
    }

    if (item.stackable) {
      var addQty = Math.max(1, parseInt(item.qty, 10) || 1);
      for (var i = 0; i < gridItems.length; i++) {
        var existing = gridItems[i];
        if (!existing || !existing.stackable) continue;
        if (existing.templateId != null && existing.templateId === item.templateId) {
          var maxStack = existing.maxStack || item.maxStack || 99;
          var curQty = Math.max(1, parseInt(existing.qty, 10) || 1);
          if (curQty < maxStack) {
            var room = maxStack - curQty;
            if (addQty <= room) {
              existing.qty = curQty + addQty;
              return { ok: true, stacked: true, item: existing };
            } else {
              existing.qty = maxStack;
              addQty -= room;
              item.qty = addQty;
            }
          }
        }
      }
    }

    var spot = findFreeSpot(gridItems, item);
    if (!spot) {
      return { ok: false, reason: 'full' };
    }

    item.gx = spot.gx;
    item.gy = spot.gy;
    item.rotated = spot.rotated;
    gridItems.push(item);
    return { ok: true, stacked: false, item: item };
  }

  function autoPackGrid(gridItems) {
    if (!Array.isArray(gridItems) || gridItems.length === 0) return true;

    var sorted = gridItems.slice().sort(function (a, b) {
      var areaA = (parseInt(a.w, 10) || 1) * (parseInt(a.h, 10) || 1);
      var areaB = (parseInt(b.w, 10) || 1) * (parseInt(b.h, 10) || 1);
      if (areaB !== areaA) return areaB - areaA;

      var rarA = RARITY_ORDER[a.rarity] || 1;
      var rarB = RARITY_ORDER[b.rarity] || 1;
      if (rarB !== rarA) return rarB - rarA;

      var maxSideA = Math.max(parseInt(a.w, 10) || 1, parseInt(a.h, 10) || 1);
      var maxSideB = Math.max(parseInt(b.w, 10) || 1, parseInt(b.h, 10) || 1);
      if (maxSideB !== maxSideA) return maxSideB - maxSideA;

      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    var placed = [];
    var assignments = [];

    for (var i = 0; i < sorted.length; i++) {
      var item = sorted[i];
      var probe = {
        uid: item.uid,
        w: parseInt(item.w, 10) || 1,
        h: parseInt(item.h, 10) || 1,
        rotated: false
      };
      var spot = findFreeSpot(placed, probe);
      if (!spot) {
        return false; // Rollback: do not mutate gridItems
      }
      probe.gx = spot.gx;
      probe.gy = spot.gy;
      probe.rotated = spot.rotated;
      placed.push(probe);
      assignments.push({ item: item, spot: spot });
    }

    for (var j = 0; j < assignments.length; j++) {
      assignments[j].item.gx = assignments[j].spot.gx;
      assignments[j].item.gy = assignments[j].spot.gy;
      assignments[j].item.rotated = assignments[j].spot.rotated;
    }
    return true;
  }

  function countUsedCells(gridItems) {
    if (!Array.isArray(gridItems)) return 0;
    var total = 0;
    for (var i = 0; i < gridItems.length; i++) {
      var it = gridItems[i];
      if (!it) continue;
      total += Math.max(1, parseInt(it.w, 10) || 1) * Math.max(1, parseInt(it.h, 10) || 1);
    }
    return total;
  }

  // =========================================================================
  // 2. HELPERS FOR UI RENDERING
  // =========================================================================

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getRarityStyle(rarityMap, rarity) {
    var map = rarityMap || DEFAULT_RARITY_STYLE;
    return map[rarity] || map.common || DEFAULT_RARITY_STYLE.common;
  }

  function getItemSlot(item) {
    if (!item) return null;
    var s = item.slot || item.equipSlot || null;
    if (s && SLOT_META[s]) return s;
    return null;
  }

  function isItemConsumable(item) {
    if (!item) return false;
    return Boolean(
      item.type === 'consumable' ||
      item.type === 'potion' ||
      item.usable ||
      item.heal > 0
    );
  }

  function extractItemStats(item) {
    if (!item) return { atk: 0, def: 0, maxHp: 0, crit: 0, spd: 0, multishot: 0, heal: 0 };
    var s = item.stats || {};
    var plus = Number(item.plus) || 0;
    var baseAtk = Number(item.baseAtk != null ? item.baseAtk : (item.atk != null ? item.atk : (s.atk || 0)));
    var atk = baseAtk + (baseAtk > 0 ? plus * 6 : 0);
    var baseDef = Number(item.baseDef != null ? item.baseDef : (item.def != null ? item.def : (s.def || 0)));
    var def = baseDef + (baseDef > 0 && baseAtk === 0 ? plus * 3 : 0);
    var maxHp = Number(item.maxHp != null ? item.maxHp : (item.hp != null ? item.hp : (s.maxHp || s.hp || 0)));
    var rawCrit = Number(item.baseCrit != null ? item.baseCrit : (item.crit != null ? item.crit : (s.crit || 0)));
    var critPct = rawCrit > 0 && rawCrit <= 1 ? Math.round(rawCrit * 100) : Math.round(rawCrit);
    var spd = Number(item.spd != null ? item.spd : (s.spd || 0));
    var multishot = Number(item.multishot || s.multishot || 0);
    var heal = Number(item.heal || s.heal || 0);
    return {
      atk: atk,
      def: def,
      maxHp: maxHp,
      crit: critPct,
      spd: spd,
      multishot: multishot,
      heal: heal
    };
  }

  function getItemIcon(item) {
    if (!item) return '📦';
    if (item.icon) return item.icon;
    var slot = getItemSlot(item);
    if (slot && SLOT_META[slot]) return SLOT_META[slot].glyph;
    if (isItemConsumable(item)) return '🧪';
    if (item.type === 'material') return '💎';
    return '🎒';
  }

  function resolveItemIconUrl(item) {
    if (!item) return null;
    if (item.iconUrl) return item.iconUrl;
    if (item.templateId && global.ItemIconBaker && typeof global.ItemIconBaker.get === 'function') {
      return global.ItemIconBaker.get(item.templateId);
    }
    var CAT = global.VERDANT_CATALOG;
    if (item.templateId && CAT && CAT.ITEM_TEMPLATES && CAT.ITEM_TEMPLATES[item.templateId]) {
      return CAT.ITEM_TEMPLATES[item.templateId].iconUrl || null;
    }
    return null;
  }

  function getItemIconHtml(item, imgClass, emojiClass) {
    var url = resolveItemIconUrl(item);
    var imgCls = imgClass || 'w-8 h-8 object-contain drop-shadow pointer-events-none';
    var emoCls = emojiClass || 'text-xl leading-none drop-shadow pointer-events-none';
    if (url) {
      return '<img src="' + escapeHtml(url) + '" alt="" draggable="false" class="' + imgCls + '" />';
    }
    return '<span class="' + emoCls + '">' + escapeHtml(getItemIcon(item)) + '</span>';
  }

  function hexToRgba(hex, alpha) {
    if (!hex || typeof hex !== 'string') return 'rgba(184,152,98,' + alpha + ')';
    var clean = hex.replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var num = parseInt(clean, 16);
    if (isNaN(num)) return 'rgba(184,152,98,' + alpha + ')';
    var r = (num >> 16) & 255;
    var g = (num >> 8) & 255;
    var b = num & 255;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  // =========================================================================
  // 3. INTERACTIVE RENDERER & POINTER DRAG-AND-DROP
  // =========================================================================

  var activeCleanup = null;
  var selectedRef = null; // { source: 'grid' | 'equip', uid?: string, slotId?: string }
  var pendingDiscardUid = null;

  function cleanupListeners() {
    if (typeof activeCleanup === 'function') {
      try {
        activeCleanup();
      } catch (e) {
        // ignore cleanup errors
      }
      activeCleanup = null;
    }
    var staleGhost = document.getElementById('tetris-inv-drag-ghost');
    if (staleGhost && staleGhost.parentNode) {
      staleGhost.parentNode.removeChild(staleGhost);
    }
  }

  function resolveSelectedItem(state) {
    var equipment = state.equipment || {};
    var gridItems = Array.isArray(state.gridItems) ? state.gridItems : [];

    if (selectedRef) {
      if (selectedRef.source === 'grid') {
        for (var i = 0; i < gridItems.length; i++) {
          if (gridItems[i] && gridItems[i].uid === selectedRef.uid) {
            return { source: 'grid', item: gridItems[i], slotId: null };
          }
        }
      } else if (selectedRef.source === 'equip' && selectedRef.slotId) {
        var eqItem = equipment[selectedRef.slotId];
        if (eqItem) {
          return { source: 'equip', item: eqItem, slotId: selectedRef.slotId };
        }
      }
    }

    // Fallback: weapon slot or first grid item
    if (equipment.weapon) {
      selectedRef = { source: 'equip', slotId: 'weapon' };
      return { source: 'equip', item: equipment.weapon, slotId: 'weapon' };
    }
    if (gridItems.length > 0) {
      selectedRef = { source: 'grid', uid: gridItems[0].uid };
      return { source: 'grid', item: gridItems[0], slotId: null };
    }
    selectedRef = null;
    return null;
  }

  function renderEquipSlotHtml(slotId, item, rarityMap, isSelected) {
    var meta = SLOT_META[slotId] || { label: slotId, glyph: '◆' };
    var st = item ? getRarityStyle(rarityMap, item.rarity) : null;
    var borderStyle = item
      ? 'border-color:' + hexToRgba(st.hex, 0.72) + '; box-shadow: inset 0 0 12px ' + hexToRgba(st.hex, 0.16) + ', 0 0 10px ' + hexToRgba(st.hex, 0.14) + ';'
      : '';
    var selectedRing = isSelected ? ' ring-2 ring-[#f2d69b] ring-offset-1 ring-offset-[#14110e]' : '';

    if (!item) {
      return (
        '<div data-equip-slot="' + slotId + '" ' +
          'class="inv-equip-slot rpg-slot relative w-full h-[80px] flex flex-col items-center justify-center p-1.5 select-none cursor-default transition-all' + selectedRing + '" ' +
          'title="' + escapeHtml(meta.label) + ' (Empty)">' +
          '<span class="text-lg opacity-25 grayscale pointer-events-none">' + meta.glyph + '</span>' +
          '<span class="font-display text-[9px] uppercase tracking-[0.12em] text-[#8a7f70] mt-1 pointer-events-none">' + escapeHtml(meta.label) + '</span>' +
        '</div>'
      );
    }

    var plusBadge = item.plus > 0
      ? '<span class="absolute top-1 right-1 font-mono-code text-[9px] font-bold px-1 rounded-sm bg-[#14110e]/90 border border-[#e7c986]/60 text-[#f5d78e] leading-tight pointer-events-none">+' + item.plus + '</span>'
      : '';

    return (
      '<div data-equip-slot="' + slotId + '" data-item-uid="' + escapeHtml(item.uid || '') + '" ' +
        'class="inv-equip-slot rpg-slot relative w-full h-[80px] flex flex-col items-center justify-center p-1.5 select-none cursor-grab active:cursor-grabbing transition-all' + selectedRing + '" ' +
        'style="' + borderStyle + ' background: linear-gradient(180deg, ' + hexToRgba(st.hex, 0.14) + ' 0%, rgba(16,13,10,0.96) 100%);" ' +
        'title="' + escapeHtml(item.name) + ' — Drag out or double-click to unequip">' +
        plusBadge +
        getItemIconHtml(item, 'w-9 h-9 object-contain drop-shadow pointer-events-none', 'text-xl leading-none drop-shadow pointer-events-none') +
        '<span class="w-full text-center truncate font-sans text-[10px] font-semibold mt-1 px-0.5 ' + st.text + ' pointer-events-none">' + escapeHtml(item.name) + '</span>' +
        '<span class="font-mono-code text-[8px] uppercase tracking-wider text-[#9e9384] leading-none mt-0.5 pointer-events-none">' + escapeHtml(meta.label) + '</span>' +
      '</div>'
    );
  }

  function renderGridTileHtml(item, rarityMap, isSelected) {
    var st = getRarityStyle(rarityMap, item.rarity);
    var dims = getDims(item, item.rotated);
    var leftPct = (item.gx / GRID_COLS) * 100;
    var topPct = (item.gy / GRID_ROWS) * 100;
    var widthPct = (dims.w / GRID_COLS) * 100;
    var heightPct = (dims.h / GRID_ROWS) * 100;

    var selectedCls = isSelected
      ? ' ring-2 ring-[#f3d48c] z-20'
      : ' z-10 hover:brightness-110';

    var plusBadge = item.plus > 0
      ? '<span class="absolute top-0.5 right-0.5 font-mono-code text-[8.5px] font-bold px-1 rounded-sm bg-[#120f0c]/90 border border-[#e7c986]/60 text-[#f5d78e] leading-tight pointer-events-none">+' + item.plus + '</span>'
      : '';

    var qtyBadge = item.stackable && (item.qty || 1) > 1
      ? '<span class="absolute bottom-0.5 right-0.5 font-mono-code text-[9px] font-bold px-1 rounded-sm bg-[#120f0c]/90 border border-[#b89862]/45 text-[#f3ead8] leading-tight pointer-events-none">&times;' + item.qty + '</span>'
      : '';

    var sizeTag = '<span class="absolute bottom-0.5 left-0.5 font-mono-code text-[8px] text-[#a89b86]/80 leading-none pointer-events-none">' + dims.w + '&times;' + dims.h + '</span>';

    var tradableDot = item.tradable
      ? '<span class="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[#52c997] shadow-[0_0_6px_#52c997] pointer-events-none" title="Tradable on KUB Market"></span>'
      : '';

    var showName = dims.w >= 2 || dims.h >= 2;
    var imgCls = (dims.w >= 2 && dims.h >= 2)
      ? 'w-10 h-10 object-contain drop-shadow pointer-events-none'
      : 'w-7 h-7 object-contain drop-shadow pointer-events-none';
    var emojiCls = (dims.w >= 2 && dims.h >= 2) ? 'text-2xl leading-none drop-shadow pointer-events-none' : 'text-lg leading-none drop-shadow pointer-events-none';

    return (
      '<div data-grid-uid="' + escapeHtml(item.uid) + '" ' +
        'class="inv-grid-item absolute p-[2px] select-none cursor-grab active:cursor-grabbing transition-[filter,opacity]" ' +
        'style="left:' + leftPct + '%; top:' + topPct + '%; width:' + widthPct + '%; height:' + heightPct + '%;">' +
        '<div class="relative w-full h-full rounded-[3px] border flex flex-col items-center justify-center overflow-hidden px-1' + selectedCls + '" ' +
          'style="border-color:' + hexToRgba(st.hex, 0.72) + '; background: linear-gradient(160deg, ' + hexToRgba(st.hex, 0.24) + ' 0%, rgba(17,14,11,0.95) 75%); box-shadow: inset 0 1px 0 ' + hexToRgba(st.hex, 0.28) + ', 0 2px 6px rgba(0,0,0,0.65);">' +
          tradableDot +
          plusBadge +
          getItemIconHtml(item, imgCls, emojiCls) +
          (showName
            ? '<span class="w-full text-center truncate text-[9.5px] font-semibold mt-0.5 leading-tight ' + st.text + ' pointer-events-none">' + escapeHtml(item.name) + '</span>'
            : '') +
          sizeTag +
          qtyBadge +
        '</div>' +
      '</div>'
    );
  }

  function renderStatDeltaHtml(label, val, delta, suffix) {
    var suf = suffix || '';
    var deltaHtml = '';
    if (delta > 0) {
      deltaHtml = ' <span class="text-[#4ade80]">(+' + delta + suf + ')</span>';
    } else if (delta < 0) {
      deltaHtml = ' <span class="text-[#f87171]">(' + delta + suf + ')</span>';
    }
    return (
      '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm bg-[#120f0c] border border-[#b89862]/25 font-mono-code text-[10px] text-[#e6dccb]">' +
        '<span class="text-[#9e9384]">' + escapeHtml(label) + '</span> ' +
        '<span class="font-bold text-[#f3ead8]">' + val + suf + '</span>' +
        deltaHtml +
      '</span>'
    );
  }

  function renderInspectorHtml(sel, state, rarityMap) {
    if (!sel || !sel.item) {
      return (
        '<div class="rpg-slot p-3 min-h-[112px] flex items-center justify-center text-center">' +
          '<p class="text-[11px] text-[#8a7f70]">Select an item in your Tetris Pack or Equipment slots to inspect stats, compare gear, or take action.</p>' +
        '</div>'
      );
    }

    var item = sel.item;
    var st = getRarityStyle(rarityMap, item.rarity);
    var slot = getItemSlot(item);
    var dims = getDims(item, item.rotated);
    var iStats = extractItemStats(item);

    // Compare against currently equipped item in the same slot (only when inspecting a grid item)
    var cmpStats = null;
    if (sel.source === 'grid' && slot && state.equipment && state.equipment[slot]) {
      cmpStats = extractItemStats(state.equipment[slot]);
    }

    var statPills = [];
    if (iStats.atk || (cmpStats && cmpStats.atk)) {
      statPills.push(renderStatDeltaHtml('ATK', iStats.atk, cmpStats ? iStats.atk - cmpStats.atk : 0));
    }
    if (iStats.def || (cmpStats && cmpStats.def)) {
      statPills.push(renderStatDeltaHtml('DEF', iStats.def, cmpStats ? iStats.def - cmpStats.def : 0));
    }
    if (iStats.maxHp || (cmpStats && cmpStats.maxHp)) {
      statPills.push(renderStatDeltaHtml('HP', iStats.maxHp, cmpStats ? iStats.maxHp - cmpStats.maxHp : 0));
    }
    if (iStats.crit || (cmpStats && cmpStats.crit)) {
      statPills.push(renderStatDeltaHtml('CRIT', iStats.crit, cmpStats ? iStats.crit - cmpStats.crit : 0, '%'));
    }
    if (iStats.spd || (cmpStats && cmpStats.spd)) {
      statPills.push(renderStatDeltaHtml('SPD', iStats.spd, cmpStats ? Number((iStats.spd - cmpStats.spd).toFixed(1)) : 0));
    }
    if (iStats.multishot > 1) {
      statPills.push(renderStatDeltaHtml('SHOTS', iStats.multishot, 0));
    }
    if (iStats.heal > 0) {
      statPills.push(renderStatDeltaHtml('HEAL', '+' + iStats.heal + ' HP', 0));
    }

    var slotLabel = slot ? SLOT_META[slot].label : (isItemConsumable(item) ? 'Consumable' : (item.type || 'Item'));
    var canRotate = sel.source === 'grid' && (parseInt(item.w, 10) || 1) !== (parseInt(item.h, 10) || 1);
    var isHighRarity = item.rarity === 'epic' || item.rarity === 'mythic';
    var isConfirmingDrop = pendingDiscardUid && pendingDiscardUid === item.uid;

    var actions = [];
    if (sel.source === 'grid' && slot) {
      actions.push('<button type="button" data-insp-action="equip" class="rpg-btn-brass px-2.5 py-1 text-[10.5px] font-bold">Equip</button>');
    }
    if (sel.source === 'equip') {
      actions.push('<button type="button" data-insp-action="unequip" class="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-semibold">Unequip</button>');
    }
    if (sel.source === 'grid' && isItemConsumable(item)) {
      actions.push('<button type="button" data-insp-action="use" class="rpg-btn-brass px-2.5 py-1 text-[10.5px] font-bold">Use</button>');
    }
    if (canRotate) {
      actions.push('<button type="button" data-insp-action="rotate" class="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-mono-code">Rotate [R]</button>');
    }
    if (sel.source === 'grid' && item.tradable) {
      actions.push('<button type="button" data-insp-action="sell" class="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-semibold text-[#7ee2b4] border-[#52c997]/45">Sell on Market</button>');
    }
    if (sel.source === 'grid') {
      if (isConfirmingDrop) {
        actions.push('<button type="button" data-insp-action="drop-confirm" class="px-2.5 py-1 text-[10.5px] font-bold rounded-[3px] bg-[#7f1d1d] border border-[#f87171] text-[#fee2e2] hover:bg-[#991b1b]">Confirm Discard?</button>');
      } else {
        actions.push('<button type="button" data-insp-action="drop" class="rpg-btn-iron px-2.5 py-1 text-[10.5px] text-[#e5989b] hover:border-[#f87171]/70">' + (isHighRarity ? 'Discard (!)' : 'Discard') + '</button>');
      }
    }

    var desc = item.desc || item.description || '';

    return (
      '<div class="rpg-slot p-3 space-y-2" style="border-left: 3px solid ' + st.hex + ';">' +
        '<div class="flex items-start justify-between gap-2">' +
          '<div class="flex items-center gap-2.5 min-w-0">' +
            '<div class="w-9 h-9 rounded-sm border flex items-center justify-center shrink-0 overflow-hidden" style="border-color:' + hexToRgba(st.hex, 0.6) + '; background:' + hexToRgba(st.hex, 0.14) + ';">' +
              getItemIconHtml(item, 'w-8 h-8 object-contain pointer-events-none', 'text-xl leading-none pointer-events-none') +
            '</div>' +
            '<div class="min-w-0">' +
              '<div class="flex items-center gap-1.5 flex-wrap">' +
                '<span class="text-xs font-bold truncate ' + st.text + '">' + escapeHtml(item.name) + (item.plus > 0 ? ' +' + item.plus : '') + '</span>' +
                '<span class="font-mono-code text-[9px] uppercase px-1.5 py-0.5 rounded-sm border" style="border-color:' + hexToRgba(st.hex, 0.5) + '; color:' + st.hex + ';">' + escapeHtml(st.label) + '</span>' +
                (sel.source === 'equip'
                  ? '<span class="font-mono-code text-[9px] uppercase px-1.5 py-0.5 rounded-sm bg-[#2a2216] border border-[#e7c986]/50 text-[#f3d48c]">Equipped</span>'
                  : '') +
              '</div>' +
              '<div class="font-mono-code text-[10px] text-[#9e9384] mt-0.5 flex items-center gap-2 flex-wrap">' +
                '<span>Slot: <strong class="text-[#d8ccb8]">' + escapeHtml(slotLabel) + '</strong></span>' +
                '<span>Size: <strong class="text-[#d8ccb8]">' + dims.w + '&times;' + dims.h + '</strong></span>' +
                (item.stackable ? '<span>Qty: <strong class="text-[#d8ccb8]">' + (item.qty || 1) + '/' + (item.maxStack || 99) + '</strong></span>' : '') +
                '<span class="' + (item.tradable ? 'text-[#7ee2b4]' : 'text-[#8a7f70]') + '">' + (item.tradable ? '⛓️ Tradable' : 'Soulbound') + '</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        (statPills.length > 0
          ? '<div class="flex flex-wrap gap-1.5">' + statPills.join('') + '</div>'
          : '') +
        (desc
          ? '<p class="text-[11px] text-[#b8ab98] leading-snug">' + escapeHtml(desc) + '</p>'
          : '') +
        '<div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#b89862]/15">' +
          actions.join('') +
        '</div>' +
      '</div>'
    );
  }

  function renderModal(containerEl, api) {
    if (!containerEl || !api || !api.state) return;

    // Always clean up prior window listeners before re-rendering
    cleanupListeners();

    var state = api.state;
    var rarityMap = api.rarityStyle || DEFAULT_RARITY_STYLE;
    var equipment = state.equipment || {};
    var gridItems = Array.isArray(state.gridItems) ? state.gridItems : [];
    var computed = typeof api.getStats === 'function'
      ? (api.getStats() || {})
      : { atk: 0, def: 0, maxHp: 100, crit: 0, spd: 1 };

    var sel = resolveSelectedItem(state);
    if (!sel || !sel.item || sel.item.uid !== pendingDiscardUid) {
      pendingDiscardUid = null;
    }

    var usedCells = countUsedCells(gridItems);
    var classInfo = CLASS_LABELS[String(state.classId || 'ranger').toLowerCase()] || {
      name: state.classId || 'Adventurer',
      color: '#e7c986'
    };

    var critDisplay = computed.crit <= 1
      ? Math.round((computed.crit || 0) * 100) + '%'
      : Math.round(computed.crit || 0) + '%';
    var spdDisplay = typeof computed.spd === 'number'
      ? (Number.isInteger(computed.spd) ? String(computed.spd) : computed.spd.toFixed(1))
      : '1.0';

    var leftSlotsHtml = LEFT_SLOTS.map(function (slotId) {
      var isSel = Boolean(sel && sel.source === 'equip' && sel.slotId === slotId);
      return renderEquipSlotHtml(slotId, equipment[slotId], rarityMap, isSel);
    }).join('');

    var rightSlotsHtml = RIGHT_SLOTS.map(function (slotId) {
      var isSel = Boolean(sel && sel.source === 'equip' && sel.slotId === slotId);
      return renderEquipSlotHtml(slotId, equipment[slotId], rarityMap, isSel);
    }).join('');

    var statBoxesHtml = ['str', 'agi', 'luk'].map(function (k) {
      var val = (state.stats && state.stats[k]) || 0;
      var btn = state.statPts > 0
        ? '<button type="button" data-inv-stat="' + k + '" class="inv-stat-btn mt-1 rpg-btn-brass px-2 py-0.5 text-[9px] font-bold">+1</button>'
        : '';
      return (
        '<div class="rpg-slot py-1.5 px-1 text-center">' +
          '<div class="font-mono-code text-[9px] uppercase text-[#9e9384]">' + k + '</div>' +
          '<div class="font-mono-code text-sm font-bold text-[#f3ead8] leading-tight">' + val + '</div>' +
          btn +
        '</div>'
      );
    }).join('');

    var bgCellsHtml = '';
    for (var c = 0; c < TOTAL_CELLS; c++) {
      bgCellsHtml += '<div class="border border-[#b89862]/15 bg-[#0e0c0a]/80 shadow-[inset_0_2px_4px_rgba(0,0,0,0.7)]"></div>';
    }

    var tilesHtml = gridItems.map(function (item) {
      var isSel = Boolean(sel && sel.source === 'grid' && sel.item && sel.item.uid === item.uid);
      return renderGridTileHtml(item, rarityMap, isSel);
    }).join('');

    var leftPaneHtml =
      '<div class="md:col-span-5 p-4 space-y-3.5 bg-[#161310] flex flex-col">' +
        // Hero Header
        '<div class="flex items-center justify-between gap-2 pb-2 border-b border-[#b89862]/20">' +
          '<div class="flex items-center gap-2 min-w-0">' +
            '<span class="font-display text-sm font-bold tracking-[0.12em] text-[#f2dfb8] uppercase truncate">' + escapeHtml(state.playerName || 'Hero') + '</span>' +
            '<span class="font-mono-code text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded-sm border shrink-0" style="border-color:' + hexToRgba(classInfo.color, 0.5) + '; color:' + classInfo.color + '; background:' + hexToRgba(classInfo.color, 0.1) + ';">' + escapeHtml(classInfo.name) + '</span>' +
          '</div>' +
          '<span class="font-mono-code text-xs font-bold text-[#e7c986] shrink-0">LV ' + (state.level || 1) + '</span>' +
        '</div>' +

        // 3-Column Paperdoll Stage
        '<div class="grid grid-cols-[74px_1fr_74px] gap-2 items-center">' +
          '<div class="flex flex-col gap-2">' + leftSlotsHtml + '</div>' +
          '<div class="rpg-slot relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#1a1510] via-[#120f0c] to-[#0b0907]" style="min-height:270px;">' +
            '<canvas id="inv-3d-canvas" width="220" height="270" class="w-full h-[270px] block cursor-grab active:cursor-grabbing"></canvas>' +
            '<div class="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-sm bg-[#100d0a]/80 border border-[#b89862]/25 font-mono-code text-[8.5px] text-[#a89b86] whitespace-nowrap pointer-events-none">Drag to Rotate 360&deg;</div>' +
          '</div>' +
          '<div class="flex flex-col gap-2">' + rightSlotsHtml + '</div>' +
        '</div>' +

        // Computed Combat Stats Strip
        '<div class="grid grid-cols-5 gap-1 text-center">' +
          '<div class="rpg-slot py-1.5 px-1"><div class="font-mono-code text-[8.5px] text-[#9e9384]">ATK</div><div class="font-mono-code text-xs font-bold text-[#f59e0b]">' + Math.round(computed.atk || 0) + '</div></div>' +
          '<div class="rpg-slot py-1.5 px-1"><div class="font-mono-code text-[8.5px] text-[#9e9384]">DEF</div><div class="font-mono-code text-xs font-bold text-[#60a5fa]">' + Math.round(computed.def || 0) + '</div></div>' +
          '<div class="rpg-slot py-1.5 px-1"><div class="font-mono-code text-[8.5px] text-[#9e9384]">HP</div><div class="font-mono-code text-xs font-bold text-[#f87171]">' + Math.round(computed.maxHp || 0) + '</div></div>' +
          '<div class="rpg-slot py-1.5 px-1"><div class="font-mono-code text-[8.5px] text-[#9e9384]">CRIT</div><div class="font-mono-code text-xs font-bold text-[#c084fc]">' + critDisplay + '</div></div>' +
          '<div class="rpg-slot py-1.5 px-1"><div class="font-mono-code text-[8.5px] text-[#9e9384]">SPD</div><div class="font-mono-code text-xs font-bold text-[#4ade80]">' + spdDisplay + '</div></div>' +
        '</div>' +

        // STR / AGI / LUK + Stat Points
        '<div class="space-y-1.5">' +
          '<div class="flex items-center justify-between">' +
            '<span class="font-display text-[10px] uppercase tracking-[0.14em] text-[#a89b86] font-bold">Attributes</span>' +
            (state.statPts > 0
              ? '<span class="font-mono-code text-[10px] font-bold text-[#f3d48c]">' + state.statPts + ' pts available</span>'
              : '<span class="font-mono-code text-[9.5px] text-[#7c7264]">' + Math.floor(state.gold || 0) + ' G · ' + Number(state.kub || 0).toFixed(1) + ' KUB</span>') +
          '</div>' +
          '<div class="grid grid-cols-3 gap-1.5">' + statBoxesHtml + '</div>' +
        '</div>' +
      '</div>';

    var gridMaxWidth = GRID_COLS * CELL_PX;
    var rightPaneHtml =
      '<div class="md:col-span-7 p-4 space-y-3 bg-[#13100d] flex flex-col">' +
        // Toolbar
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex items-center gap-2 flex-wrap">' +
            '<span class="font-display text-xs font-bold uppercase tracking-[0.12em] text-[#f2dfb8]">Tetris Pack</span>' +
            '<span class="font-mono-code text-[10px] px-1.5 py-0.5 rounded-sm bg-[#1d1813] border border-[#b89862]/30 text-[#d8ccb8]">' + usedCells + '/' + TOTAL_CELLS + ' cells</span>' +
            '<span class="font-mono-code text-[9.5px] px-1.5 py-0.5 rounded-sm bg-[#1c1711] border border-[#b89862]/25 text-[#cfa969]">[R] Rotate while dragging</span>' +
          '</div>' +
          '<div class="flex items-center gap-1.5">' +
            '<button type="button" id="inv-autopack-btn" class="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-semibold">Auto-Sort</button>' +
            '<button type="button" id="inv-open-mkt-btn" class="rpg-btn-iron px-2.5 py-1 text-[10.5px] font-semibold text-[#7ee2b4] border-[#52c997]/40">Market [B]</button>' +
          '</div>' +
        '</div>' +

        // 8x6 Tetris Grid Stage
        '<div class="flex justify-center">' +
          '<div id="tetris-grid-board" ' +
            'class="relative w-full select-none rounded-[3px] border border-[#b89862]/45 bg-[#0b0907] shadow-[inset_0_3px_12px_rgba(0,0,0,0.85)] overflow-hidden" ' +
            'style="max-width:' + gridMaxWidth + 'px; aspect-ratio:' + GRID_COLS + ' / ' + GRID_ROWS + '; touch-action:none;">' +
            '<div class="absolute inset-0 grid pointer-events-none" style="grid-template-columns:repeat(' + GRID_COLS + ',1fr); grid-template-rows:repeat(' + GRID_ROWS + ',1fr);">' +
              bgCellsHtml +
            '</div>' +
            '<div id="tetris-drop-highlight" class="hidden absolute pointer-events-none z-30 rounded-[3px] border-2 transition-[left,top,width,height] duration-75"></div>' +
            '<div id="tetris-items-layer" class="absolute inset-0">' +
              tilesHtml +
            '</div>' +
          '</div>' +
        '</div>' +

        // Inspector Panel
        '<div id="inv-inspector-panel">' +
          renderInspectorHtml(sel, state, rarityMap) +
        '</div>' +
      '</div>';

    containerEl.innerHTML = leftPaneHtml + rightPaneHtml;

    // Notify host to mount/update 3D character preview
    var canvasEl = containerEl.querySelector('#inv-3d-canvas');
    if (canvasEl && typeof api.onPreviewCanvasReady === 'function') {
      api.onPreviewCanvasReady(canvasEl);
    }

    // Bind stat allocation buttons
    var statBtns = containerEl.querySelectorAll('.inv-stat-btn');
    for (var sb = 0; sb < statBtns.length; sb++) {
      statBtns[sb].addEventListener('click', function (ev) {
        var key = ev.currentTarget.getAttribute('data-inv-stat');
        if (key && typeof api.onAllocateStat === 'function') {
          api.onAllocateStat(key);
        }
      });
    }

    // Bind Auto-Sort & Market buttons
    var autoPackBtn = containerEl.querySelector('#inv-autopack-btn');
    if (autoPackBtn) {
      autoPackBtn.addEventListener('click', function () {
        if (typeof api.onAutoPack === 'function') {
          api.onAutoPack();
        }
      });
    }

    var openMktBtn = containerEl.querySelector('#inv-open-mkt-btn');
    if (openMktBtn) {
      openMktBtn.addEventListener('click', function () {
        if (typeof api.onOpenMarket === 'function') {
          api.onOpenMarket();
        } else {
          var mktBtn = document.getElementById('open-mkt-btn');
          if (mktBtn) mktBtn.click();
        }
      });
    }

    // Bind Inspector quick actions
    bindInspectorActions(containerEl, api, state, sel);

    // Bind Pointer Drag-and-Drop + Click/DblClick selection
    activeCleanup = setupDragAndDrop(containerEl, api, state, rarityMap);
  }

  function bindInspectorActions(containerEl, api, state, sel) {
    var inspEl = containerEl.querySelector('#inv-inspector-panel');
    if (!inspEl || !sel || !sel.item) return;

    var item = sel.item;
    var btns = inspEl.querySelectorAll('[data-insp-action]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function (ev) {
        var action = ev.currentTarget.getAttribute('data-insp-action');
        if (action === 'equip') {
          var targetSlot = getItemSlot(item);
          if (targetSlot && typeof api.onEquipFromGrid === 'function') {
            selectedRef = { source: 'equip', slotId: targetSlot };
            api.onEquipFromGrid(item.uid, targetSlot);
          }
        } else if (action === 'unequip') {
          if (sel.slotId && typeof api.onUnequipToGrid === 'function') {
            selectedRef = { source: 'grid', uid: item.uid };
            api.onUnequipToGrid(sel.slotId);
          }
        } else if (action === 'use') {
          if (typeof api.onUseItem === 'function') {
            api.onUseItem(item.uid);
          }
        } else if (action === 'rotate') {
          var nextRot = !item.rotated;
          if (canPlace(state.gridItems, item, item.gx, item.gy, nextRot, item.uid)) {
            if (typeof api.onMoveGridItem === 'function') {
              api.onMoveGridItem(item.uid, item.gx, item.gy, nextRot);
            }
          } else {
            // Try nearby free spot with rotated orientation
            var dims = getDims(item, nextRot);
            var placed = false;
            for (var gy = 0; gy <= GRID_ROWS - dims.h && !placed; gy++) {
              for (var gx = 0; gx <= GRID_COLS - dims.w && !placed; gx++) {
                if (canPlace(state.gridItems, item, gx, gy, nextRot, item.uid)) {
                  placed = true;
                  if (typeof api.onMoveGridItem === 'function') {
                    api.onMoveGridItem(item.uid, gx, gy, nextRot);
                  }
                }
              }
            }
          }
        } else if (action === 'sell') {
          if (typeof api.onSellItem === 'function') {
            api.onSellItem(item.uid);
          }
        } else if (action === 'drop') {
          var isHighRarity = item.rarity === 'epic' || item.rarity === 'mythic';
          if (isHighRarity) {
            pendingDiscardUid = item.uid;
            renderModal(containerEl, api);
          } else if (typeof api.onDropItem === 'function') {
            selectedRef = null;
            api.onDropItem(item.uid);
          }
        } else if (action === 'drop-confirm') {
          pendingDiscardUid = null;
          if (typeof api.onDropItem === 'function') {
            selectedRef = null;
            api.onDropItem(item.uid);
          }
        }
      });
    }
  }

  function setupDragAndDrop(containerEl, api, state, rarityMap) {
    var boardEl = containerEl.querySelector('#tetris-grid-board');
    var highlightEl = containerEl.querySelector('#tetris-drop-highlight');
    var equipSlotEls = Array.prototype.slice.call(containerEl.querySelectorAll('.inv-equip-slot'));
    var equipment = state.equipment || {};
    var gridItems = Array.isArray(state.gridItems) ? state.gridItems : [];

    var drag = null;
    var DRAG_THRESHOLD = 4;

    function findGridItemByUid(uid) {
      for (var i = 0; i < gridItems.length; i++) {
        if (gridItems[i] && gridItems[i].uid === uid) return gridItems[i];
      }
      return null;
    }

    function createGhost(item, rotated, cellW, cellH) {
      var st = getRarityStyle(rarityMap, item.rarity);
      var dims = getDims(item, rotated);
      var ghost = document.createElement('div');
      ghost.id = 'tetris-inv-drag-ghost';
      ghost.style.position = 'fixed';
      ghost.style.pointerEvents = 'none';
      ghost.style.zIndex = '9999';
      ghost.style.width = Math.round(dims.w * cellW) + 'px';
      ghost.style.height = Math.round(dims.h * cellH) + 'px';
      ghost.style.borderRadius = '4px';
      ghost.style.border = '2px solid ' + st.hex;
      ghost.style.background = 'linear-gradient(160deg, ' + hexToRgba(st.hex, 0.38) + ' 0%, rgba(16,13,10,0.92) 100%)';
      ghost.style.boxShadow = '0 10px 28px rgba(0,0,0,0.75), 0 0 14px ' + hexToRgba(st.hex, 0.35);
      ghost.style.display = 'flex';
      ghost.style.flexDirection = 'column';
      ghost.style.alignItems = 'center';
      ghost.style.justifyContent = 'center';
      ghost.style.transform = 'translate(-50%, -50%) scale(1.03)';
      ghost.innerHTML =
        getItemIconHtml(item, 'w-8 h-8 object-contain', '') +
        '<span style="font-size:9px; font-family:monospace; color:#f3ead8; margin-top:2px;">' + dims.w + '&times;' + dims.h + '</span>';
      document.body.appendChild(ghost);
      return ghost;
    }

    function updateGhostDims() {
      if (!drag || !drag.ghost) return;
      var dims = getDims(drag.item, drag.rotated);
      drag.ghost.style.width = Math.round(dims.w * drag.cellW) + 'px';
      drag.ghost.style.height = Math.round(dims.h * drag.cellH) + 'px';
      var sizeSpan = drag.ghost.querySelectorAll('span')[1];
      if (sizeSpan) sizeSpan.innerHTML = dims.w + '&times;' + dims.h;
    }

    function clearSlotHighlights() {
      for (var i = 0; i < equipSlotEls.length; i++) {
        equipSlotEls[i].style.outline = '';
        equipSlotEls[i].style.outlineOffset = '';
      }
    }

    function highlightCompatibleSlots(item, hoveredSlotId) {
      var itemSlot = getItemSlot(item);
      for (var i = 0; i < equipSlotEls.length; i++) {
        var el = equipSlotEls[i];
        var sid = el.getAttribute('data-equip-slot');
        if (sid === hoveredSlotId) {
          if (itemSlot && itemSlot === sid) {
            el.style.outline = '2px solid #34d399';
            el.style.outlineOffset = '-1px';
          } else {
            el.style.outline = '2px solid #f87171';
            el.style.outlineOffset = '-1px';
          }
        } else if (itemSlot && itemSlot === sid) {
          el.style.outline = '2px dashed #e7c986';
          el.style.outlineOffset = '-1px';
        } else {
          el.style.outline = '';
          el.style.outlineOffset = '';
        }
      }
    }

    function getHoveredEquipSlot(clientX, clientY) {
      for (var i = 0; i < equipSlotEls.length; i++) {
        var rect = equipSlotEls[i].getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
          return equipSlotEls[i].getAttribute('data-equip-slot');
        }
      }
      return null;
    }

    function evaluateDropTarget(clientX, clientY) {
      if (!drag) return;
      drag.dropTarget = null;

      if (drag.ghost) {
        drag.ghost.style.left = clientX + 'px';
        drag.ghost.style.top = clientY + 'px';
      }

      // 1. Check Equipment Slots
      var hoveredSlot = getHoveredEquipSlot(clientX, clientY);
      highlightCompatibleSlots(drag.item, hoveredSlot);

      if (hoveredSlot) {
        if (highlightEl) highlightEl.classList.add('hidden');
        var compatible = getItemSlot(drag.item) === hoveredSlot;
        drag.dropTarget = {
          type: 'equip',
          slotId: hoveredSlot,
          valid: compatible
        };
        return;
      }

      // 2. Check Tetris Grid
      if (boardEl) {
        var rect = boardEl.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
          var cellW = rect.width / GRID_COLS;
          var cellH = rect.height / GRID_ROWS;
          var dims = getDims(drag.item, drag.rotated);
          var relX = (clientX - rect.left) / cellW;
          var relY = (clientY - rect.top) / cellH;

          var gx = Math.round(relX - dims.w / 2);
          var gy = Math.round(relY - dims.h / 2);
          gx = Math.max(0, Math.min(GRID_COLS - dims.w, gx));
          gy = Math.max(0, Math.min(GRID_ROWS - dims.h, gy));

          var ignoreUid = drag.source === 'grid' ? drag.item.uid : null;
          var valid = canPlace(gridItems, drag.item, gx, gy, drag.rotated, ignoreUid);

          if (highlightEl) {
            highlightEl.classList.remove('hidden');
            highlightEl.style.left = ((gx / GRID_COLS) * 100) + '%';
            highlightEl.style.top = ((gy / GRID_ROWS) * 100) + '%';
            highlightEl.style.width = ((dims.w / GRID_COLS) * 100) + '%';
            highlightEl.style.height = ((dims.h / GRID_ROWS) * 100) + '%';
            if (valid) {
              highlightEl.style.backgroundColor = 'rgba(16, 185, 129, 0.28)';
              highlightEl.style.borderColor = '#34d399';
            } else {
              highlightEl.style.backgroundColor = 'rgba(239, 68, 68, 0.30)';
              highlightEl.style.borderColor = '#f87171';
            }
          }

          drag.dropTarget = {
            type: 'grid',
            gx: gx,
            gy: gy,
            rotated: drag.rotated,
            valid: valid
          };
          return;
        }
      }

      if (highlightEl) highlightEl.classList.add('hidden');
    }

    function endDrag(cancel) {
      if (!drag) return;
      var current = drag;
      drag = null;

      if (current.sourceEl) {
        current.sourceEl.style.opacity = '';
      }
      if (current.ghost && current.ghost.parentNode) {
        current.ghost.parentNode.removeChild(current.ghost);
      }
      if (highlightEl) {
        highlightEl.classList.add('hidden');
      }
      clearSlotHighlights();

      if (cancel) return;

      // Simple click (did not cross drag threshold) -> select item
      if (!current.active) {
        if (current.source === 'grid') {
          selectedRef = { source: 'grid', uid: current.item.uid };
        } else if (current.source === 'equip') {
          selectedRef = { source: 'equip', slotId: current.sourceSlot };
        }
        pendingDiscardUid = null;
        renderModal(containerEl, api);
        return;
      }

      // Drop handling
      var target = current.dropTarget;
      if (!target || !target.valid) return;

      if (target.type === 'equip') {
        if (current.source === 'grid' && typeof api.onEquipFromGrid === 'function') {
          selectedRef = { source: 'equip', slotId: target.slotId };
          api.onEquipFromGrid(current.item.uid, target.slotId);
        }
      } else if (target.type === 'grid') {
        if (current.source === 'grid' && typeof api.onMoveGridItem === 'function') {
          selectedRef = { source: 'grid', uid: current.item.uid };
          api.onMoveGridItem(current.item.uid, target.gx, target.gy, target.rotated);
        } else if (current.source === 'equip' && typeof api.onUnequipToGrid === 'function') {
          selectedRef = { source: 'grid', uid: current.item.uid };
          api.onUnequipToGrid(current.sourceSlot, target.gx, target.gy, target.rotated);
        }
      }
    }

    function onPointerDownGridItem(ev) {
      if (ev.button !== 0) return;
      var el = ev.currentTarget;
      var uid = el.getAttribute('data-grid-uid');
      var item = findGridItemByUid(uid);
      if (!item) return;

      ev.preventDefault();
      var boardRect = boardEl ? boardEl.getBoundingClientRect() : { width: GRID_COLS * CELL_PX, height: GRID_ROWS * CELL_PX };
      drag = {
        source: 'grid',
        sourceSlot: null,
        sourceEl: el,
        item: item,
        rotated: Boolean(item.rotated),
        startX: ev.clientX,
        startY: ev.clientY,
        lastX: ev.clientX,
        lastY: ev.clientY,
        cellW: boardRect.width / GRID_COLS,
        cellH: boardRect.height / GRID_ROWS,
        active: false,
        ghost: null,
        dropTarget: null
      };
    }

    function onPointerDownEquipSlot(ev) {
      if (ev.button !== 0) return;
      var el = ev.currentTarget;
      var slotId = el.getAttribute('data-equip-slot');
      var item = equipment[slotId];
      if (!item) return;

      ev.preventDefault();
      var boardRect = boardEl ? boardEl.getBoundingClientRect() : { width: GRID_COLS * CELL_PX, height: GRID_ROWS * CELL_PX };
      drag = {
        source: 'equip',
        sourceSlot: slotId,
        sourceEl: el,
        item: item,
        rotated: Boolean(item.rotated),
        startX: ev.clientX,
        startY: ev.clientY,
        lastX: ev.clientX,
        lastY: ev.clientY,
        cellW: boardRect.width / GRID_COLS,
        cellH: boardRect.height / GRID_ROWS,
        active: false,
        ghost: null,
        dropTarget: null
      };
    }

    function onDblClickGridItem(ev) {
      var uid = ev.currentTarget.getAttribute('data-grid-uid');
      var item = findGridItemByUid(uid);
      if (!item) return;
      var slot = getItemSlot(item);
      if (slot && typeof api.onEquipFromGrid === 'function') {
        selectedRef = { source: 'equip', slotId: slot };
        api.onEquipFromGrid(item.uid, slot);
      } else if (isItemConsumable(item) && typeof api.onUseItem === 'function') {
        api.onUseItem(item.uid);
      }
    }

    function onDblClickEquipSlot(ev) {
      var slotId = ev.currentTarget.getAttribute('data-equip-slot');
      var item = equipment[slotId];
      if (!item) return;
      if (typeof api.onUnequipToGrid === 'function') {
        selectedRef = { source: 'grid', uid: item.uid };
        api.onUnequipToGrid(slotId);
      }
    }

    function onWindowPointerMove(ev) {
      if (!drag) return;
      drag.lastX = ev.clientX;
      drag.lastY = ev.clientY;

      if (!drag.active) {
        var dx = ev.clientX - drag.startX;
        var dy = ev.clientY - drag.startY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;

        drag.active = true;
        if (drag.sourceEl) drag.sourceEl.style.opacity = '0.32';
        drag.ghost = createGhost(drag.item, drag.rotated, drag.cellW, drag.cellH);
      }

      evaluateDropTarget(ev.clientX, ev.clientY);
    }

    function onWindowPointerUp(ev) {
      if (!drag) return;
      if (drag.active) {
        evaluateDropTarget(ev.clientX, ev.clientY);
      }
      endDrag(false);
    }

    function onWindowPointerCancel() {
      if (!drag) return;
      endDrag(true);
    }

    function toggleDragRotation() {
      if (!drag || !drag.active) return;
      var baseW = parseInt(drag.item.w, 10) || 1;
      var baseH = parseInt(drag.item.h, 10) || 1;
      if (baseW === baseH) return;
      drag.rotated = !drag.rotated;
      updateGhostDims();
      evaluateDropTarget(drag.lastX, drag.lastY);
    }

    function onWindowKeyDown(ev) {
      if (!drag || !drag.active) return;
      var key = (ev.key || '').toLowerCase();
      if (key === 'r') {
        ev.preventDefault();
        ev.stopPropagation();
        toggleDragRotation();
      } else if (key === 'escape') {
        ev.preventDefault();
        ev.stopPropagation();
        endDrag(true);
      }
    }

    function onWindowContextMenu(ev) {
      if (!drag || !drag.active) return;
      ev.preventDefault();
      toggleDragRotation();
    }

    // Attach element listeners
    var gridEls = containerEl.querySelectorAll('.inv-grid-item');
    for (var g = 0; g < gridEls.length; g++) {
      gridEls[g].addEventListener('pointerdown', onPointerDownGridItem);
      gridEls[g].addEventListener('dblclick', onDblClickGridItem);
    }

    for (var s = 0; s < equipSlotEls.length; s++) {
      equipSlotEls[s].addEventListener('pointerdown', onPointerDownEquipSlot);
      equipSlotEls[s].addEventListener('dblclick', onDblClickEquipSlot);
    }

    // Attach window listeners
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerCancel);
    window.addEventListener('keydown', onWindowKeyDown, true);
    window.addEventListener('contextmenu', onWindowContextMenu);

    return function cleanup() {
      endDrag(true);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerCancel);
      window.removeEventListener('keydown', onWindowKeyDown, true);
      window.removeEventListener('contextmenu', onWindowContextMenu);
    };
  }

  // =========================================================================
  // 4. PUBLIC API EXPORT
  // =========================================================================

  global.TetrisInventory = {
    GRID_COLS: GRID_COLS,
    GRID_ROWS: GRID_ROWS,
    CELL_PX: CELL_PX,
    getDims: getDims,
    canPlace: canPlace,
    findFreeSpot: findFreeSpot,
    addItemToGrid: addItemToGrid,
    autoPackGrid: autoPackGrid,
    countUsedCells: countUsedCells,
    renderModal: renderModal,
    destroy: cleanupListeners,
    getItemIconHtml: getItemIconHtml,
    resolveItemIconUrl: resolveItemIconUrl
  };
})(window);
