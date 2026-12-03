# Requirements Document

## Introduction

Spec 5 of Pulari adds three kinds of feedback for the player in camera mode and then deploys them: a mirrored camera view with the tracked skeleton (slice 1), spoken guidance (slice 2) and a form meter (slice 3). Slice 4 deploys to GitHub Pages and checks the live site. Pulari is a game for beginners, including older people, so the feedback is calm: no red, no failure words, no shame for missed reps (safety.md, culture.md).

Each slice ends with `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` passing, one commit with the test counts, a push to `origin main` and a green CI run.

Test tags: [unit], [property], [layout], [build], [manual].

Out of scope: seated mode, floor poses, jumping, accounts, backend, analytics, any recorded audio file, any change to the detector, and the dawn speech line itself (spec 6 owns it).

## Glossary

- **Pulari**: The browser game as a whole. In requirements the name "the Game" refers to it.
- **Detector**: The pure code in `src/detector/`.
- **Render_State**: The pure object of `src/session/renderState.ts` that the scene and the overlay read.
- **Pulari_Scene**: The Phaser scene in `src/game/pulariScene.ts`.
- **Overlay_Layer**: The DOM layer in `src/ui/` that copies the view model into HTML.
- **Camera_Source**: The component that owns the camera stream and its existing video element.
- **Mirror_View**: The player's own camera feed, flipped left to right, with the Skeleton_Overlay on top.
- **Skeleton_Overlay**: Bones and joints of the tracked pose drawn over the Mirror_View. A joint with low visibility is drawn dimmed.
- **Live_Frame**: The current PoseFrame from the pose tracker. It reaches the scene and the overlay as a separate argument, never as a Render_State field.
- **Large_Mode**: Mirror_View placement while the Render_State is framing, calibrating or get-ready: centred, about 45vh tall.
- **Step_Mode**: Mirror_View placement during a Move step: bottom centre, about 30vh tall, in the Shadow_Gap.
- **Compact_Band**, **Left_Panel**, **Right_Panel**, **Shadow_Gap**, **Intro_Card**, **Fit_Sizes**, **Mute**: As defined in the haunted-ui-and-audio spec. Fit_Sizes are the eight tested viewport sizes. Mute is the Mute_Button and the M key.
- **Flash_Rule**: The haunted-ui-and-audio rule that nothing flashes more than 3 times in any second.
- **Camera_Mode**: Play with camera. **Keyboard_Mode**: Play with keyboard.
- **Speech_Module**: The thin module that speaks utterances through `speechSynthesis`.
- **Speech_Planner**: The pure function `speechLines(prev, next)` that returns the lines to say between two Render_States, in the manner of `cues()`.
- **Local_Voice**: A `SpeechSynthesisVoice` whose `localService` is true.
- **Form_Meter**: The bar (rep moves) or the status word (hold moves) that shows how close the player's pose is to counting.
- **Meter_Value**: A number from 0 to 1: 0 standing, 1 at the enter threshold.
- **Enter_Threshold**: The detector's active threshold at which a rep begins. **Hold_Tolerances**: The tolerances the Detector uses for entering a hold and for keeping it.
- **Lunge_Hint**: The line "Keep your back leg long." defined in `src/session/texts.ts`.
- **Live_Site**: https://roshanoommenreji.github.io/pulari/

## Requirements

### Requirement 1: Global constraints

**User Story:** As the author, I want this spec to leave the detector and the rules of play alone, so that the feedback cannot change what counts as a rep.

#### Acceptance Criteria

1. THE Game SHALL leave every file under `src/detector/` unchanged and pure. [unit]
2. THE Game SHALL keep every threshold, target and timer at its current value. [unit]
3. THE Game SHALL add no dependency to `package.json`. [build]
4. THE Game SHALL make no network request other than loading its own static files. [build]
5. THE Game SHALL change `src/session/` only in `texts.ts` and in named view-model presentation fields. [unit]
6. THE Game SHALL put every new in-game line in `src/session/texts.ts`, each following culture.md and safety.md (correct move names, no shame, a gentler option offered). [unit]
7. WHEN a slice is finished, THE author SHALL run the four checks, make one commit with the test counts in the message, push to `origin main` and confirm a green CI run before the next slice. [manual]

### Requirement 2: Mirror camera view (slice 1)

**User Story:** As a player, I want to see myself with my tracked skeleton, so that I know the game sees me and where to stand.

#### Acceptance Criteria

1. WHILE the game is in Camera_Mode and the Mirror_View is on, THE Pulari_Scene SHALL draw the camera feed flipped left to right with the Skeleton_Overlay on top, using bones and joints of the Live_Frame. [unit]
2. WHEN a joint of the Live_Frame has visibility below the Detector's visibility threshold, THE Skeleton_Overlay SHALL draw that joint and its bones dimmed. [unit]
3. THE Mirror_View SHALL reuse the Camera_Source's existing video element and THE Game SHALL call `getUserMedia` exactly once per camera start. [unit]
4. WHILE the Render_State is framing, calibrating or get-ready, THE Mirror_View SHALL be in Large_Mode: centred, 45vh tall with a tolerance of 5vh. [layout]
5. WHILE the Render_State is a Move step, THE Mirror_View SHALL be in Step_Mode: bottom centre, within the Shadow_Gap, 30vh tall with a tolerance of 3vh, replacing the joint-only Shadow. [layout]
6. WHILE the Render_State is the Intro_Card, breath or dawn, or the game is in Keyboard_Mode, THE Mirror_View SHALL be hidden. [unit]
7. WHEN the player presses the "Camera view" button or the V key, THE Overlay_Layer SHALL toggle the Mirror_View. [unit]
8. WHEN a session starts, THE Mirror_View SHALL be on, and THE Game SHALL not store the setting. [unit]
9. THE Mirror_View SHALL not overlap the sun, a ghost or any text at any Fit_Size. [layout]
10. IF the Step_Mode height of 30vh does not fit the Shadow_Gap at a Fit_Size, THEN THE Mirror_View SHALL use the layout-only fallback chosen in the design, which hides the least and never shrinks text. [layout]
11. THE Mirror_View SHALL draw frames to the screen only: THE source SHALL contain no `getImageData`, `toDataURL`, `toBlob`, `captureStream` or `MediaRecorder` call, and no code that sends a frame anywhere. [unit]
12. THE Notice SHALL keep the sentence "No video leaves your browser." unchanged, and THE sentence SHALL stay true. [unit]
13. THE Mirror_View SHALL follow the Flash_Rule. [unit]

### Requirement 3: Spoken guidance (slice 2)

**User Story:** As a player who is looking at my body and not at the screen, I want the game to tell me what to do, so that I can follow without reading.

#### Acceptance Criteria

1. THE Speech_Module SHALL speak only with a Local_Voice, preferring `en-IN`, then any English voice. [unit]
2. IF no Local_Voice in English exists, THEN THE Speech_Module SHALL stay silent and THE Game SHALL continue to work. [unit]
3. WHEN voices load after startup, THE Speech_Module SHALL pick a voice by the same rule. [unit]
4. THE Speech_Module SHALL not speak before the first user gesture. [unit]
5. THE Speech_Module SHALL speak one utterance at a time. WHEN a newer instruction arrives, THE Speech_Module SHALL cancel a stale utterance. [unit]
6. WHEN a rep count arrives while an instruction is speaking, THE Speech_Module SHALL drop the count. [unit]
7. THE Speech_Planner SHALL be a pure function of the previous and the next Render_State, and its lines SHALL come from `src/session/texts.ts`, each at most 15 words. [unit]
8. FOR ALL Render_States `s`, `speechLines(s, s)` SHALL return no line. [property]
9. WHEN the framing screen appears, THE Speech_Planner SHALL return "Step back until your whole body is in view." WHEN calibrating begins, "Stand still, arms at your sides." WHEN get-ready begins, "Get ready." [unit]
10. WHEN an Intro_Card appears, THE Speech_Planner SHALL return "Next: <move name>." followed by one short how-to line for that move, using the correct move names. [unit]
11. WHEN a rep is counted, THE Speech_Planner SHALL return the count word ("One", "Two", and so on). [unit]
12. WHEN a hold starts, THE Speech_Planner SHALL return "Hold." WHEN a hold ends, "Done." [unit]
13. WHEN the side changes to right, THE Speech_Planner SHALL return "Now the right side." WHEN it changes to left, "Now the left side." [unit]
14. WHEN a hint appears, THE Speech_Planner SHALL return the hint text, and THE Speech_Planner SHALL return the same hint at most once per 8 s. [unit]
15. WHEN the skip offer appears, THE Speech_Planner SHALL return "No rush. Moving on soon." [unit]
16. WHEN a breath in or breath out begins with the lamp, THE Speech_Planner SHALL return "Breathe in." or "Breathe out." [unit]
17. THE Speech_Planner SHALL expose one hook point for the dawn line and SHALL return no dawn line in this spec. [unit]
18. WHILE Mute is on, THE Speech_Module SHALL be silent. WHEN Mute turns on during an utterance, THE Speech_Module SHALL cancel it. [unit]
19. WHILE an utterance is speaking, THE Audio_Engine SHALL duck the cue sounds. [unit]
20. THE Speech_Module SHALL be tested with a fake `speechSynthesis`. [unit]
21. THE README section "Art and sound sources" SHALL gain the sentence: spoken prompts use the browser's built-in text-to-speech, with local voices only. [unit]
22. THE Game SHALL make no network request for speech. [build]

### Requirement 4: Form meter (slice 3)

**User Story:** As a player, I want to see how close my pose is to counting, so that I can adjust without guessing.

#### Acceptance Criteria

1. WHILE the game is in Camera_Mode and the Render_State is a rep move, THE Right_Panel SHALL show a bar under the count: Meter_Value 0 when standing and 1 at the Enter_Threshold, a marker at the Enter_Threshold, and a gold fill past it. [unit]
2. THE Meter_Value SHALL be computed in `src/game` from the Detector's exported pure functions (`getRepMove(...).sample`, `measureFrame`, the active thresholds and the calibration profile). [unit]
3. WHILE the Render_State is a hold move in Camera_Mode, THE Right_Panel SHALL show "In position" in gold when HOLD_EVALUATORS accept the pose, and "Adjust" in plain colour otherwise. [unit]
4. THE Form_Meter SHALL use the Hold_Tolerances the Detector is using: the entry tolerance before the hold and the keep tolerance while holding. [unit]
5. WHEN the player's own knee is past the Enter_Threshold in a lunge and `enterAllowed` is false because the other knee is also bent, THE Overlay_Layer SHALL show the Lunge_Hint and THE Speech_Module SHALL say it. [unit]
6. THE Game SHALL show the Lunge_Hint at most once per 8 s. [unit]
7. WHEN the Live_Frame changes, THE Form_Meter SHALL update within 150 ms. [unit]
8. THE Form_Meter SHALL use no red and no failure words. [unit]
9. THE Live_Frame SHALL reach the scene and the overlay as a separate argument and not as a Render_State field. [unit]
10. WHILE the game is in Keyboard_Mode, THE Game SHALL show no Form_Meter. [unit]
11. WHILE the build is a development build, THE Game SHALL log the Meter_Value and the threshold once per second, and for a lunge also both knee angles and the blocked reason. [unit]
12. THE production build in `dist` SHALL contain none of the development logging code. [build]
13. THE Form_Meter SHALL follow the Flash_Rule. [unit]

### Requirement 5: Deploy and live check (slice 4)

**User Story:** As the author, I want the finished feedback running on GitHub Pages, so that judges can play it.

#### Acceptance Criteria

1. WHEN a commit is pushed to `origin main`, THE existing `ci.yml` deploy job SHALL publish the build to the Live_Site. [build]
2. WHEN the deploy finishes, THE Live_Site page SHALL respond with HTTP 200, and THE art files and the MediaPipe files SHALL respond with HTTP 200. [manual]
3. THE Live_Site page SHALL contain the CSP meta tag, and THE page SHALL request only the `roshanoommenreji.github.io` origin. [manual]
4. WHEN Keyboard_Mode starts on the Live_Site, THE Game SHALL reach the first move. [manual]
5. WHERE Chrome's fake camera device can be driven, THE author SHALL start Camera_Mode on the Live_Site and confirm that framing shows the Mirror_View. [manual]
6. IF the fake camera cannot be driven, THEN THE author SHALL report that the camera check was not done and why. [manual]

## Open points decided

1. **Voice choice.** Only voices with `localService === true`, `en-IN` first, then any English. Reason: privacy.md says nothing leaves the browser, and network voices send the text to a server.
2. **Rep count dropping.** A count is dropped when an instruction is speaking and replaces an older unspoken count. Reason: the player needs the instruction more than the number, which is also on screen.
3. **Hint rate limit.** The 8 s limit applies per hint kind and is kept by the Speech_Planner's caller, not by the Render_State. Reason: `speechLines` stays pure, and time enters as a plain argument.
4. **Mirror_View on a dark background.** The feed is drawn semi-opaque with a plain border, no glow. Reason: it must not look like a flash or hide the haunted art. The exact style is for the design.
5. **Camera_Mode on the Intro_Card.** The Mirror_View is hidden there, as the brief says, because the Intro_Card shows the figure to copy. Reason: two pictures of a body compete.
6. **Lunge_Hint scope.** The hint is shown only for the lunge, and does not change what counts. Reason: the author's report of an uncounted right-leg-forward lunge needs visibility first; a fix would change the Detector and is out of scope.
7. **Dawn speech.** Only a hook point is built. Reason: spec 6 owns the dawn line.
8. **Meter on low-visibility frames.** When the needed joints are below the visibility threshold, the Form_Meter holds its last value and shows no gold. Reason: a jump to a wrong value would mislead.
9. **Speech start.** Speech starts after the first click on "I understand" or any later key or click. Reason: browsers block speech before a user gesture.
10. **Fake camera check.** Tried once with Chrome's `--use-fake-device-for-media-stream` flags. Reason: it is the only camera check available without a person.
