// Helios FPS — Web (Optimized Three.js ES Modules + WebGL + Multiplayer)
// Fortnite-grade lobby & HUD, MCPVP ST6->HT1 Ranked ladder, RFC 6455 WS Party/BR/1v1/FFA,
// half-res bloom, pooled tracers & instanced particles, spatial AABB broadphase, zero-GC loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as V from './visuals.js';
import {
  TIERS,
  getRankForElo,
  loadProfile,
  saveProfile,
  recordMatchResult,
  getBotSkillForElo,
} from './ranks.js';
import { audio } from './audio.js';
import { NetClient } from './net.js';
import { GameUI } from './ui.js';

// -----------------------------------------------------------------------------
// Static Game Data
// -----------------------------------------------------------------------------
const WEAPONS = [
  { id: 'sidearm',     name: 'Sidearm',     dmg: 18, pellets: 1, rate: 5.2,  mag: 12, reload: 1.05, range: 90,  spread: 1.4,  auto: false, tier: 1, recoil: 0.018, accent: 0x9fb6c9 },
  { id: 'pulse_rifle', name: 'Pulse Rifle', dmg: 16, pellets: 1, rate: 7.8,  mag: 30, reload: 1.65, range: 150, spread: 1.15, auto: true,  tier: 2, recoil: 0.013, accent: 0x4db2ff },
  { id: 'rapid_smg',   name: 'Rapid SMG',   dmg: 11, pellets: 1, rate: 12.5, mag: 36, reload: 1.35, range: 75,  spread: 2.35, auto: true,  tier: 2, recoil: 0.010, accent: 0x59f273 },
  { id: 'scattergun',  name: 'Scattergun',  dmg: 11, pellets: 8, rate: 1.15, mag: 6,  reload: 2.25, range: 48,  spread: 4.8,  auto: false, tier: 3, recoil: 0.055, accent: 0xb859ff },
  { id: 'longshot',    name: 'Longshot',    dmg: 78, pellets: 1, rate: 0.72, mag: 5,  reload: 2.65, range: 320, spread: 0.2,  auto: false, tier: 4, recoil: 0.068, accent: 0xffc726 },
];

const TIER_COLORS = [0, 0x73f273, 0x408cff, 0xb859ff, 0xffc726];

const PALETTES = {
  harbor: {
    stucco: '#e6d7b4', stuccoTones: ['#d5be90', '#f3e6c6', '#c6ad7e'],
    roof: '#a25238', roofTones: ['#82412b', '#bc684c', '#8e4832'],
    ground: '#7e7048', groundTones: ['#677a3f', '#98865c', '#4f6237', '#b49e6f'],
    grassTones: ['#5b7338', '#80944e', '#47622f'],
    moss: 0x5f7350, cypress: 0x2d4e2a, olive: 0x5e7648, pine: 0x33553a,
    rock: '#9c8c72', rockTones: ['#857458', '#b7a688', '#6f604a'],
  },
  pine: {
    stucco: '#dad0b2', stuccoTones: ['#c6b288', '#ebe0c0', '#b39e72'],
    roof: '#704b31', roofTones: ['#5a3b27', '#886340', '#503524'],
    ground: '#5d6c3e', groundTones: ['#495e33', '#77875a', '#3a4e2c', '#8c9969'],
    grassTones: ['#44622e', '#608242', '#375329'],
    moss: 0x4b6245, cypress: 0x25462d, olive: 0x4f6d42, pine: 0x2b5034,
    rock: '#8f9196', rockTones: ['#74767c', '#a8aab0', '#5e6066'],
  },
  dunes: {
    stucco: '#f0ddb2', stuccoTones: ['#e0c597', '#f8ebc8', '#d0b381'],
    roof: '#ad6d3e', roofTones: ['#925831', '#c4834d', '#7e4e2b'],
    ground: '#c6a46c', groundTones: ['#ac8d5c', '#dcc08b', '#9a7d50', '#e9d09e'],
    grassTones: ['#8e9450', '#aca460', '#797e44'],
    moss: 0x8e8959, cypress: 0x3e5d34, olive: 0x6f7e4b, pine: 0x47633c,
    rock: '#b48d60', rockTones: ['#9b774e', '#c8a272', '#826540'],
  },
};

const MAPS = [
  {
    id: 'neon_harbor', name: 'Neon Harbor', desc: 'Temple harbor, warehouses, lighthouse', style: 'harbor',
    sky: 0x6eaee6, fog: 0xdce6ee, bounds: 120, sun: 0xffe4b8,
    pois: [
      ['Container Yard', -55, -45], ['Warehouse Row', 45, -55], ['Lighthouse Point', 0, 70],
      ['Harbor Market', 0, 0], ['Dry Dock', -70, 45], ['Ferry Terminal', 70, 40],
    ],
  },
  {
    id: 'pinepeak_valley', name: 'Pinepeak Valley', desc: 'Cabins, sawmill, watchtower, lake', style: 'pine',
    sky: 0x72b6eb, fog: 0xd9e8e4, bounds: 130, sun: 0xfff0d0,
    pois: [
      ['Sawmill', -50, -40], ['Cabin Village', 45, -45], ['Watchtower Ridge', 0, 65],
      ['Emerald Lake', -15, 5], ['Ranger Station', 65, 45], ['Quarry', -75, 50],
    ],
  },
  {
    id: 'sunspire_dunes', name: 'Sunspire Dunes', desc: 'Oasis town, ruins, spire tower', style: 'dunes',
    sky: 0x86c2ea, fog: 0xf1e1c4, bounds: 125, sun: 0xffdfad,
    pois: [
      ['Oasis Town', 0, -10], ['Sunspire Ruins', -60, -55], ['Canyon Gate', 60, -50],
      ['Market Bazaar', 45, 35], ['Spire Tower', 0, 72], ['Caravan Camp', -65, 45],
    ],
  },
];

const BOT_NAMES = ['Vex', 'Nova', 'Rook', 'Juno', 'Kade', 'Mira', 'Onyx', 'Sable', 'Talon', 'Ivy', 'Dax', 'Luna', 'Riven', 'Kira'];
const BOT_COLORS = [0xc94f4f, 0x4f7fc9, 0x4fae5e, 0xd9a13b, 0x9a5fc9, 0x3fb8ad, 0xd97a3b, 0xb8bcc9];

const SKIN_MAP = {
  cobalt: 0x2f7dff,
  azure: 0x2f7dff,
  crimson: 0xe64545,
  emerald: 0x34d36e,
  obsidian: 0x242834,
  gold: 0xf5b93b,
  amber: 0xf59e0b,
  violet: 0x9b5de5,
  phantom: 0x5d6d82,
  arctic: 0xdbeafe,
  coral: 0xff6b6b,
  teal: 0x14b8a6,
};
const VISOR_MAP = {
  cyan: 0x38f2ff,
  gold: 0xffd24d,
  magenta: 0xff4fd8,
  lime: 0x6bff5c,
  crimson: 0xff4545,
  white: 0xffffff,
  orange: 0xff8c2b,
};

function resolveColor(val, table, fallback) {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const low = val.trim().toLowerCase();
    if (table[low] !== undefined) return table[low];
    if (low.startsWith('#') || low.startsWith('0x')) {
      const parsed = parseInt(low.replace(/^#|0x/, ''), 16);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallback;
}

const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer:coarse)').matches;

const QUALITY_PRESETS = {
  low:    { pixelRatio: 1.0,  shadow: 1024, grass: 400,  trees: 28, bloom: false, dust: 0,   bloomScale: 0.4  },
  medium: { pixelRatio: 1.25, shadow: 1024, grass: 950,  trees: 42, bloom: false, dust: 120, bloomScale: 0.5  },
  high:   { pixelRatio: 1.5,  shadow: 1536, grass: 1800, trees: 58, bloom: true,  dust: 260, bloomScale: 0.5  },
};

let profile = loadProfile();
if (!profile.quality) profile.quality = coarse ? 'medium' : 'high';
let qLevel = params.get('q') || profile.quality || (coarse ? 'medium' : 'high');
if (!QUALITY_PRESETS[qLevel]) qLevel = 'medium';
let QUALITY = QUALITY_PRESETS[qLevel];

const shotMap = params.get('shot');
const playMap = params.get('play');
const inviteRoom = params.get('room');
const customServer = params.get('server');

const mulberry = V.mulberry;

// -----------------------------------------------------------------------------
// Renderer + Half-Res Bloom + Subtle Color Grade + Adaptive DPR
// -----------------------------------------------------------------------------
const gameHost = document.getElementById('game') || document.body;
const renderer = new THREE.WebGLRenderer({
  antialias: !QUALITY.bloom,
  powerPreference: 'high-performance',
  stencil: false,
});
let currentPixelRatio = Math.min(devicePixelRatio || 1, QUALITY.pixelRatio);
let adaptiveDprScale = 1.0;
renderer.setPixelRatio(currentPixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.setSize(innerWidth, innerHeight);
gameHost.appendChild(renderer.domElement);

let shadowDirty = true;
let shadowFrame = 0;
let lastShadowX = 1e9;
let lastShadowZ = 1e9;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(profile.fov || 78, innerWidth / innerHeight, 0.06, 920);
camera.rotation.order = 'YXZ';

let composer = null;
let bloomPass = null;
let gradePass = null;

function setupPostProcessing() {
  if (!QUALITY.bloom) {
    composer = null;
    bloomPass = null;
    gradePass = null;
    return;
  }
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bw = Math.max(1, Math.floor(innerWidth * QUALITY.bloomScale));
  const bh = Math.max(1, Math.floor(innerHeight * QUALITY.bloomScale));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(bw, bh), 0.24, 0.45, 0.90);
  composer.addPass(bloomPass);
  gradePass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uStormAmt: { value: 0 },
      uHurtAmt: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime, uStormAmt, uHurtAmt;
      void main(){
        vec2 d = vUv - 0.5; float r2 = dot(d,d);
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        c = mix(c, c * vec3(1.045, 1.005, 0.955), 0.35);
        c = mix(c, c * vec3(0.86, 0.62, 1.18), uStormAmt * clamp(r2 * 3.0, 0.0, 0.55));
        c = mix(c, c * vec3(1.25, 0.55, 0.55), uHurtAmt * clamp(r2 * 2.8, 0.0, 0.5));
        c *= 1.0 - r2 * 0.26;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());
}
setupPostProcessing();

function updateRendererSize() {
  camera.aspect = innerWidth / Math.max(1, innerHeight);
  camera.updateProjectionMatrix();
  const pr = Math.max(0.75, Math.min(devicePixelRatio || 1, QUALITY.pixelRatio) * adaptiveDprScale);
  currentPixelRatio = pr;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  if (composer) {
    composer.setPixelRatio(pr);
    composer.setSize(innerWidth, innerHeight);
  }
  if (bloomPass) {
    bloomPass.resolution.set(
      Math.max(1, Math.floor(innerWidth * QUALITY.bloomScale)),
      Math.max(1, Math.floor(innerHeight * QUALITY.bloomScale))
    );
  }
}
addEventListener('resize', updateRendererSize);

// -----------------------------------------------------------------------------
// Pre-allocated Scratch Math (zero GC churn inside animation loop!)
// -----------------------------------------------------------------------------
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _ray = new THREE.Ray();
const _box = new THREE.Box3();
const _sphere = new THREE.Sphere();
const _quat = new THREE.Quaternion();
const _obj = new THREE.Object3D();
const _color = new THREE.Color();

// -----------------------------------------------------------------------------
// Spatial Hash Grid for Static AABB Colliders
// -----------------------------------------------------------------------------
const CELL_SIZE = 16;
const spatialGrid = new Map();
let colliders = [];

function clearColliders() {
  colliders.length = 0;
  spatialGrid.clear();
}

function cellKey(cx, cz) {
  return ((cx + 512) << 12) | (cz + 512);
}

function addCollider(cx, cy, cz, sx, sy, sz) {
  const c = {
    minX: cx - sx * 0.5, minY: cy - sy * 0.5, minZ: cz - sz * 0.5,
    maxX: cx + sx * 0.5, maxY: cy + sy * 0.5, maxZ: cz + sz * 0.5,
    id: colliders.length,
    stamp: -1,
  };
  colliders.push(c);
  const x0 = Math.floor(c.minX / CELL_SIZE), x1 = Math.floor(c.maxX / CELL_SIZE);
  const z0 = Math.floor(c.minZ / CELL_SIZE), z1 = Math.floor(c.maxZ / CELL_SIZE);
  for (let gx = x0; gx <= x1; gx++) {
    for (let gz = z0; gz <= z1; gz++) {
      const k = cellKey(gx, gz);
      let list = spatialGrid.get(k);
      if (!list) { list = []; spatialGrid.set(k, list); }
      list.push(c);
    }
  }
}

let queryStamp = 0;
function collides(px, py, pz, height, half = 0.36) {
  const x0 = Math.floor((px - half) / CELL_SIZE), x1 = Math.floor((px + half) / CELL_SIZE);
  const z0 = Math.floor((pz - half) / CELL_SIZE), z1 = Math.floor((pz + half) / CELL_SIZE);
  const stamp = ++queryStamp;
  for (let gx = x0; gx <= x1; gx++) {
    for (let gz = z0; gz <= z1; gz++) {
      const list = spatialGrid.get(cellKey(gx, gz));
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.stamp === stamp) continue;
        c.stamp = stamp;
        if (px + half > c.minX && px - half < c.maxX &&
            py + height > c.minY && py < c.maxY &&
            pz + half > c.minZ && pz - half < c.maxZ) {
          return true;
        }
      }
    }
  }
  return false;
}

// Fast slab ray-AABB intersection (zero allocations)
function rayAabbDist(ox, oy, oz, dx, dy, dz, c, maxDist) {
  const invX = dx !== 0 ? 1 / dx : 1e9;
  const invY = dy !== 0 ? 1 / dy : 1e9;
  const invZ = dz !== 0 ? 1 / dz : 1e9;
  const t1 = (c.minX - ox) * invX, t2 = (c.maxX - ox) * invX;
  const t3 = (c.minY - oy) * invY, t4 = (c.maxY - oy) * invY;
  const t5 = (c.minZ - oz) * invZ, t6 = (c.maxZ - oz) * invZ;
  const tmin = Math.max(Math.max(Math.min(t1, t2), Math.min(t3, t4)), Math.min(t5, t6));
  const tmax = Math.min(Math.min(Math.max(t1, t2), Math.max(t3, t4)), Math.max(t5, t6));
  if (tmax < 0 || tmin > tmax || tmin > maxDist) return -1;
  return tmin >= 0 ? tmin : tmax;
}

function raycastColliders(ox, oy, oz, dx, dy, dz, maxDist) {
  let best = maxDist;
  const steps = Math.max(1, Math.ceil(maxDist / CELL_SIZE));
  const stepDist = maxDist / steps;
  const stamp = ++queryStamp;
  for (let s = 0; s <= steps; s++) {
    const sx = ox + dx * (s * stepDist);
    const sz = oz + dz * (s * stepDist);
    const gx0 = Math.floor(sx / CELL_SIZE);
    const gz0 = Math.floor(sz / CELL_SIZE);
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        const list = spatialGrid.get(cellKey(gx0 + ix, gz0 + iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.stamp === stamp) continue;
          c.stamp = stamp;
          const d = rayAabbDist(ox, oy, oz, dx, dy, dz, c, best);
          if (d >= 0 && d < best) best = d;
        }
      }
    }
    if (s * stepDist > best) break;
  }
  return best;
}

function losBlocked(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 0.6) return false;
  const hit = raycastColliders(ax, ay, az, dx / dist, dy / dist, dz / dist, dist - 0.5);
  return hit < dist - 0.55;
}

function moveActor(a, dt, height = 1.8) {
  let nx = a.pos.x + a.vel.x * dt;
  if (collides(nx, a.pos.y, a.pos.z, height)) { nx = a.pos.x; a.vel.x = 0; }
  let nz = a.pos.z + a.vel.z * dt;
  if (collides(nx, a.pos.y, nz, height)) { nz = a.pos.z; a.vel.z = 0; }
  let ny = a.pos.y + a.vel.y * dt;
  a.grounded = false;
  if (ny <= 0) {
    ny = 0; a.vel.y = 0; a.grounded = true;
  } else if (collides(nx, ny, nz, height)) {
    if (a.vel.y < 0) a.grounded = true;
    ny = a.pos.y; a.vel.y = 0;
  }
  const lim = map ? map.bounds - 1 : 120;
  if (nx < -lim) { nx = -lim; a.vel.x = 0; } else if (nx > lim) { nx = lim; a.vel.x = 0; }
  if (nz < -lim) { nz = -lim; a.vel.z = 0; } else if (nz > lim) { nz = lim; a.vel.z = 0; }
  a.pos.set(nx, ny, nz);
}

// -----------------------------------------------------------------------------
// Pooled Tracers & Instanced Particles (zero runtime allocations!)
// -----------------------------------------------------------------------------
const TRACER_POOL_SIZE = 48;
const tracerGroup = new THREE.Group();
const tracerGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 5, 1, true);
tracerGeo.rotateX(Math.PI / 2);
const tracerPool = [];

for (let i = 0; i < TRACER_POOL_SIZE; i++) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd966, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const m = new THREE.Mesh(tracerGeo, mat);
  m.visible = false;
  m.frustumCulled = false;
  tracerGroup.add(m);
  tracerPool.push({ mesh: m, mat, t: 0, maxT: 0.08 });
}
let tracerCursor = 0;

function spawnTracer(fromX, fromY, fromZ, toX, toY, toZ, color = 0xffd966) {
  const slot = tracerPool[tracerCursor++ % TRACER_POOL_SIZE];
  _v0.set(fromX, fromY, fromZ);
  _v1.set(toX, toY, toZ);
  const len = Math.max(0.1, _v0.distanceTo(_v1));
  slot.mesh.position.copy(_v0).lerp(_v1, 0.5);
  slot.mesh.scale.set(1, 1, len);
  slot.mesh.lookAt(_v1);
  slot.mat.color.setHex(color);
  slot.mat.opacity = 0.88;
  slot.mesh.visible = true;
  slot.t = 0.085;
  slot.maxT = 0.085;
}

const PARTICLE_POOL_SIZE = 160;
const particleGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false });
const particleIM = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_POOL_SIZE);
particleIM.frustumCulled = false;
particleIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
const particles = [];
for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
  particles.push({ alive: false, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, t: 0, maxT: 0.4, scale: 1 });
  _obj.position.set(0, -999, 0);
  _obj.scale.set(0, 0, 0);
  _obj.updateMatrix();
  particleIM.setMatrixAt(i, _obj.matrix);
  particleIM.setColorAt(i, _color.setHex(0xffffff));
}
let particleCursor = 0;

function spawnBurst(x, y, z, count, colorHex, speed = 5.5, life = 0.42, scale = 1.0) {
  _color.setHex(colorHex);
  for (let i = 0; i < count; i++) {
    const p = particles[particleCursor++ % PARTICLE_POOL_SIZE];
    p.alive = true;
    p.x = x; p.y = y; p.z = z;
    const a = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.85) * speed;
    p.vx = Math.cos(a) * spd;
    p.vy = (0.25 + Math.random() * 0.95) * speed * 0.7;
    p.vz = Math.sin(a) * spd;
    p.t = life * (0.65 + Math.random() * 0.5);
    p.maxT = p.t;
    p.scale = scale * (0.65 + Math.random() * 0.75);
    particleIM.setColorAt(particleCursor % PARTICLE_POOL_SIZE === 0 ? PARTICLE_POOL_SIZE - 1 : (particleCursor - 1) % PARTICLE_POOL_SIZE, _color);
  }
  if (particleIM.instanceColor) particleIM.instanceColor.needsUpdate = true;
}

function updatePools(dt) {
  for (let i = 0; i < TRACER_POOL_SIZE; i++) {
    const slot = tracerPool[i];
    if (slot.t <= 0) continue;
    slot.t -= dt;
    if (slot.t <= 0) {
      slot.mesh.visible = false;
      slot.mat.opacity = 0;
    } else {
      slot.mat.opacity = (slot.t / slot.maxT) * 0.88;
    }
  }
  let dirty = false;
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const p = particles[i];
    if (!p.alive) continue;
    dirty = true;
    p.t -= dt;
    if (p.t <= 0) {
      p.alive = false;
      _obj.position.set(0, -999, 0);
      _obj.scale.set(0, 0, 0);
      _obj.updateMatrix();
      particleIM.setMatrixAt(i, _obj.matrix);
    } else {
      p.vy -= 14 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.04) { p.y = 0.04; p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const s = p.scale * (p.t / p.maxT);
      _obj.position.set(p.x, p.y, p.z);
      _obj.rotation.set(p.t * 9, p.t * 7, 0);
      _obj.scale.setScalar(s);
      _obj.updateMatrix();
      particleIM.setMatrixAt(i, _obj.matrix);
    }
  }
  if (dirty) particleIM.instanceMatrix.needsUpdate = true;
}

// -----------------------------------------------------------------------------
// State
// -----------------------------------------------------------------------------
let map = MAPS[0];
let M = null;
let B = null;
let worldRoot = null;
let envRT = null;
let skyCtrl = null;
let waterCtrl = null;
let stormCtrl = null;
let sunLight = null;
let lobbyGroup = null;
let lobbyHero = null;
let lobbyRing = null;
const lobbyFriendModels = [];

let loot = [];
let bots = [];
const remotes = new Map(); // playerId -> { model, gun, name, team, alive, lastPos }
const pings = []; // { mesh, pos, label, t, owner }

let anim = freshAnim();
function freshAnim() {
  return { flames: [], lights: [], rings: [], dust: null, core: null };
}

let screen = 'lobby'; // 'lobby' | 'playing' | 'gameover'
let mode = 'br'; // 'br' | 'duos' | 'squads' | 'duel' | 'ffa'
let matchActive = false;
let matchFinished = false;
let isMultiplayerMatch = false;
let matchTime = 0;
let zoneRadius = 170;
let zoneTarget = 12;
let roomState = null;
let leaderboardData = [];
let pingSendTimer = 0;
let inputSendTimer = 0;
let hudTimer = 0;
let footstepTimer = 0;
let hitT = 0, hitHead = false, hitShieldBreak = false, dmgT = 0;
let emoteWheelOpen = false;
let killfeed = [];
let spectateId = null;

const player = {
  pos: new THREE.Vector3(95, 0, 0),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  health: 100,
  shield: 50,
  maxHp: 100,
  maxShield: 100,
  alive: true,
  grounded: false,
  crouch: false,
  sliding: false,
  slideT: 0,
  slideDirX: 0,
  slideDirZ: 0,
  weapon: 0,
  ammo: WEAPONS[0].mag,
  reserve: WEAPONS[0].mag * 5,
  miniShields: 2,
  medkits: 1,
  healT: 0,
  healDur: 0,
  healKind: '',
  cooldown: 0,
  reloadT: 0,
  recoilPitch: 0,
  kills: 0,
  deaths: 0,
  dmgDealt: 0,
};

const keys = Object.create(null);
let mouseDown = false, adsDown = false, fireEdge = false;
const touch = { moveX: 0, moveY: 0, fire: false, jump: false, ads: false, reload: false, crouch: false };
let lobbyMouseX = 0, lobbyMouseY = 0;

// View-model
const viewGun = new THREE.Group();
let viewGunWeapon = -1;
let muzzleFlash = null;
let muzzleLight = null;
viewGun.position.set(0.22, -0.155, -0.52);
camera.add(viewGun);

// -----------------------------------------------------------------------------
// Compatibility Adapters for Upgraded visuals.js Exports
// -----------------------------------------------------------------------------
function makeCharacter(bodyHex, visorHex, rankHex, isLocalLobby = false) {
  if (typeof V.createCharacterModel === 'function') {
    const res = V.createCharacterModel(THREE, { bodyColor: bodyHex, visorColor: visorHex, rankColor: rankHex, isLocalLobby });
    return {
      root: res.group,
      setPose: res.setPose || (() => {}),
      setWeapon: res.setWeapon || (() => {}),
      setColors: res.setColors || (() => {}),
      legacy: null,
    };
  }
  const c = V.character(THREE, M, bodyHex, rankHex);
  return {
    root: c.root,
    setPose: (speed, crouch, aim, t) => V.animateCharacter(c, t, speed, 0),
    setWeapon: () => {},
    setColors: () => {},
    legacy: c,
  };
}

function makeViewWeapon(weaponDef) {
  if (typeof V.createViewModel === 'function') {
    return V.createViewModel(THREE, weaponDef);
  }
  const gun = V.gunModel(THREE, M, weaponDef.id, weaponDef.accent);
  const wrap = new THREE.Group();
  wrap.add(gun);
  wrap.add(V.viewHands(THREE));
  wrap.userData.sightY = gun.userData.sightY || 0.16;
  wrap.userData.muzzle = gun.userData.muzzle || new THREE.Vector3(0, 0.06, -0.75);
  return wrap;
}

function myNetId() {
  return typeof net.getPlayerId === 'function' ? net.getPlayerId() : net._playerId;
}

function decorateRoom(room) {
  if (!room) return null;
  const pid = myNetId();
  const players = room.players || room.members || [];
  const me = players.find(p => p.id === pid);
  return {
    ...room,
    players,
    isHost: room.hostId ? room.hostId === pid : !!room.isHost,
    myReady: me ? !!me.ready : !!room.myReady,
    myTeam: me ? me.team : room.myTeam,
  };
}

function rebuildViewGun() {
  if (viewGunWeapon === player.weapon && M) return;
  viewGunWeapon = player.weapon;
  while (viewGun.children.length) {
    const ch = viewGun.children.pop();
    V.disposeObject?.(ch, { onlyOwned: true });
  }
  if (!M) return;
  const w = WEAPONS[player.weapon];
  const vm = makeViewWeapon(w);
  const gObj = vm.group || vm;
  if (typeof V.createViewModel !== 'function') gObj.scale.setScalar(w.id === 'sidearm' ? 0.72 : 0.88);
  viewGun.add(gObj);
  viewGun.userData.sightY = vm.userData?.sightY ?? vm.sightY ?? 0.16;
  const muzzlePos = vm.userData?.muzzle || vm.muzzle || new THREE.Vector3(0, 0.06, -0.75);
  const flashTex = V.cloudTexture(THREE, 5);
  muzzleFlash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: flashTex, color: 0xffd077, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  muzzleFlash.scale.set(0.38, 0.38, 1);
  muzzleFlash.position.copy(muzzlePos);
  viewGun.add(muzzleFlash);
  muzzleLight = new THREE.PointLight(0xffb24d, 0, 8, 1.8);
  muzzleLight.position.copy(muzzlePos);
  viewGun.add(muzzleLight);
}

// -----------------------------------------------------------------------------
// World Building & Cleanup
// -----------------------------------------------------------------------------
function clearWorld() {
  if (worldRoot) {
    scene.remove(worldRoot);
    V.disposeObject?.(worldRoot);
    worldRoot = null;
  }
  if (lobbyGroup) {
    scene.remove(lobbyGroup);
    V.disposeObject?.(lobbyGroup);
    lobbyGroup = null;
    lobbyHero = null;
    lobbyRing = null;
    lobbyFriendModels.length = 0;
  }
  if (envRT) {
    if (typeof V.disposeEnvMap === 'function') V.disposeEnvMap(envRT);
    else envRT.dispose?.();
    envRT = null;
  }
  scene.environment = null;
  remotes.clear();
  for (const p of pings) { scene.remove(p.mesh); V.disposeObject?.(p.mesh); }
  pings.length = 0;
  loot.length = 0;
  bots.length = 0;
  clearColliders();
  anim = freshAnim();
  skyCtrl = null;
  waterCtrl = null;
  stormCtrl = null;
  sunLight = null;
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function buildTerrain(def, rng) {
  const R = def.bounds * 3.8, SEG = 112;
  const geo = new THREE.PlaneGeometry(R, R, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0xffffff);
  const cDry = new THREE.Color(0xd9c69c);
  const cRock = new THREE.Color(0x9a8f7e);
  const cSnow = new THREE.Color(0xf4f9ff);
  const cSand = new THREE.Color(0xedd5a0);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
    const rim = THREE.MathUtils.smoothstep(r, def.bounds * 1.02, def.bounds * 1.75);
    const n = Math.sin(x * 0.021 + 3) * Math.cos(z * 0.017 - 2) * 0.6
      + Math.sin(x * 0.055) * Math.sin(z * 0.047) * 0.3
      + Math.sin(Math.atan2(z, x) * 7 + r * 0.012) * 0.45;
    let h = rim * rim * (26 + n * 17) + rim * Math.max(0, n) * 9;
    h += THREE.MathUtils.smoothstep(r, def.bounds * 0.92, def.bounds * 1.05) * 1.1;
    pos.setY(i, h - 0.04);
    const slope = rim * Math.abs(n);
    tmp.copy(cGrass).lerp(cDry, THREE.MathUtils.clamp(rim * 0.8 + Math.max(0, n) * 0.3, 0, 1));
    if (def.style === 'dunes') tmp.lerp(cSand, 0.72);
    tmp.lerp(cRock, THREE.MathUtils.clamp(slope * 1.15, 0, 0.9));
    if (h > 30) tmp.lerp(cSnow, THREE.MathUtils.clamp((h - 30) / 14, 0, 1));
    const shade = 0.88 + ((Math.sin(x * 0.045 + 2) * Math.cos(z * 0.038 - 1)) * 0.5 + 0.5) * 0.18;
    colors[i * 3] = tmp.r * shade;
    colors[i * 3 + 1] = tmp.g * shade;
    colors[i * 3 + 2] = tmp.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = M.terrain.clone();
  mat.vertexColors = true;
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true;
  worldRoot.add(ground);

  const bucket = new V.GeoBucket(THREE);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rng() * 0.22;
    const r = def.bounds * (3.25 + rng() * 0.85);
    const hgt = 52 + rng() * 54;
    const rad = 95 + rng() * 75;
    bucket.add(V.blobGeo(THREE, 1, 500 + i * 13, 0.26, 2), i % 3 ? M.rock : M.moss,
      Math.cos(a) * r, hgt * 0.3, Math.sin(a) * r, 0, rng() * 3, 0, rad, hgt, rad);
    if (def.style !== 'dunes') {
      bucket.add(new THREE.ConeGeometry(rad * 0.34, hgt * 0.42, 8), M.snow,
        Math.cos(a) * r, hgt * 0.86, Math.sin(a) * r, 0, rng() * 3, 0);
    }
  }
  bucket.build(worldRoot, { shadow: false });
}

function lantern(x, z, withLight) {
  B.add(V.bev(THREE, 0.62, 0.22, 0.62, 0.05), M.limestone, x, 0.11, z);
  B.add(new THREE.CylinderGeometry(0.16, 0.24, 0.95, 10), M.limestone, x, 0.68, z);
  B.add(V.bev(THREE, 0.58, 0.14, 0.58, 0.04), M.limestone, x, 1.22, z);
  const core = addMesh(worldRoot, V.bev(THREE, 0.32, 0.4, 0.32, 0.06), M.lantern, x, 1.5, z, false);
  anim.flames.push(core);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.add(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), M.bronze, x + sx * 0.22, 1.52, z + sz * 0.22);
  }
  B.add(new THREE.ConeGeometry(0.58, 0.42, 4), M.roofTile, x, 1.98, z, 0, Math.PI / 4);
  B.add(new THREE.SphereGeometry(0.09, 10, 8), M.gilded, x, 2.26, z);
  if (withLight) {
    const L = new THREE.PointLight(0xff9e45, 14, 15, 1.8);
    L.position.set(x, 1.7, z);
    worldRoot.add(L);
    anim.lights.push(L);
  }
  addCollider(x, 1, z, 0.55, 2, 0.55);
}

function brazier(x, z, withLight) {
  B.add(new THREE.CylinderGeometry(0.3, 0.52, 0.95, 12), M.bronze, x, 0.48, z);
  B.add(new THREE.TorusGeometry(0.42, 0.07, 8, 16), M.gilded, x, 0.92, z, Math.PI / 2);
  B.add(new THREE.CylinderGeometry(0.88, 0.42, 0.42, 14), M.bronze, x, 1.16, z);
  const coals = addMesh(worldRoot, V.blobGeo(THREE, 0.58, (x * 31 + z * 17) | 0, 0.3, 1), M.coals, x, 1.34, z, false);
  coals.scale.y = 0.42;
  anim.flames.push(coals);
  if (withLight) {
    const L = new THREE.PointLight(0xff7a26, 20, 18, 1.8);
    L.position.set(x, 1.9, z);
    worldRoot.add(L);
    anim.lights.push(L);
  }
  addCollider(x, 0.75, z, 1.3, 1.5, 1.3);
}

function windowUnit(x, y, z, ry, warm = true) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const off = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
  B.add(V.bev(THREE, 1.34, 1.9, 0.1, 0.04), M.limestone, ...off(0, 0, 0.03), 0, ry);
  B.add(V.bev(THREE, 1.12, 1.68, 0.08, 0.03), warm ? M.glassWarm : M.glassCool, ...off(0, 0, 0.07), 0, ry);
  B.add(V.bev(THREE, 0.07, 1.68, 0.05, 0.02), M.cedar, ...off(0, 0, 0.12), 0, ry);
  B.add(V.bev(THREE, 1.12, 0.07, 0.05, 0.02), M.cedar, ...off(0, 0.1, 0.12), 0, ry);
  B.add(V.bev(THREE, 1.55, 0.16, 0.3, 0.05), M.travertine, ...off(0, -1.02, 0.14), 0, ry);
  B.add(V.bev(THREE, 1.5, 0.18, 0.22, 0.05), M.travertine, ...off(0, 1.02, 0.1), 0, ry);
}

function doorUnit(x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const off = (dx, dy, dz) => [x + dx * c + dz * s, dy, z - dx * s + dz * c];
  for (const sx of [-1, 1]) {
    B.add(V.bev(THREE, 0.62, 2.9, 0.14, 0.04), M.cedar, ...off(sx * 0.62, 1.45, 0.1), 0, ry);
    B.add(V.bev(THREE, 0.44, 0.9, 0.05, 0.02), M.bronze, ...off(sx * 0.62, 2.2, 0.19), 0, ry);
    B.add(new THREE.TorusGeometry(0.11, 0.025, 8, 14), M.gilded, ...off(sx * 0.14, 1.4, 0.22), 0, ry);
  }
}

function temple(rng, cx, cz, w, d, h, ry) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; worldRoot.add(g);
  const local = new V.GeoBucket(THREE);
  local.add(V.bev(THREE, w + 3.4, 0.5, d + 3.4, 0.08), M.travertine, 0, 0.25, 0);
  local.add(V.bev(THREE, w + 2.2, 0.5, d + 2.2, 0.08), M.limestone, 0, 0.72, 0);
  local.add(V.stairsGeo(THREE, 5, 3, 0.32, 0.85), M.travertine, 0, 0, d / 2 + 2.6);
  const colH = h - 1.6, nx = Math.max(3, Math.round(w / 3.4)), nz = Math.max(3, Math.round(d / 3.6));
  for (let i = 0; i < nx; i++) {
    const x = -w / 2 + (i / (nx - 1)) * w;
    local.add(V.columnGeo(THREE, colH, rng() < 0.14, rng), M.marble, x, 0.95, d / 2);
    local.add(V.columnGeo(THREE, colH, rng() < 0.2, rng), M.marble, x, 0.95, -d / 2);
  }
  for (let i = 1; i < nz - 1; i++) {
    const z = -d / 2 + (i / (nz - 1)) * d;
    local.add(V.columnGeo(THREE, colH, rng() < 0.18, rng), M.marble, -w / 2, 0.95, z);
    local.add(V.columnGeo(THREE, colH, rng() < 0.18, rng), M.marble, w / 2, 0.95, z);
  }
  const topY = 0.95 + colH + 1.3;
  local.add(V.bev(THREE, w + 1.7, 0.62, d + 1.7, 0.07), M.limestone, 0, topY, 0);
  local.add(V.bev(THREE, w + 1.9, 0.3, d + 1.9, 0.06), M.bronze, 0, topY - 0.42, 0);
  for (let i = 0; i < nx * 2; i++) {
    local.add(V.bev(THREE, 0.5, 0.5, 0.18, 0.04), M.marble, -w / 2 + (i / (nx * 2 - 1)) * w, topY, d / 2 + 0.92);
  }
  local.add(V.pedimentGeo(THREE, w + 1.7, h * 0.34, 0.7), M.marble, 0, topY + 0.3, d / 2 + 0.5);
  local.add(V.pedimentGeo(THREE, w + 1.7, h * 0.34, 0.7), M.marble, 0, topY + 0.3, -d / 2 - 0.5);
  local.add(V.pitchedRoofGeo(THREE, w + 1.9, d + 1.9, h * 0.34), M.roofTile, 0, topY + 0.3, 0);
  local.add(new THREE.CylinderGeometry(0.16, 0.16, w + 1.6, 10), M.gilded, 0, topY + 0.3 + h * 0.34, 0, 0, 0, Math.PI / 2);
  const cw = w * 0.62, cd = d * 0.6, ch = colH + 0.4;
  local.add(V.archWallGeo(THREE, cw, ch, 0.45, 2.6, 3.8), M.stucco, 0, 0.95, cd / 2);
  local.add(V.windowWallGeo(THREE, cw, ch, 0.45, 3), M.stucco, 0, 0.95, -cd / 2);
  local.add(V.windowWallGeo(THREE, cd, ch, 0.45, 2), M.stucco, -cw / 2, 0.95, 0, 0, Math.PI / 2);
  local.add(V.windowWallGeo(THREE, cd, ch, 0.45, 2), M.stucco, cw / 2, 0.95, 0, 0, Math.PI / 2);
  local.build(g);
  const swap = Math.abs(Math.sin(ry)) > 0.7;
  const cwW = swap ? cd : cw, cwD = swap ? cw : cd;
  addCollider(cx, ch / 2 + 1, cz - cwD / 2, cwW, ch, 0.6);
  addCollider(cx - cwW / 2, ch / 2 + 1, cz, 0.6, ch, cwD);
  addCollider(cx + cwW / 2, ch / 2 + 1, cz, 0.6, ch, cwD);
  const seg = (cwW - 2.8) / 2;
  addCollider(cx - 1.4 - seg / 2, ch / 2 + 1, cz + cwD / 2, seg, ch, 0.6);
  addCollider(cx + 1.4 + seg / 2, ch / 2 + 1, cz + cwD / 2, seg, ch, 0.6);
}

function house(rng, cx, cz, w, d, h, ry, style) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; worldRoot.add(g);
  const L = new V.GeoBucket(THREE);
  const wall = style === 'pine' ? M.cedar : M.stucco;
  L.add(V.bev(THREE, w + 1.4, 0.55, d + 1.4, 0.09), M.limestone, 0, 0.27, 0);
  L.add(V.archWallGeo(THREE, w, h, 0.42, 2.3, 3.3), wall, 0, 0.5, d / 2);
  L.add(V.windowWallGeo(THREE, w, h, 0.42, 2), wall, 0, 0.5, -d / 2);
  L.add(V.windowWallGeo(THREE, d, h, 0.42, 2), wall, -w / 2, 0.5, 0, 0, Math.PI / 2);
  L.add(V.windowWallGeo(THREE, d, h, 0.42, 2), wall, w / 2, 0.5, 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      L.add(V.bev(THREE, 0.62, 0.5, 0.62, 0.06), M.limestone, sx * w / 2, 0.85 + i * (h / 4), sz * d / 2);
    }
  }
  L.add(V.bev(THREE, w + 0.5, 0.34, d + 0.5, 0.06), M.travertine, 0, h + 0.55, 0);
  if (style === 'dunes' && rng() < 0.6) {
    L.add(V.domeGeo(THREE, Math.min(w, d) * 0.52, 0.78), M.roofTile, 0, h + 0.7, 0);
    L.add(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 8), M.gilded, 0, h + 0.7 + Math.min(w, d) * 0.42, 0);
    L.add(new THREE.SphereGeometry(0.2, 12, 10), M.gilded, 0, h + 1.05 + Math.min(w, d) * 0.42, 0);
  } else {
    const rh = 1.7 + rng() * 1.1;
    L.add(V.pitchedRoofGeo(THREE, w + 1.7, d + 1.7, rh), M.roofTile, 0, h + 0.7, 0);
    L.add(new THREE.CylinderGeometry(0.17, 0.17, w + 1.5, 10), M.bronze, 0, h + 0.7 + rh, 0, 0, 0, Math.PI / 2);
    for (const sx of [-1, 1]) {
      L.add(V.pedimentGeo(THREE, d, rh * 0.92, 0.4), wall, sx * (w / 2 - 0.1), h + 0.68, 0, 0, Math.PI / 2);
    }
    const chx = w * 0.3;
    L.add(V.bev(THREE, 0.85, 2.1, 0.85, 0.07), M.limestone, chx, h + rh * 0.75, 0);
    L.add(V.bev(THREE, 1.1, 0.24, 1.1, 0.05), M.travertine, chx, h + rh * 0.75 + 1.12, 0);
    L.add(V.bev(THREE, 0.6, 0.3, 0.6, 0.05), M.ironDark, chx, h + rh * 0.75 + 1.3, 0);
  }
  for (const sx of [-1, 1]) L.add(V.columnGeo(THREE, 2.7, false, rng), M.marble, sx * (w / 2 - 1.1), 0.5, d / 2 + 2.1);
  L.add(V.bev(THREE, w - 0.6, 0.24, 2.9, 0.06), M.roofTile, 0, 4.35, d / 2 + 1.25, 0.16);
  L.add(V.stairsGeo(THREE, 3.4, 3, 0.3, 0.8), M.travertine, 0, 0, d / 2 + 2.2);
  L.build(g);
  const c = Math.cos(ry), s = Math.sin(ry);
  const wp = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  const [dx, dz] = wp(0, d / 2 + 0.24); doorUnit(dx, dz, ry);
  for (const sx of [-1, 1]) {
    const [wx, wz] = wp(sx * w * 0.3, d / 2 + 0.22);
    windowUnit(wx, h * 0.58 + 0.5, wz, ry, rng() < 0.75);
    const [bx, bz] = wp(sx * (w / 2 + 0.22), 0);
    windowUnit(bx, h * 0.58 + 0.5, bz, ry + sx * Math.PI / 2, rng() < 0.5);
  }
  const swap = Math.abs(Math.sin(ry)) > 0.7;
  const W = swap ? d : w, D = swap ? w : d;
  addCollider(cx, h / 2 + 0.5, cz - D / 2, W, h, 0.6);
  addCollider(cx - W / 2, h / 2 + 0.5, cz, 0.6, h, D);
  addCollider(cx + W / 2, h / 2 + 0.5, cz, 0.6, h, D);
  const seg = (W - 2.5) / 2;
  addCollider(cx - 1.25 - seg / 2, h / 2 + 0.5, cz + D / 2, seg, h, 0.6);
  addCollider(cx + 1.25 + seg / 2, h / 2 + 0.5, cz + D / 2, seg, h, 0.6);
}

function tower(rng, cx, cz, hgt, lighthouse = false) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); worldRoot.add(g);
  const L = new V.GeoBucket(THREE);
  L.add(new THREE.CylinderGeometry(3.6, 4.3, 1.1, 20), M.limestone, 0, 0.55, 0);
  L.add(new THREE.CylinderGeometry(2.5, 3.4, hgt, 20), lighthouse ? M.stucco : M.limestone, 0, 1 + hgt / 2, 0);
  for (let i = 1; i <= 3; i++) {
    L.add(new THREE.TorusGeometry(3.35 - i * 0.28, 0.16, 8, 22), M.travertine, 0, 1 + hgt * i / 4, 0, Math.PI / 2);
  }
  if (lighthouse) {
    for (let i = 0; i < 3; i++) {
      L.add(new THREE.CylinderGeometry(3.05 - i * 0.3, 3.2 - i * 0.3, hgt * 0.16, 20, 1, true),
        i % 2 ? M.roofTile : M.marble, 0, 1 + hgt * (0.18 + i * 0.3), 0);
    }
  }
  const topY = 1 + hgt;
  L.add(new THREE.CylinderGeometry(3.6, 2.9, 0.55, 20), M.travertine, 0, topY + 0.27, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    L.add(new THREE.CylinderGeometry(0.07, 0.1, 0.85, 7), M.marble, Math.sin(a) * 3.35, topY + 0.95, Math.cos(a) * 3.35);
  }
  L.add(new THREE.TorusGeometry(3.35, 0.09, 8, 30), M.bronze, 0, topY + 1.42, 0, Math.PI / 2);
  if (lighthouse) {
    L.add(new THREE.CylinderGeometry(1.5, 1.7, 2.0, 14), M.ironDark, 0, topY + 1.5, 0);
    const lamp = addMesh(g, new THREE.SphereGeometry(0.95, 16, 12), M.lantern, 0, topY + 1.55, 0, false);
    anim.flames.push(lamp);
    L.add(new THREE.ConeGeometry(2.2, 1.7, 14), M.roofTile, 0, topY + 3.3, 0);
    L.add(new THREE.SphereGeometry(0.24, 12, 10), M.gilded, 0, topY + 4.35, 0);
  } else {
    L.add(new THREE.ConeGeometry(3.7, 3.4, 18), M.roofTile, 0, topY + 2.2, 0);
    L.add(new THREE.CylinderGeometry(0.06, 0.1, 1.5, 8), M.gilded, 0, topY + 4.4, 0);
    L.add(new THREE.SphereGeometry(0.22, 12, 10), M.gilded, 0, topY + 5.2, 0);
  }
  L.add(V.archWallGeo(THREE, 3.4, 3.6, 0.5, 1.9, 3.1), M.limestone, 0, 0, 3.35);
  L.build(g);
  addCollider(cx, hgt / 2, cz, 6.4, hgt + 2, 6.4);
}

function ruins(rng, cx, cz, ry) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; worldRoot.add(g);
  const L = new V.GeoBucket(THREE);
  L.add(V.bev(THREE, 15, 0.5, 11, 0.08), M.travertine, 0, 0.25, 0);
  L.add(V.archWallGeo(THREE, 11, 6.4, 0.55, 3.2, 5.0), M.limestone, 0, 0.5, -3.6);
  L.add(V.archWallGeo(THREE, 8, 4.6, 0.55, 2.4, 3.8), M.stucco, -5.6, 0.5, 0.6, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) L.add(V.columnGeo(THREE, 5.2, i % 2 === 0, rng), M.marble, -4.5 + i * 3, 0.5, 3.4);
  for (let i = 0; i < 5; i++) {
    L.add(new THREE.CylinderGeometry(0.5, 0.5, 1.5, 16), M.marble, -3 + i * 1.65, 0.52, 6.4 + Math.sin(i * 2.2) * 0.5, 0, rng() * 0.5, Math.PI / 2);
  }
  for (let i = 0; i < 10; i++) {
    L.add(V.blobGeo(THREE, 0.35 + rng() * 0.6, (rng() * 999) | 0, 0.42, 1), M.rock,
      (rng() - 0.5) * 13, 0.35, (rng() - 0.5) * 9, rng() * 3, rng() * 3, 0, 1, 0.7, 1);
  }
  L.build(g);
  addCollider(cx, 3.4, cz - 3.6, 11, 6.8, 0.8);
  addCollider(cx - 5.6, 2.6, cz + 0.6, 0.8, 5.2, 8);
}

function cover(rng, x, z) {
  const kind = rng();
  if (kind < 0.38) {
    const n = 1 + ((rng() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const s = 1.5 - i * 0.28, y = 0.75 + i * 1.28, ry = rng() * 0.7;
      B.add(V.bev(THREE, s * 1.5, 1.45, s * 1.5, 0.06), M.cedar, x, y, z, 0, ry);
      B.add(V.bev(THREE, s * 1.56, 0.2, s * 1.56, 0.04), M.bronze, x, y + 0.55, z, 0, ry);
      B.add(V.bev(THREE, s * 1.56, 0.2, s * 1.56, 0.04), M.bronze, x, y - 0.55, z, 0, ry);
    }
    addCollider(x, n * 0.72, z, 2.3, n * 1.45, 2.3);
  } else if (kind < 0.66) {
    for (let i = 0; i < 4; i++) {
      const bx = x + ((i % 2) - 0.5) * 1.25, bz = z + (((i / 2) | 0) - 0.5) * 1.25;
      B.add(new THREE.CylinderGeometry(0.52, 0.52, 1.45, 12), M.cedar, bx, 0.73, bz);
      B.add(new THREE.TorusGeometry(0.54, 0.045, 6, 14), M.ironDark, bx, 1.18, bz, Math.PI / 2);
      B.add(new THREE.TorusGeometry(0.54, 0.045, 6, 14), M.ironDark, bx, 0.3, bz, Math.PI / 2);
    }
    addCollider(x, 0.75, z, 2.4, 1.5, 2.4);
  } else if (kind < 0.86) {
    const ry = rng() * Math.PI, c = Math.cos(ry), s = Math.sin(ry);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      const lx = -2.2 + i * 0.88 + (row % 2) * 0.4;
      B.add(new THREE.CapsuleGeometry(0.3, 0.55, 4, 8), M.sandbag,
        x + lx * c, 0.32 + row * 0.52, z - lx * s, 0, ry, Math.PI / 2);
    }
    addCollider(x, 0.8, z, Math.abs(c) * 5.4 + 1, 1.6, Math.abs(s) * 5.4 + 1);
  } else {
    B.add(V.bev(THREE, 2.6, 1.7, 1.8, 0.09), M.limestone, x, 0.85, z, 0, rng() * 0.6);
    B.add(V.bev(THREE, 2.8, 0.28, 2.0, 0.06), M.bronze, x, 1.82, z, 0, rng() * 0.6);
    addCollider(x, 0.95, z, 2.8, 1.9, 2.0);
  }
}

function buildLobbyPedestal() {
  lobbyGroup = new THREE.Group();
  lobbyGroup.position.set(0, 16.5, 42);

  // Open sunlit marble & gilded sky-terrace overlooking the central sanctuary!
  const terrace = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 5.8, 0.36, 40), M.travertine);
  terrace.position.set(-0.6, -0.18, -0.6);
  terrace.scale.set(1.12, 1, 0.72);
  terrace.receiveShadow = true; terrace.castShadow = true;
  lobbyGroup.add(terrace);

  const terracePlinth = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 2.4, 1.15, 28), M.marble);
  terracePlinth.position.set(-0.6, -0.92, -0.6);
  terracePlinth.scale.set(1.06, 1, 0.68);
  terracePlinth.castShadow = true;
  lobbyGroup.add(terracePlinth);

  const terraceTrim = new THREE.Mesh(
    new THREE.TorusGeometry(6.15, 0.08, 8, 48),
    M.gilded
  );
  terraceTrim.rotation.x = Math.PI / 2;
  terraceTrim.position.set(-0.6, -0.02, -0.6);
  terraceTrim.scale.set(1.12, 0.72, 1);
  lobbyGroup.add(terraceTrim);

  // Raised hero marble & gold dais overlooking the island!
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, 0.42, 32), M.marble);
  dais.position.y = 0.21; dais.receiveShadow = true; dais.castShadow = true;
  lobbyGroup.add(dais);

  const rank = getRankForElo(profile.elo);
  lobbyRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.25, 0.06, 10, 48),
    new THREE.MeshBasicMaterial({ color: rank.color || 0x4db2ff })
  );
  lobbyRing.rotation.x = Math.PI / 2;
  lobbyRing.position.y = 0.44;
  lobbyGroup.add(lobbyRing);

  lobbyHero = makeCharacter(
    resolveColor(profile.skin, SKIN_MAP, 0x2f7dff),
    resolveColor(profile.visor, VISOR_MAP, 0x38f2ff),
    resolveColor(rank.color, {}, 0x4db2ff),
    true
  );
  lobbyHero.root.position.set(0, 0.42, 0);
  lobbyHero.root.rotation.y = 0.12;
  lobbyHero.setWeapon?.(WEAPONS[1].id);
  lobbyGroup.add(lobbyHero.root);

  // 3 flanking party friend pedestals
  const slots = [[-3.1, -0.9, 0.32], [3.1, -0.9, -0.32], [-5.2, -2.0, 0.45]];
  for (let i = 0; i < slots.length; i++) {
    const [sx, sz, sry] = slots[i];
    const pd = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 0.32, 24), M.travertine);
    pd.position.set(sx, 0.16, sz); pd.receiveShadow = true;
    lobbyGroup.add(pd);
    const fr = makeCharacter(BOT_COLORS[(i + 1) % BOT_COLORS.length], 0x38f2ff, 0xf5b93b, false);
    fr.root.position.set(sx, 0.32, sz);
    fr.root.rotation.y = sry;
    fr.root.visible = false;
    lobbyGroup.add(fr.root);
    lobbyFriendModels.push(fr);
  }
  scene.add(lobbyGroup);
  syncLobbyPartyModels();
}

function syncLobbyPartyModels() {
  if (!lobbyHero) return;
  const rank = getRankForElo(profile.elo);
  lobbyHero.setColors?.({
    bodyColor: resolveColor(profile.skin, SKIN_MAP, 0x2f7dff),
    visorColor: resolveColor(profile.visor, VISOR_MAP, 0x38f2ff),
    rankColor: resolveColor(rank.color, {}, 0x4db2ff),
  });
  if (lobbyRing) lobbyRing.material.color.set(rank.color || 0x4db2ff);
  const pid = myNetId();
  const members = (roomState?.players || roomState?.members || []).filter(m => m.id !== pid);
  for (let i = 0; i < lobbyFriendModels.length; i++) {
    const model = lobbyFriendModels[i];
    const mem = members[i];
    model.root.visible = !!mem;
    if (mem) {
      const mRank = getRankForElo(mem.elo ?? 650);
      model.setColors?.({
        bodyColor: resolveColor(mem.skin, SKIN_MAP, BOT_COLORS[(i + 1) % BOT_COLORS.length]),
        visorColor: resolveColor(mem.visor, VISOR_MAP, 0x38f2ff),
        rankColor: resolveColor(mRank.color, {}, 0xf5b93b),
      });
    }
  }
}

function buildMap(def) {
  clearWorld();
  worldRoot = new THREE.Group();
  scene.add(worldRoot);
  if (!scene.children.includes(camera)) scene.add(camera);
  if (!scene.children.includes(tracerGroup)) scene.add(tracerGroup);
  if (!scene.children.includes(particleIM)) scene.add(particleIM);

  map = def;
  const pal = PALETTES[def.style];
  M = V.makeMaterials(THREE, pal);
  B = new V.GeoBucket(THREE);

  scene.background = new THREE.Color(def.sky);
  scene.fog = new THREE.FogExp2(def.fog, 0.0014);

  // Procedural HDR-feel PMREM envMap for crisp PBR reflections!
  if (typeof V.createEnvMap === 'function') {
    envRT = V.createEnvMap(THREE, renderer, pal);
    if (envRT) scene.environment = envRT.texture ? envRT.texture : envRT;
  }

  // Single-draw shader sky with animated layered procedural clouds (ZERO billboard overdraw!)
  if (typeof V.createSkyDome === 'function') {
    skyCtrl = V.createSkyDome(THREE, def);
    worldRoot.add(skyCtrl.mesh);
  } else {
    const fallbackSky = new THREE.Mesh(
      new THREE.SphereGeometry(760, 28, 16),
      new THREE.MeshBasicMaterial({ color: def.sky, side: THREE.BackSide, fog: false })
    );
    worldRoot.add(fallbackSky);
  }

  worldRoot.add(new THREE.HemisphereLight(0xd2e9ff, 0x8a764f, 0.96));
  sunLight = new THREE.DirectionalLight(def.sun, 3.25);
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -68; sunLight.shadow.camera.right = 68;
  sunLight.shadow.camera.top = 68; sunLight.shadow.camera.bottom = -68;
  sunLight.shadow.camera.near = 10; sunLight.shadow.camera.far = 290;
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.55;
  sunLight.shadow.mapSize.set(QUALITY.shadow, QUALITY.shadow);
  worldRoot.add(sunLight);
  worldRoot.add(sunLight.target);
  const fill = new THREE.DirectionalLight(0xa3cbf2, 0.58);
  fill.position.set(80, 55, 95);
  worldRoot.add(fill);

  const rng = mulberry(def.id.length * 7919 + def.bounds);
  buildTerrain(def, rng);

  // Processional travertine avenues
  for (const [, px, pz] of def.pois) {
    const len = Math.hypot(px, pz); if (len < 8) continue;
    const ry = Math.atan2(px, pz);
    B.add(V.bev(THREE, 3.6, 0.12, len, 0.05), M.limestone, px / 2, 0.06, pz / 2, 0, ry);
    const ex = Math.cos(ry) * 1.95, ez = -Math.sin(ry) * 1.95;
    B.add(V.bev(THREE, 0.22, 0.16, len, 0.05), M.bronze, px / 2 + ex, 0.08, pz / 2 + ez, 0, ry);
    B.add(V.bev(THREE, 0.22, 0.16, len, 0.05), M.bronze, px / 2 - ex, 0.08, pz / 2 - ez, 0, ry);
  }

  // Central Sanctuary Plaza + Astrolabe Altar
  B.add(new THREE.CylinderGeometry(11, 11.6, 0.24, 32), M.travertine, 0, 0.1, -6);
  B.add(new THREE.CylinderGeometry(8.6, 8.6, 0.3, 32), M.mosaic, 0, 0.14, -6);
  B.add(new THREE.TorusGeometry(8.6, 0.16, 8, 40), M.gilded, 0, 0.3, -6, Math.PI / 2);
  B.add(V.bev(THREE, 3.4, 1.7, 3.4, 0.12), M.marble, 0, 1.05, -13);
  B.add(V.bev(THREE, 3.9, 0.35, 3.9, 0.08), M.bronze, 0, 2.05, -13);
  for (const sx of [-1, 1]) B.add(V.columnGeo(THREE, 3.4, false, rng), M.marble, sx * 3.4, 0.2, -13);
  anim.core = addMesh(worldRoot, new THREE.IcosahedronGeometry(0.82, 2), M.sunCore, 0, 5.6, -13, false);
  for (let i = 0; i < 3; i++) {
    const ring = addMesh(worldRoot, new THREE.TorusGeometry(1.7 + i * 0.48, 0.07, 8, 40), M.gilded, 0, 5.6, -13, false);
    ring.rotation.set(i * 1.05, i * 0.7, 0);
    anim.rings.push(ring);
  }
  const altarLight = new THREE.PointLight(0xffb84d, 30, 26, 1.8);
  altarLight.position.set(0, 5.8, -13);
  worldRoot.add(altarLight);
  anim.lights.push(altarLight);
  brazier(-5.2, -9.5, true); brazier(5.2, -9.5, false);
  lantern(-9.5, -1, true); lantern(9.5, -1, false);
  addCollider(0, 1.1, -13, 3.8, 2.2, 3.8);

  // Reflective Pool / Lake / Oasis
  {
    const px = def.style === 'pine' ? -15 : 19, pz = def.style === 'pine' ? 5 : 18;
    const pw = def.style === 'pine' ? 24 : 15, pd = def.style === 'pine' ? 18 : 11;
    B.add(V.bev(THREE, pw + 1.6, 0.34, pd + 1.6, 0.1), M.mosaic, px, 0.05, pz);
    if (typeof V.createWaterMesh === 'function') {
      waterCtrl = V.createWaterMesh(THREE, Math.max(pw, pd) * 0.5, 0.30, def.style === 'pine' ? 0x167c8a : 0x148c9c, {
        width: pw, depth: pd, skyColor: def.sky,
      });
      waterCtrl.mesh.position.set(px, 0.30, pz);
      worldRoot.add(waterCtrl.mesh);
    }
    for (const [ox, oz, sx, sz] of [
      [0, -pd / 2 - 0.5, pw + 2, 0.7], [0, pd / 2 + 0.5, pw + 2, 0.7],
      [-pw / 2 - 0.5, 0, 0.7, pd + 2], [pw / 2 + 0.5, 0, 0.7, pd + 2],
    ]) {
      B.add(V.bev(THREE, sx, 0.65, sz, 0.12), M.marble, px + ox, 0.32, pz + oz);
      addCollider(px + ox, 0.35, pz + oz, sx, 0.7, sz);
    }
    brazier(px - pw / 2 - 2.4, pz, false);
    lantern(px + pw / 2 + 2.2, pz + 2, false);
  }

  // POIs
  def.pois.forEach(([, px, pz], i) => {
    const ry = Math.atan2(-px, -pz) + (rng() - 0.5) * 0.5;
    const snap = Math.round(ry / (Math.PI / 2)) * Math.PI / 2;
    if (i === 2) tower(rng, px, pz, def.style === 'harbor' ? 15 : 12, def.style === 'harbor');
    else if (i === 3 && def.style === 'pine') {
      house(rng, px + 16, pz - 8, 11, 9, 4.2, snap, 'pine');
    } else if (i === 0 || i === 4) {
      temple(rng, px, pz, 15 + rng() * 4, 12 + rng() * 3, 6.4 + rng() * 1.4, snap);
    } else if ((i === 1 && def.style === 'dunes') || i === 5) {
      ruins(rng, px, pz, snap);
    } else {
      house(rng, px, pz, 12 + rng() * 4, 10 + rng() * 3, 4.4 + rng() * 1.6, snap, def.style);
    }
    if (i !== 2 && rng() < 0.85) {
      house(rng, px + (rng() < 0.5 ? -17 : 17), pz + (rng() - 0.5) * 14, 8.5, 7.5, 3.8, snap + (rng() < 0.5 ? Math.PI / 2 : 0), def.style);
    }
    lantern(px - 10, pz + 10, false);
    lantern(px + 10, pz + 10, false);
    for (let k = 0; k < 4; k++) cover(rng, px + (rng() - 0.5) * 34, pz + (rng() - 0.5) * 34);
  });
  for (let i = 0; i < 32; i++) {
    const a = rng() * Math.PI * 2, r = 22 + rng() * (def.bounds - 30);
    cover(rng, Math.cos(a) * r, Math.sin(a) * r);
  }

  // Instanced Trees, Grass, Rocks, Wildflowers
  const kinds = def.style === 'pine' ? ['pine', 'pine', 'cypress', 'olive']
    : def.style === 'dunes' ? ['palm', 'olive', 'cypress', 'palm']
      : ['cypress', 'olive', 'cypress', 'pine'];
  const leafMat = { cypress: M.cypress, olive: M.olive, pine: M.pine, palm: M.olive };
  const per = Math.ceil(QUALITY.trees / kinds.length);
  kinds.forEach((kind, ki) => {
    const { trunk, leaves } = V.treeGeos(THREE, kind, 1000 + ki * 131 + def.bounds);
    const trunkIM = new THREE.InstancedMesh(trunk, M.trunk, per);
    const leafIM = new THREE.InstancedMesh(leaves, leafMat[kind], per);
    trunkIM.castShadow = leafIM.castShadow = true;
    trunkIM.receiveShadow = leafIM.receiveShadow = true;
    for (let i = 0; i < per; i++) {
      const a = rng() * Math.PI * 2, r = 26 + rng() * (def.bounds - 16);
      const x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.85 + rng() * 0.65;
      _obj.position.set(x, 0, z);
      _obj.rotation.set(0, rng() * Math.PI * 2, 0);
      _obj.scale.setScalar(s);
      _obj.updateMatrix();
      trunkIM.setMatrixAt(i, _obj.matrix);
      leafIM.setMatrixAt(i, _obj.matrix);
      addCollider(x, 1.6, z, 0.85, 3.2, 0.85);
    }
    worldRoot.add(trunkIM, leafIM);
  });

  const grassMat = new THREE.MeshStandardMaterial({ color: def.style === 'dunes' ? 0x9a9a58 : 0x6d8e4a, roughness: 1, flatShading: true });
  const grass = new THREE.InstancedMesh(V.grassGeo(THREE), grassMat, QUALITY.grass);
  for (let i = 0; i < QUALITY.grass; i++) {
    const a = rng() * Math.PI * 2, r = 5 + Math.sqrt(rng()) * (def.bounds - 3);
    _obj.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    _obj.rotation.set(0, rng() * 3, 0);
    _obj.scale.setScalar(0.55 + rng() * 0.85);
    _obj.updateMatrix();
    grass.setMatrixAt(i, _obj.matrix);
  }
  grass.receiveShadow = true;
  worldRoot.add(grass);

  const rockIM = new THREE.InstancedMesh(V.blobGeo(THREE, 1, 4242, 0.4, 1), M.rock, 84);
  rockIM.castShadow = rockIM.receiveShadow = true;
  for (let i = 0; i < 84; i++) {
    const a = rng() * Math.PI * 2, r = 14 + rng() * (def.bounds - 8);
    const s = 0.35 + rng() * 1.45;
    _obj.position.set(Math.cos(a) * r, s * 0.32, Math.sin(a) * r);
    _obj.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    _obj.scale.set(s, s * 0.68, s);
    _obj.updateMatrix();
    rockIM.setMatrixAt(i, _obj.matrix);
    if (s > 1.15) addCollider(_obj.position.x, s * 0.5, _obj.position.z, s * 1.5, s, s * 1.5);
  }
  worldRoot.add(rockIM);

  if (QUALITY.dust > 0) {
    const N = QUALITY.dust, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rng() - 0.5) * def.bounds * 1.6;
      pos[i * 3 + 1] = 0.4 + rng() * 10;
      pos[i * 3 + 2] = (rng() - 0.5) * def.bounds * 1.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    anim.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe8bb, size: 0.12, transparent: true, opacity: 0.45, depthWrite: false }));
    worldRoot.add(anim.dust);
  }

  B.build(worldRoot);
  B = null;

  // Loot crates (weapons + shield/medkit consumables!)
  let n = 0;
  for (const [, px, pz] of def.pois) {
    for (let i = 0; i < 4; i++) {
      const a = n * 2.39996, r = 5 + i * 3.2;
      const dist = Math.hypot(px, pz);
      const tier = dist < 35 ? 4 : dist < 70 ? 3 : dist < 100 ? 2 : 1;
      const weapon = [1, 2, 3, 4, 0][n % 5];
      const grp = new THREE.Group();
      grp.position.set(px + Math.cos(a) * r, 0, pz + Math.sin(a) * r);
      grp.add(V.lootCrate(THREE, M, TIER_COLORS[tier]));
      const gun = V.gunModel(THREE, M, WEAPONS[weapon].id, TIER_COLORS[tier]);
      gun.scale.setScalar(0.85);
      gun.position.y = 1.35;
      gun.rotation.y = 0.6;
      grp.add(gun);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.42, 4.8, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: TIER_COLORS[tier], transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.position.y = 2.4;
      grp.add(beam);
      worldRoot.add(grp);
      loot.push({ pos: grp.position.clone().setY(0.8), weapon, tier, mesh: grp, gun, taken: false });
      n++;
    }
  }

  // Iconic Hex-Grid Energy Storm Wall
  if (typeof V.createStormWall === 'function') {
    stormCtrl = V.createStormWall(THREE, def.bounds * 1.42, 54);
    worldRoot.add(stormCtrl.mesh);
  } else {
    const sm = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 46, 56, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x8b3dff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    sm.position.y = 23;
    worldRoot.add(sm);
    stormCtrl = { mesh: sm, setRadius: r => sm.scale.set(r, 1, r), update: () => {} };
  }
  zoneRadius = def.bounds * 1.42;
  stormCtrl.mesh.visible = false;

  buildLobbyPedestal();
  viewGunWeapon = -1;
  rebuildViewGun();
  shadowDirty = true;
  lastShadowX = 1e9;
  lastShadowZ = 1e9;
  renderer.shadowMap.needsUpdate = true;
}

// -----------------------------------------------------------------------------
// Bots (Ranked ELO-Scaled AI)
// -----------------------------------------------------------------------------
function spawnBot(i, totalBots, skillScale = 0.5) {
  const a = ((i + 1) / (totalBots + 1)) * Math.PI * 2;
  const dist = mode === 'duel' ? 28 : (map.bounds - 18);
  const bodyHex = BOT_COLORS[i % BOT_COLORS.length];
  const chr = makeCharacter(bodyHex, 0xff8844, TIER_COLORS[1 + (i % 4)], false);
  const wIdx = mode === 'duel' ? 1 : (1 + (i % 4));
  const gun = V.gunModel(THREE, M, WEAPONS[wIdx].id, bodyHex);
  gun.scale.setScalar(0.92);
  gun.position.set(0.16, 1.42, -0.42);
  gun.rotation.x = 0.06;
  chr.root.add(gun);
  chr.root.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
  worldRoot.add(chr.root);
  const baseSkill = Math.min(0.95, Math.max(0.28, skillScale + ((i % 5) - 2) * 0.06));
  return {
    id: `bot-${i}`,
    name: BOT_NAMES[i % BOT_NAMES.length],
    chr,
    group: chr.root,
    pos: chr.root.position,
    vel: new THREE.Vector3(),
    yaw: 0,
    health: 100,
    shield: mode === 'duel' ? 100 : 50,
    alive: true,
    phase: i * 1.37,
    skill: baseSkill,
    fireT: 0.9 + Math.random() * 1.4,
    strafeT: 0,
    strafe: 1,
    grounded: true,
    weaponIdx: wIdx,
  };
}

// -----------------------------------------------------------------------------
// World Ping Beacons
// -----------------------------------------------------------------------------
function spawnPingBeacon(x, y, z, label, owner = 'You', color = 0x38f2ff) {
  const grp = new THREE.Group();
  grp.position.set(x, y + 0.2, z);
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.45, 0),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
  );
  diamond.position.y = 1.6;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 22, 6, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false })
  );
  beam.position.y = 11;
  grp.add(diamond, beam);
  scene.add(grp);
  pings.push({ mesh: grp, diamond, label: label || 'Ping', owner, t: 8.0 });
  if (pings.length > 6) {
    const old = pings.shift();
    scene.remove(old.mesh);
    V.disposeObject?.(old.mesh);
  }
  audio.playPing?.();
}

function tryPing() {
  if (screen !== 'playing') return;
  _v0.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  const dist = raycastColliders(camera.position.x, camera.position.y, camera.position.z, _v0.x, _v0.y, _v0.z, 180);
  const px = camera.position.x + _v0.x * dist;
  const py = Math.max(0, camera.position.y + _v0.y * dist);
  const pz = camera.position.z + _v0.z * dist;
  spawnPingBeacon(px, py, pz, 'Enemy / Point', profile.name, 0x38f2ff);
  if (net.isConnected() && roomState) {
    net.sendPing({ x: px, y: py, z: pz, label: `${Math.round(dist)}m` });
  }
}

// -----------------------------------------------------------------------------
// Match Start / End / Rematch
// -----------------------------------------------------------------------------
function startMatch({ mapDef, matchMode = 'br', multiplayer = false, botCount = 11, spawnIdx = 0 } = {}) {
  const chosenMap = mapDef || map || MAPS[0];
  mode = matchMode;
  isMultiplayerMatch = multiplayer;
  buildMap(chosenMap);
  if (lobbyGroup) lobbyGroup.visible = false;
  if (stormCtrl) stormCtrl.mesh.visible = true;

  matchTime = 0;
  matchFinished = false;
  matchActive = true;
  killfeed = [];
  spectateId = null;
  emoteWheelOpen = false;
  ui.toggleEmoteWheel?.(false);

  const isDuel = mode === 'duel';
  const startShield = isDuel ? 100 : 50;
  const startWeapon = isDuel ? 1 : 0;
  Object.assign(player, {
    health: 100, shield: startShield, maxHp: 100, maxShield: 100,
    alive: true, grounded: false, crouch: false, sliding: false, slideT: 0,
    weapon: startWeapon,
    ammo: WEAPONS[startWeapon].mag,
    reserve: WEAPONS[startWeapon].mag * (isDuel ? 8 : 5),
    miniShields: isDuel ? 2 : 2,
    medkits: 1,
    healT: 0, healDur: 0, healKind: '',
    cooldown: 0, reloadT: 0, recoilPitch: 0,
    kills: 0, deaths: 0, dmgDealt: 0,
  });

  const spawnRadius = isDuel ? 28 : chosenMap.bounds - 24;
  const angle = spawnIdx * (Math.PI * 2 / Math.max(2, (roomState?.players?.length || roomState?.members?.length || 1) + botCount));
  player.pos.set(Math.cos(angle) * spawnRadius, 0, Math.sin(angle) * spawnRadius);
  player.yaw = Math.atan2(-player.pos.x, player.pos.z) + Math.PI;
  player.pitch = 0;
  player.vel.set(0, 0, 0);

  zoneRadius = isDuel ? 52 : chosenMap.bounds * 1.42;
  zoneTarget = isDuel ? 18 : 12;
  stormCtrl?.setRadius(zoneRadius);

  const botSkill = getBotSkillForElo(isDuel ? (profile.duelElo ?? profile.elo) : (profile.brElo ?? profile.elo));
  const actualBots = multiplayer ? Math.max(0, botCount) : (isDuel ? 1 : botCount);
  for (let i = 0; i < actualBots; i++) {
    bots.push(spawnBot(i, actualBots, botSkill));
  }

  screen = 'playing';
  viewGunWeapon = -1;
  rebuildViewGun();
  shadowDirty = true;
  lastShadowX = 1e9;
  lastShadowZ = 1e9;
  renderer.shadowMap.needsUpdate = true;
  ui.setMode('playing');
  ui.showBanner(isDuel ? '1V1 RANKED DUEL' : chosenMap.name.toUpperCase(), getRankForElo(profile.elo).id + ' LOBBY', '#ffd24d');
  audio.unlock();
  audio.playUiClick?.();
  if (matchMedia('(pointer:fine)').matches && !shotMap) {
    renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  }
}

function finishMatch(victory, placement, totalPlayers) {
  if (matchFinished) return;
  matchFinished = true;
  matchActive = false;
  document.exitPointerLock?.();

  const summary = {
    placement,
    totalPlayers,
    kills: player.kills,
    avgLobbyElo: profile.elo,
    mode,
    victory,
  };
  const eloResult = recordMatchResult(profile, summary);
  profile = eloResult.profile;
  saveProfile(profile);
  ui.updateProfile(profile);

  if (victory) audio.playVictory?.();
  if (eloResult.promoted) audio.playRankUp?.();

  screen = 'gameover';
  shadowDirty = true;
  ui.setMode('gameover');
  ui.showMatchSummary({
    victory,
    placement,
    total: totalPlayers,
    kills: player.kills,
    dmg: Math.round(player.dmgDealt),
    eloResult,
    canRematch: true,
  });
}

function returnToLobby() {
  matchActive = false;
  matchFinished = false;
  screen = 'lobby';
  document.exitPointerLock?.();
  audio.setStormHum?.(0);
  if (lobbyGroup) lobbyGroup.visible = true;
  if (stormCtrl) stormCtrl.mesh.visible = false;
  viewGun.visible = false;
  shadowDirty = true;
  renderer.shadowMap.needsUpdate = true;
  syncLobbyPartyModels();
  ui.setMode('lobby');
  ui.updateLobby({
    maps: MAPS,
    selectedMap: map.id,
    mode,
    room: roomState,
    connected: net.isConnected(),
    pingMs: net.getPingMs(),
    leaderboard: leaderboardData,
  });
}

// -----------------------------------------------------------------------------
// Combat, Damage Numbers, Loot, Consumables
// -----------------------------------------------------------------------------
function projectToScreen(wx, wy, wz) {
  _v3.set(wx, wy, wz).project(camera);
  if (_v3.z < -1 || _v3.z > 1) return null;
  return {
    screenX: (_v3.x * 0.5 + 0.5) * innerWidth,
    screenY: (-_v3.y * 0.5 + 0.5) * innerHeight,
  };
}

function applyDamage(target, dmg, attackerName, isPlayerTarget, isHeadshot = false, hitWorld = null) {
  const prevShield = target.shield;
  const absorbed = Math.min(target.shield, dmg);
  target.shield -= absorbed;
  target.health -= dmg - absorbed;
  const shieldBroken = prevShield > 0 && target.shield <= 0;

  if (isPlayerTarget) {
    dmgT = 0.38;
    ui.flashDamage?.();
    if (shieldBroken) audio.playHit?.(false, true, true);
  } else if (hitWorld) {
    const sp = projectToScreen(hitWorld.x, hitWorld.y, hitWorld.z);
    if (sp) {
      ui.showDamageNumber?.({
        screenX: sp.screenX,
        screenY: sp.screenY,
        amount: Math.round(dmg),
        shield: absorbed > 0,
        headshot: isHeadshot,
      });
    }
    spawnBurst(hitWorld.x, hitWorld.y, hitWorld.z, shieldBroken ? 18 : 7, absorbed > 0 ? 0x38d9ff : (isHeadshot ? 0xffd24d : 0xff6b55), shieldBroken ? 7.5 : 4.5);
  }

  if (target.health <= 0 && target.alive) {
    target.health = 0;
    target.alive = false;
    ui.pushKillfeed?.({ killer: attackerName, victim: isPlayerTarget ? profile.name : target.name, weapon: WEAPONS[player.weapon].name, headshot: isHeadshot });
    if (!isPlayerTarget && target.group) target.group.visible = false;
    if (!isPlayerTarget && attackerName === profile.name) audio.playElim?.();
  }
  return shieldBroken;
}

function shoot() {
  const w = WEAPONS[player.weapon];
  if (!matchActive || !player.alive || player.cooldown > 0 || player.reloadT > 0 || player.healT > 0) return;
  if (player.ammo <= 0) { reload(); return; }

  player.ammo--;
  player.cooldown = 1 / w.rate;
  audio.playShot?.(w.id);

  const eyeX = camera.position.x, eyeY = camera.position.y, eyeZ = camera.position.z;
  const gunWorld = _v4;
  viewGun.getWorldPosition(gunWorld);

  const activeRemotes = isMultiplayerMatch ? (net.sampleRemotePlayers(performance.now()) || []) : [];

  for (let p = 0; p < w.pellets; p++) {
    const spreadRad = THREE.MathUtils.degToRad(w.spread * (adsDown ? 0.32 : (player.sliding ? 0.85 : 1.0)));
    _v0.set((Math.random() * 2 - 1) * spreadRad, (Math.random() * 2 - 1) * spreadRad, -1)
      .normalize()
      .applyQuaternion(camera.quaternion);

    let bestT = raycastColliders(eyeX, eyeY, eyeZ, _v0.x, _v0.y, _v0.z, w.range);
    let bestBot = null;
    let bestRemote = null;
    let head = false;

    _ray.origin.set(eyeX, eyeY, eyeZ);
    _ray.direction.copy(_v0);

    // Check Bots
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b.alive) continue;
      _sphere.center.set(b.pos.x, b.pos.y + 1.62, b.pos.z);
      _sphere.radius = 0.28;
      if (_ray.intersectSphere(_sphere, _v1)) {
        const d = _v1.distanceTo(_ray.origin);
        if (d < bestT) { bestT = d; bestBot = b; bestRemote = null; head = true; }
        continue;
      }
      _box.min.set(b.pos.x - 0.38, b.pos.y, b.pos.z - 0.38);
      _box.max.set(b.pos.x + 0.38, b.pos.y + 1.5, b.pos.z + 0.38);
      if (_ray.intersectBox(_box, _v1)) {
        const d = _v1.distanceTo(_ray.origin);
        if (d < bestT) { bestT = d; bestBot = b; bestRemote = null; head = false; }
      }
    }

    // Check Multiplayer Remote Players
    const pid = myNetId();
    for (let i = 0; i < activeRemotes.length; i++) {
      const r = activeRemotes[i];
      if (!r.alive || r.id === pid) continue;
      if ((mode === 'duos' || mode === 'squads') && r.team && r.team === roomState?.myTeam) continue;
      const rx = r.position ? r.position[0] : r.x;
      const ry = r.position ? r.position[1] : r.y;
      const rz = r.position ? r.position[2] : r.z;
      _sphere.center.set(rx, ry + 1.62, rz);
      _sphere.radius = 0.28;
      if (_ray.intersectSphere(_sphere, _v1)) {
        const d = _v1.distanceTo(_ray.origin);
        if (d < bestT) { bestT = d; bestRemote = r; bestBot = null; head = true; }
        continue;
      }
      _box.min.set(rx - 0.38, ry, rz - 0.38);
      _box.max.set(rx + 0.38, ry + 1.5, rz + 0.38);
      if (_ray.intersectBox(_box, _v1)) {
        const d = _v1.distanceTo(_ray.origin);
        if (d < bestT) { bestT = d; bestRemote = r; bestBot = null; head = false; }
      }
    }

    const endX = eyeX + _v0.x * bestT;
    const endY = eyeY + _v0.y * bestT;
    const endZ = eyeZ + _v0.z * bestT;
    spawnTracer(
      gunWorld.x + _v0.x * 0.35, gunWorld.y + _v0.y * 0.35, gunWorld.z + _v0.z * 0.35,
      endX, endY, endZ, w.accent
    );

    const fall = bestT > 28 ? Math.max(0.45, 1 - (bestT - 28) / w.range) : 1;
    const dealt = w.dmg * fall * (head ? 1.8 : 1);

    if (bestBot) {
      const shieldBreak = applyDamage(bestBot, dealt, profile.name, false, head, { x: endX, y: endY, z: endZ });
      player.dmgDealt += dealt;
      hitT = 0.16; hitHead = head; hitShieldBreak = shieldBreak;
      ui.showHitmarker?.(head, shieldBreak);
      audio.playHit?.(head, shieldBreak, bestBot.shield > 0 || shieldBreak);
      if (!bestBot.alive) player.kills++;
    } else if (bestRemote) {
      player.dmgDealt += dealt;
      hitT = 0.16; hitHead = head;
      ui.showHitmarker?.(head, false);
      audio.playHit?.(head, false, true);
      const sp = projectToScreen(endX, endY, endZ);
      if (sp) ui.showDamageNumber?.({ screenX: sp.screenX, screenY: sp.screenY, amount: Math.round(dealt), shield: true, headshot: head });
      spawnBurst(endX, endY, endZ, 8, head ? 0xffd24d : 0x38d9ff, 5.2);
      if (isMultiplayerMatch) {
        net.sendShoot({
          origin: [eyeX, eyeY, eyeZ],
          dir: [_v0.x, _v0.y, _v0.z],
          weaponId: w.id,
          hitPlayerId: bestRemote.id,
          headshot: head,
          dmg: Math.round(dealt),
        });
      }
    } else {
      spawnBurst(endX, endY, endZ, 4, 0xd8cdb8, 3.2, 0.25, 0.7);
      if (isMultiplayerMatch && p === 0) {
        net.sendShoot({ origin: [eyeX, eyeY, eyeZ], dir: [_v0.x, _v0.y, _v0.z], weaponId: w.id, hitPlayerId: null, headshot: false, dmg: 0 });
      }
    }
  }

  player.recoilPitch = Math.min(0.14, player.recoilPitch + w.recoil * (adsDown ? 0.65 : 1.0));
  viewGun.position.z += 0.075;
  if (muzzleFlash) { muzzleFlash.material.opacity = 0.95; muzzleFlash.material.rotation = Math.random() * 6.28; }
  if (muzzleLight) muzzleLight.intensity = 12;
}

function reload() {
  const w = WEAPONS[player.weapon];
  if (!matchActive || player.reloadT > 0 || player.healT > 0 || player.reserve <= 0 || player.ammo >= w.mag) return;
  player.reloadT = w.reload;
  audio.playReload?.();
}

function tryHeal(kind) {
  if (!matchActive || !player.alive || player.healT > 0) return;
  if (kind === 'miniShield' && player.miniShields > 0 && player.shield < 50) {
    player.healKind = 'miniShield'; player.healDur = 1.6; player.healT = 1.6; player.reloadT = 0;
  } else if (kind === 'medkit' && player.medkits > 0 && player.health < 100) {
    player.healKind = 'medkit'; player.healDur = 3.2; player.healT = 3.2; player.reloadT = 0;
  }
}

function tryLoot() {
  if (!matchActive || !player.alive) return;
  for (const l of loot) {
    if (l.taken) continue;
    const dx = player.pos.x - l.pos.x, dz = player.pos.z - l.pos.z;
    if (dx * dx + dz * dz > 6.25) continue;
    l.taken = true;
    l.mesh.visible = false;
    player.weapon = l.weapon;
    player.ammo = WEAPONS[l.weapon].mag;
    player.reserve += WEAPONS[l.weapon].mag * 3;
    player.shield = Math.min(100, player.shield + 15 * l.tier);
    if (l.tier >= 3) player.medkits = Math.min(3, player.medkits + 1);
    else player.miniShields = Math.min(6, player.miniShields + 1);
    audio.playLoot?.(l.tier);
    ui.pushKillfeed?.({ killer: 'LOOT', victim: `${WEAPONS[l.weapon].name} (Tier ${l.tier})`, loot: true });
    break;
  }
}

// -----------------------------------------------------------------------------
// Networking Callbacks
// -----------------------------------------------------------------------------
const net = new NetClient();
let netStatus = 'offline';
let silentAutoConnect = false;

net.onStatus = status => {
  netStatus = status;
  const connected = typeof status === 'string' ? status === 'connected' : !!status?.connected;
  if (connected) silentAutoConnect = false;
  ui.updateLobby?.({ maps: MAPS, selectedMap: map.id, mode, room: roomState, connected, pingMs: net.getPingMs(), leaderboard: leaderboardData });
};
net.onRoomUpdate = room => {
  roomState = decorateRoom(room);
  if (roomState?.mapId && roomState.mapId !== map.id && screen === 'lobby') {
    const found = MAPS.find(m => m.id === roomState.mapId);
    if (found) buildMap(found);
  }
  if (roomState?.mode) mode = roomState.mode;
  syncLobbyPartyModels();
  ui.updateLobby?.({ maps: MAPS, selectedMap: map.id, mode, room: roomState, connected: net.isConnected(), pingMs: net.getPingMs(), leaderboard: leaderboardData });
};
net.onMatchStart = msg => {
  const def = MAPS.find(m => m.id === msg.mapId) || map;
  const matchMode = msg.mode || mode;
  const humans = (msg.players || roomState?.players || []).filter(p => !p.isBot).length || 1;
  const fillBots = msg.fillBots !== false;
  const fallbackBots = fillBots
    ? (matchMode === 'duel' ? (humans < 2 ? 1 : 0) : Math.max(0, 12 - humans))
    : 0;
  const botCount = Number.isFinite(msg.botCount) && msg.botCount > 0 ? msg.botCount : fallbackBots;
  startMatch({
    mapDef: def,
    matchMode,
    multiplayer: true,
    botCount,
    spawnIdx: msg.spawnIdx ?? 0,
  });
};
net.onHit = msg => {
  if (!matchActive) return;
  const pid = myNetId();
  if ((msg.victimId ?? msg.targetId) === pid) {
    applyDamage(player, msg.dmg || 15, msg.attackerName || 'Enemy', true, !!msg.headshot);
  }
};
net.onKill = msg => {
  const pid = myNetId();
  const kId = msg.killerId ?? msg.attackerId;
  const kName = msg.killerName ?? msg.attackerName ?? 'Player';
  ui.pushKillfeed?.({ killer: kName, victim: msg.victimName, weapon: msg.weaponId, headshot: !!msg.headshot });
  if (kId === pid) { player.kills++; audio.playElim?.(); }
  if (msg.victimId === pid) { player.deaths++; player.alive = false; }
};
net.onPing = msg => {
  if (msg.playerId !== myNetId()) {
    spawnPingBeacon(msg.x, msg.y, msg.z, msg.label || 'Ping', msg.playerName || msg.name || 'Friend', 0xffc726);
  }
};
net.onChat = msg => ui.pushChat?.({ ...msg, name: msg.playerName || msg.name || 'Player' });
net.onMatchEnd = msg => {
  if (!matchActive) return;
  const pid = myNetId();
  const victory = msg.winnerId === pid || player.alive;
  const myRes = (msg.results || []).find(r => r.playerId === pid);
  finishMatch(victory, myRes?.placement || msg.placement || (victory ? 1 : 2), myRes?.totalPlayers || msg.totalPlayers || 2);
};
net.onLeaderboard = list => {
  leaderboardData = Array.isArray(list) ? list : [];
  ui.updateLobby?.({ maps: MAPS, selectedMap: map.id, mode, room: roomState, connected: net.isConnected(), pingMs: net.getPingMs(), leaderboard: leaderboardData });
};
net.onError = err => {
  const msg = String(err?.message || err);
  if (silentAutoConnect && !net.isConnected() && /offline|connect|socket|closed|timeout|unreachable/i.test(msg)) {
    return;
  }
  ui.showBanner?.('NOTICE', msg, '#ff7766');
};

function tryAutoConnect() {
  const defaultWs = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  const url = customServer || profile.serverUrl || (location.protocol.startsWith('http') ? defaultWs : 'ws://localhost:8080/ws');
  silentAutoConnect = !inviteRoom;
  net.connect(url);
  if (inviteRoom) {
    const attemptJoin = () => {
      if (net.isConnected()) net.joinRoom(inviteRoom.toUpperCase(), profile);
    };
    setTimeout(attemptJoin, 650);
  }
}

// -----------------------------------------------------------------------------
// UI Wiring
// -----------------------------------------------------------------------------
const ui = new GameUI();
  const handleSaveProfile = patch => {
    profile = { ...profile, ...patch };
    saveProfile(profile);
    if (patch.volume !== undefined) audio.setVolume(profile.volume);
    if (patch.fov !== undefined) { camera.fov = profile.fov; camera.updateProjectionMatrix(); }
    if (patch.quality && QUALITY_PRESETS[patch.quality]) {
      qLevel = patch.quality;
      QUALITY = QUALITY_PRESETS[qLevel];
      setupPostProcessing();
      updateRendererSize();
    }
    syncLobbyPartyModels();
    ui.updateProfile(profile);
  };
  const handleSetQuality = q => {
    if (!QUALITY_PRESETS[q]) return;
    qLevel = q;
    QUALITY = QUALITY_PRESETS[q];
    profile.quality = q;
    saveProfile(profile);
    setupPostProcessing();
    updateRendererSize();
    buildMap(map);
  };
  const handleChat = payload => {
    const text = typeof payload === 'string' ? payload : (payload?.text || '');
    const emote = typeof payload === 'object' ? (payload?.emote || null) : null;
    if (emote) { emoteWheelOpen = false; ui.toggleEmoteWheel?.(false); }
    if (!text && !emote) return;
    if (net.isConnected()) net.sendChat({ text: text || emote, emote });
    else ui.pushChat?.({ name: profile.name, text: text || `[${emote}]`, emote });
  };
  const handleRematch = () => {
    if (isMultiplayerMatch && net.isConnected()) net.requestRematch();
    else startMatch({ mapDef: map, matchMode: mode, multiplayer: false, botCount: mode === 'duel' ? 1 : 11 });
  };

  ui.init({
    onPlay: () => {
      audio.unlock();
      audio.playUiClick?.();
      if (roomState && net.isConnected()) {
        if (roomState.isHost) net.startMatch();
        else net.setReady(!roomState.myReady);
      } else {
        startMatch({ mapDef: map, matchMode: mode, multiplayer: false, botCount: mode === 'duel' ? 1 : 11 });
      }
    },
    onSelectMap: mapId => {
      const found = MAPS.find(m => m.id === mapId);
      if (!found) return;
      if (net.isConnected() && roomState?.isHost) net.setRoomConfig({ mapId, mode, fillBots: true });
      buildMap(found);
      ui.updateLobby?.({ maps: MAPS, selectedMap: map.id, mode, room: roomState, connected: net.isConnected(), pingMs: net.getPingMs(), leaderboard: leaderboardData });
    },
    onSelectMode: m => {
      mode = m;
      if (net.isConnected() && roomState?.isHost) net.setRoomConfig({ mapId: map.id, mode, fillBots: true });
      ui.updateLobby?.({ maps: MAPS, selectedMap: map.id, mode, room: roomState, connected: net.isConnected(), pingMs: net.getPingMs(), leaderboard: leaderboardData });
    },
    onSaveProfile: handleSaveProfile,
    onUpdateProfile: handleSaveProfile,
    onSetQuality: handleSetQuality,
    onQualityChange: handleSetQuality,
    onCreateRoom: opts => {
      audio.unlock();
      silentAutoConnect = false;
      if (!net.isConnected()) {
        ui.showBanner?.('OFFLINE', 'Connect to a server to create a party room.', '#ff7766');
        return;
      }
      net.createRoom({ mapId: opts?.mapId || map.id, mode: opts?.mode || mode, fillBots: opts?.fillBots ?? true, profile });
    },
    onJoinRoom: code => {
      audio.unlock();
      silentAutoConnect = false;
      if (!net.isConnected()) {
        ui.showBanner?.('OFFLINE', 'Connect to a server to join a party room.', '#ff7766');
        return;
      }
      net.joinRoom(String(code || '').trim().toUpperCase(), profile);
    },
    onLeaveRoom: () => net.leaveRoom(),
    onToggleReady: ready => net.setReady(ready),
    onSetReady: ready => net.setReady(ready),
    onStartMatch: () => net.startMatch(),
    onStartRoomMatch: () => net.startMatch(),
    onRoomConfig: cfg => net.setRoomConfig(cfg),
    onRematch: handleRematch,
    onRequestRematch: handleRematch,
    onRequestLeaderboard: () => net.requestLeaderboard(),
    onConnectServer: url => {
      silentAutoConnect = false;
      profile.serverUrl = url;
      saveProfile(profile);
      net.connect(url);
    },
    onSendChat: handleChat,
    onEmote: (emote, text) => handleChat({ text: text || emote, emote }),
    onReturnLobby: returnToLobby,
    onUseConsumable: kind => tryHeal(kind === 'shield' ? 'miniShield' : 'medkit'),
    onCopyInvite: url => {
      navigator.clipboard?.writeText(url).catch(() => {});
      ui.showBanner?.('INVITE COPIED', url, '#38f2ff');
    },
    onSelectWeapon: idx => {
      if (screen === 'playing' && idx >= 0 && idx < WEAPONS.length && idx !== player.weapon) {
        player.weapon = idx;
        player.reloadT = 0;
        player.healT = 0;
        player.ammo = Math.min(WEAPONS[idx].mag, player.ammo || WEAPONS[idx].mag);
      }
    },
  });

audio.setVolume(profile.volume ?? 0.65);
ui.updateProfile(profile);
buildMap(MAPS.find(m => m.id === (shotMap || playMap)) || MAPS[0]);
ui.updateLobby({ maps: MAPS, selectedMap: map.id, mode, room: null, connected: false, pingMs: 0, leaderboard: [] });

if (shotMap) {
  screen = 'shot';
  if (lobbyGroup) lobbyGroup.visible = false;
  ui.setMode?.('shot');
  document.body.classList.add('shot-mode');
  for (const el of document.querySelectorAll('#lobbyUI, #hud, #gameoverUI, #touch, .hud, .overlay')) {
    el.style.display = 'none';
  }
  shadowDirty = true;
  renderer.shadowMap.needsUpdate = true;
  for (let i = 0; i < 3; i++) {
    const b = spawnBot(i, 3, 0.5);
    b.group.position.set(6 - i * 5.5, 0.2, 6 + (i % 2) * 4);
    b.group.rotation.y = 2.5 - i * 0.35;
    b.chr.setPose(3.5, false, false, 1.1 + i * 0.7);
    bots.push(b);
  }
} else if (playMap) {
  const def = MAPS.find(m => m.id === playMap) || MAPS[0];
  startMatch({ mapDef: def, matchMode: mode, multiplayer: false, botCount: 11 });
} else {
  ui.setMode('lobby');
  tryAutoConnect();
}

// -----------------------------------------------------------------------------
// Input Listeners
// -----------------------------------------------------------------------------
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (screen !== 'playing') return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

  if (e.code.startsWith('Digit')) {
    const i = Number(e.code.slice(5)) - 1;
    if (i >= 0 && i < WEAPONS.length && i !== player.weapon) {
      player.weapon = i;
      player.ammo = Math.min(WEAPONS[i].mag, player.reserve > 0 ? WEAPONS[i].mag : player.ammo);
      player.reloadT = 0;
      player.healT = 0;
    }
  }
  if (e.code === 'KeyR') reload();
  if (e.code === 'KeyE') tryLoot();
  if (e.code === 'KeyQ') tryHeal('miniShield');
  if (e.code === 'KeyF') tryHeal('medkit');
  if (e.code === 'KeyZ') tryPing();
  if (e.code === 'KeyB') {
    emoteWheelOpen = !emoteWheelOpen;
    ui.toggleEmoteWheel?.(emoteWheelOpen);
    if (emoteWheelOpen) document.exitPointerLock?.();
  }
  if (e.code === 'KeyM' || e.code === 'Escape') {
    if (emoteWheelOpen) { emoteWheelOpen = false; ui.toggleEmoteWheel?.(false); }
    else if (e.code === 'KeyM') returnToLobby();
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });

renderer.domElement.addEventListener('mousedown', e => {
  audio.unlock();
  if (screen !== 'playing' || emoteWheelOpen) return;
  if (document.pointerLockElement !== renderer.domElement && matchMedia('(pointer:fine)').matches) {
    renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  }
  if (e.button === 0) { mouseDown = true; fireEdge = true; }
  if (e.button === 1) { e.preventDefault(); tryPing(); }
  if (e.button === 2) adsDown = true;
});
addEventListener('mouseup', e => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) adsDown = false;
});
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (screen === 'lobby') {
    lobbyMouseX = (e.clientX / Math.max(1, innerWidth) - 0.5) * 2;
    lobbyMouseY = (e.clientY / Math.max(1, innerHeight) - 0.5) * 2;
    return;
  }
  if (document.pointerLockElement !== renderer.domElement || screen !== 'playing') return;
  const sens = (profile.sensitivity || 1.0) * (adsDown ? (profile.adsSens || 0.65) : 1.0) * 0.0022;
  player.yaw -= e.movementX * sens;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * sens, -1.48, 1.48);
});

function pollGamepad(dt) {
  const pad = navigator.getGamepads?.().find(g => g && g.connected);
  if (!pad) return null;
  const dz = (x, y) => Math.hypot(x, y) < 0.14 ? [0, 0] : [x, y];
  const [mx, my] = dz(pad.axes[0], pad.axes[1]);
  const [lx, ly] = dz(pad.axes[2], pad.axes[3]);
  const sens = profile.sensitivity || 1.0;
  player.yaw -= lx * 2.5 * sens * dt;
  player.pitch = THREE.MathUtils.clamp(player.pitch - ly * 2.5 * sens * dt, -1.48, 1.48);
  return {
    moveX: mx, moveY: -my,
    jump: pad.buttons[0]?.pressed,
    crouch: pad.buttons[1]?.pressed,
    fire: (pad.buttons[7]?.value ?? 0) > 0.35,
    ads: (pad.buttons[6]?.value ?? 0) > 0.35,
    sprint: pad.buttons[10]?.pressed && -my > 0.7,
  };
}

// Mobile Touch Controls (#stick + [data-btn] + right-side drag look)
{
  const el = document.getElementById('touch');
  if (el) {
    const active = new Map();
    el.addEventListener('touchstart', e => {
      audio.unlock();
      for (const tc of e.changedTouches) {
        active.set(tc.identifier, { x: tc.clientX, y: tc.clientY, sx: tc.clientX, sy: tc.clientY });
      }
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', e => {
      for (const tc of e.changedTouches) {
        const a = active.get(tc.identifier); if (!a) continue;
        const dx = tc.clientX - a.x, dy = tc.clientY - a.y;
        if (a.sx < innerWidth * 0.42) {
          touch.moveX = THREE.MathUtils.clamp((tc.clientX - a.sx) / 55, -1, 1);
          touch.moveY = THREE.MathUtils.clamp(-(tc.clientY - a.sy) / 55, -1, 1);
        } else {
          const sens = (profile.sensitivity || 1) * 0.0045;
          player.yaw -= dx * sens;
          player.pitch = THREE.MathUtils.clamp(player.pitch - dy * sens, -1.48, 1.48);
        }
        a.x = tc.clientX; a.y = tc.clientY;
      }
      e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const tc of e.changedTouches) active.delete(tc.identifier);
      if (active.size === 0) { touch.moveX = 0; touch.moveY = 0; }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    for (const btn of document.querySelectorAll('[data-btn]')) {
      const name = btn.dataset.btn;
      btn.style.pointerEvents = 'auto';
      btn.addEventListener('touchstart', e => {
        touch[name] = true;
        if (name === 'fire') fireEdge = true;
        if (name === 'reload') reload();
        e.stopPropagation();
      }, { passive: true });
      btn.addEventListener('touchend', () => { touch[name] = false; });
    }
  }
}

// -----------------------------------------------------------------------------
// Remote Players Sync (Interpolated 100ms)
// -----------------------------------------------------------------------------
function syncRemotePlayers(nowMs, t) {
  if (!isMultiplayerMatch) return [];
  const list = net.sampleRemotePlayers(nowMs) || [];
  const pid = myNetId();
  const seen = new Set();
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (r.id === pid) continue;
    seen.add(r.id);
    const rx = r.position ? r.position[0] : (r.x || 0);
    const ry = r.position ? r.position[1] : (r.y || 0);
    const rz = r.position ? r.position[2] : (r.z || 0);
    let entry = remotes.get(r.id);
    if (!entry) {
      const mRank = getRankForElo(r.elo ?? 650);
      const chr = makeCharacter(resolveColor(r.skin, SKIN_MAP, BOT_COLORS[i % BOT_COLORS.length]), resolveColor(r.visor, VISOR_MAP, 0x38f2ff), resolveColor(mRank.color, {}, 0x4db2ff), false);
      worldRoot.add(chr.root);
      entry = { chr, root: chr.root, lastX: rx, lastZ: rz };
      remotes.set(r.id, entry);
    }
    entry.root.visible = r.alive !== false;
    entry.root.position.set(rx, ry, rz);
    entry.root.rotation.y = r.yaw || 0;
    const spd = Math.hypot(rx - entry.lastX, rz - entry.lastZ) * 20;
    entry.lastX = rx;
    entry.lastZ = rz;
    entry.chr.setPose(spd, !!r.crouch, !!r.aim, t);
  }
  for (const [id, entry] of remotes) {
    if (!seen.has(id)) {
      worldRoot?.remove(entry.root);
      V.disposeObject?.(entry.root);
      remotes.delete(id);
    }
  }
  return list;
}

// -----------------------------------------------------------------------------
// Main Loop (Adaptive DPR, Zero-GC)
// -----------------------------------------------------------------------------
const clock = new THREE.Clock();
let framesRendered = 0;
let fpsAccum = 0, fpsCount = 0, fpsDisplay = 60, smoothMs = 12;

function animate() {
  requestAnimationFrame(animate);
  const frameNow = performance.now();
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  if (++framesRendered === 12) window.__ready = true;

  // Smoothed FPS + gentle adaptive DPR
  const instMs = Math.max(1, dt * 1000);
  smoothMs += (instMs - smoothMs) * 0.05;
  fpsAccum += dt; fpsCount++;
  if (fpsAccum >= 0.35) {
    fpsDisplay = Math.round(fpsCount / fpsAccum);
    fpsAccum = 0; fpsCount = 0;
    if (screen === 'playing') {
      if (smoothMs > 22 && adaptiveDprScale > 0.78) {
        adaptiveDprScale = Math.max(0.75, adaptiveDprScale - 0.08);
        updateRendererSize();
      } else if (smoothMs < 13 && adaptiveDprScale < 1.0) {
        adaptiveDprScale = Math.min(1.0, adaptiveDprScale + 0.05);
        updateRendererSize();
      }
    }
  }

  // World ambient animations
  skyCtrl?.update(t);
  waterCtrl?.update(t);
  stormCtrl?.update(t);
  for (let i = 0; i < loot.length; i++) {
    const l = loot[i];
    if (!l.taken) { l.gun.rotation.y = t * 1.5; l.gun.position.y = 1.35 + Math.sin(t * 2.4 + l.pos.x) * 0.12; }
  }
  for (let i = 0; i < anim.flames.length; i++) {
    const f = anim.flames[i];
    const k = 1 + Math.sin(t * 9 + i * 2.7) * 0.06;
    f.scale.set(k, 1 + Math.sin(t * 11 + i) * 0.09, k);
  }
  for (let i = 0; i < anim.lights.length; i++) {
    anim.lights[i].intensity = (i === 0 ? 30 : 18) * (1 + Math.sin(t * 8.3 + i * 3.1) * 0.12);
  }
  for (let i = 0; i < anim.rings.length; i++) {
    anim.rings[i].rotation.x += dt * (0.35 + i * 0.18);
    anim.rings[i].rotation.y += dt * (0.5 - i * 0.12);
  }
  if (anim.core) anim.core.position.y = 5.4 + Math.sin(t * 1.4) * 0.18;
  if (anim.dust) { anim.dust.rotation.y = t * 0.006; anim.dust.position.y = Math.sin(t * 0.35) * 0.3; }
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i];
    p.t -= dt;
    p.diamond.rotation.y = t * 3.2;
    p.diamond.position.y = 1.6 + Math.sin(t * 4) * 0.2;
    if (p.t <= 0) { scene.remove(p.mesh); V.disposeObject?.(p.mesh); pings.splice(i, 1); }
  }
  updatePools(dt);
  if (muzzleFlash) muzzleFlash.material.opacity = Math.max(0, muzzleFlash.material.opacity - dt * 16);
  if (muzzleLight) muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 180);
  hitT = Math.max(0, hitT - dt);
  dmgT = Math.max(0, dmgT - dt);

  // Lobby / Screenshot / Gameover camera
  if (screen !== 'playing') {
    viewGun.visible = false;
    if (screen === 'shot') {
      camera.position.set(31, 10.5, 30);
      camera.lookAt(-3, 3.8, -13);
      if (sunLight && shadowDirty) {
        sunLight.position.set(-82, 95, -52);
        sunLight.target.position.set(0, 0, 0);
        sunLight.target.updateMatrixWorld();
        shadowDirty = false;
        renderer.shadowMap.needsUpdate = true;
      }
    } else if (lobbyGroup) {
      lobbyGroup.visible = true;
      lobbyHero?.setPose(0, false, false, t);
      lobbyRing && (lobbyRing.rotation.z = t * 0.6);
      for (const fr of lobbyFriendModels) if (fr.root.visible) fr.setPose(0, false, false, t + 1.2);
      const px = lobbyMouseX * 0.65, py = lobbyMouseY * 0.25;
      camera.position.set(0.4 + px, 18.8 - py, 48.0);
      camera.lookAt(-0.15, 17.8, 42.0);
      if (sunLight && shadowDirty) {
        sunLight.position.set(-68, 95, 78);
        sunLight.target.position.set(0, 14, 28);
        sunLight.target.updateMatrixWorld();
        shadowDirty = false;
        renderer.shadowMap.needsUpdate = true;
      }
    }
    if (gradePass) {
      gradePass.uniforms.uTime.value = t;
      gradePass.uniforms.uStormAmt.value = 0;
      gradePass.uniforms.uHurtAmt.value = 0;
    }
    (composer || renderer).render(scene, camera);
    exposeDebugSnapshot();
    return;
  }

  // Active Match
  rebuildViewGun();
  viewGun.visible = player.alive;
  matchTime += dt;
  const isDuel = mode === 'duel';
  const holdDur = isDuel ? 10 : 18;
  const shrinkDur = isDuel ? 45 : 90;
  const shrinkFrac = THREE.MathUtils.clamp((matchTime - holdDur) / shrinkDur, 0, 1);
  const startR = isDuel ? 52 : map.bounds * 1.42;
  zoneRadius = startR + (zoneTarget - startR) * shrinkFrac;
  stormCtrl?.setRadius(zoneRadius);

  // Movement & Crouch-Slide
  const pad = pollGamepad(dt);
  let mf = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + touch.moveY + (pad?.moveY ?? 0);
  let mr = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.moveX + (pad?.moveX ?? 0);
  mf = THREE.MathUtils.clamp(mf, -1, 1);
  mr = THREE.MathUtils.clamp(mr, -1, 1);

  const wantCrouch = !!(keys.ControlLeft || keys.KeyC || touch.crouch || pad?.crouch);
  const sprint = !!(keys.ShiftLeft || pad?.sprint) && mf > 0.3 && !wantCrouch && player.healT <= 0;
  const ads = (adsDown || touch.ads || pad?.ads) && player.healT <= 0;

  // Trigger slide when pressing crouch while sprinting!
  if (wantCrouch && !player.crouch && sprint && player.grounded && player.alive && player.slideT <= 0) {
    player.sliding = true;
    player.slideT = 0.52;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    player.slideDirX = fx; player.slideDirZ = fz;
    spawnBurst(player.pos.x, 0.12, player.pos.z, 6, 0xd8cdb8, 3.0, 0.35, 0.9);
  }
  if (player.slideT > 0) {
    player.slideT -= dt;
    if (player.slideT <= 0 || !wantCrouch) player.sliding = false;
  }
  player.crouch = wantCrouch && player.grounded;

  const baseSpeed = player.sliding ? 11.4 : player.healT > 0 ? 2.5 : player.crouch ? 2.8 : ads ? 3.4 : sprint ? 8.8 : 6.0;
  const fwdX = -Math.sin(player.yaw), fwdZ = -Math.cos(player.yaw);
  const rightX = Math.cos(player.yaw), rightZ = -Math.sin(player.yaw);
  let wx = fwdX * mf + rightX * mr, wz = fwdZ * mf + rightZ * mr;
  const wLen = Math.hypot(wx, wz);
  if (wLen > 1) { wx /= wLen; wz /= wLen; }
  if (player.sliding) { wx = player.slideDirX; wz = player.slideDirZ; }
  wx *= player.alive ? baseSpeed : 0;
  wz *= player.alive ? baseSpeed : 0;

  const blend = player.grounded ? Math.min(1, dt * (player.sliding ? 5 : 13)) : Math.min(1, dt * 2.5);
  player.vel.x += (wx - player.vel.x) * blend;
  player.vel.z += (wz - player.vel.z) * blend;

  if ((keys.Space || touch.jump || pad?.jump) && player.grounded && player.alive) {
    player.vel.y = 8.4;
    player.grounded = false;
    player.sliding = false;
    player.slideT = 0;
    audio.playJump?.();
  }
  player.vel.y -= 22 * dt;
  moveActor(player, dt, player.crouch || player.sliding ? 1.15 : 1.8);

  const horizSpd = Math.hypot(player.vel.x, player.vel.z);
  if (player.alive && player.grounded && horizSpd > 2.2 && !player.sliding) {
    footstepTimer -= dt * (sprint ? 1.55 : 1.0);
    if (footstepTimer <= 0) {
      footstepTimer = 0.36;
      audio.playFootstep?.(sprint);
    }
  }

  // Storm damage
  const outsideStorm = player.alive && Math.hypot(player.pos.x, player.pos.z) > zoneRadius;
  audio.setStormHum?.(outsideStorm ? 0.85 : 0);
  if (outsideStorm) applyDamage(player, (isDuel ? 8 : 5) * dt, 'Storm', true);

  // Weapons & Consumables
  player.cooldown = Math.max(0, player.cooldown - dt);
  player.recoilPitch = Math.max(0, player.recoilPitch - dt * 0.28);
  if (player.reloadT > 0) {
    player.reloadT -= dt;
    if (player.reloadT <= 0) {
      const take = Math.min(WEAPONS[player.weapon].mag - player.ammo, player.reserve);
      player.ammo += take; player.reserve -= take;
    }
  }
  if (player.healT > 0) {
    player.healT -= dt;
    if (player.healT <= 0) {
      if (player.healKind === 'miniShield' && player.miniShields > 0) {
        player.miniShields--;
        player.shield = Math.min(50, player.shield + 25);
      } else if (player.healKind === 'medkit' && player.medkits > 0) {
        player.medkits--;
        player.health = Math.min(100, player.health + 75);
      }
      player.healKind = '';
      audio.playHeal?.();
    }
  }
  const firing = (mouseDown || touch.fire || pad?.fire) && !emoteWheelOpen;
  if (firing && (WEAPONS[player.weapon].auto || fireEdge)) shoot();
  fireEdge = false;

  // Send 20 Hz input snapshots over WebSocket
  if (isMultiplayerMatch && net.isConnected()) {
    inputSendTimer -= dt;
    if (inputSendTimer <= 0) {
      inputSendTimer = 0.05;
      net.sendInput({
        pos: [player.pos.x, player.pos.y, player.pos.z],
        yaw: player.yaw, pitch: player.pitch,
        crouch: player.crouch || player.sliding, sprint, aim: ads,
        weapon: player.weapon,
        hp: Math.round(player.health), shield: Math.round(player.shield),
        alive: player.alive,
      });
    }
  }
  const remoteList = syncRemotePlayers(frameNow, t);

  // Bots AI
  for (let i = 0; i < bots.length; i++) {
    const b = bots[i];
    if (!b.alive) continue;
    const eyeY = b.pos.y + 1.62;
    const distP = Math.hypot(player.pos.x - b.pos.x, player.pos.z - b.pos.z);
    const sees = player.alive && distP < 86 && !losBlocked(b.pos.x, eyeY, b.pos.z, player.pos.x, player.pos.y + 1.55, player.pos.z);
    let gx = 0, gz = 0;
    if (!sees && Math.hypot(b.pos.x, b.pos.z) < zoneRadius * 0.9) {
      let best = 1e9;
      for (let li = 0; li < loot.length; li++) {
        const l = loot[li]; if (l.taken) continue;
        const d2 = (l.pos.x - b.pos.x) ** 2 + (l.pos.z - b.pos.z) ** 2;
        if (d2 < best) { best = d2; gx = l.pos.x; gz = l.pos.z; }
      }
    }
    let tx = (sees ? player.pos.x : gx) - b.pos.x;
    let tz = (sees ? player.pos.z : gz) - b.pos.z;
    const tlen = Math.max(0.001, Math.hypot(tx, tz));
    tx /= tlen; tz /= tlen;
    b.yaw = Math.atan2(-tx, -tz);
    b.group.rotation.y = b.yaw;
    b.strafeT -= dt;
    if (b.strafeT <= 0) { b.strafeT = 0.65 + Math.random() * 0.45; b.strafe *= -1; }
    const strafeScale = sees ? b.strafe * 0.85 : 0;
    const adv = sees ? (distP > 18 ? 1 : distP < 8 ? -0.55 : 0) : 1;
    let wxB = tx * adv - tz * strafeScale;
    let wzB = tz * adv + tx * strafeScale;
    const bLen = Math.hypot(wxB, wzB);
    if (bLen > 1) { wxB /= bLen; wzB /= bLen; }
    const bSpd = sees ? (5.2 + b.skill * 1.4) : 7.8;
    b.vel.x += (wxB * bSpd - b.vel.x) * Math.min(1, dt * 8);
    b.vel.z += (wzB * bSpd - b.vel.z) * Math.min(1, dt * 8);
    b.vel.y -= 22 * dt;
    moveActor(b, dt);
    b.chr.setPose(Math.hypot(b.vel.x, b.vel.z), false, sees, t + b.phase);
    if (Math.hypot(b.pos.x, b.pos.z) > zoneRadius) applyDamage(b, 5 * dt, 'Storm', false);

    b.fireT -= dt;
    if (sees && distP < 68 && b.fireT <= 0) {
      b.fireT = 0.58 / b.skill;
      const aimErr = (1 - b.skill) * 0.085;
      _v0.set(player.pos.x - b.pos.x, (player.pos.y + 1.45) - eyeY, player.pos.z - b.pos.z).normalize();
      _v0.x += (Math.random() * 2 - 1) * aimErr;
      _v0.y += (Math.random() * 2 - 1) * aimErr;
      _v0.z += (Math.random() * 2 - 1) * aimErr;
      _v0.normalize();
      spawnTracer(b.pos.x, eyeY, b.pos.z, b.pos.x + _v0.x * distP, eyeY + _v0.y * distP, b.pos.z + _v0.z * distP, 0xff7744);
      _ray.origin.set(b.pos.x, eyeY, b.pos.z);
      _ray.direction.copy(_v0);
      _v1.set(player.pos.x, player.pos.y + 1.25, player.pos.z);
      const closest = _ray.closestPointToPoint(_v1, _v2);
      if (closest.distanceTo(_v1) < 0.55) {
        applyDamage(player, 6 + b.skill * 6.5, b.name, true);
      }
    }
  }

  // Camera + Spectate Friend fallback
  const eyeH = player.sliding ? 0.92 : player.crouch ? 1.08 : 1.62;
  let camTargetX = player.pos.x, camTargetY = player.pos.y + eyeH, camTargetZ = player.pos.z;
  let specTargetName = null;
  if (!player.alive && isMultiplayerMatch) {
    const pid = myNetId();
    const aliveRemote = remoteList.find(r => r.id !== pid && r.alive);
    if (aliveRemote) {
      const rx = aliveRemote.position ? aliveRemote.position[0] : (aliveRemote.x || 0);
      const ry = aliveRemote.position ? aliveRemote.position[1] : (aliveRemote.y || 0);
      const rz = aliveRemote.position ? aliveRemote.position[2] : (aliveRemote.z || 0);
      spectateId = aliveRemote.id;
      specTargetName = aliveRemote.name || 'Teammate';
      camTargetX = rx - Math.sin(aliveRemote.yaw || 0) * -4.2;
      camTargetY = ry + 2.8;
      camTargetZ = rz - Math.cos(aliveRemote.yaw || 0) * -4.2;
    }
  }
  const bob = player.alive && player.grounded && horizSpd > 1.5 && !player.sliding ? Math.sin(t * (sprint ? 12 : 8)) * 0.04 : 0;
  camera.position.set(camTargetX, camTargetY + bob, camTargetZ);
  camera.rotation.y = player.yaw;
  camera.rotation.x = THREE.MathUtils.clamp(player.pitch + player.recoilPitch, -1.5, 1.5);
  camera.rotation.z = player.sliding ? -0.055 : 0;

  const baseFov = profile.fov || 78;
  const targetFov = ads ? Math.max(46, baseFov - 24) : sprint && mf > 0.4 ? Math.min(96, baseFov + 6) : player.sliding ? Math.min(100, baseFov + 10) : baseFov;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();

  viewGun.position.x += ((ads ? 0 : 0.22) - viewGun.position.x) * Math.min(1, dt * 12);
  viewGun.position.y += ((ads ? -(viewGun.userData.sightY || 0.16) : -0.155 + bob * 0.35) - viewGun.position.y) * Math.min(1, dt * 12);
  viewGun.position.z += (-0.52 - viewGun.position.z) * Math.min(1, dt * 14);

  if (sunLight) {
    const texelWorld = 136 / Math.max(1, QUALITY.shadow);
    const sx = Math.round(camera.position.x / texelWorld) * texelWorld;
    const sz = Math.round(camera.position.z / texelWorld) * texelWorld;
    const moved = Math.hypot(sx - lastShadowX, sz - lastShadowZ) > 2.0;
    if (shadowDirty || moved || (++shadowFrame % 3 === 0)) {
      sunLight.position.set(sx - 82, 95, sz - 52);
      sunLight.target.position.set(sx, 0, sz);
      sunLight.target.updateMatrixWorld();
      lastShadowX = sx;
      lastShadowZ = sz;
      shadowDirty = false;
      renderer.shadowMap.needsUpdate = true;
    }
  }

  // Win / Lose check
  const pidNow = myNetId();
  const aliveBots = bots.filter(b => b.alive).length;
  const remoteCount = remoteList.filter(r => r.id !== pidNow).length;
  const aliveRemotes = remoteList.filter(r => r.id !== pidNow && r.alive).length;
  const totalAlive = aliveBots + aliveRemotes + (player.alive ? 1 : 0);
  const totalPlayers = bots.length + remoteCount + 1;

  if (!matchFinished) {
    if (!player.alive && (!isMultiplayerMatch || aliveRemotes === 0)) {
      finishMatch(false, Math.min(totalPlayers, totalAlive + 1), totalPlayers);
    } else if (player.alive && aliveBots === 0 && (!isMultiplayerMatch || aliveRemotes === 0) && totalPlayers >= 2) {
      finishMatch(true, 1, totalPlayers);
    }
  }

  // Throttled HUD updates (~20 Hz saves DOM churn!)
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.05;
    let promptText = '';
    for (const l of loot) {
      if (!l.taken && (player.pos.x - l.pos.x) ** 2 + (player.pos.z - l.pos.z) ** 2 < 6.25) {
        promptText = `[E] Loot ${WEAPONS[l.weapon].name} (Tier ${l.tier})`;
        break;
      }
    }
    const minimapEntities = [];
    for (const r of remoteList) {
      if (r.id !== pidNow && r.alive) {
        minimapEntities.push({
          x: r.position ? r.position[0] : (r.x || 0),
          z: r.position ? r.position[2] : (r.z || 0),
          enemy: true,
          name: r.name,
        });
      }
    }
    const minimapPings = pings.map(p => ({ x: p.mesh.position.x, z: p.mesh.position.z, label: p.label }));
    ui.updateHud?.({
      hp: Math.round(player.health),
      shield: Math.round(player.shield),
      maxHp: player.maxHp,
      maxShield: player.maxShield,
      weaponIdx: player.weapon,
      weapons: WEAPONS,
      ammo: player.ammo,
      reserve: player.reserve,
      reloading: player.reloadT > 0,
      healProgress: player.healT > 0 ? 1 - player.healT / Math.max(0.01, player.healDur) : 0,
      healKind: player.healKind,
      consumables: { miniShields: player.miniShields, medkits: player.medkits },
      alive: totalAlive,
      total: totalPlayers,
      kills: player.kills,
      stormTimer: Math.max(0, Math.round((matchTime < holdDur ? holdDur - matchTime : holdDur + shrinkDur - matchTime))),
      stormClosing: matchTime >= holdDur,
      zoneRadius: Math.round(zoneRadius),
      outsideStorm,
      compassYaw: player.yaw,
      minimapData: {
        bounds: map.bounds,
        playerX: player.pos.x,
        playerZ: player.pos.z,
        playerYaw: player.yaw,
        zoneRadius,
        pois: map.pois,
        entities: minimapEntities,
        pings: minimapPings,
      },
      squad: roomState?.players || roomState?.members || [],
      fps: profile.showFps !== false ? fpsDisplay : null,
      pingMs: net.isConnected() ? net.getPingMs() : 0,
      rank: getRankForElo(profile.elo),
      prompt: promptText,
      specTarget: specTargetName,
    });
  }

  if (gradePass) {
    gradePass.uniforms.uTime.value = t;
    gradePass.uniforms.uStormAmt.value = outsideStorm ? 0.65 : 0;
    gradePass.uniforms.uHurtAmt.value = Math.min(1, dmgT * 2.4);
  }
  (composer || renderer).render(scene, camera);
  exposeDebugSnapshot();
}

function exposeDebugSnapshot() {
  window.__heliosDebug = {
    screen,
    mode,
    mapId: map.id,
    fps: fpsDisplay,
    pixelRatio: currentPixelRatio,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    colliders: colliders.length,
    aliveBots: bots.filter(b => b.alive).length,
    playerPos: [player.pos.x, player.pos.y, player.pos.z],
    hp: Math.round(player.health),
    shield: Math.round(player.shield),
    kills: player.kills,
    elo: profile.elo,
    rank: getRankForElo(profile.elo).id,
    connected: net.isConnected(),
    roomCode: roomState?.code || null,
  };
}

animate();
