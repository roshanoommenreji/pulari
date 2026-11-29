import { describe, expect, it } from 'vitest';
import {
  CONFIG_METADATA,
  ConfigError,
  DEFAULT_THRESHOLDS,
  getConfigValue,
  resolveConfig,
} from '../../src/detector/config';

function keyOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof ConfigError) return e.key;
    throw e;
  }
  return undefined;
}

describe('config', () => {
  it('defaults resolve unchanged and every default sits inside its metadata range', () => {
    expect(resolveConfig()).toEqual(DEFAULT_THRESHOLDS);
    for (const m of CONFIG_METADATA) {
      const v = getConfigValue(DEFAULT_THRESHOLDS, m.path);
      expect(v).toBeGreaterThanOrEqual(m.min);
      expect(v).toBeLessThanOrEqual(m.max);
    }
  });

  it('has the spec default targets and graces', () => {
    expect(DEFAULT_THRESHOLDS.hold.targetMs.pranamasana).toBe(10000);
    expect(DEFAULT_THRESHOLDS.hold.graceMs).toBe(800);
    expect(DEFAULT_THRESHOLDS.hold.supportedGraceMs).toBe(1500);
    expect(Object.isFrozen(DEFAULT_THRESHOLDS.pranamasana.palmsTogether)).toBe(true);
  });

  it('has the Phase 4 defaults from the design', () => {
    const d = DEFAULT_THRESHOLDS;
    expect(d.lunge).toEqual({ bentDeg: 130, straightDeg: 160 });
    expect(d.swing).toEqual({ forwardDeg: 30, restDeg: 15, straightLegDeg: 160 });
    expect(d.dodge).toEqual({ shiftSwu: 0.5, centreSwu: 0.2, limitSwu: 1.2 });
    expect(d.forwardBend.minFlexionDeg).toEqual({ entry: 70, keep: 55 });
    expect(d.pranamasana.palmsTogether).toEqual({ entry: 0.6, keep: 0.8 });
    expect(Object.isFrozen(d.vrikshasana.supported.kickstand.liftSwu)).toBe(true);
  });

  it('names the dotted key for Phase 4 range, margin, entry/keep and supported errors', () => {
    expect(keyOf(() => resolveConfig({ lunge: { bentDeg: 155 } }))).toBe('lunge.straightDeg');
    expect(keyOf(() => resolveConfig({ swing: { restDeg: 25 } }))).toBe('swing.forwardDeg');
    expect(keyOf(() => resolveConfig({ dodge: { centreSwu: 0.45 } }))).toBe('dodge.shiftSwu');
    expect(keyOf(() => resolveConfig({ dodge: { limitSwu: 0.3 } }))).toBe('dodge.shiftSwu');
    expect(keyOf(() => resolveConfig({ forwardBend: { minFlexionDeg: { entry: 50 } } }))).toBe(
      'forwardBend.minFlexionDeg.entry',
    );
    expect(keyOf(() => resolveConfig({ virabhadra: { backLegStraightDeg: 150 } }))).toBe(
      'virabhadra.backLegStraightDeg',
    );
    expect(
      keyOf(() => resolveConfig({ virabhadra: { supported: { armHorizontalTolSwu: { entry: 0.2 } } } })),
    ).toBe('virabhadra.supported.armHorizontalTolSwu.entry');
    expect(keyOf(() => resolveConfig({ vrikshasana: { kneeBandSwu: { entry: 0.1 } } }))).toBe(
      'vrikshasana.kneeBandSwu.entry',
    );
    expect(keyOf(() => resolveConfig({ vrikshasana: { footTolSwu: { keep: 0.2 } } }))).toBe(
      'vrikshasana.footTolSwu.entry',
    );
    expect(
      keyOf(() => resolveConfig({ vrikshasana: { supported: { liftedKneeMax: { entry: 120 } } } })),
    ).toBe('vrikshasana.supported.liftedKneeMax.entry');
    expect(keyOf(() => resolveConfig({ swing: { forwardDeg: 500 } }))).toBe('swing.forwardDeg');
  });

  it('has the retuned Vrikshasana defaults and the kickstand lift floor', () => {
    const v = DEFAULT_THRESHOLDS.vrikshasana;
    expect(v.footTolSwu).toEqual({ entry: 0.55, keep: 0.7 });
    expect(v.supported.footTolSwu).toEqual({ entry: 0.65, keep: 0.8 });
    expect(v.kneeBandSwu).toEqual({ entry: 0.25, keep: 0.2 });
    expect(v.kickstand.liftSwu).toEqual({ entry: 0.15, keep: 0.1 });
    expect(v.supported.kickstand.liftSwu).toEqual({ entry: 0.12, keep: 0.1 });
  });

  it('keeps the supported lifted-knee max at the normal value and rejects anything narrower', () => {
    const v = DEFAULT_THRESHOLDS.vrikshasana;
    expect(v.liftedKneeMax).toEqual({ entry: 130, keep: 145 });
    expect(v.supported.liftedKneeMax).toEqual({ entry: 145, keep: 145 });
    expect(keyOf(() => resolveConfig({ vrikshasana: { supported: { liftedKneeMax: { keep: 144 } } } }))).toBe(
      'vrikshasana.supported.liftedKneeMax.entry',
    );
    // Narrower than the normal keep (145) is rejected by the supported rule.
    expect(
      keyOf(() =>
        resolveConfig({ vrikshasana: { supported: { liftedKneeMax: { entry: 140, keep: 144 } } } }),
      ),
    ).toBe('vrikshasana.supported.liftedKneeMax.keep');
  });

  it('rejects a kickstand lift below the floor and names the key', () => {
    expect(keyOf(() => resolveConfig({ vrikshasana: { kickstand: { liftSwu: { keep: 0.09 } } } }))).toBe(
      'vrikshasana.kickstand.liftSwu.keep',
    );
    expect(
      keyOf(() => resolveConfig({ vrikshasana: { supported: { kickstand: { liftSwu: { keep: 0.05 } } } } })),
    ).toBe('vrikshasana.supported.kickstand.liftSwu.keep');
    expect(
      keyOf(() => resolveConfig({ vrikshasana: { supported: { kickstand: { liftSwu: { entry: 0.09, keep: 0.1 } } } } })),
    ).toBe('vrikshasana.supported.kickstand.liftSwu.entry');
    expect(
      keyOf(() => resolveConfig({ vrikshasana: { kickstand: { liftSwu: { entry: 0.12, keep: 0.1 } } } })),
    ).toBeUndefined();
  });

  it('deep-merges a partial override', () => {
    const c = resolveConfig({ squat: { bentDeg: 120 }, hold: { targetMs: { vrikshasana: 5000 } } });
    expect(c.squat.bentDeg).toBe(120);
    expect(c.squat.straightDeg).toBe(DEFAULT_THRESHOLDS.squat.straightDeg);
    expect(c.hold.targetMs.vrikshasana).toBe(5000);
    expect(c.hold.targetMs.pranamasana).toBe(10000);
  });

  it('names the dotted key for range, margin, pair and unknown-key errors', () => {
    expect(keyOf(() => resolveConfig({ visibility: { min: 2 } }))).toBe('visibility.min');
    expect(keyOf(() => resolveConfig({ squat: { bentDeg: 155 } }))).toBe('squat.straightDeg');
    expect(
      keyOf(() => resolveConfig({ pranamasana: { palmsTogether: { entry: 0.9 } } })),
    ).toBe('pranamasana.palmsTogether.entry');
    expect(keyOf(() => resolveConfig({ hold: { supportedGraceMs: 500 } }))).toBe(
      'hold.supportedGraceMs',
    );
    expect(keyOf(() => resolveConfig({ squat: { nope: 1 } } as never))).toBe('squat.nope');
    expect(keyOf(() => resolveConfig({ squat: { bentDeg: Number.NaN } }))).toBe('squat.bentDeg');
  });
});
