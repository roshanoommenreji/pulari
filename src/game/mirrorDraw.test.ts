import { describe, expect, it } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../detector';
import { DIMMED_ALPHA, MIRROR_SKELETON_COLOUR, jointAlpha, mirrorBones } from './mirrorDraw';
import { SHADOW_BONES, SHADOW_COLOUR } from './shadowDraw';

const MIN = DEFAULT_THRESHOLDS.visibility.min;
const lm = (visibility: number) => ({ x: 0.5, y: 0.5, z: 0, visibility });

describe('jointAlpha', () => {
  it('dims a joint below the visibility threshold', () => {
    expect(jointAlpha(lm(MIN - 0.01), MIN)).toBe(0.35);
    expect(jointAlpha(lm(0), MIN)).toBe(DIMMED_ALPHA);
  });

  it('draws a joint at full alpha at and above the threshold', () => {
    expect(jointAlpha(lm(MIN), MIN)).toBe(1);
    expect(jointAlpha(lm(1), MIN)).toBe(1);
  });
});

describe('mirrorBones', () => {
  const full = Array.from({ length: 13 }, () => 1);

  it('lists exactly the SHADOW_BONES pairs, in order', () => {
    expect(mirrorBones(full).map((b) => [b.from, b.to])).toEqual(SHADOW_BONES.map(([a, b]) => [a, b]));
    expect(mirrorBones(full).every((b) => b.alpha === 1)).toBe(true);
  });

  it('dims a bone when either end is dimmed, and only those bones', () => {
    const alphas = [...full];
    alphas[9] = DIMMED_ALPHA;
    const bones = mirrorBones(alphas);
    bones.forEach((b) => {
      expect(b.alpha).toBe(b.from === 9 || b.to === 9 ? DIMMED_ALPHA : 1);
    });
    expect(bones.some((b) => b.alpha === DIMMED_ALPHA)).toBe(true);
  });

  it('treats a missing joint as dimmed', () => {
    expect(mirrorBones([]).every((b) => b.alpha === DIMMED_ALPHA)).toBe(true);
  });
});

describe('skeleton colour', () => {
  it('reuses the Shadow colour and contains no red', () => {
    expect(MIRROR_SKELETON_COLOUR).toBe(SHADOW_COLOUR);
    const r = (SHADOW_COLOUR >> 16) & 0xff;
    const g = (SHADOW_COLOUR >> 8) & 0xff;
    const b = SHADOW_COLOUR & 0xff;
    expect(r > g + 40 && r > b + 40).toBe(false);
  });
});
