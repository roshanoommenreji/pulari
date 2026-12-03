import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS, LM, MoveDetector } from '../detector';
import type { CalibrationProfile, DetectorEvent, PoseFrame } from '../detector';
import { state } from './cues.testSupport';
import { DEFAULT_BODY_POSE_SPEC, buildBodyPose } from '../../tests/generators/bodyPose';
import { formMeter } from './formMeter';
import { EMPTY_SPEECH_MEMORY, lungeHintVisible, speechFor } from './speechFor';
import type { SpeechMemory } from './speechFor';

const BASE = buildBodyPose();
const HIP_HEIGHT = (BASE.image[LM.LEFT_HIP]!.y + BASE.image[LM.RIGHT_HIP]!.y) / 2;
const PROFILE: CalibrationProfile = {
  torsoCentre: { ...DEFAULT_BODY_POSE_SPEC.centre },
  shoulderMidpoint: { x: 0.5, y: 0.3 },
  shoulderWidth: DEFAULT_BODY_POSE_SPEC.shoulderWidth,
  hipHeight: HIP_HEIGHT,
  neutralAngles: { kneeLeft: 175, kneeRight: 175, hipFlexionLeft: 0, hipFlexionRight: 0 },
};

/** Stands, then holds both knees bent (the lunge is blocked), then stands. 20 ms frames. */
function blockedCycle(): PoseFrame[] {
  const out: PoseFrame[] = [];
  let t = 0;
  const add = (n: number, knee: number): void => {
    for (let i = 0; i < n; i++) out.push(buildBodyPose({ kneeLeftDeg: knee, kneeRightDeg: knee, timestampMs: (t += 20) }));
  };
  add(60, 180);
  add(600, 100);
  add(60, 180);
  return out;
}

function run(withHint: boolean): { events: DetectorEvent[]; spoken: number } {
  const detector = new MoveDetector();
  detector.setCalibrationProfile(PROFILE);
  detector.setActiveMove('ashva-vadivu');
  const s = state();
  const events: DetectorEvent[] = [];
  let memory: SpeechMemory = EMPTY_SPEECH_MEMORY;
  let wasBlocked = false;
  let spoken = 0;
  for (const frame of blockedCycle()) {
    events.push(...detector.processFrame(frame));
    if (!withHint) continue;
    const view = formMeter('ashva-vadivu', 'standing', frame, DEFAULT_THRESHOLDS, PROFILE, undefined, 'left');
    const blocked = view.kind === 'rep' && view.lungeBlocked;
    const r = speechFor(s, s, frame.timestampMs, memory, { prevBlocked: wasBlocked, blocked });
    memory = r.memory;
    spoken += r.utterances.length;
    void lungeHintVisible(memory, frame.timestampMs);
    wasBlocked = blocked;
  }
  return { events, spoken };
}

describe('the Lunge_Hint and the detector', () => {
  it('detector events are identical with and without the hint, and the hint did fire', () => {
    const without = run(false);
    const withHint = run(true);
    expect(withHint.events).toEqual(without.events);
    expect(withHint.spoken).toBe(1);
  });
});
