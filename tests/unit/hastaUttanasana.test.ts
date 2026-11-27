import { describe, expect, it } from 'vitest';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { LM } from '../../src/detector/landmarks';
import { measureFrame } from '../../src/detector/measure';
import { HOLD_EVALUATORS } from '../../src/detector/moves/holdMoves';
import { evaluateHastaUttanasana } from '../../src/detector/moves/hastaUttanasana';
import type { ToleranceSet } from '../../src/detector/moves/holdMoves';
import type { LandmarkIndex } from '../../src/detector/landmarks';
import type { PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const CONFIG = DEFAULT_THRESHOLDS;
const SHOULDER_WIDTH = 0.12;
const IMAGE = { width: 640, height: 480 };
const ASPECT = IMAGE.width / IMAGE.height;
const UPPER_ARM = 0.9;
const FOREARM = 0.8;
const DEG_TO_RAD = Math.PI / 180;
const OVERHEAD_DEG = 180;
const { entry: ENTRY_DEG, keep: KEEP_DEG } = CONFIG.hastaUttanasana.overheadDeg;
const BETWEEN_DEG = (ENTRY_DEG + KEEP_DEG) / 2;

/**
 * Straight arms raised to `abductDeg` at the shoulder (0 hanging, 90 horizontal,
 * 180 overhead; the measured angle is a few degrees larger because the hip sits
 * slightly inward of the shoulder). The generator only hangs arms or places wrists by band, so the
 * arm landmarks are replaced here. Positions are normalised image coordinates.
 */
function raiseArms(abductDeg: number): PoseFrame {
  const built = buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE });
  const base = { ...built, image: [...built.image] };
  const arm = (shoulder: LandmarkIndex, elbow: LandmarkIndex, wrist: LandmarkIndex, outward: 1 | -1): void => {
    const s = base.image[shoulder]!;
    const dx = Math.sin(abductDeg * DEG_TO_RAD) * outward;
    const dy = Math.cos(abductDeg * DEG_TO_RAD);
    const at = (len: number): { x: number; y: number } => ({
      x: s.x + (dx * len * SHOULDER_WIDTH) / ASPECT,
      y: s.y + dy * len * SHOULDER_WIDTH,
    });
    base.image[elbow] = { ...base.image[elbow]!, ...at(UPPER_ARM) };
    base.image[wrist] = { ...base.image[wrist]!, ...at(UPPER_ARM + FOREARM) };
  };
  arm(LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST, 1);
  arm(LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST, -1);
  return base;
}

function withLandmark(frame: PoseFrame, index: LandmarkIndex, at: Partial<{ x: number; y: number; visibility: number }>): PoseFrame {
  return { ...frame, image: frame.image.map((l, i) => (i === index ? { ...l, ...at } : l)) };
}

function isValid(frame: PoseFrame, tolerance: ToleranceSet): boolean {
  return evaluateHastaUttanasana(measureFrame(frame, CONFIG), CONFIG, tolerance, false).valid;
}

describe('hasta-uttanasana evaluator', () => {
  it('is registered as a hold move', () => {
    expect(HOLD_EVALUATORS['hasta-uttanasana']).toBe(evaluateHastaUttanasana);
    expect(SUPPORTED_MOVES).toContain('hasta-uttanasana');
  });

  it('accepts straight arms held overhead', () => {
    const frame = raiseArms(OVERHEAD_DEG);
    expect(isValid(frame, 'entry')).toBe(true);
    expect(isValid(frame, 'keep')).toBe(true);
  });

  it('rejects arms hanging and arms at shoulder height', () => {
    expect(isValid(raiseArms(0), 'keep')).toBe(false);
    expect(isValid(raiseArms(90), 'keep')).toBe(false);
  });

  it('rejects the pose when one arm is lowered', () => {
    const frame = raiseArms(OVERHEAD_DEG);
    const hanging = raiseArms(0);
    const mixed: PoseFrame = {
      ...frame,
      image: frame.image.map((l, i) =>
        i === LM.RIGHT_ELBOW || i === LM.RIGHT_WRIST ? hanging.image[i]! : l,
      ),
    };
    expect(isValid(mixed, 'keep')).toBe(false);
  });

  it('rejects a bent elbow even with the wrist overhead', () => {
    // Wrist pulled in next to the shoulder line keeps it above the shoulder but bends the elbow.
    const frame = raiseArms(OVERHEAD_DEG);
    const elbow = frame.image[LM.LEFT_ELBOW]!;
    const bent = withLandmark(frame, LM.LEFT_WRIST, { x: elbow.x + (0.8 * SHOULDER_WIDTH) / ASPECT, y: elbow.y });
    expect(isValid(bent, 'keep')).toBe(false);
  });

  it('rejects a wrist below its shoulder', () => {
    const frame = raiseArms(OVERHEAD_DEG);
    const shoulder = frame.image[LM.LEFT_SHOULDER]!;
    expect(isValid(withLandmark(frame, LM.LEFT_WRIST, { y: shoulder.y + 0.05 }), 'keep')).toBe(false);
  });

  it('rejects the frame when a needed landmark is not visible', () => {
    const frame = raiseArms(OVERHEAD_DEG);
    expect(isValid(withLandmark(frame, LM.RIGHT_WRIST, { visibility: 0 }), 'keep')).toBe(false);
    expect(isValid(withLandmark(frame, LM.LEFT_HIP, { visibility: 0 }), 'keep')).toBe(false);
  });

  it('uses the looser keep angle once holding, but not for entry', () => {
    const frame = raiseArms(BETWEEN_DEG);
    expect(isValid(frame, 'entry')).toBe(false);
    expect(isValid(frame, 'keep')).toBe(true);
  });

  it('rejects arms below the keep angle', () => {
    expect(isValid(raiseArms(KEEP_DEG - 15), 'keep')).toBe(false);
  });
});
