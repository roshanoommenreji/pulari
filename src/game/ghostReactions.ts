/**
 * Ghost reactions, pure (haunted-ui-and-audio, Requirements 6.1, 6.2, 6.3, 6.9, 16).
 * A flinch when effort is counted, and the banish: panic, shrink, dissolve into light.
 * No Phaser, no DOM, no clock, no storage: the scene passes the time and the flash
 * limiter's answer, and draws the pose that comes back.
 *
 * Only `rep`, `heldSecond` and `ghostFlee` Cues start anything. A missed rep, a broken
 * hold or a hint produces no Cue, so nothing here reacts to them (Requirement 6.9),
 * and no reaction attacks or blames the player.
 */
import { GHOST_CENTRES, LOGICAL_WIDTH } from './assets/storyMath';
import type { GhostName } from './assets/storyMath';
import type { Cue, Phase } from './cues';
import { isCalmPhase } from './cues';
import type { EffectsLevel } from './effectsLevel';
import type { GhostFate } from './ghostFates';

export const FLINCH_MS = 350;
export const FLEE_MS = 1600;
/** An escaped ghost retreats into the trees over this long (haunted-story Requirement 6.2). */
export const RETREAT_MS = 2500;
/**
 * How far an escaped ghost drifts toward its nearest scene edge, in logical px, per level. A smooth ease,
 * so the peak speed is 1.5 times the average (at most 144 px/s, 7.5% of the scene width per second).
 * Zero at `still` (Reduced_Motion): the ghost only fades.
 */
export const RETREAT_DRIFT: Readonly<Record<EffectsLevel, number>> = Object.freeze({
  full: 240,
  reduced: 180,
  minimal: 120,
  still: 0,
});
/** At dawn the flees start this far apart, one ghost after the other (Requirement 6.7). */
export const FLEE_STAGGER_MS = 700;
/** The panic is the first quarter of the 1.6 s; the shrink and fade take the rest. */
const PANIC_FRACTION = 0.25;

const GHOST_ORDER: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

/** Largest scale bump of a flinch per level (a fixed cap, never open-ended). Zero at `still`. */
export const FLINCH_BUMP: Readonly<Record<EffectsLevel, number>> = Object.freeze({
  full: 0.06,
  reduced: 0.04,
  minimal: 0.03,
  still: 0,
});
/** The gentle flinch (limiter refused, or `still`): no movement, a soft dip in opacity. */
export const FLINCH_SOFT_DIP = 0.15;
/** Sideways panic shake in logical px per level. None at `still`. */
export const PANIC_SHAKE: Readonly<Record<EffectsLevel, number>> = Object.freeze({
  full: 10,
  reduced: 6,
  minimal: 3,
  still: 0,
});
/** How far a dissolving ghost drifts up, in logical px, per level. */
export const FLEE_DRIFT: Readonly<Record<EffectsLevel, number>> = Object.freeze({
  full: 40,
  reduced: 30,
  minimal: 20,
  still: 0,
});
/** Peak opacity of the soft light a dissolving ghost leaves. */
export const GLOW_PEAK_FULL = 0.5;
export const GLOW_PEAK_GENTLE = 0.2;
/** In yoga, breath and dawn the panic is smaller. */
export const CALM_FACTOR = 0.4;

export interface FleeMode {
  /** Sideways shake amplitude in logical px (0 for none). */
  readonly shake: number;
  /** Scale swell while panicking (0 for none). */
  readonly swell: number;
  /** Upward drift in logical px. */
  readonly drift: number;
  /** Peak opacity of the light. */
  readonly glowPeak: number;
}

/**
 * How a flee looks. The limiter's refusal, a calm phase and the `still` level each make
 * it gentler; the shrink and the fade always run for the full 1.6 s.
 */
export function fleeMode(granted: boolean, level: EffectsLevel, calm: boolean): FleeMode {
  const k = calm ? CALM_FACTOR : 1;
  const lively = granted ? 1 : 0;
  return {
    shake: PANIC_SHAKE[level] * k * lively,
    swell: level === 'still' ? 0 : 0.08 * k * lively,
    drift: FLEE_DRIFT[level] * k,
    glowPeak: (granted && !calm ? GLOW_PEAK_FULL : GLOW_PEAK_GENTLE) * (level === 'still' ? 0.8 : 1),
  };
}

export interface FlinchMode {
  /** Largest scale bump; 0 for the gentle flinch. */
  readonly bump: number;
  /** Dip in opacity; 0 unless gentle. */
  readonly dip: number;
}

/** A flinch bumps the scale; when the limiter refused it or the level is `still` it only dips softly. */
export function flinchMode(granted: boolean, level: EffectsLevel, calm: boolean): FlinchMode {
  const bump = granted ? FLINCH_BUMP[level] * (calm ? 0.5 : 1) : 0;
  return bump > 0 ? { bump, dip: 0 } : { bump: 0, dip: FLINCH_SOFT_DIP };
}

function smoothstep(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Scale and opacity multipliers of a flinch `elapsedMs` after it began. Neutral outside 0 to 350 ms. */
export function flinchCurve(elapsedMs: number, mode: FlinchMode): { scale: number; alphaMul: number } {
  if (!(elapsedMs >= 0) || elapsedMs >= FLINCH_MS) return { scale: 1, alphaMul: 1 };
  const bell = Math.sin((Math.PI * elapsedMs) / FLINCH_MS);
  return { scale: 1 + mode.bump * bell, alphaMul: 1 - mode.dip * bell };
}

export interface FleePose {
  readonly scale: number;
  readonly dx: number;
  readonly dy: number;
  /** Opacity as a share of the opacity the ghost had when it fled, 1 down to 0. */
  readonly alphaMul: number;
  /** Opacity of the light left behind, 0 to the mode's peak and back to 0. */
  readonly glow: number;
}

/**
 * The banish timeline: panic (first 25%), then shrink to nothing while the ghost fades,
 * drifts up and a soft light swells and fades. Smooth throughout; ends at scale 0, alpha 0.
 */
export function fleeCurve(elapsedMs: number, mode: FleeMode): FleePose {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  const p = Math.min(Math.max(t / FLEE_MS, 0), 1);
  const panic = Math.min(p / PANIC_FRACTION, 1);
  const peak = 1 + mode.swell;
  const scale = p < PANIC_FRACTION ? 1 + mode.swell * panic : peak * (1 - smoothstep((p - PANIC_FRACTION) / (1 - PANIC_FRACTION)));
  const shake = p < PANIC_FRACTION ? mode.shake * Math.sin(2 * Math.PI * panic) * (1 - panic) : 0;
  return {
    scale,
    dx: shake,
    dy: -mode.drift * smoothstep(p),
    alphaMul: 1 - smoothstep(p),
    glow: mode.glowPeak * Math.sin(Math.PI * p),
  };
}

export interface RetreatMode {
  /** Horizontal drift in logical px toward the nearest scene edge (0 for a fade only). */
  readonly drift: number;
}

/** How a retreat looks: a slow drift and fade, with no shake, swell or light. Fade only at `still`. */
export function retreatMode(level: EffectsLevel): RetreatMode {
  return { drift: RETREAT_DRIFT[level] };
}

/** The side of the scene a ghost retreats toward: its nearest edge, -1 left or 1 right. */
export function retreatDirection(ghost: GhostName): -1 | 1 {
  return GHOST_CENTRES[ghost].x < LOGICAL_WIDTH / 2 ? -1 : 1;
}

export interface RetreatPose {
  /** Sideways offset in logical px, toward the edge (signed by `dir`). */
  readonly dx: number;
  /** Opacity as a share of the opacity the ghost had at dawn, 1 down to 0. */
  readonly alphaMul: number;
}

/**
 * The retreat timeline: one smooth ease from rest to the end, drifting toward the edge while the ghost
 * fades out. No jump anywhere; at `RETREAT_MS` the ghost is gone.
 */
export function retreatCurve(elapsedMs: number, mode: RetreatMode, dir: -1 | 1): RetreatPose {
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  const e = smoothstep(Math.min(Math.max(t / RETREAT_MS, 0), 1));
  return { dx: dir * mode.drift * e, alphaMul: 1 - e };
}

export interface GhostPose {
  readonly scale: number;
  readonly dx: number;
  readonly dy: number;
  /** Multiplier on the opacity the ghost's presence gives it. */
  readonly alphaMul: number;
  /** When defined, the opacity to draw instead of the presence's (a ghost that has fled has presence 0). */
  readonly alpha: number | undefined;
  readonly glow: number;
}

const NEUTRAL: GhostPose = Object.freeze({ scale: 1, dx: 0, dy: 0, alphaMul: 1, alpha: undefined, glow: 0 });

interface FlinchState {
  readonly startMs: number;
  readonly mode: FlinchMode;
}
type FleeState =
  | { readonly kind: 'banish'; readonly startMs: number; readonly mode: FleeMode; readonly startAlpha: number }
  | {
      readonly kind: 'escape';
      readonly startMs: number;
      readonly mode: RetreatMode;
      readonly dir: -1 | 1;
      readonly startAlpha: number;
    };

export interface ReactionContext {
  readonly nowMs: number;
  readonly level: EffectsLevel;
  readonly phase: Phase;
  /** Presence of each ghost after the change (a flinch needs presence above 0). */
  readonly presence: Readonly<Record<GhostName, number>>;
  /** Opacity each ghost was drawn with before the change; a fleeing ghost fades from it. */
  readonly startAlpha: Readonly<Record<GhostName, number>>;
  /** The shared flash limiter: true when a flash may start now. */
  readonly request: (nowMs: number) => boolean;
  /** The fate of each ghost at dawn. A ghost without one is banished (the dissolve). */
  readonly fates?: Readonly<Record<GhostName, GhostFate>>;
}

/** Per-ghost flinch and flee state. The only mutable part; every curve above is pure. */
export class GhostReactions {
  private readonly flinches = new Map<GhostName, FlinchState>();
  private readonly lastFlinchStart = new Map<GhostName, number>();
  private readonly flees = new Map<GhostName, FleeState>();

  /** Start the reactions that `list` asks for. Cues other than rep, heldSecond and ghostFlee change nothing. */
  apply(list: ReadonlyArray<Cue>, ctx: ReactionContext): void {
    const calm = isCalmPhase(ctx.phase);
    const dawn = list.some((c) => c.kind === 'dawn');
    let fleeIndex = 0;
    // At dawn every ghost present starts 700 ms after the one before, in the order Yakshi, Odiyan, Chathan.
    const fleeing = list.filter((c): c is Extract<Cue, { kind: 'ghostFlee' }> => c.kind === 'ghostFlee');
    if (dawn) fleeing.sort((a, b) => GHOST_ORDER.indexOf(a.ghost) - GHOST_ORDER.indexOf(b.ghost));
    for (const c of fleeing) {
      if (this.flees.has(c.ghost)) continue;
      const startMs = ctx.nowMs + (dawn ? fleeIndex * FLEE_STAGGER_MS : 0);
      if (ctx.fates?.[c.ghost] === 'escaped') {
        // A retreat is not a flash: it asks the limiter for nothing.
        this.flees.set(c.ghost, {
          kind: 'escape',
          startMs,
          mode: retreatMode(ctx.level),
          dir: retreatDirection(c.ghost),
          startAlpha: ctx.startAlpha[c.ghost],
        });
      } else {
        const granted = ctx.request(ctx.nowMs);
        this.flees.set(c.ghost, {
          kind: 'banish',
          startMs,
          mode: fleeMode(granted, ctx.level, calm),
          startAlpha: ctx.startAlpha[c.ghost],
        });
      }
      this.flinches.delete(c.ghost);
      fleeIndex++;
    }
    for (const c of list) {
      if (c.kind === 'rep' && c.ghost !== undefined) this.flinch(c.ghost, ctx, calm);
      if (c.kind === 'heldSecond') {
        const g = this.activeGhost(ctx);
        if (g !== undefined) this.flinch(g, ctx, calm);
      }
    }
  }

  /** The ghost a held second flinches: highest presence above 0 that is not fleeing; ties go in ghost order. */
  private activeGhost(ctx: ReactionContext): GhostName | undefined {
    let best: GhostName | undefined;
    for (const g of GHOST_ORDER) {
      if (this.flees.has(g) || !(ctx.presence[g] > 0)) continue;
      if (best === undefined || ctx.presence[g] > ctx.presence[best]) best = g;
    }
    return best;
  }

  private flinch(ghost: GhostName, ctx: ReactionContext, calm: boolean): void {
    if (this.flees.has(ghost)) return;
    const last = this.lastFlinchStart.get(ghost);
    if (last !== undefined && ctx.nowMs - last < FLINCH_MS) return;
    this.lastFlinchStart.set(ghost, ctx.nowMs);
    this.flinches.set(ghost, { startMs: ctx.nowMs, mode: flinchMode(ctx.request(ctx.nowMs), ctx.level, calm) });
  }

  /** The pose of `ghost` at `nowMs`. A flee that has not started yet (dawn stagger) holds the ghost as it was. */
  pose(ghost: GhostName, nowMs: number): GhostPose {
    const flee = this.flees.get(ghost);
    if (flee !== undefined) {
      const elapsed = nowMs - flee.startMs;
      if (elapsed < 0) return { ...NEUTRAL, alpha: flee.startAlpha };
      if (flee.kind === 'escape') {
        if (elapsed >= RETREAT_MS) return { ...NEUTRAL, alpha: 0 };
        const r = retreatCurve(elapsed, flee.mode, flee.dir);
        return { ...NEUTRAL, dx: r.dx, alpha: flee.startAlpha * r.alphaMul };
      }
      if (elapsed >= FLEE_MS) return { ...NEUTRAL, scale: 0, alpha: 0 };
      const f = fleeCurve(elapsed, flee.mode);
      return { scale: f.scale, dx: f.dx, dy: f.dy, alphaMul: 1, alpha: flee.startAlpha * f.alphaMul, glow: f.glow };
    }
    const flinch = this.flinches.get(ghost);
    if (flinch === undefined) return NEUTRAL;
    const f = flinchCurve(nowMs - flinch.startMs, flinch.mode);
    return { ...NEUTRAL, scale: f.scale, alphaMul: f.alphaMul };
  }

  /** Forget everything (a new session). */
  clear(): void {
    this.flinches.clear();
    this.lastFlinchStart.clear();
    this.flees.clear();
  }
}
