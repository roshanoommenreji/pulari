import { describe, expect, it } from 'vitest';
import {
  GHOST_FADE_MS,
  GHOST_FADE_MS_REDUCED,
  OPENING_INPUT_GUARD_MS,
  OpeningGhostFades,
  ghostFadeAlpha,
  storySchedule,
  typedChars,
} from '../../src/game/storyOpening';
import { OpeningController } from '../../src/ui/openingController';
import type { OpeningKeyEvent } from '../../src/ui/openingController';
import { OpeningMount } from '../../src/ui/openingMount';

describe('OpeningGhostFades follows its injected clock', () => {
  it('has the alpha of ghostFadeAlpha for the clock time, with no scene frames advancing', () => {
    let now = 100000;
    const fades = new OpeningGhostFades(() => now);
    fades.hide(['yakshi', 'odiyan', 'chathan']);
    expect(fades.mul('yakshi')).toBe(0);
    const startMs = now;
    fades.fadeIn('yakshi', GHOST_FADE_MS);
    for (const dt of [0, 1, 300, 750, 1499, 1500, 4000]) {
      now = startMs + dt;
      expect(fades.mul('yakshi')).toBe(ghostFadeAlpha(dt, false));
      // Reading again at the same clock time gives the same value: only the clock advances a fade.
      expect(fades.mul('yakshi')).toBe(ghostFadeAlpha(dt, false));
    }
  });

  it('uses the reduced fade length when the cue asks for it, and holds the others hidden', () => {
    let now = 0;
    const fades = new OpeningGhostFades(() => now);
    fades.hide(['yakshi', 'odiyan']);
    now = 8000;
    fades.fadeIn('odiyan', GHOST_FADE_MS_REDUCED);
    now = 8000 + 1500;
    expect(fades.mul('odiyan')).toBe(ghostFadeAlpha(1500, true));
    expect(fades.mul('odiyan')).toBeCloseTo(0.5, 10);
    expect(fades.mul('yakshi')).toBe(0);
    expect(fades.mul('chathan')).toBe(1);
  });

  it('eases a ghost that is still hidden in at the end, and leaves full ghosts alone', () => {
    let now = 0;
    const fades = new OpeningGhostFades(() => now);
    fades.hide(['yakshi', 'odiyan']);
    fades.fadeIn('yakshi', GHOST_FADE_MS);
    now = 2000;
    fades.end(['yakshi', 'odiyan'], GHOST_FADE_MS);
    expect(fades.mul('yakshi')).toBe(1);
    expect(fades.mul('odiyan')).toBe(0);
    now = 2000 + GHOST_FADE_MS / 2;
    expect(fades.mul('odiyan')).toBeCloseTo(0.5, 10);
    now = 2000 + GHOST_FADE_MS;
    expect(fades.mul('odiyan')).toBe(1);
  });
});

/** The real OpeningMount and OpeningController, with a fake clock, keyboard and view (a counter stands for the body attribute). */
function setup(streakShort = false) {
  let now = 1000;
  let short = streakShort;
  const listeners = new Set<(e: OpeningKeyEvent) => void>();
  const log: string[] = [];
  const views: Array<{ subtitles: string[]; live: boolean }> = [];
  let attribute = 0;
  let stopped = 0;
  const mount = new OpeningMount(
    (ended) =>
      new OpeningController({
        slots: storySchedule(short),
        now: () => now,
        reducedMotion: () => false,
        typedChars,
        guardMs: OPENING_INPUT_GUARD_MS,
        ghostFadeMs: GHOST_FADE_MS,
        ghostFadeMsReduced: GHOST_FADE_MS_REDUCED,
        onKeyDown: (l) => {
          listeners.add(l);
          return () => listeners.delete(l);
        },
        createView: () => {
          const view = { subtitles: [] as string[], live: true };
          views.push(view);
          attribute += 1;
          return {
            setSubtitle: (visible: string) => {
              if (view.live) view.subtitles.push(visible);
            },
            destroy: () => {
              if (!view.live) return;
              view.live = false;
              attribute -= 1;
            },
          };
        },
        scene: {
          hideGhosts: () => void log.push('hide'),
          fadeInGhost: (g) => void log.push(`fade:${g}`),
          endGhosts: () => void log.push('endGhosts'),
        },
        playDrone: () => void log.push('drone'),
        onDone: () => ended(),
        onStop: () => {
          ended();
          stopped += 1;
          mount.onScreen('title');
        },
      }),
    'title',
  );
  const key = (k: string): void => {
    for (const l of [...listeners]) l({ key: k, repeat: false, preventDefault: () => undefined });
  };
  const advance = (ms: number): void => {
    now += ms;
    mount.update();
  };
  /** Title, Enter, notice, Enter, modeChoice. */
  const toModeChoice = (): void => {
    mount.onScreen('notice');
    mount.onScreen('modeChoice');
  };
  return {
    mount,
    key,
    advance,
    toModeChoice,
    views,
    log,
    listeners,
    attribute: () => attribute,
    stopped: () => stopped,
    setShort: (s: boolean) => void (short = s),
  };
}

describe('OpeningMount: at most one opening per notice acknowledgement', () => {
  it('mounts once when the same modeChoice is rendered again and again', () => {
    const t = setup();
    t.toModeChoice();
    expect(t.views).toHaveLength(1);
    for (let i = 0; i < 20; i += 1) {
      t.mount.onScreen('modeChoice');
      t.advance(100);
    }
    expect(t.views).toHaveLength(1);
    expect(t.listeners.size).toBe(1);
    expect(t.attribute()).toBe(1);
  });

  it('never remounts after Skip, however many more renders arrive, and clears everything', () => {
    const t = setup();
    t.toModeChoice();
    t.advance(OPENING_INPUT_GUARD_MS + 600);
    t.key('Enter');
    expect(t.mount.isActive).toBe(false);
    expect(t.attribute()).toBe(0);
    expect(t.listeners.size).toBe(0);
    const shown = t.views[0]!.subtitles.length;
    for (let i = 0; i < 30; i += 1) {
      t.mount.onScreen('modeChoice');
      t.advance(1000);
      t.key('Enter');
    }
    expect(t.views).toHaveLength(1);
    expect(t.views[0]!.subtitles).toHaveLength(shown);
    expect(t.attribute()).toBe(0);
    expect(t.listeners.size).toBe(0);
  });

  it('does not remount when a render shows notice again without the session returning to the title', () => {
    const t = setup();
    t.toModeChoice();
    t.advance(OPENING_INPUT_GUARD_MS + 10);
    t.key('Enter');
    t.mount.onScreen('notice');
    t.mount.onScreen('modeChoice');
    expect(t.views).toHaveLength(1);
  });

  it('after Stop returns to the title, a new session shows the opening again (full, then short)', () => {
    const t = setup(false);
    t.toModeChoice();
    expect(t.views).toHaveLength(1);
    expect(t.log.filter((l) => l.startsWith('hide'))).toHaveLength(1);
    t.advance(OPENING_INPUT_GUARD_MS + 10);
    t.key('Escape');
    expect(t.stopped()).toBe(1);
    expect(t.mount.isActive).toBe(false);
    expect(t.attribute()).toBe(0);
    expect(t.listeners.size).toBe(0);

    t.setShort(true);
    t.toModeChoice();
    expect(t.views).toHaveLength(2);
    expect(t.views[1]!.subtitles[0]).toBeDefined();
    expect(t.attribute()).toBe(1);
    // The short opening has no ghost cues: no second 'hide'.
    expect(t.log.filter((l) => l.startsWith('hide'))).toHaveLength(1);
    t.advance(OPENING_INPUT_GUARD_MS + 10);
    t.key('Enter');
    expect(t.attribute()).toBe(0);
  });

  it('removes the attribute and the listener when the session leaves the mode choice by another route', () => {
    const t = setup();
    t.toModeChoice();
    t.mount.onScreen('cameraSetup');
    expect(t.attribute()).toBe(0);
    expect(t.listeners.size).toBe(0);
    t.mount.onScreen('modeChoice');
    expect(t.views).toHaveLength(1);
  });

  it('ends by time exactly once and ignores later frames', () => {
    const t = setup();
    t.toModeChoice();
    t.advance(31000);
    expect(t.mount.isActive).toBe(false);
    expect(t.attribute()).toBe(0);
    const shown = t.views[0]!.subtitles.length;
    t.advance(5000);
    t.mount.onScreen('modeChoice');
    expect(t.views).toHaveLength(1);
    expect(t.views[0]!.subtitles).toHaveLength(shown);
  });

  it('a late ended callback from an old opening does not clear the current one', () => {
    const ends: Array<() => void> = [];
    let n = 0;
    const handles: Array<{ disposed: number }> = [];
    const mount = new OpeningMount((ended) => {
      ends.push(ended);
      const h = { disposed: 0 };
      handles.push(h);
      n += 1;
      return { update: () => undefined, dispose: () => void (h.disposed += 1) };
    }, 'title');
    mount.onScreen('notice');
    mount.onScreen('modeChoice');
    mount.onScreen('title');
    mount.onScreen('notice');
    mount.onScreen('modeChoice');
    expect(n).toBe(2);
    expect(handles[0]!.disposed).toBe(1);
    ends[0]!();
    expect(mount.isActive).toBe(true);
    ends[1]!();
    expect(mount.isActive).toBe(false);
  });
});
