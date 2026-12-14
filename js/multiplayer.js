(function () {
  'use strict';

  const TC = window.TC;
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);

  const state = {
    peer: null,
    hostConn: null,
    isHost: false,
    roomCode: '',
    rule: 'zero',
    sharedMoney: false,
    sharedBalance: 0,
    difficulty: 'easy',
    started: false,
    players: {},
    remote: {},
    connections: {},
    scene: null,
  };

  function profile() {
    const d = TC.store && TC.store.data;
    return {
      playerName: d && d.playerName ? d.playerName : 'Jogador',
      companyName: d && d.company ? d.company : 'Transportes Aurora',
      characterColor: d && d.characterColor ? d.characterColor : '#2d7ff9',
    };
  }

  function localPlayer(extra) {
    return Object.assign({
      peerId: state.peer ? state.peer.id : 'local',
      playerName: profile().playerName,
      companyName: profile().companyName,
      characterColor: profile().characterColor,
      x: 0,
      y: 0,
      heading: 0,
      speed: 0,
      area: '',
      mapId: '',
      vehicle: 'foot',
      spawnIndex: 0,
    }, extra || {});
  }

  function setStatus(message) {
    const el = $('#mp-status');
    if (el) el.textContent = message || '';
  }

  function showLobby(code) {
    $('#mp-create').classList.add('hidden');
    $('#mp-join').classList.add('hidden');
    $('#mp-lobby').classList.remove('hidden');
    $('#mp-lobby-code').textContent = code;
    $('#mp-lobby-code-copy').textContent = code;
    $('#btn-mp-start').classList.toggle('hidden', !state.isHost);
  }

  function renderLobby() {
    const list = $('#mp-player-list');
    if (!list) return;
    const players = Object.values(state.players);
    list.innerHTML = players.map((p) =>
      '<div class="mp-player"><i style="background:' + esc(p.characterColor) + '"></i>' +
      '<b>' + esc(p.playerName) + '</b><span>' + esc(p.companyName) + '</span></div>'
    ).join('');
    const count = players.length;
    $('#mp-lobby-state').textContent = count + '/3 jogadores conectados';
  }

  function isColorOccupied(color, exceptId) {
    if (exceptId === undefined && state.peer) exceptId = state.peer.id;
    return Object.keys(state.players).some((id) =>
      id !== exceptId && state.players[id].characterColor === color
    );
  }

  TC.multiplayer = {
    isColorOccupied: isColorOccupied,
    isActive: () => !!state.peer,
    isHost: () => state.isHost,
    isSharedMoney: () => !!(state.started && state.sharedMoney),
    hasPersonalTruck: () => !state.started || !TC.store || !!TC.store.data.playerTruck,
    getSpawnIndex: () => {
      const p = state.peer && state.players[state.peer.id];
      return p && Number.isInteger(p.spawnIndex) ? p.spawnIndex : 0;
    },
    changeMoney: changeMoney,
    disconnect: disconnect,
  };

  function disconnect() {
    try {
      if (state.isHost) {
        const msg = { type: 'host-left' };
        Object.keys(state.connections).forEach((id) => {
          try { if (state.connections[id].open) state.connections[id].send(msg); } catch (_) {}
        });
      }
      if (state.hostConn) state.hostConn.close();
      Object.keys(state.connections).forEach((id) => {
        try { state.connections[id].close(); } catch (_) {}
      });
      if (state.peer) state.peer.destroy();
    } catch (_) {}
    Object.keys(state.remote).forEach((id) => state.remote[id].avatar.destroy());
    state.remote = {};
    state.peer = null;
    state.hostConn = null;
    state.isHost = false;
    state.started = false;
    state.sharedMoney = false;
    state.sharedBalance = 0;
    state.players = {};
    state.connections = {};
    if (TC.store && TC.store.endMultiplayer) TC.store.endMultiplayer();
  }

  function broadcastLobby() {
    const msg = { type: 'lobby', players: state.players, rule: state.rule };
    Object.keys(state.connections).forEach((id) => {
      try { if (state.connections[id].open) state.connections[id].send(msg); } catch (_) {}
    });
    renderLobby();
  }

  function setupHostConnection(conn) {
    let joinedId = null;
    conn.on('open', () => {
      conn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'join') {
          const id = data.peerId;
          if (Object.keys(state.players).length >= 3) {
            conn.send({ type: 'rejected', reason: 'full' });
            return;
          }
          if (isColorOccupied(data.characterColor)) {
            conn.send({ type: 'rejected', reason: 'color' });
            return;
          }
          joinedId = id;
          state.connections[id] = conn;
          const usedSlots = Object.values(state.players).map((player) => player.spawnIndex);
          const spawnIndex = [0, 1, 2].find((slot) => usedSlots.indexOf(slot) === -1);
          state.players[id] = localPlayer({
            peerId: id,
            playerName: data.playerName,
            companyName: data.companyName,
            characterColor: data.characterColor,
            spawnIndex: spawnIndex,
          });
          conn.send({ type: 'accepted', peerId: id, players: state.players, rule: state.rule,
            sharedMoney: state.sharedMoney, difficulty: state.difficulty });
          broadcastLobby();
        } else if (data.type === 'state' && joinedId) {
          if (state.players[joinedId]) state.players[joinedId] = Object.assign(state.players[joinedId], data.state);
          broadcastState();
        } else if (data.type === 'money-change' && joinedId) {
          changeMoney(data.delta, joinedId);
        } else if (data.type === 'leave' && joinedId) {
          removeGuest(joinedId);
        }
      });
      conn.on('close', () => {
        if (joinedId) removeGuest(joinedId);
      });
      conn.on('error', () => {
        if (joinedId) removeGuest(joinedId);
      });
    });
  }

  function removeGuest(id) {
    delete state.players[id];
    delete state.connections[id];
    if (state.remote[id]) state.remote[id].avatar.destroy();
    delete state.remote[id];
    broadcastLobby();
  }

  function handleHostDisconnect() {
    state.sharedMoney = false;
    Object.keys(state.remote).forEach((id) => state.remote[id].avatar.destroy());
    state.remote = {};
    const own = state.peer && state.players[state.peer.id];
    state.players = own ? { [state.peer.id]: own } : {};
  }

  function createRoom() {
    if (!window.Peer) {
      setStatus('PeerJS indisponível. Verifique a conexão com a internet.');
      return;
    }
    const code = 'TRUCK-' + String(Math.floor(1000 + Math.random() * 9000));
    const peerId = 'truck-city-v1-' + code;
    state.roomCode = code;
    state.isHost = true;
    state.rule = document.querySelector('input[name="mp-rule"]:checked')?.value || 'zero';
    state.difficulty = document.querySelector('[data-mp-diff].selected')?.dataset.mpDiff || 'easy';
    setStatus('Criando sala...');
    state.peer = new Peer(peerId);
    state.peer.on('open', (id) => {
      state.players = {};
      state.players[id] = localPlayer({ peerId: id });
      $('#mp-lobby-code').textContent = code;
      $('#mp-room-code-display').textContent = code;
      $('#mp-room-code-row').classList.remove('hidden');
      showLobby(code);
      renderLobby();
      setStatus('Sala criada. Compartilhe o código.');
      state.peer.on('connection', setupHostConnection);
    });
    state.peer.on('error', (err) => {
      setStatus('Não foi possível criar a sala: ' + (err.type || 'erro de conexão') + '.');
    });
  }

  function joinRoom() {
    if (!window.Peer) {
      setStatus('PeerJS indisponível. Verifique a conexão com a internet.');
      return;
    }
    const code = ($('#mp-room-code').value || '').trim().toUpperCase();
    if (!/^TRUCK-\d{4}$/.test(code)) {
      setStatus('Use um código no formato TRUCK-1234.');
      return;
    }
    state.roomCode = code;
    state.isHost = false;
    setStatus('Conectando à sala...');
    state.peer = new Peer();
    state.peer.on('open', () => {
      const conn = state.peer.connect('truck-city-v1-' + code, { reliable: true });
      state.hostConn = conn;
      conn.on('open', () => {
        conn.send({ type: 'join', peerId: state.peer.id, playerName: profile().playerName,
          companyName: profile().companyName, characterColor: profile().characterColor });
      });
      conn.on('data', (data) => {
        if (!data || typeof data !== 'object') return;
        if (data.type === 'rejected') {
          setStatus(data.reason === 'full'
            ? 'Sala cheia: máximo de 3 jogadores.'
            : 'Cor ocupada. Escolha outra cor do personagem antes de entrar.');
        } else if (data.type === 'accepted') {
          state.players = data.players || {};
          state.rule = data.rule || 'zero';
          state.sharedMoney = !!data.sharedMoney;
          state.difficulty = data.difficulty || state.difficulty;
          showLobby(code);
          renderLobby();
          setStatus('Conectado à sala.');
        } else if (data.type === 'lobby') {
          state.players = data.players || {};
          state.rule = data.rule || state.rule;
          renderLobby();
        } else if (data.type === 'state') {
          applyStateSnapshot(data.players || {});
        } else if (data.type === 'start') {
          state.rule = data.rule || 'zero';
          state.difficulty = data.difficulty || 'easy';
          state.sharedMoney = !!data.sharedMoney && state.rule === 'zero';
          state.sharedBalance = Number(data.balance) || 500;
          startSession();
        } else if (data.type === 'money') {
          state.sharedBalance = Math.max(0, Number(data.balance) || 0);
          if (TC.store && TC.store.data) TC.store.data.money = state.sharedBalance;
          if (TC.store) TC.store.touch();
        } else if (data.type === 'host-left') {
          setStatus('O host saiu da sala. O jogo não foi interrompido.');
          handleHostDisconnect();
        }
      });
      conn.on('close', () => {
        setStatus('Desconectado do host.');
        handleHostDisconnect();
      });
      conn.on('error', (err) => setStatus('Não foi possível entrar: ' + (err.type || 'erro de conexão') + '.'));
    });
    state.peer.on('error', (err) => setStatus('Não foi possível conectar: ' + (err.type || 'erro de rede') + '.'));
  }

  function broadcastState() {
    if (!state.isHost) return;
    const msg = { type: 'state', players: state.players };
    Object.keys(state.connections).forEach((id) => {
      try { if (state.connections[id].open) state.connections[id].send(msg); } catch (_) {}
    });
  }

  function broadcastMoney() {
    const message = { type: 'money', balance: state.sharedBalance };
    if (TC.store && TC.store.data) TC.store.data.money = state.sharedBalance;
    Object.keys(state.connections).forEach((id) => {
      try { if (state.connections[id].open) state.connections[id].send(message); } catch (_) {}
    });
  }

  function changeMoney(delta, fromId) {
    if (!state.sharedMoney || !Number.isFinite(delta) || Math.abs(delta) > 1000000) return false;
    if (state.isHost) {
      const next = state.sharedBalance + delta;
      if (next < 0) {
        broadcastMoney();
        return false;
      }
      state.sharedBalance = next;
      broadcastMoney();
      if (TC.store) TC.store.touch();
      return true;
    }
    if (!state.hostConn || !state.hostConn.open) return false;
    if (delta < 0 && state.sharedBalance + delta < 0) return false;
    state.sharedBalance += delta;
    if (TC.store && TC.store.data) TC.store.data.money = state.sharedBalance;
    state.hostConn.send({ type: 'money-change', delta: delta, from: fromId || state.peer.id });
    if (TC.store) TC.store.touch();
    return true;
  }

  function applyStateSnapshot(players) {
    state.players = players;
    renderLobby();
  }

  function sendLocalState() {
    if (!state.peer) return;
    const me = state.players[state.peer.id];
    if (!me || !state.scene) return;
    const s = state.scene;
    const point = s.state === 'driving'
      ? { x: s.truck.cx, y: s.truck.cy, heading: s.truck.heading, speed: s.truck.speed }
      : { x: s.p.x, y: s.p.y, heading: s.p.rotation, speed: 0 };
    const patch = Object.assign(point, {
    area: s.indoor ? 'office' : (s.seg ? s.seg.id : ''),
      mapId: s.seg ? s.seg.id : '',
      vehicle: s.state === 'driving' ? 'truck' : 'foot',
    indoor: !!s.indoor,
    });
    Object.assign(me, patch);
    if (state.isHost) broadcastState();
    else if (state.hostConn && state.hostConn.open) state.hostConn.send({ type: 'state', state: patch });
  }

  function broadcastStart() {
    const msg = { type: 'start', rule: state.rule, difficulty: state.difficulty,
      sharedMoney: state.sharedMoney, balance: state.sharedBalance };
    Object.keys(state.connections).forEach((id) => {
      try { if (state.connections[id].open) state.connections[id].send(msg); } catch (_) {}
    });
  }

  function startSession() {
    if (state.started) return;
    state.started = true;
    if (TC.store && TC.store.beginMultiplayer) TC.store.beginMultiplayer(state.rule, state.isHost);
    if (state.sharedMoney && TC.store && TC.store.data) {
      state.sharedBalance = state.isHost ? TC.store.data.money : state.sharedBalance;
      TC.store.data.money = state.sharedBalance;
    }
    if (TC.beginMultiplayer) TC.beginMultiplayer(state.difficulty);
  }

  function hostStart() {
    if (!state.isHost) return;
    state.rule = document.querySelector('input[name="mp-rule"]:checked')?.value || 'zero';
    state.difficulty = document.querySelector('[data-mp-diff].selected')?.dataset.mpDiff || 'easy';
    state.sharedMoney = state.rule === 'zero' && $('#mp-shared-money').checked;
    state.sharedBalance = state.sharedMoney ? 500 : 0;
    broadcastStart();
    startSession();
  }

  function createRemotePlayers() {
    if (!state.scene) return;
    const scene = state.scene;
    Object.keys(state.players).forEach((id) => {
      if (id === (state.peer && state.peer.id)) return;
      const p = state.players[id];
      if (!p) return;
      let r = state.remote[id];
      if (!r) {
        const avatar = scene.add.container(0, 0).setDepth(21);
        const shadow = scene.add.ellipse(2, 3, 28, 24, 0x000000, 0.25);
        const truck = scene.add.rectangle(0, 0, 38, 24, 0xf2f2f2).setVisible(false).setStrokeStyle(2, 0xffffff);
        const person = scene.add.circle(0, 0, 10, 0x2d7ff9).setStrokeStyle(2, 0xffffff);
        const label = scene.add.text(0, -30, '', {
          fontFamily: 'system-ui, sans-serif', fontSize: '12px', color: '#ffffff',
          backgroundColor: 'rgba(8,12,30,.82)', padding: { left: 6, right: 6, top: 3, bottom: 3 },
        }).setOrigin(0.5);
        avatar.add([shadow, truck, person, label]);
        avatar.setData('remotePlayer', true);
        avatar.setSize(100, 90);
        avatar.setInteractive(new Phaser.Geom.Rectangle(-50, -45, 100, 90), Phaser.Geom.Rectangle.Contains);
        r = state.remote[id] = { avatar, truck, person, label, tx: p.x || 0, ty: p.y || 0, th: p.heading || 0,
          labelUntil: 0, color: '', labelText: '' };
        label.setVisible(false);
        avatar.on('pointerdown', () => {
          r.labelUntil = scene.time.now + 3000;
          label.setVisible(true);
        });
      }
      r.tx = p.x || r.tx;
      r.ty = p.y || r.ty;
      r.th = p.heading || r.th;
    });
  }

  function updateRemotePlayers(time, delta) {
    if (!state.scene) return;
    const scene = state.scene;
    const dt = Math.min(Math.max((delta || 16.67) / 1000, 0), 0.1);
    const smoothing = 1 - Math.exp(-12 * dt);
    createRemotePlayers();
    Object.keys(state.remote).forEach((id) => {
      const r = state.remote[id];
      const p = state.players[id];
      if (!r) return;
      if (!p) { r.avatar.setVisible(false); return; }
      r.avatar.x += (r.tx - r.avatar.x) * smoothing;
      r.avatar.y += (r.ty - r.avatar.y) * smoothing;
      r.avatar.rotation = r.th;
      const area = scene.indoor ? 'office' : (scene.seg ? scene.seg.id : '');
      const visible = p.area === area;
      r.avatar.setVisible(visible);
      r.truck.setVisible(p.vehicle === 'truck' && visible);
      r.person.setVisible(p.vehicle !== 'truck' && visible);
      if (r.color !== p.characterColor) {
        r.color = p.characterColor;
        const color = Phaser.Display.Color.HexStringToColor(p.characterColor).color;
        r.person.setFillStyle(color);
        r.truck.setFillStyle(color);
      }
      const labelText = p.playerName + '\n' + p.companyName;
      if (r.labelText !== labelText) {
        r.labelText = labelText;
        r.label.setText(labelText);
      }
      if (r.labelUntil && scene.time.now >= r.labelUntil) {
        r.labelUntil = 0;
        r.label.setVisible(false);
      }
    });
  }

  function initUi() {
    document.querySelectorAll('[data-mp-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-mp-action]').forEach((b) => b.classList.toggle('selected', b === btn));
        $('#mp-join').classList.toggle('hidden', btn.dataset.mpAction !== 'join');
        $('#mp-create').classList.toggle('hidden', btn.dataset.mpAction !== 'create');
        $('#mp-lobby').classList.add('hidden');
        setStatus('');
        $('#mp-room-code-row').classList.add('hidden');
      });
    });
    document.querySelectorAll('[data-mp-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-mp-diff]').forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });
    $('#btn-mp-host-start')?.addEventListener('click', () => {
      if (!state.peer) createRoom();
      else hostStart();
    });
    document.querySelectorAll('input[name="mp-rule"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const shared = $('#mp-shared-money');
        if (radio.checked && radio.value === 'shared') {
          shared.checked = false;
          shared.disabled = true;
        } else if (radio.checked && radio.value === 'zero') {
          shared.disabled = false;
        }
      });
    });
    $('#btn-mp-lobby-copy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(state.roomCode);
        setStatus('Código copiado.');
      } catch (_) { setStatus('Código: ' + state.roomCode); }
    });
    $('#btn-mp-join')?.addEventListener('click', joinRoom);
    $('#btn-mp-start')?.addEventListener('click', hostStart);
    $('#btn-mp-copy')?.addEventListener('click', async () => {
      const code = $('#mp-room-code-display').textContent;
      try {
        await navigator.clipboard.writeText(code);
        setStatus('Código copiado.');
      } catch (_) {
        setStatus('Código: ' + code);
      }
    });
  }

  initUi();

  const originalStart = TC.startGame;
  TC.startGame = function () {
    originalStart();
    const timer = setInterval(() => {
      const game = window.Phaser && Phaser.GAMES && Phaser.GAMES[Phaser.GAMES.length - 1];
      const scene = game && game.scene && game.scene.getScene('World');
      if (scene && scene.truck && scene.seg) {
        clearInterval(timer);
        state.scene = scene;
        scene.events.on(Phaser.Scenes.Events.POST_UPDATE, updateRemotePlayers);
      }
    }, 100);
  };

  setInterval(sendLocalState, 80);
})();
