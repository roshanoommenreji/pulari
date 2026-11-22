/** MediaPipe Pose Landmarker indices (33 landmarks). Left and right are anatomical. */
export const LM = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export const LANDMARK_COUNT = 33;

export type LandmarkIndex = (typeof LM)[keyof typeof LM];

export const SHOULDERS: readonly LandmarkIndex[] = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER];
export const ELBOWS: readonly LandmarkIndex[] = [LM.LEFT_ELBOW, LM.RIGHT_ELBOW];
export const WRISTS: readonly LandmarkIndex[] = [LM.LEFT_WRIST, LM.RIGHT_WRIST];
export const HIPS: readonly LandmarkIndex[] = [LM.LEFT_HIP, LM.RIGHT_HIP];
export const KNEES: readonly LandmarkIndex[] = [LM.LEFT_KNEE, LM.RIGHT_KNEE];
export const ANKLES: readonly LandmarkIndex[] = [LM.LEFT_ANKLE, LM.RIGHT_ANKLE];
export const HEELS: readonly LandmarkIndex[] = [LM.LEFT_HEEL, LM.RIGHT_HEEL];
export const FOOT_INDICES: readonly LandmarkIndex[] = [
  LM.LEFT_FOOT_INDEX,
  LM.RIGHT_FOOT_INDEX,
];

/** Groups used for framing checks. */
export const LOWER_BODY_CORE: readonly LandmarkIndex[] = [...SHOULDERS, ...HIPS, ...KNEES, ...ANKLES];
export const UPPER_BODY: readonly LandmarkIndex[] = [LM.NOSE, ...SHOULDERS, ...ELBOWS, ...WRISTS];
export const UPPER_AND_KNEES: readonly LandmarkIndex[] = [...UPPER_BODY, ...HIPS, ...KNEES];
export const FULL_BODY: readonly LandmarkIndex[] = [...UPPER_AND_KNEES, ...ANKLES];
export const FULL_BODY_WITH_FEET: readonly LandmarkIndex[] = [...FULL_BODY, ...HEELS, ...FOOT_INDICES];
