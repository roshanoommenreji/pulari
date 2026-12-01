# Implementation Plan: Game Session

## Overview

The plan is a vertical slice. Phase 1 adds the scaffold (pinned Phaser, ESLint boundaries, housekeeping, the game entry). Phase 2 builds the pure session core in `src/session/` with its unit tests and the four required property tests (P1 to P4). Phase 3 adds the keyboard-mode input and controller, the HTML overlays and the Phaser placeholder scene, so the whole routine is playable end to end without a camera. A checkpoint follows. Phase 4 adds the camera bridge (pose source, detector bridge with the exact call order, camera lifecycle and errors). Phase 5 follows at once with the dev-only fixture replay source, so the bridge is first tested by replaying the committed fixtures (task 9.5), then wired into the boot sequence (9.6) and checked on a real webcam (9.7, the only step that needs the user). The camera-bridge checkpoint (task 8) comes after that. Phase 6 adds the production build test and the readability checks. A Stop control (Requirement 27) is added to the machine (3.17) and to the controller, keyboard source and overlay (5.7).

**Order note.** The tasks 9.1 to 9.7 run before task 8 (the camera-bridge checkpoint). The task numbers are kept stable, so task 8 sits after task 9 in this file and in the dependency graph. The waves, not the numbers, give the order.

**Which tasks need the user.** Only task 9.7 (real webcam check). The orchestrator stops there and asks the user to run the game on a webcam. Every other task is automated or a check by the agent.

Language: TypeScript (strict), as given in the design. Follow the steering files in `.kiro/steering/` (product, tech, structure, safety, privacy, culture, workflow). `src/detector/` is not changed by any task. `docs/kiro-log.md` is appended by a post-task hook; tasks do not edit it themselves.

Every task and every checkpoint ends the same way, per `workflow.md`, and this is not repeated in each task: run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`; commit only if all four pass (test counts in the commit message); stage only intended files after `git status`; push to `origin main`; check CI with `gh run watch` and fix a failure before the next task. A spec change comes before the code that needs it.

Before writing code against Vite, Vitest, fast-check, ESLint or `@mediapipe/tasks-vision`, check the API for the pinned version with the Context7 MCP server. Do the same for Phaser 3.90.0 (Scene, Scale, Graphics) before task 5.5. Every new player-facing string lives in `src/session/texts.ts`, so a later change to a wording-W text (decided by the user, default kept; see `design.md` "Analysis decisions" D4) is a one-file change.

Test file convention: each property test lives in its own file `tests/properties/pNN-<slug>.test.ts` and starts with the tag comment `Feature: game-session, Property N: <title>`. Unit tests sit next to the code (`src/**/*.test.ts`) or in `tests/` for cross-folder tests. The Property 1 and 2 generators advance the fake clock by at least 400 ms (the Input_Guard) between player inputs.

## Tasks

- [x] 1. Phase 1: Scaffold and housekeeping
  - [x] 1.1 Add Phaser 3.90.0 pinned and the dependency test
    - Run `npm install --save-exact phaser@3.90.0` (the version exists on npm, checked). Commit the lockfile. Confirm `package.json` has no `^` or `~` for `phaser` and no other new dependency (no `jsdom`). Confirm `.gitignore` lists `.vitest/` and `fixtures/video/` and not `.kiro/`.
    - Tests added: `tests/hygiene/deps.test.ts` (phaser exactly `3.90.0`, no other dependency beyond the allowed list, no `jsdom`, `.gitignore` entries).
    - _Requirements: 25.1, 25.2, 25.3_

  - [x] 1.2 Add the ESLint boundary blocks and the boundary test
    - In `eslint.config.js` add the blocks for `src/session/**/*.ts`, `src/ui/**/*.ts` and `src/game/**/*.ts` from the design ("ESLint boundary"). Confirm `allowTypeImports` of `@typescript-eslint/no-restricted-imports` against typescript-eslint 8.73.0 by adding a failing value import and checking that lint rejects it; then remove the probe.
    - Tests added: `tests/lint/boundaries.test.ts` using the ESLint Node API `lintText` with a `filePath` in each folder (DOM, Phaser, `src/game`, detector value import, `localStorage` in `src/session` fail; detector `import type` passes; Phaser in `src/ui` fails; static `src/dev` import in `src/game` fails).
    - _Requirements: 23.1, 23.2, 23.8, 26.13_

  - [x] 1.3 Add the repository hygiene test
    - `tests/hygiene/files.test.ts` scans every tracked text file (`git ls-files`; binary files and `node_modules`, `dist`, `public/mediapipe/wasm`, `fixtures/video`, `.vitest` skipped) for a byte order mark, an email address, a Windows user path (drive letter, `\Users\`, a real name), an issue-tracker link and an account identifier. Build the search patterns from fragments so the test file does not match itself. The rule text `C:\Users\...` is not matched because `...` is not a name; there is no allow-list.
    - Tests added: the hygiene test itself.
    - _Requirements: 25.4, 25.7, 26.13_

  - [x] 1.4 Create the game entry and the dev gating hook
    - Replace the empty `#app` page with a module entry `src/main.ts` that only boots a placeholder (no Phaser game yet) and add `src/vite-env.d.ts` for `import.meta.env`. Keep `index.html` free of external links. In `vite.config.ts` keep `index.html` as the only build input; add nothing for `src/dev` unless a build warning appears.
    - Tests added: none new; `npm run typecheck` and `npm run build` pass.
    - _Requirements: 22.1, 25.5, 25.6_

- [x] 2. Checkpoint - scaffold
  - Ensure all tests pass, ask the user if questions arise. Report that `src/detector/` is unchanged (`git diff --stat src/detector` is empty).

- [x] 3. Phase 2: Pure session core in `src/session/`
  - [x] 3.1 Create types, constants and the routine table
    - `src/session/types.ts` (`SessionState`, `ActiveMoveState` including `holdBaseMs` and `ghostFillHighWater`, `SessionInput` including `shiftTime` and `cameraLost`), `constants.ts` (`INTRO_AUTO_MS` 8000, `GET_READY_MS` 2500, `CALIBRATION_RETRY_MS` 3000, `NO_PROGRESS_MS` 45000, `AUTO_SKIP_MS` 10000, `BREATH_MS` 60000, `INPUT_GUARD_MS` 400, keyboard grace 800 and 1500), `routine.ts` (frozen table, `targetsFor(move, gentler)`, `TOTAL_WEIGHT` derived from the table). Import detector types with `import type` only.
    - Tests added: `routine.test.ts` (nine Moves in order, normal and gentler targets, sided hold sides, Weights sum to 26, `targetsFor` for gentler on and off, gentler never above normal, hold `targetMs` whole and at least 1000, side meanings).
    - _Requirements: 7.1, 7.2, 7.3, 7.11, 8.1, 8.3, 8.13, 10.14_

  - [ ]* 3.2 Write property test for gentler targets
    - **Property 9: Gentler targets never exceed normal targets**
    - **Validates: Requirements 8.1, 8.3**

  - [x] 3.3 Implement `progress.ts` and `calibrationPolicy.ts`
    - `sunProgress(state)` = credited Weight divided by 26 limited to 0..1; `shouldOfferKeyboard(failCount)`.
    - Tests added: `progress.test.ts` (examples at each phase boundary, clamp, a sided hold credits half then the rest), `calibrationPolicy.test.ts` (counts 0, 1, 2 false; 3 true).
    - _Requirements: 15.1, 15.3, 6.5_

  - [x] 3.4 Create `texts.ts` and its text-rule tests
    - Every player-facing string: notice lines, mode choice, camera setup, intro instruction lines and gentler lines for the nine Moves, target lines, hints, offers, breath, dawn, title. Add the named constants `STOP_LABEL` ("Stop") and `REST_WELL` ("Rest well. Come back when you're ready."). Use the names from `culture.md`. No sentence says a smaller movement counts.
    - Tests added: `texts.test.ts` (exact instruction and gentler lines, quoted numbers equal `targetsFor`, the denylist test on intro cards and on the `keep-feet-grounded`, `foot-near-knee` and side hints, exact notice and hint strings, culture names, Vrikshasana "calf or inner thigh" and "never on the knee", `REST_WELL` and `STOP_LABEL` pass the denylist and the no-shame checks, the notice text is unchanged).
    - _Requirements: 27.11, 27.12, 2.1, 2.2, 2.3, 2.4, 2.5, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.13, 9.14, 9.16, 9.17, 14.1, 14.2, 14.3, 14.4, 14.5, 26.6_

  - [x] 3.5 Implement the streak logic
    - `src/session/streak.ts`: `DateClock`, `StreakStore`, `localDateString` (local calendar), `parseStreakRecord` (invalid JSON, wrong version, bad date, non-integer or out-of-range streak, future date give undefined), `recordSessionFinished` with calendar arithmetic for yesterday.
    - Tests added: `streak.test.ts` (same day, next day, gap, corrupt and hostile records, invalid JSON, future date, key `pulari.streak.v1`, DST-adjacent dates, local-not-UTC date, no reference to `localStorage`).
    - _Requirements: 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 18.9, 18.10_

  - [x] 3.6 Write property test for streak rules (required)
    - **Property 4: Streak rules hold across midnight and missed days**
    - Fast-check, at least 100 runs, generated day offsets including DST dates, fake `DateClock`.
    - **Validates: Requirements 18.6, 18.7, 18.8, 18.11**

  - [x] 3.7 Implement the machine core: flow, guard and calibration
    - `src/session/sessionMachine.ts`: `dispatch(input, nowMs)` for title, notice, mode choice, camera setup, framing, calibrating, the move phases entry, Breath and dawn; invalid inputs ignored; Input_Guard; Continue resets the session; failCount rules with the 3000 ms retry deadline and the keyboard offer; `cameraLost` before the routine returns to mode choice.
    - Tests added: `sessionMachine.flow.test.ts` (phase order for both modes, Continue returns to title and resets flags, guard ignores a doubled press for 400 ms and not after, invalid inputs ignored, notice before mode choice, failure counts and offer, no timer while the offer is shown, failCount reset on return to mode choice).
    - _Requirements: 1.1, 1.2, 1.3, 1.7, 1.8, 1.9, 1.11, 2.6, 2.7, 3.2, 3.3, 3.5, 3.6, 4.7, 5.1, 5.3, 5.4, 5.5, 6.2, 6.3, 6.4, 6.6, 10.17, 10.21_

  - [x] 3.8 Implement the per-move sub-machine and timers
    - In `sessionMachine.ts`: intro, get-ready, recalibrating (3 attempts, back to get-ready, fall back to previous profile), playing, hinted, offer, auto-skip, gating pause and resume, `shiftTime`, `cameraLost` per sub-step, Skip at any step.
    - Tests added: `sessionMachine.timers.test.ts` with a fake `nowMs` for every timer in Requirement 10 (8000, 2500, 3000, 45000, 10000, 60000), I'm-ready cancels the deadline, intro not paused by guidance, offer cancelled by progress, gating or Gentler, deadline moved by the gated time, non-gating guidance leaves timers running, entering playing while gated, `shiftTime`, one transition per tick, auto-skip equals Skip, camera loss per sub-step keeps counts.
    - _Requirements: 4.4, 4.8, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.12, 10.13, 10.14, 10.15, 10.18, 10.21, 10.22, 11.3, 13.2, 14.7, 14.9, 26.3, 26.12_

  - [x] 3.9 Implement reps, holds, sides, gentler, support aid, credit and ghosts
    - In `sessionMachine.ts`: `repProgress` and `holdProgress` and `holdDone` handling with per-side caps, the prompted side, "Now the other side." and "Now the right side." hints, duplicate `holdDone` ignored, Gentler (sticky, mid-move completion, `holdBaseMs` kept, no-op when already on), Support_Aid toggle (balance Moves only, not set by Gentler), Weight credit (half for the first hold side, remainder on skip, Breath), ghost presence (0.05 per Kalari rep, round-robin; 0.1 times fill rise above the high-water mark; never rises; zero at dawn), streak not touched by Skip.
    - Tests added: `sessionMachine.moves.test.ts` (over-cap rep kept for display and not credited, either open side accepted, left prompted first, sided hold order, gentler mid-rep and mid-hold, support aid rules, credit equals for skip and complete, weight never decreases, ghosts never rise, hold-broken resets fill without failure text).
    - _Requirements: 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.12, 7.13, 8.4, 8.5, 8.6, 8.7, 8.10, 8.11, 8.12, 8.14, 8.15, 12.4, 13.3, 13.5, 15.2, 15.3, 15.4, 16.2, 16.3, 16.7_

  - [x] 3.10 Write property test for every path reaching dawn (required)
    - **Property 1: Every path reaches dawn**
    - Create the shared generator `tests/generators/session.ts` (items resolved by complete, manual skip or auto-skip, with random Gentler, Support_Aid and ticks, at least 400 ms between player inputs). The generator's alphabet is complete, skip, setGentler, setSupportAid and tick only; it never produces `stop` (tested in 3.17). At least 100 runs.
    - **Validates: Requirements 1.1, 1.2, 1.6, 26.14**

  - [x] 3.11 Write property test for sun progress (required)
    - **Property 2: Sun progress never decreases and ends at 1**
    - Uses the shared generator, samples `sunProgress` after every transition.
    - **Validates: Requirements 15.2, 15.5**

  - [x] 3.12 Write property test for sided Moves (required)
    - **Property 3: Sided moves are prompted left first**
    - Generator of valid input sequences for the five sided items. Asserts the prompted side starts left, the right hold never starts before the left hold completed.
    - **Validates: Requirements 7.4, 7.9, 7.10**

  - [ ]* 3.13 Write property test for progress cancelling auto-skip
    - **Property 8: Progress cancels a pending auto-skip**
    - **Validates: Requirements 10.10**

  - [x] 3.14 Implement `renderState.ts`
    - The `RenderState`, `MoveRender` and story types and the pure `toRenderState(state, nowMs)`: screen, countdown seconds (ceil), reps, per-side counts, hold fill (`holdBaseMs` plus detector time), hint choice by priority, story with sun height and three ghosts, streak days.
    - Tests added: `renderState.test.ts` (screen for every phase, countdown rounding, fill fraction, hint priority order, three ghosts with presence 0..1, all zero at dawn, purity: same input gives equal output).
    - _Requirements: 12.3, 14.6, 14.10, 14.11, 16.1, 16.4, 23.3, 23.4_

  - [x] 3.15 Implement `viewModel.ts`
    - Pure `toViewModel(render)` giving exactly one visible screen with headline, lines, buttons (`pressed` and `emphasised` flags), countdown, hint, hud and `skipVisible`. No DOM imports.
    - Tests added: `viewModel.test.ts` (one case per screen: title, notice, mode choice and keyboard-offer variants with the exact texts, camera setup, framing and calibrating with the keyboard button, intro cards for all nine Moves, get-ready and recalibrating line, hint banner, hud with "2 of 5", per-side counts and screen-reader text, offer with "No rush." and "Moving on in N s" and the buttons, Gentler pressed on the intro and omitted in the offer, chair or wall toggle only on the two balance Moves and on every sub-step, breath, dawn with "Streak: 1 day" and "Streak: 2 days", Skip on every Move and in Breath, no hint on breath and dawn).
    - _Requirements: 1.4, 1.10, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.4, 4.2, 4.3, 4.8, 4.10, 5.2, 5.5, 6.1, 6.7, 8.8, 8.9, 8.16, 9.1, 10.1, 10.6, 10.8, 10.19, 11.4, 11.9, 12.1, 12.2, 12.5, 13.1, 13.6, 17.2, 17.7, 18.1, 18.13, 26.4_

  - [ ]* 3.16 Write property test for progress mapping
    - **Property 5: Detector progress never regresses displayed progress**
    - **Validates: Requirements 12.6**

  - [x] 3.17 Implement the Stop input in the machine, the render state and the view model
    - Add `{kind: 'stop'}` to `SessionInput` and `stoppedNotice` to `SessionState` (design "Session State Machine", Stop). `stop` is valid on notice, mode choice, camera setup, framing, calibrating, every Move step and breath; it enters `title` at once with `stoppedNotice` true and resets the session as Continue does (flags, weight, failCount, mode, active Move, deadlines, sun 0, ghosts 1). It is ignored on title and dawn and is not in the Input_Guard list. `startSession` clears `stoppedNotice`. Add `stopVisible` and `stoppedNotice` to `RenderState` and `stopVisible`, the "Stop" button (`STOP_LABEL`, action `stop`) and the `REST_WELL` line on the title to the view model. Add `'stop'` to `UiAction`.
    - Tests added: `sessionMachine.stop.test.ts` (Stop from every Stop_Screen and every Move step gives title with the flag and a full reset; works inside the first 400 ms; ignored on title and dawn; `startSession` clears the flag; no credited weight carried over) and additions to `viewModel.test.ts` (`stopVisible` and the Stop button on every Stop_Screen, none on title and dawn, `REST_WELL` only while the flag is true, "Begin" still present).
    - _Requirements: 27.1, 27.2, 27.3, 27.4, 27.5, 27.8, 1.8, 26.15_

- [x] 4. Checkpoint - session core
  - Ensure all tests pass, ask the user if questions arise. Report the four required property tests (P1 to P4), the Stop tests (3.17) and the test counts.

- [x] 5. Phase 3: Keyboard-mode vertical slice (playable without a camera)
  - [x] 5.1 Implement the clock, the streak store adapter and the KeyboardInputSource
    - `src/game/clock.ts` (`MsClock` over `performance.now()`), `src/game/streakStore.ts` (`localStorage` adapter that catches read and write errors), `src/game/input/keyboardInputSource.ts` (Space rep once per press, Space hold with 800 ms and 1500 ms grace, S, G, C, Enter; ignores `repeat`; releases every key on Move or screen change, blur and hidden; `preventDefault`). The event target is injected.
    - Tests added: `keyboardInputSource.test.ts` and `streakStore.test.ts` (rep once per press, repeat ignored, hold accrual and grace and resume, held Space needs a new press after a screen change, `preventDefault` called, store returns null when `localStorage` throws, write failure swallowed).
    - _Requirements: 18.12, 18.14, 19.1, 19.2, 19.3, 19.6, 19.7, 19.8, 19.9, 19.10, 23.6, 26.11_

  - [ ]* 5.2 Write property test for keyboard hold grace
    - **Property 6: Keyboard hold grace matches camera hold grace**
    - Compares the session constants with `DEFAULT_THRESHOLDS.hold.graceMs` and `supportedGraceMs`.
    - **Validates: Requirements 19.3, 19.4**

  - [x] 5.3 Implement the SessionController in keyboard mode
    - `src/game/sessionController.ts`: owns the machine, the clock and the input source; `update()` processes input events, then dispatches `tick`; publishes `RenderState` to subscribers; records the streak once on the transition into dawn; `visibilitychange` dispatches `shiftTime`; `dispatchUiAction`. The page-visibility and event targets are injected so the controller is tested without a DOM.
    - Tests added: `sessionController.test.ts` with fakes (update order, `shiftTime` after hidden, streak recorded once and shown from memory when the write fails, keyboard session runs from title to dawn with a fake clock, Skip works at every step, the controller never uses Phaser time).
    - _Requirements: 10.20, 10.22, 18.2, 18.12, 18.13, 18.15, 19.5, 23.6, 26.12_

  - [x] 5.4 Implement the overlay layer and the theme
    - `src/ui/theme.ts` (pure palette data), `src/ui/overlayController.ts` (copies the view model into HTML elements, real `button` elements, `aria-live` region, forwards clicks and keys), and the stylesheet with `clamp(40px, 6vh, 96px)` headlines, `clamp(22px, 3.2vh, 48px)` body text, system font stack, single centred column, buttons in a fixed corner. No Phaser, `src/game`, `src/pose` or `src/detector` imports.
    - Tests added: `src/ui/theme.test.ts` (contrast of every text and background pair is at least 7:1).
    - _Requirements: 1.5, 23.5, 24.1, 24.2, 24.3, 24.4, 24.5, 24.6, 24.7, 25.6, 26.9_

  - [x] 5.5 Implement the Phaser scene, the asset manifest and the placeholders
    - `src/game/pulariScene.ts` draws the story from `RenderState` (sun height, three ghosts, lamp during Breath, tharavad) through `src/game/assets/manifest.ts` and `placeholders.ts` (labelled `Graphics` shapes, no network assets). Fixed 1920 by 1080 logical canvas, Phaser FIT, centred, banner off. The scene makes no decisions.
    - Tests added: `manifest.test.ts` (every manifest id has a placeholder drawer; ids cover sun, three ghosts, lamp and tharavad).
    - _Requirements: 15.6, 16.5, 16.6, 17.6, 24.8_

  - [x] 5.6 Wire the boot sequence and play keyboard mode end to end
    - `src/main.ts` creates the controller, the scene and the overlay; title, notice and mode choice work; "Play with keyboard" runs the nine Moves and Breath to the dawn screen with the streak. Camera buttons are present but camera mode is not wired yet and shows the keyboard offer. Check by hand: the whole routine with Space, S, G, C and Enter, and the network panel shows only own files.
    - Also check by hand that Stop and Esc leave from every screen to the title with "Rest well. Come back when you're ready." and that the streak is unchanged.
    - Tests added: none new; `npm run build` must pass and the manual run is reported.
    - _Requirements: 1.1, 3.3, 10.16, 19.5, 4.6, 25.5, 27.10_

  - [x] 5.7 Add the Stop control to the keyboard source, the controller and the overlay
    - `keyboardInputSource.ts`: Esc produces the `stop` input (key repeat ignored, `preventDefault`). `sessionController.ts`: `dispatchUiAction('stop')` dispatches `stop` to the machine; the controller never calls the Streak_Logic or the streak store on Stop; in camera mode (once 7.3 exists) it also stops the Pose_Source and ignores late camera results, as in design D58. `overlayController.ts` and the stylesheet: draw one "Stop" button when `stopVisible`, in the Skip corner with the Skip button's size, forwarding the `stop` action.
    - Tests added: `sessionController.stop.test.ts` with fakes (Stop after completed Moves leaves the streak store untouched, a fake Pose_Source `stop()` is called once and a late camera-ready or frame changes nothing: the camera part is added to this test in 7.3), additions to `keyboardInputSource.test.ts` (Esc gives `stop`, repeat ignored, same input as the button action).
    - _Requirements: 27.6, 27.7, 27.9, 24.9, 19.8, 26.15_

- [x] 6. Checkpoint - keyboard slice playable end to end
  - Ensure all tests pass, ask the user if questions arise. Report the manual keyboard run (title to dawn, streak shown, Skip and Gentler work, nothing in the network panel but own files).

- [x] 7. Phase 4: Camera bridge
  - [x] 7.1 Implement the PoseSource interface and CameraPoseSource
    - `src/game/poseSource.ts` (interface) and `cameraPoseSource.ts` wrapping `createPoseAdapter()` from `src/pose/poseAdapter.ts` (unchanged): `start`, `stop`, `onFrame`, `onError`; reports `camera-denied`, `model-load-failed`; reports camera lost when the video track ends (listening on the exposed stream).
    - Tests added: `cameraPoseSource.test.ts` with a fake adapter and fake stream (start and stop, errors passed on, track `ended` reported as camera lost, `stop` is safe twice).
    - _Requirements: 4.5, 4.9_

  - [x] 7.2 Implement the DetectorBridge
    - `src/game/detectorBridge.ts`: maps `DetectorEvent` to `SessionInput` per the design table (including `hold-broken` to the explicit `holdBroken {side?}` input, added in task 3.9), filters rep and hold events by `moveId` and side, passes sided rep counts on for the machine's per-side targets. It owns the detector call order: `setPlayMode('standing')`, `startCalibration` for the initial calibration and each Move's recalibration, `setActiveMove` or `startHold` only after recalibration completes or falls back to the previous profile, `detector.tick(now)`, `bodyInView` (D11, resent when the last gating guidance clears, D64), and the mid-hold restart with the remaining time (at least 1000 ms, D17).
    - Tests added: `detectorBridge.test.ts` (event mapping table, events for another Move or side ignored, guidance and cleared mapping, `hold-broken` gives `holdBroken` and no failure text, call order with a spy, held time carried over on a mid-hold change, tick passthrough, plus the real `MoveDetector` fed synthetic frames).
    - _Requirements: 7.5, 7.6, 7.7, 11.1, 11.2, 11.5, 11.6, 11.7, 11.8, 12.4, 14.6, 14.8, 8.6, 8.14_

    Spec fix: the earlier text said hold-broken produces no session input; the design table (task 3.9) maps it to `holdBroken {side?}`, and the design wins.

  - [x] 7.3 Implement the camera flow in the SessionController
    - Camera setup lifecycle (request only after the notice), framing (body in view = one frame and no Gating_Guidance), initial calibration, per-move recalibration with the exact call order (`startCalibration` for every Move including the first; `setActiveMove` or `startHold` only after the result or the third failure; `detector.tick(now)` every update with the same clock), `startHold` with explicit `targetMs`, `supportAid`, restart with the remaining time on Gentler or Support_Aid change, camera loss handling, source stopped on leaving camera mode, Breath uses no pose result.
    - Tests added: `sessionController.camera.test.ts` with a fake detector and fake pose source (call order, nothing counted while calibrating, no `setActiveMove` during recalibration, fallback after three failures with the soft hint, `targetMs` 10000 and 5000, remaining-time restart, camera loss at each sub-step, permission denied and model load failure give the keyboard offer without the file name, source stopped; and Stop in camera mode and during a pending camera start calls `stop()` on the fake source once and ignores late results, added to `sessionController.stop.test.ts`).
    - _Requirements: 27.7, 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.8, 5.1, 5.3, 5.4, 8.2, 8.6, 8.10, 8.14, 11.1, 11.2, 11.3, 11.4, 11.5, 11.7, 11.8, 17.3, 26.8_

- [ ] 9. Phase 5: Fixture replay, camera wiring and dev capture (runs right after task 7, before checkpoint 8)
  - [x] 9.1 Implement the capture label rules
    - `src/dev/captureLabel.ts` with `buildCaptureLabel(move, outcome, raw)`, file naming, and the marker comment at the top (`__PULARI_DEV_MARKER__`). Pure, no DOM.
    - Tests added: `captureLabel.test.ts` (completed and skipped rep Moves labelled with the target asked for, skipped notes text, hold label `complete`, gentler targets and `replay.targetMs` 5000, `replay.side` and `supportAid`, file name pattern).
    - _Requirements: 20.2, 20.3, 20.4, 20.5, 20.6, 20.7, 20.8, 20.14, 26.7_

  - [x] 9.2 Implement the fixture replay source, selection and the DEV gate
    - `src/dev/fixtureReplayPoseSource.ts` (same `PoseSource` interface, timestamps re-based onto the controller clock and always increasing, loop, speed 0.5, 1, 2, 4 as delay divided by speed, restart at the first frame when a Move's recalibration starts, no frames and one console message when a fixture is missing or unparsable), selection by file input or `fixture=<file name>` by the fixture's own `moveId` and side. In `sessionController.ts` add the guarded dynamic `import()` behind `import.meta.env.DEV`.
    - Tests added: `fixtureReplayPoseSource.test.ts` (frames replayed, loop with increasing timestamps, speed scaling, assignment by `moveId` and side, missing fixture emits nothing and does not throw, restart on recalibration), plus a source check that `src/game` has no static `src/dev` import.
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.6, 21.7, 22.1_

  - [ ]* 9.3 Write property test for capture round trip
    - **Property 7: Dev capture fixtures round-trip**
    - **Validates: Requirements 20.11, 20.12**

  - [x] 9.4 Implement the capture bridge
    - `src/dev/captureBridge.ts`: `installDevTools(controller)` (uses the marker string at run time), frame buffer per Move from recalibration start, neutral segment from the frame that produced `calibration-complete`, save rules (no fixture for a Move skipped before playing, a fallback Move, replay source, keyboard mode, no frames, or more than 10000 frames), one fixture per rep Move and per hold side, `parseFixture(serializeFixture(...))` check with a console warning on failure, Blob download.
    - Tests added: `captureBridge.test.ts` (buffer start and end, neutral segment index, the save and no-save cases, one fixture per hold side, round-trip check, no upload code path, marker string present in the module).
    - _Requirements: 20.1, 20.9, 20.10, 20.11, 20.13, 20.15, 20.16, 22.3_

  - [x] 9.5 Replay the committed fixtures through the camera bridge (automated)
    - `tests/camera/replay-bridge.test.ts`: drive the `DetectorBridge` and the `SessionController` with the `FixtureReplayPoseSource` over the committed fixtures in `fixtures/poses/` (read with `parseFixture`), a fake `MsClock` and a real `MoveDetector`, one run per Move that has a committed fixture. Assert that the session reaches the fixture's expected rep count or hold completion, that `setActiveMove` or `startHold` is called only after recalibration, and that nothing is counted while calibrating. A Move with no committed fixture is skipped with a printed message, never failed. This is a vertical test of the bridge with real recorded frames and needs no person.
    - Tests added: the replay test itself.
    - _Requirements: 4.1, 4.5, 11.1, 11.2, 11.5, 11.6, 11.7, 12.1, 12.3, 21.1, 21.2, 21.6_

  - [x] 9.6 Wire camera mode in the boot sequence
    - Connect `CameraPoseSource`, the `MoveDetector` and the camera screens (setup, framing, calibrating with the keyboard button) to the controller and overlay in `src/main.ts`. In dev, the replay source can stand in for the camera through the `fixture=` query parameter.
    - Tests added: none new; `npm run build` must pass.
    - _Requirements: 3.2, 4.6, 5.5, 10.16_

  - [~] 9.7 Real webcam check (manual, needs the user)
    - **This task needs the user.** The orchestrator stops here and asks the user to run `npm run dev` and play camera mode on a real webcam, standing about 2 m away: no click between the end of camera setup and the dawn screen, hints appear and clear, Skip, Gentler, Stop and Esc work (Stop stops the camera light), the network panel shows only own files. Report the result and any detector miss seen (a miss is a candidate fixture for the detector spec, not a change to `src/detector/` here).
    - Tests added: none; the manual run is reported.
    - **Result of the automated run (commit 9dfaa65).** Production build served by `vite preview` in headless Chrome 158. The camera was a canvas stream of the frames of Pexels clip 6967487, which went through the real pose model and the real game.
    - PASSED: `getUserMedia` was called 0 times before "Play with camera" and once after, and never in keyboard mode. Framing went to the dawn screen with no clicks. With nobody moving, Gaja vadivu counted 0, showed the offer after about 45 s and moved on 10 s later. Five moves passed with S. Pranamasana held to the end. Vrikshasana completed left (mirrored clip) and then right. The camera stopped when Breath began. The dawn screen showed "Streak: 1 day". Only `pulari.streak.v1` was in `localStorage` and it survived a reload. The request to `odml.pa.googleapis.com` was blocked by the CSP and no other third-party request was attempted, including 65 s after Stop. A denied camera showed the keyboard offer. With nobody in view the step-back hint showed and it cleared when a person appeared. Esc ended the session, ended the track, wrote no streak and showed "Rest well". Keyboard mode played from title to dawn with Space, held Space, Enter and S.
    - NOT CHECKED (this keeps 9.7 open): a real person at a real webcam, including the camera light and unplugging the camera; the six Moves with no real-body take (Ashva vadivu, Kalari leg swing, side dodge, Hasta Uttanasana, standing forward bend, Virabhadrasana II); G, C, the Gentler and chair or wall buttons, and a tab switch, in a real browser; readability from 2 m.
    - Findings from the run are handled in task 10.2 (layout, type sizes, scene bars, duplicate side line, camera setup text, favicon, README sentence).
    - Task 9.7 stays open by the user's decision. Checkpoint 8 and the later tasks proceed with 9.7 open.
    - _Requirements: 4.6, 10.16, 27.7, 27.10_

- [x] 8. Checkpoint - camera bridge (runs after task 9; the number is kept so references stay stable)
  - Ensure all tests pass, ask the user if questions arise. Report the replay test (9.5), the manual camera run (9.7) and any detector miss seen.

- [x] 10. Phase 6: Build test and readability
  - [x] 10.1 Write the production build test
    - `tests/build/no-dev-code.test.ts` runs Vite's JS `build()` into a temporary folder under `.vitest/` with `build.copyPublicDir` false, greps every emitted file for `__PULARI_DEV_MARKER__` and expects none; a positive-control build whose entry statically imports `src/dev/captureBridge.ts` must contain it. Check the Vite 8.3.8 build API with Context7 first.
    - Tests added: the build test (both builds).
    - _Requirements: 22.2, 22.4, 22.5, 26.5_

  - [x] 10.2 Readability and no-shame pass
    - Check the overlay at 1366 by 768 and 1920 by 1080 against the new type sizes, the 7:1 palette, the buttons at the bottom left on the move and intro screens, the Compact_Band, the Intro_Card_Region and the `aria-live` region; read every string in `texts.ts` once for blame, shame, push for depth and culture names. Fix what is found; extend `texts.test.ts` for any new rule. Spec first: the criteria and design sections were written before this task (workflow rule 2), each with the reason "found in the 9.7 automated browser run". Items 1 and 2 were revised, and items 8 and 9 added, by the user's decision after the first 10.2 attempt (the working tree holds that attempt's uncommitted code, which is to be changed to match the revised spec). Items 1 to 9 below are the fixes to make.
    - **1. Layout (Requirement 24, criteria 5, 9, 11 to 14; design "Overlay layout", D66, D73).** Revised by the user's decision after the first 10.2 attempt: the earlier side-zone layout (HUD_Zones and Intro_Zones at 0.02 to 0.39 and 0.61 to 0.98) is replaced. Add `src/ui/hudLayout.ts` (pure data: `COMPACT_BAND` x 0.02 to 0.98 and y 0.61 to 0.98, `LEFT_PANEL_MAX` 0.64, `RIGHT_PANEL_MAX` 0.34, `INTRO_CARD_REGION` x 0.02 to 0.98 and y 0.18 to 0.98, `FIGURE_RESERVE` 0.26, `CARD`, `TYPE_SCALE`, `typePx`, `cssClamp`). Add to `src/game/assets/storyMath.ts` the scene layout constants moved out of `pulariScene.ts` (`SUN_X`, ghost centres Yakshi (420, 300), Odiyan (960, 260), Chathan (1500, 300)), `SUN_PATH_BOX` (850, 120, 1070, 635), the three Ghost_Boxes derived from the sizes in `placeholders.ts` (Yakshi (345, 180, 495, 490), Odiyan (847, 147, 1073, 373), Chathan (1445, 170, 1555, 430)), `envelopeTransform` and `logicalToViewport`; `sunY` runs from 525 to 230. Draw every Compact_Step (get-ready, recalibrating, playing, hinted, offer) in the Compact_Band as two panels anchored bottom left and bottom right, each only as big as its text and never overlapping: the Left_Panel (at most 64% of the band's inner width) holds the short name, the one side line and the buttons, and the Right_Panel (at most 34%) holds the count and the bar. A hint replaces the name and the side line in the Left_Panel (no hint strip at the top). The offer shows "No rush." and the countdown only, with the buttons. Draw the Intro_Card full width, anchored to the bottom, at most from 18% to 98% of the height and only as tall as its text, in the order name, instruction, target line with the countdown on the same row, gentler line, buttons at the bottom left; keep the right 26% free beside the instruction and the gentler line. The card may cover the sun and ghosts. Other screens use one centred card of at most 80vw by 96vh; the mode-choice screen may keep its centred buttons. Tests to add: `tests/layout/hud-region.test.ts` (the Compact_Band against the Sun_Path and the Ghost_Boxes at 1366 by 768, 1920 by 1080, 1280 by 800, 1600 by 800 and 1024 by 768, with a negative control for a band that starts too high; the Intro_Card_Region is exempt; all four boxes inside the viewport at the same five sizes, with a 21:9 negative control) and extensions to `storyMath.test.ts` (transform values, `sunY(0)` 525 and `sunY(1)` 230, the new box extents, no label constants).
    - **2. Text sizes and overflow (Requirement 24, criteria 1 to 3, 6, 10, 15 to 19; design "Accessibility and Readability Rules", "Overflow check", D67, D75, D76).** Headline on the move and intro screens `clamp(44px, 7vh, 110px)`, headline on the other screens `clamp(56px, 9vh, 140px)`, body, hints and countdowns `clamp(32px, 5vh, 72px)` (unchanged), count and held seconds `clamp(72px, 12vh, 200px)` (unchanged), button labels `clamp(32px, 3.5vh, 54px)` with `min-height: 1.9em`, floor 32 px, card up to 80vw, CSS `overflow-wrap: anywhere` on every panel and card. Add the pure `src/ui/layoutEstimate.ts` with a glyph width of 0.50 em for regular and 0.54 em for bold text, and show the short Move name in the Left_Panel when no hint and no offer is shown (`shortMoveName` in `texts.ts`, Requirement 12, criterion 9). Tests to add: `src/ui/hudLayout.test.ts` (sizes at heights 768 and 1080 for all five roles, the floor, the clamp strings, the button `min-height`), `tests/layout/overflow.test.ts` (longest strings of every screen and Compact_Step against the Left_Panel, the Right_Panel, the Intro_Card and the centred cards, including the notice with its longer gentler line, at the four fit sizes 1366 by 768, 1920 by 1080, 1280 by 800 and 1600 by 800, no text-fit check at 1024 by 768, with a made-up overflowing control and a failure message that names the exact string, the size and the panel), and a view-model test for the short and the full name. If the estimate says a string does not fit, report the exact string and size and ask; do not shrink the type below the floors or shrink it further. The user's own measurement (compact band at most 0.366 of 0.37, intro card at most 0.78 of 0.80, worst case Vrikshasana at 1280 by 800) leaves little room.
    - **3. Fill the window (Requirement 24, criterion 8; D51, D68).** In `src/game/pulariGame.ts` change `Scale.FIT` to `Scale.ENVELOP`, keep `CENTER_BOTH`, and give the parent element the full window size with `overflow: hidden` in `index.html` or the stylesheet. Update the file's header comment. Tests: covered by item 1 (the cropping check); the bars are gone is checked by hand (Requirement 24, criterion 16).
    - **4. One side line (Requirement 7, criteria 5 and 12; Requirement 12, criterion 8; Requirement 4, criterion 12; D15, D69).** Delete the side hints from `sessionMachine.ts` and `viewModel.ts` and delete `HINT_OTHER_SIDE` and `holdSideHint` from `texts.ts`. Keep `sidePromptLine` as the only side text. Tests: update the tests that expected "Now the other side." and "Now the right side."; add a view-model test that every Compact_Step of a sided Move shows exactly one side line and no side hint, before and after the first side completes; update the hint-order test to the list without side hints; update `texts.test.ts` (the denylist and no-shame checks no longer list the removed constants).
    - **5. Camera setup line (Requirement 4, criterion 14; D70).** Add `CAMERA_LOADING_NOTE = 'Loading the pose tracker. The first time can take a minute.'` to `texts.ts` (user-given text, verbatim) and show it under "Starting the camera..." on the camera setup screen. Tests: a view-model test for the exact line and its order, and `texts.test.ts` (verbatim string, denylist and no-shame checks).
    - **6. Favicon (Requirement 25, criterion 9; D71).** Add a small hand-made `public/favicon.svg` (at most 10000 bytes), linked with a relative `<link rel="icon">` in `index.html` and `dev/recorder.html`, no external host. Test: extend `tests/hygiene/files.test.ts` (both links exist and are relative, the file exists and is small).
    - **7. README sentence (Requirement 25, criterion 10; D72).** Add one sentence to `README.md`: MediaPipe's built-in usage logger is blocked by the page's Content-Security-Policy. This task makes that edit. Test: extend `tests/hygiene/files.test.ts` (the sentence names the Content-Security-Policy and `odml.pa.googleapis.com`).
    - **8. Texts for the new layout (Requirement 2, criterion 4; Requirement 8, criteria 8 and 16; Requirement 9, criteria 1, 11 and 12; Requirement 10, criterion 8; Requirement 12, criteria 1, 3, 5, 8 and 9; D74).** In `texts.ts` and `viewModel.ts`: `repCountText` gives "3/5" and `holdFillText` gives "7/10 s" (the screen-reader texts "2 of 5 reps counted" and "Held 4 of 10 seconds" stay); merge `sidedCountText` into the one side line, `<Side> side now (left L, right R)` for a sided rep Move with the raw counts, `<Side> side now` for a sided hold, none for an unsided Move, and show no side line and no name while a hint or the offer is shown; `SUPPORT_TOGGLE_LABEL` becomes "Chair or wall"; the offer button becomes "Skip" (drop `OFFER_SKIP_NOW`); remove "Skip anytime; the sun still rises." (`SKIP_TAIL`) from the nine gentler lines and keep the nine instruction lines verbatim; add " The sun still rises." to `NOTICE_GENTLER` (the notice has one gentler line, "Every move has a gentler option, and you can skip any move at any time."); order the Intro_Card as name, instruction, target line with the countdown, gentler line, buttons. Tests: extend `texts.test.ts` and `viewModel.test.ts` for the exact new strings, the absence of "Skip anytime; the sun still rises." from every gentler line, the unchanged instruction lines and screen-reader texts, the notice line, the side line in its three forms, and the hint and offer replacing name and side line; the denylist test must still pass on the shortened gentler lines.
    - **9. Remove the sun and ghost labels (Requirement 24, criterion 14 and the Sun_Path and Ghost_Boxes definitions; design "Scene drawing math", D73).** Remove the 'Sun', 'Yakshi', 'Odiyan' and 'Chathan' text from the manifest entries and from the scene code that draws it, and the label offset and height constants in `storyMath.ts` (`SUN_LABEL_OFFSET_Y`, `SUN_LABEL_HEIGHT`, `GHOST_LABEL_OFFSET_Y`); the 'Lamp' and 'Tharavad' labels are not covered by the decision and stay. Tests: extend `manifest.test.ts` (the sun and the three ghosts have no label) and `storyMath.test.ts` (the boxes without labels).
    - **10. Hint placement (Requirement 24, criteria 20 to 23; Requirement 4, criterion 12; Requirement 10, criterion 8; Requirement 12, criteria 8 and 9; design "Overlay layout", "Overlay screens", "Layout tests", D77).** Added by the user's decision after the second 10.2 attempt (three fit tests failed on hint placement). A hint replaces the text it competes with: on get-ready and recalibrating it replaces the name and the get-ready line (countdown and buttons stay); on the Intro_Card it replaces the gentler line (the Gentler button stays); on the Skip_Offer only keep-feet-grounded, foot-near-knee and camera-stopped may show (`renderState` picks them, "last position" is not shown on the offer and returns when it ends), each replaces "No rush.", the Gentler button is hidden while one shows (the G key still works) and the countdown stays. No type is shrunk and no zone or test is loosened. Tests: `overflow.test.ts` builds the offer cases with the three allowed hints only, and adds a Vrikshasana foot-near-knee case at the four sizes; `renderState.test.ts` checks the offer filter; `viewModel.test.ts` checks the placement on each step; a new `src/session/offerHint.test.ts` runs the real path (machine, `toRenderState`, `toViewModel`, `setGentler`). General rule for later layout-only conflicts (Requirement 24, criterion 23): choose the option that hides the least, never hide a safety hint, never shrink text, and write the choice and the reason into the specification first. The real-browser check (Requirement 24, criterion 16) stays manual.
    - Tests added: `tests/layout/hud-region.test.ts`, `tests/layout/overflow.test.ts`, `src/session/offerHint.test.ts`, `src/ui/hudLayout.test.ts`, extensions to `src/game/assets/storyMath.test.ts`, `src/game/assets/manifest.test.ts`, `src/session/viewModel.test.ts`, `src/session/texts.test.ts` and `tests/hygiene/files.test.ts`.
    - Checked by hand after the task (Requirement 24, criterion 16): both window sizes in a real browser, with the sun and all three ghosts visible during every Move step and no clipped text.
    - _Requirements: 13.4, 24.1, 24.2, 24.3, 24.5, 24.6, 24.7, 24.8, 24.9, 24.10, 24.11, 24.12, 24.13, 24.14, 24.15, 24.16, 24.17, 24.18, 24.19, 24.20, 24.21, 24.22, 24.23, 2.4, 8.8, 8.16, 9.1, 9.11, 9.12, 9.15, 10.8, 4.12, 4.14, 7.5, 7.12, 12.1, 12.3, 12.5, 12.8, 12.9, 25.9, 25.10, 26.16_

- [x] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Confirm `git diff --stat src/detector` is empty, `git status` shows no `fixtures/video/`, `.vitest/`, `dist/` or `.env`, and confirm that no decision is open (wording W and the Stop control were decided by the user).

## Notes

- Tasks marked with `*` are optional (Properties 5, 6, 7, 8 and 9). The four required property tests are tasks 3.6 (P4), 3.10 (P1), 3.11 (P2) and 3.12 (P3). Optional tasks are not implemented unless asked.
- Each task references specific requirements; every requirement and every criterion tag in the "Requirements to tests" table is covered by a task above or by a manual check in tasks 5.6, 9.7 and 10.2.
- All decisions are made: the wording W texts keep their written defaults, and the Stop control is Requirement 27 (tasks 3.4, 3.17, 5.7, 7.3).
- Task 3.7 to 3.9 and 3.17 all edit `sessionMachine.ts`, so they sit in separate waves. Tasks 3.10 to 3.12 share the generator created in 3.10.
- The replay source and its DEV gate (9.2) come right after task 7.3, so the camera bridge is tested by replaying the committed fixtures (9.5) before the real webcam. Task 9.7 is the only task that needs the user (a real webcam). Detector misses found there are reported at checkpoint 8 and are not fixed in this spec.
- Task 9.7 had an automated run at commit 9dfaa65 (results under task 9.7). Its real-webcam part is still open, and by the user's decision checkpoint 8 and the later tasks proceed with 9.7 open. The findings of that run are fixed in task 10.2, which edits `index.html`, `dev/recorder.html`, `README.md`, `pulariGame.ts`, `pulariScene.ts`, `storyMath.ts`, `viewModel.ts`, `texts.ts` and `sessionMachine.ts`; those files are not edited by any parallel task.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2", "3.3", "3.4", "3.5"] },
    { "id": 5, "tasks": ["3.6", "3.7"] },
    { "id": 6, "tasks": ["3.8"] },
    { "id": 7, "tasks": ["3.9"] },
    { "id": 8, "tasks": ["3.10", "3.14"] },
    { "id": 9, "tasks": ["3.11", "3.12", "3.13", "3.15"] },
    { "id": 10, "tasks": ["3.16", "3.17"] },
    { "id": 11, "tasks": ["4"] },
    { "id": 12, "tasks": ["5.1", "5.4", "5.5"] },
    { "id": 13, "tasks": ["5.2", "5.3"] },
    { "id": 14, "tasks": ["5.7"] },
    { "id": 15, "tasks": ["5.6"] },
    { "id": 16, "tasks": ["6"] },
    { "id": 17, "tasks": ["7.1", "7.2"] },
    { "id": 18, "tasks": ["7.3"] },
    { "id": 19, "tasks": ["9.1", "9.2"] },
    { "id": 20, "tasks": ["9.4", "9.5"] },
    { "id": 21, "tasks": ["9.3", "9.6"] },
    { "id": 22, "tasks": ["9.7"] },
    { "id": 23, "tasks": ["8"] },
    { "id": 24, "tasks": ["10.1", "10.2"] },
    { "id": 25, "tasks": ["11"] }
  ]
}
```
