import { describe, expect, it } from 'vitest';
import { LM } from '../detector/landmarks';
import type { PoseFrame } from '../detector/types';
import type { MoveRender, RenderState } from '../session/renderState';
import { toViewModel } from '../session/viewModel';
import { compactBandRect, panelMaxWidth } from '../ui/hudLayout';
import { shadowFits, shadowFromPoseFrame, shadowGapRect } from './shadowLayout';

/** The eight Fit_Sizes (game-session R24.15). */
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

function frame(visibility: number): PoseFrame {
  const image = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility }));
  image[LM.LEFT_SHOULDER] = { x: 0.4, y: 0.3, z: 0, visibility };
  image[LM.RIGHT_SHOULDER] = { x: 0.6, y: 0.3, z: 0, visibility };
  image[LM.LEFT_WRIST] = { x: 0.2, y: 0.5, z: 0, visibility };
  return { timestampMs: 1, imageSize: { width: 640, height: 480 }, image };
}

describe('shadowGapRect and shadowFits', () => {
  const vm = toViewModel(RENDER);

  it.each(FIT_SIZES.map((s) => [`${s[0]}x${s[1]}`, s] as const))('%s: the gap lies between the panels, inside the band', (_n, [w, h]) => {
    const gap = shadowGapRect(vm, w, h);
    const band = compactBandRect(w, h);
    expect(gap).toBeDefined();
    if (gap === undefined) return;
    expect(gap.x0).toBeGreaterThanOrEqual(band.x0);
    expect(gap.x1).toBeLessThanOrEqual(band.x1);
    expect(gap.x0).toBeLessThanOrEqual(band.x0 + panelMaxWidth('left', w, h));
    expect(gap.x1).toBeGreaterThanOrEqual(band.x1 - panelMaxWidth('right', w, h));
    expect(shadowFits(gap, w)).toBe(gap.x1 - gap.x0 >= 0.15 * w);
  });

  it('has no gap outside a Compact_Step, and hides the Shadow under 15% of the width', () => {
    expect(shadowGapRect({ ...vm, layout: 'card' }, 1920, 1080)).toBeUndefined();
    expect(shadowFits(undefined, 1920)).toBe(false);
    const gap = { x0: 0, x1: 0.149 * 1000, y0: 0, y1: 1 };
    expect(shadowFits(gap, 1000)).toBe(false);
    expect(shadowFits({ ...gap, x1: 150 }, 1000)).toBe(true);
  });
});

describe('shadowFromPoseFrame', () => {
  it('keeps 13 joints and mirrors x', () => {
    const s = shadowFromPoseFrame(frame(1), 0);
    expect(s?.points).toHaveLength(13);
    expect(s?.points[1]?.x).toBeCloseTo(0.6); // left shoulder 0.4 mirrored
    expect(s?.points[5]?.x).toBeCloseTo(0.8); // left wrist 0.2 mirrored
    expect(s?.points[0]?.y).toBeLessThan(0.3); // head above the shoulders
    expect(s?.tracking).toBe('ok');
  });

  it('is lost at 600 ms without a frame or below 0.5 mean visibility, and absent with no frame', () => {
    expect(shadowFromPoseFrame(frame(1), 599)?.tracking).toBe('ok');
    expect(shadowFromPoseFrame(frame(1), 600)?.tracking).toBe('lost');
    expect(shadowFromPoseFrame(frame(0.49), 0)?.tracking).toBe('lost');
    expect(shadowFromPoseFrame(frame(0.5), 0)?.tracking).toBe('ok');
    expect(shadowFromPoseFrame(undefined, 0)).toBeUndefined();
  });
});
