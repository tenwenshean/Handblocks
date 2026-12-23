// Short synthesised wooden knocks; no audio files.
let ctx;
export const sound = {
  on: true,
  unlock() { ctx ??= new AudioContext(); ctx.resume(); },
  knock(freq = 420, gain = 0.25, length = 0.09) {
    if (!this.on || !ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 1.6, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.02);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length);
  },
};
