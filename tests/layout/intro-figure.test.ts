// haunted-ui-and-audio Requirement 10.13 (polish pass, task 7.2). Pure, node environment.
// For all nine moves and both sides at the eight Fit_Sizes, the drawn box of the Intro_Card figure is
// 75% to 85% of the Figure_Reserve's height and lies inside the Figure_Reserve. The Figure_Reserve is
// the right 26% (FIGURE_RESERVE) of the card's inner width, over the card's inner height. The card's
// height is the estimate of src/ui/layoutEstimate.ts (the same one the overflow test uses), with and
// without a hint and with and without the gentler option, so the figure is checked on the shortest
// and on the tallest card. The floor is not lowered for height-bound cases. A width-bound case (A27) takes the full slot width and is listed in WIDTH_BOUND.
import { describe, expect, it } from 'vitest';
import type { GuidanceKind, MoveId } from '../../src/detector';
import { FIGURES, INTRO_FIGURE_FILL, introFigureBox, moveFigureShape } from '../../src/game/figures';
import type { RenderHint, RenderState } from '../../src/session/renderState';
import { HINT_PRIORITY } from '../../src/session/renderState';
import { ROUTINE } from '../../src/session/routine';
import { HINT_TEXTS, INTRO_TEXTS } from '../../src/session/texts';
import { toViewModel } from '../../src/session/viewModel';
import { FIGURE_RESERVE, PADDING_VH, planRegions } from '../../src/ui/hudLayout';
import { estimateRegion } from '../../src/ui/layoutEstimate';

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

const MIN_RATIO = 0.75;
const MAX_RATIO = 0.85;

/** The width-bound cases seen (design decision A27): the figure takes the full slot width, below 75% of the height. */
const WIDTH_BOUND: readonly string[] = ['virabhadrasana-ii@1280x800'];

const BASE: RenderState = {
  screen: 'move',
  mode: undefined,
  story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
  gentler: false,
  supportAid: true,
  move: undefined,
  hint: undefined,
  offerKeyboard: undefined,
  breath: undefined,
  streak: undefined,
  stopVisible: true,
  stoppedNotice: false,
};

function introState(moveId: MoveId, side: 'left' | 'right' | undefined, gentler: boolean, hint: RenderHint | undefined): RenderState {
  const item = ROUTINE.find((r) => r.moveId === moveId);
  if (item === undefined) throw new Error(`no routine item for ${moveId}`);
  return {
    ...BASE,
    gentler,
    hint,
    move: {
      moveId,
      displayName: INTRO_TEXTS[moveId].displayName,
      position: { index: 0, of: 9 },
      subState: 'intro',
      side,
      progressFraction: 0,
      reps: item.kind === 'hold' ? undefined : { done: 0, target: 5 },
      hold: item.kind === 'hold' ? { heldMs: 0, targetMs: 10000 } : undefined,
      introCountdownS: 8,
      getReadyCountdownS: undefined,
      movingOnCountdownS: undefined,
      showSupportToggle: item.balance,
    },
  };
}

const HINTS: ReadonlyArray<RenderHint | undefined> = [
  undefined,
  ...(HINT_PRIORITY as ReadonlyArray<GuidanceKind>).map((kind): RenderHint => ({ kind, text: HINT_TEXTS[kind] })),
];

interface Slot {
  readonly w: number;
  readonly h: number;
}

/** The Figure_Reserve in pixels for one Intro_Card: 26% of the inner width, the whole inner height. */
function slotOf(state: RenderState, viewportW: number, viewportH: number): Slot {
  const vm = toViewModel(state);
  const plan = planRegions(vm).find((p) => p.region === 'intro');
  if (plan === undefined) throw new Error('no intro plan');
  const e = estimateRegion(vm.layout, plan, viewportW, viewportH);
  const pad = (PADDING_VH / 100) * viewportH;
  return { w: FIGURE_RESERVE * (e.availableWidthPx - 2 * pad), h: e.heightPx - 2 * pad };
}

describe('introFigureBox (R10.13)', () => {
  it('takes 0.80 of the slot height and keeps the frame aspect when the width fits', () => {
    expect(INTRO_FIGURE_FILL).toBe(0.8);
    expect(introFigureBox(400, 500, 0.5)).toEqual({ width: 200, height: 400 });
  });

  it('narrows to the slot width, and only then (the aspect is kept)', () => {
    const b = introFigureBox(300, 500, 1);
    expect(b.width).toBe(300);
    expect(b.height).toBe(300);
    expect(introFigureBox(400, 500, 1)).toEqual({ width: 400, height: 400 });
  });

  it('gives an empty box for a slot or aspect that is not above 0', () => {
    expect(introFigureBox(0, 100, 1)).toEqual({ width: 0, height: 0 });
    expect(introFigureBox(100, -1, 1)).toEqual({ width: 0, height: 0 });
    expect(introFigureBox(100, 100, 0)).toEqual({ width: 0, height: 0 });
    expect(introFigureBox(100, 100, Number.NaN)).toEqual({ width: 0, height: 0 });
  });
});

describe('the Intro_Card figure layout at the eight Fit_Sizes (R10.13)', () => {
  it.each(FIT_SIZES.map((s) => [`${s[0]}x${s[1]}`, s] as const))(
    '%s: all nine moves and both sides draw 75% to 85% of the Figure_Reserve height (or its full width when width-bound), inside it',
    (_name, [w, h]) => {
      const problems: string[] = [];
      const widthBound = new Set<string>();
      let checked = 0;
      for (const { moveId } of ROUTINE) {
        const sided = FIGURES[moveId].sided;
        const sides: ReadonlyArray<'left' | 'right' | undefined> = sided ? ['left', 'right'] : [undefined];
        for (const side of sides) {
          const shape = moveFigureShape(moveId, side, 0, false);
          if (shape === undefined) throw new Error(`no figure for ${moveId}`);
          const aspect = shape.width / shape.height;
          for (const gentler of [false, true]) {
            for (const hint of HINTS) {
              const slot = slotOf(introState(moveId, side, gentler, hint), w, h);
              const box = introFigureBox(slot.w, slot.h, aspect);
              const ratio = box.height / slot.h;
              checked += 1;
              const where = `${moveId} ${side ?? '-'} gentler=${gentler} hint=${hint?.kind ?? 'none'}: slot ${Math.round(slot.w)}x${Math.round(slot.h)}, box ${Math.round(box.width)}x${Math.round(box.height)}, ratio ${ratio.toFixed(3)}`;
              // Width-bound (A27): the box takes the full slot width, and may be below the 75% floor.
              // Only a figure that is width-bound AND under the floor needs the exemption; a width-bound figure
              // that still reaches 75% is checked like any other.
              if (Math.abs(box.width - slot.w) <= 0.5 && ratio < MIN_RATIO - 1e-9) {
                widthBound.add(`${moveId}@${w}x${h}`);
              } else if (ratio < MIN_RATIO - 1e-9 || ratio > MAX_RATIO + 1e-9) {
                problems.push(`ratio: ${where}`);
              }
              if (box.width > slot.w + 1e-9 || box.height > slot.h + 1e-9) problems.push(`outside: ${where}`);
              // The box keeps the frame's shape, so the size does not change while the figure moves or flips.
              expect(box.width / box.height).toBeCloseTo(aspect, 9);
            }
          }
        }
      }
      expect(checked).toBeGreaterThan(0);
      expect(problems).toEqual([]);
      // A new width-bound case fails here and must be noticed (design decision A27).
      expect([...widthBound].sort()).toEqual(WIDTH_BOUND.filter((n) => n.endsWith(`@${w}x${h}`)).sort());
    },
  );

  it('the frame of a move is the same on both sides and through the animation, so the box does not change', () => {
    for (const { moveId } of ROUTINE) {
      const first = moveFigureShape(moveId, 'left', 0, false);
      for (const side of ['left', 'right'] as const) {
        for (const ms of [0, 1200, 2500, 4000, 5000, 7600, 12000]) {
          const s = moveFigureShape(moveId, side, ms, false);
          expect(s?.width).toBeCloseTo(first?.width ?? NaN, 9);
          expect(s?.height).toBeCloseTo(first?.height ?? NaN, 9);
        }
      }
    }
  });

  it('reports a ratio below the floor (control): a slot far too narrow for a wide frame', () => {
    const b = introFigureBox(50, 400, 1.5);
    expect(b.height / 400).toBeLessThan(MIN_RATIO);
  });
});
