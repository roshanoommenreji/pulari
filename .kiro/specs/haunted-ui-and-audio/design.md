# Design Document: Haunted UI and Audio

## Overview

This spec gives Pulari its Costume-Contest look and sound: the tharavad art, a sun that rises from behind the roof, three ghosts with their own motion, a glowing figure for each move, a player shadow, a carved-wood overlay, and a fully synthesised Web Audio soundtrack. It replaces every placeholder the game-session spec drew; it changes no game logic. `src/detector` and `src/session` keep their thresholds, targets and timers untouched.

The seam is the one the game-session design built for this: `SessionController` publishes one `RenderState` per tick, and `PulariScene` and the overlay draw whatever it says. This spec adds:
- Ten art files in `public/art/`, loaded by id, with placeholder fallback kept.
- A pure `cues(prev, next)` function that turns two `RenderState`s into a list of `Cue`s, used by both the scene (flinches, captions, ghost flight) and a new Web Audio engine.
- A `shadow` value that the `SessionController` (not `src/session`) passes to the scene as a **separate argument** of `applyRenderState(state, shadow)`, carrying the player's joints for the on-screen shadow. `RenderState` gains no field, and `toRenderState` in `src/session` never produces or reads it, so `src/session` stays free of pose data.
- Pure figure-pose, ghost-motion, effects-governor and shadow-layout modules, each unit-tested without Phaser or a DOM.
- CSS-only carved-wood styling and three Dock_Panels (title, breath, dawn) that replace the plain centred card for those three screens.

Lean scope for a one-day budget: every slice ends with a playable, committed, CI-green state, in the order Art/scene/sun/ghosts → Sound → Move figures → Title/overlay/dawn → Player shadow → Hook/README/readability. The effects levels, particle caps and flash budget are built first, in slice 1, so every later effect sits on them. The cut list, if time runs short: player shadow, figures in the compact HUD (cut by the polish pass, see A8 and A25), fireflies and mist (the mist has a conditional removal in the polish pass, see A26). Stars and ghost motion are required. Sound, mute, reduced motion and the README disclosure are never cut. The user runs slices 1 to 6 without stopping, so each slice ends with the four checks, one commit, a push and a green CI run.

## Architecture

```mermaid
flowchart LR
    SM[SessionMachine\nsrc/session] --> RS[toRenderState\nsrc/session/renderState.ts]
    RS --> SC[SessionController\nsrc/game/sessionController.ts]
    PF[latest PoseFrame] --> SC
    SC -->|"applyRenderState(state, shadow)"| PS[PulariScene\nsrc/game/pulariScene.ts]
    SC -->|RenderState| OC[overlayController\nsrc/ui]
    SC -->|prev, next RenderState| CUE[cues()\nsrc/game/cues.ts]
    CUE -->|Cue[]| PS
    CUE -->|Cue[]| AE[AudioEngine\nsrc/game/audio]
    PS --> ART[public/art/*.webp\nvia manifest + placeholders]
    PS --> FIG[Figure module\nsrc/game/figures]
    PS --> SHD[shadowLayout\nsrc/game/shadowLayout.ts]
    OC --> HUD[hudLayout.ts + overlayStyles.ts\n+ dockPanel additions]
```

- **`src/game/cues.ts`** (new, pure): `cues(prev: RenderState, next: RenderState): Cue[]`. No Phaser, DOM or clock. Both the scene and the audio engine call it with the same two states each tick, so they never disagree about what happened.
- **`src/game/audio/`** (new): `AudioEngine` (Web Audio, created lazily on first gesture), `voices.ts` (one function per Cue → oscillator/noise graph, pure data describing the graph so it's testable without a real `AudioContext`), `mix.ts` (phase gain scaling, ambience crossfade, limiter wiring).
- **`src/game/figures.ts`** (new, pure): per-move `Figure` (joint positions for Start_Pose and Target_Pose), mirrored, plus the pure interpolation used for the slow animation.
- **`src/game/ghostMotion.ts`** (new, pure): per-ghost offset functions (sway, stomp, dart) as a function of elapsed ms and `Effects_Level`.
- **`src/game/effectsGovernor.ts`** (new, pure): frame-rate history → `Effects_Level`.
- **`src/game/shadowLayout.ts`** (new, pure): Shadow_Gap computation and the "does the shadow box avoid every other box" check, built on `hudLayout.ts` and `storyMath.ts`.
- **`src/game/assets/manifest.ts`, `placeholders.ts`, `storyMath.ts`** (modified): new asset ids for the Art_Set, moved sun/ghost constants, `artUrl`.
- **`src/ui/hudLayout.ts`, `overlayStyles.ts`, `theme.ts`** (modified): Dock_Panel geometry, carved-wood CSS tokens; existing Compact_Band/Intro_Card/type-scale constants are untouched.
- **`src/session/texts.ts`, `renderState.ts`** (modified, still pure, still in `src/session`): new constants for the title hook, Malayalam word, ghost Captions, mute labels; `RenderState` gains no field here (`shadow` is attached by the controller to the object it passes to the scene, not by `toRenderState`).

### Module layout (new/changed files)

| File | Content |
|---|---|
| `src/game/cues.ts` | `cues(prev, next)`, `Cue` type |
| `src/game/audio/audioEngine.ts` | Lifecycle: create on gesture, mute, suspend/resume, limiter |
| `src/game/audio/voices.ts` | Pure voice specs per Cue and per ambience |
| `src/game/audio/mix.ts` | Phase gain table, ambience crossfade curve, Voice_Budget check |
| `src/game/figures.ts` | `Figure` per move, `interpolateFigure`, mirroring |
| `src/game/ghostMotion.ts` | `ghostOffset(ghost, elapsedMs, level)` |
| `src/game/effectsGovernor.ts` | `nextEffectsLevel(history, level, hidden)` |
| `src/game/shadowLayout.ts` | `shadowGapRect(vm, viewportW, viewportH)`, `shadowFits` |
| `src/game/assets/manifest.ts` | New ids: `tharavad-*`, `ghost-*` art variants, `art.sun` stays code-drawn |
| `src/game/assets/storyMath.ts` | `SUN_Y_HIDDEN = 675`, `GHOST_CENTRES`, `GHOST_HEIGHTS`, the new `GHOST_BOXES`, `SUN_PATH_BOX`, `LAMP`, `coverTransform`, `canvasCss`, `captionBox` |
| `src/game/sessionController.ts` | Passes `shadow` to the scene as a separate argument; calls `cues()` once per publish and forwards to scene + audio |
| `src/game/effectsLevel.ts`, `effectsGovernor.ts`, `flashBudget.ts` | Built in slice 1: levels, particle caps, flash table, reduced-motion read |
| `src/ui/hudLayout.ts` | `DOCK_PANEL` rects for title/breath/dawn |
| `src/ui/overlayStyles.ts` | Carved-wood tokens, Dock_Panel CSS |
| `src/session/texts.ts` | Title hook, Malayalam word, ghost Captions, mute labels |
| `.kiro/hooks/review-texts.json` | PostFileSave hook on `texts.ts` |

### Dependency rules (additions to game-session's table)

| Folder | May import from | Must not import |
|---|---|---|
| `src/game/cues.ts` | `src/session` (types only) | Phaser, DOM, `src/game/audio`, `src/ui` |
| `src/game/figures.ts`, `ghostMotion.ts`, `effectsLevel.ts`, `effectsGovernor.ts`, `flashBudget.ts` | `src/detector` (types), plain math | Phaser, DOM, storage |
| `src/game/shadowLayout.ts` | `src/ui/hudLayout.ts`, `src/game/assets/storyMath.ts` | Phaser, DOM |
| `src/game/audio/*` | nothing project-specific beyond `cues.ts` types | `src/session`, `src/game/pulariScene.ts` |

These are checked by the existing ESLint boundary test (`tests/lint/boundaries.test.ts`), extended with the new paths (Requirement 21.3).

## Components and Interfaces

### Art loading and paths

`public/art/*.webp` is served by Vite exactly like `public/mediapipe/`: Vite copies `public/` verbatim into `dist/` at the build root, so `art/<file>` sits next to `index.html`. `src/game/assets/artUrl.ts` exports:

```pascal
FUNCTION artUrl(file: string) -> string
  RETURN import.meta.env.BASE_URL + 'art/' + file
```

`import.meta.env.BASE_URL` is Vite's own base (`vite.config.ts` sets `base: './'`), so the URL is always relative and resolves under a GitHub Pages sub-path exactly as `mediapipe/` already does. Phaser 3.90's `this.load.image(key, url)` fetches the file by XHR and turns the blob into an image (its `imageLoadType` option defaults to XHR, found in task 1.1), so the request is governed by `connect-src`, not `img-src`. The URL is same-origin, so the existing `connect-src 'self'` allows it and stays untouched (Requirement 1.4, 1.5); the build test therefore checks that policy and that every art URL is base-relative, and no `img-src` entry is added.

On `this.load.on('loaderror', ...)` for one of the ten keys, the scene removes that key from a `loadedKeys: Set<AssetId>` it keeps; `pickRenderer(id, loadedKeys)` (pure, in `placeholders.ts`) returns the placeholder drawer instead of the texture-drawing path for any id not in the set, so a failed load falls back exactly like today and the game stays playable (Requirement 1.6).

### Scene layers and the cover transform

Draw order, back to front, each on its own fixed Phaser depth: `Full_Layer(0)`, `stars(10)`, `sun(20)`, `Front_Layer(30)`, `mist(40)`, `ghosts(50)`, `lamp(60)`, `effects/captions(70)`. The sun is behind the Front_Layer so the house and trees occlude it below the roofline (Requirement 2.1, 3.4).

**Why the first design changed.** Real browser windows are wider than 2:1. A 1366 by 768 screen gives about 1366 by 650 in Chrome (aspect 2.10) and a 1920 by 1080 screen about 1920 by 945 (2.03). The first design bottom-anchored the scene and cropped only the top, which would cut the sun (its highest point is y 120) at those sizes. The supported range is therefore **1.53 to 2.25**, the top crop is capped at 120 logical pixels, and the rest of the crop comes from the bottom. Below 1.53 the house is shown whole.

`coverTransform(viewportW, viewportH)` replaces `envelopeTransform`. It is pure, in `storyMath.ts`, and it returns the scale, the offsets and the crops:

```pascal
CONSTANT MIN_ASPECT   = 1.53
CONSTANT MAX_ASPECT   = 2.25      // the end of the supported range, not a clamp
CONSTANT TOP_CROP_MAX = 120       // logical px; the sun's highest point is y 120
CONSTANT HOUSE_VIEW_W = 1080 * MIN_ASPECT      // 1652.4: visible logical width at the narrow end

FUNCTION coverTransform(W, H) -> { scale, offsetX, offsetY, cropTop, cropBottom, gapTop }
  aspect = W / H
  IF aspect >= MIN_ASPECT:
    scale = max(W / 1920, H / 1080)             // cover
  ELSE:
    scale = W / HOUSE_VIEW_W                    // house-fit: visible x is always 133.8 to 1786.2
  offsetX = (W - 1920 * scale) / 2              // centred horizontally
  excess  = 1080 * scale - H                    // px the scene is taller than the window (negative: shorter)
  IF excess >= 0:
    cropTopPx = min(TOP_CROP_MAX * scale, excess)   // first from the top, at most 120 logical px
    offsetY   = -cropTopPx                          // the scene's bottom edge is at H + (excess - cropTopPx)
    cropTop = cropTopPx / scale ; cropBottom = (excess - cropTopPx) / scale ; gapTop = 0
  ELSE:
    offsetY = H - 1080 * scale                  // bottom-anchored; the gap above is the Sky_Fill
    cropTop = 0 ; cropBottom = 0 ; gapTop = -excess
  RETURN ...
```

At aspect 1.53 the two branches meet (`H/1080 = W/1652.4`), so the transform is continuous across the range end. At the wide end the transform keeps its rule beyond 2.25 (the top crop stays at 120 and the bottom crop grows), so it is defined and continuous there too, but the layout tests are not run past 2.25.

**Worked values** (the crop tests of Requirement 2, criterion 11, use the first four):

| Window | Aspect | Scale | Top crop | Bottom crop | Gap above | Visible logical x |
|---|---|---|---|---|---|---|
| 1530 by 1000 | 1.53 | 0.9259 | 0 | 0 | 0 | 133.8 to 1786.2 |
| 1800 by 800 | 2.25 | 0.9375 | 120 | 106.7 | 0 | 0 to 1920 |
| 1400 by 1000 (below range) | 1.40 | 0.8473 | 0 | 0 | 85 px | 133.8 to 1786.2 |
| 1920 by 800 (above range) | 2.40 | 1.0 | 120 | 160 | 0 | 0 to 1920 |
| 1366 by 650 | 2.10 | 0.7115 | 120 | 46.4 | 0 | 0 to 1920 |
| 1536 by 730 | 2.10 | 0.8 | 120 | 47.5 | 0 | 0 to 1920 |
| 1920 by 945 | 2.03 | 1.0 | 120 | 15 | 0 | 0 to 1920 |
| 1280 by 670 | 1.91 | 0.6667 | 75 | 0 | 0 | 0 to 1920 |
| 1600 by 800 | 2.0 | 0.8333 | 120 | 0 | 0 | 0 to 1920 |

Across the range the visible logical y runs from `cropTop` to `1080 - cropBottom`. The top is never below 120, so the sun at its highest and every ghost box (y 125 and below) stay whole. The lowest visible y is 973.3 at aspect 2.25, so the lamp's base is cropped there (Requirement 4, criterion 7).

**How it is applied (replaces the first design's camera scroll).** Phaser keeps a fixed 1920 by 1080 game size with `Scale.NONE` (no Phaser centring or fitting, Requirement 2, criterion 7). A small function `canvasCss(transform)` returns the canvas element's CSS `left`, `top`, `width` and `height` in pixels (`offsetX`, `offsetY`, `1920 * scale`, `1080 * scale`), and a `resize` listener sets them on the canvas from `coverTransform(window.innerWidth, window.innerHeight)`. The canvas's parent has `overflow: hidden` and the Sky_Fill as its background colour, so the gap above the scene at aspect below 1.53 shows the sky and never a bar. `coverTransform` and `canvasCss` are the pure functions the layout tests use, so the test and the runtime share one source of truth. Rejected: Phaser `ENVELOP` plus a camera scroll (the first design) because it cannot cap the top crop or show the sky above; `RESIZE` because it would put the live canvas size into every drawing function (the reason of game-session D68).

**Sky_Fill.** At load the scene samples the top-row colour of each Full_Layer with Phaser's texture `getPixel` (to be checked with Context7 at task time), and a pure `blendSky(colours, alphas)` mixes the three with the same opacities as the layers. The parent element's background colour is set from it each frame, so the sky above the scene matches the sky in the picture at every sun height.

**House_Safe_Range** (aspect 1.53 to 2.25): the house (x 0.08 to 0.93, which is logical x 153.6 to 1785.6) is inside the visible x range 133.8 to 1786.2 at the narrow end and the whole width is visible at 16:9 and wider. Below 1.53 the house-fit scale keeps the same visible x range. This replaces game-session's supported window (4:3 to 2:1) and is why game-session's criteria 24.8, 24.13 and 24.14 change (Requirement 19.1).

Crossfade: `fullLayerAlpha(timeOfDay, sunHeight)` and the matching front-layer alpha are driven by one smoothed sun height, not the raw `story.sunHeight`, so the picture never jumps on a sudden Weight credit:

```pascal
FUNCTION smoothedSunHeight(prevDisplayed, target, dtMs) -> number
  // exponential approach, time constant 600 ms; monotone toward target, no overshoot
  k = 1 - exp(-dtMs / 600)
  RETURN prevDisplayed + (target - prevDisplayed) * k
```

Night is always opacity 1 (it is the base layer); pre-dawn fades in from sun height 0.15 to 0.55 and out again by 0.85; sunrise fades in from 0.55 to 1. The Full_Layer and Front_Layer of a given time of day always share one alpha value (Requirement 2.2), computed once and applied to both.

### The sun

Code-drawn disc with a radial-gradient glow texture generated once at boot (`this.textures.generateTexture` from a `Graphics` object), not a static asset — the Art_Set has no sun file (Requirement 3.1). `sunY(sunHeight)` changes its hidden value from 525 to **675** (Requirement 3.2; the brief says about 680, see decision A18); `SUN_RADIUS` (110) and `SUN_X` (960) are unchanged. `SUN_PATH_BOX` becomes `{ x0: 850, y0: 120, x1: 1070, y1: 562 }` — only the part above the Roofline (y 562 = 0.52 × 1080) counts as visible progress bar (Requirement 3.5). At sun height 0 the disc (centre y 675, radius 110) spans y 565–785, i.e. entirely below 562, so it is fully hidden behind the house (Requirement 3.3). The first visible sliver appears once `sunY(h) - 110 < 562`, i.e. `h > 3/445 ≈ 0.0067`. The smallest credit the game gives is one Gaja vadivu rep at normal targets: Weight 2 over 5 reps, 0.4 of 26, so `h = 0.01538` (credit is per rep and per hold side, nothing is continuous; the other rep moves give 0.5 or more, gentler targets and hold sides more). The centre then sits at `675 - 445 × 0.01538 = 668.15`, so 3.85 px of the disc show above the roofline, at least 2. Requirement 3.6 (2 of 26, a rise of 34.6 px at the old numbers, now `445 × 2/26 ≈ 34.2 px`) still holds.

Polish pass: the halo, the height-dependent colour and the swell on both disc and halo are specified in "Polish pass" below (Requirement 3.8 to 3.12). The sun's ragged left edge at low heights is the trees of the Front_Layer and is correct (A22).

Dawn glow swell (Requirement 3.7): a tween on the glow texture's scale from 1.0 to 1.6 over 3000 ms, started once when `screen` becomes `dawn`, held at 1.6 — implemented with Phaser's tween system in the scene (not pure; covered by the Cue `dawn` triggering it, unit-tested indirectly through `cues()` returning `dawn` exactly once per session, Property in Requirement 6.8/7 area, see below).

### Night life and the lamp

Stars (`src/game/stars.ts`, pure): the stomp period was changed from the first sketch's sin(t/900) (2.83 s) to 1.8 s so the smoke puff starts exactly when the foot lands (task 1.6; reason: the puff and the stomp were out of step). Odiyan's smoke counts against the particle cap together with the stars: at most 8 smoke particles, and stars plus smoke never exceed `particleCap(level)` (80 and 10 of room at `full` and `reduced`; no smoke at `minimal` or `still`). Stars are fixed sprites, not an emitter, so at `minimal` and `still` (cap 0) all 40 are still drawn and count as 0 particles, because Requirement 4.1 asks for stars at every level; they do not twinkle at `still`. A fixed set of 40 point sprites (pure positions, seeded so the test can check them), alpha from a twinkle function with ≤10% amplitude, each fading to 0 by sun height 0.9 (Requirement 2.8, 4.1). Stars are required (task 1.6). Fireflies and mist are driven by `Effects_Level` (Requirement 4.2, 4.3) and are the only cuttable part of the night life (task 1.13, optional): implemented, but allowed to ship with the simplest particle emitter Phaser provides, or cut, if time is short.

Fireflies and mist (`src/game/fireflies.ts`, pure; task 1.13). Fireflies: seeded, each with a home point and a drift of at most 30 px in x and 25 px in y. Homes lie in two yards, x 180 to 800 and x 1120 to 1740, y 330 to 530, so a firefly stays at least 20 px left or right of the Sun_Path (x 850 to 1070) and below every ghost's head (the lowest ghost box top is y 160; fireflies stay at y 305 or lower). They fade out smoothly between sun height 0.2 and 0.7, and exist only at `full` and `reduced`. Count: at most 14 at `full` and 6 at `reduced`, and never more than the room left in `particleCap` after the stars and Odiyan's smoke, so stars plus smoke plus fireflies never exceed the cap. At `reduced` that room is 2 (50 − 40 − 8), so `reduced` draws 2 fireflies, not 6; "at most 6" still holds and the cap wins (reason: the stars and the smoke already use 48 of 50). Each firefly's glow is a gentle change, not a flash (A19): a slow sine fade of 0.05 to 0.15 Hz between 0.4 and 1 of its brightness, each firefly with its own seeded frequency and phase so they never pulse together. By the flash definition (a change of more than 10% of full brightness within one update) the largest change of any one firefly is 0.283 per second, which is at most 1% in one update at the 30 fps floor (34 ms) and under 3% in 100 ms. The flash table row `fireflyGlow` therefore records `maxChangePct` 3 (not a flash by `isFlash`), so the 14 fireflies together add no flash starts at any level (`flashRate` is 0), and no firefly goes through the limiter. (The first version pulsed at 0.2 to 0.5 Hz between 0.25 and 1, counted as a 75% flash at 0.5 per second each, up to 7 starts per second for 14 fireflies counted together.) Mist: five soft ellipses in a ground haze at y 620 to 780 (below the roofline, so the Sun_Path stays clear), alpha at most 0.12, fading out between sun height 0.3 and 0.8, drifting at most 60 px sideways at `full`, fixed at `reduced` and `still`, none at `minimal`. Like the stars, the mist is fixed sprites, not an emitter, and counts 0 against the cap, because it must be drawn at `still` where the cap is 0.

Lamp (Requirement 4, criteria 4 to 7): the lamp stands on the courtyard to the right of the breath Dock_Panel, centred on **x 1640 with its bottom at y 1020**, **560 logical px high**, so 215 wide (`lamp.webp` is 359 by 935; 359 × 560 / 935 = 215). Its box is x 1532 to 1748, y 460 to 1020. The first design (x 1600, bottom 650) put it in the middle of the house and was replaced.

- *Clear of the panel.* The breath Dock_Panel is at most 50vw wide and centred, so its right edge is at logical x `960 + 0.25 × visibleWidth`: 1373 at aspect 1.53 (visible width 1652.4) and 1440 at aspect 2.25 (1920). The lamp's left edge, 1532, is at least 92 px to the right of it at every size. The flame glow is capped at a radius of 140, so it spans x 1500 to 1780 and stays right of the panel.
- *Crop check at 1.53.* The visible x range there is 133.8 to 1786.2. The lamp box (right edge 1748) and the glow (right edge 1780) fit with 6 px to spare, so the lamp does not need to move left. If a later change of the glow radius pushes it past 1786, the lamp moves left, never the panel. The test asserts this at aspect 1.53 and at the eight Fit_Sizes.
- *Vertical crop.* The lowest visible y is 973.3 at aspect 2.25 and 1033.6 at 1366 by 650, so the lamp's base (y 960 to 1020) is partly cropped only at the widest windows, by at most 47 px. The test requires y 460 to 960 (the lamp body and flame) to be visible at every size.
- *Drawing.* The lamp image keeps its size. The flame glow follows `lampScale` of `breath.progressFraction` (the existing pure function, reused unchanged: drawing math, not a threshold or timer), so it swells over the 4 s in-breath and fades over the 6 s out-breath (Requirement 4.4). Flicker (at most 8% of the glow's brightness, Requirement 4.5) is a second, faster sine term on the glow's alpha only, listed in the flash table (`flashBudget.ts`).

### Ghosts: placement, motion, reactions, captions

**Ghost size and boxes (Requirements 5.1, 5.3, 5.6).** The ghost images are large (up to 971 px high), so `GHOST_BOXES` are **not** built from the files' own pixel sizes. Each ghost is scaled to a fixed logical height, keeping its proportions, and is anchored at the bottom centre of its image. The centres' x are 330, 640 and 1450.

| Ghost | File | Scaled to | Image x range | Bottom anchor y | Largest motion | Box (x0, y0, x1, y1) |
|---|---|---|---|---|---|---|
| Yakshi | 472 by 971 | 214 by 440 | 223 to 437 | 590 | sway dx ±18, dy ±6 | (205, 144, 455, 596) |
| Odiyan | 573 by 957 | 258 by 430 | 511 to 769 | 590 | stomp dy −10 to 0; smoke puff up to 40 px to each side and 20 px below the feet | (471, 150, 809, 610) |
| Chathan | 672 by 902 | 276 by 370 | 1312 to 1588 | 570 | darts dx ±40, dy ±40 | (1272, 160, 1628, 610) |

(Widths are `fileWidth × height / fileHeight`, rounded up: 213.9, 257.5 and 275.7.)

*Why these y values.* Every box must lie within y 125 to 645: the top crop is at most 120, so a box starting at 125 or lower is never cut, and the band's top edge in the logical scene is 648 at 16:9 and 632 at aspect 2.25 (`cropTop + 0.60 × visibleHeight` = 120 + 0.60 × 853.3), the smallest value in the range. The lowest box edge is 610, which clears 632 by 22. Chathan's anchor is 570 and not 590 because its darts reach 40 px below the anchor (590 + 40 = 630 would clear 632 by only 2). The other bands' tops are larger: 668 at 1366 by 650, 667.5 at 1536 by 730, 687 at 1920 by 945 and 678 at 1280 by 670.

*Clear of the sun.* The Sun_Path is x 850 to 1070. Odiyan's box ends at x 809 (left of 840) and Chathan's starts at 1272 (right of 1080), so no box reaches the Sun_Path and the Captions have free room on both sides. Yakshi's box starts at x 205, inside the visible x range at aspect 1.53 (133.8). Chathan's box ends at 1628, inside 1786.2.

The layout test checks these boxes at the eight Fit_Sizes and at aspects 1.53 and 2.25 against the Compact_Band, the Sun_Path and the visible area, so the check is proven for the box the ghost can actually reach, not just its resting position. `ghostMotion.ts` clamps each ghost's offset to the numbers in the table, and the Odiyan puff is drawn only inside its box.

```pascal
// src/game/ghostMotion.ts (pure)
FUNCTION ghostOffset(ghost: GhostName, elapsedMs: number, level: EffectsLevel) -> {dx, dy}
  IF level == 'still': RETURN {dx: 0, dy: 0}
  SWITCH ghost
    'yakshi':  sway,  dx = 18*sin(elapsedMs/1400), dy = 6*sin(elapsedMs/2600)
    'odiyan':  stomp, dy = -10*abs(sin(PI*elapsedMs/1800)), dx = 0   // lands every 1.8 s, and each landing starts one 0.9 s smoke puff
    'chathan': dart,  dx/dy driven by a small pseudo-random waypoint walk, clamped to ±40px, re-targeted every 500-900ms
  CLAMP dx, dy to the documented largest motion per ghost (used to build GHOST_BOXES)
```

Flinch (Requirement 6.1, 6.2): the scene keeps a per-ghost `flinchUntilMs`; on a `rep` Cue naming a ghost it sets that ghost's `flinchUntilMs = now + 350`, and on a `heldSecond` Cue it sets it for every ghost with `presence > 0`. While `now < flinchUntilMs` the ghost's scale pulses slightly (a fixed, capped bump, not open-ended), which both satisfies "flinch" and keeps the flash-rate rule (Requirement 16.3, 16.4): one bump per Cue, Cues are naturally rate-limited by the detector/session's own rep/hold cadence, and the scene additionally clamps flinch starts to at most one per ghost per 350ms window (Requirement 6.2) regardless of Cue burstiness.

Ghost flee (Requirement 6.3, 6.7): on a `ghostFlee` Cue the scene starts a 1600ms tween (shrink to 0 scale, alpha to 0, slight upward drift — "dissolves into light") and shows that ghost's Caption. On the transition to `dawn`, any ghost still above presence 0 gets one `ghostFlee` Cue each (from `cues()`, Requirement 7.8/6.7); the **scene**, not the cue function, staggers their *visual* start by 700ms each (Requirement 6.7, 15.4) by queuing them — the cue function itself fires all qualifying `ghostFlee` Cues in the same call, in ghost order, so the pure function stays trivially testable, and only the stateful scene owns the 700ms stagger and the one-Caption-at-a-time queue (Requirement 6.6).

*Reactions in code (task 4.10).* The pure `src/game/ghostReactions.ts` holds the per-ghost flinch and flee state and the curves; `PulariScene` only applies the pose it returns. Every flinch start and every flee start asks the shared flash limiter once. A refusal, and the `still` level, make a flinch a soft 15% dip in opacity with no scale change, and make a flee run without the sideways shake and the scale swell and with a dimmer light. The shrink and the fade always take the full 1.6 s. A flee has a panic (first 25%: a shake of 10, 6, 3 or 0 px at full, reduced, minimal, still, and an 8% swell) and then shrinks to 0 while the ghost fades, drifts up (40, 30, 20, 0 px) and a soft light swells and fades at the ghost's place. In the calm phases (yoga, breath, dawn) the shake, the swell and the drift are 40% of those values and the light is dimmer; a flinch there is half the bump. A ghost that has fled has presence 0, so the pose carries the opacity it had before and fades from it. A flee at dawn is staggered 700 ms per ghost; a waiting ghost is held as it was. A missed rep, a broken hold or a hint gives no Cue, so nothing reacts to it. Only the active ghost flinches: on a `rep` it is the ghost whose presence dropped (the Cue's ghost); on a `heldSecond` it is, for every hold, the ghost with the highest presence that is not fleeing and has presence above 0, ties broken in the order Yakshi, Odiyan, Chathan. So exactly one ghost flinches per held second, and none when every ghost has fled or is fleeing (the decision is A21).

> Note (haunted-story, spec 6): ghost flee and captions in the routine described in this section are replaced; ghosts flee at dawn only. See `.kiro/specs/haunted-story/design.md` section 6 and the updated criteria in `requirements.md`.

*Captions in the routine (R6.3, R6.8).* A `ghostFlee` Cue queues that ghost's Caption at once, in the routine as well as at dawn, drawn by `captionBox` at the ghost's box centre. The queue remembers which ghosts it has captioned this session (until `clear`, at the end of the dawn or at a session reset), so a ghost captioned in the routine is not captioned again at dawn. R6.8 already allows one flee per ghost per session, so this is a second guard, not a change of behaviour.

Captions live in `texts.ts` (Requirement 6.4). Each ghost speaks about itself. The texts are the user's, verbatim:

```typescript
export const GHOST_FLEE_CAPTIONS: Readonly<Record<GhostId, string>> = Object.freeze({
  yakshi: "Sunrise? My hair isn't ready!",     // 29 characters
  odiyan: "Fine! I'll come back as a goat.",    // 31 characters
  chathan: "You win. I hid your slippers.",     // 29 characters
});
```

The limit is **36 characters on at most two lines** (the user's decision; the 24-character limit of the first draft was not in the user's brief, see decision A4).

*Where the Caption is drawn (replaces the top Caption lanes).* The lanes at the top of the scene are removed: the ghosts' heads are there and wide windows crop the top. The Caption_Plaque appears where the ghost was, while the ghost shrinks away. `captionBox(ghost, transform)` is a pure function in `storyMath.ts`:

```pascal
FUNCTION captionBox(ghost, visibleRect, muteRectLogical) -> Box
  plaque = 500 wide by 148 high      // 2 lines of 48 logical px at line height 1.2 plus 16 px padding; narrower when the text is short
  centre = centre of GHOST_BOXES[ghost]      // where the ghost was
  box = plaque centred on `centre`
  box = clamp box inside visibleRect inset by 16 px      // inside the visible scene at the current window
  box = push box out of x 840..1080 (the Sun_Path column)  // to the ghost's own side: left of 840 or right of 1080
  box = push box out of muteRectLogical                    // the Mute_Button, top right
  RETURN box
```

Resting results at 16:9: Yakshi's plaque x 80 to 580 (clamped to 150 to 650 at aspect 1.53), Odiyan's x 390 to 890 is pushed left to 340 to 840, and Chathan's x 1200 to 1700. Their y is the ghost box's centre ±74: Yakshi 296 to 444, Odiyan 306 to 454, Chathan 311 to 459, well above the band (632 at the narrowest). The layout test checks, at the eight Fit_Sizes and at aspects 1.53 and 2.25, that each plaque is inside the visible scene, outside x 840 to 1080, clear of the Mute_Button and above the Compact_Band. The Shadow test (Requirement 12.5) uses the same three boxes.

*Size on screen.* The text is 48 logical px. The smallest scale among the Fit_Sizes is 0.6667 (1280 by 670), which gives 32.0 screen px, the game-session floor (criterion 3). The test asserts it.

*During the routine as well as at dawn.* A `ghostFlee` Cue during the routine starts the same panic, shrink and dissolve and shows the same Caption plaque, so a ghost banished at rep 3 of Gaja vadivu speaks at once (Requirement 6.3). The queue shows one Caption at a time in the order Yakshi, Odiyan, Chathan (Requirement 6.6).

*Dawn queue timing (task 4.7).* Requirement 6.6 (one Caption at a time), 6.3 (3 s each) and 15.4 (700 ms apart) cannot all mean "exactly 700 ms apart", because a 3 s plaque would overlap the next. The queue (`src/game/captionQueue.ts`) reads 700 ms as the lower bound: each Caption starts when the previous one has finished (3 s) and never sooner than 700 ms after it, so at dawn they start 3 s apart. Reason: it keeps one plaque on screen and keeps `captionAppear` at most 1 start per 700 ms in the flash table. The first Caption starts when the dawn begins. To change this to a true 700 ms overlap, 6.6 would have to allow more than one plaque; that is the user's call.

*Dawn glow swell and birds (task 4.7).* The swell is a smoothstep from 1.0 to 1.6 over 3 s, asked from the flash limiter once; if refused, or at the `still` level, it takes 6 s (a gentler change, never skipped). Birds (`src/game/dawnMath.ts`) are line strokes, at most 6, 3, 0 and 0 per level, flying left to right across the visible width in the sky band y 170 to 380, which lies above every dawn Dock_Panel at the tested sizes; they start with the dawn screen and fade in over 1.5 s. They are not particles of the emitter cap: at dawn the stars, smoke, fireflies and mist have all faded out, so the 6 strokes never add to the 48 used at night.

*Reaction tasks.* Flinch (6.1, 6.2), panic and dissolve (6.3) and the Caption plaque during the routine (6.5) are built after the cue function and the texts exist, in slice 4 (task 4.10).

### The cue function

```pascal
// src/game/cues.ts (pure, no Phaser/DOM/clock)
TYPE Cue =
  | { kind: 'sessionReset' }
  | { kind: 'rep'; ghost: GhostId | undefined }
  | { kind: 'heldSecond' }
  | { kind: 'sideChange' }
  | { kind: 'moveComplete' }
  | { kind: 'ghostFlee'; ghost: GhostId }
  | { kind: 'phaseChange'; phase: StoryState['phase'] }
  | { kind: 'breathIn' }
  | { kind: 'breathOut' }
  | { kind: 'dawn' }

FUNCTION cues(prev: RenderState, next: RenderState) -> Cue[]
  out = []
  IF next.screen == 'title' AND prev.screen != 'title': RETURN [{kind:'sessionReset'}]  // exclusive (R7.10)
  IF reps done rose (same moveId): out.push({kind:'rep', ghost: ghostThatDropped(prev, next)})
  IF floor(hold.heldMs/1000) rose (same moveId+side): out.push({kind:'heldSecond'})
  IF move.side changed (same moveId): out.push({kind:'sideChange'})
  IF routineIndex rose OR (prev.screen=='move' AND next.screen=='breath'): out.push({kind:'moveComplete'})
  FOR each ghost where prev.presence>0 AND next.presence==0: out.push({kind:'ghostFlee', ghost})
  IF prev.story.phase != next.story.phase: out.push({kind:'phaseChange', phase: next.story.phase})
  IF next.screen=='breath': derive breath half-cycle edge from breath.progressFraction, push breathIn/breathOut at most once per call
  IF next.screen=='dawn' AND prev.screen!='dawn': out.push({kind:'dawn'})
  RETURN out in the fixed order above (R7.11)
```

`ghostThatDropped` replays the exact game-session rule (Requirement 16.2 of game-session: reps lower the ghost picked by `kalariRepCount % 3` in Yakshi/Odiyan/Chathan order) by comparing which `story.ghosts[i].presence` actually fell between the two states — it reads only the two `RenderState`s, no session internals, so it stays a pure function of its two inputs (Requirement 7.1). Breath in/out edges are derived purely from `breath.progressFraction` and the known 4s/6s split (`BREATH_IN_MS`/`BREATH_CYCLE_MS` already exported by `storyMath.ts`), comparing `prev` and `next` fractions to detect which 10-second sub-window the fraction moved into — no new timer, just arithmetic on data already in `RenderState` (Requirement 7.9, 19.3).

`cues(s, s)` returns `[]` for any `s` (Requirement 7.2) because every branch above is a strict inequality or a transition test; this is the required property test.

### Audio engine

```pascal
// src/game/audio/audioEngine.ts
INTERFACE AudioContextLike  // mirrors dev/recorder/cues.ts's AudioContextLike; same shape reused for testability
  currentTime, destination, createOscillator(), createGain(), createBufferSource(), createBuffer(), createBiquadFilter()

CLASS AudioEngine
  CONSTRUCTOR(factory: () => AudioContextLike, nowMs: () => number)
    // no context created yet (R8.2)
  onFirstGesture(): creates ctx, master gain -> DynamicsCompressorNode (limiter) -> ctx.destination
  setMuted(on: boolean): master gain to 0 or restored level; never persisted (R8.4)
  onCue(cue: Cue, phase: Phase): looks up voices.ts spec, checks Voice_Budget (mix.ts), schedules or drops (R8.8)
  onAmbience(sunHeight: number): sets night/dawn ambience gains from the crossfade curve (R9.1)
  onVisibilityHidden()/onVisibilityVisible(): ctx.suspend()/resume() (R8.5)
  // any thrown error from context creation/resume is caught and logging is silent; engine stays in 'silent' mode (R8.6)
```

Lifecycle hookup: `main.ts` wires `AudioEngine.onFirstGesture` to the same keyboard/pointer listeners `KeyboardInputSource`/the overlay already attach for the first interaction — a `once` listener on `pointerdown`/`keydown` at the document level, added once in `boot.ts` so the pure `SessionController`/`sessionMachine` stay untouched (no game logic changes). The Mute button is icon-only (a speaker drawn in CSS, with a slash when muted; no text, no emoji, no font dependency), a square of 1.9 em at the button label size, in the top right corner of the viewport (`top` and `right` 2vh), with the accessible names "Mute sound" while sound is on and "Unmute sound" while muted, both constants in `texts.ts`. It sits above every other layer and is checked against the Compact_Band, the Intro_Card_Region, the Sun_Path, the Ghost_Boxes and the three Caption_Plaque boxes (Requirement 14.7). The Mute button and the `M` key (Requirement 8.3) are a new `UiAction = 'toggleMute'` the overlay sends; `toggleMute` does not go through `SessionMachine` (muting is presentation, not session state) — it is handled directly by a small `MuteController` in `src/game` that both calls `AudioEngine.setMuted` and updates the button's pressed state, independent of `RenderState`.

*Mute wiring (task 2.7).* The `MuteController` is two lines in `bootPulari`, not a class: `toggleMute()` sets a local `muted` flag from `AudioEngine.toggleMuted()` (or flips it when there is no engine, so the button still toggles, Requirement 8.6) and calls the optional `RenderTarget.setMuted(muted)`. Both the overlay's `toggleMute` action and the `M` key call it; neither reaches `SessionMachine` or `uiActionToInput`. The button's state reaches the view model as a second argument, `toViewModel(render, muted = false)`, which returns `mute: { id: 'toggleMute', label, muted }` on every screen. `src/session` only builds the label from `MUTE_LABEL`/`UNMUTE_LABEL`; it imports nothing from audio. The overlay keeps the flag, builds the button once (so it keeps focus) and sets `aria-label` and the slash class on each render. The name changes with the state, so the button has no `aria-pressed`. The mute button is not in `buttons`, so `planRegions` and the overflow estimate do not see it. It is `position: fixed` at `top: 2vh; right: 2vh`, 1.9 em square at the button label size, with the `buttonBg`/`buttonText`/`buttonBorder` tokens (the existing 7:1 contrast test covers that pair); the speaker and the slash are CSS (`clip-path` and borders), no text, emoji or image. `M` (either case, no Ctrl/Meta/Alt) is read in `keyDown` before the Space and action keys: it works on every screen in both modes, a repeat is handled (default prevented) but does nothing, and `KeyboardStep.toggleMute` carries it to `KeyboardInputSource`'s `onToggleMute` callback. The 400 ms figure is the session machine's rep minimum for Space reps and is not a keyboard-layer guard, so `M` needs no exemption; like Stop (R27.9) it is never guarded, because a sound control must always work. Mute is never written to storage.

Limiter and Voice_Budget (Requirement 8.7, 8.8, 8.9): one `DynamicsCompressorNode` (threshold −12dB, ratio 12, fast attack/release) sits after the master gain, so peaks are always limited regardless of how many voices overlap. The Voice_Budget is a second, independent guard that *prevents piling on* rather than relying on the limiter to just squash it: `mix.ts` keeps a list of `{cueKind, startedAtMs, peakGain}` for currently-sounding voices (pruned by each voice's own known duration) and `canStart(newPeakGain)` returns false once the sum would exceed `VOICE_BUDGET = 1.0`; additionally, a repeat of a Cue kind already sounding is dropped outright (e.g., a burst of `rep` Cues within one bell's decay never stacks). This is the required property test: for any sequence of Cues fed at any times, the sum of concurrently-scheduled peak gains never exceeds `VOICE_BUDGET`.

Calm phases (Requirement 9.7). The yoga and breath phases stay calm: a ghost may flinch there, which makes no sound of its own, and a ghost that flees there gets the soft whoosh without the wobble. `voices.ts` exposes `voiceFor(cue, phase)`: for `ghostFlee` it returns the whoosh plus the wobble layer when `phase` is `kalari`, and the whoosh alone for `yoga`, `breath` and `dawn`; every other cue's voice is the same in every phase except for the gain of the next paragraph. A ghost that flees when the screen becomes dawn is in the `dawn` phase, so it gets the soft whoosh too. The cue function is unchanged: it still returns one `ghostFlee` Cue, and the engine picks the voice from the phase it already receives in `onCue(cue, phase)`.

Phase gain (Requirement 9.3): `PHASE_GAIN: Record<'kalari'|'yoga'|'breath', number> = {kalari: 1.0, yoga: 0.6, breath: 0.45}`, multiplied into every cue voice's gain and into the ambience crossfade, read from `story.phase` already in `RenderState`.

Sound content (Requirement 9.2) — each a pure `VoiceSpec` (oscillator type, frequency/sweep, envelope, optional filtered-noise burst) in `voices.ts`, so the *shape* of each cue sound is unit-testable (frequencies, durations, gain envelopes) without any audio actually rendering:

| Cue | Sound shape |
|---|---|
| `rep` | Short (~90ms) low sine "tap" with a fast decay, like a soft drum. |
| `heldSecond` | ~60ms triangle tick; frequency rises with held whole-seconds (`baseHz * 1.02^heldSeconds`, capped). |
| `sideChange` | Two quick (~70ms) tones, a fifth apart, soft sine. |
| `moveComplete` | ~500ms bell: sine + a quiet higher partial, slow decay. |
| `ghostFlee` | ~700ms filtered-noise whoosh (lowpass sweep). **Kalari phase only:** a short pitch-wobble sine layered in for the "comic wobble". In the yoga, breath and dawn phases the voice is the same soft whoosh with no wobble layer (Requirement 9.7). |
| `breathIn` / `breathOut` | ~1.5s soft sine ramp up / down in both pitch and gain. |
| `dawn` | ~2s three-note rising chord, sine, soft attack. |
| ambience (night) | Filtered noise (crickets: bandpass-swept short bursts), a very low sine drone, slow lowpass-filtered noise (wind). |
| ambience (dawn) | A warmer low drone (higher filter cutoff than night) plus occasional short bird chirp bursts (bandpass noise or quick sine glides), capped at 2 concurrent (R9.6). |

Failure mode (Requirement 8.6): `onFirstGesture` wraps context creation in try/catch; any throw (or a `resume()` rejection) sets an internal `silent` flag, after which `onCue`/`onAmbience` are no-ops — the Mute button still toggles a (meaningless but harmless) flag so its UI contract doesn't special-case this state.

### Move figures

```pascal
// src/game/figures.ts (pure)
INTERFACE FigureJoints  // head, shoulders L/R, elbows L/R, wrists L/R, hips L/R, knees L/R, ankles L/R — 13 points
  readonly [joint: string]: {x: number, y: number, z: number}   // 3D figure space, not image space
  // x: left to right in the front view (anatomical LEFT is the larger x); y: downward;
  // z: forward, the way the figure faces (toward the viewer in the front view). 0.2 = one shoulder width.

TYPE FigureView = 'front' | 'side' | 'threeQuarter'   // which way task 3.3 projects the joints to draw them

INTERFACE Figure
  readonly moveId: MoveId
  readonly view: FigureView
  readonly start: FigureJoints
  readonly target: FigureJoints
  readonly sided: boolean

FUNCTION mirror(joints: FigureJoints) -> FigureJoints   // flips x only (y and z unchanged) and swaps L/R names
FUNCTION interpolateFigure(a: FigureJoints, b: FigureJoints, t: number) -> FigureJoints  // lerp per joint, t in 0..1 eased
```

Each of the nine `Figure`s is authored as plain joint coordinates chosen to satisfy Requirement 10.4–10.10 (see "Figure test" below) — these are drawing data, not thresholds, so authoring them is not a `src/detector` change. The overlay draws a `Figure` with simple line segments (bones) and dots (joints) with a glow filter, in the Figure_Reserve of the Intro_Card (full size) **Replaced (polish pass, Requirement 10.3, A8, A25):** the first design also drew a small version above the Right_Panel's count during a Compact_Step. That compact figure is cut; it cannot be read from 2 m. Only the Intro_Card figure (full size) and the calibration figure remain.

**Drawing the move Figure (task 3.3).** Channel: the view model gets `moveFigure: { moveId, side, size } | undefined` (`full` in the Intro_Card; `compact` on a playing, hinted or offer step that has a count; none on get-ready, recalibrating and non-Move screens, where the calibration figure or nothing shows). `side` is the prompted side from the RenderState. `main.ts` passes `moveFigureShape` (in `src/game/figures.ts`) into the overlay as a `MoveFigureSource` function typed in `src/ui/figureSvg.ts`, so `src/ui` imports only `src/session` and never `src/game`. The overlay calls it every render with the milliseconds since the figure appeared (the overlay's own `performance.now()` clock, restarted when the move or size changes; no session timer) and the reduced-motion flag (the same `prefers-reduced-motion` host, read at each render). It gets plain numbers back (`FigureShape`) and updates one reused SVG per size in place. The viewBox is one fixed frame per move (`figureFrame`: the union of the start, target and their mirrors), so the figure does not change size while it moves or flips. Joints are drawn without depth sorting (one colour, so the order is not visible). `full`: a sided move starts on the prompted side (left, from the machine) and flips every second cycle (`figureAt`); `compact`: stays on the prompted side and repeats one cycle. Reduced motion: the target pose of the prompted side, still. Layout: the Intro_Card holds the instruction and a slot of 26% (`FIGURE_RESERVE`) side by side; the target row and the gentler line keep the full inner width and the 74% limit as before. Reserving the target row too was tried and made the Virabhadrasana II Intro_Card with a hint overflow by 24 px at 1280x800 in the estimate, so the slot ends with the instruction. **Replaced (polish pass): the compact figure is cut and `compactFigureHeightPx`, the `compact` size of `moveFigure` and the compact draw path are removed (see "Polish pass"). The rest of this paragraph about the compact figure is history and is not built.** Compact figure (cut): `compactFigureHeightPx` takes the Right_Panel's estimated height from `estimateRegion`, and draws the figure (6 to 12 vh tall, above the count) only if it and one block gap fit in the Compact_Band; otherwise it is left out and nothing moves or shrinks. It is hidden in portrait windows. Glow: the lamp-gold stroke and `drop-shadow` of the calibration figure, static (no flashing).

**Figure test** (Requirement 10.4): the test converts a `Figure`'s `target` (and `mirror(target)` for the other side) into a full 33-landmark `PoseFrame` using the same `tests/generators/bodyPose.ts`-style mapping already used by the detector's own property tests — only the 13 figure joints are meaningful; the remaining MediaPipe landmarks (face, hands) are filled with plausible fixed positions and full visibility, since no move's enter threshold reads them. For each rep move the test calls `getRepMove(moveId, 'standing').sample(measureFrame(frame, DEFAULT_THRESHOLDS), DEFAULT_THRESHOLDS)` and asserts every channel's `enterAllowed && qualifies` are true and `enterValue` clears the channel's own `enter.threshold` (e.g. `squat.bentDeg` for Gaja vadivu, `lunge.bentDeg` for Ashva vadivu, `swing.forwardDeg`/`swing.straightLegDeg` for the leg swing). For each hold move the test calls `HOLD_EVALUATORS[moveId](measureFrame(frame, ...), DEFAULT_THRESHOLDS, 'entry', false, side)` and asserts `.valid === true` (and `.side` matches for sided holds). This directly satisfies Requirement 10.4 using the detector's own exported functions (`measureFrame`, `getRepMove`, `HOLD_EVALUATORS`), with no threshold duplicated or guessed.

**Figure view per move** (rule: the figure must match the instruction text in `texts.ts` and the detector). A front-only figure cannot show a forward movement, and drawing a forward leg as a leg to the side teaches the wrong movement. So every Figure stores 3D joints and a `view`. Task 3.3 projects with screen x = x·cos(yaw) + z·sin(yaw), screen y = y, and draws the joints with the larger depth −x·sin(yaw) + z·cos(yaw) in front; the yaw is 0° for `front`, 90° for `side` (forward points right on screen) and 40° for `threeQuarter` (forward points right and a little toward the viewer, so the left and right versions still look different).

| Move | View | Reason (from the instruction text) |
|---|---|---|
| Gaja vadivu | `side` | "reach straight forward at shoulder height" and "bend both knees into a squat": the forward reach and the knees travelling forward are only visible in profile. |
| Ashva vadivu | `threeQuarter` | "Step forward into a short lunge ... front knee ... back leg long": the front foot forward and the back leg behind must show; three-quarter also tells "left foot forward" from "right". |
| Kalari leg swing | `threeQuarter` | "swing it forward to about knee height": the leg must rise forward, not out to the side; three-quarter tells "Left, then right". |
| Standing forward bend | `side` | "Fold forward until your hands reach your knees or lower": the fold at the hip is only visible in profile. The front view needed a torso squashed to nothing. |
| Side dodge | `front` | "Step to one side so your hips and shoulders both move": the movement is sideways. |
| Pranamasana | `front` | "palms together at your chest with your elbows bent": a front pose. |
| Hasta Uttanasana | `front` | "Reach both arms straight up overhead": a front pose. |
| Virabhadrasana II | `front` | "feet wide ... arms straight out to the sides": the wide stance and the arms are in the frontal plane, as warrior II is always drawn. |
| Vrikshasana | `front` | "sole of one foot on your standing calf or inner thigh, never on the knee": the foot position is clearest from the front, where the detector also measures it. |

Only `front` figures have z = 0 everywhere. The detector measures joint angles from World_Landmarks (3D) when present, and positions from Image_Landmarks (x and y only). The Figure test therefore builds image landmarks from (x, y) and world landmarks from (x, y, z), the same way the detector receives them. The forward leg of the swing and the lunge are authored in 3D so the angles hold in 3D: leg swing hip flexion about 42° (above `swing.forwardDeg`, and no more than 15° over it, Requirement 10.10) with both knees 180°, the swinging foot forward; lunge front knee 118°, back knee 180°, the feet about 0.6 (3 shoulder widths) apart front to back. A swing "to about knee height" would need about 60°, which is beyond Requirement 10.10's 15° ceiling, so the figure stops at 42° and the text is left as it is (decision needed from the user if a higher swing is wanted).

Specific pose notes, all expressed as joint angles the test checks directly:
- **Gaja vadivu** (10.6): wrists coincide (`start=target` for both wrists), elbows straight (angle ≥ `arm.straightDeg`=150°) with wrists forward of shoulders at shoulder height, knees at a partial bend below `squat.bentDeg`=135° (e.g. 120°) but above a "no deep squat" floor of `135 - 15 = 120`... chosen as exactly 120° to stay inside the "entry value plus 15°" ceiling of Requirement 10.10.
- **Vrikshasana** (10.7): lifted ankle placed at `footTolSwu.entry`=0.55 SWU from the standing calf segment and `ankleKneeHeight` ≥ `kneeBandSwu.entry`=0.25 SWU above the standing knee — authored directly from these two config constants so the figure and the threshold cannot drift apart.
- **Ashva vadivu / leg swing** (10.8): working knee at `lunge.bentDeg`−10°=120°, back knee at `lunge.straightDeg`+5°=165°; swing knee at `swing.straightLegDeg`+5°=165°, hip flexion at `swing.forwardDeg`+10°=40°.
- **Virabhadrasana II / Hasta Uttanasana** (10.9): arms abducted at 90° shoulder angle (mid-`abductMin..abductMax` entry range) for Virabhadrasana, both shoulder angles at `overheadDeg.entry`+10°=140° for Hasta Uttanasana.
- **No floor pose, no jump, no excess depth** (10.10): every authored angle is checked at authoring time to sit between the move's `enter` threshold and that threshold ±15°, enforced by a second unit test that reads the same config constants and the authored Figures and asserts the gap.

Calibration figure (Requirement 11): a static standing `Figure` (arms relaxed, not the "straight forward" Gaja pose) with knees ≥ `squat.straightDeg`=160°, shoulder angle <30° (arms down), elbows ≥ `arm.straightDeg`. Drawn next to `CALIBRATING_LINE`, not animated (it's a single `Target_Pose`, no Start_Pose needed), included in the game-session overflow estimate as one more block in the calibrating card (Requirement 11.3) — this is the one new overflow-estimate entry this spec adds to an existing, unmodified estimate function.

**Where the calibration figure is drawn and how (task 3.4).** It is drawn by the DOM overlay as an inline SVG (the card is an opaque HTML panel, so a Phaser drawing would sit under it). The pure data stays in `src/game/figures.ts`: `CALIBRATION_FIGURE` (`view: 'front'`, one `target` pose, z = 0, still, so reduced motion needs no special case), `projectFigure(joints, view)` and `calibrationFigureShape()`, which give plain numbers (bones, joints, head circle) in a `FigureShape`. `src/ui` imports only `src/session`, so `src/ui/figureSvg.ts` declares a structurally identical `FigureShape` and builds the SVG; `main.ts` (the composition root) passes `calibrationFigureShape()` to `createOverlayController` as a third argument. Nothing moves to `src/session`, and `figures.ts` only gains exports. The view model gets `figure: 'calibration' | undefined`, set exactly when the calibrating line or the get-ready line is shown (so it is gone while a hint replaces the get-ready line).
- **Calibrating screen (centred card).** The card becomes a row: the text column (headline, line, buttons, unchanged and centred) then the figure on the right, `CALIBRATION_FIGURE_VH` = 24 vh high, `FIGURE_GAP_VH` = 2 vh from the text. The card still hugs its content and is capped at 80 vw, so the figure takes width from the card's spare room and never overlaps text.
- **Get-ready and recalibrating steps (Compact_Step).** The Right_Panel holds nothing at these steps (no count), so the figure sits alone in it, at the bottom right of the Compact_Band, the region already kept clear of the sun path and the ghosts. The Left_Panel text is untouched.
- **Layout rule: hide the least, never shrink text.** Text sizes and positions never change for the figure. The only thing hidden is the figure, and only below a square viewport (`max-aspect-ratio: 1/1`), where the card has no spare width; the figure-only Right_Panel is hidden with it so no empty panel shows. 24 vh is below the height of the shortest calibrating card (about 37 vh at 1366×650) and below the band's inner height (34 vh), so the figure never makes either taller. The figure is `aria-hidden`, since the line says the same in words.
- Task 3.8 adds the 24 vh block and its width (about 0.3 of its height) to the overflow estimate; this task only fixes the constants.

### Player shadow

The player's joints never enter `src/session`. The `SessionController` already holds the latest `PoseFrame` (it owns the `MoveDetector`/`PoseSource` per game-session's design); this spec has it build a small `ShadowJoints` (≤13 normalised points, mirrored, no pixel data) from that same frame and pass it to the scene **alongside**, not inside, the `RenderState` it gets from `toRenderState`:

```pascal
// src/game/sessionController.ts (extension, no src/session change)
INTERFACE SceneTarget
  applyRenderState(state: RenderState, shadow: ShadowJoints | undefined): void   // widened signature

shadow = session.mode == 'camera' ? shadowFromPoseFrame(latestPoseFrame, trackingLostMs) : undefined
scene.applyRenderState(render, shadow)
```

This keeps `RenderState` itself (and `toRenderState`) untouched — `src/session` still produces exactly the object game-session's tests check — while giving the scene what it needs. `shadowFromPoseFrame` is a small pure function in `src/game/shadowLayout.ts` reading 13 of the 33 `PoseFrame.image` landmarks (same ones `measure.ts` already names: shoulders, elbows, wrists, hips, knees, ankles, plus a synthesised head point above the shoulder midpoint) and mirroring x, with `tracking: 'ok' | 'lost'` set from "no frame in 600ms" or "mean visibility of those 13 < 0.5" (Requirement 12.1, 12.6).

`shadowGapRect(vm, viewportW, viewportH)` (pure, Requirement 12.4) computes the Shadow_Gap from the same view-model + `hudLayout.ts` numbers the overflow estimate uses: the gap is `rightPanelRect.x0 - leftPanelRect.x1` of the actual (text-fitted) panels, not the maximum 64%/34% allowance, so the shadow genuinely never overlaps either panel even when a panel is narrower than its cap. If that gap width is <15% of the viewport width, `shadowFits` returns false and the scene draws nothing (Requirement 12.2, 12.3). The box the shadow occupies is additionally checked against the Sun_Path, Ghost_Boxes, Mute_Button rect and the three Caption_Plaque boxes (Requirement 12.5) — all pure rectangle-intersection checks reusing `storyMath.ts`'s `Box` type.

### Title, overlay style and Dock_Panel

Title (Requirement 13): night scene, ghosts drifting (their normal motion, undocked from the "no ghost covers the Sun_Path" rule since there is no Sun_Path progress to protect pre-session — Requirement 13.6 explicitly exempts the title Dock_Panel from Requirement 5.3's box-intersection rule), `TITLE_HEADLINE` ("Pulari"), a new constant `TITLE_MALAYALAM = '\u0D2A\u0D41\u0D32\u0D30\u0D3F'` (പുലരി), a new `TITLE_HOOK = 'Move with the morning. Send the ghosts home.'` (the user's text, verbatim), and `BEGIN_LABEL`, all inside a Dock_Panel.

Overlay style (Requirement 14.1, 14.2): `src/ui/theme.ts` gains carved-wood gradient tokens (dark brown base, a 1–2px lamp-gold border, a subtle inset shadow for "carved" relief) layered via CSS (`background: linear-gradient(...)`, `border`, `box-shadow`) on the existing opaque `panelBg`-class rectangles — no image is used, and because the panel stays opaque (not semi-transparent), the existing contrast-ratio test keeps working against the *panel's own* lightest gradient stop rather than needing to sample the canvas behind it, which keeps Requirement 14.2 a pure, DOM-free unit test exactly like today's `theme.test.ts`.

Dock_Panel (Requirement 14.4–14.6): a new `OverlayLayout` value `'dock'` alongside the existing `'card' | 'compact' | 'intro'`; `hudLayout.ts` gains:

```pascal
CONSTANT DOCK_PANEL_TITLE  = { maxWidthVw: 60, maxHeightVh: 62 }
CONSTANT DOCK_PANEL_BREATH_DAWN = { maxWidthVw: 50, maxHeightVh: 53 }
CONSTANT DOCK_INSET_BOTTOM_VH = 2
```
positioned bottom-centred (`left: 50%; transform: translateX(-50%); bottom: 2vh`), sized by content exactly like the existing centred card (`width: fit-content`, capped by the max). `planRegions`/`regionsOf`/`partsOf` in `hudLayout.ts` get a `'dock'` region that reuses the `'card'` region's part list (headline, lines, hud, countdown, hint, buttons) — the screens themselves (title/breath/dawn) don't change what they show, only where. The overflow estimate (`tests/layout/overflow.test.ts`) adds the three Dock_Panel cases at the eight Fit_Sizes using the existing `estimateBlockHeight` function unchanged (Requirement 14.5). The Dock_Panel stands on the user's decision that the title, breath and dawn screens are all docked.

Dock_Panel vs. the sun (Requirement 14.6): the breath and dawn Dock_Panels are checked against the sun disc at sun height 0.84, the lowest sun height at which Breath can start, since Breath is reached only after crediting ≥22 of 26 Weight (every routine item except Breath's own 4), so `sunProgress ≥ 22/26 ≈ 0.846`. At that height `sunY(0.846) ≈ 299`, so the disc spans y 189 to 409. The breath and dawn panels are at most 53vh tall and 2vh above the bottom, so their top edge is at or below 45% of the viewport height: logical y 486 at 16:9 and `120 + 0.45 × 853.3 = 504` at aspect 2.25. The disc's lowest point (409) is above both, and the layout test checks it at every size.

*Wiring (task 4.5).* The session state machine and `RenderState` are not changed (Requirement 19.3), so the choice of `'dock'` lives in `src/ui/overlayLogic.ts`: `dockKindOf(screen)` returns `'title' | 'breath' | 'dawn'` for those three screens, and `displayViewModel(vm)` returns the view model with `layout: 'dock'`; on the title it also puts `TITLE_MALAYALAM` and `TITLE_HOOK` before the session's own lines (so `REST_WELL` follows them). `planRegions` and `structureKey` take this display view model. The Malayalam word is a body-size line tagged `lang="ml"` in the countdown gold; it is not larger than the body size, so the overflow estimate stays valid. `FONT_STACK` gains `"Nirmala UI"`, `"Kartika"`, `"Noto Sans Malayalam"` and `"Malayalam Sangam MN"` before `sans-serif`; no web font.

*Mute_Button box.* `muteRect(viewportW, viewportH)` in `hudLayout.ts` is the button's box in viewport px: a square of `1.9 * typePx('button', H)`, `MUTE_INSET_VH` (2) from the top and right edges. The stylesheet uses the same inset. `tests/layout/mute-bounds.test.ts` checks it is clear of the Sun_Path, the Ghost_Boxes, the Caption_Plaque boxes (by the `captionBox` rule above), the Compact_Band, the Intro_Card_Region, the centred card and the three Dock_Panels at the eight Fit_Sizes and at aspects 1.53 and 2.25.

Other screens (notice, mode choice, camera setup, framing, calibrating) keep layout `'card'` and the existing centred-card geometry (Requirement 14.8), just repainted with the carved-wood tokens.

### Dawn screen

Full sunrise layers, the swollen sun glow (already specified under "The sun"), birds (a small particle-style sprite set capped per `Effects_Level`, Requirement 15.3), and the dawn Dock_Panel with the unchanged game-session streak/continue texts (Requirement 15.2). Ghost Captions for any ghost that hadn't fled play 700ms apart (Requirement 15.4), reusing the same queue the scene already built for mid-session flees (Requirement 6.6).

### Motion safety and the effects governor

**Built first.** This module (the Effects_Level type, the particle caps table, the governor, the flash table and the reduced-motion read) is built in slice 1 (tasks 1.9 to 1.11), before any effect that uses it. Stars, ghost motion, the lamp flicker, fireflies, mist, flinches, captions and birds each take their level and their cap from it as they are built, so none has to be reworked later.

```pascal
// src/game/effectsGovernor.ts (pure)
TYPE EffectsLevel = 'full' | 'reduced' | 'minimal' | 'still'

FUNCTION nextEffectsLevel(
  belowThresholdMsRun: number,   // consecutive ms the fps has stayed < 30
  current: EffectsLevel,
  reducedMotionPref: boolean,
) -> EffectsLevel
  IF reducedMotionPref: RETURN 'still'          // overrides fps-driven level entirely (R16.2)
  IF belowThresholdMsRun >= 3000 AND current != 'minimal': RETURN stepDown(current)
  RETURN current   // never steps up automatically; a full reload is the only way back up (R17.3)
```
`stepDown`: `full → reduced → minimal`; `minimal` is the floor for fps-driven degrading (`still` is reachable only via `prefers-reduced-motion`, never via fps, since a slow machine isn't necessarily a motion-sensitive player). The scene feeds this a rolling fps sample each `update()`, resetting `belowThresholdMsRun` to 0 whenever the instantaneous fps is ≥30, and skips accumulating time across a hidden-tab gap (Requirement 17.4) by having the same `VisibilityHost` the controller already uses also reset the governor's run-timer on `onVisible`.

Particle caps table (Requirement 17.1): `{full: 120, reduced: 50, minimal: 0, still: 0}`, strictly decreasing, read by the firefly/mist/bird emitters to cap their `maxParticles` config.

Flash-rate rule (Requirement 16.3, 16.4): every effect whose brightness/alpha change exceeds 10% within one update (flinches, the lamp flicker, star twinkle, caption appearance) is enumerated in one small table (`src/game/flashBudget.ts`, pure) with its own natural rate; a unit test asserts each rate is ≤3/s, and a combined test feeds the full Cue vocabulary through `cues()` at the fastest rate the session machine can actually produce (bounded by `rep.minDurationMs`=400ms and `hold` progress ticks) and asserts no 1-second sliding window ever contains more than 3 qualifying flashes system-wide — this is the test that gives Requirement 16.4 its teeth beyond the per-effect table.

**System-wide flash limiter (task 2.1; reason: the combined check found the per-effect rates add up).** The per-effect rates sum to about 6.3 per second if every effect peaks together, and the scene can start a flinch for each of three ghosts. Measured by the combined test in `src/game/flashLimit.test.ts`: at the fastest cadence (a rep every 400 ms, one hold tick per second, three ghosts present) a `rep` flinch, a `heldSecond` flinch for each ghost, and the dissolve and Caption of a ghost that leaves can all start inside one second, more than 3. So a small pure limiter is added, `src/game/flashLimiter.ts`:

- `cueFlashes(cue, ghostsPresent)` (in `src/game/cueFlashes.ts`, pure) maps each Cue to the `flashBudget.ts` effects it asks for: `rep` asks `ghostFlinch` (one ghost); `heldSecond` asks `ghostFlinch` once for each ghost present; `ghostFlee` asks `ghostDissolve` and `captionAppear`; `dawn` asks `dawnGlowSwell`; the other Cues ask for none.
- `createFlashLimiter()` holds a shared budget for all effects: `request(nowMs)` grants a flash start only when fewer than 3 starts were granted in the rolling second before `nowMs` (a start at time `t` counts until `t + 1000` ms, exclusive). It reads no clock; the caller passes the time.
- When a request is refused, the scene still shows the change, as a non-flash gentle one: the same movement or fade with its brightness change kept at 10% or less (a flinch becomes a small scale bump with no brightness change; a Caption plaque or dissolve fades in over a longer time). The limiter only governs brightness changes of effects. It never delays, hides or replaces a hint, a Caption's text, a count or any panel, so a safety hint is never hidden (the layout and visual-only safety rule: never exceed 3 flashes per second, never hide a safety hint).
- The scene (task 4.10 and 4.7) asks the limiter before it starts each of these four effects, and the per-ghost 350 ms flinch gap stays as well. The always-on ambient effects (`lampFlicker`, `starTwinkle`, `fireflyGlow`) are not Cue-driven, are small-area and are not routed through the limiter; they stay under the per-effect table. `fireflyGlow` is no longer a flash at all (A19): it is a slow fade of at most 3% per 100 ms.

**Calm phases in the cue function (Requirement 9.7).** `cues.ts` exports `isCalmPhase(phase)` (true for `yoga`, `breath`, `dawn`). The `ghostFlee` Cue shape is unchanged; the audio engine and the scene call `isCalmPhase(story.phase)` with the phase they already receive, so a flee in a calm phase gets the soft whoosh without the wobble and without the panic shake.

**Cue details fixed in task 2.1.** `moveComplete` compares `move.position.index`; `sideChange` needs a side on both states (a side appearing for the first time is not a change); the breath edge key is `2 * floor(t / 10000) + (t mod 10000 >= 4000 ? 1 : 0)` where `t = progressFraction * BREATH_MS`, a Cue is returned only when the key rises (entering the breath screen counts as rising from nothing, so `breathIn` fires at the start), and a fraction of 1 gives none.

### Hook and README

`.kiro/hooks/review-texts.json` follows the shape of the existing `.kiro/hooks/log-spec-task.json`: `{ "version": "v1", "hooks": [ { "name", "trigger", "matcher", "action": { "type": "agent", "prompt" } } ] }`. The existing file proves the shape and the trigger `PostTaskExec`; it does not prove `PostFileSave`. The hook tooling of this Kiro version lists `PostFileSave` among its triggers, and its `matcher` is a regular expression tested against the file path. The matcher is `(^|[\\/])src[\\/]session[\\/]texts\.ts$`, which matches `src/session/texts.ts` with either slash style and no other file (for example not `texts.test.ts`). The hook task adds the file, saves `texts.ts` once, and confirms that the hook fires (Requirement 18.4). If `PostFileSave` is not accepted, the task uses the trigger name that the hook tooling and the existing hook files accept (for example `fileEdited`), records the name that worked in the task's notes, and updates Requirement 18.2's trigger in the spec before the hook is committed. The file is written with the file tools (UTF-8, no byte order mark). The README section "Art and sound sources" carries the wording of Requirement 18.1.

### Readability pass and screenshots

Three viewport sizes are checked: 1366 by 768, 1366 by 650 (a 1366 by 768 screen with Chrome's bars) and 1920 by 1080. Six states each: the title, an Intro_Card, a playing step, a hinted step, the breath screen and the dawn screen, so 18 images. The states need a dev-only page, `src/dev/shots.html` and its script, behind `import.meta.env.DEV`; `tests/build/no-dev-code.test.ts` proves it is absent from `dist` (Requirement 20.4). The screenshots are taken with the installed headless Chrome or Edge from the command line (`--headless --screenshot=<file> --window-size=<w>,<h>` against the dev server URL), with no new dependency and no script package (Requirement 20.5). If neither browser is found, the task reports that and lists the 18 states for the author to capture by hand (Requirement 20.3).

**Where the screenshots go (decision A16): `.vitest/shots/`, which is git-ignored, so they are never committed.** Reasons: 18 full-size images of an art-heavy scene run to tens of megabytes, the repository is public and cloned by judges, `.vitest/` is already ignored (rule 9 of the workflow), and the README does not need them. If the user designates a docs folder later, a handful of small, compressed images can go to `docs/screenshots/`; the task does not create it. `.playwright-mcp/` and the images are never staged.

**Intro_Card exception (Requirement 20.1, user decision A, A23).** While an Intro_Card is shown, it may cover the lower part of the ghosts and of the house. Reason: the card lasts only 8 seconds, and the readable figure and instruction need the room. The exception does not cover the sun, the Sun_Path or the card's own text, which stay unclipped. The reading is: no layout test may fail because the Intro_Card_Region overlaps a Ghost_Box or the house; the Compact_Band and Sun_Path tests are unchanged.

**Polish-pass screenshots (Requirement 20.6, 20.7).** After the polish pass, six more images are taken: the Intro_Card, a playing step and the breath screen at 1366 by 650 and 1920 by 1080, with the same dev page `src/dev/shots.html` and headless Chrome, into `.vitest/shots/`. They are never committed. They are checked by eye for the five points of Requirement 20.7.

The same pass is the named final check for four criteria without a test task: 1.7 (the night colour while loading, seen with the network throttled), 2.7 (the bottom of the house at the bottom edge of the window, no bar, at 1366 by 650 and 1920 by 1080), 16.5 (no red, no shake and no negative text on a missed rep, a hint and the skip offer) and 20.1.

### Polish pass

Added after the spec was accepted, from user decisions (A22 to A26). It changes drawing only. `sunY`, `SUN_Y_HIDDEN` 675, the Sun_Path, the targets, the timers and every detector threshold stay as they are (Requirement 3.12, 19.3). The values below are starting values chosen from the design's own numbers; none of them is a detector threshold, and a change to one after a look at the screenshots is a drawing change recorded here.

**1. Sun dawn look (Requirement 3.8 to 3.12, 16.6).**
- *Why.* The sun was a flat pale disc. Low behind the roof at night it read as the moon.
- *Sun_Halo.* A radial-gradient texture generated once at boot, drawn behind the disc. Its radius is `SUN_HALO_FACTOR` 2.5 times `SUN_RADIUS` (110), so 275 logical pixels. The gradient is white, tinted at draw time with `sunColour`. Alpha is `HALO_PEAK` (0.6) from the centre to the disc edge (normalised radius 0.4), then falls as `HALO_PEAK × (1 − s)²` with `s = (r − 0.4) / 0.6`, which reaches 0 at the halo radius with a zero slope, so there is no visible edge.
- *Sun_Colour.* Pure function `sunColour(sunHeight): { r, g, b }` in `src/game/assets/storyMath.ts` (or a new pure file `sunLook.ts` beside it, imports nothing from Phaser or the DOM). It clamps the height to 0 to 1 and interpolates linearly in sRGB from `SUN_COLOUR_LOW` (deep orange, `#D9480F`) to `SUN_COLOUR_HIGH` (warm yellow, `#FFD65C`). Each channel is monotone in the height and an integer from 0 to 255. The same tint goes to the disc and the halo.
- *Swell.* The existing 1.6 times, 3 s tween (Requirement 3.7) now scales the disc and the halo together about the sun's centre, where before only the glow texture scaled and the change was hard to see. Pure helper `sunExtent(swell)` gives the disc radius (110 × swell) and the halo radius (275 × swell); `haloAlphaAt(distance, swell)` gives the alpha above. Visible check (Requirement 3.10): at 350 px from the centre the alpha is 0 at swell 1 (350 is beyond 275) and `0.6 × (1 − 0.659)² ≈ 0.07` at swell 1.6 (the halo radius is then 440, `s = (350/440 − 0.4) / 0.6 ≈ 0.659`), which is at least 0.05. The test asserts both values and the screenshot at dawn is the visual check.
- *Why this complies with the flash rule (Requirement 16, 3.11).* The flash definition of this design is a brightness change of more than 10% of full brightness within one update. The sun height shown on screen moves less than 0.02 per frame (Requirement 2.3). The relative luminance of `sunColour` spans about 0.19 (orange) to about 0.70 (yellow), so the largest change per update is about 0.51 × 0.02 ≈ 1%. The halo's peak alpha is constant, so it adds none. The swell is a 3 s tween, so the halo's alpha at any pixel changes by well under 1% per frame (the gradient's steepest slope is about 0.0036 per pixel and the radius grows by about 0.9 px per frame at 60 fps). `flashBudget.ts` gets three rows (`sunColour`, `sunHalo`, `sunSwell`), each with a recorded change of at most 3% per update, so `isFlash` is false for all three and none goes through the flash limiter.
- *Known effect, accepted.* At dawn the disc radius is 176 and its centre is at y 230, so its top is at y 54. At the widest windows the top crop takes up to 120 logical pixels, so the top of the swollen disc and halo is cut there. Requirement 2.6 still holds for the sun at rest (its top is at y 120). The 1.6 times swell was already in the accepted spec for the glow texture, so this only makes it visible. If the screenshot at 1366 by 650 shows the cut disc looking wrong, the options are a smaller swell for the disc than for the halo or a lower dawn centre; either changes the sun maths and needs a user decision, so neither is done here.

**2. Intro figure readability (Requirement 10.13 to 10.16).**
- *Check against A20.* A20 already settles the views: Gaja vadivu and the standing forward bend `side`, Ashva vadivu and the leg swing `threeQuarter`, and Pranamasana, Hasta Uttanasana, the side dodge, Virabhadrasana II and Vrikshasana `front`. That is what the user asked for, so no view changes. This section only restates it (Requirement 10.15).
- *Size.* The full-size figure is drawn at `INTRO_FIGURE_FILL` = 0.80 of the Figure_Reserve's height, centred in it. Today it is about a tenth of the card. The Figure_Reserve is the 26% slot beside the instruction (`FIGURE_RESERVE`); the slot stretches to the card's inner height and the figure takes its size from the slot, so the figure never makes the card taller and the overflow estimate is unchanged (Requirement 10.13). Pure function `introFigureBox(slotW, slotH, frameAspect)` returns the drawn box: height `0.80 × slotH`, width `height × frameAspect`; if that width is more than `slotW`, it uses `slotW / frameAspect` as the height instead. The layout test requires a height from 75% to 85% of `slotH` and the box inside the slot, for all nine moves and both sides at the eight Fit_Sizes. **Width-bound figures (A27).** When 80% of `slotH` would need more than `slotW`, the figure is width-bound: it takes the full `slotW` and may be below 75% of `slotH`. This happens only for Virabhadrasana II at 1280x800 with a hint (slot 311 px wide, 528 to 576 px tall, ratio 0.59 to 0.65). The layout test requires 75% to 85% of `slotH` for every height-bound case (the floor is not lowered), requires the box width to equal the slot width for a width-bound case, and lists the width-bound cases by name so a new one fails the test.
- *Style.* Limbs are `INTRO_LIMB_VH` = 1.2 vh thick as a non-scaling stroke (`vector-effect: non-scaling-stroke`), so the thickness does not follow the frame. The head is a filled circle in the same lamp-gold. The glow is the existing static `drop-shadow` of the calibration figure, a little wider; it does not pulse. Reduced motion is unchanged (target pose, still).
- *No data change.* The joints and the animation frame stay. `tests/unit/figureThresholds.test.ts` and `calibrationFigureAngles.test.ts` pass unchanged (Requirement 10.16, 10.4, 10.5); no detector threshold changes.

**3. The compact figure is cut (Requirement 10.3, A8, A25).** The small figure above the count in a Compact_Step is removed. Reason: it cannot be read from 2 m. `compactFigureHeightPx`, the `compact` size of `moveFigure` and the draw path that uses them are deleted. `moveFigure` stays for the Intro_Card (`full`). The calibration figure, including the one in the Right_Panel at the get-ready and recalibrating steps, stays. Tests that expected a compact figure are updated, not skipped.

**4. Mist (Requirement 4.8 to 4.10, A26).**
- *Why.* The mist showed as a grey oval with hard edges across the roof.
- *Profile.* Pure function `mistAlpha(u)` in the same pure module as the mist (`src/game/fireflies.ts`), for the normalised distance `u = sqrt((dx / halfW)² + (dy / halfH)²)`: `MIST_PEAK × (1 − u²)²` for `u` below 1 and 0 for `u` of 1 or more. It is 0 at the boundary with a zero slope, continuous, and non-increasing in `u`. `MIST_PEAK` is at most 0.18 (lower than before). The mist texture is generated once from this function, not drawn as a filled shape.
- *Width.* The half-width is at least twice the old half-width, and the half-height is kept low, so the mist reads as a haze across the house and not as an oval. The mist stays between the Front_Layer and the ghosts, fades out between sun height 0.3 and 0.8, drifts at `full` and is still at `reduced` and `still`, and is absent at `minimal` (Requirement 4.3, unchanged).
- *Test.* `mistAlpha(1) === 0`, `mistAlpha(u) === 0` for `u` above 1, values between 0 and `MIST_PEAK`, non-increasing, and the jump between two values 0.001 apart under 0.01 everywhere (Requirement 4.9). This is a table test over a fine grid of `u`.
- *Fallback.* If the new screenshot at either reference size still shows a visible edge, the mist is removed: the mist layer, its texture and its test are deleted, the fireflies stay, and the commit message says so (Requirement 4.10). The mist is on the cut list, so this is allowed.

**5. Screenshots.** See "Readability pass and screenshots" (Requirement 20.6, 20.7).

### Changes to game-session

This spec owns these changes. The game-session files already name it as the owner for the first three rows and for the sun and ghost note (edited with this revision); the Requirement 24.6 text changes when task 4.3 builds the Dock_Panel:

| Item | Old | New |
|---|---|---|
| Requirement 24.11 and the Compact_Band | top edge 0.61, band 0.37 of the height | top edge 0.60, band 0.38 (the user's overflow run: the offer with a hint was 243 of 241 at 1366 by 650 and failed at 1280 by 670 by about 2 px; at 0.60 the available height is 247 and 255 px) |
| Requirement 24.15, 24.13, 24.22 and the Overflow check | four fit sizes | eight Fit_Sizes (the four added: 1366 by 650, 1536 by 730, 1920 by 945, 1280 by 670) |
| Requirement 24.8, 24.14 and D68 | ENVELOP, centred, 4:3 to 2:1 | bottom-anchored `coverTransform`, top crop at most 120, range 1.53 to 2.25, house-fit below 1.53 |
| The sun and the ghosts | lowest sun centre 525, Sun_Path to y 635, ghost centres (420, 960, 1500) | lowest centre 675, Sun_Path to y 562, scaled ghosts with the boxes of the Ghosts section |
| Requirement 24.6 | centred card for title, breath, dawn | Dock_Panel |

The type sizes, the 64% and 34% limits, the Intro_Card_Region, the glyph widths and the contrast limit do not change (Requirement 19.2), and the changed tests are `hud-region.test.ts`, `overflow.test.ts`, `hudLayout.test.ts` and `storyMath.test.ts` (Requirement 19.1).

### Performance

Covered above under "Motion safety"; Requirement 17.5 (the scene never draws more particles than the cap) is enforced structurally by passing the cap straight into each Phaser particle emitter's own `maxParticles`/quantity config, so there's no separate runtime check needed beyond trusting Phaser's own emitter limit, which the unit test confirms by reading the emitter config object (not by counting live particles, which would need a running game).

## Data Models

```pascal
// src/game/cues.ts
TYPE GhostId = 'yakshi' | 'odiyan' | 'chathan'   // re-exported from src/session/renderState.ts
TYPE Phase = 'kalari' | 'yoga' | 'breath' | 'dawn'

TYPE Cue =
  | { kind: 'sessionReset' }
  | { kind: 'rep'; ghost: GhostId | undefined }
  | { kind: 'heldSecond' }
  | { kind: 'sideChange' }
  | { kind: 'moveComplete' }
  | { kind: 'ghostFlee'; ghost: GhostId }
  | { kind: 'phaseChange'; phase: Phase }
  | { kind: 'breathIn' }
  | { kind: 'breathOut' }
  | { kind: 'dawn' }

// src/game/shadowLayout.ts
TYPE TrackingState = 'ok' | 'lost'
INTERFACE ShadowJoints
  readonly tracking: TrackingState
  readonly joints: Readonly<Record<ShadowJointName, { x: number; y: number } | undefined>>  // mirrored, normalised 0..1

// src/game/figures.ts
INTERFACE FigureJoints { readonly [joint: string]: { x: number; y: number } }
INTERFACE Figure {
  readonly moveId: MoveId
  readonly start: FigureJoints
  readonly target: FigureJoints
  readonly sided: boolean
}

// src/game/effectsGovernor.ts
TYPE EffectsLevel = 'full' | 'reduced' | 'minimal' | 'still'

// src/game/audio/voices.ts
INTERFACE VoiceSpec {
  readonly kind: Cue['kind'] | 'ambienceNight' | 'ambienceDawn'
  readonly peakGain: number
  readonly durationMs: number
  // plus oscillator type / frequency curve / filter data, consumed by audioEngine.ts
}
```

No new field is added to `src/session/renderState.ts`'s `RenderState`. `shadow` is attached by `SessionController` to the *scene's* input, not to the `RenderState` object itself, and `toRenderState` (the only producer game-session's tests check) is unmodified — this directly satisfies the kickoff's "don't change `toRenderState`" instruction and Requirement 12.1.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: No cue from an unchanged state

*For any* `RenderState` `s`, `cues(s, s)` returns an empty array.

**Validates: Requirements 7.2**

### Property 2: At most one flee per ghost, exactly one dawn per session

*For any* sequence of `SessionInput`s the `SessionMachine` accepts (generated the same way game-session's Property 1 generator does, restricted to inputs that reach `dawn`), applying `cues()` to every pair of consecutive published `RenderState`s returns at most one `ghostFlee` Cue per ghost across the whole sequence, and exactly one `dawn` Cue across the whole sequence.

**Validates: Requirements 6.8**

### Property 3: The Voice_Budget is never exceeded

*For any* sequence of Cues delivered to the `AudioEngine` at any sequence of times (within a bounded test window), the sum of the peak gains of all voices the engine's internal ledger reports as currently sounding never exceeds `VOICE_BUDGET`.

**Validates: Requirements 8.9**

These three are the only property tests this spec adds (Property 1 and 2 required, Property 3 optional per the lean-scope rule, since it exercises a cheap, pure, in-memory ledger where 100+ generated Cue sequences are far more likely to find a stacking bug than two or three hand-picked ones — this is squarely the "your code's logic, varies meaningfully with input, cheap to run" case the PBT decision guide calls for). Every other acceptance criterion in this spec is a UI-rendering, drawing-math, audio-shape, or table/example fact best proven with a handful of concrete cases (positions, sizes, named sounds) rather than a universal quantifier, which is why the design does not propose further properties for, e.g., ghost placement constants, Dock_Panel sizes, or the specific Figure joint angles — those are exact numbers from the spec text, checked by example tests against the same numbers.

## Error Handling

| Condition | Behaviour |
|---|---|
| An Art_Set image fails to load | `pickRenderer` falls back to the existing placeholder drawer for that id; game stays playable (R1.6). |
| Web Audio missing, or context creation/resume throws | `AudioEngine` enters a silent no-op mode; no error surfaces to the game; Mute button still toggles (R8.6). |
| No pose frame for 600ms, or mean shadow-joint visibility <0.5 | `shadow.tracking = 'lost'`; scene dims the shadow to 30% instead of hiding it (R12.6). |
| Shadow_Gap <15% of viewport width | Scene draws no shadow at all (R12.3). |
| `prefers-reduced-motion` on, at any time | Effects_Level forced to `still`; governor's fps-driven logic is bypassed (R16.2). |
| Sustained <30fps for 3s | Effects_Level steps down one level; never steps back up automatically (R17.2, R17.3). |
| Headless browser unavailable for the screenshot task | Task reports this and lists the screens for the author to capture by hand (R20.3). |

## Testing Strategy

**Unit tests** cover: `artUrl`, `pickRenderer` fallback, `coverTransform`/`canvasCss`/`sunY`/`SUN_PATH_BOX`/`GHOST_BOXES`/`captionBox`/the lamp box geometry at the eight Fit_Sizes and at aspects 1.53 and 2.25 (table test extending game-session's `hud-region.test.ts` pattern), the exact crop values at 1.53, 2.25 and one value outside each end (1.40 and 2.40), `voiceFor(cue, phase)` for the calm phases, the crossfade/smoothing functions, `cues()` for every Cue kind (example per transition, Requirements 7.3–7.9), `ghostOffset` clamping, `effectsGovernor` state transitions, `shadowLayout` fit/overlap checks, the Figure test described above (table over all nine moves and both sides), the calibration figure's angle checks, the overflow-estimate additions for the Dock_Panels and the Figure_Reserve/calibration-figure blocks, the carved-wood contrast check (extends `theme.test.ts`), the Caption text rules (extends game-session's text-rule test), the `AudioEngine`/`voices.ts`/`mix.ts` behaviour with an injected fake `AudioContextLike` (mirroring `dev/recorder/cues.ts`'s existing pattern), the Mute button/`M` key wiring, the hook file's JSON/BOM validity, and the hygiene/boundary/CSP/build tests extended to the new files and `public/art/`.

**Property tests**: the three listed above, each with ≥100 iterations (fast-check, already a pinned dependency), tagged `Feature: haunted-ui-and-audio, Property N: <text>`.

**Build test**: extends `tests/build/no-dev-code.test.ts`, reusing its two builds. Those builds use `copyPublicDir: false` (to keep the large MediaPipe files out of the test), so the test cannot see the art files in the temporary output. It asserts instead, honestly, that (a) the resolved Vite `publicDir` is `public/` and `public/art/` holds the ten files, so Vite's own public copy puts them at `art/<name>` in `dist/`; (b) the built JavaScript builds every art URL as the base-relative `./art/` plus the file name, names all ten files, and contains no absolute-path or host form; (c) no built file has a host in an art reference. The byte-for-byte copy itself is Vite's behaviour and is checked by `npm run build` plus the Pages deploy, not by this test (Requirement 1.3); extends the CSP test to assert the policy string is unchanged (Requirement 1.4).

**Manual checks**: the title/breath/dawn scene look, the Figure's slow animation and mirroring, the calibration figure placement, the Shadow in a live camera session, Requirement 16.5 (no attack/blame visuals), and the readability pass with screenshots at 1366×768, 1366×650 and 1920×1080 (Requirement 20). The requirements document's "Coverage of criteria that have no test task of their own" table names the test or final check for 1.7, 2.7, 16.5, 19.2, 19.3, 20.4, 21.1, 21.2 and 21.6.

**Required and optional tests.** These tests are not optional: Requirement 1.3 and 1.4 (build, CSP), 2.6, 3.3 and 5.3 (geometry), 10.4, 10.5 and 11.2 (figures against the detector's thresholds), 14.2 (contrast), 14.5 (panel fit), 16.3 and 16.4 (flash limit), and the two properties 6.8 and 7.2. If one figure cannot meet the thresholds after a fair try, that move is drawn without a figure, named in the test's explicit "no figure" list, and no threshold changes (Requirement 10.12).

## Dependency and Package Changes

None. No dependency is added, removed or re-pinned; `package.json` is unchanged (Requirement 21.1).

## Analysis decisions

Analyze Requirements was done by hand against this design and the steering files, following the rules the workflow specifies: R1 strict reading of every SHALL; R2 never take progress away or shame; R3 camera mode hands-free from 2 m; R4 dev tools degrade gracefully; R5 controls behave as expected; R6 choose the simpler of two compliant answers; R7 already-decided items stand; R8 layout-only conflicts choose the option that hides the least, never hides a safety hint, never shrinks text, with the choice written down.

| # | Req | Finding | Decision | Rule |
|---|---|---|---|---|
| A1 | 2.5, 19.1 | Phaser 3.90 has no built-in bottom-anchored ENVELOP-equivalent scale mode. | **Reworked after the user's window measurements.** The first answer (keep `Scale.ENVELOP` and shift a camera) cannot cap the top crop or fill space above the scene. Use `Scale.NONE` with a fixed 1920 by 1080 canvas, and position the canvas element by CSS from the pure `coverTransform` and `canvasCss`: bottom-anchored, top crop at most 120 logical px, the rest from the bottom, and below aspect 1.53 the house-fit scale with a Sky_Fill above. RESIZE stays rejected (same reasoning as game-session's D68). See "Scene layers and the cover transform". | R6 |
| A2 | 1.5 | The kickoff worried the CSP's `connect-src` might need widening for art loads. | Phaser's default image loader uses `Image`/`HTMLImageElement`, governed by `img-src` (unrestricted in this project), not `connect-src`. No CSP change needed; confirmed via Context7 against the pinned Phaser 3.90.0 changelog entries for `loader.imageLoadType`. | R6 |
| A3 | 2.6, 19.1 | Narrowing the supported aspect range from game-session's "4:3 to 2:1" was requested by the kickoff's own "never crop the house" goal, but needed an exact number. | **Reworked.** The user rejected the proposed 1.53 to 2.0 because real windows are wider than 2:1 (1366 by 650 is 2.10, 1920 by 945 is 2.03). House_Safe_Range = **1.53 to 2.25**. The narrow end 1.53 comes from the house's x 0.08 to 0.93 span against a 1920-wide canvas cropped symmetrically (the half-width the house needs is 1785.6 − 960 = 825.6, so the visible width must be at least 1651.2, aspect 1.529). Below 1.53 the house is shown whole at the house-fit scale with a Sky_Fill above, not cropped. The wide end 2.25 keeps the 120 px top crop cap and puts the rest on the bottom (106.7 px at 2.25). Written into Requirement 19.1 as game-session's range change. | R6, R8 |
| A4 | 6.4 | **Corrected.** The first analysis kept a 24-character limit for the Captions, but that limit was not in the user's brief. | The user decided: each ghost speaks about itself, up to **36 characters on at most two lines**, with the three texts verbatim (Requirement 6.4). The Captions are drawn where the ghost was and the top Caption lanes are removed (Requirement 6.5). | R7 (the user's answer stands) |
| A5 | 12.1 | The kickoff flagged that player joints aren't in `RenderState` today and asked for a design decision. | **Settled by the user: a separate argument.** `SessionController` passes `shadow` to the scene as its own argument of `applyRenderState(state, shadow)`; `RenderState` gets no field (the requirements' glossary and 12.1 said "a field", and are fixed to match this). `toRenderState` and `RenderState` (what `src/ui` and game-session's tests use) are untouched, so no change to `src/session` or to any game-session test is needed. | R6, R7 |
| A6 | 14.4 | The kickoff's own prose gives one approximate Dock_Panel size ("at most 50vw wide, at most 53vh tall") but the title screen carries more text (headline + Malayalam word + hook + REST_WELL variant) than breath/dawn. | Give the title Dock_Panel a larger budget (60vw, 62vh) than breath/dawn (50vw, 53vh), proven by the overflow estimate at all eight Fit_Sizes rather than reusing one number for all three screens, which the estimate showed would be tight for the title's `REST_WELL` case. | R8 |
| A7 | 9.2 | "Cues: ... breath in and out" was listed without saying whether they are one cue or two, or how they'd be detected without a new timer. | Two Cues (`breathIn`, `breathOut`), derived purely from `breath.progressFraction` already in `RenderState` against the existing, unchanged `BREATH_IN_MS`/`BREATH_CYCLE_MS` constants — no new timer, satisfying "don't change timers" (Requirement 19.3). | R6, R7 |
| A8 | 10.3 | "small in the compact HUD, if it fits" is explicitly conditional in the kickoff. | **Replaced by the polish pass (A25): the compact figure is cut.** Old decision, kept for history: treated as the first item on the kickoff's own cut list; implemented behind the same fit-check pattern as the Shadow, so it degraded to "not drawn" rather than overflowing. New decision: it is not drawn at all, because it cannot be read from 2 m. The Intro_Card figure and the calibration figure stay. | R7 |
| A9 | 17.2 | "automatically if the frame rate stays under 30 for 3 seconds" doesn't say whether the level can recover. | Never step back up automatically (a `full` reload is the only way back to `full`), matching how most game engines treat degrade-on-load; stated explicitly as Requirement 17.3 rather than left implicit. | R6 |

Further decisions made when the user's answers were applied:

| # | Req | Finding | Decision | Rule |
|---|---|---|---|---|
| A10 | 5.1, 5.6 | The ghost files are up to 971 px high; boxes built from them would not fit the scene. | Scale each ghost to a fixed logical height (Yakshi 440, Odiyan 430, Chathan 370) and anchor at the bottom; the boxes are in "Ghost size and boxes". | R7 |
| A11 | 5.6 | At aspect 2.25 the band's top edge is at logical y 632, not 648. | Every box ends at y 610 or higher, and Chathan's anchor is 570, so its darts (40 px) stay clear. | R8 |
| A12 | 4.6, 4.7 | The lamp's base reaches y 1020, which is below the last visible row (973.3) at aspect 2.25. | Accept a crop of the lowest 47 px of the base at the widest windows; the test requires y 460 to 960 visible. | R8 |
| A13 | 9.7 | The calm phases were not covered by the sound content. | `voiceFor(cue, phase)`: the comic wobble only in the Kalari phase; the soft whoosh elsewhere, including dawn. | R7 |
| A14 | 18.2, 18.4 | `PostFileSave` is listed by the hook tooling but the only existing hook file uses `PostTaskExec`. | The hook task adds the file, saves `texts.ts` once, confirms it fires, and falls back to the trigger the tooling accepts. | R4 |
| A15 | 6.1, 6.2, 6.3, 6.5, 4.4, 4.5, 5.4, 5.5, 6.9, 15.2 | These criteria had no task. | Tasks 1.15, 1.6, 4.10, 4.7 and the tests named in tasks.md. | R1 |
| A16 | 20.2 | Where do 18 screenshots go? | `.vitest/shots/` (git-ignored); see "Readability pass and screenshots". | R7 |
| A17 | 2.9 to 2.11 | A below-range window (aspect under 1.53) needs a defined transform. | House-fit scale, bottom-anchored, Sky_Fill above, no bars; continuous at 1.53. | R8 |
| A18 | 3.2, 3.3 | The brief needs both: the sun starts hidden (height 0) and every bit of progress moves it visibly. At lowest centre 680 the sun shows nothing until height 0.0178 (centre above y 672), so the smallest game credit (0.4/26 = 0.0154) moved the sun with none of it showing. | Window for the lowest centre L at 1080 logical height, roofline 562, radius 110: hidden at 0 needs L ≥ 672; at least 2 px after 0.4/26 needs L − (L − 230) × 0.4/26 ≤ 670, i.e. L ≤ 676.9. Chosen **675**, the round value in the window closest to 680 (3.85 px show after the smallest credit, 3 px of margin when hidden). Both brief statements hold; the brief says about 680. | R1 |
| A19 | 16.3, 16.4, 4.2 | Up to 14 fireflies each pulsed at 0.5 Hz with a 75% change, listed as the flash row `fireflyGlow`. Each was within 3 per second, but counted together they can start about 7 per second, against "nothing flashes more than 3 times a second". | Conservative reading: make the glow a gentle change instead of a flash. The flash definition in this design is a brightness change of more than 10% within one update, so a slow fade qualifies as not a flash. Glow is now 0.05 to 0.15 Hz between 0.4 and 1, desynchronised by seeded frequency and phase; the largest change is 0.283 per second (under 1% per update at 30 fps, under 3% per 100 ms). The row `fireflyGlow` records 3%, so `isFlash` is false and the fireflies add no flash starts. Chosen over routing 14 pulse starts through `flashLimiter.ts`, which would make most fireflies wait or go still, and needs scene state; this is a constants and row change only. | R6 |
| A20 | 10.1, 10.4 | The first figures were all front views, so the leg swing raised the leg to the side (about 36°) and the lunge was a wide stance with one bent knee. That contradicts the instruction lines ("swing it forward", "step forward into a short lunge") and teaches the wrong movement. | The figure must match the instruction text and the detector. Figures are 3D (x, y, z) with a stored `view` (`front`, `side`, `threeQuarter`). Leg swing and Ashva vadivu use `threeQuarter`, Gaja vadivu and the forward bend use `side`, the other five stay `front`; the reason per move is in "Figure view per move". The detector is unchanged and measures the 3D figure the way it measures world landmarks. The leg swing stays at about 42° flexion (Requirement 10.10 ceiling), not the 60° of a literal "knee height". | R1, R7 |
| A21 | 6.1, 6.2 | The brief says each counted rep or held second makes the active ghost flinch. Task 4.10 flinched every ghost with presence above 0 on a held second, so up to three ghosts flinched and each started a flash. | The active ghost is defined the same way for every hold: the ghost with the highest presence that is not fleeing (and has presence above 0), ties broken in the order Yakshi, Odiyan, Chathan. Exactly one ghost flinches per held second, and none if every ghost has fled or is fleeing. A rep keeps its rule: the ghost whose presence dropped. The flash limiter is asked once per flinch start, as before. | R1 |

Polish pass decisions (user decisions A to C and the five polish items, added after acceptance):

| # | Req | Finding | Decision | Rule |
|---|---|---|---|---|
| A22 | 3.4 | At low sun heights the sun's left edge looks ragged where it meets the house. | **Correct, do not fix.** The ragged left edge is the trees in the Front_Layer, which is drawn in front of the sun (Requirement 3.4). It is the art, not a bug in the sun or the mask. Anyone who sees it in a screenshot must not change the sun or the layers for it. | R7 (user decision B) |
| A23 | 20.1 | The Intro_Card covers part of the ghosts and the house, which the strict reading of 20.1 forbids. | While an Intro_Card is shown, it may cover the lower part of the ghosts and the house, because the card lasts only 8 seconds. The sun, the Sun_Path and the card text stay unclipped. Written into Requirement 20.1 and "Readability pass and screenshots". | R7 (user decision A) |
| A24 | 3.8 to 3.12, 16.6 | The sun was a flat pale disc that read as the moon when low. | Add a halo (2.5 times the disc radius, alpha 0 at its edge), a disc colour from deep orange to warm yellow by sun height (pure `sunColour`), and a swell that scales both disc and halo and is checked to be visible. The flash rule holds (see "Polish pass"). No change to sun height maths, targets or timers. | R7 |
| A25 | 10.3, 10.13 to 10.16 | The Intro_Card figure was about a tenth of the card with 2 px lines, and the compact figure cannot be read from 2 m. | The Intro_Card figure fills about 80% of the Figure_Reserve's height, with limbs 1.2 vh thick, a filled head and a glow. The views already match the user's list (A20), so they are restated, not changed. The compact figure is cut (this also replaces A8). The calibration figure stays. | R7 |
| A26 | 4.3, 4.8 to 4.10 | The mist was a grey oval with hard edges. | Feather it fully with `mistAlpha(u) = MIST_PEAK × (1 − u²)²`, lower the opacity and make it at least twice as wide. If the screenshot still shows an edge, the mist is removed (it is on the cut list). | R7 |
| A27 | 10.13 | Virabhadrasana II at 1280x800 with a hint is width-bound: the slot is 311 px wide and 528 to 576 px tall, the frame aspect is 0.913, so the figure reached 0.59 to 0.65 of the slot height, below the 75% floor. All other moves and sizes measure 0.80. | Draw the figure as large as the slot allows: 80% of the slot height, or the full slot width when the frame is too wide for that. A width-bound figure may be below 75% of the height (layout only; the text is not shrunk and nothing is hidden). Rejected: (a) widening the slot, because it narrows the instruction column, which already overflowed by 24 px for Virabhadrasana II with a hint at 1280x800; (b) trimming the frame margin, because the frame is the union of start, target and mirrors and cutting it would clip the moving limbs. | R7 (orchestrator, under the user's rule: hide the least, never shrink text) |
| A28 | 10.13, 20.2 | Task 7.5 screenshots (1366x650 and 1920x1080): the Intro_Card's countdown ("Starting in 8 s") sat at the right end of the full-width target row, on top of the figure's torso and legs. | In the Intro_Card the target row keeps the target line and the countdown together, left-aligned with a 2em gap, and takes the same 74% limit as the instruction (`overlayStyles.ts`). Layout only: no text, timer or target changed, nothing hidden, no text shrunk. A27 rejected reserving the row because it made the Virabhadrasana II card overflow in the estimate; this keeps the row on one line for the 9 moves' short target lines, and the overflow tests pass at the eight Fit_Sizes. | R7 (task 7.5, under the user's rule: hide the least, never shrink text) |

## User decisions

The user answered every open item. Nothing is pending.

1. **Ghost-flee Captions.** Each ghost speaks about itself, up to 36 characters on at most two lines. The 24-character limit was not in the user's brief (decision A4 corrected). Texts verbatim, in `texts.ts`: Yakshi "Sunrise? My hair isn't ready!", Odiyan "Fine! I'll come back as a goat.", Chathan "You win. I hid your slippers." Drawn where the ghost was, as it shrinks away, clamped inside the visible scene and clear of the Sun_Path (left of logical x 840 or right of x 1080). The top Caption lanes are removed.
2. **Title hook.** "Move with the morning. Send the ghosts home."
3. **Mute button.** Icon-only, in the top right corner, accessible names "Mute sound" and "Unmute sound"; clear of the Captions (added to the layout test).
4. **Supported window range.** The 1.53 to 2.0 proposal is not accepted. The range is 1.53 to 2.25 (A3).
5. **Docked title, breath and dawn panels.** Yes (Requirement 14.4).
6. **Polish pass (after acceptance).** (A) The Intro_Card may cover the lower part of the ghosts and the house, because it lasts only 8 seconds (Requirement 20.1, A23). (B) The sun's ragged left edge at low heights is the trees in the front art layer and is correct (A22). (C) `culture.md` names Yakshi, Odiyan and Chathan as figures of Kerala folklore, with the humour and image rules. The polish items (sun look, intro figure, compact figure cut, mist, screenshots) are in "Polish pass" and A24 to A26. Nothing is pending.
