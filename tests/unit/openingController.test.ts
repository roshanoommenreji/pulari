import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GHOST_FADE_MS,
  GHOST_FADE_MS_REDUCED,
  OPENING_INPUT_GUARD_MS,
  OPENING_TOTAL_MS,
  SHORT_OPENING_TOTAL_MS,
  storySchedule,
  typedChars,
} from '../../src/game/storyOpening';
import { STORY_LINES } from '../../src/session/texts';
import { OpeningController } from '../../src/ui/openingController';
import type { OpeningKeyEvent, OpeningOptions } from '../../src/ui/openingController';

/** The real schedule and `typedChars`, with a fake clock, keys, view, scene, speech and sound. */
function setup(opts: { short?: boolean; reduced?: boolean; canSpeak?: boolean; noSpeech?: boolean } = {}) {
  let now = 5000;
  let reduced = opts.reduced ?? false;
  let canSpeak = opts.canSpeak ?? true;
  const listeners = new Set<(e: OpeningKeyEvent) => void>();
  const events: string[] = [];
  const subtitles: Array<{ visible: string; full: string }> = [];
  let handlers: { onSkip: () => void; onStop: () => void } | undefined;
  let destroyed = 0;
  const options: OpeningOptions = {
    slots: storySchedule(opts.short ?? false),
    now: () => now,
    reducedMotion: () => reduced,
    typedChars,
    guardMs: OPENING_INPUT_GUARD_MS,
    ghostFadeMs: GHOST_FADE_MS,
    ghostFadeMsReduced: GHOST_FADE_MS_REDUCED,
    onKeyDown: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    createView: (h) => {
      handlers = h;
      return {
        setSubtitle: (visible, full) => void subtitles.push({ visible, full }),
        destroy: () => void (destroyed += 1),
      };
    },
    scene: {
      hideGhosts: () => void events.push('hide'),
      fadeInGhost: (g, ms) => void events.push(`fade:${g}:${ms}`),
      endGhosts: () => void events.push('endGhosts'),
    },
    ...(opts.noSpeech === true
      ? {}
      : {
          speech: {
            canSpeak: () => canSpeak,
            say: (text: string, rate: number, pitch: number) => void events.push(`say:${rate}:${pitch}:${text}`),
            cancel: () => void events.push('cancel'),
          },
        }),
    playDrone: () => void events.push('drone'),
    onDone: (reason) => void events.push(`done:${reason}`),
    onStop: () => void events.push('stop'),
  };
  const controller = new OpeningController(options);
  const key = (k: string, extra: Partial<OpeningKeyEvent> = {}): { prevented: boolean } => {
    const state = { prevented: false };
    for (const l of [...listeners]) l({ key: k, repeat: false, preventDefault: () => void (state.prevented = true), ...extra });
    return state;
  };
  const advance = (ms: number): void => {
    now += ms;
    controller.update();
  };
  const last = (): { visible: string; full: string } => subtitles[subtitles.length - 1]!;
  return {
    controller,
    events,
    subtitles,
    key,
    advance,
    last,
    setReduced: (r: boolean) => void (reduced = r),
    setCanSpeak: (c: boolean) => void (canSpeak = c),
    handlers: () => handlers!,
    destroyed: () => destroyed,
    listeners,
  };
}

describe('OpeningController: Subtitle by slot', () => {
  it('shows each Story_Line in its fixed slot and types it within the first 60%', () => {
    const t = setup();
    const slots = storySchedule(false);
    expect(t.last().full).toBe(STORY_LINES[0]);
    expect(t.last().visible).toBe('');
    let at = 0;
    for (const slot of slots) {
      const text = STORY_LINES[slot.line - 1]!;
      // Just inside the slot: its line is the one shown, and it has started typing or is empty.
      t.advance(slot.startMs + 1 - at);
      at = slot.startMs + 1;
      expect(t.last().full).toBe(text);
      expect(text.startsWith(t.last().visible)).toBe(true);
      // Past the typing window: the whole line.
      t.advance(0.61 * slot.durationMs - 1);
      at += 0.61 * slot.durationMs - 1;
      if (at < slot.startMs + slot.durationMs) expect(t.last().visible).toBe(text);
    }
  });

  it('types in letter by letter, never faster than the slot and whole by 60%', () => {
    const t = setup();
    const text = STORY_LINES[0]!;
    t.advance(0.3 * 4286);
    const half = t.last().visible.length;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(text.length);
    t.advance(0.31 * 4286);
    expect(t.last().visible).toBe(text);
    // The line then stays until the next one starts.
    t.advance(0.3 * 4286);
    expect(t.last().visible).toBe(text);
  });

  it('follows the clock alone: the pace is the same with no speech engine', () => {
    const withSpeech = setup();
    const silent = setup({ noSpeech: true });
    for (const ms of [1000, 3000, 5000, 9000]) {
      withSpeech.advance(ms);
      silent.advance(ms);
      expect(silent.last()).toEqual(withSpeech.last());
    }
  });

  it('runs the short opening with lines 1, 5 and 7 only', () => {
    const t = setup({ short: true });
    const seen = new Set<string>();
    for (let i = 0; i < 14; i += 1) {
      t.advance(1000);
      seen.add(t.last().full);
    }
    expect([...seen]).toEqual([STORY_LINES[0], STORY_LINES[4], STORY_LINES[6]]);
    expect(t.events).not.toContain('hide');
  });
});

describe('OpeningController: ghosts, drone and the end', () => {
  it('hides the ghosts at mount and fades each in as it is named (lines 2, 3, 4)', () => {
    const t = setup();
    expect(t.events[0]).toBe('hide');
    t.advance(4300);
    expect(t.events).toContain(`fade:yakshi:${GHOST_FADE_MS}`);
    expect(t.events.filter((e) => e.startsWith('fade:'))).toHaveLength(1);
    t.advance(4300);
    t.advance(4300);
    expect(t.events.filter((e) => e.startsWith('fade:'))).toEqual([
      `fade:yakshi:${GHOST_FADE_MS}`,
      `fade:odiyan:${GHOST_FADE_MS}`,
      `fade:chathan:${GHOST_FADE_MS}`,
    ]);
  });

  it('plays the drone once, at Story_Line 5', () => {
    const t = setup();
    t.advance(17143);
    expect(t.events).not.toContain('drone');
    t.advance(2);
    expect(t.events.filter((e) => e === 'drone')).toHaveLength(1);
    t.advance(4000);
    expect(t.events.filter((e) => e === 'drone')).toHaveLength(1);
  });

  it('ends by time at the total length, shows the mode choice (onDone) and puts the ghosts back', () => {
    const t = setup();
    t.advance(OPENING_TOTAL_MS - 1);
    expect(t.controller.isActive).toBe(true);
    t.advance(1);
    expect(t.controller.isActive).toBe(false);
    expect(t.events.slice(-2)).toEqual(['endGhosts', 'done:time']);
    expect(t.destroyed()).toBe(1);
    expect(t.listeners.size).toBe(0);
    // The last line is allowed to finish speaking.
    expect(t.events).not.toContain('cancel');
  });

  it('ends the short opening at 14 s', () => {
    const t = setup({ short: true });
    t.advance(SHORT_OPENING_TOTAL_MS);
    expect(t.events).toContain('done:time');
  });

  it('a long frame gap still fades every ghost named, but speaks and drums only the line it lands on', () => {
    const t = setup();
    t.advance(18000);
    expect(t.events.filter((e) => e.startsWith('fade:'))).toHaveLength(3);
    expect(t.events.filter((e) => e.startsWith('say:'))).toHaveLength(2);
    expect(t.events.filter((e) => e === 'drone')).toHaveLength(1);
  });
});

describe('OpeningController: the input guard, Skip and Stop', () => {
  it('ignores Enter and S for the first 400 ms, then Skip ends the opening and cancels speech', () => {
    const t = setup();
    t.key('Enter');
    t.key('s');
    t.key('S');
    expect(t.controller.isActive).toBe(true);
    t.advance(OPENING_INPUT_GUARD_MS - 1);
    t.key('Enter');
    expect(t.controller.isActive).toBe(true);
    t.advance(1);
    t.key('Enter');
    expect(t.controller.isActive).toBe(false);
    expect(t.events.slice(-3)).toEqual(['cancel', 'endGhosts', 'done:skip']);
  });

  it.each(['Enter', 's', 'S'])('%s skips after the guard', (k) => {
    const t = setup();
    t.advance(OPENING_INPUT_GUARD_MS);
    t.key(k);
    expect(t.events).toContain('done:skip');
    expect(t.events).not.toContain('stop');
  });

  it('ignores a held key (repeat) and keys with a modifier', () => {
    const t = setup();
    t.advance(1000);
    t.key('Enter', { repeat: true });
    t.key('s', { ctrlKey: true });
    expect(t.controller.isActive).toBe(true);
  });

  it('the Skip button skips at once, with no guard', () => {
    const t = setup();
    t.handlers().onSkip();
    expect(t.events.slice(-3)).toEqual(['cancel', 'endGhosts', 'done:skip']);
  });

  it('Esc stops at once, even inside the guard, forwards the stop and cancels speech', () => {
    const t = setup();
    t.key('Escape');
    expect(t.controller.isActive).toBe(false);
    expect(t.events.slice(-3)).toEqual(['cancel', 'endGhosts', 'stop']);
    expect(t.events.some((e) => e.startsWith('done:'))).toBe(false);
  });

  it('the Stop button stops, and only once', () => {
    const t = setup();
    t.handlers().onStop();
    t.handlers().onStop();
    t.key('Escape');
    expect(t.events.filter((e) => e === 'stop')).toHaveLength(1);
  });

  it('after the end, later updates and keys do nothing', () => {
    const t = setup();
    t.advance(1000);
    t.handlers().onSkip();
    const n = t.events.length;
    t.advance(30000);
    t.key('Enter');
    expect(t.events).toHaveLength(n);
  });

  it('dispose (the session left the mode choice) cancels speech and sends neither done nor stop', () => {
    const t = setup();
    t.controller.dispose();
    expect(t.events.slice(-2)).toEqual(['cancel', 'endGhosts']);
    expect(t.events.some((e) => e === 'stop' || e.startsWith('done:'))).toBe(false);
  });
});

describe('OpeningController: speech', () => {
  it('speaks each Story_Line at its slot start with rate 0.9 and pitch 0.85', () => {
    const t = setup();
    expect(t.events.filter((e) => e.startsWith('say:'))).toEqual([`say:0.9:0.85:${STORY_LINES[0]}`]);
    for (let i = 0; i < 6; i += 1) t.advance(4287);
    const said = t.events.filter((e) => e.startsWith('say:'));
    expect(said).toHaveLength(7);
    STORY_LINES.forEach((line, i) => expect(said[i]).toBe(`say:0.9:0.85:${line}`));
  });

  it('speaks nothing when muted or without a Local_Voice, and the Subtitles are unchanged', () => {
    const speaking = setup();
    const mute = setup({ canSpeak: false });
    const none = setup({ noSpeech: true });
    for (const t of [speaking, mute, none]) for (let i = 0; i < 10; i += 1) t.advance(2500);
    expect(mute.events.filter((e) => e.startsWith('say:'))).toEqual([]);
    expect(none.events.filter((e) => e.startsWith('say:'))).toEqual([]);
    expect(mute.subtitles).toEqual(speaking.subtitles);
    expect(none.subtitles).toEqual(speaking.subtitles);
  });

  it('the Mute button works during the opening: unmuting speaks from the next slot', () => {
    const t = setup({ canSpeak: false });
    t.advance(4287);
    expect(t.events.filter((e) => e.startsWith('say:'))).toEqual([]);
    t.setCanSpeak(true);
    t.advance(4287);
    expect(t.events.filter((e) => e.startsWith('say:'))).toEqual([`say:0.9:0.85:${STORY_LINES[2]}`]);
  });
});

describe('OpeningController: Reduced_Motion', () => {
  it('shows each Subtitle whole at the start of its slot and fades the ghosts over 3 s', () => {
    const t = setup({ reduced: true });
    expect(t.last().visible).toBe(STORY_LINES[0]);
    t.advance(4287);
    expect(t.last().visible).toBe(STORY_LINES[1]);
    expect(t.events).toContain(`fade:yakshi:${GHOST_FADE_MS_REDUCED}`);
  });

  it('is read at each update, so turning it on mid-line shows the whole line', () => {
    const t = setup();
    t.advance(500);
    expect(t.last().visible.length).toBeLessThan(STORY_LINES[0]!.length);
    t.setReduced(true);
    t.advance(1);
    expect(t.last().visible).toBe(STORY_LINES[0]);
  });
});

describe('the opening requests no camera (R2.2)', () => {
  it('the controller and view name no camera, pose or media API, and the only session input they can send is stop', () => {
    for (const file of ['src/ui/openingController.ts', 'src/ui/openingView.ts']) {
      const code = readFileSync(file, 'utf8');
      expect(code, file).not.toMatch(/getUserMedia|mediaDevices|mediapipe|poseAdapter|chooseCamera|chooseMode|cameraSetup/i);
    }
    // The composition root's mount block forwards only the existing stop action.
    const main = readFileSync('src/main.ts', 'utf8');
    const block = main.slice(main.indexOf('const buildOpening'), main.indexOf('new OpeningMount('));
    expect(block).toContain("dispatchUiAction('stop')");
    expect(block).not.toMatch(/chooseCamera|chooseKeyboard|createCameraPoseSource|adapter\.start/);
  });

  it('the mode choice is untouched: Skip and the end only call onDone, never a mode input', () => {
    const t = setup();
    t.handlers().onSkip();
    expect(t.events.filter((e) => /camera|media|mode/i.test(e))).toEqual([]);
  });
});
