# Requirements Document

## Introduction

The Move_Detector is a pure TypeScript module in `src/detector/` that turns per-frame pose landmarks from the MediaPipe Pose Landmarker into game events. It consumes 33 Image_Landmarks per frame, optional 33 World_Landmarks, the image width and height, and a timestamp, and emits rep events for the Kalari phase, hold events for the Yoga phase, and body-framing guidance events.

The module follows the project steering files. It has no DOM, Phaser or MediaPipe imports, and it does not import from `src/pose/`, `src/game/` or `src/ui/`. It makes no network calls and does not store or transmit landmarks. Moves are standing or seated only, with no jumping and no floor poses. Deferred: seated mode is not part of the standing-only submission, so the seated requirements (Requirement 18 and the seated parts of Requirements 15, 16, 17 and 20) stay in place but are not implemented in the current plan. The detector never pushes for depth and never emits shaming feedback for missed reps. Move names use the correct traditional spellings.

Coordinates follow one rule. World_Landmarks are centred on the hips, so they cannot show where the body is in the room. The Move_Detector uses World_Landmarks for Joint_Angles only. Every position and distance is measured in Image_Landmarks, relative to the neutral stance from Calibration, in units of shoulder width, after correcting for the image aspect ratio. The game always calibrates before a session, and the Fixture_Replayer calibrates on the Neutral_Segment of each Fixture, so the Move_Detector emits no rep or hold events until a Calibration_Profile exists. The caller may also pass a valid Calibration_Profile into the Move_Detector directly, so that the game can reuse one calibration across phases. If Calibration fails, the Move_Detector emits a calibration-failed event and emits no rep or hold events until a later Calibration succeeds or a valid Calibration_Profile is supplied. Retrying Calibration, and offering seated or keyboard mode after repeated failures, belong to the game and are out of scope for this spec.

This spec covers the project scaffold (Vite, TypeScript strict, Vitest, ESLint, fast-check), a minimal `src/pose/` adapter that produces Pose_Frames, the detector, per-player calibration, the central threshold config, a dev-only fixture recorder page, and the fixture-replay and property-based tests. Phaser scenes and HTML overlays are out of scope. Keyboard mode needs no detector. The Breath phase is timer-only and needs no detector. The detector counts only. Rep targets and hold targets belong to the game.

## Glossary

- **Move_Detector**: The pure TypeScript module in `src/detector/` that converts Pose_Frames into game events.
- **Pose_Frame**: One input sample containing 33 Image_Landmarks, optional 33 World_Landmarks, the Image_Size, and a timestamp in milliseconds.
- **Image_Size**: The width and height in pixels of the camera image that a Pose_Frame was computed from.
- **Landmark**: One body point with x, y, z coordinates and a visibility score between 0 and 1.
- **World_Landmarks**: The MediaPipe metric 3D landmarks, in metres, centred on the hips. They show body shape but not body position.
- **Image_Landmarks**: The MediaPipe normalised image-space landmarks (x and y between 0 and 1 across the image width and height). They show body position in the frame.
- **Aspect_Corrected_Space**: The Image_Landmarks space in which x is multiplied by the image width and y is multiplied by the image height, so that equal distances in x and y are equal on screen.
- **Shoulder_Width_Unit**: A distance in Aspect_Corrected_Space divided by the distance between the two shoulder Landmarks in Aspect_Corrected_Space.
- **Neutral_Stance**: The upright, still posture captured during Calibration, used as the origin for all position measurements.
- **Visibility_Score**: The per-landmark confidence between 0 and 1 that the landmark is visible.
- **Joint_Angle**: The angle in degrees, between 0 and 180, at a joint formed by three landmarks.
- **Angle_Calculator**: The function that computes a Joint_Angle from three landmarks.
- **Anatomical_Side**: The player's own left or right, as given by the MediaPipe landmark naming (for example, the left knee Landmark is the player's left knee), whether or not the UI mirrors the video.
- **Smoother**: The component that reduces frame-to-frame jitter in Joint_Angle values and position measurements using a One Euro filter.
- **Rep_Counter**: The per-move state machine that counts repetitions using hysteresis.
- **Hysteresis**: Separate enter and exit thresholds so that values hovering near a single threshold do not toggle state.
- **Rep_Cycle**: One full sequence of resting position, then move position, then return to resting position.
- **Hold_Tracker**: The per-pose component that checks pose shape and runs the hold timer.
- **Hold_Timer**: The accumulated duration in milliseconds for which a pose shape has been continuously valid, allowing for Grace_Period gaps.
- **Grace_Period**: The maximum duration in milliseconds for which a pose shape may be invalid before the hold is broken.
- **Hold_Target**: The required Hold_Timer duration in milliseconds for a pose to complete.
- **Support_Aid**: A chair or wall that the game declares for a hold.
- **Framing_Checker**: The component that decides whether the player is correctly in view of the camera.
- **Guidance_Event**: An event telling the player how to fix framing: body not in view, too close, or low visibility.
- **Calibration**: A short neutral-stance capture that produces a Calibration_Profile.
- **Calibration_Profile**: Per-player neutral reference values derived from Calibration: neutral torso centre, neutral shoulder midpoint, shoulder width, neutral hip height, and neutral Joint_Angles.
- **Threshold_Config**: The single configuration object that holds every threshold, tolerance, duration and smoothing value used by the Move_Detector.
- **Play_Mode**: Either standing or seated. Deferred: seated mode is not part of the standing-only submission. The seated requirements stay in this document for later work.
- **Seated_Variant**: An upper-body-only version of a move used in seated Play_Mode.
- **Shoulder_Drop**: The distance, in Shoulder_Width_Units, by which the shoulder midpoint in Image_Landmarks lies below the neutral shoulder midpoint in the Calibration_Profile.
- **Shoulder_Shift**: The signed distance, in Shoulder_Width_Units, of the shoulder midpoint from the neutral shoulder midpoint along the line between the two shoulders.
- **Pose_Adapter**: The minimal module in `src/pose/` that runs the MediaPipe Pose Landmarker in the browser and outputs Pose_Frames.
- **Fixture**: A JSON file in `fixtures/poses/` containing recorded Pose_Frames, a Neutral_Segment marker, a move label and an expected outcome.
- **Neutral_Segment**: The leading run of Pose_Frames in a Fixture, recorded while the player stands or sits still, before the move begins. Its end depends on the Video_Source. From the camera, it ends with the Pose_Frame on which a Move_Detector fed by the Fixture_Recorder produces the Calibration_Profile. From a video file, it is the held Pose_Frames, so it ends with the last held Pose_Frame, which may come after the Pose_Frame that produced the Calibration_Profile. In both cases replaying the Neutral_Segment through a fresh Move_Detector yields a Calibration_Profile. It has no fixed duration. The Fixture format marks the Pose_Frame at which the Neutral_Segment ends.
- **Synthetic_Sequence**: A Pose_Frame sequence generated by test code instead of recorded from a person.
- **Fixture_Recorder**: The dev-only web page `dev/recorder.html` that shows a camera preview and records Pose_Frames from the webcam into a Fixture. It runs its own Move_Detector on the incoming Pose_Frames to find the end of the Neutral_Segment.
- **Video_Source**: Where the Fixture_Recorder takes its Pose_Frames from: the camera (live webcam through the Pose_Adapter) or a video file chosen by the developer (a stock clip, or any clip the developer may use).
- **Frame_Interval**: In file mode, the fixed step between two processed frames, 1000/30 ms (30 frames per second). The recorder does not offer it as an input.
- **Recording_Labels**: The values the developer chooses before a recording: Move_Id, Play_Mode, expected outcome (rep count, hold result and counts, or guidance kinds), side, Support_Aid, Hold_Target, per-side counts and notes.
- **Fixture_Replayer**: The test helper that feeds a Fixture's Pose_Frames into the Move_Detector.
- **Fixture_Serializer**: The component that writes a Fixture to JSON text.
- **Fixture_Parser**: The component that reads JSON text into a Fixture.
- **Move_Id**: One of the identifiers for the nine moves: gaja-vadivu, ashva-vadivu, kalari-leg-swing, side-dodge, pranamasana, hasta-uttanasana, standing-forward-bend, virabhadrasana-ii, vrikshasana.
- **Project_Scaffold**: The Vite, TypeScript, Vitest, ESLint and fast-check project setup at the repository root.

## Requirements

### Requirement 1: Pose frame input

**User Story:** As a game developer, I want the Move_Detector to accept a simple per-frame input, so that I can feed it from the Pose_Adapter or from fixtures without code changes.

#### Acceptance Criteria

1. THE Move_Detector SHALL accept a Pose_Frame containing 33 Image_Landmarks, the Image_Size and a timestamp in milliseconds.
2. WHERE World_Landmarks are present in a Pose_Frame, THE Move_Detector SHALL compute Joint_Angles from World_Landmarks and SHALL use World_Landmarks for no other purpose.
3. IF World_Landmarks are absent from a Pose_Frame, THEN THE Move_Detector SHALL compute Joint_Angles from Image_Landmarks in Aspect_Corrected_Space.
4. WHEN a Pose_Frame has a timestamp less than or equal to the timestamp of the previous Pose_Frame, THE Move_Detector SHALL discard that Pose_Frame.
5. IF a Pose_Frame contains a number of Image_Landmarks other than 33, or World_Landmarks present with a number other than 33, THEN THE Move_Detector SHALL discard the Pose_Frame and emit no move events for it.
6. IF a Landmark coordinate is not a finite number, THEN THE Move_Detector SHALL treat that Landmark as having a Visibility_Score of 0.
7. THE Move_Detector SHALL import no Phaser or MediaPipe modules and no modules from `src/pose/`, `src/game/` or `src/ui/`, and SHALL use no DOM types or DOM globals.
8. THE Move_Detector SHALL perform no network requests and SHALL write no Landmarks to storage.
9. IF the Image_Size width or height of a Pose_Frame is not a finite number greater than 0, THEN THE Move_Detector SHALL discard the Pose_Frame and emit no move events for it.

### Requirement 2: Joint angle calculation

**User Story:** As a game developer, I want a reliable angle calculation, so that every move is built on the same correct geometry.

#### Acceptance Criteria

1. WHEN three Landmarks are provided, THE Angle_Calculator SHALL return the Joint_Angle at the second Landmark in degrees.
2. THE Angle_Calculator SHALL return a Joint_Angle greater than or equal to 0 and less than or equal to 180.
3. FOR ALL triples of Landmarks (a, b, c), THE Angle_Calculator SHALL return the same Joint_Angle for (a, b, c) as for (c, b, a).
4. IF either arm of the angle has zero length, THEN THE Angle_Calculator SHALL report the angle as undefined instead of returning a number.
5. THE Angle_Calculator SHALL return a Joint_Angle that is unchanged when all three Landmarks are translated by the same vector.
6. WHEN a Landmark used by an angle has a Visibility_Score below the visibility threshold in Threshold_Config, THE Move_Detector SHALL treat the dependent Joint_Angle as unavailable for that Pose_Frame.
7. WHEN a Joint_Angle is computed from Image_Landmarks, THE Move_Detector SHALL convert the Landmarks to Aspect_Corrected_Space using the Image_Size of the Pose_Frame before calling the Angle_Calculator, and SHALL use the x and y coordinates only.
8. FOR ALL Image_Landmark triples and all Image_Sizes, THE Joint_Angle computed from Image_Landmarks SHALL equal the Joint_Angle computed from the same points expressed in pixels.

### Requirement 3: Smoothing

**User Story:** As a player, I want jitter in the tracking ignored, so that a shaky camera never changes my score.

#### Acceptance Criteria

1. WHEN a Joint_Angle or a position measurement is available, THE Smoother SHALL output a smoothed value using a One Euro filter with the minimum cutoff, speed coefficient and derivative cutoff in Threshold_Config.
2. THE Smoother SHALL output a value between the minimum and maximum of the inputs it has received, inclusive.
3. WHEN a Joint_Angle or a position measurement is unavailable for a Pose_Frame, THE Smoother SHALL keep its previous output and SHALL NOT add a sample.
4. IF a Joint_Angle or a position measurement has been unavailable for longer than the Grace_Period for its move, THEN THE Smoother SHALL reset its state.
5. FOR ALL constant input sequences, THE Smoother SHALL converge to the constant value.
6. THE Smoother SHALL use the Pose_Frame timestamps, and not a fixed frame rate, to compute the filter coefficients.

### Requirement 4: Rep counting engine

**User Story:** As a player, I want each real repetition counted exactly once, so that my score reflects what I did.

#### Acceptance Criteria

1. WHEN a smoothed measurement crosses the move-position enter threshold from the resting side, THE Rep_Counter SHALL enter the move position state.
2. WHEN a smoothed measurement crosses the resting exit threshold while in the move position state, THE Rep_Counter SHALL emit one rep-completed event and return to the resting state.
3. THE Rep_Counter SHALL use an enter threshold and an exit threshold that differ by at least the Hysteresis margin in Threshold_Config.
4. WHILE a smoothed measurement stays between the enter threshold and the exit threshold, THE Rep_Counter SHALL keep its current state.
5. THE Rep_Counter SHALL emit a rep-completed event only after a full Rep_Cycle.
6. WHEN a rep-completed event is emitted, THE Rep_Counter SHALL include the Move_Id, the running rep count and the timestamp in the event.
7. FOR ALL Pose_Frame sequences, THE Rep_Counter SHALL emit a number of rep-completed events less than or equal to the number of full Rep_Cycles in the sequence.
8. WHEN a Rep_Cycle completes in less than the minimum rep duration in Threshold_Config, THE Rep_Counter SHALL NOT emit a rep-completed event for that Rep_Cycle.
9. WHILE no Pose_Frame has been accepted for longer than the Grace_Period for its move, THE Rep_Counter SHALL return to the resting state without emitting a rep-completed event.
10. WHEN the active move changes, THE Move_Detector SHALL reset the Rep_Counter state and the running rep count.
11. THE Rep_Counter SHALL emit the running rep count only, and THE Move_Detector SHALL define no rep target, so that rep targets are decided by the game.

### Requirement 5: Gaja vadivu squat

**User Story:** As a player, I want squats counted when I bend and straighten my knees, so that the elephant stance feels responsive.

#### Acceptance Criteria

1. WHEN both knee Joint_Angles fall below the squat-bent threshold in Threshold_Config and then rise above the squat-straight threshold in Threshold_Config, THE Rep_Counter SHALL emit one rep-completed event for gaja-vadivu.
2. THE Move_Detector SHALL define the squat-bent threshold as a depth reachable with a partial knee bend, so that the move does not require deep squatting.
3. IF only one knee Joint_Angle falls below the squat-bent threshold, THEN THE Rep_Counter SHALL NOT count the Rep_Cycle as a gaja-vadivu rep.
4. IF the Visibility_Score of either hip, knee or ankle Landmark is below the visibility threshold, THEN THE Rep_Counter SHALL pause gaja-vadivu counting until all six Landmarks are visible again.
5. WHILE Play_Mode is standing, THE Rep_Counter SHALL apply the no-jump check of criterion 4 of Requirement 19 to each gaja-vadivu Rep_Cycle.

### Requirement 6: Ashva vadivu lunge

**User Story:** As a player, I want lunges counted with the side that I lunged on, so that the game can ask me to work both legs.

#### Acceptance Criteria

1. WHEN one knee Joint_Angle falls below the lunge-bent threshold in Threshold_Config and then rises above the lunge-straight threshold in Threshold_Config, THE Rep_Counter SHALL emit one rep-completed event for ashva-vadivu with the bent Anatomical_Side identified.
2. THE Rep_Counter SHALL report only the Anatomical_Side in each ashva-vadivu rep-completed event and SHALL include no indicator of whether the side alternated, so that the game decides how to prompt the other side.
3. THE Move_Detector SHALL track the number of counted ashva-vadivu reps for the left side and for the right side separately.
4. IF both knee Joint_Angles fall below the lunge-bent threshold during the same Rep_Cycle, THEN THE Rep_Counter SHALL NOT count the Rep_Cycle as an ashva-vadivu rep.
5. WHILE Play_Mode is standing, THE Rep_Counter SHALL apply the no-jump check of criterion 4 of Requirement 19 to each ashva-vadivu Rep_Cycle.

### Requirement 7: Kalari leg swing

**User Story:** As a player, I want gentle front leg swings counted, so that I can warm up my hips without kicking high.

#### Acceptance Criteria

1. WHEN the hip flexion angle of one leg exceeds the swing-forward threshold in Threshold_Config while the knee Joint_Angle of that leg stays above the straight-leg threshold in Threshold_Config, and then the hip flexion angle returns below the swing-rest threshold in Threshold_Config, THE Rep_Counter SHALL emit one rep-completed event for kalari-leg-swing with the swinging Anatomical_Side identified.
2. THE Move_Detector SHALL set the swing-forward threshold to a hip flexion reachable by a gentle swing, and SHALL count a swing that rises higher than the swing-forward threshold exactly the same as a swing that reaches the swing-forward threshold, so that there is never a reason to kick higher.
3. IF the knee Joint_Angle of the swinging leg falls below the straight-leg threshold during the swing, THEN THE Rep_Counter SHALL NOT count that Rep_Cycle as a kalari-leg-swing rep.
4. THE Rep_Counter SHALL report only the Anatomical_Side in each kalari-leg-swing rep-completed event and SHALL include no indicator of whether the side alternated, so that the game decides how to prompt the other side.
5. WHILE the support leg knee Joint_Angle is below the straight-leg threshold, THE Rep_Counter SHALL ignore swings of the other leg.
6. WHILE Play_Mode is standing, THE Rep_Counter SHALL apply the no-jump check of criterion 4 of Requirement 19 to each kalari-leg-swing Rep_Cycle.

### Requirement 8: Side dodge

**User Story:** As a player, I want dodges counted when I shift my body sideways and return, so that I can dodge the ghosts without jumping.

#### Acceptance Criteria

1. WHEN the torso centre in Image_Landmarks shifts left or right of the Calibration_Profile neutral torso centre by more than the dodge-shift threshold in Threshold_Config, THE Rep_Counter SHALL enter the dodged state with the shift direction recorded.
2. WHEN the torso centre returns to within the dodge-centre tolerance in Threshold_Config of the neutral torso centre while in the dodged state, THE Rep_Counter SHALL emit one rep-completed event for side-dodge with the shift direction as an Anatomical_Side.
3. THE Move_Detector SHALL measure the torso shift in Shoulder_Width_Units relative to the Calibration_Profile, so that the measure does not depend on distance from the camera or on the image aspect ratio.
4. IF the torso centre moves more than the dodge-limit value in Threshold_Config from the neutral torso centre, THEN THE Move_Detector SHALL continue to treat the player as dodged and SHALL NOT require greater travel.
5. WHILE Play_Mode is standing, THE Rep_Counter SHALL apply the no-jump check of criterion 4 of Requirement 19 to each side-dodge Rep_Cycle.

### Requirement 9: Hold pose tracking engine

**User Story:** As a player, I want a held pose to count even if I wobble briefly, so that balance difficulty does not cost me progress.

#### Acceptance Criteria

1. WHILE all required Joint_Angles and position measures of the active pose are within their tolerance ranges in Threshold_Config, THE Hold_Tracker SHALL increase the Hold_Timer by the elapsed time between accepted Pose_Frames.
2. WHEN the Hold_Timer increases, THE Hold_Tracker SHALL emit a hold-progress event with the Move_Id, the Hold_Timer value and the Hold_Target.
3. WHEN the Hold_Timer reaches the Hold_Target, THE Hold_Tracker SHALL emit one hold-complete event with the Move_Id and the timestamp.
4. WHILE the pose shape is invalid for a duration less than or equal to the Grace_Period, THE Hold_Tracker SHALL keep the Hold_Timer value unchanged and SHALL keep the hold active.
5. IF the pose shape remains invalid for longer than the Grace_Period, THEN THE Hold_Tracker SHALL emit one hold-broken event and reset the Hold_Timer to 0.
6. WHEN a hold-broken event is emitted, THE Hold_Tracker SHALL allow the player to start the hold again without a reset action from the game.
7. WHEN the pose shape becomes valid again after a hold-broken event, THE Hold_Tracker SHALL start the Hold_Timer from 0.
8. WHEN a hold-complete event has been emitted, THE Hold_Tracker SHALL emit no further hold-progress or hold-broken events for that hold until the game starts a new hold.
9. THE Hold_Tracker SHALL use a pose-entry tolerance narrower than the pose-keep tolerance in Threshold_Config, so that small wobbles after entering do not break the hold.
10. IF the Visibility_Score of any required Landmark is below the visibility threshold, THEN THE Hold_Tracker SHALL treat the pose shape as invalid for that Pose_Frame.
11. IF the elapsed time between two accepted Pose_Frames exceeds the maximum frame gap in Threshold_Config, THEN THE Hold_Tracker SHALL credit only the maximum frame gap to the Hold_Timer.
12. FOR ALL Pose_Frame sequences, THE Hold_Tracker SHALL emit a hold-complete event only when the Hold_Timer has reached the Hold_Target without an intervening hold-broken event.
13. THE Threshold_Config SHALL define a default Hold_Target of 10000 ms for each pose, and THE Hold_Tracker SHALL apply that default Hold_Target to each side separately for virabhadrasana-ii and vrikshasana, with the Anatomical_Side included in the hold-complete event.
14. THE Threshold_Config SHALL define a default Grace_Period of 800 ms, and a Grace_Period of 1500 ms WHERE a Support_Aid is declared by the game for the active hold.
15. WHERE the game supplies a Hold_Target when starting a hold, THE Hold_Tracker SHALL use the supplied Hold_Target instead of the default, so that hold targets are decided by the game.

### Requirement 10: Pranamasana

**User Story:** As a player, I want palms-together-at-chest detected, so that I can open the yoga phase with a simple prayer pose.

#### Acceptance Criteria

1. WHEN the distance between both wrist Landmarks is within the palms-together tolerance in Threshold_Config, and both wrists are within the chest-height band in Threshold_Config, and both elbow Joint_Angles are within the pranamasana elbow range in Threshold_Config, THE Hold_Tracker SHALL treat the pranamasana pose shape as valid.
2. THE Move_Detector SHALL measure the palms-together distance in Image_Landmarks in Shoulder_Width_Units.
3. THE Move_Detector SHALL measure the chest-height band in Image_Landmarks relative to the shoulder and hip Landmarks.
4. WHEN the pranamasana pose shape has been valid for the pranamasana Hold_Target, THE Hold_Tracker SHALL emit a hold-complete event for pranamasana.

### Requirement 11: Hasta Uttanasana

**User Story:** As a player, I want arms-overhead detected, so that the upward stretch registers without needing a perfect pose.

#### Acceptance Criteria

1. WHEN both shoulder Joint_Angles between hip, shoulder and elbow exceed the overhead-arm threshold in Threshold_Config, and both elbow Joint_Angles exceed the arm-straight threshold in Threshold_Config, THE Hold_Tracker SHALL treat the hasta-uttanasana pose shape as valid.
2. THE Move_Detector SHALL accept both wrists above the shoulder Landmarks in Image_Landmarks as part of the hasta-uttanasana pose shape.
3. THE Move_Detector SHALL define no backbend measurement for hasta-uttanasana.
4. WHEN the hasta-uttanasana pose shape has been valid for the hasta-uttanasana Hold_Target, THE Hold_Tracker SHALL emit a hold-complete event for hasta-uttanasana.

### Requirement 12: Standing forward bend

**User Story:** As a player, I want a gentle forward bend accepted with hands only reaching the shins, so that nobody strains to touch the floor.

#### Acceptance Criteria

1. WHEN both hipFlexion values exceed forwardBend.minFlexionDeg in Threshold_Config, and both wrists are below the hip Landmarks in Image_Landmarks, THE Hold_Tracker SHALL treat the standing-forward-bend pose shape as valid, where hipFlexion is 180 minus the Joint_Angle at the hip between the shoulder and knee Landmarks of the same side, and is 0 degrees when the player is upright.
2. THE Move_Detector SHALL accept hands at shin height as a valid standing-forward-bend pose shape.
3. THE Move_Detector SHALL define no minimum depth beyond forwardBend.minFlexionDeg and SHALL define no requirement that the hands reach the floor or the feet.
4. THE Hold_Tracker SHALL evaluate the standing-forward-bend pose shape without any knee Joint_Angle test, so that bent knees are always accepted.
5. WHEN the standing-forward-bend pose shape has been valid for the standing-forward-bend Hold_Target, THE Hold_Tracker SHALL emit a hold-complete event for standing-forward-bend.

### Requirement 13: Virabhadrasana II

**User Story:** As a player, I want the warrior II shape detected from the front knee and arms, so that I get credit for a steady, supported stance.

#### Acceptance Criteria

1. WHEN one knee Joint_Angle is within the front-knee-bent range in Threshold_Config, and the other knee Joint_Angle exceeds the back-leg-straight threshold in Threshold_Config, and both wrists are within the arm-horizontal tolerance in Threshold_Config of shoulder height in Image_Landmarks, and both shoulder Joint_Angles are within the arm-abducted range in Threshold_Config, THE Hold_Tracker SHALL treat the virabhadrasana-ii pose shape as valid.
2. THE Move_Detector SHALL accept the front knee on either side, and SHALL report the detected front Anatomical_Side in hold-progress events.
3. THE Move_Detector SHALL define the front-knee-bent range as reachable with a partial knee bend, so that deep lunging is not required.
4. WHEN the virabhadrasana-ii pose shape has been valid for the virabhadrasana-ii Hold_Target, THE Hold_Tracker SHALL emit a hold-complete event for virabhadrasana-ii.
5. WHERE a Support_Aid is declared by the game for the active hold, THE Hold_Tracker SHALL use the supported tolerance values in Threshold_Config, and SHALL NOT require any change to the pose shape definition.

### Requirement 14: Vrikshasana

**User Story:** As a player, I want the tree pose detected only with the foot on the calf or inner thigh, or with the gentle kickstand variant, so that nobody is encouraged to press a foot against the knee.

#### Acceptance Criteria

1. WHEN the lifted-foot ankle Landmark lies within the foot-placement tolerance in Threshold_Config of either the standing-leg calf segment (the segment between the standing-leg ankle and the standing-leg knee) or the standing-leg inner-thigh segment (the segment between the standing-leg knee and the standing-leg hip), and the lifted-foot ankle Landmark lies outside the knee-exclusion band, and the lifted-leg knee Joint_Angle is within the vrikshasana bent-knee range in Threshold_Config, THE Hold_Tracker SHALL treat the vrikshasana pose shape as valid.
2. WHEN the lifted-foot ankle Landmark height is within the knee-exclusion band in Threshold_Config around the standing-leg knee Landmark height, THE Hold_Tracker SHALL treat the vrikshasana pose shape as invalid.
3. WHEN the vrikshasana pose shape is invalid because the foot is within the knee-exclusion band, THE Move_Detector SHALL emit a guidance event identifying the foot placement as too close to the knee.
4. THE Move_Detector SHALL accept the lifted foot on either side.
5. WHERE a Support_Aid is declared by the game for the active hold, THE Hold_Tracker SHALL use the supported tolerance values in Threshold_Config, including the larger Grace_Period for wobble.
6. WHEN the vrikshasana pose shape has been valid for the vrikshasana Hold_Target, THE Hold_Tracker SHALL emit a hold-complete event for vrikshasana.
7. THE Move_Detector SHALL NOT emit a hold-complete event for vrikshasana from a Pose_Frame sequence in which the foot was in the knee-exclusion band at any Pose_Frame that contributed to the Hold_Timer.
8. WHEN the lifted-foot heel Landmark lies within the kickstand-contact tolerance in Threshold_Config of the standing-leg ankle Landmark, and the lifted-foot toe Landmark lies within the floor-contact tolerance in Threshold_Config of the standing-foot toe Landmark height, and the lifted-foot heel Landmark lies higher in Image_Landmarks than the standing-leg heel Landmark by at least the kickstand-lift threshold in Threshold_Config, THE Hold_Tracker SHALL treat the vrikshasana pose shape as valid without applying the bent-knee range of criterion 1.
9. THE Move_Detector SHALL measure every distance and height in this requirement in Image_Landmarks in Shoulder_Width_Units, relative to the standing-leg Landmarks of the same Pose_Frame.
10. WHEN the vrikshasana pose shape is valid, THE Hold_Tracker SHALL identify the standing-leg Anatomical_Side in hold-progress events.
11. WHEN a Pose_Frame shows a person standing with the feet together and no lifted foot, THE Hold_Tracker SHALL treat the vrikshasana pose shape as invalid under every tolerance set in Threshold_Config (normal and supported, entry and keep) and for either standing-leg Anatomical_Side.
12. THE Threshold_Config SHALL require the kickstand-lift threshold to be at least the kickstand-lift floor of 0.10 Shoulder_Width_Units at entry and at keep, in the normal and in the supported tolerance set.

### Requirement 15: Framing guidance

**User Story:** As a player, I want clear help when the camera cannot see me properly, so that I know how to step into position.

#### Acceptance Criteria

1. WHEN the number of visible Landmarks required by the active move falls below the in-view minimum in Threshold_Config for longer than the guidance delay in Threshold_Config, THE Framing_Checker SHALL emit a guidance event of kind body-not-in-view.
2. WHEN the player's bounding box in Image_Landmarks exceeds the too-close fraction of the frame height in Threshold_Config, THE Framing_Checker SHALL emit a guidance event of kind too-close.
3. WHEN the mean Visibility_Score of the Landmarks required by the active move falls below the low-visibility threshold in Threshold_Config for longer than the guidance delay, THE Framing_Checker SHALL emit a guidance event of kind low-visibility.
4. WHEN a guidance condition ends, THE Framing_Checker SHALL emit a guidance-cleared event for that kind.
5. WHILE a guidance condition continues, THE Framing_Checker SHALL emit the guidance event once, and SHALL NOT repeat it before the guidance repeat interval in Threshold_Config has elapsed.
6. WHILE Play_Mode is seated, THE Framing_Checker SHALL require only the nose, shoulders, elbows and wrists to be in view, and SHALL include the hips in the required Landmarks only WHILE the hips are visible. (Deferred: seated mode is not part of the standing-only submission.)
7. WHILE a guidance condition of kind body-not-in-view, too-close or low-visibility is active, THE Move_Detector SHALL emit no rep-completed events and SHALL pause the Hold_Timer without emitting hold-broken until the Grace_Period elapses.
8. THE Move_Detector SHALL provide guidance events as data with a kind and no display text, so that the UI controls all wording.

### Requirement 16: Per-player calibration

**User Story:** As a player with any body size or flexibility, I want the game to adjust to my neutral stance, so that the moves are fair for me.

#### Acceptance Criteria

1. WHEN the game starts Calibration, THE Move_Detector SHALL collect Pose_Frames for the calibration duration in Threshold_Config while the player stands or sits in a neutral stance.
2. WHEN Calibration collects Pose_Frames, THE Move_Detector SHALL accept only Pose_Frames in which all Landmarks required by the Play_Mode are visible and the Framing_Checker reports no active guidance.
3. WHEN Calibration completes, THE Move_Detector SHALL produce a Calibration_Profile containing the neutral torso centre, the neutral shoulder midpoint, the shoulder width, the neutral hip height (WHERE the hips are visible) and the neutral Joint_Angles for the active Play_Mode.
4. WHEN Calibration completes, THE Move_Detector SHALL set each straight threshold and each resting threshold relative to the neutral Joint_Angle of the same joint, so that a joint that rests at 170 degrees counts as straight, and SHALL NOT scale any distance threshold by the shoulder width, because distance thresholds are already expressed in Shoulder_Width_Units.
5. THE Move_Detector SHALL set each applied straight threshold to the lower of its default and the neutral Joint_Angle minus the calibration angle margin in Threshold_Config, and SHALL set each applied resting threshold to the higher of its default and the neutral Joint_Angle plus the calibration angle margin, limited to the minimum and maximum calibrated angle in Threshold_Config.
6. IF Calibration collects fewer than the minimum calibration frames in Threshold_Config within the calibration timeout in Threshold_Config, THEN THE Move_Detector SHALL emit a calibration-failed event and continue using the default Threshold_Config values, and criterion 6 of Requirement 26 SHALL continue to apply because no Calibration_Profile exists, until a later Calibration completes or the caller supplies a valid Calibration_Profile under criterion 13. THE Move_Detector SHALL NOT restart Calibration after a calibration-failed event unless the game starts it, so that retries are decided by the game.
7. IF the player moves more than the calibration-stillness tolerance in Threshold_Config, measured in Shoulder_Width_Units, during Calibration, THEN THE Move_Detector SHALL restart the calibration duration.
8. WHEN Calibration completes, THE Move_Detector SHALL emit a calibration-complete event.
9. THE Move_Detector SHALL keep the Calibration_Profile in memory only, and SHALL expose it to the caller as plain data.
10. THE Move_Detector SHALL NOT apply any calibrated threshold that requires a deeper movement than the unscaled Threshold_Config default, so that calibration never pushes the player for more depth.
11. IF an applied straight threshold and its move-position threshold would be closer than the Hysteresis margin, THEN THE Move_Detector SHALL use the default values for that pair of thresholds.
12. THE Move_Detector SHALL store the neutral torso centre, the neutral shoulder midpoint and the neutral hip height in Image_Landmarks, and SHALL measure every later position against them in Shoulder_Width_Units.
13. WHERE the caller supplies a Calibration_Profile to the Move_Detector, THE Move_Detector SHALL validate the Calibration_Profile and, WHEN it is valid, SHALL use it as the current Calibration_Profile in the same way as a Calibration_Profile produced by Calibration, including criteria 4, 5, 10 and 11, and SHALL emit no calibration-complete event for it.
14. IF a supplied Calibration_Profile has a value that is missing, is not a finite number, has a shoulder width below the minimum shoulder width in Threshold_Config, or has a neutral Joint_Angle outside 0 to 180 degrees, THEN THE Move_Detector SHALL reject the Calibration_Profile with an error naming the invalid field and SHALL keep the previous Calibration_Profile, or none if none existed.

### Requirement 17: Central threshold configuration

**User Story:** As a developer, I want every threshold in one place, so that tuning the game never needs a hunt through the code.

#### Acceptance Criteria

1. THE Move_Detector SHALL read every threshold, tolerance, duration, smoothing parameter and visibility value from one Threshold_Config object.
2. THE Move_Detector SHALL contain no numeric threshold literals outside Threshold_Config, other than 0, 1, 2, 180 and unit-conversion constants.
3. THE Threshold_Config SHALL be a typed, read-only object with a documented unit for each value.
4. WHEN the Move_Detector is constructed with a partial Threshold_Config override, THE Move_Detector SHALL merge the override with the defaults.
5. IF a Threshold_Config value is outside its valid range, THEN THE Move_Detector SHALL reject the Threshold_Config with an error naming the invalid key.
6. IF a Threshold_Config enter threshold is not separated from its exit threshold by at least the Hysteresis margin, THEN THE Move_Detector SHALL reject the Threshold_Config with an error naming the invalid key.
7. THE Threshold_Config SHALL define a separate set of tolerance values for supported holds and for Seated_Variants. (The Seated_Variants part is deferred: seated mode is not part of the standing-only submission.)
8. THE Threshold_Config SHALL document, for every distance or position value, that the unit is Shoulder_Width_Units, and for every angle value, that the unit is degrees.

### Requirement 18: Seated variants

> **Deferred: seated mode is not part of the standing-only submission.** All criteria of this requirement (18.1 to 18.17) are kept for later work and are not implemented in the current plan.

**User Story:** As a player who cannot or prefers not to stand, I want an upper-body-only version of every move, so that I can still play the whole routine.

#### Acceptance Criteria

1. WHERE Play_Mode is seated, THE Move_Detector SHALL use only the Seated_Variant definition of the active move.
2. WHERE Play_Mode is seated, THE Move_Detector SHALL compute every pose shape and rep cycle from the nose, shoulders, elbows and wrists, and SHALL use the hips only WHILE the hips are visible.
3. THE Move_Detector SHALL provide one Seated_Variant for each of the nine Move_Ids.
4. THE Move_Detector SHALL emit the same event types and the same Move_Id for a Seated_Variant as for the standing move.
5. WHEN the Move_Detector is switched between standing and seated Play_Mode, THE Move_Detector SHALL reset all Rep_Counter and Hold_Tracker state.
6. WHERE Play_Mode is seated, WHEN the active move is gaja-vadivu and the Shoulder_Drop exceeds the seated-lean-drop threshold in Threshold_Config and then returns below the seated-lean-return threshold in Threshold_Config, THE Rep_Counter SHALL emit one rep-completed event for gaja-vadivu.
7. WHERE Play_Mode is seated, WHEN the active move is ashva-vadivu and a wrist passes the opposite shoulder by more than the seated-cross-reach threshold in Threshold_Config, measured along the line between the shoulders in Shoulder_Width_Units, and then returns past the shoulder midpoint toward its own shoulder, THE Rep_Counter SHALL emit one rep-completed event for ashva-vadivu with the Anatomical_Side of the reaching wrist.
8. WHERE Play_Mode is seated, WHEN the active move is kalari-leg-swing and the elbow Joint_Angle of one arm exceeds the arm-straight threshold while the wrist of that arm rises to within the seated-raise tolerance in Threshold_Config of shoulder height or higher, and then the wrist returns below the seated-arm-rest threshold in Threshold_Config, THE Rep_Counter SHALL emit one rep-completed event for kalari-leg-swing with the Anatomical_Side of the raised arm.
9. WHERE Play_Mode is seated, WHEN the active move is kalari-leg-swing, THE Rep_Counter SHALL count a wrist that rises higher than the seated-raise tolerance exactly the same as a wrist that reaches it.
10. WHERE Play_Mode is seated, WHEN the active move is side-dodge and the absolute Shoulder_Shift exceeds the dodge-shift threshold in Threshold_Config and then returns to within the dodge-centre tolerance, THE Rep_Counter SHALL emit one rep-completed event for side-dodge with the shift direction as an Anatomical_Side.
11. WHERE Play_Mode is seated, THE Move_Detector SHALL use the same pose shape as the standing move for pranamasana and hasta-uttanasana, and WHILE the hips are not visible THE Move_Detector SHALL replace the shoulder-to-hip direction with the image-vertical direction and SHALL measure the chest-height band as a fraction of Shoulder_Width_Units below the shoulder line.
12. WHERE Play_Mode is seated, WHEN the active move is standing-forward-bend and the Shoulder_Drop exceeds the seated-fold threshold in Threshold_Config, and both wrists are below the elbows in Image_Landmarks, THE Hold_Tracker SHALL treat the standing-forward-bend pose shape as valid, with no depth required beyond the seated-fold threshold.
13. WHERE Play_Mode is seated, WHEN the active move is virabhadrasana-ii and both wrists are within the arm-horizontal tolerance of shoulder height and both shoulder Joint_Angles are within the arm-abducted range, THE Hold_Tracker SHALL treat the virabhadrasana-ii pose shape as valid, with no leg requirement and no requirement on head or torso direction.
14. WHERE Play_Mode is seated, WHEN the active move is vrikshasana and the wrist distance is within the palms-together tolerance, and both wrists are above the shoulders, and the difference in shoulder height is within the shoulder-level tolerance in Threshold_Config, THE Hold_Tracker SHALL treat the vrikshasana pose shape as valid, with no foot-placement requirement.
15. WHERE Play_Mode is seated, THE Move_Detector SHALL measure Shoulder_Drop in Image_Landmarks relative to the neutral shoulder midpoint in the Calibration_Profile, in Shoulder_Width_Units, so that a lean towards the camera is detected without a joint angle.
16. WHERE Play_Mode is seated, THE Move_Detector SHALL skip the no-jump check and SHALL emit no keep-feet-grounded guidance.
17. WHERE Play_Mode is seated, THE Hold_Tracker SHALL apply the Hold_Target once for virabhadrasana-ii and vrikshasana, because the Seated_Variants have no side.

### Requirement 19: Safety and gentleness behaviour

**User Story:** As an older or beginner player, I want the game never to push or shame me, so that I stay safe and keep coming back.

#### Acceptance Criteria

1. THE Move_Detector SHALL emit no event that represents a failed, missed or low-quality rep.
2. THE Move_Detector SHALL define every rep and hold threshold as a range that is reachable without end-range joint positions.
3. WHEN a move requires balance on one leg (vrikshasana) or a wide stance (virabhadrasana-ii), THE Move_Detector SHALL accept the supported tolerance values in Threshold_Config when the game declares a Support_Aid.
4. IF, while Play_Mode is standing and the active move is gaja-vadivu, ashva-vadivu, kalari-leg-swing or side-dodge, the hip height in Image_Landmarks rises above the Calibration_Profile neutral hip height by more than the no-jump tolerance in Threshold_Config, measured in Shoulder_Width_Units, THEN THE Move_Detector SHALL emit a guidance event of kind keep-feet-grounded and THE Rep_Counter SHALL ignore and SHALL NOT count the current Rep_Cycle (the no-jump check).
5. THE Move_Detector SHALL provide hold-broken events as neutral data with no severity or failure field.
6. THE Move_Detector SHALL NOT define any move that requires a floor pose.

### Requirement 20: Dev-only fixture recorder

**User Story:** As a developer, I want to record my own pose data from the webcam, so that I can create tests for each move without writing frames by hand.

#### Acceptance Criteria

1. THE Fixture_Recorder SHALL be the top-level page `dev/recorder.html`, served by the Vite dev server and listed in no production build input.
2. THE production build SHALL exclude the Fixture_Recorder page, its scripts and its assets.
3. WHERE the Video_Source is the camera, WHEN the countdown of criterion 17 has finished, THE Fixture_Recorder SHALL capture Pose_Frames from the webcam through the Pose_Adapter at the frame rate of the Pose_Adapter.
4. THE Fixture_Recorder SHALL let the developer label a recording with a Move_Id, a Play_Mode, an expected rep count for rep moves, and an expected hold result of complete or broken for hold poses.
5. WHEN a recording stops with at least one Pose_Frame in the move period, THE Fixture_Recorder SHALL offer the recording as a JSON file download (a Blob) that the developer saves into `fixtures/poses/`.
6. THE Fixture_Recorder SHALL store only landmark numbers, the Image_Size and timestamps in the Fixture and SHALL NOT store any video or image data.
7. THE Fixture_Recorder SHALL make no network requests other than loading its own static files from the dev server.
8. IF the webcam permission is denied, THEN THE Fixture_Recorder SHALL show an error message that names the denied permission.
9. IF the developer starts a recording without selecting a Move_Id, THEN THE Fixture_Recorder SHALL refuse to start and show an error message.
10. WHEN a Fixture is saved, THE Fixture_Recorder SHALL display the recorded frame count and duration.
11. THE Fixture_Recorder SHALL display a reminder that Fixtures contain body landmarks from a real person, and that only Fixtures of the developer, of family members who agreed, and of stock clips whose licence allows editing (for example the Pexels licence) may be committed, with the source of a stock clip given in the notes as "Pexels video <id>" and never as a person's name.
12. THE Fixture_Recorder SHALL provide no input for a person's name, and SHALL write no name into a Fixture.
13. WHERE the Video_Source is the camera, WHEN the countdown has finished, THE Fixture_Recorder SHALL create its own Move_Detector with the Play_Mode of the recording, call startCalibration on it, prompt the developer to "stand still" WHERE the selected Play_Mode is standing, or to "sit still" WHERE the selected Play_Mode is seated, and feed each incoming Pose_Frame to that Move_Detector and record it as part of the Neutral_Segment, using the same calls as the Fixture_Replayer.
14. WHERE the Video_Source is the camera, WHEN the Move_Detector of the Fixture_Recorder produces the Calibration_Profile on a Pose_Frame, THE Fixture_Recorder SHALL end the Neutral_Segment with that Pose_Frame, prompt the developer to perform the move, and record each following Pose_Frame as part of the move period.
15. WHEN a recording is saved, THE Fixture_Recorder SHALL write the Neutral_Segment end marker into the Fixture as the number of Pose_Frames in the Neutral_Segment, so that the marker identifies the first Pose_Frame of the move period: WHERE the Video_Source is the camera, the number of Pose_Frames recorded up to and including the Pose_Frame that produced the Calibration_Profile; WHERE the Video_Source is a video file, the number of held Pose_Frames.
16. IF the developer stops a recording before the move period has any Pose_Frame, THEN THE Fixture_Recorder SHALL refuse to save the Fixture and show an error message.
17. WHERE the Video_Source is the camera, WHEN the developer starts a recording, THE Fixture_Recorder SHALL show a countdown before the neutral period, with a length in whole seconds taken from an editable field whose default is 10, and SHALL neither record nor feed to calibration any Pose_Frame received during the countdown.
18. IF the Move_Detector of the Fixture_Recorder emits a calibration-failed event during the neutral period, THEN THE Fixture_Recorder SHALL stop the recording, save nothing, and show the message "Stand still with your whole body in view, then try again."
19. WHERE the Video_Source is the camera, THE Fixture_Recorder SHALL provide a "Record for (s)" field, with a default of 30, and WHEN the move period reaches that length, measured from the timestamp of the first Pose_Frame of the move period, THE Fixture_Recorder SHALL stop the recording by itself and offer the Fixture under criterion 5.
20. THE Fixture_Recorder SHALL provide a "Start camera" button that starts the Pose_Adapter and shows the camera feed with the detected Landmarks drawn on top, a "Stop camera" button that stops the Pose_Adapter, and SHALL keep the camera and the model running between recordings until the developer presses "Stop camera".
21. WHERE the Video_Source is the camera, THE Fixture_Recorder SHALL mirror the camera feed and the drawn Landmarks for display only, SHALL leave the Pose_Frame data unmirrored, and SHALL show the preview from the stream of the Pose_Adapter without requesting a second webcam stream.
22. THE Fixture_Recorder SHALL show the prompt and the countdown in text large enough to read from 3 m.
23. WHERE the Video_Source is the camera, THE Fixture_Recorder SHALL play short beeps generated with the Web Audio API, using no audio file and making no network request: one beep per second during the last 3 seconds of the countdown, a high beep when the move period starts, and a double beep when the recording stops.
24. WHEN the Fixture_Recorder builds a Fixture for saving, THE Fixture_Recorder SHALL include the Pose_Frames of the Neutral_Segment and the move period only, and SHALL include no Pose_Frame of the countdown.
25. WHILE the countdown, the neutral period or the move period is running, THE Fixture_Recorder SHALL display the Move_Id, the Play_Mode and the expected result of the recording (the expected rep count for a rep move, or hold complete or hold broken for a hold pose) in text large enough to read from 3 m.
26. WHEN the developer starts a recording, THE Fixture_Recorder SHALL copy the Recording_Labels into a snapshot, SHALL use that snapshot for the whole recording, and SHALL ignore any later change to the label inputs until the recording ends.
27. WHEN a recording ends with a Fixture offered for download, THE Fixture_Recorder SHALL display the snapshotted Recording_Labels next to the download.
28. WHEN a recording ends with a Fixture offered for download, THE Fixture_Recorder SHALL reset the Move_Id selector, the expected-result inputs, the side selector, the Support_Aid checkbox, the Hold_Target field and the notes field to unselected or empty, after displaying the snapshot of criterion 27, so that a later recording cannot reuse the previous labels without a new choice. The Play_Mode selector keeps standing, because seated mode is deferred.
29. WHERE the developer enters text in the optional notes field of at most 500 characters, THE Fixture_Recorder SHALL write that text into the Fixture as its notes, and WHERE the notes field is empty or only whitespace, THE Fixture_Recorder SHALL omit the notes from the Fixture. IF the notes exceed 500 characters, THEN THE Fixture_Recorder SHALL refuse to start the recording and show an error message. THE Fixture_Recorder SHALL treat notes as free text and not as an identity, and its privacy reminder SHALL tell the developer not to put names in notes.
30. WHERE the selected Move_Id is a sided hold (virabhadrasana-ii or vrikshasana) and the Play_Mode is standing, THE Fixture_Recorder SHALL show a side selector and a Support_Aid checkbox, and SHALL write the chosen side and the Support_Aid value into the replay block of the Fixture. IF the side is not selected, THEN THE Fixture_Recorder SHALL refuse to start the recording and show an error message naming the side.
31. WHERE the selected Move_Id is a hold pose, THE Fixture_Recorder SHALL show an optional Hold_Target field in milliseconds and editable expected counts of hold-complete and hold-broken events, defaulting to 1 and 0 for complete and 0 and 1 for broken, and SHALL write a Hold_Target given by the developer into the replay block as targetMs. IF the Hold_Target is given and is not a whole number of at least 1000, THEN THE Fixture_Recorder SHALL refuse to start the recording and show an error message naming the Hold_Target.
32. WHERE the selected Move_Id is ashva-vadivu, kalari-leg-swing or side-dodge, THE Fixture_Recorder SHALL show optional expected rep counts for the left and the right side, and SHALL write them into the expected outcome as per-side counts WHEN both are given. IF the per-side counts do not add up to the expected rep count, THEN THE Fixture_Recorder SHALL refuse to start the recording and show an error message.
33. WHERE the developer labels a recording with an expected outcome of guidance, THE Fixture_Recorder SHALL require an ordered list of one or more guidance kinds and SHALL write that list into the expected outcome.
34. THE Fixture_Recorder SHALL provide a "Use video file" input as an alternative Video_Source to the camera, and WHEN the developer starts a recording with a chosen file, THE Pose_Adapter (or a sibling adapter that shares its detection code and output type) SHALL run pose detection on a video element playing that file and SHALL output the same Pose_Frame type, unmirrored, with numPoses 1 and running mode VIDEO.
35. WHERE the Video_Source is a video file, THE Fixture_Recorder SHALL process the clip deterministically by stepping through it at the Frame_Interval, seeking the video element to each media time and detecting on the settled frame, and SHALL take each Pose_Frame timestamp, in milliseconds and strictly increasing, from the media time of the clip and not from the wall clock, so that the Fixture does not depend on playback speed or machine load. IF a seek or a decode fails, THEN THE Fixture_Recorder SHALL stop the recording, save nothing and show the error.
36. WHERE the Video_Source is a video file, THE Fixture_Recorder SHALL provide optional "Start (s)" and "End (s)" fields, SHALL begin processing at the start time (default 0) and end at the end time (default the end of the clip), SHALL clamp an end time beyond the clip length to the clip length, and IF the start or end time is negative or not a number, the start time is not less than the end time, or the start time is not within the clip, THEN THE Fixture_Recorder SHALL refuse to start the recording and show an error message naming the field.
37. WHERE the Video_Source is a video file, THE Fixture_Recorder SHALL provide a "Hold first frame as neutral (s)" field with a default of 3, SHALL detect the frame at the start time once and feed that Pose_Frame repeatedly to its own Move_Detector, with strictly increasing synthetic timestamps at the Frame_Interval, for that many seconds as the neutral period, and SHALL then continue with the clip frames from the start time, with their timestamps offset to continue after the held ones (the offset applies to the recorded timestamps only, not to the media times), SHALL feed the held Pose_Frames to its own Move_Detector with the same calls as the Fixture_Replayer, SHALL record every held Pose_Frame as part of the Neutral_Segment, and SHALL end the Neutral_Segment with the last held Pose_Frame, so that the first clip frame is the first Pose_Frame of the move period and the Neutral_Segment end marker equals the number of held Pose_Frames (criterion 15).
38. WHERE the Video_Source is a video file, IF the hold time gives fewer Pose_Frames than the larger of the frames spanning `calibration.durationMs` and `calibration.minFrames`, THEN THE Fixture_Recorder SHALL refuse to start the recording and show an error message naming that minimum hold time.
39. WHERE the Video_Source is a video file, IF the Pose_Landmarker detects no person on the first frame, or the Move_Detector of the Fixture_Recorder produces no Calibration_Profile by the last held Pose_Frame, THEN THE Fixture_Recorder SHALL stop the recording, save nothing and show an error message that names the cause (no person on the first frame, or the calibration-failed message of criterion 18).
40. WHERE the Video_Source is a video file, THE Fixture_Recorder SHALL show no countdown and play no beeps, SHALL stop the recording by itself at the end time or the end of the clip and offer the Fixture under criterion 5, SHALL keep the Stop button working under the early-stop rules of criterion 16, SHALL show the clip with the detected Landmarks drawn on top without mirroring the video, and SHALL apply the labels, notes, side, Support_Aid, counts and label snapshot of criteria 25 to 33 unchanged.
41. WHERE the Video_Source is a video file, THE Fixture_Recorder SHALL read the file in the browser only, through an object URL that it revokes when the recording or the source ends, SHALL neither upload nor store the file, SHALL make no network request for it, and SHALL show a hint that notes of a clip-derived Fixture name the source as "Pexels video <id>" and never a person's name. THE raw clips SHALL be kept in `fixtures/video/`, which is git-ignored.
42. WHILE a recording is running, THE Fixture_Recorder SHALL keep the camera and the video file as mutually exclusive sources, and WHEN the developer chooses a video file while the camera is running, THE Fixture_Recorder SHALL stop the camera first and then load the file.

### Requirement 21: Fixture format

**User Story:** As a developer, I want a documented fixture format, so that recorded files can be reviewed, edited and replayed reliably.

#### Acceptance Criteria

1. THE Fixture_Serializer SHALL write a Fixture as JSON containing a format version, the Move_Id, the Play_Mode, the expected outcome, optional notes, the Neutral_Segment end marker, and an ordered list of Pose_Frames, each with its Image_Size, where the Neutral_Segment is the Pose_Frames before the marker and the move is the Pose_Frames from the marker onward. The Neutral_Segment contains the Pose_Frame that produced the Calibration_Profile. In a camera recording it ends with that Pose_Frame. In a video file recording it ends with the last held Pose_Frame.
2. THE Fixture_Parser SHALL read JSON text into a Fixture.
3. IF the JSON text is not valid JSON, THEN THE Fixture_Parser SHALL return an error describing the parse failure.
4. IF a Fixture is missing a required field, or contains a Pose_Frame that does not have 33 Image_Landmarks or that has an invalid Image_Size, THEN THE Fixture_Parser SHALL return an error naming the invalid field.
5. THE Fixture_Serializer SHALL round the landmark coordinates to the precision set in Threshold_Config or to a fixed number of decimal places documented with the format.
6. FOR ALL valid Fixtures, parsing the output of the Fixture_Serializer SHALL produce a Fixture equivalent to the original within the documented rounding precision (round-trip property).
7. THE Fixture_Serializer SHALL produce the same JSON text when given the same Fixture twice (idempotence).
8. THE Fixture format SHALL define no field for a person's name or identity, and THE repository SHALL contain no video, so that only landmark numbers are committed.
9. IF the Neutral_Segment end marker is missing, is not a whole number, or lies outside the range from 1 to the number of Pose_Frames, THEN THE Fixture_Parser SHALL return an error naming the marker field.
10. THE Fixture_Serializer SHALL write the notes of a Fixture only WHERE the notes are non-empty, and SHALL write the optional replay block with its optional side (left or right), Support_Aid value and Hold_Target in milliseconds only for the values that are present.
11. THE Fixture format SHALL allow the expected outcome of a rep Fixture to carry optional per-side rep counts for left and right whose sum equals the expected rep count.
12. IF a replay block or a per-side count is invalid (a side other than left or right, a Hold_Target that is not a whole number of at least 1000, a Support_Aid that is not a boolean, a count that is not a whole number from 0, or per-side counts whose sum differs from the expected rep count), THEN THE Fixture_Parser SHALL return an error naming the invalid field.

### Requirement 22: Fixture replay tests

**User Story:** As a developer, I want recorded fixtures replayed in tests with exact expectations, so that regressions in move detection fail the build.

#### Acceptance Criteria

1. THE Fixture_Replayer SHALL start Calibration, feed the Pose_Frames of the Neutral_Segment of a Fixture into the Move_Detector in order with the recorded timestamps until the Calibration_Profile exists (and SHALL skip any remaining Pose_Frames of a longer Neutral_Segment), and then feed each Pose_Frame of the move into the Move_Detector in order with the recorded timestamps.
2. WHEN a rep-move Fixture is replayed, THE Vitest suite SHALL assert that the number of rep-completed events equals the expected rep count in the Fixture exactly.
3. WHEN a hold-pose Fixture is replayed, THE Vitest suite SHALL assert that the final hold outcome equals the expected hold result in the Fixture, and SHALL assert the exact count of hold-complete and hold-broken events.
4. THE recorded Fixtures in `fixtures/poses/` SHALL be the acceptance tests for each Move_Id, with one acceptance test for each Fixture present.
5. WHEN no recorded Fixture exists yet for a Move_Id, for an incomplete or jittery rep movement, for the vrikshasana foot-on-knee case, or for a framing guidance kind, THE Vitest suite SHALL skip the corresponding acceptance test and print a message naming the missing Fixture, and SHALL NOT fail the run.
6. WHERE a recorded Fixture of an incomplete or jittery movement exists for a rep move, THE Vitest suite SHALL assert an expected rep count of 0 or a lower exact count.
7. WHERE a recorded Fixture for vrikshasana with the foot on the knee exists, THE Vitest suite SHALL assert that the expected hold result is not complete.
8. WHERE a recorded Fixture for a framing guidance kind exists, THE Vitest suite SHALL assert the expected guidance events.
9. THE Vitest suite SHALL run without a webcam, a browser or network access.
10. IF a Fixture file fails to parse, THEN THE Vitest suite SHALL fail the test with an error naming the file.
11. THE Vitest suite MAY use Synthetic_Sequences in unit tests of the Move_Detector, the Rep_Counter, the Hold_Tracker, the Smoother and the Framing_Checker, and SHALL NOT treat a Synthetic_Sequence as a replacement for a recorded Fixture as an acceptance test.
12. IF Calibration on the Neutral_Segment of a Fixture emits a calibration-failed event, THEN THE Vitest suite SHALL fail the test with an error naming the Fixture file.
13. WHERE a hold Fixture has a replay block, THE Fixture_Replayer SHALL pass its side, Support_Aid value and Hold_Target to startHold.
14. WHERE the expected outcome of a rep Fixture has per-side counts, THE Vitest suite SHALL assert that the number of rep-completed events with side left and with side right each equals its expected per-side count exactly.

### Requirement 23: Property-based tests

**User Story:** As a developer, I want invariants tested over many generated inputs, so that edge cases in the geometry and state machines are caught.

#### Acceptance Criteria

1. THE Vitest suite SHALL include a property-based test that, for all generated Landmark triples with non-zero arm length, the Angle_Calculator returns a value between 0 and 180 inclusive.
2. THE Vitest suite SHALL include a property-based test that, for all generated Landmark triples, the Angle_Calculator result for (a, b, c) equals the result for (c, b, a).
3. THE Vitest suite SHALL include a property-based test that, starting from a generated Calibration_Profile passed directly into the Move_Detector under criterion 13 of Requirement 16, for all generated Pose_Frame sequences, the number of rep-completed events is less than or equal to the number of full Rep_Cycles in the sequence, and THE test SHALL assert that at least one rep-completed event is emitted across the generated cases.
4. THE Vitest suite SHALL include a property-based test that, for all generated angle sequences that stay between the enter and exit thresholds, the Rep_Counter emits zero rep-completed events.
5. THE Vitest suite SHALL include a property-based test that, for all generated angle sequences with jitter smaller than the Hysteresis margin around a threshold, the Rep_Counter emits no more events than the same sequence without jitter.
6. THE Vitest suite SHALL include a property-based test that, for all generated Pose_Frame sequences containing an invalid pose shape longer than the Grace_Period, the Hold_Timer is 0 after the hold-broken event.
7. THE Vitest suite SHALL include a property-based test that, starting from a generated Calibration_Profile passed directly into the Move_Detector under criterion 13 of Requirement 16, for all generated sequences, a hold-complete event is emitted only when the accumulated valid time reaches the Hold_Target, and THE test SHALL assert that at least one hold-complete event is emitted across the generated cases.
8. THE Vitest suite SHALL include a property-based test that, for all generated Fixtures, the Fixture_Serializer and Fixture_Parser satisfy the round-trip property.
9. THE Vitest suite SHALL include a property-based test that, starting from a generated Calibration_Profile passed directly into the Move_Detector under criterion 13 of Requirement 16, for all generated Pose_Frame sequences, the Move_Detector emits no event with a timestamp earlier than the timestamp of an earlier event, and THE test SHALL assert that at least one event is emitted across the generated cases.
10. THE Vitest suite SHALL include a property-based test that, for all generated Calibration_Profiles, every applied threshold requires a movement no deeper than its default value in Threshold_Config.
11. THE Vitest suite SHALL run each property-based test with at least 100 generated cases and a fixed, logged seed so that failures can be reproduced.
12. THE Vitest suite SHALL include a property-based test that, for all generated Threshold_Config overrides with valid ranges, the Move_Detector accepts the configuration.
13. THE Vitest suite SHALL include a property-based test that, for all generated Image_Sizes and uniform scalings of a body pose, the torso shift and the hip rise in Shoulder_Width_Units are unchanged.
14. THE Vitest suite SHALL include a property-based test that, starting from a generated Calibration_Profile passed directly into the Move_Detector under criterion 13 of Requirement 16 (with the neutral torso centre and neutral shoulder midpoint x values replaced with 1 - x for the mirrored run), for all generated Pose_Frame sequences, replacing every Image_Landmark x with 1 - x and negating every World_Landmark x, keeping the Landmark names, produces the same events with the same Anatomical_Side labels, and THE test generator SHALL keep every generated value at least 1e-6, in the unit of that threshold, away from every threshold in Threshold_Config, so that floating-point error cannot flip an event, and THE test SHALL assert that at least one event is emitted across the generated cases.
15. THE Vitest suite SHALL include a property-based test that, for all generated One Euro filter inputs, the Smoother output stays within the minimum and maximum of the inputs received.
16. THE Vitest suite SHALL include a property-based test that, for all generated neutral-stance Pose_Frame sequences, Calibration produces a Calibration_Profile that passes the validation of criteria 13 and 14 of Requirement 16, and THE test SHALL assert that at least one valid Calibration_Profile is produced across the generated cases.

### Requirement 24: Project scaffold

**User Story:** As a developer, I want a pinned, reproducible project setup, so that every contributor and the CI build get identical tooling.

#### Acceptance Criteria

1. THE Project_Scaffold SHALL provide a Vite project with TypeScript in strict mode, Vitest, ESLint and fast-check.
2. THE Project_Scaffold SHALL pin every dependency in `package.json` to an exact version with no `^` or `~` prefix, and SHALL commit the lockfile.
3. THE Project_Scaffold SHALL pin these versions, which were the latest releases that satisfy each other's peer ranges when this spec was written: `vite` 8.3.8, `typescript` 6.0.3, `vitest` 5.1.1, `eslint` 10.15.0, `@eslint/js` 10.0.1, `typescript-eslint` 8.73.0, `fast-check` 4.11.0, `@mediapipe/tasks-vision` 1.2.3, and `@types/node` 24.19.2.
4. THE Project_Scaffold SHALL use `typescript` 6.0.3 instead of the newer 7.0.2, because `typescript-eslint` 8.73.0 accepts only TypeScript versions below 6.1.0.
5. THE Project_Scaffold SHALL provide `package.json` scripts named `dev`, `build`, `typecheck`, `lint` and `test`, where `test` runs Vitest once without watch mode.
14. THE Project_Scaffold SHALL provide a `package.json` script named `copy-mediapipe-wasm` that copies the WASM files from the pinned `@mediapipe/tasks-vision` package into `public/mediapipe/wasm/`, and SHALL define `predev` and `prebuild` scripts that run `copy-mediapipe-wasm`, so that the copy runs automatically before `dev` and `build`.
6. THE Project_Scaffold SHALL set `strict` to true in `tsconfig.json`.
7. THE Project_Scaffold SHALL configure ESLint to report an error WHEN a file in `src/detector/` imports from `src/pose/`, `src/game/` or `src/ui/`, or imports Phaser or MediaPipe modules.
13. THE Project_Scaffold SHALL provide `src/detector/` with its own `tsconfig.json` whose `lib` option contains no "DOM" entry, and THE `typecheck` script SHALL include that tsconfig, so that typecheck fails on any DOM use in `src/detector/`, because ESLint import rules cannot see DOM use (the DOM is provided as globals, not imports).
8. THE Project_Scaffold SHALL configure Vitest to run in a Node environment, so that tests need no browser.
9. THE Project_Scaffold SHALL keep `fixtures/video/` and `public/mediapipe/wasm/` listed in `.gitignore` and SHALL keep `.kiro/` out of `.gitignore`.
10. THE Project_Scaffold SHALL contain no analytics, no CDN reference and no third-party network request.
11. THE Project_Scaffold SHALL build the production site from `index.html` as its only input.
12. THE Project_Scaffold SHALL declare the Node versions supported by the pinned tools in the `engines` field of `package.json`.

### Requirement 25: Minimal pose adapter

**User Story:** As a developer, I want a small browser adapter that turns the webcam into Pose_Frames, so that the game and the Fixture_Recorder share one source of pose data.

#### Acceptance Criteria

1. THE Pose_Adapter SHALL live in `src/pose/` and SHALL be the only module that imports `@mediapipe/tasks-vision`.
2. THE Pose_Adapter SHALL load the MediaPipe WASM files from `public/mediapipe/wasm/` and the `pose_landmarker_full.task` model from `public/mediapipe/`, using paths relative to the site base URL.
3. THE Pose_Adapter SHALL make no network request other than loading its own static files, and SHALL use no CDN.
4. WHEN the caller starts the Pose_Adapter, THE Pose_Adapter SHALL request the webcam, load the model and begin emitting Pose_Frames.
5. THE Pose_Adapter SHALL request the webcam only after an explicit start call from the caller.
6. WHEN the Pose Landmarker detects a person in a video frame, THE Pose_Adapter SHALL output one Pose_Frame containing the 33 Image_Landmarks, the 33 World_Landmarks, the Image_Size of the video frame and a timestamp in milliseconds that increases with each Pose_Frame.
7. THE Pose_Adapter SHALL track one person only, and SHALL output the landmarks of that person.
8. THE Pose_Adapter SHALL output Image_Landmarks and World_Landmarks unmirrored and with the model's own Anatomical_Side naming, so that the UI alone decides whether to mirror the video.
9. WHEN the Pose Landmarker detects no person in a video frame, THE Pose_Adapter SHALL output no Pose_Frame for that video frame.
10. IF the webcam permission is denied, THEN THE Pose_Adapter SHALL report an error of kind camera-denied.
11. IF the WASM files or the model fail to load, THEN THE Pose_Adapter SHALL report an error of kind model-load-failed that names the failing file.
12. WHEN the caller stops the Pose_Adapter, THE Pose_Adapter SHALL stop all webcam tracks and release the Pose Landmarker.
13. THE Pose_Adapter SHALL store no Landmarks, no video and no images, and SHALL transmit none.
14. THE Pose_Adapter SHALL import the Pose_Frame type from `src/detector/`, and THE Move_Detector SHALL NOT import from the Pose_Adapter.
15. THE Pose_Adapter SHALL try the GPU delegate first, and IF the GPU delegate fails to start, THEN THE Pose_Adapter SHALL retry once with the CPU delegate.
16. WHEN `dev` or `build` starts, THE `copy-mediapipe-wasm` script of Requirement 24 SHALL run automatically as `predev` or `prebuild`, so that the WASM files in `public/mediapipe/wasm/` always match the version of the pinned `@mediapipe/tasks-vision` package, because a version mismatch breaks loading.
17. THE repository SHALL contain the `pose_landmarker_full.task` model committed in `public/mediapipe/`.
18. THE repository SHALL record the source URL and the licence of the `pose_landmarker_full.task` model in `public/mediapipe/README.md`, and SHALL commit that file.
19. THE repository SHALL NOT commit the WASM files in `public/mediapipe/wasm/`, and `.gitignore` SHALL list `public/mediapipe/wasm/` while never listing `.kiro/`.
20. WHEN the CI workflow or a later deployment workflow builds the site, THE workflow SHALL run the `build` script so that `prebuild` copies the WASM files from the pinned package, and SHALL NOT depend on committed WASM files.
21. THE Pose_Adapter SHALL expose the video element or the media stream that it already uses, so that a caller can show a camera preview without requesting a second webcam stream, and SHALL allow the caller to start and stop the camera and the Pose Landmarker independently of any recording, so that the Fixture_Recorder can keep them running between recordings.

### Requirement 26: Position measurement and aspect ratio

**User Story:** As a developer, I want every position measured the same way, so that the detector gives the same result at any camera distance, resolution and aspect ratio.

#### Acceptance Criteria

1. THE Move_Detector SHALL measure every position and every distance between Landmarks in Image_Landmarks, and SHALL NOT use World_Landmarks for any position or distance.
2. THE Move_Detector SHALL convert Image_Landmarks to Aspect_Corrected_Space using the Image_Size of the Pose_Frame before computing any distance or Joint_Angle from Image_Landmarks.
3. THE Move_Detector SHALL express every distance and every displacement from the Calibration_Profile in Shoulder_Width_Units.
4. THE Move_Detector SHALL measure the side-dodge torso centre, the hip rise for the no-jump check, the Shoulder_Drop and the Shoulder_Shift relative to the Neutral_Stance values in the Calibration_Profile.
5. IF the shoulder width in Aspect_Corrected_Space is less than the minimum shoulder width in Threshold_Config, THEN THE Move_Detector SHALL treat position measurements as unavailable for that Pose_Frame.
6. WHILE no Calibration_Profile exists, THE Move_Detector SHALL emit no rep or hold events for any move.
7. FOR ALL Pose_Frames, THE Move_Detector SHALL produce the same position measurements when the Image_Landmarks are scaled uniformly about the image centre and the Image_Size is changed to keep the same pixel geometry.

### Requirement 27: Anatomical sides in events

**User Story:** As a game developer, I want every left and right in an event to mean the player's own side, so that prompts like "now the other side" are correct whether or not the video is mirrored.

#### Acceptance Criteria

1. THE Move_Detector SHALL label every side in every event with the Anatomical_Side of the Landmark that caused the event.
2. THE Move_Detector SHALL derive the direction of a side-dodge as left WHEN the torso centre shifts along the direction from the right shoulder to the left shoulder Landmark, and as right WHEN the torso centre shifts in the opposite direction.
3. THE Move_Detector SHALL produce the same Anatomical_Side labels whether or not the UI mirrors the video.
4. THE Move_Detector SHALL include the Anatomical_Side as the values left or right in the event data, and no display text.
