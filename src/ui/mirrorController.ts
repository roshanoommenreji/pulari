import type { RenderState } from '../session/renderState';
import type { UiAction } from '../session/viewModel';
import { CAMERA_VIEW_LABEL, CAMERA_VIEW_TITLE } from '../session/texts';
import { BUTTON_MIN_HEIGHT_EM, MUTE_INSET_VH, cssClamp } from './hudLayout';
import type { Rect } from './hudLayout';
import { CLS, MIRROR_LARGE_ATTR, MIRROR_LARGE_VALUE } from './overlayStyles';
import { COLORS } from './theme';

/**
 * The Mirror_View's DOM layer (player-feedback Requirement 2, design "Mirror view", D3, D11, D12, D13).
 *
 * It takes the Camera_Source's existing `<video>` and shows it, flipped left to right, with a
 * skeleton `<canvas>` layered over it inside one wrapper positioned by the planner. It never starts,
 * stops, pauses, re-sources or clones the stream, never calls `getUserMedia` and never reads a pixel
 * back: the canvas is only drawn to. The video stays in the page while the view is off or hidden
 * (invisible, not removed), so the pose tracker keeps reading frames from it.
 *
 * `src/ui` may not import `src/game`, so the planner and the skeleton helpers come in through
 * `MirrorKit`; the composition root builds it from `mirrorLayout.ts` and `mirrorDraw.ts`.
 * No transition and no animation: the view appears and disappears at once, so it adds no brightness
 * flash (Requirement 2.13).
 */

export interface MirrorPlanLike {
  readonly mode: 'large' | 'step' | 'hidden';
  /** Viewport pixels. `undefined` when hidden. */
  readonly box: Rect | undefined;
}

export interface MirrorBoneLike {
  readonly from: number;
  readonly to: number;
  readonly alpha: number;
}

/** The joints of the Live_Frame: 0 to 1 across the camera image, already mirrored left to right. */
export interface MirrorJoints {
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly jointAlphas: ReadonlyArray<number>;
}

export interface MirrorKit {
  /** Where the view goes for this state at this viewport size (`mirrorRect`, already told the play mode). */
  plan(state: RenderState, viewportW: number, viewportH: number): MirrorPlanLike;
  /** Refits a Large_Mode box below the measured text bottom (`fitBelow`); `undefined` means use `step`. */
  fit?(box: Rect, textBottomPx: number, viewportW: number, viewportH: number): Rect | undefined;
  /** The Step_Mode plan for this state, the fallback when `fit` returns `undefined`. */
  step?(state: RenderState, viewportW: number, viewportH: number): MirrorPlanLike;
  /** The bones to draw for these joint alphas (`mirrorBones`). */
  bones(jointAlphas: ReadonlyArray<number>): ReadonlyArray<MirrorBoneLike>;
  /** The skeleton's CSS colour. */
  readonly colour: string;
}

export interface MirrorViewController {
  /** The Live_Frame's joints come beside the RenderState, never inside it. */
  update(state: RenderState, joints: MirrorJoints | undefined): void;
  setOn(on: boolean): void;
  readonly on: boolean;
  destroy(): void;
}

export const MIRROR_CLS = {
  wrapper: 'pulari-mirror',
  video: 'pulari-mirror-video',
  canvas: 'pulari-mirror-canvas',
  button: 'pulari-camera-view',
  icon: 'pulari-camera-view-icon',
  off: 'is-off',
} as const;

/** The wrapper's opacity: semi-opaque, so the haunted art stays readable behind it. */
export const MIRROR_OPACITY = 0.85;
/** Border width of the wrapper, in px: plain, no glow. */
export const MIRROR_BORDER_PX = 2;
/** Joint radius and bone width, as a share of the box height. */
const JOINT_RADIUS_FRACTION = 0.012;
const BONE_WIDTH_FRACTION = 0.008;
const MIN_JOINT_RADIUS_PX = 2;
const MIN_BONE_WIDTH_PX = 1.5;
/** Size of the box the video keeps while the view is off or hidden, so it stays in the page and keeps decoding. */
const PARKED_PX = 160;

/**
 * How `object-fit: cover` places a `videoW` by `videoH` picture in a `boxW` by `boxH` box:
 * the drawn size and the offset of its top-left corner (negative when the picture is cropped).
 * A picture of unknown size is taken to have the box's own shape.
 */
export function coverFit(
  boxW: number,
  boxH: number,
  videoW: number,
  videoH: number,
): { readonly width: number; readonly height: number; readonly x: number; readonly y: number } {
  if (!(videoW > 0) || !(videoH > 0)) return { width: boxW, height: boxH, x: 0, y: 0 };
  const scale = Math.max(boxW / videoW, boxH / videoH);
  const width = videoW * scale;
  const height = videoH * scale;
  return { width, height, x: (boxW - width) / 2, y: (boxH - height) / 2 };
}

/**
 * The Mirror_View's and the Camera view button's stylesheet, as text. The button is the Mute_Button's
 * size, in the top-left corner at the same inset (`cameraViewRect` in hudLayout.ts).
 */
export function mirrorCss(): string {
  const button = cssClamp('button');
  return `
.${MIRROR_CLS.wrapper} {
  position: fixed;
  z-index: 9;
  box-sizing: border-box;
  overflow: hidden;
  pointer-events: none;
  opacity: ${MIRROR_OPACITY};
  background: ${COLORS.panelBg};
  border: ${MIRROR_BORDER_PX}px solid ${COLORS.buttonBorder};
  border-radius: 0.4em;
}
.${MIRROR_CLS.wrapper}.${MIRROR_CLS.off} {
  left: 0;
  top: 0;
  width: ${PARKED_PX}px;
  height: ${PARKED_PX}px;
  opacity: 0;
  border: 0;
}
.${MIRROR_CLS.video} {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scaleX(-1);
}
.${MIRROR_CLS.canvas} {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
}
.${MIRROR_CLS.button} {
  position: fixed;
  top: ${MUTE_INSET_VH}vh;
  left: ${MUTE_INSET_VH}vh;
  z-index: 11;
  pointer-events: auto;
  box-sizing: border-box;
  width: ${BUTTON_MIN_HEIGHT_EM}em;
  height: ${BUTTON_MIN_HEIGHT_EM}em;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font: inherit;
  font-size: ${button};
  color: ${COLORS.buttonText};
  background: ${COLORS.buttonBg};
  border: 0.1em solid ${COLORS.buttonBorder};
  border-radius: 0.4em;
  cursor: pointer;
}
.${MIRROR_CLS.button}[aria-pressed="true"] { color: ${COLORS.pressedText}; background: ${COLORS.pressedBg}; }
.${MIRROR_CLS.button}:focus-visible { outline: 0.15em solid ${COLORS.focusRing}; outline-offset: 0.12em; }
.${MIRROR_CLS.icon} {
  position: relative;
  display: block;
  width: 1em;
  height: 1em;
  pointer-events: none;
}
.${MIRROR_CLS.icon}::before {
  content: "";
  position: absolute;
  left: 0.08em;
  top: 0.22em;
  width: 0.84em;
  height: 0.56em;
  box-sizing: border-box;
  border: 0.09em solid currentColor;
  border-radius: 0.12em;
}
.${MIRROR_CLS.icon}::after {
  content: "";
  position: absolute;
  left: 0.35em;
  top: 0.36em;
  width: 0.3em;
  height: 0.3em;
  box-sizing: border-box;
  border: 0.08em solid currentColor;
  border-radius: 50%;
}
`;
}

/** The box a plan asks for, or undefined when the view is not shown. */
function shownBox(plan: MirrorPlanLike): Rect | undefined {
  return plan.mode === 'hidden' ? undefined : plan.box;
}

export function createMirrorController(
  host: HTMLElement,
  video: HTMLVideoElement,
  kit: MirrorKit,
  onAction: (action: UiAction) => void,
  size: () => { readonly w: number; readonly h: number } = () => ({ w: window.innerWidth, h: window.innerHeight }),
): MirrorViewController {
  const doc = host.ownerDocument;

  const style = doc.createElement('style');
  style.textContent = mirrorCss();

  // The same video element the pose tracker reads. Only its look changes here.
  video.classList.add(MIRROR_CLS.video);
  video.style.transform = 'scaleX(-1)';
  video.style.objectFit = 'cover';
  const canvas = doc.createElement('canvas');
  canvas.className = MIRROR_CLS.canvas;
  canvas.setAttribute('aria-hidden', 'true');
  const wrapper = doc.createElement('div');
  wrapper.className = `${MIRROR_CLS.wrapper} ${MIRROR_CLS.off}`;
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.append(video, canvas);

  const button = doc.createElement('button');
  button.type = 'button';
  button.className = MIRROR_CLS.button;
  button.dataset['action'] = 'toggleMirror';
  button.setAttribute('aria-label', CAMERA_VIEW_LABEL);
  button.title = CAMERA_VIEW_TITLE;
  const icon = doc.createElement('span');
  icon.className = MIRROR_CLS.icon;
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon);
  button.addEventListener('click', () => onAction('toggleMirror'));

  host.append(style, wrapper, button);
  button.setAttribute('aria-pressed', 'true');

  let on = true;
  let lastState: RenderState | undefined;
  let lastJoints: MirrorJoints | undefined;

  function setLarge(large: boolean): void {
    if (large) host.setAttribute(MIRROR_LARGE_ATTR, MIRROR_LARGE_VALUE);
    else host.removeAttribute(MIRROR_LARGE_ATTR);
  }

  function park(): void {
    wrapper.classList.add(MIRROR_CLS.off);
    wrapper.style.left = '';
    wrapper.style.top = '';
    wrapper.style.width = '';
    wrapper.style.height = '';
    setLarge(false);
  }

  function draw(boxW: number, boxH: number): void {
    const ctx = canvas.getContext('2d');
    if (ctx === null) return;
    const w = Math.max(1, Math.round(boxW));
    const h = Math.max(1, Math.round(boxH));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    const joints = lastJoints;
    if (joints === undefined) return;
    const fit = coverFit(w, h, video.videoWidth, video.videoHeight);
    const at = (p: { readonly x: number; readonly y: number }): { x: number; y: number } => ({
      x: fit.x + p.x * fit.width,
      y: fit.y + p.y * fit.height,
    });
    const points = joints.points.map(at);
    ctx.strokeStyle = kit.colour;
    ctx.fillStyle = kit.colour;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(MIN_BONE_WIDTH_PX, BONE_WIDTH_FRACTION * h);
    for (const bone of kit.bones(joints.jointAlphas)) {
      const a = points[bone.from];
      const b = points[bone.to];
      if (a === undefined || b === undefined) continue;
      ctx.globalAlpha = bone.alpha;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    const radius = Math.max(MIN_JOINT_RADIUS_PX, JOINT_RADIUS_FRACTION * h);
    points.forEach((p, i) => {
      ctx.globalAlpha = joints.jointAlphas[i] ?? 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  // D18: the real bottom edge of the visible text, from layout boxes only (no video pixels).
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => remeasure());
  let measuredBottom = Number.NaN;

  function textZones(): HTMLElement[] {
    const zones = Array.from(host.querySelectorAll<HTMLElement>(`.${CLS.zone}[data-region]`));
    return zones.filter(
      (z) =>
        !z.hidden &&
        ['card', 'left', 'right'].includes(z.dataset['region'] ?? '') &&
        !z.classList.contains(CLS.figureOnly),
    );
  }

  function measureTextBottom(): number {
    let bottom = 0;
    for (const zone of textZones()) {
      observer?.observe(zone);
      const r = zone.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) bottom = Math.max(bottom, r.bottom);
    }
    return bottom;
  }

  function remeasure(): void {
    if (host.getAttribute(MIRROR_LARGE_ATTR) !== MIRROR_LARGE_VALUE) return;
    if (measureTextBottom() !== measuredBottom) layout();
  }

  /** Large_Mode: place the box under the measured text, or fall back to Step_Mode. */
  function refine(state: RenderState, plan: MirrorPlanLike): MirrorPlanLike {
    if (plan.mode !== 'large' || plan.box === undefined || kit.fit === undefined) return plan;
    setLarge(true); // the text moves to the top first, then it is measured
    measuredBottom = measureTextBottom();
    const { w, h } = size();
    const fitted = kit.fit(plan.box, measuredBottom, w, h);
    if (fitted !== undefined) return { mode: 'large', box: fitted };
    return kit.step === undefined ? plan : kit.step(state, w, h);
  }

  function layout(): void {
    button.setAttribute('aria-pressed', String(on));
    const state = lastState;
    // Keyboard_Mode has no camera: the view is hidden whatever the planner says (Requirement 2.6).
    const planned = state === undefined || !on || state.mode !== 'camera' ? undefined : kit.plan(state, size().w, size().h);
    const plan = state === undefined || planned === undefined ? undefined : refine(state, planned);
    const box = plan === undefined ? undefined : shownBox(plan);
    if (plan === undefined || box === undefined) {
      park();
      return;
    }
    wrapper.classList.remove(MIRROR_CLS.off);
    wrapper.style.left = `${box.x0}px`;
    wrapper.style.top = `${box.y0}px`;
    wrapper.style.width = `${box.x1 - box.x0}px`;
    wrapper.style.height = `${box.y1 - box.y0}px`;
    setLarge(plan.mode === 'large');
    draw(box.x1 - box.x0 - 2 * MIRROR_BORDER_PX, box.y1 - box.y0 - 2 * MIRROR_BORDER_PX);
  }

  return {
    update(state: RenderState, joints: MirrorJoints | undefined): void {
      lastState = state;
      lastJoints = joints;
      layout();
    },
    setOn(next: boolean): void {
      on = next;
      layout();
    },
    get on(): boolean {
      return on;
    },
    destroy(): void {
      observer?.disconnect();
      park();
      wrapper.remove();
      button.remove();
      style.remove();
    },
  };
}
