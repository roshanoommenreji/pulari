# Requirements Document

## Introduction

Game_Session is the playable Pulari routine: title, safety and privacy notice, mode choice (Camera or Keyboard), camera setup and calibration, the Kalari, Yoga and Breath phases, and the dawn screen with a daily streak. It wraps the existing move detector in `src/detector/` (which only counts reps and holds) with a game layer that owns the routine, targets, sides, order, story and timing. Camera mode is hands-free: the player stands about 2 m from the screen and cannot click between moves, so every step after the camera starts advances on its own countdown, while buttons and keys still work. Keyboard mode plays the same routine without a camera.

These requirements are derived from `design.md` in the same folder. Section names in "Design reference" lines point to headings in that document. Every acceptance criterion ends with a tag naming how it is tested: `[unit]`, `[property]`, `[build]` or `[manual]` (checked by hand in a browser). The "Requirements to tests" table at the end summarises the tags.

Analysis note: the Analyze Requirements step was done by hand (careful reading of this document against `design.md` and the steering files), because the interactive tool was interrupted. Every question found and its answer are listed in the "Analysis decisions" section of `design.md`. Criteria added or reworded by that analysis keep their numbers (new criteria are appended at the end of each requirement). The open decisions were answered by the user: the wording W texts keep the written defaults (criteria 1.10, 4.3, 4.8, 4.10 and 17.7), and a Stop control is added (Requirement 27, which replaces the earlier default of criterion 13.7). No decision is pending.

Out of scope: seated mode, floor poses, jumping, accounts, backend, analytics, final art and sound (a later `haunted-ui-and-audio` spec replaces the placeholders), and any change to `src/detector/`.

## Glossary

- **Game_Session**: The whole feature: the session logic, the Phaser scene, the HTML overlays and the dev tools.
- **Session_Machine**: The pure state machine in `src/session/` that holds `SessionState` and applies `SessionInput` at a given `nowMs`. It holds no real timers; every timed step is a deadline timestamp evaluated on a tick input.
- **Session_Controller**: The `src/game/` component that owns the Move_Detector, the Pose_Source and the input source, reads one injected clock and publishes the Render_State.
- **Render_State**: The pure type in `src/session/renderState.ts` that both `src/game` and `src/ui` read. It is produced from `SessionState` by a pure function.
- **View_Model_Function**: The pure function `toViewModel` in `src/session/viewModel.ts` that turns a Render_State into the visible screen, texts, buttons and countdowns.
- **Overlay_Layer**: The thin DOM layer in `src/ui/` that copies the view model into HTML elements and forwards clicks and keys.
- **Scene**: The single Phaser scene in `src/game/` that draws the story from the Render_State.
- **Move_Detector**: The existing `MoveDetector` in `src/detector/`. It counts reps and holds and emits guidance; it does not own targets or sides.
- **Pose_Source**: A producer of pose frames: the camera adapter, or the dev-only fixture replay source.
- **KeyboardInputSource**: The `src/game/` input source that turns key events into session inputs in Keyboard_Mode and after a camera loss.
- **Camera_Mode**: Play with the webcam and the Move_Detector.
- **Keyboard_Mode**: Play with Space, S, Enter, G and C and no camera.
- **Routine**: The fixed, ordered table of nine moves and the Breath item, with targets and weights.
- **Move**: One of the nine detector-backed items of the Routine.
- **Intro_Card**: The screen shown before each Move with its name, instruction line, target line with the countdown on the same row, gentler line and buttons, in that order.
- **Gentler_Mode**: A session flag, set by the player, that lowers the targets (fewer reps, shorter holds). It never changes what the Move_Detector counts.
- **Support_Aid**: The chair or wall declaration, passed to the Move_Detector as `supportAid`, used only for Virabhadrasana II and Vrikshasana.
- **Prompted_Side**: The side the game currently asks for in a sided Move. It starts as left.
- **Gating_Guidance**: A detector guidance of kind `body-not-in-view`, `too-close` or `low-visibility`.
- **Skip_Offer**: The message "No rush." with the countdown "Moving on in N s" and the buttons "Gentler" and "Skip", shown after 45 s without progress.
- **Auto_Skip**: The skip that happens by itself when the Skip_Offer countdown ends.
- **Progress_Event**: A counted rep, a hold-progress report, a hold-complete or a completed side.
- **Sun_Progress**: The pure function from credited weight to a number from 0 to 1 that drives the sun height.
- **Streak_Logic**: The pure functions in `src/session/streak.ts` that record and validate the streak.
- **Streak_Record**: The stored value `{version: 1, lastCompletedDate, currentStreak}`.
- **Dev_Tools**: The code in `src/dev/` (fixture capture, fixture replay), reachable only when `import.meta.env.DEV` is true.
- **Capture_Label**: The `expected` value and `notes` text written into a captured fixture.
- **Production_Build**: The output of `vite build`.
- **Build_Test**: The automated test that builds the production bundle into a temporary folder and greps it for the dev marker string.
- **Input_Guard**: The 400 ms (`INPUT_GUARD_MS`) window after a screen or Move change in which repeated player inputs are ignored.
- **Weight**: The Routine's per-item contribution to Sun_Progress. The total is 26.
- **Stop_Control**: The "Stop" button and the Esc key. Both produce the session input `stop`.
- **Stopped_Notice**: The session flag `stoppedNotice`. While it is true, the title screen shows the text `REST_WELL`, "Rest well. Come back when you're ready."
- **Stop_Screens**: The screens and steps on which Stop_Control is available: notice, mode choice, camera setup, framing, calibrating, every Move step (intro, get-ready, recalibrating, playing, hinted, offer) and breath. The title and dawn screens are not Stop_Screens.
- **Compact_Step**: A Move step other than the intro: get-ready, recalibrating, playing, hinted and offer.
- **Compact_Band**: The viewport rectangle that holds the overlay during a Compact_Step: 2% to 98% of the viewport width and 60% to 98% of the viewport height (the top edge was 61%; changed to 60% by the haunted-ui-and-audio spec, which owns the change, see Requirement 24, criterion 11). Its inner width is its width minus its horizontal padding.
- **Left_Panel**: The panel anchored at the bottom left of the Compact_Band during a Compact_Step. It is only as big as its text, at most 64% of the Compact_Band's inner width, and holds the move name (short name), one side line and the buttons.
- **Right_Panel**: The panel anchored at the bottom right of the Compact_Band during a Compact_Step. It is only as big as its text, at most 34% of the Compact_Band's inner width, and holds the count and the bar. It never overlaps the Left_Panel.
- **Intro_Card_Region**: The viewport rectangle that holds the Intro_Card: 2% to 98% of the viewport width and at most 18% to 98% of the viewport height, anchored to the bottom, only as tall as its text.
- **Figure_Reserve**: The rightmost 26% of the Intro_Card_Region's inner width beside the instruction line and the gentler line, kept free for the move figure of the haunted-ui-and-audio spec.
- **Sun_Path**: The logical-canvas rectangle that the sun disc sweeps through from sun height 0 to 1 (centre y from 525 to 230 in the 1920 by 1080 logical scene), defined in `src/game/assets/storyMath.ts`. The sun has no text label.
- **Ghost_Boxes**: The three logical-canvas rectangles that hold each ghost shape, derived from the ghost centres (420, 300), (960, 260) and (1500, 300) and the placeholder sizes in `src/game/assets/placeholders.ts`, defined in `src/game/assets/storyMath.ts`. The ghosts have no text label.

## Requirements

### Requirement 1: Session flow and screens

**User Story:** As a player, I want one clear path from the title to the dawn screen, so that I always know what comes next.

**Design reference:** Session State Machine (top-level diagram); Render-State, View Model and Overlay Screens; Analysis decisions.

#### Acceptance Criteria

1. WHEN the player starts a session, THE Session_Machine SHALL pass through the phases in this order: title, notice, mode choice, then (Camera_Mode only) camera setup, framing and calibrating, then Kalari, Yoga, Breath and dawn. [unit]
2. WHEN the last Kalari Move is done or skipped, THE Session_Machine SHALL enter the Yoga phase, and WHEN the last Yoga Move is done or skipped, THE Session_Machine SHALL enter the Breath phase. [unit]
3. WHEN the player presses Continue on the dawn screen, THE Session_Machine SHALL return to the title screen. [unit]
4. THE View_Model_Function SHALL produce exactly one visible screen for every Render_State. [unit]
5. THE Overlay_Layer SHALL render every interactive control as an HTML `button` element. [manual]
6. FOR ALL sequences of complete and skip inputs that resolve every Move and the Breath item exactly once, THE Session_Machine SHALL reach the dawn state (Property 1). [property]
7. IF the Session_Machine receives an input that is not valid in its current state, THEN THE Session_Machine SHALL ignore it and leave the state unchanged. [unit]
8. WHEN the Session_Machine changes screen or Move, THE Session_Machine SHALL ignore the inputs `startSession`, `acknowledgeNotice`, `moveReady`, `skip` and `continueToTitle` for the next 400 ms (the Input_Guard), so that one press that arrives twice (key repeat, or a key and a button) acts once. [unit]
9. WHEN the player presses Continue on the dawn screen, THE Session_Machine SHALL start the next session from a fresh state: Gentler_Mode off, Support_Aid off, credited Weight 0, calibration failure count 0 and no mode chosen, and THE Session_Controller SHALL stop the Pose_Source. [unit]
10. WHEN the title screen is shown, THE View_Model_Function SHALL show the headline "Pulari" and one button labelled "Begin". Decided (wording W): default kept. [unit]
11. WHEN the player presses the "Begin" button or the Enter key on the title screen, THE Session_Machine SHALL move to the notice screen. [unit]

### Requirement 2: Safety and privacy notice

**User Story:** As a player, I want to be told about safety and privacy before anything starts, so that I can decide whether to continue.

**Design reference:** Session State Machine (`Notice`); Render-State, View Model and Overlay Screens (Notice); Open Issues A14.

#### Acceptance Criteria

1. WHEN the notice screen is shown, THE View_Model_Function SHALL include the line "Not medical advice. Stop if anything hurts." [unit]
2. WHEN the notice screen is shown, THE View_Model_Function SHALL include the line "Pose tracking runs on this device. No video leaves your browser." Reason: the user's brief gives this exact text. [unit]
3. WHEN the notice screen is shown, THE View_Model_Function SHALL include the line "Your streak is saved only in this browser." [unit]
4. WHEN the notice screen is shown, THE View_Model_Function SHALL include the line "Every move has a gentler option, and you can skip any move at any time. The sun still rises." [unit]

   _Reason (user decision after the first 10.2 attempt): the phrase "The sun still rises." was removed from the nine Intro_Card gentler lines (Requirement 9, criteria 11 and 12) because Skip is on the same card, and it moves to the notice's gentler line, which is the only gentler line of the notice. The notice is a centred card with room; the overflow test of Requirement 24, criterion 15 checks the longer line._
5. WHEN the notice screen is shown, THE View_Model_Function SHALL provide one button labelled "I understand". [unit]
6. THE Session_Machine SHALL show the notice screen at the start of every session, before the mode choice and before any camera permission request. [unit]
7. WHEN the player presses the "I understand" button or the Enter key, THE Session_Machine SHALL move from the notice screen to the mode choice. [unit]

### Requirement 3: Mode choice

**User Story:** As a player, I want to choose between camera and keyboard play, so that I can play in a small room, without a camera, or for a demonstration.

**Design reference:** Session State Machine (`ModeChoice`); Input Abstraction and Keyboard Mode.

#### Acceptance Criteria

1. WHEN the mode choice screen is shown, THE View_Model_Function SHALL provide the buttons "Play with camera" and "Play with keyboard". [unit]
2. WHEN the player chooses Camera_Mode, THE Session_Machine SHALL enter camera setup. [unit]
3. WHEN the player chooses Keyboard_Mode, THE Session_Machine SHALL enter the first Kalari Move without camera setup, framing or calibration. [unit]
4. WHEN the mode choice screen is shown after a camera failure or three failed calibrations, THE View_Model_Function SHALL mark the "Play with keyboard" button as emphasised. [unit]
5. WHEN the player returns to the mode choice screen, THE Session_Machine SHALL reset the calibration failure count to 0. [unit]
6. WHEN the player chooses Camera_Mode again after a camera failure, THE Session_Controller SHALL request the camera anew. [unit]

### Requirement 4: Camera permission and failure fallback

**User Story:** As a player without a working camera, I want the game to offer the keyboard, so that I can still play.

**Design reference:** Pose Source Abstraction and Lifecycle; Error Handling.

#### Acceptance Criteria

1. WHEN the player chooses Camera_Mode, THE Session_Controller SHALL request the camera only after the notice has been acknowledged. [unit]
2. IF the camera permission is denied, THEN THE View_Model_Function SHALL show "No camera access. You can still play with the keyboard." on the mode choice screen. [unit]
3. IF the pose model fails to load, THEN THE Session_Machine SHALL return to the mode choice with the keyboard offered, THE View_Model_Function SHALL show "The camera could not start. You can still play with the keyboard." and THE View_Model_Function SHALL NOT show the failing file name. Decided (wording W): default kept. [unit]
4. IF the camera is lost during a Move, THEN THE Session_Controller SHALL keep the session state and switch to keyboard input, and THE Session_Machine SHALL continue the current Move as follows: an Intro_Card stays until its deadline and then goes to the playing step as in Keyboard_Mode; the get-ready and recalibrating steps go to the playing step at once; the playing, hinted and offer steps stay as they are; and the held time already earned for a hold side becomes the starting value of the keyboard hold. [unit]
5. WHEN the session leaves Camera_Mode or ends, THE Session_Controller SHALL stop the Pose_Source. [unit]
6. THE Game_Session SHALL make no network request other than loading its own static files, including the self-hosted MediaPipe files. [manual]
7. IF the camera fails or is lost during camera setup, framing or initial calibration, THEN THE Session_Machine SHALL return to the mode choice with the keyboard offered and THE Session_Controller SHALL stop the Pose_Source. [unit]
8. WHEN the camera is lost during a Move, THE Session_Machine SHALL keep every count, every held time and the credited Weight, and THE View_Model_Function SHALL show the hint "The camera stopped. You can keep going with the keyboard." Decided (wording W): default kept. [unit]
9. WHEN the video track of the camera ends, THE Pose_Source SHALL report the camera as lost through its error callback. [unit]
10. WHILE the camera permission is pending or the camera is starting, THE View_Model_Function SHALL show the camera setup screen with the line "Starting the camera..." and a "Play with keyboard" button. Decided (wording W): default kept. [unit]
11. IF the camera is lost before the routine starts (criterion 7), THEN THE View_Model_Function SHALL show "The camera stopped. You can keep going with the keyboard." with the keyboard offer, and SHALL NOT reuse the criterion 3 line, which describes a camera that could not start. [unit]
12. WHEN the camera is lost during a Move (criterion 8), THE Session_Machine SHALL set a camera-stopped notice, and WHILE the notice is set THE View_Model_Function SHALL show the hint of criterion 8 on every step of every Move (intro, get-ready, recalibrating, playing, hinted and offer). The hint SHALL rank below a detector guidance hint and above the "last position" hint. A camera loss when the session is already in Keyboard_Mode SHALL set no notice. On the offer step only, the "last position" hint is not shown (Requirement 24, criterion 21). [unit]
13. THE Session_Machine SHALL clear the camera-stopped notice when the next Move's Intro_Card starts, when Breath starts, when the dawn screen starts, on Continue, and on a fresh session, so that the hint stays visible until the player carries on to the next Move. THE View_Model_Function SHALL show no such hint in Breath or on the dawn screen. [unit]
14. WHILE the camera setup screen is shown, THE View_Model_Function SHALL show the line "Loading the pose tracker. The first time can take a minute." below the line of criterion 10. The text is given by the user and is used verbatim. [unit]

   _Reason (found in the 9.7 automated browser run): camera setup showed only "Starting the camera..." for 15 to 30 s on software rendering, and a first visit downloads about 24 MB of tracker files. A real computer should be faster, but the player needs to know that waiting is normal._

### Requirement 5: Framing check

**User Story:** As a player standing about 2 m from the camera, I want clear hands-free instructions to get my whole body in view, so that tracking works.

**Design reference:** Session State Machine (`Framing`); Detector Bridge (hint table).

#### Acceptance Criteria

1. WHEN the camera is ready, THE Session_Machine SHALL enter the framing step. [unit]
2. WHILE the detector reports a Gating_Guidance during framing or calibrating, THE View_Model_Function SHALL show the matching hint text from Requirement 14. [unit]
3. WHEN the body is in view, THE Session_Machine SHALL enter the calibrating step without any player input. [unit]
4. THE Session_Controller SHALL treat the body as in view when at least one pose frame has been processed and no Gating_Guidance is active, and THE Session_Machine SHALL set no time limit on the framing step. [unit]
5. WHILE the session is in camera setup, framing or calibrating, THE View_Model_Function SHALL provide a "Play with keyboard" button, and WHEN the player presses it THE Session_Machine SHALL enter the first Kalari Move in Keyboard_Mode and THE Session_Controller SHALL stop the Pose_Source. [unit]
6. WHILE the session is in framing or calibrating, THE Session_Machine SHALL keep the set of guidance kinds the detector reports as active (a guidance-shown input adds a kind, a guidance-cleared input removes it), and THE View_Model_Function SHALL show the hint of the first active kind in the order of Requirement 14, criterion 10. The set SHALL stay across the change from framing to calibrating, and SHALL be emptied when the session leaves framing and calibrating (for any reason). Breath and the dawn screen show no hint. [unit]
7. WHILE a Gating_Guidance is in the set of criterion 6 during framing, THE Session_Machine SHALL ignore the body-in-view input, so that the body counts as in view only when no Gating_Guidance is active (criterion 4). [unit]

### Requirement 6: Initial calibration

**User Story:** As a player, I want calibration to run and retry by itself, so that I do not have to walk to the keyboard.

**Design reference:** Session State Machine (Calibration sub-machine); Hands-free timers; Error Handling.

#### Acceptance Criteria

1. WHILE the session is calibrating, THE View_Model_Function SHALL show the line "Stand still with your arms at your sides." [unit]
2. WHEN the detector reports calibration-complete during initial calibration, THE Session_Machine SHALL enter the first Kalari Move and reset the failure count to 0. [unit]
3. WHEN initial calibration fails and the failure count is below 3, THE Session_Machine SHALL start calibration again after 3000 ms without any player input. [unit]
4. WHEN initial calibration fails for the third time, THE Session_Machine SHALL return to the mode choice with the keyboard offered and the text "We could not see your starting position. You can still play with the keyboard." [unit]
5. THE function `shouldOfferKeyboard` SHALL return false for failure counts 0, 1 and 2 and true for the count 3. [unit]
6. WHEN the keyboard offer is shown, THE Session_Machine SHALL wait for the player's choice and start no timer. [unit]
7. WHEN initial calibration fails and the failure count is below 3, THE View_Model_Function SHALL show no failure message and keep the line of criterion 1. [unit]

### Requirement 7: Phases and routine

**User Story:** As a player, I want a fixed, short routine in a sensible order, so that I know what to expect each morning.

**Design reference:** Routine Data; Detector Bridge → Per-side rep target mapping.

#### Acceptance Criteria

1. THE Routine SHALL contain these nine Moves in this fixed order: Gaja vadivu, Ashva vadivu, Gentle Kalari leg swing, Side dodge (Kalari phase), then Pranamasana, Hasta Uttanasana, Standing forward bend, Virabhadrasana II, Vrikshasana (Yoga phase), followed by the Breath item. [unit]
2. THE Routine SHALL set these normal targets: Gaja vadivu 5 reps; Ashva vadivu, Kalari leg swing and Side dodge 2 reps per side (4 in total); every hold 10 s; Virabhadrasana II and Vrikshasana one hold per side. [unit]
3. THE Routine SHALL set these Weights: 2 for each of the first seven Moves, 4 for each of Virabhadrasana II and Vrikshasana, and 4 for the Breath item, a total of 26. [unit]
4. WHEN a sided rep Move starts, THE Session_Machine SHALL set the Prompted_Side to left. [unit]
5. WHEN the left side of a sided rep Move reaches its per-side target, THE Session_Machine SHALL set the Prompted_Side to right, and THE View_Model_Function SHALL show the side line of Requirement 12, criterion 8 naming the right side ("Right side now (left L, right R)") and no separate side hint. [unit]
6. WHEN a rep arrives on a side that has not yet reached its per-side target, THE Session_Machine SHALL count it, whichever side is prompted. [unit]
7. WHEN a rep arrives on a side that has reached its per-side target, THE Session_Machine SHALL keep the raw count for display and add no progress for that rep. [unit]
8. WHEN both sides of a sided rep Move have reached their per-side targets, THE Session_Machine SHALL mark the Move done. [unit]
9. WHEN the left hold of Virabhadrasana II or Vrikshasana completes, THE Session_Controller SHALL start the right hold, and THE Session_Machine SHALL not accept a right hold before the left hold has completed. [unit]
10. FOR ALL valid input sequences on a sided Move, THE Session_Machine SHALL prompt the left side first, and for Virabhadrasana II and Vrikshasana SHALL never start the right hold before the left hold has completed (Property 3). [property]
11. THE Routine SHALL define the side of Vrikshasana as the standing leg and the side of Virabhadrasana II as the bent front knee, matching the Move_Detector. [unit]
12. WHEN the left hold of Virabhadrasana II or Vrikshasana completes, THE View_Model_Function SHALL show the side line of Requirement 12, criterion 8 naming the right side ("Right side now") and no separate side hint. [unit]

   _Reason (criteria 5 and 12 reworded, found in the 9.7 automated browser run): the old hints "Now the other side." and "Now the right side." appeared together with the line "Right side now", so the player saw the same instruction twice. The side prompt line stays because it is always shown and is derived from the Prompted_Side, so the screen has one source for the side._
13. WHEN a hold-complete input arrives for a hold side that has already completed, THE Session_Machine SHALL ignore it and credit no Weight a second time. [unit]

### Requirement 8: Gentler option and chair or wall support

**User Story:** As a beginner or older player, I want a gentler option that really makes the routine easier, so that I can finish without strain.

**Design reference:** Routine Data → Targets with the gentler option; Open Issues O2, O6, O8.

#### Acceptance Criteria

1. WHILE Gentler_Mode is on, THE Routine SHALL use these targets: Gaja vadivu 3 reps; Ashva vadivu, Kalari leg swing and Side dodge 1 rep per side (2 in total); every hold 5 s (`targetMs` 5000); the sided holds remain one hold per side. [unit]
2. THE Session_Controller SHALL pass `targetMs` explicitly to every `startHold` call, with the value 10000 or, in Gentler_Mode, 5000, except for the restart of 6 and 14, where it passes the remaining time. [unit]
3. FOR ALL Moves, THE Routine SHALL set the gentler targets at most equal to the normal targets, and every hold `targetMs` SHALL be a whole number of at least 1000 (Property 9, optional). [property]
4. WHEN the player chooses Gentler_Mode, THE Session_Machine SHALL apply it to the current Move and to every later Move of the same session. [unit]
5. WHEN the player chooses Gentler_Mode during a rep Move and the counts already reached meet the new target, THE Session_Machine SHALL mark the Move done. [unit]
6. WHEN the player chooses Gentler_Mode during a hold, THE Session_Machine SHALL keep the time already held for that side and SHALL complete that side if that time is at least the new target; otherwise THE Session_Controller SHALL restart that side's hold in the detector with `targetMs` equal to the new target minus the time already held (but at least 1000), and THE View_Model_Function SHALL show the held time as the kept time plus the detector's time. [unit]
7. THE Session_Machine SHALL NOT persist Gentler_Mode or Support_Aid beyond the current session, and a new session SHALL start with both off. [unit]
8. WHERE the Move is Virabhadrasana II or Vrikshasana, THE View_Model_Function SHALL offer the "Chair or wall" toggle. [unit]
9. WHEN the Move is any other Move, THE View_Model_Function SHALL offer no chair or wall toggle. [unit]
10. WHILE Support_Aid is on, THE Session_Controller SHALL pass `supportAid: true` to `startHold` for Virabhadrasana II and Vrikshasana only. [unit]
11. THE Session_Machine SHALL NOT turn Support_Aid on when the player chooses Gentler_Mode. [unit]
12. WHEN the player toggles the chair or wall control, THE Session_Machine SHALL keep the new value for the rest of the session. [unit]
13. WHEN Gentler_Mode is on, THE Session_Machine SHALL leave every Weight unchanged. [unit]
14. WHEN the player toggles Support_Aid during a balance hold, THE Session_Controller SHALL restart that side's hold in the detector with the new `supportAid` and with `targetMs` equal to the target minus the time already held (but at least 1000), keeping the held time as in criterion 6. [unit]
15. WHEN the player chooses Gentler_Mode while it is already on, THE Session_Machine SHALL leave the state unchanged. [unit]
16. THE View_Model_Function SHALL offer the "Chair or wall" toggle on the Intro_Card and on every playing, hinted and offer screen of Virabhadrasana II and Vrikshasana. [unit]

   _Reason (criteria 8 and 16 reworded, user decision after the first 10.2 attempt): the label was "Use a chair or wall"; the shorter label lets the four buttons (Gentler, Skip, Chair or wall, Stop) fit one row at 1366 by 768._

### Requirement 9: Per-move intro cards

**User Story:** As a player, I want each move explained in one honest sentence, so that what I do matches what the game counts.

**Design reference:** Routine Data → Intro card text; detector check table.

#### Acceptance Criteria

1. WHEN a Move starts, THE View_Model_Function SHALL show an Intro_Card with the Move's name, one instruction line, the target line with the countdown on the same row, one gentler line and the buttons, in that order. [unit]
2. THE Intro_Card for Ashva vadivu SHALL use the instruction line "Step forward into a short lunge: bend the front knee and keep the back leg long and nearly straight, then step back. Left foot forward first, then right." [unit]
3. THE Intro_Card for Gentle Kalari leg swing SHALL use the instruction line "Keep the leg straight and swing it forward to about knee height, then lower it. Left, then right." [unit]
4. THE Intro_Card for Side dodge SHALL use the instruction line "Step to one side so your hips and shoulders both move, then come back to the same spot." [unit]
5. THE Intro_Card for Standing forward bend SHALL use the instruction line "Fold forward until your hands reach your knees or lower; bend your knees as much as you like." [unit]
6. THE Intro_Card for Gaja vadivu SHALL use the instruction line "Clasp your hands and reach straight forward at shoulder height. Bend both knees into a squat, then stand tall again. Keep your arms the same on every rep." [unit]
7. THE Intro_Card for Pranamasana SHALL use the instruction line "Bring your palms together at your chest with your elbows bent, and hold. Breathe easily." [unit]
8. THE Intro_Card for Hasta Uttanasana SHALL use the instruction line "Reach both arms straight up overhead with your elbows straight, and hold." [unit]
9. THE Intro_Card for Virabhadrasana II SHALL use the instruction line "Step your feet wide and bend your front knee, keeping the back leg straight. Hold your arms straight out to the sides at shoulder height. Left knee forward first, then right." [unit]
10. THE Intro_Card for Vrikshasana SHALL use the instruction line "Rest the sole of one foot on your standing calf or inner thigh, never on the knee. A wall or chair is fine for balance. Stand on your left leg first, then your right." [unit]
11. THE Intro_Card for Vrikshasana SHALL use the gentler line "Rest your heel against your standing ankle with your toes on the floor. Hold for 5 seconds instead of 10, with a chair or wall for balance." [unit]
12. THE Intro_Card gentler lines for the other eight Moves SHALL be, in order: "Do fewer: 3 instead of 5."; "Do fewer: 1 on each side instead of 2. Rest a hand on a chair back for balance if you like."; "Do fewer: 1 on each side instead of 2. Rest a hand on a wall or chair for balance if you like."; "Do fewer: 1 each way instead of 2."; "Hold for 5 seconds instead of 10." (Pranamasana, Hasta Uttanasana and Standing forward bend); "Hold for 5 seconds instead of 10. Use a chair or wall for balance if you like." (Virabhadrasana II). [unit]

   _Reason (criteria 11 and 12 reworded, user decision after the first 10.2 attempt): the tail "Skip anytime; the sun still rises." is removed from all nine gentler lines because the Skip button is on the same card, and the card must fit the Intro_Card_Region (Requirement 24, criterion 12). The sentence "The sun still rises." moves to the notice (Requirement 2, criterion 4). No Intro_Card line promises that a smaller movement counts, so the denylist of criterion 13 is unchanged. The nine instruction lines (criteria 2 to 10) stay verbatim._
13. THE Game_Session SHALL NOT contain, in any Intro_Card text, in the hints for `keep-feet-grounded` and `foot-near-knee`, or in the side hints, a sentence that says a smaller movement counts. A unit test SHALL reject texts matching the denylist, as whole phrases, ignoring case: "still counts", "still count", "even a little", "even a small", "a small", "a little", "a bit", "only as", "as high as", "as far as", "as low as", "is enough", "any comfortable", "comfortable". The list is the union of the original 11 phrases and the extra patterns in the design, so the spec and `texts.test.ts` agree. The three framing hints of Requirement 14 (distance and light, not movement) are outside this test. [unit]
14. THE numbers quoted in the gentler lines (3 instead of 5, 1 on each side instead of 2, 1 each way instead of 2, 5 seconds instead of 10) SHALL equal the values returned by the Routine's `targetsFor` for Gentler_Mode on and off. [unit]
15. THE instruction line for each Move SHALL describe only conditions the Move_Detector counts, as listed in the design's detector check table. [manual]
16. THE Intro_Card text SHALL use the names Gaja vadivu, Ashva vadivu, Pranamasana, Virabhadrasana II and Vrikshasana as written in `culture.md`. [unit]
17. THE Intro_Card SHALL show the target line "5 reps" or "3 reps" (Gaja vadivu), "2 on each side" or "1 on each side" (the three sided rep Moves), "Hold 10 seconds" or "Hold 5 seconds" (the three unsided holds), and "Hold 10 seconds, left then right" or "Hold 5 seconds, left then right" (Virabhadrasana II and Vrikshasana), for Gentler_Mode off or on. [unit]

### Requirement 10: Hands-free advance

**User Story:** As a player standing 2 m from the screen, I want every step to advance by itself, so that I never have to walk to the keyboard during the routine.

**Design reference:** Overview; Session State Machine → Hands-free timers; Per-move sub-machine.

#### Acceptance Criteria

1. WHEN an Intro_Card is shown, THE Session_Machine SHALL set the intro deadline to 8000 ms after the card appeared and THE View_Model_Function SHALL show "Starting in N s", where N is the remaining time rounded up to whole seconds. [unit]
2. WHEN the intro deadline passes in Camera_Mode, THE Session_Machine SHALL move the Move to the get-ready step. [unit]
3. WHEN the intro deadline passes in Keyboard_Mode, THE Session_Machine SHALL move the Move to the playing step. [unit]
4. WHEN the player presses the "I'm ready" button or the Enter key before the deadline, THE Session_Machine SHALL leave the Intro_Card at once and ignore the old deadline. [unit]
5. WHILE a Gating_Guidance is active during an Intro_Card, THE Session_Machine SHALL keep the intro countdown running. [unit]
6. WHEN the get-ready step starts, THE View_Model_Function SHALL show "Get ready: stand still, arms at your sides" and THE Session_Machine SHALL move to recalibrating after 2500 ms. [unit]
7. WHEN a Move is done, THE Session_Machine SHALL show the next Item's Intro_Card without any player input. [unit]
8. WHEN no Progress_Event has occurred for 45000 ms of un-gated playing time, THE Session_Machine SHALL show the Skip_Offer with the headline "No rush.", the countdown "Moving on in 10 s" counting down in whole seconds, and the buttons "Gentler" and "Skip". The Skip_Offer SHALL show no Move name and no side line; the count and bar stay in the Right_Panel. WHILE one of the three hints allowed on the Skip_Offer is shown (Requirement 24, criterion 21), THE hint SHALL replace "No rush." and THE "Gentler" button SHALL be hidden (the G key still works). [unit]

   _Reason (user decision after the first 10.2 attempt): "Skip now" is shortened to "Skip" so the four buttons fit one row at 1366 by 768; the name and the side line are dropped here so the Left_Panel holds only "No rush.", the countdown and the buttons._
9. WHEN the Skip_Offer countdown ends, THE Session_Machine SHALL skip the Move by the same transition as the Skip button. [unit]
10. WHEN a Progress_Event arrives during the Skip_Offer, THE Session_Machine SHALL cancel the countdown, return to playing and restart the 45000 ms timer (Property 8, optional). [unit]
11. WHEN a Gating_Guidance starts during the Skip_Offer, THE Session_Machine SHALL cancel the countdown, show the hint and restart the 45000 ms timer. [unit]
12. WHEN the player chooses Gentler_Mode during the Skip_Offer, THE Session_Machine SHALL cancel the countdown and restart the 45000 ms timer. [unit]
13. WHILE a Gating_Guidance is active during playing, THE Session_Machine SHALL stop the 45000 ms timer, and WHEN the guidance clears THE Session_Machine SHALL move the deadline later by the time the guidance was active. [unit]
14. THE Session_Machine SHALL use the same timers (8000 ms, 2500 ms, 45000 ms, 10000 ms) in Camera_Mode and Keyboard_Mode, and the button, Enter, S, G and C SHALL work at any time in both modes. [unit]
15. THE Auto_Skip SHALL add no penalty: the remaining Weight of the Move is credited as for Skip, no blaming text is shown, and the streak is unaffected. [unit]
16. THE Game_Session SHALL need no click or key press between the end of camera setup and the dawn screen in Camera_Mode. [manual]
17. WHEN the dawn screen is shown, THE Session_Machine SHALL wait for the player to press Continue or Enter. [unit]
18. WHEN a Move enters the playing step while a Gating_Guidance is active, THE Session_Machine SHALL start the Move with the 45000 ms timer stopped, as in criterion 13. [unit]
19. WHILE Gentler_Mode is on, THE View_Model_Function SHALL show the "Gentler" button on the Intro_Card as pressed and SHALL omit it from the Skip_Offer. [unit]
20. THE Session_Controller SHALL, on every update, process the pose frames and detector events of that update before it dispatches the tick. [unit]
21. THE Session_Machine SHALL compute every new deadline from the `nowMs` of the input that starts the step, and SHALL take at most one timed transition per tick. [unit]
22. WHEN the page becomes visible again after being hidden, THE Session_Controller SHALL dispatch `shiftTime` with the hidden duration, and THE Session_Machine SHALL move every pending deadline later by that duration, so that no timer runs while the page is hidden. [unit]

### Requirement 11: Per-move recalibration and detector call order

**User Story:** As a player, I want each move to start from a fresh standing position, so that the dodge and the lunges are measured correctly.

**Design reference:** Detector Bridge → Detector call order; Per-move recalibration (O1).

#### Acceptance Criteria

1. WHEN the get-ready step of any Move, including the first, ends in Camera_Mode, THE Session_Controller SHALL call `startCalibration` on the Move_Detector. [unit]
2. THE Session_Controller SHALL call `setActiveMove` or `startHold` only after the Move's recalibration has completed, or after the fall back to the previous profile, and never while the Move is recalibrating. [unit]
3. WHEN a per-move recalibration fails and fewer than 3 attempts have been made, THE Session_Machine SHALL return the Move to the get-ready step, without any message and without increasing the session failure count. [unit]
4. WHEN 3 per-move recalibration attempts have failed, THE Session_Controller SHALL start the Move with the previous profile and THE View_Model_Function SHALL show "Using your last position. Stand where you started for best results." [unit]
5. THE Session_Controller SHALL call `detector.tick` with the same injected clock used for pose frames on every update. [unit]
6. THE Session_Controller SHALL ignore detector rep and hold events whose `moveId` or side does not match the active Move. [unit]
7. WHILE the Move_Detector is calibrating, THE Game_Session SHALL count no reps and no hold time for any Move. [unit]
8. THE Session_Controller SHALL recalibrate once per Move, not once per side of a sided hold. [unit]
9. WHILE the Move is recalibrating, THE View_Model_Function SHALL show the line of Requirement 10, criterion 6. [unit]

### Requirement 12: Live feedback

**User Story:** As a player, I want to see my count or my hold filling, so that I know the game sees me.

**Design reference:** Render-State, View Model and Overlay Screens (`MoveRender`, hud); Detector Bridge (mapping table).

#### Acceptance Criteria

1. WHEN a rep Move is playing, THE View_Model_Function SHALL show the counted reps and the target in the form "<done>/<target>", for example "3/5". [unit]
2. WHEN a sided rep Move is playing, THE View_Model_Function SHALL show the count for each side and name the Prompted_Side in the one side line of criterion 8. [unit]
3. WHEN a hold Move is playing, THE View_Model_Function SHALL show a fill fraction equal to the held time divided by the target, and the held seconds in the form "<held>/<target> s", for example "7/10 s". [unit]
4. WHEN the detector reports hold-broken, THE Session_Controller SHALL pass it to the Session_Machine as the explicit `holdBroken` input, and THE Session_Machine SHALL reset the fill fraction and show no failure text. [unit]
5. THE View_Model_Function SHALL provide a text version of the count or fill for screen readers, "<done> of <target> reps counted" for reps (for example "2 of 5 reps counted") and "Held <held> of <target> seconds" for holds (for example "Held 4 of 10 seconds"), unchanged by the shorter visible forms of criteria 1 and 3. [unit]
6. FOR ALL sequences of rep and hold-progress events for one Move, THE mapped progress fraction SHALL not decrease until a hold-broken event (Property 5, optional). [property]
7. WHEN the Session_Machine receives `holdBroken` for the prompted side of a hold Move, THE Session_Machine SHALL reset the shown fill and the time kept from before a restart, also right after a mid-hold restart, SHALL leave the credited Weight, the Sun_Progress and the ghosts unchanged, and SHALL NOT restart the 45000 ms timer. A repeated `holdBroken`, a `holdBroken` for a rep Move and a `holdBroken` for the other side SHALL change nothing. [unit]
8. WHEN a Move that has a Prompted_Side is playing and no hint is shown, THE View_Model_Function SHALL show exactly one side line, and SHALL show no other line or hint that names the side to use. The side line is "<Side> side now (left L, right R)" for a sided rep Move, where <Side> is "Left" or "Right" for the Prompted_Side and L and R are the raw counts of the left and right sides (an over-cap rep stays in the raw count, Requirement 7, criterion 7), for example "Right side now (left 2, right 1)". The side line is "<Side> side now" for a sided hold, for example "Right side now". A Move without sides has no side line. WHILE a hint is shown in the playing or hinted step, THE hint SHALL replace the Move's name and the side line in the Left_Panel, so that no side line is shown (the same rule holds in the get-ready and recalibrating steps for the name, Requirement 24, criterion 20). WHILE the Skip_Offer is shown, THE View_Model_Function SHALL show no side line. [unit]

   _Reason (found in the 9.7 automated browser run): "Right side now" appeared together with "Now the right side." and with "Now the other side.". One source of truth removes the repeat; see Requirement 7, criteria 5 and 12. Reworded after the first 10.2 attempt (user decision): the separate "Left 2, right 1" count line is merged into the one side line, and the hint and the offer replace the name and the side line so the Left_Panel stays small._
9. WHILE a Move is in the get-ready, recalibrating or playing step with no hint shown, THE View_Model_Function SHALL show the Move's name without its bracketed gloss (for example "Gaja vadivu" for "Gaja vadivu (elephant squat)"), and the Intro_Card SHALL keep the full name. WHILE a hint is shown or the Skip_Offer is shown, THE View_Model_Function SHALL show no Move name (criterion 8, Requirement 10, criterion 8). In the get-ready and recalibrating steps a shown hint also replaces the get-ready line (Requirement 24, criterion 20). [unit]

   _Reason: the Left_Panel is at most 64% of the Compact_Band's inner width (Requirement 24, criterion 11), and the long name does not fit beside the other lines at the Move headline size of Requirement 24, criterion 17. The Skip_Offer and the hinted step show no name (criterion 8 and Requirement 10, criterion 8)._

### Requirement 13: Skip rules and no shame

**User Story:** As a player who cannot or does not want to do a move, I want to skip it at any time without being judged, so that I can still finish the routine.

**Design reference:** Per-move sub-machine; Hands-free timers; Error Handling.

#### Acceptance Criteria

1. THE View_Model_Function SHALL show the Skip control on every Move screen and on the Breath screen. [unit]
2. WHEN the player presses the Skip button or the S key at any step of a Move (intro, get-ready, recalibrating, playing, hinted or offer), THE Session_Machine SHALL mark the Move skipped and show the next Item. [unit]
3. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN a Move is skipped, THE Session_Machine SHALL credit the Move's remaining uncredited Weight, so a skipped Move and a completed Move give the same Sun_Progress." New text: the old wording is kept for the sun and the streak (a skipped Move gives the same Sun_Progress and does not change the streak). A skipped Move no longer banishes its ghost: it is not a Completed_Move (haunted-story, Requirement 4, criteria 2, 6 and 7). Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]
4. **Replaced by haunted-story (spec 6):** Old text, kept for history: "THE Game_Session SHALL show no text that blames the player for a skipped Move, a missed rep or a broken hold." New text: the old wording is kept. A missed rep or a broken hold shows no red, no shake and no negative text, and a skipped Move shows no text, sound or picture beyond what haunted-story, Requirement 4, criterion 11 allows. The sun and the streak are unchanged. Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [manual]
5. WHEN a Move is skipped, THE Session_Machine SHALL not lower the streak or change how the streak is recorded. [unit]
6. THE Game_Session SHALL offer the gentler option on every Intro_Card. [unit]
7. WHEN the page is closed during a session, THE Game_Session SHALL store nothing, so that the streak changes only at the dawn screen. Leaving a session on purpose is covered by Requirement 27 (Stop control), which replaces the earlier default of "no control other than Skip". [manual]

### Requirement 14: Detector guidance and hints

**User Story:** As a player, I want friendly hints when the camera cannot see me well, so that I can fix it without being told off.

**Design reference:** Detector Bridge (hint table, "Guidance pauses a hold").

#### Acceptance Criteria

1. WHEN the detector reports `body-not-in-view`, THE View_Model_Function SHALL show "Step back so your whole body is in view." [unit]
2. WHEN the detector reports `too-close`, THE View_Model_Function SHALL show "A little further from the camera helps." [unit]
3. WHEN the detector reports `low-visibility`, THE View_Model_Function SHALL show "More light would help the camera see you." [unit]
4. WHEN the detector reports `keep-feet-grounded`, THE View_Model_Function SHALL show "Please keep both feet on the floor. No jumping." [unit]
5. WHEN the detector reports `foot-near-knee`, THE View_Model_Function SHALL show "Rest your foot on your calf or inner thigh, not your knee." [unit]
6. WHEN the detector reports a guidance-cleared event for the last active guidance, THE View_Model_Function SHALL remove the hint. [unit]
7. WHILE a Gating_Guidance is active, THE Session_Machine SHALL pause the 45000 ms timer and keep the Skip control available. [unit]
8. WHEN a Gating_Guidance lasts longer than the detector grace and the detector reports hold-broken, THE Session_Controller SHALL show the hint and the zeroed fill bar and no failure text. [unit]
9. WHILE only a non-gating guidance (`keep-feet-grounded` or `foot-near-knee`) is active, THE Session_Machine SHALL leave every timer running. [unit]
10. WHILE more than one guidance is active, THE View_Model_Function SHALL show the hint of the first active kind in this order: `body-not-in-view`, `too-close`, `low-visibility`, `keep-feet-grounded`, `foot-near-knee`. [unit]
11. THE View_Model_Function SHALL show the active hint on every step of a Move, and SHALL show no detector hint on the breath and dawn screens. [unit]

### Requirement 15: Progress and the sun

**User Story:** As a player, I want the sun to rise as I progress, so that the screen shows how far the routine has come.

**Design reference:** Progress Function (Sun Height).

#### Acceptance Criteria

1. THE Progress_Function SHALL return credited Weight divided by 26, limited to the range 0 to 1. [unit]
2. THE Session_Machine SHALL only add to the credited Weight and SHALL never reduce it. [unit]
3. WHEN the first side of a sided hold completes, THE Session_Machine SHALL credit half the Move's Weight, and WHEN the second side completes or the Move is skipped, THE Session_Machine SHALL credit the rest. [unit]
4. WHEN the breath timer ends or the Breath item is skipped, THE Session_Machine SHALL credit the Breath Weight. [unit]
5. FOR ALL sequences of complete and skip inputs that resolve every item once, THE sampled Sun_Progress SHALL be non-decreasing and the final value SHALL be 1 (Property 2). [property]
6. THE Scene SHALL set the sun height from the Render_State's `story.sunHeight`. [manual]

### Requirement 16: Story and ghosts

**User Story:** As a player, I want the ghosts of the tharavad to be driven back as I move, so that exercise feels like the story.

**Design reference:** Story / Ghost Model; Render-State, View Model and Overlay Screens.

#### Acceptance Criteria

1. THE Render_State SHALL contain a story with the sun height and three ghosts (Yakshi, Odiyan, Chathan), each with a presence from 0 to 1. [unit]
2. WHEN a rep is counted in the Kalari phase, THE Session_Machine SHALL lower the presence of one ghost by 0.05, never below 0, taking the ghosts in the order Yakshi, Odiyan, Chathan by the running number of counted Kalari reps. [unit]
3. WHEN a hold's fill rises above its highest value so far in the Yoga phase, THE Session_Machine SHALL lower the presence of every ghost by 0.1 times the rise of the fill fraction, never below 0. [unit]
4. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN the dawn screen is shown, THE Render_State SHALL set every ghost presence to 0." New text: WHEN the dawn screen is shown, THE Render_State SHALL set every ghost presence to 0 (this stays the unfloored machine state, `state.ghostPresence`). Before dawn, THE Pulari_Scene draws each ghost no fainter than a presence floor of 0.3 and no ghost dissolves (haunted-story, Requirement 4, criterion 8), and a skipped Move no longer banishes its ghost (haunted-story, Requirement 4, criteria 4 and 6). Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]
5. THE Scene SHALL draw the sun, ghosts, lamp and tharavad as placeholder shapes through an asset manifest keyed by id. [manual]
6. THE Game_Session SHALL use no film IP and no photographs of real practitioners in any text or art. [manual]
7. THE Session_Machine SHALL never increase a ghost's presence during a session, so a broken hold or a skipped Move does not bring a ghost back. [unit]

### Requirement 17: Breath phase

**User Story:** As a player, I want a short guided breath at the end, so that the routine closes calmly.

**Design reference:** Routine Data (Breath row); Open Issue O5.

#### Acceptance Criteria

1. WHEN the Breath phase starts, THE Session_Machine SHALL set the breath deadline to 60000 ms later. [unit]
2. WHILE the Breath phase runs, THE View_Model_Function SHALL show the remaining time in whole seconds and a progress fraction. [unit]
3. WHEN the Breath phase starts in Camera_Mode, THE Session_Controller SHALL stop the camera and the Pose_Source, because Breath uses no pose data. WHILE the Breath phase runs, THE Session_Controller SHALL use no pose detection result to advance or gate it. THE camera SHALL stay off for the dawn screen, and a later session SHALL start it again only when the player chooses Camera. [unit]
4. WHEN the breath deadline passes, THE Session_Machine SHALL enter the dawn screen. [unit]
5. WHEN the player presses Skip during the Breath phase, THE Session_Machine SHALL enter the dawn screen and credit the Breath Weight. [unit]
6. THE Scene SHALL show an animated lamp during the Breath phase. [manual]
7. WHILE the Breath phase runs, THE View_Model_Function SHALL show the headline "Breathe" and the line "Breathe in slowly as the lamp grows. Breathe out as it softens." Decided (wording W): default kept. [unit]

### Requirement 18: Dawn and streak

**User Story:** As a player, I want a dawn screen with my streak, so that I have a reason to come back tomorrow.

**Design reference:** Streak Storage; Render-State, View Model and Overlay Screens (Dawn).

#### Acceptance Criteria

1. WHEN the dawn screen is shown, THE View_Model_Function SHALL show "Dawn has come to the tharavad", the line "Streak: N day" for N equal to 1 or "Streak: N days" otherwise, the line "Come back tomorrow", and a "Continue" button. [unit]
2. WHEN the session reaches the dawn screen, THE Streak_Logic SHALL record the session once, whatever the number of skipped Moves. [unit]
3. THE Streak_Logic SHALL store the Streak_Record in `localStorage` under the key `pulari.streak.v1` and nowhere else. [unit]
4. THE Streak_Logic SHALL take an injected storage object and an injected clock, and `src/session` SHALL not reference `localStorage` directly. [unit]
5. THE Streak_Logic SHALL compute the date from the local calendar (`getFullYear`, `getMonth`, `getDate`) and not from UTC. [unit]
6. WHEN the previous record has the same local date as today, THE Streak_Logic SHALL leave the streak unchanged. [unit]
7. WHEN the previous record has yesterday's local date, THE Streak_Logic SHALL increase the streak by 1. [unit]
8. WHEN the previous record is two or more days old, missing, invalid or future-dated, THE Streak_Logic SHALL set the streak to 1. [unit]
9. IF the stored value is not a record with `version` 1, a real `yyyy-mm-dd` date and an integer `currentStreak` from 1 to 100000, or is not valid JSON, THEN THE Streak_Logic SHALL treat it as missing. [unit]
10. THE Streak_Logic SHALL find yesterday by calendar arithmetic and not by subtracting 86,400,000 ms, so a daylight-saving change does not alter the result. [unit]
11. FOR ALL sequences of finish events with generated day offsets, including offsets across a daylight-saving date, THE Streak_Logic SHALL leave the streak unchanged for a same-day repeat, increase it by exactly 1 for a one-day step, set it to 1 for a gap of two or more days, and produce records that pass `parseStreakRecord` (Property 4). [property]
12. IF writing to `localStorage` fails, THEN THE Session_Controller SHALL complete the session and show this run's streak from memory without an error message. [unit]
13. THE dawn screen SHALL show the streak after this run's record was applied, so a first finish shows 1. [unit]
14. IF reading `localStorage` throws or `localStorage` is unavailable, THEN THE store adapter in `src/game` SHALL return null, so that the record counts as missing and the session completes without an error message. [unit]
15. THE Session_Controller SHALL call the Streak_Logic exactly once per session, at the transition into the dawn screen, and no later tick or key press SHALL call it again. [unit]

### Requirement 19: Keyboard mode

**User Story:** As a judge, a player in a small room or an older player, I want to play the same routine with the keyboard, so that no camera is needed.

**Design reference:** Input Abstraction and Keyboard Mode.

#### Acceptance Criteria

1. WHEN the Space key is pressed during a rep Move in Keyboard_Mode, THE Session_Controller SHALL count one rep for the Prompted_Side once per key press. [unit]
2. WHILE the Space key is held during a hold Move in Keyboard_Mode, THE Session_Controller SHALL add hold time at one millisecond per millisecond up to the current target. [unit]
3. WHEN the Space key is released during a hold, THE Session_Controller SHALL keep the hold for 800 ms (1500 ms with Support_Aid) before resetting the fill bar, and WHEN the key is pressed again within that time THE Session_Controller SHALL resume where it left off. [unit]
4. THE grace constants for the keyboard hold SHALL equal 800 ms and 1500 ms, mirroring the detector's `hold.graceMs` and `hold.supportedGraceMs` (Property 6, optional). [unit]
5. THE Game_Session SHALL show in Keyboard_Mode the same screens, Routine, Intro_Cards, targets, timers and story as in Camera_Mode. [unit]
6. WHEN the S key is pressed, THE Session_Machine SHALL skip the Move; WHEN G is pressed THE Session_Machine SHALL choose Gentler_Mode; WHEN C is pressed THE Session_Machine SHALL toggle Support_Aid on a balance hold; WHEN Enter is pressed THE Session_Machine SHALL acknowledge the notice, leave the Intro_Card or continue from dawn. [unit]
7. THE Session_Controller SHALL register keyboard listeners in `src/game` and not in `src/session`. [unit]
8. THE KeyboardInputSource SHALL ignore a keydown whose `repeat` flag is true, for every key. [unit]
9. WHEN the Move or screen changes, the page loses focus or the page becomes hidden, THE KeyboardInputSource SHALL treat every key as released, and a Space that is still held SHALL need a new key press to count a rep or to start a hold. [unit]
10. WHEN the KeyboardInputSource handles Space, Enter, S, G or C, THE KeyboardInputSource SHALL call `preventDefault`, so that a focused button does not fire a second time. [unit]

### Requirement 20: Dev-only fixture capture

**User Story:** As a developer, I want captures of real play to find detector failures, so that I can turn them into fixtures.

**Design reference:** Dev-Only Fixture Capture.

#### Acceptance Criteria

1. WHILE `import.meta.env.DEV` is true, THE Dev_Tools SHALL buffer the pose frames of each Move from the start of its recalibration to its end. [unit]
2. WHEN a completed rep Move is captured, THE Capture_Label SHALL be `{kind: 'reps', count: T}` with `perSide` set to the per-side targets for the three sided rep Moves, where T is the target asked for (5 or 3 for Gaja vadivu; 4 or 2 for the sided Moves). [unit]
3. WHEN a skipped rep Move is captured, THE Capture_Label SHALL be the same as for a completed Move (the target asked for) and SHALL NOT use the reps reached so far. [unit]
4. WHEN a completed or skipped hold Move is captured, THE Capture_Label SHALL be `{kind: 'hold', result: 'complete', completeCount: 1, brokenCount: 0}`. [unit]
5. WHEN a Move is skipped, THE Capture_Label notes SHALL read "skipped; detector reported N", where N is the detector's raw count at save time. [unit]
6. WHEN a Move is completed, THE Capture_Label notes SHALL read "game capture: detector reported N". [unit]
7. THE Capture_Label SHALL use the target in force when the Move ended, including the gentler targets and `replay.targetMs` of 5000 in Gentler_Mode. [unit]
8. WHERE Support_Aid was on, THE Dev_Tools SHALL set `replay.supportAid` to true, and for a sided hold SHALL set `replay.side`. [unit]
9. IF the Move was skipped before it reached the playing step, or fell back to the previous profile so that it has no neutral segment, THEN THE Dev_Tools SHALL save no fixture for it. [unit]
10. THE Dev_Tools SHALL save one fixture per rep Move and one fixture per hold side. [unit]
11. THE Dev_Tools SHALL check each fixture with `parseFixture(serializeFixture(fixture))` before offering the download and discard it with a console warning if that check fails. [unit]
12. FOR ALL generated captures, serializing then parsing the fixture SHALL succeed and give an equal value (Property 7, optional). [property]
13. THE Dev_Tools SHALL put no name, identity or personal detail in the fixture notes and SHALL upload nothing. [manual]
14. THE Dev_Tools SHALL name each file `<move>-standing-<side-or-none>-game-<timestamp>.json`. [unit]
15. IF the Pose_Source is the fixture replay source, or the mode is Keyboard_Mode, or no pose frame was buffered for the Move, THEN THE Dev_Tools SHALL save no fixture for it and SHALL not fail. [unit]
16. THE Dev_Tools SHALL stop buffering a Move after 10000 frames and SHALL save no fixture for that Move. [unit]

### Requirement 21: Fixture replay pose source

**User Story:** As a developer, I want to run a full session from recorded fixtures, so that I can test the game without a person in front of the camera.

**Design reference:** Dev-Only Fixture Replay Source; Pose Source Abstraction and Lifecycle.

#### Acceptance Criteria

1. WHILE `import.meta.env.DEV` is true, THE Dev_Tools SHALL provide a Pose_Source that replays the frames of a fixture through the same interface as the camera source. [unit]
2. WHEN the active Move changes, THE Dev_Tools SHALL switch to the fixture assigned to the new Move, selected by file input or by the `fixture` query parameter. [unit]
3. WHEN a replayed Move runs longer than its fixture, THE Dev_Tools SHALL loop the frames with timestamps that keep increasing. [unit]
4. WHERE the speed option is set to 0.5, 1, 2 or 4, THE Dev_Tools SHALL divide the delay between frames by the speed (speed 2 gives half the delay), with 1 as the default. [unit]
5. IF no fixture is assigned to the active Move, or its file cannot be parsed, THEN THE Dev_Tools SHALL emit no frames for that Move, write one console message, and leave Skip and every timer working. [unit]
6. WHEN a Move's recalibration starts, THE fixture replay source SHALL restart the assigned fixture from its first frame. [unit]
7. THE Dev_Tools SHALL assign each chosen fixture to the Move named by its own `moveId`, and for a sided hold to the side in its `replay.side`, whether the fixture was chosen by file input or by a `fixture=<file name>` query parameter naming a file in `fixtures/poses/` served by the dev server. [unit]

### Requirement 22: Production exclusion of dev code

**User Story:** As a maintainer, I want the dev tools to be absent from the production site, so that players never download capture code.

**Design reference:** Architecture → Production exclusion of `src/dev`.

#### Acceptance Criteria

1. THE Session_Controller SHALL load `src/dev` only through a dynamic `import()` guarded by `import.meta.env.DEV`. [unit]
2. WHEN the Build_Test has built the production bundle, THE Build_Test SHALL find no emitted file that contains the string `__PULARI_DEV_MARKER__`. [build]
3. THE Game_Session SHALL use the marker `__PULARI_DEV_MARKER__` as a string literal that the install function of `src/dev/captureBridge.ts` uses at run time, and SHALL put a marker comment at the top of every other file under `src/dev/`, because a minifier removes a comment from an emitted file. [unit]
4. THE Build_Test SHALL run the production build itself into a temporary folder under `.vitest/`, with `build.copyPublicDir` false, so that it does not depend on `dist/` or on the order of `npm test` and `npm run build`. [build]
5. THE Build_Test SHALL include a positive control: a second temporary build whose entry statically imports `src/dev/captureBridge.ts` SHALL contain the marker, which shows that the marker survives minification. [build]

### Requirement 23: Architecture boundaries

**User Story:** As a maintainer, I want the session logic to stay pure and the layers separate, so that the logic can be tested without a browser.

**Design reference:** Architecture (module layout, dependency rules, ESLint boundary).

#### Acceptance Criteria

1. THE `src/session` folder SHALL import nothing from the DOM, Phaser, MediaPipe, `src/game`, `src/ui`, `src/pose` or `src/dev`, and SHALL import from `src/detector` only with `import type`. [unit]
2. THE ESLint configuration SHALL contain a block for `src/session/**/*.ts` that restricts those imports and the browser globals `document`, `window`, `localStorage`, `fetch`, `XMLHttpRequest` and `WebSocket`, a block for `src/ui/**/*.ts` that restricts Phaser, MediaPipe, `src/game`, `src/pose`, `src/detector` and `src/dev`, and a block for `src/game/**/*.ts` that restricts static imports of `src/dev`. [unit]
3. THE `RenderState` type SHALL be declared in `src/session/renderState.ts`, and `src/game` and `src/ui` SHALL import it from `src/session`. [unit]
4. THE `toRenderState` and `toViewModel` functions SHALL be pure and SHALL live in `src/session`. [unit]
5. THE Overlay_Layer SHALL contain no text content and no decision logic beyond copying the view model into the DOM. [manual]
6. THE Session_Controller SHALL read time from one injected clock backed by `performance.now()` and SHALL NOT use the Phaser loop time for the detector or the machine. [unit]
7. THE `src/detector/` folder SHALL not be changed by this feature. [manual]
8. THE test suite SHALL check the ESLint boundaries by linting sample text with the ESLint Node API: a DOM, Phaser, `src/game` or detector value import in `src/session`, a Phaser import in `src/ui`, and a static import of `src/dev` in `src/game` SHALL each give an error, and a detector `import type` in `src/session` SHALL give none. [unit]

### Requirement 24: Readability

**User Story:** As a player 2 m from the screen, I want large, high-contrast text, so that I can read it without leaning in.

**Design reference:** Accessibility and Readability Rules.

#### Acceptance Criteria

1. THE Overlay_Layer SHALL set headline text on the screens that are not a Move step or an Intro_Card (title, notice, mode choice, camera setup, framing, calibrating, breath and dawn) with `clamp(56px, 9vh, 140px)`, which is 97 px at a viewport height of 1080 px and 69 px at 768 px. [unit]
2. THE Overlay_Layer SHALL set body text, hints and countdowns with `clamp(32px, 5vh, 72px)`, which is 54 px at a viewport height of 1080 px and 38 px at 768 px. This size is unchanged by the second 10.2 layout. [unit]
3. THE Overlay_Layer SHALL use no text size below 32 px at any viewport size. [unit]
4. THE palette in `src/ui/theme.ts` SHALL give a contrast ratio of at least 7:1 for every text and background pair. [unit]
5. WHILE a Move is in an Intro_Card or a Compact_Step, THE Overlay_Layer SHALL place the buttons at the bottom left: in the Left_Panel of the Compact_Band, and at the bottom of the Intro_Card. The mode-choice screen and the other card screens (criterion 6) MAY keep the centred card. [manual]

   _Reason (criterion 5 reworded, user decision after the first 10.2 attempt): the buttons are used near the keyboard, so one fixed corner on every screen is dropped; on the move and intro screens they sit bottom left, next to the text they belong to._
6. THE Overlay_Layer SHALL show the screens that are not a Move step (title, notice, mode choice, camera setup, framing, calibrating, breath and dawn) as one centred card of at most 80vw, with lines wrapped to the card width, except the title, breath and dawn screens, which are drawn in the bottom-centred, text-hugging Dock_Panel of the haunted-ui-and-audio spec (Requirement 14, criterion 4: at most 60vw by 62vh for the title, 50vw by 53vh for breath and dawn). The earlier goal of about 40 characters per line is dropped because the larger type of criteria 1 and 2 gives about 30 to 50 characters in 80vw. [manual]
7. THE Overlay_Layer SHALL expose the countdown and the hint text to screen readers through an `aria-live` region. [manual]
8. THE Scene SHALL use a fixed 1920 by 1080 logical canvas scaled to cover the whole window (Phaser `Scale.ENVELOP`) and centred, so that no bar is left at any side of the window, and WHEN the window is resized THE Scene and THE Overlay_Layer SHALL keep the session state unchanged and stay readable. Changed by the haunted-ui-and-audio spec (spec 3, which owns the change): the scene is anchored to the bottom, not centred vertically, the top crop is at most 120 logical pixels, and the supported aspect range is 1.53 to 2.25 (see D68). [manual]
9. THE Overlay_Layer SHALL show the Stop button on every Stop_Screen with the same button size and label size (criterion 18) as the Skip button, in the same button row as the Skip button wherever the Skip button is shown (criterion 5), so that it is large and easy to find. [manual]
10. THE Overlay_Layer SHALL set the rep count and the held seconds with `clamp(72px, 12vh, 200px)`, which is 130 px at a viewport height of 1080 px and 92 px at 768 px. [unit]
11. WHILE a Move is in a Compact_Step, THE Overlay_Layer SHALL draw all its content inside the Compact_Band (2% to 98% of the viewport width, 60% to 98% of the viewport height) as two panels, each only as big as its text and never overlapping: the Left_Panel anchored bottom left, at most 64% of the Compact_Band's inner width, holding the Move's short name, one side line and the buttons; and the Right_Panel anchored bottom right, at most 34% of the inner width, holding the count and the bar. WHILE a hint is shown, THE hint SHALL replace the name and the side line in the Left_Panel and SHALL NOT be stacked under them. WHILE the Skip_Offer is shown, THE Left_Panel SHALL hold "No rush.", the countdown and the buttons only, except as criteria 20 and 21 say for a hint. THE Overlay_Layer SHALL NOT draw a hint strip above the Compact_Band. [unit]

   _Reason (user decision after the first 10.2 attempt): in the haunted-ui-and-audio spec the house art covers the bottom half of the screen and the sun rises from behind its roof, so the sun never needs the lower part of the middle column. The full width at the bottom replaces two narrow side columns. A top hint strip was considered and rejected because it would cover the ghosts and the highest point of the sun._

   _Change owned by the haunted-ui-and-audio spec (spec 3), user-approved: the top edge of the Compact_Band moves from 0.61 to 0.60 of the viewport height, so the band is 0.38 of the height. Reason: windows wider than 2:1 are common (a 1366 by 768 screen gives about 1366 by 650 in Chrome, 2.10; a 1920 by 1080 screen about 1920 by 945, 2.03). The user ran the overflow estimate at those sizes: the cards and the intro cards fit, and the compact band failed only on the offer with a hint, by about 2 px at 1366 by 650 (243 of 241) and at 1280 by 670. At 0.60 the available height is 247 px and 255 px. Only the top edge changes; the widths (64% and 34%), the type sizes and the other limits stay._
12. WHILE an Intro_Card is shown, THE Overlay_Layer SHALL draw all its content inside the Intro_Card_Region: full width (2% to 98%), anchored to the bottom, from at most 18% down to 98% of the viewport height, only as tall as its text, in this order: the name, the instruction line, the target line with the countdown on the same row, the gentler line, the buttons. WHILE a hint is shown, THE hint SHALL replace the gentler line and the "Gentler" button SHALL stay (criterion 20). THE instruction line and the gentler line SHALL leave the Figure_Reserve (the right 26% of the inner width) free. The Intro_Card MAY cover the Sun_Path and the Ghost_Boxes, because it lasts 8 seconds and no progress happens then. [unit]
13. FOR ALL tested viewport sizes (the eight fit sizes of criterion 15 and 1024 by 768), THE Sun_Path box and the three Ghost_Boxes, mapped from the logical canvas to the viewport with the ENVELOP transform, SHALL NOT intersect the Compact_Band. The Intro_Card_Region is exempt. [unit]
14. FOR ALL tested viewport sizes of criterion 13, THE Sun_Path box and the three Ghost_Boxes SHALL lie fully inside the viewport after the ENVELOP transform, so that nothing the player must see is cropped. A viewport wider than 2:1 or narrower than 4:3 is outside the supported range. Changed by the haunted-ui-and-audio spec (spec 3, which owns the change): the supported range is the aspect ratios 1.53 to 2.25, the transform is the bottom-anchored Cover_Transform of that spec, and the 4:3 test is replaced by that spec's crop tests. [unit]
15. FOR ALL eight fit sizes (1366 by 768, 1920 by 1080, 1280 by 800, 1600 by 800, and, added by the haunted-ui-and-audio spec, 1366 by 650, 1536 by 730, 1920 by 945 and 1280 by 670), THE estimated height of the text in the Left_Panel, in the Right_Panel, in the Intro_Card and in each centred card SHALL NOT exceed the height available to it (the Compact_Band 0.38 of the viewport height, it was 0.37 before the top edge moved to 0.60 in criterion 11; the Intro_Card_Region 0.80, a centred card 96vh), and no estimated line SHALL be wider than its panel or card, for the longest strings of every screen and Compact_Step, estimated with an average glyph width of 0.50 em for regular text and 0.54 em for bold text and the other assumptions of the design section "Overflow check". There is no text-fit check at 4:3 (1024 by 768); the check of criterion 14 still applies there. [unit]

   _Reason (user decision after the first 10.2 attempt): the user measured Segoe UI over all intro and hint text at 0.435 em regular and 0.467 em bold, so 0.50 and 0.54 keep a margin of about 15%. With these settings the user's measurement gives a compact band of at most 0.366 of the height (0.37 available) and an Intro_Card of at most 0.78 (0.80 available); the worst case for both is Vrikshasana at 1280 by 800, so there is little room to spare. The user dropped the text-fit check at 4:3 (1024 by 768) and kept the check there that the sun and the ghosts are not cropped._
16. WHEN the game is run in a real browser at 1366 by 768 and at 1920 by 1080, THE Overlay_Layer SHALL show every screen and every Compact_Step without clipped or overlapping text, with the sun and all three ghosts visible during a Move, and the text SHALL be readable from about 2 m. [manual]

   _Reason for criteria 1 to 3 and 6 to 16 (found in the 9.7 automated browser run): the centred card hid the sun (the progress bar) and the middle ghost (Odiyan), the type was small for a player 2 m away, and the scene left dark bars at the left and right of the window. Criterion 15 proves only what its assumptions allow (an assumed average glyph width, not the real font), so criterion 16 stays a manual check. Criteria 1, 2, 5, 9 and 11 to 15 were reworded and criteria 17 to 19 added after the first 10.2 attempt (user decision, reasons under each)._
17. THE Overlay_Layer SHALL set the headline text on the move screens (every Compact_Step) and on the Intro_Card with `clamp(44px, 7vh, 110px)`, which is 76 px at a viewport height of 1080 px and 54 px at 768 px. [unit]
18. THE Overlay_Layer SHALL set button labels with `clamp(32px, 3.5vh, 54px)`, which is 38 px at a viewport height of 1080 px and 32 px at 768 px (the 32 px floor of criterion 3), and SHALL give every button a minimum height of 1.9 em. [unit]

   _Reason for criteria 17 and 18 (user decision after the first 10.2 attempt): the move and intro screens must fit the Compact_Band and the Intro_Card_Region. Buttons are used near the keyboard, so they do not need the 2 m reading size of body text._
19. IF the overflow estimate of criterion 15 finds that a string does not fit, THEN THE test SHALL report the exact string, the viewport size and the panel or card, and the type sizes SHALL NOT be shrunk below the sizes of criteria 1, 2, 3, 10, 17 and 18 to make it fit. [unit]
20. WHILE a hint is shown on a get-ready step, a recalibrating step or an Intro_Card, THE Overlay_Layer SHALL place it as follows (the same rule as the playing step, Requirement 12, criterion 8). Get-ready and recalibrating: the hint replaces the Move's name and the get-ready line in the Left_Panel; any countdown and the buttons stay. Intro_Card: the hint replaces the gentler line; the name, the instruction, the target line with the countdown and all the buttons, including "Gentler", stay. [unit]
21. WHILE the Skip_Offer is shown, THE Session_Machine's Render_State SHALL carry a hint only of these three kinds: keep-feet-grounded, foot-near-knee and camera-stopped (the first active guidance of these two in the order of Requirement 14, criterion 10, then camera-stopped). Any other hint, including the "last position" hint ("Using your last position..."), SHALL NOT be shown on the offer, and the "last position" hint SHALL show again when the offer ends. WHILE one of the three shows, THE hint SHALL replace "No rush."; the "Gentler" button SHALL be hidden so that the buttons fit one row; the G key SHALL still turn Gentler on; and the countdown, "Skip", "Stop" and, in a balance Move, "Chair or wall" SHALL stay. [unit]
22. FOR ALL eight fit sizes of criterion 15, THE estimate of criterion 15 SHALL show that the longest of the three hints of criterion 21 on the Skip_Offer fits the Left_Panel, and a test SHALL show that in Vrikshasana with the foot on the knee the offer shows "Rest your foot on your calf or inner thigh, not your knee." in place of "No rush.". [unit]

   _Reason for criteria 20 to 22 (user decision after the second 10.2 attempt): three fit tests failed on hint placement. A hint on these steps replaces the text it competes with, as on the playing step. A safety hint is never hidden: a Vrikshasana hold with the foot on the knee never progresses, so the offer appears after 45 s and the foot-near-knee hint must stay visible there. The user measured the offer Left_Panel with the estimate (0.54 em for the bold hint and the button labels) at 1280 by 800: 354 px of 296 with all four buttons and 285 of 296 without Gentler; at 1366 by 768: 276 of 284; at 1920 by 1080: 374 of 400; at 1600 by 800: 285 of 296. So Gentler is hidden while a hint shows on the offer and the G key keeps the action. The "last position" hint is a soft hint and is dropped from the offer to save room._
23. WHEN a layout-only conflict appears in a later task (a fit that fails with no placement rule written), THE task SHALL choose the option that hides the least, SHALL NOT hide a safety hint, SHALL NOT shrink text, and SHALL write the choice and the reason into the specification before the code. [manual]

### Requirement 25: Dependencies and housekeeping

**User Story:** As a maintainer, I want pinned dependencies and a clean repository, so that builds are repeatable and private files stay out.

**Design reference:** Dependency and Package Changes.

#### Acceptance Criteria

1. THE `package.json` SHALL list `phaser` at exactly `3.90.0` in `dependencies`, with no `^` or `~`. [unit]
2. THE Game_Session SHALL add no other dependency, and in particular no `jsdom`. [unit]
3. THE `.gitignore` file SHALL list `.vitest/` and `fixtures/video/`, and SHALL NOT list `.kiro/` or anything under it. [unit]
4. THE files created by this feature SHALL be UTF-8 without a byte order mark and SHALL contain no personal email, local file path, issue-tracker link or account identifier. [unit]
5. THE Game_Session SHALL make no analytics, backend or third-party request. [manual]
6. THE Overlay_Layer SHALL use a system font stack and no external font, stylesheet or script. [manual]
7. THE test suite SHALL scan every tracked text file (the list from `git ls-files`, skipping binary files and `node_modules`, `dist`, `public/mediapipe/wasm`, `fixtures/video` and `.vitest`) for a byte order mark, an email address, a Windows user path, an issue-tracker link and an account identifier, building its search patterns from fragments so that the test file does not match itself. A Windows user path is a drive letter followed by `\Users\` and a real name; the rule text `C:\Users\...` in the steering files is not matched because `...` is not a name, so no allow-list exists. [unit]

   _Reason for the wider scope (workflow rules 7 and 8 apply to every file, not only this feature's folders): the scan covers all tracked files so a private detail in any committed file is caught._

8. THE `index.html` page and the dev `recorder.html` page SHALL each carry a `<meta http-equiv="Content-Security-Policy">` whose `connect-src` directive is exactly `'self'` (no host, no scheme and no `*`), so that the browser blocks the usage logger inside `@mediapipe/tasks-vision`, which POSTs to `odml.pa.googleapis.com`, and the built `dist/index.html` SHALL carry the same policy; only in the Vite dev server MAY `ws:` be added to `connect-src`, for hot reload. [unit]

   _Reason: steering `tech.md` and workflow rule 6 forbid any network call except loading our own files. The source and built pages are checked by test; that the request is blocked in a real browser is checked by hand in task 9.7._

9. THE `index.html` page and the dev `recorder.html` page SHALL each carry a `<link rel="icon">` whose `href` is a relative path (no scheme, no host and no leading `/`) that resolves from the page's own folder to an icon file in the repository, and that icon file SHALL be a self-made file of at most 10000 bytes. [unit]

   _Reason (found in the 9.7 automated browser run): the page requested `favicon.ico`, which did not exist, so every visit logged a 404. The check reads both pages and the file; it makes no request._

10. THE `README.md` file SHALL state in one sentence that the usage logger inside MediaPipe is blocked by the page's Content-Security-Policy, naming the policy and the host `odml.pa.googleapis.com`. [unit]

### Requirement 26: Testing requirements

**User Story:** As a maintainer, I want a clear test baseline, so that the session logic is proven before the game is wired up.

**Design reference:** Testing Strategy; Correctness Properties.

#### Acceptance Criteria

1. THE test suite SHALL include the four required property tests: Property 1 (every path reaches dawn), Property 2 (sun progress is monotone and ends at 1), Property 3 (sided Moves are prompted left first) and Property 4 (streak rules), each with at least 100 iterations and the tag `Feature: game-session, Property N`. [property]
2. THE property tests for Properties 5, 6, 7, 8 and 9 SHALL be optional, and THE tasks that implement them SHALL be marked optional. [unit]
3. THE test suite SHALL include unit tests that run the Session_Machine with a fake clock for every timer in Requirement 10. [unit]
4. THE test suite SHALL include unit tests of `toViewModel` for every screen, using plain objects in the `node` environment. [unit]
5. THE test suite SHALL include the Build_Test of Requirement 22. [build]
6. THE test suite SHALL include a unit test of the text rules in Requirement 9 (exact instruction lines, the denylist and the quoted numbers). [unit]
7. THE test suite SHALL include a unit test of the Capture_Label rules in Requirement 20. [unit]
8. THE test suite SHALL include a unit test with a fake detector for the call order in Requirement 11. [unit]
9. THE test suite SHALL include a unit test of the palette contrast ratios in Requirement 24. [unit]
10. THE DOM layer SHALL be checked by hand in a browser and SHALL need no DOM test library. [manual]
11. THE test suite SHALL include a test of the KeyboardInputSource for the key-repeat, held-key and `preventDefault` rules of Requirement 19. [unit]
12. THE test suite SHALL include unit tests with a fake clock for `shiftTime`, the Input_Guard and the update order of Requirement 10. [unit]
13. THE test suite SHALL include the boundary test of Requirement 23, criterion 8, and the hygiene test of Requirement 25, criterion 7. [unit]
14. THE input alphabet of Properties 1 and 2 SHALL stay complete, skip, setGentler, setSupportAid and tick (Requirement 1, criterion 6 is unchanged), and the generators SHALL NOT produce `stop`, so that Property 1 (every path reaches dawn) is unaffected by Requirement 27. [unit]
15. THE test suite SHALL include the Stop unit tests of Requirement 27: Stop from every Stop_Screen and Move step, the streak store untouched, the Pose_Source stopped, Esc and the button giving the same input, and the `REST_WELL` text covered by the text-rule tests. [unit]
16. THE test suite SHALL include pure layout tests for Requirement 24, criteria 1 to 3, 10 to 15 and 17 to 19 (type sizes, the Compact_Band against the Sun_Path and Ghost_Boxes, the cropping check and the overflow estimate), and the view-model and text tests for Requirement 2 criterion 4, Requirement 4 criterion 14, Requirement 7 criteria 5 and 12, Requirement 8 criteria 8 and 16, Requirement 9 criteria 1, 11 and 12, Requirement 10 criterion 8, and Requirement 12 criteria 1, 3, 5, 8 and 9. THE test suite SHALL also check that the sun and ghost placeholders draw no text label. [unit]

### Requirement 27: Stop control

**User Story:** As a player who feels unwell or wants to end the routine, I want a Stop button and the Esc key on every screen of the session, so that I can leave at once without being asked to confirm or judged.

**Design reference:** Session State Machine (Stop transitions); Hands-free timers (Stop decision); Pose Source Abstraction and Lifecycle; Render-State, View Model and Overlay Screens; Accessibility and Readability Rules; Analysis decisions D5, D57 to D60.

#### Acceptance Criteria

1. WHILE the screen is a Stop_Screen, THE View_Model_Function SHALL provide the Stop control as a button labelled "Stop" and set `stopVisible` to true. [unit]
2. WHILE the screen is the title or the dawn screen, THE View_Model_Function SHALL set `stopVisible` to false, and WHEN the Session_Machine receives `stop` on the title or the dawn screen, THE Session_Machine SHALL ignore it and leave the state unchanged. [unit]
3. WHEN the Session_Machine receives `stop` on any Stop_Screen, at any step of a Move, THE Session_Machine SHALL enter the title screen at once, with no confirmation step, and set `stoppedNotice` to true. [unit]
4. THE Session_Machine SHALL act on `stop` whatever the Input_Guard state: `stop` SHALL NOT be one of the inputs ignored by the Input_Guard in Requirement 1, criterion 8, so that Stop always works, even in the first 400 ms of a screen or Move. [unit]
5. WHEN the Session_Machine handles `stop`, THE Session_Machine SHALL reset the session as for Requirement 1, criterion 9 (Gentler_Mode off, Support_Aid off, credited Weight 0, calibration failure count 0, no mode chosen, no active Move, every pending deadline cleared) and SHALL reset the Sun_Progress to 0 and every ghost presence to 1 for the next session. [unit]
6. WHEN the Session_Controller handles `stop`, THE Session_Controller SHALL NOT call the Streak_Logic and SHALL NOT write to the streak store or to any other storage, even when the session had completed Moves, and a session ended by Stop SHALL leave the stored Streak_Record as it was. [unit]
7. WHEN the Session_Controller handles `stop` in Camera_Mode or during camera setup, THE Session_Controller SHALL stop the Pose_Source, which stops the adapter and releases the camera streams, and SHALL ignore any camera-ready, pose frame or camera error that arrives after `stop`. [unit]
8. WHILE `stoppedNotice` is true, THE View_Model_Function SHALL show the text `REST_WELL` ("Rest well. Come back when you're ready.") on the title screen together with the "Begin" button, and WHEN the player starts the next session with `startSession`, THE Session_Machine SHALL set `stoppedNotice` to false. [unit]
9. THE Stop button and the Esc key SHALL produce the same session input `stop`, in Camera_Mode and in Keyboard_Mode, and THE KeyboardInputSource SHALL ignore an Esc keydown whose `repeat` flag is true. [unit]
10. THE Game_Session SHALL NOT need Stop_Control to advance: no screen waits for it, so that the hands-free flow of Requirement 10 in Camera_Mode is unchanged and Stop_Control is an extra control for a player near the keyboard. [manual]
11. THE text `REST_WELL` SHALL be a named constant in `src/session/texts.ts`, and the text-rule tests of Requirement 9 (no shaming, the denylist) and the no-shame rule of Requirement 13 SHALL cover it. [unit]
12. THE Game_Session SHALL leave the notice text "Not medical advice. Stop if anything hurts." of Requirement 2, criterion 1 unchanged, and the Stop control SHALL be the on-screen way to act on that line. [unit]

## Requirements to tests

| Requirement | Title | Unit | Property | Build test | Manual |
|---|---|---|---|---|---|
| 1 | Session flow and screens | 1.1 to 1.4, 1.7 to 1.11 | 1.6 (P1) | — | 1.5 |
| 2 | Safety and privacy notice | 2.1 to 2.7 | — | — | — |
| 3 | Mode choice | 3.1 to 3.6 | — | — | — |
| 4 | Camera permission and failure fallback | 4.1 to 4.5, 4.7 to 4.14 | — | — | 4.6 |
| 5 | Framing check | 5.1 to 5.7 | — | — | — |
| 6 | Initial calibration | 6.1 to 6.7 | — | — | — |
| 7 | Phases and routine | 7.1 to 7.9, 7.11 to 7.13 (7.5 and 7.12 reworded: side prompt line, no side hint) | 7.10 (P3) | — | — |
| 8 | Gentler option and chair or wall support | 8.1, 8.2, 8.4 to 8.16 | 8.3 (P9, optional) | — | — |
| 9 | Per-move intro cards | 9.1 to 9.14, 9.16, 9.17 | — | — | 9.15 |
| 10 | Hands-free advance | 10.1 to 10.15, 10.17 to 10.22 | (P8, optional, covered by 10.10) | — | 10.16 |
| 11 | Per-move recalibration and detector call order | 11.1 to 11.9 | — | — | — |
| 12 | Live feedback | 12.1 to 12.5, 12.7 to 12.9 | 12.6 (P5, optional) | — | — |
| 13 | Skip rules and no shame | 13.1 to 13.3, 13.5, 13.6 | — | — | 13.4, 13.7 |
| 14 | Detector guidance and hints | 14.1 to 14.11 | — | — | — |
| 15 | Progress and the sun | 15.1 to 15.4 | 15.5 (P2) | — | 15.6 |
| 16 | Story and ghosts | 16.1 to 16.4, 16.7 | — | — | 16.5, 16.6 |
| 17 | Breath phase | 17.1 to 17.5, 17.7 (17.3: `src/game/sessionController.camera.test.ts`, 'camera is off at Breath') | — | — | 17.6 |
| 18 | Dawn and streak | 18.1 to 18.10, 18.12 to 18.15 | 18.11 (P4) | — | — |
| 19 | Keyboard mode | 19.1 to 19.3, 19.5 to 19.10 | (P6, optional, covered by 19.4) | — | — |
| 20 | Dev-only fixture capture | 20.1 to 20.11, 20.14 to 20.16 | 20.12 (P7, optional) | — | 20.13 |
| 21 | Fixture replay pose source | 21.1 to 21.7 | — | — | — |
| 22 | Production exclusion of dev code | 22.1, 22.3 | — | 22.2, 22.4, 22.5 | — |
| 23 | Architecture boundaries | 23.1 to 23.4, 23.6, 23.8 | — | — | 23.5, 23.7 |
| 24 | Readability | 24.1 to 24.4, 24.10 to 24.15, 24.17 to 24.22 (11 to 15 reworded: Compact_Band, Left_Panel, Right_Panel, Intro_Card_Region, 0.50 and 0.54 em; 17 to 19 new; 20 to 22 new: 24.20 in `src/session/viewModel.test.ts` and `tests/layout/overflow.test.ts`, 24.21 in `src/session/offerHint.test.ts`, `src/session/renderState.test.ts`, `src/session/viewModel.test.ts` and `tests/layout/overflow.test.ts`, 24.22 in `tests/layout/overflow.test.ts` and `src/session/offerHint.test.ts`) | — | — | 24.5 to 24.9, 24.16, 24.23 (24.1 to 24.3 also checked in the browser) |
| 25 | Dependencies and housekeeping | 25.1 to 25.4, 25.7 to 25.10 | — | — | 25.5, 25.6 |
| 26 | Testing requirements | 26.2 to 26.4, 26.6 to 26.9, 26.11 to 26.16 | 26.1 | 26.5 | 26.10 |
| 27 | Stop control | 27.1 to 27.9, 27.11, 27.12 | — | — | 27.10 |

Note: 19.4 is tagged `[unit]` and also backs the optional Property 6; 8.3 is tagged `[property]` and is the optional Property 9.
