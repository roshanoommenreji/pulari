import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { PoseFrame } from '../detector';
import { createLandmarker, resultToPoseFrame } from './landmarker';

/** Pose detection on a video file element, for the Fixture_Recorder (Requirement 20.34). */
export interface VideoPoseSource {
  /** Creates the landmarker (VIDEO mode, numPoses 1). Separate from any camera adapter instance. */
  open(video: HTMLVideoElement): Promise<void>;
  /**
   * Detects the frame the video currently shows. The frame is unmirrored. Returns `undefined`
   * when nobody is detected. Timestamps must increase strictly between calls.
   */
  detect(video: HTMLVideoElement, timestampMs: number): PoseFrame | undefined;
  /** Closes the landmarker. Safe to call more than once. */
  close(): void;
}

export function createVideoPoseSource(): VideoPoseSource {
  let landmarker: PoseLandmarker | undefined;
  return {
    async open(): Promise<void> {
      landmarker?.close();
      landmarker = await createLandmarker();
    },
    detect(video, timestampMs): PoseFrame | undefined {
      if (!landmarker) throw new Error('The pose source is not open.');
      const result = landmarker.detectForVideo(video, timestampMs);
      return resultToPoseFrame(result, { width: video.videoWidth, height: video.videoHeight }, timestampMs);
    },
    close(): void {
      landmarker?.close();
      landmarker = undefined;
    },
  };
}
