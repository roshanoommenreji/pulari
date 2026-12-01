type Unsubscribe = () => void;

/**
 * Where the player's first click, tap or key press comes from. Injected, so
 * boot runs in tests without a DOM.
 */
export interface GestureHost {
  /** Calls `listener` once, at the first pointerdown or keydown. */
  onFirstGesture(listener: () => void): Unsubscribe;
}

/** The browser host: a `once` listener on `pointerdown` and `keydown` at the document. */
export function createDomGestureHost(doc: Document = document): GestureHost {
  return {
    onFirstGesture(listener) {
      let done = false;
      const off = (): void => {
        doc.removeEventListener('pointerdown', handler);
        doc.removeEventListener('keydown', handler);
      };
      const handler = (): void => {
        if (done) return;
        done = true;
        off();
        listener();
      };
      doc.addEventListener('pointerdown', handler);
      doc.addEventListener('keydown', handler);
      return off;
    },
  };
}
