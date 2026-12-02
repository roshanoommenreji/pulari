// Dev only state page: renders one screen with the real scene and the real overlay from a
// hand-built RenderState (?state=title|intro|playing|hinted|offer|breath|dawn).
// Reached only through src/dev/shots.html, which Vite serves in `npm run dev` and never
// builds (index.html is the only build input). The DEV check below is a second guard.
import { calibrationFigureShape, introFigureBox, moveFigureShape } from '../game/figures';
import { createPulariGame } from '../game/pulariGame';
import { PulariScene } from '../game/pulariScene';
import { createOverlayController } from '../ui/overlayController';
import { isShotState, shotSequence } from './shotStates';

function start(): void {
  const stage = document.getElementById('app');
  const requested = new URLSearchParams(window.location.search).get('state');
  if (!stage || !isShotState(requested)) return;
  const scene = new PulariScene();
  createPulariGame(stage, scene);
  const overlay = createOverlayController(
    document.body,
    () => undefined,
    { calibrationFigure: calibrationFigureShape(), moveFigure: moveFigureShape, introBox: introFigureBox },
    { now: () => performance.now(), reducedMotion: () => false },
  );
  overlay.setMuted(false);
  for (const state of shotSequence(requested)) {
    overlay.render(state);
    scene.applyRenderState(state);
  }
}

if (import.meta.env.DEV) start();
