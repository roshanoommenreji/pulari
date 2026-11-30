import { describe, expect, it } from 'vitest';
import { BREATH_MS, INPUT_GUARD_MS } from './constants';
import { ROUTINE } from './routine';
import { createInitialState, dispatch } from './sessionMachine';
import type { SessionInput, SessionPhase, SessionState, StreakRecordV1 } from './types';

const STREAK: StreakRecordV1 = { version: 1, lastCompletedDate: '2026-01-01', currentStreak: 3 };

/** Drives the reducer with a fake clock. Each send moves the clock first. */
class Run {
  state: SessionState;
  now = 1000;
  constructor(streak?: StreakRecordV1) {
    this.state = createInitialState(streak);
  }
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
}

function toModeChoice(run: Run): void {
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
}

function toKeyboardMove(run: Run): void {
  toModeChoice(run);
  run.send({ kind: 'chooseMode', mode: 'keyboard' });
}

/** Each entry brings a fresh run to one Stop_Screen or Move step. */
const SCREENS: ReadonlyArray<readonly [string, (run: Run) => void, SessionPhase]> = [
  ['notice', (r) => r.send({ kind: 'startSession' }), 'notice'],
  ['mode choice', toModeChoice, 'modeChoice'],
  [
    'camera setup',
    (r) => {
      toModeChoice(r);
      r.send({ kind: 'chooseMode', mode: 'camera' });
    },
    'cameraSetup',
  ],
  [
    'framing',
    (r) => {
      toModeChoice(r);
      r.send({ kind: 'chooseMode', mode: 'camera' });
      r.send({ kind: 'cameraReady' });
    },
    'framing',
  ],
  [
    'calibrating',
    (r) => {
      toModeChoice(r);
      r.send({ kind: 'chooseMode', mode: 'camera' });
      r.send({ kind: 'cameraReady' });
      r.send({ kind: 'bodyInView' });
    },
    'calibrating',
  ],
  [
    'breath',
    (r) => {
      toKeyboardMove(r);
      for (let i = 0; i < ROUTINE.length; i += 1) r.send({ kind: 'skip' });
    },
    'breath',
  ],
];

function expectFullReset(state: SessionState, streak: StreakRecordV1 | undefined): void {
  const fresh = createInitialState(streak);
  expect(state.phase).toBe('title');
  expect(state.stoppedNotice).toBe(true);
  expect(state.mode).toBeUndefined();
  expect(state.activeMove).toBeUndefined();
  expect(state.completedOrSkippedWeight).toBe(0);
  expect(state.ghostPresence).toEqual([1, 1, 1]);
  expect(state.gentler).toBe(false);
  expect(state.supportAid).toBe(false);
  expect(state.failCount).toBe(0);
  expect(state.calibrationRetryAtMs).toBeUndefined();
  expect(state.breathDeadlineMs).toBeUndefined();
  expect(state.kalariRepCount).toBe(0);
  expect(state.setupHints).toEqual([]);
  expect(state.cameraStoppedNotice).toBe(false);
  expect(state.streak).toEqual(streak);
  expect({ ...state, guardUntilMs: undefined }).toEqual({
    ...fresh,
    stoppedNotice: true,
    guardUntilMs: undefined,
  });
}

describe('stop from every Stop_Screen (R27.3, R27.5)', () => {
  for (const [name, setup, phase] of SCREENS) {
    it(`goes from ${name} straight to the title with the notice and a full reset`, () => {
      const run = new Run(STREAK);
      setup(run);
      expect(run.state.phase).toBe(phase);
      run.send({ kind: 'stop' });
      expectFullReset(run.state, STREAK);
    });
  }

  it('goes from every Move step to the title with the notice and a full reset', () => {
    const subStates = ['intro', 'getReady', 'recalibrating', 'playing', 'hinted', 'offer'] as const;
    for (const subState of subStates) {
      for (const index of [0, 3, 4, ROUTINE.length - 1]) {
        const run = new Run(STREAK);
        toKeyboardMove(run);
        for (let i = 0; i < index; i += 1) run.send({ kind: 'skip' });
        const move = run.state.activeMove;
        if (move === undefined) throw new Error('no active move');
        run.state = {
          ...run.state,
          gentler: true,
          supportAid: true,
          activeMove: { ...move, subState, creditedWeight: 1, leftCount: 2 },
        };
        run.send({ kind: 'stop' });
        expectFullReset(run.state, STREAK);
      }
    }
  });

  it('works in a camera session and drops the camera mode', () => {
    const run = new Run();
    toModeChoice(run);
    run.send({ kind: 'chooseMode', mode: 'camera' });
    run.send({ kind: 'cameraReady' });
    run.send({ kind: 'bodyInView' });
    run.send({ kind: 'calibrationOk' });
    expect(run.state.mode).toBe('camera');
    run.send({ kind: 'stop' });
    expectFullReset(run.state, undefined);
  });

  it('carries no credited weight into the next session', () => {
    const run = new Run();
    toKeyboardMove(run);
    run.send({ kind: 'skip' });
    run.send({ kind: 'skip' });
    expect(run.state.completedOrSkippedWeight).toBeGreaterThan(0);
    run.send({ kind: 'stop' });
    expect(run.state.completedOrSkippedWeight).toBe(0);
    run.send({ kind: 'startSession' });
    run.send({ kind: 'acknowledgeNotice' });
    run.send({ kind: 'chooseMode', mode: 'keyboard' });
    expect(run.state.completedOrSkippedWeight).toBe(0);
    expect(run.state.ghostPresence).toEqual([1, 1, 1]);
    expect(run.state.activeMove?.moveId).toBe(ROUTINE[0]?.moveId);
  });
});

describe('stop never records a streak (R27.5, R27.8)', () => {
  it('leaves the stored streak record as it was, also after finished Moves', () => {
    for (const streak of [undefined, STREAK]) {
      const run = new Run(streak);
      toKeyboardMove(run);
      for (let i = 0; i < ROUTINE.length; i += 1) run.send({ kind: 'skip' });
      expect(run.state.phase).toBe('breath');
      run.send({ kind: 'stop' });
      expect(run.state.streak).toBe(streak);
    }
  });
});

describe('stop on title and dawn is ignored (R27.2)', () => {
  it('leaves the title unchanged', () => {
    const run = new Run(STREAK);
    const before = run.state;
    expect(run.send({ kind: 'stop' })).toBe(before);
    const stopped = { ...before, stoppedNotice: true };
    run.state = stopped;
    expect(run.send({ kind: 'stop' })).toBe(stopped);
  });

  it('leaves the dawn unchanged', () => {
    const run = new Run(STREAK);
    toKeyboardMove(run);
    for (let i = 0; i < ROUTINE.length; i += 1) run.send({ kind: 'skip' });
    run.send({ kind: 'tick' }, BREATH_MS);
    expect(run.state.phase).toBe('dawn');
    const before = run.state;
    expect(run.send({ kind: 'stop' })).toBe(before);
  });

  it('a doubled stop is harmless', () => {
    const run = new Run();
    run.send({ kind: 'startSession' });
    run.send({ kind: 'stop' });
    const once = run.state;
    expect(run.send({ kind: 'stop' }, 0)).toBe(once);
  });
});

describe('stop is not blocked by the Input_Guard (R27.4, D57)', () => {
  it('works at the same instant as a screen change', () => {
    const run = new Run();
    run.send({ kind: 'startSession' });
    // A guarded input right after the change is ignored.
    const guarded = run.send({ kind: 'acknowledgeNotice' }, 0);
    expect(guarded.phase).toBe('notice');
    run.send({ kind: 'stop' }, 0);
    expect(run.state.phase).toBe('title');
    expect(run.state.stoppedNotice).toBe(true);
  });

  it('works in the first 400 ms of a Move intro', () => {
    const run = new Run();
    toKeyboardMove(run);
    run.send({ kind: 'stop' }, 1);
    expect(run.state.phase).toBe('title');
    expect(run.state.activeMove).toBeUndefined();
  });
});

describe('the notice clears at the next Begin (R27.3)', () => {
  it('startSession clears stoppedNotice', () => {
    const run = new Run();
    toModeChoice(run);
    run.send({ kind: 'stop' });
    expect(run.state.stoppedNotice).toBe(true);
    run.send({ kind: 'startSession' });
    expect(run.state.phase).toBe('notice');
    expect(run.state.stoppedNotice).toBe(false);
  });
});

describe('Properties 1 and 2 alphabets exclude stop (R26.14)', () => {
  it('names no stop input in the property tests', async () => {
    const { readFileSync } = await import('node:fs');
    const files = ['p01-every-path-reaches-dawn.test.ts', 'p02-sun-progress-monotone.test.ts'];
    for (const file of files) {
      const text = readFileSync(new URL(`../../tests/properties/${file}`, import.meta.url), 'utf8');
      expect(text, file).not.toMatch(/['"]stop['"]/);
    }
  });
});
