import { LM } from '../../src/detector/landmarks';
import type { LandmarkIndex } from '../../src/detector/landmarks';
import type { PoseFrame, Side } from '../../src/detector/types';
import { buildBodyPose } from '../generators/bodyPose';

/** Synthetic vrikshasana frames: a generated standing body with the lifted leg overwritten. */
export const SHOULDER_WIDTH = 0.12;
export const IMAGE = { width: 640, height: 480 };
const ASPECT = IMAGE.width / IMAGE.height;
const CENTRE = { x: 0.5, y: 0.45 };
const LIFTED_KNEE = { x: 0.9, y: 1.6 };
/** Nearly straight lifted leg (knee angle about 142 degrees, above the calf variant's range). */
const KICKSTAND_KNEE = { x: 0.5, y: 2.3 };
const HEEL_DROP = 0.125;
const TOE_DROP = 0.25;

export type Placement =
  | { kind: 'calf'; t: number; offsetSwu?: number }
  | { kind: 'thigh'; t: number; offsetSwu?: number }
  | { kind: 'knee' }
  | { kind: 'kickstand'; heelLiftSwu: number };

interface Pt {
  x: number;
  y: number;
}

const toSwu = (frame: PoseFrame, i: LandmarkIndex): Pt => {
  const l = frame.image[i]!;
  return { x: ((l.x - CENTRE.x) * ASPECT) / SHOULDER_WIDTH, y: (l.y - CENTRE.y) / SHOULDER_WIDTH };
};

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Standing body with one foot lifted. `lifted` is the anatomical side of the lifted foot. */
export function vrikshasanaFrame(lifted: Side, placement: Placement, timestampMs = 0): PoseFrame {
  const frame = buildBodyPose({ shoulderWidth: SHOULDER_WIDTH, imageSize: IMAGE, timestampMs });
  const left = lifted === 'left';
  const sign = left ? 1 : -1;
  const L = left
    ? { hip: LM.LEFT_HIP, knee: LM.LEFT_KNEE, ankle: LM.LEFT_ANKLE, heel: LM.LEFT_HEEL, toe: LM.LEFT_FOOT_INDEX }
    : { hip: LM.RIGHT_HIP, knee: LM.RIGHT_KNEE, ankle: LM.RIGHT_ANKLE, heel: LM.RIGHT_HEEL, toe: LM.RIGHT_FOOT_INDEX };
  const S = left
    ? { hip: LM.RIGHT_HIP, knee: LM.RIGHT_KNEE, ankle: LM.RIGHT_ANKLE, heel: LM.RIGHT_HEEL, toe: LM.RIGHT_FOOT_INDEX }
    : { hip: LM.LEFT_HIP, knee: LM.LEFT_KNEE, ankle: LM.LEFT_ANKLE, heel: LM.LEFT_HEEL, toe: LM.LEFT_FOOT_INDEX };
  const sHip = toSwu(frame, S.hip);
  const sKnee = toSwu(frame, S.knee);
  const sAnkle = toSwu(frame, S.ankle);
  const sHeel = toSwu(frame, S.heel);
  const sToe = toSwu(frame, S.toe);

  let ankle: Pt;
  let heel: Pt;
  let toe: Pt;
  const hang = (a: Pt): Pt[] => [a, { x: a.x, y: a.y + HEEL_DROP }, { x: a.x, y: a.y + TOE_DROP }];
  switch (placement.kind) {
    case 'calf':
    case 'thigh': {
      const base = placement.kind === 'calf' ? lerp(sKnee, sAnkle, placement.t) : lerp(sKnee, sHip, placement.t);
      [ankle, heel, toe] = hang({ x: base.x + sign * (placement.offsetSwu ?? 0), y: base.y }) as [Pt, Pt, Pt];
      break;
    }
    case 'knee':
      [ankle, heel, toe] = hang({ x: sKnee.x, y: sKnee.y }) as [Pt, Pt, Pt];
      break;
    case 'kickstand':
      heel = { x: sAnkle.x + sign * 0.1, y: sHeel.y - placement.heelLiftSwu };
      ankle = { x: heel.x, y: heel.y - HEEL_DROP };
      toe = { x: heel.x, y: sToe.y - 0.1 };
      break;
  }

  const image = [...frame.image];
  const put = (i: LandmarkIndex, p: Pt): void => {
    image[i] = {
      ...image[i]!,
      x: CENTRE.x + (p.x * SHOULDER_WIDTH) / ASPECT,
      y: CENTRE.y + p.y * SHOULDER_WIDTH,
    };
  };
  const knee = placement.kind === 'kickstand' ? KICKSTAND_KNEE : LIFTED_KNEE;
  put(L.knee, { x: knee.x * sign, y: knee.y });
  put(L.ankle, ankle);
  put(L.heel, heel);
  put(L.toe, toe);
  return { ...frame, image };
}
