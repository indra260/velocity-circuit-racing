// Velocity Circuit — track definition: the circuit centreline, its samples and helpers.
// The circuit is a closed Catmull-Rom spline through hand-placed control points:
// a long main straight with a kink, a fast right-hand side, a top straight that dives
// into a tight infield hairpin ("the Boot"), and a sweeping left-hand side back home.

export const WORLD_W = 1500;
export const WORLD_H = 950;
export const ROAD_HALF = 46;

// Control points, in driving order. The start/finish line sits on the main straight
// between points 0 and 1, and the cars drive the loop in this order. The polyline
// through these points never turns more than ~60 degrees at one point, so the
// spline stays smooth: no kinks, no hairpin tighter than the cars can hold.
// The circuit's memory hooks: a kinked main straight, a fast right-hand side, a
// top straight with a chicane jog, and the Boot — a tight westward hairpin dip
// on the left side that punishes anyone who arrives flat out.
export const CONTROL_POINTS = [
  [480, 750], // 0  start/finish straight
  [700, 740], // 1
  [880, 692], // 2  kink: the straight jogs north, rewarding an early lift
  [1100, 720], // 3
  [1290, 640], // 4  right-hand side, climbing
  [1350, 480], // 5
  [1300, 330], // 6
  [1160, 232], // 7  top-right corner, tightened
  [950, 196], // 8  top straight
  [720, 168], // 9  chicane jog north: brake, flick left, back on the power
  [510, 205], // 10 turn-in for the Boot
  [390, 292], // 11 the Boot: the left side hooks west into a hairpin
  [352, 355], // 11a hairpin entry, spreading the turn
  [345, 418], // 12 hairpin apex, the slowest corner on the lap
  [332, 532], // 13 Boot exit, heading south again
  [350, 620], // 14 left side
  [353, 668], // 14a last corner, spreading the turn onto the straight
  [378, 708], // 15 last corner onto the main straight, a steady arc
  [430, 745], // 16
];

const SAMPLE_STEP = 4; // px between resampled centreline points

function catmullRom(p0, p1, p2, p3, t) {
  // Centripetal Catmull-Rom: parametrize each segment by the square root of its
  // chord length, so uneven control-point spacing cannot loop or overshoot into
  // a kink. t runs 0..1 across the segment p1 -> p2.
  const dt0 = Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5) || 1;
  const dt1 = Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5) || 1;
  const dt2 = Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5) || 1;
  const t0 = 0;
  const t1 = t0 + dt0;
  const t2 = t1 + dt1;
  const t3 = t2 + dt2;
  const tt = t1 + (t2 - t1) * t;
  const lerp = (a, b, u) => a + (b - a) * u;
  const a1 = [lerp(p0[0], p1[0], (tt - t0) / (t1 - t0)), lerp(p0[1], p1[1], (tt - t0) / (t1 - t0))];
  const a2 = [lerp(p1[0], p2[0], (tt - t1) / (t2 - t1)), lerp(p1[1], p2[1], (tt - t1) / (t2 - t1))];
  const a3 = [lerp(p2[0], p3[0], (tt - t2) / (t3 - t2)), lerp(p2[1], p3[1], (tt - t2) / (t3 - t2))];
  const b1 = [lerp(a1[0], a2[0], (tt - t0) / (t2 - t0)), lerp(a1[1], a2[1], (tt - t0) / (t2 - t0))];
  const b2 = [lerp(a2[0], a3[0], (tt - t1) / (t3 - t1)), lerp(a2[1], a3[1], (tt - t1) / (t3 - t1))];
  return [lerp(b1[0], b2[0], (tt - t1) / (t2 - t1)), lerp(b1[1], b2[1], (tt - t1) / (t2 - t1))];
}

/** Build the resampled centreline: dense points with heading, curvature and distance. */
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let k = 0; k < steps; k++) {
      dense.push(catmullRom(p0, p1, p2, p3, k / steps));
    }
  }
  const count = dense.length;
  const samples = dense.map(([x, y], i) => {
    const prev = dense[(i - 1 + count) % count];
    const next = dense[(i + 1) % count];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    return { x, y, angle: Math.atan2(dy, dx), dx: dx / len, dy: dy / len, s: 0, curve: 0 };
  });
  // Cumulative distance and signed curvature (angle change per px).
  let total = 0;
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const cur = samples[i];
    const next = samples[(i + 1) % count];
    if (i > 0) total += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    cur.s = total;
    let d = next.angle - prev.angle;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    cur.curve = d / (Math.hypot(next.x - prev.x, next.y - prev.y) || 1);
  }
  total += Math.hypot(samples[0].x - samples[count - 1].x, samples[0].y - samples[count - 1].y);
  const length = total;

  function wrap(s) {
    let v = s % length;
    if (v < 0) v += length;
    return v;
  }

  function indexAt(s) {
    const w = wrap(s);
    // Binary search on the monotone cumulative distance.
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (samples[mid].s <= w) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  function pointAt(s) {
    const i = indexAt(s);
    const a = samples[i];
    const b = samples[(i + 1) % count];
    const span = (b.s - a.s + length) % length || 1;
    const t = ((wrap(s) - a.s + length) % length) / span;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: a.angle,
      curve: a.curve,
    };
  }

  /** Nearest centreline sample to (x, y): distance along the track, lateral offset and road distance.
   *  `prevS` is the caller's last known position along the track: the search starts
   *  there, so a car in the infield (where two legs of the circuit run close
   *  together) stays locked to the leg it was on instead of snapping to the other
   *  one frame to frame. It falls back to a whole-track search when the car is
   *  genuinely far from that leg. */
  function nearest(x, y, prevS = null) {
    let best = -1;
    let bestD2 = Infinity;
    const scan = (i) => {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    };
    if (prevS !== null && prevS !== undefined) {
      const centre = indexAt(prevS);
      for (let k = -60; k <= 60; k++) scan((centre + k + count) % count);
      // Coherent lock: close enough to the expected leg to trust it.
      if (bestD2 < 120 * 120) return finish(best, bestD2, x, y);
    }
    best = -1;
    bestD2 = Infinity;
    for (let i = 0; i < count; i += 8) scan(i);
    for (let k = -8; k <= 8; k++) scan((best + k + count) % count);
    return finish(best, bestD2, x, y);
  }

  function finish(best, bestD2, x, y) {
    const p = samples[best];
    // Signed lateral offset: positive to the left of the driving direction.
    const lateral = (x - p.x) * -p.dy + (y - p.y) * p.dx;
    return { s: p.s, dist: Math.sqrt(bestD2), lateral, angle: p.angle, curve: p.curve };
  }

  /** Curvature a short way ahead, for braking decisions. */
  function maxCurveAhead(s, aheadPx) {
    const i0 = indexAt(s);
    const steps = Math.max(1, Math.round(aheadPx / SAMPLE_STEP));
    let m = 0;
    for (let k = 0; k <= steps; k++) {
      const c = Math.abs(samples[(i0 + k) % count].curve);
      if (c > m) m = c;
    }
    return m;
  }

  /** Smoothed turn rate over the next `aheadPx` of road: how much the road
   *  turns in total, divided by the distance. The per-sample curvature spikes
   *  at control points (a 50-degree turn reads as a near-kink for a few
   *  samples), so a single sample's curve is the wrong signal for how fast a
   *  corner can be taken; the turn over the next stretch of road is the
   *  honest one. Returns radians per px, always >= 0. */
  function turnAhead(s, aheadPx) {
    const a0 = pointAt(s).angle;
    const a1 = pointAt(s + aheadPx).angle;
    let d = a1 - a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return Math.abs(d) / Math.max(1, aheadPx);
  }

  /** Closest centreline sample to (x, y) within a small window around distance s:
   *  used once the car already knows where it is along the track, so it can never
   *  snap to another leg of the circuit that happens to run nearby. */
  function local(x, y, s, half = 16) {
    const centre = indexAt(s);
    let best = centre;
    let bestD2 = Infinity;
    for (let k = -half; k <= half; k++) {
      const i = (centre + k + count) % count;
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    const p = samples[best];
    const lateral = (x - p.x) * -p.dy + (y - p.y) * p.dx;
    return { s: p.s, dist: Math.sqrt(bestD2), lateral, angle: p.angle, curve: p.curve };
  }

  return { samples, length, pointAt, nearest, maxCurveAhead, turnAhead, wrap, local };
}
