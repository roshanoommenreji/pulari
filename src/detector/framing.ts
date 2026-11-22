import { DEFAULT_THRESHOLDS } from './config';
import type { ThresholdConfig } from './config';
import {
  ANKLES,
  ELBOWS,
  FOOT_INDICES,
  HEELS,
  HIPS,
  KNEES,
  LM,
  SHOULDERS,
  UPPER_BODY,
  WRISTS,
} from './landmarks';
import type { LandmarkIndex } from './landmarks';
import type { DetectorEvent, GuidanceKind, Landmark, MoveId, PlayMode } from './types';

/** Guidance kinds the checker derives from frames. Only these gate counting. */
export type FramingKind = 'body-not-in-view' | 'too-close' | 'low-visibility';

/** Guidance kinds set by the caller through `setCondition`. They never gate. */
export type ConditionKind = 'keep-feet-grounded' | 'foot-near-knee';

/** What the required set is for: a move or the calibration window. */
export type FramingTarget = MoveId | 'calibration';

type GuidanceState =
  | { readonly status: 'inactive' }
  | { readonly status: 'pending'; readonly sinceMs: number }
  | { readonly status: 'active'; readonly lastEmitMs: number };

const INACTIVE: GuidanceState = { status: 'inactive' };

const FRAMING_KINDS: readonly FramingKind[] = ['body-not-in-view', 'too-close', 'low-visibility'];
const CONDITION_KINDS: readonly ConditionKind[] = ['keep-feet-grounded', 'foot-near-knee'];

const STANDING_LEG_MOVES: ReadonlySet<FramingTarget> = new Set<FramingTarget>([
  'gaja-vadivu',
  'ashva-vadivu',
  'kalari-leg-swing',
  'side-dodge',
]);

const STANDING_LEG_SET: readonly LandmarkIndex[] = [...SHOULDERS, ...HIPS, ...KNEES, ...ANKLES];
const STANDING_UPPER_SET: readonly LandmarkIndex[] = [...UPPER_BODY, ...HIPS, ...KNEES];
const STANDING_FULL_SET: readonly LandmarkIndex[] = [...STANDING_UPPER_SET, ...ANKLES];
const STANDING_FEET_SET: readonly LandmarkIndex[] = [...STANDING_FULL_SET, ...HEELS, ...FOOT_INDICES];
const SEATED_SET: readonly LandmarkIndex[] = [LM.NOSE, ...SHOULDERS, ...ELBOWS, ...WRISTS];

/** True when the landmark exists and its visibility is a finite number at or above the minimum. */
function isVisible(lm: Landmark | undefined, min: number): boolean {
  return lm !== undefined && Number.isFinite(lm.visibility) && lm.visibility >= min;
}

function visibilityOf(lm: Landmark | undefined): number {
  return lm !== undefined && Number.isFinite(lm.visibility) ? lm.visibility : 0;
}

/**
 * Required landmarks for a mode and target (design table, Requirement 15).
 * In seated mode the hips are added only in frames where both are visible (15.6).
 */
export function requiredLandmarks(
  mode: PlayMode,
  target: FramingTarget,
  image: readonly Landmark[],
  visibilityMin: number = DEFAULT_THRESHOLDS.visibility.min,
): readonly LandmarkIndex[] {
  if (mode === 'seated') {
    const hipsVisible = HIPS.every((i) => isVisible(image[i], visibilityMin));
    return hipsVisible ? [...SEATED_SET, ...HIPS] : SEATED_SET;
  }
  if (target === 'calibration' || target === 'virabhadrasana-ii') return STANDING_FULL_SET;
  if (target === 'vrikshasana') return STANDING_FEET_SET;
  if (STANDING_LEG_MOVES.has(target)) return STANDING_LEG_SET;
  return STANDING_UPPER_SET;
}

/** Frame facts the checker needs. Landmarks are normalised image landmarks. */
export interface FramingInput {
  readonly image: readonly Landmark[];
  readonly required: readonly LandmarkIndex[];
  readonly mode: PlayMode;
  readonly timestampMs: number;
}

/**
 * Tracks guidance conditions. Pure and synchronous: time comes only from the
 * timestamps passed in. Events carry only a kind (15.8).
 */
export class FramingChecker {
  private readonly config: ThresholdConfig;
  private readonly states = new Map<GuidanceKind, GuidanceState>();
  /** Last frame-derived condition values, replayed by `tick`. */
  private lastFramingHold: Record<FramingKind, boolean> = {
    'body-not-in-view': false,
    'too-close': false,
    'low-visibility': false,
  };

  constructor(config: ThresholdConfig = DEFAULT_THRESHOLDS) {
    this.config = config;
  }

  /** Evaluate one frame, or `null` when nobody was detected (the body is not in view). */
  evaluateFrame(input: FramingInput | null, timestampMs?: number): DetectorEvent[] {
    const now = input?.timestampMs ?? timestampMs ?? 0;
    this.lastFramingHold = input === null ? this.absentConditions() : this.frameConditions(input);
    return this.applyFramingConditions(now);
  }

  /** Let time pass without a frame: delays and repeat intervals advance on the last known conditions. */
  tick(timestampMs: number): DetectorEvent[] {
    return this.applyFramingConditions(timestampMs);
  }

  /**
   * Immediate-onset condition for the non-gating kinds. Emits `guidance` on
   * onset, repeats after `guidanceRepeatMs` while it holds, and emits
   * `guidance-cleared` when it ends.
   */
  setCondition(kind: ConditionKind, holds: boolean, timestampMs: number): DetectorEvent[] {
    return this.advance(kind, holds, 0, timestampMs);
  }

  /** Re-evaluates the persistent non-gating conditions with time only. Needed for repeats. */
  tickConditions(timestampMs: number): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    for (const kind of CONDITION_KINDS) {
      if (this.stateOf(kind).status === 'active') {
        events.push(...this.advance(kind, true, 0, timestampMs));
      }
    }
    return events;
  }

  /** True while any frame-derived guidance is active (15.7). */
  get gating(): boolean {
    return FRAMING_KINDS.some((kind) => this.stateOf(kind).status === 'active');
  }

  /** True while the given kind has been emitted and not yet cleared. */
  isActive(kind: GuidanceKind): boolean {
    return this.stateOf(kind).status === 'active';
  }

  /** True while any kind of guidance is active. The Calibrator accepts frames only when this is false. */
  get anyActive(): boolean {
    return [...FRAMING_KINDS, ...CONDITION_KINDS].some((k) => this.isActive(k));
  }

  /** Forget all state without emitting events. */
  reset(): void {
    this.states.clear();
    this.lastFramingHold = { 'body-not-in-view': false, 'too-close': false, 'low-visibility': false };
  }

  private absentConditions(): Record<FramingKind, boolean> {
    return { 'body-not-in-view': true, 'too-close': false, 'low-visibility': false };
  }

  private frameConditions(input: FramingInput): Record<FramingKind, boolean> {
    const { image, required } = input;
    const { framing, visibility } = this.config;
    const total = required.length;
    const visibleCount = required.filter((i) => isVisible(image[i], visibility.min)).length;
    const meanVisibility =
      total === 0 ? 0 : required.reduce<number>((sum, i) => sum + visibilityOf(image[i]), 0) / total;

    let minY = Infinity;
    let maxY = -Infinity;
    for (const lm of image) {
      if (isVisible(lm, visibility.min) && Number.isFinite(lm.y)) {
        minY = Math.min(minY, lm.y);
        maxY = Math.max(maxY, lm.y);
      }
    }
    const extent = maxY >= minY ? maxY - minY : 0;

    return {
      'body-not-in-view': total === 0 || visibleCount / total < framing.inViewMinFraction,
      'too-close': extent > framing.tooCloseFraction[input.mode],
      'low-visibility': total === 0 || meanVisibility < framing.lowVisibilityMean,
    };
  }

  private applyFramingConditions(now: number): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    for (const kind of FRAMING_KINDS) {
      const delay = kind === 'too-close' ? 0 : this.config.framing.guidanceDelayMs;
      events.push(...this.advance(kind, this.lastFramingHold[kind], delay, now));
    }
    return events;
  }

  private stateOf(kind: GuidanceKind): GuidanceState {
    return this.states.get(kind) ?? INACTIVE;
  }

  private advance(
    kind: GuidanceKind,
    holds: boolean,
    delayMs: number,
    now: number,
  ): DetectorEvent[] {
    const state = this.stateOf(kind);
    if (!holds) {
      this.states.set(kind, INACTIVE);
      return state.status === 'active'
        ? [{ type: 'guidance-cleared', kind, timestampMs: now }]
        : [];
    }
    if (state.status === 'active') {
      if (now - state.lastEmitMs >= this.config.framing.guidanceRepeatMs) {
        this.states.set(kind, { status: 'active', lastEmitMs: now });
        return [{ type: 'guidance', kind, timestampMs: now }];
      }
      return [];
    }
    const sinceMs = state.status === 'pending' ? state.sinceMs : now;
    if (now - sinceMs >= delayMs) {
      this.states.set(kind, { status: 'active', lastEmitMs: now });
      return [{ type: 'guidance', kind, timestampMs: now }];
    }
    this.states.set(kind, { status: 'pending', sinceMs });
    return [];
  }
}
