import { HandLandmarker } from '@mediapipe/tasks-vision';
import { HandGesture, matchHands } from './gesture.js';

const LOST_AFTER = 400; // ms a hand may vanish before we let go of it

export class HandTracker {
  tracks = [];
  nextId = 1;
  lastFrame = -1;

  constructor(video) { this.video = video; }

  async start(onProgress) {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'InsecureContext' });
    onProgress('Waiting for camera permission');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
      audio: false,
    });
    this.stream = stream;
    try {
      this.video.srcObject = stream;
      await this.video.play();
      onProgress('Loading hand tracking (about 20 MB the first time)');
      this.landmarker ??= await this.load();
    } catch (e) {
      this.stop();
      throw e;
    }
  }

  // Runs on the main thread on purpose: measured at 25 ms a frame here against 51 ms in a
  // worker on integrated graphics, and low lag matters most when grabbing things.
  async load() {
    const files = { wasmLoaderPath: '/wasm/vision_wasm_internal.js', wasmBinaryPath: '/wasm/vision_wasm_internal.wasm' };
    const make = (delegate) => HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/models/hand_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.6,
      minHandPresenceConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    let lm;
    try { lm = await make('GPU'); } catch (e) {
      console.warn('GPU hand tracking unavailable, using CPU', e);
      lm = await make('CPU');
    }
    // The first few detections compile shaders; do that behind the loading message.
    for (let i = 0; i < 3; i++) lm.detectForVideo(this.video, performance.now());
    return lm;
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
    this.tracks = [];
  }

  /** Returns true when a new camera frame was analysed. */
  poll(now) {
    const v = this.video;
    if (!this.stream || v.readyState < 2) return false;
    const fresh = v.currentTime !== this.lastFrame;
    if (fresh) {
      this.lastFrame = v.currentTime;
      const res = this.landmarker.detectForVideo(v, performance.now());
      this.ingest(res, v.videoWidth / v.videoHeight, now);
    }
    this.tracks = this.tracks.filter((t) => now - t.seen < LOST_AFTER);
    return fresh;
  }

  ingest({ landmarks, worldLandmarks }, aspect, now) {
    const match = matchHands(this.tracks, landmarks.map((l) => l[0]));
    const known = [...this.tracks];
    landmarks.forEach((lm, j) => {
      let tr = known[match[j]];
      if (!tr) this.tracks.push(tr = { id: `hand${this.nextId++}`, gesture: new HandGesture() });
      tr.wrist = lm[0];
      tr.landmarks = lm;
      tr.world = worldLandmarks[j];
      tr.seen = now;
      tr.gesture.update(lm, aspect, now);
    });
  }
}
