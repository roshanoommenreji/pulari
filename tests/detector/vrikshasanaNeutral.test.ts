/**
 * Standing never satisfies vrikshasana (Requirements 14.11, 14.12).
 *
 * Neutral frames of the four committed gaja-vadivu and pranamasana fixtures, and
 * the first 3 s of the committed Vrikshasana clip, are plain standing. The
 * vrikshasana evaluator must reject every one of them for each tolerance set
 * (normal and supported, entry and keep) and for side unlocked, left and right.
 * The check runs on raw measurements and on measurements smoothed the way
 * MoveDetector smooths them.
 *
 * **Validates: Requirements 14.11, 14.12**
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { applyCalibration } from '../../src/detector/calibration';
import { ConfigError, DEFAULT_THRESHOLDS, KICKSTAND_LIFT_FLOOR_SWU, resolveConfig } from '../../src/detector/config';
import type { ThresholdConfig } from '../../src/detector/config';
import { MoveDetector } from '../../src/detector/detector';
import { parseFixture } from '../../src/detector/fixture';
import type { Fixture, FixtureFrame } from '../../src/detector/fixture';
import { validateFrame } from '../../src/detector/frame';
import { measureFrame } from '../../src/detector/measure';
import type { FootPlacement, Measurements } from '../../src/detector/measure';
import { evaluateVrikshasana } from '../../src/detector/moves/vrikshasana';
import type { ToleranceSet } from '../../src/detector/moves/holdMoves';
import { SignalSmoother } from '../../src/detector/smoother';
import type { CalibrationProfile, PoseFrame, Side } from '../../src/detector/types';

const VRIKSHASANA_CLIP = 'vrikshasana-standing-complete-right-pexels-6967487.json';
const NEUTRAL_FIXTURES = [
  'gaja-vadivu-standing-5reps-mixed-depth.json',
  'gaja-vadivu-standing-5reps.json',
  'pranamasana-standing-broken.json',
  'pranamasana-standing-complete.json',
] as const;
const CLIP_WINDOW_MS = 3000;

const TOLERANCES: readonly ToleranceSet[] = ['entry', 'keep'];
const SUPPORT: readonly boolean[] = [false, true];
const SIDES: readonly (Side | undefined)[] = [undefined, 'left', 'right'];

interface Case {
  readonly name: string;
  readonly fixture: Fixture;
  /** Number of leading frames to evaluate. */
  readonly count: number;
}

function load(name: string): Fixture {
  const path = fileURLToPath(new URL(`../../fixtures/poses/${name}`, import.meta.url));
  if (!existsSync(path)) throw new Error(`Committed fixture is missing: fixtures/poses/${name}`);
  const parsed = parseFixture(readFileSync(path, 'utf8'));
  if (!parsed.ok) throw new Error(`${name}: ${parsed.error.field}: ${parsed.error.message}`);
  return parsed.fixture;
}

function toPoseFrame(frame: FixtureFrame): PoseFrame {
  const toLandmarks = (list: NonNullable<FixtureFrame['world']>) =>
    list.map(([x, y, z, visibility]) => ({ x, y, z, visibility }));
  const out: PoseFrame = {
    timestampMs: frame.t,
    imageSize: { width: frame.w, height: frame.h },
    image: toLandmarks(frame.image),
  };
  if (frame.world !== undefined) out.world = toLandmarks(frame.world);
  return out;
}

/** Calibrates a MoveDetector on the neutral segment, as the replayer does. */
function calibrate(fixture: Fixture, name: string): { profile: CalibrationProfile; config: ThresholdConfig } {
  const detector = new MoveDetector();
  detector.setPlayMode(fixture.playMode);
  detector.startCalibration();
  for (const frame of fixture.frames.slice(0, fixture.neutralSegmentEnd)) {
    detector.processFrame(toPoseFrame(frame));
    if (detector.getCalibrationProfile() !== undefined) break;
  }
  const profile = detector.getCalibrationProfile();
  if (profile === undefined) throw new Error(`${name}: no calibration profile from the neutral segment`);
  return { profile, config: applyCalibration(profile, DEFAULT_THRESHOLDS) };
}

/** Smooths the signals the vrikshasana evaluator reads, with the detector's ids and grace. */
function smoothMeasurements(
  smoother: SignalSmoother,
  m: Measurements,
  now: number,
  graceMs: number,
): Measurements {
  const s = (id: string, value: number | undefined): number | undefined => smoother.update(id, value, now, graceMs);
  const foot = (id: string, f: FootPlacement): FootPlacement => ({
    calfDistance: s(`${id}.calfDistance`, f.calfDistance),
    thighDistance: s(`${id}.thighDistance`, f.thighDistance),
    ankleKneeHeight: s(`${id}.ankleKneeHeight`, f.ankleKneeHeight),
    heelToAnkle: s(`${id}.heelToAnkle`, f.heelToAnkle),
    toeHeight: s(`${id}.toeHeight`, f.toeHeight),
    heelLift: s(`${id}.heelLift`, f.heelLift),
  });
  return {
    ...m,
    kneeLeft: s('kneeLeft', m.kneeLeft),
    kneeRight: s('kneeRight', m.kneeRight),
    footPlacement: {
      left: foot('footPlacement.left', m.footPlacement.left),
      right: foot('footPlacement.right', m.footPlacement.right),
    },
  };
}

/** Returns a message for each frame, tolerance set and side where the pose is valid. */
function findValidFrames(testCase: Case, smoothed: boolean): string[] {
  const { name, fixture, count } = testCase;
  const { profile, config } = calibrate(fixture, name);
  const failures: string[] = [];
  const frames = fixture.frames.slice(0, count);
  expect(frames.length, `${name}: no frames to check`).toBeGreaterThan(0);

  for (const supported of SUPPORT) {
    const smoother = new SignalSmoother(config.smoothing);
    const graceMs = supported ? config.hold.supportedGraceMs : config.hold.graceMs;
    let previous: number | undefined;
    frames.forEach((frame, index) => {
      const checked = validateFrame(toPoseFrame(frame), previous);
      if (!checked.ok) return;
      previous = checked.frame.timestampMs;
      let m = measureFrame(checked.frame, config, profile);
      if (smoothed) m = smoothMeasurements(smoother, m, checked.frame.timestampMs, graceMs);
      for (const tolerance of TOLERANCES) {
        for (const side of SIDES) {
          const result = evaluateVrikshasana(m, config, tolerance, supported, side);
          if (result.valid) {
            failures.push(
              `${name} frame ${index}: vrikshasana valid (${smoothed ? 'smoothed' : 'raw'}), ` +
                `tolerance set ${supported ? 'supported' : 'normal'}/${tolerance}, ` +
                `side ${side ?? 'unlocked'}, standing side ${result.side ?? 'none'}`,
            );
          }
        }
      }
    });
  }
  return failures;
}

function buildCases(): Case[] {
  const cases: Case[] = NEUTRAL_FIXTURES.map((name) => {
    const fixture = load(name);
    return { name, fixture, count: fixture.neutralSegmentEnd };
  });
  const clip = load(VRIKSHASANA_CLIP);
  const t0 = clip.frames[0]!.t;
  const count = clip.frames.filter((f) => f.t - t0 < CLIP_WINDOW_MS).length;
  cases.push({ name: VRIKSHASANA_CLIP, fixture: clip, count });
  return cases;
}

describe('vrikshasana on neutral standing frames (14.11, 14.12, Property 42)', () => {
  const cases = buildCases();

  it('loads all five committed fixtures', () => {
    expect(cases.map((c) => c.name)).toEqual([...NEUTRAL_FIXTURES, VRIKSHASANA_CLIP]);
  });

  describe.each(cases)('$name', (testCase) => {
    it('is never valid on raw measurements', () => {
      expect(findValidFrames(testCase, false).join('\n')).toBe('');
    });

    it('is never valid on smoothed measurements', () => {
      expect(findValidFrames(testCase, true).join('\n')).toBe('');
    });
  });
});

describe('kickstand keep lift floor (14.11, 14.12)', () => {
  it('rejects a kickstand keep lift below 0.10', () => {
    expect(KICKSTAND_LIFT_FLOOR_SWU).toBe(0.1);
    const below = KICKSTAND_LIFT_FLOOR_SWU - 0.01;
    expect(() => resolveConfig({ vrikshasana: { kickstand: { liftSwu: { keep: below } } } })).toThrow(ConfigError);
    try {
      resolveConfig({ vrikshasana: { supported: { kickstand: { liftSwu: { keep: below } } } } });
      expect.unreachable('resolveConfig accepted a supported keep lift below the floor');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).key).toBe('vrikshasana.supported.kickstand.liftSwu.keep');
    }
  });

  it('accepts a kickstand keep lift of exactly 0.10', () => {
    const config = resolveConfig({ vrikshasana: { supported: { kickstand: { liftSwu: { keep: 0.1 } } } } });
    expect(config.vrikshasana.supported.kickstand.liftSwu.keep).toBe(0.1);
  });
});
