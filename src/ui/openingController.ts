import { STORY_LINES } from '../session/texts';

/**
 * The Story_Opening controller (haunted-story, Requirement 2, task 1.4). It runs between the
 * acknowledged notice and the mode choice, while the Session_Machine already sits in `modeChoice`:
 * it is not a session state and dispatches nothing but the existing `{kind:'stop'}`, through
 * `onStop`. Everything it touches is injected (clock, keys, view, scene, speech, sound), so it runs
 * in a test without a DOM. `src/ui` may not import `src/game`, so the schedule and `typedChars`
 * come in as plain data and functions from the composition root.
 *
 * Subtitle timing never depends on speech: the slot is chosen from the injected clock alone, so a
 * silent player sees the same pace (R2.8).
 */

/** One Story_Line's place in the opening. Same shape as `StorySlot` in `src/game/storyOpening.ts`. */
export interface OpeningSlot {
  readonly line: number;
  readonly startMs: number;
  readonly durationMs: number;
  /** Ghost to fade in when this slot starts (lines 2, 3, 4 of the full opening). */
  readonly ghostCue: string | undefined;
}

/** The part of a key event the controller reads. A `KeyboardHost` event fits. */
export interface OpeningKeyEvent {
  readonly key: string;
  readonly repeat: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  preventDefault(): void;
}

/** What the controller draws. The DOM implementation is in `openingView.ts`. */
export interface OpeningView {
  /** `visible` is the part typed so far; `full` is the whole line, for a screen reader. */
  setSubtitle(visible: string, full: string): void;
  destroy(): void;
}

export interface OpeningViewHandlers {
  readonly onSkip: () => void;
  readonly onStop: () => void;
}

/** The scene calls the opening makes (`PulariScene` implements them). */
export interface OpeningScene {
  /** Hides all three ghosts. Called once at mount, only when the opening has ghost cues. */
  hideGhosts(): void;
  fadeInGhost(ghost: string, durationMs: number): void;
  /** The opening is over: any ghost not yet at full alpha eases in. */
  endGhosts(): void;
}

/** The spoken-guidance calls the opening makes (`SpeechEngine` implements them). */
export interface OpeningSpeech {
  /** True when speaking would be heard: not muted and a Local_Voice exists. Read at each slot start. */
  canSpeak(): boolean;
  say(text: string, rate: number, pitch: number): void;
  cancel(): void;
}

export type OpeningEnd = 'time' | 'skip' | 'stop' | 'external';

export interface OpeningOptions {
  readonly slots: ReadonlyArray<OpeningSlot>;
  readonly now: () => number;
  readonly reducedMotion: () => boolean;
  readonly typedChars: (text: string, elapsedMs: number, slotMs: number) => number;
  /** Enter and S are ignored for this long after mount (R2.12). */
  readonly guardMs: number;
  readonly ghostFadeMs: number;
  readonly ghostFadeMsReduced: number;
  readonly onKeyDown: (listener: (e: OpeningKeyEvent) => void) => () => void;
  readonly createView: (handlers: OpeningViewHandlers) => OpeningView;
  readonly scene: OpeningScene;
  readonly speech?: OpeningSpeech;
  /** The slow drone and drum of the opening (`audio.onOpeningDrone`). */
  readonly playDrone: () => void;
  /** The opening ended by time or by Skip: show the mode choice. Not called after Stop. */
  readonly onDone: (reason: 'time' | 'skip') => void;
  /** Esc or the Stop button: forward the existing `{kind:'stop'}` input. */
  readonly onStop: () => void;
}

/** Narration voice for the Story_Lines (R2.7). */
export const OPENING_SPEECH_RATE = 0.9;
export const OPENING_SPEECH_PITCH = 0.85;
/** The Story_Line that carries the drone and the drum (R2.9). */
export const DRONE_LINE = 5;

export class OpeningController {
  private readonly opts: OpeningOptions;
  private readonly startMs: number;
  private readonly totalMs: number;
  private readonly view: OpeningView;
  private readonly offKeys: () => void;
  private slotIndex = -1;
  private shownChars = -1;
  private shownSlot = -1;
  private ended = false;

  constructor(options: OpeningOptions) {
    this.opts = options;
    this.startMs = options.now();
    const last = options.slots[options.slots.length - 1];
    this.totalMs = last === undefined ? 0 : last.startMs + last.durationMs;
    this.view = options.createView({ onSkip: () => this.finish('skip'), onStop: () => this.finish('stop') });
    this.offKeys = options.onKeyDown((e) => this.onKey(e));
    if (options.slots.some((s) => s.ghostCue !== undefined)) options.scene.hideGhosts();
    this.update();
  }

  get isActive(): boolean {
    return !this.ended;
  }

  /** Once per frame. Moves to the slot the clock says, types its Subtitle, ends at the total length. */
  update(): void {
    if (this.ended) return;
    const elapsed = this.opts.now() - this.startMs;
    if (elapsed >= this.totalMs) {
      this.enterSlots(this.opts.slots.length - 1);
      this.finish('time');
      return;
    }
    let target = this.slotIndex;
    const slots = this.opts.slots;
    while (target + 1 < slots.length && slots[target + 1]!.startMs <= elapsed) target += 1;
    this.enterSlots(target);
    this.drawSubtitle(elapsed);
  }

  /** The session left the mode choice by another route (for example the keyboard's own Esc). */
  dispose(): void {
    this.finish('external');
  }

  private enterSlots(target: number): void {
    while (this.slotIndex < target) {
      this.slotIndex += 1;
      const slot = this.opts.slots[this.slotIndex]!;
      const isLatest = this.slotIndex === target;
      const reduced = this.opts.reducedMotion();
      if (slot.ghostCue !== undefined) {
        this.opts.scene.fadeInGhost(slot.ghostCue, reduced ? this.opts.ghostFadeMsReduced : this.opts.ghostFadeMs);
      }
      // A slot skipped by a long frame gap still fades its ghost in, but is neither spoken nor drummed.
      if (!isLatest) continue;
      const text = STORY_LINES[slot.line - 1];
      const speech = this.opts.speech;
      if (text !== undefined && speech !== undefined && speech.canSpeak()) {
        speech.say(text, OPENING_SPEECH_RATE, OPENING_SPEECH_PITCH);
      }
      if (slot.line === DRONE_LINE) this.opts.playDrone();
    }
  }

  private drawSubtitle(elapsed: number): void {
    const slot = this.opts.slots[this.slotIndex];
    if (slot === undefined) return;
    const text = STORY_LINES[slot.line - 1] ?? '';
    const chars = this.opts.reducedMotion()
      ? text.length
      : Math.min(text.length, this.opts.typedChars(text, elapsed - slot.startMs, slot.durationMs));
    if (this.shownSlot === this.slotIndex && this.shownChars === chars) return;
    this.shownSlot = this.slotIndex;
    this.shownChars = chars;
    this.view.setSubtitle(text.slice(0, chars), text);
  }

  private onKey(e: OpeningKeyEvent): void {
    if (this.ended) return;
    if (e.ctrlKey === true || e.metaKey === true || e.altKey === true) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      e.preventDefault();
      this.finish('stop');
      return;
    }
    if (e.key === 'Enter' || e.key === 's' || e.key === 'S') {
      e.preventDefault();
      if (e.repeat) return;
      // The key that acknowledged the notice must not skip the opening (R2.12).
      if (this.opts.now() - this.startMs < this.opts.guardMs) return;
      this.finish('skip');
    }
  }

  private finish(reason: OpeningEnd): void {
    if (this.ended) return;
    this.ended = true;
    this.offKeys();
    // At the natural end the last line is allowed to finish; Skip, Stop and a change of screen cut it.
    if (reason !== 'time') this.opts.speech?.cancel();
    this.view.destroy();
    this.opts.scene.endGhosts();
    if (reason === 'stop') this.opts.onStop();
    else if (reason === 'time' || reason === 'skip') this.opts.onDone(reason);
  }
}
