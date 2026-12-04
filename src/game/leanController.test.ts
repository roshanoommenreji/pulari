/** The Lean_In controller (haunted-story task 2.4; Requirements 5.1 to 5.6, 5.10, 5.12, 5.13, 5.15). */
import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import type { MoveRenderSubState, RenderState } from '../session/renderState';
import { moveRender, state } from './cues.testSupport';
import { LEAN_MAX_STEP_MS, LeanController, NO_LEAN, houseLampAlpha, leanImageFit, ghostOfMove } from './leanController';
import { LEAN_DRONE_MAX_DB, LEAN_EASE_BACK_MS, LEAN_LAMP_FLICKER_MAX_PCT, LEAN_WAIT_MS } from './leanIn';
import type { EffectsLevel } from './effectsLevel';
import { GHOST_BOXES, leanGhostBox } from './assets/storyMath';
import { FLASH_EFFECTS, isFlash } from './flashBudget';
import { leanGainFactor } from './audio/audioEngine';
import { NIGHT_AMBIENCE, MAX_CUE_PEAK } from './audio/voices';
import { VOICE_BUDGET } from './audio/mix';

interface Opts {
  moveId?: MoveId;
  sub?: MoveRenderSubState;
  reps?: number;
  heldMs?: number;
  fraction?: number;
  mode?: 'camera' | 'keyboard';
}

function at(o: Opts = {}): RenderState {
  const hold = o.heldMs === undefined ? undefined : { heldMs: o.heldMs, targetMs: 10000 };
  return state({
    mode: o.mode ?? 'camera',
    move: moveRender({
      moveId: o.moveId ?? 'gaja-vadivu',
      subState: o.sub ?? 'playing',
      reps: hold === undefined ? { done: o.reps ?? 0, target: 5 } : undefined,
      hold,
      progressFraction: o.fraction ?? 0,
    }),
  });
}

function make(level: EffectsLevel = 'full') {
  const begins: Array<[string, MoveId, boolean]> = [];
  const c = new LeanController({ effects: () => level, onLeanBegin: (g, m, b) => void begins.push([g, m, b]) });
  let now = 0;
  const step = (s: RenderState, ms = 100) => {
    now += ms;
    return c.update(s, now);
  };
  /** Runs `ms` of the same state in 100 ms steps. */
  const run = (s: RenderState, ms: number) => {
    let v = NO_LEAN;
    for (let t = 0; t < ms; t += 100) v = step(s);
    return v;
  };
  return { c, begins, step, run };
}

describe('LeanController gating by step (R5.12)', () => {
  it('leans on the playing step after the wait, in camera mode', () => {
    const t = make();
    t.step(at());
    expect(t.run(at(), LEAN_WAIT_MS).pose.growth).toBe(0);
    const v = t.run(at(), 3000);
    expect(v.ghost).toBe('yakshi');
    expect(v.pose.growth).toBeGreaterThan(0);
  });

  it('leans on the hinted step as well', () => {
    const t = make();
    t.step(at({ sub: 'hinted' }));
    expect(t.run(at({ sub: 'hinted' }), LEAN_WAIT_MS + 3000).pose.growth).toBeGreaterThan(0);
  });

  it('never starts on the intro, get-ready, recalibrating or offer steps, nor on breath or dawn', () => {
    for (const sub of ['intro', 'getReady', 'recalibrating', 'offer'] as const) {
      const t = make();
      expect(t.run(at({ sub }), 30000), sub).toEqual(NO_LEAN);
      expect(t.begins).toEqual([]);
    }
    for (const screen of ['breath', 'dawn'] as const) {
      const t = make();
      expect(t.run(state({ screen, move: undefined }), 30000), screen).toEqual(NO_LEAN);
    }
  });

  it('eases back to rest over 1.5 s when the step changes to a non-lean step, and stays at rest', () => {
    for (const sub of ['intro', 'offer', 'recalibrating', 'getReady'] as const) {
      const t = make();
      t.step(at());
      const leaning = t.run(at(), LEAN_WAIT_MS + 4000);
      expect(leaning.pose.growth).toBeGreaterThan(0);
      let last = leaning.pose.growth;
      const eased = [];
      for (let ms = 100; ms <= LEAN_EASE_BACK_MS; ms += 100) {
        const v = t.step(at({ sub }));
        eased.push(v.pose.growth);
        expect(v.pose.growth, `${sub} at ${ms}`).toBeLessThanOrEqual(last + 1e-12);
        last = v.pose.growth;
      }
      expect(eased[0]).toBeGreaterThan(0);
      expect(eased.at(-1)).toBe(0);
      expect(t.step(at({ sub })).pose.growth).toBe(0);
    }
  });

  it('eases back when the screen changes to breath', () => {
    const t = make();
    t.step(at());
    t.run(at(), LEAN_WAIT_MS + 4000);
    const breath = state({ screen: 'breath', move: undefined });
    expect(t.step(breath).pose.growth).toBeGreaterThan(0);
    expect(t.run(breath, LEAN_EASE_BACK_MS + 100).pose.growth).toBe(0);
  });

  it('works in keyboard mode', () => {
    const t = make();
    t.step(at({ mode: 'keyboard' }));
    expect(t.run(at({ mode: 'keyboard' }), LEAN_WAIT_MS + 4000).pose.growth).toBeGreaterThan(0);
  });

  it('a state with no mode does not lean', () => {
    const t = make();
    const s = { ...at(), mode: undefined };
    expect(t.run(s, 20000)).toEqual(NO_LEAN);
  });
});

describe('LeanController Progress_Events (R5.2)', () => {
  it('a counted rep eases the ghost back and restarts the wait', () => {
    const t = make();
    t.step(at());
    t.run(at(), LEAN_WAIT_MS + 4000);
    t.step(at({ reps: 1, fraction: 0.2 }));
    expect(t.run(at({ reps: 1, fraction: 0.2 }), LEAN_EASE_BACK_MS + 100).pose.growth).toBe(0);
    // The wait starts again: nothing before Lean_Wait, a lean after it.
    expect(t.run(at({ reps: 1, fraction: 0.2 }), LEAN_WAIT_MS - 2000).pose.growth).toBe(0);
    expect(t.run(at({ reps: 1, fraction: 0.2 }), 6000).pose.growth).toBeGreaterThan(0);
  });

  it('a held second counts as a Progress_Event', () => {
    const t = make();
    const hold = (ms: number, f: number) => at({ moveId: 'pranamasana', heldMs: ms, fraction: f });
    t.step(hold(0, 0));
    t.run(hold(0, 0), LEAN_WAIT_MS + 4000);
    expect(t.step(hold(0, 0)).pose.growth).toBeGreaterThan(0);
    const after = t.step(hold(1000, 0.1));
    expect(after.pose.growth).toBeGreaterThan(0); // starts easing, not yet at rest
    expect(t.run(hold(1000, 0.1), LEAN_EASE_BACK_MS + 100).pose.growth).toBe(0);
    // A held second every second keeps the ghost away for as long as it goes on.
    let ms = 1000;
    for (let s = 0; s < 40; s++) {
      ms += 1000;
      const v = t.run(hold(ms, 0.1 + s / 100), 1000);
      expect(v.pose.growth).toBe(0);
    }
  });

  it('a completed side (held time starts again, fraction goes up) counts as a Progress_Event', () => {
    const t = make();
    const side = (ms: number, f: number) => at({ moveId: 'vrikshasana', heldMs: ms, fraction: f });
    t.step(side(9000, 0.45));
    t.run(side(9000, 0.45), LEAN_WAIT_MS + 13000);
    expect(t.step(side(9000, 0.45)).pose.growth).toBeGreaterThan(0);
    t.step(side(0, 0.5));
    expect(t.run(side(0, 0.5), LEAN_EASE_BACK_MS + 100).pose.growth).toBe(0);
  });

  it('a change of target that lowers the fraction is not a Progress_Event', () => {
    const t = make();
    t.step(at({ reps: 2, fraction: 0.8 }));
    t.run(at({ reps: 2, fraction: 0.8 }), LEAN_WAIT_MS + 4000);
    const v = t.step(at({ reps: 2, fraction: 0.4 }));
    expect(v.pose.growth).toBeGreaterThan(0);
  });

  it('the lean stays inside 0..1 of its poses whatever happens', () => {
    const t = make();
    const v = t.run(at(), 60000);
    expect(v.pose.droneDb).toBeLessThanOrEqual(LEAN_DRONE_MAX_DB);
    expect(v.pose.lampFlickerPct).toBeLessThanOrEqual(LEAN_LAMP_FLICKER_MAX_PCT);
  });
});

describe('LeanController onLeanBegin (R5.5, R5.10)', () => {
  it('fires once per move, when the lean first shows, with the ghost of the move', () => {
    const t = make();
    t.step(at());
    t.run(at(), LEAN_WAIT_MS);
    expect(t.begins).toEqual([]);
    t.run(at(), 500);
    expect(t.begins).toEqual([['yakshi', 'gaja-vadivu', false]]);
    // Progress, then a second lean on the same move: no second begin.
    t.step(at({ reps: 1, fraction: 0.2 }));
    t.run(at({ reps: 1, fraction: 0.2 }), LEAN_EASE_BACK_MS + LEAN_WAIT_MS + 3000);
    expect(t.begins).toHaveLength(1);
    // The next move of another ghost begins its own.
    t.run(at({ moveId: 'side-dodge', sub: 'intro' }), 2000);
    t.step(at({ moveId: 'side-dodge' }));
    t.run(at({ moveId: 'side-dodge' }), LEAN_WAIT_MS + 1000);
    expect(t.begins).toEqual([
      ['yakshi', 'gaja-vadivu', false],
      ['odiyan', 'side-dodge', false],
    ]);
  });

  it('marks a Balance_Hold, which runs at half speed', () => {
    const t = make();
    t.step(at({ moveId: 'vrikshasana', heldMs: 0 }));
    t.run(at({ moveId: 'vrikshasana', heldMs: 0 }), LEAN_WAIT_MS + 1000);
    expect(t.begins).toEqual([['chathan', 'vrikshasana', true]]);
  });

  it('does not fire on the lean-free steps', () => {
    const t = make();
    t.run(at({ sub: 'intro' }), 60000);
    t.run(at({ sub: 'offer' }), 60000);
    expect(t.begins).toEqual([]);
  });
});

describe('LeanController reset and clock (R5.12, Stop/Esc)', () => {
  it('the title screen (Stop, Esc) puts everything at rest at once, and a new session leans afresh', () => {
    const t = make();
    t.step(at());
    t.run(at(), LEAN_WAIT_MS + 4000);
    expect(t.step(state({ screen: 'title', move: undefined }))).toEqual(NO_LEAN);
    expect(t.run(at(), 2000).pose.growth).toBe(0);
    t.run(at(), LEAN_WAIT_MS + 1000);
    expect(t.begins).toHaveLength(2); // the one-per-move memory was cleared too
  });

  it('reset() does the same', () => {
    const t = make();
    t.step(at());
    t.run(at(), LEAN_WAIT_MS + 4000);
    t.c.reset();
    expect(t.step(at()).pose.growth).toBe(0);
  });

  it('a long gap (hidden tab) counts as at most LEAN_MAX_STEP_MS', () => {
    const t = make();
    t.step(at());
    const v = t.step(at(), 10 * 60 * 1000);
    expect(v.pose.growth).toBe(0);
    expect(LEAN_MAX_STEP_MS).toBeLessThan(LEAN_WAIT_MS);
  });
});

describe('Lean_In and the effects level (R5.11)', () => {
  it('at the still level the ghost does not grow or move, and the lamps do not flicker', () => {
    const t = make('still');
    t.step(at());
    const v = t.run(at(), LEAN_WAIT_MS + 8000);
    expect(v.pose.growth).toBe(0);
    expect(v.pose.shiftFraction).toBe(0);
    expect(v.pose.lampFlickerPct).toBe(0);
    expect(v.pose.opacityMul).toBeLessThan(1);
    expect(v.pose.opacityMul).toBeGreaterThanOrEqual(0.9);
  });
});

describe('ghostOfMove', () => {
  it('follows GHOST_GROUPS', () => {
    expect(ghostOfMove('gaja-vadivu')).toBe('yakshi');
    expect(ghostOfMove('hasta-uttanasana')).toBe('odiyan');
    expect(ghostOfMove('vrikshasana')).toBe('chathan');
  });
});

describe('house-lamp flicker (R5.4, cuttable)', () => {
  it('is off at 0 and never above the cap', () => {
    expect(houseLampAlpha(0, 1234)).toBe(0);
    for (let ms = 0; ms < 5000; ms += 50) {
      expect(houseLampAlpha(50, ms)).toBeLessThanOrEqual(LEAN_LAMP_FLICKER_MAX_PCT / 100);
    }
  });

  it('changes only on a 500 ms tick: at most 2 changes per second, each at most 10%', () => {
    const changes: number[] = [];
    let prev = houseLampAlpha(10, 0);
    for (let ms = 1; ms < 10000; ms++) {
      const a = houseLampAlpha(10, ms);
      if (a !== prev) {
        changes.push(ms);
        expect(Math.abs(a - prev)).toBeLessThanOrEqual(0.1 + 1e-12);
        prev = a;
      }
    }
    for (let i = 1; i < changes.length; i++) expect(changes[i]! - changes[i - 1]!).toBeGreaterThanOrEqual(500);
  });

  it('has a flash-budget row that is not a flash, at most 2 steps a second, and off at the still level', () => {
    const row = FLASH_EFFECTS.find((e) => e.id === 'leanLampFlicker');
    expect(row).toBeDefined();
    if (!row) return;
    expect(isFlash(row)).toBe(false);
    expect(row.maxChangePct).toBeLessThanOrEqual(LEAN_LAMP_FLICKER_MAX_PCT);
    expect(row.ratePerSecond.full).toBe(2);
    expect(row.ratePerSecond.still).toBe(0);
  });
});

describe('leanImageFit', () => {
  it('draws the image over exactly the leaned box for each ghost', () => {
    for (const g of ['yakshi', 'odiyan', 'chathan'] as const) {
      const rest = GHOST_BOXES[g];
      const box = leanGhostBox(g, { growth: 0.1, shiftFraction: 0.02 });
      const anchor = (rest.x0 + rest.x1) / 2 + 12;
      const fit = leanImageFit(rest, anchor, box, 0.1);
      expect(fit.scale).toBeCloseTo(1.1, 9);
      // The image's anchor x moves as the box does: its offset from the box centre grows by the scale.
      const restCx = (rest.x0 + rest.x1) / 2;
      const leanCx = (box.x0 + box.x1) / 2;
      expect(anchor + fit.dx - leanCx).toBeCloseTo(1.1 * (anchor - restCx), 9);
    }
    expect(leanImageFit(GHOST_BOXES.yakshi, 300, GHOST_BOXES.yakshi, 0)).toEqual({ scale: 1, dx: 0 });
  });
});

describe('drone rise (R5.3)', () => {
  it('3 dB is a gain factor of about 1.41, and the raised night drone stays within the Voice_Budget', () => {
    expect(leanGainFactor(0)).toBe(1);
    expect(leanGainFactor(LEAN_DRONE_MAX_DB)).toBeCloseTo(1.4125, 3);
    const raised = NIGHT_AMBIENCE.peakGain * leanGainFactor(LEAN_DRONE_MAX_DB);
    expect(raised).toBeLessThanOrEqual(MAX_CUE_PEAK);
    // The raised drone plus two of the loudest cue voices still fits the budget.
    expect(raised + 2 * MAX_CUE_PEAK).toBeLessThanOrEqual(VOICE_BUDGET);
  });
});
