import { describe, expect, it } from 'vitest';
import {
  FIGURES,
  FIGURE_CYCLE_MS,
  FIGURE_JOINT_NAMES,
  easeInOut,
  figureAt,
  figurePhase,
  interpolateFigure,
  mirror,
} from './figures';
import type { MoveId } from '../detector/types';

const IDS = Object.keys(FIGURES) as MoveId[];

describe('figures: sanity', () => {
  it('has a figure for each of the nine moves', () => {
    expect(IDS).toHaveLength(9);
  });

  it('mirror twice gives the original pose', () => {
    for (const id of IDS) {
      const twice = mirror(mirror(FIGURES[id].target));
      for (const name of FIGURE_JOINT_NAMES) {
        expect(twice[name].x).toBeCloseTo(FIGURES[id].target[name].x, 12);
        expect(twice[name].y).toBeCloseTo(FIGURES[id].target[name].y, 12);
        expect(twice[name].z).toBeCloseTo(FIGURES[id].target[name].z, 12);
      }
    }
  });

  it('mirror flips x only and swaps left and right, keeping the left joints at the larger x', () => {
    const t = FIGURES['kalari-leg-swing'].target;
    const m = mirror(t);
    expect(m.ankleR.x).toBeCloseTo(-t.ankleL.x, 12);
    expect(m.ankleR.y).toBeCloseTo(t.ankleL.y, 12);
    expect(m.ankleR.z).toBeCloseTo(t.ankleL.z, 12);
    expect(m.shoulderL.x).toBeGreaterThan(m.shoulderR.x);
  });

  it('mirrors a symmetric pose to itself', () => {
    const t = FIGURES.pranamasana.target;
    const m = mirror(t);
    for (const name of FIGURE_JOINT_NAMES) {
      expect(m[name].x).toBeCloseTo(t[name].x, 12);
      expect(m[name].y).toBeCloseTo(t[name].y, 12);
      expect(m[name].z).toBeCloseTo(t[name].z, 12);
    }
  });

  it('gives each move the view that matches its instruction text', () => {
    const views = Object.fromEntries(IDS.map((id) => [id, FIGURES[id].view]));
    expect(views).toEqual({
      'gaja-vadivu': 'side',
      'ashva-vadivu': 'threeQuarter',
      'kalari-leg-swing': 'threeQuarter',
      'side-dodge': 'front',
      pranamasana: 'front',
      'hasta-uttanasana': 'front',
      'standing-forward-bend': 'side',
      'virabhadrasana-ii': 'front',
      vrikshasana: 'front',
    });
  });

  it('keeps every front-view figure flat (z = 0)', () => {
    for (const id of IDS.filter((m) => FIGURES[m].view === 'front')) {
      for (const pose of [FIGURES[id].start, FIGURES[id].target]) {
        for (const name of FIGURE_JOINT_NAMES) expect(pose[name].z).toBeCloseTo(0, 12);
      }
    }
  });

  it('draws the leg swing forward, not out to the side', () => {
    const t = FIGURES['kalari-leg-swing'].target;
    expect(t.ankleL.z - t.hipL.z).toBeGreaterThan(0.3);
    expect(Math.abs(t.ankleL.x - t.hipL.x)).toBeLessThan(0.01);
    expect(t.ankleR.z).toBeCloseTo(0, 12);
  });

  it('draws the lunge with the front foot forward and the back foot behind', () => {
    const t = FIGURES['ashva-vadivu'].target;
    expect(t.ankleL.z).toBeGreaterThan(0.1);
    expect(t.ankleR.z).toBeLessThan(-0.1);
    expect(t.ankleL.z - t.ankleR.z).toBeGreaterThan(0.5);
    expect(t.ankleL.x - t.ankleR.x).toBeCloseTo(2 * 0.07, 9);
    expect(t.ankleL.y).toBeCloseTo(t.ankleR.y, 9);
  });

  it('puts the right foot forward in the mirrored lunge', () => {
    const m = mirror(FIGURES['ashva-vadivu'].target);
    expect(m.ankleR.z).toBeGreaterThan(0.1);
    expect(m.ankleL.z).toBeLessThan(-0.1);
  });

  it('reaches the squat arms forward and folds the bend forward', () => {
    const g = FIGURES['gaja-vadivu'].target;
    expect(g.wristL.z - g.shoulderL.z).toBeGreaterThan(0.3);
    expect(g.wristL.y).toBeCloseTo(g.shoulderL.y, 12);
    const b = FIGURES['standing-forward-bend'].target;
    expect(b.shoulderL.z - b.hipL.z).toBeGreaterThan(0.25);
  });

  it('eases from exactly 0 to exactly 1 and is flat at both ends', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(-3)).toBe(0);
    expect(easeInOut(7)).toBe(1);
    expect(easeInOut(0.05)).toBeLessThan(0.05);
    expect(easeInOut(0.95)).toBeGreaterThan(0.95);
  });

  it('interpolates from the start pose to the target pose', () => {
    const f = FIGURES['hasta-uttanasana'];
    const a = interpolateFigure(f.start, f.target, 0);
    const b = interpolateFigure(f.start, f.target, 1);
    for (const name of FIGURE_JOINT_NAMES) {
      expect(a[name]).toEqual(f.start[name]);
      expect(b[name].x).toBeCloseTo(f.target[name].x, 12);
      expect(b[name].y).toBeCloseTo(f.target[name].y, 12);
      expect(b[name].z).toBeCloseTo(f.target[name].z, 12);
    }
  });

  it('animates start, target, start and mirrors a sided move on odd cycles only', () => {
    expect(figurePhase(0).t).toBe(0);
    expect(figurePhase(1500).t).toBeGreaterThan(0);
    expect(figurePhase(2400).t).toBe(1);
    expect(figurePhase(FIGURE_CYCLE_MS - 1).t).toBeLessThan(0.01);
    expect(figurePhase(FIGURE_CYCLE_MS).cycle).toBe(1);

    const sided = FIGURES['ashva-vadivu'];
    const left = figureAt(sided, 2400);
    const right = figureAt(sided, FIGURE_CYCLE_MS + 2400);
    expect(left.kneeL.y).toBeCloseTo(right.kneeR.y, 9);
    expect(left.kneeL.x).toBeCloseTo(-right.kneeR.x, 9);

    const plain = FIGURES.pranamasana;
    expect(figureAt(plain, FIGURE_CYCLE_MS + 2400)).toEqual(figureAt(plain, 2400));
  });

  it('shows the left-sided target without animation under reduced motion', () => {
    const f = FIGURES['vrikshasana'];
    expect(figureAt(f, 123456, true)).toBe(f.target);
  });
});
