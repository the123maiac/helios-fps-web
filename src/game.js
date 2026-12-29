// Helios FPS — Web (Three.js port of the Helios Engine FPS core).
// Same design as src/systems/fps.* in helios-engine: 3 original BR maps,
// 5 hitscan weapons, loot tiers, shrinking storm, bots, health/shield.
// Single-player vs bots in the browser; see docs/PLAN.md for the
// multiplayer server + WASM roadmap. No build step: ES modules + CDN.
import * as THREE from 'three';

const WEAPONS = [
  { id: 'sidearm', name: 'Sidearm', dmg: 14, pellets: 1, rate: 5, mag: 12, reload: 1.1, range: 80, spread: 1.6, auto: false, tier: 1 },
  { id: 'pulse_rifle', name: 'Pulse Rifle', dmg: 12, pellets: 1, rate: 8, mag: 30, reload: 1.7, range: 140, spread: 1.3, auto: true, tier: 2 },
  { id: 'rapid_smg', name: 'Rapid SMG', dmg: 8, pellets: 1, rate: 13, mag: 36, reload: 1.4, range: 70, spread: 2.6, auto: true, tier: 2 },
  { id: 'scattergun', name: 'Scattergun', dmg: 9, pellets: 8, rate: 1.1, mag: 6, reload: 2.4, range: 45, spread: 5.0, auto: false, tier: 3 },
  { id: 'longshot', name: 'Longshot', dmg: 72, pellets: 1, rate: 0.7, mag: 5, reload: 2.8, range: 300, spread: 0.25, auto: false, tier: 4 },
];
const MAPS = [
  { id: 'neon_harbor', name: 'Neon Harbor', desc: 'Container maze, warehouses, lighthouse', sky: 0x87b7d9, fog: 0xd8e2dd, ground: 0x8a7a5c, box: [0xe8ddc8, 0x8a6a42, 0xb9a888], bounds: 120,
    pois: [['Container Yard', -55, -45], ['Warehouse Row', 45, -55], ['Lighthouse Point', 0, 70], ['Harbor Market', 0, 0], ['Dry Dock', -70, 45], ['Ferry Terminal', 70, 40]] },
  { id: 'pinepeak_valley', name: 'Pinepeak Valley', desc: 'Cabins, sawmill, watchtower', sky: 0x8fc3e8, fog: 0xdce8d8, ground: 0x7d7a4e, box: [0xe6dcc4, 0x7a5a38, 0xcabfa4], bounds: 130,
    pois: [['Sawmill', -50, -40], ['Cabin Village', 45, -45], ['Watchtower Ridge', 0, 65], ['Frozen Lake', -15, 5], ['Ranger Station', 65, 45], ['Quarry', -75, 50]] },
  { id: 'sunspire_dunes', name: 'Sunspire Dunes', desc: 'Oasis town, ruins, spire tower', sky: 0xa8c8e0, fog: 0xe8dcc4, ground: 0xa8895c, box: [0xeadfc6, 0xa87c4c, 0xd6c4a2], bounds: 125,
    pois: [['Oasis Town', 0, -10], ['Sunspire Ruins', -60, -55], ['Canyon Gate', 60, -50], ['Market Bazaar', 45, 35], ['Spire Tower', 0, 72], ['Caravan Camp', -65, 45]] },
];
const BOT_NAMES = ['Vex', 'Nova', 'Rook', 'Juno', 'Kade', 'Mira', 'Onyx', 'Sable', 'Talon', 'Ivy', 'Dax', 'Luna'];
const BOT_COLORS = [0xf25959, 0x59a6ff, 0x73f273, 0xffbf40, 0xd973ff, 0x4df2e6, 0xff8c40, 0xe6e6f2];
const TIER_COLORS = [0, 0x73f273, 0x408cff, 0xb859ff, 0xffc726];

// Deterministic RNG so every client builds the identical map.
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer:coarse)').matches ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // Helios demo: AgX/ACES post feel
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.getElementById('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 700);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

const $ = id => document.getElementById(id);
let colliders = [];   // {min:Vector3,max:Vector3,mesh}
let loot = [];        // {pos, weapon, tier, mesh, taken}
let bots = [];
let zoneRing = null;
let map = MAPS[0];
let playing = false, finished = false;
let zoneRadius = 170, matchTime = 0;
const player = { pos: new THREE.Vector3(95, 0, 0), vel: new THREE.Vector3(), yaw: 0, pitch: 0,
  health: 100, shield: 50, alive: true, grounded: false, crouch: false,
  weapon: 0, ammo: WEAPONS[0].mag, reserve: WEAPONS[0].mag * 4, cooldown: 0, reloadT: 0, kills: 0 };
const keys = {};
let mouseDown = false, adsDown = false, fireEdge = false;
const touch = { moveX: 0, moveY: 0, fire: false, jump: false, ads: false, reload: false };
let killfeed = [], hitT = 0, hitHead = false, dmgT = 0;

// ---- Helios demo look: procedural PBR-ish materials (Temple/Sunlit Valley) ----
let anim = { flames: [], lights: [], rings: [], dust: null, water: null, core: null };
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function speckle(ctx, S, colors, n, rMin, rMax, rng) {
  for (let i = 0; i < n; i++) { ctx.fillStyle = colors[(rng() * colors.length) | 0];
    ctx.globalAlpha = 0.12 + rng() * 0.35;
    ctx.beginPath(); ctx.arc(rng() * S, rng() * S, rMin + rng() * (rMax - rMin), 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
}
const MATS = (() => {
  const rng = mulberry(1337);
  const marbleTex = canvasTex(256, (x, S) => { x.fillStyle = '#efe7d6'; x.fillRect(0,0,S,S);
    speckle(x,S,['#e2d5ba','#f7f1e2','#cbb894','#d8c8a8'],900,1,5,rng);
    x.strokeStyle='rgba(150,130,95,.35)'; for(let i=0;i<26;i++){x.beginPath();let px=rng()*S,py=0;x.moveTo(px,py);
      while(py<S){py+=18+rng()*22;px+=(rng()-.5)*36;x.lineTo(px,py);}x.lineWidth=.6+rng()*1.4;x.stroke();} }, 2);
  const travTex = canvasTex(256, (x, S) => { x.fillStyle = '#dcc9a4'; x.fillRect(0,0,S,S);
    speckle(x,S,['#c9b184','#eadbb8','#b89a6c','#f2e6c8'],1600,1,4,rng);
    x.strokeStyle='rgba(120,95,60,.55)'; x.lineWidth=3;
    for(let i=0;i<=2;i++){x.beginPath();x.moveTo(i*S/2,0);x.lineTo(i*S/2,S);x.stroke();
      x.beginPath();x.moveTo(0,i*S/2);x.lineTo(S,i*S/2);x.stroke();} }, 3);
  const terrainTex = canvasTex(512, (x, S) => { x.fillStyle = '#8a774f'; x.fillRect(0,0,S,S);
    speckle(x,S,['#6f7a42','#a38a58','#55663a','#c2ab7c','#7d6a45','#94a05e'],5200,2,16,rng); }, 18);
  const cedarTex = canvasTex(256, (x, S) => { x.fillStyle = '#7a5636'; x.fillRect(0,0,S,S);
    for(let i=0;i<90;i++){x.strokeStyle=`rgba(${40+rng()*60|0},${24+rng()*36|0},12,${.25+rng()*.4})`;
      x.lineWidth=1+rng()*3;x.beginPath();const px=rng()*S;x.moveTo(px,0);x.lineTo(px+(rng()-.5)*14,S);x.stroke();} }, 2);
  const mosaicTex = canvasTex(256, (x, S) => { const cols=['#2e7f86','#3fa3a8','#d8c690','#276b74','#e8ddba'];
    const n=10,cell=S/n; for(let i=0;i<n;i++)for(let j=0;j<n;j++){x.fillStyle=cols[(rng()*cols.length)|0];
      x.fillRect(i*cell+1,j*cell+1,cell-2,cell-2);} }, 4);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    marble: std({ map: marbleTex, bumpMap: marbleTex, bumpScale: 0.6, roughness: 0.62 }),
    limestone: std({ map: travTex, bumpMap: travTex, bumpScale: 0.8, color: 0xe8dcc2, roughness: 0.85 }),
    travertine: std({ map: travTex, bumpMap: travTex, bumpScale: 0.8, roughness: 0.9 }),
    terrain: std({ map: terrainTex, bumpMap: terrainTex, bumpScale: 1.2, roughness: 1 }),
    cedar: std({ map: cedarTex, bumpMap: cedarTex, bumpScale: 0.7, roughness: 0.9 }),
    bronze: std({ color: 0x8a6a3c, roughness: 0.38, metalness: 0.9 }),
    gilded: std({ color: 0xd9a94f, roughness: 0.22, metalness: 0.96, emissive: 0x442a08, emissiveIntensity: 0.35 }),
    moss: std({ color: 0x6d7a52, roughness: 1 }),
    cypress: std({ color: 0x33512e, roughness: 0.95 }),
    olive: std({ color: 0x5c7247, roughness: 0.95 }),
    trunk: std({ color: 0x5d4630, roughness: 1 }),
    rock: std({ color: 0xa99a80, roughness: 1, flatShading: true }),
    mosaic: std({ map: mosaicTex, roughness: 0.35, metalness: 0.15 }),
    water: std({ color: 0x1d6f78, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.86,
      emissive: 0x0a2e38, emissiveIntensity: 0.5 }),
    lantern: std({ color: 0xffd98a, emissive: 0xff9e38, emissiveIntensity: 2.6, roughness: 0.3 }),
    coals: std({ color: 0x2a1408, emissive: 0xff6a1a, emissiveIntensity: 2.2, roughness: 0.9 }),
    sunCore: std({ color: 0xffd98a, emissive: 0xffb84d, emissiveIntensity: 3.2, roughness: 0.2, metalness: 0.6 }),
  };
})();
function mesh(geo, mat, x=0,y=0,z=0, shadow=true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x,y,z);
  m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
}
function column(x, z, h = 6.5, broken = false) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y;
    m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.62, 0.7, 0.35, 12), MATS.limestone, 0.18);
  const hh = broken ? h * 0.42 : h;
  add(new THREE.CylinderGeometry(0.42, 0.5, hh, 14), MATS.marble, 0.35 + hh / 2);
  if (!broken) { add(new THREE.CylinderGeometry(0.66, 0.48, 0.4, 12), MATS.marble, 0.55 + hh);
    add(new THREE.BoxGeometry(1.35, 0.28, 1.35), MATS.limestone, 0.9 + hh); }
  colliders.push({ min: new THREE.Vector3(x-.55,0,z-.55), max: new THREE.Vector3(x+.55,hh+1,z+.55), mesh: g });
  return g;
}
function cypress(x, z, s = 1, rng) {
  mesh(new THREE.CylinderGeometry(0.14*s,0.22*s,1.6*s,7), MATS.trunk, x, 0.8*s, z);
  const c = mesh(new THREE.ConeGeometry(1.05*s, 6.2*s, 9), MATS.cypress, x, 4.4*s, z);
  c.rotation.z = (rng()-.5)*0.06;
  colliders.push({min:new THREE.Vector3(x-.4,0,z-.4),max:new THREE.Vector3(x+.4,3,z+.4),mesh:c});
}
function olive(x, z, s = 1, rng) {
  const t = mesh(new THREE.CylinderGeometry(0.22*s,0.38*s,2.2*s,7), MATS.trunk, x, 1.1*s, z);
  t.rotation.z = (rng()-.5)*0.35;
  for (let i=0;i<4;i++) mesh(new THREE.SphereGeometry((1.25-i*0.16)*s,10,8), MATS.olive,
    x+(rng()-.5)*1.7*s, (2.9+i*0.55)*s, z+(rng()-.5)*1.7*s);
  colliders.push({min:new THREE.Vector3(x-.45,0,z-.45),max:new THREE.Vector3(x+.45,2.4,z+.45),mesh:t});
}
function lantern(x, z, withLight) {
  mesh(new THREE.BoxGeometry(0.55,1.15,0.55), MATS.limestone, x, 0.58, z);
  mesh(new THREE.BoxGeometry(0.72,0.16,0.72), MATS.limestone, x, 1.24, z);
  const core = mesh(new THREE.BoxGeometry(0.34,0.42,0.34), MATS.lantern, x, 1.55, z, false);
  mesh(new THREE.ConeGeometry(0.62,0.45,4), MATS.cedar, x, 1.98, z).rotation.y = Math.PI/4;
  anim.flames.push(core);
  if (withLight) { const L = new THREE.PointLight(0xff9e45, 18, 17, 1.8);
    L.position.set(x,1.7,z); scene.add(L); anim.lights.push(L); }
}
function brazier(x, z, withLight) {
  mesh(new THREE.CylinderGeometry(0.32,0.5,1.0,10), MATS.bronze, x, 0.5, z);
  mesh(new THREE.CylinderGeometry(0.85,0.45,0.45,12), MATS.bronze, x, 1.15, z);
  const coals = mesh(new THREE.SphereGeometry(0.62,12,8), MATS.coals, x, 1.38, z, false);
  coals.scale.y = 0.42; anim.flames.push(coals);
  if (withLight) { const L = new THREE.PointLight(0xff7a26, 26, 20, 1.8);
    L.position.set(x,1.9,z); scene.add(L); anim.lights.push(L); }
  colliders.push({min:new THREE.Vector3(x-.7,0,z-.7),max:new THREE.Vector3(x+.7,1.5,z+.7),mesh:coals});
}
function skyDome(def) {
  const geo = new THREE.SphereGeometry(620, 24, 14);
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: {value:new THREE.Color(0x5f9fd0)}, mid:{value:new THREE.Color(def.sky)},
      horizon:{value:new THREE.Color(0xf2ddba)}, sunDir:{value:new THREE.Vector3(-0.55,0.62,-0.35).normalize()} },
    vertexShader: 'varying vec3 vW; void main(){ vW=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vW; uniform vec3 top,mid,horizon,sunDir;
      void main(){ float h=clamp(vW.y,-.08,1.0);
        vec3 c=mix(horizon,mid,smoothstep(0.0,.22,h)); c=mix(c,top,smoothstep(.18,.75,h));
        float s=max(dot(normalize(vW),sunDir),0.0);
        c+=vec3(1.0,.72,.38)*pow(s,220.0)*2.4 + vec3(1.0,.62,.3)*pow(s,8.0)*.28;
        gl_FragColor=vec4(c,1.0); }` });
  const m = new THREE.Mesh(geo, mat); scene.add(m); return m;
}

function addBox(cx, cy, cz, sx, sy, sz, color, collide = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz),
    color && color.isMaterial ? color : new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  mesh.position.set(cx, cy, cz); mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh);
  if (collide) colliders.push({ min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
    max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2), mesh });
  return mesh;
}
function building(rng, cx, cz, w, d, h, color) {
  const t = 0.4, seg = (w - 2) / 2;
  const wall = rng() < 0.55 ? MATS.marble : MATS.limestone;
  addBox(cx, h / 2, cz - d / 2, w, h, t, wall);
  addBox(cx + w / 2, h / 2, cz, t, h, d, wall);
  addBox(cx - w / 2, h / 2, cz, t, h, d, wall);
  addBox(cx - 1 - seg / 2, h / 2, cz + d / 2, seg, h, t, wall);
  addBox(cx + 1 + seg / 2, h / 2, cz + d / 2, seg, h, t, wall);
  addBox(cx, 0.25, cz, w + 1.6, 0.5, d + 1.6, MATS.travertine);          // stylobate
  addBox(cx, h + 0.2, cz, w + 0.9, 0.4, d + 0.9, MATS.cedar);            // cedar roof slab
  addBox(cx, h + 0.75, cz, w * 0.72, 0.7, d * 0.66, MATS.cedar);
  addBox(cx, h - 0.25, cz + d / 2 + 0.12, w + 0.5, 0.35, 0.24, MATS.bronze); // entablature trim
  for (const sx of [-1, 1]) {                                            // portico columns
    column(cx + sx * (w / 2 - 0.8), cz + d / 2 + 1.7, h - 0.6, rng() < 0.18);
    const win = addBox(cx + sx * w * 0.28, h * 0.58, cz + d / 2 + 0.23, 1.1, 1.5, 0.08, MATS.lantern, false);
    win.castShadow = false;
  }
  void color;
}
function buildMap(def) {
  scene.clear(); scene.add(camera); colliders = []; loot = []; bots = [];
  anim = { flames: [], lights: [], rings: [], dust: null, water: null, core: null };
  map = def;
  scene.background = new THREE.Color(def.sky);
  scene.fog = new THREE.FogExp2(def.fog, 0.0038);   // demo fogDensity feel
  skyDome(def);
  scene.add(new THREE.HemisphereLight(0xbfd9ee, 0x8a764f, 0.85));       // sky/earth bounce (IBL feel)
  const sun = new THREE.DirectionalLight(0xffe3b8, 3.1);                 // warm morning sun ~8:30
  sun.position.set(-95, 105, -60); sun.castShadow = true;
  sun.shadow.camera.left = -165; sun.shadow.camera.right = 165;
  sun.shadow.camera.top = 165; sun.shadow.camera.bottom = -165;
  sun.shadow.camera.far = 420; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
  const shadowRes = matchMedia('(pointer:coarse)').matches ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xa8c8e8, 0.35);               // cool sky fill
  fill.position.set(70, 50, 90); scene.add(fill);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(def.bounds * 1.9, 48), MATS.terrain);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const rng = mulberry(def.id.length * 7919 + def.bounds);
  // Travertine processional paths centre -> POIs, reflective mosaic pool, temple centrepiece.
  for (const [, px, pz] of def.pois) {
    const len = Math.hypot(px, pz); if (len < 6) continue;
    const path = mesh(new THREE.BoxGeometry(3.4, 0.07, len), MATS.travertine, px/2, 0.035, pz/2, false);
    path.rotation.y = Math.atan2(px, pz);
  }
  {
    const px = 17, pz = 17;
    mesh(new THREE.BoxGeometry(13, 0.28, 9), MATS.mosaic, px, 0.02, pz, false);
    anim.water = mesh(new THREE.PlaneGeometry(12.2, 8.2), MATS.water, px, 0.22, pz, false);
    anim.water.rotation.x = -Math.PI / 2;
    addBox(px, 0.3, pz - 4.6, 13.4, 0.6, 0.5, MATS.marble);
    addBox(px, 0.3, pz + 4.6, 13.4, 0.6, 0.5, MATS.marble);
    addBox(px - 6.7, 0.3, pz, 0.5, 0.6, 9.7, MATS.marble);
    addBox(px + 6.7, 0.3, pz, 0.5, 0.6, 9.7, MATS.marble);
    brazier(px - 8.2, pz, true); brazier(px + 8.2, pz, false);
  }
  { // Astrolabe + sun relic over map centre (demo altar)
    addBox(0, 0.8, -13, 3.2, 1.6, 3.2, MATS.marble);
    anim.core = mesh(new THREE.SphereGeometry(0.85, 20, 14), MATS.sunCore, 0, 5.4, -13, false);
    for (let i = 0; i < 3; i++) {
      const ring = mesh(new THREE.TorusGeometry(1.7 + i * 0.45, 0.07, 8, 42), MATS.gilded, 0, 5.4, -13, false);
      ring.rotation.set(i * 1.05, i * 0.7, 0); anim.rings.push(ring);
    }
    const L = new THREE.PointLight(0xffb84d, 30, 26, 1.8); L.position.set(0, 5.6, -13);
    scene.add(L); anim.lights.push(L);
    brazier(-4.6, -10, true); brazier(4.6, -10, false);
  }
  // Distant valley hills + cypress/olive/grass/rocks (instanced grass for mobile).
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + rng() * 0.3, r = def.bounds * (1.35 + rng() * 0.35);
    const hill = mesh(new THREE.ConeGeometry(42 + rng() * 38, 20 + rng() * 24, 7), MATS.moss,
      Math.cos(a) * r, 6, Math.sin(a) * r, false);
    hill.rotation.y = rng() * 3;
  }
  for (let i = 0; i < 52; i++) {
    const a = rng() * Math.PI * 2, r = 24 + rng() * (def.bounds - 14);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (rng() < 0.55) cypress(x, z, 0.8 + rng() * 0.55, rng); else olive(x, z, 0.8 + rng() * 0.5, rng);
  }
  {
    const tuft = new THREE.ConeGeometry(0.32, 0.85, 5);
    const grass = new THREE.InstancedMesh(tuft, MATS.olive, 700);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (let i = 0; i < 700; i++) {
      const a = rng() * Math.PI * 2, r = 6 + Math.sqrt(rng()) * (def.bounds - 4);
      e.set((rng()-.5)*0.35, rng()*3, (rng()-.5)*0.35); q.setFromEuler(e);
      const s = 0.7 + rng() * 1.1; sc.set(s, s, s);
      m4.compose(v.set(Math.cos(a)*r, 0.36*s, Math.sin(a)*r), q, sc);
      grass.setMatrixAt(i, m4);
    }
    grass.receiveShadow = true; scene.add(grass);
  }
  for (let i = 0; i < 34; i++) {
    const a = rng() * Math.PI * 2, r = 16 + rng() * (def.bounds - 12);
    const rock = mesh(new THREE.DodecahedronGeometry(0.5 + rng() * 1.15, 0), MATS.rock,
      Math.cos(a) * r, 0.4, Math.sin(a) * r);
    rock.rotation.set(rng()*3, rng()*3, rng()*3); rock.scale.y = 0.65;
  }
  { // floating dust motes (demo dustEnabled)
    const N = 420, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i*3] = (rng()-.5)*def.bounds*1.7;
      pos[i*3+1] = 0.4 + rng()*9; pos[i*3+2] = (rng()-.5)*def.bounds*1.7; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    anim.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe8bb, size: 0.14,
      transparent: true, opacity: 0.55, depthWrite: false }));
    scene.add(anim.dust);
  }
  for (const [, px, pz] of def.pois) {
    building(rng, px, pz, 14 + rng() * 12, 12 + rng() * 8, 4.5 + rng() * 3.5, def.box[Math.floor(rng() * 3)]);
    // POI beacon
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 16, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc266, transparent: true, opacity: 0.4 }));
    beacon.position.set(px, 8, pz); scene.add(beacon);
    lantern(px - 9, pz + 9, false); lantern(px + 9, pz + 9, Math.abs(px) + Math.abs(pz) < 60);
    for (let i = 0; i < 5; i++) addBox(px + (rng() - 0.5) * 34, 1, pz + (rng() - 0.5) * 34,
      2 + rng() * 3, 2, 2 + rng() * 3, [MATS.limestone, MATS.cedar, MATS.moss][Math.floor(rng() * 3)]);
  }
  for (let i = 0; i < 46; i++) {  // scattered cover
    const a = rng() * Math.PI * 2, r = 18 + rng() * (def.bounds - 24);
    addBox(Math.cos(a) * r, 0.8 + rng(), Math.sin(a) * r, 2 + rng() * 5, 1.6 + rng() * 2.4,
      2 + rng() * 5, [MATS.marble, MATS.limestone, MATS.cedar][Math.floor(rng() * 3)]);
  }
  // Tower at last POI with stepped ramp.
  const [, tx, tz] = def.pois[2];
  addBox(tx, 6, tz + 14, 5, 12, 5, MATS.limestone);
  addBox(tx, 12.25, tz + 14, 8, 0.5, 8, MATS.marble); column(tx-3.2,tz+17.2,11.4,false); column(tx+3.2,tz+17.2,11.4,true);
  for (let i = 0; i < 5; i++) addBox(tx, (12 * (i + 1) / 5) / 2, tz + 18.5 + (4 - i) * 1.6, 3, 12 * (i + 1) / 5, 1.6, MATS.travertine);

  // Loot near POIs, tiers rise toward centre.
  let n = 0;
  for (const [, px, pz] of def.pois) for (let i = 0; i < 4; i++) {
    const a = n * 2.39996, r = 4 + i * 3;
    const dist = Math.hypot(px, pz);
    const tier = dist < 35 ? 4 : dist < 70 ? 3 : dist < 100 ? 2 : 1;
    const weapon = [1, 2, 3, 4, 0][n % 5];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55),
      new THREE.MeshStandardMaterial({ color: TIER_COLORS[tier], emissive: TIER_COLORS[tier], emissiveIntensity: 0.9, roughness: 0.3 }));
    mesh.position.set(px + Math.cos(a) * r, 0.8, pz + Math.sin(a) * r);
    scene.add(mesh);
    loot.push({ pos: mesh.position.clone(), weapon, tier, mesh, taken: false });
    n++;
  }
  // Storm ring.
  zoneRing = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 26, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xb34dff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
  zoneRing.position.y = 13; scene.add(zoneRing);
  zoneRadius = def.bounds * 1.42;
}

function spawnBot(i) {
  const a = (i + 1) / 9 * Math.PI * 2;
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.35, 0.45),
    new THREE.MeshStandardMaterial({ color: BOT_COLORS[i % BOT_COLORS.length], roughness: 0.7 }));
  body.position.y = 0.85; body.castShadow = true; group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xf2cca6 }));
  head.position.y = 1.62; head.castShadow = true; group.add(head);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.5), MATS.gilded);
  trim.position.y = 1.28; group.add(trim);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.85),
    MATS.bronze);
  gun.position.set(0.25, 1.35, -0.55); group.add(gun);
  group.position.set(Math.cos(a) * (map.bounds - 18), 0, Math.sin(a) * (map.bounds - 18));
  scene.add(group);
  return { name: BOT_NAMES[i % BOT_NAMES.length], group, pos: group.position,
    vel: new THREE.Vector3(), yaw: 0, health: 100, shield: 50, alive: true,
    skill: 0.35 + (i % 8) * 0.07, fireT: 1 + Math.random() * 2, strafeT: 0, strafe: 1, grounded: true };
}

function startMatch(def) {
  buildMap(def);
  matchTime = 0; finished = false; killfeed = [];
  Object.assign(player, { health: 100, shield: 50, alive: true, weapon: 0,
    ammo: WEAPONS[0].mag, reserve: WEAPONS[0].mag * 4, kills: 0, cooldown: 0, reloadT: 0 });
  player.pos.set(map.bounds - 22, 0, 0);
  player.yaw = Math.atan2(-player.pos.x, player.pos.z) + Math.PI; // face centre (three -Z fwd)
  player.pitch = 0; player.vel.set(0, 0, 0);
  for (let i = 0; i < 8; i++) bots.push(spawnBot(i));
  playing = true;
  $('menu').style.display = 'none';
  $('banner').textContent = '';
  if (matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock();
}

// ---- collision: axis-separated AABB, same model as the C++ core ----
function collides(pos, height) {
  const half = 0.35;
  for (const c of colliders)
    if (pos.x + half > c.min.x && pos.x - half < c.max.x &&
        pos.y + height > c.min.y && pos.y < c.max.y &&
        pos.z + half > c.min.z && pos.z - half < c.max.z) return true;
  return false;
}
function moveActor(a, dt, height = 1.8) {
  const next = a.pos.clone();
  next.x += a.vel.x * dt; if (collides(next, height)) { next.x = a.pos.x; a.vel.x = 0; }
  next.z += a.vel.z * dt; if (collides(next, height)) { next.z = a.pos.z; a.vel.z = 0; }
  next.y += a.vel.y * dt;
  a.grounded = false;
  if (next.y <= 0) { next.y = 0; a.vel.y = 0; a.grounded = true; }
  else if (collides(next, height)) { if (a.vel.y < 0) a.grounded = true; next.y = a.pos.y; a.vel.y = 0; }
  next.x = THREE.MathUtils.clamp(next.x, -map.bounds, map.bounds);
  next.z = THREE.MathUtils.clamp(next.z, -map.bounds, map.bounds);
  a.pos.copy(next);
}
function losBlocked(from, to) {
  const dir = to.clone().sub(from); const dist = dir.length(); dir.normalize();
  const ray = new THREE.Ray(from, dir);
  const hitP = new THREE.Vector3();
  for (const c of colliders) {
    const box = new THREE.Box3(c.min, c.max);
    if (ray.intersectBox(box, hitP) && from.distanceTo(hitP) < dist - 0.5) return true;
  }
  return false;
}
function damage(target, dmg, attackerName, isPlayerTarget) {
  const absorbed = Math.min(target.shield, dmg);
  target.shield -= absorbed; target.health -= dmg - absorbed;
  if (isPlayerTarget) dmgT = 0.35;
  if (target.health <= 0 && target.alive) {
    target.health = 0; target.alive = false;
    killfeed.push(`${attackerName}  >  ${isPlayerTarget ? 'You' : target.name}`);
    if (killfeed.length > 5) killfeed.shift();
    if (!isPlayerTarget) target.group.visible = false;
  }
}

// View-model gun attached to camera.
const viewGun = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.62),
    MATS.bronze);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.4),
    MATS.gilded);
  barrel.position.set(0, 0.045, -0.48);
  viewGun.add(body, barrel);
  viewGun.position.set(0.24, -0.2, -0.58);
  camera.add(viewGun); scene.add(camera);
}
const tracers = [];
function tracer(from, to, color = 0xffd966) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  scene.add(line); tracers.push({ line, t: 0.07 });
}

function shoot() {
  const w = WEAPONS[player.weapon];
  if (player.cooldown > 0 || player.reloadT > 0 || !player.alive) return;
  if (player.ammo <= 0) { reload(); return; }
  player.ammo--; player.cooldown = 1 / w.rate;
  const eye = camera.position.clone();
  for (let p = 0; p < w.pellets; p++) {
    const spread = THREE.MathUtils.degToRad(w.spread * (adsDown ? 0.35 : 1));
    const dir = new THREE.Vector3((Math.random() * 2 - 1) * spread,
      (Math.random() * 2 - 1) * spread, -1).normalize()
      .applyQuaternion(camera.quaternion);
    // Nearest bot hit (head sphere / body box) vs wall distance.
    let bestT = w.range, bestBot = null, head = false;
    const ray = new THREE.Ray(eye, dir); const hp = new THREE.Vector3();
    for (const c of colliders) {
      if (ray.intersectBox(new THREE.Box3(c.min, c.max), hp)) {
        const t = eye.distanceTo(hp); if (t < bestT) { bestT = t; bestBot = null; }
      }
    }
    for (const b of bots) {
      if (!b.alive) continue;
      const headC = b.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
      const bodyBox = new THREE.Box3(
        b.pos.clone().add(new THREE.Vector3(-0.38, 0, -0.38)),
        b.pos.clone().add(new THREE.Vector3(0.38, 1.5, 0.38)));
      if (ray.intersectSphere(new THREE.Sphere(headC, 0.27), hp)) {
        const t = eye.distanceTo(hp); if (t < bestT) { bestT = t; bestBot = b; head = true; }
      } else if (ray.intersectBox(bodyBox, hp)) {
        const t = eye.distanceTo(hp); if (t < bestT) { bestT = t; bestBot = b; head = false; }
      }
    }
    tracer(eye.clone().add(dir.clone().multiplyScalar(0.8)), eye.clone().add(dir.clone().multiplyScalar(bestT)));
    if (bestBot) {
      const fall = bestT > 25 ? Math.max(0.45, 1 - (bestT - 25) / w.range) : 1;
      damage(bestBot, w.dmg * fall * (head ? 1.8 : 1), 'You', false);
      hitT = 0.18; hitHead = head;
      if (!bestBot.alive) player.kills++;
    }
  }
  viewGun.position.z = -0.5; // recoil kick, lerps back in loop
}
function reload() {
  const w = WEAPONS[player.weapon];
  if (player.reloadT <= 0 && player.reserve > 0 && player.ammo < w.mag) player.reloadT = w.reload;
}

// ---- input ----
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code.startsWith('Digit')) {
    const i = Number(e.code.slice(5)) - 1;
    if (playing && i >= 0 && i < WEAPONS.length && i !== player.weapon) {
      player.weapon = i;
      player.ammo = Math.min(WEAPONS[i].mag, player.reserve);
      player.reserve -= player.ammo; player.reloadT = 0;
    }
  }
  if (e.code === 'KeyR') reload();
  if (e.code === 'KeyM' && playing) { playing = false; document.exitPointerLock?.(); $('menu').style.display = 'flex'; }
  if (e.code === 'KeyE') tryLoot();
});
addEventListener('keyup', e => keys[e.code] = false);
renderer.domElement.addEventListener('mousedown', e => {
  if (!playing) return;
  if (document.pointerLockElement !== renderer.domElement &&
      matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock();
  if (e.button === 0) { mouseDown = true; fireEdge = true; }
  if (e.button === 2) adsDown = true;
});
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; if (e.button === 2) adsDown = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement || !playing) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.5, 1.5);
});
// Touch: left stick + buttons + right-side drag look.
{
  const el = $('touch'); const active = new Map();
  el.addEventListener('touchstart', e => { for (const t of e.changedTouches)
    active.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY }); e.preventDefault(); }, { passive: false });
  el.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      const a = active.get(t.identifier); if (!a) continue;
      const dx = t.clientX - a.x, dy = t.clientY - a.y;
      if (a.sx < innerWidth * 0.42) {
        touch.moveX = THREE.MathUtils.clamp((t.clientX - a.sx) / 55, -1, 1);
        touch.moveY = THREE.MathUtils.clamp(-(t.clientY - a.sy) / 55, -1, 1);
      } else { player.yaw -= dx * 0.0045; player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.0045, -1.5, 1.5); }
      a.x = t.clientX; a.y = t.clientY;
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => { for (const t of e.changedTouches) active.delete(t.identifier);
    if (active.size === 0) { touch.moveX = 0; touch.moveY = 0; } };
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  for (const btn of document.querySelectorAll('[data-btn]')) {
    const name = btn.dataset.btn;
    btn.style.pointerEvents = 'auto';
    btn.addEventListener('touchstart', e => { touch[name] = true; if (name === 'fire') fireEdge = true; if (name === 'reload') reload(); e.stopPropagation(); }, { passive: true });
    btn.addEventListener('touchend', () => touch[name] = false);
  }
}
function tryLoot() {
  if (!playing || !player.alive) return;
  for (const l of loot) {
    if (l.taken || player.pos.distanceTo(l.pos) > 2.4) continue;
    l.taken = true; l.mesh.visible = false;
    player.weapon = l.weapon;
    player.ammo = WEAPONS[l.weapon].mag;
    player.reserve += WEAPONS[l.weapon].mag * 3;
    player.shield = Math.min(100, player.shield + 25 * l.tier);
    killfeed.push(`Looted ${WEAPONS[l.weapon].name} (tier ${l.tier})`);
    if (killfeed.length > 5) killfeed.shift();
    break;
  }
}
function pollGamepad(dt) {
  const pad = navigator.getGamepads?.().find(g => g && g.connected);
  if (!pad) return null;
  const dz = (x, y) => Math.hypot(x, y) < 0.14 ? [0, 0] : [x, y];
  const [mx, my] = dz(pad.axes[0], pad.axes[1]);
  const [lx, ly] = dz(pad.axes[2], pad.axes[3]);
  player.yaw -= lx * 2.6 * dt;
  player.pitch = THREE.MathUtils.clamp(player.pitch - ly * 2.6 * dt, -1.5, 1.5);
  return { moveX: mx, moveY: -my, jump: pad.buttons[0]?.pressed, crouch: pad.buttons[1]?.pressed,
    fire: (pad.buttons[7]?.value ?? 0) > 0.35, ads: (pad.buttons[6]?.value ?? 0) > 0.35,
    sprint: pad.buttons[10]?.pressed && -my > 0.7 };
}

// Menu
for (const def of MAPS) {
  const b = document.createElement('button');
  b.className = 'mapBtn'; b.textContent = `${def.name} — ${def.desc}`;
  b.onclick = () => startMatch(def);
  $('maps').appendChild(b);
}
buildMap(MAPS[0]); // menu backdrop

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  for (const l of loot) if (!l.taken) { l.mesh.rotation.y = t * 1.8; l.mesh.position.y = 0.8 + Math.sin(t * 2.4) * 0.15; }
  for (let i = tracers.length - 1; i >= 0; i--) {
    tracers[i].t -= dt;
    if (tracers[i].t <= 0) { scene.remove(tracers[i].line); tracers.splice(i, 1); }
  }
  hitT = Math.max(0, hitT - dt); dmgT = Math.max(0, dmgT - dt);
  // Demo life: flickering lanterns/braziers, rotating astrolabe, drifting dust, shimmering pool.
  anim.flames.forEach((f, i) => { const k = 1 + Math.sin(t * 9 + i * 2.7) * 0.07; f.scale.set(k, 1 + Math.sin(t*11+i)*0.1, k); });
  anim.lights.forEach((L, i) => L.intensity = (i === anim.lights.length - 1 ? 30 : 20) * (1 + Math.sin(t * 8.3 + i * 3.1) * 0.14));
  anim.rings.forEach((r, i) => { r.rotation.x += dt * (0.35 + i * 0.18); r.rotation.y += dt * (0.5 - i * 0.12); });
  if (anim.core) anim.core.position.y = 5.4 + Math.sin(t * 1.4) * 0.18;
  if (anim.dust) { anim.dust.rotation.y = t * 0.006; anim.dust.position.y = Math.sin(t * 0.35) * 0.35; }
  if (anim.water) anim.water.material.emissiveIntensity = 0.42 + Math.sin(t * 2.1) * 0.14;

  if (!playing) { // menu orbit
    const a = t * 0.06, r = map.bounds * 1.15;
    camera.position.set(Math.sin(a) * r, map.bounds * 0.55, Math.cos(a) * r);
    camera.lookAt(0, 4, 0); viewGun.visible = false;
    renderer.render(scene, camera); return;
  }
  viewGun.visible = player.alive;
  matchTime += dt;
  // Storm: hold 20s, shrink over 90s to 12m.
  const shrink = THREE.MathUtils.clamp((matchTime - 20) / 90, 0, 1);
  zoneRadius = map.bounds * 1.42 + (12 - map.bounds * 1.42) * shrink;
  zoneRing.scale.set(zoneRadius, 1, zoneRadius);

  // Player movement.
  const pad = pollGamepad(dt);
  let mf = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0) + touch.moveY + (pad?.moveY ?? 0);
  let mr = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + touch.moveX + (pad?.moveX ?? 0);
  mf = THREE.MathUtils.clamp(mf, -1, 1); mr = THREE.MathUtils.clamp(mr, -1, 1);
  player.crouch = !!(keys.ControlLeft || pad?.crouch) && player.grounded;
  const sprint = keys.ShiftLeft || pad?.sprint || mf > 0.95;
  const ads = adsDown || touch.ads || pad?.ads;
  const speed = player.crouch ? 2.6 : ads ? 3.2 : sprint ? 8.2 : 5.6;
  const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const wish = fwd.multiplyScalar(mf).add(right.multiplyScalar(mr));
  if (wish.length() > 1) wish.normalize();
  wish.multiplyScalar(player.alive ? speed : 0);
  const blend = player.grounded ? Math.min(1, dt * 12) : Math.min(1, dt * 2.2);
  player.vel.x += (wish.x - player.vel.x) * blend;
  player.vel.z += (wish.z - player.vel.z) * blend;
  if ((keys.Space || touch.jump || pad?.jump) && player.grounded && player.alive) {
    player.vel.y = 8; player.grounded = false;
  }
  player.vel.y -= 22 * dt;
  moveActor(player, dt, player.crouch ? 1.2 : 1.8);
  if (player.alive && Math.hypot(player.pos.x, player.pos.z) > zoneRadius)
    damage(player, 5 * dt, 'Storm', true);

  player.cooldown = Math.max(0, player.cooldown - dt);
  if (player.reloadT > 0) {
    player.reloadT -= dt;
    if (player.reloadT <= 0) {
      const take = Math.min(WEAPONS[player.weapon].mag - player.ammo, player.reserve);
      player.ammo += take; player.reserve -= take;
    }
  }
  const firing = mouseDown || touch.fire || pad?.fire;
  if (firing && (WEAPONS[player.weapon].auto || fireEdge)) shoot();
  fireEdge = false;
  if (touch.reload) { reload(); touch.reload = false; }

  // Bots: seek zone/loot, strafe + shoot player when they see them.
  for (const b of bots) {
    if (!b.alive) continue;
    const eye = b.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
    const pEye = player.pos.clone().add(new THREE.Vector3(0, 1.62, 0));
    const distP = b.pos.distanceTo(player.pos);
    const sees = player.alive && distP < 85 && !losBlocked(eye, pEye);
    let goal = new THREE.Vector3(0, 0, 0);
    if (!sees && Math.hypot(b.pos.x, b.pos.z) < zoneRadius * 0.9) {
      let best = 1e9;
      for (const l of loot) if (!l.taken && b.pos.distanceTo(l.pos) < best) { best = b.pos.distanceTo(l.pos); goal = l.pos; }
    }
    const to = (sees ? player.pos : goal).clone().sub(b.pos); to.y = 0;
    const dist = to.length(); to.normalize();
    b.yaw = Math.atan2(-to.x, -to.z);
    b.group.rotation.y = b.yaw;
    b.strafeT -= dt; if (b.strafeT <= 0) { b.strafeT = 0.7; b.strafe *= -1; }
    const strafe = new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(sees ? b.strafe * 0.8 : 0);
    const advance = sees ? (distP > 18 ? 1 : distP < 8 ? -0.6 : 0) : 1;
    const wishB = to.multiplyScalar(advance).add(strafe);
    if (wishB.length() > 1) wishB.normalize();
    wishB.multiplyScalar(sees ? 5.2 : 7.6);
    b.vel.x += (wishB.x - b.vel.x) * Math.min(1, dt * 8);
    b.vel.z += (wishB.z - b.vel.z) * Math.min(1, dt * 8);
    b.vel.y -= 22 * dt;
    moveActor(b, dt);
    if (Math.hypot(b.pos.x, b.pos.z) > zoneRadius) damage(b, 5 * dt, 'Storm', false);
    b.fireT -= dt;
    if (sees && distP < 65 && b.fireT <= 0) {
      b.fireT = 0.55 / b.skill;
      const aimErr = (1 - b.skill) * 0.09;
      const dir = pEye.clone().sub(eye).normalize();
      dir.x += (Math.random() * 2 - 1) * aimErr;
      dir.y += (Math.random() * 2 - 1) * aimErr;
      dir.z += (Math.random() * 2 - 1) * aimErr;
      dir.normalize();
      tracer(eye, eye.clone().add(dir.clone().multiplyScalar(distP)), 0xff8855);
      // Hit if the error ray passes near the player capsule.
      const closest = new THREE.Ray(eye, dir).closestPointToPoint(pEye, new THREE.Vector3());
      if (closest.distanceTo(pEye) < 0.55) damage(player, 7 + b.skill * 6, b.name, true);
    }
  }

  // Camera + view-model.
  const eyeH = player.crouch ? 1.05 : 1.62;
  camera.position.copy(player.pos).add(new THREE.Vector3(0, eyeH, 0));
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw; camera.rotation.x = player.pitch;
  const targetFov = ads ? 52 : sprint && mf > 0.5 ? 80 : 75;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();
  viewGun.position.x += ((ads ? 0 : 0.24) - viewGun.position.x) * Math.min(1, dt * 12);
  viewGun.position.y += ((ads ? -0.145 : -0.2) - viewGun.position.y) * Math.min(1, dt * 12);
  viewGun.position.z += (-0.58 - viewGun.position.z) * Math.min(1, dt * 14);

  // Win/lose.
  const aliveBots = bots.filter(b => b.alive).length;
  if (!finished && (!player.alive || aliveBots === 0)) {
    finished = true;
    $('banner').textContent = player.alive ? 'VICTORY ROYALE' : 'ELIMINATED';
    setTimeout(() => { if (finished) { playing = false; document.exitPointerLock?.(); $('menu').style.display = 'flex'; } }, 3500);
  }

  // HUD.
  $('topLeft').innerHTML = `${map.name}<br>Zone ${Math.round(zoneRadius)}m${Math.hypot(player.pos.x, player.pos.z) > zoneRadius ? ' — <span style="color:#ff6655">OUTSIDE!</span>' : ''}`;
  $('topRight').textContent = `Alive ${aliveBots + (player.alive ? 1 : 0)}/${bots.length + 1}   Kills ${player.kills}`;
  $('killfeed').innerHTML = killfeed.join('<br>');
  $('shieldFill').style.width = `${Math.max(0, player.shield)}%`;
  $('healthFill').style.width = `${Math.max(0, player.health)}%`;
  $('healthFill').style.background = player.health > 35 ? '#59f273' : '#ff594d';
  $('weapon').textContent = WEAPONS[player.weapon].name + (player.reloadT > 0 ? ' (reloading)' : '');
  $('ammo').textContent = `${player.ammo} / ${player.reserve}`;
  $('hitmarker').style.opacity = hitT > 0 ? 1 : 0;
  $('hitmarker').style.color = hitHead ? '#ff4033' : '#ffd24d';
  $('damage').style.opacity = Math.min(1, dmgT * 2.2);
  renderer.render(scene, camera);
}
animate();
