type Unsubscribe = () => void;

/**
 * Where page-visibility changes come from. Injected, so the controller runs
 * in tests without a DOM.
 */
export interface VisibilityHost {
  /** The page became hidden. */
  onHidden(listener: () => void): Unsubscribe;
  /** The page became visible again. */
  onVisible(listener: () => void): Unsubscribe;
}

/** The browser host: `visibilitychange` on the document. */
export function createDomVisibilityHost(doc: Document = document): VisibilityHost {
  const on =
    (state: DocumentVisibilityState) =>
    (listener: () => void): Unsubscribe => {
      const handler = (): void => {
        if (doc.visibilityState === state) listener();
      };
      doc.addEventListener('visibilitychange', handler);
      return () => doc.removeEventListener('visibilitychange', handler);
    };
  return { onHidden: on('hidden'), onVisible: on('visible') };
}
