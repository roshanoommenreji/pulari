/** Mirrored camera preview with a landmark overlay. Display only: frame data is never mirrored. */
import type { PoseFrame } from '../../src/detector';
import { SKELETON, toDrawPoints } from './previewMath';

const MIN_VISIBILITY = 0.5;

export interface Preview {
  drawLandmarks(frame: PoseFrame): void;
  clear(): void;
}

/** `mirror` is true for the camera and false for a video file. */
export function createPreview(video: HTMLVideoElement, canvas: HTMLCanvasElement, mirror = true): Preview {
  video.style.transform = mirror ? 'scaleX(-1)' : '';
  const ctx = canvas.getContext('2d');

  const clear = (): void => {
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const drawLandmarks = (frame: PoseFrame): void => {
    if (!ctx) return;
    if (frame.imageSize.width > 0 && canvas.width !== frame.imageSize.width) {
      canvas.width = frame.imageSize.width;
      canvas.height = frame.imageSize.height;
    }
    clear();
    const pts = toDrawPoints(frame, canvas.width, canvas.height, mirror);
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 3;
    for (const [a, b] of SKELETON) {
      const p = pts[a];
      const q = pts[b];
      if (!p || !q || p.visibility < MIN_VISIBILITY || q.visibility < MIN_VISIBILITY) continue;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#ff6b35';
    for (const p of pts) {
      if (p.visibility < MIN_VISIBILITY) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  return { drawLandmarks, clear };
}
