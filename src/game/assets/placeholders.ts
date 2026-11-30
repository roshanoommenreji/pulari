import type { PlaceholderKind } from './manifest';

/**
 * The one module that draws placeholder art. Simple shapes and flat colours,
 * abstract on purpose: the three ghosts are a wisp, a ring and a column, with
 * no faces, costume or weapons. Phaser's Graphics object satisfies
 * `ShapeSurface`, and a recording fake does in tests.
 */
export interface ShapeSurface {
  fillStyle(color: number, alpha?: number): unknown;
  lineStyle(width: number, color: number, alpha?: number): unknown;
  fillCircle(x: number, y: number, radius: number): unknown;
  fillRect(x: number, y: number, width: number, height: number): unknown;
  fillEllipse(x: number, y: number, width: number, height: number): unknown;
  fillTriangle(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): unknown;
  strokeCircle(x: number, y: number, radius: number): unknown;
}

/** Draws one placeholder centred on the origin; the caller positions and scales the object. */
export type PlaceholderDrawer = (g: ShapeSurface) => void;

export const PALETTE = Object.freeze({
  sun: 0xf2b84b,
  yakshi: 0x9fb4d6,
  odiyan: 0x8fbfa8,
  chathan: 0xc7a3c9,
  lamp: 0xf5c26b,
  lampCore: 0xfff0c2,
  wall: 0x3a3347,
  roof: 0x2a2436,
  window: 0xf0c470,
});

const drawDisc: PlaceholderDrawer = (g) => {
  g.fillStyle(PALETTE.sun, 1);
  g.fillCircle(0, 0, 110);
};

const drawWisp: PlaceholderDrawer = (g) => {
  g.fillStyle(PALETTE.yakshi, 1);
  g.fillEllipse(0, 0, 150, 240);
  g.fillTriangle(-75, 100, 75, 100, 0, 190);
};

const drawRing: PlaceholderDrawer = (g) => {
  g.lineStyle(26, PALETTE.odiyan, 1);
  g.strokeCircle(0, 0, 100);
};

const drawColumn: PlaceholderDrawer = (g) => {
  g.fillStyle(PALETTE.chathan, 1);
  g.fillRect(-55, -130, 110, 260);
};

const drawFlame: PlaceholderDrawer = (g) => {
  g.fillStyle(PALETTE.lamp, 1);
  g.fillEllipse(0, 0, 120, 190);
  g.fillStyle(PALETTE.lampCore, 1);
  g.fillEllipse(0, 20, 50, 90);
};

const drawHouse: PlaceholderDrawer = (g) => {
  g.fillStyle(PALETTE.wall, 1);
  g.fillRect(-280, -60, 560, 220);
  g.fillStyle(PALETTE.roof, 1);
  g.fillTriangle(-320, -60, 320, -60, 0, -190);
  g.fillStyle(PALETTE.window, 1);
  g.fillRect(-190, 0, 70, 90);
  g.fillRect(120, 0, 70, 90);
};

export const PLACEHOLDER_DRAWERS: Readonly<Record<PlaceholderKind, PlaceholderDrawer>> = Object.freeze({
  disc: drawDisc,
  wisp: drawWisp,
  ring: drawRing,
  column: drawColumn,
  flame: drawFlame,
  house: drawHouse,
});
