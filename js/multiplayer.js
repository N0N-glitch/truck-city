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
    state.peer = null;
    state.hostConn = null;
    state.isHost = false;
    state.started = false;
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
          state.players[id] = localPlayer({
            peerId: id,
            playerName: data.playerName,
            companyName: data.companyName,
            characterColor: data.characterColor,
          });
          conn.send({ type: 'accepted', peerId: id, players: state.players, rule: state.rule });
          broadcastLobby();
        } else if (data.type === 'state' && joinedId) {
          if (state.players[joinedId]) state.players[joinedId] = Object.assign(state.players[joinedId], data.state);
          broadcastState();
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
    delete state.remote[id];
    broadcastLobby();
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
          startSession();
        } else if (data.type === 'host-left') {
          setStatus('O host saiu da sala. O jogo não foi interrompido.');
        }
      });
      conn.on('close', () => {
        setStatus('Desconectado do host.');
        state.started = false;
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
      area: s.seg ? s.seg.id : '',
      mapId: s.seg ? s.seg.id : '',
      vehicle: s.state === 'driving' ? 'truck' : 'foot',
    });
    Object.assign(me, patch);
    if (state.isHost) broadcastState();
    else if (state.hostConn && state.hostConn.open) state.hostConn.send({ type: 'state', state: patch });
  }

  function broadcastStart() {
    const msg = { type: 'start', rule: state.rule, difficulty: state.difficulty };
    Object.keys(state.connections).forEach((id) => {
      try { if (state.connections[id].open) state.connections[id].send(msg); } catch (_) {}
    });
  }

  function startSession() {
    if (state.started) return;
    state.started = true;
    if (TC.store && TC.store.beginMultiplayer) TC.store.beginMultiplayer(state.rule);
    if (TC.beginMultiplayer) TC.beginMultiplayer(state.difficulty);
  }

  function hostStart() {
    if (!state.isHost) return;
    state.rule = document.querySelector('input[name="mp-rule"]:checked')?.value || 'zero';
    state.difficulty = document.querySelector('[data-mp-diff].selected')?.dataset.mpDiff || 'easy';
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
        r = state.remote[id] = { avatar, truck, person, label, tx: p.x || 0, ty: p.y || 0, th: p.heading || 0 };
      }
      r.tx = p.x || r.tx;
      r.ty = p.y || r.ty;
      r.th = p.heading || r.th;
    });
  }

  function updateRemotePlayers() {
    if (!state.scene) return;
    const scene = state.scene;
    createRemotePlayers();
    Object.keys(state.remote).forEach((id) => {
      const r = state.remote[id];
      const p = state.players[id];
      if (!r) return;
      if (!p) { r.avatar.setVisible(false); return; }
      r.avatar.x += (r.tx - r.avatar.x) * 0.22;
      r.avatar.y += (r.ty - r.avatar.y) * 0.22;
      r.avatar.rotation = r.th;
      const sameArea = p.area === (scene.seg ? scene.seg.id : '');
      const visible = sameArea && !scene.indoor;
      r.avatar.setVisible(visible);
      r.truck.setVisible(p.vehicle === 'truck' && visible);
      r.person.setVisible(p.vehicle !== 'truck' && visible);
      if (scene.sys.game.config.backgroundColor) r.person.setFillStyle(Phaser.Display.Color.HexStringToColor(p.characterColor).color);
      r.truck.setFillStyle(Phaser.Display.Color.HexStringToColor(p.characterColor).color);
      r.label.setText(p.playerName + '\n' + p.companyName);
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
        if (btn.dataset.mpAction === 'create') {
          $('#mp-room-code-display').textContent = 'TRUCK-••••';
        }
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
