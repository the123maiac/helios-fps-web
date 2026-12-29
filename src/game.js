// Helios FPS — Web (Three.js port of the Helios Engine FPS core).
// 3 original BR maps, 5 hitscan weapons, loot tiers, shrinking storm, bots,
// health/shield. Visuals: src/visuals.js procedural PBR kit matching the
// Helios demo (Temple Courtyard / Sunlit Valley) — detailed architecture,
// heightmap terrain, articulated characters, bloom post. Quality tiers via
// ?q=low|medium|high (menu buttons too); ?shot=<map> scenic screenshot mode.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as V from './visuals.js';

const WEAPONS = [
  { id: 'sidearm', name: 'Sidearm', dmg: 14, pellets: 1, rate: 5, mag: 12, reload: 1.1, range: 80, spread: 1.6, auto: false, tier: 1, accent: 0x9fb6c9 },
  { id: 'pulse_rifle', name: 'Pulse Rifle', dmg: 12, pellets: 1, rate: 8, mag: 30, reload: 1.7, range: 140, spread: 1.3, auto: true, tier: 2, accent: 0x4db2ff },
  { id: 'rapid_smg', name: 'Rapid SMG', dmg: 8, pellets: 1, rate: 13, mag: 36, reload: 1.4, range: 70, spread: 2.6, auto: true, tier: 2, accent: 0x59f273 },
  { id: 'scattergun', name: 'Scattergun', dmg: 9, pellets: 8, rate: 1.1, mag: 6, reload: 2.4, range: 45, spread: 5.0, auto: false, tier: 3, accent: 0xb859ff },
  { id: 'longshot', name: 'Longshot', dmg: 72, pellets: 1, rate: 0.7, mag: 5, reload: 2.8, range: 300, spread: 0.25, auto: false, tier: 4, accent: 0xffc726 },
];
const PALETTES = {
  harbor: { stucco: '#e3d3ae', stuccoTones: ['#d3bd8e', '#f0e2c0', '#c2a878'], roof: '#9a4f36',
    roofTones: ['#7e3f2a', '#b4654a', '#8a4630'], ground: '#7d6c48',
    groundTones: ['#67743e', '#96835a', '#4f5e36', '#b09a6c'], grassTones: ['#5c6e3a', '#7d8f4e', '#49602f'],
    moss: 0x5f7050, cypress: 0x2f4d2c, olive: 0x5c7247, pine: 0x35543a, rock: '#9a8a70',
    rockTones: ['#857458', '#b3a284', '#6f604a'] },
  pine: { stucco: '#d8c8a8', stuccoTones: ['#c4ae84', '#e8dab8', '#b09a6e'], roof: '#6e4a30',
    roofTones: ['#593a26', '#85603e', '#4e3423'], ground: '#5e6a3e',
    groundTones: ['#4a5c34', '#75855a', '#3c4c2c', '#8a9668'], grassTones: ['#46602f', '#5f7d42', '#38512a'],
    moss: 0x4c6046, cypress: 0x27452e, olive: 0x4e6a42, pine: 0x2c4f34, rock: '#8d8d90',
    rockTones: ['#737478', '#a4a4a8', '#5e5f63'] },
  dunes: { stucco: '#ecd9ae', stuccoTones: ['#dec294', '#f6e8c4', '#cdb07e'], roof: '#a86a3c',
    roofTones: ['#8f5630', '#c07f4a', '#7a4c2a'], ground: '#c2a06a',
    groundTones: ['#a8895a', '#d8bc88', '#977a4e', '#e6cc9a'], grassTones: ['#8a8f4e', '#a8a05e', '#767a42'],
    moss: 0x8a8558, cypress: 0x3d5a34, olive: 0x6d7a4a, pine: 0x46603c, rock: '#b08a5e',
    rockTones: ['#97744c', '#c49e6e', '#7f623e'] },
};
const MAPS = [
  { id: 'neon_harbor', name: 'Neon Harbor', desc: 'Temple harbor, warehouses, lighthouse', style: 'harbor',
    sky: 0x7fb2dc, fog: 0xdfe4d2, bounds: 120, sun: 0xffe3b8,
    pois: [['Container Yard', -55, -45], ['Warehouse Row', 45, -55], ['Lighthouse Point', 0, 70], ['Harbor Market', 0, 0], ['Dry Dock', -70, 45], ['Ferry Terminal', 70, 40]] },
  { id: 'pinepeak_valley', name: 'Pinepeak Valley', desc: 'Cabins, sawmill, watchtower, lake', style: 'pine',
    sky: 0x86bce4, fog: 0xdce8d4, bounds: 130, sun: 0xfff0d0,
    pois: [['Sawmill', -50, -40], ['Cabin Village', 45, -45], ['Watchtower Ridge', 0, 65], ['Frozen Lake', -15, 5], ['Ranger Station', 65, 45], ['Quarry', -75, 50]] },
  { id: 'sunspire_dunes', name: 'Sunspire Dunes', desc: 'Oasis town, ruins, spire tower', style: 'dunes',
    sky: 0x9cc4e2, fog: 0xeee0c0, bounds: 125, sun: 0xffdfae,
    pois: [['Oasis Town', 0, -10], ['Sunspire Ruins', -60, -55], ['Canyon Gate', 60, -50], ['Market Bazaar', 45, 35], ['Spire Tower', 0, 72], ['Caravan Camp', -65, 45]] },
];
const BOT_NAMES = ['Vex', 'Nova', 'Rook', 'Juno', 'Kade', 'Mira', 'Onyx', 'Sable', 'Talon', 'Ivy', 'Dax', 'Luna'];
const BOT_COLORS = [0xc94f4f, 0x4f7fc9, 0x4fae5e, 0xd9a13b, 0x9a5fc9, 0x3fb8ad, 0xd97a3b, 0xb8bcc9];
const TIER_COLORS = [0, 0x73f273, 0x408cff, 0xb859ff, 0xffc726];
const mulberry = V.mulberry;

// ---- quality tiers (mobile perf options) ----
const params = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer:coarse)').matches;
const qLevel = params.get('q') || localStorage.getItem('helios-q') || (coarse ? 'medium' : 'high');
const QUALITY = {
  low:    { pixelRatio: 1,    shadow: 1024, grass: 500,  trees: 30, clouds: 14, bloom: false, dust: 0 },
  medium: { pixelRatio: 1.5,  shadow: 1536, grass: 1600, trees: 48, clouds: 26, bloom: true,  dust: 220 },
  high:   { pixelRatio: 2,    shadow: 2048, grass: 3400, trees: 68, clouds: 42, bloom: true,  dust: 520 },
}[qLevel] || {};
const shotMap = params.get('shot');
const playMap = params.get('play');

const renderer = new THREE.WebGLRenderer({ antialias: !QUALITY.bloom, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY.pixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setSize(innerWidth, innerHeight);
document.getElementById('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 900);

// Post: bloom + grade (vignette, warm lift, grain, slight chromatic edge).
let composer = null, gradePass = null;
if (QUALITY.bloom) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.55, 0.86);
  composer.addPass(bloom);
  gradePass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      void main(){
        vec2 d = vUv - 0.5; float r2 = dot(d,d);
        vec3 c;
        c.r = texture2D(tDiffuse, vUv + d*r2*0.005).r;
        c.g = texture2D(tDiffuse, vUv).g;
        c.b = texture2D(tDiffuse, vUv - d*r2*0.005).b;
        c = mix(c, c*vec3(1.06,1.0,0.9), 0.55);                    // warm grade
        c *= 1.0 - r2*0.42;                                        // vignette
        c += (hash(vUv*vec2(1920.0,1080.0)+uTime)-0.5)*0.016;      // grain
        gl_FragColor = vec4(c,1.0);
      }`,
  });
  composer.addPass(gradePass);
  composer.addPass(new OutputPass());
}
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer?.setSize(innerWidth, innerHeight);
});

const $ = id => document.getElementById(id);
let colliders = [], loot = [], bots = [], zoneRing = null, sunLight = null;
let map = MAPS[0], M = null;
let playing = false, finished = false;
let zoneRadius = 170, matchTime = 0;
const player = { pos: new THREE.Vector3(95, 0, 0), vel: new THREE.Vector3(), yaw: 0, pitch: 0,
  health: 100, shield: 50, alive: true, grounded: false, crouch: false,
  weapon: 0, ammo: WEAPONS[0].mag, reserve: WEAPONS[0].mag * 4, cooldown: 0, reloadT: 0, kills: 0 };
const keys = {};
let mouseDown = false, adsDown = false, fireEdge = false;
const touch = { moveX: 0, moveY: 0, fire: false, jump: false, ads: false, reload: false };
let killfeed = [], hitT = 0, hitHead = false, dmgT = 0;
let anim = null;
function freshAnim() {
  return { flames: [], lights: [], rings: [], dust: null, water: null, core: null,
    clouds: [], lootSpin: [], beacons: [] };
}
anim = freshAnim();

function addCollider(cx, cy, cz, sx, sy, sz) {
  colliders.push({ min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
    max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2) });
}
function mesh(geo, mat, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m;
}

// ---------- sky, water, terrain ----------
function skyDome(def) {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x4f92cc) }, mid: { value: new THREE.Color(def.sky) },
      horizon: { value: new THREE.Color(0xf6e3bc) },
      sunDir: { value: new THREE.Vector3(-0.55, 0.58, -0.35).normalize() } },
    vertexShader: 'varying vec3 vW; void main(){ vW=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vW; uniform vec3 top,mid,horizon,sunDir;
      void main(){ float h=clamp(vW.y,-.06,1.0);
        vec3 c=mix(horizon,mid,smoothstep(0.0,.2,h)); c=mix(c,top,smoothstep(.16,.72,h));
        float s=max(dot(normalize(vW),sunDir),0.0);
        c+=vec3(1.0,.74,.4)*pow(s,340.0)*3.2 + vec3(1.0,.64,.32)*pow(s,10.0)*.3
           + vec3(.9,.8,.62)*pow(1.0-abs(vW.y),6.0)*.18;
        gl_FragColor=vec4(c,1.0); }` });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(760, 32, 18), mat));
  // drifting billboard clouds (two puff textures)
  const rng = mulberry(777);
  const texA = V.cloudTexture(THREE, 11), texB = V.cloudTexture(THREE, 23);
  for (let i = 0; i < QUALITY.clouds; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: i % 2 ? texA : texB, transparent: true, depthWrite: false, fog: false,
      opacity: 0.5 + rng() * 0.4 }));
    const a = rng() * Math.PI * 2, r = 260 + rng() * 380;
    sp.position.set(Math.cos(a) * r, 95 + rng() * 85, Math.sin(a) * r);
    const s = 120 + rng() * 190;
    sp.scale.set(s, s * 0.36, 1);
    sp.userData.speed = 0.7 + rng() * 1.1;
    scene.add(sp); anim.clouds.push(sp);
  }
}
function waterMesh(w, d) {
  const mat = new THREE.ShaderMaterial({ transparent: true, fog: false,
    uniforms: { uTime: { value: 0 },
      deep: { value: new THREE.Color(0x0e4256) }, shallow: { value: new THREE.Color(0x1f7d8c) },
      sky: { value: new THREE.Color(0xbfe0f2) }, sunDir: { value: new THREE.Vector3(-0.55, 0.58, -0.35).normalize() } },
    vertexShader: `varying vec2 vUv; varying vec3 vW;
      void main(){ vUv=uv; vec4 wp=modelMatrix*vec4(position,1.0); vW=wp.xyz;
        gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vW;
      uniform float uTime; uniform vec3 deep,shallow,sky,sunDir;
      float wave(vec2 p){ return sin(p.x*1.4+uTime*1.3)*.5+sin(p.y*1.9-uTime*1.7)*.35
        +sin((p.x+p.y)*3.1+uTime*2.3)*.22+sin(length(p)*2.2-uTime*1.1)*.18; }
      void main(){
        vec2 p=vW.xz*0.55;
        float e=0.09;
        float h=wave(p), hx=wave(p+vec2(e,0.))-h, hz=wave(p+vec2(0.,e))-h;
        vec3 n=normalize(vec3(-hx*1.6,1.0,-hz*1.6));
        vec3 view=normalize(cameraPosition-vW);
        float fres=pow(1.0-max(dot(view,n),0.0),2.4);
        vec3 c=mix(deep,shallow,0.35+0.4*h);
        c=mix(c,sky,0.1+fres*0.5);
        vec3 hv=normalize(view+sunDir);
        c+=vec3(1.0,.8,.5)*pow(max(dot(n,hv),0.0),260.0)*0.9;   // sun glints
        float edge=smoothstep(0.0,0.06,vUv.x)*smoothstep(1.0,0.94,vUv.x)
                  *smoothstep(0.0,0.06,vUv.y)*smoothstep(1.0,0.94,vUv.y);
        gl_FragColor=vec4(c,0.88*edge+0.1);
      }` });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 1, 1), mat);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
  return m;
}
// Heightmap terrain: flat playfield, rising rim hills + far mountains.
function terrain(def, rng) {
  const R = def.bounds * 3.8, SEG = 120;
  const geo = new THREE.PlaneGeometry(R, R, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(0xffffff), cDry = new THREE.Color(0xd8c49a),
    cRock = new THREE.Color(0x9a8d7c), cSnow = new THREE.Color(0xf4f8fc), cSand = new THREE.Color(0xe8d2a0);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
    const rim = THREE.MathUtils.smoothstep(r, def.bounds * 1.02, def.bounds * 1.75);
    const n = Math.sin(x * 0.021 + 3) * Math.cos(z * 0.017 - 2) * 0.6
      + Math.sin(x * 0.055) * Math.sin(z * 0.047) * 0.3
      + Math.sin(Math.atan2(z, x) * 7 + r * 0.012) * 0.45;
    let h = rim * rim * (26 + n * 17) + rim * Math.max(0, n) * 9;
    h += THREE.MathUtils.smoothstep(r, def.bounds * 0.92, def.bounds * 1.05) * 1.1; // gentle edge rise
    pos.setY(i, h - 0.04);
    const slope = rim * Math.abs(n);
    tmp.copy(cGrass).lerp(cDry, THREE.MathUtils.clamp(rim * 0.8 + Math.max(0, n) * 0.3, 0, 1));
    if (def.style === 'dunes') tmp.lerp(cSand, 0.75);
    tmp.lerp(cRock, THREE.MathUtils.clamp(slope * 1.15, 0, 0.9));
    if (h > 30) tmp.lerp(cSnow, THREE.MathUtils.clamp((h - 30) / 14, 0, 1));
    const shade = 0.88 + ((Math.sin(x * 0.045 + 2) * Math.cos(z * 0.038 - 1)) * 0.5 + 0.5) * 0.2 + ((Math.sin(x * 1.7) * Math.cos(z * 1.9)) * 0.5 + 0.5) * 0.06;
    colors[i * 3] = tmp.r * shade; colors[i * 3 + 1] = tmp.g * shade; colors[i * 3 + 2] = tmp.b * shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = M.terrain.clone(); mat.vertexColors = true;
  const ground = new THREE.Mesh(geo, mat);
  ground.receiveShadow = true; scene.add(ground);
  // far mountain ring: displaced cones with snow caps
  const bucket = new V.GeoBucket(THREE);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + rng() * 0.22;
    const r = def.bounds * (3.3 + rng() * 0.8), hgt = 48 + rng() * 52, rad = 95 + rng() * 75;
    const mtn = V.blobGeo(THREE, 1, 500 + i * 13, 0.26, 3);
    bucket.add(mtn, i % 3 ? M.rock : M.moss, Math.cos(a) * r, hgt * 0.3, Math.sin(a) * r, 0, rng() * 3, 0, rad, hgt, rad);
    if (def.style !== 'dunes')
      bucket.add(new THREE.ConeGeometry(rad * 0.34, hgt * 0.42, 9), M.snow,
        Math.cos(a) * r, hgt * 0.86, Math.sin(a) * r, 0, rng() * 3, 0);
  }
  bucket.build(scene, { shadow: false });
}

// ---------- detailed architecture (merged buckets + AABB colliders) ----------
let B = null; // GeoBucket for static decor
function lantern(x, z, withLight) {
  B.add(V.bev(THREE, 0.62, 0.22, 0.62, 0.05), M.limestone, x, 0.11, z);
  B.add(new THREE.CylinderGeometry(0.16, 0.24, 0.95, 10), M.limestone, x, 0.68, z);
  B.add(V.bev(THREE, 0.58, 0.14, 0.58, 0.04), M.limestone, x, 1.22, z);
  const core = mesh(V.bev(THREE, 0.32, 0.4, 0.32, 0.06), M.lantern, x, 1.5, z, false);
  anim.flames.push(core);
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    B.add(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), M.bronze, x + sx * 0.22, 1.52, z + sz * 0.22);
  B.add(new THREE.ConeGeometry(0.58, 0.42, 4), M.roofTile, x, 1.98, z, 0, Math.PI / 4);
  B.add(new THREE.SphereGeometry(0.09, 10, 8), M.gilded, x, 2.26, z);
  if (withLight) { const L = new THREE.PointLight(0xff9e45, 16, 16, 1.8);
    L.position.set(x, 1.7, z); scene.add(L); anim.lights.push(L); }
  addCollider(x, 1, z, 0.55, 2, 0.55);
}
function brazier(x, z, withLight) {
  B.add(new THREE.CylinderGeometry(0.3, 0.52, 0.95, 12), M.bronze, x, 0.48, z);
  B.add(new THREE.TorusGeometry(0.42, 0.07, 8, 18), M.gilded, x, 0.92, z, Math.PI / 2);
  B.add(new THREE.CylinderGeometry(0.88, 0.42, 0.42, 16), M.bronze, x, 1.16, z);
  const coals = mesh(V.blobGeo(THREE, 0.58, (x * 31 + z * 17) | 0, 0.3, 1), M.coals, x, 1.34, z, false);
  coals.scale.y = 0.42; anim.flames.push(coals);
  if (withLight) { const L = new THREE.PointLight(0xff7a26, 24, 19, 1.8);
    L.position.set(x, 1.9, z); scene.add(L); anim.lights.push(L); }
  addCollider(x, 0.75, z, 1.3, 1.5, 1.3);
}
function windowUnit(x, y, z, ry, warm = true) {
  // frame + mullions + sill + glowing glass, proud of the wall
  const c = Math.cos(ry), s = Math.sin(ry);
  const off = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
  let p = off(0, 0, 0.03); B.add(V.bev(THREE, 1.34, 1.9, 0.1, 0.04), M.limestone, ...p, 0, ry);
  p = off(0, 0, 0.07); B.add(V.bev(THREE, 1.12, 1.68, 0.08, 0.03), warm ? M.glassWarm : M.glassCool, ...p, 0, ry);
  p = off(0, 0, 0.12); B.add(V.bev(THREE, 0.07, 1.68, 0.05, 0.02), M.cedar, ...p, 0, ry);
  p = off(0, 0.1, 0.12); B.add(V.bev(THREE, 1.12, 0.07, 0.05, 0.02), M.cedar, ...p, 0, ry);
  p = off(0, -1.02, 0.14); B.add(V.bev(THREE, 1.55, 0.16, 0.3, 0.05), M.travertine, ...p, 0, ry);
  p = off(0, 1.02, 0.1); B.add(V.bev(THREE, 1.5, 0.18, 0.22, 0.05), M.travertine, ...p, 0, ry);
}
function doorUnit(x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const off = (dx, dy, dz) => [x + dx * c + dz * s, dy, z - dx * s + dz * c];
  for (const sx of [-1, 1]) {
    const p = off(sx * 0.62, 1.45, 0.1);
    B.add(V.bev(THREE, 0.62, 2.9, 0.14, 0.04), M.cedar, ...p, 0, ry);
    const q = off(sx * 0.62, 2.2, 0.19);
    B.add(V.bev(THREE, 0.44, 0.9, 0.05, 0.02), M.bronze, ...q, 0, ry);
    const r = off(sx * 0.14, 1.4, 0.22);
    B.add(new THREE.TorusGeometry(0.11, 0.025, 8, 16), M.gilded, ...r, 0, ry);
  }
}
// Temple: stylobate steps, fluted colonnade, entablature, pediment, cella.
function temple(rng, cx, cz, w, d, h, ry) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; scene.add(g);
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
  local.add(V.bev(THREE, w + 1.7, 0.62, d + 1.7, 0.07), M.limestone, 0, topY, 0);       // entablature
  local.add(V.bev(THREE, w + 1.9, 0.3, d + 1.9, 0.06), M.bronze, 0, topY - 0.42, 0);    // bronze band
  for (let i = 0; i < nx * 2; i++) // triglyph blocks
    local.add(V.bev(THREE, 0.5, 0.5, 0.18, 0.04), M.marble, -w / 2 + (i / (nx * 2 - 1)) * w, topY, d / 2 + 0.92);
  local.add(V.pedimentGeo(THREE, w + 1.7, h * 0.34, 0.7), M.marble, 0, topY + 0.3, d / 2 + 0.5);
  local.add(V.pedimentGeo(THREE, w + 1.7, h * 0.34, 0.7), M.marble, 0, topY + 0.3, -d / 2 - 0.5);
  local.add(V.pitchedRoofGeo(THREE, w + 1.9, d + 1.9, h * 0.34), M.roofTile, 0, topY + 0.3, 0);
  local.add(new THREE.CylinderGeometry(0.16, 0.16, w + 1.6, 10), M.gilded, 0, topY + 0.3 + h * 0.34, 0, 0, 0, Math.PI / 2);
  // cella walls with arched door + windows (enterable)
  const cw = w * 0.62, cd = d * 0.6, ch = colH + 0.4;
  local.add(V.archWallGeo(THREE, cw, ch, 0.45, 2.6, 3.8), M.stucco, 0, 0.95, cd / 2);
  local.add(V.windowWallGeo(THREE, cw, ch, 0.45, 3), M.stucco, 0, 0.95, -cd / 2);
  local.add(V.windowWallGeo(THREE, cd, ch, 0.45, 2), M.stucco, -cw / 2, 0.95, 0, 0, Math.PI / 2);
  local.add(V.windowWallGeo(THREE, cd, ch, 0.45, 2), M.stucco, cw / 2, 0.95, 0, 0, Math.PI / 2);
  local.build(g);
  // colliders in world space (axis-aligned approx, ry is 0 or PI/2-ish)
  const swap = Math.abs(Math.sin(ry)) > 0.7;
  const W = swap ? d : w, D = swap ? w : d;
  // stylobate is a step, not a wall: no platform collider (enterable)
  const cwW = swap ? cd : cw, cwD = swap ? cw : cd;
  addCollider(cx, ch / 2 + 1, cz - cwD / 2, cwW, ch, 0.6);
  addCollider(cx - cwW / 2, ch / 2 + 1, cz, 0.6, ch, cwD);
  addCollider(cx + cwW / 2, ch / 2 + 1, cz, 0.6, ch, cwD);
  const seg = (cwW - 2.8) / 2;
  addCollider(cx - 1.4 - seg / 2, ch / 2 + 1, cz + cwD / 2, seg, ch, 0.6);
  addCollider(cx + 1.4 + seg / 2, ch / 2 + 1, cz + cwD / 2, seg, ch, 0.6);
  return g;
}
// House / cabin / adobe: arched door+windows, pitched or domed roof, porch, chimney.
function house(rng, cx, cz, w, d, h, ry, style) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; scene.add(g);
  const L = new V.GeoBucket(THREE);
  const wall = style === 'pine' ? M.cedar : M.stucco;
  L.add(V.bev(THREE, w + 1.4, 0.55, d + 1.4, 0.09), M.limestone, 0, 0.27, 0);           // foundation
  L.add(V.archWallGeo(THREE, w, h, 0.42, 2.3, 3.3), wall, 0, 0.5, d / 2);
  L.add(V.windowWallGeo(THREE, w, h, 0.42, 2), wall, 0, 0.5, -d / 2);
  L.add(V.windowWallGeo(THREE, d, h, 0.42, 2), wall, -w / 2, 0.5, 0, 0, Math.PI / 2);
  L.add(V.windowWallGeo(THREE, d, h, 0.42, 2), wall, w / 2, 0.5, 0, 0, Math.PI / 2);
  // corner quoins + string course
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    for (let i = 0; i < 4; i++)
      L.add(V.bev(THREE, 0.62, 0.5, 0.62, 0.06), M.limestone, sx * w / 2, 0.85 + i * (h / 4), sz * d / 2);
  L.add(V.bev(THREE, w + 0.5, 0.34, d + 0.5, 0.06), M.travertine, 0, h + 0.55, 0);
  if (style === 'dunes' && rng() < 0.6) {
    L.add(V.domeGeo(THREE, Math.min(w, d) * 0.52, 0.78), M.roofTile, 0, h + 0.7, 0);
    L.add(new THREE.CylinderGeometry(0.09, 0.14, 0.9, 8), M.gilded, 0, h + 0.7 + Math.min(w, d) * 0.42, 0);
    L.add(new THREE.SphereGeometry(0.2, 12, 10), M.gilded, 0, h + 1.05 + Math.min(w, d) * 0.42, 0);
  } else {
    const rh = 1.7 + rng() * 1.1;
    L.add(V.pitchedRoofGeo(THREE, w + 1.7, d + 1.7, rh), M.roofTile, 0, h + 0.7, 0);
    L.add(new THREE.CylinderGeometry(0.17, 0.17, w + 1.5, 10), M.bronze, 0, h + 0.7 + rh, 0, 0, 0, Math.PI / 2);
    for (const sx of [-1, 1]) // gable infill
      L.add(V.pedimentGeo(THREE, d, rh * 0.92, 0.4), wall, sx * (w / 2 - 0.1), h + 0.68, 0, 0, Math.PI / 2);
    // chimney with cap + smoke-dark top
    const chx = w * 0.3;
    L.add(V.bev(THREE, 0.85, 2.1, 0.85, 0.07), M.limestone, chx, h + rh * 0.75, 0);
    L.add(V.bev(THREE, 1.1, 0.24, 1.1, 0.05), M.travertine, chx, h + rh * 0.75 + 1.12, 0);
    L.add(V.bev(THREE, 0.6, 0.3, 0.6, 0.05), M.ironDark, chx, h + rh * 0.75 + 1.3, 0);
  }
  // porch: columns + sloped tile canopy + steps
  for (const sx of [-1, 1])
    L.add(V.columnGeo(THREE, 2.7, false, rng), M.marble, sx * (w / 2 - 1.1), 0.5, d / 2 + 2.1);
  L.add(V.bev(THREE, w - 0.6, 0.24, 2.9, 0.06), M.roofTile, 0, 4.35, d / 2 + 1.25, 0.16);
  L.add(V.stairsGeo(THREE, 3.4, 3, 0.3, 0.8), M.travertine, 0, 0, d / 2 + 2.2);
  L.build(g);
  // door + windows in world space (front face)
  const c = Math.cos(ry), s = Math.sin(ry);
  const wp = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c];
  let [dx, dz] = wp(0, d / 2 + 0.24); doorUnit(dx, dz, ry);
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
  return g;
}
// Round tower: tapered stone, balcony ring, conical roof / lighthouse lamp.
function tower(rng, cx, cz, hgt, lighthouse = false) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); scene.add(g);
  const L = new V.GeoBucket(THREE);
  L.add(new THREE.CylinderGeometry(3.6, 4.3, 1.1, 22), M.limestone, 0, 0.55, 0);
  L.add(new THREE.CylinderGeometry(2.5, 3.4, hgt, 22), lighthouse ? M.stucco : M.limestone, 0, 1 + hgt / 2, 0);
  for (let i = 1; i <= 3; i++) // string-course rings
    L.add(new THREE.TorusGeometry(3.35 - i * 0.28, 0.16, 8, 26), M.travertine, 0, 1 + hgt * i / 4, 0, Math.PI / 2);
  if (lighthouse) for (let i = 0; i < 3; i++)
    L.add(new THREE.CylinderGeometry(3.05 - i * 0.3, 3.2 - i * 0.3, hgt * 0.16, 22, 1, true),
      i % 2 ? M.roofTile : M.marble, 0, 1 + hgt * (0.18 + i * 0.3), 0);
  for (let i = 0; i < 4; i++) { // slit windows spiralling up
    const a = i * 1.7, r = 3.15 - i * 0.18;
    L.add(V.bev(THREE, 0.55, 1.15, 0.18, 0.07), M.glassWarm,
      Math.sin(a) * r, 2.6 + i * hgt / 4.4, Math.cos(a) * r, 0, a);
  }
  const topY = 1 + hgt;
  L.add(new THREE.CylinderGeometry(3.6, 2.9, 0.55, 22), M.travertine, 0, topY + 0.27, 0); // balcony slab
  for (let i = 0; i < 16; i++) { // balusters
    const a = i / 16 * Math.PI * 2;
    L.add(new THREE.CylinderGeometry(0.07, 0.1, 0.85, 8), M.marble, Math.sin(a) * 3.35, topY + 0.95, Math.cos(a) * 3.35);
  }
  L.add(new THREE.TorusGeometry(3.35, 0.09, 8, 36), M.bronze, 0, topY + 1.42, 0, Math.PI / 2);
  if (lighthouse) {
    L.add(new THREE.CylinderGeometry(1.5, 1.7, 2.0, 14), M.ironDark, 0, topY + 1.5, 0);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 14), M.lantern);
    lamp.position.y = topY + 1.55; g.add(lamp); anim.flames.push(lamp);
    const Lgt = new THREE.PointLight(0xffc266, 60, 55, 1.7);
    Lgt.position.y = topY + 1.6; g.add(Lgt); anim.lights.push(Lgt);
    L.add(new THREE.ConeGeometry(2.2, 1.7, 16), M.roofTile, 0, topY + 3.3, 0);
    L.add(new THREE.SphereGeometry(0.24, 12, 10), M.gilded, 0, topY + 4.35, 0);
  } else {
    L.add(new THREE.ConeGeometry(3.7, 3.4, 20), M.roofTile, 0, topY + 2.2, 0);
    L.add(new THREE.CylinderGeometry(0.06, 0.1, 1.5, 8), M.gilded, 0, topY + 4.4, 0);
    L.add(new THREE.SphereGeometry(0.22, 12, 10), M.gilded, 0, topY + 5.2, 0);
  }
  L.add(V.archWallGeo(THREE, 3.4, 3.6, 0.5, 1.9, 3.1), M.limestone, 0, 0, 3.35);
  L.build(g);
  addCollider(cx, hgt / 2, cz, 6.4, hgt + 2, 6.4);
  return g;
}
// Ruins: broken arch wall, fallen fluted columns, rubble.
function ruins(rng, cx, cz, ry) {
  const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; scene.add(g);
  const L = new V.GeoBucket(THREE);
  L.add(V.bev(THREE, 15, 0.5, 11, 0.08), M.travertine, 0, 0.25, 0);
  L.add(V.archWallGeo(THREE, 11, 6.4, 0.55, 3.2, 5.0), M.limestone, 0, 0.5, -3.6);
  L.add(V.archWallGeo(THREE, 8, 4.6, 0.55, 2.4, 3.8), M.stucco, -5.6, 0.5, 0.6, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++)
    L.add(V.columnGeo(THREE, 5.2, i % 2 === 0, rng), M.marble, -4.5 + i * 3, 0.5, 3.4);
  // fallen column drums
  for (let i = 0; i < 5; i++)
    L.add(new THREE.CylinderGeometry(0.5, 0.5, 1.5, 18), M.marble,
      -3 + i * 1.65, 0.52, 6.4 + Math.sin(i * 2.2) * 0.5, 0, rng() * 0.5, Math.PI / 2);
  for (let i = 0; i < 12; i++)
    L.add(V.blobGeo(THREE, 0.35 + rng() * 0.6, (rng() * 999) | 0, 0.42, 1), M.rock,
      (rng() - .5) * 13, 0.35, (rng() - .5) * 9, rng() * 3, rng() * 3, 0, 1, 0.7, 1);
  L.build(g);
  addCollider(cx, 3.4, cz - 3.6, 11, 6.8, 0.8);
  addCollider(cx - 5.6, 2.6, cz + 0.6, 0.8, 5.2, 8);
  return g;
}
// Detailed cover: crate stacks, barrels, sandbag walls, stone blocks.
function cover(rng, x, z) {
  const kind = rng();
  if (kind < 0.38) { // crate stack with battens
    const n = 1 + (rng() * 3 | 0);
    for (let i = 0; i < n; i++) {
      const s = 1.5 - i * 0.28, y = 0.75 + i * 1.28, ry = rng() * 0.7;
      B.add(V.bev(THREE, s * 1.5, 1.45, s * 1.5, 0.06), M.cedar, x, y, z, 0, ry);
      B.add(V.bev(THREE, s * 1.56, 0.2, s * 1.56, 0.04), M.bronze, x, y + 0.55, z, 0, ry);
      B.add(V.bev(THREE, s * 1.56, 0.2, s * 1.56, 0.04), M.bronze, x, y - 0.55, z, 0, ry);
    }
    addCollider(x, n * 0.72, z, 2.3, n * 1.45, 2.3);
  } else if (kind < 0.66) { // barrels cluster
    for (let i = 0; i < 4; i++) {
      const bx = x + (i % 2 - 0.5) * 1.25, bz = z + ((i / 2 | 0) - 0.5) * 1.25;
      B.add(new THREE.CylinderGeometry(0.52, 0.52, 1.45, 16), M.cedar, bx, 0.73, bz);
      B.add(new THREE.TorusGeometry(0.54, 0.045, 6, 18), M.ironDark, bx, 1.18, bz, Math.PI / 2);
      B.add(new THREE.TorusGeometry(0.54, 0.045, 6, 18), M.ironDark, bx, 0.3, bz, Math.PI / 2);
      B.add(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 16), M.travertine, bx, 1.48, bz);
    }
    addCollider(x, 0.75, z, 2.4, 1.5, 2.4);
  } else if (kind < 0.86) { // sandbag wall (capsule rows)
    const ry = rng() * Math.PI, c = Math.cos(ry), s = Math.sin(ry);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      const lx = -2.2 + i * 0.88 + (row % 2) * 0.4;
      B.add(new THREE.CapsuleGeometry(0.3, 0.55, 4, 10), M.sandbag,
        x + lx * c, 0.32 + row * 0.52, z - lx * s, 0, ry, Math.PI / 2);
    }
    addCollider(x, 0.8, z, Math.abs(c) * 5.4 + 1, 1.6, Math.abs(s) * 5.4 + 1);
  } else { // carved stone block + broken column stub
    B.add(V.bev(THREE, 2.6, 1.7, 1.8, 0.09), M.limestone, x, 0.85, z, 0, rng() * 0.6);
    B.add(V.bev(THREE, 2.8, 0.28, 2.0, 0.06), M.bronze, x, 1.82, z, 0, rng() * 0.6);
    B.add(V.columnGeo(THREE, 2.2, true, rng), M.marble, x + 2.1, 0, z + 0.8);
    addCollider(x, 0.95, z, 2.8, 1.9, 2.0);
    addCollider(x + 2.1, 1.1, z + 0.8, 1.1, 2.2, 1.1);
  }
}

// ---------- map assembly ----------
function buildMap(def) {
  scene.clear(); scene.add(camera);
  colliders = []; loot = []; bots = []; anim = freshAnim();
  map = def;
  M = V.makeMaterials(THREE, PALETTES[def.style]);
  B = new V.GeoBucket(THREE);
  scene.background = new THREE.Color(def.sky);
  scene.fog = new THREE.FogExp2(def.fog, 0.00155);
  skyDome(def);
  scene.add(new THREE.HemisphereLight(0xcfe4f4, 0x8a764f, 0.92));
  sunLight = new THREE.DirectionalLight(def.sun, 3.45);
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -95; sunLight.shadow.camera.right = 95;
  sunLight.shadow.camera.top = 95; sunLight.shadow.camera.bottom = -95;
  sunLight.shadow.camera.near = 10; sunLight.shadow.camera.far = 420;
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.5;
  sunLight.shadow.mapSize.set(QUALITY.shadow, QUALITY.shadow);
  scene.add(sunLight); scene.add(sunLight.target);
  const fill = new THREE.DirectionalLight(0xa8c8e8, 0.55);
  fill.position.set(80, 55, 95); scene.add(fill);
  const rng = mulberry(def.id.length * 7919 + def.bounds);
  terrain(def, rng);

  // processional paths: travertine slabs with bronze edge strips
  for (const [, px, pz] of def.pois) {
    const len = Math.hypot(px, pz); if (len < 8) continue;
    const ry = Math.atan2(px, pz);
    B.add(V.bev(THREE, 3.6, 0.12, len, 0.05), M.limestone, px / 2, 0.06, pz / 2, 0, ry);
    const ex = Math.cos(ry) * 1.95, ez = -Math.sin(ry) * 1.95;
    B.add(V.bev(THREE, 0.22, 0.16, len, 0.05), M.bronze, px / 2 + ex, 0.08, pz / 2 + ez, 0, ry);
    B.add(V.bev(THREE, 0.22, 0.16, len, 0.05), M.bronze, px / 2 - ex, 0.08, pz / 2 - ez, 0, ry);
  }
  // central plaza: mosaic medallion + astrolabe altar + braziers
  {
    B.add(new THREE.CylinderGeometry(11, 11.6, 0.24, 36), M.travertine, 0, 0.1, -6);
    B.add(new THREE.CylinderGeometry(8.6, 8.6, 0.3, 36), M.mosaic, 0, 0.14, -6);
    B.add(new THREE.TorusGeometry(8.6, 0.16, 8, 44), M.gilded, 0, 0.3, -6, Math.PI / 2);
    B.add(V.bev(THREE, 3.4, 1.7, 3.4, 0.12), M.marble, 0, 1.05, -13);
    B.add(V.bev(THREE, 3.9, 0.35, 3.9, 0.08), M.bronze, 0, 2.05, -13);
    for (const sx of [-1, 1]) B.add(V.columnGeo(THREE, 3.4, false, rng), M.marble, sx * 3.4, 0.2, -13);
    anim.core = mesh(new THREE.IcosahedronGeometry(0.85, 2), M.sunCore, 0, 5.6, -13, false);
    for (let i = 0; i < 3; i++) {
      const ring = mesh(new THREE.TorusGeometry(1.7 + i * 0.48, 0.07, 10, 48), M.gilded, 0, 5.6, -13, false);
      ring.rotation.set(i * 1.05, i * 0.7, 0); anim.rings.push(ring);
    }
    const L = new THREE.PointLight(0xffb84d, 34, 28, 1.8); L.position.set(0, 5.8, -13);
    scene.add(L); anim.lights.push(L);
    brazier(-5.2, -9.5, true); brazier(5.2, -9.5, false);
    lantern(-9.5, -1, true); lantern(9.5, -1, false);
    addCollider(0, 1.1, -13, 3.8, 2.2, 3.8);
  }
  // reflective pool / lake / oasis with rim, reeds, rocks
  {
    const px = def.style === 'pine' ? -15 : 19, pz = def.style === 'pine' ? 5 : 18;
    const pw = def.style === 'pine' ? 26 : 15, pd = def.style === 'pine' ? 20 : 11;
    B.add(V.bev(THREE, pw + 1.6, 0.34, pd + 1.6, 0.1), M.mosaic, px, 0.05, pz);
    anim.water = waterMesh(pw, pd); anim.water.position.set(px, 0.3, pz); scene.add(anim.water);
    for (const [ox, oz, sx, sz] of [[0, -pd / 2 - 0.5, pw + 2, 0.7], [0, pd / 2 + 0.5, pw + 2, 0.7],
      [-pw / 2 - 0.5, 0, 0.7, pd + 2], [pw / 2 + 0.5, 0, 0.7, pd + 2]]) {
      B.add(V.bev(THREE, sx, 0.65, sz, 0.12), M.marble, px + ox, 0.32, pz + oz);
      addCollider(px + ox, 0.35, pz + oz, sx, 0.7, sz);
    }
    for (let i = 0; i < 26; i++) { // reeds
      const a = rng() * Math.PI * 2;
      const rx = px + Math.cos(a) * (pw / 2 - 0.4), rz = pz + Math.sin(a) * (pd / 2 - 0.4);
      B.add(new THREE.ConeGeometry(0.05, 1.3 + rng() * 0.8, 5), M.olive, rx, 0.8, rz, (rng() - .5) * 0.3, 0, (rng() - .5) * 0.3);
    }
    brazier(px - pw / 2 - 2.4, pz, def.style !== 'pine');
    lantern(px + pw / 2 + 2.2, pz + 2, false);
  }
  // POI buildings: varied architecture per POI, facing centre-ish
  def.pois.forEach(([name, px, pz], i) => {
    const ry = Math.atan2(-px, -pz) + (rng() - .5) * 0.5;
    const snap = Math.round(ry / (Math.PI / 2)) * Math.PI / 2;
    if (i === 2) tower(rng, px, pz, def.style === 'harbor' ? 15 : 12, def.style === 'harbor');
    else if (i === 3 && def.style === 'pine') { /* lake POI: dock + cabin */
      house(rng, px + 16, pz - 8, 11, 9, 4.2, snap, 'pine');
      for (let k = 0; k < 6; k++)
        B.add(V.bev(THREE, 3.2, 0.22, 1.5, 0.05), M.cedar, px + 8 - k * 1.55, 0.55, pz + 3);
      for (let k = 0; k < 5; k++)
        B.add(new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8), M.trunk, px + 8 - k * 1.9, 0.1, pz + 1.8);
    }
    else if (i === 0 || i === 4) temple(rng, px, pz, 15 + rng() * 5, 12 + rng() * 4, 6.4 + rng() * 1.6, snap);
    else if (i === 1 && def.style === 'dunes') ruins(rng, px, pz, snap);
    else if (i === 5) ruins(rng, px, pz, snap);
    else house(rng, px, pz, 12 + rng() * 5, 10 + rng() * 4, 4.4 + rng() * 1.8, snap, def.style);
    // satellite small house / shed
    if (i !== 2 && rng() < 0.85)
      house(rng, px + (rng() < .5 ? -17 : 17), pz + (rng() - .5) * 14, 8.5, 7.5, 3.8, snap + (rng() < .5 ? Math.PI / 2 : 0), def.style);
    lantern(px - 10, pz + 10, false);
    lantern(px + 10, pz + 10, Math.abs(px) + Math.abs(pz) < 65);
    for (let k = 0; k < 4; k++)
      cover(rng, px + (rng() - .5) * 36, pz + (rng() - .5) * 36);
    void name;
  });
  for (let i = 0; i < 34; i++) { // scattered cover
    const a = rng() * Math.PI * 2, r = 22 + rng() * (def.bounds - 30);
    cover(rng, Math.cos(a) * r, Math.sin(a) * r);
  }
  // trees: instanced merged trunk+canopy per kind
  {
    const kinds = def.style === 'pine' ? ['pine', 'pine', 'cypress', 'olive']
      : def.style === 'dunes' ? ['palm', 'olive', 'cypress', 'palm']
      : ['cypress', 'olive', 'cypress', 'pine'];
    const leafMat = { cypress: M.cypress, olive: M.olive, pine: M.pine, palm: M.olive };
    const per = Math.ceil(QUALITY.trees / kinds.length);
    const dummy = new THREE.Object3D();
    kinds.forEach((kind, ki) => {
      const { trunk, leaves } = V.treeGeos(THREE, kind, 1000 + ki * 131 + def.bounds);
      const trunkIM = new THREE.InstancedMesh(trunk, M.trunk, per);
      const leafIM = new THREE.InstancedMesh(leaves, leafMat[kind], per);
      trunkIM.castShadow = leafIM.castShadow = true;
      trunkIM.receiveShadow = leafIM.receiveShadow = true;
      for (let i = 0; i < per; i++) {
        const a = rng() * Math.PI * 2, r = 26 + rng() * (def.bounds - 16);
        const x = Math.cos(a) * r, z = Math.sin(a) * r, s = 0.85 + rng() * 0.65;
        dummy.position.set(x, 0, z); dummy.rotation.y = rng() * Math.PI * 2;
        dummy.scale.setScalar(s); dummy.updateMatrix();
        trunkIM.setMatrixAt(i, dummy.matrix); leafIM.setMatrixAt(i, dummy.matrix);
        addCollider(x, 1.6, z, 0.85, 3.2, 0.85);
      }
      scene.add(trunkIM, leafIM);
    });
  }
  // grass tufts + rocks + flowers, instanced
  {
    const dummy = new THREE.Object3D();
    const grassMat = new THREE.MeshStandardMaterial({ color: def.style === 'dunes' ? 0x9a9a58 : 0x6d8a4a, roughness: 1, flatShading: true });
    const grass = new THREE.InstancedMesh(V.grassGeo(THREE), grassMat, QUALITY.grass);
    for (let i = 0; i < QUALITY.grass; i++) {
      const a = rng() * Math.PI * 2, r = 5 + Math.sqrt(rng()) * (def.bounds - 3);
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      dummy.rotation.y = rng() * 3;
      dummy.scale.setScalar(0.55 + rng() * 0.85);
      dummy.updateMatrix(); grass.setMatrixAt(i, dummy.matrix);
    }
    grass.receiveShadow = true; scene.add(grass);
    const rockIM = new THREE.InstancedMesh(V.blobGeo(THREE, 1, 4242, 0.4, 1), M.rock, 90);
    rockIM.castShadow = rockIM.receiveShadow = true;
    for (let i = 0; i < 90; i++) {
      const a = rng() * Math.PI * 2, r = 14 + rng() * (def.bounds - 8);
      const s = 0.35 + rng() * 1.5;
      dummy.position.set(Math.cos(a) * r, s * 0.32, Math.sin(a) * r);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      dummy.scale.set(s, s * 0.68, s); dummy.updateMatrix();
      rockIM.setMatrixAt(i, dummy.matrix);
      if (s > 1.15) addCollider(dummy.position.x, s * 0.5, dummy.position.z, s * 1.5, s, s * 1.5);
    }
    scene.add(rockIM);
    const flowerMat = new THREE.MeshStandardMaterial({ color: 0xe8b84d, emissive: 0x8a5a10, emissiveIntensity: 0.5, roughness: 0.6 });
    const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.09, 1), flowerMat, 260);
    for (let i = 0; i < 260; i++) {
      const a = rng() * Math.PI * 2, r = 6 + Math.sqrt(rng()) * (def.bounds - 6);
      dummy.position.set(Math.cos(a) * r, 0.32 + rng() * 0.25, Math.sin(a) * r);
      dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.7 + rng());
      dummy.updateMatrix(); flowers.setMatrixAt(i, dummy.matrix);
    }
    scene.add(flowers);
  }
  if (QUALITY.dust > 0) { // floating dust motes
    const N = QUALITY.dust, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = (rng() - .5) * def.bounds * 1.7;
      pos[i * 3 + 1] = 0.4 + rng() * 10; pos[i * 3 + 2] = (rng() - .5) * def.bounds * 1.7; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    anim.dust = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffe8bb, size: 0.13,
      transparent: true, opacity: 0.5, depthWrite: false }));
    scene.add(anim.dust);
  }
  B.build(scene); B = null;
  // loot crates with floating gun + tier beam
  let n = 0;
  for (const [, px, pz] of def.pois) for (let i = 0; i < 4; i++) {
    const a = n * 2.39996, r = 5 + i * 3.2;
    const dist = Math.hypot(px, pz);
    const tier = dist < 35 ? 4 : dist < 70 ? 3 : dist < 100 ? 2 : 1;
    const weapon = [1, 2, 3, 4, 0][n % 5];
    const grp = new THREE.Group();
    grp.position.set(px + Math.cos(a) * r, 0, pz + Math.sin(a) * r);
    grp.add(V.lootCrate(THREE, M, TIER_COLORS[tier]));
    const gun = V.gunModel(THREE, M, WEAPONS[weapon].id, TIER_COLORS[tier]);
    gun.scale.setScalar(0.85); gun.position.y = 1.35; gun.rotation.y = 0.6;
    grp.add(gun);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.45, 5.5, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: TIER_COLORS[tier], transparent: true, opacity: 0.11,
        side: THREE.DoubleSide, depthWrite: false }));
    beam.position.y = 2.75; grp.add(beam);
    scene.add(grp);
    loot.push({ pos: grp.position.clone().setY(0.8), weapon, tier, mesh: grp, gun, taken: false });
    n++;
  }
  // storm ring: animated shader cylinder
  zoneRing = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 42, 72, 1, true),
    new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv=uv; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform float uTime;
        void main(){
          float bands = 0.5+0.5*sin(vUv.x*90.0+uTime*2.2)*sin(vUv.y*16.0-uTime*3.1);
          float a = (1.0-vUv.y)*0.2 + bands*0.045;
          vec3 c = mix(vec3(0.45,0.16,0.85), vec3(0.85,0.4,1.0), bands);
          gl_FragColor = vec4(c, a);
        }` }));
  zoneRing.position.y = 21; scene.add(zoneRing);
  zoneRadius = def.bounds * 1.42;
}
function spawnBot(i) {
  const a = (i + 1) / 9 * Math.PI * 2;
  const chr = V.character(THREE, M, BOT_COLORS[i % BOT_COLORS.length], TIER_COLORS[1 + (i % 4)]);
  const group = chr.root;
  const gun = V.gunModel(THREE, M, WEAPONS[1 + (i % 4)].id, BOT_COLORS[i % BOT_COLORS.length]);
  gun.scale.setScalar(0.92);
  gun.position.set(0.16, 1.42, -0.42); gun.rotation.x = 0.06;
  group.add(gun);
  group.position.set(Math.cos(a) * (map.bounds - 18), 0, Math.sin(a) * (map.bounds - 18));
  scene.add(group);
  return { name: BOT_NAMES[i % BOT_NAMES.length], group, chr, pos: group.position,
    vel: new THREE.Vector3(), yaw: 0, health: 100, shield: 50, alive: true, phase: i * 1.37,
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
  if (matchMedia('(pointer:fine)').matches) renderer.domElement.requestPointerLock()?.catch?.(() => {});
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

// View-model: detailed gun + gloved hands, rebuilt when weapon changes.
const viewGun = new THREE.Group();
let viewGunWeapon = -1, muzzleFlash = null, muzzleLight = null;
function rebuildViewGun() {
  if (viewGunWeapon === player.weapon && M) return;
  viewGunWeapon = player.weapon;
  viewGun.clear();
  if (!M) return;
  const w = WEAPONS[player.weapon];
  const gun = V.gunModel(THREE, M, w.id, w.accent);
  gun.scale.setScalar(w.id === 'sidearm' ? 0.72 : 0.88);
  viewGun.add(gun);
  viewGun.add(V.viewHands(THREE));
  viewGun.userData.sightY = gun.userData.sightY;
  // muzzle flash sprite + light
  const flashTex = V.cloudTexture(THREE, 5);
  muzzleFlash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xffc266,
    transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  muzzleFlash.scale.set(0.42, 0.42, 1);
  muzzleFlash.position.copy(gun.userData.muzzle);
  viewGun.add(muzzleFlash);
  muzzleLight = new THREE.PointLight(0xffa845, 0, 9, 1.8);
  muzzleLight.position.copy(gun.userData.muzzle);
  viewGun.add(muzzleLight);
}
viewGun.position.set(0.24, -0.2, -0.58);
camera.add(viewGun); scene.add(camera);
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
  if (muzzleFlash) { muzzleFlash.material.opacity = 0.95; muzzleFlash.material.rotation = Math.random() * 6.28; }
  if (muzzleLight) muzzleLight.intensity = 14;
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
buildMap(MAPS.find(m => m.id === (shotMap || playMap)) || MAPS[0]); // menu backdrop
for (const btn of document.querySelectorAll('[data-q]')) {
  if (btn.dataset.q === qLevel) btn.classList.add('sel');
  btn.onclick = () => { localStorage.setItem('helios-q', btn.dataset.q);
    location.search = `?q=${btn.dataset.q}`; };
}
if (shotMap) {
  for (let i = 0; i < 3; i++) {
    const b = spawnBot(i);
    b.group.position.set(6 - i * 5.5, 0.25, 6 + (i % 2) * 4);
    b.group.rotation.y = 2.5 - i * 0.35;
    V.animateCharacter(b.chr, 1.1 + i * 0.7, 5.5, b.phase);
    bots.push(b);
  }
  $('menu').style.display = 'none';
  for (const el of document.querySelectorAll('.hud')) el.style.display = 'none';
}
if (playMap) { const def = MAPS.find(m => m.id === playMap); if (def) startMatch(def); }
let framesRendered = 0;

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  if (++framesRendered === 12) window.__ready = true;
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  for (const l of loot) if (!l.taken) { l.gun.rotation.y = t * 1.6; l.gun.position.y = 1.35 + Math.sin(t * 2.4 + l.pos.x) * 0.12; }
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
  if (anim.water) anim.water.material.uniforms.uTime.value = t;
  if (zoneRing) zoneRing.material.uniforms.uTime.value = t;
  for (const c of anim.clouds) { c.position.x += c.userData.speed * dt; if (c.position.x > 700) c.position.x = -700; }
  if (muzzleFlash) muzzleFlash.material.opacity = Math.max(0, muzzleFlash.material.opacity - dt * 14);
  if (muzzleLight) muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 160);
  rebuildViewGun();

  if (!playing) { // menu orbit / screenshot pose
    if (shotMap) {
      camera.position.set(31, 10.5, 30);
      camera.lookAt(-3, 3.8, -13);
    } else {
      const a = t * 0.06, r = map.bounds * 1.15;
      camera.position.set(Math.sin(a) * r, map.bounds * 0.55, Math.cos(a) * r);
      camera.lookAt(0, 4, 0);
    }
    viewGun.visible = false;
    if (zoneRing) zoneRing.visible = false;
    if (sunLight) { sunLight.position.set(-95, 105, -60); sunLight.target.position.set(0, 0, 0); }
    if (gradePass) gradePass.uniforms.uTime.value = t;
    (composer || renderer).render(scene, camera); return;
  }
  viewGun.visible = player.alive;
  if (zoneRing) zoneRing.visible = true;
  if (sunLight) {
    const tx = Math.round(player.pos.x / 4) * 4, tz = Math.round(player.pos.z / 4) * 4;
    sunLight.position.set(tx - 95, 105, tz - 60);
    sunLight.target.position.set(tx, 0, tz);
  }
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
    V.animateCharacter(b.chr, t, Math.hypot(b.vel.x, b.vel.z), b.phase);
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
  viewGun.position.y += ((ads ? -(viewGun.userData.sightY || 0.18) : -0.2) - viewGun.position.y) * Math.min(1, dt * 12);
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
  if (gradePass) gradePass.uniforms.uTime.value = t;
  (composer || renderer).render(scene, camera);
}
animate();
