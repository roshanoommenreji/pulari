import { describe, expect, it } from 'vitest';
import * as storyMath from './storyMath';
import {
  GHOST_BOXES,
  GHOST_CENTRES,
  GHOST_HEIGHTS,
  GHOST_MAX_ALPHA,
  LAMP,
  ROOFLINE_Y,
  SUN_PATH_BOX,
  SUN_RADIUS,
  SUN_X,
  blendSky,
  canvasCss,
  coverTransform,
  logicalToViewport,
  LAMP_SCALE_MAX,
  LAMP_SCALE_MIN,
  SKY_DAWN,
  SKY_NIGHT,
  SUN_Y_HIDDEN,
  SUN_Y_HIGH,
  ghostAlpha,
  lampScale,
  skyColor,
  sunY,
} from './storyMath';

describe('sunY', () => {
  it('maps 0 to below the horizon and 1 to high', () => {
    expect(sunY(0)).toBe(SUN_Y_HIDDEN);
    expect(sunY(1)).toBe(SUN_Y_HIGH);
    expect(sunY(0.5)).toBe((SUN_Y_HIDDEN + SUN_Y_HIGH) / 2);
  });
  it('clamps out-of-range and non-finite input', () => {
    expect(sunY(-3)).toBe(SUN_Y_HIDDEN);
    expect(sunY(7)).toBe(SUN_Y_HIGH);
    expect(sunY(Number.NaN)).toBe(SUN_Y_HIDDEN);
  });
  it('never moves down as the height rises', () => {
    let prev = sunY(0);
    for (let i = 1; i <= 20; i++) {
      const y = sunY(i / 20);
      expect(y).toBeLessThanOrEqual(prev);
      prev = y;
    }
  });
});

describe('skyColor', () => {
  it('runs from night to dawn and clamps', () => {
    expect(skyColor(0)).toBe(SKY_NIGHT);
    expect(skyColor(1)).toBe(SKY_DAWN);
    expect(skyColor(-1)).toBe(SKY_NIGHT);
    expect(skyColor(9)).toBe(SKY_DAWN);
  });
});

describe('ghostAlpha', () => {
  it('is invisible at presence 0 and at the maximum at 1', () => {
    expect(ghostAlpha(0)).toBe(0);
    expect(ghostAlpha(1)).toBe(GHOST_MAX_ALPHA);
  });
  it('clamps out-of-range presence', () => {
    expect(ghostAlpha(-1)).toBe(0);
    expect(ghostAlpha(2)).toBe(GHOST_MAX_ALPHA);
  });
});

describe('coverTransform (haunted-ui-and-audio design, worked values)', () => {
  const rows: ReadonlyArray<readonly [string, number, number, number, number, number, number]> = [
    // window, W, H, scale, top crop, bottom crop, gap above (px)
    ['1530 by 1000 (aspect 1.53)', 1530, 1000, 0.9259, 0, 0, 0],
    ['1800 by 800 (aspect 2.25)', 1800, 800, 0.9375, 120, 106.7, 0],
    ['1400 by 1000 (below range)', 1400, 1000, 0.8473, 0, 0, 85],
    ['1920 by 800 (above range)', 1920, 800, 1.0, 120, 160, 0],
    ['1366 by 650', 1366, 650, 0.7115, 120, 46.4, 0],
    ['1536 by 730', 1536, 730, 0.8, 120, 47.5, 0],
    ['1920 by 945', 1920, 945, 1.0, 120, 15, 0],
    ['1280 by 670', 1280, 670, 0.6667, 75, 0, 0],
    ['1600 by 800', 1600, 800, 0.8333, 120, 0, 0],
  ];
  it.each(rows)('%s', (_label, w, h, scale, top, bottom, gap) => {
    const t = coverTransform(w, h);
    expect(t.scale).toBeCloseTo(scale, 3);
    expect(t.cropTop).toBeCloseTo(top, 1);
    expect(t.cropBottom).toBeCloseTo(bottom, 1);
    expect(t.gapTop).toBeCloseTo(gap, 0);
  });

  it('is the identity at 1920 by 1080', () => {
    expect(coverTransform(1920, 1080)).toEqual({ scale: 1, offsetX: 0, offsetY: 0, cropTop: 0, cropBottom: 0, gapTop: 0 });
  });

  it('shows logical x 133.8 to 1786.2 at aspect 1.53 and the whole width at 2.25', () => {
    const narrow = coverTransform(1530, 1000);
    expect(-narrow.offsetX / narrow.scale).toBeCloseTo(133.8, 1);
    expect((1530 - narrow.offsetX) / narrow.scale).toBeCloseTo(1786.2, 1);
    const wide = coverTransform(1800, 800);
    expect(-wide.offsetX / wide.scale).toBeCloseTo(0, 6);
  });

  it('is continuous across aspect 1.53', () => {
    const a = coverTransform(1530 - 1e-6, 1000);
    const b = coverTransform(1530 + 1e-6, 1000);
    expect(a.scale).toBeCloseTo(b.scale, 5);
    expect(a.offsetY).toBeCloseTo(b.offsetY, 3);
  });

  it('falls back to the identity for a zero or non-finite viewport', () => {
    expect(coverTransform(0, 800).scale).toBe(1);
    expect(coverTransform(Number.NaN, 800).scale).toBe(1);
  });
});

describe('canvasCss', () => {
  it('gives the transform offsets and the scaled logical size', () => {
    const t = coverTransform(1800, 800);
    const css = canvasCss(t);
    expect(css.left).toBeCloseTo(t.offsetX, 9);
    expect(css.top).toBeCloseTo(-120 * t.scale, 6);
    expect(css.width).toBeCloseTo(1920 * 0.9375, 6);
    expect(css.height).toBeCloseTo(1080 * 0.9375, 6);
  });
});

describe('logicalToViewport', () => {
  it('maps a box with the scale and the offsets', () => {
    const t = coverTransform(1800, 800);
    const b = logicalToViewport({ x0: 960, y0: 120, x1: 1920, y1: 1080 }, t);
    expect(b.x0).toBeCloseTo(960 * t.scale + t.offsetX, 6);
    expect(b.y0).toBeCloseTo(0, 6);
    expect(b.x1).toBeCloseTo(1800, 6);
  });
  it('is the identity at 1920 by 1080', () => {
    expect(logicalToViewport(SUN_PATH_BOX, coverTransform(1920, 1080))).toEqual(SUN_PATH_BOX);
  });
});

describe('scene layout constants', () => {
  it('has the sun column and the ghost centres', () => {
    expect(SUN_X).toBe(960);
    expect(GHOST_CENTRES.yakshi.x).toBe(330);
    expect(GHOST_CENTRES.odiyan.x).toBe(640);
    expect(GHOST_CENTRES.chathan.x).toBe(1450);
    expect(GHOST_HEIGHTS).toEqual({ yakshi: 440, odiyan: 430, chathan: 370 });
  });

  it('runs the sun from 675 (lowest, behind the roofline) to 230 (highest)', () => {
    expect(sunY(0)).toBe(675);
    expect(sunY(1)).toBe(230);
    expect(sunY(0) - SUN_RADIUS).toBeGreaterThanOrEqual(ROOFLINE_Y);
  });

  it('SUN_PATH_BOX is the disc above the roofline, without a label', () => {
    expect(SUN_PATH_BOX.x0).toBe(SUN_X - SUN_RADIUS);
    expect(SUN_PATH_BOX.x1).toBe(SUN_X + SUN_RADIUS);
    expect(SUN_PATH_BOX.y0).toBe(sunY(1) - SUN_RADIUS);
    expect(SUN_PATH_BOX.y1).toBe(ROOFLINE_Y);
  });

  it('has the box extents of the design table', () => {
    expect(SUN_PATH_BOX).toEqual({ x0: 850, y0: 120, x1: 1070, y1: 562 });
    expect(GHOST_BOXES.yakshi).toEqual({ x0: 205, y0: 144, x1: 455, y1: 596 });
    expect(GHOST_BOXES.odiyan).toEqual({ x0: 471, y0: 150, x1: 809, y1: 610 });
    expect(GHOST_BOXES.chathan).toEqual({ x0: 1272, y0: 160, x1: 1628, y1: 610 });
  });

  it('has the lamp of the design', () => {
    expect(LAMP.centreX).toBe(1640);
    expect(LAMP.bottomY).toBe(1020);
    expect(LAMP.height).toBe(560);
    expect(LAMP.box).toEqual({ x0: 1532, y0: 460, x1: 1748, y1: 1020 });
    expect(LAMP.glowRadius).toBe(140);
  });

  it('has no label constants (the sun and the ghosts draw no text)', () => {
    const names = Object.keys(storyMath);
    expect(names.filter((n) => /LABEL/i.test(n))).toEqual([]);
  });
});

describe('blendSky', () => {
  it('returns the base colour alone, night for an empty list, and mixes by alpha', () => {
    expect(blendSky([], [])).toBe(SKY_NIGHT);
    expect(blendSky([0x102030], [1])).toBe(0x102030);
    expect(blendSky([0x000000, 0xfefefe], [1, 0.5])).toBe(0x7f7f7f);
    expect(blendSky([0x000000, 0xffffff], [1, 0])).toBe(0x000000);
  });
});

describe('lampScale', () => {
  it('starts at the minimum, peaks at 4 s and is back at the minimum at 10 s', () => {
    expect(lampScale(0)).toBeCloseTo(LAMP_SCALE_MIN, 10);
    expect(lampScale(4000)).toBeCloseTo(LAMP_SCALE_MAX, 10);
    expect(lampScale(10000)).toBeCloseTo(LAMP_SCALE_MIN, 10);
  });
  it('grows during the 4 s in-breath and shrinks during the 6 s out-breath', () => {
    expect(lampScale(2000)).toBeGreaterThan(lampScale(1000));
    expect(lampScale(3999)).toBeGreaterThan(lampScale(2000));
    expect(lampScale(5000)).toBeLessThan(lampScale(4000));
    expect(lampScale(9000)).toBeLessThan(lampScale(7000));
  });
  it('repeats every 10 s and stays within its bounds', () => {
    expect(lampScale(2500)).toBeCloseTo(lampScale(12500), 10);
    expect(lampScale(57000)).toBeCloseTo(lampScale(7000), 10);
    for (let ms = 0; ms <= 60000; ms += 250) {
      const s = lampScale(ms);
      expect(s).toBeGreaterThanOrEqual(LAMP_SCALE_MIN - 1e-9);
      expect(s).toBeLessThanOrEqual(LAMP_SCALE_MAX + 1e-9);
    }
  });
  it('treats negative or non-finite time as the start', () => {
    expect(lampScale(-5)).toBeCloseTo(LAMP_SCALE_MIN, 10);
    expect(lampScale(Number.NaN)).toBeCloseTo(LAMP_SCALE_MIN, 10);
  });
});
