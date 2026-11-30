import { describe, expect, it } from 'vitest';
import type { RenderState } from '../session/renderState';
import type { StreakStore } from '../session/streak';
import { REST_WELL } from '../session/texts';
import { toViewModel } from '../session/viewModel';
import type { UiAction } from '../session/viewModel';
import { bootPulari } from './boot';
import type { HostKeyEvent, KeyboardHost } from './input/keyboardHost';

/**
 * Keyboard mode played end to end through the real boot wiring: real session
 * machine, real keyboard logic and source, real controller; fake host, clock,
 * store and renderers. Phaser and the DOM overlay are not involved.
 */

const STEP_MS = 100;
/** Past the 400 ms Input_Guard that follows every screen or Move change. */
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
  const overlay: RenderState[] = [];
  const scene: RenderState[] = [];
  let click: (a: UiAction) => void = () => undefined;
  const app = bootPulari({
    clock: { nowMs: () => now },
    dateClock: { now: () => new Date(2026, 9, 31, 8, 0, 0) },
    store,
    keyboardHost: host,
    visibility: { onHidden: () => () => undefined, onVisible: () => () => undefined },
    scene: { applyRenderState: (s) => void scene.push(s) },
    createOverlay: (onAction) => {
      click = onAction;
      return { render: (s) => void overlay.push(s) };
    },
  });
  const press = (key: string, repeat = false): void => {
    const e: HostKeyEvent = { key, repeat, preventDefault: () => undefined };
    keyDown.forEach((l) => l(e));
  };
  const release = (key: string): void => {
    const e: HostKeyEvent = { key, repeat: false, preventDefault: () => undefined };
    keyUp.forEach((l) => l(e));
  };
  const frame = (ms = STEP_MS): void => {
    now += ms;
    app.controller.update();
  };
  const r = (): RenderState => app.controller.renderState;
  return { app, writes, overlay, scene, press, release, frame, r, click: (a: UiAction) => click(a) };
}

type Rig = ReturnType<typeof setup>;

/** Moves from the title to the first Move's intro using Enter and the mode button. */
function reachFirstMove(t: Rig): void {
  t.frame(SETTLE_MS);
  t.press('Enter');
  t.frame(SETTLE_MS);
  expect(t.r().screen).toBe('notice');
  t.press('Enter');
  t.frame(SETTLE_MS);
  expect(t.r().screen).toBe('modeChoice');
  t.click('chooseKeyboard');
  t.frame(SETTLE_MS);
  expect(t.r().screen).toBe('move');
}

const signature = (s: RenderState): string => `${s.screen}|${s.move?.moveId ?? ''}|${s.move?.subState ?? ''}`;

describe('keyboard mode, end to end through bootPulari', () => {
  it('plays title, notice, keyboard, nine Moves, breath, dawn, continue; streak written once', () => {
    const t = setup();
    expect(t.r().screen).toBe('title');
    reachFirstMove(t);

    const moves = new Set<string>();
    const subStates = new Set<string>();
    let settledSince = 0;
    let lastSig = signature(t.r());
    let guard = 0;
    while (t.r().screen !== 'dawn') {
      if (++guard > 5000) throw new Error(`stuck at ${lastSig}`);
      const s = t.r();
      if (s.move !== undefined) {
        moves.add(s.move.moveId);
        subStates.add(s.move.subState);
      }
      const sig = signature(s);
      if (sig !== lastSig) {
        lastSig = sig;
        settledSince = 0;
      }
      if (s.screen === 'move' && s.move?.subState === 'intro' && settledSince >= SETTLE_MS) {
        t.press('Enter');
      } else if (
        s.screen === 'move' &&
        (s.move?.subState === 'playing' || s.move?.subState === 'hinted')
      ) {
        // Reps: one new press per frame. Holds: release and press again, which
        // keeps the hold running because it is inside the grace time.
        t.release(' ');
        t.press(' ');
      }
      t.frame();
      settledSince += STEP_MS;
    }

    expect(moves.size).toBe(9);
    expect(subStates.has('offer')).toBe(false);
    expect(t.r().story.sunHeight).toBe(1);
    expect(t.r().streak).toEqual({ days: 1 });
    expect(t.writes).toHaveLength(1);
    expect(JSON.parse(t.writes[0] ?? '{}')).toEqual({
      version: 1,
      lastCompletedDate: '2026-10-31',
      currentStreak: 1,
    });
    expect(toViewModel(t.r()).buttons.map((b) => b.id)).toEqual(['continue']);

    t.frame(SETTLE_MS);
    t.frame(SETTLE_MS);
    expect(t.writes).toHaveLength(1);
    t.press('Enter');
    t.frame();
    expect(t.r().screen).toBe('title');
    expect(t.writes).toHaveLength(1);
    // Every frame reached the overlay and the scene.
    expect(t.overlay.length).toBeGreaterThan(100);
    expect(t.scene.length).toBe(t.overlay.length);
  });

  it('Esc mid-session returns to the title with REST_WELL and writes no streak', () => {
    const t = setup();
    reachFirstMove(t);
    t.press('Enter'); // intro -> playing
    for (let i = 0; i < 30; i++) t.frame();
    t.press('Escape');
    t.frame();
    expect(t.r().screen).toBe('title');
    expect(t.r().stoppedNotice).toBe(true);
    expect(toViewModel(t.r()).lines).toContain(REST_WELL);
    expect(t.writes).toEqual([]);
    // The routine can be started again.
    t.frame(SETTLE_MS);
    t.press('Enter');
    t.frame();
    expect(t.r().screen).toBe('notice');
  });

  it('Stop button works from the notice and the mode choice', () => {
    const t = setup();
    t.frame(SETTLE_MS);
    t.press('Enter');
    t.frame(SETTLE_MS);
    t.press('Escape');
    t.frame();
    expect(t.r().screen).toBe('title');
    t.press('Enter');
    t.frame(SETTLE_MS);
    t.press('Enter');
    t.frame(SETTLE_MS);
    expect(t.r().screen).toBe('modeChoice');
    t.click('stop');
    expect(t.r().screen).toBe('title');
    expect(t.writes).toEqual([]);
  });

  it('the Camera button is not dead: it returns to the mode choice with the keyboard offer', () => {
    const t = setup();
    t.frame(SETTLE_MS);
    t.press('Enter');
    t.frame(SETTLE_MS);
    t.press('Enter');
    t.frame(SETTLE_MS);
    t.click('chooseCamera');
    t.frame();
    t.frame();
    expect(t.r().screen).toBe('modeChoice');
    expect(t.r().offerKeyboard).toBeDefined();
    const vm = toViewModel(t.r());
    expect(vm.lines.length).toBe(1);
    expect(vm.buttons.find((b) => b.id === 'chooseKeyboard')?.emphasised).toBe(true);
    t.frame(SETTLE_MS);
    t.click('chooseKeyboard');
    t.frame(SETTLE_MS);
    expect(t.r().screen).toBe('move');
  });
});
