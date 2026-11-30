// __PULARI_DEV_MARKER__
// Dev-only. Must never be statically imported from src/game or src/ui, and must not
// appear in the production build. Pure: no DOM, no network, no storage.
import { FIXTURE_FORMAT_VERSION, MAX_NOTES_LENGTH } from '../detector';
import type {
  Fixture,
  FixtureExpected,
  FixtureReplay,
  MoveId,
  Side,
} from '../detector';
import { routineItemFor, targetsFor } from '../session/routine';

/** Frames buffered for one Move before the capture is dropped (R20.16). */
export const MAX_CAPTURE_FRAMES = 10000;

/** The Move as it stood when it ended. `gentler` is the value in force at that time (D41). */
export interface CaptureMove {
  readonly moveId: MoveId;
  readonly gentler: boolean;
  readonly supportAid: boolean;
  readonly mode: 'camera' | 'keyboard';
  /** True when the Pose_Source is the fixture replay source. */
  readonly replaying: boolean;
}

export interface CaptureOutcome {
  /** How the Move ended. A Move that is still running is never captured. */
  readonly kind: 'completed' | 'skipped';
  /** The Move reached its Playing step. */
  readonly reachedPlaying: boolean;
  /** Recalibration fell back to the previous profile, so there is no neutral segment. */
  readonly fellBack: boolean;
  /** Frames buffered after the neutral segment. */
  readonly framesAfterNeutral: number;
  /** Total frames buffered for this Move. */
  readonly bufferedFrames: number;
}

/** What the detector reported for a hold side. `heldMs` is used when no result was reached. */
export type RawHold =
  | { readonly result: 'complete' }
  | { readonly result: 'broken' }
  | { readonly result: 'none'; readonly heldMs: number };

export interface RawCounts {
  /** Rep Moves: the detector's raw counts. */
  readonly reps?: {
    readonly count: number;
    readonly perSide?: { readonly left: number; readonly right: number };
  };
  /** Hold Moves: what the detector reported for each side (`none` key for an unsided hold). */
  readonly holds?: Partial<Record<Side | 'none', RawHold>>;
}

/** One fixture's label, before the frames are attached. */
export interface CaptureLabel {
  /** Side of a sided hold; undefined for rep Moves and unsided holds. */
  readonly side: Side | undefined;
  readonly expected: FixtureExpected;
  readonly replay: FixtureReplay | undefined;
  readonly notes: string;
}

function holdText(raw: RawHold | undefined): string {
  if (raw === undefined) return '0';
  if (raw.result === 'complete') return 'hold complete';
  if (raw.result === 'broken') return 'hold broken';
  return String(Math.max(0, Math.round(raw.heldMs)));
}

function limitNotes(text: string): string {
  return text.length <= MAX_NOTES_LENGTH ? text : text.slice(0, MAX_NOTES_LENGTH);
}

function notesPrefix(kind: CaptureOutcome['kind']): string {
  return kind === 'skipped' ? 'skipped; detector reported ' : 'game capture: detector reported ';
}

function noFixture(move: CaptureMove, outcome: CaptureOutcome): boolean {
  return (
    move.mode === 'keyboard' ||
    move.replaying ||
    !outcome.reachedPlaying ||
    outcome.fellBack ||
    outcome.bufferedFrames <= 0 ||
    outcome.bufferedFrames > MAX_CAPTURE_FRAMES ||
    outcome.framesAfterNeutral < 1
  );
}

function repLabel(move: CaptureMove, outcome: CaptureOutcome, raw: RawCounts): CaptureLabel[] {
  const t = targetsFor(move.moveId, move.gentler);
  if (t.kind !== 'reps') return [];
  const reached = raw.reps?.count ?? 0;
  let expected: FixtureExpected = { kind: 'reps', count: t.totalReps };
  let notes = `${notesPrefix(outcome.kind)}${reached}`;
  if (t.perSideReps !== undefined) {
    expected = {
      kind: 'reps',
      count: t.totalReps,
      perSide: { left: t.perSideReps, right: t.perSideReps },
    };
    const sides = raw.reps?.perSide;
    if (sides !== undefined && (sides.left > t.perSideReps || sides.right > t.perSideReps)) {
      notes += ` (left ${sides.left}, right ${sides.right}; capped to ${t.perSideReps} per side)`;
    }
  } else if (reached > t.totalReps) {
    notes += ` (capped to ${t.totalReps})`;
  }
  return [{ side: undefined, expected, replay: undefined, notes: limitNotes(notes) }];
}

function holdLabels(move: CaptureMove, outcome: CaptureOutcome, raw: RawCounts): CaptureLabel[] {
  const t = targetsFor(move.moveId, move.gentler);
  if (t.kind !== 'hold') return [];
  const item = routineItemFor(move.moveId);
  const sides: ReadonlyArray<Side | undefined> = item.sides.length === 0 ? [undefined] : item.sides;
  return sides.map((side): CaptureLabel => {
    const replay: FixtureReplay = {};
    if (side !== undefined) replay.side = side;
    if (move.supportAid && item.balance) replay.supportAid = true;
    replay.targetMs = t.targetMs;
    return {
      side,
      expected: { kind: 'hold', result: 'complete', completeCount: 1, brokenCount: 0 },
      replay,
      notes: limitNotes(`${notesPrefix(outcome.kind)}${holdText(raw.holds?.[side ?? 'none'])}`),
    };
  });
}

/**
 * The labels to save for a Move that ended: none, one (rep Moves, unsided holds) or one per
 * hold side. The label is the target the game asked for, never the reps reached (R20.3).
 */
export function buildCaptureLabel(
  move: CaptureMove,
  outcome: CaptureOutcome,
  raw: RawCounts,
): CaptureLabel[] {
  if (noFixture(move, outcome)) return [];
  return routineItemFor(move.moveId).kind === 'reps'
    ? repLabel(move, outcome, raw)
    : holdLabels(move, outcome, raw);
}

/** Attaches a label to frames. The caller picks the neutral segment and the frames. */
export function toFixture(
  move: CaptureMove,
  label: CaptureLabel,
  neutralSegmentEnd: number,
  frames: Fixture['frames'],
): Fixture {
  const fixture: Fixture = {
    formatVersion: FIXTURE_FORMAT_VERSION,
    moveId: move.moveId,
    playMode: 'standing',
    expected: label.expected,
    neutralSegmentEnd,
    frames,
  };
  const withReplay = label.replay === undefined ? fixture : { ...fixture, replay: label.replay };
  return label.notes === '' ? withReplay : { ...withReplay, notes: label.notes };
}

const PAD = 2;

function pad(n: number): string {
  return String(n).padStart(PAD, '0');
}

/** `yyyymmddThhmmss` in local time. */
export function captureTimestamp(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${day}T${time}`;
}

/** `<move>-standing-<side-or-none>-game-<timestamp>.json` (R20.14). */
export function captureFileName(moveId: MoveId, side: Side | undefined, date: Date): string {
  return `${moveId}-standing-${side ?? 'none'}-game-${captureTimestamp(date)}.json`;
}
