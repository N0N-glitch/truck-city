/* ============================================================
   TRUCK CITY - game.js  (Fase 4A)
   Mantém a lógica das Fases 1 a 3 (física Ackermann, controles, tap-to-move,
   escritório, missões, economia, botão contextual fixo) e adiciona:
   - cidade com saídas em CRUZ (norte, sul, oeste, leste)
   - BR-116 Norte até a Nova Cidade (zona de construção)
   - Estrada da Pedreira (oeste) e Estrada da Serraria (leste)
   - tráfego de carros NPC nas BRs (traffic.js), com colisão e dano
   Convenção: heading 0 = apontando para a direita (+x), y cresce para baixo.
   ============================================================ */
(function () {
  'use strict';

  const TC = window.TC;
  const CFG = TC.cfg;
  const ART = TC.art;
  const ART2 = TC.art2;
  const STORE = TC.store;
  let DIFFICULTY_ID = 'easy';
  let EXPANDED_MAP = false;
  let ROAD_LENGTH_SCALE = 1;
  let FARM_SITES = [];

  /* ================= CONFIGURAÇÃO (ajuste aqui) ================= */

  // Desligue aqui se a colisão atrapalhar algum teste (não afeta a física)
  const COLLISIONS = { truck: true, player: true };

  const TRUCK = {
    // Geometria (pixels) - o centro do caminhão é a origem local
    halfL: 70,
    halfW: 27,
    wheelbase: 90,
    rearToCenter: 45,
    door: { x: 40, y: -27 },

    // Dinâmica (pixels e segundos) - os upgrades multiplicam estes valores
    maxFwd: 280,
    maxRev: 90,
    accel: 110,
    revAccel: 70,
    brake: 380,
    roll: 60,
    drag: 0.2,

    // Direção
    steerLow: 0.62,
    steerHigh: 0.22,
    steerRate: 1.9,
    steerReturn: 2.6,

    exitMaxSpeed: 40,
    spawn: { x: 700, y: 1000, heading: 0 },
  };
  const TRUCK_RADIUS = Math.hypot(TRUCK.halfL, TRUCK.halfW);

  const PLAYER = { radius: 11, speed: 210, enterDist: 70 };

  const DWELL_TIME = 2;   // segundos parado na zona para carregar/descarregar
  const ZONE_TOL = 10;    // tolerância (px) ao estacionar na zona

  // Faixas da BR (x local): oeste = sentido sul (dir +1), leste = sentido norte (dir -1)
  const LANES = [
    { x: 456, dir: 1 }, { x: 552, dir: 1 },
    { x: 648, dir: -1 }, { x: 744, dir: -1 },
  ];

  /* ----- Segmentos do mundo (ficam em regiões distantes da mesma cena) ----- */
  const SEGMENTS = {
    city: {
      id: 'city', name: 'TRUCK CITY', sub: 'Centro da cidade',
      ox: 0, oy: 0, w: CFG.city.w, h: CFG.city.h, padX: 0, padY: 0,
      dead: 'Fim da via. Saídas: BR-116 (norte e sul), Pedreira (oeste) e Serraria (leste).',
    },
    br: {
      id: 'br', name: 'BR-116 SUL', sub: 'Rodovia · sentido Distrito Industrial',
      ox: 4000, oy: 0, w: CFG.br.w, h: CFG.br.h, padX: 800, padY: 0,
      traffic: LANES, dead: 'Fim da pista.',
    },
    district: {
      id: 'district', name: 'DISTRITO INDUSTRIAL', sub: 'Zona logística',
      ox: 8000, oy: 0, w: CFG.district.w, h: CFG.district.h, padX: 600, padY: 400,
      dead: 'Fim do pátio. A saída para a BR-116 fica ao norte.',
    },
    brn: {
      id: 'brn', name: 'BR-116 NORTE', sub: 'Rodovia · sentido Nova Cidade',
      ox: 12000, oy: 0, w: CFG.br.w, h: CFG.br.h, padX: 800, padY: 0,
      traffic: LANES, dead: 'Fim da pista.',
    },
    newcity: {
      id: 'newcity', name: 'NOVA CIDADE', sub: 'Zona de construção',
      ox: 16000, oy: 0, w: 1600, h: 1600, padX: 600, padY: 400,
      dead: 'Fim do canteiro. A saída para a BR-116 fica ao sul.',
    },
    quarry: {
      id: 'quarry', name: 'ESTRADA DA PEDREIRA', sub: 'Estrada rural · sentido oeste',
      ox: 20000, oy: 0, w: 2400, h: 800, padX: 500, padY: 300,
      dead: 'Fim da estrada. A volta para a cidade fica a leste.',
    },
    sawmill: {
      id: 'sawmill', name: 'ESTRADA DA SERRARIA', sub: 'Estrada rural · sentido leste',
      ox: 24000, oy: 0, w: 2400, h: 800, padX: 500, padY: 300,
      dead: 'Fim da estrada. A volta para a cidade fica a oeste.',
    },
  };
  /* ----- Portais de teleporte (coordenadas LOCAIS do segmento) -----
     edge: borda do portal (N/S/E/W); min..max: trecho da borda (a rua);
     arrive: chegada no segmento destino (axis = eixo da posição lateral preservada);
     spread: quanto da posição lateral é preservada. */
  const PORTALS = [
    // cidade (cruz): sul, norte, oeste, leste
    { seg: 'city', edge: 'S', min: 900,  max: 1100, to: 'br',      arrive: { x: 504,  y: 170,  axis: 'x' }, spread: 50 },
    { seg: 'city', edge: 'S', min: 1600, max: 1760, to: 'br',      arrive: { x: 504,  y: 170,  axis: 'x' }, spread: 50 },
    { seg: 'city', edge: 'N', min: 900,  max: 1100, to: 'brn',     arrive: { x: 696,  y: 4630, axis: 'x' }, spread: 40 },
    { seg: 'city', edge: 'N', min: 1600, max: 1760, to: 'brn',     arrive: { x: 696,  y: 4630, axis: 'x' }, spread: 40 },
    { seg: 'city', edge: 'W', min: 900,  max: 1100, to: 'quarry',  arrive: { x: 2230, y: 350,  axis: 'y' }, spread: 30 },
    { seg: 'city', edge: 'E', min: 900,  max: 1100, to: 'sawmill', arrive: { x: 170,  y: 450,  axis: 'y' }, spread: 30 },
    // BR-116 Sul <-> Distrito Industrial
    { seg: 'br',       edge: 'N', min: 344, max: 856, to: 'city',     arrive: { x: 1050, y: 1830, axis: 'x' }, spread: 40 },
    { seg: 'br',       edge: 'S', min: 344, max: 856, to: 'district', arrive: { x: 750,  y: 170,  axis: 'x' }, spread: 40 },
    { seg: 'district', edge: 'N', min: 700, max: 900, to: 'br',       arrive: { x: 696,  y: 4630, axis: 'x' }, spread: 50 },
    // BR-116 Norte <-> Nova Cidade
    { seg: 'brn',     edge: 'S', min: 344, max: 856, to: 'city',    arrive: { x: 950, y: 170,  axis: 'x' }, spread: 40 },
    { seg: 'brn',     edge: 'N', min: 344, max: 856, to: 'newcity', arrive: { x: 850, y: 1430, axis: 'x' }, spread: 40 },
    { seg: 'newcity', edge: 'S', min: 700, max: 900, to: 'brn',     arrive: { x: 504, y: 170,  axis: 'x' }, spread: 50 },
    // estradas rurais -> cidade
    { seg: 'quarry',  edge: 'E', min: 300, max: 500, to: 'city', arrive: { x: 170,  y: 1030, axis: 'y' }, spread: 30 },
    { seg: 'sawmill', edge: 'W', min: 300, max: 500, to: 'city', arrive: { x: 1830, y: 970,  axis: 'y' }, spread: 30 },
  ];
  /* ----- Zonas de carga/entrega (coordenadas absolutas do mundo) ----- */
  const ZONES = {
    cargo:     { seg: 'city',     x: 1180,                         y: 1110, w: 300, h: 170, color: 0xffd400, label: 'ZONA DE CARGA' },
    work:      { seg: 'city',     x: 180,                          y: 720,  w: 300, h: 170, color: 0x2f7df6, label: 'ZONA DE OBRA' },
    warehouse: { seg: 'district', x: SEGMENTS.district.ox + 200,   y: 720,  w: 300, h: 170, color: 0xff8a3d, label: 'ARMAZÉM CENTRAL' },
    port:      { seg: 'district', x: SEGMENTS.district.ox + 1000,  y: 720,  w: 300, h: 170, color: 0x1abc9c, label: 'PORTO SECO' },
    build:     { seg: 'newcity',  x: SEGMENTS.newcity.ox + 980,    y: 520,  w: 300, h: 170, color: 0xff5a5f, label: 'ZONA DE CONSTRUÇÃO' },
    quarry:    { seg: 'quarry',   x: SEGMENTS.quarry.ox + 200,     y: 520,  w: 300, h: 170, color: 0x9b59b6, label: 'PEDREIRA' },
    sawmill:   { seg: 'sawmill',  x: SEGMENTS.sawmill.ox + 1900,   y: 520,  w: 300, h: 170, color: 0x2ecc71, label: 'SERRARIA' },
  };
  let ZONE_KEYS = Object.keys(ZONES);

  function configureMapForDifficulty(id) {
    DIFFICULTY_ID = id === 'medium' || id === 'hard' ? id : 'easy';
    EXPANDED_MAP = DIFFICULTY_ID !== 'easy';
    ROAD_LENGTH_SCALE = DIFFICULTY_ID === 'hard' ? 2 : DIFFICULTY_ID === 'medium' ? 1.5 : 1;
    FARM_SITES = [];

    // Easy mantém as dimensões clássicas. Nas expansões, apenas comprimentos
    // lineares das rotas são ampliados; a cidade central não é redimensionada.
    SEGMENTS.br.h = CFG.br.h * ROAD_LENGTH_SCALE;
    SEGMENTS.brn.h = CFG.br.h * ROAD_LENGTH_SCALE;
    SEGMENTS.quarry.w = 2400 * ROAD_LENGTH_SCALE;
    SEGMENTS.sawmill.w = 2400 * ROAD_LENGTH_SCALE;
    SEGMENTS.newcity.h = 1600;
    ZONES.build.y = 520;
    ZONES.build.h = 170;

    // Entradas nas extremidades das BRs acompanham o comprimento ampliado.
    PORTALS.forEach((p) => {
      if (p.seg === 'district' && p.to === 'br') p.arrive.y = SEGMENTS.br.h - 170;
      if (p.seg === 'city' && p.to === 'brn') p.arrive.y = SEGMENTS.brn.h - 170;
    });

    for (let i = PORTALS.length - 1; i >= 0; i--) {
      if (PORTALS[i].seg.indexOf('farm_') === 0 || PORTALS[i].to.indexOf('farm_') === 0) PORTALS.splice(i, 1);
    }

    Object.keys(SEGMENTS).forEach((key) => {
      if (key.indexOf('farm_') === 0) delete SEGMENTS[key];
    });
    Object.keys(ZONES).forEach((key) => {
      if (key.indexOf('farm_') === 0) delete ZONES[key];
    });
    ZONE_KEYS = Object.keys(ZONES);

    if (!EXPANDED_MAP) return;

    const baseY = [1600, 3200];
    const northY = [1800, 4200];
    const sites = [
      { id: 'farm_south_east', name: 'SÍTIO CAMPO VERDE', br: 'br', side: 'E', y: baseY[0] * ROAD_LENGTH_SCALE, ox: 32000, oy: 0 },
      { id: 'farm_south_west', name: 'SÍTIO DO RIACHO', br: 'br', side: 'W', y: baseY[1] * ROAD_LENGTH_SCALE, ox: 34000, oy: 1600 },
      { id: 'farm_north_west', name: 'SÍTIO ALTO DA SERRA', br: 'brn', side: 'W', y: northY[0] * ROAD_LENGTH_SCALE, ox: 36000, oy: 0 },
      { id: 'farm_north_east', name: 'SÍTIO NOVO HORIZONTE', br: 'brn', side: 'E', y: northY[1] * ROAD_LENGTH_SCALE, ox: 38000, oy: 1600 },
    ];
    FARM_SITES = sites;

    sites.forEach((site) => {
      SEGMENTS[site.id] = {
        id: site.id, name: site.name, sub: 'Estrada rural de terra',
        ox: site.ox, oy: site.oy, w: 1600, h: 1000, padX: 500, padY: 300,
        dead: 'Fim do sítio. Retorne pela estrada de terra até a BR-116.',
      };
      ZONES[site.id] = {
        seg: site.id, x: site.ox + 980, y: site.oy + 620, w: 300, h: 170,
        color: 0xd6a75d, label: 'SÍTIO',
      };

      const brSide = site.side === 'E' ? 'E' : 'W';
      const lane = brSide === 'E' ? LANES[2] : LANES[1];
      const brHeading = lane.dir * Math.PI / 2;
      const farmHeading = brSide === 'E' ? 0 : Math.PI;

      PORTALS.push({
        seg: site.br, edge: brSide,
        min: site.y - 160, max: site.y + 160,
        to: site.id,
        arrive: { x: brSide === 'E' ? 260 : 1340, y: 500, heading: farmHeading, axis: 'y' },
        spread: 70,
      });
      PORTALS.push({
        seg: site.id, edge: brSide === 'E' ? 'W' : 'E',
        min: 350, max: 650,
        to: site.br,
        arrive: { x: lane.x, y: site.y, heading: brHeading, axis: 'y' },
        spread: 70,
      });
    });
    ZONE_KEYS = Object.keys(ZONES);
  }

  /* ----- Escritório e sala interna ----- */
  const OFFICE = CFG.office;
  const OFFICE_DOOR = { x: 1350, y: 792, r: 72 };   // ponto de interação em frente à porta
  const OFFICE_EXIT = { x: 1350, y: 812 };           // onde o jogador aparece ao sair

  const ROOM = CFG.room;
  const ROOM_WALK = { x0: ROOM.x + 26, y0: ROOM.y + 100, x1: ROOM.x + ROOM.w - 26, y1: ROOM.y + ROOM.h - 26 };
  const ROOM_SPAWNS = [
    { x: ROOM.x + 340, y: ROOM.y + 260 },
    { x: ROOM.x + 400, y: ROOM.y + 260 },
    { x: ROOM.x + 460, y: ROOM.y + 260 },
  ];
  const OFFICE_TRUCK_SPAWNS = [
    { x: 1200, y: 930, heading: -Math.PI / 2 },
    { x: 1350, y: 930, heading: -Math.PI / 2 },
    { x: 1500, y: 930, heading: -Math.PI / 2 },
  ];
  const ROOM_EXIT = { x: ROOM.x + 400, y: ROOM.y + 515, r: 64 };
  const ROOM_PC = { x: ROOM.x + 570, y: ROOM.y + 222, r: 76 };

  // (a árvore que ficava sobre a rua de saída leste foi removida)
  const TREES = [
    [120, 120], [310, 80], [520, 150], [730, 100], [210, 205],
    [110, 570], [300, 620], [520, 560], [720, 640], [640, 790], [90, 790],
    [1210, 100], [1370, 70], [1500, 160], [1290, 200], [1190, 220],
    [1200, 1400], [1420, 1480], [1280, 1650], [1500, 1780], [1180, 1880], [1380, 1900],
    [150, 1280], [400, 1400], [700, 1320], [260, 1650], [520, 1850], [800, 1600], [100, 1900], [460, 1940],
    [1880, 180], [1920, 640], [1900, 1300], [1850, 1700], [1930, 1900],
    [1170, 835], [1530, 835],
  ];

  /* ================= HELPERS ================= */
  const clamp = Phaser.Math.Clamp;
  const lerp = (a, b, t) => a + (b - a) * t;
  const approach = (v, target, step) => (v < target ? Math.min(v + step, target) : Math.max(v - step, target));

  // Converte um ponto local do caminhão para coordenadas do mundo
  function toWorld(t, lx, ly) {
    const cos = Math.cos(t.heading);
    const sin = Math.sin(t.heading);
    return { x: t.cx + lx * cos - ly * sin, y: t.cy + lx * sin + ly * cos };
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // 4 px = 1 m (só para exibição)
  function fmtDist(px) {
    const m = px / 4;
    if (m >= 1000) return (m / 1000).toFixed(1).replace('.', ',') + ' km';
    return Math.max(10, Math.round(m / 10) * 10) + ' m';
  }

  // Ponto central da borda de um portal (em coordenadas do mundo)
  function portalPoint(p) {
    const s = SEGMENTS[p.seg];
    const mid = (p.min + p.max) / 2;
    if (p.edge === 'S') return { x: s.ox + mid, y: s.oy + s.h };
    if (p.edge === 'N') return { x: s.ox + mid, y: s.oy };
    if (p.edge === 'E') return { x: s.ox + s.w, y: s.oy + mid };
    return { x: s.ox, y: s.oy + mid };
  }

  // Próximo segmento no caminho de "from" até "to" (busca em largura)
  function nextHop(from, to) {
    if (from === to) return null;
    const queue = [[from]];
    const seen = {};
    seen[from] = true;
    while (queue.length) {
      const path = queue.shift();
      const last = path[path.length - 1];
      for (let i = 0; i < PORTALS.length; i++) {
        const p = PORTALS[i];
        if (p.seg !== last || seen[p.to]) continue;
        const np = path.concat(p.to);
        if (p.to === to) return np[1];
        seen[p.to] = true;
        queue.push(np);
      }
    }
    return null;
  }

  /* ================= CENA PRINCIPAL ================= */
  class WorldScene extends Phaser.Scene {
    constructor() {
      super('World');
    }

    create() {
      this.seg = SEGMENTS.city;
      this.truckSeg = SEGMENTS.city;
      this.state = 'foot';      // 'driving' | 'foot'
      this.indoor = true;       // a pé dentro do escritório?
      this.uiOpen = false;      // computador aberto?
      this.busy = false;        // fade de entrada/saída do prédio?
      this.teleporting = false; // fade de teleporte entre áreas?
      this.target = null;
      this.stuckTime = 0;
      this.interaction = null;
      this.zoneInside = {};
      this.zoneGfx = {};
      this.outdoorObjects = [];
      this.solids = {
        city: [], br: [], district: [], brn: [], newcity: [], quarry: [], sawmill: [],
        farm_south_east: [], farm_south_west: [],
        farm_north_west: [], farm_north_east: [],
      };
      this.inSolids = [];
      this.portalCooldown = 0;
      this.noticeCooldown = 0;
      this.hitCooldown = 0;
      this.dwell = 0;
      this.paintKey = null;
      this.cargoKey = null;
      this.beaconKey = undefined;
      // obstáculos móveis para os carros NPC frearem (caminhão e, a pé, o jogador)
      this.blockers = [{ x: 0, y: 0, r: 72, hw: 40 }, { x: 0, y: 0, r: 14, hw: 14 }];

      this.buildTextures();
      this.traffic = typeof TC.createTraffic === 'function'
        ? TC.createTraffic(this)
        : { setSegment: function () {}, update: function () {}, hit: function () {}, solids: [] };

      this.buildCity();
      this.buildHighway(SEGMENTS.br, {
        seed: 99,
        gantries: [[700, 'DISTRITO INDUSTRIAL ▼ 3 km'], [2400, 'DISTRITO INDUSTRIAL ▼ 1,5 km'], [4000, 'DISTRITO INDUSTRIAL ▼ 500 m']],
        backText: 'TRUCK CITY ▲', backY: 1500,
      });
      this.buildDistrict();
      this.buildHighway(SEGMENTS.brn, {
        seed: 123,
        gantries: [[4000, 'NOVA CIDADE ▲ 3 km'], [2400, 'NOVA CIDADE ▲ 1,5 km'], [700, 'NOVA CIDADE ▲ 500 m']],
        backText: 'TRUCK CITY ▼', backY: 3300,
      });
      if (EXPANDED_MAP) {
        FARM_SITES.forEach((site) => {
          this.buildFarmEntrance(SEGMENTS[site.br], site.y, site.side, site.name);
          this.buildFarm(SEGMENTS[site.id]);
        });
      }
      this.buildNewCity();
      this.buildYard(SEGMENTS.quarry, {
        ground: 'tex-dirt', deadWest: true, prop: 'tex-quarry', propX: 80,
        zone: 'quarry', sign: 'PEDREIRA SÃO JORGE', openWest: EXPANDED_MAP,
      });
      this.buildYard(SEGMENTS.sawmill, {
        ground: 'tex-grass', deadWest: false, prop: 'tex-sawmill', propX: 1620,
        zone: 'sawmill', sign: 'SERRARIA PINHEIRO', trees: true,
      });
      this.buildIndoor();

      this.createTruck();
      this.createPlayer();
      this.startAtOffice();
      this.createBeacon();
      this.createInput();
      this.refreshTruckLook();
      this.syncOutdoorVisibility();

      const cam = this.cameras.main;
      this.applyBounds();
      if (this.indoor) {
        cam.removeBounds();
        cam.setBackgroundColor('#0d1117');
      }
      this.applyZoom();
      cam.startFollow(this.p, true, 0.08, 0.08);
      cam.centerOn(this.p.x, this.p.y);

      this.scale.on('resize', this.applyZoom, this);
      this.applyZoom();

      // Liga/desliga o botão contextual após cada frame renderizado
      this.events.on(Phaser.Scenes.Events.RENDER, this.positionAction, this);

      TC.ui.setDriving(false);
      TC.ui.banner(this.seg.name, this.seg.sub);
    }

    trackOutdoor(obj) {
      if (obj && typeof obj.setVisible === 'function') this.outdoorObjects.push(obj);
      return obj;
    }

    syncOutdoorVisibility() {
      const showOutdoor = !this.indoor;
      for (let i = 0; i < this.outdoorObjects.length; i++) {
        this.outdoorObjects[i].setVisible(showOutdoor);
      }
      if (this.truckView) {
        this.truckView.setVisible(showOutdoor && this.hasPersonalTruck() && this.truckSeg.id === this.seg.id);
      }
    }

    /* ---------------- CÂMERA ---------------- */
    applyBounds() {
      const s = this.seg;
      this.cameras.main.setBounds(s.ox - s.padX, s.oy - s.padY, s.w + 2 * s.padX, s.h + 2 * s.padY);
    }

    applyZoom() {
      const cam = this.cameras.main;
      const w = this.scale.width;
      const h = this.scale.height;
      if (this.indoor) {
        // sala interna: câmera fixa, centralizada, enquadrando o cômodo inteiro
        const z = clamp(Math.min(w / (ROOM.w + 80), h / (ROOM.h + 80)), 0.35, 1.4);
        cam.setZoom(z);
        cam.centerOn(ROOM.x + ROOM.w / 2, ROOM.y + ROOM.h / 2);
      } else {
        cam.setZoom(clamp(Math.min(w, h) / 620, 0.7, 1.2));
      }
    }

    startAtOffice() {
      const slot = TC.multiplayer && TC.multiplayer.getSpawnIndex
        ? clamp(TC.multiplayer.getSpawnIndex(), 0, ROOM_SPAWNS.length - 1)
        : 0;
      const roomSpawn = ROOM_SPAWNS[slot];
      const truckSpawn = OFFICE_TRUCK_SPAWNS[slot];
      this.p.setPosition(roomSpawn.x, roomSpawn.y).setVisible(true);
      this.p.rotation = -Math.PI / 2;
      this.truckSeg = SEGMENTS.city;
      this.truck.heading = truckSpawn.heading;
      this.truck.speed = 0;
      this.truck.steer = 0;
      this.truck.cx = truckSpawn.x;
      this.truck.cy = truckSpawn.y;
      this.truck.rx = truckSpawn.x - Math.cos(truckSpawn.heading) * TRUCK.rearToCenter;
      this.truck.ry = truckSpawn.y - Math.sin(truckSpawn.heading) * TRUCK.rearToCenter;
      this.truckView.setPosition(truckSpawn.x, truckSpawn.y).setRotation(truckSpawn.heading);
    }

    hasPersonalTruck() {
      return !TC.multiplayer || !TC.multiplayer.hasPersonalTruck || TC.multiplayer.hasPersonalTruck();
    }

    setSegment(seg) {
      this.seg = seg;
      this.traffic.setSegment(seg);
      this.applyBounds();
      this.applyZoom();
      this.syncOutdoorVisibility();
    }

    /* ---------------- TEXTURAS ---------------- */
    makeTexture(key, w, h, drawFn) {
      if (this.textures.exists(key)) return;
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      drawFn(g);
      g.generateTexture(key, w, h);
      g.destroy();
    }

    buildTextures() {
      this.makeTexture('tex-ground', CFG.city.w, CFG.city.h, ART.drawGround);
      this.makeTexture('tex-office', 390, 320, ART.drawOfficeTexture);
      this.makeTexture('tex-tree', 72, 72, ART.drawTree);
      this.makeTexture('tex-room', ROOM.w, ROOM.h, ART.drawRoom);
      this.makeTexture('tex-grass', 128, 128, ART.drawGrassTile);
      this.makeTexture('tex-asphalt', 128, 128, ART.drawAsphaltTile);
      this.makeTexture('tex-concrete', 128, 128, ART.drawConcreteTile);
      this.makeTexture('tex-hwy', 512, 256, ART.drawHighwayTile);
      this.makeTexture('tex-rail', 16, 128, ART.drawRailTile);
      this.makeTexture('tex-warehouse', 440, 280, ART.drawWarehouse);
      // Fase 4A
      this.makeTexture('tex-dirt', 128, 128, ART2.drawDirtTile);
      this.makeTexture('tex-site', 640, 420, ART2.drawSite);
      this.makeTexture('tex-crane', 220, 220, ART2.drawCrane);
      this.makeTexture('tex-quarry', 700, 280, ART2.drawQuarry);
      this.makeTexture('tex-sawmill', 700, 280, ART2.drawSawmill);
    }

    addSolid(list, x, y, w, h) {
      list.push({ x: x, y: y, w: w, h: h, cx: x + w / 2, cy: y + h / 2, r: Math.hypot(w, h) / 2 });
    }

    addSign(x, y, text, bg) {
      return this.trackOutdoor(this.add
        .text(x, y, text, {
          fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#ffffff',
          backgroundColor: bg || '#0b6b3a', padding: { x: 8, y: 5 },
        })
        .setOrigin(0.5)
        .setDepth(6));
    }

    /* ---------------- CIDADE ---------------- */
    buildCity() {
      const sol = this.solids.city;
      this.trackOutdoor(this.add.image(0, 0, 'tex-ground').setOrigin(0).setDepth(0));

      this.makeZone('cargo');
      this.makeZone('work');
      this.buildCityExits();

      // prédio do escritório
      this.trackOutdoor(this.add.image(OFFICE.x - 10, OFFICE.y - 20, 'tex-office').setOrigin(0).setDepth(4));
      this.trackOutdoor(this.add
        .text(OFFICE.x + OFFICE.w / 2, OFFICE.y + 80, 'TRUCK CITY', {
          fontFamily: 'monospace', fontSize: '30px', fontStyle: 'bold',
          color: '#e6eef9', stroke: '#2c3a4d', strokeThickness: 4,
        })
        .setOrigin(0.5).setDepth(5).setAlpha(0.92));
      this.trackOutdoor(this.add
        .text(OFFICE.x + OFFICE.w / 2, OFFICE.y + 112, 'LOGÍSTICA & OBRAS', {
          fontFamily: 'monospace', fontSize: '13px', color: '#c9d6e8',
        })
        .setOrigin(0.5).setDepth(5).setAlpha(0.9));

      this.addSolid(sol, OFFICE.x, OFFICE.y, OFFICE.w, OFFICE.h);
      CFG.hedges.forEach((h) => this.addSolid(sol, h.x, h.y, h.w, h.h));

      // árvores (copa acima do caminhão, tronco sólido)
      TREES.filter((p) => !(EXPANDED_MAP && p[0] === 1900 && p[1] === 1300)).forEach((p) => {
        this.trackOutdoor(this.add.image(p[0], p[1], 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
        this.addSolid(sol, p[0] - 17, p[1] - 17, 34, 34);
      });
    }

    // Marcações e placas das saídas norte, oeste e leste (a sul já vem na textura)
    buildCityExits() {
      const g = this.trackOutdoor(this.add.graphics().setDepth(1.5));

      // seta apontando para o ângulo "a" (triângulo + haste: formas convexas)
      const arrow = (cx, cy, a) => {
        const rot = (x, y) => new Phaser.Geom.Point(cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a));
        g.fillStyle(0xffffff, 0.85);
        g.fillPoints([rot(30, 0), rot(4, -24), rot(4, 24)], true);
        g.fillPoints([rot(4, -8), rot(-26, -8), rot(-26, 8), rot(4, 8)], true);
      };

      // norte: pistas V1 e V2 (sentido norte = metade leste da via)
      [[1000, 100, 1050], [1680, 80, 1720]].forEach((r) => {
        g.fillStyle(0xffd400, 0.55);
        g.fillRect(r[0] - r[1], 66, r[1] * 2, 6);
        arrow(r[2], 250, -Math.PI / 2);
        arrow(r[2], 170, -Math.PI / 2);
      });
      // oeste: pista H1 (sentido oeste = metade norte da via)
      g.fillStyle(0xffd400, 0.55);
      g.fillRect(66, 900, 6, 200);
      arrow(260, 950, Math.PI);
      arrow(180, 950, Math.PI);
      // leste: pista H1 (sentido leste = metade sul da via)
      g.fillStyle(0xffd400, 0.55);
      g.fillRect(1928, 900, 6, 200);
      arrow(1740, 1050, 0);
      arrow(1820, 1050, 0);

      this.addSign(1000, 120, '▲ BR-116 NORTE · NOVA CIDADE');
      this.addSign(1680, 120, '▲ BR-116 NORTE');
      this.addSign(170, 860, '◀ PEDREIRA');
      this.addSign(1830, 860, 'SERRARIA ▶');
      this.addSign(700, 1760, '▼ BR-116 SUL · DISTRITO INDUSTRIAL');
      this.addSign(1540, 1760, '▼ BR-116 SUL');
    }

    makeZone(key) {
      const z = ZONES[key];
      this.zoneGfx[key] = this.trackOutdoor(this.add.graphics().setDepth(2));
      this.drawZone(key, false);
      this.trackOutdoor(this.add
        .text(z.x + z.w / 2, z.y + z.h / 2, z.label, {
          fontFamily: 'monospace',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#000000',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(3));
    }

    drawZone(key, active) {
      const z = ZONES[key];
      const g = this.zoneGfx[key];
      g.clear();
      g.fillStyle(z.color, active ? 0.75 : 0.32);
      g.fillRect(z.x, z.y, z.w, z.h);
      // hachura diagonal
      g.lineStyle(2, z.color, active ? 0.5 : 0.28);
      for (let d = 24; d < z.w + z.h; d += 24) {
        g.lineBetween(
          z.x + Math.min(d, z.w), z.y + Math.max(0, d - z.w),
          z.x + Math.max(0, d - z.h), z.y + Math.min(d, z.h)
        );
      }
      g.lineStyle(4, z.color, 1);
      g.strokeRect(z.x, z.y, z.w, z.h);
    }

    /* ---------------- RODOVIA BR-116 (Sul e Norte) ---------------- */
    buildHighway(S, o) {
      const B = CFG.br;
      const ox = S.ox;
      const oy = S.oy;
      const rnd = ART.mulberry32(o.seed);

      // grama (cobre também a margem extra da câmera)
      this.trackOutdoor(this.add.tileSprite(ox - S.padX, oy, S.w + 2 * S.padX, S.h, 'tex-grass').setOrigin(0).setDepth(0));

      // campos de plantio ao longe
      const fields = this.trackOutdoor(this.add.graphics().setDepth(0.5));
      const fcols = [0x4d7c3f, 0x6f8f3a, 0xb59a45, 0x3f6e4a];
      for (let i = 0; i < 16; i++) {
        const left = i % 2 === 0;
        const fw = 160 + rnd() * 240;
        const fh = 240 + rnd() * 420;
        const fx = left ? ox - 740 + rnd() * (680 - fw) : ox + S.w + 60 + rnd() * (680 - fw);
        const fy = oy + rnd() * (S.h - fh);
        fields.fillStyle(fcols[Math.floor(rnd() * fcols.length)], 0.45);
        fields.fillRect(fx, fy, fw, fh);
      }

      // pista (4 pistas + acostamentos)
      this.trackOutdoor(this.add.tileSprite(ox + B.roadX, oy, B.roadW, S.h, 'tex-hwy').setOrigin(0).setDepth(1));

      // defensas metálicas dos dois lados (sólidas)
      const railL = ox + B.roadX - 24;
      const railR = ox + B.roadX + B.roadW + 8;
      this.buildHighwayRail(S, railL, railL - 16, 'W');
      this.buildHighwayRail(S, railR, railR, 'E');

      // árvores nas laterais
      for (let y = 60; y < S.h; y += 90 + rnd() * 60) {
        const xL = 20 + rnd() * 240;
        const xR = 930 + rnd() * 230;
        if (!this.isFarmEntranceOpen(S, 'W', y)) {
          this.trackOutdoor(this.add.image(ox + xL, oy + y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
        }
        if (!this.isFarmEntranceOpen(S, 'E', y)) {
          this.trackOutdoor(this.add.image(ox + xR, oy + y + rnd() * 40, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
        }
      }
      for (let y = 100; y < S.h; y += 160 + rnd() * 80) {
        this.trackOutdoor(this.add.image(ox - 120 - rnd() * 520, oy + y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
        this.trackOutdoor(this.add.image(ox + S.w + 120 + rnd() * 520, oy + y, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
      }

      // pórticos com placas
      o.gantries.forEach((gt) => this.addGantry(S, gt[0] * ROAD_LENGTH_SCALE, gt[1]));

      // marcos de quilômetro (lado direito) e escudos BR
      for (let k = 1; k <= 7; k++) {
        this.trackOutdoor(this.add
          .text(ox + B.roadX + B.roadW + 52, oy + k * 640 * ROAD_LENGTH_SCALE, 'KM ' + (100 + k), {
            fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color: '#111111',
            backgroundColor: '#f4f4f4', padding: { x: 5, y: 3 },
          })
          .setOrigin(0.5).setDepth(6));
      }
      [300, 1700, 3300].forEach((y) => this.addShield(ox + 250, oy + y * ROAD_LENGTH_SCALE));
      this.addSign(ox + 1040, oy + o.backY * ROAD_LENGTH_SCALE, o.backText);
    }

    buildHighwayRail(S, railX, solidX, side) {
      const openings = FARM_SITES
        .filter((site) => site.br === S.id && site.side === side)
        .map((site) => ({ start: Math.max(0, site.y - 230), end: Math.min(S.h, site.y + 230) }))
        .sort((a, b) => a.start - b.start);
      let cursor = 0;
      openings.forEach((opening) => {
        if (opening.start > cursor) {
          const height = opening.start - cursor;
          this.trackOutdoor(this.add.tileSprite(railX, S.oy + cursor, 16, height, 'tex-rail').setOrigin(0).setDepth(3));
          this.addSolid(this.solids[S.id], solidX, S.oy + cursor, 32, height);
        }
        cursor = Math.max(cursor, opening.end);
      });
      if (cursor < S.h) {
        const height = S.h - cursor;
        this.trackOutdoor(this.add.tileSprite(railX, S.oy + cursor, 16, height, 'tex-rail').setOrigin(0).setDepth(3));
        this.addSolid(this.solids[S.id], solidX, S.oy + cursor, 32, height);
      }
    }

    isFarmEntranceOpen(S, side, y) {
      return FARM_SITES.some((site) =>
        site.br === S.id && site.side === side && Math.abs(y - site.y) <= 230
      );
    }

    addShield(x, y) {
      this.trackOutdoor(this.add.rectangle(x, y, 46, 54, 0xf2c200).setStrokeStyle(3, 0x111111).setDepth(6));
      this.trackOutdoor(this.add
        .text(x, y, 'BR\n116', { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#111111', align: 'center' })
        .setOrigin(0.5).setDepth(7));
    }

    // Pórtico sobre a pista (fica acima do caminhão)
    addGantry(S, y, text) {
      const B = CFG.br;
      const x0 = S.ox + B.roadX - 36;
      const w = B.roadW + 72;
      const cx = S.ox + B.roadX + B.roadW / 2;
      const g = this.trackOutdoor(this.add.graphics().setDepth(15));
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
      this.trackOutdoor(this.add
        .text(cx, y - 10, text, { fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0.5).setDepth(16));
    }

    /* ---------------- DISTRITO INDUSTRIAL ---------------- */
    buildDistrict() {
      const S = SEGMENTS.district;
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids.district;
      const rnd = ART.mulberry32(5);

      // gramado externo + pátio de concreto
      this.trackOutdoor(this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, S.h + 2 * S.padY, 'tex-grass').setOrigin(0).setDepth(0));
      this.trackOutdoor(this.add.tileSprite(ox, oy, S.w, S.h, 'tex-concrete').setOrigin(0).setDepth(0.2));

      // ruas: entrada (norte) e via do pátio
      this.trackOutdoor(this.add.tileSprite(ox + 700, oy, 200, 520, 'tex-asphalt').setOrigin(0).setDepth(1));
      this.trackOutdoor(this.add.tileSprite(ox + 80, oy + 500, 1440, 220, 'tex-asphalt').setOrigin(0).setDepth(1));

      // marcações
      const g = this.trackOutdoor(this.add.graphics().setDepth(2));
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

      this.makeZone('warehouse');
      this.makeZone('port');

      const label = (x, y, txt) => this.trackOutdoor(this.add
        .text(x, y, txt, {
          fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', color: '#ffffff',
          stroke: '#1d2733', strokeThickness: 4,
        })
        .setOrigin(0.5).setDepth(5).setAlpha(0.95));

      // Armazém Central
      this.trackOutdoor(this.add.image(ox + 130, oy + 930, 'tex-warehouse').setOrigin(0).setDepth(4));
      this.addSolid(sol, ox + 130, oy + 930, 432, 272);
      label(ox + 346, oy + 1040, 'ARMAZÉM CENTRAL');

      // Galpão logístico (decoração)
      this.trackOutdoor(this.add.image(ox + 1040, oy + 110, 'tex-warehouse').setOrigin(0).setDepth(4));
      this.addSolid(sol, ox + 1040, oy + 110, 432, 272);
      label(ox + 1256, oy + 220, 'GALPÃO LOGÍSTICO');

      // Terminal do Porto Seco (pilhas de contêineres) e blocos de contêineres
      const gc = this.trackOutdoor(this.add.graphics().setDepth(4));
      const b1 = this.containerBlock(gc, ox + 960, oy + 930, 5, 5, rnd);
      this.addSolid(sol, ox + 960, oy + 930, b1.w, b1.h);
      const b2 = this.containerBlock(gc, ox + 100, oy + 70, 6, 4, rnd);
      this.addSolid(sol, ox + 100, oy + 70, b2.w, b2.h);
      const b3 = this.containerBlock(gc, ox + 100, oy + 300, 6, 4, rnd);
      this.addSolid(sol, ox + 100, oy + 300, b3.w, b3.h);

      this.addSign(ox + 1000, oy + 60, 'DISTRITO INDUSTRIAL ▸');

      // árvores no fundo do pátio
      [[150, 1450], [400, 1520], [700, 1450], [1000, 1530], [1300, 1460], [1500, 1540]].forEach((p) => {
        this.trackOutdoor(this.add.image(ox + p[0], oy + p[1], 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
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

    /* ---------------- NOVA CIDADE (zona de construção) ---------------- */
    buildNewCity() {
      const S = SEGMENTS.newcity;
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids.newcity;
      const Y = (value) => value;

      // terra batida em volta (cobre a margem extra da câmera)
      this.trackOutdoor(this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, S.h + 2 * S.padY, 'tex-dirt').setOrigin(0).setDepth(0));

      // ruas: entrada (sul) e via do canteiro
      this.trackOutdoor(this.add.tileSprite(ox + 700, oy + Y(700), 200, Y(900), 'tex-asphalt').setOrigin(0).setDepth(1));
      this.trackOutdoor(this.add.tileSprite(ox + 60, oy + Y(700), 1480, Y(180), 'tex-asphalt').setOrigin(0).setDepth(1));

      const g = this.trackOutdoor(this.add.graphics().setDepth(2));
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

      this.makeZone('build');

      // canteiro de obras (cercado, sólido) com guindastes
      this.trackOutdoor(this.add.image(ox + 70, oy + Y(60), 'tex-site').setOrigin(0).setDepth(4));
      this.addSolid(sol, ox + 70, oy + Y(60), 640, Y(420));
      [[250, 220], [520, 330]].forEach((p) => this.trackOutdoor(this.add.image(ox + p[0] + 70, oy + Y(p[1] + 60), 'tex-crane').setDepth(15)));

      // pilhas de material (areia e brita)
      const m = this.trackOutdoor(this.add.graphics().setDepth(4));
      [[1350, 250, 0xd9c07a], [1120, 160, 0xb0aca4]].forEach((p) => {
        m.fillStyle(0x000000, 0.22);
        m.fillEllipse(ox + p[0] + 6, oy + Y(p[1] + 8), 124, Y(124));
        m.fillStyle(p[2], 1);
        m.fillEllipse(ox + p[0], oy + Y(p[1]), 124, Y(124));
        m.fillStyle(0xffffff, 0.2);
        m.fillEllipse(ox + p[0] - 12, oy + Y(p[1] - 12), 60, Y(60));
        this.addSolid(sol, ox + p[0] - 56, oy + Y(p[1] - 56), 112, Y(112));
      });

      this.trackOutdoor(this.add
        .text(ox + 1180, oy + Y(420), 'NOVA CIDADE\nEM CONSTRUÇÃO', {
          fontFamily: 'monospace', fontSize: '24px', fontStyle: 'bold', color: '#ffffff', align: 'center',
          backgroundColor: '#b8431f', padding: { x: 12, y: 8 },
        })
        .setOrigin(0.5).setDepth(6));
      this.addSign(ox + 800, oy + Y(1480), '▼ BR-116 · TRUCK CITY');
      if (EXPANDED_MAP) this.trackOutdoor(this.add.tileSprite(ox + 1540, oy + Y(700), 60, Y(180), 'tex-asphalt').setOrigin(0).setDepth(1));
    }

    /* ---------------- ESTRADAS RURAIS (Pedreira e Serraria) ---------------- */
    buildYard(S, o) {
      const ox = S.ox;
      const oy = S.oy;
      const sol = this.solids[S.id];

      // terreno (cobre a margem extra da câmera) e estrada
      this.trackOutdoor(this.add.tileSprite(ox - S.padX, oy - S.padY, S.w + 2 * S.padX, S.h + 2 * S.padY, o.ground).setOrigin(0).setDepth(0));
      this.trackOutdoor(this.add.tileSprite(ox, oy + 300, S.w, 200, 'tex-asphalt').setOrigin(0).setDepth(1));

      const g = this.trackOutdoor(this.add.graphics().setDepth(2));
      g.fillStyle(0xf2f2f2, 0.8);
      g.fillRect(ox, oy + 308, S.w, 3);
      g.fillRect(ox, oy + 489, S.w, 3);
      g.fillStyle(0xe8d44d, 1);
      for (let x = 0; x < S.w; x += 80) g.fillRect(ox + x, oy + 398, 40, 4);

      // cancela listrada no fim da estrada
      const openEnd = EXPANDED_MAP && (o.deadWest ? o.openWest : o.openEast);
      if (!openEnd) {
        const bx = o.deadWest ? ox : ox + S.w - 16;
        for (let i = 0; i < 10; i++) {
          g.fillStyle(i % 2 ? 0xffffff : 0xe74c3c, 1);
          g.fillRect(bx, oy + 300 + i * 20, 16, 20);
        }
      }

      // instalações (pedreira ou serraria) ao norte da estrada
      this.trackOutdoor(this.add.image(ox + o.propX, oy + 6, o.prop).setOrigin(0).setDepth(4));
      this.addSolid(sol, ox + o.propX, oy, 700, 272);
      this.addSign(ox + o.propX + 350, oy + 288, o.sign, '#7a3b12');

      this.makeZone(o.zone);

      if (o.trees) {
        for (let x = 120; x < S.w; x += 240) {
          const ty = oy + 740 + ((x * 7) % 30);
          this.trackOutdoor(this.add.image(ox + x, ty, 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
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
      this.trackOutdoor(this.add.tileSprite(rampX, oy + y - 230, rampW, 460, 'tex-dirt').setOrigin(0).setDepth(1));
      const g = this.trackOutdoor(this.add.graphics().setDepth(2));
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

      this.trackOutdoor(this.add.tileSprite(ox - 80, oy - 80, w + 160, h + 160, 'tex-dirt').setOrigin(0).setDepth(0));
      this.trackOutdoor(this.add.tileSprite(ox + 80, oy + 370, w - 160, 260, 'tex-dirt').setOrigin(0).setDepth(1));
      this.trackOutdoor(this.add.tileSprite(ox + 80, oy + 680, 520, 230, 'tex-grass').setOrigin(0).setAlpha(0.5).setDepth(0.5));
      this.trackOutdoor(this.add.tileSprite(ox + 980, oy + 680, 500, 230, 'tex-grass').setOrigin(0).setAlpha(0.45).setDepth(0.5));

      const g = this.trackOutdoor(this.add.graphics().setDepth(2));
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
        this.trackOutdoor(this.add.image(ox + p[0], oy + p[1], 'tex-tree').setOrigin(0.5, 0.47).setDepth(12));
        this.addSolid(sol, ox + p[0] - 17, oy + p[1] - 17, 34, 34);
      });
      [[660, 300], [690, 325], [900, 760], [940, 780], [1340, 700], [1375, 730]].forEach((p) => {
        g.fillStyle(0x315e35, 1);
        g.fillCircle(ox + p[0], oy + p[1], 22);
        g.fillStyle(0x4b8045, 1);
        g.fillCircle(ox + p[0] - 6, oy + p[1] - 5, 13);
        this.addSolid(sol, ox + p[0] - 15, oy + p[1] - 15, 30, 30);
      });

      // Mourões e travessas apenas no perímetro. O corredor de entrada fica aberto.
      g.lineStyle(7, 0x765638, 1);
      [[30, 60, 890], [30, 940, 890], [30, 60, 120], [30, 780, 940],
        [1570, 60, 300], [1570, 680, 940]].forEach((fence) => {
        const [x, y1, y2] = fence;
        g.lineBetween(ox + x, oy + y1, ox + x, oy + y2);
        g.lineStyle(5, 0x9a754c, 1);
        g.lineBetween(ox + x - 12, oy + y1 + 18, ox + x + 12, oy + y1 + 18);
        g.lineBetween(ox + x - 12, oy + y2 - 18, ox + x + 12, oy + y2 - 18);
        g.lineStyle(7, 0x765638, 1);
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
      this.truckView.setVisible(!this.indoor && this.hasPersonalTruck() && this.truckSeg.id === this.seg.id);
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
      const k = zoneKey && ZONES[zoneKey].seg === this.seg.id && !this.indoor ? zoneKey : null;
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
      } else {
        // sem motorista: freio de mão e volante volta ao centro
        this.updateTruck(dt, { throttle: 0, brake: 0, steer: 0 }, true);
        if (!frozen) this.updatePlayer(dt, inp);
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
      const truckHere = this.truckSeg.id === this.seg.id;
      b[0].x = truckHere ? t.cx : -99999;
      b[0].y = truckHere ? t.cy : -99999;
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
        const hit = this.truckHit(cx, cy, t.heading);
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

      // Limites do segmento: nas ruas que levam a outra área vira PORTAL (teleporte)
      const seg = this.truckSeg;
      const MG = 80;
      const hitPortal = this.state === 'driving' ? this.portalAt(cx, cy) : null;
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
    // Testa os sólidos do segmento e os carros NPC. Devolve o sólido atingido (ou null).
    truckHit(cx, cy, heading) {
      const hx = TRUCK.halfL;
      const hy = TRUCK.halfW;
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      const ac = Math.abs(cos);
      const as = Math.abs(sin);
      const ex = ac * hx + as * hy; // meia-extensão do caminhão no eixo X do mundo
      const ey = as * hx + ac * hy; // ... no eixo Y

      const lists = [this.solids[this.truckSeg.id], this.traffic.solids];
      for (let n = 0; n < 2; n++) {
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
    // Devolve o portal atingido (ou null) para a posição do centro do caminhão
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
      if (this.teleporting || this.indoor || this.portalCooldown > 0) return;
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
        const heading = typeof p.arrive.heading === 'number' ? p.arrive.heading : t.heading;

        if (!fromFoot) {
          this.truckSeg = to;
          t.heading = heading;
          t.cx = nx;
          t.cy = ny;
          t.rx = nx - Math.cos(t.heading) * TRUCK.rearToCenter;
          t.ry = ny - Math.sin(t.heading) * TRUCK.rearToCenter;
        }
        t.portalHit = null;

        this.setSegment(to);
        if (fromFoot) {
          this.p.setPosition(
            clamp(nx, to.ox + PLAYER.radius, to.ox + to.w - PLAYER.radius),
            clamp(ny, to.oy + PLAYER.radius, to.oy + to.h - PLAYER.radius)
          );
          this.p.rotation = heading;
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
      if (z.seg !== this.truckSeg.id) return false;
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

      if (!this.indoor && this.truckSeg.id === this.seg.id && this.hasPersonalTruck()) {
        this.pushPlayerOutOfTruck();
      }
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
        if (this.hasPersonalTruck() && this.truckSeg.id === this.seg.id) {
          const d = this.doorWorld();
          cands.push({ id: 'truck-enter', label: 'Entrar no Caminhão', x: d.x, y: d.y, r: PLAYER.enterDist });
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
    }

    tryEnter() {
      if (!this.hasPersonalTruck()) {
        TC.ui.flash('Compre seu caminhão pessoal na loja do escritório.');
        return;
      }
      if (this.truckSeg.id !== this.seg.id) {
        TC.ui.flash('Seu caminhão está em ' + this.truckSeg.name + '.');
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
        this.syncOutdoorVisibility();
        const slot = TC.multiplayer && TC.multiplayer.getSpawnIndex
          ? clamp(TC.multiplayer.getSpawnIndex(), 0, ROOM_SPAWNS.length - 1)
          : 0;
        this.p.setPosition(ROOM_SPAWNS[slot].x, ROOM_SPAWNS[slot].y);
        this.p.rotation = -Math.PI / 2; // entrou olhando para o fundo da sala
        cam.stopFollow();
        cam.removeBounds();
        cam.setBackgroundColor('#0d1117');
        this.applyZoom();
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
        this.syncOutdoorVisibility();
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
