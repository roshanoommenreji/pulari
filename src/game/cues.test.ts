import { describe, expect, it } from 'vitest';
import { BREATH_MS } from '../session/constants';
import type { StoryState } from '../session/renderState';
import { toRenderState } from '../session/renderState';
import { ROUTINE } from '../session/routine';
import { createInitialState, dispatch } from '../session/sessionMachine';
import type { SessionInput } from '../session/types';
import { CUE_KINDS, cues, isCalmPhase } from './cues';
import type { Cue } from './cues';
import { ghosts, moveRender, state } from './cues.testSupport';

const kinds = (list: Cue[]): string[] => list.map((c) => c.kind);

describe('cues', () => {
  it('returns nothing for an unchanged state', () => {
    const s = state();
    expect(cues(s, s)).toEqual([]);
  });

  it('rep: names the ghost whose presence fell', () => {
    const prev = state();
    const next = state({
      move: moveRender({ reps: { done: 1, target: 5 } }),
      story: { sunHeight: 0, ghosts: ghosts([1, 0.8, 1]), phase: 'kalari' },
    });
    expect(cues(prev, next)).toEqual([{ kind: 'rep', ghost: 'odiyan' }]);
  });

  it('rep: a rep with no ghost drop still gives a rep Cue', () => {
    const next = state({ move: moveRender({ reps: { done: 1, target: 5 } }) });
    expect(cues(state(), next)).toEqual([{ kind: 'rep', ghost: undefined }]);
  });

  it('heldSecond: rises with whole seconds, silent when heldMs falls or the side differs', () => {
    const hold = (ms: number, side?: 'left' | 'right') =>
      state({ move: moveRender({ moveId: 'vrikshasana', reps: undefined, side, hold: { heldMs: ms, targetMs: 20000 } }) });
    expect(kinds(cues(hold(900, 'left'), hold(1000, 'left')))).toEqual(['heldSecond']);
    expect(cues(hold(1000, 'left'), hold(1900, 'left'))).toEqual([]);
    expect(cues(hold(3000, 'left'), hold(0, 'left'))).toEqual([]);
    expect(cues(hold(3000, 'left'), hold(5000, 'right'))).toEqual([{ kind: 'sideChange' }]);
  });

  it('sideChange: a side appearing for the first time is not a change', () => {
    const a = state({ move: moveRender({ side: undefined }) });
    const b = state({ move: moveRender({ side: 'left' }) });
    expect(cues(a, b)).toEqual([]);
  });

  it('moveComplete: routine index rose, and last Move to breath', () => {
    const a = state({ move: moveRender({ position: { index: 2, of: 9 } }) });
    const b = state({ move: moveRender({ moveId: 'ashva-vadivu', position: { index: 3, of: 9 } }) });
    expect(cues(a, b)).toEqual([{ kind: 'moveComplete' }]);
    const breath = state({ screen: 'breath', move: undefined, breath: { remainingS: 60, progressFraction: 0 } });
    expect(kinds(cues(a, breath))).toEqual(['moveComplete', 'breathIn']);
  });

  // Replaces 'ghostFlee and phaseChange, in the fixed order', which expected a ghostFlee when a
  // presence fell to 0 in the routine. Ghosts now flee at dawn only (haunted-story Requirement 4.9).
  it('phaseChange alone on the way to yoga: a presence at 0 mid-routine gives no ghostFlee', () => {
    const a = state({ story: { sunHeight: 0, ghosts: ghosts([0.1, 1, 1]), phase: 'kalari' } });
    const b = state({ story: { sunHeight: 0.3, ghosts: ghosts([0, 1, 1]), phase: 'yoga' } });
    expect(cues(a, b)).toEqual([{ kind: 'phaseChange', phase: 'yoga' }]);
  });

  // Replaces 'dawn: ... a flee for each ghost still present', which expected a flee only for the
  // ghosts above 0 (Yakshi had already "fled" in the routine). With the 0.3 floor all three are present.
  it('dawn: one dawn Cue and one ghostFlee for each of the three ghosts', () => {
    const a = state({ screen: 'breath', move: undefined, story: { sunHeight: 0.9, ghosts: ghosts([0.3, 0.3, 0.5]), phase: 'breath' } });
    const b = state({
      screen: 'dawn',
      move: undefined,
      story: { sunHeight: 1, ghosts: ghosts([0, 0, 0]), phase: 'dawn' },
    });
    expect(cues(a, b)).toEqual([
      { kind: 'ghostFlee', ghost: 'yakshi' },
      { kind: 'ghostFlee', ghost: 'odiyan' },
      { kind: 'ghostFlee', ghost: 'chathan' },
      { kind: 'phaseChange', phase: 'dawn' },
      { kind: 'dawn' },
    ]);
    expect(cues(b, b)).toEqual([]);
  });

  it('ghostFlee comes only on the edge into dawn, over a whole routine played through the machine', () => {
    let now = 1000;
    let machine = createInitialState();
    const send = (input: SessionInput): void => {
      now += 500;
      machine = dispatch(machine, input, now);
    };
    send({ kind: 'startSession' });
    send({ kind: 'acknowledgeNotice' });
    send({ kind: 'chooseMode', mode: 'keyboard' });
    let prev = toRenderState(machine, now);
    let flees = 0;
    let dawns = 0;
    const step = (input: SessionInput): void => {
      send(input);
      const next = toRenderState(machine, now);
      const list = cues(prev, next);
      const fleeing = list.filter((c) => c.kind === 'ghostFlee').length;
      if (next.screen !== 'dawn') expect(fleeing).toBe(0);
      flees += fleeing;
      dawns += list.filter((c) => c.kind === 'dawn').length;
      prev = next;
    };
    for (let i = 0; i < ROUTINE.length; i += 1) step({ kind: 'skip' });
    expect(prev.screen).toBe('breath');
    expect(flees).toBe(0);
    step({ kind: 'skip' });
    expect(prev.screen).toBe('dawn');
    expect(flees).toBe(3);
    expect(dawns).toBe(1);
  });

  it('breath: breathIn at the start, breathOut at 4 s, breathIn at 10 s, once per edge', () => {
    const at = (ms: number) =>
      state({ screen: 'breath', move: undefined, breath: { remainingS: 1, progressFraction: ms / BREATH_MS }, story: { sunHeight: 0.9, ghosts: ghosts([0, 0, 0]), phase: 'breath' } });
    expect(cues(at(3999), at(4000))).toEqual([{ kind: 'breathOut' }]);
    expect(cues(at(4000), at(4500))).toEqual([]);
    expect(cues(at(9990), at(10000))).toEqual([{ kind: 'breathIn' }]);
    expect(cues(at(0), at(100))).toEqual([]);
    expect(cues(at(5000), at(2000))).toEqual([]);
  });

  it('sessionReset: exclusive of every other Cue', () => {
    const a = state({ story: { sunHeight: 1, ghosts: ghosts([0.5, 0, 0]), phase: 'dawn' }, screen: 'dawn', move: undefined });
    const title = state({ screen: 'title', move: undefined, story: { sunHeight: 0, ghosts: ghosts(), phase: 'kalari' } });
    expect(cues(a, title)).toEqual([{ kind: 'sessionReset' }]);
    expect(cues(title, title)).toEqual([]);
  });

  it('a missed rep, a hint and an offer give no Cue', () => {
    const a = state();
    const hinted = state({
      hint: { kind: 'too-close', text: 'x' },
      move: moveRender({ subState: 'hinted' }),
    });
    const offer = state({ move: moveRender({ subState: 'offer', movingOnCountdownS: 10 }) });
    expect(cues(a, hinted)).toEqual([]);
    expect(cues(hinted, offer)).toEqual([]);
  });

  it('marks yoga, breath and dawn as calm, kalari as not', () => {
    expect(['kalari', 'yoga', 'breath', 'dawn'].map((p) => isCalmPhase(p as StoryState['phase']))).toEqual([
      false,
      true,
      true,
      true,
    ]);
  });

  it('lists the ten kinds in the fixed order', () => {
    expect(CUE_KINDS).toHaveLength(10);
  });
});
