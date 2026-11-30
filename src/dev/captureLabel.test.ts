import { describe, expect, it } from 'vitest';
import { LANDMARK_COUNT, MAX_NOTES_LENGTH, parseFixture, serializeFixture } from '../detector';
import type { FixtureFrame, MoveId } from '../detector';
import { ROUTINE } from '../session/routine';
import {
  MAX_CAPTURE_FRAMES,
  buildCaptureLabel,
  captureFileName,
  toFixture,
} from './captureLabel';
import type { CaptureMove, CaptureOutcome, RawCounts } from './captureLabel';

const move = (moveId: MoveId, extra: Partial<CaptureMove> = {}): CaptureMove => ({
  moveId,
  gentler: false,
  supportAid: false,
  mode: 'camera',
  replaying: false,
  ...extra,
});

const outcome = (extra: Partial<CaptureOutcome> = {}): CaptureOutcome => ({
  kind: 'completed',
  reachedPlaying: true,
  fellBack: false,
  framesAfterNeutral: 10,
  bufferedFrames: 20,
  ...extra,
});

const landmark = [0.5, 0.5, 0, 1] as const;
const frame = (t: number): FixtureFrame => ({
  t,
  w: 640,
  h: 480,
  image: Array.from({ length: LANDMARK_COUNT }, () => landmark),
});
const FRAMES: FixtureFrame[] = [frame(0), frame(33), frame(66)];

describe('buildCaptureLabel: rep Moves', () => {
  it('labels a completed Gaja vadivu with the target', () => {
    const [l] = buildCaptureLabel(move('gaja-vadivu'), outcome(), { reps: { count: 5 } });
    expect(l?.expected).toEqual({ kind: 'reps', count: 5 });
    expect(l?.replay).toBeUndefined();
    expect(l?.notes).toBe('game capture: detector reported 5');
  });

  it('labels a sided rep Move with perSide targets', () => {
    const [l] = buildCaptureLabel(move('ashva-vadivu'), outcome(), {
      reps: { count: 4, perSide: { left: 2, right: 2 } },
    });
    expect(l?.expected).toEqual({ kind: 'reps', count: 4, perSide: { left: 2, right: 2 } });
  });

  it('uses the gentler targets when gentler was in force', () => {
    const [a] = buildCaptureLabel(move('gaja-vadivu', { gentler: true }), outcome(), {
      reps: { count: 3 },
    });
    const [b] = buildCaptureLabel(move('side-dodge', { gentler: true }), outcome(), {
      reps: { count: 2, perSide: { left: 1, right: 1 } },
    });
    expect(a?.expected).toEqual({ kind: 'reps', count: 3 });
    expect(b?.expected).toEqual({ kind: 'reps', count: 2, perSide: { left: 1, right: 1 } });
  });

  it('labels a skipped take with the target asked for, not the reps reached', () => {
    const [l] = buildCaptureLabel(move('gaja-vadivu'), outcome({ kind: 'skipped' }), {
      reps: { count: 3 },
    });
    expect(l?.expected).toEqual({ kind: 'reps', count: 5 });
    expect(l?.notes).toBe('skipped; detector reported 3');
    const [s] = buildCaptureLabel(move('kalari-leg-swing'), outcome({ kind: 'skipped' }), {
      reps: { count: 1, perSide: { left: 1, right: 0 } },
    });
    expect(s?.expected).toEqual({ kind: 'reps', count: 4, perSide: { left: 2, right: 2 } });
    expect(s?.notes).toBe('skipped; detector reported 1');
  });

  it('labels a skipped take with zero reps by the target', () => {
    const [l] = buildCaptureLabel(move('gaja-vadivu'), outcome({ kind: 'skipped' }), {
      reps: { count: 0 },
    });
    expect(l?.expected).toEqual({ kind: 'reps', count: 5 });
    expect(l?.notes).toBe('skipped; detector reported 0');
  });

  it('caps surplus reps to the targets and keeps the raw counts in notes', () => {
    const [l] = buildCaptureLabel(move('ashva-vadivu'), outcome(), {
      reps: { count: 7, perSide: { left: 5, right: 2 } },
    });
    expect(l?.expected).toEqual({ kind: 'reps', count: 4, perSide: { left: 2, right: 2 } });
    expect(l?.notes).toContain('detector reported 7');
    expect(l?.notes).toContain('left 5, right 2');
    const [g] = buildCaptureLabel(move('gaja-vadivu'), outcome(), { reps: { count: 8 } });
    expect(g?.expected).toEqual({ kind: 'reps', count: 5 });
    expect(g?.notes).toContain('detector reported 8');
  });
});

describe('buildCaptureLabel: hold Moves', () => {
  it('labels an unsided hold complete with replay targetMs and no side', () => {
    const labels = buildCaptureLabel(move('pranamasana'), outcome(), {
      holds: { none: { result: 'complete' } },
    });
    expect(labels).toHaveLength(1);
    expect(labels[0]?.expected).toEqual({
      kind: 'hold',
      result: 'complete',
      completeCount: 1,
      brokenCount: 0,
    });
    expect(labels[0]?.replay).toEqual({ targetMs: 10000 });
    expect(labels[0]?.notes).toBe('game capture: detector reported hold complete');
  });

  it('uses 5000 ms with gentler', () => {
    const [l] = buildCaptureLabel(move('hasta-uttanasana', { gentler: true }), outcome(), {});
    expect(l?.replay?.targetMs).toBe(5000);
  });

  it('labels a skipped hold complete and reports the held ms or the broken result', () => {
    const [a] = buildCaptureLabel(move('standing-forward-bend'), outcome({ kind: 'skipped' }), {
      holds: { none: { result: 'none', heldMs: 4200 } },
    });
    expect(a?.expected).toMatchObject({ kind: 'hold', result: 'complete' });
    expect(a?.notes).toBe('skipped; detector reported 4200');
    const [b] = buildCaptureLabel(move('pranamasana'), outcome({ kind: 'skipped' }), {
      holds: { none: { result: 'broken' } },
    });
    expect(b?.notes).toBe('skipped; detector reported hold broken');
  });

  it('produces one fixture per side for a sided hold, with supportAid when used', () => {
    const labels = buildCaptureLabel(move('vrikshasana', { supportAid: true }), outcome(), {
      holds: { left: { result: 'complete' }, right: { result: 'none', heldMs: 2500 } },
    });
    expect(labels.map((l) => l.side)).toEqual(['left', 'right']);
    expect(labels[0]?.replay).toEqual({ side: 'left', supportAid: true, targetMs: 10000 });
    expect(labels[1]?.replay).toEqual({ side: 'right', supportAid: true, targetMs: 10000 });
    expect(labels[1]?.notes).toBe('game capture: detector reported 2500');
  });

  it('omits supportAid when it was off', () => {
    const [l] = buildCaptureLabel(move('virabhadrasana-ii'), outcome(), {});
    expect(l?.replay).toEqual({ side: 'left', targetMs: 10000 });
  });
});

describe('buildCaptureLabel: nothing to save', () => {
  const raw: RawCounts = { reps: { count: 5 } };
  const cases: [string, CaptureMove, CaptureOutcome][] = [
    ['skipped before Playing', move('gaja-vadivu'), outcome({ kind: 'skipped', reachedPlaying: false })],
    ['fell back to the previous profile', move('gaja-vadivu'), outcome({ fellBack: true })],
    ['no frame after the neutral segment', move('gaja-vadivu'), outcome({ framesAfterNeutral: 0 })],
    ['no frame buffered', move('gaja-vadivu'), outcome({ bufferedFrames: 0, framesAfterNeutral: 0 })],
    ['buffer over the limit', move('gaja-vadivu'), outcome({ bufferedFrames: MAX_CAPTURE_FRAMES + 1 })],
    ['keyboard mode', move('gaja-vadivu', { mode: 'keyboard' }), outcome()],
    ['replay mode', move('gaja-vadivu', { replaying: true }), outcome()],
  ];
  it.each(cases)('saves nothing: %s', (_name, m, o) => {
    expect(buildCaptureLabel(m, o, raw)).toEqual([]);
  });

  it('saves nothing for a hold that fell back, in every side', () => {
    expect(buildCaptureLabel(move('vrikshasana'), outcome({ fellBack: true }), {})).toEqual([]);
  });
});

describe('notes and file names', () => {
  it('keeps notes within the limit and free of names', () => {
    for (const item of ROUTINE) {
      for (const kind of ['completed', 'skipped'] as const) {
        const labels = buildCaptureLabel(move(item.moveId), outcome({ kind }), {
          reps: { count: 999999, perSide: { left: 999999, right: 999999 } },
          holds: { none: { result: 'none', heldMs: 123456 } },
        });
        for (const l of labels) {
          expect(l.notes.length).toBeLessThanOrEqual(MAX_NOTES_LENGTH);
          expect(l.notes).toMatch(/^(skipped; |game capture: )detector reported [\w ,;()]+$/);
        }
      }
    }
  });

  it('names files <move>-standing-<side-or-none>-game-<timestamp>.json', () => {
    const d = new Date(2026, 1, 14, 7, 30, 12);
    expect(captureFileName('vrikshasana', 'left', d)).toBe(
      'vrikshasana-standing-left-game-20260214T073012.json',
    );
    expect(captureFileName('gaja-vadivu', undefined, d)).toBe(
      'gaja-vadivu-standing-none-game-20260214T073012.json',
    );
  });
});

describe('every produced label parses with minimal frames', () => {
  it('passes parseFixture(serializeFixture(...)) for all moves, outcomes and gentler settings', () => {
    let checked = 0;
    for (const item of ROUTINE) {
      for (const kind of ['completed', 'skipped'] as const) {
        for (const gentler of [false, true]) {
          const m = move(item.moveId, { gentler, supportAid: item.balance });
          const labels = buildCaptureLabel(m, outcome({ kind }), {
            reps: { count: 9, perSide: { left: 6, right: 3 } },
            holds: { left: { result: 'broken' }, right: { result: 'complete' }, none: { result: 'complete' } },
          });
          expect(labels.length).toBeGreaterThan(0);
          for (const l of labels) {
            const result = parseFixture(serializeFixture(toFixture(m, l, 1, FRAMES)));
            expect(result.ok).toBe(true);
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
