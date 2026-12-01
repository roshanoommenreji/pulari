import { describe, expect, it } from 'vitest';
import type { MoveRender, MoveRenderSubState, RenderState } from '../session/renderState';

type MoveId = MoveRender['moveId'];
import { ROUTINE } from '../session/routine';
import { INTRO_TEXTS } from '../session/texts';
import { toViewModel } from '../session/viewModel';
import { compactFigureHeightPx } from './compactFigure';
import { COMPACT_BAND, COMPACT_FIGURE_MAX_VH, COMPACT_FIGURE_MIN_VH, planRegions } from './hudLayout';
import { estimateRegion } from './layoutEstimate';

/** The eight fit sizes (R24.15). */
const FIT_SIZES: ReadonlyArray<readonly [number, number]> = [
  [1366, 768],
  [1920, 1080],
  [1280, 800],
  [1600, 800],
  [1366, 650],
  [1536, 730],
  [1920, 945],
  [1280, 670],
];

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

function stateFor(moveId: MoveId, subState: MoveRenderSubState): RenderState {
  const item = ROUTINE.find((r) => r.moveId === moveId);
  if (item === undefined) throw new Error(moveId);
  const sided = item.sides.length > 0;
  const move: MoveRender = {
    moveId,
    displayName: INTRO_TEXTS[moveId].displayName,
    position: { index: 0, of: 9 },
    subState,
    side: sided ? 'right' : undefined,
    progressFraction: 0.5,
    reps: item.kind === 'hold' ? undefined : { done: 4, target: 4, perSide: sided ? { left: 10, right: 10, cap: 2 } : undefined },
    hold: item.kind === 'hold' ? { heldMs: 10000, targetMs: 10000 } : undefined,
    introCountdownS: subState === 'intro' ? 8 : undefined,
    getReadyCountdownS: undefined,
    movingOnCountdownS: subState === 'offer' ? 10 : undefined,
    showSupportToggle: item.balance,
  };
  return { ...BASE, move };
}

describe('the compact move figure fit check (task 3.3, cuttable)', () => {
  it('is present, between the minimum and maximum height, and fits above the count at the eight fit sizes', () => {
    for (const { moveId } of ROUTINE) {
      for (const subState of ['playing', 'hinted', 'offer'] as const) {
        const vm = toViewModel(stateFor(moveId, subState));
        expect(vm.moveFigure?.size).toBe('compact');
        for (const [w, h] of FIT_SIZES) {
          const px = compactFigureHeightPx(vm, w, h);
          const where = `${moveId} ${subState} ${w}x${h}`;
          expect(px, where).toBeGreaterThanOrEqual((COMPACT_FIGURE_MIN_VH / 100) * h - 1);
          expect(px, where).toBeLessThanOrEqual((COMPACT_FIGURE_MAX_VH / 100) * h);
          const plan = planRegions(vm).find((p) => p.region === 'right');
          const e = estimateRegion(vm.layout, plan as NonNullable<typeof plan>, w, h);
          const band = (COMPACT_BAND.y1 - COMPACT_BAND.y0) * h;
          expect(e.heightPx + px + 0.01 * h, where).toBeLessThanOrEqual(band);
        }
      }
    }
  });

  it('is absent (0) when the Right_Panel leaves no room, and for a step without a count', () => {
    const vm = toViewModel(stateFor('gaja-vadivu', 'playing'));
    // A short window: the count alone fills the band.
    expect(compactFigureHeightPx(vm, 1366, 320)).toBe(0);
    const intro = toViewModel(stateFor('gaja-vadivu', 'intro'));
    expect(compactFigureHeightPx(intro, 1366, 768)).toBe(0);
  });
});
