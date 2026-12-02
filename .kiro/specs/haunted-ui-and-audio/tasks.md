# Implementation Plan: Haunted UI and Audio

## Overview

Six vertical slices, in the kickoff's order: art/scene/sun/ghosts, sound, move figures, title/overlay/dawn, player shadow, hook/README/readability. The user runs slices 1 to 6 without stopping. Each slice ends with `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` passing, one commit with the test counts, a push to `origin main`, and a `gh run watch` check of CI before the next slice starts. TypeScript throughout, matching the rest of the repository.

Slice 1 also builds the effects levels, the particle caps and the flash table (tasks 1.9 to 1.11), so every later effect is built on them.

Tests marked with `*` are optional. These tests are required and carry no `*`: Requirement 1.3 and 1.4 (build, CSP), 2.6, 3.3 and 5.3 (geometry), 10.4, 10.5 and 11.2 (figures against the detector's thresholds), 14.2 (contrast), 14.5 (panel fit), 16.3 and 16.4 (the flash limit), and the two required properties, Property 1 (7.2) and Property 2 (6.8). Property 3 (the Voice_Budget, 8.9) is optional.

Cut order if time runs short: player shadow (slice 5) first, then the compact-HUD Figure (inside task 3.3), then fireflies and mist (task 1.13). Stars and ghost motion (task 1.6) are required. Never cut sound, mute, reduced motion or the README disclosure (slices 2, 4's mute parts, 1's effects levels and 6's README part).

If one Figure cannot meet the detector's thresholds after a fair try, that move is drawn without a Figure (said in the commit message and the checkpoint report, and named in the test's "no figure" list), and no threshold is changed (Requirement 10.12).

## Tasks

- [x] 1. Art, scene, sun and ghosts
  - [x] 1.1 Copy the Art_Set and wire art loading
    - Copy the 10 files from `..\art\ready\*.webp` into `public/art/` (first and only file-copy step of this spec)
    - Add `src/game/assets/artUrl.ts` (`artUrl(file)`), add the new ids to `src/game/assets/manifest.ts`, keep every existing placeholder id and drawer working
    - _Requirements: 1.1, 1.2, 1.5_
  - [x] 1.2 Unit test art loading and the build, CSP and network checks (required)
    - Test `artUrl` against a couple of `BASE_URL` values; test that `public/art` has exactly the 10 named files, the four image sizes and a total under 3,000,000 bytes
    - Extend `tests/build/no-dev-code.test.ts` for the built `art/*.webp` files and their byte lengths, and to scan the built JavaScript and HTML for any absolute `http` or `https` URL other than the allowed namespace strings (this is the test that covers 21.2); extend `tests/hygiene/csp.test.ts` to confirm the policy string is unchanged
    - Covers 21.2 (no network call): `tests/build/no-dev-code.test.ts` and `tests/hygiene/csp.test.ts`
    - _Requirements: 1.1, 1.3, 1.4, 21.2_
  - [x] 1.3 Update `storyMath.ts`: the cover transform, canvas CSS, sun, ghost and lamp constants
    - Add `coverTransform(W, H)` as in the design (bottom-anchored, top crop at most 120 logical px then bottom crop, house-fit scale `W/1652.4` below aspect 1.53, continuous at both ends) and `canvasCss(transform)`; apply the canvas through CSS with `Scale.NONE`, and keep `envelopeTransform` only if another caller needs it, otherwise remove it
    - Change `SUN_Y_HIDDEN` to 675 (design decision A18) and `SUN_PATH_BOX` to y 562; change `GHOST_CENTRES` to x 330, 640 and 1450; add `GHOST_HEIGHTS` (440, 430, 370) and build `GHOST_BOXES` from the scaled sizes plus the largest motion (the table in the design, not the files' pixel sizes); add the `LAMP` box (centre x 1640, bottom 1020, 560 high, 215 wide)
    - Keep `sunY`, `ghostAlpha`, `lampScale`, `skyColor` signatures unchanged
    - Add the pure `blendSky(colours, alphas)` for the Sky_Fill
    - _Requirements: 2.5, 2.9, 2.10, 3.2, 3.5, 4.6, 5.1, 5.6, 19.1_
  - [x] 1.4 Unit test the new geometry (required)
    - Table test of `coverTransform` at the eight Fit_Sizes and at aspects 1.53 and 2.25: house x-span 153.6 to 1785.6 inside the visible x range, top crop at most 120, every y from 120 to 960 visible
    - Exact crop values at aspect 1.53 (1530 by 1000), 2.25 (1800 by 800) and one value outside each end, 1.40 (1400 by 1000) and 2.40 (1920 by 800), and continuity at both range ends; `canvasCss` gives the matching left, top, width and height
    - Table test: sun disc fully behind the roofline at height 0; `SUN_PATH_BOX` and `GHOST_BOXES` equal the design table; every box within y 125 to 645
    - Lamp box and glow (radius 140) inside the visible x range at aspect 1.53, clear of the breath Dock_Panel (right edge 1373 at 1.53, 1440 at 2.25), y 460 to 960 visible at every size
    - _Requirements: 2.6, 2.9, 2.10, 2.11, 3.3, 4.7, 5.6, 19.1_
  - [x] 1.5 Draw the scene layers: Full_Layer, stars' layer slot, sun, Front_Layer, ghosts, Sky_Fill
    - Implement the fixed depth order, the code-drawn sun texture and glow, ghost images at the scaled sizes and bottom anchors of the design, and the canvas CSS position and the Sky_Fill background from `coverTransform` on load and on every window resize
    - Implement `smoothedSunHeight` and wire it into the Full/Front layer alpha and the sun's y
    - Implement `pickRenderer`/`loadedKeys` fallback to the existing placeholder drawers on a load error
    - Every effect added here takes its level and cap from task 1.9
    - _Requirements: 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 2.10, 3.1, 3.4, 3.6_
  - [x] 1.6 Draw stars and ghost motion (required)
    - Add `src/game/ghostMotion.ts` (Yakshi sway, Odiyan stomp with a smoke puff, Chathan darts, clamped to the largest motion of the design table) and wire it into ghost positions; at the `still` level no sway, stomp, dart or shake, only gentle fades
    - Add the star field with its twinkle and its fade to nothing by sun height 0.9
    - _Requirements: 2.8, 4.1, 5.2, 5.5_
  - [x] 1.7 Unit test ghost motion and the ghost boxes (required)
    - Test `ghostOffset` clamps to the documented largest motion per ghost and returns zero at the `still` level
    - Extend `tests/layout/hud-region.test.ts`: the three `GHOST_BOXES` do not intersect the Compact_Band (top edge 0.60) or the Sun_Path at the eight Fit_Sizes and at aspects 1.53 and 2.25, and lie inside the visible part of the scene
    - _Requirements: 5.2, 5.3, 5.5, 5.6_
  - [x] 1.9 Build the effects levels, particle caps and flash table
    - Add `src/game/effectsLevel.ts` (the `EffectsLevel` type, the caps table 120, 50, 0, 0, strictly falling), `src/game/effectsGovernor.ts` (`nextEffectsLevel`: lowers one step after 3 s under 30 fps, never raises, ignores frames after a hidden tab, forced to `still` by Reduced_Motion) and `src/game/flashBudget.ts` (one table of every effect that changes brightness by more than 10%, with its rate per second)
    - Read `prefers-reduced-motion` once at boot and again when it changes, and expose the level to the scene; each emitter takes its cap from the table as it is built
    - Pure modules: no Phaser, no DOM global, no storage
    - _Requirements: 16.1, 16.2, 16.3, 17.1, 17.2, 17.3, 17.4, 17.5_
  - [x] 1.10 Unit test the flash limit (required)
    - Test every effect in `flashBudget.ts` changes brightness by more than 10% at most 3 times per second at every level, and a combined test over the full Cue vocabulary at the fastest rate the session machine can produce (bounded by the 400 ms rep minimum and the hold ticks) finds no 1 s window with more than 3 qualifying flashes
    - _Requirements: 16.3, 16.4_
  - [ ]* 1.11 Unit test the effects governor and the caps
    - Test `nextEffectsLevel` steps down after 3 s under 30 fps and restarts the count at 30 fps or more, never steps up, ignores a hidden-tab gap, and is forced to `still` by Reduced_Motion; test the caps table is strictly falling
    - _Requirements: 16.1, 16.2, 17.1, 17.2, 17.3, 17.4_
  - [ ]* 1.12 Unit test scene math
    - Test `smoothedSunHeight` (monotone toward target, no overshoot, change under 0.02 per 16 ms frame, zero on return to the title) and the crossfade alpha function over a sweep of sun heights (Full_Layer and Front_Layer share one alpha); test no star is visible at sun height 0.9 or above
    - _Requirements: 2.2, 2.3, 2.4, 2.8_
  - [x]* 1.13 Draw fireflies and mist (cuttable, the only cuttable night life)
    - Add the fireflies (fade out between sun height 0.2 and 0.7; at most 14 at `full`, 6 at `reduced`) and the mist between the Front_Layer and the ghosts (fade out between 0.3 and 0.8; drifting at `full`, still at `reduced` and `still`, none at `minimal`), each capped by the table of task 1.9
    - _Requirements: 4.2, 4.3_
  - [x] 1.14 Apply the approved game-session changes in code and tests
    - Change `COMPACT_BAND.y0` from 0.61 to 0.60 in `src/ui/hudLayout.ts` and update `src/ui/hudLayout.test.ts` for it (the 64%, 34% and 0.98 stay)
    - Add the four fit sizes 1366 by 650, 1536 by 730, 1920 by 945 and 1280 by 670 to `tests/layout/overflow.test.ts` and `tests/layout/hud-region.test.ts` (eight Fit_Sizes), with the band height 0.38; replace the 4:3 case by the crop tests of task 1.4
    - Expect the overflow estimate to pass at all eight sizes (the offer with a hint: 247 and 255 px available); if a string still does not fit, report the string and size and stop, do not shrink text
    - Covers 19.2 together with the unchanged tests `src/ui/hudLayout.test.ts` and `src/ui/theme.test.ts`
    - _Requirements: 14.3, 19.1, 19.2_
  - [x] 1.15 Draw the lamp and the ghost opacity
    - Draw the lamp at centre x 1640, bottom y 1020, 560 high; draw the flame glow following `lampScale` of the breath progress (swell over 4 s, fade over 6 s) with a flicker of at most 8% on the glow's alpha only; glow radius at most 140
    - Draw each ghost with opacity `presence` times 0.8 (`ghostAlpha`)
    - _Requirements: 4.4, 4.5, 4.6, 5.4_
  - [x] 1.8 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Final check of 21.6 for this slice: the four commands pass, one commit with the test counts, push, `gh run watch` green.

- [x] 2. Sound
  - [x] 2.1 Implement the cue function
    - Add `src/game/cues.ts` with the `Cue` type and `cues(prev, next)` per the design pseudocode, covering every Cue kind and the fixed output order
    - Pending from task 1.10: replace the `it.todo` in `src/game/flashLimit.test.ts` ("combined over the Cue vocabulary") with the real test. Feed every Cue kind through `cues()` at the fastest cadence the session machine can produce (400 ms rep minimum, hold ticks), map each Cue to its `flashBudget.ts` effect, and assert no 1 s window holds more than 3 qualifying flashes system-wide (Requirement 16.4). The per-effect table sums above 3 if every effect peaks together, and three ghosts can each flinch every 350 ms, so the scene needs a system-wide limiter or the mapping must show the cadence prevents it
    - _Requirements: 7.1, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11_
  - [x] 2.2 Property test: no cue from an unchanged state (required)
    - **Property 1: No cue from an unchanged state**
    - **Validates: Requirements 7.2**
    - _Requirements: 7.2_
  - [x] 2.3 Implement the audio engine lifecycle and the limiter
    - Add `src/game/audio/audioEngine.ts` (lazy context creation on first gesture, mute, suspend/resume, silent-on-failure, master gain plus `DynamicsCompressorNode` limiter)
    - Add `src/game/audio/mix.ts` (Voice_Budget ledger, phase gain table, ambience crossfade curve)
    - Wire the first-gesture listener in `boot.ts`/`main.ts` and a `toggleMute` UI action handled outside `SessionMachine`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 9.3, 9.5_
  - [ ]* 2.4 Unit and property test the audio engine with a fake `AudioContextLike`
    - **Property 3: The Voice_Budget is never exceeded**
    - **Validates: Requirements 8.9**
    - Unit tests: no context before the first gesture; mute zeroes gain and is never persisted; suspend/resume on visibility change; silent mode on a thrown error; repeat Cue of the same kind while sounding is dropped
    - _Requirements: 8.2, 8.4, 8.5, 8.6, 8.8, 8.10_
  - [x] 2.5 Implement the voice specs and sound content
    - Add `src/game/audio/voices.ts` with the `VoiceSpec` table for every Cue kind and both ambiences, per the design's sound-shape table, and `voiceFor(cue, phase)`: for `ghostFlee` the whoosh plus the comic wobble in the Kalari phase, and the soft whoosh alone in the yoga, breath and dawn phases (a ghost may flinch there with no sound of its own)
    - Wire `AudioEngine.onCue`/`onAmbience` to look up and schedule these specs
    - _Requirements: 9.1, 9.2, 9.4, 9.6, 9.7_
  - [ ]* 2.6 Unit test voice specs
    - Table test: every Cue kind has a `VoiceSpec` with the right oscillator/noise shape, duration and peak gain; `heldSecond` pitch rises with held seconds and is capped; bird chirps capped at 2 concurrent; no Cue kind is mapped to a "miss" sound because no such mapping exists
    - `voiceFor('ghostFlee', 'kalari')` has the wobble layer, and `voiceFor('ghostFlee', phase)` for `yoga`, `breath` and `dawn` has none and the same soft whoosh; no other cue has a comic voice outside the Kalari phase
    - _Requirements: 9.1, 9.2, 9.4, 9.6, 9.7_
  - [x] 2.7 Wire the Mute button and the `M` key into the overlay
    - Add the icon-only `toggleMute` button (a speaker drawn in CSS, no text, no emoji) in the top right corner of every screen, with the accessible names "Mute sound" and "Unmute sound" (two constants this task adds to `texts.ts`), and the `M` key to the existing keyboard input path, ignoring key repeat
    - _Requirements: 8.3_
  - [ ]* 2.8 Unit test the Mute control
    - Test the button appears on every screen's view model, has the two accessible names, and that `M` toggles once per keydown, not on repeat
    - _Requirements: 8.3_
  - [ ]* 2.10 Unit test each Cue and the quiet states
    - Example tests for each Cue kind (one transition per kind, Requirements 7.3 to 7.11) and for `sessionReset` being exclusive of every other Cue in the same call
    - Test a missed rep, a broken hold, a hint, a Skip_Offer and an auto-skip return no Cue beyond what the state change itself implies (Requirement 6.9)
    - _Requirements: 6.9, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 7.10, 7.11_
  - [x] 2.9 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Final check of 21.6 for this slice: the four commands pass, one commit with the test counts, push, `gh run watch` green.

- [x] 3. Move figures
  - [x] 3.1 Implement the figure module
    - Add `src/game/figures.ts`: `FigureJoints`, `Figure`, `mirror`, `interpolateFigure`, and the nine authored `Figure`s with the joint angles from the design's "Specific pose notes"
    - If one Figure cannot meet the detector's thresholds after a fair try, leave that move without a Figure, add it to the explicit "no figure" list and say so in the commit message; never change a threshold
    - _Requirements: 10.1, 10.6, 10.7, 10.8, 10.9, 10.10, 10.12_
  - [x] 3.2 Figure threshold test (required)
    - Build a `PoseFrame` from each move's `target` (and its mirror) using the `bodyPose`-style mapping, run it through `measureFrame`/`getRepMove`/`HOLD_EVALUATORS`, and assert the move's own enter thresholds pass, and that each start pose passes the exit threshold, for all nine moves and both sides
    - Moves on the explicit "no figure" list are named in the test and skipped
    - _Requirements: 10.4, 10.5, 10.12_
  - [x] 3.3 Draw the Figure in the Intro_Card and, if it fits, the Compact_Step (cuttable: the compact-HUD figure)
    - Draw the full-size animated Figure in the Figure_Reserve of the Intro_Card, mirrored every second cycle for a sided move, skipping the animation when `prefers-reduced-motion` is set
    - Add the small Compact_Step Figure behind a fit check reusing the Shadow-style box logic
    - _Requirements: 10.2, 10.3, 10.11_
  - [x] 3.4 Implement and draw the calibration figure
    - Author the static calibration `Figure` (arms relaxed) and draw it next to `CALIBRATING_LINE`
    - _Requirements: 11.1_
  - [x] 3.5 Calibration figure angle test (required)
    - Test the calibration figure's joint angles against `squat.straightDeg`, 30 degrees of shoulder abduction and `arm.straightDeg`
    - _Requirements: 11.2_
  - [ ]* 3.7 Unit test the figure shapes and the angle budget
    - Test every authored angle sits within the move's enter threshold plus 15 degrees, read from the same `DEFAULT_THRESHOLDS` constants; test the specific shapes of the Gaja vadivu, Vrikshasana, Ashva vadivu, leg swing, Virabhadrasana II and Hasta Uttanasana Figures
    - _Requirements: 10.6, 10.7, 10.8, 10.9, 10.10_
  - [ ]* 3.8 Extend the overflow estimate for the Figure blocks
    - Add the calibrating-card Figure block and the Intro_Card Figure_Reserve block to the existing overflow-estimate test at the eight Fit_Sizes
    - _Requirements: 10.3, 11.3_
  - [x] 3.6 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Final check of 21.6 for this slice: the four commands pass, one commit with the test counts, push, `gh run watch` green.

- [x] 4. Title, overlay style and dawn
  - [x] 4.1 Add the title hook, Malayalam word and Captions to `texts.ts`
    - Add `TITLE_MALAYALAM`, `TITLE_HOOK` = "Move with the morning. Send the ghosts home." and `GHOST_FLEE_CAPTIONS` (verbatim: Yakshi "Sunrise? My hair isn't ready!", Odiyan "Fine! I'll come back as a goat.", Chathan "You win. I hid your slippers."); the two Mute accessible names "Mute sound" and "Unmute sound" are already there from task 2.7, and the text tests below cover them
    - _Requirements: 6.4, 8.3, 13.2, 13.3, 19.4_
  - [ ]* 4.2 Unit test the new texts
    - Extend the existing text-rule test (no shaming, the denylist) to cover the Captions and the hook line; test each Caption is at most 36 characters and wraps to at most two lines of the plaque; test the Malayalam constant is exactly the five named code points
    - _Requirements: 6.4, 13.2, 13.3_
  - [x] 4.3 Add the Dock_Panel layout and carved-wood style tokens
    - Add `DOCK_PANEL_TITLE`/`DOCK_PANEL_BREATH_DAWN` constants and the `'dock'` region/layout to `hudLayout.ts`
    - Add the carved-wood gradient/border/shadow tokens to `theme.ts` and the Dock_Panel CSS to `overlayStyles.ts`, keeping every existing class and token in place
    - Update the text of game-session Requirement 24, criterion 6 to name the Dock_Panel for title, breath and dawn
    - _Requirements: 14.1, 14.3, 14.4, 14.8, 19.1_
  - [x] 4.4 Unit test the carved-wood contrast and the Dock_Panel fit (required)
    - Extend `theme.test.ts` for the new gradient's lightest stop against every text colour (7:1)
    - Extend `tests/layout/overflow.test.ts` for the three Dock_Panels at the eight Fit_Sizes (height limits and line widths, title with `REST_WELL`)
    - _Requirements: 14.2, 14.5_
  - [x] 4.5 Wire the title screen and the Mute_Button layout bounds
    - Draw the title Dock_Panel content (headline, Malayalam word, hook, Begin, REST_WELL variant) and the drifting-ghost title scene
    - Position the Mute_Button in the top right corner (a 1.9 em square at the button label size) and prove it avoids the Compact_Band, Intro_Card_Region, Sun_Path, Ghost_Boxes and the Caption_Plaque boxes
    - _Requirements: 13.1, 13.4, 13.5, 13.6, 14.7_
  - [ ]* 4.6 Unit test the title and Mute_Button layout
    - Test the title Dock_Panel is exempt from the ghost box-intersection check; extend `tests/layout/hud-region.test.ts` so the Mute_Button rect is clear of the Compact_Band, Intro_Card_Region, Sun_Path, Ghost_Boxes and the three Caption_Plaque boxes at the eight Fit_Sizes and at aspects 1.53 and 2.25
    - _Requirements: 13.6, 14.7_
  - [x] 4.7 Wire the dawn screen: sun swell, birds, dawn panel, staggered Captions
    - Implement the 3 s glow-swell tween on the `dawn` Cue, the capped bird sprites per `Effects_Level`, the dawn Dock_Panel with the streak line, "Come back tomorrow" and "Continue" (the game-session Requirement 18 texts unchanged), and the 700 ms-staggered Caption queue for any ghost still present
    - _Requirements: 3.7, 15.1, 15.2, 15.3, 15.4_
  - [x] 4.8 Property test: at most one flee per ghost, exactly one dawn per session (required)
    - **Property 2: At most one flee per ghost, exactly one dawn per session**
    - **Validates: Requirements 6.8**
    - _Requirements: 6.8_
  - [x] 4.10 Draw the ghost reactions and the Caption plaques
    - Flinch: on a `rep` Cue the ghost whose presence dropped flinches for 350 ms, on a `heldSecond` Cue every ghost with presence above 0 does, and no ghost starts a flinch more than once per 350 ms (a fixed, capped scale bump)
    - Banish: on a `ghostFlee` Cue the named ghost panics, shrinks and dissolves into light over 1.6 s during the routine as well as at dawn, and its Caption plaque is shown for 3 s
    - Add the pure `captionBox` to `storyMath.ts` (500 by 148 plaque at the ghost's box centre, clamped inside the visible scene, pushed out of x 840 to 1080 and out of the Mute_Button) and draw the plaque with text at 48 logical px and 7:1 contrast; show one Caption at a time, queued in the order Yakshi, Odiyan, Chathan; draw no Caption lane at the top
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6_
  - [ ]* 4.11 Unit test the reactions and the Caption plaques
    - Test no ghost flinches more than 3 times in a second; test `captionBox` for each ghost at the eight Fit_Sizes and at aspects 1.53 and 2.25: inside the visible scene, outside x 840 to 1080, clear of the Mute_Button, above the Compact_Band; test the plaque text is at least 32 screen px at the smallest scale (0.6667 at 1280 by 670) and the contrast is at least 7:1; test the queue order
    - _Requirements: 6.1, 6.2, 6.5, 6.6_
  - [ ]* 4.12 Unit test the dawn visuals and the dock against the sun
    - Test the bird cap table (6, 3, 0, 0), the Caption queue stagger (700 ms), and the dawn Dock_Panel texts
    - Extend `tests/layout/hud-region.test.ts` for the breath and dawn Dock_Panels against the sun disc at sun height 0.84
    - _Requirements: 6.7, 14.6, 15.2, 15.3, 15.4_
  - [x] 4.9 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Final check of 21.6 for this slice: the four commands pass, one commit with the test counts, push, `gh run watch` green.

- [x] 5. Player shadow (cuttable first if time is short)
  - [x] 5.1 Implement `shadowLayout.ts` and widen the scene-target signature
    - Add `shadowFromPoseFrame`, `shadowGapRect`, `shadowFits`, and the `ShadowJoints` type
    - Widen `SceneTarget.applyRenderState` to `applyRenderState(state, shadow)` with `shadow` as a separate, optional argument; have `SessionController` build and pass it without adding any field to `RenderState` or changing `toRenderState`
    - _Requirements: 12.1, 12.6_
  - [ ]* 5.2 Unit test shadow layout and tracking-lost detection
    - Test `shadowGapRect`/`shadowFits` against the Left_Panel/Right_Panel at the eight Fit_Sizes; test the 600 ms/0.5-visibility tracking-lost rule; test that `RenderState` has no `shadow` field
    - _Requirements: 12.1, 12.4, 12.6_
  - [x] 5.3 Draw the Shadow in the scene
    - Draw mirrored joints and bones only (no video) in the Shadow_Gap when it fits, dimmed to 30% while tracking is lost, skipping added glow pulsing under `prefers-reduced-motion`
    - _Requirements: 12.2, 12.3, 12.7, 12.8_
  - [ ]* 5.4 Unit test the Shadow's box against every other region
    - Test the Shadow box never intersects the Left_Panel, Right_Panel, Sun_Path, Ghost_Boxes, Mute_Button or the three Caption_Plaque boxes at the eight Fit_Sizes
    - _Requirements: 12.5_
  - [x] 5.5 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Final check of 21.6 for this slice: the four commands pass, one commit with the test counts, push, `gh run watch` green.

- [x] 6. Hook, README, readability pass
  - [x] 6.1 Add the Kiro hook and the README disclosure
    - Add `.kiro/hooks/review-texts.json` with the file tools (UTF-8, no BOM), in the shape of the existing `.kiro/hooks/log-spec-task.json`: trigger `PostFileSave`, matcher `(^|[\\/])src[\\/]session[\\/]texts\.ts$`, an agent action that reviews `src/session/texts.ts` against `culture.md` and `safety.md`
    - After adding it, save `src/session/texts.ts` once and confirm that the hook fires. If `PostFileSave` is not a trigger this Kiro version accepts, use the one it does (check the hook tooling and the existing `.kiro/hooks/*.json` files, for example `fileEdited`), record the name that worked, and update the trigger in Requirement 18.2 before the commit
    - Add the "Art and sound sources" section to `README.md` with the exact wording of Requirement 18.1
    - _Requirements: 18.1, 18.2, 18.3, 18.4_
  - [ ]* 6.2 Unit test the hook file and the README section
    - Test the hook JSON parses, has no BOM, and its `matcher` matches `src/session/texts.ts` and no other tracked file
    - Extend the hygiene test to confirm the README sentence exists
    - _Requirements: 18.1, 18.2_
  - [x] 6.5 Extend the boundary and hygiene tests to the new files and run the final checks
    - Add every new pure module's path to the ESLint boundary test's forbidden-import list; confirm the hygiene test scans `public/art/` paths correctly (binary, skipped) and every new `.ts`/`.md`/`.json` file (text, scanned)
    - Final checks that cover criteria without a test of their own: 19.3 (`git diff --stat` of `src/detector` is empty and of `src/session` is limited to `texts.ts` and the view-model presentation fields in `viewModel.ts` named in the design (`mute`, `figure`, `moveFigure`) and their tests, with no change to the session machine, `toRenderState`, `RenderState`, timers, targets or thresholds, with `tests/lint/boundaries.test.ts` passing); 21.1 (`git diff` of `package.json` and `package-lock.json` is empty, with `tests/hygiene/deps.test.ts` passing); 21.2 (`tests/build/no-dev-code.test.ts` and `tests/hygiene/csp.test.ts` pass)
    - _Requirements: 19.3, 21.1, 21.2, 21.3, 21.4, 21.5_
  - [x] 6.6 Checkpoint - ensure all tests pass
    - Ensure all tests pass, ask the user if questions arise.
    - Final check of 21.6 for this slice: the four commands pass, one commit with the test counts, push, `gh run watch` green.
  - [x] 6.7 Readability pass and screenshots
    - Add the dev-only state page in `src/dev/` behind `import.meta.env.DEV` and extend `tests/build/no-dev-code.test.ts` to prove it is absent from `dist` (covers 20.4)
    - With the installed headless Chrome or Edge from the command line (for example `--headless --screenshot=<file> --window-size=<w>,<h>`), no new dependency, take the title, an Intro_Card, a playing step, a hinted step, the breath screen and the dawn screen at 1366 by 768, 1366 by 650 and 1920 by 1080 (18 images) into `.vitest/shots/`, which is git-ignored. Decision: the screenshots stay out of the repository (they are large, the repository is public, and `.vitest/` is already ignored); no `docs/screenshots/` folder is created unless the user designates one. Never stage `.playwright-mcp/` or any image
    - If no headless browser is available, report that and list the 18 states for the user to capture by hand
    - Final checks that cover criteria without a test of their own: 1.7 (open the production build with the network throttled and see the night colour, never white), 2.7 (the bottom of the house at the bottom edge at 1366 by 650 and 1920 by 1080, no bar), 16.5 (a missed rep, a hint and the skip offer show no red, no shake and no negative text), 20.1
    - _Requirements: 1.7, 2.7, 16.5, 20.1, 20.2, 20.3, 20.4, 20.5_

- [x] 7. Polish pass
  - [x] 7.1 Sun dawn look: halo, colour by height, visible swell
    - Add the pure `sunColour(sunHeight)` (deep orange `#D9480F` at 0 to warm yellow `#FFD65C` at 1, clamped, linear in sRGB, integer channels, monotone), `sunExtent(swell)` and `haloAlphaAt(distance, swell)` beside `storyMath.ts`; import nothing from Phaser or the DOM
    - In `src/game/pulariScene.ts` generate the Sun_Halo texture once (radial gradient to 2.5 times `SUN_RADIUS`, alpha 0 at its edge), tint halo and disc with `sunColour(displayedSunHeight)` each frame, and make the existing 1.6 times, 3 s dawn tween scale the disc and the halo together
    - Add the rows `sunColour`, `sunHalo` and `sunSwell` to `flashBudget.ts`, each with a recorded change of at most 3% per update
    - Do not change `sunY`, `SUN_Y_HIDDEN` (675), the Sun_Path, any target or timer
    - Unit tests (required): `sunColour(0)` and `sunColour(1)` are the two colours, clamping outside 0 to 1, each channel monotone and changing by at most 3% of full scale per 0.02 of height; `haloAlphaAt(350, 1)` is 0 and `haloAlphaAt(350, 1.6)` is at least 0.05; `sunExtent(1.6)` gives 176 and 440; the three flash rows are not flashes
    - _Requirements: 3.8, 3.9, 3.10, 3.11, 3.12, 16.6_
  - [x] 7.2 Intro figure size and style
    - Check design decision A20 against the user's list of views (it already matches: front for Pranamasana, Hasta Uttanasana, the side dodge, Virabhadrasana II and Vrikshasana; side or three-quarter only for Gaja vadivu, Ashva vadivu, the leg swing and the standing forward bend). Change no view and no joint data
    - Add the pure `introFigureBox(slotW, slotH, frameAspect)` in `src/game/figures.ts` (height 0.80 of the slot, narrowed only if the width would not fit) and use it in `src/ui/figureSvg.ts` and `src/ui/overlayController.ts`; stretch the Figure_Reserve slot to the card's inner height in `src/ui/overlayStyles.ts` so the figure never makes the card taller
    - Draw limbs 1.2 vh thick with a non-scaling stroke, a filled head, and a soft static glow (no pulsing); keep Reduced_Motion behaviour
    - Add the layout test (required): for all nine moves and both sides at the eight Fit_Sizes, the drawn height is 75% to 85% of the Figure_Reserve height and the box lies inside the Figure_Reserve. If one wide move cannot reach 75%, report it to the user and do not lower the floor
    - Re-run `tests/unit/figureThresholds.test.ts` and `tests/unit/calibrationFigureAngles.test.ts` unchanged, and the overflow test at the eight Fit_Sizes. No threshold changes
    - _Requirements: 10.13, 10.14, 10.15, 10.16, 10.4, 10.5_
  - [x] 7.3 Remove the compact move figure
    - Delete `compactFigureHeightPx`, the `compact` size of `moveFigure` in the view model and the compact draw path in the overlay; keep `moveFigure` for the Intro_Card (`full`), and keep the calibration figure, including the one at the get-ready and recalibrating steps
    - Update every test that expected a compact figure (view model, overlay, overflow and layout tests); do not skip or delete a test without replacing its intent. Add a test that no Compact_Step view model carries a move figure
    - Replace the fit-check wording for the compact figure in the code comments
    - _Requirements: 10.3, 10.2, 11.1_
  - [x] 7.4 Mist feathering
    - Add the pure `mistAlpha(u)` = `MIST_PEAK × (1 − u²)²` for `u` below 1 and 0 otherwise (`MIST_PEAK` at most 0.18) to `src/game/fireflies.ts`; generate the mist texture from it, at least twice as wide as before and low, and lower the opacity, in `src/game/pulariScene.ts`; add a `mist` row to `flashBudget.ts`
    - Unit test (required): `mistAlpha(1) === 0`, 0 for every `u` above 1, values between 0 and `MIST_PEAK`, non-increasing, and continuous (the jump between two values 0.001 apart is under 0.01 over a fine grid including the boundary)
    - Fallback: if the screenshot of task 7.5 still shows a visible edge at either size, remove the mist (layer, texture, test), keep the fireflies, mark Requirement 4.3 as cut for the mist, and say so in the commit message and the checkpoint report. This is allowed, the mist is on the cut list
    - _Requirements: 4.3, 4.8, 4.9, 4.10, 16.6_
  - [x] 7.5 Screenshots and visual check
    - With the existing dev page `src/dev/shots.html` and the installed headless Chrome from the command line, take the Intro_Card, a playing step and the breath screen at 1366 by 650 and at 1920 by 1080 (6 images) into `.vitest/shots/` (git-ignored). Never stage or commit a screenshot or `.playwright-mcp/`
    - Check by eye: the low sun reads as a sunrise (orange with a halo), not the moon; the Intro_Card figure fills about 80% of its reserve with a filled head and a glow; no small figure in the compact right panel; no visible mist edge (else run the fallback of 7.4 and take the images again); the sun's ragged left edge at low heights is the trees of the Front_Layer and is correct (A22), do not fix it; the Intro_Card may cover the lower ghosts and house (A23)
    - Also look at the swollen sun at dawn at 1366 by 650 and report whether its cut top (see "Known effect, accepted" in the design) looks wrong; do not change the sun maths without a user decision
    - If headless Chrome is not available, report that and list the six states for the user to capture by hand
    - _Requirements: 20.1, 20.2, 20.3, 20.5, 20.6, 20.7, 3.8, 4.10, 10.14_
  - [x] 7.6 Checkpoint - polish pass
    - Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`; all four must pass, with the test counts in the commit message
    - One commit for the pass, stage only intended files (check `git status`; no screenshots, `.vitest/`, `.playwright-mcp/`, `dist/`), push to `origin main`, and check CI with `gh run watch`; fix a red CI run before anything else
    - Report what changed, the test results, CI status, risks (the cut top of the swollen sun, a wide figure not reaching 75%, whether the mist was removed) and any decision needed
    - _Requirements: 21.6, 19.3, 21.1_

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster pass. The required tests and the two required properties are listed in the Overview and carry no `*`. Property 3 (task 2.4) stays optional.
- Each numbered top-level task is one slice and one commit, with the four checks (`npm test`, `npm run typecheck`, `npm run lint`, `npm run build`) passing first and the test counts in the commit message, pushed to `origin main`, with CI watched via `gh run watch` before the next slice starts. Never commit a failing fixture, `fixtures/video/`, `.vitest/`, `.playwright-mcp/`, `dist/`, `node_modules/` or `.env`.
- Numbering is stable. Tasks appended by this revision (1.9 to 1.15, 2.10, 3.7, 3.8, 4.10 to 4.12) take the next free number and are listed before the slice's checkpoint, so the checkpoint is not always the highest number. The execution order is the Task Dependency Graph below.
- The former tasks 6.3 and 6.4 (effects governor, flash budget and their tests) moved to slice 1 as tasks 1.9, 1.10 and 1.11; the ids 6.3 and 6.4 are not used.
- Task 1.6 was split: stars and ghost motion stay in 1.6 (required) and only fireflies and mist moved to 1.13 (cuttable).
- Task group 7 (polish pass) was added after slices 1 to 6 were accepted. It has no `*` tasks. It takes the new number 7 and the sub-tasks 7.1 to 7.6; no existing number changes. Tasks 7.1 and 7.4 both touch `src/game/pulariScene.ts` and `flashBudget.ts`, so they are in separate waves.
- Task 1.1 is the only file-copy step in this plan; every other task writes code, tests, data or documentation.
- The requirements document's table "Coverage of criteria that have no test task of their own" names the test or final check for 1.7, 2.7, 16.5, 19.2, 19.3, 20.4, 21.1, 21.2 and 21.6; the tasks above that verify them say so.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.9"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.10"] },
    { "id": 2, "tasks": ["1.4", "1.5", "1.11", "1.14"] },
    { "id": 3, "tasks": ["1.6", "1.12"] },
    { "id": 4, "tasks": ["1.7", "1.13"] },
    { "id": 5, "tasks": ["1.15"] },
    { "id": 6, "tasks": ["1.8"] },
    { "id": 7, "tasks": ["2.1"] },
    { "id": 8, "tasks": ["2.2", "2.3", "2.10"] },
    { "id": 9, "tasks": ["2.4", "2.5"] },
    { "id": 10, "tasks": ["2.6", "2.7"] },
    { "id": 11, "tasks": ["2.8"] },
    { "id": 12, "tasks": ["2.9"] },
    { "id": 13, "tasks": ["3.1"] },
    { "id": 14, "tasks": ["3.2", "3.4", "3.7"] },
    { "id": 15, "tasks": ["3.3", "3.5", "3.8"] },
    { "id": 16, "tasks": ["3.6"] },
    { "id": 17, "tasks": ["4.1"] },
    { "id": 18, "tasks": ["4.2", "4.3"] },
    { "id": 19, "tasks": ["4.4", "4.5"] },
    { "id": 20, "tasks": ["4.6", "4.7"] },
    { "id": 21, "tasks": ["4.8", "4.10"] },
    { "id": 22, "tasks": ["4.11", "4.12"] },
    { "id": 23, "tasks": ["4.9"] },
    { "id": 24, "tasks": ["5.1"] },
    { "id": 25, "tasks": ["5.2", "5.3"] },
    { "id": 26, "tasks": ["5.4"] },
    { "id": 27, "tasks": ["5.5"] },
    { "id": 28, "tasks": ["6.1"] },
    { "id": 29, "tasks": ["6.2", "6.5"] },
    { "id": 30, "tasks": ["6.6"] },
    { "id": 31, "tasks": ["6.7"] },
    { "id": 32, "tasks": ["7.1", "7.2"] },
    { "id": 33, "tasks": ["7.3", "7.4"] },
    { "id": 34, "tasks": ["7.5"] },
    { "id": 35, "tasks": ["7.6"] }
  ]
}
```
