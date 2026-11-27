import { LANDMARK_COUNT } from './landmarks';
import type { GuidanceKind, MoveId, PlayMode, Side } from './types';

/** Version written by `serializeFixture` and accepted by `parseFixture`. */
export const FIXTURE_FORMAT_VERSION = 1;

/** Decimal places kept for landmark coordinates and visibility. */
export const COORDINATE_DECIMALS = 5;

/** Decimal places kept for frame timestamps, in milliseconds. */
export const TIMESTAMP_DECIMALS = 3;

/** Longest notes text a fixture may carry, in characters. */
export const MAX_NOTES_LENGTH = 500;

/** Smallest Hold_Target a replay block may carry, in milliseconds. */
const MIN_TARGET_MS = 1000;

/** Numbers in one landmark entry: x, y, z, visibility. */
const LANDMARK_TUPLE_LENGTH = 4;

const MOVE_IDS: readonly MoveId[] = [
  'gaja-vadivu',
  'ashva-vadivu',
  'kalari-leg-swing',
  'side-dodge',
  'pranamasana',
  'hasta-uttanasana',
  'standing-forward-bend',
  'virabhadrasana-ii',
  'vrikshasana',
];

const PLAY_MODES: readonly PlayMode[] = ['standing', 'seated'];

const GUIDANCE_KINDS: readonly GuidanceKind[] = [
  'body-not-in-view',
  'too-close',
  'low-visibility',
  'keep-feet-grounded',
  'foot-near-knee',
];

/** One landmark as stored in a fixture: x, y, z (normalised) and visibility. */
export type FixtureLandmark = readonly [number, number, number, number];

/** One recorded frame. `t` is milliseconds, `w` and `h` are the Image_Size in pixels. */
export interface FixtureFrame {
  t: number;
  w: number;
  h: number;
  image: readonly FixtureLandmark[];
  world?: readonly FixtureLandmark[];
}

/** Rep counts per side. For side-dodge the side is the direction. */
export interface FixturePerSide {
  left: number;
  right: number;
}

export type FixtureExpected =
  | { kind: 'reps'; count: number; perSide?: FixturePerSide }
  | {
      kind: 'hold';
      result: 'complete' | 'broken';
      completeCount: number;
      brokenCount: number;
    }
  | { kind: 'guidance'; events: readonly { kind: GuidanceKind }[] };

/** Options the replayer passes to `startHold`. */
export interface FixtureReplay {
  supportAid?: boolean;
  side?: Side;
  targetMs?: number;
}

/** A recorded landmark sequence. It has no name, identity or image data. */
export interface Fixture {
  formatVersion: number;
  moveId: MoveId;
  playMode: PlayMode;
  expected: FixtureExpected;
  replay?: FixtureReplay;
  notes?: string;
  /** Index of the first move frame. Frames before it are the Neutral_Segment. */
  neutralSegmentEnd: number;
  frames: readonly FixtureFrame[];
}

export interface FixtureParseError {
  /** Path of the invalid field, for example `frames[3].image` or `$` for bad JSON. */
  field: string;
  message: string;
}

export type FixtureParseResult =
  | { ok: true; fixture: Fixture }
  | { ok: false; error: FixtureParseError };

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

function round(value: number, decimals: number): number {
  // Adding 0 turns -0 into 0. Rounding twice gives the same number.
  return Number(value.toFixed(decimals)) + 0;
}

function roundLandmark(lm: FixtureLandmark): number[] {
  return lm.map((v) => round(v, COORDINATE_DECIMALS));
}

function serializeFrame(frame: FixtureFrame): string {
  const out: Record<string, unknown> = {
    t: round(frame.t, TIMESTAMP_DECIMALS),
    w: frame.w,
    h: frame.h,
    image: frame.image.map(roundLandmark),
  };
  if (frame.world !== undefined) {
    out.world = frame.world.map(roundLandmark);
  }
  return JSON.stringify(out);
}

function orderedExpected(expected: FixtureExpected): unknown {
  switch (expected.kind) {
    case 'reps': {
      const out: Record<string, unknown> = { kind: expected.kind, count: expected.count };
      if (expected.perSide !== undefined) {
        out.perSide = { left: expected.perSide.left, right: expected.perSide.right };
      }
      return out;
    }
    case 'hold':
      return {
        kind: expected.kind,
        result: expected.result,
        completeCount: expected.completeCount,
        brokenCount: expected.brokenCount,
      };
    case 'guidance':
      return {
        kind: expected.kind,
        events: expected.events.map((e) => ({ kind: e.kind })),
      };
  }
}

function orderedReplay(replay: FixtureReplay): unknown {
  const out: Record<string, unknown> = {};
  if (replay.supportAid !== undefined) out.supportAid = replay.supportAid;
  if (replay.side !== undefined) out.side = replay.side;
  if (replay.targetMs !== undefined) out.targetMs = replay.targetMs;
  return out;
}

/**
 * Writes a fixture in the compact layout: one line per frame, keys in a fixed
 * order, coordinates rounded to 5 decimals, timestamps to 3, `\n` line endings.
 * The same fixture always gives the same text.
 */
export function serializeFixture(fixture: Fixture): string {
  const lines: string[] = ['{'];
  const top: [string, unknown][] = [
    ['formatVersion', fixture.formatVersion],
    ['moveId', fixture.moveId],
    ['playMode', fixture.playMode],
    ['expected', orderedExpected(fixture.expected)],
  ];
  if (fixture.replay !== undefined) top.push(['replay', orderedReplay(fixture.replay)]);
  if (fixture.notes !== undefined && fixture.notes !== '') top.push(['notes', fixture.notes]);
  top.push(['neutralSegmentEnd', fixture.neutralSegmentEnd]);

  for (const [key, value] of top) {
    lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(value)},`);
  }

  if (fixture.frames.length === 0) {
    lines.push('  "frames": []');
  } else {
    lines.push('  "frames": [');
    const last = fixture.frames.length - 1;
    fixture.frames.forEach((frame, i) => {
      lines.push(`    ${serializeFrame(frame)}${i < last ? ',' : ''}`);
    });
    lines.push('  ]');
  }
  lines.push('}');
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

class FixtureError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

function fail(field: string, message: string): never {
  throw new FixtureError(field, message);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function requireRecord(v: unknown, field: string): Record<string, unknown> {
  if (!isRecord(v)) return fail(field, `${field} must be an object`);
  return v;
}

function requireFinite(v: unknown, field: string): number {
  if (!isFiniteNumber(v)) return fail(field, `${field} must be a finite number`);
  return v;
}

function requireCount(v: unknown, field: string): number {
  if (!isFiniteNumber(v) || !Number.isInteger(v) || v < 0) {
    return fail(field, `${field} must be a whole number of 0 or more`);
  }
  return v;
}

function requireOneOf<T extends string>(v: unknown, allowed: readonly T[], field: string): T {
  const match = allowed.find((a) => a === v);
  if (match === undefined) return fail(field, `${field} must be one of: ${allowed.join(', ')}`);
  return match;
}

function parseLandmarks(v: unknown, field: string): FixtureLandmark[] {
  if (!Array.isArray(v)) return fail(field, `${field} must be an array of ${LANDMARK_COUNT} landmarks`);
  if (v.length !== LANDMARK_COUNT) {
    return fail(field, `${field} must have ${LANDMARK_COUNT} landmarks, found ${v.length}`);
  }
  return v.map((entry: unknown, i): FixtureLandmark => {
    const path = `${field}[${i}]`;
    if (!Array.isArray(entry) || entry.length !== LANDMARK_TUPLE_LENGTH) {
      return fail(path, `${path} must be [x, y, z, visibility]`);
    }
    const nums = entry as unknown[];
    return [
      requireFinite(nums[0], `${path}[0]`),
      requireFinite(nums[1], `${path}[1]`),
      requireFinite(nums[2], `${path}[2]`),
      requireFinite(nums[3], `${path}[3]`),
    ];
  });
}

function parseFrame(v: unknown, index: number): FixtureFrame {
  const path = `frames[${index}]`;
  const rec = requireRecord(v, path);
  const t = requireFinite(rec.t, `${path}.t`);
  const w = requireFinite(rec.w, `${path}.w`);
  const h = requireFinite(rec.h, `${path}.h`);
  if (w <= 0 || h <= 0) {
    return fail(w <= 0 ? `${path}.w` : `${path}.h`, `${path} has an invalid image size ${w}x${h}`);
  }
  const image = parseLandmarks(rec.image, `${path}.image`);
  if (rec.world === undefined) return { t, w, h, image };
  return { t, w, h, image, world: parseLandmarks(rec.world, `${path}.world`) };
}

function parseExpected(v: unknown): FixtureExpected {
  const rec = requireRecord(v, 'expected');
  const kind = requireOneOf(rec.kind, ['reps', 'hold', 'guidance'] as const, 'expected.kind');
  if (kind === 'reps') {
    const count = requireCount(rec.count, 'expected.count');
    if (rec.perSide === undefined) return { kind, count };
    const sides = requireRecord(rec.perSide, 'expected.perSide');
    const left = requireCount(sides.left, 'expected.perSide.left');
    const right = requireCount(sides.right, 'expected.perSide.right');
    if (left + right !== count) {
      return fail(
        'expected.perSide',
        `expected.perSide counts add up to ${left + right}, but expected.count is ${count}`,
      );
    }
    return { kind, count, perSide: { left, right } };
  }
  if (kind === 'hold') {
    return {
      kind,
      result: requireOneOf(rec.result, ['complete', 'broken'] as const, 'expected.result'),
      completeCount: requireCount(rec.completeCount, 'expected.completeCount'),
      brokenCount: requireCount(rec.brokenCount, 'expected.brokenCount'),
    };
  }
  if (!Array.isArray(rec.events)) return fail('expected.events', 'expected.events must be an array');
  const events = (rec.events as unknown[]).map((e, i) => {
    const path = `expected.events[${i}]`;
    const kindField = requireRecord(e, path).kind;
    return { kind: requireOneOf(kindField, GUIDANCE_KINDS, `${path}.kind`) };
  });
  return { kind, events };
}

function parseReplay(v: unknown): FixtureReplay {
  const rec = requireRecord(v, 'replay');
  const out: FixtureReplay = {};
  if (rec.supportAid !== undefined) {
    if (typeof rec.supportAid !== 'boolean') {
      return fail('replay.supportAid', 'replay.supportAid must be true or false');
    }
    out.supportAid = rec.supportAid;
  }
  if (rec.side !== undefined) {
    out.side = requireOneOf(rec.side, ['left', 'right'] as const, 'replay.side');
  }
  if (rec.targetMs !== undefined) {
    const target = requireFinite(rec.targetMs, 'replay.targetMs');
    if (!Number.isInteger(target) || target < MIN_TARGET_MS) {
      return fail(
        'replay.targetMs',
        `replay.targetMs must be a whole number of at least ${MIN_TARGET_MS}`,
      );
    }
    out.targetMs = target;
  }
  return out;
}

function parseFixtureValue(raw: unknown): Fixture {
  const rec = requireRecord(raw, '$');

  const formatVersion = requireFinite(rec.formatVersion, 'formatVersion');
  if (formatVersion !== FIXTURE_FORMAT_VERSION) {
    return fail('formatVersion', `formatVersion must be ${FIXTURE_FORMAT_VERSION}`);
  }
  const moveId = requireOneOf(rec.moveId, MOVE_IDS, 'moveId');
  const playMode = requireOneOf(rec.playMode, PLAY_MODES, 'playMode');
  const expected = parseExpected(rec.expected);
  const replay = rec.replay === undefined ? undefined : parseReplay(rec.replay);

  let notes: string | undefined;
  if (rec.notes !== undefined) {
    if (typeof rec.notes !== 'string') return fail('notes', 'notes must be text');
    if (rec.notes.length > MAX_NOTES_LENGTH) {
      return fail('notes', `notes must be at most ${MAX_NOTES_LENGTH} characters`);
    }
    if (rec.notes !== '') notes = rec.notes;
  }

  if (!Array.isArray(rec.frames) || rec.frames.length === 0) {
    return fail('frames', 'frames must be a non-empty array');
  }
  const frames = (rec.frames as unknown[]).map(parseFrame);

  const end = rec.neutralSegmentEnd;
  if (!isFiniteNumber(end) || !Number.isInteger(end)) {
    return fail('neutralSegmentEnd', 'neutralSegmentEnd must be a whole number');
  }
  if (end < 1 || end > frames.length) {
    return fail(
      'neutralSegmentEnd',
      `neutralSegmentEnd must be from 1 to ${frames.length}, found ${end}`,
    );
  }

  const fixture: Fixture = { formatVersion, moveId, playMode, expected, neutralSegmentEnd: end, frames };
  if (replay !== undefined) fixture.replay = replay;
  if (notes !== undefined) fixture.notes = notes;
  return fixture;
}

/** Reads fixture JSON text. Never throws. */
export function parseFixture(text: string): FixtureParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return {
      ok: false,
      error: { field: '$', message: e instanceof Error ? e.message : 'Invalid JSON' },
    };
  }
  try {
    return { ok: true, fixture: parseFixtureValue(raw) };
  } catch (e) {
    if (e instanceof FixtureError) {
      return { ok: false, error: { field: e.field, message: e.message } };
    }
    return { ok: false, error: { field: '$', message: 'Unexpected fixture error' } };
  }
}
