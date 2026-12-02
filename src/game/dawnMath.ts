/**
 * Dawn visuals, pure (haunted-ui-and-audio, Requirements 3.7, 15.1, 15.3).
 * The sun's glow swell and the birds. No Phaser, no DOM global, no storage.
 */
import type { Box } from './assets/storyMath';
import type { EffectsLevel } from './effectsLevel';

/** The glow texture's scale before and after the swell (Requirement 3.7). */
export const GLOW_SCALE_FROM = 1;
export const GLOW_SCALE_TO = 1.6;
/** The swell lasts 3 s. When the flash limiter refuses it, it takes twice as long, a gentler change. */
export const GLOW_SWELL_MS = 3000;
export const GLOW_SWELL_GENTLE_MS = 6000;

/** How long the swell takes: the gentle length when the limiter refused it or at the `still` level. */
export function glowSwellMs(granted: boolean, level: EffectsLevel): number {
  return granted && level !== 'still' ? GLOW_SWELL_MS : GLOW_SWELL_GENTLE_MS;
}

/** The glow scale `elapsedMs` after the dawn began: a smooth ease from 1 to 1.6, then held. */
export function glowSwellScale(elapsedMs: number, durationMs: number): number {
  if (!(durationMs > 0)) return GLOW_SCALE_TO;
  const f = Number.isFinite(elapsedMs) ? Math.min(Math.max(elapsedMs / durationMs, 0), 1) : 0;
  const eased = f * f * (3 - 2 * f);
  return GLOW_SCALE_FROM + (GLOW_SCALE_TO - GLOW_SCALE_FROM) * eased;
}

/** The most birds at each level (Requirement 15.3). */
export const BIRD_CAPS: Readonly<Record<EffectsLevel, number>> = Object.freeze({
  full: 6,
  reduced: 3,
  minimal: 0,
  still: 0,
});

export function birdCap(level: EffectsLevel): number {
  return BIRD_CAPS[level];
}

/** The sky band the birds fly in, in logical y: below the highest crop and above every Dock_Panel. */
export const BIRD_Y_MIN = 170;
export const BIRD_Y_MAX = 380;
/** Largest vertical bob and the half-wingspan of a bird, in logical px. */
export const BIRD_BOB = 14;
export const BIRD_SPAN = 22;
/** Birds fade in over this long after the dawn begins, and at the two ends of their crossing. */
const BIRD_FADE_IN_MS = 1500;
const BIRD_EDGE_FADE_PX = 120;

export interface BirdDraw {
  readonly x: number;
  readonly y: number;
  /** 0 to 1, how far the wings are raised. */
  readonly flap: number;
  readonly alpha: number;
  readonly span: number;
}

/** One bird's fixed track: lane height, speed, flap rate and start delay. Seeded by index, so no random. */
function track(i: number): { y: number; speed: number; flapHz: number; delayMs: number; phase: number } {
  const lanes = BIRD_CAPS.full;
  return {
    y: BIRD_Y_MIN + BIRD_BOB + ((BIRD_Y_MAX - BIRD_Y_MIN - 2 * BIRD_BOB) * ((i * 5) % lanes)) / (lanes - 1),
    speed: 70 + ((i * 37) % 5) * 12,
    flapHz: 1.4 + ((i * 3) % 4) * 0.25,
    delayMs: i * 1300,
    phase: i * 1.7,
  };
}

/**
 * The birds `sinceDawnMs` after the dawn began, crossing the visible sky from left to
 * right and looping. At most `birdCap(level)` of them, all inside `view` horizontally
 * (they fade at its edges) and inside the sky band vertically. None at `minimal` and `still`.
 */
export function birdDraws(sinceDawnMs: number, level: EffectsLevel, view: Box): BirdDraw[] {
  const n = birdCap(level);
  if (n === 0 || !(sinceDawnMs >= 0)) return [];
  const width = view.x1 - view.x0;
  if (!(width > 2 * BIRD_SPAN)) return [];
  const out: BirdDraw[] = [];
  for (let i = 0; i < n; i++) {
    const b = track(i);
    const t = sinceDawnMs - b.delayMs;
    if (t < 0) continue;
    const range = width - 2 * BIRD_SPAN;
    const along = ((b.speed * t) / 1000) % range;
    const x = view.x0 + BIRD_SPAN + along;
    const y = b.y + BIRD_BOB * Math.sin(t / 1100 + b.phase);
    const edge = Math.min(along, range - along) / BIRD_EDGE_FADE_PX;
    const alpha = Math.min(1, edge) * Math.min(1, sinceDawnMs / BIRD_FADE_IN_MS) * 0.9;
    const flap = level === 'full' ? 0.5 + 0.5 * Math.sin(2 * Math.PI * b.flapHz * (t / 1000) + b.phase) : 0.5;
    out.push({ x, y, flap, alpha: Math.max(0, alpha), span: BIRD_SPAN });
  }
  return out;
}
