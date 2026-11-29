/**
 * Threshold_Config for the move detector.
 *
 * This is the only file in `src/detector/` allowed to contain numeric literals.
 * Units: every angle is in degrees, every distance or position is in
 * Shoulder_Width_Units (SWU), every duration is in milliseconds. A fraction is
 * a unitless value from 0 to 1 (or as documented).
 *
 * Later phases append their groups here, with entries in `CONFIG_METADATA`
 * and rules in `CONFIG_PAIR_RULES`.
 */
import type { HoldMoveId } from './types';

/** An entry/keep tolerance pair. Entry is the narrower value used to start a hold, keep is used while holding. */
export interface TolerancePair {
  /** Tolerance used to enter the pose. */
  readonly entry: number;
  /** Tolerance used to stay in the pose. */
  readonly keep: number;
}

/** Visibility settings. */
export interface VisibilityThresholds {
  /** Landmarks with a Visibility_Score below this are treated as unavailable. Unit: fraction (0 to 1). */
  readonly min: number;
}

/** Geometry guards. */
export interface GeometryThresholds {
  /** Arms shorter than this give an undefined angle. Unit: Aspect_Corrected_Space length (fraction of image height). */
  readonly minArmLength: number;
  /** Smallest usable shoulder width. Unit: fraction of image height. */
  readonly minShoulderWidth: number;
}

/** One Euro filter settings. */
export interface SmoothingThresholds {
  /** Minimum cutoff frequency. Unit: Hz. */
  readonly minCutoff: number;
  /** Speed coefficient (beta). Unit: unitless. */
  readonly speedCoeff: number;
  /** Cutoff for the derivative filter. Unit: Hz. */
  readonly derivativeCutoff: number;
}

/** Hysteresis margins between enter and exit thresholds. */
export interface HysteresisThresholds {
  /** Smallest gap between an angle enter and exit threshold. Unit: degrees. */
  readonly marginDeg: number;
  /** Smallest gap between a distance enter and exit threshold. Unit: Shoulder_Width_Units. */
  readonly marginSwu: number;
}

/** Rep counter timing. */
export interface RepThresholds {
  /** A cycle shorter than this is not counted. Unit: milliseconds. */
  readonly minDurationMs: number;
  /** Time without an accepted frame after which the counter returns to rest. Unit: milliseconds. */
  readonly graceMs: number;
}

/** Gaja vadivu (squat) knee angles. */
export interface SquatThresholds {
  /** Both knee angles must fall below this. A partial bend. Unit: degrees. */
  readonly bentDeg: number;
  /** Both knee angles must rise above this to finish the rep. Unit: degrees. */
  readonly straightDeg: number;
}

/** Arm straightness. */
export interface ArmThresholds {
  /** An elbow angle above this counts as straight. Unit: degrees. */
  readonly straightDeg: number;
}

/** Hold tracker timing. */
export interface HoldThresholds {
  /** Grace for an invalid pose before the hold breaks. Unit: milliseconds. */
  readonly graceMs: number;
  /** Grace when a Support_Aid is declared. Unit: milliseconds. */
  readonly supportedGraceMs: number;
  /** Largest gap between frames that still earns hold time. Unit: milliseconds. */
  readonly maxFrameGapMs: number;
  /** Default Hold_Target for each hold move. Unit: milliseconds. */
  readonly targetMs: Readonly<Record<HoldMoveId, number>>;
}

/** Pranamasana pose tolerances. */
export interface PranamasanaThresholds {
  /**
   * Largest wrist-to-wrist distance. Unit: Shoulder_Width_Units.
   * Default entry 0.6, keep 0.8. A missed Pranamasana is worse for players than a rare
   * crossed-arms false hold. Tuned at checkpoint 6 from four fixtures of one body;
   * recheck with more bodies.
   */
  readonly palmsTogether: TolerancePair;
  /** Lowest allowed wrist position in the chest band, as a fraction of shoulder-to-hip distance. Unit: fraction. */
  readonly chestBandLo: TolerancePair;
  /** Highest allowed wrist position in the chest band, as a fraction of shoulder-to-hip distance. Unit: fraction. */
  readonly chestBandHi: TolerancePair;
  /** Smallest elbow angle. Unit: degrees. */
  readonly elbowMin: TolerancePair;
  /** Largest elbow angle. Unit: degrees. */
  readonly elbowMax: TolerancePair;
}

/** Ashva vadivu (lunge) knee angles. Each side is counted on its own knee. */
export interface LungeThresholds {
  /** The working knee angle must fall below this. Unit: degrees. */
  readonly bentDeg: number;
  /** The working knee angle must rise above this to finish the rep. Unit: degrees. */
  readonly straightDeg: number;
}

/** Gentle Kalari leg swing. Hip flexion is 0 when upright and grows as the thigh rises. */
export interface SwingThresholds {
  /** Hip flexion above this reaches the swing. A higher swing counts the same. Unit: degrees (hip flexion). */
  readonly forwardDeg: number;
  /** Hip flexion below this ends the swing. Unit: degrees (hip flexion). */
  readonly restDeg: number;
  /** Knee angle above this counts as a straight leg. Unit: degrees (knee angle). */
  readonly straightLegDeg: number;
}

/** Side dodge, measured on the torso shift. */
export interface DodgeThresholds {
  /** Torso shift above this starts a dodge. Unit: Shoulder_Width_Units. */
  readonly shiftSwu: number;
  /** Torso shift below this is back at the centre. Unit: Shoulder_Width_Units. */
  readonly centreSwu: number;
  /** Torso shift is clamped to this before it is compared. Unit: Shoulder_Width_Units. */
  readonly limitSwu: number;
}

/** Hasta Uttanasana pose tolerances. */
export interface HastaUttanasanaThresholds {
  /** Smallest shoulder angle (hip, shoulder, elbow) that counts as arms overhead. Unit: degrees. */
  readonly overheadDeg: TolerancePair;
}

/** Standing forward bend pose tolerances. */
export interface ForwardBendThresholds {
  /**
   * Smallest hip flexion (0 when upright). Bent knees are always accepted, so this is the only depth value.
   * Unit: degrees (hip flexion). Entry 70, keep 55 equals a raw hip angle below 110 and 125.
   */
  readonly minFlexionDeg: TolerancePair;
}

/** Virabhadrasana II tolerances that can differ when a Support_Aid is declared. */
export interface VirabhadraTolerances {
  /** Smallest front knee angle. Unit: degrees. */
  readonly frontKneeMin: TolerancePair;
  /** Largest front knee angle. A partial bend is enough. Unit: degrees. */
  readonly frontKneeMax: TolerancePair;
  /** Back knee angle above this counts as a straight leg. Unit: degrees. */
  readonly backLegStraightDeg: number;
  /** Largest wrist distance from its own shoulder height. Unit: Shoulder_Width_Units. */
  readonly armHorizontalTolSwu: TolerancePair;
  /** Smallest shoulder angle for abducted arms. Unit: degrees. */
  readonly abductMin: TolerancePair;
  /** Largest shoulder angle for abducted arms. Unit: degrees. */
  readonly abductMax: TolerancePair;
}

/** Virabhadrasana II pose tolerances, with the supported variant. */
export interface VirabhadraThresholds extends VirabhadraTolerances {
  /** Values used when a Support_Aid is declared. Never narrower than the normal values. */
  readonly supported: VirabhadraTolerances;
}

/** Vrikshasana kickstand alternative (heel resting against the standing ankle, toe on the floor). */
export interface KickstandTolerances {
  /** Largest distance from the lifted heel to the standing ankle. Unit: Shoulder_Width_Units. */
  readonly heelTolSwu: TolerancePair;
  /** Largest height difference between the lifted toe and the standing toe. Unit: Shoulder_Width_Units. */
  readonly toeTolSwu: TolerancePair;
  /**
   * Smallest height of the lifted heel above the standing heel. Unit: Shoulder_Width_Units.
   * Never below `KICKSTAND_LIFT_FLOOR_SWU`, so plain standing is not a kickstand (14.11, 14.12).
   */
  readonly liftSwu: TolerancePair;
}

/** Vrikshasana tolerances that can differ when a Support_Aid is declared. */
export interface VrikshasanaTolerances {
  /**
   * Largest distance from the lifted ankle to the standing calf or inner-thigh segment. Unit: Shoulder_Width_Units.
   * The ankle landmark sits at the joint centre while the standing-leg segment runs through the bone, so a
   * correct foot is 0.36 to 0.52 away (measured on the Pexels 6967487 clip). The defaults (normal 0.55 / 0.7,
   * supported 0.65 / 0.8) were tuned from one body: recheck them with more bodies.
   */
  readonly footTolSwu: TolerancePair;
  /** Smallest lifted knee angle. Unit: degrees. */
  readonly liftedKneeMin: TolerancePair;
  /** Largest lifted knee angle. Unit: degrees. */
  readonly liftedKneeMax: TolerancePair;
  /** The kickstand alternative. */
  readonly kickstand: KickstandTolerances;
}

/** Vrikshasana pose tolerances, with the supported variant. */
export interface VrikshasanaThresholds extends VrikshasanaTolerances {
  /**
   * Knee-exclusion band. A lifted ankle whose height is within this distance of the standing knee is
   * invalid. Entry is the wider band. The supported variant never narrows it, so it has no supported value.
   * Unit: Shoulder_Width_Units.
   */
  readonly kneeBandSwu: TolerancePair;
  /** Values used when a Support_Aid is declared. Never narrower than the normal values. */
  readonly supported: VrikshasanaTolerances;
}

/** Framing guidance. */
export interface FramingThresholds {
  /** Fraction of required landmarks that must be in view. Unit: fraction. */
  readonly inViewMinFraction: number;
  /** Body extent above which the player is too close. Unit: fraction of image height (standing and seated). */
  readonly tooCloseFraction: { readonly standing: number; readonly seated: number };
  /** Mean visibility of required landmarks below which `low-visibility` is raised. Unit: fraction. */
  readonly lowVisibilityMean: number;
  /** Time a condition must persist before guidance is emitted. Unit: milliseconds. */
  readonly guidanceDelayMs: number;
  /** Interval between repeated guidance events. Unit: milliseconds. */
  readonly guidanceRepeatMs: number;
}

/** Safety checks. */
export interface SafetyThresholds {
  /** Hip rise above which a frame counts as a jump. Unit: Shoulder_Width_Units. */
  readonly noJumpTolerance: number;
}

/** Calibration window settings (Requirement 16). */
export interface CalibrationThresholds {
  /** Length of the calibration window the player stands or sits still for. Unit: milliseconds. */
  readonly durationMs: number;
  /** Minimum number of accepted frames in the window. Unit: frames. */
  readonly minFrames: number;
  /** Time after `startCalibration` at which calibration fails. Unit: milliseconds. */
  readonly timeoutMs: number;
  /** Largest shoulder-midpoint movement from the anchor before the window restarts. Unit: Shoulder_Width_Units. */
  readonly stillnessSwu: number;
  /** Margin added to or taken from the neutral angle when relaxing a threshold. Unit: degrees. */
  readonly angleMarginDeg: number;
  /** Lower clamp for a calibrated angle threshold. Unit: degrees. */
  readonly minAngleDeg: number;
  /** Upper clamp for a calibrated angle threshold. Unit: degrees. */
  readonly maxAngleDeg: number;
}

/** Full detector configuration. Later phases add groups here. */
export interface ThresholdConfig {
  readonly visibility: VisibilityThresholds;
  readonly geometry: GeometryThresholds;
  readonly smoothing: SmoothingThresholds;
  readonly hysteresis: HysteresisThresholds;
  readonly rep: RepThresholds;
  readonly squat: SquatThresholds;
  readonly lunge: LungeThresholds;
  readonly swing: SwingThresholds;
  readonly dodge: DodgeThresholds;
  readonly arm: ArmThresholds;
  readonly hold: HoldThresholds;
  readonly pranamasana: PranamasanaThresholds;
  readonly hastaUttanasana: HastaUttanasanaThresholds;
  readonly forwardBend: ForwardBendThresholds;
  readonly virabhadra: VirabhadraThresholds;
  readonly vrikshasana: VrikshasanaThresholds;
  readonly framing: FramingThresholds;
  readonly safety: SafetyThresholds;
  readonly calibration: CalibrationThresholds;
}

/** Recursive partial used for overrides. */
export type DeepPartial<T> = {
  readonly [K in keyof T]?: T[K] extends number ? number : DeepPartial<T[K]>;
};

const HOLD_TARGET_DEFAULT_MS = 10000;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

const DEFAULTS: ThresholdConfig = {
  visibility: { min: 0.5 },
  geometry: { minArmLength: 1e-6, minShoulderWidth: 0.05 },
  smoothing: { minCutoff: 1.0, speedCoeff: 0.05, derivativeCutoff: 1.0 },
  hysteresis: { marginDeg: 10, marginSwu: 0.08 },
  rep: { minDurationMs: 400, graceMs: 800 },
  squat: { bentDeg: 135, straightDeg: 160 },
  lunge: { bentDeg: 130, straightDeg: 160 },
  swing: { forwardDeg: 30, restDeg: 15, straightLegDeg: 160 },
  dodge: { shiftSwu: 0.5, centreSwu: 0.2, limitSwu: 1.2 },
  arm: { straightDeg: 150 },
  hold: {
    graceMs: 800,
    supportedGraceMs: 1500,
    maxFrameGapMs: 200,
    targetMs: {
      pranamasana: HOLD_TARGET_DEFAULT_MS,
      'hasta-uttanasana': HOLD_TARGET_DEFAULT_MS,
      'standing-forward-bend': HOLD_TARGET_DEFAULT_MS,
      'virabhadrasana-ii': HOLD_TARGET_DEFAULT_MS,
      vrikshasana: HOLD_TARGET_DEFAULT_MS,
    },
  },
  pranamasana: {
    palmsTogether: { entry: 0.6, keep: 0.8 },
    chestBandLo: { entry: 0.1, keep: 0 },
    chestBandHi: { entry: 0.5, keep: 0.65 },
    elbowMin: { entry: 30, keep: 20 },
    elbowMax: { entry: 110, keep: 130 },
  },
  hastaUttanasana: { overheadDeg: { entry: 130, keep: 115 } },
  forwardBend: { minFlexionDeg: { entry: 70, keep: 55 } },
  virabhadra: {
    frontKneeMin: { entry: 100, keep: 90 },
    frontKneeMax: { entry: 135, keep: 145 },
    backLegStraightDeg: 160,
    armHorizontalTolSwu: { entry: 0.25, keep: 0.4 },
    abductMin: { entry: 70, keep: 60 },
    abductMax: { entry: 120, keep: 130 },
    supported: {
      frontKneeMin: { entry: 90, keep: 80 },
      frontKneeMax: { entry: 140, keep: 145 },
      backLegStraightDeg: 155,
      armHorizontalTolSwu: { entry: 0.35, keep: 0.5 },
      abductMin: { entry: 60, keep: 50 },
      abductMax: { entry: 130, keep: 140 },
    },
  },
  vrikshasana: {
    footTolSwu: { entry: 0.55, keep: 0.7 },
    kneeBandSwu: { entry: 0.25, keep: 0.2 },
    liftedKneeMin: { entry: 30, keep: 20 },
    liftedKneeMax: { entry: 130, keep: 145 },
    kickstand: {
      heelTolSwu: { entry: 0.3, keep: 0.45 },
      toeTolSwu: { entry: 0.2, keep: 0.3 },
      liftSwu: { entry: 0.15, keep: 0.1 },
    },
    supported: {
      footTolSwu: { entry: 0.65, keep: 0.8 },
      liftedKneeMin: { entry: 20, keep: 10 },
      // Keep 155 let a nearly straight standing leg (knee 149 to 152 degrees in the neutral frames of
      // pranamasana-standing-complete) pass with the foot beside the other calf. 145 is the narrowest
      // value the "supported is never narrower than normal" rule allows (normal keep is 145).
      liftedKneeMax: { entry: 145, keep: 145 },
      kickstand: {
        heelTolSwu: { entry: 0.4, keep: 0.55 },
        toeTolSwu: { entry: 0.3, keep: 0.4 },
        liftSwu: { entry: 0.12, keep: 0.1 },
      },
    },
  },
  framing: {
    inViewMinFraction: 0.8,
    tooCloseFraction: { standing: 0.95, seated: 0.95 },
    lowVisibilityMean: 0.6,
    guidanceDelayMs: 700,
    guidanceRepeatMs: 5000,
  },
  safety: { noJumpTolerance: 0.25 },
  calibration: {
    durationMs: 2000,
    minFrames: 30,
    timeoutMs: 8000,
    stillnessSwu: 0.15,
    angleMarginDeg: 5,
    minAngleDeg: 90,
    maxAngleDeg: 175,
  },
};

export const DEFAULT_THRESHOLDS: ThresholdConfig = deepFreeze(DEFAULTS);

/** Unit of a configuration value. `swu` is Shoulder_Width_Units. */
export type ConfigUnit = 'deg' | 'swu' | 'ms' | 'fraction' | 'count';

/** Range entry for one numeric key. `path` is dotted, for example `squat.bentDeg`. */
export interface ConfigMetadata {
  readonly path: string;
  readonly unit: ConfigUnit;
  /** Smallest valid value, inclusive. */
  readonly min: number;
  /** Largest valid value, inclusive. */
  readonly max: number;
}

const MAX_MS = 600000;
const MAX_DEG = 180;
const MAX_SWU = 5;

/**
 * Smallest allowed kickstand lift threshold, in Shoulder_Width_Units. Standing frames of the committed
 * fixtures and the first 3 s of the Pexels 6967487 clip show a heel-lift noise of up to 0.071, so 0.10
 * keeps a margin of 0.029 above it (14.11, 14.12).
 */
export const KICKSTAND_LIFT_FLOOR_SWU = 0.1;

function meta(path: string, unit: ConfigUnit, min: number, max: number): ConfigMetadata {
  return { path, unit, min, max };
}

function pairMeta(path: string, unit: ConfigUnit, min: number, max: number): ConfigMetadata[] {
  return [meta(`${path}.entry`, unit, min, max), meta(`${path}.keep`, unit, min, max)];
}

/** Path prefixes of a tolerance set: the normal values and the supported variant. */
const VIRABHADRA_PREFIXES = ['virabhadra', 'virabhadra.supported'] as const;
const VRIKSHASANA_PREFIXES = ['vrikshasana', 'vrikshasana.supported'] as const;

const HOLD_MOVES: readonly HoldMoveId[] = Object.keys(DEFAULTS.hold.targetMs) as HoldMoveId[];

/** Valid range for every numeric key in the configuration. Property tests generate overrides from this table. */
export const CONFIG_METADATA: readonly ConfigMetadata[] = Object.freeze([
  meta('visibility.min', 'fraction', 0, 1),
  meta('geometry.minArmLength', 'fraction', 1e-9, 0.1),
  meta('geometry.minShoulderWidth', 'fraction', 0.001, 0.5),
  meta('smoothing.minCutoff', 'count', 0.01, 100),
  meta('smoothing.speedCoeff', 'count', 0, 10),
  meta('smoothing.derivativeCutoff', 'count', 0.01, 100),
  meta('hysteresis.marginDeg', 'deg', 0, 45),
  meta('hysteresis.marginSwu', 'swu', 0, 1),
  meta('rep.minDurationMs', 'ms', 0, 5000),
  meta('rep.graceMs', 'ms', 100, 10000),
  meta('squat.bentDeg', 'deg', 60, MAX_DEG),
  meta('squat.straightDeg', 'deg', 60, MAX_DEG),
  meta('lunge.bentDeg', 'deg', 60, MAX_DEG),
  meta('lunge.straightDeg', 'deg', 60, MAX_DEG),
  meta('swing.forwardDeg', 'deg', 0, MAX_DEG),
  meta('swing.restDeg', 'deg', 0, MAX_DEG),
  meta('swing.straightLegDeg', 'deg', 60, MAX_DEG),
  meta('dodge.shiftSwu', 'swu', 0, MAX_SWU),
  meta('dodge.centreSwu', 'swu', 0, MAX_SWU),
  meta('dodge.limitSwu', 'swu', 0, MAX_SWU),
  meta('arm.straightDeg', 'deg', 90, MAX_DEG),
  meta('hold.graceMs', 'ms', 0, 10000),
  meta('hold.supportedGraceMs', 'ms', 0, 10000),
  meta('hold.maxFrameGapMs', 'ms', 1, 2000),
  ...HOLD_MOVES.map((id) => meta(`hold.targetMs.${id}`, 'ms', 1000, MAX_MS)),
  ...pairMeta('pranamasana.palmsTogether', 'swu', 0, MAX_SWU),
  ...pairMeta('pranamasana.chestBandLo', 'fraction', -1, 2),
  ...pairMeta('pranamasana.chestBandHi', 'fraction', -1, 2),
  ...pairMeta('pranamasana.elbowMin', 'deg', 0, MAX_DEG),
  ...pairMeta('pranamasana.elbowMax', 'deg', 0, MAX_DEG),
  ...pairMeta('hastaUttanasana.overheadDeg', 'deg', 0, MAX_DEG),
  ...pairMeta('forwardBend.minFlexionDeg', 'deg', 0, MAX_DEG),
  ...VIRABHADRA_PREFIXES.flatMap((p) => [
    ...pairMeta(`${p}.frontKneeMin`, 'deg', 0, MAX_DEG),
    ...pairMeta(`${p}.frontKneeMax`, 'deg', 0, MAX_DEG),
    meta(`${p}.backLegStraightDeg`, 'deg', 60, MAX_DEG),
    ...pairMeta(`${p}.armHorizontalTolSwu`, 'swu', 0, MAX_SWU),
    ...pairMeta(`${p}.abductMin`, 'deg', 0, MAX_DEG),
    ...pairMeta(`${p}.abductMax`, 'deg', 0, MAX_DEG),
  ]),
  ...pairMeta('vrikshasana.kneeBandSwu', 'swu', 0, MAX_SWU),
  ...VRIKSHASANA_PREFIXES.flatMap((p) => [
    ...pairMeta(`${p}.footTolSwu`, 'swu', 0, MAX_SWU),
    ...pairMeta(`${p}.liftedKneeMin`, 'deg', 0, MAX_DEG),
    ...pairMeta(`${p}.liftedKneeMax`, 'deg', 0, MAX_DEG),
    ...pairMeta(`${p}.kickstand.heelTolSwu`, 'swu', 0, MAX_SWU),
    ...pairMeta(`${p}.kickstand.toeTolSwu`, 'swu', 0, MAX_SWU),
    // The keep value has an absolute floor, so plain standing never satisfies the kickstand (14.11, 14.12).
    // Entry is never below keep (entryKeep rule), so the floor holds for both.
    meta(`${p}.kickstand.liftSwu.entry`, 'swu', KICKSTAND_LIFT_FLOOR_SWU, MAX_SWU),
    meta(`${p}.kickstand.liftSwu.keep`, 'swu', KICKSTAND_LIFT_FLOOR_SWU, MAX_SWU),
  ]),
  meta('framing.inViewMinFraction', 'fraction', 0, 1),
  meta('framing.tooCloseFraction.standing', 'fraction', 0, 1),
  meta('framing.tooCloseFraction.seated', 'fraction', 0, 1),
  meta('framing.lowVisibilityMean', 'fraction', 0, 1),
  meta('framing.guidanceDelayMs', 'ms', 0, 10000),
  meta('framing.guidanceRepeatMs', 'ms', 0, MAX_MS),
  meta('safety.noJumpTolerance', 'swu', 0, MAX_SWU),
  meta('calibration.durationMs', 'ms', 100, 30000),
  meta('calibration.minFrames', 'count', 1, 1000),
  meta('calibration.timeoutMs', 'ms', 100, MAX_MS),
  meta('calibration.stillnessSwu', 'swu', 0, MAX_SWU),
  meta('calibration.angleMarginDeg', 'deg', 0, 45),
  meta('calibration.minAngleDeg', 'deg', 0, MAX_DEG),
  meta('calibration.maxAngleDeg', 'deg', 0, MAX_DEG),
]);

/**
 * Relationship between keys that must hold after merging.
 * - `margin`: `high - low >= margin` (enter and exit are separated by the hysteresis margin).
 * - `order`: `low <= high`.
 * - `entryKeep`: entry is narrower than keep. `max` keys (an upper limit) need entry <= keep, `min` keys (a lower limit) need entry >= keep.
 * - `supported`: the supported value is not narrower than the normal value, with the same direction rule as `entryKeep`.
 */
export type PairRule =
  | { readonly kind: 'margin'; readonly low: string; readonly high: string; readonly margin: string }
  | { readonly kind: 'order'; readonly low: string; readonly high: string }
  | { readonly kind: 'entryKeep'; readonly entry: string; readonly keep: string; readonly limit: 'min' | 'max' }
  | { readonly kind: 'supported'; readonly normal: string; readonly supported: string; readonly limit: 'min' | 'max' };

function entryKeepRule(path: string, limit: 'min' | 'max'): PairRule {
  return { kind: 'entryKeep', entry: `${path}.entry`, keep: `${path}.keep`, limit };
}

function supportedRule(path: string, supportedPath: string, limit: 'min' | 'max'): PairRule[] {
  return (['entry', 'keep'] as const).map(
    (k): PairRule => ({ kind: 'supported', normal: `${path}.${k}`, supported: `${supportedPath}.${k}`, limit }),
  );
}

/** Rules for the tolerances of one Virabhadrasana II set (normal or supported). */
function virabhadraRules(p: string): PairRule[] {
  return [
    entryKeepRule(`${p}.frontKneeMin`, 'min'),
    entryKeepRule(`${p}.frontKneeMax`, 'max'),
    entryKeepRule(`${p}.armHorizontalTolSwu`, 'max'),
    entryKeepRule(`${p}.abductMin`, 'min'),
    entryKeepRule(`${p}.abductMax`, 'max'),
    { kind: 'order', low: `${p}.frontKneeMin.keep`, high: `${p}.frontKneeMax.keep` },
    { kind: 'order', low: `${p}.frontKneeMin.entry`, high: `${p}.frontKneeMax.entry` },
    { kind: 'order', low: `${p}.abductMin.keep`, high: `${p}.abductMax.keep` },
    { kind: 'order', low: `${p}.abductMin.entry`, high: `${p}.abductMax.entry` },
    { kind: 'margin', low: `${p}.frontKneeMax.keep`, high: `${p}.backLegStraightDeg`, margin: 'hysteresis.marginDeg' },
  ];
}

/** Rules for the tolerances of one Vrikshasana set (normal or supported). */
function vrikshasanaRules(p: string): PairRule[] {
  return [
    entryKeepRule(`${p}.footTolSwu`, 'max'),
    entryKeepRule(`${p}.liftedKneeMin`, 'min'),
    entryKeepRule(`${p}.liftedKneeMax`, 'max'),
    entryKeepRule(`${p}.kickstand.heelTolSwu`, 'max'),
    entryKeepRule(`${p}.kickstand.toeTolSwu`, 'max'),
    entryKeepRule(`${p}.kickstand.liftSwu`, 'min'),
    { kind: 'order', low: `${p}.liftedKneeMin.keep`, high: `${p}.liftedKneeMax.keep` },
    { kind: 'order', low: `${p}.liftedKneeMin.entry`, high: `${p}.liftedKneeMax.entry` },
  ];
}

/** Pair rules for the keys above. Later phases append their rules. */
export const CONFIG_PAIR_RULES: readonly PairRule[] = Object.freeze([
  { kind: 'margin', low: 'squat.bentDeg', high: 'squat.straightDeg', margin: 'hysteresis.marginDeg' },
  { kind: 'margin', low: 'lunge.bentDeg', high: 'lunge.straightDeg', margin: 'hysteresis.marginDeg' },
  { kind: 'margin', low: 'swing.restDeg', high: 'swing.forwardDeg', margin: 'hysteresis.marginDeg' },
  { kind: 'margin', low: 'dodge.centreSwu', high: 'dodge.shiftSwu', margin: 'hysteresis.marginSwu' },
  { kind: 'order', low: 'dodge.shiftSwu', high: 'dodge.limitSwu' },
  entryKeepRule('hastaUttanasana.overheadDeg', 'min'),
  entryKeepRule('forwardBend.minFlexionDeg', 'min'),
  entryKeepRule('vrikshasana.kneeBandSwu', 'min'),
  ...virabhadraRules('virabhadra'),
  ...virabhadraRules('virabhadra.supported'),
  ...supportedRule('virabhadra.frontKneeMin', 'virabhadra.supported.frontKneeMin', 'min'),
  ...supportedRule('virabhadra.frontKneeMax', 'virabhadra.supported.frontKneeMax', 'max'),
  ...supportedRule('virabhadra.armHorizontalTolSwu', 'virabhadra.supported.armHorizontalTolSwu', 'max'),
  ...supportedRule('virabhadra.abductMin', 'virabhadra.supported.abductMin', 'min'),
  ...supportedRule('virabhadra.abductMax', 'virabhadra.supported.abductMax', 'max'),
  { kind: 'supported', normal: 'virabhadra.backLegStraightDeg', supported: 'virabhadra.supported.backLegStraightDeg', limit: 'min' },
  ...vrikshasanaRules('vrikshasana'),
  ...vrikshasanaRules('vrikshasana.supported'),
  ...supportedRule('vrikshasana.footTolSwu', 'vrikshasana.supported.footTolSwu', 'max'),
  ...supportedRule('vrikshasana.liftedKneeMin', 'vrikshasana.supported.liftedKneeMin', 'min'),
  ...supportedRule('vrikshasana.liftedKneeMax', 'vrikshasana.supported.liftedKneeMax', 'max'),
  ...supportedRule('vrikshasana.kickstand.heelTolSwu', 'vrikshasana.supported.kickstand.heelTolSwu', 'max'),
  ...supportedRule('vrikshasana.kickstand.toeTolSwu', 'vrikshasana.supported.kickstand.toeTolSwu', 'max'),
  ...supportedRule('vrikshasana.kickstand.liftSwu', 'vrikshasana.supported.kickstand.liftSwu', 'min'),
  { kind: 'supported', normal: 'hold.graceMs', supported: 'hold.supportedGraceMs', limit: 'max' },
  { kind: 'order', low: 'calibration.minAngleDeg', high: 'calibration.maxAngleDeg' },
  entryKeepRule('pranamasana.palmsTogether', 'max'),
  entryKeepRule('pranamasana.chestBandLo', 'min'),
  entryKeepRule('pranamasana.chestBandHi', 'max'),
  entryKeepRule('pranamasana.elbowMin', 'min'),
  entryKeepRule('pranamasana.elbowMax', 'max'),
  { kind: 'order', low: 'pranamasana.chestBandLo.keep', high: 'pranamasana.chestBandHi.keep' },
  { kind: 'order', low: 'pranamasana.chestBandLo.entry', high: 'pranamasana.chestBandHi.entry' },
  { kind: 'order', low: 'pranamasana.elbowMin.keep', high: 'pranamasana.elbowMax.keep' },
  { kind: 'order', low: 'pranamasana.elbowMin.entry', high: 'pranamasana.elbowMax.entry' },
] as const satisfies readonly PairRule[]);

/** Thrown for an invalid override. `key` is the dotted path of the offending key. */
export class ConfigError extends Error {
  readonly key: string;

  constructor(key: string, message: string) {
    super(`Invalid threshold config at "${key}": ${message}`);
    this.name = 'ConfigError';
    this.key = key;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeInto(base: unknown, override: unknown, path: string): unknown {
  if (override === undefined) return base;
  if (isPlainObject(base)) {
    if (!isPlainObject(override)) throw new ConfigError(path, 'expected an object');
    const out: Record<string, unknown> = { ...base };
    for (const key of Object.keys(override)) {
      const child = path === '' ? key : `${path}.${key}`;
      if (!Object.hasOwn(base, key)) throw new ConfigError(child, 'unknown key');
      out[key] = mergeInto(base[key], override[key], child);
    }
    return out;
  }
  if (typeof override !== 'number' || !Number.isFinite(override)) {
    throw new ConfigError(path, 'expected a finite number');
  }
  return override;
}

/** Reads a dotted path from a configuration object. */
export function getConfigValue(config: unknown, path: string): number {
  let node: unknown = config;
  for (const part of path.split('.')) {
    if (!isPlainObject(node)) throw new ConfigError(path, 'missing key');
    node = node[part];
  }
  if (typeof node !== 'number') throw new ConfigError(path, 'missing key');
  return node;
}

function checkRule(config: unknown, rule: PairRule): void {
  switch (rule.kind) {
    case 'margin': {
      const low = getConfigValue(config, rule.low);
      const high = getConfigValue(config, rule.high);
      const margin = getConfigValue(config, rule.margin);
      if (high - low < margin) {
        throw new ConfigError(rule.high, `must be at least ${margin} above ${rule.low} (hysteresis margin)`);
      }
      return;
    }
    case 'order': {
      if (getConfigValue(config, rule.low) > getConfigValue(config, rule.high)) {
        throw new ConfigError(rule.low, `must not be above ${rule.high}`);
      }
      return;
    }
    case 'entryKeep': {
      const entry = getConfigValue(config, rule.entry);
      const keep = getConfigValue(config, rule.keep);
      const ok = rule.limit === 'max' ? entry <= keep : entry >= keep;
      if (!ok) throw new ConfigError(rule.entry, `entry must be narrower than ${rule.keep}`);
      return;
    }
    case 'supported': {
      const normal = getConfigValue(config, rule.normal);
      const supported = getConfigValue(config, rule.supported);
      const ok = rule.limit === 'max' ? supported >= normal : supported <= normal;
      if (!ok) throw new ConfigError(rule.supported, `must not be narrower than ${rule.normal}`);
      return;
    }
  }
}

/**
 * Deep-merges `overrides` onto `DEFAULT_THRESHOLDS`, then validates ranges and pair rules.
 * Throws `ConfigError` with the dotted `key` of the first invalid value.
 */
export function resolveConfig(overrides: DeepPartial<ThresholdConfig> = {}): ThresholdConfig {
  const merged = mergeInto(DEFAULT_THRESHOLDS, overrides, '') as ThresholdConfig;
  for (const m of CONFIG_METADATA) {
    const value = getConfigValue(merged, m.path);
    if (!Number.isFinite(value) || value < m.min || value > m.max) {
      throw new ConfigError(m.path, `${value} is outside ${m.min} to ${m.max} (${m.unit})`);
    }
  }
  for (const rule of CONFIG_PAIR_RULES) checkRule(merged, rule);
  return deepFreeze(merged);
}
