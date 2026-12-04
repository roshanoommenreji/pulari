// Requirement 24, criteria 15 and 19 (design: Overflow check, Layout tests). Pure, node environment.
// Builds the real view models for every screen and Compact_Step, estimates the height and the
// widest line of each region with the assumptions of src/ui/layoutEstimate.ts (0.50 em regular and
// 0.54 em bold glyph width, 1.2 em line height) and compares them with the Left_Panel and the
// Right_Panel (Compact_Band, 0.38 of the height), the Intro_Card (0.80) and the centred cards (96vh).
// The eight Fit_Sizes are checked; the geometry checks are in hud-region.test.ts.
import { describe, expect, it } from 'vitest';
import type { GuidanceKind, MoveId } from '../../src/detector';
import type { HintKind, MoveRender, MoveRenderSubState, RenderHint, RenderState } from '../../src/session/renderState';
import { HINT_PRIORITY } from '../../src/session/renderState';
import { ROUTINE } from '../../src/session/routine';
import {
  HINT_CAMERA_STOPPED,
  HINT_LAST_POSITION,
  HINT_TEXTS,
  INTRO_TEXTS,
  REST_WELL,
  TITLE_HOOK,
  TITLE_MALAYALAM,
} from '../../src/session/texts';
import { dawnResult } from '../../src/game/dawnResult';
import { displayViewModel } from '../../src/ui/overlayLogic';
import { toViewModel } from '../../src/session/viewModel';
import type { OverlayLayout, OverlayViewModel } from '../../src/session/viewModel';
import { LAMP, SUN_RADIUS, SUN_X, coverTransform, logicalToViewport, sunY } from '../../src/game/assets/storyMath';
import { dockLimits, dockRect, meterSpaceFor, planRegions } from '../../src/ui/hudLayout';
import type { DockKind, MeterSpace, PlanSource, RegionPlan } from '../../src/ui/hudLayout';
import { estimateRegion, estimateText, wrapLines } from '../../src/ui/layoutEstimate';

/** The eight fit sizes (R24.15). The band is 0.38 of the height (y0 0.60). */
const FIT_SIZES: ReadonlyArray<readonly [number, number]> = [
  [1366, 768],
  [1920, 1080],
  [1280, 800],
  [1600, 800],
  [1366, 650],
  [1536, 730],
  [1920, 945],
  [1280, 670],
];

/** The eight Dawn_Result texts, one per combination of fates. */
const DAWN_RESULTS: readonly string[] = [0, 1, 2, 3, 4, 5, 6, 7].map((bits) =>
  dawnResult({
    yakshi: bits & 1 ? 'banished' : 'escaped',
    odiyan: bits & 2 ? 'banished' : 'escaped',
    chathan: bits & 4 ? 'banished' : 'escaped',
  }),
);

const SUB_STATES: ReadonlyArray<MoveRenderSubState> = [
  'intro',
  'getReady',
  'recalibrating',
  'playing',
  'hinted',
  'offer',
];

const SIDED_REPS: ReadonlyArray<MoveId> = ['ashva-vadivu', 'kalari-leg-swing', 'side-dodge'];

const BASE: RenderState = {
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
};

function moveRender(moveId: MoveId, subState: MoveRenderSubState): MoveRender {
  const item = ROUTINE.find((r) => r.moveId === moveId);
  if (item === undefined) throw new Error(`no routine item for ${moveId}`);
  const isHold = item.kind === 'hold';
  const sided = item.sides.length > 0;
  const sidedReps = SIDED_REPS.includes(moveId);
  return {
    moveId,
    displayName: INTRO_TEXTS[moveId].displayName,
    position: { index: 0, of: 9 },
    subState,
    side: sided ? 'right' : undefined,
    progressFraction: 0.5,
    reps: isHold
      ? undefined
      : sidedReps
        ? // Over-cap rep counts stay in the raw count (R7.7): two digits is the longest line.
          { done: 4, target: 4, perSide: { left: 10, right: 10, cap: 2 } }
        : { done: 5, target: 5 },
    // The longest hold text: "10/10 s".
    hold: isHold ? { heldMs: 10000, targetMs: 10000 } : undefined,
    introCountdownS: subState === 'intro' ? 8 : undefined,
    getReadyCountdownS: subState === 'getReady' ? 3 : undefined,
    movingOnCountdownS: subState === 'offer' ? 10 : undefined,
    showSupportToggle: item.balance,
  };
}

function moveState(moveId: MoveId, subState: MoveRenderSubState, gentler: boolean, hint: RenderHint | undefined): RenderState {
  return {
    ...BASE,
    screen: 'move',
    gentler,
    supportAid: true,
    stopVisible: true,
    move: moveRender(moveId, subState),
    hint,
  };
}

/** No hint, then the longest hint of each kind that can show on a Move step. */
const HINTS: ReadonlyArray<RenderHint | undefined> = [
  undefined,
  ...(HINT_PRIORITY as ReadonlyArray<GuidanceKind>).map((kind): RenderHint => ({ kind, text: HINT_TEXTS[kind] })),
  { kind: 'camera-stopped', text: HINT_CAMERA_STOPPED },
  { kind: 'last-position', text: HINT_LAST_POSITION },
];

/** The only hint kinds the Skip_Offer may show (R24.21). */
const OFFER_HINT_KINDS: ReadonlyArray<HintKind> = ['keep-feet-grounded', 'foot-near-knee', 'camera-stopped'];

interface Case {
  readonly label: string;
  readonly state: RenderState;
}

function nonMoveCases(): Case[] {
  const cases: Case[] = [
    { label: 'title', state: BASE },
    { label: 'title after Stop', state: { ...BASE, stoppedNotice: true } },
    { label: 'notice', state: { ...BASE, screen: 'notice', stopVisible: true } },
    { label: 'mode choice', state: { ...BASE, screen: 'modeChoice', stopVisible: true } },
    { label: 'camera setup', state: { ...BASE, screen: 'cameraSetup', stopVisible: true } },
    { label: 'framing', state: { ...BASE, screen: 'framing', stopVisible: true } },
    { label: 'calibrating', state: { ...BASE, screen: 'calibrating', stopVisible: true } },
    { label: 'breath', state: { ...BASE, screen: 'breath', stopVisible: true, breath: { remainingS: 60, progressFraction: 0 } } },
    { label: 'dawn', state: { ...BASE, screen: 'dawn', streak: { days: 100 } } },
  ];
  for (const reason of ['camera-denied', 'model-load-failed', 'calibration-failed', 'camera-lost'] as const) {
    cases.push({
      label: `mode choice, ${reason}`,
      state: { ...BASE, screen: 'modeChoice', stopVisible: true, offerKeyboard: { reason } },
    });
  }
  for (const screen of ['framing', 'calibrating'] as const) {
    for (const kind of HINT_PRIORITY.slice(0, 3)) {
      cases.push({
        label: `${screen} with hint ${kind}`,
        state: { ...BASE, screen, stopVisible: true, hint: { kind, text: HINT_TEXTS[kind] } },
      });
    }
  }
  return cases;
}

/** Hint filter of `moveCases`: no hint, every hint kind, or both. */
type HintFilter = 'none' | 'hinted';

function moveCases(
  layout: OverlayLayout,
  hints: HintFilter,
  subStates: ReadonlyArray<MoveRenderSubState> = SUB_STATES,
): Case[] {
  const cases: Case[] = [];
  for (const { moveId } of ROUTINE) {
    for (const subState of subStates) {
      if ((subState === 'intro') !== (layout === 'intro')) continue;
      for (const gentler of [false, true]) {
        for (const hint of HINTS) {
          if ((hint === undefined) !== (hints === 'none')) continue;
          // The "last position" hint only shows in the playing and hinted steps (renderState hintFor, R24.21).
          if (hint?.kind === 'last-position' && subState !== 'playing' && subState !== 'hinted') continue;
          // The offer shows only the three allowed kinds (R24.21).
          if (hint !== undefined && subState === 'offer' && !OFFER_HINT_KINDS.includes(hint.kind)) continue;
          cases.push({
            label: `${moveId} ${subState} gentler=${gentler} hint=${hint?.text ?? 'none'}`,
            state: moveState(moveId, subState, gentler, hint),
          });
        }
      }
    }
  }
  return cases;
}
/** Every string of a region plan, so a failure names the exact text. */
function stringsOf(plan: RegionPlan): string {
  const blocks = plan.blocks.map((b) => (b.kind === 'row' ? b.texts.join(' | ') : b.kind === 'meterBar' ? '(meter bar)' : b.text));
  return [...blocks, ...plan.buttons.map((b) => `[${b}]`)].map((s) => JSON.stringify(s)).join(' ');
}

interface Overflow {
  readonly where: string;
}

/**
 * The Form_Meter's worst-case room in the Right_Panel of a Compact_Step (player-feedback D10, D17):
 * the bar for a rep move, the longer hold word for a hold move, plus the Lunge_Hint line for the lunge.
 */
function meterOf(state: RenderState): MeterSpace | undefined {
  if (state.screen !== 'move' || state.move === undefined) return undefined;
  const item = ROUTINE.find((r) => r.moveId === state.move?.moveId);
  return item === undefined ? undefined : meterSpaceFor(item.kind, item.moveId === 'ashva-vadivu');
}

function overflowsOf(cases: ReadonlyArray<Case>, sizes = FIT_SIZES): Overflow[] {
  const out: Overflow[] = [];
  for (const { label, state } of cases) {
    const vm: PlanSource = { ...toViewModel(state), meter: meterOf(state) };
    const plans = planRegions(vm);
    for (const [w, h] of sizes) {
      for (const plan of plans) {
        const e = estimateRegion(vm.layout, plan, w, h);
        if (!e.fitsHeight || !e.fitsWidth) {
          out.push({
            where: `${label} | ${w}x${h} | ${plan.region} panel or card: height used ${Math.round(e.heightPx)} of ${Math.round(e.availableHeightPx)}, widest line ${Math.round(e.widestLinePx)} of ${Math.round(e.availableWidthPx)} | strings: ${stringsOf(plan)}`,
          });
        }
      }
    }
  }
  return out;
}

describe('estimate helpers', () => {
  it('wraps greedily and breaks a word longer than the line by characters', () => {
    expect(wrapLines('aaa bbb ccc', 10, 55)).toEqual(['aaa bbb ccc']); // 11 glyphs of 5 px fit in 55
    expect(wrapLines('aaa bbb ccc', 10, 50)).toEqual(['aaa bbb', 'ccc']); // 10 glyphs per line
    expect(wrapLines('abcdefghij', 10, 25)).toEqual(['abcde', 'fghij']);
    expect(wrapLines('', 10, 100)).toEqual([]);
  });

  it('uses 0.50 em for regular text and 0.54 em for bold text, and a line height of 1.2 em', () => {
    const regular = estimateText('abcd efgh', 10, 25); // 5 chars per line: two lines
    expect(regular.heightPx).toBeCloseTo(2 * 12, 6);
    expect(regular.widestLinePx).toBeCloseTo(4 * 5, 6);
    const bold = estimateText('abcd', 10, 100, true);
    expect(bold.widestLinePx).toBeCloseTo(4 * 5.4, 6);
    // 100 px holds 20 regular glyphs but only 18 bold glyphs.
    expect(wrapLines('x'.repeat(19), 10, 100, false)).toHaveLength(1);
    expect(wrapLines('x'.repeat(19), 10, 100, true)).toHaveLength(2);
  });
});

describe('the overflow estimate (R24.15, R24.19)', () => {
  it('reports a made-up 400-character line as overflowing and names the string, the size and the panel (control)', () => {
    const long = 'word '.repeat(81).trim();
    expect(long.length).toBeGreaterThanOrEqual(400);
    const state = moveState('gaja-vadivu', 'playing', false, undefined);
    const vm = { ...toViewModel(state), lines: [long] };
    const plans = planRegions(vm);
    const left = plans.find((p) => p.region === 'left') as RegionPlan;
    expect(estimateRegion('compact', left, 1366, 768).fitsHeight).toBe(false);
    expect(stringsOf(left)).toContain(long);
  });

  it('reports a line wider than the panel when one glyph does not fit (control)', () => {
    const plan: RegionPlan = { region: 'left', blocks: [{ kind: 'headline', text: 'WWWW' }], buttons: [] };
    // At 10 px of width the Left_Panel may be 6 px wide: not even one bold glyph of the headline fits.
    const e = estimateRegion('compact', plan, 10, 768);
    expect(e.fitsWidth).toBe(false);
  });

  it('failure messages name the exact string, the size and the panel', () => {
    const long = 'word '.repeat(81).trim();
    const bad: Case = { label: 'made-up', state: { ...BASE, screen: 'notice', stopVisible: true } };
    const vm = toViewModel(bad.state);
    expect(vm.layout).toBe('card');
    // The same helper the real checks use, on a case that cannot fit in a 200 by 200 viewport.
    const report = overflowsOf([{ label: `made-up ${long.slice(0, 5)}`, state: bad.state }], [[200, 200]]);
    expect(report.length).toBeGreaterThan(0);
    expect(report[0]?.where).toContain('200x200');
    expect(report[0]?.where).toContain('card');
    expect(report[0]?.where).toContain('Not medical advice. Stop if anything hurts.');
  });

  it('every non-Move screen fits its centred card at the eight fit sizes', () => {
    expect(overflowsOf(nonMoveCases()).map((o) => o.where)).toEqual([]);
  });

  it('every Compact_Step without a hint fits the Left_Panel and the Right_Panel at the eight fit sizes', () => {
    expect(overflowsOf(moveCases('compact', 'none')).map((o) => o.where)).toEqual([]);
  });

  it('every playing and hinted step with a hint (the hint replaces the name and the side line) fits at the eight fit sizes', () => {
    const steps: ReadonlyArray<MoveRenderSubState> = ['playing', 'hinted'];
    expect(overflowsOf(moveCases('compact', 'hinted', steps)).map((o) => o.where)).toEqual([]);
  });

  it('every Intro_Card without a hint fits the Intro_Card_Region at the eight fit sizes', () => {
    expect(overflowsOf(moveCases('intro', 'none')).map((o) => o.where)).toEqual([]);
  });
});

// The Form_Meter in the Right_Panel (player-feedback Requirements 2.9, 4.1, 4.3, 4.5, task 3.5): the rep bar,
// the hold words and the Lunge_Hint line under the count, at the eight Fit_Sizes and at aspects 1.53 and 2.25.
// The text keeps its 32 px floor (typePx), so "no text shrinks" is the fit check passing with the real sizes.
const METER_SIZES: ReadonlyArray<readonly [number, number]> = [...FIT_SIZES, [1530, 1000], [1800, 800]];

describe('the Form_Meter fits the Right_Panel (player-feedback R2.9, R4.1, R4.3, R4.5)', () => {
  const steps: ReadonlyArray<MoveRenderSubState> = ['playing', 'hinted'];

  it('plans the meter bar and the Lunge_Hint line for the lunge, the hold word for a hold, and nothing for no meter', () => {
    const lunge = planRegions({ ...toViewModel(moveState('ashva-vadivu', 'playing', false, undefined)), meter: meterOf(moveState('ashva-vadivu', 'playing', false, undefined)) });
    const right = lunge.find((p) => p.region === 'right') as RegionPlan;
    expect(right.blocks.map((b) => b.kind)).toEqual(['count', 'meterBar', 'line']);
    expect(stringsOf(right)).toContain('Keep your back leg long.');
    const hold = moveState('vrikshasana', 'playing', false, undefined);
    const holdRight = planRegions({ ...toViewModel(hold), meter: meterOf(hold) }).find((p) => p.region === 'right') as RegionPlan;
    expect(stringsOf(holdRight)).toContain('In position');
    const none = planRegions(toViewModel(moveState('ashva-vadivu', 'playing', false, undefined))).find((p) => p.region === 'right') as RegionPlan;
    expect(none.blocks.map((b) => b.kind)).toEqual(['count']);
  });

  it('every Right_Panel with the meter fits its 34% width and the band height at the ten sizes', () => {
    expect(overflowsOf(moveCases('compact', 'none', steps), METER_SIZES).map((o) => o.where)).toEqual([]);
    expect(overflowsOf(moveCases('compact', 'hinted', steps), METER_SIZES).map((o) => o.where)).toEqual([]);
  });

  it('every other Compact_Step with the meter space fits at the ten sizes', () => {
    const others: ReadonlyArray<MoveRenderSubState> = ['getReady', 'recalibrating', 'offer'];
    expect(overflowsOf(moveCases('compact', 'none', others), METER_SIZES).map((o) => o.where)).toEqual([]);
  });

  it('the Right_Panel with the meter is taller than without it (control: the estimate sees the meter)', () => {
    const state = moveState('ashva-vadivu', 'playing', false, undefined);
    const vm = toViewModel(state);
    const pick = (v: PlanSource) => estimateRegion('compact', planRegions(v).find((p) => p.region === 'right') as RegionPlan, 1366, 768);
    expect(pick({ ...vm, meter: meterOf(state) }).heightPx).toBeGreaterThan(pick(vm).heightPx);
  });
});

// Hint placement on the get-ready, recalibrating, offer and Intro_Card steps: Requirement 24,
// criteria 20 to 22 (design D77). The hint replaces the text it competes with.
describe('hints on the get-ready, recalibrating, offer and Intro_Card steps (R24.20 to R24.22)', () => {
  it('get-ready and recalibrating with a hint fit the Left_Panel at the eight fit sizes', () => {
    const steps: ReadonlyArray<MoveRenderSubState> = ['getReady', 'recalibrating'];
    expect(overflowsOf(moveCases('compact', 'hinted', steps)).map((o) => o.where)).toEqual([]);
  });

  it('the skip offer with each of the three allowed hints fits the Left_Panel at the eight fit sizes', () => {
    const cases = moveCases('compact', 'hinted', ['offer']);
    expect(cases.length).toBeGreaterThan(0);
    expect(overflowsOf(cases).map((o) => o.where)).toEqual([]);
  });

  it('the offer in Vrikshasana with the foot on the knee fits at the eight fit sizes (R24.22)', () => {
    const hint: RenderHint = { kind: 'foot-near-knee', text: HINT_TEXTS['foot-near-knee'] };
    const cases = [false, true].map((gentler) => ({
      label: `vrikshasana offer gentler=${gentler} hint=foot-near-knee`,
      state: moveState('vrikshasana', 'offer', gentler, hint),
    }));
    for (const { state } of cases) {
      const vm = toViewModel(state);
      expect(vm.hint).toBe('Rest your foot on your calf or inner thigh, not your knee.');
      expect(vm.headline).toBe('');
      expect(vm.buttons.map((b) => b.id)).not.toContain('gentler');
    }
    expect(overflowsOf(cases).map((o) => o.where)).toEqual([]);
  });

  it('the Intro_Card with a hint fits the Intro_Card_Region at the eight fit sizes', () => {
    expect(overflowsOf(moveCases('intro', 'hinted')).map((o) => o.where)).toEqual([]);
  });
});

// Dock_Panels of the title, breath and dawn screens (haunted-ui-and-audio Requirement 14, criteria 4 to 6).
// The content comes from the real view model (toViewModel), laid out as `dock`. The title adds the Malayalam
// word (a headline-size block) and the hook line when the view model does not carry them yet (task 4.5).
interface DockCase {
  readonly label: string;
  readonly kind: DockKind;
  readonly plan: RegionPlan;
}

function dockPlanOf(state: RenderState, extraTitle: boolean, dawnResult?: string): RegionPlan {
  const base = dawnResult === undefined ? toViewModel(state) : displayViewModel(toViewModel(state), dawnResult);
  const vm = { ...base, layout: 'dock' } as unknown as OverlayViewModel;
  const plan = planRegions(vm).find((p) => p.region === 'dock');
  if (plan === undefined) throw new Error(`no dock plan for ${state.screen}`);
  if (!extraTitle) return plan;
  const texts = plan.blocks.flatMap((b) => (b.kind === 'row' ? b.texts : b.kind === 'meterBar' ? [] : [b.text]));
  const blocks = [...plan.blocks];
  if (!texts.includes(TITLE_MALAYALAM)) blocks.splice(1, 0, { kind: 'headline', text: TITLE_MALAYALAM });
  if (!texts.includes(TITLE_HOOK)) blocks.splice(2, 0, { kind: 'line', text: TITLE_HOOK, reserve: false });
  return { ...plan, blocks };
}

function dockCases(): DockCase[] {
  return [
    { label: 'title', kind: 'title', plan: dockPlanOf(BASE, true) },
    { label: 'title with REST_WELL', kind: 'title', plan: dockPlanOf({ ...BASE, stoppedNotice: true }, true) },
    {
      label: 'breath',
      kind: 'breath',
      plan: dockPlanOf({ ...BASE, screen: 'breath', stopVisible: true, breath: { remainingS: 60, progressFraction: 0 } }, false),
    },
    { label: 'dawn', kind: 'dawn', plan: dockPlanOf({ ...BASE, screen: 'dawn', streak: { days: 100 } }, false) },
    { label: 'dawn without streak', kind: 'dawn', plan: dockPlanOf({ ...BASE, screen: 'dawn' }, false) },
    // The Dawn_Result line joins the dawn Dock_Panel (haunted-story R6.7, R6.9), for each of its texts.
    ...DAWN_RESULTS.map((text, i): DockCase => ({
      label: `dawn with result ${i}`,
      kind: 'dawn',
      plan: dockPlanOf({ ...BASE, screen: 'dawn', streak: { days: 100 } }, false, text),
    })),
  ];
}

describe('the Dock_Panel fit at the eight fit sizes (R14.4, R14.5)', () => {
  it('builds the content from the real view model', () => {
    const cases = dockCases();
    const rest = cases.find((c) => c.label === 'title with REST_WELL') as DockCase;
    expect(stringsOf(rest.plan)).toContain(JSON.stringify(REST_WELL));
    expect(stringsOf(rest.plan)).toContain(JSON.stringify(TITLE_HOOK));
    expect(stringsOf(rest.plan)).toContain(JSON.stringify(TITLE_MALAYALAM));
    expect(cases.every((c) => c.plan.buttons.length > 0)).toBe(true);
  });

  it('uses the limits: 60vw by 62vh for the title, 50vw by 53vh for breath, 92vw by 58vh for dawn (haunted-story task 2.5)', () => {
    expect(dockLimits('title')).toEqual({ maxWidthVw: 60, maxHeightVh: 62 });
    expect(dockLimits('breath')).toEqual({ maxWidthVw: 50, maxHeightVh: 53 });
    expect(dockLimits('dawn')).toEqual({ maxWidthVw: 92, maxHeightVh: 58 });
    const r = dockRect('title', 1920, 1080);
    expect(r.y1).toBeCloseTo(1080 * 0.98, 6);
    expect(r.y1 - r.y0).toBeCloseTo(1080 * 0.62, 6);
    expect(r.x1 - r.x0).toBeCloseTo(1920 * 0.6, 6);
  });

  it('every dock screen fits its height limit and its line width at all eight sizes, with no text shrunk', () => {
    const out: string[] = [];
    for (const { label, kind, plan } of dockCases()) {
      for (const [w, h] of FIT_SIZES) {
        const e = estimateRegion('dock', plan, w, h, kind);
        if (!e.fitsHeight || !e.fitsWidth) {
          out.push(
            `${label} | ${w}x${h} | height used ${Math.round(e.heightPx)} of ${Math.round(e.availableHeightPx)}, widest line ${Math.round(e.widestLinePx)} of ${Math.round(e.availableWidthPx)} | strings: ${stringsOf(plan)}`,
          );
        }
      }
    }
    expect(out).toEqual([]);
  });

  it('reports a dock that is too small (control)', () => {
    const [{ plan }] = dockCases() as [DockCase];
    expect(estimateRegion('dock', plan, 200, 200, 'title').fitsHeight).toBe(false);
  });
});

/** Does the disc touch the rectangle? */
function discTouches(c: { x: number; y: number; r: number }, r: { x0: number; y0: number; x1: number; y1: number }): boolean {
  const nx = Math.max(r.x0, Math.min(c.x, r.x1));
  const ny = Math.max(r.y0, Math.min(c.y, r.y1));
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 < c.r ** 2;
}

describe('the breath and dawn Dock_Panels leave the sun and the lamp visible (R14.6, R4.7)', () => {
  const SUN_HEIGHTS = [0.84, 0.9, 1];
  it.each(FIT_SIZES.map((s) => [`${s[0]}x${s[1]}`, s] as const))('%s', (_name, [w, h]) => {
    const t = coverTransform(w, h);
    for (const kind of ['breath', 'dawn'] as const) {
      const dock = dockRect(kind, w, h);
      for (const sunHeight of SUN_HEIGHTS) {
        const c = { x: SUN_X * t.scale + t.offsetX, y: sunY(sunHeight) * t.scale + t.offsetY, r: SUN_RADIUS * t.scale };
        expect(discTouches(c, dock), `${kind} dock covers the sun at sun height ${sunHeight}`).toBe(false);
      }
    }
    const lamp = logicalToViewport(LAMP.box, t);
    const breath = dockRect('breath', w, h);
    expect(lamp.x0, 'lamp box right of the breath dock').toBeGreaterThan(breath.x1);
  });
});
