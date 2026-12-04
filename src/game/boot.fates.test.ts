import { describe, expect, it } from 'vitest';
import type { RenderState } from '../session/renderState';
import type { StreakStore } from '../session/streak';
import type { UiAction } from '../session/viewModel';
import { bootPulari } from './boot';
import type { HostKeyEvent, KeyboardHost } from './input/keyboardHost';

/**
 * The Move_Tracker and the ghost fates through the real boot wiring (haunted-story task 2.2):
 * real session machine, keyboard source and controller; fake host, clock and store. The cause of
 * each dispatch comes from the controller, so a Space rep completes a move and the Skip button skips it.
 */

const SETTLE_MS = 500;

function setup() {
  let now = 1000;
  const keyDown = new Set<(e: HostKeyEvent) => void>();
  const keyUp = new Set<(e: HostKeyEvent) => void>();
  const host: KeyboardHost = {
    onKeyDown: (l) => (keyDown.add(l), () => keyDown.delete(l)),
    onKeyUp: (l) => (keyUp.add(l), () => keyUp.delete(l)),
    onBlur: () => () => undefined,
    onHidden: () => () => undefined,
  };
  const writes: string[] = [];
  const store: StreakStore = { read: () => null, write: (v) => void writes.push(v) };
  let click: (a: UiAction) => void = () => undefined;
  const app = bootPulari({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    keyboardHost: host,
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    scene: { applyRenderState: () => undefined },
    createOverlay: (onAction) => {
      click = onAction;
      return { render: () => undefined };
    },
  });
  const frame = (ms = SETTLE_MS): void => {
    now += ms;
    app.controller.update();
  };
  const key = (k: string): void => {
    const down: HostKeyEvent = { key: k, repeat: false, preventDefault: () => undefined };
    keyDown.forEach((l) => l(down));
    frame();
    keyUp.forEach((l) => l(down));
    frame();
  };
  const r = (): RenderState => app.controller.renderState;
  const act = (a: UiAction): void => {
    frame();
    click(a);
  };
  const toFirstMove = (): void => {
    frame();
    key('Enter');
    key('Enter');
    act('chooseKeyboard');
    frame();
    expect(r().screen).toBe('move');
  };
  /** At an intro card: get ready, then a Space press for each of `reps` reps. */
  const completeReps = (reps: number): void => {
    act('ready');
    for (let i = 0; i < reps; i += 1) key(' ');
  };
  return { app, writes, r, act, frame, key, toFirstMove, completeReps };
}

describe('Move_Tracker and ghost fates through bootPulari', () => {
  it('starts empty and has no fate before dawn', () => {
    const t = setup();
    expect(t.app.moveOutcomes().outcomes).toEqual({});
    expect(t.app.ghostFates()).toBeUndefined();
  });

  it('records reps as completed and Skip as skipped, and decides the fates once, at dawn', () => {
    const t = setup();
    t.toFirstMove();
    t.completeReps(5);
    expect(t.r().move?.moveId).toBe('ashva-vadivu');
    expect(t.app.moveOutcomes().outcomes).toEqual({ 'gaja-vadivu': 'completed' });
    t.completeReps(4);
    expect(t.r().move?.moveId).toBe('kalari-leg-swing');
    t.act('skip');
    expect(t.app.moveOutcomes().outcomes).toEqual({
      'gaja-vadivu': 'completed',
      'ashva-vadivu': 'completed',
      'kalari-leg-swing': 'skipped',
    });
    expect(t.app.ghostFates()).toBeUndefined();
    for (let i = 0; i < 6; i += 1) t.act('skip');
    expect(t.r().screen).toBe('breath');
    expect(t.app.ghostFates()).toBeUndefined();
    t.act('skip');
    expect(t.r().screen).toBe('dawn');
    expect(t.app.ghostFates()).toEqual({ yakshi: 'banished', odiyan: 'escaped', chathan: 'escaped' });
  });

  it('the controller passes the cause beside the state only on the publish that left a move', () => {
    const t = setup();
    const seen: Array<string | undefined> = [];
    t.app.controller.onRenderStateChanged((_s, _m, cause) => void seen.push(cause?.kind));
    t.toFirstMove();
    seen.length = 0;
    t.completeReps(5);
    t.act('skip');
    expect(seen.filter((k) => k !== undefined)).toEqual(['rep', 'skip']);
    expect(seen.filter((k) => k === undefined).length).toBeGreaterThan(0);
  });

  it('a session with no banished ghost still counts for the streak (Requirement 4.10)', () => {
    const t = setup();
    t.toFirstMove();
    for (let i = 0; i < 9; i += 1) t.act('skip');
    expect(t.writes).toHaveLength(0);
    t.act('skip');
    expect(t.r().screen).toBe('dawn');
    expect(t.app.ghostFates()).toEqual({ yakshi: 'escaped', odiyan: 'escaped', chathan: 'escaped' });
    expect(t.r().streak).toEqual({ days: 1 });
    expect(t.writes).toHaveLength(1);
  });

  it('Stop before dawn leaves no outcome and no fate, and a new session starts clean', () => {
    const t = setup();
    t.toFirstMove();
    t.completeReps(5);
    expect(Object.keys(t.app.moveOutcomes().outcomes)).toHaveLength(1);
    t.act('stop');
    expect(t.r().screen).toBe('title');
    expect(t.app.moveOutcomes().outcomes).toEqual({});
    expect(t.app.ghostFates()).toBeUndefined();
    expect(t.writes).toHaveLength(0);
  });

  it('Esc before dawn does the same, and Continue after dawn resets the fates', () => {
    const t = setup();
    t.toFirstMove();
    t.completeReps(5);
    t.key('Escape');
    expect(t.r().screen).toBe('title');
    expect(t.app.moveOutcomes().outcomes).toEqual({});
    expect(t.app.ghostFates()).toBeUndefined();

    t.frame();
    t.key('Enter');
    t.key('Enter');
    t.act('chooseKeyboard');
    for (let i = 0; i < 10; i += 1) t.act('skip');
    expect(t.r().screen).toBe('dawn');
    expect(t.app.ghostFates()).toBeDefined();
    t.act('continue');
    expect(t.r().screen).toBe('title');
    expect(t.app.moveOutcomes().outcomes).toEqual({});
    expect(t.app.ghostFates()).toBeUndefined();
  });
});
