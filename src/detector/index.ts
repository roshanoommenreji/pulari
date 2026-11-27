export type {
  CalibrationProfile,
  DetectorEvent,
  GuidanceKind,
  HoldMoveId,
  HoldStartOptions,
  JointName,
  Landmark,
  MoveId,
  PlayMode,
  PoseFrame,
  ProfileResult,
  RepMoveId,
  Side,
} from './types';

export {
  CONFIG_METADATA,
  CONFIG_PAIR_RULES,
  ConfigError,
  DEFAULT_THRESHOLDS,
  getConfigValue,
  resolveConfig,
} from './config';
export type {
  CalibrationThresholds,
  ConfigMetadata,
  ConfigUnit,
  DeepPartial,
  PairRule,
  ThresholdConfig,
  TolerancePair,
} from './config';

export {
  ANKLES,
  ELBOWS,
  FOOT_INDICES,
  FULL_BODY,
  FULL_BODY_WITH_FEET,
  HEELS,
  HIPS,
  KNEES,
  LANDMARK_COUNT,
  LM,
  LOWER_BODY_CORE,
  SHOULDERS,
  UPPER_AND_KNEES,
  UPPER_BODY,
  WRISTS,
} from './landmarks';
export type { LandmarkIndex } from './landmarks';

export {
  DEG_PER_RAD,
  add,
  angleAt,
  cross,
  distance,
  dot,
  length,
  scale,
  sub,
  toAspectCorrected,
  vec3,
} from './geometry';
export type { ImageSize, Vec2, Vec3 } from './geometry';

export { MS_PER_SECOND, OneEuroFilter, SignalSmoother } from './smoother';

export { sanitizeLandmark, validateFrame } from './frame';
export type { FrameCheck, FrameRejection } from './frame';

export { FramingChecker, requiredLandmarks } from './framing';
export type { ConditionKind, FramingInput, FramingKind, FramingTarget } from './framing';

export { Calibrator, applyCalibration, validateProfile } from './calibration';

export { emptyMeasurements, measureFrame } from './measure';
export type { ChestBand, FootPlacement, FootPlacements, Measurements, SideValues } from './measure';

export {
  COORDINATE_DECIMALS,
  FIXTURE_FORMAT_VERSION,
  MAX_NOTES_LENGTH,
  TIMESTAMP_DECIMALS,
  parseFixture,
  serializeFixture,
} from './fixture';
export type {
  Fixture,
  FixtureExpected,
  FixtureFrame,
  FixtureLandmark,
  FixtureParseError,
  FixtureParseResult,
  FixturePerSide,
  FixtureReplay,
} from './fixture';

export { RepCounter, RepMachine } from './repCounter';
export type {
  CrossDirection,
  RepChannelDef,
  RepCrossing,
  RepMoveDef,
  RepSample,
  RepState,
} from './repCounter';
export { GAJA_VADIVU_STANDING } from './moves/gajaVadivu';
export { isJumping } from './moves/noJump';
export { getRepMove } from './moves/repMoves';

export { HoldTracker } from './holdTracker';
export type { HoldState } from './holdTracker';
export { HOLD_EVALUATORS, supportedHoldMoves } from './moves/holdMoves';
export type {
  HoldEvaluation,
  HoldEvaluator,
  HoldEvaluatorRegistry,
  ToleranceSet,
} from './moves/holdMoves';
export { evaluatePranamasana } from './moves/pranamasana';
export { evaluateHastaUttanasana } from './moves/hastaUttanasana';

export { MoveDetector, SUPPORTED_MOVES } from './detector';
export type { PartialThresholdConfig } from './detector';
