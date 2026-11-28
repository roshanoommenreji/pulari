import { describe, expect, it } from 'vitest';
import type { PoseFrame } from '../../src/detector';
import {
  MESSAGES,
  runVideoFile,
  type VideoDetector,
  type VideoEnv,
  type VideoRunOptions,
} from '../../dev/recorder/videoRunner';

type FakeBehavior = {
  duration?: number;
  metadataError?: boolean;
  seekError?: boolean;
  neverSeeks?: boolean;
};

/** A video element stand-in: events fire when `src` or `currentTime` is set. Never plays. */
class FakeVideo extends EventTarget {
  muted = false;
  playsInline = false;
  preload = '';
  duration = 0;
  videoWidth = 640;
  videoHeight = 480;
  readyState = 4;
  played = false;
  seeks: number[] = [];
  private time = 0;
  private srcValue = '';
  constructor(private readonly behavior: FakeBehavior) {
    super();
  }
  get currentTime(): number {
    return this.time;
  }
  set currentTime(t: number) {
    this.seeks.push(t);
    if (this.behavior.neverSeeks) return;
    setTimeout(() => {
      if (this.behavior.seekError) {
        this.dispatchEvent(new Event('error'));
        return;
      }
      this.time = t;
      this.dispatchEvent(new Event('seeked'));
    }, 0);
  }
  get src(): string {
    return this.srcValue;
  }
  set src(v: string) {
    this.srcValue = v;
    setTimeout(() => {
      this.duration = this.behavior.duration ?? 1;
      this.dispatchEvent(new Event(this.behavior.metadataError ? 'error' : 'loadedmetadata'));
    }, 0);
  }
  removeAttribute(): void {
    this.srcValue = '';
  }
  play(): never {
    this.played = true;
    throw new Error('never play');
  }
}

function makeEnv(behavior: FakeBehavior = {}, timeoutMs = 1000) {
  const log = { created: [] as string[], revoked: [] as string[], video: undefined as FakeVideo | undefined };
  const env: VideoEnv = {
    createVideo: () => {
      log.video = new FakeVideo(behavior);
      return log.video as unknown as HTMLVideoElement;
    },
    createObjectURL: () => {
      log.created.push('blob:fake');
      return 'blob:fake';
    },
    revokeObjectURL: (u) => log.revoked.push(u),
    framePresented: () => Promise.resolve(),
    yieldToUi: () => Promise.resolve(),
    timeoutMs,
  };
  return { env, log };
}

function poseAt(ts: number): PoseFrame {
  const image = Array.from({ length: 33 }, (_, i) => ({ x: i / 33, y: 0.5, z: 0, visibility: 1 }));
  return { timestampMs: ts, imageSize: { width: 640, height: 480 }, image };
}

function makeSource(opts: { personOnFirst?: boolean; throwAt?: number } = {}) {
  const calls: number[] = [];
  const state = { closed: 0, opened: 0 };
  const source: VideoDetector = {
    open: () => {
      state.opened += 1;
      return Promise.resolve();
    },
    detect: (_v, ts) => {
      calls.push(ts);
      if (opts.throwAt !== undefined && calls.length === opts.throwAt) throw new Error('detect failed');
      if (calls.length === 1 && opts.personOnFirst === false) return undefined;
      return poseAt(ts);
    },
    close: () => {
      state.closed += 1;
    },
  };
  return { source, calls, state };
}

const OPTS: VideoRunOptions = { startS: undefined, endS: undefined, holdS: 0.1, fps: 30, minHoldFrames: 3 };
const FILE = new File(['x'], 'clip.mp4');

function collect() {
  const frames: PoseFrame[] = [];
  const kinds: string[] = [];
  return {
    frames,
    kinds,
    sink: {
      onFrame: (f: PoseFrame, info: { kind: string }) => {
        frames.push(f);
        kinds.push(info.kind);
      },
    },
  };
}

describe('runVideoFile', () => {
  it('feeds held frames first then clip frames with strictly increasing plan timestamps', async () => {
    const { env, log } = makeEnv({ duration: 0.2 });
    const { source, calls, state } = makeSource();
    const { frames, kinds, sink } = collect();
    const result = await runVideoFile(FILE, OPTS, source, sink, new AbortController().signal, env);

    expect(result).toEqual({ kind: 'finished' });
    // 3 held entries then 6 clip entries (0.2 s at 30 fps).
    expect(kinds).toEqual(['held', 'held', 'held', 'clip', 'clip', 'clip', 'clip', 'clip', 'clip']);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]!.timestampMs).toBeGreaterThan(frames[i - 1]!.timestampMs);
    }
    // The first frame is detected once; the clip frames are detected at their own timestamps.
    expect(calls).toHaveLength(1 + 6);
    expect(calls[0]).toBe(0);
    expect(calls.slice(1)).toEqual(frames.slice(3).map((f) => f.timestampMs));
    expect(frames[0]!.image).toEqual(frames[2]!.image);
    expect(state).toEqual({ opened: 1, closed: 1 });
    expect(log.revoked).toEqual(['blob:fake']);
    expect(log.video?.played).toBe(false);
  });

  it('seeks to each clip time and waits for seeked', async () => {
    const { env, log } = makeEnv({ duration: 0.2 });
    const { source } = makeSource();
    await runVideoFile(FILE, OPTS, source, collect().sink, new AbortController().signal, env);
    // Time 0 needs no seek (already there, frame ready). The rest are requested in order.
    expect(log.video?.seeks).toHaveLength(5);
    expect(log.video?.seeks[0]).toBeCloseTo(1 / 30);
  });

  it('stops on cancel, closes the detector and revokes the URL', async () => {
    const { env, log } = makeEnv({ duration: 1 });
    const { source, state } = makeSource();
    const ac = new AbortController();
    const { frames, sink } = collect();
    const result = await runVideoFile(
      FILE,
      OPTS,
      source,
      { onFrame: (f, i) => { sink.onFrame(f, i); if (frames.length === 5) ac.abort(); } },
      ac.signal,
      env,
    );
    expect(result).toEqual({ kind: 'cancelled' });
    expect(frames).toHaveLength(5);
    expect(state.closed).toBe(1);
    expect(log.revoked).toEqual(['blob:fake']);
  });

  it('reports no person on the first frame and feeds nothing', async () => {
    const { env, log } = makeEnv();
    const { source, state } = makeSource({ personOnFirst: false });
    const { frames, sink } = collect();
    const result = await runVideoFile(FILE, OPTS, source, sink, new AbortController().signal, env);
    expect(result).toEqual({ kind: 'failed', message: MESSAGES.noPerson });
    expect(result.kind === 'failed' && result.message).toContain('first frame');
    expect(frames).toHaveLength(0);
    expect(state.closed).toBe(1);
    expect(log.revoked).toHaveLength(1);
  });

  it('reports a metadata failure and revokes the URL', async () => {
    const { env, log } = makeEnv({ metadataError: true });
    const { source } = makeSource();
    const result = await runVideoFile(FILE, OPTS, source, collect().sink, new AbortController().signal, env);
    expect(result).toEqual({ kind: 'failed', message: MESSAGES.metadata });
    expect(log.revoked).toEqual(['blob:fake']);
  });

  it('reports a seek error', async () => {
    const { env, log } = makeEnv({ duration: 0.2, seekError: true });
    const { source } = makeSource();
    const result = await runVideoFile(FILE, OPTS, source, collect().sink, new AbortController().signal, env);
    expect(result.kind).toBe('failed');
    expect(result.kind === 'failed' && result.message).toContain('could not be decoded');
    expect(log.revoked).toHaveLength(1);
  });

  it('times out when seeked never fires', async () => {
    const { env, log } = makeEnv({ duration: 0.2, neverSeeks: true }, 20);
    const { source } = makeSource();
    const result = await runVideoFile(FILE, OPTS, source, collect().sink, new AbortController().signal, env);
    expect(result).toEqual({ kind: 'failed', message: MESSAGES.seekTimeout });
    expect(log.revoked).toHaveLength(1);
  });

  it('surfaces a detect exception', async () => {
    const { env, log } = makeEnv({ duration: 0.2 });
    const { source, state } = makeSource({ throwAt: 3 });
    const result = await runVideoFile(FILE, OPTS, source, collect().sink, new AbortController().signal, env);
    expect(result).toEqual({ kind: 'failed', message: 'detect failed' });
    expect(state.closed).toBe(1);
    expect(log.revoked).toHaveLength(1);
  });

  it('returns a plan error without opening the detector', async () => {
    const { env, log } = makeEnv({ duration: 0.2 });
    const { source, state } = makeSource();
    const result = await runVideoFile(
      FILE,
      { ...OPTS, holdS: 0 },
      source,
      collect().sink,
      new AbortController().signal,
      env,
    );
    expect(result.kind).toBe('invalid');
    expect(state.opened).toBe(0);
    expect(log.revoked).toHaveLength(1);
  });
});
