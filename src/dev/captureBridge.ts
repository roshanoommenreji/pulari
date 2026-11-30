// Dev-only. Must never be statically imported from src/game or src/ui, and must not
// appear in the production build. Loaded only through the import.meta.env.DEV gate in
// src/game/sessionController.ts (loadDevTools).
import { parseFixture, serializeFixture } from '../detector';
import type { FixtureFrame, MoveId, PoseFrame, Side } from '../detector';
import type {
  CaptureMoveEnd,
  CaptureObserver,
  SessionController,
} from '../game/sessionController';
import type { PoseSource } from '../game/poseSource';
import { routineItemFor } from '../session/routine';
import type { SessionInput } from '../session/types';
import { FixtureReplayPoseSource } from './fixtureReplayPoseSource';
import { MAX_CAPTURE_FRAMES, buildCaptureLabel, captureFileName, toFixture } from './captureLabel';
import type { CaptureLabel, CaptureMove, CaptureOutcome, RawCounts, RawHold } from './captureLabel';

/**
 * The run-time marker (D48). `installDevTools` reads it, so a minifier cannot drop it from
 * a build that includes this module. The production build test looks for it.
 */
export const DEV_MARKER = '__PULARI_DEV_MARKER__';

export interface CaptureOptions {
  /** Offers one file to the developer. The default is a Blob and `<a download>`. */
  readonly download?: (fileName: string, text: string) => void;
  readonly now?: () => Date;
  readonly warn?: (message: string) => void;
  readonly say?: (message: string) => void;
  /** True when the Pose_Source replays fixtures; such a Move saves nothing (R20.15). */
  readonly isReplay?: (source: PoseSource) => boolean;
}

/** Offers `text` as a file download. Nothing is sent anywhere. */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** What is buffered for the Move being played. */
interface Take {
  readonly moveId: MoveId;
  readonly frames: PoseFrame[];
  overflowed: boolean;
  /** Frames up to and including the one that produced the profile. */
  neutralEnd: number | undefined;
  repCount: number;
  repLeft: number;
  repRight: number;
  holds: Partial<Record<Side | 'none', RawHold>>;
  /** Buffered frames when the first hold side was done: the split point. */
  boundary: number | undefined;
  /** Events for the second side arrived before the first side was done. */
  splitUnknown: boolean;
}

function newTake(moveId: MoveId): Take {
  return {
    moveId,
    frames: [],
    overflowed: false,
    neutralEnd: undefined,
    repCount: 0,
    repLeft: 0,
    repRight: 0,
    holds: {},
    boundary: undefined,
    splitUnknown: false,
  };
}

function toFixtureFrame(frame: PoseFrame): FixtureFrame {
  const landmarks = (list: PoseFrame['image']): FixtureFrame['image'] =>
    list.map((l) => [l.x, l.y, l.z, l.visibility] as const);
  const out: FixtureFrame = {
    t: frame.timestampMs,
    w: frame.imageSize.width,
    h: frame.imageSize.height,
    image: landmarks(frame.image),
  };
  return frame.world === undefined ? out : { ...out, world: landmarks(frame.world) };
}

/** Buffers each played Move's frames and offers the fixtures when the Move ends. */
export class CaptureBridge implements CaptureObserver {
  private readonly download: (fileName: string, text: string) => void;
  private readonly now: () => Date;
  private readonly warn: (message: string) => void;
  private readonly say: (message: string) => void;
  private readonly isReplay: (source: PoseSource) => boolean;
  private replaying = false;
  private take: Take | undefined;

  constructor(options: CaptureOptions = {}) {
    this.download = options.download ?? downloadText;
    this.now = options.now ?? (() => new Date());
    this.warn = options.warn ?? ((m) => console.warn(m));
    this.say = options.say ?? ((m) => console.info(m));
    this.isReplay = options.isReplay ?? ((s) => s instanceof FixtureReplayPoseSource);
  }

  cameraStarted(source: PoseSource): void {
    this.replaying = this.isReplay(source);
  }

  moveStarted(): void {
    this.take = undefined;
  }

  /** Starts (or, on a retry, restarts) the buffer: these frames become the neutral segment. */
  recalibrationStarted(moveId: MoveId): void {
    this.take = newTake(moveId);
  }

  frame(frame: PoseFrame): void {
    const take = this.take;
    if (take === undefined || take.overflowed) return;
    if (take.frames.length >= MAX_CAPTURE_FRAMES) {
      take.overflowed = true;
      take.frames.length = 0;
      return;
    }
    take.frames.push(frame);
  }

  /** The inputs the detector bridge emits. They arrive while the frame that caused them is the last one buffered. */
  cameraInput(input: SessionInput): void {
    const take = this.take;
    if (take === undefined) return;
    switch (input.kind) {
      case 'recalibrationOk':
        take.neutralEnd = take.frames.length;
        return;
      case 'repProgress':
        take.repCount = input.totalCount;
        if (input.side !== undefined && input.sideCount !== undefined) {
          if (input.side === 'left') take.repLeft = input.sideCount;
          else take.repRight = input.sideCount;
        }
        return;
      case 'holdProgress':
        this.noteSide(take, input.side);
        if (take.holds[input.side ?? 'none']?.result !== 'complete') {
          take.holds[input.side ?? 'none'] = { result: 'none', heldMs: input.holdMs };
        }
        return;
      case 'holdBroken':
        this.noteSide(take, input.side);
        take.holds[input.side ?? 'none'] = { result: 'broken' };
        return;
      case 'holdDone':
        take.holds[input.side ?? 'none'] = { result: 'complete' };
        if (input.side !== undefined && input.side === this.firstSide(take.moveId)) {
          take.boundary ??= take.frames.length;
        }
        return;
      default:
        return;
    }
  }

  moveEnded(end: CaptureMoveEnd): void {
    const take = this.take;
    this.take = undefined;
    if (take === undefined || take.moveId !== end.moveId) return;
    this.save(take, end);
  }

  moveAbandoned(): void {
    this.take = undefined;
  }

  // -------------------------------------------------------------------------

  private firstSide(moveId: MoveId): Side | undefined {
    return routineItemFor(moveId).sides[0];
  }

  /** A second-side event before the first side was done means the split point is not known. */
  private noteSide(take: Take, side: Side | undefined): void {
    if (side === undefined || side === this.firstSide(take.moveId)) return;
    if (take.boundary === undefined) take.splitUnknown = true;
  }

  private rawCounts(take: Take): RawCounts {
    const item = routineItemFor(take.moveId);
    if (item.kind === 'hold') return { holds: take.holds };
    return {
      reps: {
        count: take.repCount,
        ...(item.sides.length > 0 ? { perSide: { left: take.repLeft, right: take.repRight } } : {}),
      },
    };
  }

  private save(take: Take, end: CaptureMoveEnd): void {
    const move: CaptureMove = {
      moveId: end.moveId,
      gentler: end.gentler,
      supportAid: end.supportAid,
      mode: end.mode,
      replaying: this.replaying,
    };
    const neutralEnd = take.neutralEnd;
    const buffered = take.overflowed ? MAX_CAPTURE_FRAMES + 1 : take.frames.length;
    const outcome: CaptureOutcome = {
      kind: end.kind,
      reachedPlaying: end.reachedPlaying,
      fellBack: end.usedPreviousProfile || neutralEnd === undefined,
      framesAfterNeutral: neutralEnd === undefined ? 0 : Math.max(0, take.frames.length - neutralEnd),
      bufferedFrames: buffered,
    };
    const labels = buildCaptureLabel(move, outcome, this.rawCounts(take));
    if (labels.length === 0 || neutralEnd === undefined) return;

    if (labels.length === 1) {
      const [label] = labels;
      if (label !== undefined) this.offer(move, label, neutralEnd, take.frames);
      return;
    }
    this.saveSides(move, labels, take, neutralEnd, end.kind);
  }

  private saveSides(
    move: CaptureMove,
    labels: readonly CaptureLabel[],
    take: Take,
    neutralEnd: number,
    kind: CaptureMoveEnd['kind'],
  ): void {
    const neutral = take.frames.slice(0, neutralEnd);
    const known = !take.splitUnknown && (take.boundary !== undefined || kind === 'skipped');
    if (!known) {
      const first = labels[0];
      if (first === undefined) return;
      const { side: _side, ...replay } = first.replay ?? {};
      void _side;
      const single: CaptureLabel = {
        side: undefined,
        expected: first.expected,
        replay,
        notes: `${first.notes} (frames of both sides; split unknown)`.slice(0, 500),
      };
      this.say(`Capture for ${move.moveId}: the per-side split could not be determined; saved one file for the Move.`);
      this.offer(move, single, neutralEnd, take.frames);
      return;
    }
    const split = take.boundary ?? take.frames.length;
    labels.forEach((label, index) => {
      const part = index === 0 ? take.frames.slice(neutralEnd, split) : take.frames.slice(split);
      if (part.length === 0) return;
      this.offer(move, label, neutralEnd, [...neutral, ...part]);
    });
  }

  /** Builds, checks and offers one fixture. */
  private offer(
    move: CaptureMove,
    label: CaptureLabel,
    neutralEnd: number,
    frames: readonly PoseFrame[],
  ): void {
    const fixture = toFixture(move, label, neutralEnd, frames.map(toFixtureFrame));
    const text = serializeFixture(fixture);
    const check = parseFixture(text);
    if (!check.ok) {
      this.warn(`Capture for ${move.moveId} discarded: ${check.error.field}: ${check.error.message}`);
      return;
    }
    this.download(captureFileName(move.moveId, label.side, this.now()), text);
  }
}

/**
 * Turns the capture on for `controller`. Called only through the DEV gate. Landmark
 * numbers stay in memory until a file is offered; nothing is uploaded.
 */
export function installDevTools(
  controller: Pick<SessionController, 'setCaptureObserver'>,
  options: CaptureOptions = {},
): { readonly marker: string; readonly bridge: CaptureBridge } {
  const bridge = new CaptureBridge(options);
  controller.setCaptureObserver(bridge);
  (options.say ?? ((m: string) => console.info(m)))(
    `[${DEV_MARKER}] fixture capture is on: each played Move offers a download when it ends.`,
  );
  return { marker: DEV_MARKER, bridge };
}
