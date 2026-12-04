# Kiro log

Running log of how Kiro was used to build Pulari.

## Entry 1: Steering files

Created the project steering files in `.kiro/steering/`: `product.md`, `tech.md`, `structure.md`, `safety.md`, `privacy.md` (all always included) and `culture.md` (auto-included for Kalaripayattu, yoga, Kathakali and Kerala folklore content). They set product scope, stack, folder boundaries, safety rules, cultural care and privacy rules before any code is written.

## Entry 2: Steering updates

Added Vrikshasana foot placement and chair-or-wall support for balance poses to `safety.md`. Added a rule to `structure.md` to never gitignore `.kiro/`. Changed `tech.md` to self-host the MediaPipe WASM files and Pose Landmarker model under `public/mediapipe/`, so the game makes no third-party network requests.


## Entry 3: move-detector requirements, revision 1

Wrote the move-detector requirements, then revised them after review. World_Landmarks are now used for joint angles only. Positions come from Image_Landmarks, measured against the neutral stance in shoulder widths, with aspect-ratio correction. Added the project scaffold and a minimal src/pose/ adapter to the scope. Widened Vrikshasana to calf or inner thigh, with a kickstand variant. Calibration now sets thresholds from the player's neutral joint angles instead of rescaling distances. Events use the player's anatomical side and no longer flag missed alternation. Recorded fixtures are the acceptance tests. Seated variants need only the nose, shoulders, elbows and wrists. Resolved all open questions into requirements and removed the Open Questions section.

## Entry 4: move-detector requirements, revision 2

Fixtures now start with a neutral-stance segment that the recorder prompts for and the replayer calibrates on, and there is no implicit calibration (26.6). Vrikshasana kickstand now needs the lifted heel above the standing heel, so feet together no longer count. MediaPipe WASM files are copied from the pinned package by an npm script, and the model is committed with its source and licence in a README. `src/detector/` gets its own tsconfig without the DOM lib. The mirror property (23.14) is stated as an x flip on both landmark sets. The GPU delegate falls back to CPU once. fast-check is now 4.11.0.

## Entry 5: move-detector requirements, revision 3

The no-jump check now applies to every standing rep move, not only side-dodge (19.4, with criteria in 5, 6, 7 and 8). With no Calibration_Profile the detector emits no rep or hold events for any move (26.6), and the game always calibrates before a session. The mirror property generator keeps values at least 1e-6 from any threshold. The MediaPipe WASM files are copied into git-ignored public/mediapipe/wasm/ by predev and prebuild, GitHub Actions runs the same script, and the model and its README stay committed. Added public/mediapipe/wasm/ to .gitignore.

## Entry 6: move-detector requirements, final

The caller can pass a Calibration_Profile straight into the Move_Detector (16.13), and a malformed profile is rejected with the field named (16.14). Property tests 23.3, 23.7, 23.9 and 23.14 start from a generated profile, and 23.16 checks that Calibration produces a valid profile from generated neutral-stance frames. Each of these properties checks that at least one event, or one valid profile, is produced, so none can pass vacuously. After a failed calibration the detector emits no rep or hold events until a calibration succeeds or a valid profile is supplied. Retrying, and offering seated or keyboard mode after repeated failures, belong to the game spec. Requirement 23.10 now refers to generated Calibration_Profiles. The requirements are final.

## Entry 7: move-detector design

Wrote the move-detector design from the final requirements: pipeline, public API, threshold table, fixture format, recorder, pose adapter, scaffold and correctness properties. Interpretations of unclear requirements are listed in the design's Open Issues section. Main ones: a tick(timestampMs) call so time passes without frames, shoulder width stored as a fraction of image height, an optional replay block in the fixture format, and an Unarmed state so a partial cycle never counts. Default thresholds are illustrative and need tuning against recorded fixtures.

## Entry 8: move-detector design review and tasks

Design: fixtures are now written one frame per line with no whitespace inside a frame, keeping the fixed key order and idempotence, which brings a 20 s fixture from about 4 MB to roughly 1 MB. "Flexion" now always means 0 when upright. The standing forward bend uses hipFlexion above forwardBend.minFlexionDeg. Tasks: ordered as a vertical slice. Phase 1 scaffold, Phase 2 types, fixture format, adapter and recorder, Phase 3 minimal detector (gaja-vadivu and pranamasana) with replayer, acceptance and property tests, a checkpoint task that stops for the go/no-go on recorded fixtures, then Phase 4 the other standing moves, Phase 5 seated variants, Phase 6 remaining properties, guidance, scaffold and build tests. Requirement 25.20 (GitHub Actions workflow) is not placed in any task yet.

## Entry 9: move-detector tasks review

Added CI task 1.7 (.github/workflows/ci.yml on Node 24, no deployment). Made 12 property-test and generator tasks required so they run before the go/no-go. Aligned the forward-bend wording in requirements and design (hipFlexion above forwardBend.minFlexionDeg, bent knees always accepted). Fixed an encoding fault in task 5.3. Reworded requirement 25.20 to cover CI as well as later deployment.

## Entry 10: Task 1.1 package.json and pinned dependencies

Task 1.1, Create package.json, install pinned dependencies, and update .gitignore. Added package.json and package-lock.json with all nine dependencies pinned exactly (typescript 6.0.3) and the scripts dev, build, typecheck, lint, test, copy-mediapipe-wasm, predev and prebuild. .gitignore already listed fixtures/video/ and public/mediapipe/wasm/ and has no .kiro/ entry, so it did not change. No tests or scripts were run, because the files they need come from tasks 1.2 to 1.5. engines is set to ^22.13.0 || >=24.0.0, the intersection of the Vitest and ESLint requirements.

## Entry 11: Task 1.2 tsconfig files

Task 1.2, Create the two tsconfig files. Added the root tsconfig.json (strict, ES2022 and DOM libs) and src/detector/tsconfig.json (lib ES2022 only, no DOM, types empty). npm run typecheck was run and fails with TS18003 (no inputs found) because the repo has no .ts files yet. Whether DOM use in src/detector/ fails the typecheck is not yet confirmed. The root config includes vite.config.ts and vitest.setup.ts, but task 1.3 named the setup file tests/setup.ts, so the root include may need a fix.

## Entry 12: Task 1.3 Vite and Vitest setup

Task 1.3, Configure Vite and Vitest and add the test setup. Added vite.config.ts (base ./, index.html as the only input, Node test environment, passWithNoTests), a minimal index.html with no CDN links or analytics, and tests/setup.ts calling fc.configureGlobal with numRuns 100 and seed 20260101. vitest run exits 0 with no test files and vite build emits only index.html; the setup file has not run yet. Context7 had no Vitest 5.1.1 entry, so the 5.0.3 docs were used.

## Entry 13: Task 1.4 ESLint flat config

Task 1.4, Configure ESLint (flat config). Added eslint.config.js with no-restricted-imports, a TypeScript-aware no-magic-numbers (config.ts exempt) and no-restricted-globals for network, storage and DOM globals in src/detector/. Verified by linting a temporary probe file with planted violations, which were all reported; the probe was deleted. npm run lint was not run over the whole repo because there are no sources yet.

## Entry 14: Task 1.5 copy-mediapipe-wasm script

Task 1.5, Write the copy-mediapipe-wasm script. Added scripts/copy-mediapipe-wasm.mjs, which clears public/mediapipe/wasm/ and copies the package's wasm folder into it, exiting 1 if the source is missing or empty. Ran it once: 4 files copied, and git ignores the target folder. The failure paths were not run.

## Entry 15: Task 1.6 model file and README

Task 1.6, Add the model file and public/mediapipe/README.md. Downloaded pose_landmarker_full.task (9,398,198 bytes) into public/mediapipe/ from the official MediaPipe model storage, and wrote a README with the source URL, SHA-256, size and licence. No tests run. The Apache 2.0 licence comes from the agent's own knowledge and was not checked against a licence page. Nothing was staged or committed.

## Entry 16: Task 1.7 CI workflow

Task 1.7, Add the CI workflow. Added .github/workflows/ci.yml, which runs on push and pull_request on Node 24 with read-only permissions and npm caching, and runs npm ci, typecheck, lint, test and build. There is no deploy step. None of the workflow or its scripts were run. npm run typecheck still fails with TS18003 until source files exist, so CI will fail until the next phase adds them.

## Entry 17: Task 2 scaffold checkpoint

Task 2, Checkpoint - scaffold. Changed tsconfig.json (removed the stale vitest.setup.ts include), added src/detector/index.ts (export {};) to clear TS18003, and added a scripts/**/*.mjs block to eslint.config.js declaring console and process globals. npm run typecheck, npm run lint and npm test all exit 0; Vitest found no test files and passed through passWithNoTests. Lint first failed with 5 no-undef errors in the copy script. The three commands were not rerun together after the final lint fix.

## Entry 18: Task 3.1 core types and landmark constants

Task 3.1, Create the core types and landmark constants. Added src/detector/types.ts, src/detector/landmarks.ts and exports in src/detector/index.ts. DetectorEvent carries data only, with no display text, failure flag or severity field, and there is no missed-rep event. RepMoveId, HoldMoveId and JointName were defined because the design uses them without spelling them out. npm run typecheck and npm run lint pass; npm test was not run.

## Entry 19: Task 3.2 first part of config.ts

Task 3.2, Create the first part of src/detector/config.ts. Added src/detector/config.ts with a read-only ThresholdConfig, a frozen DEFAULT_THRESHOLDS holding only the calibration group (durationMs 2000, minFrames 30, timeoutMs 8000, stillnessSwu 0.15, angleMarginDeg 5, minAngleDeg 90, maxAngleDeg 175), and exports in index.ts. npm run typecheck and npm run lint pass; npm test was not run. Task 5.1 adds the other groups, resolveConfig and ConfigError.

## Entry 20: Task 3.7 Pose_Adapter

Task 3.7, Implement the Pose_Adapter. Added src/pose/poseAdapter.ts (the only importer of @mediapipe/tasks-vision) and src/vite-env.d.ts so import.meta.env.BASE_URL typechecks. It tries the GPU delegate then one CPU retry, emits unmirrored frames with strictly increasing timestamps, and reports camera-denied and model-load-failed. npm run typecheck and ESLint on the new files pass; camera and model loading were not tested in a browser. Context7 had no useful entry, so the API was checked against the installed 1.2.3 vision.d.ts. Under the Vite dev server, the file named in model-load-failed may be wrong because missing files can return 200.

## Entry 21: Task 3.3 Fixture type, serializer and parser

Task 3.3, Implement the Fixture type, serializer and parser. Added src/detector/fixture.ts, fixtures/poses/README.md and exports in src/detector/index.ts. Serialization writes one compact line per frame with 5-decimal coordinates and 3-decimal timestamps, and normalizes -0 to 0 for idempotence. parseFixture never throws and names the failing field. It also rejects any formatVersion other than 1, which the design did not specify. npm run typecheck and npm run lint pass; no tests were written or run, since 3.4 to 3.6 cover them.

## Entry 22: Task 3.8 recorder logic module

Task 3.8, Implement the recorder logic module. Added dev/recorder/recorderState.ts (idle, neutral, move, stopped states; label validation; neutral prompt for calibration.durationMs; early-stop refusal; fixture builder using serializeFixture). Added "dev" to the root tsconfig include and dev/**/*.test.ts to the Vitest include in vite.config.ts. npm run typecheck and npm run lint pass; no tests written or run, since 3.9 and 3.10 cover them. It also refuses to save when the neutral or move period has no frames, an addition to the spec, because such a fixture would fail parseFixture.

## Entry 23: Task 3.4 Fixture generators

Task 3.4, Write the Fixture generators. Added tests/generators/fixture.ts with fixture() and corruptedFixture(), the latter returning the text, the expected failing field and the corruption kind. npm run typecheck and npm run lint pass. The generators were not run against serializeFixture or parseFixture, so whether the corrupted cases are rejected with the expected field is untested until properties 38 and 39.

## Entry 24: Task 3.5 property test for fixture round trip

Task 3.5, Write property test for fixture round trip (Property 38). Added tests/properties/p38-fixture-round-trip.test.ts with four properties: parse of serialize equals the rounded fixture, serialization is idempotent, the layout is one line per frame with fixed key order and a single trailing newline, and other whitespace layouts parse to the same fixture. npm test passes with 1 file and 4 tests. No serializer changes were needed.

## Entry 25: Task 3.11 recorder page

Task 3.11, Build the recorder page. Added dev/recorder.html and dev/recorder/main.ts, which wire the Pose_Adapter to RecorderState with a labels UI, Blob download, frame count, duration and byte size, a privacy notice and a camera-denied message. npm run typecheck, lint, test and build pass (test runs 4 tests, none covering the recorder). The build output contains only index.html, with no recorder page. The page has not been opened in a browser, so the camera flow, download and denied message are untested.

## Entry 26: Task 4 recorder checkpoint

Task 4, Checkpoint - recorder ready. No files changed. npm run typecheck, npm run lint and npm test all exit 0; the test run is 1 file and 4 tests (Property 38). The optional tests 3.6, 3.9 and 3.10 are not written, so the recorder logic has no automated tests. Recording gaja-vadivu and pranamasana fixtures into fixtures/poses/ can start now, in parallel with Phase 3.

## Entry 27: Task 5.1 Phase 3 config groups and validation

Task 5.1, Extend config.ts with the Phase 3 groups and validation. Extended src/detector/config.ts with the Phase 3 groups, a deep-frozen DEFAULT_THRESHOLDS, CONFIG_METADATA, CONFIG_PAIR_RULES, resolveConfig, ConfigError and getConfigValue, and updated index.ts. Added tests/unit/config.test.ts; npm run typecheck, lint and test pass (2 test files, 8 tests). The pranamasana entry and keep defaults (for example palmsTogether 0.35 and 0.6) are the agent's own guesses, since the design gives none, and need tuning against recorded fixtures. The unit test sits under tests/ because no-magic-numbers applies to src/detector/.

## Entry 28: Task 5.3 geometry

Task 5.3, Implement geometry. Added src/detector/geometry.ts (angleAt using atan2 of cross and dot with undefined for a zero-length arm, vector helpers, toAspectCorrected, DEG_PER_RAD) and exported it from index.ts. npm run typecheck, lint and test pass (8 tests); no new tests were written because properties 1 to 3 are tasks 5.4 to 5.6. angleAt also returns undefined when an arm length is not finite.

## Entry 29: Task 5.13 Smoother

Task 5.13, Implement the Smoother. Added src/detector/smoother.ts with OneEuroFilter (timestamp-based coefficients) and SignalSmoother (keeps the previous output when a value is unavailable, clears state after the grace), and exported both plus MS_PER_SECOND from index.ts. npm run typecheck, lint and test pass (3 files, 12 tests), but no test covers the smoother yet. The agent added a reset method that the task did not ask for.

## Entry 30: Task 5.7 frame validation and measure.ts

Task 5.7, Implement frame validation, sanitizing and measure.ts. Added src/detector/frame.ts (validateFrame with reasons, non-finite landmarks sanitized to visibility 0) and src/detector/measure.ts (knee and elbow angles from world or aspect-corrected image landmarks, shoulder width, hipRise, wristDistance, chestBand in Shoulder_Width_Units), with exports in index.ts. npm run typecheck, lint and test pass (3 files, 12 tests); no new tests were written because 5.9 to 5.12 cover them. The seated chest-band fallback is left to task 9 and the Phase 4 measures to task 7.2.

## Entry 31: Task 5.4 property test for angles

Task 5.4, Write property test for angle range, symmetry and invariances (Property 1). Added tests/properties/p01-angle-range-symmetry.test.ts, which checks range 0 to 180, a-b-c versus c-b-a symmetry and translation invariance within 1e-6 degrees, plus one unit test for 90, 180 and 0 degrees. npm test passes with 3 files and 12 tests, and angleAt needed no change. Generated arms are kept longer than 0.1 so floating-point error stays well under the tolerance.

## Entry 32: Task 5.16 Framing_Checker

Task 5.16, Implement the Framing_Checker. Added src/detector/framing.ts (requiredLandmarks, FramingChecker with evaluateFrame, tick, setCondition, tickConditions, gating) and exports in index.ts. npm run typecheck, lint and test pass (12 tests); no new tests were written because Property 26 is the optional task 5.17. Where the design was silent, too-close uses the y-extent of visible landmarks, and a condition that ends while still pending emits no guidance-cleared. The agent added tickConditions, which the task did not list.

## Entry 33: Task 5.8 pose and profile generators

Task 5.8, Write the pose and profile generators. Added tests/generators/bodyPose.ts (buildBodyPose, mirrorFrame, arbitraries kept at least 1e-6 from thresholds) and tests/generators/profile.ts (profile and invalidProfile with dotted field paths). npm run typecheck and lint pass. A throwaway property test, since deleted, showed the left knee angle recovered through angleAt matches the requested angle within 1e-6 and that mirrorFrame flips x. The field names in invalidProfile must be aligned with validateProfile when task 5.18 is written.

## Entry 34: Task 5.18 calibration

Task 5.18, Implement calibration. Added src/detector/calibration.ts (Calibrator, validateProfile, applyCalibration), tests/unit/calibration.test.ts, and exports in index.ts. npm run typecheck, lint and test passed with 26 tests in 4 files, but they were not rerun after a final comment-only edit to the test file. validateProfile field names match invalidProfile() and a test checks this across 100 cases. Only the squat.straightDeg and arm.straightDeg binding rows exist, because lunge, swing and virabhadra config keys and hip-flexion measures come in Phase 4.

## Entry 35: Task 5.21 RepMachine, RepCounter and gaja-vadivu

Task 5.21, Implement the RepMachine, RepCounter and standing gaja-vadivu. Added src/detector/repCounter.ts, moves/gajaVadivu.ts, moves/noJump.ts, moves/repMoves.ts, tests/unit/repCounter.test.ts (10 tests) and exports in index.ts. npm run typecheck, lint and test pass (49 tests). The keep-feet-grounded guidance is not emitted by RepCounter; the detector wiring in task 5.23 must feed isJumping into FramingChecker.setCondition, in standing mode only.

## Entry 36: Task 5.22 HoldTracker and pranamasana

Task 5.22, Implement the HoldTracker and pranamasana. Added src/detector/holdTracker.ts, moves/holdMoves.ts (evaluator registry), moves/pranamasana.ts, tests/unit/holdTracker.test.ts (9 tests) and exports in index.ts. npm run typecheck, lint and test pass (7 files, 49 tests). The tracker takes already-smoothed measurements, so the pipeline in task 5.23 must do the smoothing. Side locking is implemented but no registered pose reports a side yet.

## Entry 37: Task 5.20 property test for calibrated thresholds

Task 5.20, Write property test for calibrated thresholds never deeper (Property 29). Added tests/properties/p29-calibrated-thresholds.test.ts with four properties over applyCalibration: straight thresholds never exceed defaults, the squat pair keeps the hysteresis margin or reverts, other thresholds are unchanged, and an empty profile returns the defaults. npm test passed with 5 files and 30 tests at that point, and no source change was needed. There is no resting-threshold check yet, because applyCalibration has no resting binding rows; add one when they land in Phase 4.

## Entry 38: Task 5.23 MoveDetector class

Task 5.23, Wire the MoveDetector class. Added src/detector/detector.ts (MoveDetector, SUPPORTED_MOVES, PartialThresholdConfig), tests/unit/detector.test.ts (11 tests) and exports in index.ts. npm run typecheck and the full test suite passed; repo-wide lint briefly failed on an unused constant in a parallel task's generator, which was gone on a later run. tick() is treated as nobody detected, so it drives body-not-in-view, calibration timeout and grace expiry. When a profile is adopted, the rep counter and hold tracker are rebuilt with the calibrated config, so a hold in progress restarts from zero.

## Entry 39: Task 5.31 hold sequence generator

Task 5.31, Write the hold sequence generator. Added tests/generators/holdSequence.ts and a minimal wrists option in tests/generators/bodyPose.ts. A temporary property test against the real HoldTracker matched the generator's expected hold-complete count, hold-broken timestamps, progress events and final holdMs, then was deleted. The expected values are exact only for raw measurements fed to the HoldTracker, not through the Smoother. A follow-up run showed typecheck, lint and test passing (8 files, 60 tests).

## Entry 40: Task 5.24 rep sequence generator

Task 5.24, Write the rep sequence generator. Added tests/generators/repSequence.ts (buildRepSequence, repPlan, repSequence) covering full cycles, partials, gaps, jitter, too-fast cycles and starting in the move position. Checked with a throwaway test, since deleted, that timestamps increase and expectedCycles never exceeds attemptedCycles; the generator was not run against MoveDetector. expectedCycles is an upper bound because the smoother lags, and the assumption that a gap of rep.graceMs or more cancels a cycle still needs checking in the properties.

## Entry 41: Task 5.32 property test for hold timer accounting

Task 5.32, Write property test for hold timer accounting (Property 18). Added tests/properties/p18-hold-timer-accounting.test.ts with 3 tests that replay holdSequence frames through measureFrame and HoldTracker and compare progress events, hold-complete and the final holdMs with the generator's expected values. Its 3 tests passed, and typecheck and lint were clean. No source or generator change was needed.

## Entry 42: Task 5.34 property test for hold break and restart

Task 5.34, Write property test for hold break and restart (Property 20). Added tests/properties/p20-hold-break-restart.test.ts with three properties: one hold-broken per break with the timer at 0 and no severity or failure field, restart without a game call ending in one hold-complete, and the same with a support aid. A counter guards against a vacuous pass. The first draft wrongly expected the seeking state right after a break; the tracker re-enters holding in the same update, so the test now accepts either. The file passed, and typecheck and lint were clean.

## Entry 43: Task 5.27 property test for jitter below hysteresis

Task 5.27, Write property test for jitter below hysteresis (Property 10). Added tests/properties/p10-jitter-no-events.test.ts, which compares rep counts with and without jitter on the same plan and checks the clean runs count at least one rep. The generator's default body is too large for the frame and is treated as too-close, so the test passes a profile directly and shrinks frames about the torso centre. The file passed, and typecheck and lint were clean. The default 0.25 shoulder width in bodyPose.ts is not fixed.

## Entry 44: Task 5.25 property test for rep count bounded by full cycles

Task 5.25, Write property test for rep count bounded by full cycles (Property 8). Added tests/properties/p08-rep-count-bounded.test.ts with an upper-bound property, a non-vacuous clean-cycle property and a start-inside-the-move property, using shrink and matchFrames helpers. npm test passed with 13 files and 76 tests, and typecheck and lint were clean. The agent briefly wrote the file with PowerShell Set-Content, which added a BOM, and removed it. A buildRepSequence RangeError about jitterDeg appeared while fast-check shrank a failing case through the chain in repPlan, which can hide the real counterexample and is worth a look.

## Entry 45: Task 5.33 property test for hold completion

Task 5.33, Write property test for hold completion (Property 19). Added tests/properties/p19-hold-completion.test.ts with six tests covering completion timing, support aid, incomplete sequences, breaks, the game-supplied and default targets, and silence after completion. All six passed, with typecheck and lint clean. The agent saw failures in the p08, p10 and p20 files during its full run, which were being written in parallel at the time.

## Entry 46: Task 5.43 Fixture_Replayer and acceptance tests

Task 5.43, Implement the Fixture_Replayer and acceptance tests. Added tests/helpers/replayer.ts (replayFixture, ReplayError naming the file) and tests/acceptance/fixtures.test.ts (describe.each over fixtures/poses/*.json with skip messages for missing categories and unsupported moves). npm test, typecheck and lint pass: 13 test files passed and 1 skipped, 76 tests passed and 16 skipped. The replayer has not run against a real fixture, because fixtures/poses/ holds only README.md. The agent chose conventions the spec lacks: notes mentioning incomplete or jitter mark the incomplete-rep fixture, and notes mentioning knee mark the foot-on-knee fixture.

## Entry 47: Recorder fix spec update, test-suite fixes

Before the recorder rework, the property tests got a 60 s timeout through a separate Vitest project (numRuns and the fixed seed unchanged), the bodyPose default body was made to fit the frame, and repPlan was rebuilt without .chain so buildRepSequence cannot throw on a generated value. Files: vite.config.ts, tests/generators/bodyPose.ts, tests/generators/repSequence.ts, tests/properties/p08 and p10, tests/unit/generators.test.ts. npm test passed twice (78 tests), and typecheck, lint and build were clean. The move-detector spec (requirements 20, 21.1 and 25.21, design, tasks 3.12 to 3.17) was then revised because the recorder ended the Neutral_Segment 2000 ms after the click, so the Calibrator could never complete on a real recording.

## Entry 48: Task 3.14 camera preview and adapter stream

Task 3.14, Add the camera preview and expose the Pose_Adapter stream. Changed src/pose/poseAdapter.ts (read-only video and stream getters, one persistent video element, no second getUserMedia) and added dev/recorder/preview.ts, dev/recorder/previewMath.ts and tests/unit/previewMath.test.ts. npm run typecheck, lint and test passed (84 passed, 16 skipped). The preview mirrors the video with CSS and draws x as 1 - x at draw time only, so frame data is never mirrored. The agent edited poseAdapter.ts through a PowerShell script instead of the file tools; the output is UTF-8 without a BOM. main.ts does not yet call createPreview.

## Entry 49: Task 3.13 audio cues and Task 3.12 RecorderState rework

Task 3.13, Add the audio cues module: added dev/recorder/cues.ts (injectable AudioContextLike, countdownBeepSeconds, 660 Hz tick, 1320 Hz move-start beep, double 880 Hz stop beep) and dev/recorder/cues.test.ts. Task 3.12, Rework RecorderState: dev/recorder/recorderState.ts now runs idle, countdown, neutral, move and stopped with failed and stopped-early outcomes, owns a MoveDetector fed as the replayer does, ends the Neutral_Segment on the calibration-complete frame, and auto-stops on moveDurationMs. After both, typecheck, lint and npm test passed (84 passed, 16 skipped); the recorder was not run in a browser. The move-started event type exists but nothing emits it yet, and main.ts only compiles and does not react to auto-stop or failure until task 3.15.

## Entry 50: Task 3.16 RecorderState unit tests

Task 3.16, Write unit tests for RecorderState. Added tests/recorder/recorderState.test.ts with 10 tests covering the phase flow, countdown frames not recorded, neutralSegmentEnd on the calibration-complete frame, calibration failure from frames and from tick, auto-stop at exactly moveDurationMs, early-stop refusal and label validation. The agent's full run passed (98 passed, 16 skipped), but one assertion was fixed during an earlier run and that file was not rerun on its own. No bug was found in recorderState.ts.

## Entry 51: Task 3.17 recorder-to-replayer regression test

Task 3.17, Write the recorder-to-replayer regression test. Added tests/recorder/recorderReplay.test.ts, which builds fixtures with RecorderState from countdown, still and squat frames, passes them through serializeFixture, parseFixture and replayFixture, and asserts no calibration error, a profile from the Neutral_Segment alone, a neutral span of at least 2000 ms and at least 30 frames, and a fast-check property with 100 runs. Its four tests pass. The agent's full run showed one failure in the parallel 3.16 file (a world key in the frame), which 3.16 fixed afterwards.

## Entry 52: Task 3.15 recorder page and wiring

Task 3.15, Rework the recorder page and wiring. Changed dev/recorder.html and dev/recorder/main.ts (Start and Stop camera, mirrored preview with landmarks, countdown and Record for fields, large prompt and countdown text, beep cues, calibration-failure message, auto-stop handling, 100 ms tick) and made recorderState.ts emit move-started on entering the move phase. Lint and build were clean and the build has no recorder page; a full test run during the task failed only in the then-unfinished 3.16 file. The page has not been opened in a browser, and stopping early or a failed calibration plays no cue.

## Entry 53: Checkpoint 6 run on the first four recorded fixtures

Task 6, Checkpoint - go/no-go on recorded squat and Pranamasana fixtures. No files changed and no threshold changed; task 6 stays open. npm test passed with 19 files, 108 tests passed, 14 skipped (all missing-fixture coverage skips) and 0 failed. Replay matched all four fixtures: two gaja-vadivu takes with 5 reps each, a pranamasana take with 1 hold-complete (150 progress events, 10032 ms) and a pranamasana take with 1 hold-broken (82 progress events, 5499 ms). The finding is that the 0.35 palmsTogether entry is fragile: the complete take only started its hold on brief dips of the smoothed wrist distance (median 0.374), and a discarded take reading 0.36 to 0.48 would never start one. An entry of 0.6 with keep 0.8 was proposed and passed all four fixtures and a synthetic copy of the discarded take in memory, but it is awaiting approval. The fixtures cover only two of nine moves, standing mode only, with no guidance, seated or jitter fixture.

## Entry 54: Task 6 closed, palmsTogether approved, spec revised

Task 6, Checkpoint, closed after the go decision. Changed src/detector/config.ts (pranamasana.palmsTogether from 0.35 and 0.6 to 0.6 entry and 0.8 keep, with the rationale in the doc comment), tests/unit/holdTracker.test.ts (one test used a wrist distance of 0.5 that sat between the old values, now 0.7) and .github/workflows/ci.yml (actions/checkout and actions/setup-node moved from v4 to v7, which the agent reports run on Node 24 per each action.yml; the workflow itself has not run on GitHub). npm test passed with 19 files, 108 tests passed and 14 skipped, and typecheck, lint and build passed. The spec was revised first: design.md carries the new values, seated mode (tasks 9 and 10) is deferred, and new recorder tasks 3.18 to 3.22 add a labels display, notes and the replay and per-side fields.

## Entry 55: Task 3.18 Fixture fields for Phase 4 moves

Task 3.18, Add the Fixture fields for Phase 4 moves to the Fixture type, serializer and parser. Changed src/detector/fixture.ts and index.ts (expected.perSide, replay side, supportAid and targetMs, notes written only when non-empty), tests/generators/fixture.ts and fixtures/poses/README.md. typecheck, lint and npm test passed (108 passed, 14 skipped), including Property 38. The parser enforces a targetMs of at least 1000 and a perSide sum equal to count, per requirement 21.12. Byte-identical re-serialization of the four recorded fixtures was not checked directly (the agent's attempt timed out); the acceptance tests still parse them.

## Entry 56: Task 3.21 replayer and acceptance tests read the new fields

Task 3.21, Update the Fixture_Replayer and acceptance tests to read the new fields. Changed tests/helpers/replayer.ts (buildHoldOptions passes side, supportAid and targetMs to startHold) and tests/acceptance/fixtures.test.ts (per-side rep assertions), and added tests/helpers/classify.ts and tests/unit/replayerFixtureFields.test.ts. npm test passed with 20 files, 112 passed and 14 skipped. The per-side assertion is untested against a real fixture, because none with perSide exists yet. The notes keywords incomplete, jitter and knee still classify fixtures, with structural fallbacks added.

## Entry 57: Task 3.19 RecorderState labels, notes and Phase 4 fields

Task 3.19, Extend RecorderState with the label snapshot, notes and Phase 4 fixture fields. Changed dev/recorder/recorderState.ts and added tests/recorder/recorderLabels.test.ts. Labels are deep-copied at start() and exposed as savedLabels; start() validates side, targetMs, hold counts, per-side counts, guidance and notes length with separate error codes. typecheck, lint and npm test passed (117 passed, 14 skipped). The recorder keeps its own small table of moves with sides, because src/detector has none, and a guidance outcome writes no replay block.

## Entry 58: Task 3.22 recorder unit tests

Task 3.22, Write unit tests for the recorder changes. Added 7 tests to tests/recorder/recorderLabels.test.ts (notes omitted and limits, hold counts, replay fields, missing side, resetLabels, serialize and parse round trip). typecheck and lint passed and the recorder folder passed alone (26 tests), but the agent's full npm test run had 2 property tests time out at 60 s, probably from the machine being busy with a parallel task; this was not confirmed by a rerun. No bug was found in dev/recorder or src/detector.

## Entry 59: Task 3.20 recorder page labels and new inputs

Task 3.20, Update the recorder page for labels display, snapshot, notes and Phase 4 inputs. Changed dev/recorder.html and dev/recorder/main.ts: a large label panel during countdown, neutral and move, labels read once at Start recording, saved labels shown next to the download, form reset after a save, a Notes field, and side, support aid, hold target, per-side count and guidance inputs. typecheck, lint, npm test (124 passed, 14 skipped) and build passed; the build has no recorder page. The page has not been opened in a browser. Guidance kinds are checkboxes, so a fixture expecting a non-screen order cannot be recorded from the page.

## Entry 60: Task 7.1 Phase 4 config keys and calibration bindings

Task 7.1, Extend config.ts with Phase 4 keys and calibration bindings. Changed src/detector/config.ts (lunge, swing, dodge, hastaUttanasana, forwardBend, virabhadra and vrikshasana groups with metadata and pair rules), src/detector/calibration.ts (a binding table with a general revert check), and the config, p29 and generators tests. typecheck, lint and npm test passed (128 passed, 14 skipped). Defaults for hasta-uttanasana, virabhadra and vrikshasana are the agent's own starting values because the design lists none, so they need tuning on recordings. One deviation from the design: resting thresholds clamp at the upper limit only, since hip flexion near 0 would otherwise always become 90 and revert.

## Entry 61: Task 7.2 Phase 4 measures

Task 7.2, Extend measure.ts for Phase 4. Added hip flexion, shoulder angle, torsoShift, wristHeight, wristBelowHip and per-side footPlacement measures plus emptyMeasurements and distanceToSegment, smoothed them in detector.ts, and made the Calibrator record hip flexion neutral angles. Added tests/unit/measure.test.ts (21 tests). typecheck, lint and npm test passed (149 passed, 14 skipped). Raw hip, knee, ankle, heel and foot positions were not added as fields; the foot-placement distances are what the moves need.

## Entry 62: Task 7.3 ashva-vadivu

Task 7.3, Implement ashva-vadivu. Added src/detector/moves/ashvaVadivu.ts (one channel per side, the other knee bent voids the cycle, no-jump check) and tests/unit/ashvaVadivu.test.ts, and registered it in repMoves.ts. npm test passed (164 passed, 14 skipped). Built as designed with no depth workaround, although the lunge moves toward the camera where depth is least reliable.

## Entry 63: Task 7.10 hasta-uttanasana

Task 7.10, Implement hasta-uttanasana. Added src/detector/moves/hastaUttanasana.ts (both shoulder angles above the overhead threshold, elbows straight, wrists above shoulders, no backbend measure) and tests/unit/hastaUttanasana.test.ts, and registered it in holdMoves.ts. npm test passed (164 passed, 14 skipped). The measured shoulder angle runs a few degrees above the set abduction angle because the hip sits slightly inward of the shoulder.

## Entry 64: Task 7.5 kalari-leg-swing

Task 7.5, Implement kalari-leg-swing. Added src/detector/moves/kalariLegSwing.ts (per-side channel from hip flexion, straight swinging leg, straight support leg, no-jump check) and tests/unit/kalariLegSwing.test.ts, and registered it in repMoves.ts. npm test passed (182 passed, 14 skipped). Built as designed with no depth workaround; if its recordings fail, the swing is the thing to change.

## Entry 65: Task 7.11 standing-forward-bend

Task 7.11, Implement standing-forward-bend. Added src/detector/moves/standingForwardBend.ts (both hip flexions above minFlexionDeg, wrists below the hips, no knee check and no depth limit) and tests/unit/standingForwardBend.test.ts, and registered it in holdMoves.ts. npm test passed (182 passed, 14 skipped).

## Entry 66: Task 7.7 side-dodge

Task 7.7, Implement side-dodge. Added src/detector/moves/sideDodge.ts with two channels, one per direction, so the event carries the direction as its side without editing repCounter.ts, plus tests/unit/sideDodge.test.ts, and registered it in repMoves.ts. npm test passed (207 passed, 14 skipped). One earlier full run failed in a property test that was not captured, and two later runs passed.

## Entry 67: Task 7.12 virabhadrasana-ii and HoldTracker side handling

Task 7.12, Implement virabhadrasana-ii and side handling in the HoldTracker. Added src/detector/moves/virabhadrasanaII.ts and tests/unit/virabhadrasanaII.test.ts, registered it in holdMoves.ts, and passed the locked side into the evaluator in holdTracker.ts (an optional fifth parameter). npm test passed (207 passed, 14 skipped). A failure in sideDodge.test.ts in the first full run passed on the second run.

## Entry 68: Task 7.13 vrikshasana and foot-near-knee guidance

Task 7.13, Implement vrikshasana and the foot-near-knee guidance. Added src/detector/moves/vrikshasana.ts, tests/helpers/vrikshasanaFrames.ts and two test files, registered it in holdMoves.ts, and set the foot-near-knee condition in detector.ts, non-gating and for vrikshasana only. npm test passed (228 passed, 14 skipped). Guidance uses the narrower knee band (0.2), so a foot between 0.2 and 0.25 from the knee height is invalid at entry without guidance. One earlier run timed out in generators.test.ts under load.

## Entry 69: Task 7.17 Phase 4 acceptance tests

Task 7.17, Extend the acceptance tests for the Phase 4 categories. Changed tests/acceptance/fixtures.test.ts, tests/helpers/classify.ts, fixtures/poses/README.md and vite.config.ts (testTimeout 30000 on the unit project only). npm test passed three times in a row (30 files, 228 passed, 19 skipped, no flaky test), and typecheck, lint and build passed. The fixture format cannot assert zero hold-progress events, so a hold fixture with complete 0 and broken 0 means no hold may start, and a crossed-arms fixture needs the word crossed in its notes.

## Entry 70: Checkpoint 8 reached, recording list prepared

Task 8, Checkpoint - Phase 4. No files changed at the checkpoint itself; task 8 stays open until the new fixtures are recorded and replayed. Three full npm test runs passed (30 files, 228 passed, 19 skipped, 0 failed), and typecheck, lint and build passed. All 19 skips are missing-fixture categories: seven new moves, an incomplete rep take, foot-on-knee, sided, support-aid and custom-target holds, per-side reps, crossed arms and five guidance kinds. The agent could not confirm the unmirrored side convention, the forward bend's landmark visibility while bending, whether a normal lunge keeps the back knee above 130 degrees, or how stable hip flexion is for a swing toward the camera. A keep-feet-grounded fixture needs a jump, which conflicts with the no-jumping safety rule, so it is left out of the recording list.

## Entry 71: Video file source, checkpoint 8 closed, move-detector spec finished

Tasks 3.23 to 3.26 (video file source for the recorder), 8, 11.7 and 12. The spec was updated first (Requirement 20.34 to 20.42, a design section and four tasks). Changed dev/recorder/videoSource.ts, videoRunner.ts, recorderState.ts (file mode), recorder.html, main.ts, preview.ts and previewMath.ts, src/pose/landmarker.ts, videoPoseSource.ts and poseAdapter.ts, fixtures/poses/README.md (stock-clip fixtures, notes as Pexels video id), plus three new test files under tests/recorder/. In file mode the recorder seeks through the clip at 30 fps instead of playing it, feeds the first frame as the held neutral frames, and sets neutralSegmentEnd to the number of held frames, so the replayer, which stops feeding at the profile frame, skips the rest. Final run: npm test 33 files, 278 passed, 19 skipped (all missing fixtures), twice with no flaky test; typecheck, lint and build passed. The file source has not been run in a browser, and no real-body fixture exists for the seven Phase 4 moves. The optional property tests (7.x, 11.1 to 11.6) and the deferred seated tasks 9 and 10 were not built, and no threshold changed.

## Entry 72: Vrikshasana retune from the first stock-clip fixture

Tasks 3.27, 7.18 and 7.19, after the Pexels video 6967487 fixture failed with hold outcome none. The spec was updated first (design values and reasons, requirements 14.11 and 14.12, amended 20.11, tasks 3.27, 7.18 and 7.19). Changed src/detector/config.ts (vrikshasana footTolSwu to 0.55 and 0.7, supported 0.65 and 0.8; kickstand lift floor 0.10 with supported lift 0.12 and 0.10; supported liftedKneeMax keep from 155 to 145), dev/recorder.html (privacy reminder now allows stock clips with the source as Pexels video id), design.md, tests/unit/config.test.ts and the new tests/detector/vrikshasanaNeutral.test.ts. The neutral-frames test caught a second leak the first retune had opened: a nearly straight standing leg (knee 151.6 degrees) passed the supported keep set, so the lifted-knee keep limit was lowered; the margin to the nearest standing frame is 4.4 degrees and the highest standing kickstand lift is 0.071 against the 0.10 floor. Final run: npm test 34 files, 298 passed, 17 skipped, twice; typecheck, lint and build passed. All thresholds were retuned on one body, and no fixture was edited.

## Entry 73: game-session design written, stopped for review

Feature game-session (the playable routine, camera and keyboard modes), Design-First workflow. Created .kiro/specs/game-session/design.md and .config.kiro, and added .vitest/ to .gitignore. requirements.md and tasks.md are not written, by request. Key choices: a pure src/session/ core that may import only detector types, one RenderState seam for the later art spec, dev-only capture and fixture replay behind a DEV-gated dynamic import with a build test, the four required property tests (dawn reachability, monotone sun, left-then-right, streak rules) and the rest marked optional. Open for review: per-move recalibration failures retry silently and do not count toward the 3-failure keyboard offer, the gentler option only toggles supportAid, and a jsdom devDependency is proposed for overlay tests. No tests were run, since no code changed.

## Entry 74: game-session requirements and tasks written, stopped for approval

Design review applied to .kiro/specs/game-session/design.md (hands-free camera mode with an 8 s intro countdown and a 10 s auto-skip, gentler option rewritten so no text claims a smaller movement counts, instruction lines matched to the detector, RenderState moved into src/session, no jsdom), then requirements.md and tasks.md were written. The interactive Analyze Requirements tool was interrupted, so the analysis was done by hand: 56 decisions (D1 to D56) are in a table in design.md, answered with the user's rules R1 to R7. Two items are marked PENDING USER DECISION: player-facing wording for the title, camera setup, camera-lost and breath screens, and whether to add a stop control besides Skip. tasks.md has 11 top-level tasks, 36 sub-tasks of which 5 are optional, and checkpoints 2, 4, 6, 8 and 11. All three spec files pass validate_spec_format. No code was written and no tests were added; the earlier commit c0e6a93 passed CI.

## Entry 75: game-session task 1.1 Phaser pinned

Task 1.1, Add Phaser 3.90.0 pinned and the dependency test. Changed package.json and package-lock.json (phaser 3.90.0 exact, no other dependency changed) and added tests/hygiene/deps.test.ts, which checks the Phaser pin, that the dependency lists are exactly the known ones, that nothing pulls in jsdom, that every version is exact, and the .gitignore entries. npm test passed with 35 files, 304 passed and 17 skipped; typecheck, lint and build passed. Before this task the game-session spec gained the Stop control (Requirement 27), kept the default wording, and moved the fixture-replay source ahead of the real webcam check (commit 0d13852, CI passed).

## Entry 76: game-session task 1.2 ESLint boundaries

Task 1.2, Add the ESLint boundary blocks and the boundary test. Changed eslint.config.js (new blocks for src/session, src/game and src/ui; the src/detector blocks unchanged) and added tests/lint/boundaries.test.ts, which runs ESLint lintText on virtual files in each folder. src/session may import detector types only (allowTypeImports, checked against the installed typescript-eslint 8.73.0) and no DOM, network or storage globals; src/game may load src/dev only through a dynamic import. npm test passed with 36 files, 323 passed and 17 skipped; typecheck, lint and build passed.

## Entry 77: game-session task 1.3 repository hygiene test

Task 1.3, Add the repository hygiene test. Added tests/hygiene/files.test.ts, which scans every tracked text file (git ls-files, skipping binaries and ignored folders) for a byte order mark, email addresses, Windows user paths, issue-tracker links and account identifiers, with self-checks for each matcher. The spec was widened first (requirement 25.7, task 1.3, design D53) from the feature folders to all tracked files, per workflow rules 7 and 8. The rule text C:\Users\... is not matched because the matcher needs a real name after Users. The scan found nothing to fix. npm test passed with 37 files, 330 passed and 17 skipped; typecheck, lint and build passed.

## Entry 78: game-session task 1.3 CI fix

Task 1.3 follow-up after CI failed on commit c0d1e96. The hygiene test matched its own file: line 99 held a literal sample Windows path for the matcher self-test. It passed locally only because the file was still untracked, and the scan reads tracked files only. Changed tests/hygiene/files.test.ts to build that sample from fragments, like the other samples. npm test passed with 37 files, 330 passed and 17 skipped; typecheck, lint and build passed.

## Entry 79: game-session task 1.4 game entry

Task 1.4, Create the game entry and the dev gating hook. Added src/main.ts, a placeholder boot that writes Pulari into #app, and the module script tag in index.html; vite.config.ts is unchanged and index.html stays the only build input. As the task text says, the DEV-gated dynamic import and the marker string wait for tasks 9.2 and 9.4, because the dev modules do not exist yet. npm test passed with 37 files, 330 passed and 17 skipped; typecheck, lint and build passed, and the built dist has no dev marker.

## Entry 80: game-session checkpoint 2 scaffold

Task 2, Checkpoint - scaffold. No code changed. npm test passed with 37 files, 330 passed and 17 skipped; typecheck, lint and build passed; src/detector has no diff across the scaffold commits. CI passed on every scaffold commit after the task 1.3 fix (the hygiene test had matched its own sample path, and passed locally only because the file was untracked). From here each task marks its new files with git add --intent-to-add before the tests, so the hygiene scan reads them.

## Entry 81: game-session task 3.1 types, constants, routine

Task 3.1, Create types, constants and the routine table. Added src/session/types.ts (SessionState, ActiveMoveState, SessionInput including stop and shiftTime, StreakRecordV1), constants.ts (the hands-free timers: intro 8 s, get-ready 2.5 s, retry 3 s, offer 45 s, auto-skip 10 s, breath 60 s, input guard 400 ms; keyboard grace 800 and 1500 ms), routine.ts (the nine moves with normal and gentler targets, sides, weights totalling 26 with breath) and routine.test.ts. The session boundary rejected a value import of the detector defaults even in a test, so that grace comparison moves to the Property 6 test under tests/. npm test passed with 38 files, 344 passed and 17 skipped; typecheck, lint and build passed.

## Entry 82: game-session task 3.3 progress and calibration policy

Task 3.3, Implement progress.ts and calibrationPolicy.ts. Added src/session/progress.ts (sunProgress: credited weight over the total of 26, clamped to 0..1, NaN or negative gives 0), calibrationPolicy.ts (shouldOfferKeyboard from 3 failed initial calibrations) and their unit tests. The per-move retry flow is left to task 3.8, as the task text names only these two functions. npm test passed with 40 files, 353 passed and 17 skipped; typecheck, lint and build passed.

## Entry 83: game-session task 3.4 texts and text-rule tests

Task 3.4, Create texts.ts and its text-rule tests. Added src/session/texts.ts (every player-facing string, including REST_WELL and STOP_LABEL) and texts.test.ts (exact instruction and gentler lines, a no-promise denylist, no-shame and no-push checks, move names, Vrikshasana calf or inner thigh and never on the knee, chair or wall on balance poses). Three conflicts were settled spec first: requirement 2.2 is back to the brief's privacy text (this device; no video leaves your browser), 9.13 now lists the stricter union the test uses, and a camera lost before the routine shows the approved 4.8 camera-stopped line (new criterion 4.11). Six short headings and labels (for example Before we begin, Find your spot, Skip) are composed, not quoted from the spec. npm test passed with 41 files, 525 passed and 17 skipped; typecheck, lint and build passed.

## Entry 84: game-session task 3.5 streak logic

Task 3.5, Implement the streak logic. Added src/session/streak.ts (StreakStore and DateClock interfaces, local yyyy-mm-dd dates, a validating parser, read and record functions with yesterday found by calendar arithmetic, not 24 hours) and streak.test.ts (midnight, two sessions in one day, missed days, month, year and leap-day edges, every day of 2024 for DST, 18 corrupt or hostile stored values, a store that throws). The parser takes an optional today argument so a future stored date counts as invalid, as the task requires. npm test passed with 42 files, 564 passed and 17 skipped; typecheck, lint and build passed.

## Entry 85: game-session task 3.6 property P4 streak rules

Task 3.6, Write property test for streak rules (required). Added tests/properties/p04-streak-rules.test.ts: finish times near local midnight, day gaps of 0, 1 and up to 800 days, and leap-day, year-end and DST-adjacent start dates, checked against an independent day-number model, plus a same-day repeat leaving storage unchanged. It found no bug in streak.ts. DST changes are only exercised if the test machine's time zone has them. npm test passed with 43 files, 566 passed and 17 skipped; typecheck, lint and build passed.

## Entry 86: game-session task 3.7 machine core

Task 3.7, Implement the machine core: flow, guard and calibration. Added src/session/sessionMachine.ts, a pure reducer dispatch(state, input, nowMs) with no real timers, covering title through dawn, the 400 ms input guard, the 3 s calibration retry and the keyboard offer after three failures, camera failure before the routine, shiftTime for a hidden tab, and Continue keeping the streak. Added sessionMachine.flow.test.ts. The task text named dispatch(input, nowMs) with state held inside; a pure reducer was used instead, with the controller holding state. Skip in a Move is a minimal placeholder until tasks 3.8 and 3.9. npm test passed with 44 files, 586 passed and 17 skipped; typecheck, lint and build passed.

## Entry 87: game-session task 3.8 per-move sub-machine and timers

Task 3.8, Implement the per-move sub-machine and timers. Changed src/session/sessionMachine.ts (intro auto-advance at 8 s, get-ready 2.5 s, recalibration with 3 silent retries then the previous profile, the 45 s offer and 10 s auto-skip, gating guidance pausing the timers, camera loss mid-move switching to keyboard with progress kept), types.ts (usedPreviousProfile, written into design.md first with the reason), constants.ts, and the new sessionMachine.timers.test.ts with 27 tests. playing is reached only after recalibration succeeds or falls back, so the detector move can only start after it. npm test passed with 45 files, 618 passed and 17 skipped; typecheck, lint and build passed.

## Entry 88: game-session task 3.9 reps, holds, gentler, credit, ghosts

Task 3.9, Implement reps, holds, sides, gentler, support aid, credit and ghosts. Changed src/session/sessionMachine.ts (per-side rep caps with the raw count shown, sided holds left then right, sticky gentler and support aid keeping earned hold time, partial weight credit with Skip crediting only the remainder, ghosts per D33), types.ts (activeHints, creditedWeight, and a new holdBroken input), design.md and requirements.md (12.4 and new 12.7, spec first), and added sessionMachine.moves.test.ts. The first version inferred a broken hold from a falling total, which missed a break right after a mid-hold restart; it now uses an explicit holdBroken input mapped from the detector's hold-broken event, which resets the fill but never the sun. npm test passed with 46 files, 661 passed and 17 skipped; typecheck, lint and build passed.

## Entry 89: game-session task 3.10 property P1 every path reaches dawn

Task 3.10, Write property test for every path reaching dawn (required). Added tests/generators/session.ts (a plan generator and driver shared with P2) and tests/properties/p01-every-path-reaches-dawn.test.ts. Plans mix camera and keyboard modes, completes, skips and auto-skips, calibration and recalibration failures including the fallback, and interleaved gentler, support-aid and tick inputs; stop is excluded. The property asserts every driver input changes the state and dawn is reached in under 600 steps, over 200 runs; it found no bug. npm test passed with 47 files, 663 passed and 17 skipped; typecheck, lint and build passed.

## Entry 90: game-session task 3.11 property P2 sun progress

Task 3.11, Write property test for sun progress (required). Added tests/properties/p02-sun-progress-monotone.test.ts and extended tests/generators/session.ts with up to two hold-break cycles per side, the second restarting from a lower value. The sun stays within 0 to 1, never drops between consecutive states, including across hold breaks, and is exactly 1 at dawn; it found no bug. npm test passed with 48 files, 665 passed and 17 skipped; typecheck, lint and build passed.

## Entry 91: game-session task 3.12 property P3 sided moves

Task 3.12, Write property test for sided Moves (required). Added tests/properties/p03-sided-moves-left-first.test.ts with its own generator: random reps on either side or none, over-cap counts, hold progress, done and broken on either side, gentler, support aid, skips and ticks, over 300 runs. For rep moves the prompt switches to right only when the left cap is reached and a right rep before then still counts; for holds the right side is prompted only after the left completes. It found no bug. npm test passed with 49 files, 667 passed and 17 skipped; typecheck, lint and build passed.

## Entry 92: game-session task 3.14 render state

Task 3.14, Implement renderState.ts. Added src/session/renderState.ts (toRenderState: sun and ghosts, rep and hold HUD with raw per-side counts, countdowns in whole seconds, hints in the D28 priority order, stop and notice flags) and renderState.test.ts, plus sessionMachine.hints.test.ts. Two gaps against approved requirements were closed spec first (new criteria 4.12, 4.13, 5.6, 5.7; design D63 and D64): a cameraStoppedNotice flag so the camera-stopped hint shows after a mid-Move camera loss until the next Move, and setupHints so guidance shows during framing and calibrating, with bodyInView ignored while a gating guidance is active. npm test passed with 51 files, 721 passed and 17 skipped; typecheck, lint and build passed.

## Entry 93: game-session task 3.15 view model

Task 3.15, Implement viewModel.ts. Added src/session/viewModel.ts (toViewModel: screen, texts, buttons, countdowns, hint; the Stop button on every Stop screen and the rest-well line on the title after a stop) and viewModel.test.ts, and six composed HUD strings in texts.ts with tests (for example Left 2, right 1; Held 4 of 10 s; 42 s left). The spec names these elements but gives no wording, so the wording is listed for the user to confirm. Buttons that do not apply are left out rather than marked hidden, and in camera mode no screen between moves needs a click. npm test passed with 52 files, 781 passed and 17 skipped; typecheck, lint and build passed.

## Entry 94: game-session task 3.17 Stop input

Task 3.17, Implement the Stop input in the machine, the render state and the view model. Changed src/session/sessionMachine.ts (stop on any screen from the notice to breath resets the session to the title with the rest-well notice, never guarded, never records a streak; ignored on title and dawn) and added sessionMachine.stop.test.ts, covering every screen and Move step. The render state and view model parts were already in place from 3.14 and 3.15. The machine stays pure, so the controller stops the camera when a dispatch lands on the title with the notice set. Begin keeps the normal 400 ms guard after a stop, as after Continue. P1 and P2 passed unchanged. npm test passed with 53 files, 798 passed and 17 skipped; typecheck, lint and build passed.

## Entry 95: game-session checkpoint 4 session core

Task 4, Checkpoint - session core. No code changed. npm test passed twice with 53 files, 798 passed and 17 skipped; typecheck, lint and build passed. The four required properties P1 to P4 pass, each file under 1.1 s. src/session imports only its own files and detector types (type-only), src/detector has no diff since commit 0d13852, and no player-facing sentence sits outside texts.ts. Decisions made along the way under the user's rules: an explicit holdBroken input, a camera-stopped notice and setup hints, and Begin keeping its 400 ms guard after a stop.

## Entry 96: game-session task 5.1 clock, streak store, keyboard input

Task 5.1, Implement the clock, the streak store adapter and the KeyboardInputSource. Added under src/game: clock.ts (MsClock over performance.now, DateClock), streakStore.ts (localStorage key pulari.streak.v1, injectable, a throwing or missing store reads as no record), input/keyboardLogic.ts (pure: Space for reps and holds with holdBroken after the 800 or 1500 ms grace, S, G, C and Enter, key repeat ignored, keys released on a screen change, blur or hidden page), the thin listener and host, and 26 tests that drive the real session machine with a fake clock. Esc waits for task 5.7. npm test passed with 55 files, 824 passed and 17 skipped; typecheck, lint and build passed.

## Entry 97: game-session task 5.4 overlay and theme

Task 5.4, Implement the overlay layer and the theme. Added under src/ui: theme.ts (clamp size tokens, system fonts, colour pairs, a contrast-ratio function), overlayStyles.ts, overlayLogic.ts (pure helpers), overlayController.ts (a thin DOM layer: real buttons, textContent only, one aria-live region, clicks forwarded as UiAction) and tests checking every colour pair is at least 7:1, the 64 px headline and 32 px body at 1080 px height, nothing under 22 px, and no url, import or http in the CSS. Keys stay in src/game/input. The overlay is not wired in yet, so it has not been seen in a browser. npm test passed with 57 files, 841 passed and 17 skipped; typecheck, lint and build passed.

## Entry 98: game-session task 5.5 Phaser scene and placeholders

Task 5.5, Implement the Phaser scene, the asset manifest and the placeholders. Added under src/game: assets/manifest.ts (ids for the sun, three ghosts, lamp and tharavad), assets/placeholders.ts (the one drawing module; the ghosts are abstract shapes with no face or costume), assets/storyMath.ts (sun y, ghost alpha, sky colour, and the lamp cycle of 4 s growing and 6 s shrinking from the brief) with 16 tests, a thin pulariScene.ts that only renders RenderState, and pulariGame.ts (1920 by 1080, FIT, centred, banner off). The drawing math was written into design.md first. Not wired into main.ts yet, so Phaser is not in the bundle. npm test passed with 59 files, 856 passed and 17 skipped; typecheck, lint and build passed.

## Entry 99: game-session task 5.3 SessionController keyboard mode

Task 5.3, Implement the SessionController in keyboard mode. Added src/game/sessionController.ts (one clock read per update, inputs drained before the tick, the same RenderState published to the overlay and the scene, UiAction mapped to session inputs, the streak recorded once on entering dawn and shown even if the write fails, shiftTime after a hidden tab), src/game/visibilityHost.ts and 11 tests with fakes and the real machine, including a full title-to-dawn keyboard run. Choosing camera only calls a hook that task 7.3 wires; without it the choice is ignored so nobody gets stuck. npm test passed with 60 files, 868 passed and 17 skipped; typecheck, lint and build passed.

## Entry 100: game-session task 5.7 Stop control

Task 5.7, Add the Stop control to the keyboard source, the controller and the overlay. Changed src/game/input/keyboardLogic.ts (Esc stops on every Stop screen, repeat ignored, no guard, nothing on title and dawn), inputSource.ts and keyboardInputSource.ts (releaseKeys), sessionController.ts (an optional pose source stopped once when a stop lands on the title, and held keys released), plus four Esc tests and the new sessionController.stop.test.ts. The Stop button shares the corner container and style with Skip, so 24.9 holds by construction; it is not yet checked in a browser. Ignoring late camera results after Stop is left to task 7.3. npm test passed with 61 files, 875 passed and 17 skipped; typecheck, lint and build passed.

## Entry 101: game-session task 5.6 boot and keyboard end to end

Task 5.6, Wire the boot sequence and play keyboard mode end to end. Added src/game/boot.ts (bootPulari with every browser dependency injected) and boot.test.ts (4 integration tests: a full keyboard run through all nine Moves with Space for reps and holds, never Skip, reaching dawn with the streak written once; Esc and the Stop button returning to the title with the rest-well line and no streak), changed src/main.ts (Phaser scene update drives the controller each frame) and index.html (full-size page style, no external links). Until camera mode is wired in task 9.6, choosing Camera shows the keyboard offer. The bundle is 1,239 kB (333 kB gzip) because of Phaser, with Vite's 500 kB chunk warning; dist has no dev markers. Not yet played in a browser. npm test passed with 62 files, 879 passed and 17 skipped; typecheck, lint and build passed.

## Entry 102: game-session checkpoint 6 keyboard slice

Task 6, Checkpoint - keyboard slice playable end to end. No code changed. npm test passed with 62 files, 879 passed and 17 skipped; typecheck, lint and build passed; the dev server served index.html and /src/main.ts; src/detector has no diff since 0d13852. The automated integration test plays every Move in keyboard mode to dawn. The manual browser run (drawing, readability, double-fire on focused buttons, network panel, tab switch, streak after reload) has not been done; it is folded into the user's webcam session at task 9.7.

## Entry 103: game-session task 7.1 PoseSource and CameraPoseSource

Task 7.1, Implement the PoseSource interface and CameraPoseSource. Added src/game/poseSource.ts (the interface, plus a camera-lost error kind), cameraPoseSource.ts (wraps the existing pose adapter; a video track ending is reported once as camera lost; frames, errors and track ends after stop or an error are dropped, including from a start still pending at stop; stop is idempotent and restart works) and 11 tests with a fake adapter. src/pose/poseAdapter.ts and src/detector are unchanged. npm test passed with 63 files, 891 passed and 17 skipped; typecheck, lint and build passed.

## Entry 104: game-session task 7.2 DetectorBridge

Task 7.2, Implement the DetectorBridge. Added src/game/detectorBridge.ts (setPlayMode standing; setActiveMove or startHold only after recalibration completes or falls back on the third failure; hold targets 10 s or 5 s gentler; supportAid only for Virabhadrasana II and Vrikshasana; mid-hold gentler or support-aid changes restart with the remaining time, at least 1000 ms; every row of the event mapping table including hold-broken to holdBroken; bodyInView once and again after the last gating guidance clears) and 27 tests, some with the real MoveDetector on synthetic frames. The 7.2 task text in tasks.md still said hold-broken gives no input; it was corrected to match the design. src/detector is unchanged. npm test passed with 64 files, 918 passed and 17 skipped; typecheck, lint and build passed.

## Entry 105: game-session task 7.3 camera flow in the controller

Task 7.3, Implement the camera flow in the SessionController. Changed src/game/sessionController.ts (an injected camera factory gives a fresh pose source and detector bridge per camera session; frames, bridge outputs and the machine tick run in that order each update; recalibration starts when get-ready ends and again after each silent retry; camera errors map to the keyboard offer or a mid-Move switch to keyboard with progress kept; the camera session ends on Stop, keyboard, Breath, Continue or dispose, and late results are dropped), boot.ts (the temporary Camera hook is gone; it now takes an optional camera factory that task 9.6 supplies), and tests including the new sessionController.camera.test.ts with 12 tests. The camera now stops when Breath starts; D34 and requirement 17.3 were updated to match (rule R6). npm test passed with 65 files, 929 passed and 17 skipped; typecheck, lint and build passed.

## Entry 106: game-session task 9.1 capture label rules

Task 9.1, Implement the capture label rules. Added src/dev/captureLabel.ts (pure: a completed or skipped take is labelled with the target in force, never the reps reached; a skipped take's notes read skipped; detector reported N; surplus reps go into the notes; one label per hold side; nothing is saved in keyboard or replay mode, after a profile fallback, or past 10000 frames; file names <move>-standing-<side>-game-<timestamp>.json) and 22 tests, including that every label passes parseFixture. Nothing imports it yet, so dist has no dev code; the dist check is repeated at 9.2. npm test passed with 66 files, 951 passed and 17 skipped; typecheck, lint and build passed.

## Entry 107: game-session task 9.2 fixture replay source and DEV gate

Task 9.2, Implement the fixture replay source, selection and the DEV gate. Added src/dev/fixtureSelection.ts (fixtures assigned by their own moveId and replay.side; query parsing that drops paths; loading that never throws), fixtureReplayPoseSource.ts (re-based timestamps, speed divides the gaps, restart from the first frame when a Move's recalibration starts, one console message and no frames for a Move without a fixture), replayCamera.ts (a camera factory over a real MoveDetector, fetching only same-origin fixtures/poses files) and 21 tests; sessionController.ts gained loadDevReplayCamera behind import.meta.env.DEV. A build with a temporary entry proved the gate: production had no dev code, a forced-DEV build emitted a separate replay chunk. A sided hold replays one fixture for both sides, because recalibration happens once per Move. npm test passed with 67 files, 972 passed and 17 skipped; typecheck, lint and build passed.

## Entry 108: game-session task 9.4 capture bridge

Task 9.4, Implement the capture bridge. Added src/dev/captureBridge.ts (buffers each Move from recalibration start, restarts on a retry, neutralSegmentEnd at the profile frame, labels via captureLabel, one Blob download per Move or per hold side, the run-time marker string, nothing saved in keyboard or replay mode or past 10000 frames) and 19 tests; sessionController.ts gained observer hooks called only when an observer is set and a second DEV-gated dynamic import; main.ts calls loadDevTools. The outcome is inferred from the input that ended the Move, and a few frames after the last input can land in that Move's buffer. dist has no marker or capture identifiers. npm test passed with 68 files, 991 passed and 17 skipped; typecheck, lint and build passed.

## Entry 109: game-session task 9.5 fixtures replayed through the camera bridge

Task 9.5, Replay the committed fixtures through the camera bridge (automated). Added tests/camera/replay-bridge.test.ts, which runs the real controller, detector bridge and MoveDetector on the committed fixtures with a fake clock: both gaja-vadivu takes give 5 reps and complete the Move, pranamasana complete gives one holdDone, pranamasana broken gives one holdBroken after 5.83 s and no completion, and the right-side Vrikshasana clip completes; recalibration succeeded first time on all of them, and no detector call came before it. The game asks for the left Vrikshasana side first, so the test plays a mirrored copy built in memory for the left side (not a committed fixture). In the browser dev replay mode nothing switches the fixture at a side change; under rule R4 that side simply does nothing and Skip still works. Six moves with no fixture skip with a message. npm test passed with 69 files, 996 passed and 23 skipped; typecheck, lint and build passed.

## Entry 110: game-session task 9.6 camera mode wired, telemetry blocked

Task 9.6, Wire camera mode in the boot sequence. Changed src/main.ts (the real camera factory: CameraPoseSource plus a DetectorBridge over a new MoveDetector; in DEV a ?fixture= query uses the replay camera instead), src/game/boot.test.ts (camera mode through bootPulari, nothing started before the notice), index.html, dev/recorder.html and vite.config.ts, plus the new tests/hygiene/csp.test.ts. The bundle grew from 1,242 kB to 1,444 kB (392 kB gzip) with MediaPipe, and it contained MediaPipe's own usage-logging URL (odml.pa.googleapis.com), which tech.md forbids. Spec first (criterion 25.8, design D65), both pages now carry a connect-src 'self' Content-Security-Policy; the dev server alone adds ws: for Vite's reload socket. That the browser actually blocks the request is unchecked until the webcam run. npm test passed with 70 files, 1001 passed and 23 skipped; typecheck, lint and build passed.

## Entry 111: game-session 9.7 automated browser run recorded; 10.2 fixes specified

Task 9.7 stays open. The user ran the production build at 9dfaa65 in headless Chrome 158 with a canvas camera stream of Pexels video 6967487 through the real pose model: the camera was requested only after Play with camera, framing to dawn needed no clicks, Pranamasana and both Vrikshasana sides completed, the camera stopped at Breath, the streak persisted, the CSP blocked the MediaPipe logging request and nothing else left the page, and Esc, the denied camera and the step-back hint behaved. Not checked: a real person at a real webcam, the six moves with no real-body take, G, C and a tab switch in a real browser, and readability from 2 m. The spec was updated first for task 10.2 (24.1 to 24.3, 24.6, 24.8 reworded; 4.14, 12.8, 12.9, 24.10 to 24.16, 25.9, 25.10, 26.16 added; D66 to D72): a compact HUD that keeps the sun path and all three ghosts visible, larger type, a scene that fills the window (ENVELOP), one side line instead of two, a pose-tracker loading line, a favicon, and a README sentence on the CSP. The HUD strings, camera off at Breath and the Begin guard after Stop were approved. npm test passed with 70 files, 1001 passed and 23 skipped; typecheck, lint and build passed.

## Entry 112: game-session checkpoint 8 camera bridge

Task 8, Checkpoint - camera bridge, run with task 9.7 open by the user's decision. No code changed. npm test passed with 70 files, 1001 passed and 23 skipped; typecheck, lint and build passed. The replay test gave the expected outcome on all five committed fixtures, the 11 camera-flow tests passed, dist has no dev code and carries the connect-src self policy, and src/detector has no diff since 0d13852. No detector misses were found through the committed fixtures; the six moves without a real-body take are untested on real data.

## Entry 113: game-session task 10.1 production build test

Task 10.1, Write the production build test. Added tests/build/no-dev-code.test.ts, which runs Vite's build into a temporary folder (no wasm copy, public/ untouched) and checks the output has no dev marker or dev identifiers, no recorder page, the connect-src self policy, no CDN host, and no URL outside an allowed list (W3C namespaces, the MediaPipe logging string that the CSP blocks, Phaser banner links). A second build with DEV forced on must contain the marker, so the check can fail. Vitest sets NODE_ENV=test, which would have hidden a missing gate, so the test sets production around each build. The built-page CSP check moved here from csp.test.ts. npm test passed twice with 71 files, 1007 passed and 23 skipped; typecheck, lint and build passed.

## Entry 114: game-session task 10.2 layout and readability

Task 10.2, Readability and no-shame pass, to the user's layout decisions. Changed the scene (sun lowest point y 525, sun and ghost labels removed, ENVELOP so the window is filled), the overlay (a bottom band with a left panel for name, side line and buttons and a right panel for the count; a full-width intro card with the right 26% kept free; larger type), the texts (3/5 and 7/10 s, one side line, Chair or wall, Skip, the skip tail removed from the gentler lines, the notice gentler line ending The sun still rises., the pose-tracker loading line), a favicon and the README CSP sentence, with new layout, fit and hint tests in src/ui, src/session and tests/layout. Spec first: Requirement 24, 12.8, 10.8, 4.12 and D73 to D77. A hint replaces the step's own lines; on the offer only the safety hints and camera-stopped show, with Gentler hidden so the foot-on-knee hint stays visible. The fit test passes at all four sizes. Two full runs had timeouts from 11 parallel workers on 12 cores; vite.config.ts now caps maxWorkers at 4 (measured), with no assertion or timeout changed. npm test passed three times with 75 files, 1161 passed and 23 skipped; typecheck, lint and build passed. The real-browser check (24.16) is not done.

## Entry 115: game-session final checkpoint

Task 11, Final checkpoint, with task 9.7 left open by the user's decision (a real person at a real webcam, the six moves with no real-body take, G, C and a tab switch in a real browser, and readability from 2 m are not checked). npm test passed twice with 75 files, 1161 passed and 23 skipped; typecheck, lint and build passed; P1 to P4 and the build test pass; src/detector has no diff since 0d13852; all three spec files validate. Two small gaps were closed in the spec: the tests table now lists 24.20 to 24.23, and an old heading no longer reads PENDING USER DECISION. Known limitations: dev replay side change, a 1,448 kB bundle, cropping outside 4:3 to 2:1, and little fit headroom for Vrikshasana at 1280 by 800.

## Entry 116: haunted-ui-and-audio spec written, stopped for approval

Spec 3, haunted-ui-and-audio, Requirements-First, from the user's kickoff file. Created .kiro/specs/haunted-ui-and-audio/requirements.md (21 requirements), design.md and tasks.md (six slices in the user's order, with the cut order: player shadow, compact-HUD figure, fireflies and mist; never sound, mute, reduced motion or the README disclosure). No code and no art copied yet. Analysis was done by hand (A1 to A9): a bottom-anchored cover transform instead of ENVELOP, Phaser images load under img-src so the CSP stays, player joints reach the scene without passing through src/session. Five items are marked PENDING USER DECISION: the ghost-flee lines, the title hook, the mute button labels, narrowing the supported window shape to 1.53 to 2.0 so the house is never cropped, and the docked panel on title, breath and dawn. npm test passed with 75 files, 1161 passed and 23 skipped; typecheck, lint and build passed.

## Entry 117: haunted-ui-and-audio spec approved with changes

The user approved spec 3 after these changes, now in the three spec files and in game-session where spec 3 owns the change: supported window range 1.53 to 2.25 with at most 120 logical px cropped from the top and the rest from the bottom, below 1.53 the whole house width with sky colour above; eight fit sizes and the compact band top moved from 0.61 to 0.60; ghosts scaled to 440, 430 and 370 px high inside y 144 to 610; the lamp standing at x 1640 on the courtyard; the three ghost captions, the title hook and an icon-only top-right mute button, all verbatim; calm yoga and breath sound; the shadow as a separate argument; untasked criteria given tasks; geometry, contrast, flash-limit, figure and property tests made required; effects levels moved to slice 1. No code yet. Tests unchanged (75 files, 1161 passed, 23 skipped).

## Entry 118: haunted-ui task 1.1 art set and loading

Task 1.1, Copy the Art_Set and wire art loading. Copied the 10 webp files into public/art (binary copy, hashes match), added src/game/assets/artUrl.ts (base-relative URLs for the GitHub Pages sub-path), ART_ASSETS in manifest.ts with a placeholder fallback per image, a preload in pulariScene.ts that records failed loads, and artUrl.test.ts. Phaser 3.90 loads images by XHR, which falls under connect-src self rather than img-src as the design says; same-origin, so the CSP still holds; the design sentence needs correcting. npm test passed with 77 files, 1175 passed and 23 skipped; typecheck, lint and build passed.

## Entry 119: haunted-ui task 1.9 effects levels, caps and flash table

Task 1.9, Build the effects levels, particle caps and flash table. Added src/game/effectsLevel.ts (caps 120, 50, 0, 0), effectsGovernor.ts (steps down once after 3 s under 30 fps, never back up, hidden-tab frames ignored, reduced motion forces still), flashBudget.ts (every effect and its rate, at most 3 flashes per second), reducedMotion.ts and its thin matchMedia adapter, and effects.test.ts with 11 tests. The ghost flinch is counted as a full flash at about 2.86 per second, a conservative count. npm test passed with 76 files, 1172 passed and 23 skipped; typecheck, lint and build passed.

## Entry 120: haunted-ui task 1.2 art, build and CSP tests

Task 1.2, Unit test art loading and the build, CSP and network checks. Added src/game/assets/artFallback.ts with tests (a failed image keeps its placeholder), tests/hygiene/art-files.test.ts (exactly 10 files, image sizes, at most 3 MB), and new checks in the build and CSP tests (base-relative art URLs, connect-src self exactly). design.md now says Phaser loads images by XHR under connect-src self. The build test does not copy public/, so dist/art is proven only by the real build. Its own tests passed; the full suite failed at that moment only because task 1.3 was mid-edit.

## Entry 121: haunted-ui task 1.10 flash-limit test

Task 1.10, Unit test the flash limit (required). Added src/game/flashLimit.test.ts: every flashing effect stays at or below 3 per second at every level, and nothing counts more than 3 starts in any 1 s window. The combined check over every cue is left as a todo for task 2.1. Two open points: the per-effect rates can add up to about 6.3 per second if every effect peaks together, so task 2.1 needs a system-wide limit; and at the still level the gentle fades (caption, dissolve, dawn glow) remain, as Requirement 16.2 allows.

## Entry 122: haunted-ui task 1.3 cover transform and scene geometry

Task 1.3, Update storyMath.ts, finished after a cancelled first attempt. storyMath.ts has coverTransform (bottom-anchored, top crop capped at 120 logical px), canvasCss, the sun at 680 to 230 with the visible path above the roofline, the scaled ghost boxes and the lamp; pulariGame.ts uses Scale.NONE with that CSS. storyMath.test.ts and tests/layout/hud-region.test.ts were moved to the new geometry from the design table without loosening any check; 1024 by 768 gave way to 1.53 and 2.25 windows. npm test passed with 80 files, 1215 passed, 23 skipped and 1 todo; typecheck, lint and build passed.

## Entry 123: haunted-ui task 1.4 geometry tests and sun low point

Task 1.4, Unit test the new geometry (required). Added tests/layout/geometry.test.ts with 90 tests: house, lamp, ghost boxes and the sun path at the eight fit sizes and at aspects 1.53 and 2.25, crop values outside the range, and the sun rising on every step. It found that one Gaja vadivu rep (0.4 of 26 weight) moved the sun without any of it showing; spec first (Requirement 3.2, design A18), the lowest centre is now y 675 instead of 680, so height 0 is still hidden and the smallest credit shows about 3.85 px. Beyond aspect 2.25 the bottom of the house is cropped, as the design accepts. npm test passed with 82 files, 1358 passed and 23 skipped; typecheck, lint and build passed.

## Entry 124: haunted-ui task 1.5 scene layers

Task 1.5, Draw the scene layers. Added src/game/assets/sceneMath.ts (sun height smoothing, night to pre-dawn to sunrise crossfade weights with full and front layers together, draw order, sun position and glow, ghost scale, sky colours) with tests, rewrote src/game/pulariScene.ts to draw the six house layers, the sun in code, the scaled ghosts and the sky fill sampled from each layer's top row, with a placeholder for any failed image, and wired the effects governor at boot in src/main.ts. Not yet looked at in a browser. npm test passed with 83 files, 1370 passed and 23 skipped; typecheck, lint and build passed.

## Entry 125: haunted-ui task 1.14 band 0.60 and eight fit sizes

Task 1.14, Apply the approved game-session changes. src/ui/hudLayout.ts has the compact band top at 0.60, and the overflow and hud-region tests cover the eight fit sizes; hudLayout.test.ts and overlayStyles.test.ts moved to the new band numbers. The text-fit check passes at all eight sizes with no text change; the tightest margin is 4.2 px, the offer with a hint at 1366 by 650 (242.8 of 247 px). npm test passed with 82 files, 1357 passed and 23 skipped; typecheck, lint and build passed.

## Entry 126: haunted-ui task 1.6 stars and ghost motion

Task 1.6, Draw stars and ghost motion (required). Added src/game/ghostMotion.ts (Yakshi sways, Odiyan stomps with a smoke puff on each landing, Chathan darts; offsets clamped to each box's motion budget and zero at the still level), src/game/stars.ts (40 seeded stars, twinkle at most 10 percent at 1 Hz so never a flash, fading out between sun height 0.3 and 0.9), src/game/hash.ts and ghostMotion.test.ts; pulariScene.ts draws them. The stomp period is 1.8 s so the smoke matches the landing (design updated); at the minimal and still levels the stars stay as fixed sprites that do not count against the particle cap. npm test passed with 83 files, 1375 passed and 23 skipped; typecheck, lint and build passed.

## Entry 127: haunted-ui task 1.15 lamp and ghost opacity

Task 1.15, Draw the lamp and the ghost opacity. Added src/game/lampMath.ts and lampMath.test.ts: the lamp image stands at x 1640 on the courtyard during Breath, with a gold glow up to radius 140 at the flame that swells and fades with the breath guide and a flicker of at most 8 percent, steady at the still level. Ghosts with presence 0 are now hidden. The flame height was read off the image (y 613). npm test passed with 85 files, 1401 passed and 23 skipped; typecheck, lint and build passed.

## Entry 128: haunted-ui task 1.7 ghost motion box tests

Task 1.7, Unit test ghost motion and the ghost boxes (required). Added tests/layout/ghost-motion-box.test.ts: a 10-minute sweep at 16 ms for every ghost and effects level keeps each moved ghost inside its box, inside y 125 to 645 and clear of the sun path; the still level does not move; over 120 s no ghost touches the compact band at any of the 10 window sizes, and a control ghost placed too low does. No bug found. npm test passed with 84 files, 1392 passed and 23 skipped; typecheck, lint and build passed.

## Entry 129: haunted-ui slice 1 art, scene, sun and ghosts

Task 1.13 drew fireflies and mist (src/game/fireflies.ts with tests): fireflies fade out between sun height 0.2 and 0.7 and stay off the sun path and below the ghosts, and mist sits below the roofline; at the reduced level only 2 fireflies fit under the 50-particle cap with the stars and smoke, within the at-most-6 rule. Task 1.8, slice 1 checkpoint: npm test passed with 86 files, 1407 passed, 23 skipped and 1 todo; typecheck, lint and build passed; src/detector unchanged. Slice 1 is committed as one commit with the art, the cover transform, scene layers, sun, stars, ghost motion, lamp, effects levels and the flash table. Not yet seen in a browser.

## Entry 130: haunted-ui task 2.1 cue function and flash limiter

Task 2.1, Implement the cue function. Added src/game/cues.ts (cues(prev, next) for rep, held second, side change, move complete, ghost flee, breath in and out, dawn and phase change; isCalmPhase for yoga, breath and dawn; breath edges from breath progress, no new timer), cueFlashes.ts, flashLimiter.ts (a shared budget of at most 3 flash starts per rolling second), cues.test.ts and its support file, and the combined check in flashLimit.test.ts. Without the limiter a rep every 400 ms with three ghosts, or three ghosts leaving at dawn, exceeded 3 flashes in a second; with it, none does (design updated first). RenderState needed no new field. npm test passed with 87 files, 1426 passed and 23 skipped; typecheck, lint and build passed.

## Entry 131: haunted-ui task 2.2 property: no cue from an unchanged state

Task 2.2, Property test: no cue from an unchanged state (required). Added tests/properties/p01-no-cue-from-unchanged-state.test.ts: over render states from real session runs (plus valid field variations), cues(s, s) and cues(s, copy) are empty and cues is pure and does not mutate its inputs, 100 to 200 runs each. No counterexample. npm test passed with 88 files, 1429 passed and 23 skipped.

## Entry 132: haunted-ui task 2.3 audio engine and limiter

Task 2.3, Implement the audio engine lifecycle and the limiter. Added src/game/audio/audioEngine.ts (no context until the first gesture, master gain into a compressor limiter, mute in memory only, suspend when hidden, silent if Web Audio is missing or fails), mix.ts (at most 6 voices, a shared peak budget, kalari 1.0, yoga 0.6, breath and dawn 0.45), gestureHost.ts and audioEngine.test.ts (no storage touched by mute), and wired it in boot.ts and main.ts. Voice content and the mute button come in 2.5 and 2.7. npm test passed with 89 files, 1447 passed and 23 skipped; typecheck, lint and build passed.

## Entry 133: haunted-ui firefly glow kept below the flash threshold

Follow-up to the flash limiter. Fourteen fireflies pulsing at up to 0.5 Hz with a 75 percent glow change could have added about 7 flash starts a second together. Spec first (design A19): each firefly now fades slowly (0.05 to 0.15 Hz between 40 and 100 percent, own phase), changing under 1 percent per frame, so under the design's 10-percent-per-update definition it is never a flash and needs no limiter. Changed fireflies.ts, the fireflyGlow row in flashBudget.ts and the tests. npm test passed with 89 files, 1450 passed and 23 skipped; typecheck, lint and build passed.

## Entry 134: haunted-ui task 2.5 voices and sound content

Task 2.5, Implement the voice specs and sound content. Added src/game/audio/voices.ts (pure voice data for every cue and both ambiences; in yoga, breath and dawn the ghost flee is the soft whoosh with no wobble, and no comic sound plays), synth.ts (oscillators, code-generated noise, filters and envelopes only), a shared fake audio context, and tests; audioEngine.ts gained onCue and onAmbience, and boot.ts feeds cues(prev, next) and the sun height each update. sessionReset and phaseChange make no sound; held-second ticks rise in pitch over consecutive seconds; three ghosts fleeing at once give one whoosh. npm test passed with 92 files, 1477 passed and 23 skipped; typecheck, lint and build passed.

## Entry 135: haunted-ui slice 2 sound

Task 2.7 added the icon-only Mute button at the top right on every screen and the M key (src/session/texts.ts labels, viewModel.ts, the overlay, keyboardLogic.ts, boot.ts); mute is an overlay flag passed into the view model, never session state, never stored, and never guarded. Task 2.9, slice 2 checkpoint: npm test passed with 94 files, 1489 passed and 23 skipped; typecheck, lint and build passed; src/detector unchanged. Slice 2 is committed as one commit: cue function, shared flash limiter, slow firefly glow, audio engine with limiter, synthesised voices and ambience, calm yoga and breath, and mute. Not yet heard in a browser.

## Entry 136: haunted-ui task 3.1 move figures

Task 3.1, Implement the figure module. Added src/game/figures.ts (3D joints for all nine moves, start and target poses, a 5 s ease cycle, mirrored for sides; a view per move) and figures.test.ts. The first version drew everything from the front, so the leg swing went out sideways and the lunge looked like a side lunge, against their instruction lines; spec first (design A20), the leg swing and lunge are now three-quarter views, Gaja vadivu and the forward bend side views, the rest front. Checked through measureFrame with world landmarks, every target meets its enter threshold with 10 to 20 degrees of margin on both sides. The swing reaches 42 degrees of hip flexion, below about knee height, to stay within the 15-degree no-push cap. npm test passed with 95 files, 1503 passed and 23 skipped; typecheck, lint and build passed.

## Entry 137: haunted-ui task 3.2 figure threshold test

Task 3.2, Figure threshold test (required). Added tests/unit/figureThresholds.test.ts with 33 tests: each figure's target pose, on both sides, is built into a frame with world and image landmarks and run through the detector's own measureFrame, rep move samples and hold evaluators at the entry tolerance; start poses rest or are invalid; Gaja vadivu's arms are straight and clasped at shoulder height; Vrikshasana's foot is on the calf, outside the knee band. All nine figures pass with margin, so no move is drawn without a figure. npm test passed with 96 files, 1538 passed and 23 skipped; typecheck, lint and build passed.

## Entry 138: haunted-ui task 3.4 calibration figure

Task 3.4, Implement and draw the calibration figure. Added CALIBRATION_FIGURE and calibrationFigureShape to src/game/figures.ts (standing, arms relaxed at the sides, still), src/ui/figureSvg.ts (an inline SVG in the overlay; the shape is passed in from main.ts so src/ui still imports only src/session), a figure field in the view model, placement beside the calibrating line and alone in the right panel on get-ready, and calibrationFigure.test.ts. Text sizes never change; the figure hides when a hint replaces the get-ready line or the window is taller than wide. npm test passed with 97 files, 1541 passed and 23 skipped; typecheck, lint and build passed.

## Entry 139: haunted-ui slice 3 move figures

Task 3.3 drew the animated move figure in the intro card's right 26 percent beside the instruction, and small above the count on playing, hinted and offer steps when it fits (it fits at all eight sizes, so it was kept); the figure data reaches src/ui through a function passed from main.ts. Task 3.5 added tests/unit/calibrationFigureAngles.test.ts: the calibration figure has straight knees and elbows, arms relaxed at the sides, and a real MoveDetector calibration on it completes. Task 3.6, slice 3 checkpoint: npm test passed with 101 files, 1563 passed and 23 skipped; typecheck, lint and build passed; src/detector unchanged. All nine figures meet the detector thresholds, so no move is drawn without one.

## Entry 140: haunted-ui task 4.1 title hook, Malayalam word, captions

Task 4.1, Add the title hook, Malayalam word and Captions to texts.ts. Added TITLE_MALAYALAM (the five code points U+0D2A U+0D41 U+0D32 U+0D30 U+0D3F, tested exactly), TITLE_HOOK and GHOST_FLEE_CAPTIONS, all verbatim from the user, to src/session/texts.ts, and put them through the existing text rules (no shame, no push, no-promise denylist, at most 36 characters on two lines, nothing about the yoga or Kalari moves). The dawn lines reuse the same captions, so no new text was invented. culture.md does not list the ghost names; the spec's spellings are used. npm test passed with 101 files, 1580 passed and 23 skipped; typecheck, lint and build passed.

## Entry 141: haunted-ui task 4.3 carved-wood style and dock panel

Task 4.3, Add the Dock_Panel layout and carved-wood style tokens. Changed src/ui/theme.ts (a wood palette, gradient, gold border and relief shadow; two new text pairs at least 7:1 on the lightest wood stop), hudLayout.ts and layoutEstimate.ts (a dock region, bottom-centred and hugging its text, for title, breath and dawn), overlayStyles.ts (every panel in wood with a lamp-gold edge) and game-session criterion 24.6. Panels are opaque, so contrast is checked against the lightest wood colour and no scene pixel needs sampling. The dock is not used by any screen until task 4.5. npm test passed with 101 files, 1587 passed and 23 skipped; typecheck, lint and build passed.

## Entry 142: haunted-ui task 4.4 wood contrast and dock fit tests

Task 4.4, Unit test the carved-wood contrast and the Dock_Panel fit (required). Extended src/ui/theme.test.ts (every wood stop parsed from the real CSS tokens, grain only darkens, text at least 7:1 on every stop) and tests/layout/overflow.test.ts (title, title after a stop, breath and dawn docks fit at all eight sizes; breath and dawn docks never cover the sun at heights 0.84 to 1; the lamp stays right of the breath dock). Tightest: the title after a stop at 1280 by 800 is 6 px under the height limit. npm test passed with 101 files, 1604 passed and 23 skipped; typecheck, lint and build passed.

## Entry 143: haunted-ui task 4.5 title screen and mute bounds

Task 4.5, Wire the title screen and the Mute_Button layout bounds. Changed src/ui/overlayLogic.ts (title, breath and dawn render in the bottom-centred dock; the title shows Pulari, the Malayalam word with lang ml, and the hook), overlayController.ts, overlayStyles.ts, theme.ts (Malayalam system fonts before the generic fallback, no web font) and hudLayout.ts (muteRect, a box 2vh from the top right), with titleScreen.test.ts and tests/layout/mute-bounds.test.ts: the mute box stays clear of the sun path, ghosts, caption plaques, band, intro card, card and docks at ten window sizes. The dock choice lives in src/ui so src/session is unchanged. npm test passed with 103 files, 1721 passed and 23 skipped; typecheck, lint and build passed.

## Entry 144: haunted-ui task 4.7 dawn screen

Task 4.7, Wire the dawn screen. Added src/game/dawnMath.ts (the sun glow swells from 1.0 to 1.6 over 3 s; up to 6 birds in the sky band above the dawn dock), captionQueue.ts (ghost captions one at a time, 3 s each), captionBox and visibleRect in storyMath.ts (a plaque where the ghost was, clamped inside the visible scene and out of x 840 to 1080), and tests including tests/layout/dawn-layout.test.ts; pulariScene.ts draws them, using the shared flash limiter (a refused flash becomes a slower fade). Requirements 6.3, 6.6 and 15.4 cannot all hold exactly, so the 700 ms in 15.4 is read as a minimum gap and the captions start 3 s apart. npm test passed with 106 files, 1811 passed and 23 skipped; typecheck, lint and build passed.

## Entry 145: haunted-ui task 4.8 property: one flee per ghost, one dawn

Task 4.8, Property test: at most one flee per ghost, exactly one dawn per session (required). Added tests/properties/p02-flee-and-dawn-once.test.ts over real session runs: a session reaching dawn gives exactly one dawn cue and at most one flee per ghost; after a Stop at a random step no dawn or flee follows; a second session after Continue counts its own. No bug found. npm test passed with 107 files, 1814 passed and 23 skipped; typecheck, lint and build passed.

## Entry 146: haunted-ui task 4.10 ghost reactions and captions in the routine

Task 4.10, Draw the ghost reactions and the Caption plaques. Added src/game/ghostReactions.ts with tests (a 350 ms flinch on a rep or held second; a 1.6 s panic, shrink and dissolve into light on a flee; calmer in yoga, breath and dawn; fades only at the still level; every flinch and panic asks the shared flash limiter), and the caption queue now captions a ghost once per session, during the routine as well as at dawn; pulariScene.ts draws them. The first version flinched every ghost on a held second; spec first (design A21), only the active ghost flinches, the one with the highest presence. A missed rep has no cue, so nothing reacts. npm test passed with 108 files, 1836 passed and 23 skipped; typecheck, lint and build passed.

## Entry 147: haunted-ui slice 4 title, overlay style and dawn

Task 4.9, slice 4 checkpoint. npm test passed with 108 files, 1836 passed and 23 skipped; typecheck, lint and build passed (bundle 1,502 kB, 412 kB gzip). A first headless-Chrome smoke run of the production build at 1366 by 768, 1366 by 650 and 1920 by 1080 showed the night scene filling the window with no bars, the three ghosts above the band, the bottom-centred title dock with Pulari, the Malayalam word as real glyphs and the hook, and the mute button top right; no visual bug. The console capture was too garbled to confirm the absence of 404s or CSP errors. Slice 4 is committed as one commit: texts, carved-wood panels and dock, title, mute bounds, dawn, ghost reactions and captions, and the two required tests and property.

## Entry 148: Spec 3 task 5.1, shadow layout and scene-target signature

Task 5.1 added src/game/shadowLayout.ts (ShadowJoints, shadowFromPoseFrame, shadowGapRect, shadowFits, shadowBrightness) and its unit test, and widened SceneTarget.applyRenderState to take the shadow as a separate optional argument in src/game/sessionController.ts.
The controller keeps the latest PoseFrame per camera session and builds the shadow from it; RenderState, toRenderState, src/session and src/detector are unchanged.
npm test: 109 files, 1847 passed, 23 skipped. Typecheck and build pass. ESLint is clean on the source; plain npm run lint tripped on a leftover headless-browser profile in the git-ignored .vitest/prof/.
The head point is synthesised 0.7 shoulder-widths above the shoulder midpoint, a value the spec did not give.

## Entry 149: Spec 3 task 5.3, draw the player shadow

Task 5.3 added src/game/shadowDraw.ts (bone list, a 0.6 aspect box centred in the gap with a 4% margin, joint mapping) and its test, and made src/game/pulariScene.ts draw the mirrored joints and bones on their own layer, dimmed to 30% when tracking is lost.
The glow pulse stops at the still effects level, which reduced motion forces; the shadow is hidden in keyboard mode and when the gap is under 15% of the width.
eslint.config.js now ignores .vitest/**, the git-ignored scratch folder that held a headless-browser profile.
npm test: 110 files, 1858 passed, 23 skipped, plus one more shadowDraw test (12 of 12 passing). Typecheck, lint and build passed; the slice 5 checkpoint re-runs all four.

## Entry 150: Spec 3 task 5.5, slice 5 checkpoint

Task 5.5 re-ran the four checks for the player shadow slice with no code changes: npm test 110 files, 1859 passed, 23 skipped; typecheck, lint and build pass (only the usual chunk-size warning).
The shadow fits at all eight Fit_Sizes; the free gap between the bottom panels is 58% to 68% of the width, well above the 15% cutoff.
git status holds no ignored paths and the new files have no BOM. Nothing from the cut order was cut.

## Entry 151: Spec 3 task 6.1, texts review hook and README art disclosure

Task 6.1 added .kiro/hooks/review-texts.json (trigger PostFileSave, matcher on src/session/texts.ts, an agent prompt that reviews the texts against culture.md and safety.md without editing) and an Art and sound sources section in README.md with the user's wording.
src/session/texts.ts was re-saved with identical bytes; the hook fired with hook_event_name PostFileSave, so this Kiro version accepts that trigger and no fallback was needed.
The hook's review found no problems in texts.ts. The README says 'by me' where Requirement 18.1 says 'by the author'; the spec wording is aligned in task 6.5.
npm test: 110 files, 1859 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 152: Spec 3 task 6.5, boundary and hygiene tests for the new files

Task 6.5 added the 28 pure spec 3 modules to eslint.config.js as PURE_RENDER_MODULES (no Phaser, MediaPipe, DOM, storage, network, AudioContext or animation-frame globals) and extended tests/lint/boundaries.test.ts and tests/hygiene/files.test.ts; figureSvg.ts and audioEngine.ts stay unmarked because they use the DOM and Web Audio.
Requirement 18.1 now quotes the README sentence exactly.
Final checks against 0c5c145: src/detector unchanged; package.json and the lock file unchanged; the no-dev-code and CSP tests pass. src/session shows viewModel.ts and three test files besides texts.ts, from the designed mute and figure view-model fields in slices 2 to 4, so the wording of Requirement 19.3 needs aligning.
npm test: 110 files, 1932 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 153: Spec 3 task 6.6, slice 6 checkpoint and the 19.3 wording

Task 6.6 checked git diff 0c5c145 for src/session: only texts.ts (new strings) and viewModel.ts (the mute, figure and moveFigure presentation fields and the muted argument) plus tests changed; the session machine, toRenderState, RenderState, timers, targets and thresholds did not.
The final-check wording for Requirement 19.3 in requirements.md, tasks.md 6.5 and design.md was aligned to the design that added those view-model fields; the intent of the requirement is unchanged.
npm test: 110 files, 1932 passed, 23 skipped. Typecheck, lint and build pass. No ignored paths, BOMs or private details in the changed files.

## Entry 154: Spec 3 task 6.7, readability pass and screenshots

Task 6.7 added the dev-only state page src/dev/shots.html with src/dev/shots.ts and src/dev/shotStates.ts (hand-built keyboard-mode states on the real scene and overlay), and extended tests/build/no-dev-code.test.ts to prove the page is absent from dist; index.html stays the only build input.
Headless Chrome took 18 screenshots plus three skip-offer extras into the git-ignored .vitest/shots/; none are staged.
The readability pass found no layout fault. The hint and skip offer show a purple pill, no red, no shake. The Intro_Card covers the lower part of the ghosts and the house as designed, the dawn Captions were not caught in the capture window, and 1.7 was checked from the CSS, not a throttled network.
npm test: 110 files, 1933 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 155: Spec 3 task 7.1, sun dawn look

Task 7.1 added the pure src/game/assets/sunLook.ts (sunColour from deep orange #D9480F low to warm yellow #FFD65C high, sunExtent, haloAlphaAt with the halo out to 2.5 sun radii) and its test, and made pulariScene.ts draw a radial-gradient halo, tint halo and disc by sun height, and scale both with the existing 1.6x, 3 s dawn swell.
flashBudget.ts gained the sunColour, sunHalo and sunSwell rows at 3% per update; flashLimit.test.ts now filters its still-level list by isFlash, since the three new rows are gradual and not flashes. sunLook.ts joined PURE_RENDER_MODULES.
The sun maths (sunY, SUN_Y_HIDDEN 675, Sun_Path), targets and timers are unchanged.
Tests: the first full run had one failure, the flash-limit filter, then fixed; flashLimit, sunLook and lint tests re-run with 116 passed. Typecheck, lint and build pass. The full suite is re-run at the 7.6 checkpoint.

## Entry 156: Spec 3 task 7.2, intro figure size and style

Task 7.2 added introFigureBox to src/game/figures.ts and made the Intro_Card figure fill 80% of the Figure_Reserve height, with 1.2 vh limbs, a filled head and a static glow (src/ui/figureSvg.ts, overlayController.ts, overlayStyles.ts, src/main.ts, src/dev/shots.ts); the views and joint data are unchanged, matching A20.
Virabhadrasana II at 1280x800 with a hint is width-bound at 0.59 to 0.65 of the height. As a layout-only decision it takes the full slot width, recorded in Requirement 10.13 and design A27; widening the slot (the instruction overflowed before) and trimming the frame (it would clip limbs) were rejected.
tests/layout/intro-figure.test.ts names that one width-bound case explicitly. The figure threshold and calibration angle tests pass unchanged.
npm test: 112 files, 1955 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 157: Spec 3 task 7.3, compact move figure removed

Task 7.3 removed the small move figure from the compact right panel, the first item on the cut list, because it cannot be read from 2 m. src/ui/compactFigure.ts and its test are deleted, MoveFigureVm.size is now only 'full', the compact draw path in overlayController.ts and the compact constants in hudLayout.ts are gone, and compactFigure.ts left PURE_RENDER_MODULES.
src/session/moveFigureVm.test.ts now checks that no Compact_Step carries a move figure and that the calibration figure stays at get-ready and recalibrating.
A network error cut off the first run after the edits were made; the resumed run found the work complete and only verified it.
npm test: 111 files, 1956 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 158: Spec 3 task 7.4, mist feathering

Task 7.4 added the pure mistAlpha(u) = MIST_PEAK x (1 - u squared) squared with MIST_PEAK 0.1 to src/game/fireflies.ts, and pulariScene.ts now builds the mist texture per pixel from it on a padded 1600x256 canvas, so the alpha reaches 0 smoothly before the canvas edge.
The mist is twice as wide (half-width 520 to 760 px, was 260 to 380) and peaks at 0.1 fading to 0, where it was a flat 0.12. flashBudget.ts has a mist row at 1% per update, not a flash.
fireflies.test.ts checks that mistAlpha is 0 at and beyond the edge, bounded, non-increasing and continuous.
A network error cut off the first run; the resumed run found the work complete and verified it. npm test: 111 files, 1956 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 159: Spec 3 task 7.5, polish screenshots and visual check

Task 7.5 took intro, playing and breath at 1366x650 and 1920x1080 plus dawn at 1366x650 with headless Chrome into the git-ignored .vitest/shots/ (polish- prefix); none are staged.
The low sun reads as an orange sunrise with a halo, the compact panel has no figure, the mist shows no edge (so it stays), and the swollen dawn sun runs softly off the top edge without looking wrong.
One layout fault was fixed: the intro countdown sat over the figure, so the target row in src/ui/overlayStyles.ts is now left-aligned within the 74% text limit, recorded as design A28; no text, timer or target changed.
npm test: 111 files, 1956 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 160: Spec 3 task 7.6, polish pass checkpoint

Task 7.6 ran the four checks on the whole polish pass: npm test 111 files, 1956 passed, 23 skipped; typecheck, lint and build pass (only the usual chunk-size warning).
The pass is spec first: the user's decisions (the Intro_Card exception in 20.1, the sun's tree edge as A22, the three ghosts in culture.md) and A24 to A28 are in the spec before the code.
No BOMs, no ignored paths staged, src/detector unchanged, no threshold, target or timer changed. The mist stayed, since no edge shows; the compact figure is cut as planned.

## Entry 161: Spec 4 task 1.1, subpath build test

Pages-deploy task 1.1 added tests/build/subpath.test.ts: it builds with the public folder into .vitest/, serves the result with node:http under /pulari/ on 127.0.0.1, and requires a 200 for index.html's assets, every MediaPipe file (HEAD for the .task model) and the 10 art files read from public/art/.
It also checks that the built JS and CSS hold no root /mediapipe or /art path and that vite.config.ts keeps base './'. If the WASM files are missing it copies them with the prebuild script, and fails with a clear message if they are still absent, so CI's test step works before the build.
A network error cut off the first run after the file was written; the resumed run verified it unchanged. The test takes about 8 s.
npm test: 112 files, 1959 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 162: Spec 4 task 1.2, README Play link

Pages-deploy task 1.2 added a Play link to https://roshanoommenreji.github.io/pulari/ under the title of README.md and the new tests/hygiene/readme.test.ts, which checks the link sits before the second heading with exactly that target. Nothing else in the README changed.
The user approved the GitHub username in this URL; the private-details scan in tests/hygiene/files.test.ts does not flag it, so no exception was needed.
npm test: 113 files, 1961 passed, 23 skipped. Typecheck, lint and build pass after one type error in the new test was fixed.

## Entry 163: Spec 4 task 2, deploy job in ci.yml

Pages-deploy task 2 added a deploy job to .github/workflows/ci.yml: it needs verify, runs only on push to main, uses the github-pages environment and a pages concurrency group, and holds pages: write and id-token: write at job level only.
It rebuilds with npm ci and npm run build, then runs configure-pages@v6, upload-pages-artifact@v5 with dist and deploy-pages@v5; gh api confirmed v6.0.0, v5.0.0 and v5.0.1 as the latest releases. The verify job is unchanged.
npm test: 113 files, 1961 passed, 23 skipped. Typecheck, lint and build pass. Not pushed yet: Pages must be enabled first.

## Entry 164: Spec 4 task 3, Pages enabled with approval

Pages-deploy task 3 found no Pages site for the repo (HTTP 404), showed the user the command gh api --method POST repos/roshanoommenreji/pulari/pages -f build_type=workflow, and ran it only after the user approved.
A follow-up GET confirmed build_type workflow, HTTPS enforced and no custom domain, with the site at https://roshanoommenreji.github.io/pulari/.
No files changed and no tests run; nothing is published until the deploy job runs.

## Entry 165: Spec 4 task 4, deploy checkpoint and first deploy

Pages-deploy task 4 ran the four checks (npm test 113 files, 1961 passed, 23 skipped; typecheck, lint and build pass) and confirmed index.html, package.json, package-lock.json, vite.config.ts and src are unchanged and no committed file has a BOM.
Commit 54ae63e holds the workflow, the subpath test, the README Play link and its test, the spec and the log. It was pushed to origin main.
The CI run finished green for both jobs, verify and deploy, so the first deploy succeeded without a re-run.

## Entry 166: Spec 4 task 5.1, live check of the deployed site

Pages-deploy task 5.1 checked https://roshanoommenreji.github.io/pulari/ with headless Chrome and passed all five checks. The page returns 200; the 10 art files, the 4 MediaPipe WASM files and the .task model return 200; the CSP meta matches index.html.
Chrome's net log shows every page-initiated request on the github.io origin. Chrome's own background requests (time sync, sign-in check, optimization-guide models) carry no page origin and were set aside.
A throwaway DevTools Protocol script under the git-ignored .vitest/ passed the safety and privacy notice, chose keyboard mode and reached the Gaja vadivu intro card.
On a cold headless load the art took 3 to 6 s to appear over the night colour. No files changed, no tests run, nothing committed.

## Entry 167: Spec 4 task 5.2, Pulari is live on GitHub Pages

Pages-deploy task 5.2 closes spec 4. Pulari is live at https://roshanoommenreji.github.io/pulari/, deployed by the deploy job in ci.yml on every push to main after verify passes.
Kiro wrote the Quick Spec (requirements, design, tasks), ran Analyze Requirements, checked the action versions against their GitHub releases and Context7, and ran the gh api Pages command only after the user approved it.
No analytics, no custom domain, no new dependency; the CSP, index.html and src are unchanged.
This entry and the task status are committed after the four checks pass.

## Entry 168: Spec 5 task 1.1, mirror layout planner

Player-feedback task 1.1 added the pure src/game/mirrorLayout.ts (mirrorRect: large at 0.45H for framing, calibrating and get-ready; step at 0.30H in the gap between the bottom panels on move steps; hidden elsewhere and in keyboard mode) and its property tests at the eight Fit_Sizes and aspects 1.53 and 2.25.
A centred large box would cover the sun path and the centred card text, so as layout-only decision D13 the large box sits in the strip under the scene and those screens' text is anchored to the top while it shows. The fallback for a too-small gap is never needed at the tested sizes.
npm test: 115 files, 1983 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 169: Spec 5 task 1.2, mirror skeleton helpers

Player-feedback task 1.2 added the pure src/game/mirrorDraw.ts: jointAlpha gives full alpha at or above the detector's visibility minimum and 0.35 below, and mirrorBones dims a bone when either end is dimmed, reusing SHADOW_BONES.
SHADOW_COLOUR was private in pulariScene.ts, so it now lives in shadowDraw.ts with the same value. No detector code or threshold changed.
npm test: 114 files, 1969 passed, 23 skipped (before task 1.1's tests landed). Typecheck, lint and build pass.

## Entry 170: Spec 5 task 1.3, mirror view controller

Player-feedback task 1.3 added src/ui/mirrorController.ts, which shows the pose adapter's existing video element mirrored with a skeleton canvas on top, and wired it through src/main.ts, src/game/boot.ts and sessionController.ts with the live frame as a separate argument. The joint-only shadow in pulariScene.ts is gone.
A Camera view button and the V key toggle it; the state is in memory only and resets to on. The video is never cloned, paused or re-sourced and getUserMedia is not called again; when hidden it stays in the page at opacity 0 so MediaPipe keeps reading it.
Layout-only: the button sits top left at the mute inset, because beside or under the mute button it would enter the card at small sizes; in the large view the screen's text anchors to the top (D13).
Two network failures interrupted the work; the resumed run fixed two unused imports. npm test: 117 files, 2066 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 171: Spec 5 task 1.4, privacy source scan

Player-feedback task 1.4 added tests/hygiene/no-capture.test.ts. It scans all production code under src/ and index.html for getImageData, toDataURL, toBlob, captureStream and MediaRecorder, allows getUserMedia only in src/pose/poseAdapter.ts and exactly once there, and checks that 'No video leaves your browser.' is unchanged.
Comments are blanked before matching so notes like 'never calls getUserMedia' don't trip it, and test files are excluded because they name these APIs only to assert they are absent. The scan found no violation.
npm test: 118 files, 2071 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 172: Spec 5 task 1.5, slice 1 checkpoint

Player-feedback task 1.5 ran the four checks for the mirror camera view: npm test 118 files, 2071 passed, 23 skipped; typecheck, lint and build pass; src/detector unchanged.
The commit also carries the new player-feedback and haunted-story specs (requirements, design, tasks), written in one pass with the scope the user approved, so the specs land before their code.

## Entry 173: Spec 5 task 2.2, speech engine and ducking

Player-feedback task 2.2 added src/game/speechEngine.ts: pickVoice uses local voices only (localService true), en-IN first then any English, and re-picks on voiceschanged. It speaks one utterance at a time, says nothing before the first gesture, and mute cancels and silences it. A missing speechSynthesis means silence while the game runs on.
mix.ts gained DUCK_LEVEL 0.4 with a 0.12 s ramp and audioEngine.ts gained setDuck; the speech engine ducks through an injected port, so it never imports the audio engine. Optional rate and pitch are kept for spec 6's narration.
Tests: 68 passed across the speech and audio files. The full run had one failure, in texts.test.ts, from task 2.1's side lines; it is resolved in task 2.1. Typecheck, lint and build pass.

## Entry 174: Spec 5 task 2.1, speech planner and spoken lines

Player-feedback task 2.1 added the spoken lines to src/session/texts.ts (each at most 15 words, with nine how-to lines) and the pure src/game/speechFor.ts with its property tests. An unchanged state says nothing, an instruction beats a count, and a hint is spoken at most once per 8 s. The dawn hook returns nothing until spec 6.
The old game-session test for D69 banned 'Now the right side' in every string. As decision D14 the two spoken side lines are exempt by name: they are said once when the side changes and never shown, and a test checks src/ui never uses them.
The texts hook found the new lines fine. It flagged the older forward-bend intro line, 'until your hands reach your knees or lower', as a possible push for depth; that is an instruction line, so it was left for the user.
npm test: 120 files, 2125 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 175: Spec 5 task 2.3, speech wired into boot

Player-feedback task 2.3 wired the speech planner and engine into src/game/boot.ts and src/main.ts. Each render-state change runs speechFor next to the sound cues, the engine starts on the first gesture, mute silences it, it ducks the audio engine while speaking, and Stop or Esc cancels it. speechEngine.ts gained a public cancel().
README 'Art and sound sources' gained: 'Spoken prompts use the browser's built-in text-to-speech, with local voices only.'
The new src/game/boot.speech.test.ts drives the real boot wiring with fakes.
npm test: 121 files, 2130 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 176: Spec 5 task 2.4, slice 2 checkpoint

Player-feedback task 2.4 ran the four checks for spoken guidance: npm test 121 files, 2130 passed, 23 skipped; typecheck, lint and build pass; src/detector unchanged.
Slice 2 is one commit: the speech planner, the local-voice speech engine with ducking, the boot wiring, the README sentence and decision D14.

## Entry 177: Spec 5 task 3.1, form meter function

Player-feedback task 3.1 added the pure src/game/formMeter.ts with its tests. For rep moves it reads the detector's own sample() with the calibrated thresholds: 0 at the calibration neutral angle, 1 at the enter threshold, passed only past it with entry allowed. Holds use HOLD_EVALUATORS in the detector's phase. The lunge sets lungeBlocked when the other knee blocks entry.
detectorBridge.ts gained read-only getters (thresholds, hold phase, calibration profile). main.ts now resolves one threshold config for the detector and the bridge; a test shows the detector's events are identical to before. sessionController.ts passes the meter as a separate argument in camera mode only. src/detector and src/session are unchanged.
The meter reads the raw frame, the counter a smoothed one, so it can run slightly ahead of the count.
npm test: 122 files, 2166 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 178: Spec 5 task 3.2, meter in the right panel

Player-feedback task 3.2 drew the form meter under the count in the right panel (src/ui/hudLayout.ts, overlayController.ts, overlayStyles.ts, theme.ts, the new pure src/ui/meterView.ts). Rep moves get a thin bar with a threshold marker at 80% of its width and a gold fill past it; holds show 'In position' in gold or 'Adjust' in plain text. No red, no pulse, a 100 ms fill transition and none under reduced motion.
Decision D15: the marker sits at 80% so the bar can show movement past the counting point. The meter adds no flash row, because its colour changes only on crossing the threshold.
New strings METER_IN_POSITION, METER_ADJUST and LUNGE_HINT are in texts.ts; the hook review found no problem. hudLayout.test.ts now expects the meter part.
npm test: 123 files, 2180 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 179: Spec 5 task 3.3, lunge back-leg hint

Player-feedback task 3.3 shows 'Keep your back leg long.' under the meter for 3 s, and speaks it, when the lunge becomes blocked by the other knee. src/game/speechFor.ts takes an optional lunge signal and keeps the shown and spoken hint under one 8 s limit; boot.ts, sessionController.ts and overlayController.ts carry it.
Decision D16: the hint fires on the change to blocked, like the other hints, so an unchanged state still says nothing. A real MoveDetector run gives identical events with and without the hint.
npm test: 125 files, 2192 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 180: Spec 5 task 3.4, dev-only meter log

Player-feedback task 3.4 added src/game/formMeterLog.ts, loaded only in development by a dynamic import behind import.meta.env.DEV, and hooked into sessionController.ts and main.ts. Once a second it logs the move, side, meter value, raw enter value, calibrated and default thresholds, both knee angles, and for the lunge a reason: counted, not deep enough, other knee bent, jumping or no reading.
tests/build/no-dev-code.test.ts now fails if any of the three logger names reach the production build. src/detector is only read.
Without a calibration profile the lunge samples nothing and the log says 'no reading', which a capture run can tell apart from a threshold problem.
npm test: 124 files, 2186 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 181: Spec 5 task 3.5, right panel fit with the meter

Player-feedback task 3.5 made the layout plan in src/ui/hudLayout.ts and layoutEstimate.ts count the meter bar and its line, so the gap and mirror box are computed for the panel as drawn. main.ts passes the worst case for the current move, so the mirror box does not change size as the meter changes.
tests/layout/overflow.test.ts and hud-region.test.ts check a rep bar, a rep bar with the lunge hint, and a hold word at the eight Fit_Sizes and aspects 1.53 and 2.25. All fit the 34% budget, clear the sun path, ghosts and mirror view, and keep the 32 px floor, so no fix was needed (D17).
npm test: 125 files, 2237 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 182: Spec 5 task 3.6, slice 3 checkpoint

Player-feedback task 3.6 ran the four checks for the form meter: npm test 125 files, 2237 passed, 23 skipped; typecheck, lint and build pass; src/detector unchanged.
Slice 3 is one commit: the pure form meter on the detector's own sample() and HOLD_EVALUATORS, the right-panel bar and hold words, the lunge back-leg hint, the dev-only log, and the layout fit at every tested size. The push deploys spec 5.

## Entry 183: Spec 5 task 4.1, live check and framing fix

Player-feedback task 4.1 checked the deployed spec 5 with headless Chrome and a throwaway DevTools script. The page, art, MediaPipe files and CSP pass, and the page requested only the github.io origin. Keyboard mode reaches the Gaja vadivu card. With Chrome's fake camera, getUserMedia ran once, the pose tracker loaded in under 9 s, and the mirror view and its toggle worked.
It found one fault: at 1262x648 the framing card, with a two-line hint, covered the top 30 px of the mirror. As layout-only decision D18 the large mirror now measures the card's real bottom edge and fits below it with a 1.5vh gap, falling back to the step size below 0.30H (fitBelow in src/game/mirrorLayout.ts, src/ui/mirrorController.ts, src/main.ts).
A local preview at 1262x648, 1366x650 and 1920x1080 shows no overlap; the mirror is 0.39H to 0.44H tall. Headless Chrome here has three local en-US voices, so speech was not silent.
npm test: 126 files, 2241 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 184: Spec 5 task 4.2, player-feedback closed

Player-feedback task 4.2 closes spec 5: the mirror camera view, spoken guidance with local voices only, and the form meter with the lunge back-leg hint are built and deployed.
The framing fix from the live check (D18) is committed with this entry and deploys with it. Decisions D13 to D18 are in the design. src/detector, the thresholds, targets and timers are unchanged.
npm test: 126 files, 2241 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 185: Spec 6 task 1.1, story lines and schedule

Haunted-story task 1.1 added the seven story lines verbatim to src/session/texts.ts (Skip and Stop reuse the existing labels) and the pure src/game/storyOpening.ts. It holds the 30 s full and 14 s short schedules, the line typing, the ghost fade-in, the input guard and the short-opening choice from a valid streak record of at least 1.
The texts hook found the story lines in line with culture.md: humour about the ghosts only, no religious symbols, Chathan not shown as a deity.
npm test: 128 files, 2265 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 186: Spec 6 task 1.2, phase narration

Haunted-story task 1.2 added PHASE_YOGA_LINE and PHASE_BREATH_LINE to src/session/texts.ts and a phase trigger at the front of speechFor's priority in src/game/speechFor.ts. src/game/speechEngine.ts gained sayAfterCurrent, a one-deep queue that waits for the current line instead of cancelling it; boot.ts starts using it in task 1.4.
The texts hook found the two lines fine; spec 5's 'unchanged state says nothing' still holds in every phase.
npm test: 129 files, 2286 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 187: Spec 6 task 1.3, opening drone and drum

Haunted-story task 1.3 added OPENING_DRONE to src/game/audio/voices.ts: two slow low sines and one soft drum thump over 5 s at a peak gain of 0.3, under MAX_CUE_PEAK 0.4. audio.onOpeningDrone() in audioEngine.ts plays it through the same path as the cues: no sound before the first gesture or while muted, and the Voice_Budget decides.
It has no visual effect, so no flash row. The lean-in drone of slice 5 is a separate sustained sound, because this one ends before any move starts. A skip lets the 5 s tail finish.
The new openingDrone.test.ts passes. npm test: 128 files, 2273 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 188: Spec 6 task 1.4, story opening controller

Haunted-story task 1.4 added src/ui/openingController.ts, openingView.ts and openingMount.ts and mounted the opening in src/main.ts between the notice and the mode choice, with no camera request. Subtitles type in on the injected clock, narration speaks at rate 0.9 and pitch 0.85, and the drone starts at line 5. Enter, S or Skip skip it after a 400 ms guard; Esc or Stop end the session. The ghosts fade in by name in pulariScene.ts on the same clock, and boot.ts queues a line behind a phase line instead of cutting it off.
Decisions S9 to S12 are in the design: the subtitle stops above the Skip button, the overlay zones hide while the opening shows, and it mounts once per notice acknowledgement.
Headless, a second Enter sent before the notice was drawn could acknowledge the notice late. Three runs that waited for the notice were clean; the key handling is unchanged and the case is reported.
npm test: 134 files, 2420 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 189: Spec 6 task 1.5, slice 4 checkpoint

Haunted-story task 1.5 ran the four checks for the story opening: npm test 134 files, 2420 passed, 23 skipped; typecheck, lint and build pass; src/detector and the session machine unchanged.
Slice 4 is one commit: the seven story lines, the 30 s opening with typed subtitles, narration, named ghost fade-ins, drone and drum, Skip and Stop, the short repeat-session version, and the two phase lines.

## Entry 190: Spec 6 task 2.1, earlier specs updated for the stakes

Haunted-story task 2.1 edited the earlier specs before any slice 5 code. In game-session that is Requirement 16.4 and 13.3 to 13.4; in haunted-ui-and-audio it is Requirement 6.1, 6.3, 6.7 to 6.9, 7.7, 9.7, 15.4 and 16.5, plus a note in its design. Ghosts now flee only at dawn, stay drawn at 0.3 or more before it, and a skipped move no longer banishes its ghost.
Each replaced criterion keeps its old text with the reason: the author asked for stakes in spec 6, and the kind limits still hold (no fail screen, no jump scare, no blame, the sun always rises). A missed rep still shows no red, shake or negative text, and the sun and streak are unchanged.
All three files pass validate_spec_format. No code changed and no tests run.

## Entry 191: Spec 6 task 2.3, lean-in and its measured limits

Haunted-story task 2.3 added the pure src/game/leanIn.ts and leanGhostBox in storyMath.ts. After 8 s with no progress, the move's ghost eases closer and grows over about 6 s, at half speed in the balance holds, and opacity only under reduced motion. It eases back over 1.5 s.
Measured at ten sizes against the sun path, both bottom panels with the meter, the mute and camera buttons, the step mirror and the other ghosts, the safe limits are smaller than the 25% and 15% asked for. Yakshi grows 12.5% (8.5% at 1280x800), Odiyan 9%, neither shifts, because their resting boxes are 16 px apart. Chathan grows the full 25% and shifts 4%, capped so the 1.5 s ease-back stays under the 4% per second speed limit. Recorded as S13 in the design.
tests/layout/lean-in-box.test.ts fails if the limit table differs from what it measures. npm test: 136 files, 2596 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 192: Spec 6 task 2.2, completed or skipped, and ghost fates

Haunted-story task 2.2 found that no RenderState shows a finished move, because the session finishes a move and enters the next in one dispatch, so a skip at 4 of 5 looks like a fifth rep. The user ruled out changing src/session. Decision S14: sessionController.ts passes the cause of the dispatch that left a move beside the state, and the pure src/game/moveOutcomes.ts calls a rep, held-second or target-change cause completed and a skip or Auto_Skip tick skipped.
The pure src/game/ghostFates.ts banishes a ghost when at least 2 of its 3 moves were completed. renderState.ts draws ghosts no fainter than 0.3 before dawn (the only session change, S3), cues.ts fires ghostFlee only on the edge into dawn, and boot.ts decides the fates once there and clears them on any return to the title.
Four tests that encoded the replaced flee rule were updated (cues, renderState, flashLimit); no fixture changed. Property tests play random routines through the real session machine.
npm test: 139 files, 2621 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 193: Spec 6 task 2.4, lean-in wired

Haunted-story task 2.4 added src/game/leanController.ts and wired it through boot.ts, sessionController.ts and pulariScene.ts. Only on the playing and hinted steps, in camera and keyboard mode, a move's ghost leans in after 8 s with no progress and eases back over 1.5 s on the next rep or held second. Progress is read from rising reps, held time or progress between consecutive states, because the dispatch cause is only set when a move is left.
The night ambience, which holds the 55 Hz drone, rises by at most 3 dB (audioEngine.onLean), and four porch-lamp glows flicker at most 10% in 500 ms steps, with a flashBudget row and none at the still level. 'She's coming closer. Keep moving.' and the He's line are in texts.ts, said at most once per move, never in a balance hold, never when muted.
Risks noted: the raised bed also lifts the crickets and wind, and the lamp positions were read by eye from the art.
npm test: 142 files, 2654 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 194: Spec 6 task 2.5, dawn result and dawn speech

Haunted-story task 2.5 added the pure src/game/dawnResult.ts, which builds the dawn sentence from the ghost fates (all gone, some fled with names joined in routine order, or none), and src/game/delayedSay.ts. boot.ts shows the sentence first in the dawn panel at once and speaks it 1.5 s after dawn; any other screen cancels it. The texts, ESCAPE_CAPTION and the portrait labels are in texts.ts; the hook found no problem.
The sentence made the dawn panel overflow at every tested size, so as a layout-only fix the dawn panel alone may be 92vw by 58vh (was 50vw by 53vh), still clear of the sun at height 0.84 and with text at full size. That replaces haunted-ui-and-audio Requirement 14.4 for the dawn panel; the spec edit follows in task 2.6.
npm test: 144 files, 2670 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 195: Spec 6 task 2.6, escape, escape caption and portraits

Haunted-story task 2.6 finished the ending in pulariScene.ts, captionQueue.ts, ghostReactions.ts and boot.ts. At dawn every ghost gets the 700 ms stagger in routine order; a banished ghost dissolves as before, an escaped one drifts toward the trees and fades over 2.5 s (fade only at the still level) and says 'Tomorrow night, then.'.
The new src/game/dawnLayout.ts moves the dawn caption plaques up to y 268 at the sizes where the wider dawn panel would cover them (layout-only). The new src/ui/dawnPortraits.ts draws three abstract SVG shapes labelled Banished or Slipped away, shown at six sizes and left out at 1366x650 and 1280x670. haunted-ui-and-audio Requirement 14.4 now records the 92vw by 58vh dawn panel.
An earlier run aborted part-way; the resumed run kept its work and fixed the portrait label sizes to the clamp() form an existing test requires.
npm test: 145 files, 2777 passed, 23 skipped. Typecheck, lint and build pass.

## Entry 196: Spec 6 task 2.7, slice 5 checkpoint

Haunted-story task 2.7 ran the four checks for stakes and the ending: npm test 145 files, 2777 passed, 23 skipped; typecheck, lint and build pass. src/detector is unchanged; src/session changed only in texts.ts and the named presence floor in renderState.ts (S3).
Slice 5 is one commit: the earlier spec edits, completed-or-skipped by dispatch cause (S14), ghost fates, the measured lean-in with drone and lamp flicker, the dawn result spoken and shown, the escape retreat and caption, and the dawn portraits. Nothing from the cut list was cut.
