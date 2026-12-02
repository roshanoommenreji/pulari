// Feature: haunted-ui-and-audio, Property 2: At most one flee per ghost, exactly one dawn per session
// **Validates: Requirements 6.8**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cues } from '../../src/game/cues';
import type { Cue } from '../../src/game/cues';
import { toRenderState } from '../../src/session/renderState';
import type { RenderState } from '../../src/session/renderState';
import { dispatch } from '../../src/session/sessionMachine';
import type { SessionState } from '../../src/session/types';
import { driveSession, sessionPlanArb } from '../generators/session';

/** Step spacing for the render clock. Any value works: the counts do not depend on it. */
const STEP_MS = 1000;

function render(states: ReadonlyArray<SessionState>, offset = 0): RenderState[] {
  return states.map((s, i) => toRenderState(s, (offset + i) * STEP_MS));
}

/** Every Cue from consecutive pairs of a published sequence. */
function cuesOver(seq: ReadonlyArray<RenderState>): Cue[] {
  const out: Cue[] = [];
  for (let i = 1; i < seq.length; i += 1) {
    const prev = seq[i - 1];
    const next = seq[i];
    if (prev === undefined || next === undefined) continue;
    out.push(...cues(prev, next));
  }
  return out;
}

function fleeCounts(all: ReadonlyArray<Cue>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of all) if (c.kind === 'ghostFlee') counts.set(c.ghost, (counts.get(c.ghost) ?? 0) + 1);
  return counts;
}

function expectAtMostOneFlee(all: ReadonlyArray<Cue>): void {
  for (const n of fleeCounts(all).values()) expect(n).toBeLessThanOrEqual(1);
}

function count(all: ReadonlyArray<Cue>, kind: Cue['kind']): number {
  return all.filter((c) => c.kind === kind).length;
}

describe('Property 2: at most one flee per ghost, exactly one dawn per session', () => {
  it('a session that reaches dawn gives exactly one dawn Cue and at most one flee per ghost', () => {
    fc.assert(
      fc.property(sessionPlanArb, (plan) => {
        const run = driveSession(plan);
        fc.pre(run.reachedDawn);
        const all = cuesOver(render(run.states));
        expect(count(all, 'dawn')).toBe(1);
        expectAtMostOneFlee(all);
      }),
    );
  });

  it('a Stop at a random step gives no dawn and no further flee afterwards', () => {
    fc.assert(
      fc.property(sessionPlanArb, fc.nat(), (plan, pick) => {
        const run = driveSession(plan);
        const k = pick % run.states.length;
        const before = run.states.slice(0, k + 1);
        const at = before[k];
        if (at === undefined) throw new Error('no state at the stop step');
        const stopped = dispatch(at, { kind: 'stop' }, 10_000_000);
        // The tail: the stopped state, then a few quiet ticks on the title screen.
        const tail: SessionState[] = [stopped];
        for (let i = 1; i <= 3; i += 1) {
          const last = tail[tail.length - 1];
          if (last === undefined) break;
          tail.push(dispatch(last, { kind: 'tick' }, 10_000_000 + i * 10_000));
        }
        const head = cuesOver(render(before));
        const bridge = render([at, ...tail], k);
        const after = cuesOver(bridge);

        // Before the Stop: the usual bounds, and at most one dawn.
        expectAtMostOneFlee(head);
        expect(count(head, 'dawn')).toBeLessThanOrEqual(1);
        // From the Stop on: no dawn and no flee.
        expect(count(after, 'dawn')).toBe(0);
        expect(count(after, 'ghostFlee')).toBe(0);
        // Over the whole sequence the per-ghost flee bound still holds.
        expectAtMostOneFlee([...head, ...after]);
      }),
    );
  });

  it('after Continue the second session counts again from zero', () => {
    fc.assert(
      fc.property(sessionPlanArb, sessionPlanArb, (planA, planB) => {
        const a = driveSession(planA);
        const b = driveSession(planB);
        fc.pre(a.reachedDawn && b.reachedDawn);
        const lastA = a.states[a.states.length - 1];
        if (lastA === undefined) throw new Error('no final state');
        const title = dispatch(lastA, { kind: 'continueToTitle' }, 20_000_000);
        expect(title.phase).toBe('title');

        const first = render(a.states);
        const second = render([title, ...b.states.slice(1)], first.length);
        const cuesA = cuesOver(first);
        const cuesB = cuesOver(second);
        const reset = cues(first[first.length - 1] as RenderState, second[0] as RenderState);

        expect(reset).toEqual([{ kind: 'sessionReset' }]);
        expect(count(cuesA, 'dawn')).toBe(1);
        expect(count(cuesB, 'dawn')).toBe(1);
        expectAtMostOneFlee(cuesA);
        expectAtMostOneFlee(cuesB);
      }),
    );
  });
});
