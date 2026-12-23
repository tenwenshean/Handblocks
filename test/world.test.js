import test from 'node:test';
import assert from 'node:assert/strict';
import { World, HEIGHT, cellsOf } from '../src/world.js';

const down = (w, x, z) => w.raycast([x + 0.5, 30, z + 0.5], [0, -1, 0]);

test('ray straight down hits the board, then stacks on blocks', () => {
  const w = new World();
  for (let y = 0; y < HEIGHT; y++) {
    const at = w.landing('cube', 0, down(w, 5, 5));
    assert.deepEqual([at.x, at.y, at.z], [5, y, 5]);
    assert.ok(w.add({ ...at, color: 0 }));
  }
  assert.equal(w.landing('cube', 0, down(w, 5, 5)), null, 'full column has no room');
});

test('ray that misses the board returns null', () => {
  const w = new World();
  assert.equal(w.raycast([-5, 5, -5], [-1, -1, 0]), null);
  assert.equal(w.raycast([8, 5, 8], [0, 1, 0]), null);
});

test('side hits attach beside the block without overlap', () => {
  const w = new World();
  w.add({ shape: 'cube', rot: 0, x: 8, y: 0, z: 8, color: 0 });
  const right = w.raycast([20, 0.5, 8.5], [-1, 0, 0]);
  assert.deepEqual(right.normal, [1, 0, 0]);
  assert.equal(w.landing('plank', 0, right).x, 9);
  const left = w.raycast([-3, 0.5, 8.5], [1, 0, 0]);
  assert.equal(w.landing('plank', 0, left).x, 5);
});

test('ray passes through the opening of an arch', () => {
  const w = new World();
  const a = w.add({ shape: 'arch', rot: 0, x: 4, y: 0, z: 4, color: 0 });
  assert.equal(w.raycast([5.5, 0.5, 20], [0, 0, -1]), null);
  assert.equal(w.raycast([4.5, 0.5, 20], [0, 0, -1]).id, a.id);
});

test('landings always fit, for random diagonal rays and every shape', () => {
  const w = new World();
  const shapes = ['cube', 'brick', 'plank', 'pillar', 'arch', 'roof', 'drum'];
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) {
    const o = [rnd() * 40 - 12, 18, rnd() * 40 - 12];
    const hit = w.raycast(o, [rnd() * 16 - o[0], -18, rnd() * 16 - o[2]]);
    if (!hit) continue;
    const at = w.landing(shapes[i % 7], i % 4, hit);
    if (at) assert.ok(w.add({ ...at, color: 0 }));
  }
  assert.ok(w.blocks.size > 50);
  const cells = [...w.blocks.values()].flatMap(cellsOf).map(String);
  assert.equal(new Set(cells).size, cells.length);
});

test('unsupported blocks fall, bridged ones stay', () => {
  const w = new World();
  const base = w.add({ shape: 'cube', rot: 0, x: 3, y: 0, z: 3, color: 0 });
  const mid = w.add({ shape: 'plank', rot: 0, x: 3, y: 1, z: 3, color: 0 });
  const other = w.add({ shape: 'cube', rot: 0, x: 5, y: 0, z: 3, color: 0 });
  w.remove(base.id);
  assert.equal(w.settle(), false);
  w.remove(other.id);
  assert.equal(w.settle(), true);
  assert.equal(w.blocks.get(mid.id).y, 0);
});

test('load survives corrupt saves', () => {
  const w = new World();
  w.load([null, { shape: 'nope' }, { id: 1, shape: 'cube', rot: 0, x: 1, y: 0, z: 1, color: 2 },
    { id: 2, shape: 'cube', rot: 0, x: 1, y: 0, z: 1, color: 2 }, { id: 3, shape: 'cube', rot: 0, x: 99, y: 0, z: 1, color: 2 }]);
  assert.equal(w.blocks.size, 1);
  w.load('junk');
  assert.equal(w.blocks.size, 0);
});
