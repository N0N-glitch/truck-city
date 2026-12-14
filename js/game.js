/* ============================================================
   TRUCK CITY - game.js  (Fase 4A)
   Mantém a lógica das Fases 1 a 3 (física Ackermann, controles, tap-to-move,
   escritório, missões, economia, botão contextual fixo) e adiciona:
   - cidade com saídas em CRUZ (norte, sul, oeste, leste)
   - rodovia BR-116 com canteiro central, acostamento, defensas,
     sítios rurais de terra, placas, marcos e pórticos
   - Distrito Industrial (armazém central + porto seco)
   - Nova Cidade (zona de construção / expansão)
   - Pedreira (oeste) e Serraria (leste)
   - transições suaves por portais entre as áreas
   ============================================================ */
(function () {
  'use strict';

  const TC = (window.TC = window.TC || {});
  const STORE = TC.store;
  const ART = TC.art;
  const EXPANDED_MAP = !!TC.expandedMap;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (v, target, delta) =>
    v < target ? Math.min(target, v + delta) : Math.max(target, v - delta);

  const fmtTime = (s) => {
    const n = Math.max(0, Math.ceil(s));
    const m = Math.floor(n / 60);
    const r = n % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  };

  const fmtDist = (px) => {
    const m = Math.round(px / 10);
    return m >= 1000 ? (m / 1000).toFixed(1).replace('.', ',') + ' km' : m + ' m';
  };

  /* ================= CONFIGURAÇÃO ================= */
  const CFG = {
    city: { w: 2400, h: 1800, roadW: 200, block: 420 },
    br:   { w: 1600, h: 4800, roadX: 700, roadW: 200, medianW: 28, shoulderW: 28 },
    yard: { w: 2200, h: 900 },
    dist: { w: 1600, h: 1600 },
    newc: { w: 1600, h: 1600 },
    farm: { w: 1600, h: 1000 },
  };

  const FARM_SITES = [
    { id: 'farm_n_west', br: 'br1', side: 'W', y: 1200, name: 'SÍTIO DO VALE', offsetX: -1950, offsetY: -500 },
    { id: 'farm_n_east', br: 'br1', side: 'E', y: 2400, name: 'FAZENDA BOA VISTA', offsetX: 1600, offsetY: -500 },
    { id: 'farm_s_west', br: 'br2', side: 'W', y: 1500, name: 'SÍTIO PEDRA BRANCA', offsetX: -1950, offsetY: -500 },
    { id: 'farm_s_east', br: 'br2', side: 'E', y: 2900, name: 'FAZENDA SANTA RITA', offsetX: 1600, offsetY: -500 },
  ];

  const EXTRA_SEGMENTS = EXPANDED_MAP
    ? {
        br3: { id: 'br3', name: 'BR-116 · TRECHO SUL', sub: 'Rota de expansão ao sul', dead: 'Fim do trecho sul da BR-116.', padX: 260, padY: 160 },
        port_west: { id: 'port_west', name: 'PORTO FLUVIAL OESTE', sub: 'Cais e docas de carga', dead: 'Cais fluvial no fim da linha oeste.', padX: 220, padY: 160 },
        mining_city: { id: 'mining_city', name: 'VILA DA MINERAÇÃO', sub: 'Núcleo residencial e apoio', dead: 'Limite norte da Vila da Mineração.', padX: 220, padY: 160 },
        timber_camp: { id: 'timber_camp', name: 'CAMPANHA MADEIREIRA', sub: 'Reflorestamento e toras', dead: 'Limite leste da Campanha Madeireira.', padX: 220, padY: 160 },
        east_hub: { id: 'east_hub', name: 'POLO LOGÍSTICO LESTE', sub: 'Distribuição e pátio de cargas', dead: 'Fim do Polo Logístico Leste.', padX: 240, padY: 160 },
      }
    : {};

  // Áreas conectadas em um mapa único ("espaço de mundo" sem sobreposição)
  const SEGMENTS = {
    city:     { id: 'city',     name: 'TRUCK CITY',          sub: 'Centro urbano e transportadora', ox: 0,     oy: 0,     w: CFG.city.w, h: CFG.city.h, padX: 260, padY: 200, dead: 'Fim da via urbana.' },
    br1:      { id: 'br1',      name: 'BR-116 · TRECHO NORTE', sub: 'Rodovia federal · 100 km/h',     ox: 400,   oy: -5200, w: CFG.br.w,   h: CFG.br.h,   padX: 260, padY: 160, dead: 'Fim do trecho norte da BR-116.' },
    br2:      { id: 'br2',      name: 'BR-116 · TRECHO SUL',   sub: 'Rodovia federal · 100 km/h',     ox: 400,   oy: 2200,  w: CFG.br.w,   h: CFG.br.h,   padX: 260, padY: 160, dead: 'Fim do trecho sul da BR-116.' },
    district: { id: 'district', name: 'DISTRITO INDUSTRIAL',   sub: 'Armazém Central e Porto Seco',   ox: 400,   oy: -7200, w: CFG.dist.w, h: CFG.dist.h, padX: 220, padY: 160, dead: 'Perímetro do Distrito Industrial.' },
    newcity:  { id: 'newcity',  name: 'NOVA CIDADE',           sub: 'Zona de construção e expansão',  ox: 400,   oy: 7400,  w: CFG.newc.w, h: CFG.newc.h, padX: 220, padY: 160, dead: 'Área em obras — sem saída adiante.' },
    quarry:   { id: 'quarry',   name: 'PEDREIRA',              sub: 'Extração de brita e rocha',      ox: -2200, oy: 450,   w: CFG.yard.w, h: CFG.yard.h, padX: 220, padY: 160, dead: 'Frente de lavra — sem saída adiante.' },
    sawmill:  { id: 'sawmill',  name: 'SERRARIA',              sub: 'Madeira e toras',                ox: 2400,  oy: 450,   w: CFG.yard.w, h: CFG.yard.h, padX: 220, padY: 160, dead: 'Pátio de toras — sem saída adiante.' },
  };

  if (EXPANDED_MAP) {
    SEGMENTS.br3 = Object.assign({ ox: 400, oy: 9400, w: CFG.br.w, h: CFG.br.h }, EXTRA_SEGMENTS.br3);
    SEGMENTS.port_west = Object.assign({ ox: -4800, oy: 450, w: CFG.yard.w, h: CFG.yard.h }, EXTRA_SEGMENTS.port_west);
    SEGMENTS.mining_city = Object.assign({ ox: -2200, oy: -1350, w: CFG.newc.w, h: CFG.newc.h }, EXTRA_SEGMENTS.mining_city);
    SEGMENTS.timber_camp = Object.assign({ ox: 5000, oy: 450, w: CFG.yard.w, h: CFG.yard.h }, EXTRA_SEGMENTS.timber_camp);
    SEGMENTS.east_hub = Object.assign({ ox: 2800, oy: 2600, w: CFG.dist.w, h: CFG.dist.h }, EXTRA_SEGMENTS.east_hub);
  }

  FARM_SITES.forEach((site) => {
    const parent = SEGMENTS[site.br];
    SEGMENTS[site.id] = {
      id: site.id,
      name: site.name,
      sub: 'Estrada de terra · ' + parent.name,
      ox: parent.ox + site.offsetX,
      oy: parent.oy + site.y + site.offsetY,
      w: CFG.farm.w,
      h: CFG.farm.h,
      padX: 180,
      padY: 140,
      dead: 'Cerca do sítio — sem saída adiante.',
      isFarm: true,
      parentBr: site.br,
      side: site.side,
    };
  });

  function configureMapForDifficulty(difficultyId) {
    const isEasy = difficultyId === 'easy';
    // No modo fácil os trechos ficam mais curtos (senão a BR Norte invadiria a cidade
    // e a Pedreira invadiria o lado oeste da cidade no espaço de mundo).
    SEGMENTS.br1.h = isEasy ? CFG.br.h - 1200 : CFG.br.h;
    SEGMENTS.quarry.w = isEasy ? CFG.yard.w - 400 : CFG.yard.w;

    SEGMENTS.br1.oy = isEasy ? -4000 : -5200;
    SEGMENTS.district.oy = isEasy ? -6000 : -7200;
    SEGMENTS.br2.oy = isEasy ? 2000 : 2200;
    SEGMENTS.newcity.oy = isEasy ? 7200 : 7400;
    SEGMENTS.quarry.ox = isEasy ? -1800 : -2200;
    SEGMENTS.sawmill.ox = isEasy ? 2400 : 2400;

    if (EXPANDED_MAP) {
      SEGMENTS.br3.oy = SEGMENTS.newcity.oy + CFG.newc.h + 400;
      SEGMENTS.port_west.ox = SEGMENTS.quarry.ox - CFG.yard.w - 400;
      SEGMENTS.mining_city.ox = SEGMENTS.quarry.ox;
      SEGMENTS.mining_city.oy = SEGMENTS.quarry.oy - CFG.newc.h - 200;
      SEGMENTS.timber_camp.ox = SEGMENTS.sawmill.ox + CFG.yard.w + 400;
      SEGMENTS.east_hub.ox = SEGMENTS.sawmill.ox + 400;
      SEGMENTS.east_hub.oy = SEGMENTS.sawmill.oy + CFG.yard.h + 1250;
    }

    FARM_SITES.forEach((site) => {
      const parent = SEGMENTS[site.br];
      const farm = SEGMENTS[site.id];
      farm.ox = parent.ox + site.offsetX;
      farm.oy = parent.oy + site.y + site.offsetY;
    });
  }

  configureMapForDifficulty(TC.difficulty && TC.difficulty.id);

  // Portais nas bordas: ao cruzar, o caminhão (ou jogador a pé) aparece na área destino.
  // Os "arrive" que dependem do tamanho de um trecho usam getters para respeitar o modo de dificuldade.
  const PORTALS = [
    // Cidade <-> BR-116 Norte
    { seg: 'city', edge: 'N', min: 1080, max: 1320, to: 'br1', arrive: { x: 800, get y() { return SEGMENTS.br1.h - 140; }, axis: 'x' }, spread: 70 },
    { seg: 'br1',  edge: 'S', min: 680,  max: 920,  to: 'city', arrive: { x: 1200, y: 140, axis: 'x' }, spread: 70 },
    // BR-116 Norte <-> Distrito Industrial
    { seg: 'br1',      edge: 'N', min: 680, max: 920, to: 'district', arrive: { x: 800, y: CFG.dist.h - 140, axis: 'x' }, spread: 70 },
    { seg: 'district', edge: 'S', min: 680, max: 920, to: 'br1',      arrive: { x: 800, y: 140, axis: 'x' }, spread: 70 },
    // Cidade <-> BR-116 Sul
    { seg: 'city', edge: 'S', min: 1080, max: 1320, to: 'br2', arrive: { x: 800, y: 140, axis: 'x' }, spread: 70 },
    { seg: 'br2',  edge: 'N', min: 680,  max: 920,  to: 'city', arrive: { x: 1200, y: CFG.city.h - 140, axis: 'x' }, spread: 70 },
    // BR-116 Sul <-> Nova Cidade (a entrada da Nova Cidade é pelo sul: o caminhão chega virado para o norte)
    { seg: 'br2',     edge: 'S', min: 680, max: 920, to: 'newcity', arrive: { x: 800, y: CFG.newc.h - 140, axis: 'x', heading: -Math.PI / 2 }, spread: 70 },
    { seg: 'newcity', edge: 'S', min: 680, max: 920, to: 'br2',     arrive: { x: 800, get y() { return SEGMENTS.br2.h - 140; }, axis: 'x', heading: -Math.PI / 2 }, spread: 70 },
    // Cidade <-> Pedreira (Oeste)
    { seg: 'city',   edge: 'W', min: 780, max: 1020, to: 'quarry', arrive: { get x() { return SEGMENTS.quarry.w - 140; }, y: 400, axis: 'y' }, spread: 70 },
    { seg: 'quarry', edge: 'E', min: 280, max: 520,  to: 'city',   arrive: { x: 140, y: 900, axis: 'y' }, spread: 70 },
    // Cidade <-> Serraria (Leste)
    { seg: 'city',    edge: 'E', min: 780, max: 1020, to: 'sawmill', arrive: { x: 140, y: 400, axis: 'y' }, spread: 70 },
    { seg: 'sawmill', edge: 'W', min: 280, max: 520,  to: 'city',    arrive: { x: CFG.city.w - 140, y: 900, axis: 'y' }, spread: 70 },
  ];

  if (EXPANDED_MAP) {
    PORTALS.push(
      { seg: 'newcity', edge: 'E', min: 680, max: 900, to: 'br3', arrive: { x: 800, y: 140, axis: 'x', heading: Math.PI / 2 }, spread: 60 },
      { seg: 'br3', edge: 'N', min: 680, max: 920, to: 'newcity', arrive: { x: CFG.newc.w - 140, y: 790, axis: 'y', heading: Math.PI }, spread: 60 },
      { seg: 'quarry', edge: 'W', min: 280, max: 520, to: 'port_west', arrive: { x: CFG.yard.w - 140, y: 400, axis: 'y', heading: Math.PI }, spread: 70 },
      { seg: 'port_west', edge: 'E', min: 280, max: 520, to: 'quarry', arrive: { x: 140, y: 400, axis: 'y', heading: 0 }, spread: 70 },
      // Pedreira <-> Vila da Mineração (estrada de acesso ao norte da Pedreira: x 160..440)
      { seg: 'quarry', edge: 'N', min: 160, max: 440, to: 'mining_city', arrive: { x: 800, y: CFG.newc.h - 140, axis: 'x', heading: -Math.PI / 2 }, spread: 60 },
      { seg: 'mining_city', edge: 'S', min: 680, max: 920, to: 'quarry', arrive: { x: 300, y: 240, axis: 'x', heading: Math.PI / 2 }, spread: 60 },
      { seg: 'sawmill', edge: 'E', min: 280, max: 520, to: 'timber_camp', arrive: { x: 140, y: 400, axis: 'y', heading: 0 }, spread: 70 },
      { seg: 'timber_camp', edge: 'W', min: 280, max: 520, to: 'sawmill', arrive: { x: CFG.yard.w - 140, y: 400, axis: 'y', heading: Math.PI }, spread: 70 },
      // Serraria <-> Polo Logístico Leste (estrada de acesso ao sul da Serraria: x 560..760)
      { seg: 'sawmill', edge: 'S', min: 520, max: 820, to: 'east_hub', arrive: { x: 800, y: 140, axis: 'x', heading: Math.PI / 2 }, spread: 60 },
      { seg: 'east_hub', edge: 'N', min: 680, max: 920, to: 'sawmill', arrive: { x: 660, y: 540, axis: 'x', heading: -Math.PI / 2 }, spread: 60 }
    );
  }

  FARM_SITES.forEach((site) => {
    const isEast = site.side === 'E';
    const farmDoorX = isEast ? 110 : CFG.farm.w - 110;
    const farmDoorY = 470;
    const brDoorX = isEast ? CFG.br.roadX + CFG.br.roadW + 90 : CFG.br.roadX - 90;

    PORTALS.push({
      seg: site.br,
      edge: isEast ? 'E' : 'W',
      min: site.y - 230,
      max: site.y + 230,
      to: site.id,
      arrive: { x: farmDoorX, y: farmDoorY, axis: 'y', heading: isEast ? 0 : Math.PI },
      spread: 60,
    });

    // Ao voltar para a rodovia o caminhão fica virado para a pista
    PORTALS.push({
      seg: site.id,
      edge: isEast ? 'W' : 'E',
      min: 350,
      max: 650,
      to: site.br,
      arrive: { x: brDoorX, y: site.y, axis: 'y', heading: isEast ? Math.PI : 0 },
      spread: 60,
    });
  });

  // Direção de saída de cada borda (usada quando o jogador atravessa a pé)
  const EDGE_HEADING = { N: -Math.PI / 2, S: Math.PI / 2, E: 0, W: Math.PI };

  // Caminho mais curto entre áreas (para a seta apontar para a saída certa)
  function nextHop(from, to) {
    if (from === to) return null;
    const adj = {};
    PORTALS.forEach((p) => {
      (adj[p.seg] = adj[p.seg] || []).push(p.to);
    });
    const q = [from];
    const prev = { [from]: null };
    while (q.length) {
      const u = q.shift();
      if (u === to) break;
      (adj[u] || []).forEach((v) => {
        if (!(v in prev)) { prev[v] = u; q.push(v); }
      });
    }
    if (!(to in prev)) return null;
    let cur = to;
    while (prev[cur] && prev[cur] !== from) cur = prev[cur];
    return cur;
  }

  function portalPoint(p) {
    const s = SEGMENTS[p.seg];
    const mid = (p.min + p.max) / 2;
    if (p.edge === 'N') return { x: s.ox + mid, y: s.oy + 20 };
    if (p.edge === 'S') return { x: s.ox + mid, y: s.oy + s.h - 20 };
    if (p.edge === 'W') return { x: s.ox + 20, y: s.oy + mid };
    return { x: s.ox + s.w - 20, y: s.oy + mid };
  }

  // Zonas de carga e entrega.
  // IMPORTANTE: x/y das zonas são LOCAIS ao segmento; layoutZones() converte para coordenadas de mundo.
  const ZONES = {
    cargo:     { seg: 'city',     x: 1330, y: 1050, w: 190, h: 150, label: 'ZONA DE CARGA',       color: 0xf5b82e },
    market:    { seg: 'city',     x: 1750, y: 1050, w: 190, h: 150, label: 'MERCADO MUNICIPAL',   color: 0x38bdf8 },
    warehouse: { seg: 'district', x: 150,  y: 740,  w: 240, h: 160, label: 'ARMAZÉM CENTRAL',     color: 0x34d399 },
    port:      { seg: 'district', x: 960,  y: 740,  w: 240, h: 160, label: 'PORTO SECO',          color: 0x60a5fa },
    build:     { seg: 'newcity',  x: 920,  y: 900,  w: 240, h: 170, label: 'OBRA · NOVA CIDADE',  color: 0xf97316 },
    quarry:    { seg: 'quarry',   x: 520,  y: 520,  w: 240, h: 160, label: 'PEDREIRA · BRITA',    color: 0xa78bfa },
    sawmill:   { seg: 'sawmill',  x: 1320, y: 520,  w: 240, h: 160, label: 'SERRARIA · MADEIRA',  color: 0x4ade80 },
  };

  if (EXPANDED_MAP) {
    ZONES.port_west = { seg: 'port_west', x: 560, y: 520, w: 240, h: 160, label: 'CAIS FLUVIAL OESTE', color: 0x38bdf8 };
    ZONES.mining_city = { seg: 'mining_city', x: 920, y: 900, w: 240, h: 170, label: 'APOIO · MINERAÇÃO', color: 0xf59e0b };
    ZONES.timber_camp = { seg: 'timber_camp', x: 560, y: 520, w: 240, h: 160, label: 'PÁTIO DE TORAS', color: 0x22c55e };
    ZONES.east_hub = { seg: 'east_hub', x: 960, y: 740, w: 240, h: 160, label: 'POLO LOGÍSTICO LESTE', color: 0x60a5fa };
  }

  FARM_SITES.forEach((site) => {
    ZONES[site.id] = {
      seg: site.id,
      x: 520,
      y: 390,
      w: 240,
      h: 160,
      label: site.name,
      color: 0xa3e635,
    };
  });

  const ZONE_KEYS = Object.keys(ZONES);

  // Guarda a posição local original de cada zona
  ZONE_KEYS.forEach((k) => {
    ZONES[k].lx = ZONES[k].x;
    ZONES[k].ly = ZONES[k].y;
  });

  // Converte as zonas (locais) para coordenadas de mundo, conforme a posição atual dos segmentos.
  // Pode ser chamada várias vezes (sempre parte da posição local).
  function layoutZones() {
    ZONE_KEYS.forEach((k) => {
      const z = ZONES[k];
      const s = SEGMENTS[z.seg];
      if (!s) return;
      z.x = s.ox + z.lx;
      z.y = s.oy + z.ly;
    });
  }

  // Caminhão: física no eixo traseiro (modelo bicicleta); origem (0,0) = centro do veículo
  const TRUCK = {
    spawn: { x: 1090, y: 1120, heading: 0 },
    wheelbase: 84,
    rearToCenter: 14,
    halfL: 70,
    halfW: 27,
    maxFwd: 420,
    maxRev: 150,
    accel: 340,
    brake: 520,
    revAccel: 220,
    roll: 45,
    drag: 0.35,
    steerLow: 0.56,
    steerHigh: 0.24,
    steerRate: 3.6,
    steerReturn: 4.5,
    exitMaxSpeed: 12,
    door: { x: 36, y: -34 },
  };
  const TRUCK_RADIUS = Math.hypot(TRUCK.halfL, TRUCK.halfW);

  const PLAYER = {
    radius: 13,
    speed: 220,
    enterDist: 56,
  };

  // Prédio da transportadora (na quadra sul-oeste da cidade) e sala interna
  const OFFICE = { x: 530, y: 1050, w: 240, h: 160 };
  const OFFICE_DOOR = { x: OFFICE.x + OFFICE.w / 2, y: OFFICE.y + OFFICE.h + 10, r: 44 };
  const OFFICE_EXIT = { x: OFFICE_DOOR.x, y: OFFICE_DOOR.y + 24 };

  const ROOM = { x: 6000, y: 6000, w: 800, h: 560 };
  const ROOM_WALK = { x0: ROOM.x + 36, y0: ROOM.y + 96, x1: ROOM.x + ROOM.w - 36, y1: ROOM.y + ROOM.h - 36 };
  const ROOM_SPAWNS = [
    { x: ROOM.x + 400, y: ROOM.y + ROOM.h - 70 },
    { x: ROOM.x + 320, y: ROOM.y + ROOM.h - 70 },
    { x: ROOM.x + 480, y: ROOM.y + ROOM.h - 70 },
    { x: ROOM.x + 240, y: ROOM.y + ROOM.h - 70 },
  ];
  const ROOM_EXIT = { x: ROOM.x + 400, y: ROOM.y + ROOM.h - 46, r: 46 };
  const ROOM_PC = { x: ROOM.x + 570, y: ROOM.y + 215, r: 54 };

  const DWELL_TIME = 1.6;
  const ZONE_TOL = 14;
  const COLLISIONS = { truck: true, player: true };

  function toWorld(t, lx, ly) {
    const cos = Math.cos(t.heading);
    const sin = Math.sin(t.heading);
    return { x: t.cx + lx * cos - ly * sin, y: t.cy + lx * sin + ly * cos };
  }

  /* ================= CENA PRINCIPAL ================= */
  class WorldScene extends Phaser.Scene {
    constructor() {
      super('World');
    }

    init() {
      this.seg = SEGMENTS.city;
      this.indoor = false;
      this.state = 'driving';
      this.uiOpen = false;
      this.busy = false;
      this.teleporting = false;
      this.portalCooldown = 0;
      this.noticeCooldown = 0;
      this.hitCooldown = 0;
      this.dwell = 0;
      this.target = null;
      this.stuckTime = 0;
      this.interaction = null;
      this.zoneInside = {};
      this.zoneGfx = {};
      this.beaconKey = null;
      this.paintKey = null;
      this.cargoKey = null;
      this.playerColor = null;
      this.solids = {};
      Object.keys(SEGMENTS).forEach((k) => { this.solids[k] = []; });
      this.inSolids = [];
    }

    create() {
      // Zonas em coordenadas de mundo (depois da dificuldade já estar aplicada)
      layoutZones();

      ART.createTextures(this);

      // Constrói todas as áreas uma única vez
      this.buildCity();
      this.buildBR(SEGMENTS.br1, false);
      this.buildBR(SEGMENTS.br2, true);
      this.buildDistrict(SEGMENTS.district);
      this.buildNewCity(SEGMENTS.newcity, { zone: 'build', eastRoad: EXPANDED_MAP });
      this.buildYard(SEGMENTS.quarry, {
        ground: 'tex-dirt', prop: 'tex-quarry', propX: EXPANDED_MAP ? 520 : 160,
        sign: 'PEDREIRA · BRITA E ROCHA', zone: 'quarry', trees: false, deadWest: true, openWest: true,
        northRoad: EXPANDED_MAP ? { x0: 160, x1: 440 } : null,
      });
      this.buildYard(SEGMENTS.sawmill, {
        ground: 'tex-grass', prop: 'tex-sawmill', propX: 1340,
        sign: 'SERRARIA · MADEIRA', zone: 'sawmill', trees: true, deadWest: false, openEast: true,
        southRoad: EXPANDED_MAP ? { x0: 560, x1: 760 } : null,
      });
      if (EXPANDED_MAP) {
        this.buildBR(SEGMENTS.br3, true);
        this.buildYard(SEGMENTS.port_west, {
          ground: 'tex-concrete', prop: 'tex-warehouse', propX: 220,
          sign: 'CAIS FLUVIAL · CARGAS', zone: 'port_west', trees: false, deadWest: true, openWest: false,
        });
        this.buildNewCity(SEGMENTS.mining_city, {
          zone: 'mining_city',
          title: 'VILA DA MINERAÇÃO\nEM EXPANSÃO',
          sign: '▼ PEDREIRA',
          eastRoad: false,
        });
        this.buildYard(SEGMENTS.timber_camp, {
          ground: 'tex-grass', prop: 'tex-sawmill', propX: 240,
          sign: 'CAMPANHA MADEIREIRA', zone: 'timber_camp', trees: true, deadWest: false, openEast: false,
        });
        this.buildDistrict(SEGMENTS.east_hub, {
          zones: ['east_hub'],
          whLabel: 'ARMAZÉM LESTE',
          logLabel: 'GALPÃO DE DISTRIBUIÇÃO',
          sign: 'POLO LOGÍSTICO ▸',
          seed: 6,
        });
      }
      FARM_SITES.forEach((site) => {
        const farm = SEGMENTS[site.id];
        this.buildFarmEntrance(SEGMENTS[site.br], site.y, site.side, site.name);
        this.buildFarm(farm);
      });
      this.buildIndoor();

      this.createTruck();
      this.createPlayer();
      this.createBeacon();
      this.createInput();

      // Tráfego NPC nas áreas com ruas
      this.traffic = new TC.Traffic(this, SEGMENTS);
      this.blockers = [{ x: this.truck.cx, y: this.truck.cy, r: TRUCK_RADIUS }, { x: 0, y: 0, r: PLAYER.radius }];

      const cam = this.cameras.main;
      this.setSegment(SEGMENTS.city);
      this.refreshTruckLook();
      this.syncVisuals();
      cam.centerOn(this.truck.cx, this.truck.cy);
      cam.startFollow(this.truckView, true, 0.08, 0.08);
      cam.fadeIn(350, 0, 0, 0);

      this.scale.on('resize', () => {
        this.applyZoom();
        if (!this.indoor) this.applyBounds();
      });

      TC.ui.setDriving(true);
      TC.ui.banner(this.seg.name, this.seg.sub);
    }

    hasPersonalTruck() {
      return !STORE.data || STORE.data.hasTruck !== false;
    }

    isSharedTruckMode() {
      return !!(TC.multiplayer && TC.multiplayer.isSharedTruck && TC.multiplayer.isSharedTruck());
    }

    applySharedTruckSnapshot(st) {
      const t = this.truck;
      // As coordenadas são sempre copiadas (cada segmento tem seu próprio espaço de mundo,
      // então o caminhão remoto em outra área continua consistente quando você chegar lá).
      t.seg = st.seg || this.seg.id;
      t.cx = typeof st.cx === 'number' ? st.cx : t.cx;
      t.cy = typeof st.cy === 'number' ? st.cy : t.cy;
      t.heading = typeof st.heading === 'number' ? st.heading : t.heading;
      t.rx = typeof st.rx === 'number' ? st.rx : (t.cx - Math.cos(t.heading) * TRUCK.rearToCenter);
      t.ry = typeof st.ry === 'number' ? st.ry : (t.cy - Math.sin(t.heading) * TRUCK.rearToCenter);
      t.speed = typeof st.speed === 'number' ? st.speed : 0;
      t.steer = typeof st.steer === 'number' ? st.steer : 0;
      t.brakeLights = !!st.brakeLights;
      if (st.paint && STORE.data && STORE.data.paint !== st.paint) {
        STORE.data.paint = st.paint;
      }
      if (typeof st.condition === 'number' && STORE.data) {
        STORE.data.condition = st.condition;
      }
    }

    // Zoom responsivo: mantém a mesma área visível no celular e no computador
    applyZoom() {
      const base = Math.min(this.scale.width / 1180, this.scale.height / 740);
      const factor = this.indoor ? 1.18 : 1;
      this.cameras.main.setZoom(clamp(base * factor, 0.55, 1.35));
    }

    // Limites da câmera incluem margem extra (padX/padY) para nunca mostrar o vazio fora do mapa
    applyBounds() {
      const s = this.seg;
      this.cameras.main.setBounds(s.ox - s.padX, s.oy - s.padY, s.w + 2 * s.padX, s.h + 2 * s.padY);
    }

    // Troca a área ATUAL da câmera/jogador. Não mexe no segmento do caminhão
    // (quem move o caminhão de área é startTeleport, ou o snapshot do multiplayer).
    setSegment(seg) {
      this.seg = seg;
      this.indoor = false;
      this.applyBounds();
      this.applyZoom();
      this.setBeacon(this.beaconKey);
    }

    addSolid(list, x, y, w, h) {
      list.push({ x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: Math.hypot(w, h) / 2 });
    }

    addSign(x, y, text, bg) {
      this.add
        .text(x, y, text, {
          fontFamily: 'monospace',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#ffffff',
          backgroundColor: bg || '#1d4ed8',
          padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5)
        .setDepth(14);
    }

    makeZone(key) {
      const z = ZONES[key];
      const gfx = this.add.graphics().setDepth(3);
      this.zoneGfx[key] = gfx;
      this.drawZone(key, false);
      this.add
        .text(z.x + z.w / 2, z.y + z.h / 2, z.label, {
          fontFamily: 'monospace',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#ffffff',
          align: 'center',
        })
        .setOrigin(0.5)
        .setDepth(4)
        .setAlpha(0.9);
    }

    drawZone(key, active) {
      const z = ZONES[key];
      const g = this.zoneGfx[key];
      if (!g) return;
      g.clear();
      g.fillStyle(z.color, active ? 0.42 : 0.22);
      g.fillRect(z.x, z.y, z.w, z.h);
      g.lineStyle(active ? 5 : 3, z.color, active ? 1 : 0.85);
      g.strokeRect(z.x, z.y, z.w, z.h);
    }

    /* ---------------- CIDADE ---------------- */
    buildCity() {
      const S = SEGMENTS.city;
      const sol = this.solids.city;
      const W = S.w, H = S.h;
      const rw = CFG.city.roadW;
      const x1 = 500, x2 = 1700;
      const y1 = 300, y2 = 1300;
      const vx = [x1, x1 + rw, x2, x2 + rw];
      const hy = [y1, y1 + rw, y2, y2 + rw];

      // gramado em volta (cobre a margem extra da câmera) + quarteirões de calçada
      this.add.tileSprite(S.ox - S.padX, S.oy - S.padY, W + 2 * S.padX, H + 2 * S.padY, 'tex-grass').setOrigin(0).setDepth(0);

      const blocks = [
        [0, 0, vx[0], hy[0]], [vx[1], 0, vx[2] - vx[1], hy[0]], [vx[3], 0, W - vx[3], hy[0]],
        [0, hy[1], vx[0], hy[2] - hy[1]], [vx[1], hy[1], vx[2] - vx[1], hy[2] - hy[1]], [vx[3], hy[1], W - vx[3], hy[2] - hy[1]],
        [0, hy[3], vx[0], H - hy[3]], [vx[1], hy[3], vx[2] - vx[1], H - hy[3]], [vx[3], hy[3], W - vx[3], H - hy[3]],
      ];
      blocks.forEach((b) => {
        if (b[2] > 0 && b[3] > 0) this.add.tileSprite(b[0], b[1], b[2], b[3], 'tex-sidewalk').setOrigin(0).setDepth(0.5);
      });

      // avenidas principais + saídas em CRUZ (Norte, Sul, Oeste, Leste)
      this.add.tileSprite(x1, 0, rw, H, 'tex-asphalt').setOrigin(0).setDepth(1);
      this.add.tileSprite(x2, 0, rw, H, 'tex-asphalt').setOrigin(0).setDepth(1);
      this.add.tileSprite(0, y1, W, rw, 'tex-asphalt').setOrigin(0).setDepth(1);
      this.add.tileSprite(0, y2, W, rw, 'tex-asphalt').setOrigin(0).setDepth(1);
      // saída norte -> BR-116 Norte
      this.add.tileSprite(1100, 0, rw, y1, 'tex-asphalt').setOrigin(0).setDepth(1);
      // saída sul -> BR-116 Sul
      this.add.tileSprite(1100, hy[3], rw, H - hy[3], 'tex-asphalt').setOrigin(0).setDepth(1);
      // saída oeste -> Pedreira
      this.add.tileSprite(0, 800, x1, rw, 'tex-asphalt').setOrigin(0).setDepth(1);
      // saída leste -> Serraria
      this.add.tileSprite(vx[3], 800, W - vx[3], rw, 'tex-asphalt').setOrigin(0).setDepth(1);

      const g = this.add.graphics().setDepth(2);
      const vSegs = [[0, y1], [hy[1], y2 - hy[1]], [hy[3], H - hy[3]]];
      const hSegs = [[0, x1], [vx[1], x2 - vx[1]], [vx[3], W - vx[3]]];

      // faixas tracejadas amarelas no eixo das pistas
      g.fillStyle(0xe8d44d, 1);
      [x1 + rw / 2, x2 + rw / 2].forEach((cx) => {
        vSegs.forEach(([sy, len]) => {
          for (let y = sy + 20; y < sy + len - 20; y += 80) g.fillRect(cx - 2, y, 4, 40);
        });
      });
      for (let y = 20; y < y1 - 20; y += 80) g.fillRect(1198, y, 4, 40);
      for (let y = hy[3] + 20; y < H - 20; y += 80) g.fillRect(1198, y, 4, 40);

      [y1 + rw / 2, y2 + rw / 2].forEach((cy) => {
        hSegs.forEach(([sx, len]) => {
          for (let x = sx + 20; x < sx + len - 20; x += 80) g.fillRect(x, cy - 2, 40, 4);
        });
      });
      for (let x = 20; x < x1 - 20; x += 80) g.fillRect(x, 898, 40, 4);
      for (let x = vx[3] + 20; x < W - 20; x += 80) g.fillRect(x, 898, 40, 4);

      // linhas brancas de bordo (evitam os cruzamentos)
      g.fillStyle(0xf2f2f2, 0.75);
      [x1, x2].forEach((rx) => {
        vSegs.forEach(([sy, len]) => {
          g.fillRect(rx + 6, sy, 3, len);
          g.fillRect(rx + rw - 9, sy, 3, len);
        });
      });
      for (let y = 0; y < y1; y += 4) { g.fillRect(1106, y, 3, 2); g.fillRect(1291, y, 3, 2); }
      for (let y = hy[3]; y < H; y += 4) { g.fillRect(1106, y, 3, 2); g.fillRect(1291, y, 3, 2); }

      [y1, y2].forEach((ry) => {
        hSegs.forEach(([sx, len]) => {
          g.fillRect(sx, ry + 6, len, 3);
          g.fillRect(sx, ry + rw - 9, len, 3);
        });
      });
      for (let x = 0; x < x1; x += 4) { g.fillRect(x, 806, 2, 3); g.fillRect(x, 991, 2, 3); }
      for (let x = vx[3]; x < W; x += 4) { g.fillRect(x, 806, 2, 3); g.fillRect(x, 991, 2, 3); }

      // faixas de pedestres nos cruzamentos principais
      g.fillStyle(0xf2f2f2, 0.9);
      [x1, x2].forEach((rx) => {
        [y1, y2].forEach((ry) => {
          for (let i = 16; i < rw - 12; i += 24) {
            g.fillRect(rx + i, ry - 26, 12, 20);
            g.fillRect(rx + i, ry + rw + 6, 12, 20);
          }
        });
      });

      this.makeZone('cargo');
      this.makeZone('market');

      // Prédio da Transportadora (com porta frontal e placa)
      this.add.image(OFFICE.x, OFFICE.y, 'tex-office').setOrigin(0).setDepth(4);
      this.addSolid(sol, OFFICE.x, OFFICE.y, OFFICE.w, OFFICE.h);
      this.add
        .text(OFFICE.x + OFFICE.w / 2, OFFICE.y + 42, 'TRANSPORTADORA', {
          fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#ffffff',
          backgroundColor: '#1b365d', padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5).setDepth(5);
      // tapete / degrau da porta
      this.add.rectangle(OFFICE_DOOR.x, OFFICE_DOOR.y - 4, 42, 10, 0x334155).setDepth(4.5);

      // prédios e árvores nos quarteirões (evitam zonas, escritório e saídas)
      const rnd = ART.mulberry32(1);
      const bldg = (x, y, w, h) => {
        this.add.image(x, y, 'tex-bldg').setOrigin(0).setDisplaySize(w, h).setDepth(4);
        this.addSolid(sol, x, y, w, h);
      };
      const tree = (x, y) => {
        this.add.image(x, y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
        this.addSolid(sol, x - 17, y - 17, 34, 34);
      };

      // quarteirão central: galpão de carga ao sul-leste, prédios ao norte/oeste
      bldg(780, 560, 220, 150);
      bldg(1340, 560, 220, 150);
      bldg(780, 1040, 200, 150);
      this.add.image(1330, 1215, 'tex-warehouse').setOrigin(0).setDepth(4);
      this.addSolid(sol, 1330, 1215, 432, 272);
      this.add
        .text(1546, 1320, 'EXPEDIÇÃO', {
          fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ffffff',
          stroke: '#1d2733', strokeThickness: 3,
        })
        .setOrigin(0.5).setDepth(5);

      // quarteirões ao redor (respeitando saídas norte/sul/oeste/leste e mercado)
      bldg(110, 60, 220, 160);
      bldg(1940, 60, 220, 160);
      bldg(110, 1520, 220, 160);
      bldg(1940, 1520, 220, 160);
      bldg(1960, 540, 200, 160);

      for (let i = 0; i < 24; i++) {
        const tx = 80 + rnd() * (W - 160);
        const ty = 80 + rnd() * (H - 160);
        const onRoad = (tx > x1 - 45 && tx < vx[1] + 45) || (tx > x2 - 45 && tx < vx[3] + 45)
          || (ty > y1 - 45 && ty < hy[1] + 45) || (ty > y2 - 45 && ty < hy[3] + 45)
          || (tx > 1055 && tx < 1345) || (ty > 755 && ty < 1045);
        if (onRoad) continue;
        if (Math.hypot(tx - (OFFICE.x + OFFICE.w / 2), ty - (OFFICE.y + OFFICE.h / 2)) < 210) continue;
        if (tx > 1280 && tx < 1980 && ty > 1000 && ty < 1520) continue;
        tree(tx, ty);
      }

      // placas indicativas das saídas
      this.addSign(1200, 42, '▲ BR-116 NORTE');
      this.addSign(1200, H - 42, '▼ BR-116 SUL');
      this.addSign(90, 775, '◀ PEDREIRA');
      this.addSign(W - 90, 775, 'SERRARIA ▶');
    }

    /* ---------------- RODOVIA BR-116 ---------------- */
    buildBR(S, south) {
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids[S.id];
      const H = S.h;
      const B = CFG.br;
      const rx = ox + B.roadX;
      const rw = B.roadW;
      const cx = rx + rw / 2;
      const mw = B.medianW;
      const sw = B.shoulderW;

      // gramado em volta (cobre a margem extra da câmera)
      this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, H + 2 * S.padY, 'tex-grass').setOrigin(0).setDepth(0);

      // acostamentos + pista dupla + canteiro central
      this.add.tileSprite(rx - sw, oy, rw + sw * 2, H, 'tex-shoulder').setOrigin(0).setDepth(0.8);
      this.add.tileSprite(rx, oy, rw, H, 'tex-asphalt').setOrigin(0).setDepth(1);
      this.add.tileSprite(cx - mw / 2, oy, mw, H, 'tex-median').setOrigin(0).setDepth(2.2);

      const g = this.add.graphics().setDepth(2.5);
      // linhas contínuas junto ao canteiro e tracejadas nas faixas de rolamento
      g.fillStyle(0xe8d44d, 1);
      g.fillRect(cx - mw / 2 - 5, oy, 3, H);
      g.fillRect(cx + mw / 2 + 2, oy, 3, H);
      for (let y = 40; y < H - 40; y += 90) {
        g.fillRect(rx + rw * 0.25 - 2, oy + y, 4, 42);
        g.fillRect(rx + rw * 0.75 - 2, oy + y, 4, 42);
      }
      // linhas brancas externas da pista
      g.fillStyle(0xf2f2f2, 0.85);
      g.fillRect(rx + 6, oy, 3, H);
      g.fillRect(rx + rw - 9, oy, 3, H);

      // defensas metálicas contínuas nas laterais da rodovia (com aberturas nas entradas de sítio)
      this.addGuardrail(sol, rx - sw - 12, oy, H, S, 'W');
      this.addGuardrail(sol, rx + rw + sw, oy, H, S, 'E');

      // marcos quilométricos, escudos BR-116 e pórticos aéreos
      for (let y = 500; y < H; y += 800) {
        const km = (south ? 120 : 40) + Math.round(y / 200);
        this.add.image(rx - sw - 26, oy + y, 'tex-marker').setDepth(6);
        this.add
          .text(rx - sw - 26, oy + y, String(km), { fontFamily: 'monospace', fontSize: '9px', fontStyle: 'bold', color: '#111111' })
          .setOrigin(0.5).setDepth(7);
        if (y % 1600 === 500) this.addShield(rx + rw + sw + 34, oy + y);
      }

      if (!south) {
        this.addGantry(S, 750, '▲ DISTRITO INDUSTRIAL · PORTO SECO');
        this.addGantry(S, H - 550, '▼ TRUCK CITY');
      } else {
        this.addGantry(S, 550, '▲ TRUCK CITY');
        this.addGantry(S, H - 750, '▼ NOVA CIDADE (EM OBRAS)');
      }

      // árvores ao longo das margens da rodovia (não bloqueiam as entradas de sítio)
      const rnd = ART.mulberry32(south ? 202 : 101);
      for (let y = 120; y < H - 100; y += 150) {
        const lx = rx - sw - 85 - rnd() * 340;
        const rtx = rx + rw + sw + 85 + rnd() * 340;
        if (!this.isFarmEntranceOpen(S, 'W', y)) {
          this.add.image(lx, oy + y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
          this.addSolid(sol, lx - 17, oy + y - 17, 34, 34);
        }
        if (!this.isFarmEntranceOpen(S, 'E', y + 60)) {
          this.add.image(rtx, oy + y + 60, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
          this.addSolid(sol, rtx - 17, oy + y + 43, 34, 34);
        }
      }
    }

    addGuardrail(sol, solidX, roadTop, roadH, S, side) {
      const openings = FARM_SITES
        .filter((site) => site.br === S.id && site.side === side)
        .map((site) => ({ start: site.y - 230, end: site.y + 230 }))
        .sort((a, b) => a.start - b.start);

      let cursor = 0;
      const pushSegment = (from, to) => {
        const len = to - from;
        if (len <= 24) return;
        this.add.tileSprite(solidX, roadTop + from, 12, len, 'tex-guardrail').setOrigin(0).setDepth(6);
        this.addSolid(sol, solidX, roadTop + from, 12, len);
      };

      openings.forEach((op) => {
        pushSegment(cursor, op.start);
        cursor = Math.max(cursor, op.end);
      });
      pushSegment(cursor, roadH);
    }

    // true se o ponto (y local) está dentro (ou colado) na abertura de um sítio daquele lado
    isFarmEntranceOpen(S, side, y) {
      return FARM_SITES.some((site) =>
        site.br === S.id && site.side === side && Math.abs(y - site.y) <= 260
      );
    }

    addShield(x, y) {
      this.add.rectangle(x, y, 46, 54, 0xf2c200).setStrokeStyle(3, 0x111111).setDepth(6);
      this.add
        .text(x, y, 'BR\n116', { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#111111', align: 'center' })
        .setOrigin(0.5).setDepth(7);
    }

    // Pórtico sobre a pista (fica acima do caminhão)
    addGantry(S, y, text) {
      const B = CFG.br;
      const x0 = S.ox + B.roadX - 36;
      const w = B.roadW + 72;
      const cx = S.ox + B.roadX + B.roadW / 2;
      const g = this.add.graphics().setDepth(15);
      g.fillStyle(0x000000, 0.22);
      g.fillRect(x0 + 10, y + 16, w, 18);
      g.fillStyle(0x4a5059, 1);
      g.fillRect(x0, y, w, 14);
      g.fillStyle(0x2f343a, 1);
      g.fillRect(x0 - 8, y - 8, 26, 30);
      g.fillRect(x0 + w - 18, y - 8, 26, 30);
      g.fillStyle(0x0b6b3a, 0.96);
      g.fillRect(cx - 190, y - 36, 380, 52);
      g.lineStyle(3, 0xffffff, 1);
      g.strokeRect(cx - 188, y - 34, 376, 48);
      this.add
        .text(cx, y - 10, text, { fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0.5).setDepth(16);
    }

    /* ---------------- DISTRITO INDUSTRIAL (e Polo Logístico Leste) ---------------- */
    buildDistrict(S, opts) {
      S = S || SEGMENTS.district;
      const o = Object.assign({
        zones: ['warehouse', 'port'],
        whLabel: 'ARMAZÉM CENTRAL',
        logLabel: 'GALPÃO LOGÍSTICO',
        sign: 'DISTRITO INDUSTRIAL ▸',
        seed: 5,
      }, opts || {});
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids[S.id];
      const rnd = ART.mulberry32(o.seed);

      // gramado externo + pátio de concreto
      this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, S.h + 2 * S.padY, 'tex-grass').setOrigin(0).setDepth(0);
      this.add.tileSprite(ox, oy, S.w, S.h, 'tex-concrete').setOrigin(0).setDepth(0.2);

      // ruas: entrada (norte) e via do pátio
      this.add.tileSprite(ox + 700, oy, 200, 520, 'tex-asphalt').setOrigin(0).setDepth(1);
      this.add.tileSprite(ox + 80, oy + 500, 1440, 220, 'tex-asphalt').setOrigin(0).setDepth(1);

      // marcações
      const g = this.add.graphics().setDepth(2);
      g.fillStyle(0xe8d44d, 1);
      for (let y = 0; y < 500; y += 80) g.fillRect(ox + 798, oy + y, 4, 40);
      for (let x = 80; x < 1520; x += 80) {
        if (x + 40 > 700 && x < 900) continue;
        g.fillRect(ox + x, oy + 608, 40, 4);
      }
      g.fillStyle(0xf2f2f2, 0.8);
      g.fillRect(ox + 706, oy, 4, 500);
      g.fillRect(ox + 890, oy, 4, 500);
      g.fillRect(ox + 80, oy + 506, 620, 4);
      g.fillRect(ox + 900, oy + 506, 620, 4);
      g.fillRect(ox + 80, oy + 710, 1440, 4);
      // perímetro
      g.lineStyle(10, 0x3b3f45, 1);
      g.strokeRect(ox + 5, oy + 5, S.w - 10, S.h - 10);

      o.zones.forEach((k) => this.makeZone(k));

      const label = (x, y, txt) => this.add
        .text(x, y, txt, {
          fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: '#ffffff',
          stroke: '#1d2733', strokeThickness: 4,
        })
        .setOrigin(0.5).setDepth(5).setAlpha(0.95);

      // Armazém
      this.add.image(ox + 130, oy + 930, 'tex-warehouse').setOrigin(0).setDepth(4);
      this.addSolid(sol, ox + 130, oy + 930, 432, 272);
      label(ox + 346, oy + 1040, o.whLabel);

      // Galpão logístico (decoração)
      this.add.image(ox + 1040, oy + 110, 'tex-warehouse').setOrigin(0).setDepth(4);
      this.addSolid(sol, ox + 1040, oy + 110, 432, 272);
      label(ox + 1256, oy + 220, o.logLabel);

      // Terminal (pilhas de contêineres) e blocos de contêineres
      const gc = this.add.graphics().setDepth(4);
      const b1 = this.containerBlock(gc, ox + 960, oy + 930, 5, 5, rnd);
      this.addSolid(sol, ox + 960, oy + 930, b1.w, b1.h);
      const b2 = this.containerBlock(gc, ox + 100, oy + 70, 6, 4, rnd);
      this.addSolid(sol, ox + 100, oy + 70, b2.w, b2.h);
      const b3 = this.containerBlock(gc, ox + 100, oy + 300, 6, 4, rnd);
      this.addSolid(sol, ox + 100, oy + 300, b3.w, b3.h);

      this.addSign(ox + 1000, oy + 60, o.sign);

      // árvores no fundo do pátio (corredor de chegada x 620..980 fica livre)
      [[150, 1450], [400, 1520], [560, 1450], [1000, 1530], [1300, 1460], [1500, 1540]].forEach((p) => {
        this.add.image(ox + p[0], oy + p[1], 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
        this.addSolid(sol, ox + p[0] - 17, oy + p[1] - 17, 34, 34);
      });
    }

    // Desenha uma pilha de contêineres e devolve suas dimensões
    containerBlock(g, x, y, cols, rows, rnd) {
      const cw = 84, ch = 34, gap = 4;
      const palette = [0xc0392b, 0x2980b9, 0x27ae60, 0xe67e22, 0x8e44ad, 0x16a085, 0xf1c40f, 0x7f8c8d];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = x + c * (cw + gap);
          const cy = y + r * (ch + gap);
          g.fillStyle(0x000000, 0.25);
          g.fillRect(cx + 3, cy + 4, cw, ch);
          g.fillStyle(palette[Math.floor(rnd() * palette.length)], 1);
          g.fillRect(cx, cy, cw, ch);
          g.fillStyle(0x000000, 0.18);
          for (let i = 1; i < 7; i++) g.fillRect(cx + i * 12, cy, 2, ch);
          g.lineStyle(2, 0x000000, 0.35);
          g.strokeRect(cx, cy, cw, ch);
        }
      }
      return { w: cols * (cw + gap), h: rows * (ch + gap) };
    }

    /* ---------------- NOVA CIDADE / VILA DA MINERAÇÃO (zona de construção) ---------------- */
    buildNewCity(S, opts) {
      S = S || SEGMENTS.newcity;
      const o = Object.assign({
        zone: 'build',
        title: 'NOVA CIDADE\nEM CONSTRUÇÃO',
        sign: '▼ BR-116 · TRUCK CITY',
        eastRoad: false,
      }, opts || {});
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids[S.id];
      const Y = (value) => value;

      // terra batida em volta (cobre a margem extra da câmera)
      this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, S.h + 2 * S.padY, 'tex-dirt').setOrigin(0).setDepth(0);

      // ruas: entrada (sul) e via do canteiro
      this.add.tileSprite(ox + 700, oy + Y(700), 200, Y(900), 'tex-asphalt').setOrigin(0).setDepth(1);
      this.add.tileSprite(ox + 60, oy + Y(700), 1480, Y(180), 'tex-asphalt').setOrigin(0).setDepth(1);

      const g = this.add.graphics().setDepth(2);
      // quadras planejadas da futura cidade (linhas de topografia)
      g.lineStyle(3, 0xffffff, 0.14);
      for (let x = 80; x <= 1520; x += 220) g.lineBetween(ox + x, oy + Y(500), ox + x, oy + Y(690));
      for (let x = 780; x <= 1520; x += 190) g.lineBetween(ox + x, oy + Y(20), ox + x, oy + Y(500));
      // marcações das ruas
      g.fillStyle(0xe8d44d, 1);
      for (let x = 60; x < 1540; x += 80) {
        if (x + 40 > 700 && x < 900) continue;
        g.fillRect(ox + x, oy + Y(788), 40, Y(4));
      }
      for (let y = 880; y < 1600; y += 80) g.fillRect(ox + 798, oy + Y(y), 4, Y(40));
      g.fillStyle(0xf2f2f2, 0.8);
      g.fillRect(ox + 706, oy + Y(880), 4, Y(720));
      g.fillRect(ox + 890, oy + Y(880), 4, Y(720));
      g.fillRect(ox + 60, oy + Y(706), 640, Y(4));
      g.fillRect(ox + 900, oy + Y(706), 640, Y(4));

      this.makeZone(o.zone);

      // canteiro de obras (cercado, sólido) com guindastes
      this.add.image(ox + 70, oy + Y(60), 'tex-site').setOrigin(0).setDepth(4);
      this.addSolid(sol, ox + 70, oy + Y(60), 640, Y(420));
      [[250, 220], [520, 330]].forEach((p) => this.add.image(ox + p[0] + 70, oy + Y(p[1] + 60), 'tex-crane').setDepth(15));

      // pilhas de material (areia e brita)
      const m = this.add.graphics().setDepth(4);
      [[1350, 250, 0xd9c07a], [1120, 160, 0xb0aca4]].forEach((p) => {
        m.fillStyle(0x000000, 0.22);
        m.fillEllipse(ox + p[0] + 6, oy + Y(p[1] + 8), 124, Y(124));
        m.fillStyle(p[2], 1);
        m.fillEllipse(ox + p[0], oy + Y(p[1]), 124, Y(124));
        m.fillStyle(0xffffff, 0.2);
        m.fillEllipse(ox + p[0] - 12, oy + Y(p[1] - 12), 60, Y(60));
        this.addSolid(sol, ox + p[0] - 56, oy + Y(p[1] - 56), 112, Y(112));
      });

      this.add
        .text(ox + 1180, oy + Y(420), o.title, {
          fontFamily: 'monospace', fontSize: '24px', fontStyle: 'bold', color: '#ffffff', align: 'center',
          backgroundColor: '#b8431f', padding: { x: 12, y: 8 },
        })
        .setOrigin(0.5).setDepth(6);
      this.addSign(ox + 800, oy + Y(1480), o.sign);
      // saída leste (usada pelo trecho BR-116 Sul 2 no mapa expandido)
      if (o.eastRoad) this.add.tileSprite(ox + 1540, oy + Y(700), 60, Y(180), 'tex-asphalt').setOrigin(0).setDepth(1);
    }

    /* ---------------- PÁTIOS (Pedreira, Serraria, Cais, Campanha) ---------------- */
    buildYard(S, o) {
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids[S.id];

      // terreno (cobre a margem extra da câmera) e estrada
      this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, S.h + 2 * S.padY, o.ground).setOrigin(0).setDepth(0);
      this.add.tileSprite(ox, oy + 300, S.w, 200, 'tex-asphalt').setOrigin(0).setDepth(1);

      // acessos extras (mapa expandido): estrada ao norte e/ou ao sul da via principal
      if (o.northRoad) {
        this.add.tileSprite(ox + o.northRoad.x0, oy, o.northRoad.x1 - o.northRoad.x0, 300, 'tex-asphalt').setOrigin(0).setDepth(1);
      }
      if (o.southRoad) {
        this.add.tileSprite(ox + o.southRoad.x0, oy + 500, o.southRoad.x1 - o.southRoad.x0, S.h - 500, 'tex-asphalt').setOrigin(0).setDepth(1);
      }

      const g = this.add.graphics().setDepth(2);
      g.fillStyle(0xf2f2f2, 0.8);
      g.fillRect(ox, oy + 308, S.w, 3);
      g.fillRect(ox, oy + 489, S.w, 3);
      g.fillStyle(0xe8d44d, 1);
      for (let x = 0; x < S.w; x += 80) g.fillRect(ox + x, oy + 398, 40, 4);

      if (o.northRoad) {
        const nx0 = o.northRoad.x0;
        const nx1 = o.northRoad.x1;
        g.fillStyle(0xf2f2f2, 0.8);
        g.fillRect(ox + nx0 + 6, oy, 3, 300);
        g.fillRect(ox + nx1 - 9, oy, 3, 300);
        g.fillStyle(0xe8d44d, 1);
        for (let y = 0; y < 300; y += 80) g.fillRect(ox + (nx0 + nx1) / 2 - 2, oy + y, 4, 40);
      }
      if (o.southRoad) {
        const sx0 = o.southRoad.x0;
        const sx1 = o.southRoad.x1;
        g.fillStyle(0xf2f2f2, 0.8);
        g.fillRect(ox + sx0 + 6, oy + 500, 3, S.h - 500);
        g.fillRect(ox + sx1 - 9, oy + 500, 3, S.h - 500);
        g.fillStyle(0xe8d44d, 1);
        for (let y = 520; y < S.h - 20; y += 80) g.fillRect(ox + (sx0 + sx1) / 2 - 2, oy + y, 4, 40);
      }

      // cancela listrada no fim da estrada
      const openEnd = EXPANDED_MAP && (o.deadWest ? o.openWest : o.openEast);
      if (!openEnd) {
        const bx = o.deadWest ? ox : ox + S.w - 16;
        for (let i = 0; i < 10; i++) {
          g.fillStyle(i % 2 ? 0xffffff : 0xe74c3c, 1);
          g.fillRect(bx, oy + 300 + i * 20, 16, 20);
        }
      }

      // instalações (pedreira, serraria, armazém) ao norte da estrada.
      // O sólido acompanha o tamanho real da textura (antes era fixo em 700 px).
      const prop = this.add.image(ox + o.propX, oy + 6, o.prop).setOrigin(0).setDepth(4);
      this.addSolid(sol, ox + o.propX, oy, prop.width, Math.min(prop.height + 6, 290));
      this.addSign(ox + o.propX + prop.width / 2, oy + 288, o.sign, '#7a3b12');

      this.makeZone(o.zone);

      if (o.trees) {
        for (let x = 120; x < S.w; x += 240) {
          // não planta árvore em cima da estrada de acesso sul
          if (o.southRoad && x + 17 > o.southRoad.x0 && x - 17 < o.southRoad.x1) continue;
          const ty = oy + 740 + ((x * 7) % 30);
          this.add.image(ox + x, ty, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
          this.addSolid(sol, ox + x - 17, ty - 17, 34, 34);
        }
      }
    }

    /* ---------------- SÍTIOS RURAIS DE TERRA ---------------- */
    buildFarmEntrance(S, y, side, name) {
      const ox = S.ox;
      const oy = S.oy;
      const roadX = CFG.br.roadX;
      const roadW = CFG.br.roadW;
      const rampX = side === 'E' ? ox + roadX + roadW : ox;
      const rampW = side === 'E' ? S.w - (roadX + roadW) : roadX;
      this.add.tileSprite(rampX, oy + y - 230, rampW, 460, 'tex-dirt').setOrigin(0).setDepth(1);
      const g = this.add.graphics().setDepth(2);
      g.fillStyle(0xe8d44d, 1);
      g.fillRect(rampX, oy + y - 2, rampW, 4);
      this.addSign(rampX + rampW / 2, oy + y - 260, 'ENTRADA · ' + name);
    }

    buildFarm(S) {
      const ox = S.ox;
      const oy = S.oy;
      const w = S.w;
      const h = S.h;
      const sol = this.solids[S.id];

      this.add.tileSprite(ox - 80, oy - 80, w + 160, h + 160, 'tex-dirt').setOrigin(0).setDepth(0);
      this.add.tileSprite(ox + 80, oy + 370, w - 160, 260, 'tex-dirt').setOrigin(0).setDepth(1);
      this.add.tileSprite(ox + 80, oy + 680, 520, 230, 'tex-grass').setOrigin(0).setAlpha(0.5).setDepth(0.5);
      this.add.tileSprite(ox + 980, oy + 680, 500, 230, 'tex-grass').setOrigin(0).setAlpha(0.45).setDepth(0.5);

      const g = this.add.graphics().setDepth(2);
      const point = (x, y) => new Phaser.Geom.Point(ox + x, oy + y);

      // Vegetais em canteiros, afastados da estrada e do pátio de manobra.
      [[140, 690], [360, 690], [580, 690]].forEach((plot, index) => {
        const x = plot[0], y = plot[1];
        g.fillStyle(index === 1 ? 0x5d783d : 0x795b39, 1);
        g.fillRoundedRect(ox + x, oy + y, 180, 125, 10);
        g.lineStyle(3, 0xb18a54, 0.9);
        for (let row = 0; row < 5; row++) {
          const ry = y + 20 + row * 22;
          g.lineBetween(ox + x + 12, oy + ry, ox + x + 168, oy + ry);
          for (let col = 0; col < 7; col++) {
            g.fillStyle(index === 1 ? 0x7ba34c : 0x678e43, 1);
            g.fillCircle(ox + x + 24 + col * 21, oy + ry - 5, 5);
          }
        }
      });

      // Casa de madeira com varanda, telhado, porta, janelas e chaminé.
      const houseX = 230, houseY = 105, houseW = 380, houseH = 230;
      g.fillStyle(0x3c2b1e, 0.28);
      g.fillRoundedRect(ox + houseX + 16, oy + houseY + 22, houseW, houseH, 8);
      g.fillStyle(0x8b5a35, 1);
      g.fillRect(ox + houseX + 24, oy + houseY + 85, houseW - 48, 132);
      g.fillStyle(0x6e432b, 1);
      g.fillPoints([point(houseX, houseY + 90), point(houseX + houseW / 2, houseY), point(houseX + houseW, houseY + 90)], true);
      g.lineStyle(5, 0x4c3021, 1);
      g.strokePoints([point(houseX, houseY + 90), point(houseX + houseW / 2, houseY), point(houseX + houseW, houseY + 90)], true);
      g.fillStyle(0x6e452b, 1);
      g.fillRect(ox + houseX + 42, oy + houseY + 217, houseW - 84, 34);
      g.fillStyle(0x9b7049, 1);
      for (let post = 0; post < 5; post++) g.fillRect(ox + houseX + 52 + post * 68, oy + houseY + 214, 8, 44);
      g.fillStyle(0x533523, 1);
      g.fillRect(ox + houseX + 176, oy + houseY + 135, 44, 82);
      g.fillStyle(0x84b7c8, 1);
      [[houseX + 68, houseY + 122], [houseX + 264, houseY + 122]].forEach((win) => {
        g.fillRect(ox + win[0], oy + win[1], 58, 52);
        g.lineStyle(5, 0xf0dfbb, 1);
        g.strokeRect(ox + win[0], oy + win[1], 58, 52);
        g.lineBetween(ox + win[0] + 29, oy + win[1], ox + win[0] + 29, oy + win[1] + 52);
        g.lineBetween(ox + win[0], oy + win[1] + 26, ox + win[0] + 58, oy + win[1] + 26);
      });
      g.fillStyle(0x6b4430, 1);
      g.fillRect(ox + houseX + 278, oy + houseY + 22, 24, 58);
      g.fillStyle(0x9c7650, 1);
      for (let plank = 0; plank < 5; plank++) {
        g.lineStyle(2, 0x68462e, 0.8);
        g.lineBetween(ox + houseX + 32, oy + houseY + 102 + plank * 22, ox + houseX + houseW - 32, oy + houseY + 102 + plank * 22);
      }
      this.addSolid(sol, ox + houseX + 24, oy + houseY + 80, houseW - 48, 140);
      this.addSign(ox + houseX + houseW / 2, oy + houseY - 18, 'CASA DO SÍTIO', '#68462e');

      // Celeiro e paiol com telhado metálico, portas duplas e janelão.
      const barnX = 1030, barnY = 130, barnW = 390, barnH = 255;
      g.fillStyle(0x382a20, 0.3);
      g.fillRoundedRect(ox + barnX + 12, oy + barnY + 14, barnW, barnH, 8);
      g.fillStyle(0xa94e37, 1);
      g.fillRect(ox + barnX + 28, oy + barnY + 75, barnW - 56, barnH - 86);
      g.fillStyle(0x743c30, 1);
      g.fillPoints([point(barnX, barnY + 80), point(barnX + barnW / 2, barnY), point(barnX + barnW, barnY + 80)], true);
      g.lineStyle(5, 0x52352b, 1);
      g.strokePoints([point(barnX, barnY + 80), point(barnX + barnW / 2, barnY), point(barnX + barnW, barnY + 80)], true);
      g.fillStyle(0x57372c, 1);
      g.fillRect(ox + barnX + 116, oy + barnY + 137, 156, 108);
      g.lineStyle(5, 0xd4b68d, 1);
      g.strokeRect(ox + barnX + 116, oy + barnY + 137, 156, 108);
      g.lineBetween(ox + barnX + 194, oy + barnY + 137, ox + barnX + 194, oy + barnY + 245);
      g.lineBetween(ox + barnX + 116, oy + barnY + 137, ox + barnX + 194, oy + barnY + 205);
      g.lineBetween(ox + barnX + 272, oy + barnY + 137, ox + barnX + 194, oy + barnY + 205);
      g.fillStyle(0x85afbc, 1);
      g.fillRect(ox + barnX + 48, oy + barnY + 112, 48, 42);
      g.fillRect(ox + barnX + barnW - 96, oy + barnY + 112, 48, 42);
      g.lineStyle(4, 0xe7d2ac, 1);
      g.strokeRect(ox + barnX + 48, oy + barnY + 112, 48, 42);
      g.strokeRect(ox + barnX + barnW - 96, oy + barnY + 112, 48, 42);
      for (let plank = 0; plank < 5; plank++) {
        g.lineStyle(2, 0x773b2d, 0.8);
        g.lineBetween(ox + barnX + 34, oy + barnY + 92 + plank * 28, ox + barnX + barnW - 34, oy + barnY + 92 + plank * 28);
      }
      this.addSolid(sol, ox + barnX + 28, oy + barnY + 70, barnW - 56, barnH - 78);
      this.addSign(ox + barnX + barnW / 2, oy + barnY - 18, 'CELEIRO · PAIOL', '#743c30');

      // Galinheiro baixo cercado e pequeno depósito de ferramentas.
      g.fillStyle(0xc0a276, 1);
      g.fillRect(ox + 730, oy + 125, 150, 125);
      g.fillStyle(0x65513c, 1);
      g.fillPoints([point(710, 130), point(805, 72), point(900, 130)], true);
      g.fillStyle(0x4c3a2a, 1);
      g.fillRect(ox + 782, oy + 188, 42, 62);
      g.lineStyle(3, 0x7f6949, 1);
      for (let x = 710; x <= 900; x += 32) g.lineBetween(ox + x, oy + 250, ox + x, oy + 310);
      g.lineBetween(ox + 710, oy + 250, ox + 900, oy + 250);
      g.lineBetween(ox + 710, oy + 310, ox + 900, oy + 310);
      this.addSolid(sol, ox + 730, oy + 125, 150, 125);

      // Reservatório, lenha, caixas e barris encostados às construções.
      g.fillStyle(0x687d83, 1);
      g.fillRoundedRect(ox + 930, oy + 185, 66, 104, 18);
      g.lineStyle(4, 0xa9bbc0, 1);
      g.strokeRoundedRect(ox + 930, oy + 185, 66, 104, 18);
      g.lineBetween(ox + 934, oy + 216, ox + 992, oy + 216);
      g.lineBetween(ox + 934, oy + 258, ox + 992, oy + 258);
      g.fillStyle(0x795336, 1);
      for (let i = 0; i < 4; i++) {
        g.fillRect(ox + 920 + (i % 2) * 28, oy + 316 + Math.floor(i / 2) * 24, 24, 22);
        g.fillStyle(0x926740, 1);
      }
      [980, 1018].forEach((x) => {
        g.fillStyle(0x7b4b2f, 1);
        g.fillRoundedRect(ox + x, oy + 335, 30, 42, 8);
        g.lineStyle(3, 0xb68b5a, 1);
        g.strokeRoundedRect(ox + x, oy + 335, 30, 42, 8);
      });
      this.addSolid(sol, ox + 930, oy + 185, 66, 104);

      // Árvores e arbustos no perímetro, sem invadir o acesso ou o pátio.
      [[95, 155], [90, 300], [720, 90], [930, 110], [1480, 150], [1490, 320],
        [100, 760], [310, 875], [760, 860], [930, 900], [1480, 760], [1470, 900]].forEach((p) => {
        this.add.image(ox + p[0], oy + p[1], 'tex-tree').setOrigin(0.5, 0.47).setDepth(12);
        this.addSolid(sol, ox + p[0] - 17, oy + p[1] - 17, 34, 34);
      });
      [[660, 300], [690, 325], [900, 760], [940, 780], [1340, 700], [1375, 730]].forEach((p) => {
        g.fillStyle(0x315e35, 1);
        g.fillCircle(ox + p[0], oy + p[1], 22);
        g.fillStyle(0x4b8045, 1);
        g.fillCircle(ox + p[0] - 6, oy + p[1] - 5, 13);
        this.addSolid(sol, ox + p[0] - 15, oy + p[1] - 15, 30, 30);
      });

      // Mourões e travessas apenas no perímetro. Os corredores de entrada/saída (y 340..660)
      // ficam abertos nos dois lados, porque o portal pode estar à esquerda ou à direita.
      g.lineStyle(7, 0x765638, 1);
      [[30, 60, 340], [30, 660, 940], [1570, 60, 340], [1570, 660, 940]].forEach((fence) => {
        const [x, y1, y2] = fence;
        g.lineStyle(7, 0x765638, 1);
        g.lineBetween(ox + x, oy + y1, ox + x, oy + y2);
        g.lineStyle(5, 0x9a754c, 1);
        g.lineBetween(ox + x - 12, oy + y1 + 18, ox + x + 12, oy + y1 + 18);
        g.lineBetween(ox + x - 12, oy + y2 - 18, ox + x + 12, oy + y2 - 18);
      });
      this.addSign(ox + w / 2, oy + 760, S.name);
      this.makeZone(S.id);
    }

    /* ---------------- SALA INTERNA ---------------- */
    buildIndoor() {
      this.add.image(ROOM.x, ROOM.y, 'tex-room').setOrigin(0).setDepth(1);

      const S = (x, y, w, h) => this.addSolid(this.inSolids, ROOM.x + x, ROOM.y + y, w, h);
      S(40, 100, 190, 56);   // estante
      S(250, 100, 44, 50);   // arquivo 1
      S(298, 100, 44, 50);   // arquivo 2
      S(370, 104, 28, 36);   // bebedouro
      S(460, 100, 220, 100); // mesa do computador
      S(716, 104, 40, 40);   // planta
      S(90, 330, 200, 110);  // mesa de reunião
      S(540, 420, 170, 70);  // sofá
      S(570, 350, 110, 50);  // mesa de centro
      S(40, 470, 40, 40);    // planta inferior esquerda
      S(730, 470, 40, 40);   // planta inferior direita

      // brilho sutil da tela do computador
      const glow = this.add
        .rectangle(ROOM.x + 570, ROOM.y + 133, 98, 48, 0x6fb4ff, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(2);
      this.tweens.add({ targets: glow, alpha: 0.2, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    /* ---------------- CAMINHÃO ---------------- */
    createTruck() {
      const T = TRUCK;
      const h = T.spawn.heading;

      this.truck = {
        seg: 'city',
        heading: h,
        speed: 0,
        steer: 0,
        reverseLock: false,
        portalHit: null,
        // O estado físico fica no EIXO TRASEIRO (modelo bicicleta)
        rx: T.spawn.x - Math.cos(h) * T.rearToCenter,
        ry: T.spawn.y - Math.sin(h) * T.rearToCenter,
        cx: T.spawn.x,
        cy: T.spawn.y,
      };

      const c = this.add.container(T.spawn.x, T.spawn.y).setDepth(10);
      const shadow = this.add.rectangle(3, 5, 140, 54, 0x000000, 0.25);
      const g = this.add.graphics();

      // baú
      g.fillStyle(0xc4cad1, 1);
      g.fillRect(-70, -27, 92, 54);
      g.lineStyle(2, 0x6b7480, 1);
      g.strokeRect(-70, -27, 92, 54);

      // rodas traseiras (fixas)
      g.fillStyle(0x0b0b0b, 1);
      g.fillRect(-56, -31, 22, 8);
      g.fillRect(-56, 23, 22, 8);

      this.cargoG = this.add.graphics();  // caixas sobre o baú (quando carregado)
      this.cabG = this.add.graphics();    // cabine (muda de cor com a pintura)

      // lanternas traseiras (acendem ao frear)
      this.tailL = this.add.rectangle(-69, -19, 3, 10, 0x6b0000);
      this.tailR = this.add.rectangle(-69, 19, 3, 10, 0x6b0000);

      // rodas dianteiras: giram conforme o esterço (feedback visual)
      const fx = T.wheelbase / 2;
      this.wheelFL = this.add.rectangle(fx, -27, 22, 8, 0x0b0b0b).setStrokeStyle(1, 0x8a8a8a);
      this.wheelFR = this.add.rectangle(fx, 27, 22, 8, 0x0b0b0b).setStrokeStyle(1, 0x8a8a8a);

      c.add([shadow, g, this.cargoG, this.cabG, this.tailL, this.tailR, this.wheelFL, this.wheelFR]);
      this.truckView = c;
    }

    drawCab(hexStr) {
      const g = this.cabG;
      g.clear();
      const base = Phaser.Display.Color.HexStringToColor(hexStr).color;
      const dark = Phaser.Display.Color.HexStringToColor(hexStr).darken(32).color;
      g.fillStyle(base, 1);
      g.fillRect(24, -25, 46, 50);
      g.lineStyle(2, dark, 1);
      g.strokeRect(24, -25, 46, 50);
      g.fillStyle(0x1b2a3a, 1);
      g.fillRect(52, -20, 12, 40);
      g.fillStyle(0xfff3a0, 1);
      g.fillRect(68, -22, 3, 9);
      g.fillRect(68, 13, 3, 9);
      g.fillStyle(0xffffff, 1);
      g.fillRect(32, -29, 16, 3); // marca da porta do motorista (lado esquerdo)
    }

    drawCargo(contractId) {
      const g = this.cargoG;
      g.clear();
      if (!contractId) return;
      const c = STORE.contract(contractId);
      if (!c) return;
      const fill = Phaser.Display.Color.HexStringToColor(c.color).color;
      const edge = Phaser.Display.Color.HexStringToColor(c.color).darken(32).color;
      for (let r = 0; r < 2; r++) {
        for (let k = 0; k < 3; k++) {
          const x = -64 + k * 28;
          const y = -22 + r * 23;
          g.fillStyle(fill, 1);
          g.fillRect(x, y, 26, 21);
          g.lineStyle(2, edge, 1);
          g.strokeRect(x, y, 26, 21);
        }
      }
    }

    // Atualiza pintura e carga visíveis conforme o estado salvo
    refreshTruckLook() {
      const truckSeg = this.truck.seg || 'city';
      const visibleInSeg = !this.isSharedTruckMode() || (!this.indoor && truckSeg === this.seg.id);
      this.truckView.setVisible(this.hasPersonalTruck() && visibleInSeg);
      const col = STORE.data.paint;
      if (this.paintKey !== col) {
        this.paintKey = col;
        this.drawCab(col);
      }
      const m = STORE.data.mission;
      const key = m && m.stage === 'transit' ? m.id : '';
      if (this.cargoKey !== key) {
        this.cargoKey = key;
        this.drawCargo(key);
      }
      const playerCol = STORE.data.characterColor || '#2d7ff9';
      if (this.playerBody && this.playerColor !== playerCol) {
        this.playerColor = playerCol;
        this.playerBody.setFillStyle(Phaser.Display.Color.HexStringToColor(playerCol).color);
      }
    }

    /* ---------------- PERSONAGEM ---------------- */
    createPlayer() {
      const shadow = this.add.ellipse(2, 3, 24, 22, 0x000000, 0.25);
      const playerColor = STORE.data.characterColor || '#2d7ff9';
      const body = this.add.circle(0, 0, PLAYER.radius, Phaser.Display.Color.HexStringToColor(playerColor).color).setStrokeStyle(2, 0xffffff);
      const nose = this.add.rectangle(9, 0, 8, 4, 0xffffff);
      this.p = this.add.container(0, 0, [shadow, body, nose]).setDepth(20).setVisible(false);
      this.playerBody = body;
      this.playerColor = playerColor;

      this.marker = this.add
        .circle(0, 0, 10, 0xffffff, 0.15)
        .setStrokeStyle(2, 0xffffff)
        .setDepth(5)
        .setVisible(false);
    }

    // Contorno pulsante na zona do objetivo da missão
    createBeacon() {
      this.beacon = this.add
        .rectangle(0, 0, 100, 100, 0xffffff, 0)
        .setStrokeStyle(6, 0xffffff, 1)
        .setDepth(6)
        .setVisible(false);
      this.tweens.add({ targets: this.beacon, alpha: 0.25, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    setBeacon(zoneKey) {
      const zone = zoneKey ? ZONES[zoneKey] : null;
      const k = zone && zone.seg === this.seg.id && !this.indoor ? zoneKey : null;
      if (this.beaconKey === k) return;
      this.beaconKey = k;
      if (!k) {
        this.beacon.setVisible(false);
        return;
      }
      const z = ZONES[k];
      this.beacon.setPosition(z.x + z.w / 2, z.y + z.h / 2).setSize(z.w + 16, z.h + 16).setVisible(true);
    }

    /* ---------------- INPUT ---------------- */
    createInput() {
      const K = Phaser.Input.Keyboard.KeyCodes;
      this.keys = this.input.keyboard.addKeys({
        w: K.W, a: K.A, s: K.S, d: K.D,
        up: K.UP, left: K.LEFT, down: K.DOWN, right: K.RIGHT,
        e: K.E, space: K.SPACE,
      });

      if (this.input.mouse) this.input.mouse.disableContextMenu();

      // Clique (PC) ou toque (celular) no mapa: andar até o ponto
      this.input.on('pointerdown', (pointer) => {
        if (this.state !== 'foot' || this.busy || this.uiOpen || this.teleporting) return;
        if (this.input.hitTestPointer(pointer).some((obj) => obj.getData && obj.getData('remotePlayer'))) return;
        this.setTarget(pointer.worldX, pointer.worldY);
      });
    }

    // Área onde o jogador pode andar (fora ou dentro do escritório)
    walkArea() {
      const R = PLAYER.radius;
      if (this.indoor) {
        return { x0: ROOM_WALK.x0 + R, y0: ROOM_WALK.y0 + R, x1: ROOM_WALK.x1 - R, y1: ROOM_WALK.y1 - R };
      }
      const s = this.seg;
      return { x0: s.ox + R, y0: s.oy + R, x1: s.ox + s.w - R, y1: s.oy + s.h - R };
    }

    setTarget(x, y) {
      const A = this.walkArea();
      this.target = { x: clamp(x, A.x0, A.x1), y: clamp(y, A.y0, A.y1) };
      this.stuckTime = 0;
      this.marker.setPosition(this.target.x, this.target.y).setVisible(true);
    }

    clearTarget() {
      this.target = null;
      this.stuckTime = 0;
      this.marker.setVisible(false);
    }

    readInput() {
      const k = this.keys;
      const m = TC.input;
      const left = k.a.isDown || k.left.isDown || m.left;
      const right = k.d.isDown || k.right.isDown || m.right;
      const up = k.w.isDown || k.up.isDown || m.up;
      const down = k.s.isDown || k.down.isDown || m.down;

      let action = Phaser.Input.Keyboard.JustDown(k.e) || Phaser.Input.Keyboard.JustDown(k.space);
      if (TC.consumeAction()) action = true;

      return {
        left, right, up, down,                                  // para andar a pé
        throttle: up || m.gas ? 1 : 0,                          // para dirigir
        brake: down || m.brake ? 1 : 0,
        steer: clamp((right ? 1 : 0) - (left ? 1 : 0) + m.wheel, -1, 1),
        action,
      };
    }

    /* ---------------- LOOP PRINCIPAL ---------------- */
    update(time, delta) {
      const dt = Math.min(delta / 1000, 0.1);
      TC.ui.update(dt);

      if (this.portalCooldown > 0) this.portalCooldown -= dt;
      if (this.noticeCooldown > 0) this.noticeCooldown -= dt;
      if (this.hitCooldown > 0) this.hitCooldown -= dt;

      const frozen = this.uiOpen || this.busy || this.teleporting;
      let inp = this.readInput(); // sempre lê, para não acumular "teclas pendentes"
      if (frozen) {
        inp = { left: 0, right: 0, up: 0, down: 0, throttle: 0, brake: 0, steer: 0, action: false };
      }

      this.interaction = frozen ? null : this.computeInteraction();

      // durante o fade de teleporte nada se move
      if (this.teleporting) {
        this.positionAction();
        return;
      }

      if (!this.uiOpen && !this.indoor) this.updateTraffic(dt);

      if (this.state === 'driving') {
        this.updateTruck(dt, inp, false);
        if (this.isSharedTruckMode()) {
          TC.multiplayer.pushTruckState({
            seg: this.truck.seg,
            cx: this.truck.cx,
            cy: this.truck.cy,
            rx: this.truck.rx,
            ry: this.truck.ry,
            heading: this.truck.heading,
            speed: this.truck.speed,
            steer: this.truck.steer,
            brakeLights: !!this.truck.brakeLights,
            paint: STORE.data.paint,
            condition: STORE.data.condition,
          });
        }
      } else if (this.isSharedTruckMode()) {
        const st = TC.multiplayer.getTruckState();
        if (st && st.driverId && st.driverId !== TC.multiplayer.getLocalId()) {
          this.applySharedTruckSnapshot(st);
        } else {
          this.updateTruck(dt, { throttle: 0, brake: 0, steer: 0 }, true);
        }
      } else {
        // sem motorista: freio de mão e volante volta ao centro
        this.updateTruck(dt, { throttle: 0, brake: 0, steer: 0 }, true);
      }
      if (this.state !== 'driving' && !frozen) {
        this.updatePlayer(dt, inp);
      }

      if (inp.action) this.handleAction();

      if (!frozen && !this.indoor) this.updateMission(dt);
      this.checkPortal();
      this.refreshTruckLook();
      this.syncVisuals();
      this.updateZonesAndHud();
      this.updateObjectiveUi();
    }

    // Tráfego NPC: os carros freiam para o caminhão (e para o jogador a pé)
    updateTraffic(dt) {
      const t = this.truck;
      const b = this.blockers;
      b[0].x = t.cx;
      b[0].y = t.cy;
      const foot = this.state === 'foot' && !this.indoor;
      if (foot) {
        b[1].x = this.p.x;
        b[1].y = this.p.y;
      }
      this.traffic.update(dt, this.cameras.main.worldView, b, foot ? 2 : 1);
    }

    /* ---------------- FÍSICA DO CAMINHÃO (Ackermann / bicicleta) ---------------- */
    updateTruck(dt, inp, parked) {
      const T = TRUCK;
      const t = this.truck;
      const M = STORE.mods(); // upgrades e condição
      const maxFwd = T.maxFwd * M.maxFwd;
      const accel = T.accel * M.accel;
      const brakeF = T.brake * M.brake;
      let v = t.speed;

      // Área onde o CAMINHÃO está (no modo compartilhado pode ser diferente da área do jogador a pé)
      const seg = SEGMENTS[t.seg] || this.seg;

      const gas = inp.throttle > 0;
      const brk = inp.brake > 0;
      if (!brk) t.reverseLock = false;

      if (parked) {
        v = approach(v, 0, brakeF * 0.8 * dt);
      } else if (gas && !brk) {
        if (v < 0) v = Math.min(0, v + brakeF * dt);                  // freia a ré antes de avançar
        else v += accel * (1 - 0.6 * (v / maxFwd)) * dt;              // aceleração gradual
      } else if (brk && !gas) {
        if (v > 1) {
          v = Math.max(0, v - brakeF * dt);                           // frenagem
          t.reverseLock = true;                                       // evita engatar ré sem querer
        } else if (!t.reverseLock) {
          v -= T.revAccel * dt;                                       // ré
        } else {
          v = approach(v, 0, brakeF * dt);
        }
      } else if (gas && brk) {
        v = approach(v, 0, brakeF * dt);
      } else {
        v = approach(v, 0, (T.roll + Math.abs(v) * T.drag) * dt);     // inércia / atrito
      }

      v = clamp(v, -T.maxRev, maxFwd);

      // Esterço: limitado conforme a velocidade e suavizado
      const speedRatio = clamp(Math.abs(v) / maxFwd, 0, 1);
      const maxSteer = lerp(T.steerLow, T.steerHigh * M.steerHigh, speedRatio);
      const targetSteer = inp.steer * maxSteer;
      const rate = (inp.steer !== 0 ? T.steerRate * M.steerRate : T.steerReturn) * dt;
      t.steer = approach(t.steer, targetSteer, rate);

      const prev = { rx: t.rx, ry: t.ry, heading: t.heading };

      // Rotação SÓ muda com a velocidade (v = 0 -> não gira)
      t.heading += (v / T.wheelbase) * Math.tan(t.steer) * dt;

      // Movimento do eixo traseiro ao longo do heading
      t.rx += Math.cos(t.heading) * v * dt;
      t.ry += Math.sin(t.heading) * v * dt;

      let cx = t.rx + Math.cos(t.heading) * T.rearToCenter;
      let cy = t.ry + Math.sin(t.heading) * T.rearToCenter;

      // Colisão (prédios, árvores, defensas, contêineres e carros NPC): volta ao frame anterior + dano
      if (COLLISIONS.truck && Math.abs(v) > 0.01) {
        const hit = this.truckHit(cx, cy, t.heading, seg);
        if (hit) {
          t.rx = prev.rx;
          t.ry = prev.ry;
          t.heading = prev.heading;
          cx = t.rx + Math.cos(t.heading) * T.rearToCenter;
          cy = t.ry + Math.sin(t.heading) * T.rearToCenter;
          const sp = Math.abs(v);
          v = -v * 0.2; // pequeno "quique" para trás
          // carro NPC já atingido há pouco não causa dano de novo
          const fresh = !hit.car || hit.car.stun <= 0.3;
          if (hit.car) this.traffic.hit(hit.car);
          if (sp > 20 && fresh) this.applyDamage((sp / maxFwd) * (hit.car ? 14 : 12));
        }
      }

      // Limites do segmento: nas ruas que levam a outra área vira PORTAL (teleporte).
      // Durante o cooldown pós-teleporte o portal fica desativado (e o limite do mapa vale),
      // para o caminhão não "vazar" para fora do mapa quando chega virado para uma borda.
      const MG = 80;
      const canPortal = this.state === 'driving' && seg.id === this.seg.id && this.portalCooldown <= 0;
      const hitPortal = canPortal ? this.portalAt(cx, cy) : null;
      t.portalHit = hitPortal;
      if (!hitPortal) {
        const ccx = clamp(cx, seg.ox + MG, seg.ox + seg.w - MG);
        const ccy = clamp(cy, seg.oy + MG, seg.oy + seg.h - MG);
        if (ccx !== cx || ccy !== cy) {
          if (this.state === 'driving' && Math.abs(v) > 60 && this.noticeCooldown <= 0) {
            this.noticeCooldown = 3;
            TC.ui.flash(seg.dead, 2600);
          }
          v *= 0.6;
          t.rx += ccx - cx;
          t.ry += ccy - cy;
          cx = ccx;
          cy = ccy;
        }
      }

      t.speed = v;
      t.cx = cx;
      t.cy = cy;
      t.brakeLights = brk && v > 1;
    }

    // Retângulo girado (caminhão) x retângulos alinhados (SAT em 4 eixos).
    // Testa os sólidos do segmento do caminhão e os carros NPC (só na área atual). Devolve o sólido atingido (ou null).
    truckHit(cx, cy, heading, seg) {
      const hx = TRUCK.halfL;
      const hy = TRUCK.halfW;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      const ac = Math.abs(cos);
      const as = Math.abs(sin);
      const ex = ac * hx + as * hy; // meia-extensão do caminhão no eixo X do mundo
      const ey = as * hx + ac * hy; // ... no eixo Y

      const segId = seg ? seg.id : this.seg.id;
      const lists = [this.solids[segId] || []];
      if (segId === this.seg.id && this.traffic && this.traffic.solids) lists.push(this.traffic.solids);
      for (let n = 0; n < lists.length; n++) {
        const list = lists[n];
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          const dx = s.cx - cx;
          const dy = s.cy - cy;
          const rr = TRUCK_RADIUS + s.r;
          if (dx * dx + dy * dy > rr * rr) continue;       // rejeição rápida
          const hw = s.w / 2;
          const hh = s.h / 2;
          if (Math.abs(dx) >= ex + hw) continue;           // eixo X
          if (Math.abs(dy) >= ey + hh) continue;           // eixo Y
          const du = dx * cos + dy * sin;                   // eixo do caminhão (comprimento)
          if (Math.abs(du) >= hx + (hw * ac + hh * as)) continue;
          const dv = -dx * sin + dy * cos;                  // eixo do caminhão (largura)
          if (Math.abs(dv) >= hy + (hw * as + hh * ac)) continue;
          return s;
        }
      }
      return null;
    }

    applyDamage(dmg) {
      STORE.damage(dmg);
      this.cameras.main.shake(140, 0.004);
      if (this.hitCooldown <= 0) {
        this.hitCooldown = 1.2;
        TC.ui.flash('Colisão! Condição do caminhão: ' + Math.round(STORE.data.condition) + '%', 1800);
      }
    }

    /* ---------------- PORTAIS / TELEPORTE ---------------- */
    // Devolve o portal atingido (ou null) para a posição (centro do caminhão ou do jogador)
    portalAt(cx, cy) {
      const seg = this.seg;
      const MG = 80;
      const lx = cx - seg.ox;
      const ly = cy - seg.oy;
      for (let i = 0; i < PORTALS.length; i++) {
        const p = PORTALS[i];
        if (p.seg !== seg.id) continue;
        let hit = false;
        let lat = 0;
        if (p.edge === 'S') { hit = ly >= seg.h - MG; lat = lx; }
        else if (p.edge === 'N') { hit = ly <= MG; lat = lx; }
        else if (p.edge === 'E') { hit = lx >= seg.w - MG; lat = ly; }
        else { hit = lx <= MG; lat = ly; }
        if (hit && lat >= p.min && lat <= p.max) return p;
      }
      return null;
    }

    checkPortal() {
      const t = this.truck;
      if (this.teleporting || this.busy || this.indoor || this.portalCooldown > 0) return;
      if (this.state === 'driving' && t.portalHit) {
        this.startTeleport(t.portalHit, false);
      } else if (this.state === 'foot') {
        const p = this.portalAt(this.p.x, this.p.y);
        if (p) this.startTeleport(p, true);
      }
    }

    startTeleport(p, fromFoot) {
      this.teleporting = true;
      this.clearTarget();
      TC.ui.resetInputs();
      const cam = this.cameras.main;
      cam.fadeOut(200, 0, 0, 0);

      this.time.delayedCall(230, () => {
        const t = this.truck;
        const from = this.seg;
        const to = SEGMENTS[p.to];
        const sourceX = fromFoot ? this.p.x : t.cx;
        const sourceY = fromFoot ? this.p.y : t.cy;

        // Preserva o ponto lateral usado pelo ator que alcançou o portal.
        const lateralIsX = p.edge === 'N' || p.edge === 'S';
        const lat = lateralIsX ? sourceX - from.ox : sourceY - from.oy;
        const off = clamp(lat - (p.min + p.max) / 2, -p.spread, p.spread);
        let nx = to.ox + p.arrive.x;
        let ny = to.oy + p.arrive.y;
        if (p.arrive.axis === 'x') nx += off;
        else ny += off;

        const hasHeading = typeof p.arrive.heading === 'number';
        // No modo compartilhado, quem atravessa a pé NÃO leva o caminhão junto (ele continua na área antiga).
        const moveTruck = !fromFoot || !this.isSharedTruckMode();

        if (moveTruck) {
          // Dirigindo: mantém o heading (ou usa o do portal). A pé: usa o heading do portal
          // ou a direção de saída da borda, para o caminhão chegar apontado para dentro da área.
          if (hasHeading) t.heading = p.arrive.heading;
          else if (fromFoot) t.heading = EDGE_HEADING[p.edge];
          t.seg = to.id;
          t.cx = nx;
          t.cy = ny;
          t.rx = nx - Math.cos(t.heading) * TRUCK.rearToCenter;
          t.ry = ny - Math.sin(t.heading) * TRUCK.rearToCenter;
        }
        t.portalHit = null;

        this.setSegment(to);
        if (fromFoot) {
          const R = PLAYER.radius;
          let px;
          let py;
          if (moveTruck) {
            // jogador chega ao lado da porta do caminhão (fora da faixa do portal, senão voltaria sozinho)
            const side = toWorld(t, TRUCK.door.x, -(TRUCK.halfW + R + 10));
            px = side.x;
            py = side.y;
          } else {
            px = nx;
            py = ny;
          }
          this.p.setPosition(
            clamp(px, to.ox + R, to.ox + to.w - R),
            clamp(py, to.oy + R, to.oy + to.h - R)
          );
          this.p.rotation = hasHeading ? p.arrive.heading : EDGE_HEADING[p.edge];
        }
        this.syncVisuals();
        const cameraTarget = fromFoot ? this.p : this.truckView;
        cam.stopFollow();
        cam.centerOn(cameraTarget.x, cameraTarget.y);
        cam.startFollow(cameraTarget, true, 0.08, 0.08);
        cam.fadeIn(240, 0, 0, 0);

        this.portalCooldown = 1.5;
        this.teleporting = false;
        TC.ui.banner(to.name, to.sub);
      });
    }

    /* ---------------- MISSÕES ---------------- */
    truckCorners() {
      const hx = TRUCK.halfL;
      const hy = TRUCK.halfW;
      return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map((c) => toWorld(this.truck, c[0], c[1]));
    }

    zoneContains(corners, key) {
      const z = ZONES[key];
      if (!z || z.seg !== this.seg.id) return false;
      // caminhão em outra área (modo compartilhado) nunca está nas zonas desta área
      if ((this.truck.seg || this.seg.id) !== this.seg.id) return false;
      const tol = ZONE_TOL;
      return corners.every(
        (pt) => pt.x >= z.x - tol && pt.x <= z.x + z.w + tol && pt.y >= z.y - tol && pt.y <= z.y + z.h + tol
      );
    }

    updateMission(dt) {
      const m = STORE.data.mission;
      if (!m) {
        this.dwell = 0;
        return;
      }
      const c = STORE.contract(m.id);
      if (!c) {
        this.dwell = 0;
        return;
      }
      const zoneKey = m.stage === 'pickup' ? 'cargo' : c.to;
      const inZone = this.zoneContains(this.truckCorners(), zoneKey);
      const stopped = Math.abs(this.truck.speed) < 6;

      if (m.stage === 'transit') {
        m.timeLeft -= dt;
        STORE.markDirty();
      }

      if (inZone && stopped) this.dwell += dt;
      else this.dwell = Math.max(0, this.dwell - dt * 2);

      if (this.dwell >= DWELL_TIME) {
        this.dwell = 0;
        if (m.stage === 'pickup') {
          m.stage = 'transit';
          m.timeLeft = c.time;
          m.damage = 0;
          if (TC.multiplayer && TC.multiplayer.isSharedMissions && TC.multiplayer.isSharedMissions()) {
            TC.multiplayer.syncMission(m, 'pickup');
          }
          STORE.touch();
          TC.ui.flash('Carga carregada! Siga para ' + STORE.DEST[c.to].name + '.', 3400);
        } else {
          const res = STORE.completeMission();
          if (res) this.showSummary(res);
        }
      }
    }

    showSummary(res) {
      const f = STORE.fmt;
      let html =
        '<div class="sum-card">' +
          '<div class="sum-head">ENTREGA CONCLUÍDA</div>' +
          '<div class="sum-title">' + res.title + '</div><dl>' +
          '<div><dt>Pagamento base</dt><dd>' + f(res.base) + '</dd></div>';
      if (res.bonus) html += '<div class="plus"><dt>Bônus de rapidez</dt><dd>+ ' + f(res.bonus) + '</dd></div>';
      if (res.late) html += '<div class="minus"><dt>Atraso na entrega</dt><dd>- ' + f(res.late) + '</dd></div>';
      if (res.dmg) html += '<div class="minus"><dt>Carga avariada</dt><dd>- ' + f(res.dmg) + '</dd></div>';
      html += '<div class="total"><dt>Total recebido</dt><dd>' + f(res.total) + '</dd></div></dl>';
      if (res.levelUp) html += '<div class="sum-level">Sua transportadora subiu para o nível ' + res.level + '! Novos contratos liberados.</div>';
      html += '<button class="btn primary" data-close>Continuar</button></div>';
      TC.ui.showSummary(html);
    }

    // Seta de navegação para o objetivo (entre áreas, aponta para a saída certa)
    navInfo(zoneKey) {
      const z = ZONES[zoneKey];
      if (!z) return null;
      const ref = this.state === 'driving' ? { x: this.truck.cx, y: this.truck.cy } : { x: this.p.x, y: this.p.y };
      let tx;
      let ty;
      let exit = false;
      if (z.seg === this.seg.id) {
        tx = z.x + z.w / 2;
        ty = z.y + z.h / 2;
      } else {
        const hop = nextHop(this.seg.id, z.seg);
        if (!hop) return null;
        let best = null;
        let bd = Infinity;
        PORTALS.forEach((p) => {
          if (p.seg !== this.seg.id || p.to !== hop) return;
          const pt = portalPoint(p);
          const d = Math.hypot(pt.x - ref.x, pt.y - ref.y);
          if (d < bd) { bd = d; best = pt; }
        });
        if (!best) return null;
        tx = best.x;
        ty = best.y;
        exit = true;
      }
      const dist = Math.hypot(tx - ref.x, ty - ref.y);
      return { angle: Math.atan2(ty - ref.y, tx - ref.x), dist: (exit ? 'Saída ' : '') + fmtDist(dist) };
    }

    updateObjectiveUi() {
      TC.ui.setMoney(Math.round(STORE.data.money).toLocaleString('pt-BR'));

      const m = STORE.data.mission;
      if (!m) {
        TC.ui.setMission(null);
        TC.ui.setNav(null);
        this.setBeacon(null);
        return;
      }
      const c = STORE.contract(m.id);
      if (!c) {
        TC.ui.setMission(null);
        TC.ui.setNav(null);
        this.setBeacon(null);
        return;
      }
      const pickup = m.stage === 'pickup';
      const zoneKey = pickup ? 'cargo' : c.to;
      const dest = STORE.DEST[c.to];

      let time;
      let cls = '';
      if (pickup) {
        time = 'Prazo ' + fmtTime(c.time);
      } else if (m.timeLeft < 0) {
        time = 'ATRASADO ' + fmtTime(-m.timeLeft);
        cls = 'late';
      } else {
        time = fmtTime(m.timeLeft);
        if (m.timeLeft < 20) cls = 'warn';
      }

      TC.ui.setMission({
        title: c.title,
        step: pickup ? '1/2 · Pare na Zona de Carga para carregar' : '2/2 · Entregue em ' + dest.name,
        time: time,
        timeClass: cls,
        progress: this.dwell > 0.05 ? this.dwell / DWELL_TIME : null,
        progressLabel: pickup ? 'Carregando…' : 'Descarregando…',
      });

      if (this.indoor) {
        TC.ui.setNav(null);
        this.setBeacon(null);
      } else {
        TC.ui.setNav(this.navInfo(zoneKey));
        this.setBeacon(zoneKey);
      }
    }

    /* ---------------- PERSONAGEM A PÉ ---------------- */
    updatePlayer(dt, inp) {
      const p = this.p;
      const A = this.walkArea();
      const ox = p.x;
      const oy = p.y;

      let dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      let dy = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
      let step = PLAYER.speed * dt;
      let moving = false;

      if (dx || dy) {
        // teclado/D-pad cancela o "clicar para andar"
        this.clearTarget();
        const len = Math.hypot(dx, dy);
        dx /= len;
        dy /= len;
        moving = true;
      } else if (this.target) {
        const tx = this.target.x - p.x;
        const ty = this.target.y - p.y;
        const dist = Math.hypot(tx, ty);
        if (dist < 4) {
          this.clearTarget();
        } else {
          dx = tx / dist;
          dy = ty / dist;
          step = Math.min(step, dist);
          moving = true;
        }
      }

      if (moving) {
        p.x += dx * step;
        p.y += dy * step;
        p.rotation = Phaser.Math.Angle.RotateTo(p.rotation, Math.atan2(dy, dx), 14 * dt);
      }

      if (!this.indoor) this.pushPlayerOutOfTruck();
      if (COLLISIONS.player) this.collidePlayerSolids();
      p.x = clamp(p.x, A.x0, A.x1);
      p.y = clamp(p.y, A.y0, A.y1);

      // se o alvo está bloqueado (ex.: dentro do caminhão/prédio), desiste
      if (this.target) {
        const moved = Math.hypot(p.x - ox, p.y - oy);
        if (moved < step * 0.3) {
          this.stuckTime += dt;
          if (this.stuckTime > 0.35) this.clearTarget();
        } else {
          this.stuckTime = 0;
        }
      }
    }

    // O personagem não atravessa o caminhão (círculo x retângulo girado)
    pushPlayerOutOfTruck() {
      const t = this.truck;
      const p = this.p;
      // caminhão em outra área (modo compartilhado): nada a empurrar
      if ((t.seg || this.seg.id) !== this.seg.id) return;
      const R = PLAYER.radius;
      const cos = Math.cos(t.heading);
      const sin = Math.sin(t.heading);

      const rx = p.x - t.cx;
      const ry = p.y - t.cy;
      let lx = rx * cos + ry * sin;
      let ly = -rx * sin + ry * cos;

      const hx = TRUCK.halfL;
      const hy = TRUCK.halfW;
      const qx = clamp(lx, -hx, hx);
      const qy = clamp(ly, -hy, hy);
      const ddx = lx - qx;
      const ddy = ly - qy;
      const dist = Math.hypot(ddx, ddy);
      if (dist >= R) return;

      if (dist > 1e-4) {
        const k = (R - dist) / dist;
        lx += ddx * k;
        ly += ddy * k;
      } else {
        const px = hx - Math.abs(lx);
        const py = hy - Math.abs(ly);
        if (px < py) lx = Math.sign(lx || 1) * (hx + R);
        else ly = Math.sign(ly || 1) * (hy + R);
      }

      p.x = t.cx + lx * cos - ly * sin;
      p.y = t.cy + lx * sin + ly * cos;
    }

    // Jogador x objetos sólidos do segmento (ou móveis da sala)
    collidePlayerSolids() {
      const p = this.p;
      const R = PLAYER.radius;
      const list = this.indoor ? this.inSolids : this.solids[this.seg.id];
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const qx = clamp(p.x, s.x, s.x + s.w);
        const qy = clamp(p.y, s.y, s.y + s.h);
        const dx = p.x - qx;
        const dy = p.y - qy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R * R) continue;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const k = (R - d) / d;
          p.x += dx * k;
          p.y += dy * k;
        } else {
          const l = p.x - s.x, r = s.x + s.w - p.x, tp = p.y - s.y, b = s.y + s.h - p.y;
          const m = Math.min(l, r, tp, b);
          if (m === l) p.x = s.x - R;
          else if (m === r) p.x = s.x + s.w + R;
          else if (m === tp) p.y = s.y - R;
          else p.y = s.y + s.h + R;
        }
      }
    }

    /* ---------------- INTERAÇÕES CONTEXTUAIS ---------------- */
    doorWorld() {
      return toWorld(this.truck, TRUCK.door.x, TRUCK.door.y);
    }

    // Decide qual interação está disponível AGORA (ou null = botão oculto)
    computeInteraction() {
      const t = this.truck;
      const p = this.p;

      if (this.state === 'driving') {
        if (Math.abs(t.speed) > TRUCK.exitMaxSpeed) return null; // em movimento: sem botão
        return { id: 'truck-exit', label: 'Sair do Caminhão' };
      }

      const cands = [];
      if (!this.indoor) {
        const truckSeg = this.truck.seg || 'city';
        const sameSegAsTruck = !this.isSharedTruckMode() || truckSeg === this.seg.id;
        if (this.hasPersonalTruck() && sameSegAsTruck) {
          const d = this.doorWorld();
          const canDrive = !this.isSharedTruckMode() || TC.multiplayer.canDriveTruck();
          cands.push({
            id: 'truck-enter',
            label: canDrive ? 'Entrar no Caminhão' : 'Dirigido por ' + TC.multiplayer.getDriverName(),
            x: d.x,
            y: d.y,
            r: PLAYER.enterDist,
          });
        }
        if (this.seg.id === 'city') {
          cands.push({ id: 'office-enter', label: 'Entrar no Prédio', x: OFFICE_DOOR.x, y: OFFICE_DOOR.y, r: OFFICE_DOOR.r });
        }
      } else {
        cands.push({ id: 'pc-use', label: 'Usar Computador', x: ROOM_PC.x, y: ROOM_PC.y, r: ROOM_PC.r });
        cands.push({ id: 'office-exit', label: 'Sair do Prédio', x: ROOM_EXIT.x, y: ROOM_EXIT.y, r: ROOM_EXIT.r });
      }

      let best = null;
      let bestD = Infinity;
      cands.forEach((c) => {
        const d = Phaser.Math.Distance.Between(p.x, p.y, c.x, c.y);
        if (d <= c.r && d < bestD) { best = c; bestD = d; }
      });
      if (!best) return null;
      return { id: best.id, label: best.label };
    }

    // O botão contextual é FIXO no canto inferior direito (CSS). Aqui só liga/desliga.
    positionAction() {
      const it = this.interaction;
      TC.ui.setAction(it ? { label: it.label } : null);
    }

    handleAction() {
      const it = this.interaction;
      if (it) { this.perform(it.id); return; }
      if (this.state === 'driving') TC.ui.flash('Reduza a velocidade para sair do caminhão.');
      else if (this.indoor) TC.ui.flash('Aproxime-se do computador ou da porta.');
      else TC.ui.flash('Chegue perto da porta do caminhão ou do escritório.');
    }

    perform(id) {
      switch (id) {
        case 'truck-exit': this.tryExit(); break;
        case 'truck-enter': this.tryEnter(); break;
        case 'office-enter': this.enterBuilding(); break;
        case 'office-exit': this.exitBuilding(); break;
        case 'pc-use': this.openComputer(); break;
        default: break;
      }
    }

    /* ---------------- ENTRAR / SAIR DO CAMINHÃO ---------------- */
    tryExit() {
      const t = this.truck;
      if (Math.abs(t.speed) > TRUCK.exitMaxSpeed) {
        TC.ui.flash('Reduza a velocidade para sair do caminhão.');
        return;
      }
      const R = PLAYER.radius;
      const A = this.walkArea();
      const pos = toWorld(t, TRUCK.door.x, -(TRUCK.halfW + R + 10));
      this.p.setPosition(clamp(pos.x, A.x0, A.x1), clamp(pos.y, A.y0, A.y1));
      this.p.rotation = t.heading - Math.PI / 2; // olhando para fora da porta
      this.p.setVisible(true);

      this.state = 'foot';
      this.clearTarget();
      this.cameras.main.startFollow(this.p, true, 0.08, 0.08);
      TC.ui.setDriving(false);
      // libera o caminhão para outros jogadores (se o módulo multiplayer oferecer a função)
      if (this.isSharedTruckMode() && TC.multiplayer.releaseTruck) TC.multiplayer.releaseTruck();
    }

    tryEnter() {
      if (!this.hasPersonalTruck()) {
        TC.ui.flash('Compre seu caminhão pessoal na loja do escritório.');
        return;
      }
      if (this.isSharedTruckMode() && !TC.multiplayer.claimTruck()) {
        TC.ui.flash('O caminhão já está sendo dirigido por ' + TC.multiplayer.getDriverName() + '.');
        return;
      }
      this.state = 'driving';
      this.p.setVisible(false);
      this.clearTarget();
      this.cameras.main.startFollow(this.truckView, true, 0.08, 0.08);
      TC.ui.setDriving(true);
    }

    /* ---------------- ESCRITÓRIO: ENTRAR / SAIR (fade) ---------------- */
    enterBuilding() {
      this.busy = true;
      this.clearTarget();
      const cam = this.cameras.main;
      cam.fadeOut(220, 0, 0, 0);
      this.time.delayedCall(240, () => {
        this.indoor = true;
        const slot = TC.multiplayer && TC.multiplayer.getSpawnIndex
          ? clamp(TC.multiplayer.getSpawnIndex(), 0, ROOM_SPAWNS.length - 1)
          : 0;
        this.p.setPosition(ROOM_SPAWNS[slot].x, ROOM_SPAWNS[slot].y);
        this.p.rotation = -Math.PI / 2; // entrou olhando para o fundo da sala
        cam.stopFollow();
        cam.removeBounds();
        cam.setBackgroundColor('#0d1117');
        this.applyZoom();
        // sem isto a câmera ficava parada na cidade e a sala (em 6000,6000) não aparecia
        cam.centerOn(ROOM.x + ROOM.w / 2, ROOM.y + ROOM.h / 2);
        TC.ui.resetInputs();
        cam.fadeIn(260, 0, 0, 0);
        this.busy = false;
      });
    }

    exitBuilding() {
      this.busy = true;
      this.clearTarget();
      const cam = this.cameras.main;
      cam.fadeOut(220, 0, 0, 0);
      this.time.delayedCall(240, () => {
        this.indoor = false;
        this.p.setPosition(OFFICE_EXIT.x, OFFICE_EXIT.y);
        this.p.rotation = Math.PI / 2; // saiu olhando para a rua
        cam.setBackgroundColor('#1d2b20');
        this.applyBounds();
        this.applyZoom();
        cam.centerOn(this.p.x, this.p.y);
        cam.startFollow(this.p, true, 0.08, 0.08);
        TC.ui.resetInputs();
        cam.fadeIn(260, 0, 0, 0);
        this.busy = false;
      });
    }

    /* ---------------- COMPUTADOR ---------------- */
    openComputer() {
      this.uiOpen = true;
      this.clearTarget();
      this.input.keyboard.enabled = false; // WASD/E não mexem no jogo enquanto o sistema está aberto
      TC.ui.resetInputs();
      const before = STORE.data.mission ? STORE.data.mission.id : null;
      TC.pc.open(() => {
        this.uiOpen = false;
        this.input.keyboard.enabled = true;
        this.input.keyboard.resetKeys();
        TC.consumeAction();
        this.refreshTruckLook();
        const after = STORE.data.mission ? STORE.data.mission.id : null;
        if (!before && after) TC.ui.flash('Contrato aceito! Vá até a Zona de Carga (amarela).', 3400);
        else if (before && !after) TC.ui.flash('Contrato cancelado.', 2000);
      });
    }

    /* ---------------- VISUAL / HUD ---------------- */
    syncVisuals() {
      const t = this.truck;
      this.truckView.setPosition(t.cx, t.cy).setRotation(t.heading);

      // rodas dianteiras mostram para onde está esterçando
      this.wheelFL.rotation = t.steer;
      this.wheelFR.rotation = t.steer;

      const tail = t.brakeLights ? 0xff2a2a : 0x6b0000;
      this.tailL.setFillStyle(tail);
      this.tailR.setFillStyle(tail);
    }

    updateZonesAndHud() {
      const t = this.truck;
      const corners = this.truckCorners();

      let status = '';
      ZONE_KEYS.forEach((key) => {
        const inside = this.zoneContains(corners, key);
        if (inside !== !!this.zoneInside[key]) {
          this.zoneInside[key] = inside;
          this.drawZone(key, inside);
        }
        if (inside) {
          status = (Math.abs(t.speed) < 5 ? 'ESTACIONADO: ' : 'Na ') + ZONES[key].label;
        }
      });

      let line;
      if (this.indoor) {
        line = 'Escritório';
        status = '';
      } else if (this.state === 'driving') {
        const kmh = Math.round(Math.abs(t.speed) / 4);
        const gear = t.speed < -1 ? 'R' : Math.abs(t.speed) < 1 ? 'N' : 'D';
        const steerDeg = Math.round(Phaser.Math.RadToDeg(t.steer));
        const cond = Math.round(STORE.data.condition);
        line = (this.seg.id === 'city' ? '' : this.seg.name + ' · ') + kmh + ' km/h · ' + gear + ' · ' + steerDeg + '°';
        if (cond < 60) line += ' · Cond. ' + cond + '%';
      } else {
        line = this.seg.id === 'city' ? 'A pé' : 'A pé · ' + this.seg.name;
      }
      TC.ui.setHud(line, status);

      this.positionAction();
    }
  }

  /* ================= INICIALIZAÇÃO ================= */
  TC.startGame = function () {
    configureMapForDifficulty(TC.difficulty && TC.difficulty.id);
    new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game-container',
      backgroundColor: '#1d2b20',
      scale: {
        mode: Phaser.Scale.RESIZE,
        width: '100%',
        height: '100%',
      },
      input: { activePointers: 3 },
      scene: [WorldScene],
    });
  };
})();
