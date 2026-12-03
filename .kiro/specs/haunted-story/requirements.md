# Requirements Document

## Introduction

Spec 6 of Pulari, `haunted-story`, gives the game a story and stakes, then makes the guide figure a character. The player should feel that the ghosts are coming and that only their effort sends them away. The stakes are real but kind: no fail screen, no jump scare, no blame, and the sun always rises. The spec builds on spec 5 `player-feedback`, whose spoken-guidance voice (Speech_Module) and Speech_Planner it reuses, and it fills spec 5's dawn speech hook point.

Slices, each ending with `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` passing, one commit with the test counts, a push to `origin main` and a green CI run:

- Slice 4: Story_Opening and phase narration (Requirements 2 and 3).
- Slice 5: Stakes, Lean_In, the ending and the spec updates (Requirements 4 to 8).
- Slice 6: Character_Figure (Requirement 9).
- Final: deploy, live check and screenshots (Requirement 10).

Test tags: [unit], [property], [layout], [build], [manual].

Out of scope: seated mode, floor poses, jumping, accounts, backend, analytics, any recorded audio file, any new image file, any change to the detector, the session machine, the sun or the streak.

## Glossary

- **Pulari**: The browser game. In requirements the name "the Game" refers to it.
- **Detector**: The pure code in `src/detector/`.
- **Session_Machine**: The pure state machine in `src/session/`. **Render_State**: Its pure published object. **Pulari_Scene**: The Phaser scene in `src/game/pulariScene.ts`. **Overlay_Layer**: The DOM layer in `src/ui/`.
- **Speech_Module**, **Speech_Planner**, **Local_Voice**, **Mute**: As defined in the player-feedback spec. Speech_Planner is `speechLines(prev, next)`.
- **Cue_Function**, **Cue**, **Audio_Engine**, **Voice_Budget**, **Caption**, **Flash_Rule**, **Reduced_Motion**, **Effects_Level**, **Fit_Sizes**, **Sun_Path**, **Ghost_Boxes**, **Intro_Card**, **Compact_Band**, **Left_Panel**, **Right_Panel**, **Dock_Panel**, **Figure**: As defined in the haunted-ui-and-audio and game-session specs.
- **Mirror_View**, **Form_Meter**, **Large_Mode**, **Step_Mode**: As defined in the player-feedback spec.
- **Story_Opening**: The narrated opening on the night scene, shown after the notice is acknowledged and before the mode choice.
- **Story_Lines**: The seven lines of the opening, numbered 1 to 7 in the order of Requirement 2, criterion 1. The **Short_Opening** is lines 1, 5 and 7.
- **Subtitle**: The on-screen text of a Story_Line or of a narration line, shown line by line.
- **Story_Schedule**: The pure table in `src/game` that gives each Story_Line its start offset and its ghost fade-in, independent of speech events.
- **Ghost_Group**: The three moves that belong to one ghost, in routine order: Yakshi moves 1 to 3 (Gaja vadivu, Ashva vadivu, Gentle Kalari leg swing), Odiyan moves 4 to 6 (Side dodge, Pranamasana, Hasta Uttanasana), Chathan moves 7 to 9 (Standing forward bend, Virabhadrasana II, Vrikshasana).
- **Completed_Move**: A move whose progress reached 1 while it was the current move. **Skipped_Move**: Any other move of the routine.
- **Move_Tracker**: The pure function in `src/game` that folds consecutive Render_States into the set of Completed_Moves.
- **Ghost_Fate**: For one ghost, `banished` (at least 2 of its 3 moves are Completed_Moves) or `escaped`. The pure function `ghostFates` in `src/game` computes the three fates.
- **Lean_In**: The slow approach of the current move's ghost after the Lean_Wait without progress.
- **Lean_Wait**: 8 s without a Progress_Event during a Lean_In step. **Lean_Duration**: 6 s (12 s for a balance hold). Both are presentation-side durations in `src/game`.
- **Lean_In_Step**: The playing and hinted steps of a move, in camera mode or keyboard mode.
- **Progress_Event**: A counted rep, a held second, a hold-complete or a completed side.
- **Balance_Hold**: A Vrikshasana or Virabhadrasana II hold.
- **Lean_Line**: The spoken line "She's coming closer. Keep moving." (Yakshi) or "He's coming closer. Keep moving." (Odiyan, Chathan).
- **Escape_Caption**: The line "Tomorrow night, then." shown for an escaped ghost.
- **Dawn_Result**: The spoken and subtitled result sentence at dawn, built from the three Ghost_Fates.
- **Ghost_Portraits**: The three small ghost images in the dawn Dock_Panel, each labelled "Banished" or "Slipped away".
- **Character_Figure**: The solid, code-drawn person that replaces the glowing stick figure on the Intro_Card and the calibration card.
- **Mundu**: The white cloth drawn from the waist to the knees on the Character_Figure.
- **Live_Site**: https://roshanoommenreji.github.io/pulari/

## Requirements

### Requirement 1: Global constraints

**User Story:** As the author, I want this spec to change the story and not the rules of counting, so that nothing alters what counts as a rep or a hold.

#### Acceptance Criteria

1. THE Game SHALL leave every file under `src/detector/` unchanged and pure. [unit]
2. THE Game SHALL keep every threshold, target and timer of the Detector and of the Session_Machine at its current value. [unit]
3. THE Game SHALL add the durations Lean_Wait, Lean_Duration, the Story_Schedule and the dawn narration delay only as named constants in `src/game`. [unit]
4. THE Game SHALL add no dependency to `package.json`. [build]
5. THE Game SHALL make no network request other than loading its own static files. [build]
6. THE Game SHALL change `src/session/` only in `texts.ts` and in named view-model presentation fields. [unit]
7. THE Game SHALL leave the sun height maths and the Streak_Logic unchanged. [unit]
8. THE Game SHALL put every new in-game line in `src/session/texts.ts`, each following culture.md and safety.md (correct move names, no shame for missed reps, a gentler option offered, no religious symbol, Chathan never a deity). [unit]
9. THE Game SHALL show no fail screen, no jump scare, no scream, no red and no text that blames the player. [manual]
10. WHEN a slice is finished, THE author SHALL run the four checks, make one commit with the test counts, push to `origin main` and confirm a green CI run before the next slice. [manual]

### Requirement 2: Story opening (slice 4)

**User Story:** As a player, I want a short story before the routine, so that I know why I am exercising and what the ghosts are.

#### Acceptance Criteria

1. THE texts file SHALL hold these seven Story_Lines verbatim: (1) "Every night, when the last lamp in the tharavad goes out, they come back." (2) "Yakshi, who waits in the pala tree, combing her long hair." (3) "Odiyan, who can become any animal in the dark." (4) "And Chathan, who hides your things and laughs about it." (5) "They fear only one thing: the morning sun." (6) "This morning, the sun needs your help." (7) "Stand up. Use the old Kalari stances. Raise the sun before they reach you." [unit]
2. WHEN the player acknowledges the notice, THE Game SHALL show the Story_Opening on the night scene before the mode choice, and THE Game SHALL request no camera permission before the mode choice. [unit]
3. THE Story_Schedule SHALL start Story_Lines 1 to 7 at fixed offsets from the start of the opening, with a total length of 30 s with a tolerance of 3 s, and SHALL not depend on any speech event. [unit]
4. WHILE the Story_Opening runs, THE Pulari_Scene SHALL fade in Yakshi when Story_Line 2 starts, Odiyan when Story_Line 3 starts and Chathan when Story_Line 4 starts, each over 1.5 s. [unit]
5. WHILE the Story_Opening runs, THE Overlay_Layer SHALL show each Story_Line as a Subtitle that types in letter by letter within the first 60% of the line's slot, and the Subtitle SHALL stay until the next line starts. [unit]
6. WHERE Reduced_Motion is set, THE Overlay_Layer SHALL show each Subtitle whole at the start of its slot, and THE Pulari_Scene SHALL fade the ghosts over 3 s. [unit]
7. WHILE the Story_Opening runs and a Local_Voice exists and Mute is off, THE Speech_Module SHALL speak each Story_Line at the start of its slot with rate 0.9 and pitch 0.85, using the voice choice of player-feedback requirement 3. [unit]
8. IF Mute is on or no Local_Voice exists, THEN THE Game SHALL show the Subtitles on the same Story_Schedule and speak nothing. [unit]
9. WHILE the Story_Opening runs, THE Audio_Engine SHALL play a slow drone and one soft drum hit at the start of Story_Line 5, both synthesised in code and counted in the Voice_Budget. [unit]
10. THE Story_Opening sound and picture SHALL follow the Flash_Rule, and the drum SHALL have a peak gain no higher than the loudest existing Cue. [unit]
11. WHEN the player presses Enter, presses S or presses the Skip button during the Story_Opening, THE Game SHALL end the opening, cancel any speech and show the mode choice. [unit]
12. WHEN the opening starts, THE Game SHALL ignore Enter and S for the first 400 ms, so that the key that acknowledged the notice does not skip it. [unit]
13. WHEN the Story_Opening ends by time or by Skip, THE Game SHALL show the mode choice at once. [unit]
14. WHEN the player presses Esc or the Stop button during the Story_Opening, THE Game SHALL end the session at once with no narration, as on any other Stop screen. [unit]
15. WHERE the stored Streak_Record is valid and its `currentStreak` is above 0, THE Game SHALL show the Short_Opening, with the same schedule rules and a total length of 14 s with a tolerance of 3 s. [unit]
16. WHEN the stored Streak_Record is missing or invalid, THE Game SHALL show the full opening. [unit]
17. THE Story_Opening SHALL fit the viewport at all eight Fit_Sizes, with the Subtitle and the Skip button never overlapping the Mute button or the ghosts at rest. [layout]
18. THE Story_Opening SHALL read well and sound calm when played through once at 1366 by 650 and 1920 by 1080 with sound on and with sound off. [manual]

### Requirement 3: Phase narration (slice 4)

**User Story:** As a player who is looking at my body and not the screen, I want the game to tell me when the phase changes, so that I know the ghosts are losing ground.

#### Acceptance Criteria

1. WHEN the Render_State enters the yoga phase, THE Speech_Planner SHALL return "They are weakening. Now raise the sun." before any other line of the same transition. [unit]
2. WHEN the Render_State enters the breath phase, THE Speech_Planner SHALL return "Breathe with the lamp. First light is coming." before any other line of the same transition. [unit]
3. THE two lines SHALL live in `src/session/texts.ts`, each at most 15 words. [unit]
4. WHEN the Speech_Planner returns a phase line and further lines for the same transition, THE Speech_Module SHALL speak them in that order and SHALL not cancel the phase line with a later line of the same transition. [unit]
5. FOR ALL Render_States `s`, `speechLines(s, s)` SHALL still return no line. [property]

### Requirement 4: Stakes and ghost fates (slice 5)

**User Story:** As a player, I want my effort to decide whether each ghost leaves, so that the routine matters.

#### Acceptance Criteria

1. THE Game SHALL assign the nine moves to ghosts by the Ghost_Groups, in routine order. [unit]
2. THE Move_Tracker SHALL treat a move as a Completed_Move only if the move's progress reached 1 in some Render_State in which that move was the current move. [unit]
3. THE Move_Tracker and `ghostFates` SHALL be pure functions of consecutive Render_States, in `src/game`, with no clock, DOM or storage. [unit]
4. WHEN at least 2 of a ghost's 3 moves are Completed_Moves, THE `ghostFates` function SHALL return `banished` for that ghost, and otherwise `escaped`. [unit]
5. FOR ALL sets of Completed_Moves, THE `ghostFates` function SHALL return `banished` for a ghost if and only if its Ghost_Group holds at least 2 Completed_Moves. [property]
6. FOR ALL routine paths played through the Session_Machine, THE Move_Tracker SHALL count each move at most once and SHALL never count a Skipped_Move. [property]
7. WHEN the player presses Skip, THE Session_Machine SHALL credit the sun for the skipped move exactly as before, so that the sun still rises. [unit]
8. WHILE the routine runs, THE Pulari_Scene SHALL draw each ghost no fainter than a presence floor of 0.3, and no ghost SHALL dissolve before dawn. [unit]
9. WHEN the Render_State becomes the dawn screen, THE Cue_Function SHALL return one `ghostFlee` Cue for each ghost, and SHALL return no `ghostFlee` Cue for any earlier state. [unit]
10. THE Game SHALL let the Streak_Logic count every finished session whatever the Ghost_Fates, and a Stop or Esc before dawn SHALL produce no Ghost_Fate and no narration. [unit]
11. THE Game SHALL show no text, sound or picture for a Skipped_Move other than what Requirement 7 and the existing Cue_Function give. [unit]

### Requirement 5: Lean-in (slice 5)

**User Story:** As a player, I want to feel the ghost coming closer when I stop, so that I want to keep moving, without being frightened.

#### Acceptance Criteria

1. WHILE a Lean_In_Step runs and no Progress_Event has occurred for Lean_Wait, THE Pulari_Scene SHALL move the current move's ghost closer over Lean_Duration, growing it by at most 25% and moving it toward the horizontal centre by at most 15% of the scene width. [unit]
2. WHEN a Progress_Event occurs during a Lean_In, THE Pulari_Scene SHALL ease the ghost back to its rest position over 1.5 s and THE Lean_Wait SHALL start again. [unit]
3. WHILE a Lean_In runs, THE Audio_Engine SHALL raise the drone by at most 3 dB over Lean_Duration, and SHALL lower it back over 1.5 s on the next Progress_Event, within the Voice_Budget. [unit]
4. WHILE a Lean_In runs, THE Pulari_Scene SHALL flicker the house lamps with a brightness change of at most 10% per update and at most 2 changes per second. [unit]
5. WHEN a Lean_In begins and the current move has not yet had a Lean_Line, THE Speech_Planner caller SHALL return the Lean_Line of the current move's ghost, once per move at most. [unit]
6. THE Lean_Line texts SHALL live in `src/session/texts.ts` verbatim as in the Glossary. [unit]
7. FOR ALL Lean_In states, THE ghost box SHALL not intersect the Sun_Path, any text panel, the Mirror_View, the Form_Meter or the rest box of another ghost, at the eight Fit_Sizes. [layout]
8. IF the 25% growth or the 15% shift would break criterion 7 at a Fit_Size, THEN THE design SHALL reduce the limits for that Ghost and Fit_Size, and the reduced limits SHALL be written in `design.md` with the reason before the code. [layout]
9. THE Lean_In SHALL move at no more than 4% of the scene width per second, with no sudden movement, no scream and no flash. [unit]
10. WHILE the current move is a Balance_Hold, THE Lean_In SHALL run at half speed (Lean_Duration 12 s) and THE Game SHALL speak no Lean_Line. [unit]
11. WHERE Reduced_Motion is set, THE Pulari_Scene SHALL not move or scale the ghost and SHALL change only its opacity gently, by at most 10% per update. [unit]
12. WHILE the step is an Intro_Card, get-ready, recalibrating, the Skip_Offer, breath or dawn, THE Lean_In SHALL not start, and WHEN the step changes to one of these during a Lean_In, THE ghost SHALL ease back to rest over 1.5 s. [unit]
13. WHILE Mute is on, THE Game SHALL still show the Lean_In picture and SHALL speak no Lean_Line. [unit]
14. FOR ALL sequences of Progress_Events and ticks, THE Lean_In amount SHALL stay within 0 and 1 and SHALL be 0 whenever the time since the last Progress_Event is under Lean_Wait. [property]
15. THE Lean_In SHALL work in camera mode and in keyboard mode, with a Progress_Event in keyboard mode being a key-driven rep or held second. [unit]

### Requirement 6: Ending (slice 5)

**User Story:** As a player, I want the dawn to tell me honestly which ghosts I sent away and which slipped off, so that I know what my effort did, without being told I failed.

#### Acceptance Criteria

1. WHEN the dawn screen starts, THE Pulari_Scene SHALL dissolve each banished ghost into light as it does now, with that ghost's existing Caption. [unit]
2. WHEN the dawn screen starts, THE Pulari_Scene SHALL make each escaped ghost retreat into the trees over 2.5 s and show the Escape_Caption instead of its banish Caption. [unit]
3. THE Pulari_Scene SHALL stagger the three ghosts by 700 ms in the order Yakshi, Odiyan, Chathan. [unit]
4. WHEN the dawn screen starts, THE Overlay_Layer SHALL show the Ghost_Portraits, each labelled "Banished" or "Slipped away" in text, with no red and with the state carried by the text and not by colour alone. [unit]
5. THE Dawn_Result SHALL be built by a pure function of the three Ghost_Fates, with these texts: all banished "First light. All three are gone. The tharavad is yours again."; none banished "First light. They slipped into the trees, until tomorrow night."; otherwise "First light. <banished names> fled. <escaped names> slipped into the trees, until tomorrow night." [unit]
6. THE name joining SHALL list names in the order Yakshi, Odiyan, Chathan and join two names with "and" ("Yakshi and Odiyan"). [unit]
7. WHEN the dawn screen starts, THE Speech_Planner hook point of player-feedback requirement 3, criterion 17 SHALL return the Dawn_Result, and THE Speech_Module SHALL speak it 1.5 s after the dawn screen starts, and THE Overlay_Layer SHALL show it as a Subtitle. [unit]
8. IF Mute is on or no Local_Voice exists, THEN THE Overlay_Layer SHALL still show the Dawn_Result Subtitle. [unit]
9. THE Dawn_Result and the Ghost_Portraits SHALL fit the dawn Dock_Panel and the viewport at all eight Fit_Sizes, with no overlap of the sun, the streak line or the Continue button. [layout]
10. THE streak line, "Come back tomorrow" and Continue SHALL stay unchanged. [unit]
11. FOR ALL combinations of three Ghost_Fates, THE Dawn_Result SHALL contain every ghost name exactly once, except the all-banished and none-banished texts, and SHALL be at most 25 words. [property]
12. THE Dawn_Result and the labels SHALL contain no word of blame or failure ("failed", "lost", "missed", "bad", "weak"), checked by the existing text denylist. [unit]
13. WHEN the player presses Stop or Esc before dawn, THE Game SHALL start no narration and cancel any speech. [unit]

### Requirement 7: Spec updates (slice 5)

**User Story:** As a maintainer, I want every rule this spec changes written down in the specs it changes, so that nothing changes silently.

#### Acceptance Criteria

1. BEFORE any slice 5 code, THE author SHALL update the game-session criteria that say every ghost's presence is 0 at dawn (Requirement 16, criterion 4) and that a skipped move has no effect on the ghosts, and SHALL add a note that a skipped move no longer banishes its ghost (Requirement 13, criteria 3 and 4, wording kept for the sun and the streak). [manual]
2. BEFORE any slice 5 code, THE author SHALL update the haunted-ui-and-audio criteria on ghost fleeing during the routine and at dawn (Requirement 6, criteria 1, 3, 7 and 8; Requirement 7, criterion 7; Requirement 9, criterion 7; Requirement 15, criterion 4) and on "no penalty for a missed rep" (Requirement 6, criterion 9; Requirement 16, criterion 5). [manual]
3. EACH updated criterion SHALL carry the reason "The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises." [manual]
4. THE updated criteria SHALL keep that a missed rep or a broken hold shows no red, no shake and no negative text. [unit]

### Requirement 8: Cut order

**User Story:** As the author, I want a fixed order in which to cut work if time runs short, so that the safe and essential parts survive.

#### Acceptance Criteria

1. IF time runs short, THEN THE author SHALL cut in this order: (1) the Short_Opening of repeat sessions, (2) the lamp flicker, (3) the Ghost_Portraits, keeping the spoken Dawn_Result, (4) the Mundu, keeping the solid body. [manual]
2. THE author SHALL never cut the Mirror_View, the spoken guidance, the Form_Meter, the safety limits of the Lean_In (Requirement 5, criteria 7 to 12) or Stop and Esc. [manual]
3. WHEN something is cut, THE commit message and the checkpoint report SHALL say what was cut and why, and `requirements.md` SHALL mark the cut criterion as "cut". [manual]

### Requirement 9: Character figure (slice 6)

**User Story:** As a player 2 m from the screen, I want the guide to look like a person doing the move, so that I can copy it.

#### Acceptance Criteria

1. THE Character_Figure SHALL be drawn in code over the same joint positions as the current Figure, so that every figure threshold test stays valid. [unit]
2. THE existing figure tests (`tests/unit/figureThresholds.test.ts`, `calibrationFigureAngles.test.ts`) and the figure layout test SHALL pass unchanged. [unit]
3. THE Character_Figure SHALL draw tapered filled limbs, wider at the thigh and the upper arm, a filled torso and a head with simple hair. [manual]
4. THE Character_Figure SHALL draw a lamp-gold outline and a soft glow. [manual]
5. THE Character_Figure SHALL draw a white Mundu from the waist to the knees that follows the hips and the knees. [manual]
6. THE Character_Figure SHALL show a front or three-quarter view, as now, and SHALL show nothing sacred and no specific real person. [manual]
7. THE Character_Figure SHALL read as a person doing the move from about 2 m at 1366 by 650 and 1920 by 1080. [manual]
8. THE Character_Figure SHALL follow the Flash_Rule and the figure's Reduced_Motion behaviour of haunted-ui-and-audio. [unit]
9. THE Character_Figure SHALL fit the Figure_Reserve at all eight Fit_Sizes for all nine moves and both sides. [layout]
10. THE Character_Figure SHALL use no image file and no network request. [build]

### Requirement 10: Deploy and live check (final)

**User Story:** As the author, I want the finished story running on GitHub Pages and checked, so that judges can play it.

#### Acceptance Criteria

1. WHEN a commit is pushed to `origin main`, THE existing deploy job SHALL publish the build to the Live_Site. [build]
2. WHEN the deploy finishes, THE Live_Site page, the art files and the MediaPipe files SHALL respond with HTTP 200. [manual]
3. WHEN Keyboard_Mode starts on the Live_Site, THE Game SHALL show the Story_Opening, then the mode choice, and SHALL reach the first move. [manual]
4. WHERE Chrome's fake camera device can be driven, THE author SHALL start Camera_Mode on the Live_Site and confirm the Mirror_View. [manual]
5. IF the fake camera cannot be driven, THEN THE author SHALL report that the camera check was not done and why. [manual]
6. THE author SHALL save screenshots at 1366 by 650 and 1920 by 1080 into the git-ignored `.vitest/shots/`: the Story_Opening, the Mirror_View framing, a playing step with the Form_Meter, three Intro_Cards (Gaja vadivu, Vrikshasana, Virabhadrasana II) and the dawn result. [manual]
7. THE author SHALL commit no screenshot and no file of `.vitest/`. [manual]

## Open points decided

1. **Opening is not a session state.** The opening is a layer of `src/game` and `src/ui` shown between the acknowledged notice and the mode choice, while the Session_Machine already sits in the mode choice. Reason: the brief allows `src/session` to change only in texts and presentation fields. Esc acts as Stop, as on the mode choice.
2. **Opening length and timing.** Seven slots, about 30 s in total (about 4 to 5 s each). The Short_Opening is about 14 s. Timing comes from a fixed table, not from speech events, so a silent player sees the same pace.
3. **Narration voice.** Rate 0.9 and pitch 0.85 for the Story_Lines. Reason: slightly slower and lower reads as a storyteller. The other guidance keeps its spec 5 values.
4. **Repeat sessions.** "Streak above 0" means a valid stored Streak_Record with `currentStreak` of at least 1, read once when the opening starts. Reason: it needs no new storage and no change to the Streak_Logic. This is the first item to cut.
5. **Esc and Enter.** Enter and S skip. Esc is Stop, since Stop must end at once everywhere. The first 400 ms ignore Enter and S, matching the Input_Guard.
6. **Ghosts do not dissolve before dawn.** The existing presence still lowers with effort, but the scene draws it no fainter than 0.3 and the `ghostFlee` Cue comes only at dawn. Reason: a ghost that has already fled could not "escape", and the fate depends on all three moves.
7. **Completed or skipped.** A move is completed if its progress reached 1 while it was current. Reason: the Session_Machine credits the sun the same either way, so the pure function must read progress from the published states. The exact Render_State field is for the design.
8. **Lean_In steps.** It runs only on playing and hinted steps. Not on the Intro_Card (no movement is expected yet), get-ready or recalibrating (the player is repositioning), the Skip_Offer (the game is already offering rest, so the ghost holds still), breath or dawn. A pause does not exist in the session; recalibration is the nearest case. Reason: pressure belongs only where the player is expected to move.
9. **Lean_In strength.** Push-back takes 1.5 s, drone rise at most 3 dB, lamp flicker at most 2 changes per second. The 25% and 15% figures are upper bounds that the layout test may lower per ghost and size. Odiyan stands at the centre, so he grows and does not shift sideways.
10. **Hold progress.** A held second is a Progress_Event, so a player holding a pose is never pushed by the ghost. A broken hold starts the wait again.
11. **Balance holds.** Half speed (12 s) and no spoken line, because a startled balance pose is a fall risk (safety.md).
12. **Name joining.** "Yakshi and Odiyan", in routine order. A list of three occurs only in the all-or-none texts, which are fixed.
13. **Escape caption.** One line, "Tomorrow night, then.", shown for every escaped ghost and not spoken. The spoken part is the Dawn_Result.
14. **Dawn narration timing.** Spoken 1.5 s after dawn starts, so the Captions and the dissolve start first. The Dawn_Result is also a Subtitle, so a silent player gets it.
15. **Phase lines before Intro_Card lines.** The planner returns the phase line first and the module speaks the lines of one transition in order. Reason: otherwise "Next: Pranamasana." would cancel "They are weakening."
16. **Streak.** Every finished session counts. A session with no banished ghost still gets the sun, the streak and a kind line. Stop before dawn has no result.
17. **Spec edits.** The edits to the game-session and haunted-ui-and-audio files are the first task of slice 5, not part of this document. Reason: the instruction was to write only this spec now. Requirement 7 names the criteria.
18. **Character_Figure scope.** It replaces the Intro_Card and calibration figures only, not the player Shadow, which stays joint-only.
