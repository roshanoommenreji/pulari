/**
 * The speech planner (player-feedback, Requirement 3). One pure comparison of
 * two RenderStates, in the manner of `cues()`. It never touches
 * `speechSynthesis`; `speechEngine.ts` does. No Phaser, no DOM, no clock.
 */
import { BREATH_MS } from '../session/constants';
import type { GhostId, RenderState } from '../session/renderState';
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
  LUNGE_HINT,
  PHASE_BREATH_LINE,
  PHASE_YOGA_LINE,
  SPEECH_SKIP_OFFER,
  speechNextMove,
} from '../session/texts';
import { BREATH_CYCLE_MS, BREATH_IN_MS } from './assets/storyMath';
import { dawnResult } from './dawnResult';
import type { GhostFate } from './ghostFates';

/** The hint kind under which the Lunge_Hint is remembered, spoken and shown (Requirement 4.5, 4.6). */
export const LUNGE_HINT_KIND = 'lunge-blocked';
/** How long the Lunge_Hint stays in the Right_Panel each time it fires (design D16). */
export const LUNGE_HINT_SHOW_MS = 3000;

/**
 * What `speechFor` needs from the Form_Meter: whether entry is blocked by the other knee, before and
 * now. Passed beside the RenderStates, never inside them. Absent in Keyboard_Mode.
 */
export interface LungeSignal {
  readonly prevBlocked: boolean;
  readonly blocked: boolean;
}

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
  'phase',
  'hold-start',
  'hold-end',
  'side-change',
  'screen',
  'intro',
  'hint',
  'count',
] as const);
export type SpeechTrigger = (typeof SPEECH_PRIORITY)[number];

/**
 * Dawn hook (player-feedback Requirement 3.17, filled by haunted-story Requirement 6.7): on the edge
 * into dawn it returns the Dawn_Result. The caller speaks it 1.5 s later (`DAWN_SPEECH_DELAY_MS`).
 * Without fates there is nothing to say.
 */
export function speechForDawn(
  prev: RenderState,
  next: RenderState,
  fates?: Readonly<Record<GhostId, GhostFate>>,
): Utterance | undefined {
  if (fates === undefined || prev.screen === 'dawn' || next.screen !== 'dawn') return undefined;
  return { kind: 'instruction', text: dawnResult(fates) };
}

/** The Dawn_Result is spoken this long after the dawn screen starts (haunted-story Requirement 6.7). */
export const DAWN_SPEECH_DELAY_MS = 1500;

/** Same two-step breath cycle as `cues.ts` (D4), kept local. */
function breathKey(state: RenderState): number | undefined {
  if (state.screen !== 'breath' || state.breath === undefined) return undefined;
  const ms = state.breath.progressFraction * BREATH_MS;
  if (!Number.isFinite(ms) || ms < 0 || ms >= BREATH_MS) return undefined;
  const cycle = Math.floor(ms / BREATH_CYCLE_MS);
  const inCycle = ms - cycle * BREATH_CYCLE_MS;
  return 2 * cycle + (inCycle >= BREATH_IN_MS ? 1 : 0);
}

/** One shared object, so `speechFor` can tell the Lunge_Hint from a state hint by identity. */
const lungeHint: Utterance = Object.freeze({ kind: 'hint', text: LUNGE_HINT });

const instruction = (text: string): Utterance => ({ kind: 'instruction', text });

type Candidates = Partial<Record<SpeechTrigger, Utterance>>;

function candidates(
  prev: RenderState,
  next: RenderState,
  nowMs: number,
  memory: SpeechMemory,
  lunge: LungeSignal | undefined,
): Candidates {
  const out: Candidates = {};
  const pm = prev.move;
  const nm = next.move;
  const sameMove = pm !== undefined && nm !== undefined && pm.moveId === nm.moveId;

  // Phase narration (haunted-story R3): entering yoga or breath, before every other row.
  if (prev.story.phase !== 'yoga' && next.story.phase === 'yoga') out.phase = instruction(PHASE_YOGA_LINE);
  else if (prev.story.phase !== 'breath' && next.story.phase === 'breath') {
    out.phase = instruction(PHASE_BREATH_LINE);
  }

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

  // The Lunge_Hint: entry newly blocked by the other knee, within the same per-kind limit.
  if (out.hint === undefined && lunge !== undefined && lunge.blocked && !lunge.prevBlocked) {
    const last = memory.lastHintAtMs[LUNGE_HINT_KIND];
    if (last === undefined || nowMs - last >= HINT_REPEAT_MS) out.hint = lungeHint;
  }

  if (sameMove && pm.reps !== undefined && nm.reps !== undefined && nm.reps.done > pm.reps.done) {
    const word = SPEECH_COUNT_WORDS[nm.reps.done - 1];
    if (word !== undefined) out.count = { kind: 'count', text: word };
  }

  return out;
}

/** Pure: `speechFor(s, s, ...)` says nothing. At most one utterance per call. */
export function speechFor(
  prev: RenderState,
  next: RenderState,
  nowMs: number,
  memory: SpeechMemory,
  lunge?: LungeSignal,
): SpeechResult {
  const found = candidates(prev, next, nowMs, memory, lunge);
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
  if (trigger === 'hint') {
    const kind = found.hint === lungeHint ? LUNGE_HINT_KIND : next.hint?.kind;
    if (kind !== undefined) {
      return {
        utterances: [chosen],
        memory: { ...memory, lastHintAtMs: { ...memory.lastHintAtMs, [kind]: nowMs } },
      };
    }
  }
  return { utterances: [chosen], memory };
}

/** True while the Lunge_Hint is on screen: it was fired less than `LUNGE_HINT_SHOW_MS` ago. */
export function lungeHintVisible(memory: SpeechMemory, nowMs: number): boolean {
  const at = memory.lastHintAtMs[LUNGE_HINT_KIND];
  return at !== undefined && nowMs >= at && nowMs - at < LUNGE_HINT_SHOW_MS;
}
