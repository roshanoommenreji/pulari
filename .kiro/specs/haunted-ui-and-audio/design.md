# Design Document: Haunted UI and Audio

## Overview

This spec gives Pulari its Costume-Contest look and sound: the tharavad art, a sun that rises from behind the roof, three ghosts with their own motion, a glowing figure for each move, a player shadow, a carved-wood overlay, and a fully synthesised Web Audio soundtrack. It replaces every placeholder the game-session spec drew; it changes no game logic. `src/detector` and `src/session` keep their thresholds, targets and timers untouched.

The seam is the one the game-session design built for this: `SessionController` publishes one `RenderState` per tick, and `PulariScene` and the overlay draw whatever it says. This spec adds:
- Ten art files in `public/art/`, loaded by id, with placeholder fallback kept.
- A pure `cues(prev, next)` function that turns two `RenderState`s into a list of `Cue`s, used by both the scene (flinches, captions, ghost flight) and a new Web Audio engine.
- A pure `shadow` field the `SessionController` (not `src/session`) adds to its own copy of the render state it hands the scene, carrying the player's joints for the on-screen shadow — `toRenderState` in `src/session` never produces or reads it, so `src/session` stays free of pose data.
- Pure figure-pose, ghost-motion, effects-governor and shadow-layout modules, each unit-tested without Phaser or a DOM.
- CSS-only carved-wood styling and three Dock_Panels (title, breath, dawn) that replace the plain centred card for those three screens.

Lean scope for a one-day budget: every task ends with a playable, committed, CI-green slice, in the order Art/scene/sun/ghosts → Sound → Move figures → Title/overlay/dawn → Player shadow → Hook/README/readability. The cut list, if time runs short: player shadow, figures in the compact HUD, fireflies and mist. Sound, mute, reduced motion and the README disclosure are never cut.

## Architecture

```mermaid
flowchart LR
    SM[SessionMachine\nsrc/session] --> RS[toRenderState\nsrc/session/renderState.ts]
    RS --> SC[SessionController\nsrc/game/sessionController.ts]
    PF[latest PoseFrame] --> SC
    SC -->|RenderState + shadow| PS[PulariScene\nsrc/game/pulariScene.ts]
    SC -->|RenderState| OC[overlayController\nsrc/ui]
    SC -->|prev, next RenderState+shadow| CUE[cues()\nsrc/game/cues.ts]
    CUE -->|Cue[]| PS
    CUE -->|Cue[]| AE[AudioEngine\nsrc/game/audio]
    PS --> ART[public/art/*.webp\nvia manifest + placeholders]
    PS --> FIG[Figure module\nsrc/game/figures]
    PS --> SHD[shadowLayout\nsrc/game/shadowLayout.ts]
    OC --> HUD[hudLayout.ts + overlayStyles.ts\n+ dockPanel additions]
```

- **`src/game/cues.ts`** (new, pure): `cues(prev: RenderState, next: RenderState): Cue[]`. No Phaser, DOM or clock. Both the scene and the audio engine call it with the same two states each tick, so they never disagree about what happened.
- **`src/game/audio/`** (new): `AudioEngine` (Web Audio, created lazily on first gesture), `voices.ts` (one function per Cue → oscillator/noise graph, pure data describing the graph so it's testable without a real `AudioContext`), `mix.ts` (phase gain scaling, ambience crossfade, limiter wiring).
- **`src/game/figures.ts`** (new, pure): per-move `Figure` (joint positions for Start_Pose and Target_Pose), mirrored, plus the pure interpolation used for the slow animation.
- **`src/game/ghostMotion.ts`** (new, pure): per-ghost offset functions (sway, stomp, dart) as a function of elapsed ms and `Effects_Level`.
- **`src/game/effectsGovernor.ts`** (new, pure): frame-rate history → `Effects_Level`.
- **`src/game/shadowLayout.ts`** (new, pure): Shadow_Gap computation and the "does the shadow box avoid every other box" check, built on `hudLayout.ts` and `storyMath.ts`.
- **`src/game/assets/manifest.ts`, `placeholders.ts`, `storyMath.ts`** (modified): new asset ids for the Art_Set, moved sun/ghost constants, `artUrl`.
- **`src/ui/hudLayout.ts`, `overlayStyles.ts`, `theme.ts`** (modified): Dock_Panel geometry, carved-wood CSS tokens; existing Compact_Band/Intro_Card/type-scale constants are untouched.
- **`src/session/texts.ts`, `renderState.ts`** (modified, still pure, still in `src/session`): new constants for the title hook, Malayalam word, ghost Captions, mute labels; `RenderState` gains no field here (`shadow` is attached by the controller to the object it passes to the scene, not by `toRenderState`).

### Module layout (new/changed files)

| File | Content |
|---|---|
| `src/game/cues.ts` | `cues(prev, next)`, `Cue` type |
| `src/game/audio/audioEngine.ts` | Lifecycle: create on gesture, mute, suspend/resume, limiter |
| `src/game/audio/voices.ts` | Pure voice specs per Cue and per ambience |
| `src/game/audio/mix.ts` | Phase gain table, ambience crossfade curve, Voice_Budget check |
| `src/game/figures.ts` | `Figure` per move, `interpolateFigure`, mirroring |
| `src/game/ghostMotion.ts` | `ghostOffset(ghost, elapsedMs, level)` |
| `src/game/effectsGovernor.ts` | `nextEffectsLevel(history, level, hidden)` |
| `src/game/shadowLayout.ts` | `shadowGapRect(vm, viewportW, viewportH)`, `shadowFits` |
| `src/game/assets/manifest.ts` | New ids: `tharavad-*`, `ghost-*` art variants, `art.sun` stays code-drawn |
| `src/game/assets/storyMath.ts` | `SUN_Y_HIDDEN = 680`, new `GHOST_CENTRES`, `SUN_PATH_BOX`, `coverTransform` |
| `src/game/sessionController.ts` | Attaches `shadow` to the object passed to the scene; calls `cues()` once per publish and forwards to scene + audio |
| `src/ui/hudLayout.ts` | `DOCK_PANEL` rects for title/breath/dawn |
| `src/ui/overlayStyles.ts` | Carved-wood tokens, Dock_Panel CSS |
| `src/session/texts.ts` | Title hook, Malayalam word, ghost Captions, mute labels |
| `.kiro/hooks/review-texts.json` | PostFileSave hook on `texts.ts` |

### Dependency rules (additions to game-session's table)

| Folder | May import from | Must not import |
|---|---|---|
| `src/game/cues.ts` | `src/session` (types only) | Phaser, DOM, `src/game/audio`, `src/ui` |
| `src/game/figures.ts`, `ghostMotion.ts`, `effectsGovernor.ts` | `src/detector` (types), plain math | Phaser, DOM, storage |
| `src/game/shadowLayout.ts` | `src/ui/hudLayout.ts`, `src/game/assets/storyMath.ts` | Phaser, DOM |
| `src/game/audio/*` | nothing project-specific beyond `cues.ts` types | `src/session`, `src/game/pulariScene.ts` |

These are checked by the existing ESLint boundary test (`tests/lint/boundaries.test.ts`), extended with the new paths (Requirement 21.3).

## Components and Interfaces

### Art loading and paths

`public/art/*.webp` is served by Vite exactly like `public/mediapipe/`: Vite copies `public/` verbatim into `dist/` at the build root, so `art/<file>` sits next to `index.html`. `src/game/assets/artUrl.ts` exports:

```pascal
FUNCTION artUrl(file: string) -> string
  RETURN import.meta.env.BASE_URL + 'art/' + file
```

`import.meta.env.BASE_URL` is Vite's own base (`vite.config.ts` sets `base: './'`), so the URL is always relative and resolves under a GitHub Pages sub-path exactly as `mediapipe/` already does. Phaser's `this.load.image(key, url)` uses an `Image`/`HTMLImageElement` load by default (not XHR), so no `connect-src` entry is needed; the existing `connect-src 'self'` is untouched (Requirement 1.4, 1.5). This was confirmed against Phaser 3.90's own loader option `loader.imageLoadType`, which defaults to browser `Image` loading and only switches to `HTMLImageElement` explicitly — either way the request is a normal same-origin image fetch governed by `img-src`, which this project leaves unrestricted, same as the existing sun/ghost placeholder graphics.

On `this.load.on('loaderror', ...)` for one of the ten keys, the scene removes that key from a `loadedKeys: Set<AssetId>` it keeps; `pickRenderer(id, loadedKeys)` (pure, in `placeholders.ts`) returns the placeholder drawer instead of the texture-drawing path for any id not in the set, so a failed load falls back exactly like today and the game stays playable (Requirement 1.6).

### Scene layers and the cover transform

Draw order, back to front, each on its own fixed Phaser depth: `Full_Layer(0)`, `stars(10)`, `sun(20)`, `Front_Layer(30)`, `mist(40)`, `ghosts(50)`, `lamp(60)`, `effects/captions(70)`. The sun is behind the Front_Layer so the house and trees occlude it below the roofline (Requirement 2.1, 3.4).

`coverTransform(viewportW, viewportH)` replaces `envelopeTransform`: same `scale = max(W/1920, H/1080)`, but anchored to the bottom instead of centred vertically:

```pascal
FUNCTION coverTransform(viewportW, viewportH) -> { scale, offsetX, offsetY }
  scale = max(viewportW / 1920, viewportH / 1080)
  offsetX = (viewportW - 1920 * scale) / 2       // still centred horizontally
  offsetY = viewportH - 1080 * scale             // bottom-anchored: no gap below
```

This is implemented at the Phaser layer by keeping `Scale.ENVELOP` (which already centres both axes) and instead shifting the **scene's own root container** down by `(1080*scale - viewportH)` when the scene is taller than the viewport, so the bottom of the 1920×1080 artwork always touches the bottom of the window. This is simpler than reimplementing ENVELOP (Phaser 3.90 docs give no bottom-anchored scale mode; `RESIZE` would require redoing all drawing math per resize, rejected for the same reason game-session's D68 rejected it). `coverTransform` is the pure version the layout tests use; `PulariScene` reads the same numbers from a `Phaser.Cameras.Scene2D.Camera` scroll offset it sets from `coverTransform`, so the test and the runtime use one source of truth.

House_Safe_Range (aspect 1.53 to 2.0, i.e. roughly 16:10 to 2:1) is the window in which cropping touches neither the house sides (x 0.08–0.93) nor the bottom. Outside it (narrower than 1.53, which includes 4:3) the sides crop further into the house; this is accepted as a known limit, same spirit as game-session's D68, and is why game-session's supported-range criteria (24.13, 24.14) narrow from "4:3 to 2:1" to "1.53 to 2.0" here (Requirement 19.1).

Crossfade: `fullLayerAlpha(timeOfDay, sunHeight)` and the matching front-layer alpha are driven by one smoothed sun height, not the raw `story.sunHeight`, so the picture never jumps on a sudden Weight credit:

```pascal
FUNCTION smoothedSunHeight(prevDisplayed, target, dtMs) -> number
  // exponential approach, time constant 600 ms; monotone toward target, no overshoot
  k = 1 - exp(-dtMs / 600)
  RETURN prevDisplayed + (target - prevDisplayed) * k
```

Night is always opacity 1 (it is the base layer); pre-dawn fades in from sun height 0.15 to 0.55 and out again by 0.85; sunrise fades in from 0.55 to 1. The Full_Layer and Front_Layer of a given time of day always share one alpha value (Requirement 2.2), computed once and applied to both.

### The sun

Code-drawn disc with a radial-gradient glow texture generated once at boot (`this.textures.generateTexture` from a `Graphics` object), not a static asset — the Art_Set has no sun file (Requirement 3.1). `sunY(sunHeight)` changes its hidden value from 525 to **680** (Requirement 3.2); `SUN_RADIUS` (110) and `SUN_X` (960) are unchanged. `SUN_PATH_BOX` becomes `{ x0: 850, y0: 120, x1: 1070, y1: 562 }` — only the part above the Roofline (y 562 = 0.52 × 1080) counts as visible progress bar (Requirement 3.5). At sun height 0 the disc (centre y 680, radius 110) spans y 570–790, i.e. entirely below 562, so it is fully hidden behind the house (Requirement 3.3); the first visible sliver appears once `sunY(h) - 110 < 562`, i.e. `h > 0.0247`, far below the smallest single Weight credit (2/26 ≈ 0.077), satisfying Requirement 3.6 (centre rises `(680-230)*2/26 ≈ 34.6px` per smallest credit, comfortably over the 30px floor).

Dawn glow swell (Requirement 3.7): a tween on the glow texture's scale from 1.0 to 1.6 over 3000 ms, started once when `screen` becomes `dawn`, held at 1.6 — implemented with Phaser's tween system in the scene (not pure; covered by the Cue `dawn` triggering it, unit-tested indirectly through `cues()` returning `dawn` exactly once per session, Property in Requirement 6.8/7 area, see below).

### Night life and the lamp

Stars: a fixed set of 40 point sprites (pure positions, seeded so the test can check them), alpha from a twinkle function with ≤10% amplitude, each fading to 0 by sun height 0.9 (Requirement 2.8, 4.1). Fireflies and mist are driven by `Effects_Level` (Requirement 4.2, 4.3) — both are cut-first items per the kickoff's cut order, implemented but allowed to ship with the simplest particle emitter Phaser provides if time is short.

Lamp: unchanged position math is replaced per the kickoff's explicit position (`x 1600`, bottom `y 650`, Requirement 4.6) to keep it clear of the sun's column (x 850–1070) and the breath Dock_Panel. `lampScale` (existing pure function in `storyMath.ts`) is reused unchanged — it is not a threshold or timer, it is drawing math, so moving its draw position does not touch Requirement 19.3's "no threshold/target/timer" guarantee. Flame flicker (≤8% brightness, Requirement 4.5) is a second, faster sine term added only to the glow's alpha, not to `lampScale` itself.

### Ghosts: placement, motion, reactions, captions

Ghost centres move to `{ yakshi: {x: 330, y: 300}, odiyan: {x: 640, y: 260}, chathan: {x: 1450, y: 300} }` per the kickoff (Requirement 5.1); y stays as game-session's D73 chose it (above the Compact_Band). `GHOST_BOXES` are recomputed from these centres plus each image's own pixel size (not the old placeholder shape sizes) **plus the largest motion offset** of `ghostMotion.ts`, so the layout test's "does not intersect Compact_Band/Sun_Path" check (Requirement 5.3) is proven for the box the ghost can actually reach, not just its resting position.

```pascal
// src/game/ghostMotion.ts (pure)
FUNCTION ghostOffset(ghost: GhostName, elapsedMs: number, level: EffectsLevel) -> {dx, dy}
  IF level == 'still': RETURN {dx: 0, dy: 0}
  SWITCH ghost
    'yakshi':  sway,  dx = 18*sin(elapsedMs/1400), dy = 6*sin(elapsedMs/2600)
    'odiyan':  stomp, dy = -10*abs(sin(elapsedMs/900)), dx = 0   // plus a smoke puff flag every ~1.8s
    'chathan': dart,  dx/dy driven by a small pseudo-random waypoint walk, clamped to ±40px, re-targeted every 500-900ms
  CLAMP dx, dy to the documented largest motion per ghost (used to build GHOST_BOXES)
```

Flinch (Requirement 6.1, 6.2): the scene keeps a per-ghost `flinchUntilMs`; on a `rep` Cue naming a ghost it sets that ghost's `flinchUntilMs = now + 350`, and on a `heldSecond` Cue it sets it for every ghost with `presence > 0`. While `now < flinchUntilMs` the ghost's scale pulses slightly (a fixed, capped bump, not open-ended), which both satisfies "flinch" and keeps the flash-rate rule (Requirement 16.3, 16.4): one bump per Cue, Cues are naturally rate-limited by the detector/session's own rep/hold cadence, and the scene additionally clamps flinch starts to at most one per ghost per 350ms window (Requirement 6.2) regardless of Cue burstiness.

Ghost flee (Requirement 6.3, 6.7): on a `ghostFlee` Cue the scene starts a 1600ms tween (shrink to 0 scale, alpha to 0, slight upward drift — "dissolves into light") and shows that ghost's Caption. On the transition to `dawn`, any ghost still above presence 0 gets one `ghostFlee` Cue each (from `cues()`, Requirement 7.8/6.7); the **scene**, not the cue function, staggers their *visual* start by 700ms each (Requirement 6.7, 15.4) by queuing them — the cue function itself fires all qualifying `ghostFlee` Cues in the same call, in ghost order, so the pure function stays trivially testable, and only the stateful scene owns the 700ms stagger and the one-Caption-at-a-time queue (Requirement 6.6).

Captions live in `texts.ts` (Requirement 6.4):

```typescript
export const GHOST_FLEE_CAPTIONS: Readonly<Record<GhostId, string>> = Object.freeze({
  yakshi: 'Yakshi drifts off, unimpressed.',   // PENDING USER DECISION — see Needs the user
  odiyan: 'Odiyan stomps away, grumbling.',     // PENDING USER DECISION
  chathan: 'Chathan vanishes in a huff.',       // PENDING USER DECISION
});
```
Each is ≤24 characters is NOT met by the drafts above (they run 28–32 characters) — flagged as an open point for the user to pick final wording within the 24-character budget, or the budget is relaxed; see "Needs the user". The *mechanism* (one plaque, 48px text, 7:1 contrast, top Caption lane clear of the Sun_Path) is final regardless of final wording (Requirement 6.5).

### The cue function

```pascal
// src/game/cues.ts (pure, no Phaser/DOM/clock)
TYPE Cue =
  | { kind: 'sessionReset' }
  | { kind: 'rep'; ghost: GhostId | undefined }
  | { kind: 'heldSecond' }
  | { kind: 'sideChange' }
  | { kind: 'moveComplete' }
  | { kind: 'ghostFlee'; ghost: GhostId }
  | { kind: 'phaseChange'; phase: StoryState['phase'] }
  | { kind: 'breathIn' }
  | { kind: 'breathOut' }
  | { kind: 'dawn' }

FUNCTION cues(prev: RenderState, next: RenderState) -> Cue[]
  out = []
  IF next.screen == 'title' AND prev.screen != 'title': RETURN [{kind:'sessionReset'}]  // exclusive (R7.10)
  IF reps done rose (same moveId): out.push({kind:'rep', ghost: ghostThatDropped(prev, next)})
  IF floor(hold.heldMs/1000) rose (same moveId+side): out.push({kind:'heldSecond'})
  IF move.side changed (same moveId): out.push({kind:'sideChange'})
  IF routineIndex rose OR (prev.screen=='move' AND next.screen=='breath'): out.push({kind:'moveComplete'})
  FOR each ghost where prev.presence>0 AND next.presence==0: out.push({kind:'ghostFlee', ghost})
  IF prev.story.phase != next.story.phase: out.push({kind:'phaseChange', phase: next.story.phase})
  IF next.screen=='breath': derive breath half-cycle edge from breath.progressFraction, push breathIn/breathOut at most once per call
  IF next.screen=='dawn' AND prev.screen!='dawn': out.push({kind:'dawn'})
  RETURN out in the fixed order above (R7.11)
```

`ghostThatDropped` replays the exact game-session rule (Requirement 16.2 of game-session: reps lower the ghost picked by `kalariRepCount % 3` in Yakshi/Odiyan/Chathan order) by comparing which `story.ghosts[i].presence` actually fell between the two states — it reads only the two `RenderState`s, no session internals, so it stays a pure function of its two inputs (Requirement 7.1). Breath in/out edges are derived purely from `breath.progressFraction` and the known 4s/6s split (`BREATH_IN_MS`/`BREATH_CYCLE_MS` already exported by `storyMath.ts`), comparing `prev` and `next` fractions to detect which 10-second sub-window the fraction moved into — no new timer, just arithmetic on data already in `RenderState` (Requirement 7.9, 19.3).

`cues(s, s)` returns `[]` for any `s` (Requirement 7.2) because every branch above is a strict inequality or a transition test; this is the required property test.

### Audio engine

```pascal
// src/game/audio/audioEngine.ts
INTERFACE AudioContextLike  // mirrors dev/recorder/cues.ts's AudioContextLike; same shape reused for testability
  currentTime, destination, createOscillator(), createGain(), createBufferSource(), createBuffer(), createBiquadFilter()

CLASS AudioEngine
  CONSTRUCTOR(factory: () => AudioContextLike, nowMs: () => number)
    // no context created yet (R8.2)
  onFirstGesture(): creates ctx, master gain -> DynamicsCompressorNode (limiter) -> ctx.destination
  setMuted(on: boolean): master gain to 0 or restored level; never persisted (R8.4)
  onCue(cue: Cue, phase: Phase): looks up voices.ts spec, checks Voice_Budget (mix.ts), schedules or drops (R8.8)
  onAmbience(sunHeight: number): sets night/dawn ambience gains from the crossfade curve (R9.1)
  onVisibilityHidden()/onVisibilityVisible(): ctx.suspend()/resume() (R8.5)
  // any thrown error from context creation/resume is caught and logging is silent; engine stays in 'silent' mode (R8.6)
```

Lifecycle hookup: `main.ts` wires `AudioEngine.onFirstGesture` to the same keyboard/pointer listeners `KeyboardInputSource`/the overlay already attach for the first interaction — a `once` listener on `pointerdown`/`keydown` at the document level, added once in `boot.ts` so the pure `SessionController`/`sessionMachine` stay untouched (no game logic changes). The Mute button and the `M` key (Requirement 8.3) are a new `UiAction = 'toggleMute'` the overlay sends; `toggleMute` does not go through `SessionMachine` (muting is presentation, not session state) — it is handled directly by a small `MuteController` in `src/game` that both calls `AudioEngine.setMuted` and updates the button's pressed state, independent of `RenderState`.

Limiter and Voice_Budget (Requirement 8.7, 8.8, 8.9): one `DynamicsCompressorNode` (threshold −12dB, ratio 12, fast attack/release) sits after the master gain, so peaks are always limited regardless of how many voices overlap. The Voice_Budget is a second, independent guard that *prevents piling on* rather than relying on the limiter to just squash it: `mix.ts` keeps a list of `{cueKind, startedAtMs, peakGain}` for currently-sounding voices (pruned by each voice's own known duration) and `canStart(newPeakGain)` returns false once the sum would exceed `VOICE_BUDGET = 1.0`; additionally, a repeat of a Cue kind already sounding is dropped outright (e.g., a burst of `rep` Cues within one bell's decay never stacks). This is the required property test: for any sequence of Cues fed at any times, the sum of concurrently-scheduled peak gains never exceeds `VOICE_BUDGET`.

Phase gain (Requirement 9.3): `PHASE_GAIN: Record<'kalari'|'yoga'|'breath', number> = {kalari: 1.0, yoga: 0.6, breath: 0.45}`, multiplied into every cue voice's gain and into the ambience crossfade, read from `story.phase` already in `RenderState`.

Sound content (Requirement 9.2) — each a pure `VoiceSpec` (oscillator type, frequency/sweep, envelope, optional filtered-noise burst) in `voices.ts`, so the *shape* of each cue sound is unit-testable (frequencies, durations, gain envelopes) without any audio actually rendering:

| Cue | Sound shape |
|---|---|
| `rep` | Short (~90ms) low sine "tap" with a fast decay, like a soft drum. |
| `heldSecond` | ~60ms triangle tick; frequency rises with held whole-seconds (`baseHz * 1.02^heldSeconds`, capped). |
| `sideChange` | Two quick (~70ms) tones, a fifth apart, soft sine. |
| `moveComplete` | ~500ms bell: sine + a quiet higher partial, slow decay. |
| `ghostFlee` | ~700ms filtered-noise whoosh (lowpass sweep) with a short pitch-wobble sine layered in for the "comic wobble". |
| `breathIn` / `breathOut` | ~1.5s soft sine ramp up / down in both pitch and gain. |
| `dawn` | ~2s three-note rising chord, sine, soft attack. |
| ambience (night) | Filtered noise (crickets: bandpass-swept short bursts), a very low sine drone, slow lowpass-filtered noise (wind). |
| ambience (dawn) | A warmer low drone (higher filter cutoff than night) plus occasional short bird chirp bursts (bandpass noise or quick sine glides), capped at 2 concurrent (R9.6). |

Failure mode (Requirement 8.6): `onFirstGesture` wraps context creation in try/catch; any throw (or a `resume()` rejection) sets an internal `silent` flag, after which `onCue`/`onAmbience` are no-ops — the Mute button still toggles a (meaningless but harmless) flag so its UI contract doesn't special-case this state.

### Move figures

```pascal
// src/game/figures.ts (pure)
INTERFACE FigureJoints  // head, shoulders L/R, elbows L/R, wrists L/R, hips L/R, knees L/R, ankles L/R — 13 points
  readonly [joint: string]: {x: number, y: number}   // normalised figure space, not image space

INTERFACE Figure
  readonly moveId: MoveId
  readonly start: FigureJoints
  readonly target: FigureJoints
  readonly sided: boolean

FUNCTION mirror(joints: FigureJoints) -> FigureJoints   // flips x about the figure's vertical axis
FUNCTION interpolateFigure(a: FigureJoints, b: FigureJoints, t: number) -> FigureJoints  // lerp per joint, t in 0..1 eased
```

Each of the nine `Figure`s is authored as plain joint coordinates chosen to satisfy Requirement 10.4–10.10 (see "Figure test" below) — these are drawing data, not thresholds, so authoring them is not a `src/detector` change. The overlay draws a `Figure` with simple line segments (bones) and dots (joints) with a glow filter, in the Figure_Reserve of the Intro_Card (full size) and, if `shadowLayout`-style fit checks pass, a small version above the Right_Panel's count during a Compact_Step (first item cut if time is short, per the kickoff's cut order).

**Figure test** (Requirement 10.4): the test converts a `Figure`'s `target` (and `mirror(target)` for the other side) into a full 33-landmark `PoseFrame` using the same `tests/generators/bodyPose.ts`-style mapping already used by the detector's own property tests — only the 13 figure joints are meaningful; the remaining MediaPipe landmarks (face, hands) are filled with plausible fixed positions and full visibility, since no move's enter threshold reads them. For each rep move the test calls `getRepMove(moveId, 'standing').sample(measureFrame(frame, DEFAULT_THRESHOLDS), DEFAULT_THRESHOLDS)` and asserts every channel's `enterAllowed && qualifies` are true and `enterValue` clears the channel's own `enter.threshold` (e.g. `squat.bentDeg` for Gaja vadivu, `lunge.bentDeg` for Ashva vadivu, `swing.forwardDeg`/`swing.straightLegDeg` for the leg swing). For each hold move the test calls `HOLD_EVALUATORS[moveId](measureFrame(frame, ...), DEFAULT_THRESHOLDS, 'entry', false, side)` and asserts `.valid === true` (and `.side` matches for sided holds). This directly satisfies Requirement 10.4 using the detector's own exported functions (`measureFrame`, `getRepMove`, `HOLD_EVALUATORS`), with no threshold duplicated or guessed.

Specific pose notes, all expressed as joint angles the test checks directly:
- **Gaja vadivu** (10.6): wrists coincide (`start=target` for both wrists), elbows straight (angle ≥ `arm.straightDeg`=150°) with wrists forward of shoulders at shoulder height, knees at a partial bend below `squat.bentDeg`=135° (e.g. 120°) but above a "no deep squat" floor of `135 - 15 = 120`... chosen as exactly 120° to stay inside the "entry value plus 15°" ceiling of Requirement 10.10.
- **Vrikshasana** (10.7): lifted ankle placed at `footTolSwu.entry`=0.55 SWU from the standing calf segment and `ankleKneeHeight` ≥ `kneeBandSwu.entry`=0.25 SWU above the standing knee — authored directly from these two config constants so the figure and the threshold cannot drift apart.
- **Ashva vadivu / leg swing** (10.8): working knee at `lunge.bentDeg`−10°=120°, back knee at `lunge.straightDeg`+5°=165°; swing knee at `swing.straightLegDeg`+5°=165°, hip flexion at `swing.forwardDeg`+10°=40°.
- **Virabhadrasana II / Hasta Uttanasana** (10.9): arms abducted at 90° shoulder angle (mid-`abductMin..abductMax` entry range) for Virabhadrasana, both shoulder angles at `overheadDeg.entry`+10°=140° for Hasta Uttanasana.
- **No floor pose, no jump, no excess depth** (10.10): every authored angle is checked at authoring time to sit between the move's `enter` threshold and that threshold ±15°, enforced by a second unit test that reads the same config constants and the authored Figures and asserts the gap.

Calibration figure (Requirement 11): a static standing `Figure` (arms relaxed, not the "straight forward" Gaja pose) with knees ≥ `squat.straightDeg`=160°, shoulder angle <30° (arms down), elbows ≥ `arm.straightDeg`. Drawn next to `CALIBRATING_LINE`, not animated (it's a single `Target_Pose`, no Start_Pose needed), included in the game-session overflow estimate as one more block in the calibrating card (Requirement 11.3) — this is the one new overflow-estimate entry this spec adds to an existing, unmodified estimate function.

### Player shadow

The player's joints never enter `src/session`. The `SessionController` already holds the latest `PoseFrame` (it owns the `MoveDetector`/`PoseSource` per game-session's design); this spec has it build a small `ShadowJoints` (≤13 normalised points, mirrored, no pixel data) from that same frame and pass it to the scene **alongside**, not inside, the `RenderState` it gets from `toRenderState`:

```pascal
// src/game/sessionController.ts (extension, no src/session change)
INTERFACE SceneTarget
  applyRenderState(state: RenderState, shadow: ShadowJoints | undefined): void   // widened signature

shadow = session.mode == 'camera' ? shadowFromPoseFrame(latestPoseFrame, trackingLostMs) : undefined
scene.applyRenderState(render, shadow)
```

This keeps `RenderState` itself (and `toRenderState`) untouched — `src/session` still produces exactly the object game-session's tests check — while giving the scene what it needs. `shadowFromPoseFrame` is a small pure function in `src/game/shadowLayout.ts` reading 13 of the 33 `PoseFrame.image` landmarks (same ones `measure.ts` already names: shoulders, elbows, wrists, hips, knees, ankles, plus a synthesised head point above the shoulder midpoint) and mirroring x, with `tracking: 'ok' | 'lost'` set from "no frame in 600ms" or "mean visibility of those 13 < 0.5" (Requirement 12.1, 12.6).

`shadowGapRect(vm, viewportW, viewportH)` (pure, Requirement 12.4) computes the Shadow_Gap from the same view-model + `hudLayout.ts` numbers the overflow estimate uses: the gap is `rightPanelRect.x0 - leftPanelRect.x1` of the actual (text-fitted) panels, not the maximum 64%/34% allowance, so the shadow genuinely never overlaps either panel even when a panel is narrower than its cap. If that gap width is <15% of the viewport width, `shadowFits` returns false and the scene draws nothing (Requirement 12.2, 12.3). The box the shadow occupies is additionally checked against the Sun_Path, Ghost_Boxes, Mute_Button rect and the Caption lane (Requirement 12.5) — all pure rectangle-intersection checks reusing `storyMath.ts`'s `Box` type.

### Title, overlay style and Dock_Panel

Title (Requirement 13): night scene, ghosts drifting (their normal motion, undocked from the "no ghost covers the Sun_Path" rule since there is no Sun_Path progress to protect pre-session — Requirement 13.6 explicitly exempts the title Dock_Panel from Requirement 5.3's box-intersection rule), `TITLE_HEADLINE` ("Pulari"), a new constant `TITLE_MALAYALAM = '\u0D2A\u0D41\u0D32\u0D30\u0D3F'` (പുലരി), a new `TITLE_HOOK` sentence (see "Needs the user"), and `BEGIN_LABEL`, all inside a Dock_Panel.

Overlay style (Requirement 14.1, 14.2): `src/ui/theme.ts` gains carved-wood gradient tokens (dark brown base, a 1–2px lamp-gold border, a subtle inset shadow for "carved" relief) layered via CSS (`background: linear-gradient(...)`, `border`, `box-shadow`) on the existing opaque `panelBg`-class rectangles — no image is used, and because the panel stays opaque (not semi-transparent), the existing contrast-ratio test keeps working against the *panel's own* lightest gradient stop rather than needing to sample the canvas behind it, which keeps Requirement 14.2 a pure, DOM-free unit test exactly like today's `theme.test.ts`.

Dock_Panel (Requirement 14.4–14.6): a new `OverlayLayout` value `'dock'` alongside the existing `'card' | 'compact' | 'intro'`; `hudLayout.ts` gains:

```pascal
CONSTANT DOCK_PANEL_TITLE  = { maxWidthVw: 60, maxHeightVh: 62 }
CONSTANT DOCK_PANEL_BREATH_DAWN = { maxWidthVw: 50, maxHeightVh: 53 }
CONSTANT DOCK_INSET_BOTTOM_VH = 2
```
positioned bottom-centred (`left: 50%; transform: translateX(-50%); bottom: 2vh`), sized by content exactly like the existing centred card (`width: fit-content`, capped by the max). `planRegions`/`regionsOf`/`partsOf` in `hudLayout.ts` get a `'dock'` region that reuses the `'card'` region's part list (headline, lines, hud, countdown, hint, buttons) — the screens themselves (title/breath/dawn) don't change what they show, only where. The overflow estimate (`tests/layout/overflow.test.ts`) adds the three Dock_Panel cases at the four fit sizes using the existing `estimateBlockHeight` function unchanged (Requirement 14.5).

Dock_Panel vs. the sun (Requirement 14.6): the breath and dawn Dock_Panels are checked against the sun disc at sun height 0.84 — the lowest sun height at which Breath can start, since Breath is reached only after crediting ≥22 of 26 Weight (every routine item except Breath's own 4), so `sunProgress ≥ 22/26 ≈ 0.846`. At that height `sunY(0.846) ≈ 300`, disc spans y 190–410, comfortably above the Dock_Panel's top edge (`62% down the 1080-tall logical scene at the smallest viewport`, i.e. well below y 410) at every tested size — verified by the layout test, not asserted by inspection alone.

Other screens (notice, mode choice, camera setup, framing, calibrating) keep layout `'card'` and the existing centred-card geometry (Requirement 14.8), just repainted with the carved-wood tokens.

### Dawn screen

Full sunrise layers, the swollen sun glow (already specified under "The sun"), birds (a small particle-style sprite set capped per `Effects_Level`, Requirement 15.3), and the dawn Dock_Panel with the unchanged game-session streak/continue texts (Requirement 15.2). Ghost Captions for any ghost that hadn't fled play 700ms apart (Requirement 15.4), reusing the same queue the scene already built for mid-session flees (Requirement 6.6).

### Motion safety and the effects governor

```pascal
// src/game/effectsGovernor.ts (pure)
TYPE EffectsLevel = 'full' | 'reduced' | 'minimal' | 'still'

FUNCTION nextEffectsLevel(
  belowThresholdMsRun: number,   // consecutive ms the fps has stayed < 30
  current: EffectsLevel,
  reducedMotionPref: boolean,
) -> EffectsLevel
  IF reducedMotionPref: RETURN 'still'          // overrides fps-driven level entirely (R16.2)
  IF belowThresholdMsRun >= 3000 AND current != 'minimal': RETURN stepDown(current)
  RETURN current   // never steps up automatically; a full reload is the only way back up (R17.3)
```
`stepDown`: `full → reduced → minimal`; `minimal` is the floor for fps-driven degrading (`still` is reachable only via `prefers-reduced-motion`, never via fps, since a slow machine isn't necessarily a motion-sensitive player). The scene feeds this a rolling fps sample each `update()`, resetting `belowThresholdMsRun` to 0 whenever the instantaneous fps is ≥30, and skips accumulating time across a hidden-tab gap (Requirement 17.4) by having the same `VisibilityHost` the controller already uses also reset the governor's run-timer on `onVisible`.

Particle caps table (Requirement 17.1): `{full: 120, reduced: 50, minimal: 0, still: 0}`, strictly decreasing, read by the firefly/mist/bird emitters to cap their `maxParticles` config.

Flash-rate rule (Requirement 16.3, 16.4): every effect whose brightness/alpha change exceeds 10% within one update (flinches, the lamp flicker, star twinkle, caption appearance) is enumerated in one small table (`src/game/flashBudget.ts`, pure) with its own natural rate; a unit test asserts each rate is ≤3/s, and a combined test feeds the full Cue vocabulary through `cues()` at the fastest rate the session machine can actually produce (bounded by `rep.minDurationMs`=400ms and `hold` progress ticks) and asserts no 1-second sliding window ever contains more than 3 qualifying flashes system-wide — this is the test that gives Requirement 16.4 its teeth beyond the per-effect table.

### Performance

Covered above under "Motion safety"; Requirement 17.5 (the scene never draws more particles than the cap) is enforced structurally by passing the cap straight into each Phaser particle emitter's own `maxParticles`/quantity config, so there's no separate runtime check needed beyond trusting Phaser's own emitter limit, which the unit test confirms by reading the emitter config object (not by counting live particles, which would need a running game).

## Data Models

```pascal
// src/game/cues.ts
TYPE GhostId = 'yakshi' | 'odiyan' | 'chathan'   // re-exported from src/session/renderState.ts
TYPE Phase = 'kalari' | 'yoga' | 'breath' | 'dawn'

TYPE Cue =
  | { kind: 'sessionReset' }
  | { kind: 'rep'; ghost: GhostId | undefined }
  | { kind: 'heldSecond' }
  | { kind: 'sideChange' }
  | { kind: 'moveComplete' }
  | { kind: 'ghostFlee'; ghost: GhostId }
  | { kind: 'phaseChange'; phase: Phase }
  | { kind: 'breathIn' }
  | { kind: 'breathOut' }
  | { kind: 'dawn' }

// src/game/shadowLayout.ts
TYPE TrackingState = 'ok' | 'lost'
INTERFACE ShadowJoints
  readonly tracking: TrackingState
  readonly joints: Readonly<Record<ShadowJointName, { x: number; y: number } | undefined>>  // mirrored, normalised 0..1

// src/game/figures.ts
INTERFACE FigureJoints { readonly [joint: string]: { x: number; y: number } }
INTERFACE Figure {
  readonly moveId: MoveId
  readonly start: FigureJoints
  readonly target: FigureJoints
  readonly sided: boolean
}

// src/game/effectsGovernor.ts
TYPE EffectsLevel = 'full' | 'reduced' | 'minimal' | 'still'

// src/game/audio/voices.ts
INTERFACE VoiceSpec {
  readonly kind: Cue['kind'] | 'ambienceNight' | 'ambienceDawn'
  readonly peakGain: number
  readonly durationMs: number
  // plus oscillator type / frequency curve / filter data, consumed by audioEngine.ts
}
```

No new field is added to `src/session/renderState.ts`'s `RenderState`. `shadow` is attached by `SessionController` to the *scene's* input, not to the `RenderState` object itself, and `toRenderState` (the only producer game-session's tests check) is unmodified — this directly satisfies the kickoff's "don't change `toRenderState`" instruction and Requirement 12.1.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: No cue from an unchanged state

*For any* `RenderState` `s`, `cues(s, s)` returns an empty array.

**Validates: Requirements 7.2**

### Property 2: At most one flee per ghost, exactly one dawn per session

*For any* sequence of `SessionInput`s the `SessionMachine` accepts (generated the same way game-session's Property 1 generator does, restricted to inputs that reach `dawn`), applying `cues()` to every pair of consecutive published `RenderState`s returns at most one `ghostFlee` Cue per ghost across the whole sequence, and exactly one `dawn` Cue across the whole sequence.

**Validates: Requirements 6.8**

### Property 3: The Voice_Budget is never exceeded

*For any* sequence of Cues delivered to the `AudioEngine` at any sequence of times (within a bounded test window), the sum of the peak gains of all voices the engine's internal ledger reports as currently sounding never exceeds `VOICE_BUDGET`.

**Validates: Requirements 8.9**

These three are the only property tests this spec adds (Property 1 and 2 required, Property 3 optional per the lean-scope rule, since it exercises a cheap, pure, in-memory ledger where 100+ generated Cue sequences are far more likely to find a stacking bug than two or three hand-picked ones — this is squarely the "your code's logic, varies meaningfully with input, cheap to run" case the PBT decision guide calls for). Every other acceptance criterion in this spec is a UI-rendering, drawing-math, audio-shape, or table/example fact best proven with a handful of concrete cases (positions, sizes, named sounds) rather than a universal quantifier, which is why the design does not propose further properties for, e.g., ghost placement constants, Dock_Panel sizes, or the specific Figure joint angles — those are exact numbers from the spec text, checked by example tests against the same numbers.

## Error Handling

| Condition | Behaviour |
|---|---|
| An Art_Set image fails to load | `pickRenderer` falls back to the existing placeholder drawer for that id; game stays playable (R1.6). |
| Web Audio missing, or context creation/resume throws | `AudioEngine` enters a silent no-op mode; no error surfaces to the game; Mute button still toggles (R8.6). |
| No pose frame for 600ms, or mean shadow-joint visibility <0.5 | `shadow.tracking = 'lost'`; scene dims the shadow to 30% instead of hiding it (R12.6). |
| Shadow_Gap <15% of viewport width | Scene draws no shadow at all (R12.3). |
| `prefers-reduced-motion` on, at any time | Effects_Level forced to `still`; governor's fps-driven logic is bypassed (R16.2). |
| Sustained <30fps for 3s | Effects_Level steps down one level; never steps back up automatically (R17.2, R17.3). |
| Headless browser unavailable for the screenshot task | Task reports this and lists the screens for the author to capture by hand (R20.3). |

## Testing Strategy

**Unit tests** cover: `artUrl`, `pickRenderer` fallback, `coverTransform`/`sunY`/`SUN_PATH_BOX`/`GHOST_BOXES` geometry at the House_Safe_Range sizes (table test extending game-session's `hud-region.test.ts` pattern), the crossfade/smoothing functions, `cues()` for every Cue kind (example per transition, Requirements 7.3–7.9), `ghostOffset` clamping, `effectsGovernor` state transitions, `shadowLayout` fit/overlap checks, the Figure test described above (table over all nine moves and both sides), the calibration figure's angle checks, the overflow-estimate additions for the Dock_Panels and the Figure_Reserve/calibration-figure blocks, the carved-wood contrast check (extends `theme.test.ts`), the Caption text rules (extends game-session's text-rule test), the `AudioEngine`/`voices.ts`/`mix.ts` behaviour with an injected fake `AudioContextLike` (mirroring `dev/recorder/cues.ts`'s existing pattern), the Mute button/`M` key wiring, the hook file's JSON/BOM validity, and the hygiene/boundary/CSP/build tests extended to the new files and `public/art/`.

**Property tests**: the three listed above, each with ≥100 iterations (fast-check, already a pinned dependency), tagged `Feature: haunted-ui-and-audio, Property N: <text>`.

**Build test**: extends `tests/build/no-dev-code.test.ts` to assert the ten `art/*.webp` files exist in the temporary build output with the same byte length as `public/art/`, and that no built file contains a non-relative reference to them (Requirement 1.3); extends the CSP test to assert the policy string is unchanged (Requirement 1.4).

**Manual checks**: the title/breath/dawn scene look, the Figure's slow animation and mirroring, the calibration figure placement, the Shadow in a live camera session, Requirement 16.5 (no attack/blame visuals), and the 1366×768/1920×1080 readability pass with screenshots (Requirement 20).

## Dependency and Package Changes

None. No dependency is added, removed or re-pinned; `package.json` is unchanged (Requirement 21.1).

## Analysis decisions

Analyze Requirements was done by hand against this design and the steering files, following the rules the workflow specifies: R1 strict reading of every SHALL; R2 never take progress away or shame; R3 camera mode hands-free from 2 m; R4 dev tools degrade gracefully; R5 controls behave as expected; R6 choose the simpler of two compliant answers; R7 already-decided items stand; R8 layout-only conflicts choose the option that hides the least, never hides a safety hint, never shrinks text, with the choice written down.

| # | Req | Finding | Decision | Rule |
|---|---|---|---|---|
| A1 | 2.5, 19.1 | Phaser 3.90 has no built-in bottom-anchored ENVELOP-equivalent scale mode. | Keep `Scale.ENVELOP` for the canvas-fit math, and bottom-anchor by shifting the scene's own camera scroll by the leftover vertical crop, computed by a new pure `coverTransform`. Simpler than reimplementing RESIZE-based layout (same reasoning as game-session's D68). | R6 |
| A2 | 1.5 | The kickoff worried the CSP's `connect-src` might need widening for art loads. | Phaser's default image loader uses `Image`/`HTMLImageElement`, governed by `img-src` (unrestricted in this project), not `connect-src`. No CSP change needed; confirmed via Context7 against the pinned Phaser 3.90.0 changelog entries for `loader.imageLoadType`. | R6 |
| A3 | 2.6, 19.1 | Narrowing the supported aspect range from game-session's "4:3 to 2:1" was requested by the kickoff's own "never crop the house" goal, but needed an exact number. | House_Safe_Range = 1.53 to 2.0, computed from the house's x 0.08–0.93 span against a 1920-wide canvas cropped symmetrically; below 1.53 (including 4:3) the house sides crop further, accepted as a known limit and written into Requirement 19.1 as the one game-session range this spec narrows. | R6, R8 |
| A4 | 6.4 | The kickoff's own example Caption lines run longer than its own "≤24 characters" instruction once drafted in full sentences. | Keep the 24-character budget in the requirement (it drives the plaque's small lane) and mark the three example lines PENDING USER DECISION rather than silently relaxing the limit or silently rewording the user's examples. | R8 (never shrink a stated budget without asking) |
| A5 | 12.1 | The kickoff flagged that player joints aren't in `RenderState` today and asked for a design decision. | `SessionController` attaches `shadow` to the object it hands the *scene* only, widening `SceneTarget.applyRenderState`'s signature; `toRenderState` and `RenderState` itself (what `src/ui` and game-session's tests use) are untouched. This is the "separate read-only channel" option from the kickoff's own list, chosen because it needs zero change to `src/session` or to any game-session test. | R6, R7 |
| A6 | 14.4 | The kickoff's own prose gives one approximate Dock_Panel size ("at most 50vw wide, at most 53vh tall") but the title screen carries more text (headline + Malayalam word + hook + REST_WELL variant) than breath/dawn. | Give the title Dock_Panel a larger budget (60vw, 62vh) than breath/dawn (50vw, 53vh), proven by the overflow estimate at all four fit sizes rather than reusing one number for all three screens, which the estimate showed would be tight for the title's `REST_WELL` case. | R8 |
| A7 | 9.2 | "Cues: ... breath in and out" was listed without saying whether they are one cue or two, or how they'd be detected without a new timer. | Two Cues (`breathIn`, `breathOut`), derived purely from `breath.progressFraction` already in `RenderState` against the existing, unchanged `BREATH_IN_MS`/`BREATH_CYCLE_MS` constants — no new timer, satisfying "don't change timers" (Requirement 19.3). | R6, R7 |
| A8 | 10.3 | "small in the compact HUD, if it fits" is explicitly conditional in the kickoff. | Treated as the first item on the kickoff's own cut list; implemented behind the same fit-check pattern as the Shadow (reuse `shadowLayout`-style box checks against the Right_Panel), so it degrades to "not drawn" rather than overflowing, with no new criterion forcing it to always appear. | R7 |
| A9 | 17.2 | "automatically if the frame rate stays under 30 for 3 seconds" doesn't say whether the level can recover. | Never step back up automatically (a `full` reload is the only way back to `full`), matching how most game engines treat degrade-on-load; stated explicitly as Requirement 17.3 rather than left implicit. | R6 |

**Needs the user** (new player-visible text, or a decision affecting the supported-range narrowing; each has a recommended default so work is not blocked):

1. **Three ghost-flee Caption lines** (Requirement 6.4) — drafted above, each currently 28–32 characters against the stated ≤24 budget. *Recommended default: keep the budget at 24 and shorten the drafts to, e.g., "Yakshi drifts off." (18), "Odiyan stomps off." (18), "Chathan blinks out." (19).* PENDING USER DECISION.
2. **The title hook line** (Requirement 13.3) — no draft exists yet; needs one sentence, system-font-safe, following `culture.md`/`safety.md`. *Recommended default: "A haunted house, a morning routine, and a little light."* PENDING USER DECISION.
3. **The two Mute button labels** (unmuted/muted state text or icon-only) — not specified by the kickoff beyond "a Mute button". *Recommended default: icon-only button (🔈/🔇-style, drawn in CSS, not emoji, to avoid a font dependency) with an `aria-label` of "Mute sound"/"Unmute sound".* PENDING USER DECISION.
4. **The narrowed supported aspect range** (1.53–2.0 vs. game-session's 4:3–2:1, Analysis decision A3) — a product/scope choice, not purely technical. *Recommended default: accept the narrowing; 4:3 is uncommon for this kind of full-bleed background game and the alternative (inset/letterboxed art) was rejected by the kickoff's own "cover the window" instruction.* PENDING USER DECISION.
5. **Dock_Panel for Breath and Dawn only, vs. also Title** (game-session's own open point, left undecided there) — this spec resolves it by giving *all three* (title, breath, dawn) a Dock_Panel, which is a superset of what game-session left open. *Recommended default: accept — it is simpler to give one consistent treatment to the three non-Move, non-card-style screens than to special-case Title differently.* PENDING USER DECISION (confirms the choice already reflected in Requirement 14.4).
