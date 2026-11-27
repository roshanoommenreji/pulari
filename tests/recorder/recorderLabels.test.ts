import { describe, expect, it } from 'vitest';
import { RecorderState, type RecorderLabels } from '../../dev/recorder/recorderState';
import { parseFixture, serializeFixture } from '../../src/detector';
import { buildBodyPose } from '../generators/bodyPose';

const START_MS = 1000;
const STEP_MS = 33;

function newState(): RecorderState {
  return new RecorderState({ countdownSeconds: 0, moveDurationMs: 1000 });
}

/** Records a short session with still frames and returns the saved fixture. */
function record(labels: RecorderLabels, mutate?: () => void) {
  const state = newState();
  const started = state.start(labels, START_MS);
  if (!started.ok) throw new Error(started.error.message);
  mutate?.();
  let t = START_MS;
  while (state.phase !== 'move') {
    state.onFrame(buildBodyPose({ kneeLeftDeg: 178, kneeRightDeg: 178, timestampMs: t }));
    t += STEP_MS;
    if (t > START_MS + 20000) throw new Error('calibration did not finish');
  }
  state.onFrame(buildBodyPose({ kneeLeftDeg: 178, kneeRightDeg: 178, timestampMs: t }));
  const result = state.stop(t + STEP_MS);
  if (!result.ok) throw new Error(result.error.message);
  return { state, fixture: result.fixture };
}

function startError(labels: RecorderLabels): string | undefined {
  const result = newState().start(labels, START_MS);
  return result.ok ? undefined : result.error.kind;
}

describe('RecorderState labels', () => {
  it('snapshots labels at start so later input changes do not reach the fixture', () => {
    const labels: RecorderLabels = {
      moveId: 'ashva-vadivu',
      playMode: 'standing',
      expectedReps: 3,
      perSide: { left: 1, right: 2 },
      notes: '  first take  ',
    };
    const { state, fixture } = record(labels, () => {
      labels.moveId = 'gaja-vadivu';
      labels.expectedReps = 9;
      labels.notes = 'changed';
      if (labels.perSide !== undefined) labels.perSide.left = 5;
    });
    expect(fixture.moveId).toBe('ashva-vadivu');
    expect(fixture.expected).toEqual({ kind: 'reps', count: 3, perSide: { left: 1, right: 2 } });
    expect(fixture.notes).toBe('first take');
    expect(state.savedLabels).toMatchObject({
      moveId: 'ashva-vadivu',
      playMode: 'standing',
      expectedText: '3 reps (left 1, right 2)',
    });
  });

  it('writes side, Support_Aid and Hold_Target into replay for a sided hold', () => {
    const { fixture } = record({
      moveId: 'vrikshasana',
      playMode: 'standing',
      expectedHoldResult: 'complete',
      side: 'left',
      supportAid: true,
      targetMs: 2000,
      notes: '   ',
    });
    expect(fixture.replay).toEqual({ side: 'left', supportAid: true, targetMs: 2000 });
    expect(fixture.expected).toEqual({ kind: 'hold', result: 'complete', completeCount: 1, brokenCount: 0 });
    expect(fixture.notes).toBeUndefined();
  });

  it('omits replay for rep moves and writes guidance kinds in order', () => {
    expect(record({ moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 1, side: 'left' }).fixture.replay).toBeUndefined();
    const { fixture } = record({
      moveId: 'gaja-vadivu',
      playMode: 'standing',
      expectedGuidance: ['too-close', 'body-not-in-view'],
    });
    expect(fixture.expected).toEqual({
      kind: 'guidance',
      events: [{ kind: 'too-close' }, { kind: 'body-not-in-view' }],
    });
  });

  it('refuses to start with a named error for bad labels', () => {
    const hold: RecorderLabels = { moveId: 'virabhadrasana-ii', playMode: 'standing', expectedHoldResult: 'broken' };
    expect(startError(hold)).toBe('missing-side');
    expect(startError({ ...hold, side: 'right', targetMs: 999 })).toBe('invalid-target-ms');
    expect(startError({ ...hold, side: 'right', targetMs: 1.5 })).toBe('invalid-target-ms');
    expect(startError({ ...hold, side: 'right', targetMs: 1000 })).toBeUndefined();
    const reps: RecorderLabels = { moveId: 'side-dodge', playMode: 'standing', expectedReps: 4 };
    expect(startError({ ...reps, perSide: { left: 1, right: 2 } })).toBe('per-side-mismatch');
    expect(startError({ ...reps, perSide: { left: 1 } })).toBe('invalid-per-side');
    expect(startError({ ...reps, perSide: { left: 2, right: 2 } })).toBeUndefined();
    expect(startError({ ...reps, expectedGuidance: [] })).toBe('missing-guidance');
    expect(startError({ ...reps, notes: 'x'.repeat(501) })).toBe('notes-too-long');
    expect(startError({ ...reps, notes: 'x'.repeat(500) })).toBeUndefined();
  });

  it('resetLabels clears everything and keeps standing', () => {
    expect(newState().resetLabels()).toEqual({ moveId: '', playMode: 'standing' });
  });

  it('has no saved labels before start, and the returned snapshot is a copy', () => {
    expect(newState().savedLabels).toBeUndefined();
    const { state } = record({ moveId: 'side-dodge', playMode: 'standing', expectedReps: 2, perSide: { left: 1, right: 1 } });
    const first = state.savedLabels;
    if (first === undefined) throw new Error('missing snapshot');
    first.moveId = 'gaja-vadivu';
    if (first.expected.kind === 'reps') first.expected.count = 99;
    expect(state.savedLabels).toMatchObject({ moveId: 'side-dodge', expected: { kind: 'reps', count: 2 } });
  });

  it('keeps notes only when non-empty after trimming, and limits them to 500 characters', () => {
    expect(record({ moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 0, notes: '' }).fixture.notes).toBeUndefined();
    const whitespace = record({ moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 0, notes: ' \t\n ' });
    expect(whitespace.fixture.notes).toBeUndefined();
    expect(whitespace.state.savedLabels?.notes).toBeUndefined();
    const reps: RecorderLabels = { moveId: 'gaja-vadivu', playMode: 'standing', expectedReps: 0 };
    // Trimmed length counts: 500 characters plus padding is accepted.
    const padded = record({ ...reps, notes: `  ${'x'.repeat(500)}  ` });
    expect(padded.fixture.notes).toBe('x'.repeat(500));
    expect(startError({ ...reps, notes: 'x'.repeat(501) })).toBe('notes-too-long');
    expect(startError({ ...reps, notes: ` ${'x'.repeat(501)} ` })).toBe('notes-too-long');
  });

  it('defaults hold counts from the result and accepts overrides', () => {
    const hold: RecorderLabels = { moveId: 'pranamasana', playMode: 'standing' };
    expect(record({ ...hold, expectedHoldResult: 'broken' }).fixture.expected).toEqual({
      kind: 'hold',
      result: 'broken',
      completeCount: 0,
      brokenCount: 1,
    });
    expect(record({ ...hold, expectedHoldResult: 'complete', completeCount: 2, brokenCount: 1 }).fixture.expected).toEqual({
      kind: 'hold',
      result: 'complete',
      completeCount: 2,
      brokenCount: 1,
    });
    expect(startError({ ...hold, expectedHoldResult: 'complete', brokenCount: -1 })).toBe('invalid-hold-counts');
  });

  it('leaves side and Support_Aid out of replay when they are not given, and omits replay for plain holds', () => {
    const plain = record({ moveId: 'pranamasana', playMode: 'standing', expectedHoldResult: 'complete', side: 'left', supportAid: true });
    expect(plain.fixture.replay).toBeUndefined();
    const sided = record({ moveId: 'vrikshasana', playMode: 'standing', expectedHoldResult: 'broken', side: 'right' });
    expect(sided.fixture.replay).toEqual({ side: 'right' });
    expect(sided.state.savedLabels?.replay).toEqual({ side: 'right' });
  });

  it('names the side in the error for a sided move without one', () => {
    const result = newState().start({ moveId: 'vrikshasana', playMode: 'standing', expectedHoldResult: 'complete', side: '' }, START_MS);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe('missing-side');
      expect(result.error.message.toLowerCase()).toContain('side');
    }
  });

  it('resetLabels does not clear the snapshot', () => {
    const { state } = record({ moveId: 'vrikshasana', playMode: 'standing', expectedHoldResult: 'complete', side: 'left', notes: 'kept' });
    const blank = state.resetLabels();
    expect(blank).toEqual({ moveId: '', playMode: 'standing' });
    expect(state.savedLabels).toMatchObject({ moveId: 'vrikshasana', notes: 'kept', replay: { side: 'left' } });
  });

  it('round-trips notes, replay and per-side counts through serializeFixture and parseFixture', () => {
    const hold = record({
      moveId: 'virabhadrasana-ii',
      playMode: 'standing',
      expectedHoldResult: 'complete',
      side: 'right',
      supportAid: false,
      targetMs: 3000,
      notes: ' round trip ',
    });
    const parsedHold = parseFixture(serializeFixture(hold.fixture));
    expect(parsedHold.ok).toBe(true);
    if (parsedHold.ok) {
      expect(parsedHold.fixture.notes).toBe('round trip');
      expect(parsedHold.fixture.replay).toEqual({ side: 'right', supportAid: false, targetMs: 3000 });
      expect(parsedHold.fixture.expected).toEqual(hold.fixture.expected);
    }
    const reps = record({
      moveId: 'kalari-leg-swing',
      playMode: 'standing',
      expectedReps: 3,
      perSide: { left: 2, right: 1 },
    });
    const parsedReps = parseFixture(serializeFixture(reps.fixture));
    expect(parsedReps.ok).toBe(true);
    if (parsedReps.ok) {
      expect(parsedReps.fixture.expected).toEqual({ kind: 'reps', count: 3, perSide: { left: 2, right: 1 } });
    }
  });
});
