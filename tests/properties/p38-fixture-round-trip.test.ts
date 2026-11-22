// Feature: move-detector, Property 38: Fixture round trip and idempotence
// **Validates: Requirements 21.1, 21.2, 21.5, 21.6, 21.7, 23.8**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  COORDINATE_DECIMALS,
  TIMESTAMP_DECIMALS,
  parseFixture,
  serializeFixture,
  type Fixture,
  type FixtureFrame,
  type FixtureLandmark,
} from '../../src/detector/fixture';
import { fixture } from '../generators/fixture';

/** The documented rounding rule. `+ 0` turns -0 into 0. */
function round(value: number, decimals: number): number {
  return Number(value.toFixed(decimals)) + 0;
}

function roundLandmark(lm: FixtureLandmark): FixtureLandmark {
  return [
    round(lm[0], COORDINATE_DECIMALS),
    round(lm[1], COORDINATE_DECIMALS),
    round(lm[2], COORDINATE_DECIMALS),
    round(lm[3], COORDINATE_DECIMALS),
  ];
}

function roundFrame(frame: FixtureFrame): FixtureFrame {
  const out: FixtureFrame = {
    t: round(frame.t, TIMESTAMP_DECIMALS),
    w: frame.w,
    h: frame.h,
    image: frame.image.map(roundLandmark),
  };
  if (frame.world !== undefined) out.world = frame.world.map(roundLandmark);
  return out;
}

function roundedFixture(f: Fixture): Fixture {
  return { ...f, frames: f.frames.map(roundFrame) };
}

function parseOk(text: string): Fixture {
  const result = parseFixture(text);
  if (!result.ok) throw new Error(`parseFixture failed at ${result.error.field}: ${result.error.message}`);
  return result.fixture;
}

const TOP_LEVEL_ORDER = [
  'formatVersion',
  'moveId',
  'playMode',
  'expected',
  'replay',
  'notes',
  'neutralSegmentEnd',
  'frames',
];

describe('Property 38: Fixture round trip and idempotence', () => {
  it('parse(serialize(f)) equals f rounded to 5 and 3 decimals', () => {
    fc.assert(
      fc.property(fixture(), (f) => {
        expect(parseOk(serializeFixture(f))).toEqual(roundedFixture(f));
      }),
    );
  });

  it('serialize is deterministic and serialize(parse(serialize(f))) equals serialize(f)', () => {
    fc.assert(
      fc.property(fixture(), (f) => {
        const text = serializeFixture(f);
        expect(serializeFixture(f)).toBe(text);
        expect(serializeFixture(parseOk(text))).toBe(text);
      }),
    );
  });

  it('writes one whitespace-free line per frame and top-level keys in the fixed order', () => {
    fc.assert(
      fc.property(fixture(), (f) => {
        const text = serializeFixture(f);
        expect(text.endsWith('\n')).toBe(true);
        expect(text).not.toContain('\r');
        const lines = text.slice(0, -1).split('\n');

        const start = lines.indexOf('  "frames": [');
        expect(start).toBeGreaterThan(0);
        expect(lines[lines.length - 2]).toBe('  ]');
        expect(lines[lines.length - 1]).toBe('}');

        const frameLines = lines.slice(start + 1, lines.length - 2);
        expect(frameLines).toHaveLength(f.frames.length);
        for (const line of frameLines) {
          expect(line.startsWith('    {')).toBe(true);
          expect(line.slice(4)).not.toMatch(/\s/);
        }

        const keys = lines
          .slice(1, start + 1)
          .map((line) => /^ {2}"([^"]+)":/.exec(line)?.[1])
          .filter((k): k is string => k !== undefined);
        const expectedKeys = TOP_LEVEL_ORDER.filter((k) => {
          if (k === 'replay') return f.replay !== undefined;
          if (k === 'notes') return f.notes !== undefined;
          return true;
        });
        expect(keys).toEqual(expectedKeys);
      }),
    );
  });

  it('parses the same fixture written with any other JSON whitespace layout', () => {
    const layouts = fc.constantFrom<string | number | undefined>(undefined, 1, 2, 4, '\t', ' \t ');
    fc.assert(
      fc.property(fixture(), layouts, (f, indent) => {
        const text = serializeFixture(f);
        const reflowed = JSON.stringify(JSON.parse(text), null, indent);
        expect(parseOk(reflowed)).toEqual(parseOk(text));
      }),
    );
  });
});
