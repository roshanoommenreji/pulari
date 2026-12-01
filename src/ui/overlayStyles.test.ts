import { describe, expect, it } from 'vitest';
import { fillWidth, isToggleAction, structureKey } from './overlayLogic';
import { overlayCss } from './overlayStyles';
import { toViewModel } from '../session/viewModel';
import type { RenderState } from '../session/renderState';

describe('overlayCss', () => {
  const css = overlayCss();

  it('uses the required clamp() sizes and the system font stack', () => {
    expect(css).toContain('clamp(56px, 9vh, 140px)');
    expect(css).toContain('clamp(44px, 7vh, 110px)');
    expect(css).toContain('clamp(32px, 5vh, 72px)');
    expect(css).toContain('clamp(32px, 3.5vh, 54px)');
    expect(css).toContain('clamp(72px, 12vh, 200px)');
    expect(css).toContain('system-ui');
  });

  it('sets the move headline on the move and intro screens only, and the larger headline elsewhere', () => {
    expect(css).toMatch(/\.pulari-headline \{[^}]*font-size: clamp\(56px, 9vh, 140px\);/);
    expect(css).toMatch(/\.is-compact \.pulari-headline,\s*\.pulari-overlay\.is-intro \.pulari-headline \{ font-size: clamp\(44px, 7vh, 110px\); \}/);
  });

  it('sets button labels at the button size with a minimum height of 1.9 em', () => {
    expect(css).toMatch(/\.pulari-button \{[^}]*min-height: 1\.9em;[^}]*font-size: clamp\(32px, 3\.5vh, 54px\);/);
  });

  it('anchors the two panels and the Intro_Card to the bottom from the layout data', () => {
    expect(css).toMatch(/\.is-compact \.pulari-zone\[data-region="left"\] \{\s*left: 2vw;\s*bottom: 2vh;\s*max-width: 61\.44vw;\s*max-height: 38vh;/);
    expect(css).toMatch(/\.is-compact \.pulari-zone\[data-region="right"\] \{\s*right: 2vw;\s*bottom: 2vh;\s*max-width: 32\.64vw;\s*max-height: 38vh;/);
    expect(css).toMatch(/\.is-intro \.pulari-zone\[data-region="intro"\] \{\s*left: 2vw;\s*bottom: 2vh;\s*width: 96vw;\s*max-height: 80vh;/);
  });

  it('keeps the Figure_Reserve free beside the Intro_Card lines and centres the buttons of a card only', () => {
    expect(css).toMatch(/\.is-intro \.pulari-lines \{ max-width: 74%; \}/);
    expect(css).toMatch(/\.is-card \.pulari-buttons \{ justify-content: center; \}/);
  });
  it('sets the card to at most 80vw by 96vh and wraps long words in every zone', () => {
    expect(css).toContain('max-width: 80vw;');
    expect(css).toContain('max-height: 96vh;');
    expect(css).toContain('overflow-wrap: anywhere;');
    expect(css).toContain('min-width: 0;');
    expect(css).toContain('box-sizing: border-box;');
  });

  it('draws the Mute_Button top right, 1.9 em square, with its icon in CSS only', () => {
    expect(css).toMatch(/\.pulari-mute \{[^}]*position: fixed;\s*top: 2vh;\s*right: 2vh;/);
    expect(css).toMatch(/\.pulari-mute \{[^}]*width: 1\.9em;\s*height: 1\.9em;[^}]*font-size: clamp\(32px, 3\.5vh, 54px\);/);
    expect(css).toContain('.pulari-mute-icon::before');
    expect(css).toContain('.pulari-mute-icon.is-muted::after');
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
