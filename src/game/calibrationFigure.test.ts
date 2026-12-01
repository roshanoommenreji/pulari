import { describe, expect, it } from 'vitest';
import { CALIBRATION_FIGURE, FIGURE_BONES, FIGURE_JOINT_NAMES, calibrationFigureShape, projectFigure } from './figures';

describe('calibration figure', () => {
  it('is front view, flat (z = 0), symmetric and standing with the arms down', () => {
    const j = CALIBRATION_FIGURE.target;
    expect(CALIBRATION_FIGURE.view).toBe('front');
    for (const name of FIGURE_JOINT_NAMES) expect(j[name].z).toBe(0);
    expect(j.shoulderL.x).toBeCloseTo(-j.shoulderR.x);
    expect(j.wristL.y).toBeGreaterThan(j.hipL.y - 0.1);
    expect(j.ankleL.y).toBeGreaterThan(j.kneeL.y);
    expect(j.head.y).toBeLessThan(j.shoulderL.y);
  });

  it('projects to one bone per skeleton bone plus the spine, all inside its box', () => {
    const shape = calibrationFigureShape();
    expect(shape.bones).toHaveLength(FIGURE_BONES.length + 1);
    expect(shape.joints).toHaveLength(FIGURE_JOINT_NAMES.length - 1);
    const points = [...shape.bones.flatMap((b) => [{ x: b.x1, y: b.y1 }, { x: b.x2, y: b.y2 }]), ...shape.joints];
    for (const p of points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(shape.width);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(shape.height);
    }
    expect(shape.head.y - shape.head.r).toBeGreaterThanOrEqual(0);
  });

  it('is deterministic and does not touch the move figures', () => {
    expect(projectFigure(CALIBRATION_FIGURE.target, 'front')).toEqual(calibrationFigureShape());
  });
});
