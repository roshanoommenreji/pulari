/**
 * A fake AudioContextLike for tests. It records every node it creates, what each
 * node was connected to, and the automation calls on every param, so a test can
 * check what a builder wired without a browser.
 */
import type {
  AudioContextLike,
  BiquadLike,
  BufferLike,
  BufferSourceLike,
  CompressorLike,
  GainNodeLike,
  OscillatorLike,
  ParamLike,
} from './audioEngine';

export interface ParamCall {
  readonly kind: 'set' | 'linear' | 'exp';
  readonly value: number;
  readonly time: number;
}

export interface FakeParam extends ParamLike {
  readonly calls: ParamCall[];
  readonly targets: unknown[];
}

function param(initial: number): FakeParam {
  const p: FakeParam = {
    value: initial,
    calls: [],
    targets: [],
    setValueAtTime(value, time) {
      p.calls.push({ kind: 'set', value, time });
    },
    linearRampToValueAtTime(value, time) {
      p.calls.push({ kind: 'linear', value, time });
    },
    exponentialRampToValueAtTime(value, time) {
      p.calls.push({ kind: 'exp', value, time });
    },
  };
  return p;
}

function connectable(): { targets: unknown[]; connect(n: unknown): unknown } {
  const targets: unknown[] = [];
  return {
    targets,
    connect(n) {
      targets.push(n);
      return n;
    },
  };
}

export interface FakeGain extends GainNodeLike {
  readonly gain: FakeParam;
  readonly targets: unknown[];
}
export interface FakeCompressor extends CompressorLike {
  readonly targets: unknown[];
}
export interface FakeOsc extends OscillatorLike {
  readonly frequency: FakeParam;
  readonly targets: unknown[];
  started: number[];
  stopped: number[];
}
export interface FakeBiquad extends BiquadLike {
  readonly frequency: FakeParam;
  readonly targets: unknown[];
}
export interface FakeSource extends BufferSourceLike {
  readonly targets: unknown[];
  started: number[];
  stopped: number[];
}

export function makeFakeContext() {
  const destination = { name: 'destination' };
  const gains: FakeGain[] = [];
  const compressors: FakeCompressor[] = [];
  const oscillators: FakeOsc[] = [];
  const filters: FakeBiquad[] = [];
  const sources: FakeSource[] = [];
  const buffers: BufferLike[] = [];
  const calls: string[] = [];
  const clock = { time: 0 };
  const ctx: AudioContextLike = {
    get currentTime() {
      return clock.time;
    },
    destination,
    sampleRate: 8000,
    createGain() {
      const g: FakeGain = { gain: param(1), ...connectable() };
      gains.push(g);
      return g;
    },
    createDynamicsCompressor() {
      const c: FakeCompressor = {
        threshold: param(0),
        knee: param(0),
        ratio: param(0),
        attack: param(0),
        release: param(0),
        ...connectable(),
      };
      compressors.push(c);
      return c;
    },
    createOscillator() {
      const o: FakeOsc = {
        type: 'sine',
        frequency: param(440),
        started: [],
        stopped: [],
        start: (t = 0) => void o.started.push(t),
        stop: (t = 0) => void o.stopped.push(t),
        ...connectable(),
      };
      oscillators.push(o);
      return o;
    },
    createBiquadFilter() {
      const f: FakeBiquad = { type: 'lowpass', frequency: param(350), Q: param(1), ...connectable() };
      filters.push(f);
      return f;
    },
    createBufferSource() {
      const s: FakeSource = {
        buffer: null,
        loop: false,
        started: [],
        stopped: [],
        start: (t = 0) => void s.started.push(t),
        stop: (t = 0) => void s.stopped.push(t),
        ...connectable(),
      };
      sources.push(s);
      return s;
    },
    createBuffer(_channels, length) {
      const data = new Float32Array(length);
      const b: BufferLike = { getChannelData: () => data };
      buffers.push(b);
      return b;
    },
    resume() {
      calls.push('resume');
      return Promise.resolve();
    },
    suspend() {
      calls.push('suspend');
      return Promise.resolve();
    },
  };
  return { ctx, destination, gains, compressors, oscillators, filters, sources, buffers, calls, clock };
}
