import { describe, expect, it } from 'vitest';
import * as storyMath from './storyMath';
import {
  GHOST_BOXES,
  GHOST_CENTRES,
  GHOST_MAX_ALPHA,
  SUN_PATH_BOX,
  SUN_RADIUS,
  SUN_X,
  envelopeTransform,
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

describe('envelopeTransform (ENVELOP, D68)', () => {
  it('is the identity at 1920 by 1080', () => {
    expect(envelopeTransform(1920, 1080)).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
  });

  it('at 1366 by 768 scales by 768/1080 and crops a little at the sides', () => {
    const t = envelopeTransform(1366, 768);
    expect(t.scale).toBeCloseTo(1366 / 1920, 10); // 0.7115 is larger than 768/1080 = 0.7111
    expect(t.offsetX).toBeCloseTo(0, 6);
    expect(t.offsetY).toBeCloseTo((768 - 1080 * t.scale) / 2, 6);
    expect(t.offsetY).toBeLessThanOrEqual(0);
  });

  it('at 1024 by 768 (4:3) scales by height and offsets x by -170.7', () => {
    const t = envelopeTransform(1024, 768);
    expect(t.scale).toBeCloseTo(768 / 1080, 10);
    expect(t.scale).toBeCloseTo(0.711, 3);
    expect(t.offsetX).toBeCloseTo(-170.67, 1);
    expect(t.offsetY).toBeCloseTo(0, 6);
  });

  it('at 1600 by 800 (2:1) scales by width and offsets y', () => {
    const t = envelopeTransform(1600, 800);
    expect(t.scale).toBeCloseTo(1600 / 1920, 10);
    expect(t.offsetX).toBeCloseTo(0, 6);
    expect(t.offsetY).toBeCloseTo((800 - 1080 * (1600 / 1920)) / 2, 6);
  });

  it('always covers the window', () => {
    for (const [w, h] of [[1366, 768], [1920, 1080], [1024, 768], [1280, 800], [1600, 800], [2560, 1080]] as const) {
      const t = envelopeTransform(w, h);
      expect(t.offsetX).toBeLessThanOrEqual(1e-9);
      expect(t.offsetY).toBeLessThanOrEqual(1e-9);
      expect(1920 * t.scale + 2 * t.offsetX).toBeCloseTo(w, 6);
      expect(1080 * t.scale + 2 * t.offsetY).toBeCloseTo(h, 6);
    }
  });
});

describe('logicalToViewport', () => {
  it('maps a box with the scale and the offsets', () => {
    const t = envelopeTransform(1024, 768);
    const b = logicalToViewport({ x0: 960, y0: 0, x1: 1920, y1: 1080 }, t);
    expect(b.x0).toBeCloseTo(960 * t.scale + t.offsetX, 6);
    expect(b.x1).toBeCloseTo(1024 + 170.67, 1);
    expect(b.y1).toBeCloseTo(768, 6);
  });
  it('is the identity at 1920 by 1080', () => {
    expect(logicalToViewport(SUN_PATH_BOX, envelopeTransform(1920, 1080))).toEqual(SUN_PATH_BOX);
  });
});

describe('scene layout constants (D66, D73)', () => {
  it('has the sun column and the moved ghost centres', () => {
    expect(SUN_X).toBe(960);
    expect(GHOST_CENTRES.yakshi).toEqual({ x: 420, y: 300 });
    expect(GHOST_CENTRES.odiyan).toEqual({ x: 960, y: 260 });
    expect(GHOST_CENTRES.chathan).toEqual({ x: 1500, y: 300 });
  });

  it('runs the sun from 525 (lowest) to 230 (highest)', () => {
    expect(sunY(0)).toBe(525);
    expect(sunY(1)).toBe(230);
  });

  it('SUN_PATH_BOX is the disc swept over the sun y range, without a label', () => {
    expect(SUN_PATH_BOX.x0).toBe(SUN_X - SUN_RADIUS);
    expect(SUN_PATH_BOX.x1).toBe(SUN_X + SUN_RADIUS);
    expect(SUN_PATH_BOX.y0).toBe(sunY(1) - SUN_RADIUS);
    expect(SUN_PATH_BOX.y1).toBe(sunY(0) + SUN_RADIUS);
  });

  it('each Ghost_Box is the placeholder shape only', () => {
    // Shape extents from placeholders.ts: wisp ellipse 150 by 240 with a tail to y + 190,
    // ring radius 100 with a 26 stroke (113 outside), column 110 by 260. No label.
    const extent = {
      yakshi: { left: 75, right: 75, up: 120, down: 190 },
      odiyan: { left: 113, right: 113, up: 113, down: 113 },
      chathan: { left: 55, right: 55, up: 130, down: 130 },
    } as const;
    for (const name of ['yakshi', 'odiyan', 'chathan'] as const) {
      const c = GHOST_CENTRES[name];
      const e = extent[name];
      expect(GHOST_BOXES[name]).toEqual({
        x0: c.x - e.left,
        y0: c.y - e.up,
        x1: c.x + e.right,
        y1: c.y + e.down,
      });
    }
  });

  it('has the box extents of the design table', () => {
    expect(SUN_PATH_BOX).toEqual({ x0: 850, y0: 120, x1: 1070, y1: 635 });
    expect(GHOST_BOXES.yakshi).toEqual({ x0: 345, y0: 180, x1: 495, y1: 490 });
    expect(GHOST_BOXES.odiyan).toEqual({ x0: 847, y0: 147, x1: 1073, y1: 373 });
    expect(GHOST_BOXES.chathan).toEqual({ x0: 1445, y0: 170, x1: 1555, y1: 430 });
  });

  it('has no label constants (the sun and the ghosts draw no text)', () => {
    const names = Object.keys(storyMath);
    expect(names.filter((n) => /LABEL/i.test(n))).toEqual([]);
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
