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
  { id: 'neon_harbor', name: 'Neon Harbor', desc: 'Container maze, warehouses, lighthouse', sky: 0x2a3d66, fog: 0x2a3d66, ground: 0x3d4a5c, box: [0x5a7396, 0x19e6d9, 0x8090a8], bounds: 120,
    pois: [['Container Yard', -55, -45], ['Warehouse Row', 45, -55], ['Lighthouse Point', 0, 70], ['Harbor Market', 0, 0], ['Dry Dock', -70, 45], ['Ferry Terminal', 70, 40]] },
  { id: 'pinepeak_valley', name: 'Pinepeak Valley', desc: 'Cabins, sawmill, watchtower', sky: 0x9fd4ff, fog: 0xbfe3ff, ground: 0x5d8a4a, box: [0x8c6140, 0x6b4a2f, 0x80858c], bounds: 130,
    pois: [['Sawmill', -50, -40], ['Cabin Village', 45, -45], ['Watchtower Ridge', 0, 65], ['Frozen Lake', -15, 5], ['Ranger Station', 65, 45], ['Quarry', -75, 50]] },
  { id: 'sunspire_dunes', name: 'Sunspire Dunes', desc: 'Oasis town, ruins, spire tower', sky: 0xffb37a, fog: 0xffc490, ground: 0xd9ad6b, box: [0xd9ad6b, 0xbf6b4d, 0xc49a5e], bounds: 125,
    pois: [['Oasis Town', 0, -10], ['Sunspire Ruins', -60, -55], ['Canyon Gate', 60, -50], ['Market Bazaar', 45, 35], ['Spire Tower', 0, 72], ['Caravan Camp', -65, 45]] },
];
const BOT_NAMES = ['Vex', 'Nova', 'Rook', 'Juno', 'Kade', 'Mira', 'Onyx', 'Sable', 'Talon', 'Ivy', 'Dax', 'Luna'];
const BOT_COLORS = [0xf25959, 0x59a6ff, 0x73f273, 0xffbf40, 0xd973ff, 0x4df2e6, 0xff8c40, 0xe6e6f2];
const TIER_COLORS = [0, 0x73f273, 0x408cff, 0xb859ff, 0xffc726];

// Deterministic RNG so every client builds the identical map.
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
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

function addBox(cx, cy, cz, sx, sy, sz, color, collide = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
  mesh.position.set(cx, cy, cz); mesh.castShadow = true; mesh.receiveShadow = true;
  scene.add(mesh);
  if (collide) colliders.push({ min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
    max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2), mesh });
  return mesh;
}
function building(rng, cx, cz, w, d, h, color) {
  const t = 0.4, seg = (w - 2) / 2;
  addBox(cx, h / 2, cz - d / 2, w, h, t, color);
  addBox(cx + w / 2, h / 2, cz, t, h, d, color);
  addBox(cx - w / 2, h / 2, cz, t, h, d, color);
  addBox(cx - 1 - seg / 2, h / 2, cz + d / 2, seg, h, t, color);   // door gap
  addBox(cx + 1 + seg / 2, h / 2, cz + d / 2, seg, h, t, color);
  addBox(cx, h + 0.2, cz, w + 0.6, 0.4, d + 0.6, color);
  void rng;
}
function buildMap(def) {
  scene.clear(); colliders = []; loot = []; bots = [];
  map = def;
  scene.background = new THREE.Color(def.sky);
  scene.fog = new THREE.Fog(def.fog, 90, 420);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 0.9));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
  sun.position.set(80, 140, 40); sun.castShadow = true;
  sun.shadow.camera.left = -160; sun.shadow.camera.right = 160;
  sun.shadow.camera.top = 160; sun.shadow.camera.bottom = -160;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(def.bounds * 2.6, def.bounds * 2.6),
    new THREE.MeshStandardMaterial({ color: def.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const rng = mulberry(def.id.length * 7919 + def.bounds);
  for (const [, px, pz] of def.pois) {
    building(rng, px, pz, 14 + rng() * 12, 12 + rng() * 8, 4.5 + rng() * 3.5, def.box[Math.floor(rng() * 3)]);
    // POI beacon
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 16, 8),
      new THREE.MeshBasicMaterial({ color: 0x33e6ff, transparent: true, opacity: 0.55 }));
    beacon.position.set(px, 8, pz); scene.add(beacon);
    for (let i = 0; i < 5; i++) addBox(px + (rng() - 0.5) * 34, 1, pz + (rng() - 0.5) * 34,
      2 + rng() * 3, 2, 2 + rng() * 3, def.box[Math.floor(rng() * 3)]);
  }
  for (let i = 0; i < 46; i++) {  // scattered cover
    const a = rng() * Math.PI * 2, r = 18 + rng() * (def.bounds - 24);
    addBox(Math.cos(a) * r, 0.8 + rng(), Math.sin(a) * r, 2 + rng() * 5, 1.6 + rng() * 2.4,
      2 + rng() * 5, def.box[Math.floor(rng() * 3)]);
  }
  // Tower at last POI with stepped ramp.
  const [, tx, tz] = def.pois[2];
  addBox(tx, 6, tz + 14, 5, 12, 5, def.box[1]);
  addBox(tx, 12.25, tz + 14, 8, 0.5, 8, def.box[1]);
  for (let i = 0; i < 5; i++) addBox(tx, (12 * (i + 1) / 5) / 2, tz + 18.5 + (4 - i) * 1.6, 3, 12 * (i + 1) / 5, 1.6, def.box[0]);

  // Loot near POIs, tiers rise toward centre.
  let n = 0;
  for (const [, px, pz] of def.pois) for (let i = 0; i < 4; i++) {
    const a = n * 2.39996, r = 4 + i * 3;
    const dist = Math.hypot(px, pz);
    const tier = dist < 35 ? 4 : dist < 70 ? 3 : dist < 100 ? 2 : 1;
    const weapon = [1, 2, 3, 4, 0][n % 5];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.55),
      new THREE.MeshBasicMaterial({ color: TIER_COLORS[tier] }));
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
  head.position.y = 1.62; group.add(head);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.85),
    new THREE.MeshStandardMaterial({ color: 0x22242e }));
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
    new THREE.MeshStandardMaterial({ color: 0x2e3342, roughness: 0.5 }));
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.4),
    new THREE.MeshStandardMaterial({ color: 0xe6b34d, roughness: 0.35, metalness: 0.6 }));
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
