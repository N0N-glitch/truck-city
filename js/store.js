/* ============================================================
   TRUCK CITY - store.js  (Fase 4D: sem estoque)
   Economia, contratos (com cargas pesadas), frota em comboio e
   despacho automático, evolução de nível, upgrades e salvamento.
   ============================================================ */
(function () {
  'use strict';

  const TC = window.TC;
  const SAVE_KEY = 'truck_city_save_v1';
  const MAX_HISTORY = 30;
  const MAX_LOG = 50;

  const LEVEL_STEP = 3;
  const MAX_LEVEL = 5;

  const MAX_FLEET = 5;
  const TRUCK_PRICES = [8000, 12000, 18000, 26000, 36000];
  const EMPLOYEE_PRICE = 15000;
  const EMPLOYEE_LEVEL = 2;
  const JOB_CUT = 0.75;
  const PHONE_PRICE = 1500;

  const DEST = {
    work:      { name: 'Zona de Obra',       where: 'Centro de Truck City (oeste)',     far: false },
    warehouse: { name: 'Armazém Central',    where: 'Distrito Industrial (via BR-116)', far: true },
    port:      { name: 'Porto Seco',         where: 'Distrito Industrial (via BR-116)', far: true },
    build:     { name: 'Zona de Construção', where: 'Nova Cidade (BR-116 Norte)',       far: true },
    quarry:    { name: 'Pedreira São Jorge', where: 'Estrada da Pedreira (oeste)',      far: true },
    sawmill:   { name: 'Serraria Pinheiro',  where: 'Estrada da Serraria (leste)',      far: true },
  };

  const CONTRACTS = [
    { id: 'c1', title: 'Cimento para obra',     client: 'Construtora Horizonte',  cargo: 'Sacos de cimento',      color: '#e09f3e', to: 'work',      pay: 1200, time: 180, risk: 'baixo', level: 1 },
    { id: 'c2', title: 'Caixas de encomendas',  client: 'Expresso Rápido',        cargo: 'Caixas padrão',         color: '#3a86ff', to: 'warehouse', pay: 2200, time: 180, risk: 'baixo', level: 1 },
    { id: 'c3', title: 'Madeira aparelhada',     client: 'Madeireira Pinho',       cargo: 'Fardos de madeira',     color: '#8ac926', to: 'sawmill',   pay: 2800, time: 165, risk: 'medio', level: 1 },
    { id: 'c4', title: 'Brita de construção',   client: 'Pedreira São Jorge',      cargo: 'Big-bags de brita',     color: '#9b5de5', to: 'quarry',    pay: 3400, time: 160, risk: 'medio', level: 2 },
    { id: 'c5', title: 'Contêineres de export.', client: 'Porto Seco Internacional', cargo: 'Carga conteinerizada',  color: '#00bbf9', to: 'port',      pay: 4500, time: 150, risk: 'alto',  level: 2 },
    { id: 'c6', title: 'Aço para fundação',     client: 'Siderúrgica Sul',        cargo: 'Vergalhões de aço',     color: '#f15bb5', to: 'build',     pay: 5800, time: 150, risk: 'alto',  level: 3 },
    { id: 'c7', title: 'Geradores industriais', client: 'Energia do Vale',        cargo: 'Geradores pesados',     color: '#ff595e', to: 'port',      pay: 7500, time: 165, risk: 'alto',  level: 4, heavy: 2 },
    { id: 'c8', title: 'Ponte metálica',        client: 'Obras da Nova Cidade',   cargo: 'Vigotas de aço',        color: '#ff924c', to: 'build',     pay: 9500, time: 175, risk: 'alto',  level: 5, heavy: 3 },
  ];

  const PAINTS = [
    { name: 'Vermelho Truck', color: '#e04836' },
    { name: 'Azul Rodovia',  color: '#2b7de9' },
    { name: 'Verde Mata',    color: '#239b56' },
    { name: 'Amarelo Frota', color: '#d4ac0d' },
    { name: 'Branco Polar',  color: '#dce3ec' },
    { name: 'Grafite Escuro',color: '#343a40' },
  ];
  const PAINT_COST = 600;

  const CHARACTER_COLORS = [
    { name: 'Azul', color: '#2d7ff9' },
    { name: 'Vermelho', color: '#e04836' },
    { name: 'Verde', color: '#239b56' },
    { name: 'Amarelo', color: '#d4ac0d' },
    { name: 'Roxo', color: '#8e44ad' },
    { name: 'Laranja', color: '#e67e22' },
    { name: 'Ciano', color: '#00a8cc' },
    { name: 'Rosa', color: '#e84393' },
  ];
  const CHARACTER_COLOR_COST = 250;

  const UPGRADES = {
    engine:   { name: 'Motor',   desc: 'Aumenta velocidade máxima e aceleração', step: 0.10, max: 3 },
    brakes:   { name: 'Freios',  desc: 'Reduz a distância de frenagem',          step: 0.14, max: 3 },
    steering: { name: 'Direção', desc: 'Deixa o volante mais ágil e firme',      step: 0.12, max: 3 },
  };
  const UPGRADE_COSTS = [1500, 3000, 5000];

  function defaultData() {
    return {
      playerName: 'Jogador',
      company: 'Minha Transportadora',
      money: 5000,
      earned: 0,
      spent: 0,
      deliveries: 0,
      condition: 100,
      phone: false,
      playerTruck: false,
      paint: PAINTS[0].color,
      paintsOwned: [PAINTS[0].color],
      characterColor: CHARACTER_COLORS[0].color,
      characterColorsOwned: [CHARACTER_COLORS[0].color],
      upgrades: { engine: 0, brakes: 0, steering: 0 },
      mission: null,
      history: [],
      log: [],
      fleet: [],
      convoy: 0,
      employee: false,
    };
  }

  function loadData() {
    const def = defaultData();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return def;
      const p = JSON.parse(raw);
      const d = Object.assign({}, def, p);
      d.upgrades = Object.assign({}, def.upgrades, p.upgrades || {});
      d.paintsOwned = Array.isArray(p.paintsOwned) && p.paintsOwned.length ? p.paintsOwned.slice() : [d.paint];
      if (d.paintsOwned.indexOf(d.paint) === -1) d.paintsOwned.push(d.paint);
      d.characterColorsOwned = Array.isArray(p.characterColorsOwned) && p.characterColorsOwned.length
        ? p.characterColorsOwned.slice()
        : [d.characterColor || CHARACTER_COLORS[0].color];
      if (!d.characterColor) d.characterColor = d.characterColorsOwned[0];
      if (d.characterColorsOwned.indexOf(d.characterColor) === -1) d.characterColorsOwned.push(d.characterColor);
      d.history = Array.isArray(p.history) ? p.history.slice(0, MAX_HISTORY) : [];
      d.log = Array.isArray(p.log) ? p.log.slice(0, MAX_LOG) : [];
      d.fleet = Array.isArray(p.fleet) ? p.fleet.slice(0, MAX_FLEET) : [];
      d.convoy = Math.max(0, Math.min(d.fleet.length, Number(p.convoy) || 0));
      d.employee = !!d.employee;
      d.playerTruck = !!d.playerTruck;
      d.money = Math.max(0, Number(d.money) || 0);
      d.condition = Math.max(0, Math.min(100, Number(d.condition)));
      if (Number.isNaN(d.condition)) d.condition = 100;
      if (d.mission && !contract(d.mission.id)) d.mission = null;
      return d;
    } catch (_) {
      return def;
    }
  }

  const store = { data: loadData(), _dirty: false, _listeners: [] };

  function contract(id) {
    for (let i = 0; i < CONTRACTS.length; i++) {
      if (CONTRACTS[i].id === id) return CONTRACTS[i];
    }
    return null;
  }

  function fmt(n) {
    return '$ ' + Math.round(Number(n) || 0).toLocaleString('pt-BR');
  }

  function emit() {
    store._listeners.slice().forEach((fn) => {
      try { fn(store.data); } catch (_) {}
    });
  }

  function subscribe(fn) {
    store._listeners.push(fn);
    return () => {
      const i = store._listeners.indexOf(fn);
      if (i !== -1) store._listeners.splice(i, 1);
    };
  }

  function save() {
    store._dirty = false;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(store.data)); } catch (_) {}
  }

  function touch() {
    save();
    emit();
  }

  function markDirty() {
    store._dirty = true;
  }

  function addLog(label, amount) {
    store.data.log.unshift({ t: Date.now(), label: label, amount: Math.round(amount) });
    if (store.data.log.length > MAX_LOG) store.data.log.length = MAX_LOG;
  }

  function level() {
    return Math.min(MAX_LEVEL, 1 + Math.floor(store.data.deliveries / LEVEL_STEP));
  }

  function levelProgress() {
    const lvl = level();
    if (lvl >= MAX_LEVEL) return { level: lvl, done: LEVEL_STEP, need: LEVEL_STEP, pct: 1, max: true };
    const done = store.data.deliveries % LEVEL_STEP;
    return { level: lvl, done: done, need: LEVEL_STEP, pct: done / LEVEL_STEP, max: false };
  }

  function upgradeLevel(key) {
    return store.data.upgrades[key] || 0;
  }

  function upgradeCost(key) {
    const u = UPGRADES[key];
    const lvl = upgradeLevel(key);
    if (!u || lvl >= u.max) return null;
    return UPGRADE_COSTS[lvl] || UPGRADE_COSTS[UPGRADE_COSTS.length - 1];
  }

  function mods() {
    const eng = upgradeLevel('engine');
    const brk = upgradeLevel('brakes');
    const str = upgradeLevel('steering');
    const broken = store.data.condition <= 15;
    const perf = broken ? 0.8 : 1;
    return {
      maxFwd: (1 + eng * UPGRADES.engine.step) * perf,
      accel: (1 + eng * UPGRADES.engine.step) * perf,
      brake: 1 + brk * UPGRADES.brakes.step,
      steerRate: 1 + str * UPGRADES.steering.step,
      steerHigh: 1 + str * 0.06,
      perf: perf,
      broken: broken,
    };
  }

  function repairCost() {
    const missing = Math.max(0, 100 - store.data.condition);
    return Math.ceil(missing * 6);
  }

  function damage(amount) {
    if (!amount || amount <= 0) return;
    store.data.condition = Math.max(0, store.data.condition - amount);
    if (store.data.mission && store.data.mission.stage === 'transit') {
      store.data.mission.damage = Math.min(80, (store.data.mission.damage || 0) + amount * 0.7);
    }
    markDirty();
    emit();
  }

  /* ---------- FROTA & DESPACHO ---------- */
  function nextTruckPrice() {
    const n = store.data.fleet.length;
    if (n >= MAX_FLEET) return null;
    return TRUCK_PRICES[n] != null ? TRUCK_PRICES[n] : TRUCK_PRICES[TRUCK_PRICES.length - 1];
  }

  function idleTrucks() {
    return store.data.fleet.filter((t) => !t.job);
  }

  function convoyLock() {
    const m = store.data.mission;
    if (!m) return 0;
    const c = contract(m.id);
    return c && c.heavy ? Math.min(MAX_FLEET, c.heavy - 1) : 0;
  }

  function convoyCount() {
    const idle = idleTrucks().length;
    const n = Math.min(idle, Math.max(convoyLock(), store.data.convoy || 0));
    if (n !== store.data.convoy) store.data.convoy = n;
    return n;
  }

  function convoyFleet() {
    return idleTrucks().slice(0, convoyCount());
  }

  function dispatchableTrucks() {
    return idleTrucks().slice(convoyCount());
  }

  function buyTruck() {
    const price = nextTruckPrice();
    if (price == null) return { ok: false, msg: 'Frota no limite máximo.' };
    if (store.data.money < price) return { ok: false, msg: 'Saldo insuficiente.' };
    const idx = store.data.fleet.length + 1;
    const paint = PAINTS[idx % PAINTS.length].color;
    store.data.money -= price;
    store.data.spent += price;
    store.data.fleet.push({ id: 'tr_' + Date.now() + '_' + idx, name: 'Caminhão #' + (idx + 1), color: paint, job: null });
    addLog('Compra Caminhão #' + (idx + 1), -price);
    touch();
    return { ok: true, msg: 'Caminhão #' + (idx + 1) + ' adicionado à frota!' };
  }

  function setConvoy(n) {
    const idle = idleTrucks().length;
    const lock = convoyLock();
    const clamped = Math.max(lock, Math.min(idle, Math.floor(Number(n) || 0)));
    store.data.convoy = clamped;
    touch();
    return { ok: true, msg: clamped ? 'Comboio com ' + clamped + ' caminhão(ões).' : 'Comboio desfeito.' };
  }

  function hireEmployee() {
    if (store.data.employee) return { ok: false, msg: 'Funcionário já contratado.' };
    if (level() < EMPLOYEE_LEVEL) return { ok: false, msg: 'Exige nível ' + EMPLOYEE_LEVEL + '.' };
    if (store.data.money < EMPLOYEE_PRICE) return { ok: false, msg: 'Saldo insuficiente.' };
    store.data.money -= EMPLOYEE_PRICE;
    store.data.spent += EMPLOYEE_PRICE;
    store.data.employee = true;
    addLog('Contratação: Funcionário Responsável', -EMPLOYEE_PRICE);
    touch();
    return { ok: true, msg: 'Funcionário Responsável contratado!' };
  }

  function dispatchDelivery(contractId) {
    if (!store.data.employee) return { ok: false, msg: 'Contrate o Funcionário Responsável primeiro.' };
    const c = contract(contractId);
    if (!c || c.heavy) return { ok: false, msg: 'Contrato indisponível para despacho.' };
    if (c.level > level()) return { ok: false, msg: 'Exige nível ' + c.level + '.' };
    const free = dispatchableTrucks();
    if (!free.length) return { ok: false, msg: 'Nenhum caminhão livre (verifique o comboio).' };
    const truck = free[0];
    const duration = c.time + 30;
    const payout = Math.round(c.pay * JOB_CUT);
    truck.job = { title: c.title, payout: payout, duration: duration, endsAt: Date.now() + duration * 1000 };
    touch();
    return { ok: true, msg: truck.name + ' saiu para ' + c.title + '.' };
  }

  function settleJobs() {
    const now = Date.now();
    let changed = false;
    store.data.fleet.forEach((t) => {
      if (!t.job || now < t.job.endsAt) return;
      store.data.money += t.job.payout;
      store.data.earned += t.job.payout;
      store.data.deliveries += 1;
      addLog('Entrega (Frota): ' + t.job.title, t.job.payout);
      t.job = null;
      changed = true;
    });
    if (changed) touch();
    return changed;
  }

  setInterval(settleJobs, 1000);

  /* ---------- CONTRATOS & AÇÕES ---------- */
  function acceptContract(id) {
    if (store.data.mission) return { ok: false, msg: 'Você já tem um contrato ativo.' };
    const c = contract(id);
    if (!c) return { ok: false, msg: 'Contrato não encontrado.' };
    if (c.level > level()) return { ok: false, msg: 'Requer nível ' + c.level + ' da transportadora.' };
    if (c.heavy && convoyCount() < c.heavy - 1) {
      return { ok: false, msg: 'Monte um comboio com pelo menos ' + (c.heavy - 1) + ' caminhão(ões) na aba Frota.' };
    }
    store.data.mission = { id: c.id, stage: 'pickup', timeLeft: c.time, damage: 0 };
    if (c.heavy) convoyCount();
    touch();
    return { ok: true, msg: 'Contrato aceito: ' + c.title };
  }

  function cancelPenalty() {
    const m = store.data.mission;
    if (!m || m.stage !== 'transit') return 0;
    const c = contract(m.id);
    return c ? Math.round(c.pay * 0.25) : 0;
  }

  function cancelMission() {
    if (!store.data.mission) return { ok: false, msg: 'Nenhuma missão ativa.' };
    const pen = cancelPenalty();
    if (pen > 0) {
      const paid = Math.min(store.data.money, pen);
      store.data.money -= paid;
      store.data.spent += paid;
      if (paid > 0) addLog('Multa por cancelamento', -paid);
    }
    store.data.mission = null;
    touch();
    return { ok: true, msg: pen > 0 ? 'Contrato cancelado (multa de ' + fmt(pen) + ').' : 'Missão cancelada.' };
  }

  function completeMission() {
    const m = store.data.mission;
    if (!m) return null;
    const c = contract(m.id);
    if (!c) { store.data.mission = null; touch(); return null; }

    const beforeLevel = level();
    const base = c.pay;
    const bonus = m.timeLeft > 15 ? Math.round(base * 0.15) : 0;
    const late = m.timeLeft < 0 ? Math.round(base * 0.20) : 0;
    const dmgPct = Math.min(80, Math.round(m.damage || 0));
    const dmg = Math.round(base * (dmgPct / 100) * 0.5);
    const total = Math.max(100, base + bonus - late - dmg);

    store.data.money += total;
    store.data.earned += total;
    store.data.deliveries += 1;
    store.data.mission = null;
    store.data.history.unshift({ id: c.id, title: c.title, total: total, t: Date.now() });
    if (store.data.history.length > MAX_HISTORY) store.data.history.length = MAX_HISTORY;
    addLog('Entrega: ' + c.title, total);
    touch();

    const afterLevel = level();
    return {
      title: c.title, base: base, bonus: bonus, late: late, dmg: dmg, total: total,
      levelUp: afterLevel > beforeLevel, level: afterLevel,
    };
  }

  function buyPhone() {
    if (store.data.phone) return { ok: false, msg: 'Você já possui o Celular Móvel.' };
    if (store.data.money < PHONE_PRICE) return { ok: false, msg: 'Saldo insuficiente para comprar o celular.' };
    store.data.money -= PHONE_PRICE;
    store.data.spent += PHONE_PRICE;
    store.data.phone = true;
    addLog('Compra: Celular Móvel', -PHONE_PRICE);
    touch();
    return { ok: true, msg: 'Celular Móvel comprado! Ícone disponível quando estiver a pé.' };
  }

  function buyPlayerTruck() {
    const cost = 4000;
    if (store.data.playerTruck) return { ok: false, msg: 'Você já possui seu caminhão pessoal.' };
    if (store.data.money < cost) return { ok: false, msg: 'Saldo insuficiente para comprar o caminhão pessoal.' };
    store.data.money -= cost;
    store.data.spent += cost;
    store.data.playerTruck = true;
    addLog('Compra: Caminhão pessoal', -cost);
    touch();
    return { ok: true, msg: 'Caminhão pessoal comprado! Agora você pode sair do escritório e dirigir.' };
  }

  function repair() {
    const cost = repairCost();
    if (cost <= 0) return { ok: false, msg: 'O caminhão já está em perfeito estado.' };
    if (store.data.money < cost) return { ok: false, msg: 'Saldo insuficiente para o reparo.' };
    store.data.money -= cost;
    store.data.spent += cost;
    store.data.condition = 100;
    addLog('Manutenção e reparo do caminhão', -cost);
    touch();
    return { ok: true, msg: 'Caminhão reparado (100%).' };
  }

  function buyUpgrade(key) {
    const u = UPGRADES[key];
    const cost = upgradeCost(key);
    if (!u || cost == null) return { ok: false, msg: 'Upgrade já está no nível máximo.' };
    if (store.data.money < cost) return { ok: false, msg: 'Saldo insuficiente para este upgrade.' };
    store.data.money -= cost;
    store.data.spent += cost;
    store.data.upgrades[key] = upgradeLevel(key) + 1;
    addLog('Upgrade: ' + u.name + ' nv.' + store.data.upgrades[key], -cost);
    touch();
    return { ok: true, msg: u.name + ' aprimorado para o nível ' + store.data.upgrades[key] + '!' };
  }

  function setPaint(color) {
    let info = null;
    for (let i = 0; i < PAINTS.length; i++) {
      if (PAINTS[i].color === color) { info = PAINTS[i]; break; }
    }
    if (!info) return { ok: false, msg: 'Cor inválida.' };
    if (store.data.paint === color) return { ok: true, msg: 'Esta já é a cor atual.' };

    const owned = store.data.paintsOwned.indexOf(color) !== -1;
    if (!owned) {
      if (store.data.money < PAINT_COST) return { ok: false, msg: 'Saldo insuficiente para nova pintura.' };
      store.data.money -= PAINT_COST;
      store.data.spent += PAINT_COST;
      store.data.paintsOwned.push(color);
      addLog('Pintura: ' + info.name, -PAINT_COST);
    }
    store.data.paint = color;
    touch();
    return { ok: true, msg: owned ? 'Pintura alterada para ' + info.name + '.' : 'Pintura ' + info.name + ' aplicada!' };
  }

  function setCharacterColor(color) {
    let info = null;
    for (let i = 0; i < CHARACTER_COLORS.length; i++) {
      if (CHARACTER_COLORS[i].color === color) { info = CHARACTER_COLORS[i]; break; }
    }
    if (!info) return { ok: false, msg: 'Cor inválida.' };
    if (TC.multiplayer && TC.multiplayer.isColorOccupied(color, null)) {
      return { ok: false, msg: 'Esta cor já está sendo usada por outro jogador na sala.' };
    }
    if (store.data.characterColor === color) return { ok: true, msg: 'Esta já é a cor atual do personagem.' };

    const owned = store.data.characterColorsOwned.indexOf(color) !== -1;
    if (!owned) {
      if (store.data.money < CHARACTER_COLOR_COST) return { ok: false, msg: 'Saldo insuficiente para esta cor.' };
      store.data.money -= CHARACTER_COLOR_COST;
      store.data.spent += CHARACTER_COLOR_COST;
      store.data.characterColorsOwned.push(color);
      addLog('Cor do personagem: ' + info.name, -CHARACTER_COLOR_COST);
    }
    store.data.characterColor = color;
    touch();
    return { ok: true, msg: owned ? 'Cor do personagem alterada para ' + info.name + '.' : 'Cor ' + info.name + ' aplicada!' };
  }

  function rename(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (clean.length < 2) return { ok: false, msg: 'Digite um nome com pelo menos 2 letras.' };
    store.data.company = clean;
    touch();
    return { ok: true, msg: 'Nome atualizado para "' + clean + '".' };
  }

  function setProfile(playerName, companyName) {
    const cleanPlayer = String(playerName || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    const cleanCompany = String(companyName || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (cleanPlayer.length < 2) return { ok: false, msg: 'Digite um nome de jogador com pelo menos 2 letras.' };
    if (cleanCompany.length < 2) return { ok: false, msg: 'Digite um nome de transportadora com pelo menos 2 letras.' };
    store.data.playerName = cleanPlayer;
    store.data.company = cleanCompany;
    touch();
    return { ok: true, msg: 'Perfil salvo!' };
  }

  function reset() {
    store.data = defaultData();
    touch();
  }

  TC.store = {
    data: store.data,
    DEST: DEST,
    CONTRACTS: CONTRACTS,
    PAINTS: PAINTS,
    PAINT_COST: PAINT_COST,
    CHARACTER_COLORS: CHARACTER_COLORS,
    CHARACTER_COLOR_COST: CHARACTER_COLOR_COST,
    UPGRADES: UPGRADES,
    PHONE_PRICE: PHONE_PRICE,
    LEVEL_STEP: LEVEL_STEP,
    MAX_FLEET: MAX_FLEET,
    EMPLOYEE_PRICE: EMPLOYEE_PRICE,
    EMPLOYEE_LEVEL: EMPLOYEE_LEVEL,
    JOB_CUT: JOB_CUT,
    contract: contract,
    fmt: fmt,
    level: level,
    levelProgress: levelProgress,
    upgradeLevel: upgradeLevel,
    upgradeCost: upgradeCost,
    mods: mods,
    repairCost: repairCost,
    nextTruckPrice: nextTruckPrice,
    idleTrucks: idleTrucks,
    convoyLock: convoyLock,
    convoyCount: convoyCount,
    convoyFleet: convoyFleet,
    dispatchableTrucks: dispatchableTrucks,
    buyTruck: buyTruck,
    setConvoy: setConvoy,
    hireEmployee: hireEmployee,
    dispatchDelivery: dispatchDelivery,
    acceptContract: acceptContract,
    cancelPenalty: cancelPenalty,
    cancelMission: cancelMission,
    completeMission: completeMission,
    buyPhone: buyPhone,
    buyPlayerTruck: buyPlayerTruck,
    repair: repair,
    buyUpgrade: buyUpgrade,
    setPaint: setPaint,
    setCharacterColor: setCharacterColor,
    damage: damage,
    rename: rename,
    setProfile: setProfile,
    reset: reset,
    save: save,
    touch: touch,
    markDirty: markDirty,
    subscribe: subscribe,
  };

  Object.defineProperty(TC.store, 'data', {
    get: function () { return store.data; },
    set: function (v) { store.data = v; },
  });

  window.addEventListener('pagehide', store.save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) store.save(); });
})();
