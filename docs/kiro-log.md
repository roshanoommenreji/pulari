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