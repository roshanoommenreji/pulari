// haunted-story task 1.4 (Requirement 2.17, design S9): the opening's Subtitle strip, Skip button and
// Stop button stay clear of the Mute_Button, the Camera view button and the three resting Ghost_Boxes
// (the opening never leans or moves a ghost outside its box), and the longest Story_Line fits its strip,
// at the eight Fit_Sizes and at aspects 1.53 and 2.25. Pure, node environment.
import { describe, expect, it } from 'vitest';
import {
  GHOST_BOXES,
  GHOST_MOTION,
  SUN_PATH_BOX,
  coverTransform,
  logicalToViewport,
} from '../../src/game/assets/storyMath';
import type { Box, GhostName } from '../../src/game/assets/storyMath';
import { STORY_LINES } from '../../src/session/texts';
import {
  BUTTON_MIN_HEIGHT_EM,
  MUTE_INSET_VH,
  OPENING_BUTTON_WIDTH_EM,
  PADDING_VH,
  cameraViewRect,
  muteRect,
  openingSkipRect,
  openingStopRect,
  openingSubtitleRect,
  typePx,
} from '../../src/ui/hudLayout';

const SIZES: ReadonlyArray<readonly [string, number, number]> = [
  ['1366 by 768', 1366, 768],
  ['1920 by 1080', 1920, 1080],
  ['1280 by 800', 1280, 800],
  ['1600 by 800', 1600, 800],
  ['1366 by 650', 1366, 650],
  ['1536 by 730', 1536, 730],
  ['1920 by 945', 1920, 945],
  ['1280 by 670', 1280, 670],
  ['1530 by 1000 (aspect 1.53)', 1530, 1000],
  ['1800 by 800 (aspect 2.25)', 1800, 800],
];

const GHOSTS: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** The resting image plus its largest motion, which is the Ghost_Box itself (nothing leans in the opening). */
function restingBox(g: GhostName): Box {
  const b = GHOST_BOXES[g];
  const m = GHOST_MOTION[g];
  expect(b.x1 - b.x0).toBeGreaterThan(m.left + m.right);
  return b;
}

describe.each(SIZES)('the opening at %s', (_label, w, h) => {
  const subtitle = openingSubtitleRect(w, h);
  const skip = openingSkipRect(w, h);
  const stop = openingStopRect(w, h);
  const mute = muteRect(w, h);
  const camera = cameraViewRect(w, h);
  const t = coverTransform(w, h);

  it('has its Subtitle strip, Skip button and Stop button inside the viewport', () => {
    for (const r of [subtitle, skip, stop]) {
      expect(r.x0).toBeGreaterThanOrEqual(0);
      expect(r.y0).toBeGreaterThanOrEqual(0);
      expect(r.x1).toBeLessThanOrEqual(w + 1e-6);
      expect(r.y1).toBeLessThanOrEqual(h + 1e-6);
      expect(r.x1).toBeGreaterThan(r.x0);
      expect(r.y1).toBeGreaterThan(r.y0);
    }
  });

  it('sizes the buttons 4.5 em by 1.9 em at the button size, 2vh from the bottom and the sides', () => {
    const px = typePx('button', h);
    for (const r of [skip, stop]) {
      expect(r.x1 - r.x0).toBeCloseTo(OPENING_BUTTON_WIDTH_EM * px, 6);
      expect(r.y1 - r.y0).toBeCloseTo(BUTTON_MIN_HEIGHT_EM * px, 6);
      expect(h - r.y1).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
    }
    expect(w - skip.x1).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
    expect(stop.x0).toBeCloseTo((MUTE_INSET_VH / 100) * h, 6);
  });

  it('keeps the Subtitle strip clear of the Skip and Stop buttons', () => {
    expect(intersects(subtitle, skip)).toBe(false);
    expect(intersects(subtitle, stop)).toBe(false);
    expect(intersects(skip, stop)).toBe(false);
  });

  it('keeps the Subtitle strip and both buttons clear of the Mute_Button and the Camera view button', () => {
    for (const r of [subtitle, skip, stop]) {
      expect(intersects(r, mute)).toBe(false);
      expect(intersects(r, camera)).toBe(false);
    }
  });

  it.each(GHOSTS)('keeps the Subtitle strip and both buttons clear of the resting %s box', (g) => {
    const box = logicalToViewport(restingBox(g), t);
    for (const r of [subtitle, skip, stop]) expect(intersects(r, box)).toBe(false);
  });

  it('keeps the Subtitle strip clear of the Sun_Path box', () => {
    expect(intersects(subtitle, logicalToViewport(SUN_PATH_BOX, t))).toBe(false);
  });

  it('is wide enough for the longest Story_Line in at most the strip height (0.54 em glyphs, 1.2 em lines)', () => {
    const px = typePx('body', h);
    const pad = (PADDING_VH / 100) * h;
    const innerW = subtitle.x1 - subtitle.x0 - 2 * pad;
    const perLine = Math.max(1, Math.floor(innerW / (0.54 * px)));
    for (const line of STORY_LINES) {
      const lines = Math.ceil(line.length / perLine);
      const needed = lines * 1.2 * px + 2 * pad;
      expect(needed, line).toBeLessThanOrEqual(subtitle.y1 - subtitle.y0);
    }
  });
});

describe('openingSubtitleRect', () => {
  it('is centred, at most 1200 px wide and 0.8 of the width, starting at 0.68 of the height', () => {
    const r = openingSubtitleRect(1920, 1080);
    expect(r.x1 - r.x0).toBe(1200);
    expect((r.x0 + r.x1) / 2).toBe(960);
    expect(r.y0).toBeCloseTo(0.68 * 1080, 6);
    const small = openingSubtitleRect(1280, 670);
    expect(small.x1 - small.x0).toBeCloseTo(0.8 * 1280, 6);
  });

  it('ends at 0.92 of the height when the buttons are low enough, and above them otherwise', () => {
    const tall = openingSubtitleRect(1920, 1080);
    expect(tall.y1).toBeLessThanOrEqual(0.92 * 1080 + 1e-6);
    const flat = openingSubtitleRect(1280, 670);
    expect(flat.y1).toBeLessThan(0.92 * 670);
    expect(flat.y1).toBeLessThan(openingSkipRect(1280, 670).y0);
  });

  it('control: the design number alone (y1 = 0.92H) would overlap the Skip button at 1280 by 670', () => {
    const skip = openingSkipRect(1280, 670);
    expect(0.92 * 670).toBeGreaterThan(skip.y0);
  });
});
