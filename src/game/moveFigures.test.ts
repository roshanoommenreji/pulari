import { describe, expect, it } from 'vitest';
import {
  FIGURES,
  FIGURE_CYCLE_MS,
  FIGURE_JOINT_NAMES,
  FIGURE_VIEW_YAW_DEG,
  figureAt,
  figureFrame,
  figureFor,
  mirror,
  moveFigureShape,
  projectFigureInFrame,
} from './figures';
import type { FigureJoints, FigureView, Point } from './figures';
import type { MoveId } from '../detector/types';

const MOVES = Object.keys(FIGURES) as MoveId[];
const ORIGIN: Point = { x: 0, y: 0, z: 0 };
const FLAT_FRAME = { minX: 0, minY: 0, width: 1, height: 1 };

/** Every joint at the origin except the left wrist. */
function withWrist(p: Point): FigureJoints {
  const joints = {} as Record<(typeof FIGURE_JOINT_NAMES)[number], Point>;
  for (const name of FIGURE_JOINT_NAMES) joints[name] = ORIGIN;
  joints.wristL = p;
  return joints;
}

/** The projected x of the left wrist (the fifth dot: head is not a dot). */
function wristX(view: FigureView, p: Point): number {
  const shape = projectFigureInFrame(withWrist(p), view, FLAT_FRAME);
  return (shape.joints[FIGURE_JOINT_NAMES.filter((n) => n !== 'head').indexOf('wristL')] as { x: number }).x;
}

describe('projection with the view yaw (design: Figure view per move)', () => {
  const p: Point = { x: 0.2, y: 0.5, z: 0.3 };

  it('uses yaw 0, 40 and 90 degrees', () => {
    expect(FIGURE_VIEW_YAW_DEG).toEqual({ front: 0, side: 90, threeQuarter: 40 });
  });

  it('projects a known joint: x*cos(yaw) + z*sin(yaw), y unchanged', () => {
    expect(wristX('front', p)).toBeCloseTo(0.2, 6);
    expect(wristX('threeQuarter', p)).toBeCloseTo(0.2 * Math.cos(Math.PI * (40 / 180)) + 0.3 * Math.sin(Math.PI * (40 / 180)), 6);
    expect(wristX('threeQuarter', p)).toBeCloseTo(0.34605, 4);
    expect(wristX('side', p)).toBeCloseTo(0.3, 6);
    const shape = projectFigureInFrame(withWrist(p), 'side', FLAT_FRAME);
    expect(shape.joints[4]?.y).toBeCloseTo(0.5, 6);
  });
});

describe('moveFigureShape: the drawn figure of a move', () => {
  it('has a figure for every move and gives the same viewBox through the whole animation and on both sides', () => {
    for (const moveId of MOVES) {
      const figure = figureFor(moveId);
      expect(figure).toBeDefined();
      const frame = figureFrame(FIGURES[moveId]);
      for (const side of ['left', 'right'] as const) {
        for (const size of ['full', 'compact'] as const) {
          for (let ms = 0; ms <= 2 * FIGURE_CYCLE_MS; ms += 700) {
            const shape = moveFigureShape(moveId, size, side, ms, false);
            expect(shape?.width).toBeCloseTo(frame.width, 9);
            expect(shape?.height).toBeCloseTo(frame.height, 9);
          }
        }
      }
    }
  });

  it('keeps every bone inside the frame at every time', () => {
    for (const moveId of MOVES) {
      for (let ms = 0; ms < 2 * FIGURE_CYCLE_MS; ms += 250) {
        const shape = moveFigureShape(moveId, 'full', 'left', ms, false);
        for (const b of shape?.bones ?? []) {
          for (const [x, y] of [[b.x1, b.y1], [b.x2, b.y2]] as const) {
            expect(x).toBeGreaterThanOrEqual(-1e-9);
            expect(x).toBeLessThanOrEqual((shape?.width ?? 0) + 1e-9);
            expect(y).toBeGreaterThanOrEqual(-1e-9);
            expect(y).toBeLessThanOrEqual((shape?.height ?? 0) + 1e-9);
          }
        }
      }
    }
  });

  it('with reduced motion shows the target pose, whatever the time', () => {
    for (const moveId of MOVES) {
      const a = moveFigureShape(moveId, 'full', 'left', 0, true);
      const b = moveFigureShape(moveId, 'full', 'left', 3 * FIGURE_CYCLE_MS + 1234, true);
      expect(a).toEqual(b);
      const frame = figureFrame(FIGURES[moveId]);
      expect(a).toEqual(projectFigureInFrame(FIGURES[moveId].target, FIGURES[moveId].view, frame));
      const c = moveFigureShape(moveId, 'compact', 'left', 777, true);
      expect(c).toEqual(a);
    }
  });

  it('shows the prompted side: a right side is the mirror image of the left, for a sided move', () => {
    for (const moveId of MOVES) {
      const figure = FIGURES[moveId];
      const frame = figureFrame(figure);
      const right = moveFigureShape(moveId, 'compact', 'right', 0, true);
      const left = moveFigureShape(moveId, 'compact', 'left', 0, true);
      if (figure.sided) {
        expect(right).toEqual(projectFigureInFrame(mirror(figure.target), figure.view, frame));
        expect(right).not.toEqual(left);
      } else {
        expect(right).toEqual(left);
      }
    }
  });

  it('flips a sided figure every second cycle in the full size and keeps the prompted side in the compact size', () => {
    const id: MoveId = 'ashva-vadivu';
    const figure = FIGURES[id];
    const frame = figureFrame(figure);
    const atTarget = 1000 + 1500; // inside the rest at the target of a cycle (2250 to 2750 ms)
    const full0 = moveFigureShape(id, 'full', 'left', atTarget, false);
    const full1 = moveFigureShape(id, 'full', 'left', FIGURE_CYCLE_MS + atTarget, false);
    expect(full0).toEqual(projectFigureInFrame(figureAt(figure, atTarget), figure.view, frame));
    expect(full1).toEqual(projectFigureInFrame(mirror(figure.target), figure.view, frame));
    const compact1 = moveFigureShape(id, 'compact', 'left', FIGURE_CYCLE_MS + atTarget, false);
    expect(compact1).toEqual(full0);
  });

  it('starts the full animation on the right side when the prompted side is right', () => {
    const id: MoveId = 'side-dodge';
    const figure = FIGURES[id];
    const frame = figureFrame(figure);
    const shape = moveFigureShape(id, 'full', 'right', 2500, false);
    expect(shape).toEqual(projectFigureInFrame(mirror(figure.target), figure.view, frame));
  });
});
