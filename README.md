# Helios FPS — Web

Playable browser version of the Helios Engine FPS: 3 original
battle-royale-style maps (Neon Harbor, Pinepeak Valley, Sunspire Dunes),
5 hitscan weapons, loot tiers, shrinking storm zone, bots, health/shield,
killfeed — on PC (WASD + mouse), controller, and mobile touch.

No build step. Serve the folder and open it:

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

Three.js loads from CDN (`unpkg.com/three@0.160.0`) via an import map in
`index.html`; everything else is `src/game.js`.

## Controls

- **Map select:** click a map (orbit preview behind the menu)
- **PC:** WASD move, mouse look (click locks pointer), Shift sprint,
  Space jump, Ctrl crouch, LMB fire, RMB ADS, R reload, E loot,
  1–5 weapons, M back to menu
- **Controller:** sticks move/look, RT fire, LT ADS, A jump, B crouch,
  stick-click sprint
- **Mobile:** left thumbstick, drag right side to aim, FIRE/JUMP/ADS/RELOAD
  buttons

## Relationship to Helios Engine

The native game lives in `helios-engine` (`--fps` mode; core in
`src/systems/fps.*`, session in `fps_game.*`). This web version mirrors its
design/data in Three.js so it runs anywhere with a link. See
`docs/PLAN.md` for the multiplayer-server and WASM options and the
publishing checklist. **Not published yet** — repo creation/hosting needs
Elijah's approval.

## Visuals & quality

Procedural PBR kit (`src/visuals.js`) matching the Helios demo look:
normal-mapped marble/limestone/stucco/roof-tile/cedar textures, fluted
columns, arched walls, pediments, domes, heightmap terrain with rim hills
and snow-capped mountains, instanced trees/grass/rocks, shader water and
sky with drifting clouds, articulated bot characters, detailed gun models
with gloved hands, muzzle flash, bloom + warm grade post.

Graphics quality: menu buttons or `?q=low|medium|high` (default medium on
touch devices, high on desktop). Low disables bloom and cuts
grass/trees/clouds for weak phones. `?shot=<map_id>` renders a scenic
screenshot pose; `?play=<map_id>` drops straight into a match.
