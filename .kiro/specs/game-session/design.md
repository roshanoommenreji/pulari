# Design Document: Game Session

## Overview

Game_Session is the playable Pulari routine, end to end: title, safety and privacy notice, mode choice (Camera or Keyboard), camera setup and calibration, the three phases (Kalari, Yoga, Breath), and the dawn screen with the streak. It wraps the existing `src/detector/` (which only counts reps and holds) with a game layer that owns the routine, the targets, the sides, the order of moves and the story. Keyboard mode plays the identical routine without a camera, so the game is fully playable without pose tracking. Seated mode is out of scope for this spec. Art and sound are placeholders, structured so a later spec (`haunted-ui-and-audio`) can swap them in without touching session logic.

The game is **hands-free in camera mode**. The player stands about 2 m from the screen and cannot click between moves, so every step after the camera starts advances by itself on a visible countdown: the intro card (8 s), the get-ready step, calibration retries, and the skip offer ("Moving on in 10 s"). Buttons and keys (Enter, S, G, C) always work as well, for someone near the keyboard. Only the screens before the camera starts (title, notice, mode choice) and the dawn screen's Continue need a click, because the player is at the device before the session and the session is over at dawn. A **Stop** button and the Esc key are available on every screen from the notice to the end of the breath phase. They are an extra control for someone near the keyboard: nothing waits for them, and the hands-free flow does not depend on them.

Four areas are added:

- `src/session/` — pure TypeScript. The routine, the state machine and its deadlines, progress, story state shape, streak logic, all player-facing texts, the `RenderState` type and its producer, and the overlay view-model function. No DOM, Phaser, MediaPipe or detector classes (detector *types* only).
- `src/game/` — Phaser 3.90.0 scenes that render the sun, ghosts, lamp and tharavad placeholder, plus the `SessionController` that forwards input and detector events into `src/session/`.
- `src/ui/` — a thin DOM layer: it applies the view model to HTML overlays (accessible, large text) and forwards clicks and keys. It holds no decisions.
- `src/dev/` — dev-only (`import.meta.env.DEV`) fixture capture and fixture-replay pose source, excluded from the production bundle.

## Architecture

```mermaid
graph TD
    subgraph "src/session (pure)"
        SM[SessionMachine + tick deadlines]
        RD[Routine data + targets]
        PG[Progress function]
        ST[Story state]
        SK[Streak logic]
        TX[Texts]
        RS[RenderState type + toRenderState]
        VM[toViewModel]
    end
    subgraph "src/game (Phaser)"
        SC[PulariScene]
        SunV[Sun / Ghost / Lamp views]
        SCtl[SessionController]
    end
    subgraph "src/ui (thin DOM layer)"
        OC[overlayController: applies view model, forwards clicks and keys]
        Th[theme: palette]
    end
    subgraph "src/pose (existing)"
        Cam[createPoseAdapter]
    end
    subgraph "src/dev (dev-only)"
        Cap[Fixture capture]
        Rep[Fixture replay pose source]
    end
    subgraph "src/detector (existing, untouched)"
        MD[MoveDetector]
    end

    SCtl --> SM
    SCtl --> RS
    SCtl --> MD
    SCtl --> Cam
    SCtl -. DEV only .-> Cap
    SCtl -. DEV only .-> Rep
    SC --> SCtl
    SC --> SunV
    OC --> VM
    OC --> SCtl
    SM --> RD
    SM --> PG
    SM --> ST
    SM --> SK
    VM --> TX
    RS --> SM
```

### Module layout (`src/session/`)

| File | Content |
|---|---|
| `types.ts` | `SessionState`, `ActiveMoveState`, `SessionInput` |
| `constants.ts` | timer constants (below), hold grace constants mirrored from the detector config |
| `routine.ts` | frozen routine table, `targetsFor(move, gentler)`, `TOTAL_WEIGHT` |
| `sessionMachine.ts` | `SessionMachine.dispatch(input, nowMs)` |
| `progress.ts` | `sunProgress` |
| `calibrationPolicy.ts` | `shouldOfferKeyboard(failCount)` |
| `streak.ts` | `recordSessionFinished`, `parseStreakRecord`, `localDateString` |
| `texts.ts` | every player-facing string: notice, mode choice, intro cards, hints, offers, dawn |
| `renderState.ts` | the `RenderState` type and the pure `toRenderState(state, nowMs)` |
| `viewModel.ts` | the pure `toViewModel(render)`; no DOM imports |

### Dependency rules

| Folder | May import from | Must not import |
|---|---|---|
| `src/session/` | `src/detector` (`import type` only: `MoveId`, `Side`, `GuidanceKind`, `HoldStartOptions`) | DOM, Phaser, MediaPipe, value imports from `src/detector`, `src/game`, `src/ui`, `src/pose`, `src/dev` |
| `src/game/` | `src/session`, `src/pose`, `src/detector`, Phaser | `src/dev` outside a DEV guard |
| `src/ui/` | `src/session` (types, `toViewModel`), DOM | Phaser, MediaPipe, `src/game`, `src/pose`, `src/detector`, `src/dev` |
| `src/pose/` | (existing, unchanged) | — |
| `src/dev/` | `src/session`, `src/game`, `src/detector`, `src/pose` | must only be reachable behind `import.meta.env.DEV` |

`RenderState` is a pure type in `src/session/renderState.ts`. `src/game` and `src/ui` both import it from `src/session`; neither imports it from the other. `toRenderState(state: SessionState, nowMs: number): RenderState` is pure and lives next to the type, so producing it from `SessionState` needs no DOM or Phaser. The overlay view-model function `toViewModel` is also in `src/session` (not `src/ui`), because the ESLint boundary for `src/session` already forbids the DOM, and that places every text and every countdown rule under the same purity guarantee and unit tests. `src/ui` stays a thin layer that copies the view model into DOM nodes.

`src/session` importing detector *types* (never the detector class) keeps the session core free of MediaPipe, Phaser and the DOM while sharing the `MoveId`/`Side`/`GuidanceKind` vocabulary, so those types cannot drift. This mirrors how `src/detector/fixture.ts` reuses its own `types.ts`.

**ESLint boundary** (new blocks in `eslint.config.js`, same shape as the existing `src/detector/**/*.ts` block):

```pascal
FILES "src/session/**/*.ts":
  no-restricted-imports (base rule):
    paths: ["phaser"]
    patterns:
      group: ["phaser/*", "@mediapipe/*", "**/pose", "**/pose/**", "**/game", "**/game/**",
               "**/ui", "**/ui/**", "**/dev", "**/dev/**",
               "src/pose", "src/pose/**", "src/game", "src/game/**",
               "src/ui", "src/ui/**", "src/dev", "src/dev/**"]
  @typescript-eslint/no-restricted-imports:
    patterns: [{ group: ["**/detector", "**/detector/**", "src/detector", "src/detector/**"],
                 allowTypeImports: true }]     // value imports from the detector are errors
  no-restricted-globals: [same DOM/network/storage list as src/detector/]

FILES "src/game/**/*.ts":
  no-restricted-imports:
    patterns: group: ["**/dev", "**/dev/**"]      // static import of src/dev is an error; dynamic import() is not covered and is allowed

FILES "src/ui/**/*.ts":
  no-restricted-imports:
    paths: ["phaser"]
    patterns: group: ["phaser/*", "@mediapipe/*", "**/game", "**/game/**", "**/pose", "**/pose/**",
                      "**/detector", "**/detector/**", "**/dev", "**/dev/**"]
```

The `allowTypeImports` option of `@typescript-eslint/no-restricted-imports` was checked against the typescript-eslint documentation through Context7. The index had no page for the pinned 8.73.0, so the current docs were served; the option is set per path or pattern. The first implementation task confirms it against 8.73.0 by adding a failing import and checking that lint rejects it.

`src/session` gets the same global restrictions as `src/detector` (no `localStorage`, `document`, `fetch`, ...) because the streak logic accepts an **injected** storage object instead of reaching for `localStorage`; this keeps the streak date logic unit-testable and the folder pure.

### Production exclusion of `src/dev`

- `src/game/sessionController.ts` never imports `src/dev/*` with a static `import`. It uses:
  ```pascal
  IF import.meta.env.DEV THEN
    module ← AWAIT dynamic_import("../dev/captureBridge")
    module.installDevTools(controller)
  ```
- `import.meta.env.DEV` is statically replaced by Vite and is `false` in a production build, so the dynamic `import()` is dead code and Rollup tree-shaking removes the import and the `src/dev` chunk (checked against the pinned Vite 8.3.8 docs: `import.meta.env.DEV` usage is tree-shaken in production builds).
- **Build test** (`tests/build/no-dev-code.test.ts`): runs Vite's JS `build()` itself into a temporary folder under `.vitest/` (`build.copyPublicDir: false`, so the large MediaPipe files are not copied), then greps every emitted file for the literal marker string `"__PULARI_DEV_MARKER__"` and asserts it is absent. It does not need `dist/`, so the workflow order (test, typecheck, lint, build) does not matter (D49). **The marker is a string literal that `installDevTools` in `captureBridge.ts` uses at run time (for example in a `console.debug` call).** A top-level comment, which the earlier draft used, is removed by the minifier and would make the test pass even when dev code was bundled. Every other file under `src/dev/` also carries a marker comment, for readers. A **positive control** builds a second temporary bundle whose entry statically imports `captureBridge.ts` and asserts that the marker is present, which proves the test can fail. A static import is also stopped earlier by an ESLint block on `src/game/**` (static `import` of `src/dev` is an error; dynamic `import()` is allowed).
- **Boundary test** (`tests/lint/boundaries.test.ts`): uses the ESLint Node API `lintText` with a `filePath` inside each folder to check that the forbidden imports and globals give errors and the allowed `import type` gives none (D50).

## Components and Interfaces

### `SessionMachine` (`src/session/sessionMachine.ts`)

**Purpose**: The pure state machine described under "Session State Machine", with the per-move and calibration sub-machines. It holds no real timers. Every timed step is a **deadline timestamp stored in `SessionState`**, and the caller advances time by dispatching `{kind: 'tick'}` with the current `nowMs`. A tick that passes a deadline performs the transition. This makes every countdown unit-testable with plain numbers.

```pascal
INTERFACE SessionMachine
  state: SessionState              // current top-level + per-move sub-state, read-only
  dispatch(input: SessionInput, nowMs: number): SessionState
END INTERFACE
```

**Responsibilities**:
- Owns routine position, per-move sub-state, the session flags `gentler` and `supportAid`, `completedOrSkippedWeight`, and `failCount`.
- Evaluates deadlines on `tick`: intro auto-advance, get-ready, calibration retry delay, no-progress offer, auto-skip, breath end.
- Never touches the DOM, Phaser, MediaPipe, `localStorage` or the detector.

### `SessionController` (`src/game/sessionController.ts`)

**Purpose**: The only component that owns a `MoveDetector`, a `PoseSource`, and an `InputSource`. Bridges detector/keyboard events into `SessionInput`s for `SessionMachine`, and publishes `RenderState` to the scene and the overlay layer.

```pascal
INTERFACE SessionController
  start(mode: 'camera' | 'keyboard'): Promise<void>
  update(): void                    // called once per Phaser scene update(); reads the injected Clock, ticks the detector, dispatches {kind:'tick'}
  dispatchUiAction(action: UiAction): void
  readonly renderState: RenderState
  onRenderStateChanged(cb: (state: RenderState) => void): Unsubscribe
END INTERFACE

TYPE UiAction = 'acknowledge' | 'chooseCamera' | 'chooseKeyboard' | 'ready' | 'skip'
              | 'gentler' | 'toggleSupportAid' | 'continue' | 'stop'
```

**Responsibilities**:
- Instantiates `CameraPoseSource`/`FixtureReplayPoseSource` (dev-only) or `KeyboardInputSource` depending on mode.
- Maps `DetectorEvent` → `SessionInput` (table under "Detector Bridge").
- **One clock.** The controller reads a single injected `Clock` backed by `performance.now()`. The pose adapter stamps frames with `performance.now()` (`src/pose/poseAdapter.ts`), so the detector, `detector.tick(now)` and the machine's `tick` all share that timeline. The Phaser `update(time, delta)` argument is not used for timing. (Phaser 3.90.0 calls `Scene.update` after `create`, every step; confirmed through Context7. Its `time` is the loop timestamp, which this design deliberately ignores so that a mismatch between clocks cannot break the detector's strictly increasing timestamps.)
- Reads/writes the streak via an injected `StreakStore`/`Clock`.

### `PulariScene` (`src/game/pulariScene.ts`)

**Purpose**: The single Phaser `Scene`. Draws `story` (sun, ghosts, lamp, tharavad placeholder) from `RenderState` using the asset manifest and placeholder-drawing module. It makes no logic decisions.

```pascal
INTERFACE PulariSceneLike
  applyRenderState(state: RenderState): void
  update(time: number, delta: number): void   // Phaser lifecycle hook; calls controller.update()
END INTERFACE
```

### `toRenderState` and `toViewModel` (`src/session/`)

```pascal
FUNCTION toRenderState(state: SessionState, nowMs: number): RenderState   // pure
FUNCTION toViewModel(render: RenderState): OverlayViewModel               // pure, no DOM
```

### `overlayController` (`src/ui/overlayController.ts`)

**Purpose**: The thin DOM layer. It calls `toViewModel(render)`, then writes the result into the overlay elements (show/hide the visible screen, set text, create buttons, set the countdown label, set the `aria-live` text). It forwards button clicks and key presses to `SessionController.dispatchUiAction`. It makes no decisions and is not unit-tested; correctness of what is shown lives in `toViewModel`. It is checked by hand in a browser.

```pascal
INTERFACE OverlayController
  render(state: RenderState): void
  onAction(cb: (action: UiAction) => void): Unsubscribe
END INTERFACE
```

## Session State Machine

```mermaid
stateDiagram-v2
    [*] --> Title
    Title --> Notice : start (click or Enter)
    Notice --> ModeChoice : acknowledged (click or Enter)
    ModeChoice --> CameraSetup : chose Camera
    ModeChoice --> RoutineKalari : chose Keyboard
    CameraSetup --> Framing : camera granted
    CameraSetup --> ModeChoice : camera denied/failed (offer keyboard)
    Framing --> Calibrating : body in view (automatic)
    Calibrating --> RoutineKalari : calibration-complete (automatic)
    Calibrating --> Calibrating : calibration-failed, fail count < 3 (automatic retry after 3 s)
    Calibrating --> ModeChoice : calibration-failed, fail count = 3 (offer keyboard)
    RoutineKalari --> RoutineYoga : all Kalari moves done/skipped
    RoutineYoga --> Breath : all Yoga moves done/skipped
    Breath --> Dawn : breath timer elapsed, or Skip
    Dawn --> Title : continue (click or Enter)
    Notice --> Title : stop (Esc or Stop button)
    ModeChoice --> Title : stop
    CameraSetup --> Title : stop
    Framing --> Title : stop
    Calibrating --> Title : stop
    RoutineKalari --> Title : stop (any Move step)
    RoutineYoga --> Title : stop (any Move step)
    Breath --> Title : stop
```

**Stop.** The input `stop` is valid on every state except `Title` and `Dawn` (the Stop_Screens). It enters `Title` at once with `stoppedNotice = true`, with no confirmation, resets the session as Continue does (flags, weight, failCount, mode, active Move, deadlines, sun and ghosts), records no streak and stores nothing. The controller also stops the Pose_Source (see "Pose Source Abstraction and Lifecycle"). On `Title` and `Dawn` `stop` is ignored. `stop` is not in the Input_Guard list, so it works in the first 400 ms of a screen or Move.

### Hands-free timers

All constants live in `src/session/constants.ts`.

| Timer | Constant | Runs while | Paused by gating guidance? | Ends by |
|---|---|---|---|---|
| Intro auto-advance | `INTRO_AUTO_MS = 8000` | the move's intro card is shown | No (see decision below) | → get-ready (camera) or → playing (keyboard); or the player presses "I'm ready" / Enter first |
| Get ready | `GET_READY_MS = 2500` | camera mode, between intro and recalibration | No | → recalibrating |
| Initial calibration retry delay | `CALIBRATION_RETRY_MS = 3000` | after a failed initial calibration, `failCount < 3` | No | → calibrating again |
| No-progress offer | `NO_PROGRESS_MS = 45000` | `playing`, no progress since the move started or last progressed | **Yes**: the deadline moves later by the gated duration | → offer |
| Auto-skip | `AUTO_SKIP_MS = 10000` | the offer is shown | **Cancelled**, not paused | → move done as skipped |
| Breath | `BREATH_MS = 60000` | breath phase | No | → dawn |

**Decisions** (each is also recorded under Assumptions):

- **Same timers in both modes.** Keyboard mode uses the same intro auto-advance and the same 45 s / 10 s skip rule. The button, Enter, S, G and C always work, in both modes. One rule set means one set of tests, and a keyboard player who stalls is moved on gently, the same as a camera player. Keyboard mode only skips the camera steps (get-ready and recalibration).
- **The intro countdown does not pause when the body is out of view.** The card is shown while the player is still walking into position, and the next step (`recalibrating`) already waits for a still, framed body and shows the framing hints. Pausing the card would let a player who is out of view stall the flow with nobody able to click.
- **The "Moving on in 10 s" countdown is cancelled by any progress event** (a counted rep, a hold-progress event, a hold-complete, a side completing), **by a gating guidance starting**, and by the player choosing Gentler. On cancel, the 45 s timer restarts from that moment. The countdown does not pause: a gating guidance means the problem is framing, not difficulty, so the offer is withdrawn and the hint is shown instead.
- **Auto-skip never penalises.** It uses the same transition as the Skip button: the move's remaining sun weight is credited, no text blames the player, the streak is unaffected, and the detector is not told anything.
- **Input guard (analysis D2).** `INPUT_GUARD_MS = 400` in `constants.ts`. After a screen or Move change the machine ignores `startSession`, `acknowledgeNotice`, `moveReady`, `skip` and `continueToTitle` for 400 ms, so a key repeat, or a key plus a button click, acts once and cannot skip the next Move. The Property 1 and 2 generators advance the fake clock by at least 400 ms between player inputs.
- **Stop is not guarded (D57).** `stop` is not among the inputs the Input_Guard ignores. A doubled stop is harmless: the first enters `Title`, where the second is an invalid input and is ignored. Stop works at every Move step, including intro, get-ready and recalibrating, and is never delayed by a countdown.
- **Invalid inputs are ignored (D1).** `dispatch` returns the same state for an input that does not apply to the current state (for example `moveReady` while playing, or a second `holdDone` for a finished side).
- **Deadlines (D14).** Every new deadline is computed from the `nowMs` of the input that starts the step, never from the old deadline, and one `tick` takes at most one timed transition. A long gap between ticks cannot cascade through several steps.
- **Hidden page (D27).** The controller listens for `visibilitychange`. On return it dispatches `{kind: 'shiftTime', byMs}` with the hidden duration, and the machine moves every pending deadline (intro, get-ready, calibration retry, no-progress, auto-skip, breath) later by that amount. The detector's own grace timers are not shifted: a hold that was running simply breaks, as it would for any gap.
- **Update order (D25).** On each `update()` the controller first processes the pose frames and detector events, then calls `detector.tick(now)`, then dispatches `{kind: 'tick'}`. A progress event and a deadline in the same frame are resolved in the player's favour.
- **Date clock versus millisecond clock (D54).** The streak logic uses `DateClock = { now(): Date }`. The controller uses `MsClock = { nowMs(): number }` backed by `performance.now()`. (The earlier draft called both `Clock`.)

### Per-move sub-machine (used for every move in Kalari and Yoga)

```mermaid
stateDiagram-v2
    [*] --> Intro
    Intro --> GetReady : ready pressed, or 8 s elapsed (camera)
    Intro --> Playing : ready pressed, or 8 s elapsed (keyboard)
    GetReady --> Recalibrating : countdown elapsed (2.5 s)
    Recalibrating --> Recalibrating : failed, attempt < 3 (silent retry)
    Recalibrating --> Playing : succeeded
    Recalibrating --> Playing : 3 attempts failed (previous profile, soft hint)
    Playing --> Playing : rep/hold progress
    Playing --> Done : target reached
    Playing --> Done : Skip (button or S)
    Playing --> Hinted : gating guidance
    Playing --> Offer : 45 s without progress
    Hinted --> Playing : guidance cleared
    Hinted --> Done : Skip
    Offer --> Playing : progress, Gentler, or guidance (cancels countdown)
    Offer --> Done : Skip, or 10 s elapsed (auto-skip)
    Done --> [*]
```

Guards and timers:

- `Intro`: shows the card for `INTRO_AUTO_MS`. `introDeadlineMs = nowMs + INTRO_AUTO_MS` is set on entry. The visible countdown is `ceil((introDeadlineMs - nowMs) / 1000)` seconds.
- `GetReady → Recalibrating`: `GET_READY_MS = 2500`; the overlay shows "Get ready: stand still, arms at your sides". Camera mode only; keyboard mode goes `Intro → Playing` directly.
- `Recalibrating`: see **Detector bridge → Per-move recalibration**.
- `Playing → Hinted`: a gating `guidance` event (`body-not-in-view`, `too-close`, `low-visibility`) arrives. The hint is shown and the game's own timers pause (next bullet).
- `Playing → Offer`: `noProgressDeadlineMs` passes while not gated. The offer shows "No rush." and "Moving on in 10 s" (no name, no side line) with "Gentler" and "Skip" buttons. `autoSkipDeadlineMs = nowMs + AUTO_SKIP_MS`.
- `Offer → Done`: `autoSkipDeadlineMs` passes (auto-skip), or Skip is pressed.
- `Hinted → Playing`: `guidance-cleared` for the last active gating kind.
- `Playing/Hinted/Offer → Done`: target reached or Skip. Skip is a persistent control on every move.
- **Gating pause rule.** While a gating guidance is active (`gatedSinceMs` set), the machine does not advance `noProgressDeadlineMs`. When the guidance clears, `noProgressDeadlineMs += (nowMs - gatedSinceMs)`. The controller still calls `detector.tick(now)` every frame so the detector's own grace timers run (see "Detector bridge → Guidance pauses a hold").
- **Next move.** `Done` moves straight to the next routine item's `Intro` (hands-free); the story visuals do the celebrating.

### Calibration sub-machine (initial session calibration)

```mermaid
stateDiagram-v2
    [*] --> AwaitingStillness
    AwaitingStillness --> AwaitingStillness : guidance (body-not-in-view, etc.)
    AwaitingStillness --> Success : calibration-complete
    AwaitingStillness --> Failed : calibration-failed
    Failed --> AwaitingStillness : fail count < 3, retry after 3 s
    Failed --> OfferKeyboard : fail count = 3
```

`failCount` resets to 0 on `Success` and whenever the player returns to `ModeChoice`. It is part of `SessionState` and updated by `calibrationFailed`; its **threshold rule** (3 strikes → offer keyboard) is the pure function `shouldOfferKeyboard(failCount: number): boolean` in `src/session/calibrationPolicy.ts`, unit-tested on its own. `OfferKeyboard` is a choice screen with no timer: after three failures the player has to decide, and the fallback needs a click or Enter.

## Routine Data

`src/session/routine.ts` is a pure, frozen data table. Order is fixed; the game never reorders moves. Names follow `culture.md` (Gaja vadivu, Ashva vadivu, Pranamasana, Virabhadrasana II, Vrikshasana).

| # | Phase | Move Id | Kind | Target (normal) | Target (gentler) | Sides | Hold s (normal / gentler) | Weight |
|---|---|---|---|---|---|---|---|---|
| 1 | Kalari | `gaja-vadivu` | reps | 5 | 3 | — | — | 2 |
| 2 | Kalari | `ashva-vadivu` | reps | 4 (2 + 2) | 2 (1 + 1) | left, right | — | 2 |
| 3 | Kalari | `kalari-leg-swing` | reps | 4 (2 + 2) | 2 (1 + 1) | left, right | — | 2 |
| 4 | Kalari | `side-dodge` | reps | 4 (2 + 2) | 2 (1 + 1) | left, right | — | 2 |
| 5 | Yoga | `pranamasana` | hold | 1 | 1 | — | 10 / 5 | 2 |
| 6 | Yoga | `hasta-uttanasana` | hold | 1 | 1 | — | 10 / 5 | 2 |
| 7 | Yoga | `standing-forward-bend` | hold | 1 | 1 | — | 10 / 5 | 2 |
| 8 | Yoga | `virabhadrasana-ii` | hold | 2 | 2 | left, then right | 10 / 5 each | 4 |
| 9 | Yoga | `vrikshasana` | hold | 2 | 2 | left, then right | 10 / 5 each | 4 |
| — | Breath | (no move id) | timer | — | — | — | ~60 | 4 |

`TOTAL_WEIGHT` is **derived** as the sum of the Weight column: 8 (Kalari) + 6 (first three Yoga holds) + 8 (two sided holds) + 4 (Breath) = **26**. (An earlier draft said 28, which did not match its own table. The constant is computed from the table so they cannot disagree, and a unit test pins the sum at 26.) Weights do not change with the gentler option: choosing gentler makes the routine shorter but the sun still ends at full height.

**What "side" means.** Sides are the detector's anatomical sides. For the rep moves: Ashva vadivu is the bent (front) knee, Kalari leg swing is the swinging leg, Side dodge is the direction of the shift (toward the player's left shoulder is "left"). For the holds: Virabhadrasana II is the front (bent) knee, and Vrikshasana is the **standing** leg. The intro cards say which leg to use first in those terms.

### Targets with the gentler option (precise rules)

`targetsFor(move, gentler): MoveTargets` returns the numbers in the table above. The rules:

- **Gaja vadivu**: 5 reps, or 3 when gentler is on.
- **Ashva vadivu, Kalari leg swing, Side dodge**: 2 reps per side (4 total), or 1 per side (2 total) when gentler is on. The move is done when both sides reach the per-side target.
- **Holds**: `targetMs` is 10000, or 5000 when gentler is on. The detector accepts any whole `targetMs` of at least 1000 (`fixture.ts` `MIN_TARGET_MS = 1000`; `config.ts` `hold.targetMs.*` range 1000 to 600000; `HoldTracker.start` uses `opts.targetMs ?? config default`), so 5000 is valid. The game always passes `targetMs` explicitly and never depends on the detector default.
- **Sided holds** (Virabhadrasana II, Vrikshasana) are one hold per side, left then right, at the same `targetMs`.
- **Support_Aid** (`supportAid`) applies only to Virabhadrasana II and Vrikshasana. It is passed to `startHold`, and it changes the detector grace from `hold.graceMs` (800 ms) to `hold.supportedGraceMs` (1500 ms) and selects the supported pose tolerances. It is **not** turned on by choosing gentler: it is a separate toggle ("Chair or wall", D74) because it states a fact about the room. The gentler text for those two moves suggests it.
- **Sticky for the session** (resolves O6): once the player picks gentler, `gentler` stays true for the current move and every later move of the session. The chair/wall toggle also stays as set until the player toggles it again. Neither is persisted; a new session starts with both off.
- **Applies to the current move at once.** When gentler is chosen mid-move: rep counts already reached are kept; if they already meet the new target the move completes at once. For a hold in progress the game calls `startHold` again with the new `targetMs` (and `supportAid`), which restarts that side's hold at zero in the detector, so the game keeps the time already earned in `holdBaseMs` and passes `targetMs = max(1000, newTarget - holdBaseMs)`; the displayed held time is `holdBaseMs` plus the detector's time, and the side completes when that total reaches the new target (analysis D17, rule R2: earned hold time is never taken away). If the held time already reached is at least the new target, the game treats that side as complete instead of restarting. Toggling Support_Aid mid-hold works the same way (D18). A `hold-broken` still resets `holdBaseMs` to 0, as in the detector. The game completes a hold side on the detector's `hold-complete`, or on a `hold-progress` whose `holdMs` is at least the session's current target.

### Intro card text (per move)

Each card shows, in this order: the move name, one instruction line, the target line ("5 reps", "2 on each side", "Hold 10 seconds, left then right") with the countdown ("Starting in N s") on the same row, a gentler line, and the buttons ("I'm ready", "Gentler", and for the two balance holds "Chair or wall"). Text follows the product tone (warm, unhurried, never shaming) and `safety.md` (never push for depth, always a gentler option, the Vrikshasana rule, chair or wall for balance poses).

**Two rules for every card text and hint** (checked by a unit test, see Testing Strategy):

1. **Instruction lines match what the detector counts.** Each line was checked against `src/detector/moves/*.ts` and `src/detector/config.ts`.
2. **No sentence promises that a smaller movement counts.** The detector counts only movements past its thresholds (squat knee below 135 degrees; leg swing hip flexion above 30 degrees with a straight knee; side dodge torso shift above 0.5 shoulder widths; palms within 0.6 shoulder widths; arms overhead above 130 degrees; forward bend about 70 degrees of hip flexion). A player who follows "a small bend still counts" would see nothing happen. The gentler option is therefore only: fewer reps, shorter holds, a chair or wall for balance, and Skip at any time (the Skip button is on the same card, so the gentler lines no longer say "Skip anytime; the sun still rises."; the notice keeps "The sun still rises.", D74).

| # | Move | Instruction line (card text) | Gentler line (card text) |
|---|---|---|---|
| 1 | Gaja vadivu (elephant squat) | "Clasp your hands and reach straight forward at shoulder height. Bend both knees into a squat, then stand tall again. Keep your arms the same on every rep." | "Do fewer: 3 instead of 5." |
| 2 | Ashva vadivu (horse lunge) | "Step forward into a short lunge: bend the front knee and keep the back leg long and nearly straight, then step back. Left foot forward first, then right." | "Do fewer: 1 on each side instead of 2. Rest a hand on a chair back for balance if you like." |
| 3 | Gentle Kalari leg swing | "Keep the leg straight and swing it forward to about knee height, then lower it. Left, then right." | "Do fewer: 1 on each side instead of 2. Rest a hand on a wall or chair for balance if you like." |
| 4 | Side dodge | "Step to one side so your hips and shoulders both move, then come back to the same spot." | "Do fewer: 1 each way instead of 2." |
| 5 | Pranamasana (prayer pose) | "Bring your palms together at your chest with your elbows bent, and hold. Breathe easily." | "Hold for 5 seconds instead of 10." |
| 6 | Hasta Uttanasana (raised arms pose) | "Reach both arms straight up overhead with your elbows straight, and hold." | "Hold for 5 seconds instead of 10." |
| 7 | Standing forward bend | "Fold forward until your hands reach your knees or lower; bend your knees as much as you like." | "Hold for 5 seconds instead of 10." |
| 8 | Virabhadrasana II (warrior II) | "Step your feet wide and bend your front knee, keeping the back leg straight. Hold your arms straight out to the sides at shoulder height. Left knee forward first, then right." | "Hold for 5 seconds instead of 10. Use a chair or wall for balance if you like." |
| 9 | Vrikshasana (tree pose) | "Rest the sole of one foot on your standing calf or inner thigh, never on the knee. A wall or chair is fine for balance. Stand on your left leg first, then your right." | "Rest your heel against your standing ankle with your toes on the floor. Hold for 5 seconds instead of 10, with a chair or wall for balance." |

Lines 2, 3, 4, 7 and the first sentence of the Vrikshasana gentler line are used **verbatim** as supplied in the review; the "Left foot forward first" ordering for Ashva vadivu follows the detector's per-knee sides.

**Detector check behind each instruction line** (so no line promises something that is not counted):

| Move | What the detector counts | Where |
|---|---|---|
| Gaja vadivu | Both knee angles below 135, then both above 160 (a full stand). No arm test: the "clasped hands, same on every rep" line is for consistent framing and is not counted. A rising hip (a jump) voids the rep. | `gajaVadivu.ts`, `squat.bentDeg/straightDeg` |
| Ashva vadivu | One knee below 130 then above 160, while the other knee is not also below 130. | `ashvaVadivu.ts`, `lunge.*` |
| Kalari leg swing | Hip flexion above 30 then below 15, swinging knee at least 160 (straight), support knee at least 160. Higher counts the same. | `kalariLegSwing.ts`, `swing.*` |
| Side dodge | Torso shift above 0.5 shoulder widths in one direction, then back under 0.2. | `sideDodge.ts`, `dodge.*` |
| Pranamasana | Wrist-to-wrist distance at most 0.6 shoulder widths (0.8 while keeping), wrists in the chest band, elbow angles 30 to 110. | `pranamasana.ts` |
| Hasta Uttanasana | Both shoulder angles above 130, elbows above 150, wrists above shoulders. | `hastaUttanasana.ts` |
| Standing forward bend | Hip flexion above 70 on both sides and both wrists below the hips; knees may be bent. | `standingForwardBend.ts` |
| Virabhadrasana II | Front knee 100 to 135, back knee above 160, wrists within 0.25 shoulder widths of shoulder height, shoulder angles 70 to 120. Supported values are wider. | `virabhadrasanaII.ts` |
| Vrikshasana | Lifted ankle within 0.55 shoulder widths of the standing calf or thigh and above the knee band, or the kickstand (heel against the standing ankle, toe low, heel lifted). The side is the standing leg. | `vrikshasana.ts` |

## Data Models

### `SessionState` (`src/session/types.ts`)

```pascal
STRUCTURE SessionState
  phase: 'title' | 'notice' | 'modeChoice' | 'cameraSetup' | 'framing' | 'calibrating'
       | 'kalari' | 'yoga' | 'breath' | 'dawn'
  mode: 'camera' | 'keyboard' | undefined   // undefined before ModeChoice
  routineIndex: number              // index into the frozen routine table, for move phases
  activeMove: ActiveMoveState | undefined
  gentler: boolean                  // session flag, sticky (O6)
  supportAid: boolean               // session flag, only used by virabhadrasana-ii and vrikshasana
  completedOrSkippedWeight: number  // monotone, drives sunProgress
  failCount: number                 // initial-calibration failures, 0..3
  stoppedNotice: boolean            // true after `stop`; the title shows REST_WELL; cleared by `startSession`
  calibrationRetryAtMs: number | undefined
  breathDeadlineMs: number | undefined
  guardUntilMs: number | undefined  // Input_Guard: player inputs of the guarded kinds are ignored until this time
  ghostPresence: ReadonlyArray<number>   // Yakshi, Odiyan, Chathan; only ever decreases
  kalariRepCount: number            // running count of counted Kalari reps, picks the next ghost
  offerKeyboardReason: 'camera-denied' | 'model-load-failed' | 'calibration-failed' | 'camera-lost' | undefined   // 'camera-lost' is used only for a loss before the routine; a loss during a Move shows a hint (D8)
  streak: StreakRecordV1 | undefined
  cameraStoppedNotice: boolean      // set by `cameraLost` during a Move (D63); cleared when the next Move's intro starts, at Breath, at dawn, on Continue; false on a fresh session. Added after task 3.14.
  setupHints: ReadonlyArray<GuidanceKind>   // active guidance kinds during framing and calibrating, in arrival order (D64); emptied when the phase is neither. Added after task 3.14.
END STRUCTURE

STRUCTURE ActiveMoveState
  moveId: MoveId
  subState: 'intro' | 'getReady' | 'recalibrating' | 'playing' | 'hinted' | 'offer' | 'done'
  side: Side | undefined            // the side currently ASKED FOR (prompted), sided moves only
  leftCount: number                 // raw counts as reported, for display
  rightCount: number
  heldMsBySide: Partial<Record<Side | 'none', number>>   // total held = holdBaseMs + the detector's held time
  holdBaseMs: number                // time earned before a hold restart (gentler or chair/wall mid-hold), kept per R2
  creditedSides: number             // sided holds: how many sides already credited to the sun
  ghostFillHighWater: number        // highest hold fill seen for the current side, so a refill does not lower ghosts twice
  recalAttempt: number              // 0..3, per-move recalibration retries (O1)
  usedPreviousProfile: boolean      // true after the 3rd failed recalibration; drives the soft hint (R11.4). Added in task 3.8 because the hint needs state to be shown by the view model.
  introDeadlineMs: number | undefined
  getReadyDeadlineMs: number | undefined
  noProgressDeadlineMs: number | undefined
  autoSkipDeadlineMs: number | undefined     // set only in 'offer'
  gatedSinceMs: number | undefined           // set while a gating guidance is active
  activeGating: ReadonlyArray<GuidanceKind>
  activeHints: ReadonlyArray<GuidanceKind>   // every active guidance, gating or not, in arrival order; the view model picks by the D28 priority order. Added in task 3.9.
  creditedWeight: number            // Weight of this Move already added to the sun; skip and completion credit the remainder. Added in task 3.9.
  outcome: 'completed' | 'skipped' | undefined   // set on 'done'
END STRUCTURE
```

**Task 3.9 notes.** A rep Move without sides keeps its raw count in `leftCount`. The hints "Now the other side." (a sided rep Move whose left side is capped, prompted side right) and "Now the right side." (a sided hold with `creditedSides` 1) were derived from the state, not stored. **Removed in the 9.7 review (D69):** the side prompt line ("Left side now" or "Right side now", derived from the Prompted_Side) is the only side text, so the two hints and their constants are deleted. A broken hold is an explicit input, `holdBroken` (see the Detector Bridge table), not an inference from the numbers: a `holdProgress` whose total is lower than the one shown is simply the new total. This also covers a break right after a mid-hold restart (`holdBaseMs` > 0, detector time back at 0), where the total does not drop and an inference would miss it. On `holdBroken` the machine resets the shown fill and `holdBaseMs` to 0 for the current side (the prompted side; an event for another side is ignored). It keeps `creditedWeight`, `completedOrSkippedWeight`, `creditedSides`, `ghostFillHighWater` and the ghosts unchanged, so the sun and the ghosts never go back, and a refill does not lower the ghosts twice. It shows no text (never shame). A break is not progress, so it does NOT restart the 45 s no-progress timer, in any sub-state (the rule for progress events is that only forward progress restarts it). A second `holdBroken` with the fill already at zero changes nothing, and `holdBroken` on a rep Move, outside playing, hinted or offer, or on a finished side is ignored. In keyboard mode a released Space beyond the keyboard grace (800 ms, or 1500 ms with Support_Aid) is the keyboard equivalent; the keyboard source (task 5.1) will emit `holdBroken` for it. Rep and hold events are accepted only while the Move is playing, hinted or in the offer. A completed Move moves straight to the next intro, like Skip. The sun is credited per rep (`Weight * counted / total`), per hold side (`Weight * sides / holds`), and the rest on completion or skip; at the end of a Move the sum is rounded to the nearest whole number, since all Weights are whole numbers.

**Validation rules**: `routineIndex` is always within `[0, routine.length)`; `completedOrSkippedWeight` only increases (enforced by `SessionMachine.dispatch`, never set directly); `leftCount`/`rightCount` store the raw detector/keyboard count for display, and the move's progress uses `min(count, perSideTarget)` per side (see "Per-side rep target mapping").

### `SessionInput` (`src/session/types.ts`)

```pascal
TYPE SessionInput =
  | { kind: 'tick' }                                   // advances deadlines; carries no data, time is dispatch's nowMs
  | { kind: 'acknowledgeNotice' } | { kind: 'startSession' }
  | { kind: 'chooseMode'; mode: 'camera' | 'keyboard' }
  | { kind: 'cameraReady' } | { kind: 'cameraFailed'; reason: 'camera-denied' | 'model-load-failed' | 'camera-lost' }
  | { kind: 'bodyInView' }
  | { kind: 'calibrationOk' } | { kind: 'calibrationFailed' }
  | { kind: 'moveReady' }                              // Intro -> GetReady/Playing, button or Enter
  | { kind: 'recalibrationOk' } | { kind: 'recalibrationFailed' }
  | { kind: 'repProgress'; side?: Side; sideCount?: number; totalCount: number }
  | { kind: 'holdProgress'; side?: Side; holdMs: number; targetMs: number }
  | { kind: 'holdDone'; side?: Side }
  | { kind: 'holdBroken'; side?: Side }                // detector hold-broken, or keyboard Space released beyond grace; resets fill, no text, no timer restart
  | { kind: 'hintShown'; guidance: GuidanceKind } | { kind: 'hintCleared'; guidance: GuidanceKind }
  | { kind: 'skip' }                                   // button, S key; auto-skip is produced by tick
  | { kind: 'setGentler' } | { kind: 'setSupportAid'; on: boolean }
  | { kind: 'continueToTitle' }
  | { kind: 'stop' }                                   // button or Esc; any Stop_Screen; not guarded; ignored on title and dawn
  | { kind: 'shiftTime'; byMs: number }                // page was hidden: move every pending deadline later (D27)
  | { kind: 'cameraLost' }                             // mid-session camera loss: keyboard input, progress kept (D8)
```

(The earlier draft declared `hintShown` with two `kind` fields; the guidance kind is now `guidance`. There is no `breathTimerElapsed`: the breath ends on `tick` at `breathDeadlineMs`.)

### `RenderState` (`src/session/renderState.ts`)

Declared under "Render-State, View Model and Overlay Screens" below. It lives in `src/session` so that `src/game` and `src/ui` both import it from there.

## Progress Function (Sun Height)

Pure function in `src/session/progress.ts`:

```pascal
FUNCTION sunProgress(state: SessionProgressState): number  // 0..1
INPUT: state.completedOrSkippedWeight — sum of Weight credited so far, plus the
       Breath weight once the breath ends
       TOTAL_WEIGHT = 26 (constant, derived from the routine table)
OUTPUT: completedOrSkippedWeight / TOTAL_WEIGHT, clamped to [0, 1]

PRECONDITION: completedOrSkippedWeight only increases across the session
POSTCONDITION: result is monotone non-decreasing over the session and
               equals 1 exactly when every item (including Breath) is done
```

Each Kalari/Yoga move contributes its table `Weight` once on `Done` (not per rep). A sided hold contributes half its weight when the first side completes and the rest when the second side completes or the move is skipped, so the sun visibly rises mid-move. A skipped move credits its **remaining uncredited weight**, so completing and skipping give the same sun. `completedOrSkippedWeight` is stored in `SessionState` and only ever added to, which guarantees Property 2. Gentler targets and auto-skips do not change the weights.

## Story / Ghost Model (state shape only — visuals are placeholders)

```pascal
STRUCTURE GhostState
  id: 'yakshi' | 'odiyan' | 'chathan'
  presence: number  // 1 (full night) .. 0 (fled), driven by phase progress
END STRUCTURE

STRUCTURE StoryState
  sunHeight: number        // = sunProgress(...), 0..1
  ghosts: ReadonlyArray<GhostState>
  phase: 'kalari' | 'yoga' | 'breath' | 'dawn'
END STRUCTURE
```

Kalari: each counted rep nudges the relevant ghost's `presence` down by a fixed step (driven back, never shamed by name). Yoga: `presence` fades smoothly as each hold's progress/complete advances. The mapping of which ghost reacts to which move, and the visual treatment, is deferred to the art/audio spec; `StoryState` is the only contract `src/game` needs today. Placeholder shapes (coloured rectangles/circles with a label) stand in for ghost art, sun disc and lamp. Ghost humour is fine; humour about the yoga or the martial art itself is not (`culture.md`).

### Scene drawing math (task 5.5)

The scene only draws. The numbers it draws with come from pure functions in `src/game/assets/storyMath.ts`, tested without Phaser or a DOM:

- Canvas: fixed 1920 by 1080 logical size, Phaser `Scale.ENVELOP`, `CENTER_BOTH`, `banner: false`, in a parent element that fills the window with `overflow: hidden` (D51, D52, D68). ENVELOP scales the canvas by `max(W/1920, H/1080)` and centres it, so the window is always covered and the parts of the canvas outside the window are cropped. This replaces FIT, which left dark bars at the left and right (found in the 9.7 automated browser run).
- Envelope transform (new, pure, in `storyMath.ts`): `envelopeTransform(viewportW, viewportH)` returns `{ scale, offsetX, offsetY }` with `scale = max(W/1920, H/1080)`, `offsetX = (W - 1920*scale)/2` and `offsetY = (H - 1080*scale)/2`. `logicalToViewport(box, transform)` maps a logical rectangle to viewport pixels. Both are used by the layout tests; the scene itself needs no resize code because Phaser applies the same scale.
- Scene layout constants (moved from `pulariScene.ts` into `storyMath.ts` so tests can read them): `SUN_X` 960; the ghost centres are Yakshi (420, 300), Odiyan (960, 260) and Chathan (1500, 300). The ghosts moved up (they were at y 500, 380 and 500) so the bottom band of the window is free for the compact HUD (D66, D73).
- **No text labels on the sun and the ghosts** (D73). The scene draws no 'Sun', 'Yakshi', 'Odiyan' or 'Chathan' text next to the placeholders, because real art replaces them. The `label` of those four manifest entries and the scene code that draws it, `SUN_LABEL_OFFSET_Y`, `SUN_LABEL_HEIGHT` and `GHOST_LABEL_OFFSET_Y`, go away. The 'Lamp' and 'Tharavad' labels are not part of this decision and stay as they are.
- Sun_Path box (logical): the sun disc has radius 110 and no label, centred on x 960. Over sun heights 0 to 1 the centre y runs 525 to 230 (it was 820 to 230: the house art of the haunted-ui-and-audio spec covers the lower half of the screen and the sun rises from behind its roof, so the sun never needs the lower part of the middle column, D73), so `SUN_PATH_BOX = { x0: 850, y0: 120, x1: 1070, y1: 635 }`.
- Ghost_Boxes (logical), each the placeholder shape only, derived from the ghost centres and the sizes in `placeholders.ts` (no label):

  | Ghost | Centre | Shape extent | Box (x0, y0, x1, y1) |
  |---|---|---|---|
  | Yakshi (wisp) | (420, 300) | ellipse ±75 by ±120, tail to y + 190 | (345, 180, 495, 490) |
  | Odiyan (ring) | (960, 260) | ring radius 100 plus 13 stroke | (847, 147, 1073, 373) |
  | Chathan (column) | (1500, 300) | rectangle ±55 by ±130 | (1445, 170, 1555, 430) |

  Odiyan stands in the sun's column on purpose: the ghost fades as the sun rises. The tests treat the two as separate things to keep visible, not as boxes that must not touch each other.
- Supported window: at least 1366 by 768, aspect ratio from 4:3 to 2:1. ENVELOP crops the canvas symmetrically: at 4:3 the visible logical x range is 240 to 1680, and at 2:1 the visible y range is 60 to 1020. The Sun_Path box (x 850 to 1070, y 120 to 635) and the Ghost_Boxes (x 345 to 1555, y 147 to 490) lie inside both ranges, so nothing the player needs is cropped. At 21:9 about 8 px of the top of the sun at its highest are cropped, which is outside the supported range and accepted (known limitation).
- **Changed by spec 3 (haunted-ui-and-audio), which owns these changes:** the envelope transform above becomes the bottom-anchored `coverTransform` (see D68); the supported window is the aspect range 1.53 to 2.25 (not 4:3 to 2:1); the sun's lowest centre is 680 (hidden behind the house) and `SUN_PATH_BOX` ends at y 562; the ghost centres are x 330, 640 and 1450 and the Ghost_Boxes are rebuilt from scaled art (Yakshi 440, Odiyan 430 and Chathan 370 logical pixels high) with their largest motion, all within y 125 to 645. The numbers in the bullets above are the game-session values that spec 3 replaces when its first slice is built.
- Sun: `sunY(sunHeight)` goes linearly from 525 (low, at sun height 0) to 230 (high at 1); the input is clamped to 0..1.
- Ghost: `ghostAlpha(presence)` is `presence` clamped to 0..1 times 0.8, so a ghost at presence 0 is not drawn.
- Lamp (R17.6): one breath cycle is 10 s, 4 s growing (in) and 6 s shrinking (out). `lampScale(elapsedMs)` runs from 0.6 to 1.0 on the in-breath and back to 0.6 on the out-breath, smoothstep eased, repeating every 10 s. Elapsed time is `breath.progressFraction` times `BREATH_MS`, so the lamp follows the session clock and the scene keeps no timer.
- Placeholders are abstract shapes with a text label, no figurative art. The three ghosts are three different soft-edged shapes in muted colours (no faces, no costume or weapon details). Real art replaces a manifest id later without touching the scene's logic.

## Detector Bridge

`src/game/sessionController.ts` owns one `MoveDetector` instance (camera mode) and bridges:

### Mapping: `DetectorEvent` → session input

| DetectorEvent | Session input | Notes |
|---|---|---|
| `rep-completed {moveId, count, side, sideCount}` | `repProgress {side?, sideCount?, totalCount}` | See per-side mapping below. Ignored when `moveId` is not the active move. |
| `hold-progress {moveId, holdMs, targetMs, side}` | `holdProgress {side?, holdMs, targetMs}` | Drives the on-screen fill bar. Counts as progress for the no-progress timer. |
| `hold-complete {moveId, side}` | `holdDone {side?}` | For sided holds, completes that side only; the game then asks for the other side. |
| `hold-broken {moveId, side?}` | `holdBroken {side?}` | The detector returns to Seeking and zeroes its hold time. The machine resets the shown fill and `holdBaseMs` for the current side, keeps credited weight and the sun unchanged (the sun never decreases), shows no text, and does not restart the 45 s no-progress timer (a break is not progress). Filtered by `moveId` and side like the other hold events. |
| `guidance {kind}` | `hintShown {guidance}` | Friendly text (table below). Gating kinds (`body-not-in-view`, `too-close`, `low-visibility`) also pause the game's timers. |
| `guidance-cleared {kind}` | `hintCleared {guidance}` | Resumes timers if no other gating guidance is active. |
| `calibration-complete {profile}` | `calibrationOk` / `recalibrationOk` | Initial: `Calibrating → RoutineKalari`. Per-move: `Recalibrating → Playing`. |
| `calibration-failed` | `calibrationFailed` / `recalibrationFailed` | Initial: increments `failCount`. Per-move: silent retry (O1). |

The controller filters rep and hold events by `moveId` (and by side for holds) against the active move, because the detector keeps its last active move until the game replaces it.

Guidance → hint text (shown in the hint banner, never blocking the Skip button):

| GuidanceKind | Hint text |
|---|---|
| `body-not-in-view` | "Step back so your whole body is in view." |
| `too-close` | "A little further from the camera helps." |
| `low-visibility` | "More light would help the camera see you." |
| `keep-feet-grounded` | "Please keep both feet on the floor. No jumping." |
| `foot-near-knee` | "Rest your foot on your calf or inner thigh, not your knee." |

(`keep-feet-grounded` changed from "small, grounded moves work best", which could be read as "smaller moves count". Other fixed hint texts: recalibration fallback, "Using your last position. Stand where you started for best results."; skip offer, the headline "No rush." and the countdown label "Moving on in {n} s" (two parts, D23), with the buttons "Gentler" (omitted when gentler is already on, D19) and "Skip" (was "Skip now"; D74).)

### Detector call order (what `startCalibration` and the setters reset)

Verified in `src/detector/detector.ts`:

- `startCalibration()` sets `calibrationPending` and cancels the calibrator. It does not touch the active move.
- While calibrating, `processFrame` returns after the calibration events: **no rep or hold events are emitted during calibration**.
- On `calibration-complete`, `adoptProfile` stores the profile, rebuilds the calibrated config and a new `HoldTracker`, and calls `resetMoveState()`, which **rebuilds the rep counter from zero and restarts any hold** that was set. A failed calibration adopts nothing and keeps the previous profile.
- `setActiveMove(id)` clears the hold options, stops the hold tracker and resets the rep state. `startHold(opts)` clears the active rep move and starts the tracker. `setCalibrationProfile` is not used by the game.

Therefore the controller calls **`setActiveMove` / `startHold` only after the move's recalibration completes, or after the fallback to the previous profile**, never before. Calling them earlier would be undone by `adoptProfile`, and a stale hold from the previous move would be restarted by it. Keyboard mode has no detector and no recalibration. Order for one camera-mode move:

```pascal
PROCEDURE enterPlaying(move)             // called on recalibrationOk, or after the 3rd failed attempt
  IF move.kind = reps THEN
    detector.setActiveMove(move.id)
  ELSE
    detector.startHold({moveId: move.id, side: firstSide(move), targetMs: targets.holdMs, supportAid: flag})
  END IF
```

### Per-move detector calls

- Entering a rep move: `detector.setActiveMove(moveId)` (after recalibration, as above).
- Entering a hold move (unsided): `detector.startHold({moveId, targetMs})` with `targetMs` 10000, or 5000 when gentler is on.
- Entering a sided hold, left first: `detector.startHold({moveId, side: 'left', targetMs, supportAid})`; after `hold-complete` for left, `detector.startHold({moveId, side: 'right', targetMs, supportAid})`.
- Gentler or chair/wall changed mid-move: see "Applies to the current move at once".
- Every render frame while a move or calibration is active: `detector.tick(now)` with the controller's single `Clock`, in addition to `detector.processFrame(frame)` whenever the pose source emits a frame. `tick` carries time forward between frames and during gaps; a timestamp not after the last accepted one is ignored by the detector.

### Guidance pauses a hold (what really happens)

Verified in `src/detector/holdTracker.ts`:

- While a gating guidance is active, every frame is invalid for the hold: **no hold time is credited**. The hold's own time does not advance.
- If the gating lasts longer than the grace (800 ms, or 1500 ms with `supportAid`), the detector emits `hold-broken`, zeroes its hold time and returns to Seeking. When the guidance clears and the pose is valid again, the hold starts again from zero.
- A gating shorter than the grace costs nothing: hold time resumes where it was.
- The game pauses **its own** timers (no-progress deadline, and the offer is withdrawn) for as long as the guidance is active, shows the hint, and never shows blame. A broken hold only resets the fill bar. A `hold-broken` is not progress and not a failure.

### Per-side rep target mapping

For `ashva-vadivu`, `kalari-leg-swing`, `side-dodge` (per-side target 2, or 1 with gentler):

- The game tracks `leftCount`/`rightCount`, each capped at the per-side target for progress.
- **The prompted side.** The game always *prompts* the left side first, then the right. The prompted side is `ActiveMoveState.side`. It starts as `left` and becomes `right` once the left side reaches its cap.
- **The accepted side.** A rep on **either open side is accepted**; the game does not block or ignore detector events. Prompting left first does not stop a right-side rep from counting if the right side is open.
- A **rep over the cap** on one side is not discarded: the displayed count shows the raw number so the effort is never hidden, but it does not advance progress past the cap. After a side is capped the side prompt line changes to the other side ("Right side now"), never phrased as a correction. There is no separate hint for this (D69).
- The move is done when `min(left, cap) + min(right, cap) = 2 × cap`.

### Per-move recalibration (Open Issue O1, resolved)

`Recalibrating` calls `detector.startCalibration()` (the player is asked to stand still, as in session-level calibration). The result:

- **On success** (`calibration-complete`): the detector has adopted the new profile; the game then calls `setActiveMove`/`startHold` and goes to `Playing`.
- **On failure** (`calibration-failed`): retry automatically, up to 3 attempts in total, with the same get-ready countdown and no message, **without** incrementing the session-level `failCount` used for the keyboard offer. If all 3 attempts fail, the move starts with the **previous** profile (the detector keeps the last adopted profile), the game calls `setActiveMove`/`startHold`, and the hint says "Using your last position. Stand where you started for best results." The 3-strikes keyboard rule is reserved for the initial calibration.

## Input Abstraction and Keyboard Mode

```pascal
INTERFACE InputSource
  onRep(side?: Side): Unsubscribe        // one discrete rep, optionally sided
  onHoldStart(side?: Side): Unsubscribe   // hold key/pose down
  onHoldEnd(side?: Side): Unsubscribe     // hold key/pose released/broken
  onSkip(): Unsubscribe
END INTERFACE
```

`SessionController` consumes `InputSource` events as session inputs identically whether they come from the detector bridge or the keyboard. Two implementations:

- **DetectorInputSource** (camera mode): wraps the detector-event mapping table above.
- **KeyboardInputSource** (keyboard mode): listens for `keydown`/`keyup` from `src/game` (never from `src/session`).
  - **Space** keydown: one rep (once per keydown) for whichever side the game is currently prompting; there is no wrong input to reject.
  - **Space** held during a hold move: accrues hold time 1 ms per 1 ms of wall time until the current `targetMs` is reached.
  - **Space** released: the same grace as the detector (`hold.graceMs` 800 ms, or 1500 ms with `supportAid`), kept as named constants in `src/session/constants.ts` so `src/session` does not depend on `src/detector/config.ts` at run time. Re-pressing within the grace resumes where it left off.
  - **S**: skip. **Enter**: acknowledge notice, "I'm ready", continue at dawn. **G**: gentler. **C**: toggle chair/wall. **Esc**: stop (the same input as the Stop button; ignored on the title and dawn screens; key repeat ignored). These shortcuts work in both modes (a camera player sitting at the keyboard can use them).

| Key | Session input | Where it works |
|---|---|---|
| Space | rep or hold | Move, playing steps |
| S | `skip` | every Move step, Breath |
| Enter | `startSession`, `acknowledgeNotice`, `moveReady`, `continueToTitle` | title, notice, intro, dawn |
| G | `setGentler` | every Move step |
| C | `setSupportAid` toggle | the two balance Moves |
| Esc | `stop` | every Stop_Screen (not title, not dawn) |
- Keyboard mode shows the identical screens, routine, cards, timers and story as camera mode; it only lacks `CameraSetup`/`Framing`/`Calibrating` and the get-ready/recalibration steps (`ModeChoice → RoutineKalari`, and `Intro → Playing`).

## Pose Source Abstraction and Lifecycle

```pascal
INTERFACE PoseSource
  start(): Promise<void>
  stop(): void
  onFrame(cb: (f: PoseFrame) => void): Unsubscribe
  onError(cb: (e: PoseSourceError) => void): Unsubscribe
END INTERFACE
```

- **CameraPoseSource**: thin wrapper around the existing `createPoseAdapter()` (`src/pose/poseAdapter.ts`), unchanged. `PoseSourceError` reuses `PoseAdapterError` (`camera-denied`, `model-load-failed`).
- **FixtureReplayPoseSource** (dev-only, `src/dev/fixtureReplayPoseSource.ts`): implements the same interface by reading a `Fixture` (via `parseFixture` from `src/detector`) and replaying its `frames` on a fixed schedule (default: real time using each frame's own `t` deltas; a `speed` multiplier divides the delay, default `1`). Frame timestamps are re-based onto the controller's clock so they stay strictly increasing across loops. The dev tool keys a small manifest `{[moveId]: fixtureFile}` (file input, or `?fixture=<name>` query parameter, both read only inside the `import.meta.env.DEV` branch) and swaps the replayed fixture when the active move changes, looping the file's frames if the move runs longer than the fixture.
- **Lifecycle** (driven by `SessionController`):
  - `CameraSetup` calls `source.start()`. On `camera-denied` or `model-load-failed`, the controller shows the camera message and goes to `ModeChoice` with keyboard highlighted.
  - Leaving any camera-mode state (backing out to `ModeChoice`) calls `source.stop()`. So does the start of Breath (D34, Requirement 17.3): Breath uses no pose data, so the camera and the pose source stop there, stay off for Dawn, and start again in a later session only when Camera is chosen.
  - **Stop (D58).** On `stop` the controller dispatches `stop` to the machine, calls `source.stop()` (which stops the adapter and releases the streams), unsubscribes the frame and error callbacks, and discards its detector state for the session. A late `cameraReady`, frame or error from a start that was still pending is ignored. The controller does not call the Streak_Logic and does not write to the streak store.
  - `onFrame` frames go to `detector.processFrame(frame)`; frames never reach `src/session`.
  - `onError` after a successful start (permission revoked mid-session) is treated like initial denial: offer keyboard mode without losing progress. `SessionState` is kept; only the input pairing switches to keyboard, and the current move continues at `Playing`.

## Streak Storage

```pascal
STRUCTURE StreakRecordV1
  version: 1
  lastCompletedDate: string   // "yyyy-mm-dd", local calendar date
  currentStreak: number       // integer >= 1 once any session is finished
END STRUCTURE
```

- **Storage key**: `pulari.streak.v1`, `localStorage` only (no cookies, no IndexedDB).
- **When it is recorded**: once, when the session reaches `Dawn`. A session in which moves were skipped (by button, key or auto-skip) still reaches dawn and still counts; the streak never depends on how many reps were counted.
- **Clock injection**: `src/session/streak.ts` exports `recordSessionFinished(store: StreakStore, clock: Clock, record: StreakRecordV1 | undefined): StreakRecordV1`, where `Clock = { now(): Date }` and `StreakStore = { read(): string | null, write(value: string): void }`. `src/game` supplies the real `localStorage`-backed store and the system clock; tests supply fakes.
- **Local date**: `localDateString(d: Date): string` formats using the **local** `getFullYear`/`getMonth`/`getDate` (never UTC), zero-padded, so a session finished at 11:59 PM and one at 12:01 AM are different days in the player's own timezone.
- **Update rule**:
  ```pascal
  FUNCTION recordSessionFinished(store, clock, previous): StreakRecordV1
    today ← localDateString(clock.now())
    IF previous = undefined OR previous is invalid THEN
      RETURN {version: 1, lastCompletedDate: today, currentStreak: 1}
    IF previous.lastCompletedDate = today THEN
      RETURN previous  // same day: two sessions count once (unchanged)
    yesterday ← localDateString(subtractOneDay(parseLocalDate(today)))
    IF previous.lastCompletedDate = yesterday THEN
      RETURN {version: 1, lastCompletedDate: today, currentStreak: previous.currentStreak + 1}
    // any gap of 2+ days, or a future-dated/corrupt record: restart
    RETURN {version: 1, lastCompletedDate: today, currentStreak: 1}
  ```
- **Validation of corrupt or hostile content**: `parseStreakRecord(raw: string | null): StreakRecordV1 | undefined` returns `undefined` (treated as "no record") unless the parsed JSON has `version === 1`, `lastCompletedDate` matches `^\d{4}-\d{2}-\d{2}$` and is a real calendar date, and `currentStreak` is a finite integer `>= 1`. A negative, huge (`> 100000`), non-integer or future-dated record is also discarded (restart at 1), so a hand-edited `localStorage` value cannot corrupt the UI or crash the game.
- **DST / midnight edge cases**: comparisons use the `yyyy-mm-dd` string and calendar-day arithmetic on a local `Date` built from `(year, month, day)`, never `± 86 400 000 ms`, so a DST night still yields exactly "yesterday" or "today".
- **Storage unavailable** (private browsing, quota, disabled): write failures are caught by the `localStorage`-backed adapter in `src/game` and swallowed. The session completes and the dawn screen shows this run's streak from memory; it will not persist. No error is shown to the player.

## Dev-Only Fixture Capture

`src/dev/captureBridge.ts`, loaded only via the dynamic-import guard in `sessionController.ts`. The label rule is a pure function, `buildCaptureLabel(move, outcome, raw)`, in `src/dev/captureLabel.ts`, so it is unit-tested without a browser.

- **Why captures exist.** These captures exist to find detector failures. A player who did 5 squats but saw only 3 counted and pressed Skip is exactly the take wanted as a failing fixture. So the label says what the **game asked for**, never what the detector reached.
- **Capture buffer**: for the active move, buffers every `PoseFrame` from the start of that move's `Recalibrating` step (its frames become the fixture's neutral segment, as in the recorder) through the end of `Playing`/`Hinted`/`Offer`.
- **When a take is saved**: only when the move reached `Playing` and at least one frame arrived after the neutral segment. A move skipped during intro, get-ready or recalibration saves nothing.
- **neutralSegmentEnd**: the index of the frame that produced `calibration-complete` for that move's recalibration (same rule as `recorderState.ts`: the frame that produced the profile is the last neutral frame). If the move fell back to the previous profile, the neutral segment is empty and the take is not saved (a fixture needs the calibration frames to replay).
- **Fixture fields**:
  - `moveId`, `playMode: 'standing'` (seated is out of scope).
  - `replay`: `{ side, supportAid, targetMs }`, each included only when used. `side` for sided holds; `supportAid: true` when the chair/wall toggle was on; `targetMs` is the target **actually asked for** (10000, or 5000 with gentler), always at least the fixture floor of 1000.
  - `expected` (the label): the target the game asked for.
    - Rep moves: `{kind:'reps', count: totalTarget, perSide?: {left: perSideTarget, right: perSideTarget}}` where the targets are the ones in force for that move (5 or 3; 2+2 or 1+1). `perSide` is present for the three sided rep moves.
    - Hold moves: `{kind:'hold', result:'complete', completeCount:1, brokenCount:0}`.
    - This holds for **completed and skipped moves alike**. A skipped move is **never** labelled with the reps reached so far. If the player really did not do the move, the developer deletes the file.
  - `notes`: completed: `"game capture: detector reported N"`; skipped (button, key or auto): `"skipped; detector reported N"`. `N` is the detector's raw count at save time for rep moves, or `"hold complete"`, `"hold broken"` or the held milliseconds for holds. Never a name or identity, per the fixture format and `fixtures/poses/README.md`.
- **Surplus reps**: a completed rep move whose raw side count exceeded the cap is still labelled with the capped targets (as designed); the raw counts go into `notes`. The developer decides whether to keep it.
- **Sided holds**: one fixture per hold side (`replay.side` set). The right-side fixture reuses the move's neutral segment followed by the right-side frames only.
- **Validation before download**: the in-memory `Fixture` goes through the existing `serializeFixture`; `parseFixture(serializeFixture(fixture))` must return `.ok`. On failure the capture is discarded with a console warning (dev only).
- **File name**: `<move>-standing-<side-or-'none'>-game-<timestamp>.json`, for example `vrikshasana-standing-left-game-20260214T073012.json`. One file per rep move, one per hold side, downloaded through a Blob and `<a download>`; no network request.
- **Privacy**: buffers hold only the `PoseFrame` landmark numbers the pose adapter already produces; nothing is uploaded.

## Dev-Only Fixture Replay Source

Specified under **Pose Source Abstraction** (`FixtureReplayPoseSource`). Playback speed defaults to `1`; the dev UI offers a `speed` select (`0.5`, `1`, `2`, `4`) for testing a full session without a person in front of the camera. Because the controller's timers are wall-clock, replaying at speed 4 does not change the 8 s intro or 45 s offer timing.

## Render-State, View Model and Overlay Screens

```pascal
// src/session/renderState.ts (pure type)
STRUCTURE RenderState
  screen: 'title' | 'notice' | 'modeChoice' | 'cameraSetup' | 'framing' | 'calibrating'
        | 'move' | 'breath' | 'dawn'
  mode: 'camera' | 'keyboard' | undefined
  story: StoryState
  gentler: boolean
  supportAid: boolean
  move: MoveRender | undefined
  hint: { kind: HintKind, text: string } | undefined
  offerKeyboard: { reason: 'camera-denied' | 'model-load-failed' | 'calibration-failed' | 'camera-lost' } | undefined
  breath: { remainingS: number, progressFraction: number } | undefined
  streak: { days: number } | undefined
  stopVisible: boolean                       // true on every Stop_Screen (notice .. breath), false on title and dawn
  stoppedNotice: boolean                     // title only: show REST_WELL
END STRUCTURE

STRUCTURE MoveRender
  moveId: MoveId
  displayName: string                 // "Gaja vadivu (elephant squat)"
  position: { index: number, of: 9 }
  subState: 'intro' | 'getReady' | 'recalibrating' | 'playing' | 'hinted' | 'offer'
  side: Side | undefined              // the side being asked for
  progressFraction: number            // 0..1
  reps: { done: number, target: number, perSide?: { left: number, right: number, cap: number } } | undefined
  hold: { heldMs: number, targetMs: number } | undefined
  introCountdownS: number | undefined       // whole seconds, ceil
  getReadyCountdownS: number | undefined
  movingOnCountdownS: number | undefined    // whole seconds, only in 'offer'
  showSupportToggle: boolean          // true only for virabhadrasana-ii and vrikshasana
END STRUCTURE

// src/session/viewModel.ts (pure, no DOM)
STRUCTURE OverlayViewModel
  screen: RenderState.screen
  headline: string
  lines: string[]                       // body text lines, in order
  buttons: ButtonVm[]                   // { id: UiAction, label, pressed?, emphasised? }
  countdown: { label: string, seconds: number } | undefined
  hint: string | undefined
  hud: { countText: string, fillFraction: number, srText: string } | undefined
  skipVisible: boolean                  // true on every move and in breath
  stopVisible: boolean                  // true on every Stop_Screen; the overlay draws one "Stop" button (action 'stop') in the Skip corner
END STRUCTURE
```

- `SessionController` recomputes one `RenderState` per tick or event and pushes it to **both** `PulariScene.applyRenderState` and `overlayController.render`, so the two layers read only this one object. This is the seam a later art pass swaps behind: Phaser draws whatever `story`/`move` says using an **asset manifest keyed by id** (`src/game/assets/manifest.ts`), and today every entry maps to a **placeholder-drawing module** (`src/game/assets/placeholders.ts`) that draws a labelled `Phaser.GameObjects.Graphics` shape. Swapping in real art replaces the renderer for a manifest key; `SessionController`, `RenderState` and the scene's per-id draw calls do not change.
- **`toViewModel` is the single place** that decides which screen is visible, which text each shows, which buttons exist, which countdown label is shown and whether Skip is visible. The DOM layer copies it. Countdown seconds are whole numbers, so the DOM only updates when the number changes.
- Overlay screens (all strings are in `src/session/texts.ts`; exact strings are in Requirements):
  1. **Notice**: safety and privacy text, then "I understand".
  2. **ModeChoice**: Camera / Keyboard buttons, plus the keyboard-offer variant after camera denial or 3 failed calibrations.
  3. **IntroCard**: in this order, the full name, the instruction, the target line with "Starting in N s" on the same row, the gentler line, and the buttons "I'm ready", "Gentler" and, for the two balance holds, a "Chair or wall" toggle. While a hint shows, it replaces the gentler line; the Gentler button stays (D77). Drawn in the Intro_Card_Region (full width, anchored to the bottom, see "Overlay layout"); it may cover the sun and the ghosts, because it lasts 8 seconds and no progress happens then.
  4. **HintBanner**: shows `hint.text` when present, in the Left_Panel in place of the name and the side line, always alongside the Skip button (D73). Detector guidance, the camera-stopped hint and the "last position" hint are the only hints; there are no side hints (D69). Drawn inside the HUD_Zones.
  5. **MoveHud**: in the Right_Panel the count ("3/5" for reps, "7/10 s" for holds; the screen-reader text keeps "2 of 5 reps counted" and "Held 4 of 10 seconds") and the bar; in the Left_Panel the short name, the one side line, and the buttons (Skip, Gentler, Chair or wall where it applies, Stop). The side line (the only side text, D69, D74) is `<Side> side now (left L, right R)` for a sided rep Move (L and R are the raw counts, so an over-cap rep stays visible), `<Side> side now` for a sided hold, and absent for a Move without sides. While a hint shows (hinted step) it replaces the name and the side line in the Left_Panel. In the skip offer the Left_Panel holds "No rush.", "Moving on in N s" and the buttons "Gentler" and "Skip" only, with no name and no side line; while one of the three allowed hints shows (keep-feet-grounded, foot-near-knee, camera-stopped) the hint replaces "No rush." and the Gentler button is hidden (D77). Drawn inside the Compact_Band in every Compact_Step (get-ready, recalibrating, playing, hinted, offer), so the sun's whole path and the three ghosts stay visible (D66, D73). In these steps the Move's name is the short name, the text before " (" (for example "Gaja vadivu"), because the full name does not fit the Left_Panel beside the other lines; the Intro_Card keeps the full name (D67). `shortMoveName(displayName)` is a pure function in `src/session/texts.ts`. The count text functions in `texts.ts` become `repCountText` giving `${done}/${target}` and `holdFillText` giving `${held}/${target} s`; `sidedCountText` is merged into `sidePromptLine(side, perSide?)`; the screen-reader functions are unchanged.
  5a. **CameraSetup**: the headline "Camera", the line "Starting the camera...", the line "Loading the pose tracker. The first time can take a minute." (constant `CAMERA_LOADING_NOTE`, user-given text, verbatim; Requirement 4.14, D70) and the "Play with keyboard" button.
  6. **Dawn**: "Dawn has come to the tharavad", the streak days, "Come back tomorrow", and a "Continue" button back to Title.
  7. **Title**: "Pulari" and "Begin"; after a Stop it also shows `REST_WELL` ("Rest well. Come back when you're ready.") until the next Begin.
  8. **Stop button**: a large "Stop" button on the notice, mode choice, camera setup, framing, calibrating, every Move step and breath screens, in the Skip corner. Not on the title or dawn screens. The Esc key does the same. The label comes from `texts.ts`.
- All interactive controls are real HTML `<button>` elements, not Phaser hit areas, for keyboard and screen-reader access and because large, high-contrast text is easier to guarantee in HTML/CSS.

## Accessibility and Readability Rules

Read from about 2 m (standing play distance):

All sizes below were changed after the 9.7 automated browser run (type too small for 2 m, centred card hiding the sun and the middle ghost, bars at the sides); they replace the earlier minimums of 64 px headline and 32 px body at 1080 px and the 22 px floor (D67).

- Headline text on the screens that are not a Move step or an Intro_Card (title, notice, mode choice, camera setup, framing, calibrating, breath, dawn): `font-size: clamp(56px, 9vh, 140px)`, which is 97 px at 1080 px of viewport height and 69 px at 768 px.
- Headline text on the move screens and the Intro_Card (the Move name, "No rush."): `font-size: clamp(44px, 7vh, 110px)`, which is 76 px at 1080 px and 54 px at 768 px (D75).
- Body text (instructions, hints, countdowns, side line): `font-size: clamp(32px, 5vh, 72px)`, which is 54 px at 1080 px and 38 px at 768 px. Unchanged.
- Button labels: `font-size: clamp(32px, 3.5vh, 54px)`, which is 38 px at 1080 px and 32 px at 768 px (the floor), with `min-height: 1.9em`. Buttons are used near the keyboard, so they do not need the 2 m reading size of body text (D75).
- Rep count and held seconds: `font-size: clamp(72px, 12vh, 200px)`, which is 130 px at 1080 px and 92 px at 768 px. Unchanged.
- No text below 32 px at any viewport size (the body floor).
- The sizes live as data in `src/ui/hudLayout.ts` (`TYPE_SCALE`: `{ minPx, vh, maxPx, bold }` for each role (headline, moveHeadline, body, button, count), plus `typePx(role, viewportH)` and `cssClamp(role)`), a pure file with no DOM access, so a unit test checks the numbers above and the stylesheet gets its `clamp()` strings from the same data. The `bold` flag is also what the overflow estimate reads to choose the glyph width.
- The supported window is at least 1366 by 768 and an aspect ratio from 4:3 to 2:1. Below 768 px of height the 32 px floor can make a screen overflow; that is outside the supported range.

### Overlay layout (D66)

Layout is pure data in `src/ui/hudLayout.ts`, in fractions of the viewport (the overlay is `position: fixed` over the canvas):

```pascal
CONSTANT COMPACT_BAND      = { x0: 0.02, x1: 0.98, y0: 0.60, y1: 0.98 }   // y0 was 0.61; changed by spec 3 (haunted-ui-and-audio)
CONSTANT LEFT_PANEL_MAX    = 0.64      // of the Compact_Band's inner width
CONSTANT RIGHT_PANEL_MAX   = 0.34      // of the Compact_Band's inner width
CONSTANT INTRO_CARD_REGION = { x0: 0.02, x1: 0.98, y0: 0.18, y1: 0.98 }   // y0 is the highest the card may reach
CONSTANT FIGURE_RESERVE    = 0.26      // right share of the Intro_Card's inner width kept free beside instruction and gentler line
CONSTANT CARD              = { maxWidthVw: 80, maxHeightVh: 96 }
```

This replaces the first 10.2 layout (two side zones, `HUD_ZONES` and `INTRO_ZONES`, left 0.02 to 0.39 and right 0.61 to 0.98), by user decision after the first 10.2 attempt (D73).

- **Compact_Step** (get-ready, recalibrating, playing, hinted, offer): content goes only into the `COMPACT_BAND`, as two panels anchored to its bottom corners, each only as big as its text. The `Left_Panel` (at most 64% of the band's inner width) holds the short name, the one side line and the buttons. The `Right_Panel` (at most 34%) holds the count and the bar. 64% plus 34% leave 2% of the inner width between them, so the panels never overlap. A hint replaces the name and the side line in the Left_Panel; it is not stacked under them. In the offer the Left_Panel holds "No rush.", the countdown and the buttons. The earlier idea of a hint strip at the top is rejected, because it would cover the ghosts and the highest point of the sun. The buttons sit bottom left, in the Left_Panel (Requirement 24.5).
- **Intro_Card**: full width (2% to 98%), anchored to the bottom, from at most 18% down to 98% of the height, only as tall as its text. It may cover the sun and the ghosts, because it lasts 8 seconds and no progress happens then (the layout test exempts it). Order: name, instruction, target line with the countdown on the same row, gentler line, buttons at the bottom left. The instruction and the gentler line wrap inside the left 74% of the inner width so that the `FIGURE_RESERVE` stays free for the move figure of the haunted-ui-and-audio spec.
- **Other screens** (title, notice, mode choice, camera setup, framing, calibrating, breath, dawn): one centred card of at most 80vw by 96vh. The mode-choice screen and the other card screens may keep the centred card and their centred buttons. The sun is not needed on these screens as a progress bar before the routine, but see "Open points" below for breath and dawn.
- **Why these numbers (user decision after the first 10.2 attempt).** In the haunted-ui-and-audio spec the house art covers the bottom half of the screen and the sun rises from behind its roof, so the sun never needs the lower part of the middle column. The lowest sun centre is therefore 525 (was 820), and the full width at the bottom is used instead of two narrow side columns. The lowest sun disc edge is logical y 635, which is 58.8% of the height at every aspect ratio up to 16:9 and 59.9% at 2:1 (1600 by 800); the highest ghost bottom is 490, which is 45.4% (44.8% at 2:1). The band's top edge at 61% clears the sun by 1.1 points in the worst case (2:1) and 2.2 points at 16:9, so the Compact_Band must not move higher than 0.61 and the test fails if it does. **Changed by spec 3 (haunted-ui-and-audio), which owns the change:** the top edge is 0.60 (user-approved, to fit the offer with a hint at 1366 by 650 and 1280 by 670), and the sun's visible path now ends at the Roofline (`SUN_PATH_BOX` y 562, and the lowest centre 680 is hidden behind the house), so the clearance is measured against y 562 and is larger than the figures above (562 is 52.0% of the height at 16:9; the band's top edge, in logical scene pixels, is 648 at 16:9 and 632 at aspect 2.25, the smallest value in the supported range). The ghost boxes are redefined by spec 3 (see its design, "Ghosts") and stay above y 610.
- **Implementation constants the layout data fixes (10.2).** The Compact_Band has no horizontal padding of its own (`BAND_PADDING_X_VH` 0), so its inner width is its width and the panels carry the padding (2vh). A button has `padding: 0.25em 0.8em` and a `0.1em` border, so its natural height is 1.9 em, the same as its minimum height. A countdown is regular weight (body role); only the headlines, the buttons and the count are bold. **Hint placement (user decision after the second 10.2 attempt, D77).** The first draft drew a hint on the Intro_Card, the get-ready and recalibrating steps and the offer as one more block after the countdown; three fit tests failed. The rule now: a hint replaces the text it competes with, as on the playing step. Get-ready and recalibrating: it replaces the name and the get-ready line (the headline and `linesMain` of the Left_Panel); any countdown and the buttons stay. Intro_Card: it replaces the gentler line (`linesExtra`); the Gentler button stays. Skip offer: only keep-feet-grounded, foot-near-knee and camera-stopped may show (`renderState` picks the first allowed active guidance in the D28 order, then camera-stopped, and shows no other hint, so a hidden kind never hides the safety hint); the hint replaces "No rush." (the headline) and the Gentler button is hidden so the buttons fit one row; the G key still works (`keyboardLogic` does not read the button); the countdown stays. The "last position" hint is not shown on the offer and shows again when the offer ends. `viewModel.ts` does the replacing (it empties the headline, the lines or the gentler line), so `planRegions` and the stylesheet need no new rule: the hint block stands where the emptied text was.
- **Where the scene boxes come from.** `SUN_PATH_BOX` and the three Ghost_Boxes are constants in `src/game/assets/storyMath.ts` (see "Scene drawing math"). The layout test maps them to the viewport with `envelopeTransform` and `logicalToViewport` and compares them with the Compact_Band. The Intro_Card_Region is not compared (exempt).

### Overflow check (D67)

Overflow is prevented in two layers:

1. **CSS**: every panel and card has `overflow-wrap: anywhere`, `min-width: 0` and `box-sizing: border-box`, so a long word breaks inside its box and never widens it. Vertical overflow cannot be prevented by CSS without shrinking the type below the floors, so it is checked.
2. **A pure estimate** (`src/ui/layoutEstimate.ts`, no DOM): `estimateBlockHeight(text, fontPx, widthPx, bold)` wraps the words greedily with an assumed average glyph width of **0.50 em for regular text and 0.54 em for bold text** (was 0.6 em for all text) and a line height of 1.2 em, and breaks a word longer than the width by characters. `tests/layout/overflow.test.ts` builds the real view models with `toViewModel` for every screen and Compact_Step, for all nine Moves, Gentler on and off, and every hint kind, and checks:
   - the Left_Panel (width at most 64% of the band's inner width, with the buttons laid out in one row where they fit) and the Right_Panel (at most 34%) against the Compact_Band height of 0.38 of the viewport height (0.37 before spec 3 moved the band's top edge to 0.60), including the hinted step (hint in place of name and side line) and the offer step;
   - the Intro_Card, with the instruction and the gentler line wrapped to 74% of the inner width, against the Intro_Card_Region height of 0.80;
   - each centred card against 96vh, including the notice with the longer gentler line (Requirement 2, criterion 4);

   at the **eight fit sizes** 1366 by 768, 1920 by 1080, 1280 by 800 and 1600 by 800 (the original four), and 1366 by 650, 1536 by 730, 1920 by 945 and 1280 by 670 (added by spec 3, haunted-ui-and-audio, which owns the change: real browser windows are wider than 2:1 once the browser's bars are counted). The user ran the estimate at the four added sizes with the band at 0.61: the cards and the intro cards fit; the compact band failed only on the offer with a hint, by about 2 px at 1366 by 650 (243 of 241) and at 1280 by 670. With the band's top edge at 0.60 the available height is 247 px and 255 px, and the estimate is expected to pass at all eight. Padding is 2vh on each side and the gap between blocks 1vh, as before. There is **no text-fit check at 4:3** (1024 by 768); the cropping check still runs there. The test fails when a stack is taller than its box or when any line is wider than its panel or card, and it reports the exact string, the size and the panel (Requirement 24, criterion 19).

**Where the 0.50 and 0.54 come from (user decision after the first 10.2 attempt).** The user measured Segoe UI over all intro and hint text at 0.435 em regular and 0.467 em bold, so 0.50 and 0.54 keep a margin of about 15%. With these settings the user's measurement gives a Compact_Band need of at most 0.366 of the height (0.37 available) and an Intro_Card need of at most 0.78 (0.80 available). The worst case for both is Vrikshasana at 1280 by 800, so there is little room to spare, and the test may report a string that does not fit. (Those two figures were measured with the band at 0.61 and the four original fit sizes; at 0.60 the band has 0.38 available. Spec 3 owns the change.)

What the estimate can prove: if the real average glyph width is at most 0.50 em regular and 0.54 em bold, no panel or card overflows at the eight fit sizes. What it cannot prove: the real font on the player's machine, browser zoom or a user font-size override. That is why Requirement 24, criterion 16 stays a manual check in a real browser at the two sizes. If the estimate shows that a string does not fit at the stated type sizes, the task reports the exact string and size and asks; it does not shrink the type below the floors, does not shrink it further to make it fit, and does not move a threshold or a region edge alone.

### Open points (not decided here)

- Breath: the centred card could cover the lamp at the centre of the canvas (`LAMP_POS` 960, 520). Not in the 9.7 findings; the user decides whether Breath should use the Compact_Band layout.
- Dawn: the sun is high (y 230) and the centred card could cover it. Same question.
- Contrast ratio at least 7:1 (WCAG AAA) between text and background for all overlay text. Colour pairs come from a fixed palette in `src/ui/theme.ts`, and a unit test (`src/ui/theme.test.ts`) computes each ratio with the standard relative-luminance formula. `theme.ts` is a pure data file with no DOM access, so it is testable in the `node` environment.
- The Stop button has the same size and label size as the Skip button (the button size above), in the same button row as the Skip button, so it is large and easy to find. It is shown on every Stop_Screen.
- Layout: see "Overlay layout" above (a centred card of at most 80vw on non-Move screens, the Compact_Band with two panels on Move steps, the full-width Intro_Card; the fixed 40-character column is dropped because the larger type gives about 30 to 50 characters per line). Generous padding, and on the move and intro screens the buttons at the bottom left. The countdown label is large body text, always visible on the target row of the Intro_Card.

## Network policy (Content-Security-Policy)

Steering `tech.md` says "no third-party network requests", but the bundled `@mediapipe/tasks-vision` 1.2.3 contains a usage logger that POSTs to `https://odml.pa.googleapis.com/v1/log` (every 60 s and on close). We cannot patch the library, and a code scan cannot prove a bundle makes no request. A policy the browser enforces is the simplest guarantee (R6).

- **Policy**: `<meta http-equiv="Content-Security-Policy" content="connect-src 'self'">` in `index.html` and `dev/recorder.html` (the recorder also loads MediaPipe). `connect-src` governs `fetch`, XHR, WebSocket, EventSource and `sendBeacon`, so the logger is blocked and the console shows a CSP violation.
- **Only `connect-src`, no `default-src`**: with `default-src` every other resource type would need its own check. The app's own loads are same-origin: the WASM files and the `.task` model come from `${BASE_URL}mediapipe/` (fetch, so `'self'` covers them). Other directives were left out because nothing needs restricting for this goal: no `script-src` (so no `'wasm-unsafe-eval'` question and no break to Vite's output), no `img-src` (Phaser may use `blob:` and `data:` images), no `media-src` (the recorder plays a chosen video file from a `blob:` URL). The webcam needs no directive.
- **Dev server**: MDN notes that `'self'` does not cover WebSocket schemes in all browsers. Vite's reload socket is a same-host WebSocket. A `transformIndexHtml` plugin in `vite.config.ts` adds `ws:` to `connect-src` in serve mode only, so the production build keeps `connect-src 'self'`.
- **Limit**: a `<meta>` policy cannot set `frame-ancestors`, `report-uri` or `sandbox`; none are needed.
- **Checked by hand (task 9.7)**: in a real browser run, the console shows a CSP violation for `odml.pa.googleapis.com` and the network panel shows no request to it.

## Error Handling

| Situation | Behaviour |
|---|---|
| Camera permission denied | `PoseSourceError {kind:'camera-denied'}` → show "No camera access. You can still play with the keyboard." → `ModeChoice` with Keyboard highlighted. |
| Model load failed (`.task` or WASM 404/parse error) | `{kind:'model-load-failed', file}` → same keyboard offer; the file name is logged to the console only. |
| Camera revoked or stopped mid-session (`onError`, or the video track `ended`) | During a Move: progress preserved (counts, held time, weight), input swapped to keyboard, hint "The camera stopped. You can keep going with the keyboard.". An intro card stays until its deadline; get-ready and recalibrating go to `Playing` at once; playing, hinted and offer stay; a hold's held time becomes the keyboard hold's start value. Before the routine (setup, framing, calibrating): back to `ModeChoice` with keyboard offered. In Breath and Dawn: nothing changes. |
| Page hidden then shown | `shiftTime` moves every deadline later by the hidden time (D27). |
| Repeated or doubled input (key repeat, key plus button, Space held across a screen change) | Key repeats are ignored; the Input_Guard ignores guarded inputs for 400 ms after a screen or Move change; held keys are released on screen change, blur and hidden (D2, D38, D39). |
| `localStorage` read throws or is unavailable | The adapter returns null, the record counts as missing (D37). |
| Fixture missing or unparsable in replay mode (DEV only) | No frames for that Move, one console message; calibration times out and falls back, Skip and timers work (D46). |
| Window resized | Fixed 1920 by 1080 logical canvas scaled to cover the window (ENVELOP), overlay in viewport units; state unchanged (D51, D68). |
| Tab closed mid-session | Nothing is stored; the streak changes only at dawn (decided, D5). |
| Stop pressed (button or Esc) on a Stop_Screen | Title at once, no confirmation, camera stopped, no streak, nothing stored, `REST_WELL` shown on the title (D5, D57 to D60). |
| Camera result arrives after Stop | Ignored (D58). |
| Calibration fails 1–2 times (initial) | No failure message (D13), the line "Stand still with your arms at your sides." stays, automatic retry after 3 s, `failCount` increments. |
| Calibration fails 3 times (initial) | Offer keyboard mode (`ModeChoice`), `failCount` resets on return. |
| Per-move recalibration fails (any of 3 attempts) | Silent retry; after 3, continue with the previous profile and a soft hint. |
| Gating guidance during a move | Game timers pause, the offer is withdrawn, hint shown, Skip stays available. |
| No progress for 45 s | The offer "No rush." and "Moving on in 10 s" with Gentler and Skip; progress cancels it; otherwise the move is skipped without penalty. |
| `localStorage` write fails (streak) | Session completes normally; the in-memory streak is shown once; persistence silently skipped. |
| Corrupt/hostile streak record | Treated as absent; streak restarts at 1 on this finish. |
| Fixture capture round-trip fails (DEV only) | Capture discarded, console warning. |

## Testing Strategy

No new test dependency is added (no `jsdom`). Overlay logic is a pure function, so it is tested with plain objects in the existing `node` environment; the DOM layer is thin and checked by hand.

### Unit tests (`src/session/**/*.test.ts`, `src/dev/*.test.ts`, `src/ui/theme.test.ts`)

- Routine table: nine moves in fixed order, weights sum to 26, sided holds have two sides, `targetsFor` returns the table values for gentler on and off, gentler targets never exceed normal ones, gentler `targetMs` is at least 1000.
- `sunProgress` on specific sequences (one example per phase boundary); a skipped sided hold credits only the remainder.
- `shouldOfferKeyboard` (`failCount` 0, 1, 2 → false; 3 → true).
- **Timers, with a fake `nowMs`** (the machine has no real timers): intro auto-advances at 8000 ms in camera mode (→ getReady) and keyboard mode (→ playing); "I'm ready" before 8 s advances at once and the deadline no longer fires; the intro countdown is not paused by guidance; get-ready lasts 2500 ms; initial calibration retries after 3000 ms; the offer appears at 45000 ms without progress; auto-skip fires 10000 ms later and credits the same weight as Skip; a progress event during the offer cancels it and restarts the 45 s timer; a gating guidance during the offer cancels it; the 45 s deadline moves later by the gated duration.
- Gentler: choosing it mid-move keeps counts, completes the move if the counts already meet the new target, and stays on for later moves; the chair/wall toggle only affects the two balance holds and changes the grace constant; a new session starts with both off.
- Detector bridge call order, with a fake detector: `setActiveMove`/`startHold` are called only after `recalibrationOk` or after the third `recalibrationFailed`; never during `recalibrating`; events for a non-active move are ignored; a hold side completes at the session's current target.
- Streak: same-day no-op, consecutive-day increment, one-day-gap restart, corrupt record rejected, future-dated record rejected, DST-adjacent dates.
- Per-side rep capping: an over-cap rep does not complete the move and is kept in the displayed count; either open side is accepted; the prompted side starts at `left`.
- **View model** (`toViewModel`, one example per screen): title; notice with the exact safety and privacy strings; mode choice and the keyboard-offer variant; intro card for each of the nine moves (name, instruction, target, gentler line, countdown "Starting in N s", "I'm ready"); get-ready; hint banner; HUD with count and hold fill; the offer with "Moving on in N s" and the two buttons; breath; dawn with the streak days and "Continue". Skip is visible on every move and in breath.
- **Notice and offer texts** (`texts.test.ts`): the privacy line is "Pose tracking runs on this device. No video leaves your browser." (the user's brief gives this exact text; requirement 2.2). `keyboardOfferLine('camera-lost')` returns "The camera stopped. You can keep going with the keyboard." (requirement 4.11); `model-load-failed` keeps the requirement 4.3 line.
- **Text rules** (`texts.test.ts`): every instruction line equals the supplied text; no card text or hint matches a denylist of promises that a smaller movement counts. The list equals requirement 9.13 (`still counts?`, `even a (little|small)`, `a small`, `a little`, `a bit`, `only as`, `as (high|far|low) as`, `is enough`, `any comfortable`, `comfortable`); gentler lines contain the numbers from `targetsFor` ("3 instead of 5", "1 on each side", "5 seconds instead of 10"); the Vrikshasana main line says "calf or inner thigh" and "never on the knee"; Vrikshasana and Virabhadrasana II gentler lines mention a chair or wall.
- Capture label (`buildCaptureLabel`): a skipped rep move is labelled with the target (not the reps reached) and notes "skipped; detector reported N"; a skipped hold is labelled `complete`; gentler targets are used; completed moves are unchanged; moves skipped before `Playing` save nothing.
- Theme contrast ratios (`theme.test.ts`).
- Keyboard hold grace: release within the grace resumes; release past the grace resets to seeking.

### Property-based tests (fast-check 4.11.0, Vitest `tests/properties/` project, 100+ iterations, tag `Feature: game-session, Property N`)

Exactly four **required** properties (P1 to P4). Everything else is optional.

- **(Required) Property 1: Every path reaches dawn.** Generator: a random finite sequence over the pending items where each item receives exactly one terminal input (complete by progress inputs, manual skip, or auto-skip by letting the offer run out), interleaved with random `setGentler` and `setSupportAid` and random timer ticks. Drive the pure `SessionMachine` with a fake clock. Assert the final state is `Dawn`.
- **(Required) Property 2: Sun progress is monotone and ends at 1.** Same generator. Sample `sunProgress` after every transition. Assert the samples are non-decreasing and the last is 1.
- **(Required) Property 3: Sided moves are prompted left first.** Generator: random valid input sequences for the five sided items. Assert: for the three rep moves the *prompted* side (`ActiveMoveState.side`) at the start of the move is always `left`, and it becomes `right` only after the left side reaches its cap (a rep on the open right side before that is still accepted and counted, so the first *accepted* side may be either); for `virabhadrasana-ii` and `vrikshasana` the machine never requests or accepts a `right` hold before the `left` hold completed.
- **(Required) Property 4: Streak rules across midnight and missed days.** Generator: random `(dateOffsetDays, sameDayRepeat)` pairs on a fake `Clock`, including offsets that straddle a DST date. Assert: +1 day increments by exactly 1; a same-day repeat leaves the streak unchanged; an offset of 2 or more resets to 1; every record round-trips through `parseStreakRecord`.

Optional property tests (may be added during implementation; not required for sign-off):

- *(Optional)* Property 5: detector progress never regresses displayed progress (until `hold-broken`).
- *(Optional)* Property 6: keyboard hold grace equals the camera hold grace constants.
- *(Optional)* Property 7: dev capture fixtures round-trip through `serializeFixture`/`parseFixture`.
- *(Optional)* Property 8: any progress input received while the skip offer is showing cancels the auto-skip, so the move is never auto-skipped after progress.
- *(Optional)* Property 9: for every move, gentler targets are at most the normal targets and every hold `targetMs` is a whole number of at least 1000.

### Stop control tests (unit)

- **Machine** (`sessionMachine.stop.test.ts`): `stop` from every Stop_Screen and every Move step (intro, get-ready, recalibrating, playing, hinted, offer) and from breath gives `Title` with `stoppedNotice` true, flags, weight, failCount, mode, active Move and deadlines reset, sun 0 and ghosts at 1; `stop` inside the first 400 ms of a screen still works (not guarded); `stop` on title and dawn is ignored; `startSession` clears `stoppedNotice`.
- **View model**: `stopVisible` and the "Stop" button on every Stop_Screen and not on title or dawn; `REST_WELL` on the title only while `stoppedNotice` is true, with "Begin".
- **Controller** (`sessionController.stop.test.ts`, fake pose source, fake streak store): Stop after completed Moves never reads or writes the streak store; `stop()` of the fake pose source is called once in camera mode and during a pending start; a late camera-ready or frame after Stop changes nothing; Esc and the Stop button dispatch the same `stop` input in both modes; a repeated Esc keydown is ignored.
- **Camera at Breath** (`sessionController.camera.test.ts`, fake pose source; Requirement 17.3, D34): 'camera is off at Breath' checks that `stop()` of the fake pose source is called once when Breath starts in camera mode, that it stays off for Dawn, and that a later session starts it only when Camera is chosen.
- **Text rules**: `REST_WELL` passes the denylist and the no-shame checks in `texts.test.ts`.
- **Property 1 and 2** use the alphabet complete, skip, setGentler, setSupportAid and tick only. `stop` is excluded from the generators and covered by the tests above.

### Build test

- `tests/build/no-dev-code.test.ts`: builds the production bundle itself into a temporary folder and asserts the `__PULARI_DEV_MARKER__` string is absent from every emitted file, with a positive-control build that must contain it (see "Production exclusion of `src/dev`"). It, together with the pure view-model tests, replaces any DOM test harness.

### Other tests added by the analysis

- `tests/lint/boundaries.test.ts` (ESLint Node API, R23.8) and `tests/hygiene/files.test.ts` (R25.7), both in the existing `unit` project.
- Keyboard source tests (key repeat, held key released on screen change, `preventDefault`), machine tests for `shiftTime`, the Input_Guard and the update order, and a camera-loss test per sub-step (R4.4).

### Layout tests (added in the 9.7 review; pure, `node` environment)

- `src/ui/hudLayout.test.ts`: the type sizes (`typePx` gives 97 (other headline), 76 (move headline), 54 (body), 38 (button) and 130 (count) at a height of 1080, and 69, 54, 38, 32 and 92 at 768; the minimum is 32; `cssClamp` gives the exact `clamp()` strings of Requirement 24 criteria 1, 2, 10, 17 and 18, and the button `min-height` of 1.9 em), and the layout constants (`COMPACT_BAND`, 0.64 and 0.34, `INTRO_CARD_REGION`, 0.26).
- `src/game/assets/storyMath.test.ts` (extended): `envelopeTransform` at 1920 by 1080 (scale 1, offsets 0), 1366 by 768, 1024 by 768 (offsetX -170.7 at scale 0.711) and 1600 by 800; `sunY(0)` is 525 and `sunY(1)` is 230; `SUN_PATH_BOX` is (850, 120, 1070, 635); the three Ghost_Boxes equal the table in "Scene drawing math" and contain their shapes; no exported label offset or label height constant remains.
- `tests/layout/hud-region.test.ts`: for 1366 by 768, 1920 by 1080, 1280 by 800 (16:10), 1600 by 800 (2:1) and 1024 by 768 (4:3): the Sun_Path box and the three Ghost_Boxes mapped to the viewport do not intersect the Compact_Band; all four boxes lie inside the viewport (Requirement 24, criteria 13 and 14). The Intro_Card_Region is not compared (exempt). A negative control with a band whose top is moved to 0.55 must fail the intersection check, and a 21:9 viewport must fail the cropping check, which shows both checks can fail.
- `tests/layout/overflow.test.ts`: the estimate of "Overflow check" (Requirement 24, criteria 15 and 19) at the eight fit sizes only (1366 by 768, 1920 by 1080, 1280 by 800, 1600 by 800, 1366 by 650, 1536 by 730, 1920 by 945, 1280 by 670; the last four added by spec 3), with 0.50 em regular and 0.54 em bold, for the Left_Panel, the Right_Panel, the Intro_Card and each centred card (the notice with its longer gentler line); a control with a made-up 400-character line that must be reported as overflowing; a failure message that names the exact string, the size and the panel.
- Hint placement tests (Requirement 24, criteria 20 to 22, D77): `tests/layout/overflow.test.ts` runs the get-ready, recalibrating, playing, hinted and Intro_Card steps with every hint, and the offer with the three allowed hints only (the offer cases of the other hints are not built because the Render_State never carries them), at the four fit sizes, and reports the exact string, the size and used against available height when one fails. `src/session/renderState.test.ts` checks the offer filter (only the three kinds; "last position" back after the offer). `src/session/viewModel.test.ts` checks the hint replacing "No rush.", the countdown, no Gentler button and Skip, Stop and Chair or wall present. `src/session/offerHint.test.ts` runs the real path: a camera session in Vrikshasana, `hintShown` with foot-near-knee in the hold, a tick to the 45 s offer, then `toRenderState` and `toViewModel`: the offer shows "Rest your foot on your calf or inner thigh, not your knee." in place of "No rush.", the countdown, no Gentler button, Skip, Stop and Chair or wall, and the `setGentler` input still turns Gentler on.
- `src/session/viewModel.test.ts` and `texts.test.ts` (extended): the side line in the exact forms of Requirement 12, criterion 8 (`Right side now (left 2, right 1)` for a sided rep Move, `Right side now` for a sided hold, none for an unsided Move), one side line and no side hint while playing, no side line and no name while hinted or in the offer, the hint replacing name and side line; counts "3/5" and "7/10 s" and the unchanged screen-reader texts "2 of 5 reps counted" and "Held 4 of 10 seconds" (12.1, 12.3, 12.5); the short Move name in get-ready, recalibrating and playing and the full name on the Intro_Card (12.9); the Intro_Card order (9.1); the offer with "No rush.", "Moving on in 10 s" and the buttons "Gentler" and "Skip" (10.8); the toggle label "Chair or wall" (8.8, 8.16); the nine gentler lines without "Skip anytime; the sun still rises." (9.11, 9.12), with the nine instruction lines unchanged; the notice line "Every move has a gentler option, and you can skip any move at any time. The sun still rises." (2.4); the camera setup loading line (4.14); `HINT_OTHER_SIDE` and `holdSideHint` no longer exist.
- `src/game/assets/manifest.test.ts` (extended): the sun and the three ghosts have no text label.
- `tests/hygiene/files.test.ts` (extended): the favicon link and file (Requirement 25, criterion 9), the README sentence (25.10).
- Checked by hand (Requirement 24, criterion 16): both window sizes in a real browser, no clipped text, sun and ghosts visible in every Move step.

### Fixture replay through the camera bridge (automated)

`tests/camera/replay-bridge.test.ts` drives the `DetectorBridge` and the `SessionController` with the `FixtureReplayPoseSource` over the committed fixtures in `fixtures/poses/`, with a fake clock, in the `node` environment. It uses real recorded frames, so the bridge is tested before any real webcam run. Each Move that has a committed fixture is played once and the test asserts that the session reaches the fixture's expected count or hold completion (and calls `setActiveMove` or `startHold` only after recalibration). A Move with no committed fixture is skipped with a printed message, never failed. The test validates Requirements 4.x, 11.x and 12.x. The real webcam check stays manual.

### Checked by hand in a browser (not automated)

The Phaser rendering, the DOM layer's look (type sizes at 2 m, contrast on a real screen), the camera permission prompt, a full camera session standing 2 m away with no clicking, and the placeholder art. Each criterion in Requirements marked "manual" is in this list.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do.*

### Property 1: Every path reaches dawn

**Required.** For any sequence of complete, skip (manual or automatic), gentler and chair/wall inputs that eventually resolves every move and phase item exactly once, the session state machine reaches the `Dawn` state. The input alphabet stays complete, skip, setGentler, setSupportAid and tick. `stop` is excluded from the generator (a stopped session by design does not reach dawn) and is tested separately (Stop control tests).

**Validates: Requirements 1.1, 1.2, 1.6**

### Property 2: Sun progress never decreases and ends at 1

**Required.** For any such sequence, the sampled `sunProgress` values after each transition form a non-decreasing sequence whose final value is 1.

**Validates: Requirements 15.2, 15.5**

### Property 3: Sided moves are prompted left first

**Required.** For any valid sequence of inputs to a sided move, the side the game prompts first is always `left`. For the per-rep alternating moves (`ashva-vadivu`, `kalari-leg-swing`, `side-dodge`) a rep on either open side is accepted, so the *prompted* side is what is asserted, not the first accepted side. For the sequential holds (`virabhadrasana-ii`, `vrikshasana`) the right side's hold is never started before the left side's hold has completed.

**Validates: Requirements 7.4, 7.9, 7.10**

### Property 4: Streak rules hold across midnight and missed days

**Required.** For any sequence of session-finish events separated by generated day offsets (including offsets that straddle a DST transition), a same local-day repeat leaves the streak unchanged, a one-day gap increments it by exactly 1, and a gap of two or more days resets it to 1; every resulting record is valid per `parseStreakRecord`.

**Validates: Requirements 18.6, 18.7, 18.8, 18.11**

### Property 5: Detector progress never regresses displayed progress

**Optional.** For any sequence of `rep-completed`/`hold-progress` events for one move, the mapped progress fraction is non-decreasing until a `hold-broken` event, which is the only event allowed to reduce it.

**Validates: Requirements 12.6**

### Property 6: Keyboard hold grace matches camera hold grace

**Optional.** For any hold move and any support-aid setting, the keyboard-mode grace window equals the constant used for the same combination in the detector bridge.

**Validates: Requirements 19.3, 19.4**

### Property 7: Dev capture fixtures round-trip

**Optional.** For any generated in-buffer capture built by the dev capture module, serializing then parsing the fixture succeeds and yields a value deep-equal to the input.

**Validates: Requirements 20.11, 20.12**

### Property 8: Progress cancels a pending auto-skip

**Optional.** For any moment during the skip offer, a progress input (counted rep, hold progress, hold complete) returns the move to `playing`, clears the auto-skip deadline and restarts the no-progress deadline, so the move cannot be auto-skipped from that offer.

**Validates: Requirements 10.10**

### Property 9: Gentler targets never exceed normal targets

**Optional.** For every move in the routine, the gentler rep target is at most the normal rep target, the gentler hold `targetMs` is at most the normal one, and every hold `targetMs` is a whole number of at least 1000.

**Validates: Requirements 8.1, 8.3**

## Dependency and Package Changes

- Add `phaser` at exactly `3.90.0` (no `^`/`~`) to `dependencies` in `package.json`.
- No other new dependencies. In particular **no `jsdom`**. fast-check 4.11.0 is already pinned (devDependencies) and reused.
- `vite.config.ts`: no change required to run Phaser; add `build.rollupOptions` chunking for `src/dev/*` only if a warning actually appears during implementation. The Vitest `projects` array stays at `unit` and `properties`, both `node`; the `unit` project already includes `src/**/*.test.ts` and `tests/**/*.test.ts`.
- `eslint.config.js`: add the `src/session/**/*.ts` and `src/ui/**/*.ts` blocks described above.
- `.gitignore`: `.vitest/` and `fixtures/video/` are already listed (checked); nothing to add, and `.kiro/` is never added.
- Favicon (D71): one small hand-made SVG, `public/favicon.svg` (a simple sun disc, a few hundred bytes, no external source), linked as `<link rel="icon" type="image/svg+xml" href="favicon.svg">` in `index.html` and with the relative path that resolves to the same file in `dev/recorder.html` (`../favicon.svg`, since the page sits in `dev/` and the dev server serves `public/` at the root). No host, no scheme, no leading `/`, so it works under the GitHub Pages base path. No new dependency. The CSP has no `img-src`, so the icon loads.
- `README.md`: one sentence that the MediaPipe usage logger is blocked by the page's Content-Security-Policy (D72, task 10.2).

## Open Issues and Assumptions

### Resolved

- **O1 — Per-move recalibration failure policy.** Resolved: silent retry, 3 attempts in total, not counted toward the 3-strikes keyboard offer, then fall back to the previous profile with the soft hint "Using your last position. Stand where you started for best results."
- **O2 — Hold target and the gentler option.** Resolved: **yes**, gentler shortens the hold to 5 s (`startHold` `targetMs` 5000). Checked: the detector accepts any whole `targetMs` of at least 1000 (`MIN_TARGET_MS` in `fixture.ts`, `hold.targetMs.*` range in `config.ts`); `HoldTracker.start` uses the value passed. The game always passes `targetMs` explicitly.
- **O3 — Test environment.** Resolved: **no new dependency, no `jsdom`.** The overlay logic is the pure `toViewModel` in `src/session` (RenderState in, view model out: visible screen, texts, buttons, countdowns) and is unit-tested in `node`. The DOM layer in `src/ui` is thin and untested; the build test and the view-model tests replace any DOM harness. Chosen location: `src/session/viewModel.ts`, because the ESLint boundary there already forbids the DOM and `src/ui` may import `src/session`.
- **O4 — Over-cap reps on one side.** Agreed as designed: shown, not credited past the cap.
- **O5 — Breath phase input.** Agreed: timer only, pose source not gating, Skip available, same `BREATH_MS`.
- **O6 — Gentler persistence.** Resolved: once chosen, gentler (and the chair/wall toggle, until switched off) stays on for the rest of the session. Not persisted across sessions.
- **O7 — Dawn streak number.** Agreed: the streak after `recordSessionFinished` for this run.
- **O8 — Chair/wall affordance.** Agreed: shown for Virabhadrasana II and Vrikshasana only.

### Assumptions made in this revision

- **A1.** The intro countdown does not pause while the body is out of view (reasons above).
- **A2.** A gating guidance that starts during the skip offer withdraws the offer and restarts the 45 s timer.
- **A3.** The same timers apply in keyboard mode. Enter, S, G, C and the buttons are always available.
- **A4.** After a failed initial calibration the retry is automatic after 3 s (`CALIBRATION_RETRY_MS`). Title, notice, mode choice, the keyboard offer after three failures, and the dawn Continue are the only screens that need a click or Enter.
- **A5.** Gentler is one-way for the session (no "undo"); the chair/wall control is a toggle. The G and C keys are shortcuts added for near-keyboard players.
- **A6.** Choosing gentler or toggling chair/wall in the middle of a hold restarts that side's hold in the detector, unless the time already held reaches the new target. The time already held is kept (`holdBaseMs`, see D17), so nothing earned is lost.
- **A7.** `TOTAL_WEIGHT` is 26. The earlier draft said 28, which contradicted its own table; it is now derived from the table.
- **A8.** Timing uses one `performance.now()` clock, not the Phaser loop time, because the pose adapter stamps frames with `performance.now()`.
- **A9.** Sided-hold captures produce one fixture per side. A take is saved only when the move reached `Playing` and the move's own recalibration produced a neutral segment.
- **A10.** The streak counts a session that reaches dawn, whatever was skipped.
- **A11.** A completed rep move with surplus reps on one side is labelled with the capped targets and the raw counts go in `notes`.
- **A12.** The `keep-feet-grounded` hint was reworded to "Please keep both feet on the floor. No jumping." so it cannot be read as "smaller moves count".
- **A13.** The Gaja vadivu card tells the player to keep the arms the same on every rep but the detector does not count the arms; the line is advice for steady framing, not a counted condition, and says so in the detector check table.
- **A14.** Pre-session privacy text is shown on the Notice screen, before the camera permission request.

## Analysis decisions

Analyze Requirements was done by hand against this design and the steering files. Rules used: R1 strict reading of wording (every SHALL stands alone, no clause depends on another unless it says IF, WHEN or WHERE); R2 never take progress away; R3 camera mode works hands-free from 2 m; R4 dev tools degrade gracefully; R5 controls behave as expected; R6 choose the simpler answer; R7 already decided (silent per-move recalibration retries, gentler is sticky, camera loss keeps progress and continues in keyboard mode, overlay logic tested as a pure view model). "Req" is the requirement criterion where the decision is written.

| ID | Req | Question | Decision | Rule |
|---|---|---|---|---|
| D1 | 1.7 | What happens to an input that does not fit the current state? | Ignored, state unchanged. | R6 |
| D2 | 1.8 | How is a doubled press (key repeat, key plus button) kept from skipping two screens or Moves? | 400 ms Input_Guard after a screen or Move change, plus key-repeat filtering (D38). | R6 |
| D3 | 1.9 | What does Continue reset? | Everything except the stored streak; Pose_Source stopped. | R2 |
| D4 | 1.10, 1.11, 4.3, 4.8, 4.10, 17.7 | What do the title, camera setup, model-failure, camera-lost and breath screens say? | Default texts kept. Decided by the user (wording W). | DECIDED |
| D5 | 13.7, 27 | Is there a way to stop before dawn, and what does closing the tab do? | Yes: Stop button and Esc (Requirement 27). Closing the tab stores nothing; the streak changes only at dawn. Decided by the user. | DECIDED |
| D57 | 27.3, 27.4 | Is Stop confirmed, and does the Input_Guard apply? | No confirmation, no guard: Stop always works at once. A second Stop is ignored on the title. | R5 |
| D58 | 27.6, 27.7 | What does Stop do to the camera and the streak? | Pose_Source stopped, late camera results ignored, streak not recorded and nothing stored, even after completed Moves. | R2 |
| D59 | 27.2 | Where is Stop available? | Notice to breath (every Stop_Screen); not on title (nothing to stop) or dawn (session over). | R1 |
| D60 | 27.8, 27.11 | What does the title say after Stop? | `REST_WELL` "Rest well. Come back when you're ready." until the next Begin; a text-rule-tested constant. | R6 |
| D61 | 26.14 | Does Stop change Property 1? | No: the alphabet stays complete and skip; `stop` is tested separately. | R6 |
| D62 | tasks | In which order are the camera bridge and the replay source built? | The replay source and its DEV gate come right after the controller's camera flow; the bridge is tested by replaying committed fixtures before any real webcam check. | R6 |
| D63 | 4.8, 4.12, 4.13 | After a camera loss during a Move the machine goes to keyboard mode; how does the view model know to show the hint, and for how long? | `SessionState.cameraStoppedNotice`, set by `cameraLost` in a Move phase (only when the mode was camera), cleared by `enterMove`, `enterBreath`, `enterDawn` and `createInitialState`. Shown on every Move step; priority: detector guidance, then this hint, then the "last position" hint (the side hints no longer exist, D69; there is no detector guidance in keyboard mode anyway). Hidden in Breath and Dawn, as D29 says; the flag is already cleared there. A hint shown for a reason stays until the player carries on to the next Move. | R5 |
| D64 | 5.2, 5.6, 5.7 | `activeHints` exists only on the active Move, so framing and calibrating cannot show guidance. How, and what does "body in view" read? | `SessionState.setupHints`, updated by `hintShown` and `hintCleared` in framing and calibrating, kept across framing to calibrating, emptied by `enter` whenever the new phase is neither. The view model picks from it with the D28 order. Until now the machine accepted `bodyInView` in framing unconditionally (the "at least one processed frame" half of D11 belongs to the controller); the machine now also ignores `bodyInView` while a gating kind is in `setupHints`, so the machine and the view model read the same data. The controller sends `bodyInView` again when the last gating guidance clears. | R6 |
| D65 | 25.8 | `@mediapipe/tasks-vision` 1.2.3 contains a usage logger that POSTs to `odml.pa.googleapis.com`. How is "no third-party request" (steering `tech.md`, workflow rule 6) guaranteed? | A Content-Security-Policy `<meta>` with `connect-src 'self'` in `index.html` and `dev/recorder.html`; the browser blocks the request. See "Network policy (Content-Security-Policy)". | R6 |
| D6 | 3.6 | Can the player retry the camera after a failure? | Yes, the camera is requested anew. | R5 |
| D7 | 4.7 | What if the camera fails during setup, framing or initial calibration? | Back to mode choice with the keyboard offered, source stopped. | R6 |
| D8 | 4.4, 4.8 | Where does a camera loss during a Move resume? | Per sub-step as in 4.4; counts, held time and weight kept; hint shown instead of the mode choice screen. | R7 |
| D9 | 4.9 | How is a silent camera loss (unplugged) detected? | The video track `ended` event is reported through `onError`. No "no frames" watchdog, because the adapter sends no frame when nobody is in view. | R7 |
| D10 | 4.10, 5.5 | What if the permission prompt is ignored, or the player cannot fit in view in a small room? | Camera setup, framing and calibrating screens show a "Play with keyboard" button; framing has no time limit. | R3 |
| D11 | 5.4 | What does "body in view" mean? | At least one processed frame and no Gating_Guidance active. | R6 |
| D12 | 5.2 | Are hints shown while calibrating too? | Yes, framing and calibrating. | R6 |
| D13 | 6.7 | Is there a message after a failed calibration (the design table said "Message")? | No message; the same line stays. | R2 |
| D14 | 10.21 | Can a long gap between ticks cascade through steps? | No: deadlines are computed from the input's `nowMs`, one timed transition per tick. | R6 |
| D15 | 7.12 | Is there a hint after the left hold of a sided hold? | Was "Now the right side." Changed in the 9.7 review: no side hint; the side prompt line "Right side now" is the only side text (D69). | R6 |
| D16 | 7.13 | Duplicate hold-complete for a finished side? | Ignored; weight credited once. | R6 |
| D17 | 8.6 | Does a mid-hold gentler restart lose earned hold time? | No: time kept in `holdBaseMs`; the detector gets the remaining time (at least 1000 ms). | R2 |
| D18 | 8.14 | Same for toggling chair or wall mid-hold? | Same mechanism. | R2 |
| D19 | 8.15, 10.19 | G when gentler is already on; Gentler button when on? | No-op; the intro button shows as pressed and is omitted from the offer. | R5 |
| D20 | 8.16 | Where is the chair or wall toggle offered? | Intro card and every playing, hinted and offer screen of the two balance Moves. | R1 |
| D21 | 9.13 | The denylist phrase "a little" matches the hint "A little further from the camera helps." Conflict. | The test covers intro cards and the movement hints only; the three framing hints are about distance and light and keep their text. | R1 |
| D22 | 9.17 | What exact target lines do intro cards show? | Written in from the design. | R6 |
| D23 | 10.8 | Offer text: "Moving on in N s" or "No rush. Moving on in N s."? | Two parts: headline "No rush." and countdown "Moving on in N s". | R6 |
| D24 | 10.18 | A Move enters playing while a gating guidance is active. | The 45 s timer starts stopped. | R6 |
| D25 | 10.20 | Order of events and tick inside one update? | Frames and events first, then the tick. | R6 |
| D26 | 14.9 | Do non-gating guidances (keep feet grounded, foot near knee) pause timers? | No. | R1 |
| D27 | 10.22 | A hidden tab or a sleeping laptop could pass every deadline at once. | `shiftTime` on return; no timer runs while hidden. | R2 |
| D28 | 14.10 | Several guidances at once? | Fixed priority order. | R6 |
| D29 | 14.11 | Where are hints shown? | Every Move step; none in Breath and Dawn. | R6 |
| D30 | 11.3 | Does a silent retry go back to get-ready? | Yes, the get-ready step again, no message. | R7 |
| D31 | 11.1, 11.8, 11.9 | Is the first Move recalibrated? Once per side or per Move? Text during recalibrating? | Every Move including the first, once per Move, same get-ready line. | R6 |
| D32 | 13.2 | At which steps can Skip be used? | Intro, get-ready, recalibrating, playing, hinted, offer. | R1 |
| D33 | 16.2, 16.3, 16.7 | "A fixed step", which ghost, and Yoga fade were open. | 0.05 per Kalari rep, round-robin Yakshi, Odiyan, Chathan; Yoga 0.1 times the rise of the fill above its high-water mark; ghosts never return. Visuals are replaced by the later art spec. | R2 |
| D34 | 17.3 | Does the camera run during Breath? | No. The camera and the pose source stop when Breath starts, because Breath uses no pose data. They stay off for Dawn, and the next session starts the camera again only when Camera is chosen. Both options satisfy the steering files; this one is simpler and keeps the camera on for less time. Hints are hidden. Tested by 'camera is off at Breath' in `src/game/sessionController.camera.test.ts`. | R6 |
| D35 | 18.9 | Unparsable JSON in storage? | Treated as missing. | R1 |
| D36 | 18.15 | Can the streak be recorded twice? | Exactly once, at the transition into dawn. | R1 |
| D37 | 18.14 | `localStorage` read throws? | Adapter returns null; record missing. | R6 |
| D38 | 19.8 | Key repeat? | Ignored for every key (the Enter key held on the title screen would otherwise skip the notice). | R6 |
| D39 | 19.9 | Space held across a screen change, blur or hidden page? | Keys treated as released; a new press is needed. | R6 |
| D40 | 19.10 | Focused button plus key fires twice? | `preventDefault` on handled keys. | R6 |
| D41 | 20.7 | Which target does a capture use if gentler was chosen mid-Move? | The target in force when the Move ended. | R6 |
| D42 | 20.15 | Capture while replaying fixtures, or in keyboard mode? | Saves nothing, no failure. | R4 |
| D43 | 20.16 | Unbounded buffer when the player stays gated? | Stops at 10000 frames, saves nothing for that Move. | R4 |
| D44 | 21.4 | Does speed 2 mean faster? | Delay divided by speed. | R5 |
| D45 | 21.7 | How does `?fixture=` choose a Move? | By the fixture's own `moveId` and `replay.side`; the name is a file in `fixtures/poses/` served by the dev server. | R4 |
| D46 | 21.5 | Fixture missing or unparsable? | No frames, one console message; calibration times out, falls back; Skip works. | R4 |
| D47 | 21.6 | When does a replayed fixture start? | From its first frame when the Move's recalibration starts. | R6 |
| D48 | 22.2, 22.3 | A comment marker is stripped by the minifier, so the build test could pass with dev code bundled. | Marker is a run-time string literal; a positive-control build proves it survives. | R6 |
| D49 | 22.4 | The workflow runs `npm test` before `npm run build`, so `dist/` may be missing or stale. | The Build_Test builds into a temporary folder itself. | R6 |
| D50 | 23.8 | How are the ESLint boundaries tested? | ESLint Node API `lintText` test. | R6 |
| D51 | 24.8 | Window resize? | Fixed 1920 by 1080 logical canvas, Phaser `Scale.ENVELOP` (was FIT, which left dark bars at the left and right; changed after the 9.7 automated browser run, see D68), centred; overlay in viewport units. | R6 |
| D52 | 25.6 | Fonts and network? | System font stack, no external file; Phaser banner off. | R6 |
| D53 | 25.7 | How is the privacy and BOM rule enforced? | Hygiene test scanning every tracked text file (`git ls-files`), widened from the feature's folders because workflow rules 7 and 8 apply to all files. | R6 |
| D54 | design | Two types both named `Clock`. | `DateClock` for the streak, `MsClock` for the controller. | R6 |
| D55 | 1.1, 2.6 | Is the notice shown again after Continue? | Yes, every session starts at the title and passes the notice. | R1 |
| D56 | 10.16 | Is "no clicks" true if a framing hint never clears? | Yes: the player stays in framing until the body is in view; only the keyboard button leaves it. | R3 |
| D66 | 24.11 to 24.14 | The centred card hides the sun and Odiyan. Where may the overlay draw during a Move? | Found in the 9.7 automated browser run. Compact_Steps draw only inside two HUD_Zones (2% to 39% and 61% to 98% of the width, 56% to 98% of the height); the Intro_Card draws inside two taller columns that leave the Sun_Path clear. The ghosts moved up in the scene (y 300, 260, 300) to free the bottom band. The scene boxes and zones are checked by a pure test at 1366 by 768, 1920 by 1080 and three other aspect ratios. **Superseded in part by D73:** the two side zones and the 0.56 top edge were replaced by the Compact_Band; the ghost positions stay. | R6 |
| D67 | 24.1 to 24.3, 24.10, 24.15, 12.9 | Type sizes, the old minimums and overflow? | Found in the same run. Headline `clamp(56px, 9vh, 140px)`, body `clamp(32px, 5vh, 72px)`, count `clamp(72px, 12vh, 200px)`, floor 32 px; these replace 64 px and 32 px at 1080 and the 22 px floor. The compact HUD shows the short Move name. Overflow is prevented by CSS wrapping and checked by a pure estimate with an assumed glyph width (what it proves and does not prove is written under "Overflow check"); the real-browser check is manual (24.16). Choice between a layout calculation and an estimate: the estimate, because there is no DOM in the tests (no `jsdom`) and a layout calculation would need real font metrics. **Superseded in part by D75 and D76:** the move headline, the button size and the 0.6 em estimate changed. | R6 |
| D68 | 24.8 | Fill the window: ENVELOP or RESIZE? | `Scale.ENVELOP`. With a fixed 1920 by 1080 logical canvas the drawing math in `storyMath.ts` keeps its constants, nothing listens for a resize, and cropping is bounded: at the supported 4:3 to 2:1 the sun path and the ghosts stay inside the visible area (tested). RESIZE would put the live canvas size into every drawing function and the scene would lay itself out again on each resize event: more code and more state for no benefit that the product needs. The cost: windows wider than 2:1 or narrower than 4:3 crop the scene (known limitation). **Changed by spec 3 (haunted-ui-and-audio), which owns the change:** real browser windows are wider than 2:1 (about 2.10 at 1366 by 650 and 2.03 at 1920 by 945), so the centred ENVELOP transform is replaced by a bottom-anchored Cover_Transform: scale `max(W/1920, H/1080)`, centred horizontally, at most 120 logical pixels cropped from the top (so the sun at y 120 is never cut) and the rest of the crop taken from the bottom; the supported aspect range is 1.53 to 2.25; below 1.53 the whole house width (x 0.08 to 0.93) is shown at scale `W/1652.4`, anchored to the bottom, and the space above is filled with the scene's top sky colour, with no bars. The canvas is positioned by CSS from the pure `coverTransform`, not by Phaser's `ENVELOP`. RESIZE stays rejected for the reason above. See the design of haunted-ui-and-audio, "Scene layers and the cover transform". | R6 |
| D69 | 7.5, 7.12, 12.8, 4.12 | "Right side now" and "Now the right side." or "Now the other side." both showed. Which stays? | The side prompt line stays and the two side hints are removed. The line is always shown in the HUD and derived from the Prompted_Side, so it is the one source of truth; the hints were derived from the same state and added nothing but a repeat for the whole second side. Their constants (`HINT_OTHER_SIDE`, `holdSideHint`) and tests are deleted. This changes D15. | R6 |
| D70 | 4.14 | Camera setup shows only "Starting the camera..." for 15 to 30 s. | Add the user-given line "Loading the pose tracker. The first time can take a minute." as a constant on the camera setup screen, verbatim. A first visit downloads about 24 MB. | R3 |
| D71 | 25.9 | The page requests a favicon that does not exist (404). | A small hand-made SVG in `public/`, linked by a relative path from `index.html` and `dev/recorder.html`; a hygiene test checks the links, the file and its size (at most 10000 bytes). | R6 |
| D72 | 25.10 | The MediaPipe logger and the CSP are visible only in the console. | One README sentence says the logger is blocked by the Content-Security-Policy; a hygiene test checks that the sentence exists. | R6 |
| D73 | 24.5, 24.11 to 24.14, 24.9 | The first 10.2 layout (two side columns, sun path down to y 820) left too little room. What is the layout of the move and intro screens, and where does the sun go? | User decision after the first 10.2 attempt. Reason given: in the haunted-ui-and-audio spec the house art covers the bottom half of the screen and the sun rises from behind its roof, so the sun never needs the lower part of the middle column; the full width at the bottom is used instead of two narrow columns. (1) Sun: lowest centre y 525 (was 820), highest 230; no 'Sun' or ghost text labels, because real art replaces them; `SUN_PATH_BOX` (850, 120, 1070, 635) and the Ghost_Boxes derived from the new path and the ghost centres. (2) Compact_Band: x 0.02 to 0.98, y 0.61 to 0.98; Left_Panel (at most 64%: short name, one side line, buttons) and Right_Panel (at most 34%: count and bar) anchored bottom left and right, each only as big as its text, never overlapping; a hint replaces the name and the side line in the Left_Panel; the offer shows "No rush." and the countdown only. A top hint strip was rejected: it would cover the ghosts and the sun's highest point. (3) Intro_Card_Region: full width, anchored to the bottom, y 0.18 to 0.98 at most, only as tall as its text, order name, instruction, target line with countdown, gentler line, buttons; it may cover the sun and ghosts, because it lasts 8 seconds and no progress happens then; the right 26% stays free beside the instruction and the gentler line for the move figure of spec 3. (4) Buttons bottom left on move and intro screens; the mode-choice screen and other card screens may keep the centred card. Replaces HUD_Zones, Intro_Zones and their criteria in D66. The ENVELOP decision D68 and its cropping test stay. | R6 |
| D74 | 2.4, 8.8, 8.16, 9.1, 9.11, 9.12, 10.8, 12.1, 12.3, 12.5, 12.8, 12.9 | Which texts change to make the panels fit? | User decision after the first 10.2 attempt. Counts read "3/5" and "7/10 s" (the screen-reader texts "2 of 5 reps counted" and "Held 4 of 10 seconds" stay). One side line: `<Side> side now (left L, right R)` for a sided rep Move with the raw counts, `<Side> side now` for a sided hold, none for an unsided Move; it replaces the separate "Left 2, right 1" line. The toggle label is "Chair or wall" (was "Use a chair or wall"). The offer button is "Skip" (was "Skip now") so the four buttons fit one row at 1366 by 768. "Skip anytime; the sun still rises." is removed from the nine gentler lines because Skip is on the same card. The notice has one gentler line (Requirement 2, criterion 4, `NOTICE_GENTLER`), so "The sun still rises." is added to its end; the notice is a centred card with room, and the overflow test checks it. The nine instruction lines stay verbatim. | R6 |
| D75 | 24.1, 24.2, 24.9, 24.17, 24.18 | Type sizes for the new layout? | User decision after the first 10.2 attempt. Body, hints and countdowns stay `clamp(32px, 5vh, 72px)`; the count stays `clamp(72px, 12vh, 200px)`. The headline on the move and intro screens is `clamp(44px, 7vh, 110px)`; the other screens keep `clamp(56px, 9vh, 140px)`. Button labels are `clamp(32px, 3.5vh, 54px)` with `min-height: 1.9em`. Reason: buttons are used near the keyboard, so they do not need the 2 m reading size. | R6 |
| D76 | 24.15, 24.19 | How is text fit tested after the change? | User decision after the first 10.2 attempt. Glyph width 0.50 em for regular and 0.54 em for bold text (was 0.6 em for all). Reason: the user measured Segoe UI over all intro and hint text at 0.435 em regular and 0.467 em bold, so the new values keep a margin of about 15%. Text must fit at 1366 by 768, 1920 by 1080, 1280 by 800 and 1600 by 800; the text-fit check at 4:3 (1024 by 768) is dropped and the check that the sun and ghosts are not cropped stays there. The user's measurement with these settings: the Compact_Band needs at most 0.366 of the height (0.37 available) and the Intro_Card at most 0.78 (0.80 available); the worst case for both is Vrikshasana at 1280 by 800, so there is little room to spare. If a string still does not fit, the test reports the exact string and size and the type is not shrunk further. | R6 |
| D77 | 4.12, 10.8, 12.8, 12.9, 24.11, 24.12, 24.20 to 24.23 | Where does a hint go on the get-ready, recalibrating, Intro_Card and offer steps, and what does the offer show? | User decision after the second 10.2 attempt (three fit tests failed on hint placement). (1) Get-ready and recalibrating: the hint replaces the name and the get-ready line; countdown and buttons stay. (2) Intro_Card: the hint replaces the gentler line; the Gentler button stays. (3) Skip offer: only keep-feet-grounded, foot-near-knee and camera-stopped may show, each replacing "No rush."; "last position" is not shown on the offer and returns when it ends; while one of the three shows the Gentler button is hidden so the buttons fit one row, the G key still works and the countdown stays. Reason: never hide a safety hint (a Vrikshasana hold with the foot on the knee never progresses, so the offer appears after 45 s and the foot-near-knee hint must stay visible). The user measured the offer Left_Panel with the estimate (0.54 em for the bold hint and the button labels): 1280 by 800 with all four buttons 354 of 296 px, without Gentler 285 of 296; 1366 by 768 276 of 284; 1920 by 1080 374 of 400; 1600 by 800 285 of 296. (4) Test: Vrikshasana with the foot on the knee shows the foot-near-knee text on the offer, through the machine, `toRenderState` and `toViewModel`, and a fit case at the four sizes. (5) General rule for later layout-only conflicts: choose the option that hides the least, never hide a safety hint, never shrink text, and write the choice and the reason into the specification. | R2, R6 |

**Needs the user:** nothing is pending in the spec. Both earlier open items were decided by the user and are recorded as D4 and D5. The one step that needs the user later is the real webcam check (task 9.7). The earlier list is kept below for the record.

**Decided after review (earlier pending decisions):**

1. **Wording W.** The title ("Pulari", "Begin"), camera setup ("Starting the camera..."), model-failure ("The camera could not start. You can still play with the keyboard."), camera-lost hint ("The camera stopped. You can keep going with the keyboard.") and breath texts ("Breathe", "Breathe in slowly as the lamp grows. Breathe out as it softens.") are player-facing and no rule covers them. The user kept the written defaults. Criteria: 1.10, 4.3, 4.8, 4.10, 17.7.
2. **Stop control.** `safety.md` says "Stop if anything hurts". The user chose to add a Stop button and the Esc key (Requirement 27), replacing the default of criterion 13.7 (no control other than Skip). Nothing is stored if the tab is closed.

**Decided after the 9.7 automated browser run (answers from the user):**

3. **The six composed HUD strings are approved**, as they stand in the "Composed" strings of `src/session/texts.ts` (the HUD group and the Breath time left). The side prompt line among them stays; the two side hints do not (D69). Status: DECIDED.
4. **Camera off at Breath (D34) is approved.** The camera and the pose source stop when Breath starts. Status: DECIDED.
5. **The Begin guard after Stop is approved**, as implemented (the Input_Guard of Requirement 1, criterion 8 on the title after a Stop; Stop itself is never guarded, Requirement 27, criterion 4). Status: DECIDED.
6. **Known limitation: the dev replay side change.** The way the dev fixture replay behaves when the side changes during a Move, as seen in the 9.7 automated run, is left as it is. The replay is dev-only and is not in the production build. Status: DECIDED, known limitation.
7. **Known limitation: bundle size.** The size of the bundle and of a first visit (about 24 MB with the tracker files) is left as it is; the new camera setup line (D70) tells the player to expect a wait. Status: DECIDED, known limitation.
8. **Task 9.7 stays open by the user's decision.** Checkpoint 8 and the later tasks proceed while the real-webcam check is still open.

## Requirements Traceability

This maps the user's feature bullets to the design sections above. `requirements.md` is derived from this design.

| Feature bullet (abbreviated) | Design section(s) |
|---|---|
| Flow: title → notice → mode choice → camera/calibration → 3 phases → dawn | Session State Machine (top-level diagram) |
| Hands-free camera play: intro auto-advance, "Moving on" auto-skip, buttons and keys still work | Overview; Session State Machine → Hands-free timers; Per-move sub-machine; Input Abstraction and Keyboard Mode |
| Safety/privacy notice text and timing | Session State Machine (`Notice`); Render-State → overlay screens (`Notice`) |
| Camera ask after notice, denial → keyboard, framing via guidance | Session State Machine (`CameraSetup`, `Framing`); Pose Source Abstraction and Lifecycle; Error Handling |
| Calibration prompt, 3-failure keyboard offer, automatic retry | Session State Machine (Calibration sub-machine); Hands-free timers; Error Handling |
| Phase 1 Kalari moves and counts | Routine Data (rows 1–4) |
| Phase 2 Yoga moves, sides, 10 s holds | Routine Data (rows 5–9); Detector Bridge (sided hold calls) |
| Phase 3 Breath ~60 s guided, timer only | Routine Data (Breath row); Open Issue O5 |
| Dawn screen text, streak, back to title | Render-State → overlay screens (`Dawn`); Streak Storage |
| Per-move intro card text; instruction lines match the detector | Routine Data → Intro card text and detector check table |
| Gentler option: fewer reps, shorter holds, chair or wall, Skip; never promises a smaller movement counts | Routine Data → Targets with the gentler option; Intro card text rules; Open Issues O2, O6 |
| Get-ready recalibration before each move; call order | Per-move sub-machine; Detector Bridge → Detector call order; Per-move recalibration (O1) |
| Live feedback: rep count / hold fill | Render-State (`MoveRender`, `hud`); Detector Bridge (mapping table) |
| Skip always available, no penalty; 45 s offer; never shame | Hands-free timers; Per-move sub-machine; Error Handling |
| Detector guidance → friendly hint; guidance pauses timers; hold in progress | Detector Bridge (hint table, "Guidance pauses a hold"); Per-move sub-machine |
| Detector only counts; game owns targets/sides/order; `tick(now)` every frame | Architecture (dependency rules); Detector Bridge (per-move calls); Components (`SessionController` clock) |
| Per-side rep mapping, over-cap reps, prompted vs accepted side | Detector Bridge → Per-side rep target mapping |
| Hold `startHold`, `targetMs`, `supportAid`, grace, chair/wall offer | Routine Data → Targets; Detector Bridge (per-move calls); Open Issues O2, O8 |
| Sun progress = monotone weighted completion | Progress Function (Sun Height) |
| Kalari ghosts driven back by reps; Yoga ghosts fade with holds | Story / Ghost Model |
| Streak: local calendar days, same-day dedup, gap restarts at 1 | Streak Storage |
| Keyboard mode: Space reps/holds, S skip, same screens, routine and timers | Input Abstraction and Keyboard Mode |
| Dev fixture capture switch, buffer, labels incl. skipped rule, file naming, privacy | Dev-Only Fixture Capture |
| Dev fixture-replay pose source, selection, speed | Dev-Only Fixture Replay Source; Pose Source Abstraction |
| Stop button and Esc on every screen from the notice to breath; no confirmation, no streak, camera stopped, "Rest well." on the title | Session State Machine (Stop); Hands-free timers (D57); Pose Source Abstraction and Lifecycle (D58); Render-State, View Model and Overlay Screens; Accessibility and Readability Rules; Testing Strategy (Stop control tests) |
| Camera bridge tested by replaying committed fixtures before the real webcam | Testing Strategy (Fixture replay through the camera bridge) |
| `src/session` pure, ESLint boundary, `RenderState` and view model location | Architecture (module layout, dependency rules, ESLint boundary) |
| Required properties P1–P4; others optional | Testing Strategy; Correctness Properties |
| Phaser vs HTML split; SessionController; pose lifecycle; render loop; entry boot | Architecture (diagram); Components; Pose Source Abstraction and Lifecycle; Render-State, View Model and Overlay Screens |
| Readability: large type, high contrast, minimum sizes, sun and ghosts never covered by the Compact_Band, Compact_Band and Intro_Card layout, overflow | Accessibility and Readability Rules (Overlay layout, Overflow check); Scene drawing math; Testing Strategy (Layout tests); D73 to D76 |
| `.vitest/` gitignore housekeeping | Dependency and Package Changes |
