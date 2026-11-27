import { describe, expect, it } from 'vitest';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { LM } from '../../src/detector/landmarks';
import { measureFrame } from '../../src/detector/measure';
import { HOLD_EVALUATORS } from '../../src/detector/moves/holdMoves';
import { evaluateStandingForwardBend } from '../../src/detector/moves/standingForwardBend';
import type { ToleranceSet } from '../../src/detector/moves/holdMoves';
import type { LandmarkIndex } from '../../src/detector/landmarks';
import type { PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const CONFIG = DEFAULT_THRESHOLDS;
const SHOULDER_WIDTH = 0.12;
const IMAGE = { width: 640, height: 480 };
const ASPECT = IMAGE.width / IMAGE.height;
const TORSO_SWU = 1.4;
const DEG_TO_RAD = Math.PI / 180;
const { entry: ENTRY_DEG, keep: KEEP_DEG } = CONFIG.forwardBend.minFlexionDeg;
const BETWEEN_DEG = (ENTRY_DEG + KEEP_DEG) / 2;
const DEEP_DEG = 100;

interface BendOptions {
  /** Hip flexion in degrees: 0 upright, 90 torso horizontal. */
  flexionDeg: number;
  /** Wrist depth below the hips in shoulder widths. */
  wristBelowHipSwu?: number;
  /** Bend the knees by moving each ankle in and up. */
  bentKnees?: boolean;
}

/**
 * Tips each shoulder about its own hip so the (shoulder, hip, knee) angle is
 * `180 - flexionDeg`, then hangs the hands below the hips. The generator only
 * builds upright bodies, so these landmarks are replaced. Positions are
 * normalised image coordinates.
 */
function bend({ flexionDeg, wristBelowHipSwu = 1, bentKnees = false }: BendOptions): PoseFrame {
  const built = buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE });
  const image = [...built.image];
  const torso = TORSO_SWU * SHOULDER_WIDTH;
  const sin = Math.sin(flexionDeg * DEG_TO_RAD);
  const cos = Math.cos(flexionDeg * DEG_TO_RAD);
  const side = (shoulder: LandmarkIndex, hip: LandmarkIndex, wrist: LandmarkIndex, elbow: LandmarkIndex): void => {
    const h = image[hip]!;
    const s = { x: h.x + (sin * torso) / ASPECT, y: h.y - cos * torso };
    image[shoulder] = { ...image[shoulder]!, ...s };
    const hand = { x: h.x, y: h.y + wristBelowHipSwu * SHOULDER_WIDTH };
    image[wrist] = { ...image[wrist]!, ...hand };
    image[elbow] = { ...image[elbow]!, x: h.x, y: (h.y + hand.y) / 2 };
  };
  side(LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_WRIST, LM.LEFT_ELBOW);
  side(LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_WRIST, LM.RIGHT_ELBOW);
  if (bentKnees) {
    for (const [knee, ankle] of [
      [LM.LEFT_KNEE, LM.LEFT_ANKLE],
      [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
    ] as const) {
      const k = image[knee]!;
      image[ankle] = { ...image[ankle]!, x: k.x + (0.9 * SHOULDER_WIDTH) / ASPECT, y: k.y + 0.9 * SHOULDER_WIDTH };
    }
  }
  return { ...built, image };
}

function withVisibility(frame: PoseFrame, index: LandmarkIndex, visibility: number): PoseFrame {
  return { ...frame, image: frame.image.map((l, i) => (i === index ? { ...l, visibility } : l)) };
}

function isValid(frame: PoseFrame, tolerance: ToleranceSet): boolean {
  return evaluateStandingForwardBend(measureFrame(frame, CONFIG), CONFIG, tolerance, false).valid;
}

describe('standing-forward-bend evaluator', () => {
  it('is registered as a hold move', () => {
    expect(HOLD_EVALUATORS['standing-forward-bend']).toBe(evaluateStandingForwardBend);
    expect(SUPPORTED_MOVES).toContain('standing-forward-bend');
  });

  it('accepts a deep bend with the hands low', () => {
    const frame = bend({ flexionDeg: DEEP_DEG });
    expect(isValid(frame, 'entry')).toBe(true);
    expect(isValid(frame, 'keep')).toBe(true);
  });

  it('rejects an upright body even though the hands hang below the hips', () => {
    expect(isValid(bend({ flexionDeg: 0 }), 'keep')).toBe(false);
  });

  it('rejects a bend below the keep flexion', () => {
    expect(isValid(bend({ flexionDeg: KEEP_DEG - 15 }), 'keep')).toBe(false);
  });

  it('accepts bent knees', () => {
    const frame = bend({ flexionDeg: DEEP_DEG, bentKnees: true });
    expect(isValid(frame, 'entry')).toBe(true);
    expect(isValid(frame, 'keep')).toBe(true);
  });

  it('accepts hands at shin height without reaching the floor', () => {
    expect(isValid(bend({ flexionDeg: DEEP_DEG, wristBelowHipSwu: 1.5 }), 'keep')).toBe(true);
  });

  it('rejects hands above the hips', () => {
    expect(isValid(bend({ flexionDeg: DEEP_DEG, wristBelowHipSwu: -0.5 }), 'keep')).toBe(false);
  });

  it('uses the looser keep flexion once holding, but not for entry', () => {
    const frame = bend({ flexionDeg: BETWEEN_DEG });
    expect(isValid(frame, 'entry')).toBe(false);
    expect(isValid(frame, 'keep')).toBe(true);
  });

  it('rejects the frame when a needed landmark is not visible', () => {
    const frame = bend({ flexionDeg: DEEP_DEG });
    expect(isValid(withVisibility(frame, LM.RIGHT_WRIST, 0), 'keep')).toBe(false);
    expect(isValid(withVisibility(frame, LM.LEFT_HIP, 0), 'keep')).toBe(false);
    expect(isValid(withVisibility(frame, LM.RIGHT_SHOULDER, 0), 'keep')).toBe(false);
  });
});
