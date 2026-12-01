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

/**
 * The channel for move figures: a function the composition root (`main.ts`)
 * passes in, built from `moveFigureShape` in `src/game/figures.ts`. The
 * overlay calls it with the current move, the figure size, the prompted side,
 * the milliseconds since the figure appeared (the overlay's own render-loop
 * time) and the reduced-motion flag; it returns plain numbers to draw, or
 * `undefined` when the move has no figure.
 */
export type MoveFigureSource = (
  moveId: MoveRender['moveId'],
  size: 'full' | 'compact',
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
