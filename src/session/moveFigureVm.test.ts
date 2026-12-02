import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector/types';
import type { MoveRender, MoveRenderSubState, RenderState } from './renderState';
import { ROUTINE } from './routine';
import { INTRO_TEXTS } from './texts';
import { toViewModel } from './viewModel';

const BASE: RenderState = {
  screen: 'move',
  mode: 'keyboard',
  story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
  gentler: false,
  supportAid: false,
  move: undefined,
  hint: undefined,
  offerKeyboard: undefined,
  breath: undefined,
  streak: undefined,
  stopVisible: true,
  stoppedNotice: false,
};

function stateFor(moveId: MoveId, subState: MoveRenderSubState, side: 'left' | 'right' | undefined): RenderState {
  const item = ROUTINE.find((r) => r.moveId === moveId);
  if (item === undefined) throw new Error(moveId);
  const move: MoveRender = {
    moveId,
    displayName: INTRO_TEXTS[moveId].displayName,
    position: { index: 0, of: 9 },
    subState,
    side,
    progressFraction: 0,
    reps: item.kind === 'hold' ? undefined : { done: 0, target: 4 },
    hold: item.kind === 'hold' ? { heldMs: 0, targetMs: 10000 } : undefined,
    introCountdownS: subState === 'intro' ? 8 : undefined,
    getReadyCountdownS: subState === 'getReady' ? 3 : undefined,
    movingOnCountdownS: subState === 'offer' ? 10 : undefined,
    showSupportToggle: item.balance,
  };
  return { ...BASE, move };
}

describe('the view model delivers the move figure (Requirements 10.2, 10.3)', () => {
  it('asks for the full figure of the move in the Intro_Card, with the prompted side', () => {
    for (const { moveId, sides } of ROUTINE) {
      const side = sides.length > 0 ? 'left' : undefined;
      const vm = toViewModel(stateFor(moveId, 'intro', side));
      expect(vm.moveFigure).toEqual({ moveId, side, size: 'full' });
    }
  });

  it('carries no move figure in any Compact_Step: playing, hinted, offer, get-ready or recalibrating (Requirement 10.3)', () => {
    for (const { moveId, sides } of ROUTINE) {
      const side = sides.length > 0 ? 'right' : undefined;
      for (const subState of ['playing', 'hinted', 'offer', 'getReady', 'recalibrating'] as const) {
        const vm = toViewModel(stateFor(moveId, subState, side));
        expect(vm.layout, `${moveId} ${subState}`).toBe('compact');
        expect(vm.moveFigure, `${moveId} ${subState}`).toBeUndefined();
      }
    }
  });

  it('keeps the calibration figure at the get-ready and recalibrating steps', () => {
    for (const subState of ['getReady', 'recalibrating'] as const) {
      expect(toViewModel(stateFor('gaja-vadivu', subState, undefined)).figure).toBe('calibration');
    }
  });

  it('draws no move figure on get-ready, recalibrating and non-Move screens', () => {
    for (const subState of ['getReady', 'recalibrating'] as const) {
      expect(toViewModel(stateFor('gaja-vadivu', subState, undefined)).moveFigure).toBeUndefined();
    }
    expect(toViewModel({ ...BASE, screen: 'title', move: undefined }).moveFigure).toBeUndefined();
    expect(toViewModel({ ...BASE, screen: 'breath', move: undefined }).moveFigure).toBeUndefined();
  });
});
