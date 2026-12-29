#!/usr/bin/env node
/**
 * Comprehensive verification suite for helios-fps-web:
 *  - node --check on every JS module & server file
 *  - relative ES import graph validation
 *  - src/ranks.js ST6->HT1 ladder unit tests
 *  - Pure-Node HTTP static serving + traversal security tests
 *  - 2-client real RFC 6455 WebSocket multiplayer E2E test
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then((detail = 'ok') => {
      passed++;
      console.log(`[PASS] ${name}: ${detail}`);
    })
    .catch((err) => {
      failed++;
      console.error(`[FAIL] ${name}: ${err?.message || err}`);
    });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

function waitForMsg(ws, predicate, label, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      reject(new Error(`Timeout waiting for ${label}`));
    }, timeoutMs);
    function onMsg(ev) {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        resolve(msg);
      }
    }
    ws.addEventListener('message', onMsg);
  });
}

async function openWs(url) {
  const ws = new WebSocket(url);
  const welcomeP = waitForMsg(ws, (m) => m.type === 'welcome', `welcome ${url}`);
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`WS connect timeout: ${url}`)), 4000);
    ws.addEventListener('open', () => { clearTimeout(t); resolve(); }, { once: true });
    ws.addEventListener('error', (e) => { clearTimeout(t); reject(e.error || new Error('WS error')); }, { once: true });
  });
  return { ws, welcomeP };
}

const JS_FILES = [
  'src/ranks.js',
  'src/audio.js',
  'src/net.js',
  'src/visuals.js',
  'src/ui.js',
  'src/game.js',
  'server/server.js',
];

async function main() {
  // 1. Syntax check all JS files
  for (const rel of JS_FILES) {
    await check(`syntax ${rel}`, () => {
      const res = spawnSync(process.execPath, ['--check', path.join(ROOT, rel)], { encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr || res.stdout || `exit ${res.status}`);
      return 'clean';
    });
  }

  // 2. Relative ES import check across src/*.js
  await check('relative ES import graph', () => {
    const re = /(?:import|export)\s+(?:[^'"]+\s+from\s+)?['"](\.[^'"]+)['"]/g;
    let count = 0;
    for (const rel of JS_FILES.filter((f) => f.startsWith('src/'))) {
      const abs = path.join(ROOT, rel);
      const src = fs.readFileSync(abs, 'utf8');
      for (const m of src.matchAll(re)) {
        const target = path.resolve(path.dirname(abs), m[1]);
        assert.ok(fs.existsSync(target), `${rel} imports missing ${m[1]}`);
        count++;
      }
    }
    return `${count} relative imports verified`;
  });

  // 3. Ranks unit tests (ST6 -> HT1)
  await check('ranks.js ST6->HT1 ladder', async () => {
    const ranks = await import(pathToFileURL(path.join(ROOT, 'src/ranks.js')).href);
    assert.equal(ranks.TIERS.length, 12, 'expected 12 tiers');
    assert.equal(ranks.TIERS[0].id, 'ST6');
    assert.equal(ranks.TIERS[11].id, 'HT1');
    assert.equal(ranks.getRankForElo(0).id, 'ST6');
    assert.equal(ranks.getRankForElo(3500).id, 'HT1');
    assert.equal(ranks.getRankForElo(1500).id, 'LT3');
    const winDelta = ranks.computeMatchEloDelta({ elo: 1000, placement: 1, totalPlayers: 2, kills: 1, avgLobbyElo: 1200, mode: 'duel' });
    const lossDelta = ranks.computeMatchEloDelta({ elo: 1000, placement: 2, totalPlayers: 2, kills: 0, avgLobbyElo: 1200, mode: 'duel' });
    assert.ok(winDelta > 0, `expected positive win delta, got ${winDelta}`);
    assert.ok(lossDelta < 0, `expected negative loss delta, got ${lossDelta}`);
    const prof = ranks.createDefaultProfile();
    const r = ranks.recordMatchResult({ ...prof, elo: 195, duelElo: 195, brElo: 195 }, { placement: 1, totalPlayers: 2, kills: 1, deaths: 0, mode: 'duel', avgLobbyElo: 200 });
    assert.equal(r.promoted, true, 'expected ST6 -> HT6 promotion');
    assert.equal(r.newRank.id, 'HT6');
    const lowSkill = ranks.getBotSkillForElo(0);
    const highSkill = ranks.getBotSkillForElo(3500);
    assert.ok(JSON.stringify(lowSkill) !== JSON.stringify(highSkill), 'bot skill should scale with ELO');
    return `12 tiers, ST6->HT1, winDelta=+${winDelta}, lossDelta=${lossDelta}, promo=${r.oldRank.id}->${r.newRank.id}`;
  });

  // 4. Backup leaderboard before starting live server test
  const lbPath = path.join(ROOT, 'server', 'data', 'leaderboard.json');
  const hadLb = fs.existsSync(lbPath);
  const lbBackup = hadLb ? fs.readFileSync(lbPath) : null;

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;
  const srv = spawn(process.execPath, [path.join(ROOT, 'server/server.js'), '--port', String(port), '--host', '127.0.0.1'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let srvOut = '';
  srv.stdout.on('data', (c) => { srvOut += c.toString(); });
  srv.stderr.on('data', (c) => { srvOut += c.toString(); });

  try {
    // Wait for server health
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`${baseUrl}/api/health`);
        if (res.ok) { healthy = true; break; }
      } catch { /* retry */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(healthy, `Server failed to boot on ${port}: ${srvOut}`);

    // 5. HTTP static serving + query URLs + path traversal block
    await check('HTTP static + security', async () => {
      for (const u of ['/', '/?room=TEST', '/?shot=lobby', '/?play=1', '/src/ui.css', '/src/game.js', '/src/visuals.js', '/src/ranks.js', '/src/audio.js', '/src/net.js', '/src/ui.js']) {
        const r = await fetch(`${baseUrl}${u}`);
        assert.equal(r.status, 200, `${u} returned ${r.status}`);
      }
      const health = await (await fetch(`${baseUrl}/api/health`)).json();
      assert.ok(health.ok !== false, 'health not ok');
      const sec1 = await fetch(`${baseUrl}/server/server.js`);
      assert.ok(sec1.status === 403 || sec1.status === 404, `/server/server.js leaked (${sec1.status})`);
      const sec2 = await fetch(`${baseUrl}/../engine/CMakeLists.txt`);
      assert.ok(sec2.status === 400 || sec2.status === 403 || sec2.status === 404, `traversal leaked (${sec2.status})`);
      return `11 static routes 200, /server & traversal blocked (${sec1.status}/${sec2.status})`;
    });

    // 6. Real 2-client WebSocket multiplayer E2E
    let wsA, wsB;
    try {
      const connA = await openWs(wsUrl);
      const connB = await openWs(wsUrl);
      wsA = connA.ws;
      wsB = connB.ws;
      wsA.send(JSON.stringify({ type: 'hello', profile: { name: 'VerifyHost', elo: 950, skin: '#3b82f6', visor: '#38bdf8' } }));
      wsB.send(JSON.stringify({ type: 'hello', profile: { name: 'VerifyGuest', elo: 960, skin: '#f59e0b', visor: '#fef08a' } }));
      const [welA, welB] = await Promise.all([connA.welcomeP, connB.welcomeP]);
      const idA = welA.playerId || welA.id;
      const idB = welB.playerId || welB.id;
      assert.ok(idA && idB && idA !== idB, 'distinct playerIds');

      await check('WS welcome + pong_rtt', async () => {
        const pongP = waitForMsg(wsA, (m) => m.type === 'pong_rtt' || m.type === 'pong', 'pong');
        wsA.send(JSON.stringify({ type: 'ping_rtt', t: 12345 }));
        const pong = await pongP;
        assert.equal(pong.t, 12345);
        return `idA=${idA}, idB=${idB}`;
      });

      let code = '';
      await check('WS create_room -> join -> config -> ready -> start', async () => {
        const crP = waitForMsg(wsA, (m) => m.type === 'room_update' && m.room?.code, 'room created');
        wsA.send(JSON.stringify({ type: 'create_room', mode: 'duel', mapId: 'citadel', fillBots: false, profile: { name: 'VerifyHost', elo: 950 } }));
        const cr = await crP;
        code = cr.room.code;
        assert.match(code, /^[A-Z]{4}$/, `expected 4-letter code, got ${code}`);

        const joinP = waitForMsg(wsB, (m) => m.type === 'room_update' && m.room?.players?.length === 2, 'guest joined');
        wsB.send(JSON.stringify({ type: 'join_room', code, profile: { name: 'VerifyGuest', elo: 960 } }));
        await joinP;

        const cfgP = waitForMsg(wsB, (m) => m.type === 'room_update' && m.room?.mode === 'duel' && m.room?.fillBots === false, 'config sync');
        wsA.send(JSON.stringify({ type: 'set_config', mode: 'duel', mapId: 'citadel', fillBots: false }));
        await cfgP;

        wsA.send(JSON.stringify({ type: 'set_ready', ready: true }));
        wsB.send(JSON.stringify({ type: 'set_ready', ready: true }));
        await new Promise((r) => setTimeout(r, 120));

        const sAP = waitForMsg(wsA, (m) => m.type === 'match_start', 'match_start A');
        const sBP = waitForMsg(wsB, (m) => m.type === 'match_start', 'match_start B');
        wsA.send(JSON.stringify({ type: 'start_match' }));
        const [sA] = await Promise.all([sAP, sBP]);
        return `room=${code}, mode=${sA.mode || 'duel'}, players=2`;
      });

      await check('WS 20Hz snapshot + ping_marker + chat', async () => {
        wsA.send(JSON.stringify({ type: 'input', pos: [4.5, 1.8, -3.0], yaw: 0.5, pitch: -0.1, crouch: false, sprint: true, aim: false, weapon: 1, hp: 100, shield: 100, alive: true }));
        const snap = await waitForMsg(wsB, (m) => m.type === 'snapshot' && m.players?.some((p) => p.id === idA && Math.abs(p.pos[0] - 4.5) < 0.01), 'snapshot sync');
        assert.ok(snap.players.length >= 2);

        const pingP = waitForMsg(wsB, (m) => m.type === 'ping_marker' || m.type === 'map_ping', 'ping marker');
        wsA.send(JSON.stringify({ type: 'ping_marker', x: 10, y: 2, z: -5, label: 'Enemy' }));
        await pingP;

        const chatP = waitForMsg(wsB, (m) => m.type === 'chat' && m.text === 'glhf', 'chat');
        wsA.send(JSON.stringify({ type: 'chat', text: 'glhf', emote: 'wave' }));
        await chatP;
        return `snapshot+ping+chat synced`;
      });

      await check('WS shoot -> hit -> kill -> match_end + ELO -> rematch -> leaderboard', async () => {
        const hitP = waitForMsg(wsB, (m) => m.type === 'hit' && m.headshot === true, 'headshot hit');
        const endAP = waitForMsg(wsA, (m) => m.type === 'match_end', 'match_end A');
        const endBP = waitForMsg(wsB, (m) => m.type === 'match_end', 'match_end B');
        // Deal lethal shield+hp damage (2x 120 spaced past 45ms server flood guard)
        wsA.send(JSON.stringify({ type: 'shoot', origin: [4.5, 1.8, -3.0], dir: [0, 0, -1], weaponId: 'longshot', hitPlayerId: idB, headshot: true, dmg: 120 }));
        await new Promise((r) => setTimeout(r, 90));
        wsA.send(JSON.stringify({ type: 'shoot', origin: [4.5, 1.8, -3.0], dir: [0, 0, -1], weaponId: 'longshot', hitPlayerId: idB, headshot: true, dmg: 120 }));
        const hit = await hitP;
        assert.equal(hit.shieldBroken || hit.shieldDmg > 0, true, 'expected shield interaction');
        const [endA] = await Promise.all([endAP, endBP]);
        const resA = endA.results?.find((r) => r.playerId === idA);
        const resB = endA.results?.find((r) => r.playerId === idB);
        assert.ok(resA && resA.delta > 0, `expected positive winner ELO delta, got ${JSON.stringify(resA)}`);
        assert.ok(resB && resB.delta < 0, `expected negative loser ELO delta, got ${JSON.stringify(resB)}`);

        // Verify leaderboard via HTTP and WS
        const httpLb = await (await fetch(`${baseUrl}/api/leaderboard`)).json();
        const lbEntries = httpLb.entries || httpLb.leaderboard || httpLb;
        assert.ok(Array.isArray(lbEntries) && lbEntries.some((e) => e.name === 'VerifyHost'), 'VerifyHost missing on HTTP leaderboard');

        const wsLbP = waitForMsg(wsA, (m) => m.type === 'leaderboard', 'ws leaderboard');
        wsA.send(JSON.stringify({ type: 'get_leaderboard' }));
        const wsLb = await wsLbP;
        assert.ok(wsLb.entries.some((e) => e.name === 'VerifyHost'), 'VerifyHost missing on WS leaderboard');

        // Verify rematch
        const rmP = waitForMsg(wsA, (m) => m.type === 'match_start', 'rematch start');
        wsA.send(JSON.stringify({ type: 'request_rematch' }));
        wsB.send(JSON.stringify({ type: 'request_rematch' }));
        await rmP;

        return `winner=+${resA.delta} (${resA.newRank?.id || resA.newRank}), loser=${resB.delta}, lb persisted, rematch started`;
      });
    } finally {
      wsA?.close();
      wsB?.close();
    }
  } finally {
    srv.kill('SIGTERM');
    await new Promise((r) => srv.once('exit', () => r()) || setTimeout(r, 500));
    // Restore clean leaderboard state
    if (hadLb) {
      fs.writeFileSync(lbPath, lbBackup);
    } else if (fs.existsSync(lbPath)) {
      fs.unlinkSync(lbPath);
    }
  }

  console.log(`\nHELIOS-FPS-WEB SUMMARY: passed=${passed} failed=${failed}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
