/**
 * Vertical test of the camera bridge with real recorded frames (game-session task 9.5).
 *
 * The real SessionController runs in camera mode with the real DetectorBridge over a
 * real MoveDetector. The pose source is the dev FixtureReplayPoseSource over the
 * committed fixtures in `fixtures/poses/`. A fake clock is advanced by each frame's
 * recorded delay, the renderers are fakes, and there is no browser, camera or network.
 *
 * Per fixture: skip the earlier Moves, let the Move's recalibration run on the
 * fixture's neutral segment, replay the move frames, and compare the session outcome
 * with the fixture's own expected labels. A Move with no committed fixture is skipped
 * with a printed message and never fails the run.
 *
 * Sided holds: the game asks the left side first and `FixtureReplayPoseSource` switches
 * fixtures per Move, not per side. The committed Vrikshasana fixture is the RIGHT side.
 * So the left side is played from a mirror image of that same recording (left and right
 * landmarks swapped, x flipped), built in this test and labelled as derived. The right
 * side is the committed fixture itself, and the test calls `selectMove(moveId, 'right')`
 * when the session asks for the right side.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { MoveDetector, parseFixture } from '../../src/detector';
import type {
  DetectorEvent,
  Fixture,
  FixtureFrame,
  HoldStartOptions,
  MoveId,
  PlayMode,
  PoseFrame,
  Side,
} from '../../src/detector';
import { followCalibration } from '../../src/dev/replayCamera';
import { FixtureReplayPoseSource } from '../../src/dev/fixtureReplayPoseSource';
import { assignFixtures } from '../../src/dev/fixtureSelection';
import type { FixtureAssignment } from '../../src/dev/fixtureSelection';
import { DetectorBridge } from '../../src/game/detectorBridge';
import type { BridgeDetector } from '../../src/game/detectorBridge';
import type { InputSource } from '../../src/game/input/inputSource';
import { SessionController } from '../../src/game/sessionController';
import type { RenderState } from '../../src/session/renderState';
import { ROUTINE, routineItemFor, targetsFor } from '../../src/session/routine';
import { dispatch as machineDispatch } from '../../src/session/sessionMachine';
import type { SessionInput, SessionState } from '../../src/session/types';
import type { StreakStore } from '../../src/session/streak';

const POSES_DIR = fileURLToPath(new URL('../../fixtures/poses/', import.meta.url));

/** Pause after each player action so the Input_Guard (400 ms) never swallows the next one. */
const ACTION_GAP_MS = 500;
/** Safety stop for one pump, in replayed frames. */
const MAX_PUMP_FRAMES = 6000;

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

interface Loaded {
  readonly file: string;
  readonly fixture: Fixture;
}

function loadFixtures(): Loaded[] {
  return readdirSync(POSES_DIR)
    .filter((name) => name.toLowerCase().endsWith('.json'))
    .sort()
    .map((file) => {
      const parsed = parseFixture(readFileSync(join(POSES_DIR, file), 'utf8'));
      if (!parsed.ok) throw new Error(`${file} failed to parse: ${parsed.error.field}: ${parsed.error.message}`);
      return { file, fixture: parsed.fixture };
    });
}

/** Landmark index of the opposite body side (0 is the nose and stays). */
function mirrorIndex(i: number): number {
  if (i === 0) return 0;
  if (i <= 3) return i + 3;
  if (i <= 6) return i - 3;
  return i % 2 === 1 ? i + 1 : i - 1;
}

function mirrorList(list: readonly (readonly [number, number, number, number])[], flipX: (x: number) => number) {
  return list.map((_, i) => {
    const source = list[mirrorIndex(i)];
    if (source === undefined) throw new Error('landmark list too short to mirror');
    return [flipX(source[0]), source[1], source[2], source[3]] as const;
  });
}

function mirrorFrame(frame: FixtureFrame): FixtureFrame {
  const out: FixtureFrame = {
    t: frame.t,
    w: frame.w,
    h: frame.h,
    image: mirrorList(frame.image, (x) => 1 - x),
  };
  if (frame.world !== undefined) out.world = mirrorList(frame.world, (x) => -x);
  return out;
}

/** The same recording seen in a mirror: a left-side take derived from a right-side one. */
function mirrorFixture(fixture: Fixture, side: Side): Fixture {
  return {
    ...fixture,
    replay: { ...fixture.replay, side },
    frames: fixture.frames.map(mirrorFrame),
  };
}

// ---------------------------------------------------------------------------
// Rig: real controller, bridge and detector; fake clock, scheduler and renderers
// ---------------------------------------------------------------------------

/** Delegates to a real MoveDetector and writes the call order and the events into the log. */
class SpyDetector implements BridgeDetector {
  constructor(
    private readonly inner: MoveDetector,
    private readonly log: string[],
  ) {}

  setPlayMode(mode: PlayMode): void {
    this.log.push(`detector:setPlayMode:${mode}`);
    this.inner.setPlayMode(mode);
  }
  setActiveMove(moveId: Parameters<MoveDetector['setActiveMove']>[0]): void {
    this.log.push(`detector:setActiveMove:${moveId}`);
    this.inner.setActiveMove(moveId);
  }
  startHold(opts: HoldStartOptions): void {
    this.log.push(`detector:startHold:${opts.moveId}:${opts.side ?? 'none'}`);
    this.inner.startHold(opts);
  }
  startCalibration(): void {
    this.log.push('detector:startCalibration');
    this.inner.startCalibration();
  }
  getCalibrationProfile(): ReturnType<MoveDetector['getCalibrationProfile']> {
    return this.inner.getCalibrationProfile();
  }
  processFrame(frame: PoseFrame): DetectorEvent[] {
    return this.note(this.inner.processFrame(frame));
  }
  tick(nowMs: number): DetectorEvent[] {
    return this.note(this.inner.tick(nowMs));
  }
  private note(events: DetectorEvent[]): DetectorEvent[] {
    for (const e of events) {
      if (e.type !== 'hold-progress') this.log.push(`event:${e.type}`);
    }
    return events;
  }
}

interface Timer {
  readonly delayMs: number;
  readonly run: () => void;
}

interface Rig {
  readonly controller: SessionController;
  readonly log: string[];
  readonly inputs: SessionInput[];
  readonly warnings: string[];
  readonly keyboard: SessionInput[];
  readonly render: () => RenderState;
  readonly state: () => SessionState;
  readonly now: () => number;
  readonly framesFed: () => number;
  readonly source: () => FixtureReplayPoseSource;
  /** One player action (a UI button), then a pause. */
  act: (action: Parameters<SessionController['dispatchUiAction']>[0]) => void;
  /** A key press that arrives through the input source (Skip). */
  key: (input: SessionInput) => void;
  /** Replays frames one at a time, updating the controller after each, until `done` or the limit. */
  pumpUntil: (done: () => boolean, maxFrames?: number) => void;
  flush: () => Promise<void>;
}

function createRig(assignments: readonly FixtureAssignment[]): Rig {
  let now = 1000;
  let pending: Timer | undefined;
  let framesFed = 0;
  let source: FixtureReplayPoseSource | undefined;
  let state: SessionState | undefined;
  const log: string[] = [];
  const inputs: SessionInput[] = [];
  const warnings: string[] = [];
  const keyboard: SessionInput[] = [];
  const clock = { nowMs: () => now };

  const after = (delayMs: number, run: () => void): (() => void) => {
    const timer: Timer = { delayMs, run };
    pending = timer;
    return () => {
      if (pending === timer) pending = undefined;
    };
  };

  const store: StreakStore = { read: () => null, write: () => undefined };
  const input: InputSource = {
    drain: () => keyboard.splice(0, keyboard.length),
    dispose: () => undefined,
  };

  const controller = new SessionController({
    clock,
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    input,
    overlay: { render: () => undefined },
    scene: { applyRenderState: () => undefined },
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    dispatch: (s, i, n) => {
      state = machineDispatch(s, i, n);
      return state;
    },
    camera: (emit) => {
      const replay = new FixtureReplayPoseSource({ assignments, clock, after, warn: (m) => warnings.push(m) });
      source = replay;
      replay.onFrame(() => {
        framesFed += 1;
      });
      const detector = new SpyDetector(new MoveDetector(), log);
      const bridge = new DetectorBridge(detector, (i) => {
        inputs.push(i);
        log.push(`input:${i.kind}`);
        emit(i);
      });
      return { source: replay, bridge: followCalibration(bridge, replay) };
    },
  });
  // The controller has not dispatched yet: read the initial state through a no-op input.
  controller.update();

  const pumpOne = (): boolean => {
    const timer = pending;
    if (timer === undefined) return false;
    pending = undefined;
    now += timer.delayMs;
    timer.run();
    controller.update();
    return true;
  };

  return {
    controller,
    log,
    inputs,
    warnings,
    keyboard,
    render: () => controller.renderState,
    state: () => {
      if (state === undefined) throw new Error('the controller has not dispatched yet');
      return state;
    },
    now: () => now,
    framesFed: () => framesFed,
    source: () => {
      if (source === undefined) throw new Error('the camera session has not started');
      return source;
    },
    act: (action) => {
      now += ACTION_GAP_MS;
      controller.dispatchUiAction(action);
    },
    key: (i) => {
      now += ACTION_GAP_MS;
      keyboard.push(i);
      controller.update();
    },
    pumpUntil: (done, maxFrames = MAX_PUMP_FRAMES) => {
      const start = framesFed;
      while (!done()) {
        if (framesFed - start >= maxFrames) throw new Error(`gave up after ${maxFrames} frames`);
        if (!pumpOne()) throw new Error('the replay source has no frame pending');
      }
    },
    flush: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
  };
}

/** Title to the first Move's intro through the camera path (framing, calibration on frames). */
async function reachFirstMove(rig: Rig): Promise<void> {
  rig.act('begin');
  rig.act('acknowledge');
  rig.act('chooseCamera');
  await rig.flush();
  rig.controller.update();
  expect(rig.render().screen).toBe('framing');
  rig.pumpUntil(() => rig.render().screen === 'move');
  expect(rig.render().move?.subState).toBe('intro');
}

/** Skip Moves with the Skip key until the intro of `moveId`. */
function skipTo(rig: Rig, moveId: MoveId): void {
  for (let i = 0; i < ROUTINE.length && rig.render().move?.moveId !== moveId; i++) rig.key({ kind: 'skip' });
  expect(rig.render().move?.moveId).toBe(moveId);
  expect(rig.render().move?.subState).toBe('intro');
}

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

interface Outcome {
  readonly repsSeen: number;
  readonly holdCompleteSides: Side[];
  readonly holdDoneCount: number;
  readonly holdBrokenCount: number;
  readonly maxHoldMs: Partial<Record<Side | 'none', number>>;
  readonly credited: number;
  readonly moveFinished: boolean;
  readonly framesFed: number;
  readonly elapsedMs: number;
  readonly recalibrationOk: number;
  readonly recalibrationFailed: number;
}

function summarise(rig: Rig, weightBefore: number, startedAtMs: number, framesBefore: number, moveId: MoveId): Outcome {
  const inputs = rig.inputs;
  let repsSeen = 0;
  const maxHoldMs: Partial<Record<Side | 'none', number>> = {};
  const holdCompleteSides: Side[] = [];
  for (const i of inputs) {
    if (i.kind === 'repProgress') repsSeen = Math.max(repsSeen, i.totalCount);
    if (i.kind === 'holdProgress') {
      const key = i.side ?? 'none';
      maxHoldMs[key] = Math.max(maxHoldMs[key] ?? 0, i.holdMs);
    }
    if (i.kind === 'holdDone' && i.side !== undefined) holdCompleteSides.push(i.side);
  }
  const s = rig.state();
  const finished = s.activeMove?.moveId !== moveId || (s.phase !== 'kalari' && s.phase !== 'yoga');
  return {
    repsSeen,
    holdCompleteSides,
    holdDoneCount: inputs.filter((i) => i.kind === 'holdDone').length,
    holdBrokenCount: inputs.filter((i) => i.kind === 'holdBroken').length,
    maxHoldMs,
    credited: s.completedOrSkippedWeight - weightBefore,
    moveFinished: finished,
    framesFed: rig.framesFed() - framesBefore,
    elapsedMs: rig.now() - startedAtMs,
    recalibrationOk: inputs.filter((i) => i.kind === 'recalibrationOk').length,
    recalibrationFailed: inputs.filter((i) => i.kind === 'recalibrationFailed').length,
  };
}

/**
 * Order checks shared by every run (R4.x, R11.x): the detector is told about the Move only
 * after the Move's own recalibration completed, and nothing is counted in between.
 */
function expectCallOrder(log: readonly string[], moveCalls: readonly string[]): void {
  const first = log.findIndex((l) => l.startsWith('detector:setActiveMove') || l.startsWith('detector:startHold'));
  expect(first, 'the Move was never started on the detector').toBeGreaterThan(-1);
  const before = log.slice(0, first);
  const recalibration = before.lastIndexOf('detector:startCalibration');
  expect(recalibration, 'no recalibration before the Move started').toBeGreaterThan(-1);
  const between = before.slice(recalibration + 1);
  expect(between.filter((l) => /^input:(rep|hold)/.test(l)), 'something was counted while calibrating').toEqual([]);
  expect(between).toContain('event:calibration-complete');
  expect(log.filter((l) => l.startsWith('detector:setActiveMove') || l.startsWith('detector:startHold'))).toEqual(
    moveCalls,
  );
  // The session hears recalibrationOk after the detector call, never before.
  expect(log.indexOf('input:recalibrationOk')).toBeGreaterThan(first);
}

const report: string[] = [];

function printLine(file: string, expected: string, actual: string, o: Outcome): void {
  const held = Object.entries(o.maxHoldMs)
    .map(([k, v]) => `${k}=${(v / 1000).toFixed(2)}s`)
    .join(' ');
  report.push(
    `[replay-bridge] ${file}: expected ${expected}; actual ${actual}; credited weight ${o.credited}; ` +
      `frames fed ${o.framesFed}; time ${(o.elapsedMs / 1000).toFixed(1)}s` +
      (held === '' ? '' : `; max held ${held}`),
  );
}

// ---------------------------------------------------------------------------
// One run per committed fixture
// ---------------------------------------------------------------------------

const loaded = loadFixtures();

const playedMoves = new Set(loaded.map((l) => l.fixture.moveId));
for (const item of ROUTINE) {
  if (!playedMoves.has(item.moveId)) {
    console.info(`[replay-bridge] SKIP ${item.moveId}: no committed fixture in fixtures/poses/`);
  }
}

describe('camera bridge replay: committed fixtures through the real controller, bridge and detector', () => {
  for (const { file, fixture } of loaded) {
    const moveId = fixture.moveId;
    const item = routineItemFor(moveId);

    it(`${file}`, async () => {
      const expected = fixture.expected;
      const isSidedHold = item.kind === 'hold' && item.sides.length > 0;
      // The game asks the left side first. A right-side fixture gets a derived left side.
      const takes: Fixture[] = isSidedHold
        ? [mirrorFixture(fixture, 'left'), { ...fixture, replay: { ...fixture.replay, side: 'right' as const } }]
        : [fixture];
      const rig = createRig(assignFixtures(takes.map((fx, i) => ({ name: `${file}#${i}`, fixture: fx }))));

      await reachFirstMove(rig);
      skipTo(rig, moveId);
      expect(rig.warnings).toEqual([]);

      const weightBefore = rig.state().completedOrSkippedWeight;
      const startedAtMs = rig.now();
      const framesBefore = rig.framesFed();

      rig.act('ready');
      expect(rig.render().move?.subState).toBe('getReady');
      // Get-ready runs on the frames of the first calibration; then the Move's recalibration starts.
      rig.pumpUntil(() => rig.render().move?.subState === 'recalibrating');
      const framesAtRecalibration = rig.framesFed();
      const stillCalibrating = rig.log.filter((l) => l.startsWith('detector:setActiveMove')).length;
      expect(stillCalibrating, 'the Move started before its recalibration').toBe(0);

      const replayFrames = fixture.frames.length;
      const finishedOrSpent = (spent: number): boolean =>
        rig.state().activeMove?.moveId !== moveId || spent >= replayFrames;

      if (!isSidedHold) {
        rig.pumpUntil(() => finishedOrSpent(rig.framesFed() - framesAtRecalibration));
      } else {
        // Left side from the derived take; stop when the session asks for the right side.
        rig.pumpUntil(
          () => rig.state().activeMove?.side === 'right' || rig.framesFed() - framesAtRecalibration >= replayFrames,
        );
        expect(rig.state().activeMove?.side, 'left side did not complete from the mirrored take').toBe('right');
        const leftFrames = rig.framesFed() - framesAtRecalibration;
        rig.source().selectMove(moveId, 'right');
        const framesAtRight = rig.framesFed();
        rig.pumpUntil(() => finishedOrSpent(rig.framesFed() - framesAtRight));
        report.push(`[replay-bridge] ${file}: left side (mirrored take) completed after ${leftFrames} frames`);
      }
      rig.controller.update();

      const o = summarise(rig, weightBefore, startedAtMs, framesBefore, moveId);
      const calls = rig.log.filter((l) => l.startsWith('detector:setActiveMove') || l.startsWith('detector:startHold'));

      expect(o.recalibrationOk, 'recalibration did not succeed on the neutral segment').toBe(1);
      expect(o.recalibrationFailed).toBe(0);
      expect(rig.state().activeMove?.usedPreviousProfile ?? false).toBe(false);

      if (expected.kind === 'reps') {
        const target = targetsFor(moveId, false);
        if (target.kind !== 'reps') throw new Error('rep fixture on a hold Move');
        const counted = Math.min(expected.count, target.totalReps);
        printLine(
          file,
          `${expected.count} reps (game target ${target.totalReps}, so ${counted} count)`,
          `${o.repsSeen} reps reported, Move ${o.moveFinished ? 'completed' : 'not completed'}`,
          o,
        );
        expectCallOrder(rig.log, [`detector:setActiveMove:${moveId}`]);
        expect(o.repsSeen, `${file} reps reported to the session`).toBe(expected.count);
        expect(o.moveFinished).toBe(counted >= target.totalReps);
        expect(o.credited).toBeCloseTo((item.weight * counted) / target.totalReps, 6);
      } else if (expected.kind === 'hold') {
        const target = targetsFor(moveId, false);
        if (target.kind !== 'hold') throw new Error('hold fixture on a rep Move');
        if (expected.result === 'complete') {
          printLine(file, `hold complete (target ${target.targetMs} ms)`, `Move ${o.moveFinished ? 'credited' : 'not credited'}, holdDone x${o.holdDoneCount}`, o);
          expect(o.moveFinished, `${file} hold completes the Move`).toBe(true);
          expect(o.holdDoneCount).toBe(target.holds);
          expect(o.holdBrokenCount, 'no break is reported on a complete take').toBe(0);
          expect(o.credited).toBeCloseTo(item.weight, 6);
          for (const [side, ms] of Object.entries(o.maxHoldMs)) {
            expect(ms, `held time on ${side}`).toBeGreaterThanOrEqual(target.targetMs);
          }
          expect(calls).toEqual(
            item.sides.length === 0
              ? [`detector:startHold:${moveId}:none`]
              : item.sides.map((s) => `detector:startHold:${moveId}:${s}`),
          );
          expectCallOrder(rig.log, calls);
        } else {
          printLine(file, 'hold broken, not completed', `holdBroken x${o.holdBrokenCount}, holdDone x${o.holdDoneCount}, Move ${o.moveFinished ? 'completed' : 'not completed'}`, o);
          expect(o.holdBrokenCount, `${file} break shown to the session`).toBeGreaterThanOrEqual(expected.brokenCount);
          expect(o.holdDoneCount).toBe(0);
          expect(o.moveFinished).toBe(false);
          expect(o.credited).toBe(0);
          expectCallOrder(rig.log, [`detector:startHold:${moveId}:none`]);
        }
      } else {
        throw new Error(`${file}: a guidance fixture has no session outcome to check`);
      }
    }, 60000);
  }

  for (const item of ROUTINE) {
    if (!playedMoves.has(item.moveId)) {
      it.skip(`${item.moveId}: no committed fixture, skipped`, () => undefined);
    }
  }

  afterAll(() => {
    for (const line of report) console.info(line);
  });
});
