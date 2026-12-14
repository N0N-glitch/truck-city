/* ============================================================
   TRUCK CITY - store.js  (Fase 4D: sem estoque)
   Economia, contratos/missões, condição do caminhão, upgrades,
   pintura, celular móvel e salvamento (localStorage).
   Uso: TC.store.data (estado), TC.store.acceptContract(id), etc.
   Sempre leia o estado por TC.store.data (a referência muda no reset).
   ============================================================ */
(function () {
  'use strict';

  const TC = window.TC;
  const KEY = 'truckcity.save.v1';

  /* ---------- DADOS ESTÁTICOS ---------- */

  // Destinos possíveis das entregas (a coleta é sempre na Zona de Carga da cidade)
  const DEST = {
    work:      { name: 'Zona de Obra',    where: 'Truck City',                       far: false },
    warehouse: { name: 'Armazém Central', where: 'Distrito Industrial · via BR-116', far: true  },
    port:      { name: 'Porto Seco',      where: 'Distrito Industrial · via BR-116', far: true  },
  };

  // time = prazo em segundos (conta a partir do carregamento)
  const CONTRACTS = [
    { id: 'c1', client: 'Construtora Aurora',   title: 'Cimento para o Centro Cívico', cargo: 'Cimento · 40 sacos',      color: '#b9b9b9', to: 'work',      pay: 900,  time: 110, risk: 'baixo', level: 1 },
    { id: 'c2', client: 'Prefeitura Municipal', title: 'Areia para a Praça da Matriz', cargo: 'Areia · 8 m³',            color: '#d8b66a', to: 'work',      pay: 1300, time: 100, risk: 'baixo', level: 1 },
    { id: 'c4', client: 'Porto Seco Ltda',      title: 'Reposição do Armazém Central', cargo: 'Paletes · 12 un',         color: '#d9a441', to: 'warehouse', pay: 2800, time: 160, risk: 'medio', level: 1 },
    { id: 'c3', client: 'Madeireira Boa Vista', title: 'Entrega expressa de madeira',  cargo: 'Madeira · 60 peças',      color: '#a0693a', to: 'work',      pay: 2100, time: 70,  risk: 'alto',  level: 2 },
    { id: 'c5', client: 'TechLog',              title: 'Eletrônicos para o Armazém',   cargo: 'Eletrônicos · 30 caixas', color: '#4f8cff', to: 'warehouse', pay: 4000, time: 150, risk: 'alto',  level: 2 },
    { id: 'c6', client: 'Mar & Terra Export',   title: 'Contêiner para o Porto Seco',  cargo: 'Contêiner · 1 un',        color: '#2fb7a0', to: 'port',      pay: 4600, time: 170, risk: 'medio', level: 2 },
    { id: 'c8', client: 'Metalúrgica Norte',    title: 'Máquinas pesadas',             cargo: 'Maquinário · 3 un',       color: '#8a8fa3', to: 'warehouse', pay: 5600, time: 180, risk: 'medio', level: 3 },
    { id: 'c7', client: 'PetroSul',             title: 'Combustível especial',         cargo: 'Tambores · 20 un',        color: '#e4572e', to: 'port',      pay: 6800, time: 160, risk: 'alto',  level: 3 },
  ];

  // Celular Móvel: preço alto e desafiador (é muito útil)
  const PHONE_PRICE = 25000;

  const UPGRADES = {
    engine:   { name: 'Motor',   desc: '+8% velocidade máxima e +10% aceleração por nível', costs: [1500, 3500, 7000] },
    brakes:   { name: 'Freios',  desc: '+12% de força de frenagem por nível',               costs: [1000, 2500, 5000] },
    steering: { name: 'Direção', desc: '+10% de resposta do volante e curvas melhores em velocidade', costs: [1200, 3000, 6000] },
  };

  const PAINTS = [
    { color: '#d64541', name: 'Vermelho' },
    { color: '#2f7df6', name: 'Azul' },
    { color: '#2ea66b', name: 'Verde' },
    { color: '#f0a020', name: 'Laranja' },
    { color: '#7a5cff', name: 'Roxo' },
    { color: '#2b2f36', name: 'Grafite' },
  ];
  const PAINT_COST = 200;
  const CHARACTER_COLORS = [
    { color: '#2d7ff9', name: 'Azul' },
    { color: '#ef4444', name: 'Vermelho' },
    { color: '#22c55e', name: 'Verde' },
    { color: '#f59e0b', name: 'Amarelo' },
    { color: '#a855f7', name: 'Roxo' },
    { color: '#ec4899', name: 'Rosa' },
  ];
  const CHARACTER_COLOR_COST = 500;

  const LEVEL_STEP = 3;   // a cada 3 entregas sobe 1 nível
  const MAX_LEVEL = 5;
  const REPAIR_PER_POINT = 15;

  /* ---------- ESTADO ---------- */
  function fresh() {
    return {
      v: 3,
      company: 'Transportes Aurora',
      playerName: 'Jogador',
      characterColor: '#2d7ff9',
      characterColorsOwned: ['#2d7ff9'],
      playerTruck: true,
      money: 500,
      earned: 0,
      spent: 0,
      deliveries: 0,
      condition: 100,
      upgrades: { engine: 0, brakes: 0, steering: 0 },
      paint: '#d64541',
      paintsOwned: ['#d64541'],
      phone: false,    // Celular Móvel comprado?
      mission: null,   // { id, stage:'pickup'|'transit', timeLeft, damage }
      log: [],         // { t, label, amount }
      history: [],     // { t, title, total }
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return fresh();
      const s = JSON.parse(raw);
      const d = fresh();
      // só copia campos conhecidos (o antigo "stock" é ignorado)
      Object.keys(d).forEach((k) => {
        if (s[k] !== undefined && typeof s[k] === typeof d[k]) d[k] = s[k];
      });
      d.upgrades = Object.assign({ engine: 0, brakes: 0, steering: 0 }, s.upgrades || {});
      if (!Array.isArray(d.log)) d.log = [];
      if (!Array.isArray(d.history)) d.history = [];
      if (typeof d.playerName !== 'string' || !d.playerName) d.playerName = 'Jogador';
      if (typeof d.characterColor !== 'string') d.characterColor = '#2d7ff9';
      if (!Array.isArray(d.characterColorsOwned) || !d.characterColorsOwned.length) d.characterColorsOwned = [d.characterColor];
      if (!Array.isArray(d.paintsOwned) || !d.paintsOwned.length) d.paintsOwned = [d.paint];
      if (d.mission && !contractById(d.mission.id)) d.mission = null; // contrato inexistente
      return d;
    } catch (e) {
      return fresh();
    }
  }

  function contractById(id) {
    for (let i = 0; i < CONTRACTS.length; i++) if (CONTRACTS[i].id === id) return CONTRACTS[i];
    return null;
  }

  const subs = [];
  let dirty = false;
  let multiplayerSnapshot = null;
  let multiplayerActive = false;

  const store = {
    DEST: DEST,
    CONTRACTS: CONTRACTS,
    UPGRADES: UPGRADES,
    PAINTS: PAINTS,
    PAINT_COST: PAINT_COST,
    CHARACTER_COLORS: CHARACTER_COLORS,
    CHARACTER_COLOR_COST: CHARACTER_COLOR_COST,
    PHONE_PRICE: PHONE_PRICE,
    MAX_LEVEL: MAX_LEVEL,
    LEVEL_STEP: LEVEL_STEP,
    data: null,

    fmt: function (n) {
      return '$ ' + Math.round(n).toLocaleString('pt-BR');
    },

    subscribe: function (fn) { subs.push(fn); },

    // Avisa os assinantes (tela do computador) e marca para salvar
    touch: function () {
      dirty = true;
      subs.forEach((fn) => { try { fn(); } catch (e) { /* ignora */ } });
    },

    // Só marca para salvar (uso por frame, sem redesenhar a interface)
    markDirty: function () { dirty = true; },

    save: function () {
      if (multiplayerActive) {
        dirty = false;
        return;
      }
      try { localStorage.setItem(KEY, JSON.stringify(store.data)); } catch (e) { /* ignora */ }
      dirty = false;
    },

    reset: function () {
      const identity = store.data ? {
        playerName: store.data.playerName,
        company: store.data.company,
        characterColor: store.data.characterColor,
        characterColorsOwned: (store.data.characterColorsOwned || []).slice(),
        playerTruck: store.data.playerTruck !== false,
      } : null;
      store.data = identity ? Object.assign(fresh(), identity) : fresh();
      store.save();
      store.touch();
    },

    beginMultiplayer: function (rule, hasStartingTruck) {
      if (!multiplayerActive) multiplayerSnapshot = JSON.stringify(store.data);
      multiplayerActive = true;
      if (rule === 'zero') {
        const identity = {
          playerName: store.data.playerName,
          company: store.data.company,
          characterColor: store.data.characterColor,
          characterColorsOwned: store.data.characterColorsOwned.slice(),
        };
        store.reset();
        Object.assign(store.data, identity);
        store.data.playerTruck = !!hasStartingTruck;
        store.touch();
      }
      return true;
    },

    endMultiplayer: function () {
      if (!multiplayerActive) return;
      if (multiplayerSnapshot) {
        try { store.data = JSON.parse(multiplayerSnapshot); } catch (e) { store.data = fresh(); }
      }
      multiplayerSnapshot = null;
      multiplayerActive = false;
      store.save();
      store.touch();
    },

    isMultiplayerSession: function () { return multiplayerActive; },

    setProfile: function (playerName, companyName) {
      const player = String(playerName || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      const company = String(companyName || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (player.length < 2) return { ok: false, msg: 'Use pelo menos 2 caracteres no nome do jogador.' };
      if (company.length < 3) return { ok: false, msg: 'Use pelo menos 3 caracteres no nome da construtora.' };
      store.data.playerName = player;
      store.data.company = company;
      store.touch();
      store.save();
      return { ok: true, msg: 'Perfil atualizado!' };
    },

    setCharacterColor: function (color) {
      if (store.data.characterColor === color) return { ok: true, msg: 'Essa já é a cor atual.' };
      if (TC.multiplayer && TC.multiplayer.isColorOccupied && TC.multiplayer.isColorOccupied(color)) {
        return { ok: false, msg: 'Esta cor já está em uso por outro jogador da sala.' };
      }
      if (store.data.characterColorsOwned.indexOf(color) === -1) {
        if (!store.spend(CHARACTER_COLOR_COST, 'Cor do personagem')) return { ok: false, msg: 'Saldo insuficiente.' };
        store.data.characterColorsOwned.push(color);
      }
      store.data.characterColor = color;
      store.touch();
      store.save();
      return { ok: true, msg: 'Cor do personagem aplicada!' };
    },

    /* ----- nível / reputação ----- */
    level: function () {
      return Math.min(MAX_LEVEL, 1 + Math.floor(store.data.deliveries / LEVEL_STEP));
    },
    // progresso dentro do nível atual: { done, need, pct }
    levelProgress: function () {
      const lvl = store.level();
      if (lvl >= MAX_LEVEL) return { done: LEVEL_STEP, need: LEVEL_STEP, pct: 1, max: true };
      const done = store.data.deliveries - (lvl - 1) * LEVEL_STEP;
      return { done: done, need: LEVEL_STEP, pct: done / LEVEL_STEP, max: false };
    },

    contract: contractById,

    /* ----- finanças ----- */
    logTx: function (label, amount) {
      store.data.log.unshift({ t: Date.now(), label: label, amount: amount });
      if (store.data.log.length > 40) store.data.log.length = 40;
    },

    spend: function (amount, label) {
      const d = store.data;
      if (d.money < amount) return false;
      if (TC.multiplayer && TC.multiplayer.isSharedMoney && TC.multiplayer.isSharedMoney()) {
        if (!TC.multiplayer.changeMoney(-amount)) return false;
      } else {
        d.money -= amount;
      }
      d.spent += amount;
      store.logTx(label, -amount);
      return true;
    },

    creditMoney: function (amount, label) {
      if (!Number.isFinite(amount) || amount < 0) return false;
      if (TC.multiplayer && TC.multiplayer.isSharedMoney && TC.multiplayer.isSharedMoney()) {
        if (!TC.multiplayer.changeMoney(amount)) return false;
      } else {
        store.data.money += amount;
      }
      store.data.earned += amount;
      if (label) store.logTx(label, amount);
      return true;
    },

    // Celular Móvel (upgrade caro e muito útil)
    buyPhone: function () {
      const d = store.data;
      if (d.phone) return { ok: false, msg: 'Você já tem o Celular Móvel.' };
      if (!store.spend(PHONE_PRICE, 'Celular Móvel')) return { ok: false, msg: 'Saldo insuficiente para o Celular Móvel.' };
      d.phone = true;
      store.touch();
      store.save();
      return { ok: true, msg: 'Celular Móvel adquirido! Use o ícone no canto da tela, a pé.' };
    },

    buyPlayerTruck: function () {
      if (store.data.playerTruck) return { ok: false, msg: 'Você já possui um caminhão pessoal.' };
      if (!store.spend(4000, 'Caminhão pessoal')) return { ok: false, msg: 'Saldo insuficiente para comprar seu caminhão.' };
      store.data.playerTruck = true;
      store.touch();
      store.save();
      return { ok: true, msg: 'Seu caminhão pessoal está disponível no estacionamento do escritório.' };
    },

    /* ----- missões ----- */
    acceptContract: function (id) {
      const d = store.data;
      const c = contractById(id);
      if (!c) return { ok: false, msg: 'Contrato não encontrado.' };
      if (d.mission) return { ok: false, msg: 'Termine ou cancele o contrato atual primeiro.' };
      if (c.level > store.level()) return { ok: false, msg: 'Nível da transportadora insuficiente.' };
      d.mission = { id: c.id, stage: 'pickup', timeLeft: null, damage: 0 };
      store.touch();
      store.save();
      return { ok: true, msg: 'Contrato aceito! Vá até a Zona de Carga.' };
    },

    // Cancelar custa 10% do valor do contrato (mínimo $ 50, limitado ao saldo)
    cancelPenalty: function () {
      const m = store.data.mission;
      if (!m) return 0;
      const c = contractById(m.id);
      return Math.min(store.data.money, Math.max(50, Math.round(c.pay * 0.1)));
    },

    cancelMission: function () {
      const d = store.data;
      if (!d.mission) return { ok: false, msg: 'Nenhum contrato ativo.' };
      const pen = store.cancelPenalty();
      if (pen > 0) {
        store.spend(pen, 'Multa por cancelar contrato');
      }
      d.mission = null;
      store.touch();
      store.save();
      return { ok: true, msg: 'Contrato cancelado. Multa: ' + store.fmt(pen) };
    },

    // Chamado pelo jogo ao descarregar no destino. Devolve o resumo do pagamento.
    completeMission: function () {
      const d = store.data;
      const m = d.mission;
      if (!m) return null;
      const c = contractById(m.id);
      const levelBefore = store.level();

      const base = c.pay;
      const left = m.timeLeft == null ? 0 : m.timeLeft;
      const bonus = left >= c.time * 0.5 ? Math.round(base * 0.2) : 0;   // chegou com 50%+ do prazo sobrando
      const late = left < 0 ? Math.round(base * 0.25) : 0;               // passou do prazo
      const dmgPct = Math.min(40, (m.damage || 0) * 1.5);                // até 40% de desconto
      const dmg = Math.round((base * dmgPct) / 100);
      const total = Math.max(0, base + bonus - late - dmg);

      store.creditMoney(total, 'Entrega: ' + c.title);
      d.deliveries += 1;
      d.history.unshift({ t: Date.now(), title: c.title, total: total });
      if (d.history.length > 12) d.history.length = 12;
      d.mission = null;

      const levelAfter = store.level();
      store.touch();
      store.save();

      return {
        title: c.title, base: base, bonus: bonus, late: late, dmg: dmg, total: total,
        levelUp: levelAfter > levelBefore, level: levelAfter,
      };
    },

    /* ----- caminhão ----- */
    // Dano de colisão: reduz a condição e acumula na missão em trânsito
    damage: function (amount) {
      const d = store.data;
      d.condition = Math.max(0, d.condition - amount);
      if (d.mission && d.mission.stage === 'transit') d.mission.damage = (d.mission.damage || 0) + amount;
      store.markDirty();
    },

    repairCost: function () {
      const c = store.data.condition;
      if (c > 99.5) return 0;
      return Math.ceil((100 - c) * REPAIR_PER_POINT);
    },

    repair: function () {
      const cost = store.repairCost();
      if (cost === 0) return { ok: false, msg: 'O caminhão já está em perfeito estado.' };
      if (!store.spend(cost, 'Reparo do caminhão')) return { ok: false, msg: 'Saldo insuficiente para o reparo.' };
      store.data.condition = 100;
      store.touch();
      store.save();
      return { ok: true, msg: 'Caminhão reparado!' };
    },

    upgradeLevel: function (key) { return store.data.upgrades[key] || 0; },

    upgradeCost: function (key) {
      const lvl = store.upgradeLevel(key);
      const costs = UPGRADES[key].costs;
      return lvl >= costs.length ? null : costs[lvl];
    },

    buyUpgrade: function (key) {
      const cost = store.upgradeCost(key);
      if (cost == null) return { ok: false, msg: 'Nível máximo atingido.' };
      if (!store.spend(cost, 'Upgrade: ' + UPGRADES[key].name)) return { ok: false, msg: 'Saldo insuficiente.' };
      store.data.upgrades[key] = store.upgradeLevel(key) + 1;
      store.touch();
      store.save();
      return { ok: true, msg: UPGRADES[key].name + ' melhorado!' };
    },

    setPaint: function (color) {
      const d = store.data;
      if (d.paint === color) return { ok: true, msg: 'Essa já é a cor atual.' };
      if (d.paintsOwned.indexOf(color) === -1) {
        if (!store.spend(PAINT_COST, 'Pintura do caminhão')) return { ok: false, msg: 'Saldo insuficiente.' };
        d.paintsOwned.push(color);
      }
      d.paint = color;
      store.touch();
      store.save();
      return { ok: true, msg: 'Pintura aplicada!' };
    },

    rename: function (name) {
      const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
      if (n.length < 3) return { ok: false, msg: 'Use pelo menos 3 caracteres.' };
      store.data.company = n;
      store.touch();
      store.save();
      return { ok: true, msg: 'Nome da transportadora atualizado.' };
    },

    // Multiplicadores de desempenho usados pela física do caminhão
    mods: function () {
      const d = store.data;
      const u = d.upgrades;
      const perf = d.condition < 30 ? 0.8 : 1; // caminhão muito danificado perde desempenho
      return {
        maxFwd: (1 + 0.08 * u.engine) * perf,
        accel: (1 + 0.10 * u.engine) * perf,
        brake: 1 + 0.12 * u.brakes,
        steerRate: 1 + 0.10 * u.steering,
        steerHigh: 1 + 0.12 * u.steering,
        perf: perf,
      };
    },
  };

  store.data = load();
  TC.store = store;

  // Salva sozinho (a cada 4 s se houve mudança) e ao sair/ocultar a aba
  setInterval(function () { if (dirty) store.save(); }, 4000);
  window.addEventListener('pagehide', store.save);
  document.addEventListener('visibilitychange', function () { if (document.hidden) store.save(); });
})();
