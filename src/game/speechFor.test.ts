import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import type { RenderState } from '../session/renderState';
import * as texts from '../session/texts';
import { INTRO_TEXTS, HINT_TEXTS, SPEECH_COUNT_WORDS, SPEECH_HOW_TO } from '../session/texts';
import { moveRender, state } from './cues.testSupport';
import { EMPTY_SPEECH_MEMORY, HINT_REPEAT_MS, lungeHintVisible, speechFor, speechForDawn } from './speechFor';
import type { SpeechMemory } from './speechFor';

const RUNS = { numRuns: 100 };
const M = EMPTY_SPEECH_MEMORY;
const say = (a: RenderState, b: RenderState, now = 0, mem: SpeechMemory = M) => speechFor(a, b, now, mem).utterances;
const words = (s: string) => s.trim().split(/\s+/).length;

const MOVES = Object.keys(INTRO_TEXTS) as MoveId[];
const moveArb = fc.constantFrom(...MOVES);
const stateArb = fc
  .record({
    id: moveArb,
    done: fc.integer({ min: 0, max: 10 }),
    held: fc.integer({ min: 0, max: 12000 }),
    side: fc.constantFrom('left' as const, 'right' as const, undefined),
    sub: fc.constantFrom('intro', 'getReady', 'playing', 'hinted', 'offer' as const),
    screen: fc.constantFrom('framing', 'calibrating', 'move', 'breath', 'dawn', 'title' as const),
    prog: fc.double({ min: 0, max: 1, noNaN: true }),
    hint: fc.constantFrom('too-close', 'low-visibility', undefined),
  })
  .map((r) =>
    state({
      screen: r.screen,
      move: moveRender({
        moveId: r.id,
        displayName: INTRO_TEXTS[r.id].displayName,
        subState: r.sub,
        side: r.side,
        reps: { done: r.done, target: 10 },
        hold: { heldMs: r.held, targetMs: 10000 },
      }),
      breath: { remainingS: 10, progressFraction: r.prog },
      hint: r.hint === undefined ? undefined : { kind: r.hint, text: HINT_TEXTS[r.hint] },
    }),
  );

describe('speechFor properties', () => {
  it('Feature: player-feedback, Property 4: no change says nothing and is repeatable', () => {
    fc.assert(
      fc.property(stateArb, fc.nat(100000), fc.boolean(), (s, now, speaking) => {
        const mem = { lastHintAtMs: {}, speaking };
        const a = speechFor(s, s, now, mem);
        expect(a.utterances).toEqual([]);
        expect(speechFor(s, s, now, mem)).toEqual(a);
      }),
      RUNS,
    );
  });

  it('Feature: player-feedback, Property 5: an instruction beats a count', () => {
    fc.assert(
      fc.property(moveArb, fc.integer({ min: 0, max: 8 }), fc.boolean(), (id, done, speaking) => {
        const base = { moveId: id, displayName: INTRO_TEXTS[id].displayName };
        const prev = state({ move: moveRender({ ...base, subState: 'playing', side: 'left', reps: { done, target: 10 } }) });
        const next = state({ move: moveRender({ ...base, subState: 'playing', side: 'right', reps: { done: done + 1, target: 10 } }) });
        const out = speechFor(prev, next, 0, { lastHintAtMs: {}, speaking }).utterances;
        expect(out).toHaveLength(1);
        expect(out[0]?.text).toBe(texts.SPEECH_SIDE_RIGHT);
      }),
      RUNS,
    );
  });

  it('Feature: player-feedback, Property 6: a hint is spoken at most once per 8000 ms', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('too-close' as const, 'low-visibility' as const),
        fc.array(fc.integer({ min: 1, max: 3000 }), { minLength: 1, maxLength: 40 }),
        (kind, gaps) => {
          const on = state({ hint: { kind, text: HINT_TEXTS[kind] } });
          const off = state();
          let mem: SpeechMemory = M;
          let now = 0;
          const spoken: number[] = [];
          for (const g of gaps) {
            now += g;
            const r = speechFor(off, on, now, mem); // the hint appears again each time
            mem = r.memory;
            if (r.utterances.length > 0) spoken.push(now);
          }
          for (let i = 1; i < spoken.length; i++) {
            expect((spoken[i] ?? 0) - (spoken[i - 1] ?? 0)).toBeGreaterThanOrEqual(HINT_REPEAT_MS);
          }
        },
      ),
      RUNS,
    );
  });
});

describe('speechFor transitions', () => {
  const title = state({ screen: 'title', move: undefined });
  const playing = (over = {}) => state({ move: moveRender({ subState: 'playing', ...over }) });

  it('framing', () => {
    expect(say(title, state({ screen: 'framing', move: undefined }))[0]?.text).toBe(
      'Step back until your whole body is in view.',
    );
  });
  it('calibrating', () => {
    expect(say(title, state({ screen: 'calibrating', move: undefined }))[0]?.text).toBe(
      'Stand still, arms at your sides.',
    );
  });
  it('get-ready', () => {
    expect(say(playing(), state({ move: moveRender({ subState: 'getReady' }) }))[0]?.text).toBe('Get ready.');
  });
  it('intro card: "Next: <name>." then the how-to line, for every move', () => {
    for (const id of MOVES) {
      const next = state({ move: moveRender({ moveId: id, displayName: INTRO_TEXTS[id].displayName, subState: 'intro' }) });
      const text = say(title, next)[0]?.text;
      expect(text).toBe(`Next: ${texts.shortMoveName(INTRO_TEXTS[id].displayName)}. ${SPEECH_HOW_TO[id]}`);
    }
  });
  it('rep count word', () => {
    const out = say(playing({ reps: { done: 1, target: 5 } }), playing({ reps: { done: 2, target: 5 } }));
    expect(out).toEqual([{ kind: 'count', text: 'Two' }]);
  });
  it('hold start and hold end', () => {
    const h = (heldMs: number) => playing({ moveId: 'pranamasana', reps: undefined, hold: { heldMs, targetMs: 10000 } });
    expect(say(h(0), h(100))[0]?.text).toBe('Hold.');
    expect(say(h(9900), h(10000))[0]?.text).toBe('Done.');
  });
  it('side change', () => {
    expect(say(playing({ side: 'left' }), playing({ side: 'right' }))[0]?.text).toBe('Now the right side.');
    expect(say(playing({ side: 'right' }), playing({ side: 'left' }))[0]?.text).toBe('Now the left side.');
  });
  it('hint appears, speaks the shown text, and repeats only after 8 s', () => {
    const on = state({ hint: { kind: 'too-close', text: HINT_TEXTS['too-close'] } });
    const first = speechFor(state(), on, 1000, M);
    expect(first.utterances).toEqual([{ kind: 'hint', text: HINT_TEXTS['too-close'] }]);
    expect(speechFor(state(), on, 5000, first.memory).utterances).toEqual([]);
    expect(speechFor(state(), on, 9000, first.memory).utterances).toHaveLength(1);
  });
  it('skip offer', () => {
    expect(say(playing(), state({ move: moveRender({ subState: 'offer' }) }))[0]?.text).toBe(
      'No rush. Moving on soon.',
    );
  });
  it('breath in and out', () => {
    const at = (f: number) => state({ screen: 'breath', move: undefined, breath: { remainingS: 30, progressFraction: f } });
    expect(say(title, at(0))[0]?.text).toBe('Breathe in.');
    expect(say(at(0), at(0.5 * 0.1 + 0.03))[0]?.text).toBe('Breathe out.');
  });
  it('a count is dropped while speaking', () => {
    const out = speechFor(
      playing({ reps: { done: 1, target: 5 } }),
      playing({ reps: { done: 2, target: 5 } }),
      0,
      { lastHintAtMs: {}, speaking: true },
    );
    expect(out.utterances).toEqual([]);
  });
  it('dawn hook says nothing without fates', () => {
    expect(speechForDawn(title, state({ screen: 'dawn', move: undefined }))).toBeUndefined();
  });
  it('dawn hook returns the Dawn_Result on the edge into dawn only (haunted-story R6.7)', () => {
    const dawn = state({ screen: 'dawn', move: undefined });
    const fates = { yakshi: 'banished', odiyan: 'escaped', chathan: 'banished' } as const;
    expect(speechForDawn(title, dawn, fates)).toEqual({
      kind: 'instruction',
      text: 'First light. Yakshi and Chathan fled. Odiyan slipped into the trees, until tomorrow night.',
    });
    expect(speechForDawn(dawn, dawn, fates)).toBeUndefined();
    expect(speechForDawn(title, title, fates)).toBeUndefined();
  });
});

describe('speech lines', () => {
  it('every line comes from texts.ts and is at most 15 words', () => {
    const lines: string[] = [
      texts.SPEECH_FRAMING,
      texts.SPEECH_CALIBRATING,
      texts.SPEECH_GET_READY,
      texts.SPEECH_HOLD_START,
      texts.SPEECH_HOLD_END,
      texts.SPEECH_SIDE_LEFT,
      texts.SPEECH_SIDE_RIGHT,
      texts.SPEECH_SKIP_OFFER,
      texts.SPEECH_BREATHE_IN,
      texts.SPEECH_BREATHE_OUT,
      ...SPEECH_COUNT_WORDS,
      ...Object.values(SPEECH_HOW_TO),
      ...MOVES.map((id) => texts.speechNextMove(INTRO_TEXTS[id].displayName)),
    ];
    for (const l of lines) expect(words(l), l).toBeLessThanOrEqual(15);
    expect(SPEECH_COUNT_WORDS.length).toBeGreaterThanOrEqual(10);
  });
  it('spoken framing and calibrating words match the spec', () => {
    expect(texts.SPEECH_FRAMING).toBe('Step back until your whole body is in view.');
  });
});

describe('the Lunge_Hint', () => {
  const s = state();
  const words15 = (t: string) => t.trim().split(/\s+/).length <= 15;

  it('is in texts.ts and at most 15 words', () => {
    expect(texts.LUNGE_HINT).toBe('Keep your back leg long.');
    expect(words15(texts.LUNGE_HINT)).toBe(true);
  });

  it('with no signal, or an unchanged one, says nothing (Property 4)', () => {
    expect(speechFor(s, s, 0, M).utterances).toEqual([]);
    expect(speechFor(s, s, 0, M, { prevBlocked: true, blocked: true }).utterances).toEqual([]);
    expect(speechFor(s, s, 0, M, { prevBlocked: false, blocked: false }).utterances).toEqual([]);
  });

  it('speaks on the rising edge, then not within 8000 ms, and shows for 3000 ms', () => {
    const first = speechFor(s, s, 1000, M, { prevBlocked: false, blocked: true });
    expect(first.utterances).toEqual([{ kind: 'hint', text: texts.LUNGE_HINT }]);
    expect(lungeHintVisible(first.memory, 1000)).toBe(true);
    expect(lungeHintVisible(first.memory, 3999)).toBe(true);
    expect(lungeHintVisible(first.memory, 4000)).toBe(false);
    const again = speechFor(s, s, 5000, first.memory, { prevBlocked: false, blocked: true });
    expect(again.utterances).toEqual([]);
    const later = speechFor(s, s, 9000, first.memory, { prevBlocked: false, blocked: true });
    expect(later.utterances).toHaveLength(1);
  });

  // Feature: player-feedback, Property 11: the Lunge_Hint is shown and spoken at most once per 8000 ms
  it('Property 11: over a long run of blocked frames it is shown and spoken at most once per 8000 ms', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: 1, max: 500 }), fc.boolean()), { minLength: 50, maxLength: 600 }),
        (steps) => {
          let mem: SpeechMemory = M;
          let now = 0;
          let wasBlocked = false;
          let shownBefore = false;
          const spoken: number[] = [];
          const shownStarts: number[] = [];
          // A long continuous block first, then arbitrary flicker.
          const run = [...Array.from({ length: 300 }, () => [33, true] as const), ...steps];
          for (const [gap, blocked] of run) {
            now += gap;
            const r = speechFor(s, s, now, mem, { prevBlocked: wasBlocked, blocked });
            mem = r.memory;
            if (r.utterances.length > 0) spoken.push(now);
            const shown = lungeHintVisible(mem, now);
            if (shown && !shownBefore) shownStarts.push(now);
            shownBefore = shown;
            wasBlocked = blocked;
          }
          expect(spoken.length).toBeGreaterThanOrEqual(1);
          for (const list of [spoken, shownStarts]) {
            for (let i = 1; i < list.length; i++) {
              expect((list[i] ?? 0) - (list[i - 1] ?? 0)).toBeGreaterThanOrEqual(HINT_REPEAT_MS);
            }
          }
        },
      ),
      RUNS,
    );
  });

  it('does not alter the state it reads', () => {
    const before = JSON.stringify(s);
    speechFor(s, s, 0, M, { prevBlocked: false, blocked: true });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe('phase narration (haunted-story)', () => {
  const inPhase = (phase: RenderState['story']['phase'], over: Partial<RenderState> = {}) =>
    state({ ...over, story: { ...state().story, phase } });
  const intro = (phase: RenderState['story']['phase']) =>
    inPhase(phase, { move: moveRender({ moveId: 'pranamasana', displayName: 'Pranamasana (prayer pose)', subState: 'intro' }) });
  const phaseArb = fc.constantFrom<RenderState['story']['phase']>('kalari', 'yoga', 'breath', 'dawn');

  it('both phase lines are the spec text, from texts.ts, at most 15 words', () => {
    // **Validates: Requirements 3.1, 3.2, 3.3**
    expect(texts.PHASE_YOGA_LINE).toBe('They are weakening. Now raise the sun.');
    expect(texts.PHASE_BREATH_LINE).toBe('Breathe with the lamp. First light is coming.');
    expect(words(texts.PHASE_YOGA_LINE)).toBeLessThanOrEqual(15);
    expect(words(texts.PHASE_BREATH_LINE)).toBeLessThanOrEqual(15);
  });

  it('entering yoga and entering breath each speak their line as an instruction', () => {
    // **Validates: Requirements 3.1, 3.2**
    expect(say(inPhase('kalari'), inPhase('yoga'))).toEqual([{ kind: 'instruction', text: texts.PHASE_YOGA_LINE }]);
    expect(say(inPhase('yoga'), inPhase('breath'))).toEqual([{ kind: 'instruction', text: texts.PHASE_BREATH_LINE }]);
  });

  it('Feature: haunted-story, Property 5: a phase line precedes every other line of the same transition', () => {
    // **Validates: Requirements 3.1, 3.2, 3.4**
    fc.assert(
      fc.property(
        fc.constantFrom<'yoga' | 'breath'>('yoga', 'breath'),
        fc.constantFrom<'kalari' | 'dawn'>('kalari', 'dawn'),
        fc.boolean(),
        (entered, from, speaking) => {
          const hint = { kind: 'too-close', text: HINT_TEXTS['too-close'] } as const;
          const line = entered === 'yoga' ? texts.PHASE_YOGA_LINE : texts.PHASE_BREATH_LINE;
          const others = [
            intro(entered),
            inPhase(entered, { hint }),
            inPhase(entered, { move: moveRender({ reps: { done: 1, target: 5 } }) }),
          ];
          for (const next of others) {
            const prev = inPhase(from, { move: moveRender({ reps: { done: 0, target: 5 } }) });
            const out = speechFor(prev, next, 0, { ...M, speaking }).utterances;
            expect(out).toEqual([{ kind: 'instruction', text: line }]);
          }
        },
      ),
      RUNS,
    );
  });

  it('a later line of the same transition is returned on a later call and never replaces the phase line', () => {
    // **Validates: Requirements 3.4, 3.5**
    const first = speechFor(inPhase('kalari'), intro('yoga'), 0, M);
    expect(first.utterances.map((u) => u.text)).toEqual([texts.PHASE_YOGA_LINE]);
    // The next tick: the phase is unchanged, so the phase line is not repeated; the intro line is spoken.
    const later = speechFor(inPhase('yoga'), intro('yoga'), 50, first.memory).utterances;
    expect(later).toHaveLength(1);
    expect(later[0]?.text).toContain('Next: Pranamasana.');
    expect(later[0]?.text).not.toBe(texts.PHASE_YOGA_LINE);
  });

  it('Feature: haunted-story, Property 6: an unchanged state says nothing, in every phase', () => {
    // **Validates: Requirements 3.5**
    fc.assert(
      fc.property(phaseArb, fc.nat(100000), fc.boolean(), (phase, now, speaking) => {
        const s = inPhase(phase);
        expect(speechFor(s, s, now, { ...M, speaking }).utterances).toEqual([]);
      }),
      RUNS,
    );
  });

  it('staying in a phase does not repeat its line', () => {
    expect(say(inPhase('yoga'), inPhase('yoga', { hint: undefined }))).toEqual([]);
    expect(say(inPhase('breath'), inPhase('breath'))).toEqual([]);
  });
});
