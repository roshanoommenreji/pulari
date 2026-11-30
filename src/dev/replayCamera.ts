// __PULARI_DEV_MARKER__
// Dev-only. Must never be statically imported from src/game or src/ui, and must not
// appear in the production build. Loaded only through the import.meta.env.DEV gate in
// src/game/sessionController.ts (loadDevReplayCamera).
import { MoveDetector } from '../detector';
import { DetectorBridge } from '../game/detectorBridge';
import type { MsClock } from '../game/clock';
import type { CameraBridge, CameraFactory } from '../game/sessionController';
import { FixtureReplayPoseSource } from './fixtureReplayPoseSource';
import type { After } from './fixtureReplayPoseSource';
import { fixtureNamesFromQuery, loadFixtures, speedFromQuery } from './fixtureSelection';
import type { FixtureAssignment } from './fixtureSelection';

/** Where the dev server serves the committed fixtures, relative to the page. */
const FIXTURE_DIRECTORY = 'fixtures/poses/';

/**
 * Passes every call to `bridge`, and tells `source` which fixture to replay: the
 * Move's own fixture from its first frame when its recalibration starts (D47),
 * the first fixture again when the first calibration starts. The bridge is called
 * first, so the detector is already calibrating when the first frame arrives.
 */
export function followCalibration(
  bridge: CameraBridge,
  source: Pick<FixtureReplayPoseSource, 'selectMove' | 'restartDefault'>,
): CameraBridge {
  return {
    startFraming: () => bridge.startFraming(),
    startCalibration: () => {
      bridge.startCalibration();
      source.restartDefault();
    },
    startMoveCalibration: (moveId) => {
      bridge.startMoveCalibration(moveId);
      source.selectMove(moveId);
    },
    setGentler: (on) => bridge.setGentler(on),
    setSupportAid: (on) => bridge.setSupportAid(on),
    processFrame: (frame) => bridge.processFrame(frame),
    tick: (nowMs) => bridge.tick(nowMs),
    reset: () => bridge.reset(),
  };
}

export interface ReplayCameraOptions {
  readonly assignments: readonly FixtureAssignment[];
  readonly problems?: readonly string[];
  readonly clock: MsClock;
  readonly speed?: number;
  readonly after?: After;
  readonly warn?: (message: string) => void;
}

/**
 * A camera factory whose source replays fixtures and whose bridge sits over a real
 * MoveDetector, so a whole session runs without a person. Each call builds a fresh
 * source, bridge and detector.
 */
export function createReplayCameraFactory(options: ReplayCameraOptions): CameraFactory {
  return (emit) => {
    const source = new FixtureReplayPoseSource(options);
    const bridge = new DetectorBridge(new MoveDetector(), emit);
    return { source, bridge: followCalibration(bridge, source) };
  };
}

/** Reads one of our own static files from the dev server. Same origin only. */
async function readFixtureText(name: string): Promise<string> {
  const response = await fetch(new URL(`${FIXTURE_DIRECTORY}${name}`, document.baseURI));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

/**
 * The replay camera for `?fixture=<file name>` (and `speed=`), or undefined when the
 * query names no fixture. A file that is missing or unparsable gives no frames for its
 * Move and one console message (D46).
 */
export async function createReplayCameraFromQuery(
  search: string,
  clock: MsClock,
): Promise<CameraFactory | undefined> {
  const names = fixtureNamesFromQuery(search);
  if (names.length === 0) return undefined;
  const { assignments, problems } = await loadFixtures(names, readFixtureText);
  return createReplayCameraFactory({ assignments, problems, clock, speed: speedFromQuery(search) });
}
