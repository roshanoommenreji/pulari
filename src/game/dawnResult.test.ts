import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GhostId } from '../session/renderState';
import {
  CONTINUE_LABEL,
  DAWN_ALL_BANISHED,
  DAWN_COME_BACK,
  DAWN_NONE_BANISHED,
  DAWN_PORTRAIT_LABEL,
  ESCAPE_CAPTION,
  streakLine,
} from '../session/texts';
import { dawnResult, joinNames } from './dawnResult';
import { GHOST_ORDER } from './ghostFates';
import type { GhostFate } from './ghostFates';

const NAMES: Readonly<Record<GhostId, string>> = { yakshi: 'Yakshi', odiyan: 'Odiyan', chathan: 'Chathan' };
const fate = fc.constantFrom<GhostFate>('banished', 'escaped');
const fates = fc.record({ yakshi: fate, odiyan: fate, chathan: fate });
const words = (s: string): number => s.split(/\s+/).filter((w) => w !== '').length;
const count = (s: string, name: string): number => s.split(name).length - 1;

const BLAME = /\b(fail(ed|s|ure)?|lose|lost|loss|bad|shame|weak|try harder|missed|miss|worse|poor|wrong)\b/i;

describe('dawnResult', () => {
  it('uses the exact texts of Requirement 6.5', () => {
    expect(dawnResult({ yakshi: 'banished', odiyan: 'banished', chathan: 'banished' })).toBe(
      'First light. All three are gone. The tharavad is yours again.',
    );
    expect(dawnResult({ yakshi: 'escaped', odiyan: 'escaped', chathan: 'escaped' })).toBe(
      'First light. They slipped into the trees, until tomorrow night.',
    );
    expect(dawnResult({ yakshi: 'banished', odiyan: 'escaped', chathan: 'escaped' })).toBe(
      'First light. Yakshi fled. Odiyan and Chathan slipped into the trees, until tomorrow night.',
    );
    expect(dawnResult({ yakshi: 'escaped', odiyan: 'banished', chathan: 'banished' })).toBe(
      'First light. Odiyan and Chathan fled. Yakshi slipped into the trees, until tomorrow night.',
    );
  });

  // Feature: haunted-story, Property 17: the Dawn_Result names every ghost once and stays short
  it('Property 17: every combination names each ghost once (except the fixed texts) in at most 25 words', () => {
    // **Validates: Requirements 6.5, 6.6, 6.11**
    fc.assert(
      fc.property(fates, (f) => {
        const text = dawnResult(f);
        expect(words(text)).toBeLessThanOrEqual(25);
        const banished = GHOST_ORDER.filter((g) => f[g] === 'banished').length;
        if (banished === 3) expect(text).toBe(DAWN_ALL_BANISHED);
        else if (banished === 0) expect(text).toBe(DAWN_NONE_BANISHED);
        else for (const g of GHOST_ORDER) expect(count(text, NAMES[g])).toBe(1);
        expect(text).not.toMatch(BLAME);
      }),
      { numRuns: 100 },
    );
    // All eight combinations, once each.
    const all = new Set<string>();
    for (const y of ['banished', 'escaped'] as const)
      for (const o of ['banished', 'escaped'] as const)
        for (const c of ['banished', 'escaped'] as const) all.add(dawnResult({ yakshi: y, odiyan: o, chathan: c }));
    expect(all.size).toBe(8);
  });

  it('lists names in routine order and joins two with "and"', () => {
    expect(joinNames(['chathan', 'yakshi'])).toBe('Yakshi and Chathan');
    expect(joinNames(['odiyan'])).toBe('Odiyan');
    expect(joinNames([])).toBe('');
    const text = dawnResult({ yakshi: 'escaped', odiyan: 'banished', chathan: 'banished' });
    expect(text.indexOf('Odiyan')).toBeLessThan(text.indexOf('Chathan'));
  });

  it('the texts carry no blame or failure word', () => {
    const all = [
      DAWN_ALL_BANISHED,
      DAWN_NONE_BANISHED,
      ESCAPE_CAPTION,
      ...Object.values(DAWN_PORTRAIT_LABEL),
    ];
    for (const t of all) expect(t).not.toMatch(BLAME);
    expect(ESCAPE_CAPTION).toBe('Tomorrow night, then.');
    expect(DAWN_PORTRAIT_LABEL).toEqual({ banished: 'Banished', escaped: 'Slipped away' });
  });

  it('leaves the streak line, "Come back tomorrow" and Continue unchanged', () => {
    expect(streakLine(1)).toBe('Streak: 1 day');
    expect(streakLine(3)).toBe('Streak: 3 days');
    expect(DAWN_COME_BACK).toBe('Come back tomorrow');
    expect(CONTINUE_LABEL).toBe('Continue');
  });
});
