// Leaves only the voice of what the microphone hears. RNNoise, a small neural network, takes out fans, traffic,
// keyboards and rain; then the gaps between sentences are closed and quiet speakers are lifted.
import wasm from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import simd from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import noiseWorklet from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import gateWorklet from '@sapphi-red/web-noise-suppressor/noiseGateWorklet.js?url';

type Tools = { lib: typeof import('@sapphi-red/web-noise-suppressor'); wasmBinary: ArrayBuffer; ctx: AudioContext };
let tools: Promise<Tools | null> | undefined;

/** Loads everything once, when the microphone is first used. null: this browser cannot do it. */
const load = () => (tools ??= (async () => {
  try {
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }); // the rate RNNoise was trained for
    if (!ctx.audioWorklet) throw new Error('no audio worklets');
    const lib = await import('@sapphi-red/web-noise-suppressor');
    const [wasmBinary] = await Promise.all([lib.loadRnnoise({ url: wasm, simdUrl: simd }), ctx.audioWorklet.addModule(noiseWorklet), ctx.audioWorklet.addModule(gateWorklet)]);
    return { lib, wasmBinary, ctx };
  } catch (e) { console.warn('Noise removal is not available:', e); return null; }
})());

export class CleanVoice {
  readonly track: MediaStreamTrack;
  private nodes: AudioNode[];
  private destroy: () => void;

  /** Call before opening the microphone: the browser's own, rougher filter is then left out. */
  static async possible() { return !!(await load()); }
  static async of(mic: MediaStream): Promise<CleanVoice | null> {
    const t = await load();
    if (!t) return null;
    try { return new CleanVoice(t, mic); } catch (e) { console.warn('Noise removal did not start:', e); return null; }
  }

  private constructor(private tools: Tools, mic: MediaStream) {
    const { ctx, lib, wasmBinary } = tools;
    const source = ctx.createMediaStreamSource(mic), rumble = ctx.createBiquadFilter(), clear = ctx.createBiquadFilter(), even = ctx.createDynamicsCompressor(), out = ctx.createMediaStreamDestination();
    const noise = new lib.RnnoiseWorkletNode(ctx, { wasmBinary, maxChannels: 1 });
    const gate = new lib.NoiseGateWorkletNode(ctx, { openThreshold: -52, closeThreshold: -60, holdMs: 220, maxChannels: 1 });
    rumble.type = 'highpass'; rumble.frequency.value = 85;                                 // below any voice
    clear.type = 'peaking'; clear.frequency.value = 3200; clear.Q.value = 0.8; clear.gain.value = 3; // consonants
    even.threshold.value = -26; even.ratio.value = 3; even.attack.value = 0.005; even.release.value = 0.15;
    out.channelCount = 1;
    this.nodes = [source, rumble, noise, gate, clear, even, out];
    this.nodes.reduce((a, b) => a.connect(b));
    this.destroy = () => noise.destroy();
    this.track = out.stream.getAudioTracks()[0];
    this.track.contentHint = 'speech';
    this.resume();
  }

  /** What goes out, for measuring. */
  get output() { return this.nodes[5]; }
  get context() { return this.tools.ctx; }
  /** A context that was put to sleep would send silence. */
  get running() { return this.context.state === 'running'; }
  resume() { if (!this.running) this.context.resume().catch(() => {}); }
  close() { this.nodes.forEach((n) => n.disconnect()); this.destroy(); this.track.stop(); this.context.suspend().catch(() => {}); }
}
