import type { PoseFrame } from '../detector';
import { createPoseAdapter, type PoseAdapter } from '../pose/poseAdapter';
import type { PoseSource, PoseSourceError, Unsubscribe } from './poseSource';

/**
 * Wraps the camera adapter as a PoseSource. Adds three things the adapter does not do:
 * unsubscribe functions, a camera-lost report when the video track ends (design D9), and
 * a guard that drops every frame and error that arrives after `stop()` (design D58).
 */
export function createCameraPoseSource(adapter: PoseAdapter = createPoseAdapter()): PoseSource {
  const frameListeners = new Set<(f: PoseFrame) => void>();
  const errorListeners = new Set<(e: PoseSourceError) => void>();

  /** True from `start()` until `stop()` or a reported error. */
  let active = false;
  /** Bumped by every start and stop, so a stale start can tell it was superseded. */
  let generation = 0;
  let pending: Promise<void> | undefined;
  let detachTracks: (() => void) | undefined;

  const emitError = (e: PoseSourceError): void => {
    if (!active) return;
    active = false;
    detachTracks?.();
    detachTracks = undefined;
    for (const cb of [...errorListeners]) cb(e);
  };

  // The adapter has no unsubscribe, so it gets exactly one listener of each kind.
  adapter.onFrame((f) => {
    if (!active) return;
    for (const cb of [...frameListeners]) cb(f);
  });
  adapter.onError((e) => {
    emitError(e);
  });

  const watchTracks = (): void => {
    const stream = adapter.stream;
    if (!stream) return;
    const tracks = stream.getVideoTracks();
    const onEnded = (): void => {
      emitError({ kind: 'camera-lost' });
    };
    for (const t of tracks) t.addEventListener('ended', onEnded);
    detachTracks = () => {
      for (const t of tracks) t.removeEventListener('ended', onEnded);
    };
  };

  const subscribe = <T>(set: Set<T>, cb: T): Unsubscribe => {
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  };

  return {
    start(): Promise<void> {
      if (pending) return pending;
      if (active) return Promise.resolve();
      active = true;
      generation += 1;
      const gen = generation;
      const run = adapter.start().then(() => {
        if (gen === generation) pending = undefined;
        // Stopped, superseded or failed while starting: nothing to watch.
        if (gen !== generation || !active) return;
        watchTracks();
      });
      pending = run;
      return run;
    },

    stop(): void {
      // Never started, already stopped, or failed (the adapter released itself): nothing to do.
      if (!active && !pending) return;
      active = false;
      generation += 1;
      pending = undefined;
      detachTracks?.();
      detachTracks = undefined;
      adapter.stop();
    },

    onFrame(cb): Unsubscribe {
      return subscribe(frameListeners, cb);
    },

    onError(cb): Unsubscribe {
      return subscribe(errorListeners, cb);
    },
  };
}
