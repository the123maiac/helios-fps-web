// Helios FPS — MCPVP.com-inspired Rank Ladder (ST6 -> HT1), ELO Engine & Profile Persistence.
// Pure ES module, zero external dependencies. Safe in both browser and Node.js.

export const PROFILE_STORAGE_KEY = 'helios-fps-profile-v2';

export const TIERS = [
  { id: 'ST6', label: 'ST6', name: 'Starter 6',   color: '#7f8fa3', glow: 'rgba(127, 143, 163, 0.45)', minElo: 0 },
  { id: 'HT6', label: 'HT6', name: 'High Tier 6', color: '#9eb0c4', glow: 'rgba(158, 176, 196, 0.48)', minElo: 200 },
  { id: 'LT5', label: 'LT5', name: 'Low Tier 5',  color: '#67d18c', glow: 'rgba(103, 209, 140, 0.50)', minElo: 400 },
  { id: 'HT5', label: 'HT5', name: 'High Tier 5', color: '#39e07e', glow: 'rgba(57, 224, 126, 0.55)',  minElo: 650 },
  { id: 'LT4', label: 'LT4', name: 'Low Tier 4',  color: '#47b8ff', glow: 'rgba(71, 184, 255, 0.55)',  minElo: 900 },
  { id: 'HT4', label: 'HT4', name: 'High Tier 4', color: '#1f8bff', glow: 'rgba(31, 139, 255, 0.60)',  minElo: 1200 },
  { id: 'LT3', label: 'LT3', name: 'Low Tier 3',  color: '#9b70ff', glow: 'rgba(155, 112, 255, 0.60)', minElo: 1500 },
  { id: 'HT3', label: 'HT3', name: 'High Tier 3', color: '#c44fff', glow: 'rgba(196, 79, 255, 0.65)',  minElo: 1850 },
  { id: 'LT2', label: 'LT2', name: 'Low Tier 2',  color: '#ff6f94', glow: 'rgba(255, 111, 148, 0.65)', minElo: 2200 },
  { id: 'HT2', label: 'HT2', name: 'High Tier 2', color: '#ff4259', glow: 'rgba(255, 66, 89, 0.72)',   minElo: 2600 },
  { id: 'LT1', label: 'LT1', name: 'Low Tier 1',  color: '#ffba2e', glow: 'rgba(255, 186, 46, 0.75)',  minElo: 3000 },
  { id: 'HT1', label: 'HT1', name: 'Apex Mythic', color: '#ffe34d', glow: 'rgba(255, 227, 77, 0.90)',  minElo: 3500 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function safeFinite(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function getRankForElo(elo) {
  const safeElo = Math.max(0, Math.round(safeFinite(elo, 0)));
  let idx = 0;
  for (let i = TIERS.length - 1; i >= 0; i--) {
    if (safeElo >= TIERS[i].minElo) {
      idx = i;
      break;
    }
  }
  const tier = TIERS[idx];
  const nextTier = idx + 1 < TIERS.length ? TIERS[idx + 1] : null;
  const nextElo = nextTier ? nextTier.minElo : null;
  const progress = nextTier
    ? clamp((safeElo - tier.minElo) / Math.max(1, nextTier.minElo - tier.minElo), 0, 1)
    : 1;
  return {
    id: tier.id,
    label: tier.label,
    name: tier.name,
    color: tier.color,
    glow: tier.glow,
    minElo: tier.minElo,
    nextElo,
    progress,
    index: idx,
  };
}

export function computeMatchEloDelta({
  elo = 400,
  placement = 1,
  totalPlayers = 12,
  kills = 0,
  avgLobbyElo = 400,
  mode = 'br',
} = {}) {
  const playerElo = Math.max(0, safeFinite(elo, 400));
  const lobbyElo = Math.max(0, safeFinite(avgLobbyElo, playerElo));
  const total = Math.max(2, Math.round(safeFinite(totalPlayers, 12)));
  const place = clamp(Math.round(safeFinite(placement, total)), 1, total);
  const elims = Math.max(0, Math.round(safeFinite(kills, 0)));
  const normMode = String(mode || 'br').toLowerCase();

  // Expected score against lobby using standard logistic curve (scale 500 for smooth 12-tier climb)
  const expected = 1 / (1 + Math.pow(10, (lobbyElo - playerElo) / 500));

  let raw;
  if (normMode === 'duel' || normMode === '1v1' || total === 2) {
    const won = place === 1 ? 1 : 0;
    const k = playerElo >= 2600 ? 34 : playerElo >= 1500 ? 40 : 48;
    raw = k * (won - expected) + (won ? 8 : 0) + Math.min(elims, 5) * 3;
    return Math.round(clamp(raw, -48, 62));
  }

  // Battle Royale / Squads / FFA Arena placement + elimination formula
  const placementScore = (total - place) / Math.max(1, total - 1);
  const k = normMode === 'ffa' ? 54 : 68;
  const winBonus = place === 1 ? 18 : place <= 3 ? 6 : 0;
  const killBonus = Math.min(elims, 14) * (normMode === 'ffa' ? 5 : 7);
  // Protect lower-tier ST6/HT6 players from brutal losses so climb feels fun & motivating
  const floorScale = playerElo < 400 ? 0.55 : playerElo < 900 ? 0.78 : 1.0;

  raw = k * (placementScore - expected) + winBonus + killBonus;
  if (raw < 0) raw *= floorScale;
  return Math.round(clamp(raw, -40, 108));
}

function makeDefaultName() {
  const num = 100 + Math.floor(Math.random() * 899);
  return `Player${num}`;
}

export function createDefaultProfile() {
  return {
    name: makeDefaultName(),
    elo: 400,
    peakElo: 400,
    brElo: 400,
    duelElo: 400,
    wins: 0,
    matches: 0,
    kills: 0,
    deaths: 0,
    skin: '#2f6fe4',
    visor: '#3be8ff',
    trail: '#ffc726',
    crosshair: 'default',
    sensitivity: 1.0,
    adsSens: 0.65,
    fov: 78,
    volume: 0.7,
    showFps: true,
    quality: 'high',
  };
}

function sanitizeProfile(raw) {
  const d = createDefaultProfile();
  if (!raw || typeof raw !== 'object') return d;
  const cleanStr = (v, maxLen, fallback) => {
    if (typeof v !== 'string') return fallback;
    const t = v.trim().slice(0, maxLen);
    return t.length ? t : fallback;
  };
  const elo = Math.max(0, Math.round(safeFinite(raw.elo, d.elo)));
  const brElo = Math.max(0, Math.round(safeFinite(raw.brElo, elo)));
  const duelElo = Math.max(0, Math.round(safeFinite(raw.duelElo, elo)));
  const peakElo = Math.max(elo, brElo, duelElo, Math.round(safeFinite(raw.peakElo, elo)));
  const quality = raw.quality === 'low' || raw.quality === 'medium' || raw.quality === 'high'
    ? raw.quality
    : d.quality;

  return {
    name: cleanStr(raw.name, 18, d.name),
    elo,
    peakElo,
    brElo,
    duelElo,
    wins: Math.max(0, Math.round(safeFinite(raw.wins, 0))),
    matches: Math.max(0, Math.round(safeFinite(raw.matches, 0))),
    kills: Math.max(0, Math.round(safeFinite(raw.kills, 0))),
    deaths: Math.max(0, Math.round(safeFinite(raw.deaths, 0))),
    skin: cleanStr(raw.skin, 16, d.skin),
    visor: cleanStr(raw.visor, 16, d.visor),
    trail: cleanStr(raw.trail, 16, d.trail),
    crosshair: cleanStr(raw.crosshair, 20, d.crosshair),
    sensitivity: clamp(safeFinite(raw.sensitivity, d.sensitivity), 0.15, 4.0),
    adsSens: clamp(safeFinite(raw.adsSens, d.adsSens), 0.15, 2.0),
    fov: clamp(Math.round(safeFinite(raw.fov, d.fov)), 55, 110),
    volume: clamp(safeFinite(raw.volume, d.volume), 0, 1),
    showFps: typeof raw.showFps === 'boolean' ? raw.showFps : d.showFps,
    quality,
  };
}

function getStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadProfile() {
  const ls = getStorage();
  if (!ls) return createDefaultProfile();
  try {
    const raw = ls.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      const fresh = createDefaultProfile();
      ls.setItem(PROFILE_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    return sanitizeProfile(JSON.parse(raw));
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile) {
  const clean = sanitizeProfile(profile);
  const ls = getStorage();
  if (ls) {
    try {
      ls.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota / private mode failures
    }
  }
  return clean;
}

export function recordMatchResult(profile, summary = {}) {
  const p = sanitizeProfile(profile);
  const mode = String(summary.mode || 'br').toLowerCase();
  const isDuel = mode === 'duel' || mode === '1v1';
  const totalPlayers = Math.max(2, Math.round(safeFinite(summary.totalPlayers ?? summary.total, isDuel ? 2 : 12)));
  const placement = clamp(Math.round(safeFinite(summary.placement, totalPlayers)), 1, totalPlayers);
  const kills = Math.max(0, Math.round(safeFinite(summary.kills, 0)));
  const died = summary.died !== undefined ? Boolean(summary.died) : placement > 1;
  const currentModeElo = isDuel ? p.duelElo : p.brElo;

  const oldRank = getRankForElo(p.elo);
  const delta = Number.isFinite(Number(summary.forcedDelta))
    ? Math.round(Number(summary.forcedDelta))
    : computeMatchEloDelta({
        elo: currentModeElo,
        placement,
        totalPlayers,
        kills,
        avgLobbyElo: safeFinite(summary.avgLobbyElo, currentModeElo),
        mode,
      });

  const nextModeElo = Math.max(0, currentModeElo + delta);
  if (isDuel) p.duelElo = nextModeElo;
  else p.brElo = nextModeElo;

  // Overall competitive rating tracks the player's stronger ladder heavily + 25% of the other
  p.elo = Math.max(0, Math.round(Math.max(p.brElo, p.duelElo) * 0.8 + Math.min(p.brElo, p.duelElo) * 0.2));
  if (Number.isFinite(Number(summary.serverElo))) {
    p.elo = Math.max(0, Math.round(Number(summary.serverElo)));
  }
  p.peakElo = Math.max(p.peakElo, p.elo, p.brElo, p.duelElo);
  p.matches += 1;
  if (placement === 1) p.wins += 1;
  p.kills += kills;
  if (died) p.deaths += 1;

  const newRank = getRankForElo(p.elo);
  const actualDelta = Number.isFinite(Number(summary.forcedDelta))
    ? delta
    : (newRank.index !== oldRank.index || nextModeElo !== currentModeElo ? delta : 0);

  const saved = saveProfile(p);
  return {
    profile: saved,
    oldRank,
    newRank,
    delta: actualDelta,
    promoted: newRank.index > oldRank.index,
    demoted: newRank.index < oldRank.index,
  };
}

export function getBotSkillForElo(elo) {
  const rank = getRankForElo(elo);
  const t = rank.index / (TIERS.length - 1); // 0.0 (ST6) -> 1.0 (HT1)
  return {
    rankId: rank.id,
    label: rank.name,
    color: rank.color,
    accuracy: 0.24 + t * 0.56,            // 0.24 .. 0.80
    reactionMs: Math.round(780 - t * 540), // 780ms .. 240ms
    moveSpeedMul: 0.82 + t * 0.24,        // 0.82 .. 1.06
    strafeFreq: 0.55 + t * 1.45,          // 0.55 .. 2.00 Hz
    burstLen: Math.round(2 + t * 4),      // 2 .. 6 shots
    aggro: 0.35 + t * 0.58,               // 0.35 .. 0.93
    headshotChance: 0.04 + t * 0.24,      // 0.04 .. 0.28
  };
}
