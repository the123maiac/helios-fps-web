// Helios FPS — Fortnite-Inspired Competitive UI Module (Zero Build Step)
// Exports GameUI implementing the full locked contract from #155.
import { TIERS, getRankForElo } from './ranks.js';

const SKIN_OPTIONS = [
  { id: 'cobalt',  label: 'Cobalt',  color: '#2563eb' },
  { id: 'gold',    label: 'Aegis',   color: '#e5a93b' },
  { id: 'crimson', label: 'Crimson', color: '#dc2626' },
  { id: 'emerald', label: 'Verdant', color: '#10b981' },
  { id: 'violet',  label: 'Nebula',  color: '#7c3aed' },
  { id: 'arctic',  label: 'Arctic',  color: '#e2e8f0' },
  { id: 'obsidian',label: 'Onyx',    color: '#1e293b' },
  { id: 'coral',   label: 'Solar',   color: '#f97316' },
];
const VISOR_OPTIONS = [
  { id: 'cyan',   color: '#18d2ff' },
  { id: 'gold',   color: '#ffd24d' },
  { id: 'lime',   color: '#59f273' },
  { id: 'pink',   color: '#ff4fd8' },
  { id: 'red',    color: '#ff4757' },
  { id: 'white',  color: '#f8fafc' },
];
const TRAIL_OPTIONS = [
  { id: 'gold',   color: '#ffd24d' },
  { id: 'cyan',   color: '#18d2ff' },
  { id: 'purple', color: '#b859ff' },
  { id: 'green',  color: '#59f273' },
  { id: 'red',    color: '#ff5252' },
];
const EMOTE_WHEEL_ITEMS = [
  { label: 'Nice shot!', emote: 'cheer' },
  { label: 'Push!',      emote: 'point' },
  { label: 'Defend!',    emote: 'guard' },
  { label: 'Need shield',emote: 'shield' },
  { label: 'GG!',        emote: 'gg' },
  { label: 'Wave',       emote: 'wave' },
  { label: 'Flex',       emote: 'flex' },
  { label: 'On me!',     emote: 'ping' },
];
const MODE_LABELS = {
  br: 'SOLO BR',
  duos: 'DUOS / SQUAD',
  squads: 'DUOS / SQUAD',
  duel: '1V1 DUEL',
  ffa: 'FFA ARENA',
};
const TIER_CSS = { 1: '#9fb6c9', 2: '#59f273', 3: '#3ca0ff', 4: '#b859ff', 5: '#ffc726' };

const $ = id => document.getElementById(id);

function setText(el, val) {
  if (el && el.textContent !== String(val)) el.textContent = String(val);
}

function colorRankEl(el, rank) {
  if (!el || !rank) return;
  const label = rank.label || rank.id || 'ST6';
  setText(el, label);
  const bg = rank.color || '#4e5d73';
  el.style.background = `linear-gradient(180deg, ${bg}, rgba(8,16,38,0.85))`;
  el.style.borderColor = rank.glow || bg;
  if (rank.glow) el.style.boxShadow = `0 0 12px ${rank.glow}55`;
}

export class GameUI {
  constructor() {
    this.cb = {};
    this.screen = 'lobby';
    this.activeTab = 'play';
    this.profile = {
      name: 'PLAYER', elo: 0, peakElo: 0, brElo: 0, duelElo: 0,
      wins: 0, matches: 0, kills: 0, deaths: 0,
      skin: '#2563eb', visor: '#18d2ff', trail: '#ffd24d',
      crosshair: 'cross', sensitivity: 1.0, adsSens: 0.65,
      fov: 75, volume: 0.7, showFps: true, quality: 'high', serverUrl: '',
    };
    this.lobby = { maps: [], selectedMap: 'neon_harbor', mode: 'br', room: null, connected: false, pingMs: 0, leaderboard: [] };
    this.lastHud = { hp: -1, shield: -1, ammo: -1, reserve: -1, weaponIdx: -1, alive: -1, kills: -1, storm: '', spec: '' };
    this.hotbarBuilt = false;
    this.compassBuilt = false;
    this.wheelBuilt = false;
    this.dmgPool = [];
    this.dmgCursor = 0;
    this.killfeedTimers = [];
    this.chatHistory = [];
    this.toastTimer = 0;
    this.bannerTimer = 0;
    this.hitTimer = 0;
    this.damageTimer = 0;
    this.shieldCrackTimer = 0;
    this.minimapCtx = null;
    this.lastMinimapDraw = 0;
    this.readyLocal = false;
  }

  init(callbacks = {}) {
    this.cb = callbacks;
    this.minimapCtx = $('minimapCanvas')?.getContext('2d') || null;
    this._buildDamagePool();
    this._buildCompassMarks();
    this._buildEmoteWheel();
    this._buildSwatches();
    this._buildTierLadder();
    this._wireEvents();
    this.setMode('lobby');
    this.updateProfile(this.profile);
  }

  _toast(msg) {
    const el = $('uiToast');
    if (!el) return;
    setText(el, msg);
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  _buildDamagePool() {
    const layer = $('dmgLayer');
    if (!layer) return;
    layer.innerHTML = '';
    this.dmgPool = [];
    for (let i = 0; i < 20; i++) {
      const node = document.createElement('div');
      node.className = 'dmg-num';
      layer.appendChild(node);
      this.dmgPool.push(node);
    }
  }

  _buildCompassMarks() {
    const strip = $('compassStrip');
    if (!strip || this.compassBuilt) return;
    this.compassBuilt = true;
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    let html = '';
    // Duplicate -180..540 so scrolling wraps cleanly with zero popping
    for (let deg = -180; deg <= 540; deg += 15) {
      const norm = ((deg % 360) + 360) % 360;
      const lbl = labels[norm] || String(norm);
      const isCard = norm % 90 === 0;
      html += `<span class="compass-mark${isCard ? ' cardinal' : ''}" data-deg="${deg}">${lbl}</span>`;
    }
    strip.innerHTML = html;
  }

  _buildEmoteWheel() {
    const wrap = $('wheelSlots');
    if (!wrap || this.wheelBuilt) return;
    this.wheelBuilt = true;
    wrap.innerHTML = '';
    const r = 104;
    EMOTE_WHEEL_ITEMS.forEach((item, i) => {
      const ang = (i / EMOTE_WHEEL_ITEMS.length) * Math.PI * 2 - Math.PI / 2;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wheel-btn';
      btn.textContent = item.label;
      btn.style.left = `${140 + Math.cos(ang) * r}px`;
      btn.style.top = `${140 + Math.sin(ang) * r}px`;
      btn.onclick = () => {
        this.toggleEmoteWheel(false);
        this.cb.onSendChat?.({ text: item.label, emote: item.emote });
      };
      wrap.appendChild(btn);
    });
  }

  _buildSwatches() {
    const renderList = (containerId, list, key) => {
      const el = $(containerId);
      if (!el) return;
      el.innerHTML = '';
      list.forEach(item => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.dataset.val = item.color;
        b.title = item.label || item.id;
        b.style.background = item.color;
        b.onclick = () => {
          this.profile[key] = item.color;
          this._syncSwatchSelection();
          this.cb.onSaveProfile?.({ [key]: item.color });
        };
        el.appendChild(b);
      });
    };
    renderList('skinSwatches', SKIN_OPTIONS, 'skin');
    renderList('visorSwatches', VISOR_OPTIONS, 'visor');
    renderList('trailSwatches', TRAIL_OPTIONS, 'trail');
  }

  _syncSwatchSelection() {
    const sync = (id, val) => {
      const el = $(id);
      if (!el) return;
      el.querySelectorAll('.swatch').forEach(b => b.classList.toggle('sel', b.dataset.val.toLowerCase() === String(val || '').toLowerCase()));
    };
    sync('skinSwatches', this.profile.skin);
    sync('visorSwatches', this.profile.visor);
    sync('trailSwatches', this.profile.trail);
    $('crosshairPicker')?.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.xh === (this.profile.crosshair || 'cross')));
    $('quality')?.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.q === (this.profile.quality || 'high')));
    const xh = $('crosshair');
    if (xh) xh.dataset.style = this.profile.crosshair || 'cross';
  }

  _buildTierLadder() {
    const grid = $('tierLadderGrid');
    if (!grid || !Array.isArray(TIERS)) return;
    grid.innerHTML = '';
    TIERS.forEach(tier => {
      const card = document.createElement('div');
      card.className = 'tier-card';
      card.dataset.tierId = tier.id;
      const badge = document.createElement('div');
      badge.className = 'rank-hex';
      colorRankEl(badge, tier);
      const name = document.createElement('div');
      name.className = 't-name';
      name.textContent = tier.name || tier.id;
      const elo = document.createElement('div');
      elo.className = 't-elo';
      elo.textContent = `${tier.minElo}+ ELO`;
      card.append(badge, name, elo);
      grid.appendChild(card);
    });
  }

  _wireEvents() {
    // Top Nav tabs
    $('navTabs')?.querySelectorAll('.nav-tab').forEach(btn => {
      btn.onclick = () => {
        this._switchTab(btn.dataset.tab);
        if (btn.dataset.tab === 'leaderboard') this.cb.onRequestLeaderboard?.();
      };
    });

    // Mode buttons
    $('modePills')?.querySelectorAll('.mode-btn').forEach(btn => {
      btn.onclick = () => {
        this.lobby.mode = btn.dataset.mode;
        this._syncModeSelection();
        this.cb.onSelectMode?.(btn.dataset.mode);
      };
    });

    // Main Play / Ready CTA
    $('playCtaBtn')?.addEventListener('click', () => {
      if (this.lobby.room && !this.lobby.room.isHost) {
        this.readyLocal = !this.readyLocal;
        this.cb.onToggleReady?.(this.readyLocal);
      } else {
        this.cb.onPlay?.();
      }
    });

    // Party mini + Party tab controls
    const doCreateRoom = () => {
      if (!this.lobby.connected) this._toast('Offline mode: start server.js to play with friends');
      this.cb.onCreateRoom?.({ mapId: this.lobby.selectedMap, mode: this.lobby.mode, fillBots: $('fillBotsToggle')?.checked ?? true });
      this._switchTab('party');
    };
    $('miniCreateBtn')?.addEventListener('click', doCreateRoom);
    $('createRoomBtn')?.addEventListener('click', doCreateRoom);

    $('joinRoomBtn')?.addEventListener('click', () => {
      const code = ($('joinCodeInput')?.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 3) { this._toast('Enter a 4-letter room code'); return; }
      this.cb.onJoinRoom?.(code);
    });
    $('leaveRoomBtn')?.addEventListener('click', () => {
      this.readyLocal = false;
      this.cb.onLeaveRoom?.();
    });

    const copyInvite = () => {
      const code = this.lobby.room?.code;
      const url = code
        ? `${location.origin}${location.pathname}?room=${encodeURIComponent(code)}`
        : `${location.origin}${location.pathname}?map=${encodeURIComponent(this.lobby.selectedMap)}`;
      if (this.cb.onCopyInvite) this.cb.onCopyInvite(url);
      navigator.clipboard?.writeText(url).catch(() => {});
      this._toast(code ? `Invite link copied (${code})` : 'Map link copied');
    };
    $('miniCopyBtn')?.addEventListener('click', copyInvite);
    $('copyInviteBtn')?.addEventListener('click', copyInvite);

    $('fillBotsToggle')?.addEventListener('change', e => {
      this.cb.onRoomConfig?.({ fillBots: e.target.checked, mapId: this.lobby.selectedMap, mode: this.lobby.mode });
    });
    $('readyToggleBtn')?.addEventListener('click', () => {
      this.readyLocal = !this.readyLocal;
      this.cb.onToggleReady?.(this.readyLocal);
    });
    $('hostStartBtn')?.addEventListener('click', () => this.cb.onStartMatch?.());

    // Party chat
    const sendPartyChat = () => {
      const inp = $('partyChatInput');
      const txt = (inp?.value || '').trim();
      if (!txt) return;
      inp.value = '';
      this.cb.onSendChat?.({ text: txt, emote: null });
    };
    $('partyChatSendBtn')?.addEventListener('click', sendPartyChat);
    $('partyChatInput')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') sendPartyChat();
      e.stopPropagation();
    });

    // Locker
    $('playerNameInput')?.addEventListener('keydown', e => e.stopPropagation());
    $('saveLockerBtn')?.addEventListener('click', () => {
      const cleanName = ($('playerNameInput')?.value || '').trim().slice(0, 16) || 'PLAYER';
      this.profile.name = cleanName;
      this.cb.onSaveProfile?.({ name: cleanName, skin: this.profile.skin, visor: this.profile.visor, trail: this.profile.trail, crosshair: this.profile.crosshair });
      this._toast(`Saved look for ${cleanName}`);
    });
    $('crosshairPicker')?.querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        this.profile.crosshair = b.dataset.xh;
        this._syncSwatchSelection();
        this.cb.onSaveProfile?.({ crosshair: b.dataset.xh });
      };
    });

    // Leaderboard
    $('refreshLbBtn')?.addEventListener('click', () => this.cb.onRequestLeaderboard?.());

    // Settings sliders & toggles
    const bindRange = (id, labelId, key, fmt) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const val = Number(el.value);
        this.profile[key] = val;
        setText($(labelId), fmt(val));
        this.cb.onSaveProfile?.({ [key]: val });
      });
    };
    bindRange('setSens', 'valSens', 'sensitivity', v => v.toFixed(2));
    bindRange('setAdsSens', 'valAdsSens', 'adsSens', v => v.toFixed(2));
    bindRange('setFov', 'valFov', 'fov', v => `${Math.round(v)}\u00b0`);
    bindRange('setVol', 'valVol', 'volume', v => `${Math.round(v * 100)}%`);
    $('setShowFps')?.addEventListener('change', e => {
      this.profile.showFps = e.target.checked;
      $('telemetryPill')?.classList.toggle('hidden', !e.target.checked);
      this.cb.onSaveProfile?.({ showFps: e.target.checked });
    });
    $('quality')?.querySelectorAll('button').forEach(b => {
      b.onclick = () => {
        this.profile.quality = b.dataset.q;
        this._syncSwatchSelection();
        this.cb.onSetQuality?.(b.dataset.q);
        this.cb.onSaveProfile?.({ quality: b.dataset.q });
      };
    });
    $('setServerUrl')?.addEventListener('keydown', e => e.stopPropagation());
    $('reconnectBtn')?.addEventListener('click', () => {
      const url = ($('setServerUrl')?.value || '').trim();
      this.profile.serverUrl = url;
      this.cb.onSaveProfile?.({ serverUrl: url });
      this.cb.onConnectServer?.(url);
      this._toast(url ? 'Connecting to custom server...' : 'Reconnecting...');
    });

    // Consumable clicks
    $('consMed')?.addEventListener('click', () => this.cb.onUseConsumable?.('medkit'));
    $('consShield')?.addEventListener('click', () => this.cb.onUseConsumable?.('shield'));

    // Summary CTAs
    $('rematchBtn')?.addEventListener('click', () => this.cb.onRematch?.());
    $('returnLobbyBtn')?.addEventListener('click', () => this.cb.onReturnLobby?.());
  }

  _switchTab(tab) {
    this.activeTab = tab;
    $('navTabs')?.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.lobby-tab').forEach(p => p.classList.toggle('active', p.dataset.panel === tab));
    const hp = $('heroPlate');
    if (hp) hp.classList.toggle('hidden', tab !== 'play' && tab !== 'locker');
  }

  _syncModeSelection() {
    $('modePills')?.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('sel', b.dataset.mode === this.lobby.mode));
    this._refreshCta();
  }

  _refreshCta() {
    const modeLbl = MODE_LABELS[this.lobby.mode] || String(this.lobby.mode || 'SOLO BR').toUpperCase();
    const mapObj = this.lobby.maps.find(m => m.id === this.lobby.selectedMap);
    const mapName = (mapObj?.name || this.lobby.selectedMap || 'NEON HARBOR').toUpperCase();
    const sub = $('playCtaSub');
    const lbl = $('playCtaLabel');
    if (this.lobby.room && !this.lobby.room.isHost) {
      setText(lbl, this.readyLocal ? 'READY!' : 'READY UP');
      setText(sub, `ROOM ${this.lobby.room.code} · ${modeLbl}`);
    } else {
      setText(lbl, 'PLAY!');
      setText(sub, `${modeLbl} · ${mapName}`);
    }
  }

  setMode(screen) {
    this.screen = screen;
    document.body.classList.remove('screen-lobby', 'screen-playing', 'screen-gameover', 'screen-shot');
    document.body.classList.add(`screen-${screen}`);
    if (screen !== 'playing') this.toggleEmoteWheel(false);
    if (screen === 'lobby') this._syncSwatchSelection();
  }

  updateProfile(profile) {
    if (!profile) return;
    this.profile = { ...this.profile, ...profile };
    const elo = Math.round(this.profile.elo || 0);
    const rank = getRankForElo(elo);

    setText($('navPlayerName'), this.profile.name || 'PLAYER');
    setText($('navEloText'), `${elo} ELO`);
    setText($('heroName'), this.profile.name || 'PLAYER');
    colorRankEl($('navRankBadge'), rank);
    colorRankEl($('heroRankTag'), rank);
    colorRankEl($('rpmBadge'), rank);
    colorRankEl($('hudRankChip'), rank);
    colorRankEl($('rankedBigBadge'), rank);

    const nextText = rank.nextElo ? `${elo} / ${rank.nextElo}` : `${elo} MAX`;
    setText($('rpmName'), rank.name || rank.label || rank.id);
    setText($('rpmElo'), nextText);
    const pct = Math.max(0, Math.min(100, Math.round((rank.progress ?? 0) * 100)));
    if ($('rpmFill')) $('rpmFill').style.width = `${pct}%`;

    // Ranked tab stats
    setText($('rankedTierName'), rank.name || rank.label || rank.id);
    setText($('rankedEloDetail'), `${elo} ELO · Peak ${Math.round(this.profile.peakElo || elo)}`);
    setText($('statBrElo'), Math.round(this.profile.brElo ?? elo));
    setText($('statDuelElo'), Math.round(this.profile.duelElo ?? 0));
    setText($('statWins'), this.profile.wins || 0);
    setText($('statMatches'), this.profile.matches || 0);
    const kd = (this.profile.kills || 0) / Math.max(1, this.profile.deaths || 0);
    setText($('statKd'), kd.toFixed(2));
    if ($('rankedBarFill')) $('rankedBarFill').style.width = `${pct}%`;
    setText($('rankedNextHint'), rank.nextElo ? `${Math.max(0, rank.nextElo - elo)} ELO to reach the next tier` : 'Apex HT1 achieved — reigning champion!');

    // Highlight current tier card in ladder
    document.querySelectorAll('#tierLadderGrid .tier-card').forEach(card => {
      const tier = TIERS.find(t => t.id === card.dataset.tierId);
      const isCurr = tier && tier.id === rank.id;
      const reached = tier && elo >= tier.minElo;
      card.classList.toggle('current', !!isCurr);
      card.classList.toggle('reached', !!reached);
      card.classList.toggle('locked', !reached);
    });

    // Inputs sync (avoid overwriting while actively focused)
    const syncVal = (id, v) => { const el = $(id); if (el && document.activeElement !== el) el.value = v; };
    syncVal('playerNameInput', this.profile.name || 'PLAYER');
    syncVal('setSens', this.profile.sensitivity ?? 1.0);
    setText($('valSens'), Number(this.profile.sensitivity ?? 1.0).toFixed(2));
    syncVal('setAdsSens', this.profile.adsSens ?? 0.65);
    setText($('valAdsSens'), Number(this.profile.adsSens ?? 0.65).toFixed(2));
    syncVal('setFov', this.profile.fov ?? 75);
    setText($('valFov'), `${Math.round(this.profile.fov ?? 75)}\u00b0`);
    syncVal('setVol', this.profile.volume ?? 0.7);
    setText($('valVol'), `${Math.round((this.profile.volume ?? 0.7) * 100)}%`);
    syncVal('setServerUrl', this.profile.serverUrl || '');
    if ($('setShowFps')) $('setShowFps').checked = this.profile.showFps !== false;
    $('telemetryPill')?.classList.toggle('hidden', this.profile.showFps === false);
    this._syncSwatchSelection();
  }

  updateLobby({ maps, selectedMap, mode, room, connected, pingMs, leaderboard } = {}) {
    if (Array.isArray(maps)) {
      this.lobby.maps = maps;
      const wrap = $('mapCards');
      if (wrap && wrap.children.length !== maps.length) {
        wrap.innerHTML = '';
        maps.forEach(m => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'mapBtn';
          b.dataset.mapId = m.id;
          b.innerHTML = `<strong>${m.name}</strong><span>${m.desc || ''}</span>`;
          b.onclick = () => {
            this.lobby.selectedMap = m.id;
            this.updateLobby({ selectedMap: m.id });
            this.cb.onSelectMap?.(m.id);
          };
          wrap.appendChild(b);
        });
      }
    }
    if (selectedMap !== undefined) this.lobby.selectedMap = selectedMap;
    $('mapCards')?.querySelectorAll('.mapBtn').forEach(b => b.classList.toggle('sel', b.dataset.mapId === this.lobby.selectedMap));

    if (mode !== undefined) {
      this.lobby.mode = mode;
      this._syncModeSelection();
    }
    if (connected !== undefined) this.lobby.connected = !!connected;
    if (pingMs !== undefined) this.lobby.pingMs = pingMs;
    if (room !== undefined) this.lobby.room = room;

    // Server badge
    const badge = $('serverBadge');
    if (badge) {
      badge.classList.toggle('online', this.lobby.connected);
      badge.classList.toggle('offline', !this.lobby.connected);
      setText($('serverStatusText'), this.lobby.connected ? `ONLINE · ${Math.round(this.lobby.pingMs || 0)} ms` : 'OFFLINE RANKED');
    }
    setText($('partyConnState'), this.lobby.connected ? `Connected · ${Math.round(this.lobby.pingMs || 0)} ms` : 'Offline Ranked Fallback (start server.js)');

    // Room info & Party roster
    const activeRoom = this.lobby.room;
    const members = activeRoom?.players || [{ name: this.profile.name, elo: this.profile.elo, ready: true, isHost: true }];
    if (activeRoom?.code) {
      $('roomInfoBox')?.classList.remove('hidden');
      $('miniRoomCode')?.classList.remove('hidden');
      setText($('partyRoomCode'), activeRoom.code);
      setText($('miniRoomCode'), activeRoom.code);
      $('heroPartyTag')?.classList.remove('hidden');
      setText($('heroPartyTag'), `ROOM ${activeRoom.code} · ${members.length}`);
    } else {
      $('roomInfoBox')?.classList.add('hidden');
      $('miniRoomCode')?.classList.add('hidden');
      $('heroPartyTag')?.classList.add('hidden');
    }

    const hostStartBtn = $('hostStartBtn');
    if (hostStartBtn) hostStartBtn.disabled = !!(activeRoom && !activeRoom.isHost);
    setText($('readyToggleBtn'), this.readyLocal ? 'UNREADY' : 'READY UP');

    const miniList = $('miniPartyList');
    if (miniList) {
      miniList.innerHTML = members.slice(0, 4).map(p => {
        const rk = getRankForElo(p.elo || 0);
        return `<div class="mini-member"><span>${p.isHost ? '\u2654 ' : ''}${escapeHtml(p.name || 'Player')} <small style="color:${rk.color}">[${rk.label || rk.id}]</small></span><span class="ready-tag${p.ready ? ' on' : ''}">${p.ready ? 'READY' : 'WAIT'}</span></div>`;
      }).join('');
    }
    const roster = $('partyRoster');
    if (roster) {
      roster.innerHTML = members.map(p => {
        const rk = getRankForElo(p.elo || 0);
        return `<div class="roster-row"><div class="roster-left"><span class="rank-mini" style="background:${rk.color}">${rk.label || rk.id}</span><span>${p.isHost ? '\u2654 ' : ''}${escapeHtml(p.name || 'Player')}</span></div><span class="ready-tag${p.ready ? ' on' : ''}">${p.ready ? 'READY' : 'NOT READY'}</span></div>`;
      }).join('');
    }

    // Leaderboard
    if (Array.isArray(leaderboard)) {
      this.lobby.leaderboard = leaderboard;
      const body = $('lbBody');
      if (body) {
        const rows = leaderboard.length ? leaderboard : [{
          name: this.profile.name, elo: this.profile.elo, wins: this.profile.wins,
          kills: this.profile.kills, deaths: this.profile.deaths,
        }];
        setText($('lbSubtitle'), leaderboard.length ? `Showing top ${leaderboard.length} competitors worldwide.` : 'Offline mode — showing local career stats.');
        body.innerHTML = rows.slice(0, 50).map((r, i) => {
          const rk = getRankForElo(r.elo || 0);
          const kd = (r.kills || 0) / Math.max(1, r.deaths || 0);
          const isMe = String(r.name || '').toLowerCase() === String(this.profile.name || '').toLowerCase();
          return `<tr class="${isMe ? 'is-me' : ''}"><td>#${i + 1}</td><td>${escapeHtml(r.name || 'Player')}</td><td><span class="rank-mini" style="background:${rk.color}">${rk.label || rk.id}</span></td><td>${Math.round(r.elo || 0)}</td><td>${r.wins || 0}</td><td>${kd.toFixed(2)}</td></tr>`;
        }).join('');
      }
    }

    this._refreshCta();
  }

  updateHud(state) {
    if (!state) return;
    const maxHp = Math.max(1, state.maxHp || 100);
    const maxSh = Math.max(1, state.maxShield || 100);
    const hp = Math.max(0, Math.round(state.hp ?? 100));
    const sh = Math.max(0, Math.round(state.shield ?? 0));

    if (hp !== this.lastHud.hp) {
      this.lastHud.hp = hp;
      const pct = `${Math.min(100, (hp / maxHp) * 100)}%`;
      setText($('healthText'), hp);
      if ($('healthFill')) $('healthFill').style.width = pct;
      if ($('healthGhost')) $('healthGhost').style.width = pct;
    }
    if (sh !== this.lastHud.shield) {
      this.lastHud.shield = sh;
      const pct = `${Math.min(100, (sh / maxSh) * 100)}%`;
      setText($('shieldText'), sh);
      if ($('shieldFill')) $('shieldFill').style.width = pct;
      if ($('shieldGhost')) $('shieldGhost').style.width = pct;
    }

    // Telemetry
    if (state.fps !== undefined) setText($('hudFps'), `${Math.round(state.fps)} FPS`);
    if (state.pingMs !== undefined) setText($('hudPing'), state.pingMs > 0 ? `${Math.round(state.pingMs)} ms` : (this.lobby.connected ? 'ONLINE' : 'BOTS'));
    if (state.rank) colorRankEl($('hudRankChip'), state.rank);

    // Match counters
    if (state.alive !== undefined && state.alive !== this.lastHud.alive) {
      this.lastHud.alive = state.alive;
      setText($('hudAlive'), state.alive);
    }
    if (state.kills !== undefined && state.kills !== this.lastHud.kills) {
      this.lastHud.kills = state.kills;
      setText($('hudKills'), state.kills);
    }

    // Storm chip & edge glow
    if (state.stormTimer !== undefined) {
      const s = Math.max(0, Math.ceil(state.stormTimer));
      const str = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const key = `${str}${state.stormClosing ? '!' : ''}`;
      if (key !== this.lastHud.storm) {
        this.lastHud.storm = key;
        setText($('stormTimer'), state.stormClosing ? `CLOSING ${str}` : str);
      }
    }
    if ($('stormOverlay')) $('stormOverlay').style.opacity = state.inStorm ? '0.9' : '0';

    // Weapons & Hotbar
    if (Array.isArray(state.weapons) && !this.hotbarBuilt) {
      this.hotbarBuilt = true;
      const hb = $('hotbar');
      if (hb) {
        hb.innerHTML = '';
        state.weapons.forEach((w, i) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'hb-slot';
          btn.dataset.tier = String(w.tier || 1);
          btn.innerHTML = `<span class="hb-key">${i + 1}</span><span class="hb-name">${escapeHtml((w.name || w.id || '').toUpperCase())}</span><span class="hb-bar"></span>`;
          btn.onclick = () => this.cb.onSelectWeapon?.(i);
          hb.appendChild(btn);
        });
      }
    }
    if (state.weaponIdx !== undefined && state.weaponIdx !== this.lastHud.weaponIdx) {
      this.lastHud.weaponIdx = state.weaponIdx;
      const wDef = state.weapons?.[state.weaponIdx];
      setText($('weaponName'), (wDef?.name || 'WEAPON').toUpperCase());
      const tCol = TIER_CSS[wDef?.tier || 1] || '#ffd24d';
      if ($('weaponName')) $('weaponName').style.color = tCol;
      $('hotbar')?.querySelectorAll('.hb-slot').forEach((el, i) => el.classList.toggle('active', i === state.weaponIdx));
    }
    if (state.ammo !== this.lastHud.ammo || state.reserve !== this.lastHud.reserve) {
      this.lastHud.ammo = state.ammo;
      this.lastHud.reserve = state.reserve;
      setText($('ammoCurr'), state.ammo ?? 0);
      setText($('ammoRes'), state.reserve ?? 0);
    }
    const rb = $('reloadBar');
    if (rb) {
      rb.classList.toggle('active', !!state.reloading);
      if (state.reloading && $('reloadFill')) $('reloadFill').style.width = `${Math.round(Math.max(0, Math.min(1, state.reloadProgress ?? 0)) * 100)}%`;
    }

    // Consumables
    if (state.consumables) {
      const meds = state.consumables.medkits || 0;
      const shds = state.consumables.shields || 0;
      setText($('consMedCnt'), meds);
      setText($('consShieldCnt'), shds);
      $('consMed')?.classList.toggle('has-item', meds > 0);
      $('consShield')?.classList.toggle('has-item', shds > 0);
    }

    // Prompt & Spectate
    if (state.prompt !== undefined) setText($('prompt'), state.prompt);
    const specKey = state.specTarget || '';
    if (specKey !== this.lastHud.spec) {
      this.lastHud.spec = specKey;
      $('spectatePill')?.classList.toggle('hidden', !specKey);
      if (specKey) setText($('spectateName'), specKey);
    }

    // Compass
    if (state.compassYaw !== undefined) this._updateCompass(state.compassYaw, state.minimapData?.pings);

    // Squad chips
    if (Array.isArray(state.squad) && state.squad.length > 0) {
      const sl = $('squadList');
      if (sl) {
        sl.innerHTML = state.squad.slice(0, 3).map(m => {
          const shP = Math.max(0, Math.min(100, (m.shield || 0)));
          const hpP = Math.max(0, Math.min(100, (m.hp || 0)));
          return `<div class="squad-chip"><div class="sq-name"><span>${escapeHtml(m.name)}</span><span>${Math.round(hpP)}</span></div><div class="sq-bar sh"><div style="width:${shP}%"></div></div><div class="sq-bar hp"><div style="width:${hpP}%"></div></div></div>`;
        }).join('');
      }
    }

    // Minimap (throttled ~20 Hz so zero canvas churn)
    if (state.minimapData) {
      const now = performance.now();
      if (now - this.lastMinimapDraw > 48) {
        this.lastMinimapDraw = now;
        this._drawMinimap(state.minimapData);
      }
    }
  }

  _updateCompass(yawRad, pings) {
    const deg = (((-yawRad * 180) / Math.PI) % 360 + 360) % 360;
    setText($('compassDeg'), String(Math.round(deg)).padStart(3, '0'));
    const vp = $('compassViewport');
    const strip = $('compassStrip');
    if (!vp || !strip) return;
    const w = vp.clientWidth || 420;
    const pxPerDeg = w / 150;
    strip.querySelectorAll('.compass-mark').forEach(el => {
      const d = Number(el.dataset.deg);
      let delta = d - deg;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      const x = w * 0.5 + delta * pxPerDeg;
      el.style.left = `${x}px`;
      el.style.opacity = Math.abs(delta) > 76 ? '0' : '1';
    });
    const pinsWrap = $('compassPins');
    if (pinsWrap && Array.isArray(pings)) {
      pinsWrap.innerHTML = '';
      // Optional directional pings passed with relative angleRad
      pings.forEach(p => {
        if (p.deg === undefined) return;
        let delta = p.deg - deg;
        while (delta > 180) delta -= 360;
        while (delta < -180) delta += 360;
        if (Math.abs(delta) > 76) return;
        const dot = document.createElement('span');
        dot.className = 'compass-pin';
        dot.style.left = `${w * 0.5 + delta * pxPerDeg}px`;
        dot.style.background = p.color || '#ffd24d';
        pinsWrap.appendChild(dot);
      });
    }
  }

  _drawMinimap(data) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const c = ctx.canvas;
    const w = c.width, h = c.height, half = w * 0.5;
    const bounds = Math.max(40, data.bounds || 130);
    const scale = (w * 0.44) / bounds;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#09152f';
    ctx.fillRect(0, 0, w, h);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(72,178,255,0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = (w / 4) * i;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }

    const toPx = (x, z) => [half + x * scale, half + z * scale];

    // POIs
    if (Array.isArray(data.pois)) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      data.pois.forEach(poi => {
        const [name, px, pz] = Array.isArray(poi) ? poi : [poi.name, poi.x, poi.z];
        const [sx, sy] = toPx(px, pz);
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
        if (name) ctx.fillText(String(name).split(' ')[0], sx, sy - 5);
      });
    }

    // Storm ring
    const zc = data.zoneCenter || { x: 0, z: 0 };
    const [zx, zy] = toPx(zc.x, zc.z);
    const zr = Math.max(2, (data.zoneRadius || bounds) * scale);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(zx, zy, zr, 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(150, 48, 255, 0.28)';
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#c86cff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(zx, zy, zr, 0, Math.PI * 2);
    ctx.stroke();

    // Pings
    if (Array.isArray(data.pings)) {
      data.pings.forEach(p => {
        const [sx, sy] = toPx(p.x, p.z);
        ctx.fillStyle = p.color || '#ffd24d';
        ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
      });
    }

    // Teammates
    if (Array.isArray(data.teammates)) {
      data.teammates.forEach(t => {
        const [sx, sy] = toPx(t.x, t.z);
        ctx.fillStyle = '#45f57b';
        ctx.beginPath(); ctx.arc(sx, sy, 3.5, 0, Math.PI * 2); ctx.fill();
      });
    }

    // Player arrow
    if (data.player) {
      const [px, py] = toPx(data.player.x, data.player.z);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-(data.player.yaw || 0));
      ctx.fillStyle = '#ffe347';
      ctx.strokeStyle = '#070e22';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4.8, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4.8, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  pushKillfeed(entry) {
    const feed = $('killfeed');
    if (!feed) return;
    const item = document.createElement('div');
    if (typeof entry === 'string') {
      item.className = 'kf-item';
      item.textContent = entry;
    } else {
      item.className = `kf-item${entry.isSelf ? ' self-kill' : ''}`;
      item.innerHTML = `${escapeHtml(entry.killer || '?')}<span class="kf-wpn">${escapeHtml(entry.weapon || '')}${entry.headshot ? ' <b class="kf-hs">&#9678;</b>' : ''}</span>${escapeHtml(entry.victim || '?')}`;
    }
    feed.appendChild(item);
    while (feed.children.length > 5) feed.firstChild.remove();
    setTimeout(() => item.remove(), 6000);
  }

  showDamageNumber({ screenX, screenY, amount, shield, headshot } = {}) {
    if (!this.dmgPool.length) return;
    const node = this.dmgPool[this.dmgCursor];
    this.dmgCursor = (this.dmgCursor + 1) % this.dmgPool.length;
    const jx = (Math.random() - 0.5) * 26;
    const jy = (Math.random() - 0.5) * 16;
    node.className = 'dmg-num';
    if (headshot) node.classList.add('headshot');
    else if (shield) node.classList.add('shield');
    node.textContent = String(Math.round(amount || 0));
    node.style.setProperty('--x', `${Math.round((screenX ?? innerWidth * 0.5) + jx)}px`);
    node.style.setProperty('--y', `${Math.round((screenY ?? innerHeight * 0.45) + jy)}px`);
    void node.offsetWidth; // trigger pooled CSS animation restart cleanly
    node.classList.add('pop');
  }

  showHitmarker(headshot = false, shieldBreak = false) {
    const hm = $('hitmarker');
    if (!hm) return;
    hm.classList.remove('active', 'headshot', 'shield-break');
    if (headshot) hm.classList.add('headshot');
    else if (shieldBreak) hm.classList.add('shield-break');
    void hm.offsetWidth;
    hm.classList.add('active');
    if (shieldBreak) {
      const sc = $('shieldCrackFlash');
      if (sc) {
        sc.style.opacity = '1';
        clearTimeout(this.shieldCrackTimer);
        this.shieldCrackTimer = setTimeout(() => { sc.style.opacity = '0'; }, 190);
      }
    }
  }

  flashDamage() {
    const el = $('damageFlash');
    if (!el) return;
    el.style.opacity = '1';
    clearTimeout(this.damageTimer);
    this.damageTimer = setTimeout(() => { el.style.opacity = '0'; }, 140);
  }

  showBanner(title, sub = '', color = '') {
    const b = $('banner');
    if (!b) return;
    setText($('bannerTitle'), title || '');
    setText($('bannerSub'), sub || '');
    if ($('bannerTitle')) $('bannerTitle').style.color = color || '';
    b.classList.remove('show');
    void b.offsetWidth;
    if (title) b.classList.add('show');
    clearTimeout(this.bannerTimer);
    if (title) this.bannerTimer = setTimeout(() => b.classList.remove('show'), 2600);
  }

  showMatchSummary({ victory, placement, total, kills, dmg, eloResult, canRematch } = {}) {
    this.setMode('gameover');
    const card = $('summaryCard');
    card?.classList.toggle('defeat', !victory);
    setText($('summaryCrown'), victory ? 'VICTORY ROYALE!' : 'ELIMINATED');
    setText($('summaryPlace'), `#${placement ?? 1} OF ${total ?? 12}`);
    setText($('sumKills'), kills ?? 0);
    setText($('sumDmg'), Math.round(dmg ?? 0));
    setText($('sumPlacement'), `#${placement ?? 1}`);

    const er = eloResult || {};
    const newRank = er.newRank || getRankForElo(this.profile.elo || 0);
    const delta = Math.round(er.delta || 0);
    colorRankEl($('sumRankBadge'), newRank);
    setText($('sumRankName'), newRank.name || newRank.label || newRank.id);
    const deltaEl = $('sumDelta');
    if (deltaEl) {
      deltaEl.textContent = `${delta >= 0 ? '+' : ''}${delta} ELO`;
      deltaEl.className = `delta ${delta >= 0 ? 'pos' : 'neg'}`;
    }
    const promo = $('sumPromoTag');
    if (promo) {
      promo.classList.toggle('hidden', !er.promoted && !er.demoted);
      setText(promo, er.promoted ? 'RANK UP!' : 'DEMOTED');
    }
    const newElo = Math.round(er.profile?.elo ?? this.profile.elo ?? 0);
    setText($('sumEloText'), newRank.nextElo ? `${newElo} / ${newRank.nextElo} ELO` : `${newElo} MAX ELO`);
    if ($('sumEloFill')) {
      $('sumEloFill').style.width = '0%';
      requestAnimationFrame(() => {
        if ($('sumEloFill')) $('sumEloFill').style.width = `${Math.max(0, Math.min(100, Math.round((newRank.progress ?? 0) * 100)))}%`;
      });
    }
    if ($('rematchBtn')) $('rematchBtn').classList.toggle('hidden', canRematch === false);
  }

  pushChat(msg) {
    if (!msg) return;
    const name = escapeHtml(msg.name || 'Player');
    const text = escapeHtml(msg.text || msg.emote || '');
    const html = `<strong>${name}:</strong> ${text}`;
    const partyLog = $('partyChatLog');
    if (partyLog) {
      const row = document.createElement('div');
      row.innerHTML = html;
      partyLog.appendChild(row);
      while (partyLog.children.length > 40) partyLog.firstChild.remove();
      partyLog.scrollTop = partyLog.scrollHeight;
    }
    const hudFeed = $('hudChatFeed');
    if (hudFeed) {
      const toast = document.createElement('div');
      toast.className = 'chat-toast';
      toast.innerHTML = html;
      hudFeed.appendChild(toast);
      while (hudFeed.children.length > 4) hudFeed.firstChild.remove();
      setTimeout(() => toast.remove(), 6500);
    }
  }

  toggleEmoteWheel(show) {
    const el = $('emoteWheel');
    if (!el) return;
    const next = show === undefined ? el.classList.contains('hidden') : !!show;
    el.classList.toggle('hidden', !next);
  }

  getCrosshairElement() {
    return $('crosshair');
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
