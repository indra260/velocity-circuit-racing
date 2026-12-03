// Velocity Circuit — car physics: arcade handling with drift, grip loss and off-track drag.
// One model drives the player and the AI cars; only their inputs differ.

import { ROAD_HALF } from './track.js';

export const CAR_HALF_LENGTH = 13;
export const CAR_HALF_WIDTH = 7;

const ENGINE_ACCEL = 460; // px/s^2
const BRAKE_DECEL = 820;
const REVERSE_MAX = 170;
const DRAG = 0.22; // per-second proportional drag at speed
const ROLLING_DRAG = 26;
const OFFTRACK_MAX = 215; // grass caps speed hard
const OFFTRACK_DRAG = 1.6;

export function makeCar(x, y, angle, opts) {
  return {
    x,
    y,
    angle,
    speed: 0, // forward speed along the heading, px/s
    latVel: 0, // sideways velocity, px/s (drift)
    steer: 0, // smoothed steering, -1..1
    s: 0, // distance along the track centreline
    dist: 0, // distance from the centreline
    lateral: 0,
    offTrack: false,
    drifting: false,
    topSpeed: opts.topSpeed ?? 540,
    accel: opts.accel ?? ENGINE_ACCEL,
    grip: opts.grip ?? 1,
    color: opts.color,
    dark: opts.dark,
    name: opts.name,
    isPlayer: !!opts.isPlayer,
  };
}

/**
 * Advance one car by dt seconds.
 * input: { throttle: 0..1, brake: 0..1, steer: -1..1 } — steer is where the driver
 * wants to point the nose; the car turns harder the slower it goes, and at high
 * speed a hard steer breaks rear grip and starts a drift instead of a clean turn.
 */
export function stepCar(car, input, dt, track) {
  const speedAbs = Math.abs(car.speed);
  const forward = car.speed >= 0 ? 1 : -1;

  // Steering: less authority at very high speed, more when slow. Drift widens the
  // turn and bleeds speed, which is what makes early braking pay on the tight corners.
  const steerTarget = Math.max(-1, Math.min(1, input.steer));
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 9);
  const steerAuthority = 2.8 * (1 - Math.min(0.55, speedAbs / 1400));
  // Turn rate grows with speed (a parked car barely turns, a fast one carves),
  // with a small floor so a slow car can still point itself at the road.
  const speedFactor = 0.3 + speedAbs / 240;
  const driftFactor = car.drifting ? 1.35 : 1;
  car.angle += car.steer * steerAuthority * driftFactor * speedFactor * forward * dt * 0.9;

  // Longitudinal: throttle, brake, drag. Reversing only when nearly stopped.
  if (input.throttle > 0 && car.speed < car.topSpeed) {
    car.speed += car.accel * input.throttle * dt;
  }
  if (input.brake > 0) {
    if (car.speed > 12) car.speed -= BRAKE_DECEL * input.brake * dt;
    else car.speed -= car.accel * 0.55 * input.brake * dt; // reverse
    if (car.speed < -REVERSE_MAX) car.speed = -REVERSE_MAX;
  }
  car.speed -= car.speed * DRAG * dt;
  car.speed -= Math.sign(car.speed) * ROLLING_DRAG * dt;
  if (Math.abs(car.speed) < 4 && input.throttle <= 0 && input.brake <= 0) car.speed = 0;

  // Drift: hard steering at speed builds lateral velocity; grip bleeds it away.
  // The threshold sits high enough that a smooth line never slides, but a
  // full-lock turn at racing speed still steps the rear out.
  const wantDrift = speedAbs > 300 && Math.abs(car.steer) > 0.7;
  const targetLat = wantDrift ? car.steer * speedAbs * 0.24 : 0;
  const latRate = wantDrift ? 2.6 : 6.0;
  car.latVel += (targetLat - car.latVel) * Math.min(1, dt * latRate * car.grip);
  car.drifting = Math.abs(car.latVel) > 55 && speedAbs > 240;
  if (car.drifting) car.speed -= Math.abs(car.latVel) * 0.22 * dt;

  // Integrate: forward along the nose plus the sideways drift.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const oldX = car.x;
  const oldY = car.y;
  car.x += (fx * car.speed - fy * car.latVel) * dt;
  car.y += (fy * car.speed + fx * car.latVel) * dt;

  // Track position by dead reckoning: advance along the track by the car's own
  // displacement projected on the track tangent at its last position. The
  // distance along the lap can then only change by motion the car actually
  // made, so it can never snap to another leg of the circuit that runs nearby
  // (the Boot's legs, or the left side beside the start straight). The lateral
  // distance is refined in a small window around that position.
  const tan = track.pointAt(car.s);
  const ds = (car.x - oldX) * Math.cos(tan.angle) + (car.y - oldY) * Math.sin(tan.angle);
  car.s = track.wrap(car.s + ds);
  let near = track.local(car.x, car.y, car.s);
  // If the car cut across the infield (or was shoved off the road), the local
  // window may be locked to the wrong leg of a hairpin: when the nearest road
  // anywhere is clearly closer than the local one, re-sync to it, so lap
  // counting follows the road the car is actually on instead of lagging a
  // whole corner behind. Far off the road, re-sync unconditionally.
  if (near.dist > 60) {
    const global = track.nearest(car.x, car.y);
    if (near.dist > 100 || global.dist < near.dist - 25) {
      car.s = global.s;
      near = global;
    }
  }
  car.dist = near.dist;
  car.lateral = near.lateral;
  car.offTrack = near.dist > ROAD_HALF + 4;
  if (car.offTrack) {
    car.speed -= car.speed * OFFTRACK_DRAG * dt;
    if (car.speed > OFFTRACK_MAX) car.speed = OFFTRACK_MAX;
    if (car.speed < -OFFTRACK_MAX) car.speed = -OFFTRACK_MAX;
    car.latVel *= Math.max(0, 1 - dt * 2.5); // grass kills a slide fast
  }
  return car;
}

/** Push two overlapping cars apart so they cannot drive through each other.
 *  Positions only: touching speeds every sub-step would bleed both cars to a
 *  crawl whenever they run bumper to bumper, so the contact costs no speed. */
export function separateCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 26;
  if (d > 0.01 && d < min) {
    const push = (min - d) / 2;
    const nx = dx / d;
    const ny = dy / d;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
  }
}
