// Requirement 24, criteria 20 to 22 (design D77): the real path from the machine to the view model.
// A Vrikshasana hold with the foot on the knee never progresses, so the Skip_Offer appears after
// 45 s and the safety hint must stay visible there.
import { describe, expect, it } from 'vitest';
import { GET_READY_MS, INPUT_GUARD_MS, NO_PROGRESS_MS } from './constants';
import { toRenderState } from './renderState';
import { ROUTINE } from './routine';
import { createInitialState, dispatch } from './sessionMachine';
import { HINT_CAMERA_STOPPED, HINT_LAST_POSITION, HINT_TEXTS } from './texts';
import type { SessionInput, SessionState } from './types';
import { toViewModel } from './viewModel';

class Run {
  state: SessionState = createInitialState();
  now = 1000;
  send(input: SessionInput, advanceMs = INPUT_GUARD_MS): SessionState {
    this.now += advanceMs;
    this.state = dispatch(this.state, input, this.now);
    return this.state;
  }
}

const KNEE_HINT = 'Rest your foot on your calf or inner thigh, not your knee.';

/** A camera session playing Vrikshasana (recalibrated, no hint yet). */
function atVrikshasanaPlaying(): Run {
  const run = new Run();
  run.send({ kind: 'startSession' });
  run.send({ kind: 'acknowledgeNotice' });
  run.send({ kind: 'chooseMode', mode: 'camera' });
  run.send({ kind: 'cameraReady' });
  run.send({ kind: 'bodyInView' });
  run.send({ kind: 'calibrationOk' });
  const index = ROUTINE.findIndex((r) => r.moveId === 'vrikshasana');
  for (let i = 0; i < index; i += 1) run.send({ kind: 'skip' });
  run.send({ kind: 'moveReady' });
  run.send({ kind: 'tick' }, GET_READY_MS);
  run.send({ kind: 'recalibrationOk' });
  expect(run.state.activeMove?.subState).toBe('playing');
  return run;
}

function offerOf(run: Run) {
  const render = toRenderState(run.state, run.now);
  return { render, vm: toViewModel(render) };
}

describe('the skip offer with a safety hint (R24.21, R24.22)', () => {
  it('shows the foot-near-knee hint in place of "No rush." in Vrikshasana', () => {
    expect(HINT_TEXTS['foot-near-knee']).toBe(KNEE_HINT);
    const run = atVrikshasanaPlaying();
    run.send({ kind: 'hintShown', guidance: 'foot-near-knee' });
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    expect(run.state.activeMove?.subState).toBe('offer');

    const { render, vm } = offerOf(run);
    expect(render.move?.moveId).toBe('vrikshasana');
    expect(render.hint).toEqual({ kind: 'foot-near-knee', text: KNEE_HINT });
    expect(vm.layout).toBe('compact');
    expect(vm.hint).toBe(KNEE_HINT);
    expect(vm.headline).toBe('');
    expect(vm.headline).not.toBe('No rush.');
    expect(vm.countdown?.label).toBe('Moving on in 10 s');
    const ids = vm.buttons.map((b) => b.id);
    expect(ids).not.toContain('gentler');
    expect(ids).toEqual(expect.arrayContaining(['skip', 'stop', 'toggleSupportAid']));
    expect(vm.buttons.find((b) => b.id === 'toggleSupportAid')?.label).toBe('Chair or wall');
  });

  it('still turns Gentler on with the G key input while the button is hidden', () => {
    const run = atVrikshasanaPlaying();
    run.send({ kind: 'hintShown', guidance: 'foot-near-knee' });
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    run.send({ kind: 'setGentler' });
    expect(run.state.gentler).toBe(true);
    expect(run.state.activeMove?.subState).toBe('playing');
    // The offer was cancelled (R10.12); the hint is on the playing step now.
    expect(offerOf(run).vm.hint).toBe(KNEE_HINT);
  });

  it('shows the first active allowed guidance when both non-gating guidances are active', () => {
    const run = atVrikshasanaPlaying();
    run.send({ kind: 'hintShown', guidance: 'foot-near-knee' });
    run.send({ kind: 'hintShown', guidance: 'keep-feet-grounded' });
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    expect(run.state.activeMove?.subState).toBe('offer');
    expect(offerOf(run).render.hint?.kind).toBe('keep-feet-grounded');
    expect(offerOf(run).vm.hint).toBe(HINT_TEXTS['keep-feet-grounded']);
  });

  it('shows "No rush." and the Gentler button when no hint is active', () => {
    const run = atVrikshasanaPlaying();
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    const { vm } = offerOf(run);
    expect(vm.hint).toBeUndefined();
    expect(vm.headline).toBe('No rush.');
    expect(vm.buttons.map((b) => b.id)).toContain('gentler');
  });

  it('shows no "last position" hint on the offer and shows it again when the offer ends', () => {
    const run = atVrikshasanaPlaying();
    run.state = {
      ...run.state,
      activeMove: run.state.activeMove === undefined ? undefined : { ...run.state.activeMove, usedPreviousProfile: true },
    };
    expect(offerOf(run).render.hint).toEqual({ kind: 'last-position', text: HINT_LAST_POSITION });
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    expect(run.state.activeMove?.subState).toBe('offer');
    expect(offerOf(run).render.hint).toBeUndefined();
    expect(offerOf(run).vm.headline).toBe('No rush.');
    run.send({ kind: 'setGentler' }); // the offer ends: back to playing
    expect(offerOf(run).render.hint).toEqual({ kind: 'last-position', text: HINT_LAST_POSITION });
  });

  it('shows the camera-stopped hint on the offer in place of "No rush."', () => {
    const run = atVrikshasanaPlaying();
    run.send({ kind: 'tick' }, NO_PROGRESS_MS);
    run.send({ kind: 'cameraLost' });
    const { vm, render } = offerOf(run);
    expect(render.move?.subState).toBe('offer');
    expect(vm.hint).toBe(HINT_CAMERA_STOPPED);
    expect(vm.headline).toBe('');
    expect(vm.buttons.map((b) => b.id)).not.toContain('gentler');
  });
});
