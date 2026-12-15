(function () {
  'use strict';

  const TC = window.TC;
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v || '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const ROOM_SAVES_KEY = 'truck_city_mp_room_saves_v1';
  const ROOM_ID_KEY = 'truck_city_mp_room_id_v1';
  const ROOM_NAME_KEY = 'truck_city_mp_room_name_v1';

  const state = {
    open: false,
    mode: 'idle', // 'idle' | 'hosting' | 'joining' | 'connected'
    peer: null,
    hostConn: null,
    clients: new Map(), // peerId -> { conn, player, lastSeen }
    roomId: '',
    roomName: 'Sala Trucker City',
    roomCompany: '',
    sharedTruck: false,
    sharedMissions: false,
    localId: 'local-' + Math.random().toString(36).slice(2, 8),
    spawnIndex: 0,
    remotePlayers: new Map(), // id -> { sprite, label, data, lastUpdate }
    truckState: {
      driverId: null,
      driverName: '',
      seg: 'city',
      cx: 700,
      cy: 1000,
      rx: 655,
      ry: 1000,
      heading: 0,
      speed: 0,
      steer: 0,
      brakeLights: false,
      paint: '#e04836',
      condition: 100,
    },
    pendingLoadRoomId: '',
    statusMsg: '',
    boundSceneEvents: false,
  };

  function getScene() {
    const g = TC && TC.game;
    if (!g || !g.scene) return null;
    if (typeof g.scene.getScene === 'function') {
      const s = g.scene.getScene('World');
      if (s) return s;
    }
    if (Array.isArray(g.scene.scenes) && g.scene.scenes.length) {
      return g.scene.scenes[0];
    }
    return null;
  }

  function getLocalPlayerName() {
    const s = TC && TC.store && TC.store.data;
    return (s && s.playerName && s.playerName.trim()) || 'Motorista';
  }

  function getLocalCompanyName() {
    const s = TC && TC.store && TC.store.data;
    return (s && s.company && s.company.trim()) || 'Minha Transportadora';
  }

  function getLocalColor() {
    const s = TC && TC.store && TC.store.data;
    return (s && s.characterColor) || '#2d7ff9';
  }

  function readRoomSaves() {
    try {
      const raw = localStorage.getItem(ROOM_SAVES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function writeRoomSaves(list) {
    try {
      localStorage.setItem(ROOM_SAVES_KEY, JSON.stringify(list.slice(0, 12)));
    } catch (_) {}
  }

  function buildRoomSnapshot() {
    const storeData = TC && TC.store && TC.store.data ? JSON.parse(JSON.stringify(TC.store.data)) : null;
    const sc = getScene();
    const truck = sc && sc.truck ? {
      seg: sc.truck.seg || state.truckState.seg || 'city',
      cx: sc.truck.cx,
      cy: sc.truck.cy,
      rx: sc.truck.rx,
      ry: sc.truck.ry,
      heading: sc.truck.heading,
      speed: 0,
      steer: 0,
      brakeLights: false,
      paint: storeData && storeData.paint ? storeData.paint : state.truckState.paint,
      condition: storeData && typeof storeData.condition === 'number' ? storeData.condition : state.truckState.condition,
    } : Object.assign({}, state.truckState, { driverId: null, driverName: '' });

    return {
      roomId: state.roomId,
      roomName: state.roomName,
      roomCompany: state.roomCompany || getLocalCompanyName(),
      sharedTruck: state.sharedTruck,
      sharedMissions: state.sharedMissions,
      savedAt: Date.now(),
      storeData,
      truck,
    };
  }

  function applyRoomSnapshot(snap) {
    if (!snap) return;
    if (snap.roomName) {
      state.roomName = snap.roomName;
      try { localStorage.setItem(ROOM_NAME_KEY, snap.roomName); } catch (_) {}
    }
    if (snap.roomCompany) {
      state.roomCompany = snap.roomCompany;
    }
    if (typeof snap.sharedTruck === 'boolean') {
      state.sharedTruck = snap.sharedTruck;
    }
    if (typeof snap.sharedMissions === 'boolean') {
      state.sharedMissions = snap.sharedMissions;
    }
    if (snap.storeData && TC && TC.store) {
      TC.store.data = Object.assign({}, TC.store.data, snap.storeData);
      if (TC.store.data.mission && typeof TC.store.data.mission.timeLeft !== 'number') {
        const c = TC.store.contract && TC.store.contract(TC.store.data.mission.id);
        TC.store.data.mission.timeLeft = c ? c.time : 180;
      }
      if (typeof TC.store.save === 'function') TC.store.save();
    }
    if (snap.truck) {
      state.truckState = Object.assign({}, state.truckState, snap.truck, {
        driverId: null,
        driverName: '',
      });
      const sc = getScene();
      if (sc && typeof sc.applySharedTruckSnapshot === 'function') {
        sc.applySharedTruckSnapshot(state.truckState);
        if (typeof sc.refreshTruckLook === 'function') sc.refreshTruckLook();
      }
    }
    if (state.mode === 'hosting') {
      broadcast({
        type: 'room-sync',
        roomName: state.roomName,
        roomCompany: state.roomCompany,
        sharedTruck: state.sharedTruck,
        sharedMissions: state.sharedMissions,
        storeData: TC && TC.store && TC.store.data ? TC.store.data : null,
        truck: state.truckState,
      });
    }
    updateHudBadge();
  }

  function saveRoomProgress() {
    if (state.mode !== 'hosting') {
      return { ok: false, msg: 'Apenas o host pode salvar o progresso da sala.' };
    }
    const snap = buildRoomSnapshot();
    const list = readRoomSaves().filter((item) => item.roomId !== snap.roomId);
    list.unshift(snap);
    writeRoomSaves(list);
    state.statusMsg = 'Progresso da sala salvo (' + new Date(snap.savedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ').';
    renderModal();
    return { ok: true, msg: state.statusMsg };
  }

  function loadRoomProgressById(roomId) {
    const found = readRoomSaves().find((item) => item.roomId === roomId);
    if (!found) {
      state.statusMsg = 'Save da sala não encontrado.';
      renderModal();
      return;
    }
    state.pendingLoadRoomId = found.roomId;
    if (state.mode === 'hosting') {
      state.roomId = found.roomId;
      applyRoomSnapshot(found);
      state.statusMsg = 'Progresso da sala "' + found.roomName + '" carregado!';
    } else {
      state.roomId = found.roomId;
      applyRoomSnapshot(found);
      state.statusMsg = 'Progresso selecionado. Clique em "Criar Sala" para abrir com este save.';
    }
    renderModal();
  }

  function deleteRoomSave(roomId) {
    const filtered = readRoomSaves().filter((item) => item.roomId !== roomId);
    writeRoomSaves(filtered);
    if (state.pendingLoadRoomId === roomId) state.pendingLoadRoomId = '';
    renderModal();
  }

  function getLocalStatePayload() {
    const sc = getScene();
    if (!sc || !sc.p) {
      return {
        id: state.localId,
        name: getLocalPlayerName(),
        color: getLocalColor(),
        seg: 'city',
        indoor: true,
        driving: false,
        x: 400,
        y: 260,
        rotation: -Math.PI / 2,
      };
    }
    const segId = sc.seg ? sc.seg.id : 'city';
    const isDriving = sc.state === 'driving';
    const x = isDriving && sc.truck ? sc.truck.cx : sc.p.x;
    const y = isDriving && sc.truck ? sc.truck.cy : sc.p.y;
    const rotation = isDriving && sc.truck ? sc.truck.heading : sc.p.rotation;
    return {
      id: state.localId,
      name: getLocalPlayerName(),
      color: getLocalColor(),
      seg: segId,
      indoor: !!sc.indoor,
      driving: isDriving,
      x,
      y,
      rotation,
    };
  }

  function getPlayers() {
    const list = [getLocalStatePayload()];
    state.remotePlayers.forEach((rp) => {
      if (rp && rp.data) list.push(rp.data);
    });
    return list;
  }

  function broadcast(msg, excludeId) {
    state.clients.forEach((client, id) => {
      if (id === excludeId) return;
      if (client.conn && client.conn.open) {
        try { client.conn.send(msg); } catch (_) {}
      }
    });
  }

  function sendToHost(msg) {
    if (state.hostConn && state.hostConn.open) {
      try { state.hostConn.send(msg); } catch (_) {}
    }
  }

  function updateHudBadge() {
    const badge = $('#b-mp-status');
    const val = $('#mp-status-val');
    const lbl = $('#mp-conn-label');
    if (!badge || !val) return;

    if (state.mode === 'hosting') {
      const count = state.clients.size + 1;
      badge.style.display = '';
      val.textContent = 'Host · ' + count + (count === 1 ? ' jogador' : ' jogadores');
      if (lbl) lbl.textContent = 'Host · Sala ' + state.roomId;
    } else if (state.mode === 'connected') {
      const count = state.remotePlayers.size + 1;
      badge.style.display = '';
      val.textContent = 'Conectado · ' + count + (count === 1 ? ' jogador' : ' jogadores');
      if (lbl) lbl.textContent = 'Conectado · ' + (state.roomName || state.roomId);
    } else if (state.mode === 'joining') {
      badge.style.display = '';
      val.textContent = 'Conectando...';
      if (lbl) lbl.textContent = 'Conectando...';
    } else {
      badge.style.display = 'none';
      if (lbl) lbl.textContent = 'Offline';
    }
  }

  function destroyRemotePlayer(id) {
    const rp = state.remotePlayers.get(id);
    if (!rp) return;
    if (rp.sprite) {
      try { rp.sprite.destroy(); } catch (_) {}
    }
    if (rp.label) {
      try { rp.label.destroy(); } catch (_) {}
    }
    state.remotePlayers.delete(id);
  }

  function clearRemotePlayers() {
    Array.from(state.remotePlayers.keys()).forEach(destroyRemotePlayer);
  }

  function ensureRemoteVisual(sc, id, pData) {
    let rp = state.remotePlayers.get(id);
    if (!rp) {
      const body = sc.add.circle(0, 0, 11, Phaser.Display.Color.HexStringToColor(pData.color || '#2d7ff9').color)
        .setStrokeStyle(2, 0xffffff);
      const nose = sc.add.rectangle(9, 0, 8, 4, 0xffffff);
      const container = sc.add.container(pData.x || 0, pData.y || 0, [body, nose]).setDepth(19);
      container.setSize(28, 28);
      container.setInteractive({ useHandCursor: true });
      container.setData('remotePlayer', id);
      container.on('pointerdown', (pointer) => {
        if (pointer.event) pointer.event.stopPropagation();
        if (TC && TC.ui && typeof TC.ui.flash === 'function') {
          TC.ui.flash((pData.name || 'Jogador') + (pData.driving ? ' (dirigindo)' : pData.indoor ? ' (no escritório)' : ''), 2000);
        }
      });

      const label = sc.add.text(pData.x || 0, (pData.y || 0) - 20, pData.name || 'Jogador', {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
        backgroundColor: 'rgba(15,23,42,0.78)',
        padding: { x: 6, y: 2 },
      }).setOrigin(0.5).setDepth(21);

      rp = { sprite: container, body, label, data: pData, lastUpdate: Date.now() };
      state.remotePlayers.set(id, rp);
    } else {
      rp.data = Object.assign({}, rp.data, pData);
      rp.lastUpdate = Date.now();
      if (rp.body && pData.color) {
        rp.body.setFillStyle(Phaser.Display.Color.HexStringToColor(pData.color).color);
      }
      if (rp.label && pData.name && rp.label.text !== pData.name) {
        rp.label.setText(pData.name);
      }
    }
    return rp;
  }

  function upsertRemotePlayer(pData) {
    if (!pData || !pData.id || pData.id === state.localId) return;
    const sc = getScene();
    if (!sc || !sc.add) {
      state.remotePlayers.set(pData.id, {
        sprite: null,
        label: null,
        data: pData,
        lastUpdate: Date.now(),
      });
      return;
    }
    ensureRemoteVisual(sc, pData.id, pData);
  }

  function updateRemotePlayers() {
    const sc = getScene();
    if (!sc || !sc.seg) return;
    if (!state.boundSceneEvents && sc.events && window.Phaser) {
      sc.events.on(Phaser.Scenes.Events.POST_UPDATE, updateRemotePlayers);
      state.boundSceneEvents = true;
    }
    const localSeg = sc.seg.id;
    const localIndoor = !!sc.indoor;

    state.remotePlayers.forEach((rp) => {
      const p = rp.data;
      if (!p) return;
      if (!rp.sprite && sc.add) {
        ensureRemoteVisual(sc, p.id, p);
      }
      const sameSpace = (!!p.indoor === localIndoor) && (localIndoor || p.seg === localSeg);
      const showFoot = sameSpace && !p.driving;
      if (rp.sprite) {
        rp.sprite.setVisible(showFoot);
        if (showFoot) {
          rp.sprite.setPosition(p.x, p.y);
          rp.sprite.setRotation(p.rotation || 0);
        }
      }
      if (rp.label) {
        rp.label.setVisible(showFoot);
        if (showFoot) {
          rp.label.setPosition(p.x, p.y - 22);
        }
      }
    });
  }

  function handleIncomingMessage(fromPeerId, msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'player-state' && msg.player) {
      const p = Object.assign({}, msg.player);
      if (state.mode === 'hosting') {
        const client = state.clients.get(fromPeerId);
        if (client) {
          client.lastSeen = Date.now();
          if (!p.id) p.id = fromPeerId;
          client.player = p;
        }
        upsertRemotePlayer(p);
        broadcast({ type: 'player-state', player: p }, fromPeerId);
      } else {
        upsertRemotePlayer(p);
      }
      return;
    }

    if (msg.type === 'room-sync') {
      if (msg.roomName) state.roomName = msg.roomName;
      if (msg.roomCompany) state.roomCompany = msg.roomCompany;
      if (typeof msg.sharedTruck === 'boolean') state.sharedTruck = msg.sharedTruck;
      if (typeof msg.sharedMissions === 'boolean') state.sharedMissions = msg.sharedMissions;

      if (Array.isArray(msg.players)) {
        const activeIds = new Set(msg.players.map((x) => x.id));
        Array.from(state.remotePlayers.keys()).forEach((existingId) => {
          if (!activeIds.has(existingId) && existingId !== state.localId) {
            destroyRemotePlayer(existingId);
          }
        });
        msg.players.forEach((p) => {
          if (p && p.id && p.id !== state.localId) upsertRemotePlayer(p);
        });
      }

      if (msg.truck) {
        state.truckState = Object.assign({}, state.truckState, msg.truck);
        const sc = getScene();
        if (sc && typeof sc.applySharedTruckSnapshot === 'function') {
          sc.applySharedTruckSnapshot(state.truckState);
        }
      }

      if (state.sharedMissions && msg.storeData && TC && TC.store) {
        TC.store.data = Object.assign({}, TC.store.data, {
          mission: msg.storeData.mission || null,
          money: typeof msg.storeData.money === 'number' ? msg.storeData.money : TC.store.data.money,
          deliveries: typeof msg.storeData.deliveries === 'number' ? msg.storeData.deliveries : TC.store.data.deliveries,
          earned: typeof msg.storeData.earned === 'number' ? msg.storeData.earned : TC.store.data.earned,
          history: Array.isArray(msg.storeData.history) ? msg.storeData.history : TC.store.data.history,
        });
        if (typeof TC.store.save === 'function') TC.store.save();
      }
      updateHudBadge();
      if (state.open) renderModal();
      return;
    }

    if (msg.type === 'truck-claim') {
      if (!state.sharedTruck) return;
      const actorId = msg.actorId || fromPeerId;
      const actorName = msg.actorName || 'Jogador';
      if (state.mode === 'hosting') {
        if (!state.truckState.driverId || state.truckState.driverId === actorId) {
          state.truckState.driverId = actorId;
          state.truckState.driverName = actorName;
          broadcast({ type: 'truck-state', truck: state.truckState });
        }
      }
      return;
    }

    if (msg.type === 'truck-release') {
      if (!state.sharedTruck) return;
      const actorId = msg.actorId || fromPeerId;
      if (state.mode === 'hosting') {
        if (!state.truckState.driverId || state.truckState.driverId === actorId) {
          state.truckState = Object.assign({}, state.truckState, msg.truck || {}, {
            driverId: null,
            driverName: '',
            speed: 0,
          });
          broadcast({ type: 'truck-state', truck: state.truckState });
        }
      }
      return;
    }

    if (msg.type === 'truck-state' && msg.truck) {
      if (!state.sharedTruck) return;
      state.truckState = Object.assign({}, state.truckState, msg.truck);
      const sc = getScene();
      if (sc && typeof sc.applySharedTruckSnapshot === 'function') {
        sc.applySharedTruckSnapshot(state.truckState);
      }
      if (state.mode === 'hosting') {
        broadcast({ type: 'truck-state', truck: state.truckState }, fromPeerId);
      }
      return;
    }

    if (msg.type === 'mission-sync') {
      if (!state.sharedMissions || !TC || !TC.store) return;
      TC.store.data.mission = msg.mission || null;
      if (typeof msg.money === 'number') TC.store.data.money = msg.money;
      if (typeof msg.deliveries === 'number') TC.store.data.deliveries = msg.deliveries;
      if (typeof msg.earned === 'number') TC.store.data.earned = msg.earned;
      if (Array.isArray(msg.history)) TC.store.data.history = msg.history;
      if (typeof TC.store.save === 'function') TC.store.save();
      if (state.mode === 'hosting') {
        broadcast(msg, fromPeerId);
      }
    }
  }

  function sendFullSyncToClient(conn) {
    const players = getPlayers();
    const sc = getScene();
    const truck = sc && sc.truck ? Object.assign({}, state.truckState, {
      seg: sc.truck.seg || state.truckState.seg || 'city',
      cx: sc.truck.cx,
      cy: sc.truck.cy,
      rx: sc.truck.rx,
      ry: sc.truck.ry,
      heading: sc.truck.heading,
      speed: sc.truck.speed,
      steer: sc.truck.steer,
      brakeLights: !!sc.truck.brakeLights,
    }) : state.truckState;

    try {
      conn.send({
        type: 'room-sync',
        roomName: state.roomName,
        roomCompany: state.roomCompany || getLocalCompanyName(),
        sharedTruck: state.sharedTruck,
        sharedMissions: state.sharedMissions,
        players,
        truck,
        storeData: TC && TC.store && TC.store.data ? {
          mission: TC.store.data.mission,
          money: TC.store.data.money,
          deliveries: TC.store.data.deliveries,
          earned: TC.store.data.earned,
          history: TC.store.data.history,
        } : null,
      });
    } catch (_) {}
  }

  function setupPeerEvents(peer) {
    peer.on('connection', (conn) => {
      if (state.mode !== 'hosting') {
        try { conn.close(); } catch (_) {}
        return;
      }
      const slot = state.clients.size + 1;
      state.clients.set(conn.peer, { conn, player: null, lastSeen: Date.now(), slot });

      conn.on('open', () => {
        sendFullSyncToClient(conn);
        updateHudBadge();
        if (state.open) renderModal();
      });

      conn.on('data', (data) => {
        handleIncomingMessage(conn.peer, data);
      });

      conn.on('close', () => {
        const entry = state.clients.get(conn.peer);
        const departedId = (entry && entry.player && entry.player.id) || conn.peer;
        state.clients.delete(conn.peer);
        destroyRemotePlayer(departedId);
        if (state.truckState.driverId === departedId) {
          state.truckState.driverId = null;
          state.truckState.driverName = '';
          broadcast({ type: 'truck-state', truck: state.truckState });
        }
        broadcast({
          type: 'room-sync',
          roomName: state.roomName,
          roomCompany: state.roomCompany || getLocalCompanyName(),
          sharedTruck: state.sharedTruck,
          sharedMissions: state.sharedMissions,
          players: getPlayers(),
          truck: state.truckState,
        });
        updateHudBadge();
        if (state.open) renderModal();
      });

      conn.on('error', () => {
        state.clients.delete(conn.peer);
        updateHudBadge();
      });
    });

    peer.on('disconnected', () => {
      if (state.mode === 'hosting' || state.mode === 'connected') {
        state.statusMsg = 'Conexão de sinalização interrompida.';
        if (state.open) renderModal();
      }
    });

    peer.on('error', (err) => {
      const msg = (err && (err.message || err.type)) || 'Erro na conexão P2P.';
      state.statusMsg = 'Erro P2P: ' + msg;
      if (state.mode === 'joining') {
        state.mode = 'idle';
      }
      updateHudBadge();
      if (state.open) renderModal();
    });
  }

  function disconnect() {
    clearRemotePlayers();
    state.clients.forEach((entry) => {
      try { entry.conn.close(); } catch (_) {}
    });
    state.clients.clear();
    if (state.hostConn) {
      try { state.hostConn.close(); } catch (_) {}
      state.hostConn = null;
    }
    if (state.peer) {
      try { state.peer.destroy(); } catch (_) {}
      state.peer = null;
    }
    state.mode = 'idle';
    state.spawnIndex = 0;
    state.truckState.driverId = null;
    state.truckState.driverName = '';
    updateHudBadge();
  }

  function hostRoom(customRoomId, customRoomName) {
    if (typeof window.Peer !== 'function') {
      state.statusMsg = 'PeerJS não carregado. Verifique sua conexão com a internet.';
      renderModal();
      return;
    }
    disconnect();

    const cleanCode = (customRoomId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') ||
      ('TC-' + Math.random().toString(36).slice(2, 6).toUpperCase());
    const cleanName = (customRoomName || '').trim() || ('Sala ' + cleanCode);

    state.roomId = cleanCode;
    state.roomName = cleanName;
    state.roomCompany = getLocalCompanyName();
    state.spawnIndex = 0;
    state.mode = 'hosting';
    state.statusMsg = 'Iniciando sala ' + cleanCode + '...';

    try { localStorage.setItem(ROOM_ID_KEY, cleanCode); } catch (_) {}
    try { localStorage.setItem(ROOM_NAME_KEY, cleanName); } catch (_) {}

    const peer = new window.Peer('tc-room-' + cleanCode);
    state.peer = peer;
    setupPeerEvents(peer);

    peer.on('open', () => {
      state.statusMsg = 'Sala ' + cleanCode + ' aberta! Compartilhe o código com outros jogadores.';
      updateHudBadge();
      if (state.open) renderModal();
    });

    updateHudBadge();
    renderModal();
  }

  function joinRoom(targetRoomId) {
    if (typeof window.Peer !== 'function') {
      state.statusMsg = 'PeerJS não carregado. Verifique sua conexão com a internet.';
      renderModal();
      return;
    }
    const cleanCode = (targetRoomId || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode) {
      state.statusMsg = 'Informe o código da sala para entrar.';
      renderModal();
      return;
    }

    disconnect();
    state.roomId = cleanCode;
    state.mode = 'joining';
    state.statusMsg = 'Conectando à sala ' + cleanCode + '...';
    try { localStorage.setItem(ROOM_ID_KEY, cleanCode); } catch (_) {}

    const peer = new window.Peer();
    state.peer = peer;
    setupPeerEvents(peer);

    peer.on('open', () => {
      const conn = peer.connect('tc-room-' + cleanCode, { reliable: true });
      state.hostConn = conn;

      conn.on('open', () => {
        state.mode = 'connected';
        state.spawnIndex = 1;
        state.statusMsg = 'Conectado à sala ' + cleanCode + '!';
        try {
          conn.send({
            type: 'player-state',
            player: getLocalStatePayload(),
          });
        } catch (_) {}
        updateHudBadge();
        if (state.open) renderModal();
      });

      conn.on('data', (data) => {
        handleIncomingMessage(conn.peer, data);
      });

      conn.on('close', () => {
        clearRemotePlayers();
        state.mode = 'idle';
        state.hostConn = null;
        state.statusMsg = 'Desconectado da sala.';
        updateHudBadge();
        if (state.open) renderModal();
      });

      conn.on('error', (err) => {
        state.mode = 'idle';
        state.statusMsg = 'Falha ao conectar: ' + ((err && err.message) || 'sala indisponível');
        updateHudBadge();
        if (state.open) renderModal();
      });
    });

    updateHudBadge();
    renderModal();
  }

  function setSharedTruckMode(enabled) {
    state.sharedTruck = !!enabled;
    if (!state.sharedTruck) {
      state.truckState.driverId = null;
      state.truckState.driverName = '';
    }
    if (state.mode === 'hosting') {
      broadcast({
        type: 'room-sync',
        roomName: state.roomName,
        roomCompany: state.roomCompany || getLocalCompanyName(),
        sharedTruck: state.sharedTruck,
        sharedMissions: state.sharedMissions,
        truck: state.truckState,
      });
    }
    const sc = getScene();
    if (sc && typeof sc.refreshTruckLook === 'function') sc.refreshTruckLook();
    renderModal();
  }

  function setSharedMissionsMode(enabled) {
    state.sharedMissions = !!enabled;
    if (state.mode === 'hosting') {
      broadcast({
        type: 'room-sync',
        roomName: state.roomName,
        roomCompany: state.roomCompany || getLocalCompanyName(),
        sharedTruck: state.sharedTruck,
        sharedMissions: state.sharedMissions,
        storeData: TC && TC.store && TC.store.data ? {
          mission: TC.store.data.mission,
          money: TC.store.data.money,
          deliveries: TC.store.data.deliveries,
          earned: TC.store.data.earned,
          history: TC.store.data.history,
        } : null,
      });
    }
    renderModal();
  }

  function isActive() {
    return state.mode === 'hosting' || state.mode === 'connected';
  }

  function isHost() {
    return state.mode === 'hosting';
  }

  function isSharedTruckMode() {
    return isActive() && state.sharedTruck;
  }

  function isSharedMissions() {
    return isActive() && state.sharedMissions;
  }

  function getRoomCompany() {
    if (!isActive()) return '';
    return state.roomCompany || getLocalCompanyName();
  }

  function getSpawnIndex() {
    return state.spawnIndex || 0;
  }

  function getLocalId() {
    return state.localId;
  }

  function hasPersonalTruck() {
    if (!isActive()) return true;
    if (state.sharedTruck) return true;
    const d = TC && TC.store && TC.store.data;
    return !!(d && d.playerTruck);
  }

  function canDriveTruck() {
    if (!isActive() || !state.sharedTruck) return true;
    return !state.truckState.driverId || state.truckState.driverId === state.localId;
  }

  function getDriverName() {
    return state.truckState.driverName || 'outro jogador';
  }

  function getTruckState() {
    return state.truckState;
  }

  function claimTruck() {
    if (!isActive() || !state.sharedTruck) return true;
    if (state.truckState.driverId && state.truckState.driverId !== state.localId) {
      return false;
    }
    state.truckState.driverId = state.localId;
    state.truckState.driverName = getLocalPlayerName();
    const payload = {
      type: 'truck-claim',
      actorId: state.localId,
      actorName: state.truckState.driverName,
      truck: state.truckState,
    };
    if (state.mode === 'hosting') broadcast(payload);
    else sendToHost(payload);
    return true;
  }

  function releaseTruck(truckPatch) {
    if (!isActive() || !state.sharedTruck) return;
    if (state.truckState.driverId === state.localId) {
      state.truckState = Object.assign({}, state.truckState, truckPatch || {}, {
        driverId: null,
        driverName: '',
        speed: 0,
      });
      const payload = {
        type: 'truck-release',
        actorId: state.localId,
        truck: state.truckState,
      };
      if (state.mode === 'hosting') broadcast(payload);
      else sendToHost(payload);
    }
  }

  function pushTruckState(truckPatch) {
    if (!isActive() || !state.sharedTruck) return;
    state.truckState = Object.assign({}, state.truckState, truckPatch || {}, {
      driverId: state.localId,
      driverName: getLocalPlayerName(),
    });
    const payload = {
      type: 'truck-state',
      actorId: state.localId,
      truck: state.truckState,
    };
    if (state.mode === 'hosting') broadcast(payload);
    else sendToHost(payload);
  }

  function syncMission() {
    if (!isActive() || !state.sharedMissions || !TC || !TC.store || !TC.store.data) return;
    const payload = {
      type: 'mission-sync',
      mission: TC.store.data.mission || null,
      money: TC.store.data.money,
      deliveries: TC.store.data.deliveries,
      earned: TC.store.data.earned,
      history: TC.store.data.history,
    };
    if (state.mode === 'hosting') broadcast(payload);
    else sendToHost(payload);
  }

  function isColorOccupied(color) {
    if (!color || !isActive()) return false;
    let occupied = false;
    state.remotePlayers.forEach((rp) => {
      if (rp.data && rp.data.color && rp.data.color.toLowerCase() === String(color).toLowerCase()) {
        occupied = true;
      }
    });
    return occupied;
  }

  function getSavedRoomCode() {
    try {
      return localStorage.getItem(ROOM_ID_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function getSavedRoomName() {
    try {
      return localStorage.getItem(ROOM_NAME_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function renderModal() {
    const body = $('#mp-body');
    if (!body) return;

    const savedRooms = readRoomSaves();
    const defaultCode = state.roomId || getSavedRoomCode() || ('TC-' + Math.random().toString(36).slice(2, 6).toUpperCase());
    const defaultName = state.roomName || getSavedRoomName() || 'Sala Trucker City';
    const playersList = getPlayers();

    const savedRoomsHtml = savedRooms.length
      ? savedRooms.map((item) => {
        const dt = new Date(item.savedAt || Date.now()).toLocaleString('pt-BR');
        const moneyFmt = TC && TC.store && TC.store.fmt ? TC.store.fmt(item.storeData && item.storeData.money || 0) : '$ 0';
        const deliv = (item.storeData && item.storeData.deliveries) || 0;
        const activeTag = state.pendingLoadRoomId === item.roomId ? ' <span class="mp-tag">Selecionado</span>' : '';
        return (
          '<div class="mp-save-row">' +
            '<div>' +
              '<b>' + esc(item.roomName || item.roomId) + '</b>' + activeTag +
              '<div class="mp-muted">Código: ' + esc(item.roomId) + ' · ' + esc(item.roomCompany || '') + ' · ' + deliv + ' entregas · ' + moneyFmt + ' · ' + esc(dt) + '</div>' +
            '</div>' +
            '<div class="mp-row">' +
              '<button class="btn sm primary" data-mp-act="load-save" data-room-id="' + esc(item.roomId) + '">Carregar</button>' +
              '<button class="btn sm danger" data-mp-act="del-save" data-room-id="' + esc(item.roomId) + '">Excluir</button>' +
            '</div>' +
          '</div>'
        );
      }).join('')
      : '<div class="mp-muted">Nenhum progresso de sala salvo ainda.</div>';

    body.innerHTML =
      '<div class="mp-grid">' +
        '<div class="mp-card">' +
          '<h3>Criar ou Entrar em Sala P2P</h3>' +
          (state.statusMsg ? '<div class="mp-status">' + esc(state.statusMsg) + '</div>' : '') +
          '<label class="mp-lbl">Nome da sala</label>' +
          '<input id="mp-room-name" class="mp-input" type="text" maxlength="32" value="' + esc(defaultName) + '" />' +
          '<label class="mp-lbl">Código da sala</label>' +
          '<input id="mp-room-code" class="mp-input" type="text" maxlength="16" value="' + esc(defaultCode) + '" />' +
          '<div class="mp-row" style="margin-top:12px">' +
            '<button class="btn primary" data-mp-act="host">Criar Sala (Host)</button>' +
            '<button class="btn success" data-mp-act="join">Entrar na Sala</button>' +
            (isActive() || state.mode === 'joining'
              ? '<button class="btn danger" data-mp-act="leave">Sair da Sala</button>'
              : '') +
          '</div>' +
          '<hr class="mp-sep" />' +
          '<h4>Modos Compartilhados</h4>' +
          '<label class="mp-check"><input type="checkbox" id="mp-shared-truck"' + (state.sharedTruck ? ' checked' : '') + ' /> Caminhão compartilhado (todos usam o mesmo caminhão, 1 motorista por vez)</label>' +
          '<label class="mp-check"><input type="checkbox" id="mp-shared-missions"' + (state.sharedMissions ? ' checked' : '') + ' /> Contratos e missões compartilhados</label>' +
        '</div>' +
        '<div class="mp-card">' +
          '<h3>Jogadores na Sala (' + playersList.length + ')</h3>' +
          '<div class="mp-players">' +
            playersList.map((p) =>
              '<div class="mp-player-row">' +
                '<span class="mp-swatch" style="background:' + esc(p.color || '#2d7ff9') + '"></span>' +
                '<div><b>' + esc(p.name || 'Jogador') + '</b><div class="mp-muted">' +
                  (p.driving ? 'Dirigindo caminhão' : p.indoor ? 'No escritório' : 'A pé') +
                  ' · ' + esc((p.seg || 'city').toUpperCase()) +
                '</div></div>' +
              '</div>'
            ).join('') +
          '</div>' +
          '<hr class="mp-sep" />' +
          '<div class="mp-row-between"><h4>Saves de Sala (Host)</h4>' +
            (state.mode === 'hosting'
              ? '<button class="btn sm primary" data-mp-act="save-now">Salvar progresso agora</button>'
              : '') +
          '</div>' +
          '<div class="mp-saves">' + savedRoomsHtml + '</div>' +
        '</div>' +
      '</div>';
  }

  function open() {
    state.open = true;
    renderModal();
  }

  function close() {
    state.open = false;
  }

  function sendLocalState() {
    if (!isActive()) return;
    const payload = {
      type: 'player-state',
      player: getLocalStatePayload(),
    };
    if (state.mode === 'hosting') {
      broadcast(payload);
    } else if (state.mode === 'connected') {
      sendToHost(payload);
    }
    updateRemotePlayers();
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mp-act]');
    if (!btn) return;
    const act = btn.dataset.mpAct;
    const codeInput = $('#mp-room-code');
    const nameInput = $('#mp-room-name');
    if (act === 'host') {
      hostRoom(codeInput ? codeInput.value : '', nameInput ? nameInput.value : '');
    } else if (act === 'join') {
      joinRoom(codeInput ? codeInput.value : '');
    } else if (act === 'leave') {
      disconnect();
      state.statusMsg = 'Você saiu da sala.';
      renderModal();
    } else if (act === 'save-now') {
      saveRoomProgress();
    } else if (act === 'load-save') {
      loadRoomProgressById(btn.dataset.roomId);
    } else if (act === 'del-save') {
      deleteRoomSave(btn.dataset.roomId);
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'mp-shared-truck') {
      setSharedTruckMode(!!e.target.checked);
    } else if (e.target && e.target.id === 'mp-shared-missions') {
      setSharedMissionsMode(!!e.target.checked);
    }
  });

  window.TC = window.TC || {};
  window.TC.multiplayer = {
    open,
    close,
    hostRoom,
    joinRoom,
    disconnect,
    isActive,
    isHost,
    isSharedTruckMode,
    isSharedMissions,
    getRoomCompany,
    getSpawnIndex,
    getLocalId,
    getPlayers,
    hasPersonalTruck,
    canDriveTruck,
    getDriverName,
    getTruckState,
    claimTruck,
    releaseTruck,
    pushTruckState,
    syncMission,
    isColorOccupied,
    saveRoomProgress,
    loadRoomProgressById,
  };

  setInterval(sendLocalState, 60);
})();
