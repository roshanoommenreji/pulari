import { describe, expect, it } from 'vitest';
import {
  BREATH_MS,
  CALIBRATION_RETRY_MS,
  INPUT_GUARD_MS,
} from './constants';
import { ROUTINE, TOTAL_WEIGHT } from './routine';
import { sunProgress } from './progress';
import { createInitialState, dispatch } from './sessionMachine';
import type { SessionInput, SessionPhase, SessionState } from './types';

/** Drives the reducer with a clock that moves past the Input_Guard before each input. */
class Run {
  state: SessionState = createInitialState();
  now = 1000;
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
  toModeChoice(): void {
    this.send({ kind: 'startSession' });
    this.send({ kind: 'acknowledgeNotice' });
  }
  toCalibrating(): void {
    this.toModeChoice();
    this.send({ kind: 'chooseMode', mode: 'camera' });
    this.send({ kind: 'cameraReady' });
    this.send({ kind: 'bodyInView' });
  }
}

describe('session flow', () => {
  it('goes title, notice, mode choice, then the first Kalari Move in keyboard mode', () => {
    const run = new Run();
    const phases: SessionPhase[] = [run.state.phase];
    for (const input of [
      { kind: 'startSession' },
      { kind: 'acknowledgeNotice' },
      { kind: 'chooseMode', mode: 'keyboard' },
    ] as const) {
      phases.push(run.send(input).phase);
    }
    expect(phases).toEqual(['title', 'notice', 'modeChoice', 'kalari']);
    expect(run.state.mode).toBe('keyboard');
    expect(run.state.activeMove?.moveId).toBe('gaja-vadivu');
    expect(run.state.activeMove?.subState).toBe('intro');
  });

  it('goes through camera setup, framing and calibrating in camera mode', () => {
    const run = new Run();
    run.toModeChoice();
    const phases = [
      run.send({ kind: 'chooseMode', mode: 'camera' }).phase,
      run.send({ kind: 'cameraReady' }).phase,
      run.send({ kind: 'bodyInView' }).phase,
      run.send({ kind: 'calibrationOk' }).phase,
    ];
    expect(phases).toEqual(['cameraSetup', 'framing', 'calibrating', 'kalari']);
    expect(run.state.mode).toBe('camera');
    expect(run.state.failCount).toBe(0);
  });

  it('runs Kalari, Yoga, Breath and dawn in order, for both modes', () => {
    for (const mode of ['keyboard', 'camera'] as const) {
      const run = new Run();
      if (mode === 'keyboard') {
        run.toModeChoice();
        run.send({ kind: 'chooseMode', mode });
      } else {
        run.toCalibrating();
        run.send({ kind: 'calibrationOk' });
      }
      const seen: SessionPhase[] = [run.state.phase];
      for (let i = 0; i < ROUTINE.length; i += 1) {
        run.send({ kind: 'skip' });
        if (seen[seen.length - 1] !== run.state.phase) seen.push(run.state.phase);
      }
      expect(seen).toEqual(['kalari', 'yoga', 'breath']);
      run.send({ kind: 'tick' }, BREATH_MS);
      expect(run.state.phase).toBe('dawn');
      expect(sunProgress(run.state)).toBe(1);
      expect(run.state.completedOrSkippedWeight).toBe(TOTAL_WEIGHT);
      expect(run.state.ghostPresence).toEqual([0, 0, 0]);
    }
  });

  it('ends Breath on Skip as well', () => {
    const run = new Run();
    run.toModeChoice();
    run.send({ kind: 'chooseMode', mode: 'keyboard' });
    for (let i = 0; i < ROUTINE.length; i += 1) run.send({ kind: 'skip' });
    expect(run.state.phase).toBe('breath');
    expect(run.state.breathDeadlineMs).toBe(run.now + BREATH_MS);
    run.send({ kind: 'skip' });
    expect(run.state.phase).toBe('dawn');
  });

  it('shows the notice before the mode choice and never skips it', () => {
    const run = new Run();
    expect(run.send({ kind: 'chooseMode', mode: 'keyboard' }).phase).toBe('title');
    expect(run.send({ kind: 'acknowledgeNotice' }).phase).toBe('title');
    run.send({ kind: 'startSession' });
    expect(run.send({ kind: 'chooseMode', mode: 'camera' }).phase).toBe('notice');
  });

  it('Continue returns to the title and resets the session but keeps the streak', () => {
    const streak = { version: 1, lastCompletedDate: '2026-01-02', currentStreak: 3 } as const;
    const run = new Run();
    run.state = createInitialState(streak);
    run.toModeChoice();
    run.send({ kind: 'chooseMode', mode: 'keyboard' });
    for (let i = 0; i < ROUTINE.length; i += 1) run.send({ kind: 'skip' });
    run.send({ kind: 'skip' });
    expect(run.state.phase).toBe('dawn');
    run.send({ kind: 'continueToTitle' });
    expect(run.state).toEqual({ ...createInitialState(streak), guardUntilMs: run.now + INPUT_GUARD_MS });
    // A new session passes the notice again (D55).
    expect(run.send({ kind: 'startSession' }).phase).toBe('notice');
  });

  it('ignores inputs that do not fit the state (D1)', () => {
    const run = new Run();
    const before = run.state;
    for (const input of [
      { kind: 'cameraReady' },
      { kind: 'bodyInView' },
      { kind: 'calibrationOk' },
      { kind: 'calibrationFailed' },
      { kind: 'skip' },
      { kind: 'continueToTitle' },
      { kind: 'moveReady' },
      { kind: 'holdDone' },
    ] as const) {
      expect(run.send(input)).toBe(before);
    }
    run.toModeChoice();
    const atChoice = run.state;
    expect(run.send({ kind: 'startSession' })).toBe(atChoice);
    expect(run.send({ kind: 'calibrationOk' })).toBe(atChoice);
  });
});

describe('Input_Guard', () => {
  it('ignores a doubled press for 400 ms and accepts it afterwards', () => {
    const state0 = createInitialState();
    const s1 = dispatch(state0, { kind: 'startSession' }, 5000);
    expect(s1.phase).toBe('notice');
    expect(dispatch(s1, { kind: 'acknowledgeNotice' }, 5000)).toBe(s1);
    expect(dispatch(s1, { kind: 'acknowledgeNotice' }, 5000 + INPUT_GUARD_MS - 1)).toBe(s1);
    expect(dispatch(s1, { kind: 'acknowledgeNotice' }, 5000 + INPUT_GUARD_MS).phase).toBe('modeChoice');
  });

  it('guards skip after a Move change so one press cannot skip two Moves', () => {
    let s = dispatch(createInitialState(), { kind: 'startSession' }, 0);
    s = dispatch(s, { kind: 'acknowledgeNotice' }, 1000);
    s = dispatch(s, { kind: 'chooseMode', mode: 'keyboard' }, 2000);
    const first = dispatch(s, { kind: 'skip' }, 3000);
    expect(first.routineIndex).toBe(1);
    expect(dispatch(first, { kind: 'skip' }, 3100)).toBe(first);
    expect(dispatch(first, { kind: 'skip' }, 3400).routineIndex).toBe(2);
  });

  it('does not guard unguarded inputs', () => {
    const s = dispatch(createInitialState(), { kind: 'startSession' }, 0);
    const s2 = dispatch(s, { kind: 'acknowledgeNotice' }, 1000);
    // chooseMode is not on the guard list.
    expect(dispatch(s2, { kind: 'chooseMode', mode: 'camera' }, 1001).phase).toBe('cameraSetup');
  });
});

describe('camera steps and failures', () => {
  it('returns to the mode choice with the reason when the camera fails or is lost', () => {
    for (const input of [
      { kind: 'cameraFailed', reason: 'camera-denied' },
      { kind: 'cameraFailed', reason: 'model-load-failed' },
      { kind: 'cameraFailed', reason: 'camera-lost' },
      { kind: 'cameraLost' },
    ] as const) {
      for (const step of ['setup', 'framing', 'calibrating'] as const) {
        const run = new Run();
        run.toModeChoice();
        run.send({ kind: 'chooseMode', mode: 'camera' });
        if (step !== 'setup') run.send({ kind: 'cameraReady' });
        if (step === 'calibrating') run.send({ kind: 'bodyInView' });
        run.send(input);
        expect(run.state.phase).toBe('modeChoice');
        expect(run.state.mode).toBeUndefined();
        expect(run.state.offerKeyboardReason).toBe(
          input.kind === 'cameraLost' ? 'camera-lost' : input.reason,
        );
      }
    }
  });

  it('keeps the camera line for lost, apart from a failed start', () => {
    const run = new Run();
    run.toModeChoice();
    run.send({ kind: 'chooseMode', mode: 'camera' });
    run.send({ kind: 'cameraFailed', reason: 'model-load-failed' });
    expect(run.state.offerKeyboardReason).toBe('model-load-failed');
    // Choosing the camera again clears the offer.
    run.send({ kind: 'chooseMode', mode: 'camera' });
    expect(run.state.phase).toBe('cameraSetup');
    expect(run.state.offerKeyboardReason).toBeUndefined();
  });

  it('offers "Play with keyboard" on camera setup, framing and calibrating', () => {
    for (const steps of [0, 1, 2]) {
      const run = new Run();
      run.toModeChoice();
      run.send({ kind: 'chooseMode', mode: 'camera' });
      if (steps >= 1) run.send({ kind: 'cameraReady' });
      if (steps >= 2) run.send({ kind: 'bodyInView' });
      run.send({ kind: 'chooseMode', mode: 'keyboard' });
      expect(run.state.phase).toBe('kalari');
      expect(run.state.mode).toBe('keyboard');
    }
  });

  it('retries a failed calibration after 3000 ms and offers the keyboard on the third failure', () => {
    const run = new Run();
    run.toCalibrating();
    run.send({ kind: 'calibrationFailed' });
    expect(run.state.failCount).toBe(1);
    expect(run.state.phase).toBe('calibrating');
    expect(run.state.calibrationRetryAtMs).toBe(run.now + CALIBRATION_RETRY_MS);

    // Not before the deadline, then automatically.
    run.send({ kind: 'tick' }, CALIBRATION_RETRY_MS - 1);
    expect(run.state.calibrationRetryAtMs).toBeDefined();
    run.send({ kind: 'tick' }, 1);
    expect(run.state.calibrationRetryAtMs).toBeUndefined();
    expect(run.state.phase).toBe('calibrating');

    run.send({ kind: 'calibrationFailed' });
    expect(run.state.failCount).toBe(2);
    run.send({ kind: 'tick' }, CALIBRATION_RETRY_MS);
    run.send({ kind: 'calibrationFailed' });
    expect(run.state.phase).toBe('modeChoice');
    expect(run.state.offerKeyboardReason).toBe('calibration-failed');
  });

  it('ignores a calibration result while the retry delay runs', () => {
    const run = new Run();
    run.toCalibrating();
    run.send({ kind: 'calibrationFailed' });
    const waiting = run.state;
    expect(run.send({ kind: 'calibrationOk' })).toBe(waiting);
    expect(run.send({ kind: 'calibrationFailed' })).toBe(waiting);
  });

  it('starts no timer while the keyboard offer is shown', () => {
    const run = new Run();
    run.toCalibrating();
    for (let i = 0; i < 3; i += 1) {
      run.send({ kind: 'calibrationFailed' });
      if (i < 2) run.send({ kind: 'tick' }, CALIBRATION_RETRY_MS);
    }
    const offer = run.state;
    expect(offer.phase).toBe('modeChoice');
    expect(offer.calibrationRetryAtMs).toBeUndefined();
    expect(offer.breathDeadlineMs).toBeUndefined();
    expect(run.send({ kind: 'tick' }, 10 * 60 * 1000)).toBe(offer);
  });

  it('resets the failure count on return to the mode choice and on success', () => {
    const run = new Run();
    run.toCalibrating();
    run.send({ kind: 'calibrationFailed' });
    run.send({ kind: 'tick' }, CALIBRATION_RETRY_MS);
    run.send({ kind: 'cameraLost' });
    expect(run.state.phase).toBe('modeChoice');
    expect(run.state.failCount).toBe(0);

    run.send({ kind: 'chooseMode', mode: 'camera' });
    run.send({ kind: 'cameraReady' });
    run.send({ kind: 'bodyInView' });
    run.send({ kind: 'calibrationFailed' });
    run.send({ kind: 'tick' }, CALIBRATION_RETRY_MS);
    run.send({ kind: 'calibrationOk' });
    expect(run.state.failCount).toBe(0);
    expect(run.state.phase).toBe('kalari');
  });

  it('takes a retry deadline from the input time, not from an older deadline (D14)', () => {
    const run = new Run();
    run.toCalibrating();
    run.send({ kind: 'calibrationFailed' }, 5000);
    expect(run.state.calibrationRetryAtMs).toBe(run.now + CALIBRATION_RETRY_MS);
    // One tick far in the future takes one transition and nothing more.
    run.send({ kind: 'tick' }, 60000);
    expect(run.state.phase).toBe('calibrating');
    expect(run.state.calibrationRetryAtMs).toBeUndefined();
  });
});

describe('shiftTime', () => {
  it('moves every pending deadline later by the hidden time', () => {
    const run = new Run();
    run.toCalibrating();
    run.send({ kind: 'calibrationFailed' });
    const retry = run.state.calibrationRetryAtMs ?? 0;
    run.send({ kind: 'shiftTime', byMs: 7000 }, 0);
    expect(run.state.calibrationRetryAtMs).toBe(retry + 7000);

    const kb = new Run();
    kb.toModeChoice();
    kb.send({ kind: 'chooseMode', mode: 'keyboard' });
    const intro = kb.state.activeMove?.introDeadlineMs ?? 0;
    kb.send({ kind: 'shiftTime', byMs: 5000 }, 0);
    expect(kb.state.activeMove?.introDeadlineMs).toBe(intro + 5000);

    for (let i = 0; i < ROUTINE.length; i += 1) kb.send({ kind: 'skip' });
    const breath = kb.state.breathDeadlineMs ?? 0;
    kb.send({ kind: 'shiftTime', byMs: 9000 }, 0);
    expect(kb.state.breathDeadlineMs).toBe(breath + 9000);
    kb.send({ kind: 'tick' }, BREATH_MS);
    expect(kb.state.phase).toBe('breath');
  });

  it('ignores a zero, negative or non-finite shift', () => {
    const run = new Run();
    run.toCalibrating();
    run.send({ kind: 'calibrationFailed' });
    const s = run.state;
    for (const byMs of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(dispatch(s, { kind: 'shiftTime', byMs }, run.now)).toBe(s);
    }
  });
});
