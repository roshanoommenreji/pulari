# Implementation Plan: Haunted Story

## Overview

Spec 6 runs in three slices, numbered 1, 2 and 3 here for the requirements' slices 4, 5 and 6, followed by a final group 4 for the deploy check, live check, screenshots and the log entry. TypeScript throughout, matching the repository. Spec 5 `player-feedback` is the base: `speechFor`, `SpeechEngine`, `Utterance`, `SpeechMemory`, `mirrorRect` and the `speechForDawn` hook are used as specified in that spec's design. If a spec 5 file is not present when a task needs it, the task adds only what this spec names and stops to report the gap, instead of building spec 5.

Each of groups 1 to 3 ends with a checkpoint: `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` pass, one commit with the test counts in the message, a push to `origin main` (which deploys), and `gh run watch` green before the next group starts. Stage only intended files (check `git status`), never `fixtures/video/`, `.vitest/`, `.playwright-mcp/`, `dist/`, `node_modules/` or `.env`, and use the configured git identity.

All tests listed in the tasks are required and carry no `*`, because every criterion tagged [unit], [property], [layout] or [build] has one. Manual criteria are covered by group 4.

Cuttable features, in the Requirement 8 order: the short repeat story (task 1.1 and 1.4), the lamp flicker (task 2.4), the dawn portraits (task 2.6) and the mundu (task 3.3). They are normal tasks and say "cuttable" in their text. If one is cut, the commit message and the checkpoint report say what and why, and `requirements.md` marks the criterion "cut". The Mirror_View, spoken guidance, Form_Meter, the Lean_In safety limits (Requirement 5, criteria 7 to 12) and Stop/Esc are never cut.

Rules that hold in every task: `src/detector/` is unchanged, `src/session/` changes only in `texts.ts` and named presentation fields, no dependency is added, no network call, no BOM, every in-game line is in `texts.ts` and follows `culture.md` and `safety.md`. A threshold or a reduced Lean_In limit is written into `design.md`, with the measured reason, before the code that uses it.

## Tasks

- [x] 1. Slice 4: story opening and narration
  - [x] 1.1 Add the Story_Lines, the pure Story_Schedule and the opening helpers
    - Add the seven Story_Lines and the Skip and Stop labels to `src/session/texts.ts`, verbatim from Requirement 2.1
    - Add `src/game/storyOpening.ts`: `storySchedule(short)` as constant tables (full: 7 slots, 30 s; short, cuttable: lines 1, 5, 7, 14 s), `typedChars`, the ghost fade-in alpha function with `GHOST_FADE_MS` and `GHOST_FADE_MS_REDUCED`, `OPENING_INPUT_GUARD_MS`, `acceptsSkip(elapsedMs)` and `useShortOpening(record)` (cuttable: valid record with `currentStreak >= 1`, otherwise the full opening)
    - Tests: `src/game/storyOpening.test.ts` (Properties 1 to 3, schedule totals and fixed offsets, verbatim lines) and `src/game/storyOpening.streak.test.ts` (Property 4)
    - **Property 1, 2, 3, 4**
    - **Validates: Requirements 2.1, 2.3, 2.4, 2.5, 2.6, 2.12, 2.15, 2.16**
    - _Requirements: 1.3, 1.8, 2.1, 2.3, 2.4, 2.5, 2.6, 2.12, 2.15, 2.16_
  - [x] 1.2 Add phase narration and the speech engine changes
    - Add `PHASE_YOGA_LINE` and `PHASE_BREATH_LINE` to `texts.ts` (at most 15 words each)
    - In the spec 5 files: add optional `rate` and `pitch` to `Utterance` (default 1), a `cancel()` method and a one-deep `sayAfterCurrent` queue to `SpeechEngine`, and the two phase rows to `speechFor`, checked before every other row of the same transition
    - Tests: extend `src/game/speechFor.test.ts` (Properties 5 and 6, both phase lines, word counts, order of a phase line and a later line, a later line never cancels the phase line) and the engine test for rate, pitch, cancel and the queue
    - **Property 5, 6**
    - **Validates: Requirements 3.4, 3.5**
    - _Requirements: 2.7, 3.1, 3.2, 3.3, 3.4, 3.5_
  - [x] 1.3 Add the opening drone and drum voice
    - Add `OPENING_DRONE: VoiceSpec` (one drone and one soft drum hit) in `src/game/audio/voices.ts` and `audio.onOpeningDrone()` in the Audio_Engine, with a peak gain no higher than `MAX_CUE_PEAK`, under the existing limiter and the Voice_Budget (a sound level set like the other voice gains, no measured recording needed, design decision S8)
    - Add its row to `flashBudget.ts`
    - Tests: peak gain at most `MAX_CUE_PEAK`, the voice counts in the Voice_Budget, the flash-limit test still passes
    - _Requirements: 2.9, 2.10_
  - [x] 1.4 Build the opening controller and wire it into `main.ts`
    - Add `src/ui/openingController.ts` (injected clock; Subtitle typing, whole line under Reduced_Motion, Skip by Enter, S or button, Stop by Esc or button forwarded as the existing `{kind:'stop'}` input, 400 ms input guard, speech at each slot start with rate 0.9 and pitch 0.85 when not muted and a Local_Voice exists, `onOpeningDrone()` at Story_Line 5, subtitles unchanged when muted or voiceless, speech cancelled on Skip and Stop)
    - Add `PulariScene.fadeInGhost(ghost, durationMs)` beside `applyRenderState`
    - Add `openingSubtitleRect` and `openingSkipRect` to `src/ui/hudLayout.ts`
    - In `src/main.ts`, mount the opening between the acknowledged notice and the mode choice, with the session already in `modeChoice` and no camera request; choose the short opening (cuttable) from `readStreakRecord`
    - Tests: controller tests (Subtitle by slot, guard window, Skip, Stop, mute and no-voice, Reduced_Motion, no camera request) and `tests/layout/opening-layout.test.ts` (Subtitle and Skip button clear of the Mute_Button and the resting Ghost_Boxes at the eight Fit_Sizes)
    - _Requirements: 2.2, 2.4, 2.6, 2.7, 2.8, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17_
  - [x] 1.5 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Run the four checks, one commit with the test counts, push to `origin main`, `gh run watch` green.
    - _Requirements: 1.4, 1.10_

- [ ] 2. Slice 5: stakes and the ending
  - [~] 2.1 Edit the game-session and haunted-ui-and-audio specs (before any slice 5 code)
    - Edit `.kiro/specs/game-session/requirements.md` (Requirement 16 criterion 4; Requirement 13 criteria 3 and 4) and `.kiro/specs/haunted-ui-and-audio/requirements.md` (Requirement 6 criteria 1, 3, 7, 8, 9; Requirement 7 criterion 7; Requirement 9 criterion 7; Requirement 15 criterion 4; Requirement 16 criterion 5) as in design section 6
    - Each updated criterion carries the reason "The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises." and keeps that a missed rep or broken hold shows no red, no shake and no negative text
    - Run `validate_spec_format` on both files
    - _Requirements: 7.1, 7.2, 7.3, 7.4_
  - [~] 2.2 Add the Move_Tracker, ghost fates and the presence floor
    - Add `src/game/moveOutcomes.ts` and `src/game/ghostFates.ts` as in the design (pure, `GHOST_GROUPS`, at most once per move, a Skipped_Move never counted)
    - Add the 0.3 floor in `renderState.ts`'s `storyFor` for every screen except dawn (a named presentation clamp; the machine's `ghostPresence` is untouched)
    - In `boot.ts`, hold one `MoveOutcomeMemory`, update it on each state change, compute `ghostFates` once on the edge into dawn, and reset it on session reset, Stop and Esc (no fate and no narration before dawn)
    - Tests: `moveOutcomes.test.ts` (Property 7 over routine paths played through the Session_Machine, Skip still credits the sun), `ghostFates.test.ts` (Property 8), extend `renderState.test.ts` (floor, dawn still 0) and the cue test (one `ghostFlee` per ghost at dawn, none earlier), and a streak test (a session with no banished ghost still counts)
    - **Property 7, 8**
    - **Validates: Requirements 4.1, 4.2, 4.4, 4.5, 4.6**
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11_
  - [~] 2.3 Add the pure Lean_In and record the measured limits
    - Add `src/game/leanIn.ts` (`leanIn`, `easeBackTo`, the constants of the design, per-ghost shift multiplier with Odiyan at 0, half speed for a Balance_Hold, opacity-only under Reduced_Motion) and `leanGhostBox` in `assets/storyMath.ts`
    - Measure the grown and shifted ghost boxes against the protected regions at the eight Fit_Sizes, write any reduced limit per ghost and size into `design.md` with the reason before using it, and confirm numerically the open Property 11 speed-cap note
    - Tests: `src/game/leanIn.test.ts` (Properties 9 to 12, Reduced_Motion, Balance_Hold) and `tests/layout/lean-in-box.test.ts` (Property 13, against the Sun_Path, Compact_Band, Dock_Panel, Mute_Button and the other ghosts' resting boxes; the Mirror_View and Form_Meter checks are added when spec 5 is present)
    - **Property 9, 10, 11, 12, 13**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 5.7, 5.8, 5.9, 5.11, 5.14**
    - _Requirements: 1.3, 5.1, 5.2, 5.3, 5.4, 5.7, 5.8, 5.9, 5.10, 5.11, 5.14_
  - [~] 2.4 Wire the Lean_In into the scene, the sound and the narration
    - Add `src/game/leanController.ts` (the stateful part: time since the last Progress_Event, one lean per move, `onLeanBegin`), gated to the playing and hinted steps in camera and keyboard mode, with ease-back over 1.5 s on any other step
    - In `pulariScene.ts`, draw the leaned ghost box; in the Audio_Engine, raise the drone by at most 3 dB over the lean and lower it over 1.5 s on a Progress_Event, within the Voice_Budget
    - Lamp flicker (cuttable): at most 10% per update, stepped on a 500 ms tick, with a `flashBudget.ts` row
    - Add the three `LEAN_LINE` texts to `texts.ts`; in `boot.ts` speak a Lean_Line at most once per move, never for a Balance_Hold, never when muted (the picture still runs)
    - Tests: controller tests (gating by step, a held second counts as a Progress_Event, keyboard mode, once per move, no line when muted or for a Balance_Hold), the flash-limit test still passes
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.10, 5.12, 5.13, 5.15_
  - [~] 2.5 Add the Dawn_Result and the dawn speech
    - Add `src/game/dawnResult.ts` and the three Dawn_Result texts, `ESCAPE_CAPTION` and `DAWN_PORTRAIT_LABEL` to `texts.ts`
    - Add `delayedSay` (1.5 s after dawn starts on the injected clock, cancelled on reset) and fill the `speechForDawn` hook in `boot.ts`; show the Dawn_Result in the dawn Dock_Panel content in `overlayLogic.ts` whether or not it is spoken
    - Tests: `src/game/dawnResult.test.ts` (Property 17 over all eight fate combinations, joining order, at most 25 words, the text denylist, texts unchanged for the streak line, "Come back tomorrow" and Continue), delayed speech timing and cancellation, no narration after Stop or Esc before dawn
    - **Property 17**
    - **Validates: Requirements 6.5, 6.6, 6.11**
    - _Requirements: 1.8, 6.5, 6.6, 6.7, 6.8, 6.10, 6.11, 6.12, 6.13_
  - [~] 2.6 Draw the escape, the Escape_Caption and the Ghost_Portraits
    - In `pulariScene.ts`, `captions` and `ghostReactions.ts`, give every ghost present at dawn the 700 ms stagger in the order Yakshi, Odiyan, Chathan; a banished ghost keeps its existing dissolve and Caption, an escaped ghost retreats over `RETREAT_MS` 2500 and gets the single `ESCAPE_CAPTION`
    - Ghost_Portraits (cuttable): three small labelled placeholder shapes in the dawn Dock_Panel under the Dawn_Result, the label in text ("Banished" or "Slipped away"), no red, omitted at 1366x650 and 1280x670 (design decisions S4, S7 and D3)
    - Tests: caption and flee tests (Property 18), `tests/layout/dawn-layout.test.ts` extended (Dawn_Result fits at all eight Fit_Sizes without overlapping the sun, streak line or Continue; portraits fit at the other six sizes)
    - **Property 18**
    - **Validates: Requirements 6.1, 6.2, 6.3**
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.9, 6.10_
  - [~] 2.7 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Run the four checks, one commit with the test counts, push to `origin main`, `gh run watch` green. Report anything cut and why.
    - _Requirements: 1.10, 8.3_

- [ ] 3. Slice 6: character figure
  - [~] 3.1 Add the pure Character_Figure geometry
    - Add `src/game/characterFigure.ts` (`characterPolygons`: tapered limb quads, torso, head, hair, and the `mundu` polygon `[hipL, hipR, kneeR, kneeL]`, with the degenerate-bone fallback), built on `projectFigure` with no change to `FigureJoints`, `FIGURES` or any angle
    - Tests: `src/game/characterFigure.test.ts` (Properties 14 to 16 for all nine moves and both sides); the existing `tests/unit/figureThresholds.test.ts` and `calibrationFigureAngles.test.ts` pass unchanged
    - **Property 14, 15, 16**
    - **Validates: Requirements 9.1, 9.4, 9.5, 9.8, 9.9**
    - _Requirements: 9.1, 9.2, 9.5, 9.8, 9.9_
  - [~] 3.2 Draw the solid figure on the Intro_Card and the calibration card
    - In `figureSvg.ts` add `createCharacterSvg` and `updateCharacterSvg` (filled paths, lamp-gold outline, a static CSS drop-shadow glow, no image file); in `overlayController.ts` swap them in for the Intro_Card and calibration slots only, leaving the player Shadow joint-only
    - Tests: extend `tests/layout/intro-figure.test.ts` (fit in the Figure_Reserve at the eight Fit_Sizes, nine moves, both sides), a build test that no new image file or network request is added, and Reduced_Motion still freezes the figure at the target pose
    - _Requirements: 9.3, 9.4, 9.6, 9.8, 9.9, 9.10_
  - [~] 3.3 Draw the mundu (cuttable)
    - In `figureSvg.ts`, draw the `mundu` polygon as a white cloth from the waist to the knees that follows the hips and knees; if cut, keep the solid body and mark Requirement 9.5 "cut"
    - Test: the drawn path matches the `mundu` polygon for every move and side
    - _Requirements: 9.5_
  - [~] 3.4 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Run the four checks, one commit with the test counts, push to `origin main`, `gh run watch` green.
    - _Requirements: 1.10, 8.3_

- [ ] 4. Final: deploy, live check, screenshots and log
  - [~] 4.1 Final deploy check
    - Confirm the deploy job for the last push succeeded with `gh run watch`, then request the Live_Site page, the `art/*.webp` files and the MediaPipe files and confirm HTTP 200 on each
    - _Requirements: 10.1, 10.2_
  - [~] 4.2 Live check
    - As in specs 4 and 5: on the Live_Site in Keyboard_Mode confirm the Story_Opening, then the mode choice, then the first move; with Chrome's fake camera, start Camera_Mode and confirm the Mirror_View. If the fake camera cannot be driven, report that the camera check was not done and why
    - Keep scripts and output in `.vitest/` only
    - _Requirements: 10.3, 10.4, 10.5_
  - [~] 4.3 Extend the dev shots page with the new states
    - Extend `src/dev/shots.ts` with the Story_Opening, a playing step with the Form_Meter, the Intro_Cards for Gaja vadivu, Vrikshasana and Virabhadrasana II, and the dawn result, as needed; dev code stays out of the production build (`tests/build/no-dev-code.test.ts` passes)
    - _Requirements: 10.6_
  - [~] 4.4 Take the screenshots
    - Save the Story_Opening, the Mirror_View framing, a playing step with the Form_Meter, the three Intro_Cards and the dawn result at 1366x650 and 1920x1080 into `.vitest/shots/`; commit no image and nothing under `.vitest/` (check `git status`). If headless Chrome is not available, report that and list the states for the user to capture
    - _Requirements: 10.6, 10.7_
  - [~] 4.5 Add the kiro-log entry
    - Add an entry to `docs/kiro-log.md` for spec 6 (the three slices, what was cut if anything, the decisions S4, S7, S8, test counts, CI result), with no private details
    - _Requirements: 8.3_
  - [~] 4.6 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Run the four checks, one commit with the test counts, push to `origin main`, `gh run watch` green; report the live check, the screenshots and the manual criteria still open (2.18, 5.10 feel, 9.3, 9.7).
    - _Requirements: 1.10, 10.1_

## Notes

- Task groups 1, 2 and 3 are slices 4, 5 and 6 of the requirements. Each group is one commit, pushed and green in CI before the next.
- Slice 5 starts with task 2.1 (the spec edits), before any code.
- Tasks that touch the same files are in different waves: `texts.ts` (1.1, 1.2, 2.4, 2.5), `boot.ts` (2.2, 2.4, 2.5), `pulariScene.ts` (1.4, 2.4, 2.6), `overlayController.ts` (1.4, 2.6, 3.2), `figureSvg.ts` (3.2, 3.3).
- Properties 5 and 6 and the dawn hook depend on spec 5 being present.
- Open issue left in `design.md`: the numeric confirmation of Property 11, done in task 2.3.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4"] },
    { "id": 3, "tasks": ["1.5"] },
    { "id": 4, "tasks": ["2.1"] },
    { "id": 5, "tasks": ["2.2", "2.3"] },
    { "id": 6, "tasks": ["2.4"] },
    { "id": 7, "tasks": ["2.5"] },
    { "id": 8, "tasks": ["2.6"] },
    { "id": 9, "tasks": ["2.7"] },
    { "id": 10, "tasks": ["3.1"] },
    { "id": 11, "tasks": ["3.2"] },
    { "id": 12, "tasks": ["3.3"] },
    { "id": 13, "tasks": ["3.4"] },
    { "id": 14, "tasks": ["4.1"] },
    { "id": 15, "tasks": ["4.2", "4.3"] },
    { "id": 16, "tasks": ["4.4"] },
    { "id": 17, "tasks": ["4.5"] },
    { "id": 18, "tasks": ["4.6"] }
  ]
}
```
