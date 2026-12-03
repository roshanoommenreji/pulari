/**
 * The Form_Meter as drawn (player-feedback task 3.2; Requirements 1.6, 4.1, 4.3, 4.8, 4.10, 4.13).
 * Lives in `src/game` because it reads both `src/ui` and the game's flash table, the same way
 * `mirrorView.test.ts` does.
 */
import { describe, expect, it } from 'vitest';
import { LUNGE_HINT, METER_ADJUST, METER_IN_POSITION } from '../session/texts';
import { PARTS, partsOf, regionsOf } from '../ui/hudLayout';
import { METER_MARKER_FRACTION, meterPlan } from '../ui/meterView';
import { METER_TRANSITION_MS, meterCss, overlayCss } from '../ui/overlayStyles';
import { COLORS } from '../ui/theme';
import { FLASH_EFFECTS, MAX_FLASHES_PER_SECOND, flashRate } from './flashBudget';
import { EFFECTS_LEVELS } from './effectsLevel';
import type { FormMeterView } from './formMeter';

function rep(value: number, passed: boolean): FormMeterView {
  return { kind: 'rep', value, passed, lungeBlocked: false };
}

describe('meter layout (D10)', () => {
  it('puts the meter after the count in the Right_Panel and keeps the other regions', () => {
    expect(PARTS).toContain('meter');
    expect(partsOf('compact', 'right')).toEqual(['hud', 'meter']);
    expect(partsOf('compact', 'left')).not.toContain('meter');
    expect(partsOf('card', 'card')).not.toContain('meter');
    expect(regionsOf('compact')).toEqual(['left', 'right']);
  });
});

describe('meter plan', () => {
  it('fills the bar in step with the view, up to the marker', () => {
    const fills = [0, 0.25, 0.5, 0.75, 1].map((v) => {
      const plan = meterPlan(rep(v, false));
      return plan?.kind === 'bar' ? plan.fillPercent : -1;
    });
    expect(fills).toEqual([0, 20, 40, 60, 80]);
    expect(fills).toEqual([...fills].sort((a, b) => a - b));
  });

  it('puts the marker at the Enter_Threshold and the gold fill past it', () => {
    const before = meterPlan(rep(1, false));
    const past = meterPlan(rep(1, true));
    expect(before).toMatchObject({ kind: 'bar', gold: false, markerPercent: METER_MARKER_FRACTION * 100 });
    expect(past).toMatchObject({ kind: 'bar', gold: true, fillPercent: 100 });
    if (before?.kind === 'bar' && past?.kind === 'bar') expect(past.fillPercent).toBeGreaterThan(before.markerPercent);
  });

  it('clamps an out-of-range value', () => {
    expect(meterPlan(rep(7, false))).toMatchObject({ fillPercent: 80 });
    expect(meterPlan(rep(-3, false))).toMatchObject({ fillPercent: 0 });
    expect(meterPlan(rep(Number.NaN, false))).toMatchObject({ fillPercent: 0 });
  });

  it('shows "In position" in gold and "Adjust" in the plain colour for a hold', () => {
    expect(meterPlan({ kind: 'hold', inPosition: true })).toEqual({ kind: 'word', text: 'In position', gold: true });
    expect(meterPlan({ kind: 'hold', inPosition: false })).toEqual({ kind: 'word', text: 'Adjust', gold: false });
    expect(METER_IN_POSITION).toBe('In position');
    expect(METER_ADJUST).toBe('Adjust');
  });

  it('shows nothing for `none`, or with no view (Keyboard_Mode)', () => {
    expect(meterPlan({ kind: 'none' })).toBeUndefined();
    expect(meterPlan(undefined)).toBeUndefined();
  });

  it('keeps the Lunge_Hint wording', () => {
    expect(LUNGE_HINT).toBe('Keep your back leg long.');
  });
});

describe('meter styles follow the Flash_Rule and use no red (4.8, 4.13)', () => {
  const css = meterCss();

  function isRedHue(hex: string): boolean {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return r > 150 && r > g * 1.6 && r > b * 1.6;
  }

  it('paints only non-red colours', () => {
    expect(css).not.toMatch(/\bred\b|crimson|scarlet|tomato|firebrick|rgba?\(/i);
    for (const hex of css.match(/#[0-9a-fA-F]{6}\b/g) ?? []) expect(isRedHue(hex), hex).toBe(false);
    for (const key of ['meterTrack', 'meterFill', 'meterGold', 'meterMarker'] as const) {
      expect(isRedHue(COLORS[key]), key).toBe(false);
    }
  });

  it('has no animation, and a width transition of at most 100 ms that reduced motion removes', () => {
    expect(css).not.toMatch(/@keyframes|animation/i);
    expect(METER_TRANSITION_MS).toBeLessThanOrEqual(100);
    const times = [...css.matchAll(/transition:[^;]*?(\d+)ms/g)].map((m) => Number(m[1]));
    expect(times.length).toBeGreaterThan(0);
    for (const t of times) expect(t).toBeLessThanOrEqual(100);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*transition: none/);
  });

  it('is part of the overlay stylesheet and shrinks no text', () => {
    expect(overlayCss()).toContain(css.trim());
    expect(css).toMatch(/font-size: clamp\(32px/);
  });

  it('adds no entry to the flash table, and every entry stays at or under 3 per second', () => {
    expect(FLASH_EFFECTS.map((e) => e.id).filter((id) => /meter/i.test(id))).toEqual([]);
    for (const effect of FLASH_EFFECTS) {
      for (const level of EFFECTS_LEVELS) expect(flashRate(effect, level)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
    }
  });
});
