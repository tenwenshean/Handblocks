// Turns raw hand landmarks into a steady cursor, a pinch, and a wrist twist. Pure logic.
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const DEG = Math.PI / 180;

/** One Euro filter: heavy smoothing when still, almost none when moving fast. */
export class OneEuro {
  constructor(minCutoff = 1.4, beta = 6) { this.minCutoff = minCutoff; this.beta = beta; this.v = null; this.dv = 0; }
  next(x, dt) {
    if (this.v === null) return (this.v = x);
    const alpha = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt));
    this.dv += alpha(1) * ((x - this.v) / dt - this.dv);
    return (this.v += alpha(this.minCutoff + this.beta * Math.abs(this.dv)) * (x - this.v));
  }
}

export const PINCH_ON = 0.32;
export const PINCH_OFF = 0.48;

/** Thumb-to-index gap as a fraction of palm size, so it works at any distance from the camera. */
export function pinchRatio(lm, aspect) {
  const p = (i) => ({ x: lm[i].x * aspect, y: lm[i].y, z: lm[i].z * aspect });
  const palm = Math.max(dist(p(0), p(9)), dist(p(5), p(17)) * 1.15, 1e-4);
  return dist(p(4), p(8)) / palm;
}

// The comfortable middle of the camera frame reaches every edge of the screen.
const AREA = { x0: 0.14, x1: 0.86, y0: 0.14, y1: 0.76 };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

export class HandGesture {
  fx = new OneEuro();
  fy = new OneEuro();
  pinching = false;
  openFrames = 0;
  last = null;
  roll = 0;

  update(lm, aspect, t) {
    const dt = this.last === null ? 1 / 30 : Math.min(0.2, Math.max(0.001, (t - this.last) / 1000));
    this.last = t;

    const mx = 1 - (lm[4].x + lm[8].x) / 2; // mirrored, like looking in a mirror
    const my = (lm[4].y + lm[8].y) / 2;
    this.x = clamp01((this.fx.next(mx, dt) - AREA.x0) / (AREA.x1 - AREA.x0));
    this.y = clamp01((this.fy.next(my, dt) - AREA.y0) / (AREA.y1 - AREA.y0));

    this.ratio = pinchRatio(lm, aspect);
    if (!this.pinching) {
      this.pinching = this.ratio < PINCH_ON;
      this.openFrames = 0;
    } else {
      // Two open frames in a row, so one noisy frame never drops a block.
      this.openFrames = this.ratio > PINCH_OFF ? this.openFrames + 1 : 0;
      if (this.openFrames >= 2) this.pinching = false;
    }

    // Roll of the knuckle line. Ignored when seen edge-on, where it is just noise.
    const kx = -(lm[17].x - lm[5].x) * aspect, ky = lm[17].y - lm[5].y;
    const palm = Math.hypot((lm[9].x - lm[0].x) * aspect, lm[9].y - lm[0].y);
    if (Math.hypot(kx, ky) > palm * 0.3) this.roll += wrap(Math.atan2(ky, kx) - this.roll) * 0.5;
    return this;
  }
}

/** A quarter turn per wrist twist; relax the wrist to arm the next one. */
export class Twist {
  constructor(roll) { this.ref = roll; this.armed = true; }
  update(roll) {
    const d = wrap(roll - this.ref);
    if (this.armed && Math.abs(d) > 35 * DEG) { this.armed = false; return Math.sign(d); }
    if (!this.armed && Math.abs(d) < 18 * DEG) this.armed = true;
    return 0;
  }
}

/** Keep identities stable between frames by matching each hand to the nearest previous one. */
export function matchHands(tracks, wrists, maxJump = 0.3) {
  const pairs = [];
  tracks.forEach((tr, i) => wrists.forEach((w, j) => {
    const d = Math.hypot(tr.wrist.x - w.x, tr.wrist.y - w.y);
    if (d < maxJump) pairs.push({ i, j, d });
  }));
  pairs.sort((a, b) => a.d - b.d);
  const out = wrists.map(() => -1), used = new Set();
  for (const { i, j } of pairs) if (out[j] < 0 && !used.has(i)) { out[j] = i; used.add(i); }
  return out;
}
