/**
 * Flash limit (haunted-ui-and-audio, Requirements 16.3 and 16.4).
 * The combined check feeds the Cue vocabulary through `cues()` and the shared
 * flash limiter (task 2.1).
 */
import { describe, expect, it } from 'vitest';
import { BREATH_MS } from '../session/constants';
import type { RenderState, StoryState } from '../session/renderState';
import { cueFlashes } from './cueFlashes';
import { CUE_KINDS, cues } from './cues';
import type { Cue, CueKind } from './cues';
import { moveRender, state } from './cues.testSupport';
import { EFFECTS_LEVELS, particleCap } from './effectsLevel';
import { fireflyBudget } from './fireflies';
import { FLASH_CHANGE_PCT, FLASH_EFFECTS, MAX_FLASHES_PER_SECOND, flashRate, isFlash } from './flashBudget';
import { createFlashLimiter } from './flashLimiter';

/** The most events inside any window of `windowMs` (start inclusive, end exclusive). */
function maxInWindow(timesMs: readonly number[], windowMs: number): number {
  const sorted = [...timesMs].sort((a, b) => a - b);
  let best = 0;
  let from = 0;
  for (let to = 0; to < sorted.length; to++) {
    while ((sorted[to] ?? 0) - (sorted[from] ?? 0) >= windowMs) from++;
    best = Math.max(best, to - from + 1);
  }
  return best;
}

/** Event times of one effect repeating at its fastest rate for `seconds`. */
function atRate(ratePerSecond: number, seconds: number): number[] {
  if (ratePerSecond <= 0) return [];
  const gap = 1000 / ratePerSecond;
  const out: number[] = [];
  for (let t = 0; t < seconds * 1000; t += gap) out.push(t);
  return out;
}

describe('flash limit, per effect (16.3)', () => {
  it('the thresholds are the ones in the requirement', () => {
    expect(FLASH_CHANGE_PCT).toBe(10);
    expect(MAX_FLASHES_PER_SECOND).toBe(3);
  });

  it('lists each effect once, with a rate at every level', () => {
    expect(new Set(FLASH_EFFECTS.map((e) => e.id)).size).toBe(FLASH_EFFECTS.length);
    for (const effect of FLASH_EFFECTS) {
      for (const level of EFFECTS_LEVELS) {
        expect(Number.isFinite(effect.ratePerSecond[level])).toBe(true);
        expect(effect.ratePerSecond[level]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('every effect that changes brightness by more than 10% flashes at most 3 times per second at every level', () => {
    for (const effect of FLASH_EFFECTS.filter(isFlash)) {
      for (const level of EFFECTS_LEVELS) {
        expect(flashRate(effect, level), `${effect.id} at ${level}`).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
      }
    }
  });

  it('an effect of 10% or less does not count as a flash, whatever its rate', () => {
    const lamp = FLASH_EFFECTS.find((e) => e.id === 'lampFlicker');
    expect(lamp).toBeDefined();
    if (!lamp) return;
    expect(isFlash(lamp)).toBe(false);
    expect(flashRate(lamp, 'full')).toBe(0);
  });

  it('at the fastest rate, no 1 s window holds more than 3 starts of one effect', () => {
    for (const effect of FLASH_EFFECTS) {
      for (const level of EFFECTS_LEVELS) {
        const times = atRate(flashRate(effect, level), 10);
        expect(maxInWindow(times, 1000), `${effect.id} at ${level}`).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
      }
    }
  });
});

describe('flash limit, fireflies together (16.3, design A19)', () => {
  it('the fireflies add no flash starts at any level, so the shared budget is untouched', () => {
    const row = FLASH_EFFECTS.find((e) => e.id === 'fireflyGlow');
    expect(row).toBeDefined();
    if (!row) return;
    expect(isFlash(row)).toBe(false);
    for (const level of EFFECTS_LEVELS) {
      const together = fireflyBudget(level) * flashRate(row, level);
      expect(together, level).toBe(0);
    }
  });
});

describe('flash limit, still level and Reduced_Motion (16.2)', () => {
  it('the still level has no shaking, flickering or twinkling, and no particles', () => {
    for (const id of ['ghostFlinch', 'lampFlicker', 'starTwinkle']) {
      const effect = FLASH_EFFECTS.find((e) => e.id === id);
      expect(effect, id).toBeDefined();
      if (effect) expect(effect.ratePerSecond.still, id).toBe(0);
    }
    expect(particleCap('still')).toBe(0);
  });

  it('only gentle one-off fades remain at the still level, each within the limit', () => {
    const remaining = FLASH_EFFECTS.filter((e) => isFlash(e) && e.ratePerSecond.still > 0).map((e) => e.id);
    expect(remaining).toEqual(['captionAppear', 'ghostDissolve', 'dawnGlowSwell']);
    for (const effect of FLASH_EFFECTS) {
      expect(flashRate(effect, 'still')).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    }
  });

  it('never runs faster at a calmer level', () => {
    for (const effect of FLASH_EFFECTS) {
      for (let i = 1; i < EFFECTS_LEVELS.length; i++) {
        const richerLevel = EFFECTS_LEVELS[i - 1];
        const calmerLevel = EFFECTS_LEVELS[i];
        if (!richerLevel || !calmerLevel) throw new Error('level missing');
        expect(effect.ratePerSecond[calmerLevel], `${effect.id} at ${calmerLevel}`).toBeLessThanOrEqual(
          effect.ratePerSecond[richerLevel],
        );
      }
    }
  });
});

describe('flash limit, window helper', () => {
  it('counts the densest 1 s window', () => {
    expect(maxInWindow([0, 300, 600, 900, 1000], 1000)).toBe(4);
    expect(maxInWindow([0, 1000, 2000], 1000)).toBe(1);
    expect(maxInWindow([], 1000)).toBe(0);
  });
});

interface Step {
  readonly t: number;
  readonly state: RenderState;
}

interface Outcome {
  readonly seen: Set<CueKind>;
  readonly requested: number[];
  readonly granted: number[];
  readonly gentle: number;
}

/** Feed a timeline through cues(), map each Cue to flash effects, and ask a shared limiter. */
function simulate(steps: readonly Step[]): Outcome {
  const limiter = createFlashLimiter();
  const seen = new Set<CueKind>();
  const requested: number[] = [];
  const granted: number[] = [];
  let gentle = 0;
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1];
    const next = steps[i];
    if (!prev || !next) continue;
    const present = next.state.story.ghosts.filter((g) => g.presence > 0).length;
    for (const cue of cues(prev.state, next.state)) {
      seen.add(cue.kind);
      for (const id of cueFlashes(cue, present)) {
        const effect = FLASH_EFFECTS.find((e) => e.id === id);
        expect(effect, id).toBeDefined();
        if (!effect || !isFlash(effect)) continue;
        requested.push(next.t);
        if (limiter.request(next.t)) granted.push(next.t);
        else gentle++;
      }
    }
  }
  return { seen, requested, granted, gentle };
}

const GHOST_IDS = ['yakshi', 'odiyan', 'chathan'] as const;
const presenceOf = (p: readonly number[]): StoryState['ghosts'] =>
  GHOST_IDS.map((id, i) => ({ id, presence: p[i] ?? 0 }));

/** Reps every 400 ms (the detector minimum); each rep lowers the next ghost by `drop`. */
function repTimeline(reps: number, drop: number, startAt: number): Step[] {
  const p = [1, 1, 1];
  const out: Step[] = [];
  for (let n = 0; n <= reps; n++) {
    const i = (n - 1) % 3;
    if (n > 0) p[i] = Math.max(0, (p[i] ?? 0) - drop);
    out.push({
      t: startAt + n * 400,
      state: state({
        move: moveRender({ reps: { done: n, target: reps } }),
        story: { sunHeight: 0, ghosts: presenceOf(p), phase: 'kalari' },
      }),
    });
  }
  return out;
}

/** A hold: one tick per second, three ghosts present. */
function holdTimeline(seconds: number, startAt: number, phase: StoryState['phase'] = 'yoga'): Step[] {
  const out: Step[] = [];
  for (let s = 0; s <= seconds; s++) {
    out.push({
      t: startAt + s * 1000,
      state: state({
        move: moveRender({ moveId: 'vrikshasana', reps: undefined, side: 'left', hold: { heldMs: s * 1000, targetMs: 99000 } }),
        story: { sunHeight: 0.3, ghosts: presenceOf([0.9, 0.9, 0.9]), phase },
      }),
    });
  }
  return out;
}

describe('flash limit, combined over the Cue vocabulary (16.4)', () => {
  // Reps at the 400 ms minimum, small drops so all three ghosts stay present and flinch.
  const slowDrop = repTimeline(40, 0.01, 0);
  // Reps with big drops: the busiest rep cadence (a ghost no longer flees mid-routine, only at dawn).
  const fastFlee = repTimeline(9, 0.34, 0);
  // Reps followed straight by hold ticks, then dawn with three ghosts still present.
  const mixed: Step[] = [
    ...repTimeline(10, 0.01, 0),
    ...holdTimeline(10, 4400, 'yoga').slice(1),
    {
      t: 14400,
      state: state({
        screen: 'dawn',
        move: undefined,
        story: { sunHeight: 1, ghosts: presenceOf([0, 0, 0]), phase: 'dawn' },
      }),
    },
  ];

  it('without a shared limiter the per-effect cadence can exceed 3 in a second (why the limiter exists)', () => {
    const worst = Math.max(...[slowDrop, fastFlee, mixed].map((s) => maxInWindow(simulate(s).requested, 1000)));
    expect(worst).toBeGreaterThan(MAX_FLASHES_PER_SECOND);
  });

  it('with the shared limiter, no 1 s window holds more than 3 flash starts system-wide', () => {
    for (const steps of [slowDrop, fastFlee, mixed]) {
      const out = simulate(steps);
      expect(maxInWindow(out.granted, 1000)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
      expect(out.granted.length + out.gentle).toBe(out.requested.length);
    }
    expect(simulate(mixed).gentle).toBeGreaterThan(0);
  });

  it('three ghosts leaving at dawn ask for 7 flashes at one instant and get 3', () => {
    const before = state({
      screen: 'breath',
      move: undefined,
      breath: { remainingS: 1, progressFraction: 0.99 },
      story: { sunHeight: 0.9, ghosts: presenceOf([0.2, 0.2, 0.2]), phase: 'breath' },
    });
    const dawn = state({
      screen: 'dawn',
      move: undefined,
      story: { sunHeight: 1, ghosts: presenceOf([0, 0, 0]), phase: 'dawn' },
    });
    const out = simulate([
      { t: 0, state: before },
      { t: 100, state: dawn },
    ]);
    expect(out.requested).toHaveLength(7);
    expect(out.granted).toHaveLength(3);
  });

  it('every Cue kind is fed through the check, and only four kinds ask for flashes', () => {
    const breathAt = (ms: number): RenderState =>
      state({
        screen: 'breath',
        move: undefined,
        breath: { remainingS: 1, progressFraction: ms / BREATH_MS },
        // Ghosts are drawn at the 0.3 floor until dawn, so the dawn is where every ghostFlee comes
        // from (haunted-story Requirement 4.8, 4.9). It was [0, 0, 0] when ghosts could flee mid-routine.
        story: { sunHeight: 0.9, ghosts: presenceOf([0.3, 0.3, 0.3]), phase: 'breath' },
      });
    const sided = (index: number, side: 'left' | 'right'): RenderState =>
      state({
        move: moveRender({ moveId: 'vrikshasana', position: { index, of: 9 }, reps: undefined, side, hold: { heldMs: 0, targetMs: 99000 } }),
        story: { sunHeight: 0.3, ghosts: presenceOf([1, 1, 1]), phase: 'yoga' },
      });
    const title = state({ screen: 'title', move: undefined, story: { sunHeight: 0, ghosts: presenceOf([1, 1, 1]), phase: 'kalari' } });
    const timeline: Step[] = [
      ...fastFlee,
      { t: 5000, state: sided(3, 'left') },
      { t: 5100, state: sided(3, 'right') },
      { t: 5200, state: sided(4, 'right') },
      ...holdTimeline(2, 5300),
      { t: 8000, state: breathAt(0) },
      { t: 12000, state: breathAt(4000) },
      { t: 22000, state: breathAt(10000) },
      ...mixed.slice(-1).map((s) => ({ t: 30000, state: s.state })),
      { t: 31000, state: title },
    ];
    const out = simulate(timeline);
    expect([...out.seen].sort()).toEqual([...CUE_KINDS].sort());
    expect(maxInWindow(out.granted, 1000)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    for (const kind of ['sessionReset', 'sideChange', 'moveComplete', 'phaseChange', 'breathIn', 'breathOut'] as const) {
      expect(cueFlashes({ kind } as Cue, 3), kind).toEqual([]);
    }
  });
});

describe('flash limiter', () => {
  it('grants 3 starts, refuses the 4th, and grants again once the first is 1 s old', () => {
    const limiter = createFlashLimiter();
    expect([0, 100, 200, 300].map((t) => limiter.request(t))).toEqual([true, true, true, false]);
    expect(limiter.request(999)).toBe(false);
    expect(limiter.request(1000)).toBe(true);
  });

  it('a refused request is not counted', () => {
    const limiter = createFlashLimiter();
    for (const t of [0, 0, 0, 10, 20]) limiter.request(t);
    expect(limiter.request(1000)).toBe(true);
    expect(limiter.request(1010)).toBe(true);
    expect(limiter.request(1020)).toBe(true);
    expect(limiter.request(1030)).toBe(false);
  });
});
