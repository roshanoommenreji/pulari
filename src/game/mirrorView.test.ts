import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_THRESHOLDS } from '../detector';
import { LM } from '../detector/landmarks';
import type { PoseFrame } from '../detector/types';
import type { RenderState } from '../session/renderState';
import { CAMERA_VIEW_LABEL, CAMERA_VIEW_TITLE } from '../session/texts';
import { toViewModel } from '../session/viewModel';
import type { UiAction } from '../session/viewModel';
import { MIRROR_CLS, MIRROR_OPACITY, coverFit, createMirrorController, mirrorCss } from '../ui/mirrorController';
import type { MirrorKit } from '../ui/mirrorController';
import { MIRROR_LARGE_ATTR, MIRROR_LARGE_VALUE, overlayCss } from '../ui/overlayStyles';
import { FLASH_EFFECTS } from './flashBudget';
import { mirrorBones, mirrorSkeleton } from './mirrorDraw';
import { mirrorRect } from './mirrorLayout';
import { FakeContext, fakeHost, renderOf } from './mirrorView.testSupport';
import type { FakeElement } from './mirrorView.testSupport';
import { SHADOW_COLOUR } from './shadowDraw';

const SIZE = { w: 1366, h: 768 };
const MIN = DEFAULT_THRESHOLDS.visibility.min;

const kit: MirrorKit = {
  plan: (state, w, h) => mirrorRect(state.screen, toViewModel(state), w, h, state.mode === 'camera' ? 'camera' : 'keyboard'),
  bones: mirrorBones,
  colour: `#${SHADOW_COLOUR.toString(16)}`,
};

function frameWith(over: Partial<Record<number, number>> = {}): PoseFrame {
  const image = Array.from({ length: 33 }, (_, i) => ({ x: 0.25 + (i % 5) * 0.1, y: 0.2 + (i % 7) * 0.1, z: 0, visibility: over[i] ?? 1 }));
  return { timestampMs: 0, imageSize: { width: 640, height: 480 }, image };
}

function setup() {
  const { host, video } = fakeHost();
  const actions: UiAction[] = [];
  const controller = createMirrorController(
    host as unknown as HTMLElement,
    video as unknown as HTMLVideoElement,
    kit,
    (a) => actions.push(a),
    () => SIZE,
  );
  const wrapper = host.children.find((c) => c.hasClass(MIRROR_CLS.wrapper)) as FakeElement;
  const button = host.children.find((c) => c.tag === 'button') as FakeElement;
  const canvas = wrapper.children.find((c) => c.tag === 'canvas') as FakeElement;
  const shown = (): boolean => !wrapper.hasClass(MIRROR_CLS.off);
  const large = (): string | undefined => host.getAttribute(MIRROR_LARGE_ATTR);
  return { host, video, actions, controller, wrapper, button, canvas, shown, large };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the Mirror_View reuses the Camera_Source video element', () => {
  it('puts the same element in the wrapper, mirrored and covering, beside a skeleton canvas', () => {
    const t = setup();
    expect(t.wrapper.children[0]).toBe(t.video);
    expect(t.wrapper.children[1]?.tag).toBe('canvas');
    expect(t.video.style['transform']).toBe('scaleX(-1)');
    expect(t.video.style['objectFit']).toBe('cover');
  });

  it('never starts, pauses, reloads, clones, captures or re-sources the stream', () => {
    const t = setup();
    const stream = t.video.srcObject;
    for (const screen of ['framing', 'calibrating', 'move', 'breath', 'title'] as const) {
      t.controller.update(renderOf(screen), mirrorSkeleton(frameWith(), 0, MIN));
    }
    t.controller.setOn(false);
    t.controller.setOn(true);
    t.controller.destroy();
    expect(t.video.calls).toEqual([]);
    expect(t.video.sourceWrites).toEqual([]);
    expect(t.video.srcObject).toBe(stream);
  });

  it('does not call getUserMedia', () => {
    const getUserMedia = vi.fn();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const t = setup();
    t.controller.update(renderOf('framing'), mirrorSkeleton(frameWith(), 0, MIN));
    t.button.click();
    t.controller.setOn(false);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('keeps the video in the page while the view is hidden, so the tracker keeps reading it', () => {
    const t = setup();
    t.controller.update(renderOf('breath'), undefined);
    expect(t.shown()).toBe(false);
    expect(t.video.parent).toBe(t.wrapper);
    expect(t.wrapper.parent).toBe(t.host);
  });
});

describe('where the Mirror_View is shown', () => {
  it.each(['cameraSetup', 'framing', 'calibrating'] as const)('is large on %s, at the planner\'s box', (screen) => {
    const t = setup();
    const state = renderOf(screen);
    t.controller.update(state, undefined);
    const plan = kit.plan(state, SIZE.w, SIZE.h);
    expect(plan.mode).toBe('large');
    expect(t.shown()).toBe(true);
    expect(t.wrapper.style['left']).toBe(`${plan.box?.x0}px`);
    expect(t.wrapper.style['top']).toBe(`${plan.box?.y0}px`);
    expect(t.large()).toBe(MIRROR_LARGE_VALUE);
  });

  it('is large on the get-ready step and in step mode on a playing step', () => {
    const t = setup();
    t.controller.update(renderOf('move', 'getReady'), undefined);
    expect(t.shown()).toBe(true);
    expect(t.large()).toBe(MIRROR_LARGE_VALUE);
    t.controller.update(renderOf('move', 'playing'), undefined);
    expect(t.shown()).toBe(true);
    expect(t.large()).toBeUndefined();
  });

  it.each([
    ['the Intro_Card', renderOf('move', 'intro')],
    ['breath', renderOf('breath')],
    ['dawn', renderOf('dawn')],
    ['the title', renderOf('title')],
    ['Keyboard_Mode', renderOf('framing', 'playing', 'keyboard')],
    ['Keyboard_Mode on a move', renderOf('move', 'playing', 'keyboard')],
  ] as ReadonlyArray<readonly [string, RenderState]>)('is hidden on %s', (_name, state) => {
    const t = setup();
    t.controller.update(renderOf('framing'), undefined);
    expect(t.shown()).toBe(true);
    t.controller.update(state, undefined);
    expect(t.shown()).toBe(false);
    expect(t.large()).toBeUndefined();
  });
});

describe('the Camera view toggle', () => {
  it('is a named, titled toggle button whose click asks for toggleMirror', () => {
    const t = setup();
    expect(t.button.getAttribute('aria-label')).toBe(CAMERA_VIEW_LABEL);
    expect(t.button.title).toBe(CAMERA_VIEW_TITLE);
    expect(t.button.getAttribute('aria-pressed')).toBe('true');
    t.button.click();
    expect(t.actions).toEqual(['toggleMirror']);
  });

  it('is on at the start, hides the view when set off and shows it again when set on', () => {
    const t = setup();
    expect(t.controller.on).toBe(true);
    t.controller.update(renderOf('framing'), undefined);
    expect(t.shown()).toBe(true);
    t.controller.setOn(false);
    expect(t.controller.on).toBe(false);
    expect(t.shown()).toBe(false);
    expect(t.large()).toBeUndefined();
    expect(t.button.getAttribute('aria-pressed')).toBe('false');
    t.controller.update(renderOf('calibrating'), undefined);
    expect(t.shown()).toBe(false);
    t.controller.setOn(true);
    expect(t.shown()).toBe(true);
    expect(t.large()).toBe(MIRROR_LARGE_VALUE);
  });

  it('writes nothing to storage', () => {
    const store = { setItem: vi.fn(), getItem: vi.fn() };
    vi.stubGlobal('localStorage', store);
    const t = setup();
    t.controller.update(renderOf('framing'), undefined);
    t.controller.setOn(false);
    t.controller.setOn(true);
    expect(store.setItem).not.toHaveBeenCalled();
    expect(store.getItem).not.toHaveBeenCalled();
  });
});

describe('the Skeleton_Overlay', () => {
  function context(t: ReturnType<typeof setup>): FakeContext {
    return t.canvas.getContext();
  }

  it('draws every bone and joint of the Live_Frame mirrored to match the flipped video, in the plain colour', () => {
    const t = setup();
    const skeleton = mirrorSkeleton(frameWith(), 0, MIN);
    t.controller.update(renderOf('framing'), skeleton);
    const ctx = context(t);
    expect(ctx.strokes).toHaveLength(14);
    expect(ctx.arcs).toHaveLength(13);
    expect(ctx.strokes.every((s) => s.alpha === 1 && s.style === kit.colour)).toBe(true);
    // The box is 4:3 and the video is 4:3, so the picture fills it: x is the mirrored image x times the width.
    const lsImageX = frameWith().image[LM.LEFT_SHOULDER]?.x ?? 0;
    const plan = kit.plan(renderOf('framing'), SIZE.w, SIZE.h);
    const innerW = (plan.box?.x1 ?? 0) - (plan.box?.x0 ?? 0) - 4;
    const ls = ctx.arcs[1];
    expect(Math.abs((ls?.x ?? 0) - (1 - lsImageX) * innerW)).toBeLessThan(1.5);
  });

  it('draws a joint below the visibility threshold, and its bones, dimmed', () => {
    const t = setup();
    t.controller.update(renderOf('framing'), mirrorSkeleton(frameWith({ [LM.LEFT_KNEE]: MIN - 0.1 }), 0, MIN));
    const ctx = context(t);
    expect(ctx.arcs[9]?.alpha).toBe(0.35);
    expect(ctx.arcs[1]?.alpha).toBe(1);
    expect(ctx.strokes.filter((s) => s.alpha === 0.35)).toHaveLength(2);
  });

  it('draws nothing but a cleared canvas when there is no Live_Frame, and has no way to read pixels', () => {
    const t = setup();
    t.controller.update(renderOf('framing'), undefined);
    const ctx = context(t);
    expect(ctx.strokes).toHaveLength(0);
    expect(ctx.arcs).toHaveLength(0);
    expect(ctx.clears).toBeGreaterThan(0);
    expect(Object.keys(Object.getPrototypeOf(ctx) as object)).not.toContain('getImageData');
  });

  it('places the skeleton the way object-fit cover places a wider picture', () => {
    expect(coverFit(400, 300, 640, 480)).toEqual({ width: 400, height: 300, x: 0, y: 0 });
    const wide = coverFit(400, 300, 1280, 720);
    expect(wide.height).toBeCloseTo(300, 6);
    expect(wide.width).toBeCloseTo(533.333, 2);
    expect(wide.x).toBeCloseTo(-66.667, 2);
    expect(coverFit(400, 300, 0, 0)).toEqual({ width: 400, height: 300, x: 0, y: 0 });
  });
});

describe('the Mirror_View follows the Flash_Rule', () => {
  it('adds no row to the flash table', () => {
    expect(FLASH_EFFECTS.map((e) => e.id).filter((id) => /mirror|camera|skeleton/i.test(id))).toEqual([]);
  });

  it('has no animation and no transition, so it appears and disappears at once', () => {
    expect(mirrorCss()).not.toMatch(/animation|transition|@keyframes|filter|box-shadow|text-shadow/);
  });

  it('is semi-opaque with a plain border and no glow', () => {
    const css = mirrorCss();
    expect(MIRROR_OPACITY).toBeLessThan(1);
    expect(css).toContain(`opacity: ${MIRROR_OPACITY}`);
    expect(css).toMatch(/border: \d+px solid/);
    expect(css).not.toMatch(/glow|red/i);
  });
});

describe('Large_Mode text placement (design D13)', () => {
  it('anchors the centred card and the get-ready panels 2vh from the top only while the view is large', () => {
    const css = overlayCss();
    const scope = `[${MIRROR_LARGE_ATTR}="${MIRROR_LARGE_VALUE}"]`;
    expect(css).toContain(`${scope} .pulari-overlay.is-card .pulari-zone[data-region="card"] {\n  top: 2vh;`);
    expect(css).toContain(`${scope} .pulari-overlay.is-compact .pulari-zone[data-region="left"]`);
    expect(css).toContain(`${scope} .pulari-overlay.is-compact .pulari-zone[data-region="right"]`);
    // Every anchoring rule sits under the attribute, so with the view off the normal layout applies.
    const topRules = css.split('\n').filter((l) => l.startsWith('[data-pulari-mirror'));
    expect(topRules.length).toBeGreaterThan(0);
  });
});
