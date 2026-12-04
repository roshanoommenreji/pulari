// Haunted story, task 2.6 (Requirements 6.1 to 6.3, Property 18): at dawn every ghost starts 700 ms after the
// one before in the order Yakshi, Odiyan, Chathan; a banished ghost dissolves, an escaped one retreats over
// 2.5 s with the single Escape_Caption.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GhostName } from './assets/storyMath';
import { CAPTION_SHOW_MS, CaptionQueue } from './captionQueue';
import type { Cue } from './cues';
import type { EffectsLevel } from './effectsLevel';
import type { GhostFate } from './ghostFates';
import {
  FLEE_MS,
  FLEE_STAGGER_MS,
  GhostReactions,
  RETREAT_DRIFT,
  RETREAT_MS,
  retreatCurve,
  retreatDirection,
  retreatMode,
} from './ghostReactions';
import type { ReactionContext } from './ghostReactions';
import { ESCAPE_CAPTION, GHOST_FLEE_CAPTIONS } from '../session/texts';

const ORDER: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];
const LEVELS: ReadonlyArray<EffectsLevel> = ['full', 'reduced', 'minimal', 'still'];
const present = { yakshi: 0.5, odiyan: 0.5, chathan: 0.5 };
const alphas = { yakshi: 0.4, odiyan: 0.4, chathan: 0.4 };
const dawnCues: ReadonlyArray<Cue> = [
  { kind: 'dawn' },
  { kind: 'ghostFlee', ghost: 'chathan' },
  { kind: 'ghostFlee', ghost: 'yakshi' },
  { kind: 'ghostFlee', ghost: 'odiyan' },
];

function ctx(fates: Record<GhostName, GhostFate>, level: EffectsLevel = 'full'): ReactionContext {
  return { nowMs: 1000, level, phase: 'dawn', presence: present, startAlpha: alphas, request: () => true, fates };
}

const fateArb = fc.constantFrom<GhostFate>('banished', 'escaped');
const fatesArb = fc.record({ yakshi: fateArb, odiyan: fateArb, chathan: fateArb });

describe('Property 18: escaped ghosts get the one Escape_Caption, staggered and ordered', () => {
  it('queues the Escape_Caption for escaped ghosts and the ghost line for banished ones, in order, 700 ms apart', () => {
    fc.assert(
      fc.property(fatesArb, (fates) => {
        const q = new CaptionQueue();
        q.enqueue(['chathan', 'yakshi', 'odiyan'], 1000, (g) => (fates[g] === 'escaped' ? 'escape' : 'banish'));
        const starts = q.starts();
        expect(starts.map((s) => s.ghost)).toEqual(ORDER);
        for (let i = 1; i < starts.length; i++) {
          expect((starts[i]?.startMs ?? 0) - (starts[i - 1]?.startMs ?? 0)).toBeGreaterThanOrEqual(FLEE_STAGGER_MS);
        }
        for (const s of starts) {
          const active = q.tick(s.startMs, () => true);
          expect(active?.ghost).toBe(s.ghost);
          expect(active?.kind).toBe(fates[s.ghost] === 'escaped' ? 'escape' : 'banish');
        }
      }),
    );
  });

  it('starts every ghost 700 ms after the one before in the order Yakshi, Odiyan, Chathan', () => {
    fc.assert(
      fc.property(fatesArb, fc.constantFrom(...LEVELS), (fates, level) => {
        const r = new GhostReactions();
        r.apply(dawnCues, ctx(fates, level));
        // Before its start a ghost keeps its dawn opacity; at its start it begins to move or fade.
        for (const [i, g] of ORDER.entries()) {
          const at = 1000 + i * FLEE_STAGGER_MS;
          expect(r.pose(g, at - 1).alpha).toBe(alphas[g]);
          expect(r.pose(g, at + 400).alpha).toBeLessThan(alphas[g]);
        }
      }),
    );
  });

  it('retreats an escaped ghost over RETREAT_MS and dissolves a banished one over FLEE_MS', () => {
    const r = new GhostReactions();
    r.apply(dawnCues, ctx({ yakshi: 'escaped', odiyan: 'banished', chathan: 'escaped' }));
    expect(r.pose('yakshi', 1000 + RETREAT_MS - 1).alpha ?? 0).toBeGreaterThan(0);
    expect(r.pose('yakshi', 1000 + RETREAT_MS).alpha).toBe(0);
    const o = 1000 + FLEE_STAGGER_MS;
    expect(r.pose('odiyan', o + FLEE_MS - 1).alpha ?? 0).toBeGreaterThanOrEqual(0);
    expect(r.pose('odiyan', o + FLEE_MS)).toMatchObject({ scale: 0, alpha: 0 });
    // The retreat does not shrink the ghost, and the dissolve does.
    expect(r.pose('yakshi', 1000 + 1000).scale).toBe(1);
    expect(r.pose('odiyan', o + 1000).scale).toBeLessThan(1);
  });

  it('drifts toward the nearest edge, smoothly, and only fades at the still level', () => {
    expect(retreatDirection('yakshi')).toBe(-1);
    expect(retreatDirection('chathan')).toBe(1);
    expect(RETREAT_DRIFT.still).toBe(0);
    fc.assert(
      fc.property(fc.constantFrom(...LEVELS), fc.constantFrom<-1 | 1>(-1, 1), (level, dir) => {
        const mode = retreatMode(level);
        let prev = retreatCurve(0, mode, dir);
        expect(Math.abs(prev.dx)).toBe(0);
        expect(prev.alphaMul).toBe(1);
        // At most 7.5 percent of the 1920 px scene per second, at 16 ms steps, and the opacity only falls.
        for (let t = 16; t <= RETREAT_MS + 16; t += 16) {
          const p = retreatCurve(t, mode, dir);
          expect(Math.abs(p.dx - prev.dx)).toBeLessThanOrEqual((144 * 16) / 1000 + 1e-9);
          expect(p.alphaMul).toBeLessThanOrEqual(prev.alphaMul);
          if (level === 'still') expect(Math.abs(p.dx)).toBe(0);
          prev = p;
        }
        expect(prev.alphaMul).toBe(0);
      }),
    );
  });

  it('uses one Escape_Caption text that differs from every banish line', () => {
    expect(ESCAPE_CAPTION).toBe('Tomorrow night, then.');
    for (const g of ORDER) expect(GHOST_FLEE_CAPTIONS[g]).not.toBe(ESCAPE_CAPTION);
    expect(CAPTION_SHOW_MS).toBeGreaterThanOrEqual(FLEE_STAGGER_MS);
  });
});
