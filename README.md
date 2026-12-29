# Helios FPS — Web

A zero-build-step, browser-native battle-royale & ranked duel FPS powered by **Three.js ES modules**, **WebGL**, **WebAudio synthesis**, and a **pure Node.js RFC 6455 WebSocket multiplayer server** (no `npm install`, no bundler, no external audio files).

## Quick Start (Multiplayer With Friends)

Double-click **`start_server.bat`** (Windows), or run:

```bash
node server/server.js
# Default port 8080 (override with: node server/server.js --port 9000)
```

The server prints your local and LAN invite URLs on startup:
- **You:** `http://localhost:8080`
- **Friends on the same Wi-Fi/LAN:** `http://<your-lan-ip>:8080`
- **Online friends:** forward TCP port `8080` on your router or share via a tunnel (e.g. `cloudflared tunnel --url http://localhost:8080`, or deploy `server/server.js` to any Node 18+ host).

Click **PARTY → Create Room** to get a **4-letter room code** and a one-click **`?room=CODE`** invite link. Friends click the link, hit **Ready Up**, and drop right in!

### Static / Offline Ranked Mode

If you open the site from any static host (e.g. GitHub Pages or `python -m http.server 8080`) without the Node server running, `src/net.js` automatically falls back to **Offline Ranked Mode** against ELO-scaled bots — full progression, locker, and match loop still work!

## Game Modes

- **Solo BR (`br`)** — 12-player shrinking-storm battle royale (optional Ranked Bot backfill).
- **Duos / Squads (`duos`)** — Team battle royale with friendly fire off, 3D pings, and Spectate Friend.
- **1v1 Ranked Duel (`duel`)** — Tight fast-closing storm duel built for quick friend rivalries and big ELO swings.
- **FFA Arena (`ffa`)** — First to 10 eliminations (or top kills after 3 minutes) with instant respawns.

## MCPVP-Style Rank Ladder (`ST6` → `HT1`)

12 competitive tiers tracked locally (`localStorage`) and authoritatively on the multiplayer server (`server/data/leaderboard.json`):

| Tier | Min ELO | Name |
| --- | ---: | --- |
| `ST6` | 0 | Starter 6 |
| `HT6` | 200 | High Tier 6 |
| `LT5` | 400 | Low Tier 5 |
| `HT5` | 650 | High Tier 5 |
| `LT4` | 900 | Low Tier 4 |
| `HT4` | 1200 | High Tier 4 |
| `LT3` | 1500 | Low Tier 3 |
| `HT3` | 1850 | High Tier 3 |
| `LT2` | 2200 | Low Tier 2 |
| `HT2` | 2600 | High Tier 2 |
| `LT1` | 3000 | Low Tier 1 |
| `HT1` | 3500 | High Tier 1 |

## Controls

- **PC:** `WASD` move, Mouse look (click to lock pointer), `Shift` sprint, `Space` jump, `Ctrl`/`C` crouch/slide, `LMB` fire, `RMB` ADS, `R` reload, `E` loot/interact, `1–5` weapons & consumables, `Z` / `MMB` 3D Ping marker, `B` Quick-Chat / Emote wheel, `M` / `Esc` menu.
- **Controller:** Sticks move/look, `RT` fire, `LT` ADS, `A` jump, `B` crouch, stick-click sprint.
- **Mobile:** Left thumbstick, drag right side to aim, touch `FIRE / JUMP / ADS / RELOAD` buttons.

## Maps & URL Flags

- **Maps:** `neon_harbor`, `pinepeak_valley`, `sunspire_dunes`.
- **URL flags:**
  - `?room=ABCD` — auto-join a friend's room code.
  - `?server=ws://host:port/ws` — connect to a custom multiplayer server.
  - `?q=low|medium|high` — override graphics quality preset.
  - `?play=<map_id>` — drop directly into a match.
  - `?shot=<map_id>` — scenic camera pose for visual captures.

## Project Structure

- `index.html`, `src/ui.css`, `src/ui.js` — Fortnite-inspired lobby, HUD, compass, minimap, locker, ranked ladder, party UI.
- `src/game.js` — Main Three.js game loop, physics/collision, weapon/loot/storm systems, lobby stage, multiplayer sync.
- `src/visuals.js` — Procedural PBR textures, shader sky/clouds, water, hex storm wall, articulated characters & weapon viewmodels.
- `src/ranks.js` — 12-tier `ST6` → `HT1` ladder, ELO math, profile persistence.
- `src/audio.js` — Pure WebAudio API procedural SFX synthesizer.
- `src/net.js` — WebSocket client with RTT ping, interpolation buffer, and offline fallback.
- `server/server.js` — Zero-dependency HTTP static + RFC 6455 WebSocket server + persistent leaderboard.
- `start_server.bat` — One-click Windows server launcher.

## REST API (Built-In)

- `GET /api/health` — Server status, active rooms/players, tick rate, uptime.
- `GET /api/leaderboard` — Top 50 ranked players with ELO, tier, wins, K/D.
