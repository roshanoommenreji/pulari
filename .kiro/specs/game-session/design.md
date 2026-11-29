# Design Document: Game Session

## Overview

Game_Session is the playable Pulari routine, end to end: title, safety and privacy notice, mode choice (Camera or Keyboard), camera setup and calibration, the three phases (Kalari, Yoga, Breath), and the dawn screen with the streak. It wraps the existing `src/detector/` (which only counts reps and holds) with a game layer that owns the routine, the targets, the sides, the order of moves and the story. Keyboard mode plays the identical routine without a camera, so the game is fully playable without pose tracking. Seated mode is out of scope for this spec. Art and sound are placeholders, structured so a later spec (`haunted-ui-and-audio`) can swap them in without touching session logic.

Three new top-level areas are added:

- `src/session/` — pure TypeScript. The routine, the state machine, progress, story state shape and streak logic. No DOM, Phaser, MediaPipe or detector-event types beyond what is declared in `src/detector`'s public `types.ts`.
- `src/game/` — Phaser 3.90.0 scenes that render the sun, ghosts, lamp and tharavad placeholder, and forward player input/detector events into `src/session/`.
- `src/ui/` — HTML overlays for the notice, mode choice, intro cards, hints and buttons, for accessibility and large readable text.
- `src/dev/` — dev-only (`import.meta.env.DEV`) fixture capture and fixture-replay pose source, excluded from the production bundle.

## Architecture

```mermaid
graph TD
    subgraph "src/session (pure)"
        SM[SessionMachine]
        RD[Routine data]
        PG[Progress function]
        ST[Story state]
        SK[Streak store logic]
    end
    subgraph "src/game (Phaser)"
        SC[PulariScene]
        SunV[Sun / Ghost / Lamp views]
        SCtl[SessionController]
    end
    subgraph "src/ui (HTML overlays)"
        Notice[Safety & privacy notice]
        ModeChoice[Mode choice]
        IntroCard[Intro card]
        Hint[Hint banner]
        Buttons[Skip / gentler / chair-wall buttons]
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
    SCtl --> MD
    SCtl --> Cam
    SCtl -. DEV only .-> Cap
    SCtl -. DEV only .-> Rep
    SC --> SCtl
    SC --> SunV
    Notice --> SCtl
    ModeChoice --> SCtl
    IntroCard --> SCtl
    Hint --> SCtl
    Buttons --> SCtl
    SM --> RD
    SM --> PG
    SM --> ST
    SM --> SK
```

### Dependency rules

| Folder | May import from | Must not import |
|---|---|---|
| `src/session/` | `src/detector` (types only: `MoveId`, `Side`, `GuidanceKind`, `HoldStartOptions['supportAid']` shape) | DOM, Phaser, MediaPipe, `src/game`, `src/ui`, `src/pose`, `src/dev` |
| `src/game/` | `src/session`, `src/pose`, `src/detector`, Phaser | — (may import anything except `src/dev` outside a DEV guard) |
| `src/ui/` | `src/session` (types/state only), DOM | Phaser, MediaPipe |
| `src/pose/` | (existing, unchanged) | — |
| `src/dev/` | `src/session`, `src/game`, `src/detector`, `src/pose` | must only be reachable behind `import.meta.env.DEV` |

`src/session` importing detector *types* (not the detector class) keeps the session core free of MediaPipe/Phaser/DOM while still sharing `MoveId`/`Side`/`GuidanceKind` vocabulary with the detector bridge, avoiding duplicate type definitions that could drift. This mirrors how `src/detector/fixture.ts` reuses its own `types.ts`.

**ESLint boundary** (new block in `eslint.config.js`, same shape as the existing `src/detector/**/*.ts` block):

```pascal
FILES "src/session/**/*.ts":
  no-restricted-imports:
    paths: ["phaser"]
    patterns:
      group: ["phaser/*", "@mediapipe/*", "**/pose", "**/pose/**", "**/game", "**/game/**",
               "**/ui", "**/ui/**", "**/dev", "**/dev/**",
               "src/pose", "src/pose/**", "src/game", "src/game/**",
               "src/ui", "src/ui/**", "src/dev", "src/dev/**"]
  no-restricted-globals: [same DOM/network/storage list as src/detector/]
```

`src/session` gets the same global restrictions as `src/detector` (no `localStorage`, `document`, `fetch`, …) because the streak logic must accept an **injected** storage object, not reach for `localStorage` directly — this is what makes the streak date logic unit-testable and keeps `src/session` pure.

### Production exclusion of `src/dev`

- `src/game/sessionController.ts` never imports `src/dev/*` with a static `import`. It uses:
  ```pascal
  IF import.meta.env.DEV THEN
    module ← AWAIT dynamic_import("../dev/captureBridge")
    module.installDevTools(controller)
  ```
- Because `import.meta.env.DEV` is statically replaced by Vite and is `false` in a production build, the dynamic `import()` call is dead code and Rollup's tree-shaking removes the import and the `src/dev` chunk entirely (confirmed against the pinned Vite 8.3.8 docs: `import.meta.env.DEV` usage is tree-shaken in production builds).
- **Build test** (`tests/build/no-dev-code.test.ts`, run after `vite build`): greps every file under `dist/` for the literal marker string `"__PULARI_DEV_MARKER__"`, which is emitted only by a top-level comment in every file under `src/dev/`. The test asserts the marker is absent from `dist/`. This catches a future accidental static import even though tree-shaking is the primary guarantee.

## Components and Interfaces

### `SessionMachine` (`src/session/sessionMachine.ts`)

**Purpose**: The pure state machine described in "Session State Machine" below, plus its per-move and calibration sub-machines. Holds no timers of its own; the caller drives it with explicit inputs and a `now` timestamp.

```pascal
INTERFACE SessionMachine
  state: SessionState              // current top-level + per-move sub-state, read-only
  dispatch(input: SessionInput, nowMs: number): SessionState
END INTERFACE
```

**Responsibilities**:
- Owns routine position, per-move sub-state, `completedOrSkippedWeight`, and `failCount`.
- Computes `RenderState.story` (via `sunProgress` and the ghost mapping) after every `dispatch`.
- Never touches the DOM, Phaser, MediaPipe, `localStorage` or the detector.

### `SessionController` (`src/game/sessionController.ts`)

**Purpose**: The only component that owns a `MoveDetector`, a `PoseSource`, and an `InputSource`. Bridges detector/keyboard events into `SessionInput`s for `SessionMachine`, and publishes `RenderState` to the scene and the overlays.

```pascal
INTERFACE SessionController
  start(mode: 'camera' | 'keyboard'): Promise<void>
  update(nowMs: number): void       // called once per Phaser scene update(); ticks the detector and timers
  dispatchUiAction(action: 'skip' | 'gentler' | 'supportAid' | 'ready' | 'continue'): void
  readonly renderState: RenderState
  onRenderStateChanged(cb: (state: RenderState) => void): Unsubscribe
END INTERFACE
```

**Responsibilities**:
- Instantiates `CameraPoseSource`/`FixtureReplayPoseSource` (dev-only) or `KeyboardInputSource` depending on mode.
- Maps `DetectorEvent` → `SessionInput` (table under "Detector Bridge").
- Calls `detector.tick(now)` every `update()`.
- Reads/writes the streak via an injected `StreakStore`/`Clock`.

### `PulariScene` (`src/game/pulariScene.ts`)

**Purpose**: The single Phaser `Scene`. Draws `story` (sun, ghosts, lamp, tharavad placeholder) from `RenderState` using the asset manifest and placeholder-drawing module. Forwards no logic decisions — it only reads `RenderState` and draws.

```pascal
INTERFACE PulariSceneLike
  applyRenderState(state: RenderState): void
  update(time: number, delta: number): void   // Phaser lifecycle hook; calls controller.update(time)
END INTERFACE
```

### `overlayController` (`src/ui/overlayController.ts`)

**Purpose**: Shows/hides the six HTML overlay screens (Notice, ModeChoice, IntroCard, HintBanner, MoveHud, Dawn) based on `RenderState.phase`/`activeMove`/`hint`, and forwards button clicks to `SessionController.dispatchUiAction`.

```pascal
INTERFACE OverlayController
  render(state: RenderState): void
  onAction(cb: (action: 'skip' | 'gentler' | 'supportAid' | 'ready' | 'continue') => void): Unsubscribe
END INTERFACE
```

## Session State Machine

```mermaid
stateDiagram-v2
    [*] --> Title
    Title --> Notice : start
    Notice --> ModeChoice : acknowledged
    ModeChoice --> CameraSetup : chose Camera
    ModeChoice --> RoutineKalari : chose Keyboard
    CameraSetup --> Framing : camera granted
    CameraSetup --> ModeChoice : camera denied/failed (offer keyboard)
    Framing --> Calibrating : body in view
    Calibrating --> RoutineKalari : calibration-complete
    Calibrating --> Calibrating : calibration-failed (fail count < 3)
    Calibrating --> ModeChoice : calibration-failed (fail count = 3, offer keyboard)
    RoutineKalari --> RoutineYoga : all Kalari moves done/skipped
    RoutineYoga --> Breath : all Yoga moves done/skipped
    Breath --> Dawn : breath timer elapsed
    Dawn --> Title : continue
```

### Per-move sub-machine (used for every move in Kalari and Yoga)

```mermaid
stateDiagram-v2
    [*] --> Intro
    Intro --> GetReady : player ready
    GetReady --> Recalibrating : countdown elapsed (2-3s)
    Recalibrating --> Playing : recalibration succeeded
    Recalibrating --> Playing : recalibration failed (see Open Issue O1)
    Playing --> Playing : rep/hold progress input
    Playing --> Done : target reached
    Playing --> Done : Skip pressed
    Playing --> Hinted : detector guidance / no-progress 45s
    Hinted --> Playing : guidance cleared / player acts
    Hinted --> Done : Skip pressed
    Done --> [*]
```

Guards and timers on the per-move sub-machine:

- `GetReady → Recalibrating`: a 2–3 s countdown (`GET_READY_MS = 2500`), during which the overlay shows "Get ready: stand still, arms at your sides". Camera mode only; keyboard mode skips `GetReady`/`Recalibrating` entirely and goes `Intro → Playing`.
- `Recalibrating`: calls `detector.startCalibration()` (see **Detector bridge → Per-move recalibration**, which resolves Open Issue O1).
- `Playing → Hinted`: entered when (a) a gating `guidance` event arrives (`body-not-in-view`, `too-close`, `low-visibility`), shown as a friendly hint, with the move's own timers paused; or (b) the no-progress timer (`NO_PROGRESS_MS = 45000`) elapses with zero reps/hold-ms gained since the move started or last progressed. Case (b) offers the gentler option or skip; it does not pause timers (there is no detector guidance active).
- `Hinted → Playing`: a `guidance-cleared` event for case (a); any progress input or a dismiss for case (b).
- `Playing/Hinted → Done`: target reached (rep count or hold-complete) or Skip pressed. Skip carries no penalty text and is always available, shown as a persistent control.
- Body-out-of-view pause: while a `body-not-in-view` (or other gating) guidance is active, the `SessionController` does not advance the 45 s no-progress timer or any game-visible move timer; it still calls `detector.tick(now)` every frame so the detector's own hold grace timer runs (the detector pauses the *hold* timer itself per its design, but the *no-progress* and on-screen countdown timers are game-level and must be paused explicitly here).

### Calibration sub-machine (initial session calibration)

```mermaid
stateDiagram-v2
    [*] --> AwaitingStillness
    AwaitingStillness --> AwaitingStillness : guidance (body-not-in-view, etc.)
    AwaitingStillness --> Success : calibration-complete
    AwaitingStillness --> Failed : calibration-failed
    Failed --> AwaitingStillness : fail count < 3, retry
    Failed --> OfferKeyboard : fail count = 3
```

`failCount` resets to 0 on `Success` and whenever the player returns to `ModeChoice`. It is a `SessionController`-level counter (see below), not part of `src/session`'s pure state, because it governs a side channel to the detector rather than routine progress — but its *threshold rule* (3 strikes → offer keyboard) is a pure, testable function `shouldOfferKeyboard(failCount: number): boolean` living in `src/session/calibrationPolicy.ts` so the rule itself has a unit test independent of the controller.

## Routine Data

`src/session/routine.ts` is a pure, frozen data table. Order is fixed; the game never reorders moves. Malayalam/Kerala names follow `culture.md` ("Use correct names: Gaja vadivu, Ashva vadivu, Pranamasana, Virabhadrasana II, Vrikshasana" — all nine names below use the same register).

| # | Phase | Move Id | Kind | Target | Sides | Hold s | Weight |
|---|---|---|---|---|---|---|---|
| 1 | Kalari | `gaja-vadivu` | reps | 5 | — | — | 2 |
| 2 | Kalari | `ashva-vadivu` | reps | 4 (2+2) | left, right alternating | — | 2 |
| 3 | Kalari | `kalari-leg-swing` | reps | 4 (2+2) | left, right alternating | — | 2 |
| 4 | Kalari | `side-dodge` | reps | 4 (2+2) | left, right alternating | — | 2 |
| 5 | Yoga | `pranamasana` | hold | 1 | — | 10 | 2 |
| 6 | Yoga | `hasta-uttanasana` | hold | 1 | — | 10 | 2 |
| 7 | Yoga | `standing-forward-bend` | hold | 1 | — | 10 | 2 |
| 8 | Yoga | `virabhadrasana-ii` | hold | 2 | left, then right | 10 each | 4 |
| 9 | Yoga | `vrikshasana` | hold | 2 | left, then right | 10 each | 4 |
| — | Breath | (no move id) | timer | — | — | ~60 | 4 |

Total weight: 28 (used by the progress function below).

### Intro card text (per move)

Each card: **name**, one instruction line, a **gentler option** line. Text is written to the tone of the product (warm, unhurried, never shaming) and to `safety.md` (never push for depth, always offer gentler, Vrikshasana rule, chair/wall for balance poses).

1. **Gaja vadivu (elephant squat)**
   Instruction: "Clasp your hands and reach straight forward at shoulder height, then bend your knees like an elephant settling down."
   Gentler: "Only bend as far as feels easy — a small bend still counts."

2. **Ashva vadivu (horse stance lunge)**
   Instruction: "Step one foot back into a long, low lunge, then return. We'll do both sides."
   Gentler: "Keep the step short, or rest a hand on a chair back for balance."

3. **Gentle Kalari leg swing**
   Instruction: "Swing one leg forward and back, gently, like warming up before a fight that never comes."
   Gentler: "Keep the swing small and slow — even a little lift counts."

4. **Side dodge**
   Instruction: "Step to one side and back to dodge an unseen blow, then the other way."
   Gentler: "A small shift of weight from foot to foot is enough."

5. **Pranamasana (prayer pose)**
   Instruction: "Bring your palms together at your chest and hold, breathing easily."
   Gentler: "Rest your hands anywhere comfortable in front of your chest."

6. **Hasta Uttanasana (raised arms pose)**
   Instruction: "Reach both arms overhead and hold, palms facing in."
   Gentler: "Raise your arms only as high as is comfortable."

7. **Standing forward bend**
   Instruction: "Hinge gently forward from your hips and let your arms hang."
   Gentler: "Bend only a little — knees may stay soft and bent."

8. **Virabhadrasana II (warrior II)**
   Instruction: "Step your feet wide, bend your front knee, and hold, arms out to the sides. We'll do left, then right."
   Gentler: "Make the stance narrower, or hold the back of a chair for balance."

9. **Vrikshasana (tree pose)**
   Instruction: "Rest the sole of one foot on your standing calf or inner thigh, never on the knee, and hold. We'll do left, then right."
   Gentler: "A wall or the back of a chair is fine for balance — or just rest the toes on the floor beside your ankle."

## Data Models

### `SessionState` (`src/session/types.ts`)

```pascal
STRUCTURE SessionState
  phase: 'title' | 'notice' | 'modeChoice' | 'cameraSetup' | 'framing' | 'calibrating'
       | 'kalari' | 'yoga' | 'breath' | 'dawn'
  mode: 'camera' | 'keyboard' | undefined   // undefined before ModeChoice
  routineIndex: number              // index into the frozen routine table, for move phases
  activeMove: ActiveMoveState | undefined
  completedOrSkippedWeight: number  // monotone, drives sunProgress
  failCount: number                 // initial-calibration failures, 0..3
  streak: StreakRecordV1 | undefined
END STRUCTURE

STRUCTURE ActiveMoveState
  moveId: MoveId
  subState: 'intro' | 'getReady' | 'recalibrating' | 'playing' | 'hinted' | 'done'
  side: Side | undefined            // current side being asked for, sided moves only
  leftCount: number                 // capped progress, per-rep alternating moves
  rightCount: number
  holdMsBySide: Partial<Record<Side | 'none', number>>
  recalAttempt: number              // 0..3, per-move recalibration retries (O1)
  noProgressSinceMs: number         // wall clock of last progress, for the 45s timer
  gatedSinceMs: number | undefined  // set while a gating guidance is active (pauses timers)
  supportAid: boolean
END STRUCTURE
```

**Validation rules**: `routineIndex` is always within `[0, routine.length)`; `completedOrSkippedWeight` only increases (enforced by `SessionMachine.dispatch`, never set directly); `leftCount`/`rightCount` are capped at each move's per-side target for progress purposes but store the raw detector/keyboard count for display (see "Per-side rep target mapping").

### `SessionInput` (`src/session/types.ts`)

```pascal
TYPE SessionInput =
  | { kind: 'acknowledgeNotice' }
  | { kind: 'chooseMode'; mode: 'camera' | 'keyboard' }
  | { kind: 'cameraReady' } | { kind: 'cameraFailed' }
  | { kind: 'bodyInView' }
  | { kind: 'calibrationOk' } | { kind: 'calibrationFailed' }
  | { kind: 'moveReady' }                              // Intro -> GetReady
  | { kind: 'recalibrationOk' } | { kind: 'recalibrationFailed' }
  | { kind: 'repProgress'; side?: Side; sideCount?: number; totalCount: number }
  | { kind: 'holdProgress'; side?: Side; holdMs: number; targetMs: number }
  | { kind: 'holdDone'; side?: Side }
  | { kind: 'hintShown'; kind: GuidanceKind } | { kind: 'hintCleared'; kind: GuidanceKind }
  | { kind: 'skip' } | { kind: 'setGentler'; supportAid: boolean }
  | { kind: 'breathTimerElapsed' }
  | { kind: 'continueToTitle' }
```

### `RenderState` (`src/game/renderState.ts`, shared contract — see "Render-State Interface" below for the full shape)

Declared once below under "Render-State Interface and Placeholder Art Strategy" and reused by both `src/game` and `src/ui`.

## Progress Function (Sun Height)

Pure function in `src/session/progress.ts`:

```pascal
FUNCTION sunProgress(state: SessionProgressState): number  // 0..1
INPUT: state.completedOrSkippedWeight — sum of Weight for every move/phase item
       marked done (completed or skipped) so far, plus the Breath weight once
       the breath timer finishes
       TOTAL_WEIGHT = 28 (constant, derived from the routine table)
OUTPUT: completedOrSkippedWeight / TOTAL_WEIGHT, clamped to [0, 1]

PRECONDITION: completedOrSkippedWeight only increases across the session
POSTCONDITION: result is monotone non-decreasing over the session and
               equals 1 exactly when every item (including Breath) is done
```

Each Kalari/Yoga move contributes its table `Weight` once (not per rep/hold-side); a sided hold (Virabhadrasana II, Vrikshasana) contributes its `Weight` once per side (2 each, 4 total), crediting half when the left side finishes and half when the right side finishes, so the sun visibly rises mid-move. `completedOrSkippedWeight` is a monotone counter stored in `SessionState`; the state machine only ever adds to it (on `Done` transitions), never subtracts, which is what guarantees Property 2.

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

Kalari: each `rep-completed` nudges the relevant ghost's `presence` down by a fixed step (driven back, never shamed by name). Yoga: `presence` fades smoothly as each hold's progress/complete advances. The exact mapping of which ghost reacts to which move, and the visual treatment, is deferred to the art/audio spec; `StoryState` is the only contract `src/game` needs today, and placeholder shapes (coloured rectangles/circles with a label) stand in for ghost art, sun disc and lamp.

## Detector Bridge

`src/game/sessionController.ts` owns one `MoveDetector` instance (camera mode) and bridges:

### Mapping: `DetectorEvent` → session input

| DetectorEvent | Session input | Notes |
|---|---|---|
| `rep-completed {moveId, count, side, sideCount}` | `RepProgress {moveId, side?, sideCount?, totalCount}` | See per-side mapping below. |
| `hold-progress {moveId, holdMs, targetMs, side}` | `HoldProgress {moveId, side?, holdMs, targetMs}` | Drives the on-screen fill bar. |
| `hold-complete {moveId, side}` | `HoldDone {moveId, side?}` | For sided holds, completes that side only; the game then asks for the other side. |
| `hold-broken {moveId}` | *(no session input)* | Detector returns to Seeking on its own; the game shows no penalty — the fill bar simply resets, consistent with "never shame a missed rep". |
| `guidance {kind}` | `HintShown {kind}` | Mapped to friendly text (table below); gating kinds (`body-not-in-view`, `too-close`, `low-visibility`) also pause move timers. |
| `guidance-cleared {kind}` | `HintCleared {kind}` | Resumes timers if no other gating guidance is active. |
| `calibration-complete {profile}` | `CalibrationOk` | Session-calibration: advances `Calibrating → RoutineKalari`. Per-move: advances `Recalibrating → Playing`. |
| `calibration-failed` | `CalibrationFailed` | Session-calibration: increments `failCount`; per-move: see Open Issue O1. |

Guidance → hint text (shown in the HTML hint banner, never blocking the Skip button):

| GuidanceKind | Hint text |
|---|---|
| `body-not-in-view` | "Step back so your whole body is in view." |
| `too-close` | "A little further from the camera helps." |
| `low-visibility` | "More light would help the camera see you." |
| `keep-feet-grounded` | "No need to jump — small, grounded moves work best." |
| `foot-near-knee` | "Rest your foot on your calf or inner thigh, not your knee." |

### Per-move detector calls

- Entering a rep move: `detector.setActiveMove(moveId)`.
- Entering a hold move (unsided): `detector.startHold({moveId, targetMs: 10000})`.
- Entering a sided hold, left first: `detector.startHold({moveId, side: 'left', targetMs: 10000, supportAid})`; after `hold-complete` for left, `detector.startHold({moveId, side: 'right', targetMs: 10000, supportAid})`.
- Every render frame while a move or calibration is active: `detector.tick(now)` (using the Phaser scene's `update(time)` clock), in addition to `detector.processFrame(frame)` whenever the pose source emits a frame. This satisfies the detector's requirement that `tick` carries time forward between frames and during gaps.

### Per-side rep target mapping

For `ashva-vadivu`, `kalari-leg-swing`, `side-dodge` (target 4, 2 per side, alternating):

- The game tracks `leftCount`/`rightCount` for the active move, each capped at 2 for progress purposes.
- A **third rep on one side** (e.g. three lefts before a right) is **not discarded** — `rep-completed` still fires and the fill/count UI still reflects the detector's raw `count`/`sideCount` so the player's effort is never hidden — but it does **not** advance that side's capped progress past 2, so the move only completes once both capped sides reach 2. The detector itself never flags missed alternation (by design); the game's only extra behaviour is: once a side is capped, a hint banner line gently nudges the next side, e.g. "Great — now the other side", never phrased as a correction or shame.
- "Alternating" in the game means: after a side reaches its cap, the hint suggests switching, but a rep on the still-open side is always accepted and counted; the game does not block or ignore detector events. The move is "done" when `min(leftCount, 2) + min(rightCount, 2) == 4`, i.e. both sides capped.

### Per-move recalibration (Open Issue O1, resolved)

`Recalibrating` calls `detector.startCalibration()` with no game-chosen profile (the player is asked to stand still exactly as in session-level calibration). Decision:

- **On success** (`calibration-complete`): adopt the new profile (the detector does this internally) and go to `Playing`.
- **On failure** (`calibration-failed`): retry automatically up to 2 times (3 attempts total) with the same `GetReady` countdown, **without** incrementing the session-level `failCount` used for the 3-strikes keyboard offer — per-move recalibration failures are a different, lower-stakes concern (the player is mid-routine, already proven once that calibration works) and retrying silently avoids interrupting flow. If all 3 per-move attempts fail, the move starts anyway using the **previous** profile (no `setCalibrationProfile` call needed — the detector keeps the last-adopted profile until a new one replaces it), and a hint banner says "Using your last position — stand where you started for best results." Side-dodge in particular depends on a correct centre, so this is a readable degradation rather than a hard stop.

This keeps the single session-level 3-strikes rule (`ModeChoice` offer) reserved for the *initial* calibration, where failing really does mean the player cannot be tracked at all.

## Input Abstraction and Keyboard Mode

```pascal
INTERFACE InputSource
  onRep(side?: Side): Unsubscribe        // one discrete rep, optionally sided
  onHoldStart(side?: Side): Unsubscribe   // hold key/pose down
  onHoldEnd(side?: Side): Unsubscribe     // hold key/pose released/broken
  onSkip(): Unsubscribe
END INTERFACE
```

`SessionController` consumes `InputSource` events as session inputs (`RepProgress`, `HoldProgress`/`HoldDone`, `Skip`) identically whether they originate from the detector bridge or from keyboard. Two implementations:

- **DetectorInputSource** (camera mode): wraps the detector-event mapping table above; `onHoldStart`/`onHoldEnd` are synthesised from `hold-progress`(first progress = start)/`hold-complete`/`hold-broken`.
- **KeyboardInputSource** (keyboard mode): listens on `window.addEventListener('keydown'/'keyup', ...)` from `src/game` (never from `src/session`, preserving purity).
  - **Space** keydown: fires `onRep(side)` once (debounced per keydown, not per frame) where `side` is whichever side the game is currently asking for (same "ask for a side, accept the active one" rule as camera mode — for alternating moves the game always has a "next expected side", and a Space press counts a rep for that side, no penalty for anything, there is no wrong input to reject in keyboard mode).
  - **Space** held down, during a hold move: fires `onHoldStart()` on keydown, and the controller accrues hold time at 1 ms of hold time per 1 ms of wall time while held (mirrored one-to-one with the detector's `hold-progress` cadence) until target is reached (`onHoldDone`) or released.
  - **Space** keyup during a hold: fires `onHoldEnd()`, and the controller applies the **same grace/no-shame rule** as the detector's hold grace (`hold.graceMs` = 800 ms, or 1500 ms with a declared chair/wall support aid): releasing Space does not immediately reset the hold-progress bar; a `KeyboardHoldGrace` timer (same constants, duplicated as named constants in `src/session/constants.ts` so `src/session` has no runtime dependency on `src/detector/config.ts`) must elapse before the bar resets to "seeking". Re-pressing Space within the grace window resumes from where it left off.
  - **S** keydown: fires `onSkip()`.
- Keyboard mode shows the identical screens, routine, intro cards and story as camera mode; only the `InputSource` implementation and the absence of `CameraSetup`/`Framing`/`Calibrating` states differ (per the top-level state diagram, `ModeChoice → RoutineKalari` directly).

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
- **FixtureReplayPoseSource** (dev-only, `src/dev/fixtureReplayPoseSource.ts`): implements the same interface by reading a `Fixture` (via `parseFixture` from `src/detector`) and replaying its `frames` on a fixed schedule (default: real-time using each frame's own `t` deltas; a `speed` multiplier option divides the inter-frame delay, default `1`). Selecting a fixture per active move: the dev tool keys a small manifest `{[moveId]: fixtureFile}` (file input, or `?fixture=<name>` query param, both read only inside the `import.meta.env.DEV` branch) and swaps the replayed fixture when the active move changes, looping the current file's frames if the move's on-screen duration exceeds the fixture length.
- **Lifecycle** (both sources, driven by `SessionController`):
  - `CameraSetup` state calls `source.start()`. On `camera-denied` or `model-load-failed`, the controller shows the privacy/camera-denied message and transitions to `ModeChoice` with keyboard highlighted.
  - Leaving any camera-mode state tree (session end, or player backs out to `ModeChoice`) calls `source.stop()`.
  - `onFrame` frames are passed to `detector.processFrame(frame)`; frames never reach `src/session`.
  - `onError` after a successful start (e.g. the user revokes the permission mid-session) is treated the same as initial denial: offer keyboard mode without losing the player's progress (`SessionState` is preserved; only the active `InputSource`/`PoseSource` pairing is swapped to keyboard, and if the current move depended on camera framing, the player restarts just that move's `GetReady` step in keyboard terms, i.e. skips straight to `Playing`).

## Streak Storage

```pascal
STRUCTURE StreakRecordV1
  version: 1
  lastCompletedDate: string   // "yyyy-mm-dd", local calendar date
  currentStreak: number       // integer >= 1 once any session is finished
END STRUCTURE
```

- **Storage key**: `pulari.streak.v1`, `localStorage` only (no cookies, no IndexedDB).
- **Clock injection**: `src/session/streak.ts` exports `recordSessionFinished(store: StreakStore, clock: Clock, record: StreakRecordV1 | undefined): StreakRecordV1`, where `Clock = { now(): Date }` and `StreakStore = { read(): string | null, write(value: string): void }`. `src/game` supplies the real `localStorage`-backed `StreakStore` and a `SystemClock`; tests supply fakes. This keeps `src/session` free of the `localStorage` global per the ESLint boundary above.
- **Local date**: `localDateString(d: Date): string` formats using the **local** `getFullYear`/`getMonth`/`getDate` (never UTC), zero-padded, so a session finished at 11:59 PM and one at 12:01 AM count as different days in the player's own timezone, matching how a person experiences "a day".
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
- **Validation of corrupt or hostile content**: `parseStreakRecord(raw: string | null): StreakRecordV1 | undefined` returns `undefined` (treated as "no record") unless the parsed JSON has `version === 1`, `lastCompletedDate` matches `^\d{4}-\d{2}-\d{2}$` and parses to a real calendar date, and `currentStreak` is a finite integer `>= 1`. A negative, huge (`> 100000`), non-integer, or future-dated (`lastCompletedDate` after `today`) record is also treated as invalid and discarded (restart at 1), so a hand-edited or adversarial `localStorage` value cannot corrupt the UI or crash the game.
- **DST / midnight edge cases**: because comparisons are done on the `yyyy-mm-dd` **string** via calendar-day arithmetic on a local `Date` constructed from `(year, month, day)` components (never by adding/subtracting 86 400 000 ms, which breaks across a DST transition), a DST spring-forward or fall-back night still yields exactly "yesterday" or "today" correctly.
- **Storage unavailable** (private browsing, quota exceeded, disabled storage): `store.write` failures are caught by the `localStorage`-backed adapter in `src/game` and swallowed; the session still completes and shows that run's streak number computed in memory (so the dawn screen is never broken), but the value will not persist. No error is surfaced to the player (consistent with "never shame" — a plumbing failure is not the player's fault and is not worth alarming them over).

## Dev-Only Fixture Capture

`src/dev/captureBridge.ts`, loaded only via the dynamic-import guard in `sessionController.ts`.

- **Capture buffer**: for the currently active move, buffers every `PoseFrame` emitted by the active `PoseSource` from the start of that move's `Recalibrating` step (the recalibration's own frames become the fixture's neutral segment, exactly as the recorder does) through the end of `Playing`/`Hinted` (the move period).
- **neutralSegmentEnd**: the frame index up to and including the frame that produced `calibration-complete` for that move's recalibration — identical rule to the recorder (`recorderState.ts`'s `beginNeutral`/`handleCalibrationEvents`, where "the frame that produced the profile is already the last neutral frame").
- **Fixture fields**:
  - `moveId`, `playMode: 'standing'` (seated is out of scope).
  - `replay`: `{ side, supportAid, targetMs }`, each included only when the move used it (sided holds get `side`; the gentler option's chair/wall choice sets `supportAid: true`; `targetMs: 10000` always, since that's the game's constant hold target — matches the fixture format's `MIN_TARGET_MS` floor of 1000).
  - `expected`: built from what the **game** asked for, not from a human judgement call — `{kind:'reps', count: targetCount, perSide}` for rep moves (`targetCount` = the table's target, e.g. 4; `perSide` filled from the capped `leftCount`/`rightCount` at the moment the move finished) or `{kind:'hold', result:'complete', completeCount:1, brokenCount:0}` for a finished hold. A **skipped** move still saves its take, with `expected` reflecting what was actually reached when Skip was pressed (e.g. `{kind:'reps', count: <reps so far>}`), never a fabricated "complete" result — this keeps capture fixtures honest about what happened, consistent with "a skipped move still saves its take."
  - `notes`: `"game capture: detector reported N reps"` or `"game capture: detector reported hold complete"` / `"game capture: detector reported hold broken"`, where `N` is the detector's own raw count at save time — never a player name or identity, per the fixture format's privacy rule and `fixtures/poses/README.md`.
- **Validation before download**: the in-memory `Fixture` object is passed through the existing `serializeFixture` (no reimplementation), and before offering the download, `parseFixture(serializeFixture(fixture))` is round-tripped and checked `.ok` as a cheap internal sanity check (catches a capture-buffer bug before it reaches disk); on failure the capture is discarded with a console warning (dev-only, never shown to a player since this whole module is DEV-gated).
- **File name**: `<move>-standing-<side-or-'none'>-game-<timestamp>.json`, e.g. `vrikshasana-standing-left-game-20260214T073012.json`. One file is downloaded per move (via a Blob + `<a download>`, no network request), including skipped moves.
- **Privacy**: capture buffers hold only the same `PoseFrame` landmark numbers the pose adapter already produces; nothing is uploaded; `notes` never contains a name, matching `privacy.md` and the detector's own fixture rule.

## Dev-Only Fixture Replay Source

Already specified under **Pose Source Abstraction** (`FixtureReplayPoseSource`). Playback speed defaults to `1` (real-time, matching recorded inter-frame deltas); the dev UI exposes a `speed` select (`0.5`, `1`, `2`, `4`) for faster manual testing of a full session without a person in front of the camera.

## Render-State Interface and Placeholder Art Strategy

```pascal
INTERFACE RenderState
  phase: 'title' | 'notice' | 'modeChoice' | 'cameraSetup' | 'framing' | 'calibrating'
       | 'move' | 'breath' | 'dawn'
  story: StoryState               // sunHeight, ghosts, phase
  activeMove?: { moveId, side?, progressFraction: number, subState: 'intro'|'getReady'|'recalibrating'|'playing'|'hinted'|'done' }
  hint?: { kind: GuidanceKind, text: string }
  streak?: { days: number }
END STRUCTURE
```

- `SessionController` recomputes one `RenderState` object per tick/event and pushes it to **both** the Phaser scene (`PulariScene.applyRenderState(state)`) and the HTML overlay controller (`src/ui/overlayController.ts`'s `render(state)`), so the two layers never read from each other, only from this one object. This is the seam a future art pass swaps behind: Phaser draws whatever `story`/`activeMove` says using an **asset manifest keyed by id** (`src/game/assets/manifest.ts`, e.g. `{ 'ghost.yakshi': 'placeholder-rect', 'sun': 'placeholder-circle', ... }`), and today every manifest entry maps to a **placeholder-drawing module** (`src/game/assets/placeholders.ts`) that draws a labelled `Phaser.GameObjects.Graphics` shape (circle for the sun, rectangles for ghosts/tharavad, a simple ellipse for the lamp) instead of a sprite. Swapping in real art later means replacing `placeholders.ts`'s renderer for a given manifest key with a sprite loader — no change to `SessionController`, `RenderState`, or the scene's per-id draw calls.
- HTML overlay screens (`src/ui/`, one controller per screen, shown/hidden by `phase`):
  1. **Notice** — safety + privacy text (exact strings in Requirements).
  2. **ModeChoice** — Camera / Keyboard buttons, plus the "offer keyboard" variant shown after camera denial or 3 failed calibrations.
  3. **IntroCard** — name, instruction, gentler option, "I'm ready" button.
  4. **HintBanner** — persistent small banner area, shows `hint.text` when present, always coexists with the Skip button (never a modal that blocks it).
  5. **MoveHud** — rep count / hold fill readout (numeric + described in text for screen readers), Skip button, and (for balance/sided holds) a "Use a chair or wall" toggle that sets `supportAid`.
  6. **Dawn** — "Dawn has come to the tharavad", streak days, "Come back tomorrow", "Continue" button back to Title.
- All interactive controls (Skip, mode choice, "I'm ready", chair/wall toggle, Continue) are real HTML `<button>` elements, not Phaser-drawn hit areas, for keyboard/screen-reader accessibility and because large, high-contrast text is far simpler to guarantee in HTML/CSS than in a canvas.

## Accessibility and Readability Rules

Read from about 2 m (standing play distance):

- Headline text (move names, dawn message): minimum 64 px at a 1080p viewport height, scaled with `clamp()`/viewport units so it stays proportionally large on other sizes (`font-size: clamp(40px, 6vh, 96px)`).
- Body text (instructions, hints, counts): minimum 32 px at 1080p (`font-size: clamp(22px, 3.2vh, 48px)`).
- No text anywhere below 22 px at any viewport size (absolute floor, for small windows/judge laptops).
- Contrast ratio ≥ 7:1 (WCAG AAA) between text and its background for all overlay text, verified by picking overlay background/text colour pairs from a fixed palette table in `src/ui/theme.ts` with ratios computed and asserted by a unit test (`tests/unit/theme.test.ts`) using the standard relative-luminance formula.
- Layout: overlays use a single centred column, max text line length ~40 characters (readable at a glance from across a room), generous padding, and the Skip/mode buttons are always in the same screen corner across screens so a player never has to search for them.

## Error Handling

| Situation | Behaviour |
|---|---|
| Camera permission denied | `PoseSourceError {kind:'camera-denied'}` → show "No camera access — you can still play with the keyboard." → `ModeChoice` with Keyboard highlighted. |
| Model load failed (`.task` or WASM 404/parse error) | `PoseSourceError {kind:'model-load-failed', file}` → same keyboard offer; file name logged to console only (dev diagnosis), never shown to the player. |
| Camera revoked mid-session | Treated as a late `camera-denied`; progress preserved, `InputSource`/`PoseSource` swapped to keyboard, current move resumes at `Playing`. |
| Calibration fails 1–2 times (initial) | Retry prompt, same screen, `failCount` increments. |
| Calibration fails 3 times (initial) | Offer keyboard mode (`ModeChoice`), `failCount` resets on return. |
| Per-move recalibration fails (any of 3 attempts) | Silent retry (see O1); after 3, continue the move with the previous profile and a soft hint. |
| Gating guidance active during a move | Move timers paused; hint shown; Skip remains available. |
| No progress for 45 s | Gentle offer of the gentler option or Skip; no penalty text; timer only runs while not already gated by guidance. |
| `localStorage` write fails (streak) | Session completes normally; in-memory streak shown once; persistence silently skipped. |
| Corrupt/hostile streak record in storage | Treated as absent; streak restarts at 1 on this finish. |
| Fixture capture round-trip fails (DEV only) | Capture discarded, console warning, no player-visible effect (feature is DEV-gated). |

## Testing Strategy

### Unit tests (`src/session/**/*.test.ts`, `src/game/**/*.test.ts` where feasible without a real canvas)

- Routine table shape (all 9 moves present, order fixed, weights sum to 28, sided holds have exactly 2 sides).
- `sunProgress` on specific sequences (one example per phase boundary).
- `shouldOfferKeyboard` threshold (`failCount` 0,1,2 → false; 3 → true).
- Streak: same-day no-op, consecutive-day increment, one-day-gap restart, invalid/corrupt record rejected, future-dated record rejected, DST-adjacent dates (a session the night before a "spring forward" and the morning after still count as consecutive local days).
- Per-side rep capping: a third same-side rep before the other side reaches its cap does not complete the move, and does not get lost from the displayed count.
- `RenderState` contrast table assertions (`theme.test.ts`).
- Keyboard hold grace: release within grace resumes; release past grace resets to seeking.

### Property-based tests (fast-check 4.11.0, Vitest `tests/properties/` project, 100+ iterations, `tests: Feature: game-session, Property N` tag)

Exactly four **required** properties (P1–P4), matching the user's mandate. Generators described per property; everything else is explicitly optional.

- **(Required) Property 1 — Every path reaches dawn.**
  Generator: a random finite sequence of `{complete, skip}` inputs applied to each pending move/phase item in turn (never more inputs than items remain), i.e. generate a random interleaving where every item eventually receives exactly one terminal input. Drive the pure `SessionMachine` (no detector, no DOM) with that sequence. Assert the final state is `Dawn`.
- **(Required) Property 2 — Sun progress is monotone and ends at 1.**
  Generator: same random complete/skip sequence as P1. Sample `sunProgress` after every transition. Assert the sampled sequence is non-decreasing and the last sample equals 1.
- **(Required) Property 3 — Sided moves are always left then right.**
  Generator: random valid input sequences restricted to the four sided items (`ashva-vadivu`, `kalari-leg-swing`, `side-dodge`, `virabhadrasana-ii`, `vrikshasana`... note the first three are per-rep alternating, the latter two are per-hold sequential). Assert that for `virabhadrasana-ii` and `vrikshasana` the machine never requests/accepts a `right`-side hold start before the `left` side for that move has reached `Done`; assert that for the per-rep alternating moves, the *first* accepted progress-capped side in a session is always `left` (the fixed starting side), i.e. the "next expected side" hint/target always begins at `left`.
- **(Required) Property 4 — Streak rules across midnight and missed days.**
  Generator: random sequences of `(dateOffsetDays: integer, sameDayRepeat: boolean)` pairs applied via a fake `Clock`, including offsets that straddle a generated DST transition date. Assert: consecutive-day offsets (+1) increment `currentStreak` by exactly 1; a `sameDayRepeat` second call on the same local date leaves `currentStreak` unchanged; any offset ≥ 2 days resets `currentStreak` to 1; the resulting record always round-trips through `parseStreakRecord`.

Optional property tests (marked optional; may be added during implementation, not required for sign-off):

- *(Optional)* Property 5 — Detector `rep-completed`/`hold-complete` events for a given move never decrease the move's displayed progress fraction (regression guard on the detector-bridge mapping, using a model of the detector rather than the real one).
- *(Optional)* Property 6 — Keyboard-mode hold grace is a faithful mirror of the camera-mode grace constant (same numeric threshold used in both code paths).
- *(Optional)* Property 7 — Fixture round-trip for dev capture: for any generated in-buffer capture, `parseFixture(serializeFixture(fixture)).ok === true` and the parsed fixture is deep-equal to the input (this duplicates detector-level round-trip coverage but guards the game's fixture-building code specifically).

### Scene/overlay tests (minimal, example-based)

- `PulariScene`/`overlayController` are tested by constructing them against a **fake `RenderState`** and asserting the resulting DOM/Phaser-object structure for one representative state per screen (title, notice, intro card, hint banner visible, dawn) — not a full Phaser headless run, since Phaser's own rendering is out of scope to test; only "does this `RenderState` produce the right DOM nodes / Phaser object properties" is asserted, using `document` in the overlay tests (Vitest `environment: 'jsdom'` for `src/ui/**/*.test.ts` only — **Open Issue O3**) and a minimal mock of the Phaser `Graphics`/`Text` API surface for `src/game/**/*.test.ts`.

### Build test

- `tests/build/no-dev-code.test.ts`: runs after a `vite build` (invoked by the test itself via Vitest's child-process or a pre-step documented in the test file's comment) and asserts the `__PULARI_DEV_MARKER__` string is absent from every file under `dist/`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — a formal statement about what the system should do.*

### Property 1: Every path reaches dawn

**Required.** For any sequence of complete/skip inputs that eventually resolves every move and phase item exactly once, the session state machine reaches the `Dawn` state.

**Validates: Flow bullet (title → notice → mode choice → phases → dawn)**

### Property 2: Sun progress never decreases and ends at 1

**Required.** For any sequence of complete/skip inputs that eventually resolves every move and phase item exactly once, the sampled `sunProgress` values after each transition form a non-decreasing sequence whose final value is 1.

**Validates: Progress-and-story bullet (sun height never goes down, reaches full dawn)**

### Property 3: Sided moves always proceed left then right

**Required.** For any valid sequence of inputs to a sided move (`virabhadrasana-ii`, `vrikshasana`, and the per-rep alternating moves `ashva-vadivu`, `kalari-leg-swing`, `side-dodge`), the left side is always the first side offered or accepted, and for the two sequential-hold moves the right side's hold is never started before the left side's hold has completed.

**Validates: Phase 2 bullet (Virabhadrasana II and Vrikshasana left then right); per-move bullet (per-side rep mapping and alternating)**

### Property 4: Streak rules hold across midnight and missed days

**Required.** For any sequence of session-finish events separated by generated day offsets (including offsets that straddle a DST transition), a same local-day repeat leaves the streak unchanged, a one-day gap increments the streak by exactly 1, and a gap of two or more days resets the streak to 1; every resulting stored record is valid per `parseStreakRecord`.

**Validates: Progress-and-story bullet (streak in localStorage, consecutive local calendar days, missed day restarts at 1)**

### Property 5: Detector progress never regresses displayed progress

**Optional.** For any sequence of `rep-completed`/`hold-progress` events for one move, the mapped on-screen progress fraction for that move is non-decreasing until a `hold-broken` event, which is the only event allowed to reduce it.

**Validates: Per-move bullet (live feedback: rep count toward target, or the hold timer filling)**

### Property 6: Keyboard hold grace matches camera hold grace

**Optional.** For any hold move and any support-aid setting, the keyboard-mode grace window used before resetting an interrupted hold equals the numeric constant used for the same move/support-aid combination in the detector-bridge mapping.

**Validates: Keyboard-mode bullet (hold timer pauses with the same grace/no-shame rule)**

### Property 7: Dev capture fixtures round-trip

**Optional.** For any generated in-buffer capture built by the dev capture module, serializing then parsing the fixture succeeds and yields a value deep-equal to the input.

**Validates: Dev-only bullet (fixture capture switch, Fixture v1 format)**

## Dependency and Package Changes

- Add `phaser` at exactly `3.90.0` (no `^`/`~`) to `dependencies` in `package.json`.
- No other new dependencies. fast-check 4.11.0 is already pinned (devDependencies) and reused for the property tests above.
- `vite.config.ts`: no change required to run Phaser (it has no special bundler needs at this pin); if a dev-only chunk warning appears for `src/dev/*`, address it with `build.rollupOptions` chunking only if actually hit during implementation (not assumed here).
- `eslint.config.js`: add the `src/session/**/*.ts` restricted-imports/globals block described above.
- `.gitignore`: add `.vitest/` (Vitest 5.1.1's local cache/temp directory), keeping `fixtures/video/` and never adding `.kiro/`. *(This edit is made now, as part of this spec's housekeeping — see below.)*

## Open Issues and Assumptions

These are the places where the feature description left a choice open, or where this design made an interpretation. Each is the kind of question that would otherwise have been asked of the user.

- **O1 — Per-move recalibration failure policy.** Resolved as: silent retry up to 3 attempts, not counted toward the 3-strikes keyboard offer, falling back to the previous profile after 3 failures. Alternative considered: counting per-move failures toward the same `failCount` as initial calibration. Rejected because it would let a single flaky mid-session moment accidentally force a player to keyboard mode after they already proved camera mode works once.
- **O2 — Hold target source of truth.** The design fixes every hold's `targetMs` at 10000 (10 s) from the routine table and always passes it explicitly to `startHold`/capture, rather than relying on the detector's own `hold.targetMs` defaults (which are also 10 s per `HOLD_TARGET_DEFAULT_MS` today, but the game should not depend on that constant staying in sync). **Open question for the user**: should the gentler option also shorten the hold target (e.g. 7 s) rather than only setting `supportAid`? This design currently assumes gentler affects *support*, not *duration*, to keep "never push for depth" framed as stability support rather than a shorter workout — but a shorter option may be friendlier for very deconditioned players. Flagged for product review.
- **O3 — Test environment split.** `vite.config.ts`'s current Vitest `projects` array has `unit` and `properties` projects, both `environment: 'node'`. This design needs `environment: 'jsdom'` for `src/ui/**/*.test.ts` DOM-assertion tests. Proposed approach: add a third project `ui` scoped to `src/ui/**/*.test.ts` with `environment: 'jsdom'`, leaving `unit`/`properties` on `node`. This requires adding `jsdom` as a new pinned devDependency (not yet installed) — **flagged**, since the instructions say "nothing else" for dependency changes; the user should confirm whether `jsdom` is acceptable or whether overlay DOM tests should instead use minimal hand-rolled DOM stubs to avoid the new dependency.
- **O4 — Keyboard "next expected side" when both sides are already satisfied early.** If a player somehow drives one side's count past its cap very quickly (keyboard: rapid Space taps) while the detector/keyboard source keeps emitting progress, the design (Per-side rep target mapping) keeps accepting and displaying every rep but never grants credit for capped sides. Confirmed as intended ("ignored for the target, still shown"); flagged here only because the user's prompt asked the design to "state" this explicitly — done.
- **O5 — Breath phase input.** Breath is "timer only, no pose detection" per the product steering. This design assumes the detector/pose source is fully stopped (or at least not actively gating) during Breath, and Skip is still available (consistent with "a Skip control on every move" — Breath is treated as a move-like item for this purpose, with its own Skip, even though it is not in the routine table's move list). Confirmed assumption, not asked of the user.
- **O6 — Gentler option persistence.** Whether choosing "gentler" (or the chair/wall toggle) for one move carries forward as a default for later moves in the same session, or must be chosen fresh per move, is left as a per-move, non-persisted choice in this design (simplest, no hidden state). Flagged as a product question: a returning player who always needs the chair might prefer it to stick for the session or even persist like the streak.
- **O7 — Dawn screen's exact "today's streak" number.** Uses the streak value *after* `recordSessionFinished` is applied for this run (so a first-ever finish shows "1", not "0"). Assumed obviously correct from the product brief's wording ("today's streak"); not re-confirmed with the user.
- **O8 — Chair/wall UI affordance.** The design offers the chair/wall choice as a toggle shown alongside the Move HUD for Virabhadrasana II and Vrikshasana specifically (the two balance/sided holds named in the safety steering), not as a global settings toggle. Matches "balance poses always offer chair or wall" literally; flagged only to confirm scope (not, e.g., Ashva vadivu, which is a lunge not formally a balance pose in the steering list).

## Requirements Traceability

This maps the user's feature bullets to the design sections above, since `requirements.md` will be derived from this design next.

| Feature bullet (abbreviated) | Design section(s) |
|---|---|
| Flow: title → notice → mode choice → camera/calibration → 3 phases → dawn | Session State Machine (top-level diagram) |
| Safety/privacy notice text and timing | Session State Machine (`Notice` state); Render-State → HTML overlay screens (`Notice`) |
| Camera ask after notice, denial → keyboard, framing via guidance | Session State Machine (`CameraSetup`, `Framing`); Pose Source Abstraction and Lifecycle; Error Handling |
| Calibration prompt, palms-together break, 3-failure keyboard offer | Session State Machine (Calibration sub-machine); Error Handling |
| Phase 1 Kalari moves and counts | Routine Data (table rows 1–4) |
| Phase 2 Yoga moves, sides, 10 s holds | Routine Data (table rows 5–9); Detector Bridge (sided hold calls) |
| Phase 3 Breath ~60 s guided, timer only | Routine Data (Breath row); Open Issue O5 |
| Dawn screen text, streak, back to title | Render-State → HTML overlay screens (`Dawn`); Streak Storage |
| Per-move intro card text, gentler option | Routine Data → Intro card text |
| Get-ready recalibration before each move, side-dodge centre | Session State Machine (per-move sub-machine); Detector Bridge → Per-move recalibration (Open Issue O1) |
| Live feedback: rep count / hold fill | Render-State and Placeholder Art Strategy (`activeMove.progressFraction`); Detector Bridge (mapping table) |
| Skip always available, no penalty; 45 s gentle offer; never shame | Session State Machine (per-move sub-machine guards); Render-State (`MoveHud`); Error Handling |
| Detector guidance → friendly hint; pause timers while out of view | Detector Bridge (guidance → hint table); Session State Machine (per-move sub-machine, `Hinted`) |
| Detector only counts; game owns targets/sides/order; `tick(now)` every frame | Architecture (dependency rules); Detector Bridge (per-move detector calls) |
| Per-side rep mapping, third-rep behaviour, alternating meaning | Detector Bridge → Per-side rep target mapping |
| Hold `startHold`, `targetMs`, `supportAid`, grace, chair/wall offer | Detector Bridge (per-move detector calls); Open Issue O2; Open Issue O8 |
| Sun progress = monotone weighted completion, never decreases | Progress Function (Sun Height) |
| Kalari ghosts driven back by reps; Yoga ghosts fade with holds | Story / Ghost Model |
| Streak: local calendar days, same-day dedup, gap restarts at 1 | Streak Storage |
| Keyboard mode: Space reps/holds, S skip, same screens/routine | Input Abstraction and Keyboard Mode |
| Dev fixture capture switch, buffer, fields, file naming, privacy | Dev-Only Fixture Capture |
| Dev fixture-replay pose source, selection, speed | Dev-Only Fixture Replay Source; Pose Source Abstraction |
| `src/session` pure, ESLint boundary, allowed imports | Architecture (dependency rules, ESLint boundary) |
| Required properties P1–P4; others optional | Testing Strategy; Correctness Properties |
| Phaser vs HTML split; SessionController; pose lifecycle; render loop; existing adapter wiring; entry boot | Architecture (diagram); Detector Bridge; Pose Source Abstraction and Lifecycle; Render-State and Placeholder Art Strategy |
| Readability: large type, high contrast, minimum sizes | Accessibility and Readability Rules |
| `.vitest/` gitignore housekeeping | Dependency and Package Changes |
