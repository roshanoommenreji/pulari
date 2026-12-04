/**
 * A tiny scheduler for one delayed line, on the injected clock (haunted-story Requirement 6.7).
 * There is no timer: the caller polls it once per frame, so it follows the same clock as the
 * session and a test can step it exactly. Composition over the engine's `say` only.
 */
import type { MsClock } from './clock';
import type { SpeechRequest } from './speechEngine';

export interface SayPort {
  say(request: SpeechRequest): void;
}

export class DelayedSay {
  private due: { readonly atMs: number; readonly request: SpeechRequest } | undefined;

  constructor(
    private readonly engine: SayPort | undefined,
    private readonly clock: MsClock,
  ) {}

  /** Schedules a line `delayMs` from now. A new schedule replaces a pending one. */
  schedule(request: SpeechRequest, delayMs: number): void {
    this.due = { atMs: this.clock.nowMs() + delayMs, request };
  }

  /** Drops the pending line (reset, Stop, Esc). */
  cancel(): void {
    this.due = undefined;
  }

  get pending(): boolean {
    return this.due !== undefined;
  }

  /** Speaks the line once its time has come. Call once per frame. */
  poll(): void {
    const due = this.due;
    if (due === undefined || this.clock.nowMs() < due.atMs) return;
    this.due = undefined;
    this.engine?.say(due.request);
  }
}

/** Spec design name: `delayedSay(engine, utterance, delayMs, clock)`, returning the handle to poll or cancel. */
export function delayedSay(
  engine: SayPort | undefined,
  request: SpeechRequest,
  delayMs: number,
  clock: MsClock,
): DelayedSay {
  const d = new DelayedSay(engine, clock);
  d.schedule(request, delayMs);
  return d;
}
