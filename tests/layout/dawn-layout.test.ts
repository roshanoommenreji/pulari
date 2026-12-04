// Haunted UI and audio, task 4.7 (Requirements 6.5, 15.1, 15.3): the captionBox rule at the eight
// Fit_Sizes and at aspects 1.53 and 2.25, and the birds' sky band against the dawn Dock_Panel.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  PLAQUE_H,
  PLAQUE_W,
  captionBox,
  coverTransform,
  logicalToViewport,
  visibleRect,
} from '../../src/game/assets/storyMath';
import type { Box, GhostName } from '../../src/game/assets/storyMath';
import { BIRD_BOB, BIRD_Y_MAX, birdDraws } from '../../src/game/dawnMath';
import { compactBandRect, dockRect, muteRect, planRegions } from '../../src/ui/hudLayout';
import { dawnCaptionBox, dawnPanelTopY } from '../../src/game/dawnLayout';
import { dawnResult } from '../../src/game/dawnResult';
import { SUN_RADIUS, SUN_X, sunY } from '../../src/game/assets/storyMath';
import { estimateRegion } from '../../src/ui/layoutEstimate';
import { PORTRAITS_MIN_VIEWPORT_H, portraitsFit } from '../../src/ui/dawnPortraits';
import type { DawnPortrait } from '../../src/ui/dawnPortraits';
import { displayViewModel } from '../../src/ui/overlayLogic';
import { DAWN_PORTRAIT_LABEL } from '../../src/session/texts';
import { toViewModel } from '../../src/session/viewModel';
import type { RenderState } from '../../src/session/renderState';
import type { OverlayViewModel } from '../../src/session/viewModel';
import type { GhostFate } from '../../src/game/ghostFates';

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
const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

const intersects = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

describe.each(SIZES)('dawn layout at %i by %i', (w, h) => {
  const t = coverTransform(w, h);
  const view = visibleRect(w, h);

  it.each(GHOSTS)('puts the %s plaque inside the visible scene, off the sun column, above the band', (g) => {
    const p = captionBox(g, view);
    expect(p.x1 - p.x0).toBe(PLAQUE_W);
    expect(p.y1 - p.y0).toBe(PLAQUE_H);
    expect(p.x0).toBeGreaterThanOrEqual(view.x0);
    expect(p.x1).toBeLessThanOrEqual(view.x1);
    expect(p.y0).toBeGreaterThanOrEqual(view.y0);
    expect(p.y1).toBeLessThanOrEqual(view.y1);
    expect(p.x1 <= 840 || p.x0 >= 1080).toBe(true);
    const vp = logicalToViewport(p, t);
    expect(intersects(vp, compactBandRect(w, h))).toBe(false);
    expect(intersects(vp, muteRect(w, h))).toBe(false);
  });

  it.each(GHOSTS)('keeps the %s plaque at least 32 screen px of text (48 logical px)', () => {
    expect(48 * t.scale).toBeGreaterThanOrEqual(32 - 1e-9);
  });

  it('keeps every bird in the visible sky and clear of the dawn Dock_Panel', () => {
    const dock = dockRect('dawn', w, h);
    for (let ms = 0; ms <= 120000; ms += 500) {
      for (const level of ['full', 'reduced'] as const) {
        for (const b of birdDraws(ms, level, view)) {
          const bird = {
            x0: b.x - b.span,
            x1: b.x + b.span,
            y0: b.y - BIRD_BOB,
            y1: b.y + BIRD_BOB,
          };
          expect(bird.x0).toBeGreaterThanOrEqual(view.x0);
          expect(bird.x1).toBeLessThanOrEqual(view.x1);
          expect(bird.y0).toBeGreaterThanOrEqual(view.y0);
          expect(intersects(logicalToViewport(bird, t), dock)).toBe(false);
        }
      }
    }
    expect(BIRD_Y_MAX + 2 * BIRD_BOB).toBeLessThan(450);
  });
});

describe('captionBox', () => {
  const wide = { x0: 0, y0: 0, x1: 1920, y1: 1080 };

  it('gives the resting boxes of the design at 16:9', () => {
    const y = captionBox('yakshi', wide);
    const o = captionBox('odiyan', wide);
    const c = captionBox('chathan', wide);
    expect([y.x0, y.x1]).toEqual([80, 580]);
    expect([o.x0, o.x1]).toEqual([340, 840]);
    expect([c.x0, c.x1]).toEqual([1200, 1700]);
    expect(y.y0).toBe((GHOST_BOXES.yakshi.y0 + GHOST_BOXES.yakshi.y1) / 2 - PLAQUE_H / 2);
  });

  it('clamps Yakshi to x 150 to 650 at aspect 1.53', () => {
    const p = captionBox('yakshi', visibleRect(1530, 1000));
    expect(p.x0).toBeGreaterThanOrEqual(133.8);
    expect(p.x0).toBeCloseTo(150, 0);
  });

  it('moves down out of a Mute_Button box when one is given', () => {
    const mute = { x0: 100, y0: 280, x1: 200, y1: 340 };
    const p = captionBox('yakshi', wide, mute);
    expect(intersects(p, mute)).toBe(false);
  });
});

// Haunted story, task 2.6 (Requirements 6.1 to 6.4, 6.9, 6.10): the Dawn_Result, the Ghost_Portraits and the
// Caption plaques against the dawn Dock_Panel (92vw by 58vh).
const FIT_SIZES: ReadonlyArray<readonly [number, number]> = SIZES.slice(0, 8);
const NO_PORTRAIT_SIZES = new Set(['1366x650', '1280x670']);
const fateOf = (bit: number): GhostFate => (bit === 0 ? 'escaped' : 'banished');
const DAWN_STATE: RenderState = {
  screen: 'dawn',
  mode: undefined,
  story: { sunHeight: 0.84, ghosts: [], phase: 'dawn' },
  gentler: false,
  supportAid: false,
  move: undefined,
  hint: undefined,
  offerKeyboard: undefined,
  breath: undefined,
  streak: { days: 100 },
  stopVisible: false,
  stoppedNotice: false,
};
const RESULTS = [0, 1, 2, 3, 4, 5, 6, 7].map((bits) => {
  const fates: Record<'yakshi' | 'odiyan' | 'chathan', GhostFate> = {
    yakshi: fateOf(bits & 1),
    odiyan: fateOf((bits >> 1) & 1),
    chathan: fateOf((bits >> 2) & 1),
  };
  const portraits: DawnPortrait[] = (['yakshi', 'odiyan', 'chathan'] as const).map((ghost) => ({
    ghost,
    fate: fates[ghost],
    label: DAWN_PORTRAIT_LABEL[fates[ghost]],
  }));
  return { text: dawnResult(fates), portraits };
});

function dawnView(text: string) {
  return displayViewModel({ ...toViewModel(DAWN_STATE), layout: 'dock' } as unknown as OverlayViewModel, text);
}

describe.each(FIT_SIZES)('the dawn Dock_Panel at %i by %i', (w, h) => {
  const t = coverTransform(w, h);

  it.each(RESULTS.map((r, i) => [i, r] as const))(
    'fits Dawn_Result %i with the headline, streak line and Continue, clear of the sun at height 0.84',
    (_i, r) => {
      const vm = dawnView(r.text);
      const plan = planRegions(vm).find((p) => p.region === 'dock');
      expect(plan).toBeDefined();
      if (plan === undefined) return;
      const e = estimateRegion('dock', plan, w, h, 'dawn');
      expect(e.fitsHeight).toBe(true);
      expect(e.fitsWidth).toBe(true);
      // The panel hugs its text from the bottom, so its top is the bottom edge less the used height.
      const dock = dockRect('dawn', w, h);
      const top = dock.y1 - e.heightPx;
      const sunLow = sunY(0.84) * t.scale + t.offsetY + SUN_RADIUS * t.scale;
      const sunX0 = SUN_X * t.scale + t.offsetX - SUN_RADIUS * t.scale;
      const sunX1 = SUN_X * t.scale + t.offsetX + SUN_RADIUS * t.scale;
      const panelX0 = (w - e.widestLinePx) / 2;
      const panelX1 = (w + e.widestLinePx) / 2;
      expect(top >= sunLow || panelX1 <= sunX0 || panelX0 >= sunX1).toBe(true);
    },
  );

  it('shows the Ghost_Portraits only where they fit, and not at 1366x650 or 1280x670', () => {
    const key = `${w}x${h}`;
    for (const r of RESULTS) {
      const fits = portraitsFit(dawnView(r.text), r.portraits, w, h);
      expect(fits).toBe(!NO_PORTRAIT_SIZES.has(key));
    }
    expect(NO_PORTRAIT_SIZES.has(key) ? h < PORTRAITS_MIN_VIEWPORT_H : h >= PORTRAITS_MIN_VIEWPORT_H).toBe(true);
  });
});

describe.each(SIZES)('the dawn Caption plaques at %i by %i', (w, h) => {
  const t = coverTransform(w, h);
  const view = visibleRect(w, h);

  it.each(GHOSTS)('keeps the %s plaque clear of the largest dawn Dock_Panel and the Mute_Button', (g) => {
    const p = dawnCaptionBox(g, w, h);
    expect(p.y1 - p.y0).toBe(PLAQUE_H);
    expect(p.x0).toBeGreaterThanOrEqual(view.x0);
    expect(p.x1).toBeLessThanOrEqual(view.x1);
    expect(p.y0).toBeGreaterThanOrEqual(view.y0);
    expect(p.x1 <= 840 || p.x0 >= 1080).toBe(true);
    const vp = logicalToViewport(p, t);
    expect(intersects(vp, dockRect('dawn', w, h))).toBe(false);
    expect(vp.y1).toBeLessThanOrEqual(dawnPanelTopY(w, h) * t.scale + t.offsetY);
    expect(intersects(vp, muteRect(w, h))).toBe(false);
  });
});
