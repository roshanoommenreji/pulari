import { describe, expect, it } from 'vitest';
import type { PoseFrame } from '../../src/detector';
import { toDrawPoints } from '../../dev/recorder/previewMath';

function frame(): PoseFrame {
  return {
    timestampMs: 1,
    imageSize: { width: 640, height: 480 },
    image: Array.from({ length: 33 }, (_, i) => ({
      x: i / 40,
      y: i / 50,
      z: 0,
      visibility: 0.9,
    })),
  };
}

describe('toDrawPoints', () => {
  it('draws x as 1 - x and leaves the frame unmutated', () => {
    const f = frame();
    const before = JSON.stringify(f);
    const pts = toDrawPoints(f, 640, 480);
    expect(JSON.stringify(f)).toBe(before);
    expect(pts[10]?.x).toBeCloseTo((1 - 10 / 40) * 640);
    expect(pts[10]?.y).toBeCloseTo((10 / 50) * 480);
  });
});
