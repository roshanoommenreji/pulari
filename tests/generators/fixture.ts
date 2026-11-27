import fc from 'fast-check';
import {
  FIXTURE_FORMAT_VERSION,
  serializeFixture,
  type Fixture,
  type FixtureExpected,
  type FixtureFrame,
  type FixtureLandmark,
  type FixtureReplay,
} from '../../src/detector/fixture';
import { LANDMARK_COUNT } from '../../src/detector/landmarks';
import type { GuidanceKind, MoveId, PlayMode } from '../../src/detector/types';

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

/** Largest frame count the generators produce. Each frame holds 33 or 66 landmarks. */
const MAX_FRAMES = 4;

/**
 * Any finite coordinate, including -0, subnormals and values that round to 0
 * at 5 decimals. The range keeps `toFixed` away from exponent notation.
 */
const coordinate = fc.double({ min: -1e6, max: 1e6, noNaN: true });

const landmark: fc.Arbitrary<FixtureLandmark> = fc.tuple(coordinate, coordinate, coordinate, coordinate);

const landmarks: fc.Arbitrary<FixtureLandmark[]> = fc.array(landmark, {
  minLength: LANDMARK_COUNT,
  maxLength: LANDMARK_COUNT,
});

const frame: fc.Arbitrary<FixtureFrame> = fc
  .record({
    t: fc.double({ min: -1e9, max: 1e9, noNaN: true }),
    w: fc.integer({ min: 1, max: 8192 }),
    h: fc.integer({ min: 1, max: 8192 }),
    image: landmarks,
    world: fc.option(landmarks, { nil: undefined }),
  })
  .map(({ t, w, h, image, world }): FixtureFrame => {
    // Leave the key out instead of setting it to undefined.
    return world === undefined ? { t, w, h, image } : { t, w, h, image, world };
  });

const count = fc.integer({ min: 0, max: 1000 });

const expected: fc.Arbitrary<FixtureExpected> = fc.oneof(
  count.map((c): FixtureExpected => ({ kind: 'reps', count: c })),
  fc
    .tuple(fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 }))
    .map(([left, right]): FixtureExpected => ({ kind: 'reps', count: left + right, perSide: { left, right } })),
  fc
    .record({
      result: fc.constantFrom('complete' as const, 'broken' as const),
      completeCount: count,
      brokenCount: count,
    })
    .map((r): FixtureExpected => ({ kind: 'hold', ...r })),
  fc
    .array(fc.constantFrom(...GUIDANCE_KINDS), { maxLength: 6 })
    .map((kinds): FixtureExpected => ({ kind: 'guidance', events: kinds.map((kind) => ({ kind })) })),
);

const replay: fc.Arbitrary<FixtureReplay> = fc.record(
  {
    supportAid: fc.boolean(),
    side: fc.constantFrom('left' as const, 'right' as const),
    targetMs: fc.integer({ min: 1000, max: 10_000_000 }),
  },
  { requiredKeys: [] },
);

/**
 * Valid fixtures: 1 to 4 frames, 33 landmarks each, finite coordinates and
 * timestamps (not rounded), `neutralSegmentEnd` from 1 to the frame count.
 * Rounding to 5 and 3 decimals is left to `serializeFixture`.
 */
export function fixture(): fc.Arbitrary<Fixture> {
  return fc
    .record(
      {
        moveId: fc.constantFrom(...MOVE_IDS),
        playMode: fc.constantFrom(...PLAY_MODES),
        expected,
        replay,
        // Non-empty: the serializer omits empty notes, so an empty string would not round trip.
        notes: fc.oneof(fc.string({ minLength: 1, maxLength: 40 }), fc.string({ minLength: 500, maxLength: 500 })),
        frames: fc.array(frame, { minLength: 1, maxLength: MAX_FRAMES }),
        neutralPick: fc.nat(),
      },
      { requiredKeys: ['moveId', 'playMode', 'expected', 'frames', 'neutralPick'] },
    )
    .map((r): Fixture => {
      const out: Fixture = {
        formatVersion: FIXTURE_FORMAT_VERSION,
        moveId: r.moveId,
        playMode: r.playMode,
        expected: r.expected,
        neutralSegmentEnd: 1 + (r.neutralPick % r.frames.length),
        frames: r.frames,
      };
      if (r.replay !== undefined) out.replay = r.replay;
      if (r.notes !== undefined) out.notes = r.notes;
      return out;
    });
}

/** Something `parseFixture` must reject, and the field its error must name. */
export interface CorruptedFixture {
  /** JSON text (or non-JSON text) to pass to `parseFixture`. */
  text: string;
  /** Expected `error.field`. `$` for text that is not JSON. */
  field: string;
  /** Short label of the corruption, for failure messages. */
  corruption: string;
}

type Json = Record<string, unknown>;

const REQUIRED_KEYS = [
  'formatVersion',
  'moveId',
  'playMode',
  'expected',
  'frames',
  'neutralSegmentEnd',
] as const;

function toJson(f: Fixture): Json {
  return JSON.parse(serializeFixture(f)) as Json;
}

function framesOf(obj: Json): Json[] {
  return obj.frames as Json[];
}

/** Text that is not valid JSON. */
const notJson: fc.Arbitrary<CorruptedFixture> = fc.oneof(
  // A cut-off object never parses.
  fc
    .tuple(fixture(), fc.nat())
    .map(([f, cut]): CorruptedFixture => {
      const text = serializeFixture(f).trimEnd();
      return { text: text.slice(0, cut % text.length), field: '$', corruption: 'truncated JSON' };
    }),
  fc
    .string({ maxLength: 40 })
    .filter((s) => {
      try {
        JSON.parse(s);
        return false;
      } catch {
        return true;
      }
    })
    .map((text): CorruptedFixture => ({ text, field: '$', corruption: 'not JSON' })),
);

/**
 * Text that `parseFixture` must reject, with the field it must name:
 * not JSON, a removed required field, a frame whose landmark count is not 33,
 * an Image_Size of 0 or less, or a bad `neutralSegmentEnd`.
 */
export function corruptedFixture(): fc.Arbitrary<CorruptedFixture> {
  const missingField = fc
    .tuple(fixture(), fc.constantFrom(...REQUIRED_KEYS))
    .map(([f, key]): CorruptedFixture => {
      const obj = toJson(f);
      delete obj[key];
      return { text: JSON.stringify(obj), field: key, corruption: `missing ${key}` };
    });

  const wrongLandmarkCount = fc
    .tuple(
      fixture(),
      fc.nat(),
      fc.integer({ min: 0, max: 40 }).filter((n) => n !== LANDMARK_COUNT),
    )
    .map(([f, pick, n]): CorruptedFixture => {
      const obj = toJson(f);
      const i = pick % f.frames.length;
      const frameObj = framesOf(obj)[i] as Json;
      const image = frameObj.image as unknown[];
      frameObj.image = Array.from({ length: n }, (_, k) => image[k % image.length]);
      return {
        text: JSON.stringify(obj),
        field: `frames[${i}].image`,
        corruption: `${n} landmarks`,
      };
    });

  const badImageSize = fc
    .tuple(fixture(), fc.nat(), fc.constantFrom('w' as const, 'h' as const), fc.integer({ min: -5000, max: 0 }))
    .map(([f, pick, key, value]): CorruptedFixture => {
      const obj = toJson(f);
      const i = pick % f.frames.length;
      (framesOf(obj)[i] as Json)[key] = value;
      return {
        text: JSON.stringify(obj),
        field: `frames[${i}].${key}`,
        corruption: `${key} is ${value}`,
      };
    });

  const badNeutralEnd = fc
    .tuple(
      fixture(),
      fc.oneof(
        fc.integer({ min: -1000, max: 0 }),
        fc.integer({ min: 1, max: 1000 }).map((k) => ({ beyond: k })),
        fc.integer({ min: 0, max: 1000 }).map((k) => k + 0.5),
      ),
    )
    .map(([f, pick]): CorruptedFixture => {
      const obj = toJson(f);
      const value = typeof pick === 'number' ? pick : f.frames.length + pick.beyond;
      obj.neutralSegmentEnd = value;
      return {
        text: JSON.stringify(obj),
        field: 'neutralSegmentEnd',
        corruption: `neutralSegmentEnd is ${value}`,
      };
    });

  // Bad `replay` values. The generated fixture's replay block is replaced.
  const badReplay = fc
    .tuple(
      fixture(),
      fc.oneof(
        fc
          .string({ maxLength: 8 })
          .filter((s) => s !== 'left' && s !== 'right')
          .map((v) => ({ field: 'replay.side', value: v as unknown, key: 'side' })),
        fc
          .oneof(fc.constant(null), fc.integer(), fc.constantFrom('true', 'false'))
          .map((v) => ({ field: 'replay.supportAid', value: v as unknown, key: 'supportAid' })),
        fc
          .oneof(
            fc.integer({ min: -5000, max: 999 }),
            fc.integer({ min: 1000, max: 100000 }).map((n) => n + 0.5),
            fc.constantFrom('10000', null),
          )
          .map((v) => ({ field: 'replay.targetMs', value: v as unknown, key: 'targetMs' })),
      ),
    )
    .map(([f, bad]): CorruptedFixture => {
      const obj = toJson(f);
      obj.replay = { [bad.key]: bad.value };
      return {
        text: JSON.stringify(obj),
        field: bad.field,
        corruption: `${bad.field} is ${JSON.stringify(bad.value)}`,
      };
    });

  // Bad `expected.perSide` on a reps fixture.
  const badPerSide = fc
    .tuple(
      fc.integer({ min: 0, max: 50 }),
      fc.oneof(
        fc.integer({ min: -50, max: -1 }).map((v) => ({ left: v, field: 'expected.perSide.left' })),
        fc.integer({ min: 0, max: 50 }).map((v) => ({ left: v + 0.5, field: 'expected.perSide.left' })),
        fc.integer({ min: 1, max: 50 }).map((v) => ({ left: v, field: 'expected.perSide', sumOff: true })),
      ),
      fixture(),
    )
    .map(([right, bad, f]): CorruptedFixture => {
      const obj = toJson(f);
      const count = 'sumOff' in bad ? right + bad.left + 1 : right + 1;
      obj.expected = { kind: 'reps', count, perSide: { left: bad.left, right } };
      return {
        text: JSON.stringify(obj),
        field: bad.field,
        corruption: `perSide left ${bad.left}, right ${right}, count ${count}`,
      };
    });

  const badNotes = fc
    .tuple(fixture(), fc.integer({ min: 501, max: 800 }), fc.boolean())
    .map(([f, length, asNumber]): CorruptedFixture => {
      const obj = toJson(f);
      obj.notes = asNumber ? length : 'n'.repeat(length);
      return { text: JSON.stringify(obj), field: 'notes', corruption: `notes is ${asNumber ? 'a number' : `${length} characters`}` };
    });

  return fc.oneof(
    notJson,
    missingField,
    wrongLandmarkCount,
    badImageSize,
    badNeutralEnd,
    badReplay,
    badPerSide,
    badNotes,
  );
}
