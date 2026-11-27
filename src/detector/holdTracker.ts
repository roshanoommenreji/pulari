/**
 * HoldTracker (Requirements 9 to 14, 19.5).
 *
 * States: Idle -> Seeking -> Holding -> Complete. `start` begins a hold with
 * game-supplied options. A frame is valid when the pose evaluator accepts it
 * (entry tolerance while Seeking, keep tolerance while Holding) and no gating
 * guidance is active. Time is credited only between two consecutive valid
 * frames, as `min(dt, hold.maxFrameGapMs)`. An invalid stretch longer than the
 * grace breaks the hold, which then returns to Seeking without a game reset.
 *
 * Inputs are already-smoothed `Measurements`. The tracker emits data-only
 * events whose timestamps are those of the frame or tick that caused them.
 */
import type { ThresholdConfig } from './config';
import type { Measurements } from './measure';
import { HOLD_EVALUATORS } from './moves/holdMoves';
import type { HoldEvaluatorRegistry } from './moves/holdMoves';
import type { DetectorEvent, HoldMoveId, HoldStartOptions, Side } from './types';

export type HoldState = 'idle' | 'seeking' | 'holding' | 'complete';

export class HoldTracker {
  private state: HoldState = 'idle';
  private opts: HoldStartOptions | undefined;
  private targetMs = 0;
  private graceMs = 0;
  private holdMs = 0;
  private side: Side | undefined;
  /** Timestamp of the previous frame when it was valid, else undefined. */
  private prevValidTs: number | undefined;
  /** Timestamp of the most recent valid frame while Holding. */
  private lastValidTs: number | undefined;
  /** Timestamp of the first invalid frame of the current invalid stretch. */
  private invalidSince: number | undefined;

  constructor(
    private readonly config: ThresholdConfig,
    private readonly evaluators: HoldEvaluatorRegistry = HOLD_EVALUATORS,
  ) {}

  get currentState(): HoldState {
    return this.state;
  }

  get currentHoldMs(): number {
    return this.holdMs;
  }

  /** Begins (or restarts) a hold. Throws `TypeError` for a move without an evaluator. */
  start(opts: HoldStartOptions): void {
    if (this.evaluators[opts.moveId] === undefined) {
      throw new TypeError(`"${opts.moveId}" is not a supported hold move`);
    }
    this.opts = opts;
    this.targetMs = opts.targetMs ?? this.config.hold.targetMs[opts.moveId];
    this.graceMs = opts.supportAid === true ? this.config.hold.supportedGraceMs : this.config.hold.graceMs;
    this.state = 'seeking';
    this.resetRun();
  }

  /** Stops tracking. No events are emitted. */
  stop(): void {
    this.state = 'idle';
    this.opts = undefined;
    this.resetRun();
  }

  /**
   * Feeds one frame. Pass `undefined` measurements for a frame that cannot be
   * measured. `guidanceActive` is true while a gating guidance condition holds.
   */
  update(measurements: Measurements | undefined, timestampMs: number, guidanceActive = false): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    if (this.opts === undefined || this.state === 'idle' || this.state === 'complete') return events;

    if (this.state === 'holding' && this.graceExceeded(timestampMs)) {
      this.breakHold(timestampMs, events);
    }

    const valid = this.isValid(measurements, guidanceActive);
    if (this.state === 'seeking') {
      if (valid) this.enter(timestampMs);
      return events;
    }

    // Holding
    if (!valid) {
      this.prevValidTs = undefined;
      this.invalidSince ??= timestampMs;
      return events;
    }
    this.creditAndReport(timestampMs, events);
    return events;
  }

  /** Advances time without a frame, so the grace can expire. */
  tick(timestampMs: number): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    if (this.state === 'holding' && this.graceExceeded(timestampMs)) {
      this.breakHold(timestampMs, events);
    }
    return events;
  }

  private resetRun(): void {
    this.holdMs = 0;
    this.side = undefined;
    this.prevValidTs = undefined;
    this.lastValidTs = undefined;
    this.invalidSince = undefined;
  }

  private graceExceeded(now: number): boolean {
    const reference = this.invalidSince ?? this.lastValidTs;
    return reference !== undefined && now - reference > this.graceMs;
  }

  private breakHold(timestampMs: number, events: DetectorEvent[]): void {
    const moveId = this.opts!.moveId;
    events.push({ type: 'hold-broken', moveId, timestampMs });
    this.state = 'seeking';
    this.resetRun();
  }

  private isValid(measurements: Measurements | undefined, guidanceActive: boolean): boolean {
    if (measurements === undefined || guidanceActive || this.opts === undefined) return false;
    const evaluate = this.evaluators[this.opts.moveId];
    if (evaluate === undefined) return false;
    const tolerance = this.state === 'holding' ? 'keep' : 'entry';
    const wanted = this.opts.side ?? this.side;
    const result = evaluate(measurements, this.config, tolerance, this.opts.supportAid === true, wanted);
    if (!result.valid) return false;
    if (wanted !== undefined && result.side !== undefined && result.side !== wanted) return false;
    if (this.state === 'seeking' && result.side !== undefined) this.side = result.side;
    return true;
  }

  private enter(timestampMs: number): void {
    this.state = 'holding';
    this.holdMs = 0;
    this.prevValidTs = timestampMs;
    this.lastValidTs = timestampMs;
    this.invalidSince = undefined;
  }

  private creditAndReport(timestampMs: number, events: DetectorEvent[]): void {
    const moveId: HoldMoveId = this.opts!.moveId;
    const previous = this.prevValidTs;
    this.prevValidTs = timestampMs;
    this.lastValidTs = timestampMs;
    this.invalidSince = undefined;
    if (previous === undefined) return;

    const dt = timestampMs - previous;
    if (dt <= 0) return;
    this.holdMs += Math.min(dt, this.config.hold.maxFrameGapMs);

    const side = this.side === undefined ? {} : { side: this.side };
    events.push({
      type: 'hold-progress',
      moveId,
      holdMs: this.holdMs,
      targetMs: this.targetMs,
      ...side,
      timestampMs,
    });
    if (this.holdMs >= this.targetMs) {
      events.push({ type: 'hold-complete', moveId, ...side, timestampMs });
      this.state = 'complete';
    }
  }
}
