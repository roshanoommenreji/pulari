# Design Document

## Overview

The Move_Detector is a pure, synchronous TypeScript module in `src/detector/`. It takes one Pose_Frame at a time and returns an array of events. It holds all state (smoothers, rep machines, hold tracker, framing checker, calibration) inside one `MoveDetector` object. It has no timers, no callbacks, no DOM, no Phaser and no MediaPipe. Time comes only from Pose_Frame timestamps and from an explicit `tick(timestampMs)` call.

The same module serves four callers:

- The game (`src/game/`) feeds it frames from the Pose_Adapter.
- The Fixture_Replayer feeds it recorded frames in Vitest.
- Property tests feed it generated frames.
- The Fixture_Recorder (dev page) uses the Pose_Adapter, the Fixture serializer and its own `MoveDetector`, which it feeds with the same calls as the Fixture_Replayer to find the end of the Neutral_Segment.

This spec also covers the scaffold (Requirement 24), the minimal Pose_Adapter in `src/pose/` (Requirement 25), the dev recorder (Requirement 20), the fixture format (Requirement 21) and the test suites (Requirements 22 and 23).

### Design decisions

| Decision | Rationale |
|---|---|
| `processFrame(frame): DetectorEvent[]` returns events instead of calling listeners. | Deterministic and easy to assert in fixtures and property tests. Event order is the order of the array. |
| One generic hysteresis `RepMachine` driven by per-move "channels". | Requirements 4 to 8 share one cycle rule. Moves differ only in which measurement they feed and what disqualifies a cycle. |
| One generic `HoldTracker` driven by a per-move pose evaluator. | Requirements 9 to 14 share one timer, grace and completion rule. |
| Each side is its own machine (left channel, right channel). No code path says "if left else right". | Mirror invariance (Requirement 23.14) then holds by construction. Where a choice is needed it uses geometry, never side names. |
| Measurements are computed once per frame into a `Measurements` object, then smoothed, then consumed. | Keeps geometry, smoothing and state machines separate and independently testable. |
| Calibration relaxes thresholds only (`min`/`max` against the default). | Requirement 16.10 (never push for depth) holds by construction. |
| Result values instead of exceptions for profile validation. Exceptions (`ConfigError`) only for bad Threshold_Config at construction. | A bad profile must leave the previous profile in place (16.14). A bad config is a programmer error. |

### Research summary

No external research was needed beyond the steering files. The One Euro filter is Casiez, Roussel and Vogel (CHI 2012): a first-order low-pass filter whose cutoff rises with the filtered speed. Its output is a convex combination of the previous output and the new input, which is what makes Requirement 3.2 provable. `atan2(|a × b|, a · b)` is used for angles because it is stable near 0 and 180 degrees, unlike `acos`. The pinned tool versions in Requirement 24.3 were taken from the requirements as final and were not re-verified.

## Architecture

```mermaid
flowchart LR
  subgraph pose["src/pose/ (browser only)"]
    PA[Pose_Adapter]
  end
  subgraph det["src/detector/ (pure)"]
    V[FrameValidator] --> M[Measurer]
    M --> S[Smoother bank]
    M --> F[Framing_Checker]
    S --> C[Calibrator]
    S --> R[Rep_Counter]
    S --> H[Hold_Tracker]
    F -->|gating| R
    F -->|gating| H
    CFG[Threshold_Config + CalibrationApplier] --> R
    CFG --> H
    CFG --> F
    CFG --> C
    C -->|Calibration_Profile| M
  end
  subgraph test["tests / dev"]
    FR[Fixture_Replayer]
    REC[Fixture_Recorder]
  end
  PA -- Pose_Frame --> det
  FR -- Pose_Frame --> det
  REC --> PA
  PA -. imports Pose_Frame type .-> det
```

`src/pose/` imports the `PoseFrame` type from `src/detector/`. The detector never imports `src/pose/`.

### Per-frame pipeline

```mermaid
sequenceDiagram
  participant Caller
  participant D as MoveDetector
  Caller->>D: processFrame(frame)
  D->>D: 1 validate (count, size, timestamp)
  D->>D: 2 sanitize (non-finite -> visibility 0)
  D->>D: 3 measure (angles, positions in Shoulder_Width_Units)
  D->>D: 4 framing check -> guidance events, gating flags
  alt calibrating
    D->>D: 5a calibrator.accept(frame)
  else profile exists and a move is active
    D->>D: 5b smooth measurements
    D->>D: 6 rep machines or hold tracker (gated by step 4)
  else no profile
    D->>D: 5c no rep or hold events (26.6)
  end
  D-->>Caller: DetectorEvent[]
```

### Module layout (all under `src/detector/`)

| File | Contents |
|---|---|
| `types.ts` | `PoseFrame`, `Landmark`, `MoveId`, `PlayMode`, `Side`, `DetectorEvent`, `CalibrationProfile`. |
| `config.ts` | `DEFAULT_THRESHOLDS`, `resolveConfig`, `ConfigError`, key metadata (unit, range). This is the only file allowed numeric literals. |
| `geometry.ts` | `angleAt` (Angle_Calculator), vector helpers, `toAspectCorrected`. |
| `landmarks.ts` | Landmark index constants and landmark groups. |
| `measure.ts` | Builds `Measurements` from a sanitized frame, the profile and the config. |
| `smoother.ts` | `OneEuroFilter`, `SignalSmoother`. |
| `framing.ts` | `FramingChecker`. |
| `calibration.ts` | `Calibrator`, `applyCalibration`, `validateProfile`. |
| `repCounter.ts` | `RepMachine` and `RepCounter`. |
| `holdTracker.ts` | `HoldTracker`. |
| `moves/*.ts` | One file per move with its standing and seated definition. |
| `fixture.ts` | `Fixture` type, `serializeFixture`, `parseFixture`. |
| `index.ts` | Public exports. |

`src/detector/tsconfig.json` sets `lib: ["ES2022"]` with no `DOM`, and the root `typecheck` script includes it (Requirement 24.13). ESLint `no-restricted-imports` blocks `src/pose`, `src/game`, `src/ui`, `phaser` and `@mediapipe/*` inside `src/detector/`. `no-magic-numbers` (ignoring 0, 1, 2, 180 and `MS_PER_SECOND`, `DEG_PER_RAD`) is enabled everywhere in `src/detector/` except `config.ts`.

## Components and Interfaces

### Core types

```ts
export type Side = 'left' | 'right';
export type PlayMode = 'standing' | 'seated';
export type MoveId =
  | 'gaja-vadivu' | 'ashva-vadivu' | 'kalari-leg-swing' | 'side-dodge'
  | 'pranamasana' | 'hasta-uttanasana' | 'standing-forward-bend'
  | 'virabhadrasana-ii' | 'vrikshasana';

export interface Landmark { x: number; y: number; z: number; visibility: number }

export interface PoseFrame {
  timestampMs: number;
  imageSize: { width: number; height: number };
  image: readonly Landmark[];        // 33, normalised 0..1, unmirrored
  world?: readonly Landmark[];       // 33, metres, hip-centred
}
```

### MoveDetector (public API)

```ts
export class MoveDetector {
  constructor(overrides?: PartialThresholdConfig);          // throws ConfigError { key }
  setPlayMode(mode: PlayMode): void;                        // resets rep and hold state (18.5)
  setActiveMove(moveId: RepMoveId): void;                   // resets rep state (4.10)
  startHold(opts: HoldStartOptions): void;                  // sets active move, resets hold state
  startCalibration(): void;
  setCalibrationProfile(p: unknown): ProfileResult;         // validate, then adopt (16.13, 16.14)
  getCalibrationProfile(): CalibrationProfile | undefined;  // plain data (16.9)
  processFrame(frame: PoseFrame): DetectorEvent[];
  tick(timestampMs: number): DetectorEvent[];               // time passes with no frame
}

export interface HoldStartOptions {
  moveId: HoldMoveId;
  targetMs?: number;     // game-supplied Hold_Target (9.15)
  supportAid?: boolean;  // chair or wall declared (9.14, 13.5, 14.5)
  side?: Side;           // required front knee or standing leg for sided holds
}
export type ProfileResult = { ok: true } | { ok: false; field: string; reason: string };
```

`tick` exists because the detector is frame-driven but three requirements depend on time passing without frames: the Grace_Period when no person is detected (4.9, 9.5), calibration timeout (16.6) and guidance delay (15.1). The Pose_Adapter emits no frame when nobody is detected (25.9), so without `tick` these could never fire. A `tick` with a timestamp not greater than the last accepted one is ignored, like a frame (1.4).

### Events

```ts
export type DetectorEvent =
  | { type: 'rep-completed'; moveId: MoveId; count: number; side?: Side; sideCount?: number; timestampMs: number }
  | { type: 'hold-progress'; moveId: HoldMoveId; holdMs: number; targetMs: number; side?: Side; timestampMs: number }
  | { type: 'hold-complete'; moveId: HoldMoveId; side?: Side; timestampMs: number }
  | { type: 'hold-broken'; moveId: HoldMoveId; timestampMs: number }
  | { type: 'guidance'; kind: GuidanceKind; timestampMs: number }
  | { type: 'guidance-cleared'; kind: GuidanceKind; timestampMs: number }
  | { type: 'calibration-complete'; profile: CalibrationProfile; timestampMs: number }
  | { type: 'calibration-failed'; timestampMs: number };

export type GuidanceKind =
  | 'body-not-in-view' | 'too-close' | 'low-visibility'
  | 'keep-feet-grounded' | 'foot-near-knee';
```

Events carry data only, never display text (15.8, 27.4). There is no event type for a missed rep, and `hold-broken` has no severity field (19.1, 19.5). Every event timestamp is the timestamp of the frame or tick that caused it, so event timestamps never decrease (23.9).

### Geometry and measurement (Requirements 2, 26)

`angleAt(a, b, c, minArm): number | undefined` returns `atan2(|ba × bc|, ba · bc)` in degrees. It returns `undefined` when `|ba|` or `|bc|` is at most `geometry.minArmLength` (a config value, so no literal appears in code). Inputs are 3D vectors. Image-space callers set `z = 0`.

`toAspectCorrected(p, size)` returns `{x: p.x * width, y: p.y * height}`. All image-space angles and distances use this space.

Sources of numbers:

| Quantity | Source | Space |
|---|---|---|
| Joint_Angles | World_Landmarks if present, else Image_Landmarks. If a reference landmark is not visible (for example hips when seated), the angle falls back to image space with the image-vertical as reference. | Degrees. |
| Every position and distance | Image_Landmarks only | Shoulder_Width_Units |

Shoulder width is `|rightShoulder - leftShoulder|` in Aspect_Corrected_Space (pixels). The minimum shoulder width (26.5) is a fraction of image height, so it does not depend on camera resolution. `Calibration_Profile.shoulderWidth` is stored in the same unit (fraction of image height). See Open Issues, item 2.

Derived measures (all smoothed unless marked raw):

- `torsoShift`: signed. `dot(centre - neutralCentre, unit(rightShoulder → leftShoulder)) / shoulderWidth`. A positive value means toward the player's left. Standing centre is the mean of the two shoulders and two hips. The neutral centre is converted from normalised to pixels with the current Image_Size.
- `shoulderShift`: the same, using the shoulder midpoint (seated side-dodge, 18.10).
- `shoulderDrop`: `(midY - neutralMidY) / shoulderWidth`, with y in pixels, positive downward (18.15).
- `hipRise`: `(neutralHipY - hipMidY) / shoulderWidth`, positive upward (19.4).
- `hipFlexion` (per side): `180 - angleAt(shoulder, hip, knee)`, so it is 0 degrees when standing upright and grows as the thigh or trunk moves forward. Naming rule used throughout this document and in Threshold_Config: "flexion" always means this 0-when-upright value. The raw `angleAt(shoulder, hip, knee)` (180 when upright) is called the "hip angle" and has no threshold of its own. Any hip threshold is a flexion threshold, so the forward bend and the leg swing use the same quantity.
- Wrist, ankle and foot distances: pixel distance divided by shoulder width.

Profile coordinates are stored normalised and converted with the current frame's Image_Size. Scaling a body uniformly about the image centre while changing Image_Size to keep the same pixel geometry therefore leaves every measure unchanged (26.7, 23.13), provided the profile is scaled the same way.

### Smoother (Requirement 3)

`SignalSmoother` owns one `OneEuroFilter` per signal id (for example `kneeAngle.left`, `torsoShift`).

```ts
update(signalId, value | undefined, tMs, graceMs): number | undefined
```

- Available value: filter with `dt = tMs - lastT` in seconds. `alpha = 1 / (1 + tau / dt)` where `tau = 1 / (2π · cutoff)`. `cutoff = minCutoff + speedCoeff · |filteredDerivative|`. The derivative is low-passed with `derivativeCutoff`. The first sample passes through unchanged.
- Unavailable value: return the previous output, add no sample. If the signal has been unavailable for more than `graceMs`, clear its state, so the next sample passes through unchanged and the output is `undefined` until then.
- `graceMs` is `hold.graceMs` for hold moves (supported value when a Support_Aid is declared) and `rep.graceMs` for rep moves.

Because `alpha` is in [0, 1], each output is a convex combination of the previous output and the input, so it stays within the range of inputs received since the last reset (3.2, 3.5).

### Framing_Checker (Requirement 15)

Inputs per frame: sanitized image landmarks, the active required-landmark set, Play_Mode and the timestamp.

Required sets:

| Mode | Move | Required landmarks |
|---|---|---|
| Standing | gaja-vadivu, ashva-vadivu, kalari-leg-swing, side-dodge | shoulders, hips, knees, ankles |
| Standing | pranamasana, hasta-uttanasana, standing-forward-bend | nose, shoulders, elbows, wrists, hips, knees |
| Standing | virabhadrasana-ii | nose, shoulders, elbows, wrists, hips, knees, ankles |
| Standing | vrikshasana | the above plus heels and foot indices |
| Standing | calibration | nose, shoulders, elbows, wrists, hips, knees, ankles |
| Seated (deferred, not in the standing-only submission) | any move, calibration | nose, shoulders, elbows, wrists, plus hips only in frames where both hips are visible (15.6) |

A landmark is visible when its Visibility_Score is at least `visibility.min`.

Conditions, each tracked by a small `GuidanceState` (`inactive`, `pending(sinceMs)`, `active(lastEmitMs)`):

| Kind | Condition | Delay |
|---|---|---|
| `body-not-in-view` | visible fraction of required landmarks is below `framing.inViewMinFraction` | `framing.guidanceDelayMs` |
| `too-close` | bounding box height of visible landmarks, as a fraction of frame height, exceeds `framing.tooCloseFraction[mode]` | none |
| `low-visibility` | mean Visibility_Score of required landmarks is below `framing.lowVisibilityMean` | `framing.guidanceDelayMs` |
| `keep-feet-grounded` | standing, active move is one of the four leg moves, `hipRise` exceeds `safety.noJumpTolerance` (19.4) | none |
| `foot-near-knee` | vrikshasana foot is inside the knee-exclusion band (14.3) | none |

Behaviour: when the condition has held for the delay, emit `guidance` once. While it continues, emit again only after `framing.guidanceRepeatMs`. When the condition ends, emit `guidance-cleared` once. The first three kinds, while `active`, set `gating = true` for the rep counter and hold tracker (15.7). The last two do not gate. They only discard the current cycle or mark the frame invalid.

### Rep_Counter (Requirements 4 to 8, 18)

A move definition provides, per frame and per channel, a `RepSample`:

```ts
interface RepSample {
  enterValue?: number;      // smoothed; undefined means unavailable
  exitValue?: number;
  enterAllowed: boolean;    // extra gate (straight knee, no jump)
  qualifies?: boolean;      // false disqualifies the current cycle; undefined means unavailable
  tag?: Side;               // direction recorded at entry (dodge)
}
interface RepChannelDef {
  id: string;
  side?: Side;
  enter: { threshold: ThresholdKey; dir: 'below' | 'above' };
  exit:  { threshold: ThresholdKey; dir: 'below' | 'above' };
}
```

Each channel runs a `RepMachine`:

```mermaid
stateDiagram-v2
  [*] --> Unarmed
  Unarmed --> Rest: exitValue on the rest side of exit threshold
  Rest --> Moved: enterValue crosses enter threshold AND enterAllowed
  Moved --> Rest: exitValue crosses exit threshold
  Moved --> Unarmed: no available sample for longer than rep.graceMs
  Rest --> Unarmed: no available sample for longer than rep.graceMs
```

- Unarmed exists so that starting already inside the move position never counts a partial cycle (4.5).
- In `Moved`, a sample with `qualifies = false` marks the cycle dirty. In `Moved`, `enterValue` and `exitValue` are compared with the thresholds. Between the thresholds the state does not change (4.4).
- On the exit crossing: if the cycle is not dirty and `now - enteredAt >= rep.minDurationMs`, emit `rep-completed` and increment counts. Otherwise emit nothing. Either way go to `Rest`.
- Samples with an `undefined` value, or frames gated by guidance, change nothing but advance a "no-sample" clock. This pauses counting (5.4, 15.7) and resets after the grace (4.9).
- The running `count` and per-side counts live in `RepCounter`. `setActiveMove` and `setPlayMode` clear them (4.10, 18.5). No rep target exists in the detector (4.11).
- Hysteresis: `resolveConfig` rejects any enter/exit pair closer than `hysteresis.marginDeg` (angles) or `hysteresis.marginSwu` (distances).

### Move definitions: standing rep moves

| Move | Channels | Enter | Exit | Disqualifies cycle |
|---|---|---|---|---|
| gaja-vadivu | one | `max(kneeL, kneeR) < squat.bentDeg` | `min(kneeL, kneeR) > squat.straightDeg` | none beyond jump check |
| ashva-vadivu | left, right | own knee `< lunge.bentDeg` | own knee `> lunge.straightDeg` | other knee `< lunge.bentDeg` at any frame in the cycle (6.4) |
| kalari-leg-swing | left, right | own hip flexion `> swing.forwardDeg` and own knee `> swing.straightLegDeg` | own hip flexion `< swing.restDeg` | own knee `< swing.straightLegDeg` during the cycle (7.3). Entry is blocked while the other (support) knee `< swing.straightLegDeg` (7.5). |
| side-dodge | one | `min(abs(torsoShift), dodge.limitSwu) > dodge.shiftSwu`. Direction recorded from the sign. | `abs(torsoShift) < dodge.centreSwu` | none beyond jump check |

For the four standing leg moves, `enterAllowed` is also false while `hipRise > safety.noJumpTolerance`, and `qualifies` is false for any frame in `Moved` with that condition. This is the no-jump check (5.5, 6.5, 7.6, 8.5, 19.4). A jump therefore blocks new entries and voids the current cycle. If neutral hip height is missing from the profile, the standing profile is treated as invalid for these moves and no events are emitted.

For gaja-vadivu, the six landmarks (hips, knees, ankles) must all be visible, otherwise the sample is unavailable (5.4). The rep event for ashva-vadivu, kalari-leg-swing and side-dodge carries `side` only (6.2, 7.4).

Rep events carry the Anatomical_Side of the landmark that caused them. Side-dodge direction is `left` when `torsoShift > 0` (toward the left shoulder) (27.2).

### Move definitions: seated rep moves (Requirement 18)

> **Deferred:** seated mode is not part of the standing-only submission. This section and every seated column or row in this document stay as the design for later work and are not implemented in the current plan (tasks 9 and 10 are marked optional).

| Move | Measurement | Enter | Exit |
|---|---|---|---|
| gaja-vadivu | `shoulderDrop` | `> seated.leanDropSwu` | `< seated.leanReturnSwu` |
| ashva-vadivu | per wrist: `p` = position along own shoulder → opposite shoulder axis, measured from the shoulder midpoint, in Shoulder_Width_Units. The opposite shoulder is at `p = 0.5`. | `p > 0.5 + seated.crossReachSwu` (side = the reaching wrist's side) | `p < 0` |
| kalari-leg-swing | per arm: `rise = (shoulderY - wristY) / shoulderWidth`, elbow angle | `rise >= -seated.raiseTolSwu` and elbow `> arm.straightDeg` (via `enterAllowed`) | `rise < seated.armRestSwu` |
| side-dodge | `abs(shoulderShift)` | `> dodge.shiftSwu` (clamped at `dodge.limitSwu`) | `< dodge.centreSwu` |

Seated moves skip the no-jump check and never emit `keep-feet-grounded` (18.16). Amplitude above an enter threshold never changes the count (7.2, 18.9), because the machine only tests crossings.

### Hold_Tracker (Requirements 9 to 14, 18)

The game calls `startHold(opts)`. The tracker holds the options, a timer and a state:

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Seeking: startHold
  Seeking --> Holding: shape valid with ENTRY tolerance
  Holding --> Holding: shape valid with KEEP tolerance (credit time)
  Holding --> Holding: invalid for <= grace (timer unchanged)
  Holding --> Seeking: invalid for > grace (emit hold-broken, timer = 0)
  Holding --> Complete: timer >= target (emit hold-complete)
  Complete --> Seeking: startHold
```

Rules:

- A frame is valid when the move's pose evaluator returns `valid`, no required landmark is below the visibility threshold (9.10) and no gating guidance is active (15.7). Evaluators take a `ToleranceSet`, which is `entry` while Seeking and `keep` while Holding (9.9). If a Support_Aid was declared, the supported variants of both are used (13.5, 14.5).
- Time is credited only when the current frame and the previous accepted frame are both valid. The credit is `min(dt, hold.maxFrameGapMs)` (9.1, 9.11). Counting only the interval between two valid frames guarantees that no time is ever credited across an invalid frame, which gives 14.7.
- Every credit emits `hold-progress` with `moveId`, `holdMs`, `targetMs` and the detected `side` for sided poses (9.2, 13.2, 14.10).
- When `holdMs >= targetMs`, emit one `hold-complete` and move to Complete. No further progress or broken events follow (9.8).
- An invalid frame in Holding starts the invalid clock if it is not running. When `now - invalidSince > grace`, emit one `hold-broken`, reset the timer and return to Seeking (9.5 to 9.7). A frame arriving after a gap longer than the grace with no accepted frame in between counts as grace exceeded. `tick` applies the same rule when no frames arrive.
- In Seeking there is nothing to break, so invalid frames emit nothing.
- Grace is `hold.graceMs` (800) or `hold.supportedGraceMs` (1500) (9.14). Default targets are `hold.targetMs[moveId]`, 10000 for each pose (9.13). `opts.targetMs` overrides (9.15).
- Sided holds (virabhadrasana-ii, vrikshasana): the evaluator reports the detected side. If `opts.side` is given, only that side is valid. If not, the first valid frame locks the side until the hold completes or breaks, and a frame showing the other side is invalid. To hold both sides, the game calls `startHold` twice (9.13). In seated mode the side is ignored and no side appears in events (18.17). Seated mode is deferred (standing-only submission).

### Pose evaluators

All distances are in Shoulder_Width_Units and all angles in degrees. Each threshold below is a key in Threshold_Config, with `entry` and `keep` values, and a `supported` variant for the two balance poses.

| Pose | Valid when (standing) | Seated variant |
|---|---|---|
| pranamasana | wrist-to-wrist distance `<= palmsTogether`; both wrists in the chest band; both elbow angles in `[elbowMin, elbowMax]`. The chest band is `f = dot(w - shoulderMid, hipMid - shoulderMid) / |hipMid - shoulderMid|²` within `[bandLo, bandHi]`. | Same shape. When the hips are not visible, `f` uses the image-vertical in place of the shoulder-to-hip direction, measured as `(wristY - shoulderY) / shoulderWidth` within `[seatedBandLo, seatedBandHi]` (18.11). |
| hasta-uttanasana | both shoulder angles (hip, shoulder, elbow) `> overheadDeg`; both elbows `> arm.straightDeg`; both wrists above their shoulders in the image. No backbend measure exists (11.3). | Same shape, with the image-vertical replacing the shoulder-to-hip direction when the hips are hidden. |
| standing-forward-bend | `hipFlexion` of both hips `> forwardBend.minFlexionDeg`, and both wrists below the hip line. No minimum depth and no knee test (12.3, 12.4). | `shoulderDrop > seated.foldSwu` and both wrists below their elbows (18.12). |
| virabhadrasana-ii | one knee angle in `[frontKneeMin, frontKneeMax]`, the other knee `> backLegStraightDeg`; both wrists within `armHorizontalTolSwu` of own shoulder height; both shoulder angles in `[abductMin, abductMax]`. Side = the bent knee's side. | Arms only (wrist height and shoulder angles), no side (18.13). |
| vrikshasana | Try each assignment of lifted and standing leg. Valid when the lifted ankle is within `footTolSwu` of the standing calf segment (ankle to knee) or inner-thigh segment (knee to hip); the ankle height is outside the knee-exclusion band (`abs(ankleY - kneeY) / shoulderWidth > kneeBandSwu`); the lifted knee is in `[liftedKneeMin, liftedKneeMax]`. Inside the band the pose is invalid and the `foot-near-knee` guidance is raised. Kickstand alternative: lifted heel within `kickstand.heelTolSwu` of the standing ankle, lifted toe within `kickstand.toeTolSwu` of the standing toe height, lifted heel higher than the standing heel by at least `kickstand.liftSwu`. The kickstand needs no bent-knee check (14.8). If both assignments are valid, the one with the larger ankle height difference wins. Side = standing leg. | Wrists within `palmsTogether`, both wrists above shoulders, shoulder height difference `<= shoulderLevelTolSwu`, no foot test (18.14). |

Pranamasana `palmsTogether` is entry 0.6 and keep 0.8 Shoulder_Width_Units. Rationale: a missed Pranamasana costs the player more than a rare crossed-arms false hold. The value comes from the first four recordings of one body and must be re-checked as more bodies are recorded. The chest band and the elbow range still reject raised or low hands. Crossed arms are separated only by this gate: wrists 0.3 shoulder widths past the midline still pass at 0.6, and hands on opposite shoulders (about 1.0) still fail.

#### Vrikshasana tolerances (retune at the Phase 4 clip check)

The numbers live in `src/detector/config.ts`, not in this table. Current values before this revision (read from `config.ts`; the earlier design text gave none, so there is no mismatch to correct): `footTolSwu` entry 0.3 / keep 0.45, supported 0.4 / 0.55; `kneeBandSwu` 0.25 / 0.20; `liftedKneeMin` 30 / 20, `liftedKneeMax` 130 / 145; kickstand `heelTolSwu` 0.3 / 0.45, `toeTolSwu` 0.2 / 0.3, `liftSwu` 0.15 / 0.10; supported kickstand `heelTolSwu` 0.4 / 0.55, `toeTolSwu` 0.3 / 0.4, `liftSwu` 0.1 / 0.05.

New `footTolSwu` values (entry / keep): normal 0.3 -> 0.55 / 0.45 -> 0.7, supported 0.4 -> 0.65 / 0.55 -> 0.8 (14.1, 14.5, 17.7).

Reason, from the first real clip fixture (`fixtures/poses/vrikshasana-standing-complete-right-pexels-6967487.json`, Pexels video 6967487, one woman facing the camera, Vrikshasana on the right leg from about 2.3 s to 13.6 s, left foot on the inner right calf just below the knee, expected complete 1, broken 0, side right). With the old values the replay gave hold outcome none:

- The ankle Landmark sits at the joint centre, while the standing-leg segment runs through the bone. Leg and foot thickness alone put a correct foot about 0.3 to 0.5 Shoulder_Width_Units from the segment. Measured distance from the lifted (left) ankle: 0.36 to 0.41 to the thigh segment at the knee end and 0.45 to 0.52 to the calf segment. The old entry of 0.3 made no frame valid.
- With 0.55 / 0.7 (supported 0.65 / 0.8) the pose is valid from 2.27 s, on 342 of 410 clip frames at entry and 362 at keep, always with side right, and on no standing frame.
- Standing with the feet together puts the ankle 0.39 to 0.46 from the other calf, inside the new tolerance. The lifted-knee range rejects it: the lifted knee measured 54 to 57 degrees in the pose and the standing frames sit above `liftedKneeMax` (at most 130 at entry). The knee range is therefore a required part of the foot test, not an optional filter.

Supported `liftedKneeMax` keep 155 -> 145 (entry stays 145). This came from the neutral-frames test (`tests/detector/vrikshasanaNeutral.test.ts`, 14.11): in `pranamasana-standing-complete` neutral frames 0 to 30 the left ankle sat 0.61 from the right calf and the left knee read 151.6 degrees, so supported/keep (foot 0.8, knee max 155) accepted plain standing. Across the five fixtures' standing frames the knee angle is 149.4 to 167.9 degrees; the lifted knee in the Pexels hold is 53.5 to about 57. 145 is the narrowest value the supported-not-narrower-than-normal rule allows. Margin to the nearest standing frame is 4.4 degrees, to the hold frames about 88. `footTolSwu` and the kickstand floor are unchanged.

Caveat: these values were tuned at the Phase 4 clip check from one body in one stock clip. They must be rechecked as more bodies are recorded, as for Pranamasana `palmsTogether`.

`kneeBandSwu` stays 0.25 entry / 0.20 keep. In the same clip the ankle height above the standing knee was 0.29 to 0.37, just outside the band, so the band did not block the correct pose. The wider `footTolSwu` now accepts a foot placed on the knee, so the knee-exclusion band is the only protection against "foot on the knee" (14.2, 14.7). It must not be narrowed or removed when `footTolSwu` is tuned.

#### Kickstand floor (Requirement 14.11, 14.12)

Problem found with the same clip and the user's fixtures: with a Support_Aid, plain standing passes the supported kickstand keep tolerances (`heelTolSwu` keep 0.55, `toeTolSwu` keep 0.4, `liftSwu` keep 0.05). That held for 92 of 120 standing frames of the clip and for 2 to 3 neutral frames of each of the four committed fixtures. A supported hold would then not break when the foot comes down.

Smallest fix, limited to the lift test (no change to heel and toe tolerances, no new measurement): in the kickstand variant the lifted heel must be higher than the standing heel by at least the lift threshold at entry and at keep, and the keep value has an absolute floor. The evaluator already tests `liftSwu` at both levels, so the code change is only the floor in `config.ts`.

| Key | Entry (old -> new) | Keep (old -> new) |
|---|---|---|
| `vrikshasana.kickstand.liftSwu` | 0.15 -> 0.15 | 0.10 -> 0.10 |
| `vrikshasana.supported.kickstand.liftSwu` | 0.10 -> 0.12 | 0.05 -> 0.10 |

Floor: `kickstand.liftSwu.keep >= 0.10` for both sets, which is the standing-pose noise margin plus a safety factor. It is enforced in `config.ts` by a metadata minimum of 0.10 on `vrikshasana.kickstand.liftSwu.keep` and `vrikshasana.supported.kickstand.liftSwu.keep`, and a `CONFIG_PAIR_RULES` entry (kind `floor`, or the existing entry/keep and supported rules, which keep 0.15 >= 0.12 >= 0.10 and normal keep 0.10 >= supported keep 0.10 valid). A `resolveConfig` override below the floor throws `ConfigError` with the dotted key. Supported entry 0.12 stays at or below normal entry 0.15, so "supported never narrower than normal" holds.

These exact numbers are a proposal. The implementer fixes the floor so that the standing frames of the four committed fixtures (`gaja-vadivu-*.json`, `pranamasana-*.json`, frames before `neutralSegmentEnd` and any other neutral standing frames) and the first 3 s of the new Vrikshasana fixture are never valid, with each tolerance set (normal and supported, entry and keep) and either side. If 0.10 is not enough, raise the floor and the supported entry together and record the final numbers here.

Seated variants in this table are deferred: seated mode is not part of the standing-only submission.

### Calibrator (Requirement 16)

`startCalibration()` begins a window. The calibrator accepts a frame only when every landmark required for the Play_Mode is visible and the Framing_Checker has no active guidance (16.2). It tracks the first accepted frame's shoulder midpoint as an anchor. If a later frame's shoulder midpoint moves more than `calibration.stillnessSwu` from the anchor, it discards the collected frames and re-anchors on the current frame (16.7).

- Complete: the window has at least `calibration.minFrames` frames and spans `calibration.durationMs`. The profile is the mean of the collected frames. The detector emits `calibration-complete` with the profile (16.8).
- Failed: `calibration.timeoutMs` has passed since `startCalibration` (measured by frame or tick timestamps) without completion. The detector emits `calibration-failed` once, keeps default thresholds and does not retry (16.6). Until a later calibration completes or a valid profile is supplied, no rep or hold events are emitted (26.6).

```ts
export interface CalibrationProfile {
  torsoCentre: { x: number; y: number };     // normalised image coords
  shoulderMidpoint: { x: number; y: number };
  shoulderWidth: number;                     // fraction of image height
  hipHeight?: number;                        // normalised y, when hips visible
  neutralAngles: Partial<Record<JointName, number>>; // degrees
}
type JointName =
  | 'kneeLeft' | 'kneeRight' | 'hipFlexionLeft' | 'hipFlexionRight'
  | 'elbowLeft' | 'elbowRight' | 'shoulderLeft' | 'shoulderRight';
```

The profile is plain data (JSON-safe) and is held in memory only (16.9). `validateProfile` checks that all required fields exist and are finite, that `shoulderWidth >= geometry.minShoulderWidth`, and that every neutral angle is in [0, 180]. On failure `setCalibrationProfile` returns `{ok: false, field}` and keeps the previous profile (16.14). A valid supplied profile goes through the same `applyCalibration` and emits no `calibration-complete` (16.13).

### CalibrationApplier (Requirements 16.4, 16.5, 16.10, 16.11)

A binding table maps a threshold key to a joint and a kind:

| Threshold | Joint (both sides) | Kind | Neutral used |
|---|---|---|---|
| `squat.straightDeg`, `lunge.straightDeg`, `swing.straightLegDeg`, `virabhadra.backLegStraightDeg` | knees | straight | the smaller of left and right |
| `arm.straightDeg` | elbows | straight | the smaller of left and right |
| `swing.restDeg` | hip flexion | resting | the larger of left and right |

Using the less favourable side makes the result reachable for both sides.

- Straight: `applied = min(default, clamp(neutral - calibration.angleMarginDeg, calibration.minAngleDeg, calibration.maxAngleDeg))`.
- Resting: `applied = max(default, clamp(neutral + calibration.angleMarginDeg, calibration.minAngleDeg, calibration.maxAngleDeg))`.
- Both formulas can only make the threshold easier or equal, so no calibrated threshold is deeper than its default (16.10).
- If an applied value lies closer than the hysteresis margin to its paired enter threshold, both values of that pair revert to their defaults (16.11).
- Distance thresholds are never scaled (16.4).

### Threshold_Config (Requirement 17)

`ThresholdConfig` is a deeply `readonly` nested interface. `DEFAULT_THRESHOLDS` is a frozen constant. `resolveConfig(overrides)` deep-merges, then validates against a metadata table `{ path, unit: 'deg' | 'swu' | 'ms' | 'fraction' | 'count', min, max }`, and finally checks pair rules (enter/exit margin, entry narrower than keep, supported not narrower than normal). A violation throws `ConfigError` with `key` set to the dotted path. JSDoc on every key states its unit (17.3, 17.8).

Illustrative defaults. These are starting points to be tuned against recorded fixtures, and all are in `config.ts` only:

| Group | Key | Default |
|---|---|---|
| visibility | `visibility.min` | 0.5 |
| geometry | `geometry.minArmLength`, `geometry.minShoulderWidth` | 1e-6, 0.05 (fraction of image height) |
| smoothing | `smoothing.minCutoff`, `speedCoeff`, `derivativeCutoff` | 1.0, 0.05, 1.0 |
| hysteresis | `hysteresis.marginDeg`, `marginSwu` | 10, 0.08 |
| rep | `rep.minDurationMs`, `rep.graceMs` | 400, 800 |
| squat | `bentDeg`, `straightDeg` | 135, 160 |
| lunge | `bentDeg`, `straightDeg` | 130, 160 |
| swing | `forwardDeg` (hip flexion), `restDeg` (hip flexion), `straightLegDeg` (knee angle) | 30, 15, 160 |
| forwardBend | `minFlexionDeg` (hip flexion, `{ entry, keep }`) | entry 70, keep 55 (equivalent to a raw hip angle below 110 and 125) |
| dodge | `shiftSwu`, `centreSwu`, `limitSwu` | 0.5, 0.2, 1.2 |
| hold | `graceMs`, `supportedGraceMs`, `maxFrameGapMs`, `targetMs[*]` | 800, 1500, 200, 10000 |
| arm | `straightDeg` | 150 |
| framing | `inViewMinFraction`, `tooCloseFraction.standing`, `.seated`, `lowVisibilityMean`, `guidanceDelayMs`, `guidanceRepeatMs` | 0.8, 0.95, 0.95, 0.6, 700, 5000 |
| safety | `noJumpTolerance` | 0.25 |
| calibration | `durationMs`, `minFrames`, `timeoutMs`, `stillnessSwu`, `angleMarginDeg`, `minAngleDeg`, `maxAngleDeg` | 2000, 30, 8000, 0.15, 5, 90, 175 |
| pranamasana | `palmsTogether` (swu, `{ entry, keep }`) | entry 0.6, keep 0.8 |
| fixture | `coordinateDecimals` is fixed at 5 in the format, not here | |

`pranamasana.palmsTogether` was 0.35 / 0.6 in the first draft. It was tuned at checkpoint 6 (task 6) to entry 0.6, keep 0.8 and the value is final for the first submission. See the rationale under Pose evaluators and Open Issues, item 15.

Seated, supported-hold and pose-shape tolerances follow the same pattern and are listed in `config.ts`. Each pose tolerance is a `{ entry, keep }` pair, with a parallel `supported` object for virabhadrasana-ii and vrikshasana (17.7).

## Data Models

### Fixture (Requirements 20, 21)

```json
{
  "formatVersion": 1,
  "moveId": "gaja-vadivu",
  "playMode": "standing",
  "expected": { "kind": "reps", "count": 5 },
  "replay": { "supportAid": false, "side": "left", "targetMs": 10000 },
  "notes": "optional text",
  "neutralSegmentEnd": 61,
  "frames": [
    { "t": 0, "w": 640, "h": 480,
      "image": [[0.51234, 0.20111, -0.1, 0.99], "... 33 entries of [x, y, z, visibility]"],
      "world": [["... optional, 33 entries"]] }
  ]
}
```

- The example above is laid out for reading. The serializer writes each frame object on a single line, as described below.
- `expected` is one of `{kind:'reps', count}`, `{kind:'hold', result:'complete'|'broken', completeCount, brokenCount}` or `{kind:'guidance', events:[{kind}]}`. This lets the replayer assert exact event counts (22.3) and guidance events (22.8).
- `replay` is optional and gives the replayer the `startHold` options. It is an extension to the field list in 21.1 (Open Issues, item 5). It is written only for hold moves, with each of `side` (`left` or `right`, sided holds only), `supportAid` (boolean, balance poses only) and `targetMs` (whole number of at least 1000, only when the developer gave one) present only when set. The replayer spreads it into `startHold` (22.13).
- `expected` of kind `reps` may carry `perSide: { left, right }` (whole numbers from 0) whose sum equals `count`. It is used for ashva-vadivu, kalari-leg-swing and side-dodge (the side of a side-dodge is its direction). The replayer counts `rep-completed` events by `side` and asserts both numbers (21.11, 22.14). The parser rejects a bad `replay` or `perSide` with the field path (21.12). The type change is `{ kind: 'reps'; count: number; perSide?: { left: number; right: number } }`.
- `notes` is free text of at most 500 characters. It is omitted when empty (21.10). It is not an identity field and the recorder's privacy reminder tells the developer not to put names in it. The acceptance tests currently read keywords in `notes` ("incomplete", "jitter", "knee") to classify categories, so notes are part of the test data and must stay free of names.
- `neutralSegmentEnd` is the index of the first move frame. It must be a whole number from 1 to `frames.length` (21.9). Frames before it are the Neutral_Segment. The recorder sets it by source (20.14, 20.15, 20.37). Camera: the number of frames up to and including the frame on which its own detector produced the Calibration_Profile, so the first move frame is the next one. Video file: the number `H` of held frames, so the first move frame is the first clip frame, and held frames after the profile frame stay in the Neutral_Segment. In both cases replaying frames `0 .. neutralSegmentEnd - 1` through a fresh detector yields a profile. The replayer stops feeding at the profile frame and skips the rest of a longer Neutral_Segment. The Neutral_Segment has no fixed duration. Fixtures recorded before this rule (a fixed 2000 ms neutral period) do not satisfy it and must be re-recorded.
- There is no field for a name or identity, and no image or video data (20.6, 20.12, 21.8).
- Coordinates are rounded to 5 decimals, timestamps to 3. The serializer writes keys in a fixed order, so the same Fixture always gives the same text (21.5, 21.7).
- Layout: one frame per line, with no whitespace inside a frame. A two-space indent would put every number on its own line (a 20 s, 30 fps fixture would be about 4 MB). The serializer therefore does not call `JSON.stringify` with an indent on the whole object. It builds the text as follows:
  1. First line `{`. Then each top-level key in the fixed order `formatVersion`, `moveId`, `playMode`, `expected`, `replay` (if present), `notes` (if present), `neutralSegmentEnd`, `frames`, each on its own line indented by two spaces. Every value except `frames` is written with plain `JSON.stringify(value)` (no indent) on that same line, with its inner keys in a fixed order, so `expected` and `replay` are single-line objects.
  2. `"frames": [` on its own line, then one line per frame, indented by four spaces, ending in `,` except the last. Each frame line is `JSON.stringify` of `{t, w, h, image, world?}` in that key order, with no whitespace. Each landmark is `[x,y,z,visibility]`.
  3. Then `  ]` and `}` and one final newline. An empty frames list is written as `"frames": []` on one line (the parser rejects it anyway under 21.9).
  Line endings are `\n`.
- Size: a landmark entry is at most about 36 characters (for example `[0.51234,0.20111,-0.10000,0.99000]` without trailing zeros is shorter), so a frame is about 1.1 KB with image landmarks only and about 2.2 KB with world landmarks. A 20 s fixture at 30 fps (600 frames) is therefore about 0.7 MB, or about 1.3 MB with world landmarks, instead of about 4 MB. The recorder shows the byte size next to the frame count before download.
- Idempotence: coordinates are rounded with a single rule (`Number(x.toFixed(5))`), which gives the same number when applied twice, and `JSON.stringify` writes the shortest text for that number. Parsing then serializing therefore reproduces the same text. The parser uses plain `JSON.parse`, so it accepts any layout, including pretty-printed fixtures written by hand or by older tools.
- The layout keeps `git diff` useful: a changed frame shows as one changed line.
- `parseFixture(text): { ok: true; fixture } | { ok: false; error: { field: string; message: string } }`. Invalid JSON gives `field: '$'` with the parse message. A frame without 33 landmarks or with an invalid size names that field path (21.3, 21.4).

### Fixture_Replayer (test helper, `tests/helpers/replayer.ts`)

1. Create a `MoveDetector`, call `setPlayMode`, `startCalibration`.
2. Feed Neutral_Segment frames in order until `getCalibrationProfile()` exists, then stop feeding. Neutral_Segment frames after the profile frame (file-mode held frames) are skipped, not fed. If it never does, or a `calibration-failed` event appears, fail with the file name (22.12).
3. Call `setActiveMove` (rep moves) or `startHold(replay options)` (hold moves). Feed every frame from `neutralSegmentEnd` on.
4. Return all events for assertion.

The acceptance suite uses `describe.each` over `fixtures/poses/*.json`. Missing categories (a Move_Id, an incomplete rep, vrikshasana foot-on-knee, a guidance kind) are `it.skip` with a printed message naming the missing fixture (22.5). A parse failure fails with the file name (22.10).

### Fixture_Recorder (`dev/recorder.html`)

A single static page with one script. It uses the Pose_Adapter for frames and `serializeFixture` for output. Files: `dev/recorder.html`, `dev/recorder/main.ts` (wiring and DOM), `dev/recorder/recorderState.ts` (pure state machine), `dev/recorder/cues.ts` (beeps), `dev/recorder/preview.ts` (camera preview).

- Vite config: `build.rollupOptions.input = 'index.html'` only, so `dev/` is never built (20.1, 20.2, 24.11).
- Camera first: "Start camera" starts the Pose_Adapter and the preview. The camera and model keep running between recordings. "Stop camera" stops them (20.20). Recording buttons are enabled only while the camera runs.
- State machine: `idle → countdown → neutral → move → stopped`, with two further outcomes, `failed` (calibration-failed) and `stopped-early` (stop pressed before the move period has a frame). Both save nothing. Starting without a Move_Id shows an error (20.9).
  - `countdown`: lasts `countdownSeconds` (default 10, editable). Frames are ignored: not recorded, not fed to the detector (20.17).
  - `neutral`: on entry RecorderState creates a fresh `MoveDetector` (default Threshold_Config or the config the page was given, so its calibration thresholds equal the replayer's), calls `setPlayMode` and `startCalibration`. Each frame is appended to the recording and passed to `processFrame`, exactly as the replayer does. Prompt "stand still" or "sit still" (20.13).
  - `neutral → move`: on the frame whose `processFrame` result contains `calibration-complete` (equivalently `getCalibrationProfile()` is set), that frame is the last neutral frame in camera mode. `neutralSegmentEnd = frames.length` after appending it (camera rule; file mode sets `H` instead, see "RecorderState file mode"). The next frame starts the move period and the prompt becomes "perform the move" (20.14, 20.15). Move-period frames are appended without being fed to the detector.
  - `neutral → failed`: a `calibration-failed` event stops the recording, discards the frames and shows "Stand still with your whole body in view, then try again." (20.18).
  - `move → stopped` automatically when `frame.t - firstMoveFrame.t >= moveDurationMs` (the "Record for (s)" field, default 30) (20.19), or when the developer presses Stop. Stop while in `move` with zero move frames, or in `countdown` or `neutral`, gives `stopped-early`: nothing is saved and an error is shown (20.16).
  - The 2000 ms fixed-length neutral rule is removed. Calibration timing comes only from the detector (`calibration.durationMs`, `minFrames`, `stillnessSwu`, `timeoutMs`).
  - Interface: `RecorderState` is driven by `start(labels, now)`, `onFrame(frame)`, `tick(now)` (countdown and phase changes), `stop()`. It exposes `phase`, `prompt`, `countdownRemainingSeconds`, `frames` and a `toFixture()` that builds the Fixture (and throws if the outcome is not `stopped`). It emits phase-change notifications, which main.ts maps to cues. It has no DOM and no audio dependency.
- Cues (`dev/recorder/cues.ts`, 20.22, 20.23): `createCues(ctx: AudioContextLike)` returns `{ countdownTick(), moveStart(), stopped() }`. `AudioContextLike` is the small part of `AudioContext` used (`currentTime`, `createOscillator`, `createGain`, `destination`), so tests pass a fake. A pure helper `countdownBeepSeconds(total)` returns the whole-second marks (3, 2, 1 remaining) at which a beep plays, and is clamped when the countdown is shorter than 3 s. Tones: countdown tick 660 Hz, move start 1320 Hz, stop is two 880 Hz beeps 150 ms apart. Oscillator only, no audio files, no network. The context is created or resumed on the "Start camera" click to satisfy browser autoplay rules.
- Preview (`dev/recorder/preview.ts`, 20.20, 20.21): `createPreview(video, canvas)`. The `<video>` is the element exposed by the Pose_Adapter (or has the adapter's `MediaStream` as `srcObject`), so there is no second `getUserMedia` call. CSS `transform: scaleX(-1)` on the video and on the canvas mirrors the display. The canvas size follows the video size. `drawLandmarks(frame)` draws the image landmarks and main skeleton connections at `x * width` mapped through the same mirrored transform. The drawing mirrors only its own output (`x → width - x`, or the CSS transform on the canvas), and never writes to the frame, so the recorded landmark data stays unmirrored (25.8).
- Large text (20.22): the prompt and the countdown number use a font size of about 20vw for the number and 6vw for the prompt, high contrast, readable from 3 m.
- Labels (Recording_Labels): Move_Id, Play_Mode, the expected outcome, and the extra inputs below. Default hold counts are `complete → {1, 0}` and `broken → {0, 1}`, shown as editable number fields (20.31). Seated Play_Mode is deferred, so the Play_Mode selector offers only standing.
- Fields the recorder sets for the Phase 4 moves (20.29 to 20.33). Each is shown only where it applies and `RecorderState` validates it at `start()`:

  | Input | Shown for | Written to | Validation at start |
  |---|---|---|---|
  | Side (left / right) | virabhadrasana-ii, vrikshasana (standing) | `replay.side` | required, error names "side" (20.30) |
  | Support aid checkbox | virabhadrasana-ii, vrikshasana | `replay.supportAid` | none |
  | Hold target (ms, optional) | every hold pose | `replay.targetMs` | whole number >= 1000 when given (20.31) |
  | Hold counts (complete, broken) | every hold pose | `expected.completeCount`, `expected.brokenCount` | whole numbers from 0 |
  | Per-side counts (left, right, optional) | ashva-vadivu, kalari-leg-swing, side-dodge | `expected.perSide` | both given, whole numbers, sum equals `count` (20.32) |
  | Guidance kinds (ordered list) | expected outcome "guidance" | `expected.events` | at least one of the five kinds (20.33) |
  | Notes (optional, max 500 chars) | all | `notes` | at most 500 characters, omitted when empty (20.29) |

  The `replay` block is omitted for rep and guidance moves.
- Label display (20.25): during the countdown, the neutral period and the move period, the page shows the Move_Id, the Play_Mode and the expected result (rep count, or "hold complete" or "hold broken") in large text. Reason: two of four takes were saved with the previous recording's labels, and the developer standing 3 m from the screen could not see which labels were set.
- Label snapshot (20.26, 20.27): `start(labels, now)` deep-copies the labels. `toFixture()` and the displayed labels read only the copy, so a change to the inputs mid-recording has no effect, and the label inputs are disabled while a recording runs. When the Fixture is offered, the page shows the snapshot next to the download.
- Stale labels (20.28): the design resets the Move_Id, expected-result, side, Support_Aid, Hold_Target and notes inputs to unselected or empty after a save, instead of asking the developer to re-confirm. A reset needs no extra click and no dialog, and it reuses the existing rule that a recording without a Move_Id is refused (20.9), so a forgotten label is an error and not a wrong file. Re-confirmation would add a step to every recording and can be clicked through without reading. The snapshot is displayed before the reset, so the saved labels stay visible next to the download. The Play_Mode selector keeps standing, the only enabled option.
- It shows a privacy reminder (which says: commit only fixtures of yourself, of family members who agreed, and of stock clips whose licence allows editing, such as the Pexels licence, with the source in notes as "Pexels video <id>"; and no names in notes) (20.11), frame count and duration, a "camera permission denied" message (20.8) and has no name input (20.12). The Fixture is offered as a download (`Blob` + anchor), so the developer saves it into `fixtures/poses/` by hand (20.5).

### Pose_Adapter (`src/pose/poseAdapter.ts`, Requirement 25)

```ts
export interface PoseAdapter {
  start(): Promise<void>;                       // explicit start; requests webcam (25.5)
  stop(): void;                                 // stops tracks, closes landmarker (25.12)
  onFrame(cb: (f: PoseFrame) => void): void;
  onError(cb: (e: PoseAdapterError) => void): void;
  readonly video: HTMLVideoElement | undefined; // the element already used for detection, set after start() (25.21)
  readonly stream: MediaStream | undefined;     // its stream, for previews that need it (25.21)
}
export type PoseAdapterError =
  | { kind: 'camera-denied' }
  | { kind: 'model-load-failed'; file: string };
```

- Loads WASM from `${import.meta.env.BASE_URL}mediapipe/wasm/` and `pose_landmarker_full.task` from `${BASE_URL}mediapipe/` (25.2). No CDN, no other network use.
- `numPoses: 1`, running mode `VIDEO`, GPU delegate first, one retry with CPU (25.7, 25.15).
- Uses `requestVideoFrameCallback` where available and `requestAnimationFrame` otherwise. Each result with at least one pose becomes one Pose_Frame. The timestamp comes from `performance.now()` and is forced to be strictly increasing. Results with no pose emit nothing (25.9).
- Preview and independent lifetime (25.21): the adapter keeps one hidden `<video>` with the single `getUserMedia` stream and exposes it as `video` and `stream`. A preview attaches the same stream (or shows that element) and never calls `getUserMedia` itself. `start()` and `stop()` are independent of any recording: the recorder calls `start()` once for "Start camera" and `stop()` for "Stop camera", and a recording only subscribes to `onFrame` output. `start()` while running is a no-op, and `stop()` followed by `start()` works again. The existing frame, mirroring and timestamp behaviour does not change.
- Landmarks are copied as returned: unmirrored, MediaPipe's own left/right naming (25.8). Nothing is stored or sent (25.13).
- `package.json` scripts: `predev` and `prebuild` run `copy-mediapipe-wasm` (a small Node script that copies `node_modules/@mediapipe/tasks-vision/wasm/*` to `public/mediapipe/wasm/`) (24.14, 25.16). The CI workflow runs `npm ci` then `npm run build` (25.20). `public/mediapipe/README.md` records the model URL and licence (25.18).

### Video file source for the recorder (Requirements 20.34 to 20.42)

Reason: the Phase 4 fixtures come from free stock clips (Pexels licence) of other people, and later from a dev capture in the game (a separate spec). The recorder therefore gets a second Video_Source, a video file. File mode is dev-only and lives in `dev/recorder/`, apart from one entry in `src/pose/`.

**Files.** `dev/recorder/videoSource.ts` (pure schedule logic plus the thin DOM stepper), `src/pose/poseAdapter.ts` (new video entry), `dev/recorder/recorderState.ts` (file-mode flag), `dev/recorder/main.ts` and `dev/recorder.html` (inputs, wiring).

**Pure logic (no DOM, unit-tested).**

```ts
export interface PlanInput {
  startS: number | undefined;   // default 0
  endS: number | undefined;     // default durationS
  durationS: number;            // video.duration
  fps: number;                  // 30 (Frame_Interval = 1000 / fps ms)
  holdS: number;                // "Hold first frame as neutral (s)", default 3
  minHoldFrames: number;        // from config: see below
}
export type PlannedFrame =
  | { kind: 'held'; mediaTimeS: number; timestampMs: number }   // mediaTimeS = start
  | { kind: 'clip'; mediaTimeS: number; timestampMs: number };
export type PlanError = { field: 'start' | 'end' | 'hold'; message: string };
export function planVideoFrames(p: PlanInput):
  | { ok: true; frames: PlannedFrame[]; endS: number; clamped: boolean }
  | { ok: false; error: PlanError };
```

- Frame interval `I = 1000 / fps` ms. Held count `H = round(holdS * fps)`. Held entries `i = 0..H-1` have `mediaTimeS = startS` and `timestampMs = i * I`.
- Clip entries `j = 0, 1, ...` have `mediaTimeS = startS + j / fps` while `mediaTimeS < endS`, and `timestampMs = (H + j) * I`. So the clip timestamps are the media offsets `j * I` plus the constant offset `H * I`, which makes them continue seamlessly after the last held frame (`(H - 1) * I`). The offset is applied to the recorded timestamps only. Media times used for seeking are never shifted. Timestamps are strictly increasing because `I > 0`.
- Validation (all reject, except the end clamp): `startS` or `endS` negative, `NaN` or infinite gives an error naming `start` or `end`. `startS >= endS` gives an error naming `start`. `startS >= durationS` (start beyond the clip) gives an error naming `start`. `endS > durationS` is clamped to `durationS` and reported with `clamped: true`, and the page shows a note "End set to the clip length". A plan with zero clip entries is an error naming `end`. Reason for reject over clamp: a start that is not within the clip cannot be repaired by guessing, and a silent change would produce a fixture the developer did not ask for. The end clamp is harmless, because the clip does end there.
- Neutral minimum: `minHoldFrames = max(calibration.minFrames, ceil(calibration.durationMs / I) + 1)` (the calibrator needs at least `minFrames` frames spanning `calibration.durationMs`, 61 frames or about 2.03 s at the defaults). `H < minHoldFrames` gives an error naming `hold`, with the minimum in seconds in the message (`ceil(minHoldFrames / fps * 10) / 10`, so "at least 2.1 s"). The default 3 s gives `H = 90`. Passing it with `holdS = 0` is therefore also an error.
- Helper `heldPoseFrames(frame, plan)` returns, for each held entry, `{ ...frame, t: timestampMs }`. All held frames carry identical landmarks, Image_Size and a different timestamp. The frame is detected once, never re-detected.

**Pose_Adapter entry.** The adapter shares one landmarker-creation routine (`createLandmarker()`: WASM and model from `BASE_URL`, `numPoses: 1`, GPU then CPU) between the camera path and a new factory:

```ts
export interface VideoPoseSource {
  open(video: HTMLVideoElement): Promise<void>;                 // creates the landmarker, VIDEO mode
  detect(video: HTMLVideoElement, timestampMs: number): PoseFrame | undefined; // one frame, unmirrored
  close(): void;                                                 // closes the landmarker
}
export function createVideoPoseSource(): VideoPoseSource;
```

`detect` calls `landmarker.detectForVideo(video, timestampMs)` and converts the result with the same function as the camera path (the same `PoseFrame`, unmirrored, MediaPipe's own left/right, no pose gives `undefined`). The video entry sets `numPoses: 1` and running mode `VIDEO`, like 25.7. MediaPipe VIDEO mode needs timestamps that increase strictly, so the stepper passes exactly the `timestampMs` of the plan. The held frame is detected once at `timestampMs = 0`, and the clip entries are detected at their own larger timestamps (a clip frame at the start time is detected again, and the result is a normal clip frame). The camera path is untouched. A camera adapter and a file source use separate landmarker instances, so closing one never affects the other (20.42).

**DOM stepper (`videoSource.ts`).** `runVideoFile(file, opts, source, sink, signal)`:

1. `url = URL.createObjectURL(file)`. A detached `<video>` gets `muted`, `playsInline`, `preload = 'auto'`, `src = url`. It waits for `loadedmetadata` and reads `duration`, `videoWidth` and `videoHeight`. The Image_Size of every frame is `videoWidth x videoHeight`.
2. It builds the plan with `planVideoFrames`. On `ok: false`, it reports the error and runs nothing.
3. It detects the first held entry (seek to `startS`, detect at `t = 0`). `undefined` gives the error "no person on the first frame" (20.39). It feeds `heldPoseFrames` to the sink, then steps each clip entry.
4. Seek: `awaitSeek(video, t)` sets `video.currentTime = t` and resolves on the `seeked` event (listener added before the assignment, `once`). When `|video.currentTime - t|` is below half a frame and `readyState >= HAVE_CURRENT_DATA` already, it resolves without waiting (no `seeked` event fires when the time does not change). It then waits for `requestVideoFrameCallback` when available (otherwise one `requestAnimationFrame`) so that the decoder has presented the frame before `detectForVideo` reads it. It rejects on the `error` event or after a seek timeout of 5 s.
5. On a seek or decode error, or an exception in `detect`, the stepper stops, revokes the URL, reports the error and the sink discards the frames: nothing is saved and the page shows the message (20.35). A `signal` abort (Stop pressed) stops after the current frame and follows the early-stop rules of 20.16.
6. It always revokes the object URL in a `finally` block, and closes the landmarker (20.41). It never reads the file with `fetch` and the file is never stored.

The stepper does not play the video, so speed and load do not change the result. Pose detection is synchronous per frame, so the loop is `seek, detect, feed, await next tick (yield to the UI)`, which also lets the progress display update.

**RecorderState file mode.** `start(labels, now, { source: 'file', heldFrames })` sets a file-mode flag. In file mode there is no `countdown` phase: the state goes `idle → neutral → move → stopped` directly and creates the `MoveDetector` and calls `startCalibration` on entry to `neutral`. Cue notifications are not emitted. `onFrame` is unchanged: each frame (held or clip) is appended with its planned timestamp, and the frames in `neutral` are passed to `processFrame` exactly as in camera mode. In file mode `neutralSegmentEnd` is `H`, the number of held frames (20.15, 20.37), and the move period starts with the first clip frame. Every held frame is recorded and fed to `processFrame`. The profile normally appears before the last held frame, and the held frames after it stay in the Neutral_Segment. The Fixture_Replayer stops feeding at the profile frame and skips the remaining Neutral_Segment frames, so this is harmless: they are still frames, and the replayer does not require the profile frame to be the last neutral frame. The camera rule (profile frame) is unchanged. The recording holds exactly `H` held frames. The phase `neutral → move` happens when the last held frame has been fed with a profile present. If the last held frame has been fed and there is no profile, `onFrame` ends the recording as `failed` with the calibration-failed message (20.39). A new method `finish()` ends a file recording when the stepper has reached the end time or the end of the clip (auto-stop, `move → stopped`). `stop()` keeps the early-stop rules (20.16). The "Record for (s)" field is not used in file mode, because the end time bounds the recording.

**File-mode data flow.**

```mermaid
flowchart LR
  F[Chosen file] --> U[object URL]
  U --> V[video element]
  P[planVideoFrames] --> S[stepper: seek, seeked, detect]
  V --> S
  S -- PoseFrame at planned timestamp --> R[RecorderState]
  R -- held and clip frames --> D[recorder MoveDetector]
  R -- toFixture --> X[serializeFixture, download]
```

**Page.** In `dev/recorder.html` a "Use video file" input (`accept="video/*"`), Start (s), End (s) and "Hold first frame as neutral (s)" fields (default 3), a progress line ("Frame n of N"), an error area, a hint about notes ("name the source as Pexels video &lt;id&gt;, never a person"), and the preview. In file mode the preview shows the video element with landmarks drawn over it, and neither the video nor the canvas is mirrored (the mirroring of 20.21 is a camera-only selfie view and a file is not a selfie). Source switching: choosing a file while the camera runs stops the camera first (the page calls `adapter.stop()`, then loads the file). The file input and the "Start camera" button are disabled while any recording runs, so the two sources are never active together during a recording. Raw clips are kept in `fixtures/video/` (git-ignored) and are never read from there by code: the developer picks them with the file input.

### Project scaffold (Requirement 24)

Exact pinned versions as in 24.3, no `^` or `~`, lockfile committed, `engines` set to the intersection of the tools' Node ranges, Vitest `environment: 'node'`, root `tsconfig.json` with `strict: true`, `src/detector/tsconfig.json` without `DOM`, `.gitignore` listing `fixtures/video/` and `public/mediapipe/wasm/` and never `.kiro/`. A `scripts/check-scaffold.test.ts` reads `package.json` and `.gitignore` and asserts these rules.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflection on redundancy: criteria that restate the same invariant were merged. The no-jump rules of 5.5, 6.5, 7.6 and 8.5 are one property with 19.4. The "either side" criteria 13.2, 14.4, 27.1 and 27.3 are covered by the mirror property. The scale and aspect criteria 8.3, 10.2, 14.9, 18.15, 26.3, 26.7 and 23.13 are one metamorphic property. The generic rep-cycle property (Property 8) subsumes 4.1 and 4.2, and each move adds only its own rule property.

### Property 1: Angle range, symmetry and invariances

*For any* three points with non-zero arm lengths, `angleAt(a, b, c)` is between 0 and 180 inclusive, equals `angleAt(c, b, a)`, and is unchanged (within floating-point tolerance) when all three points are translated by the same vector.

**Validates: Requirements 2.1, 2.2, 2.3, 2.5**

### Property 2: Zero-length arm gives undefined

*For any* triple where `a` equals `b` or `c` equals `b`, `angleAt` returns `undefined`.

**Validates: Requirements 2.4**

### Property 3: Image angle equals pixel angle

*For any* normalised point triple and any valid Image_Size, the angle computed from Image_Landmarks equals the angle computed from the same points expressed in pixels, and equals the angle after scaling both pixel axes by one common factor.

**Validates: Requirements 2.7, 2.8, 26.2**

### Property 4: Frame validation

*For any* sequence of frames, frames with a timestamp not greater than the previous accepted timestamp, a landmark count other than 33, a world count other than 33 when present, or a non-finite or non-positive Image_Size are discarded, and the detector produces the same events as for the sequence with those frames removed.

**Validates: Requirements 1.4, 1.5, 1.9**

### Property 5: Non-finite coordinates behave as invisible

*For any* frame and any landmark, replacing a coordinate with NaN or Infinity produces the same events as setting that landmark's Visibility_Score to 0.

**Validates: Requirements 1.6**

### Property 6: Low-visibility landmarks make measures unavailable

*For any* frame and any Joint_Angle, if a landmark used by that angle has a Visibility_Score below `visibility.min`, the angle is unavailable for that frame.

**Validates: Requirements 2.6**

### Property 7: World landmarks affect angles only

*For any* frame sequence and any replacement of the World_Landmarks by arbitrary values, every output of position-based moves (side-dodge, no-jump check, framing guidance, seated moves that use no angle) is unchanged. *For any* frame without World_Landmarks, every Joint_Angle equals the image-space angle.

**Validates: Requirements 1.2, 1.3, 26.1**

### Property 8: Rep count bounded by full cycles

*For any* calibration profile passed directly into the detector and any generated sequence built from a known number of full Rep_Cycles, interleaved with partial excursions, noise and gaps, the number of `rep-completed` events is at most the number of full cycles. Across the generated cases at least one `rep-completed` event is emitted. A sequence that begins inside the move position never counts that first partial cycle.

**Validates: Requirements 4.1, 4.2, 4.5, 4.7, 23.3**

### Property 9: Values between thresholds never count

*For any* angle or measurement sequence that stays strictly between the enter and exit thresholds, the Rep_Counter emits zero events.

**Validates: Requirements 4.4, 23.4**

### Property 10: Jitter smaller than hysteresis adds no events

*For any* sequence and any added jitter smaller than the hysteresis margin around a threshold, the Rep_Counter emits no more events than for the same sequence without jitter.

**Validates: Requirements 4.3, 23.5**

### Property 11: Fast cycles and long gaps do not count

*For any* generated cycle shorter than `rep.minDurationMs`, and *for any* gap in available measurements longer than `rep.graceMs` while in the move position, no `rep-completed` event is emitted for that cycle.

**Validates: Requirements 4.8, 4.9**

### Property 12: Rep event content and counting

*For any* event sequence from the Rep_Counter, each `rep-completed` event's `count` is exactly one more than the previous one for the same move since the last reset, the sum of per-side counts equals `count` for sided moves, and changing the active move or the Play_Mode makes the next `count` equal 1.

**Validates: Requirements 4.6, 4.10, 6.3, 18.5**

### Property 13: Squat needs both knees

*For any* generated knee-angle pair sequence, a gaja-vadivu rep is counted if and only if both knees went below `squat.bentDeg` and then both rose above `squat.straightDeg`. Counting is paused while any hip, knee or ankle is below the visibility threshold.

**Validates: Requirements 5.1, 5.3, 5.4**

### Property 14: Lunge needs exactly one bent knee

*For any* generated knee-angle pair sequence, an ashva-vadivu rep is counted with the side of the bent knee if exactly one knee went below `lunge.bentDeg` during the cycle, and is not counted if both did.

**Validates: Requirements 6.1, 6.4**

### Property 15: Leg swing rules and amplitude independence

*For any* generated hip-flexion and knee-angle sequence, a kalari-leg-swing rep is counted for the swinging side if the flexion went above `swing.forwardDeg` with the knee above `swing.straightLegDeg` throughout and then returned below `swing.restDeg`. It is not counted if the knee dropped below the straight-leg threshold, or if the support knee is below it. Raising the peak flexion (standing) or peak wrist height (seated, 18.9) above the threshold never changes the count.

**Validates: Requirements 7.1, 7.2, 7.3, 7.5, 18.8, 18.9**

### Property 16: Side-dodge direction and limit

*For any* torso-shift sequence, a side-dodge rep is counted when the absolute shift exceeds `dodge.shiftSwu` and then falls below `dodge.centreSwu`. The side is `left` when the shift was toward the left shoulder. Replacing any shift beyond `dodge.limitSwu` with the limit gives the same events. The seated variant uses the shoulder shift with the same rule.

**Validates: Requirements 8.1, 8.2, 8.4, 18.10, 27.2**

### Property 17: Position measures are invariant to scale, aspect and translation

*For any* frame, any Image_Size, any uniform scaling of the body about the image centre combined with an Image_Size change that keeps pixel geometry, and any translation applied to both the frame and the profile, the torso shift, shoulder shift, shoulder drop, hip rise, wrist distances and foot distances in Shoulder_Width_Units are unchanged (within tolerance). Shoulder width below the minimum makes them unavailable.

**Validates: Requirements 8.3, 10.2, 14.9, 18.15, 23.13, 26.3, 26.4, 26.5, 26.7**

### Property 18: Hold timer accounting

*For any* hold frame sequence, the Hold_Timer equals the sum over consecutive pairs of valid accepted frames of `min(dt, hold.maxFrameGapMs)`, every increase emits one `hold-progress` event with matching `holdMs` and `targetMs`, and the timer is unchanged by invalid spans no longer than the grace.

**Validates: Requirements 9.1, 9.2, 9.4, 9.11**

### Property 19: Hold completion

*For any* hold frame sequence, a `hold-complete` event is emitted exactly when the accumulated timer first reaches the target without an intervening `hold-broken`, at most once per started hold, and the game-supplied target is used when given. After `hold-complete` no `hold-progress` or `hold-broken` event is emitted until the next `startHold`. Across the generated cases at least one `hold-complete` is emitted.

**Validates: Requirements 9.3, 9.8, 9.12, 9.15, 23.7**

### Property 20: Hold break and restart

*For any* hold sequence containing an invalid span longer than the active grace, one `hold-broken` event is emitted, the timer is 0 afterwards, and a later valid run starts from 0 and can complete without any call from the game. A `hold-broken` event carries no severity or failure field.

**Validates: Requirements 9.5, 9.6, 9.7, 19.5, 23.6**

### Property 21: Invisible required landmarks invalidate the hold frame

*For any* hold frame and any required landmark below the visibility threshold, the frame is invalid for the Hold_Tracker.

**Validates: Requirements 9.10**

### Property 22: Entry tolerance is narrower than keep tolerance

*For any* pose evaluator and any pose that is valid under the entry tolerance, the pose is also valid under the keep tolerance, and a pose valid under the normal tolerance is valid under the supported tolerance when a Support_Aid is declared.

**Validates: Requirements 9.9, 13.5, 14.5, 19.3**

### Property 23: Pose shape validity per pose

*For any* generated pose built from the pose definition, the evaluator reports valid when every condition is inside its tolerance, and invalid when exactly one condition is moved outside its tolerance. This covers pranamasana (10.1), hasta-uttanasana (11.1, 11.2), standing-forward-bend (12.1, 12.3, 12.4, where knee angle and depth beyond the threshold never invalidate), virabhadrasana-ii (13.1) and the seated variants (for the forward bend, valid when both `hipFlexion` values exceed `forwardBend.minFlexionDeg`) (18.11 to 18.14).

**Validates: Requirements 10.1, 10.3, 11.1, 11.2, 12.1, 12.3, 12.4, 13.1, 18.11, 18.12, 18.13, 18.14**

### Property 24: Vrikshasana foot placement

*For any* generated standing pose, the shape is valid when the lifted ankle is within tolerance of the calf or inner-thigh segment, outside the knee-exclusion band, with the lifted knee in range, or when the kickstand conditions hold. The shape is invalid when the ankle height is within the knee-exclusion band, and a `foot-near-knee` guidance event is emitted. No `hold-complete` is ever emitted for a sequence in which any contributing frame had the foot in the band. Valid frames report the standing-leg side.

**Validates: Requirements 14.1, 14.2, 14.3, 14.7, 14.8, 14.10**

### Property 25: Mirror invariance and anatomical sides

*For any* generated frame sequence, replacing every Image_Landmark x with `1 - x` and negating every World_Landmark x, keeping landmark names, and mirroring the x of the supplied profile's torso centre and shoulder midpoint, produces the same events with the same Anatomical_Side labels. The generator keeps every value at least 1e-6 away from every threshold. Across the generated cases at least one event is emitted. Side labels are only `left` or `right`.

**Validates: Requirements 13.2, 14.4, 23.14, 27.1, 27.3, 27.4**

### Property 26: Guidance lifecycle

*For any* visibility and bounding-box sequence, a guidance event of each kind is emitted once after its condition has held for its delay, is not repeated before `framing.guidanceRepeatMs`, is repeated after it while the condition persists, and is followed by one `guidance-cleared` event when the condition ends. In seated mode the required set is the nose, shoulders, elbows and wrists, plus the hips only in frames where both hips are visible.

**Validates: Requirements 15.1, 15.2, 15.3, 15.4, 15.5, 15.6**

### Property 27: Guidance gates counting

*For any* sequence in which a `body-not-in-view`, `too-close` or `low-visibility` condition is active, no `rep-completed` event is emitted, the Hold_Timer does not increase, and `hold-broken` is emitted only after the grace has elapsed.

**Validates: Requirements 15.7**

### Property 28: Calibration produces a valid profile

*For any* generated neutral-stance sequence, calibration emits `calibration-complete` with a profile that passes `validateProfile`. Across the generated cases at least one profile is produced. Only frames with all required landmarks visible and no active guidance are used, movement larger than `calibration.stillnessSwu` restarts the duration, and too few frames before the timeout gives one `calibration-failed` event and no automatic retry. The profile survives a JSON round trip unchanged.

**Validates: Requirements 16.1, 16.2, 16.3, 16.6, 16.7, 16.9, 16.12, 23.16**

### Property 29: Calibrated thresholds are never deeper than defaults

*For any* valid profile, every applied straight threshold is at most its default, every applied resting threshold is at least its default, each applied value is within the clamp or equals its default, any pair closer than the hysteresis margin reverts to defaults, and distance thresholds are unchanged.

**Validates: Requirements 16.4, 16.5, 16.10, 16.11, 23.10**

### Property 30: Supplied profile validation

*For any* profile with a missing field, a non-finite number, a shoulder width below the minimum or a neutral angle outside 0 to 180, `setCalibrationProfile` returns `ok: false` naming that field and keeps the previous profile. *For any* valid profile, the detector behaves as if it had calibrated on it, and emits no `calibration-complete` event.

**Validates: Requirements 16.13, 16.14**

### Property 31: No events without a profile

*For any* frame sequence fed before any valid profile exists, no `rep-completed`, `hold-progress`, `hold-complete` or `hold-broken` event is emitted.

**Validates: Requirements 16.6, 26.6**

### Property 32: Configuration merge and validation

*For any* partial override with valid values, the detector accepts it and unspecified keys keep their defaults. *For any* override outside a key's range, or any enter/exit pair closer than the hysteresis margin, or entry tolerance wider than keep tolerance, construction throws `ConfigError` with `key` naming the offending key.

**Validates: Requirements 4.3, 9.9, 17.4, 17.5, 17.6, 23.12**

### Property 33: Seated moves ignore the lower body and keep event shapes

*For any* seated sequence and any perturbation of the lower-body landmarks (hips, knees, ankles, heels, foot indices), the events are unchanged, no `keep-feet-grounded` guidance is emitted, and event types and Move_Ids match the standing equivalents.

**Validates: Requirements 18.1, 18.2, 18.4, 18.6, 18.7, 18.16**

### Property 34: No-jump check

*For any* standing sequence of gaja-vadivu, ashva-vadivu, kalari-leg-swing or side-dodge in which the hip rise exceeds `safety.noJumpTolerance` during a cycle, a `keep-feet-grounded` guidance event is emitted and that cycle is not counted. The same sequence in seated mode emits no such event.

**Validates: Requirements 5.5, 6.5, 7.6, 8.5, 19.4**

### Property 35: Only gentle event kinds

*For any* generated run, every emitted event has one of the event types in `DetectorEvent`, none represents a failed, missed or low-quality rep, and event timestamps never decrease. Across the generated cases at least one event is emitted.

**Validates: Requirements 19.1, 19.5, 23.9**

### Property 36: Smoother stays within input range

*For any* generated input sequence with timestamps strictly increasing, every Smoother output lies between the minimum and maximum of the inputs received since the last reset, and a constant input converges to the constant. Unavailable samples leave the output unchanged, and after more than the grace of unavailability the next output equals the raw input.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5, 23.15**

### Property 37: Smoother matches a reference One Euro filter and uses timestamps

*For any* generated sequence of values and timestamps, the output equals an independent reference One Euro implementation within tolerance, and for a step input a larger time step gives an output at least as close to the new value.

**Validates: Requirements 3.1, 3.6**

### Property 38: Fixture round trip and idempotence

*For any* valid Fixture, `parseFixture(serializeFixture(f))` is equivalent to `f` within the documented rounding of 5 decimals for coordinates and 3 for timestamps, `serializeFixture(f)` called twice gives identical text, and `serializeFixture(parseFixture(serializeFixture(f)))` equals `serializeFixture(f)`. The text has exactly one line per frame, no line inside the frames list contains a space, tab or other whitespace, and the top-level keys appear in the fixed order. `parseFixture` also accepts the same Fixture written with any other JSON whitespace layout and returns an equivalent Fixture.

**Validates: Requirements 21.1, 21.2, 21.5, 21.6, 21.7, 23.8**

### Property 39: Fixture parser errors

*For any* text that is not valid JSON, any Fixture with a required field removed, any frame with a landmark count other than 33 or an invalid Image_Size, and any `neutralSegmentEnd` that is missing, not a whole number or outside 1 to the frame count, `parseFixture` returns an error that names the invalid field and does not throw.

**Validates: Requirements 21.3, 21.4, 21.9**

### Property 40: Recorder neutral marker

*For any* recording with a neutral period and a move period, the recorder's fixture builder sets `neutralSegmentEnd` to the number of frames up to and including the frame that produced the Calibration_Profile when the source is the camera, and to the number of held frames when the source is a video file. It contains no countdown frame and writes no name or image data. Replaying the first `neutralSegmentEnd` frames through a fresh detector yields a Calibration_Profile.

**Validates: Requirements 20.14, 20.15, 20.17, 20.24**

### Property 41: Calibration never reduces reps

*For any* valid profile and generated rep sequence, the rep count with calibrated thresholds is at least the rep count with default thresholds for the same sequence.

**Validates: Requirements 16.5, 16.10, 23.10**

### Property 42: Standing never satisfies vrikshasana

*For any* neutral frame of the committed fixtures (frames before `neutralSegmentEnd` of `gaja-vadivu-*.json` and `pranamasana-*.json`) and any frame in the first 3 s of the Vrikshasana clip fixture, for each tolerance set (normal and supported, entry and keep) and for each standing-leg side, the vrikshasana pose shape is invalid. It also holds for the kickstand variant, whose lift threshold is at least 0.10 Shoulder_Width_Units in every set. This is a table-driven example test over recorded frames (the input set is finite), not a generated property.

**Validates: Requirements 14.11, 14.12**

## Error Handling

| Situation | Behaviour |
|---|---|
| Frame has wrong landmark count, bad Image_Size or non-increasing timestamp | Discarded. No events, no state change (1.4, 1.5, 1.9). |
| Non-finite coordinate | The landmark is treated as invisible (1.6). |
| Joint angle zero-length arm | `angleAt` returns `undefined`. The measure is unavailable for that frame (2.4). |
| Shoulder width below minimum | Position measures unavailable for that frame (26.5). |
| No profile | No rep or hold events (26.6). Guidance and calibration events still work. |
| Calibration cannot complete before timeout | `calibration-failed` once. Defaults stay. The game decides about a retry (16.6). |
| Invalid supplied profile | `{ok: false, field, reason}`. Previous profile kept (16.14). |
| Invalid Threshold_Config | `ConfigError` with `key` at construction (17.5, 17.6). |
| `startHold` for a rep move or `setActiveMove` for a hold move | Throws `TypeError` (programmer error). |
| Invalid Fixture text | `parseFixture` returns `{ok: false, error}`. The test harness fails naming the file (21.3, 21.4, 22.10). |
| Camera permission denied | Adapter reports `camera-denied`. Recorder shows a message naming the denied permission (20.8, 25.10). |
| Recorder: `calibration-failed` during the neutral period | Recording stops, nothing is saved, message "Stand still with your whole body in view, then try again." (20.18). |
| Recorder: Stop pressed before the move period has a frame | Nothing is saved and an error is shown (20.16). |
| WASM or model fails to load | Adapter reports `model-load-failed` with the file name (25.11). GPU delegate failure retries once with CPU (25.15). |

The detector never logs, stores or sends landmarks (1.8).

## Testing Strategy

Property-based testing applies to the detector's pure logic: geometry, smoothing, state machines, calibration, configuration and the fixture serializer. It does not apply to the Pose_Adapter, the recorder page, the scaffold or the build, which use example, smoke and integration tests.

### Property-based tests

- Library: `fast-check` 4.11.0. No property-testing code is written from scratch.
- Each property above is one `fc.assert(fc.property(...))` test with `numRuns >= 100` and a fixed, logged seed (`seed` printed on failure) (23.11).
- Each test has a comment tag in this format: `Feature: move-detector, Property N: <title>`.
- Generators in `tests/generators/`:
  - `bodyPose(opts)` builds a 33-landmark frame from a skeleton description (joint angles, shoulder width, centre, Image_Size) so that tests control each measure exactly.
  - `repSequence(moveId, cycles, noise)` builds frame sequences from a known number of full cycles, partial excursions and gaps, and returns the expected cycle count.
  - `holdSequence(validSpans, invalidSpans)` builds hold frames with known timing.
  - `profile()` generates valid Calibration_Profiles. `invalidProfile()` corrupts one field.
  - `fixture()` generates valid Fixtures. `corruptedFixture()` breaks one field.
  - Values near a threshold are kept at least 1e-6 away from it (23.14).
- Properties 8, 19, 25 and 35 start from a profile passed directly under 16.13 and assert at least one event across the cases, so they cannot pass vacuously (23.3, 23.7, 23.9, 23.14).

### Unit and example tests

- Exact examples for each move's default thresholds (5.2, 13.3, 19.2), default hold targets and grace values (9.13, 9.14), the nine-move registry with no floor pose (18.3, 19.6), event shapes (6.2, 7.4, 15.8, 27.4) and unit documentation of every config key (17.8).
- Synthetic_Sequences for each of Rep_Counter, Hold_Tracker, Smoother and Framing_Checker (22.11).
- Recorder state logic (labels, refusal cases, prompts, countdown, calibration failure, auto-stop) with a fake adapter and generated frames (20.4 to 20.24). Cue scheduling is tested with a fake `AudioContextLike`, so no audio plays.
- Recorder regression test: generated still-then-moving frames (`tests/generators/bodyPose.ts`, whose default body fits the frame) are fed to `RecorderState`, then `serializeFixture`, `parseFixture` and the existing `replayFixture` in `tests/helpers/replayer.ts`. The replay must finish without a "no calibration profile" error (20.13 to 20.15, 22.12). This test would have failed under the old fixed 2000 ms neutral rule.
- Video file source, pure logic (`tests/recorder/videoSource.test.ts`, 20.34 to 20.39): `planVideoFrames` schedule length (`H` held plus the clip entries for the trimmed range), timestamps strictly increasing and equal to the offset formula, held entries all at the start media time, held frames identical in content (`heldPoseFrames`), trimming (start and end, default end, end clamped to the clip length with `clamped: true`), validation errors (negative, `NaN`, start not less than end, start beyond the clip, hold below the neutral minimum with the minimum in the message, zero clip entries), and the minimum at the default config (61 frames). Example tests suffice here, with a few `fast-check` cases on the timestamp invariants only if wanted. The DOM stepper (seeks, `seeked`, `requestVideoFrameCallback`) is checked by hand.
- Recorder file-mode test (`tests/recorder/recorderFileMode.test.ts`, 20.37, 20.39, 20.40): generated still-then-moving frames (`tests/generators/bodyPose.ts`) are shaped into held frames plus clip frames with `planVideoFrames` and `heldPoseFrames`, fed to `RecorderState` in file mode (no countdown, starts in neutral, no cue notifications), then `serializeFixture`, `parseFixture` and `replayFixture`, using the approach of `tests/recorder/recorderReplay.test.ts`. The replay finishes without a "no calibration profile" or `calibration-failed` error, `neutralSegmentEnd` equals the number of held frames `H` and the first move frame is the first clip frame, the Neutral_Segment alone yields a profile (a case where the profile appears before the last held frame covers the skipped trailing held frames), and timestamps in the Fixture are strictly increasing across the held/clip join. Further cases: held frames too few for calibration end the recording as `failed`, `finish()` auto-stops, `stop()` before any move frame saves nothing.
- Vrikshasana neutral-frame test (`tests/detector/vrikshasanaNeutral.test.ts`, 14.11, 14.12, Property 42): load the neutral frames of the four committed fixtures (`fixtures/poses/gaja-vadivu-*.json`, `pranamasana-*.json`) and the first 3 s of `vrikshasana-standing-complete-right-pexels-6967487.json`, and assert that the vrikshasana evaluator is never valid with each tolerance set (normal and supported, entry and keep) and either side. A second case asserts that `resolveConfig` rejects a kickstand keep lift below 0.10.
- Scaffold checks: pinned versions, `.gitignore` entries, scripts, `engines`, tsconfig `lib` (24, 25.19).

### Fixture acceptance tests

Each fixture in `fixtures/poses/` gets one acceptance test through the Fixture_Replayer (22.2 to 22.8). They are the only acceptance tests for the Move_Ids. Missing fixture categories are skipped with a message and never fail the run (22.5). Everything runs in Node with no webcam, browser or network (22.9).

### Static checks

- ESLint: import boundaries for `src/detector/`, `no-magic-numbers` outside `config.ts`, no network globals (`fetch`, `XMLHttpRequest`, `WebSocket`) and no storage globals in `src/detector/` (1.7, 1.8, 17.2).
- `tsc --noEmit -p src/detector/tsconfig.json` (no DOM lib) as part of `typecheck` (24.13).
- A build test asserts that `dist/` contains no `recorder` page (20.1, 20.2).

### Manual and integration checks

Camera, model loading, GPU fallback and CDN-free loading (Requirement 25) are verified by a manual run of the dev page and by checking the network panel for requests to the origin only.

## Open Issues and Interpretations

These are places where the requirements were hard to design or are inconsistent. The design picks the stated interpretation.

1. **Time without frames.** Requirements 4.9, 9.5, 15.1 and 16.6 depend on time passing, but the detector is frame-driven and the adapter emits nothing when nobody is detected (25.9). The design adds `tick(timestampMs)`. The game must call it, for example once per render frame.
2. **Units of shoulder width.** Aspect_Corrected_Space is in pixels, so a minimum shoulder width (16.14, 26.5) would depend on camera resolution. The design stores and compares shoulder width as a fraction of image height.
3. **Guidance repeat wording.** 15.5 says to emit "once" and also to repeat after an interval. The design emits at onset and again after `guidanceRepeatMs` while the condition continues.
4. **Rep-move grace.** Grace_Period is defined for holds (9.14) but 3.4 and 4.9 use a "Grace_Period for its move" for rep moves. The design adds `rep.graceMs`.
5. **Fixture fields.** 21.1 does not list the hold start options (support aid, side, target) or exact hold event counts, but 22.3 asserts exact counts and holds need a side to start. The design adds an optional `replay` block and count fields in `expected`. The recorder in 20.4 only labels `complete` or `broken`, so it fills default counts, and the developer edits others by hand.
6. **Sided holds.** 9.13 says the target applies "to each side separately". The detector cannot know the game's plan, so the game calls `startHold` once per side, or lets the first valid side lock.
7. **Hasta Uttanasana wrists.** 11.2 says the detector accepts wrists above shoulders "as part of" the shape. The design makes it a required condition alongside the angle tests.
8. **Rep cycle start.** 4.5 requires a full resting, move, resting cycle, but the first frame may already be in the move position. The design adds an Unarmed state that requires one rest-side sample before a cycle can start. The minimum duration (4.8) is measured from entering the move position, not from leaving rest.
9. **Calibration thresholds by side.** 16.5 speaks of "the neutral Joint_Angle of the same joint" while thresholds are shared by both sides. The design uses the less favourable side (smaller neutral for straight, larger for resting).
10. **Requirement numbering.** Requirement 24 lists criterion 14 between 5 and 6, and 13 after 7. The design treats them as one list and refers to them by number only.
11. **Pinned versions.** The versions in 24.3 were not re-verified against the registry, since the requirements are final. If `npm install` rejects any, the scaffold task should report it instead of changing the pins silently.
12. **Fixture text layout.** Requirements 21.1, 21.5 and 21.7 require JSON, a fixed precision and identical text for identical input, but say nothing about indentation. The design fixes a compact layout (one frame per line, no whitespace inside a frame) to keep files near 1 MB. No requirement text conflicts with it.
13. **Seated hips and world landmarks.** For seated angles that need hips (shoulder angle in hasta-uttanasana), the design falls back to image space with the image-vertical when hips are not visible, because World_Landmarks of a hidden hip are estimates.
14. **Recorder neutral period.** The first recorder ended the neutral period exactly `calibration.durationMs` (2000 ms) after the click. The calibrator needs at least `calibration.minFrames` (30) still frames spanning `calibration.durationMs` from its first accepted sample, restarts on movement, and the camera and model loaded inside that window, so replay found no profile. The design makes the detector decide: the neutral period ends on the frame that produces the profile. No threshold or detector logic changes. Tasks 3.8 and 3.11 are superseded on this point by tasks 3.12 to 3.17, and existing fixtures recorded under the old rule must be re-recorded.
15. **Pranamasana `palmsTogether`.** The first draft had entry 0.35 and keep 0.6. Checkpoint 6 tuned them to entry 0.6 and keep 0.8 (rationale under Pose evaluators). The value rests on the first four recordings of one body and must be re-checked when more bodies are recorded.
16. **Seated mode deferred.** The submission is standing only. Requirement 18 and the seated parts of Requirements 15, 16, 17 and 20 and the seated sections of this design are kept but not implemented (tasks 9 and 10 optional).
17. **Recorder fixture inputs for Phase 4.** The first recorder labelled only the Move_Id, Play_Mode, rep count and hold result. Phase 4 moves also need `replay.side`, `replay.supportAid`, `replay.targetMs`, per-side rep counts and guidance kinds, so the recorder sets them (20.25 to 20.33) and the Fixture type gains `expected.perSide` (21.10 to 21.12).
18. **Fixtures from stock clips.** The Phase 4 fixtures come from free stock clips (Pexels licence) and later from a dev capture in the game (a separate spec), not from a live session of the developer (20.34 to 20.42). Stock clips are typically not shot facing the camera at 2 m, and may have camera movement, cuts or a cropped body. The recorder cannot fix that. It can only reject a clip with no person on the first frame or no calibration. Fixtures from clips must therefore be checked by eye (the preview with landmarks, and the replay result) before they are committed, and a clip that fails framing is better replaced than tuned for. The thresholds in `config.ts` must not be tuned to the quirks of one clip.
