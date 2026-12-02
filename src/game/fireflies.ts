/**
 * Fireflies and mist (haunted-ui-and-audio, Requirements 4.2 and 4.3; caps 17.1;
 * flash rules 16.3 and 16.4). Pure: no Phaser, no DOM global, no storage, no clock.
 *
 * Fireflies drift in two yards on either side of the Sun_Path and below the
 * ghosts' heads, and fade out between sun height 0.2 and 0.7. Mist is a low
 * haze that fades out between 0.3 and 0.8.
 */
import { clamp01 } from './assets/storyMath';
import { particleCap } from './effectsLevel';
import type { EffectsLevel } from './effectsLevel';
import { smokeBudget } from './ghostMotion';
import { hash01 } from './hash';
import { starParticleCount } from './stars';

export const FIREFLIES_MAX: Readonly<Record<EffectsLevel, number>> = Object.freeze({
  full: 14,
  reduced: 6,
  minimal: 0,
  still: 0,
});

export const FIREFLY_FADE_FROM = 0.2;
export const FIREFLY_GONE_AT = 0.7;
export const MIST_FADE_FROM = 0.3;
export const MIST_GONE_AT = 0.8;

/** Largest drift of a firefly from its home, in logical px. */
export const FIREFLY_DRIFT = Object.freeze({ x: 30, y: 25 });
/** Homes: two yards left and right of the Sun_Path (x 850 to 1070), all below y 330. */
export const FIREFLY_YARDS = Object.freeze({
  left: Object.freeze({ x0: 180, x1: 800 }),
  right: Object.freeze({ x0: 1120, x1: 1740 }),
  y0: 330,
  y1: 530,
});
/**
 * Slowest and fastest glow fade, per second. The glow is a gentle fade, not a
 * flash (design, decision A19): each firefly has its own frequency and phase.
 */
export const FIREFLY_GLOW_MIN_HZ = 0.05;
export const FIREFLY_GLOW_MAX_HZ = 0.15;
/** Dimmest glow as a share of the firefly's brightness. */
export const FIREFLY_GLOW_FLOOR = 0.4;

/**
 * The largest brightness change of any firefly's glow within `stepMs`, in
 * percent of full brightness (the sine's steepest slope times the step).
 */
export function fireflyMaxStepChangePct(stepMs: number): number {
  const slopePerSecond = 0.5 * (1 - FIREFLY_GLOW_FLOOR) * 2 * Math.PI * FIREFLY_GLOW_MAX_HZ;
  return slopePerSecond * (Math.max(0, stepMs) / 1000) * 100;
}

export interface Firefly {
  readonly homeX: number;
  readonly homeY: number;
  readonly radius: number;
  readonly base: number;
  readonly phase: number;
  readonly hz: number;
  readonly driftHz: number;
}

/** The same 14 fireflies every time (seeded). The first `fireflyBudget` of them are drawn. */
export const FIREFLIES: readonly Firefly[] = Object.freeze(
  Array.from({ length: FIREFLIES_MAX.full }, (_, i): Firefly => {
    const h = (n: number): number => hash01(i * 8 + n + 9000);
    const yard = i % 2 === 0 ? FIREFLY_YARDS.left : FIREFLY_YARDS.right;
    return Object.freeze({
      homeX: Math.round(yard.x0 + (yard.x1 - yard.x0) * h(0)),
      homeY: Math.round(FIREFLY_YARDS.y0 + (FIREFLY_YARDS.y1 - FIREFLY_YARDS.y0) * h(1)),
      radius: 2 + 1.5 * h(2),
      base: 0.7 + 0.3 * h(3),
      phase: 2 * Math.PI * h(4),
      hz: FIREFLY_GLOW_MIN_HZ + (FIREFLY_GLOW_MAX_HZ - FIREFLY_GLOW_MIN_HZ) * h(5),
      driftHz: 0.05 + 0.05 * h(6),
    });
  }),
);

function smoothFade(sunHeight: number, from: number, gone: number): number {
  const t = clamp01((clamp01(sunHeight) - from) / (gone - from));
  return 1 - t * t * (3 - 2 * t);
}

/** Share of fireflies shown at a sun height: 1 up to 0.2, 0 from 0.7. */
export function fireflyFade(sunHeight: number): number {
  return smoothFade(sunHeight, FIREFLY_FADE_FROM, FIREFLY_GONE_AT);
}

/** Share of the mist shown at a sun height: 1 up to 0.3, 0 from 0.8. */
export function mistFade(sunHeight: number): number {
  return smoothFade(sunHeight, MIST_FADE_FROM, MIST_GONE_AT);
}

/**
 * How many fireflies may be drawn at a level: the level's maximum, and never
 * more than the room left under `particleCap` after the stars and the smoke.
 */
export function fireflyBudget(level: EffectsLevel): number {
  const room = Math.max(0, particleCap(level) - starParticleCount(level) - smokeBudget(level));
  return Math.min(FIREFLIES_MAX[level], room);
}

export interface FireflyDraw {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly alpha: number;
}

function finiteTime(ms: number): number {
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** The fireflies to draw (alpha above 0) at a time, sun height and level. Empty when the sun is at 0.7 or above. */
export function fireflyDraws(elapsedMs: number, sunHeight: number, level: EffectsLevel): readonly FireflyDraw[] {
  const count = fireflyBudget(level);
  const fade = fireflyFade(sunHeight);
  if (count === 0 || fade <= 0) return [];
  const t = finiteTime(elapsedMs) / 1000;
  const out: FireflyDraw[] = [];
  for (const f of FIREFLIES.slice(0, count)) {
    const wave = 0.5 + 0.5 * Math.sin(2 * Math.PI * f.hz * t + f.phase);
    const alpha = fade * f.base * (FIREFLY_GLOW_FLOOR + (1 - FIREFLY_GLOW_FLOOR) * wave);
    if (alpha <= 0) continue;
    out.push({
      x: f.homeX + FIREFLY_DRIFT.x * Math.sin(2 * Math.PI * f.driftHz * t + f.phase),
      y: f.homeY + FIREFLY_DRIFT.y * Math.sin(2 * Math.PI * f.driftHz * 1.3 * t + f.phase * 2),
      radius: f.radius,
      alpha,
    });
  }
  return out;
}

/** Largest sideways mist drift at `full`, in logical px. */
export const MIST_DRIFT = 60;
/** Brightest mist alpha at the centre of a blob (was a flat 0.12 before the feathering, task 7.4). */
export const MIST_PEAK = 0.1;

/**
 * Mist alpha at the normalised elliptical distance `u` from the blob centre:
 * `MIST_PEAK * (1 - u^2)^2` below 1, 0 from 1 on. The value and its slope are both 0
 * at u = 1, so no edge shows (Requirement 4.9).
 */
export function mistAlpha(u: number): number {
  if (!(u < 1)) return 0;
  const v = Math.max(0, u);
  const k = 1 - v * v;
  return MIST_PEAK * k * k;
}

/**
 * The mist texture, in px. The falloff ellipse (halfW by halfH) sits inside the canvas with
 * transparent padding on every side, so the canvas never clips a non-zero alpha.
 */
export const MIST_TEXTURE = Object.freeze({ width: 1600, height: 256, halfW: 760, halfH: 112 });
/** The mist band, below the roofline (y 562) so the Sun_Path stays clear. */
export const MIST_BAND = Object.freeze({ y0: 620, y1: 780 });
export const MIST_BLOB_COUNT = 5;
const MIST_BLOBS = MIST_BLOB_COUNT;

export interface MistDraw {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly alpha: number;
}

/** The mist blobs at a time, sun height and level. Empty at `minimal` and once the sun is at 0.8 or above. */
export function mistDraws(elapsedMs: number, sunHeight: number, level: EffectsLevel): readonly MistDraw[] {
  const fade = mistFade(sunHeight);
  if (level === 'minimal' || fade <= 0) return [];
  const t = level === 'full' ? finiteTime(elapsedMs) / 1000 : 0;
  const out: MistDraw[] = [];
  for (let i = 0; i < MIST_BLOBS; i++) {
    const h = (n: number): number => hash01(i * 4 + n + 9500);
    const drift = level === 'full' ? MIST_DRIFT * Math.sin(2 * Math.PI * (0.02 + 0.02 * h(0)) * t + 2 * Math.PI * h(1)) : 0;
    out.push({
      x: 240 + (i * 1440) / (MIST_BLOBS - 1) + drift,
      y: MIST_BAND.y0 + (MIST_BAND.y1 - MIST_BAND.y0) * h(2),
      // Half-width at least twice the old 260 to 380; half-height unchanged (low).
      rx: 520 + 240 * h(3),
      ry: 50 + 20 * h(0),
      // A share (at most 1) of the texture, which already carries MIST_PEAK.
      alpha: fade * (0.6 + 0.4 * h(1)),
    });
  }
  return out;
}

/** Counted particles of the three night effects together. Never above the cap. */
export function nightParticleCount(level: EffectsLevel): number {
  return starParticleCount(level) + smokeBudget(level) + fireflyBudget(level);
}
