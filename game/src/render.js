// Velocity Circuit — rendering: everything on screen is drawn on one canvas.
// The camera follows the player; the HUD sits at the screen edges and never covers
// the road; a minimap in the corner shows the whole circuit and every car's place.

import { ROAD_HALF, WORLD_W, WORLD_H } from './track.js';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH } from './physics.js';
import { CAMERA_ZOOM, VIEW_H, VIEW_W } from './view.js';

// The asphalt colour, shared by the road fill and the painted-text backing
// slab so the slab never reads as a patch of a different surface.
const ROAD_COLOR = '#45454d';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Deterministic hash: same input, same "random" output every run, so the
// trackside dressing never changes between loads.
function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Red/white curbs on the road edges wherever the track bends hard: the Boot
 *  hairpin, the chicane, the top-right corner and the last corner home. Short
 *  stripes across each edge, alternating colours, read from the curvature so
 *  they follow any future reshape of the circuit. */
function drawCurbs(ctx, track) {
  ctx.save();
  for (let s = 0; s < track.length; s += 44) {
    const p = track.pointAt(s);
    if (Math.abs(p.curve) < 0.0011) continue;
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const red = Math.floor(s / 44) % 2 === 0;
    ctx.fillStyle = red ? '#d23c3c' : '#f2f2f2';
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(p.x + nx * side * (ROAD_HALF + 2), p.y + ny * side * (ROAD_HALF + 2));
      ctx.rotate(p.angle);
      ctx.fillRect(-11, -7, 22, 14);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Tyre stacks guarding the outside of the tight corners, so a missed braking
 *  point has something visible to hit. Placed from the curvature, outside the
 *  bend, three tyres high in miniature. */
function drawTyreStacks(ctx, track) {
  ctx.save();
  for (let s = 0; s < track.length; s += 150) {
    const p = track.pointAt(s);
    if (Math.abs(p.curve) < 0.0016) continue;
    const outside = p.curve > 0 ? 1 : -1; // left-hand bend: outside is right
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const cx = p.x + nx * outside * (ROAD_HALF + 30);
    const cy = p.y + ny * outside * (ROAD_HALF + 30);
    for (let k = -1; k <= 1; k++) {
      const tx = cx + Math.cos(p.angle) * k * 26;
      const ty = cy + Math.sin(p.angle) * k * 26;
      ctx.fillStyle = '#161616';
      ctx.beginPath();
      ctx.arc(tx, ty, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Trees scattered over the grass, never on the road: deterministic positions
 *  from a grid + hash, kept clear of the asphalt by the centreline distance.
 *  Positions are computed once per track and cached: the same trees every frame. */
let cachedTrees = null;
let cachedTreesFor = null;
function drawTrees(ctx, track) {
  if (cachedTreesFor !== track) {
    cachedTrees = [];
    let i = 0;
    for (let gx = 60; gx < WORLD_W; gx += 130) {
      for (let gy = 60; gy < WORLD_H; gy += 130) {
        i++;
        const jx = (hash(i) - 0.5) * 90;
        const jy = (hash(i + 500) - 0.5) * 90;
        const x = gx + jx;
        const y = gy + jy;
        if (x < 30 || x > WORLD_W - 30 || y < 30 || y > WORLD_H - 30) continue;
        if (track.nearest(x, y).dist < ROAD_HALF + 55) continue;
        cachedTrees.push({ x, y, r: 13 + hash(i + 900) * 9 });
      }
    }
    cachedTreesFor = track;
  }
  ctx.save();
  for (const t of cachedTrees) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(t.x + 3, t.y + 4, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2c7a3f';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f9c55';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Grandstands along the main straight, south of the road, with a crowd that
 *  reads as dots at racing distance. */
function drawGrandstands(ctx) {
  ctx.save();
  for (let g = 0; g < 3; g++) {
    const x = 520 + g * 190;
    const y = 838;
    ctx.fillStyle = '#274b63';
    ctx.fillRect(x, y, 170, 52);
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(x, y, 170, 6);
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 14; k++) {
        const c = hash(g * 100 + row * 20 + k);
        ctx.fillStyle = c < 0.33 ? '#ffd94d' : c < 0.66 ? '#ff5d8f' : '#e8e8e8';
        ctx.fillRect(x + 10 + k * 11, y + 12 + row * 12, 5, 5);
      }
    }
  }
  ctx.restore();
}

/** Start gantry over the line: two posts and a banner naming the circuit, so
 *  the start/finish straight reads as the home of a race, not a grey strip. */
function drawGantry(ctx, track) {
  const s0 = track.pointAt(0);
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  ctx.fillStyle = '#1c1c22';
  ctx.fillRect(-4, -ROAD_HALF - 12, 8, 10);
  ctx.fillRect(-4, ROAD_HALF + 2, 8, 10);
  ctx.fillStyle = '#ffd94d';
  ctx.fillRect(-10, -ROAD_HALF - 12, 20, 8);
  ctx.restore();
  // The circuit's name, painted on the asphalt just past the line, along the
  // road: the centre of the road is the one place no curb, tyre stack or
  // grandstand ever covers.
  const p2 = track.pointAt(150);
  ctx.save();
  ctx.translate(p2.x, p2.y);
  ctx.rotate(p2.angle);
  // Backing slab of bare asphalt behind the letters: without it the centre
  // dashes run straight through the text and the name reads as struck out.
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const tw = ctx.measureText('VELOCITY CIRCUIT').width;
  ctx.fillStyle = ROAD_COLOR;
  ctx.fillRect(-tw / 2 - 10, -15, tw + 20, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('VELOCITY CIRCUIT', 0, 6);
  ctx.restore();
}

function drawCarShape(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  const L = CAR_HALF_LENGTH;
  const W = CAR_HALF_WIDTH;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(-L + 2, -W + 3, L * 2, W * 2);
  // Body: a distinct silhouette per car — nose, cockpit, rear wing.
  ctx.fillStyle = car.dark;
  ctx.beginPath();
  ctx.moveTo(L + 2, 0);
  ctx.lineTo(L - 4, -W);
  ctx.lineTo(-L + 2, -W);
  ctx.lineTo(-L - 2, -W + 3);
  ctx.lineTo(-L - 2, W - 3);
  ctx.lineTo(-L + 2, W);
  ctx.lineTo(L - 4, W);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.moveTo(L, 0);
  ctx.lineTo(L - 5, -W + 2);
  ctx.lineTo(-L + 4, -W + 2);
  ctx.lineTo(-L + 4, W - 2);
  ctx.lineTo(L - 5, W - 2);
  ctx.closePath();
  ctx.fill();
  // Cockpit + stripe.
  ctx.fillStyle = 'rgba(10,16,24,0.85)';
  roundRect(ctx, -3, -W + 4, 9, W * 2 - 8, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(L - 9, -2, 6, 4);
  // Rear wing.
  ctx.fillStyle = car.dark;
  ctx.fillRect(-L - 3, -W - 1, 4, W * 2 + 2);
  ctx.restore();
}

function drawMinimap(ctx, track, cars, state) {
  const mw = 218;
  const mh = 138;
  const mx = VIEW_W - mw - 16;
  const my = 16;
  const scale = Math.min(mw / WORLD_W, mh / WORLD_H);
  const ox = mx + (mw - WORLD_W * scale) / 2;
  const oy = my + (mh - WORLD_H * scale) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(8,14,10,0.72)';
  roundRect(ctx, mx - 6, my - 6, mw + 12, mh + 12, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Circuit outline.
  ctx.beginPath();
  track.samples.forEach((p, i) => {
    const x = ox + p.x * scale;
    const y = oy + p.y * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#3a3a3a';
  ctx.lineWidth = 1;
  ctx.stroke();
  // Start/finish tick.
  const s0 = track.pointAt(0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ox + s0.x * scale - 2, oy + s0.y * scale - 2, 4, 4);
  // Cars, player on top.
  for (const car of cars) {
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = car.color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('MAP', mx, my + mh + 2);
  ctx.restore();
}

function drawHud(ctx, state, track) {
  const p = state.player;
  const lap = Math.min(state.lap, state.totalLaps);
  ctx.save();
  // Top-left panel: lap, position, speed, times. Compact and off the road.
  ctx.fillStyle = 'rgba(8,14,10,0.78)';
  roundRect(ctx, 14, 14, 268, 134, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`LAP ${lap}/${state.totalLaps}`, 28, 46);
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`P${state.position}`, 196, 46);
  const kmh = Math.round(Math.abs(p.speed) * 0.42);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`${kmh}`, 28, 88);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('km/h', 92, 88);
  // Drift callout: the slide is worth naming while it happens.
  if (p.drifting) {
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = '#ffd94d';
    ctx.fillText('DRIFT!', 168, 88);
  }
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8d4';
  ctx.fillText(`LAP ${fmtTime(state.currentLapTime)}`, 28, 116);
  ctx.fillText(`BEST ${state.bestLap ? fmtTime(state.bestLap) : '--:--.---'}`, 158, 116);
  // Race progress bar: how far through all three laps the player is.
  const raceDone = Math.min(1, ((state.lap - 1) * track.length + Math.max(0, p.progress)) / (state.totalLaps * track.length));
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  roundRect(ctx, 28, 128, 240, 8, 4);
  ctx.fill();
  ctx.fillStyle = '#ffd94d';
  roundRect(ctx, 28, 128, Math.max(8, 240 * raceDone), 8, 4);
  ctx.fill();
  // Lap times so far, small, under the panel.
  if (state.lapTimes.length > 0) {
    ctx.fillStyle = 'rgba(8,14,10,0.6)';
    const h = 20 + state.lapTimes.length * 18;
    roundRect(ctx, 14, 156, 150, h, 8);
    ctx.fill();
    ctx.fillStyle = '#cfe8d4';
    ctx.font = '13px system-ui, sans-serif';
    state.lapTimes.forEach((t, i) => {
      ctx.fillText(`Lap ${i + 1}  ${fmtTime(t)}`, 26, 178 + i * 18);
    });
  }
  // Centre message (FINAL LAP / GO / countdown handled elsewhere).
  if (state.banner) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(state.banner, VIEW_W / 2 + 2, 128);
    ctx.fillStyle = '#ffd94d';
    ctx.fillText(state.banner, VIEW_W / 2, 126);
  }
  ctx.restore();
}

export function fmtTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

function drawOverlay(ctx, lines, accent) {
  ctx.save();
  ctx.fillStyle = 'rgba(6,12,8,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  let y = 218;
  for (const line of lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, VIEW_W / 2, y);
    y += line.gap;
  }
  ctx.restore();
}

/** Draw one frame. `state` is the live game state object from game.js. */
export function render(ctx, track, state, camera) {
  const { cars, skids, smoke, phase } = state;
  const halfW = VIEW_W / 2 / CAMERA_ZOOM;
  const halfH = VIEW_H / 2 / CAMERA_ZOOM;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  // Camera: follow the player, zoomed in so the cars read as race cars.
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(CAMERA_ZOOM, CAMERA_ZOOM);
  ctx.translate(-camera.x, -camera.y);

  // Grass with a subtle mow pattern.
  ctx.fillStyle = '#1d5c33';
  ctx.fillRect(camera.x - halfW - 40, camera.y - halfH - 40, halfW * 2 + 80, halfH * 2 + 80);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  const stripe = 120;
  const x0 = Math.floor((camera.x - halfW) / stripe) * stripe;
  for (let x = x0; x < camera.x + halfW + stripe; x += stripe) {
    if (Math.floor(x / stripe) % 2 === 0) ctx.fillRect(x, camera.y - halfH - 40, stripe, halfH * 2 + 80);
  }

  // Trackside dressing, under the road.
  drawTrees(ctx, track);
  drawGrandstands(ctx);

  // Road: wide dark asphalt with a lighter edge, then the centre dashes.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath();
    track.samples.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  };
  path();
  ctx.strokeStyle = '#33333a';
  ctx.lineWidth = ROAD_HALF * 2 + 10;
  ctx.stroke();
  path();
  ctx.strokeStyle = ROAD_COLOR;
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.stroke();
  // Red/white curbs on the road edges through every tight corner, read from
  // the curvature so they follow the Boot, the chicane and the last corner.
  drawCurbs(ctx, track);
  // Tyre stacks guard the outside of the tight corners.
  drawTyreStacks(ctx, track);
  // Centre dashes.
  ctx.save();
  path();
  ctx.setLineDash([22, 34]);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Start/finish: a checkered band across the road at s = 0, under a gantry
  // naming the circuit.
  const s0 = track.pointAt(0);
  drawGantry(ctx, track);
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  const rows = 6;
  const cols = 2;
  const cw = (ROAD_HALF * 2) / rows;
  const ch = 9;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f2f2f2' : '#141414';
      ctx.fillRect(-ch + c * ch, -ROAD_HALF + r * cw, ch, cw);
    }
  }
  ctx.restore();

  // Skid marks fade over a few seconds.
  for (const mark of skids) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, mark.life) * 0.5;
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle);
    ctx.fillStyle = '#101010';
    ctx.fillRect(-9, -3, 18, 2.5);
    ctx.fillRect(-9, 3, 18, 2.5);
    ctx.restore();
  }

  // Tyre smoke: grey puffs that billow out of a drift and fade.
  for (const puff of smoke) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, puff.life) * 0.4;
    ctx.fillStyle = '#d8d8d8';
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, puff.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Cars, rivals first so the player draws on top.
  for (const car of cars) {
    if (!car.isPlayer) drawCarShape(ctx, car);
  }
  drawCarShape(ctx, state.player);

  // Name tags above the rivals, so each silhouette reads as a driver.
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const car of cars) {
    if (car.isPlayer) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const w = ctx.measureText(car.name).width + 10;
    roundRect(ctx, car.x - w / 2, car.y - 34, w, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(car.name, car.x, car.y - 23);
  }
  ctx.restore();

  // Speed lines: at racing speed, white streaks flicker in from the screen
  // edges so the speed reads in a still frame as well as in motion.
  if (phase === 'racing' && Math.abs(state.player.speed) > 380) {
    const strength = Math.min(0.32, (Math.abs(state.player.speed) - 380) / 1400);
    const tick = Math.floor(state.raceTime / 90);
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${strength})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const edge = hash(i * 3 + tick) < 0.5 ? 0 : 1;
      const y = hash(i * 7 + tick) * VIEW_H;
      const len = 40 + hash(i * 11 + tick) * 90;
      const x = edge === 0 ? hash(i * 5 + tick) * 130 : VIEW_W - hash(i * 5 + tick) * 130;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (edge === 0 ? len : -len), y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // HUD and minimap live in screen space, never over the road centre.
  drawHud(ctx, state, track);
  drawMinimap(ctx, track, cars, state);

  if (phase === 'title') {
    drawOverlay(ctx, [
      { text: 'VELOCITY CIRCUIT', font: 'bold 64px system-ui, sans-serif', color: '#ffd94d', gap: 76 },
      { text: '3 laps · 4 cars · chicane, hairpin Boot, 3-2-1 start lights', font: '24px system-ui, sans-serif', color: '#ffffff', gap: 44 },
      { text: 'Arrow keys / WASD to drive · brake early for the corners', font: '20px system-ui, sans-serif', color: '#cfe8d4', gap: 40 },
      { text: 'Press ENTER or click to race', font: 'bold 24px system-ui, sans-serif', color: '#ffffff', gap: 0 },
    ]);
  } else if (phase === 'countdown') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 120px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(state.countdownText, VIEW_W / 2 + 3, 363);
    ctx.fillStyle = state.countdownText === 'GO!' ? '#7dff8a' : '#ffd94d';
    ctx.fillText(state.countdownText, VIEW_W / 2, 360);
    // Start lights: one more red lamp per count, all green on GO — the start
    // reads as a start, not a number changing.
    const n = parseInt(state.countdownText, 10);
    const lit = state.countdownText === 'GO!' ? 3 : Number.isFinite(n) ? 4 - n : 0;
    for (let i = 0; i < 3; i++) {
      const x = VIEW_W / 2 + (i - 1) * 56;
      ctx.beginPath();
      ctx.arc(x, 470, 17, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,14,10,0.8)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, 470, 13, 0, Math.PI * 2);
      ctx.fillStyle = state.countdownText === 'GO!' ? '#7dff8a' : i < lit ? '#ff3b30' : 'rgba(255,255,255,0.18)';
      ctx.fill();
    }
    ctx.restore();
  } else if (phase === 'finished') {
    const rows = state.results.map((r, i) => ({
      text: `${i + 1}.  ${r.name}   ${fmtTime(r.totalTime)}   best ${fmtTime(r.bestLap)}`,
      font: i === 0 ? 'bold 26px system-ui, sans-serif' : '22px system-ui, sans-serif',
      color: r.isPlayer ? '#ffd94d' : '#ffffff',
      gap: 36,
    }));
    drawOverlay(ctx, [
      { text: state.playerWon ? 'YOU WIN!' : 'RACE OVER', font: 'bold 56px system-ui, sans-serif', color: '#ffd94d', gap: 66 },
      { text: `You finished P${state.position} of 4 · best lap ${fmtTime(state.bestLap)}`, font: '24px system-ui, sans-serif', color: '#ffffff', gap: 48 },
      ...rows,
      { text: 'Press R to race again', font: 'bold 22px system-ui, sans-serif', color: '#cfe8d4', gap: 0 },
    ]);
  }
}
