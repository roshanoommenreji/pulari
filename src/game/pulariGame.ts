import Phaser from 'phaser';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, canvasCss, coverTransform } from './assets/storyMath';
import type { PulariScene } from './pulariScene';

/**
 * Creates the Phaser game: fixed 1920 by 1080 logical canvas with
 * `Scale.NONE`, so Phaser does no fitting or centring (haunted-ui-and-audio,
 * Requirement 2, criterion 7). The canvas element is placed by CSS from the
 * pure `coverTransform` and `canvasCss` in `assets/storyMath.ts` (the same
 * functions the layout tests use), on load and on every window resize. The
 * parent element must fill the window with `overflow: hidden` (index.html
 * does). In `NONE` mode Phaser's own scale manager also writes the canvas
 * style on its refresh, so the CSS is applied again after each of its resize
 * events. No network: nothing is loaded here.
 */
export function createPulariGame(parent: HTMLElement, scene: PulariScene): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    banner: false,
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    scene,
  });

  const apply = (): void => {
    const canvas = game.canvas as HTMLCanvasElement | null | undefined;
    if (!canvas) return;
    const css = canvasCss(coverTransform(window.innerWidth, window.innerHeight));
    const s = canvas.style;
    s.position = 'absolute';
    s.marginLeft = '0px';
    s.marginTop = '0px';
    s.left = `${css.left}px`;
    s.top = `${css.top}px`;
    s.width = `${css.width}px`;
    s.height = `${css.height}px`;
  };

  window.addEventListener('resize', apply);
  game.events.once(Phaser.Core.Events.READY, () => {
    apply();
    game.scale.on(Phaser.Scale.Events.RESIZE, apply);
  });
  return game;
}
