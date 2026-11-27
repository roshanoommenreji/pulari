import { describe, expect, it } from 'vitest';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { HoldTracker } from '../../src/detector/holdTracker';
import { LM } from '../../src/detector/landmarks';
import { measureFrame } from '../../src/detector/measure';
import type { Measurements } from '../../src/detector/measure';
import { HOLD_EVALUATORS } from '../../src/detector/moves/holdMoves';
import type { ToleranceSet } from '../../src/detector/moves/holdMoves';
import { evaluateVirabhadrasanaII } from '../../src/detector/moves/virabhadrasanaII';
import type { LandmarkIndex } from '../../src/detector/landmarks';
import type { PoseFrame, Side } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const CONFIG = DEFAULT_THRESHOLDS;
const V = CONFIG.virabhadra;
const SHOULDER_WIDTH = 0.12;
const IMAGE = { width: 640, height: 480 };
const ASPECT = IMAGE.width / IMAGE.height;
const UPPER_ARM = 0.9;
const FOREARM = 0.8;
const STRAIGHT = 180;
const FRONT_KNEE = 120;
const FRAME_MS = 100;

/** Arms straight out at shoulder height, replacing the hanging arms of the generator. */
function withArmsOut(frame: PoseFrame, droopSwu = 0): PoseFrame {
  const image = [...frame.image];
  const arm = (shoulder: LandmarkIndex, elbow: LandmarkIndex, wrist: LandmarkIndex, outward: 1 | -1): void => {
    const s = image[shoulder]!;
    const at = (len: number, drop: number): { x: number; y: number } => ({
      x: s.x + (outward * len * SHOULDER_WIDTH) / ASPECT,
      y: s.y + drop * SHOULDER_WIDTH,
    });
    image[elbow] = { ...image[elbow]!, ...at(UPPER_ARM, 0) };
    image[wrist] = { ...image[wrist]!, ...at(UPPER_ARM + FOREARM, droopSwu) };
  };
  arm(LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST, 1);
  arm(LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST, -1);
  return { ...frame, image };
}

function warrior(kneeLeftDeg: number, kneeRightDeg: number, droopSwu = 0): PoseFrame {
  return withArmsOut(buildBodyPose({ kneeLeftDeg, kneeRightDeg, shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE }), droopSwu);
}

function evaluate(frame: PoseFrame, tolerance: ToleranceSet, supported = false, locked?: Side) {
  return evaluateVirabhadrasanaII(measureFrame(frame, CONFIG), CONFIG, tolerance, supported, locked);
}

describe('virabhadrasana-ii evaluator', () => {
  it('is registered as a hold move', () => {
    expect(HOLD_EVALUATORS['virabhadrasana-ii']).toBe(evaluateVirabhadrasanaII);
    expect(SUPPORTED_MOVES).toContain('virabhadrasana-ii');
  });

  it('accepts the left knee as the front knee and reports left', () => {
    expect(evaluate(warrior(FRONT_KNEE, STRAIGHT), 'entry')).toEqual({ valid: true, side: 'left' });
  });

  it('accepts the right knee as the front knee and reports right', () => {
    expect(evaluate(warrior(STRAIGHT, FRONT_KNEE), 'entry')).toEqual({ valid: true, side: 'right' });
  });

  it('checks only the locked side', () => {
    const frame = warrior(FRONT_KNEE, STRAIGHT);
    expect(evaluate(frame, 'keep', false, 'left').valid).toBe(true);
    expect(evaluate(frame, 'keep', false, 'right').valid).toBe(false);
  });

  it('rejects a front knee outside the band, so deep lunging is not rewarded', () => {
    expect(evaluate(warrior(V.frontKneeMin.keep - 10, STRAIGHT), 'keep').valid).toBe(false);
    expect(evaluate(warrior(V.frontKneeMax.keep + 10, STRAIGHT), 'keep').valid).toBe(false);
  });

  it('rejects two bent knees and two straight knees', () => {
    expect(evaluate(warrior(FRONT_KNEE, FRONT_KNEE), 'keep').valid).toBe(false);
    expect(evaluate(warrior(STRAIGHT, STRAIGHT), 'keep').valid).toBe(false);
  });

  it('rejects arms hanging down', () => {
    const hanging = buildBodyPose({ kneeLeftDeg: FRONT_KNEE, shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE });
    expect(evaluate(hanging, 'keep').valid).toBe(false);
  });

  it('rejects the frame when a needed landmark is not visible', () => {
    const frame = warrior(FRONT_KNEE, STRAIGHT);
    const hidden = { ...frame, image: frame.image.map((l, i) => (i === LM.RIGHT_WRIST ? { ...l, visibility: 0 } : l)) };
    expect(evaluate(hidden, 'keep').valid).toBe(false);
  });

  it('uses the looser keep tolerance once holding, but not for entry', () => {
    const between = (V.frontKneeMax.entry + V.frontKneeMax.keep) / 2;
    const frame = warrior(between, STRAIGHT);
    expect(evaluate(frame, 'entry').valid).toBe(false);
    expect(evaluate(frame, 'keep').valid).toBe(true);
  });

  it('accepts a looser pose when a support aid is declared', () => {
    const tooStraightForNormal = (V.frontKneeMax.entry + V.supported.frontKneeMax.entry) / 2;
    const frame = warrior(tooStraightForNormal, STRAIGHT);
    expect(evaluate(frame, 'entry', false).valid).toBe(false);
    expect(evaluate(frame, 'entry', true)).toEqual({ valid: true, side: 'left' });

    const droopy = warrior(FRONT_KNEE, STRAIGHT, (V.armHorizontalTolSwu.keep + V.supported.armHorizontalTolSwu.keep) / 2);
    expect(evaluate(droopy, 'keep', false).valid).toBe(false);
    expect(evaluate(droopy, 'keep', true).valid).toBe(true);
  });
});

describe('HoldTracker with virabhadrasana-ii', () => {
  const GOOD: Measurements = measureFrame(warrior(FRONT_KNEE, STRAIGHT), CONFIG);
  const BAD: Measurements = measureFrame(warrior(STRAIGHT, STRAIGHT), CONFIG);

  it('uses the longer grace with a support aid', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'virabhadrasana-ii', supportAid: true });
    tracker.update(GOOD, 0);
    tracker.update(BAD, FRAME_MS);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.graceMs + 1)).toEqual([]);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.supportedGraceMs + 1).map((e) => e.type)).toEqual(['hold-broken']);
  });

  it('breaks after the normal grace without a support aid', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'virabhadrasana-ii' });
    tracker.update(GOOD, 0);
    tracker.update(BAD, FRAME_MS);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.graceMs + 1).map((e) => e.type)).toEqual(['hold-broken']);
  });

  it('completes with the side in the events', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'virabhadrasana-ii', targetMs: 1000 });
    const events = Array.from({ length: 12 }, (_, i) => tracker.update(GOOD, i * FRAME_MS)).flat();
    expect(events.at(-1)).toMatchObject({ type: 'hold-complete', moveId: 'virabhadrasana-ii', side: 'left' });
  });
});
