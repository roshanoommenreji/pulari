# Implementation Plan: Player Feedback

## Overview

Four groups, in the order of the requirements: mirror camera view (slice 1), spoken guidance (slice 2), form meter (slice 3), and a live check after the slice 3 deploy (slice 4). TypeScript throughout, matching the rest of the repository. Nothing under `src/detector/` changes, and `src/session/` changes only in `texts.ts`.

Each of groups 1 to 3 ends with a checkpoint task. The checkpoint runs `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`, makes one commit with the test counts in the message, pushes to `origin main`, and runs `gh run watch` until CI is green. A push to `main` also deploys through `ci.yml`. If CI fails, it is fixed before the next group starts.

All tests are required and carry no `*`. The design's correctness properties are all covered by required tasks: Property 4 (`speechFor(s, s)` says nothing) in 2.1, the privacy source scan in 1.4, the mirror layout at the eight Fit_Sizes (Properties 1 to 3) in 1.1, the Right_Panel fit with the meter in 3.5, and the dev log absent from `dist` in 3.4. Fixture and threshold values are never edited to make a test pass.

## Tasks

- [x] 1. Mirror camera view (slice 1)
  - [x] 1.1 Add the mirror layout planner and test it at the eight Fit_Sizes
    - Add `src/game/mirrorLayout.ts` with `mirrorRect(screen, vm, W, H)` returning `{ mode: 'large' | 'step' | 'hidden', box }`: Large_Mode centred 0.45H (tolerance 0.05H) with a 4:3 box, Step_Mode inside `shadowGapRect` at 0.30H (tolerance 0.03H), `hidden` for intro, breath, dawn, title, notice, mode choice and Keyboard_Mode
    - Implement the fallback of D2: shrink the Step_Mode height to the gap's height down to a floor of 0.15H, then `hidden`; never shrink text
    - Re-export `shadowGapRect`, `shadowFits`, `shadowBox`, `planShadow`, `SHADOW_BONES` and `shadowFromPoseFrame` from the new module without renaming them
    - Add `src/game/mirrorLayout.test.ts`: Property 1 (placement matches screen and layout), Property 2 (the box does not intersect the Sun_Path, any Ghost_Box, any Caption_Plaque or the Mute_Button) and Property 3 (the Step_Mode box lies inside the Shadow_Gap and the panel text width is unchanged), each run over the eight Fit_Sizes and at aspects 1.53 and 2.25; tag `Feature: player-feedback, Property N`
    - _Requirements: 2.4, 2.5, 2.6, 2.9, 2.10_
  - [x] 1.2 Add the skeleton drawing helpers and test them
    - Add `src/game/mirrorDraw.ts` with the pure `jointAlpha(landmark, visibilityMin)` (1 at or above the threshold, 0.35 below) and a bone-list builder that reuses `SHADOW_BONES` and `SHADOW_COLOUR`, dimming a bone when either end is dimmed
    - Add `src/game/mirrorDraw.test.ts`: dimmed joints below the visibility threshold, full alpha at and above it, the bone list equals `SHADOW_BONES`, and the skeleton uses no red
    - _Requirements: 2.1, 2.2, 2.13_
  - [x] 1.3 Build the Mirror_View controller and wire it into boot and the scene
    - Add `src/ui/mirrorController.ts`: takes the Camera_Source's existing `adapter.video` through a new optional `mirrorVideo` boot dependency, sets `transform: scaleX(-1)` and `object-fit: cover`, positions one wrapper with a skeleton `<canvas>` sibling by `mirrorRect`, draws semi-opaque with a plain border and no glow, and never clones the stream or calls `getUserMedia`
    - Own the small "Camera view" button beside the Mute_Button (D3, D11); add `'toggleMirror'` to `UiAction`, handle it in `boot.ts` like `'toggleMute'` with an in-memory `mirrorOn = true` that is never stored, and bind the `V` key in `keyboardLogic.ts` next to `M`
    - Pass the Live_Frame to the controller as a separate argument beside the `RenderState`, as `shadow` is passed today; force `hidden` in Keyboard_Mode; delete `pulariScene.drawShadow()` once the Mirror_View covers every state it covered
    - Add the "Camera view" label and any aria text to `src/session/texts.ts`, following culture.md and safety.md
    - Add unit tests with a fake video element: the toggle button and the V key toggle the view, the view is on at every session start and nothing is written to storage, it is hidden in Keyboard_Mode and on intro, breath and dawn, `getUserMedia` is not called by the controller, and no new brightness flash is added to `src/game/flashBudget.ts` (Flash_Rule)
    - _Requirements: 1.5, 1.6, 2.1, 2.3, 2.5, 2.6, 2.7, 2.8, 2.12, 2.13, 4.9_
  - [x] 1.4 Add the privacy source scan
    - Add `tests/hygiene/no-capture.test.ts`: scan `src/` and `index.html` for `getImageData`, `toDataURL`, `toBlob`, `captureStream` and `MediaRecorder` (no match allowed) and for `getUserMedia` outside `src/pose/poseAdapter.ts`; fail with the file and line of any hit
    - Assert the Notice sentence "No video leaves your browser." is unchanged in `src/session/texts.ts`
    - _Requirements: 2.3, 2.11, 2.12_
  - [x] 1.5 Checkpoint: slice 1 checks, commit, push, CI
    - Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`; commit only if all four pass
    - One commit with a summary line, a short list of what changed and the test counts; stage only intended files and check `git status` first
    - Push to `origin main`, run `gh run watch`, and report the result; fix a CI failure before starting group 2
    - Ask the user if questions arise.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.7_

- [x] 2. Spoken guidance (slice 2)
  - [x] 2.1 Add the speech planner and its strings, and test it
    - Add the speech lines to `src/session/texts.ts` (framing, calibrating, get-ready, "Next: <move name>." plus a how-to line per move, count words, "Hold.", "Done.", the two side lines, "No rush. Moving on soon.", "Breathe in.", "Breathe out."), each at most 15 words, with correct move names, no shame and a gentler option where one applies
    - Add `src/game/speechFor.ts` with `speechFor(prev, next, nowMs, memory)` returning at most one utterance and the new `SpeechMemory`: the trigger table of the design, the `SPEECH_PRIORITY` order (hold start and end, side change, screen and intro, hint, count), a count dropped when an instruction fires or `memory.speaking` is true, a per-kind hint limit of 8000 ms, a local breath-cycle check (D4), and a `speechForDawn` hook that always returns `undefined`
    - Add `src/game/speechFor.test.ts`: Property 4 (`speechFor(s, s, ...)` is empty and repeated calls are equal), Property 5 (instruction beats count), Property 6 (hint at most once per 8000 ms), one example test per listed transition, and a test that every line comes from `texts.ts` and is at most 15 words
    - _Requirements: 1.6, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 3.12, 3.13, 3.14, 3.15, 3.16, 3.17_
  - [x] 2.2 Add the speech engine, audio ducking and their tests
    - Add `src/game/speechEngine.ts` with `pickVoice`, the `SpeechSynthesisLike` types and `SpeechEngine` (`say`, `setMuted`, `onFirstGesture`): local voices only, `en-IN` first, then any English; re-pick on `voiceschanged`; silent for good when no `speechSynthesis` or no local English voice; `say()` cancels then speaks, one utterance at a time; nothing before the first gesture; Mute cancels mid-utterance
    - Add `DUCK_LEVEL = 0.4` to `mix.ts` and `AudioEngine.setDuck(on)`; the engine calls an injected `{ setDuck(on) }` port on speak and on `onend`, so it never imports `AudioEngine`
    - Add `src/game/speechEngine.test.ts` with a fake `speechSynthesis`: Property 7 (never two utterances at once), Property 8 (`pickVoice` local-only, `en-IN` first), silence with no voice and the game still working, voices loading late, nothing before the first gesture, Mute on and cancel, ducking on and off, and no network request
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.18, 3.19, 3.20, 3.22_
  - [x] 2.3 Wire speech into boot and update the README
    - In `boot.ts`, keep one `SpeechMemory`, call `speechFor(previous, next, clock.nowMs(), memory)` beside the existing `cues`/`audio.onCue` hook in `onRenderStateChanged`, store the returned memory and pass each utterance to `SpeechEngine.say`; call `SpeechEngine.onFirstGesture()` next to `audio.onFirstGesture()`, `SpeechEngine.setMuted` next to `audio.setMuted`, and give the engine the real `speechSynthesis` only in a browser
    - Add the sentence to the README section "Art and sound sources": spoken prompts use the browser's built-in text-to-speech, with local voices only
    - Add a unit test with a fake clock, fake `speechSynthesis` and a scripted `RenderState` sequence: the planner output reaches the engine, a muted game says nothing, and the README sentence is present
    - _Requirements: 3.4, 3.18, 3.21, 3.22_
  - [x] 2.4 Checkpoint: slice 2 checks, commit, push, CI
    - Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`; commit only if all four pass
    - One commit with a summary line, a short list of what changed and the test counts; stage only intended files
    - Push to `origin main`, run `gh run watch`, and report the result; fix a CI failure before starting group 3
    - Ask the user if questions arise.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.7_

- [x] 3. Form meter (slice 3)
  - [x] 3.1 Add the form meter function, the detector bridge getters and the live frame path
    - Add `src/game/formMeter.ts` with `formMeter(moveId, mode, frame, thresholds, profile, phase, side, previous?)` returning `{ kind: 'rep' | 'hold' | 'none' }` views: rep moves from `getRepMove(...).sample`, `measureFrame`, the channel's enter threshold and the profile's `neutralAngles` baseline (D6), clamped to 0..1, a duplicated 3-line `crosses()` (D7), `lungeBlocked` for `ashva-vadivu` from `enterAllowed`; hold moves from `HOLD_EVALUATORS`; `none` for an unknown move; the previous view returned unchanged on a low-visibility frame
    - Add `DetectorBridge.holdPhase()` and `DetectorBridge.getThresholds()` (D8); have the `realCamera` factory in `main.ts` resolve one `ThresholdConfig` and pass it to both `MoveDetector` and `DetectorBridge` (D9)
    - Compute the meter in `SessionController.publish()` the same way `buildShadow()` is computed and hand it to the scene and overlay as a separate `meter?: FormMeterView` argument, never a `RenderState` field; no meter in Keyboard_Mode
    - Add `src/game/formMeter.test.ts`: Property 9 (clamped, 0 at baseline, 1 at the threshold, monotone), Property 10 (`lungeBlocked` exactly when the own knee is past `lunge.bentDeg` and the other knee also bent blocks entry, with no jump), Property 12 (a low-visibility frame holds the last view and adds no `passed`), hold `inPosition` with the entry and keep tolerances, `none` for unknown moves, no meter in Keyboard_Mode, and an update within 150 ms of a new frame (fake clock)
    - _Requirements: 1.1, 1.2, 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 4.9, 4.10_
  - [x] 3.2 Render the meter in the Right_Panel
    - Add `'meter'` to the `right` case of `partsOf('compact', ...)` in `src/ui/hudLayout.ts`, after `'hud'` (D10); keep the existing shape of `partsOf` and `regionsOf`
    - Render a thin bar with a marker at the Enter_Threshold and a gold fill past it for rep moves, and "In position" in gold or "Adjust" in plain colour for hold moves, in `src/ui/overlayController.ts` and `src/ui/overlayStyles.ts`; use no red and no failure words, and follow the Flash_Rule with no pulsing
    - Add the meter strings ("In position", "Adjust", the Lunge_Hint "Keep your back leg long.") to `src/session/texts.ts`, following culture.md and safety.md
    - Add unit tests: bar fill follows the view, the marker and gold state, the hold words, nothing shown for `none` or in Keyboard_Mode, no red colour in the meter styles, and the meter adds no entry above 3 flashes per second to `flashBudget.ts`
    - _Requirements: 1.6, 4.1, 4.3, 4.8, 4.10, 4.13_
  - [x] 3.3 Add the lunge hint with its rate limit, shown and spoken
    - Show the Lunge_Hint in the Right_Panel when `lungeBlocked` is true, at most once per 8000 ms; add a `hint` utterance for it to `speechFor.ts` using the same per-kind memory, so the spoken and the shown hint share one limit
    - Add tests: Property 11 (over a long run of continuously blocked frames, the hint is shown and spoken at most once per 8000 ms of simulated time), the hint does not change what counts, and the hint text is in `texts.ts` and at most 15 words
    - _Requirements: 3.14, 4.5, 4.6_
  - [x] 3.4 Add development logging and prove it is absent from `dist`
    - Log the Meter_Value and the threshold once per second behind `if (import.meta.env.DEV)` in `src/game`, and for a lunge both knee angles and the blocked reason; load it by a dynamic import gated like `loadDevTools`; never log from `src/detector/`
    - Add `'formMeterLog'` (and any other new log identifier) to `DEV_IDENTIFIERS` in `tests/build/no-dev-code.test.ts`, so the test fails if the built JavaScript contains it
    - Add a unit test that the log fires once per second in a development build with a fake clock and stays silent when the DEV flag is false
    - _Requirements: 4.11, 4.12_
  - [x] 3.5 Test the Right_Panel fit with the meter at the eight Fit_Sizes
    - Extend `tests/layout/overflow.test.ts` and `tests/layout/hud-region.test.ts` so the Right_Panel count includes the meter line (rep bar, hold word and the Lunge_Hint text) at the eight Fit_Sizes and at aspects 1.53 and 2.25: the text fits its 34% width budget, does not intersect the Sun_Path, a Ghost_Box or the Mirror_View, and no text shrinks
    - If a size fails, fix the layout (not a threshold or fixture) and record the reason in `design.md` first
    - _Requirements: 2.9, 4.1, 4.3, 4.5_
  - [x] 3.6 Checkpoint: slice 3 checks, commit, push, CI, deploy
    - Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`; commit only if all four pass
    - One commit with a summary line, a short list of what changed and the test counts; stage only intended files
    - Push to `origin main`, run `gh run watch` until CI and the deploy job are green, and report the result; fix a CI failure before starting group 4
    - Ask the user if questions arise.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.7, 5.1_

- [ ] 4. Live check on the deployed site (slice 4)
  - [~] 4.1 Run the live check and report it honestly
    - After the slice 3 deploy, run a Playwright or Chrome script (kept under `.vitest/live/`, not committed) against the Live_Site: HTTP 200 for the page, the art files and the MediaPipe files; the CSP meta tag is present; only the `roshanoommenreji.github.io` origin is requested; Keyboard_Mode reaches the first move
    - Try once with Chrome's `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` flags: start Camera_Mode and confirm framing shows the Mirror_View. If the fake camera cannot be driven, report that the camera check was not done and why, and do not claim it passed
    - Report each result as passed, failed or not done; on a failure, fix it in a new task, not by editing a fixture or threshold
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 5.6_
  - [~] 4.2 Write the log entry and the final report
    - Add an entry to `docs/kiro-log.md` for spec 5, with no personal details, local paths or account IDs
    - Report what changed, test counts, CI status, the live check results, risks and any decision needed; one commit, push to `origin main`, `gh run watch` green
    - Ask the user if questions arise.
    - _Requirements: 1.7, 5.1_

## Notes

- All tests are required. Nothing in this plan carries a `*`.
- Each task lists the requirement clauses it covers.
- Properties 1 to 3 (1.1), 4 to 6 (2.1), 7 and 8 (2.2), 9, 10 and 12 (3.1), and 11 (3.3) run at least 100 iterations with `fast-check`, tagged `Feature: player-feedback, Property N: <title>`.
- Checkpoints are the only tasks that commit and push, so each group is one commit.
- The live check (4.1) reports honestly when the fake camera cannot be driven.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3"] },
    { "id": 2, "tasks": ["1.4"] },
    { "id": 3, "tasks": ["1.5"] },
    { "id": 4, "tasks": ["2.1", "2.2"] },
    { "id": 5, "tasks": ["2.3"] },
    { "id": 6, "tasks": ["2.4"] },
    { "id": 7, "tasks": ["3.1"] },
    { "id": 8, "tasks": ["3.2"] },
    { "id": 9, "tasks": ["3.3", "3.4", "3.5"] },
    { "id": 10, "tasks": ["3.6"] },
    { "id": 11, "tasks": ["4.1"] },
    { "id": 12, "tasks": ["4.2"] }
  ]
}
```
