import type { SmoothingThresholds } from './config';

/** Milliseconds in one second. */
export const MS_PER_SECOND = 1000;

/** Smoothing factor for a first-order low-pass filter. Always in (0, 1). */
function smoothingFactor(dtSeconds: number, cutoffHz: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtSeconds);
}

/**
 * One Euro filter (Casiez, Roussel and Vogel, CHI 2012) with timestamp-based
 * coefficients. Each output is a convex combination of the previous output
 * and the new input, so it never leaves the range of inputs seen since reset.
 */
export class OneEuroFilter {
  private prevValue: number | undefined;
  private prevDerivative = 0;
  private prevTimeMs = 0;

  constructor(private readonly params: SmoothingThresholds) {}

  /** True once a sample has been accepted since construction or reset. */
  get hasState(): boolean {
    return this.prevValue !== undefined;
  }

  /** Time of the last accepted sample. Meaningful only when `hasState`. */
  get lastTimeMs(): number {
    return this.prevTimeMs;
  }

  reset(): void {
    this.prevValue = undefined;
    this.prevDerivative = 0;
    this.prevTimeMs = 0;
  }

  /**
   * Filters one sample. The first sample passes through unchanged. A sample
   * whose timestamp is not after the previous one is ignored and the previous
   * output is returned.
   */
  filter(value: number, tMs: number): number {
    if (this.prevValue === undefined) {
      this.prevValue = value;
      this.prevDerivative = 0;
      this.prevTimeMs = tMs;
      return value;
    }
    const dt = (tMs - this.prevTimeMs) / MS_PER_SECOND;
    if (!(dt > 0)) return this.prevValue;

    const rawDerivative = (value - this.prevValue) / dt;
    const dAlpha = smoothingFactor(dt, this.params.derivativeCutoff);
    const derivative = this.prevDerivative + dAlpha * (rawDerivative - this.prevDerivative);

    const cutoff = this.params.minCutoff + this.params.speedCoeff * Math.abs(derivative);
    const alpha = smoothingFactor(dt, cutoff);
    const output = this.prevValue + alpha * (value - this.prevValue);

    this.prevValue = output;
    this.prevDerivative = derivative;
    this.prevTimeMs = tMs;
    return output;
  }

  /** Previous output, or undefined when there is no state. */
  get output(): number | undefined {
    return this.prevValue;
  }
}

/** A bank of One Euro filters, one per signal id. */
export class SignalSmoother {
  private readonly filters = new Map<string, OneEuroFilter>();

  constructor(private readonly params: SmoothingThresholds) {}

  /**
   * Feeds one value for a signal.
   * - Available value: returns the filtered value.
   * - Unavailable value: returns the previous output and adds no sample. Once
   *   the signal has had no sample for more than `graceMs`, its state is
   *   cleared and the output is `undefined` until the next sample, which
   *   passes through unchanged.
   */
  update(
    signalId: string,
    value: number | undefined,
    tMs: number,
    graceMs: number,
  ): number | undefined {
    let filter = this.filters.get(signalId);
    if (value !== undefined && Number.isFinite(value)) {
      if (filter === undefined) {
        filter = new OneEuroFilter(this.params);
        this.filters.set(signalId, filter);
      }
      return filter.filter(value, tMs);
    }
    if (filter === undefined || !filter.hasState) return undefined;
    if (tMs - filter.lastTimeMs > graceMs) {
      filter.reset();
      return undefined;
    }
    return filter.output;
  }

  /** Clears the state of one signal, or of all signals when no id is given. */
  reset(signalId?: string): void {
    if (signalId === undefined) {
      this.filters.clear();
      return;
    }
    this.filters.delete(signalId);
  }
}
