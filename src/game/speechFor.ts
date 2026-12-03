/**
 * The speech planner (player-feedback, Requirement 3). One pure comparison of
 * two RenderStates, in the manner of `cues()`. It never touches
 * `speechSynthesis`; `speechEngine.ts` does. No Phaser, no DOM, no clock.
 */
import { BREATH_MS } from '../session/constants';
import type { RenderState } from '../session/renderState';
import {
  SPEECH_BREATHE_IN,
  SPEECH_BREATHE_OUT,
  SPEECH_CALIBRATING,
  SPEECH_COUNT_WORDS,
  SPEECH_FRAMING,
  SPEECH_GET_READY,
  SPEECH_HOLD_END,
  SPEECH_HOLD_START,
  SPEECH_HOW_TO,
  SPEECH_SIDE_LEFT,
  SPEECH_SIDE_RIGHT,
  SPEECH_SKIP_OFFER,
  speechNextMove,
} from '../session/texts';
import { BREATH_CYCLE_MS, BREATH_IN_MS } from './assets/storyMath';

export type UtteranceKind = 'instruction' | 'count' | 'hint';

export interface Utterance {
  readonly kind: UtteranceKind;
  readonly text: string;
}

export interface SpeechMemory {
  /** Per hint kind: when it was last spoken (Requirement 3.14, 4.6). */
  readonly lastHintAtMs: Readonly<Record<string, number>>;
  /** True while an utterance from an earlier call is still playing. Set by the caller. */
  readonly speaking: boolean;
}

export interface SpeechResult {
  /** Zero or one utterance (Requirement 3.5). */
  readonly utterances: readonly Utterance[];
  readonly memory: SpeechMemory;
}

export const HINT_REPEAT_MS = 8000;

export const EMPTY_SPEECH_MEMORY: SpeechMemory = Object.freeze({
  lastHintAtMs: Object.freeze({}),
  speaking: false,
});

/** The order in which triggers win when several fire in one call. */
export const SPEECH_PRIORITY = Object.freeze([
  'hold-start',
  'hold-end',
  'side-change',
  'screen',
  'intro',
  'hint',
  'count',
] as const);
export type SpeechTrigger = (typeof SPEECH_PRIORITY)[number];

/** Dawn hook (Requirement 3.17): no dawn line in this spec. */
export function speechForDawn(prev: RenderState, next: RenderState): Utterance | undefined {
  void prev;
  void next;
  return undefined;
}

/** Same two-step breath cycle as `cues.ts` (D4), kept local. */
function breathKey(state: RenderState): number | undefined {
  if (state.screen !== 'breath' || state.breath === undefined) return undefined;
  const ms = state.breath.progressFraction * BREATH_MS;
  if (!Number.isFinite(ms) || ms < 0 || ms >= BREATH_MS) return undefined;
  const cycle = Math.floor(ms / BREATH_CYCLE_MS);
  const inCycle = ms - cycle * BREATH_CYCLE_MS;
  return 2 * cycle + (inCycle >= BREATH_IN_MS ? 1 : 0);
}

const instruction = (text: string): Utterance => ({ kind: 'instruction', text });

type Candidates = Partial<Record<SpeechTrigger, Utterance>>;

function candidates(prev: RenderState, next: RenderState, nowMs: number, memory: SpeechMemory): Candidates {
  const out: Candidates = {};
  const pm = prev.move;
  const nm = next.move;
  const sameMove = pm !== undefined && nm !== undefined && pm.moveId === nm.moveId;

  // Holds: time starts being credited on the same side, or the target is reached.
  if (sameMove && pm.side === nm.side && pm.hold !== undefined && nm.hold !== undefined) {
    if (pm.hold.heldMs <= 0 && nm.hold.heldMs > 0) out['hold-start'] = instruction(SPEECH_HOLD_START);
    if (pm.hold.heldMs < nm.hold.targetMs && nm.hold.heldMs >= nm.hold.targetMs) {
      out['hold-end'] = instruction(SPEECH_HOLD_END);
    }
  }

  if (sameMove && pm.side !== undefined && nm.side !== undefined && pm.side !== nm.side) {
    out['side-change'] = instruction(nm.side === 'right' ? SPEECH_SIDE_RIGHT : SPEECH_SIDE_LEFT);
  }

  // Screen lines: framing, calibrating, get-ready, skip offer, breath cycle.
  if (next.screen === 'framing' && prev.screen !== 'framing') {
    out.screen = instruction(SPEECH_FRAMING);
  } else if (next.screen === 'calibrating' && prev.screen !== 'calibrating') {
    out.screen = instruction(SPEECH_CALIBRATING);
  } else if (
    nm !== undefined &&
    nm.subState === 'getReady' &&
    (pm === undefined || pm.moveId !== nm.moveId || pm.subState !== 'getReady')
  ) {
    out.screen = instruction(SPEECH_GET_READY);
  } else if (
    nm !== undefined &&
    nm.subState === 'offer' &&
    (pm === undefined || pm.moveId !== nm.moveId || pm.subState !== 'offer')
  ) {
    out.screen = instruction(SPEECH_SKIP_OFFER);
  } else {
    const nextKey = breathKey(next);
    if (nextKey !== undefined) {
      const prevKey = breathKey(prev) ?? -1;
      if (nextKey > prevKey) out.screen = instruction(nextKey % 2 === 0 ? SPEECH_BREATHE_IN : SPEECH_BREATHE_OUT);
    }
  }

  if (nm !== undefined && nm.subState === 'intro' && (pm === undefined || pm.moveId !== nm.moveId || pm.subState !== 'intro')) {
    out.intro = instruction(`${speechNextMove(nm.displayName)} ${SPEECH_HOW_TO[nm.moveId]}`);
  }

  // A hint that newly appears, at most once per kind per 8000 ms.
  if (next.hint !== undefined && (prev.hint === undefined || prev.hint.kind !== next.hint.kind)) {
    const last = memory.lastHintAtMs[next.hint.kind];
    if (last === undefined || nowMs - last >= HINT_REPEAT_MS) {
      out.hint = { kind: 'hint', text: next.hint.text };
    }
  }

  if (sameMove && pm.reps !== undefined && nm.reps !== undefined && nm.reps.done > pm.reps.done) {
    const word = SPEECH_COUNT_WORDS[nm.reps.done - 1];
    if (word !== undefined) out.count = { kind: 'count', text: word };
  }

  return out;
}

/** Pure: `speechFor(s, s, ...)` says nothing. At most one utterance per call. */
export function speechFor(prev: RenderState, next: RenderState, nowMs: number, memory: SpeechMemory): SpeechResult {
  const found = candidates(prev, next, nowMs, memory);
  let chosen: Utterance | undefined;
  let trigger: SpeechTrigger | undefined;
  for (const t of SPEECH_PRIORITY) {
    const u = found[t];
    if (u === undefined) continue;
    // A count is dropped while an instruction fires or one is still speaking.
    if (t === 'count' && memory.speaking) continue;
    chosen = u;
    trigger = t;
    break;
  }
  if (chosen === undefined) return { utterances: [], memory };
  if (trigger === 'hint' && next.hint !== undefined) {
    return {
      utterances: [chosen],
      memory: { ...memory, lastHintAtMs: { ...memory.lastHintAtMs, [next.hint.kind]: nowMs } },
    };
  }
  return { utterances: [chosen], memory };
}
