import { describe, expect, it } from 'vitest';
import type { MoveId } from '../detector';
import type { MoveRender, MoveRenderSubState, RenderScreen, RenderState } from './renderState';
import { ROUTINE } from './routine';
import {
  BREATH_HEADLINE,
  BREATH_LINE,
  CALIBRATING_LINE,
  CAMERA_LOADING_NOTE,
  CAMERA_STARTING,
  DAWN_COME_BACK,
  DAWN_HEADLINE,
  GET_READY_LINE,
  HINT_CAMERA_STOPPED,
  HINT_TEXTS,
  INTRO_TEXTS,
  NOTICE_LINES,
  REST_WELL,
  shortMoveName,
  targetLine,
} from './texts';
import { toViewModel } from './viewModel';
import type { OverlayViewModel } from './viewModel';

const STORY = {
  sunHeight: 0,
  ghosts: [
    { id: 'yakshi', presence: 1 },
    { id: 'odiyan', presence: 1 },
    { id: 'chathan', presence: 1 },
  ],
  phase: 'kalari',
} as const;

const STOP_SCREENS: ReadonlyArray<RenderScreen> = [
  'notice',
  'modeChoice',
  'cameraSetup',
  'framing',
  'calibrating',
  'move',
  'breath',
];

function render(screen: RenderScreen, patch: Partial<RenderState> = {}): RenderState {
  return {
    screen,
    mode: 'keyboard',
    story: STORY,
    gentler: false,
    supportAid: false,
    move: undefined,
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: STOP_SCREENS.includes(screen),
    stoppedNotice: false,
    ...patch,
  };
}

function moveRender(moveId: MoveId, subState: MoveRenderSubState, patch: Partial<MoveRender> = {}): MoveRender {
  const index = ROUTINE.findIndex((r) => r.moveId === moveId);
  const item = ROUTINE[index];
  if (item === undefined) throw new Error('unknown move');
  return {
    moveId,
    displayName: INTRO_TEXTS[moveId].displayName,
    position: { index, of: ROUTINE.length },
    subState,
    side: undefined,
    progressFraction: 0,
    reps: undefined,
    hold: undefined,
    introCountdownS: subState === 'intro' ? 8 : undefined,
    getReadyCountdownS: undefined,
    movingOnCountdownS: subState === 'offer' ? 10 : undefined,
    showSupportToggle: item.balance,
    ...patch,
  };
}

function moveScreen(
  moveId: MoveId,
  subState: MoveRenderSubState,
  patch: Partial<MoveRender> = {},
  top: Partial<RenderState> = {},
): OverlayViewModel {
  return toViewModel(render('move', { move: moveRender(moveId, subState, patch), ...top }));
}

const ids = (vm: OverlayViewModel): string[] => vm.buttons.map((b) => b.id);
const labels = (vm: OverlayViewModel): string[] => vm.buttons.map((b) => b.label);

describe('title, notice, mode choice', () => {
  it('title: Pulari and Begin; REST_WELL only after Stop; no Stop', () => {
    const vm = toViewModel(render('title'));
    expect(vm.headline).toBe('Pulari');
    expect(labels(vm)).toEqual(['Begin']);
    expect(vm.lines).toEqual([]);
    expect(vm.stopVisible).toBe(false);
    expect(ids(vm)).not.toContain('stop');

    const after = toViewModel(render('title', { stoppedNotice: true }));
    expect(after.lines).toEqual([REST_WELL]);
    expect(labels(after)).toEqual(['Begin']);
  });

  it('notice: the four exact lines and I understand', () => {
    const vm = toViewModel(render('notice'));
    expect(vm.lines).toEqual([...NOTICE_LINES]);
    expect(vm.lines[3]).toBe(
      'Every move has a gentler option, and you can skip any move at any time. The sun still rises.',
    );
    expect(vm.lines[0]).toBe('Not medical advice. Stop if anything hurts.');
    expect(vm.lines[1]).toBe('Pose tracking runs on this device. No video leaves your browser.');
    expect(labels(vm)).toEqual(['I understand', 'Stop']);
  });

  it('mode choice: both buttons, none emphasised without an offer', () => {
    const vm = toViewModel(render('modeChoice'));
    expect(labels(vm)).toEqual(['Play with camera', 'Play with keyboard', 'Stop']);
    expect(vm.buttons.some((b) => b.emphasised)).toBe(false);
    expect(vm.lines).toEqual([]);
  });

  it.each([
    ['camera-denied', 'No camera access. You can still play with the keyboard.'],
    ['model-load-failed', 'The camera could not start. You can still play with the keyboard.'],
    ['calibration-failed', 'We could not see your starting position. You can still play with the keyboard.'],
    ['camera-lost', 'The camera stopped. You can keep going with the keyboard.'],
  ] as const)('keyboard offer after %s', (reason, line) => {
    const vm = toViewModel(render('modeChoice', { offerKeyboard: { reason } }));
    expect(vm.lines).toEqual([line]);
    const keyboard = vm.buttons.find((b) => b.id === 'chooseKeyboard');
    expect(keyboard?.emphasised).toBe(true);
    expect(vm.buttons.find((b) => b.id === 'chooseCamera')?.emphasised).toBe(false);
  });
});

describe('camera setup, framing, calibrating', () => {
  it('camera setup: starting line, loading note below it, keyboard button, Stop (R4.10, R4.14)', () => {
    const vm = toViewModel(render('cameraSetup', { mode: 'camera' }));
    expect(vm.lines).toEqual([CAMERA_STARTING, CAMERA_LOADING_NOTE]);
    expect(vm.lines[1]).toBe('Loading the pose tracker. The first time can take a minute.');
    expect(labels(vm)).toEqual(['Play with keyboard', 'Stop']);
  });

  it('shows the loading note on the camera setup screen only', () => {
    for (const s of ['title', 'notice', 'modeChoice', 'framing', 'calibrating', 'breath', 'dawn'] as const) {
      expect(toViewModel(render(s)).lines).not.toContain(CAMERA_LOADING_NOTE);
    }
  });

  it('framing shows the framing hint and the keyboard button', () => {
    const hint = { kind: 'body-not-in-view', text: HINT_TEXTS['body-not-in-view'] } as const;
    const vm = toViewModel(render('framing', { mode: 'camera', hint }));
    expect(vm.hint).toBe(HINT_TEXTS['body-not-in-view']);
    expect(ids(vm)).toEqual(['chooseKeyboard', 'stop']);
    expect(vm.skipVisible).toBe(false);
  });

  it('calibrating keeps the line and shows no failure message', () => {
    const vm = toViewModel(render('calibrating', { mode: 'camera' }));
    expect(vm.lines).toEqual([CALIBRATING_LINE]);
    expect(vm.hint).toBeUndefined();
    expect(ids(vm)).toEqual(['chooseKeyboard', 'stop']);
  });
});

describe('intro cards', () => {
  it.each(ROUTINE.map((r) => [r.moveId] as const))('%s: name, instruction, target, gentler line, countdown, buttons', (id) => {
    const vm = moveScreen(id, 'intro');
    const text = INTRO_TEXTS[id];
    expect(vm.headline).toBe(text.displayName);
    expect(vm.lines).toEqual([text.instruction, targetLine(id, false), text.gentler]);
    expect(vm.countdown).toEqual({ label: 'Starting in 8 s', seconds: 8 });
    expect(vm.buttons.find((b) => b.id === 'ready')?.label).toBe("I'm ready");
    expect(vm.buttons.find((b) => b.id === 'gentler')?.label).toBe('Gentler');
    expect(vm.skipVisible).toBe(true);
    expect(ids(vm)).toContain('stop');
  });

  it('shows the gentler target line when Gentler is on', () => {
    const vm = moveScreen('gaja-vadivu', 'intro', {}, { gentler: true });
    expect(vm.lines[1]).toBe('3 reps');
  });

  it('Gentler is pressed on the intro when on, not pressed when off', () => {
    const on = moveScreen('pranamasana', 'intro', {}, { gentler: true });
    const off = moveScreen('pranamasana', 'intro');
    expect(on.buttons.find((b) => b.id === 'gentler')?.pressed).toBe(true);
    expect(off.buttons.find((b) => b.id === 'gentler')?.pressed).toBe(false);
  });

  it('the countdown counts down', () => {
    const labelsSeen = [8, 7, 3, 1].map((s) => moveScreen('pranamasana', 'intro', { introCountdownS: s }).countdown?.label);
    expect(labelsSeen).toEqual(['Starting in 8 s', 'Starting in 7 s', 'Starting in 3 s', 'Starting in 1 s']);
  });

  it('shows the camera-stopped hint on the intro', () => {
    const vm = moveScreen('gaja-vadivu', 'intro', {}, { hint: { kind: 'camera-stopped', text: HINT_CAMERA_STOPPED } });
    expect(vm.hint).toBe(HINT_CAMERA_STOPPED);
  });
});

describe('get-ready and recalibrating', () => {
  it.each(['getReady', 'recalibrating'] as const)('%s shows the get-ready line', (sub) => {
    const vm = moveScreen('side-dodge', sub, {}, { mode: 'camera' });
    expect(vm.lines).toEqual([GET_READY_LINE]);
    expect(vm.countdown).toBeUndefined();
    expect(vm.skipVisible).toBe(true);
  });
});

describe('hint banner and hud', () => {
  it('shows the hint text alongside Skip', () => {
    const hint = { kind: 'keep-feet-grounded', text: HINT_TEXTS['keep-feet-grounded'] } as const;
    const vm = moveScreen('side-dodge', 'hinted', {}, { hint });
    expect(vm.hint).toBe(HINT_TEXTS['keep-feet-grounded']);
    expect(ids(vm)).toContain('skip');
  });

  it('rep hud shows "2/5" with a screen-reader text that keeps "2 of 5 reps counted"', () => {
    const vm = moveScreen('gaja-vadivu', 'playing', { reps: { done: 2, target: 5 } });
    expect(vm.hud?.countText).toBe('2/5');
    expect(vm.hud?.fillFraction).toBeCloseTo(0.4);
    expect(vm.hud?.srText).toBe('2 of 5 reps counted');
    expect(vm.lines).toEqual([]);
  });

  it('sided rep hud shows each side and names the prompted side', () => {
    const vm = moveScreen('ashva-vadivu', 'playing', {
      side: 'right',
      reps: { done: 3, target: 4, perSide: { left: 2, right: 1, cap: 2 } },
    });
    expect(vm.hud?.countText).toBe('3/4');
    expect(vm.lines).toEqual(['Right side now (left 2, right 1)']);
  });

  it('hold hud fill equals held over target, and clamps', () => {
    const vm = moveScreen('pranamasana', 'playing', { hold: { heldMs: 4200, targetMs: 10000 } });
    expect(vm.hud?.fillFraction).toBeCloseTo(0.42);
    expect(vm.hud?.countText).toBe('4/10 s');
    expect(vm.hud?.srText).toBe('Held 4 of 10 seconds');
    const over = moveScreen('pranamasana', 'playing', { hold: { heldMs: 99000, targetMs: 10000 } });
    expect(over.hud?.fillFraction).toBe(1);
  });

  it('no hud on the intro, get-ready, breath, dawn', () => {
    expect(moveScreen('gaja-vadivu', 'intro').hud).toBeUndefined();
    expect(moveScreen('gaja-vadivu', 'getReady').hud).toBeUndefined();
    expect(toViewModel(render('breath', { breath: { remainingS: 30, progressFraction: 0.5 } })).hud).toBeUndefined();
    expect(toViewModel(render('dawn', { streak: { days: 1 } })).hud).toBeUndefined();
  });
});

const COMPACT: ReadonlyArray<MoveRenderSubState> = ['getReady', 'recalibrating', 'playing', 'hinted', 'offer'];

describe('short Move name in the compact steps (R12.9)', () => {
  it('shows the short name on every compact step and the full name on the intro', () => {
    for (const r of ROUTINE) {
      const full = INTRO_TEXTS[r.moveId].displayName;
      const short = shortMoveName(full);
      expect(moveScreen(r.moveId, 'intro').headline).toBe(full);
      for (const s of COMPACT) {
        const vm = moveScreen(r.moveId, s);
        // The offer shows no name (R10.8, R12.9); the other steps use the headline.
        if (s === 'offer') expect(vm.headline).toBe('No rush.');
        else expect(vm.headline).toBe(short);
        expect([vm.headline, ...vm.lines].join(' ')).not.toContain('(');
      }
    }
  });

  it('gives "Gaja vadivu" for "Gaja vadivu (elephant squat)"', () => {
    expect(moveScreen('gaja-vadivu', 'playing').headline).toBe('Gaja vadivu');
  });
});

describe('one side line (R12.8, R7.5, R7.12, D69)', () => {
  const SIDED = ROUTINE.filter((r) => r.sides.length > 0);
  const isSideLine = (l: string): boolean => /^(Left|Right) side now\b/.test(l);
  const STEPS: ReadonlyArray<MoveRenderSubState> = ['playing', 'hinted'];

  it.each(SIDED.map((r) => [r.moveId] as const))('%s shows exactly one side line, before and after the first side', (id) => {
    const isHold = ROUTINE.find((r) => r.moveId === id)?.kind === 'hold';
    for (const side of ['left', 'right'] as const) {
      for (const s of STEPS) {
        const patch: Partial<MoveRender> = isHold
          ? { side, hold: { heldMs: 3000, targetMs: 10000 } }
          : { side, reps: { done: 2, target: 4, perSide: { left: side === 'right' ? 2 : 1, right: 0, cap: 2 } } };
        const vm = moveScreen(id, s, patch);
        const all = [vm.headline, ...vm.lines, vm.hint ?? '', vm.hud?.countText ?? ''];
        const name = side === 'left' ? 'Left' : 'Right';
        const expected = isHold ? `${name} side now` : `${name} side now (left ${side === 'right' ? 2 : 1}, right 0)`;
        expect(vm.lines.filter(isSideLine)).toEqual([expected]);
        expect(all.filter((t) => /\bleft \d\b/i.test(t) && !isSideLine(t))).toEqual([]);
        // No other text that names the side to use.
        expect(all.filter((t) => /\bnow the\b|\bother side\b/i.test(t))).toEqual([]);
        expect(vm.hint).toBeUndefined();
      }
    }
  });

  it('a Move with no sides shows no side line', () => {
    for (const r of ROUTINE.filter((x) => x.sides.length === 0)) {
      for (const s of STEPS) {
        const vm = moveScreen(r.moveId, s, { reps: { done: 1, target: 5 } });
        expect(vm.lines.some(isSideLine)).toBe(false);
      }
    }
  });
});

describe('a hint replaces the name and the side line (R12.8, R12.9, R24.11)', () => {
  const hint = { kind: 'keep-feet-grounded', text: HINT_TEXTS['keep-feet-grounded'] } as const;

  it('shows the hint and no name and no side line on a sided rep Move', () => {
    const vm = moveScreen(
      'ashva-vadivu',
      'hinted',
      { side: 'right', reps: { done: 2, target: 4, perSide: { left: 2, right: 0, cap: 2 } } },
      { hint },
    );
    expect(vm.hint).toBe(HINT_TEXTS['keep-feet-grounded']);
    expect(vm.headline).toBe('');
    expect(vm.lines).toEqual([]);
    expect(ids(vm)).toContain('skip');
    expect(vm.hud?.countText).toBe('2/4');
  });

  it('shows the hint and no name and no side line on a sided hold', () => {
    const vm = moveScreen(
      'vrikshasana',
      'hinted',
      { side: 'left', hold: { heldMs: 2000, targetMs: 10000 } },
      { hint: { kind: 'foot-near-knee', text: HINT_TEXTS['foot-near-knee'] } },
    );
    expect(vm.headline).toBe('');
    expect(vm.lines).toEqual([]);
    expect(labels(vm)).toEqual(['Chair or wall', 'Skip', 'Stop']);
  });

  it('shows the name again once the hint clears', () => {
    const vm = moveScreen('vrikshasana', 'playing', { side: 'left', hold: { heldMs: 2000, targetMs: 10000 } });
    expect(vm.headline).toBe('Vrikshasana');
    expect(vm.lines).toEqual(['Left side now']);
  });

  it('shows no name on a get-ready step while a hint shows', () => {
    const vm = moveScreen('side-dodge', 'getReady', {}, { hint });
    expect(vm.headline).toBe('');
    expect(vm.hint).toBe(HINT_TEXTS['keep-feet-grounded']);
    // The hint also replaces the get-ready line; the buttons stay (R24.20).
    expect(vm.lines).toEqual([]);
    expect(ids(vm)).toEqual(['skip', 'stop']);
  });

  it.each(['getReady', 'recalibrating'] as const)('%s with a hint keeps the buttons and shows the get-ready line again without it', (s) => {
    const withHint = moveScreen('vrikshasana', s, {}, { hint });
    expect(withHint.lines).toEqual([]);
    expect(ids(withHint)).toEqual(['toggleSupportAid', 'skip', 'stop']);
    expect(moveScreen('vrikshasana', s).lines).toEqual([GET_READY_LINE]);
  });

  it('the Intro_Card hint replaces the gentler line and keeps the Gentler button and the countdown (R24.20)', () => {
    const plain = moveScreen('vrikshasana', 'intro');
    const vm = moveScreen('vrikshasana', 'intro', {}, { hint });
    expect(plain.lines).toHaveLength(3);
    expect(vm.lines).toEqual(plain.lines.slice(0, 2));
    expect(vm.lines).not.toContain(INTRO_TEXTS.vrikshasana.gentler);
    expect(vm.hint).toBe(HINT_TEXTS['keep-feet-grounded']);
    expect(ids(vm)).toEqual(ids(plain));
    expect(ids(vm)).toContain('gentler');
    expect(vm.countdown).toEqual(plain.countdown);
  });
});

describe('the skip offer with a hint (R24.21)', () => {
  const hint = { kind: 'foot-near-knee', text: HINT_TEXTS['foot-near-knee'] } as const;

  it('replaces "No rush." with the hint, hides Gentler and keeps the countdown and the other buttons', () => {
    const vm = moveScreen('vrikshasana', 'offer', {}, { hint });
    expect(vm.headline).toBe('');
    expect(vm.hint).toBe('Rest your foot on your calf or inner thigh, not your knee.');
    expect(vm.countdown).toEqual({ label: 'Moving on in 10 s', seconds: 10 });
    expect(ids(vm)).toEqual(['toggleSupportAid', 'skip', 'stop']);
  });

  it('shows "No rush." and Gentler again with no hint', () => {
    const vm = moveScreen('vrikshasana', 'offer');
    expect(vm.headline).toBe('No rush.');
    expect(ids(vm)).toEqual(['gentler', 'toggleSupportAid', 'skip', 'stop']);
  });
});

describe('side line in its three forms (R12.8)', () => {
  it('sided rep Move: "<Side> side now (left L, right R)" with the raw counts, over-cap included', () => {
    const vm = moveScreen('side-dodge', 'playing', {
      side: 'right',
      reps: { done: 3, target: 4, perSide: { left: 3, right: 1, cap: 2 } },
    });
    expect(vm.lines).toEqual(['Right side now (left 3, right 1)']);
    expect(vm.hud?.countText).toBe('3/4');
  });

  it('sided hold: "<Side> side now"', () => {
    const vm = moveScreen('virabhadrasana-ii', 'playing', { side: 'right', hold: { heldMs: 7000, targetMs: 10000 } });
    expect(vm.lines).toEqual(['Right side now']);
    expect(vm.hud?.countText).toBe('7/10 s');
  });

  it('unsided Move: no side line', () => {
    expect(moveScreen('gaja-vadivu', 'playing', { reps: { done: 1, target: 5 } }).lines).toEqual([]);
    expect(moveScreen('pranamasana', 'playing', { hold: { heldMs: 1000, targetMs: 10000 } }).lines).toEqual([]);
  });
});

describe('layout of each screen (R24.6, R24.11, R24.12)', () => {
  it('is compact on the compact steps, intro on the Intro_Card and card elsewhere', () => {
    for (const s of COMPACT) expect(moveScreen('gaja-vadivu', s).layout).toBe('compact');
    expect(moveScreen('gaja-vadivu', 'intro').layout).toBe('intro');
    for (const s of ['title', 'notice', 'modeChoice', 'cameraSetup', 'framing', 'calibrating', 'breath', 'dawn'] as const) {
      expect(toViewModel(render(s)).layout).toBe('card');
    }
  });
});

describe('skip offer', () => {
  it('shows No rush., the countdown, Gentler and Skip, and no name and no side line (R10.8)', () => {
    const vm = moveScreen('gaja-vadivu', 'offer', { reps: { done: 0, target: 5 } });
    expect(vm.headline).toBe('No rush.');
    expect(vm.countdown).toEqual({ label: 'Moving on in 10 s', seconds: 10 });
    expect(labels(vm)).toEqual(['Gentler', 'Skip', 'Stop']);
    expect(vm.skipVisible).toBe(true);
    expect(vm.lines).toEqual([]);
    expect(vm.hud?.countText).toBe('0/5');
  });

  it('shows no side line in the offer of a sided Move', () => {
    const vm = moveScreen('ashva-vadivu', 'offer', {
      side: 'right',
      reps: { done: 2, target: 4, perSide: { left: 2, right: 0, cap: 2 } },
    });
    expect(vm.lines).toEqual([]);
    expect(vm.headline).toBe('No rush.');
  });

  it('counts down in whole seconds', () => {
    const seen = [10, 9, 1].map((s) => moveScreen('gaja-vadivu', 'offer', { movingOnCountdownS: s }).countdown?.label);
    expect(seen).toEqual(['Moving on in 10 s', 'Moving on in 9 s', 'Moving on in 1 s']);
  });

  it('omits Gentler when it is already on', () => {
    const vm = moveScreen('gaja-vadivu', 'offer', {}, { gentler: true });
    expect(ids(vm)).not.toContain('gentler');
    expect(labels(vm)).toContain('Skip');
    expect(labels(vm)).not.toContain('Skip now');
  });

  it('the offer has no blaming text', () => {
    const vm = moveScreen('gaja-vadivu', 'offer');
    const text = [vm.headline, ...vm.lines, ...labels(vm)].join(' ');
    expect(text).not.toMatch(/fail|miss|wrong|should|didn't/i);
  });
});

describe('chair or wall toggle', () => {
  const sub: MoveRenderSubState[] = ['intro', 'getReady', 'recalibrating', 'playing', 'hinted', 'offer'];

  it.each(sub)('is on both balance Moves at %s', (s) => {
    for (const id of ['virabhadrasana-ii', 'vrikshasana'] as const) {
      const vm = moveScreen(id, s);
      expect(vm.buttons.find((b) => b.id === 'toggleSupportAid')?.label).toBe('Chair or wall');
    }
  });

  it('is on no other Move at any step', () => {
    for (const r of ROUTINE.filter((x) => !x.balance)) {
      for (const s of sub) expect(ids(moveScreen(r.moveId, s))).not.toContain('toggleSupportAid');
    }
  });

  it('is pressed when the aid is on', () => {
    const on = moveScreen('vrikshasana', 'playing', {}, { supportAid: true });
    expect(on.buttons.find((b) => b.id === 'toggleSupportAid')?.pressed).toBe(true);
  });
});

describe('skip on every Move and in Breath', () => {
  it('skipVisible and a skip button on every Move step', () => {
    for (const r of ROUTINE) {
      for (const s of ['intro', 'getReady', 'recalibrating', 'playing', 'hinted', 'offer'] as const) {
        const vm = moveScreen(r.moveId, s);
        expect(vm.skipVisible).toBe(true);
        expect(ids(vm)).toContain('skip');
      }
    }
  });
});

describe('hands-free: no required click in camera mode between moves', () => {
  it('only the intro offers "I\'m ready", and it is optional (a countdown runs)', () => {
    for (const r of ROUTINE) {
      for (const s of ['getReady', 'recalibrating', 'playing', 'hinted', 'offer'] as const) {
        const vm = moveScreen(r.moveId, s, {}, { mode: 'camera' });
        expect(ids(vm)).not.toContain('ready');
        expect(ids(vm)).not.toContain('continue');
        expect(ids(vm)).not.toContain('acknowledge');
      }
      const intro = moveScreen(r.moveId, 'intro', {}, { mode: 'camera' });
      expect(intro.countdown).toBeDefined();
    }
  });

  it('framing and calibrating offer only the keyboard fallback and Stop', () => {
    for (const s of ['framing', 'calibrating'] as const) {
      expect(ids(toViewModel(render(s, { mode: 'camera' })))).toEqual(['chooseKeyboard', 'stop']);
    }
  });

  it('the skip offer runs on its own countdown', () => {
    expect(moveScreen('gaja-vadivu', 'offer', {}, { mode: 'camera' }).countdown?.seconds).toBe(10);
  });
});

describe('breath and dawn', () => {
  it('breath: headline, line, countdown, Skip, no hint even if one is set', () => {
    const vm = toViewModel(
      render('breath', {
        breath: { remainingS: 42, progressFraction: 0.3 },
        hint: { kind: 'camera-stopped', text: HINT_CAMERA_STOPPED },
      }),
    );
    expect(vm.headline).toBe(BREATH_HEADLINE);
    expect(vm.lines).toEqual([BREATH_LINE]);
    expect(vm.countdown).toEqual({ label: '42 s left', seconds: 42 });
    expect(vm.skipVisible).toBe(true);
    expect(vm.hint).toBeUndefined();
  });

  it.each([
    [1, 'Streak: 1 day'],
    [2, 'Streak: 2 days'],
  ])('dawn with %i day(s)', (days, line) => {
    const vm = toViewModel(
      render('dawn', { streak: { days }, hint: { kind: 'camera-stopped', text: HINT_CAMERA_STOPPED } }),
    );
    expect(vm.headline).toBe(DAWN_HEADLINE);
    expect(vm.lines).toEqual([line, DAWN_COME_BACK]);
    expect(labels(vm)).toEqual(['Continue']);
    expect(vm.hint).toBeUndefined();
    expect(vm.skipVisible).toBe(false);
  });
});

describe('Stop button', () => {
  it('is present on every Stop_Screen with the label Stop, absent on title and dawn', () => {
    for (const screen of STOP_SCREENS) {
      const base = screen === 'move' ? { move: moveRender('gaja-vadivu', 'playing') } : {};
      const vm = toViewModel(render(screen, base));
      expect(vm.stopVisible).toBe(true);
      expect(vm.buttons.filter((b) => b.id === 'stop').map((b) => b.label)).toEqual(['Stop']);
    }
    for (const screen of ['title', 'dawn'] as const) {
      const vm = toViewModel(render(screen));
      expect(vm.stopVisible).toBe(false);
      expect(ids(vm)).not.toContain('stop');
    }
  });
});

describe('purity and one screen', () => {
  it('same input gives equal output and the input is not changed', () => {
    const r = render('move', { move: moveRender('gaja-vadivu', 'intro') });
    const copy = JSON.stringify(r);
    expect(toViewModel(r)).toEqual(toViewModel(r));
    expect(JSON.stringify(r)).toBe(copy);
  });

  it('reports exactly the screen of the render state', () => {
    const screens: RenderScreen[] = ['title', 'notice', 'modeChoice', 'cameraSetup', 'framing', 'calibrating', 'breath', 'dawn'];
    for (const s of screens) expect(toViewModel(render(s)).screen).toBe(s);
  });
});

describe('calibration figure (haunted-ui-and-audio Requirement 11)', () => {
  it('is on the calibrating screen and on the get-ready and recalibrating steps', () => {
    expect(toViewModel(render('calibrating', { mode: 'camera' })).figure).toBe('calibration');
    expect(moveScreen('side-dodge', 'getReady', {}, { mode: 'camera' }).figure).toBe('calibration');
    expect(moveScreen('side-dodge', 'recalibrating', {}, { mode: 'camera' }).figure).toBe('calibration');
  });

  it('is gone when a hint replaces the get-ready line, and on every other screen', () => {
    const hinted = moveScreen('side-dodge', 'getReady', {}, {
      mode: 'camera',
      hint: { kind: 'too-close', text: HINT_TEXTS['too-close'] },
    });
    expect(hinted.figure).toBeUndefined();
    expect(moveScreen('side-dodge', 'intro').figure).toBeUndefined();
    expect(moveScreen('side-dodge', 'playing').figure).toBeUndefined();
    for (const screen of ['title', 'notice', 'modeChoice', 'cameraSetup', 'framing', 'breath', 'dawn'] as const) {
      expect(toViewModel(render(screen)).figure).toBeUndefined();
    }
  });
});
