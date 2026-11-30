import { describe, expect, it } from 'vitest';
import { BREATH_MS, GET_READY_MS, INPUT_GUARD_MS } from './constants';
import { ROUTINE } from './routine';
import { createInitialState, dispatch } from './sessionMachine';
import type { SessionInput, SessionState } from './types';

/** Drives the reducer with a fake clock that moves past the Input_Guard first. */
class Run {
  state: SessionState = createInitialState();
  now = 1000;
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
}

function atFraming(): Run {
  const run = new Run();
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
  run.send({ kind: 'chooseMode', mode: 'camera' });
  run.send({ kind: 'cameraReady' });
  expect(run.state.phase).toBe('framing');
  return run;
}

/** Camera mode, first Move, playing. */
function atCameraPlaying(): Run {
  const run = atFraming();
  run.send({ kind: 'bodyInView' });
  run.send({ kind: 'calibrationOk' });
  run.send({ kind: 'moveReady' });
  run.send({ kind: 'tick' }, GET_READY_MS);
  run.send({ kind: 'recalibrationOk' });
  expect(run.state.activeMove?.subState).toBe('playing');
  return run;
}

describe('camera-stopped notice (R4.12, R4.13, D63)', () => {
  it('is false on a fresh session', () => {
    expect(createInitialState().cameraStoppedNotice).toBe(false);
  });

  it('is set by a camera loss on every Move step', () => {
    const steps: ReadonlyArray<(run: Run) => void> = [
      () => undefined, // intro
      (run) => run.send({ kind: 'moveReady' }), // getReady
      (run) => {
        run.send({ kind: 'moveReady' });
        run.send({ kind: 'tick' }, GET_READY_MS); // recalibrating
      },
      (run) => {
        run.send({ kind: 'moveReady' });
        run.send({ kind: 'tick' }, GET_READY_MS);
        run.send({ kind: 'recalibrationOk' });
        run.send({ kind: 'hintShown', guidance: 'too-close' }); // hinted
      },
    ];
    for (const setup of steps) {
      const run = atFraming();
      run.send({ kind: 'bodyInView' });
      run.send({ kind: 'calibrationOk' });
      setup(run);
      expect(run.state.cameraStoppedNotice).toBe(false);
      run.send({ kind: 'cameraLost' });
      expect(run.state.mode).toBe('keyboard');
      expect(run.state.cameraStoppedNotice).toBe(true);
    }
  });

  it('is not set when the session is already on the keyboard', () => {
    const run = new Run();
    run.send({ kind: 'startSession' });
    run.send({ kind: 'acknowledgeNotice' });
    run.send({ kind: 'chooseMode', mode: 'keyboard' });
    run.send({ kind: 'cameraLost' });
    expect(run.state.cameraStoppedNotice).toBe(false);
  });

  it('stays through the rest of the Move and is cleared when the next intro starts', () => {
    const run = atCameraPlaying();
    run.send({ kind: 'cameraLost' });
    run.send({ kind: 'repProgress', totalCount: 1 });
    expect(run.state.cameraStoppedNotice).toBe(true);
    run.send({ kind: 'skip' });
    expect(run.state.activeMove?.moveId).toBe(ROUTINE[1]?.moveId);
    expect(run.state.activeMove?.subState).toBe('intro');
    expect(run.state.cameraStoppedNotice).toBe(false);
  });

  it('is cleared at Breath, at dawn and on Continue', () => {
    const run = atCameraPlaying();
    run.send({ kind: 'cameraLost' });
    for (let i = 0; i < ROUTINE.length; i += 1) {
      // The notice survives until the next Move starts, then is cleared.
      run.send({ kind: 'skip' });
    }
    expect(run.state.phase).toBe('breath');
    expect(run.state.cameraStoppedNotice).toBe(false);

    // Same checks with the notice forced on, to prove each clear point.
    run.state = { ...run.state, cameraStoppedNotice: true };
    run.send({ kind: 'tick' }, BREATH_MS);
    expect(run.state.phase).toBe('dawn');
    expect(run.state.cameraStoppedNotice).toBe(false);

    run.state = { ...run.state, cameraStoppedNotice: true };
    run.send({ kind: 'continueToTitle' });
    expect(run.state.phase).toBe('title');
    expect(run.state.cameraStoppedNotice).toBe(false);
  });

  it('is cleared when Breath starts straight from the last Move', () => {
    const run = atCameraPlaying();
    run.send({ kind: 'cameraLost' });
    run.state = { ...run.state, routineIndex: ROUTINE.length - 1 };
    run.send({ kind: 'skip' });
    expect(run.state.phase).toBe('breath');
    expect(run.state.cameraStoppedNotice).toBe(false);
  });
});

describe('setup hints (R5.6, R5.7, D64)', () => {
  it('starts empty and collects kinds in arrival order during framing', () => {
    const run = atFraming();
    expect(run.state.setupHints).toEqual([]);
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    run.send({ kind: 'hintShown', guidance: 'body-not-in-view' });
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    expect(run.state.setupHints).toEqual(['too-close', 'body-not-in-view']);
  });

  it('removes a kind on hintCleared and ignores a cleared kind that was not active', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    run.send({ kind: 'hintShown', guidance: 'low-visibility' });
    run.send({ kind: 'hintCleared', guidance: 'too-close' });
    expect(run.state.setupHints).toEqual(['low-visibility']);
    const before = run.state;
    expect(run.send({ kind: 'hintCleared', guidance: 'foot-near-knee' })).toBe(before);
  });

  it('keeps hints across framing to calibrating and updates them while calibrating', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'low-visibility' });
    run.send({ kind: 'hintCleared', guidance: 'low-visibility' });
    run.send({ kind: 'hintShown', guidance: 'keep-feet-grounded' }); // non-gating
    run.send({ kind: 'bodyInView' });
    expect(run.state.phase).toBe('calibrating');
    expect(run.state.setupHints).toEqual(['keep-feet-grounded']);
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    expect(run.state.setupHints).toEqual(['keep-feet-grounded', 'too-close']);
    run.send({ kind: 'hintCleared', guidance: 'keep-feet-grounded' });
    expect(run.state.setupHints).toEqual(['too-close']);
  });

  it('does not touch an active Move or any timer', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    expect(run.state.activeMove).toBeUndefined();
    expect(run.state.calibrationRetryAtMs).toBeUndefined();
  });

  it('ignores bodyInView while a gating guidance is active, and accepts it after it clears', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'body-not-in-view' });
    const gated = run.state;
    expect(run.send({ kind: 'bodyInView' })).toBe(gated);
    expect(run.state.phase).toBe('framing');
    run.send({ kind: 'hintCleared', guidance: 'body-not-in-view' });
    run.send({ kind: 'bodyInView' });
    expect(run.state.phase).toBe('calibrating');
  });

  it('lets bodyInView pass while only a non-gating guidance is active', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'foot-near-knee' });
    run.send({ kind: 'bodyInView' });
    expect(run.state.phase).toBe('calibrating');
  });

  it('empties the hints on leaving framing and calibrating, for every exit', () => {
    const exits: ReadonlyArray<SessionInput> = [
      { kind: 'chooseMode', mode: 'keyboard' },
      { kind: 'cameraFailed', reason: 'camera-lost' },
      { kind: 'cameraLost' },
    ];
    for (const exit of exits) {
      for (const calibrating of [false, true]) {
        const run = atFraming();
        if (calibrating) run.send({ kind: 'bodyInView' });
        run.send({ kind: 'hintShown', guidance: 'keep-feet-grounded' });
        expect(run.state.setupHints).toEqual(['keep-feet-grounded']);
        run.send(exit);
        expect(run.state.phase === 'framing' || run.state.phase === 'calibrating').toBe(false);
        expect(run.state.setupHints).toEqual([]);
      }
    }
    const ok = atFraming();
    ok.send({ kind: 'bodyInView' });
    ok.send({ kind: 'hintShown', guidance: 'keep-feet-grounded' });
    ok.send({ kind: 'calibrationOk' });
    expect(ok.state.phase).toBe('kalari');
    expect(ok.state.setupHints).toEqual([]);
  });

  it('does not collect hints outside framing and calibrating', () => {
    const run = new Run();
    run.send({ kind: 'startSession' });
    expect(run.send({ kind: 'hintShown', guidance: 'too-close' }).setupHints).toEqual([]);
    const play = atCameraPlaying();
    play.send({ kind: 'hintShown', guidance: 'too-close' });
    expect(play.state.setupHints).toEqual([]);
    expect(play.state.activeMove?.activeHints).toEqual(['too-close']);
  });
});
