/** Pure drawing math for the recorder preview. No DOM. Never mutates its input. */
import type { PoseFrame } from '../../src/detector';

export interface DrawPoint {
  /** Canvas pixels, already mirrored (x -> 1 - x applied at draw time). */
  x: number;
  y: number;
  visibility: number;
}

/** Pairs of landmark indices joined by skeleton lines. */
export const SKELETON: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [28, 30], [30, 32],
];

/** Converts normalised image landmarks to mirrored canvas points. The frame is left untouched. */
export function toDrawPoints(frame: PoseFrame, width: number, height: number): DrawPoint[] {
  return frame.image.map((l) => ({
    x: (1 - l.x) * width,
    y: l.y * height,
    visibility: l.visibility,
  }));
}
