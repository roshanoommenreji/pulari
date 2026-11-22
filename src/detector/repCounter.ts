/**
 * Rep_Counter (Requirements 4 to 8, 19.1).
 *
 * One generic hysteresis `RepMachine` runs per channel. A move definition
 * supplies a `RepSample` per channel per frame. Each channel reaches a rep by
 * crossing its enter threshold and then its exit threshold, so amplitude never
 * changes the count. The counter emits `rep-completed` only: there is no rep
 * target and no failed-rep event (4.11, 19.1).
 */
import { getConfigValue } from './config';
import type { ThresholdConfig } from './config';
import type { Measurements } from './measure';
import type { DetectorEvent, MoveId, Side } from './types';

export type RepState = 'unarmed' | 'rest' | 'moved';

/** One channel's measurement for one frame. `undefined` fields mean unavailable. */
export interface RepSample {
  /** Smoothed value compared with the enter threshold. */
  readonly enterValue?: number;
  /** Smoothed value compared with the exit threshold. */
  readonly exitValue?: number;
  /** Extra gate for entering (straight knee, no jump). */
  readonly enterAllowed: boolean;
  /** `false` disqualifies the current cycle. `undefined` means unavailable. */
  readonly qualifies?: boolean;
  /** Direction recorded at entry (side dodge). */
  readonly tag?: Side;
}

/** Which side of a threshold counts as crossed. */
export type CrossDirection = 'below' | 'above';

export interface RepCrossing {
  /** Dotted path of the threshold in `ThresholdConfig`, for example `squat.bentDeg`. */
  readonly threshold: string;
  readonly dir: CrossDirection;
}

export interface RepChannelDef {
  readonly id: string;
  /** Anatomical side reported on the rep event. Omitted for single-channel moves. */
  readonly side?: Side;
  readonly enter: RepCrossing;
  readonly exit: RepCrossing;
}

/** A move's channels and how to measure them. */
export interface RepMoveDef {
  readonly moveId: MoveId;
  readonly channels: readonly RepChannelDef[];
  /** One entry per channel, `undefined` when that channel's sample is unavailable. */
  sample(m: Measurements, config: ThresholdConfig): ReadonlyArray<RepSample | undefined>;
  /** True when this move shows `keep-feet-grounded` guidance on a jump (19.4). */
  readonly checksJump: boolean;
}

function crosses(value: number, threshold: number, dir: CrossDirection): boolean {
  return dir === 'below' ? value < threshold : value > threshold;
}

/** Hysteresis state machine for one channel. */
export class RepMachine {
  private current: RepState = 'unarmed';
  private enteredAtMs = 0;
  private dirty = false;
  private lastSampleMs: number | undefined;
  private tag: Side | undefined;
  private readonly enterThreshold: number;
  private readonly exitThreshold: number;

  constructor(
    private readonly def: RepChannelDef,
    private readonly config: ThresholdConfig,
  ) {
    this.enterThreshold = getConfigValue(config, def.enter.threshold);
    this.exitThreshold = getConfigValue(config, def.exit.threshold);
  }

  get state(): RepState {
    return this.current;
  }

  /** Direction tag recorded when the current cycle was entered. */
  get entryTag(): Side | undefined {
    return this.tag;
  }

  reset(): void {
    this.current = 'unarmed';
    this.dirty = false;
    this.lastSampleMs = undefined;
    this.tag = undefined;
  }

  /**
   * Advance with one sample (or `undefined` when unavailable or gated).
   * Returns true when this call completed a rep.
   */
  update(sample: RepSample | undefined, nowMs: number): boolean {
    const usable =
      sample !== undefined &&
      sample.enterValue !== undefined &&
      sample.exitValue !== undefined &&
      sample.qualifies !== undefined;

    // No accepted sample for longer than the grace returns to Unarmed (4.9).
    if (
      this.current !== 'unarmed' &&
      this.lastSampleMs !== undefined &&
      nowMs - this.lastSampleMs > this.config.rep.graceMs
    ) {
      this.current = 'unarmed';
      this.dirty = false;
    }
    if (!usable) return false;
    this.lastSampleMs = nowMs;

    const enterValue = sample.enterValue as number;
    const exitValue = sample.exitValue as number;
    const exitCrossed = crosses(exitValue, this.exitThreshold, this.def.exit.dir);

    switch (this.current) {
      case 'unarmed':
        if (exitCrossed) this.current = 'rest';
        return false;
      case 'rest':
        if (sample.enterAllowed && crosses(enterValue, this.enterThreshold, this.def.enter.dir)) {
          this.current = 'moved';
          this.enteredAtMs = nowMs;
          this.dirty = !sample.qualifies;
          this.tag = sample.tag;
        }
        return false;
      case 'moved': {
        if (!sample.qualifies) this.dirty = true;
        if (!exitCrossed) return false;
        const counted = !this.dirty && nowMs - this.enteredAtMs >= this.config.rep.minDurationMs;
        this.current = 'rest';
        this.dirty = false;
        return counted;
      }
    }
  }
}

/** Counts reps for one move across its channels. */
export class RepCounter {
  private readonly machines: readonly RepMachine[];
  private total = 0;
  private readonly perSide: Record<Side, number> = { left: 0, right: 0 };

  constructor(
    private readonly def: RepMoveDef,
    private readonly config: ThresholdConfig,
  ) {
    this.machines = def.channels.map((channel) => new RepMachine(channel, config));
  }

  /** Running count of completed reps since the last reset. */
  get count(): number {
    return this.total;
  }

  /** Clears the count and every machine. Call on a move or mode change (4.10). */
  reset(): void {
    this.total = 0;
    this.perSide.left = 0;
    this.perSide.right = 0;
    for (const machine of this.machines) machine.reset();
  }

  /**
   * Process one frame of smoothed measurements. When `gated` is true (framing
   * guidance active) counting pauses but the grace clock still runs (15.7).
   */
  processFrame(m: Measurements, timestampMs: number, gated: boolean): DetectorEvent[] {
    const samples = gated ? [] : this.def.sample(m, this.config);
    return this.advance(samples, timestampMs);
  }

  /** Time passes with no frame (4.9). */
  tick(timestampMs: number): DetectorEvent[] {
    return this.advance([], timestampMs);
  }

  private advance(
    samples: ReadonlyArray<RepSample | undefined>,
    timestampMs: number,
  ): DetectorEvent[] {
    const events: DetectorEvent[] = [];
    this.machines.forEach((machine, i) => {
      if (!machine.update(samples[i], timestampMs)) return;
      const side = this.def.channels[i]!.side;
      this.total += 1;
      if (side === undefined) {
        events.push({ type: 'rep-completed', moveId: this.def.moveId, count: this.total, timestampMs });
      } else {
        this.perSide[side] += 1;
        events.push({
          type: 'rep-completed',
          moveId: this.def.moveId,
          count: this.total,
          side,
          sideCount: this.perSide[side],
          timestampMs,
        });
      }
    });
    return events;
  }
}
