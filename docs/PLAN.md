# Helios FPS Web — plan

## Goal

A link Elijah can send friends: open in a browser (PC/mobile/controller),
pick a map, drop in. Later: real multiplayer lobbies.

## Options considered

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **Three.js port** (this repo) | Runs everywhere today, no build step, tiny, easy hosting (GitHub Pages), touch/gamepad via web APIs | Second implementation to keep in sync with C++ core; visuals simpler than Vulkan RT | **Now** |
| **WASM port of Helios** (Emscripten + WebGPU/WebGL) | One codebase, real engine | Helios is Vulkan 1.3 + Jolt + Luau + MSVC/Windows; porting renderer to WebGPU is weeks of work, big download, mobile perf risk | Later, if engine grows a WebGPU backend |
| Unity/Godot web export | Mature web FPS templates | Throws away Helios work, heavy downloads | No |

Decision: Three.js now; keep game data/design mirrored with the C++ core
(weapons/maps/zone numbers) so the two stay recognisably the same game.

## Current state (this repo)

- `index.html` + `src/game.js`: map select with orbit preview, 3 maps
  (seeded generation, POI buildings/beacons, cover, tower), player
  controller with AABB collision, 5 weapons, loot tiers, storm ring,
  8 bots (loot/zone/strafe/shoot), HUD/killfeed/hitmarker/damage flash,
  tracers, view-model, ADS FOV, gamepad + touch input.
- Verified: `node --check src/game.js`. Needs a real browser playtest
  (pointer lock, mobile layout, FPS on Elijah's devices).

## Next steps

1. **Browser playtest** on PC + iPad; tune bot difficulty/sensitivity.
2. **Publish** (needs Elijah approval + approval cards): create GitHub
   repo `helios-fps-web`, push, enable GitHub Pages, send link.
   Alternative hosts: Cloudflare Pages / Vercel (also need account OK).
3. **Multiplayer**: authoritative server reusing the C++ protocol design
   (`fps.*` binary Input/Snapshot packets) — Node `ws` server running the
   same tick logic in JS, or compile `fps.cpp` to WASM for the server.
   Lobby + map voting already designed in the core. Interest management
   and lag compensation after basic sync works.
4. **Polish**: sound (WebAudio synth shots/hits), settings (sensitivity,
   quality), PWA install, shareable lobby links (`?map=neon_harbor`).
5. **Sync discipline**: when weapons/maps change in helios-engine, mirror
   the numbers here (single `WEAPONS`/`MAPS` tables at top of game.js).

## Publishing checklist (do not run without approval)

- [ ] Elijah approves creating the GitHub repo + Pages site
- [ ] `gh repo create helios-fps-web --public --source . --push`
- [ ] Enable Pages (main branch, root) — or Cloudflare/Vercel project
- [ ] Open the live URL on PC + iPad, play a full match
- [ ] Send Elijah the link; only share wider if he says so
