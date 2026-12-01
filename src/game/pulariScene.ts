import Phaser from 'phaser';
import { BREATH_MS } from '../session/constants';
import type { RenderState } from '../session/renderState';
import { artUrl } from './assets/artUrl';
import { loadedArtKeys, placeholderIdsFor } from './assets/artFallback';
import { ART_ASSETS, ASSET_MANIFEST, GHOST_ASSET_ID } from './assets/manifest';
import type { ArtKey, AssetId } from './assets/manifest';
import { PLACEHOLDER_DRAWERS } from './assets/placeholders';
import {
  SCENE_DEPTH,
  SKY_FALLBACK,
  SUN_GLOW_RADIUS,
  TIMES_OF_DAY,
  cssColor,
  ghostAnchor,
  ghostScale,
  layerAlphas,
  smoothedSunHeight,
  sunPlacement,
} from './assets/sceneMath';
import type { TimeOfDay } from './assets/sceneMath';
import {
  GHOST_CENTRES,
  LAMP,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  SUN_RADIUS,
  blendSky,
  ghostAlpha,
  lampScale,
  skyColor,
} from './assets/storyMath';
import type { GhostName } from './assets/storyMath';
import type { EffectsGovernor } from './effectsGovernor';
import type { EffectsLevel } from './effectsLevel';
import { fireflyDraws, mistDraws } from './fireflies';
import { ghostOffset, smokePuff } from './ghostMotion';
import { GLOW_CENTRE_Y, lampGlow } from './lampMath';
import { STARS, starAlpha } from './stars';

/**
 * The single Phaser scene. It only draws the story from the latest
 * RenderState and decides nothing. Untested on purpose: every number it uses
 * comes from `assets/storyMath.ts` and `assets/sceneMath.ts`, which are.
 *
 * Draw order, back to front (`SCENE_DEPTH`): full layers, stars (slot, task
 * 1.6), sun, front layers, mist (slot, task 1.13), ghosts, lamp, effects.
 */

const SYSTEM_FONT = 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const THARAVAD_POS = { x: 960, y: 880 };
/** Placeholder lamp: centred on the lamp's box, used only when `lamp.webp` fails to load. */
const LAMP_POS = { x: LAMP.centreX, y: LAMP.bottomY - LAMP.height / 2 };
const LAMP_GLOW_KEY = 'lamp-glow';

const GHOST_NAMES: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];

const FULL_KEY: Readonly<Record<TimeOfDay, ArtKey>> = {
  night: 'art-tharavad-night',
  predawn: 'art-tharavad-predawn',
  sunrise: 'art-tharavad-sunrise',
};
const FRONT_KEY: Readonly<Record<TimeOfDay, ArtKey>> = {
  night: 'art-tharavad-night-front',
  predawn: 'art-tharavad-predawn-front',
  sunrise: 'art-tharavad-sunrise-front',
};
const GHOST_KEY: Readonly<Record<GhostName, ArtKey>> = {
  yakshi: 'art-ghost-yakshi',
  odiyan: 'art-ghost-odiyan',
  chathan: 'art-ghost-chathan',
};

const SUN_DISC_KEY = 'sun-disc';
const SUN_GLOW_KEY = 'sun-glow';

interface Placed {
  readonly shape: Phaser.GameObjects.Graphics;
  /** Only the lamp and the tharavad have a label; the sun and the ghosts have none (D73). */
  readonly label: Phaser.GameObjects.Text | undefined;
}

export class PulariScene extends Phaser.Scene {
  private readonly placed = new Map<AssetId, Placed>();
  private readonly failedArt = new Set<string>();
  private readonly fullImages = new Map<TimeOfDay, Phaser.GameObjects.Image>();
  private readonly frontImages = new Map<TimeOfDay, Phaser.GameObjects.Image>();
  private readonly ghostImages = new Map<GhostName, Phaser.GameObjects.Image>();
  private skyColours: Readonly<Record<TimeOfDay, number>> = SKY_FALLBACK;
  private sunDisc: Phaser.GameObjects.Image | undefined;
  private sunGlow: Phaser.GameObjects.Image | undefined;
  private shownSunHeight = 0;
  private elapsedMs = 0;
  private lampImage: Phaser.GameObjects.Image | undefined;
  private lampGlow: Phaser.GameObjects.Image | undefined;
  private starGfx: Phaser.GameObjects.Graphics | undefined;
  private smokeGfx: Phaser.GameObjects.Graphics | undefined;
  private fireflyGfx: Phaser.GameObjects.Graphics | undefined;
  private mistGfx: Phaser.GameObjects.Graphics | undefined;
  private lastSky = '';
  private latest: RenderState | undefined;
  private created = false;
  private readonly onUpdate: (() => void) | undefined;
  private readonly governor: EffectsGovernor | undefined;

  constructor(onUpdate?: () => void, governor?: EffectsGovernor) {
    super('pulari');
    this.onUpdate = onUpdate;
    this.governor = governor;
  }

  /** The current effects level; later effects read it for their caps and motion. */
  get effectsLevel(): EffectsLevel {
    return this.governor?.level ?? 'full';
  }

  /**
   * Queue the Art_Set. A file that fails to load is recorded in `failedArt`
   * and the scene keeps drawing the placeholder for it; the game stays
   * playable. Phaser continues to `create` after load errors.
   */
  preload(): void {
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      this.failedArt.add(file.key);
    });
    for (const art of ART_ASSETS) this.load.image(art.key, artUrl(art.file));
  }

  /** Whether the texture for an art key loaded. */
  hasArt(key: ArtKey): boolean {
    return !this.failedArt.has(key) && this.textures.exists(key);
  }

  create(): void {
    // A key that failed to load, or is missing from the texture cache, counts as failed.
    const failed = new Set<string>(this.failedArt);
    for (const art of ART_ASSETS) if (!this.textures.exists(art.key)) failed.add(art.key);
    const usable = loadedArtKeys(failed);
    const placeholders = placeholderIdsFor(failed);

    // Placeholders: only for the entries whose art failed.
    const ids: AssetId[] = [];
    for (const id of ['tharavad', 'lamp', 'ghost-yakshi', 'ghost-odiyan', 'ghost-chathan'] as const) {
      if (placeholders.has(id)) ids.push(id);
    }
    for (const id of ids) {
      const entry = ASSET_MANIFEST[id];
      const shape = this.add.graphics();
      PLACEHOLDER_DRAWERS[entry.placeholder](shape);
      const label =
        entry.label === undefined
          ? undefined
          : this.add
              .text(0, 0, entry.label, { fontFamily: SYSTEM_FONT, fontSize: '28px', color: '#d8d3e6' })
              .setOrigin(0.5, 0);
      const depth = id === 'tharavad' ? SCENE_DEPTH.fullLayer : id === 'lamp' ? SCENE_DEPTH.lamp : SCENE_DEPTH.ghosts;
      shape.setDepth(depth);
      label?.setDepth(depth);
      this.placed.set(id, { shape, label });
    }
    const tharavad = this.placed.get('tharavad');
    tharavad?.shape.setPosition(THARAVAD_POS.x, THARAVAD_POS.y);
    tharavad?.label?.setPosition(THARAVAD_POS.x, THARAVAD_POS.y + 170);

    for (const t of TIMES_OF_DAY) {
      const full = FULL_KEY[t];
      if (usable.has(full)) {
        this.fullImages.set(t, this.layerImage(full, SCENE_DEPTH.fullLayer + TIMES_OF_DAY.indexOf(t) * 0.1));
      }
      const front = FRONT_KEY[t];
      if (usable.has(front)) {
        this.frontImages.set(t, this.layerImage(front, SCENE_DEPTH.frontLayer + TIMES_OF_DAY.indexOf(t) * 0.1));
      }
    }

    if (usable.has('art-lamp')) {
      this.lampImage = this.add
        .image(LAMP.centreX, LAMP.bottomY, 'art-lamp')
        .setOrigin(0.5, 1)
        .setDisplaySize(LAMP.width, LAMP.height)
        .setDepth(SCENE_DEPTH.lamp)
        .setVisible(false);
    }
    this.buildLampGlow();
    this.skyColours = this.sampleSky(usable);
    this.starGfx = this.add.graphics().setDepth(SCENE_DEPTH.stars);
    this.buildSun();
    this.smokeGfx = this.add.graphics().setDepth(SCENE_DEPTH.ghosts + 0.1);
    this.mistGfx = this.add.graphics().setDepth(SCENE_DEPTH.mist);
    this.fireflyGfx = this.add.graphics().setDepth(SCENE_DEPTH.mist + 0.1);

    for (const name of GHOST_NAMES) {
      const key = GHOST_KEY[name];
      if (!usable.has(key)) continue;
      const tex = this.textures.get(key).getSourceImage();
      const a = ghostAnchor(name);
      const img = this.add
        .image(a.x, a.y, key)
        .setOrigin(0.5, 1)
        .setScale(ghostScale(name, tex.height))
        .setDepth(SCENE_DEPTH.ghosts)
        .setAlpha(0);
      this.ghostImages.set(name, img);
    }

    this.created = true;
    this.refreshLayers();
    if (this.latest) this.applyRenderState(this.latest);
  }

  override update(_time?: number, delta?: number): void {
    const dt = delta ?? 16;
    this.governor?.onFrame(dt);
    const target = this.latest?.story.sunHeight ?? 0;
    this.shownSunHeight = smoothedSunHeight(this.shownSunHeight, target, dt);
    this.elapsedMs += dt;
    if (this.created) {
      this.refreshLayers();
      this.drawStars();
      this.drawNightLife();
      this.moveGhosts();
      this.drawLampGlow();
    }
    this.onUpdate?.();
  }

  /** Copy the latest RenderState into the shapes. Safe to call before `create`. */
  applyRenderState(state: RenderState): void {
    this.latest = state;
    if (!this.created) return;

    for (const ghost of state.story.ghosts) {
      const alpha = ghostAlpha(ghost.presence);
      const img = this.ghostImages.get(ghost.id);
      if (img) {
        img.setAlpha(alpha).setVisible(alpha > 0);
        continue;
      }
      const p = this.placed.get(GHOST_ASSET_ID[ghost.id]);
      if (!p) continue;
      const pos = GHOST_CENTRES[ghost.id];
      p.shape.setPosition(pos.x, pos.y).setAlpha(alpha).setVisible(alpha > 0);
    }

    const show = state.breath !== undefined;
    this.lampImage?.setVisible(show);
    const lamp = this.placed.get('lamp');
    if (lamp) {
      lamp.shape.setVisible(show);
      lamp.label?.setVisible(show);
      if (state.breath) {
        const scale = lampScale(state.breath.progressFraction * BREATH_MS);
        lamp.shape.setPosition(LAMP_POS.x, LAMP_POS.y).setScale(scale);
        lamp.label?.setPosition(LAMP_POS.x, LAMP_POS.y + 140);
      }
    }
    this.drawLampGlow();
  }

  /** The glow texture, drawn once: soft discs of gold, widest radius 140. */
  private buildLampGlow(): void {
    const size = LAMP.glowRadius * 2;
    const g = this.make.graphics({}, false);
    const steps = 20;
    for (let i = steps; i >= 1; i--) {
      const f = i / steps;
      g.fillStyle(0xffc766, 0.09 + 0.05 * (1 - f));
      g.fillCircle(LAMP.glowRadius, LAMP.glowRadius, LAMP.glowRadius * f);
    }
    g.generateTexture(LAMP_GLOW_KEY, size, size);
    g.destroy();
    this.lampGlow = this.add
      .image(LAMP.centreX, GLOW_CENTRE_Y, LAMP_GLOW_KEY)
      .setDepth(SCENE_DEPTH.lamp + 0.1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
  }

  /** Size and alpha of the glow from the pure lamp math; hidden outside the breath screen. */
  private drawLampGlow(): void {
    const glow = this.lampGlow;
    if (!glow) return;
    const breath = this.latest?.breath;
    glow.setVisible(breath !== undefined);
    if (!breath) return;
    const g = lampGlow(breath.progressFraction, this.elapsedMs, this.effectsLevel);
    glow.setPosition(g.x, g.y).setScale(g.radius / LAMP.glowRadius).setAlpha(g.alpha);
  }

  /** Draw the star field from the pure star math. */
  private drawStars(): void {
    const g = this.starGfx;
    if (!g) return;
    g.clear();
    const level = this.effectsLevel;
    for (const star of STARS) {
      const alpha = starAlpha(star, this.elapsedMs, this.shownSunHeight, level);
      if (alpha <= 0) continue;
      g.fillStyle(0xfff4d6, alpha);
      g.fillCircle(star.x, star.y, star.radius);
    }
  }

  /** Draw the mist (between the front layer and the ghosts) and the fireflies from the pure math. */
  private drawNightLife(): void {
    const level = this.effectsLevel;
    const mist = this.mistGfx;
    if (mist) {
      mist.clear();
      for (const m of mistDraws(this.elapsedMs, this.shownSunHeight, level)) {
        mist.fillStyle(0xcfd6e6, m.alpha);
        mist.fillEllipse(m.x, m.y, m.rx * 2, m.ry * 2);
      }
    }
    const flies = this.fireflyGfx;
    if (flies) {
      flies.clear();
      for (const f of fireflyDraws(this.elapsedMs, this.shownSunHeight, level)) {
        flies.fillStyle(0xffe08a, f.alpha * 0.25);
        flies.fillCircle(f.x, f.y, f.radius * 3);
        flies.fillStyle(0xfff1b8, f.alpha);
        flies.fillCircle(f.x, f.y, f.radius);
      }
    }
  }

  /** Move each ghost by its pure offset and draw Odiyan's smoke. Zero motion at the `still` level. */
  private moveGhosts(): void {
    const level = this.effectsLevel;
    for (const name of GHOST_NAMES) {
      const o = ghostOffset(name, this.elapsedMs, level);
      const img = this.ghostImages.get(name);
      if (img) {
        const a = ghostAnchor(name);
        img.setPosition(a.x + o.dx, a.y + o.dy);
      } else {
        const p = this.placed.get(GHOST_ASSET_ID[name]);
        const c = GHOST_CENTRES[name];
        p?.shape.setPosition(c.x + o.dx, c.y + o.dy);
      }
    }
    const g = this.smokeGfx;
    if (!g) return;
    g.clear();
    const odiyan = this.ghostImages.get('odiyan');
    const presence = odiyan ? odiyan.alpha : 0;
    if (presence <= 0) return;
    const a = ghostAnchor('odiyan');
    const feet = ghostOffset('odiyan', this.elapsedMs, level);
    for (const p of smokePuff(this.elapsedMs, level)) {
      g.fillStyle(0xd8d3e6, p.alpha * (presence / 0.8));
      g.fillCircle(a.x + feet.dx + p.dx, a.y + feet.dy + p.dy, p.radius);
    }
  }

  private layerImage(key: ArtKey, depth: number): Phaser.GameObjects.Image {
    return this.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(LOGICAL_WIDTH, LOGICAL_HEIGHT).setDepth(depth);
  }

  /**
   * Top-row colour of each Full_Layer for the Sky_Fill, from Phaser's
   * `textures.getPixel`. Any layer whose pixel is missing or transparent uses
   * its fixed fallback colour.
   */
  private sampleSky(usable: ReadonlySet<ArtKey>): Readonly<Record<TimeOfDay, number>> {
    const out: Record<TimeOfDay, number> = { ...SKY_FALLBACK };
    for (const t of TIMES_OF_DAY) {
      const key = FULL_KEY[t];
      if (!usable.has(key)) continue;
      try {
        const px = this.textures.getPixel(Math.floor(LOGICAL_WIDTH / 2), 0, key);
        if (px && px.alpha === 255) out[t] = px.color;
      } catch {
        // keep the fallback colour
      }
    }
    return out;
  }

  /** Disc and soft glow, drawn in code once; there is no sun file in the Art_Set. */
  private buildSun(): void {
    const size = Math.ceil(SUN_GLOW_RADIUS * 2);
    const g = this.make.graphics({}, false);
    const steps = 24;
    for (let i = steps; i >= 1; i--) {
      const f = i / steps;
      g.fillStyle(0xffd27a, 0.06 * (1 - f) ** 2 + 0.01);
      g.fillCircle(size / 2, size / 2, SUN_GLOW_RADIUS * f);
    }
    g.generateTexture(SUN_GLOW_KEY, size, size);
    g.clear();
    const d = SUN_RADIUS * 2;
    g.fillStyle(0xffe9a8, 1);
    g.fillCircle(SUN_RADIUS, SUN_RADIUS, SUN_RADIUS);
    g.generateTexture(SUN_DISC_KEY, d, d);
    g.destroy();
    this.sunGlow = this.add.image(0, 0, SUN_GLOW_KEY).setDepth(SCENE_DEPTH.sun);
    this.sunDisc = this.add.image(0, 0, SUN_DISC_KEY).setDepth(SCENE_DEPTH.sun + 0.1);
  }

  /** Apply the smoothed sun height to the layer alphas, the sun and the Sky_Fill. */
  private refreshLayers(): void {
    const h = this.shownSunHeight;
    const alphas = layerAlphas(h);
    for (const t of TIMES_OF_DAY) {
      this.fullImages.get(t)?.setAlpha(alphas[t]);
      this.frontImages.get(t)?.setAlpha(alphas[t]);
    }
    this.cameras.main.setBackgroundColor(skyColor(h));
    const sun = sunPlacement(h);
    this.sunDisc?.setPosition(sun.x, sun.y);
    this.sunGlow?.setPosition(sun.x, sun.y).setAlpha(sun.glowAlpha);

    const css = cssColor(
      blendSky(
        TIMES_OF_DAY.map((t) => this.skyColours[t]),
        TIMES_OF_DAY.map((t) => alphas[t]),
      ),
    );
    if (css !== this.lastSky) {
      this.lastSky = css;
      const parent = (this.game.canvas as HTMLCanvasElement | null | undefined)?.parentElement;
      if (parent) parent.style.backgroundColor = css;
    }
  }
}
