import { describe, expect, it } from 'vitest';
import {
  AUTO_SKIP_MS,
  GET_READY_MS,
  INPUT_GUARD_MS,
  INTRO_AUTO_MS,
  NO_PROGRESS_MS,
} from './constants';
import { ROUTINE } from './routine';
import { createInitialState, dispatch } from './sessionMachine';
import type { MoveSubState, SessionInput, SessionMode, SessionState } from './types';

/** Drives the reducer with a fake clock. Each send moves the clock first. */
class Run {
  state: SessionState = createInitialState();
  now = 1000;
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
  get sub(): MoveSubState | undefined {
    return this.state.activeMove?.subState;
  }
  get move(): NonNullable<SessionState['activeMove']> {
    if (this.state.activeMove === undefined) throw new Error('no active move');
    return this.state.activeMove;
  }
}

/** A session at the first Move's intro card. */
function atIntro(mode: SessionMode): Run {
  const run = new Run();
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
  if (mode === 'keyboard') {
    run.send({ kind: 'chooseMode', mode });
  } else {
    run.send({ kind: 'chooseMode', mode });
    run.send({ kind: 'cameraReady' });
    run.send({ kind: 'bodyInView' });
    run.send({ kind: 'calibrationOk' });
  }
  return run;
}

/** A session at the first Move, playing. */
function atPlaying(mode: SessionMode): Run {
  const run = atIntro(mode);
  run.send({ kind: 'moveReady' });
  if (mode === 'camera') {
    run.send({ kind: 'tick' }, GET_READY_MS);
    run.send({ kind: 'recalibrationOk' });
  }
  expect(run.sub).toBe('playing');
  return run;
}

describe('intro timer (R10.1 to R10.5, R10.14)', () => {
  it('sets the deadline 8000 ms after the card appears', () => {
    const run = atIntro('keyboard');
    expect(run.move.introDeadlineMs).toBe(run.now + INTRO_AUTO_MS);
  });

  it('moves to get-ready at 8000 ms in camera mode and to playing in keyboard mode', () => {
    const cam = atIntro('camera');
    cam.send({ kind: 'tick' }, INTRO_AUTO_MS - 1);
    expect(cam.sub).toBe('intro');
    cam.send({ kind: 'tick' }, 1);
    expect(cam.sub).toBe('getReady');
    expect(cam.move.getReadyDeadlineMs).toBe(cam.now + GET_READY_MS);

    const kb = atIntro('keyboard');
    kb.send({ kind: 'tick' }, INTRO_AUTO_MS - 1);
    expect(kb.sub).toBe('intro');
    kb.send({ kind: 'tick' }, 1);
    expect(kb.sub).toBe('playing');
    expect(kb.move.noProgressDeadlineMs).toBe(kb.now + NO_PROGRESS_MS);
  });

  it('I am ready leaves the card at once and the old deadline no longer fires', () => {
    const kb = atIntro('keyboard');
    kb.send({ kind: 'moveReady' });
    expect(kb.sub).toBe('playing');
    expect(kb.move.introDeadlineMs).toBeUndefined();
    const playing = kb.state;
    // Past the old 8 s deadline, only the new 45 s timer matters.
    kb.send({ kind: 'tick' }, INTRO_AUTO_MS);
    expect(kb.state).toBe(playing);

    const cam = atIntro('camera');
    cam.send({ kind: 'moveReady' });
    expect(cam.sub).toBe('getReady');
    expect(cam.move.introDeadlineMs).toBeUndefined();
  });

  it('is not paused by a gating guidance', () => {
    const run = atIntro('camera');
    run.send({ kind: 'hintShown', guidance: 'body-not-in-view' }, 100);
    expect(run.sub).toBe('intro');
    expect(run.move.gatedSinceMs).toBeUndefined();
    run.send({ kind: 'tick' }, INTRO_AUTO_MS);
    expect(run.sub).toBe('getReady');
  });

  it('ignores moveReady outside the intro', () => {
    const run = atPlaying('keyboard');
    const before = run.state;
    expect(run.send({ kind: 'moveReady' })).toBe(before);
  });
});

describe('get-ready and per-move recalibration (R10.6, R11.2, R11.3, R11.4)', () => {
  it('moves to recalibrating after 2500 ms', () => {
    const run = atIntro('camera');
    run.send({ kind: 'moveReady' });
    run.send({ kind: 'tick' }, GET_READY_MS - 1);
    expect(run.sub).toBe('getReady');
    run.send({ kind: 'tick' }, 1);
    expect(run.sub).toBe('recalibrating');
    expect(run.move.getReadyDeadlineMs).toBeUndefined();
  });

  it('plays only after a successful recalibration', () => {
    const run = atIntro('camera');
    run.send({ kind: 'moveReady' });
    run.send({ kind: 'tick' }, GET_READY_MS);
    expect(run.sub).toBe('recalibrating');
    // Progress and a hold completion are no play while recalibrating.
    run.send({ kind: 'repProgress', totalCount: 1 });
    expect(run.sub).toBe('recalibrating');
    run.send({ kind: 'recalibrationOk' });
    expect(run.sub).toBe('playing');
    expect(run.move.usedPreviousProfile).toBe(false);
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
  });

  it('retries silently twice, going back to get-ready, without touching failCount', () => {
    const run = atIntro('camera');
    run.send({ kind: 'moveReady' });
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      run.send({ kind: 'tick' }, GET_READY_MS);
      expect(run.sub).toBe('recalibrating');
      run.send({ kind: 'recalibrationFailed' });
      expect(run.sub).toBe('getReady');
      expect(run.move.recalAttempt).toBe(attempt);
      expect(run.move.getReadyDeadlineMs).toBe(run.now + GET_READY_MS);
      expect(run.state.failCount).toBe(0);
      expect(run.move.usedPreviousProfile).toBe(false);
    }
  });

  it('falls back to the previous profile after the third failure', () => {
    const run = atIntro('camera');
    run.send({ kind: 'moveReady' });
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      run.send({ kind: 'tick' }, GET_READY_MS);
      expect(run.sub).toBe('recalibrating');
      run.send({ kind: 'recalibrationFailed' });
    }
    expect(run.sub).toBe('playing');
    expect(run.move.usedPreviousProfile).toBe(true);
    expect(run.move.recalAttempt).toBe(3);
    expect(run.state.failCount).toBe(0);
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
  });

  it('ignores recalibration results outside recalibrating', () => {
    const run = atIntro('camera');
    const intro = run.state;
    expect(run.send({ kind: 'recalibrationOk' })).toBe(intro);
    expect(run.send({ kind: 'recalibrationFailed' })).toBe(intro);
    const playing = atPlaying('keyboard');
    const before = playing.state;
    expect(playing.send({ kind: 'recalibrationOk' })).toBe(before);
  });

  it('starts every Move with a fresh recalibration, including the second', () => {
    const run = atPlaying('camera');
    run.send({ kind: 'skip' });
    expect(run.state.routineIndex).toBe(1);
    expect(run.sub).toBe('intro');
    expect(run.move.recalAttempt).toBe(0);
    expect(run.move.usedPreviousProfile).toBe(false);
    run.send({ kind: 'moveReady' });
    expect(run.sub).toBe('getReady');
  });
});

describe('no-progress offer and auto-skip (R10.8 to R10.12, R10.15)', () => {
  it('shows the offer at 45000 ms and not before', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'tick' }, NO_PROGRESS_MS - 1);
    expect(run.sub).toBe('playing');
    run.send({ kind: 'tick' }, 1);
    expect(run.sub).toBe('offer');
    expect(run.move.autoSkipDeadlineMs).toBe(run.now + AUTO_SKIP_MS);
    expect(run.move.noProgressDeadlineMs).toBeUndefined();
  });

  it('auto-skips 10000 ms later with the same result as Skip, and nobody is penalised', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    run.send({ kind: 'tick' }, AUTO_SKIP_MS - 1);
    expect(run.sub).toBe('offer');
    const bySkip = dispatch(run.state, { kind: 'skip' }, run.now + 1);
    const byTimer = run.send({ kind: 'tick' }, 1);
    expect(byTimer).toEqual(bySkip);
    expect(byTimer.routineIndex).toBe(1);
    expect(byTimer.completedOrSkippedWeight).toBe(ROUTINE[0]?.weight);
    expect(byTimer.streak).toBeUndefined();
  });

  it('takes the 10 s deadline from the tick that showed the offer (D14)', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'tick' }, NO_PROGRESS_MS + 20000);
    expect(run.sub).toBe('offer');
    expect(run.move.autoSkipDeadlineMs).toBe(run.now + AUTO_SKIP_MS);
  });

  it('is cancelled by progress, which restarts the 45 s timer', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    run.send({ kind: 'repProgress', totalCount: 1 }, 3000);
    expect(run.sub).toBe('playing');
    expect(run.move.autoSkipDeadlineMs).toBeUndefined();
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
    run.send({ kind: 'tick' }, AUTO_SKIP_MS);
    expect(run.sub).toBe('playing');
  });

  it('is cancelled by a gating guidance, which shows the hint and restarts the timer', () => {
    const run = atPlaying('camera');
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    expect(run.sub).toBe('offer');
    run.send({ kind: 'hintShown', guidance: 'too-close' }, 2000);
    expect(run.sub).toBe('hinted');
    expect(run.move.autoSkipDeadlineMs).toBeUndefined();
    expect(run.move.activeGating).toEqual(['too-close']);
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
    // The countdown never fires while gated.
    run.send({ kind: 'tick' }, AUTO_SKIP_MS);
    expect(run.sub).toBe('hinted');
  });

  it('is cancelled by Gentler, which restarts the timer', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    run.send({ kind: 'setGentler' }, 4000);
    expect(run.sub).toBe('playing');
    expect(run.state.gentler).toBe(true);
    expect(run.move.autoSkipDeadlineMs).toBeUndefined();
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
  });

  it('keeps Gentler as a no-op when it is already on', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'setGentler' });
    const on = run.state;
    expect(run.send({ kind: 'setGentler' })).toBe(on);
  });

  it('restarts the 45 s timer on every progress event while playing', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'repProgress', totalCount: 1 }, 30000);
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
    run.send({ kind: 'tick' }, NO_PROGRESS_MS - 1);
    expect(run.sub).toBe('playing');
  });
});

describe('gating guidance pauses the game timers (R10.13, R10.18, R14.7, R14.9, D24, D26)', () => {
  it('stops the 45 s timer and moves the deadline later by the gated time', () => {
    const run = atPlaying('camera');
    const deadline = run.move.noProgressDeadlineMs ?? 0;
    run.send({ kind: 'hintShown', guidance: 'body-not-in-view' }, 10000);
    expect(run.sub).toBe('hinted');
    const gatedAt = run.now;
    // Far past the original deadline: no offer while gated.
    run.send({ kind: 'tick' }, NO_PROGRESS_MS * 2);
    expect(run.sub).toBe('hinted');
    run.send({ kind: 'hintCleared', guidance: 'body-not-in-view' });
    expect(run.sub).toBe('playing');
    expect(run.move.gatedSinceMs).toBeUndefined();
    expect(run.move.noProgressDeadlineMs).toBe(deadline + (run.now - gatedAt));
  });

  it('waits for the last of several gating guidances to clear', () => {
    const run = atPlaying('camera');
    run.send({ kind: 'hintShown', guidance: 'body-not-in-view' });
    run.send({ kind: 'hintShown', guidance: 'low-visibility' });
    run.send({ kind: 'hintCleared', guidance: 'body-not-in-view' });
    expect(run.sub).toBe('hinted');
    run.send({ kind: 'hintCleared', guidance: 'low-visibility' });
    expect(run.sub).toBe('playing');
  });

  it('leaves every timer running for a non-gating guidance', () => {
    const run = atPlaying('camera');
    const before = run.move;
    for (const guidance of ['keep-feet-grounded', 'foot-near-knee'] as const) {
      run.send({ kind: 'hintShown', guidance }, 1);
    }
    // Remembered for the view model (task 3.9), but no timer or sub-state changes.
    expect(run.move.activeHints).toEqual(['keep-feet-grounded', 'foot-near-knee']);
    expect(run.move).toEqual({ ...before, activeHints: run.move.activeHints });
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    expect(run.sub).toBe('offer');
  });

  it('starts a Move hinted with the timer stopped when guidance is active at playing (D24)', () => {
    const run = atIntro('camera');
    run.send({ kind: 'moveReady' });
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    run.send({ kind: 'tick' }, GET_READY_MS);
    expect(run.sub).toBe('recalibrating');
    run.send({ kind: 'recalibrationOk' });
    expect(run.sub).toBe('hinted');
    const enteredAt = run.now;
    expect(run.move.gatedSinceMs).toBe(enteredAt);
    expect(run.move.noProgressDeadlineMs).toBe(enteredAt + NO_PROGRESS_MS);
    run.send({ kind: 'tick' }, NO_PROGRESS_MS * 3);
    expect(run.sub).toBe('hinted');
    run.send({ kind: 'hintCleared', guidance: 'too-close' }, 5000);
    expect(run.sub).toBe('playing');
    // The whole gated time is added, so the player gets a full 45 s of play.
    expect(run.move.noProgressDeadlineMs).toBe(run.now + NO_PROGRESS_MS);
  });

  it('ignores a repeated gating hint and a clear for a guidance that is not active', () => {
    const run = atPlaying('camera');
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    const hinted = run.state;
    expect(run.send({ kind: 'hintShown', guidance: 'too-close' })).toBe(hinted);
    expect(run.send({ kind: 'hintCleared', guidance: 'low-visibility' })).toBe(hinted);
  });
});

describe('shiftTime (R10.22)', () => {
  it('moves the move deadlines and the gated start later by the hidden time', () => {
    const run = atPlaying('camera');
    const deadline = run.move.noProgressDeadlineMs ?? 0;
    run.send({ kind: 'shiftTime', byMs: 20000 }, 0);
    expect(run.move.noProgressDeadlineMs).toBe(deadline + 20000);
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    expect(run.sub).toBe('playing');

    const gated = atPlaying('camera');
    gated.send({ kind: 'hintShown', guidance: 'too-close' });
    const since = gated.move.gatedSinceMs ?? 0;
    gated.send({ kind: 'shiftTime', byMs: 9000 }, 0);
    expect(gated.move.gatedSinceMs).toBe(since + 9000);
  });

  it('moves the get-ready and auto-skip deadlines', () => {
    const run = atIntro('camera');
    run.send({ kind: 'moveReady' });
    const ready = run.move.getReadyDeadlineMs ?? 0;
    run.send({ kind: 'shiftTime', byMs: 6000 }, 0);
    expect(run.move.getReadyDeadlineMs).toBe(ready + 6000);

    const offer = atPlaying('keyboard');
    offer.send({ kind: 'tick' }, NO_PROGRESS_MS);
    const skipAt = offer.move.autoSkipDeadlineMs ?? 0;
    offer.send({ kind: 'shiftTime', byMs: 7000 }, 0);
    expect(offer.move.autoSkipDeadlineMs).toBe(skipAt + 7000);
    offer.send({ kind: 'tick' }, AUTO_SKIP_MS);
    expect(offer.sub).toBe('offer');
  });
});

describe('one timed transition per tick (R10.21)', () => {
  it('does not cascade intro, get-ready and recalibrating on one late tick', () => {
    const run = atIntro('camera');
    run.send({ kind: 'tick' }, 10 * 60 * 1000);
    expect(run.sub).toBe('getReady');
    run.send({ kind: 'tick' }, 10 * 60 * 1000);
    expect(run.sub).toBe('recalibrating');
  });

  it('does not cascade playing, offer and auto-skip on one late tick', () => {
    const run = atPlaying('keyboard');
    run.send({ kind: 'tick' }, 10 * 60 * 1000);
    expect(run.sub).toBe('offer');
    expect(run.state.routineIndex).toBe(0);
  });
});

describe('Skip at any step (R13.2, D32)', () => {
  it('skips from intro, get-ready, recalibrating, playing, hinted and offer', () => {
    const steps: Array<[string, (run: Run) => void]> = [
      ['intro', () => undefined],
      ['getReady', (run) => run.send({ kind: 'moveReady' })],
      [
        'recalibrating',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
        },
      ],
      [
        'playing',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
          run.send({ kind: 'recalibrationOk' });
        },
      ],
      [
        'hinted',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
          run.send({ kind: 'recalibrationOk' });
          run.send({ kind: 'hintShown', guidance: 'too-close' });
        },
      ],
      [
        'offer',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
          run.send({ kind: 'recalibrationOk' });
          run.send({ kind: 'tick' }, NO_PROGRESS_MS);
        },
      ],
    ];
    for (const [name, setup] of steps) {
      const run = atIntro('camera');
      setup(run);
      expect(run.sub).toBe(name);
      run.send({ kind: 'skip' });
      expect(run.state.routineIndex).toBe(1);
      expect(run.sub).toBe('intro');
      expect(run.state.completedOrSkippedWeight).toBe(ROUTINE[0]?.weight);
    }
  });
});

describe('camera loss during a Move (R4.8)', () => {
  it('keeps the counts and continues on the keyboard from every sub-step', () => {
    const steps: Array<[MoveSubState, (run: Run) => void]> = [
      ['intro', () => undefined],
      ['getReady', (run) => run.send({ kind: 'moveReady' })],
      [
        'recalibrating',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
        },
      ],
      [
        'playing',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
          run.send({ kind: 'recalibrationOk' });
        },
      ],
      [
        'hinted',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
          run.send({ kind: 'recalibrationOk' });
          run.send({ kind: 'hintShown', guidance: 'too-close' });
        },
      ],
      [
        'offer',
        (run) => {
          run.send({ kind: 'moveReady' });
          run.send({ kind: 'tick' }, GET_READY_MS);
          run.send({ kind: 'recalibrationOk' });
          run.send({ kind: 'tick' }, NO_PROGRESS_MS);
        },
      ],
    ];
    const expected: Record<string, MoveSubState> = {
      intro: 'intro',
      getReady: 'playing',
      recalibrating: 'playing',
      playing: 'playing',
      hinted: 'playing',
      offer: 'offer',
    };
    for (const [name, setup] of steps) {
      const run = atIntro('camera');
      run.state = { ...run.state, completedOrSkippedWeight: 6, gentler: true };
      setup(run);
      expect(run.sub).toBe(name);
      const { leftCount, rightCount, moveId } = run.move;
      run.send({ kind: 'cameraLost' });
      expect(run.state.phase).toBe('kalari');
      expect(run.state.mode).toBe('keyboard');
      expect(run.state.completedOrSkippedWeight).toBe(6);
      expect(run.state.gentler).toBe(true);
      expect(run.move.moveId).toBe(moveId);
      expect(run.move.leftCount).toBe(leftCount);
      expect(run.move.rightCount).toBe(rightCount);
      expect(run.move.activeGating).toEqual([]);
      expect(run.sub).toBe(expected[name]);
    }
  });

  it('resumes the 45 s timer, moved by the gated time, when the camera is lost while hinted', () => {
    const run = atPlaying('camera');
    const deadline = run.move.noProgressDeadlineMs ?? 0;
    run.send({ kind: 'hintShown', guidance: 'body-not-in-view' }, 5000);
    const gatedAt = run.now;
    run.send({ kind: 'cameraLost' }, 3000);
    expect(run.sub).toBe('playing');
    expect(run.move.noProgressDeadlineMs).toBe(deadline + (run.now - gatedAt));
  });

  it('is ignored when the session is already on the keyboard', () => {
    const run = atPlaying('keyboard');
    const before = run.state;
    expect(run.send({ kind: 'cameraLost' })).toBe(before);
  });
});
