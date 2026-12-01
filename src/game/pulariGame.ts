import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './assets/storyMath';
import type { PulariScene } from './pulariScene';

/**
 * Creates the Phaser game: fixed 1920 by 1080 logical canvas, ENVELOP,
 * centred (D51, D68), banner off (D52). ENVELOP scales the canvas by
 * max(W/1920, H/1080) and crops the overflow, so no bar is left at any side
 * of the window. The parent element must fill the window (index.html does,
 * with `overflow: hidden`). `envelopeTransform` in `assets/storyMath.ts`
 * computes the same mapping for the layout tests. No network: nothing is
 * loaded.
 */
export function createPulariGame(parent: HTMLElement, scene: PulariScene): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    banner: false,
    scale: {
      mode: Phaser.Scale.ENVELOP,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene,
  });
}
