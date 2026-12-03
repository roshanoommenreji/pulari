import {
  BLOCK_GAP_VH,
  FIGURE_RESERVE,
  FILL_BAR_VH,
  PADDING_VH,
  TYPE_SCALE,
  regionMaxWidth,
  regionRect,
  typePx,
} from './hudLayout';
import type { DockKind, HudLayout, Region, RegionPlan, TextBlock, TypeRole } from './hudLayout';

/**
 * A pure estimate of how tall and how wide the overlay text is (design:
 * Overflow check, D67, D76). No DOM and no font metrics: it assumes an
 * average glyph width of 0.50 em for regular text and 0.54 em for bold text
 * and a line height of 1.2 em. The user measured Segoe UI at 0.435 em
 * regular and 0.467 em bold, so these keep a margin of about 15%. The
 * estimate cannot prove anything about the real font on the player's machine,
 * browser zoom or a user font-size override; Requirement 24, criterion 16
 * stays a manual check in a real browser.
 */

export const GLYPH_WIDTH_REGULAR_EM = 0.5;
export const GLYPH_WIDTH_BOLD_EM = 0.54;
export const LINE_HEIGHT_EM = 1.2;
/** Button padding, border and minimum height, in em (see `overlayStyles.ts`). */
export const BUTTON_PAD_X_EM = 0.8;
export const BUTTON_PAD_Y_EM = 0.25;
export const BUTTON_BORDER_EM = 0.1;
export const BUTTON_MIN_HEIGHT_EM = 1.9;
/** Hint padding, in em. */
export const HINT_PAD_X_EM = 0.75;
export const HINT_PAD_Y_EM = 0.4;

const PERCENT = 100;

/** The assumed average glyph width, in em, for regular or bold text. */
export function glyphWidthEm(bold: boolean): number {
  return bold ? GLYPH_WIDTH_BOLD_EM : GLYPH_WIDTH_REGULAR_EM;
}

/**
 * Wraps text greedily by words at the assumed glyph width. A word longer
 * than the width is broken by characters (`overflow-wrap: anywhere`).
 */
export function wrapLines(text: string, fontPx: number, widthPx: number, bold = false): string[] {
  const perLine = Math.max(1, Math.floor(widthPx / (glyphWidthEm(bold) * fontPx)));
  const lines: string[] = [];
  let current = '';
  const flush = (): void => {
    if (current !== '') lines.push(current);
    current = '';
  };
  for (const word of text.split(/\s+/).filter((w) => w !== '')) {
    let rest = word;
    if (rest.length > perLine) {
      // A word wider than the line starts a new line and is broken by characters.
      flush();
      while (rest.length > perLine) {
        lines.push(rest.slice(0, perLine));
        rest = rest.slice(perLine);
      }
    }
    if (current === '') current = rest;
    else if (current.length + 1 + rest.length <= perLine) current = `${current} ${rest}`;
    else {
      flush();
      current = rest;
    }
  }
  flush();
  return lines;
}

export function lineWidthPx(line: string, fontPx: number, bold = false): number {
  return line.length * glyphWidthEm(bold) * fontPx;
}

export interface Estimate {
  readonly heightPx: number;
  /** The widest estimated line. */
  readonly widestLinePx: number;
}

/** Height and widest line of a block of wrapped text. */
export function estimateText(text: string, fontPx: number, widthPx: number, bold = false): Estimate {
  const lines = wrapLines(text, fontPx, widthPx, bold);
  return {
    heightPx: lines.length * LINE_HEIGHT_EM * fontPx,
    widestLinePx: Math.max(0, ...lines.map((l) => lineWidthPx(l, fontPx, bold))),
  };
}

/** The pixel size and weight of a role at a viewport height. */
function roleStyle(role: TypeRole, viewportH: number): { fontPx: number; bold: boolean } {
  return { fontPx: typePx(role, viewportH), bold: TYPE_SCALE[role].bold };
}

/** Buttons in a flex row with a wrap, one gap in both directions. Labels are bold. */
export function estimateButtons(labels: ReadonlyArray<string>, fontPx: number, widthPx: number, gapPx: number): Estimate {
  if (labels.length === 0) return { heightPx: 0, widestLinePx: 0 };
  const chromeX = (2 * BUTTON_PAD_X_EM + 2 * BUTTON_BORDER_EM) * fontPx;
  const chromeY = (2 * BUTTON_PAD_Y_EM + 2 * BUTTON_BORDER_EM) * fontPx;
  let rowWidth = 0;
  let rowHeight = 0;
  let height = 0;
  let widest = 0;
  let rows = 0;
  for (const label of labels) {
    const inner = estimateText(label, fontPx, Math.max(1, widthPx - chromeX), true);
    const w = Math.min(widthPx, inner.widestLinePx + chromeX);
    const h = Math.max(BUTTON_MIN_HEIGHT_EM * fontPx, inner.heightPx + chromeY);
    const fits = rowWidth === 0 || rowWidth + gapPx + w <= widthPx;
    if (!fits) {
      height += rowHeight;
      widest = Math.max(widest, rowWidth);
      rows += 1;
      rowWidth = 0;
      rowHeight = 0;
    }
    rowWidth += (rowWidth === 0 ? 0 : gapPx) + w;
    rowHeight = Math.max(rowHeight, h);
  }
  height += rowHeight;
  widest = Math.max(widest, rowWidth);
  rows += 1;
  return { heightPx: height + (rows - 1) * gapPx, widestLinePx: widest };
}

function estimateBlock(block: TextBlock, layout: HudLayout, viewportH: number, widthPx: number): Estimate {
  const gap = (BLOCK_GAP_VH / PERCENT) * viewportH;
  switch (block.kind) {
    case 'headline': {
      const big = layout === 'card' || layout === 'dock';
      const { fontPx, bold } = roleStyle(big ? 'headline' : 'moveHeadline', viewportH);
      return estimateText(block.text, fontPx, widthPx, bold);
    }
    case 'line': {
      // The instruction and the gentler line of the Intro_Card keep the Figure_Reserve free.
      const { fontPx, bold } = roleStyle('body', viewportH);
      const width = block.reserve ? widthPx * (1 - FIGURE_RESERVE) : widthPx;
      return estimateText(block.text, fontPx, width, bold);
    }
    case 'countdown': {
      const { fontPx, bold } = roleStyle('body', viewportH);
      return estimateText(block.text, fontPx, widthPx, bold);
    }
    case 'row': {
      // The target line and the countdown share one flex row that wraps when it must.
      const { fontPx, bold } = roleStyle('body', viewportH);
      const parts = block.texts.map((t) => estimateText(t, fontPx, widthPx, bold));
      const sideBySide = parts.reduce((sum, p) => sum + p.widestLinePx, 0) + (parts.length - 1) * gap <= widthPx;
      return sideBySide
        ? {
            heightPx: Math.max(...parts.map((p) => p.heightPx)),
            widestLinePx: parts.reduce((sum, p) => sum + p.widestLinePx, 0) + (parts.length - 1) * gap,
          }
        : {
            heightPx: parts.reduce((sum, p) => sum + p.heightPx, 0) + (parts.length - 1) * gap,
            widestLinePx: Math.max(...parts.map((p) => p.widestLinePx)),
          };
    }
    case 'count': {
      const { fontPx, bold } = roleStyle('count', viewportH);
      const text = estimateText(block.text, fontPx, widthPx, bold);
      const bar = (FILL_BAR_VH / PERCENT) * viewportH;
      return { heightPx: text.heightPx + gap + bar, widestLinePx: text.widestLinePx };
    }
    case 'meterBar':
      return { heightPx: (FILL_BAR_VH / PERCENT) * viewportH, widestLinePx: 0 };
    case 'hint': {
      const { fontPx, bold } = roleStyle('body', viewportH);
      const padX = 2 * HINT_PAD_X_EM * fontPx;
      const text = estimateText(block.text, fontPx, Math.max(1, widthPx - padX), bold);
      return { heightPx: text.heightPx + 2 * HINT_PAD_Y_EM * fontPx, widestLinePx: text.widestLinePx + padX };
    }
  }
}

export interface RegionEstimate {
  readonly region: Region;
  /** Height of the padding, the blocks, the gaps and the buttons. */
  readonly heightPx: number;
  readonly widestLinePx: number;
  /** The room the region has. */
  readonly availableHeightPx: number;
  readonly availableWidthPx: number;
  readonly fitsHeight: boolean;
  readonly fitsWidth: boolean;
}

/** Estimates one region of a plan at a viewport size. */
export function estimateRegion(
  layout: HudLayout,
  plan: RegionPlan,
  viewportW: number,
  viewportH: number,
  dock: DockKind = 'title',
): RegionEstimate {
  const rect = regionRect(plan.region, viewportW, viewportH, dock);
  const pad = (PADDING_VH / PERCENT) * viewportH;
  const gap = (BLOCK_GAP_VH / PERCENT) * viewportH;
  const availableWidthPx = regionMaxWidth(plan.region, viewportW, viewportH, dock);
  const availableHeightPx = rect.y1 - rect.y0;
  const innerWidth = availableWidthPx - 2 * pad;
  const parts: Estimate[] = plan.blocks.map((b) => estimateBlock(b, layout, viewportH, innerWidth));
  if (plan.buttons.length > 0) {
    parts.push(estimateButtons(plan.buttons, typePx('button', viewportH), innerWidth, gap));
  }
  const heightPx = 2 * pad + parts.reduce((sum, p) => sum + p.heightPx, 0) + Math.max(0, parts.length - 1) * gap;
  const widestLinePx = Math.max(0, ...parts.map((p) => p.widestLinePx)) + 2 * pad;
  return {
    region: plan.region,
    heightPx,
    widestLinePx,
    availableHeightPx,
    availableWidthPx,
    fitsHeight: heightPx <= availableHeightPx,
    fitsWidth: widestLinePx <= availableWidthPx,
  };
}
