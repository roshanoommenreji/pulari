// Requirement 24, criteria 1 to 3, 10 to 12, 17 and 18, and the region plan. Pure, no DOM.
import { describe, expect, it } from 'vitest';
import {
  BAND_PADDING_X_VH,
  BUTTON_MIN_HEIGHT_EM,
  CARD,
  COMPACT_BAND,
  FIGURE_RESERVE,
  INTRO_CARD_REGION,
  LEFT_PANEL_MAX,
  MIN_TEXT_PX,
  RIGHT_PANEL_MAX,
  TYPE_SCALE,
  bandInnerWidth,
  cardRect,
  compactBandRect,
  cssClamp,
  dockRect,
  introRegionRect,
  panelMaxWidth,
  partsOf,
  planRegions,
  regionsOf,
  splitIntroLines,
  typePx,
} from './hudLayout';
import type { TypeRole } from './hudLayout';
import { overlayCss } from './overlayStyles';
import { toViewModel } from '../session/viewModel';
import type { RenderState } from '../session/renderState';

const ROLES: ReadonlyArray<TypeRole> = ['headline', 'moveHeadline', 'body', 'button', 'count'];

describe('type scale (R24.1, R24.2, R24.10, R24.17, R24.18)', () => {
  it('gives 97, 76, 54, 38 and 130 px at a height of 1080', () => {
    expect(Math.round(typePx('headline', 1080))).toBe(97);
    expect(Math.round(typePx('moveHeadline', 1080))).toBe(76);
    expect(Math.round(typePx('body', 1080))).toBe(54);
    expect(Math.round(typePx('button', 1080))).toBe(38);
    expect(Math.round(typePx('count', 1080))).toBe(130);
  });

  it('gives 69, 54, 38, 32 and 92 px at a height of 768', () => {
    expect(Math.round(typePx('headline', 768))).toBe(69);
    expect(Math.round(typePx('moveHeadline', 768))).toBe(54);
    expect(Math.round(typePx('body', 768))).toBe(38);
    expect(Math.round(typePx('button', 768))).toBe(32);
    expect(Math.round(typePx('count', 768))).toBe(92);
  });

  it('applies the floors and the ceilings', () => {
    expect(typePx('headline', 100)).toBe(56);
    expect(typePx('moveHeadline', 100)).toBe(44);
    expect(typePx('body', 100)).toBe(32);
    expect(typePx('button', 100)).toBe(32);
    expect(typePx('count', 100)).toBe(72);
    expect(typePx('headline', 5000)).toBe(140);
    expect(typePx('moveHeadline', 5000)).toBe(110);
    expect(typePx('body', 5000)).toBe(72);
    expect(typePx('button', 5000)).toBe(54);
    expect(typePx('count', 5000)).toBe(200);
  });

  it('never goes below 32 px at any height (R24.3)', () => {
    for (let h = 0; h <= 3000; h += 50) {
      for (const role of ROLES) expect(typePx(role, h)).toBeGreaterThanOrEqual(MIN_TEXT_PX);
    }
    expect(MIN_TEXT_PX).toBe(32);
    for (const size of Object.values(TYPE_SCALE)) expect(size.minPx).toBeGreaterThanOrEqual(32);
  });

  it('writes the exact clamp() strings', () => {
    expect(cssClamp('headline')).toBe('clamp(56px, 9vh, 140px)');
    expect(cssClamp('moveHeadline')).toBe('clamp(44px, 7vh, 110px)');
    expect(cssClamp('body')).toBe('clamp(32px, 5vh, 72px)');
    expect(cssClamp('button')).toBe('clamp(32px, 3.5vh, 54px)');
    expect(cssClamp('count')).toBe('clamp(72px, 12vh, 200px)');
  });

  it('marks the headlines, the buttons and the count bold and the body regular (R24.15)', () => {
    expect(TYPE_SCALE.headline.bold).toBe(true);
    expect(TYPE_SCALE.moveHeadline.bold).toBe(true);
    expect(TYPE_SCALE.button.bold).toBe(true);
    expect(TYPE_SCALE.count.bold).toBe(true);
    expect(TYPE_SCALE.body.bold).toBe(false);
  });

  it('gives every button a minimum height of 1.9 em in the stylesheet (R24.18)', () => {
    expect(BUTTON_MIN_HEIGHT_EM).toBe(1.9);
    expect(overlayCss()).toContain('min-height: 1.9em;');
  });

  it('puts each clamp() string into the stylesheet', () => {
    const css = overlayCss();
    for (const role of ROLES) expect(css).toContain(cssClamp(role));
  });
});

describe('regions (R24.6, R24.11, R24.12)', () => {
  it('has the Compact_Band of the requirement', () => {
    expect(COMPACT_BAND).toEqual({ x0: 0.02, x1: 0.98, y0: 0.6, y1: 0.98 });
    expect(LEFT_PANEL_MAX).toBe(0.64);
    expect(RIGHT_PANEL_MAX).toBe(0.34);
    expect(BAND_PADDING_X_VH).toBe(0);
  });

  it('has the Intro_Card_Region and the Figure_Reserve of the requirement', () => {
    expect(INTRO_CARD_REGION).toEqual({ x0: 0.02, x1: 0.98, y0: 0.18, y1: 0.98 });
    expect(FIGURE_RESERVE).toBe(0.26);
  });

  it('has a card of at most 80vw by 96vh', () => {
    expect(CARD).toEqual({ maxWidthVw: 80, maxHeightVh: 96 });
    const r = cardRect(1000, 500);
    expect(r.x1 - r.x0).toBeCloseTo(800, 6);
    expect(r.y1 - r.y0).toBeCloseTo(480, 6);
  });

  it('maps the band and the intro region to pixels', () => {
    const band = compactBandRect(1920, 1080);
    expect(band.x0).toBeCloseTo(38.4, 6);
    expect(band.x1).toBeCloseTo(1881.6, 6);
    expect(band.y0).toBeCloseTo(648, 6);
    expect(band.y1).toBeCloseTo(1058.4, 6);
    const intro = introRegionRect(1920, 1080);
    expect(intro.y0).toBeCloseTo(194.4, 6);
    expect(intro.y1).toBeCloseTo(1058.4, 6);
  });

  it('keeps the two panels apart: 64% plus 34% of the inner width leave 2% between them', () => {
    expect(LEFT_PANEL_MAX + RIGHT_PANEL_MAX).toBeLessThan(1);
    for (const [w, h] of [[1366, 768], [1920, 1080], [1280, 800], [1600, 800]] as const) {
      const inner = bandInnerWidth(w, h);
      expect(panelMaxWidth('left', w, h)).toBeCloseTo(0.64 * inner, 6);
      expect(panelMaxWidth('right', w, h)).toBeCloseTo(0.34 * inner, 6);
      expect(panelMaxWidth('left', w, h) + panelMaxWidth('right', w, h)).toBeLessThan(inner);
    }
  });

  it('writes the panels and the intro card into the stylesheet from the same data', () => {
    const css = overlayCss();
    expect(css).toMatch(/data-region="left"\] \{\s*left: 2vw;\s*bottom: 2vh;\s*max-width: 61\.44vw;\s*max-height: 38vh;/);
    expect(css).toMatch(/data-region="right"\] \{\s*right: 2vw;\s*bottom: 2vh;\s*max-width: 32\.64vw;\s*max-height: 38vh;/);
    expect(css).toMatch(/data-region="intro"\] \{\s*left: 2vw;\s*bottom: 2vh;\s*width: 96vw;\s*max-height: 80vh;/);
    expect(css).toContain('max-width: 74%;');
  });
});

function render(over: Partial<RenderState>): RenderState {
  return {
    screen: 'title',
    mode: undefined,
    story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
    gentler: false,
    supportAid: false,
    move: undefined,
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: false,
    stoppedNotice: false,
    ...over,
  };
}

describe('region plan', () => {
  it('uses one region for a card, two for a Compact_Step and one for the Intro_Card', () => {
    expect(regionsOf('card')).toEqual(['card']);
    expect(regionsOf('compact')).toEqual(['left', 'right']);
    expect(regionsOf('intro')).toEqual(['intro']);
  });

  it('puts the count in the Right_Panel and the name, side line and buttons in the Left_Panel', () => {
    // The Form_Meter sits under the count (player-feedback D10).
    expect(partsOf('compact', 'right')).toEqual(['hud', 'meter']);
    expect(partsOf('compact', 'left')).toContain('headline');
    expect(partsOf('compact', 'left')).toContain('linesMain');
    expect(partsOf('compact', 'left')).toContain('buttons');
    expect(partsOf('compact', 'right')).not.toContain('buttons');
  });

  it('orders the Intro_Card: name, instruction, target row, gentler line, buttons', () => {
    const parts = partsOf('intro', 'intro');
    expect(parts.indexOf('headline')).toBeLessThan(parts.indexOf('linesMain'));
    expect(parts.indexOf('linesMain')).toBeLessThan(parts.indexOf('targetRow'));
    expect(parts.indexOf('targetRow')).toBeLessThan(parts.indexOf('linesExtra'));
    expect(parts.indexOf('linesExtra')).toBeLessThan(parts.indexOf('buttons'));
    expect(parts).not.toContain('countdown'); // the countdown is on the target row
  });

  it('splits the Intro_Card lines into instruction, target and gentler line', () => {
    expect(splitIntroLines(['a', 'b', 'c'])).toEqual({ instruction: ['a'], target: ['b'], gentler: ['c'] });
  });

  it('plans one card region for the notice', () => {
    const vm = toViewModel(render({ screen: 'notice', stopVisible: true }));
    expect(vm.layout).toBe('card');
    expect(planRegions(vm).map((p) => p.region)).toEqual(['card']);
  });

  it('plans the target line and the countdown on one row of the Intro_Card', () => {
    const vm = toViewModel(
      render({
        screen: 'move',
        stopVisible: true,
        move: {
          moveId: 'pranamasana',
          displayName: 'Pranamasana (prayer pose)',
          position: { index: 4, of: 9 },
          subState: 'intro',
          side: undefined,
          progressFraction: 0,
          reps: undefined,
          hold: undefined,
          introCountdownS: 8,
          getReadyCountdownS: undefined,
          movingOnCountdownS: undefined,
          showSupportToggle: false,
        },
      }),
    );
    const plan = planRegions(vm);
    expect(plan.map((p) => p.region)).toEqual(['intro']);
    const kinds = (plan[0]?.blocks ?? []).map((b) => b.kind);
    expect(kinds).toEqual(['headline', 'line', 'row', 'line']);
    const row = plan[0]?.blocks.find((b) => b.kind === 'row');
    expect(row).toEqual({ kind: 'row', texts: ['Hold 10 seconds', 'Starting in 8 s'] });
  });
});

describe('Dock_Panel layout (sanity; the required fit test is task 4.4)', () => {
  it('has one dock region that holds the card parts', () => {
    expect(regionsOf('dock')).toEqual(['dock']);
    expect(partsOf('dock', 'dock')).toEqual(partsOf('card', 'card'));
  });

  it('is bottom-centred, 2vh above the bottom edge, with the stated limits', () => {
    const title = dockRect('title', 1920, 1080);
    expect(title.x1 - title.x0).toBeCloseTo(1152, 6);
    expect(title.y1 - title.y0).toBeCloseTo(669.6, 6);
    expect(title.y1).toBeCloseTo(1058.4, 6);
    const breath = dockRect('breath', 1366, 768);
    expect(breath.x1 - breath.x0).toBeCloseTo(683, 6);
    expect(breath.y1 - breath.y0).toBeCloseTo(407.04, 6);
    expect((breath.x0 + breath.x1) / 2).toBeCloseTo(683, 6);
  });

  it('is written to the stylesheet from the same constants', () => {
    const css = overlayCss();
    expect(css).toMatch(/\.is-dock \.pulari-zone\[data-region="dock"\] \{\s*left: 50%;\s*bottom: 2vh;/);
    expect(css).toContain('max-width: 50vw;');
    expect(css).toContain('max-height: 53vh;');
    expect(css).toContain('max-width: 60vw;');
    expect(css).toContain('max-height: 62vh;');
  });
});
