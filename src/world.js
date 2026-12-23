// Pure block-world logic: a voxel grid, no rendering. Unit-tested in test/.
export const SIZE = 16;
export const HEIGHT = 14;

const box = (w, h, d) => {
  const out = [];
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) out.push([x, y, z]);
  return out;
};

export const SHAPES = {
  cube: { size: [1, 1, 1], cells: box(1, 1, 1) },
  brick: { size: [2, 1, 1], cells: box(2, 1, 1) },
  plank: { size: [3, 1, 1], cells: box(3, 1, 1) },
  pillar: { size: [1, 2, 1], cells: box(1, 2, 1) },
  arch: { size: [3, 2, 1], cells: box(3, 2, 1).filter(([x, y]) => !(x === 1 && y === 0)) },
  roof: { size: [2, 1, 1], cells: box(2, 1, 1) },
  drum: { size: [1, 1, 1], cells: box(1, 1, 1) },
};

export function sizeOf(shape, rot) {
  const [w, h, d] = SHAPES[shape].size;
  return rot % 2 ? [d, h, w] : [w, h, d];
}

// Every shape is symmetric under a half turn, so only odd quarter turns matter.
export function cellsOf(b) {
  return SHAPES[b.shape].cells.map(([x, y, z]) =>
    b.rot % 2 ? [b.x + z, b.y + y, b.z + x] : [b.x + x, b.y + y, b.z + z]);
}

const key = (x, y, z) => x + y * 64 + z * 4096;
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export class World {
  blocks = new Map();
  grid = new Map();
  nextId = 1;

  at(x, y, z) { return this.grid.get(key(x, y, z)); }

  fits(b) {
    return cellsOf(b).every(([x, y, z]) =>
      x >= 0 && z >= 0 && y >= 0 && x < SIZE && z < SIZE && y < HEIGHT && !this.at(x, y, z));
  }

  add(b) {
    if (!this.fits(b)) return null;
    const block = { ...b, id: b.id ?? this.nextId++ };
    this.nextId = Math.max(this.nextId, block.id + 1);
    this.blocks.set(block.id, block);
    for (const c of cellsOf(block)) this.grid.set(key(...c), block.id);
    return block;
  }

  remove(id) {
    const b = this.blocks.get(id);
    if (!b) return null;
    for (const c of cellsOf(b)) this.grid.delete(key(...c));
    this.blocks.delete(id);
    return b;
  }

  /** Walk a ray through the grid. Returns { id, cell, normal }; id is null for the board. */
  raycast(o, d) {
    const max = [SIZE, HEIGHT, SIZE];
    let t0 = 0, t1 = Infinity, axis = -1;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) {
        if (o[i] < 0 || o[i] > max[i]) return null;
        continue;
      }
      let a = -o[i] / d[i], b = (max[i] - o[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      if (a > t0) { t0 = a; axis = i; }
      t1 = Math.min(t1, b);
    }
    if (t0 >= t1) return null;

    const step = d.map(Math.sign);
    const cell = o.map((v, i) => Math.min(max[i] - 1, Math.max(0, Math.floor(v + d[i] * t0 + step[i] * 1e-7))));
    const next = d.map((v, i) => (v ? (cell[i] + (step[i] > 0 ? 1 : 0) - o[i]) / v : Infinity));
    const delta = d.map((v) => (v ? Math.abs(1 / v) : Infinity));

    for (;;) {
      const id = this.at(...cell);
      if (id) {
        const normal = [0, 0, 0];
        if (axis >= 0) normal[axis] = -step[axis]; else normal[1] = 1;
        return { id, cell, normal };
      }
      axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : (next[1] < next[2] ? 1 : 2);
      const moved = [...cell];
      moved[axis] += step[axis];
      if (axis === 1 && moved[1] < 0) return { id: null, cell: moved, normal: [0, 1, 0] };
      if (moved[axis] < 0 || moved[axis] >= max[axis]) return null;
      cell[axis] = moved[axis];
      next[axis] += delta[axis];
    }
  }

  /** Where a block would land if dropped against a raycast hit. Null if there is no room. */
  landing(shape, rot, hit) {
    const size = sizeOf(shape, rot);
    const pos = [0, 1, 2].map((i) => {
      const c = hit.cell[i] + hit.normal[i];
      if (i === 1) return hit.normal[1] < 0 ? c - size[1] + 1 : c;
      if (hit.normal[i] > 0) return c;
      if (hit.normal[i] < 0) return c - size[i] + 1;
      return c - Math.floor((size[i] - 1) / 2);
    });
    pos[0] = Math.min(SIZE - size[0], Math.max(0, pos[0]));
    pos[2] = Math.min(SIZE - size[2], Math.max(0, pos[2]));
    const b = { shape, rot, x: pos[0], y: Math.max(0, pos[1]), z: pos[2] };
    // Blocked? Ride up until it rests on whatever is in the way.
    for (; b.y < HEIGHT; b.y++) if (this.fits(b)) return b;
    return null;
  }

  /** Drop anything no longer connected to the board. Returns true if something fell. */
  settle() {
    let fell = false;
    for (;;) {
      const seen = new Set();
      const flood = (seed) => {
        const group = [], queue = [seed];
        seen.add(seed);
        while (queue.length) {
          const id = queue.pop();
          group.push(id);
          for (const [x, y, z] of cellsOf(this.blocks.get(id))) {
            for (const [dx, dy, dz] of SIDES) {
              const n = this.at(x + dx, y + dy, z + dz);
              if (n && !seen.has(n)) { seen.add(n); queue.push(n); }
            }
          }
        }
        return group;
      };
      for (const b of this.blocks.values()) if (b.y === 0 && !seen.has(b.id)) flood(b.id);
      const loose = [...this.blocks.keys()].find((id) => !seen.has(id));
      if (loose === undefined) return fell;
      const group = flood(loose).map((id) => this.remove(id));
      // A disconnected group has empty cells directly beneath it, so one step always fits.
      for (const b of group) this.add({ ...b, y: b.y - 1 });
      fell = true;
    }
  }

  top() {
    let t = 0;
    for (const b of this.blocks.values()) t = Math.max(t, b.y + SHAPES[b.shape].size[1]);
    return t;
  }

  serialize() { return [...this.blocks.values()].map((b) => ({ ...b })); }

  load(list) {
    this.blocks.clear();
    this.grid.clear();
    if (!Array.isArray(list)) return;
    for (const b of list) {
      const ok = b && Object.hasOwn(SHAPES, b.shape) && [b.id, b.rot, b.x, b.y, b.z, b.color].every(Number.isInteger)
        && b.id > 0 && b.rot >= 0 && !this.blocks.has(b.id);
      if (ok) this.add({ id: b.id, shape: b.shape, rot: b.rot, x: b.x, y: b.y, z: b.z, color: b.color });
    }
  }
}
