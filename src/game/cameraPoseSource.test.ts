import { describe, expect, it, vi } from 'vitest';
import type { PoseFrame } from '../detector';
import type { PoseAdapter, PoseAdapterError } from '../pose/poseAdapter';
import { createCameraPoseSource } from './cameraPoseSource';
import type { PoseSourceError } from './poseSource';

class FakeTrack {
  private readonly listeners = new Set<() => void>();
  addEventListener(_type: string, cb: () => void): void {
    this.listeners.add(cb);
  }
  removeEventListener(_type: string, cb: () => void): void {
    this.listeners.delete(cb);
  }
  end(): void {
    for (const cb of [...this.listeners]) cb();
  }
  get listenerCount(): number {
    return this.listeners.size;
  }
}

interface FakeAdapter extends PoseAdapter {
  track: FakeTrack;
  startCalls: number;
  stopCalls: number;
  emitFrame(f: PoseFrame): void;
  emitError(e: PoseAdapterError): void;
  /** Lets a pending `start()` finish. */
  finishStart(): void;
}

function makeFake(options: { manualStart?: boolean; hasStream?: boolean } = {}): FakeAdapter {
  const frameCbs: Array<(f: PoseFrame) => void> = [];
  const errorCbs: Array<(e: PoseAdapterError) => void> = [];
  const track = new FakeTrack();
  let stream: MediaStream | undefined;
  let release: (() => void) | undefined;
  const fake = {
    track,
    startCalls: 0,
    stopCalls: 0,
    video: {} as HTMLVideoElement,
    get stream(): MediaStream | undefined {
      return stream;
    },
    start(): Promise<void> {
      fake.startCalls += 1;
      if (options.hasStream !== false) {
        stream = { getVideoTracks: () => [track] } as unknown as MediaStream;
      }
      if (!options.manualStart) return Promise.resolve();
      return new Promise<void>((resolve) => {
        release = resolve;
      });
    },
    stop(): void {
      fake.stopCalls += 1;
      stream = undefined;
    },
    onFrame(cb: (f: PoseFrame) => void): void {
      frameCbs.push(cb);
    },
    onError(cb: (e: PoseAdapterError) => void): void {
      errorCbs.push(cb);
    },
    emitFrame(f: PoseFrame): void {
      for (const cb of frameCbs) cb(f);
    },
    emitError(e: PoseAdapterError): void {
      for (const cb of errorCbs) cb(e);
    },
    finishStart(): void {
      release?.();
    },
  };
  return fake as FakeAdapter;
}

const frame = { timestampMs: 1, landmarks: [] } as unknown as PoseFrame;

describe('CameraPoseSource', () => {
  it('starts the adapter and passes frames to every subscriber until unsubscribed', async () => {
    const adapter = makeFake();
    const source = createCameraPoseSource(adapter);
    const a = vi.fn();
    const b = vi.fn();
    source.onFrame(a);
    const offB = source.onFrame(b);
    await source.start();
    adapter.emitFrame(frame);
    offB();
    adapter.emitFrame(frame);
    expect(adapter.startCalls).toBe(1);
    expect(a).toHaveBeenCalledTimes(2);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it.each<PoseAdapterError>([{ kind: 'camera-denied' }, { kind: 'model-load-failed', file: 'model.task' }])(
    'passes the adapter error %j on',
    async (error) => {
      const adapter = makeFake();
      const source = createCameraPoseSource(adapter);
      const onError = vi.fn();
      source.onError(onError);
      await source.start();
      adapter.emitError(error);
      expect(onError).toHaveBeenCalledExactlyOnceWith(error);
    },
  );

  it('reports camera-lost once when the video track ends, then ignores frames', async () => {
    const adapter = makeFake();
    const source = createCameraPoseSource(adapter);
    const errors: PoseSourceError[] = [];
    const onFrame = vi.fn();
    source.onError((e) => errors.push(e));
    source.onFrame(onFrame);
    await source.start();
    adapter.track.end();
    adapter.track.end();
    adapter.emitFrame(frame);
    expect(errors).toEqual([{ kind: 'camera-lost' }]);
    expect(onFrame).not.toHaveBeenCalled();
  });

  it('stop is safe twice, releases the adapter once and removes the track listener', async () => {
    const adapter = makeFake();
    const source = createCameraPoseSource(adapter);
    await source.start();
    expect(adapter.track.listenerCount).toBe(1);
    source.stop();
    source.stop();
    expect(adapter.stopCalls).toBe(1);
    expect(adapter.track.listenerCount).toBe(0);
  });

  it('stop before start does nothing', () => {
    const adapter = makeFake();
    createCameraPoseSource(adapter).stop();
    expect(adapter.stopCalls).toBe(0);
  });

  it('ignores frames, errors and track end after stop (late results)', async () => {
    const adapter = makeFake();
    const source = createCameraPoseSource(adapter);
    const onFrame = vi.fn();
    const onError = vi.fn();
    source.onFrame(onFrame);
    source.onError(onError);
    await source.start();
    source.stop();
    adapter.emitFrame(frame);
    adapter.emitError({ kind: 'camera-denied' });
    adapter.track.end();
    expect(onFrame).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('stop during a pending start ignores the late error and attaches no track listener', async () => {
    const adapter = makeFake({ manualStart: true });
    const source = createCameraPoseSource(adapter);
    const onError = vi.fn();
    source.onError(onError);
    const started = source.start();
    source.stop();
    adapter.emitError({ kind: 'camera-denied' });
    adapter.finishStart();
    await started;
    expect(onError).not.toHaveBeenCalled();
    expect(adapter.stopCalls).toBe(1);
    expect(adapter.track.listenerCount).toBe(0);
  });

  it('can start again after stop', async () => {
    const adapter = makeFake();
    const source = createCameraPoseSource(adapter);
    const onFrame = vi.fn();
    source.onFrame(onFrame);
    await source.start();
    source.stop();
    await source.start();
    adapter.emitFrame(frame);
    expect(adapter.startCalls).toBe(2);
    expect(onFrame).toHaveBeenCalledTimes(1);
    expect(adapter.track.listenerCount).toBe(1);
  });

  it('can start again after an error', async () => {
    const adapter = makeFake();
    const source = createCameraPoseSource(adapter);
    await source.start();
    adapter.emitError({ kind: 'camera-denied' });
    await source.start();
    expect(adapter.startCalls).toBe(2);
  });

  it('a second start while one is pending shares it', async () => {
    const adapter = makeFake({ manualStart: true });
    const source = createCameraPoseSource(adapter);
    const first = source.start();
    const second = source.start();
    adapter.finishStart();
    await Promise.all([first, second]);
    expect(adapter.startCalls).toBe(1);
  });

  it('start with no stream (failed start) does not throw', async () => {
    const adapter = makeFake({ hasStream: false });
    const source = createCameraPoseSource(adapter);
    await expect(source.start()).resolves.toBeUndefined();
  });
});
