import { describe, expect, it } from 'vitest';
import type { DetectorEvent, HoldStartOptions, PoseFrame } from '../detector';
import type { RenderState } from '../session/renderState';
import type { SessionInput } from '../session/types';
import type { StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import { buildBodyPose } from '../../tests/generators/bodyPose';
import { DetectorBridge } from './detectorBridge';
import type { BridgeDetector } from './detectorBridge';
import type { InputSource } from './input/inputSource';
import type { PoseSource, PoseSourceError, Unsubscribe } from './poseSource';
import { SessionController } from './sessionController';

/** Records the calls the bridge makes and returns the events queued for the next frame or tick. */
class SpyDetector implements BridgeDetector {
  readonly calls: string[] = [];
  readonly holds: HoldStartOptions[] = [];
  frames = 0;
  queued: DetectorEvent[] = [];

  setPlayMode(mode: string): void {
    this.calls.push(`setPlayMode:${mode}`);
  }
  setActiveMove(id: string): void {
    this.calls.push(`setActiveMove:${id}`);
  }
  startHold(opts: HoldStartOptions): void {
    this.calls.push(`startHold:${opts.moveId}`);
    this.holds.push({ ...opts });
  }
  startCalibration(): void {
    this.calls.push('startCalibration');
  }
  getCalibrationProfile(): undefined {
    return undefined;
  }
  processFrame(): DetectorEvent[] {
    this.frames += 1;
    return this.take();
  }
  tick(): DetectorEvent[] {
    return this.take();
  }
  private take(): DetectorEvent[] {
    const out = this.queued;
    this.queued = [];
    return out;
  }
}

class FakeSource implements PoseSource {
  starts = 0;
  stops = 0;
  private release: (() => void) | undefined;
  private readonly frameCbs = new Set<(f: PoseFrame) => void>();
  private readonly errorCbs = new Set<(e: PoseSourceError) => void>();

  constructor(private readonly manual = false) {}

  start(): Promise<void> {
    this.starts += 1;
    return this.manual ? new Promise<void>((resolve) => (this.release = resolve)) : Promise.resolve();
  }
  finishStart(): void {
    this.release?.();
  }
  stop(): void {
    this.stops += 1;
  }
  onFrame(cb: (f: PoseFrame) => void): Unsubscribe {
    this.frameCbs.add(cb);
    return () => void this.frameCbs.delete(cb);
  }
  onError(cb: (e: PoseSourceError) => void): Unsubscribe {
    this.errorCbs.add(cb);
    return () => void this.errorCbs.delete(cb);
  }
  /** Delivers to whoever is still subscribed, like a real source with a late result. */
  emitFrame(): void {
    for (const cb of [...this.frameCbs]) cb(FRAME);
  }
  emitError(e: PoseSourceError): void {
    for (const cb of [...this.errorCbs]) cb(e);
  }
  get subscribers(): number {
    return this.frameCbs.size + this.errorCbs.size;
  }
}

const FRAME = buildBodyPose();
const profile = { torsoCentre: { x: 0, y: 0 }, shoulderMidpoint: { x: 0, y: 0 }, shoulderWidth: 0.2, neutralAngles: {} };
const complete: DetectorEvent = { type: 'calibration-complete', profile, timestampMs: 0 };
const failed: DetectorEvent = { type: 'calibration-failed', timestampMs: 0 };
const rep = (count: number): DetectorEvent => ({ type: 'rep-completed', moveId: 'gaja-vadivu', count, timestampMs: 0 }) as DetectorEvent;
const SETTLE = 500;

function setup(opts: { manualStart?: boolean } = {}) {
  let now = 1000;
  const detector = new SpyDetector();
  const source = new FakeSource(opts.manualStart === true);
  const keyboardQueue: SessionInput[] = [];
  const writes: string[] = [];
  const log = { factoryCalls: 0, resets: 0 };
  const store: StreakStore = { read: () => null, write: (v) => void writes.push(v) };
  const input: InputSource = {
    drain: () => keyboardQueue.splice(0, keyboardQueue.length),
    dispose: () => undefined,
  };
  const controller = new SessionController({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    input,
    overlay: { render: () => undefined },
    scene: { applyRenderState: () => undefined },
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    camera: (emit) => {
      log.factoryCalls += 1;
      const bridge = new DetectorBridge(detector, emit);
      const reset = bridge.reset.bind(bridge);
      bridge.reset = () => {
        log.resets += 1;
        reset();
      };
      return { source, bridge };
    },
  });
  const step = (ms = SETTLE): void => {
    now += ms;
    controller.update();
  };
  const act = (a: UiAction): void => {
    now += SETTLE;
    controller.dispatchUiAction(a);
  };
  const r = (): RenderState => controller.renderState;
  /** Queues detector events and delivers one frame, then runs one update. */
  const frameWith = (...events: DetectorEvent[]): void => {
    detector.queued = events;
    source.emitFrame();
    step();
  };
  const flushPromises = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
  return { controller, detector, source, keyboardQueue, writes, log, step, act, r, frameWith, flushPromises };
}

type Rig = ReturnType<typeof setup>;

/** Title to the first Move's intro through the camera path. */
async function reachFirstMove(t: Rig): Promise<void> {
  t.act('begin');
  t.act('acknowledge');
  t.act('chooseCamera');
  expect(t.r().screen).toBe('cameraSetup');
  await t.flushPromises();
  t.step();
  expect(t.r().screen).toBe('framing');
  t.frameWith(); // a frame and no gating guidance: body in view
  expect(t.r().screen).toBe('calibrating');
  t.frameWith(complete);
  expect(t.r().screen).toBe('move');
  expect(t.r().move?.subState).toBe('intro');
}

/** From the intro to playing: ready, get-ready ends, recalibration completes. */
function reachPlaying(t: Rig): void {
  t.act('ready');
  expect(t.r().move?.subState).toBe('getReady');
  t.step(2500);
  expect(t.r().move?.subState).toBe('recalibrating');
  t.frameWith(complete);
  expect(t.r().move?.subState).toBe('playing');
}

const moveCalls = (t: Rig): string[] =>
  t.detector.calls.filter((c) => c.startsWith('setActiveMove') || c.startsWith('startHold'));

describe('camera mode: the path to the first Move', () => {
  it('starts the source only after the notice, then frames, calibrates, recalibrates and plays', async () => {
    const t = setup();
    t.act('begin');
    t.act('acknowledge');
    expect(t.source.starts).toBe(0);
    expect(t.log.factoryCalls).toBe(0);
    t.act('chooseCamera');
    expect(t.source.starts).toBe(1);
    await t.flushPromises();
    t.step();
    expect(t.r().screen).toBe('framing');
    t.frameWith();
    expect(t.r().screen).toBe('calibrating');
    expect(t.detector.calls).toEqual(['setPlayMode:standing', 'startCalibration']);
    t.frameWith(complete);
    expect(t.r().move?.subState).toBe('intro');
    t.act('ready');
    t.step(2500);
    expect(t.r().move?.subState).toBe('recalibrating');
    // The Move starts only after the recalibration result.
    expect(t.detector.calls).toEqual(['setPlayMode:standing', 'startCalibration', 'startCalibration']);
    expect(moveCalls(t)).toEqual([]);
    t.step();
    expect(t.r().move?.subState).toBe('recalibrating');
    t.frameWith(complete);
    expect(t.r().move?.subState).toBe('playing');
    expect(moveCalls(t)).toEqual(['setActiveMove:gaja-vadivu']);
    t.frameWith(rep(1));
    expect(t.r().move?.reps?.done).toBe(1);
    expect(t.source.stops).toBe(0);
  });

  it('keeps the keyboard keys working in camera mode', async () => {
    const t = setup();
    await reachFirstMove(t);
    t.keyboardQueue.push({ kind: 'setGentler' });
    t.step();
    expect(t.r().gentler).toBe(true);
    t.keyboardQueue.push({ kind: 'skip' });
    t.step();
    expect(t.r().move?.moveId).toBe('ashva-vadivu');
  });

  it('falls back to the previous profile after three failed recalibrations, then starts the Move', async () => {
    const t = setup();
    await reachFirstMove(t);
    t.act('ready');
    t.step(2500);
    expect(t.r().move?.subState).toBe('recalibrating');
    t.frameWith(failed);
    expect(t.r().move?.subState).toBe('getReady');
    expect(moveCalls(t)).toEqual([]);
    t.step(2500);
    t.frameWith(failed);
    expect(t.r().move?.subState).toBe('getReady');
    t.step(2500);
    expect(moveCalls(t)).toEqual([]);
    t.frameWith(failed);
    expect(t.r().move?.subState).toBe('playing');
    expect(moveCalls(t)).toEqual(['setActiveMove:gaja-vadivu']);
    expect(t.detector.calls.filter((c) => c === 'startCalibration')).toHaveLength(4);
  });
});

describe('camera mode: failures and loss', () => {
  it.each([
    { kind: 'camera-denied' } as PoseSourceError,
    { kind: 'model-load-failed', file: 'pose_landmarker_full.task' } as PoseSourceError,
  ])('$kind offers the keyboard and stops the source', async (error) => {
    const t = setup();
    t.act('begin');
    t.act('acknowledge');
    t.act('chooseCamera');
    t.source.emitError(error);
    t.step();
    expect(t.r().screen).toBe('modeChoice');
    expect(t.r().offerKeyboard?.reason).toBe(error.kind);
    expect(t.source.stops).toBe(1);
    expect(t.source.subscribers).toBe(0);
    await t.flushPromises(); // the pending start resolving late changes nothing
    t.step();
    expect(t.r().screen).toBe('modeChoice');
    t.act('chooseKeyboard');
    expect(t.r().screen).toBe('move');
    expect(t.r().mode).toBe('keyboard');
    expect(t.source.stops).toBe(1);
  });

  it('camera lost mid-Move keeps the counts and continues in keyboard mode', async () => {
    const t = setup();
    await reachFirstMove(t);
    reachPlaying(t);
    t.frameWith(rep(1));
    t.frameWith(rep(2));
    expect(t.r().move?.reps?.done).toBe(2);
    t.source.emitError({ kind: 'camera-lost' });
    t.step();
    expect(t.r().screen).toBe('move');
    expect(t.r().move?.subState).toBe('playing');
    expect(t.r().move?.reps?.done).toBe(2);
    expect(t.r().mode).toBe('keyboard');
    expect(t.source.stops).toBe(1);
    expect(t.log.resets).toBe(1);
    // Late frames do not reach the detector any more.
    const seen = t.detector.frames;
    t.source.emitFrame();
    t.step();
    expect(t.detector.frames).toBe(seen);
    // The keyboard carries on from the kept count.
    t.keyboardQueue.push({ kind: 'repProgress', totalCount: 3 });
    t.step();
    expect(t.r().move?.reps?.done).toBe(3);
  });

  it('camera lost before the routine goes back to the mode choice', async () => {
    const t = setup();
    t.act('begin');
    t.act('acknowledge');
    t.act('chooseCamera');
    await t.flushPromises();
    t.step();
    t.source.emitError({ kind: 'camera-lost' });
    t.step();
    expect(t.r().screen).toBe('modeChoice');
    expect(t.r().offerKeyboard?.reason).toBe('camera-lost');
    expect(t.source.stops).toBe(1);
  });
});

describe('camera mode: Stop and leaving the camera', () => {
  it('Stop mid-Move stops the source once, resets the bridge and ignores later frames', async () => {
    const t = setup();
    await reachFirstMove(t);
    reachPlaying(t);
    t.act('stop');
    expect(t.r().screen).toBe('title');
    expect(t.r().stoppedNotice).toBe(true);
    expect(t.source.stops).toBe(1);
    expect(t.log.resets).toBe(1);
    t.act('stop');
    const seen = t.detector.frames;
    t.detector.queued = [rep(5)];
    t.source.emitFrame();
    t.source.emitError({ kind: 'camera-lost' });
    t.step();
    expect(t.detector.frames).toBe(seen);
    expect(t.r().screen).toBe('title');
    expect(t.source.stops).toBe(1);
    expect(t.writes).toEqual([]);
  });

  it('Stop during a pending camera start ignores the late ready', async () => {
    const t = setup({ manualStart: true });
    t.act('begin');
    t.act('acknowledge');
    t.act('chooseCamera');
    expect(t.source.starts).toBe(1);
    t.act('stop');
    expect(t.source.stops).toBe(1);
    t.source.finishStart();
    await t.flushPromises();
    t.step();
    expect(t.r().screen).toBe('title');
    expect(t.source.stops).toBe(1);
  });

  it('a new camera session after Stop gets a fresh source and bridge', async () => {
    const t = setup();
    t.act('begin');
    t.act('acknowledge');
    t.act('chooseCamera');
    t.act('stop');
    t.act('begin');
    t.act('acknowledge');
    t.act('chooseCamera');
    expect(t.log.factoryCalls).toBe(2);
    await t.flushPromises();
    t.step();
    expect(t.r().screen).toBe('framing');
  });

  it('turns the camera off for Breath and Continue', async () => {
    const t = setup();
    await reachFirstMove(t);
    for (let i = 0; i < 30 && t.r().screen !== 'breath'; i++) t.act('skip');
    expect(t.r().screen).toBe('breath');
    expect(t.source.stops).toBe(1);
    t.act('skip');
    expect(t.r().screen).toBe('dawn');
    t.act('continue');
    expect(t.r().screen).toBe('title');
    expect(t.source.stops).toBe(1);
  });
});

