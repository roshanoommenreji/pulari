/**
 * Ghost motion and Odiyan's smoke (haunted-ui-and-audio, Requirements 5.2, 5.5,
 * 16 and 17). Pure: no Phaser, no DOM global, no storage, no clock. The scene
 * passes elapsed milliseconds and the Effects_Level, and draws what these return.
 *
 * Yakshi sways, Odiyan stomps and puffs smoke, Chathan darts. Every offset is
 * clamped to the largest motion of the design table, the same numbers that
 * build `GHOST_BOXES`, so a ghost never leaves its box. At the `still` level
 * nothing moves: the ghosts only fade (the scene drives that through alpha).
 */
import { GHOST_BOXES, GHOST_CENTRES, GHOST_MOTION } from './assets/storyMath';
import type { GhostName } from './assets/storyMath';
import type { EffectsLevel } from './effectsLevel';
import { particleCap } from './effectsLevel';
import { hash01 } from './hash';
import { starParticleCount } from './stars';

export interface Offset {
  readonly dx: number;
  readonly dy: number;
}

const ZERO: Offset = Object.freeze({ dx: 0, dy: 0 });

/** The largest body offset of each ghost: a subset of `GHOST_MOTION`, which also holds Odiyan's smoke. */
export const BODY_LIMITS: Readonly<Record<GhostName, { readonly dxMax: number; readonly dyMin: number; readonly dyMax: number }>> =
  Object.freeze({
    yakshi: Object.freeze({ dxMax: 18, dyMin: -6, dyMax: 6 }),
    odiyan: Object.freeze({ dxMax: 0, dyMin: -10, dyMax: 0 }),
    chathan: Object.freeze({ dxMax: 40, dyMin: -40, dyMax: 40 }),
  });

/** Odiyan's stomp lands once per this many ms; each landing starts one smoke puff. */
export const STOMP_PERIOD_MS = 1800;
/** How long one puff lasts. */
export const PUFF_MS = 900;
/** Fewest and most particles in one puff. */
export const PUFF_PARTICLES_MAX = 8;
/** Largest smoke particle radius in logical px; positions keep the whole particle inside the box. */
export const SMOKE_RADIUS_MAX = 8;
/** Peak alpha of a smoke particle. The fade is slow (over `PUFF_MS`), so it is not a flash. */
export const SMOKE_ALPHA_MAX = 0.45;

function finiteTime(ms: number): number {
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

const DART_SEGMENTS = 8;
const DART_MIN_MS = 500;
const DART_SPAN_MS = 400; // segments last 500 to 900 ms
const DART_DURATIONS: readonly number[] = Object.freeze(
  Array.from({ length: DART_SEGMENTS }, (_, i) => DART_MIN_MS + Math.floor(DART_SPAN_MS * hash01(1000 + i))),
);
const DART_CYCLE_MS = DART_DURATIONS.reduce((a, b) => a + b, 0);

/** Waypoint `k` of Chathan's walk, in [-40, 40] on each axis. */
function dartWaypoint(k: number): Offset {
  const lim = BODY_LIMITS.chathan;
  return {
    dx: (hash01(k * 2 + 1) * 2 - 1) * lim.dxMax,
    dy: (hash01(k * 2 + 2) * 2 - 1) * lim.dyMax,
  };
}

/** Chathan: quick darts between pseudo-random waypoints, re-targeted every 500 to 900 ms. */
function dartOffset(elapsedMs: number): Offset {
  const cycle = Math.floor(elapsedMs / DART_CYCLE_MS);
  let t = elapsedMs - cycle * DART_CYCLE_MS;
  let seg = 0;
  while (seg < DART_SEGMENTS - 1 && t >= (DART_DURATIONS[seg] as number)) {
    t -= DART_DURATIONS[seg] as number;
    seg++;
  }
  const k = cycle * DART_SEGMENTS + seg;
  const from = dartWaypoint(k);
  const to = dartWaypoint(k + 1);
  const u = smoothstep(t / (DART_DURATIONS[seg] as number));
  return { dx: from.dx + (to.dx - from.dx) * u, dy: from.dy + (to.dy - from.dy) * u };
}

/**
 * Offset of a ghost's image from its resting anchor, in logical px.
 * Yakshi: a slow sway. Odiyan: a stomp, up to 10 px and back to the ground
 * (dy from -10 to 0), landing every `STOMP_PERIOD_MS`. Chathan: quick darts.
 * Always inside `BODY_LIMITS`; exactly zero at the `still` level.
 */
export function ghostOffset(ghost: GhostName, elapsedMs: number, level: EffectsLevel): Offset {
  if (level === 'still') return ZERO;
  const t = finiteTime(elapsedMs);
  const lim = BODY_LIMITS[ghost];
  let raw: Offset;
  switch (ghost) {
    case 'yakshi':
      raw = { dx: 18 * Math.sin(t / 1400), dy: 6 * Math.sin(t / 2600) };
      break;
    case 'odiyan':
      raw = { dx: 0, dy: -10 * Math.abs(Math.sin((Math.PI * t) / STOMP_PERIOD_MS)) };
      break;
    case 'chathan':
      raw = dartOffset(t);
      break;
  }
  return {
    dx: clamp(raw.dx, -lim.dxMax, lim.dxMax),
    dy: clamp(raw.dy, lim.dyMin, lim.dyMax),
  };
}

/** One smoke particle, relative to Odiyan's resting anchor (bottom centre of the image). */
export interface SmokeParticle {
  readonly dx: number;
  readonly dy: number;
  readonly radius: number;
  readonly alpha: number;
}

/**
 * How many smoke particles one puff may draw at a level. Smoke counts against
 * the particle cap together with the stars (`starParticleCount`): the two never
 * add up to more than `particleCap(level)`. Zero at `minimal` and `still`.
 */
export function smokeBudget(level: EffectsLevel): number {
  const room = Math.max(0, particleCap(level) - starParticleCount(level));
  return Math.min(PUFF_PARTICLES_MAX, room);
}

/**
 * Odiyan's smoke at `elapsedMs`: the puff that started at the last stomp
 * landing. Particles spread to each side of the feet (up to 40 px past the
 * image) and a little below them (up to 20 px), and each one stays inside the
 * ghost's box even at the stomp's highest point.
 */
export function smokePuff(elapsedMs: number, level: EffectsLevel): readonly SmokeParticle[] {
  const count = smokeBudget(level);
  if (count === 0) return [];
  const t = finiteTime(elapsedMs);
  const age = t % STOMP_PERIOD_MS;
  if (age >= PUFF_MS) return [];
  const p = age / PUFF_MS;
  const box = GHOST_BOXES.odiyan;
  const cx = GHOST_CENTRES.odiyan.x;
  const reach = Math.min(cx - box.x0, box.x1 - cx);
  const below = GHOST_MOTION.odiyan.down;
  const landing = Math.floor(t / STOMP_PERIOD_MS);
  const fadeIn = Math.min(1, p / 0.15);
  const out: SmokeParticle[] = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const f = hash01(landing * 31 + i);
    const radius = 4 + (SMOKE_RADIUS_MAX - 4) * hash01(landing * 31 + i + 500);
    const start = 50 + 20 * f;
    const dxRaw = side * (start + (reach - radius - start) * smoothstep(p) * (0.55 + 0.45 * f));
    const dyRaw = below - radius - (below - radius + 30) * smoothstep(p) * (0.3 + 0.7 * f);
    out.push({
      dx: clamp(dxRaw, -(reach - radius), reach - radius),
      dy: clamp(dyRaw, -30, below - radius),
      radius,
      alpha: SMOKE_ALPHA_MAX * fadeIn * (1 - p),
    });
  }
  return out;
}

/** Total of counted particles on screen at most: stars plus one puff. Never above the cap. */
export function countedParticles(level: EffectsLevel): number {
  return starParticleCount(level) + smokeBudget(level);
}
