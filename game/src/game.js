// Velocity Circuit — race logic: state machine, laps, positions, timing, camera.
// The race is 3 laps, 4 cars. A lap counts when the car crosses the start/finish line
// having covered the full circuit; cutting the Boot does not shortcut a lap, because
// progress is measured along the centreline the car actually travelled.

import { buildTrack } from './track.js';
import { makeCar, stepCar, separateCars } from './physics.js';
import { AI_DEFS, driveAi } from './ai.js';
import { render } from './render.js';
import { makeAudio } from './audio.js';
import { CAMERA_ZOOM, VIEW_H, VIEW_W } from './view.js';

export const TOTAL_LAPS = 3;
const COUNTDOWN_MS = 3000;

const PLAYER_DEF = { name: 'YOU', color: '#ff4d2e', dark: '#8f1d08', topSpeed: 552, accel: 486, grip: 1, isPlayer: true };
// The player car is a touch quicker than the fastest rival on the straights
// (MIRA 540) so a committed driver can fight from the back of the grid to a
// win; the rivals still match it through the corners, and the rubber-band
// keeps the pack within reach either way, so the race stays a race.
// Verified 3 Des 2026 (headless autopilot, same inputs a player can make):
// win 0:19.990, best lap 0:06.299, field within 1.2 s — the edge is real
// but small, and a sloppy lap still loses (P3/P4 in the same session).

export function createGame(canvas) {
  const ctx = canvas.getContext('2d');
  const track = buildTrack();
  const audio = makeAudio();
  const keys = new Set();
  const state = {
    phase: 'title', // title | countdown | racing | finished
    lap: 1,
    totalLaps: TOTAL_LAPS,
    position: 4,
    lapTimes: [],
    bestLap: null,
    currentLapTime: 0,
    raceTime: 0,
    countdownText: '3',
    banner: '',
    playerWon: false,
    results: [],
    player: null,
    cars: [],
    skids: [],
    smoke: [],
  };
  const camera = { x: 0, y: 0 };
  let countdownLeft = COUNTDOWN_MS;
  let lastCount = 4;
  let lapStartTime = 0;
  let bannerUntil = 0;
  let lastTime = 0;

  function gridSpot(index) {
    // Staggered grid behind the line: player last, rivals ahead.
    const base = track.pointAt(-26 - index * 34);
    const nx = -Math.sin(base.angle);
    const ny = Math.cos(base.angle);
    const side = index % 2 === 0 ? -18 : 18;
    return { x: base.x + nx * side, y: base.y + ny * side, angle: base.angle };
  }

  function resetRace() {
    state.cars = [];
    state.skids = [];
    state.smoke = [];
    state.lap = 1;
    state.position = 4;
    state.lapTimes = [];
    state.bestLap = null;
    state.currentLapTime = 0;
    state.raceTime = 0;
    state.banner = '';
    state.results = [];
    state.playerWon = false;
    lapStartTime = 0;
    const defs = [PLAYER_DEF, ...AI_DEFS];
    // Player starts at the back of the grid (index 3) so there is a race to win.
    const order = [AI_DEFS[0], AI_DEFS[1], AI_DEFS[2], PLAYER_DEF];
    order.forEach((def, i) => {
      const spot = gridSpot(i);
      const car = makeCar(spot.x, spot.y, spot.angle, def);
      car.progress = 0;
      car.lap = 1;
      car.finished = false;
      car.finishTime = null;
      car.lapStart = 0;
      car.distSinceLine = 0; // distance covered since the last line crossing
      car.lapTimes = [];
      car.bestLap = null;
      state.cars.push(car);
      if (def.isPlayer) state.player = car;
    });
    state.cars.forEach((car) => {
      const near = track.nearest(car.x, car.y);
      car.s = near.s;
      car.progress = near.s - track.length; // grid sits just before the line
    });
    camera.x = state.player.x;
    camera.y = state.player.y;
  }

  function totalProgress(car) {
    // Laps completed * length + distance along the current lap, so positions stay
    // meaningful even when a car is a lap down.
    const lapDist = car.progress >= 0 ? car.progress : 0;
    return (car.lap - 1) * track.length + lapDist;
  }

  /** Wrap a centreline delta into (-length/2, length/2] so a line crossing reads as a small step. */
  function wrapDelta(d) {
    if (d > -track.length / 2 && d < track.length / 2) return d;
    return d > 0 ? d - track.length : d + track.length;
  }

  function updatePositions() {
    const ranked = [...state.cars].sort((a, b) => totalProgress(b) - totalProgress(a));
    ranked.forEach((car, i) => {
      car.place = i + 1;
    });
    state.position = state.player.place;
  }

  function crossLine(car, prevS, now) {
    // The start/finish line is at s = 0; a crossing is a wrap from near the end
    // of the lap back to near the start, with the car actually near the road.
    // "Near the road" is deliberately forgiving (within 130 px of the
    // centreline): a car that runs wide through the last corner still
    // completed the lap, and losing a whole lap for clipping the grass at the
    // line would be a harsher penalty than the corner-cutting this guards
    // against. Only a car deep in the infield, far from any road, is ignored.
    const wrapped = prevS > track.length * 0.85 && car.s < track.length * 0.15;
    if (!wrapped || car.dist > 130) return;
    if (car.lap > TOTAL_LAPS) return;
    // The grid sits just behind the line, so the first crossing a car makes is
    // the start of lap 1, not the end of one: it starts the lap clock and counts
    // nothing. Only a crossing after a near-full lap completes a lap.
    if (car.distSinceLine < track.length * 0.5) {
      car.lapStart = now;
      car.distSinceLine = 0;
      if (car.isPlayer) {
        lapStartTime = now;
        state.currentLapTime = 0;
      }
      return;
    }
    const lapTime = now - car.lapStart;
    car.lapTimes.push(lapTime);
    if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap += 1;
    car.lapStart = now;
    car.distSinceLine = 0;
    car.progress = 0;
    if (car.isPlayer) {
      state.lap = Math.min(car.lap, TOTAL_LAPS);
      state.lapTimes = [...car.lapTimes];
      state.bestLap = car.bestLap;
      state.currentLapTime = 0;
      lapStartTime = now;
      if (car.lap === TOTAL_LAPS) {
        state.banner = 'FINAL LAP';
        bannerUntil = now + 2500;
      }
    }
    if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = now;
      if (car.isPlayer) audio.finishBeep();
    }
  }

  function finishRace() {
    state.phase = 'finished';
    state.results = [...state.cars]
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return totalProgress(b) - totalProgress(a);
      })
      .map((car) => ({
        name: car.name,
        isPlayer: car.isPlayer,
        totalTime: car.finishTime ?? state.raceTime,
        bestLap: car.bestLap,
      }));
    state.playerWon = state.results[0].isPlayer;
    state.position = state.results.findIndex((r) => r.isPlayer) + 1;
    updateStatus();
  }

  function updateStatus() {
    const el = document.getElementById('status');
    if (!el) return;
    if (state.phase === 'racing') {
      el.textContent = `Lap ${state.lap} of ${TOTAL_LAPS}, position ${state.position} of 4, speed ${Math.round(Math.abs(state.player.speed) * 0.42)} kilometres per hour.`;
    } else if (state.phase === 'finished') {
      el.textContent = `Race over. You finished position ${state.position} of 4. Press R to race again.`;
    } else {
      el.textContent = 'Velocity Circuit. Press Enter to race.';
    }
  }

  function step(dt, now) {
    if (state.phase === 'countdown') {
      countdownLeft -= dt * 1000;
      const shown = Math.ceil(countdownLeft / 1000);
      if (shown !== lastCount) {
        lastCount = shown;
        state.countdownText = shown > 0 ? String(shown) : 'GO!';
        audio.countBeep(shown <= 0);
      }
      if (countdownLeft <= -650) {
        state.phase = 'racing';
        state.countdownText = '';
        state.raceTime = 0;
        lapStartTime = 0;
        state.cars.forEach((car) => {
          car.lapStart = 0;
        });
      }
      return;
    }
    if (state.phase !== 'racing') return;

    state.raceTime += dt * 1000;
    state.currentLapTime = state.raceTime - lapStartTime;
    if (state.banner && state.raceTime > bannerUntil) state.banner = '';

    // Player input: arrows or WASD; up/W accelerates, down/S brakes/reverses.
    const up = keys.has('ArrowUp') || keys.has('KeyW');
    const down = keys.has('ArrowDown') || keys.has('KeyS');
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    const playerInput = {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
    };
    const p = state.player;
    const prevS = p.s;
    stepCar(p, playerInput, dt, track);
    // Lap progress follows the centreline the car actually travelled, so a car
    // that goes wide still has to cover the distance.
    const pds = wrapDelta(p.s - prevS);
    p.progress += pds;
    p.distSinceLine += Math.abs(pds);
    if (p.progress < 0 && p.lap === 1 && p.s > track.length * 0.9) p.progress = p.s - track.length;
    crossLine(p, prevS, state.raceTime);

    // Skid marks + tyre smoke while the player drifts: the slide must read
    // on a still screenshot, not just while playing.
    if (p.drifting && Math.abs(p.speed) > 200) {
      state.skids.push({ x: p.x, y: p.y, angle: p.angle, life: 1 });
      if (state.skids.length > 320) state.skids.shift();
      state.smoke.push({ x: p.x - Math.cos(p.angle) * 12, y: p.y - Math.sin(p.angle) * 12, life: 1, size: 7 });
      if (state.smoke.length > 140) state.smoke.shift();
    }
    // AI rivals.
    for (const car of state.cars) {
      if (car.isPlayer) continue;
      if (car.finished) {
        stepCar(car, { throttle: 0.4, brake: 0, steer: 0 }, dt, track);
        continue;
      }
      const prev = car.s;
      const gap = totalProgress(car) - totalProgress(p);
      const input = driveAi(car, AI_DEFS.find((d) => d.name === car.name), track, dt, gap);
      stepCar(car, input, dt, track);
      const d = wrapDelta(car.s - prev);
      car.progress += d;
      car.distSinceLine += Math.abs(d);
      if (car.progress < 0 && car.lap === 1 && car.s > track.length * 0.9) car.progress = car.s - track.length;
      crossLine(car, prev, state.raceTime);
    }

    // A car that somehow left the world (shoved off at speed, or lost after
    // cutting a corner) is put back on the nearest piece of road instead of
    // being allowed to drive off into the grass forever: a soft-lock no
    // player or rival should ever hit. Lap state is kept; only the position
    // is repaired.
    for (const car of state.cars) {
      if (car.x < -160 || car.x > 1660 || car.y < -160 || car.y > 1110) {
        const near = track.nearest(car.x, car.y);
        const spot = track.pointAt(near.s);
        car.x = spot.x;
        car.y = spot.y;
        car.angle = spot.angle;
        car.s = near.s;
        car.speed *= 0.5;
        car.latVel = 0;
      }
    }

    // Car-to-car contact.
    for (let i = 0; i < state.cars.length; i++) {
      for (let j = i + 1; j < state.cars.length; j++) {
        separateCars(state.cars[i], state.cars[j]);
      }
    }

    // Skid marks fade, smoke puffs billow out and fade.
    for (const mark of state.skids) mark.life -= dt * 0.22;
    state.skids = state.skids.filter((m) => m.life > 0);
    for (const puff of state.smoke) {
      puff.life -= dt * 0.55;
      puff.size += dt * 14;
      if (puff.size > 24) puff.size = 24;
    }
    state.smoke = state.smoke.filter((m) => m.life > 0);

    updatePositions();
    audio.update(p.speed, p.drifting, true);

    // Race ends when the player finishes; rivals still running get their time.
    if (p.finished) {
      // Let the remaining rivals cross the line on their own clock for the table.
      const allDone = state.cars.every((c) => c.finished);
      const stragglers = state.cars.filter((c) => !c.finished);
      if (allDone || state.raceTime - p.finishTime > 20000) {
        for (const c of stragglers) {
          c.finished = true;
          c.finishTime = state.raceTime;
        }
        finishRace();
      }
    }
  }

  function frame(now) {
    const dt = Math.min(0.05, lastTime ? (now - lastTime) / 1000 : 0.016);
    lastTime = now;
    // Fixed sub-steps keep the physics stable at any frame rate.
    let remaining = dt;
    while (remaining > 0) {
      const h = Math.min(remaining, 1 / 120);
      step(h, now);
      remaining -= h;
    }
    // Camera eases toward the player and looks a little ahead of the nose.
    // The clamp uses the zoomed view's half-size, so the camera never shows
    // past the edge of the world.
    const lookX = state.player.x + Math.cos(state.player.angle) * 70;
    const lookY = state.player.y + Math.sin(state.player.angle) * 70;
    camera.x += (lookX - camera.x) * Math.min(1, dt * 4);
    camera.y += (lookY - camera.y) * Math.min(1, dt * 4);
    const halfW = VIEW_W / 2 / CAMERA_ZOOM;
    const halfH = VIEW_H / 2 / CAMERA_ZOOM;
    camera.x = Math.max(halfW, Math.min(1500 - halfW, camera.x));
    camera.y = Math.max(halfH, Math.min(950 - halfH, camera.y));
    render(ctx, track, state, camera);
    requestAnimationFrame(frame);
  }

  function startCountdown() {
    resetRace();
    state.phase = 'countdown';
    countdownLeft = COUNTDOWN_MS;
    lastCount = 4;
    state.countdownText = '3';
    updateStatus();
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    audio.unlock();
    keys.add(e.code);
    if (e.code === 'Enter') {
      if (state.phase === 'title' || state.phase === 'finished') startCountdown();
    } else if (e.code === 'KeyR') {
      if (state.phase === 'finished' || state.phase === 'racing') startCountdown();
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (state.phase === 'title' || state.phase === 'finished') startCountdown();
  });

  resetRace();
  state.phase = 'title';
  updateStatus();
  requestAnimationFrame(frame);

  // Read-only state for the automated screenshot driver (and curious players).
  return {
    state,
    track,
    startCountdown,
    keys,
  };
}
