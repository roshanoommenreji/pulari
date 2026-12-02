import { describe, expect, it } from 'vitest';
import type { MoveRender, RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import { muteRect } from '../ui/hudLayout';
import type { Rect } from '../ui/hudLayout';
import {
  GHOST_BOXES,
  SUN_PATH_BOX,
  coverTransform,
  captionBox,
  logicalToViewport,
  visibleRect,
} from './assets/storyMath';
import type { Box, GhostName } from './assets/storyMath';
import { SHADOW_BONES, planShadow, shadowBox } from './shadowDraw';
import { shadowFits, shadowGapRect } from './shadowLayout';
import type { ShadowJoints } from './shadowLayout';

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

const MOVE: MoveRender = {
  moveId: 'gaja-vadivu',
  displayName: 'Gaja vadivu',
  position: { index: 0, of: 9 },
  subState: 'playing',
  side: undefined,
  progressFraction: 0.5,
  reps: { done: 2, target: 5, perSide: undefined },
  hold: undefined,
  introCountdownS: undefined,
  getReadyCountdownS: undefined,
  movingOnCountdownS: undefined,
  showSupportToggle: false,
};

const RENDER: RenderState = {
  screen: 'move',
  mode: 'camera',
  story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
  gentler: false,
  supportAid: false,
  move: MOVE,
  hint: undefined,
  offerKeyboard: undefined,
  breath: undefined,
  streak: undefined,
  stopVisible: true,
  stoppedNotice: false,
};

const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

function intersects(a: Rect, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

function joints(tracking: 'ok' | 'lost', x = 0.5, y = 0.5): ShadowJoints {
  return { tracking, points: Array.from({ length: 13 }, () => ({ x, y })) };
}

describe('shadow drawing plan', () => {
  const vm = toViewModel(RENDER);

  it.each(FIT_SIZES.map((s) => [`${s[0]}x${s[1]}`, s] as const))(
    '%s: the drawn box is inside the gap and clear of the panels, mute button, sun path, ghosts and captions',
    (_n, [w, h]) => {
      const gap = shadowGapRect(vm, w, h);
      if (!shadowFits(gap, w) || gap === undefined) return;
      const plan = planShadow(joints('ok'), gap, w);
      expect(plan).toBeDefined();
      if (!plan) return;
      const box = plan.box;
      // Inside the gap (so clear of both panels, which lie outside it), with a margin.
      expect(box.x0).toBeGreaterThan(gap.x0);
      expect(box.x1).toBeLessThan(gap.x1);
      expect(box.y0).toBeGreaterThan(gap.y0);
      expect(box.y1).toBeLessThan(gap.y1);
      const t = coverTransform(w, h);
      const mute = muteRect(w, h);
      expect(intersects(box, { x0: mute.x0, y0: mute.y0, x1: mute.x1, y1: mute.y1 })).toBe(false);
      expect(intersects(box, logicalToViewport(SUN_PATH_BOX, t))).toBe(false);
      const visible = visibleRect(w, h);
      const muteLogical: Box = {
        x0: (mute.x0 - t.offsetX) / t.scale,
        y0: (mute.y0 - t.offsetY) / t.scale,
        x1: (mute.x1 - t.offsetX) / t.scale,
        y1: (mute.y1 - t.offsetY) / t.scale,
      };
      for (const ghost of GHOSTS) {
        expect(intersects(box, logicalToViewport(GHOST_BOXES[ghost], t))).toBe(false);
        expect(intersects(box, logicalToViewport(captionBox(ghost, visible, muteLogical), t))).toBe(false);
      }
    },
  );

  it('fits at at least one Fit_Size, so the checks above are not vacuous', () => {
    expect(FIT_SIZES.some(([w, h]) => shadowFits(shadowGapRect(vm, w, h), w))).toBe(true);
  });

  it('keeps every joint inside the box, even for joints outside the camera image', () => {
    const gap = { x0: 300, x1: 700, y0: 500, y1: 900 };
    const plan = planShadow(joints('ok', -2, 5), gap, 1000);
    expect(plan).toBeDefined();
    for (const p of plan?.joints ?? []) {
      expect(p.x).toBeGreaterThanOrEqual(shadowBox(gap).x0);
      expect(p.y).toBeLessThanOrEqual(shadowBox(gap).y1);
    }
  });

  it('draws nothing under 15% of the width or without a Shadow, and dims to 30% when lost', () => {
    const gap = { x0: 0, x1: 149, y0: 0, y1: 400 };
    expect(planShadow(joints('ok'), gap, 1000)).toBeUndefined();
    expect(planShadow(undefined, { ...gap, x1: 400 }, 1000)).toBeUndefined();
    expect(planShadow(joints('ok'), undefined, 1000)).toBeUndefined();
    expect(planShadow(joints('lost'), { ...gap, x1: 400 }, 1000)?.brightness).toBe(0.3);
    expect(planShadow(joints('ok'), { ...gap, x1: 400 }, 1000)?.brightness).toBe(1);
  });

  it('has 14 bones between the 13 joints', () => {
    expect(SHADOW_BONES).toHaveLength(14);
    for (const [a, b] of SHADOW_BONES) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThan(13);
    }
  });
});
