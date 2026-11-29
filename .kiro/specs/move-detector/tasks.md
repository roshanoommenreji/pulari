# Implementation Plan: Move Detector

## Overview

The plan is a vertical slice. Phases 1 and 2 build the scaffold, the fixture format, the Pose_Adapter and the dev recorder, so recorded fixtures can be collected while the detector is built. Phase 3 builds the smallest end-to-end detector path (gaja-vadivu reps and pranamasana holds) with the Fixture_Replayer and acceptance tests. A stop checkpoint follows, where the user decides go or no-go on recorded squat and Pranamasana fixtures. Phases 4 to 6 add the other standing moves, the seated variants, and the remaining properties and build checks.

Language: TypeScript (strict), as given in the design. Follow the steering files in `.kiro/steering/` (structure, tech, safety, privacy). `docs/kiro-log.md` is appended by a post-task hook; tasks do not edit it themselves.

Test file convention: each property test lives in its own file `tests/properties/pNN-<slug>.test.ts` and starts with the tag comment `Feature: move-detector, Property N: <title>`. Later phases that "extend" a property add generator cases to that same file.

## Tasks

- [x] 1. Phase 1: Project scaffold and CI
  - [x] 1.1 Create `package.json`, install pinned dependencies, and update `.gitignore`
    - Pin exactly (no `^` or `~`): `vite` 8.3.8, `typescript` 6.0.3, `vitest` 5.1.1, `eslint` 10.15.0, `@eslint/js` 10.0.1, `typescript-eslint` 8.73.0, `fast-check` 4.11.0, `@mediapipe/tasks-vision` 1.2.3, `@types/node` 24.19.2. Use `typescript` 6.0.3, not 7.0.2.
    - Add scripts `dev`, `build`, `typecheck`, `lint`, `test` (`vitest run`), `copy-mediapipe-wasm`, `predev`, `prebuild`. Set `engines` to the Node versions the pinned tools support. Commit the lockfile.
    - Make sure `.gitignore` lists `fixtures/video/`, `public/mediapipe/wasm/` and never `.kiro/`.
    - If `npm install` rejects a pinned version, stop and report it. Do not change the pin silently.
    - _Requirements: 24.1, 24.2, 24.3, 24.4, 24.5, 24.9, 24.12, 24.14, 25.19_

  - [x] 1.2 Create the two tsconfig files
    - Root `tsconfig.json` with `strict: true`. `src/detector/tsconfig.json` with `lib: ["ES2022"]` and no `DOM`.
    - Make the `typecheck` script run `tsc --noEmit` on both, so DOM use in `src/detector/` fails.
    - _Requirements: 24.6, 24.13, 1.7_

  - [x] 1.3 Configure Vite and Vitest and add the test setup
    - `vite.config.ts` with `index.html` as the only build input. Minimal `index.html` without CDN links or analytics.
    - Vitest in the Node environment, `passWithNoTests`, and a setup file that calls `fc.configureGlobal` with `numRuns: 100` and a fixed seed that is logged on failure.
    - _Requirements: 24.8, 24.10, 24.11, 23.11, 22.9_

  - [x] 1.4 Configure ESLint (flat config)
    - `no-restricted-imports` for `src/pose`, `src/game`, `src/ui`, `phaser` and `@mediapipe/*` inside `src/detector/`.
    - `no-magic-numbers` in `src/detector/` (ignore 0, 1, 2, 180 and named unit constants) with `config.ts` exempt. Forbid network and storage globals in `src/detector/`.
    - _Requirements: 24.7, 1.7, 1.8, 17.2_

  - [x] 1.5 Write the `copy-mediapipe-wasm` script
    - Node script `scripts/copy-mediapipe-wasm.mjs` that copies `node_modules/@mediapipe/tasks-vision/wasm/*` into `public/mediapipe/wasm/`. Run it once to confirm it works.
    - _Requirements: 24.14, 25.16, 25.19_

  - [x] 1.6 Add the model file and `public/mediapipe/README.md`
    - Download `pose_landmarker_full.task` once into `public/mediapipe/` and commit it. Record the source URL and licence in `public/mediapipe/README.md`. The WASM folder stays uncommitted.
    - _Requirements: 25.17, 25.18, 25.19, 24.10_

  - [x] 1.7 Add the CI workflow
    - Create `.github/workflows/ci.yml`, triggered on every `push` and `pull_request`, on Node 24 (`actions/setup-node` with `node-version: 24`). Steps: checkout, `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`. The `build` step runs `prebuild`, which copies the WASM files from the pinned package, so CI does not depend on committed WASM files.
    - No deployment, no secrets and no Pages settings. The later deploy spec adds GitHub Pages.
    - _Requirements: 25.20, 24.4, 24.5, 24.9, 24.12, 24.14, 25.19_

- [x] 2. Checkpoint - scaffold
  - Run `npm run typecheck`, `npm run lint` and `npm test`. Ensure all tests pass, ask the user if questions arise.

- [x] 3. Phase 2: Core types, fixture format, Pose_Adapter and dev recorder
  - [x] 3.1 Create the core types and landmark constants
    - `src/detector/types.ts` (`PoseFrame`, `Landmark`, `MoveId`, `PlayMode`, `Side`, `DetectorEvent`, `GuidanceKind`, `CalibrationProfile`, `HoldStartOptions`, `ProfileResult`), `src/detector/landmarks.ts` (index constants and groups) and `src/detector/index.ts` exports.
    - Events carry data only and have no display text and no failure or severity field.
    - _Requirements: 1.1, 19.1, 19.5, 27.4, 15.8_

  - [x] 3.2 Create the first part of `src/detector/config.ts`
    - Typed read-only `ThresholdConfig` with a documented unit on each key, and `DEFAULT_THRESHOLDS` with the `calibration` group (`durationMs` and the other calibration keys), so the recorder can read the calibration duration. Phase 3 extends this file.
    - _Requirements: 17.3, 17.8, 20.13_

  - [x] 3.3 Implement the Fixture type, serializer and parser
    - `src/detector/fixture.ts` with `serializeFixture` and `parseFixture` in the compact layout from the design (one line per frame, fixed key order, 5 decimals for coordinates, 3 for timestamps, `\n` endings). The parser uses plain `JSON.parse` and returns `{ok:false, error:{field, message}}` and never throws.
    - Validate required fields, 33 landmarks per frame, Image_Size, and `neutralSegmentEnd` as a whole number from 1 to the frame count. No name or identity field.
    - Add `fixtures/poses/README.md` documenting the format, the rounding and the privacy rule.
    - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.5, 21.8, 21.9, 20.6, 20.12_

  - [x] 3.4 Write the Fixture generators
    - `tests/generators/fixture.ts` with `fixture()` and `corruptedFixture()`.
    - _Requirements: 23.8_

  - [x] 3.5 Write property test for fixture round trip
    - **Property 38: Fixture round trip and idempotence**
    - **Validates: Requirements 21.1, 21.2, 21.5, 21.6, 21.7, 23.8**

  - [ ]* 3.6 Write property test for fixture parser errors
    - **Property 39: Fixture parser errors**
    - **Validates: Requirements 21.3, 21.4, 21.9**

  - [x] 3.7 Implement the Pose_Adapter
    - `src/pose/poseAdapter.ts`: the only importer of `@mediapipe/tasks-vision`. Explicit `start()` and `stop()`, `numPoses: 1`, `VIDEO` mode, GPU delegate first and one CPU retry. Loads WASM and the model from `${BASE_URL}mediapipe/`. Emits one unmirrored Pose_Frame per detection with a strictly increasing timestamp, none when nobody is detected. Reports `camera-denied` and `model-load-failed` (naming the file). Imports the `PoseFrame` type from `src/detector/`. Stores and sends nothing.
    - Camera and model loading are checked by hand in the browser (network panel shows origin-only requests).
    - _Requirements: 25.1, 25.2, 25.3, 25.4, 25.5, 25.6, 25.7, 25.8, 25.9, 25.10, 25.11, 25.12, 25.13, 25.14, 25.15, 1.8_

  - [x] 3.8 Implement the recorder logic module
    - `dev/recorder/recorderState.ts`: the state machine `idle`, `neutral`, `move`, `stopped`, label validation (Move_Id required), the "stand still" or "sit still" prompt for `calibration.durationMs`, refusal to save when stopped early, `neutralSegmentEnd` set to the neutral frame count, default expected hold counts, and the fixture builder that uses `serializeFixture`. No name input, no image data.
    - _Requirements: 20.3, 20.4, 20.5, 20.6, 20.9, 20.10, 20.12, 20.13, 20.14, 20.15, 20.16_

  - [ ]* 3.9 Write property test for the recorder neutral marker
    - **Property 40: Recorder neutral marker**
    - **Validates: Requirements 20.15**

  - [ ]* 3.10 Write unit tests for the recorder logic with a fake adapter
    - Cover labels, missing Move_Id, stand or sit prompt, early stop refusal, frame count and duration, no name field.
    - _Requirements: 20.4, 20.9, 20.10, 20.12, 20.13, 20.14, 20.16_

  - [x] 3.11 Build the recorder page
    - `dev/recorder.html` and `dev/recorder/main.ts`: labels UI, start and stop, Blob download, frame count, duration and byte size display, the privacy reminder, and a "camera permission denied" message. Make no network requests besides its own static files. Confirm `npm run build` output has no recorder page.
    - _Requirements: 20.1, 20.2, 20.7, 20.8, 20.10, 20.11, 20.5, 24.11_

  - [x] 3.12 Rework `RecorderState` (countdown, neutral by calibration, move with auto-stop, failure, stopped-early)
    - In `dev/recorder/recorderState.ts`: phases `idle → countdown → neutral → move → stopped`, plus the outcomes `failed` and `stopped-early`. Keep label validation, default hold counts and the `serializeFixture`-based builder.
    - `RecorderState` owns a `MoveDetector` created at the start of the neutral period with the Play_Mode, then `startCalibration`, and feeds each neutral frame to `processFrame` exactly as `tests/helpers/replayer.ts` does (default or config calibration thresholds, no change to the detector or thresholds).
    - Camera source: countdown (default 10 s, editable): frames are not recorded and not fed to the detector. The neutral period ends on the frame that produces the Calibration_Profile. `neutralSegmentEnd` is the number of frames up to and including that frame. Later frames are the move period. (The video file source has its own rule, task 3.25.)
    - A `calibration-failed` event gives `failed`, discards the frames, and sets the message "Stand still with your whole body in view, then try again." The move period stops automatically when `frame.t - firstMoveFrame.t >= moveDurationMs` (default 30000). Stop with no move frame gives `stopped-early` and saves nothing. Remove the fixed 2000 ms neutral rule. `toFixture()` includes neutral and move frames only.
    - Supersedes the neutral-period behaviour of task 3.8 (task 3.8 stays completed).
    - _Requirements: 20.3, 20.4, 20.9, 20.12, 20.13, 20.14, 20.15, 20.16, 20.17, 20.18, 20.19, 20.24_

  - [x] 3.13 Add the audio cues module
    - `dev/recorder/cues.ts`: `createCues(ctx: AudioContextLike)` with `countdownTick()`, `moveStart()` (high beep) and `stopped()` (double beep), built from Web Audio oscillators only. No audio files, no network. The audio context is injectable so tests use a fake.
    - Add the pure schedule helper `countdownBeepSeconds(total)` that returns the last 3 whole-second marks of a countdown, clamped for countdowns shorter than 3 s.
    - _Requirements: 20.23, 20.7_

  - [x] 3.14 Add the camera preview and expose the Pose_Adapter stream
    - In `src/pose/poseAdapter.ts`, expose the existing video element and stream (`video`, `stream`) without a second `getUserMedia` call, and make `start()` and `stop()` usable independently of any recording (`start()` while running is a no-op, `stop()` then `start()` works). Do not change frame output, mirroring or timestamps. The detector must not import from `src/pose/`.
    - `dev/recorder/preview.ts`: `createPreview(video, canvas)` shows the feed mirrored with a CSS transform, and `drawLandmarks(frame)` draws the landmarks on a canvas mirrored to match. It never mutates the frame data.
    - _Requirements: 20.20, 20.21, 25.21, 25.8_

  - [x] 3.15 Rework the recorder page and wiring
    - `dev/recorder.html` and `dev/recorder/main.ts`: "Start camera" and "Stop camera" buttons, the preview, a countdown seconds field (default 10), a "Record for (s)" field (default 30), "Start recording" and "Stop recording", large prompt and countdown text readable from 3 m, cues wired to the `RecorderState` phase changes and to the countdown seconds, the calibration-failure message, the stopped-early error, and the camera and model running between recordings.
    - Keep: no name input, no image data, privacy reminder, camera-denied and model-load messages, labels validation, Blob download with frame count, duration and byte size, no network requests besides its own static files, and no recorder page in `npm run build` output.
    - _Requirements: 20.1, 20.2, 20.3, 20.5, 20.7, 20.8, 20.10, 20.11, 20.16, 20.17, 20.18, 20.19, 20.20, 20.21, 20.22, 20.23_

  - [x] 3.16 Write unit tests for `RecorderState`
    - In `tests/recorder/recorderState.test.ts` with generated frames: countdown then neutral, then move and stopped, with `neutralSegmentEnd` (camera source) equal to the frame count up to and including the profile frame; no frame recorded or calibrated during the countdown; calibration failure saves nothing and gives the message; auto-stop at `moveDurationMs`; early-stop refusal (no move frame) saves nothing; no name field and no image data.
    - **Property 40: Recorder neutral marker** is covered by these tests as examples.
    - _Requirements: 20.13, 20.14, 20.15, 20.16, 20.17, 20.18, 20.19, 20.24, 20.12_

  - [x] 3.17 Write the recorder-to-replayer regression test
    - In `tests/recorder/recorderReplay.test.ts`: build generated still-then-moving frames with `tests/generators/bodyPose.ts` (its default body fits the frame), run them through `RecorderState`, then `serializeFixture`, `parseFixture` and `replayFixture` from `tests/helpers/replayer.ts`. Assert that the replay finishes without a "no calibration profile" or `calibration-failed` error and that the Neutral_Segment alone yields a profile.
    - _Requirements: 20.13, 20.14, 20.15, 21.6, 22.1, 22.12_

  - [x] 3.18 Add the Fixture fields for Phase 4 moves to the Fixture type, serializer and parser
    - Required before the next recording session. In `src/detector/fixture.ts`, extend `FixtureExpected` of kind `reps` with optional `perSide: { left: number; right: number }`. Serialize `replay` (`side`, `supportAid`, `targetMs`, each only when present) and `notes` (only when non-empty) in the fixed key order. The parser rejects a bad `replay.side`, a non-boolean `supportAid`, a `targetMs` that is not a whole number of at least 1000, a negative or non-whole per-side count, and per-side counts whose sum differs from `count`, each with the field path.
    - Extend `tests/generators/fixture.ts` and `corruptedFixture()` so Property 38 (round trip and idempotence) covers `replay`, `perSide` and omitted notes. Update `fixtures/poses/README.md` with the new fields.
    - _Requirements: 21.10, 21.11, 21.12, 21.1, 21.5, 21.6, 21.7_

  - [x] 3.19 Extend `RecorderState` with the label snapshot, notes and Phase 4 fixture fields
    - Required before the next recording session. In `dev/recorder/recorderState.ts`: `start(labels, now)` deep-copies the Recording_Labels, and `toFixture()` and a `savedLabels` getter read only the copy. Add the label fields `notes` (max 500 characters, trimmed, omitted when empty), `side`, `supportAid`, `targetMs`, `completeCount` and `brokenCount` (default from the result), `perSide` and guidance `events`. Validate at `start()` with an error naming the field: Move_Id required, side required for virabhadrasana-ii and vrikshasana (standing), `targetMs` a whole number of at least 1000 when given, per-side counts both given and summing to the expected count, at least one guidance kind for a guidance outcome, notes at most 500 characters. Write `replay` only for hold moves and only the present values.
    - Expose a `resetLabels()` result (or a `labelsAfterSave()` value) that clears Move_Id, expected result, side, `supportAid`, `targetMs`, per-side counts, guidance kinds and notes after a save and keeps Play_Mode standing.
    - Seated Play_Mode stays accepted by the type but is not offered by the UI (seated is deferred).
    - _Requirements: 20.4, 20.9, 20.12, 20.26, 20.27, 20.28, 20.29, 20.30, 20.31, 20.32, 20.33, 21.10, 21.11_

  - [x] 3.20 Update the recorder page for labels display, snapshot, notes and Phase 4 inputs
    - Required before the next recording session. In `dev/recorder.html` and `dev/recorder/main.ts`: a large label panel (Move_Id, Play_Mode, expected result, readable from 3 m) visible during the countdown, the neutral period and the move period. Disable the label inputs while a recording runs. After a stop or auto-stop, show the snapshotted labels next to the download, then reset the inputs with `resetLabels()`.
    - Add the inputs: side selector and Support_Aid checkbox (sided holds only), optional Hold target (ms) and editable hold counts (hold poses), per-side count fields (ashva-vadivu, kalari-leg-swing, side-dodge), a guidance kind list (guidance outcome), and a notes field with `maxlength="500"`. Extend the privacy reminder with "do not put names in notes". Show only the inputs that apply to the selected Move_Id. Offer standing as the only Play_Mode.
    - _Requirements: 20.25, 20.26, 20.27, 20.28, 20.29, 20.30, 20.31, 20.32, 20.33, 20.11, 20.22_

  - [x] 3.21 Update the Fixture_Replayer and acceptance tests to read the new fields
    - Required before the next recording session. In `tests/helpers/replayer.ts`, pass `replay.side`, `replay.supportAid` and `replay.targetMs` to `startHold` (keep the existing spread and add a test that each reaches `startHold`). In `tests/acceptance/fixtures.test.ts`, assert `expected.perSide` by counting `rep-completed` events with `side` left and right, in addition to the total count (task 5.43 stays completed).
    - _Requirements: 22.2, 22.3, 22.8, 22.13, 22.14_

  - [x] 3.22 Write unit tests for the recorder changes
    - In `tests/recorder/recorderState.test.ts` (and a small DOM-free label-display test if `main.ts` exposes a pure helper): the label snapshot is not changed by edits after `start()`, the saved labels are the snapshot, notes are written when non-empty and omitted when empty or whitespace, notes over 500 characters are refused, `replay.side` and `replay.supportAid` are written into the fixture for virabhadrasana-ii and vrikshasana, `replay` is omitted for rep moves, a missing side on a sided move gives an error naming the side, `targetMs` validation, per-side counts that do not sum are refused, and `resetLabels()` clears the labels and keeps standing.
    - Add a `parseFixture(serializeFixture(...))` check on a fixture built by the recorder with notes and a replay block.
    - _Requirements: 20.26, 20.27, 20.28, 20.29, 20.30, 20.31, 20.32, 20.33, 21.10, 21.12_

  - [x] 3.23 Implement the VideoSource pure logic with unit tests
    - Required for recording Phase 4 fixtures from stock clips. In `dev/recorder/videoSource.ts` (pure part, no DOM): `planVideoFrames({ startS, endS, durationS, fps, holdS, minHoldFrames })` returning the schedule of `{ kind: 'held' | 'clip', mediaTimeS, timestampMs }` entries (held entries at the start time with timestamps `i * I`, clip entries at `startS + j / fps` while before the end time with timestamps `(H + j) * I`, offset on recorded timestamps only; the number of held entries `H` is the file-mode `neutralSegmentEnd`), or a `{ field, message }` error. Validation: reject negative or non-finite start or end, start not less than end, start beyond the clip, a hold below the neutral minimum (message names the minimum in seconds), and a plan with no clip entries; clamp an end beyond the clip length and report `clamped`. Add `neutralMinHoldFrames(config, fps)` and `heldPoseFrames(frame, plan)`.
    - Tests in `tests/recorder/videoSource.test.ts`: schedule length, strictly increasing timestamps, held frames identical in content, trimming, end clamp, each validation error, the neutral minimum at the default config, default hold of 3 s passes.
    - _Requirements: 20.35, 20.36, 20.37, 20.38_

  - [x] 3.24 Add the Pose_Adapter video-file entry and the DOM stepping part of videoSource
    - In `src/pose/poseAdapter.ts`: factor the landmarker creation and the result-to-`PoseFrame` conversion out of the camera path and add `createVideoPoseSource()` with `open(video)`, `detect(video, timestampMs)` and `close()` (`numPoses: 1`, running mode `VIDEO`, unmirrored, `undefined` when no pose). The camera path keeps its behaviour. In `dev/recorder/videoSource.ts` add the DOM part `runVideoFile(file, opts, source, sink, signal)`: object URL from `URL.createObjectURL` revoked in `finally`, detached `<video>`, `loadedmetadata`, seek and await `seeked` (skip the wait when the time does not change, 5 s timeout, `error` event rejects), wait for the frame to be presented, detect at the planned timestamps (the first frame detected once and reused for the held frames), yield to the UI between frames, stop on error or abort. No network request.
    - A small unit test with a fake video element and fake source covers the awaited seek, the error path and the URL revocation. The real seek and decode behaviour is checked by hand in the browser.
    - _Requirements: 20.34, 20.35, 20.37, 20.39, 20.41_

  - [x] 3.25 Add file mode to RecorderState with unit tests
    - In `dev/recorder/recorderState.ts`: a file-mode flag. In file mode `start()` goes straight to `neutral` (no `countdown` phase, no cue notifications) and creates the `MoveDetector` and calls `startCalibration` there. Held frames then clip frames are appended and fed as in camera mode, `neutralSegmentEnd` is `H`, the number of held frames (the camera rule, the profile frame, is unchanged for the camera source), every held frame stays in the Neutral_Segment including those after the profile frame, the move period starts with the first clip frame, no profile by the last held frame ends the recording as `failed` with the existing message, `finish()` auto-stops at the end time or the end of the clip, and `stop()` keeps the early-stop rules. The "Record for (s)" auto-stop does not apply.
    - Tests in `tests/recorder/recorderFileMode.test.ts`, following `tests/recorder/recorderReplay.test.ts`: held then clip frames (from `planVideoFrames` and `heldPoseFrames` with `tests/generators/bodyPose.ts`) through `RecorderState`, `serializeFixture`, `parseFixture` and `replayFixture` give a replay without a "no calibration profile" or `calibration-failed` error, `neutralSegmentEnd` equals the held frame count and the first move frame is the first clip frame, the Neutral_Segment alone yields a profile (include a case where the profile appears before the last held frame; the replayer skips the trailing held frames), timestamps strictly increase across the join; too few held frames fail; `finish()` and early `stop()` behave as specified.
    - _Requirements: 20.13, 20.14, 20.15, 20.37, 20.39, 20.40, 22.1, 22.12_

  - [x] 3.26 Update the recorder page for the video file source
    - In `dev/recorder.html` and `dev/recorder/main.ts`: a "Use video file" input (`accept="video/*"`), "Start (s)", "End (s)" and "Hold first frame as neutral (s)" (default 3) fields, a progress display ("Frame n of N"), error messages from the plan, the stepper and the state (shown, nothing saved), and the notes hint "Pexels video <id>, never a person's name". In file mode: no countdown and no beeps, the video preview with landmarks drawn and not mirrored, auto-stop at the end time or the end of the clip, Stop working under the early-stop rules, labels, notes, side, Support_Aid, counts and the snapshot unchanged. Choosing a file while the camera runs stops the camera first; the file input and "Start camera" are disabled while a recording runs. The object URL is revoked when the recording or the source ends. No network request. A saved file-mode Fixture has `neutralSegmentEnd` equal to the held frame count (the page uses the state's builder and does not compute the marker itself).
    - _Requirements: 20.15, 20.34, 20.36, 20.37, 20.38, 20.39, 20.40, 20.41, 20.42, 20.7_

  - [x] 3.27 Amend the recorder's privacy reminder for stock clips
    - Required. In `dev/recorder.html` (the paragraph at lines 42 to 44, currently "A fixture holds the body landmarks of a real person. Commit only fixtures of yourself and of family members who agreed. Do not put names in notes.") say that fixtures of stock clips whose licence allows editing (for example the Pexels licence) may also be committed, with the source in notes as "Pexels video <id>" and never a person's name. Update any test that asserts the reminder text. Match `fixtures/poses/README.md` (not edited here).
    - _Requirements: 20.11, 20.41, 21.8_

- [x] 4. Checkpoint - recorder ready
  - Ensure all tests pass, ask the user if questions arise. The user can start recording `gaja-vadivu` and `pranamasana` fixtures into `fixtures/poses/` from now on, in parallel with Phase 3, but only after the reworked recorder (tasks 3.12 to 3.17) is done. Fixtures recorded with the old fixed-length neutral recorder have no usable Neutral_Segment and must be re-recorded.

- [x] 5. Phase 3: Minimal detector path (gaja-vadivu reps and pranamasana holds)
  - [x] 5.1 Extend `config.ts` with the Phase 3 groups and validation
    - Add `visibility`, `geometry`, `smoothing`, `hysteresis`, `rep`, `squat`, `arm`, `hold`, `pranamasana` (`{entry, keep}` pairs), `framing`, `safety`, `calibration` keys, the metadata table (unit, min, max), `resolveConfig` (deep merge) and `ConfigError` with the dotted `key`. Pair rules: enter and exit margin, entry narrower than keep, supported not narrower than normal. Include the 10000 ms default target and the 800 ms and 1500 ms grace values. Later phases append their keys here.
    - _Requirements: 17.1, 17.3, 17.4, 17.5, 17.6, 17.7, 17.8, 9.9, 9.13, 9.14, 4.3, 5.2, 19.2_

  - [ ]* 5.2 Write property test for configuration merge and validation
    - **Property 32: Configuration merge and validation**
    - Generate valid overrides from the metadata table, so keys added later are covered automatically.
    - **Validates: Requirements 4.3, 9.9, 17.4, 17.5, 17.6, 23.12**

  - [x] 5.3 Implement geometry
    - `src/detector/geometry.ts`: `angleAt` with `atan2(|cross(ba, bc)|, dot(ba, bc))` and `undefined` for a zero-length arm, vector helpers and `toAspectCorrected`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 26.2_

  - [x] 5.4 Write property test for angle range, symmetry and invariances
    - **Property 1: Angle range, symmetry and invariances**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.5**

  - [ ]* 5.5 Write property test for zero-length arm
    - **Property 2: Zero-length arm gives undefined**
    - **Validates: Requirements 2.4**

  - [ ]* 5.6 Write property test for image angle equals pixel angle
    - **Property 3: Image angle equals pixel angle**
    - **Validates: Requirements 2.7, 2.8, 26.2**

  - [x] 5.7 Implement frame validation, sanitizing and `measure.ts`
    - Frame validator (33 landmarks, world count, Image_Size, increasing timestamps, non-finite coordinates to visibility 0). `Measurements`: knee and elbow angles (world landmarks when present, else aspect-corrected image), shoulder width (fraction of image height), `hipRise`, wrist distance and chest-height band, all positions in Shoulder_Width_Units from Image_Landmarks only, unavailable below the visibility threshold or minimum shoulder width.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.9, 2.6, 2.7, 10.2, 10.3, 26.1, 26.2, 26.3, 26.4, 26.5, 16.12_

  - [x] 5.8 Write the pose and profile generators
    - `tests/generators/bodyPose.ts` (skeleton to 33-landmark frame with controlled angles, shoulder width, centre and Image_Size, values kept at least 1e-6 from thresholds) and `tests/generators/profile.ts` (`profile()`, `invalidProfile()`).
    - _Requirements: 23.3, 23.14_

  - [ ]* 5.9 Write property test for frame validation
    - **Property 4: Frame validation**
    - **Validates: Requirements 1.4, 1.5, 1.9**

  - [ ]* 5.10 Write property test for non-finite coordinates
    - **Property 5: Non-finite coordinates behave as invisible**
    - **Validates: Requirements 1.6**

  - [ ]* 5.11 Write property test for low-visibility landmarks
    - **Property 6: Low-visibility landmarks make measures unavailable**
    - **Validates: Requirements 2.6**

  - [ ]* 5.12 Write property test for position measure invariance
    - **Property 17: Position measures are invariant to scale, aspect and translation**
    - Cover the Phase 3 measures. Later phases add their measures to the same test.
    - **Validates: Requirements 8.3, 10.2, 14.9, 18.15, 23.13, 26.3, 26.4, 26.5, 26.7**

  - [x] 5.13 Implement the Smoother
    - `src/detector/smoother.ts`: `OneEuroFilter` with timestamp-based coefficients and `SignalSmoother` (keep the previous output when unavailable, reset after the grace).
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [ ]* 5.14 Write property test for smoother range
    - **Property 36: Smoother stays within input range**
    - **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 23.15**

  - [ ]* 5.15 Write property test for the One Euro reference
    - **Property 37: Smoother matches a reference One Euro filter and uses timestamps**
    - **Validates: Requirements 3.1, 3.6**

  - [x] 5.16 Implement the Framing_Checker
    - `src/detector/framing.ts`: standing required-landmark sets for gaja-vadivu, pranamasana and calibration. `body-not-in-view`, `too-close`, `low-visibility` with delay, single emit, repeat interval and `guidance-cleared`, a gating flag, and a generic immediate-onset condition API for the non-gating kinds (`keep-feet-grounded`, `foot-near-knee`). Events carry only a kind.
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.7, 15.8_

  - [ ]* 5.17 Write property test for guidance lifecycle
    - **Property 26: Guidance lifecycle**
    - **Validates: Requirements 15.1, 15.2, 15.3, 15.4, 15.5, 15.6**

  - [x] 5.18 Implement calibration
    - `src/detector/calibration.ts`: `Calibrator` (accepts only frames with all required landmarks and no active guidance, stillness restart, minimum frames and timeout, `calibration-complete` and a single `calibration-failed`), `validateProfile` (names the invalid field), and `applyCalibration` with the binding table rows for `squat.straightDeg` and `arm.straightDeg`. Only relax thresholds, revert a pair that violates the hysteresis margin, never scale distances. The profile is plain data kept in memory.
    - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8, 16.9, 16.10, 16.11, 16.12, 16.13, 16.14_

  - [ ]* 5.19 Write property test for calibration producing a valid profile
    - **Property 28: Calibration produces a valid profile**
    - **Validates: Requirements 16.1, 16.2, 16.3, 16.6, 16.7, 16.9, 16.12, 23.16**

  - [x] 5.20 Write property test for calibrated thresholds never deeper
    - **Property 29: Calibrated thresholds are never deeper than defaults**
    - **Validates: Requirements 16.4, 16.5, 16.10, 16.11, 23.10**

  - [x] 5.21 Implement the RepMachine, RepCounter and standing gaja-vadivu
    - `src/detector/repCounter.ts` (states Unarmed, Rest, Moved, hysteresis, minimum duration, grace reset, running count, gating, reset on move change) and `src/detector/moves/gajaVadivu.ts` (both knees below `squat.bentDeg`, then both above `squat.straightDeg`, six landmarks visible, partial-bend threshold). Add the no-jump check for this move: `enterAllowed` and `qualifies` from `hipRise`, and the `keep-feet-grounded` guidance condition. The counter emits no rep target and no failed-rep event.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.8, 4.9, 4.10, 4.11, 5.1, 5.2, 5.3, 5.4, 5.5, 19.1, 19.4_

  - [x] 5.22 Implement the HoldTracker and pranamasana
    - `src/detector/holdTracker.ts` (Seeking, Holding, Complete, entry and keep tolerance, grace, `maxFrameGapMs` credit, `hold-progress`, `hold-complete`, `hold-broken`, restart without a game reset, game-supplied target, supported grace) and `src/detector/moves/pranamasana.ts` (wrist distance, chest-height band, elbow range).
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.13, 9.14, 9.15, 10.1, 10.2, 10.3, 10.4, 19.5_

  - [x] 5.23 Wire the `MoveDetector` class
    - `src/detector/detector.ts` and exports: `processFrame`, `tick`, `setPlayMode`, `setActiveMove`, `startHold`, `startCalibration`, `setCalibrationProfile`, `getCalibrationProfile`, a `SUPPORTED_MOVES` list, and the pipeline (validate, sanitize, measure, framing, calibrate, smooth, rep or hold). No rep or hold events without a profile. Reject `startHold` for a rep move and `setActiveMove` for a hold move with `TypeError`. Event timestamps come from the frame or tick that caused them.
    - _Requirements: 1.1, 1.4, 1.5, 1.7, 1.8, 4.10, 15.7, 16.6, 16.13, 16.14, 17.4, 18.5, 26.6, 27.1, 27.4_

  - [x] 5.24 Write the rep sequence generator
    - `tests/generators/repSequence.ts`: a known number of full cycles, partial excursions, noise and gaps, returning the expected cycle count.
    - _Requirements: 23.3_

  - [x] 5.25 Write property test for rep count bounded by full cycles
    - **Property 8: Rep count bounded by full cycles**
    - **Validates: Requirements 4.1, 4.2, 4.5, 4.7, 23.3**

  - [ ]* 5.26 Write property test for values between thresholds
    - **Property 9: Values between thresholds never count**
    - **Validates: Requirements 4.4, 23.4**

  - [x] 5.27 Write property test for jitter below hysteresis
    - **Property 10: Jitter smaller than hysteresis adds no events**
    - **Validates: Requirements 4.3, 23.5**

  - [ ]* 5.28 Write property test for fast cycles and gaps
    - **Property 11: Fast cycles and long gaps do not count**
    - **Validates: Requirements 4.8, 4.9**

  - [ ]* 5.29 Write property test for rep event content and counting
    - **Property 12: Rep event content and counting**
    - **Validates: Requirements 4.6, 4.10, 6.3, 18.5**

  - [ ]* 5.30 Write property test for the squat rule
    - **Property 13: Squat needs both knees**
    - **Validates: Requirements 5.1, 5.3, 5.4**

  - [x] 5.31 Write the hold sequence generator
    - `tests/generators/holdSequence.ts`: valid and invalid spans with known timing.
    - _Requirements: 23.6, 23.7_

  - [x] 5.32 Write property test for hold timer accounting
    - **Property 18: Hold timer accounting**
    - **Validates: Requirements 9.1, 9.2, 9.4, 9.11**

  - [x] 5.33 Write property test for hold completion
    - **Property 19: Hold completion**
    - **Validates: Requirements 9.3, 9.8, 9.12, 9.15, 23.7**

  - [x] 5.34 Write property test for hold break and restart
    - **Property 20: Hold break and restart**
    - **Validates: Requirements 9.5, 9.6, 9.7, 19.5, 23.6**

  - [ ]* 5.35 Write property test for invisible required landmarks
    - **Property 21: Invisible required landmarks invalidate the hold frame**
    - **Validates: Requirements 9.10**

  - [ ]* 5.36 Write property test for entry and keep tolerance
    - **Property 22: Entry tolerance is narrower than keep tolerance**
    - Pranamasana only for now. Phase 4 extends it.
    - **Validates: Requirements 9.9, 13.5, 14.5, 19.3**

  - [ ]* 5.37 Write property test for pose shape validity (pranamasana)
    - **Property 23: Pose shape validity per pose**
    - Pranamasana only for now. Phases 4 and 5 extend it.
    - **Validates: Requirements 10.1, 10.3**

  - [ ]* 5.38 Write property test for guidance gating counting
    - **Property 27: Guidance gates counting**
    - **Validates: Requirements 15.7**

  - [ ]* 5.39 Write property test for supplied profile validation
    - **Property 30: Supplied profile validation**
    - **Validates: Requirements 16.13, 16.14**

  - [ ]* 5.40 Write property test for no events without a profile
    - **Property 31: No events without a profile**
    - **Validates: Requirements 16.6, 26.6**

  - [ ]* 5.41 Write property test for world landmarks affecting angles only
    - **Property 7: World landmarks affect angles only**
    - Phase 3 moves only. Later phases add the other position-based moves.
    - **Validates: Requirements 1.2, 1.3, 26.1**

  - [ ]* 5.42 Write property test for calibration never reducing reps
    - **Property 41: Calibration never reduces reps**
    - **Validates: Requirements 16.5, 16.10, 23.10**

  - [x] 5.43 Implement the Fixture_Replayer and acceptance tests
    - `tests/helpers/replayer.ts` (calibrate on the Neutral_Segment until a profile exists, fail naming the file on `calibration-failed` or no profile, then `setActiveMove` or `startHold` with the fixture's `replay` options, and feed the move frames) and `tests/acceptance/fixtures.test.ts` using `describe.each` over `fixtures/poses/*.json`.
    - Assert exact rep counts, the hold result with exact `hold-complete` and `hold-broken` counts, and expected guidance events. A parse failure fails with the file name.
    - Missing fixtures skip with a printed message naming the missing fixture, and never fail the run: each Move_Id, an incomplete or jittery rep movement, vrikshasana foot-on-knee, and each guidance kind. Moves not in `SUPPORTED_MOVES` skip with a "not implemented yet" message. Runs in Node with no webcam or network.
    - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.8, 22.9, 22.10, 22.12_

  - [ ]* 5.44 Write unit tests for the replayer with a Synthetic_Sequence fixture
    - Cover calibration failure naming the file, a parse failure, and a skip when the fixture is missing. A Synthetic_Sequence does not replace the recorded fixture as the acceptance test.
    - _Requirements: 22.5, 22.10, 22.11, 22.12_

- [x] 6. Checkpoint - STOP for go/no-go on recorded squat and Pranamasana fixtures
  - Do not continue to Phase 4 automatically. Run `npm test`, then report to the user: which fixtures exist in `fixtures/poses/`, which acceptance tests passed, failed or skipped (with the skip messages), and the event counts for each gaja-vadivu and pranamasana fixture.
  - Ask the user, with the user_input tool, whether the result is go or no-go, and wait for the answer. On go, continue with task 7. On no-go, tune values in `src/detector/config.ts` only (or fix the Phase 3 code the user points to), rerun, and ask again.

- [x] 7. Phase 4: Other seven standing moves
  - [x] 7.1 Extend `config.ts` with Phase 4 keys and calibration bindings
    - Add `lunge`, `swing`, `dodge`, `forwardBend`, `virabhadra` (with `supported` variants), `vrikshasana` (with `supported` and `kickstand` values) and the remaining `pranamasana`-style pose tolerances, with metadata and pair rules. Add the calibration binding rows for `lunge.straightDeg`, `swing.straightLegDeg`, `swing.restDeg` and `virabhadra.backLegStraightDeg`, using the less favourable side.
    - _Requirements: 6.1, 7.1, 7.2, 8.1, 8.4, 11.1, 12.1, 13.1, 13.3, 13.5, 14.1, 14.5, 14.8, 16.4, 16.5, 17.7, 19.2, 19.3_

  - [x] 7.2 Extend `measure.ts` for Phase 4
    - Add `hipFlexion` (180 minus the hip angle), `torsoShift`, shoulder angles, wrist and ankle positions, and segment distances for foot placement, all in Shoulder_Width_Units from Image_Landmarks.
    - _Requirements: 7.1, 8.1, 8.3, 11.1, 12.1, 13.1, 14.9, 26.1, 26.3, 26.4, 27.2_

  - [x] 7.3 Implement ashva-vadivu
    - `moves/ashvaVadivu.ts`: one channel per side (no side-name branching), disqualify when both knees are bent, per-side counts, `side` only in the event, no-jump check. Register it in `moves/repMoves.ts` and add it to `SUPPORTED_MOVES`.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 19.4_

  - [ ]* 7.4 Write property test for the lunge rule
    - **Property 14: Lunge needs exactly one bent knee**
    - **Validates: Requirements 6.1, 6.4**

  - [x] 7.5 Implement kalari-leg-swing
    - `moves/kalariLegSwing.ts`: per-side hip flexion with the straight-leg knee condition, block entry while the support knee is bent, count a higher swing the same as a reached one, `side` only, no-jump check. Register it.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [ ]* 7.6 Write property test for leg swing rules
    - **Property 15: Leg swing rules and amplitude independence**
    - Standing cases. Phase 5 adds the seated cases.
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.5, 18.8, 18.9**

  - [x] 7.7 Implement side-dodge
    - `moves/sideDodge.ts`: `torsoShift` against `dodge.shiftSwu` clamped at `dodge.limitSwu`, return within `dodge.centreSwu`, direction `left` when the shift is toward the left shoulder, no-jump check. Register it.
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 27.2_

  - [ ]* 7.8 Write property test for side-dodge direction and limit
    - **Property 16: Side-dodge direction and limit**
    - Standing cases. Phase 5 adds the seated cases.
    - **Validates: Requirements 8.1, 8.2, 8.4, 18.10, 27.2**

  - [ ]* 7.9 Write property test for the no-jump check
    - **Property 34: No-jump check**
    - Standing cases for gaja-vadivu, ashva-vadivu, kalari-leg-swing and side-dodge. Phase 5 adds the seated case.
    - **Validates: Requirements 5.5, 6.5, 7.6, 8.5, 19.4**

  - [x] 7.10 Implement hasta-uttanasana
    - `moves/hastaUttanasana.ts`: both shoulder angles above the overhead threshold, both elbows straight, both wrists above shoulders, no backbend measure. Register it in `moves/holdMoves.ts`.
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

  - [x] 7.11 Implement standing-forward-bend
    - `moves/standingForwardBend.ts`: `hipFlexion` above `forwardBend.minFlexionDeg` and both wrists below the hips. Bent knees are always accepted, with no knee limit and no depth minimum beyond `forwardBend.minFlexionDeg`. Register it.
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5_

  - [x] 7.12 Implement virabhadrasana-ii and side handling in the HoldTracker
    - `moves/virabhadrasanaII.ts`: bent front knee, straight back leg, arms horizontal and abducted, `side` from the bent knee, supported tolerances when a Support_Aid is declared. Extend `holdTracker.ts` with side locking (`opts.side` or first valid frame) and the side in `hold-progress` and `hold-complete`. Register it.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 9.13, 9.14_

  - [x] 7.13 Implement vrikshasana and the foot-near-knee guidance
    - `moves/vrikshasana.ts`: both leg assignments, foot on the calf or inner-thigh segment, knee-exclusion band, lifted knee range, the kickstand alternative, standing-leg side, supported tolerances and grace. Emit `foot-near-knee` through the Framing_Checker when the foot is in the band. Never complete a hold from frames with the foot in the band. Register it.
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8, 14.9, 14.10_

  - [ ]* 7.14 Extend property test for pose shape validity
    - **Property 23: Pose shape validity per pose**
    - Add hasta-uttanasana, standing-forward-bend and virabhadrasana-ii.
    - **Validates: Requirements 11.1, 11.2, 12.1, 12.3, 12.4, 13.1**

  - [ ]* 7.15 Write property test for vrikshasana foot placement
    - **Property 24: Vrikshasana foot placement**
    - **Validates: Requirements 14.1, 14.2, 14.3, 14.7, 14.8, 14.10**

  - [ ]* 7.16 Extend property test for entry and keep tolerance
    - **Property 22: Entry tolerance is narrower than keep tolerance**
    - Add every Phase 4 pose evaluator and the supported tolerance for virabhadrasana-ii and vrikshasana.
    - **Validates: Requirements 9.9, 13.5, 14.5, 19.3**

  - [x] 7.17 Extend the acceptance tests for the Phase 4 categories
    - Make sure `SUPPORTED_MOVES` now removes the "not implemented yet" skips, the incomplete or jittery rep case asserts an expected count of 0 or lower, and the vrikshasana foot-on-knee case asserts a result that is not complete. Missing fixtures still skip with a message.
    - _Requirements: 22.4, 22.5, 22.6, 22.7_

  - [x] 7.18 Retune the Vrikshasana tolerances and add the kickstand keep floor
    - Required. In `src/detector/config.ts` set `vrikshasana.footTolSwu` to entry 0.55 / keep 0.7 and `vrikshasana.supported.footTolSwu` to entry 0.65 / keep 0.8. Leave `kneeBandSwu` at 0.25 / 0.20. Set `vrikshasana.supported.kickstand.liftSwu` to entry 0.12 / keep 0.10 and keep the normal kickstand lift at 0.15 / 0.10. Add a metadata minimum of 0.10 on both `kickstand.liftSwu.keep` keys and a `CONFIG_PAIR_RULES` floor rule (or the existing pair rules), so `resolveConfig` throws `ConfigError` with the dotted key below the floor. Change `moves/vrikshasana.ts` only if the kickstand lift is not already tested at both entry and keep.
    - Choose the final floor so that neutral standing frames of the four committed fixtures and the first 3 s of the new clip are never valid (see 7.19), and record any change from the proposed numbers in the design section "Kickstand floor".
    - Acceptance: `fixtures/poses/vrikshasana-standing-complete-right-pexels-6967487.json` replays as complete 1, broken 0, side right; the existing fixture acceptance tests still pass.
    - _Requirements: 14.1, 14.2, 14.5, 14.7, 14.8, 14.11, 14.12, 17.7, 22.2_

  - [x] 7.19 Write the unit test for neutral standing frames
    - Required. `tests/detector/vrikshasanaNeutral.test.ts`: for the neutral frames (before `neutralSegmentEnd`) of `fixtures/poses/gaja-vadivu-*.json` and `pranamasana-*.json` and the first 3 s of the new Vrikshasana fixture, assert the vrikshasana evaluator is never valid with each tolerance set (normal and supported, entry and keep) and for either side. Add a case that `resolveConfig` rejects a kickstand keep lift below 0.10.
    - **Property 42: Standing never satisfies vrikshasana**
    - **Validates: Requirements 14.11, 14.12**

- [x] 8. Checkpoint - Phase 4
  - Closed on the synthetic tests. Real-body fixtures for the Phase 4 moves come from stock clips and in-game capture (game-session spec).
  - Ensure all tests pass, ask the user if questions arise.
  - Recording sessions for the Phase 4 moves need tasks 3.18 to 3.22 (recorder labels, notes, side, Support_Aid, per-side counts) to be done first. Seated items are deferred.

- [ ] 9. Phase 5: Seated variants
  - Deferred, the submission is standing only. Every sub-task of task 9 is optional (`*`) and is not implemented now. No required task depends on it.
  - [ ]* 9.1 Add the seated config keys and seated measures
    - Add the `seated` group (lean drop and return, cross reach, raise tolerance, arm rest, fold, shoulder level, chest band) with metadata. Extend `measure.ts` with `shoulderDrop`, `shoulderShift`, wrist position along the shoulder axis, wrist rise, and the image-vertical fallback when the hips are not visible.
    - _Requirements: 17.7, 18.2, 18.6, 18.7, 18.8, 18.10, 18.11, 18.12, 18.15_

  - [ ]* 9.2 Implement seated mode handling
    - Seated required set in the Framing_Checker (nose, shoulders, elbows, wrists, hips only while visible). `setPlayMode` resets rep and hold state. The Calibrator and `validateProfile` accept a missing hip height in seated mode. Skip the no-jump check and never emit `keep-feet-grounded` in seated mode.
    - _Requirements: 15.6, 18.1, 18.2, 18.5, 18.16, 16.3_

  - [ ]* 9.3 Implement the seated rep variants
    - Seated gaja-vadivu (shoulder drop), ashva-vadivu (cross reach, side of the reaching wrist), kalari-leg-swing (arm raise, amplitude independent) and side-dodge (shoulder shift). Same event types and Move_Ids as standing.
    - _Requirements: 18.4, 18.6, 18.7, 18.8, 18.9, 18.10_

  - [ ]* 9.4 Implement the seated hold variants
    - Pranamasana and hasta-uttanasana (same shape, image-vertical fallback), standing-forward-bend (shoulder drop and wrists below elbows), virabhadrasana-ii (arms only), vrikshasana (wrists together above shoulders, shoulders level). Apply the Hold_Target once, with no side in events.
    - _Requirements: 18.4, 18.11, 18.12, 18.13, 18.14, 18.17_

  - [ ]* 9.5 Register all nine seated variants
    - Make sure the registry holds one seated definition for each of the nine Move_Ids.
    - _Requirements: 18.3_

  - [ ]* 9.6 Write property test for seated moves
    - **Property 33: Seated moves ignore the lower body and keep event shapes**
    - **Validates: Requirements 18.1, 18.2, 18.4, 18.6, 18.7, 18.16**

  - [ ]* 9.7 Extend property test for leg swing with seated cases
    - **Property 15: Leg swing rules and amplitude independence**
    - **Validates: Requirements 18.8, 18.9**

  - [ ]* 9.8 Extend property test for side-dodge with seated cases
    - **Property 16: Side-dodge direction and limit**
    - **Validates: Requirements 18.10**

  - [ ]* 9.9 Extend property test for pose shape with seated cases
    - **Property 23: Pose shape validity per pose**
    - **Validates: Requirements 18.11, 18.12, 18.13, 18.14**

  - [ ]* 9.10 Extend property test for guidance lifecycle with the seated required set
    - **Property 26: Guidance lifecycle**
    - **Validates: Requirements 15.6**

  - [ ]* 9.11 Extend property test for world landmarks and seated measures
    - **Property 7: World landmarks affect angles only**
    - Add the seated measures and the other position-based moves. Also extend Property 17 for `shoulderDrop` and `shoulderShift`.
    - **Validates: Requirements 1.2, 1.3, 18.15, 26.1**

- [~] 10. Checkpoint - Phase 5
  - Deferred, the submission is standing only. Seated items (task 9) are deferred, so this checkpoint only confirms the standing tests still pass.
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Phase 6: Remaining properties, guidance kinds, scaffold and build checks
  - [ ]* 11.1 Write property test for mirror invariance
    - **Property 25: Mirror invariance and anatomical sides**
    - Cover all nine moves, standing and seated. The seated cases are deferred (the submission is standing only), so cover standing only for now.
    - **Validates: Requirements 13.2, 14.4, 23.14, 27.1, 27.3, 27.4**

  - [ ]* 11.2 Write property test for gentle event kinds
    - **Property 35: Only gentle event kinds**
    - **Validates: Requirements 19.1, 19.5, 23.9**

  - [ ]* 11.3 Extend property test for guidance lifecycle to all five guidance kinds
    - **Property 26: Guidance lifecycle**
    - Add `keep-feet-grounded` and `foot-near-knee`, and a test that each of the five kinds can be emitted.
    - **Validates: Requirements 15.1, 15.2, 15.3, 15.4, 15.5, 14.3, 19.4**

  - [ ]* 11.4 Write unit tests for defaults and event shapes
    - The seated registry part (18.3) is deferred, the submission is standing only. Default thresholds are partial-depth values (5.2, 13.3, 19.2), default hold target and grace values (9.13, 9.14), the nine-move registry with no floor pose (18.3, 19.6), event shapes for `side` only and data-only guidance (6.2, 7.4, 15.8, 27.4), a unit documented on every config key (17.3, 17.8), and no numeric literals outside `config.ts` (17.2).
    - _Requirements: 5.2, 6.2, 7.4, 9.13, 9.14, 13.3, 15.8, 17.2, 17.3, 17.8, 18.3, 19.2, 19.6, 27.4_

  - [ ]* 11.5 Write the scaffold check test
    - `scripts/check-scaffold.test.ts` reads `package.json`, lockfile, `.gitignore`, the tsconfig files and the source tree. Assert exact pins, the required scripts and `predev` and `prebuild`, `engines`, `strict`, no `DOM` in the detector `lib`, `.gitignore` entries and no `.kiro/` entry, no WASM committed, no CDN or analytics reference.
    - _Requirements: 24.2, 24.3, 24.4, 24.5, 24.6, 24.9, 24.10, 24.12, 24.13, 24.14, 25.16, 25.19_

  - [ ]* 11.6 Write the build test
    - Run `vite build` and assert that `dist/` has `index.html` and no recorder page, script or asset.
    - _Requirements: 20.1, 20.2, 24.11_

  - [x] 11.7 Clean up lint and typecheck
    - Run `npm run typecheck`, `npm run lint` and `npm test`, and fix any `no-magic-numbers`, import-boundary or DOM-type findings in `src/detector/`.
    - _Requirements: 1.7, 17.2, 24.7, 24.13_

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP. Required (unmarked) tests are the generators and properties that guard rep counting, holds, fixtures and the "never deeper" calibration rule (3.4, 3.5, 5.4, 5.8, 5.20, 5.24, 5.25, 5.27, 5.31 to 5.34). They run before the go/no-go checkpoint. The other generators stay optional.
- Task 6 is a hard stop. The agent must ask the user and wait for go or no-go before starting task 7.
- Tasks 3.8 and 3.11 (both completed) are superseded by tasks 3.12 to 3.17 for the neutral period (no fixed `calibration.durationMs` neutral period), the countdown, auto-stop, the camera preview and the cues. They stay marked completed.
- Seated mode is deferred: the submission is standing only. Task 9 sub-tasks are marked optional (`*`). Task 9 and checkpoint 10 are top-level tasks, which cannot carry the `*` marker, so each has a "Deferred" note line instead. Waves 37 to 42 of the dependency graph hold only the deferred seated tasks (9.x, checkpoint 10). No required task depends on them: 11.7 and checkpoint 12 need only the standing tasks and run after them.
- Tasks 3.18 to 3.22 (recorder labels display and snapshot, notes, Phase 4 fixture fields, replayer and acceptance updates, recorder unit tests) are required before the next recording session. Task 3 and its earlier sub-tasks keep their status.
- Tasks 3.23 to 3.26 (video file source for the recorder: pure schedule logic, Pose_Adapter video entry and DOM stepper, RecorderState file mode, recorder page) are required before fixtures can be made from stock clips. They sit in waves 26 to 28 of the dependency graph, after 3.20 and 3.22 and before task 7.
- Checkpoint 8 was closed on the synthetic tests. Real-body fixtures for the Phase 4 moves come from stock clips (Pexels licence) and from in-game capture (the game-session spec). The optional property tests (11.1 to 11.6 and the optional 7.x) are not being built in this spec.
- Recording fixtures is manual work by the user and is not a task. Acceptance tests skip with a message until fixtures exist.
- Each task references specific requirements. Property tests reference the numbered design properties.
- Property tests validate universal correctness properties. Unit tests validate specific examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5", "1.6"] },
    { "id": 2, "tasks": ["1.7"] },
    { "id": 3, "tasks": ["2"] },
    { "id": 4, "tasks": ["3.1"] },
    { "id": 5, "tasks": ["3.2"] },
    { "id": 6, "tasks": ["3.3", "3.7"] },
    { "id": 7, "tasks": ["3.4", "3.8"] },
    { "id": 8, "tasks": ["3.5", "3.6", "3.9", "3.10"] },
    { "id": 9, "tasks": ["3.11"] },
    { "id": 10, "tasks": ["3.12", "3.13", "3.14"] },
    { "id": 11, "tasks": ["3.15", "3.16", "3.17"] },
    { "id": 12, "tasks": ["4"] },
    { "id": 13, "tasks": ["5.1"] },
    { "id": 14, "tasks": ["5.2", "5.3"] },
    { "id": 15, "tasks": ["5.4", "5.5", "5.6", "5.7", "5.13"] },
    { "id": 16, "tasks": ["5.8", "5.14", "5.15", "5.16"] },
    { "id": 17, "tasks": ["5.9", "5.10", "5.11", "5.12", "5.17", "5.18"] },
    { "id": 18, "tasks": ["5.19", "5.20", "5.21", "5.22"] },
    { "id": 19, "tasks": ["5.23", "5.24", "5.31"] },
    { "id": 20, "tasks": ["5.25", "5.26", "5.27", "5.28", "5.29", "5.30", "5.32", "5.33", "5.34", "5.35", "5.36", "5.37", "5.38", "5.39", "5.40", "5.41", "5.42", "5.43"] },
    { "id": 21, "tasks": ["5.44"] },
    { "id": 22, "tasks": ["6"] },
    { "id": 23, "tasks": ["3.18"] },
    { "id": 24, "tasks": ["3.19", "3.21"] },
    { "id": 25, "tasks": ["3.20", "3.22"] },
    { "id": 26, "tasks": ["3.23"] },
    { "id": 27, "tasks": ["3.24", "3.25"] },
    { "id": 28, "tasks": ["3.26"] },
    { "id": 29, "tasks": ["3.27", "7.1"] },
    { "id": 30, "tasks": ["7.2"] },
    { "id": 31, "tasks": ["7.3", "7.10"] },
    { "id": 32, "tasks": ["7.5", "7.11"] },
    { "id": 33, "tasks": ["7.7", "7.12"] },
    { "id": 34, "tasks": ["7.4", "7.6", "7.8", "7.9", "7.13", "7.14"] },
    { "id": 35, "tasks": ["7.15", "7.16", "7.17"] },
    { "id": 36, "tasks": ["7.18"] },
    { "id": 37, "tasks": ["7.19"] },
    { "id": 38, "tasks": ["8"] },
    { "id": 39, "tasks": ["9.1"] },
    { "id": 40, "tasks": ["9.2"] },
    { "id": 41, "tasks": ["9.3", "9.4"] },
    { "id": 42, "tasks": ["9.5"] },
    { "id": 43, "tasks": ["9.6", "9.7", "9.8", "9.9", "9.10", "9.11"] },
    { "id": 44, "tasks": ["10"] },
    { "id": 45, "tasks": ["11.1", "11.2", "11.3", "11.4", "11.5", "11.6"] },
    { "id": 46, "tasks": ["11.7"] },
    { "id": 47, "tasks": ["12"] }
  ]
}
```
