import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SHAPES, SIZE, sizeOf } from './world.js';
import { COLORS, GEOMETRY } from './shapes.js';

const HALF = SIZE / 2;
const TRAY = Object.keys(SHAPES);
const FOV = 35;
const TRAY_Z = 12;
const HAND_Z = 9;
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

// Shared, never disposed: dropping the last user of a material makes three.js recompile its
// shader next time, which freezes the game for up to a second.
const solid = COLORS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
const lit = COLORS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: 0x4a4a4a }));
const ghostly = COLORS.map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, transparent: true, opacity: 0.4, depthWrite: false }));
const glove = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
const gloveShut = new THREE.MeshStandardMaterial({ color: 0xffc34d, roughness: 0.45 });
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const UP = new THREE.Vector3(0, 1, 0);

export class Stage {
  meshes = new Map();
  holds = new Map();
  hands = new Map();
  orbit = { theta: 0.65, phi: 1.0, radius: 28, y: 1.5 };
  view = { ...this.orbit };
  color = 0;
  trayShown = false;

  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.autoClear = false;

    const pmrem = new THREE.PMREMGenerator(r);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9fd0e6);
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.45;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);

    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.position.set(-9, 18, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 45 });
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);
    this.addBoard();

    // The tray and hands live in their own pass, always in front of the world.
    this.front = new THREE.Scene();
    this.front.environment = env;
    this.front.environmentIntensity = 0.6;
    this.frontCam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
    const key = new THREE.DirectionalLight(0xfff1d6, 2.2);
    key.position.set(-4, 8, 6);
    this.front.add(key);

    this.tray = TRAY.map((shape) => {
      const mesh = new THREE.Mesh(GEOMETRY[shape], solid[0]);
      const pivot = new THREE.Group();
      mesh.position.y = -SHAPES[shape].size[1] / 2;
      pivot.add(mesh);
      this.front.add(pivot);
      return { shape, pivot, mesh, scale: 1, base: 1 };
    });
    this.shelf = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x14304a, toneMapped: false }));
    this.front.add(this.shelf);
    this.resize();
  }

  addBoard() {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(SIZE + 1, 0.6, SIZE + 1),
      new THREE.MeshStandardMaterial({ color: 0xc98f52, roughness: 0.75 }),
    );
    base.position.y = -0.33;
    base.receiveShadow = true;
    this.scene.add(base);
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(SIZE, 0.06, SIZE),
      new THREE.MeshStandardMaterial({ color: 0xe9f0e4, roughness: 0.9 }),
    );
    top.position.y = -0.03;
    top.receiveShadow = true;
    this.scene.add(top);
    const grid = new THREE.GridHelper(SIZE, SIZE, 0x7fa39a, 0xb4c9be);
    grid.position.y = 0.004;
    this.scene.add(grid);
  }

  /** Draw one of everything at load so no shader is first compiled mid-game. */
  warmUp() {
    const held = { shape: 'cube', rot: 0, color: 0 };
    const joints = Array.from({ length: 21 }, (_, i) => ({ x: i * 0.004, y: 0, z: 0 }));
    this.scene.updateMatrixWorld();
    this.showTray(true);
    this.setHold('warm', held, { ...held, x: 8, y: 0, z: 8 });
    this.setHand('warm', 0, 0, joints, false);
    this.render(0.001);
    this.setHold('warm');
    this.setHand('warm');
    this.showTray(false);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.w = w; this.h = h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    for (const c of [this.camera, this.frontCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
    // Lay the tray out along the bottom edge, whatever the window shape.
    const viewH = 2 * Math.tan((FOV * Math.PI) / 360) * TRAY_Z, viewW = viewH * (w / h);
    const pitch = Math.min(1.45, (viewW * 0.96) / TRAY.length);
    this.trayTop = h - (pitch * 1.25 / viewH) * h;
    this.tray.forEach((t, i) => {
      t.base = pitch / 3.1;
      t.pivot.position.set((i - (TRAY.length - 1) / 2) * pitch, -viewH / 2 + pitch * 0.62, -TRAY_Z);
      t.px = w / 2 + (t.pivot.position.x / viewW) * w;
      t.half = ((pitch / viewW) * w) / 2;
    });
    const back = (TRAY_Z + 3) / TRAY_Z, shelfH = ((h - this.trayTop) / h) * viewH;
    this.shelf.scale.set(viewW * back * 1.01, shelfH * back, 1);
    this.shelf.position.set(0, (-viewH / 2 + shelfH / 2) * back, -TRAY_Z * back);
    this.showTray(this.trayShown);
    document.documentElement.style.setProperty('--tray', `${h - this.trayTop}px`);
  }

  /** Centre the board in whatever part of the window the panel or tray leaves free. */
  showTray(shown) {
    this.trayShown = shown;
    this.shelf.visible = shown;
    for (const t of this.tray) t.pivot.visible = shown;
    const { w, h } = this, wide = w > 640;
    const dx = shown ? 0 : wide ? -w * 0.17 : 0, dy = shown ? (h - this.trayTop) / 2 : wide ? 0 : h * 0.28;
    this.camera.setViewOffset(w, h, dx, dy, w, h);
  }

  trayAt(x, y) {
    if (y < this.trayTop) return null;
    return this.tray.find((t) => Math.abs(x - t.px) < t.half)?.shape ?? null;
  }

  /** Pixel position to a ray in grid space. */
  ray(x, y) {
    const v = new THREE.Vector3((x / this.w) * 2 - 1, 1 - (y / this.h) * 2, 0.5).unproject(this.camera);
    const d = v.sub(this.camera.position).normalize(), p = this.camera.position;
    return { o: [p.x + HALF, p.y, p.z + HALF], d: d.toArray(), at: (t) => p.clone().addScaledVector(d, t) };
  }

  place(b, out = new THREE.Vector3()) {
    const [w, , d] = sizeOf(b.shape, b.rot);
    return out.set(b.x + w / 2 - HALF, b.y, b.z + d / 2 - HALF);
  }

  /** Make the meshes match the world. `from` maps a block id to where it should drop in from. */
  sync(world, from = new Map()) {
    for (const [id, m] of this.meshes) if (!world.blocks.has(id)) this.dropMesh(id, m);
    for (const b of world.blocks.values()) {
      let m = this.meshes.get(b.id);
      if (m && (m.userData.shape !== b.shape || m.userData.color !== b.color)) { this.dropMesh(b.id, m); m = null; }
      if (!m) {
        m = new THREE.Mesh(GEOMETRY[b.shape], solid[b.color]);
        m.castShadow = m.receiveShadow = true;
        m.userData = { shape: b.shape, color: b.color, goal: new THREE.Vector3(), vy: 0 };
        this.place(b, m.position);
        if (from.has(b.id)) m.position.copy(from.get(b.id));
        this.scene.add(m);
        this.meshes.set(b.id, m);
      }
      this.place(b, m.userData.goal);
      m.rotation.y = -b.rot * Math.PI / 2;
    }
  }

  dropMesh(id, m) {
    this.scene.remove(m);
    this.meshes.delete(id);
  }

  setHold(id, held, landing, ray) {
    let h = this.holds.get(id);
    if (!held) {
      if (!h) return null;
      const pos = h.mesh.position.clone();
      this.scene.remove(h.mesh, h.ghost);
      this.holds.delete(id);
      return pos;
    }
    const goal = landing ? this.place(landing).add(new THREE.Vector3(0, 0.55, 0)) : ray.at(this.view.radius * 0.7);
    if (!h) {
      const mesh = new THREE.Mesh(GEOMETRY[held.shape], solid[held.color]);
      mesh.castShadow = mesh.receiveShadow = true;
      const ghost = new THREE.Mesh(GEOMETRY[held.shape], ghostly[held.color]);
      ghost.receiveShadow = true;
      mesh.position.copy(held.from ? this.place(held.from) : ray ? ray.at(this.view.radius * 0.5) : goal);
      mesh.rotation.y = -held.rot * Math.PI / 2;
      this.scene.add(mesh, ghost);
      this.holds.set(id, h = { mesh, ghost });
    }
    h.goal = goal;
    h.turn = -held.rot * Math.PI / 2;
    h.ghost.visible = !!landing;
    if (landing) { this.place(landing, h.ghost.position); h.ghost.rotation.y = h.turn; }
    return null;
  }

  setHand(id, x, y, world, pinching) {
    let h = this.hands.get(id);
    if (!world) {
      if (h) { this.front.remove(h.group); h.joints.dispose(); h.bones.dispose(); this.hands.delete(id); }
      return;
    }
    if (!h) {
      const joints = new THREE.InstancedMesh(Stage.ball, glove, 21);
      const bones = new THREE.InstancedMesh(Stage.stick, glove, BONES.length);
      joints.frustumCulled = bones.frustumCulled = false;
      const group = new THREE.Group();
      const ring = new THREE.Group(); // dark on light and light on dark, so it shows over everything
      ring.add(new THREE.Mesh(Stage.ringOuter, Stage.ringDark), new THREE.Mesh(Stage.ring, Stage.ringLight));
      ring.children[0].renderOrder = 5;
      ring.children[1].renderOrder = 6;
      group.add(joints, bones, ring);
      this.front.add(group);
      this.hands.set(id, h = { group, joints, bones, ring, pts: null, squeeze: 1 });
    }
    const viewH = 2 * Math.tan((FOV * Math.PI) / 360) * HAND_Z;
    h.at = new THREE.Vector3((x / this.w - 0.5) * viewH * this.camera.aspect, (0.5 - y / this.h) * viewH, -HAND_Z);
    const s = 8.5, cx = (world[4].x + world[8].x) / 2, cy = (world[4].y + world[8].y) / 2, cz = (world[4].z + world[8].z) / 2;
    // Mirror x, flip y, keep z: reaching toward the webcam reaches into the scene.
    h.next = world.map((p) => new THREE.Vector3(-(p.x - cx) * s, -(p.y - cy) * s, (p.z - cz) * s));
    h.pts ??= h.next.map((p) => p.clone());
    h.pinching = pinching;
  }

  highlight(id, shape) { this.hotId = id; this.hotTray = shape; }

  render(dt) {
    const { orbit: o, view: v, camera: c } = this;
    const k = ease(dt, 10);
    for (const key of ['theta', 'phi', 'radius', 'y']) v[key] += (o[key] - v[key]) * k;
    const fit = Math.max(1, 1.25 / c.aspect); // step back on narrow windows
    const r = v.radius * fit;
    c.position.set(Math.sin(v.theta) * Math.sin(v.phi) * r, v.y + Math.cos(v.phi) * r, Math.cos(v.theta) * Math.sin(v.phi) * r);
    c.lookAt(0, v.y - 1.2, 0);
    c.updateMatrixWorld();

    for (const [id, m] of this.meshes) {
      const u = m.userData;
      m.position.x += (u.goal.x - m.position.x) * ease(dt, 25);
      m.position.z += (u.goal.z - m.position.z) * ease(dt, 25);
      if (m.position.y > u.goal.y) {
        u.vy -= 45 * dt;
        m.position.y += u.vy * dt;
        if (m.position.y <= u.goal.y) { m.position.y = u.goal.y; u.vy = u.vy < -4 ? -u.vy * 0.22 : 0; if (u.vy) m.position.y += 1e-4; }
      } else { m.position.y = u.goal.y; u.vy = 0; }
      m.material = (id === this.hotId ? lit : solid)[u.color];
    }
    for (const h of this.holds.values()) {
      h.mesh.position.lerp(h.goal, ease(dt, 20));
      h.mesh.rotation.y += (h.turn - h.mesh.rotation.y) * ease(dt, 18);
    }
    for (const t of this.tray) {
      const hot = t.shape === this.hotTray;
      t.mesh.material = solid[this.color];
      t.scale += ((hot ? 1.25 : 1) - t.scale) * ease(dt, 14);
      t.pivot.scale.setScalar(t.base * t.scale);
      t.pivot.rotation.set(0.42, hot ? t.pivot.rotation.y + dt * 1.2 : 0.55, 0);
    }
    for (const h of this.hands.values()) this.drawHand(h, dt);

    this.renderer.clear();
    this.renderer.render(this.scene, c);
    this.renderer.clearDepth();
    this.renderer.render(this.front, this.frontCam);
  }

  drawHand(h, dt) {
    h.group.position.copy(h.at);
    h.pts.forEach((p, i) => p.lerp(h.next[i], ease(dt, 25)));
    h.joints.material = h.bones.material = h.pinching ? gloveShut : glove;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new THREE.Vector3(), mid = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    h.pts.forEach((p, i) => h.joints.setMatrixAt(i, m.compose(p, q.identity(), one)));
    BONES.forEach(([a, b], i) => {
      d.subVectors(h.pts[b], h.pts[a]);
      const len = d.length() || 1e-4;
      q.setFromUnitVectors(UP, d.divideScalar(len));
      mid.addVectors(h.pts[a], h.pts[b]).multiplyScalar(0.5);
      h.bones.setMatrixAt(i, m.compose(mid, q, new THREE.Vector3(1, len, 1)));
    });
    h.joints.instanceMatrix.needsUpdate = h.bones.instanceMatrix.needsUpdate = true;
    h.squeeze += ((h.pinching ? 0.55 : 1) - h.squeeze) * ease(dt, 20);
    h.ring.scale.setScalar(h.squeeze);
  }

  static ball = new THREE.SphereGeometry(0.055, 16, 12);
  static stick = new THREE.CylinderGeometry(0.034, 0.034, 1, 10);
  static ring = new THREE.RingGeometry(0.12, 0.15, 40);
  static ringOuter = new THREE.RingGeometry(0.105, 0.165, 40);
  static ringDark = new THREE.MeshBasicMaterial({ color: 0x14304a, depthTest: false, transparent: true });
  static ringLight = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, toneMapped: false });
}
