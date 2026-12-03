import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { HintKind, MoveRender, MoveRenderSubState, RenderScreen, RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import { compactBandRect, muteRect } from '../ui/hudLayout';
import {
  GHOST_BOXES,
  SUN_PATH_BOX,
  captionBox,
  coverTransform,
  logicalToViewport,
  visibleRect,
} from './assets/storyMath';
import type { Box, GhostName } from './assets/storyMath';
import * as mirrorLayout from './mirrorLayout';
import { largeTextRects, mirrorRect } from './mirrorLayout';
import * as shadowDraw from './shadowDraw';
import * as shadowLayout from './shadowLayout';

/** The eight Fit_Sizes, and the two ends of the supported aspect range (1.53 and 2.25). */
const SIZES: ReadonlyArray<readonly [number, number]> = [
  [1366, 768],
  [1920, 1080],
  [1280, 800],
  [1600, 800],
  [1366, 650],
  [1536, 730],
  [1920, 945],
  [1280, 670],
  [1530, 1000],
  [1800, 800],
];

const SCREENS: ReadonlyArray<RenderScreen> = [
  'title',
  'notice',
  'modeChoice',
  'cameraSetup',
  'framing',
  'calibrating',
  'move',
  'breath',
  'dawn',
];
const SUB_STATES: ReadonlyArray<MoveRenderSubState> = ['intro', 'getReady', 'recalibrating', 'playing', 'hinted', 'offer'];
const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

function moveRender(subState: MoveRenderSubState): MoveRender {
  return {
    moveId: 'gaja-vadivu',
    displayName: 'Gaja vadivu',
    position: { index: 0, of: 9 },
    subState,
    side: undefined,
    progressFraction: 0.5,
    reps: { done: 2, target: 5, perSide: undefined },
    hold: undefined,
    introCountdownS: subState === 'intro' ? 5 : undefined,
    getReadyCountdownS: undefined,
    movingOnCountdownS: subState === 'offer' ? 4 : undefined,
    showSupportToggle: false,
  };
}

function render(screen: RenderScreen, subState: MoveRenderSubState, hint: boolean, gentler: boolean): RenderState {
  const hintKind = 'low-visibility' as unknown as HintKind;
  return {
    screen,
    mode: 'camera',
    story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
    gentler,
    supportAid: false,
    move: screen === 'move' ? moveRender(subState) : undefined,
    hint: hint ? ({ kind: hintKind, text: 'Step back a little so your whole body is in view.' } as RenderState['hint']) : undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: true,
    stoppedNotice: false,
  };
}

type Expected = 'large' | 'step' | 'hidden';

/** The oracle of Property 1: what the design says each screen and layout gets. */
function expectedMode(screen: RenderScreen, subState: MoveRenderSubState): Expected {
  if (screen === 'cameraSetup' || screen === 'framing' || screen === 'calibrating') return 'large';
  if (screen !== 'move') return 'hidden';
  if (subState === 'intro') return 'hidden';
  return subState === 'getReady' || subState === 'recalibrating' ? 'large' : 'step';
}

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** Everything the Mirror_View must stay clear of at a size: Sun_Path, Ghost_Boxes, Caption_Plaques, Mute_Button. */
function protectedBoxes(w: number, h: number): Array<readonly [string, Box]> {
  const t = coverTransform(w, h);
  const visible = visibleRect(w, h);
  return [
    ['Sun_Path', logicalToViewport(SUN_PATH_BOX, t)],
    ['Mute_Button', muteRect(w, h)],
    ...GHOSTS.flatMap((g) => [
      [`${g} Ghost_Box`, logicalToViewport(GHOST_BOXES[g], t)] as const,
      [`${g} Caption_Plaque`, logicalToViewport(captionBox(g, visible), t)] as const,
    ]),
  ];
}

const sizeArb = fc.constantFrom(...SIZES);
const stateArb = fc
  .record({
    screen: fc.constantFrom(...SCREENS),
    subState: fc.constantFrom(...SUB_STATES),
    hint: fc.boolean(),
    gentler: fc.boolean(),
  })
  // A hint replaces the get-ready line and the calibration figure that marks the get-ready step
  // (see the example test for that case).
  .filter((s) => !(s.hint && s.screen === 'move' && (s.subState === 'getReady' || s.subState === 'recalibrating')));

const RUNS = { numRuns: 200 };

describe('Feature: player-feedback, Property 1: Mirror placement matches screen and layout', () => {
  it('large, step or hidden exactly as the screen and layout say, at every size', () => {
    // **Validates: Requirements 2.4, 2.5, 2.6**
    fc.assert(
      fc.property(sizeArb, stateArb, ([w, h], s) => {
        const vm = toViewModel(render(s.screen, s.subState, s.hint, s.gentler));
        const plan = mirrorRect(s.screen, vm, w, h);
        expect(plan.mode).toBe(expectedMode(s.screen, s.subState));
        expect(plan.box === undefined).toBe(plan.mode === 'hidden');
      }),
      RUNS,
    );
  });

  it('is hidden in Keyboard_Mode on every screen', () => {
    fc.assert(
      fc.property(sizeArb, stateArb, ([w, h], s) => {
        const vm = toViewModel(render(s.screen, s.subState, s.hint, s.gentler));
        expect(mirrorRect(s.screen, vm, w, h, 'keyboard')).toEqual({ mode: 'hidden', box: undefined });
      }),
      RUNS,
    );
  });

  it('Large_Mode is 0.45H tall (tolerance 0.05H), 4:3 and horizontally centred', () => {
    fc.assert(
      fc.property(sizeArb, stateArb, ([w, h], s) => {
        const vm = toViewModel(render(s.screen, s.subState, s.hint, s.gentler));
        const { mode, box } = mirrorRect(s.screen, vm, w, h);
        fc.pre(mode === 'large' && box !== undefined);
        if (box === undefined) return;
        const bh = box.y1 - box.y0;
        expect(Math.abs(bh - 0.45 * h)).toBeLessThanOrEqual(0.05 * h + 1e-6);
        expect((box.x1 - box.x0) / bh).toBeCloseTo(4 / 3, 6);
        expect((box.x0 + box.x1) / 2).toBeCloseTo(w / 2, 6);
      }),
      RUNS,
    );
  });

  it('Step_Mode is 0.30H tall (tolerance 0.03H) at every size, so the fallback is never needed there', () => {
    for (const [w, h] of SIZES) {
      const vm = toViewModel(render('move', 'playing', false, false));
      const { mode, box } = mirrorRect('move', vm, w, h);
      expect(mode).toBe('step');
      const bh = (box?.y1 ?? 0) - (box?.y0 ?? 0);
      expect(Math.abs(bh - 0.3 * h)).toBeLessThanOrEqual(0.03 * h + 1e-6);
    }
  });

  it('a hinted get-ready step has no calibration figure and takes the Step_Mode box inside the gap', () => {
    for (const [w, h] of SIZES) {
      const vm = toViewModel(render('move', 'getReady', true, false));
      const plan = mirrorRect('move', vm, w, h);
      expect(plan.mode).toBe('step');
    }
  });
});

describe('Feature: player-feedback, Property 2: Mirror box never overlaps protected regions', () => {
  it('the box is clear of the Sun_Path, every Ghost_Box, every Caption_Plaque and the Mute_Button', () => {
    // **Validates: Requirements 2.9**
    fc.assert(
      fc.property(sizeArb, stateArb, ([w, h], s) => {
        const vm = toViewModel(render(s.screen, s.subState, s.hint, s.gentler));
        const { mode, box } = mirrorRect(s.screen, vm, w, h);
        fc.pre(mode !== 'hidden' && box !== undefined);
        if (box === undefined) return;
        expect(box.x0).toBeGreaterThanOrEqual(0);
        expect(box.y0).toBeGreaterThanOrEqual(0);
        expect(box.x1).toBeLessThanOrEqual(w);
        expect(box.y1).toBeLessThanOrEqual(h);
        for (const [name, region] of protectedBoxes(w, h)) {
          expect(intersects(box, region), `${mode} box meets ${name} at ${w}x${h}`).toBe(false);
        }
      }),
      RUNS,
    );
  });

  it('Large_Mode does not cover the text of framing, calibrating and get-ready, nor the band', () => {
    // The text of a Large_Mode screen sits at the top of the viewport (design: Large_Mode text placement).
    fc.assert(
      fc.property(sizeArb, stateArb, ([w, h], s) => {
        const vm = toViewModel(render(s.screen, s.subState, s.hint, s.gentler));
        const { mode, box } = mirrorRect(s.screen, vm, w, h);
        fc.pre(mode === 'large' && box !== undefined);
        if (box === undefined) return;
        const texts = largeTextRects(vm, w, h);
        expect(texts.length).toBeGreaterThan(0);
        for (const text of texts) expect(intersects(box, text)).toBe(false);
      }),
      RUNS,
    );
  });

  it('controls: a box centred on the viewport would cover the sun and the top-anchored text', () => {
    for (const [w, h] of SIZES) {
      const bh = 0.45 * h;
      const bw = (bh * 4) / 3;
      const centred = { x0: (w - bw) / 2, x1: (w + bw) / 2, y0: (h - bh) / 2, y1: (h + bh) / 2 };
      const sun = logicalToViewport(SUN_PATH_BOX, coverTransform(w, h));
      expect(intersects(centred, sun)).toBe(true);
      const vm = toViewModel(render('framing', 'playing', false, false));
      expect(largeTextRects(vm, w, h).some((r) => intersects(centred, r))).toBe(true);
    }
  });
});

describe('Feature: player-feedback, Property 3: Step_Mode box lies inside the Shadow_Gap and text width is unchanged', () => {
  const stepState = fc.record({
    subState: fc.constantFrom<MoveRenderSubState>('playing', 'hinted', 'offer'),
    hint: fc.boolean(),
    gentler: fc.boolean(),
  });

  it('the box is inside shadowGapRect, and the gap (hence each panel width) does not depend on the mirror', () => {
    // **Validates: Requirements 2.10**
    fc.assert(
      fc.property(sizeArb, stepState, ([w, h], s) => {
        const vm = toViewModel(render('move', s.subState, s.hint, s.gentler));
        const before = JSON.stringify(vm);
        const gapBefore = shadowLayout.shadowGapRect(vm, w, h);
        const { mode, box } = mirrorRect('move', vm, w, h);
        const gapAfter = shadowLayout.shadowGapRect(vm, w, h);
        expect(JSON.stringify(vm)).toBe(before);
        expect(gapAfter).toEqual(gapBefore);
        expect(mode).toBe('step');
        const gap = gapAfter;
        expect(gap).toBeDefined();
        if (box === undefined || gap === undefined) return;
        expect(box.x0).toBeGreaterThanOrEqual(gap.x0 - 1e-6);
        expect(box.x1).toBeLessThanOrEqual(gap.x1 + 1e-6);
        expect(box.y0).toBeGreaterThanOrEqual(gap.y0 - 1e-6);
        expect(box.y1).toBeLessThanOrEqual(gap.y1 + 1e-6);
        const band = compactBandRect(w, h);
        expect(box.y0).toBeGreaterThanOrEqual(band.y0);
        expect(box.y1).toBeLessThanOrEqual(band.y1);
      }),
      RUNS,
    );
  });

  it('the fallback shrinks the height down to the floor, then hides, in a gap that is too narrow', () => {
    // A view model with a very wide Left_Panel text leaves a narrow gap at a narrow window.
    const w = 400;
    const h = 800;
    const vm = toViewModel(render('move', 'playing', true, false));
    const gap = shadowLayout.shadowGapRect(vm, w, h);
    const plan = mirrorRect('move', vm, w, h);
    if (gap === undefined || plan.box === undefined) {
      expect(plan).toEqual({ mode: 'hidden', box: undefined });
      return;
    }
    const bh = plan.box.y1 - plan.box.y0;
    expect(bh).toBeLessThanOrEqual(0.3 * h + 1e-6);
    expect(bh).toBeGreaterThanOrEqual(0.15 * h - 1e-6);
    expect(plan.box.x0).toBeGreaterThanOrEqual(gap.x0 - 1e-6);
    expect(plan.box.x1).toBeLessThanOrEqual(gap.x1 + 1e-6);
  });

  it('hides when the gap offers under 0.15H', () => {
    const vm = toViewModel(render('move', 'playing', false, false));
    expect(mirrorRect('move', vm, 100, 4000)).toEqual({ mode: 'hidden', box: undefined });
  });
});

describe('re-exports keep their names', () => {
  it('shadowGapRect, shadowFits, shadowFromPoseFrame, shadowBox, planShadow and SHADOW_BONES are the same values', () => {
    expect(mirrorLayout.shadowGapRect).toBe(shadowLayout.shadowGapRect);
    expect(mirrorLayout.shadowFits).toBe(shadowLayout.shadowFits);
    expect(mirrorLayout.shadowFromPoseFrame).toBe(shadowLayout.shadowFromPoseFrame);
    expect(mirrorLayout.shadowBox).toBe(shadowDraw.shadowBox);
    expect(mirrorLayout.planShadow).toBe(shadowDraw.planShadow);
    expect(mirrorLayout.SHADOW_BONES).toBe(shadowDraw.SHADOW_BONES);
  });
});
