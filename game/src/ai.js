// Velocity Circuit — AI rivals: each follows the racing line with its own pace and
// racing line offset, braking for corners by reading the smoothed turn rate ahead.
// The three rivals have distinct pace and aggression so the field spreads out,
// then stays close through gentle rubber-banding: a rival far behind the player
// gains a little pace, one far ahead loses a little, so the fight stays alive
// for all three laps.

import { ROAD_HALF } from './track.js';

export const AI_DEFS = [
  { name: 'MIRA', color: '#ffcf3d', dark: '#b98a00', topSpeed: 540, accel: 458, grip: 0.98, line: -10, aggression: 1.0 },
  { name: 'JUNO', color: '#3ec6ff', dark: '#0a6ea8', topSpeed: 532, accel: 448, grip: 1.02, line: 14, aggression: 0.99 },
  { name: 'KIP', color: '#ff5d8f', dark: '#a81e4d', topSpeed: 524, accel: 472, grip: 1.05, line: 4, aggression: 0.96 },
];

/**
 * Speed a car can carry through a turn of this smoothed turn rate (radians
 * per px, see track.turnAhead). The physics turns at ~3.5 rad/s flat out, so
 * a car can hold about 1.7 rad/s through a corner with grip to spare: speed
 * is the turn rate the car can sustain divided by how fast the road turns.
 * A hairpin turning ~0.006 rad/px allows ~280 px/s; a sweeper at 0.002
 * rad/px is flat out. The old per-sample-curvature model read the spikes at
 * control points as hairpins and braked the field to a crawl everywhere.
 */
export function cornerSpeed(turnRate) {
  const c = Math.abs(turnRate);
  if (c < 0.0004) return 560;
  return Math.max(150, Math.min(560, 1.7 / c));
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/**
 * Drive one AI car for a step. Returns the { throttle, brake, steer } input for the
 * physics step. `raceGap` is the AI's total race distance minus the player's, used
 * for the gentle rubber-band.
 */
export function driveAi(car, def, track, dt, raceGap) {
  // Off the road, the priority is getting back on it: aim at a point just past
  // the nearest piece of road (found by a whole-track search, because the car's
  // distance along the track is unreliable while it is far off it) and keep the
  // speed down, instead of chasing the racing line across the infield.
  if (car.offTrack) {
    const near = track.nearest(car.x, car.y);
    const target = track.pointAt(near.s + 120);
    const wantAngle = Math.atan2(target.y - car.y, target.x - car.x);
    const steer = Math.max(-1, Math.min(1, angleDiff(wantAngle, car.angle) * 2.4));
    return { throttle: Math.abs(car.speed) < 200 ? 1 : 0, brake: Math.abs(car.speed) > 200 ? 1 : 0, steer };
  }
  const ahead = 80 + Math.abs(car.speed) * 0.3;
  const look = track.pointAt(car.s + ahead);
  // Aim at a point on the racing line (offset from the centreline), not at the
  // centreline itself, so each rival takes its own line through the corners.
  const nx = -Math.sin(look.angle);
  const ny = Math.cos(look.angle);
  const tx = look.x + nx * def.line;
  const ty = look.y + ny * def.line;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(wantAngle, car.angle) * 2.4));

  // Brake for the corner ahead, and only when the corner is actually close
  // enough to need it: scan forward for the first corner too tight for the
  // current speed, and brake only if the braking distance no longer fits in
  // the distance left to that corner. A long straight stays flat out even
  // with a hairpin at the end of it. Cornering speed comes from the smoothed
  // turn rate over the next 120 px of road, not from one spiky sample.
  const v = Math.abs(car.speed);
  let targetSpeed = def.topSpeed;
  for (let d = 60; d <= 700; d += 60) {
    const cs = cornerSpeed(track.turnAhead(car.s + d, 120));
    const brakingNeeded = (v * v - cs * cs) / (2 * 600);
    if (brakingNeeded > d - 40 || d <= 120) targetSpeed = Math.min(targetSpeed, cs);
  }
  targetSpeed *= def.aggression;
  // Rubber-band: keep the pack within reach so the race stays a race. The band
  // is deliberately tight (about half a straight): a rival half a lap ahead is
  // reeled in, one half a lap behind catches up, so the fight stays visible —
  // bumper to bumper — for all three laps instead of spreading out by lap 2.
  if (raceGap < -260) targetSpeed *= 1.1;
  else if (raceGap > 260) targetSpeed *= 0.9;
  targetSpeed = Math.min(targetSpeed, def.topSpeed);

  const speedAbs = Math.abs(car.speed);
  let throttle = 0;
  let brake = 0;
  if (speedAbs < targetSpeed) throttle = 1;
  else if (speedAbs > targetSpeed + 25) brake = 0.85;
  return { throttle, brake, steer };
}
