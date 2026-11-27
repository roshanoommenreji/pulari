import { describe, expect, it } from 'vitest';
import { MoveDetector } from '../../src/detector/detector';
import { LM } from '../../src/detector/landmarks';
import type { CalibrationProfile, DetectorEvent, PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';
import { IMAGE, SHOULDER_WIDTH, vrikshasanaFrame } from '../helpers/vrikshasanaFrames';
import type { Placement } from '../helpers/vrikshasanaFrames';

const STEP_MS = 100;
const FRAMES = 30;

function profile(): CalibrationProfile {
  const f = buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE });
  return {
    torsoCentre: { x: 0.5, y: 0.45 },
    shoulderMidpoint: { x: 0.5, y: f.image[LM.LEFT_SHOULDER]!.y },
    shoulderWidth: SHOULDER_WIDTH,
    hipHeight: f.image[LM.LEFT_HIP]!.y,
    neutralAngles: { kneeLeft: 180, kneeRight: 180 },
  };
}

function ready(moveId: 'vrikshasana' | 'pranamasana'): MoveDetector {
  const det = new MoveDetector();
  expect(det.setCalibrationProfile(profile())).toEqual({ ok: true });
  det.startHold({ moveId, targetMs: 1000 });
  return det;
}

function feed(det: MoveDetector, from: number, count: number, make: (t: number) => PoseFrame): DetectorEvent[] {
  const out: DetectorEvent[] = [];
  for (let i = 0; i < count; i++) {
    const t = from + i * STEP_MS;
    out.push(...det.processFrame(make(t)));
  }
  return out;
}

const place = (placement: Placement) => (t: number) => vrikshasanaFrame('left', placement, t);
const kinds = (events: DetectorEvent[], type: 'guidance' | 'guidance-cleared') =>
  events.filter((e) => e.type === type).map((e) => (e as { kind: string }).kind);

describe('foot-near-knee guidance', () => {
  it('is emitted once for a foot on the knee and never completes the hold', () => {
    const det = ready('vrikshasana');
    const events = feed(det, 0, FRAMES, place({ kind: 'knee' }));
    expect(kinds(events, 'guidance')).toEqual(['foot-near-knee']);
    expect(events.some((e) => e.type === 'hold-complete')).toBe(false);
  });

  it('repeats after the repeat interval while the foot stays on the knee', () => {
    const det = ready('vrikshasana');
    const events = feed(det, 0, 70, place({ kind: 'knee' })); // 7 s > guidanceRepeatMs
    expect(kinds(events, 'guidance')).toEqual(['foot-near-knee', 'foot-near-knee']);
  });

  it('is cleared when the foot moves to the calf, and the hold then completes', () => {
    const det = ready('vrikshasana');
    const onKnee = feed(det, 0, 10, place({ kind: 'knee' }));
    const onCalf = feed(det, 1000, FRAMES, place({ kind: 'calf', t: 0.4 }));
    expect(kinds(onKnee, 'guidance')).toEqual(['foot-near-knee']);
    expect(kinds(onCalf, 'guidance-cleared')).toEqual(['foot-near-knee']);
    expect(onCalf.some((e) => e.type === 'hold-complete' && e.moveId === 'vrikshasana')).toBe(true);
  });

  it('is not raised for a foot on the calf or the thigh', () => {
    const calf = feed(ready('vrikshasana'), 0, FRAMES, place({ kind: 'calf', t: 0.4 }));
    const thigh = feed(ready('vrikshasana'), 0, FRAMES, place({ kind: 'thigh', t: 0.5 }));
    expect(kinds([...calf, ...thigh], 'guidance')).toEqual([]);
  });

  it('is not raised for other moves with the same frames', () => {
    const events = feed(ready('pranamasana'), 0, FRAMES, place({ kind: 'knee' }));
    expect(kinds(events, 'guidance')).toEqual([]);
  });
});
