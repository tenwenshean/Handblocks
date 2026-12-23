import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const COLORS = [0xe4472f, 0xf6a81c, 0x3f9b52, 0x2467c9, 0x8a4fb0, 0xf7f3ea];
export const COLOR_NAMES = ['Red', 'Yellow', 'Green', 'Blue', 'Purple', 'White'];

const GAP = 0.025; // hairline between neighbours so each block reads separately

function rounded(w, h, d) {
  return new RoundedBoxGeometry(w - GAP, h - GAP / 2, d - GAP, 3, 0.07).translate(0, h / 2, 0);
}

function extruded(points, hole, depth) {
  const bevel = 0.05;
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  if (hole) hole(shape);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - GAP - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel,
    bevelThickness: bevel, bevelSegments: 3, curveSegments: 20,
  });
  return g.translate(0, 0, -(depth - GAP) / 2 + bevel);
}

function arch() {
  const s = 1.5 - GAP / 2, top = 2 - GAP / 2, r = 0.5;
  const pts = [[-s, 0], [-r, 0], [-r, 0.5]];
  for (let i = 1; i < 20; i++) {
    const a = Math.PI - (i / 20) * Math.PI;
    pts.push([Math.cos(a) * r, 0.5 + Math.sin(a) * r]);
  }
  pts.push([r, 0.5], [r, 0], [s, 0], [s, top], [-s, top]);
  return extruded(pts, null, 1);
}

function drum() {
  const r = 0.5 - GAP / 2, h = 1 - GAP / 2, b = 0.07;
  const pts = [[0, 0], [r - b, 0], [r - b * 0.3, b * 0.3], [r, b], [r, h - b], [r - b * 0.3, h - b * 0.3], [r - b, h], [0, h]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40);
}

// Each geometry is centred on its footprint with its base at y = 0.
export const GEOMETRY = {
  cube: rounded(1, 1, 1),
  brick: rounded(2, 1, 1),
  plank: rounded(3, 1, 1),
  pillar: rounded(1, 2, 1),
  arch: arch(),
  roof: extruded([[-1 + GAP / 2, 0], [1 - GAP / 2, 0], [0, 1 - GAP / 2]], null, 1),
  drum: drum(),
};
