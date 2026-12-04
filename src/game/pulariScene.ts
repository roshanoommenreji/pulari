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
  GHOST_HEIGHTS,
  LAMP,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  PLAQUE_H,
  PLAQUE_W,
  SUN_RADIUS,
  GHOST_BOXES,
  blendSky,
  captionBox,
  leanGhostBox,
  ghostAlpha,
  lampScale,
  skyColor,
  visibleRect,
} from './assets/storyMath';
import type { Box, GhostName } from './assets/storyMath';
import { SUN_HALO_RADIUS, haloAlphaAt, sunColourHex } from './assets/sunLook';
import { ESCAPE_CAPTION, GHOST_FLEE_CAPTIONS } from '../session/texts';
import { CaptionQueue, captionAlpha } from './captionQueue';
import { cues } from './cues';
import type { Cue, Phase } from './cues';
import { dawnCaptionBox } from './dawnLayout';
import type { GhostFate } from './ghostFates';
import { BIRD_SPAN, birdDraws, glowSwellMs, glowSwellScale } from './dawnMath';
import type { EffectsGovernor } from './effectsGovernor';
import type { EffectsLevel } from './effectsLevel';
import { createFlashLimiter } from './flashLimiter';
import { fireflyDraws, MIST_BLOB_COUNT, MIST_PEAK, MIST_TEXTURE, mistAlpha, mistDraws } from './fireflies';
import { ghostOffset, smokePuff } from './ghostMotion';
import { GHOST_FADE_MS, OpeningGhostFades } from './storyOpening';
import { GhostReactions } from './ghostReactions';
import { GLOW_CENTRE_Y, lampGlow } from './lampMath';
import { STARS, starAlpha } from './stars';
import { LAMP_TICK_MS, NO_LEAN, houseLampAlpha, leanImageFit } from './leanController';
import type { LeanView } from './leanController';
import { leanPoseFor } from './leanIn';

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
/** Where the four porch lamps hang in `tharavad-night*.webp` (1920x1080), and the radius of their Lean_In glow. */
const HOUSE_LAMPS: ReadonlyArray<{ readonly x: number; readonly y: number }> = [
  { x: 713, y: 850 },
  { x: 985, y: 845 },
  { x: 1126, y: 845 },
  { x: 1401, y: 850 },
];
const HOUSE_GLOW_RADIUS = 70;

const GHOST_NAMES: ReadonlyArray<GhostName> = ['yakshi', 'odiyan', 'chathan'];
const ALL_BANISHED: Readonly<Record<GhostName, GhostFate>> = { yakshi: 'banished', odiyan: 'banished', chathan: 'banished' };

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
const SUN_HALO_KEY = 'sun-halo';
const MIST_KEY = 'mist-soft';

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
  private sunHalo: Phaser.GameObjects.Image | undefined;
  private shownSunHeight = 0;
  private elapsedMs = 0;
  private lampImage: Phaser.GameObjects.Image | undefined;
  private lampGlow: Phaser.GameObjects.Image | undefined;
  private starGfx: Phaser.GameObjects.Graphics | undefined;
  private smokeGfx: Phaser.GameObjects.Graphics | undefined;
  private fireflyGfx: Phaser.GameObjects.Graphics | undefined;
  private mistImages: Phaser.GameObjects.Image[] = [];
  private lastSky = '';
  private readonly flashLimiter = createFlashLimiter();
  private readonly captions = new CaptionQueue();
  /** Scene time when the dawn began, or undefined outside the dawn screen. */
  private dawnStartMs: number | undefined;
  private dawnSwellMs = glowSwellMs(true, 'full');
  private dawnGfx: Phaser.GameObjects.Graphics | undefined;
  private captionGfx: Phaser.GameObjects.Graphics | undefined;
  private lightGfx: Phaser.GameObjects.Graphics | undefined;
  private readonly reactions = new GhostReactions();
  /** The fate of each ghost, passed in as data once the dawn begins (haunted-story R6.1). Cleared with the session. */
  private ghostFates: Readonly<Record<GhostName, GhostFate>> | undefined;
  /**
   * The dawn's ghost cues, waiting for the fates. The controller hands the scene the dawn state before it
   * tells the subscribers (where the fates are decided), so the reactions start when the fates arrive, in
   * the same publish, with the time and the opacities taken at the transition.
   */
  private pendingDawn:
    | {
        readonly list: ReadonlyArray<Cue>;
        readonly nowMs: number;
        readonly phase: Phase;
        readonly presence: Record<GhostName, number>;
        readonly startAlpha: Record<GhostName, number>;
      }
    | undefined;
  private readonly ghostBaseScale = new Map<GhostName, number>();
  /**
   * The Story_Opening's alpha multiplier per ghost (haunted-story R2.4). `startMs` is undefined while
   * the ghost is held hidden. A ghost with no entry is drawn as usual (multiplier 1).
   */
  private readonly openingFades = new OpeningGhostFades(() => this.openingClock());
  private openingClock: () => number = () => this.elapsedMs;
  private captionText: Phaser.GameObjects.Text | undefined;
  private latest: RenderState | undefined;
  private lean: LeanView = NO_LEAN;
  private houseGlows: Phaser.GameObjects.Image[] = [];
  private lampTick = -1;
  private lampStepPct = 0;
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
    // The four porch lamps of the night art (logical px), lit a little more by the Lean_In flicker.
    this.houseGlows = HOUSE_LAMPS.map((p) =>
      this.add
        .image(p.x, p.y, LAMP_GLOW_KEY)
        .setScale(HOUSE_GLOW_RADIUS / LAMP.glowRadius)
        .setDepth(SCENE_DEPTH.frontLayer + 0.5)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0)
        .setVisible(false),
    );
    this.skyColours = this.sampleSky(usable);
    this.starGfx = this.add.graphics().setDepth(SCENE_DEPTH.stars);
    this.buildSun();
    this.smokeGfx = this.add.graphics().setDepth(SCENE_DEPTH.ghosts + 0.1);
    this.buildMist();
    this.fireflyGfx = this.add.graphics().setDepth(SCENE_DEPTH.mist + 0.1);
    this.dawnGfx = this.add.graphics().setDepth(SCENE_DEPTH.effects);
    this.captionGfx = this.add.graphics().setDepth(SCENE_DEPTH.effects + 0.05);
    this.lightGfx = this.add.graphics().setDepth(SCENE_DEPTH.ghosts + 0.2);
    this.captionText = this.add
      .text(0, 0, '', {
        fontFamily: SYSTEM_FONT,
        fontSize: '48px',
        color: '#fff4d6',
        align: 'center',
        wordWrap: { width: PLAQUE_W - 32 },
      })
      .setOrigin(0.5, 0.5)
      .setDepth(SCENE_DEPTH.effects + 0.1)
      .setVisible(false);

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
      this.ghostBaseScale.set(name, ghostScale(name, tex.height));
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
    // No fates came with the dawn (a scene driven without `boot.ts`): every ghost is banished, as before.
    if (this.pendingDawn !== undefined) this.startDawnReactions(this.ghostFates ?? ALL_BANISHED);
    if (this.created) {
      this.refreshLayers();
      this.drawStars();
      this.drawNightLife();
      this.moveGhosts();
      this.drawLampGlow();
      this.drawHouseLamps();
      this.drawDawn();
      this.drawCaption();
    }
    this.onUpdate?.();
  }

  /** Copy the latest RenderState into the shapes. Safe to call before `create`. */
  applyRenderState(state: RenderState): void {
    const prev = this.latest;
    this.latest = state;
    if (prev !== undefined && prev !== state) this.onTransition(prev, state);
    if (!this.created) return;

    this.moveGhosts();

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

  /**
   * The clock the opening's ghost fades follow: the one the opening controller uses for its
   * Subtitles. Without it the fades follow the scene's own frame time.
   */
  setOpeningClock(now: () => number): void {
    this.openingClock = now;
  }

  /** The Lean_In of the current move's ghost (haunted-story R5). Set by `boot.ts` on every publish. */
  setLean(view: LeanView): void {
    this.lean = view;
  }

  /**
   * The leaned ghost's image placement: the limited pose for this window (`leanPoseFor`), drawn so the
   * image fills `leanGhostBox` of that pose. Returns the identity for a ghost that does not lean.
   */
  private leanFor(name: GhostName): { scale: number; dx: number; opacity: number } {
    const view = this.lean;
    if (view.ghost !== name) return { scale: 1, dx: 0, opacity: 1 };
    const area = typeof window === 'undefined' ? { w: LOGICAL_WIDTH, h: LOGICAL_HEIGHT } : { w: window.innerWidth, h: window.innerHeight };
    const pose = leanPoseFor(name, view.pose, area.w, area.h);
    const box = leanGhostBox(name, pose);
    const fit = leanImageFit(GHOST_BOXES[name], ghostAnchor(name).x, box, pose.growth);
    return { scale: fit.scale, dx: fit.dx, opacity: pose.opacityMul };
  }

  /** The house-lamp glow of the Lean_In: four soft warm lights on the porch, stepped on a 500 ms tick (R5.4). */
  private drawHouseLamps(): void {
    const glows = this.houseGlows;
    // The amount is sampled once per tick as well, so the glow changes at most twice a second.
    const tick = Math.floor(this.elapsedMs / LAMP_TICK_MS);
    if (tick !== this.lampTick) {
      this.lampTick = tick;
      this.lampStepPct = this.lean.pose.lampFlickerPct;
    }
    const alpha = houseLampAlpha(this.lampStepPct, tick * LAMP_TICK_MS);
    for (const img of glows) img.setAlpha(alpha).setVisible(alpha > 0);
  }

  /** The Story_Opening starts on a night with no ghosts: all three are held hidden until they are named. */
  hideGhostsForOpening(): void {
    this.openingFades.hide(GHOST_NAMES);
  }

  /** Fades one ghost in over `durationMs`, from its current opening alpha. Fades only, no jump. */
  fadeInGhost(ghost: GhostName, durationMs: number): void {
    this.openingFades.fadeIn(ghost, durationMs);
  }

  /** The opening is over: a ghost not yet at full alpha eases in over `GHOST_FADE_MS`; the rest are untouched. */
  endOpening(): void {
    this.openingFades.end(GHOST_NAMES, GHOST_FADE_MS);
  }

  private openingMul(name: GhostName): number {
    return this.openingFades.mul(name);
  }

  /**
   * The dawn begins and ends here. At the `dawn` Cue the sun's glow starts its swell (the
   * flash limiter decides whether it is the 3 s swell or the gentler 6 s one) and the
   * Captions of the three ghosts are queued. Leaving the dawn screen
   * puts everything back.
   */
  private onTransition(prev: RenderState, next: RenderState): void {
    const list = cues(prev, next);
    if (list.some((c) => c.kind === 'sessionReset')) {
      this.endDawn();
      this.reactions.clear();
      this.ghostFates = undefined;
      this.pendingDawn = undefined;
      return;
    }
    if (prev.screen === 'dawn' && next.screen !== 'dawn') this.endDawn();
    if (next.screen === 'dawn' && prev.screen !== 'dawn' && list.some((c) => c.kind === 'dawn')) {
      this.dawnStartMs = this.elapsedMs;
      this.dawnSwellMs = glowSwellMs(this.flashLimiter.request(this.elapsedMs), this.effectsLevel);
    }
    // Reactions run in the routine; ghosts flee, and their Captions are queued, at dawn only
    // (haunted-story Requirement 4.9: the presence floor keeps every ghost drawn until then).
    const presence = { yakshi: 0, odiyan: 0, chathan: 0 };
    const startAlpha = { yakshi: 0, odiyan: 0, chathan: 0 };
    for (const g of next.story.ghosts) presence[g.id] = g.presence;
    for (const g of prev.story.ghosts) startAlpha[g.id] = ghostAlpha(g.presence);
    const batch = { list, nowMs: this.elapsedMs, phase: next.story.phase, presence, startAlpha };
    if (list.some((c) => c.kind === 'dawn')) {
      // The ghosts' fates decide how each one leaves. They arrive from `setGhostFates` in this same publish.
      this.pendingDawn = batch;
      if (this.ghostFates !== undefined) this.startDawnReactions(this.ghostFates);
      return;
    }
    this.startReactions(batch, undefined);
  }

  /** The fates of the three ghosts, or undefined to clear them. Starts the dawn's flees and Captions if they wait. */
  setGhostFates(fates: Readonly<Record<GhostName, GhostFate>> | undefined): void {
    this.ghostFates = fates;
    if (fates !== undefined) this.startDawnReactions(fates);
  }

  private startDawnReactions(fates: Readonly<Record<GhostName, GhostFate>>): void {
    const batch = this.pendingDawn;
    if (batch === undefined) return;
    this.pendingDawn = undefined;
    this.startReactions(batch, fates);
  }

  /**
   * Starts the flees (a dissolve for a banished ghost, a retreat for an escaped one) and queues the Captions
   * of the ghosts that leave. Every ghost present at dawn starts 700 ms after the one before, in the order
   * Yakshi, Odiyan, Chathan.
   */
  private startReactions(
    batch: NonNullable<PulariScene['pendingDawn']>,
    fates: Readonly<Record<GhostName, GhostFate>> | undefined,
  ): void {
    this.reactions.apply(batch.list, {
      nowMs: batch.nowMs,
      level: this.effectsLevel,
      phase: batch.phase,
      presence: batch.presence,
      startAlpha: batch.startAlpha,
      request: (t) => this.flashLimiter.request(t),
      ...(fates === undefined ? {} : { fates }),
    });
    const fled: GhostName[] = [];
    for (const c of batch.list) if (c.kind === 'ghostFlee') fled.push(c.ghost);
    this.captions.enqueue(fled, batch.nowMs, (g) => (fates?.[g] === 'escaped' ? 'escape' : 'banish'));
  }

  private endDawn(): void {
    this.pendingDawn = undefined;
    this.dawnStartMs = undefined;
    this.captions.clear();
    this.dawnGfx?.clear();
    this.captionGfx?.clear();
    this.captionText?.setVisible(false);
  }

  /** Birds, from the pure dawn math. Draws nothing outside the dawn screen. */
  private drawDawn(): void {
    const g = this.dawnGfx;
    if (!g) return;
    g.clear();
    if (this.dawnStartMs === undefined || this.latest?.screen !== 'dawn') return;
    const view = this.visibleArea();
    for (const b of birdDraws(this.elapsedMs - this.dawnStartMs, this.effectsLevel, view)) {
      g.lineStyle(4, 0x2a1d2e, b.alpha);
      const wing = -BIRD_SPAN * 0.45 * (2 * b.flap - 1);
      g.beginPath();
      g.moveTo(b.x - b.span, b.y + wing);
      g.lineTo(b.x, b.y);
      g.lineTo(b.x + b.span, b.y + wing);
      g.strokePath();
    }
  }

  /** The Caption plaque of the ghost being banished, one at a time, in the routine and at dawn. */
  private drawCaption(): void {
    const g = this.captionGfx;
    const text = this.captionText;
    if (!g || !text) return;
    g.clear();
    const active = this.captions.tick(this.elapsedMs, (t) => this.flashLimiter.request(t));
    if (!active) {
      text.setVisible(false);
      return;
    }
    const alpha = captionAlpha(active.elapsedMs, active.fadeInMs);
    // At dawn the plaque stays above the dawn Dock_Panel (haunted-story design, "Dawn layout").
    const box =
      this.latest?.screen === 'dawn' && typeof window !== 'undefined'
        ? dawnCaptionBox(active.ghost, window.innerWidth, window.innerHeight)
        : captionBox(active.ghost, this.visibleArea());
    g.fillStyle(0x1a1224, 0.92 * alpha);
    g.fillRoundedRect(box.x0, box.y0, PLAQUE_W, PLAQUE_H, 16);
    g.lineStyle(4, 0xc9954a, alpha);
    g.strokeRoundedRect(box.x0, box.y0, PLAQUE_W, PLAQUE_H, 16);
    text
      .setText(active.kind === 'escape' ? ESCAPE_CAPTION : GHOST_FLEE_CAPTIONS[active.ghost])
      .setPosition((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2)
      .setAlpha(alpha)
      .setVisible(true);
  }

  /** The part of the logical scene the window shows. */
  private visibleArea(): Box {
    return typeof window === 'undefined'
      ? { x0: 0, y0: 0, x1: LOGICAL_WIDTH, y1: LOGICAL_HEIGHT }
      : visibleRect(window.innerWidth, window.innerHeight);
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
    const draws = mistDraws(this.elapsedMs, this.shownSunHeight, level);
    this.mistImages.forEach((img, i) => {
      const m = draws[i];
      if (!m) {
        img.setVisible(false);
        return;
      }
      // Uniform tint, linear scale, alpha at most 1: none of these can add an edge to the feathered texture.
      img
        .setPosition(m.x, m.y)
        .setScale(m.rx / MIST_TEXTURE.halfW, m.ry / MIST_TEXTURE.halfH)
        .setAlpha(m.alpha * MIST_PEAK)
        .setVisible(true);
    });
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

  /**
   * One soft texture for every mist blob, drawn from `mistAlpha` (task 7.4). The falloff
   * ellipse sits inside the canvas with transparent padding, so the canvas edge never cuts
   * visible alpha, and linear filtering keeps the scaled copy smooth.
   */
  private buildMist(): void {
    const { width, height, halfW, halfH } = MIST_TEXTURE;
    const tex = this.textures.createCanvas(MIST_KEY, width, height);
    const ctx = tex?.getContext();
    if (tex && ctx) {
      const data = ctx.createImageData(width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const u = Math.hypot((x + 0.5 - width / 2) / halfW, (y + 0.5 - height / 2) / halfH);
          const o = (y * width + x) * 4;
          data.data[o] = 255;
          data.data[o + 1] = 255;
          data.data[o + 2] = 255;
          data.data[o + 3] = Math.round((mistAlpha(u) / MIST_PEAK) * 255);
        }
      }
      ctx.putImageData(data, 0, 0);
      tex.refresh();
    }
    // The texture stores mistAlpha / MIST_PEAK at 8-bit precision; the sprite alpha multiplies MIST_PEAK back in.
    this.mistImages = Array.from({ length: MIST_BLOB_COUNT }, () =>
      this.add
        .image(0, 0, MIST_KEY)
        .setTint(0xcfd6e6)
        .setDepth(SCENE_DEPTH.mist)
        .setVisible(false),
    );
  }

  /** Move each ghost by its pure offset and draw Odiyan's smoke. Zero motion at the `still` level. */
  private moveGhosts(): void {
    const level = this.effectsLevel;
    const light = this.lightGfx;
    light?.clear();
    for (const name of GHOST_NAMES) {
      const o = ghostOffset(name, this.elapsedMs, level);
      const pose = this.reactions.pose(name, this.elapsedMs);
      const presence = this.latest?.story.ghosts.find((x) => x.id === name)?.presence ?? 0;
      const lean = this.leanFor(name);
      const alpha = (pose.alpha ?? ghostAlpha(presence) * pose.alphaMul) * this.openingMul(name) * lean.opacity;
      const img = this.ghostImages.get(name);
      const c = GHOST_CENTRES[name];
      if (img) {
        const a = ghostAnchor(name);
        img
          .setPosition(a.x + o.dx + pose.dx + lean.dx, a.y + o.dy + pose.dy)
          .setScale((this.ghostBaseScale.get(name) ?? 1) * pose.scale * lean.scale)
          .setAlpha(alpha)
          .setVisible(alpha > 0);
      } else {
        const p = this.placed.get(GHOST_ASSET_ID[name]);
        p?.shape
          .setPosition(c.x + o.dx + pose.dx + lean.dx, c.y + o.dy + pose.dy)
          .setScale(pose.scale * lean.scale)
          .setAlpha(alpha)
          .setVisible(alpha > 0);
      }
      if (light && pose.glow > 0) {
        // The soft light the ghost dissolves into, at the ghost's own place.
        const a = ghostAnchor(name);
        const cy = img ? a.y - GHOST_HEIGHTS[name] / 2 : c.y;
        light.fillStyle(0xfff1b8, pose.glow * 0.5);
        light.fillCircle(a.x + o.dx + pose.dx, cy + o.dy + pose.dy, 90);
        light.fillStyle(0xfff1b8, pose.glow);
        light.fillCircle(a.x + o.dx + pose.dx, cy + o.dy + pose.dy, 45);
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

  /**
   * Disc and Sun_Halo, drawn in code once; there is no sun file in the Art_Set. Both
   * textures are white and get their colour from `sunColour` at draw time. The halo is a
   * radial gradient out to `SUN_HALO_RADIUS`, its alpha taken from `haloAlphaAt(d, 1)`.
   */
  private buildSun(): void {
    const size = Math.ceil(SUN_HALO_RADIUS * 2);
    const tex = this.textures.createCanvas(SUN_HALO_KEY, size, size);
    const ctx = tex?.getContext();
    if (tex && ctx) {
      const c = size / 2;
      const grad = ctx.createRadialGradient(c, c, 0, c, c, SUN_HALO_RADIUS);
      const stops = 32;
      for (let i = 0; i <= stops; i++) {
        const f = i / stops;
        grad.addColorStop(f, `rgba(255,255,255,${haloAlphaAt(SUN_HALO_RADIUS * f, 1)})`);
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      tex.refresh();
    }
    const g = this.make.graphics({}, false);
    const d = SUN_RADIUS * 2;
    g.fillStyle(0xffffff, 1);
    g.fillCircle(SUN_RADIUS, SUN_RADIUS, SUN_RADIUS);
    g.generateTexture(SUN_DISC_KEY, d, d);
    g.destroy();
    this.sunHalo = this.add.image(0, 0, SUN_HALO_KEY).setDepth(SCENE_DEPTH.sun);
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
    const swell =
      this.dawnStartMs === undefined ? 1 : glowSwellScale(this.elapsedMs - this.dawnStartMs, this.dawnSwellMs);
    const tint = sunColourHex(h);
    this.sunDisc?.setPosition(sun.x, sun.y).setTint(tint).setScale(swell);
    this.sunHalo?.setPosition(sun.x, sun.y).setTint(tint).setScale(swell);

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
