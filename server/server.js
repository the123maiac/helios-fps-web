'use strict';

/**
 * Helios FPS — Zero-dependency HTTP static + RFC 6455 WebSocket authoritative server.
 *
 * Usage:
 *   node server/server.js
 *   PORT=9000 node server/server.js
 *   node server/server.js --port 8080 --host 0.0.0.0
 */

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');

function parseArgs(argv) {
  let port = Number(process.env.PORT || 8080);
  let host = process.env.HOST || '0.0.0.0';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if ((a === '--port' || a === '-p') && argv[i + 1]) {
      port = Number(argv[++i]);
    } else if (a.startsWith('--port=')) {
      port = Number(a.slice(7));
    } else if ((a === '--host' || a === '-H') && argv[i + 1]) {
      host = argv[++i];
    } else if (a.startsWith('--host=')) {
      host = a.slice(7);
    }
  }
  if (!Number.isFinite(port) || port < 0 || port > 65535) port = 8080;
  return { port, host };
}

const { port: LISTEN_PORT, host: LISTEN_HOST } = parseArgs(process.argv.slice(2));
const START_TIME = Date.now();
const TICK_RATE_HZ = 20;
const TICK_MS = Math.round(1000 / TICK_RATE_HZ);
const MAX_FRAME_BYTES = 256 * 1024;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const FFA_KILL_TARGET = 10;
const FFA_DURATION_MS = 180 * 1000;

const VALID_MAPS = new Set(['neon_harbor', 'pinepeak_valley', 'sunspire_dunes']);
const VALID_MODES = new Set(['br', 'duos', 'duel', 'ffa']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

// ---------------------------------------------------------------------------
// MCPVP-style Rank Ladder (exact 12-tier ST6 -> HT1 contract)
// ---------------------------------------------------------------------------
const TIERS = [
  { id: 'ST6', label: 'ST6', name: 'Starter 6',   minElo: 0,    color: '#7f8fa3', glow: 'rgba(127, 143, 163, 0.45)' },
  { id: 'HT6', label: 'HT6', name: 'High Tier 6', minElo: 200,  color: '#9eb0c4', glow: 'rgba(158, 176, 196, 0.48)' },
  { id: 'LT5', label: 'LT5', name: 'Low Tier 5',  minElo: 400,  color: '#67d18c', glow: 'rgba(103, 209, 140, 0.50)' },
  { id: 'HT5', label: 'HT5', name: 'High Tier 5', minElo: 650,  color: '#39e07e', glow: 'rgba(57, 224, 126, 0.55)' },
  { id: 'LT4', label: 'LT4', name: 'Low Tier 4',  minElo: 900,  color: '#47b8ff', glow: 'rgba(71, 184, 255, 0.55)' },
  { id: 'HT4', label: 'HT4', name: 'High Tier 4', minElo: 1200, color: '#1f8bff', glow: 'rgba(31, 139, 255, 0.60)' },
  { id: 'LT3', label: 'LT3', name: 'Low Tier 3',  minElo: 1500, color: '#9b70ff', glow: 'rgba(155, 112, 255, 0.60)' },
  { id: 'HT3', label: 'HT3', name: 'High Tier 3', minElo: 1850, color: '#c44fff', glow: 'rgba(196, 79, 255, 0.65)' },
  { id: 'LT2', label: 'LT2', name: 'Low Tier 2',  minElo: 2200, color: '#ff6f94', glow: 'rgba(255, 111, 148, 0.65)' },
  { id: 'HT2', label: 'HT2', name: 'High Tier 2', minElo: 2600, color: '#ff4259', glow: 'rgba(255, 66, 89, 0.72)' },
  { id: 'LT1', label: 'LT1', name: 'Low Tier 1',  minElo: 3000, color: '#ffba2e', glow: 'rgba(255, 186, 46, 0.75)' },
  { id: 'HT1', label: 'HT1', name: 'Apex Mythic', minElo: 3500, color: '#ffe34d', glow: 'rgba(255, 227, 77, 0.90)' },
];

function getRankForElo(rawElo) {
  const elo = Math.max(0, Math.round(Number(rawElo) || 0));
  let idx = 0;
  for (let i = 0; i < TIERS.length; i++) {
    if (elo >= TIERS[i].minElo) idx = i;
  }
  const tier = TIERS[idx];
  const next = TIERS[idx + 1] || null;
  const span = next ? next.minElo - tier.minElo : 500;
  const progress = next ? Math.max(0, Math.min(1, (elo - tier.minElo) / span)) : 1;
  return {
    id: tier.id,
    label: tier.label,
    name: tier.name,
    color: tier.color,
    glow: tier.glow,
    minElo: tier.minElo,
    nextElo: next ? next.minElo : null,
    progress,
    index: idx,
  };
}

function computeMatchEloDelta({ elo, placement, totalPlayers, kills, avgLobbyElo, mode }) {
  const curElo = Math.max(0, Number(elo) || 0);
  const lobbyElo = Number.isFinite(avgLobbyElo) ? avgLobbyElo : curElo;
  const total = Math.max(2, Number(totalPlayers) || 2);
  const place = Math.max(1, Math.min(total, Number(placement) || total));
  const killCount = Math.max(0, Number(kills) || 0);

  const expected = 1 / (1 + Math.pow(10, (lobbyElo - curElo) / 400));
  const actual = (total - place) / (total - 1);
  const k = mode === 'duel' ? 40 : mode === 'ffa' ? 32 : 44;

  let delta = Math.round(k * (actual - expected));
  delta += Math.min(28, killCount * (mode === 'duel' ? 6 : 5));
  if (place === 1) delta += mode === 'duel' ? 14 : 18;
  else if (place <= 3 && total >= 6) delta += 6;

  delta = Math.max(-45, Math.min(85, delta));
  const finalDelta = Math.max(-curElo, delta);
  return finalDelta;
}

// ---------------------------------------------------------------------------
// Leaderboard Persistence (atomic JSON)
// ---------------------------------------------------------------------------
function loadLeaderboard() {
  try {
    if (!fs.existsSync(LEADERBOARD_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('[leaderboard] Failed to load existing file, starting fresh:', err.message);
    return [];
  }
}

let leaderboard = loadLeaderboard();

function saveLeaderboard() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = LEADERBOARD_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(leaderboard, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, LEADERBOARD_FILE);
  } catch (err) {
    console.warn('[leaderboard] Failed to save:', err.message);
  }
}

function recordLeaderboardEntry({ name, newElo, won, kills, deaths }) {
  const cleanName = sanitizeName(name);
  const nowIso = new Date().toISOString();
  const key = cleanName.toLowerCase();
  let entry = leaderboard.find((e) => String(e.name).toLowerCase() === key);
  if (!entry) {
    entry = {
      name: cleanName,
      elo: 0,
      peakElo: 0,
      rank: 'ST6',
      wins: 0,
      matches: 0,
      kills: 0,
      deaths: 0,
      updatedAt: nowIso,
    };
    leaderboard.push(entry);
  }
  entry.name = cleanName;
  entry.elo = Math.max(0, Math.round(newElo));
  entry.peakElo = Math.max(entry.peakElo || 0, entry.elo);
  entry.rank = getRankForElo(entry.elo).id;
  entry.matches = (entry.matches || 0) + 1;
  if (won) entry.wins = (entry.wins || 0) + 1;
  entry.kills = (entry.kills || 0) + Math.max(0, Math.round(kills || 0));
  entry.deaths = (entry.deaths || 0) + Math.max(0, Math.round(deaths || 0));
  entry.updatedAt = nowIso;

  leaderboard.sort((a, b) => (b.elo - a.elo) || (b.wins - a.wins) || (b.kills - a.kills));
  if (leaderboard.length > 100) leaderboard.length = 100;
  saveLeaderboard();
}

function getPublicLeaderboard(limit = 50) {
  return leaderboard.slice(0, limit).map((e) => ({
    name: e.name,
    elo: e.elo,
    peakElo: e.peakElo || e.elo,
    rank: getRankForElo(e.elo).id,
    wins: e.wins || 0,
    matches: e.matches || 0,
    kills: e.kills || 0,
    deaths: e.deaths || 0,
    updatedAt: e.updatedAt,
  }));
}

// ---------------------------------------------------------------------------
// Sanitizers & Helpers
// ---------------------------------------------------------------------------
function sanitizeName(raw) {
  const s = String(raw || 'Player').replace(/[\r\n\t\x00-\x1f]/g, '').trim().slice(0, 24);
  return s || 'Player';
}

function sanitizeText(raw, maxLen = 140) {
  return String(raw || '').replace(/[\r\n\x00-\x1f]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeColor(raw, fallback) {
  const s = String(raw || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

function sanitizeVec3(raw, fallback = [0, 0, 0]) {
  if (!Array.isArray(raw) || raw.length < 3) return fallback.slice();
  const out = [];
  for (let i = 0; i < 3; i++) {
    const n = Number(raw[i]);
    out.push(Number.isFinite(n) ? Math.max(-2000, Math.min(2000, n)) : fallback[i]);
  }
  return out;
}

function finiteNum(raw, fallback, min = -1e6, max = 1e6) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function genId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Excludes I/O for readability
function genRoomCode() {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

// ---------------------------------------------------------------------------
// Minimal RFC 6455 WebSocket Implementation (zero dependencies)
// ---------------------------------------------------------------------------
function encodeWsFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function attachWebSocket(socket, onMessage, onClose) {
  let recvBuf = Buffer.alloc(0);
  let fragOpcode = 0;
  let fragChunks = [];
  let closed = false;

  const client = {
    socket,
    alive: true,
    sendJson(obj) {
      if (closed || socket.destroyed || !socket.writable) return;
      try {
        const buf = Buffer.from(JSON.stringify(obj), 'utf8');
        socket.write(encodeWsFrame(0x1, buf));
      } catch (_) {}
    },
    sendPing() {
      if (closed || socket.destroyed || !socket.writable) return;
      try {
        socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
      } catch (_) {}
    },
    close(code = 1000, reason = '') {
      if (closed) return;
      closed = true;
      try {
        const rBuf = Buffer.from(String(reason).slice(0, 64), 'utf8');
        const payload = Buffer.allocUnsafe(2 + rBuf.length);
        payload.writeUInt16BE(code, 0);
        rBuf.copy(payload, 2);
        socket.write(encodeWsFrame(0x8, payload));
      } catch (_) {}
      try { socket.end(); } catch (_) {}
      onClose();
    },
  };

  socket.setNoDelay(true);

  socket.on('data', (chunk) => {
    client.alive = true;
    recvBuf = recvBuf.length === 0 ? chunk : Buffer.concat([recvBuf, chunk]);

    while (recvBuf.length >= 2) {
      const b0 = recvBuf[0];
      const b1 = recvBuf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (recvBuf.length < 4) return;
        payloadLen = recvBuf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (recvBuf.length < 10) return;
        const bigLen = recvBuf.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_FRAME_BYTES)) {
          client.close(1009, 'Frame too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_FRAME_BYTES) {
        client.close(1009, 'Frame too large');
        return;
      }

      const maskBytes = masked ? 4 : 0;
      if (recvBuf.length < offset + maskBytes + payloadLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = recvBuf.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.from(recvBuf.subarray(offset, offset + payloadLen));
      recvBuf = recvBuf.subarray(offset + payloadLen);

      if (masked && maskKey) {
        for (let i = 0; i < payload.length; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x8) {
        client.close(1000, 'bye');
        return;
      }
      if (opcode === 0x9) {
        if (!closed && socket.writable) {
          try { socket.write(encodeWsFrame(0xA, payload)); } catch (_) {}
        }
        continue;
      }
      if (opcode === 0xA) {
        client.alive = true;
        continue;
      }

      if (opcode === 0x0) {
        fragChunks.push(payload);
        const total = fragChunks.reduce((s, c) => s + c.length, 0);
        if (total > MAX_FRAME_BYTES) {
          client.close(1009, 'Message too large');
          return;
        }
        if (fin && fragOpcode === 0x1) {
          const text = Buffer.concat(fragChunks).toString('utf8');
          fragChunks = [];
          fragOpcode = 0;
          onMessage(text);
        }
      } else if (opcode === 0x1) {
        if (fin) {
          onMessage(payload.toString('utf8'));
        } else {
          fragOpcode = 0x1;
          fragChunks = [payload];
        }
      }
    }
  });

  socket.on('close', () => {
    if (!closed) {
      closed = true;
      onClose();
    }
  });

  socket.on('error', () => {
    if (!closed) {
      closed = true;
      onClose();
    }
  });

  return client;
}

// ---------------------------------------------------------------------------
// Rooms & Match State
// ---------------------------------------------------------------------------
const clients = new Map(); // playerId -> playerSession
const rooms = new Map();   // code -> room

const STORM_PHASES = [
  { waitMs: 25000, shrinkMs: 30000, targetRadius: 115 },
  { waitMs: 20000, shrinkMs: 25000, targetRadius: 72 },
  { waitMs: 15000, shrinkMs: 22000, targetRadius: 38 },
  { waitMs: 12000, shrinkMs: 18000, targetRadius: 14 },
  { waitMs: 8000,  shrinkMs: 15000, targetRadius: 0 },
];

function createStormState(mode) {
  if (mode === 'duel') {
    return { radius: 85, startRadius: 85, targetRadius: 18, phase: 0, shrinking: false, cx: 0, cz: 0, phaseEndsAt: Date.now() + 20000 };
  }
  if (mode === 'ffa') {
    return { radius: 140, startRadius: 140, targetRadius: 140, phase: 0, shrinking: false, cx: 0, cz: 0, phaseEndsAt: Date.now() + FFA_DURATION_MS };
  }
  return { radius: 175, startRadius: 175, targetRadius: STORM_PHASES[0].targetRadius, phase: 0, shrinking: false, cx: 0, cz: 0, phaseEndsAt: Date.now() + STORM_PHASES[0].waitMs };
}

function serializeStorm(storm) {
  const timer = Math.max(0, Math.round((storm.phaseEndsAt - Date.now()) / 1000));
  return {
    radius: Number(storm.radius.toFixed(2)),
    targetRadius: storm.targetRadius,
    phase: storm.phase,
    shrinking: storm.shrinking,
    cx: storm.cx,
    cz: storm.cz,
    timer,
  };
}

function serializeRoomPlayer(p, hostId) {
  return {
    id: p.id,
    name: p.name,
    ready: p.ready,
    team: p.team,
    isHost: p.id === hostId,
    isBot: !!p.isBot,
    elo: p.elo,
    rank: getRankForElo(p.elo).id,
    skin: p.skin,
    visor: p.visor,
    trail: p.trail,
    alive: p.alive,
    kills: p.kills,
    deaths: p.deaths,
    dmg: Math.round(p.dmg),
  };
}

function serializeRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    mapId: room.mapId,
    mode: room.mode,
    fillBots: room.fillBots,
    maxPlayers: room.maxPlayers,
    state: room.state,
    seed: room.seed,
    players: Array.from(room.players.values()).map((p) => serializeRoomPlayer(p, room.hostId)),
  };
}

function broadcastRoom(room, msg) {
  for (const p of room.players.values()) {
    if (p.ws) p.ws.sendJson(msg);
  }
}

function sendRoomUpdate(room) {
  broadcastRoom(room, { type: 'room_update', room: serializeRoom(room) });
}

function assignTeams(room) {
  const list = Array.from(room.players.values());
  list.forEach((p, idx) => {
    if (room.mode === 'duos') {
      p.team = Math.floor(idx / 2) + 1;
    } else if (room.mode === 'duel') {
      p.team = idx + 1;
    } else {
      p.team = idx + 1;
    }
  });
}

function applyProfileToSession(p, profile) {
  if (!profile || typeof profile !== 'object') return;
  if (profile.name !== undefined) p.name = sanitizeName(profile.name);
  if (profile.elo !== undefined) p.elo = Math.max(0, Math.min(9999, Math.round(finiteNum(profile.elo, p.elo, 0, 9999))));
  if (profile.skin !== undefined) p.skin = sanitizeColor(profile.skin, p.skin);
  if (profile.visor !== undefined) p.visor = sanitizeColor(profile.visor, p.visor);
  if (profile.trail !== undefined) p.trail = sanitizeColor(profile.trail, p.trail);
}

function resetPlayerMatchStats(p, idx, total) {
  const angle = (idx / Math.max(1, total)) * Math.PI * 2;
  const r = total <= 2 ? 22 : 42;
  p.pos = [Math.cos(angle) * r, 2, Math.sin(angle) * r];
  p.yaw = Math.atan2(-p.pos[0], -p.pos[2]);
  p.pitch = 0;
  p.crouch = false;
  p.sprint = false;
  p.aim = false;
  p.weapon = 0;
  p.hp = 100;
  p.shield = 50;
  p.alive = true;
  p.kills = 0;
  p.deaths = 0;
  p.dmg = 0;
  p.eliminatedAt = 0;
  p.lastShotAt = 0;
}

function startRoomMatch(room) {
  room.state = 'playing';
  room.seed = (Math.random() * 0x7fffffff) >>> 0;
  room.startedAt = Date.now();
  room.elimOrder = [];
  room.storm = createStormState(room.mode);
  assignTeams(room);

  const list = Array.from(room.players.values());
  const spawns = {};
  list.forEach((p, idx) => {
    resetPlayerMatchStats(p, idx, list.length);
    spawns[p.id] = { x: p.pos[0], y: p.pos[1], z: p.pos[2], yaw: p.yaw };
  });

  broadcastRoom(room, {
    type: 'match_start',
    room: serializeRoom(room),
    code: room.code,
    mapId: room.mapId,
    mode: room.mode,
    seed: room.seed,
    fillBots: room.fillBots !== false,
    startedAt: room.startedAt,
    spawns,
    bots: room.fillBots ? Math.max(0, room.maxPlayers - list.length) : 0,
    storm: serializeStorm(room.storm),
    players: list.map((p) => serializeRoomPlayer(p, room.hostId)),
  });
  sendRoomUpdate(room);
}

function endRoomMatch(room, winnerPlayer) {
  if (room.state === 'ended') return;
  room.state = 'ended';

  const players = Array.from(room.players.values());
  const totalPlayers = players.length;
  const avgLobbyElo = totalPlayers > 0
    ? players.reduce((s, p) => s + p.elo, 0) / totalPlayers
    : 0;

  // Order placements: alive players first (by kills/dmg), then reverse elimOrder
  const ordered = players.slice().sort((a, b) => {
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    if (room.mode === 'ffa' || (a.alive && b.alive)) {
      if (b.kills !== a.kills) return b.kills - a.kills;
      if (b.dmg !== a.dmg) return b.dmg - a.dmg;
    }
    return (b.eliminatedAt || 0) - (a.eliminatedAt || 0);
  });

  const winner = winnerPlayer || ordered[0] || null;
  const results = [];

  ordered.forEach((p, idx) => {
    const placement = idx + 1;
    const oldElo = p.elo;
    const oldRank = getRankForElo(oldElo);
    const delta = computeMatchEloDelta({
      elo: oldElo,
      placement,
      totalPlayers: Math.max(2, totalPlayers),
      kills: p.kills,
      avgLobbyElo,
      mode: room.mode,
    });
    const newElo = Math.max(0, oldElo + delta);
    const newRank = getRankForElo(newElo);
    p.elo = newElo;
    p.ready = false;

    const won = placement === 1;
    if (!p.isBot) {
      recordLeaderboardEntry({
        name: p.name,
        newElo,
        won,
        kills: p.kills,
        deaths: p.deaths,
      });
    }

    results.push({
      playerId: p.id,
      name: p.name,
      placement,
      totalPlayers,
      kills: p.kills,
      deaths: p.deaths,
      dmg: Math.round(p.dmg),
      oldElo,
      newElo,
      delta,
      oldRank: oldRank.id,
      newRank: newRank.id,
      promoted: newRank.index > oldRank.index,
      demoted: newRank.index < oldRank.index,
    });
  });

  const lb = getPublicLeaderboard(50);
  const eloUpdates = {};
  for (const r of results) {
    eloUpdates[r.playerId] = r;
  }
  broadcastRoom(room, {
    type: 'match_end',
    room: serializeRoom(room),
    code: room.code,
    mode: room.mode,
    winnerId: winner ? winner.id : null,
    winnerName: winner ? winner.name : 'Draw',
    results,
    rankings: results,
    eloUpdates,
    leaderboard: lb,
  });
  sendRoomUpdate(room);
}

function checkMatchEnd(room) {
  if (room.state !== 'playing') return;
  const players = Array.from(room.players.values());
  if (players.length === 0) return;

  if (room.mode === 'ffa') {
    const top = players.find((p) => p.kills >= FFA_KILL_TARGET);
    if (top) {
      endRoomMatch(room, top);
    } else if (Date.now() >= room.storm.phaseEndsAt) {
      const sorted = players.slice().sort((a, b) => (b.kills - a.kills) || (b.dmg - a.dmg));
      endRoomMatch(room, sorted[0]);
    }
    return;
  }

  // Only end automatically on server when >=2 players joined the room
  // (single-player rooms with client-side bots finish locally or on self-elim)
  if (players.length < 2) return;

  const alive = players.filter((p) => p.alive);
  if (alive.length <= 1) {
    endRoomMatch(room, alive[0] || null);
    return;
  }
  if (room.mode === 'duos') {
    const teamsAlive = new Set(alive.map((p) => p.team));
    if (teamsAlive.size <= 1) {
      endRoomMatch(room, alive[0] || null);
    }
  }
}

function removePlayerFromRoom(p) {
  if (!p.roomCode) return;
  const room = rooms.get(p.roomCode);
  const oldCode = p.roomCode;
  p.roomCode = null;
  if (!room) return;
  room.players.delete(p.id);
  if (room.players.size === 0) {
    rooms.delete(oldCode);
    return;
  }
  if (room.hostId === p.id) {
    room.hostId = room.players.keys().next().value;
  }
  sendRoomUpdate(room);
  if (room.state === 'playing') checkMatchEnd(room);
}

// ---------------------------------------------------------------------------
// Message Handler
// ---------------------------------------------------------------------------
function handleClientMessage(p, rawText) {
  let msg;
  try {
    msg = JSON.parse(rawText);
  } catch (_) {
    p.ws.sendJson({ type: 'error', message: 'Invalid JSON payload' });
    return;
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
    p.ws.sendJson({ type: 'error', message: 'Message must be an object with string type' });
    return;
  }

  switch (msg.type) {
    case 'hello': {
      applyProfileToSession(p, msg.profile);
      p.ws.sendJson({ type: 'leaderboard', entries: getPublicLeaderboard(50) });
      return;
    }

    case 'ping':
    case 'ping_rtt': {
      const now = Date.now();
      p.ws.sendJson({ type: 'pong', t: msg.t ?? 0, serverTime: now, serverNow: now });
      return;
    }

    case 'leaderboard':
    case 'get_leaderboard': {
      p.ws.sendJson({ type: 'leaderboard', entries: getPublicLeaderboard(50) });
      return;
    }

    case 'create_room': {
      removePlayerFromRoom(p);
      applyProfileToSession(p, msg.profile);
      const code = genRoomCode();
      const mode = VALID_MODES.has(msg.mode) ? msg.mode : 'br';
      const mapId = VALID_MAPS.has(msg.mapId) ? msg.mapId : 'neon_harbor';
      const defaultMax = mode === 'duel' ? 2 : 12;
      const maxPlayers = Math.max(2, Math.min(16, Math.round(finiteNum(msg.maxPlayers, defaultMax, 2, 16))));
      const room = {
        code,
        hostId: p.id,
        mapId,
        mode,
        fillBots: msg.fillBots !== false,
        maxPlayers,
        state: 'lobby',
        seed: (Math.random() * 0x7fffffff) >>> 0,
        startedAt: 0,
        storm: createStormState(mode),
        players: new Map(),
        elimOrder: [],
      };
      p.ready = true;
      resetPlayerMatchStats(p, 0, maxPlayers);
      room.players.set(p.id, p);
      p.roomCode = code;
      assignTeams(room);
      rooms.set(code, room);
      sendRoomUpdate(room);
      return;
    }

    case 'join_room': {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        p.ws.sendJson({ type: 'error', message: `Room '${code}' not found` });
        return;
      }
      if (room.players.size >= room.maxPlayers && !room.players.has(p.id)) {
        p.ws.sendJson({ type: 'error', message: `Room '${code}' is full` });
        return;
      }
      if (room.state === 'playing') {
        p.ws.sendJson({ type: 'error', message: `Match in '${code}' already started` });
        return;
      }
      removePlayerFromRoom(p);
      applyProfileToSession(p, msg.profile);
      p.ready = false;
      resetPlayerMatchStats(p, room.players.size, room.maxPlayers);
      room.players.set(p.id, p);
      p.roomCode = code;
      assignTeams(room);
      sendRoomUpdate(room);
      return;
    }

    case 'leave_room': {
      removePlayerFromRoom(p);
      return;
    }

    case 'set_ready': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room) return;
      p.ready = !!msg.ready;
      sendRoomUpdate(room);
      return;
    }

    case 'room_config':
    case 'set_config': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room) return;
      if (room.hostId !== p.id) {
        p.ws.sendJson({ type: 'error', code: 'NOT_HOST', message: 'Only the party host can change settings' });
        return;
      }
      if (VALID_MAPS.has(msg.mapId)) room.mapId = msg.mapId;
      if (VALID_MODES.has(msg.mode)) {
        room.mode = msg.mode;
        room.maxPlayers = room.mode === 'duel' ? 2 : 12;
        assignTeams(room);
      }
      if (typeof msg.fillBots === 'boolean') room.fillBots = msg.fillBots;
      sendRoomUpdate(room);
      return;
    }

    case 'start_match': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room) {
        p.ws.sendJson({ type: 'error', message: 'Not in a room' });
        return;
      }
      if (room.hostId !== p.id) {
        p.ws.sendJson({ type: 'error', message: 'Only the host can start the match' });
        return;
      }
      if (room.state === 'playing') return;
      startRoomMatch(room);
      return;
    }

    case 'rematch':
    case 'request_rematch': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room) return;
      if (room.state === 'ended') {
        startRoomMatch(room);
      } else {
        p.ready = true;
        sendRoomUpdate(room);
      }
      return;
    }

    case 'input': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room || room.state !== 'playing') return;
      if (Array.isArray(msg.pos)) p.pos = sanitizeVec3(msg.pos, p.pos);
      if (msg.yaw !== undefined) p.yaw = finiteNum(msg.yaw, p.yaw, -100, 100);
      if (msg.pitch !== undefined) p.pitch = finiteNum(msg.pitch, p.pitch, -2, 2);
      if (typeof msg.crouch === 'boolean') p.crouch = msg.crouch;
      if (typeof msg.sprint === 'boolean') p.sprint = msg.sprint;
      if (typeof msg.aim === 'boolean') p.aim = msg.aim;
      if (msg.weapon !== undefined) p.weapon = Math.max(0, Math.min(9, Math.round(finiteNum(msg.weapon, 0, 0, 9))));
      // Allow client heal/pickup sync upward within bounds, never revive dead players
      if (p.alive) {
        const rawHp = msg.health !== undefined ? msg.health : msg.hp;
        if (rawHp !== undefined) {
          const hp = finiteNum(rawHp, p.hp, 0, 100);
          if (hp > p.hp) p.hp = hp;
        }
        if (msg.shield !== undefined) {
          const sh = finiteNum(msg.shield, p.shield, 0, 100);
          if (sh > p.shield) p.shield = sh;
        }
      }
      return;
    }

    case 'shoot': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room || room.state !== 'playing' || !p.alive) return;
      const now = Date.now();
      if (now - p.lastShotAt < 45) return; // basic fire-rate flood guard
      p.lastShotAt = now;

      const origin = sanitizeVec3(msg.origin, p.pos);
      const dir = sanitizeVec3(msg.dir, [0, 0, -1]);
      const weaponId = sanitizeText(msg.weaponId || 'ar', 24);
      const headshot = !!msg.headshot;
      const rawDmg = Math.round(finiteNum(msg.dmg, 0, 0, 160));
      const victimId = typeof msg.hitPlayerId === 'string' ? msg.hitPlayerId : null;

      const victim = victimId ? room.players.get(victimId) : null;
      if (!victim || !victim.alive || victim.id === p.id) {
        // Still broadcast tracer shot event to peers
        broadcastRoom(room, {
          type: 'hit',
          attackerId: p.id,
          targetId: null,
          victimId: null,
          dmg: 0,
          shieldDmg: 0,
          hpDmg: 0,
          headshot: false,
          shieldBroken: false,
          weaponId,
          origin,
          dir,
          pos: origin,
        });
        return;
      }

      // Friendly fire off in Duos
      if (room.mode === 'duos' && victim.team === p.team) return;

      const dmg = Math.max(0, Math.min(160, rawDmg));
      const prevShield = victim.shield;
      const shieldDmg = Math.min(victim.shield, dmg);
      victim.shield = Math.max(0, victim.shield - shieldDmg);
      const hpDmg = Math.max(0, dmg - shieldDmg);
      victim.hp = Math.max(0, victim.hp - hpDmg);
      const shieldBroken = prevShield > 0 && victim.shield === 0;
      p.dmg += dmg;

      broadcastRoom(room, {
        type: 'hit',
        attackerId: p.id,
        targetId: victim.id,
        victimId: victim.id,
        dmg,
        shieldDmg,
        hpDmg,
        headshot,
        shieldBroken,
        weaponId,
        origin,
        dir,
        pos: victim.pos,
      });

      if (victim.hp <= 0) {
        victim.alive = false;
        victim.deaths += 1;
        victim.eliminatedAt = now;
        p.kills += 1;
        room.elimOrder.push(victim.id);

        const aliveCount = Array.from(room.players.values()).filter((x) => x.alive).length;
        broadcastRoom(room, {
          type: 'kill',
          killerId: p.id,
          killerName: p.name,
          attackerId: p.id,
          attackerName: p.name,
          victimId: victim.id,
          victimName: victim.name,
          weaponId,
          headshot,
          aliveCount,
        });

        // In FFA respawn eliminated player after brief reset
        if (room.mode === 'ffa') {
          setTimeout(() => {
            if (room.state === 'playing' && room.players.has(victim.id)) {
              const idx = Math.floor(Math.random() * 8);
              const a = (idx / 8) * Math.PI * 2;
              victim.pos = [Math.cos(a) * 35, 2, Math.sin(a) * 35];
              victim.hp = 100;
              victim.shield = 50;
              victim.alive = true;
            }
          }, 1800);
        } else {
          checkMatchEnd(room);
        }
      }
      return;
    }

    case 'player_elim_env': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room || room.state !== 'playing') return;
      const target = (typeof msg.victimId === 'string' && room.players.get(msg.victimId)) || p;
      if (!target.alive) return;
      target.alive = false;
      target.hp = 0;
      target.deaths += 1;
      target.eliminatedAt = Date.now();
      room.elimOrder.push(target.id);
      const aliveCount = Array.from(room.players.values()).filter((x) => x.alive).length;
      broadcastRoom(room, {
        type: 'kill',
        killerId: null,
        killerName: 'Storm',
        attackerId: null,
        attackerName: 'Storm',
        victimId: target.id,
        victimName: target.name,
        weaponId: 'storm',
        headshot: false,
        aliveCount,
      });
      checkMatchEnd(room);
      return;
    }

    case 'map_ping':
    case 'ping_marker': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room) return;
      broadcastRoom(room, {
        type: 'map_ping',
        playerId: p.id,
        playerName: p.name,
        team: p.team,
        x: finiteNum(msg.x, 0, -2000, 2000),
        y: finiteNum(msg.y, 0, -500, 500),
        z: finiteNum(msg.z, 0, -2000, 2000),
        label: sanitizeText(msg.label || 'Ping', 32) || 'Ping',
        t: Date.now(),
      });
      return;
    }

    case 'chat': {
      const room = p.roomCode ? rooms.get(p.roomCode) : null;
      if (!room) return;
      const text = sanitizeText(msg.text, 140);
      const emote = sanitizeText(msg.emote, 24);
      if (!text && !emote) return;
      broadcastRoom(room, {
        type: 'chat',
        playerId: p.id,
        playerName: p.name,
        text,
        emote,
        t: Date.now(),
      });
      return;
    }

    default:
      p.ws.sendJson({ type: 'error', message: `Unknown message type: ${msg.type}` });
  }
}

// ---------------------------------------------------------------------------
// 20 Hz Simulation Tick (Storm + Snapshots)
// ---------------------------------------------------------------------------
setInterval(() => {
  const now = Date.now();
  const dt = TICK_MS / 1000;

  for (const room of rooms.values()) {
    if (room.state !== 'playing') continue;
    const st = room.storm;

    if (room.mode === 'ffa') {
      if (now >= st.phaseEndsAt) checkMatchEnd(room);
    } else if (room.mode === 'duel') {
      if (!st.shrinking && now >= st.phaseEndsAt) {
        st.shrinking = true;
        st.startRadius = st.radius;
        st.phaseEndsAt = now + 35000;
      } else if (st.shrinking) {
        st.radius = Math.max(st.targetRadius, st.radius - 1.9 * dt);
        if (st.radius <= st.targetRadius + 0.05) {
          st.shrinking = false;
          st.phaseEndsAt = now + 999999;
        }
      }
    } else {
      const phase = STORM_PHASES[Math.min(st.phase, STORM_PHASES.length - 1)];
      if (!st.shrinking && now >= st.phaseEndsAt) {
        st.shrinking = true;
        st.startRadius = st.radius;
        st.targetRadius = phase.targetRadius;
        st.phaseEndsAt = now + phase.shrinkMs;
      } else if (st.shrinking) {
        const speed = (st.startRadius - st.targetRadius) / Math.max(1, phase.shrinkMs / 1000);
        st.radius = Math.max(st.targetRadius, st.radius - speed * dt);
        if (now >= st.phaseEndsAt || st.radius <= st.targetRadius + 0.05) {
          st.radius = st.targetRadius;
          st.shrinking = false;
          if (st.phase < STORM_PHASES.length - 1) {
            st.phase += 1;
            const next = STORM_PHASES[st.phase];
            st.targetRadius = next.targetRadius;
            st.phaseEndsAt = now + next.waitMs;
          } else {
            st.phaseEndsAt = now + 999999;
          }
        }
      }
    }

    const serStorm = serializeStorm(st);
    const snap = {
      type: 'snapshot',
      t: now,
      stormRadius: serStorm.radius,
      storm: serStorm,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        team: p.team,
        pos: p.pos,
        yaw: p.yaw,
        pitch: p.pitch,
        crouch: p.crouch,
        sprint: p.sprint,
        aim: p.aim,
        weapon: p.weapon,
        health: p.hp,
        hp: p.hp,
        shield: p.shield,
        alive: p.alive,
        kills: p.kills,
        isBot: !!p.isBot,
        elo: p.elo,
        rank: getRankForElo(p.elo).id,
        skin: p.skin,
        visor: p.visor,
      })),
    };
    broadcastRoom(room, snap);
  }
}, TICK_MS).unref();

// Heartbeat sweep every 20s
setInterval(() => {
  for (const p of clients.values()) {
    if (!p.ws.alive) {
      p.ws.close(1001, 'Heartbeat timeout');
      continue;
    }
    p.ws.alive = false;
    p.ws.sendPing();
  }
}, 20000).unref();

// ---------------------------------------------------------------------------
// HTTP Static Server + REST Endpoints
// ---------------------------------------------------------------------------
function sendJsonHttp(res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const urlPath = (() => {
    try {
      return decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
    } catch (_) {
      return null;
    }
  })();

  if (urlPath === null) {
    sendJsonHttp(res, 400, { ok: false, error: 'Malformed URL' });
    return;
  }

  if (urlPath === '/api/health') {
    sendJsonHttp(res, 200, {
      ok: true,
      server: 'Helios FPS Web',
      rooms: rooms.size,
      players: clients.size,
      tickRateHz: TICK_RATE_HZ,
      uptimeSec: Math.round((Date.now() - START_TIME) / 1000),
    });
    return;
  }

  if (urlPath === '/api/leaderboard') {
    sendJsonHttp(res, 200, { ok: true, entries: getPublicLeaderboard(50) });
    return;
  }

  // Never serve server internals or dotfiles
  if (urlPath.startsWith('/server/') || urlPath.startsWith('/.git')) {
    sendJsonHttp(res, 403, { ok: false, error: 'Forbidden' });
    return;
  }

  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT_DIR, relPath);
  const rootPrefix = ROOT_DIR.endsWith(path.sep) ? ROOT_DIR : ROOT_DIR + path.sep;
  if (fullPath !== ROOT_DIR && !fullPath.startsWith(rootPrefix)) {
    sendJsonHttp(res, 403, { ok: false, error: 'Forbidden' });
    return;
  }

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      sendJsonHttp(res, 404, { ok: false, error: 'Not found' });
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(fullPath).pipe(res);
  });
});

server.on('upgrade', (req, socket) => {
  const urlPath = (() => {
    try { return new URL(req.url || '/', 'http://localhost').pathname; } catch (_) { return ''; }
  })();
  if (urlPath !== '/ws' && urlPath !== '/') {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key || typeof key !== 'string') {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.destroy();
    return;
  }

  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const playerId = genId('p');
  const session = {
    id: playerId,
    name: `Player_${playerId.slice(-4)}`,
    elo: 0,
    skin: '#38bdf8',
    visor: '#fbbf24',
    trail: '#60a5fa',
    ready: false,
    team: 1,
    isBot: false,
    roomCode: null,
    pos: [0, 2, 0],
    yaw: 0,
    pitch: 0,
    crouch: false,
    sprint: false,
    aim: false,
    weapon: 0,
    hp: 100,
    shield: 50,
    alive: true,
    kills: 0,
    deaths: 0,
    dmg: 0,
    eliminatedAt: 0,
    lastShotAt: 0,
    ws: null,
  };

  session.ws = attachWebSocket(
    socket,
    (text) => handleClientMessage(session, text),
    () => {
      if (clients.has(playerId)) {
        removePlayerFromRoom(session);
        clients.delete(playerId);
      }
    }
  );
  clients.set(playerId, session);
  const now = Date.now();
  session.ws.sendJson({ type: 'welcome', id: playerId, playerId, serverTime: now, serverNow: now });
});

function getLanIps() {
  const ips = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const ni of nets[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) ips.push(ni.address);
    }
  }
  return ips;
}

server.listen(LISTEN_PORT, LISTEN_HOST, () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : LISTEN_PORT;
  const lans = getLanIps();
  console.log('');
  console.log('======================================================');
  console.log('  HELIOS FPS WEB — MULTIPLAYER & RANKED SERVER');
  console.log('======================================================');
  console.log(`  Local   : http://localhost:${actualPort}`);
  for (const ip of lans) {
    console.log(`  LAN     : http://${ip}:${actualPort}`);
  }
  console.log(`  WS      : ws://localhost:${actualPort}/ws`);
  console.log(`  Health  : http://localhost:${actualPort}/api/health`);
  console.log(`  Ranks   : ST6 -> HT1 (12 tiers, ${TICK_RATE_HZ} Hz snapshots)`);
  console.log(`  Leaders : ${leaderboard.length} player(s) loaded`);
  console.log('======================================================');
  console.log('');
});

function shutdown() {
  for (const p of clients.values()) {
    try { p.ws.close(1001, 'Server shutting down'); } catch (_) {}
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
