/**
 * Acceptance tests: replay every recorded fixture in `fixtures/poses/*.json`
 * and assert the exact expectation stored in the file (Requirement 22).
 *
 * Missing fixtures skip with a printed message and never fail the run (22.5).
 * A fixture that fails to parse fails with the file name (22.10). Calibration
 * failure fails with the file name (22.12). Runs in Node only (22.9).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_MOVES } from '../../src/detector/detector';
import { parseFixture } from '../../src/detector/fixture';
import type { Fixture, FixtureExpected } from '../../src/detector/fixture';
import type { DetectorEvent, GuidanceKind, MoveId } from '../../src/detector/types';
import { isCrossedArms, isFootOnKnee, isIncompleteOrJittery, isNoHold } from '../helpers/classify';
import { replayFixture } from '../helpers/replayer';

const POSES_DIR = fileURLToPath(new URL('../../fixtures/poses/', import.meta.url));

const ALL_MOVES: readonly MoveId[] = [
  'gaja-vadivu',
  'ashva-vadivu',
  'kalari-leg-swing',
  'side-dodge',
  'pranamasana',
  'hasta-uttanasana',
  'standing-forward-bend',
  'virabhadrasana-ii',
  'vrikshasana',
];

const ALL_GUIDANCE: readonly GuidanceKind[] = [
  'body-not-in-view',
  'too-close',
  'low-visibility',
  'keep-feet-grounded',
  'foot-near-knee',
];

type Loaded = { file: string; fixture: Fixture } | { file: string; error: string };

function loadAll(): Loaded[] {
  return readdirSync(POSES_DIR)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort()
    .map((file): Loaded => {
      const parsed = parseFixture(readFileSync(join(POSES_DIR, file), 'utf8'));
      return parsed.ok
        ? { file, fixture: parsed.fixture }
        : { file, error: `${parsed.error.field}: ${parsed.error.message}` };
    });
}

const loaded = loadAll();
const fixtures = loaded.flatMap((l) => ('fixture' in l ? [l] : []));

function isSupported(moveId: MoveId): boolean {
  return SUPPORTED_MOVES.includes(moveId);
}

function count(events: readonly DetectorEvent[], type: DetectorEvent['type']): number {
  return events.filter((e) => e.type === type).length;
}

/** The last hold-complete or hold-broken event decides the hold outcome. */
function holdOutcome(events: readonly DetectorEvent[]): 'complete' | 'broken' | 'none' {
  for (let i = events.length - 1; i >= 0; i--) {
    const type = events[i]?.type;
    if (type === 'hold-complete') return 'complete';
    if (type === 'hold-broken') return 'broken';
  }
  return 'none';
}

function guidanceKinds(expected: FixtureExpected): GuidanceKind[] {
  return expected.kind === 'guidance' ? expected.events.map((e) => e.kind) : [];
}

// ---------------------------------------------------------------------------
// One acceptance test per recorded fixture (22.4)
// ---------------------------------------------------------------------------

if (loaded.length > 0) {
  describe.each(loaded.map((l) => [l.file, l] as const))('fixture %s', (file, entry) => {
    it('parses', () => {
      if ('error' in entry) throw new Error(`${file} failed to parse. ${entry.error}`);
    });

    if (!('fixture' in entry)) return;
    const { fixture } = entry;

    if (!isSupported(fixture.moveId)) {
      const message = `${file}: ${fixture.moveId} is not implemented yet`;
      console.info(`[fixtures] SKIP ${message}`);
      it.skip(`replays (${message})`, () => undefined);
      return;
    }

    it('replays with the expected result', () => {
      const { events, moveEvents } = replayFixture(fixture, file);
      const expected = fixture.expected;

      if (expected.kind === 'reps') {
        // 22.2, 22.6: exact count. An incomplete or jittery movement has 0 or a lower exact count.
        expect(count(moveEvents, 'rep-completed'), `${file} rep-completed count`).toBe(expected.count);
        if (expected.perSide !== undefined) {
          // 22.14: exact rep-completed count for each side.
          for (const side of ['left', 'right'] as const) {
            const n = moveEvents.filter((e) => e.type === 'rep-completed' && e.side === side).length;
            expect(n, `${file} rep-completed count for side ${side}`).toBe(expected.perSide[side]);
          }
        }
      } else if (expected.kind === 'hold') {
        // 22.3, 22.7: final outcome and exact counts.
        if (isNoHold(fixture)) {
          // No hold at all: no progress, completion or break event.
          expect(count(moveEvents, 'hold-progress'), `${file} hold-progress count`).toBe(0);
          expect(holdOutcome(moveEvents), `${file} hold outcome`).toBe('none');
        } else {
          expect(holdOutcome(moveEvents), `${file} hold outcome`).toBe(expected.result);
        }
        expect(count(moveEvents, 'hold-complete'), `${file} hold-complete count`).toBe(expected.completeCount);
        expect(count(moveEvents, 'hold-broken'), `${file} hold-broken count`).toBe(expected.brokenCount);
        if (isFootOnKnee(fixture)) {
          expect(expected.result, `${file} foot-on-knee must not complete`).not.toBe('complete');
        }
      } else {
        // 22.8: guidance events, in order.
        const kinds = events.flatMap((e) => (e.type === 'guidance' ? [e.kind] : []));
        expect(kinds, `${file} guidance events`).toEqual(guidanceKinds(expected));
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Missing fixtures skip with a message and never fail (22.5)
// ---------------------------------------------------------------------------

interface Category {
  label: string;
  /** True when a recorded fixture covers the category. */
  covered: boolean;
  /** Move the category depends on, if any. */
  moveId?: MoveId;
}

const categories: Category[] = [
  ...ALL_MOVES.map((moveId) => ({
    label: `a recorded fixture for ${moveId}`,
    covered: fixtures.some((f) => f.fixture.moveId === moveId),
    moveId,
  })),
  {
    label: 'an incomplete or jittery rep movement (rep fixture with notes mentioning "incomplete" or "jitter")',
    covered: fixtures.some((f) => isIncompleteOrJittery(f.fixture)),
  },
  {
    label: 'vrikshasana with the foot on the knee (notes mentioning "knee", or a foot-near-knee guidance fixture)',
    covered: fixtures.some((f) => isFootOnKnee(f.fixture)),
  },
  {
    label: 'a sided hold fixture (replay.side set)',
    covered: fixtures.some((f) => f.fixture.expected.kind === 'hold' && f.fixture.replay?.side !== undefined),
  },
  {
    label: 'a hold fixture with a support aid (replay.supportAid true)',
    covered: fixtures.some((f) => f.fixture.replay?.supportAid === true),
  },
  {
    label: 'a hold fixture with a custom target (replay.targetMs set)',
    covered: fixtures.some((f) => f.fixture.expected.kind === 'hold' && f.fixture.replay?.targetMs !== undefined),
  },
  {
    label: 'a rep fixture with per-side counts (expected.perSide set)',
    covered: fixtures.some((f) => f.fixture.expected.kind === 'reps' && f.fixture.expected.perSide !== undefined),
  },
  {
    label: 'a pranamasana crossed-arms fixture (no hold started: counts 0 and 0, notes mention "crossed")',
    covered: fixtures.some((f) => isCrossedArms(f.fixture)),
  },
  ...ALL_GUIDANCE.map((kind) => ({
    label: `a guidance fixture for ${kind}`,
    covered: fixtures.some((f) => guidanceKinds(f.fixture.expected).includes(kind)),
  })),
];

describe('fixture coverage', () => {
  for (const category of categories) {
    if (!category.covered) {
      const message = `missing fixture: ${category.label}`;
      console.info(`[fixtures] SKIP ${message}`);
      it.skip(message, () => undefined);
    } else if (category.moveId !== undefined && !isSupported(category.moveId)) {
      const message = `${category.label}: ${category.moveId} is not implemented yet`;
      console.info(`[fixtures] SKIP ${message}`);
      it.skip(message, () => undefined);
    } else {
      it(`has ${category.label}`, () => {
        expect(category.covered).toBe(true);
      });
    }
  }
});
