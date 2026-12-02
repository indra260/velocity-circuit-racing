// Velocity Circuit — rendering: everything on screen is drawn on one canvas.
// The camera follows the player; the HUD sits at the screen edges and never covers
// the road; a minimap in the corner shows the whole circuit and every car's place.

import { ROAD_HALF, WORLD_W, WORLD_H } from './track.js';
import { CAR_HALF_LENGTH, CAR_HALF_WIDTH } from './physics.js';

const VIEW_W = 1280;
const VIEW_H = 720;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCurbs(ctx, track, s0, s1) {
  ctx.save();
  for (let s = s0; s < s1; s += 44) {
    const p = track.pointAt(s);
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

function drawHud(ctx, state) {
  const p = state.player;
  const lap = Math.min(state.lap, state.totalLaps);
  ctx.save();
  // Top-left panel: lap, position, speed, times. Compact and off the road.
  ctx.fillStyle = 'rgba(8,14,10,0.78)';
  roundRect(ctx, 14, 14, 268, 118, 10);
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
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8d4';
  ctx.fillText(`LAP ${fmtTime(state.currentLapTime)}`, 28, 116);
  ctx.fillText(`BEST ${state.bestLap ? fmtTime(state.bestLap) : '--:--.---'}`, 158, 116);
  // Lap times so far, small, under the panel.
  if (state.lapTimes.length > 0) {
    ctx.fillStyle = 'rgba(8,14,10,0.6)';
    const h = 20 + state.lapTimes.length * 18;
    roundRect(ctx, 14, 140, 150, h, 8);
    ctx.fill();
    ctx.fillStyle = '#cfe8d4';
    ctx.font = '13px system-ui, sans-serif';
    state.lapTimes.forEach((t, i) => {
      ctx.fillText(`Lap ${i + 1}  ${fmtTime(t)}`, 26, 162 + i * 18);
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
  const { cars, skids, phase } = state;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  // Camera: follow the player, clamped to the world.
  ctx.translate(VIEW_W / 2 - camera.x, VIEW_H / 2 - camera.y);

  // Grass with a subtle mow pattern.
  ctx.fillStyle = '#1d5c33';
  ctx.fillRect(camera.x - VIEW_W / 2 - 40, camera.y - VIEW_H / 2 - 40, VIEW_W + 80, VIEW_H + 80);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  const stripe = 120;
  const x0 = Math.floor((camera.x - VIEW_W / 2) / stripe) * stripe;
  for (let x = x0; x < camera.x + VIEW_W / 2 + stripe; x += stripe) {
    if (Math.floor(x / stripe) % 2 === 0) ctx.fillRect(x, camera.y - VIEW_H / 2 - 40, stripe, VIEW_H + 80);
  }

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
  ctx.strokeStyle = '#45454d';
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.stroke();
  // Red/white curbs on the road edges through the tight corners: the Boot dip
  // and the last corner onto the main straight. Short stripes across each edge,
  // alternating colours.
  drawCurbs(ctx, track, 2100, 2420);
  drawCurbs(ctx, track, 2540, 2680);
  // Centre dashes.
  ctx.save();
  path();
  ctx.setLineDash([22, 34]);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Start/finish: a checkered band across the road at s = 0.
  const s0 = track.pointAt(0);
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

  // HUD and minimap live in screen space, never over the road centre.
  drawHud(ctx, state);
  drawMinimap(ctx, track, cars, state);

  if (phase === 'title') {
    drawOverlay(ctx, [
      { text: 'VELOCITY CIRCUIT', font: 'bold 64px system-ui, sans-serif', color: '#ffd94d', gap: 76 },
      { text: '3 laps · 4 cars · one tricky Boot dip', font: '24px system-ui, sans-serif', color: '#ffffff', gap: 44 },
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
