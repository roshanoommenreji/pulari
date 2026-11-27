import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Calibrator, validateProfile } from '../../src/detector/calibration';
import { DEFAULT_THRESHOLDS } from '../../src/detector/config';
import { LM } from '../../src/detector/landmarks';
import type { LandmarkIndex } from '../../src/detector/landmarks';
import { emptyMeasurements, measureFrame } from '../../src/detector/measure';
import type { FootPlacement } from '../../src/detector/measure';
import type { CalibrationProfile, PoseFrame } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

const CONFIG = DEFAULT_THRESHOLDS;
const SHOULDER_WIDTH = 0.12;
const IMAGE = { width: 640, height: 480 };
const PRECISION = 6;
const DEG_TO_RAD = Math.PI / 180;
const RIGHT_ANGLE = 90;
const OVERHEAD = 180;

function pose(overrides: Parameters<typeof buildBodyPose>[0] = {}): PoseFrame {
  return buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE, ...overrides });
}

/** Returns a copy of the frame with image landmark `index` replaced. Positions are normalised. */
function place(frame: PoseFrame, index: LandmarkIndex, at: Partial<{ x: number; y: number; visibility: number }>): PoseFrame {
  return { ...frame, image: frame.image.map((l, i) => (i === index ? { ...l, ...at } : l)) };
}

/** Offsets a landmark by `swuX`, `swuY` shoulder widths (x to the player's left, y downward). */
function nudge(frame: PoseFrame, index: LandmarkIndex, swuX: number, swuY: number): PoseFrame {
  const lm = frame.image[index]!;
  const aspect = frame.imageSize.width / frame.imageSize.height;
  return place(frame, index, { x: lm.x + (swuX * SHOULDER_WIDTH) / aspect, y: lm.y + swuY * SHOULDER_WIDTH });
}

/** Puts the knee `swu` shoulder widths from the hip, thigh rotated `deg` degrees from straight down toward the player's left. */
function withThigh(frame: PoseFrame, hip: LandmarkIndex, knee: LandmarkIndex, deg: number, swu = 1.6): PoseFrame {
  const h = frame.image[hip]!;
  const aspect = frame.imageSize.width / frame.imageSize.height;
  const r = deg * DEG_TO_RAD;
  return place(frame, knee, {
    x: h.x + (Math.sin(r) * swu * SHOULDER_WIDTH) / aspect,
    y: h.y + Math.cos(r) * swu * SHOULDER_WIDTH,
  });
}

/** Moves the hip directly below its shoulder, so the trunk is exactly vertical. */
function withVerticalTrunk(frame: PoseFrame): PoseFrame {
  let f = frame;
  f = place(f, LM.LEFT_HIP, { x: f.image[LM.LEFT_SHOULDER]!.x });
  f = place(f, LM.RIGHT_HIP, { x: f.image[LM.RIGHT_SHOULDER]!.x });
  return f;
}

const PROFILE: CalibrationProfile = {
  torsoCentre: { x: 0.5, y: 0.45 },
  shoulderMidpoint: { x: 0.5, y: 0.35 },
  shoulderWidth: SHOULDER_WIDTH,
  hipHeight: 0.45 + 0.7 * SHOULDER_WIDTH,
  neutralAngles: {},
};

describe('emptyMeasurements', () => {
  it('has every measure unavailable', () => {
    const m = emptyMeasurements();
    expect(m.positionsAvailable).toBe(false);
    expect(m.hipFlexionLeft).toBeUndefined();
    expect(m.footPlacement.left.calfDistance).toBeUndefined();
    expect(m.wristHeight).toEqual({ left: undefined, right: undefined });
  });
});

describe('hipFlexion', () => {
  it('is 0 with the thigh in line with a vertical trunk (upright)', () => {
    const f = withThigh(withThigh(withVerticalTrunk(pose()), LM.LEFT_HIP, LM.LEFT_KNEE, 0), LM.RIGHT_HIP, LM.RIGHT_KNEE, 0);
    const m = measureFrame(f, CONFIG);
    expect(m.hipFlexionLeft).toBeCloseTo(0, PRECISION);
    expect(m.hipFlexionRight).toBeCloseTo(0, PRECISION);
  });

  it('equals the thigh angle from the trunk, on both sides, for any rotation', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 120, noNaN: true }), (deg) => {
        const base = withVerticalTrunk(pose());
        // The left thigh swings toward the player's right (negative), the right thigh toward the left, so both go inward.
        const f = withThigh(withThigh(base, LM.LEFT_HIP, LM.LEFT_KNEE, -deg), LM.RIGHT_HIP, LM.RIGHT_KNEE, deg);
        const m = measureFrame(f, CONFIG);
        expect(m.hipFlexionLeft).toBeCloseTo(deg, PRECISION);
        expect(m.hipFlexionRight).toBeCloseTo(deg, PRECISION);
      }),
      { numRuns: 50 },
    );
  });

  it('uses world landmarks for angles when present', () => {
    const f = pose({ withWorld: true });
    const moved = place(f, LM.LEFT_KNEE, { x: 0.9, y: 0.1 });
    expect(measureFrame(moved, CONFIG).hipFlexionLeft).toBeCloseTo(measureFrame(f, CONFIG).hipFlexionLeft!, PRECISION);
  });

  it('is unavailable when the knee, hip or shoulder is below visibility.min', () => {
    const low = CONFIG.visibility.min - 0.01;
    for (const index of [LM.LEFT_KNEE, LM.LEFT_HIP, LM.LEFT_SHOULDER]) {
      const m = measureFrame(place(pose(), index, { visibility: low }), CONFIG);
      expect(m.hipFlexionLeft).toBeUndefined();
    }
    expect(measureFrame(place(pose(), LM.LEFT_KNEE, { visibility: low }), CONFIG).hipFlexionRight).toBeDefined();
  });
});

describe('shoulder angle (arm abduction)', () => {
  const upright = withVerticalTrunk(pose());

  it('is 90 degrees with the elbow level with the shoulder, and 180 with it overhead', () => {
    const level = nudge(upright, LM.LEFT_ELBOW, 0, 0);
    const shoulder = upright.image[LM.LEFT_SHOULDER]!;
    const horizontal = place(level, LM.LEFT_ELBOW, { x: shoulder.x + 0.1, y: shoulder.y });
    const overhead = place(level, LM.LEFT_ELBOW, { x: shoulder.x, y: shoulder.y - 0.1 });
    expect(measureFrame(horizontal, CONFIG).shoulderLeft).toBeCloseTo(RIGHT_ANGLE, PRECISION);
    expect(measureFrame(overhead, CONFIG).shoulderLeft).toBeCloseTo(OVERHEAD, PRECISION);
  });

  it('is unavailable when the elbow is not visible', () => {
    const m = measureFrame(place(upright, LM.RIGHT_ELBOW, { visibility: 0 }), CONFIG);
    expect(m.shoulderRight).toBeUndefined();
    expect(m.shoulderLeft).toBeDefined();
  });
});

describe('torsoShift', () => {
  it('is 0 at the profile centre and positive toward the player left', () => {
    const at = measureFrame(pose({ centre: { x: 0.5, y: 0.45 } }), CONFIG, PROFILE);
    expect(at.torsoShift).toBeCloseTo(0, PRECISION);
    const aspect = IMAGE.width / IMAGE.height;
    const dx = 0.06;
    const left = measureFrame(pose({ centre: { x: 0.5 + dx, y: 0.45 } }), CONFIG, PROFILE);
    const right = measureFrame(pose({ centre: { x: 0.5 - dx, y: 0.45 } }), CONFIG, PROFILE);
    const expected = (dx * aspect) / SHOULDER_WIDTH;
    expect(left.torsoShift).toBeCloseTo(expected, PRECISION);
    expect(right.torsoShift).toBeCloseTo(-expected, PRECISION);
  });

  it('ignores vertical movement', () => {
    const m = measureFrame(pose({ centre: { x: 0.5, y: 0.5 } }), CONFIG, PROFILE);
    expect(m.torsoShift).toBeCloseTo(0, PRECISION);
  });

  it('does not depend on image size or aspect for the same body and shift', () => {
    fc.assert(
      fc.property(fc.integer({ min: 240, max: 2000 }), fc.integer({ min: 240, max: 2000 }), (width, height) => {
        const size = { width, height };
        const shifted = pose({ imageSize: size, centre: { x: 0.5 + 0.05 / (width / height), y: 0.45 } });
        const m = measureFrame(shifted, CONFIG, PROFILE);
        expect(m.torsoShift).toBeCloseTo(0.05 / SHOULDER_WIDTH, 4);
        expect(m.wristHeight.left).toBeCloseTo(measureFrame(pose(), CONFIG, PROFILE).wristHeight.left!, 4);
      }),
      { numRuns: 30 },
    );
  });

  it('is unavailable without a profile or when a hip is not visible', () => {
    expect(measureFrame(pose(), CONFIG).torsoShift).toBeUndefined();
    expect(measureFrame(place(pose(), LM.RIGHT_HIP, { visibility: 0 }), CONFIG, PROFILE).torsoShift).toBeUndefined();
  });
});

describe('wrist height and depth below the hip', () => {
  it('measures the wrist above (positive) or below (negative) its own shoulder in shoulder widths', () => {
    const m = measureFrame(pose(), CONFIG);
    // Arms hang: the wrist is upper arm plus forearm below the shoulder.
    expect(m.wristHeight.left).toBeCloseTo(-1.7, PRECISION);
    expect(m.wristHeight.right).toBeCloseTo(-1.7, PRECISION);
    const raised = measureFrame(nudge(pose(), LM.LEFT_WRIST, 0, -2.5), CONFIG);
    expect(raised.wristHeight.left).toBeCloseTo(0.8, PRECISION);
    expect(raised.wristHeight.right).toBeCloseTo(-1.7, PRECISION);
  });

  it('measures the wrist below (positive) its own hip', () => {
    const m = measureFrame(pose(), CONFIG);
    expect(m.wristBelowHip.left).toBeCloseTo(0.3, PRECISION);
    const bent = measureFrame(nudge(pose(), LM.RIGHT_WRIST, 0, 1), CONFIG);
    expect(bent.wristBelowHip.right).toBeCloseTo(1.3, PRECISION);
  });

  it('is unavailable when the wrist, or for depth the hip, is not visible', () => {
    const noWrist = measureFrame(place(pose(), LM.LEFT_WRIST, { visibility: 0 }), CONFIG);
    expect(noWrist.wristHeight.left).toBeUndefined();
    expect(noWrist.wristHeight.right).toBeDefined();
    const noHip = measureFrame(place(pose(), LM.LEFT_HIP, { visibility: 0 }), CONFIG);
    expect(noHip.wristBelowHip.left).toBeUndefined();
    expect(noHip.wristBelowHip.right).toBeDefined();
    expect(noHip.wristHeight.left).toBeDefined();
  });
});

describe('footPlacement', () => {
  const defined = (p: FootPlacement): boolean => Object.values(p).every((v) => v !== undefined);

  it('is 0 from the standing calf and thigh segments when the lifted ankle lies on them', () => {
    const base = pose();
    const mid = (a: LandmarkIndex, b: LandmarkIndex) => ({
      x: (base.image[a]!.x + base.image[b]!.x) / 2,
      y: (base.image[a]!.y + base.image[b]!.y) / 2,
    });
    const onCalf = place(base, LM.LEFT_ANKLE, mid(LM.RIGHT_KNEE, LM.RIGHT_ANKLE));
    expect(measureFrame(onCalf, CONFIG).footPlacement.left.calfDistance).toBeCloseTo(0, PRECISION);
    const onThigh = place(base, LM.LEFT_ANKLE, mid(LM.RIGHT_HIP, LM.RIGHT_KNEE));
    expect(measureFrame(onThigh, CONFIG).footPlacement.left.thighDistance).toBeCloseTo(0, PRECISION);
  });

  it('is 0 on the standing knee height and grows with the height difference', () => {
    const base = pose();
    const knee = base.image[LM.RIGHT_KNEE]!;
    const level = place(base, LM.LEFT_ANKLE, { y: knee.y });
    expect(measureFrame(level, CONFIG).footPlacement.left.ankleKneeHeight).toBeCloseTo(0, PRECISION);
    const below = place(base, LM.LEFT_ANKLE, { y: knee.y + 0.3 * SHOULDER_WIDTH });
    expect(measureFrame(below, CONFIG).footPlacement.left.ankleKneeHeight).toBeCloseTo(0.3, PRECISION);
    const above = place(base, LM.LEFT_ANKLE, { y: knee.y - 0.3 * SHOULDER_WIDTH });
    expect(measureFrame(above, CONFIG).footPlacement.left.ankleKneeHeight).toBeCloseTo(0.3, PRECISION);
  });

  it('measures the kickstand values: heel to ankle, toe height difference and heel lift', () => {
    const base = pose();
    const ankle = base.image[LM.RIGHT_ANKLE]!;
    const heel = base.image[LM.RIGHT_HEEL]!;
    const toe = base.image[LM.RIGHT_FOOT_INDEX]!;
    const f = place(
      place(base, LM.LEFT_HEEL, { x: ankle.x, y: ankle.y }),
      LM.LEFT_FOOT_INDEX,
      { y: toe.y - 0.2 * SHOULDER_WIDTH },
    );
    const lifted = nudge(f, LM.LEFT_HEEL, 0, -0.5);
    const p = measureFrame(lifted, CONFIG).footPlacement.left;
    expect(p.heelToAnkle).toBeCloseTo(0.5, PRECISION);
    expect(p.toeHeight).toBeCloseTo(0.2, PRECISION);
    // The standing heel sits 0.125 below the ankle, the lifted heel 0.5 above the ankle.
    expect(p.heelLift).toBeCloseTo((heel.y - lifted.image[LM.LEFT_HEEL]!.y) / SHOULDER_WIDTH, PRECISION);
    expect(p.heelLift).toBeCloseTo(0.625, PRECISION);
  });

  it('treats each side as the lifted foot against the other leg, with no side-specific shortcut', () => {
    const base = pose();
    const m = measureFrame(base, CONFIG).footPlacement;
    // The default body is mirror symmetric.
    expect(m.left.calfDistance).toBeCloseTo(m.right.calfDistance!, PRECISION);
    expect(m.left.heelToAnkle).toBeCloseTo(m.right.heelToAnkle!, PRECISION);
    expect(defined(m.left) && defined(m.right)).toBe(true);
  });

  it('drops only the fields whose landmarks are not visible', () => {
    const noHeel = measureFrame(place(pose(), LM.LEFT_HEEL, { visibility: 0 }), CONFIG).footPlacement.left;
    expect(noHeel.heelToAnkle).toBeUndefined();
    expect(noHeel.heelLift).toBeUndefined();
    expect(noHeel.calfDistance).toBeDefined();
    expect(noHeel.toeHeight).toBeDefined();
    const noKnee = measureFrame(place(pose(), LM.RIGHT_KNEE, { visibility: 0 }), CONFIG).footPlacement.left;
    expect(noKnee.calfDistance).toBeUndefined();
    expect(noKnee.thighDistance).toBeUndefined();
    expect(noKnee.ankleKneeHeight).toBeUndefined();
    expect(noKnee.heelToAnkle).toBeDefined();
  });
});

describe('position measures are unavailable below the minimum shoulder width', () => {
  it('leaves every position measure undefined', () => {
    const tiny = pose({ shoulderWidth: CONFIG.geometry.minShoulderWidth / 2 });
    const m = measureFrame(tiny, CONFIG, PROFILE);
    expect(m.positionsAvailable).toBe(false);
    expect(m.torsoShift).toBeUndefined();
    expect(m.wristHeight).toEqual({ left: undefined, right: undefined });
    expect(m.wristBelowHip).toEqual({ left: undefined, right: undefined });
    expect(Object.values(m.footPlacement.left).every((v) => v === undefined)).toBe(true);
    expect(Object.values(m.footPlacement.right).every((v) => v === undefined)).toBe(true);
  });
});

describe('Calibrator records hip flexion', () => {
  const STEP_MS = 50;
  const FRAMES = 60;

  it('stores neutral hip flexion for both sides, 0 or more and within 180', () => {
    const c = new Calibrator();
    c.start(0);
    const frames = Array.from({ length: FRAMES }, (_, i) => pose({ timestampMs: i * STEP_MS }));
    const events = frames.flatMap((f) => c.accept(f));
    const done = events.find((e) => e.type === 'calibration-complete');
    expect(done?.type).toBe('calibration-complete');
    if (done?.type !== 'calibration-complete') return;
    const { hipFlexionLeft, hipFlexionRight } = done.profile.neutralAngles;
    expect(hipFlexionLeft).toBeDefined();
    expect(hipFlexionRight).toBeDefined();
    const expected = measureFrame(frames[0]!, CONFIG).hipFlexionLeft!;
    expect(hipFlexionLeft).toBeCloseTo(expected, 3);
    expect(hipFlexionLeft!).toBeGreaterThanOrEqual(0);
    expect(validateProfile(done.profile).ok).toBe(true);
  });
});
