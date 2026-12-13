/* ============================================================
   TRUCK CITY - traffic.js  (Suporte a Faixas Verticais e Horizontais)
   - Vertical (hw_e, hw_w): lanes tem {x, dir} -> move no eixo Y.
   - Horizontal (hw_n, hw_s): lanes tem {y, dir} -> move no eixo X.
   ============================================================ */
(function () {
  'use strict';

  const TC = window.TC;

  const MAX_CARS = 12;

  const KINDS = [
    { id: 'car',   len: 56,  w: 30, speed: [115, 175] },
    { id: 'van',   len: 66,  w: 33, speed: [100, 150] },
    { id: 'truck', len: 118, w: 38, speed: [80, 120] },
  ];
  const COLORS = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#2ecc71', '#8e44ad', '#95a5a6', '#e67e22'];

  const approach = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

  function shade(hex, amount) {
    const c = Phaser.Display.Color.HexStringToColor(hex);
    return (amount >= 0 ? c.brighten(amount) : c.darken(-amount)).color;
  }

  function drawVehicle(g, kind, hex) {
    const L = kind.len, W = kind.w, x = 4, y = 4;
    const base = shade(hex, 0), dark = shade(hex, -35), light = shade(hex, 22);
    g.fillStyle(0x000000, 0.25); g.fillRoundedRect(x + 3, y + 4, L, W, 8);
    g.fillStyle(0x0b0b0b, 1);
    const wheels = kind.id === 'truck' ? [10, 32, L - 26] : [10, L - 24];
    wheels.forEach(wx => { g.fillRect(x + wx, y - 2, 14, 5); g.fillRect(x + wx, y + W - 3, 14, 5); });
    if (kind.id === 'truck') {
      g.fillStyle(0xdfe3e8, 1); g.fillRoundedRect(x, y, L - 42, W, 4); g.lineStyle(2, 0x9aa1ab, 1); g.strokeRoundedRect(x, y, L - 42, W, 4);
      g.fillStyle(0xc4cad1, 1); for (let i = 1; i < 4; i++) g.fillRect(x + i * (L - 42) / 4, y + 2, 2, W - 4);
      g.fillStyle(base, 1); g.fillRoundedRect(x + L - 40, y + 1, 40, W - 2, 6); g.lineStyle(2, dark, 1); g.strokeRoundedRect(x + L - 40, y + 1, 40, W - 2, 6);
      g.fillStyle(0x1b2a3a, 1); g.fillRect(x + L - 14, y + 5, 8, W - 10);
    } else {
      const van = kind.id === 'van';
      g.fillStyle(base, 1); g.fillRoundedRect(x, y, L, W, 8); g.lineStyle(2, dark, 1); g.strokeRoundedRect(x, y, L, W, 8);
      g.fillStyle(light, 1); g.fillRoundedRect(x + L * (van ? 0.1 : 0.26), y + 4, L * (van ? 0.5 : 0.34), W - 8, 4);
      g.fillStyle(0x1b2a3a, 1); g.fillRect(x + L * 0.62, y + 4, 9, W - 8); if (!van) g.fillRect(x + L * 0.16, y + 5, 6, W - 10);
    }
    g.fillStyle(0xfff3a0, 1); g.fillRect(x + L - 3, y + 4, 3, 6); g.fillRect(x + L - 3, y + W - 10, 3, 6);
    g.fillStyle(0xff3030, 1); g.fillRect(x, y + 3, 3, 6); g.fillRect(x, y + W - 9, 3, 6);
  }

  function ensureTextures(scene) {
    KINDS.forEach(k => COLORS.forEach((c, i) => {
      const key = 'veh-' + k.id + '-' + i;
      if (scene.textures.exists(key)) return;
      const g = scene.make.graphics({ x: 0, y: 0, add: false });
      drawVehicle(g, k, c);
      g.generateTexture(key, k.len + 8, k.w + 8);
      g.destroy();
    }));
  }

  TC.createTraffic = function (scene) {
    ensureTextures(scene);

    const active = [], pool = [], solids = [];
    let seg = null, timer = 0.5;

    function release(car) { car.img.setVisible(false); pool.push(car.img); }
    function clear() { active.forEach(release); active.length = 0; solids.length = 0; }

    function spawn(view) {
      if (!seg || !seg.traffic || seg.traffic.length === 0) return false;
      const lane = seg.traffic[Math.floor(Math.random() * seg.traffic.length)];
      const r = Math.random();
      const kind = KINDS[r < 0.6 ? 0 : r < 0.84 ? 1 : 2];

      const isHorizontal = lane.y !== undefined;
      const coordKey = isHorizontal ? 'y' : 'x';
      const fixedCoord = lane[coordKey];

      const moveDir = lane.dir;
      const moveAxis = isHorizontal ? 'x' : 'y';

      let startCoord;
      if (moveDir > 0) {
        startCoord = view[moveAxis] - 200 - Math.random() * 200;
      } else {
        startCoord = view[moveAxis] + view['width' + (moveAxis==='x'?'':'Height')] + 200;
      }

      if (isHorizontal) {
        if (startCoord < seg.ox + 60 || startCoord > seg.ox + seg.w - 60) return false;
      } else {
        if (startCoord < seg.oy + 60 || startCoord > seg.oy + seg.h - 60) return false;
      }

      for (let i = 0; i < active.length; i++) {
        const o = active[i];
        if (o.lane === lane && Math.abs(o[moveAxis] - startCoord) < 280) return false;
      }

      let wx, wy;
      if (isHorizontal) { wx = startCoord; wy = seg.oy + fixedCoord; }
      else { wx = seg.ox + fixedCoord; wy = startCoord; }

      const key = 'veh-' + kind.id + '-' + Math.floor(Math.random() * COLORS.length);
      let img = pool.pop();
      if (img) img.setTexture(key).setVisible(true);
      else img = scene.add.image(0, 0, key).setDepth(9);

      let rot;
      if (isHorizontal) rot = moveDir > 0 ? 0 : Math.PI;
      else rot = moveDir > 0 ? Math.PI / 2 : -Math.PI / 2;

      img.setPosition(wx, wy).setRotation(rot);

      const base = kind.speed[0] + Math.random() * (kind.speed[1] - kind.speed[0]);
      const car = {
        img, lane, dir: moveDir, kind,
        x: wx, y: wy,
        len: kind.len, w: kind.w,
        base, speed: base, stun: 0,
        moveAxis, fixedCoord, isHorizontal,
        solid: { x: wx - kind.w / 2, y: wy - kind.len / 2, w: kind.w, h: kind.len, cx: wx, cy: wy, r: Math.hypot(kind.w, kind.len) / 2, car: null }
      };
      car.solid.car = car;
      active.push(car);
      return true;
    }

    function update(dt, view, blockers, n) {
      if (!seg) return;
      timer -= dt;
      if (timer <= 0 && active.length < MAX_CARS) {
        timer = spawn(view) ? 0.7 + Math.random() * 1.1 : 0.25;
      }

      solids.length = 0;
      for (let i = active.length - 1; i >= 0; i--) {
        const c = active[i];
        const axis = c.moveAxis;
        const dir = c.dir;
        const pos = c[axis];

        let gap = 1e9, aheadSpeed = 0;
        for (let k = 0; k < active.length; k++) {
          const o = active[k];
          if (o === c || o.lane !== c.lane) continue;
          const d = (o[axis] - pos) * dir - (o.len + c.len) / 2;
          if (d > -4 && d < gap) { gap = d; aheadSpeed = o.speed; }
        }
        for (let k = 0; k < n; k++) {
          const b = blockers[k];
          const fixedAxis = axis === 'x' ? 'y' : 'x';
          if (Math.abs(b[fixedAxis] - c[fixedAxis]) > c.w / 2 + (b.hw || b.r) + 8) continue;
          const d = (b[axis] - pos) * dir - c.len / 2 - (b.r || 0);
          if (d > -4 && d < gap) { gap = d; aheadSpeed = 0; }
        }

        let target = c.base;
        if (gap < 170) target = Math.min(target, Math.max(0, aheadSpeed + (gap - 36) * 1.5));
        if (c.stun > 0) { c.stun -= dt; target = 0; }
        c.speed = approach(c.speed, target, (target < c.speed ? 300 : 80) * dt);
        c[axis] += dir * c.speed * dt;

        if (c.isHorizontal) { c.x = c[axis]; c.y = c.fixedCoord + seg.oy; }
        else { c.x = c.fixedCoord + seg.ox; c.y = c[axis]; }

        const margin = 1000;
        const viewMin = view[axis] - margin, viewMax = view[axis] + view['width' + (axis==='x'?'':'Height')] + margin;
        const segMin = seg[axis === 'x' ? 'ox' : 'oy'] + 60;
        const segMax = seg[axis === 'x' ? 'ox' : 'oy'] + seg[axis === 'x' ? 'w' : 'h'] - 60;

        if (c[axis] < viewMin || c[axis] > viewMax || c[axis] < segMin || c[axis] > segMax) {
          release(c); active.splice(i, 1); continue;
        }

        c.img.setPosition(c.x, c.y);
        const s = c.solid;
        s.x = c.x - c.w / 2; s.y = c.y - c.len / 2; s.cx = c.x; s.cy = c.y;
        solids.push(s);
      }
    }

    return {
      solids,
      setSegment: function (s) { clear(); seg = s && s.traffic ? s : null; timer = 0.3; },
      update,
      hit: function (car) { car.stun = 1.4; car.speed = 0; },
    };
  };
})();
