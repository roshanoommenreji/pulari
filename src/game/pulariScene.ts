import Phaser from 'phaser';
import { BREATH_MS } from '../session/constants';
import type { GhostId, RenderState } from '../session/renderState';
import { ASSET_MANIFEST, GHOST_ASSET_ID } from './assets/manifest';
import type { AssetId } from './assets/manifest';
import { PLACEHOLDER_DRAWERS } from './assets/placeholders';
import { ghostAlpha, lampScale, skyColor, sunY } from './assets/storyMath';

/**
 * The single Phaser scene. It only draws the story from the latest
 * RenderState and decides nothing. Untested on purpose: every number it uses
 * comes from `assets/storyMath.ts`, which is.
 */

const SYSTEM_FONT = 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const SUN_X = 960;
const THARAVAD_POS = { x: 960, y: 880 };
const LAMP_POS = { x: 960, y: 520 };
const GHOST_POS: Readonly<Record<GhostId, { x: number; y: number }>> = {
  yakshi: { x: 420, y: 500 },
  odiyan: { x: 960, y: 380 },
  chathan: { x: 1500, y: 500 },
};

interface Placed {
  readonly shape: Phaser.GameObjects.Graphics;
  readonly label: Phaser.GameObjects.Text;
}

export class PulariScene extends Phaser.Scene {
  private readonly placed = new Map<AssetId, Placed>();
  private latest: RenderState | undefined;
  private readonly onUpdate: (() => void) | undefined;

  constructor(onUpdate?: () => void) {
    super('pulari');
    this.onUpdate = onUpdate;
  }

  create(): void {
    for (const id of ['sun', 'tharavad', 'ghost-yakshi', 'ghost-odiyan', 'ghost-chathan', 'lamp'] as const) {
      const entry = ASSET_MANIFEST[id];
      const shape = this.add.graphics();
      PLACEHOLDER_DRAWERS[entry.placeholder](shape);
      const label = this.add
        .text(0, 0, entry.label, { fontFamily: SYSTEM_FONT, fontSize: '28px', color: '#d8d3e6' })
        .setOrigin(0.5, 0);
      this.placed.set(id, { shape, label });
    }
    const tharavad = this.placed.get('tharavad');
    tharavad?.shape.setPosition(THARAVAD_POS.x, THARAVAD_POS.y);
    tharavad?.label.setPosition(THARAVAD_POS.x, THARAVAD_POS.y + 170);
    if (this.latest) this.applyRenderState(this.latest);
  }

  override update(): void {
    this.onUpdate?.();
  }

  /** Copy the latest RenderState into the shapes. Safe to call before `create`. */
  applyRenderState(state: RenderState): void {
    this.latest = state;
    if (this.placed.size === 0) return;
    this.cameras.main.setBackgroundColor(skyColor(state.story.sunHeight));

    const sun = this.placed.get('sun');
    if (sun) {
      const y = sunY(state.story.sunHeight);
      sun.shape.setPosition(SUN_X, y);
      sun.label.setPosition(SUN_X, y + 125);
    }

    for (const ghost of state.story.ghosts) {
      const p = this.placed.get(GHOST_ASSET_ID[ghost.id]);
      if (!p) continue;
      const alpha = ghostAlpha(ghost.presence);
      const pos = GHOST_POS[ghost.id];
      p.shape.setPosition(pos.x, pos.y).setAlpha(alpha);
      p.label.setPosition(pos.x, pos.y + 210).setAlpha(alpha);
    }

    const lamp = this.placed.get('lamp');
    if (lamp) {
      const show = state.breath !== undefined;
      lamp.shape.setVisible(show);
      lamp.label.setVisible(show);
      if (state.breath) {
        const scale = lampScale(state.breath.progressFraction * BREATH_MS);
        lamp.shape.setPosition(LAMP_POS.x, LAMP_POS.y).setScale(scale);
        lamp.label.setPosition(LAMP_POS.x, LAMP_POS.y + 140);
      }
    }
  }
}
