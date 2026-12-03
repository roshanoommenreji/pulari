# Design Document

## Overview

Spec 5 adds three player-facing feedback layers on top of the existing session pipeline, without touching `src/detector/` or any session rule:

1. **Mirror view** (`src/pose` camera feed + a skeleton, drawn by `pulariScene.ts`, `src/ui` toggle)
2. **Spoken guidance** (`src/game/speechFor.ts` pure planner + `src/game/speechEngine.ts` thin `speechSynthesis` wrapper)
3. **Form meter** (`src/game/formMeter.ts` pure function, rendered in the Right_Panel)
4. Deploy and a live check (existing `ci.yml`, no change needed; this slice is verification only)

All three reuse the existing separate-argument pattern already used for the player `ShadowJoints` (`SceneTarget.applyRenderState(state, shadow?)`): the camera's `PoseFrame` and the Mirror_View's video element travel beside the `RenderState`, never inside it, so `src/session` stays untouched apart from `texts.ts` and named presentation fields on `RenderState`/`OverlayViewModel`.

## Architecture

```
main.ts
 ├─ videoPoseSource's sibling: a shared <video> element exposed by poseAdapter (adapter.video)
 ├─ SessionController.buildShadow() -> already exists; mirror reuses the same latestFrame
 ├─ NEW: MirrorController (src/ui/mirrorController.ts)
 │    reads RenderState + PoseFrame (separate arg, like shadow) + toggle state
 │    positions <video> (mirrored) + a skeleton <canvas> over it, using mirrorRect()
 ├─ NEW: SpeechEngine (src/game/speechEngine.ts)
 │    driven by speechFor(prev, next, nowMs, memory) from boot.ts's onRenderStateChanged,
 │    the same hook audio already uses
 └─ NEW: formMeter (src/game/formMeter.ts), pure, called by pulariScene / overlay render
      reads RenderState.move + the separate PoseFrame + thresholds/profile obtained
      the same way shadowFromPoseFrame does: via a value handed down from
      SessionController, not re-derived in src/session.
```

`src/session` gains no new fields except what Requirement 1.5 allows: `texts.ts` strings, and presentation fields already named in the requirements (none needed in `RenderState`; the Mirror_View toggle and the Form_Meter's view are owned by `src/ui`/`src/game`, since they are not session rules).

## Components and Interfaces

### 1. Mirror view

**`mirrorRect(screen: RenderScreen, vm: Pick<OverlayViewModel,'layout'>, W: number, H: number): MirrorPlan`** — pure, in `src/game/mirrorLayout.ts`.

```ts
export type MirrorMode = 'large' | 'step' | 'hidden';
export interface MirrorPlan {
  readonly mode: MirrorMode;
  readonly box: Rect | undefined; // viewport px, undefined when hidden
}
```

- `large`: `screen` is `cameraSetup`, `framing` or `calibrating` (and the `move` screen's `getReady`/`recalibrating` substate, which the design treats as "get-ready" per Glossary). Centred box, height `0.45 * H` ± `0.05 * H`, width `SHADOW_ASPECT⁻¹` of that height is not required (D1: use a 4:3 video aspect, see Decisions), centred at `(W/2, H/2)`.
- `step`: `screen === 'move'` and `vm.layout === 'compact'` (i.e. not `intro`, `getReady`, `recalibrating` — those render as `compact` too per `viewModel.ts`, so Step_Mode in practice covers `playing`/`hinted`/`offer`). Box fitted inside `shadowGapRect(vm, W, H)` (reused unchanged), height `0.30 * H` ± `0.03H`, same horizontal centring as `shadowBox()`.
- `hidden`: `intro` layout, `breath`, `dawn`, title/notice/modeChoice, or Keyboard_Mode (checked by the caller passing `mode !== 'camera'` → forces `hidden`).

Fallback (R2.10, D2): at a Fit_Size where `0.30H` does not fit the Shadow_Gap's height (`gap.y1-gap.y0 < 0.30H*? `) — measured below, this does not happen at any of the eight Fit_Sizes (see Testing), so the fallback only guards extreme custom sizes. The chosen fallback is: shrink the Mirror_View's height to whatever height the gap offers (down to a floor of `0.15H`, matching `SHADOW_MIN_GAP_FRACTION`'s width guard), rather than widening past the gap or shrinking any text. Below the floor, Step_Mode mirrors `shadowFits` and returns `hidden` instead of overlapping a panel.

The player Shadow (joint-only) is retired: `pulariScene.drawShadow()` is deleted once the Mirror_View (which already shows the skeleton over real video) covers every state the Shadow covered. `shadowFromPoseFrame`, `shadowBox`, `planShadow`, `SHADOW_BONES` move to the new `mirrorLayout.ts`/`mirrorDraw.ts` under their existing names where behaviour is unchanged, so `shadowGapRect` and `shadowFits` keep their exported names and tests (only their import site changes, `game/shadowLayout.ts` → re-exported, not duplicated, to avoid an unreviewed rename of a stable API). `sessionController.ts`'s `buildShadow()` keeps producing `ShadowJoints` from the latest frame; the scene now draws bones onto the Mirror_View's skeleton canvas instead of the standalone Shadow.

**Video element.** `poseAdapter.ts` already exposes `adapter.video` (a stable `<video>` for the adapter's lifetime) and guarantees exactly one `getUserMedia` call (R2.3 is already satisfied: `createPoseAdapter().start()` calls `getUserMedia` once; the Mirror_View must not call it again). `MirrorController` is handed that same `HTMLVideoElement` reference by `main.ts` (through a new, optional `mirrorVideo` boot dependency), appends it into a DOM layer positioned by `mirrorRect`, and sets `transform: scaleX(-1)` + `object-fit: cover`. It never clones the stream.

**Skeleton.** A `<canvas>` sibling of the video, sized to the same box, draws `SHADOW_BONES` from the same `ShadowJoints` the old Shadow used (now computed once per publish in `SessionController.buildShadow()`), with the dimmed-joint rule of R2.2 driven by each landmark's own `visibility` (not the mean used for "lost" tracking) — a new `jointAlpha(landmark, config.visibility.min)` pure helper in `mirrorDraw.ts` returns `1` at/above threshold, `0.35` below, reusing `SHADOW_COLOUR`.

**Toggle.** `UiAction` gains `'toggleMirror'` (Requirement 2.7/2.8), handled exactly like `'toggleMute'` in `boot.ts` — presentation-only, in-memory (`let mirrorOn = true`), never dispatched to the session machine, bound to a "Camera view" button (new `Part`/`Region` slot is not needed: the button is rendered by `MirrorController` itself as a small DOM button beside the Mute_Button, not through `overlayController`'s `buttons` row, since it must survive regardless of screen and session phase; see Decisions D3) and to the `V` key, added to `keyboardLogic.ts` next to the existing `M` handling.

**Privacy source scan.** New `tests/hygiene/no-capture.test.ts` greps `src/`, `index.html` for `getImageData`, `toDataURL`, `toBlob`, `captureStream`, `MediaRecorder`, and for `getUserMedia` outside `src/pose/poseAdapter.ts` — the same static-scan style as `tests/build/no-dev-code.test.ts`'s identifier search, but over source rather than built output (R2.11 is about source, not bundles).

### 2. Spoken guidance

**`speechFor(prev: RenderState, next: RenderState, nowMs: number, memory: SpeechMemory): SpeechResult`** — pure, `src/game/speechFor.ts`, same shape as `cues()`.

```ts
export type UtteranceKind = 'instruction' | 'count' | 'hint';
export interface Utterance { readonly kind: UtteranceKind; readonly text: string }
export interface SpeechMemory {
  readonly lastHintAtMs: Readonly<Record<string, number>>; // per hint kind, R3.14/R4.6
  readonly speaking: boolean; // true while an utterance from a previous call is still playing
}
export interface SpeechResult {
  readonly utterances: readonly Utterance[]; // 0 or 1 in this spec (R3.5)
  readonly memory: SpeechMemory;
}
```

`speechFor` never touches `speechSynthesis`; `speechEngine.ts` is the only module that does. The caller (`boot.ts`, beside the existing `cues`/`audio.onCue` hook) keeps one `SpeechMemory`, calls `speechFor(previous, next, clock.nowMs(), memory)` on every `onRenderStateChanged`, updates its stored `memory`, and for each returned utterance calls `engine.say(utterance)`.

Rule mapping (Requirement 3, by sub-case):

| Trigger (comparing `prev`→`next`) | Kind | Text source |
|---|---|---|
| `next.screen==='framing' && prev.screen!=='framing'` | instruction | `FRAMING_LINE` |
| `next.screen==='calibrating' && prev.screen!=='calibrating'` | instruction | `CALIBRATING_LINE` |
| get-ready substate entered | instruction | `GET_READY_LINE` |
| intro card entered | instruction | `SPEECH_NEXT_MOVE(moveName)` + `SPEECH_HOW_TO[moveId]`, joined (R3.10) |
| `next.move.reps.done > prev.move.reps.done` (same shape as `cues()`'s rep check) | count | `SPEECH_COUNT_WORDS[done]` |
| hold started (subState → playing/hinted with `hold.heldMs` reset to ~0 while prev had none active) | instruction | `SPEECH_HOLD_START` ("Hold.") |
| hold ended (`cues()`'s `moveComplete`/side-complete signal) | instruction | `SPEECH_HOLD_END` ("Done.") |
| side changed (same check as `cues()`'s `sideChange`) | instruction | `SPEECH_SIDE_RIGHT` / `SPEECH_SIDE_LEFT` |
| hint appears, not shown for this kind in the last 8000 ms | hint | `HINT_TEXTS[kind]` / `HINT_LAST_POSITION` / lunge hint text |
| skip offer appears | instruction | `SPEECH_SKIP_OFFER` ("No rush. Moving on soon.") |
| breath-in/out cue (same `breathKey()` logic as `cues.ts`, reimplemented locally since `src/game/cues.ts` is not imported to keep this module independent — see Decisions D4) | instruction | `SPEECH_BREATHE_IN` / `SPEECH_BREATHE_OUT` |
| dawn screen entered | — | hook point only: `speechForDawn(prev, next)` returns `undefined` always in this spec (R3.17) |

Priority when two triggers fire the same call (e.g. a rep completes on the same tick a hint newly appears): the design picks **hint last among instructions, count dropped whenever any instruction fires this call or `memory.speaking` is true** (R3.5/R3.6), i.e. `speechFor` returns at most one utterance, chosen by: hold-start/end, then side-change, then screen/intro instructions, then hint, then count — matching `CUE_KINDS`' spirit of a fixed precedence, documented as `SPEECH_PRIORITY` in the module.

**`speechEngine.ts`** — thin wrapper:

```ts
export interface SpeechSynthesisLike {
  speak(u: SpeechSynthesisUtteranceLike): void;
  cancel(): void;
  getVoices(): readonly SpeechSynthesisVoiceLike[];
  addEventListener(type: 'voiceschanged', cb: () => void): void;
}
export interface SpeechSynthesisVoiceLike { readonly lang: string; readonly localService: boolean; readonly name: string }
export interface SpeechSynthesisUtteranceLike { text: string; voice: SpeechSynthesisVoiceLike | null; onend: (() => void) | null }

export function pickVoice(voices: readonly SpeechSynthesisVoiceLike[]): SpeechSynthesisVoiceLike | undefined {
  const local = voices.filter(v => v.localService);
  return local.find(v => v.lang.toLowerCase().startsWith('en-in')) ?? local.find(v => v.lang.toLowerCase().startsWith('en'));
}

export class SpeechEngine {
  say(u: Utterance): void;       // cancels any in-flight utterance first (R3.5)
  setMuted(on: boolean): void;   // R3.18: cancels mid-utterance when turning on
  onFirstGesture(): void;        // R3.4: nothing is spoken before this is called once
}
```

- Voice pick re-runs on construction and on `voiceschanged` (R3.3), using the injected `SpeechSynthesisLike` factory so tests use a fake (R3.20); no `SpeechSynthesisLike` / no matching voice ⇒ `say()` is a no-op forever (R3.2), and the engine still reports success so the rest of the game is unaffected.
- `say()` calls `synth.cancel()` then `synth.speak(...)`, matching R3.5's "one at a time, newer cancels stale" without needing to track utterance identity — this is simpler than `VoiceLedger` and is why speech gets its own engine rather than reusing `audioEngine.ts`.
- Ducking (R3.19): `AudioEngine` gains one new method, `setDuck(on: boolean)`, which scales `master.gain` by a `DUCK_LEVEL` (`0.4`, chosen for audibility, see Decisions D5) while `on`; `SpeechEngine.say()`/`onend` call `audio.setDuck(true/false)` through a small injected `{ setDuck(on: boolean): void }` port, so `speechEngine.ts` never imports `AudioEngine` directly (keeps `src/game/audio` and the new speech module decoupled, same pattern as `cues.ts` being shared rather than one importing the other).
- First gesture: `boot.ts`'s existing `gestureHost.onFirstGesture` callback, which already calls `audio.onFirstGesture()`, also calls `speechEngineRef.onFirstGesture()`.
- Mute: reuses the same `muted` flag/toggle already in `boot.ts` (`toggleMute()`); `SpeechEngine.setMuted` is called alongside `audio.setMuted`.

### 3. Form meter

**`formMeter(moveId, mode, frame, thresholds, profile, phase, side): FormMeterView`** — pure, `src/game/formMeter.ts`.

```ts
export type FormMeterView =
  | { readonly kind: 'rep'; readonly value: number; readonly passed: boolean; readonly lungeBlocked: boolean }
  | { readonly kind: 'hold'; readonly inPosition: boolean }
  | { readonly kind: 'none' };
```

- Rep moves: calls `getRepMove(moveId, mode)!.sample(measureFrame(frame, thresholds, profile), thresholds)[0]` (the move's primary/own-side channel — for sided moves such as `ashva-vadivu`, the channel matching `side` is picked, defaulting to channel 0) to get a `RepSample`. `value = clamp01((enterValue_atStandingBaseline_distance) / (enterValue_atThreshold_distance))`; concretely, using the channel's `enter.threshold` resolved via `getConfigValue(thresholds, channel.enter.threshold)` and a **standing baseline** read once from the calibration profile's `neutralAngles` for the same joint pair the channel measures (D6: the detector already stores each rep move's resting joint angle in `profile.neutralAngles`, keyed the same way `calibration.ts`'s `BINDINGS` table keys them, e.g. `squat.straightDeg`'s pair is `squat.bentDeg`, so the "straight/standing" angle is `profile.neutralAngles[jointKey]` for the move's own joint). `value = clamp01(|sample.enterValue - baseline| / |threshold - baseline|)`. `passed = sample.enterValue` crosses the enter direction (`crosses(value, threshold, dir)`, the same free function shape as `repCounter.ts`'s private `crosses`, re-exported or duplicated as a 3-line pure helper since it is not exported today — duplicated to avoid widening `repCounter.ts`'s public surface, see Decisions D7). `lungeBlocked = !sample.enterAllowed && sample.qualifies === false` for `ashva-vadivu` specifically (R4.5 — this is exactly `ashvaVadivu.ts`'s `bothBent` case, inferred from `enterAllowed` being false while the frame is not jumping).
- Hold moves: `inPosition = HOLD_EVALUATORS[moveId](measurements, thresholds, phase, supportAid, side).valid`, where `phase` is `'entry'` while `RenderState.move.subState` is `getReady`/`recalibrating`/the first seconds of `playing` before any hold time is credited, else `'keep'` — concretely, the caller passes the same `phase` the `HoldTracker` is in, obtained the same way `sample()` for reps is: **not re-derived**, but read from a new, minimal export the detector bridge already has access to. Since `src/detector` cannot change and `HoldTracker.currentState` is already public (`'idle'|'seeking'|'holding'|'complete'`), `formMeter`'s caller (in `src/game`, where `DetectorBridge` already lives) maps `'seeking'→'entry'`, `'holding'/'complete'→'keep'`. This requires `DetectorBridge` to expose its `HoldTracker`'s state; **Decision D8** adds one read-only getter `DetectorBridge.holdPhase(): 'entry'|'keep'|undefined`, which is additive and does not change `src/detector/`.
- Low visibility (R4.8/D8 in requirements' Open Points #8): `formMeter` takes the previous `FormMeterView` as an extra optional argument and returns it unchanged when the frame's needed joints are below `thresholds.visibility.min` (checked via the same `measureFrame` output already going `undefined` for ungated joints), rather than computing a misleading 0.

**Active thresholds/profile without changing `src/session`.** `SessionController` already holds the one `DetectorBridge`/`MoveDetector` per camera session; it does not expose `getCalibrationProfile()` or the config today. `SessionController` gains a `latestProfile`/`latestThresholds` pair, filled the same way `buildShadow()` fills `latestFrame` — read once per `processFrame` via two new pass-through getters on `CameraBridge` (`Pick<DetectorBridge, ... | 'getCalibrationProfile'>`, already exposed by `DetectorBridge`'s own pass-through of `MoveDetector.getCalibrationProfile()`) plus a `getThresholds` accessor added to `DetectorBridge` (new, trivial: returns the `ThresholdConfig` it was constructed with — `MoveDetector`'s `effectiveConfig` is private, but `DEFAULT_THRESHOLDS` plus the same calibration maths the detector runs are not duplicated; instead `DetectorBridge` is given the same `ThresholdConfig` object `new MoveDetector(overrides)` resolves, by having `main.ts`'s `realCamera` factory construct the `ThresholdConfig` once via `resolveConfig({})` and pass it to both `new MoveDetector(cfg_overrides)` and `new DetectorBridge(detector, emit, cfg)` — see Decisions D9). `formMeter`'s caller combines `SessionController`'s exposed `latestFrame`/`latestProfile`/`latestThresholds` (added to the existing `applyRenderState`/`buildShadow` publish path as one more optional argument, `meter?: FormMeterView`, computed in `SessionController.publish()` the same way `buildShadow()` is) with `RenderState.move` for `moveId`/`mode`/`phase`/`side`.

**Rendering.** The Right_Panel (`partsOf('compact','right')`) currently holds only `['hud']`. A new `Part`, `'meter'`, is added after `'hud'` for rep moves (a thin bar, gold past the marker, "Keep your back leg long." text instead of/alongside the bar for the lunge case per R4.5/R4.6) and holds `"In position"`/`"Adjust"` text for hold moves. This is the one `src/ui/hudLayout.ts` change the spec needs; `partsOf`/`regionsOf`'s existing shape is kept, only the `right` case grows one entry, and `tests/layout/hud-region.test.ts`/`overflow.test.ts`'s Right_Panel checks are re-run at the eight Fit_Sizes with the extra line counted (see Testing — the Right_Panel today holds only the count/bar, well under its 34% width budget, so one more short line fits at all eight sizes; this is confirmed, not assumed, before commit).

**Dev logging (R4.11/4.12).** `formMeter`'s caller logs once per second behind `if (import.meta.env.DEV)`, in `src/game` (never in `src/detector`), following the existing `loadDevTools`/`loadDevReplayCamera` pattern of a dynamic import gated the same way, so Vite's dead-code elimination drops it from `dist` exactly as `tests/build/no-dev-code.test.ts` already proves for `captureBridge` et al. — this spec adds `'formMeterLog'` to that test's `DEV_IDENTIFIERS` list.

## Data Models

No new persisted data. In-memory only:

- `SpeechMemory` (above), held by `boot.ts`, never serialised.
- `mirrorOn: boolean`, held by `boot.ts`/`MirrorController`, default `true`, never persisted (R2.8).
- `FormMeterView`, recomputed every publish, the last value kept only for the R4.8 "hold on low visibility" rule, not persisted.

## Error Handling

- No `SpeechSynthesisLike` (feature absent) or construction throws ⇒ `SpeechEngine` goes silent permanently, mirroring `AudioEngine.goSilent()`; the game continues (R3.2).
- No Local_Voice found ⇒ same silent behaviour; re-checked on `voiceschanged`.
- Camera adapter's existing error paths (`camera-denied`, `model-load-failed`, `camera-lost`) already hide the Mirror_View (no frame ⇒ `latestFrame` undefined ⇒ `MirrorController` shows no skeleton; the video element itself shows nothing once `stop()` clears `srcObject`), no new error states introduced.
- `formMeter` on an unsupported move id or a move with no detector definition returns `{ kind: 'none' }` rather than throwing (defensive default, matching `getRepMove` already returning `undefined` for unimplemented combinations).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do.*

### Property 1: Mirror placement matches screen and layout

For any `RenderScreen`, `OverlayLayout` and viewport size, `mirrorRect` returns `'large'` exactly on `cameraSetup`/`framing`/`calibrating`/get-ready-or-recalibrating move substates, `'step'` exactly on a `move` screen with `compact` layout outside get-ready/recalibrating, and `'hidden'` otherwise (intro, breath, dawn, title/notice/modeChoice, or keyboard mode).

**Validates: Requirements 2.4, 2.5, 2.6**

### Property 2: Mirror box never overlaps protected regions

For any Fit_Size and any `RenderState` whose Mirror_View mode is not `'hidden'`, the returned box does not intersect the Sun_Path box, any Ghost_Box, any Caption_Plaque box, or the Mute_Button rect.

**Validates: Requirements 2.9**

### Property 3: Mirror fallback stays inside the gap and preserves text width

For any Fit_Size, the Step_Mode box returned by `mirrorRect` lies entirely inside `shadowGapRect`'s box, and the Left_Panel/Right_Panel text-width estimate used to compute that gap is unaffected by which mirror mode is chosen.

**Validates: Requirements 2.10**

### Property 4: speechFor is a pure function of its two states and is silent on no change

For any `RenderState` `s`, any `nowMs`, and any `SpeechMemory`, `speechFor(s, s, nowMs, memory).utterances` is empty, and calling `speechFor` twice with the same arguments returns equal results.

**Validates: Requirements 3.7, 3.8**

### Property 5: speechFor speaks at most one utterance, and newer instructions win over counts

For any pair of `RenderState`s that both complete a rep and trigger an instruction-worthy transition in the same step, `speechFor` returns exactly one utterance and it is the instruction, not the count.

**Validates: Requirements 3.5, 3.6**

### Property 6: hint repetition is rate-limited per kind

For any hint kind and any sequence of timestamps, `speechFor` returns that hint's text at most once per 8000 ms of simulated time, regardless of how many times the hint re-appears within the window.

**Validates: Requirements 3.14, 4.6**

### Property 7: SpeechEngine never overlaps two utterances

For any sequence of `say()` calls on a fake `SpeechSynthesisLike`, the fake's `speak` is never called while a previous utterance's `onend` has not fired without an intervening `cancel()`.

**Validates: Requirements 3.5**

### Property 8: voice choice is local-only, en-IN first

For any list of available voices, `pickVoice` returns `undefined` when none has `localService === true`; otherwise it returns a local voice, preferring one whose `lang` starts with `en-IN`, else any local English voice, else `undefined` when no local voice is English.

**Validates: Requirements 3.1, 3.2, 3.3**

### Property 9: form meter value is clamped and monotone with the sampled angle

For any rep move, calibration profile and sampled enter value between the standing baseline and the enter threshold, `formMeter`'s `value` lies in `[0, 1]`, equals `0` at the baseline, `1` at the threshold, and is monotone in the sampled value between them.

**Validates: Requirements 4.1, 4.2**

### Property 10: lunge hint fires exactly when the detector blocks entry on the other knee

For any pair of knee angles fed through `ashvaVadivu`'s sampler, `formMeter`'s `lungeBlocked` is true exactly when the own knee is past `lunge.bentDeg` and the detector's `enterAllowed` is false because the other knee is also bent (and no jump is in progress).

**Validates: Requirements 4.5**

### Property 11: the lunge hint is shown at most once per 8 s

For any sequence of frames that continuously satisfy the lunge-blocked condition, the Lunge_Hint text is shown (on screen and spoken) at most once per 8000 ms of simulated time.

**Validates: Requirements 4.6**

### Property 12: a low-visibility frame holds the meter's last value

For any sequence of frames where a later frame's needed joints fall below the visibility threshold, `formMeter`'s returned view for that frame equals the view returned for the last frame where visibility was sufficient, with no `passed`/gold state introduced.

**Validates: Requirements 4.8**

## Testing Strategy

| Test file | Covers |
|---|---|
| `src/game/mirrorLayout.test.ts` | Properties 1–3; R2.4–2.6, 2.9, 2.10 |
| `src/game/mirrorDraw.test.ts` | R2.1, 2.2 (dimmed joints), skeleton reuses `SHADOW_BONES` |
| `tests/hygiene/no-capture.test.ts` | R2.11, 2.3 (one `getUserMedia` call site) |
| `src/ui/overlayController` manual check / `tests/layout/*` re-run | R2.7, 2.8, 2.12, 2.13 (manual: notice sentence stays true; Flash_Rule reuses existing budget tests) |
| `src/game/speechFor.test.ts` | Properties 4–6; R3.7–3.17 (one example test per listed transition, plus the two property tests) |
| `src/game/speechEngine.test.ts` | Properties 7–8; R3.1–3.5, 3.18–3.20, with a fake `SpeechSynthesisLike` |
| `src/game/formMeter.test.ts` | Properties 9, 10, 12; R4.1–4.5, 4.8 |
| `src/ui/hudLayout.test.ts` / `tests/layout/overflow.test.ts`, `hud-region.test.ts` (extended) | R4.1, 4.3 (Right_Panel fit at the eight Fit_Sizes with the meter line added) |
| `tests/build/no-dev-code.test.ts` (extended) | R4.11, 4.12 |
| manual (slice 4) | R5.2–5.6 |

Each property test runs at least 100 iterations with `fast-check`, tagged `Feature: player-feedback, Property N: <title>`.

## Slice 4: Deploy and live check

No code change: `ci.yml`'s existing `deploy` job (triggered on push to `main`, `needs: verify`) already builds and publishes to GitHub Pages; the CSP meta tag and self-hosted MediaPipe files are already in place (`index.html`, `tests/hygiene/csp.test.ts`, `art-files.test.ts`). This slice is the manual checklist of Requirement 5: confirm HTTP 200 on the page, the art files and the MediaPipe files; confirm the CSP meta tag and that only the `roshanoommenreji.github.io` origin is requested; reach the first move in Keyboard_Mode; and, where Chrome's fake camera flags (`--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`) can be driven in the author's environment, confirm framing shows the Mirror_View. If the fake camera cannot be driven (for example, no scripted Chrome launch available in the environment), the author reports that the camera check was skipped and why, per Requirement 5.6 — this is expected to be the common case in a plain CI/manual-browser setup without a Chrome automation harness.

## Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Large_Mode's Mirror_View uses a 4:3 box (video aspect), not `SHADOW_ASPECT` (0.6, a figure silhouette aspect) | The Mirror_View shows the real camera frame, whose aspect is the camera's, not a drawn figure's; forcing 0.6 would letterbox real video unnecessarily. |
| D2 | The Step_Mode fallback shrinks height down to a 0.15H floor (matching `SHADOW_MIN_GAP_FRACTION`'s existing width guard) rather than widening into the panels | Reuses an already-reviewed threshold instead of inventing a new one; verified below that no Fit_Size actually needs the fallback. |
| D3 | The "Camera view" toggle button is a small DOM element owned by `MirrorController`, not an `OverlayViewModel` button | It must stay available in every screen/phase (like the Mute_Button), and `OverlayViewModel.buttons` is phase-specific; mirroring the Mute_Button's own special-cased DOM element avoids widening `viewModel.ts`. |
| D4 | `speechFor` reimplements the breath-cycle check rather than importing `src/game/cues.ts`'s private `breathKey` | `breathKey` is not exported; duplicating ~6 lines keeps `speechFor` self-contained and avoids widening `cues.ts`'s public surface for one helper. |
| D5 | Ducking level is a new constant `DUCK_LEVEL = 0.4` in `mix.ts` | Picked to keep cue sounds audible-but-secondary under speech; it is a presentation choice, not a detector threshold, so it needs no recorded-take evidence, but is still named here per the steering rule that a threshold change is recorded with a reason. |
| D6 | The Form_Meter's "standing" baseline is each move's `neutralAngles` entry for its own joint, read from the calibration profile | The profile already stores exactly this value for calibration binding; reusing it means `formMeter` needs no new per-player baseline capture. |
| D7 | `formMeter` duplicates `repCounter.ts`'s private 3-line `crosses()` helper rather than exporting it from the detector | Keeps `src/detector/`'s public surface unchanged (Requirement 1.1), at the cost of one tiny duplicated function. |
| D8 | `DetectorBridge` gains two additive getters: `holdPhase()` and `getThresholds()` | `src/game/detectorBridge.ts` is outside `src/detector/`, so this satisfies Requirement 1.1; both are read-only pass-throughs, adding no new behaviour to the bridge. |
| D9 | `main.ts`'s `realCamera` factory resolves one `ThresholdConfig` via `resolveConfig({})` and passes it to both `new MoveDetector(...)` and `new DetectorBridge(...)` | Lets the Form_Meter read the exact thresholds in force without duplicating `resolveConfig`'s logic or changing `MoveDetector`'s constructor. |
| D10 (layout-only placement) | The Form_Meter's bar/status sits in the Right_Panel directly under the existing count text, as one more line in `partsOf('compact','right')` | Keeps the Right_Panel's existing content order; listed here per the workflow's request to enumerate layout-only placements. |
| D11 (layout-only placement, amended in task 1.3) | The Mirror_View's "Camera view" button is the Mute_Button's size (1.9 em square at the button size) and sits in the top-left corner, 2vh from the top and left edges, the mirror image of the Mute_Button. `cameraViewRect()` in `hudLayout.ts` gives its box. | The first placement, left of the Mute_Button, was measured and rejected: at five of the ten tested sizes (for example 1366 by 768 and 1280 by 670) the box overlaps the centred card's widest rectangle (80vw), because the free column right of the card is only 0.1W wide (128 to 137 px at the small sizes) and two 61 px squares do not fit in it. Under the Mute_Button the box overlaps the Intro_Card_Region (from 18vh) at seven of the ten sizes. The top-left corner overlaps no tested region. While the Mirror_View is large, the top-anchored Left_Panel starts to the right of the button and a top-anchored Right_Panel that holds text ends to the left of the Mute_Button (`largeTextRects()` and the stylesheet use the same offsets); the Right_Panel that holds only the calibration figure stays where it is. |
| D12 (layout-only placement) | The skeleton canvas is a same-sized sibling layered exactly over the mirrored video, both inside one wrapper element positioned by `mirrorRect` | Avoids recomputing the box twice; purely a DOM structure choice. |
| D13 (layout-only placement) | Large_Mode is horizontally centred, 4:3, `0.45H` tall (shrunk to the free strip, never below `0.40H` at the ten tested sizes), and sits in the strip under the scene: its bottom edge is `2vh` above the viewport's bottom edge and its top edge is at or below the lowest edge of the Sun_Path, the three Ghost_Boxes, the three Caption_Plaques and the Mute_Button. While it is large, the text of that screen is anchored to the top of the viewport (`LARGE_TEXT_TOP_VH = 2`): the centred card of cameraSetup, framing and calibrating, and the Left_Panel and Right_Panel of the get-ready step. `largeTextRects()` in `mirrorLayout.ts` gives those rectangles and `mirrorRect()` keeps the box below them. | Measured at the ten tested sizes: the Ghost_Boxes end at 0.51H to 0.57H, the centred card is 0.29H to 0.44H tall (0.27H to 0.34H for the get-ready panels) and is centred on 0.50H, so a box centred on the viewport covers the sun path (which reaches 0.52H) and the card text, and a box under the card text would be under 0.35H tall. Moving the text to the top keeps the 0.45H box and covers nothing. The strip under the ghosts is 0.426H to 0.490H tall, so the 0.45H box is shrunk by at most 0.05H (the tolerance of R2.4). Task 1.3 must anchor the card and the get-ready panels to the top while the Mirror_View is large. |
| D14 | `SPEECH_SIDE_RIGHT` ("Now the right side.") and `SPEECH_SIDE_LEFT` ("Now the left side.") in `src/session/texts.ts` are spoken-only: said once, only when the Prompted_Side changes, and never shown on screen. game-session D69 still holds for on-screen strings. The `texts.test.ts` side-hint test exempts exactly these two constants by identity (not by pattern) and asserts `src/ui` does not reference them. | D69 removed the on-screen side hints because they repeated the HUD's side prompt line. The spoken line is not on screen and is said once per side change, so it repeats nothing. The user asked for these spoken lines verbatim (R3.13). |
| D15 (task 3.2, layout and look of the meter) | `'meter'` joins `PARTS` and sits after `'hud'` in the Right_Panel. The overlay takes the view as the separate `meter` argument of `OverlayController.render(state, meter?)` and mirrors the view's shape as plain data in `src/ui/meterView.ts` (`src/ui` may not import `src/game`; the game's `FormMeterView` is assignable to it). A rep bar is a thin track (`FILL_BAR_VH` high) with a marker at 80% of its width. The fill is `value * 80%` in a pale colour; when `passed` is true it runs to 100% in gold, so the gold fill lies past the marker. A hold shows "In position" in gold, or "Adjust" in the plain text colour. The Lunge_Hint is not drawn here (task 3.3). The fill has a 100 ms `width` transition, and none when the player prefers reduced motion. The meter uses no red, no failure words and no animation. | `FormMeterView.value` is clamped to 1 at the threshold, so a bar that ends at the threshold could not show anything past it. Placing the marker at 80% leaves room for the gold part. The bar is a thin strip, its colour changes only when the player crosses the threshold, and it is not a flashing effect, so it adds no row to `flashBudget.ts`. The 100 ms transition keeps the bar within the 150 ms update limit of Requirement 4.7. |
| D16 (task 3.3, the Lunge_Hint) | The Lunge_Hint fires when `lungeBlocked` turns from false to true (a rising edge), at most once per `HINT_REPEAT_MS` (8000 ms), under the hint kind `lunge-blocked` in the same `SpeechMemory.lastHintAtMs` the other hints use. It is shown for `LUNGE_HINT_SHOW_MS` = 3000 ms after it fires, as one plain-colour line under the meter in the Right_Panel (no red, no animation), and spoken at the same moment. `speechFor(prev, next, nowMs, memory, lunge?)` takes an optional fifth argument `{ prevBlocked, blocked }`, so the meter never enters a `RenderState` and `speechFor(s, s, ...)` with no argument, or with an unchanged signal, says nothing (Property 4). `boot.ts` reads the meter from a second argument that `SessionController.onRenderStateChanged` now passes to its callbacks, runs the planner even without a speech engine, and tells the overlay through `setLungeHint(text \| undefined)` while `lungeHintVisible(memory, nowMs)` is true. The hint is not a rep, so it changes nothing the detector counts. | A rising edge matches how the other hints work ("newly appears") and keeps Property 4 true for an unchanged meter. 3 s is long enough to read one 4-word line and short enough not to stay on screen once the player has straightened the leg. Running the planner without an engine lets one memory serve both the shown and the spoken hint, so they cannot drift apart. The 3000 ms is a presentation choice, not a detector threshold. |
| D17 (task 3.5, layout-only: the layout plan includes the meter) | `planRegions` reads an optional `meter: MeterSpace` on its source (`{ bar, lines }`, from `meterSpaceFor(kind, lungeHint)` in `hudLayout.ts`) and adds a `meterBar` block (a track `FILL_BAR_VH` high) and one plain `line` block per meter line (the hold word, or the Lunge_Hint) to the Right_Panel after the count. `layoutEstimate.ts` measures both at the 0.50 em regular glyph width and the 32 px body floor. The Step_Mode planner in `main.ts` passes the worst-case meter space for the move (bar for a rep move, plus the Lunge_Hint for the lunge; "In position" for a hold), so the Mirror_View keeps the same box while the meter changes. The tests `tests/layout/overflow.test.ts` and `tests/layout/hud-region.test.ts` check the eight Fit_Sizes and aspects 1.53 and 2.25. Result: every size fits the 34% width budget and the band height with no change to the layout, so no wrap, reorder or widening fix was needed and no threshold or fixture changed. | Before this row the plan left the meter out, so the Shadow_Gap and the Mirror_View were computed for a Right_Panel narrower and shorter than the one drawn. Planning with the meter makes the tests measure what is drawn. The hide-the-least fallbacks (hint wraps to two lines, hint above the count, wider budget) stay available if a later change makes a size fail. |
| D18 (task 4.1, layout-only: Large_Mode box measured from the DOM) | In Large_Mode the Mirror_View sits below the real bottom edge of the visible text, read in `mirrorController.ts` with `getBoundingClientRect()` on the visible card, Left_Panel and Right_Panel zones (layout boxes only, no video pixels). `fitBelow(box, textBottomPx, W, H)` in `mirrorLayout.ts` keeps the planned box's bottom edge (2vh above the viewport bottom), 4:3 and horizontal centre, and sets the height to `min(planned height, bottom - (textBottom + 1.5vh), W/(4/3))`. If that height is under `0.30H` (`LARGE_MEASURED_MIN_FRACTION`), the controller uses the Step_Mode box (`stepPlan`) instead; text is never covered and never shrunk. The controller re-measures on every update and from a `ResizeObserver` on the text zones (no polling loop), so a change of screen, view model or window size is covered. Measured at 1262x648 on the framing screen with the fake camera: the card is taller than `largeTextRects()` estimated because the purple hint pill wraps to two lines, so the planned box began about 30 px inside the card and hid the top of the picture (the player's head). | The estimate in `largeTextRects()` cannot know where the browser wraps a line, so it can be short by a line. Measuring the drawn box removes the guess. The 1.5vh gap keeps the box off the card's border and shadow. 0.30H equals the Step_Mode height (R2.5), so the fallback is never smaller than the view the player already accepts on the other steps. |
