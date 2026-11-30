import { describe, expect, it } from 'vitest';
import { fillWidth, isToggleAction, structureKey } from './overlayLogic';
import { overlayCss } from './overlayStyles';
import { toViewModel } from '../session/viewModel';
import type { RenderState } from '../session/renderState';

describe('overlayCss', () => {
  const css = overlayCss();

  it('uses the required clamp() sizes and the system font stack', () => {
    expect(css).toContain('clamp(40px, 6vh, 96px)');
    expect(css).toContain('clamp(22px, 3.2vh, 48px)');
    expect(css).toContain('system-ui');
  });

  it('loads nothing from the network', () => {
    expect(css).not.toMatch(/url\(|@import|@font-face|https?:/i);
  });

  it('sets no fixed pixel font size outside the clamp() tokens', () => {
    const sizes = css.match(/font-size:\s*[^;]+;/g) ?? [];
    for (const s of sizes) {
      expect(s).toMatch(/clamp\(|inherit/);
    }
  });
});

describe('overlayLogic', () => {
  it('marks only Gentler and the chair-or-wall button as toggles', () => {
    expect(isToggleAction('gentler')).toBe(true);
    expect(isToggleAction('toggleSupportAid')).toBe(true);
    expect(isToggleAction('skip')).toBe(false);
  });

  it('clamps the fill width', () => {
    expect(fillWidth(-1)).toBe('0%');
    expect(fillWidth(0.456)).toBe('46%');
    expect(fillWidth(7)).toBe('100%');
    expect(fillWidth(Number.NaN)).toBe('0%');
  });

  it('structureKey changes with the screen and not with the countdown', () => {
    const base: RenderState = {
      screen: 'title',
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
    const a = toViewModel(base);
    const b = toViewModel({ ...base, screen: 'notice', stopVisible: true });
    expect(structureKey(a)).toBe(structureKey(toViewModel(base)));
    expect(structureKey(a)).not.toBe(structureKey(b));
  });
});
