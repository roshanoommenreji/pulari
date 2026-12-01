/**
 * The thin builder: turns a pure voice spec into Web Audio nodes
 * (haunted-ui-and-audio, Requirement 9). Oscillators, generated noise, filters
 * and gain envelopes only. No audio file, no network.
 */
import type { AudioContextLike, BufferLike, GainNodeLike, VoiceBuilder } from './audioEngine';
import type { AmbienceSpec, ChirpSpec, NoiseLayer, ToneLayer, VoiceSpec } from './voices';

/** The envelope floor: an exponential ramp cannot reach 0. */
const FLOOR = 0.0001;
/** Seconds of noise in the shared looping buffer. */
const NOISE_SECONDS = 2;
const STOP_PAD_S = 0.03;

/** Deterministic white noise in -1..1 from a small linear congruential generator. */
export function makeNoiseData(length: number): Float32Array {
  const data = new Float32Array(length);
  let seed = 22695477;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return data;
}

const noiseBuffers = new WeakMap<object, BufferLike>();

function noiseBuffer(ctx: AudioContextLike): BufferLike {
  const cached = noiseBuffers.get(ctx);
  if (cached !== undefined) return cached;
  const length = Math.max(1, Math.floor(ctx.sampleRate * NOISE_SECONDS));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  buffer.getChannelData(0).set(makeNoiseData(length));
  noiseBuffers.set(ctx, buffer);
  return buffer;
}

/** Attack ramp up to `peak`, then an exponential fall to the floor at the end. */
function shapeEnvelope(g: GainNodeLike, startS: number, attackMs: number, durationMs: number, peak: number): void {
  g.gain.value = 0;
  g.gain.setValueAtTime(0, startS);
  g.gain.linearRampToValueAtTime(peak, startS + attackMs / 1000);
  g.gain.exponentialRampToValueAtTime(FLOOR, startS + durationMs / 1000);
}

function buildTone(ctx: AudioContextLike, out: GainNodeLike, layer: ToneLayer, t0: number): void {
  const startS = t0 + layer.startMs / 1000;
  const endS = startS + layer.durationMs / 1000;
  const env = ctx.createGain();
  shapeEnvelope(env, startS, layer.attackMs, layer.durationMs, layer.gain);
  const osc = ctx.createOscillator();
  osc.type = layer.type;
  osc.frequency.setValueAtTime(layer.hz, startS);
  if (layer.endHz !== undefined) osc.frequency.exponentialRampToValueAtTime(layer.endHz, endS);
  osc.connect(env);
  env.connect(out);
  if (layer.wobble !== undefined) {
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = layer.wobble.rateHz;
    const depth = ctx.createGain();
    depth.gain.value = layer.wobble.depthHz;
    lfo.connect(depth);
    depth.connect(osc.frequency);
    lfo.start(startS);
    lfo.stop(endS + STOP_PAD_S);
  }
  osc.start(startS);
  osc.stop(endS + STOP_PAD_S);
}

function buildNoise(ctx: AudioContextLike, out: GainNodeLike, layer: NoiseLayer, t0: number): void {
  const startS = t0 + layer.startMs / 1000;
  const endS = startS + layer.durationMs / 1000;
  const env = ctx.createGain();
  shapeEnvelope(env, startS, layer.attackMs, layer.durationMs, layer.gain);
  const filter = ctx.createBiquadFilter();
  filter.type = layer.filter;
  filter.Q.value = layer.q;
  filter.frequency.setValueAtTime(layer.hz, startS);
  if (layer.endHz !== undefined) filter.frequency.exponentialRampToValueAtTime(layer.endHz, endS);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.connect(filter);
  filter.connect(env);
  env.connect(out);
  src.start(startS);
  src.stop(endS + STOP_PAD_S);
}

/** A builder for `AudioEngine.startVoice`: wires the spec's layers into the voice's gain node. */
export function buildVoice(spec: VoiceSpec): VoiceBuilder {
  return (ctx, out) => {
    const t0 = ctx.currentTime;
    for (const tone of spec.tones) buildTone(ctx, out, tone, t0);
    for (const noise of spec.noises) buildNoise(ctx, out, noise, t0);
  };
}

/** Starts a looping ambience bed (drones and noise) into `out`. It runs until the context closes. */
export function buildAmbience(ctx: AudioContextLike, spec: AmbienceSpec, out: GainNodeLike): void {
  const t0 = ctx.currentTime;
  for (const drone of spec.drones) {
    const osc = ctx.createOscillator();
    osc.type = drone.type;
    osc.frequency.value = drone.hz;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = drone.cutoffHz;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = drone.gain;
    osc.connect(lp);
    lp.connect(g);
    g.connect(out);
    osc.start(t0);
  }
  for (const bed of spec.beds) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = bed.filter;
    filter.frequency.value = bed.hz;
    filter.Q.value = bed.q;
    const g = ctx.createGain();
    // A gated bed swings between 0 and its gain: half as a base, half from the oscillator.
    g.gain.value = bed.gateHz !== undefined ? bed.gain / 2 : bed.gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    if (bed.gateHz !== undefined) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = bed.gateHz;
      const swing = ctx.createGain();
      swing.gain.value = bed.gain / 2;
      lfo.connect(swing);
      swing.connect(g.gain);
      lfo.start(t0);
    }
    if (bed.drift !== undefined) {
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = bed.drift.rateHz;
      const depth = ctx.createGain();
      depth.gain.value = bed.drift.depthHz;
      lfo.connect(depth);
      depth.connect(filter.frequency);
      lfo.start(t0);
    }
    src.start(t0);
  }
}

/** One short bird chirp: a fast sine glide with a quick envelope. */
export function buildChirp(ctx: AudioContextLike, chirp: ChirpSpec, out: GainNodeLike): void {
  buildTone(
    ctx,
    out,
    { type: 'sine', hz: chirp.hz, endHz: chirp.endHz, startMs: 0, durationMs: chirp.durationMs, attackMs: 12, gain: chirp.gain },
    ctx.currentTime,
  );
}
