# Implementation Plan: Haunted UI and Audio

## Overview

Six vertical slices, in the kickoff's order: art/scene/sun/ghosts, sound, move figures, title/overlay/dawn, player shadow, hook/README/readability. Each slice ends with `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` passing, one commit with the test counts, a push to `origin main`, and a `gh run watch` check of CI before the next slice starts. Property tests are optional (`*`) except the two required ones (Property 1, Property 2); Property 3 (Voice_Budget) is optional per the design. TypeScript throughout, matching the rest of the repository.

Cut order if time runs short: player shadow (slice 5) first, then the compact-HUD Figure (task 3.3), then fireflies and mist (task 1.6). Never cut sound, mute, reduced motion or the README disclosure (slices 2, 4's mute parts, and 6's README part).

## Tasks

- [ ] 1. Art, scene, sun and ghosts
  - [ ] 1.1 Copy the Art_Set and wire art loading
    - Copy the 10 files from `..\art\ready\*.webp` into `public/art/` (first and only file-copy step of this spec)
    - Add `src/game/assets/artUrl.ts` (`artUrl(file)`), add the new ids to `src/game/assets/manifest.ts`, keep every existing placeholder id and drawer working
    - _Requirements: 1.1, 1.2, 1.5_
  - [ ]* 1.2 Unit test art loading and the build/CSP checks
    - Test `artUrl` against a couple of `BASE_URL` values; test that `public/art` has exactly the 10 named files, the four image sizes and a total under 3,000,000 bytes
    - Extend `tests/build/no-dev-code.test.ts` for the built `art/*.webp` files and their byte lengths; extend `tests/hygiene/csp.test.ts` to confirm the policy string is unchanged
    - _Requirements: 1.1, 1.3, 1.4_
  - [ ] 1.3 Update `storyMath.ts`: bottom-anchored cover transform, new sun and ghost constants
    - Add `coverTransform`, change `SUN_Y_HIDDEN` to 680, change `SUN_PATH_BOX` to the roofline-clipped box, change `GHOST_CENTRES` to x 330/640/1450
    - Keep `sunY`, `ghostAlpha`, `lampScale`, `skyColor` signatures unchanged
    - _Requirements: 2.5, 3.2, 3.5, 5.1, 19.1_
  - [ ]* 1.4 Unit test the new geometry
    - Table test over the House_Safe_Range sizes (1280x800, 1366x768, 1920x1080, 1600x800, plus the two boundary aspects 1.53 and 2.0): house x-span and the scene bottom are never cropped
    - Table test: sun disc fully behind the roofline at height 0, `SUN_PATH_BOX`/`GHOST_BOXES` values match the design table
    - _Requirements: 2.6, 3.3, 19.1_
  - [ ] 1.5 Draw the scene layers: Full_Layer, stars, sun, Front_Layer, ghosts, lamp with the new art and positions
    - Implement the fixed depth order, the code-drawn sun texture and glow, ghost images at the new centres, lamp at (1600, 650)
    - Implement `smoothedSunHeight` and wire it into the Full/Front layer alpha and the sun's y
    - Implement `pickRenderer`/`loadedKeys` fallback to the existing placeholder drawers on a load error
    - _Requirements: 1.6, 2.1, 2.2, 2.3, 2.4, 3.1, 3.4, 3.6, 4.6_
  - [ ]* 1.6 Draw stars, fireflies, mist and ghost motion (cuttable: fireflies and mist first)
    - Add `src/game/ghostMotion.ts` (sway/stomp/dart) and wire it into ghost positions
    - Add the star field, fireflies and mist with their fade curves
    - _Requirements: 2.8, 4.1, 4.2, 4.3, 5.2_
  - [ ]* 1.7 Unit test scene math and ghost motion
    - Test `smoothedSunHeight` (monotone toward target, bounded per-frame change) and the crossfade alpha function over a sweep of sun heights
    - Test `ghostOffset` clamps to the documented largest motion per ghost, and that `GHOST_BOXES` (built from centres + largest motion) do not intersect the Compact_Band or the Sun_Path at the House_Safe_Range sizes (extend `tests/layout/hud-region.test.ts`)
    - _Requirements: 2.2, 2.3, 5.3_
  - [ ] 1.8 Checkpoint — ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 2. Sound
  - [ ] 2.1 Implement the cue function
    - Add `src/game/cues.ts` with the `Cue` type and `cues(prev, next)` per the design pseudocode, covering every Cue kind and the fixed output order
    - _Requirements: 7.1, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11_
  - [ ]* 2.2 Unit and property test the cue function
    - **Property 1: No cue from an unchanged state**
    - **Validates: Requirements 7.2**
    - Example tests for each Cue kind (one transition per kind), and for `sessionReset` being exclusive of every other Cue in the same call
    - _Requirements: 7.3 to 7.11_
  - [ ] 2.3 Implement the audio engine lifecycle and the limiter
    - Add `src/game/audio/audioEngine.ts` (lazy context creation on first gesture, mute, suspend/resume, silent-on-failure, master gain plus `DynamicsCompressorNode` limiter)
    - Add `src/game/audio/mix.ts` (Voice_Budget ledger, phase gain table, ambience crossfade curve)
    - Wire the first-gesture listener in `boot.ts`/`main.ts` and a `toggleMute` UI action handled outside `SessionMachine`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 9.3, 9.5_
  - [ ]* 2.4 Unit and property test the audio engine with a fake `AudioContextLike`
    - **Property 3: The Voice_Budget is never exceeded**
    - **Validates: Requirements 8.9**
    - Unit tests: no context before the first gesture; mute zeroes gain and is never persisted; suspend/resume on visibility change; silent mode on a thrown error; repeat Cue of the same kind while sounding is dropped
    - _Requirements: 8.2, 8.4, 8.5, 8.6, 8.8, 8.10_
  - [ ] 2.5 Implement the voice specs and sound content
    - Add `src/game/audio/voices.ts` with the `VoiceSpec` table for every Cue kind and both ambiences, per the design's sound-shape table
    - Wire `AudioEngine.onCue`/`onAmbience` to look up and schedule these specs
    - _Requirements: 9.1, 9.2, 9.4, 9.6_
  - [ ]* 2.6 Unit test voice specs
    - Table test: every Cue kind has a `VoiceSpec` with the right oscillator/noise shape, duration and peak gain; `heldSecond` pitch rises with held seconds and is capped; bird chirps capped at 2 concurrent; no Cue kind is mapped to a "miss" sound because no such mapping exists
    - _Requirements: 9.1, 9.2, 9.4, 9.6_
  - [ ] 2.7 Wire the Mute button and the `M` key into the overlay
    - Add the `toggleMute` button to every screen's view model/overlay region, and the `M` key to the existing keyboard input path, ignoring key repeat
    - _Requirements: 8.3_
  - [ ]* 2.8 Unit test the Mute control
    - Test the button appears on every screen's view model and that `M` toggles once per keydown, not on repeat
    - _Requirements: 8.3_
  - [ ] 2.9 Checkpoint — ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 3. Move figures
  - [ ] 3.1 Implement the figure module
    - Add `src/game/figures.ts`: `FigureJoints`, `Figure`, `mirror`, `interpolateFigure`, and the nine authored `Figure`s with the joint angles from the design's "Specific pose notes"
    - _Requirements: 10.1, 10.6, 10.7, 10.8, 10.9, 10.10_
  - [ ]* 3.2 Figure threshold test and angle-budget test
    - Build a `PoseFrame` from each move's `target` (and its mirror) using the `bodyPose`-style mapping, run it through `measureFrame`/`getRepMove`/`HOLD_EVALUATORS`, and assert the move's own enter thresholds pass, for all nine moves and both sides
    - Test every authored angle sits within the move's enter threshold plus 15 degrees, read from the same `DEFAULT_THRESHOLDS` constants
    - _Requirements: 10.4, 10.5, 10.10_
  - [ ] 3.3 Draw the Figure in the Intro_Card and, if it fits, the Compact_Step (cuttable: the compact-HUD figure)
    - Draw the full-size animated Figure in the Figure_Reserve of the Intro_Card, mirrored every second cycle for a sided move, skipping the animation when `prefers-reduced-motion` is set
    - Add the small Compact_Step Figure behind a fit check reusing the Shadow-style box logic
    - _Requirements: 10.2, 10.3, 10.11_
  - [ ] 3.4 Implement and draw the calibration figure
    - Author the static calibration `Figure` (arms relaxed) and draw it next to `CALIBRATING_LINE`
    - _Requirements: 11.1_
  - [ ]* 3.5 Unit test the calibration figure and extend the overflow estimate
    - Test the calibration figure's joint angles against `squat.straightDeg`, 30 degrees of shoulder abduction and `arm.straightDeg`
    - Add the calibrating-card Figure block and the Intro_Card Figure_Reserve block to the existing overflow-estimate test at the four fit sizes
    - _Requirements: 11.2, 11.3_
  - [ ] 3.6 Checkpoint — ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Title, overlay style and dawn
  - [ ] 4.1 Add the title hook, Malayalam word and ghost Captions to `texts.ts`
    - Add `TITLE_MALAYALAM`, `TITLE_HOOK`, `GHOST_FLEE_CAPTIONS` with the final (user-approved) wording within the character budget
    - _Requirements: 6.4, 13.2, 13.3, 19.4_
  - [ ]* 4.2 Unit test the new texts
    - Extend the existing text-rule test (no shaming, the denylist) to cover the Captions and the hook line; test the Malayalam constant is exactly the five named code points
    - _Requirements: 6.4, 13.2, 13.3_
  - [ ] 4.3 Add the Dock_Panel layout and carved-wood style tokens
    - Add `DOCK_PANEL_TITLE`/`DOCK_PANEL_BREATH_DAWN` constants and the `'dock'` region/layout to `hudLayout.ts`
    - Add the carved-wood gradient/border/shadow tokens to `theme.ts` and the Dock_Panel CSS to `overlayStyles.ts`, keeping every existing class and token in place
    - _Requirements: 14.1, 14.3, 14.4, 14.8_
  - [ ]* 4.4 Unit test the carved-wood contrast and the Dock_Panel geometry
    - Extend `theme.test.ts` for the new gradient's lightest stop against every text colour (7:1)
    - Extend `tests/layout/overflow.test.ts` for the three Dock_Panels at the four fit sizes, and `tests/layout/hud-region.test.ts` for the Dock_Panel vs. the sun disc at sun height 0.84
    - _Requirements: 14.2, 14.5, 14.6_
  - [ ] 4.5 Wire the title screen and the Mute_Button layout bounds
    - Draw the title Dock_Panel content (headline, Malayalam word, hook, Begin, REST_WELL variant) and the drifting-ghost title scene
    - Position the Mute_Button and prove it avoids the Compact_Band, Intro_Card_Region, Sun_Path and Ghost_Boxes
    - _Requirements: 13.1, 13.4, 13.5, 13.6, 14.7_
  - [ ]* 4.6 Unit test the title and Mute_Button layout
    - Test the title Dock_Panel is exempt from the ghost box-intersection check; test the Mute_Button rect against the other regions at every tested size
    - _Requirements: 13.6, 14.7_
  - [ ] 4.7 Wire the dawn screen: sun swell, birds, staggered Captions
    - Implement the 3 s glow-swell tween on the `dawn` Cue, the capped bird sprites per `Effects_Level`, and the 700 ms-staggered Caption queue for any ghost still present
    - _Requirements: 3.7, 15.1, 15.3, 15.4_
  - [ ]* 4.8 Property test ghost-flee and dawn cue counts, and unit test the dawn visuals
    - **Property 2: At most one flee per ghost, exactly one dawn per session**
    - **Validates: Requirements 6.8**
    - Unit test the bird cap table and the Caption queue order (Yakshi, Odiyan, Chathan)
    - _Requirements: 6.6, 6.7, 15.3, 15.4_
  - [ ] 4.9 Checkpoint — ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 5. Player shadow (cuttable first if time is short)
  - [ ] 5.1 Implement `shadowLayout.ts` and widen the scene-target signature
    - Add `shadowFromPoseFrame`, `shadowGapRect`, `shadowFits`, and the `ShadowJoints` type
    - Widen `SceneTarget.applyRenderState` to take an optional `shadow` argument; have `SessionController` build and pass it without changing `RenderState` or `toRenderState`
    - _Requirements: 12.1, 12.6_
  - [ ]* 5.2 Unit test shadow layout and tracking-lost detection
    - Test `shadowGapRect`/`shadowFits` against the Left_Panel/Right_Panel at the four fit sizes; test the 600 ms/0.5-visibility tracking-lost rule
    - _Requirements: 12.1, 12.4, 12.6_
  - [ ] 5.3 Draw the Shadow in the scene
    - Draw mirrored joints and bones only (no video) in the Shadow_Gap when it fits, dimmed to 30% while tracking is lost, skipping added glow pulsing under `prefers-reduced-motion`
    - _Requirements: 12.2, 12.3, 12.7, 12.8_
  - [ ]* 5.4 Unit test the Shadow's box against every other region
    - Test the Shadow box never intersects the Left_Panel, Right_Panel, Sun_Path, Ghost_Boxes, Mute_Button or Caption lane at the four fit sizes
    - _Requirements: 12.5_
  - [ ] 5.5 Checkpoint — ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Hook, README, readability pass
  - [ ] 6.1 Add the Kiro hook and the README disclosure
    - Add `.kiro/hooks/review-texts.json` (PostFileSave, matcher on `src/session/texts.ts`, agent action reviewing against `culture.md`/`safety.md`), UTF-8 no BOM
    - Add the "Art and sound sources" section to `README.md` with the exact wording of Requirement 18.1
    - _Requirements: 18.1, 18.2, 18.3_
  - [ ]* 6.2 Unit test the hook file and the README section
    - Test the hook JSON parses, has no BOM, and its `matcher` matches `src/session/texts.ts` and no other tracked file
    - Extend the hygiene test to confirm the README sentence exists
    - _Requirements: 18.1, 18.2_
  - [ ] 6.3 Implement the effects governor and wire it to the particle caps
    - Add `src/game/effectsGovernor.ts` and `src/game/flashBudget.ts`; wire the particle caps table into every emitter's config and the `prefers-reduced-motion` read (once at boot, and on change) into the scene
    - _Requirements: 16.1, 16.2, 17.1, 17.2, 17.3, 17.4, 17.5_
  - [ ]* 6.4 Unit test the effects governor and the flash-rate budget
    - Test `nextEffectsLevel` steps down after 3 s under 30 fps, never steps up, ignores a hidden-tab gap, and is forced to `still` by `prefers-reduced-motion`
    - Test every effect in `flashBudget.ts` is at or under 3 changes per second, and a combined test over the full Cue vocabulary at the fastest rate the session machine can produce finds no 1 s window with more than 3 qualifying flashes
    - _Requirements: 16.3, 16.4, 17.2, 17.3, 17.4_
  - [ ] 6.5 Extend the boundary and hygiene tests to the new files
    - Add every new pure module's path to the ESLint boundary test's forbidden-import list; confirm the hygiene test scans `public/art/` paths correctly (binary, skipped) and every new `.ts`/`.md`/`.json` file (text, scanned)
    - _Requirements: 21.3, 21.4, 21.5_
  - [ ] 6.6 Checkpoint — ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
  - [ ] 6.7 Readability pass and screenshots
    - Run the game at 1366x768 and 1920x1080 by hand (or headless Chrome/Edge if available on the machine, with no new dependency added); capture the title, an Intro_Card, a playing step, a hinted step, breath and dawn at both sizes into `.vitest/shots/`
    - If no headless browser is available, report that and list the screens for the user to capture by hand
    - _Requirements: 20.1, 20.2, 20.3_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster pass; the required property tests (2.2's Property 1, 4.8's Property 2) are not marked optional because Requirement 26-style property coverage of this spec's own correctness properties is required by the design, but the implementing *task* itself follows the same "optional sub-task" convention as game-session only for the genuinely skippable extras (Property 3 in task 2.4, and every example/unit sub-task not load-bearing for a slice's own checkpoint).
- Each numbered top-level task is one commit, with the four checks (`npm test`, `npm run typecheck`, `npm run lint`, `npm run build`) passing first and the test counts in the commit message, pushed to `origin main`, with CI watched via `gh run watch` before the next task starts.
- No task copies or references any file outside `public/art/<the ten named files>`; no other image or audio file is added anywhere in the repository.
- Task 1.1 is the only file-copy step in this plan; every other task writes code, tests, data or documentation.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "1.5"] },
    { "id": 3, "tasks": ["1.6"] },
    { "id": 4, "tasks": ["1.7"] },
    { "id": 5, "tasks": ["1.8"] },
    { "id": 6, "tasks": ["2.1"] },
    { "id": 7, "tasks": ["2.2", "2.3"] },
    { "id": 8, "tasks": ["2.4", "2.5"] },
    { "id": 9, "tasks": ["2.6", "2.7"] },
    { "id": 10, "tasks": ["2.8"] },
    { "id": 11, "tasks": ["2.9"] },
    { "id": 12, "tasks": ["3.1"] },
    { "id": 13, "tasks": ["3.2", "3.4"] },
    { "id": 14, "tasks": ["3.3", "3.5"] },
    { "id": 15, "tasks": ["3.6"] },
    { "id": 16, "tasks": ["4.1"] },
    { "id": 17, "tasks": ["4.2", "4.3"] },
    { "id": 18, "tasks": ["4.4", "4.5"] },
    { "id": 19, "tasks": ["4.6", "4.7"] },
    { "id": 20, "tasks": ["4.8"] },
    { "id": 21, "tasks": ["4.9"] },
    { "id": 22, "tasks": ["5.1"] },
    { "id": 23, "tasks": ["5.2", "5.3"] },
    { "id": 24, "tasks": ["5.4"] },
    { "id": 25, "tasks": ["5.5"] },
    { "id": 26, "tasks": ["6.1", "6.3"] },
    { "id": 27, "tasks": ["6.2", "6.4"] },
    { "id": 28, "tasks": ["6.5"] },
    { "id": 29, "tasks": ["6.6"] },
    { "id": 30, "tasks": ["6.7"] }
  ]
}
```
