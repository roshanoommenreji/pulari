/**
 * Spoken guidance engine (player-feedback, Requirements 3.1 to 3.5, 3.18 to 3.20, 3.22).
 * A thin wrapper over `speechSynthesis`, injected so the tests need no browser.
 * Local voices only (no network), `en-IN` first, then any English voice. One
 * utterance at a time. Nothing is spoken before the first gesture or while
 * muted. A missing `speechSynthesis` or any thrown error leaves the game silent.
 * The audio engine is reached only through the small `DuckPort`.
 */

export interface SpeechSynthesisVoiceLike {
  readonly lang: string;
  readonly localService: boolean;
  readonly name: string;
}

export interface SpeechSynthesisUtteranceLike {
  text: string;
  voice: SpeechSynthesisVoiceLike | null;
  rate?: number;
  pitch?: number;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

export interface SpeechSynthesisLike {
  speak(u: SpeechSynthesisUtteranceLike): void;
  cancel(): void;
  getVoices(): readonly SpeechSynthesisVoiceLike[];
  addEventListener(type: 'voiceschanged', cb: () => void): void;
}

/** What the engine needs from the audio engine. */
export interface DuckPort {
  setDuck(on: boolean): void;
}

/** A line to speak. `rate` and `pitch` are optional; leaving them out keeps the browser defaults. */
export interface SpeechRequest {
  readonly text: string;
  readonly kind: 'instruction' | 'count' | 'hint';
  readonly rate?: number;
  readonly pitch?: number;
}

/** Local voices only; `en-IN` first, then `en` or `en-*`. */
export function pickVoice(voices: readonly SpeechSynthesisVoiceLike[]): SpeechSynthesisVoiceLike | undefined {
  const local = voices.filter((v) => v.localService === true);
  const lang = (v: SpeechSynthesisVoiceLike): string => v.lang.toLowerCase().replace('_', '-');
  return (
    local.find((v) => lang(v) === 'en-in' || lang(v).startsWith('en-in-')) ??
    local.find((v) => lang(v) === 'en' || lang(v).startsWith('en-'))
  );
}

export class SpeechEngine {
  private voice: SpeechSynthesisVoiceLike | undefined;
  private silent = false;
  private muted = false;
  private gestured = false;
  /** The utterance that is speaking now, if any. Callbacks of any other utterance are stale. */
  private current: { readonly kind: SpeechRequest['kind']; readonly text: string } | undefined;
  /** The one line waiting for the current one to end (`sayAfterCurrent`). */
  private pending: SpeechRequest | undefined;

  constructor(
    private readonly synth: SpeechSynthesisLike | undefined,
    private readonly makeUtterance: (text: string) => SpeechSynthesisUtteranceLike,
    private readonly duck?: DuckPort,
  ) {
    if (synth === undefined) {
      this.silent = true;
      return;
    }
    try {
      this.repick();
      synth.addEventListener('voiceschanged', () => this.repick());
    } catch {
      this.goSilent();
    }
  }

  /** True once the engine can never speak (no `speechSynthesis`, or it threw). */
  get isSilent(): boolean {
    return this.silent;
  }

  get isSpeaking(): boolean {
    return this.current !== undefined;
  }

  /** The text of the utterance that is speaking now, or undefined. */
  get speakingText(): string | undefined {
    return this.current?.text;
  }

  /** True while Mute is on. The Story_Opening reads it at each slot start (haunted-story R2.7). */
  get isMuted(): boolean {
    return this.muted;
  }

  /** The voice in use, or undefined while none is available. */
  get currentVoice(): SpeechSynthesisVoiceLike | undefined {
    return this.voice;
  }

  onFirstGesture(): void {
    this.gestured = true;
  }

  /** Turning mute on cancels the utterance that is speaking; nothing is spoken until it is off. */
  setMuted(on: boolean): void {
    this.muted = on;
    if (on) this.stop();
  }

  /**
   * Speaks a line. A newer line cancels the one that is speaking, except that a
   * count never interrupts an instruction or a hint (it is dropped). At most
   * one utterance exists at any time: the old one is cancelled before the new
   * one is spoken.
   */
  say(request: SpeechRequest): void {
    const synth = this.synth;
    if (synth === undefined || this.silent || this.muted || !this.gestured) return;
    if (this.voice === undefined || request.text.trim() === '') return;
    if (request.kind === 'count' && this.current !== undefined && this.current.kind !== 'count') return;
    this.pending = undefined;
    this.start(synth, request, true);
  }

  /**
   * Speaks a line after the one that is speaking, without cancelling it
   * (haunted-story S2). With nothing speaking it speaks at once. One line can
   * wait; a newer waiting line replaces an older one. A count is dropped while
   * anything else is speaking, as in `say`. Cancel and mute clear the waiting line.
   */
  sayAfterCurrent(request: SpeechRequest): void {
    const synth = this.synth;
    if (synth === undefined || this.silent || this.muted || !this.gestured) return;
    if (this.voice === undefined || request.text.trim() === '') return;
    if (this.current === undefined) {
      this.start(synth, request, false);
      return;
    }
    if (request.kind === 'count' && this.current.kind !== 'count') return;
    this.pending = request;
  }

  private start(synth: SpeechSynthesisLike, request: SpeechRequest, cancelCurrent: boolean): void {
    if (this.voice === undefined) return;
    try {
      if (cancelCurrent && this.current !== undefined) synth.cancel();
      const entry = { kind: request.kind, text: request.text };
      const u = this.makeUtterance(request.text);
      u.voice = this.voice;
      if (request.rate !== undefined) u.rate = request.rate;
      if (request.pitch !== undefined) u.pitch = request.pitch;
      const finish = (): void => {
        if (this.current !== entry) return;
        this.current = undefined;
        this.duck?.setDuck(false);
        const next = this.pending;
        this.pending = undefined;
        if (next !== undefined && !this.muted && !this.silent) this.start(synth, next, false);
      };
      u.onend = finish;
      u.onerror = finish;
      this.current = entry;
      this.duck?.setDuck(true);
      synth.speak(u);
    } catch {
      this.goSilent();
    }
  }

  /** Cancels the utterance that is speaking, if any. Used when a session ends. */
  cancel(): void {
    this.stop();
  }

  private stop(): void {
    this.pending = undefined;
    const wasSpeaking = this.current !== undefined;
    this.current = undefined;
    if (wasSpeaking) {
      try {
        this.synth?.cancel();
      } catch {
        this.goSilent();
      }
    }
    this.duck?.setDuck(false);
  }

  private repick(): void {
    if (this.synth === undefined) return;
    const next = pickVoice(this.synth.getVoices());
    if (next === undefined && this.voice !== undefined) return; // keep a working voice
    this.voice = next;
  }

  private goSilent(): void {
    this.silent = true;
    this.current = undefined;
    this.pending = undefined;
    this.duck?.setDuck(false);
  }
}

/** The browser factory: the real `speechSynthesis` and utterance class, or undefined when missing. */
export function createBrowserSpeech():
  | { synth: SpeechSynthesisLike; makeUtterance: (text: string) => SpeechSynthesisUtteranceLike }
  | undefined {
  const g = globalThis as unknown as {
    speechSynthesis?: SpeechSynthesisLike;
    SpeechSynthesisUtterance?: new (text: string) => SpeechSynthesisUtteranceLike;
  };
  const Ctor = g.SpeechSynthesisUtterance;
  if (g.speechSynthesis === undefined || Ctor === undefined) return undefined;
  return { synth: g.speechSynthesis, makeUtterance: (text) => new Ctor(text) };
}
