import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type {
  Landmark as MpLandmark,
  NormalizedLandmark,
  PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import type { Landmark, PoseFrame } from '../detector';

/**
 * Landmarker loading and result conversion shared by the camera adapter and the video-file source.
 * This folder is the only place that imports `@mediapipe/tasks-vision`.
 */

const MODEL_FILE = 'pose_landmarker_full.task';
/** The loader script the WASM fileset needs, used to name a failing WASM file. */
const WASM_FILE = 'vision_wasm_internal.wasm';

export function baseUrl(): string {
  return `${import.meta.env.BASE_URL}mediapipe/`;
}

function toImage(l: NormalizedLandmark): Landmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 0 };
}

function toWorld(l: MpLandmark): Landmark {
  return { x: l.x, y: l.y, z: l.z, visibility: l.visibility ?? 0 };
}

/** Names the first of our own static files that cannot be fetched. Defaults to the model. */
export async function findFailingFile(): Promise<string> {
  const candidates = [`${baseUrl()}wasm/${WASM_FILE}`, `${baseUrl()}${MODEL_FILE}`];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) return url;
    } catch {
      return url;
    }
  }
  return `${baseUrl()}${MODEL_FILE}`;
}

/** WASM and model from `BASE_URL`, `numPoses: 1`, VIDEO mode, GPU first then one CPU retry. */
export async function createLandmarker(): Promise<PoseLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(`${baseUrl()}wasm`);
  const make = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${baseUrl()}${MODEL_FILE}`, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  try {
    return await make('GPU');
  } catch {
    return await make('CPU');
  }
}

/** Converts a result to an unmirrored `PoseFrame`, or `undefined` when nobody was detected. */
export function resultToPoseFrame(
  result: PoseLandmarkerResult,
  imageSize: { width: number; height: number },
  timestampMs: number,
): PoseFrame | undefined {
  const image = result.landmarks[0];
  if (!image) return undefined;
  const world = result.worldLandmarks[0];
  return {
    timestampMs,
    imageSize: { width: imageSize.width, height: imageSize.height },
    image: image.map(toImage),
    ...(world ? { world: world.map(toWorld) } : {}),
  };
}
