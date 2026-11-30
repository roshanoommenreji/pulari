import { describe, expect, it } from 'vitest';
import { MoveDetector } from '../detector';
import type { DetectorEvent, HoldStartOptions, PoseFrame } from '../detector';
import type { SessionInput } from '../session/types';
import { buildBodyPose } from '../../tests/generators/bodyPose';
import { DetectorBridge } from './detectorBridge';
import type { BridgeDetector } from './detectorBridge';

/** A spy detector: records calls in order, returns the events queued for the next frame or tick. */
class SpyDetector implements BridgeDetector {
  readonly calls: string[] = [];
  readonly holds: HoldStartOptions[] = [];
  readonly ticks: number[] = [];
  queued: DetectorEvent[] = [];

  setPlayMode(mode: string): void {
    this.calls.push(`setPlayMode:${mode}`);
  }
  setActiveMove(id: string): void {
    this.calls.push(`setActiveMove:${id}`);
  }
  startHold(opts: HoldStartOptions): void {
    this.calls.push(`startHold:${opts.moveId}:${opts.side ?? '-'}`);
    this.holds.push({ ...opts });
  }
  startCalibration(): void {
    this.calls.push('startCalibration');
  }
  getCalibrationProfile(): undefined {
    return undefined;
  }
  processFrame(): DetectorEvent[] {
    return this.take();
  }
  tick(nowMs: number): DetectorEvent[] {
    this.ticks.push(nowMs);
    return this.take();
  }
  private take(): DetectorEvent[] {
    const out = this.queued;
    this.queued = [];
    return out;
  }
}

const FRAME = buildBodyPose();

function setup() {
  const detector = new SpyDetector();
  const inputs: SessionInput[] = [];
  const bridge = new DetectorBridge(detector as unknown as BridgeDetector, (i) => inputs.push(i));
  return { detector, inputs, bridge };
}

const T = 0;
const profile = { torsoCentre: { x: 0, y: 0 }, shoulderMidpoint: { x: 0, y: 0 }, shoulderWidth: 0.2, neutralAngles: {} };
const complete: DetectorEvent = { type: 'calibration-complete', profile, timestampMs: T };
const failed: DetectorEvent = { type: 'calibration-failed', timestampMs: T };

function frame(d: SpyDetector, bridge: DetectorBridge, ...events: DetectorEvent[]): void {
  d.queued = events;
  bridge.processFrame(FRAME);
}

/** Recalibrate and start a Move. */
function startMove(s: ReturnType<typeof setup>, move: Parameters<DetectorBridge['startMoveCalibration']>[0]): void {
  s.bridge.startMoveCalibration(move);
  frame(s.detector, s.bridge, complete);
}

describe('call order', () => {
  it('sets standing mode once, at construction', () => {
    const { detector } = setup();
    expect(detector.calls).toEqual(['setPlayMode:standing']);
  });

  it('never calls setActiveMove or startHold before the recalibration result', () => {
    const s = setup();
    s.bridge.startCalibration();
    frame(s.detector, s.bridge, complete);
    s.bridge.startMoveCalibration('gaja-vadivu');
    expect(s.detector.calls).toEqual(['setPlayMode:standing', 'startCalibration', 'startCalibration']);
    frame(s.detector, s.bridge);
    s.bridge.tick(10);
    expect(s.detector.calls.filter((c) => c.startsWith('setActiveMove') || c.startsWith('startHold'))).toEqual([]);
    frame(s.detector, s.bridge, complete);
    expect(s.detector.calls.at(-1)).toBe('setActiveMove:gaja-vadivu');
    expect(s.inputs).toContainEqual({ kind: 'recalibrationOk' });
  });

  it('retries silently twice, then falls back to the previous profile on the third failure', () => {
    const s = setup();
    for (let i = 0; i < 2; i++) {
      s.bridge.startMoveCalibration('pranamasana');
      frame(s.detector, s.bridge, failed);
      expect(s.detector.holds).toHaveLength(0);
    }
    s.bridge.startMoveCalibration('pranamasana');
    frame(s.detector, s.bridge, failed);
    expect(s.inputs.filter((i) => i.kind === 'recalibrationFailed')).toHaveLength(3);
    expect(s.detector.calls.at(-1)).toBe('startHold:pranamasana:-');
    expect(s.inputs.some((i) => i.kind === 'calibrationFailed')).toBe(false);
  });

  it('recalibrates once per Move, not once per side', () => {
    const s = setup();
    startMove(s, 'vrikshasana');
    frame(s.detector, s.bridge, { type: 'hold-complete', moveId: 'vrikshasana', side: 'left', timestampMs: T });
    expect(s.detector.calls.filter((c) => c === 'startCalibration')).toHaveLength(1);
    expect(s.detector.calls.filter((c) => c.startsWith('startHold'))).toEqual([
      'startHold:vrikshasana:left',
      'startHold:vrikshasana:right',
    ]);
  });

  it('passes the tick time to the detector on every call', () => {
    const { detector, bridge } = setup();
    bridge.tick(100);
    bridge.tick(116);
    expect(detector.ticks).toEqual([100, 116]);
  });
});

describe('hold targets and support aid', () => {
  it('uses 10000 ms normally and 5000 ms when gentler is on', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    expect(s.detector.holds[0]).toEqual({ moveId: 'pranamasana', targetMs: 10000 });
    s.bridge.reset();
    s.bridge.setGentler(true);
    startMove(s, 'hasta-uttanasana');
    expect(s.detector.holds.at(-1)).toEqual({ moveId: 'hasta-uttanasana', targetMs: 5000 });
  });

  it('passes supportAid only for the two balance Moves', () => {
    const s = setup();
    s.bridge.setSupportAid(true);
    startMove(s, 'pranamasana');
    startMove(s, 'virabhadrasana-ii');
    startMove(s, 'vrikshasana');
    expect(s.detector.holds[0]).not.toHaveProperty('supportAid');
    expect(s.detector.holds[1]).toEqual({ moveId: 'virabhadrasana-ii', side: 'left', targetMs: 10000, supportAid: true });
    expect(s.detector.holds[2]).toMatchObject({ moveId: 'vrikshasana', supportAid: true });
  });

  it('carries the held time over when gentler is chosen mid-hold', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    frame(s.detector, s.bridge, { type: 'hold-progress', moveId: 'pranamasana', holdMs: 3000, targetMs: 10000, timestampMs: T });
    s.bridge.setGentler(true);
    expect(s.detector.holds.at(-1)).toEqual({ moveId: 'pranamasana', targetMs: 2000 });
    // The detector now counts from zero: 2000 more reaches the new target of 5000.
    s.inputs.length = 0;
    frame(s.detector, s.bridge, { type: 'hold-progress', moveId: 'pranamasana', holdMs: 2000, targetMs: 2000, timestampMs: T });
    expect(s.inputs.map((i) => i.kind)).toEqual(['holdProgress', 'holdDone']);
  });

  it('restarts with at least 1000 ms remaining', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    frame(s.detector, s.bridge, { type: 'hold-progress', moveId: 'pranamasana', holdMs: 4500, targetMs: 10000, timestampMs: T });
    s.bridge.setGentler(true);
    expect(s.detector.holds.at(-1)?.targetMs).toBe(1000);
  });

  it('completes the side instead of restarting when the held time already meets the new target', () => {
    const s = setup();
    startMove(s, 'virabhadrasana-ii');
    frame(s.detector, s.bridge, { type: 'hold-progress', moveId: 'virabhadrasana-ii', holdMs: 6000, targetMs: 10000, side: 'left', timestampMs: T });
    const before = s.detector.holds.length;
    s.inputs.length = 0;
    s.bridge.setGentler(true);
    expect(s.inputs).toEqual([{ kind: 'holdDone', side: 'left' }]);
    expect(s.detector.holds.slice(before)).toEqual([
      { moveId: 'virabhadrasana-ii', side: 'right', targetMs: 5000, supportAid: false },
    ]);
  });

  it('restarts a balance hold with the remaining time when the chair or wall changes', () => {
    const s = setup();
    startMove(s, 'vrikshasana');
    frame(s.detector, s.bridge, { type: 'hold-progress', moveId: 'vrikshasana', holdMs: 4000, targetMs: 10000, side: 'left', timestampMs: T });
    s.bridge.setSupportAid(true);
    expect(s.detector.holds.at(-1)).toEqual({ moveId: 'vrikshasana', side: 'left', targetMs: 6000, supportAid: true });
  });

  it('ignores a support aid change on a Move that has no chair or wall', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    const n = s.detector.holds.length;
    s.bridge.setSupportAid(true);
    expect(s.detector.holds).toHaveLength(n);
  });

  it('forgets the kept time after a break', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    frame(s.detector, s.bridge, { type: 'hold-progress', moveId: 'pranamasana', holdMs: 3000, targetMs: 10000, timestampMs: T });
    frame(s.detector, s.bridge, { type: 'hold-broken', moveId: 'pranamasana', timestampMs: T });
    s.bridge.setGentler(true);
    expect(s.detector.holds.at(-1)?.targetMs).toBe(5000);
  });
});

describe('event mapping', () => {
  it('maps rep-completed to repProgress and keeps the side fields', () => {
    const s = setup();
    startMove(s, 'ashva-vadivu');
    s.inputs.length = 0;
    frame(s.detector, s.bridge, { type: 'rep-completed', moveId: 'ashva-vadivu', count: 3, side: 'right', sideCount: 2, timestampMs: T });
    expect(s.inputs).toEqual([{ kind: 'repProgress', side: 'right', sideCount: 2, totalCount: 3 }]);
  });

  it('maps an unsided rep without side fields', () => {
    const s = setup();
    startMove(s, 'gaja-vadivu');
    s.inputs.length = 0;
    frame(s.detector, s.bridge, { type: 'rep-completed', moveId: 'gaja-vadivu', count: 1, timestampMs: T });
    expect(s.inputs).toEqual([{ kind: 'repProgress', totalCount: 1 }]);
  });

  it('ignores rep and hold events for another Move', () => {
    const s = setup();
    startMove(s, 'gaja-vadivu');
    s.inputs.length = 0;
    frame(
      s.detector,
      s.bridge,
      { type: 'rep-completed', moveId: 'side-dodge', count: 1, side: 'left', sideCount: 1, timestampMs: T },
      { type: 'hold-progress', moveId: 'pranamasana', holdMs: 100, targetMs: 10000, timestampMs: T },
      { type: 'hold-complete', moveId: 'pranamasana', timestampMs: T },
      { type: 'hold-broken', moveId: 'pranamasana', timestampMs: T },
    );
    expect(s.inputs).toEqual([]);
  });

  it('ignores events while recalibrating', () => {
    const s = setup();
    startMove(s, 'gaja-vadivu');
    s.bridge.startMoveCalibration('side-dodge');
    s.inputs.length = 0;
    frame(s.detector, s.bridge, { type: 'rep-completed', moveId: 'gaja-vadivu', count: 2, timestampMs: T });
    expect(s.inputs).toEqual([]);
  });

  it('maps hold-progress and hold-complete for the prompted side, and ignores the other side', () => {
    const s = setup();
    startMove(s, 'virabhadrasana-ii');
    s.inputs.length = 0;
    frame(
      s.detector,
      s.bridge,
      { type: 'hold-progress', moveId: 'virabhadrasana-ii', holdMs: 1200, targetMs: 10000, side: 'right', timestampMs: T },
      { type: 'hold-progress', moveId: 'virabhadrasana-ii', holdMs: 1000, targetMs: 10000, side: 'left', timestampMs: T },
      { type: 'hold-complete', moveId: 'virabhadrasana-ii', side: 'left', timestampMs: T },
    );
    expect(s.inputs).toEqual([
      { kind: 'holdProgress', side: 'left', holdMs: 1000, targetMs: 10000 },
      { kind: 'holdDone', side: 'left' },
    ]);
  });

  it('ignores a duplicate hold-complete for a finished side or Move', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    s.inputs.length = 0;
    frame(
      s.detector,
      s.bridge,
      { type: 'hold-complete', moveId: 'pranamasana', timestampMs: T },
      { type: 'hold-complete', moveId: 'pranamasana', timestampMs: T },
    );
    expect(s.inputs).toEqual([{ kind: 'holdDone' }]);
  });

  it('maps hold-broken to the explicit holdBroken input, with the side for a sided hold', () => {
    const s = setup();
    startMove(s, 'pranamasana');
    s.inputs.length = 0;
    frame(s.detector, s.bridge, { type: 'hold-broken', moveId: 'pranamasana', timestampMs: T });
    expect(s.inputs).toEqual([{ kind: 'holdBroken' }]);

    startMove(s, 'vrikshasana');
    s.inputs.length = 0;
    frame(s.detector, s.bridge, { type: 'hold-broken', moveId: 'vrikshasana', timestampMs: T });
    expect(s.inputs).toEqual([{ kind: 'holdBroken', side: 'left' }]);
  });

  it('maps guidance and guidance-cleared to hintShown and hintCleared', () => {
    const s = setup();
    frame(
      s.detector,
      s.bridge,
      { type: 'guidance', kind: 'keep-feet-grounded', timestampMs: T },
      { type: 'guidance-cleared', kind: 'keep-feet-grounded', timestampMs: T },
    );
    expect(s.inputs).toEqual([
      { kind: 'hintShown', guidance: 'keep-feet-grounded' },
      { kind: 'hintCleared', guidance: 'keep-feet-grounded' },
    ]);
  });

  it('maps the initial calibration result to calibrationOk and calibrationFailed', () => {
    const s = setup();
    s.bridge.startCalibration();
    frame(s.detector, s.bridge, failed);
    s.bridge.startCalibration();
    frame(s.detector, s.bridge, complete);
    expect(s.inputs).toEqual([{ kind: 'calibrationFailed' }, { kind: 'calibrationOk' }]);
  });

  it('maps events that come from tick as well', () => {
    const s = setup();
    s.detector.queued = [{ type: 'guidance', kind: 'too-close', timestampMs: T }];
    s.bridge.tick(5);
    expect(s.inputs).toEqual([{ kind: 'hintShown', guidance: 'too-close' }]);
  });
});

describe('bodyInView', () => {
  it('is sent for the first processed frame when no gating guidance is active', () => {
    const s = setup();
    s.bridge.startFraming();
    s.bridge.tick(1);
    expect(s.inputs).toEqual([]);
    frame(s.detector, s.bridge);
    expect(s.inputs).toEqual([{ kind: 'bodyInView' }]);
    frame(s.detector, s.bridge);
    expect(s.inputs).toEqual([{ kind: 'bodyInView' }]);
  });

  it('is held back while a gating guidance is active and resent when the last one clears', () => {
    const s = setup();
    s.bridge.startFraming();
    frame(
      s.detector,
      s.bridge,
      { type: 'guidance', kind: 'body-not-in-view', timestampMs: T },
      { type: 'guidance', kind: 'too-close', timestampMs: T },
    );
    expect(s.inputs.some((i) => i.kind === 'bodyInView')).toBe(false);
    s.detector.queued = [{ type: 'guidance-cleared', kind: 'too-close', timestampMs: T }];
    s.bridge.tick(2);
    expect(s.inputs.some((i) => i.kind === 'bodyInView')).toBe(false);
    s.detector.queued = [{ type: 'guidance-cleared', kind: 'body-not-in-view', timestampMs: T }];
    s.bridge.tick(3);
    expect(s.inputs.at(-1)).toEqual({ kind: 'bodyInView' });
  });

  it('does not count non-gating guidance as gating', () => {
    const s = setup();
    s.bridge.startFraming();
    frame(s.detector, s.bridge, { type: 'guidance', kind: 'foot-near-knee', timestampMs: T });
    expect(s.inputs.at(-1)).toEqual({ kind: 'bodyInView' });
  });
});

describe('with the real MoveDetector', () => {
  it('calibrates on synthetic frames, then recalibrates and starts a rep Move afterwards', () => {
    const detector = new MoveDetector();
    const inputs: SessionInput[] = [];
    const bridge = new DetectorBridge(detector, (i) => inputs.push(i));
    let now = 1000;
    const run = (ms: number): void => {
      for (let t = 0; t < ms; t += 33) {
        now += 33;
        const f: PoseFrame = { ...buildBodyPose(), timestampMs: now };
        bridge.processFrame(f);
        bridge.tick(now + 1);
        now += 1;
      }
    };
    bridge.startFraming();
    run(100);
    expect(inputs).toContainEqual({ kind: 'bodyInView' });

    bridge.startCalibration();
    run(6000);
    expect(inputs.map((i) => i.kind)).toContain('calibrationOk');
    expect(detector.getCalibrationProfile()).toBeDefined();

    inputs.length = 0;
    bridge.startMoveCalibration('gaja-vadivu');
    run(6000);
    expect(inputs.map((i) => i.kind)).toContain('recalibrationOk');
    expect(inputs.map((i) => i.kind)).not.toContain('repProgress');
  });
});
