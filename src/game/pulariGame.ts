import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './assets/storyMath';
import type { PulariScene } from './pulariScene';

/**
 * Creates the Phaser game: fixed 1920 by 1080 logical canvas, FIT, centred
 * (D51), banner off (D52). No network: nothing is loaded.
 */
export function createPulariGame(parent: HTMLElement, scene: PulariScene): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    banner: false,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene,
  });
}
