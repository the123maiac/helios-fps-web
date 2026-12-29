// Helios FPS Web — procedural visual kit.
// Goal: match the Helios Engine demo (Temple Courtyard / Sunlit Valley) as
// closely as WebGL allows: PBR canvas textures WITH generated normal maps,
// beveled/extruded/lathe architecture (arches, fluted columns, pediments,
// pitched tile roofs, domes), displaced-vertex trees/rocks/mountains,
// articulated character models and detailed gun models. No plain boxes:
// every visible surface is beveled, textured, trimmed or displaced.
// Static decor is merged per material (GeoBucket) to keep draw calls low.
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mulberry(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---------- PBR canvas textures: colour + height -> normal map ----------
function heightToNormal(THREE, heightCanvas, strength = 2.2) {
  const S = heightCanvas.width;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, S, S).data;
  const out = document.createElement('canvas'); out.width = out.height = S;
  const ctx = out.getContext('2d'); const img = ctx.createImageData(S, S);
  const h = (x, y) => src[(((y + S) % S) * S + ((x + S) % S)) * 4] / 255;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h(x - 1, y) - h(x + 1, y)) * strength;
    const dy = (h(x, y - 1) - h(x, y + 1)) * strength;
    const inv = 1 / Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    img.data[i] = (dx * inv * 0.5 + 0.5) * 255;
    img.data[i + 1] = (dy * inv * 0.5 + 0.5) * 255;
    img.data[i + 2] = (inv * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function pbr(THREE, size, draw, { repeat = 1, rough = 0.85, metal = 0, normal = 2.2, color = 0xffffff, emissive = 0, emissiveIntensity = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const hc = document.createElement('canvas'); hc.width = hc.height = size;
  const x = c.getContext('2d'), hx = hc.getContext('2d');
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, size, size);
  draw(x, hx, size);
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(repeat, repeat);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const normalMap = heightToNormal(THREE, hc, normal);
  normalMap.repeat.set(repeat, repeat);
  return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: rough, metalness: metal, color, emissive, emissiveIntensity });
}
function speckle(x, hx, S, colors, n, rMin, rMax, rng, hAlpha = 0.25) {
  for (let i = 0; i < n; i++) {
    const px = rng() * S, py = rng() * S, r = rMin + rng() * (rMax - rMin);
    x.fillStyle = colors[(rng() * colors.length) | 0];
    x.globalAlpha = 0.10 + rng() * 0.32;
    x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
    hx.fillStyle = rng() < 0.5 ? '#5a5a5a' : '#a8a8a8'; hx.globalAlpha = hAlpha;
    hx.beginPath(); hx.arc(px, py, r, 0, 7); hx.fill();
  }
  x.globalAlpha = 1; hx.globalAlpha = 1;
}
function ashlar(x, hx, S, base, tones, rng, rows = 5) { // cut-stone block courses
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * S / 4;
    for (let cx = -1; cx < 3; cx++) {
      const bx = cx * S / 2 + off, by = r * rh;
      x.fillStyle = tones[(rng() * tones.length) | 0];
      x.globalAlpha = 0.35 + rng() * 0.4; x.fillRect(bx + 2, by + 2, S / 2 - 4, rh - 4);
      hx.fillStyle = '#9a9a9a'; hx.globalAlpha = 0.55; hx.fillRect(bx + 3, by + 3, S / 2 - 6, rh - 6);
    }
  }
  x.globalAlpha = 1; hx.globalAlpha = 1;
  x.strokeStyle = 'rgba(90,72,48,.65)'; x.lineWidth = 3;
  hx.strokeStyle = '#1a1a1a'; hx.lineWidth = 5;
  for (let r = 0; r <= rows; r++) {
    x.beginPath(); x.moveTo(0, r * rh); x.lineTo(S, r * rh); x.stroke();
    hx.beginPath(); hx.moveTo(0, r * rh); hx.lineTo(S, r * rh); hx.stroke();
  }
  speckle(x, hx, S, tones, 1500, 1, 4, rng);
}

export function makeMaterials(THREE, pal) {
  const rng = mulberry(20261228);
  const M = {};
  M.marble = pbr(THREE, 256, (x, hx, S) => {
    ashlar(x, hx, S, '#ece1cb', ['#f6efdd', '#e0d0ae', '#d3bf96', '#efe4c8'], rng, 4);
    x.strokeStyle = 'rgba(150,128,92,.4)';
    for (let i = 0; i < 22; i++) { x.beginPath(); let px = rng() * S, py = 0; x.moveTo(px, py);
      while (py < S) { py += 16 + rng() * 22; px += (rng() - .5) * 34; x.lineTo(px, py); }
      x.lineWidth = .6 + rng() * 1.3; x.stroke(); }
  }, { repeat: 0.35, rough: 0.5, normal: 1.6 });
  M.limestone = pbr(THREE, 256, (x, hx, S) =>
    ashlar(x, hx, S, '#d9c49c', ['#e8d8b4', '#c9ae7e', '#bfa071', '#e2cfa6'], rng, 5),
    { repeat: 0.4, rough: 0.88, normal: 2.6 });
  M.stucco = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = pal.stucco; x.fillRect(0, 0, S, S);
    speckle(x, hx, S, pal.stuccoTones, 2600, 1, 5, rng, 0.16);
    for (let i = 0; i < 26; i++) { // weather streaks
      x.fillStyle = 'rgba(110,88,58,.13)';
      x.fillRect(rng() * S, rng() * S * 0.5, 2 + rng() * 5, 30 + rng() * 90);
    }
  }, { repeat: 0.5, rough: 0.94, normal: 1.2 });
  M.travertine = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = '#dcc9a4'; x.fillRect(0, 0, S, S);
    speckle(x, hx, S, ['#c9b184', '#eadbb8', '#b89a6c', '#f2e6c8'], 1800, 1, 4, rng);
    x.strokeStyle = 'rgba(120,95,60,.6)'; x.lineWidth = 4;
    hx.strokeStyle = '#222'; hx.lineWidth = 6;
    for (let i = 0; i <= 2; i++) {
      x.beginPath(); x.moveTo(i * S / 2, 0); x.lineTo(i * S / 2, S); x.stroke();
      x.beginPath(); x.moveTo(0, i * S / 2); x.lineTo(S, i * S / 2); x.stroke();
      hx.beginPath(); hx.moveTo(i * S / 2, 0); hx.lineTo(i * S / 2, S); hx.stroke();
      hx.beginPath(); hx.moveTo(0, i * S / 2); hx.lineTo(S, i * S / 2); hx.stroke();
    }
  }, { repeat: 0.55, rough: 0.9, normal: 2.4 });
  M.roofTile = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = pal.roof; x.fillRect(0, 0, S, S);
    const rows = 6, cols = 8, rh = S / rows, cw = S / cols;
    for (let r = 0; r < rows; r++) for (let cix = 0; cix < cols; cix++) {
      const bx = cix * cw + (r % 2) * cw / 2 - cw / 2, by = r * rh;
      const g = x.createLinearGradient(bx, by, bx + cw, by);
      g.addColorStop(0, 'rgba(0,0,0,.38)'); g.addColorStop(0.45, 'rgba(255,255,255,.20)');
      g.addColorStop(1, 'rgba(0,0,0,.42)');
      x.fillStyle = g; x.fillRect(bx, by, cw, rh);
      const hg = hx.createLinearGradient(bx, by, bx + cw, by);
      hg.addColorStop(0, '#2a2a2a'); hg.addColorStop(0.5, '#d8d8d8'); hg.addColorStop(1, '#2a2a2a');
      hx.fillStyle = hg; hx.fillRect(bx, by, cw, rh);
      x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(bx, by + rh - 4, cw, 4);
      hx.fillStyle = '#111'; hx.fillRect(bx, by + rh - 5, cw, 5);
    }
    speckle(x, hx, S, pal.roofTones, 700, 1, 4, rng, 0.12);
  }, { repeat: 0.85, rough: 0.82, normal: 3.2 });
  M.cedar = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = '#7a5636'; x.fillRect(0, 0, S, S);
    const planks = 5, pw = S / planks;
    for (let p = 0; p < planks; p++) {
      x.fillStyle = `rgba(${90 + rng() * 50 | 0},${58 + rng() * 30 | 0},30,.45)`;
      x.fillRect(p * pw, 0, pw, S);
      x.fillStyle = 'rgba(30,18,8,.8)'; x.fillRect(p * pw - 2, 0, 4, S);
      hx.fillStyle = '#181818'; hx.fillRect(p * pw - 3, 0, 6, S);
      for (let i = 0; i < 26; i++) {
        x.strokeStyle = `rgba(${40 + rng() * 60 | 0},${24 + rng() * 36 | 0},12,${.25 + rng() * .4})`;
        x.lineWidth = 1 + rng() * 2.4; x.beginPath();
        const px = p * pw + rng() * pw; x.moveTo(px, 0); x.lineTo(px + (rng() - .5) * 10, S); x.stroke();
      }
      // knots
      for (let i = 0; i < 2; i++) { const kx = p * pw + pw * (0.3 + rng() * 0.4), ky = rng() * S;
        x.strokeStyle = 'rgba(46,28,12,.75)'; x.lineWidth = 2;
        x.beginPath(); x.arc(kx, ky, 4 + rng() * 4, 0, 7); x.stroke(); }
    }
  }, { repeat: 0.55, rough: 0.92, normal: 2.2 });
  M.terrain = pbr(THREE, 512, (x, hx, S) => {
    x.fillStyle = pal.ground; x.fillRect(0, 0, S, S);
    speckle(x, hx, S, pal.groundTones, 9000, 2, 15, rng, 0.3);
    // grass blade strokes
    x.lineWidth = 1.4;
    for (let i = 0; i < 2600; i++) {
      x.strokeStyle = pal.grassTones[(rng() * pal.grassTones.length) | 0];
      x.globalAlpha = 0.25 + rng() * 0.45;
      const px = rng() * S, py = rng() * S;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rng() - .5) * 5, py - 4 - rng() * 7); x.stroke();
    }
    x.globalAlpha = 1;
  }, { repeat: 26, rough: 1, normal: 1.8 });
  M.mosaic = pbr(THREE, 256, (x, hx, S) => {
    const cols = ['#2e7f86', '#3fa3a8', '#d8c690', '#276b74', '#e8ddba', '#1f5f6e'];
    const n = 10, cell = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      x.fillStyle = cols[(rng() * cols.length) | 0];
      x.fillRect(i * cell + 1.5, j * cell + 1.5, cell - 3, cell - 3);
      hx.fillStyle = '#a0a0a0'; hx.fillRect(i * cell + 2, j * cell + 2, cell - 4, cell - 4);
    }
  }, { repeat: 4, rough: 0.32, metal: 0.12, normal: 2.0 });
  const std = o => new THREE.MeshStandardMaterial(o);
  M.bronze = std({ color: 0x8a6a3c, roughness: 0.36, metalness: 0.92 });
  M.gilded = std({ color: 0xd9a94f, roughness: 0.2, metalness: 0.97, emissive: 0x442a08, emissiveIntensity: 0.35 });
  M.ironDark = std({ color: 0x3c424a, roughness: 0.42, metalness: 0.88 });
  M.gunMetal = std({ color: 0x4d555f, roughness: 0.34, metalness: 0.9 });
  M.glassWarm = std({ color: 0xffca7a, emissive: 0xff9e38, emissiveIntensity: 1.7, roughness: 0.18, metalness: 0.1 });
  M.glassCool = std({ color: 0x9fd4e8, emissive: 0x2a5a74, emissiveIntensity: 0.55, roughness: 0.08, metalness: 0.35 });
  M.lantern = std({ color: 0xffd98a, emissive: 0xff9e38, emissiveIntensity: 2.8, roughness: 0.3 });
  M.coals = std({ color: 0x2a1408, emissive: 0xff6a1a, emissiveIntensity: 2.4, roughness: 0.9 });
  M.sunCore = std({ color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 3.4, roughness: 0.2, metalness: 0.6 });
  M.moss = std({ color: pal.moss, roughness: 1 });
  M.cypress = std({ color: pal.cypress, roughness: 0.95, flatShading: true, emissive: pal.cypress, emissiveIntensity: 0.16, side: THREE.DoubleSide });
  M.olive = std({ color: pal.olive, roughness: 0.95, flatShading: true, emissive: pal.olive, emissiveIntensity: 0.18, side: THREE.DoubleSide });
  M.pine = std({ color: pal.pine, roughness: 0.95, flatShading: true, emissive: pal.pine, emissiveIntensity: 0.2, side: THREE.DoubleSide });
  M.trunk = pbr(THREE, 128, (x, hx, S) => {
    x.fillStyle = '#5d4630'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 60; i++) {
      x.strokeStyle = `rgba(${34 + rng() * 40 | 0},${22 + rng() * 26 | 0},12,${.4 + rng() * .4})`;
      x.lineWidth = 2 + rng() * 4; x.beginPath();
      const px = rng() * S; x.moveTo(px, 0);
      x.bezierCurveTo(px + (rng() - .5) * 22, S * .33, px + (rng() - .5) * 22, S * .66, px + (rng() - .5) * 14, S);
      x.stroke();
      hx.strokeStyle = '#202020'; hx.lineWidth = 4; hx.stroke();
    }
  }, { repeat: 2, rough: 1, normal: 3 });
  M.rock = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = pal.rock; x.fillRect(0, 0, S, S);
    speckle(x, hx, S, pal.rockTones, 2400, 2, 12, rng, 0.4);
    x.strokeStyle = 'rgba(70,60,46,.5)';
    for (let i = 0; i < 18; i++) { x.beginPath(); let px = rng() * S, py = rng() * S;
      x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (rng() - .5) * 60; py += (rng() - .5) * 60; x.lineTo(px, py); }
      x.lineWidth = 1 + rng() * 2; x.stroke(); }
  }, { repeat: 0.6, rough: 1, normal: 3 });
  M.sandbag = std({ color: 0x9a8a62, roughness: 1 });
  M.snow = std({ color: 0xf2f6fa, roughness: 0.72 });
  M.sand = pbr(THREE, 256, (x, hx, S) => {
    x.fillStyle = '#d9ba82'; x.fillRect(0, 0, S, S);
    speckle(x, hx, S, ['#c9a86a', '#ecd3a0', '#b89458'], 3200, 1, 4, rng, 0.18);
    x.strokeStyle = 'rgba(160,128,74,.35)';
    for (let i = 0; i < 14; i++) { x.beginPath();
      for (let px = 0; px <= S; px += 8) x.lineTo(px, i * S / 14 + Math.sin(px * 0.09 + i) * 5);
      x.lineWidth = 2.4; x.stroke(); }
  }, { repeat: 8, rough: 1, normal: 1.6 });
  return M;
}

// ---------- geometry helpers ----------
export function bev(THREE, w, h, d, r = 0.045) {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.32));
}
export class GeoBucket {
  constructor(THREE) { this.THREE = THREE; this.byMat = new Map(); }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const m = new this.THREE.Matrix4().compose(
      new this.THREE.Vector3(x, y, z),
      new this.THREE.Quaternion().setFromEuler(new this.THREE.Euler(rx, ry, rz)),
      new this.THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
    if (!this.byMat.has(mat)) this.byMat.set(mat, []);
    this.byMat.get(mat).push(g);
    return this;
  }
  build(scene, { shadow = true } = {}) {
    const meshes = [];
    for (const [mat, geos] of this.byMat) {
      const merged = mergeGeometries(geos, false);
      geos.forEach(g => g.dispose());
      if (!merged) continue;
      const mesh = new this.THREE.Mesh(merged, mat);
      mesh.castShadow = shadow; mesh.receiveShadow = true;
      scene.add(mesh); meshes.push(mesh);
    }
    this.byMat.clear();
    return meshes;
  }
}
// Fluted column via lathe profile + radial flute displacement.
export function columnGeo(THREE, h, broken = false, rng = Math.random) {
  const parts = [];
  const push = (g, y) => { g.translate(0, y, 0); parts.push(g.index ? g.toNonIndexed() : g); };
  push(new THREE.CylinderGeometry(0.78, 0.92, 0.34, 18), 0.17);          // plinth
  push(new THREE.TorusGeometry(0.58, 0.13, 8, 20), 0.44);                 // base torus
  parts[parts.length - 1].rotateX(Math.PI / 2);
  const shaftH = broken ? h * (0.34 + rng() * 0.22) : h;
  const shaft = new THREE.CylinderGeometry(0.44, 0.54, shaftH, 40, 6, false);
  const pos = shaft.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), pz = pos.getZ(i), py = pos.getY(i);
    const a = Math.atan2(pz, px), r = Math.hypot(px, pz);
    if (r > 0.05) {
      const flute = 1 - 0.055 * (0.5 + 0.5 * Math.cos(a * 16));          // 16 flutes
      const entasis = 1 + 0.045 * Math.sin((py / shaftH + 0.5) * Math.PI);
      pos.setX(i, px * flute * entasis); pos.setZ(i, pz * flute * entasis);
    }
    if (broken && py > shaftH * 0.42) pos.setY(i, py + (Math.sin(a * 5.3) * 0.5 + Math.cos(a * 9.1) * 0.3) * 0.34);
  }
  shaft.computeVertexNormals();
  push(shaft, 0.52 + shaftH / 2);
  if (!broken) {
    push(new THREE.TorusGeometry(0.5, 0.1, 8, 20), 0.58 + shaftH);
    parts[parts.length - 1].rotateX(Math.PI / 2);
    const cap = new THREE.CylinderGeometry(0.74, 0.46, 0.42, 18);        // echinus
    push(cap, 0.82 + shaftH);
    push(bev(THREE, 1.5, 0.26, 1.5, 0.05), 1.16 + shaftH);               // abacus
  }
  return mergeGeometries(parts, false);
}
// Wall with a real arched opening (extruded shape with hole).
export function archWallGeo(THREE, w, h, t, archW = 2.2, archH = 3.4) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  const hole = new THREE.Path(), aw = archW / 2, spring = archH - aw;
  hole.moveTo(-aw, 0); hole.lineTo(-aw, spring);
  hole.absarc(0, spring, aw, Math.PI, 0, true);
  hole.lineTo(aw, 0); hole.closePath();
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 18 });
  g.translate(0, 0, -t / 2);
  return g;
}
// Wall with arched window holes.
export function windowWallGeo(THREE, w, h, t, wins = 2) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath();
  for (let i = 0; i < wins; i++) {
    const cx = wins === 1 ? 0 : -w / 4 + i * w / 2, ww = 0.62, y0 = h * 0.38, y1 = h * 0.78;
    const hole = new THREE.Path();
    hole.moveTo(cx - ww, y0); hole.lineTo(cx - ww, y1 - ww);
    hole.absarc(cx, y1 - ww, ww, Math.PI, 0, true);
    hole.lineTo(cx + ww, y0); hole.closePath();
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1, curveSegments: 14 });
  g.translate(0, 0, -t / 2);
  return g;
}
// Pitched roof prism with overhang; ridge along X.
export function pitchedRoofGeo(THREE, w, d, h) {
  const hw = w / 2, hd = d / 2;
  const verts = [], uvs = [], idx = [];
  const quad = (a, b, c, dd) => {
    const base = verts.length / 3;
    verts.push(...a, ...b, ...c, ...dd);
    uvs.push(0, 0, w / 3, 0, w / 3, 1.6, 0, 1.6);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad([-hw, 0, hd], [hw, 0, hd], [hw, h, 0], [-hw, h, 0]);               // front slope
  quad([hw, 0, -hd], [-hw, 0, -hd], [-hw, h, 0], [hw, h, 0]);             // back slope
  const tri = (a, b, c) => { const base = verts.length / 3;
    verts.push(...a, ...b, ...c); uvs.push(0, 0, 1, 0, 0.5, 1); idx.push(base, base + 1, base + 2); };
  tri([-hw, 0, -hd], [-hw, 0, hd], [-hw, h, 0]);
  tri([hw, 0, hd], [hw, 0, -hd], [hw, h, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
export function pedimentGeo(THREE, w, h, t) { // triangular temple gable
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
    g.translate(0, rise * (i + 1) / 2, -run * i);
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts, false);
}
// Displaced icosahedron blob — foliage clusters / rocks.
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
// Whole tree as merged trunk + canopy geometries (for instancing).
export function treeGeos(THREE, kind, seed) {
  const rng = mulberry(seed);
  const trunkParts = [], leafParts = [];
  const addT = (g, x, y, z, rz = 0, rx = 0) => {
    g.rotateZ(rz); g.rotateX(rx); g.translate(x, y, z);
    trunkParts.push(g.index ? g.toNonIndexed() : g);
  };
  const addL = (g, x, y, z, sy = 1) => {
    g.scale(1, sy, 1); g.translate(x, y, z);
    leafParts.push(g.index ? g.toNonIndexed() : g);
  };
  if (kind === 'cypress') {
    addT(new THREE.CylinderGeometry(0.13, 0.24, 1.7, 8), 0, 0.85, 0, (rng() - .5) * 0.08);
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      addL(blobGeo(THREE, 1.12 - t * 0.62, seed + i * 17, 0.24, 2),
        (rng() - .5) * 0.3, 2.1 + i * 1.25, (rng() - .5) * 0.3, 1.5);
    }
  } else if (kind === 'pine') {
    addT(new THREE.CylinderGeometry(0.2, 0.42, 3.4, 9), 0, 1.7, 0, (rng() - .5) * 0.07);
    for (let i = 0; i < 6; i++) {
      const t = i / 5, r = 2.5 - t * 1.75;
      const cone = new THREE.ConeGeometry(r, 1.7, 11, 2);
      const pos = cone.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const px = pos.getX(j), pz = pos.getZ(j);
        const a = Math.atan2(pz, px);
        const droop = 1 + Math.sin(a * 7 + seed + i) * 0.09;
        pos.setX(j, px * droop); pos.setZ(j, pz * droop);
        pos.setY(j, pos.getY(j) - Math.hypot(px, pz) * 0.14); // drooping skirt
      }
      cone.computeVertexNormals();
      addL(cone, 0, 3.1 + i * 1.02, 0);
    }
  } else if (kind === 'palm') {
    let x = 0, y = 0; const lean = 0.16 + rng() * 0.14;
    for (let i = 0; i < 6; i++) {
      addT(new THREE.CylinderGeometry(0.19 - i * 0.016, 0.23 - i * 0.016, 1.05, 8),
        x, y + 0.5, 0, -lean * (0.4 + i * 0.22));
      x += Math.sin(lean * (0.4 + i * 0.22)) * 1.0; y += 0.98;
    }
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + rng() * 0.4;
      const frond = new THREE.PlaneGeometry(0.85, 4.2, 1, 7);
      const pos = frond.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const py = pos.getY(j), t = py / 4.2 + 0.5;
        pos.setZ(j, -Math.pow(t, 2) * 1.9);                              // arc droop
        pos.setX(j, pos.getX(j) * (1 - t * 0.75));
      }
      frond.computeVertexNormals();
      frond.rotateX(-Math.PI / 2 + 0.5); frond.rotateY(a);
      frond.translate(x, y + 0.25, 0);
      leafParts.push(frond.toNonIndexed());
    }
    addL(blobGeo(THREE, 0.55, seed + 99, 0.2, 1), x, y, 0);
  } else { // olive / broadleaf
    addT(new THREE.CylinderGeometry(0.3, 0.55, 2.3, 9), 0, 1.15, 0, (rng() - .5) * 0.3);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + rng();
      addT(new THREE.CylinderGeometry(0.09, 0.2, 1.9, 7),
        Math.cos(a) * 0.75, 2.9, Math.sin(a) * 0.75, Math.cos(a) * 0.75, -Math.sin(a) * 0.75);
      addL(blobGeo(THREE, 1.35 + rng() * 0.5, seed + i * 31, 0.36, 2),
        Math.cos(a) * 1.45, 3.9 + rng() * 0.7, Math.sin(a) * 1.45, 0.82);
    }
    addL(blobGeo(THREE, 1.7, seed + 7, 0.36, 2), 0, 4.7, 0, 0.85);
  }
  return { trunk: mergeGeometries(trunkParts, false), leaves: mergeGeometries(leafParts, false) };
}
export function grassGeo(THREE) { // crossed alpha-ish blade cards (solid tapered blades)
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const blade = new THREE.ConeGeometry(0.05, 0.58, 4);
    blade.translate(0, 0.29, 0);
    blade.rotateZ(0.32); blade.rotateY(a);
    blade.translate(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
    parts.push(blade.toNonIndexed());
  }
  return mergeGeometries(parts, false);
}
export function cloudTexture(THREE, seed) {
  const rng = mulberry(seed), S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  for (let i = 0; i < 46; i++) {
    const px = S * 0.5 + (rng() - .5) * S * 0.62, py = S * 0.55 + (rng() - .5) * S * 0.3;
    const r = 16 + rng() * 44;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const shade = py > S * 0.6 ? '214,220,232' : '255,252,246';
    g.addColorStop(0, `rgba(${shade},${0.16 + rng() * 0.2})`);
    g.addColorStop(1, `rgba(${shade},0)`);
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- detailed gun model (view-model + bot + loot) ----------
export function gunModel(THREE, M, weaponId, accent = 0xd9a94f) {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.3, metalness: 0.85, emissive: accent, emissiveIntensity: 0.12 });
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.85, metalness: 0.15 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; g.add(m); return m;
  };
  const P = { // per-weapon proportions
    sidearm:     { len: 0.34, barrel: 0.16, mag: 0.16, stock: 0,    scope: 0, hg: 0.1 },
    pulse_rifle: { len: 0.62, barrel: 0.34, mag: 0.3,  stock: 0.24, scope: 1, hg: 0.3 },
    rapid_smg:   { len: 0.46, barrel: 0.2,  mag: 0.36, stock: 0.14, scope: 0, hg: 0.22 },
    scattergun:  { len: 0.58, barrel: 0.42, mag: 0.12, stock: 0.26, scope: 0, hg: 0.34 },
    longshot:    { len: 0.78, barrel: 0.56, mag: 0.24, stock: 0.3,  scope: 2, hg: 0.4 },
  }[weaponId] || { len: 0.6, barrel: 0.3, mag: 0.3, stock: 0.24, scope: 1, hg: 0.3 };
  // receiver (beveled, two-tone) + top rail with slots
  add(bev(THREE, 0.075, 0.13, P.len, 0.028), M.gunMetal, 0, 0, 0);
  add(bev(THREE, 0.082, 0.05, P.len * 0.7, 0.02), M.ironDark, 0, 0.055, -0.03);
  for (let i = 0; i < 7; i++)
    add(bev(THREE, 0.05, 0.022, 0.035, 0.008), M.ironDark, 0, 0.092, -P.len * 0.32 + i * P.len * 0.1);
  add(bev(THREE, 0.078, 0.028, P.len * 0.55, 0.01), accentMat, 0, -0.045, -0.04); // accent stripe
  // handguard with vent holes + barrel + muzzle brake
  add(bev(THREE, 0.068, 0.095, P.hg, 0.03), gripMat, 0, -0.008, -(P.len / 2 + P.hg / 2 - 0.02));
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1])
    add(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 10), M.ironDark,
      sx * 0.036, 0.012, -(P.len / 2 + 0.05 + i * P.hg / 4.2), 0, 0, Math.PI / 2);
  const barrelZ = -(P.len / 2 + P.hg + P.barrel / 2 - 0.04);
  add(new THREE.CylinderGeometry(weaponId === 'scattergun' ? 0.032 : 0.021, 0.021, P.barrel, 14),
    M.ironDark, 0, 0.018, barrelZ, Math.PI / 2);
  const muzzleZ = barrelZ - P.barrel / 2 - 0.035;
  add(new THREE.CylinderGeometry(0.034, 0.034, 0.075, 12), M.gunMetal, 0, 0.018, muzzleZ, Math.PI / 2);
  for (let i = 0; i < 3; i++)
    add(new THREE.TorusGeometry(0.036, 0.008, 6, 14), M.ironDark, 0, 0.018, muzzleZ - 0.024 + i * 0.024);
  if (weaponId === 'scattergun') // pump grip under tube
    add(bev(THREE, 0.06, 0.07, 0.2, 0.025), M.cedar, 0, -0.055, -(P.len / 2 + P.hg * 0.55));
  // curved magazine (stacked angled segments)
  const magSegs = 4;
  for (let i = 0; i < magSegs; i++) {
    const t = i / magSegs;
    add(bev(THREE, 0.052, P.mag / magSegs + 0.02, 0.085 - t * 0.02, 0.016),
      i === magSegs - 1 ? accentMat : M.ironDark,
      0, -0.1 - t * P.mag * 0.92, -0.05 - Math.sin(t * 0.9) * 0.07, 0.16 + t * 0.3);
  }
  // pistol grip + trigger guard + trigger
  add(bev(THREE, 0.055, 0.19, 0.075, 0.024), gripMat, 0, -0.15, P.len * 0.3, 0.38);
  add(new THREE.TorusGeometry(0.052, 0.009, 6, 16, Math.PI), M.ironDark, 0, -0.1, P.len * 0.13, 0, Math.PI / 2, Math.PI);
  add(bev(THREE, 0.014, 0.055, 0.02, 0.006), accentMat, 0, -0.115, P.len * 0.16, 0.3);
  // stock with cheek rest + butt pad
  if (P.stock > 0) {
    add(bev(THREE, 0.06, 0.1, P.stock, 0.026), gripMat, 0, -0.015, P.len / 2 + P.stock / 2 - 0.02, -0.06);
    add(bev(THREE, 0.066, 0.045, P.stock * 0.62, 0.02), M.ironDark, 0, 0.045, P.len / 2 + P.stock * 0.42);
    add(bev(THREE, 0.07, 0.17, 0.04, 0.018), gripMat, 0, -0.045, P.len / 2 + P.stock - 0.01, -0.06);
  }
  // sights: red-dot / scope with glass + turrets, else iron sights
  if (P.scope === 1) {
    add(bev(THREE, 0.045, 0.05, 0.05, 0.012), M.ironDark, 0, 0.125, -0.02);
    add(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 16), M.ironDark, 0, 0.185, -0.02, Math.PI / 2);
    add(new THREE.CircleGeometry(0.036, 16), M.glassCool, 0, 0.185, -0.077, 0, Math.PI);
    const dot = add(new THREE.SphereGeometry(0.007, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff3344 }), 0, 0.185, -0.05);
    dot.castShadow = false;
  } else if (P.scope === 2) {
    add(bev(THREE, 0.04, 0.06, 0.04, 0.01), M.ironDark, 0, 0.13, 0.06);
    add(bev(THREE, 0.04, 0.06, 0.04, 0.01), M.ironDark, 0, 0.13, -0.14);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 18), M.ironDark, 0, 0.2, -0.04, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.058, 0.048, 0.09, 18), M.gunMetal, 0, 0.2, -0.23, Math.PI / 2);
    add(new THREE.CircleGeometry(0.05, 18), M.glassCool, 0, 0.2, -0.277, 0, Math.PI);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.045, 12), accentMat, 0, 0.262, -0.04);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.045, 12), accentMat, 0.062, 0.2, -0.04, 0, 0, Math.PI / 2);
  } else {
    add(bev(THREE, 0.012, 0.055, 0.014, 0.005), M.ironDark, 0, 0.125, -(P.len / 2 + P.hg * 0.8));
    add(bev(THREE, 0.05, 0.045, 0.016, 0.006), M.ironDark, 0, 0.12, P.len * 0.36);
  }
  // charging handle + ejection port + sling loop
  add(bev(THREE, 0.09, 0.025, 0.04, 0.01), M.ironDark, 0, 0.045, P.len / 2 + 0.02);
  add(bev(THREE, 0.01, 0.045, 0.11, 0.005), M.ironDark, 0.04, 0.02, -0.02);
  g.userData.muzzle = new THREE.Vector3(0, 0.018, muzzleZ - 0.05);
  g.userData.sightY = P.scope ? (P.scope === 2 ? 0.2 : 0.185) : 0.13;
  return g;
}

// ---------- articulated character (bots) ----------
export function character(THREE, M, color, accent = 0xd9a94f) {
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xe8b98d, roughness: 0.65 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.35, metalness: 0.8, emissive: accent, emissiveIntensity: 0.15 });
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.98; root.add(hips);
  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true; parent.add(m); return m;
  };
  // pelvis + belt + pouches
  add(hips, bev(THREE, 0.42, 0.26, 0.27, 0.09), dark, 0, 0.02, 0);
  add(hips, bev(THREE, 0.45, 0.09, 0.3, 0.035), accentMat, 0, 0.16, 0);
  for (const sx of [-1, 1]) add(hips, bev(THREE, 0.13, 0.17, 0.09, 0.03), suit, sx * 0.24, 0.02, 0.1);
  // torso: tapered chest, plate vest, chest rig, backpack
  const torso = new THREE.Group(); torso.position.y = 0.14; hips.add(torso);
  const chest = add(torso, new THREE.CylinderGeometry(0.27, 0.2, 0.58, 14), suit, 0, 0.3, 0);
  chest.scale.z = 0.72;
  add(torso, bev(THREE, 0.46, 0.5, 0.16, 0.06), dark, 0, 0.32, -0.13);           // plate carrier
  add(torso, bev(THREE, 0.4, 0.12, 0.05, 0.02), accentMat, 0, 0.48, -0.22);      // chest stripe
  for (let i = 0; i < 3; i++) add(torso, bev(THREE, 0.1, 0.16, 0.06, 0.02), suit, -0.14 + i * 0.14, 0.18, -0.23);
  add(torso, bev(THREE, 0.4, 0.52, 0.2, 0.07), suit, 0, 0.3, 0.24);              // backpack
  add(torso, new THREE.CylinderGeometry(0.07, 0.07, 0.42, 10), accentMat, 0.14, 0.34, 0.37); // canister
  add(torso, bev(THREE, 0.34, 0.1, 0.06, 0.025), dark, 0, 0.56, 0.35);
  // neck + head + helmet + visor + headset
  const headG = new THREE.Group(); headG.position.y = 0.68; torso.add(headG);
  add(headG, new THREE.CylinderGeometry(0.075, 0.09, 0.14, 10), skin, 0, -0.02, 0);
  const head = add(headG, new THREE.SphereGeometry(0.155, 20, 16), skin, 0, 0.14, 0);
  head.scale.set(0.92, 1.08, 0.98);
  const helmet = add(headG, new THREE.SphereGeometry(0.185, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), suit, 0, 0.17, 0);
  helmet.scale.set(0.98, 1, 1.05);
  add(headG, new THREE.TorusGeometry(0.175, 0.028, 8, 20), accentMat, 0, 0.2, 0, Math.PI / 2.25);
  add(headG, bev(THREE, 0.24, 0.085, 0.05, 0.035), M.glassCool, 0, 0.15, -0.135, -0.12); // visor
  for (const sx of [-1, 1]) {
    add(headG, new THREE.CylinderGeometry(0.055, 0.055, 0.045, 12), dark, sx * 0.16, 0.13, 0, 0, 0, Math.PI / 2);
  }
  add(headG, bev(THREE, 0.02, 0.02, 0.14, 0.008), dark, 0.16, 0.06, -0.08, 0.5); // mic boom
  // arms: shoulder pad, upper, elbow, forearm, glove — posed holding gun
  function arm(side) {
    const sh = new THREE.Group(); sh.position.set(side * 0.31, 0.52, 0); torso.add(sh);
    add(sh, new THREE.SphereGeometry(0.14, 14, 10), accentMat, side * 0.03, 0.03, 0).scale.set(1, 0.82, 1);
    add(sh, new THREE.CylinderGeometry(0.085, 0.075, 0.34, 12), suit, 0, -0.18, 0);
    const el = new THREE.Group(); el.position.y = -0.36; sh.add(el);
    add(el, new THREE.SphereGeometry(0.075, 12, 10), dark, 0, 0, 0);
    add(el, new THREE.CylinderGeometry(0.07, 0.06, 0.32, 12), suit, 0, -0.16, 0);
    add(el, bev(THREE, 0.11, 0.2, 0.13, 0.04), dark, 0, -0.17, -0.045);          // forearm guard
    const hand = add(el, new THREE.SphereGeometry(0.075, 12, 10), dark, 0, -0.36, 0);
    hand.scale.set(0.9, 1.15, 1);
    return { sh, el };
  }
  const armR = arm(1), armL = arm(-1);
  armR.sh.rotation.set(-0.95, 0, -0.28); armR.el.rotation.x = -0.55;
  armL.sh.rotation.set(-1.15, 0, 0.55); armL.el.rotation.x = -0.35;
  // legs: thigh, knee pad, shin, boot
  function leg(side) {
    const hip = new THREE.Group(); hip.position.set(side * 0.14, -0.08, 0); hips.add(hip);
    add(hip, new THREE.CylinderGeometry(0.115, 0.09, 0.44, 12), suit, 0, -0.22, 0);
    add(hip, bev(THREE, 0.15, 0.2, 0.07, 0.03), dark, 0, -0.2, -0.1);            // thigh rig
    const knee = new THREE.Group(); knee.position.y = -0.46; hip.add(knee);
    add(knee, new THREE.SphereGeometry(0.095, 12, 10), accentMat, 0, 0, -0.03).scale.set(1, 1, 0.7);
    add(knee, new THREE.CylinderGeometry(0.085, 0.065, 0.42, 12), suit, 0, -0.21, 0);
    add(knee, bev(THREE, 0.13, 0.11, 0.3, 0.04), dark, 0, -0.44, -0.06);         // boot
    add(knee, bev(THREE, 0.14, 0.05, 0.32, 0.02), accentMat, 0, -0.5, -0.06);    // sole
    return { hip, knee };
  }
  const legR = leg(1), legL = leg(-1);
  return { root, hips, torso, headG, armR, armL, legR, legL };
}
export function animateCharacter(c, t, speed, phase = 0) {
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
// Gloved hands for the view-model.
export function viewHands(THREE) {
  const glove = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.85 });
  const suit = new THREE.MeshStandardMaterial({ color: 0x4a5a68, roughness: 0.8 });
  const g = new THREE.Group();
  const hand = (x, y, z, rz) => {
    const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.z = rz;
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), glove);
    palm.scale.set(0.95, 1.2, 1.05); h.add(palm);
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.035, 3, 8), glove);
      finger.position.set(-0.03 + i * 0.02, -0.045, -0.028);
      finger.rotation.x = 1.9; h.add(finger);
    }
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.04, 3, 8), glove);
    thumb.position.set(0.045, -0.01, -0.03); thumb.rotation.set(1.2, 0, -0.7); h.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.16, 12), suit);
    cuff.position.set(0, 0.1, 0.1); cuff.rotation.x = 1.1; h.add(cuff);
    g.add(h); return h;
  };
  hand(0.005, -0.21, 0.1, 0.25);        // right hand on grip (gun-local, tuned in game.js)
  hand(-0.01, -0.09, -0.42, -0.2);      // left hand on handguard
  return g;
}
// Loot crate: beveled chest, lid, bands, corner guards, glowing core.
export function lootCrate(THREE, M, tierColor) {
  const g = new THREE.Group();
  const glow = new THREE.MeshStandardMaterial({ color: tierColor, emissive: tierColor, emissiveIntensity: 1.6, roughness: 0.3 });
  const add = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx;
    m.castShadow = true; g.add(m); return m;
  };
  add(bev(THREE, 0.85, 0.5, 0.6, 0.07), M.ironDark, 0, 0.25, 0);
  add(bev(THREE, 0.9, 0.18, 0.65, 0.07), M.gunMetal, 0, 0.58, 0);
  add(bev(THREE, 0.88, 0.07, 0.63, 0.03), glow, 0, 0.47, 0);
  for (const sx of [-1, 1]) {
    add(bev(THREE, 0.09, 0.68, 0.66, 0.03), M.bronze, sx * 0.3, 0.34, 0);
    add(bev(THREE, 0.12, 0.12, 0.12, 0.04), M.gilded, sx * 0.4, 0.62, 0.27);
    add(bev(THREE, 0.12, 0.12, 0.12, 0.04), M.gilded, sx * 0.4, 0.62, -0.27);
  }
  add(new THREE.OctahedronGeometry(0.14), glow, 0, 0.86, 0);
  return g;
}
