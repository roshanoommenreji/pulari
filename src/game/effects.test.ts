import { describe, expect, it } from 'vitest';
import { EffectsGovernor, LOW_FPS_RUN_MS, nextEffectsLevel } from './effectsGovernor';
import { EFFECTS_LEVELS, PARTICLE_CAPS, particleCap, stepDown } from './effectsLevel';
import { FLASH_EFFECTS, MAX_FLASHES_PER_SECOND, flashRate } from './flashBudget';
import { connectEffects } from './reducedMotion';
import type { ReducedMotionHost } from './reducedMotion';
import type { VisibilityHost } from './visibilityHost';

const SLOW = 40; // 25 fps
const FAST = 16;

function runSlow(governor: EffectsGovernor, ms: number): void {
  for (let t = 0; t < ms; t += SLOW) governor.onFrame(SLOW);
}

describe('particle caps', () => {
  it('are 120, 50, 0, 0 and fall at every step down to 0', () => {
    expect(EFFECTS_LEVELS.map(particleCap)).toEqual([120, 50, 0, 0]);
    expect(PARTICLE_CAPS.full).toBeGreaterThan(PARTICLE_CAPS.reduced);
    expect(PARTICLE_CAPS.reduced).toBeGreaterThan(PARTICLE_CAPS.minimal);
  });
});

describe('effects governor', () => {
  it('steps down one level after 3 s under 30 fps, and not before', () => {
    const g = new EffectsGovernor();
    runSlow(g, LOW_FPS_RUN_MS - SLOW * 2);
    expect(g.level).toBe('full');
    runSlow(g, SLOW * 4);
    expect(g.level).toBe('reduced');
  });

  it('restarts the count at 30 fps or more', () => {
    const g = new EffectsGovernor();
    runSlow(g, 2800);
    g.onFrame(1000 / 30);
    runSlow(g, 2800);
    expect(g.level).toBe('full');
  });

  it('needs a fresh 3 s per step and stops at minimal', () => {
    const g = new EffectsGovernor();
    runSlow(g, 3200);
    expect(g.level).toBe('reduced');
    runSlow(g, 3200);
    expect(g.level).toBe('minimal');
    runSlow(g, 30000);
    expect(g.level).toBe('minimal');
  });

  it('never raises the level on fast frames', () => {
    const g = new EffectsGovernor();
    runSlow(g, 3200);
    for (let i = 0; i < 1000; i++) g.onFrame(FAST);
    expect(g.level).toBe('reduced');
  });

  it('ignores frames while hidden and the first frame after', () => {
    const g = new EffectsGovernor();
    g.onHidden();
    g.onFrame(10000);
    g.onVisible();
    g.onFrame(10000);
    expect(g.level).toBe('full');
    expect(g.belowThresholdMs).toBe(0);
  });

  it('is still under Reduced_Motion and returns to the frame-rate level when it ends', () => {
    const g = new EffectsGovernor(true);
    expect(g.level).toBe('still');
    runSlow(g, 3200);
    expect(g.level).toBe('still');
    g.setReducedMotion(false);
    expect(g.level).toBe('reduced');
  });

  it('tells subscribers only when the level changes', () => {
    const g = new EffectsGovernor();
    const seen: string[] = [];
    g.subscribe((l) => seen.push(l));
    runSlow(g, 3200);
    g.setReducedMotion(true);
    g.setReducedMotion(true);
    expect(seen).toEqual(['reduced', 'still']);
  });

  it('nextEffectsLevel matches the design', () => {
    expect(nextEffectsLevel(0, 'full', true)).toBe('still');
    expect(nextEffectsLevel(3000, 'full', false)).toBe('reduced');
    expect(nextEffectsLevel(3000, 'minimal', false)).toBe('minimal');
    expect(nextEffectsLevel(2999, 'full', false)).toBe('full');
    expect(stepDown('still')).toBe('still');
  });
});

describe('reduced-motion wiring', () => {
  it('reads once at boot and again on change, and follows visibility', () => {
    let reduced = false;
    let change: (v: boolean) => void = () => undefined;
    let hide: () => void = () => undefined;
    const host: ReducedMotionHost = {
      matches: () => reduced,
      onChange: (l) => {
        change = l;
        return () => undefined;
      },
    };
    const visibility: VisibilityHost = {
      onHidden: (l) => {
        hide = l;
        return () => undefined;
      },
      onVisible: () => () => undefined,
    };
    const g = new EffectsGovernor();
    reduced = true;
    connectEffects(g, host, visibility);
    expect(g.level).toBe('still');
    change(false);
    expect(g.level).toBe('full');
    change(true);
    expect(g.level).toBe('still');
    hide();
    expect(g.belowThresholdMs).toBe(0);
  });
});

describe('flash table', () => {
  it('has unique ids and keeps every qualifying flash at or under 3 per second at every level', () => {
    expect(new Set(FLASH_EFFECTS.map((e) => e.id)).size).toBe(FLASH_EFFECTS.length);
    for (const effect of FLASH_EFFECTS) {
      for (const level of EFFECTS_LEVELS) {
        expect(flashRate(effect, level)).toBeLessThanOrEqual(MAX_FLASHES_PER_SECOND);
      }
    }
  });
});
