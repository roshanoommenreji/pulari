// Task 3.4 (player-feedback Requirements 4.11, 4.12): the dev log of the Form_Meter.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_THRESHOLDS, LM } from '../detector';
import type { CalibrationProfile, PoseFrame } from '../detector';
import { DEFAULT_BODY_POSE_SPEC, buildBodyPose } from '../../tests/generators/bodyPose';
import type { MsClock } from './clock';
import { formMeter } from './formMeter';
import { createFormMeterLog, formatFormMeterLine } from './formMeterLog';
import type { FormMeterLogInput } from './formMeterLog';
import { loadFormMeterLog } from './sessionController';
import type { SessionController } from './sessionController';

/** A profile with the default body's hip height, so the no-jump test can read the frame. */
const BASE = buildBodyPose();
const PROFILE: CalibrationProfile = {
  torsoCentre: { ...DEFAULT_BODY_POSE_SPEC.centre },
  shoulderMidpoint: { x: 0.5, y: 0.3 },
  shoulderWidth: DEFAULT_BODY_POSE_SPEC.shoulderWidth,
  hipHeight: (BASE.image[LM.LEFT_HIP]!.y + BASE.image[LM.RIGHT_HIP]!.y) / 2,
  neutralAngles: { kneeLeft: 175, kneeRight: 175, hipFlexionLeft: 0, hipFlexionRight: 0 },
};

function lungeInput(left: number, right: number, side: 'left' | 'right' = 'right'): FormMeterLogInput {
  const frame: PoseFrame = buildBodyPose({ kneeLeftDeg: left, kneeRightDeg: right });
  const view = formMeter('ashva-vadivu', 'standing', frame, DEFAULT_THRESHOLDS, PROFILE, undefined, side);
  return { moveId: 'ashva-vadivu', side, frame, thresholds: DEFAULT_THRESHOLDS, profile: PROFILE, view };
}

function fakeClock(start = 0): MsClock & { advance(ms: number): void } {
  let now = start;
  return {
    nowMs: () => now,
    advance(ms) {
      now += ms;
    },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('formatFormMeterLine', () => {
  it('names the move, side, meter, enter value, thresholds and both knees', () => {
    const line = formatFormMeterLine(lungeInput(170, 100), 12_300);
    expect(line).toMatch(
      /^\[formMeterLog\] t=12\.3s move=ashva-vadivu side=right meter=1\.00 enter=\d+\.\d thr=130\.0 rawThr=130\.0 kneeL=\d+\.\d kneeR=\d+\.\d reason=counted$/,
    );
  });

  it('says "not deep enough" when the own knee is above the threshold', () => {
    expect(formatFormMeterLine(lungeInput(170, 165), 0)).toContain('reason=not deep enough');
  });

  it('says "other knee bent" when the own knee is past the threshold and the other is bent too', () => {
    expect(formatFormMeterLine(lungeInput(100, 100), 0)).toContain('reason=other knee bent');
  });
});

describe('createFormMeterLog', () => {
  it('prints once per second of the injected clock', () => {
    const clock = fakeClock(5000);
    const lines: string[] = [];
    const log = createFormMeterLog(clock, (l) => lines.push(l));
    const input = lungeInput(170, 100);
    log(input);
    for (let i = 0; i < 9; i++) {
      clock.advance(100);
      log(input);
    }
    expect(lines).toHaveLength(1);
    clock.advance(100);
    log(input);
    expect(lines).toHaveLength(2);
    clock.advance(2500);
    log(input);
    expect(lines).toHaveLength(3);
  });
});

describe('loadFormMeterLog', () => {
  const controller = (): { setMeterLogger: ReturnType<typeof vi.fn> } => ({ setMeterLogger: vi.fn() });

  it('installs the logger in a development build, and it logs to the console once per second', async () => {
    vi.stubEnv('DEV', true);
    const fake = controller();
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const clock = fakeClock();
    await loadFormMeterLog(fake as unknown as SessionController, clock);
    expect(fake.setMeterLogger).toHaveBeenCalledTimes(1);
    const logger = fake.setMeterLogger.mock.calls[0]![0] as (i: FormMeterLogInput) => void;
    const input = lungeInput(170, 100);
    logger(input);
    clock.advance(500);
    logger(input);
    clock.advance(500);
    logger(input);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('installs nothing when the DEV flag is false', async () => {
    vi.stubEnv('DEV', false);
    const fake = controller();
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await loadFormMeterLog(fake as unknown as SessionController, fakeClock());
    expect(fake.setMeterLogger).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
