// Game entry (keyboard mode). Camera mode arrives in tasks 7.3 and 9.6.
import { bootPulari } from './game/boot';
import type { PulariApp } from './game/boot';
import { createDateClock, createMsClock } from './game/clock';
import { createDomKeyboardHost } from './game/input/keyboardHost';
import { createPulariGame } from './game/pulariGame';
import { loadDevTools } from './game/sessionController';
import { PulariScene } from './game/pulariScene';
import { createStreakStore } from './game/streakStore';
import { createDomVisibilityHost } from './game/visibilityHost';
import { createOverlayController } from './ui/overlayController';

const stage = document.getElementById('app');
if (stage) {
  const ref: { app?: PulariApp } = {};
  // One update per Phaser frame; the controller reads its own clock (D25).
  const scene = new PulariScene(() => ref.app?.controller.update());
  createPulariGame(stage, scene);
  ref.app = bootPulari({
    clock: createMsClock(),
    dateClock: createDateClock(),
    store: createStreakStore(),
    keyboardHost: createDomKeyboardHost(),
    visibility: createDomVisibilityHost(),
    scene,
    createOverlay: (onAction) => createOverlayController(document.body, onAction),
  });
  // Dev only: a no-op in a production build.
  void loadDevTools(ref.app.controller);
}
