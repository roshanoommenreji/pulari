/**
 * Draws a projected figure as an inline SVG: thin bones, a dot on each joint
 * and a ring for the head. The shape is plain numbers; it is built in
 * `src/game/figures.ts` and passed in by `main.ts`, so this file imports
 * nothing from `src/game`. The stroke and the glow come from the stylesheet
 * (`overlayStyles.ts`). The drawing is decorative: it is hidden from screen
 * readers, because the line beside it says the same thing in words.
 */

import type { MoveRender } from '../session/renderState';

export interface FigureShape {
  readonly width: number;
  readonly height: number;
  readonly bones: ReadonlyArray<{ readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number }>;
  readonly joints: ReadonlyArray<{ readonly x: number; readonly y: number }>;
  readonly head: { readonly x: number; readonly y: number; readonly r: number };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Bone width and joint dot radius, in the shape's units (one unit is five shoulder widths). */
export const BONE_WIDTH = 0.022;
export const JOINT_RADIUS = 0.03;

/** Limb thickness of the Intro_Card figure, in vh. A non-scaling stroke, so it does not follow the frame's size. */
export const INTRO_LIMB_VH = 1.2;

/**
 * The size of the Intro_Card figure's box inside its slot. The composition
 * root passes `introFigureBox` from `src/game/figures.ts` (this file imports
 * nothing from `src/game`). It takes the slot's pixel size and the frame's
 * width over height, and returns the box in pixels.
 */
export type IntroFigureBoxFn = (
  slotW: number,
  slotH: number,
  frameAspect: number,
) => { readonly width: number; readonly height: number };

/**
 * Sizes and centres a move figure SVG in its slot (absolute positioning, set
 * by the stylesheet) with the box from `box`. Does nothing for a slot that has
 * no size yet. Writes a style only when its value changes.
 */
export function sizeFigureSvg(
  svg: SVGSVGElement,
  slotW: number,
  slotH: number,
  shape: FigureShape,
  box: IntroFigureBoxFn,
): void {
  if (!(slotW > 0) || !(slotH > 0) || !(shape.height > 0)) return;
  const b = box(slotW, slotH, shape.width / shape.height);
  const set = (name: 'left' | 'top' | 'width' | 'height', px: number): void => {
    const value = `${+px.toFixed(2)}px`;
    if (svg.style[name] !== value) svg.style[name] = value;
  };
  set('width', b.width);
  set('height', b.height);
  set('left', (slotW - b.width) / 2);
  set('top', (slotH - b.height) / 2);
}

/**
 * The channel for move figures: a function the composition root (`main.ts`)
 * passes in, built from `moveFigureShape` in `src/game/figures.ts`. The
 * overlay calls it with the current move, the prompted side,
 * the milliseconds since the figure appeared (the overlay's own render-loop
 * time) and the reduced-motion flag; it returns plain numbers to draw, or
 * `undefined` when the move has no figure.
 */
export type MoveFigureSource = (
  moveId: MoveRender['moveId'],
  side: MoveRender['side'],
  elapsedMs: number,
  reducedMotion: boolean,
) => FigureShape | undefined;

/**
 * Moves an existing figure SVG (made by `createFigureSvg` from a shape with
 * the same number of bones and joints) to a new shape, in place. The viewBox
 * changes only when the move changes; the elements are reused every frame.
 */
export function updateFigureSvg(svg: SVGSVGElement, shape: FigureShape): void {
  const num = (n: number): string => String(+n.toFixed(4));
  const box = `0 0 ${num(shape.width)} ${num(shape.height)}`;
  if (svg.getAttribute('viewBox') !== box) svg.setAttribute('viewBox', box);
  const lines = svg.querySelectorAll('line');
  shape.bones.forEach((b, i) => {
    const el = lines[i];
    if (el === undefined) return;
    el.setAttribute('x1', num(b.x1));
    el.setAttribute('y1', num(b.y1));
    el.setAttribute('x2', num(b.x2));
    el.setAttribute('y2', num(b.y2));
  });
  const circles = svg.querySelectorAll('circle');
  shape.joints.forEach((j, i) => {
    const el = circles[i];
    if (el === undefined) return;
    el.setAttribute('cx', num(j.x));
    el.setAttribute('cy', num(j.y));
  });
  const head = circles[shape.joints.length];
  if (head !== undefined) {
    head.setAttribute('cx', num(shape.head.x));
    head.setAttribute('cy', num(shape.head.y));
    head.setAttribute('r', num(shape.head.r));
  }
}

export function createFigureSvg(doc: Document, shape: FigureShape, className: string): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('viewBox', `0 0 ${+shape.width.toFixed(4)} ${+shape.height.toFixed(4)}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.style.aspectRatio = `${+shape.width.toFixed(4)} / ${+shape.height.toFixed(4)}`;
  const num = (n: number): string => String(+n.toFixed(4));
  const add = (tag: string, attrs: Record<string, string>): void => {
    const el = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    svg.append(el);
  };
  for (const b of shape.bones) {
    add('line', { x1: num(b.x1), y1: num(b.y1), x2: num(b.x2), y2: num(b.y2), 'stroke-width': String(BONE_WIDTH) });
  }
  for (const j of shape.joints) add('circle', { cx: num(j.x), cy: num(j.y), r: String(JOINT_RADIUS), 'stroke-width': '0' });
  add('circle', { cx: num(shape.head.x), cy: num(shape.head.y), r: num(shape.head.r), fill: 'none', 'stroke-width': String(BONE_WIDTH) });
  return svg;
}
