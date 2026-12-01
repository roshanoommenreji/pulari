import { describe, expect, it } from 'vitest';
import type { RenderScreen, RenderState } from '../session/renderState';
import { MUTE_LABEL, UNMUTE_LABEL } from '../session/texts';
import { toViewModel } from '../session/viewModel';
import { planRegions } from './hudLayout';
import { structureKey } from './overlayLogic';

const SCREENS: ReadonlyArray<RenderScreen> = [
  'title',
  'notice',
  'modeChoice',
  'cameraSetup',
  'framing',
  'calibrating',
  'move',
  'breath',
  'dawn',
];

function render(screen: RenderScreen): RenderState {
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
    stoppedNotice: false,
  };
}

describe('the Mute_Button in the view model', () => {
  it('has the two accessible names from texts.ts', () => {
    expect(MUTE_LABEL).toBe('Mute sound');
    expect(UNMUTE_LABEL).toBe('Unmute sound');
  });

  it('is on every screen, named "Mute sound" while sound is on', () => {
    for (const screen of SCREENS) {
      expect(toViewModel(render(screen)).mute).toEqual({ id: 'toggleMute', label: MUTE_LABEL, muted: false });
    }
  });

  it('is named "Unmute sound" while muted, on every screen', () => {
    for (const screen of SCREENS) {
      expect(toViewModel(render(screen), true).mute).toEqual({
        id: 'toggleMute',
        label: UNMUTE_LABEL,
        muted: true,
      });
    }
  });

  it('is not a screen button and adds nothing to the panels, so the fit estimate is unchanged', () => {
    for (const screen of SCREENS) {
      const vm = toViewModel(render(screen), true);
      expect(vm.buttons.some((b) => b.id === 'toggleMute')).toBe(false);
      const text = JSON.stringify(planRegions(vm));
      expect(text).not.toContain(UNMUTE_LABEL);
      expect(text).not.toContain(MUTE_LABEL);
    }
  });

  it('changes the overlay structure key when the mute state changes', () => {
    const state = render('title');
    expect(structureKey(toViewModel(state, false))).not.toBe(structureKey(toViewModel(state, true)));
  });
});
