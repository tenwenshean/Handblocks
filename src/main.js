import '@fontsource-variable/fredoka';
import './style.css';
import { World } from './world.js';
import { Stage } from './scene.js';
import { HandTracker } from './tracker.js';
import { Twist } from './gesture.js';
import { COLORS, COLOR_NAMES } from './shapes.js';
import { sound } from './sound.js';

const $ = (id) => document.getElementById(id);
const SAVE = 'hand-blocks-v1';
const RELEASE_LOOKBACK = 110; // ms: opening the fingers nudges the hand, so drop where it was just before

const stage = new Stage($('stage'));
const world = new World();
const tracker = new HandTracker($('video'));
const pointers = new Map();
let undoStack = [];
let color = 0;
let mode = 'intro'; // intro | hands | mouse

/* ---------- saving and undo ---------- */

const STARTER = [
  ['arch', 0, 6, 0, 7, 3], ['pillar', 0, 5, 0, 7, 0], ['pillar', 0, 9, 0, 7, 0], ['plank', 0, 6, 2, 7, 1],
  ['roof', 0, 6, 3, 7, 0], ['drum', 0, 5, 2, 7, 5], ['drum', 0, 9, 2, 7, 5], ['cube', 0, 11, 0, 9, 2], ['brick', 1, 3, 0, 9, 4],
].map(([shape, rot, x, y, z, c], i) => ({ id: i + 1, shape, rot, x, y, z, color: c }));

function snapshot() {
  // Blocks in the air count as still being where they were picked up.
  const list = world.serialize();
  for (const p of pointers.values()) if (p.held?.from) list.push({ ...p.held.from });
  return JSON.stringify(list);
}

function loadSaved() {
  try { return JSON.parse(localStorage.getItem(SAVE)) ?? STARTER; } catch { return STARTER; }
}

world.load(loadSaved());
let committed = snapshot();
stage.sync(world);

function commit() {
  const now = snapshot();
  if (now !== committed) {
    undoStack.push(committed);
    if (undoStack.length > 100) undoStack.shift();
    committed = now;
    persist();
  }
}

function persist() {
  try { localStorage.setItem(SAVE, committed); } catch { /* private mode: play on without saving */ }
  $('undo').disabled = !undoStack.length;
  $('clear').disabled = committed === '[]';
  stage.orbit.y = 1.5 + world.top() * 0.3;
}

function restore(json) {
  for (const p of pointers.values()) if (p.held) { stage.setHold(p.id); p.held = null; p.mode = 'done'; }
  world.load(JSON.parse(json));
  committed = json;
  stage.sync(world);
  persist();
}

/* ---------- picking up, moving, dropping ---------- */

function aim(p) {
  p.ray = stage.ray(p.x, p.y);
  p.overTray = p.y > stage.trayTop;
  p.button = p.hand && !p.held ? buttonAt(p.x, p.y) : null;
  p.shape = p.button || p.held ? null : stage.trayAt(p.x, p.y);
  p.hit = p.overTray || p.button ? null : world.raycast(p.ray.o, p.ray.d);
}

function down(p, now) {
  aim(p);
  p.lastX = p.x; p.lastY = p.y;
  if (p.button) {
    p.mode = 'done';
    p.button.click();
  } else if (p.shape) {
    hold(p, { shape: p.shape, rot: 0, color }, now);
  } else if (p.hit?.id) {
    const from = world.remove(p.hit.id);
    hold(p, { shape: from.shape, rot: from.rot, color: from.color, from }, now);
    stage.sync(world);
  } else {
    p.mode = p.overTray ? 'done' : 'orbit';
  }
}

function hold(p, held, now) {
  p.mode = 'hold';
  p.held = held;
  p.trail = [];
  p.twist = p.hand ? new Twist(p.roll) : null;
  sound.knock(620, 0.12, 0.06);
  carry(p, now);
}

function carry(p, now) {
  aim(p);
  if (p.twist) turn(p, p.twist.update(p.roll));
  p.landing = p.hit ? world.landing(p.held.shape, p.held.rot, p.hit) : null;
  p.trail.push({ t: now, landing: p.landing, hit: !!p.hit });
  while (p.trail.length > 2 && p.trail[1].t < now - RELEASE_LOOKBACK) p.trail.shift();
  stage.setHold(p.id, p.held, p.landing, p.ray);
}

function turn(p, step) {
  if (!step) return;
  p.held.rot = (p.held.rot + step + 4) % 4;
  p.trail = [];
  sound.knock(780, 0.08, 0.04);
}

function up(p, { cancel = false } = {}) {
  if (p.held) {
    const { held } = p;
    const was = p.hand && p.trail.length ? p.trail[0] : { landing: p.landing, hit: !!p.hit };
    let spot = was.landing && world.fits(was.landing) ? was.landing : null;
    // Put it back where it came from if tracking was lost or there was no room.
    if (cancel || (was.hit && !spot)) spot = held.from && world.fits(held.from) ? held.from : null;
    p.held = null;
    const pos = stage.setHold(p.id);
    const from = new Map();
    if (spot) {
      const b = world.add({ id: held.from?.id, shape: held.shape, rot: spot.rot, x: spot.x, y: spot.y, z: spot.z, color: held.color });
      from.set(b.id, pos);
      setTimeout(() => sound.knock(300 + b.y * 28, 0.3), 90);
    } else {
      sound.knock(200, 0.12, 0.14);
      if (held.from) toast('Block put away. Undo brings it back.');
    }
    world.settle();
    stage.sync(world, from);
    commit();
  }
  p.mode = 'idle';
}

/* ---------- turning and zooming the view ---------- */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const zoom = (f) => { stage.orbit.radius = clamp(stage.orbit.radius * f, 11, 42); };

function steerView() {
  const free = [...pointers.values()].filter((p) => p.mode === 'orbit');
  if (free.length >= 2) {
    const [a, b] = free;
    const before = Math.hypot(a.lastX - b.lastX, a.lastY - b.lastY), after = Math.hypot(a.x - b.x, a.y - b.y);
    if (before > 20 && after > 20) zoom(before / after);
  }
  for (const p of free) {
    stage.orbit.theta -= ((p.x - p.lastX) / stage.h) * 3.2 / free.length;
    stage.orbit.phi = clamp(stage.orbit.phi - ((p.y - p.lastY) / stage.h) * 2.2 / free.length, 0.25, 1.45);
    p.lastX = p.x; p.lastY = p.y;
  }
}

/* ---------- hands ---------- */

function buttonAt(x, y) {
  let best = null, bestD = Infinity;
  for (const el of document.querySelectorAll('[data-pinch]:not(:disabled)')) {
    const r = el.getBoundingClientRect(), pad = 14; // fingers are less exact than a mouse
    if (x < r.left - pad || x > r.right + pad || y < r.top - pad || y > r.bottom + pad) continue;
    const d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2);
    if (d < bestD) { best = el; bestD = d; }
  }
  return best;
}

function updateHands(now) {
  if (tracker.poll(now)) {
    drawPreview();
    for (const tr of tracker.tracks) {
      if (tr.seen !== now) continue;
      let p = pointers.get(tr.id);
      if (!p) pointers.set(tr.id, p = { id: tr.id, hand: true, mode: 'idle', held: null });
      const g = tr.gesture;
      p.x = g.x * stage.w;
      p.y = g.y * stage.h;
      p.roll = g.roll;
      if (g.pinching && !p.pinching) { p.pinching = true; down(p, now); }
      else if (!g.pinching && p.pinching) { p.pinching = false; up(p); }
      stage.setHand(p.id, p.x, p.y, tr.world, g.pinching);
    }
  }
  for (const p of [...pointers.values()]) {
    if (p.hand && !tracker.tracks.some((t) => t.id === p.id)) {
      up(p, { cancel: true });
      stage.setHand(p.id);
      pointers.delete(p.id);
    }
  }
}

const preview = $('preview').getContext('2d');
function drawPreview() {
  const v = $('video'), c = preview.canvas;
  c.height = Math.round(c.width * v.videoHeight / v.videoWidth);
  preview.save();
  preview.scale(-1, 1);
  preview.drawImage(v, -c.width, 0, c.width, c.height);
  preview.restore();
  for (const t of tracker.tracks) {
    preview.fillStyle = t.gesture.pinching ? '#ffc34d' : '#ffffff';
    for (const [i, p] of t.landmarks.entries()) {
      preview.beginPath();
      preview.arc((1 - p.x) * c.width, p.y * c.height, i === 4 || i === 8 ? 6 : 3, 0, 7);
      preview.fill();
    }
  }
}

/* ---------- mouse and touch, always available ---------- */

const canvas = $('stage');
const mouse = { id: 'mouse', hand: false, mode: 'idle', held: null };
canvas.addEventListener('pointerdown', (e) => {
  if (mode === 'intro' || !e.isPrimary || e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  mouse.x = e.clientX; mouse.y = e.clientY;
  pointers.set('mouse', mouse);
  down(mouse, performance.now());
});
canvas.addEventListener('pointermove', (e) => {
  if (mode === 'intro' || !e.isPrimary) return;
  mouse.x = e.clientX; mouse.y = e.clientY;
  pointers.set('mouse', mouse);
});
canvas.addEventListener('pointerup', (e) => {
  if (!e.isPrimary || !pointers.has('mouse')) return;
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (mouse.held) carry(mouse, performance.now());
  up(mouse);
});
canvas.addEventListener('pointercancel', () => up(mouse, { cancel: true }));
canvas.addEventListener('pointerleave', () => { if (mouse.mode === 'idle') pointers.delete('mouse'); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
addEventListener('keydown', (e) => {
  if (mode === 'intro') return;
  if (e.key.toLowerCase() === 'r' && mouse.held) turn(mouse, 1);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
});
addEventListener('resize', () => stage.resize());

/* ---------- interface ---------- */

COLORS.forEach((c, i) => {
  const b = document.createElement('button');
  b.dataset.pinch = '';
  b.style.setProperty('--c', `#${c.toString(16).padStart(6, '0')}`);
  b.setAttribute('aria-label', COLOR_NAMES[i]);
  b.addEventListener('click', () => setColor(i));
  $('colors').append(b);
});
function setColor(i) {
  color = stage.color = i;
  [...$('colors').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
  sound.knock(520 + i * 60, 0.1, 0.05);
}

function undo() { if (undoStack.length) { restore(undoStack.pop()); sound.knock(360, 0.15); } }
$('undo').addEventListener('click', undo);
$('clear').addEventListener('click', () => {
  undoStack.push(committed);
  restore('[]');
  toast('Board cleared. Undo brings it back.');
});
$('sound').addEventListener('click', (e) => {
  sound.on = !sound.on;
  e.currentTarget.textContent = sound.on ? 'Sound on' : 'Sound off';
});

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600);
}

const PROBLEMS = {
  NotAllowedError: 'Camera access is blocked. Allow it from the camera icon in the address bar, then try again.',
  NotFoundError: 'No camera was found. Plug one in and try again, or play with the mouse.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
  InsecureContext: 'The camera only works on https or localhost.',
};

async function startHands() {
  sound.unlock();
  $('start').disabled = true;
  $('problem').textContent = '';
  try {
    await tracker.start((s) => { $('start').textContent = s; });
    for (const t of tracker.stream.getVideoTracks()) {
      t.addEventListener('ended', () => {
        tracker.stop();
        show('intro');
        $('problem').textContent = 'The camera was disconnected. Your blocks are saved.';
      });
    }
    show('hands');
  } catch (e) {
    console.error(e);
    $('problem').textContent = PROBLEMS[e.name] ?? 'Hand tracking could not start. Reload the page, or play with the mouse.';
  }
  $('start').disabled = false;
  $('start').textContent = 'Turn on camera';
}
$('start').addEventListener('click', startHands);
$('camera').addEventListener('click', startHands);
$('mouse').addEventListener('click', () => { sound.unlock(); show('mouse'); });

function show(next) { mode = next; document.body.dataset.mode = next; $('intro').inert = next !== 'intro'; stage.showTray(next !== 'intro'); }

let hintText = '';
function hint() {
  const ps = [...pointers.values()], hands = ps.filter((p) => p.hand);
  const held = ps.find((p) => p.held);
  let t;
  if (held) {
    const drop = held.hand ? 'Open your fingers' : 'Let go';
    if (held.overTray || !held.hit) t = `${drop} here to put the block away`;
    else if (!held.landing) t = 'No room here';
    else t = held.hand ? 'Open your fingers to drop. Twist your wrist to turn it.' : 'Let go to drop. Press R to turn it.';
  } else if (mode === 'hands' && !hands.length) t = 'Hold a hand up to the camera';
  else if (ps.some((p) => p.mode === 'orbit')) t = mode === 'hands' ? 'Turning the view. Pinch with both hands to zoom.' : 'Turning the view. Scroll to zoom.';
  else t = mode === 'hands' ? 'Pinch a block to pick it up. Pinch empty space to turn the view.' : 'Drag a block to pick it up. Drag empty space to turn the view.';
  if (t !== hintText) $('hint').textContent = hintText = t;
}

/* ---------- loop ---------- */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (mode === 'hands') updateHands(now);
  if (mode === 'intro') stage.orbit.theta += dt * 0.08;

  let hot = null, hotTray = null;
  const buttons = new Set();
  for (const p of pointers.values()) {
    if (p.held) carry(p, now);
    else if (p.mode === 'idle') {
      aim(p);
      hot ??= p.hit?.id;
      hotTray ??= p.shape;
      if (p.button) buttons.add(p.button);
    }
  }
  steerView();
  stage.highlight(hot, hotTray);
  canvas.style.cursor = mouse.held || mouse.mode === 'orbit' ? 'grabbing' : hot || hotTray ? 'grab' : 'default';
  document.querySelectorAll('[data-pinch]').forEach((b) => b.classList.toggle('hot', buttons.has(b)));
  hint();
  stage.render(dt);
  requestAnimationFrame(frame);
}
setColor(0);
persist();
stage.warmUp();
show('intro');
requestAnimationFrame(frame);

if (import.meta.env.DEV) window.__game = { world, stage, tracker, pointers, get undo() { return undoStack; } };
