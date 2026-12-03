# Velocity Circuit

[![Make the best racing game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/indra260/velocity-circuit-racing/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/indra260/velocity-circuit-racing/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A complete top-down circuit racer, built for the [Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000) bounty on make.fun. Open `game/index.html` in a desktop browser — no network, no install, just race.

## The race

Four cars, three laps, one circuit with a personality. The main straight has a kink that punishes a flat-out line, the top straight flicks through a **chicane**, the left side dives into **the Boot** — a tight hairpin where braking early is the only way to carry speed out — and the fast right-hand side rewards commitment. You start at the back of the grid against three rivals — Mira, Juno and Kip — each with their own pace, racing line and car silhouette. A tight rubber-band keeps the pack honest, so the fight stays close all three laps.

**v3 (3 Dec 2026, after round 2 ranked #1729 of 5,516):** the player car is a touch quicker on the straights than the fastest rival, so a committed driver can fight from last on the grid to the win — verified headless, a clean drive wins in 0:19.990 with best lap 0:06.299 and the whole field inside 1.2 seconds. The circuit name painted on the main straight now sits on a clean asphalt slab instead of being struck through by the centre dashes. All four screenshots are re-shot from real races: the cover shows the player leading the pack across the line into lap 2, the Boot shows the field nose-to-tail through the hairpin, and the results screen shows a win.

## How it plays

- **Drive:** Arrow keys or WASD — up/W accelerates, down/S brakes and reverses, left/right steers.
- **Start:** a 3-2-1-GO countdown under start lights, with the cars locked on the grid under the VELOCITY CIRCUIT gantry.
- **Drift:** steer hard at speed and the rear steps out — skid marks, tyre smoke and a DRIFT! callout show it, and speed lines streak in at the top end, so the fast way round is to brake before the corner, not in it.
- **Off track:** the grass caps your speed hard, so running wide costs real time.
- **HUD:** lap counter, position, speed in km/h, current / last / best lap times, a race progress bar, and a live minimap of the whole circuit with every car on it. The HUD sits at the screen edges and never covers the road. The zoomed chase camera keeps the cars big and the pack in frame.
- **Trackside:** red/white curbs on every tight corner, tyre stacks guarding the hairpin, trees, and grandstands along the main straight.
- **Finish:** a results screen with the full standings, total times and best laps. Press **R** to race again. Running wide at the last corner still counts the lap as long as you are near the road, and a car that somehow leaves the world is put back on the nearest piece of it.

## Structure

- `main.ts` — Node 22 (stdlib only) entry point: copies `game/` and `screenshots/` to the output directory and writes `dossier.json` via the vendored make.fun library.
- `vendor/makefun-game.ts` — the kit's dossier library, unmodified.
- `game/index.html` — the page; loads `style.css` and the modules below, nothing else.
- `game/src/main.js` — bootstrap; exposes a read-only `window.__race` handle for tests.
- `game/src/game.js` — race state machine: countdown, laps, positions, timing, results, off-world recovery.
- `game/src/track.js` — the circuit: a closed Catmull-Rom spline, centreline samples, curvature, nearest-point lookup, smoothed turn rate ahead.
- `game/src/view.js` — view constants: screen size and the chase-camera zoom the renderer and race loop share.
- `game/src/physics.js` — arcade car physics: acceleration, braking, drift, off-track drag, car-to-car contact.
- `game/src/ai.js` — the three rivals: racing-line following, corner braking from the smoothed turn rate, rubber-banding.
- `game/src/render.js` — all canvas drawing: road, curbs, checkered start line, cars, skid marks, HUD, minimap, overlays.
- `game/src/audio.js` — synthesized WebAudio engine hum, skid hiss and countdown beeps; no audio files.
- `game/style.css` — page chrome only.
- `screenshots/` — real renders of the game running in a headless browser.

## Build the dossier locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Run it twice and the output is byte-identical.

## License

MIT — see [LICENSE](LICENSE).
