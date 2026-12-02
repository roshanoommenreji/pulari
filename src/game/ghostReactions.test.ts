import { describe, expect, it } from 'vitest';
import { GHOST_BOXES, PLAQUE_H, PLAQUE_SUN_COLUMN, PLAQUE_W, captionBox } from './assets/storyMath';
import type { Cue } from './cues';
import {
  CALM_FACTOR,
  FLEE_MS,
  FLEE_STAGGER_MS,
  FLINCH_BUMP,
  FLINCH_MS,
  GhostReactions,
  fleeCurve,
  fleeMode,
  flinchCurve,
  flinchMode,
} from './ghostReactions';
import type { ReactionContext } from './ghostReactions';
import { createFlashLimiter } from './flashLimiter';
import { CaptionQueue } from './captionQueue';
import type { EffectsLevel } from './effectsLevel';

const present = { yakshi: 0.5, odiyan: 0.5, chathan: 0.5 };
const alphas = { yakshi: 0.4, odiyan: 0.4, chathan: 0.4 };

function ctx(over: Partial<ReactionContext> = {}): ReactionContext {
  return { nowMs: 0, level: 'full', phase: 'kalari', presence: present, startAlpha: alphas, request: () => true, ...over };
}

describe('flinch', () => {
  it('a rep flinches the named ghost for 350 ms and only it', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'rep', ghost: 'odiyan' }], ctx({ nowMs: 1000 }));
    expect(r.pose('odiyan', 1175).scale).toBeCloseTo(1 + FLINCH_BUMP.full, 5);
    expect(r.pose('odiyan', 1000 + FLINCH_MS).scale).toBe(1);
    expect(r.pose('yakshi', 1175).scale).toBe(1);
  });

  it('a rep that names no ghost flinches nobody', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'rep', ghost: undefined }], ctx());
    expect(r.pose('yakshi', 100).scale).toBe(1);
  });

  it('a held second flinches exactly one ghost: the highest presence, ties in Yakshi, Odiyan, Chathan order', () => {
    const r = new GhostReactions();
    let asked = 0;
    const request = (): boolean => {
      asked++;
      return true;
    };
    r.apply([{ kind: 'heldSecond' }], ctx({ presence: { yakshi: 0.5, odiyan: 0, chathan: 0.9 }, request }));
    expect(r.pose('yakshi', 175).scale).toBe(1);
    expect(r.pose('odiyan', 175).scale).toBe(1);
    expect(r.pose('chathan', 175).scale).toBeGreaterThan(1);
    expect(asked).toBe(1);
    const t = new GhostReactions();
    t.apply([{ kind: 'heldSecond' }], ctx());
    expect(t.pose('yakshi', 175).scale).toBeGreaterThan(1);
    expect(t.pose('odiyan', 175).scale).toBe(1);
    expect(t.pose('chathan', 175).scale).toBe(1);
  });

  it('a held second skips a fleeing ghost, and flinches nobody when all have fled or are fleeing', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'ghostFlee', ghost: 'chathan' }], ctx());
    r.apply([{ kind: 'heldSecond' }], ctx({ nowMs: 1000, presence: { yakshi: 0.2, odiyan: 0.4, chathan: 0.9 } }));
    expect(r.pose('odiyan', 1175).scale).toBeGreaterThan(1);
    expect(r.pose('yakshi', 1175).scale).toBe(1);
    const s = new GhostReactions();
    let asked = 0;
    s.apply(
      [{ kind: 'ghostFlee', ghost: 'yakshi' }, { kind: 'ghostFlee', ghost: 'odiyan' }, { kind: 'ghostFlee', ghost: 'chathan' }],
      ctx(),
    );
    s.apply(
      [{ kind: 'heldSecond' }],
      ctx({
        nowMs: 1000,
        request: () => {
          asked++;
          return true;
        },
      }),
    );
    expect(asked).toBe(0);
    for (const g of ['yakshi', 'odiyan', 'chathan'] as const) expect(s.pose(g, 1175).alphaMul).toBe(1);
  });

  it('starts at most one flinch per ghost per 350 ms: at most 3 in a second', () => {
    const r = new GhostReactions();
    let granted = 0;
    const request = (): boolean => {
      granted++;
      return true;
    };
    for (let t = 0; t < 1000; t += 50) r.apply([{ kind: 'rep', ghost: 'yakshi' }], ctx({ nowMs: t, request }));
    expect(granted).toBe(3); // starts at 0, 350, 700
  });

  it('asks the flash limiter once per flinch start and a refusal gives a soft dip, no scale change', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'rep', ghost: 'yakshi' }], ctx({ request: () => false }));
    const p = r.pose('yakshi', 175);
    expect(p.scale).toBe(1);
    expect(p.alphaMul).toBeLessThan(1);
    expect(p.alphaMul).toBeGreaterThan(0.8);
  });

  it('shares the flash budget: the limiter never grants more than 3 starts in a second', () => {
    const limiter = createFlashLimiter();
    const r = new GhostReactions();
    r.apply([{ kind: 'heldSecond' }], ctx({ nowMs: 0, request: (n) => limiter.request(n) }));
    expect(r.pose('yakshi', 175).scale).toBeGreaterThan(1);
    // Two more starts from elsewhere use the budget, so the next flinch in the same second is a gentle dip.
    limiter.request(100);
    limiter.request(200);
    r.apply([{ kind: 'heldSecond' }], ctx({ nowMs: 400, request: (n) => limiter.request(n) }));
    expect(r.pose('yakshi', 575).scale).toBe(1);
    expect(r.pose('yakshi', 575).alphaMul).toBeLessThan(1);
  });

  it('is a fixed, capped bump that is smooth and never above the cap', () => {
    const mode = flinchMode(true, 'full', false);
    let max = 0;
    for (let t = 0; t <= FLINCH_MS; t += 5) max = Math.max(max, flinchCurve(t, mode).scale);
    expect(max).toBeLessThanOrEqual(1 + FLINCH_BUMP.full + 1e-9);
    expect(flinchCurve(0, mode).scale).toBe(1);
    expect(flinchCurve(FLINCH_MS, mode).scale).toBe(1);
  });

  it('does not move at the still level: only a soft fade', () => {
    const mode = flinchMode(true, 'still', false);
    expect(mode.bump).toBe(0);
    expect(mode.dip).toBeGreaterThan(0);
  });

  it('a missed rep gives no Cue and so no reaction at all', () => {
    const r = new GhostReactions();
    const none: Cue[] = [];
    r.apply(none, ctx());
    for (const g of ['yakshi', 'odiyan', 'chathan'] as const) {
      expect(r.pose(g, 100)).toEqual({ scale: 1, dx: 0, dy: 0, alphaMul: 1, alpha: undefined, glow: 0 });
    }
  });
});

describe('banish', () => {
  it('runs panic, shrink and dissolve over 1.6 s and ends at nothing', () => {
    const mode = fleeMode(true, 'full', false);
    const start = fleeCurve(0, mode);
    expect(start.scale).toBe(1);
    expect(start.alphaMul).toBe(1);
    expect(start.glow).toBeCloseTo(0, 9);
    const mid = fleeCurve(FLEE_MS * 0.25, mode);
    expect(mid.scale).toBeCloseTo(1 + mode.swell, 9);
    const end = fleeCurve(FLEE_MS, mode);
    expect(end.scale).toBeCloseTo(0, 9);
    expect(end.alphaMul).toBeCloseTo(0, 9);
    expect(end.glow).toBeCloseTo(0, 9);
    expect(end.dy).toBeCloseTo(-mode.drift, 9);
  });

  it('shrinks and fades monotonically after the panic, with no jump', () => {
    const mode = fleeMode(true, 'full', false);
    let prev = fleeCurve(FLEE_MS * 0.25, mode);
    for (let t = FLEE_MS * 0.25; t <= FLEE_MS; t += 16) {
      const p = fleeCurve(t, mode);
      expect(p.scale).toBeLessThanOrEqual(prev.scale + 1e-9);
      expect(p.alphaMul).toBeLessThanOrEqual(prev.alphaMul + 1e-9);
      expect(prev.scale - p.scale).toBeLessThan(0.1);
      prev = p;
    }
  });

  it('draws the ghost with its last opacity while it dissolves, though presence is already 0', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'ghostFlee', ghost: 'yakshi' }], ctx({ nowMs: 500 }));
    expect(r.pose('yakshi', 500).alpha).toBeCloseTo(0.4, 9);
    expect(r.pose('yakshi', 500 + FLEE_MS / 2).alpha).toBeLessThan(0.4);
    expect(r.pose('yakshi', 500 + FLEE_MS).alpha).toBe(0);
    expect(r.pose('yakshi', 500 + FLEE_MS).scale).toBe(0);
  });

  it('a fleeing ghost does not flinch again', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'ghostFlee', ghost: 'yakshi' }], ctx());
    r.apply([{ kind: 'heldSecond' }], ctx({ nowMs: 400 }));
    expect(r.pose('yakshi', 400).alphaMul).toBe(1);
  });

  it('staggers the dawn flees by 700 ms and holds a waiting ghost as it was', () => {
    const r = new GhostReactions();
    const list: Cue[] = [
      { kind: 'ghostFlee', ghost: 'yakshi' },
      { kind: 'ghostFlee', ghost: 'odiyan' },
      { kind: 'dawn' },
    ];
    r.apply(list, ctx({ nowMs: 1000, phase: 'dawn' }));
    expect(r.pose('odiyan', 1000 + FLEE_STAGGER_MS - 1)).toMatchObject({ scale: 1, alpha: 0.4 });
    expect(r.pose('odiyan', 1000 + FLEE_STAGGER_MS + 800).scale).toBeLessThan(1);
    expect(r.pose('yakshi', 1000 + 800).scale).toBeLessThan(1);
  });

  it('asks the flash limiter once per flee and a refusal makes it gentle', () => {
    let asked = 0;
    const r = new GhostReactions();
    r.apply(
      [{ kind: 'ghostFlee', ghost: 'chathan' }],
      ctx({
        request: () => {
          asked++;
          return false;
        },
      }),
    );
    expect(asked).toBe(1);
    const p = r.pose('chathan', FLEE_MS * 0.1);
    expect(p.dx).toBe(0);
    expect(p.glow).toBeLessThanOrEqual(0.2);
  });

  it('is gentler in the calm phases and at the still level, and never shakes at still', () => {
    const busy = fleeMode(true, 'full', false);
    for (const calm of [true]) {
      const g = fleeMode(true, 'full', calm);
      expect(g.shake).toBeCloseTo(busy.shake * CALM_FACTOR, 9);
      expect(g.swell).toBeLessThan(busy.swell);
      expect(g.glowPeak).toBeLessThan(busy.glowPeak);
    }
    for (const calm of [false, true]) {
      const s = fleeMode(true, 'still', calm);
      expect(s.shake).toBe(0);
      expect(s.swell).toBe(0);
      expect(s.drift).toBe(0);
    }
  });

  it('never shakes more than the level allows', () => {
    for (const level of ['full', 'reduced', 'minimal', 'still'] as EffectsLevel[]) {
      const mode = fleeMode(true, level, false);
      for (let t = 0; t <= FLEE_MS; t += 8) expect(Math.abs(fleeCurve(t, mode).dx)).toBeLessThanOrEqual(mode.shake + 1e-9);
    }
  });

  it('clear forgets every reaction', () => {
    const r = new GhostReactions();
    r.apply([{ kind: 'ghostFlee', ghost: 'yakshi' }], ctx());
    r.clear();
    expect(r.pose('yakshi', 100).alpha).toBeUndefined();
  });
});

describe('Caption during the routine', () => {
  it('a flee in the routine queues its Caption at once, at the ghost where it was', () => {
    const q = new CaptionQueue();
    q.enqueue(['chathan'], 42_000);
    const active = q.tick(42_000, () => true);
    expect(active?.ghost).toBe('chathan');
    const view = { x0: 0, y0: 0, x1: 1920, y1: 1080 };
    const box = captionBox('chathan', view);
    const g = GHOST_BOXES.chathan;
    expect((box.x0 + box.x1) / 2).toBeCloseTo((g.x0 + g.x1) / 2, 5);
    expect(box.x1 - box.x0).toBe(PLAQUE_W);
    expect(box.y1 - box.y0).toBe(PLAQUE_H);
    expect(box.x1 <= PLAQUE_SUN_COLUMN.x0 || box.x0 >= PLAQUE_SUN_COLUMN.x1).toBe(true);
  });

  it('a ghost captioned in the routine is not captioned again at dawn', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi'], 10_000);
    q.enqueue(['odiyan', 'chathan'], 90_000);
    q.enqueue(['yakshi', 'odiyan', 'chathan'], 90_000);
    expect(q.starts().map((s) => s.ghost)).toEqual(['yakshi', 'odiyan', 'chathan']);
    q.clear();
    q.enqueue(['yakshi'], 0);
    expect(q.starts().map((s) => s.ghost)).toEqual(['yakshi']);
  });

  it('a mid-routine Caption waits for the one being shown', () => {
    const q = new CaptionQueue();
    q.enqueue(['yakshi'], 0);
    q.enqueue(['chathan'], 1000);
    expect(q.starts().map((s) => s.startMs)).toEqual([0, 3000]);
  });
});
