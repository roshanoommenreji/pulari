/**
 * Fixture_Replayer (Requirement 22). Feeds a recorded Fixture into a fresh
 * MoveDetector: calibrate on the Neutral_Segment, then replay the move frames.
 * Pure Node code. It needs no webcam, browser or network.
 */
import { MoveDetector } from '../../src/detector/detector';
import type { Fixture, FixtureFrame } from '../../src/detector/fixture';
import type { DetectorEvent, HoldMoveId, HoldStartOptions, PoseFrame, RepMoveId } from '../../src/detector/types';

/** Failure while replaying a fixture. The message always names the file. */
export class ReplayError extends Error {
  constructor(
    readonly fileName: string,
    message: string,
  ) {
    super(`${fileName}: ${message}`);
    this.name = 'ReplayError';
  }
}

export interface ReplayResult {
  /** Events from the Neutral_Segment frames fed during calibration. */
  calibrationEvents: DetectorEvent[];
  /** Events from the move frames. */
  moveEvents: DetectorEvent[];
  /** `calibrationEvents` followed by `moveEvents`. */
  events: DetectorEvent[];
}

const HOLD_MOVES: readonly string[] = [
  'pranamasana',
  'hasta-uttanasana',
  'standing-forward-bend',
  'virabhadrasana-ii',
  'vrikshasana',
];

export function isHoldMove(moveId: string): moveId is HoldMoveId {
  return HOLD_MOVES.includes(moveId);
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

/**
 * Replays `fixture`. `fileName` is used only in error messages.
 * Throws `ReplayError` when calibration fails or never produces a profile.
 */
export function replayFixture(fixture: Fixture, fileName: string): ReplayResult {
  const detector = new MoveDetector();
  detector.setPlayMode(fixture.playMode);
  detector.startCalibration();

  const calibrationEvents: DetectorEvent[] = [];
  const neutral = fixture.frames.slice(0, fixture.neutralSegmentEnd);
  for (const frame of neutral) {
    const events = detector.processFrame(toPoseFrame(frame));
    calibrationEvents.push(...events);
    if (events.some((e) => e.type === 'calibration-failed')) {
      throw new ReplayError(fileName, 'calibration failed on the neutral segment (calibration-failed event)');
    }
    if (detector.getCalibrationProfile() !== undefined) break;
  }
  if (detector.getCalibrationProfile() === undefined) {
    throw new ReplayError(
      fileName,
      `no calibration profile after ${neutral.length} neutral-segment frames`,
    );
  }

  if (isHoldMove(fixture.moveId)) {
    const opts: HoldStartOptions = { moveId: fixture.moveId, ...fixture.replay };
    detector.startHold(opts);
  } else {
    detector.setActiveMove(fixture.moveId as RepMoveId);
  }

  const moveEvents: DetectorEvent[] = [];
  for (const frame of fixture.frames.slice(fixture.neutralSegmentEnd)) {
    moveEvents.push(...detector.processFrame(toPoseFrame(frame)));
  }
  return { calibrationEvents, moveEvents, events: [...calibrationEvents, ...moveEvents] };
}
