// Velocity Circuit — entry point: find the canvas, build the game, and expose a small
// read-only handle so automated tests (and the screenshot run) can watch the race.
import { createGame } from './game.js';

const canvas = document.getElementById('game');
const game = createGame(canvas);

// Read-only live state for testing and screenshots: current phase, lap, position,
// speed and the player car's place on the track. The game itself never reads this.
window.__race = {
  get phase() {
    return game.state.phase;
  },
  get lap() {
    return game.state.lap;
  },
  get position() {
    return game.state.position;
  },
  get speedKmh() {
    return Math.round(Math.abs(game.state.player.speed) * 0.42);
  },
  get playerS() {
    return game.state.player.s;
  },
  get trackLength() {
    return game.track.length;
  },
  get raceTimeMs() {
    return game.state.raceTime;
  },
  get cars() {
    return game.state.cars.map((c) => ({
      name: c.name, s: Math.round(c.s), speed: Math.round(c.speed),
      lap: c.lap, offTrack: c.offTrack, x: Math.round(c.x), y: Math.round(c.y),
      progress: Math.round(c.progress),
    }));
  },
  get playerX() {
    return game.state.player.x;
  },
  get playerY() {
    return game.state.player.y;
  },
  get playerAngle() {
    return game.state.player.angle;
  },
  get drifting() {
    return game.state.player.drifting;
  },
  get smokeCount() {
    return game.state.smoke.length;
  },
  trackPointAt(s) {
    return game.track.pointAt(s);
  },
  start() {
    game.startCountdown();
  },
};
