# Design Document

## Overview

Spec 6 adds a narrated opening, phase narration, ghost stakes, a lean-in pressure effect, an honest ending, and a solid Character_Figure. It touches `src/game` and `src/ui` only (plus the named `src/session` fields Requirement 1.6 allows) and reuses spec 5's `speechFor`/`SpeechEngine`/`mirrorRect` shapes even though spec 5 is not built yet: this design treats `speechFor(prev, next, nowMs, memory): SpeechResult`, `SpeechEngine.say(utterance)`, and the dawn hook point `speechForDawn` (spec 5 design, "Spoken guidance") as already-specified interfaces to build against. Where spec 5 names a thing (`SpeechMemory`, `Utterance`), this design reuses it verbatim.

No file under `src/detector/` or `src/session/sessionMachine.ts`'s rules changes. `src/session` changes are: `texts.ts` (new lines) and `renderState.ts`'s `MoveRender` gains no field (Move_Tracker reads `progressFraction` and `position.index`, both already published).

## Architecture

```
main.ts
 ├─ NEW: StoryOpening (src/game/storyOpening.ts), a pure schedule + a thin
 │    OpeningController (src/ui/openingController.ts) that reads it, types
 │    Subtitles, starts ghost fade-ins on the scene, and drives speech/audio.
 │    Shown between 'acknowledgeNotice' and the mode choice; NOT a session
 │    phase (open point 1). Session stays in 'modeChoice' throughout.
 ├─ boot.ts: speechFor(prev, next, nowMs, memory) extended with the two phase
 │    lines (Requirement 3) and the dawn hook (Requirement 6.7); called from
 │    the same onRenderStateChanged hook spec 5 wires.
 ├─ NEW: moveOutcomes (src/game/moveOutcomes.ts) + ghostFates (src/game/ghostFates.ts),
 │    pure folds over consecutive RenderStates, called from boot.ts beside cues().
 ├─ NEW: leanIn (src/game/leanIn.ts), pure function of elapsed-since-progress,
 │    read by pulariScene.ts next to ghostMotion/ghostReactions.
 ├─ ghostAlpha (assets/storyMath.ts) gains a floor; ghostReactions.ts's flee
 │    trigger narrows to dawn only (cues.ts already only fires ghostFlee on a
 │    presence drop to 0, which no longer happens before dawn once the floor
 │    is applied at the RenderState layer, D1 below).
 ├─ NEW: dawnResult (src/game/dawnResult.ts), pure, called by boot.ts's
 │    speechForDawn hook and by overlayLogic.ts's dock content.
 ├─ figures.ts: CharacterFigure drawn from the SAME FigureJoints (no geometry
 │    change); figureSvg.ts gains a polygon-based SVG path renderer.
```

## Components and Interfaces

### 1. Story opening (Requirement 2)

**`storySchedule(short: boolean): StorySlot[]`**, pure, `src/game/storyOpening.ts`.

```ts
export interface StorySlot {
  readonly line: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly startMs: number;
  readonly durationMs: number;
  /** Ghost to fade in at this slot's start, if any (lines 2, 3, 4). */
  readonly ghostCue: GhostName | undefined;
}
export const OPENING_TOTAL_MS = 30000;
export const SHORT_OPENING_TOTAL_MS = 14000;
export const SHORT_LINES: ReadonlyArray<1 | 5 | 7> = [1, 5, 7];
export const GHOST_FADE_MS = 1500;
export const GHOST_FADE_MS_REDUCED = 3000;
export const OPENING_INPUT_GUARD_MS = 400;
```

Full schedule (7 slots, ~4286 ms each, summing to 30000): offsets `[0, 4286, 8572, 12858, 17144, 21430, 25716]`, each `durationMs = 4286` except the last `= 4284` (rounding absorbed in the last slot). Short schedule (lines 1, 5, 7 only): offsets `[0, 4667, 9334]`, `durationMs ≈ 4667/4666`, summing to 14000. Both are plain constant arrays — a table, not a formula — so R2.3's "fixed offsets... independent of any speech event" is met by construction; `storySchedule` takes no clock.

**`typedChars(text: string, elapsedMs: number, slotMs: number): number`** — pure. Types linearly over `0.6 * slotMs`, reaching `text.length` at `0.6 * slotMs` and holding there until `slotMs`. Before `0` returns `0`.

**`OpeningController`** (`src/ui/openingController.ts`) is a thin DOM+timer wrapper, parallel to `KeyboardInputSource`: it owns one `requestAnimationFrame`/interval loop (test-injected clock), renders the current slot's Subtitle (`typedChars` unless Reduced_Motion, which shows the whole line at slot start per R2.6), calls `scene.fadeInGhost(ghostCue, reducedMotion ? GHOST_FADE_MS_REDUCED : GHOST_FADE_MS)` (a new, additive `PulariScene` method beside `applyRenderState`, since the opening is not a `RenderState`), and calls `speechEngine.say({kind:'instruction', text})` at each slot start when not muted and a Local_Voice exists, with `rate: 0.9, pitch: 0.85` (new optional fields on spec 5's `Utterance`, default `1`/`1`, read only by `SpeechEngine.say`). At Story_Line 5's start it also calls a new `audio.onOpeningDrone()` (one drone + one drum voice, built the same way `onCue` builds a `VoiceSpec` via `voiceFor`‑style data in `voices.ts`: `OPENING_DRONE: VoiceSpec` with `peakGain <= MAX_CUE_PEAK` so it never exceeds the loudest existing Cue, R2.10).

Skip (Enter, S, or a Skip button the controller renders) and Stop (Esc or a Stop button) are handled by the controller itself, not the session machine (open point 1): Skip calls `speechEngine.cancel()` (a new `SpeechEngine` method, trivial `synth.cancel()` wrapper) and tells `main.ts` to unmount the opening and show the mode choice (the session is already sitting in `modeChoice`, so nothing is dispatched). Stop tears the opening down and dispatches the existing `{kind:'stop'}` input, identical to any other Stop_Screen. For the first `OPENING_INPUT_GUARD_MS` after mount, Enter/S are ignored (R2.12), mirroring the session's own `GUARDED_INPUTS`/`INPUT_GUARD_MS` pattern without touching `sessionMachine.ts`.

**Repeat-session selection (R2.15, R2.16, open point 4):** `main.ts` reads the streak once via the existing `readStreakRecord(store, dateClock)` (spec 1's `streak.ts`, unchanged) when mounting the opening; `short = record !== undefined && record.currentStreak >= 1`.

**Layout (R2.17):** the Subtitle sits in a new bottom Dock‑Panel‑like strip (`openingSubtitleRect`, pure, `src/ui/hudLayout.ts`) centred, `y0 = 0.68H`, `y1 = 0.92H`, width `min(0.8W, 1200px‑equivalent)`; the Skip button sits at the same inset as the Mute_Button but bottom‑right (`openingSkipRect`, `x1 = W - 2%H, y1 = H - 2%H`). Both are checked against `GHOST_BOXES` (resting, no lean — the opening never leans) and `muteRect` at the eight Fit_Sizes (Property 13).

### 2. Phase narration (Requirement 3)

`speechFor`'s transition table (spec 5 design) gains two rows, checked **before** every other row for the same transition (R3.4):

| Trigger | Kind | Text |
|---|---|---|
| `prev.story.phase !== 'yoga' && next.story.phase === 'yoga'` | instruction | `PHASE_YOGA_LINE` |
| `prev.story.phase !== 'breath' && next.story.phase === 'breath'` | instruction | `PHASE_BREATH_LINE` |

Both constants live in `texts.ts`, ≤15 words (R3.3). Because spec 5's `speechFor` returns at most one utterance per call (its own R3.5), "speak them in that order" (R3.4) is implemented by the **caller** (`boot.ts`), not by widening `SpeechResult.utterances` past one: `boot.ts` keeps calling `speechFor` once per `onRenderStateChanged` tick as spec 5 already does, so the phase line (highest priority) is the only one returned that tick; a further line for the *same* transition (e.g., an intro line queued one tick later for the first move of yoga) is returned on a later call once `SpeechEngine`'s queue is free — `SpeechEngine.say` is extended with a one-deep pending queue (`sayAfterCurrent`, `D2`) so a second line queued within 50 ms of the first is appended instead of cancelling it, which is the one change `speechEngine.ts` needs beyond spec 5 for R3.4's "not cancel the phase line with a later line of the same transition."

### 3. Move_Tracker and ghostFates (Requirement 4)

**`moveOutcomes(prev: RenderState, next: RenderState, cause: MoveCause, memory: MoveOutcomeMemory): MoveOutcomeMemory`**, pure, `src/game/moveOutcomes.ts` (decision S14: the rule below replaces the earlier "read `progressFraction` from the outgoing state" rule, which cannot work, see S14).

```ts
export type MoveOutcome = 'completed' | 'skipped';
export interface MoveOutcomeMemory {
  readonly outcomes: Readonly<Partial<Record<MoveId, MoveOutcome>>>;
}
export const EMPTY_MOVE_OUTCOMES: MoveOutcomeMemory = Object.freeze({ outcomes: Object.freeze({}) });
```

```ts
export interface MoveCause {
  readonly kind: 'rep' | 'holdProgress' | 'targetChange' | 'skip' | 'tick' | 'other';
}
/** The cause of a SessionInput, as the controller labels what it dispatched. */
export function causeOf(input: SessionInput): MoveCause;
```

**The completion rule (S14, proved from `sessionMachine.ts`).** The only way the move index advances, or the routine leaves the last move, is `finishMove`. `finishMove` is called from exactly these places: `skipMove` (input `skip`; input `tick` only through the offer's Auto_Skip deadline), `settleReps` (input `repProgress`, and `settleAfterChange`), and `completeHoldSide` (inputs `holdProgress` and `holdDone`, and `settleAfterChange`). `settleAfterChange` runs only for the inputs `setGentler` and `setSupportAid`, and it finishes a move only when the counted reps or the held time already reach the (new) target. No `tick` finishes a move except Auto_Skip, because holds are credited by `holdProgress` inputs and never by a clock tick (the detector bridge's own timers emit those inputs, which the controller dispatches as `holdProgress`, not as `tick`). So, for the dispatch that took the routine away from a move:

| Input kind | `causeOf` | Move that was left |
|---|---|---|
| `repProgress` | `rep` | completed |
| `holdProgress`, `holdDone` | `holdProgress` | completed |
| `setGentler`, `setSupportAid` | `targetChange` | completed (the player's own reps or held time already met the lowered target) |
| `skip` | `skip` | skipped |
| `tick` | `tick` | skipped (Auto_Skip) |
| any other input | `other` | skipped |

`moveOutcomes(prev, next, cause, memory)`: let `left = prev.move?.moveId` when `prev.move !== undefined` and (`next.move === undefined` or `next.move.moveId !== left`). With no `left` the memory is returned unchanged (so `moveOutcomes(s, s, c, m) === m`). Otherwise `left` gets `completed` if `cause.kind` is `rep`, `holdProgress` or `targetChange`, and `skipped` otherwise, unless it already has an entry (never overwritten, R4.6). Moves that the routine passed over between `left` and `next.move` (several advances inside one published frame, which the machine cannot produce today because a new move starts in its intro and an intro takes no reps; handled so the function is total) are recorded `skipped`. When `next.screen === 'title'` the session was reset (Stop, Esc or Continue), so the empty memory is returned. A Skipped_Move is never `completed`, and a move completed by the player is never `skipped`, because the cause is the exact input the machine acted on, not a guess from progress.

**The cause comes from the controller.** `SessionController.apply` is the only place that dispatches to the machine. When a dispatch takes the routine away from the move that was current at the last publish, `apply` stores `causeOf(input)` (the first such dispatch of the frame). The next `publish` passes it as a third argument to the `onRenderStateChanged` callbacks, beside the meter and never inside `RenderState`, and clears it. A publish with no such dispatch passes `{ kind: 'other' }`, which `moveOutcomes` does not read because no move was left. Skip still credits the sun exactly as before (R4.7): nothing in `src/session` changed.

**`ghostFates(outcomes: MoveOutcomeMemory): Readonly<Record<GhostId, GhostFate>>`**, pure, `src/game/ghostFates.ts`.

```ts
export type GhostFate = 'banished' | 'escaped';
export const GHOST_GROUPS: Readonly<Record<GhostId, readonly MoveId[]>> = Object.freeze({
  yakshi: ['gaja-vadivu', 'ashva-vadivu', 'kalari-leg-swing'],
  odiyan: ['side-dodge', 'pranamasana', 'hasta-uttanasana'],
  chathan: ['standing-forward-bend', 'virabhadrasana-ii', 'vrikshasana'],
});
```

`ghostFates` counts, per `GHOST_GROUPS[g]`, how many of the three move ids have `outcomes.outcomes[id] === 'completed'`; `banished` iff the count is `>= 2`, else `escaped`. A move with no entry (session stopped before it was reached) counts as not completed, same as `skipped`.

**Caller wiring:** `boot.ts` keeps one `MoveOutcomeMemory` beside the existing `previous: RenderState`, updates it on every `onRenderStateChanged` with the cause the controller passes, and computes `ghostFates(memory)` only once, when `next.screen === 'dawn' && prev.screen !== 'dawn'` (the same edge `cues()` uses for its `dawn` Cue). A Stop/Esc before dawn therefore never calls `ghostFates` (R4.10, R6.13): `moveOutcomes` returns the empty memory when the screen becomes `title`, so a restarted session starts clean. `bootPulari` returns `ghostFates()` and `moveOutcomes()` getters in `PulariApp` (the fates are `undefined` before dawn) for tasks 2.5 and 2.6.

**Presence floor (R4.8, D1):** `ghostAlpha` in `assets/storyMath.ts` is **not** changed (it stays a pure presence→alpha map used for drawing); instead a new pure `storyGhosts(state: StoryState): StoryState['ghosts']` wrapper is **not** introduced in `src/session` (R1.6 forbids new session logic beyond named fields) — instead `renderState.ts`'s existing `storyFor` is the one place presence is computed, and it already reads `state.ghostPresence[i] ?? 1` and clamps with `clamp01`. This design adds the floor at the **named presentation field** permitted by R1.6: `storyFor` clamps the *published* presence to `Math.max(0.3, clamp01(...))` for every screen except `dawn`, where it stays the existing `atDawn ? 0 : ...` (unchanged — dawn alone may show 0). This is a one-line, additive change inside the function `toRenderState` already owns, not a new rule in `sessionMachine.ts`: the machine's own `ghostPresence` array (which still lowers toward 0 for the Lean_In's own bookkeeping and for `ghostFates`'s "how much effort" signal, used nowhere else) is untouched; only its *rendering* is floored. `cues.ts`'s `ghostFlee` trigger is made explicit (task 2.2): one `ghostFlee` for each ghost whose presence was above 0 on the edge into the dawn screen, and none on any other transition, so the rule holds even for a state the floor does not reach. The floor is the named constant `GHOST_PRESENCE_FLOOR = 0.3` in `renderState.ts`, applied by a named clamp `floorPresence`. At dawn, `onTransition` in `pulariScene.ts` already calls `cues(prev, next)` and gets one `ghostFlee` per ghost still above 0 the instant dawn starts (R4.9) — unchanged code path, now exercised with up to three ghosts instead of however many the old unfloored presence left above 0.

### 4. Lean-in (Requirement 5)

**`leanIn(sinceProgressMs: number, moveId: MoveId, effects: EffectsLevel, reducedMotion: boolean): LeanInPose`**, pure, `src/game/leanIn.ts`.

```ts
export const LEAN_WAIT_MS = 8000;
export const LEAN_DURATION_MS = 6000;
export const LEAN_DURATION_BALANCE_MS = 12000;
export const LEAN_EASE_BACK_MS = 1500;
export const LEAN_GROWTH_MAX = 0.25;
export const LEAN_SHIFT_MAX_FRACTION = 0.15; // of scene width; reduced per-ghost by D3 below
export const LEAN_SPEED_CAP_PER_S = 0.04; // of scene width per second
export const LEAN_LAMP_FLICKER_MAX_PCT = 10;
export const LEAN_DRONE_MAX_DB = 3;

export interface LeanInPose {
  readonly growth: number; // 0..LEAN_GROWTH_MAX
  readonly shiftFraction: number; // 0..LEAN_SHIFT_MAX_FRACTION (Odiyan: 0, D4)
  readonly droneDb: number; // 0..LEAN_DRONE_MAX_DB
  readonly lampFlickerPct: number; // 0..LEAN_LAMP_FLICKER_MAX_PCT, stepped at <=2 Hz
  readonly opacityMul: number; // Reduced_Motion only; 1 otherwise
}
```

Ramp shape: for `t = sinceProgressMs - LEAN_WAIT_MS` clamped to `[0, duration]` (`duration` = `LEAN_DURATION_BALANCE_MS` for a `Balance_Hold` move, else `LEAN_DURATION_MS`), `f = smoothstep(t / duration)` (reusing `figures.ts`'s `easeInOut` shape, duplicated as a 2-line pure helper to avoid a `src/game` → `src/game` import cycle risk — see Decisions D5). `growth = LEAN_GROWTH_MAX * f`, `shiftFraction = LEAN_SHIFT_MAX_FRACTION * f` (or the Decisions-table-reduced value, or `0` for Odiyan per open point 9). `droneDb`/`lampFlickerPct` scale the same way; the lamp flicker's *rate* (not amount) is capped at 2 changes/s by the caller stepping its own value only on a 500 ms tick, not by `leanIn` (a pure function of continuous time cannot itself impose a discrete step rate — the caller, `pulariScene.ts`'s `drawLampGlow`, rounds `nowMs` down to the nearest 500 ms before calling `leanIn`, satisfying R5.4's "at most 2 changes per second" by construction).

Before `LEAN_WAIT_MS` (`t <= 0`), every field is at its rest value (`0`/`0`/`0`/`0`/`1`) — this is Property 9 (amount is 0 under `Lean_Wait`). A Progress_Event resets `sinceProgressMs` to `0` at the *caller* layer (the ease-back is simply the same `leanIn` curve read backwards: the caller remembers the pose at the moment of the event and linearly interpolates from it to rest over `LEAN_EASE_BACK_MS`, a separate tiny pure helper `easeBackTo(pose, elapsedSinceEventMs)`), satisfying R5.2's "ease the ghost back... over 1.5s" without `leanIn` needing to know about the previous pose.

**Reduced_Motion (R5.11):** `leanIn` with `reducedMotion = true` always returns `growth = 0, shiftFraction = 0` and only varies `opacityMul` (`1 - 0.1 * f`, so at most a 10%-per-update‑bounded dim — bounded because `f` itself is a smoothstep of continuous time, so the derivative per 16 ms frame is small; Property 12 bounds the step directly against 16 ms frame deltas, matching the style of `ghost-motion-box.test.ts`'s own per-frame delta checks).

**Gating by step (R5.12, open point 8):** the **caller** (`pulariScene.ts`) only calls `leanIn` (and only accumulates `sinceProgressMs`) while `move.subState === 'playing' || move.subState === 'hinted'`; for every other `MoveRenderSubState` (`intro`, `getReady`, `recalibrating`, `offer`) and for `breath`/`dawn` screens, the scene uses the ease-back curve towards rest over 1.5 s and does not start a new lean. This is a presentation-only `if`, not a session rule.

**Lean_Line (R5.5, R5.6, R5.10):** `boot.ts` (not `speechFor`, since this is about *starting a Lean_In*, an event `RenderState` alone does not carry) tracks, per session, a `Set<GhostId>` of ghosts that already had their Lean_Line, reset on session reset. When the scene's lean controller (new, `src/game/leanController.ts`, the only stateful, impure part: it holds `sinceProgressMs` and the "already leaned this move" flag) reports "a Lean_In has just begun" for a non-`Balance_Hold` move via a callback `onLeanBegin(ghostId)`, `boot.ts` speaks `LEAN_LINE[ghostId]` (`texts.ts`, verbatim per Glossary) at most once (checked against the Set) and never for a `Balance_Hold` (R5.10's "no spoken line").

**Mute (R5.13):** the picture still runs (the scene never asks whether muted); only the `boot.ts` call to `speechEngine.say(...)` is skipped, exactly like every other spoken line under spec 5's existing mute check.

**Layout (R5.7, R5.8):** `leanGhostBox(ghost, pose, restBox)` (pure, `assets/storyMath.ts`) returns the resting `GHOST_BOXES[ghost]` grown by `pose.growth` and shifted toward centre by `pose.shiftFraction * LOGICAL_WIDTH`, in the same shape `ghostBox()` already builds. A new layout test (`tests/layout/lean-in-box.test.ts`, mirroring `ghost-motion-box.test.ts`) checks this box, at `growth = LEAN_GROWTH_MAX` and the configured `shiftFraction`, against `SUN_PATH_BOX`, every text panel rect (`compactBandRect`, `dockRect`), `mirrorRect`'s hidden-in-this-spec stand-in (not yet built — this design checks only against the Mute_Button and the existing panels, since the Mirror_View and Form_Meter do not exist until spec 5 ships; **this check is re-run and extended once spec 5 lands**, noted as a follow-up, not a gap in this spec), and the other two ghosts' *resting* boxes, at the eight Fit_Sizes. The measured result (see Decisions D3/D4) is recorded below.

**Lean-in limits (task 2.3, measured, written before use).** Spec 5 is present, so the check now includes the Mirror_View and the Form_Meter. Method (`tests/layout/leanInRegions.ts`, run by `tests/layout/lean-in-box.test.ts`): the ghost's resting Ghost_Box is grown about its bottom centre (the feet stay put) by `growth`, then moved toward the horizontal centre by `shift` of the scene width (`leanGhostBox` in `assets/storyMath.ts`), mapped to the viewport with `coverTransform`, and compared with these regions at the eight Fit_Sizes and the two aspect ends (1530x1000, 1800x800): the Sun_Path box; the Compact_Band (`compactBandRect`, which holds both bottom panels and the Form_Meter part, and is the largest box any of them can draw); the Mute_Button; the Camera view button; the Step_Mode Mirror_View box from `mirrorRect('move', ...)` for every move at the playing and hinted steps with that move's `meterSpaceFor`; and the other two ghosts' resting Ghost_Boxes. Growth and shift both ramp from rest, so every point of the ramp up to the limit is checked, 200 steps. The limits are searched growth first (largest growth up to 25% with no shift), then the largest shift at that growth (up to 15% times the ghost's multiplier, and up to the ease-back cap below), in steps of 0.005.

Measured result (identical at every size unless a size is named; shift is a share of the scene width):

| Ghost | Growth limit | Shift limit | Region that binds |
|---|---|---|---|
| Yakshi | 12.5% (8.5% at 1280x800, 11% at 1530x1000) | 0% | Odiyan's resting box (16 logical px away at rest: Yakshi box x1 = 455, Odiyan box x0 = 471); at 1280x800 and 1530x1000 the Camera view button binds first (Yakshi's box grows up into the top-left corner) |
| Odiyan | 9% | 0% (multiplier 0, open point 9) | Yakshi's resting box (the same 16 px gap: Odiyan's box grows left by 129 + 40 px at 100%, and 16 px is 9.5% of that) |
| Chathan | 25% (the full limit) | 4% | Not the layout: the Sun_Path would allow 8% at 25% growth (x0 at 1070). The shift is held to the ease-back speed cap below. The 15% shift would cross the Sun_Path at a little over 8%. |

The Compact_Band, the Mute_Button and the Mirror_View never bind at any size: the nearest region is above them, and a box that grows about its bottom edge keeps its bottom edge, which at rest ends above the band (0.6H) at every size.

The reduced limits per ghost and size are the `LEAN_LIMITS` table in `src/game/leanIn.ts`, copied from the table above; the layout test fails if a table entry differs from the measured value. A viewport size that is not in the table uses the smallest tabled value of that ghost (Yakshi 8.5%, Odiyan 9%, Chathan 25% and 4%).

Not limits, with the reason: the three Dock_Panels (title, breath, dawn) and the Caption_Plaques are never on screen during a Lean_In_Step (R5.12 stops the lean on those screens, and a plaque is drawn only at dawn, where the ghost was). They already cover the resting ghosts at every size, for example the title dock overlaps all three resting boxes, so no lean limit can keep a ghost clear of them; the layout test lists the overlap at rest and checks that the three Dock_Panels and the three plaques are the only regions that meet a resting box.

**Property 11, speed cap (closes the open issue).** The shift ramps by a smoothstep, whose peak speed is 1.5 times its average. At the full 15% over 6 s the peak is 1.5 x 0.15 / 6 = 0.0375 of the scene width per second, under the 0.04 cap (a Balance_Hold over 12 s peaks at 0.01875). So the ramp is inside the cap, as the open issue guessed. The 1.5 s ease-back is not: a shift S eased back over 1.5 s by a smoothstep peaks at 1.5 x S / 1.5 = S per second, so 15% would peak at 0.15 per second, nearly four times the cap, and R5.2 (1.5 s) and R5.9 (4% per second) cannot both hold for a shift above 4%. R5.9 is on the never-cut list (Requirement 8, criterion 2), so the shift is limited to `LEAN_SHIFT_EASE_BACK_CAP = 0.04 x 1.5 / 1.5 = 4%`. With that, the ease-back from the largest drawn pose peaks at exactly the cap and the ramp at 0.01 per second at most (Chathan: 1.5 x 0.04 / 6). `src/game/leanIn.test.ts` measures these numbers over 1 ms steps.

### 5. Ending (Requirement 6)

**`dawnResult(fates: Readonly<Record<GhostId, GhostFate>>): string`**, pure, `src/game/dawnResult.ts`.

```ts
const GHOST_ORDER: readonly GhostId[] = ['yakshi', 'odiyan', 'chathan'];
const GHOST_DISPLAY_NAME: Readonly<Record<GhostId, string>> = { yakshi: 'Yakshi', odiyan: 'Odiyan', chathan: 'Chathan' };

export function joinNames(ids: readonly GhostId[]): string {
  const names = GHOST_ORDER.filter((g) => ids.includes(g)).map((g) => GHOST_DISPLAY_NAME[g]);
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]} and ${names[2]}`; // only reached by the fixed all-banished/all-escaped texts, never built from this path (R6.6: a 3-list occurs only in the fixed texts)
}

export function dawnResult(fates: Readonly<Record<GhostId, GhostFate>>): string {
  const banished = GHOST_ORDER.filter((g) => fates[g] === 'banished');
  const escaped = GHOST_ORDER.filter((g) => fates[g] === 'escaped');
  if (escaped.length === 0) return DAWN_ALL_BANISHED;
  if (banished.length === 0) return DAWN_NONE_BANISHED;
  return DAWN_RESULT_MIXED(joinNames(banished), joinNames(escaped));
}
```

`DAWN_ALL_BANISHED`, `DAWN_NONE_BANISHED` and `DAWN_RESULT_MIXED(banishedNames, escapedNames)` (a `(a: string, b: string) => string` template, not a stored string, since the mixed case is the only one with blanks) live in `texts.ts`, with the exact wording of R6.5. `dawnResult` is pure and total over all 8 fate combinations; `joinNames`'s three-name branch is dead code reached by neither of `dawnResult`'s two fixed-text branches (which never call `joinNames` with all three) — it exists only so `joinNames` is a general-purpose helper the property test can still exercise directly for the Glossary's "a list of three occurs only in the fixed texts" rule (open point 12): the fixed `DAWN_ALL_BANISHED`/`DAWN_NONE_BANISHED` strings are typed directly in `texts.ts`, not built by calling `joinNames` with three names, so the mixed branch's output (checked by Property 7) only ever joins one or two names.

**Speech hook (R6.7):** `boot.ts` fills spec 5's `speechForDawn(prev, next): Utterance | undefined` hook (currently always `undefined` per spec 5 R3.17) by having `speechFor`'s caller, on the `dawn`-entered tick, schedule `speechEngine.say({kind:'instruction', text: dawnResult(fates)})` via `setTimeout`-equivalent on the injected clock, 1500 ms after the tick (a new tiny scheduler, `delayedSay(engine, utterance, delayMs, clock)`, pure composition over spec 5's existing `SpeechEngine`), cancelled if the session resets in the meantime. The Subtitle is shown immediately (not delayed): `overlayLogic.ts`'s `dockKindOf('dawn')` content gains the `dawnResult(fates)` line unconditionally, so mute/no-voice players still read it (R6.8).

**Scene (R6.1–6.3):** `pulariScene.ts`'s `onTransition` dawn branch already enqueues Captions for every ghost with presence `> 0` via `this.captions.enqueue(fled, ...)`. This design splits that into two caption kinds: `GHOST_FLEE_CAPTIONS[g]` (unchanged, banished) and a new, single `ESCAPE_CAPTION` constant ("Tomorrow night, then.") used for every escaped ghost (R6.3's one caption for all, not per-ghost text) — `CaptionQueue` (unchanged class) takes a second argument, `kind: 'banish' | 'escape'`, stored per entry; `drawCaption` picks the text by `kind`. `GhostReactions.fleeMode`/`fleeCurve` (unchanged math) draw the banish dissolve as today; a new `GhostReactions.retreat(ghost, ctx)` call path (parallel to the existing flee path, same `FleeState` shape, `FLEE_MS` replaced by a new `RETREAT_MS = 2500` per R6.2) drives the escape's "retreat into the trees" as a continued fade-and-drift-sideways-into-the-tree-line motion (reusing `FleeMode.drift`, extended with a horizontal component toward the nearest scene edge, since "into the trees" means off to the side, not up). The 700 ms stagger and Yakshi→Odiyan→Chathan order reuse `FLEE_STAGGER_MS`/`GHOST_ORDER` unchanged — `onTransition`'s existing `fleeIndex` loop now applies to *every* ghost present at dawn (banished or escaped), not only the ones whose presence just hit 0, since R4.8's floor means none hit 0 before dawn.

**Portraits (R6.4):** a new `DAWN_PORTRAIT_LABEL: Readonly<Record<GhostFate, string>>` (`{ banished: 'Banished', escaped: 'Slipped away' }`) in `texts.ts`; the dawn Dock_Panel gains three small `<img>`/placeholder elements (reusing `PLACEHOLDER_DRAWERS`' wisp/ring/column shapes at a small fixed size, no new art file) each with a visible text label beneath (not colour-only, R6.4) rendered by `overlayController.ts` beside the existing dock lines.

**Layout (R6.9):** measured against the real view model (same technique used above): at `1280x670` (the tightest size), the dawn dock currently uses `333` of `355` px available height for headline + streak + "Come back tomorrow" + Continue button. Adding the Dawn_Result sentence (wraps to at most 2 lines at the dock's width, measured `115` px at `32px`/2-line wrap at the narrowest width `640px`, or `77` px at `960px`+ widths) and three `72px`-tall portrait rows (image `48px` + label `20px` + `4px` gap, chosen to fit) pushes the content to **`333 + 115 + 72 ≈ 520`** px at `1280x670`, which **exceeds** the `355` px limit. Per R5.8/the Cut Order (Requirement 8), this spec keeps the spoken+subtitled Dawn_Result (never cut) and the streak/Continue (never cut) and **cuts the Ghost_Portraits at the two narrowest sizes** (`1366x650`, `1280x670`) where they do not fit, showing them only at the other six Fit_Sizes — recorded here as the required design-level reduction (R5.8's sibling rule for Requirement 6, since R6.9 has no criterion letting the design narrow its own scope the way R5.8 does for the ghost box; this design treats R6.9 and R8.1's cut order together: the Ghost_Portraits are Cut_Order item 3, and "keeping the spoken Dawn_Result" is exactly what happens at the two sizes where portraits do not fit). **Decision D6** records this.

**Dawn dock size (task 2.5, layout only).** Measured with `tests/layout/overflow.test.ts`'s estimate (the real view model through `displayViewModel(vm, dawnResult)`, streak 100 days, all eight Dawn_Result texts): at the old 50vw by 53vh limit the dawn Dock_Panel overflowed at all eight Fit_Sizes once the Dawn_Result line was added, for example 460 of 355 px at 1280x670 and 716 of 572 px at 1920x1080, with the headline "Dawn has come to the tharavad" and the sentence each wrapping to two or three lines. Text is never shrunk and the streak line, "Come back tomorrow" and Continue stay, so the fix is the panel's limit only: `DOCK_PANEL_DAWN = { maxWidthVw: 92, maxHeightVh: 58 }` in `hudLayout.ts` (breath keeps 50vw by 53vh), with a matching `is-dock-dawn` rule in `overlayStyles.ts`. The panel still hugs its text. Why these numbers: the height can not go past about 59.9vh, because the dawn panel must stay clear of the sun disc at sun height 0.84 (haunted-ui-and-audio R14.6), whose lowest point is 292 px at 1366x768, 411 at 1920x1080 and 305 at 1280x800 (60.0, 59.9 and 59.9vh of room above the 2vh inset); 58vh leaves a margin. In that height the content only fits if the headline stays on one line, which at 1280 px wide needs about 1172 px (headline type 72 px bold at 800 px tall), so 92vw. Worst case per size after the fix (height used of available, widest line of available): 1366x768 390/445, 1240/1257; 1920x1080 534/626, 1744/1766; 1280x800 403/464, 1172/1178; 1600x800 403/464, 1392/1472; 1366x650 339/377, 1229/1257; 1536x730 373/423, 1380/1413; 1920x945 467/548, 1644/1766; 1280x670 348/389, 1166/1178. The bird sky band, Mute_Button and sun checks still pass at this size. This contradicts haunted-ui-and-audio Requirement 14, criterion 4 ("at most 50vw wide and 53vh tall for the breath and dawn screens"), which needs an edit with the user's approval. The Ghost_Portraits of task 2.6 do not fit in the 38 and 41 px left at 1366x650 and 1280x670, which agrees with D6.

**Dawn layout (task 2.6, layout only).** The wider dawn panel reaches up to 40vh from the top (`DAWN_PANEL_TOP_FRACTION` in `src/game/dawnLayout.ts`: 100 less 2vh inset less 58vh). The Caption_Plaque of a ghost at rest sits at the ghost's own height, which at the 16:9 sizes is under that top edge. So at dawn only, `captionBox` takes a `ceilingY` and the plaque moves up until its bottom edge is 16 logical px above the panel's largest top edge (`dawnCaptionBox`). Measured plaque top, rest to dawn, in logical px for Yakshi, Odiyan, Chathan: 296, 306 and 311 move to 268 at 1366x768, 1920x1080 and 1280x800; at 1600x800 and 1366x650 they stay where they were, because the cover crop already puts the panel's top below them. The plaque keeps its x, its size, the sun column rule and the Mute_Button rule. The ghosts do not move: the retreat is a sideways drift of at most 240 logical px that ends in a fade, and a ghost's box is above the panel's top edge at every size (checked by `tests/layout/dawn-layout.test.ts`, which also checks every plaque against the full 92vw by 58vh rectangle at the eight Fit_Sizes and two extra aspects). The retreat reads against the sky and trees, not against the panel.

**Ghost_Portraits (task 2.6, kept).** Three abstract SVG shapes (an ellipse, a circle and a rounded rectangle, no sacred symbol), each beside its text label "Banished" or "Slipped away", drawn in the overlay with no image file and no red. The state is carried by the label; the shape only changes between a solid and a dashed outline. The row is one text line high at the 32 px minimum text size and sits under the Dawn_Result. `portraitsFit` in `src/ui/dawnPortraits.ts` decides whether to show it from the same estimate the overflow test uses: it needs the viewport at least 700 px high (1366x650 and 1280x670 leave 38 and 41 px, the row needs 45), and the dock's estimated height plus a block gap plus the row must stay within the panel limit. Result: shown at 1366x768, 1920x1080, 1280x800, 1600x800, 1536x730 and 1920x945; omitted at 1366x650 and 1280x670 (S4, S7, D3). This replaces the 520 px estimate in "Layout" above, which assumed three 72 px portrait rows.

### 6. Spec edits (Requirement 7)

Two edits are made to other specs' `requirements.md`, each carrying the fixed reason sentence, before any Requirement 4–6 code:

- `game-session/requirements.md` Requirement 16, criterion 4 ("WHEN the dawn screen is shown, THE Render_State SHALL set every ghost presence to 0") — kept as-is for the **unfloored machine state** (`state.ghostPresence`), with a new trailing note: "Presentation floors this at 0.3 before dawn (haunted-story, Requirement 4); a skipped move no longer banishes its ghost (haunted-story, Requirement 4)." Requirement 13, criteria 3 and 4 (skip credits weight, no shame) keep their wording and gain the same note.
- `haunted-ui-and-audio/requirements.md` Requirement 6 criteria 1, 3, 7, 8; Requirement 7 criterion 7; Requirement 9 criterion 7; Requirement 15 criterion 4; Requirement 6 criterion 9; Requirement 16 criterion 5 each gain the fixed reason sentence as a trailing note and an updated cross-reference to haunted-story Requirements 4–6 where the ghost-flee *trigger* (dawn-only, not mid-routine) or the floor changes their precondition.

This editing pass is implemented as the first task of slice 5 (open point 17); it is not performed as part of writing this design document, per the Fast Task workflow's instruction to write only this spec now.

### 7. Character_Figure (Requirement 9)

No change to `FigureJoints`, `FIGURES`, `figureFrame`, or any angle math in `figures.ts` (R9.1, R9.2): the existing `projectFigure`/`FigureShape` (bones + joint dots + head circle) stays exactly as it is and continues to feed `tests/unit/figureThresholds.test.ts` and `calibrationFigureAngles.test.ts` unchanged.

**`characterPolygons(shape: FigureShape, joints: FigureJoints, view: FigureView): CharacterShape`**, pure, new file `src/game/characterFigure.ts`.

```ts
export interface Polygon {
  readonly points: ReadonlyArray<{ readonly x: number; readonly y: number }>;
}
export interface CharacterShape {
  readonly width: number;
  readonly height: number;
  readonly limbs: readonly Polygon[]; // one tapered quad per FIGURE_BONES limb pair (excludes the two torso bones)
  readonly torso: Polygon; // shoulderL, shoulderR, hipR, hipL
  readonly mundu: Polygon; // hipL, hipR, kneeR, kneeL (R9.5: spans hips to knees)
  readonly head: { readonly x: number; readonly y: number; readonly r: number };
  readonly hair: Polygon; // a small cap polygon above the head circle
}
```

`characterPolygons` reuses `projectFigure`'s already-computed `FigureShape` (same `width`/`height`/`bones`/`joints`/`head`, so the frame and margin logic is not duplicated) and turns each limb bone (`shoulderL–elbowL`, `elbowL–wristL`, etc. — every `FIGURE_BONES` pair except the two torso bones `shoulderL–shoulderR` and `hipL–hipR`, which become the single `torso` quad together with the shoulder/hip corners) into a tapered quad: for a bone from point `a` to `b` with half-widths `wA` (wider, "thigh"/"upper arm" end nearer the torso) and `wB` (narrower, distal end), the perpendicular unit vector `n = normalize(rotate90(b - a))` gives the four quad corners `a ± n*wA`, `b ± n*wB`. Thigh/upper-arm bones (`hipL–kneeL`, `shoulderL–elbowL`, and their R mirrors) use `wA = 0.05, wB = 0.035`; shin/forearm bones use `wA = 0.035, wB = 0.025` (all in `FigureShape`'s own units, consistent with `BONE_WIDTH`'s existing scale). The `mundu` polygon is exactly `[hipL, hipR, kneeR, kneeL]` in the shape's projected coordinates — by construction it always spans from the hip joints to the knee joints (Property 14), satisfying R9.5 without any new joint data. `hair` is a small fixed-shape polygon anchored above `head.r`, scaled to `head.r` so it moves with the figure.

**Drawing (`figureSvg.ts`):** a new `createCharacterSvg(doc, shape: CharacterShape, className)` builds one `<path>` per polygon (`fill`, `stroke="var(--lamp-gold)"`, a `filter: drop-shadow(...)` for the glow, reusing the existing `--lamp-gold`-style custom property from `theme.ts`) instead of `<line>`/`<circle>`, and `updateCharacterSvg` rewrites each path's `d` attribute per frame the same way `updateFigureSvg` rewrites `x1/y1/x2/y2`. `overlayController.ts` swaps `createFigureSvg`/`updateFigureSvg` for these on the Intro_Card and calibration slots only (R9.6/open point 18: the player Shadow stays joint-only, untouched, in `shadowDraw.ts`).

**Flash/Reduced_Motion (R9.8):** the glow is a static CSS `drop-shadow`, not an animated pulse, so it adds no row to `flashBudget.ts`'s table; it is just as flash-free as the existing figure stroke. Reduced_Motion already freezes the Intro_Card figure's cycle at the target pose via `figureAt(figure, elapsedMs, reducedMotion)` (unchanged); the character renderer reads the same frozen `FigureJoints`, so no new Reduced_Motion branch is needed in `characterFigure.ts` itself — Property 15 confirms the polygons are identical whether or not the glow is drawn (the glow is CSS-only, never touches the geometry).

**Fit (R9.9):** `characterPolygons`'s `width`/`height` are inherited unchanged from `projectFigure`'s existing frame, which `introFigureBox`/`CALIBRATION_FIGURE_VH` already size correctly (unchanged code); the only new layout risk is the mundu or tapered limbs drawing outside the existing `width × height` box, which cannot happen because every polygon point is one of the already-framed joints or head, shifted by the same taper half-widths (`<= 0.05` units) that are already inside the existing `SHAPE_MARGIN = 0.08` used to build the frame (Property 16).

## Data Models

No new persisted data. In-memory only, added to `boot.ts`'s closure (parallel to spec 5's `SpeechMemory`):

- `MoveOutcomeMemory` — reset to `EMPTY_MOVE_OUTCOMES` on session reset.
- A `Set<GhostId>` of ghosts already given a Lean_Line this session — cleared on reset.
- The Opening's own transient state (current slot, typed chars, skip/guard timers) — discarded once the opening unmounts; never reaches `src/session`.

## Error Handling

- No Local_Voice / muted during the opening: Subtitles still run on the fixed schedule (R2.8); nothing throws, the speech calls are simply skipped (same `SpeechEngine` no-op behaviour as spec 5).
- `delayedSay`'s scheduled dawn speech is cancelled (its timer cleared) if `cues()` emits `sessionReset` before it fires, mirroring how `GhostReactions.clear()` already resets on a reset Cue.
- `moveOutcomes`/`ghostFates` never throw on an incomplete routine (session stopped early): any `MoveId` with no entry is treated as not completed, which is well-defined, not an error.
- `characterPolygons` on a degenerate (zero-length) bone falls back to a `wA`-radius dot quad (four coincident-ish points at `a`) rather than dividing by zero in `normalize`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do.*

### Property 1: Ghost fade-in is monotone and bounded

For any ghost and any elapsed time since its Story_Line started, the fade-in alpha returned for the Story_Opening is non-decreasing in elapsed time, is `0` before the line starts, and reaches `1` at or after `GHOST_FADE_MS` (or `GHOST_FADE_MS_REDUCED` under Reduced_Motion).

**Validates: Requirements 2.4, 2.6**

### Property 2: Subtitle typing is monotone, complete by 60%, stable after

For any Story_Line and any elapsed time within its slot, `typedChars` is non-decreasing in elapsed time, equals the full line length at and after `0.6 * slotMs`, and is `0` at or before the slot's start.

**Validates: Requirements 2.5, 2.6**

### Property 3: the input guard blocks Skip only in its window

For any elapsed time since the opening mounted, an Enter or S key press is accepted as Skip if and only if the elapsed time is at least `OPENING_INPUT_GUARD_MS`.

**Validates: Requirements 2.12**

### Property 4: the Short_Opening is chosen exactly when the streak qualifies

For any stored streak record (missing, invalid, or any `currentStreak` value), the opening shown is the Short_Opening if and only if the record is valid and its `currentStreak` is at least 1.

**Validates: Requirements 2.15, 2.16**

### Property 5: a phase line always precedes a same-transition line

For any pair of consecutive `RenderState`s where `story.phase` enters `yoga` or `breath` and a further speech-worthy change exists in the same pair, the sequence of lines the Speech_Module speaks for that pair starts with the phase line.

**Validates: Requirements 3.1, 3.2, 3.4**

### Property 6: speechLines is silent on no change

For any `RenderState` `s`, `speechLines(s, s)` returns no line.

**Validates: Requirements 3.5**

### Property 7: a move is completed if and only if its progress reached 1 while current

For any routine path played through the real Session_Machine with any mix of reps or holds, Skip inputs and Auto_Skip timeouts, folding `moveOutcomes(prev, next, causeOf(input), memory)` over every dispatch records a move as `completed` if and only if the path completed it by its own reps or held time, records a skipped or auto-skipped move as `skipped` and never as `completed`, and records each move at most once. Skip still credits the sun for a skipped move.

**Validates: Requirements 4.2, 4.6**

### Property 8: ghostFates is banished if and only if at least 2 of 3 moves are completed

For any assignment of `completed`/`skipped`/unset outcomes to the nine moves, `ghostFates` returns `banished` for a ghost if and only if at least 2 of that ghost's 3 `GHOST_GROUPS` moves are recorded `completed`.

**Validates: Requirements 4.1, 4.4, 4.5**

### Property 9: the lean-in amount is zero under the wait and bounded within [0, 1] after

For any sequence of Progress_Events and elapsed times, `leanIn`'s normalised progress `f` is `0` whenever the time since the last Progress_Event is under `LEAN_WAIT_MS`, and lies in `[0, 1]` for every input.

**Validates: Requirements 5.1, 5.3, 5.4, 5.14**

### Property 10: a Progress_Event always eases the lean back to rest within 1.5 s

For any Lean_In state at any point in its ramp, applying a Progress_Event and then advancing time by `LEAN_EASE_BACK_MS` returns every field of the pose to its rest value, and the pose is monotonically closer to rest at every intermediate time in that window.

**Validates: Requirements 5.2**

### Property 11: lean-in position never exceeds the speed cap

For any two elapsed times 1000 ms apart during a lean-in ramp (full speed or balance-hold half speed), the change in `shiftFraction * LOGICAL_WIDTH` between them is at most `LEAN_SPEED_CAP_PER_S * LOGICAL_WIDTH` per second of elapsed time.

**Validates: Requirements 5.9**

### Property 12: Reduced_Motion changes only opacity, by a bounded step

For any elapsed time during a lean-in ramp with `reducedMotion = true`, `growth` and `shiftFraction` are `0`, and the change in `opacityMul` over any 16 ms of elapsed time is at most 10% of full opacity.

**Validates: Requirements 5.11**

### Property 13: the lean-in ghost box never overlaps a protected region

For any ghost, any point in its lean-in ramp up to the recorded limits for that ghost and Fit_Size, and any of the eight Fit_Sizes, the grown-and-shifted ghost box does not intersect the Sun_Path box, the Compact_Band, the Dock_Panel, the Mute_Button, or the resting box of either other ghost.

**Validates: Requirements 5.7, 5.8**

### Property 14: the mundu always spans the hips to the knees

For any figure's joints and view, the `mundu` polygon's four points equal exactly `[hipL, hipR, kneeR, kneeL]` as projected by `projectFigure`, and every coordinate of every `CharacterShape` polygon is finite.

**Validates: Requirements 9.1, 9.5**

### Property 15: the ghost reaction glow adds no geometry change

For any figure and any elapsed time, the polygons returned by `characterPolygons` are identical whether or not the glow filter is applied by the renderer (the glow is a CSS effect, not a geometry input).

**Validates: Requirements 9.4, 9.8**

### Property 16: the Character_Figure never exceeds its existing frame

For any figure, the `x`/`y` of every point in every `CharacterShape` polygon lies within `[0, width] x [0, height]` of the same frame `projectFigure` already computes for that figure.

**Validates: Requirements 9.9**

### Property 17: Dawn_Result names every ghost exactly once outside the fixed texts, within 25 words

For any of the eight combinations of three `GhostFate`s, `dawnResult`'s output is `DAWN_ALL_BANISHED` when all are banished, `DAWN_NONE_BANISHED` when none are, and otherwise contains each ghost's display name exactly once, joins exactly two names with " and ", and is at most 25 words.

**Validates: Requirements 6.5, 6.6, 6.11**

### Property 18: escaped ghosts always get the one Escape_Caption, staggered and ordered

For any set of ghosts with fate `escaped` at dawn, each is queued the single `ESCAPE_CAPTION` text (never a per-ghost banish Caption), in the order Yakshi, Odiyan, Chathan, each starting at least `FLEE_STAGGER_MS` after the previous queued entry.

**Validates: Requirements 6.1, 6.2, 6.3**

## Testing Strategy

| Test file | Covers |
|---|---|
| `src/game/storyOpening.test.ts` | Properties 1–3; R2.1, 2.3, 2.9, 2.10 (example), 2.11, 2.13, 2.14 (example) |
| `src/game/storyOpening.streak.test.ts` | Property 4; R2.15, 2.16 |
| `tests/layout/opening-layout.test.ts` | R2.17 (geometry at the eight Fit_Sizes, same style as `ghost-motion-box.test.ts`) |
| `src/game/speechFor.test.ts` (extended, spec 5 file) | Properties 5–6; R3.1–3.5 |
| `src/game/moveOutcomes.test.ts` | Property 7; R4.2, 4.6 |
| `src/game/ghostFates.test.ts` | Property 8; R4.1, 4.4, 4.5 |
| `src/session/renderState.test.ts` (extended) | R4.8 (floor), R4.9 (unchanged `cues()` path exercised with the floor) |
| `src/game/leanIn.test.ts` | Properties 9–12; R5.1–5.4, 5.9, 5.10 (example), 5.11, 5.12, 5.14 |
| `tests/layout/lean-in-box.test.ts` | Property 13; R5.7, 5.8 |
| `src/game/dawnResult.test.ts` | Property 17; R6.5, 6.6, 6.11, 6.12 (example, denylist) |
| `src/game/pulariScene` caption/flee tests (extended) | Property 18; R6.1–6.3, 6.4 (example) |
| `tests/layout/dawn-layout.test.ts` (extended) | R6.9 (portraits fit at the six sizes recorded in D6) |
| `src/game/characterFigure.test.ts` | Properties 14–16; R9.1, 9.2 (regression: existing figure tests unchanged), 9.5 |
| `tests/layout/intro-figure.test.ts` (extended) | R9.9 at the eight Fit_Sizes, nine moves, both sides |
| manual | R2.2, 2.7, 2.18, 5.10 (feel), 6.1 (manual half), 9.3, 9.4, 9.6, 9.7, 10.x |

Each property test runs at least 100 iterations with `fast-check`, tagged `Feature: haunted-story, Property N: <title>`.

## Decisions

| # | Decision | Reason |
|---|---|---|
| S1 | The opening lives outside the Session_Machine (confirmed from requirements open point 1); `main.ts` mounts `OpeningController` between notice-acknowledged and the mode choice while the machine already sits in `modeChoice`. | Keeps `src/session` unchanged beyond texts, as R1.6 requires; Esc still works as Stop because the controller forwards it to the same `{kind:'stop'}` input. |
| S2 | `speechFor`'s two phase-line rows are added directly to spec 5's transition table rather than a separate function, and the "speak in order" rule (R3.4) is satisfied by `SpeechEngine` gaining a one-deep pending-say queue rather than by `SpeechResult` returning more than one utterance. | Keeps spec 5's "at most one utterance per call" contract intact; the queue is a 5-line addition to an engine this spec already depends on. |
| S3 | The ghost presence floor (R4.8) is applied inside `renderState.ts`'s existing `storyFor`, as a named presentation clamp on the published `GhostState.presence`, not as a new session rule. | R1.6 allows named presentation fields in `src/session`; the machine's own `ghostPresence` bookkeeping (used for the Lean_In's "how much effort" and for nothing else) is left untouched, so no threshold changes. |
| S4 | The Ghost_Portraits (R6.9) are shown at six of the eight Fit_Sizes and omitted at `1366x650` and `1280x670`, where the measured dock content (520 px) exceeds the 355 px limit. | Measured against the real view model (see "Layout" under Ending); matches Requirement 8's Cut_Order item 3, which explicitly allows cutting the portraits while keeping the spoken Dawn_Result. |
| S5 | `leanIn`'s easing curve duplicates a 2-line smoothstep helper rather than importing `figures.ts`'s `easeInOut`. | Keeps `leanIn.ts` free of a dependency on the figure module, avoiding any risk of an import cycle as the two modules grow. |
| S6 | Odiyan's `shiftFraction` is fixed at 0 for all lean-in math (open point 9: "Odiyan stands at the centre, so he grows and does not shift sideways"). | Direct instruction from the requirements' open points; implemented as a per-ghost multiplier on `shiftFraction`, not a special case in the ramp math itself. |
| D1 (layout-only placement) | The Ghost_Portraits sit in a new row of the dawn Dock_Panel, directly under the Dawn_Result sentence and above the streak line. | Keeps the existing dock content order (headline, then new content, then the unchanged streak/Continue), matching the player-feedback design's own placement convention. |
| D2 (layout-only placement) | The Story_Opening's Subtitle strip and Skip button use the same inset and corner convention as the Mute_Button (2% of height) rather than new numbers. | Reuses an already-reviewed inset instead of inventing one. |
| S7 | Omitting the Ghost_Portraits at `1366x650` and `1280x670` (S4) is accepted by the orchestrator as a layout-only, size-limited use of the Cut_Order the author approved (Requirement 8, criterion 1, item 3). | Portraits are on the cut list. Hiding them only where they do not fit hides the least, and the spoken and subtitled Dawn_Result stays at every size. This closes the earlier open issue about R6.9. |
| S8 | The opening drone and drum peak gain (R2.9) is not a threshold in the steering sense. It is a sound level set like the other voice gains in `src/game/audio`, kept under the existing limiter, `MAX_CUE_PEAK` and the Voice_Budget. No measured recording is needed. | Workflow rule 4 covers detector thresholds measured on real recordings. A synthesised one-shot level is tuned by ear and bounded by the existing caps. This closes the earlier open issue about R2.9. |
| D3 (layout-only placement) | At `1366x650` and `1280x670` the dawn Dock_Panel shows the headline, the Dawn_Result, the streak line, "Come back tomorrow" and Continue, with no Ghost_Portraits row. At the other six Fit_Sizes the portraits row sits under the Dawn_Result (D1). | Same decision as S4 and S7, recorded as a placement so the layout test and the overlay code read one list. |

| S9 (task 1.4, layout-only) | `openingSkipRect` is a 4.5 em wide, 1.9 em high button at the button size, bottom-right at 2% of the height from the edges. `openingStopRect` is its mirror, bottom-left. `openingSubtitleRect` is centred, `y0 = 0.68H`, width `min(0.8W, 1200)`, and `y1 = min(0.92H, skip.y0 - 1% of H)`. | At 1280x670 the Skip button is 61 px high and reaches up to 0.89H, so the design's fixed `y1 = 0.92H` would overlap it. Capping `y1` above the buttons keeps the strip clear of them at every Fit_Size and still above every resting Ghost_Box (which end above 0.6H). |
| S10 (task 1.4) | While the opening is mounted it sets `data-pulari-opening` on `body`, and one CSS rule hides the overlay's text zones. The Mute_Button (z-index 11) stays visible and works. The opening's own root sits at z-index 10, after the overlay. | The session is already in `modeChoice`, so its card would show through the opening. Hiding the zones by a body attribute needs no change to `overlayController.ts` or to `src/session`. |
| S11 (task 1.4) | `boot.ts` speaks an instruction or hint with `sayAfterCurrent` while a phase line is the utterance still speaking, and with `say` otherwise. Counts are still dropped by the planner and the engine. | R3.4: a later line of the same transition must not cut off the phase line. Behaviour for every other pair of lines is unchanged. |
| S12 (task 1.4) | The scene hides all three ghosts when the opening mounts (`hideGhostsForOpening`), fades each in with `fadeInGhost`, and `endOpening` fades any ghost still below full alpha to 1 over `GHOST_FADE_MS`. The opening alpha multiplies the normal ghost alpha. | Fades only, no jump: after the opening, the normal drawing is multiplied by 1. A Skip mid-fade eases the remaining ghosts in instead of popping them. |
| S14 (task 2.2) | A move is `completed` or `skipped` by the **cause of the dispatch** that took the routine away from it, not by `progressFraction`. `SessionController.apply` labels each dispatch with `causeOf(input)` and passes the cause of the dispatch that left the move as a third argument to the `onRenderStateChanged` callbacks, beside the meter (never a `RenderState` field). Rule: `repProgress`, `holdProgress`, `holdDone`, `setGentler` and `setSupportAid` leave a move only through `finishMove` after the player's own reps or held time met the target, so they mean `completed`; `skip`, `tick` (Auto_Skip is the only tick that finishes a move) and any other input mean `skipped`. `setGentler` and `setSupportAid` are a sixth cause kind, `targetChange`, so a real completion is not counted as a skip. The full proof is in "Move_Tracker and ghostFates". | No `RenderState` shows a finished move at its target: `finishMove` and `enterMove` run in one dispatch and `ActiveMoveState.outcome` is never set, so two published states cannot tell a completion from a skip. `src/session` must not change (the user ruled it out), and guessing from progress would be wrong. The controller is the only place that dispatches, so the cause is exact. |
| S13 (task 2.3) | The ghost box grows about its bottom centre; the limits are per ghost and size, growth first, and the shift is held to 4% (`LEAN_SHIFT_EASE_BACK_CAP`). The Dock_Panels and Caption_Plaques are not limits (never on screen during a lean, and already over the resting ghosts). `LEAN_LIMITS` in `src/game/leanIn.ts` carries the measured table. Under Reduced_Motion or the still level the lamp flicker is 0 as well as the ghost's growth and shift. | Measured numbers are in "Lean-in limits (task 2.3)". 4% is the only shift for which R5.2 (1.5 s) and R5.9 (4% per second) both hold. R5.11 names only the ghost, so the lamp rule is the cautious reading. |

## Open issues for self-review

- Closed in task 2.3: Property 11's speed cap. The ramp peaks at 0.0375 of the scene width per second (0.01875 for a Balance_Hold), under the 0.04 cap. The 1.5 s ease-back was the real risk and is held under the cap by the 4% shift limit (see "Lean-in limits (task 2.3)" above), confirmed numerically in `src/game/leanIn.test.ts`.
- For the author (task 2.3): the reduced limits make Yakshi's lean small (growth 12.5% at most, no shift) and Odiyan's small (9%, no shift), because the resting Ghost_Boxes of those two are 16 px apart and each box includes its motion margin. Enlarging the lean needs a decision on the box margins or the ghost positions, which this task does not take.
