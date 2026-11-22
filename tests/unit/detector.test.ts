import { describe, expect, it } from 'vitest';
import { ConfigError, DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { MoveDetector, SUPPORTED_MOVES } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import type { CalibrationProfile, DetectorEvent, PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const STEP_MS = 50;
const SHOULDER_WIDTH = 0.12;
const BENT_DEG = 90;
const STRAIGHT_DEG = 180;
const CAL_FRAMES = Math.ceil(DEFAULT_THRESHOLDS.calibration.durationMs / STEP_MS) + 1;
const PHASE_FRAMES = 30;

function frameAt(t: number, kneeDeg = STRAIGHT_DEG, overrides: Parameters<typeof buildBodyPose>[0] = {}): PoseFrame {
  return buildBodyPose({
    shoulderWidth: SHOULDER_WIDTH,
    timestampMs: t,
    kneeLeftDeg: kneeDeg,
    kneeRightDeg: kneeDeg,
    ...overrides,
  });
}

/** Feeds frames with the given knee angle, returns the next free timestamp and the events. */
function feed(
  det: MoveDetector,
  from: number,
  count: number,
  kneeDeg = STRAIGHT_DEG,
): { next: number; events: DetectorEvent[] } {
  const events: DetectorEvent[] = [];
  for (let i = 0; i < count; i++) events.push(...det.processFrame(frameAt(from + i * STEP_MS, kneeDeg)));
  return { next: from + count * STEP_MS, events };
}

function squatCycle(det: MoveDetector, from: number): { next: number; events: DetectorEvent[] } {
  const rest = feed(det, from, PHASE_FRAMES);
  const bent = feed(det, rest.next, PHASE_FRAMES, BENT_DEG);
  const back = feed(det, bent.next, PHASE_FRAMES);
  return { next: back.next, events: [...rest.events, ...bent.events, ...back.events] };
}

const moveEvents = (events: DetectorEvent[]): DetectorEvent[] =>
  events.filter((e) => e.type === 'rep-completed' || e.type.startsWith('hold-'));

function standingProfile(): CalibrationProfile {
  const f = frameAt(0);
  return {
    torsoCentre: { x: 0.5, y: 0.45 },
    shoulderMidpoint: { x: 0.5, y: f.image[LM.LEFT_SHOULDER]!.y },
    shoulderWidth: SHOULDER_WIDTH,
    hipHeight: f.image[LM.LEFT_HIP]!.y,
    neutralAngles: { kneeLeft: STRAIGHT_DEG, kneeRight: STRAIGHT_DEG },
  };
}

describe('MoveDetector', () => {
  it('lists the supported moves', () => {
    expect(SUPPORTED_MOVES).toContain('gaja-vadivu');
    expect(SUPPORTED_MOVES).toContain('pranamasana');
  });

  it('throws ConfigError for an invalid override', () => {
    expect(() => new MoveDetector({ visibility: { min: 2 } })).toThrow(ConfigError);
  });

  it('emits no rep events without a profile', () => {
    const det = new MoveDetector();
    det.setActiveMove('gaja-vadivu');
    const { events } = squatCycle(det, 0);
    expect(moveEvents(events)).toEqual([]);
    expect(det.getCalibrationProfile()).toBeUndefined();
  });

  it('completes calibration, then counts a squat with the timestamp of the causing frame', () => {
    const det = new MoveDetector();
    det.setActiveMove('gaja-vadivu');
    det.startCalibration();
    const cal = feed(det, 0, CAL_FRAMES);
    const done = cal.events.filter((e) => e.type === 'calibration-complete');
    expect(done).toHaveLength(1);
    expect(det.getCalibrationProfile()).toBeDefined();

    const { events } = squatCycle(det, cal.next);
    const reps = events.filter((e) => e.type === 'rep-completed');
    expect(reps).toHaveLength(1);
    const rep = reps[0]!;
    expect(rep.type === 'rep-completed' && rep.count).toBe(1);
    // The rep completes during the final phase, so its timestamp is one of those frames.
    const finalStart = cal.next + 2 * PHASE_FRAMES * STEP_MS;
    expect(rep.timestampMs).toBeGreaterThanOrEqual(finalStart);
    expect(rep.timestampMs % STEP_MS).toBe(0);
    expect(events.filter((e) => e.type === 'guidance')).toEqual([]);
  });

  it('counts with a supplied valid profile and emits no calibration event', () => {
    const det = new MoveDetector();
    det.setActiveMove('gaja-vadivu');
    expect(det.setCalibrationProfile(standingProfile())).toEqual({ ok: true });
    const { events } = squatCycle(det, 0);
    expect(events.filter((e) => e.type === 'rep-completed')).toHaveLength(1);
    expect(events.some((e) => e.type === 'calibration-complete')).toBe(false);
  });

  it('keeps the previous profile when a supplied profile is invalid', () => {
    const det = new MoveDetector();
    const good = standingProfile();
    det.setCalibrationProfile(good);
    const result = det.setCalibrationProfile({ ...good, shoulderWidth: Number.NaN });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.field).toBe('shoulderWidth');
    expect(det.getCalibrationProfile()).toEqual(good);
  });

  it('rejects startHold for a rep move and setActiveMove for a hold move with TypeError', () => {
    const det = new MoveDetector();
    expect(() => det.startHold({ moveId: 'gaja-vadivu' } as never)).toThrow(TypeError);
    expect(() => det.setActiveMove('pranamasana' as never)).toThrow(TypeError);
    expect(() => det.setActiveMove('nonsense' as never)).toThrow(TypeError);
    expect(() => det.startHold({ moveId: 'pranamasana' })).not.toThrow();
  });

  it('discards invalid frames without events or state change', () => {
    const det = new MoveDetector();
    det.setActiveMove('gaja-vadivu');
    det.setCalibrationProfile(standingProfile());
    const ok = frameAt(1000);
    expect(det.processFrame(ok)).toEqual([]);
    const short = { ...frameAt(1050), image: ok.image.slice(0, 32) };
    expect(det.processFrame(short)).toEqual([]);
    expect(det.processFrame(frameAt(1000))).toEqual([]); // not after the last timestamp
    expect(det.processFrame(frameAt(Number.NaN))).toEqual([]);
    expect(det.processFrame({ ...frameAt(1100), imageSize: { width: 0, height: 480 } })).toEqual([]);
    // The detector still accepts the next valid frame after the discarded ones.
    const { events } = squatCycle(det, 1100);
    expect(events.filter((e) => e.type === 'rep-completed')).toHaveLength(1);
  });

  it('fails calibration from tick alone once the timeout passes', () => {
    const det = new MoveDetector();
    det.startCalibration();
    expect(det.tick(0)).toEqual([]);
    const events = det.tick(DEFAULT_THRESHOLDS.calibration.timeoutMs);
    expect(events.filter((e) => e.type === 'calibration-failed')).toEqual([
      { type: 'calibration-failed', timestampMs: DEFAULT_THRESHOLDS.calibration.timeoutMs },
    ]);
    expect(det.getCalibrationProfile()).toBeUndefined();
  });

  it('ignores a tick that is not after the last timestamp', () => {
    const det = new MoveDetector();
    det.processFrame(frameAt(500));
    expect(det.tick(500)).toEqual([]);
    expect(det.tick(400)).toEqual([]);
  });

  it('emits body-not-in-view guidance from ticks when nobody is detected', () => {
    const det = new MoveDetector();
    det.setActiveMove('gaja-vadivu');
    det.processFrame(frameAt(0));
    const delay = DEFAULT_THRESHOLDS.framing.guidanceDelayMs;
    expect(det.tick(STEP_MS)).toEqual([]);
    const events = det.tick(STEP_MS + delay);
    expect(events).toEqual([{ type: 'guidance', kind: 'body-not-in-view', timestampMs: STEP_MS + delay }]);
  });
});
