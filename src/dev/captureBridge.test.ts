import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANDMARK_COUNT, parseFixture } from '../detector';
import type { Fixture, MoveId, PoseFrame } from '../detector';
import type { CaptureMoveEnd, CaptureObserver } from '../game/sessionController';
import { SessionController } from '../game/sessionController';
import type { PoseSource } from '../game/poseSource';
import type { StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import { CaptureBridge, DEV_MARKER, installDevTools } from './captureBridge';
import { MAX_CAPTURE_FRAMES } from './captureLabel';

const point = { x: 0.5, y: 0.5, z: 0, visibility: 1 };
const frameAt = (i: number): PoseFrame => ({
  timestampMs: i * 33,
  imageSize: { width: 640, height: 480 },
  image: Array.from({ length: LANDMARK_COUNT }, () => point),
});

const SOURCE = {} as PoseSource;
const FIXED = new Date(2026, 1, 14, 7, 30, 12);

function setup(options: { replay?: boolean } = {}) {
  const files: Array<{ name: string; fixture: Fixture }> = [];
  const warnings: string[] = [];
  const said: string[] = [];
  const bridge = new CaptureBridge({
    download: (name, text) => {
      const parsed = parseFixture(text);
      if (!parsed.ok) throw new Error(`file ${name} does not parse: ${parsed.error.message}`);
      files.push({ name, fixture: parsed.fixture });
    },
    now: () => FIXED,
    warn: (m) => warnings.push(m),
    say: (m) => said.push(m),
    isReplay: () => options.replay === true,
  });
  let n = 0;
  const feed = (count: number): void => {
    for (let i = 0; i < count; i++) bridge.frame(frameAt(n++));
  };
  const start = (moveId: MoveId): void => {
    bridge.cameraStarted(SOURCE);
    bridge.moveStarted();
    bridge.recalibrationStarted(moveId);
  };
  return { bridge, files, warnings, said, feed, start };
}

const end = (moveId: MoveId, extra: Partial<CaptureMoveEnd> = {}): CaptureMoveEnd => ({
  moveId,
  kind: 'completed',
  gentler: false,
  supportAid: false,
  mode: 'camera',
  reachedPlaying: true,
  usedPreviousProfile: false,
  ...extra,
});

describe('CaptureBridge: rep Moves', () => {
  it('buffers from recalibration, ends the neutral segment at the profile frame and saves one file', () => {
    const { bridge, files, feed, start } = setup();
    start('gaja-vadivu');
    feed(4);
    bridge.cameraInput({ kind: 'recalibrationOk' });
    feed(6);
    bridge.cameraInput({ kind: 'repProgress', totalCount: 3 });
    bridge.moveEnded(end('gaja-vadivu'));
    expect(files).toHaveLength(1);
    const [file] = files;
    expect(file?.name).toBe('gaja-vadivu-standing-none-game-20260214T073012.json');
    expect(file?.fixture.frames).toHaveLength(10);
    expect(file?.fixture.neutralSegmentEnd).toBe(4);
    expect(file?.fixture.expected).toEqual({ kind: 'reps', count: 5 });
    expect(file?.fixture.notes).toBe('game capture: detector reported 3');
  });

  it('labels a skipped Move with the target asked for', () => {
    const { bridge, files, feed, start } = setup();
    start('ashva-vadivu');
    feed(3);
    bridge.cameraInput({ kind: 'recalibrationOk' });
    feed(3);
    bridge.cameraInput({ kind: 'repProgress', side: 'left', sideCount: 1, totalCount: 1 });
    bridge.moveEnded(end('ashva-vadivu', { kind: 'skipped' }));
    expect(files[0]?.fixture.expected).toEqual({
      kind: 'reps',
      count: 4,
      perSide: { left: 2, right: 2 },
    });
    expect(files[0]?.fixture.notes).toBe('skipped; detector reported 1');
  });

  it('restarts the buffer when recalibration starts again', () => {
    const { bridge, files, feed, start } = setup();
    start('gaja-vadivu');
    feed(5);
    bridge.recalibrationStarted('gaja-vadivu');
    feed(2);
    bridge.cameraInput({ kind: 'recalibrationOk' });
    feed(2);
    bridge.moveEnded(end('gaja-vadivu'));
    expect(files[0]?.fixture.frames).toHaveLength(4);
    expect(files[0]?.fixture.neutralSegmentEnd).toBe(2);
  });
});

describe('CaptureBridge: no-save cases', () => {
  const run = (setupOptions: { replay?: boolean }, endExtra: Partial<CaptureMoveEnd>, calibrate = true) => {
    const s = setup(setupOptions);
    s.start('gaja-vadivu');
    s.feed(3);
    if (calibrate) s.bridge.cameraInput({ kind: 'recalibrationOk' });
    s.feed(3);
    s.bridge.moveEnded(end('gaja-vadivu', endExtra));
    return s.files;
  };

  it('saves nothing for a Move skipped before playing', () => {
    expect(run({}, { kind: 'skipped', reachedPlaying: false })).toHaveLength(0);
  });
  it('saves nothing for a fallback Move', () => {
    expect(run({}, { usedPreviousProfile: true })).toHaveLength(0);
    expect(run({}, {}, false)).toHaveLength(0);
  });
  it('saves nothing when the source replays fixtures', () => {
    expect(run({ replay: true }, {})).toHaveLength(0);
  });
  it('saves nothing in keyboard mode', () => {
    expect(run({}, { mode: 'keyboard' })).toHaveLength(0);
  });
  it('saves nothing without frames and does not fail', () => {
    const { bridge, files } = setup();
    bridge.moveEnded(end('gaja-vadivu'));
    bridge.moveStarted();
    bridge.moveEnded(end('gaja-vadivu'));
    expect(files).toHaveLength(0);
  });
  it('saves nothing after an abandoned Move', () => {
    const { bridge, files, feed, start } = setup();
    start('gaja-vadivu');
    feed(2);
    bridge.cameraInput({ kind: 'recalibrationOk' });
    feed(2);
    bridge.moveAbandoned();
    bridge.moveEnded(end('gaja-vadivu'));
    expect(files).toHaveLength(0);
  });
  it('saves nothing for a Move with more than 10000 frames, but saves one with exactly 10000', () => {
    const over = setup();
    over.start('gaja-vadivu');
    over.feed(2);
    over.bridge.cameraInput({ kind: 'recalibrationOk' });
    over.feed(MAX_CAPTURE_FRAMES - 1);
    over.bridge.moveEnded(end('gaja-vadivu'));
    expect(over.files).toHaveLength(0);
    // 2 + (MAX - 1) = MAX + 1 frames

    const exact = setup();
    exact.start('gaja-vadivu');
    exact.feed(2);
    exact.bridge.cameraInput({ kind: 'recalibrationOk' });
    exact.feed(MAX_CAPTURE_FRAMES - 2);
    exact.bridge.moveEnded(end('gaja-vadivu'));
    expect(exact.files).toHaveLength(1);
    expect(exact.files[0]?.fixture.frames).toHaveLength(MAX_CAPTURE_FRAMES);
  });
});

describe('CaptureBridge: sided holds', () => {
  const playBoth = (s: ReturnType<typeof setup>): void => {
    s.start('vrikshasana');
    s.feed(3);
    s.bridge.cameraInput({ kind: 'recalibrationOk' });
    s.feed(4);
    s.bridge.cameraInput({ kind: 'holdDone', side: 'left' });
    s.feed(5);
  };

  it('saves one file per side, each with the neutral segment and its own frames', () => {
    const s = setup();
    playBoth(s);
    s.bridge.cameraInput({ kind: 'holdDone', side: 'right' });
    s.bridge.moveEnded(end('vrikshasana', { supportAid: true }));
    expect(s.files.map((f) => f.name)).toEqual([
      'vrikshasana-standing-left-game-20260214T073012.json',
      'vrikshasana-standing-right-game-20260214T073012.json',
    ]);
    const [left, right] = s.files.map((f) => f.fixture);
    expect(left?.frames.map((f) => f.t)).toEqual([0, 33, 66, 99, 132, 165, 198].map((t) => t));
    expect(left?.neutralSegmentEnd).toBe(3);
    expect(right?.neutralSegmentEnd).toBe(3);
    expect(right?.frames).toHaveLength(3 + 5);
    expect(right?.frames.slice(0, 3).map((f) => f.t)).toEqual([0, 33, 66]);
    expect(right?.frames[3]?.t).toBe(7 * 33);
    expect(left?.replay).toEqual({ side: 'left', supportAid: true, targetMs: 10000 });
    expect(right?.replay?.side).toBe('right');
    expect(left?.notes).toBe('game capture: detector reported hold complete');
  });

  it('saves only the left side when the Move is skipped during it', () => {
    const s = setup();
    s.start('vrikshasana');
    s.feed(2);
    s.bridge.cameraInput({ kind: 'recalibrationOk' });
    s.feed(4);
    s.bridge.cameraInput({ kind: 'holdProgress', side: 'left', holdMs: 2500, targetMs: 10000 });
    s.bridge.moveEnded(end('vrikshasana', { kind: 'skipped' }));
    expect(s.files.map((f) => f.fixture.replay?.side)).toEqual(['left']);
    expect(s.files[0]?.fixture.notes).toBe('skipped; detector reported 2500');
  });

  it('saves one file and says so when the split cannot be determined', () => {
    const s = setup();
    s.start('vrikshasana');
    s.feed(2);
    s.bridge.cameraInput({ kind: 'recalibrationOk' });
    s.feed(4);
    s.bridge.cameraInput({ kind: 'holdProgress', side: 'right', holdMs: 500, targetMs: 10000 });
    s.bridge.moveEnded(end('vrikshasana'));
    expect(s.files).toHaveLength(1);
    expect(s.files[0]?.name).toBe('vrikshasana-standing-none-game-20260214T073012.json');
    expect(s.files[0]?.fixture.frames).toHaveLength(6);
    expect(s.files[0]?.fixture.notes).toContain('split unknown');
    expect(s.said.join(' ')).toContain('could not be determined');
  });

  it('saves one file for an unsided hold', () => {
    const s = setup();
    s.start('pranamasana');
    s.feed(2);
    s.bridge.cameraInput({ kind: 'recalibrationOk' });
    s.feed(2);
    s.bridge.cameraInput({ kind: 'holdBroken' });
    s.bridge.moveEnded(end('pranamasana'));
    expect(s.files).toHaveLength(1);
    expect(s.files[0]?.fixture.notes).toBe('game capture: detector reported hold broken');
  });
});

describe('CaptureBridge: round trip and downloads', () => {
  it('offers each file once and warns instead of downloading a fixture that does not parse', () => {
    const calls: string[] = [];
    const warnings: string[] = [];
    const bridge = new CaptureBridge({
      download: (name) => void calls.push(name),
      now: () => FIXED,
      warn: (m) => warnings.push(m),
      isReplay: () => false,
    });
    bridge.cameraStarted(SOURCE);
    bridge.recalibrationStarted('gaja-vadivu');
    bridge.frame(frameAt(0));
    bridge.cameraInput({ kind: 'recalibrationOk' });
    bridge.frame(frameAt(1));
    bridge.moveEnded(end('gaja-vadivu'));
    expect(calls).toHaveLength(1);

    // A frame with a non-increasing timestamp is rejected by parseFixture.
    bridge.recalibrationStarted('gaja-vadivu');
    bridge.frame(frameAt(5));
    bridge.cameraInput({ kind: 'recalibrationOk' });
    bridge.frame(frameAt(2));
    bridge.moveEnded(end('gaja-vadivu'));
    expect(calls.length + warnings.length).toBe(2);
  });
});

describe('installDevTools', () => {
  it('sets the observer, uses the marker and returns it', () => {
    let seen: CaptureObserver | undefined;
    const said: string[] = [];
    const result = installDevTools(
      { setCaptureObserver: (o) => void (seen = o) },
      { say: (m) => said.push(m) },
    );
    expect(seen).toBe(result.bridge);
    expect(result.marker).toBe('__PULARI_DEV_MARKER__');
    expect(DEV_MARKER).toBe('__PULARI_DEV_MARKER__');
    expect(said[0]).toContain(DEV_MARKER);
  });
});

describe('capture source checks', () => {
  const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), 'utf8');

  it('has the marker string literal, no network code and no storage', () => {
    const text = read('src', 'dev', 'captureBridge.ts');
    expect(text).toContain("'__PULARI_DEV_MARKER__'");
    expect(text).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage/);
  });

  it('is reached from src/game only through the DEV-gated dynamic import', () => {
    const controller = read('src', 'game', 'sessionController.ts');
    expect(controller).toMatch(
      /if \(import\.meta\.env\.DEV\) \{\s*const dev = await import\('\.\.\/dev\/captureBridge'\)/,
    );
    expect(controller).not.toMatch(/^\s*import\b[^;]*from\s+['"][^'"]*\/dev\//m);
  });
});

describe('SessionController capture hooks', () => {
  function controllerSetup() {
    let now = 1000;
    const log: string[] = [];
    const observer: CaptureObserver = {
      cameraStarted: () => void log.push('camera'),
      moveStarted: (m) => void log.push(`start:${m}`),
      recalibrationStarted: (m) => void log.push(`recal:${m}`),
      frame: () => void log.push('frame'),
      cameraInput: () => void log.push('input'),
      moveEnded: (e) => void log.push(`end:${e.moveId}:${e.kind}:${e.mode}:${String(e.reachedPlaying)}`),
      moveAbandoned: () => void log.push('abandoned'),
    };
    const store: StreakStore = { read: () => null, write: () => undefined };
    const controller = new SessionController({
      clock: { nowMs: () => now },
      dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
      store,
      input: { drain: () => [], dispose: () => undefined },
      overlay: { render: () => undefined },
      scene: { applyRenderState: () => undefined },
      visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    });
    controller.setCaptureObserver(observer);
    const act = (a: UiAction): void => {
      now += 500;
      controller.dispatchUiAction(a);
    };
    return { log, act };
  }

  it('reports the start and the skip of a Move, and an abandoned Move on Stop', () => {
    const { log, act } = controllerSetup();
    act('begin');
    act('acknowledge');
    act('chooseKeyboard');
    expect(log).toEqual(['start:gaja-vadivu']);
    act('ready');
    act('skip');
    expect(log.slice(1)).toEqual(['end:gaja-vadivu:skipped:keyboard:true', 'start:ashva-vadivu']);
    act('stop');
    expect(log.at(-1)).toBe('abandoned');
  });
});
