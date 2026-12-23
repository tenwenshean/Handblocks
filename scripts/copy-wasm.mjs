// Serve MediaPipe's runtime from our own origin instead of a CDN.
import { cp, mkdir } from 'node:fs/promises';
await mkdir('public/wasm', { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await cp(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/wasm/${f}`);
}
