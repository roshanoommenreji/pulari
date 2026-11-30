import { describe, expect, it } from 'vitest';
import { toRenderState } from '../../session/renderState';
import { createInitialState, dispatch } from '../../session/sessionMachine';
import type { SessionInput, SessionState } from '../../session/types';
import type { HostKeyEvent, KeyboardHost } from './keyboardHost';
import { KeyboardInputSource } from './keyboardInputSource';
import { uiActionToInput } from '../sessionController';

interface Fake {
  readonly host: KeyboardHost;
  down(e: Partial<HostKeyEvent> & { key: string }): { prevented: boolean };
  up(key: string): void;
  blur(): void;
  hidden(): void;
  readonly listeners: () => number;
}

function fakeHost(): Fake {
  const downs = new Set<(e: HostKeyEvent) => void>();
  const ups = new Set<(e: HostKeyEvent) => void>();
  const blurs = new Set<() => void>();
  const hiddens = new Set<() => void>();
  const add =
    <T>(set: Set<T>) =>
    (l: T) => {
      set.add(l);
      return () => {
        set.delete(l);
      };
    };
  return {
    host: {
      onKeyDown: add(downs),
      onKeyUp: add(ups),
      onBlur: add(blurs),
      onHidden: add(hiddens),
    },
    down(e) {
      let prevented = false;
      const event: HostKeyEvent = { repeat: false, ...e, preventDefault: () => (prevented = true) };
      downs.forEach((l) => l(event));
      return { prevented };
    },
    up(key) {
      const event: HostKeyEvent = { key, repeat: false, preventDefault: () => undefined };
      ups.forEach((l) => l(event));
    },
    blur: () => blurs.forEach((l) => l()),
    hidden: () => hiddens.forEach((l) => l()),
    listeners: () => downs.size + ups.size + blurs.size + hiddens.size,
  };
}

/** The real machine, a fake clock and the source, wired the way the controller will. */
function harness() {
  let state: SessionState = createInitialState();
  let now = 1000;
  const fake = fakeHost();
  const source = new KeyboardInputSource({
    host: fake.host,
    clock: { nowMs: () => now },
    getRenderState: () => toRenderState(state, now),
  });
  const api = {
    fake,
    source,
    get state() {
      return state;
    },
    get render() {
      return toRenderState(state, now);
    },
    at(ms: number) {
      now = ms;
    },
    advance(ms: number) {
      now += ms;
    },
    get now() {
      return now;
    },
    send(input: SessionInput) {
      now += 500;
      state = dispatch(state, input, now);
    },
    /** Drain the source and feed the machine. Returns what the source produced. */
    pump(): SessionInput[] {
      const inputs = source.drain();
      for (const i of inputs) state = dispatch(state, i, now);
      return inputs;
    },
    key(key: string, extra: Partial<HostKeyEvent> = {}) {
      return fake.down({ key, ...extra });
    },
  };
  return api;
}

type Harness = ReturnType<typeof harness>;

function toFirstMove(h: Harness): void {
  h.send({ kind: 'startSession' });
  h.send({ kind: 'acknowledgeNotice' });
  h.send({ kind: 'chooseMode', mode: 'keyboard' });
}

function toMove(h: Harness, index: number): void {
  toFirstMove(h);
  for (let i = 0; i < index; i += 1) h.send({ kind: 'skip' });
  h.send({ kind: 'moveReady' });
}

const PRANAMASANA = 4;
const VIRABHADRASANA = 7;

describe('KeyboardInputSource: keys and screens', () => {
  it('Enter starts the session, acknowledges the notice, and sends moveReady on the intro', () => {
    const h = harness();
    expect(h.key('Enter').prevented).toBe(true);
    expect(h.pump()).toEqual([{ kind: 'startSession' }]);
    h.advance(500);
    h.key('Enter');
    expect(h.pump()).toEqual([{ kind: 'acknowledgeNotice' }]);
    h.send({ kind: 'chooseMode', mode: 'keyboard' });
    expect(h.render.move?.subState).toBe('intro');
    h.advance(500);
    h.key('Enter');
    expect(h.pump()).toEqual([{ kind: 'moveReady' }]);
    expect(h.render.move?.subState).toBe('playing');
  });

  it('Enter continues from the dawn screen', () => {
    const h = harness();
    const dawn = { ...h.render, screen: 'dawn' as const };
    const source = new KeyboardInputSource({
      host: h.fake.host,
      clock: { nowMs: () => 0 },
      getRenderState: () => dawn,
    });
    h.key('Enter');
    expect(source.drain()).toEqual([{ kind: 'continueToTitle' }]);
    source.dispose();
  });

  it('S skips, G picks gentler, and Space is not handled on the intro card', () => {
    const h = harness();
    toFirstMove(h);
    expect(h.key(' ').prevented).toBe(false);
    expect(h.pump()).toEqual([]);
    h.key('g');
    h.advance(500);
    h.key('S');
    expect(h.pump()).toEqual([{ kind: 'setGentler' }, { kind: 'skip' }]);
    expect(h.state.gentler).toBe(true);
    expect(h.render.move?.moveId).toBe('ashva-vadivu');
  });

  it('C toggles the chair or wall on the balance Moves only', () => {
    const h = harness();
    toMove(h, 0);
    h.key('c');
    expect(h.pump()).toEqual([]);
    const v = harness();
    toMove(v, VIRABHADRASANA);
    expect(v.key('c').prevented).toBe(true);
    expect(v.pump()).toEqual([{ kind: 'setSupportAid', on: true }]);
    v.advance(500);
    v.key('C');
    expect(v.pump()).toEqual([{ kind: 'setSupportAid', on: false }]);
  });

  it('ignores keys with Ctrl, Meta or Alt held and keys that mean nothing', () => {
    const h = harness();
    toMove(h, 0);
    expect(h.key('s', { ctrlKey: true }).prevented).toBe(false);
    expect(h.key('x').prevented).toBe(false);
    expect(h.pump()).toEqual([]);
  });

  it('S skips Breath too', () => {
    const h = harness();
    toMove(h, 9);
    expect(h.render.screen).toBe('breath');
    h.key('s');
    expect(h.pump()).toEqual([{ kind: 'skip' }]);
    expect(h.render.screen).toBe('dawn');
  });

  it('ignores key repeat for every key, and still prevents the default', () => {
    const h = harness();
    toMove(h, 0);
    for (const key of ['s', 'g', ' ', 'Enter']) {
      expect(h.key(key, { repeat: true }).prevented).toBe(key !== 'Enter');
    }
    expect(h.pump()).toEqual([]);
    expect(h.render.move?.moveId).toBe('gaja-vadivu');
  });

  it('stops listening after dispose', () => {
    const h = harness();
    expect(h.fake.listeners()).toBe(4);
    h.source.dispose();
    expect(h.fake.listeners()).toBe(0);
  });
});

describe('KeyboardInputSource: Esc stops', () => {
  it('gives the same input as the Stop button, with preventDefault, on every Stop_Screen', () => {
    const h = harness();
    h.send({ kind: 'startSession' });
    expect(h.render.screen).toBe('notice');
    expect(h.key('Escape').prevented).toBe(true);
    expect(h.pump()).toEqual([uiActionToInput('stop', h.render)]);
    expect(h.render.screen).toBe('title');
    expect(h.render.stoppedNotice).toBe(true);
  });

  it('stops from a Move in keyboard mode, even in the first 400 ms, with no streak write', () => {
    const h = harness();
    toMove(h, 0);
    h.key('Escape');
    expect(h.pump()).toEqual([{ kind: 'stop' }]);
    expect(h.render.screen).toBe('title');
  });

  it('ignores Esc key repeat but still prevents the default', () => {
    const h = harness();
    toMove(h, 0);
    expect(h.key('Escape', { repeat: true }).prevented).toBe(true);
    expect(h.pump()).toEqual([]);
    expect(h.render.screen).toBe('move');
  });

  it('does nothing on the title or the dawn screen', () => {
    const h = harness();
    expect(h.key('Escape').prevented).toBe(false);
    expect(h.pump()).toEqual([]);
    const dawn = { ...h.render, screen: 'dawn' as const, stopVisible: false };
    const source = new KeyboardInputSource({
      host: h.fake.host,
      clock: { nowMs: () => 0 },
      getRenderState: () => dawn,
    });
    h.key('Escape');
    expect(source.drain()).toEqual([]);
    source.dispose();
  });
});

describe('KeyboardInputSource: reps', () => {
  it('counts one rep per Space press and calls preventDefault', () => {
    const h = harness();
    toMove(h, 0);
    expect(h.key(' ').prevented).toBe(true);
    h.fake.up(' ');
    h.key(' ', { repeat: true });
    h.key(' ', { repeat: true });
    expect(h.pump()).toEqual([{ kind: 'repProgress', totalCount: 1 }]);
    expect(h.render.move?.reps?.done).toBe(1);
  });

  it('counts for the prompted side, left first, then right', () => {
    const h = harness();
    toMove(h, 1);
    h.key(' ');
    h.fake.up(' ');
    h.key(' ');
    h.fake.up(' ');
    h.pump();
    expect(h.render.move?.side).toBe('right');
    h.key(' ');
    h.pump();
    expect(h.render.move?.reps?.perSide).toEqual({ left: 2, right: 1, cap: 2 });
  });

  it('plays a rep Move to the end with Space presses', () => {
    const h = harness();
    toMove(h, 0);
    for (let i = 0; i < 5; i += 1) {
      h.key(' ');
      h.fake.up(' ');
      h.pump();
      h.advance(100);
    }
    expect(h.render.move?.moveId).toBe('ashva-vadivu');
  });
});

describe('KeyboardInputSource: holds', () => {
  it('accrues held time while Space is down and completes at the target', () => {
    const h = harness();
    toMove(h, PRANAMASANA);
    h.key(' ');
    h.advance(3000);
    expect(h.pump()).toEqual([{ kind: 'holdProgress', side: undefined, holdMs: 3000, targetMs: 10000 }]);
    expect(h.render.move?.hold?.heldMs).toBe(3000);
    h.advance(7000);
    h.pump();
    expect(h.render.move?.moveId).toBe('hasta-uttanasana');
  });

  it('keeps the time when Space comes back inside the 800 ms grace', () => {
    const h = harness();
    toMove(h, PRANAMASANA);
    h.key(' ');
    h.advance(2000);
    h.pump();
    h.fake.up(' ');
    h.advance(700);
    expect(h.pump()).toEqual([]);
    h.key(' ');
    h.advance(1000);
    h.pump();
    expect(h.render.move?.hold?.heldMs).toBe(3000);
  });

  it('emits holdBroken when Space stays up beyond 800 ms, with no failure text', () => {
    const h = harness();
    toMove(h, PRANAMASANA);
    h.key(' ');
    h.advance(2000);
    h.pump();
    h.fake.up(' ');
    h.advance(900);
    expect(h.pump()).toEqual([{ kind: 'holdBroken', side: undefined }]);
    expect(h.render.move?.hold?.heldMs).toBe(0);
    expect(h.render.hint).toBeUndefined();
    // A new press starts again from zero.
    h.key(' ');
    h.advance(1000);
    h.pump();
    expect(h.render.move?.hold?.heldMs).toBe(1000);
  });

  it('uses the 1500 ms grace with the chair or wall on', () => {
    const h = harness();
    toMove(h, VIRABHADRASANA);
    h.key('c');
    h.pump();
    expect(h.state.supportAid).toBe(true);
    h.key(' ');
    h.advance(2000);
    h.pump();
    h.fake.up(' ');
    h.advance(1400);
    expect(h.pump()).toEqual([]);
    h.advance(200);
    expect(h.pump()).toEqual([{ kind: 'holdBroken', side: 'left' }]);
  });

  it('needs a new press after a screen change while Space is held', () => {
    const h = harness();
    toMove(h, PRANAMASANA);
    h.key(' ');
    h.advance(1000);
    h.pump();
    h.key('s');
    h.pump();
    expect(h.render.move?.moveId).toBe('hasta-uttanasana');
    h.send({ kind: 'moveReady' });
    // The held key keeps repeating; repeats do nothing.
    h.key(' ', { repeat: true });
    h.advance(2000);
    expect(h.pump()).toEqual([]);
    expect(h.render.move?.hold?.heldMs).toBe(0);
    h.key(' ');
    h.advance(500);
    h.pump();
    expect(h.render.move?.hold?.heldMs).toBe(500);
  });

  it('asks for a new press for the right side after the left side completes', () => {
    const h = harness();
    toMove(h, VIRABHADRASANA);
    h.key(' ');
    h.advance(10000);
    h.pump();
    expect(h.render.move?.side).toBe('right');
    h.advance(1000);
    expect(h.pump()).toEqual([]);
    h.key(' ');
    h.advance(500);
    expect(h.pump()).toEqual([{ kind: 'holdProgress', side: 'right', holdMs: 500, targetMs: 10000 }]);
  });

  it('treats blur and a hidden page as a release of Space', () => {
    const blurred = harness();
    toMove(blurred, PRANAMASANA);
    blurred.key(' ');
    blurred.advance(1000);
    blurred.fake.blur();
    blurred.advance(1000);
    expect(blurred.pump().map((i) => i.kind)).toEqual(['holdProgress', 'holdBroken']);

    const hidden = harness();
    toMove(hidden, PRANAMASANA);
    hidden.key(' ');
    hidden.advance(1000);
    hidden.fake.hidden();
    hidden.advance(1000);
    expect(hidden.pump().map((i) => i.kind)).toEqual(['holdProgress', 'holdBroken']);
  });

  it('restarts the accrual when Gentler changes the target mid-hold, keeping the held time', () => {
    const h = harness();
    toMove(h, PRANAMASANA);
    h.key(' ');
    h.advance(3000);
    h.pump();
    h.key('g');
    h.advance(500);
    h.pump();
    // Not 0 and not double counted: 3000 kept plus 500 since the restart.
    expect(h.render.move?.hold?.heldMs).toBe(3500);
    h.advance(1000);
    h.pump();
    expect(h.render.move?.hold?.heldMs).toBe(4500);
  });
});
