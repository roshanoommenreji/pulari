import type { RenderState } from '../../session/renderState';
import { KEYBOARD_HOLD_GRACE_MS, KEYBOARD_SUPPORTED_GRACE_MS } from '../../session/constants';
import type { SessionInput } from '../../session/types';

/**
 * Pure keyboard logic: key events and the current render state in, session
 * inputs out. No DOM and no clock of its own; every function takes `nowMs`.
 * The thin listener in `keyboardInputSource.ts` feeds it.
 *
 * Rules: key repeat is ignored for every key (D38). Held keys count as
 * released on a screen or Move change, blur and a hidden page (D39). Every
 * key that is handled in the current state reports `handled`, so the caller
 * calls `preventDefault` (D40).
 */

/** The part of a `KeyboardEvent` the logic reads. */
export interface KeyLike {
  readonly key: string;
  readonly code?: string;
  readonly repeat: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
}

export interface KeyboardLogicState {
  /** Screen, Move and prompted side. A change releases every key. */
  readonly contextKey: string;
  /** Hold target and chair or wall. A change restarts the accrual. */
  readonly holdKey: string;
  readonly pressed: boolean;
  /** Hold time accrued by Space since the hold (re)started. */
  readonly accruedMs: number;
  readonly lastMs: number;
  /** When Space was released, until the grace ends. */
  readonly releasedAtMs: number | undefined;
  /** The accrued value last sent as `holdProgress`. */
  readonly emittedMs: number;
  /**
   * Set after Gentler or the chair/wall toggle was sent mid-hold: the hold
   * restarts at zero, and the key the render showed before the change. The
   * render is stale until the machine has taken the input.
   */
  readonly awaitingFrom: string | undefined;
  /** Reps sent for the render's current counts, so two presses in one frame both count. */
  readonly repsSent: { readonly key: string; readonly n: number };
}

export interface KeyboardStep {
  readonly state: KeyboardLogicState;
  readonly inputs: ReadonlyArray<SessionInput>;
  /** True when the key means something here, so the caller calls `preventDefault`. */
  readonly handled: boolean;
  /**
   * True when M was pressed (not a repeat). Mute is presentation, not session
   * state, so it is not a `SessionInput`; the listener forwards it.
   */
  readonly toggleMute?: true;
  /** True when V was pressed (not a repeat). The Camera view is presentation, like mute. */
  readonly toggleMirror?: true;
}

function contextKeyOf(r: RenderState): string {
  return `${r.screen}|${r.move?.moveId ?? ''}|${r.move?.side ?? ''}`;
}

function holdKeyOf(r: RenderState): string {
  return `${r.move?.hold?.targetMs ?? ''}|${r.supportAid ? 'aid' : 'none'}`;
}

function fresh(r: RenderState, nowMs: number): KeyboardLogicState {
  return {
    contextKey: contextKeyOf(r),
    holdKey: holdKeyOf(r),
    pressed: false,
    accruedMs: 0,
    lastMs: nowMs,
    releasedAtMs: undefined,
    emittedMs: 0,
    awaitingFrom: undefined,
    repsSent: { key: '', n: 0 },
  };
}

export function createKeyboardLogicState(r: RenderState, nowMs: number): KeyboardLogicState {
  return fresh(r, nowMs);
}

/** A Move step in which reps and holds count. */
function isPlayable(r: RenderState): boolean {
  const sub = r.move?.subState;
  return r.screen === 'move' && (sub === 'playing' || sub === 'hinted' || sub === 'offer');
}

function graceMs(r: RenderState): number {
  return r.supportAid ? KEYBOARD_SUPPORTED_GRACE_MS : KEYBOARD_HOLD_GRACE_MS;
}

/** A screen or Move change releases every key; a target or chair/wall change restarts the accrual. */
function sync(state: KeyboardLogicState, r: RenderState, nowMs: number): KeyboardLogicState {
  if (state.contextKey !== contextKeyOf(r)) return fresh(r, nowMs);
  if (state.awaitingFrom !== undefined) {
    // The restart already happened when the key was pressed.
    return holdKeyOf(r) === state.awaitingFrom
      ? state
      : { ...state, holdKey: holdKeyOf(r), awaitingFrom: undefined };
  }
  if (state.holdKey !== holdKeyOf(r)) {
    return {
      ...state,
      holdKey: holdKeyOf(r),
      accruedMs: 0,
      emittedMs: 0,
      lastMs: nowMs,
      releasedAtMs: undefined,
    };
  }
  return state;
}

function accrue(state: KeyboardLogicState, nowMs: number): KeyboardLogicState {
  if (!state.pressed) return state;
  return { ...state, accruedMs: state.accruedMs + Math.max(0, nowMs - state.lastMs), lastMs: nowMs };
}

/**
 * Advance the hold: send the accrued time while Space is down, and send
 * `holdBroken` once Space has been up longer than the grace.
 */
export function advanceKeyboard(state: KeyboardLogicState, r: RenderState, nowMs: number): KeyboardStep {
  let s = sync(state, r, nowMs);
  const inputs: SessionInput[] = [];
  const hold = r.move?.hold;
  if (isPlayable(r) && hold !== undefined) {
    const side = r.move?.side;
    s = accrue(s, nowMs);
    if (s.accruedMs !== s.emittedMs) {
      inputs.push({ kind: 'holdProgress', side, holdMs: s.accruedMs, targetMs: hold.targetMs });
      s = { ...s, emittedMs: s.accruedMs };
    } else if (!s.pressed && s.releasedAtMs !== undefined && nowMs - s.releasedAtMs > graceMs(r)) {
      inputs.push({ kind: 'holdBroken', side });
      s = { ...s, accruedMs: 0, emittedMs: 0, releasedAtMs: undefined };
    }
  }
  return { state: s, inputs, handled: false };
}

function isSpace(e: KeyLike): boolean {
  return e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space';
}

/** The session input a non-Space key gives in the current state, if any. */
function actionFor(e: KeyLike, r: RenderState): SessionInput | undefined {
  const onMove = r.screen === 'move' && r.move !== undefined;
  // Stop is on every Stop_Screen, never guarded, and the same input as the button (R27.9).
  if (e.key === 'Escape' || e.key === 'Esc') return r.stopVisible ? { kind: 'stop' } : undefined;
  if (e.key === 'Enter') {
    if (r.screen === 'title') return { kind: 'startSession' };
    if (r.screen === 'notice') return { kind: 'acknowledgeNotice' };
    if (onMove && r.move?.subState === 'intro') return { kind: 'moveReady' };
    if (r.screen === 'dawn') return { kind: 'continueToTitle' };
    return undefined;
  }
  switch (e.key.toLowerCase()) {
    case 's':
      return onMove || r.screen === 'breath' ? { kind: 'skip' } : undefined;
    case 'g':
      return onMove ? { kind: 'setGentler' } : undefined;
    case 'c':
      return onMove && r.move?.showSupportToggle === true
        ? { kind: 'setSupportAid', on: !r.supportAid }
        : undefined;
    default:
      return undefined;
  }
}

/**
 * One rep for the prompted side. There is no wrong input to reject. Counts
 * are the render's plus the reps already sent for those same counts.
 */
function repStep(s: KeyboardLogicState, r: RenderState): { input: SessionInput; state: KeyboardLogicState } | undefined {
  const reps = r.move?.reps;
  if (reps === undefined) return undefined;
  const key = `${contextKeyOf(r)}|${reps.done}|${reps.perSide?.left ?? ''}|${reps.perSide?.right ?? ''}`;
  const n = (s.repsSent.key === key ? s.repsSent.n : 0) + 1;
  const state = { ...s, repsSent: { key, n } };
  const totalCount = reps.done + n;
  if (reps.perSide === undefined) return { input: { kind: 'repProgress', totalCount }, state };
  const side = r.move?.side ?? 'left';
  const sideCount = (side === 'right' ? reps.perSide.right : reps.perSide.left) + n;
  return { input: { kind: 'repProgress', side, sideCount, totalCount }, state };
}

export function keyDown(state: KeyboardLogicState, e: KeyLike, r: RenderState, nowMs: number): KeyboardStep {
  const advanced = advanceKeyboard(state, r, nowMs);
  let s = advanced.state;
  const inputs: SessionInput[] = [...advanced.inputs];
  if (e.ctrlKey === true || e.metaKey === true || e.altKey === true) {
    return { state: s, inputs, handled: false };
  }

  // M mutes on every screen, in both modes, with no guard (like Stop). A repeat is
  // handled (no page action) but never toggles.
  if (e.key === 'm' || e.key === 'M') {
    return e.repeat ? { state: s, inputs, handled: true } : { state: s, inputs, handled: true, toggleMute: true };
  }

  // V toggles the Camera view on every screen, like M. A repeat is handled but never toggles.
  if (e.key === 'v' || e.key === 'V') {
    return e.repeat ? { state: s, inputs, handled: true } : { state: s, inputs, handled: true, toggleMirror: true };
  }

  if (isSpace(e)) {
    if (!isPlayable(r)) return { state: s, inputs, handled: false };
    // A repeat is handled (so the page does not scroll or click) but never acts.
    if (e.repeat) return { state: s, inputs, handled: true };
    if (r.move?.hold !== undefined) {
      if (!s.pressed) s = { ...s, pressed: true, lastMs: nowMs, releasedAtMs: undefined };
    } else {
      const rep = repStep(s, r);
      if (rep !== undefined) {
        inputs.push(rep.input);
        s = rep.state;
      }
    }
    return { state: s, inputs, handled: true };
  }

  const action = actionFor(e, r);
  if (action === undefined) return { state: s, inputs, handled: false };
  if (!e.repeat) {
    inputs.push(action);
    // Gentler and the chair/wall toggle make the machine keep the held time as its
    // base, so the keyboard hold restarts from zero (the render is stale until then).
    const changesHold =
      isPlayable(r) &&
      r.move?.hold !== undefined &&
      ((action.kind === 'setGentler' && !r.gentler) || action.kind === 'setSupportAid');
    if (changesHold) {
      s = { ...s, accruedMs: 0, emittedMs: 0, lastMs: nowMs, awaitingFrom: holdKeyOf(r) };
    }
  }
  return { state: s, inputs, handled: true };
}

/** Space released. Other keys have nothing to release. */
export function keyUp(state: KeyboardLogicState, e: KeyLike, r: RenderState, nowMs: number): KeyboardStep {
  if (!isSpace(e)) return { state, inputs: [], handled: false };
  return releaseAll(state, r, nowMs);
}

/** Blur or a hidden page: every held key counts as released. */
export function releaseAll(state: KeyboardLogicState, r: RenderState, nowMs: number): KeyboardStep {
  const advanced = advanceKeyboard(state, r, nowMs);
  let s = advanced.state;
  if (s.pressed) {
    s = accrue(s, nowMs);
    s = { ...s, pressed: false, releasedAtMs: nowMs };
  }
  return { state: s, inputs: advanced.inputs, handled: false };
}
