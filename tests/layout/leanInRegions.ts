// Shared by the Lean_In layout test (haunted-story task 2.3): the protected regions at a viewport size, and
// the first fraction of the lean-in ramp at which a ghost's box meets one of them. Pure, node environment.
import type { MoveId } from '../../src/detector';
import {
  GHOST_BOXES,
  SUN_PATH_BOX,
  captionBox,
  coverTransform,
  leanGhostBox,
  logicalToViewport,
  visibleRect,
} from '../../src/game/assets/storyMath';
import type { Box, GhostName } from '../../src/game/assets/storyMath';
import { mirrorRect } from '../../src/game/mirrorLayout';
import type { RenderState } from '../../src/session/renderState';
import { ROUTINE } from '../../src/session/routine';
import { INTRO_TEXTS } from '../../src/session/texts';
import { toViewModel } from '../../src/session/viewModel';
import {
  cameraViewRect,
  compactBandRect,
  dockRect,
  meterSpaceFor,
  muteRect,
} from '../../src/ui/hudLayout';
import type { PlanSource } from '../../src/ui/hudLayout';

export const GHOSTS: readonly GhostName[] = ['yakshi', 'odiyan', 'chathan'];

/** The eight Fit_Sizes, then the two ends of the supported aspect range (as hud-region.test.ts). */
export const SIZES: ReadonlyArray<readonly [number, number]> = [
  [1366, 768],
  [1920, 1080],
  [1280, 800],
  [1600, 800],
  [1366, 650],
  [1536, 730],
  [1920, 945],
  [1280, 670],
  [1530, 1000],
  [1800, 800],
];

export function intersects(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

function playingState(moveId: MoveId, subState: 'playing' | 'hinted'): RenderState {
  const item = ROUTINE.find((r) => r.moveId === moveId);
  if (item === undefined) throw new Error(moveId);
  return {
    screen: 'move',
    mode: 'camera',
    story: { sunHeight: 0, ghosts: [], phase: 'kalari' },
    gentler: false,
    supportAid: false,
    move: {
      moveId,
      displayName: INTRO_TEXTS[moveId].displayName,
      position: { index: 0, of: 9 },
      subState,
      side: undefined,
      progressFraction: 0.5,
      reps: item.kind === 'reps' ? { done: 5, target: 5 } : undefined,
      hold: item.kind === 'hold' ? { heldMs: 10000, targetMs: 10000 } : undefined,
      introCountdownS: undefined,
      getReadyCountdownS: undefined,
      movingOnCountdownS: undefined,
      showSupportToggle: false,
    },
    hint: undefined,
    offerKeyboard: undefined,
    breath: undefined,
    streak: undefined,
    stopVisible: true,
    stoppedNotice: false,
  };
}

export interface NamedBox {
  readonly name: string;
  readonly box: Box;
}

/** The Step_Mode Mirror_View boxes of every move's playing and hinted step, in viewport px. */
export function mirrorBoxes(w: number, h: number): NamedBox[] {
  const out: NamedBox[] = [];
  for (const item of ROUTINE) {
    for (const sub of ['playing', 'hinted'] as const) {
      const state = playingState(item.moveId, sub);
      const vm: PlanSource = { ...toViewModel(state), meter: meterSpaceFor(item.kind, item.moveId === 'ashva-vadivu') };
      const plan = mirrorRect('move', vm, w, h);
      if (plan.box !== undefined) out.push({ name: `Mirror_View ${item.moveId} ${sub}`, box: plan.box });
    }
  }
  return out;
}

/** Everything a leaning ghost must stay clear of, in viewport px. The other ghosts' resting boxes are added per ghost. */
const protectedCache = new Map<string, NamedBox[]>();

export function protectedRegions(w: number, h: number): NamedBox[] {
  const key = `${w}x${h}`;
  const cached = protectedCache.get(key);
  if (cached !== undefined) return cached;
  const made = buildProtectedRegions(w, h);
  protectedCache.set(key, made);
  return made;
}

function buildProtectedRegions(w: number, h: number): NamedBox[] {
  const t = coverTransform(w, h);
  return [
    { name: 'Sun_Path', box: logicalToViewport(SUN_PATH_BOX, t) },
    { name: 'Compact_Band (both panels and the Form_Meter)', box: compactBandRect(w, h) },
    { name: 'Dock_Panel title', box: dockRect('title', w, h) },
    { name: 'Dock_Panel breath', box: dockRect('breath', w, h) },
    { name: 'Dock_Panel dawn', box: dockRect('dawn', w, h) },
    { name: 'Mute_Button', box: muteRect(w, h) },
    { name: 'Camera view button', box: cameraViewRect(w, h) },
    ...mirrorBoxes(w, h),
  ];
}

/** The three Caption_Plaques at rest, in viewport px (the Mute_Button is passed in logical px as the scene does). */
export function plaqueBoxes(w: number, h: number): Record<GhostName, Box> {
  const t = coverTransform(w, h);
  const visible = visibleRect(w, h);
  const m = muteRect(w, h);
  const muteLogical: Box = {
    x0: (m.x0 - t.offsetX) / t.scale,
    x1: (m.x1 - t.offsetX) / t.scale,
    y0: (m.y0 - t.offsetY) / t.scale,
    y1: (m.y1 - t.offsetY) / t.scale,
  };
  const at = (g: GhostName): Box => logicalToViewport(captionBox(g, visible, muteLogical), t);
  return { yakshi: at('yakshi'), odiyan: at('odiyan'), chathan: at('chathan') };
}

/** The box of `ghost` grown by `growth` and moved by `shift` (share of the scene width), in viewport px. */
export function boxFor(ghost: GhostName, growth: number, shift: number, w: number, h: number): Box {
  return logicalToViewport(leanGhostBox(ghost, { growth, shiftFraction: shift }), coverTransform(w, h));
}

/** The resting box in viewport px. */
export function boxAt(ghost: GhostName, _f: 0, w: number, h: number): Box {
  return boxFor(ghost, 0, 0, w, h);
}

/** The resting boxes of the two other ghosts, in viewport px. */
export function otherGhosts(ghost: GhostName, w: number, h: number): NamedBox[] {
  const t = coverTransform(w, h);
  return GHOSTS.filter((g) => g !== ghost).map((g) => ({ name: `${g} resting box`, box: logicalToViewport(GHOST_BOXES[g], t) }));
}

/** The Caption_Plaques as regions (viewport px). */
export function plaqueRegions(w: number, h: number): NamedBox[] {
  const p = plaqueBoxes(w, h);
  return GHOSTS.map((g) => ({ name: `Caption_Plaque ${g}`, box: p[g] }));
}

/** Every region a leaning ghost is measured against: the protected regions, the plaques and the other ghosts' resting boxes. */
export function allRegions(ghost: GhostName, w: number, h: number): NamedBox[] {
  return [...protectedRegions(w, h), ...plaqueRegions(w, h), ...otherGhosts(ghost, w, h)];
}

const measuredCache = new Map<string, NamedBox[]>();

/**
 * Region families that are never on screen during a Lean_In_Step and that already cover the resting
 * ghosts at every Fit_Size: the three Dock_Panels (title, breath and dawn screens) and the Caption_Plaques
 * (drawn where a ghost was, at dawn). They cannot limit the lean (haunted-story design, "Lean-in limits").
 */
export const NOT_ON_SCREEN_DURING_LEAN: readonly string[] = ['Dock_Panel', 'Caption_Plaque'];

export function isCoPresent(name: string): boolean {
  return !NOT_ON_SCREEN_DURING_LEAN.some((family) => name.startsWith(family));
}

/**
 * The regions that already meet the ghost's resting box. The Dock_Panel (title, breath and dawn screens)
 * and the Caption_Plaques (dawn) are drawn over the resting ghosts by design and are never on screen
 * during a Lean_In_Step (haunted-story R5.12), so they cannot limit the lean. The test lists them so the
 * exclusion is visible, and asserts that nothing else is in the list.
 */
export function overlapAtRest(ghost: GhostName, w: number, h: number): string[] {
  const rest = boxAt(ghost, 0, w, h);
  return allRegions(ghost, w, h)
    .filter((r) => intersects(rest, r.box))
    .map((r) => r.name);
}

/** The regions measured: every region that is on screen during a Lean_In_Step. */
export function measuredRegions(ghost: GhostName, w: number, h: number): NamedBox[] {
  const key = `${ghost} ${w}x${h}`;
  const cached = measuredCache.get(key);
  if (cached !== undefined) return cached;
  const made = allRegions(ghost, w, h).filter((r) => isCoPresent(r.name));
  measuredCache.set(key, made);
  return made;
}

/** Regions that a ghost's box meets when grown by `growth` and moved by `shift`. */
export function hitsAt(ghost: GhostName, growth: number, shift: number, w: number, h: number): string[] {
  const box = boxFor(ghost, growth, shift, w, h);
  return measuredRegions(ghost, w, h)
    .filter((r) => intersects(box, r.box))
    .map((r) => r.name);
}

/** The number of ramp samples between rest and a limit that the layout test walks. */
export const RAMP_STEPS = 200;

/** Whether the whole ramp from rest to (growth, shift) is clear of every measured region at one size. */
export function rampClear(ghost: GhostName, growth: number, shift: number, w: number, h: number): boolean {
  for (let i = 0; i <= RAMP_STEPS; i++) {
    const f = i / RAMP_STEPS;
    if (hitsAt(ghost, growth * f, shift * f, w, h).length > 0) return false;
  }
  return true;
}

/** Step of the limit search: growth and shift limits are multiples of this. */
export const LIMIT_STEP = 0.005;

/**
 * The largest limits at one size, growth first: the largest growth (up to `maxGrowth`) that is safe with no
 * shift, then the largest shift (up to `maxShift`) that is safe at that growth. Both are multiples of
 * LIMIT_STEP and every point of the ramp up to them is clear.
 */
export function largestSafe(
  ghost: GhostName,
  maxGrowth: number,
  maxShift: number,
  w: number,
  h: number,
): { readonly growth: number; readonly shift: number } {
  let growth = 0;
  while (growth + LIMIT_STEP <= maxGrowth + 1e-9 && rampClear(ghost, growth + LIMIT_STEP, 0, w, h)) growth += LIMIT_STEP;
  let shift = 0;
  while (shift + LIMIT_STEP <= maxShift + 1e-9 && rampClear(ghost, growth, shift + LIMIT_STEP, w, h)) shift += LIMIT_STEP;
  return { growth: Math.round(growth * 1000) / 1000, shift: Math.round(shift * 1000) / 1000 };
}
