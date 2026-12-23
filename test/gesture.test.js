import test from 'node:test';
import assert from 'node:assert/strict';
import { HandGesture, OneEuro, Twist, matchHands } from '../src/gesture.js';

function hand({ x = 0.5, y = 0.5, gap = 0.1, scale = 1 }) {
  const lm = Array.from({ length: 21 }, () => ({ x, y, z: 0 }));
  lm[0] = { x, y: y + 0.25 * scale, z: 0 };
  lm[9] = { x, y: y + 0.05 * scale, z: 0 };
  lm[5] = { x: x + 0.04 * scale, y: y + 0.06 * scale, z: 0 };
  lm[17] = { x: x - 0.04 * scale, y: y + 0.06 * scale, z: 0 };
  lm[4] = { x: x - gap / 2, y, z: 0 };
  lm[8] = { x: x + gap / 2, y, z: 0 };
  return lm;
}

test('pinch has hysteresis and ignores a single open frame', () => {
  const g = new HandGesture(); let t = 0;
  const at = (gap) => g.update(hand({ gap }), 1, (t += 33)).pinching;
  assert.equal(at(0.12), false);
  assert.equal(at(0.04), true);
  assert.equal(at(0.08), true, 'between thresholds keeps holding');
  assert.equal(at(0.15), true, 'one noisy frame');
  assert.equal(at(0.04), true);
  at(0.15);
  assert.equal(at(0.15), false);
});

test('pinch is independent of distance to camera', () => {
  for (const scale of [0.4, 1, 2]) {
    assert.equal(new HandGesture().update(hand({ gap: 0.04 * scale, scale }), 1, 0).pinching, true);
    assert.equal(new HandGesture().update(hand({ gap: 0.12 * scale, scale }), 1, 0).pinching, false);
  }
});

test('cursor is mirrored and reaches the edges', () => {
  assert.equal(new HandGesture().update(hand({ x: 0.1 }), 1, 0).x, 1);
  assert.equal(new HandGesture().update(hand({ x: 0.9 }), 1, 0).x, 0);
});

test('filter calms jitter but follows real movement', () => {
  const f = new OneEuro(); const out = [];
  for (let i = 0; i < 90; i++) out.push(f.next(0.5 + (i % 2 ? 0.004 : -0.004), 1 / 30));
  const tail = out.slice(-20);
  assert.ok(Math.max(...tail) - Math.min(...tail) < 0.004);
  for (let i = 0; i < 8; i++) f.next(0.9, 1 / 30);
  assert.ok(Math.abs(f.v - 0.9) < 0.03);
});

test('one twist gives one quarter turn until relaxed', () => {
  const tw = new Twist(3.1); const r = (d) => tw.update(3.1 + d);
  assert.deepEqual([0.2, 0.7, 0.9, 0.1, -0.7].map(r), [0, 1, 0, 0, -1]);
});

test('hands keep identity when detection order swaps', () => {
  const tracks = [{ wrist: { x: 0.2, y: 0.5 } }, { wrist: { x: 0.8, y: 0.5 } }];
  assert.deepEqual(matchHands(tracks, [{ x: 0.78, y: 0.5 }, { x: 0.22, y: 0.5 }]), [1, 0]);
  assert.deepEqual(matchHands(tracks, [{ x: 0.5, y: 0.05 }]), [-1]);
});
