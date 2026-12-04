import { describe, expect, it } from 'vitest';
import type { GuidanceKind, MoveId } from '../detector';
import { AUTO_SKIP_MS, BREATH_MS, INPUT_GUARD_MS, INTRO_AUTO_MS } from './constants';
import { GHOST_PRESENCE_FLOOR, HINT_PRIORITY, toRenderState } from './renderState';
import { ROUTINE } from './routine';
import { createInitialState, dispatch } from './sessionMachine';
import { HINT_CAMERA_STOPPED, HINT_LAST_POSITION, HINT_TEXTS, INTRO_TEXTS } from './texts';
import type { ActiveMoveState, SessionInput, SessionPhase, SessionState } from './types';

class Run {
  state: SessionState;
  now = 1000;
  constructor(state: SessionState = createInitialState()) {
    this.state = state;
  }
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
  get move(): ActiveMoveState {
    if (this.state.activeMove === undefined) throw new Error('no active move');
    return this.state.activeMove;
  }
}

/** A keyboard session at the intro card of `moveId`. */
function atIntro(moveId: MoveId): Run {
  const run = new Run();
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
  run.send({ kind: 'chooseMode', mode: 'keyboard' });
  const index = ROUTINE.findIndex((r) => r.moveId === moveId);
  for (let i = 0; i < index; i += 1) run.send({ kind: 'skip' });
  return run;
}

function atPlaying(moveId: MoveId): Run {
  const run = atIntro(moveId);
  run.send({ kind: 'moveReady' });
  expect(run.move.subState).toBe('playing');
  return run;
}

function withMove(state: SessionState, patch: Partial<ActiveMoveState>): SessionState {
  if (state.activeMove === undefined) throw new Error('no active move');
  return { ...state, activeMove: { ...state.activeMove, ...patch } };
}

describe('screen', () => {
  it('maps every phase to its screen, and kalari and yoga to move', () => {
    const expected: Record<SessionPhase, string> = {
      title: 'title',
      notice: 'notice',
      modeChoice: 'modeChoice',
      cameraSetup: 'cameraSetup',
      framing: 'framing',
      calibrating: 'calibrating',
      kalari: 'move',
      yoga: 'move',
      breath: 'breath',
      dawn: 'dawn',
    };
    const base = atPlaying('gaja-vadivu').state;
    for (const phase of Object.keys(expected) as SessionPhase[]) {
      const state: SessionState = {
        ...base,
        phase,
        activeMove: phase === 'kalari' || phase === 'yoga' ? base.activeMove : undefined,
      };
      expect(toRenderState(state, 0).screen).toBe(expected[phase]);
    }
  });

  it('shows stopVisible from notice to breath, not on title or dawn', () => {
    const base = atPlaying('gaja-vadivu').state;
    const visible: Record<SessionPhase, boolean> = {
      title: false,
      notice: true,
      modeChoice: true,
      cameraSetup: true,
      framing: true,
      calibrating: true,
      kalari: true,
      yoga: true,
      breath: true,
      dawn: false,
    };
    for (const phase of Object.keys(visible) as SessionPhase[]) {
      const state: SessionState = { ...base, phase };
      expect(toRenderState(state, 0).stopVisible).toBe(visible[phase]);
    }
  });

  it('shows stoppedNotice on the title only', () => {
    const title = { ...createInitialState(), stoppedNotice: true };
    expect(toRenderState(title, 0).stoppedNotice).toBe(true);
    expect(toRenderState({ ...title, phase: 'notice' }, 0).stoppedNotice).toBe(false);
  });

  it('carries the keyboard offer reason on the mode choice only', () => {
    const state: SessionState = {
      ...createInitialState(),
      phase: 'modeChoice',
      offerKeyboardReason: 'camera-denied',
    };
    expect(toRenderState(state, 0).offerKeyboard).toEqual({ reason: 'camera-denied' });
    expect(toRenderState({ ...state, phase: 'notice' }, 0).offerKeyboard).toBeUndefined();
  });
});

describe('countdowns', () => {
  it('rounds the intro countdown up to whole seconds', () => {
    const run = atIntro('gaja-vadivu');
    const start = run.now;
    expect(toRenderState(run.state, start).move?.introCountdownS).toBe(8);
    expect(toRenderState(run.state, start + 2500).move?.introCountdownS).toBe(6);
    expect(toRenderState(run.state, start + INTRO_AUTO_MS - 1).move?.introCountdownS).toBe(1);
    expect(toRenderState(run.state, start + INTRO_AUTO_MS).move?.introCountdownS).toBe(0);
    expect(toRenderState(run.state, start + INTRO_AUTO_MS + 5000).move?.introCountdownS).toBe(0);
  });

  it('shows only the countdown of the current sub-state', () => {
    const run = atPlaying('gaja-vadivu');
    const m = toRenderState(run.state, run.now).move;
    expect(m?.introCountdownS).toBeUndefined();
    expect(m?.getReadyCountdownS).toBeUndefined();
    expect(m?.movingOnCountdownS).toBeUndefined();
  });

  it('counts down the get-ready step and the moving-on offer', () => {
    const run = atPlaying('gaja-vadivu');
    const getReady = withMove(run.state, {
      subState: 'getReady',
      introDeadlineMs: undefined,
      getReadyDeadlineMs: 5000,
    });
    expect(toRenderState(getReady, 3500).move?.getReadyCountdownS).toBe(2);
    const offer = withMove(run.state, { subState: 'offer', autoSkipDeadlineMs: 20000 });
    expect(toRenderState(offer, 20000 - AUTO_SKIP_MS + 1).move?.movingOnCountdownS).toBe(10);
    expect(toRenderState(offer, 20000 - 1500).move?.movingOnCountdownS).toBe(2);
  });

  it('counts the breath down in whole seconds and fills the progress', () => {
    const state: SessionState = { ...createInitialState(), phase: 'breath', breathDeadlineMs: 100000 };
    const start = 100000 - BREATH_MS;
    const at = toRenderState(state, start).breath;
    expect(at).toEqual({ remainingS: 60, progressFraction: 0 });
    const mid = toRenderState(state, start + 30500).breath;
    expect(mid?.remainingS).toBe(30);
    expect(mid?.progressFraction).toBeCloseTo(30.5 / 60, 10);
    expect(toRenderState(state, 200000).breath).toEqual({ remainingS: 0, progressFraction: 1 });
    expect(toRenderState({ ...state, phase: 'dawn' }, start).breath).toBeUndefined();
  });
});

describe('move progress', () => {
  it('describes the move, its position and the support toggle', () => {
    const run = atIntro('vrikshasana');
    const m = toRenderState(run.state, run.now).move;
    expect(m?.displayName).toBe(INTRO_TEXTS.vrikshasana.displayName);
    expect(m?.position).toEqual({ index: 8, of: 9 });
    expect(m?.showSupportToggle).toBe(true);
    expect(m?.side).toBe('left');
    expect(toRenderState(atIntro('gaja-vadivu').state, 0).move?.showSupportToggle).toBe(false);
  });

  it('reports reps toward the target without sides', () => {
    const run = atPlaying('gaja-vadivu');
    run.send({ kind: 'repProgress', totalCount: 2 });
    const m = toRenderState(run.state, run.now).move;
    expect(m?.reps).toEqual({ done: 2, target: 5 });
    expect(m?.progressFraction).toBeCloseTo(0.4, 10);
    expect(m?.hold).toBeUndefined();
  });

  it('keeps over-cap reps in the per-side display and out of the done count', () => {
    const run = atPlaying('ashva-vadivu');
    run.send({ kind: 'repProgress', side: 'left', sideCount: 3, totalCount: 3 });
    const m = toRenderState(run.state, run.now).move;
    expect(m?.reps?.perSide).toEqual({ left: 3, right: 0, cap: 2 });
    expect(m?.reps?.done).toBe(2);
    expect(m?.reps?.target).toBe(4);
    expect(m?.progressFraction).toBeCloseTo(0.5, 10);
  });

  it('uses the gentler targets once Gentler is on', () => {
    const run = atPlaying('gaja-vadivu');
    run.send({ kind: 'setGentler' });
    run.send({ kind: 'repProgress', totalCount: 1 });
    expect(toRenderState(run.state, run.now).move?.reps).toEqual({ done: 1, target: 3 });
    expect(toRenderState(run.state, run.now).gentler).toBe(true);
  });

  it('reports the hold fill from the held time and the target', () => {
    const run = atPlaying('pranamasana');
    run.send({ kind: 'holdProgress', holdMs: 2500, targetMs: 10000 });
    const m = toRenderState(run.state, run.now).move;
    expect(m?.hold).toEqual({ heldMs: 2500, targetMs: 10000 });
    expect(m?.progressFraction).toBeCloseTo(0.25, 10);
    expect(m?.reps).toBeUndefined();
  });

  it('counts the time earned before a restart (holdBaseMs plus detector time)', () => {
    const run = atPlaying('pranamasana');
    run.send({ kind: 'holdProgress', holdMs: 4000, targetMs: 10000 });
    run.send({ kind: 'setGentler' });
    run.send({ kind: 'holdProgress', holdMs: 500, targetMs: 1000 });
    expect(toRenderState(run.state, run.now).move?.hold).toEqual({ heldMs: 4500, targetMs: 5000 });
  });

  it('gives a sided hold half the bar for a finished left side', () => {
    const run = atPlaying('virabhadrasana-ii');
    run.send({ kind: 'holdProgress', side: 'left', holdMs: 10000, targetMs: 10000 });
    run.send({ kind: 'holdDone', side: 'left' });
    const m = toRenderState(run.state, run.now).move;
    expect(m?.side).toBe('right');
    expect(m?.hold).toEqual({ heldMs: 0, targetMs: 10000 });
    expect(m?.progressFraction).toBeCloseTo(0.5, 10);
  });

  it('shows a zero fill again after a broken hold', () => {
    const run = atPlaying('pranamasana');
    run.send({ kind: 'holdProgress', holdMs: 3000, targetMs: 10000 });
    run.send({ kind: 'holdBroken' });
    const r = toRenderState(run.state, run.now);
    expect(r.move?.hold?.heldMs).toBe(0);
    expect(r.move?.progressFraction).toBe(0);
    expect(r.hint).toBeUndefined();
  });
});

describe('hints', () => {
  const ALL: ReadonlyArray<GuidanceKind> = [...HINT_PRIORITY];

  it('shows no hint without active guidance', () => {
    const run = atPlaying('gaja-vadivu');
    expect(toRenderState(run.state, run.now).hint).toBeUndefined();
  });

  it('picks the first active kind in the D28 order, whatever the arrival order', () => {
    const run = atPlaying('pranamasana');
    for (let start = 0; start < ALL.length; start += 1) {
      const rest = ALL.slice(start);
      const reversed = [...rest].reverse();
      const state = withMove(run.state, { activeHints: reversed, subState: 'hinted' });
      const hint = toRenderState(state, run.now).hint;
      expect(hint).toEqual({ kind: rest[0], text: HINT_TEXTS[rest[0] as GuidanceKind] });
    }
  });

  it('puts a detector guidance before the soft and side hints', () => {
    const run = atPlaying('vrikshasana');
    const state = withMove(run.state, {
      activeHints: ['foot-near-knee'],
      usedPreviousProfile: true,
      creditedSides: 1,
      side: 'right',
    });
    expect(toRenderState(state, run.now).hint?.kind).toBe('foot-near-knee');
  });

  it('shows the soft hint after the previous-profile fallback', () => {
    const run = atPlaying('gaja-vadivu');
    const state = withMove(run.state, { usedPreviousProfile: true });
    expect(toRenderState(state, run.now).hint).toEqual({
      kind: 'last-position',
      text: HINT_LAST_POSITION,
    });
  });

  it('shows no hint after the left hold of a sided hold: the side prompt line is the only side text (R7.12, D69)', () => {
    const run = atPlaying('vrikshasana');
    expect(toRenderState(run.state, run.now).hint).toBeUndefined();
    run.send({ kind: 'holdProgress', side: 'left', holdMs: 10000, targetMs: 10000 });
    run.send({ kind: 'holdDone', side: 'left' });
    expect(run.move.creditedSides).toBe(1);
    const r = toRenderState(run.state, run.now);
    expect(r.hint).toBeUndefined();
    expect(r.move?.side).toBe('right');
  });

  it('shows no hint once the left side of a rep move is capped (R7.5, D69)', () => {
    const run = atPlaying('side-dodge');
    run.send({ kind: 'repProgress', side: 'left', sideCount: 1, totalCount: 1 });
    expect(toRenderState(run.state, run.now).hint).toBeUndefined();
    run.send({ kind: 'repProgress', side: 'left', sideCount: 2, totalCount: 2 });
    expect(run.move.side).toBe('right');
    const r = toRenderState(run.state, run.now);
    expect(r.hint).toBeUndefined();
    expect(r.move?.side).toBe('right');
  });

  it('has no side hint kind in the hint order', () => {
    const run = atPlaying('vrikshasana');
    const seen = new Set<string>();
    for (const usedPreviousProfile of [false, true]) {
      for (const cameraStoppedNotice of [false, true]) {
        for (const activeHints of [[], ...ALL.map((k) => [k])] as GuidanceKind[][]) {
          const state = { ...withMove(run.state, { usedPreviousProfile, activeHints, creditedSides: 1, side: 'right' as const }), cameraStoppedNotice };
          const hint = toRenderState(state, run.now).hint;
          if (hint !== undefined) seen.add(hint.kind);
        }
      }
    }
    expect([...seen].sort()).toEqual([...ALL, 'camera-stopped', 'last-position'].sort());
  });

  it('shows no derived hint on the intro card and none on breath or dawn', () => {
    const intro = atIntro('vrikshasana');
    const state = withMove(intro.state, { usedPreviousProfile: true, creditedSides: 1, side: 'right' });
    expect(toRenderState(state, intro.now).hint).toBeUndefined();
    const playing = atPlaying('gaja-vadivu').state;
    for (const phase of ['breath', 'dawn'] as const) {
      const s: SessionState = { ...playing, phase, activeMove: withMove(playing, { activeHints: ['too-close'] }).activeMove };
      expect(toRenderState(s, 0).hint).toBeUndefined();
      expect(toRenderState(s, 0).move).toBeUndefined();
    }
  });

  it('shows a detector guidance on every Move step', () => {
    const run = atPlaying('gaja-vadivu');
    for (const subState of ['intro', 'getReady', 'recalibrating', 'playing', 'hinted', 'offer'] as const) {
      const state = withMove(run.state, { subState, activeHints: ['low-visibility'] });
      // The offer shows only keep-feet-grounded, foot-near-knee and camera-stopped (R24.21).
      expect(toRenderState(state, 0).hint?.kind).toBe(subState === 'offer' ? undefined : 'low-visibility');
    }
  });

  it('shows on the offer the first active allowed guidance, then camera-stopped, and never "last position" (R24.21)', () => {
    const run = atPlaying('vrikshasana');
    const offer = (patch: Partial<ActiveMoveState>, cameraStopped = false): string | undefined =>
      toRenderState({ ...withMove(run.state, { subState: 'offer', ...patch }), cameraStoppedNotice: cameraStopped }, 0)
        .hint?.kind;
    expect(offer({ activeHints: ['too-close', 'foot-near-knee'] })).toBe('foot-near-knee');
    expect(offer({ activeHints: ['keep-feet-grounded', 'foot-near-knee'] })).toBe('keep-feet-grounded');
    expect(offer({ activeHints: ['low-visibility'] }, true)).toBe('camera-stopped');
    expect(offer({ usedPreviousProfile: true })).toBeUndefined();
    expect(
      toRenderState(withMove(run.state, { subState: 'playing', usedPreviousProfile: true }), 0).hint?.kind,
    ).toBe('last-position');
  });
});

describe('story', () => {
  it('has three ghosts with presence in 0..1 and the sun height from the credited weight', () => {
    const run = atPlaying('gaja-vadivu');
    run.send({ kind: 'repProgress', totalCount: 5 });
    const story = toRenderState(run.state, run.now).story;
    expect(story.ghosts.map((g) => g.id)).toEqual(['yakshi', 'odiyan', 'chathan']);
    for (const g of story.ghosts) {
      expect(g.presence).toBeGreaterThanOrEqual(0);
      expect(g.presence).toBeLessThanOrEqual(1);
    }
    expect(story.sunHeight).toBeCloseTo(2 / 26, 10);
    expect(story.phase).toBe('kalari');
  });

  // Replaces 'clamps out-of-range ghost presence into 0..1', which expected a published 0 for -0.2.
  // Before the dawn no ghost is published fainter than the floor (haunted-story Requirement 4.8).
  it('clamps out-of-range ghost presence into the floor..1 before dawn', () => {
    const state: SessionState = { ...createInitialState(), ghostPresence: [1.5, -0.2, 0.4] };
    expect(toRenderState(state, 0).story.ghosts.map((g) => g.presence)).toEqual([1, GHOST_PRESENCE_FLOOR, 0.4]);
  });

  it('never publishes a ghost under 0.3 in the routine, whatever the machine presence', () => {
    expect(GHOST_PRESENCE_FLOOR).toBe(0.3);
    const run = atPlaying('gaja-vadivu');
    run.state = { ...run.state, ghostPresence: [0, 0.1, 0.29] };
    const story = toRenderState(run.state, run.now).story;
    expect(story.ghosts.map((g) => g.presence)).toEqual([0.3, 0.3, 0.3]);
    for (const phase of ['kalari', 'yoga', 'breath'] as const) {
      const s: SessionState = { ...run.state, phase, ghostPresence: [0, 0, 0] };
      for (const g of toRenderState(s, run.now).story.ghosts) expect(g.presence).toBe(0.3);
    }
    // The machine's own presence is untouched.
    expect(run.state.ghostPresence).toEqual([0, 0.1, 0.29]);
  });

  it('starts the night with full ghosts and no sun', () => {
    const story = toRenderState(createInitialState(), 0).story;
    expect(story.sunHeight).toBe(0);
    expect(story.ghosts.map((g) => g.presence)).toEqual([1, 1, 1]);
  });

  it('is all zero ghosts, full sun and the streak at dawn', () => {
    const run = atIntro('gaja-vadivu');
    run.state = {
      ...run.state,
      streak: { version: 1, lastCompletedDate: '2026-01-02', currentStreak: 2 },
    };
    for (let i = 0; i < ROUTINE.length; i += 1) run.send({ kind: 'skip' });
    expect(run.state.phase).toBe('breath');
    run.send({ kind: 'tick' }, BREATH_MS + 1);
    const r = toRenderState(run.state, run.now);
    expect(r.screen).toBe('dawn');
    expect(r.story.ghosts.every((g) => g.presence === 0)).toBe(true);
    expect(r.story.sunHeight).toBe(1);
    expect(r.story.phase).toBe('dawn');
    expect(r.streak).toEqual({ days: 2 });
    expect(r.stopVisible).toBe(false);
  });

  it('gives no streak before dawn', () => {
    const state: SessionState = {
      ...createInitialState({ version: 1, lastCompletedDate: '2026-01-02', currentStreak: 3 }),
    };
    expect(toRenderState(state, 0).streak).toBeUndefined();
  });
});

describe('purity', () => {
  it('gives equal output for the same input and does not change the state', () => {
    const run = atPlaying('ashva-vadivu');
    run.send({ kind: 'repProgress', side: 'left', sideCount: 1, totalCount: 1 });
    const snapshot = JSON.stringify(run.state);
    const a = toRenderState(run.state, run.now);
    const b = toRenderState(run.state, run.now);
    expect(a).toEqual(b);
    expect(JSON.stringify(run.state)).toBe(snapshot);
  });
});

/** A camera session at the first Move's intro card. */
function atCameraIntro(): Run {
  const run = new Run();
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
  run.send({ kind: 'chooseMode', mode: 'camera' });
  run.send({ kind: 'cameraReady' });
  run.send({ kind: 'bodyInView' });
  run.send({ kind: 'calibrationOk' });
  return run;
}

describe('camera-stopped hint (R4.8, R4.12, R4.13)', () => {
  const stopped = { kind: 'camera-stopped', text: HINT_CAMERA_STOPPED } as const;

  it('shows no hint before the camera is lost', () => {
    expect(toRenderState(atCameraIntro().state, 0).hint).toBeUndefined();
  });

  it('shows the hint on every Move step after the loss', () => {
    const run = atCameraIntro();
    run.send({ kind: 'cameraLost' });
    for (const subState of ['intro', 'getReady', 'recalibrating', 'playing', 'hinted', 'offer'] as const) {
      const state = withMove(run.state, { subState });
      expect(toRenderState(state, 0).hint).toEqual(stopped);
    }
  });

  it('ranks below detector guidance and above the soft and side hints', () => {
    const run = atCameraIntro();
    run.send({ kind: 'cameraLost' });
    const soft = withMove(run.state, { subState: 'playing', usedPreviousProfile: true });
    expect(toRenderState(soft, 0).hint).toEqual(stopped);
    const guided = withMove(run.state, { subState: 'playing', activeHints: ['foot-near-knee'] });
    expect(toRenderState(guided, 0).hint?.kind).toBe('foot-near-knee');

    const sided = atPlaying('vrikshasana');
    const state = withMove({ ...sided.state, cameraStoppedNotice: true }, { creditedSides: 1, side: 'right' });
    expect(toRenderState(state, sided.now).hint).toEqual(stopped);
  });

  it('stays through the Move and goes when the next Move starts', () => {
    const run = atCameraIntro();
    run.send({ kind: 'moveReady' });
    run.send({ kind: 'cameraLost' });
    run.send({ kind: 'repProgress', totalCount: 1 });
    expect(toRenderState(run.state, run.now).hint).toEqual(stopped);
    run.send({ kind: 'skip' });
    expect(toRenderState(run.state, run.now).hint).toBeUndefined();
  });

  it('shows no hint in Breath or on the dawn screen', () => {
    const run = atCameraIntro();
    run.send({ kind: 'cameraLost' });
    for (const phase of ['breath', 'dawn'] as const) {
      const s: SessionState = { ...run.state, phase, activeMove: undefined };
      expect(toRenderState(s, 0).hint).toBeUndefined();
      // Even if the flag were left on, Breath and Dawn show none (D29).
      expect(toRenderState({ ...s, cameraStoppedNotice: true }, 0).hint).toBeUndefined();
    }
  });
});

describe('setup hints on framing and calibrating (R5.2, R5.6)', () => {
  function atFraming(): Run {
    const run = new Run();
    run.send({ kind: 'startSession' });
    run.send({ kind: 'acknowledgeNotice' });
    run.send({ kind: 'chooseMode', mode: 'camera' });
    run.send({ kind: 'cameraReady' });
    return run;
  }

  it('shows no hint without guidance', () => {
    expect(toRenderState(atFraming().state, 0).hint).toBeUndefined();
  });

  it('shows a guidance during framing and removes it when it clears', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    const r = toRenderState(run.state, 0);
    expect(r.screen).toBe('framing');
    expect(r.hint).toEqual({ kind: 'too-close', text: HINT_TEXTS['too-close'] });
    run.send({ kind: 'hintCleared', guidance: 'too-close' });
    expect(toRenderState(run.state, 0).hint).toBeUndefined();
  });

  it('picks by the D28 priority order, whatever the arrival order', () => {
    const run = atFraming();
    for (const guidance of [...HINT_PRIORITY].reverse()) run.send({ kind: 'hintShown', guidance });
    for (const kind of HINT_PRIORITY) {
      expect(toRenderState(run.state, 0).hint?.kind).toBe(kind);
      run.send({ kind: 'hintCleared', guidance: kind });
    }
    expect(toRenderState(run.state, 0).hint).toBeUndefined();
  });

  it('shows a guidance while calibrating and drops it once the routine starts', () => {
    const run = atFraming();
    run.send({ kind: 'bodyInView' });
    run.send({ kind: 'hintShown', guidance: 'low-visibility' });
    const r = toRenderState(run.state, 0);
    expect(r.screen).toBe('calibrating');
    expect(r.hint?.kind).toBe('low-visibility');
    run.send({ kind: 'calibrationOk' });
    expect(toRenderState(run.state, run.now).hint).toBeUndefined();
  });

  it('shows no hint on the mode choice after leaving framing', () => {
    const run = atFraming();
    run.send({ kind: 'hintShown', guidance: 'too-close' });
    run.send({ kind: 'cameraFailed', reason: 'camera-lost' });
    expect(toRenderState(run.state, 0).screen).toBe('modeChoice');
    expect(toRenderState(run.state, 0).hint).toBeUndefined();
  });
});
