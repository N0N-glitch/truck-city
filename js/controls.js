/* ============================================================
   TRUCK CITY - controls.js  (Etapa 1: dificuldade)
   Setup de dispositivo e dificuldade, HUD, botão contextual e controles mobile.
   ============================================================ */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- DIFICULDADES ---------- */
  const DIFFICULTIES = {
    easy:   { id: 'easy',   name: 'Fácil',   map: 'classic' },
    medium: { id: 'medium', name: 'Médio',   map: 'expanded' },
    hard:   { id: 'hard',   name: 'Difícil', map: 'expanded' },
  };
  const MAPS = {
    classic:  { ready: true },
    expanded: { ready: true },
  };
  const DIFF_KEY = 'truckcity.difficulty.v1';

  const TC = (window.TC = Object.assign(window.TC || {}, {
    device: null,
    mobileMode: null,
    difficulty: DIFFICULTIES.easy,
    difficulties: DIFFICULTIES,
    maps: MAPS,
    input: {
      up: 0, down: 0, left: 0, right: 0,
      gas: 0, brake: 0,
      wheel: 0,
      action: false,
    },
    ui: (window.TC && window.TC.ui) || {},
    startGame: (window.TC && window.TC.startGame) || function () { console.error('game.js não foi carregado.'); },
  }));

  TC.consumeAction = function () {
    const a = TC.input.action;
    TC.input.action = false;
    return a;
  };

  const el = {
    setup: $('#setup'),
    stepDevice: $('#step-device'),
    stepMobile: $('#step-mobile'),
    stepProfile: $('#step-profile'),
    stepGameMode: $('#step-game-mode'),
    stepMultiplayer: $('#step-multiplayer'),
    stepDifficulty: $('#step-difficulty'),
    hud: $('#hud'),
    money: $('#money-val'),
    line: $('#hud-line'),
    status: $('#hud-status'),
    help: $('#hud-help'),
    msg: $('#hud-msg'),
    mission: $('#mission-box'),
    mTime: $('#m-time'),
    mTitle: $('#m-title'),
    mStep: $('#m-step'),
    mProg: $('#m-prog'),
    mProgBar: $('#m-prog-bar'),
    mProgLabel: $('#m-prog-label'),
    mNav: $('#m-nav'),
    navArrow: $('#nav-arrow'),
    navDist: $('#nav-dist'),
    banner: $('#banner'),
    bannerTitle: $('#banner-title'),
    bannerSub: $('#banner-sub'),
    summary: $('#summary'),
    controls: $('#controls'),
    wheelWrap: $('#wheel-wrap'),
    wheel: $('#wheel'),
    action: $('#btn-action'),
    actionLabel: $('#action-label'),
  };

  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // Escolhas feitas no menu inicial (o jogo só começa depois da dificuldade)
  const pending = { device: null, mode: null };

  function showStep(node) {
    [el.stepDevice, el.stepMobile, el.stepProfile, el.stepGameMode, el.stepMultiplayer, el.stepDifficulty].forEach((n) => {
      if (n) n.classList.toggle('hidden', n !== node);
    });
  }

  let selectedGameMode = 'adventure';
  let selectedProfileColor = '#2d7ff9';

  function profileData() {
    const d = TC.store && TC.store.data;
    return d || {
      playerName: localStorage.getItem('truckcity.profile.player') || 'Jogador',
      company: localStorage.getItem('truckcity.profile.company') || 'Transportes Aurora',
      characterColor: localStorage.getItem('truckcity.profile.color') || '#2d7ff9',
    };
  }

  function renderProfile() {
    const d = profileData();
    const playerInput = $('#profile-player');
    const companyInput = $('#profile-company');
    const colorsBox = $('#profile-colors');

    if (playerInput) playerInput.value = d.playerName || 'Jogador';
    if (companyInput) companyInput.value = d.company || 'Transportes Aurora';
    selectedProfileColor = d.characterColor || '#2d7ff9';

    if (colorsBox) {
      const colors = TC.store && TC.store.CHARACTER_COLORS ? TC.store.CHARACTER_COLORS : [
        { color: '#2d7ff9', name: 'Azul' }, { color: '#ef4444', name: 'Vermelho' },
        { color: '#22c55e', name: 'Verde' }, { color: '#f59e0b', name: 'Amarelo' },
        { color: '#a855f7', name: 'Roxo' }, { color: '#ec4899', name: 'Rosa' },
      ];
      colorsBox.innerHTML = '<legend>Cor do personagem</legend>' + colors.map((c) =>
        '<button type="button" class="color-choice' + (c.color === selectedProfileColor ? ' selected' : '') +
        '" style="background:' + c.color + '" data-profile-color="' + c.color + '" title="' + c.name + '" aria-label="' + c.name + '"></button>'
      ).join('');
    }
  }

  function savedDifficulty() {
    try {
      const id = localStorage.getItem(DIFF_KEY);
      return DIFFICULTIES[id] ? id : 'easy';
    } catch (e) {
      return 'easy';
    }
  }

  // Marca a última dificuldade usada.
  function refreshDifficultyUi() {
    const last = savedDifficulty();
    document.querySelectorAll('[data-diff]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.diff === last);
    });
    document.querySelectorAll('.diff-tag').forEach((tag) => {
      const d = DIFFICULTIES[tag.dataset.for];
      if (!d) return;
      const ready = MAPS[d.map].ready;
      tag.textContent = ready ? '' : 'Mapa expandido em desenvolvimento · por enquanto usa o mapa clássico';
      tag.classList.toggle('hidden', ready);
    });
  }

  function openDifficulty(device, mode) {
    pending.device = device;
    pending.mode = mode;
    refreshDifficultyUi();
    showStep(el.stepDifficulty);
  }

  function openProfile(device, mode) {
    pending.device = device;
    pending.mode = mode;
    renderProfile();
    if (el.stepProfile) showStep(el.stepProfile);
    else openDifficulty(device, mode);
  }

  document.querySelectorAll('[data-device]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.device === 'pc') {
        openProfile('pc', null);
      } else if (el.stepMobile) {
        showStep(el.stepMobile);
      } else {
        openProfile('mobile', 'buttons');
      }
    });
  });

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => openProfile('mobile', btn.dataset.mode));
  });

  const profileColorsEl = $('#profile-colors');
  if (profileColorsEl) {
    profileColorsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-profile-color]');
      if (!b) return;
      selectedProfileColor = b.dataset.profileColor;
      document.querySelectorAll('[data-profile-color]').forEach((x) => x.classList.toggle('selected', x === b));
    });
  }

  const btnProfileSave = $('#btn-profile-save');
  if (btnProfileSave) {
    btnProfileSave.addEventListener('click', () => {
      const playerInput = $('#profile-player');
      const companyInput = $('#profile-company');
      const player = playerInput ? playerInput.value : 'Jogador';
      const company = companyInput ? companyInput.value : 'Transportes Aurora';
      let result;
      if (TC.store && TC.store.setProfile) result = TC.store.setProfile(player, company);
      else {
        if (player.trim().length < 2 || company.trim().length < 3) result = { ok: false, msg: 'Preencha nome do jogador e construtora.' };
        else {
          try {
            localStorage.setItem('truckcity.profile.player', player.trim());
            localStorage.setItem('truckcity.profile.company', company.trim());
          } catch (_) {}
          result = { ok: true };
        }
      }
      if (!result.ok) { alert(result.msg); return; }
      if (TC.store && TC.store.data) {
        TC.store.data.characterColor = selectedProfileColor;
        if (!Array.isArray(TC.store.data.characterColorsOwned)) TC.store.data.characterColorsOwned = [];
        if (TC.store.data.characterColorsOwned.indexOf(selectedProfileColor) === -1) TC.store.data.characterColorsOwned.push(selectedProfileColor);
        if (typeof TC.store.touch === 'function') TC.store.touch();
        if (typeof TC.store.save === 'function') TC.store.save();
      } else {
        try { localStorage.setItem('truckcity.profile.color', selectedProfileColor); } catch (_) {}
      }
      if (el.stepGameMode) showStep(el.stepGameMode);
      else openDifficulty(pending.device, pending.mode);
    });
  }

  const btnProfileBack = $('#btn-profile-back');
  if (btnProfileBack) {
    btnProfileBack.addEventListener('click', () => {
      showStep(pending.device === 'mobile' ? el.stepMobile : el.stepDevice);
    });
  }

  document.querySelectorAll('[data-game-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedGameMode = btn.dataset.gameMode;
      document.querySelectorAll('[data-game-mode]').forEach((x) => x.classList.toggle('selected', x === btn));
      const multiplayer = selectedGameMode === 'multiplayer';
      const copyEl = $('#mode-copy');
      if (copyEl) {
        copyEl.innerHTML = multiplayer
          ? '<b>Multiplayer</b><span>Crie uma sala ou entre por código para jogar com amigos.</span>'
          : '<b>Modo aventura</b><span>Jogue sua carreira no mapa e mantenha seu progresso salvo.</span>';
      }
    });
  });

  const btnModeContinue = $('#btn-mode-continue');
  if (btnModeContinue) {
    btnModeContinue.addEventListener('click', () => {
      if (selectedGameMode === 'multiplayer' && el.stepMultiplayer) {
        if (typeof TC.switchMpTab === 'function') TC.switchMpTab('create');
        showStep(el.stepMultiplayer);
      } else {
        openDifficulty(pending.device, pending.mode);
      }
    });
  }

  const btnModeBack = $('#btn-mode-back');
  if (btnModeBack) {
    btnModeBack.addEventListener('click', () => showStep(el.stepProfile || el.stepDevice));
  }

  document.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.diff;
      if (!DIFFICULTIES[id] || !pending.device) return;
      try { localStorage.setItem(DIFF_KEY, id); } catch (e) { /* ignora */ }
      begin(pending.device, pending.mode, id);
    });
  });

  const btnBack = $('#btn-back');
  if (btnBack) btnBack.addEventListener('click', () => showStep(el.stepDevice));

  const btnDiffBack = $('#btn-diff-back');
  if (btnDiffBack) btnDiffBack.addEventListener('click', () => showStep(el.stepGameMode || el.stepDevice));

  const btnMpBack = $('#btn-mp-back');
  if (btnMpBack) {
    btnMpBack.addEventListener('click', () => {
      if (TC.multiplayer && typeof TC.multiplayer.disconnect === 'function') TC.multiplayer.disconnect();
      showStep(el.stepGameMode || el.stepDevice);
    });
  }

  function begin(device, mode, diffId) {
    TC.device = device;
    TC.mobileMode = mode;
    TC.difficulty = DIFFICULTIES[diffId] || DIFFICULTIES.easy;

    document.body.classList.add(device === 'mobile' ? 'is-mobile' : 'is-pc');
    if (el.setup) el.setup.classList.add('hidden');
    if (el.hud) el.hud.classList.remove('hidden');

    if (device === 'mobile') {
      if (el.controls) {
        el.controls.classList.remove('hidden');
        el.controls.classList.add('mode-' + mode);
      }
      document.body.classList.add('mode-' + mode);
      if (el.help) el.help.textContent = 'Toque no mapa para andar. Aproxime-se de portas e objetos para interagir.';
    } else {
      if (el.help) el.help.textContent = 'WASD/Setas: andar e dirigir · E ou Espaço: interagir · Clique: andar até o ponto';
    }

    if (typeof TC.startGame === 'function') TC.startGame(diffId);
  }

  TC.beginMultiplayer = function (diffId) {
    begin(pending.device || 'pc', pending.mode, diffId || 'easy');
  };

  function bindHold(btn, key) {
    const release = () => {
      TC.input[key] = 0;
      btn.classList.remove('active');
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      TC.input[key] = 1;
      btn.classList.add('active');
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }

  document.querySelectorAll
