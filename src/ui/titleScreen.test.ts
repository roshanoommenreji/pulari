import { describe, expect, it } from 'vitest';
import type { RenderScreen, RenderState } from '../session/renderState';
import { BEGIN_LABEL, REST_WELL, TITLE_HEADLINE, TITLE_HOOK, TITLE_MALAYALAM } from '../session/texts';
import { toViewModel } from '../session/viewModel';
import { planRegions } from './hudLayout';
import { displayViewModel, dockKindOf, structureKey } from './overlayLogic';
import { overlayCss } from './overlayStyles';
import { FONT_STACK } from './theme';

function render(screen: RenderScreen, stoppedNotice = false): RenderState {
  return {
    screen,
    mode: undefined,
    story: undefined as unknown as RenderState['story'],
    gentler: false,
    supportAid: false,
    move: undefined,
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: false,
    stoppedNotice,
  };
}

describe('the title screen view model', () => {
  it('shows the headline, the Malayalam word, the hook line and the Begin button, in a dock layout', () => {
    const view = displayViewModel(toViewModel(render('title')));
    expect(view.layout).toBe('dock');
    expect(view.headline).toBe(TITLE_HEADLINE);
    expect(view.lines).toEqual([TITLE_MALAYALAM, TITLE_HOOK]);
    expect(view.buttons.map((b) => b.label)).toEqual([BEGIN_LABEL]);
  });

  it('keeps REST_WELL and Begin while stoppedNotice is true', () => {
    const view = displayViewModel(toViewModel(render('title', true)));
    expect(view.lines).toEqual([TITLE_MALAYALAM, TITLE_HOOK, REST_WELL]);
    expect(view.buttons.map((b) => b.label)).toEqual([BEGIN_LABEL]);
  });

  it('puts the headline, the lines and the Begin label into the dock region plan', () => {
    const plan = planRegions(displayViewModel(toViewModel(render('title'))));
    expect(plan).toHaveLength(1);
    expect(plan[0]?.region).toBe('dock');
    expect(plan[0]?.blocks.map((b) => (b.kind === 'row' || b.kind === 'meterBar' ? '' : b.text))).toEqual([
      TITLE_HEADLINE,
      TITLE_MALAYALAM,
      TITLE_HOOK,
    ]);
    expect(plan[0]?.buttons).toEqual([BEGIN_LABEL]);
  });

  it('uses a system font stack with a Malayalam-capable font before the generic fallback, and no web font', () => {
    expect(FONT_STACK).toContain('"Nirmala UI"');
    expect(FONT_STACK).toContain('"Noto Sans Malayalam"');
    expect(FONT_STACK.endsWith('sans-serif')).toBe(true);
    expect(overlayCss()).not.toMatch(/@font-face|@import|url\(/);
  });
});

describe('the Dock_Panel is chosen for the title, breath and dawn screens', () => {
  it.each([
    ['title', 'title'],
    ['breath', 'breath'],
    ['dawn', 'dawn'],
  ] as const)('%s is docked as %s', (screen, kind) => {
    expect(dockKindOf(screen)).toBe(kind);
    expect(displayViewModel(toViewModel(render(screen))).layout).toBe('dock');
  });

  it.each(['notice', 'modeChoice', 'cameraSetup', 'framing', 'calibrating'] as const)(
    '%s keeps the layout the session gave it',
    (screen) => {
      const vm = toViewModel(render(screen));
      expect(dockKindOf(screen)).toBeUndefined();
      expect(displayViewModel(vm)).toBe(vm);
      expect(displayViewModel(vm).layout).toBe('card');
    },
  );

  it('leaves the breath and dawn text as the session built it', () => {
    for (const screen of ['breath', 'dawn'] as const) {
      const vm = toViewModel(render(screen));
      const view = displayViewModel(vm);
      expect(view.lines).toEqual(vm.lines);
      expect(view.headline).toBe(vm.headline);
      expect(view.buttons).toEqual(vm.buttons);
    }
  });

  it('rebuilds the overlay when the screen changes from card to dock', () => {
    const a = structureKey(displayViewModel(toViewModel(render('notice'))));
    const b = structureKey(displayViewModel(toViewModel(render('title'))));
    expect(a).not.toBe(b);
  });
});
