# Requirements Document

## Introduction

Haunted_UI is the look, the sound and the polish of Pulari for the Kiroween 2026 Costume Contest: the tharavad art, the rising sun, three ghosts with their own motion, a glowing figure for each of the nine moves, a joint-only player shadow, the title, the carved-wood overlay, the dawn screen, and a fully synthesised soundscape. It replaces the placeholders of the game-session spec. The game logic stays as it is: `src/detector` and `src/session` stay pure, and no threshold, target or timer changes.

The scene and the overlay read the Render_State only. Audio and animation cues come from one pure function that compares the previous Render_State with the next one. The one thing the Render_State lacks, the player's joints for the shadow, reaches the scene as a separate argument that the Session_Controller passes beside the Render_State. The Render_State gets no new field and `src/session` never sees pose data.

Every criterion ends with a tag naming how it is tested: `[unit]`, `[property]`, `[build]` or `[manual]` (checked by hand in a browser). The "Requirements to tests" table at the end summarises the tags. The design is in `design.md` in the same folder. Its "Analysis decisions" section lists every ambiguity found and how it was settled. Its "User decisions" section records the answers the user gave to the open items (the ghost captions, the title hook, the mute button, the supported window range and the bottom-docked cards of Title, Breath and Dawn). No decision is pending.

This spec owns the changes it makes to game-session constants and tests (the sun path, the ghost positions, the scene transform, the supported window range, the top edge of the Compact_Band, the fit sizes, the docked cards). Requirement 19 lists every game-session criterion and test it changes, and states that the game-session text sizes, the rest of the Compact_Band and the contrast rules stay.

A polish pass was added after this spec was accepted (task group 7 in `tasks.md`). It changes the sun's look (Requirement 3, criteria 8 to 12), the mist (Requirement 4, criteria 8 to 10), the size and style of the Intro_Card figure (Requirement 10, criteria 13 to 16), removes the small figure from the Compact_Step (Requirement 10, criterion 3, replaced) and adds an exception and new screenshots to Requirement 20 (criteria 1, 6 and 7). No existing requirement number changes. Replaced text is marked "Replaced" and kept for history. The pass changes no sun height maths (`sunY`, `SUN_Y_HIDDEN` 675, the sun path), no target, no timer and no threshold.

Out of scope: seated mode, floor poses, jumping, accounts, backend, analytics, any audio file, any image other than the ten files of Requirement 1, any new dependency, and any change to `src/detector/`, thresholds, targets or timers.

## Glossary

- **Pulari_Scene**: The single Phaser scene in `src/game/pulariScene.ts`. It draws the story from the Render_State and decides nothing.
- **Overlay_Layer**: The thin DOM layer in `src/ui/` that copies the view model into HTML.
- **Render_State**: The pure object of `src/session/renderState.ts` that the Pulari_Scene and the Overlay_Layer read. This spec adds no field to it: the player's joints (`shadow`) go to the scene as a separate argument.
- **Session_Controller**: The `src/game/sessionController.ts` component that publishes the Render_State every frame.
- **Art_Set**: The ten WebP files in `public/art/`: three full scenes (`tharavad-night.webp`, `tharavad-predawn.webp`, `tharavad-sunrise.webp`), three front layers with a transparent sky (`tharavad-night-front.webp`, `tharavad-predawn-front.webp`, `tharavad-sunrise-front.webp`), three ghosts (`ghost-yakshi.webp`, `ghost-odiyan.webp`, `ghost-chathan.webp`) and `lamp.webp`.
- **Full_Layer**: One of the three full scene images. **Front_Layer**: The matching image with a transparent sky, drawn in front of the sun so the house hides it.
- **Roofline**: The house ridge at y 0.52 of the scene, 562 in logical pixels (gable tip at about x 0.56, y 0.49). The house spans x 0.08 to 0.93 of the scene.
- **Cover_Transform**: The mapping from the 1920 by 1080 logical canvas to the viewport, in the pure function `coverTransform(W, H)`. At aspect ratio 1.53 or more: scale `max(W/1920, H/1080)`, centred horizontally, anchored to the bottom, with the vertical crop taken first from the top, at most 120 logical pixels, and the rest from the bottom. Below 1.53: scale `W/1652.4` (1652.4 is 1.53 times 1080), so the house width stays whole, anchored to the bottom.
- **House_Safe_Range**: The viewport aspect ratios from 1.53 to 2.25 (about 3:2 to 9:4), the supported range. In it the Cover_Transform shows the house from x 0.08 to 0.93 and never crops the top above logical y 120, so the sun at its highest (y 120) stays whole. Real browser windows are wider than 2:1: 1366 by 650 is 2.10 and 1920 by 945 is 2.03.
- **Sky_Fill**: The colour that fills the space above the scene when the aspect ratio is below 1.53. It is the top-row sky colour of the Full_Layers, blended with the same opacities as the layers.
- **Fit_Sizes**: The eight viewport sizes of the overflow and layout tests: 1366 by 768, 1920 by 1080, 1280 by 800, 1600 by 800, 1366 by 650, 1536 by 730, 1920 by 945 and 1280 by 670. The last four are added by this spec to game-session criterion 24.15.
- **Sun_Path**: As in game-session, now only the part of the sun's travel that is above the Roofline: the box x 850 to 1070, y 120 to 562.
- **Ghost_Boxes**: The three logical rectangles that hold each ghost image, scaled to Yakshi 440, Odiyan 430 and Chathan 370 logical pixels high, plus its largest motion, defined in `src/game/assets/storyMath.ts` (values in Requirement 5, criterion 6).
- **Cue**: One event derived from two Render_States: `rep`, `heldSecond`, `sideChange`, `moveComplete`, `ghostFlee`, `breathIn`, `breathOut`, `phaseChange`, `dawn` or `sessionReset`.
- **Cue_Function**: The pure function `cues(prev, next)` in `src/game/cues.ts` that returns the Cues between two Render_States.
- **Audio_Engine**: The Web Audio module in `src/game/audio/` that turns Cues and the Render_State into sound.
- **Voice_Budget**: The largest sum of the peak gains of all sounding voices at any moment.
- **Effects_Level**: One of `full`, `reduced`, `minimal` or `still`. It sets particle caps and motion.
- **Effects_Governor**: The pure function that lowers the Effects_Level when the frame rate stays under 30 for 3 s.
- **Reduced_Motion**: The browser setting `prefers-reduced-motion: reduce`.
- **Figure**: A glowing stick figure of one move, made of joint positions in code, with a Start_Pose and a Target_Pose.
- **Figure_Reserve**, **Compact_Band**, **Left_Panel**, **Right_Panel**, **Intro_Card_Region**: As defined in game-session.
- **Dock_Panel**: The bottom-centred, text-hugging panel that holds the title, breath and dawn screens (limits in Requirement 14, criterion 4).
- **Shadow**: The small mirrored figure of the player's tracked joints, drawn in the Shadow_Gap in camera mode.
- **Shadow_Gap**: The horizontal gap between the Left_Panel and the Right_Panel in a Compact_Step.
- **Caption**: A short line of ghost humour, spoken by the ghost about itself, drawn in the scene where the ghost was when it is banished.
- **Caption_Plaque**: The dark rectangle behind a Caption: at most 500 logical pixels wide and 148 high (two lines of 48 logical pixels), placed by the pure function `captionBox` (Requirement 6, criterion 5).
- **Mute_Button**: The always-visible icon-only button in the top right corner that toggles sound, with the accessible names "Mute sound" and "Unmute sound". The M key does the same.
- **Sun_Halo**: The warm radial gradient drawn behind the sun disc. Its radius is 2.5 times the disc radius (`SUN_RADIUS` 110, so 275 logical pixels before the dawn swell) and its alpha falls smoothly to 0 at that radius.
- **Sun_Colour**: The pure function `sunColour(sunHeight)` that gives the disc colour: deep orange at sun height 0, warm yellow at sun height 1.
- **Mist_Profile**: The pure function `mistAlpha(u)` that gives the mist's alpha at the normalised distance `u` from the mist's centre (0 at the centre, 1 at its boundary).

## Requirements

### Requirement 1: Art assets and loading

**User Story:** As a player, I want the haunted tharavad art to load from the game's own site, so that the game looks right and still works from a GitHub Pages sub-path.

**Design reference:** Art loading and paths; Network and CSP.

#### Acceptance Criteria

1. THE repository SHALL contain the ten files of the Art_Set in `public/art/` with exactly the names in the glossary, the three Full_Layers and three Front_Layers at 1920 by 1080 pixels, `ghost-yakshi.webp` at 472 by 971, `ghost-odiyan.webp` at 573 by 957, `ghost-chathan.webp` at 672 by 902 and `lamp.webp` at 359 by 935, and the ten files SHALL total at most 3,000,000 bytes. [unit]
2. THE Pulari_Scene SHALL build every art URL with one function, `artUrl(file)`, that returns `${import.meta.env.BASE_URL}art/${file}`, so that the URL has no leading `/` and no host. [unit]
3. THE production build SHALL contain the ten files at `art/<name>` with the same bytes as `public/art/`, and the built JavaScript and HTML SHALL name them only by the relative form of criterion 2. [build]
4. THE index page's Content-Security-Policy SHALL stay `connect-src 'self'`, with no other directive added and no host, scheme or `*`. [unit]
5. THE Pulari_Scene SHALL load the Art_Set with Phaser's image loader, and no art file SHALL come from another origin. [unit]
6. IF an image of the Art_Set fails to load, THEN THE Pulari_Scene SHALL draw the placeholder of `placeholders.ts` for that id and THE game SHALL stay playable. [unit]
7. WHILE the images are loading, THE page background SHALL be the night colour of `index.html`, and THE game SHALL start when the loader finishes or reports an error, whichever comes first. [manual]

### Requirement 2: Scene composition and framing

**User Story:** As a player, I want one coherent haunted house that fades from night to dawn, so that the progress I make is something I can see.

**Design reference:** Scene layers; Cover transform; Crossfade.

#### Acceptance Criteria

1. THE Pulari_Scene SHALL draw its layers in this order, back to front: Full_Layer, stars, sun, Front_Layer, mist, ghosts, lamp, effects. [unit]
2. THE Pulari_Scene SHALL set the opacity of the pre-dawn and sunrise Full_Layers and Front_Layers from the smoothed sun height, with the night layer always opaque, and the Full_Layer and the Front_Layer of one time of day SHALL always have the same opacity. [unit]
3. THE Pulari_Scene SHALL smooth the displayed sun height toward `story.sunHeight` with a time constant of 600 ms, so that the displayed value never overshoots its target, never moves away from it, and changes by less than 0.02 in one 16 ms frame. [unit]
4. WHEN the Render_State returns to the title after a Stop, THE Pulari_Scene SHALL set the displayed sun height to 0 at once. [unit]
5. THE Pulari_Scene SHALL cover the whole window with the Cover_Transform, anchored to the bottom and centred horizontally, so that on a window wider than 16:9 the top and then the bottom of the scene are cropped (criterion 9), on a window narrower than 16:9 and at least 1.53 the sides are cropped, and below 1.53 criterion 10 applies. [unit]
6. FOR ALL tested viewport sizes in the House_Safe_Range (the eight Fit_Sizes and the two sizes at aspect 1.53 and 2.25), THE Cover_Transform SHALL show the house from x 0.08 to 0.93, SHALL crop no more than 120 logical pixels from the top, and SHALL show every y from 120 to 960 of the scene. [unit]
7. THE Pulari_Scene SHALL be bottom-anchored through the canvas element's CSS position (left, top, width and height computed from `coverTransform`) and not through a Phaser centring option. [manual]
8. THE Pulari_Scene SHALL fade the stars out as the sun height rises, with no star visible at sun height 0.9 or above. [unit]
9. FOR ALL viewport sizes with an aspect ratio from 1.53 to 2.25, THE Cover_Transform SHALL take the vertical crop first from the top, up to 120 logical pixels, and the remainder from the bottom, so that the top crop is `min(120, 1080 - 1920/aspect)` logical pixels when the aspect is above 16:9 and 0 otherwise. [unit]
10. WHEN the aspect ratio is below 1.53, THE Cover_Transform SHALL use the scale `W/1652.4`, so that the visible x range is 133.8 to 1786.2 and the whole house width stays visible, SHALL anchor the scene to the bottom, and THE Pulari_Scene SHALL fill the space above the scene with the Sky_Fill and show no bar. [unit]
11. THE crop tests SHALL check the exact transform values at aspect 1.53 (1530 by 1000: scale 0.9259, no vertical crop, visible x 133.8 to 1786.2), at aspect 2.25 (1800 by 800: scale 0.9375, top crop 120, bottom crop 106.7, visible y 120 to 973.3), at aspect 1.40 (1400 by 1000: scale 0.8473, a gap of 85 pixels above the scene, visible x 133.8 to 1786.2) and at aspect 2.40 (1920 by 800: scale 1, top crop 120, bottom crop 160), and the values at 1.40 and 2.40 outside the supported range SHALL be defined and continuous with the values at the range ends. [unit]

### Requirement 3: The sun

**User Story:** As a player, I want the sun to rise from behind the roof as I move, so that I always see how far the routine has come.

**Design reference:** The sun.

#### Acceptance Criteria

1. THE Pulari_Scene SHALL draw the sun in code as a disc with a soft glow, from a texture the scene generates itself, and the Art_Set SHALL hold no sun image. [unit]
2. THE sun's centre y SHALL run linearly from 675 at sun height 0 to 230 at sun height 1, and its x SHALL stay 960. At 1080 logical height, nothing of the disc SHALL show above the Roofline at sun height 0, and after the smallest credit the game gives (one Gaja vadivu rep, 0.4 of 26) at least 2 logical pixels of it SHALL show. [unit]
3. WHILE the sun height is 0, THE sun disc SHALL lie entirely at or below the Roofline, so that it is hidden behind the house. [unit]
4. THE Pulari_Scene SHALL draw the sun behind the Front_Layer, so that the house and the trees always hide the part of the sun that is below the Roofline. [unit]
5. THE Sun_Path SHALL be the box x 850 to 1070, y 120 to 562, defined as the part of the sun's travel above the Roofline. [unit]
6. WHEN the Session_Machine credits the smallest Weight of the Routine (2 of 26), THE sun's centre SHALL rise by at least 30 logical pixels. [unit]
7. WHILE the Render_State is the dawn screen, THE sun's glow SHALL swell to 1.6 times its normal radius over 3 s and stay there. [unit] (Kept. Criterion 10 says what the swell scales and that it must be visible.)
8. THE Pulari_Scene SHALL draw the Sun_Halo behind the sun disc as a radial gradient out to 2.5 times the disc radius, warm in colour, with its alpha falling smoothly to 0 at that radius (no visible edge), so that the low sun reads as a sunrise and not as the moon. [unit]
9. THE Sun_Colour SHALL be a pure function of the sun height, clamped to 0 to 1, that returns deep orange at sun height 0 and warm yellow at sun height 1, with every colour channel changing monotonically between them and by at most 3% of full scale per 0.02 of sun height, and THE disc and the Sun_Halo SHALL use it. [unit]
10. WHILE the Render_State is the dawn screen, THE Sun_Halo and the sun disc SHALL both scale by the swell factor of criterion 7 (1.6 over 3 s, a tween), and THE swell SHALL be visible in the drawn result: the halo alpha at 350 logical pixels from the sun's centre SHALL be 0 before the swell and at least 0.05 after it. [unit]
11. THE change of the Sun_Colour with sun height, the Sun_Halo and the swell SHALL NOT change the brightness of any part of the sun by more than 10% of full brightness in one update, because the displayed sun height moves less than 0.02 per frame (criterion 2.3 of this document), the halo's peak alpha is constant, and the swell is a 3 s tween; THE flash table SHALL list these three rows and the flash tests of Requirement 16 SHALL cover them. [unit]
12. THE sun height maths (`sunY`, `SUN_Y_HIDDEN` 675, the Sun_Path), the targets and the timers SHALL stay as they are. [unit]

### Requirement 4: Night life and the lamp

**User Story:** As a player, I want the night to feel alive and the breath lamp to breathe with me, so that the world responds to what I do.

**Design reference:** Night life; The lamp.

#### Acceptance Criteria

1. WHILE the sun height is below 0.9, THE Pulari_Scene SHALL draw stars, and THE stars SHALL twinkle with a change of at most 10% of their brightness. [unit]
2. WHERE the Effects_Level is `full` or `reduced`, THE Pulari_Scene SHALL draw fireflies that fade out between sun height 0.2 and 0.7, with at most 14 at `full` and 6 at `reduced`. [unit]
3. WHERE the Effects_Level is not `minimal`, THE Pulari_Scene SHALL draw slow mist between the Front_Layer and the ghosts that fades out between sun height 0.3 and 0.8, drifting at `full` and still at `reduced` and `still`. [unit]
4. WHILE the Render_State is the breath screen, THE Pulari_Scene SHALL show the lamp image with a flame glow whose size and brightness follow `lampScale` of the breath progress, so that it swells over the 4 s in-breath and fades over the 6 s out-breath. [unit]
5. WHILE the Render_State is the breath screen, THE flame glow SHALL flicker with a brightness change of at most 8%. [unit]
6. THE lamp SHALL stand on the courtyard to the right of the breath Dock_Panel, centred on x 1640 with its bottom at y 1020 and 560 logical pixels high (215 wide, keeping the 359 by 935 proportions of `lamp.webp`), so that it does not sit in the sun's column or under the Dock_Panel. [unit]
7. FOR ALL tested viewport sizes in the House_Safe_Range, THE lamp box (x 1532 to 1748, y 460 to 1020) and its flame glow, at most 140 logical pixels in radius, SHALL lie inside the visible x range at aspect 1.53 (133.8 to 1786.2), SHALL NOT intersect the breath Dock_Panel, and SHALL show every y from 460 to 960, so that at most the lowest 60 logical pixels of the lamp's base are cropped at the widest windows. [unit]
8. WHERE the mist is drawn (criterion 3), THE Mist_Profile SHALL be fully feathered: its alpha SHALL reach 0 at the mist's boundary with a smooth falloff and no visible edge, its peak alpha SHALL be at most 0.18, and the mist SHALL be at least twice as wide as the mist before the polish pass, so that it reads as a low haze across the house and not as an oval. This replaces the hard-edged grey oval. [unit]
9. FOR ALL `u` from 0 to 1, THE Mist_Profile `mistAlpha(u)` SHALL be at least 0 and at most the peak alpha, SHALL be 0 at `u` = 1 and for every `u` above 1, SHALL be non-increasing in `u`, and SHALL be continuous, so that the jump between two values 0.001 apart is under 0.01 everywhere, including at the boundary. [unit]
10. IF, after criterion 8 is built, the screenshots of the mist (Requirement 20, criterion 6) still show a visible edge, THEN THE mist SHALL be removed (it is on the cut list), criterion 3 SHALL then read "cut" for the mist only, the fireflies SHALL stay, and the commit message and the checkpoint report SHALL say so. [manual]

### Requirement 5: Ghost placement and motion

**User Story:** As a player, I want each ghost to move in its own way without hiding the sun, so that the haunting is lively and the sun stays readable.

**Design reference:** Ghosts.

#### Acceptance Criteria

1. THE Pulari_Scene SHALL draw the Yakshi image centred on x 330, the Odiyan image centred on x 640 and the Chathan image centred on x 1450, each scaled to its own height (Yakshi 440, Odiyan 430, Chathan 370 logical pixels, keeping its proportions) and not to the pixel size of its file, each with its bottom edge above the Compact_Band at every tested size. [unit]
2. THE Pulari_Scene SHALL move Yakshi with a slow sway, Odiyan with a stomp and a puff of smoke, and Chathan with quick darts, and each ghost's offset SHALL never exceed its documented largest motion. [unit]
3. FOR ALL tested viewport sizes in the House_Safe_Range (the eight Fit_Sizes and the two sizes at aspect 1.53 and 2.25), THE three Ghost_Boxes, which include the largest motion, SHALL NOT intersect the Sun_Path or the Compact_Band and SHALL lie inside the visible part of the scene. [unit]
4. THE Pulari_Scene SHALL draw each ghost with an opacity equal to its `presence` times 0.8, so that `presence` still drives how solid it looks. [unit]
5. WHERE the Effects_Level is `still`, THE ghosts SHALL fade gently in and out and SHALL NOT sway, stomp, dart or shake. [unit]
6. THE Ghost_Boxes SHALL be (x0, y0, x1, y1) Yakshi (205, 144, 455, 596), Odiyan (471, 150, 809, 610) and Chathan (1272, 160, 1628, 610), each with its bottom edge as the anchor of the image (Yakshi 590, Odiyan 590, Chathan 570), and every box SHALL lie within y 125 to 645, so that no ghost is cut by the top crop (at most 120) and none reaches the band's top edge at aspect 2.25 (logical y 632). [unit]

### Requirement 6: Ghost reactions, banishing and humour

**User Story:** As a player, I want the ghosts to react to my effort and to flee with a joke about themselves, so that exercise feels like the story without anyone being blamed.

**Design reference:** Ghost reactions; Ghost lines.

#### Acceptance Criteria

1. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN the Cue_Function returns a `rep` Cue, THE ghost whose presence dropped in that frame SHALL flinch for 350 ms, and WHEN it returns a `heldSecond` Cue, EVERY ghost with presence above 0 SHALL flinch for 350 ms." New text: the old wording is kept, reading "presence" as the unfloored machine presence. Because no ghost dissolves before dawn (haunted-story, Requirement 4, criterion 8), a ghost whose machine presence is 0 is still drawn at the floor of 0.3 and no longer flees. Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]
2. THE Pulari_Scene SHALL start a flinch at most once per ghost per 350 ms, so that no ghost flinches more than 3 times in a second. [unit]
3. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN the Cue_Function returns a `ghostFlee` Cue, THE named ghost SHALL panic, shrink and dissolve into light over 1.6 s, and THE Pulari_Scene SHALL show that ghost's Caption for 3 s, whether the ghost flees during the routine or at dawn." New text: WHEN the Cue_Function returns a `ghostFlee` Cue, THE named ghost SHALL panic, shrink and dissolve into light over 1.6 s, and THE Pulari_Scene SHALL show that ghost's Caption for 3 s. The Cue_Function returns `ghostFlee` only when the screen becomes dawn, so a ghost flees at dawn only, never during the routine (haunted-story, Requirement 4, criteria 8 and 9). Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]
4. THE Captions SHALL be three lines in `src/session/texts.ts`, one per ghost, each spoken by that ghost about itself, each at most 36 characters so that it fits on at most two lines of the Caption_Plaque, never about yoga, Kalaripayattu or the player, each passing the text rules of Requirement 9 of game-session (no shaming, the denylist), and the texts SHALL be exactly: Yakshi "Sunrise? My hair isn't ready!", Odiyan "Fine! I'll come back as a goat.", Chathan "You win. I hid your slippers." [unit]
5. WHILE a Caption is shown, THE Pulari_Scene SHALL draw it on a Caption_Plaque of at most 500 by 148 logical pixels at a text size of 48 logical pixels (at least 32 screen pixels at every Fit_Size), placed by `captionBox` where the ghost was, as the ghost shrinks away, so that the plaque lies inside the visible part of the scene and does not intersect the Sun_Path (it lies left of logical x 840 or right of x 1080) or the Mute_Button, and THE plaque text SHALL have a contrast ratio of at least 7:1. THE Pulari_Scene SHALL draw no Caption lane at the top of the scene. [unit]
6. THE Pulari_Scene SHALL show at most one Caption at a time and SHALL queue the others in the order Yakshi, Odiyan, Chathan. [unit]
7. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN the Render_State becomes the dawn screen while a ghost still has presence above 0, THE Cue_Function SHALL return one `ghostFlee` Cue for that ghost, staggered by the scene by 700 ms per ghost." New text: WHEN the Render_State becomes the dawn screen, THE Cue_Function SHALL return one `ghostFlee` Cue for each ghost, staggered by the scene by 700 ms per ghost, and SHALL return no `ghostFlee` Cue for any earlier state (haunted-story, Requirement 4, criterion 9). Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]
8. **Replaced by haunted-story (spec 6):** Old text, kept for history: "FOR ALL routine paths played through the Session_Machine, THE Cue_Function, applied to every pair of consecutive published Render_States, SHALL return at most one `ghostFlee` Cue per ghost and exactly one `dawn` Cue per session." New text: the old wording is kept, and in addition every `ghostFlee` Cue SHALL come with the transition to dawn, so a path that stops before dawn returns none. Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [property]
9. **Replaced by haunted-story (spec 6):** Old text, kept for history: "THE Pulari_Scene and the Audio_Engine SHALL show no picture and play no sound for a missed rep, a broken hold, a hint, a Skip_Offer or an auto-skip other than what the Cue_Function returns for the new state." New text: the old wording is kept. A missed rep or a broken hold shows no red, no shake and no negative text, and the sun and the streak are unchanged. A skipped Move shows nothing beyond what haunted-story, Requirement 4, criterion 11 allows. Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]

### Requirement 7: The cue function

**User Story:** As a maintainer, I want sound and animation to come from one pure comparison of two Render_States, so that both stay in step and can be tested without a browser.

**Design reference:** The cue function.

#### Acceptance Criteria

1. THE Cue_Function SHALL be a pure function of two Render_States that reads no clock, no DOM and no storage, and THE file SHALL import nothing from Phaser or the DOM. [unit]
2. FOR ALL Render_States `s`, THE Cue_Function `cues(s, s)` SHALL return no Cue. [property]
3. WHEN `move.reps.done` rises within the same Move, THE Cue_Function SHALL return a `rep` Cue carrying the id of the ghost whose presence dropped, if any. [unit]
4. WHEN the whole seconds of `move.hold.heldMs` rise within the same Move and side, THE Cue_Function SHALL return a `heldSecond` Cue, and WHEN `heldMs` falls, THE Cue_Function SHALL return no Cue. [unit]
5. WHEN `move.side` changes within the same Move, THE Cue_Function SHALL return a `sideChange` Cue. [unit]
6. WHEN the routine index rises or the screen changes from a Move to the breath screen, THE Cue_Function SHALL return a `moveComplete` Cue, for a completed Move and for a skipped Move alike. [unit]
7. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN a ghost's presence falls from above 0 to 0, THE Cue_Function SHALL return a `ghostFlee` Cue for that ghost." New text: WHEN the screen becomes `dawn`, THE Cue_Function SHALL return one `ghostFlee` Cue for each ghost, and a fall of a ghost's presence to 0 during the routine SHALL return no `ghostFlee` Cue (haunted-story, Requirement 4, criterion 9). Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]
8. WHEN `story.phase` changes, THE Cue_Function SHALL return a `phaseChange` Cue, and WHEN the screen becomes `dawn`, THE Cue_Function SHALL return a `dawn` Cue. [unit]
9. WHILE the screen is `breath`, THE Cue_Function SHALL return a `breathIn` Cue when the breath cycle (4 s in, 6 s out) enters its in-phase and a `breathOut` Cue when it enters its out-phase, computed from `breath.progressFraction`. [unit]
10. WHEN the screen changes to `title` from any other screen, THE Cue_Function SHALL return one `sessionReset` Cue and no other Cue. [unit]
11. THE Cue_Function SHALL return its Cues in the fixed order `sessionReset`, `rep`, `heldSecond`, `sideChange`, `moveComplete`, `ghostFlee`, `phaseChange`, `breathIn`, `breathOut`, `dawn`. [unit]

### Requirement 8: Audio engine

**User Story:** As a player, I want sound that starts when I first click or press a key, that I can mute at any time, and that never hurts my ears, so that the game is pleasant in any room.

**Design reference:** Audio engine; Limiter and voice budget.

#### Acceptance Criteria

1. THE Audio_Engine SHALL synthesise every sound with Web Audio oscillators and generated noise, and the repository SHALL contain no audio file and no audio URL. [unit]
2. THE Audio_Engine SHALL create its audio context only after the first click, tap or key press of the player, and no sound or context SHALL exist before it. [unit]
3. THE Mute_Button SHALL be a real `button` element, icon-only (a speaker drawn in CSS, no text and no emoji), in the top right corner and visible on every screen, with the accessible name "Mute sound" while sound is on and "Unmute sound" while it is muted, and THE M key SHALL toggle mute on every screen, ignoring key repeat. [unit]
4. WHILE the Audio_Engine is muted, THE master gain SHALL be 0 and no new voice SHALL start, and THE mute state SHALL NOT be written to any storage. [unit]
5. WHILE the page is hidden, THE Audio_Engine SHALL suspend its audio context, and WHEN the page is visible again and the engine is not muted, it SHALL resume it. [unit]
6. IF the browser has no Web Audio or creating or resuming the context fails, THEN THE Audio_Engine SHALL stay silent, SHALL throw no error to the game, and THE Mute_Button SHALL keep working as a toggle. [unit]
7. THE Audio_Engine SHALL send all sound through one master gain and one dynamics compressor set as a limiter, so that the output peak is limited. [unit]
8. THE Audio_Engine SHALL start a new voice only if the sum of the peak gains of all sounding voices plus the new voice stays within the Voice_Budget, and otherwise SHALL drop the new voice if it is a repeat of a Cue type already sounding, so that overlapping Cues do not stack in volume. [unit]
9. FOR ALL sequences of Cues at any times, THE sum of the scheduled peak gains of simultaneously sounding voices SHALL NOT exceed the Voice_Budget. [property]
10. THE Audio_Engine SHALL be testable with an injected fake audio context, and the tests SHALL need no browser. [unit]

### Requirement 9: Sound content

**User Story:** As a player, I want a night that turns into morning and gentle cues for my effort, so that the sound helps me move.

**Design reference:** Sound design.

#### Acceptance Criteria

1. THE Audio_Engine SHALL play a night ambience (crickets, a low drone and wind) and a dawn ambience (a warm drone and birds), and SHALL crossfade them by `story.sunHeight`, with the night ambience at full level at sun height 0 and silent at 0.9 or above, and the dawn ambience silent at sun height 0.3 or below. [unit]
2. THE Audio_Engine SHALL play these cues, each a short synthesised sound: `rep` a soft drum tap, `heldSecond` a quiet tick whose pitch rises with the held seconds, `sideChange` a soft two-note shift, `moveComplete` a bell, `ghostFlee` a whoosh with a small comic wobble in the Kalari phase and a soft whoosh without the wobble in the other phases (criterion 7), `breathIn` and `breathOut` a rising and a falling soft tone, `dawn` a rising chord. [unit]
3. THE Audio_Engine SHALL scale the cue gains by phase: Kalari at 1.0, Yoga at 0.6 and Breath at 0.45 of the Kalari level, so that the yoga and breath phases are calmer and quieter. [unit]
4. THE Audio_Engine SHALL play no sound that signals a miss, an error or a failure, and no Cue type SHALL be named or mapped to one. [unit]
5. WHILE the Render_State is on the title, notice or mode-choice screen, THE Audio_Engine SHALL play the night ambience only. [unit]
6. THE bird chirps SHALL start only while the dawn ambience is above 0.2 and SHALL have at most 2 sounding at once. [unit]
7. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHILE `story.phase` is yoga, breath or dawn, THE Audio_Engine SHALL play a `ghostFlee` Cue as the soft whoosh without the comic wobble layer and SHALL play no other comic sound, and a ghost MAY flinch in those phases without any sound of its own, so that the yoga and breath phases stay calm." New text: the old wording is kept. Because `ghostFlee` Cues now come only at dawn (haunted-story, Requirement 4, criterion 9), the soft whoosh without the wobble is the only `ghostFlee` sound a player hears, and no `ghostFlee` Cue sounds during the Kalari, yoga or breath routine. Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]

### Requirement 10: Move figures

**User Story:** As a player, I want to see what each move looks like, so that I do the move the game counts.

**Design reference:** Move figures; Figure test.

#### Acceptance Criteria

1. THE Figure_Module SHALL define a Figure for each of the nine moves as 3D joint positions (head, shoulders, elbows, wrists, hips, knees, ankles) for a Start_Pose and a Target_Pose, and SHALL mirror it for the left and the right side. [unit]
2. WHILE an Intro_Card is shown, THE Overlay_Layer SHALL draw the Figure of that move in the Figure_Reserve (the right 26% of the Intro_Card's inner width), animating slowly from the Start_Pose to the Target_Pose and back, and mirrored on every second cycle for a sided move. [manual]
3. **Replaced by the polish pass (the small figure is cut; it cannot be read from 2 m).** Old text, kept for history: "WHERE the Figure fits the Right_Panel at all eight Fit_Sizes, THE Overlay_Layer SHALL draw a small Figure above the count in a Compact_Step, mirrored to the prompted side." New text: THE Overlay_Layer SHALL draw no move Figure in a Compact_Step, and THE view model SHALL carry a `moveFigure` only for the Intro_Card (full size). The Intro_Card figure (criterion 2) and the calibration figure (Requirement 11, including its use in the get-ready and recalibrating steps) stay. [unit]
4. FOR ALL nine moves and both sides, THE Target_Pose of the Figure, put through the detector's own measure functions, SHALL meet that move's enter thresholds: for each rep move, `getRepMove(moveId, 'standing').sample` SHALL give `enterAllowed` and `qualifies` true and an `enterValue` that passes the channel's enter threshold, and for each hold move, `HOLD_EVALUATORS[moveId]` SHALL return `valid` with the entry tolerances. [unit]
5. FOR ALL nine moves and both sides, THE Start_Pose of the Figure SHALL be a standing pose that passes the channel's exit threshold for a rep move. [unit]
6. THE Gaja vadivu Figure SHALL show the hands clasped (wrists at the same point), both arms straight (elbow angle at least `arm.straightDeg`) and pointing straight forward at shoulder height, and both knees below `squat.bentDeg` with a partial bend. [unit]
7. THE Vrikshasana Figure SHALL rest the lifted foot on the standing calf, with the ankle at least `vrikshasana.kneeBandSwu.entry` from the standing knee's height and within `footTolSwu.entry` of the standing calf or thigh segment, never in the knee band. [unit]
8. THE Ashva vadivu Figure SHALL show the working knee below `lunge.bentDeg` and the back knee above `lunge.straightDeg`, and THE Kalari leg swing Figure SHALL show the swinging knee at or above `swing.straightLegDeg` and the hip flexion above `swing.forwardDeg`. [unit]
9. THE Virabhadrasana II Figure SHALL show the arms straight out to the sides at shoulder height, and THE Hasta Uttanasana Figure SHALL show both arms straight overhead. [unit]
10. THE Figure of every move SHALL show a partial bend only, with no floor pose, no jump and no depth beyond the detector's own entry value plus 15 degrees. [unit]
11. WHERE Reduced_Motion is set, THE Overlay_Layer SHALL show the Target_Pose without animation. [manual]
12. IF a Figure cannot meet criterion 4 after a fair try, THEN THE Overlay_Layer SHALL draw that move without a Figure, THE figure test SHALL name the move in an explicit "no figure" list, THE commit message and the checkpoint report SHALL say so, and no detector threshold SHALL change. [unit]
13. WHILE an Intro_Card is shown, THE drawn Figure SHALL be about 80% of the Figure_Reserve's height (between 75% and 85%) and SHALL lie inside the Figure_Reserve, at every one of the eight Fit_Sizes, for all nine moves and both sides, and THE Figure SHALL NOT make the Intro_Card taller (its size comes from the Figure_Reserve, not the other way round). The animation SHALL keep the fixed frame of the design, so the size does not change while the Figure moves or flips. WHEN 80% of the Figure_Reserve's height would need more than the Figure_Reserve's width, THE Figure is width-bound: it SHALL take the full width of the Figure_Reserve and MAY be below 75% of its height (design decision A27). The width-bound cases are listed by name in the layout test, so a new one fails the test. [unit]
14. THE Intro_Card Figure SHALL be drawn with limbs about 1.2 vh thick (a stroke that does not scale with the Figure's frame), a filled head and a soft static glow (no pulsing). Only the drawing changes: the joint data and every detector threshold stay as they are. [manual]
15. THE Intro_Card Figure SHALL use the front view for Pranamasana, Hasta Uttanasana, the side dodge, Virabhadrasana II and Vrikshasana, and a three-quarter or side view only for the moves that go forward: Gaja vadivu squat, Ashva vadivu lunge, Kalari leg swing and standing forward bend. This is already the case (design decision A20); this criterion restates it so that the polish pass does not change it. [unit]
16. THE existing figure tests (`tests/unit/figureThresholds.test.ts`, `calibrationFigureAngles.test.ts`) SHALL pass unchanged, and a new layout test SHALL check criterion 13 for all nine moves and both sides at the eight Fit_Sizes. [unit]

### Requirement 11: Calibration figure

**User Story:** As a player who must stand still for calibration, I want to see how to stand, so that calibration succeeds the first time.

**Design reference:** Move figures.

#### Acceptance Criteria

1. WHILE the screen is `calibrating`, THE Overlay_Layer SHALL draw a standing Figure with the arms relaxed at the sides next to the line "Stand still with your arms at your sides.". [manual]
2. THE standing Figure, put through the detector's measure functions, SHALL have both knee angles at or above `squat.straightDeg`, both shoulder angles below 30 degrees and both elbow angles at or above `arm.straightDeg`. [unit]
3. THE overflow estimate of game-session SHALL include the Figure's block in the calibrating card at all eight Fit_Sizes. [unit]

### Requirement 12: Player shadow

**User Story:** As a player in camera mode, I want a small glowing copy of my tracked joints, so that I can see I am being tracked without seeing myself on video.

**Design reference:** Player shadow.

#### Acceptance Criteria

1. THE Session_Controller SHALL build `shadow` from the latest PoseFrame, as at most 13 normalised joints with no pixel data, and SHALL pass it to the scene as a separate argument of `applyRenderState(state, shadow)`, beside the Render_State, so that `RenderState` and `toRenderState` in `src/session` gain no field and neither produces nor reads it. [unit]
2. WHILE the mode is camera and the step is a Compact_Step and the Shadow_Gap is at least 15% of the viewport width, THE Pulari_Scene SHALL draw the Shadow in the Shadow_Gap, mirrored left to right, as joints and bones only. [unit]
3. IF the Shadow_Gap is under 15% of the viewport width, THEN THE Pulari_Scene SHALL NOT draw the Shadow. [unit]
4. THE Shadow_Gap SHALL be computed from the view model with the layout estimate of game-session (0.50 em regular, 0.54 em bold), so that the Shadow never overlaps the Left_Panel or the Right_Panel. [unit]
5. FOR ALL tested view models at all eight Fit_Sizes, THE Shadow box SHALL NOT intersect the Left_Panel, the Right_Panel, the Sun_Path, the Ghost_Boxes, the Mute_Button or the three Caption_Plaque boxes. [unit]
6. IF no pose frame has arrived for 600 ms or the mean joint visibility is below 0.5, THEN THE Session_Controller SHALL set `shadow.tracking` to `lost`, and THE Pulari_Scene SHALL draw the Shadow at 30% of its brightness. [unit]
7. THE Shadow SHALL show no video, no image of the player and no stored data, and no joint SHALL be written to storage or sent anywhere. [unit]
8. WHERE Reduced_Motion is set, THE Shadow SHALL follow the joints without added glow pulsing. [manual]

### Requirement 13: Title screen

**User Story:** As a player opening the game, I want a title that looks haunted and tells me what the game is, so that I want to begin.

**Design reference:** Screens.

#### Acceptance Criteria

1. WHILE the screen is `title`, THE Pulari_Scene SHALL draw the night scene with the three ghosts drifting slowly, and THE Overlay_Layer SHALL show "Pulari" at the title size, the Malayalam word under it, one hook line and the "Begin" button in a Dock_Panel. [manual]
2. THE Malayalam word SHALL be exactly the five code points U+0D2A U+0D41 U+0D32 U+0D30 U+0D3F, held as a constant in `src/session/texts.ts`. [unit]
3. THE hook line SHALL be exactly "Move with the morning. Send the ghosts home." in `src/session/texts.ts` and SHALL pass the text rules of Requirement 9 of game-session. [unit]
4. THE title screen SHALL use system fonts only, with a font stack that includes a Malayalam-capable system font. [unit]
5. WHILE `stoppedNotice` is true, THE title screen SHALL still show `REST_WELL` and the "Begin" button. [unit]
6. THE title Dock_Panel SHALL be exempt from the ghost rule of Requirement 5, criterion 3, because the ghosts there are decoration, and SHALL fit its height limit at all eight Fit_Sizes. [unit]

### Requirement 14: Overlay style and docked cards

**User Story:** As a player, I want panels that look like carved wood with a lamp-gold edge and that hide as little of the house as possible, so that the game looks haunted and the picture stays visible.

**Design reference:** Overlay style; Dock panel.

#### Acceptance Criteria

1. THE Overlay_Layer SHALL style every panel and card as dark carved wood with a lamp-gold edge, in CSS only (gradients, borders and shadows) and with no image. [unit]
2. THE panels SHALL stay opaque, so that every text and background pair of `src/ui/theme.ts`, checked against the lightest colour of the panel's gradient, has a contrast ratio of at least 7:1. [unit]
3. THE Overlay_Layer SHALL keep the type sizes, the Compact_Band (apart from its top edge, 0.60 instead of 0.61), the Left_Panel and Right_Panel limits, the Intro_Card_Region and the button sizes of game-session Requirement 24, and THE tests for them SHALL pass unchanged apart from the changes listed in Requirement 19. [unit]
4. **Replaced by haunted-story (spec 6):** Old text, kept for history: "THE title, breath and dawn screens SHALL be drawn in a Dock_Panel: bottom-centred, anchored 2% above the bottom edge and only as big as its text, at most 60vw wide and 62vh tall for the title, and at most 50vw wide and 53vh tall for the breath and dawn screens." New text: the old wording is kept, except that the dawn Dock_Panel MAY be up to 92vw wide and 58vh tall; the breath and title Dock_Panels keep their limits (50vw by 53vh and 60vw by 62vh). Reason: the Dawn_Result sentence the author asked for does not fit 50vw by 53vh at any Fit_Size. The text is never shrunk, and the panel stays clear of the sun at height 0.84. [unit]
5. FOR ALL eight Fit_Sizes, THE estimated height of each Dock_Panel, for the longest strings of its screen (the title with `REST_WELL` shown), SHALL NOT exceed its height limit and no line SHALL be wider than the panel. [unit]
6. THE breath Dock_Panel and the dawn Dock_Panel SHALL NOT intersect the sun disc at sun height 0.84, the lowest height at which the breath screen can start (22 of 26), so that the sun stays visible. [unit]
7. THE Mute_Button SHALL be a square of 1.9 em at the button label size of game-session Requirement 24, criterion 18, placed in the top right corner of the viewport, and SHALL NOT intersect the Compact_Band, the Intro_Card_Region, the Sun_Path, the Ghost_Boxes or the three Caption_Plaque boxes at any tested size, and the layout test SHALL include the Caption_Plaque boxes. [unit]
8. THE other screens (notice, mode choice, camera setup, framing, calibrating) SHALL keep the centred card of game-session Requirement 24, criterion 6, in the new wood style. [unit]

### Requirement 15: Dawn screen

**User Story:** As a player who finished the routine, I want a dawn that feels like a reward, so that I want to come back tomorrow.

**Design reference:** Dawn.

#### Acceptance Criteria

1. WHILE the screen is `dawn`, THE Pulari_Scene SHALL show the full sunrise layers, the swollen sun glow of Requirement 3, criterion 7, and birds crossing the sky. [manual]
2. WHILE the screen is `dawn`, THE Overlay_Layer SHALL show the streak line, "Come back tomorrow" and "Continue" in a Dock_Panel, with the texts of game-session Requirement 18 unchanged. [unit]
3. THE birds SHALL be at most 6 at `full`, 3 at `reduced` and 0 at `minimal` and `still`. [unit]
4. **Replaced by haunted-story (spec 6):** Old text, kept for history: "WHEN the screen becomes `dawn`, THE Pulari_Scene SHALL play the Captions of the ghosts that had not yet fled, in the order Yakshi, Odiyan, Chathan, 700 ms apart." New text: WHEN the screen becomes `dawn`, THE Pulari_Scene SHALL play the Captions of all three ghosts, since none flees before dawn, in the order Yakshi, Odiyan, Chathan, 700 ms apart (haunted-story, Requirement 4, criterion 9). Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [unit]

### Requirement 16: Motion safety

**User Story:** As a player who is sensitive to motion or flashing, I want the game to calm down on request and never flash, so that I can play safely.

**Design reference:** Motion safety.

#### Acceptance Criteria

1. THE Pulari_Scene SHALL read `prefers-reduced-motion` once at boot and again whenever the setting changes. [unit]
2. WHERE Reduced_Motion is set, THE Pulari_Scene SHALL use the Effects_Level `still`: no shaking, no particles, no darting, stomping or swaying, mist still, and gentle fades only. [unit]
3. FOR ALL effects of the effects table, IF an effect changes brightness by more than 10% of full brightness, THEN its rate SHALL be at most 3 times per second at every Effects_Level. [unit]
4. THE game SHALL flash nothing more than 3 times in any second, at any Effects_Level and with any sequence of Cues. [unit]
5. **Replaced by haunted-story (spec 6):** Old text, kept for history: "THE game SHALL show no attack, blame or penalty for a missed rep: no red, no shake of the screen and no negative text." New text: the old wording is kept. A missed rep or a broken hold shows no red, no shake and no negative text, and the sun and the streak are unchanged. A ghost that escapes is shown only at dawn in kind words, with no fail screen, no jump scare and no blame. Reason: The author asked for stakes in spec 6; the kind limits of haunted-story still hold: no fail screen, no jump scare, no blame, the sun always rises. [manual]
6. THE effects table SHALL list the sun colour change, the Sun_Halo and the dawn swell, each with a brightness change of at most 10% per update, so that none of them is a flash, and the mist SHALL be listed with a change of at most 10% per update. [unit]

### Requirement 17: Performance

**User Story:** As a player on an ordinary laptop, I want camera mode to stay smooth, so that tracking and the picture do not stutter.

**Design reference:** Effects governor.

#### Acceptance Criteria

1. THE Effects_Level table SHALL cap the particles at 120 at `full`, 50 at `reduced`, 0 at `minimal` and 0 at `still`, and the caps SHALL fall at every step down. [unit]
2. WHEN the frame rate stays under 30 for 3 s in a row, THE Effects_Governor SHALL lower the Effects_Level by one step, and WHEN the frame rate is 30 or more, it SHALL start the 3 s count again. [unit]
3. THE Effects_Governor SHALL never raise the Effects_Level during a page load. [unit]
4. THE Effects_Governor SHALL ignore frames after the page was hidden, so that a tab switch does not lower the level. [unit]
5. THE Pulari_Scene SHALL draw no more particles than the cap of the current Effects_Level. [unit]

### Requirement 18: Disclosure and the Kiro hook

**User Story:** As a judge and a maintainer, I want the art and sound sources stated honestly and a hook that guards the in-game text, so that the project is transparent and safe.

**Design reference:** README; Hook.

#### Acceptance Criteria

1. THE `README.md` SHALL have a section "Art and sound sources" that contains exactly this text: "The images were generated by me with OpenAI gpt-image-2. They were cropped, cut out and cleaned up with a script in Claude Code. The sun, figures, effects and all sound are made in code written by Kiro. No third-party art or audio." [unit]
2. THE repository SHALL contain `.kiro/hooks/review-texts.json`, UTF-8 without a byte order mark, with trigger `PostFileSave` (or, if this Kiro version does not accept that name, the trigger name that its schema and the existing `.kiro/hooks/*.json` files accept), a matcher that matches `src/session/texts.ts` and no other file, and an agent action that asks for a review of `src/session/texts.ts` against `.kiro/steering/culture.md` and `.kiro/steering/safety.md`. [unit]
3. THE `.gitignore` SHALL NOT list `.kiro/` or anything under it. [unit]
4. WHEN the hook file has been added and `src/session/texts.ts` is saved once, THE hook SHALL fire, and the task SHALL confirm that and record the trigger name that worked. [manual]

### Requirement 19: Changes to game-session and what stays

**User Story:** As a maintainer, I want every change to a game-session rule or test written down, so that nothing changes silently.

**Design reference:** Changes to game-session.

#### Acceptance Criteria

1. THE spec SHALL change these game-session items, and no others: the sun's lowest centre (525 to 680) and `SUN_PATH_BOX` (to y 562), the three ghost centres and `GHOST_BOXES`, `envelopeTransform` (replaced by the bottom-anchored `coverTransform`, design decision D68), Requirement 24 criterion 6 (title, breath and dawn move to the Dock_Panel), criterion 8 (bottom-anchored, top crop at most 120), criterion 11 (the Compact_Band's top edge from 0.61 to 0.60, user-approved), criteria 13 and 14 (supported range 1.53 to 2.25, the 4:3 test replaced by the crop tests of Requirement 2), criterion 15 and criterion 22 (the eight Fit_Sizes, the band height 0.38), `tests/layout/hud-region.test.ts`, `tests/layout/overflow.test.ts`, `src/ui/hudLayout.test.ts` (the band's top edge), `src/game/assets/storyMath.test.ts` and the Ghost_Boxes row and the Overflow check of the game-session design. The game-session files record this change and name this spec as its owner. [unit]
2. THE spec SHALL NOT change the type sizes (criteria 1, 2, 3, 10, 17 and 18), the widths and other limits of the Compact_Band (criterion 11: 64%, 34% and the bottom edge 0.98), the Intro_Card_Region (criterion 12), the glyph widths of the overflow estimate (criterion 15) or the contrast limit (criterion 4), and the tests for them SHALL pass unchanged. [unit]
3. THE spec SHALL NOT change any threshold, target, timer, hint text or instruction line, and `src/detector` and `src/session` SHALL stay free of DOM, Phaser, MediaPipe, network and storage imports. [unit]
4. THE new player-visible texts (three Captions, the title hook, the Malayalam constant, the two Mute accessible names "Mute sound" and "Unmute sound") SHALL live in `src/session/texts.ts` and SHALL follow `culture.md` and `safety.md`. [unit]

### Requirement 20: Readability pass and screenshots

**User Story:** As the author, I want the finished look checked at the two reference sizes, so that I can judge it before submitting.

**Design reference:** Readability pass and screenshots.

#### Acceptance Criteria

1. WHEN the game is run in a real browser at 1366 by 768, at 1366 by 650 and at 1920 by 1080, THE Overlay_Layer and the Pulari_Scene SHALL show every screen and Compact_Step with the sun, all three ghosts, the house and the text readable and unclipped, **except that, while an Intro_Card is shown, the Intro_Card MAY cover the lower part of the ghosts and of the house, because the card lasts only 8 seconds. The exception covers only the ghosts and the house: the sun, the Sun_Path and the card's own text stay unclipped.** (Amended by the polish pass, user decision A. The unamended text is this sentence without the part in bold.) [manual]
2. THE task SHALL produce screenshots of the title, an Intro_Card, a playing step, a hinted step, the breath screen and the dawn screen at 1366 by 768, 1366 by 650 and 1920 by 1080 (18 images) in `.vitest/shots/`, which stays out of git, and the task SHALL NOT commit `.playwright-mcp/` or any screenshot. [manual]
3. IF headless Chrome or Edge is not available on the machine, THEN THE task SHALL report that and list the screens for the author to capture by hand. [manual]
4. WHERE the screenshot states need a dev-only page, THE page SHALL live in `src/dev/` behind `import.meta.env.DEV`, and the production build test SHALL prove it is absent from `dist`. [build]
5. THE task SHALL take the screenshots from the command line with the installed headless Chrome or Edge (for example `--headless --screenshot --window-size`), adding no dependency and no script package. [manual]
6. WHEN the polish pass is built, THE task SHALL take new screenshots of the Intro_Card, a playing step and the breath screen at 1366 by 650 and at 1920 by 1080 (6 images) with the existing dev page `src/dev/shots.html` and headless Chrome into `.vitest/shots/`, which stays out of git, and SHALL NOT commit any screenshot. [manual]
7. THE task SHALL check these six images by eye for: a sun that reads as a sunrise and not as the moon when low (orange, with a halo); an Intro_Card figure that fills about 80% of its reserve with a filled head and a glow; no small figure in the compact right panel; a mist with no visible edge (Requirement 4, criterion 10 says what happens if it has one); and the sun's ragged left edge at low heights, which is the trees of the Front_Layer (design decision A22) and is correct. [manual]

### Requirement 21: Boundaries and hygiene

**User Story:** As a maintainer, I want the new code to respect the project's boundaries, so that the pure folders stay pure and nothing leaks.

**Design reference:** Module layout; Dependency rules.

#### Acceptance Criteria

1. THE spec SHALL add no dependency, and `package.json` SHALL stay as it is. [unit]
2. THE spec SHALL add no network call and SHALL load nothing from another site. [build]
3. THE pure modules (cues, scene math, ghost motion, effects governor, figure poses, shadow layout, audio mix and voice specs) SHALL import no Phaser, no DOM global and no storage, and the ESLint boundary test SHALL cover them. [unit]
4. THE new files SHALL be UTF-8 without a byte order mark and SHALL contain no private detail, and the hygiene test of game-session SHALL scan them. [unit]
5. THE `.playwright-mcp/`, `fixtures/video/`, `.vitest/`, `dist/`, `node_modules/` and `.env` paths SHALL stay out of git. [unit]
6. EACH task slice SHALL end with `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` passing, a commit and a green CI run. [manual]

## Requirements to tests

| Req | unit | property | build | manual |
|---|---|---|---|---|
| 1 Art assets and loading | 1.1, 1.2, 1.4, 1.5, 1.6 | | 1.3 | 1.7 |
| 2 Scene composition and framing | 2.1 to 2.6, 2.8 to 2.11 | | | 2.7 |
| 3 The sun | 3.1 to 3.12 | | | |
| 4 Night life and the lamp | 4.1 to 4.9 | | | 4.10 |
| 5 Ghost placement and motion | 5.1 to 5.6 | | | |
| 6 Ghost reactions, banishing and humour | 6.1 to 6.7, 6.9 | 6.8 | | |
| 7 The cue function | 7.1, 7.3 to 7.11 | 7.2 | | |
| 8 Audio engine | 8.1 to 8.8, 8.10 | 8.9 | | |
| 9 Sound content | 9.1 to 9.7 | | | |
| 10 Move figures | 10.1, 10.3 to 10.10, 10.12, 10.13, 10.15, 10.16 | | | 10.2, 10.11, 10.14 |
| 11 Calibration figure | 11.2, 11.3 | | | 11.1 |
| 12 Player shadow | 12.1 to 12.7 | | | 12.8 |
| 13 Title screen | 13.2 to 13.6 | | | 13.1 |
| 14 Overlay style and docked cards | 14.1 to 14.8 | | | |
| 15 Dawn screen | 15.2 to 15.4 | | | 15.1 |
| 16 Motion safety | 16.1 to 16.4, 16.6 | | | 16.5 |
| 17 Performance | 17.1 to 17.5 | | | |
| 18 Disclosure and the Kiro hook | 18.1 to 18.3 | | | 18.4 |
| 19 Changes to game-session | 19.1 to 19.4 | | | |
| 20 Readability pass and screenshots | | | 20.4 | 20.1 to 20.3, 20.5 to 20.7 |
| 21 Boundaries and hygiene | 21.1, 21.3 to 21.5 | | 21.2 | 21.6 |

Polish pass tests (all required, no `*`): 3.9 and 3.10 (the Sun_Colour and the swell visibility, pure), 4.9 (the Mist_Profile), 10.13 and 10.16 (the figure layout at the eight Fit_Sizes and the unchanged figure threshold tests), and 10.3 (no compact figure; the tests that expected one are updated).

Required property tests: 6.8 (ghosts flee at most once, one dawn cue) and 7.2 (no cue for an unchanged state). Optional property test: 8.9 (the Voice_Budget holds). All other criteria are example or table tests.

Required tests (their tasks carry no `*` marker): 1.3 and 1.4 (build and CSP), 2.6, 3.3 and 5.3 (geometry), 10.4 and 10.5 and 11.2 (the figures against the detector's thresholds), 14.2 (contrast), 14.5 (panel fit), 16.3 and 16.4 (the flash limit), and the two required properties 6.8 and 7.2. The geometry tests of Requirement 2 criteria 9 to 11, Requirement 4 criterion 7 and Requirement 5 criterion 6 ride with 2.6 and 5.3 and are required too.

### Coverage of criteria that have no test task of their own

Each of these is covered by an existing test or a named final check. The task that verifies it names it too.

| Criterion | Covered by | Task that verifies it |
|---|---|---|
| 1.7 loading background | Final check: open the production build with the DevTools network throttled and see the night colour, never white. | 6.7 |
| 2.7 bottom-anchored through CSS | Final check: the 1366 by 650 and 1920 by 1080 screenshots show the bottom of the house at the bottom edge with no bar. The pure `canvasCss` is covered by the crop tests of 2.9 to 2.11. | 6.7 |
| 16.5 no attack, blame or penalty | Final check: the readability pass looks at a missed rep, a hint and a skip offer, and finds no red, shake or negative text. | 6.7 |
| 19.2 sizes and limits unchanged | The unchanged game-session tests `src/ui/hudLayout.test.ts` (type sizes, limits) and `src/ui/theme.test.ts` (contrast) pass in every slice, and the new overflow test at the eight Fit_Sizes. | 1.14, and the four checks of every slice |
| 19.3 no threshold, target or timer change | `tests/lint/boundaries.test.ts` (no DOM, Phaser, MediaPipe, network or storage in `src/detector` and `src/session`), the unchanged detector and session tests, and the final check `git diff --stat` of `src/detector` (must be empty) and of `src/session` (limited to `texts.ts` and the view-model presentation fields in `viewModel.ts` named in the design: `mute`, `figure`, `moveFigure`, and their tests, with no change to the session machine, `toRenderState`, `RenderState`, timers, targets or thresholds). | 6.5 |
| 20.4 dev page absent from `dist` | `tests/build/no-dev-code.test.ts`, extended to name the dev page. | 6.7 |
| 21.1 no dependency | `tests/hygiene/deps.test.ts` (pinned list unchanged) and the final check `git diff` of `package.json` and `package-lock.json` (empty). | 6.5 |
| 21.2 no network call | `tests/build/no-dev-code.test.ts`, extended to scan the built JavaScript and HTML for any absolute `http` or `https` URL other than the allowed namespace strings, and `tests/hygiene/csp.test.ts`. | 1.2, 6.5 |
| 21.6 slice ends with four checks, commit, CI | Final check at each slice checkpoint: the four commands pass, one commit with the test counts, push, `gh run watch` green. | 1.8, 2.9, 3.6, 4.9, 5.5, 6.6 |
