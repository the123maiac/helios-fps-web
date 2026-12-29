// Helios FPS Web — Upgraded Procedural PBR Visual Kit (Zero external downloads).
// Single-draw animated shader sky w/ layered clouds, PMREM procedural envMap,
// Fresnel/foam animated water, Fortnite-style hex-grid energy storm wall,
// 512px PBR canvas textures (albedo + normal + roughness maps), stylized-hero
// articulated characters w/ rank glow & live color swap, high-detail FPS weapon
// viewmodels w/ holo sights & rarity strips, modular POI architecture & instanced
// foliage/rocks, and clean recursive GPU resource disposal.
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULT_PAL = {
  stucco: '#e3d3ae', stuccoTones: ['#d3bd8e', '#f0e2c0', '#c2a878'],
  roof: '#9a4f36', roofTones: ['#7e3f2a', '#b4654a', '#8a4630'],
  ground: '#7d6c48', groundTones: ['#67743e', '#96835a', '#4f5e36', '#b09a6c'],
  grassTones: ['#5c6e3a', '#7d8f4e', '#49602f'],
  moss: 0x5f7050, cypress: 0x2f4d2c, olive: 0x5c7247, pine: 0x35543a,
  rock: '#9a8a70', rockTones: ['#857458', '#b3a284', '#6f604a'],
};

const WEAPON_ACCENTS = {
  sidearm: 0x9fb6c9,
  pulse_rifle: 0x4db2ff,
  rapid_smg: 0x59f273,
  scattergun: 0xb859ff,
  longshot: 0xffc726,
};

// ---------- GPU disposal helpers ----------
export function disposeEnvMap(envTex) {
  if (!envTex) return;
  if (envTex.userData && envTex.userData._rt) {
    envTex.userData._rt.dispose();
    envTex.userData._rt = null;
  } else if (typeof envTex.dispose === 'function') {
    envTex.dispose();
  }
}

export function disposeMaterials(M) {
  if (!M || typeof M !== 'object') return;
  const seenTex = new Set();
  const seenMat = new Set();
  for (const mat of Object.values(M)) {
    if (!mat || !mat.isMaterial || seenMat.has(mat)) continue;
    seenMat.add(mat);
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
      const tex = mat[key];
      if (tex && !seenTex.has(tex)) {
        seenTex.add(tex);
        tex.dispose?.();
      }
    }
    mat.dispose?.();
  }
}

export function disposeObject(obj, { disposeMaterial = true, disposeTextures = true, onlyOwned = false } = {}) {
  if (!obj) return;
  if (obj.isTexture) {
    disposeEnvMap(obj);
    return;
  }
  const seenGeo = new Set();
  const seenMat = new Set();
  const seenTex = new Set();
  const killMat = mat => {
    if (!mat || seenMat.has(mat)) return;
    if (onlyOwned && !(mat.userData && mat.userData._owned)) return;
    seenMat.add(mat);
    if (disposeTextures) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) {
        const tex = mat[k];
        if (tex && !seenTex.has(tex)) {
          seenTex.add(tex);
          tex.dispose?.();
        }
      }
    }
    mat.dispose?.();
  };
  obj.traverse(node => {
    if (node.geometry && !seenGeo.has(node.geometry)) {
      seenGeo.add(node.geometry);
      node.geometry.dispose?.();
    }
    if (disposeMaterial && node.material) {
      if (Array.isArray(node.material)) node.material.forEach(killMat);
      else killMat(node.material);
    }
  });
}

// ---------- PBR canvas textures: albedo + normal + roughness maps ----------
function buildNormalAndRoughness(THREE, heightCanvas, strength, roughMin, roughMax, repeat, aniso) {
  const S = heightCanvas.width;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, S, S).data;
  const normCanvas = document.createElement('canvas');
  normCanvas.width = normCanvas.height = S;
  const nCtx = normCanvas.getContext('2d');
  const nImg = nCtx.createImageData(S, S);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = S;
  const rCtx = roughCanvas.getContext('2d');
  const rImg = rCtx.createImageData(S, S);

  const nd = nImg.data;
  const rd = rImg.data;
  const mask = S - 1;
  const isPow2 = (S & mask) === 0;
  const idxOf = (x, y) => {
    const wx = isPow2 ? (x & mask) : ((x + S) % S);
    const wy = isPow2 ? (y & mask) : ((y + S) % S);
    return (wy * S + wx) << 2;
  };
  const inv255 = 1 / 255;
  const rSpan = roughMax - roughMin;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) << 2;
      const hC = src[i] * inv255;
      const hL = src[idxOf(x - 1, y)] * inv255;
      const hR = src[idxOf(x + 1, y)] * inv255;
      const hU = src[idxOf(x, y - 1)] * inv255;
      const hD = src[idxOf(x, y + 1)] * inv255;
      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      nd[i] = (dx * inv * 0.5 + 0.5) * 255;
      nd[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
      nd[i + 2] = (inv * 0.5 + 0.5) * 255;
      nd[i + 3] = 255;

      // Crevices (low height) stay rougher, raised worn edges slightly smoother
      const rVal = Math.max(0, Math.min(1, roughMax - hC * rSpan)) * 255;
      rd[i] = rd[i + 1] = rd[i + 2] = rVal;
      rd[i + 3] = 255;
    }
  }
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeat, repeat);
  normalMap.anisotropy = aniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);
  roughnessMap.anisotropy = aniso;

  return { normalMap, roughnessMap };
}

function pbr(THREE, size, draw, opts = {}) {
  const {
    repeat = 1,
    roughMin = 0.55,
    roughMax = 0.92,
    metal = 0,
    normal = 2.2,
    normalScale = 0.95,
    color = 0xffffff,
    emissive = 0,
    emissiveIntensity = 1,
    envMapIntensity = 1.0,
    aniso = 8,
  } = opts;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const hc = document.createElement('canvas');
  hc.width = hc.height = size;
  const x = c.getContext('2d');
  const hx = hc.getContext('2d');
  hx.fillStyle = '#808080';
  hx.fillRect(0, 0, size, size);
  draw(x, hx, size);

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = aniso;

  const { normalMap, roughnessMap } = buildNormalAndRoughness(
    THREE, hc, normal, roughMin, roughMax, repeat, aniso
  );

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(normalScale, normalScale),
    roughnessMap,
    roughness: 1.0,
    metalness: metal,
    color,
    emissive,
    emissiveIntensity,
    envMapIntensity,
  });
}

function wrapOffsets(p, margin, S) {
  if (p < margin) return [0, S];
  if (p > S - margin) return [0, -S];
  return [0];
}

function speckle(x, hx, S, colors, n, rMin, rMax, rng, hAlpha = 0.25) {
  for (let i = 0; i < n; i++) {
    const px = rng() * S;
    const py = rng() * S;
    const r = rMin + rng() * (rMax - rMin);
    const col = colors[(rng() * colors.length) | 0];
    const alpha = 0.09 + rng() * 0.30;
    const hCol = rng() < 0.5 ? '#585858' : '#b2b2b2';
    const oxs = wrapOffsets(px, r + 1, S);
    const oys = wrapOffsets(py, r + 1, S);
    x.fillStyle = col;
    x.globalAlpha = alpha;
    hx.fillStyle = hCol;
    hx.globalAlpha = hAlpha;
    for (let xi = 0; xi < oxs.length; xi++) {
      for (let yi = 0; yi < oys.length; yi++) {
        const cx = px + oxs[xi];
        const cy = py + oys[yi];
        x.beginPath();
        x.arc(cx, cy, r, 0, 6.2832);
        x.fill();
        hx.beginPath();
        hx.arc(cx, cy, r, 0, 6.2832);
        hx.fill();
      }
    }
  }
  x.globalAlpha = 1;
  hx.globalAlpha = 1;
}

function ashlar(x, hx, S, base, tones, rng, rows = 5) {
  x.fillStyle = base;
  x.fillRect(0, 0, S, S);
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (S / 4);
    for (let cx = -1; cx < 3; cx++) {
      const bx = cx * (S / 2) + off;
      const by = r * rh;
      x.fillStyle = tones[(rng() * tones.length) | 0];
      x.globalAlpha = 0.38 + rng() * 0.44;
      x.fillRect(bx + 3, by + 3, S / 2 - 6, rh - 6);
      // Subtle top bevel highlight + bottom shadow
      x.fillStyle = 'rgba(255,250,238,0.16)';
      x.fillRect(bx + 3, by + 3, S / 2 - 6, 4);
      x.fillStyle = 'rgba(50,38,24,0.18)';
      x.fillRect(bx + 3, by + rh - 7, S / 2 - 6, 4);
      hx.fillStyle = '#a4a4a4';
      hx.globalAlpha = 0.6;
      hx.fillRect(bx + 4, by + 4, S / 2 - 8, rh - 8);
    }
  }
  x.globalAlpha = 1;
  hx.globalAlpha = 1;
  x.strokeStyle = 'rgba(84,66,44,0.68)';
  x.lineWidth = Math.max(3, S * 0.008);
  hx.strokeStyle = '#181818';
  hx.lineWidth = Math.max(5, S * 0.014);
  for (let r = 0; r <= rows; r++) {
    x.beginPath(); x.moveTo(0, r * rh); x.lineTo(S, r * rh); x.stroke();
    hx.beginPath(); hx.moveTo(0, r * rh); hx.lineTo(S, r * rh); hx.stroke();
    const off = (r % 2) * (S / 4);
    for (let cx = 0; cx < 2; cx++) {
      const vx = ((cx * (S / 2) + off) % S);
      x.beginPath(); x.moveTo(vx, r * rh); x.lineTo(vx, (r + 1) * rh); x.stroke();
      hx.beginPath(); hx.moveTo(vx, r * rh); hx.lineTo(vx, (r + 1) * rh); hx.stroke();
      if (vx === 0) {
        x.beginPath(); x.moveTo(S, r * rh); x.lineTo(S, (r + 1) * rh); x.stroke();
        hx.beginPath(); hx.moveTo(S, r * rh); hx.lineTo(S, (r + 1) * rh); hx.stroke();
      }
    }
  }
  speckle(x, hx, S, tones, Math.round(S * 5), 1, S * 0.012, rng, 0.2);
}

export function makeMaterials(THREE, palIn = DEFAULT_PAL) {
  const pal = { ...DEFAULT_PAL, ...(palIn || {}) };
  const rng = mulberry(20261228);
  const M = {};

  M.marble = pbr(THREE, 512, (x, hx, S) => {
    ashlar(x, hx, S, '#efe5d0', ['#f8f2e4', '#e3d4b4', '#d8c59e', '#f2e8cf'], rng, 4);
    for (let i = 0; i < 36; i++) {
      x.strokeStyle = i % 3 === 0 ? 'rgba(130,110,82,0.34)' : 'rgba(175,156,126,0.28)';
      x.beginPath();
      let px = rng() * S, py = 0;
      x.moveTo(px, py);
      while (py < S) {
        py += 18 + rng() * 28;
        px += (rng() - 0.5) * 44;
        x.lineTo(px, py);
      }
      x.lineWidth = 0.7 + rng() * 2.2;
      x.stroke();
    }
  }, { repeat: 0.35, roughMin: 0.22, roughMax: 0.58, normal: 1.9, normalScale: 0.85, envMapIntensity: 1.15 });

  M.limestone = pbr(THREE, 512, (x, hx, S) => {
    ashlar(x, hx, S, '#dbc69e', ['#ebdcb9', '#cbb082', '#c1a272', '#e4d2aa'], rng, 5);
    // Subtle weathering pores
    speckle(x, hx, S, ['#9a825c', '#efe2c4'], 900, 1, 3, rng, 0.35);
  }, { repeat: 0.4, roughMin: 0.68, roughMax: 0.96, normal: 2.8, envMapIntensity: 0.85 });

  M.stucco = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = pal.stucco;
    x.fillRect(0, 0, S, S);
    speckle(x, hx, S, pal.stuccoTones, 5200, 1.5, 9, rng, 0.16);
    for (let i = 0; i < 42; i++) {
      x.fillStyle = 'rgba(105,82,52,0.11)';
      x.fillRect(rng() * S, rng() * S * 0.5, 3 + rng() * 8, 50 + rng() * 140);
    }
    // Fine trowel sweeps
    x.strokeStyle = 'rgba(255,250,235,0.08)';
    for (let i = 0; i < 65; i++) {
      x.lineWidth = 4 + rng() * 9;
      x.beginPath();
      const sx = rng() * S, sy = rng() * S;
      x.arc(sx, sy, 22 + rng() * 44, rng() * 3, rng() * 3 + 1.1);
      x.stroke();
    }
  }, { repeat: 0.5, roughMin: 0.78, roughMax: 0.97, normal: 1.5, normalScale: 0.8, envMapIntensity: 0.78 });

  M.travertine = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = '#decba7';
    x.fillRect(0, 0, S, S);
    speckle(x, hx, S, ['#cab286', '#ecddb9', '#ba9c6e', '#f4e9cc'], 3800, 1.2, 7, rng, 0.24);
    x.strokeStyle = 'rgba(116,92,58,0.62)';
    x.lineWidth = 6;
    hx.strokeStyle = '#202020';
    hx.lineWidth = 10;
    for (let i = 0; i <= 2; i++) {
      x.beginPath(); x.moveTo((i * S) / 2, 0); x.lineTo((i * S) / 2, S); x.stroke();
      x.beginPath(); x.moveTo(0, (i * S) / 2); x.lineTo(S, (i * S) / 2); x.stroke();
      hx.beginPath(); hx.moveTo((i * S) / 2, 0); hx.lineTo((i * S) / 2, S); hx.stroke();
      hx.beginPath(); hx.moveTo(0, (i * S) / 2); hx.lineTo(S, (i * S) / 2); hx.stroke();
    }
  }, { repeat: 0.55, roughMin: 0.62, roughMax: 0.94, normal: 2.6, envMapIntensity: 0.9 });

  M.roofTile = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = pal.roof;
    x.fillRect(0, 0, S, S);
    const rows = 8, cols = 10, rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) {
      for (let cix = -1; cix <= cols; cix++) {
        const bx = cix * cw + (r % 2) * (cw / 2);
        const by = r * rh;
        const g = x.createLinearGradient(bx, by, bx + cw, by);
        g.addColorStop(0, 'rgba(0,0,0,0.42)');
        g.addColorStop(0.45, 'rgba(255,235,215,0.22)');
        g.addColorStop(1, 'rgba(0,0,0,0.46)');
        x.fillStyle = g;
        x.fillRect(bx, by, cw, rh);
        const hg = hx.createLinearGradient(bx, by, bx + cw, by);
        hg.addColorStop(0, '#242424');
        hg.addColorStop(0.5, '#e2e2e2');
        hg.addColorStop(1, '#242424');
        hx.fillStyle = hg;
        hx.fillRect(bx, by, cw, rh);
        x.fillStyle = 'rgba(0,0,0,0.38)';
        x.fillRect(bx, by + rh - 6, cw, 6);
        hx.fillStyle = '#0f0f0f';
        hx.fillRect(bx, by + rh - 8, cw, 8);
      }
    }
    speckle(x, hx, S, pal.roofTones, 1600, 1.5, 6, rng, 0.14);
  }, { repeat: 0.85, roughMin: 0.56, roughMax: 0.88, normal: 3.4, normalScale: 1.1, envMapIntensity: 0.92 });

  M.cedar = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = '#7e5838';
    x.fillRect(0, 0, S, S);
    const planks = 6, pw = S / planks;
    for (let p = 0; p < planks; p++) {
      x.fillStyle = `rgba(${92 + (rng() * 52) | 0},${58 + (rng() * 32) | 0},30,0.48)`;
      x.fillRect(p * pw, 0, pw, S);
      x.fillStyle = 'rgba(28,16,8,0.85)';
      x.fillRect(p * pw - 3, 0, 6, S);
      hx.fillStyle = '#141414';
      hx.fillRect(p * pw - 4, 0, 8, S);
      for (let i = 0; i < 42; i++) {
        x.strokeStyle = `rgba(${42 + (rng() * 62) | 0},${24 + (rng() * 38) | 0},12,${0.22 + rng() * 0.42})`;
        x.lineWidth = 1.2 + rng() * 3.4;
        x.beginPath();
        const px = p * pw + rng() * pw;
        x.moveTo(px, 0);
        x.lineTo(px + (rng() - 0.5) * 16, S);
        x.stroke();
      }
      for (let i = 0; i < 2; i++) {
        const kx = p * pw + pw * (0.28 + rng() * 0.44);
        const ky = rng() * S;
        x.strokeStyle = 'rgba(42,24,10,0.78)';
        x.lineWidth = 2.6;
        x.beginPath();
        x.arc(kx, ky, 5 + rng() * 7, 0, 6.2832);
        x.stroke();
      }
    }
  }, { repeat: 0.55, roughMin: 0.62, roughMax: 0.94, normal: 2.5, envMapIntensity: 0.85 });

  M.terrain = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = pal.ground;
    x.fillRect(0, 0, S, S);
    speckle(x, hx, S, pal.groundTones, 9800, 2, 16, rng, 0.30);
    x.lineWidth = 1.5;
    for (let i = 0; i < 3200; i++) {
      const col = pal.grassTones[(rng() * pal.grassTones.length) | 0];
      const alpha = 0.25 + rng() * 0.48;
      const px = rng() * S;
      const py = rng() * S;
      const dx = (rng() - 0.5) * 6;
      const dy = -5 - rng() * 9;
      const oxs = wrapOffsets(px, Math.abs(dx) + 2, S);
      const oys = wrapOffsets(py, Math.abs(dy) + 2, S);
      x.strokeStyle = col;
      x.globalAlpha = alpha;
      for (let xi = 0; xi < oxs.length; xi++) {
        for (let yi = 0; yi < oys.length; yi++) {
          const sx = px + oxs[xi];
          const sy = py + oys[yi];
          x.beginPath();
          x.moveTo(sx, sy);
          x.lineTo(sx + dx, sy + dy);
          x.stroke();
        }
      }
    }
    x.globalAlpha = 1;
  }, { repeat: 28, roughMin: 0.82, roughMax: 1.0, normal: 2.1, normalScale: 0.9, envMapIntensity: 0.72 });

  M.mosaic = pbr(THREE, 512, (x, hx, S) => {
    const cols = ['#2b8b94', '#40aeb4', '#decb92', '#236e79', '#efe4c0', '#1d5d6e'];
    const n = 12, cell = S / n;
    x.fillStyle = '#bfb088';
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        x.fillStyle = cols[(rng() * cols.length) | 0];
        x.fillRect(i * cell + 3, j * cell + 3, cell - 6, cell - 6);
        x.fillStyle = 'rgba(255,255,255,0.14)';
        x.fillRect(i * cell + 3, j * cell + 3, cell - 6, 4);
        hx.fillStyle = '#b4b4b4';
        hx.fillRect(i * cell + 4, j * cell + 4, cell - 8, cell - 8);
      }
    }
  }, { repeat: 4, roughMin: 0.16, roughMax: 0.48, metal: 0.16, normal: 2.3, envMapIntensity: 1.35 });

  M.rock = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = pal.rock;
    x.fillRect(0, 0, S, S);
    speckle(x, hx, S, pal.rockTones, 4600, 2, 18, rng, 0.42);
    x.strokeStyle = 'rgba(64,54,40,0.52)';
    for (let i = 0; i < 32; i++) {
      x.beginPath();
      let px = rng() * S, py = rng() * S;
      x.moveTo(px, py);
      for (let k = 0; k < 6; k++) {
        px += (rng() - 0.5) * 90;
        py += (rng() - 0.5) * 90;
        x.lineTo(px, py);
      }
      x.lineWidth = 1.4 + rng() * 3;
      x.stroke();
    }
  }, { repeat: 0.6, roughMin: 0.72, roughMax: 0.98, normal: 3.1, envMapIntensity: 0.78 });

  M.sand = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = '#dcbe86';
    x.fillRect(0, 0, S, S);
    speckle(x, hx, S, ['#caa86c', '#efd6a4', '#b89458'], 5600, 1.2, 6, rng, 0.2);
    for (let i = 0; i < 18; i++) {
      const yBase = (i * S) / 18;
      const drawWave = (ctx, lw, style) => {
        ctx.strokeStyle = style;
        ctx.lineWidth = lw;
        for (const oy of wrapOffsets(yBase, 14, S)) {
          ctx.beginPath();
          for (let px = 0; px <= S; px += 8) {
            ctx.lineTo(px, yBase + oy + Math.sin((px / S) * Math.PI * 2 * 5 + i) * 8);
          }
          ctx.stroke();
        }
      };
      drawWave(x, 4, 'rgba(155,122,68,0.34)');
      drawWave(hx, 8, '#bcbcbc');
    }
  }, { repeat: 8, roughMin: 0.80, roughMax: 0.98, normal: 1.9, envMapIntensity: 0.82 });

  M.trunk = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = '#5d452e';
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 95; i++) {
      x.strokeStyle = `rgba(${34 + (rng() * 44) | 0},${22 + (rng() * 28) | 0},12,${0.38 + rng() * 0.42})`;
      x.lineWidth = 2.5 + rng() * 5;
      x.beginPath();
      const px = rng() * S;
      x.moveTo(px, 0);
      x.bezierCurveTo(px + (rng() - 0.5) * 32, S * 0.33, px + (rng() - 0.5) * 32, S * 0.66, px + (rng() - 0.5) * 20, S);
      x.stroke();
      hx.strokeStyle = '#1c1c1c';
      hx.lineWidth = 6;
      hx.stroke();
    }
  }, { repeat: 2, roughMin: 0.78, roughMax: 0.98, normal: 3.1, envMapIntensity: 0.7 });

  const std = o => new THREE.MeshStandardMaterial(o);
  M.bronze = std({ color: 0x9b7742, roughness: 0.28, metalness: 0.93, envMapIntensity: 1.45 });
  M.gilded = std({ color: 0xf2c15a, roughness: 0.16, metalness: 0.98, emissive: 0x4d2f08, emissiveIntensity: 0.28, envMapIntensity: 1.75 });
  M.ironDark = std({ color: 0x38404a, roughness: 0.34, metalness: 0.90, envMapIntensity: 1.35 });
  M.gunMetal = std({ color: 0x56606d, roughness: 0.26, metalness: 0.92, envMapIntensity: 1.5 });
  M.glassWarm = std({ color: 0xffcf82, emissive: 0xffa038, emissiveIntensity: 1.85, roughness: 0.14, metalness: 0.15, envMapIntensity: 1.4 });
  M.glassCool = std({ color: 0x9be2ff, emissive: 0x1e6688, emissiveIntensity: 0.65, roughness: 0.06, metalness: 0.45, envMapIntensity: 1.8 });
  M.lantern = std({ color: 0xffe29c, emissive: 0xff9f34, emissiveIntensity: 2.9, roughness: 0.25 });
  M.coals = std({ color: 0x2c1508, emissive: 0xff6d1c, emissiveIntensity: 2.5, roughness: 0.9 });
  M.sunCore = std({ color: 0xffe39a, emissive: 0xffbb4d, emissiveIntensity: 3.5, roughness: 0.15, metalness: 0.7, envMapIntensity: 1.6 });
  M.moss = std({ color: pal.moss, roughness: 0.95, envMapIntensity: 0.7 });
  M.cypress = std({ color: pal.cypress, roughness: 0.88, flatShading: true, emissive: pal.cypress, emissiveIntensity: 0.14, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  M.olive = std({ color: pal.olive, roughness: 0.88, flatShading: true, emissive: pal.olive, emissiveIntensity: 0.16, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  M.pine = std({ color: pal.pine, roughness: 0.88, flatShading: true, emissive: pal.pine, emissiveIntensity: 0.18, side: THREE.DoubleSide, envMapIntensity: 0.75 });
  M.sandbag = std({ color: 0x9e8e66, roughness: 0.96, envMapIntensity: 0.7 });
  M.snow = std({ color: 0xf4f8fc, roughness: 0.62, metalness: 0.05, envMapIntensity: 1.15 });
  return M;
}

// ---------- procedural HDR-feel PMREM environment map ----------
export function createEnvMap(THREE, renderer, palIn = DEFAULT_PAL) {
  const pal = { ...DEFAULT_PAL, ...(palIn || {}) };
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader?.();

  const envScene = new THREE.Scene();
  const skyCol = new THREE.Color(pal.sky || 0x7fb8e8);
  const topCol = skyCol.clone().multiplyScalar(0.58).lerp(new THREE.Color(0x2d78c8), 0.45);
  const horizonCol = new THREE.Color(pal.fog || 0xf4e4c4);
  const groundCol = new THREE.Color(pal.ground || '#7d6c48').multiplyScalar(0.55);
  const sunCol = new THREE.Color(pal.sun || 0xffe4b8);
  const sunDir = new THREE.Vector3(-0.55, 0.56, -0.35).normalize();

  const domeGeo = new THREE.SphereGeometry(40, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: topCol },
      uMid: { value: skyCol },
      uHorizon: { value: horizonCol },
      uGround: { value: groundCol },
      uSunCol: { value: sunCol },
      uSunDir: { value: sunDir },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTop, uMid, uHorizon, uGround, uSunCol, uSunDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = y >= 0.0
          ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.25, y)), uTop, smoothstep(0.2, 0.85, y))
          : mix(uHorizon * 0.72, uGround, smoothstep(0.0, -0.45, y));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunCol * (pow(max(s, 1e-4), 180.0) * 5.2 + pow(max(s, 1e-4), 10.0) * 0.55);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  // Bright overhead bounce cards so metallic weapons/armor pop crisply
  const cardGeo = new THREE.PlaneGeometry(16, 16);
  const warmCard = new THREE.MeshBasicMaterial({ color: sunCol.clone().multiplyScalar(2.4), side: THREE.DoubleSide });
  const c1 = new THREE.Mesh(cardGeo, warmCard);
  c1.position.set(-14, 18, -10);
  c1.lookAt(0, 0, 0);
  envScene.add(c1);

  const coolCard = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x90d4ff).multiplyScalar(1.3), side: THREE.DoubleSide });
  const c2 = new THREE.Mesh(cardGeo, coolCard);
  c2.position.set(16, 12, 14);
  c2.lookAt(0, 0, 0);
  envScene.add(c2);

  const rt = pmrem.fromScene(envScene, 0.035);
  domeGeo.dispose(); domeMat.dispose();
  cardGeo.dispose(); warmCard.dispose(); coolCard.dispose();
  pmrem.dispose();

  rt.texture.userData = rt.texture.userData || {};
  rt.texture.userData._rt = rt;
  return rt.texture;
}

// ---------- Single-draw shader sky dome w/ animated volumetric clouds ----------
export function createSkyDome(THREE, def = {}) {
  const skyHex = def.sky ?? 0x7fb8e8;
  const fogHex = def.fog ?? 0xe8e2cc;
  const sunHex = def.sun ?? 0xffe3b8;
  const style = def.style || 'harbor';
  const topColor = style === 'dunes' ? 0x2c78c8 : style === 'pine' ? 0x2d6fb8 : 0x2674c8;
  const sunDir = new THREE.Vector3(-0.55, 0.56, -0.35).normalize();

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color(topColor) },
      uMid: { value: new THREE.Color(skyHex) },
      uHorizon: { value: new THREE.Color(fogHex).lerp(new THREE.Color(0xfff1d6), 0.35) },
      uGround: { value: new THREE.Color(fogHex).multiplyScalar(0.75) },
      uSunCol: { value: new THREE.Color(sunHex) },
      uSunDir: { value: sunDir },
      uCloudTint: { value: new THREE.Color(style === 'dunes' ? 0xfff3de : 0xffffff) },
      uCloudShade: { value: new THREE.Color(style === 'dunes' ? 0xc2b0a8 : 0x98b4d8) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uTop, uMid, uHorizon, uGround, uSunCol, uSunDir, uCloudTint, uCloudShade;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.07;
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 col = mix(uGround, uHorizon, smoothstep(-0.18, 0.02, h));
        col = mix(col, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uTop, smoothstep(0.18, 0.78, h));

        // Rayleigh/Mie solar glow + crisp sun disc
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunCol * pow(max(s, 1e-4), 520.0) * 3.8;
        col += uSunCol * pow(max(s, 1e-4), 14.0) * 0.38;
        col += mix(uHorizon, uSunCol, 0.35) * pow(max(1.0 - abs(d.y), 0.0), 7.0) * 0.24;

        // Animated dual-layer volumetric-feeling clouds (single draw call!)
        if (d.y > 0.025) {
          float plane = 1.0 / (d.y + 0.16);
          vec2 uv = d.xz * plane * 1.15;
          vec2 wind1 = vec2(uTime * 0.022, uTime * 0.008);
          vec2 wind2 = vec2(uTime * 0.041, -uTime * 0.011);

          float nBase = fbm(uv + wind1);
          float nDetail = fbm(uv * 2.4 - wind2);
          float density = smoothstep(0.47, 0.78, nBase * 0.78 + nDetail * 0.28);

          // Sample offset toward sun for self-shadowing + silver lining
          vec2 sunOff = uSunDir.xz * 0.16;
          float nSun = fbm(uv + wind1 + sunOff);
          float lit = clamp(0.48 + (nBase - nSun) * 2.2, 0.0, 1.0);
          float silver = pow(max(s, 1e-4), 6.0) * 0.55;

          vec3 cCol = mix(uCloudShade, uCloudTint, lit);
          cCol += uSunCol * silver * (1.0 - density * 0.45);

          // High wispy cirrus layer
          float cirrus = smoothstep(0.58, 0.88, fbm(uv * 0.65 + wind1 * 0.45 + vec2(3.1, -1.7))) * 0.28;
          float horizonFade = smoothstep(0.025, 0.22, d.y) * smoothstep(1.0, 0.96, d.y);
          col = mix(col, mix(uCloudTint, uSunCol, 0.22), cirrus * horizonFade);
          col = mix(col, cCol, density * horizonFade * 0.92);
        }

        gl_FragColor = vec4(col, 1.0);
      }`,
  });

  const geo = new THREE.SphereGeometry(780, 40, 22);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return {
    mesh,
    update(t) { mat.uniforms.uTime.value = t; },
    setSunDir(dir) { mat.uniforms.uSunDir.value.copy(dir).normalize(); },
  };
}

// ---------- Upgraded water shader: Fresnel, dual ripples, sparkle & foam ----------
export function createWaterMesh(THREE, radius = 14, y = 0.28, color = 0x1e8fa6, opts = {}) {
  const shallow = new THREE.Color(color);
  const deep = shallow.clone().multiplyScalar(0.32).lerp(new THREE.Color(0x062d42), 0.55);
  const sky = new THREE.Color(opts.skyColor ?? 0xbde4ff);
  const sunDir = opts.sunDir ? opts.sunDir.clone().normalize() : new THREE.Vector3(-0.55, 0.58, -0.35).normalize();
  const isRect = opts.width != null && opts.depth != null;

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: shallow },
      uDeep: { value: deep },
      uSky: { value: sky },
      uSunDir: { value: sunDir },
      uIsRect: { value: isRect ? 1.0 : 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime, uIsRect;
      uniform vec3 uShallow, uDeep, uSky, uSunDir;

      float wave(vec2 p, float t) {
        return sin(p.x * 1.35 + t * 1.45) * 0.42
             + sin(p.y * 1.85 - t * 1.75) * 0.32
             + sin((p.x + p.y) * 2.85 + t * 2.2) * 0.18
             + sin((p.x - p.y * 1.3) * 4.4 - t * 2.8) * 0.10;
      }

      void main() {
        vec2 p1 = vWorldPos.xz * 0.58 + vec2(uTime * 0.22, -uTime * 0.14);
        vec2 p2 = vWorldPos.xz * 0.92 + vec2(-uTime * 0.19, uTime * 0.27);
        float e = 0.07;
        float h = (wave(p1, uTime) + wave(p2, -uTime * 0.85)) * 0.5;
        float hx = (wave(p1 + vec2(e, 0.0), uTime) + wave(p2 + vec2(e, 0.0), -uTime * 0.85)) * 0.5 - h;
        float hz = (wave(p1 + vec2(0.0, e), uTime) + wave(p2 + vec2(0.0, e), -uTime * 0.85)) * 0.5 - h;
        vec3 N = normalize(vec3(-hx * 2.4, 1.0, -hz * 2.4));
        vec3 V = normalize(cameraPosition - vWorldPos);

        float ndv = max(dot(N, V), 0.0);
        float fres = 0.05 + 0.95 * pow(max(1.0 - ndv, 0.0), 3.6);

        // Edge distance (0 at shore, 1 interior)
        float edgeDist = uIsRect > 0.5
          ? min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)) * 2.0
          : clamp((0.5 - length(vUv - 0.5)) * 2.0, 0.0, 1.0);

        // Caustic shimmer beneath shallow water
        float caustic = pow(max(sin(p1.x * 3.1 + p2.y * 2.7) * sin(p2.x * 2.4 - p1.y * 3.5), 0.0), 2.0);
        vec3 bodyCol = mix(uShallow, uDeep, smoothstep(0.0, 0.48, edgeDist));
        bodyCol += vec3(0.24, 0.48, 0.52) * caustic * (1.0 - smoothstep(0.0, 0.6, edgeDist)) * 0.45;
        vec3 reflCol = mix(uSky, vec3(0.95, 0.98, 1.0), 0.16);
        vec3 col = mix(bodyCol, reflCol, fres * 0.72);

        // Sharp sun specular + broad glint sparkle
        vec3 H = normalize(V + uSunDir);
        float ndh = max(dot(N, H), 0.0);
        col += vec3(1.0, 0.9, 0.68) * pow(max(ndh, 1e-4), 320.0) * 1.45;
        col += vec3(0.95, 0.88, 0.72) * pow(max(ndh, 1e-4), 48.0) * 0.22;

        // Animated shoreline foam
        float foamNoise = 0.5 + 0.5 * sin(vWorldPos.x * 2.6 + uTime * 2.1) * cos(vWorldPos.z * 2.3 - uTime * 1.8);
        float foam = (1.0 - smoothstep(0.0, 0.11 + foamNoise * 0.07, edgeDist)) * smoothstep(0.0, 0.015, edgeDist);
        float rippleFoam = smoothstep(0.04, 0.09, edgeDist) * (1.0 - smoothstep(0.09, 0.17, edgeDist))
          * smoothstep(0.55, 0.85, sin(edgeDist * 55.0 - uTime * 3.2 + foamNoise * 2.4) * 0.5 + 0.5);
        col = mix(col, vec3(0.92, 0.97, 1.0), clamp(foam * 0.78 + rippleFoam * 0.35, 0.0, 0.85));

        float alpha = clamp(0.68 + fres * 0.28 + foam * 0.2, 0.0, 0.96) * smoothstep(0.0, 0.025, edgeDist);
        gl_FragColor = vec4(col, alpha);
      }`,
  });

  const geo = isRect
    ? new THREE.PlaneGeometry(opts.width, opts.depth, 1, 1)
    : new THREE.CircleGeometry(radius, 48);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.receiveShadow = true;

  return {
    mesh,
    update(t) { mat.uniforms.uTime.value = t; },
  };
}

// ---------- Fortnite-style electric purple/cyan hex-grid storm wall ----------
export function createStormWall(THREE, radius = 140, height = 65) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uRadius: { value: radius },
      uHeight: { value: height },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime, uRadius, uHeight;

      // Fast tiled hex-grid SDF edge detector
      float hexEdge(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
        vec2 g = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
        g = abs(g);
        float d = max(dot(g, s * 0.5), g.x);
        return smoothstep(0.41, 0.495, d);
      }

      void main() {
        float circum = max(6.28318 * uRadius, 20.0);
        vec2 uvHex = vec2(vUv.x * (circum * 0.28), vUv.y * (uHeight * 0.28) - uTime * 0.55);
        float hex = hexEdge(uvHex);

        float scan = 0.5 + 0.5 * sin(vUv.y * 42.0 - uTime * 3.8 + sin(vUv.x * 24.0 + uTime * 1.4) * 1.6);
        float bolt = pow(max(0.5 + 0.5 * sin(vUv.x * 110.0 + sin(vUv.y * 16.0 - uTime * 6.5) * 4.5 + uTime * 5.0), 0.0), 10.0);
        float groundRim = 1.0 - smoothstep(0.0, 0.14, vUv.y);
        float topFade = 1.0 - smoothstep(0.68, 1.0, vUv.y);

        vec3 purple = vec3(0.48, 0.12, 0.92);
        vec3 magenta = vec3(0.86, 0.24, 1.0);
        vec3 cyan = vec3(0.16, 0.92, 1.0);

        vec3 col = mix(purple, magenta, scan * 0.65);
        col = mix(col, cyan, hex * (0.45 + 0.55 * scan));
        col += cyan * groundRim * 0.95;
        col += vec3(0.82, 0.72, 1.0) * bolt * 0.75;

        float alpha = (0.16 + hex * 0.28 + groundRim * 0.42 + bolt * 0.24) * topFade;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
      }`,
  });

  const geo = new THREE.CylinderGeometry(1, 1, height, 80, 1, true);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = height * 0.5;
  mesh.scale.set(radius, 1, radius);
  mesh.frustumCulled = false;

  return {
    mesh,
    setRadius(r) {
      const safeR = Math.max(0.5, r);
      mesh.scale.set(safeR, 1, safeR);
      mat.uniforms.uRadius.value = safeR;
    },
    update(t) { mat.uniforms.uTime.value = t; },
  };
}

// ---------- Geometry helpers ----------
export function bev(THREE, w, h, d, r = 0.045) {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.32));
}

function normalizeForMerge(THREE, g) {
  const out = g.index ? g.toNonIndexed() : g;
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) {
    const count = out.attributes.position.count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only common standard attributes so mergeGeometries never fails
  for (const attr of Object.keys(out.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      out.deleteAttribute(attr);
    }
  }
  return out;
}

export class GeoBucket {
  constructor(THREE) {
    this.THREE = THREE;
    this.byMat = new Map();
    this._mat = new THREE.Matrix4();
    this._pos = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._scale = new THREE.Vector3();
  }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = normalizeForMerge(this.THREE, geo);
    this._pos.set(x, y, z);
    this._euler.set(rx, ry, rz);
    this._quat.setFromEuler(this._euler);
    this._scale.set(sx, sy, sz);
    this._mat.compose(this._pos, this._quat, this._scale);
    g.applyMatrix4(this._mat);
    if (!this.byMat.has(mat)) this.byMat.set(mat, []);
    this.byMat.get(mat).push(g);
    return this;
  }
  build(scene, { shadow = true, receiveShadow = true } = {}) {
    const meshes = [];
    for (const [mat, geos] of this.byMat) {
      if (geos.length === 0) continue;
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (geos.length > 1) geos.forEach(g => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new this.THREE.Mesh(merged, mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = receiveShadow;
      if (scene) scene.add(mesh);
      meshes.push(mesh);
    }
    this.byMat.clear();
    return meshes;
  }
}

export function columnGeo(THREE, h, broken = false, rng = Math.random) {
  const parts = [];
  const push = (g, y) => { g.translate(0, y, 0); parts.push(normalizeForMerge(THREE, g)); };
  push(new THREE.CylinderGeometry(0.78, 0.92, 0.34, 18), 0.17);
  const torus = new THREE.TorusGeometry(0.58, 0.13, 8, 20);
  torus.rotateX(Math.PI / 2);
  push(torus, 0.44);
  const shaftH = broken ? h * (0.34 + rng() * 0.22) : h;
  const shaft = new THREE.CylinderGeometry(0.44, 0.54, shaftH, 32, 5, false);
  const pos = shaft.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), pz = pos.getZ(i), py = pos.getY(i);
    const a = Math.atan2(pz, px), r = Math.hypot(px, pz);
    if (r > 0.05) {
      const flute = 1 - 0.055 * (0.5 + 0.5 * Math.cos(a * 16));
      const entasis = 1 + 0.045 * Math.sin((py / shaftH + 0.5) * Math.PI);
      pos.setX(i, px * flute * entasis);
      pos.setZ(i, pz * flute * entasis);
    }
    if (broken && py > shaftH * 0.42) {
      pos.setY(i, py + (Math.sin(a * 5.3) * 0.5 + Math.cos(a * 9.1) * 0.3) * 0.34);
    }
  }
  shaft.computeVertexNormals();
  push(shaft, 0.52 + shaftH / 2);
  if (!broken) {
    const topTorus = new THREE.TorusGeometry(0.5, 0.1, 8, 20);
    topTorus.rotateX(Math.PI / 2);
    push(topTorus, 0.58 + shaftH);
    push(new THREE.CylinderGeometry(0.74, 0.46, 0.42, 18), 0.82 + shaftH);
    push(bev(THREE, 1.5, 0.26, 1.5, 0.05), 1.16 + shaftH);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

export function archWallGeo(THREE, w, h, t, archW = 2.2, archH = 3.4) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  const hole = new THREE.Path(), aw = archW / 2, spring = archH - aw;
  hole.moveTo(-aw, 0); hole.lineTo(-aw, spring);
  hole.absarc(0, spring, aw, Math.PI, 0, true);
  hole.lineTo(aw, 0); hole.closePath();
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: t, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 18,
  });
  g.translate(0, 0, -t / 2);
  return g;
}

export function windowWallGeo(THREE, w, h, t, wins = 2) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  for (let i = 0; i < wins; i++) {
    const cx = wins === 1 ? 0 : -w / 4 + (i * w) / 2;
    const ww = 0.62, y0 = h * 0.38, y1 = h * 0.78;
    const hole = new THREE.Path();
    hole.moveTo(cx - ww, y0); hole.lineTo(cx - ww, y1 - ww);
    hole.absarc(cx, y1 - ww, ww, Math.PI, 0, true);
    hole.lineTo(cx + ww, y0); hole.closePath();
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, {
    depth: t, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 14,
  });
  g.translate(0, 0, -t / 2);
  return g;
}

export function pitchedRoofGeo(THREE, w, d, h) {
  const hw = w / 2, hd = d / 2;
  const verts = [], uvs = [], idx = [];
  const quad = (a, b, c, dd) => {
    const base = verts.length / 3;
    verts.push(...a, ...b, ...c, ...dd);
    uvs.push(0, 0, w / 3, 0, w / 3, 1.6, 0, 1.6);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, 0], [-hw, h, 0]);
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, 0], [hw, h, 0]);
  const tri = (a, b, c) => {
    const base = verts.length / 3;
    verts.push(...a, ...b, ...c);
    uvs.push(0, 0, 1, 0, 0.5, 1);
    idx.push(base, base + 1, base + 2);
  };
  tri([-hw, 0, -hd], [-hw, 0, hd], [-hw, h, 0]);
  tri([hw, 0, hd], [hw, 0, -hd], [hw, h, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function pedimentGeo(THREE, w, h, t) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  g.translate(0, 0, -t / 2);
  return g;
}

export function domeGeo(THREE, r, squash = 0.72) {
  const g = new THREE.SphereGeometry(r, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, squash, 1);
  return g;
}

export function stairsGeo(THREE, w, steps, rise, run) {
  const parts = [];
  for (let i = 0; i < steps; i++) {
    const g = bev(THREE, w, rise * (i + 1), run, 0.03);
    g.translate(0, (rise * (i + 1)) / 2, -run * i);
    parts.push(normalizeForMerge(THREE, g));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

export function blobGeo(THREE, r, seed, rough = 0.32, detail = 2) {
  const rng = mulberry(seed);
  const g = new THREE.IcosahedronGeometry(r, detail);
  const pos = g.attributes.position, v = new THREE.Vector3();
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (!seen.has(key)) {
      const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 - seed * 0.7) * Math.sin(v.z * 3.7 + seed * 1.3);
      seen.set(key, 1 + n * rough + (rng() - 0.5) * rough * 0.5);
    }
    v.multiplyScalar(seen.get(key));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function treeGeos(THREE, kind, seed) {
  const rng = mulberry(seed);
  const trunkParts = [], leafParts = [];
  const addT = (g, x, y, z, rz = 0, rx = 0) => {
    g.rotateZ(rz); g.rotateX(rx); g.translate(x, y, z);
    trunkParts.push(normalizeForMerge(THREE, g));
  };
  const addL = (g, x, y, z, sy = 1) => {
    g.scale(1, sy, 1); g.translate(x, y, z);
    leafParts.push(normalizeForMerge(THREE, g));
  };
  if (kind === 'cypress') {
    addT(new THREE.CylinderGeometry(0.13, 0.24, 1.7, 8), 0, 0.85, 0, (rng() - 0.5) * 0.08);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      addL(blobGeo(THREE, 1.12 - t * 0.62, seed + i * 17, 0.24, 1),
        (rng() - 0.5) * 0.28, 2.1 + i * 1.25, (rng() - 0.5) * 0.28, 1.5);
    }
  } else if (kind === 'pine') {
    addT(new THREE.CylinderGeometry(0.2, 0.42, 3.4, 9), 0, 1.7, 0, (rng() - 0.5) * 0.07);
    for (let i = 0; i < 6; i++) {
      const t = i / 5, r = 2.5 - t * 1.75;
      const cone = new THREE.ConeGeometry(r, 1.7, 10, 2);
      const pos = cone.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const px = pos.getX(j), pz = pos.getZ(j);
        const a = Math.atan2(pz, px);
        const droop = 1 + Math.sin(a * 7 + seed + i) * 0.09;
        pos.setX(j, px * droop); pos.setZ(j, pz * droop);
        pos.setY(j, pos.getY(j) - Math.hypot(px, pz) * 0.14);
      }
      cone.computeVertexNormals();
      addL(cone, 0, 3.1 + i * 1.02, 0);
    }
  } else if (kind === 'palm') {
    let x = 0, y = 0;
    const lean = 0.16 + rng() * 0.14;
    for (let i = 0; i < 6; i++) {
      addT(new THREE.CylinderGeometry(0.19 - i * 0.016, 0.23 - i * 0.016, 1.05, 8),
        x, y + 0.5, 0, -lean * (0.4 + i * 0.22));
      x += Math.sin(lean * (0.4 + i * 0.22)) * 1.0;
      y += 0.98;
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
      const frond = new THREE.PlaneGeometry(0.85, 4.2, 1, 6);
      const pos = frond.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const py = pos.getY(j), t = py / 4.2 + 0.5;
        pos.setZ(j, -t * t * 1.9);
        pos.setX(j, pos.getX(j) * (1 - t * 0.75));
      }
      frond.computeVertexNormals();
      frond.rotateX(-Math.PI / 2 + 0.5);
      frond.rotateY(a);
      frond.translate(x, y + 0.25, 0);
      leafParts.push(normalizeForMerge(THREE, frond));
    }
    addL(blobGeo(THREE, 0.55, seed + 99, 0.2, 1), x, y, 0);
  } else {
    addT(new THREE.CylinderGeometry(0.3, 0.55, 2.3, 9), 0, 1.15, 0, (rng() - 0.5) * 0.3);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + rng();
      addT(new THREE.CylinderGeometry(0.09, 0.2, 1.9, 7),
        Math.cos(a) * 0.75, 2.9, Math.sin(a) * 0.75, Math.cos(a) * 0.75, -Math.sin(a) * 0.75);
      addL(blobGeo(THREE, 1.35 + rng() * 0.5, seed + i * 31, 0.36, 1),
        Math.cos(a) * 1.45, 3.9 + rng() * 0.7, Math.sin(a) * 1.45, 0.82);
    }
    addL(blobGeo(THREE, 1.7, seed + 7, 0.36, 1), 0, 4.7, 0, 0.85);
  }
  const trunk = mergeGeometries(trunkParts, false);
  const leaves = mergeGeometries(leafParts, false);
  trunkParts.forEach(p => p.dispose());
  leafParts.forEach(p => p.dispose());
  return { trunk, leaves };
}

export function grassGeo(THREE) {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const blade = new THREE.ConeGeometry(0.055, 0.62, 4);
    blade.translate(0, 0.31, 0);
    blade.rotateZ(0.34);
    blade.rotateY(a);
    blade.translate(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
    parts.push(normalizeForMerge(THREE, blade));
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return merged;
}

export function cloudTexture(THREE, seed = 5) {
  const rng = mulberry(seed), S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  for (let i = 0; i < 42; i++) {
    const px = S * 0.5 + (rng() - 0.5) * S * 0.55;
    const py = S * 0.52 + (rng() - 0.5) * S * 0.34;
    const r = 14 + rng() * 44;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const shade = py > S * 0.6 ? '220,224,235' : '255,252,245';
    g.addColorStop(0, `rgba(${shade},${0.18 + rng() * 0.22})`);
    g.addColorStop(1, `rgba(${shade},0)`);
    x.fillStyle = g;
    x.beginPath(); x.arc(px, py, r, 0, 6.2832); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function softParticleTexture(THREE) {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.5);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.22)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- Rich POI Architecture & Instanced Prop Helpers ----------
export function makeColumn(THREE, M, opts = {}) {
  const { h = 5.0, broken = false, seed = 1, x = 0, y = 0, z = 0, bucket = null } = opts;
  const rng = mulberry(seed);
  const geo = columnGeo(THREE, h, broken, rng);
  if (bucket) {
    bucket.add(geo, M.marble, x, y, z);
    geo.dispose();
    return bucket;
  }
  const mesh = new THREE.Mesh(geo, M.marble);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function makeArch(THREE, M, opts = {}) {
  const { w = 9, h = 5.8, t = 0.6, archW = 3.2, archH = 4.2, x = 0, y = 0, z = 0, ry = 0, bucket = null } = opts;
  const geo = archWallGeo(THREE, w, h, t, archW, archH);
  if (bucket) {
    bucket.add(geo, M.limestone, x, y, z, 0, ry);
    bucket.add(bev(THREE, w + 0.5, 0.34, t + 0.35, 0.05), M.travertine, x, y + h + 0.16, z, 0, ry);
    geo.dispose();
    return bucket;
  }
  const grp = new THREE.Group();
  grp.position.set(x, y, z);
  grp.rotation.y = ry;
  const wall = new THREE.Mesh(geo, M.limestone);
  wall.castShadow = wall.receiveShadow = true;
  grp.add(wall);
  const cap = new THREE.Mesh(bev(THREE, w + 0.5, 0.34, t + 0.35, 0.05), M.travertine);
  cap.position.y = h + 0.16;
  cap.castShadow = cap.receiveShadow = true;
  grp.add(cap);
  return grp;
}

export function makeBuilding(THREE, M, opts = {}) {
  const {
    w = 12, d = 10, h = 4.6, style = 'harbor', seed = 1,
    x = 0, y = 0, z = 0, ry = 0, hasPorch = true, hasDome = (style === 'dunes'),
  } = opts;
  const rng = mulberry(seed);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;

  const L = new GeoBucket(THREE);
  const wall = style === 'pine' ? M.cedar : M.stucco;
  L.add(bev(THREE, w + 1.4, 0.55, d + 1.4, 0.09), M.limestone, 0, 0.27, 0);
  L.add(archWallGeo(THREE, w, h, 0.42, 2.3, 3.3), wall, 0, 0.5, d / 2);
  L.add(windowWallGeo(THREE, w, h, 0.42, 2), wall, 0, 0.5, -d / 2);
  L.add(windowWallGeo(THREE, d, h, 0.42, 2), wall, -w / 2, 0.5, 0, 0, Math.PI / 2);
  L.add(windowWallGeo(THREE, d, h, 0.42, 2), wall, w / 2, 0.5, 0, 0, Math.PI / 2);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        L.add(bev(THREE, 0.62, 0.5, 0.62, 0.06), M.limestone, sx * w / 2, 0.85 + i * (h / 4), sz * d / 2);
      }
    }
  }
  L.add(bev(THREE, w + 0.55, 0.34, d + 0.55, 0.06), M.travertine, 0, h + 0.55, 0);

  if (hasDome) {
    const r = Math.min(w, d) * 0.5;
    L.add(domeGeo(THREE, r, 0.78), M.roofTile, 0, h + 0.7, 0);
    L.add(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 8), M.gilded, 0, h + 0.7 + r * 0.82, 0);
    L.add(new THREE.SphereGeometry(0.2, 12, 10), M.gilded, 0, h + 1.15 + r * 0.82, 0);
  } else {
    const rh = 1.7 + rng() * 1.1;
    L.add(pitchedRoofGeo(THREE, w + 1.7, d + 1.7, rh), M.roofTile, 0, h + 0.7, 0);
    L.add(new THREE.CylinderGeometry(0.17, 0.17, w + 1.5, 10), M.bronze, 0, h + 0.7 + rh, 0, 0, 0, Math.PI / 2);
    for (const sx of [-1, 1]) {
      L.add(pedimentGeo(THREE, d, rh * 0.92, 0.4), wall, sx * (w / 2 - 0.1), h + 0.68, 0, 0, Math.PI / 2);
    }
    const chx = w * 0.3;
    L.add(bev(THREE, 0.85, 2.1, 0.85, 0.07), M.limestone, chx, h + rh * 0.75, 0);
    L.add(bev(THREE, 1.1, 0.24, 1.1, 0.05), M.travertine, chx, h + rh * 0.75 + 1.12, 0);
    L.add(bev(THREE, 0.6, 0.3, 0.6, 0.05), M.ironDark, chx, h + rh * 0.75 + 1.3, 0);
  }

  if (hasPorch) {
    for (const sx of [-1, 1]) {
      L.add(columnGeo(THREE, 2.7, false, rng), M.marble, sx * (w / 2 - 1.1), 0.5, d / 2 + 2.1);
    }
    L.add(bev(THREE, w - 0.6, 0.24, 2.9, 0.06), M.roofTile, 0, 4.35, d / 2 + 1.25, 0.16);
    L.add(stairsGeo(THREE, 3.4, 3, 0.3, 0.8), M.travertine, 0, 0, d / 2 + 2.2);
  }

  L.build(g);

  // World-space AABB colliders rotated to match doorway face at local +Z
  const c = Math.cos(ry), s = Math.sin(ry);
  const rotBox = (lx, ly, lz, sx, sy, sz) => {
    const wx = x + lx * c + lz * s;
    const wz = z - lx * s + lz * c;
    const wsx = Math.abs(sx * c) + Math.abs(sz * s);
    const wsz = Math.abs(sx * s) + Math.abs(sz * c);
    return {
      min: new THREE.Vector3(wx - wsx / 2, y + ly - sy / 2, wz - wsz / 2),
      max: new THREE.Vector3(wx + wsx / 2, y + ly + sy / 2, wz + wsz / 2),
    };
  };
  const seg = Math.max(0.5, (w - 2.5) / 2);
  const colliders = [
    rotBox(0, h / 2 + 0.5, -d / 2, w, h, 0.6),
    rotBox(-w / 2, h / 2 + 0.5, 0, 0.6, h, d),
    rotBox(w / 2, h / 2 + 0.5, 0, 0.6, h, d),
    rotBox(-1.25 - seg / 2, h / 2 + 0.5, d / 2, seg, h, 0.6),
    rotBox(1.25 + seg / 2, h / 2 + 0.5, d / 2, seg, h, 0.6),
  ];
  return { group: g, colliders };
}

export function makeTower(THREE, M, opts = {}) {
  const { h = 14, lighthouse = false, x = 0, y = 0, z = 0 } = opts;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const L = new GeoBucket(THREE);
  const flames = [], lights = [];

  L.add(new THREE.CylinderGeometry(3.6, 4.3, 1.1, 22), M.limestone, 0, 0.55, 0);
  L.add(new THREE.CylinderGeometry(2.5, 3.4, h, 22), lighthouse ? M.stucco : M.limestone, 0, 1 + h / 2, 0);
  for (let i = 1; i <= 3; i++) {
    L.add(new THREE.TorusGeometry(3.35 - i * 0.28, 0.16, 8, 26), M.travertine, 0, 1 + (h * i) / 4, 0, Math.PI / 2);
  }
  if (lighthouse) {
    for (let i = 0; i < 3; i++) {
      L.add(new THREE.CylinderGeometry(3.05 - i * 0.3, 3.2 - i * 0.3, h * 0.16, 22, 1, true),
        i % 2 ? M.roofTile : M.marble, 0, 1 + h * (0.18 + i * 0.3), 0);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7, r = 3.15 - i * 0.18;
    L.add(bev(THREE, 0.55, 1.15, 0.18, 0.07), M.glassWarm, Math.sin(a) * r, 2.6 + (i * h) / 4.4, Math.cos(a) * r, 0, a);
  }
  const topY = 1 + h;
  L.add(new THREE.CylinderGeometry(3.6, 2.9, 0.55, 22), M.travertine, 0, topY + 0.27, 0);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    L.add(new THREE.CylinderGeometry(0.07, 0.1, 0.85, 8), M.marble, Math.sin(a) * 3.35, topY + 0.95, Math.cos(a) * 3.35);
  }
  L.add(new THREE.TorusGeometry(3.35, 0.09, 8, 36), M.bronze, 0, topY + 1.42, 0, Math.PI / 2);
  if (lighthouse) {
    L.add(new THREE.CylinderGeometry(1.5, 1.7, 2.0, 14), M.ironDark, 0, topY + 1.5, 0);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), M.lantern);
    lamp.position.y = topY + 1.55;
    g.add(lamp);
    flames.push(lamp);
    const Lgt = new THREE.PointLight(0xffc266, 60, 55, 1.7);
    Lgt.position.y = topY + 1.6;
    g.add(Lgt);
    lights.push(Lgt);
    L.add(new THREE.ConeGeometry(2.2, 1.7, 16), M.roofTile, 0, topY + 3.3, 0);
    L.add(new THREE.SphereGeometry(0.24, 12, 10), M.gilded, 0, topY + 4.35, 0);
  } else {
    L.add(new THREE.ConeGeometry(3.7, 3.4, 20), M.roofTile, 0, topY + 2.2, 0);
    L.add(new THREE.CylinderGeometry(0.06, 0.1, 1.5, 8), M.gilded, 0, topY + 4.4, 0);
    L.add(new THREE.SphereGeometry(0.22, 12, 10), M.gilded, 0, topY + 5.2, 0);
  }
  L.add(archWallGeo(THREE, 3.4, 3.6, 0.5, 1.9, 3.1), M.limestone, 0, 0, 3.35);
  L.build(g);

  const colliders = [{
    min: new THREE.Vector3(x - 3.2, y - 1, z - 3.2),
    max: new THREE.Vector3(x + 3.2, y + h + 1, z + 3.2),
  }];
  return { group: g, colliders, flames, lights };
}

export function makeTreeInstanced(THREE, M, kind, transforms, { seed = 1000, castShadow = true } = {}) {
  const leafMat = { cypress: M.cypress, olive: M.olive, pine: M.pine, palm: M.olive }[kind] || M.olive;
  const { trunk, leaves } = treeGeos(THREE, kind, seed);
  const count = transforms.length;
  const trunkMesh = new THREE.InstancedMesh(trunk, M.trunk, count);
  const leafMesh = new THREE.InstancedMesh(leaves, leafMat, count);
  trunkMesh.castShadow = leafMesh.castShadow = castShadow;
  trunkMesh.receiveShadow = leafMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const tr = transforms[i];
    dummy.position.set(tr.x || 0, tr.y || 0, tr.z || 0);
    dummy.rotation.set(tr.rx || 0, tr.ry || 0, tr.rz || 0);
    dummy.scale.set(tr.sx ?? tr.s ?? 1, tr.sy ?? tr.s ?? 1, tr.sz ?? tr.s ?? 1);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  trunkMesh.instanceMatrix.needsUpdate = true;
  leafMesh.instanceMatrix.needsUpdate = true;
  const group = new THREE.Group();
  group.add(trunkMesh, leafMesh);
  return { group, trunkMesh, leafMesh };
}

export function makeGrassInstanced(THREE, M, transforms, { color = 0x6d8a4a } = {}) {
  const geo = grassGeo(THREE);
  const mat = new THREE.MeshStandardMaterial({
    color, roughness: 0.96, flatShading: true, envMapIntensity: 0.72,
  });
  const im = new THREE.InstancedMesh(geo, mat, transforms.length);
  im.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const tr = transforms[i];
    dummy.position.set(tr.x || 0, tr.y || 0, tr.z || 0);
    dummy.rotation.set(0, tr.ry || 0, 0);
    dummy.scale.setScalar(tr.s ?? 1);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  return im;
}

export function makeRockInstanced(THREE, M, transforms, { seed = 4242, castShadow = true } = {}) {
  const geo = blobGeo(THREE, 1, seed, 0.4, 1);
  const im = new THREE.InstancedMesh(geo, M.rock, transforms.length);
  im.castShadow = castShadow;
  im.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const tr = transforms[i];
    const s = tr.s ?? 1;
    dummy.position.set(tr.x || 0, tr.y ?? s * 0.32, tr.z || 0);
    dummy.rotation.set(tr.rx || 0, tr.ry || 0, tr.rz || 0);
    dummy.scale.set(tr.sx ?? s, tr.sy ?? s * 0.68, tr.sz ?? s);
    dummy.updateMatrix();
    im.setMatrixAt(i, dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  return im;
}

// ---------- High-detail weapon models (world + loot + viewmodel) ----------
function ownMat(mat) {
  mat.userData = mat.userData || {};
  mat.userData._owned = true;
  return mat;
}

function getDefaultWeaponMats(THREE) {
  return {
    gunMetal: ownMat(new THREE.MeshStandardMaterial({ color: 0x56606d, roughness: 0.25, metalness: 0.92, envMapIntensity: 1.55 })),
    ironDark: ownMat(new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.34, metalness: 0.88, envMapIntensity: 1.35 })),
    cedar: ownMat(new THREE.MeshStandardMaterial({ color: 0x7b5333, roughness: 0.72, metalness: 0.05 })),
    glassCool: ownMat(new THREE.MeshStandardMaterial({ color: 0x8be4ff, emissive: 0x1e88b8, emissiveIntensity: 0.85, roughness: 0.06, metalness: 0.45, transparent: true, opacity: 0.72 })),
    bronze: ownMat(new THREE.MeshStandardMaterial({ color: 0xba8d44, roughness: 0.3, metalness: 0.92 })),
  };
}

export function gunModel(THREE, M_in, weaponId, accent = null) {
  const M = M_in || getDefaultWeaponMats(THREE);
  const wId = typeof weaponId === 'string' ? weaponId : (weaponId?.id || 'pulse_rifle');
  const col = accent ?? (typeof weaponId === 'object' ? weaponId?.accent : null) ?? WEAPON_ACCENTS[wId] ?? 0x4db2ff;

  const g = new THREE.Group();
  const magGroup = new THREE.Group();
  const accentMat = ownMat(new THREE.MeshStandardMaterial({
    color: col,
    roughness: 0.22,
    metalness: 0.85,
    emissive: col,
    emissiveIntensity: 0.42,
    envMapIntensity: 1.6,
  }));
  const glowStripMat = ownMat(new THREE.MeshStandardMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: 1.9,
    roughness: 0.2,
    metalness: 0.4,
  }));
  const gripMat = ownMat(new THREE.MeshStandardMaterial({ color: 0x1f2329, roughness: 0.82, metalness: 0.2 }));

  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const P = {
    sidearm:     { len: 0.34, barrel: 0.16, mag: 0.16, stock: 0,    scope: 0, hg: 0.10, w: 0.068 },
    pulse_rifle: { len: 0.62, barrel: 0.36, mag: 0.30, stock: 0.25, scope: 1, hg: 0.32, w: 0.075 },
    rapid_smg:   { len: 0.45, barrel: 0.20, mag: 0.36, stock: 0.15, scope: 1, hg: 0.22, w: 0.072 },
    scattergun:  { len: 0.58, barrel: 0.44, mag: 0.10, stock: 0.27, scope: 0, hg: 0.34, w: 0.086 },
    longshot:    { len: 0.78, barrel: 0.60, mag: 0.24, stock: 0.32, scope: 2, hg: 0.40, w: 0.080 },
  }[wId] || { len: 0.6, barrel: 0.32, mag: 0.3, stock: 0.24, scope: 1, hg: 0.3, w: 0.075 };

  // Two-tone beveled receiver + upper slide/rail
  add(bev(THREE, P.w, 0.132, P.len, 0.026), M.gunMetal, 0, 0, 0);
  add(bev(THREE, P.w + 0.008, 0.052, P.len * 0.72, 0.02), M.ironDark, 0, 0.056, -0.03);
  for (let i = 0; i < 7; i++) {
    add(bev(THREE, 0.05, 0.02, 0.034, 0.006), M.ironDark, 0, 0.092, -P.len * 0.32 + i * P.len * 0.1);
  }
  // Rarity glowing side strips
  for (const sx of [-1, 1]) {
    add(bev(THREE, 0.012, 0.016, P.len * 0.62, 0.004), glowStripMat, sx * (P.w * 0.52), 0.014, -0.02);
  }
  add(bev(THREE, P.w + 0.004, 0.028, P.len * 0.56, 0.01), accentMat, 0, -0.044, -0.04);

  // Handguard + vent holes + barrel + ported muzzle brake
  const hgZ = -(P.len / 2 + P.hg / 2 - 0.02);
  add(bev(THREE, P.w - 0.007, 0.095, P.hg, 0.026), gripMat, 0, -0.008, hgZ);
  for (let i = 0; i < 4; i++) {
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8), M.ironDark,
        sx * (P.w * 0.48), 0.012, -(P.len / 2 + 0.05 + (i * P.hg) / 4.2), 0, 0, Math.PI / 2);
    }
  }
  const barrelZ = -(P.len / 2 + P.hg + P.barrel / 2 - 0.04);
  const bRad = wId === 'scattergun' ? 0.034 : wId === 'longshot' ? 0.024 : 0.020;
  add(new THREE.CylinderGeometry(bRad, bRad * 1.05, P.barrel, 14), M.ironDark, 0, 0.018, barrelZ, Math.PI / 2);
  const muzzleZ = barrelZ - P.barrel / 2 - 0.036;
  const mbScale = wId === 'longshot' ? 1.45 : wId === 'scattergun' ? 1.25 : 1.0;
  add(new THREE.CylinderGeometry(0.032 * mbScale, 0.032 * mbScale, 0.075 * mbScale, 12), M.gunMetal, 0, 0.018, muzzleZ, Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    add(new THREE.TorusGeometry(0.034 * mbScale, 0.007, 6, 12), M.ironDark, 0, 0.018, muzzleZ - 0.022 + i * 0.022);
  }

  // Weapon-specific iconic details
  if (wId === 'scattergun') {
    // Ribbed pump handle + magazine tube + 4 brass/red shells
    add(bev(THREE, 0.068, 0.068, 0.22, 0.024), M.cedar, 0, -0.055, -(P.len / 2 + P.hg * 0.55));
    add(new THREE.CylinderGeometry(0.022, 0.022, P.hg + P.barrel * 0.72, 10), M.ironDark, 0, -0.032, barrelZ + 0.08, Math.PI / 2);
    const shellRed = ownMat(new THREE.MeshStandardMaterial({ color: 0xcc2e2e, roughness: 0.45 }));
    for (let i = 0; i < 4; i++) {
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.052, 8), shellRed, 0.052, 0.005, -0.1 + i * 0.034);
      add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.016, 8), M.bronze, 0.052, -0.022, -0.1 + i * 0.034);
    }
  } else if (wId === 'rapid_smg') {
    // Vertical angled foregrip
    add(bev(THREE, 0.036, 0.13, 0.045, 0.012), gripMat, 0, -0.10, hgZ - 0.02, 0.18);
  } else if (wId === 'sidearm') {
    // Under-rail laser module
    add(bev(THREE, 0.04, 0.034, 0.09, 0.008), M.ironDark, 0, -0.055, -(P.len * 0.48));
    add(new THREE.SphereGeometry(0.008, 8, 8), glowStripMat, 0, -0.055, -(P.len * 0.48 + 0.046)).castShadow = false;
  } else if (wId === 'longshot') {
    // Folded bipod legs under handguard
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 8), M.ironDark, sx * 0.042, -0.068, hgZ - 0.08, Math.PI / 2 - 0.08, 0, sx * 0.08);
    }
  }

  // Detachable curved magazine group (animated on reload!)
  const magSegs = 4;
  for (let i = 0; i < magSegs; i++) {
    const t = i / magSegs;
    add(bev(THREE, 0.050, P.mag / magSegs + 0.022, 0.085 - t * 0.02, 0.014),
      i === magSegs - 1 ? accentMat : M.ironDark,
      0, -0.10 - t * P.mag * 0.92, -0.05 - Math.sin(t * 0.9) * 0.07, 0.16 + t * 0.3, 0, 0, magGroup);
  }
  g.add(magGroup);

  // Pistol grip + trigger guard + rarity trigger
  add(bev(THREE, 0.054, 0.19, 0.074, 0.022), gripMat, 0, -0.15, P.len * 0.3, 0.38);
  add(new THREE.TorusGeometry(0.050, 0.008, 6, 14, Math.PI), M.ironDark, 0, -0.10, P.len * 0.13, 0, Math.PI / 2, Math.PI);
  add(bev(THREE, 0.014, 0.054, 0.02, 0.005), accentMat, 0, -0.115, P.len * 0.16, 0.3);

  // Stock + cheek rest + butt pad
  if (P.stock > 0) {
    add(bev(THREE, 0.058, 0.10, P.stock, 0.024), gripMat, 0, -0.015, P.len / 2 + P.stock / 2 - 0.02, -0.06);
    add(bev(THREE, 0.064, 0.044, P.stock * 0.62, 0.018), M.ironDark, 0, 0.046, P.len / 2 + P.stock * 0.42);
    add(bev(THREE, 0.068, 0.168, 0.04, 0.016), gripMat, 0, -0.045, P.len / 2 + P.stock - 0.01, -0.06);
  }

  // Holographic reflex sight / ballistic sniper scope / fiber-optic irons
  if (P.scope === 1) {
    add(bev(THREE, 0.048, 0.042, 0.09, 0.01), M.ironDark, 0, 0.118, -0.02);
    add(new THREE.TorusGeometry(0.039, 0.008, 8, 22), M.ironDark, 0, 0.174, -0.02);
    add(new THREE.CircleGeometry(0.034, 18), M.glassCool, 0, 0.174, -0.02, 0, Math.PI).castShadow = false;
    const dot = add(new THREE.SphereGeometry(0.0055, 8, 8),
      ownMat(new THREE.MeshBasicMaterial({ color: col })), 0, 0.174, -0.016);
    dot.castShadow = false;
    const ring = add(new THREE.TorusGeometry(0.014, 0.0018, 6, 18),
      ownMat(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78 })), 0, 0.174, -0.016);
    ring.castShadow = false;
  } else if (P.scope === 2) {
    add(bev(THREE, 0.042, 0.06, 0.04, 0.01), M.ironDark, 0, 0.13, 0.06);
    add(bev(THREE, 0.042, 0.06, 0.04, 0.01), M.ironDark, 0, 0.13, -0.14);
    add(new THREE.CylinderGeometry(0.044, 0.044, 0.35, 18), M.ironDark, 0, 0.20, -0.04, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.058, 0.048, 0.10, 18), M.gunMetal, 0, 0.20, -0.23, Math.PI / 2);
    add(new THREE.CircleGeometry(0.049, 18), M.glassCool, 0, 0.20, -0.281, 0, Math.PI).castShadow = false;
    add(new THREE.CylinderGeometry(0.030, 0.030, 0.045, 12), accentMat, 0, 0.262, -0.04);
    add(new THREE.CylinderGeometry(0.030, 0.030, 0.045, 12), accentMat, 0.062, 0.20, -0.04, 0, 0, Math.PI / 2);
  } else {
    add(bev(THREE, 0.012, 0.05, 0.014, 0.004), glowStripMat, 0, 0.125, -(P.len / 2 + P.hg * 0.72)).castShadow = false;
    add(bev(THREE, 0.052, 0.044, 0.016, 0.005), M.ironDark, 0, 0.12, P.len * 0.36);
  }

  add(bev(THREE, 0.088, 0.024, 0.04, 0.009), M.ironDark, 0, 0.045, P.len / 2 + 0.02);
  add(bev(THREE, 0.01, 0.045, 0.11, 0.005), M.ironDark, P.w * 0.54, 0.02, -0.02);

  g.userData.muzzle = new THREE.Vector3(0, 0.018, muzzleZ - 0.055);
  g.userData.sightY = P.scope === 2 ? 0.20 : P.scope === 1 ? 0.174 : 0.13;
  g.userData.mag = magGroup;
  g.userData.accentMat = accentMat;
  g.userData.glowStripMat = glowStripMat;
  return g;
}

export function viewHands(THREE, accentColor = 0x4db2ff) {
  const glove = ownMat(new THREE.MeshStandardMaterial({ color: 0x242830, roughness: 0.78, metalness: 0.15 }));
  const suit = ownMat(new THREE.MeshStandardMaterial({ color: 0x3b4d63, roughness: 0.65, metalness: 0.2 }));
  const trim = ownMat(new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.75 }));
  const g = new THREE.Group();
  const hand = (x, y, z, rz) => {
    const h = new THREE.Group();
    h.position.set(x, y, z);
    h.rotation.z = rz;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), glove);
    palm.scale.set(0.95, 1.2, 1.05);
    h.add(palm);
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.035, 3, 6), glove);
      finger.position.set(-0.03 + i * 0.02, -0.045, -0.028);
      finger.rotation.x = 1.9;
      h.add(finger);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.04, 3, 6), glove);
    thumb.position.set(0.045, -0.01, -0.03);
    thumb.rotation.set(1.2, 0, -0.7);
    h.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.16, 10), suit);
    cuff.position.set(0, 0.1, 0.1);
    cuff.rotation.x = 1.1;
    h.add(cuff);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 16), trim);
    band.position.set(0, 0.055, 0.055);
    band.rotation.x = 1.1 - Math.PI / 2;
    h.add(band);
    g.add(h);
    return h;
  };
  hand(0.005, -0.21, 0.10, 0.25);
  hand(-0.01, -0.09, -0.42, -0.20);
  return g;
}

// Contract export: high-detail FPS viewmodel group w/ hands, rarity accent & holo sight
export function createViewModel(THREE, weaponDef, M_in = null) {
  const id = typeof weaponDef === 'string' ? weaponDef : (weaponDef?.id || 'pulse_rifle');
  const accent = (typeof weaponDef === 'object' ? weaponDef?.accent : null) ?? WEAPON_ACCENTS[id] ?? 0x4db2ff;
  const grp = new THREE.Group();
  const gun = gunModel(THREE, M_in, id, accent);
  const scale = id === 'sidearm' ? 0.72 : id === 'longshot' ? 0.90 : 0.88;
  gun.scale.setScalar(scale);
  grp.add(gun);

  const hands = viewHands(THREE, accent);
  if (id === 'sidearm') hands.position.set(0, 0.03, 0.09);
  grp.add(hands);

  // Never cast shadows from the local FPS viewmodel (eliminates shadow acne)
  grp.traverse(n => { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; } });

  grp.userData.gun = gun;
  grp.userData.hands = hands;
  grp.userData.mag = gun.userData.mag;
  grp.userData.muzzle = gun.userData.muzzle.clone().multiplyScalar(scale);
  grp.userData.sightY = (gun.userData.sightY || 0.17) * scale;
  grp.userData.accentMat = gun.userData.accentMat;
  return grp;
}

// ---------- Stylized-Hero Articulated Character (Lobby + Remote + Bots) ----------
export function createCharacterModel(THREE, opts = {}) {
  const {
    bodyColor = 0x2b6cb8,
    visorColor = 0x40f2ff,
    rankColor = 0x9fb6c9,
    isLocalLobby = false,
    M = null,
    weaponId = 'pulse_rifle',
  } = opts;

  const suitMat = ownMat(new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.48, metalness: 0.18, envMapIntensity: 1.25 }));
  const armorMat = ownMat(new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.36, metalness: 0.65, envMapIntensity: 1.4 }));
  const visorMat = ownMat(new THREE.MeshStandardMaterial({ color: visorColor, emissive: visorColor, emissiveIntensity: 2.1, roughness: 0.08, metalness: 0.65, envMapIntensity: 1.8 }));
  const rankMat = ownMat(new THREE.MeshStandardMaterial({ color: rankColor, emissive: rankColor, emissiveIntensity: 0.55, roughness: 0.24, metalness: 0.85, envMapIntensity: 1.65 }));
  const skinMat = ownMat(new THREE.MeshStandardMaterial({ color: 0xe6bc96, roughness: 0.62, metalness: 0.02 }));

  const group = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.98;
  group.add(hips);

  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Pelvis + glowing tactical belt + side pouches
  add(hips, bev(THREE, 0.40, 0.24, 0.26, 0.08), armorMat, 0, 0.02, 0);
  add(hips, bev(THREE, 0.44, 0.08, 0.29, 0.03), rankMat, 0, 0.16, 0);
  for (const sx of [-1, 1]) {
    add(hips, bev(THREE, 0.12, 0.16, 0.09, 0.03), suitMat, sx * 0.23, 0.02, 0.10);
  }

  // Athletic tapered torso + chest armor plate + glowing core badge + thruster pack
  const torso = new THREE.Group();
  torso.position.y = 0.14;
  hips.add(torso);
  const chest = add(torso, new THREE.CylinderGeometry(0.28, 0.20, 0.58, 14), suitMat, 0, 0.30, 0);
  chest.scale.z = 0.72;
  add(torso, bev(THREE, 0.46, 0.48, 0.17, 0.06), armorMat, 0, 0.32, -0.13);
  add(torso, bev(THREE, 0.36, 0.10, 0.05, 0.02), rankMat, 0, 0.49, -0.22);
  add(torso, new THREE.OctahedronGeometry(0.065), visorMat, 0, 0.34, -0.235);
  for (let i = 0; i < 3; i++) {
    add(torso, bev(THREE, 0.10, 0.14, 0.06, 0.02), suitMat, -0.13 + i * 0.13, 0.16, -0.22);
  }
  // Sleek jet/gear backpack w/ glowing rank canister
  add(torso, bev(THREE, 0.38, 0.48, 0.19, 0.07), armorMat, 0, 0.31, 0.23);
  add(torso, new THREE.CylinderGeometry(0.065, 0.065, 0.40, 10), rankMat, 0.12, 0.33, 0.35);
  add(torso, new THREE.CylinderGeometry(0.05, 0.07, 0.30, 10), visorMat, -0.11, 0.30, 0.34);

  // Stylized angular helmet + curved glowing visor + headset fins
  const headG = new THREE.Group();
  headG.position.y = 0.68;
  torso.add(headG);
  add(headG, new THREE.CylinderGeometry(0.075, 0.09, 0.14, 10), skinMat, 0, -0.02, 0);
  const head = add(headG, new THREE.SphereGeometry(0.155, 18, 14), armorMat, 0, 0.15, 0);
  head.scale.set(0.94, 1.06, 1.02);
  const helm = add(headG, new THREE.SphereGeometry(0.188, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), suitMat, 0, 0.18, 0);
  helm.scale.set(0.99, 1.0, 1.06);
  add(headG, new THREE.TorusGeometry(0.175, 0.024, 8, 20), rankMat, 0, 0.21, 0, Math.PI / 2.25);
  add(headG, bev(THREE, 0.255, 0.092, 0.065, 0.036), visorMat, 0, 0.155, -0.145, -0.10);
  for (const sx of [-1, 1]) {
    add(headG, new THREE.CylinderGeometry(0.056, 0.056, 0.05, 12), armorMat, sx * 0.165, 0.14, 0, 0, 0, Math.PI / 2);
    add(headG, bev(THREE, 0.02, 0.11, 0.05, 0.008), rankMat, sx * 0.185, 0.21, 0.02, -0.2);
  }

  // Arms + shoulder pauldrons + elbow bracers + weapon mount
  function makeArm(side) {
    const sh = new THREE.Group();
    sh.position.set(side * 0.32, 0.52, 0);
    torso.add(sh);
    const pauldron = add(sh, new THREE.SphereGeometry(0.15, 12, 10), suitMat, side * 0.035, 0.035, 0);
    pauldron.scale.set(1.05, 0.80, 1.05);
    add(sh, bev(THREE, 0.04, 0.10, 0.16, 0.014), rankMat, side * 0.13, 0.04, 0);
    add(sh, new THREE.CylinderGeometry(0.084, 0.074, 0.33, 10), suitMat, 0, -0.17, 0);
    const el = new THREE.Group();
    el.position.y = -0.35;
    sh.add(el);
    add(el, new THREE.SphereGeometry(0.075, 10, 8), armorMat, 0, 0, 0);
    add(el, new THREE.CylinderGeometry(0.068, 0.058, 0.31, 10), suitMat, 0, -0.155, 0);
    add(el, bev(THREE, 0.11, 0.20, 0.13, 0.038), armorMat, 0, -0.165, -0.045);
    const hand = add(el, new THREE.SphereGeometry(0.074, 10, 8), armorMat, 0, -0.35, 0);
    hand.scale.set(0.9, 1.12, 1.0);
    return { sh, el, hand };
  }
  const armR = makeArm(1);
  const armL = makeArm(-1);

  // Weapon mount on torso (cleaner sightline during aim/run/lobby!)
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.18, 0.26, -0.44);
  torso.add(weaponMount);

  // Legs + thigh holster + glowing knee guard + stylized boots
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.14, -0.08, 0);
    hips.add(hip);
    add(hip, new THREE.CylinderGeometry(0.115, 0.09, 0.44, 10), suitMat, 0, -0.22, 0);
    add(hip, bev(THREE, 0.15, 0.19, 0.075, 0.03), armorMat, side * 0.02, -0.20, -0.09);
    const knee = new THREE.Group();
    knee.position.y = -0.46;
    hip.add(knee);
    const pad = add(knee, new THREE.SphereGeometry(0.095, 10, 8), rankMat, 0, 0, -0.035);
    pad.scale.set(1.0, 1.0, 0.68);
    add(knee, new THREE.CylinderGeometry(0.086, 0.068, 0.42, 10), suitMat, 0, -0.21, 0);
    add(knee, bev(THREE, 0.135, 0.12, 0.30, 0.045), armorMat, 0, -0.44, -0.065);
    add(knee, bev(THREE, 0.145, 0.052, 0.32, 0.022), rankMat, 0, -0.50, -0.065);
    return { hip, knee };
  }
  const legR = makeLeg(1);
  const legL = makeLeg(-1);

  // Optional lobby pedestal aura ring under feet (glows w/ rankColor!)
  let rankRing = null;
  if (isLocalLobby) {
    const ringMat = ownMat(new THREE.MeshBasicMaterial({
      color: rankColor, transparent: true, opacity: 0.72, side: THREE.DoubleSide,
    }));
    rankRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 48), ringMat);
    rankRing.rotation.x = -Math.PI / 2;
    rankRing.position.y = 0.02;
    group.add(rankRing);
  }

  let currentWeapon = null;
  function setWeapon(nextWeaponId) {
    if (currentWeapon) {
      weaponMount.remove(currentWeapon);
      disposeObject(currentWeapon, { disposeMaterial: true, disposeTextures: false, onlyOwned: true });
      currentWeapon = null;
    }
    if (!nextWeaponId) return;
    const id = typeof nextWeaponId === 'string' ? nextWeaponId : nextWeaponId.id;
    const accent = (typeof nextWeaponId === 'object' ? nextWeaponId.accent : null) ?? rankColor ?? WEAPON_ACCENTS[id];
    const gun = gunModel(THREE, M, id, accent);
    gun.scale.setScalar(id === 'sidearm' ? 0.78 : 0.90);
    weaponMount.add(gun);
    currentWeapon = gun;
  }

  function setColors({ bodyColor: bCol, visorColor: vCol, rankColor: rCol } = {}) {
    if (bCol != null) suitMat.color.set(bCol);
    if (vCol != null) { visorMat.color.set(vCol); visorMat.emissive.set(vCol); }
    if (rCol != null) {
      rankMat.color.set(rCol);
      rankMat.emissive.set(rCol);
      if (rankRing) rankRing.material.color.set(rCol);
    }
  }

  function setPose(speed = 0, crouch = false, aim = false, t = 0) {
    const run = Math.min(1, speed / 6.0);
    const freq = 2.4 + speed * 0.85;
    const s = Math.sin(t * freq);
    const s2 = Math.sin(t * freq + Math.PI);
    const crouchK = crouch ? 1 : 0;

    const baseHipY = crouchK ? 0.66 : 0.98;
    hips.position.y = baseHipY + Math.abs(Math.cos(t * freq)) * 0.065 * run + Math.sin(t * 1.9) * 0.015;
    hips.rotation.z = s * 0.055 * run;

    legR.hip.rotation.x = crouchK * -0.78 + s * 0.82 * run;
    legL.hip.rotation.x = crouchK * -0.68 + s2 * 0.82 * run;
    legR.knee.rotation.x = crouchK * 1.15 + Math.max(0, -s) * 1.1 * run + 0.05;
    legL.knee.rotation.x = crouchK * 1.05 + Math.max(0, -s2) * 1.1 * run + 0.05;

    torso.rotation.y = isLocalLobby && run < 0.05 ? Math.sin(t * 0.65) * 0.08 - 0.12 : s * 0.12 * run;
    torso.rotation.x = crouchK * 0.24 + (aim ? 0.08 : 0.09 * run) + Math.sin(t * 1.9) * 0.018;

    const aimPitch = aim ? -1.32 : isLocalLobby && run < 0.05 ? -0.78 : -0.96;
    armR.sh.rotation.set(aimPitch + s2 * 0.09 * run, 0, -0.26);
    armR.el.rotation.x = aim ? -0.34 : -0.58;
    armL.sh.rotation.set((aim ? -1.38 : -1.10) + s * 0.09 * run, 0, aim ? 0.42 : 0.56);
    armL.el.rotation.x = aim ? -0.25 : -0.38;

    weaponMount.position.set(aim ? 0.14 : 0.20, aim ? 0.42 : isLocalLobby && run < 0.05 ? 0.19 : 0.27, aim ? -0.52 : -0.42);
    weaponMount.rotation.x = aim ? 0.0 : isLocalLobby && run < 0.05 ? -0.32 : 0.05;
    headG.rotation.y = isLocalLobby && run < 0.05 ? Math.sin(t * 0.55) * 0.18 + 0.12 : Math.sin(t * 0.7) * 0.08 * (1 - run);

    if (rankRing) {
      rankRing.rotation.z = t * 0.35;
      rankRing.material.opacity = 0.52 + Math.sin(t * 2.4) * 0.20;
    }
  }

  // Apply initial default pose & weapon
  if (weaponId) setWeapon(weaponId);
  setPose(0, false, false, 0);

  group.userData = { hips, torso, headG, armR, armL, legR, legL, weaponMount };
  return {
    group,
    root: group,
    hips, torso, headG, armR, armL, legR, legL, weaponMount,
    setPose,
    setWeapon,
    setColors,
  };
}

// Backwards-compatible character() wrapper
export function character(THREE, M, color, accent = 0xd9a94f) {
  return createCharacterModel(THREE, {
    bodyColor: color,
    visorColor: 0x62f2ff,
    rankColor: accent,
    isLocalLobby: false,
    M,
    weaponId: null,
  });
}

export function animateCharacter(c, t, speed, phase = 0) {
  if (c && typeof c.setPose === 'function') {
    c.setPose(speed, false, false, t + phase);
    return;
  }
  const run = Math.min(1, speed / 6), f = 2.2 + speed * 0.85;
  const s = Math.sin(t * f + phase), s2 = Math.sin(t * f + phase + Math.PI);
  c.legR.hip.rotation.x = s * 0.85 * run;
  c.legL.hip.rotation.x = s2 * 0.85 * run;
  c.legR.knee.rotation.x = Math.max(0, -s) * 1.15 * run + 0.06;
  c.legL.knee.rotation.x = Math.max(0, -s2) * 1.15 * run + 0.06;
  c.hips.position.y = 0.98 + Math.abs(Math.cos(t * f + phase)) * 0.07 * run + Math.sin(t * 1.7 + phase) * 0.012;
  c.hips.rotation.z = s * 0.06 * run;
  c.torso.rotation.y = s * 0.14 * run;
  c.torso.rotation.x = 0.1 * run + Math.sin(t * 1.7 + phase) * 0.02;
  c.armR.sh.rotation.x = -0.95 + s2 * 0.1 * run;
  c.armL.sh.rotation.x = -1.15 + s * 0.1 * run;
  c.headG.rotation.y = Math.sin(t * 0.6 + phase) * 0.12 * (1 - run);
}

// ---------- Fortnite-style beveled loot chest w/ glowing seams & diamond core ----------
export function lootCrate(THREE, M_in, tierColor = 0xffc726) {
  const M = M_in || getDefaultWeaponMats(THREE);
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({
    color: tierColor, emissive: tierColor, emissiveIntensity: 2.1, roughness: 0.22, metalness: 0.35,
  });
  const add = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  add(bev(THREE, 0.88, 0.50, 0.62, 0.07), M.ironDark, 0, 0.25, 0);
  add(bev(THREE, 0.94, 0.20, 0.68, 0.07), M.gunMetal, 0, 0.59, 0);
  add(bev(THREE, 0.91, 0.075, 0.65, 0.03), glow, 0, 0.47, 0);
  for (const sx of [-1, 1]) {
    add(bev(THREE, 0.095, 0.70, 0.69, 0.03), M.bronze || M.gunMetal, sx * 0.31, 0.35, 0);
    add(bev(THREE, 0.12, 0.12, 0.12, 0.04), M.gilded || glow, sx * 0.41, 0.63, 0.28);
    add(bev(THREE, 0.12, 0.12, 0.12, 0.04), M.gilded || glow, sx * 0.41, 0.63, -0.28);
  }
  const core = add(new THREE.OctahedronGeometry(0.15), glow, 0, 0.88, 0);
  core.castShadow = false;
  g.userData.core = core;
  return g;
}
