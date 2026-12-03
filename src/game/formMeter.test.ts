import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THRESHOLDS,
  LM,
  MoveDetector,
  applyCalibration,
  getConfigValue,
  resolveConfig,
} from '../detector';
import type { CalibrationProfile, DetectorEvent, MoveId, PoseFrame } from '../detector';
import type { RenderState } from '../session/renderState';
import type { SessionInput } from '../session/types';
import type { StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import { DEFAULT_BODY_POSE_SPEC, angleDeg, buildBodyPose } from '../../tests/generators/bodyPose';
import { DetectorBridge } from './detectorBridge';
import type { BridgeDetector } from './detectorBridge';
import { formMeter } from './formMeter';
import type { FormMeterView } from './formMeter';
import type { InputSource } from './input/inputSource';
import type { PoseSource, Unsubscribe } from './poseSource';
import { SessionController } from './sessionController';

const RUNS = { numRuns: 120 };
const BENT = DEFAULT_THRESHOLDS.squat.bentDeg; // 135
const LUNGE_BENT = DEFAULT_THRESHOLDS.lunge.bentDeg; // 130

/** Hip height of the default body, so the no-jump test sees no hip rise. */
const BASE = buildBodyPose();
const HIP_HEIGHT = (BASE.image[LM.LEFT_HIP]!.y + BASE.image[LM.RIGHT_HIP]!.y) / 2;

function profileWith(neutral: number, hipHeight = HIP_HEIGHT): CalibrationProfile {
  return {
    torsoCentre: { ...DEFAULT_BODY_POSE_SPEC.centre },
    shoulderMidpoint: { x: 0.5, y: 0.3 },
    shoulderWidth: DEFAULT_BODY_POSE_SPEC.shoulderWidth,
    hipHeight,
    neutralAngles: { kneeLeft: neutral, kneeRight: neutral, hipFlexionLeft: 0, hipFlexionRight: 0 },
  };
}

const PROFILE = profileWith(175);

function knees(left: number, right = left, timestampMs = 0): PoseFrame {
  return buildBodyPose({ kneeLeftDeg: left, kneeRightDeg: right, timestampMs });
}

function squat(frame: PoseFrame, profile: CalibrationProfile | undefined = PROFILE, previous?: FormMeterView): FormMeterView {
  return formMeter('gaja-vadivu', 'standing', frame, DEFAULT_THRESHOLDS, profile, undefined, undefined, previous);
}

function lunge(frame: PoseFrame, profile: CalibrationProfile = PROFILE): FormMeterView {
  return formMeter('ashva-vadivu', 'standing', frame, DEFAULT_THRESHOLDS, profile, undefined, 'left');
}

function rep(view: FormMeterView): Extract<FormMeterView, { kind: 'rep' }> {
  if (view.kind !== 'rep') throw new Error(`expected a rep view, got ${view.kind}`);
  return view;
}

/** Everything but the knees and hips hidden. */
function lowVisibility(): PoseFrame {
  const hide = new Set<number>([LM.LEFT_KNEE, LM.RIGHT_KNEE, LM.LEFT_ANKLE, LM.RIGHT_ANKLE, LM.LEFT_WRIST, LM.RIGHT_WRIST]);
  return buildBodyPose({ visibility: (i) => (hide.has(i) ? 0.05 : 0.99) });
}

// Feature: player-feedback, Property 9: form meter value is clamped and monotone with the sampled angle
describe('Property 9: the rep meter is clamped, 0 at the baseline, 1 at the threshold, monotone', () => {
  const neutral = angleDeg({ min: 150, max: 179 });

  it('is always within 0..1', () => {
    fc.assert(
      fc.property(neutral, angleDeg({ min: 20, max: 180 }), (n, e) => {
        const v = rep(squat(knees(e), profileWith(n))).value;
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }),
      RUNS,
    );
  });

  it('is 0 at the standing baseline and above it', () => {
    fc.assert(
      fc.property(neutral, fc.double({ min: 0, max: 1, noNaN: true }), (n, f) => {
        const e = n + f * (180 - n);
        expect(rep(squat(knees(e), profileWith(n))).value).toBeCloseTo(0, 6);
      }),
      RUNS,
    );
  });

  it('is 1 at the enter threshold and below it, and passed only past it', () => {
    fc.assert(
      fc.property(neutral, fc.double({ min: 60, max: BENT - 0.01, noNaN: true }), (n, e) => {
        const v = rep(squat(knees(e), profileWith(n)));
        expect(v.value).toBeCloseTo(1, 6);
        expect(v.passed).toBe(true);
      }),
      RUNS,
    );
    const at = rep(squat(knees(BENT)));
    expect(at.value).toBeCloseTo(1, 6);
    const above = rep(squat(knees(BENT + 0.5)));
    expect(above.passed).toBe(false);
    expect(above.value).toBeLessThan(1);
  });

  it('never decreases as the knee bends further', () => {
    fc.assert(
      fc.property(neutral, angleDeg({ min: 60, max: 180 }), angleDeg({ min: 60, max: 180 }), (n, a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        const p = profileWith(n);
        expect(rep(squat(knees(lo), p)).value).toBeGreaterThanOrEqual(rep(squat(knees(hi), p)).value - 1e-9);
      }),
      RUNS,
    );
  });

  it('reads 0 for a standing neutral frame (the detector arms on it)', () => {
    const view = rep(squat(knees(180)));
    expect(view).toEqual({ kind: 'rep', value: 0, passed: false, lungeBlocked: false });
  });
});

// Feature: player-feedback, Property 10: lunge hint fires exactly when the detector blocks entry on the other knee
describe('Property 10: lungeBlocked', () => {
  const knee = angleDeg({ min: 60, max: 180, avoid: [LUNGE_BENT] });

  it('is true exactly when the own knee is past lunge.bentDeg and the other knee is bent too', () => {
    fc.assert(
      fc.property(knee, knee, (own, other) => {
        const v = rep(lunge(knees(own, other)));
        const ownPast = own < LUNGE_BENT;
        const otherBent = other < LUNGE_BENT;
        expect(v.lungeBlocked).toBe(ownPast && otherBent);
        expect(v.passed).toBe(ownPast && !otherBent);
      }),
      RUNS,
    );
  });

  it('does not depend on the other knee once the own knee is not bent enough', () => {
    fc.assert(
      fc.property(angleDeg({ min: LUNGE_BENT + 1, max: 180 }), knee, (own, other) => {
        expect(rep(lunge(knees(own, other))).lungeBlocked).toBe(false);
      }),
      RUNS,
    );
  });

  it('is false while the hips are rising (a jump is not the other knee)', () => {
    const jumping = profileWith(175, HIP_HEIGHT + 0.4);
    const v = rep(lunge(knees(90, 90), jumping));
    expect(v.lungeBlocked).toBe(false);
    expect(v.passed).toBe(false);
  });

  it('is never set for another move', () => {
    expect(rep(squat(knees(90, 90))).lungeBlocked).toBe(false);
  });

  it('has no jump: the value is continuous across the other knee crossing the threshold', () => {
    const a = rep(lunge(knees(100, LUNGE_BENT - 0.001)));
    const b = rep(lunge(knees(100, LUNGE_BENT + 0.001)));
    expect(a.lungeBlocked).toBe(true);
    expect(b.lungeBlocked).toBe(false);
    expect(Math.abs(a.value - b.value)).toBeLessThan(1e-6);
  });
});

// Feature: player-feedback, Property 12: a low-visibility frame holds the meter's last value
describe('Property 12: low visibility holds the last view', () => {
  const previous = fc.oneof(
    fc.record({
      kind: fc.constant('rep' as const),
      value: fc.double({ min: 0, max: 1, noNaN: true }),
      passed: fc.boolean(),
      lungeBlocked: fc.boolean(),
    }),
    fc.record({ kind: fc.constant('hold' as const), inPosition: fc.boolean() }),
  );

  it('returns the previous view unchanged for a rep move', () => {
    fc.assert(
      fc.property(previous.filter((p) => p.kind === 'rep'), (p) => {
        expect(squat(lowVisibility(), PROFILE, p)).toBe(p);
      }),
      RUNS,
    );
  });

  it('returns the previous view unchanged for a hold move', () => {
    fc.assert(
      fc.property(previous.filter((p) => p.kind === 'hold'), (p) => {
        const view = formMeter('pranamasana', 'standing', lowVisibility(), DEFAULT_THRESHOLDS, PROFILE, 'entry', undefined, p);
        expect(view).toBe(p);
      }),
      RUNS,
    );
  });

  it('adds no passed state when there is no previous view', () => {
    expect(squat(lowVisibility())).toEqual({ kind: 'rep', value: 0, passed: false, lungeBlocked: false });
    const hold = formMeter('pranamasana', 'standing', lowVisibility(), DEFAULT_THRESHOLDS, PROFILE, 'entry', undefined);
    expect(hold).toEqual({ kind: 'hold', inPosition: false });
  });

  it('ignores a previous view of the other kind', () => {
    const hold: FormMeterView = { kind: 'hold', inPosition: true };
    expect(squat(lowVisibility(), PROFILE, hold)).toEqual({ kind: 'rep', value: 0, passed: false, lungeBlocked: false });
  });

  it('measures again as soon as the joints are visible', () => {
    const stale: FormMeterView = { kind: 'rep', value: 0.9, passed: true, lungeBlocked: false };
    expect(rep(squat(knees(180), PROFILE, stale))).toEqual({ kind: 'rep', value: 0, passed: false, lungeBlocked: false });
  });
});

describe('the meter reads what the detector counts with', () => {
  /** Runs a real detector on a calibrated profile and returns its events and the meter on each frame. */
  function run(moveId: 'gaja-vadivu' | 'ashva-vadivu', frames: readonly PoseFrame[], side?: 'left') {
    const detector = new MoveDetector();
    expect(detector.setCalibrationProfile(PROFILE)).toEqual({ ok: true });
    detector.setActiveMove(moveId);
    const events: DetectorEvent[] = [];
    const views: FormMeterView[] = [];
    const config = DEFAULT_THRESHOLDS;
    for (const f of frames) {
      events.push(...detector.processFrame(f));
      views.push(formMeter(moveId, 'standing', f, config, detector.getCalibrationProfile(), undefined, side));
    }
    return { events, views };
  }

  /** Stands, bends for a second, stands again: 20 ms frames. */
  function cycle(bent: [number, number]): PoseFrame[] {
    const out: PoseFrame[] = [];
    let t = 0;
    const add = (n: number, l: number, r: number): void => {
      for (let i = 0; i < n; i++) out.push(knees(l, r, (t += 20)));
    };
    add(60, 180, 180);
    add(60, bent[0], bent[1]);
    add(60, 180, 180);
    return out;
  }

  it('a squat the detector counts reads at least 1 and passed, and standing reads 0', () => {
    const { events, views } = run('gaja-vadivu', cycle([100, 100]));
    expect(events.filter((e) => e.type === 'rep-completed')).toHaveLength(1);
    const mid = rep(views[90]!);
    expect(mid.value).toBeGreaterThanOrEqual(1);
    expect(mid.passed).toBe(true);
    expect(rep(views[10]!).value).toBe(0);
    expect(rep(views[10]!).passed).toBe(false);
    expect(rep(views[150]!).value).toBe(0);
  });

  it('a lunge the detector counts reads at least 1 and passed, and a blocked one is not counted', () => {
    const counted = run('ashva-vadivu', cycle([100, 180]), 'left');
    expect(counted.events.filter((e) => e.type === 'rep-completed')).toHaveLength(1);
    const mid = rep(counted.views[90]!);
    expect(mid.value).toBeGreaterThanOrEqual(1);
    expect(mid.passed).toBe(true);
    expect(mid.lungeBlocked).toBe(false);

    const blocked = run('ashva-vadivu', cycle([100, 100]), 'left');
    expect(blocked.events.filter((e) => e.type === 'rep-completed')).toHaveLength(0);
    const view = rep(blocked.views[90]!);
    expect(view.passed).toBe(false);
    expect(view.lungeBlocked).toBe(true);
  });

  it('uses the calibration-relaxed config the detector built, not the raw one', () => {
    const profile = profileWith(150);
    const relaxed = applyCalibration(profile, DEFAULT_THRESHOLDS);
    // The enter threshold is not relaxed, the straight (exit) one is: the meter must see the same pair.
    expect(getConfigValue(relaxed, 'squat.bentDeg')).toBe(BENT);
    expect(getConfigValue(relaxed, 'squat.straightDeg')).toBeLessThan(DEFAULT_THRESHOLDS.squat.straightDeg);
    expect(rep(squat(knees(BENT - 5), profile)).passed).toBe(true);
  });

  it('a gentler session uses the same thresholds (gentler changes targets, not the detector)', () => {
    const emitted: SessionInput[] = [];
    const bridge = new DetectorBridge(new MoveDetector(), (i) => emitted.push(i));
    const before = bridge.getThresholds();
    bridge.setGentler(true);
    expect(bridge.getThresholds()).toBe(before);
    expect(bridge.getThresholds()).toEqual(DEFAULT_THRESHOLDS);
  });
});

describe('D9: one resolved config for the detector and the bridge changes no value', () => {
  it('resolveConfig of a resolved config equals the defaults the detector used before', () => {
    const resolved = resolveConfig();
    expect(resolved).toEqual(DEFAULT_THRESHOLDS);
    expect(resolveConfig(resolved)).toEqual(resolveConfig({}));
    expect(new DetectorBridge(new MoveDetector(), () => undefined).getThresholds()).toEqual(resolved);
  });

  it('a detector built from the resolved config behaves exactly like new MoveDetector()', () => {
    const resolved = resolveConfig();
    const make = (d: MoveDetector): DetectorEvent[] => {
      d.setCalibrationProfile(PROFILE);
      d.setActiveMove('gaja-vadivu');
      const out: DetectorEvent[] = [];
      let t = 0;
      for (const [l, r] of [[180, 180], [100, 100], [180, 180], [120, 150], [180, 180]] as const) {
        for (let i = 0; i < 40; i++) out.push(...d.processFrame(knees(l, r, (t += 20))));
      }
      return out;
    };
    const before = make(new MoveDetector());
    const after = make(new MoveDetector(resolved));
    expect(after).toEqual(before);
    expect(before.some((e) => e.type === 'rep-completed')).toBe(true);
  });

  it('the bridge hands out the object it was given', () => {
    const resolved = resolveConfig();
    const bridge = new DetectorBridge(new MoveDetector(resolved), () => undefined, resolved);
    expect(bridge.getThresholds()).toBe(resolved);
  });
});

describe('hold moves', () => {
  /** Pranamasana: wrists at chest height, `gap` shoulder widths apart. */
  function pranamasana(gap: number): PoseFrame {
    return buildBodyPose({ wrists: { bandFraction: 0.3, gapSwu: gap } });
  }
  const hold = (frame: PoseFrame, phase: 'entry' | 'keep' | undefined): FormMeterView =>
    formMeter('pranamasana', 'standing', frame, DEFAULT_THRESHOLDS, PROFILE, phase, undefined);

  it('is in position with the hands together under both tolerance sets', () => {
    expect(hold(pranamasana(0.2), 'entry')).toEqual({ kind: 'hold', inPosition: true });
    expect(hold(pranamasana(0.2), 'keep')).toEqual({ kind: 'hold', inPosition: true });
  });

  it('uses the wider keep tolerance only once the hold is being kept', () => {
    const { entry, keep } = DEFAULT_THRESHOLDS.pranamasana.palmsTogether;
    const gap = (entry + keep) / 2;
    expect(hold(pranamasana(gap), 'entry')).toEqual({ kind: 'hold', inPosition: false });
    expect(hold(pranamasana(gap), 'keep')).toEqual({ kind: 'hold', inPosition: true });
    // No phase (no hold running yet) is the entry tolerance.
    expect(hold(pranamasana(gap), undefined)).toEqual({ kind: 'hold', inPosition: false });
  });

  it('is not in position with the hands apart, even under keep', () => {
    expect(hold(pranamasana(1.5), 'keep')).toEqual({ kind: 'hold', inPosition: false });
  });
});

describe('none', () => {
  it('is returned for an unknown move', () => {
    expect(formMeter('no-such-move' as MoveId, 'standing', knees(180), DEFAULT_THRESHOLDS, PROFILE, undefined, undefined)).toEqual({
      kind: 'none',
    });
  });

  it('is returned for a rep move with no definition in the play mode', () => {
    expect(formMeter('gaja-vadivu', 'seated', knees(180), DEFAULT_THRESHOLDS, PROFILE, undefined, undefined)).toEqual({
      kind: 'none',
    });
  });
});

describe('bridge getters', () => {
  class Spy implements BridgeDetector {
    setPlayMode(): void {}
    setActiveMove(): void {}
    startHold(): void {}
    startCalibration(): void {}
    getCalibrationProfile(): CalibrationProfile {
      return PROFILE;
    }
    queued: DetectorEvent[] = [];
    processFrame(): DetectorEvent[] {
      const out = this.queued;
      this.queued = [];
      return out;
    }
    tick(): DetectorEvent[] {
      return [];
    }
  }

  it('holdPhase is entry until the detector credits time, keep after, entry again after a break', () => {
    const spy = new Spy();
    const bridge = new DetectorBridge(spy, () => undefined);
    expect(bridge.holdPhase()).toBeUndefined();
    bridge.startMoveCalibration('pranamasana');
    spy.queued = [{ type: 'calibration-complete', profile: PROFILE, timestampMs: 0 }];
    bridge.processFrame(BASE);
    expect(bridge.holdPhase()).toBe('entry');
    spy.queued = [{ type: 'hold-progress', moveId: 'pranamasana', holdMs: 100, targetMs: 10000, timestampMs: 100 }];
    bridge.processFrame(BASE);
    expect(bridge.holdPhase()).toBe('keep');
    spy.queued = [{ type: 'hold-broken', moveId: 'pranamasana', timestampMs: 200 }];
    bridge.processFrame(BASE);
    expect(bridge.holdPhase()).toBe('entry');
    bridge.reset();
    expect(bridge.holdPhase()).toBeUndefined();
  });

  it('getCalibrationProfile passes the detector profile through', () => {
    expect(new DetectorBridge(new Spy(), () => undefined).getCalibrationProfile()).toBe(PROFILE);
  });
});

describe('SessionController publishes the meter beside the RenderState', () => {
  class Source implements PoseSource {
    private frameCb: ((f: PoseFrame) => void) | undefined;
    start(): Promise<void> {
      return Promise.resolve();
    }
    stop(): void {}
    onFrame(cb: (f: PoseFrame) => void): Unsubscribe {
      this.frameCb = cb;
      return () => undefined;
    }
    onError(): Unsubscribe {
      return () => undefined;
    }
    emit(f: PoseFrame): void {
      this.frameCb?.(f);
    }
  }

  class Spy implements BridgeDetector {
    queued: DetectorEvent[] = [];
    setPlayMode(): void {}
    setActiveMove(): void {}
    startHold(): void {}
    startCalibration(): void {}
    getCalibrationProfile(): CalibrationProfile {
      return PROFILE;
    }
    processFrame(): DetectorEvent[] {
      const out = this.queued;
      this.queued = [];
      return out;
    }
    tick(): DetectorEvent[] {
      return [];
    }
  }

  function rig(mode: 'camera' | 'keyboard') {
    let now = 1000;
    const source = new Source();
    const spy = new Spy();
    const queue: SessionInput[] = [];
    const store: StreakStore = { read: () => null, write: () => undefined };
    const input: InputSource = { drain: () => queue.splice(0, queue.length), dispose: () => undefined };
    const seen: Array<{ state: RenderState; meter: FormMeterView | undefined; atMs: number }> = [];
    const sceneMeters: Array<FormMeterView | undefined> = [];
    const controller = new SessionController({
      clock: { nowMs: () => now },
      dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
      store,
      input,
      overlay: { render: (state, meter) => void seen.push({ state, meter, atMs: now }) },
      scene: { applyRenderState: (_s, _sh, meter) => void sceneMeters.push(meter) },
      visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
      camera: (emit) => ({ source, bridge: new DetectorBridge(spy, emit) }),
    });
    const step = (ms: number): void => {
      now += ms;
      controller.update();
    };
    const act = (a: UiAction): void => {
      now += 500;
      controller.dispatchUiAction(a);
    };
    const frame = (f: PoseFrame, ...events: DetectorEvent[]): void => {
      spy.queued = events;
      source.emit(f);
      step(16);
    };
    const play = async (): Promise<void> => {
      act('begin');
      act('acknowledge');
      act(mode === 'camera' ? 'chooseCamera' : 'chooseKeyboard');
      if (mode === 'camera') {
        await new Promise((r) => setTimeout(r, 0));
        step(500);
        frame(BASE); // body in view
        frame(BASE, { type: 'calibration-complete', profile: PROFILE, timestampMs: 0 });
      }
      act('ready');
      step(2500);
      if (mode === 'camera') frame(BASE, { type: 'calibration-complete', profile: PROFILE, timestampMs: 0 });
      step(16);
    };
    return { controller, seen, sceneMeters, frame, step, play, now: () => now };
  }

  it('shows a meter in camera mode on a playing Move, and the RenderState has no meter field', async () => {
    const t = rig('camera');
    await t.play();
    expect(t.controller.renderState.move?.subState).toBe('playing');
    expect(Object.keys(t.controller.renderState)).not.toContain('meter');
    t.frame(knees(100));
    const last = t.seen.at(-1)!;
    expect(last.meter).toEqual({ kind: 'rep', value: 1, passed: true, lungeBlocked: false });
    expect(t.sceneMeters.at(-1)).toEqual(last.meter);
  });

  it('shows no meter in Keyboard_Mode', async () => {
    const t = rig('keyboard');
    await t.play();
    t.step(16);
    expect(t.controller.renderState.move?.subState).toBe('playing');
    expect(t.seen.length).toBeGreaterThan(3);
    expect(t.seen.every((s) => s.meter === undefined)).toBe(true);
    expect(t.sceneMeters.every((m) => m === undefined)).toBe(true);
  });

  it('shows no meter before the Move is playing', async () => {
    const t = rig('camera');
    await t.play();
    // Every publish before the playing step has no meter.
    const firstPlaying = t.seen.findIndex((s) => s.state.move?.subState === 'playing');
    expect(firstPlaying).toBeGreaterThan(0);
    expect(t.seen.slice(0, firstPlaying).every((s) => s.meter === undefined)).toBe(true);
  });

  it('updates within 150 ms of a new frame (fake clock)', async () => {
    const t = rig('camera');
    await t.play();
    t.frame(knees(100));
    const bent = t.seen.at(-1)!;
    expect(rep(bent.meter!).passed).toBe(true);
    // A standing frame arrives; the next publish within 150 ms already shows it.
    const arrivedAt = t.now();
    t.frame(knees(180));
    t.step(100);
    const after = t.seen.at(-1)!;
    expect(after.atMs - arrivedAt).toBeLessThanOrEqual(150);
    expect(rep(after.meter!)).toEqual({ kind: 'rep', value: 0, passed: false, lungeBlocked: false });
  });

  it('keeps the last view when a frame cannot be measured, with no new passed', async () => {
    const t = rig('camera');
    await t.play();
    t.frame(knees(180));
    const before = t.seen.at(-1)!.meter;
    t.frame(lowVisibility());
    expect(t.seen.at(-1)!.meter).toBe(before);
    expect(rep(t.seen.at(-1)!.meter!).passed).toBe(false);
  });
});
