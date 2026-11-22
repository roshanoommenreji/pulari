import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Calibrator, applyCalibration, validateProfile } from '../../src/detector/calibration';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { FramingChecker } from '../../src/detector/framing';
import type { DetectorEvent, PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { invalidProfile, profile } from '../generators/profile';

const cal = DEFAULT_THRESHOLDS.calibration;
const STEP_MS = 50;

function frameAt(t: number, overrides: Parameters<typeof buildBodyPose>[0] = {}): PoseFrame {
  return buildBodyPose({ shoulderWidth: 0.12, timestampMs: t, ...overrides });
}

function run(calibrator: Calibrator, frames: PoseFrame[]): DetectorEvent[] {
  return frames.flatMap((f) => calibrator.accept(f));
}

function stillFrames(count: number, from = 0, overrides: Parameters<typeof buildBodyPose>[0] = {}): PoseFrame[] {
  return Array.from({ length: count }, (_, i) => frameAt(from + i * STEP_MS, overrides));
}

describe('Calibrator', () => {
  it('completes with a valid profile after the window and minimum frames', () => {
    const c = new Calibrator();
    c.start(0);
    const events = run(c, stillFrames(Math.ceil(cal.durationMs / STEP_MS) + 1, 0, { kneeLeftDeg: 172, kneeRightDeg: 168 }));
    expect(events).toHaveLength(1);
    const ev = events[0]!;
    expect(ev.type).toBe('calibration-complete');
    if (ev.type !== 'calibration-complete') return;
    expect(validateProfile(ev.profile).ok).toBe(true);
    expect(ev.profile.neutralAngles.kneeLeft).toBeCloseTo(172, 3);
    expect(ev.profile.hipHeight).toBeDefined();
    expect(c.active).toBe(false);
  });

  it('does not complete before the minimum frame count', () => {
    const c = new Calibrator();
    c.start(0);
    // Window length reached with only a few frames.
    const events = run(c, [frameAt(0), frameAt(cal.durationMs)]);
    expect(events).toEqual([]);
    expect(c.frameCount).toBe(2);
  });

  it('ignores frames with a missing required landmark', () => {
    const c = new Calibrator();
    c.start(0);
    const hidden = (i: number): number => (i === 27 ? 0 : 0.99);
    run(c, stillFrames(5, 0, { visibility: hidden }));
    expect(c.frameCount).toBe(0);
  });

  it('ignores frames while guidance is active', () => {
    const framing = new FramingChecker();
    framing.setCondition('keep-feet-grounded', true, 0);
    const c = new Calibrator(DEFAULT_THRESHOLDS, framing);
    c.start(0);
    run(c, stillFrames(5));
    expect(c.frameCount).toBe(0);
  });

  it('restarts the window when the shoulders move more than the stillness tolerance', () => {
    const c = new Calibrator();
    c.start(0);
    run(c, stillFrames(10));
    expect(c.frameCount).toBe(10);
    run(c, [frameAt(600, { centre: { x: 0.65, y: 0.45 } })]);
    expect(c.frameCount).toBe(1);
  });

  it('fails once from frames and never again, and from tick alone', () => {
    const c = new Calibrator();
    c.start(0);
    const events = [
      ...run(c, [frameAt(100)]),
      ...c.tick(cal.timeoutMs - 1),
      ...c.tick(cal.timeoutMs),
      ...c.tick(cal.timeoutMs + 1000),
      ...run(c, stillFrames(3, cal.timeoutMs + 2000)),
    ];
    expect(events).toEqual([{ type: 'calibration-failed', timestampMs: cal.timeoutMs }]);
  });

  it('accepts a seated frame without hips and omits hipHeight', () => {
    const c = new Calibrator(DEFAULT_THRESHOLDS, undefined, 'seated');
    c.start(0);
    const seated = (t: number): PoseFrame =>
      frameAt(t, { visibility: (i) => (i >= 23 ? 0 : 0.99) });
    const events = run(c, Array.from({ length: 50 }, (_, i) => seated(i * STEP_MS)));
    const ev = events[0];
    expect(ev?.type).toBe('calibration-complete');
    if (ev?.type === 'calibration-complete') {
      expect(ev.profile.hipHeight).toBeUndefined();
      expect(validateProfile(ev.profile).ok).toBe(true);
    }
  });
});

describe('validateProfile', () => {
  it('accepts every generated valid profile', () => {
    fc.assert(fc.property(profile(), (p) => validateProfile(p).ok), { numRuns: 100 });
  });

  it('names the invalid field', () => {
    fc.assert(
      fc.property(invalidProfile(), ({ profile: p, field }) => {
        const r = validateProfile(p);
        return !r.ok && r.field === field;
      }),
      { numRuns: 100 },
    );
  });
});

describe('applyCalibration', () => {
  const base = DEFAULT_THRESHOLDS;
  const make = (knee: number, elbow: number) =>
    ({
      torsoCentre: { x: 0.5, y: 0.5 },
      shoulderMidpoint: { x: 0.5, y: 0.4 },
      shoulderWidth: 0.12,
      neutralAngles: { kneeLeft: knee, kneeRight: knee, elbowLeft: elbow, elbowRight: elbow },
    }) as const;

  it('relaxes straight thresholds for a joint that rests below the default', () => {
    const out = applyCalibration(make(150, 140), base);
    expect(out.squat.straightDeg).toBe(145);
    expect(out.arm.straightDeg).toBe(135);
  });

  it('uses the smaller neutral angle of the two sides', () => {
    const p = { ...make(170, 170), neutralAngles: { kneeLeft: 170, kneeRight: 150 } };
    expect(applyCalibration(p, base).squat.straightDeg).toBe(145);
  });

  it('never raises a threshold above its default and leaves distances alone', () => {
    const out = applyCalibration(make(180, 180), base);
    expect(out.squat.straightDeg).toBe(base.squat.straightDeg);
    expect(out.arm.straightDeg).toBe(base.arm.straightDeg);
    expect(out.pranamasana).toEqual(base.pranamasana);
    expect(out.safety).toEqual(base.safety);
  });

  it('reverts the squat pair when it would sit inside the hysteresis margin', () => {
    const out = applyCalibration(make(100, 100), base);
    // 100 - 5 = 95 is below bentDeg (135), so it is within the margin and the pair reverts.
    expect(out.squat).toEqual(base.squat);
  });

  it('property: no applied threshold is deeper than its default', () => {
    fc.assert(
      fc.property(profile(), (p) => {
        const out = applyCalibration(p, base);
        return out.squat.straightDeg <= base.squat.straightDeg && out.arm.straightDeg <= base.arm.straightDeg;
      }),
      { numRuns: 100 },
    );
  });
});
