/**
 * Requirement 22.13: the Fixture_Replayer passes the replay block's side,
 * supportAid and targetMs to startHold. Also covers the fixture classifiers.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoveDetector } from '../../src/detector/detector';
import { parseFixture } from '../../src/detector/fixture';
import type { Fixture } from '../../src/detector/fixture';
import { isFootOnKnee, isIncompleteOrJittery } from '../helpers/classify';
import { buildHoldOptions, replayFixture } from '../helpers/replayer';

function load(name: string): Fixture {
  const path = fileURLToPath(new URL(`../../fixtures/poses/${name}`, import.meta.url));
  const parsed = parseFixture(readFileSync(path, 'utf8'));
  if (!parsed.ok) throw new Error(`${name}: ${parsed.error.field}`);
  return parsed.fixture;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('replayer passes replay fields to startHold', () => {
  const base = load('pranamasana-standing-complete.json');

  it('passes side, supportAid and targetMs to the real startHold', () => {
    const spy = vi.spyOn(MoveDetector.prototype, 'startHold');
    replayFixture({ ...base, replay: { side: 'left', supportAid: true, targetMs: 4000 } }, 'x.json');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toEqual({
      moveId: 'pranamasana',
      side: 'left',
      supportAid: true,
      targetMs: 4000,
    });
  });

  it('omits fields that are absent', () => {
    const { replay: _unused, ...rest } = base;
    void _unused;
    expect(buildHoldOptions(rest, 'pranamasana')).toEqual({ moveId: 'pranamasana' });
    expect(buildHoldOptions({ ...rest, replay: { supportAid: false } }, 'pranamasana')).toEqual({
      moveId: 'pranamasana',
      supportAid: false,
    });
  });
});

describe('fixture classifiers', () => {
  const reps = load('gaja-vadivu-standing-5reps.json');
  const withNotes = (f: Fixture, notes: string): Fixture => ({ ...f, notes });

  it('detects incomplete or jittery by notes keyword or by a zero count', () => {
    expect(isIncompleteOrJittery(withNotes(reps, 'Incomplete squats'))).toBe(true);
    expect(isIncompleteOrJittery(withNotes(reps, 'jitter test'))).toBe(true);
    expect(isIncompleteOrJittery({ ...reps, notes: 'ok', expected: { kind: 'reps', count: 0 } })).toBe(true);
    expect(isIncompleteOrJittery(withNotes(reps, 'normal'))).toBe(false);
  });

  it('detects the foot on the knee by notes or by foot-near-knee guidance', () => {
    const v: Fixture = { ...reps, moveId: 'vrikshasana' };
    expect(isFootOnKnee(withNotes(v, 'foot on KNEE'))).toBe(true);
    expect(
      isFootOnKnee({ ...v, expected: { kind: 'guidance', events: [{ kind: 'foot-near-knee' }] } }),
    ).toBe(true);
    expect(isFootOnKnee(withNotes(v, 'calf'))).toBe(false);
    expect(isFootOnKnee(withNotes(reps, 'knee'))).toBe(false);
  });
});
