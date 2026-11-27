import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { HoldTracker } from '../../src/detector/holdTracker';
import { measureFrame } from '../../src/detector/measure';
import { HOLD_EVALUATORS } from '../../src/detector/moves/holdMoves';
import type { ToleranceSet } from '../../src/detector/moves/holdMoves';
import { evaluateVrikshasana, isFootNearKnee } from '../../src/detector/moves/vrikshasana';
import type { PoseFrame, Side } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { IMAGE, SHOULDER_WIDTH, vrikshasanaFrame } from '../helpers/vrikshasanaFrames';
import type { Placement } from '../helpers/vrikshasanaFrames';

const CONFIG = DEFAULT_THRESHOLDS;
const V = CONFIG.vrikshasana;
const FRAME_MS = 100;

function evaluate(frame: PoseFrame, tolerance: ToleranceSet = 'entry', supported = false, locked?: Side) {
  return evaluateVrikshasana(measureFrame(frame, CONFIG), CONFIG, tolerance, supported, locked);
}

const nearKnee = (frame: PoseFrame): boolean => isFootNearKnee(measureFrame(frame, CONFIG), CONFIG, false);

const CALF: Placement = { kind: 'calf', t: 0.4 };
const THIGH: Placement = { kind: 'thigh', t: 0.5 };

describe('vrikshasana evaluator', () => {
  it('is registered as a hold move', () => {
    expect(HOLD_EVALUATORS.vrikshasana).toBe(evaluateVrikshasana);
    expect(SUPPORTED_MOVES).toContain('vrikshasana');
  });

  it('accepts a foot on the calf and reports the standing leg as the side', () => {
    expect(evaluate(vrikshasanaFrame('left', CALF))).toEqual({ valid: true, side: 'right' });
    expect(evaluate(vrikshasanaFrame('right', CALF))).toEqual({ valid: true, side: 'left' });
  });

  it('accepts a foot on the inner thigh', () => {
    expect(evaluate(vrikshasanaFrame('left', THIGH))).toEqual({ valid: true, side: 'right' });
  });

  it('rejects a foot on the knee and raises no hold-valid frame', () => {
    for (const lifted of ['left', 'right'] as const) {
      const frame = vrikshasanaFrame(lifted, { kind: 'knee' });
      expect(evaluate(frame, 'entry').valid).toBe(false);
      expect(evaluate(frame, 'keep').valid).toBe(false);
      expect(evaluate(frame, 'keep', true).valid).toBe(false);
      expect(nearKnee(frame)).toBe(true);
    }
  });

  it('does not flag the foot-near-knee condition for the calf, the thigh or standing', () => {
    expect(nearKnee(vrikshasanaFrame('left', CALF))).toBe(false);
    expect(nearKnee(vrikshasanaFrame('right', THIGH))).toBe(false);
    expect(nearKnee(buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE }))).toBe(false);
  });

  it('rejects feet together', () => {
    const together = buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE });
    expect(evaluate(together, 'entry').valid).toBe(false);
    expect(evaluate(together, 'keep', true).valid).toBe(false);
  });

  it('rejects a lifted knee outside its range', () => {
    // Foot on the calf but with the knee left straight is the standing pose, covered above.
    // A foot far from the standing leg is also rejected.
    expect(evaluate(vrikshasanaFrame('left', { kind: 'calf', t: 0.4, offsetSwu: 1 })).valid).toBe(false);
  });

  describe('kickstand', () => {
    const lift = V.kickstand.liftSwu.entry + 0.05;

    it('accepts the lifted heel above the standing heel', () => {
      expect(evaluate(vrikshasanaFrame('left', { kind: 'kickstand', heelLiftSwu: lift }))).toEqual({
        valid: true,
        side: 'right',
      });
    });

    it('rejects a lifted heel level with the standing heel', () => {
      expect(evaluate(vrikshasanaFrame('left', { kind: 'kickstand', heelLiftSwu: 0 })).valid).toBe(false);
    });

    it('rejects a lifted heel below the minimum lift', () => {
      const small = V.kickstand.liftSwu.entry / 2;
      expect(evaluate(vrikshasanaFrame('right', { kind: 'kickstand', heelLiftSwu: small })).valid).toBe(false);
    });
  });

  it('checks only the locked standing side', () => {
    const frame = vrikshasanaFrame('left', CALF); // standing right
    expect(evaluate(frame, 'keep', false, 'right').valid).toBe(true);
    expect(evaluate(frame, 'keep', false, 'left').valid).toBe(false);
  });

  it('uses the looser keep tolerance once holding, but not for entry', () => {
    const offset = (V.footTolSwu.entry + V.footTolSwu.keep) / 2;
    const frame = vrikshasanaFrame('left', { kind: 'calf', t: 0.4, offsetSwu: offset });
    expect(evaluate(frame, 'entry').valid).toBe(false);
    expect(evaluate(frame, 'keep').valid).toBe(true);
  });

  it('accepts a looser placement when a support aid is declared', () => {
    const offset = (V.footTolSwu.entry + V.supported.footTolSwu.entry) / 2;
    const frame = vrikshasanaFrame('left', { kind: 'calf', t: 0.4, offsetSwu: offset });
    expect(evaluate(frame, 'entry', false).valid).toBe(false);
    expect(evaluate(frame, 'entry', true)).toEqual({ valid: true, side: 'right' });
  });
});

describe('HoldTracker with vrikshasana', () => {
  const good = measureFrame(vrikshasanaFrame('left', CALF), CONFIG);
  const onKnee = measureFrame(vrikshasanaFrame('left', { kind: 'knee' }), CONFIG);
  const otherSideGood = measureFrame(vrikshasanaFrame('right', CALF), CONFIG);

  it('completes with the standing side in the event', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'vrikshasana', targetMs: 1000 });
    const events = Array.from({ length: 12 }, (_, i) => tracker.update(good, i * FRAME_MS)).flat();
    expect(events.at(-1)).toMatchObject({ type: 'hold-complete', moveId: 'vrikshasana', side: 'right' });
  });

  it('never completes from foot-on-knee frames', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'vrikshasana', targetMs: 1000 });
    const events = Array.from({ length: 40 }, (_, i) => tracker.update(onKnee, i * FRAME_MS)).flat();
    expect(events.some((e) => e.type === 'hold-complete')).toBe(false);
  });

  it('locks the first side and treats the other side as invalid', () => {
    const tracker = new HoldTracker(CONFIG);
    tracker.start({ moveId: 'vrikshasana', targetMs: 1000 });
    tracker.update(good, 0);
    tracker.update(otherSideGood, FRAME_MS);
    expect(tracker.tick(FRAME_MS + CONFIG.hold.graceMs + 1).map((e) => e.type)).toEqual(['hold-broken']);
  });
});
