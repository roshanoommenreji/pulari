import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  SKIP_LABEL,
  STOP_LABEL,
  STORY_LINE_1,
  STORY_LINE_2,
  STORY_LINE_3,
  STORY_LINE_4,
  STORY_LINE_5,
  STORY_LINE_6,
  STORY_LINE_7,
  STORY_LINES,
} from '../session/texts';
import {
  GHOST_FADE_MS,
  GHOST_FADE_MS_REDUCED,
  OPENING_INPUT_GUARD_MS,
  OPENING_TOTAL_MS,
  SHORT_OPENING_TOTAL_MS,
  acceptsSkip,
  ghostFadeAlpha,
  storySchedule,
  typedChars,
} from './storyOpening';

const RUNS = { numRuns: 150 };

describe('Story_Lines', () => {
  it('are the seven lines of requirement 2.1, verbatim', () => {
    expect(STORY_LINES).toEqual([
      'Every night, when the last lamp in the tharavad goes out, they come back.',
      'Yakshi, who waits in the pala tree, combing her long hair.',
      'Odiyan, who can become any animal in the dark.',
      'And Chathan, who hides your things and laughs about it.',
      'They fear only one thing: the morning sun.',
      'This morning, the sun needs your help.',
      'Stand up. Use the old Kalari stances. Raise the sun before they reach you.',
    ]);
    expect([
      STORY_LINE_1,
      STORY_LINE_2,
      STORY_LINE_3,
      STORY_LINE_4,
      STORY_LINE_5,
      STORY_LINE_6,
      STORY_LINE_7,
    ]).toEqual([...STORY_LINES]);
  });

  it('reuse the existing Skip and Stop labels', () => {
    expect(SKIP_LABEL).toBe('Skip');
    expect(STOP_LABEL).toBe('Stop');
  });
});

describe('storySchedule', () => {
  it('full: 7 slots at fixed offsets, 30 s in total, contiguous', () => {
    const slots = storySchedule(false);
    expect(slots.map((s) => s.line)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(slots.map((s) => s.startMs)).toEqual([0, 4286, 8572, 12858, 17144, 21430, 25716]);
    const last = slots[slots.length - 1]!;
    expect(last.startMs + last.durationMs).toBe(OPENING_TOTAL_MS);
    slots.forEach((s, i) => {
      if (i > 0) expect(s.startMs).toBe(slots[i - 1]!.startMs + slots[i - 1]!.durationMs);
    });
  });

  it('short: lines 1, 5, 7, 14 s in total, contiguous', () => {
    const slots = storySchedule(true);
    expect(slots.map((s) => s.line)).toEqual([1, 5, 7]);
    expect(slots.map((s) => s.startMs)).toEqual([0, 4667, 9334]);
    const last = slots[slots.length - 1]!;
    expect(last.startMs + last.durationMs).toBe(SHORT_OPENING_TOTAL_MS);
  });

  it('fades in Yakshi, Odiyan and Chathan at lines 2, 3 and 4 only', () => {
    const cues = storySchedule(false).map((s) => [s.line, s.ghostCue]);
    expect(cues).toEqual([
      [1, undefined],
      [2, 'yakshi'],
      [3, 'odiyan'],
      [4, 'chathan'],
      [5, undefined],
      [6, undefined],
      [7, undefined],
    ]);
  });

  it('takes no clock and returns the same table every call', () => {
    expect(storySchedule(false)).toBe(storySchedule(false));
    expect(storySchedule(true)).toBe(storySchedule(true));
  });
});

describe('ghost fade constants', () => {
  it('are 1.5 s, and 3 s under Reduced_Motion', () => {
    expect(GHOST_FADE_MS).toBe(1500);
    expect(GHOST_FADE_MS_REDUCED).toBe(3000);
  });
});

describe('Property 1: ghost fade-in is monotone and bounded', () => {
  it('Feature: haunted-story, Property 1', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.double({ min: -5000, max: 10000, noNaN: true }),
        fc.double({ min: 0, max: 5000, noNaN: true }),
        (reduced, t, dt) => {
          const a = ghostFadeAlpha(t, reduced);
          const b = ghostFadeAlpha(t + dt, reduced);
          const fade = reduced ? GHOST_FADE_MS_REDUCED : GHOST_FADE_MS;
          expect(b).toBeGreaterThanOrEqual(a);
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThanOrEqual(1);
          if (t <= 0) expect(a).toBe(0);
          if (t >= fade) expect(a).toBe(1);
        },
      ),
      RUNS,
    );
  });
});

describe('Property 2: Subtitle typing is monotone, complete by 60%, stable after', () => {
  it('Feature: haunted-story, Property 2', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...STORY_LINES),
        fc.boolean(),
        fc.double({ min: -1000, max: 6000, noNaN: true }),
        fc.double({ min: 0, max: 3000, noNaN: true }),
        (text, short, t, dt) => {
          const slots = storySchedule(short);
          const slotMs = slots[0]!.durationMs;
          const a = typedChars(text, t, slotMs);
          const b = typedChars(text, t + dt, slotMs);
          expect(b).toBeGreaterThanOrEqual(a);
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThanOrEqual(text.length);
          if (t <= 0) expect(a).toBe(0);
          if (t >= 0.6 * slotMs) expect(a).toBe(text.length);
        },
      ),
      RUNS,
    );
  });
});

describe('Property 3: the input guard blocks Skip only in its window', () => {
  it('Feature: haunted-story, Property 3', () => {
    fc.assert(
      fc.property(fc.double({ min: -100, max: 40000, noNaN: true }), (t) => {
        expect(acceptsSkip(t)).toBe(t >= OPENING_INPUT_GUARD_MS);
      }),
      RUNS,
    );
  });

  it('ignores Enter and S at 399 ms and accepts them at 400 ms', () => {
    expect(acceptsSkip(399)).toBe(false);
    expect(acceptsSkip(400)).toBe(true);
  });
});
