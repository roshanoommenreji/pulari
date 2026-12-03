/**
 * When the Story_Opening is mounted (haunted-story R2, task 1.4). The session publishes its render
 * state every frame, so "the screen is the mode choice" is true for many callbacks; only the edge
 * from the notice to the mode choice may start the opening, and only once per acknowledgement.
 *
 * - `shown` is set before the opening is built and cleared only when the session is back at the
 *   title, so a repeated render, a nested render or a later render never mounts a second opening,
 *   and an opening that ended (Skip, time) is never started again in the same session.
 * - Starting an opening first disposes any one still alive.
 * - `end()` is idempotent and ignores a late callback from an opening that is no longer the current one.
 */

/** What the mount needs from an opening: the controller's frame step and its external end. */
export interface OpeningHandle {
  update(): void;
  dispose(): void;
}

/** Builds an opening. It calls `ended` when the opening finishes by time, Skip or Stop. */
export type OpeningFactory = (ended: () => void) => OpeningHandle;

export class OpeningMount {
  private readonly create: OpeningFactory;
  private lastScreen: string;
  private shown = false;
  private current: OpeningHandle | undefined;
  private generation = 0;

  constructor(create: OpeningFactory, initialScreen: string) {
    this.create = create;
    this.lastScreen = initialScreen;
  }

  get isActive(): boolean {
    return this.current !== undefined;
  }

  /** Call with the screen of every published render state. */
  onScreen(next: string): void {
    if (next === 'title') {
      this.shown = false;
      this.unmount();
    } else if (this.lastScreen === 'notice' && next === 'modeChoice') {
      if (!this.shown) this.mount();
    } else if (next !== 'modeChoice') {
      this.unmount();
    }
    this.lastScreen = next;
  }

  /** Once per frame. A no-op when no opening is active. */
  update(): void {
    this.current?.update();
  }

  private mount(): void {
    this.shown = true;
    this.unmount();
    const generation = ++this.generation;
    let ended = false;
    const handle = this.create(() => {
      ended = true;
      // A late callback from an opening that is no longer current must not clear the current one.
      if (generation === this.generation) this.current = undefined;
    });
    // The opening may have ended while it was being built (the callback ran): then there is nothing to keep.
    if (!ended && generation === this.generation) this.current = handle;
  }

  private unmount(): void {
    const handle = this.current;
    this.current = undefined;
    this.generation += 1;
    handle?.dispose();
  }
}
