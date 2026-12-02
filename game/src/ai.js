// Velocity Circuit — AI rivals: each follows the racing line with its own pace and
// racing line offset, braking for corners by reading the curvature ahead. The three
// rivals have distinct pace and aggression so the field spreads out, then stays close
// through gentle rubber-banding: a rival far behind the player gains a little pace,
// one far ahead loses a little, so the fight stays alive for all three laps.

import { ROAD_HALF } from './track.js';

export const AI_DEFS = [
  { name: 'MIRA', color: '#ffcf3d', dark: '#b98a00', topSpeed: 532, accel: 452, grip: 0.98, line: -10, aggression: 1.0 },
  { name: 'JUNO', color: '#3ec6ff', dark: '#0a6ea8', topSpeed: 518, accel: 440, grip: 1.02, line: 14, aggression: 0.96 },
  { name: 'KIP', color: '#ff5d8f', dark: '#a81e4d', topSpeed: 500, accel: 470, grip: 1.05, line: 4, aggression: 0.9 },
];

/** Speed a car can carry through a corner of this curvature (px/s). */
export function cornerSpeed(curve) {
  const c = Math.abs(curve);
  if (c < 0.0004) return 560;
  return Math.max(115, Math.min(560, 260 / Math.sqrt(c * 900)));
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
    const target = track.pointAt(near.s + 60);
    const wantAngle = Math.atan2(target.y - car.y, target.x - car.x);
    const steer = Math.max(-1, Math.min(1, angleDiff(wantAngle, car.angle) * 2.4));
    return { throttle: Math.abs(car.speed) < 220 ? 1 : 0, brake: Math.abs(car.speed) > 260 ? 0.7 : 0, steer };
  }
  const ahead = 90 + Math.abs(car.speed) * 0.35;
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
  // with a hairpin at the end of it.
  const v = Math.abs(car.speed);
  let targetSpeed = def.topSpeed;
  for (let d = 60; d <= 700; d += 60) {
    const cs = cornerSpeed(track.pointAt(car.s + d).curve);
    const brakingNeeded = (v * v - cs * cs) / (2 * 600);
    if (brakingNeeded > d - 40 || d <= 120) targetSpeed = Math.min(targetSpeed, cs);
  }
  targetSpeed *= def.aggression;
  // Rubber-band: keep the pack within reach so the race stays a race.
  if (raceGap < -420) targetSpeed *= 1.07;
  else if (raceGap > 420) targetSpeed *= 0.94;
  targetSpeed = Math.min(targetSpeed, def.topSpeed);

  const speedAbs = Math.abs(car.speed);
  let throttle = 0;
  let brake = 0;
  if (speedAbs < targetSpeed) throttle = 1;
  else if (speedAbs > targetSpeed + 25) brake = 0.85;
  return { throttle, brake, steer };
}
