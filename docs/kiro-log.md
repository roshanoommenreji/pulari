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
