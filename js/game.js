/* ============================================================
   TRUCK CITY - game.js  (Mapa Expandido: Coordenadas Limpas v2)
   - Segmentos sem sobreposição (grid alinhado)
   - Portais nas pistas centrais (arrive x=600/y=600)
   - Solids nos guardrails reais (x=320/872 ou y=320/872)
   - Fácil: apenas City; Médio/Difícil: Mapa completo
   ============================================================ */
(function () {
  'use strict';

  const TC = window.TC;
  const CFG = TC.cfg;
  const ART = TC.art;
  const ART2 = TC.art2;
  const STORE = TC.store;
  const RURAL = TC.rural;

  /* ================= CONFIG ================= */
  const COLLISIONS = { truck: true, player: true };
  const TRUCK = { halfL: 70, halfW: 27, wheelbase: 90, rearToCenter: 45, door: { x: 40, y: -27 }, maxFwd: 280, maxRev: 90, accel: 110, revAccel: 70, brake: 380, roll: 60, drag: 0.2, steerLow: 0.62, steerHigh: 0.22, steerRate: 1.9, steerReturn: 2.6, exitMaxSpeed: 40, spawn: { x: 1000, y: 1800, heading: -Math.PI/2 } };
  const TRUCK_RADIUS = Math.hypot(TRUCK.halfL, TRUCK.halfW);
  const PLAYER = { radius: 11, speed: 150, enterDist: 70 };
  const DWELL_TIME = 2, ZONE_TOL = 10;

  // Faixas: Vertical (x local) | Horizontal (y local)
  // Pista centralizada no segmento de 1200px: roadX=344, roadW=512 -> centro ~600. Faixas em 456,552,648,744.
  const LANES_V = [ { x: 456, dir: 1 }, { x: 552, dir: 1 }, { x: 648, dir: -1 }, { x: 744, dir: -1 } ];
  const LANES_H = [ { y: 456, dir: 1 }, { y: 552, dir: 1 }, { y: 648, dir: -1 }, { y: 744, dir: -1 } ];

  /* ================= SEGMENTOS (Coordenadas Mundo Fixas) =================
     City:           (0, 0)       2000x2000
     Rural_N:        (0, -1200)   2000x1200  (touch City N)
     Rural_S:        (0, 2000)    2000x1000  (touch City S)
     HW_N:           (-1200, -2400) 4400x1200 (touch Rural_N N)
     HW_E:           (3200, -2400)  1200x6600 (touch HW_N E, HW_S E)
     HW_S:           (-1200, 4200)  4400x1200 (touch Rural_S S, HW_W S, HW_E S)
     HW_W:           (-1200, -2400) 1200x6600 (touch HW_N W, HW_S W, City W)
     NewCity:        (-2800, -2400) 1600x1600 (touch HW_W N)
     Quarry:         (-2800, 900)   1600x1600 (touch HW_W mid-W)
     Sawmill:        (4400, 900)    1600x1600 (touch HW_E mid-E)
     District:       (200, 5400)    1600x1600 (touch HW_S mid-S)
  ======================================================================= */
  const BASE_SEGMENTS = {
    city:     { id: 'city', name: 'TRUCK CITY', sub: 'Centro da cidade', ox: 0, oy: 0, w: 2000, h: 2000, padX: 0, padY: 0, dead: 'Fim da via urbana. Use as saídas para o Anel Rodoviário.' },
    hw_n:     { id: 'hw_n', name: 'BR-116 NORTE', sub: 'Anel Rodoviário · Leste/Oeste', ox: -1200, oy: -2400, w: 4400, h: 1200, padX: 0, padY: 800, traffic: LANES_H, dead: 'Fim do trecho norte do anel.' },
    hw_e:     { id: 'hw_e', name: 'BR-116 LESTE', sub: 'Anel Rodoviário · Sul/Norte', ox: 3200, oy: -2400, w: 1200, h: 6600, padX: 800, padY: 0, traffic: LANES_V, dead: 'Fim do trecho leste do anel.' },
    hw_s:     { id: 'hw_s', name: 'BR-116 SUL', sub: 'Anel Rodoviário · Oeste/Leste', ox: -1200, oy: 4200, w: 4400, h: 1200, padX: 0, padY: 800, traffic: LANES_H, dead: 'Fim do trecho sul do anel.' },
    hw_w:     { id: 'hw_w', name: 'BR-116 OESTE', sub: 'Anel Rodoviário · Norte/Sul', ox: -1200, oy: -2400, w: 1200, h: 6600, padX: 800, padY: 0, traffic: LANES_V, dead: 'Fim do trecho oeste do anel.' },
    newcity:  { id: 'newcity', name: 'NOVA CIDADE', sub: 'Zona de construção', ox: -2800, oy: -2400, w: 1600, h: 1600, padX: 600, padY: 400, dead: 'Oeste → Pedreira | Sul → Anel Oeste.' },
    quarry:   { id: 'quarry', name: 'PEDREIRA', sub: 'Complexo minerador', ox: -2800, oy: 900, w: 1600, h: 1600, padX: 500, padY: 300, dead: 'Norte → Nova Cidade | Sul → Anel Oeste.' },
    sawmill:  { id: 'sawmill', name: 'SERRARIA', sub: 'Processamento de madeira', ox: 4400, oy: 900, w: 1600, h: 1600, padX: 500, padY: 300, dead: 'Oeste → Anel Leste.' },
    district: { id: 'district', name: 'DISTRITO INDUSTRIAL', sub: 'Zona logística', ox: 200, oy: 5400, w: 1600, h: 1600, padX: 600, padY: 400, dead: 'Norte → Anel Sul.' },
  };

  /* ================= PORTAIS (Alinhados às Pistas Centrais) =================
     MG=80. arrive.x=600 (pista vertical) | arrive.y=600 (pista horizontal)
     Rural roads: center x=1000. City roads: center x=1000/y=1000.
  ======================================================================= */
  const BASE_PORTALS = [
    // City <-> Rural_N (y=0)
    { seg: 'city', edge: 'N', min: 800, max: 1200, to: 'rural_n', arrive: { x: 1000, y: 1150, axis: 'x' }, spread: 150 },
    { seg: 'rural_n', edge: 'S', min: 800, max: 1200, to: 'city', arrive: { x: 1000, y: 50, axis: 'x' }, spread: 150 },
    // Rural_N <-> HW_N (y=-1200 / HW_N local y=1200)
    { seg: 'rural_n', edge: 'N', min: 800, max: 1200, to: 'hw_n', arrive: { x: 2200, y: 600, axis: 'x' }, spread: 150 }, // World x=1000 -> HW_N local x=2200
    { seg: 'hw_n', edge: 'S', min: 2000, max: 2400, to: 'rural_n', arrive: { x: 1000, y: 50, axis: 'x' }, spread: 150 },

    // City <-> Rural_S (y=2000)
    { seg: 'city', edge: 'S', min: 800, max: 1200, to: 'rural_s', arrive: { x: 1000, y: 50, axis: 'x' }, spread: 150 },
    { seg: 'rural_s', edge: 'N', min: 800, max: 1200, to: 'city', arrive: { x: 1000, y: 1950, axis: 'x' }, spread: 150 },
    // Rural_S <-> HW_S (y=3000 / HW_S local y=0)
    { seg: 'rural_s', edge: 'S', min: 800, max: 1200, to: 'hw_s', arrive: { x: 2200, y: 600, axis: 'x' }, spread: 150 }, // World x=1000 -> HW_S local x=2200
    { seg: 'hw_s', edge: 'N', min: 2000, max: 2400, to: 'rural_s', arrive: { x: 1000, y: 950, axis: 'x' }, spread: 150 },

    // City <-> HW_W (x=0 / HW_W local x=1200) | World y=1000 -> HW_W local y=3400
    { seg: 'city', edge: 'W', min: 800, max: 1200, to: 'hw_w', arrive: { x: 600, y: 3400, axis: 'y' }, spread: 150 },
    { seg: 'hw_w', edge: 'E', min: 3200, max: 3600, to: 'city', arrive: { x: 50, y: 1000, axis: 'y' }, spread: 150 },
    // City <-> HW_E (x=2000 / HW_E local x=0) | World y=1000 -> HW_E local y=3400
    { seg: 'city', edge: 'E', min: 800, max: 1200, to: 'hw_e', arrive: { x: 600, y: 3400, axis: 'y' }, spread: 150 },
    { seg: 'hw_e', edge: 'W', min: 3200, max: 3600, to: 'city', arrive: { x: 1950, y: 1000, axis: 'y' }, spread: 150 },

    // HW_N <-> HW_W (NW Corner -1200, -2400)
    { seg: 'hw_n', edge: 'W', min: 400, max: 800, to: 'hw_w', arrive: { x: 600, y: 400, axis: 'y' }, spread: 100 },
    { seg: 'hw_w', edge: 'N', min: 400, max: 800, to: 'hw_n', arrive: { x: 400, y: 600, axis: 'x' }, spread: 100 },
    // HW_N <-> HW_E (NE Corner 3200, -2400) HW_N local x=4400
    { seg: 'hw_n', edge: 'E', min: 400, max: 800, to: 'hw_e', arrive: { x: 600, y: 400, axis: 'y' }, spread: 100 },
    { seg: 'hw_e', edge: 'N', min: 400, max: 800, to: 'hw_n', arrive: { x: 4000, y: 600, axis: 'x' }, spread: 100 },

    // HW_S <-> HW_W (SW Corner -1200, 4200) HW_W local y=6600
    { seg: 'hw_s', edge: 'W', min: 400, max: 800, to: 'hw_w', arrive: { x: 600, y: 6200, axis: 'y' }, spread: 100 },
    { seg: 'hw_w', edge: 'S', min: 400, max: 800, to: 'hw_s', arrive: { x: 400, y: 600, axis: 'x' }, spread: 100 },
    // HW_S <-> HW_E (SE Corner 3200, 4200) HW_S local x=4400
    { seg: 'hw_s', edge: 'E', min: 400, max: 800, to: 'hw_e', arrive: { x: 600, y: 6200, axis: 'y' }, spread: 100 },
    { seg: 'hw_e', edge: 'S', min: 400, max: 800, to: 'hw_s', arrive: { x: 4000, y: 600, axis: 'x' }, spread: 100 },

    // HW_W <-> NewCity (HW_W x=0, y~800 | NewCity x=1600, y~800)
    { seg: 'hw_w', edge: 'W', min: 600, max: 1000, to: 'newcity', arrive: { x: 1550, y: 800, axis: 'y' }, spread: 150 },
    { seg: 'newcity', edge: 'E', min: 600, max: 1000, to: 'hw_w', arrive: { x: 50, y: 800, axis: 'y' }, spread: 150 },

    // HW_W <-> Quarry (HW_W x=0, y~4100 | Quarry x=1600, y~800)
    { seg: 'hw_w', edge: 'W', min: 3900, max: 4300, to: 'quarry', arrive: { x: 1550, y: 800, axis: 'y' }, spread: 150 },
    { seg: 'quarry', edge: 'E', min: 600, max: 1000, to: 'hw_w', arrive: { x: 50, y: 4100, axis: 'y' }, spread: 150 },

    // HW_E <-> Sawmill (HW_E x=1200, y~4100 | Sawmill x=0, y~800)
    { seg: 'hw_e', edge: 'E', min: 3900, max: 4300, to: 'sawmill', arrive: { x: 50, y: 800, axis: 'y' }, spread: 150 },
    { seg: 'sawmill', edge: 'W', min: 600, max: 1000, to: 'hw_e', arrive: { x: 1150, y: 4100, axis: 'y' }, spread: 150 },

    // HW_S <-> District (HW_S y=1200, x~2200 | District y=0, x~800)
    { seg: 'hw_s', edge: 'S', min: 2000, max: 2400, to: 'district', arrive: { x: 800, y: 50, axis: 'x' }, spread: 150 },
    { seg: 'district', edge: 'N', min: 600, max: 1000, to: 'hw_s', arrive: { x: 2200, y: 1150, axis: 'x' }, spread: 150 },
  ];

  /* ================= ZONAS BASE ================= */
  const BASE_ZONES = {
    cargo:     { seg: 'city',     x: 1180, y: 1110, w: 300, h: 170, color: 0xffd400, label: 'ZONA DE CARGA' },
    work:      { seg: 'city',     x: 180,  y: 720,  w: 300, h: 170, color: 0x2f7df6, label: 'ZONA DE OBRA' },
    build:     { seg: 'newcity',  x: 200,  y: 1000, w: 300, h: 170, color: 0xff5a5f, label: 'ZONA DE CONSTRUÇÃO' },
    quarry_z:  { seg: 'quarry',   x: 200,  y: 1000, w: 300, h: 170, color: 0x9b59b6, label: 'PEDREIRA - CARREGAMENTO' },
    sawmill_z: { seg: 'sawmill',  x: 1100, y: 1000, w: 300, h: 170, color: 0x2ecc71, label: 'SERRARIA - EXPEDIÇÃO' },
    warehouse: { seg: 'district', x: 200,  y: 720,  w: 300, h: 170, color: 0xff8a3d, label: 'ARMAZÉM CENTRAL' },
    port:      { seg: 'district', x: 1100, y: 720,  w: 300, h: 170, color: 0x1abc9c, label: 'PORTO SECO' },
  };

  /* ================= CONSTANTES FIXAS ================= */
  const OFFICE = CFG.office, OFFICE_DOOR = { x: 1350, y: 792, r: 72 }, OFFICE_EXIT = { x: 1350, y: 812 };
  const ROOM = CFG.room, ROOM_WALK = { x0: ROOM.x+26, y0: ROOM.y+100, x1: ROOM.x+ROOM.w-26, y1: ROOM.y+ROOM.h-26 }, ROOM_SPAWN = { x: ROOM.x+400, y: ROOM.y+440 }, ROOM_EXIT = { x: ROOM.x+400, y: ROOM.y+515, r: 64 }, ROOM_PC = { x: ROOM.x+570, y: ROOM.y+222, r: 76 };
  const TREES = [[120,120],[310,80],[520,150],[730,100],[210,205],[110,570],[300,620],[520,560],[720,640],[640,790],[90,790],[1210,100],[1370,70],[1500,160],[1290,200],[1190,220],[1200,1400],[1420,1480],[1280,1650],[1500,1780],[1180,1880],[1380,1900],[150,1280],[400,1400],[700,1320],[260,1650],[520,1850],[800,1600],[100,1900],[460,1940],[1880,180],[1920,640],[1900,1300],[1850,1700],[1930,1900],[1170,835],[1530,835]];

  /* ================= HELPERS ================= */
  const clamp = Phaser.Math.Clamp, lerp = (a,b,t)=>a+(b-a)*t, approach = (v,t,s)=>(v<t?Math.min(v+s,t):Math.max(v-s,t));
  function toWorld(t, lx, ly){ const c=Math.cos(t.heading), s=Math.sin(t.heading); return {x:t.cx+lx*c-ly*s, y:t.cy+lx*s+ly*c}; }
  function fmtTime(s){s=Math.max(0,Math.ceil(s));const m=Math.floor(s/60);return m+':'+(s%60<10?'0':'')+s%60;}
  function fmtDist(px){const m=px/4; return m>=1000?(m/1000).toFixed(1).replace('.',',')+' km':Math.max(10,Math.round(m/10)*10)+' m';}

  /* ================= WORLD SCENE ================= */
  class WorldScene extends Phaser.Scene {
    constructor(){ super('World'); }
    init(data){ this.difficulty = data?.difficulty || TC.difficulty; this.isExpanded = this.difficulty.map === 'expanded'; }

    create(){
      if(this.isExpanded){
        this.SEGMENTS = { ...BASE_SEGMENTS, ...RURAL.SEGMENTS };
        this.PORTALS = [ ...BASE_PORTALS, ...RURAL.PORTALS ];
        this.ZONES = { ...BASE_ZONES, ...RURAL.ZONES };
        this.ZONE_KEYS = [ ...Object.keys(BASE_ZONES), ...RURAL.ZONE_KEYS ];
      }else{
        this.SEGMENTS = { city: BASE_SEGMENTS.city };
        this.PORTALS = [];
        this.ZONES = { cargo: BASE_ZONES.cargo, work: BASE_ZONES.work };
        this.ZONE_KEYS = Object.keys(this.ZONES);
        this.SEGMENTS.city.dead = 'Fim do mapa clássico. Volte para a cidade.';
      }

      this.seg = this.SEGMENTS.city; this.state='driving'; this.indoor=false; this.uiOpen=false; this.busy=false; this.teleporting=false; this.target=null; this.stuckTime=0; this.interaction=null; this.zoneInside={}; this.zoneGfx={}; this.solids={}; this.inSolids=[]; this.portalCooldown=0; this.noticeCooldown=0; this.hitCooldown=0; this.dwell=0; this.paintKey=null; this.cargoKey=null; this.beaconKey=undefined; this.blockers=[{x:0,y:0,r:72,hw:40},{x:0,y:0,r:14,hw:14}];
      Object.keys(this.SEGMENTS).forEach(id=>this.solids[id]=[]);

      this.buildTextures(); this.traffic = TC.createTraffic(this);

      this.buildCity();
      if(this.isExpanded){
        RURAL.buildRuralNorth(this); RURAL.buildRuralSouth(this);
        this.buildHighwayRing();
        this.buildNewCity(); this.buildQuarry(); this.buildSawmill(); this.buildDistrict();
      }
      this.buildIndoor();

      this.createTruck(); this.createPlayer(); this.createBeacon(); this.createInput(); this.refreshTruckLook();
      const cam=this.cameras.main; this.applyBounds(); cam.startFollow(this.truckView,true,0.08,0.08); cam.centerOn(this.truckView.x,this.truckView.y);
      this.scale.on('resize',this.applyZoom,this); this.applyZoom(); this.events.on(Phaser.Scenes.Events.RENDER,this.positionAction,this);
      TC.ui.setDriving(true); TC.ui.banner(this.seg.name, this.seg.sub);
    }

    /* --- CAMERA --- */
    applyBounds(){ const s=this.seg; this.cameras.main.setBounds(s.ox-s.padX, s.oy-s.padY, s.w+2*s.padX, s.h+2*s.padY); }
    applyZoom(){ const cam=this.cameras.main,w=this.scale.width,h=this.scale.height; if(this.indoor){const z=clamp(Math.min(w/(ROOM.w+80),h/(ROOM.h+80)),0.35,1.4);cam.setZoom(z);cam.centerOn(ROOM.x+ROOM.w/2,ROOM.y+ROOM.h/2);}else{cam.setZoom(clamp(Math.min(w,h)/620,0.7,1.2));} }
    setSegment(seg){ this.seg=seg; this.traffic.setSegment(seg); this.applyBounds(); this.applyZoom(); }

    /* --- TEXTURES --- */
    makeTexture(key,w,h,fn){ if(this.textures.exists(key)) return; const g=this.make.graphics({x:0,y:0,add:false}); fn(g); g.generateTexture(key,w,h); g.destroy(); }
    buildTextures(){
      this.makeTexture('tex-ground',2000,2000,ART.drawGround); this.makeTexture('tex-office',390,320,ART.drawOfficeTexture); this.makeTexture('tex-tree',72,72,ART.drawTree); this.makeTexture('tex-room',ROOM.w,ROOM.h,ART.drawRoom); this.makeTexture('tex-grass',128,128,ART.drawGrassTile); this.makeTexture('tex-asphalt',128,128,ART.drawAsphaltTile); this.makeTexture('tex-concrete',128,128,ART.drawConcreteTile); this.makeTexture('tex-hwy',512,256,ART.drawHighwayTile); this.makeTexture('tex-rail',16,128,ART.drawRailTile); this.makeTexture('tex-warehouse',440,280,ART.drawWarehouse);
      if(!this.textures.exists('tex-hwy-h')){ const g=this.make.graphics({x:0,y:0,add:false}),W=256,H=512,SH=64; g.fillStyle(0x34353b,1);g.fillRect(0,0,W,H);g.fillStyle(0x4b4c53,1);g.fillRect(0,0,W,SH);g.fillRect(0,H-SH,W,SH);const rnd=ART.mulberry32(7);for(let i=0;i<520;i++){g.fillStyle(rnd()<0.5?0x3e3f46:0x2b2c31,0.65);g.fillRect(Math.floor(rnd()*W),Math.floor(rnd()*H),2,2);}g.fillStyle(0x000000,0.12);[64+48,64+144,128+48,128+144].forEach(c=>{g.fillRect(c-5,0,10,H);g.fillRect(c+5,0,10,H);});g.fillStyle(0xe8c93a,1);g.fillRect(126,0,4,H);g.fillRect(130,0,4,H);g.fillStyle(0xf2f2f2,1);g.fillRect(62,0,4,H);g.fillRect(190,0,4,H);g.fillStyle(0xf2f2f2,0.7);for(let y=0;y<H;y+=128)g.fillRect(64,y,128,64);g.generateTexture('tex-hwy-h',W,H);g.destroy();}
      if(this.isExpanded){ this.makeTexture('tex-dirt',128,128,ART2.drawDirtTile); this.makeTexture('tex-site',640,420,ART2.drawSite); this.makeTexture('tex-crane',220,220,ART2.drawCrane); this.makeTexture('tex-quarry',700,280,ART2.drawQuarry); this.makeTexture('tex-sawmill',700,280,ART2.drawSawmill); }
    }
    addSolid(list,x,y,w,h){ list.push({x,y,w,h,cx:x+w/2,cy:y+h/2,r:Math.hypot(w,h)/2}); }
    addSign(x,y,t,bg){ return this.add.text(x,y,t,{fontFamily:'monospace',fontSize:'15px',fontStyle:'bold',color:'#fff',backgroundColor:bg||'#0b6b3a',padding:{x:8,y:5}}).setOrigin(0.5).setDepth(6); }

    /* --- CITY --- */
    buildCity(){ const sol=this.solids.city; this.add.image(0,0,'tex-ground').setOrigin(0).setDepth(0); this.makeZone('cargo'); this.makeZone('work'); this.buildCityExits(); this.add.image(OFFICE.x-10,OFFICE.y-20,'tex-office').setOrigin(0).setDepth(4); this.add.text(OFFICE.x+OFFICE.w/2,OFFICE.y+80,'TRUCK CITY',{fontFamily:'monospace',fontSize:'30px',fontStyle:'bold',color:'#e6eef9',stroke:'#2c3a4d',strokeThickness:4}).setOrigin(0.5).setDepth(5).setAlpha(0.92); this.add.text(OFFICE.x+OFFICE.w/2,OFFICE.y+112,'LOGÍSTICA & OBRAS',{fontFamily:'monospace',fontSize:'13px',color:'#c9d6e8'}).setOrigin(0.5).setDepth(5).setAlpha(0.9); this.addSolid(sol,OFFICE.x,OFFICE.y,OFFICE.w,OFFICE.h); CFG.hedges.forEach(h=>this.addSolid(sol,h.x,h.y,h.w,h.h)); TREES.forEach(p=>{this.add.image(p[0],p[1],'tex-tree').setOrigin(0.5,0.47).setDepth(12);this.addSolid(sol,p[0]-17,p[1]-17,34,34);}); }
    buildCityExits(){ const g=this.add.graphics().setDepth(1.5), arrow=(cx,cy,a)=>{const rot=(x,y)=>new Phaser.Geom.Point(cx+x*Math.cos(a)-y*Math.sin(a),cy+x*Math.sin(a)+y*Math.cos(a));g.fillStyle(0xffffff,0.85);g.fillPoints([rot(30,0),rot(4,-24),rot(4,24)],true);g.fillPoints([rot(4,-8),rot(-26,-8),rot(-26,8),rot(4,8)],true);}; [[1000,100],[1700,100]].forEach(r=>{g.fillStyle(0xffd400,0.55);g.fillRect(r[0]-r[1],-6,r[1]*2,6);arrow(r[0],-100,-Math.PI/2);arrow(r[0],-180,-Math.PI/2);this.addSign(r[0],-140,'▲ ANEL NORTE / NOVA CIDADE');}); [[1000,100],[1700,100]].forEach(r=>{g.fillStyle(0xffd400,0.55);g.fillRect(r[0]-r[1],2000,r[1]*2,6);arrow(r[0],2100,Math.PI/2);arrow(r[0],2180,Math.PI/2);this.addSign(r[0],2140,'▼ ANEL SUL / DISTRITO');}); g.fillStyle(0xffd400,0.55);g.fillRect(-6,900,6,200);arrow(-100,1000,Math.PI);arrow(-180,1000,Math.PI);this.addSign(-140,1000,'◀ ANEL OESTE / PEDREIRA'); g.fillStyle(0xffd400,0.55);g.fillRect(2000,900,6,200);arrow(2100,1000,0);arrow(2180,1000,0);this.addSign(2140,1000,'ANEL LESTE / SERRARIA ▶'); }
    makeZone(key){ const z=this.ZONES[key]; this.zoneGfx[key]=this.add.graphics().setDepth(2); this.drawZone(key,false); this.add.text(z.x+z.w/2,z.y+z.h/2,z.label,{fontFamily:'monospace',fontSize:'22px',fontStyle:'bold',color:'#fff',stroke:'#000',strokeThickness:4}).setOrigin(0.5).setDepth(3); }
    drawZone(key,act){ const z=this.ZONES[key],g=this.zoneGfx[key]; g.clear();g.fillStyle(z.color,act?0.75:0.32);g.fillRect(z.x,z.y,z.w,z.h);g.lineStyle(2,z.color,act?0.5:0.28);for(let d=24;d<z.w+z.h;d+=24)g.lineBetween(z.x+Math.min(d,z.w),z.y+Math.max(0,d-z.w),z.x+Math.max(0,d-z.h),z.y+Math.min(d,z.h));g.lineStyle(4,z.color,1);g.strokeRect(z.x,z.y,z.w,z.h); }

    /* --- ANEL RODOVIÁRIO (Solids nos Guardrails Reais) --- */
    buildHighwayRing(){ this._buildHwyHoriz('hw_n', -1200, -2400, 4400, 1200, 99, 'NORTE'); this._buildHwyVert('hw_e', 3200, -2400, 1200, 6600, 100, 'LESTE'); this._buildHwyHoriz('hw_s', -1200, 4200, 4400, 1200, 101, 'SUL'); this._buildHwyVert('hw_w', -1200, -2400, 1200, 6600, 102, 'OESTE'); }

    // Horizontal: Road Y 344..856 (center 600). Rails at Y 320 and 872.
    _buildHwyHoriz(id, ox, oy, w, h, seed, name){
      const S=this.SEGMENTS[id], sol=this.solids[id], rnd=ART.mulberry32(seed);
      this.add.tileSprite(ox, oy-S.padY, w, h+2*S.padY, 'tex-grass').setOrigin(0).setDepth(0);
      this.add.tileSprite(ox, oy, w, h, 'tex-asphalt').setOrigin(0).setDepth(1);
      // Guardrails (Solids + Visual)
      this.add.tileSprite(ox, oy-16, w, 16, 'tex-rail').setOrigin(0).setDepth(3);
      this.add.tileSprite(ox, oy+h, w, 16, 'tex-rail').setOrigin(0).setDepth(3);
      this.addSolid(sol, ox, oy-32, w, 32); // Top rail solid
      this.addSolid(sol, ox, oy+h, w, 32);  // Bottom rail solid
      // Markings
      const mg=this.add.graphics().setDepth(2);
      mg.fillStyle(0xe8c93a,1); mg.fillRect(ox, oy+534, w, 4); mg.fillRect(ox, oy+538, w, 4); // Yellow center (y=536)
      mg.fillStyle(0xf2f2f2,1); mg.fillRect(ox, oy+62, w, 4); mg.fillRect(ox, oy+h-66, w, 4); // White edges (y=320/872 approx)
      mg.fillStyle(0xf2f2f2,0.7); for(let x=0;x<w;x+=80){ mg.fillRect(ox+x, oy+440, 40, 4); mg.fillRect(ox+x, oy+632, 40, 4); } // Dashed between lanes
      this.addSign(ox+200, oy+600, name+' · ANEL');
      for(let x=200;x<w;x+=400){ this.add.image(ox+x, oy-200, 'tex-tree').setOrigin(0.5,0.47).setDepth(12); this.add.image(ox+x, oy+h+200, 'tex-tree').setOrigin(0.5,0.47).setDepth(12); }
    }

    // Vertical: Road X 344..856 (center 600). Rails at X 320 and 872.
    _buildHwyVert(id, ox, oy, w, h, seed, name){
      const S=this.SEGMENTS[id], sol=this.solids[id], rnd=ART.mulberry32(seed);
      this.add.tileSprite(ox-S.padX, oy, w+2*S.padX, h, 'tex-grass').setOrigin(0).setDepth(0);
      this.add.tileSprite(ox, oy, w, h, 'tex-asphalt').setOrigin(0).setDepth(1);
      // Guardrails
      this.add.tileSprite(ox-16, oy, 16, h, 'tex-rail').setOrigin(0).setDepth(3);
      this.add.tileSprite(ox+w, oy, 16, h, 'tex-rail').setOrigin(0).setDepth(3);
      this.addSolid(sol, ox-32, oy, 32, h); // Left rail solid
      this.addSolid(sol, ox+w, oy, 32, h);  // Right rail solid
      // Markings
      const mg=this.add.graphics().setDepth(2);
      mg.fillStyle(0xe8c93a,1); mg.fillRect(ox+534, oy, 4, h); mg.fillRect(ox+538, oy, 4, h); // Yellow center (x=536)
      mg.fillStyle(0xf2f2f2,1); mg.fillRect(ox+62, oy, 4, h); mg.fillRect(ox+w-66, oy, 4, h); // White edges (x=320/872 approx)
      mg.fillStyle(0xf2f2f2,0.7); for(let y=0;y<h;y+=80){ mg.fillRect(ox+440, oy+y, 4, 40); mg.fillRect(ox+632, oy+y, 4, 40); } // Dashed
      this.addSign(ox+600, oy+200, name+' · ANEL');
      for(let y=200;y<h;y+=400){ this.add.image(ox-200, oy+y, 'tex-tree').setOrigin(0.5,0.47).setDepth(12); this.add.image(ox+w+200, oy+y, 'tex-tree').setOrigin(0.5,0.47).setDepth(12); }
    }

    /* --- DESTINOS --- */
    buildNewCity(){ const S=this.SEGMENTS.newcity, sol=this.solids.newcity, ox=S.ox, oy=S.oy; this.add.tileSprite(ox-S.padX,oy-S.padY,S.w+2*S.padX,S.h+2*S.padY,'tex-dirt').setOrigin(0).setDepth(0); this.add.tileSprite(ox+600,oy,200,S.h,'tex-asphalt').setOrigin(0).setDepth(1); this.add.tileSprite(ox,oy+600,S.w,200,'tex-asphalt').setOrigin(0).setDepth(1); const g=this.add.graphics().setDepth(2); g.fillStyle(0xe8d44d,1);for(let y=0;y<S.h;y+=80)g.fillRect(ox+698,oy+y,4,40);for(let x=0;x<S.w;x+=80)g.fillRect(ox+x,oy+698,40,4); g.fillStyle(0xf2f2f2,0.8);g.fillRect(ox+606,oy,4,S.h);g.fillRect(ox+790,oy,4,S.h);g.fillRect(ox,oy+606,S.w,4);g.fillRect(ox,oy+790,S.w,4); this.makeZone('build'); this.add.image(ox+60,oy+60,'tex-site').setOrigin(0).setDepth(4);this.addSolid(sol,ox+60,oy+60,640,420); [[250,220],[520,330]].forEach(p=>this.add.image(ox+60+p[0],oy+60+p[1],'tex-crane').setDepth(15)); const m=this.add.graphics().setDepth(4); [[1350,250,0xd9c07a],[1120,160,0xb0aca4]].forEach(p=>{m.fillStyle(0x000000,0.22);m.fillCircle(ox+p[0]+6,oy+p[1]+8,62);m.fillStyle(p[2],1);m.fillCircle(ox+p[0],oy+p[1],62);m.fillStyle(0xffffff,0.2);m.fillCircle(ox+p[0]-12,oy+p[1]-12,30);this.addSolid(sol,ox+p[0]-56,oy+p[1]-56,112,112);}); this.add.text(ox+1180,oy+800,'NOVA CIDADE\nEM CONSTRUÇÃO',{fontFamily:'monospace',fontSize:'24px',fontStyle:'bold',color:'#fff',align:'center',backgroundColor:'#b8431f',padding:{x:12,y:8}}).setOrigin(0.5).setDepth(6); this.addSign(ox+800,oy+1500,'▼ ANEL OESTE → PEDREIRA  |  ANEL LESTE → SERRARIA'); }
    buildQuarry(){ const S=this.SEGMENTS.quarry, sol=this.solids.quarry, ox=S.ox, oy=S.oy; this.add.tileSprite(ox-S.padX,oy-S.padY,S.w+2*S.padX,S.h+2*S.padY,'tex-dirt').setOrigin(0).setDepth(0); this.add.tileSprite(ox,oy+300,S.w,200,'tex-asphalt').setOrigin(0).setDepth(1); const g=this.add.graphics().setDepth(2); g.fillStyle(0xf2f2f2,0.8);g.fillRect(ox,oy+308,S.w,3);g.fillRect(ox,oy+489,S.w,3); g.fillStyle(0xe8d44d,1);for(let x=0;x<S.w;x+=80)g.fillRect(ox+x,oy+398,40,4); this.add.image(ox+100,oy+6,'tex-quarry').setOrigin(0).setDepth(4);this.addSolid(sol,ox+100,oy,700,272); this.addSign(ox+450,oy+288,'PEDREIRA SÃO JORGE','#7a3b12'); this.makeZone('quarry_z'); }
    buildSawmill(){ const S=this.SEGMENTS.sawmill, sol=this.solids.sawmill, ox=S.ox, oy=S.oy; this.add.tileSprite(ox-S.padX,oy-S.padY,S.w+2*S.padX,S.h+2*S.padY,'tex-grass').setOrigin(0).setDepth(0); this.add.tileSprite(ox,oy+300,S.w,200,'tex-asphalt').setOrigin(0).setDepth(1); const g=this.add.graphics().setDepth(2); g.fillStyle(0xf2f2f2,0.8);g.fillRect(ox,oy+308,S.w,3);g.fillRect(ox,oy+489,S.w,3); g.fillStyle(0xe8d44d,1);for(let x=0;x<S.w;x+=80)g.fillRect(ox+x,oy+398,40,4); this.add.image(ox+100,oy+6,'tex-sawmill').setOrigin(0).setDepth(4);this.addSolid(sol,ox+100,oy,700,272); this.addSign(ox+450,oy+288,'SERRARIA PINHEIRO','#2e7d32'); this.makeZone('sawmill_z'); for(let x=120;x<S.w;x+=240){const ty=oy+740+((x*7)%30);this.add.image(ox+x,ty,'tex-tree').setOrigin(0.5,0.47).setDepth(12);this.addSolid(sol,ox+x-17,ty-17,34,34);} }
    buildDistrict(){ const S=this.SEGMENTS.district, sol=this.solids.district, ox=S.ox, oy=S.oy; const rnd=ART.mulberry32(5); this.add.tileSprite(ox-S.padX,oy-S.padY,S.w+2*S.padX,S.h+2*S.padY,'tex-grass').setOrigin(0).setDepth(0); this.add.tileSprite(ox,oy,S.w,S.h,'tex-concrete').setOrigin(0).setDepth(0.2); this.add.tileSprite(ox+700,oy,200,520,'tex-asphalt').setOrigin(0).setDepth(1); this.add.tileSprite(ox+80,oy+500,1440,220,'tex-asphalt').setOrigin(0).setDepth(1); const g=this.add.graphics().setDepth(2); g.fillStyle(0xe8d44d,1);for(let y=0;y<500;y+=80)g.fillRect(ox+798,oy+y,4,40);for(let x=80;x<1520;x+=80){if(x+40>700&&x<900)continue;g.fillRect(ox+x,oy+608,40,4);}g.fillStyle(0xf2f2f2,0.8);g.fillRect(ox+706,oy,4,500);g.fillRect(ox+890,oy,4,500);g.fillRect(ox+80,oy+506,620,4);g.fillRect(ox+900,oy+506,620,4);g.fillRect(ox+80,oy+710,1440,4);g.lineStyle(10,0x3b3f45,1);g.strokeRect(ox+5,oy+5,S.w-10,S.h-10); this.makeZone('warehouse');this.makeZone('port'); const label=(x,y,t)=>this.add.text(x,y,t,{fontFamily:'monospace',fontSize:'20px',fontStyle:'bold',color:'#fff',stroke:'#1d2733',strokeThickness:4}).setOrigin(0.5).setDepth(5).setAlpha(0.95); this.add.image(ox+130,oy+930,'tex-warehouse').setOrigin(0).setDepth(4);this.addSolid(sol,ox+130,oy+930,432,272);label(ox+346,oy+1040,'ARMAZÉM CENTRAL'); this.add.image(ox+1040,oy+110,'tex-warehouse').setOrigin(0).setDepth(4);this.addSolid(sol,ox+1040,oy+110,432,272);label(ox+1256,oy+220,'GALPÃO LOGÍSTICO'); const gc=this.add.graphics().setDepth(4); const b1=this._containerBlock(gc,ox+960,oy+930,5,5,rnd);this.addSolid(sol,ox+960,oy+930,b1.w,b1.h); const b2=this._containerBlock(gc,ox+100,oy+70,6,4,rnd);this.addSolid(sol,ox+100,oy+70,b2.w,b2.h); const b3=this._containerBlock(gc,ox+100,oy+300,6,4,rnd);this.addSolid(sol,ox+100,oy+300,b3.w,b3.h); this.addSign(ox+1000,oy+60,'DISTRITO INDUSTRIAL ▸'); [[150,1450],[400,1520],[700,1450],[1000,1530],[1300,1460],[1500,1540]].forEach(p=>{this.add.image(ox+p[0],oy+p[1],'tex-tree').setOrigin(0.5,0.47).setDepth(12);this.addSolid(sol,ox+p[0]-17,oy+p[1]-17,34,34);}); }
    _containerBlock(g,x,y,cols,rows,rnd){ const cw=84,ch=34,gap=4,pal=[0xc0392b,0x2980b9,0x27ae60,0xe67e22,0x8e44ad,0x16a085,0xf1c40f,0x7f8c8d]; for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const cx=x+c*(cw+gap),cy=y+r*(ch+gap);g.fillStyle(0x000000,0.25);g.fillRect(cx+3,cy+4,cw,ch);g.fillStyle(pal[Math.floor(rnd()*pal.length)],1);g.fillRect(cx,cy,cw,ch);g.fillStyle(0x000000,0.18);for(let i=1;i<7;i++)g.fillRect(cx+i*12,cy,2,ch);g.lineStyle(2,0x000000,0.35);g.strokeRect(cx,cy,cw,ch);} return {w:cols*(cw+gap),h:rows*(ch+gap)}; }

    /* --- INDOOR --- */
    buildIndoor(){ this.add.image(ROOM.x,ROOM.y,'tex-room').setOrigin(0).setDepth(1); const S=(x,y,w,h)=>this.addSolid(this.inSolids,ROOM.x+x,ROOM.y+y,w,h); S(40,100,190,56);S(250,100,44,50);S(298,100,44,50);S(370,104,28,36);S(460,100,220,100);S(716,104,40,40);S(90,330,200,110);S(540,420,170,70);S(570,350,110,50);S(40,470,40,40);S(730,470,40,40); const glow=this.add.rectangle(ROOM.x+570,ROOM.y+133,98,48,0x6fb4ff,0.1).setBlendMode(Phaser.BlendModes.ADD).setDepth(2); this.tweens.add({targets:glow,alpha:0.2,duration:1400,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});}

    /* --- TRUCK --- */
    createTruck(){ const T=TRUCK,h=T.spawn.heading; this.truck={heading:h,speed:0,steer:0,reverseLock:false,portalHit:null,rx:T.spawn.x-Math.cos(h)*T.rearToCenter,ry:T.spawn.y-Math.sin(h)*T.rearToCenter,cx:T.spawn.x,cy:T.spawn.y}; const c=this.add.container(T.spawn.x,T.spawn.y).setDepth(10); const sh=this.add.rectangle(3,5,140,54,0x000000,0.25); const g=this.add.graphics();g.fillStyle(0xc4cad1,1);g.fillRect(-70,-27,92,54);g.lineStyle(2,0x6b7480,1);g.strokeRect(-70,-27,92,54);g.fillStyle(0x0b0b0b,1);g.fillRect(-56,-31,22,8);g.fillRect(-56,23,22,8); this.cargoG=this.add.graphics();this.cabG=this.add.graphics(); this.tailL=this.add.rectangle(-69,-19,3,10,0x6b0000);this.tailR=this.add.rectangle(-69,19,3,10,0x6b0000); const fx=T.wheelbase/2;this.wheelFL=this.add.rectangle(fx,-27,22,8,0x0b0b0b).setStrokeStyle(1,0x8a8a8a);this.wheelFR=this.add.rectangle(fx,27,22,8,0x0b0b0b).setStrokeStyle(1,0x8a8a8a); c.add([sh,g,this.cargoG,this.cabG,this.tailL,this.tailR,this.wheelFL,this.wheelFR]);this.truckView=c; }
    drawCab(hex){const g=this.cabG;g.clear();const b=Phaser.Display.Color.HexStringToColor(hex).color,d=Phaser.Display.Color.HexStringToColor(hex).darken(32).color;g.fillStyle(b,1);g.fillRect(24,-25,46,50);g.lineStyle(2,d,1);g.strokeRect(24,-25,46,50);g.fillStyle(0x1b2a3a,1);g.fillRect(52,-20,12,40);g.fillStyle(0xfff3a0,1);g.fillRect(68,-22,3,9);g.fillRect(68,13,3,9);g.fillStyle(0xffffff,1);g.fillRect(32,-29,16,3);}
    drawCargo(id){const g=this.cargoG;g.clear();if(!id)return;const c=STORE.contract(id);if(!c)return;const f=Phaser.Display.Color.HexStringToColor(c.color).color,e=Phaser.Display.Color.HexStringToColor(c.color).darken(32).color;for(let r=0;r<2;r++)for(let k=0;k<3;k++){const x=-64+k*28,y=-22+r*23;g.fillStyle(f,1);g.fillRect(x,y,26,21);g.lineStyle(2,e,1);g.strokeRect(x,y,26,21);}}
    refreshTruckLook(){const c=STORE.data.paint;if(this.paintKey!==c){this.paintKey=c;this.drawCab(c);}const m=STORE.data.mission,k=m&&m.stage==='transit'?m.id:'';if(this.cargoKey!==k){this.cargoKey=k;this.drawCargo(k);}}

    /* --- PLAYER --- */
    createPlayer(){const sh=this.add.ellipse(2,3,24,22,0x000000,0.25),b=this.add.circle(0,0,PLAYER.radius,0x2d7ff9).setStrokeStyle(2,0xffffff),n=this.add.rectangle(9,0,8,4,0xffffff);this.p=this.add.container(0,0,[sh,b,n]).setDepth(20).setVisible(false);this.marker=this.add.circle(0,0,10,0xffffff,0.15).setStrokeStyle(2,0xffffff).setDepth(5).setVisible(false);}
    createBeacon(){this.beacon=this.add.rectangle(0,0,100,100,0xffffff,0).setStrokeStyle(6,0xffffff,1).setDepth(6).setVisible(false);this.tweens.add({targets:this.beacon,alpha:0.25,duration:700,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});}
    setBeacon(k){const z=k&&this.ZONES[k]&&this.ZONES[k].seg===this.seg.id&&!this.indoor?k:null;if(this.beaconKey===z)return;this.beaconKey=z;if(!z){this.beacon.setVisible(false);return;}const zz=this.ZONES[z];this.beacon.setPosition(zz.x+zz.w/2,zz.y+zz.h/2).setSize(zz.w+16,zz.h+16).setVisible(true);}

    /* --- INPUT --- */
    createInput(){const K=Phaser.Input.Keyboard.KeyCodes;this.keys=this.input.keyboard.addKeys({w:K.W,a:K.A,s:K.S,d:K.D,up:K.UP,left:K.LEFT,down:K.DOWN,right:K.RIGHT,e:K.E,space:K.SPACE});if(this.input.mouse)this.input.mouse.disableContextMenu();this.input.on('pointerdown',p=>{if(this.state!=='foot'||this.busy||this.uiOpen||this.teleporting)return;this.setTarget(p.worldX,p.worldY);});}
    walkArea(){const R=PLAYER.radius;if(this.indoor)return{x0:ROOM_WALK.x0+R,y0:ROOM_WALK.y0+R,x1:ROOM_WALK.x1-R,y1:ROOM_WALK.y1-R};const s=this.seg;return{x0:s.ox+R,y0:s.oy+R,x1:s.ox+s.w-R,y1:s.oy+s.h-R};}
    setTarget(x,y){const A=this.walkArea();this.target={x:clamp(x,A.x0,A.x1),y:clamp(y,A.y0,A.y1)};this.stuckTime=0;this.marker.setPosition(this.target.x,this.target.y).setVisible(true);}
    clearTarget(){this.target=null;this.stuckTime=0;this.marker.setVisible(false);}
    readInput(){const k=this.keys,m=TC.input;const l=k.a.isDown||k.left.isDown||m.left,r=k.d.isDown||k.right.isDown||m.right,u=k.w.isDown||k.up.isDown||m.up,d=k.s.isDown||k.down.isDown||m.down;let a=Phaser.Input.Keyboard.JustDown(k.e)||Phaser.Input.Keyboard.JustDown(k.space);if(TC.consumeAction())a=true;return{left:l,right:r,up:u,down:d,throttle:u||m.gas?1:0,brake:d||m.brake?1:0,steer:clamp((r?1:0)-(l?1:0)+m.wheel,-1,1),action:a};}

    /* --- MAIN LOOP --- */
    update(t,dt){dt=Math.min(dt/1000,0.05);TC.ui.update(dt);if(this.portalCooldown>0)this.portalCooldown-=dt;if(this.noticeCooldown>0)this.noticeCooldown-=dt;if(this.hitCooldown>0)this.hitCooldown-=dt;const f=this.uiOpen||this.busy||this.teleporting;let i=this.readInput();if(f)i={left:0,right:0,up:0,down:0,throttle:0,brake:0,steer:0,action:false};this.interaction=f?null:this.computeInteraction();if(this.teleporting){this.positionAction();return;}if(!this.uiOpen)this.updateTraffic(dt);if(this.state==='driving')this.updateTruck(dt,i,false);else{this.updateTruck(dt,{throttle:0,brake:0,steer:0},true);if(!f)this.updatePlayer(dt,i);}if(i.action)this.handleAction();if(!f&&!this.indoor)this.updateMission(dt);this.checkPortal();this.refreshTruckLook();this.syncVisuals();this.updateZonesAndHud();this.updateObjectiveUi();}
    updateTraffic(dt){const t=this.truck,b=this.blockers;b[0].x=t.cx;b[0].y=t.cy;const ft=this.state==='foot'&&!this.indoor;if(ft){b[1].x=this.p.x;b[1].y=this.p.y;}this.traffic.update(dt,this.cameras.main.worldView,b,ft?2:1);}

    /* --- TRUCK PHYSICS --- */
    updateTruck(dt,i,parked){const T=TRUCK,t=this.truck,M=STORE.mods();const mf=T.maxFwd*M.maxFwd,a=T.accel*M.accel,bf=T.brake*M.brake;let v=t.speed;const g=i.throttle>0,br=i.brake>0;if(!br)t.reverseLock=false;if(parked)v=approach(v,0,bf*0.8*dt);else if(g&&!br){if(v<0)v=Math.min(0,v+bf*dt);else v+=a*(1-0.6*(v/mf))*dt;}else if(br&&!g){if(v>1){v=Math.max(0,v-bf*dt);t.reverseLock=true;}else if(!t.reverseLock)v-=T.revAccel*dt;else v=approach(v,0,bf*dt);}else if(g&&br)v=approach(v,0,bf*dt);else v=approach(v,0,(T.roll+Math.abs(v)*T.drag)*dt);v=clamp(v,-T.maxRev,mf);const sr=clamp(Math.abs(v)/mf,0,1),ms=lerp(T.steerLow,T.steerHigh*M.steerHigh,sr),ts=i.steer*ms,rt=(i.steer!==0?T.steerRate*M.steerRate:T.steerReturn)*dt;t.steer=approach(t.steer,ts,rt);const pv={rx:t.rx,ry:t.ry,heading:t.heading};t.heading+=(v/T.wheelbase)*Math.tan(t.steer)*dt;t.rx+=Math.cos(t.heading)*v*dt;t.ry+=Math.sin(t.heading)*v*dt;let cx=t.rx+Math.cos(t.heading)*T.rearToCenter,cy=t.ry+Math.sin(t.heading)*T.rearToCenter;if(COLLISIONS.truck&&Math.abs(v)>0.01){const hit=this.truckHit(cx,cy,t.heading);if(hit){t.rx=pv.rx;t.ry=pv.ry;t.heading=pv.heading;cx=t.rx+Math.cos(t.heading)*T.rearToCenter;cy=t.ry+Math.sin(t.heading)*T.rearToCenter;const sp=Math.abs(v);v=-v*0.2;const fr=!hit.car||hit.car.stun<=0.3;if(hit.car)this.traffic.hit(hit.car);if(sp>20&&fr)this.applyDamage((sp/mf)*(hit.car?14:12));}}const seg=this.seg,MG=80;const hp=this.state==='driving'?this.portalAt(cx,cy):null;t.portalHit=hp;if(!hp){const ccx=clamp(cx,seg.ox+MG,seg.ox+seg.w-MG),ccy=clamp(cy,seg.oy+MG,seg.oy+seg.h-MG);if(ccx!==cx||ccy!==cy){if(this.state==='driving'&&Math.abs(v)>60&&this.noticeCooldown<=0){this.noticeCooldown=3;TC.ui.flash(seg.dead,2600);}v*=0.6;t.rx+=ccx-cx;t.ry+=ccy-cy;cx=ccx;cy=ccy;}}t.speed=v;t.cx=cx;t.cy=cy;t.brakeLights=br&&v>1;}
    truckHit(cx,cy,hd){const hx=TRUCK.halfL,hy=TRUCK.halfW,cs=Math.cos(hd),sn=Math.sin(hd),ac=Math.abs(cs),as=Math.abs(sn),ex=ac*hx+as*hy,ey=as*hx+ac*hy;const ls=[this.solids[this.seg.id],this.traffic.solids];for(let n=0;n<2;n++)for(const s of ls[n]){const dx=s.cx-cx,dy=s.cy-cy,rr=TRUCK_RADIUS+s.r;if(dx*dx+dy*dy>rr*rr)continue;const hw=s.w/2,hh=s.h/2;if(Math.abs(dx)>=ex+hw)continue;if(Math.abs(dy)>=ey+hh)continue;const du=dx*cs+dy*sn;if(Math.abs(du)>=hx+(hw*ac+hh*as))continue;const dv=-dx*sn+dy*cs;if(Math.abs(dv)>=hy+(hw*as+hh*ac))continue;return s;}return null;}
    applyDamage(d){STORE.damage(d);this.cameras.main.shake(140,0.004);if(this.hitCooldown<=0){this.hitCooldown=1.2;TC.ui.flash('Colisão! Condição: '+Math.round(STORE.data.condition)+'%',1800);}}

    /* --- PORTALS (Use this.SEGMENTS / this.PORTALS) --- */
    portalAt(cx,cy){const seg=this.seg,MG=80,lx=cx-seg.ox,ly=cy-seg.oy;for(const p of this.PORTALS){if(p.seg!==seg.id)continue;let hit=false,lat=0;if(p.edge==='S'){hit=ly>=seg.h-MG;lat=lx;}else if(p.edge==='N'){hit=ly<=MG;lat=lx;}else if(p.edge==='E'){hit=lx>=seg.w-MG;lat=ly;}else{hit=lx<=MG;lat=ly;}if(hit&&lat>=p.min&&lat<=p.max)return p;}return null;}
    checkPortal(){const t=this.truck;if(this.state!=='driving'||this.teleporting||this.indoor||this.portalCooldown>0||!t.portalHit)return;this.startTeleport(t.portalHit);}
    startTeleport(p){this.teleporting=true;this.clearTarget();TC.ui.resetInputs();const cam=this.cameras.main;cam.fadeOut(200,0,0,0);this.time.delayedCall(230,()=>{const t=this.truck,from=this.seg,to=this.SEGMENTS[p.to];const latX=p.edge==='N'||p.edge==='S';const lat=latX?t.cx-from.ox:t.cy-from.oy;const off=clamp(lat-(p.min+p.max)/2,-p.spread,p.spread);let nx=to.ox+p.arrive.x,ny=to.oy+p.arrive.y;if(p.arrive.axis==='x')nx+=off;else ny+=off;t.cx=nx;t.cy=ny;t.rx=nx-Math.cos(t.heading)*TRUCK.rearToCenter;t.ry=ny-Math.sin(t.heading)*TRUCK.rearToCenter;t.portalHit=null;this.setSegment(to);this.syncVisuals();cam.stopFollow();cam.centerOn(nx,ny);cam.startFollow(this.truckView,true,0.08,0.08);cam.fadeIn(240,0,0,0);this.portalCooldown=1.5;this.teleporting=false;TC.ui.banner(to.name,to.sub);});}

    /* --- MISSIONS --- */
    truckCorners(){const hx=TRUCK.halfL,hy=TRUCK.halfW;return[[-hx,-hy],[hx,-hy],[hx,hy],[-hx,hy]].map(c=>toWorld(this.truck,c[0],c[1]));}
    zoneContains(cs,key){const z=this.ZONES[key];if(!z||z.seg!==this.seg.id)return false;const t=ZONE_TOL;return cs.every(p=>p.x>=z.x-t&&p.x<=z.x+z.w+t&&p.y>=z.y-t&&p.y<=z.y+z.h+t);}
    updateMission(dt){const m=STORE.data.mission;if(!m){this.dwell=0;return;}const c=STORE.contract(m.id),zk=m.stage==='pickup'?'cargo':c.to,iz=this.zoneContains(this.truckCorners(),zk),st=Math.abs(this.truck.speed)<6;if(m.stage==='transit'){m.timeLeft-=dt;STORE.markDirty();}if(iz&&st)this.dwell+=dt;else this.dwell=Math.max(0,this.dwell-dt*2);if(this.dwell>=DWELL_TIME){this.dwell=0;if(m.stage==='pickup'){m.stage='transit';m.timeLeft=c.time;m.damage=0;STORE.touch();TC.ui.flash('Carga carregada! Siga para '+STORE.DEST[c.to].name+'.',3400);}else{const r=STORE.completeMission();if(r)this.showSummary(r);}}}
    showSummary(r){const f=STORE.fmt;let h='<div class="sum-card"><div class="sum-head">ENTREGA CONCLUÍDA</div><div class="sum-title">'+r.title+'</div><dl><div><dt>Pagamento base</dt><dd>'+f(r.base)+'</dd></div>';if(r.bonus)h+='<div class="plus"><dt>Bônus rapidez</dt><dd>+'+f(r.bonus)+'</dd></div>';if(r.late)h+='<div class="minus"><dt>Atraso</dt><dd>-'+f(r.late)+'</dd></div>';if(r.dmg)h+='<div class="minus"><dt>Avarias</dt><dd>-'+f(r.dmg)+'</dd></div>';h+='<div class="total"><dt>Total</dt><dd>'+f(r.total)+'</dd></div></dl>';if(r.levelUp)h+='<div class="sum-level">Nível '+r.level+'! Novos contratos.</div>';h+='<button class="btn primary" data-close>Continuar</button></div>';TC.ui.showSummary(h);}
    portalPoint(p){const s=this.SEGMENTS[p.seg],mid=(p.min+p.max)/2;if(p.edge==='S')return{x:s.ox+mid,y:s.oy+s.h};if(p.edge==='N')return{x:s.ox+mid,y:s.oy};if(p.edge==='E')return{x:s.ox+s.w,y:s.oy+mid};return{x:s.ox,y:s.oy+mid};}
    nextHop(from,to){if(from===to)return null;const q=[[from]],seen={[from]:true};while(q.length){const path=q.shift(),last=path[path.length-1];for(const p of this.PORTALS){if(p.seg!==last||seen[p.to])continue;const np=path.concat(p.to);if(p.to===to)return np[1];seen[p.to]=true;q.push(np);}}return null;}
    navInfo(zk){const z=this.ZONES[zk];if(!z)return null;const ref=this.state==='driving'?{x:this.truck.cx,y:this.truck.cy}:{x:this.p.x,y:this.p.y};let tx,ty,ex=false;if(z.seg===this.seg.id){tx=z.x+z.w/2;ty=z.y+z.h/2;}else{const hp=this.nextHop(this.seg.id,z.seg);if(!hp)return null;let b=null,bd=1/0;this.PORTALS.forEach(p=>{if(p.seg!==this.seg.id||p.to!==hp)return;const pt=this.portalPoint(p),d=Math.hypot(pt.x-ref.x,pt.y-ref.y);if(d<bd){bd=d;b=pt;}});if(!b)return null;tx=b.x;ty=b.y;ex=true;}const d=Math.hypot(tx-ref.x,ty-ref.y);return{angle:Math.atan2(ty-ref.y,tx-ref.x),dist:(ex?'Saída ':'')+fmtDist(d)};}
    updateObjectiveUi(){TC.ui.setMoney(Math.round(STORE.data.money).toLocaleString('pt-BR'));const m=STORE.data.mission;if(!m){TC.ui.setMission(null);TC.ui.setNav(null);this.setBeacon(null);return;}const c=STORE.contract(m.id),pk=m.stage==='pickup',zk=pk?'cargo':c.to,ds=STORE.DEST[c.to];let tm,cl='';if(pk)tm='Prazo '+fmtTime(c.time);else if(m.timeLeft<0){tm='ATRASADO '+fmtTime(-m.timeLeft);cl='late';}else{tm=fmtTime(m.timeLeft);if(m.timeLeft<20)cl='warn';}TC.ui.setMission({title:c.title,step:pk?'1/2 · Pare na Zona de Carga':'2/2 · Entregue em '+ds.name,time:tm,timeClass:cl,progress:this.dwell>0.05?this.dwell/DWELL_TIME:null,progressLabel:pk?'Carregando…':'Descarregando…'});if(this.indoor){TC.ui.setNav(null);this.setBeacon(null);}else{TC.ui.setNav(this.navInfo(zk));this.setBeacon(zk);}}

    /* --- PLAYER FOOT --- */
    updatePlayer(dt,i){const p=this.p,A=this.walkArea(),ox=p.x,oy=p.y;let dx=(i.right?1:0)-(i.left?1:0),dy=(i.down?1:0)-(i.up?1:0),st=PLAYER.speed*dt,mv=false;if(dx||dy){this.clearTarget();const len=Math.hypot(dx,dy);dx/=len;dy/=len;mv=true;}else if(this.target){const tx=this.target.x-p.x,ty=this.target.y-p.y,di=Math.hypot(tx,ty);if(di<4)this.clearTarget();else{dx=tx/di;dy=ty/di;st=Math.min(st,di);mv=true;}}if(mv){p.x+=dx*st;p.y+=dy*st;p.rotation=Phaser.Math.Angle.RotateTo(p.rotation,Math.atan2(dy,dx),14*dt);}if(!this.indoor)this.pushPlayerOutOfTruck();if(COLLISIONS.player)this.collidePlayerSolids();p.x=clamp(p.x,A.x0,A.x1);p.y=clamp(p.y,A.y0,A.y1);if(this.target){const mv=Math.hypot(p.x-ox,p.y-oy);if(mv<st*0.3){this.stuckTime+=dt;if(this.stuckTime>0.35)this.clearTarget();}else this.stuckTime=0;}}
    pushPlayerOutOfTruck(){const t=this.truck,p=this.p,R=PLAYER.radius,cs=Math.cos(t.heading),sn=Math.sin(t.heading),rx=p.x-t.cx,ry=p.y-t.cy;let lx=rx*cs+ry*sn,ly=-rx*sn+ry*cs;const hx=TRUCK.halfL,hy=TRUCK.halfW,qx=clamp(lx,-hx,hx),qy=clamp(ly,-hy,hy),ddx=lx-qx,ddy=ly-qy,di=Math.hypot(ddx,ddy);if(di>=R)return;if(di>1e-4){const k=(R-di)/di;lx+=ddx*k;ly+=ddy*k;}else{const px=hx-Math.abs(lx),py=hy-Math.abs(ly);if(px<py)lx=Math.sign(lx||1)*(hx+R);else ly=Math.sign(ly||1)*(hy+R);}p.x=t.cx+lx*cs-ly*sn;p.y=t.cy+lx*sn+ly*cs;}
    collidePlayerSolids(){const p=this.p,R=PLAYER.radius,ls=this.indoor?this.inSolids:this.solids[this.seg.id];for(const s of ls){const qx=clamp(p.x,s.x,s.x+s.w),qy=clamp(p.y,s.y,s.y+s.h),dx=p.x-qx,dy=p.y-qy,d2=dx*dx+dy*dy;if(d2>=R*R)continue;if(d2>1e-6){const d=Math.sqrt(d2),k=(R-d)/d;p.x+=dx*k;p.y+=dy*k;}else{const l=p.x-s.x,r=s.x+s.w-p.x,tp=p.y-s.y,b=s.y+s.h-p.y,m=Math.min(l,r,tp,b);if(m===l)p.x=s.x-R;else if(m===r)p.x=s.x+s.w+R;else if(m===tp)p.y=s.y-R;else p.y=s.y+s.h+R;}}}

    /* --- INTERACTIONS --- */
    doorWorld(){return toWorld(this.truck,TRUCK.door.x,-(TRUCK.halfW+PLAYER.radius+10));}
    computeInteraction(){const t=this.truck,p=this.p;if(this.state==='driving'){if(Math.abs(t.speed)>TRUCK.exitMaxSpeed)return null;return{id:'truck-exit',label:'Sair do Caminhão'};}const c=[];if(!this.indoor){c.push({id:'truck-enter',label:'Entrar no Caminhão',x:this.doorWorld().x,y:this.doorWorld().y,r:PLAYER.enterDist});if(this.seg.id==='city')c.push({id:'office-enter',label:'Entrar no Prédio',x:OFFICE_DOOR.x,y:OFFICE_DOOR.y,r:OFFICE_DOOR.r});}else{c.push({id:'pc-use',label:'Usar Computador',x:ROOM_PC.x,y:ROOM_PC.y,r:ROOM_PC.r});c.push({id:'office-exit',label:'Sair do Prédio',x:ROOM_EXIT.x,y:ROOM_EXIT.y,r:ROOM_EXIT.r});}let b=null,bd=1/0;c.forEach(c=>{const d=Phaser.Math.Distance.Between(p.x,p.y,c.x,c.y);if(d<=c.r&&d<bd){b=c;bd=d;}});return b?{id:b.id,label:b.label}:null;}
    positionAction(){const i=this.interaction;TC.ui.setAction(i?{label:i.label}:null);}
    handleAction(){const i=this.interaction;if(i){this.perform(i.id);return;}if(this.state==='driving')TC.ui.flash('Reduza a velocidade para sair.');else if(this.indoor)TC.ui.flash('Aproxime-se do computador ou da porta.');else TC.ui.flash('Chegue perto da porta do caminhão ou do escritório.');}
    perform(id){switch(id){case'truck-exit':this.tryExit();break;case'truck-enter':this.tryEnter();break;case'office-enter':this.enterBuilding();break;case'office-exit':this.exitBuilding();break;case'pc-use':this.openComputer();break;}}
    tryExit(){const t=this.truck;if(Math.abs(t.speed)>TRUCK.exitMaxSpeed){TC.ui.flash('Reduza a velocidade para sair.');return;}const R=PLAYER.radius,A=this.walkArea(),pos=this.doorWorld();this.p.setPosition(clamp(pos.x,A.x0,A.x1),clamp(pos.y,A.y0,A.y1));this.p.rotation=t.heading-Math.PI/2;this.p.setVisible(true);this.state='foot';this.clearTarget();this.cameras.main.startFollow(this.p,true,0.08,0.08);TC.ui.setDriving(false);}
    tryEnter(){this.state='driving';this.p.setVisible(false);this.clearTarget();this.cameras.main.startFollow(this.truckView,true,0.08,0.08);TC.ui.setDriving(true);}
    enterBuilding(){this.busy=true;this.clearTarget();const cam=this.cameras.main;cam.fadeOut(220,0,0,0);this.time.delayedCall(240,()=>{this.indoor=true;this.p.setPosition(ROOM_SPAWN.x,ROOM_SPAWN.y);this.p.rotation=-Math.PI/2;cam.stopFollow();cam.removeBounds();cam.setBackgroundColor('#0d1117');this.applyZoom();TC.ui.resetInputs();cam.fadeIn(260,0,0,0);this.busy=false;});}
    exitBuilding(){this.busy=true;this.clearTarget();const cam=this.cameras.main;cam.fadeOut(220,0,0,0);this.time.delayedCall(240,()=>{this.indoor=false;this.p.setPosition(OFFICE_EXIT.x,OFFICE_EXIT.y);this.p.rotation=Math.PI/2;cam.setBackgroundColor('#1d2b20');this.applyBounds();this.applyZoom();cam.centerOn(this.p.x,this.p.y);cam.startFollow(this.p,true,0.08,0.08);TC.ui.resetInputs();cam.fadeIn(260,0,0,0);this.busy=false;});}
    openComputer(){this.uiOpen=true;this.clearTarget();this.input.keyboard.enabled=false;TC.ui.resetInputs();const bf=STORE.data.mission?STORE.data.mission.id:null;TC.pc.open(()=>{this.uiOpen=false;this.input.keyboard.enabled=true;this.input.keyboard.resetKeys();TC.consumeAction();this.refreshTruckLook();const af=STORE.data.mission?STORE.data.mission.id:null;if(!bf&&af)TC.ui.flash('Contrato aceito! Vá à Zona de Carga (amarela).',3400);else if(bf&&!af)TC.ui.flash('Contrato cancelado.',2000);});}

    /* --- VISUAL/HUD --- */
    syncVisuals(){const t=this.truck;this.truckView.setPosition(t.cx,t.cy).setRotation(t.heading);this.wheelFL.rotation=t.steer;this.wheelFR.rotation=t.steer;const tl=t.brakeLights?0xff2a2a:0x6b0000;this.tailL.setFillStyle(tl);this.tailR.setFillStyle(tl);}
    updateZonesAndHud(){const t=this.truck,cs=this.truckCorners();let st='';this.ZONE_KEYS.forEach(k=>{const inz=this.zoneContains(cs,k);if(inz!==!!this.zoneInside[k]){this.zoneInside[k]=inz;this.drawZone(k,inz);}if(inz)st=(Math.abs(t.speed)<5?'ESTACIONADO: ':'Na ')+this.ZONES[k].label;});let ln;if(this.indoor){ln='Escritório';st='';}else if(this.state==='driving'){const kmh=Math.round(Math.abs(t.speed)/4),gr=t.speed<-1?'R':Math.abs(t.speed)<1?'N':'D',sd=Math.round(Phaser.Math.RadToDeg(t.steer)),cd=Math.round(STORE.data.condition);ln=(this.seg.id==='city'?'':this.seg.name+' · ')+kmh+' km/h · '+gr+' · '+sd+'°';if(cd<60)ln+=' · Cond. '+cd+'%';}else ln=this.seg.id==='city'?'A pé':'A pé · '+this.seg.name;TC.ui.setHud(ln,st);this.positionAction();}
  }

  /* --- BOOT --- */
  TC.startGame=function(diff){TC._pendingDifficulty=diff;new Phaser.Game({type:Phaser.AUTO,parent:'game-container',backgroundColor:'#1d2b20',scale:{mode:Phaser.Scale.RESIZE,width:'100%',height:'100%'},input:{activePointers:3},scene:[WorldScene]});};
  const O=WorldScene;WorldScene=class extends O{init(d){super.init({difficulty:TC._pendingDifficulty});}};
})();
