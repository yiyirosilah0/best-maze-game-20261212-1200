# Lanterndeep — The Sunken Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/yiyirosilah0/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/yiyirosilah0/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A maze game about one lantern and a flooded ruin. You are the keeper:
dive depth after depth through sunken halls, gather the **sun shards**
that seal each gate, and reach the way out before your **lantern oil**
runs dry and the **gloom wisps** drink the light.

Every depth is a fresh maze from a different carver — river halls
(recursive backtracker), a drowned grid (randomized Prim), then the true
dark (Wilson's algorithm) — braided with more loops, more wisps, thicker
darkness and a fourth shard as you descend. The map fills only where
your light has been. Every run is timed, every step counted, and every
wrong turn costs oil.

## How to play

Open `game/index.html` in desktop Chrome — no build step, no network,
every sound synthesized live. Or serve it: `node serve.ts`, then visit
http://localhost:8077/game/

- **WASD / arrow keys** — walk the flooded halls
- **Mouse click / tap** — walk to that spot, path drawn in gold
- **Shift** — dash (drains stamina, burns oil faster)
- **Space** — drop a glow marker to mark a junction
- **E / right-click** — sonar pulse: reveals the map and the gate's
  bearing, costs oil, and wakes nearby wisps
- **M** — the explored map, full screen
- **P / Esc** pause · **R** restart depth · **N** mute

Touch works too: drag for a floating joystick, tap to walk there.

## What is in the water

- **Sun shards** hide in far dead ends; the gate stays chained until
  every shard is gathered, and its sockets show your progress.
- **Gloom wisps** patrol, see down straight corridors, and hunt. A touch
  costs a heart, spills oil, and knocks you back.
- **Oil flasks** reward side passages. Sonar and dashing spend the same
  oil your light lives on, so tools change the route you dare to take.
- **Score** pays for shards, speed, leftover oil and depth. Three
  difficulties: Calm Water, Standard, The Deep.

## Layout

- `game/` — the playable game, static files, no dependencies
  - `game/src/maze.js` — three maze carvers, braiding, A*, line of sight
  - `game/src/world.js` — levels, keeper, wisps, oil, scoring, rules
  - `game/src/render.js` — flooded stone, lantern darkness, the gate
  - `game/src/hud.js` — timer, steps, minimap, panels and buttons
  - `game/src/input.js` — keyboard, mouse and touch, one intent object
  - `game/src/audio.js` — WebAudio synthesis: drips, sonar, shard chimes
  - `game/src/rng.js` — seeded randomness, reproducible descents
  - `game/src/main.js` — boot, frame loop, screens, screenshot scenes
- `main.ts` — hands the entry in (copies `game/` + `screenshots/`,
  writes `dossier.json` with the kit library)
- `vendor/makefun-game.ts` — the kit library, copied unchanged
- `screenshots/` — four real renders of the game
- `serve.ts` — local play-test server

Built for the make.fun bounty
[Make the best maze game](https://make.fun/bounty/best-maze-game-20261212-1200).
MIT licensed; see `LICENSE`.
