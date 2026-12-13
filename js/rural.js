/* ============================================================
   TRUCK CITY - rural.js  (Módulo de Sítios / Estradas de Terra)
   Contém dados, zonas, portais e lógica de construção dos segmentos
   rural_n (Norte) e rural_s (Sul). Reutiliza texturas de art.js/art2.js.
   ============================================================ */
(function () {
  'use strict';

  const TC = window.TC;
  const ART = TC.art;
  const ART2 = TC.art2;

  /* ================= DEFINIÇÕES DE DADOS (RURAL) ================= */

  // Segmentos Rurais (encaixam entre City e Anel)
  const RURAL_SEGMENTS = {
    rural_n: {
      id: 'rural_n', name: 'SÍTIO NORTE', sub: 'Estrada de terra · Gado e Insumos',
      ox: 0, oy: -2200, w: 2000, h: 1200, padX: 300, padY: 300,
      dead: 'Fim da estrada rural. Norte: Anel / Nova Cidade. Sul: Centro.',
    },
    rural_s: {
      id: 'rural_s', name: 'SÍTIO SUL', sub: 'Estrada de terra · Carcaças e Grãos',
      ox: 0, oy: 2000, w: 2000, h: 1000, padX: 300, padY: 300,
      dead: 'Fim da estrada rural. Sul: Anel / Distrito. Norte: Centro.',
    },
  };

  // Portais Rurais (Conexão City <-> Rural <-> Anel)
  // Coordenadas LOCAIS do segmento de origem (min/max na borda 'edge')
  const RURAL_PORTALS = [
    // City (N) -> Rural_N (S)  | City y=0, Rural_N y=1200 (h). Alinhado x=1000 (centro City)
    { seg: 'city', edge: 'N', min: 800, max: 1200, to: 'rural_n', arrive: { x: 1000, y: 1150, axis: 'x' }, spread: 150 },
    { seg: 'rural_n', edge: 'S', min: 800, max: 1200, to: 'city', arrive: { x: 1000, y: 50, axis: 'x' }, spread: 150 },

    // City (S) -> Rural_S (N)  | City y=2000, Rural_S y=0. Alinhado x=1000
    { seg: 'city', edge: 'S', min: 800, max: 1200, to: 'rural_s', arrive: { x: 1000, y: 50, axis: 'x' }, spread: 150 },
    { seg: 'rural_s', edge: 'N', min: 800, max: 1200, to: 'city', arrive: { x: 1000, y: 1950, axis: 'x' }, spread: 150 },

    // Rural_N (N) -> HW_N (S)
    { seg: 'rural_n', edge: 'N', min: 800, max: 1200, to: 'hw_n', arrive: { x: 3200, y: 1150, axis: 'x' }, spread: 150 },
    { seg: 'hw_n', edge: 'S', min: 3000, max: 3400, to: 'rural_n', arrive: { x: 1000, y: 50, axis: 'x' }, spread: 150 },

    // Rural_S (S) -> HW_S (N)
    { seg: 'rural_s', edge: 'S', min: 800, max: 1200, to: 'hw_s', arrive: { x: 3200, y: 50, axis: 'x' }, spread: 150 },
    { seg: 'hw_s', edge: 'N', min: 3000, max: 3400, to: 'rural_s', arrive: { x: 1000, y: 950, axis: 'x' }, spread: 150 },
  ];

  // Zonas Rurais (Cargas específicas)
  const RURAL_ZONES = {
    cattle:    { seg: 'rural_n', x: 300,  y: 300,  w: 300, h: 200, color: 0x8b4513, label: 'CURRAL DE BOI' },
    hay:       { seg: 'rural_n', x: 1400, y: 800,  w: 300, h: 200, color: 0xf5deb3, label: 'FIENO / INSUMOS' },
    carcass:   { seg: 'rural_s', x: 300,  y: 500,  w: 300, h: 200, color: 0x552211, label: 'CARCAÇAS / FRIGORÍFICO' },
    grain:     { seg: 'rural_s', x: 1400, y: 200,  w: 300, h: 200, color: 0xdaa520, label: 'GRÃOS / SILOS' },
  };
  const RURAL_ZONE_KEYS = Object.keys(RURAL_ZONES);

  /* ================= FUNÇÕES DE CONSTRUÇÃO (Recebem 'scene') ================= */

  function addSolid(list, x, y, w, h) {
    list.push({ x, y, w, h, cx: x + w/2, cy: y + h/2, r: Math.hypot(w,h)/2 });
  }

  function addSign(scene, x, y, text, bg) {
    return scene.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#fff', backgroundColor: bg || '#0b6b3a', padding: { x: 8, y: 5 } }).setOrigin(0.5).setDepth(6);
  }

  function makeZone(scene, key, ZONES, zoneGfx) {
    const z = ZONES[key];
    zoneGfx[key] = scene.add.graphics().setDepth(2);
    drawZone(scene, key, false, ZONES, zoneGfx);
    scene.add.text(z.x + z.w/2, z.y + z.h/2, z.label, { fontFamily: 'monospace', fontSize: '22px', fontStyle: 'bold', color: '#fff', stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(3);
  }

  function drawZone(scene, key, active, ZONES, zoneGfx) {
    const z = ZONES[key], g = zoneGfx[key];
    g.clear();
    g.fillStyle(z.color, active ? 0.75 : 0.32); g.fillRect(z.x, z.y, z.w, z.h);
    g.lineStyle(2, z.color, active ? 0.5 : 0.28);
    for (let d = 24; d < z.w + z.h; d += 24) g.lineBetween(z.x + Math.min(d, z.w), z.y + Math.max(0, d - z.w), z.x + Math.max(0, d - z.h), z.y + Math.min(d, z.h));
    g.lineStyle(4, z.color, 1); g.strokeRect(z.x, z.y, z.w, z.h);
  }

  // ---------- SÍTIO NORTE ----------
  function buildRuralNorth(scene) {
    const S = scene.SEGMENTS.rural_n;
    const sol = scene.solids.rural_n;
    const ox = S.ox, oy = S.oy;

    // Chão terra
    scene.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2*S.padX, S.h + 2*S.padY, 'tex-dirt').setOrigin(0).setDepth(0);

    // Estrada central de terra (200px largura, 2 faixas)
    const roadX = ox + 900;
    scene.add.tileSprite(roadX, oy, 200, S.h, 'tex-dirt').setOrigin(0).setDepth(1);
    const mg = scene.add.graphics().setDepth(2);
    mg.fillStyle(0x5d4e3b, 0.8); mg.fillRect(roadX + 40, oy, 4, S.h); mg.fillRect(roadX + 160, oy, 4, S.h);
    mg.fillStyle(0x7d6e5b, 0.5); for (let y = 0; y < S.h; y += 80) mg.fillRect(roadX + 100, oy + y, 4, 40);

    // Zonas
    makeZone(scene, 'cattle', scene.ZONES, scene.zoneGfx);
    makeZone(scene, 'hay', scene.ZONES, scene.zoneGfx);

    // Cercas perimetrais
    const fg = scene.add.graphics().setDepth(4);
    fg.lineStyle(4, 0x4a3728, 1); fg.strokeRect(ox + 20, oy + 20, S.w - 40, S.h - 40);

    // Vegetação esparsa
    for (let x = 50; x < S.w; x += 180) {
      const y = oy + 60 + (x * 7) % 80;
      scene.add.image(ox + x, y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
      addSolid(sol, ox + x - 17, y - 17, 34, 34);
    }
    addSign(scene, ox + 1000, oy + 100, 'SÍTIO NORTE · GADO/INSUMOS ▼ ANEL NORTE');
  }

  // ---------- SÍTIO SUL ----------
  function buildRuralSouth(scene) {
    const S = scene.SEGMENTS.rural_s;
    const sol = scene.solids.rural_s;
    const ox = S.ox, oy = S.oy; // oy = 2000

    scene.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2*S.padX, S.h + 2*S.padY, 'tex-dirt').setOrigin(0).setDepth(0);

    const roadX = ox + 900;
    scene.add.tileSprite(roadX, oy, 200, S.h, 'tex-dirt').setOrigin(0).setDepth(1);
    const mg = scene.add.graphics().setDepth(2);
    mg.fillStyle(0x5d4e3b, 0.8); mg.fillRect(roadX + 40, oy, 4, S.h); mg.fillRect(roadX + 160, oy, 4, S.h);
    mg.fillStyle(0x7d6e5b, 0.5); for (let y = 0; y < S.h; y += 80) mg.fillRect(roadX + 100, oy + y, 4, 40);

    makeZone(scene, 'carcass', scene.ZONES, scene.zoneGfx);
    makeZone(scene, 'grain', scene.ZONES, scene.zoneGfx);

    const fg = scene.add.graphics().setDepth(4);
    fg.lineStyle(4, 0x4a3728, 1); fg.strokeRect(ox + 20, oy + 20, S.w - 40, S.h - 40);

    for (let x = 50; x < S.w; x += 180) {
      const y = oy + 60 + (x * 7) % 80;
      scene.add.image(ox + x, y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
      addSolid(sol, ox + x - 17, y - 17, 34, 34);
    }
    addSign(scene, ox + 1000, oy + S.h - 100, 'SÍTIO SUL · CARCAÇAS/GRÃOS ▼ ANEL SUL');
  }

  /* ================= EXPORTAÇÃO ================= */
  TC.rural = {
    SEGMENTS: RURAL_SEGMENTS,
    PORTALS: RURAL_PORTALS,
    ZONES: RURAL_ZONES,
    ZONE_KEYS: RURAL_ZONE_KEYS,
    buildRuralNorth: buildRuralNorth,
    buildRuralSouth: buildRuralSouth,
  };
})();
