/* ============================================================
   TRUCK CITY - Texturas procedurais (Fase 4A)
   Define TC.art.createTextures(scene) e TC.art.mulberry32(seed).
   Preserva tudo que já existir em TC.art (TC.cfg, drawGround,
   drawOfficeTexture, etc.) e expõe também window.ART.
   Gera todas as 18 chaves exigidas pelo game.js com Phaser Graphics.
   ============================================================ */
(function () {
  'use strict';

  const TC = (window.TC = window.TC || {});

  /* ---------- Gerador pseudoaleatório (mulberry32) ---------- */

  // Determinístico: a mesma semente sempre gera a mesma sequência.
  // Usado pelo game.js (ART.mulberry32) e pelas texturas abaixo.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---------- Utilidades de desenho ---------- */

  function rect(g, color, x, y, w, h, alpha) {
    g.fillStyle(color, alpha === undefined ? 1 : alpha);
    g.fillRect(x, y, w, h);
  }

  // Executa fn(px, py) na posição e nas cópias "enroladas" (±w, ±h),
  // para que o desenho feche nas bordas e a textura seja ladrilhável.
  function wrapDraw(w, h, x, y, r, fn) {
    for (let dx = -w; dx <= w; dx += w) {
      for (let dy = -h; dy <= h; dy += h) {
        const px = x + dx;
        const py = y + dy;
        if (px + r < 0 || px - r > w || py + r < 0 || py - r > h) continue;
        fn(px, py);
      }
    }
  }

  // Pontinhos de granulação (ruído) ladrilháveis
  function speckle(g, w, h, rnd, count, colors, sizeMin, sizeMax, alpha) {
    for (let i = 0; i < count; i++) {
      const x = Math.floor(rnd() * w);
      const y = Math.floor(rnd() * h);
      const s = sizeMin + Math.floor(rnd() * (sizeMax - sizeMin + 1));
      const c = colors[Math.floor(rnd() * colors.length)];
      wrapDraw(w, h, x, y, s, (px, py) => rect(g, c, px, py, s, s, alpha));
    }
  }

  // Manchas elípticas suaves ladrilháveis
  function blotches(g, w, h, rnd, count, colors, rMin, rMax, alpha) {
    for (let i = 0; i < count; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const rx = rMin + rnd() * (rMax - rMin);
      const ry = rx * (0.6 + rnd() * 0.5);
      const c = colors[Math.floor(rnd() * colors.length)];
      wrapDraw(w, h, x, y, rx, (px, py) => {
        g.fillStyle(c, alpha);
        g.fillEllipse(px, py, rx * 2, ry * 2);
      });
    }
  }

  // Cria a textura só se ainda não existir (idempotente).
  // O Graphics é temporário: desenha, gera a textura e destrói.
  function makeTexture(scene, key, w, h, drawFn) {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });
    drawFn(g, w, h);
    g.generateTexture(key, w, h);
    g.destroy();
  }

  // Unidade de ar-condicionado vista de cima
  function acUnit(g, x, y, w, h) {
    rect(g, 0x000000, x + 3, y + 4, w, h, 0.28);
    rect(g, 0xb9c2cb, x, y, w, h);
    g.lineStyle(2, 0x6b7480, 1);
    g.strokeRect(x, y, w, h);
    const r = Math.min(w, h) / 2 - 5;
    g.fillStyle(0x38414b, 1);
    g.fillCircle(x + w / 2, y + h / 2, r);
    g.lineStyle(2, 0x8a96a3, 1);
    g.lineBetween(x + w / 2 - r, y + h / 2, x + w / 2 + r, y + h / 2);
    g.lineBetween(x + w / 2, y + h / 2 - r, x + w / 2, y + h / 2 + r);
  }

  // Claraboia
  function skylight(g, x, y, w, h) {
    rect(g, 0x000000, x + 3, y + 3, w, h, 0.25);
    rect(g, 0x5c6672, x - 3, y - 3, w + 6, h + 6);
    rect(g, 0x9fd3ea, x, y, w, h);
    rect(g, 0xffffff, x + 3, y + 3, w * 0.4, h - 6, 0.35);
    g.lineStyle(2, 0x5c6672, 1);
    g.lineBetween(x + w / 2, y, x + w / 2, y + h);
  }

  /* ---------- Texturas de piso (ladrilháveis) ---------- */

  function drawGrass(g, w, h) {
    const rnd = mulberry32(11);
    rect(g, 0x4f8f3f, 0, 0, w, h);
    blotches(g, w, h, rnd, 16, [0x4a8638, 0x58963f, 0x468234, 0x5a9a43], 14, 30, 0.5);
    for (let i = 0; i < 170; i++) {
      const x = Math.floor(rnd() * w);
      const y = Math.floor(rnd() * h);
      const c = rnd() < 0.5 ? 0x3a7330 : 0x6aa94c;
      wrapDraw(w, h, x, y, 4, (px, py) => {
        g.lineStyle(1, c, 0.9);
        g.lineBetween(px, py, px + (rnd() < 0.5 ? -1 : 1), py - 3);
      });
    }
    speckle(g, w, h, rnd, 7, [0xe6e08a, 0xf2f2e6], 1, 2, 0.9);
  }

  function drawSidewalk(g, w, h) {
    const rnd = mulberry32(22);
    rect(g, 0xc9c9c4, 0, 0, w, h);
    // lajes de 64x64 com leve variação de tom
    const tones = [0xc9c9c4, 0xc2c2bd, 0xd0d0cb, 0xc6c6c1];
    for (let ty = 0; ty < h; ty += 64) {
      for (let tx = 0; tx < w; tx += 64) {
        rect(g, tones[Math.floor(rnd() * tones.length)], tx, ty, 64, 64);
      }
    }
    speckle(g, w, h, rnd, 140, [0xb4b4af, 0xdcdcd7], 1, 2, 0.5);
    // juntas discretas (periódicas, então fecham ao repetir)
    for (let i = 0; i < w; i += 64) rect(g, 0x9d9d98, i, 0, 2, h, 0.7);
    for (let j = 0; j < h; j += 64) rect(g, 0x9d9d98, 0, j, w, 2, 0.7);
  }

  function drawAsphalt(g, w, h) {
    const rnd = mulberry32(33);
    rect(g, 0x3a3d42, 0, 0, w, h);
    blotches(g, w, h, rnd, 12, [0x34373c, 0x41444a], 16, 36, 0.4);
    speckle(g, w, h, rnd, 700, [0x2b2d31, 0x4a4d53, 0x55585e, 0x33363a], 1, 2, 0.7);
    // pequenas rachaduras
    for (let i = 0; i < 4; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      wrapDraw(w, h, x, y, 14, (px, py) => {
        g.lineStyle(1, 0x25272b, 0.8);
        g.lineBetween(px, py, px + 8, py + 4);
        g.lineBetween(px + 8, py + 4, px + 14, py + 3);
      });
    }
  }

  function drawShoulder(g, w, h) {
    const rnd = mulberry32(44);
    rect(g, 0x6d7073, 0, 0, w, h);
    blotches(g, w, h, rnd, 8, [0x777a7c, 0x636669, 0x7f7c74], 10, 20, 0.45);
    speckle(g, w, h, rnd, 220, [0x57595c, 0x8a8c8d, 0x8d8a80], 1, 2, 0.6);
  }

  function drawMedian(g, w, h) {
    const rnd = mulberry32(55);
    // gramado central
    rect(g, 0x4f8f3d, 0, 0, w, h);
    speckle(g, w, h, rnd, 50, [0x3f7a31, 0x68a64a], 1, 2, 0.8);
    // arbustos pequenos (enrolados na vertical)
    [[14, 20], [14, 52], [14, 84], [14, 116]].forEach((p, i) => {
      wrapDraw(w, h, p[0], p[1], 7, (px, py) => {
        g.fillStyle(i % 2 ? 0x2f6b2f : 0x3a7f35, 1);
        g.fillCircle(px, py, 5 + (i % 2));
        g.fillStyle(0x5aa84a, 0.8);
        g.fillCircle(px - 1.5, py - 1.5, 2.5);
      });
    });
    // meio-fio nas duas bordas
    rect(g, 0xbdbdb5, 0, 0, 4, h);
    rect(g, 0x8c8c85, 4, 0, 1, h);
    rect(g, 0xbdbdb5, w - 4, 0, 4, h);
    rect(g, 0x8c8c85, w - 5, 0, 1, h);
    // juntas do meio-fio a cada 32 px (128 é múltiplo)
    for (let y = 0; y < h; y += 32) {
      rect(g, 0x8c8c85, 0, y, 4, 1);
      rect(g, 0x8c8c85, w - 4, y, 4, 1);
    }
  }

  function drawGuardrail(g, w, h) {
    // fundo transparente; só a defensa
    rect(g, 0x6c747a, 0, 0, w, h);               // bordas escuras
    rect(g, 0x9aa2a8, 1, 0, w - 2, h);           // corpo da lâmina
    rect(g, 0xd5dbe0, 4, 0, 4, h);               // nervura brilhante central
    rect(g, 0xb3bac0, 2, 0, 2, h);
    // postes (a cada 32 px; 64 é múltiplo, então fecha na vertical)
    for (let y = 14; y < h; y += 32) {
      rect(g, 0x000000, 1, y + 2, w - 2, 4, 0.3);
      rect(g, 0x4b5156, 0, y, w, 4);
      rect(g, 0xd8dde1, 5, y + 1, 2, 2);         // parafuso
    }
  }

  function drawConcrete(g, w, h) {
    const rnd = mulberry32(66);
    rect(g, 0x9fa1a0, 0, 0, w, h);
    blotches(g, w, h, rnd, 14, [0x95979a, 0xa8aaa9, 0x9b9a95], 14, 34, 0.4);
    speckle(g, w, h, rnd, 320, [0x8b8d8d, 0xb2b4b3, 0x7f8182], 1, 2, 0.5);
    // placas deslocadas (tipo "tijolinho") com juntas periódicas
    rect(g, 0x7d7f80, 0, 0, w, 2, 0.8);           // junta horizontal em y = 0
    rect(g, 0x7d7f80, 0, 64, w, 2, 0.8);          // junta horizontal em y = 64
    rect(g, 0x7d7f80, 0, 0, 2, 64, 0.8);          // junta vertical (linha de cima) em x = 0
    rect(g, 0x7d7f80, 64, 64, 2, 64, 0.8);        // junta vertical (linha de baixo) em x = 64
    // mancha de óleo leve
    wrapDraw(w, h, 90, 40, 14, (px, py) => {
      g.fillStyle(0x4a4c4e, 0.18);
      g.fillEllipse(px, py, 26, 16);
    });
  }

  function drawDirt(g, w, h) {
    const rnd = mulberry32(77);
    rect(g, 0x8a6a46, 0, 0, w, h);
    blotches(g, w, h, rnd, 18, [0x7d5f3e, 0x987752, 0x6f5336, 0x8f7048], 14, 34, 0.5);
    speckle(g, w, h, rnd, 520, [0x6a4f33, 0xa5855d, 0x5a432b, 0x9c7c55], 1, 2, 0.7);
    // pedrinhas
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      wrapDraw(w, h, x, y, 4, (px, py) => {
        g.fillStyle(0x000000, 0.2);
        g.fillCircle(px + 1, py + 1, 2.5);
        g.fillStyle(rnd() < 0.5 ? 0xb9ab94 : 0x9a8b78, 1);
        g.fillCircle(px, py, 2.5);
      });
    }
    // marcas leves de pneu (periódicas)
    rect(g, 0x5f4630, 0, 30, w, 3, 0.18);
    rect(g, 0x5f4630, 0, 44, w, 3, 0.18);
  }

  /* ---------- Marco quilométrico ---------- */

  function drawMarker(g, w, h) {
    g.fillStyle(0x000000, 0.25);
    g.fillRoundedRect(3, 4, w - 3, h - 3, 4);
    g.fillStyle(0x222222, 1);
    g.fillRoundedRect(0, 0, w - 2, h - 2, 4);
    g.fillStyle(0xf4f4ee, 1);
    g.fillRoundedRect(2, 2, w - 6, h - 6, 3);
    rect(g, 0xc0392b, 2, 2, w - 6, 4);            // faixa vermelha no topo
    rect(g, 0x222222, 2, h - 8, w - 6, 2);        // faixa escura na base
    // centro (onde o game.js escreve o km) permanece limpo
  }

  /* ---------- Prédios (vista de cima) ---------- */

  function drawOffice(g, w, h) {
    rect(g, 0x000000, 4, 5, w - 4, h - 4, 0.25);
    rect(g, 0x2c3440, 0, 0, w - 2, h - 2);                    // contorno
    rect(g, 0xc9d0d8, 2, 2, w - 6, h - 6);                    // platibanda
    rect(g, 0x8b96a3, 10, 10, w - 22, h - 22);                // telhado
    for (let x = 34; x < w - 12; x += 24) rect(g, 0x7a8592, x, 10, 2, h - 22);
    // faixa limpa para o letreiro TRANSPORTADORA (y ≈ 42)
    rect(g, 0x8b96a3, 30, 24, w - 62, 44);
    // claraboias e equipamentos (abaixo da faixa)
    skylight(g, 30, 84, 50, 30);
    skylight(g, 160, 84, 50, 30);
    acUnit(g, 100, 80, 40, 30);
    acUnit(g, 26, 122, 36, 24);
    acUnit(g, 176, 122, 36, 24);
    g.lineStyle(4, 0x6b7480, 1);
    g.lineBetween(62, 134, 90, 134);
    g.lineBetween(176, 134, 150, 134);
    // marquise da entrada (parte de baixo, centralizada na porta)
    for (let i = 0; i < 10; i++) rect(g, i % 2 ? 0xffffff : 0x2b6cb0, 84 + i * 7, 140, 7, 14);
    g.lineStyle(2, 0x1b365d, 1);
    g.strokeRect(84, 140, 70, 14);
  }

  function drawBuilding(g, w, h) {
    rect(g, 0x000000, 4, 5, w - 4, h - 4, 0.25);
    rect(g, 0x303845, 0, 0, w - 2, h - 2);
    rect(g, 0xcfd5db, 2, 2, w - 6, h - 6);
    rect(g, 0x939eaa, 10, 10, w - 22, h - 22);
    // quadriculado do telhado
    for (let x = 10; x < w - 12; x += 22) rect(g, 0x818c98, x, 10, 1, h - 22);
    for (let y = 10; y < h - 12; y += 22) rect(g, 0x818c98, 10, y, w - 22, 1);
    skylight(g, 24, 24, 44, 28);
    acUnit(g, 92, 26, 40, 30);
    acUnit(g, 150, 26, 40, 30);
    acUnit(g, 30, 96, 38, 28);
    // duto
    g.lineStyle(6, 0x6b7480, 1);
    g.lineBetween(112, 56, 112, 108);
    g.lineBetween(112, 108, 170, 108);
    rect(g, 0xb9c2cb, 150, 94, 28, 28);
    g.lineStyle(2, 0x6b7480, 1);
    g.strokeRect(150, 94, 28, 28);
    // casinha da escada
    rect(g, 0x000000, 163, 112, 40, 30, 0.25);
    rect(g, 0xaab3bd, 160, 108, 40, 30);
    g.lineStyle(2, 0x5c6672, 1);
    g.strokeRect(160, 108, 40, 30);
  }

  function drawWarehouse(g, w, h) {
    rect(g, 0x000000, 5, 6, w - 5, h - 5, 0.25);
    rect(g, 0x2d3540, 0, 0, w - 3, h - 3);                    // contorno
    rect(g, 0x5c6672, 3, 3, w - 9, h - 9);                    // calha / beiral
    // telhado ondulado: faixas verticais de 12 px alternando brilho
    const rx = 12, ry = 12, rw = w - 27, rh = h - 27;
    for (let x = 0; x < rw; x += 12) {
      rect(g, (x / 12) % 2 ? 0x8793a0 : 0x7a8693, rx + x, ry, Math.min(12, rw - x), rh);
      rect(g, 0xa7b1bc, rx + x, ry, 2, rh, 0.6);
      rect(g, 0x5d6772, rx + x + 10, ry, 2, rh, 0.5);
    }
    // cumeeira horizontal
    rect(g, 0x000000, rx, ry + rh / 2 - 4, rw, 12, 0.2);
    rect(g, 0x4f5964, rx, ry + rh / 2 - 7, rw, 12);
    rect(g, 0x9aa5b0, rx, ry + rh / 2 - 7, rw, 3);
    // claraboias (evitam o centro, onde fica o texto)
    [[40, 34], [120, 34], [250, 34], [330, 34], [40, 200], [120, 200], [250, 200], [330, 200]].forEach((p) => {
      skylight(g, p[0], p[1], 40, 22);
    });
    // exaustores
    [[220, 40], [220, 205], [380, 40]].forEach((p) => {
      g.fillStyle(0x000000, 0.25);
      g.fillCircle(p[0] + 3, p[1] + 3, 13);
      g.fillStyle(0xb9c2cb, 1);
      g.fillCircle(p[0], p[1], 13);
      g.fillStyle(0x38414b, 1);
      g.fillCircle(p[0], p[1], 8);
      g.lineStyle(2, 0x8a96a3, 1);
      g.lineBetween(p[0] - 8, p[1], p[0] + 8, p[1]);
      g.lineBetween(p[0], p[1] - 8, p[0], p[1] + 8);
    });
    // faixa de docas na borda inferior: cobertura + portões
    rect(g, 0xd9a21b, 12, h - 27, w - 27, 6);
    for (let x = 28; x < w - 60; x += 64) {
      rect(g, 0x1f252c, x, h - 21, 44, 12);
      rect(g, 0xe8eaed, x + 4, h - 19, 36, 8, 0.85);
      rect(g, 0xd9a21b, x - 2, h - 21, 2, 12);
      rect(g, 0xd9a21b, x + 44, h - 21, 2, 12);
    }
  }

  /* ---------- Árvore ---------- */

  function drawTree(g, w, h) {
    // centro da copa em (32, 30), batendo com setOrigin(0.5, 0.47)
    const cx = 32, cy = 30;
    g.fillStyle(0x000000, 0.25);
    g.fillCircle(cx + 4, cy + 5, 25);                          // sombra deslocada
    const lobes = (r, dist, color, count, offset) => {
      g.fillStyle(color, 1);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + offset;
        g.fillCircle(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, r);
      }
    };
    lobes(13, 14, 0x2a5f2a, 8, 0.2);
    g.fillStyle(0x2f6b2f, 1);
    g.fillCircle(cx, cy, 21);
    lobes(9, 10, 0x3f8a3a, 7, 0.6);
    g.fillStyle(0x3f8a3a, 1);
    g.fillCircle(cx - 1, cy - 1, 15);
    lobes(6, 6, 0x5aa84a, 5, 1.1);
    g.fillStyle(0x5aa84a, 1);
    g.fillCircle(cx - 4, cy - 5, 9);
    g.fillStyle(0x86c765, 0.9);
    g.fillCircle(cx - 7, cy - 8, 4);
    g.fillCircle(cx + 2, cy - 11, 2.5);
    g.fillStyle(0x1f4a21, 0.6);
    g.fillCircle(cx + 9, cy + 9, 3);
    g.fillCircle(cx + 14, cy + 2, 2.5);
  }

  /* ---------- Canteiro de obras (640 x 420) ---------- */

  function drawSite(g, w, h) {
    const rnd = mulberry32(88);
    // solo remexido
    rect(g, 0x8b6b47, 0, 0, w, h);
    blotches(g, w, h, rnd, 40, [0x7a5d3d, 0x9a7a52, 0x6b4f33], 20, 50, 0.45);
    speckle(g, w, h, rnd, 700, [0x6a4f33, 0xa5855d, 0x5a432b], 1, 3, 0.6);

    // fundações em construção (concreto + vergalhões)
    const foundation = (x, y, fw, fh) => {
      rect(g, 0x000000, x + 4, y + 5, fw, fh, 0.3);
      rect(g, 0x5a4630, x - 6, y - 6, fw + 12, fh + 12);       // vala
      rect(g, 0xa9aaa6, x, y, fw, fh);                          // laje
      g.lineStyle(1, 0x5d5f5e, 0.9);
      for (let i = 12; i < fw; i += 16) g.lineBetween(x + i, y, x + i, y + fh);
      for (let j = 12; j < fh; j += 16) g.lineBetween(x, y + j, x + fw, y + j);
      rect(g, 0x77797a, x + 10, y + 10, fw - 20, 3);
      for (let k = 0; k < 5; k++) rect(g, 0x7b3f2a, x + 8 + k * 16, y - 12, 3, 12); // ferros de espera
    };
    foundation(44, 44, 160, 100);
    foundation(330, 40, 170, 90);
    foundation(60, 260, 140, 100);
    foundation(300, 280, 120, 80);

    // pilhas de tijolos
    [[520, 60], [560, 110]].forEach((p) => {
      rect(g, 0x000000, p[0] + 3, p[1] + 4, 56, 36, 0.3);
      rect(g, 0xb5502f, p[0], p[1], 56, 36);
      g.lineStyle(1, 0x7a3220, 1);
      for (let i = 8; i < 56; i += 14) g.lineBetween(p[0] + i, p[1], p[0] + i, p[1] + 36);
      for (let j = 9; j < 36; j += 9) g.lineBetween(p[0], p[1] + j, p[0] + 56, p[1] + j);
    });
    // paletes de sacos de cimento
    [[240, 180], [240, 216]].forEach((p) => {
      rect(g, 0x000000, p[0] + 3, p[1] + 3, 60, 30, 0.3);
      rect(g, 0x8a6a3a, p[0], p[1], 60, 30);
      rect(g, 0xd4d0c4, p[0] + 3, p[1] + 3, 54, 24);
      g.lineStyle(1, 0x9d998d, 1);
      g.lineBetween(p[0] + 30, p[1] + 3, p[0] + 30, p[1] + 27);
    });
    // montes de terra e areia
    [[580, 230, 0x6b4f33, 44], [540, 300, 0xd9c07a, 38], [470, 360, 0x7a5d3d, 34]].forEach((m) => {
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(m[0] + 5, m[1] + 6, m[3] * 2, m[3] * 1.8);
      g.fillStyle(m[2], 1);
      g.fillEllipse(m[0], m[1], m[3] * 2, m[3] * 1.8);
      g.fillStyle(0xffffff, 0.15);
      g.fillEllipse(m[0] - 8, m[1] - 8, m[3], m[3] * 0.8);
    });
    // tubos empilhados
    for (let i = 0; i < 4; i++) {
      rect(g, 0x2b2f33, 250, 280 + i * 11, 80, 10);
      rect(g, 0x4b5258, 250, 280 + i * 11, 80, 3);
    }

    // tapume (cerca de madeira) em volta, com cantos e listras de alerta
    const board = (x, y, bw, bh, vertical) => {
      for (let i = 0; i < (vertical ? bh : bw); i += 16) {
        const c = (i / 16) % 2 ? 0xc9a35e : 0xbf9850;
        if (vertical) rect(g, c, x, y + i, bw, 16);
        else rect(g, c, x + i, y, 16, bh);
      }
      g.lineStyle(1, 0x7a5a28, 0.9);
      if (vertical) for (let i = 0; i <= bh; i += 16) g.lineBetween(x, y + i, x + bw, y + i);
      else for (let i = 0; i <= bw; i += 16) g.lineBetween(x + i, y, x + i, y + bh);
    };
    board(0, 0, w, 12, false);
    board(0, h - 12, w, 12, false);
    board(0, 12, 12, h - 24, true);
    board(w - 12, 12, 12, h - 24, true);
    // faixa de segurança laranja/branca
    for (let x = 0; x < w; x += 24) {
      rect(g, 0xf97316, x, 12, 12, 4);
      rect(g, 0xffffff, x + 12, 12, 12, 4);
    }
    g.lineStyle(2, 0x3b2a12, 1);
    g.strokeRect(0, 0, w, h);
    g.strokeRect(12, 12, w - 24, h - 24);
  }

  /* ---------- Guindaste (120 x 120, transparente) ---------- */

  function drawCrane(g, w, h) {
    const cx = 60, cy = 60;
    // sombra da lança
    rect(g, 0x000000, 10, 66, 98, 10, 0.22);
    // contra-lança + contrapeso (direita)
    rect(g, 0xd9a21b, cx, cy - 4, 52, 8);
    rect(g, 0x3a4048, 98, cy - 9, 16, 18);
    rect(g, 0x5c6672, 100, cy - 7, 12, 14);
    // lança principal (esquerda) com treliça
    rect(g, 0xf1c40f, 6, cy - 4, cx - 6, 8);
    g.lineStyle(1, 0x8a6d00, 1);
    for (let x = 8; x < cx; x += 8) g.lineBetween(x, cy - 4, x + 4, cy + 4);
    g.lineStyle(1, 0xffffff, 0.7);
    g.lineBetween(6, cy, cx, cy);
    // carrinho + gancho
    rect(g, 0x2b2f33, 24, cy - 6, 10, 12);
    g.fillStyle(0xc0392b, 1);
    g.fillCircle(29, cy, 3);
    // tirantes
    g.lineStyle(1, 0x333333, 0.9);
    g.lineBetween(cx, cy, 14, cy - 3);
    g.lineBetween(cx, cy, 104, cy - 3);
    // torre central
    rect(g, 0x000000, cx - 8, cy - 8, 22, 22, 0.25);
    rect(g, 0xd9a21b, cx - 10, cy - 10, 20, 20);
    g.lineStyle(2, 0x6b5200, 1);
    g.strokeRect(cx - 10, cy - 10, 20, 20);
    g.lineBetween(cx - 10, cy - 10, cx + 10, cy + 10);
    g.lineBetween(cx + 10, cy - 10, cx - 10, cy + 10);
    // cabine do operador
    rect(g, 0x2b6cb0, cx - 6, cy - 22, 12, 11);
    rect(g, 0x9fd3ea, cx - 4, cy - 20, 8, 5);
  }

  /* ---------- Pedreira (480 x 270) ---------- */

  function drawQuarry(g, w, h) {
    const rnd = mulberry32(99);
    rect(g, 0x6e675c, 0, 0, w, h);
    speckle(g, w, h, rnd, 500, [0x5c564c, 0x80796d, 0x4f4a41], 1, 3, 0.6);
    // bancadas (degraus) da cava, de fora para dentro
    const steps = [0x9a9283, 0x8a8274, 0x7a7366, 0x6a645a, 0x5a554d];
    for (let i = 0; i < steps.length; i++) {
      const x = 12 + i * 20;
      const y = 12 + i * 18;
      const sw = 300 - i * 40;
      const sh = 246 - i * 36;
      rect(g, 0x000000, x + 5, y + 6, sw, sh, 0.25);
      rect(g, steps[i], x, y, sw, sh);
      rect(g, 0xbbb3a3, x, y, sw, 3, 0.7);                     // topo iluminado
      rect(g, 0x3f3b34, x, y + sh - 4, sw, 4, 0.6);            // pé do degrau
      speckle(g, sw, sh, rnd, 40, [0x4f4a41, 0xaaa294], 1, 2, 0.5);
    }
    // poça no fundo da cava
    g.fillStyle(0x4e7a8f, 0.85);
    g.fillEllipse(162, 135, 70, 40);
    g.fillStyle(0xffffff, 0.2);
    g.fillEllipse(152, 128, 28, 12);
    // rampa de acesso dos caminhões
    g.fillStyle(0x8f7a58, 1);
    g.fillPoints([
      { x: 300, y: 200 }, { x: 330, y: 214 }, { x: 330, y: 244 }, { x: 290, y: 232 },
    ], true);
    // britador (direita)
    rect(g, 0x000000, 346, 46, 96, 70, 0.3);
    rect(g, 0x5c6672, 340, 40, 96, 70);
    rect(g, 0x7a8592, 346, 46, 84, 58);
    for (let i = 0; i < 6; i++) rect(g, 0xf1c40f, 346 + i * 14, 46, 7, 58, 0.9);
    rect(g, 0x38414b, 366, 64, 44, 22);
    // esteira
    g.lineStyle(10, 0x2b2f33, 1);
    g.lineBetween(436, 76, 440, 190);
    g.lineStyle(4, 0x6b7480, 1);
    g.lineBetween(436, 76, 440, 190);
    // pilhas de brita (com pedrinhas reais dentro de cada pilha)
    [[386, 214, 30], [434, 226, 26], [350, 244, 20]].forEach((p) => {
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(p[0] + 4, p[1] + 5, p[2] * 2, p[2] * 1.8);
      g.fillStyle(0xaaa69e, 1);
      g.fillEllipse(p[0], p[1], p[2] * 2, p[2] * 1.8);
      g.fillStyle(0xcfcbc2, 0.7);
      g.fillEllipse(p[0] - 5, p[1] - 5, p[2], p[2] * 0.8);
      // granulação: pontinhos distribuídos dentro da elipse da pilha
      const dots = Math.round(p[2] * 0.9);
      const dotColors = [0x8d8980, 0xe2ded4, 0x77736b];
      for (let i = 0; i < dots; i++) {
        const ang = rnd() * Math.PI * 2;
        const dist = Math.sqrt(rnd()) * 0.85;
        const dx = Math.floor(p[0] + Math.cos(ang) * dist * p[2]);
        const dy = Math.floor(p[1] + Math.sin(ang) * dist * p[2] * 0.9);
        rect(g, dotColors[Math.floor(rnd() * dotColors.length)], dx, dy, 2, 2, 0.85);
      }
    });
    g.lineStyle(3, 0x2f2b25, 1);
    g.strokeRect(1, 1, w - 2, h - 2);
  }

  /* ---------- Serraria (460 x 265) ---------- */

  function drawSawmill(g, w, h) {
    const rnd = mulberry32(111);
    rect(g, 0x70603f, 0, 0, w, h);
    speckle(g, w, h, rnd, 400, [0x5a4b30, 0x85744f, 0x4d4029], 1, 3, 0.6);

    // galpão da serraria (telhado metálico verde-acinzentado)
    rect(g, 0x000000, 26, 26, 226, 140, 0.3);
    rect(g, 0x3a4a3e, 18, 18, 226, 140);
    for (let x = 0; x < 214; x += 12) {
      rect(g, (x / 12) % 2 ? 0x6f8574 : 0x628068, 24 + x, 24, Math.min(12, 214 - x), 128);
      rect(g, 0x9bb3a0, 24 + x, 24, 2, 128, 0.5);
    }
    rect(g, 0x3a4a3e, 24, 84, 214, 8);                         // cumeeira
    rect(g, 0xb9c2cb, 24, 84, 214, 2);
    skylight(g, 40, 40, 36, 18);
    skylight(g, 170, 40, 36, 18);
    acUnit(g, 120, 36, 34, 26);
    // chaminé/exaustor
    g.fillStyle(0x2b2f33, 1);
    g.fillCircle(208, 124, 12);
    g.fillStyle(0x6b7480, 1);
    g.fillCircle(208, 124, 7);
    // esteira de toras saindo do galpão
    rect(g, 0x2b2f33, 244, 80, 36, 12);
    rect(g, 0x6b7480, 244, 84, 36, 4);

    // pilhas de toras (vista de cima: cilindros horizontais)
    const logPile = (x, y, pw, rows) => {
      rect(g, 0x000000, x + 4, y + 5, pw, rows * 10, 0.3);
      for (let r = 0; r < rows; r++) {
        const c = [0x8a5a2b, 0x7a4d22, 0x9b6a38][Math.floor(rnd() * 3)];
        rect(g, c, x, y + r * 10, pw, 9);
        rect(g, 0xb98650, x, y + r * 10, pw, 2, 0.7);
        rect(g, 0x4a2e14, x, y + r * 10 + 8, pw, 1);
        rect(g, 0xc39a63, x + pw - 5, y + r * 10 + 1, 5, 7);   // topo da tora
      }
    };
    logPile(290, 20, 160, 7);
    logPile(290, 104, 160, 6);

    // toras empilhadas de ponta (círculos)
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 8; c++) {
        const x = 296 + c * 18 + (r % 2) * 9;
        const y = 188 + r * 16;
        g.fillStyle(0x000000, 0.2);
        g.fillCircle(x + 2, y + 2, 8);
        g.fillStyle(0x8a5a2b, 1);
        g.fillCircle(x, y, 8);
        g.fillStyle(0xc39a63, 1);
        g.fillCircle(x, y, 5.5);
        g.lineStyle(1, 0x8a5a2b, 1);
        g.strokeCircle(x, y, 3);
      }
    }

    // madeira serrada (tábuas claras)
    rect(g, 0x000000, 24, 186, 210, 64, 0.3);
    for (let i = 0; i < 7; i++) {
      rect(g, i % 2 ? 0xd9b87a : 0xcaa866, 20, 180 + i * 9, 210, 8);
      rect(g, 0xefd9a8, 20, 180 + i * 9, 210, 2, 0.7);
    }
    for (let x = 60; x < 230; x += 60) rect(g, 0x5a4020, x, 180, 4, 62, 0.7); // calços

    g.lineStyle(3, 0x2f2718, 1);
    g.strokeRect(1, 1, w - 2, h - 2);
  }

  /* ---------- Sala interna do escritório (800 x 560) ---------- */

  function drawRoom(g, w, h) {
    const rnd = mulberry32(123);
    const shadow = (x, y, sw, sh) => rect(g, 0x000000, x + 4, y + 5, sw, sh, 0.28);

    // ----- piso (área caminhável x 36..764, y 96..524) -----
    rect(g, 0x1f2630, 0, 0, w, h);
    for (let ty = 96; ty < 524; ty += 40) {
      for (let tx = 36; tx < 764; tx += 40) {
        const alt = ((tx - 36) / 40 + (ty - 96) / 40) % 2;
        rect(g, alt ? 0x697a90 : 0x63748a, tx, ty, Math.min(40, 764 - tx), Math.min(40, 524 - ty));
      }
    }
    speckle(g, 800, 560, rnd, 500, [0x586a80, 0x74869c], 1, 2, 0.25);

    // ----- paredes -----
    rect(g, 0xd9d4c8, 0, 0, w, 86);                              // parede do fundo (face)
    rect(g, 0xc4beb0, 0, 0, w, 6);
    rect(g, 0x6b5f4a, 0, 86, w, 10);                             // rodapé
    for (let x = 0; x < w; x += 100) rect(g, 0xc4beb0, x, 6, 2, 80, 0.6);
    // janelas no fundo
    [[90, 16], [300, 16], [560, 16]].forEach((p) => {
      rect(g, 0x5c6672, p[0] - 3, p[1] - 3, 126, 56);
      rect(g, 0x9fd3ea, p[0], p[1], 120, 50);
      rect(g, 0xffffff, p[0] + 6, p[1] + 4, 34, 42, 0.25);
      rect(g, 0x5c6672, p[0] + 59, p[1], 2, 50);
    });
    // quadro na parede
    rect(g, 0x4a3a28, 424, 22, 70, 44);
    rect(g, 0xf4f1e6, 428, 26, 62, 36);
    rect(g, 0x2b6cb0, 434, 46, 12, 12);
    rect(g, 0x38a169, 450, 38, 12, 20);
    rect(g, 0xdd6b20, 466, 32, 12, 26);
    // paredes laterais e inferior
    rect(g, 0x3d4857, 0, 86, 36, h - 86);
    rect(g, 0x3d4857, 764, 86, 36, h - 86);
    rect(g, 0x3d4857, 0, 524, w, 36);
    rect(g, 0x586578, 34, 96, 2, 428);
    rect(g, 0x586578, 764, 96, 2, 428);
    rect(g, 0x586578, 36, 524, 728, 2);
    // vão da porta de saída (x 360..440) na parede inferior
    rect(g, 0xd8c8a0, 360, 524, 80, 36);
    rect(g, 0x8c7b52, 360, 524, 3, 36);
    rect(g, 0x8c7b52, 437, 524, 3, 36);
    for (let i = 0; i < 4; i++) rect(g, 0x38a169, 380 + i * 12, 540, 8, 4, 0.9 - i * 0.15);
    // tapete de entrada
    rect(g, 0x2f3a46, 350, 494, 100, 30);
    rect(g, 0x4a5868, 354, 498, 92, 22);
    for (let x = 360; x < 444; x += 12) rect(g, 0x2f3a46, x, 498, 2, 22, 0.7);

    // ----- tapete da área de estar -----
    rect(g, 0x7b2d3a, 510, 330, 220, 180);
    rect(g, 0x923a49, 518, 338, 204, 164);
    g.lineStyle(2, 0xd9b36a, 0.8);
    g.strokeRect(518, 338, 204, 164);

    // ----- estante (40,100,190x56) -----
    shadow(40, 100, 190, 56);
    rect(g, 0x5a3c22, 40, 100, 190, 56);
    rect(g, 0x6b4a2f, 43, 103, 184, 50);
    rect(g, 0x4a3018, 43, 126, 184, 2);                          // divisória central (uma única linha)
    const bookColors = [0xc0392b, 0x2b6cb0, 0x38a169, 0xd69e2e, 0x805ad5, 0xdd6b20];
    for (let row = 0; row < 2; row++) {
      let bx = 46;
      while (bx < 222) {
        const bw = 6 + Math.floor(rnd() * 5);
        rect(g, bookColors[Math.floor(rnd() * bookColors.length)], bx, 105 + row * 24, bw, 18);
        bx += bw + 1;
      }
    }

    // ----- arquivos (250,100 e 298,100; 44x50) -----
    [250, 298].forEach((x) => {
      shadow(x, 100, 44, 50);
      rect(g, 0x6b7785, x, 100, 44, 50);
      rect(g, 0x8a96a3, x + 2, 102, 40, 46);
      for (let d = 0; d < 3; d++) {
        rect(g, 0x6b7785, x + 4, 106 + d * 14, 36, 11);
        rect(g, 0x38414b, x + 17, 109 + d * 14, 10, 3);
      }
    });

    // ----- bebedouro (370,104,28x36) -----
    shadow(370, 104, 28, 36);
    rect(g, 0xe8eef3, 370, 104, 28, 36);
    rect(g, 0x9fd3ea, 374, 108, 20, 16);
    rect(g, 0x2b6cb0, 376, 128, 6, 6);
    rect(g, 0xc0392b, 386, 128, 6, 6);

    // ----- mesa do computador (460,100,220x100) -----
    shadow(460, 100, 220, 100);
    rect(g, 0x7a4a24, 460, 100, 220, 100);
    rect(g, 0xa06b3b, 463, 103, 214, 94);
    for (let i = 0; i < 6; i++) rect(g, 0x93602f, 463, 112 + i * 15, 214, 1, 0.6);
    // monitor em torno de x=570, y=130..150
    rect(g, 0x1a1d22, 534, 114, 72, 38);
    rect(g, 0x2b6cb0, 538, 118, 64, 30);
    rect(g, 0x63b3ed, 538, 118, 64, 8, 0.7);
    rect(g, 0xffffff, 544, 130, 26, 2, 0.8);
    rect(g, 0xffffff, 544, 136, 40, 2, 0.6);
    rect(g, 0x2b2f33, 563, 152, 14, 5);                          // pé do monitor
    rect(g, 0x38414b, 540, 166, 60, 14);                         // teclado
    for (let k = 0; k < 10; k++) rect(g, 0x8a96a3, 543 + k * 6, 169, 4, 3);
    rect(g, 0x38414b, 612, 168, 9, 13);                          // mouse
    rect(g, 0xf4f1e6, 478, 120, 28, 36);                         // papéis
    rect(g, 0xdadacb, 484, 126, 28, 36);
    rect(g, 0x3a4048, 642, 112, 16, 16);                         // luminária
    rect(g, 0xf1c40f, 646, 116, 8, 8);
    // cadeira do computador (fica abaixo da mesa, sem colisão)
    g.fillStyle(0x000000, 0.25);
    g.fillCircle(574, 226, 17);
    g.fillStyle(0x2d3748, 1);
    g.fillCircle(570, 222, 17);
    g.fillStyle(0x4a5568, 1);
    g.fillCircle(570, 222, 11);
    rect(g, 0x2d3748, 556, 236, 28, 6);

    // ----- plantas (716,104 / 40,470 / 730,470; 40x40) -----
    const plant = (x, y) => {
      const cx = x + 20, cy = y + 20;
      g.fillStyle(0x000000, 0.25);
      g.fillCircle(cx + 3, cy + 4, 19);
      g.fillStyle(0x7a4a24, 1);
      g.fillCircle(cx, cy, 14);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.fillStyle(i % 2 ? 0x2f6b2f : 0x3f8a3a, 1);
        g.fillCircle(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, 8);
      }
      g.fillStyle(0x5aa84a, 1);
      g.fillCircle(cx, cy, 8);
      g.fillStyle(0x86c765, 0.9);
      g.fillCircle(cx - 3, cy - 3, 3);
    };
    plant(716, 104);
    plant(40, 470);
    plant(730, 470);

    // ----- mesa de reunião (90,330,200x110) com cadeiras -----
    const chair = (x, y) => {
      g.fillStyle(0x000000, 0.25);
      g.fillCircle(x + 2, y + 3, 11);
      g.fillStyle(0x2d3748, 1);
      g.fillCircle(x, y, 11);
      g.fillStyle(0x4a5568, 1);
      g.fillCircle(x, y, 6);
    };
    [130, 190, 250].forEach((x) => { chair(x, 316); chair(x, 454); });
    chair(76, 385);
    chair(304, 385);
    shadow(90, 330, 200, 110);
    rect(g, 0x5a3c22, 90, 330, 200, 110);
    rect(g, 0x7a5230, 94, 334, 192, 102);
    rect(g, 0x8c6139, 98, 338, 184, 94);
    rect(g, 0xffffff, 100, 340, 60, 4, 0.12);
    rect(g, 0xf4f1e6, 120, 356, 34, 24);                         // papéis
    rect(g, 0x2d3748, 214, 372, 40, 26);                         // notebook
    rect(g, 0x63b3ed, 218, 375, 32, 18, 0.8);
    g.fillStyle(0xe8eef3, 1);
    g.fillCircle(190, 388, 8);                                    // caneca/vaso central
    g.fillStyle(0x38a169, 1);
    g.fillCircle(190, 388, 4);

    // ----- sofá (540,420,170x70) e mesa de centro (570,350,110x50) -----
    shadow(540, 420, 170, 70);
    rect(g, 0x234451, 540, 420, 170, 70);                        // base
    rect(g, 0x2f5d6b, 544, 424, 162, 46);                        // assento
    rect(g, 0x234451, 540, 470, 170, 20);                        // encosto (parte de baixo)
    rect(g, 0x234451, 540, 420, 14, 70);                         // braço esq
    rect(g, 0x234451, 696, 420, 14, 70);                         // braço dir
    for (let i = 0; i < 3; i++) {
      rect(g, 0x3a7385, 558 + i * 48, 428, 44, 38);
      rect(g, 0x2a5766, 558 + i * 48, 462, 44, 3);
    }
    shadow(570, 350, 110, 50);
    rect(g, 0x5c6672, 570, 350, 110, 50);
    rect(g, 0xbfe3f2, 574, 354, 102, 42, 0.85);
    rect(g, 0xffffff, 580, 358, 30, 6, 0.5);
    rect(g, 0xdd6b20, 626, 366, 18, 14);                         // revista
    rect(g, 0xe8eef3, 596, 372, 12, 12);                         // xícara
  }

  /* ---------- Função pública ---------- */

  function createTextures(scene) {
    makeTexture(scene, 'tex-grass', 128, 128, drawGrass);
    makeTexture(scene, 'tex-sidewalk', 128, 128, drawSidewalk);
    makeTexture(scene, 'tex-asphalt', 128, 128, drawAsphalt);
    makeTexture(scene, 'tex-shoulder', 64, 64, drawShoulder);
    makeTexture(scene, 'tex-median', 28, 128, drawMedian);
    makeTexture(scene, 'tex-guardrail', 12, 64, drawGuardrail);
    makeTexture(scene, 'tex-marker', 24, 28, drawMarker);
    makeTexture(scene, 'tex-office', 240, 160, drawOffice);
    makeTexture(scene, 'tex-bldg', 220, 160, drawBuilding);
    makeTexture(scene, 'tex-warehouse', 432, 272, drawWarehouse);
    makeTexture(scene, 'tex-tree', 64, 64, drawTree);
    makeTexture(scene, 'tex-concrete', 128, 128, drawConcrete);
    makeTexture(scene, 'tex-dirt', 128, 128, drawDirt);
    makeTexture(scene, 'tex-site', 640, 420, drawSite);
    makeTexture(scene, 'tex-crane', 120, 120, drawCrane);
    makeTexture(scene, 'tex-quarry', 480, 270, drawQuarry);
    makeTexture(scene, 'tex-sawmill', 460, 265, drawSawmill);
    makeTexture(scene, 'tex-room', 800, 560, drawRoom);
  }

  /* ---------- Exposição para o game.js ---------- */

  // Preserva tudo que já existia em TC.art (TC.cfg, drawGround, drawOfficeTexture, etc.)
  // e apenas acrescenta/atualiza createTextures e mulberry32.
  TC.art = Object.assign(TC.art || {}, {
    createTextures: createTextures,
    mulberry32: mulberry32,
  });

  TC.art.createTextures = createTextures;
  TC.art.mulberry32 = mulberry32;
  window.ART = TC.art;
})();
