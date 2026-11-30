import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LANDMARK_COUNT } from '../detector';
import type { Fixture, FixtureFrame, MoveId, PoseFrame, Side } from '../detector';
import { FixtureReplayPoseSource } from './fixtureReplayPoseSource';
import type { After } from './fixtureReplayPoseSource';
import {
  assignFixtures,
  fixtureNamesFromQuery,
  loadFixtures,
  selectFixture,
  speedFromQuery,
} from './fixtureSelection';
import { followCalibration } from './replayCamera';

const point = [0.5, 0.5, 0, 1] as const;
const frameAt = (t: number): FixtureFrame => ({
  t,
  w: 640,
  h: 480,
  image: Array.from({ length: LANDMARK_COUNT }, () => point),
});

function fixture(moveId: MoveId, times: number[], side?: Side): Fixture {
  return {
    formatVersion: 1,
    moveId,
    playMode: 'standing',
    expected: { kind: 'reps', count: 1 },
    ...(side !== undefined ? { replay: { side } } : {}),
    neutralSegmentEnd: 1,
    frames: times.map(frameAt),
  };
}

/** A manual timer: `run` fires the next due timer and advances the fake clock to it. */
function manual() {
  let now = 1000;
  let nextId = 0;
  const timers = new Map<number, { at: number; cb: () => void }>();
  const delays: number[] = [];
  const after: After = (ms, cb) => {
    const id = nextId++;
    delays.push(ms);
    timers.set(id, { at: now + ms, cb });
    return () => {
      timers.delete(id);
    };
  };
  const fire = (): boolean => {
    const entry = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (entry === undefined) return false;
    timers.delete(entry[0]);
    now = Math.max(now, entry[1].at);
    entry[1].cb();
    return true;
  };
  return {
    after,
    clock: { nowMs: () => now },
    delays,
    fire,
    pending: () => timers.size,
    advanceClock: (ms: number) => {
      now += ms;
    },
  };
}

function setup(assignmentsOf: Fixture[], speed?: number) {
  const m = manual();
  const warnings: string[] = [];
  const named = assignmentsOf.map((f, i) => ({ name: `f${i}.json`, fixture: f }));
  const source = new FixtureReplayPoseSource({
    assignments: assignFixtures(named),
    clock: m.clock,
    after: m.after,
    warn: (message) => warnings.push(message),
    ...(speed !== undefined ? { speed } : {}),
  });
  const frames: PoseFrame[] = [];
  source.onFrame((f) => frames.push(f));
  const fireTimes = (n: number): void => {
    for (let i = 0; i < n; i++) m.fire();
  };
  return { m, source, frames, warnings, fireTimes };
}

describe('selection by moveId and side', () => {
  const squat = fixture('gaja-vadivu', [0, 10]);
  const left = fixture('vrikshasana', [0, 10], 'left');
  const right = fixture('vrikshasana', [0, 10], 'right');
  const assignments = assignFixtures([
    { name: 'a.json', fixture: squat },
    { name: 'b.json', fixture: right },
    { name: 'c.json', fixture: left },
  ]);

  it('picks the fixture of the Move named by its own moveId', () => {
    expect(selectFixture(assignments, 'gaja-vadivu')?.name).toBe('a.json');
  });

  it('picks the sided fixture for the side asked for', () => {
    expect(selectFixture(assignments, 'vrikshasana', 'left')?.name).toBe('c.json');
    expect(selectFixture(assignments, 'vrikshasana', 'right')?.name).toBe('b.json');
  });

  it('without a side takes the first sided fixture', () => {
    expect(selectFixture(assignments, 'vrikshasana')?.name).toBe('b.json');
  });

  it('yields nothing for a Move with no fixture, and never another Move', () => {
    expect(selectFixture(assignments, 'pranamasana')).toBeUndefined();
    expect(selectFixture(assignments, 'gaja-vadivu', 'left')?.name).toBe('a.json');
    expect(selectFixture(assignments, 'vrikshasana', undefined)).toBeDefined();
  });

  it('lets a later file replace an earlier one for the same Move and side', () => {
    const again = assignFixtures([
      { name: 'old.json', fixture: squat },
      { name: 'new.json', fixture: squat },
    ]);
    expect(again).toHaveLength(1);
    expect(again[0]?.name).toBe('new.json');
  });
});

describe('query parsing', () => {
  it('reads fixture names, repeated or comma separated, and drops unsafe ones', () => {
    expect(fixtureNamesFromQuery('?fixture=a.json&fixture=b.json,c.json')).toEqual([
      'a.json',
      'b.json',
      'c.json',
    ]);
    expect(fixtureNamesFromQuery('?fixture=../secret.json&fixture=x/y.json&fixture=z.txt')).toEqual([]);
  });

  it('accepts speeds 0.5, 1, 2 and 4 and defaults to 1', () => {
    expect(speedFromQuery('?speed=0.5')).toBe(0.5);
    expect(speedFromQuery('?speed=4')).toBe(4);
    expect(speedFromQuery('?speed=3')).toBe(1);
    expect(speedFromQuery('')).toBe(1);
  });
});

describe('loadFixtures', () => {
  it('skips a missing and an unparsable file without throwing', async () => {
    const good = JSON.stringify({ not: 'a fixture' });
    const result = await loadFixtures(['missing.json', 'bad.json'], (name) =>
      name === 'missing.json' ? Promise.reject(new Error('HTTP 404')) : Promise.resolve(good),
    );
    expect(result.assignments).toEqual([]);
    expect(result.problems).toHaveLength(2);
  });
});

describe('FixtureReplayPoseSource', () => {
  it('replays the first fixture with timestamps re-based onto the controller clock', () => {
    const { m, source, frames, fireTimes } = setup([fixture('gaja-vadivu', [500, 600, 700])]);
    void source.start();
    fireTimes(1);
    expect(frames).toHaveLength(1);
    expect(frames[0]?.timestampMs).toBe(1001);
    expect(frames[0]?.timestampMs).toBe(m.clock.nowMs());
    expect(frames[0]?.imageSize).toEqual({ width: 640, height: 480 });
    expect(frames[0]?.image).toHaveLength(LANDMARK_COUNT);
    fireTimes(1);
    expect(frames[1]?.timestampMs).toBe(1101);
  });

  it('loops with strictly increasing timestamps, even if the clock stands still', () => {
    const { source, frames, fireTimes } = setup([fixture('gaja-vadivu', [0, 0, 0])]);
    void source.start();
    fireTimes(8);
    expect(frames).toHaveLength(8);
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i]?.timestampMs).toBeGreaterThan(frames[i - 1]?.timestampMs ?? Infinity);
    }
  });

  it('divides the delay between frames by the speed', () => {
    const at1 = setup([fixture('gaja-vadivu', [0, 100, 200])], 1);
    void at1.source.start();
    at1.fireTimes(3);
    const at2 = setup([fixture('gaja-vadivu', [0, 100, 200])], 2);
    void at2.source.start();
    at2.fireTimes(3);
    // delays[0] is the immediate first frame; the next ones follow the recording.
    expect(at1.m.delays.slice(1, 3)).toEqual([100, 100]);
    expect(at2.m.delays.slice(1, 3)).toEqual([50, 50]);
  });

  it('restarts from the first frame when selectMove is called, with that Move\'s fixture', () => {
    const squat = fixture('gaja-vadivu', [0, 10, 20]);
    const tree = fixture('vrikshasana', [0, 10, 20], 'left');
    const { source, frames, fireTimes, m } = setup([squat, tree]);
    void source.start();
    fireTimes(2);
    const before = frames.length;
    source.selectMove('vrikshasana');
    expect(m.pending()).toBe(1);
    fireTimes(1);
    expect(frames.length).toBe(before + 1);
    source.selectMove('vrikshasana');
    fireTimes(1);
    expect(frames.length).toBe(before + 2);
  });

  it('starts the same fixture over from its first frame on every recalibration', () => {
    const marked = fixture('gaja-vadivu', [0, 10, 20]);
    const frame0 = marked.frames[0] as FixtureFrame;
    const mutable = marked.frames as FixtureFrame[];
    mutable[0] = { ...frame0, image: frame0.image.map(() => [0.1, 0.2, 0, 1] as const) };
    const { source, frames, fireTimes } = setup([marked]);
    void source.start();
    fireTimes(2);
    source.selectMove('gaja-vadivu');
    fireTimes(1);
    expect(frames[frames.length - 1]?.image[0]?.x).toBe(0.1);
  });

  it('sends no frames and writes one message for a Move with no fixture', () => {
    const { source, frames, warnings, fireTimes, m } = setup([fixture('gaja-vadivu', [0, 10])]);
    void source.start();
    fireTimes(1);
    source.selectMove('pranamasana');
    const count = frames.length;
    expect(m.pending()).toBe(0);
    expect(fireTimes(3)).toBeUndefined();
    expect(frames).toHaveLength(count);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('pranamasana');
  });

  it('with no fixture at all emits nothing, writes one message and does not throw', async () => {
    const { source, frames, warnings, fireTimes } = setup([]);
    await expect(source.start()).resolves.toBeUndefined();
    fireTimes(3);
    expect(frames).toHaveLength(0);
    expect(warnings).toHaveLength(1);
  });

  it('ignores later frames after stop and ignores selectMove', () => {
    const { source, frames, fireTimes, m } = setup([fixture('gaja-vadivu', [0, 10, 20])]);
    void source.start();
    fireTimes(1);
    source.stop();
    source.stop();
    expect(m.pending()).toBe(0);
    fireTimes(3);
    source.selectMove('gaja-vadivu');
    fireTimes(3);
    expect(frames).toHaveLength(1);
  });

  it('stops when a listener stops the source during a frame', () => {
    const { source, frames, fireTimes, m } = setup([fixture('gaja-vadivu', [0, 10, 20])]);
    source.onFrame(() => source.stop());
    void source.start();
    fireTimes(3);
    expect(frames).toHaveLength(1);
    expect(m.pending()).toBe(0);
  });

  it('removes a listener when it is unsubscribed', () => {
    const { source, fireTimes } = setup([fixture('gaja-vadivu', [0, 10])]);
    const seen: PoseFrame[] = [];
    const off = source.onFrame((f) => seen.push(f));
    off();
    void source.start();
    fireTimes(2);
    expect(seen).toHaveLength(0);
  });
});

describe('followCalibration', () => {
  it('calls the bridge first, then tells the source which Move to replay', () => {
    const calls: string[] = [];
    const bridge = {
      startFraming: () => calls.push('framing'),
      startCalibration: () => calls.push('bridge:calibration'),
      startMoveCalibration: (id: MoveId) => calls.push(`bridge:move:${id}`),
      setGentler: () => undefined,
      setSupportAid: () => undefined,
      processFrame: () => undefined,
      tick: () => undefined,
      reset: () => undefined,
    };
    const source = {
      selectMove: (id: MoveId) => calls.push(`source:move:${id}`),
      restartDefault: () => calls.push('source:default'),
    };
    const wrapped = followCalibration(bridge, source);
    wrapped.startCalibration();
    wrapped.startMoveCalibration('vrikshasana');
    expect(calls).toEqual([
      'bridge:calibration',
      'source:default',
      'bridge:move:vrikshasana',
      'source:move:vrikshasana',
    ]);
  });
});

describe('production exclusion (source check)', () => {
  const gameDir = join(process.cwd(), 'src', 'game');
  const files = readdirSync(gameDir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => ({ f, text: readFileSync(join(gameDir, f), 'utf8') }));

  it('has no static import of src/dev in src/game', () => {
    for (const { f, text } of files) {
      expect(text, f).not.toMatch(/^\s*(import|export)\b[^;]*from\s+['"][^'"]*\/dev(\/|['"])/m);
    }
  });

  it('reaches src/dev only through a dynamic import behind import.meta.env.DEV', () => {
    const controller = readFileSync(join(gameDir, 'sessionController.ts'), 'utf8');
    expect(controller).toMatch(/if \(import\.meta\.env\.DEV\) \{\s*const dev = await import\('\.\.\/dev\/replayCamera'\)/);
    for (const { f, text } of files) {
      if (f === 'sessionController.ts') continue;
      expect(text, f).not.toMatch(/import\(\s*['"][^'"]*\/dev\//);
    }
  });
});
