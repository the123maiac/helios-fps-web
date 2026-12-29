// Helios FPS — Zero-dependency WebSocket Multiplayer Client.
// Supports room codes, Ready Up lobby, 20 Hz input throttling, 100 ms remote
// snapshot interpolation, 3D tactical pings, chat/emotes, rematch, leaderboard,
// and clean offline Ranked fallback when no WS server is reachable.

const INTERP_DELAY_MS = 100;
const MAX_EXTRAP_MS = 120;
const INPUT_MIN_INTERVAL_MS = 48; // ~20 Hz
const CONNECT_TIMEOUT_MS = 2800;

function nowMs() {
  return typeof performance !== 'undefined' && performance.now
    ? performance.now()
    : Date.now();
}

function wrapAngleDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function normalizePos(p) {
  if (Array.isArray(p)) return [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0];
  if (p && typeof p === 'object') return [Number(p.x) || 0, Number(p.y) || 0, Number(p.z) || 0];
  return [0, 0, 0];
}

export class NetClient {
  constructor(opts = {}) {
    this._WebSocketCtor = opts.WebSocketCtor || (typeof WebSocket !== 'undefined' ? WebSocket : null);
    this._ws = null;
    this._connected = false;
    this._connecting = false;
    this._playerId = null;
    this._room = null;
    this._pingMs = 0;
    this._serverOffsetMs = 0;
    this._pingTimer = null;
    this._connectTimer = null;
    this._lastInputSentMs = 0;
    this._lastInputSig = '';
    this._remoteBuffers = new Map(); // id -> Array<{ t, pos, yaw, pitch, meta }>
    this._remoteOut = [];
    this._url = null;

    // Public callbacks
    this.onStatus = null;
    this.onRoomUpdate = null;
    this.onMatchStart = null;
    this.onSnapshot = null;
    this.onHit = null;
    this.onKill = null;
    this.onPing = null;
    this.onChat = null;
    this.onMatchEnd = null;
    this.onLeaderboard = null;
    this.onError = null;
  }

  _defaultUrl() {
    if (typeof location === 'undefined') return '';
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return '';
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}/ws`;
  }

  connect(url) {
    const target = (url && String(url).trim()) || this._defaultUrl();
    if (!target || !this._WebSocketCtor) {
      this._emitStatus(false, true, 'Offline Ranked mode (no WebSocket endpoint)');
      return false;
    }

    this.disconnect(true);
    this._url = target;
    this._connecting = true;
    this._emitStatus(false, false, 'Connecting...');

    let ws;
    try {
      ws = new this._WebSocketCtor(target);
    } catch (err) {
      this._connecting = false;
      this._emitStatus(false, true, err?.message || 'WebSocket unavailable');
      return false;
    }
    this._ws = ws;

    this._connectTimer = setTimeout(() => {
      if (this._connecting && !this._connected) {
        this._cleanupSocket();
        this._emitStatus(false, true, 'Server unreachable — Offline Ranked ready');
      }
    }, CONNECT_TIMEOUT_MS);

    ws.addEventListener('open', () => {
      if (this._ws !== ws) return;
      clearTimeout(this._connectTimer);
      this._connectTimer = null;
      this._connecting = false;
      this._connected = true;
      this._startPingLoop();
      this._emitStatus(true, false, 'Connected');
    });

    ws.addEventListener('message', (ev) => {
      if (this._ws !== ws) return;
      let msg;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
      } catch {
        return;
      }
      if (msg && typeof msg === 'object') {
        this._handleMessage(msg);
      }
    });

    ws.addEventListener('error', () => {
      if (this._ws !== ws) return;
      if (!this._connected) {
        this._cleanupSocket();
        this._emitStatus(false, true, 'Server offline — Offline Ranked ready');
      }
    });

    ws.addEventListener('close', () => {
      if (this._ws !== ws) return;
      const wasConnected = this._connected;
      this._cleanupSocket();
      this._room = null;
      this._remoteBuffers.clear();
      this._emitStatus(false, true, wasConnected ? 'Disconnected from server' : 'Offline Ranked ready');
    });

    return true;
  }

  _startPingLoop() {
    clearInterval(this._pingTimer);
    const sendPing = () => {
      if (this._connected) this._send({ type: 'ping_rtt', t: Date.now() });
    };
    sendPing();
    this._pingTimer = setInterval(sendPing, 2500);
  }

  _cleanupSocket() {
    clearTimeout(this._connectTimer);
    clearInterval(this._pingTimer);
    this._connectTimer = null;
    this._pingTimer = null;
    this._connecting = false;
    this._connected = false;
    if (this._ws) {
      try { this._ws.close(); } catch { /* ignore */ }
      this._ws = null;
    }
  }

  disconnect(silent = false) {
    this._cleanupSocket();
    this._room = null;
    this._playerId = null;
    this._remoteBuffers.clear();
    if (!silent) this._emitStatus(false, true, 'Disconnected');
  }

  isConnected() { return this._connected; }
  getPingMs() { return this._pingMs; }
  getPlayerId() { return this._playerId; }
  getRoom() { return this._room; }
  getServerTimeOffsetMs() { return this._serverOffsetMs; }

  _emitStatus(connected, offline, reason) {
    if (typeof this.onStatus === 'function') {
      this.onStatus({ connected, offline, reason, pingMs: this._pingMs, url: this._url });
    }
  }

  _send(payload) {
    if (!this._connected || !this._ws || this._ws.readyState !== 1) return false;
    try {
      this._ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  _handleMessage(msg) {
    switch (msg.type) {
      case 'welcome':
        this._playerId = msg.playerId ?? msg.id ?? this._playerId;
        if (Number.isFinite(msg.serverNow ?? msg.serverTime)) {
          this._serverOffsetMs = (msg.serverNow ?? msg.serverTime) - Date.now();
        }
        break;
      case 'pong_rtt':
      case 'pong': {
        const sent = Number(msg.t);
        if (Number.isFinite(sent)) {
          const rtt = Math.max(0, Date.now() - sent);
          this._pingMs = this._pingMs === 0 ? Math.round(rtt) : Math.round(this._pingMs * 0.65 + rtt * 0.35);
          const sNow = msg.serverNow ?? msg.serverTime;
          if (Number.isFinite(sNow)) {
            this._serverOffsetMs = sNow - (sent + rtt * 0.5);
          }
        }
        break;
      }
      case 'room_update':
        this._room = msg.room || null;
        if (this.onRoomUpdate) this.onRoomUpdate(this._room);
        break;
      case 'match_start':
        if (msg.room) this._room = msg.room;
        this._remoteBuffers.clear();
        if (this.onMatchStart) this.onMatchStart(msg);
        break;
      case 'snapshot':
        this._ingestSnapshot(msg);
        if (this.onSnapshot) this.onSnapshot(msg);
        break;
      case 'hit': {
        const victimId = msg.victimId ?? msg.targetId;
        const attackerId = msg.attackerId ?? msg.killerId;
        if (this.onHit) this.onHit({ ...msg, victimId, targetId: victimId, attackerId });
        break;
      }
      case 'kill': {
        const attackerId = msg.attackerId ?? msg.killerId;
        const attackerName = msg.attackerName ?? msg.killerName;
        if (this.onKill) this.onKill({ ...msg, attackerId, killerId: attackerId, attackerName, killerName: attackerName });
        break;
      }
      case 'ping_marker':
      case 'map_ping':
        if (this.onPing) this.onPing(msg);
        break;
      case 'ping':
        if (msg.x !== undefined && msg.z !== undefined && this.onPing) {
          this.onPing(msg);
        }
        break;
      case 'chat':
        if (this.onChat) this.onChat(msg);
        break;
      case 'match_end':
        if (msg.room) this._room = msg.room;
        if (this.onMatchEnd) this.onMatchEnd(msg);
        break;
      case 'leaderboard':
        if (this.onLeaderboard) this.onLeaderboard(msg.entries || []);
        break;
      case 'error':
        if (this.onError) this.onError(msg);
        break;
      default:
        break;
    }
  }

  _ingestSnapshot(msg) {
    const players = Array.isArray(msg.players) ? msg.players : [];
    const stamp = nowMs();
    const seen = new Set();
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p || p.id == null || p.id === this._playerId) continue;
      seen.add(p.id);
      let buf = this._remoteBuffers.get(p.id);
      if (!buf) {
        buf = [];
        this._remoteBuffers.set(p.id, buf);
      }
      const pos = normalizePos(p.pos || p);
      buf.push({
        t: stamp,
        x: pos[0],
        y: pos[1],
        z: pos[2],
        yaw: Number(p.yaw) || 0,
        pitch: Number(p.pitch) || 0,
        meta: p,
      });
      if (buf.length > 16) buf.shift();
    }
    for (const id of this._remoteBuffers.keys()) {
      if (!seen.has(id)) this._remoteBuffers.delete(id);
    }
  }

  sampleRemotePlayers(sampleTimeMs = nowMs()) {
    const renderTime = sampleTimeMs - INTERP_DELAY_MS;
    const out = this._remoteOut;
    out.length = 0;

    for (const [id, buf] of this._remoteBuffers.entries()) {
      if (!buf.length) continue;
      let s0 = buf[0];
      let s1 = buf[buf.length - 1];

      if (buf.length === 1 || renderTime <= s0.t) {
        s1 = s0;
      } else if (renderTime >= s1.t) {
        const prev = buf[buf.length - 2];
        const dt = Math.max(1, s1.t - prev.t);
        const extrap = Math.min(MAX_EXTRAP_MS, renderTime - s1.t) / dt;
        const m = s1.meta;
        out.push({
          id,
          name: m.name || 'Player',
          team: m.team ?? 0,
          skin: m.skin || '#2f6fe4',
          visor: m.visor || '#3be8ff',
          rank: m.rank || 'LT5',
          elo: Number(m.elo) || 400,
          x: s1.x + (s1.x - prev.x) * extrap,
          y: s1.y + (s1.y - prev.y) * extrap,
          z: s1.z + (s1.z - prev.z) * extrap,
          yaw: s1.yaw + wrapAngleDelta(prev.yaw, s1.yaw) * Math.min(0.5, extrap),
          pitch: s1.pitch,
          crouch: Boolean(m.crouch),
          sprint: Boolean(m.sprint),
          speed: Math.hypot(s1.x - prev.x, s1.z - prev.z) / (dt * 0.001),
          weapon: m.weapon ?? 0,
          health: m.hp ?? m.health ?? 100,
          hp: m.hp ?? m.health ?? 100,
          shield: m.shield ?? 0,
          aim: Boolean(m.aim),
          alive: m.alive !== false,
          isBot: Boolean(m.isBot),
          kills: Number(m.kills) || 0,
        });
        continue;
      } else {
        for (let i = 0; i < buf.length - 1; i++) {
          if (buf[i].t <= renderTime && renderTime <= buf[i + 1].t) {
            s0 = buf[i];
            s1 = buf[i + 1];
            break;
          }
        }
      }

      const span = Math.max(1, s1.t - s0.t);
      const alpha = s1 === s0 ? 0 : Math.max(0, Math.min(1, (renderTime - s0.t) / span));
      const m = s1.meta;
      out.push({
        id,
        name: m.name || 'Player',
        team: m.team ?? 0,
        skin: m.skin || '#2f6fe4',
        visor: m.visor || '#3be8ff',
        rank: m.rank || 'LT5',
        elo: Number(m.elo) || 400,
        x: s0.x + (s1.x - s0.x) * alpha,
        y: s0.y + (s1.y - s0.y) * alpha,
        z: s0.z + (s1.z - s0.z) * alpha,
        yaw: s0.yaw + wrapAngleDelta(s0.yaw, s1.yaw) * alpha,
        pitch: s0.pitch + (s1.pitch - s0.pitch) * alpha,
        crouch: Boolean(m.crouch),
        sprint: Boolean(m.sprint),
        aim: Boolean(m.aim),
        speed: s1 === s0 ? 0 : Math.hypot(s1.x - s0.x, s1.z - s0.z) / (span * 0.001),
        weapon: m.weapon ?? 0,
        health: m.hp ?? m.health ?? 100,
        hp: m.hp ?? m.health ?? 100,
        shield: m.shield ?? 0,
        alive: m.alive !== false,
        isBot: Boolean(m.isBot),
        kills: Number(m.kills) || 0,
      });
    }
    return out;
  }

  sendHello(profile = {}) {
    return this._send({ type: 'hello', profile });
  }

  createRoom(opts = {}) {
    return this._send({
      type: 'create_room',
      mapId: opts.mapId || 'neon_harbor',
      mode: opts.mode || 'br',
      fillBots: opts.fillBots !== undefined ? Boolean(opts.fillBots) : true,
      maxPlayers: opts.maxPlayers || 12,
      profile: opts.profile || {},
    });
  }

  joinRoom(code, profile = {}) {
    const clean = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (!clean) return false;
    return this._send({ type: 'join_room', code: clean, profile });
  }

  leaveRoom() {
    this._room = null;
    this._remoteBuffers.clear();
    return this._send({ type: 'leave_room' });
  }

  setReady(ready) {
    return this._send({ type: 'set_ready', ready: Boolean(ready) });
  }

  setRoomConfig({ mapId, mode, fillBots } = {}) {
    return this._send({
      type: 'set_config',
      ...(mapId !== undefined ? { mapId } : {}),
      ...(mode !== undefined ? { mode } : {}),
      ...(fillBots !== undefined ? { fillBots: Boolean(fillBots) } : {}),
    });
  }

  startMatch() {
    return this._send({ type: 'start_match' });
  }

  sendInput(state = {}, force = false) {
    const t = nowMs();
    const pos = normalizePos(state.pos || state.position || state);
    const hpVal = Math.max(0, Math.round(Number(state.hp ?? state.health ?? 100)));
    const shieldVal = Math.max(0, Math.round(Number(state.shield ?? 0)));
    const discreteSig = `${state.weapon ?? 0}|${state.crouch ? 1 : 0}|${state.aim ? 1 : 0}|${state.alive === false ? 0 : 1}|${hpVal}|${shieldVal}`;
    if (!force && discreteSig === this._lastInputSig && t - this._lastInputSentMs < INPUT_MIN_INTERVAL_MS) {
      return false;
    }
    this._lastInputSentMs = t;
    this._lastInputSig = discreteSig;
    return this._send({
      type: 'input',
      pos: [
        Math.round(pos[0] * 100) / 100,
        Math.round(pos[1] * 100) / 100,
        Math.round(pos[2] * 100) / 100,
      ],
      yaw: Math.round((Number(state.yaw) || 0) * 1000) / 1000,
      pitch: Math.round((Number(state.pitch) || 0) * 1000) / 1000,
      crouch: Boolean(state.crouch),
      sprint: Boolean(state.sprint),
      aim: Boolean(state.aim),
      weapon: Number(state.weapon) || 0,
      hp: hpVal,
      health: hpVal,
      shield: shieldVal,
      alive: state.alive !== false,
      t: Date.now(),
    });
  }

  sendShoot({ origin, dir, weaponId = 'pulse_rifle', hitPlayerId = null, headshot = false, dmg = 0 } = {}) {
    return this._send({
      type: 'shoot',
      origin: normalizePos(origin),
      dir: normalizePos(dir),
      weaponId,
      hitPlayerId: hitPlayerId ?? null,
      headshot: Boolean(headshot),
      dmg: Math.max(0, Math.round(Number(dmg) || 0)),
    });
  }

  sendPing({ x = 0, y = 0, z = 0, label = '' } = {}) {
    return this._send({
      type: 'ping_marker',
      x: Math.round((Number(x) || 0) * 10) / 10,
      y: Math.round((Number(y) || 0) * 10) / 10,
      z: Math.round((Number(z) || 0) * 10) / 10,
      label: String(label || '').slice(0, 24),
    });
  }

  sendChat({ text = '', emote = '' } = {}) {
    const cleanText = String(text || '').trim().slice(0, 120);
    const cleanEmote = String(emote || '').trim().slice(0, 24);
    if (!cleanText && !cleanEmote) return false;
    return this._send({ type: 'chat', text: cleanText, emote: cleanEmote });
  }

  sendEnvElim(victimId = null) {
    return this._send({
      type: 'player_elim_env',
      ...(victimId !== null ? { victimId } : {}),
    });
  }

  requestRematch() {
    return this._send({ type: 'request_rematch' });
  }

  requestLeaderboard() {
    return this._send({ type: 'get_leaderboard' });
  }
}
